import bcrypt from 'bcryptjs';
import { pool, query } from '../src/db.js';

const PLATFORMS = [
  { slug: 'antigravity', name: 'Antigravity', install_hint: '.agents/skills/<slug>/', sort_order: 1 },
  { slug: 'claude-code', name: 'Claude Code', install_hint: '.claude/skills/<slug>/', sort_order: 2 },
  { slug: 'cursor', name: 'Cursor', install_hint: '.cursor/rules/', sort_order: 3 },
  { slug: 'codex', name: 'Codex', install_hint: '.codex/skills/<slug>/', sort_order: 4 },
  { slug: 'opencode', name: 'OpenCode', install_hint: '.opencode/skills/<slug>/', sort_order: 5 },
  { slug: 'general', name: 'General', install_hint: 'skills/<slug>/', sort_order: 6 },
];

async function main() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME || 'Reyhan Andrea Firdaus';

  if (email && password) {
    const hash = await bcrypt.hash(password, 12);
    await query(
      `INSERT IGNORE INTO users (email, password_hash, name) VALUES (?, ?, ?)`,
      [email.toLowerCase().trim(), hash, name]
    );
    console.log(`[seed] Admin user checked/created for ${email}`);
  } else {
    console.log('[seed] Skipping admin user (set ADMIN_EMAIL and ADMIN_PASSWORD in .env).');
  }

  for (const platform of PLATFORMS) {
    await query(
      `INSERT INTO skill_platforms (slug, name, install_hint, sort_order)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name = VALUES(name),
         install_hint = VALUES(install_hint),
         sort_order = VALUES(sort_order)`,
      [platform.slug, platform.name, platform.install_hint, platform.sort_order]
    );
  }
  console.log(`[seed] Seeded ${PLATFORMS.length} skill platforms.`);

  await query(
    `INSERT IGNORE INTO site_profile (
       id, full_name, role_title, headline, headline_muted, bio, location,
       availability, email, github_url, linkedin_url, resume_url, working_with, experiences
     ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      'Reyhan Andrea Firdaus',
      'Full Stack Web Developer',
      'Practical web apps.',
      'Built for everyday work.',
      'Full stack web developer currently shipping Laravel projects with Livewire, Vue, and Blade. Actively exploring Go (HackerRank Go Basic) for backend tools.',
      'Indonesia',
      'Open to interesting backend & full stack work',
      'andreafirdausr@gmail.com',
      'https://github.com/ReyhanAnf',
      'https://www.linkedin.com/in/reyhan-andrea-firdaus/',
      '/Reyhan%20Andrea%20Firdaus.pdf',
      JSON.stringify(['Laravel', 'Livewire', 'Vue.js', 'Blade', 'Tailwind CSS', 'MySQL', 'Go (learning)']),
      JSON.stringify([
        {
          company: 'PT. Pandu Potensi Indonesia (Talents Mapping)',
          role: 'Full Stack Web Developer',
          period: 'Present',
          summary: 'Building and maintaining multi-tenant assessment, verification, and operational web features using Laravel, Livewire, Vue, and Blade.',
        },
      ]),
    ]
  );
  console.log('[seed] Default site_profile ensured.');
}

main()
  .catch((err) => {
    console.error('[seed] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
