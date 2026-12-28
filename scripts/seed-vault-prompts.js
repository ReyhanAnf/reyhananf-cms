import { pool, query } from '../src/db.js';

const CANONICAL_ITEMS = [
  {
    kind: 'prompt',
    title: 'spec_architect',
    category: 'spec-workflow',
    language: 'markdown',
    is_pinned: 1,
    tags: ['sdd', 'mcp', 'workflow', 'architect'],
    notes: 'Fase perancangan read-only PRD/SPEC/FLOW/TASKS sebelum menulis kode.',
    content: `# Peran & Mode Kerja
Bertindak sebagai Senior Software Architect. Kamu sedang dalam **FASE PERANCANGAN (READ-ONLY)** untuk fitur berikut. Dilarang menulis atau mengubah kode produksi sampai saya menyetujui dokumen spesifikasi.

# Input Fitur
- Feature slug: \`{{feature_slug}}\`
- Mode dokumen: \`{{mode}}\` (lite = SPEC.md + CHANGES.md, full = PRD.md + SPEC.md + FLOW.md + TASKS.md + CHANGES.md)
- Masalah & tujuan: {{problem_and_goal}}
- Aktor / pengguna: {{actors}}
- Batasan / constraint: {{constraints}}

# Langkah Wajib
1. **Recon codebase terlebih dulu:** Baca file terkait, schema DB, route API, komponen UI, dan konvensi proyek. Jangan menebak nama file, kolom, atau perilaku fungsi.
2. **Buat / lengkapi paket dokumen di \`docs/features/{{feature_slug}}/\`:**
   - \`PRD.md\` (mode full): Latar belakang, tujuan, scope (In-Scope & **Non-Goals**), user stories, aturan bisnis eksplisit, metrik keberhasilan, dan daftar **Open Questions / Asumsi**.
   - \`SPEC.md\`: Kontrak API (request/response/error status), perubahan schema DB & migrasi idempotent, validasi input, auth/security, kompatibilitas mundur, performa, edge cases, dan acceptance criteria (Given/When/Then).
   - \`FLOW.md\` (mode full): Diagram Mermaid (sequence diagram & flowchart/state) yang mencakup happy path, failure path, timeout/fallback, dan empty state.
   - \`TASKS.md\` (mode full): Urutan langkah implementasi atomik, daftar file tepat yang akan dibuat/diubah, risiko & rollback plan, serta checklist verifikasi.
   - \`CHANGES.md\`: Inisialisasi log perubahan bila belum ada.
3. **Prinsip wajib:**
   - Minimalkan blast radius; utamakan pola dan utilitas yang sudah ada di codebase.
   - Pisahkan fakta dari repo vs asumsi/rekomendasi.
   - Jika ada ambiguitas berdampak tinggi, tulis di **Open Questions** dan tanyakan langsung.
4. **Stop Gate:** Setelah semua dokumen selesai, tampilkan ringkasan singkat + keputusan yang butuh konfirmasi saya, lalu **berhenti dan tunggu persetujuan**.`,
  },
  {
    kind: 'prompt',
    title: 'spec_review',
    category: 'spec-workflow',
    language: 'markdown',
    is_pinned: 1,
    tags: ['sdd', 'mcp', 'workflow', 'review'],
    notes: 'Audit kritis dokumen spec sebelum eksekusi kode dimulai.',
    content: `# Mode: Spec Review (READ-ONLY)
Tinjau secara kritis dokumen spesifikasi di \`docs/features/{{feature_slug}}/\`. Jangan ubah kode produksi.

Fokus tambahan (opsional): {{focus}}

# Checklist Audit
1. **Kesesuaian Codebase:** Apakah semua path file, tabel DB, kolom, route, dan dependency benar-benar cocok dengan repo saat ini?
2. **Kelengkapan Kontrak:** Apakah request/response/error status, validasi input, auth/authorization, dan rate limit sudah eksplisit?
3. **Edge Cases & Failure Path:** Apakah kondisi null/kosong, duplikasi, timeout, retry, partial failure, dan kompatibilitas mundur sudah ditangani?
4. **Blast Radius & Simplicity:** Apakah ada abstraksi berlebihan, perubahan di luar scope, atau bagian yang melanggar Non-Goals?
5. **Keterujian:** Apakah setiap acceptance criteria bisa diverifikasi secara objektif (test/perintah nyata)?

# Format Output
Laporkan temuan terurut dari **High -> Medium -> Low** dengan referensi file dokumen dan usulan perbaikan konkret. **Stop Gate:** tunggu persetujuan sebelum memperbarui dokumen atau menulis kode.`,
  },
  {
    kind: 'prompt',
    title: 'spec_execute',
    category: 'spec-workflow',
    language: 'markdown',
    is_pinned: 1,
    tags: ['sdd', 'mcp', 'workflow', 'execute'],
    notes: 'Eksekusi tepat satu task atomik dari TASKS.md.',
    content: `# Mode: Execute Single Task
Kerjakan **TEPAT SATU task** dari \`docs/features/{{feature_slug}}/TASKS.md\`.

- Target Task ID: \`{{task_id}}\`

# Aturan Wajib
1. Baca \`SPEC.md\`, \`FLOW.md\` (bila ada), \`CHANGES.md\`, dan task \`{{task_id}}\` di \`TASKS.md\`.
2. Sentuh **hanya** file yang relevan untuk \`{{task_id}}\`. Jangan melakukan refactor oportunistik di luar scope.
3. Bila di tengah eksekusi kamu menemukan **Spec Gap** atau konflik dengan kode nyata:
   - **Berhenti**, jangan menebak.
   - Laporkan temuan dan usulkan pencatatan \`spec_gap\` ke \`CHANGES.md\`.
4. Setelah implementasi \`{{task_id}}\`, jalankan verifikasi/test yang relevan dan laporkan output nyatanya.
5. Tandai \`{{task_id}}\` selesai di \`TASKS.md\` hanya jika verifikasi lolos.
6. **Stop Gate:** Tampilkan ringkasan diff + hasil verifikasi, lalu berhenti menunggu instruksi untuk task berikutnya.`,
  },
  {
    kind: 'prompt',
    title: 'spec_triage',
    category: 'spec-workflow',
    language: 'markdown',
    is_pinned: 1,
    tags: ['sdd', 'mcp', 'workflow', 'triage', 'bug'],
    notes: 'Klasifikasi bug, spec gap, atau change request sebelum menyentuh kode.',
    content: `# Mode: Bug & Change Triage (READ-ONLY)
Jangan langsung ubah kode. Lakukan triage atas laporan berikut berdasarkan \`docs/features/{{feature_slug}}/\`:

Laporan: {{report}}

# Langkah Wajib
1. Baca \`PRD.md\`, \`SPEC.md\`, \`FLOW.md\`, \`TASKS.md\`, dan \`CHANGES.md\` yang tersedia.
2. Klasifikasikan ke **tepat satu kategori**:
   - \`bug\`: kode melanggar kontrak \`SPEC.md\` yang sudah ada (spec tidak perlu diubah).
   - \`spec_gap\`: kondisi/edge case belum diatur di \`SPEC.md\` (update spec & failure path dulu).
   - \`change_request\`: permintaan baru yang mengubah scope, UX, kontrak API, atau aturan bisnis.
3. Laporkan:
   - Akar masalah / analisis dampak
   - File dokumen dan file kode yang terdampak
   - Risiko regresi & kompatibilitas mundur
   - Rencana langkah:
     - Jika \`bug\`: test reproduksi (fail) + fix minimal.
     - Jika \`spec_gap\` / \`change_request\`: draft entri \`CHANGES.md\` + diff perubahan dokumen.
4. **Stop Gate:** Tunggu konfirmasi saya sebelum menulis perubahan kode atau mengubah kontrak.`,
  },
  {
    kind: 'prompt',
    title: 'spec_audit',
    category: 'spec-workflow',
    language: 'markdown',
    is_pinned: 1,
    tags: ['sdd', 'mcp', 'workflow', 'audit'],
    notes: 'Verifikasi pasca-implementasi antara diff kode, SPEC.md, dan acceptance criteria.',
    content: `# Mode: Post-Implementation Spec Audit (READ-ONLY)
Verifikasi bahwa implementasi untuk \`docs/features/{{feature_slug}}/\` benar-benar sesuai spesifikasi dan siap dirilis.

# Langkah Wajib
1. Bandingkan perubahan kode aktual (\`git status\` / \`git diff\`) terhadap \`SPEC.md\`, \`FLOW.md\`, \`TASKS.md\`, dan \`CHANGES.md\`.
2. Periksa satu per satu **Acceptance Criteria** (Given/When/Then) dan tandai statusnya: PASS / FAIL / UNTESTED dengan bukti nyata.
3. Cek apakah ada perubahan di luar scope, secret yang tidak sengaja masuk, error handling yang bolong, atau dokumentasi yang tertinggal.
4. Laporkan:
   - Matriks kesesuaian Acceptance Criteria
   - Daftar gap (jika ada, sarankan klasifikasi \`bug\` atau \`spec_gap\`)
   - Rekomendasi: **READY** atau **NEEDS FIX** beserta langkah tepat.`,
  },
  {
    kind: 'snippet',
    title: 'change_entry_template',
    category: 'spec-workflow',
    language: 'markdown',
    is_pinned: 0,
    tags: ['sdd', 'template', 'changelog'],
    notes: 'Template standar satu entri delta di CHANGES.md.',
    content: `## {{id}} | {{date}} | {{type}} | status: {{status}}
- **Judul:** {{title}}
- **Trigger:** {{trigger}}
- **Dampak Dokumen:** {{doc_impact}}
- **Dampak Kode:** {{code_impact}}`,
  },
  {
    kind: 'snippet',
    title: 'spec_lite_checklist',
    category: 'spec-workflow',
    language: 'markdown',
    is_pinned: 0,
    tags: ['sdd', 'checklist', 'lite'],
    notes: 'Checklist cepat untuk mode lite (perubahan kecil/menengah).',
    content: `# Checklist Mode Lite
- [ ] Kontrak input/output & error status jelas
- [ ] Edge case utama tercatat (null, kosong, duplikat, timeout)
- [ ] Kompatibilitas mundur aman
- [ ] Daftar file yang disentuh minimal
- [ ] Langkah verifikasi & rollback jelas`,
  },
];

async function main() {
  const force = process.argv.includes('--force');
  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of CANONICAL_ITEMS) {
    const existing = await query(
      `SELECT id FROM vault_items WHERE title = ? AND category = ? LIMIT 1`,
      [item.title, item.category]
    );

    if (existing.length > 0) {
      if (force) {
        await query(
          `UPDATE vault_items
           SET kind = ?, language = ?, content = ?, tags = ?, notes = ?, is_pinned = ?
           WHERE id = ?`,
          [
            item.kind,
            item.language,
            item.content,
            JSON.stringify(item.tags),
            item.notes,
            item.is_pinned,
            existing[0].id,
          ]
        );
        updated += 1;
        console.log(`[seed:vault] Updated ${item.category}/${item.title}`);
      } else {
        skipped += 1;
        console.log(`[seed:vault] Skipped existing ${item.category}/${item.title} (use --force to overwrite)`);
      }
      continue;
    }

    await query(
      `INSERT INTO vault_items (kind, title, category, language, content, tags, notes, is_pinned)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        item.kind,
        item.title,
        item.category,
        item.language,
        item.content,
        JSON.stringify(item.tags),
        item.notes,
        item.is_pinned,
      ]
    );
    inserted += 1;
    console.log(`[seed:vault] Inserted ${item.category}/${item.title}`);
  }

  console.log(`[seed:vault] Done. inserted=${inserted}, updated=${updated}, skipped=${skipped}`);
}

main()
  .catch((err) => {
    console.error('[seed:vault] Failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
