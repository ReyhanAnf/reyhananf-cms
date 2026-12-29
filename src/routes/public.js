import express from 'express';
import rateLimit from 'express-rate-limit';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { query } from '../db.js';
import { isSafeHttpUrl, normalizeStringArray, sha256Hex, slugify } from '../lib/sanitize.js';
import { classifyDevice, extractReferrerHost } from '../lib/telemetry.js';
import { createMcpRouter } from './mcp.js';

const router = express.Router();

const downloadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many download requests. Please try again in a minute.' },
});

const vaultLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many vault requests. Please try again in a minute.' },
});

function verifyBearerToken(req, expectedToken) {
  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const provided = match[1].trim();
  if (!provided || !expectedToken) return false;
  const providedDigest = crypto.createHash('sha256').update(provided).digest();
  const expectedDigest = crypto.createHash('sha256').update(expectedToken).digest();
  return crypto.timingSafeEqual(providedDigest, expectedDigest);
}

function absoluteAssetUrl(filename) {
  if (!filename) return null;
  if (filename.startsWith('http://') || filename.startsWith('https://')) return filename;
  if (filename.startsWith('/')) return `${config.cmsBaseUrl}${filename}`;
  return `${config.cmsBaseUrl}/uploads/${encodeURIComponent(path.basename(filename))}`;
}

function buildInstallCommand(skill) {
  if (skill.install_cmd && skill.install_cmd.trim()) return skill.install_cmd.trim();
  const baseUrl = `${config.cmsBaseUrl}/api/v1/skills/${encodeURIComponent(skill.slug)}`;
  if (skill.package_file) {
    return `curl -fsSL "${baseUrl}/download" -o "${skill.slug}.zip" && unzip -o "${skill.slug}.zip" -d "${skill.slug}"`;
  }
  return `mkdir -p "${skill.slug}" && curl -fsSL "${baseUrl}/skill.md" -o "${skill.slug}/SKILL.md"`;
}

router.get('/health', async (_req, res) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ok', time: new Date().toISOString() });
  } catch (err) {
    console.error('[health] DB check failed:', err);
    res.status(503).json({ status: 'error', message: 'Database unavailable' });
  }
});

function mapProfileRow(row) {
  if (!row) return null;
  const parseArr = (raw) => {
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
  };
  return {
    full_name: row.full_name,
    role_title: row.role_title,
    headline: row.headline,
    headline_muted: row.headline_muted || '',
    bio: row.bio || '',
    location: row.location || '',
    availability: row.availability || '',
    email: row.email || '',
    github_url: row.github_url || '',
    linkedin_url: row.linkedin_url || '',
    resume_url: row.resume_url || '',
    working_with: parseArr(row.working_with),
    experiences: parseArr(row.experiences),
    tech_stack: row.tech_stack ? parseArr(row.tech_stack) : null,
    achievements: row.achievements ? parseArr(row.achievements) : null,
    updated_at: row.updated_at,
  };
}

router.get('/profile', async (_req, res) => {
  try {
    const rows = await query(`SELECT * FROM site_profile WHERE id = 1 LIMIT 1`);
    res.json({ profile: mapProfileRow(rows[0] || null) });
  } catch (err) {
    console.error('[api/profile] Error:', err);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

router.get('/portfolio', async (_req, res) => {
  try {
    const [profileRows, projectRows, articleRows, refRows] = await Promise.all([
      query(`SELECT * FROM site_profile WHERE id = 1 LIMIT 1`),
      query(
        `SELECT slug, kind, title, summary, cover_image, gallery, live_url, repo_url, category, tech_tags, is_featured, sort_order, updated_at
         FROM projects
         WHERE status = 'published'
         ORDER BY is_featured DESC, sort_order ASC, id DESC`
      ),
      query(
        `SELECT slug, title, excerpt, cover_image, content_html, tags, published_at, updated_at
         FROM articles
         WHERE status = 'published'
         ORDER BY published_at DESC, id DESC`
      ),
      query(
        `SELECT id, title, source_url, screenshot_image, attachments, tags, notes, sort_order, updated_at
         FROM design_refs
         WHERE status = 'published'
         ORDER BY sort_order ASC, id DESC`
      ),
    ]);

    const mapProject = (row) => {
      let gallery = [];
      try {
        gallery = Array.isArray(row.gallery)
          ? row.gallery
          : row.gallery
          ? JSON.parse(row.gallery)
          : [];
      } catch {
        gallery = [];
      }
      return {
        slug: row.slug,
        title: row.title,
        description: row.summary,
        image: absoluteAssetUrl(row.cover_image),
        gallery: gallery.map((item) => ({
          filename: item.filename,
          original_name: item.original_name || item.filename,
          caption: item.caption || '',
          url: absoluteAssetUrl(item.url || item.filename),
        })),
        link: row.live_url || '#',
        source: row.repo_url || '#',
        category: row.category || 'fullstack',
        tech: normalizeStringArray(row.tech_tags),
        featured: Boolean(row.is_featured),
        updated_at: row.updated_at,
      };
    };

    res.json({
      schema_version: 1,
      generated_at: new Date().toISOString(),
      profile: mapProfileRow(profileRows[0] || null),
      projects: projectRows.filter((r) => r.kind === 'work').map(mapProject),
      playground: projectRows.filter((r) => r.kind === 'playground').map(mapProject),
      articles: articleRows.map((row) => ({
        slug: row.slug,
        title: row.title,
        excerpt: row.excerpt || '',
        cover_image: absoluteAssetUrl(row.cover_image),
        content_html: row.content_html || '',
        tags: normalizeStringArray(row.tags),
        published_at: row.published_at || row.updated_at,
      })),
      design_refs: refRows.map((row) => {
        let parsedAtt = [];
        try {
          parsedAtt = Array.isArray(row.attachments)
            ? row.attachments
            : row.attachments
            ? JSON.parse(row.attachments)
            : [];
        } catch {
          parsedAtt = [];
        }
        return {
          id: String(row.id),
          title: row.title,
          source_url: row.source_url,
          screenshot: absoluteAssetUrl(row.screenshot_image),
          attachments: parsedAtt.map((a) => ({
            filename: a.filename,
            original_name: a.original_name || a.filename,
            kind: a.kind || 'file',
            caption: a.caption || '',
            url: a.url ? (a.url.startsWith('http') ? a.url : `${config.cmsBaseUrl}${a.url}`) : null,
          })),
          tags: normalizeStringArray(row.tags),
          notes: row.notes || '',
        };
      }),
    });
  } catch (err) {
    console.error('[api/portfolio] Error:', err);
    res.status(500).json({ error: 'Failed to load portfolio data' });
  }
});

router.get('/skills/registry.json', async (req, res) => {
  try {
    const platformFilter = typeof req.query.platform === 'string' ? req.query.platform.trim().toLowerCase() : '';
    const searchFilter = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const [skillRows, platformRows] = await Promise.all([
      query(
        `SELECT s.id, s.slug, s.name, s.version, s.category, s.summary, s.skill_md,
                s.package_file, s.checksum_sha256, s.repo_url, s.install_cmd,
                s.download_count, s.updated_at,
                GROUP_CONCAT(p.slug ORDER BY p.sort_order ASC, p.name ASC SEPARATOR ',') AS platforms_csv
         FROM skills s
         LEFT JOIN skill_platform_map spm ON spm.skill_id = s.id
         LEFT JOIN skill_platforms p ON p.id = spm.platform_id
         WHERE s.status = 'published'
         GROUP BY s.id
         ORDER BY s.name ASC`
      ),
      query(`SELECT slug, name, install_hint FROM skill_platforms ORDER BY sort_order ASC, name ASC`),
    ]);

    const normalized = skillRows.map((row) => ({
      ...row,
      platforms: row.platforms_csv ? row.platforms_csv.split(',').filter(Boolean) : [],
    }));

    const filtered = normalized.filter((row) => {
      const matchPlatform = !platformFilter || row.platforms.includes(platformFilter);
      const matchSearch =
        !searchFilter ||
        row.name.toLowerCase().includes(searchFilter) ||
        row.summary.toLowerCase().includes(searchFilter) ||
        row.category.toLowerCase().includes(searchFilter);
      return matchPlatform && matchSearch;
    });

    res.json({
      schema_version: 1,
      generated_at: new Date().toISOString(),
      platforms: platformRows,
      skills: filtered.map((row) => ({
        slug: row.slug,
        name: row.name,
        version: row.version,
        category: row.category,
        summary: row.summary,
        platforms: row.platforms,
        repo_url: row.repo_url || null,
        install_cmd: buildInstallCommand(row),
        skill_md_url: `${config.cmsBaseUrl}/api/v1/skills/${encodeURIComponent(row.slug)}/skill.md`,
        download_url: `${config.cmsBaseUrl}/api/v1/skills/${encodeURIComponent(row.slug)}/download`,
        fallback_url: `${config.portfolioSiteUrl}/synced/skills/${encodeURIComponent(row.slug)}/SKILL.md`,
        checksum_sha256: row.checksum_sha256 || sha256Hex(row.skill_md || ''),
        download_count: row.download_count,
        updated_at: row.updated_at,
      })),
    });
  } catch (err) {
    console.error('[api/skills/registry] Error:', err);
    res.status(500).json({ error: 'Failed to load skill registry' });
  }
});

router.get('/skills/:slug/skill.md', async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim();
    const rows = await query(
      `SELECT slug, skill_md FROM skills WHERE slug = ? AND status = 'published' LIMIT 1`,
      [slug]
    );
    if (!rows.length) {
      res.status(404).type('text/plain').send('Skill not found');
      return;
    }
    res.type('text/markdown; charset=utf-8').send(rows[0].skill_md || '');
  } catch (err) {
    console.error('[api/skills/md] Error:', err);
    res.status(500).type('text/plain').send('Failed to fetch SKILL.md');
  }
});

router.get('/skills/:slug/download', downloadLimiter, async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim();
    const rows = await query(
      `SELECT id, slug, skill_md, package_file FROM skills WHERE slug = ? AND status = 'published' LIMIT 1`,
      [slug]
    );
    if (!rows.length) {
      res.status(404).json({ error: 'Skill not found' });
      return;
    }

    const skill = rows[0];
    await query(`UPDATE skills SET download_count = download_count + 1 WHERE id = ?`, [skill.id]);
    query(
      `INSERT INTO skill_download_logs (skill_id, referrer_host, device_type) VALUES (?, ?, ?)`,
      [skill.id, extractReferrerHost(req), classifyDevice(req)]
    ).catch(() => {});

    if (skill.package_file) {
      const safeName = path.basename(skill.package_file);
      const resolved = path.resolve(config.skillFilesDir, safeName);
      if (resolved.startsWith(config.skillFilesDir + path.sep) && fs.existsSync(resolved)) {
        res.download(resolved, `${skill.slug}.zip`);
        return;
      }
    }

    res
      .setHeader('Content-Disposition', `attachment; filename="SKILL.md"`)
      .type('text/markdown; charset=utf-8')
      .send(skill.skill_md || '');
  } catch (err) {
    console.error('[api/skills/download] Error:', err);
    res.status(500).json({ error: 'Failed to download skill' });
  }
});

function extractClientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const raw = fwd || String(req.ip || req.socket?.remoteAddress || '');
  return raw.slice(0, 64);
}

function recordMcpClient(req, action = 'request') {
  try {
    const clientName = String(req.headers['x-mcp-client-name'] || 'spec-mcp').trim().slice(0, 120) || 'spec-mcp';
    const hostname = String(req.headers['x-mcp-hostname'] || '').trim().slice(0, 120);
    const workspace = String(req.headers['x-mcp-workspace'] || '').trim().slice(0, 255);
    const ip = extractClientIp(req);
    const rawId = String(req.headers['x-mcp-client-id'] || '').trim();
    const clientId = (rawId || `${clientName}@${hostname || 'unknown'}:${ip || 'local'}`).slice(0, 120);
    const safeAction = String(action || 'request').trim().slice(0, 120);

    return query(
      `INSERT INTO mcp_connections (client_id, client_name, hostname, workspace_path, last_action, ip_address, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE
         client_name = VALUES(client_name),
         hostname = VALUES(hostname),
         workspace_path = VALUES(workspace_path),
         last_action = VALUES(last_action),
         ip_address = VALUES(ip_address),
         last_seen_at = NOW()`,
      [clientId, clientName, hostname, workspace, safeAction, ip]
    ).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

router.get('/vault', vaultLimiter, async (req, res) => {
  if (!config.vaultApiToken) {
    res.status(503).json({ error: 'Vault API is disabled' });
    return;
  }
  if (!verifyBearerToken(req, config.vaultApiToken)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  recordMcpClient(req, 'vault:list');

  try {
    const kindFilter = typeof req.query.kind === 'string' ? req.query.kind.trim().toLowerCase() : '';
    const categoryFilter = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : '';
    const tagFilter = typeof req.query.tag === 'string' ? req.query.tag.trim().toLowerCase() : '';
    const qFilter = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const rows = await query(
      `SELECT id, kind, title, category, language, content, tags, notes, is_pinned, updated_at
       FROM vault_items
       ORDER BY is_pinned DESC, updated_at DESC, id DESC`
    );

    const items = rows
      .map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title,
        category: row.category || 'general',
        language: row.language || 'text',
        content: row.content || '',
        tags: normalizeStringArray(row.tags),
        notes: row.notes || '',
        is_pinned: Boolean(row.is_pinned),
        updated_at: row.updated_at,
      }))
      .filter((item) => {
        if (kindFilter && (kindFilter === 'prompt' || kindFilter === 'snippet') && item.kind !== kindFilter) {
          return false;
        }
        if (categoryFilter && String(item.category).toLowerCase() !== categoryFilter) {
          return false;
        }
        if (tagFilter && !item.tags.some((t) => String(t).toLowerCase() === tagFilter)) {
          return false;
        }
        if (qFilter) {
          const hay = `${item.title} ${item.category} ${item.notes} ${item.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(qFilter)) return false;
        }
        return true;
      });

    res.json({
      schema_version: 1,
      generated_at: new Date().toISOString(),
      items,
    });
  } catch (err) {
    console.error('[api/vault] Error:', err);
    res.status(500).json({ error: 'Failed to load vault items' });
  }
});

const PUBLIC_SPEC_STAGES = new Set(['discovery', 'spec', 'approved', 'in_progress', 'audit', 'done']);
const PUBLIC_SPEC_MODES = new Set(['lite', 'full']);
const PUBLIC_CHANGE_TYPES = new Set(['bug', 'spec_gap', 'change_request']);
const PUBLIC_CHANGE_STATUSES = new Set(['proposed', 'approved', 'rejected', 'done']);

function parseJsonArraySafe(raw) {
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

function mapPublicSpecRow(row) {
  return {
    id: row.id,
    project_id: row.project_id ? Number(row.project_id) : null,
    project_slug: row.project_slug || null,
    project_name: row.project_name || null,
    project_rules_md: row.project_rules_md || '',
    project_architecture_md: row.project_architecture_md || '',
    slug: row.slug,
    title: row.title,
    repo_name: row.repo_name || '',
    stack_preset: row.stack_preset || 'laravel-livewire',
    mode: row.mode || 'full',
    stage: row.stage || 'discovery',
    summary: row.summary || '',
    prd_md: row.prd_md || '',
    spec_md: row.spec_md || '',
    flow_md: row.flow_md || '',
    tasks_json: parseJsonArraySafe(row.tasks_json),
    changes_json: parseJsonArraySafe(row.changes_json),
    tags: normalizeStringArray(row.tags),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function requireVaultApiToken(req, res) {
  if (!config.vaultApiToken) {
    res.status(503).json({ error: 'API sync is disabled' });
    return false;
  }
  if (!verifyBearerToken(req, config.vaultApiToken)) {
    res.status(401).json({ error: 'Unauthorized' });
    return false;
  }
  return true;
}

const STACK_PRESET_MAP = {
  'laravel-livewire': 'laravel-livewire',
  laravel: 'laravel-livewire',
  livewire: 'laravel-livewire',
  'nodejs-express': 'nodejs-express',
  node: 'nodejs-express',
  nodejs: 'nodejs-express',
  express: 'nodejs-express',
  'go-backend': 'go-backend',
  go: 'go-backend',
  golang: 'go-backend',
  'nextjs-web': 'nextjs-web',
  next: 'nextjs-web',
  nextjs: 'nextjs-web',
  react: 'nextjs-web',
  general: 'general',
};

function normalizeStackPreset(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return STACK_PRESET_MAP[key] || 'general';
}

router.get('/spec-projects', vaultLimiter, async (req, res) => {
  if (!requireVaultApiToken(req, res)) return;
  recordMcpClient(req, 'projects:read');
  try {
    const slugFilter = typeof req.query.slug === 'string' ? req.query.slug.trim().toLowerCase() : '';
    const rows = await query(
      `SELECT id, slug, name, repo_name, stack_preset, description, rules_md, architecture_md, created_at, updated_at
       FROM spec_projects
       ORDER BY updated_at DESC, id DESC`
    );
    const items = rows.filter((r) => !slugFilter || String(r.slug).toLowerCase() === slugFilter);
    res.json({
      schema_version: 1,
      generated_at: new Date().toISOString(),
      items,
    });
  } catch (err) {
    console.error('[api/spec-projects] Error:', err);
    res.status(500).json({ error: 'Failed to load master projects' });
  }
});

router.post('/spec-projects/upsert', vaultLimiter, async (req, res) => {
  if (!requireVaultApiToken(req, res)) return;
  recordMcpClient(req, 'projects:upsert');
  try {
    const b = req.body || {};
    const slug = slugify(b.slug || b.name || '').slice(0, 120);
    if (!slug) {
      res.status(400).json({ error: 'Valid slug or name is required.' });
      return;
    }

    const existingRows = await query(`SELECT * FROM spec_projects WHERE slug = ? LIMIT 1`, [slug]);
    if (existingRows.length) {
      const cur = existingRows[0];
      const name = b.name !== undefined && String(b.name).trim() ? String(b.name).trim().slice(0, 180) : cur.name;
      const repoName = b.repo_name !== undefined ? String(b.repo_name).trim().slice(0, 160) : (cur.repo_name || '');
      const stackPreset = b.stack_preset !== undefined && String(b.stack_preset).trim()
        ? normalizeStackPreset(b.stack_preset)
        : (cur.stack_preset || 'general');
      const description = b.description !== undefined ? String(b.description).trim().slice(0, 2000) : (cur.description || '');
      const rulesMd = b.rules_md !== undefined ? String(b.rules_md) : (cur.rules_md || '');
      const archMd = b.architecture_md !== undefined ? String(b.architecture_md) : (cur.architecture_md || '');

      await query(
        `UPDATE spec_projects
         SET name = ?, repo_name = ?, stack_preset = ?, description = ?, rules_md = ?, architecture_md = ?
         WHERE id = ?`,
        [name, repoName, stackPreset, description, rulesMd, archMd, cur.id]
      );
      const rows = await query(`SELECT * FROM spec_projects WHERE id = ? LIMIT 1`, [cur.id]);
      res.json({ action: 'updated', project: rows[0] });
      return;
    }

    const name = String(b.name || '').trim().slice(0, 180);
    if (!name) {
      res.status(400).json({ error: 'name is required when creating a new master project.' });
      return;
    }
    const repoName = String(b.repo_name || slug).trim().slice(0, 160);
    const stackPreset = normalizeStackPreset(b.stack_preset);
    const description = String(b.description || '').trim().slice(0, 2000);
    const rulesMd = String(b.rules_md || '');
    const archMd = String(b.architecture_md || '');

    const result = await query(
      `INSERT INTO spec_projects (slug, name, repo_name, stack_preset, description, rules_md, architecture_md)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [slug, name, repoName, stackPreset, description, rulesMd, archMd]
    );
    const rows = await query(`SELECT * FROM spec_projects WHERE id = ? LIMIT 1`, [result.insertId]);
    res.status(201).json({ action: 'created', project: rows[0] });
  } catch (err) {
    console.error('[api/spec-projects/upsert] Error:', err);
    res.status(500).json({ error: 'Failed to upsert master project.' });
  }
});

router.get('/specs', vaultLimiter, async (req, res) => {
  if (!requireVaultApiToken(req, res)) return;
  recordMcpClient(req, 'specs:read');

  try {
    const slugFilter = typeof req.query.slug === 'string' ? req.query.slug.trim().toLowerCase() : '';
    const stageFilter = typeof req.query.stage === 'string' ? req.query.stage.trim().toLowerCase() : '';
    const projectSlugFilter = typeof req.query.project_slug === 'string' ? req.query.project_slug.trim().toLowerCase() : '';

    const rows = await query(
      `SELECT w.id, w.project_id, w.slug, w.title, w.repo_name, w.stack_preset, w.mode, w.stage,
              w.summary, w.prd_md, w.spec_md, w.flow_md, w.tasks_json, w.changes_json, w.tags,
              w.created_at, w.updated_at,
              p.slug AS project_slug, p.name AS project_name,
              p.rules_md AS project_rules_md, p.architecture_md AS project_architecture_md
       FROM spec_workspaces w
       LEFT JOIN spec_projects p ON p.id = w.project_id
       ORDER BY w.updated_at DESC, w.id DESC`
    );

    const items = rows
      .map(mapPublicSpecRow)
      .filter((item) => {
        if (slugFilter && item.slug.toLowerCase() !== slugFilter) return false;
        if (stageFilter && item.stage.toLowerCase() !== stageFilter) return false;
        if (projectSlugFilter && String(item.project_slug || '').toLowerCase() !== projectSlugFilter) return false;
        return true;
      });

    res.json({
      schema_version: 1,
      generated_at: new Date().toISOString(),
      items,
    });
  } catch (err) {
    console.error('[api/specs] Error:', err);
    res.status(500).json({ error: 'Failed to load spec workspaces' });
  }
});

router.post('/specs/upsert', vaultLimiter, async (req, res) => {
  if (!requireVaultApiToken(req, res)) return;
  recordMcpClient(req, 'specs:upsert');
  try {
    const b = req.body || {};
    const slug = slugify(b.slug || b.title || '').slice(0, 120);
    if (!slug) {
      res.status(400).json({ error: 'Valid slug or title is required.' });
      return;
    }

    let projRow = null;
    if (typeof b.project_slug === 'string' && b.project_slug.trim()) {
      const pRows = await query(
        `SELECT * FROM spec_projects WHERE LOWER(slug) = LOWER(?) LIMIT 1`,
        [b.project_slug.trim()]
      );
      if (!pRows.length) {
        res.status(404).json({ error: `Master project "${b.project_slug.trim()}" not found.` });
        return;
      }
      projRow = pRows[0];
    }

    const existingRows = await query(`SELECT * FROM spec_workspaces WHERE slug = ? LIMIT 1`, [slug]);
    if (existingRows.length) {
      const cur = existingRows[0];
      const projectId = projRow ? projRow.id : (b.project_id === null ? null : cur.project_id);
      const title = b.title !== undefined && String(b.title).trim() ? String(b.title).trim().slice(0, 200) : cur.title;
      const repoName = b.repo_name !== undefined ? String(b.repo_name).trim().slice(0, 160) : (cur.repo_name || '');
      const stackPreset = b.stack_preset !== undefined && String(b.stack_preset).trim()
        ? String(b.stack_preset).trim().slice(0, 80)
        : (cur.stack_preset || 'laravel-livewire');
      const mode = b.mode !== undefined && PUBLIC_SPEC_MODES.has(b.mode) ? b.mode : cur.mode;
      const stage = b.stage !== undefined && PUBLIC_SPEC_STAGES.has(b.stage) ? b.stage : cur.stage;
      const summary = b.summary !== undefined ? String(b.summary).trim().slice(0, 2000) : (cur.summary || '');
      const prdMd = b.prd_md !== undefined ? String(b.prd_md) : (cur.prd_md || '');
      const specMd = b.spec_md !== undefined ? String(b.spec_md) : (cur.spec_md || '');
      const flowMd = b.flow_md !== undefined ? String(b.flow_md) : (cur.flow_md || '');
      const tasksJson = b.tasks_json !== undefined
        ? JSON.stringify(parseJsonArraySafe(b.tasks_json))
        : JSON.stringify(parseJsonArraySafe(cur.tasks_json));
      const changesJson = b.changes_json !== undefined
        ? JSON.stringify(parseJsonArraySafe(b.changes_json))
        : JSON.stringify(parseJsonArraySafe(cur.changes_json));
      const tags = b.tags !== undefined
        ? JSON.stringify(normalizeStringArray(b.tags))
        : JSON.stringify(normalizeStringArray(cur.tags));

      await query(
        `UPDATE spec_workspaces
         SET project_id = ?, title = ?, repo_name = ?, stack_preset = ?, mode = ?, stage = ?, summary = ?,
             prd_md = ?, spec_md = ?, flow_md = ?, tasks_json = ?, changes_json = ?, tags = ?
         WHERE id = ?`,
        [projectId, title, repoName, stackPreset, mode, stage, summary, prdMd, specMd, flowMd, tasksJson, changesJson, tags, cur.id]
      );
      const rows = await query(
        `SELECT w.*, p.slug AS project_slug, p.name AS project_name,
                p.rules_md AS project_rules_md, p.architecture_md AS project_architecture_md
         FROM spec_workspaces w
         LEFT JOIN spec_projects p ON p.id = w.project_id
         WHERE w.id = ? LIMIT 1`,
        [cur.id]
      );
      res.json({ action: 'updated', item: mapPublicSpecRow(rows[0]) });
      return;
    }

    const title = String(b.title || '').trim().slice(0, 200);
    if (!title) {
      res.status(400).json({ error: 'title is required when creating a new spec workspace.' });
      return;
    }
    const repoName = String(b.repo_name || (projRow ? projRow.repo_name : '') || '').trim().slice(0, 160);
    const stackPreset = String(b.stack_preset || (projRow ? projRow.stack_preset : 'laravel-livewire')).trim().slice(0, 80);
    const mode = PUBLIC_SPEC_MODES.has(b.mode) ? b.mode : 'full';
    const stage = PUBLIC_SPEC_STAGES.has(b.stage) ? b.stage : 'spec';
    const summary = String(b.summary || '').trim().slice(0, 2000);

    const result = await query(
      `INSERT INTO spec_workspaces (project_id, slug, title, repo_name, stack_preset, mode, stage, summary, prd_md, spec_md, flow_md, tasks_json, changes_json, tags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        projRow ? projRow.id : null,
        slug,
        title,
        repoName,
        stackPreset,
        mode,
        stage,
        summary,
        String(b.prd_md || ''),
        String(b.spec_md || ''),
        String(b.flow_md || ''),
        JSON.stringify(parseJsonArraySafe(b.tasks_json)),
        JSON.stringify(parseJsonArraySafe(b.changes_json)),
        JSON.stringify(normalizeStringArray(b.tags)),
      ]
    );
    const rows = await query(
      `SELECT w.*, p.slug AS project_slug, p.name AS project_name,
              p.rules_md AS project_rules_md, p.architecture_md AS project_architecture_md
       FROM spec_workspaces w
       LEFT JOIN spec_projects p ON p.id = w.project_id
       WHERE w.id = ? LIMIT 1`,
      [result.insertId]
    );
    res.status(201).json({ action: 'created', item: mapPublicSpecRow(rows[0]) });
  } catch (err) {
    console.error('[api/specs/upsert] Error:', err);
    res.status(500).json({ error: 'Failed to upsert spec workspace.' });
  }
});

router.post('/specs/:slug/changes', vaultLimiter, async (req, res) => {
  if (!requireVaultApiToken(req, res)) return;
  recordMcpClient(req, 'specs:log_change');
  try {
    const slug = String(req.params.slug || '').trim();
    const existingRows = await query(`SELECT * FROM spec_workspaces WHERE slug = ? LIMIT 1`, [slug]);
    if (!existingRows.length) {
      res.status(404).json({ error: `Spec workspace "${slug}" not found.` });
      return;
    }
    const cur = existingRows[0];
    const b = req.body || {};
    const title = String(b.title || '').trim().slice(0, 200);
    if (!title) {
      res.status(400).json({ error: 'Change title is required.' });
      return;
    }
    const changes = parseJsonArraySafe(cur.changes_json);
    let maxNum = 0;
    for (const c of changes) {
      const m = String(c?.id || '').match(/CR-(\d+)/i);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    const rawIssueUrl = String(b.issue_url || '').trim().slice(0, 500);
    const issueUrl = rawIssueUrl && isSafeHttpUrl(rawIssueUrl) ? rawIssueUrl : '';
    const entry = {
      id: `CR-${String(maxNum + 1).padStart(3, '0')}`,
      date: new Date().toISOString().slice(0, 10),
      type: PUBLIC_CHANGE_TYPES.has(b.type) ? b.type : 'change_request',
      title,
      trigger: String(b.trigger || '-').trim().slice(0, 1000),
      doc_impact: String(b.doc_impact || '-').trim().slice(0, 500),
      code_impact: String(b.code_impact || '-').trim().slice(0, 500),
      issue_key: String(b.issue_key || '').trim().slice(0, 60),
      issue_url: issueUrl,
      status: PUBLIC_CHANGE_STATUSES.has(b.status) ? b.status : 'proposed',
    };
    const nextChanges = [entry, ...changes];
    await query(`UPDATE spec_workspaces SET changes_json = ? WHERE id = ?`, [JSON.stringify(nextChanges), cur.id]);
    const rows = await query(
      `SELECT w.*, p.slug AS project_slug, p.name AS project_name,
              p.rules_md AS project_rules_md, p.architecture_md AS project_architecture_md
       FROM spec_workspaces w
       LEFT JOIN spec_projects p ON p.id = w.project_id
       WHERE w.id = ? LIMIT 1`,
      [cur.id]
    );
    res.status(201).json({ entry, item: mapPublicSpecRow(rows[0]) });
  } catch (err) {
    console.error('[api/specs/changes] Error:', err);
    res.status(500).json({ error: 'Failed to log spec change.' });
  }
});

router.patch('/specs/:slug/changes/:changeId', vaultLimiter, async (req, res) => {
  if (!requireVaultApiToken(req, res)) return;
  recordMcpClient(req, 'specs:update_change');
  try {
    const slug = String(req.params.slug || '').trim();
    const changeId = String(req.params.changeId || '').trim().toUpperCase();
    const existingRows = await query(`SELECT * FROM spec_workspaces WHERE slug = ? LIMIT 1`, [slug]);
    if (!existingRows.length) {
      res.status(404).json({ error: `Spec workspace "${slug}" not found.` });
      return;
    }
    const cur = existingRows[0];
    const changes = parseJsonArraySafe(cur.changes_json);
    const idx = changes.findIndex((c) => String(c?.id || '').toUpperCase() === changeId);
    if (idx < 0) {
      res.status(404).json({ error: `Change "${changeId}" not found in "${slug}".` });
      return;
    }
    const prev = changes[idx];
    const b = req.body || {};
    let issueUrl = prev.issue_url || '';
    if (b.issue_url !== undefined) {
      const rawUrl = String(b.issue_url || '').trim().slice(0, 500);
      issueUrl = rawUrl && isSafeHttpUrl(rawUrl) ? rawUrl : '';
    }
    const updated = {
      ...prev,
      type: b.type !== undefined && PUBLIC_CHANGE_TYPES.has(b.type) ? b.type : prev.type,
      title: b.title !== undefined && String(b.title).trim() ? String(b.title).trim().slice(0, 200) : prev.title,
      trigger: b.trigger !== undefined ? String(b.trigger || '-').trim().slice(0, 1000) : prev.trigger,
      doc_impact: b.doc_impact !== undefined ? String(b.doc_impact || '-').trim().slice(0, 500) : prev.doc_impact,
      code_impact: b.code_impact !== undefined ? String(b.code_impact || '-').trim().slice(0, 500) : prev.code_impact,
      issue_key: b.issue_key !== undefined ? String(b.issue_key || '').trim().slice(0, 60) : (prev.issue_key || ''),
      issue_url: issueUrl,
      status: b.status !== undefined && PUBLIC_CHANGE_STATUSES.has(b.status) ? b.status : prev.status,
    };
    const nextChanges = changes.map((c, i) => (i === idx ? updated : c));
    await query(`UPDATE spec_workspaces SET changes_json = ? WHERE id = ?`, [JSON.stringify(nextChanges), cur.id]);
    const rows = await query(
      `SELECT w.*, p.slug AS project_slug, p.name AS project_name,
              p.rules_md AS project_rules_md, p.architecture_md AS project_architecture_md
       FROM spec_workspaces w
       LEFT JOIN spec_projects p ON p.id = w.project_id
       WHERE w.id = ? LIMIT 1`,
      [cur.id]
    );
    res.json({ entry: updated, item: mapPublicSpecRow(rows[0]) });
  } catch (err) {
    console.error('[api/specs/changes PATCH] Error:', err);
    res.status(500).json({ error: 'Failed to update spec change.' });
  }
});

router.post('/mcp/ping', vaultLimiter, async (req, res) => {
  if (!requireVaultApiToken(req, res)) return;
  const action = String(req.body?.action || 'heartbeat').trim().slice(0, 120);
  await recordMcpClient(req, action);
  res.json({ ok: true, server_time: new Date().toISOString() });
});

router.post('/skills/upsert', vaultLimiter, async (req, res) => {
  if (!requireVaultApiToken(req, res)) return;
  recordMcpClient(req, 'skills:upsert');
  try {
    const b = req.body || {};
    const slug = slugify(b.slug || b.name || '').slice(0, 160);
    if (!slug) {
      res.status(400).json({ error: 'Valid slug or name is required.' });
      return;
    }
    const existingRows = await query(`SELECT * FROM skills WHERE slug = ? LIMIT 1`, [slug]);
    const skillMd = b.skill_md !== undefined ? String(b.skill_md) : (existingRows[0]?.skill_md || '');
    if (!skillMd.trim()) {
      res.status(400).json({ error: 'skill_md is required.' });
      return;
    }
    const checksum = sha256Hex(skillMd);
    const status = b.status === 'published' || b.status === 'draft'
      ? b.status
      : (existingRows[0]?.status || 'draft');
    const rawRepoUrl = b.repo_url !== undefined ? String(b.repo_url || '').trim().slice(0, 500) : (existingRows[0]?.repo_url || '');
    const repoUrl = rawRepoUrl && isSafeHttpUrl(rawRepoUrl) ? rawRepoUrl : '';
    const installCmd = b.install_cmd !== undefined ? String(b.install_cmd || '').trim().slice(0, 600) : (existingRows[0]?.install_cmd || '');
    const category = String(b.category || existingRows[0]?.category || 'workflow').trim().slice(0, 80) || 'workflow';
    const version = String(b.version || existingRows[0]?.version || '1.0.0').trim().slice(0, 40) || '1.0.0';
    const summary = String(b.summary !== undefined ? b.summary : (existingRows[0]?.summary || '')).trim().slice(0, 1000);
    const name = String(b.name || existingRows[0]?.name || slug).trim().slice(0, 180);

    let action = 'created';
    let skillId = null;
    if (existingRows.length) {
      action = 'updated';
      skillId = existingRows[0].id;
      await query(
        `UPDATE skills
         SET name = ?, version = ?, category = ?, summary = ?, skill_md = ?,
             checksum_sha256 = ?, repo_url = ?, install_cmd = ?, status = ?
         WHERE id = ?`,
        [name, version, category, summary, skillMd, checksum, repoUrl || null, installCmd || null, status, skillId]
      );
    } else {
      const result = await query(
        `INSERT INTO skills (slug, name, version, category, summary, skill_md, checksum_sha256, repo_url, install_cmd, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [slug, name, version, category, summary, skillMd, checksum, repoUrl || null, installCmd || null, status]
      );
      skillId = result.insertId;
    }

    if (Array.isArray(b.platforms) && b.platforms.length > 0 && skillId) {
      const slugs = b.platforms.map((p) => String(p || '').trim().toLowerCase()).filter(Boolean);
      if (slugs.length > 0) {
        const platRows = await query(
          `SELECT id FROM skill_platforms WHERE slug IN (${slugs.map(() => '?').join(',')})`,
          slugs
        );
        for (const pr of platRows) {
          await query(`INSERT IGNORE INTO skill_platform_map (skill_id, platform_id) VALUES (?, ?)`, [skillId, pr.id]);
        }
      }
    }

    const rows = await query(
      `SELECT id, slug, name, version, category, summary, checksum_sha256, repo_url, install_cmd, download_count, status, updated_at
       FROM skills WHERE id = ? LIMIT 1`,
      [skillId]
    );
    res.status(action === 'created' ? 201 : 200).json({ action, skill: rows[0] });
  } catch (err) {
    console.error('[api/skills/upsert] Error:', err);
    res.status(500).json({ error: 'Failed to upsert skill.' });
  }
});

// Remote stateless Streamable HTTP MCP endpoint (POST /api/v1/mcp)
router.use('/mcp', createMcpRouter({ verifyBearerToken, recordMcpClient }));

export default router;
