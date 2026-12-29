import express from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, config } from '../config.js';
import { query } from '../db.js';
import { isSafeHttpUrl, normalizeStringArray, sha256Hex, slugify } from '../lib/sanitize.js';
import { triggerPublishWorkflow } from '../lib/github.js';
import { buildZipBuffer } from '../lib/zip.js';
import { buildStyledQrSvg } from '../lib/qr.js';
import { scanSkillMarkdown } from '../lib/skillScanner.js';
import { grabPageMeta, importSkillFromUrl } from '../lib/externalFetch.js';
import {
  buildShortUrl,
  generateShortCode,
  isReservedCode,
  resolveShortBaseUrl,
  sanitizeShortCode,
} from '../lib/shortUrl.js';

const router = express.Router();

fs.mkdirSync(config.uploadDir, { recursive: true });
fs.mkdirSync(config.skillFilesDir, { recursive: true });
fs.mkdirSync(config.designAssetsDir, { recursive: true });

function requireAdminSession(req, res, next) {
  if (!req.session?.adminUser?.id) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
}

const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

const DESIGN_EXT_ALLOW = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.pdf',
  '.md',
  '.txt',
  '.json',
  '.css',
  '.html',
  '.csv',
  '.zip',
  '.fig',
]);

const TEXT_INLINE_EXT = new Set(['.md', '.txt', '.json', '.css', '.csv', '.html']);

function parseAttachments(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function absoluteAssetUrl(filename, folder = 'uploads') {
  if (!filename) return '';
  if (filename.startsWith('http://') || filename.startsWith('https://')) return filename;
  if (filename.startsWith('/')) return `${config.cmsBaseUrl}${filename}`;
  return `${config.cmsBaseUrl}/${folder}/${encodeURIComponent(path.basename(filename))}`;
}

function resolveLocalAsset(filename, defaultFolder = 'design_assets') {
  if (!filename || /^https?:\/\//i.test(filename)) return null;
  const clean = filename.replace(/^\/+/, '');
  let baseDir = defaultFolder === 'uploads' ? config.uploadDir : config.designAssetsDir;
  let relName = path.basename(filename);

  if (clean.startsWith('uploads/')) {
    baseDir = config.uploadDir;
    relName = path.basename(clean.slice('uploads/'.length));
  } else if (clean.startsWith('design-assets/')) {
    baseDir = config.designAssetsDir;
    relName = path.basename(clean.slice('design-assets/'.length));
  }

  const fullPath = path.resolve(baseDir, relName);
  if (!fullPath.startsWith(baseDir + path.sep)) return null;
  return fs.existsSync(fullPath) ? fullPath : null;
}

const imageStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${IMAGE_EXT.has(ext) ? ext : '.png'}`);
  },
});

const uploadImage = multer({
  storage: imageStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!IMAGE_MIME.has(file.mimetype) || !IMAGE_EXT.has(ext)) {
      cb(new Error('Only JPG, PNG, WebP, and GIF images up to 5MB are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const uploadGallery = multer({
  storage: imageStorage,
  limits: { fileSize: 10 * 1024 * 1024, files: 12 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!IMAGE_MIME.has(file.mimetype) || !IMAGE_EXT.has(ext)) {
      cb(new Error('Only JPG, PNG, WebP, and GIF images up to 10MB each are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const skillStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.skillFilesDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${ext === '.zip' ? '.zip' : '.md'}`);
  },
});

const uploadSkillFile = multer({
  storage: skillStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext !== '.zip' && ext !== '.md') {
      cb(new Error('Only .zip and .md files up to 10MB are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const designAssetStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.designAssetsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${DESIGN_EXT_ALLOW.has(ext) ? ext : '.bin'}`);
  },
});

const uploadDesignAssets = multer({
  storage: designAssetStorage,
  limits: { fileSize: 15 * 1024 * 1024, files: 12 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!DESIGN_EXT_ALLOW.has(ext)) {
      cb(new Error(`Unsupported file type (${ext || 'unknown'}). Allowed: images, PDF, MD, TXT, JSON, CSS, HTML, CSV, ZIP, FIG.`));
      return;
    }
    cb(null, true);
  },
});

router.use(requireAdminSession);

router.get('/summary', async (req, res) => {
  try {
    const [
      countsRows,
      breakdownRows,
      logsRows,
      recentProjects,
      recentRefs,
      recentArticles,
      recentSkills,
      topSkills,
      allRefAssets,
    ] = await Promise.all([
      query(`
        SELECT
          (SELECT COUNT(*) FROM projects WHERE kind = 'work') AS projects,
          (SELECT COUNT(*) FROM projects WHERE kind = 'playground') AS playground,
          (SELECT COUNT(*) FROM articles) AS articles,
          (SELECT COUNT(*) FROM design_refs) AS design_refs,
          (SELECT COUNT(*) FROM skills) AS skills,
          (SELECT COUNT(*) FROM skill_platforms) AS platforms,
          (SELECT COALESCE(SUM(download_count), 0) FROM skills) AS total_downloads,
          (SELECT COUNT(*) FROM projects WHERE status = 'published')
            + (SELECT COUNT(*) FROM articles WHERE status = 'published')
            + (SELECT COUNT(*) FROM design_refs WHERE status = 'published')
            + (SELECT COUNT(*) FROM skills WHERE status = 'published') AS published_total,
          (SELECT COUNT(*) FROM projects WHERE status = 'draft')
            + (SELECT COUNT(*) FROM articles WHERE status = 'draft')
            + (SELECT COUNT(*) FROM design_refs WHERE status = 'draft')
            + (SELECT COUNT(*) FROM skills WHERE status = 'draft') AS drafts_total
      `),
      query(`
        SELECT 'work' AS bucket, status, COUNT(*) AS cnt FROM projects WHERE kind = 'work' GROUP BY status
        UNION ALL
        SELECT 'playground' AS bucket, status, COUNT(*) AS cnt FROM projects WHERE kind = 'playground' GROUP BY status
        UNION ALL
        SELECT 'articles' AS bucket, status, COUNT(*) AS cnt FROM articles GROUP BY status
        UNION ALL
        SELECT 'design_refs' AS bucket, status, COUNT(*) AS cnt FROM design_refs GROUP BY status
        UNION ALL
        SELECT 'skills' AS bucket, status, COUNT(*) AS cnt FROM skills GROUP BY status
      `),
      query(`
        SELECT id, status, http_status, message, created_at
        FROM publish_logs
        ORDER BY id DESC
        LIMIT 8
      `),
      query(`SELECT id, title, kind, status, cover_image, updated_at FROM projects ORDER BY updated_at DESC LIMIT 6`),
      query(`SELECT id, title, status, screenshot_image, attachments, updated_at FROM design_refs ORDER BY updated_at DESC LIMIT 6`),
      query(`SELECT id, title, status, cover_image, updated_at FROM articles ORDER BY updated_at DESC LIMIT 6`),
      query(`SELECT id, name AS title, version, status, download_count, updated_at FROM skills ORDER BY updated_at DESC LIMIT 6`),
      query(`SELECT id, name, slug, version, status, download_count FROM skills ORDER BY download_count DESC, updated_at DESC LIMIT 5`),
      query(`SELECT screenshot_image, attachments FROM design_refs`),
    ]);

    const breakdown = {
      work: { published: 0, draft: 0 },
      playground: { published: 0, draft: 0 },
      articles: { published: 0, draft: 0 },
      design_refs: { published: 0, draft: 0 },
      skills: { published: 0, draft: 0 },
    };
    for (const r of breakdownRows) {
      if (!breakdown[r.bucket]) continue;
      if (r.status === 'published') breakdown[r.bucket].published = Number(r.cnt);
      else breakdown[r.bucket].draft = Number(r.cnt);
    }

    const designAssetsTotal = allRefAssets.reduce(
      (sum, r) => sum + parseAttachments(r.attachments).length + (r.screenshot_image ? 1 : 0),
      0
    );

    const counts = {
      ...(countsRows[0] || {}),
      design_assets: designAssetsTotal,
      total_items:
        Number(countsRows[0]?.projects || 0) +
        Number(countsRows[0]?.playground || 0) +
        Number(countsRows[0]?.articles || 0) +
        Number(countsRows[0]?.design_refs || 0) +
        Number(countsRows[0]?.skills || 0),
    };

    res.json({
      user: req.session.adminUser,
      counts,
      breakdown,
      top_skills: topSkills,
      recent_publishes: logsRows,
      system: {
        db: 'connected',
        target_site: config.portfolioSiteUrl,
        registry_url: `${config.cmsBaseUrl}/api/v1/skills/registry.json`,
        github_configured: Boolean(config.github.token),
        last_publish: logsRows[0] || null,
      },
      recent_items: [
        ...recentProjects.map((r) => ({
          id: r.id,
          title: r.title,
          status: r.status,
          updated_at: r.updated_at,
          resource: 'projects',
          label: r.kind === 'playground' ? 'Playground' : 'Selected Work',
          thumb: absoluteAssetUrl(r.cover_image, 'uploads'),
        })),
        ...recentRefs.map((r) => ({
          id: r.id,
          title: r.title,
          status: r.status,
          updated_at: r.updated_at,
          resource: 'design_refs',
          label: 'Design Ref',
          thumb: absoluteAssetUrl(r.screenshot_image, 'uploads'),
          asset_count: parseAttachments(r.attachments).length + (r.screenshot_image ? 1 : 0),
        })),
        ...recentArticles.map((r) => ({
          id: r.id,
          title: r.title,
          status: r.status,
          updated_at: r.updated_at,
          resource: 'articles',
          label: 'Article',
          thumb: absoluteAssetUrl(r.cover_image, 'uploads'),
        })),
        ...recentSkills.map((r) => ({
          id: r.id,
          title: r.title,
          status: r.status,
          updated_at: r.updated_at,
          resource: 'skills',
          label: `Skill v${r.version}`,
          downloads: r.download_count ?? 0,
        })),
      ]
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
        .slice(0, 10),
    });
  } catch (err) {
    console.error('[admin/summary] Error:', err);
    res.status(500).json({ error: 'Failed to load dashboard summary' });
  }
});

router.get('/skills-overview', async (_req, res) => {
  try {
    const [skillRows, platformRows] = await Promise.all([
      query(`
        SELECT s.id, s.slug, s.name, s.version, s.category, s.summary, s.package_file,
               s.checksum_sha256, s.repo_url, s.install_cmd, s.download_count, s.status, s.updated_at,
               GROUP_CONCAT(p.slug ORDER BY p.sort_order ASC, p.name ASC SEPARATOR ',') AS platforms_csv,
               GROUP_CONCAT(p.name ORDER BY p.sort_order ASC, p.name ASC SEPARATOR '||') AS platform_names_csv
        FROM skills s
        LEFT JOIN skill_platform_map spm ON spm.skill_id = s.id
        LEFT JOIN skill_platforms p ON p.id = spm.platform_id
        GROUP BY s.id
        ORDER BY s.category ASC, s.name ASC
      `),
      query(`SELECT id, slug, name, install_hint, sort_order FROM skill_platforms ORDER BY sort_order ASC, name ASC`),
    ]);

    const skills = skillRows.map((row) => ({
      ...row,
      platforms: row.platforms_csv ? row.platforms_csv.split(',').filter(Boolean) : [],
      platform_names: row.platform_names_csv ? row.platform_names_csv.split('||').filter(Boolean) : [],
    }));

    res.json({ skills, platforms: platformRows });
  } catch (err) {
    console.error('[admin/skills-overview] Error:', err);
    res.status(500).json({ error: 'Failed to load skills overview.' });
  }
});

router.get('/account/me', (req, res) => {
  res.json({ user: req.session.adminUser });
});

router.post('/account/password', async (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (!currentPassword || !newPassword) {
      res.status(400).json({ error: 'Current password and new password are required.' });
      return;
    }
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      res.status(400).json({ error: 'New password and confirmation do not match.' });
      return;
    }

    const rows = await query(
      `SELECT id, password_hash FROM users WHERE id = ? LIMIT 1`,
      [req.session.adminUser.id]
    );
    if (!rows.length) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!valid) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }

    const hash = await bcrypt.hash(newPassword, 12);
    await query(`UPDATE users SET password_hash = ? WHERE id = ?`, [hash, req.session.adminUser.id]);
    res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    console.error('[admin/account/password] Error:', err);
    res.status(500).json({ error: 'Failed to update password.' });
  }
});

router.post('/upload/image', uploadImage.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No image file provided' });
    return;
  }
  res.json({
    filename: req.file.filename,
    location: `/uploads/${req.file.filename}`,
    url: `${config.cmsBaseUrl}/uploads/${req.file.filename}`,
  });
});

router.post('/upload/project-gallery', uploadGallery.array('files', 12), (req, res) => {
  const files = Array.isArray(req.files) ? req.files : [];
  if (!files.length) {
    res.status(400).json({ error: 'No image files provided' });
    return;
  }
  const uploaded = files.map((file) => ({
    filename: file.filename,
    original_name: path.basename(file.originalname),
    mime_type: file.mimetype,
    size: file.size,
    kind: 'image',
    caption: '',
    url: `/uploads/${file.filename}`,
  }));
  res.json({ files: uploaded });
});

router.post('/upload/skill', uploadSkillFile.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No skill file provided' });
    return;
  }
  const buffer = fs.readFileSync(req.file.path);
  res.json({
    filename: req.file.filename,
    checksum_sha256: sha256Hex(buffer),
    size: req.file.size,
  });
});

router.post('/upload/design-assets', uploadDesignAssets.array('files', 12), (req, res) => {
  const files = Array.isArray(req.files) ? req.files : [];
  if (!files.length) {
    res.status(400).json({ error: 'No files provided' });
    return;
  }
  const uploaded = files.map((file) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const isImage = IMAGE_EXT.has(ext);
    return {
      filename: file.filename,
      original_name: path.basename(file.originalname),
      mime_type: file.mimetype,
      size: file.size,
      kind: isImage ? 'image' : 'file',
      caption: '',
      url: `/design-assets/${file.filename}`,
    };
  });
  res.json({ files: uploaded });
});

function buildDesignAiMarkdown(refRow) {
  const tags = normalizeStringArray(refRow.tags);
  const attachments = parseAttachments(refRow.attachments);
  const coverUrl = absoluteAssetUrl(refRow.screenshot_image, 'uploads');

  const lines = [
    `# Design Reference: ${refRow.title}`,
    '',
    `- **Source URL:** ${refRow.source_url || '-'}`,
    `- **Status:** ${refRow.status}`,
    `- **Tags:** ${tags.length ? tags.join(', ') : '-'}`,
    `- **Sort Order:** ${refRow.sort_order ?? 100}`,
    coverUrl ? `- **Cover Image:** ${coverUrl}` : null,
    '',
    '## Design Notes',
    refRow.notes ? refRow.notes.trim() : '(No notes yet)',
    '',
  ].filter((l) => l !== null);

  if (attachments.length > 0) {
    lines.push(`## Attached Assets (${attachments.length})`);
    for (let i = 0; i < attachments.length; i++) {
      const a = attachments[i];
      const url = a.url ? (a.url.startsWith('http') ? a.url : `${config.cmsBaseUrl}${a.url}`) : '';
      const label = a.caption ? ` - ${a.caption}` : '';
      lines.push(`${i + 1}. [${a.kind || 'file'}] **${a.original_name || a.filename}**${label}`);
      if (url) lines.push(`   URL: ${url}`);

      const ext = path.extname(String(a.original_name || a.filename || '')).toLowerCase();
      if (TEXT_INLINE_EXT.has(ext)) {
        const localPath = resolveLocalAsset(a.filename, 'design_assets');
        if (localPath && fs.statSync(localPath).size <= 64 * 1024) {
          const content = fs.readFileSync(localPath, 'utf8').trim();
          const lang = ext.replace('.', '') || 'text';
          lines.push('', `\`\`\`${lang}`, content, '\`\`\`', '');
        }
      }
    }
    lines.push('');
  }

  const jsonMeta = {
    title: refRow.title,
    source_url: refRow.source_url,
    tags,
    notes: refRow.notes || '',
    cover_image: coverUrl || null,
    attachments: attachments.map((a) => ({
      name: a.original_name || a.filename,
      kind: a.kind || 'file',
      caption: a.caption || '',
      url: a.url ? (a.url.startsWith('http') ? a.url : `${config.cmsBaseUrl}${a.url}`) : null,
    })),
  };

  lines.push('## Structured JSON', '```json', JSON.stringify(jsonMeta, null, 2), '```', '');
  lines.push(
    '## AI Instruction',
    'Gunakan referensi desain ini untuk menganalisis arah visual (layout, spacing, typography, hierarchy, color palette, motion). Pertahankan identitas brand target dan jangan menyalin konten atau brand milik referensi.'
  );

  return { markdown: lines.join('\n'), json: jsonMeta };
}

router.get('/design-refs/:id/ai-bundle', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid design ref id' });
      return;
    }
    const rows = await query(`SELECT * FROM design_refs WHERE id = ? LIMIT 1`, [id]);
    if (!rows.length) {
      res.status(404).json({ error: 'Design reference not found' });
      return;
    }
    const bundle = buildDesignAiMarkdown(rows[0]);
    res.json(bundle);
  } catch (err) {
    console.error('[admin/design-refs/ai-bundle] Error:', err);
    res.status(500).json({ error: 'Failed to build AI bundle' });
  }
});

router.get('/design-refs/:id/download', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid design ref id' });
      return;
    }
    const rows = await query(`SELECT * FROM design_refs WHERE id = ? LIMIT 1`, [id]);
    if (!rows.length) {
      res.status(404).json({ error: 'Design reference not found' });
      return;
    }

    const row = rows[0];
    const slug = slugify(row.title) || `design-ref-${row.id}`;
    const { markdown, json } = buildDesignAiMarkdown(row);
    const entries = [
      { name: 'README-FOR-AI.md', data: markdown },
      { name: 'design-ref.json', data: JSON.stringify(json, null, 2) },
    ];

    if (row.screenshot_image) {
      const coverPath = resolveLocalAsset(row.screenshot_image, 'uploads');
      if (coverPath) {
        const ext = path.extname(coverPath).toLowerCase() || '.png';
        entries.push({ name: `assets/00-cover${ext}`, data: fs.readFileSync(coverPath) });
      }
    }

    const attachments = parseAttachments(row.attachments);
    for (let i = 0; i < attachments.length; i++) {
      const att = attachments[i];
      const filePath = resolveLocalAsset(att.filename, 'design_assets');
      if (!filePath) continue;
      const safeOrig = path.basename(att.original_name || att.filename).replace(/[^a-zA-Z0-9._-]/g, '_');
      const idx = String(i + 1).padStart(2, '0');
      entries.push({ name: `assets/${idx}-${safeOrig}`, data: fs.readFileSync(filePath) });
    }

    const zipBuf = buildZipBuffer(entries);
    res
      .setHeader('Content-Type', 'application/zip')
      .setHeader('Content-Disposition', `attachment; filename="${slug}-ai-pack.zip"`)
      .setHeader('Content-Length', String(zipBuf.length))
      .send(zipBuf);
  } catch (err) {
    console.error('[admin/design-refs/download] Error:', err);
    res.status(500).json({ error: 'Failed to create ZIP pack' });
  }
});

router.get('/short-links', async (req, res) => {
  try {
    const rows = await query(
      `SELECT id, code, title, target_url, clicks, status, expires_at, notes, last_clicked_at, created_at, updated_at
       FROM short_links
       ORDER BY id DESC`
    );
    const baseUrl = resolveShortBaseUrl(req);
    res.json({
      base_url: baseUrl,
      prefix: `${baseUrl}/s/`,
      links: rows.map((row) => ({
        ...row,
        short_url: buildShortUrl(row.code, req),
        is_expired: Boolean(row.expires_at && new Date(row.expires_at).getTime() <= Date.now()),
      })),
    });
  } catch (err) {
    console.error('[admin/short-links GET] Error:', err);
    res.status(500).json({ error: 'Failed to load short links.' });
  }
});

router.post('/short-links', async (req, res) => {
  try {
    const targetUrl = String(req.body?.target_url || '').trim();
    const title = String(req.body?.title || '').trim().slice(0, 180);
    const notes = String(req.body?.notes || '').trim().slice(0, 500);
    const status = req.body?.status === 'paused' ? 'paused' : 'active';
    const expiresRaw = req.body?.expires_at ? String(req.body.expires_at).trim() : '';
    const expiresAt = expiresRaw ? expiresRaw.replace('T', ' ').slice(0, 19) : null;

    if (!targetUrl || !isSafeHttpUrl(targetUrl)) {
      res.status(400).json({ error: 'Target URL must be a valid http:// or https:// address.' });
      return;
    }

    let code = sanitizeShortCode(req.body?.code || '');
    if (code && isReservedCode(code)) {
      res.status(400).json({ error: `Short code "${code}" is reserved.` });
      return;
    }

    if (!code) {
      for (let attempt = 0; attempt < 6; attempt++) {
        const candidate = generateShortCode(6);
        const existing = await query(`SELECT id FROM short_links WHERE code = ? LIMIT 1`, [candidate]);
        if (!existing.length) {
          code = candidate;
          break;
        }
      }
      if (!code) code = generateShortCode(8);
    }

    const result = await query(
      `INSERT INTO short_links (code, title, target_url, status, expires_at, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [code, title, targetUrl, status, expiresAt, notes]
    );

    const rows = await query(`SELECT * FROM short_links WHERE id = ? LIMIT 1`, [result.insertId]);
    const row = rows[0];
    res.status(201).json({
      link: {
        ...row,
        short_url: buildShortUrl(row.code, req),
        is_expired: Boolean(row.expires_at && new Date(row.expires_at).getTime() <= Date.now()),
      },
    });
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ error: 'That short code is already in use. Pick another slug.' });
      return;
    }
    console.error('[admin/short-links POST] Error:', err);
    res.status(500).json({ error: 'Failed to create short link.' });
  }
});

router.patch('/short-links/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid short link ID.' });
      return;
    }
    const existingRows = await query(`SELECT * FROM short_links WHERE id = ? LIMIT 1`, [id]);
    if (!existingRows.length) {
      res.status(404).json({ error: 'Short link not found.' });
      return;
    }
    const cur = existingRows[0];

    const nextCode = req.body?.code !== undefined ? sanitizeShortCode(req.body.code) : cur.code;
    if (!nextCode || isReservedCode(nextCode)) {
      res.status(400).json({ error: 'Invalid or reserved short code.' });
      return;
    }
    const nextUrl = req.body?.target_url !== undefined ? String(req.body.target_url).trim() : cur.target_url;
    if (!isSafeHttpUrl(nextUrl)) {
      res.status(400).json({ error: 'Target URL must start with http:// or https://.' });
      return;
    }
    const nextTitle = req.body?.title !== undefined ? String(req.body.title).trim().slice(0, 180) : cur.title;
    const nextNotes = req.body?.notes !== undefined ? String(req.body.notes).trim().slice(0, 500) : cur.notes;
    const nextStatus =
      req.body?.status === 'paused' ? 'paused' : req.body?.status === 'active' ? 'active' : cur.status;
    let nextExpires = cur.expires_at;
    if (req.body?.expires_at !== undefined) {
      const raw = req.body.expires_at ? String(req.body.expires_at).trim() : '';
      nextExpires = raw ? raw.replace('T', ' ').slice(0, 19) : null;
    }

    await query(
      `UPDATE short_links
       SET code = ?, title = ?, target_url = ?, status = ?, expires_at = ?, notes = ?
       WHERE id = ?`,
      [nextCode, nextTitle, nextUrl, nextStatus, nextExpires, nextNotes, id]
    );

    const rows = await query(`SELECT * FROM short_links WHERE id = ? LIMIT 1`, [id]);
    res.json({
      link: {
        ...rows[0],
        short_url: buildShortUrl(rows[0].code, req),
        is_expired: Boolean(rows[0].expires_at && new Date(rows[0].expires_at).getTime() <= Date.now()),
      },
    });
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ error: 'That short code is already in use.' });
      return;
    }
    console.error('[admin/short-links PATCH] Error:', err);
    res.status(500).json({ error: 'Failed to update short link.' });
  }
});

router.get('/short-links/:id/qr.svg', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).type('text/plain').send('Invalid short link ID');
      return;
    }
    const rows = await query(`SELECT code FROM short_links WHERE id = ? LIMIT 1`, [id]);
    if (!rows.length) {
      res.status(404).type('text/plain').send('Short link not found');
      return;
    }
    const theme = typeof req.query.theme === 'string' ? req.query.theme : 'cobalt';
    const url = buildShortUrl(rows[0].code, req);
    const svg = buildStyledQrSvg(url, theme);

    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="qr-${rows[0].code}.svg"`);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.type('image/svg+xml; charset=utf-8').send(svg);
  } catch (err) {
    console.error('[admin/short-links/qr] Error:', err);
    res.status(500).type('text/plain').send('Failed to generate QR code');
  }
});

router.delete('/short-links/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid short link ID.' });
      return;
    }
    const result = await query(`DELETE FROM short_links WHERE id = ?`, [id]);
    if (!result.affectedRows) {
      res.status(404).json({ error: 'Short link not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/short-links DELETE] Error:', err);
    res.status(500).json({ error: 'Failed to delete short link.' });
  }
});

router.get('/skills/:id/platforms', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [allPlatforms, mappedRows] = await Promise.all([
      query(`SELECT id, slug, name, install_hint FROM skill_platforms ORDER BY sort_order ASC, name ASC`),
      Number.isFinite(id) && id > 0
        ? query(`SELECT platform_id FROM skill_platform_map WHERE skill_id = ?`, [id])
        : Promise.resolve([]),
    ]);
    res.json({
      platforms: allPlatforms,
      selected_ids: mappedRows.map((r) => Number(r.platform_id)),
    });
  } catch (err) {
    console.error('[admin/skills/platforms GET] Error:', err);
    res.status(500).json({ error: 'Failed to load skill platforms.' });
  }
});

router.put('/skills/:id/platforms', async (req, res) => {
  try {
    const skillId = Number(req.params.id);
    if (!Number.isFinite(skillId) || skillId <= 0) {
      res.status(400).json({ error: 'Invalid skill ID.' });
      return;
    }
    const rawIds = Array.isArray(req.body?.platform_ids) ? req.body.platform_ids : [];
    const platformIds = Array.from(
      new Set(rawIds.map((v) => Number(v)).filter((v) => Number.isFinite(v) && v > 0))
    );

    await query(`DELETE FROM skill_platform_map WHERE skill_id = ?`, [skillId]);
    for (const pid of platformIds) {
      await query(
        `INSERT IGNORE INTO skill_platform_map (skill_id, platform_id) VALUES (?, ?)`,
        [skillId, pid]
      );
    }
    res.json({ ok: true, selected_ids: platformIds });
  } catch (err) {
    console.error('[admin/skills/platforms PUT] Error:', err);
    res.status(500).json({ error: 'Failed to save skill platforms.' });
  }
});

router.post('/skills/import-url', async (req, res) => {
  try {
    const url = String(req.body?.url || '').trim();
    if (!url) {
      res.status(400).json({ error: 'Please provide a GitHub or SKILL.md URL.' });
      return;
    }
    const result = await importSkillFromUrl(url);
    res.json(result);
  } catch (err) {
    console.error('[admin/skills/import-url] Error:', err.message);
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to import skill from URL.' });
  }
});

router.post('/fetch-meta', async (req, res) => {
  try {
    const url = String(req.body?.url || '').trim();
    if (!url) {
      res.status(400).json({ error: 'Please enter a valid http:// or https:// URL first.' });
      return;
    }
    const meta = await grabPageMeta(url, config.uploadDir);
    res.json(meta);
  } catch (err) {
    console.error('[admin/fetch-meta] Error:', err.message);
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to grab page metadata.' });
  }
});

router.get('/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.json({ results: [] });
      return;
    }
    const like = `%${q}%`;
    const [projects, articles, refs, skills, links, vaultItems, ideas, specProjects, specs] = await Promise.all([
      query(
        `SELECT id, title, kind, status FROM projects WHERE title LIKE ? OR slug LIKE ? OR summary LIKE ? ORDER BY updated_at DESC LIMIT 5`,
        [like, like, like]
      ),
      query(
        `SELECT id, title, status FROM articles WHERE title LIKE ? OR slug LIKE ? OR excerpt LIKE ? ORDER BY updated_at DESC LIMIT 5`,
        [like, like, like]
      ),
      query(
        `SELECT id, title, source_url, status FROM design_refs WHERE title LIKE ? OR source_url LIKE ? OR notes LIKE ? ORDER BY updated_at DESC LIMIT 5`,
        [like, like, like]
      ),
      query(
        `SELECT id, name, slug, category, status FROM skills WHERE name LIKE ? OR slug LIKE ? OR category LIKE ? OR summary LIKE ? ORDER BY updated_at DESC LIMIT 5`,
        [like, like, like, like]
      ),
      query(
        `SELECT id, code, title, target_url, status FROM short_links WHERE code LIKE ? OR title LIKE ? OR target_url LIKE ? ORDER BY updated_at DESC LIMIT 5`,
        [like, like, like]
      ),
      query(
        `SELECT id, kind, title, category FROM vault_items WHERE title LIKE ? OR category LIKE ? OR content LIKE ? ORDER BY is_pinned DESC, updated_at DESC LIMIT 5`,
        [like, like, like]
      ),
      query(
        `SELECT id, kind, stage, title, hook FROM ideas WHERE title LIKE ? OR hook LIKE ? OR notes LIKE ? ORDER BY updated_at DESC LIMIT 5`,
        [like, like, like]
      ),
      query(
        `SELECT id, slug, name, repo_name FROM spec_projects WHERE name LIKE ? OR slug LIKE ? OR repo_name LIKE ? ORDER BY updated_at DESC LIMIT 5`,
        [like, like, like]
      ),
      query(
        `SELECT id, slug, title, repo_name, stage FROM spec_workspaces WHERE title LIKE ? OR slug LIKE ? OR repo_name LIKE ? OR summary LIKE ? ORDER BY updated_at DESC LIMIT 5`,
        [like, like, like, like]
      ),
    ]);

    res.json({
      results: [
        ...projects.map((r) => ({
          type: r.kind === 'playground' ? 'Playground' : 'Project',
          title: r.title,
          status: r.status,
          href: `/admin/resources/projects/records/${r.id}/show`,
        })),
        ...articles.map((r) => ({
          type: 'Article',
          title: r.title,
          status: r.status,
          href: `/admin/resources/articles/records/${r.id}/show`,
        })),
        ...refs.map((r) => ({
          type: 'Design Ref',
          title: r.title,
          subtitle: r.source_url,
          status: r.status,
          href: `/admin/resources/design_refs/records/${r.id}/show`,
        })),
        ...skills.map((r) => ({
          type: `Skill / ${r.category}`,
          title: r.name,
          subtitle: r.slug,
          status: r.status,
          href: `/admin/resources/skills/records/${r.id}/show`,
        })),
        ...links.map((r) => ({
          type: 'Short Link',
          title: `/s/${r.code}${r.title ? ` - ${r.title}` : ''}`,
          subtitle: r.target_url,
          status: r.status,
          href: '/admin/pages/shortLinks',
        })),
        ...vaultItems.map((r) => ({
          type: r.kind === 'snippet' ? 'Snippet' : 'Prompt',
          title: r.title,
          subtitle: r.category,
          href: '/admin/pages/vault',
        })),
        ...ideas.map((r) => ({
          type: `Idea / ${r.stage}`,
          title: r.title,
          subtitle: r.hook || r.kind,
          href: '/admin/pages/ideas',
        })),
        ...specProjects.map((r) => ({
          type: 'Spec Project',
          title: r.name,
          subtitle: r.repo_name || r.slug,
          href: '/admin/pages/specs',
        })),
        ...specs.map((r) => ({
          type: `Spec / ${r.stage}`,
          title: r.title,
          subtitle: r.repo_name || r.slug,
          href: '/admin/pages/specs',
        })),
      ],
    });
  } catch (err) {
    console.error('[admin/search] Error:', err);
    res.status(500).json({ error: 'Search failed.' });
  }
});

router.get('/profile', async (_req, res) => {
  try {
    const rows = await query(`SELECT * FROM site_profile WHERE id = 1 LIMIT 1`);
    const row = rows[0];
    if (!row) {
      res.json({
        profile: {
          full_name: 'Reyhan Andrea Firdaus',
          role_title: 'Full Stack Web Developer',
          headline: 'Practical web apps.',
          headline_muted: 'Built for everyday work.',
          bio: '',
          location: 'Indonesia',
          availability: '',
          email: '',
          github_url: '',
          linkedin_url: '',
          resume_url: '',
          working_with: [],
          experiences: [],
          tech_stack: [],
          achievements: [],
        },
      });
      return;
    }
    const parseArr = (raw) => {
      if (Array.isArray(raw)) return raw;
      try {
        const p = raw ? JSON.parse(raw) : [];
        return Array.isArray(p) ? p : [];
      } catch {
        return [];
      }
    };
    res.json({
      profile: {
        ...row,
        working_with: parseArr(row.working_with),
        experiences: parseArr(row.experiences),
        tech_stack: row.tech_stack ? parseArr(row.tech_stack) : [],
        achievements: row.achievements ? parseArr(row.achievements) : [],
      },
    });
  } catch (err) {
    console.error('[admin/profile GET] Error:', err);
    res.status(500).json({ error: 'Failed to load profile settings.' });
  }
});

router.put('/profile', async (req, res) => {
  try {
    const b = req.body || {};
    const fullName = String(b.full_name || '').trim().slice(0, 160);
    const roleTitle = String(b.role_title || '').trim().slice(0, 160);
    const headline = String(b.headline || '').trim().slice(0, 220);
    if (!fullName || !roleTitle || !headline) {
      res.status(400).json({ error: 'Full name, role title, and headline are required.' });
      return;
    }

    const workingWith = Array.isArray(b.working_with)
      ? b.working_with.map(String).map((s) => s.trim()).filter(Boolean)
      : [];
    const experiences = Array.isArray(b.experiences)
      ? b.experiences
          .filter((e) => e && (e.company || e.role))
          .map((e) => ({
            company: String(e.company || '').trim().slice(0, 160),
            role: String(e.role || '').trim().slice(0, 160),
            period: String(e.period || '').trim().slice(0, 80),
            summary: String(e.summary || '').trim().slice(0, 500),
          }))
      : [];

    const isSafeUrlOrPath = (val) => {
      if (!val) return true;
      if (val.startsWith('/') && !val.startsWith('//')) return true;
      return isSafeHttpUrl(val);
    };

    const techStack = Array.isArray(b.tech_stack)
      ? b.tech_stack
          .filter((g) => g && (g.title || (Array.isArray(g.items) && g.items.length > 0)))
          .slice(0, 6)
          .map((g, gIdx) => ({
            id: String(g.id || `group-${gIdx + 1}`).trim().slice(0, 60),
            eyebrow: String(g.eyebrow || '').trim().slice(0, 80),
            title: String(g.title || '').trim().slice(0, 120),
            description: String(g.description || '').trim().slice(0, 400),
            muted: Boolean(g.muted),
            items: Array.isArray(g.items)
              ? g.items
                  .filter((item) => item && String(item.name || '').trim())
                  .slice(0, 24)
                  .map((item) => {
                    const logo = String(item.logo || '').trim().slice(0, 500);
                    return {
                      name: String(item.name || '').trim().slice(0, 80),
                      role: String(item.role || '').trim().slice(0, 100),
                      logo: isSafeUrlOrPath(logo) ? logo : '',
                      monogram: String(item.monogram || '').trim().slice(0, 6),
                      highlight: Boolean(item.highlight),
                    };
                  })
              : [],
          }))
      : [];

    const achievements = Array.isArray(b.achievements)
      ? b.achievements
          .filter((a) => a && String(a.title || '').trim())
          .slice(0, 24)
          .map((a) => {
            const credUrl = String(a.credential_url || '').trim().slice(0, 500);
            const imgUrl = String(a.image_url || '').trim().slice(0, 500);
            const allowedTypes = ['cert', 'award', 'milestone'];
            return {
              title: String(a.title || '').trim().slice(0, 180),
              issuer: String(a.issuer || '').trim().slice(0, 140),
              date: String(a.date || '').trim().slice(0, 60),
              type: allowedTypes.includes(a.type) ? a.type : 'cert',
              credential_url: isSafeUrlOrPath(credUrl) ? credUrl : '',
              image_url: isSafeUrlOrPath(imgUrl) ? imgUrl : '',
              summary: String(a.summary || '').trim().slice(0, 300),
            };
          })
      : [];

    for (const key of ['github_url', 'linkedin_url']) {
      if (b[key] && !isSafeHttpUrl(String(b[key]).trim())) {
        res.status(400).json({ error: `${key} must start with http:// or https://.` });
        return;
      }
    }

    await query(
      `INSERT INTO site_profile (
         id, full_name, role_title, headline, headline_muted, bio, location,
         availability, email, github_url, linkedin_url, resume_url, working_with, experiences, tech_stack, achievements
       ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         full_name = VALUES(full_name),
         role_title = VALUES(role_title),
         headline = VALUES(headline),
         headline_muted = VALUES(headline_muted),
         bio = VALUES(bio),
         location = VALUES(location),
         availability = VALUES(availability),
         email = VALUES(email),
         github_url = VALUES(github_url),
         linkedin_url = VALUES(linkedin_url),
         resume_url = VALUES(resume_url),
         working_with = VALUES(working_with),
         experiences = VALUES(experiences),
         tech_stack = VALUES(tech_stack),
         achievements = VALUES(achievements)`,
      [
        fullName,
        roleTitle,
        headline,
        String(b.headline_muted || '').trim().slice(0, 220),
        String(b.bio || '').trim(),
        String(b.location || 'Indonesia').trim().slice(0, 120),
        String(b.availability || '').trim().slice(0, 160),
        String(b.email || '').trim().slice(0, 190),
        String(b.github_url || '').trim().slice(0, 500),
        String(b.linkedin_url || '').trim().slice(0, 500),
        String(b.resume_url || '').trim().slice(0, 500),
        JSON.stringify(workingWith),
        JSON.stringify(experiences),
        JSON.stringify(techStack),
        JSON.stringify(achievements),
      ]
    );

    res.json({ ok: true, message: 'Portfolio profile saved.' });
  } catch (err) {
    console.error('[admin/profile PUT] Error:', err);
    res.status(500).json({ error: 'Failed to save profile settings.' });
  }
});

router.get('/analytics', async (req, res) => {
  try {
    const days = Number(req.query.days) === 30 ? 30 : 7;
    const [
      clickSeries,
      dlSeries,
      topLinks,
      topSkills,
      devices,
      referrers,
      totals,
    ] = await Promise.all([
      query(
        `SELECT DATE_FORMAT(clicked_at, '%Y-%m-%d') AS day, COUNT(*) AS cnt
         FROM short_link_clicks
         WHERE clicked_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
         GROUP BY day
         ORDER BY day ASC`,
        [days - 1]
      ),
      query(
        `SELECT DATE_FORMAT(downloaded_at, '%Y-%m-%d') AS day, COUNT(*) AS cnt
         FROM skill_download_logs
         WHERE downloaded_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
         GROUP BY day
         ORDER BY day ASC`,
        [days - 1]
      ),
      query(
        `SELECT id, code, title, target_url, clicks, status
         FROM short_links
         ORDER BY clicks DESC, updated_at DESC
         LIMIT 6`
      ),
      query(
        `SELECT id, name, slug, category, version, download_count
         FROM skills
         ORDER BY download_count DESC, updated_at DESC
         LIMIT 6`
      ),
      query(
        `SELECT device_type, COUNT(*) AS cnt FROM (
           SELECT device_type FROM short_link_clicks WHERE clicked_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
           UNION ALL
           SELECT device_type FROM skill_download_logs WHERE downloaded_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
         ) AS combined
         GROUP BY device_type
         ORDER BY cnt DESC`,
        [days - 1, days - 1]
      ),
      query(
        `SELECT referrer_host, COUNT(*) AS cnt FROM (
           SELECT referrer_host FROM short_link_clicks WHERE clicked_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
           UNION ALL
           SELECT referrer_host FROM skill_download_logs WHERE downloaded_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
         ) AS combined
         GROUP BY referrer_host
         ORDER BY cnt DESC
         LIMIT 6`,
        [days - 1, days - 1]
      ),
      query(
        `SELECT
           (SELECT COUNT(*) FROM short_link_clicks WHERE clicked_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)) AS clicks_period,
           (SELECT COUNT(*) FROM skill_download_logs WHERE downloaded_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)) AS downloads_period,
           (SELECT COALESCE(SUM(clicks), 0) FROM short_links) AS clicks_total,
           (SELECT COALESCE(SUM(download_count), 0) FROM skills) AS downloads_total`,
        [days - 1, days - 1]
      ),
    ]);

    const clickMap = new Map(clickSeries.map((r) => [r.day, Number(r.cnt)]));
    const dlMap = new Map(dlSeries.map((r) => [r.day, Number(r.cnt)]));
    const timeline = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      timeline.push({
        day: iso,
        label: d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
        clicks: clickMap.get(iso) || 0,
        downloads: dlMap.get(iso) || 0,
      });
    }

    res.json({
      days,
      totals: totals[0] || { clicks_period: 0, downloads_period: 0, clicks_total: 0, downloads_total: 0 },
      timeline,
      top_links: topLinks,
      top_skills: topSkills,
      devices,
      referrers,
    });
  } catch (err) {
    console.error('[admin/analytics] Error:', err);
    res.status(500).json({ error: 'Failed to load analytics.' });
  }
});

router.get('/vault', async (_req, res) => {
  try {
    const rows = await query(`SELECT * FROM vault_items ORDER BY is_pinned DESC, updated_at DESC, id DESC`);
    res.json({
      items: rows.map((r) => ({ ...r, tags: normalizeStringArray(r.tags), is_pinned: Boolean(r.is_pinned) })),
    });
  } catch (err) {
    console.error('[admin/vault GET] Error:', err);
    res.status(500).json({ error: 'Failed to load vault items.' });
  }
});

router.post('/vault', async (req, res) => {
  try {
    const b = req.body || {};
    const title = String(b.title || '').trim().slice(0, 200);
    const content = String(b.content || '');
    if (!title || !content.trim()) {
      res.status(400).json({ error: 'Title and content are required.' });
      return;
    }
    const kind = b.kind === 'snippet' ? 'snippet' : 'prompt';
    const category = String(b.category || 'general').trim().toLowerCase().slice(0, 80) || 'general';
    const language = String(b.language || (kind === 'snippet' ? 'bash' : 'text')).trim().toLowerCase().slice(0, 40);
    const tags = JSON.stringify(normalizeStringArray(b.tags));
    const notes = String(b.notes || '').trim().slice(0, 500);
    const isPinned = b.is_pinned ? 1 : 0;

    const result = await query(
      `INSERT INTO vault_items (kind, title, category, language, content, tags, notes, is_pinned)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [kind, title, category, language, content, tags, notes, isPinned]
    );
    const rows = await query(`SELECT * FROM vault_items WHERE id = ? LIMIT 1`, [result.insertId]);
    res.status(201).json({ item: { ...rows[0], tags: normalizeStringArray(rows[0].tags), is_pinned: Boolean(rows[0].is_pinned) } });
  } catch (err) {
    console.error('[admin/vault POST] Error:', err);
    res.status(500).json({ error: 'Failed to create vault item.' });
  }
});

router.patch('/vault/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid vault item ID.' });
      return;
    }
    const existingRows = await query(`SELECT * FROM vault_items WHERE id = ? LIMIT 1`, [id]);
    if (!existingRows.length) {
      res.status(404).json({ error: 'Vault item not found.' });
      return;
    }
    const cur = existingRows[0];
    const b = req.body || {};
    const kind = b.kind === 'snippet' ? 'snippet' : b.kind === 'prompt' ? 'prompt' : cur.kind;
    const title = b.title !== undefined ? String(b.title).trim().slice(0, 200) : cur.title;
    const category = b.category !== undefined ? String(b.category).trim().toLowerCase().slice(0, 80) || 'general' : cur.category;
    const language = b.language !== undefined ? String(b.language).trim().toLowerCase().slice(0, 40) : cur.language;
    const content = b.content !== undefined ? String(b.content) : cur.content;
    const tags = b.tags !== undefined ? JSON.stringify(normalizeStringArray(b.tags)) : JSON.stringify(normalizeStringArray(cur.tags));
    const notes = b.notes !== undefined ? String(b.notes).trim().slice(0, 500) : cur.notes;
    const isPinned = b.is_pinned !== undefined ? (b.is_pinned ? 1 : 0) : cur.is_pinned;

    await query(
      `UPDATE vault_items
       SET kind = ?, title = ?, category = ?, language = ?, content = ?, tags = ?, notes = ?, is_pinned = ?
       WHERE id = ?`,
      [kind, title, category, language, content, tags, notes, isPinned, id]
    );
    const rows = await query(`SELECT * FROM vault_items WHERE id = ? LIMIT 1`, [id]);
    res.json({ item: { ...rows[0], tags: normalizeStringArray(rows[0].tags), is_pinned: Boolean(rows[0].is_pinned) } });
  } catch (err) {
    console.error('[admin/vault PATCH] Error:', err);
    res.status(500).json({ error: 'Failed to update vault item.' });
  }
});

router.post('/vault/:id/copy', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ID' });
    return;
  }
  await query(`UPDATE vault_items SET copy_count = copy_count + 1 WHERE id = ?`, [id]);
  res.json({ ok: true });
});

router.delete('/vault/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid vault item ID.' });
      return;
    }
    await query(`DELETE FROM vault_items WHERE id = ?`, [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/vault DELETE] Error:', err);
    res.status(500).json({ error: 'Failed to delete vault item.' });
  }
});

router.get('/ideas', async (_req, res) => {
  try {
    const rows = await query(`SELECT * FROM ideas ORDER BY FIELD(priority, 'high', 'medium', 'low'), updated_at DESC, id DESC`);
    res.json({ items: rows.map((r) => ({ ...r, tags: normalizeStringArray(r.tags) })) });
  } catch (err) {
    console.error('[admin/ideas GET] Error:', err);
    res.status(500).json({ error: 'Failed to load ideas.' });
  }
});

router.post('/ideas', async (req, res) => {
  try {
    const b = req.body || {};
    const title = String(b.title || '').trim().slice(0, 220);
    if (!title) {
      res.status(400).json({ error: 'Idea title is required.' });
      return;
    }
    const kind = ['video', 'article', 'project', 'skill'].includes(b.kind) ? b.kind : 'video';
    const stage = ['idea', 'scripting', 'ready', 'published'].includes(b.stage) ? b.stage : 'idea';
    const priority = ['low', 'medium', 'high'].includes(b.priority) ? b.priority : 'medium';
    const hook = String(b.hook || '').trim().slice(0, 400);
    const refUrl = b.reference_url && isSafeHttpUrl(String(b.reference_url).trim()) ? String(b.reference_url).trim().slice(0, 500) : '';
    const notes = String(b.notes || '').trim();
    const tags = JSON.stringify(normalizeStringArray(b.tags));

    const result = await query(
      `INSERT INTO ideas (title, kind, stage, priority, hook, reference_url, notes, tags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [title, kind, stage, priority, hook, refUrl, notes, tags]
    );
    const rows = await query(`SELECT * FROM ideas WHERE id = ? LIMIT 1`, [result.insertId]);
    res.status(201).json({ item: { ...rows[0], tags: normalizeStringArray(rows[0].tags) } });
  } catch (err) {
    console.error('[admin/ideas POST] Error:', err);
    res.status(500).json({ error: 'Failed to create idea.' });
  }
});

router.patch('/ideas/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid idea ID.' });
      return;
    }
    const existingRows = await query(`SELECT * FROM ideas WHERE id = ? LIMIT 1`, [id]);
    if (!existingRows.length) {
      res.status(404).json({ error: 'Idea not found.' });
      return;
    }
    const cur = existingRows[0];
    const b = req.body || {};
    const title = b.title !== undefined ? String(b.title).trim().slice(0, 220) : cur.title;
    const kind = ['video', 'article', 'project', 'skill'].includes(b.kind) ? b.kind : cur.kind;
    const stage = ['idea', 'scripting', 'ready', 'published'].includes(b.stage) ? b.stage : cur.stage;
    const priority = ['low', 'medium', 'high'].includes(b.priority) ? b.priority : cur.priority;
    const hook = b.hook !== undefined ? String(b.hook).trim().slice(0, 400) : cur.hook;
    let refUrl = cur.reference_url;
    if (b.reference_url !== undefined) {
      const trimmed = String(b.reference_url || '').trim();
      refUrl = trimmed && isSafeHttpUrl(trimmed) ? trimmed.slice(0, 500) : '';
    }
    const notes = b.notes !== undefined ? String(b.notes).trim() : cur.notes;
    const tags = b.tags !== undefined ? JSON.stringify(normalizeStringArray(b.tags)) : JSON.stringify(normalizeStringArray(cur.tags));

    await query(
      `UPDATE ideas
       SET title = ?, kind = ?, stage = ?, priority = ?, hook = ?, reference_url = ?, notes = ?, tags = ?
       WHERE id = ?`,
      [title, kind, stage, priority, hook, refUrl, notes, tags, id]
    );
    const rows = await query(`SELECT * FROM ideas WHERE id = ? LIMIT 1`, [id]);
    res.json({ item: { ...rows[0], tags: normalizeStringArray(rows[0].tags) } });
  } catch (err) {
    console.error('[admin/ideas PATCH] Error:', err);
    res.status(500).json({ error: 'Failed to update idea.' });
  }
});

router.delete('/ideas/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid idea ID.' });
      return;
    }
    await query(`DELETE FROM ideas WHERE id = ?`, [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/ideas DELETE] Error:', err);
    res.status(500).json({ error: 'Failed to delete idea.' });
  }
});

router.post('/publish', async (req, res) => {
  const result = await triggerPublishWorkflow(req.session.adminUser.id);
  res.status(result.ok ? 200 : result.status || 500).json(result);
});

router.get('/export/all', async (_req, res) => {
  try {
    const [
      projects,
      articles,
      designRefs,
      skills,
      skillPlatforms,
      skillPlatformMap,
      publishLogs,
      shortLinks,
      siteProfile,
      vaultItems,
      ideas,
      specProjects,
      specWorkspaces,
    ] = await Promise.all([
      query(`SELECT * FROM projects ORDER BY sort_order ASC, id DESC`),
      query(`SELECT * FROM articles ORDER BY id DESC`),
      query(`SELECT * FROM design_refs ORDER BY sort_order ASC, id DESC`),
      query(`SELECT * FROM skills ORDER BY id DESC`),
      query(`SELECT * FROM skill_platforms ORDER BY sort_order ASC, id ASC`),
      query(`SELECT * FROM skill_platform_map ORDER BY skill_id ASC, platform_id ASC`),
      query(`SELECT * FROM publish_logs ORDER BY id DESC LIMIT 200`),
      query(`SELECT * FROM short_links ORDER BY id DESC`),
      query(`SELECT * FROM site_profile WHERE id = 1 LIMIT 1`),
      query(`SELECT * FROM vault_items ORDER BY is_pinned DESC, id DESC`),
      query(`SELECT * FROM ideas ORDER BY id DESC`),
      query(`SELECT * FROM spec_projects ORDER BY updated_at DESC, id DESC`),
      query(`SELECT * FROM spec_workspaces ORDER BY updated_at DESC, id DESC`),
    ]);

    const generatedAt = new Date().toISOString();
    const dateTag = generatedAt.slice(0, 10);
    const allData = {
      schema_version: 1,
      exported_at: generatedAt,
      source: config.portfolioSiteUrl,
      counts: {
        projects: projects.length,
        articles: articles.length,
        design_refs: designRefs.length,
        skills: skills.length,
        skill_platforms: skillPlatforms.length,
        skill_platform_map: skillPlatformMap.length,
        publish_logs: publishLogs.length,
        short_links: shortLinks.length,
      },
      projects,
      articles,
      design_refs: designRefs,
      skills,
      skill_platforms: skillPlatforms,
      skill_platform_map: skillPlatformMap,
      publish_logs: publishLogs,
      short_links: shortLinks,
      site_profile: siteProfile[0] || null,
      vault_items: vaultItems,
      ideas,
      spec_projects: specProjects,
      spec_workspaces: specWorkspaces,
    };

    const readmeLines = [
      `# reyhananf-cms Full Backup (${dateTag})`,
      '',
      `Exported at: ${generatedAt}`,
      `Target site: ${config.portfolioSiteUrl}`,
      '',
      '## Record Counts',
      `- projects: ${projects.length}`,
      `- articles: ${articles.length}`,
      `- design_refs: ${designRefs.length}`,
      `- skills: ${skills.length}`,
      `- skill_platforms: ${skillPlatforms.length}`,
      `- skill_platform_map: ${skillPlatformMap.length}`,
      `- publish_logs: ${publishLogs.length}`,
      '',
      '## Archive Structure',
      '- `data/all-data.json`: Combined snapshot of every table (excluding user passwords).',
      '- `data/*.json`: Individual table exports.',
      '- `uploads/*`: Uploaded cover images for projects, articles, and design refs.',
      '- `design_refs/<id>-<slug>/`: Per-reference AI brief (`README-FOR-AI.md`) + attached images/files.',
      '- `skills/<slug>/`: `SKILL.md` and uploaded `.zip`/`.md` packages.',
      '',
      '> Note: User accounts & password hashes are intentionally excluded for security.',
    ];

    const entries = [
      { name: 'README.md', data: readmeLines.join('\n') },
      { name: 'data/all-data.json', data: JSON.stringify(allData, null, 2) },
      { name: 'data/projects.json', data: JSON.stringify(projects, null, 2) },
      { name: 'data/articles.json', data: JSON.stringify(articles, null, 2) },
      { name: 'data/design_refs.json', data: JSON.stringify(designRefs, null, 2) },
      { name: 'data/skills.json', data: JSON.stringify(skills, null, 2) },
      { name: 'data/skill_platforms.json', data: JSON.stringify(skillPlatforms, null, 2) },
      { name: 'data/skill_platform_map.json', data: JSON.stringify(skillPlatformMap, null, 2) },
      { name: 'data/publish_logs.json', data: JSON.stringify(publishLogs, null, 2) },
      { name: 'data/short_links.json', data: JSON.stringify(shortLinks, null, 2) },
      { name: 'data/site_profile.json', data: JSON.stringify(siteProfile[0] || null, null, 2) },
      { name: 'data/vault_items.json', data: JSON.stringify(vaultItems, null, 2) },
      { name: 'data/ideas.json', data: JSON.stringify(ideas, null, 2) },
      { name: 'data/spec_projects.json', data: JSON.stringify(specProjects, null, 2) },
      { name: 'data/spec_workspaces.json', data: JSON.stringify(specWorkspaces, null, 2) },
    ];

    // Include uploaded cover images from storage/uploads
    if (fs.existsSync(config.uploadDir)) {
      for (const file of fs.readdirSync(config.uploadDir)) {
        if (file.startsWith('.')) continue;
        const full = path.join(config.uploadDir, file);
        if (fs.statSync(full).isFile()) {
          entries.push({ name: `uploads/${file}`, data: fs.readFileSync(full) });
        }
      }
    }

    // Include per-skill SKILL.md and uploaded package files
    for (const sk of skills) {
      const folder = `skills/${slugify(sk.slug || sk.name) || sk.id}`;
      entries.push({ name: `${folder}/SKILL.md`, data: sk.skill_md || '' });
      if (sk.package_file) {
        const safePkg = path.basename(sk.package_file);
        const pkgPath = path.resolve(config.skillFilesDir, safePkg);
        if (pkgPath.startsWith(config.skillFilesDir + path.sep) && fs.existsSync(pkgPath)) {
          entries.push({ name: `${folder}/${safePkg}`, data: fs.readFileSync(pkgPath) });
        }
      }
    }

    // Include per-design-ref AI briefs and attachments
    for (const ref of designRefs) {
      const folder = `design_refs/${ref.id}-${slugify(ref.title) || 'ref'}`;
      const { markdown, json } = buildDesignAiMarkdown(ref);
      entries.push({ name: `${folder}/README-FOR-AI.md`, data: markdown });
      entries.push({ name: `${folder}/design-ref.json`, data: JSON.stringify(json, null, 2) });

      const atts = parseAttachments(ref.attachments);
      for (let i = 0; i < atts.length; i++) {
        const att = atts[i];
        const filePath = resolveLocalAsset(att.filename, 'design_assets');
        if (!filePath) continue;
        const safeOrig = path.basename(att.original_name || att.filename).replace(/[^a-zA-Z0-9._-]/g, '_');
        entries.push({
          name: `${folder}/assets/${String(i + 1).padStart(2, '0')}-${safeOrig}`,
          data: fs.readFileSync(filePath),
        });
      }
    }

    const zipBuf = buildZipBuffer(entries);
    res
      .setHeader('Content-Type', 'application/zip')
      .setHeader('Content-Disposition', `attachment; filename="reyhananf-cms-backup-${dateTag}.zip"`)
      .setHeader('Content-Length', String(zipBuf.length))
      .send(zipBuf);
  } catch (err) {
    console.error('[admin/export/all] Error:', err);
    res.status(500).json({ error: 'Failed to export full backup ZIP.' });
  }
});

// -------------------------
// Spec Studio Workspaces CRUD & ZIP Export
// -------------------------
const SPEC_STAGES = new Set(['discovery', 'spec', 'approved', 'in_progress', 'audit', 'done']);
const SPEC_MODES = new Set(['lite', 'full']);
const SPEC_STACK_HINTS = {
  'laravel-livewire': {
    label: 'Laravel + Livewire / Vue / Blade',
    recon: 'Periksa routes/web.php, routes/api.php, app/Http/Controllers, app/Livewire, app/Models, dan database/migrations.',
    verify: 'php artisan test',
  },
  'nodejs-express': {
    label: 'Node.js + Express',
    recon: 'Periksa src/routes, src/config.js, middleware, schema DB, dan package.json.',
    verify: 'npm test',
  },
  'go-backend': {
    label: 'Go Backend',
    recon: 'Periksa cmd/, internal/, handler HTTP, repository/store, dan go.mod.',
    verify: 'go test ./...',
  },
  'nextjs-web': {
    label: 'Next.js / Frontend',
    recon: 'Periksa src/app atau pages/, components/, lib/api, dan build config.',
    verify: 'npm run build',
  },
  general: {
    label: 'General / Multi-stack',
    recon: 'Periksa entry point, konfigurasi utama, modul bisnis, dan test suite.',
    verify: 'Jalankan test suite utama proyek.',
  },
};

function parseJsonArray(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeSpecProject(row) {
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    repo_name: row.repo_name || '',
    stack_preset: row.stack_preset || 'laravel-livewire',
    description: row.description || '',
    rules_md: row.rules_md || '',
    architecture_md: row.architecture_md || '',
    spec_count: row.spec_count !== undefined ? Number(row.spec_count) : undefined,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function buildProjectStarterRules({ name, repoName, stackPreset }) {
  const repo = repoName || name;
  const templates = {
    'laravel-livewire': {
      rules_md: `# Rules: ${name} (Laravel + Livewire / Vue / Blade)
- **Target Repo:** ${repo}
- **Correctness & Blast Radius:** Ubah seminimal mungkin sesuai scope task. Jangan refactor modul lain tanpa diminta.
- **Validation & Security:**
  - Wajib pakai Form Request atau validasi eksplisit di boundary (controller / Livewire action).
  - Wajib authorization check (Policy / Gate / middleware) pada semua endpoint yang mengakses resource user/tenant.
  - Dilarang raw SQL string interpolation; selalu gunakan Eloquent / Query Builder binding.
- **Database & Migration:**
  - Migration harus aman di-rollback (method \`down()\` jelas) dan tambahkan index pada foreign key / kolom filter utama.
  - Hindari N+1 query dengan eager loading (\`with()\`).
- **Testing & Verifikasi:** Tambah test relevan lalu jalankan \`php artisan test\`.`,
      architecture_md: `# Architecture: ${name}
- **Recon Awal:** Cek \`routes/web.php\`, \`routes/api.php\`, \`app/Http/Controllers/\`, \`app/Livewire/\`, \`app/Models/\`, \`app/Services/\`, \`database/migrations/\`, dan \`tests/\`.
- **Pola Layer:** Route -> Controller / Livewire Component (tipis) -> Action / Service -> Eloquent Model / DB.`,
    },
    'nodejs-express': {
      rules_md: `# Rules: ${name} (Node.js + Express)
- **Target Repo:** ${repo}
- **ESM & Error Handling:** Gunakan \`async/await\` dengan \`try/catch\`, kembalikan error HTTP terstruktur tanpa membocorkan stack trace / SQL / secret.
- **Validation & Security:** Validasi input di boundary, pakai parameterized SQL (\`?\`), rate limit + \`crypto.timingSafeEqual\` untuk token privat, dan cegah path traversal.
- **Testing & Verifikasi:** Jalankan \`node --check\` dan \`npm test\`.`,
      architecture_md: `# Architecture: ${name}
- **Recon Awal:** Cek \`app.js\` / \`src/index.js\`, \`src/config.js\`, \`src/db.js\`, \`src/routes/\`, \`src/lib/\`, dan \`package.json\`.
- **Pola Layer:** Express Router -> Service/Helper -> MySQL Pool.`,
    },
    'go-backend': {
      rules_md: `# Rules: ${name} (Go Backend)
- **Target Repo:** ${repo}
- **Idiomatic Go:** Tangani semua error secara eksplisit (\`fmt.Errorf("...: %w", err)\`), teruskan \`context.Context\` dengan timeout, dan jaga graceful shutdown.
- **Security:** Validasi input request, gunakan parameterized SQL, dan jangan hardcode secret.
- **Testing & Verifikasi:** Jalankan \`go test ./...\` dan \`go vet ./...\`.`,
      architecture_md: `# Architecture: ${name}
- **Recon Awal:** Cek \`go.mod\`, \`cmd/\`, \`internal/handler/\`, \`internal/service/\`, \`internal/repository/\`, dan file config.
- **Prinsip Dependency:** Handler -> Service -> Repository.`,
    },
    'nextjs-web': {
      rules_md: `# Rules: ${name} (Next.js / Frontend)
- **Target Repo:** ${repo}
- **Design Discipline:** Konsisten dengan design tokens yang ada; tangani loading, empty, error, dan offline fallback state.
- **Security & A11y:** Jangan taruh secret di \`NEXT_PUBLIC_*\`; jaga semantic HTML, kontras, dan keyboard focus.
- **Testing & Verifikasi:** Jalankan \`npm run build\`.`,
      architecture_md: `# Architecture: ${name}
- **Recon Awal:** Cek \`src/app/\` (atau \`pages/\`), \`components/\`, \`lib/\`, \`data/\`, \`public/\`, dan \`next.config.*\`.`,
    },
    general: {
      rules_md: `# Rules: ${name}
- **Target Repo:** ${repo}
- Minimalkan blast radius; ikuti pola dan utilitas yang sudah ada di codebase.
- Validasi semua input di boundary dan tangani error secara eksplisit.
- Jangan ubah schema DB / kontrak API publik tanpa mencatat perubahan dan persetujuan.`,
      architecture_md: `# Architecture: ${name}
- **Recon Awal:** Periksa entry point, konfigurasi utama, modul bisnis, dan test suite.`,
    },
  };
  return templates[stackPreset] || templates.general;
}

function normalizeSpecWorkspace(row) {
  if (!row) return null;
  return {
    id: row.id,
    project_id: row.project_id ? Number(row.project_id) : null,
    project_name: row.project_name || null,
    project_slug: row.project_slug || null,
    slug: row.slug,
    title: row.title,
    repo_name: row.repo_name || '',
    stack_preset: row.stack_preset || 'laravel-livewire',
    mode: SPEC_MODES.has(row.mode) ? row.mode : 'full',
    stage: SPEC_STAGES.has(row.stage) ? row.stage : 'discovery',
    summary: row.summary || '',
    prd_md: row.prd_md || '',
    spec_md: row.spec_md || '',
    flow_md: row.flow_md || '',
    tasks_json: parseJsonArray(row.tasks_json),
    changes_json: parseJsonArray(row.changes_json),
    tags: normalizeStringArray(row.tags),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function buildSpecStarterTemplates({ title, slug, repoName, stackPreset, summary }) {
  const hint = SPEC_STACK_HINTS[stackPreset] || SPEC_STACK_HINTS.general;
  const repoLabel = repoName || slug;
  const dateIso = new Date().toISOString().slice(0, 10);
  const desc = summary || 'Tuliskan masalah utama, konteks bisnis, dan target hasil dari fitur ini.';

  return {
    prd_md: `# PRD: ${title} (\`${slug}\`)

- **Target Repo:** ${repoLabel}
- **Stack:** ${hint.label}
- **Tanggal:** ${dateIso}

## 1. Latar Belakang & Masalah
${desc}

## 2. Tujuan (Goals)
- [ ] Tujuan utama 1
- [ ] Tujuan utama 2

## 3. Non-Goals (Di Luar Scope)
- Hal yang sengaja tidak dikerjakan pada iterasi ini.

## 4. Aktor & User Stories
- Sebagai [aktor], saya ingin [aksi] agar [manfaat].

## 5. Open Questions & Asumsi
- [ ] Pertanyaan bisnis/teknis yang perlu dikonfirmasi sebelum coding.
`,
    spec_md: `# SPEC: ${title} (\`${slug}\`)

- **Stack:** ${hint.label}
- **Recon Awal:** ${hint.recon}

## 1. File / Modul Terdampak
- File baru: ...
- File diubah: ...

## 2. Kontrak API / Interface
- Endpoint / Action: ...
- Request: ...
- Response \`200\`: ...
- Error Matrix: \`400\`, \`401\`, \`403\`, \`404\`, \`422\`, \`500\`

## 3. Database & Migrasi
- Tidak ada / rincian tabel, kolom, index, dan migrasi idempotent.

## 4. Validasi, Keamanan & Edge Cases
- Validasi input di boundary: ...
- Auth / permission: ...
- Edge cases (null, kosong, duplikat, timeout): ...

## 5. Verifikasi & Acceptance Criteria
- Perintah verifikasi: \`${hint.verify}\`
1. *Given* ..., *When* ..., *Then* ...
`,
    flow_md: `# FLOW: ${title} (\`${slug}\`)

\`\`\`mermaid
flowchart TD
    A["Trigger / Request"] --> B{"Valid?"}
    B -- "Ya" --> C["Proses Bisnis"]
    B -- "Tidak" --> D["Error Response"]
    C --> E["Simpan & Return Result"]
\`\`\`

## Failure Paths & Fallback
| Kondisi Gagal | Perilaku |
| --- | --- |
| Input tidak valid | Return error terstruktur |
| External service timeout | Fail gracefully + log |
`,
  };
}

function renderTasksMarkdown(ws) {
  const lines = [`# TASKS: ${ws.title} (\`${ws.slug}\`)`, ''];
  if (!ws.tasks_json.length) {
    lines.push('Belum ada task.');
  } else {
    for (const t of ws.tasks_json) {
      const box = t.done ? '[x]' : '[ ]';
      const files = t.files ? ` (files: ${t.files})` : '';
      lines.push(`- ${box} ${t.id}: ${t.title}${files}`);
      const detail = String(t.details || t.description || '').trim();
      if (detail) {
        for (const dLine of detail.split(/\r?\n/)) {
          lines.push(`  ${dLine}`);
        }
      }
    }
  }
  lines.push('');
  return lines.join('\n');
}

function renderChangesMarkdown(ws) {
  const lines = [`# CHANGES: ${ws.title} (\`${ws.slug}\`)`, '', 'Log delta bug, spec_gap, dan change_request.', ''];
  if (!ws.changes_json.length) {
    lines.push('Belum ada entri perubahan.');
  } else {
    for (const c of ws.changes_json) {
      lines.push(`## ${c.id || 'CR'} | ${c.date || ''} | ${c.type || 'change_request'} | status: ${c.status || 'proposed'}`);
      lines.push(`- **Judul:** ${c.title || ''}`);
      lines.push(`- **Trigger:** ${c.trigger || ''}`);
      lines.push(`- **Dampak Dokumen:** ${c.doc_impact || '-'}`);
      lines.push(`- **Dampak Kode:** ${c.code_impact || '-'}`);
      if (c.issue_key || c.issue_url) {
        lines.push(`- **External Issue:** ${c.issue_key || ''}${c.issue_url ? ` (${c.issue_url})` : ''}`.trim());
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

router.get('/spec-projects', async (_req, res) => {
  try {
    const rows = await query(
      `SELECT p.*, COUNT(w.id) AS spec_count
       FROM spec_projects p
       LEFT JOIN spec_workspaces w ON w.project_id = p.id
       GROUP BY p.id
       ORDER BY p.updated_at DESC, p.id DESC`
    );
    res.json({ items: rows.map(normalizeSpecProject) });
  } catch (err) {
    console.error('[admin/spec-projects GET] Error:', err);
    res.status(500).json({ error: 'Failed to load master projects.' });
  }
});

router.post('/spec-projects', async (req, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim().slice(0, 180);
    if (!name) {
      res.status(400).json({ error: 'Project name is required.' });
      return;
    }
    const slug = slugify(b.slug || name).slice(0, 120);
    if (!slug) {
      res.status(400).json({ error: 'Valid slug is required.' });
      return;
    }
    const repoName = String(b.repo_name || '').trim().slice(0, 160);
    const stackPreset = Object.prototype.hasOwnProperty.call(SPEC_STACK_HINTS, b.stack_preset)
      ? b.stack_preset
      : 'laravel-livewire';
    const description = String(b.description || '').trim().slice(0, 2000);
    const starters = buildProjectStarterRules({ name, repoName, stackPreset });
    const rulesMd = typeof b.rules_md === 'string' && b.rules_md.trim() ? b.rules_md : starters.rules_md;
    const archMd = typeof b.architecture_md === 'string' && b.architecture_md.trim()
      ? b.architecture_md
      : starters.architecture_md;

    const result = await query(
      `INSERT INTO spec_projects (slug, name, repo_name, stack_preset, description, rules_md, architecture_md)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [slug, name, repoName, stackPreset, description, rulesMd, archMd]
    );
    const rows = await query(`SELECT *, 0 AS spec_count FROM spec_projects WHERE id = ? LIMIT 1`, [result.insertId]);
    res.status(201).json({ item: normalizeSpecProject(rows[0]) });
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ error: 'A master project with that slug already exists.' });
      return;
    }
    console.error('[admin/spec-projects POST] Error:', err);
    res.status(500).json({ error: 'Failed to create master project.' });
  }
});

router.patch('/spec-projects/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    const existingRows = await query(`SELECT * FROM spec_projects WHERE id = ? LIMIT 1`, [id]);
    if (!existingRows.length) {
      res.status(404).json({ error: 'Master project not found.' });
      return;
    }
    const cur = existingRows[0];
    const b = req.body || {};

    const name = b.name !== undefined ? String(b.name).trim().slice(0, 180) : cur.name;
    if (!name) {
      res.status(400).json({ error: 'Project name cannot be empty.' });
      return;
    }
    const repoName = b.repo_name !== undefined ? String(b.repo_name).trim().slice(0, 160) : (cur.repo_name || '');
    const stackPreset = b.stack_preset !== undefined && Object.prototype.hasOwnProperty.call(SPEC_STACK_HINTS, b.stack_preset)
      ? b.stack_preset
      : (cur.stack_preset || 'laravel-livewire');
    const description = b.description !== undefined ? String(b.description).trim().slice(0, 2000) : (cur.description || '');
    const rulesMd = b.rules_md !== undefined ? String(b.rules_md) : (cur.rules_md || '');
    const archMd = b.architecture_md !== undefined ? String(b.architecture_md) : (cur.architecture_md || '');

    await query(
      `UPDATE spec_projects
       SET name = ?, repo_name = ?, stack_preset = ?, description = ?, rules_md = ?, architecture_md = ?
       WHERE id = ?`,
      [name, repoName, stackPreset, description, rulesMd, archMd, id]
    );
    const rows = await query(
      `SELECT p.*, COUNT(w.id) AS spec_count
       FROM spec_projects p
       LEFT JOIN spec_workspaces w ON w.project_id = p.id
       WHERE p.id = ?
       GROUP BY p.id
       LIMIT 1`,
      [id]
    );
    res.json({ item: normalizeSpecProject(rows[0]) });
  } catch (err) {
    console.error('[admin/spec-projects PATCH] Error:', err);
    res.status(500).json({ error: 'Failed to update master project.' });
  }
});

router.delete('/spec-projects/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }
    await query(`DELETE FROM spec_projects WHERE id = ?`, [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/spec-projects DELETE] Error:', err);
    res.status(500).json({ error: 'Failed to delete master project.' });
  }
});

router.post('/skills/scan', async (req, res) => {
  try {
    const b = req.body || {};
    let content = typeof b.content === 'string' ? b.content : '';
    let skillName = String(b.name || '').trim();

    if (b.skill_id) {
      const id = Number(b.skill_id);
      if (!Number.isFinite(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid skill_id.' });
        return;
      }
      const rows = await query(`SELECT slug, name, skill_md FROM skills WHERE id = ? LIMIT 1`, [id]);
      if (!rows.length) {
        res.status(404).json({ error: 'Skill not found.' });
        return;
      }
      content = rows[0].skill_md || '';
      skillName = rows[0].slug || rows[0].name || '';
    }

    const report = scanSkillMarkdown(content, { name: skillName });
    res.json({ report });
  } catch (err) {
    console.error('[admin/skills/scan] Error:', err);
    res.status(500).json({ error: 'Failed to scan skill.' });
  }
});

router.get('/specs/mcp-info', async (_req, res) => {
  try {
    const [skillRows, connRows] = await Promise.all([
      query(`SELECT id, slug, version, package_file, status FROM skills WHERE slug = 'spec-studio-workflow' LIMIT 1`),
      query(
        `SELECT id, client_id, client_name, hostname, workspace_path, last_action, ip_address, last_seen_at,
                (TIMESTAMPDIFF(SECOND, last_seen_at, NOW()) <= 180) AS is_online
         FROM mcp_connections
         ORDER BY last_seen_at DESC
         LIMIT 20`
      ).catch(() => []),
    ]);
    const sk = skillRows[0] || null;
    const mcpEntry = path.join(ROOT_DIR, 'tools', 'spec-mcp', 'src', 'index.js').replace(/\\/g, '/');
    const wsRoot = ROOT_DIR.replace(/\\/g, '/');
    const connections = (Array.isArray(connRows) ? connRows : []).map((r) => ({
      ...r,
      is_online: Boolean(r.is_online),
    }));

    res.json({
      token_configured: Boolean(config.vaultApiToken),
      cms_base_url: config.cmsBaseUrl,
      mcp_entry_path: mcpEntry,
      workspace_root: wsRoot,
      online_count: connections.filter((c) => c.is_online).length,
      connections,
      skill: {
        slug: 'spec-studio-workflow',
        seeded: Boolean(sk),
        version: sk?.version || '1.0.0',
        has_zip: Boolean(sk?.package_file),
      },
    });
  } catch (err) {
    console.error('[admin/specs/mcp-info GET] Error:', err);
    res.status(500).json({ error: 'Failed to load MCP connection info.' });
  }
});

const revealTokenLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' },
});

router.post('/specs/reveal-token', revealTokenLimiter, async (req, res) => {
  try {
    const adminId = req.session?.adminUser?.id;
    if (!adminId) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!config.vaultApiToken) {
      res.status(404).json({ error: 'VAULT_API_TOKEN belum diset di file .env server.' });
      return;
    }
    const password = String(req.body?.password || '');
    if (!password) {
      res.status(400).json({ error: 'Masukkan password akun admin terlebih dulu.' });
      return;
    }
    const rows = await query(`SELECT id, password_hash FROM users WHERE id = ? LIMIT 1`, [adminId]);
    if (!rows.length) {
      res.status(401).json({ error: 'Akun admin tidak ditemukan.' });
      return;
    }
    const match = await bcrypt.compare(password, rows[0].password_hash);
    if (!match) {
      res.status(403).json({ error: 'Password salah.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.json({ token: config.vaultApiToken });
  } catch (err) {
    console.error('[admin/specs/reveal-token POST] Error:', err?.message || 'Error');
    res.status(500).json({ error: 'Gagal memverifikasi password.' });
  }
});

router.delete('/specs/mcp-connections/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid connection ID.' });
      return;
    }
    await query(`DELETE FROM mcp_connections WHERE id = ?`, [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/specs/mcp-connections DELETE] Error:', err);
    res.status(500).json({ error: 'Failed to remove connection record.' });
  }
});

router.get('/specs', async (req, res) => {
  try {
    const projectIdParam = req.query.project_id !== undefined ? Number(req.query.project_id) : null;
    const params = [];
    let whereSql = '';
    if (Number.isFinite(projectIdParam) && projectIdParam > 0) {
      whereSql = 'WHERE w.project_id = ?';
      params.push(projectIdParam);
    }
    const rows = await query(
      `SELECT w.*, p.name AS project_name, p.slug AS project_slug
       FROM spec_workspaces w
       LEFT JOIN spec_projects p ON p.id = w.project_id
       ${whereSql}
       ORDER BY w.updated_at DESC, w.id DESC`,
      params
    );
    res.json({ items: rows.map(normalizeSpecWorkspace) });
  } catch (err) {
    console.error('[admin/specs GET] Error:', err);
    res.status(500).json({ error: 'Failed to load spec workspaces.' });
  }
});

router.post('/specs', async (req, res) => {
  try {
    const b = req.body || {};
    const title = String(b.title || '').trim().slice(0, 200);
    if (!title) {
      res.status(400).json({ error: 'Project / feature title is required.' });
      return;
    }
    const slug = slugify(b.slug || title).slice(0, 120);
    if (!slug) {
      res.status(400).json({ error: 'Valid slug is required.' });
      return;
    }

    let projectId = null;
    let projRow = null;
    if (b.project_id !== undefined && b.project_id !== null && b.project_id !== '') {
      const parsedId = Number(b.project_id);
      if (Number.isFinite(parsedId) && parsedId > 0) {
        const projRows = await query(`SELECT * FROM spec_projects WHERE id = ? LIMIT 1`, [parsedId]);
        if (projRows.length) {
          projRow = projRows[0];
          projectId = projRow.id;
        }
      }
    }

    const repoName = String(b.repo_name || (projRow ? projRow.repo_name : '') || '').trim().slice(0, 160);
    const preferredStack = b.stack_preset || (projRow ? projRow.stack_preset : 'laravel-livewire');
    const stackPreset = Object.prototype.hasOwnProperty.call(SPEC_STACK_HINTS, preferredStack)
      ? preferredStack
      : 'laravel-livewire';
    const mode = SPEC_MODES.has(b.mode) ? b.mode : 'full';
    const stage = SPEC_STAGES.has(b.stage) ? b.stage : 'discovery';
    const summary = String(b.summary || '').trim().slice(0, 2000);
    const starters = buildSpecStarterTemplates({ title, slug, repoName, stackPreset, summary });

    const prdMd = typeof b.prd_md === 'string' && b.prd_md.trim() ? b.prd_md : starters.prd_md;
    const specMd = typeof b.spec_md === 'string' && b.spec_md.trim() ? b.spec_md : starters.spec_md;
    const flowMd = typeof b.flow_md === 'string' && b.flow_md.trim() ? b.flow_md : starters.flow_md;
    const tasksJson = JSON.stringify(parseJsonArray(b.tasks_json));
    const changesJson = JSON.stringify(parseJsonArray(b.changes_json));
    const tags = JSON.stringify(normalizeStringArray(b.tags));

    const result = await query(
      `INSERT INTO spec_workspaces (project_id, slug, title, repo_name, stack_preset, mode, stage, summary, prd_md, spec_md, flow_md, tasks_json, changes_json, tags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [projectId, slug, title, repoName, stackPreset, mode, stage, summary, prdMd, specMd, flowMd, tasksJson, changesJson, tags]
    );
    const rows = await query(
      `SELECT w.*, p.name AS project_name, p.slug AS project_slug
       FROM spec_workspaces w
       LEFT JOIN spec_projects p ON p.id = w.project_id
       WHERE w.id = ? LIMIT 1`,
      [result.insertId]
    );
    res.status(201).json({ item: normalizeSpecWorkspace(rows[0]) });
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      res.status(409).json({ error: 'A spec workspace with that slug already exists.' });
      return;
    }
    console.error('[admin/specs POST] Error:', err);
    res.status(500).json({ error: 'Failed to create spec workspace.' });
  }
});

router.patch('/specs/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid spec workspace ID.' });
      return;
    }
    const existingRows = await query(`SELECT * FROM spec_workspaces WHERE id = ? LIMIT 1`, [id]);
    if (!existingRows.length) {
      res.status(404).json({ error: 'Spec workspace not found.' });
      return;
    }
    const cur = existingRows[0];
    const b = req.body || {};

    const title = b.title !== undefined ? String(b.title).trim().slice(0, 200) : cur.title;
    if (!title) {
      res.status(400).json({ error: 'Title cannot be empty.' });
      return;
    }
    let projectId = cur.project_id || null;
    if (b.project_id !== undefined) {
      if (b.project_id === null || b.project_id === '') {
        projectId = null;
      } else {
        const parsedId = Number(b.project_id);
        projectId = Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null;
      }
    }
    const repoName = b.repo_name !== undefined ? String(b.repo_name).trim().slice(0, 160) : (cur.repo_name || '');
    const stackPreset = b.stack_preset !== undefined && Object.prototype.hasOwnProperty.call(SPEC_STACK_HINTS, b.stack_preset)
      ? b.stack_preset
      : (cur.stack_preset || 'laravel-livewire');
    const mode = b.mode !== undefined && SPEC_MODES.has(b.mode) ? b.mode : cur.mode;
    const stage = b.stage !== undefined && SPEC_STAGES.has(b.stage) ? b.stage : cur.stage;
    const summary = b.summary !== undefined ? String(b.summary).trim().slice(0, 2000) : (cur.summary || '');
    const prdMd = b.prd_md !== undefined ? String(b.prd_md) : (cur.prd_md || '');
    const specMd = b.spec_md !== undefined ? String(b.spec_md) : (cur.spec_md || '');
    const flowMd = b.flow_md !== undefined ? String(b.flow_md) : (cur.flow_md || '');
    const tasksJson = b.tasks_json !== undefined
      ? JSON.stringify(parseJsonArray(b.tasks_json))
      : JSON.stringify(parseJsonArray(cur.tasks_json));
    const changesJson = b.changes_json !== undefined
      ? JSON.stringify(parseJsonArray(b.changes_json))
      : JSON.stringify(parseJsonArray(cur.changes_json));
    const tags = b.tags !== undefined
      ? JSON.stringify(normalizeStringArray(b.tags))
      : JSON.stringify(normalizeStringArray(cur.tags));

    await query(
      `UPDATE spec_workspaces
       SET project_id = ?, title = ?, repo_name = ?, stack_preset = ?, mode = ?, stage = ?, summary = ?,
           prd_md = ?, spec_md = ?, flow_md = ?, tasks_json = ?, changes_json = ?, tags = ?
       WHERE id = ?`,
      [projectId, title, repoName, stackPreset, mode, stage, summary, prdMd, specMd, flowMd, tasksJson, changesJson, tags, id]
    );
    const rows = await query(
      `SELECT w.*, p.name AS project_name, p.slug AS project_slug
       FROM spec_workspaces w
       LEFT JOIN spec_projects p ON p.id = w.project_id
       WHERE w.id = ? LIMIT 1`,
      [id]
    );
    res.json({ item: normalizeSpecWorkspace(rows[0]) });
  } catch (err) {
    console.error('[admin/specs PATCH] Error:', err);
    res.status(500).json({ error: 'Failed to update spec workspace.' });
  }
});

router.delete('/specs/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid spec workspace ID.' });
      return;
    }
    await query(`DELETE FROM spec_workspaces WHERE id = ?`, [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/specs DELETE] Error:', err);
    res.status(500).json({ error: 'Failed to delete spec workspace.' });
  }
});

router.get('/specs/:id/export.zip', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid spec workspace ID.' });
      return;
    }
    const rows = await query(
      `SELECT w.*, p.name AS project_name, p.slug AS project_slug, p.rules_md AS project_rules_md
       FROM spec_workspaces w
       LEFT JOIN spec_projects p ON p.id = w.project_id
       WHERE w.id = ? LIMIT 1`,
      [id]
    );
    if (!rows.length) {
      res.status(404).json({ error: 'Spec workspace not found.' });
      return;
    }
    const ws = normalizeSpecWorkspace(rows[0]);
    const entries = [
      { name: 'PRD.md', data: ws.prd_md || `# PRD: ${ws.title}\n` },
      { name: 'SPEC.md', data: ws.spec_md || `# SPEC: ${ws.title}\n` },
      { name: 'FLOW.md', data: ws.flow_md || `# FLOW: ${ws.title}\n` },
      { name: 'TASKS.md', data: renderTasksMarkdown(ws) },
      { name: 'CHANGES.md', data: renderChangesMarkdown(ws) },
    ];
    if (rows[0].project_rules_md && String(rows[0].project_rules_md).trim()) {
      entries.push({ name: 'PROJECT-RULES.md', data: String(rows[0].project_rules_md) });
    }
    const zipBuf = buildZipBuffer(entries);
    res
      .setHeader('Content-Type', 'application/zip')
      .setHeader('Content-Disposition', `attachment; filename="${ws.slug}-spec-pack.zip"`)
      .setHeader('Content-Length', String(zipBuf.length))
      .send(zipBuf);
  } catch (err) {
    console.error('[admin/specs/export] Error:', err);
    res.status(500).json({ error: 'Failed to export spec pack ZIP.' });
  }
});

export default router;
