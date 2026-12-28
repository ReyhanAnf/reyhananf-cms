import { pool, query } from '../src/db.js';

const DEFAULT_PROJECTS = [
  {
    slug: 'reyhananf-cms',
    name: 'reyhananf-cms',
    repo_name: 'reyhananf-cms',
    stack_preset: 'nodejs-express',
    description: 'CMS produksi & Spec Studio di cms.reyhananf.web.id (cPanel LiteSpeed + MySQL + AdminJS v7).',
    rules_md: `# Rules: reyhananf-cms (Wajib Dipatuhi)
- **Tanpa top-level \`await\` di \`app.js\`:** LiteSpeed \`lsnode.js\` memuat \`app.js\` via \`require()\`; gunakan \`async function startServer()\`.
- **AdminJS Bundle:** Setiap ubah \`src/admin/components/*\`, wajib jalankan \`npm.cmd run admin:bundle\`. Di produksi \`ADMIN_JS_SKIP_BUNDLE=true\` dan \`.adminjs/bundle.js\` diserve dengan \`{ dotfiles: 'allow' }\` dari \`ROOT_DIR\`.
- **CSS Cache-Buster:** Saat mengubah \`public/brand/admin-theme.css\`, naikkan \`?v=\` di \`src/admin/setup.js\`.
- **Deploy cPanel:** Tidak ada \`rsync\`; deploy memakai \`tar\` over SSH. \`tools/spec-mcp\` di-exclude dari deploy.
- **PowerShell Lokal (Windows 5.1):** Gunakan \`npm.cmd\` dan \`;\` (bukan \`&&\`).
- **Keamanan:** Jangan pernah hardcode/tampilkan \`VAULT_API_TOKEN\` atau isi \`.env\`. Semua endpoint sync \`/api/v1/*\` bertoken wajib fail-closed.
- **Design Tokens:** bg \`#f5f7fa\`, surface \`#fdfeff\`, ink \`#10151e\`, muted \`#4d586b\`, primary \`#155eef\`, font \`Plus Jakarta Sans\` + \`JetBrains Mono\`.`,
    architecture_md: `# Architecture: reyhananf-cms
- **Stack:** Node.js ESM, Express 4, MySQL (\`mysql2\`), AdminJS v7, TinyMCE 7 self-hosted, pure-Node ZIP builder.
- **Public API (\`/api/v1/*\`):** \`/health\`, \`/profile\`, \`/portfolio\`, \`/skills/registry.json\`, \`/skills/:slug/skill.md\`, \`/skills/:slug/download\`.
- **Token-Protected Sync API (\`/api/v1/*\`):** \`/vault\`, \`/spec-projects\`, \`/specs\`, \`/specs/upsert\`, \`/specs/:slug/changes\`, \`/mcp/ping\`.
- **Admin Pages:** \`analytics\`, \`vault\`, \`ideas\`, \`specs\` (Spec Studio), \`profile\`, \`shortLinks\`, \`changePassword\`.
- **Local MCP Server:** \`tools/spec-mcp/src/index.js\` (stdio, \`@modelcontextprotocol/sdk\`, isolated \`package.json\`).`,
  },
];

async function main() {
  const force = process.argv.includes('--force');
  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  for (const proj of DEFAULT_PROJECTS) {
    const existing = await query(`SELECT id FROM spec_projects WHERE slug = ? LIMIT 1`, [proj.slug]);
    if (existing.length > 0) {
      if (force) {
        await query(
          `UPDATE spec_projects
           SET name = ?, repo_name = ?, stack_preset = ?, description = ?, rules_md = ?, architecture_md = ?
           WHERE id = ?`,
          [proj.name, proj.repo_name, proj.stack_preset, proj.description, proj.rules_md, proj.architecture_md, existing[0].id]
        );
        updated += 1;
        console.log(`[seed:spec-projects] Updated ${proj.slug}`);
      } else {
        skipped += 1;
        console.log(`[seed:spec-projects] Skipped existing ${proj.slug} (use --force to overwrite)`);
      }
      continue;
    }

    await query(
      `INSERT INTO spec_projects (slug, name, repo_name, stack_preset, description, rules_md, architecture_md)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [proj.slug, proj.name, proj.repo_name, proj.stack_preset, proj.description, proj.rules_md, proj.architecture_md]
    );
    inserted += 1;
    console.log(`[seed:spec-projects] Inserted ${proj.slug}`);
  }

  console.log(`[seed:spec-projects] Done. inserted=${inserted}, updated=${updated}, skipped=${skipped}`);
}

main()
  .catch((err) => {
    console.error('[seed:spec-projects] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
