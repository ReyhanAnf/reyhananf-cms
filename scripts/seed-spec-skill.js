import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';
import { pool, query } from '../src/db.js';
import { sha256Hex } from '../src/lib/sanitize.js';
import { SPEC_STUDIO_SKILL_MD } from '../src/lib/specSkillContent.js';
import { buildZipBuffer } from '../src/lib/zip.js';

const MCP_EXAMPLE_JSON = JSON.stringify(
  {
    mcpServers: {
      'reyhananf-spec': {
        url: `${config.cmsBaseUrl || 'https://cms.reyhananf.web.id'}/api/v1/mcp`,
        headers: {
          Authorization: 'Bearer <YOUR_VAULT_API_TOKEN>',
          'X-MCP-Client-Name': 'antigravity',
        },
      },
    },
  },
  null,
  2
);

async function seedSpecSkill() {
  const skillMd = SPEC_STUDIO_SKILL_MD;

  const zipEntries = [
    { name: 'SKILL.md', data: Buffer.from(skillMd, 'utf8') },
    { name: 'mcp.example.json', data: Buffer.from(MCP_EXAMPLE_JSON, 'utf8') },
  ];

  fs.mkdirSync(config.skillFilesDir, { recursive: true });
  const zipFilename = 'spec-studio-workflow-v1.0.0.zip';
  const zipPath = path.join(config.skillFilesDir, zipFilename);
  const zipBuf = buildZipBuffer(zipEntries);
  fs.writeFileSync(zipPath, zipBuf);

  const checksum = sha256Hex(zipBuf);
  const slug = 'spec-studio-workflow';
  const name = 'Spec Studio Workflow';
  const version = '1.0.0';
  const category = 'workflow';
  const summary =
    'Senior Spec-Driven Development workflow skill that connects AI agents directly to reyhananf-cms Spec Studio & Remote MCP (project rules, 4-step flow, bug triage, and 2-way sync).';
  const installCmd = `mkdir -p ".agents/skills/${slug}" && curl -fsSL "${config.cmsBaseUrl}/api/v1/skills/${slug}/skill.md" -o ".agents/skills/${slug}/SKILL.md"`;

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
       install_cmd = VALUES(install_cmd),
       status = VALUES(status)`,
    [slug, name, version, category, summary, skillMd, zipFilename, checksum, '', installCmd]
  );

  const skillRows = await query(`SELECT id FROM skills WHERE slug = ? LIMIT 1`, [slug]);
  const skillId = skillRows[0]?.id;
  if (!skillId) throw new Error('Failed to retrieve seeded skill ID');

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
    `[seed:spec-skill] Upserted '${name}' (v${version}), packaged ${zipEntries.length} files (${zipBuf.length} bytes) into ${zipFilename}, linked ${platformRows.length} platforms.`
  );
}

seedSpecSkill()
  .catch((err) => {
    console.error('[seed:spec-skill] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
