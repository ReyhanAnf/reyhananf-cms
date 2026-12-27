import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';
import { pool, query } from '../src/db.js';
import { sha256Hex } from '../src/lib/sanitize.js';
import { buildZipBuffer } from '../src/lib/zip.js';

const SKILL_DIR = path.resolve('d:/07_PROJECTS/Personal/reyhananf.github.io/.agents/skills/ui-ux-pro-max');

function collectFiles(rootDir, currentDir = rootDir, entries = []) {
  for (const item of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const full = path.join(currentDir, item.name);
    if (item.isDirectory()) {
      if (item.name === '__pycache__' || item.name === 'node_modules' || item.name === '.git') continue;
      collectFiles(rootDir, full, entries);
    } else if (item.isFile()) {
      const rel = path.relative(rootDir, full).replace(/\\/g, '/');
      entries.push({ name: rel, data: fs.readFileSync(full) });
    }
  }
  return entries;
}

async function seedUiUxProMax() {
  if (!fs.existsSync(SKILL_DIR)) {
    throw new Error(`Skill directory not found at ${SKILL_DIR}`);
  }

  const skillMdPath = path.join(SKILL_DIR, 'SKILL.md');
  const skillJsonPath = path.join(SKILL_DIR, 'skill.json');
  const srcDir = path.join(SKILL_DIR, 'src');

  const skillMd = fs.readFileSync(skillMdPath, 'utf8');
  const meta = JSON.parse(fs.readFileSync(skillJsonPath, 'utf8'));

  // Package a lean, self-contained zip with SKILL.md, skill.json, LICENSE, and src/
  const zipEntries = [
    { name: 'SKILL.md', data: Buffer.from(skillMd, 'utf8') },
    { name: 'skill.json', data: fs.readFileSync(skillJsonPath) },
  ];
  const licensePath = path.join(SKILL_DIR, 'LICENSE');
  if (fs.existsSync(licensePath)) {
    zipEntries.push({ name: 'LICENSE', data: fs.readFileSync(licensePath) });
  }
  if (fs.existsSync(srcDir)) {
    const srcFiles = collectFiles(SKILL_DIR, srcDir, []);
    zipEntries.push(...srcFiles);
  }

  fs.mkdirSync(config.skillFilesDir, { recursive: true });
  const zipFilename = 'ui-ux-pro-max-v2.11.0.zip';
  const zipPath = path.join(config.skillFilesDir, zipFilename);
  const zipBuf = buildZipBuffer(zipEntries);
  fs.writeFileSync(zipPath, zipBuf);

  const checksum = sha256Hex(zipBuf);
  const slug = meta.name || 'ui-ux-pro-max';
  const name = meta.displayName || 'UI/UX Pro Max';
  const version = meta.version || '2.11.0';
  const category = 'design';
  const summary =
    meta.description ||
    'AI-powered design intelligence database with UI styles, color palettes, font pairings, UX guidelines, and chart types.';
  const repoUrl = meta.repository || 'https://github.com/nextlevelbuilder/ui-ux-pro-max-skill';
  const installCmd = 'npx ui-ux-pro-max-cli init --ai antigravity';

  await query(
    `INSERT INTO skills (
       slug, name, version, category, summary, skill_md,
       package_file, checksum_sha256, repo_url, install_cmd, status
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published')
     ON DUPLICATE KEY UPDATE
       name = VALUES(name),
       version = VALUES(version),
       category = VALUES(category),
       summary = VALUES(summary),
       skill_md = VALUES(skill_md),
       package_file = VALUES(package_file),
       checksum_sha256 = VALUES(checksum_sha256),
       repo_url = VALUES(repo_url),
       install_cmd = VALUES(install_cmd),
       status = VALUES(status)`,
    [slug, name, version, category, summary, skillMd, zipFilename, checksum, repoUrl, installCmd]
  );

  const skillRows = await query(`SELECT id FROM skills WHERE slug = ? LIMIT 1`, [slug]);
  const skillId = skillRows[0]?.id;
  if (!skillId) throw new Error('Failed to retrieve seeded skill ID');

  // Link compatible platforms already seeded in skill_platforms
  const targetPlatformSlugs = ['antigravity', 'claude-code', 'cursor', 'codex', 'opencode', 'general'];
  const platformRows = await query(
    `SELECT id, slug FROM skill_platforms WHERE slug IN (${targetPlatformSlugs.map(() => '?').join(',')})`,
    targetPlatformSlugs
  );
  for (const plat of platformRows) {
    await query(
      `INSERT IGNORE INTO skill_platform_map (skill_id, platform_id) VALUES (?, ?)`,
      [skillId, plat.id]
    );
  }

  console.log(
    `[seed:skills] Upserted '${name}' (v${version}), packaged ${zipEntries.length} files into ${zipFilename} (${Math.round(zipBuf.length / 1024)} KB), linked ${platformRows.length} platforms.`
  );
}

seedUiUxProMax()
  .catch((err) => {
    console.error('[seed:skills] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
