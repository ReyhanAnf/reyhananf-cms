import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, config } from '../src/config.js';
import { pool, query } from '../src/db.js';
import { sha256Hex } from '../src/lib/sanitize.js';
import { buildZipBuffer } from '../src/lib/zip.js';

const INLINE_SKILL_MD = `---
name: spec-studio-workflow
description: Senior Spec-Driven Development workflow integrated with reyhananf-cms Spec Studio & MCP (reyhananf-spec). Use when planning features, executing single tasks, triaging bugs/CRs, or syncing rules and finalized specs with Spec Studio.
---

# Spec Studio Workflow (reyhananf-spec MCP)

1. Pull Master Project rules first via cms_projects_list and cms_project_get("<project_slug>").
2. Follow the 4-step workflow: Plan (PRD & SPEC, read-only) -> Flow (Mermaid) -> Build (1 task at a time + verify) -> Bugs & Ship (triage + audit).
3. Triage new reports into: bug | spec_gap | change_request before modifying code.
4. When finalized, push back to Spec Studio via cms_spec_upsert or cms_spec_log_change.
5. Never expose or commit VAULT_API_TOKEN / SPEC_VAULT_API_TOKEN.
`;

const MCP_EXAMPLE_JSON = JSON.stringify(
  {
    mcpServers: {
      'reyhananf-spec': {
        command: 'node',
        args: ['<PATH_TO>/reyhananf-cms/tools/spec-mcp/src/index.js'],
        env: {
          SPEC_CMS_BASE_URL: config.cmsBaseUrl || 'https://cms.reyhananf.web.id',
          SPEC_VAULT_API_TOKEN: '<YOUR_VAULT_API_TOKEN>',
          SPEC_WORKSPACE_ROOT: '<TARGET_PROJECT_ROOT>',
        },
      },
    },
  },
  null,
  2
);

async function seedSpecSkill() {
  const skillFilePath = path.join(ROOT_DIR, 'tools', 'spec-mcp', 'skill', 'SKILL.md');
  const skillMd = fs.existsSync(skillFilePath)
    ? fs.readFileSync(skillFilePath, 'utf8')
    : INLINE_SKILL_MD;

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
    'Senior Spec-Driven Development workflow skill that connects AI agents directly to reyhananf-cms Spec Studio & MCP (project rules, 4-step flow, bug triage, and 2-way sync).';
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
    `[seed:spec-skill] Upserted '${name}' (v${version}), packaged ${zipEntries.length} files into ${zipFilename}, linked ${platformRows.length} platforms.`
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
