import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';
import { pool, query } from '../src/db.js';

const PORTFOLIO_DIR = path.resolve('d:/07_PROJECTS/Personal/reyhananf.github.io');
const PORTFOLIO_JSON = path.join(PORTFOLIO_DIR, 'data', 'portfolio.json');

function copyProjectImage(imagePath) {
  if (!imagePath || /^https?:\/\//i.test(imagePath)) return imagePath || null;
  const rel = imagePath.replace(/^\/+/, '');
  const srcPath = path.join(PORTFOLIO_DIR, 'public', rel);
  if (!fs.existsSync(srcPath)) {
    console.warn(`[seed:projects] Missing image file: ${srcPath}`);
    return null;
  }

  fs.mkdirSync(config.uploadDir, { recursive: true });
  const ext = path.extname(srcPath).toLowerCase() || '.png';
  const base = path.basename(srcPath, ext).toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  const destFilename = `project-${base}${ext}`;
  const destPath = path.join(config.uploadDir, destFilename);

  if (!fs.existsSync(destPath)) {
    fs.copyFileSync(srcPath, destPath);
  }
  return destFilename;
}

function cleanUrl(value) {
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed || trimmed === '#') return null;
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

async function upsertEntry(entry, kind, sortOrder) {
  const coverImage = copyProjectImage(entry.image);
  const techTags = JSON.stringify(Array.isArray(entry.tech) ? entry.tech : []);

  await query(
    `INSERT INTO projects (
       slug, kind, title, summary, cover_image, live_url, repo_url,
       category, tech_tags, is_featured, sort_order, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published')
     ON DUPLICATE KEY UPDATE
       kind = VALUES(kind),
       title = VALUES(title),
       summary = VALUES(summary),
       cover_image = COALESCE(VALUES(cover_image), cover_image),
       live_url = VALUES(live_url),
       repo_url = VALUES(repo_url),
       category = VALUES(category),
       tech_tags = VALUES(tech_tags),
       is_featured = VALUES(is_featured),
       sort_order = VALUES(sort_order),
       status = VALUES(status)`,
    [
      entry.slug,
      kind,
      entry.title,
      entry.description || '',
      coverImage,
      cleanUrl(entry.link),
      cleanUrl(entry.source),
      entry.category || 'fullstack',
      techTags,
      entry.featured ? 1 : 0,
      sortOrder,
    ]
  );
}

async function main() {
  if (!fs.existsSync(PORTFOLIO_JSON)) {
    throw new Error(`Portfolio snapshot not found at ${PORTFOLIO_JSON}`);
  }

  const data = JSON.parse(fs.readFileSync(PORTFOLIO_JSON, 'utf8'));
  const workItems = Array.isArray(data.projects) ? data.projects : [];
  const playgroundItems = Array.isArray(data.playground) ? data.playground : [];

  for (let i = 0; i < workItems.length; i++) {
    await upsertEntry(workItems[i], 'work', (i + 1) * 10);
  }
  for (let i = 0; i < playgroundItems.length; i++) {
    await upsertEntry(playgroundItems[i], 'playground', (i + 1) * 10);
  }

  console.log(
    `[seed:projects] Upserted ${workItems.length} selected work + ${playgroundItems.length} playground projects (covers copied to storage/uploads/).`
  );
}

main()
  .catch((err) => {
    console.error('[seed:projects] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
