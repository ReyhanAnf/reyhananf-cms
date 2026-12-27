import express from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { query } from '../db.js';
import { normalizeStringArray, sha256Hex } from '../lib/sanitize.js';
import { classifyDevice, extractReferrerHost } from '../lib/telemetry.js';

const router = express.Router();

const downloadLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many download requests. Please try again in a minute.' },
});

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

export default router;
