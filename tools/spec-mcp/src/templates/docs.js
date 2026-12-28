export function buildDocTemplates({ slug, title, summary, dateIso }) {
  const displayTitle = title || slug;
  const displaySummary = summary || 'Ringkasan masalah, tujuan, dan nilai utama fitur ini.';
  const date = dateIso || new Date().toISOString().slice(0, 10);

  return {
    'PRD.md': `# PRD: ${displayTitle} (\`${slug}\`)

- **Tanggal:** ${date}
- **Status:** Draft (Menunggu Review)

## 1. Latar Belakang & Masalah
${displaySummary}

## 2. Tujuan (Goals)
- [ ] Tujuan 1
- [ ] Tujuan 2

## 3. Non-Goals (Di Luar Scope)
- Hal yang sengaja tidak dibangun di iterasi ini.

## 4. Aktor & User Stories
- Sebagai [aktor], saya ingin [aksi] agar [manfaat].

## 5. Aturan Bisnis & Constraint
- Aturan 1: ...

## 6. Metrik Keberhasilan
- Kriteria terukur untuk menilai fitur berhasil.

## 7. Open Questions & Asumsi
- [ ] Pertanyaan / asumsi yang perlu dikonfirmasi sebelum eksekusi.
`,
    'SPEC.md': `# SPEC: ${displayTitle} (\`${slug}\`)

- **Tanggal:** ${date}
- **Status:** Draft (Menunggu Review)

## 1. Ringkasan Arsitektur & File Terdampak
- File baru: ...
- File diubah: ...

## 2. Kontrak API / Interface
- Endpoint / Function: ...
- Request: ...
- Response \`200\`: ...
- Error Matrix: \`400\`, \`401\`, \`404\`, \`500\`

## 3. Perubahan Database & Migrasi
- Tidak ada / rincian tabel, kolom, index, dan strategi migrasi idempotent.

## 4. Validasi, Keamanan & Edge Cases
- Validasi input di boundary: ...
- Auth / Authorization: ...
- Edge cases (null, kosong, duplikat, timeout, retry): ...

## 5. Kompatibilitas Mundur & Performa
- Dampak ke consumer lama: ...
- Target latency / limit: ...

## 6. Acceptance Criteria (Given / When / Then)
1. **Skenario Utama:**
   - *Given* ...
   - *When* ...
   - *Then* ...
`,
    'FLOW.md': `# FLOW: ${displayTitle} (\`${slug}\`)

## 1. Alur Utama (Happy & Failure Path)

\`\`\`mermaid
flowchart TD
    A["Input / Trigger"] --> B{"Valid?"}
    B -- "Ya" --> C["Proses Utama"]
    B -- "Tidak" --> D["Kembalikan Error Terstruktur"]
    C --> E["Output / Response"]
\`\`\`

## 2. Failure Paths & Fallback Matrix
| Kondisi Gagal | Perilaku yang Diharapkan |
| --- | --- |
| Input tidak valid | Kembalikan 400 dengan pesan jelas |
| Dependency timeout | Tangani gracefully tanpa crash |
`,
    'TASKS.md': `# TASKS: ${displayTitle} (\`${slug}\`)

> Kerjakan tepat satu task per sesi menggunakan prompt \`spec_execute\`.

## Phase 1: Persiapan & Implementasi Inti
- [ ] T1: Deskripsi task atomik + file target

## Phase 2: Verifikasi & QA
- [ ] T2: Tambah/jalankan unit test atau smoke test
- [ ] T3: Jalankan \`spec_audit\` terhadap \`SPEC.md\` dan Acceptance Criteria

## Rollback Plan
- Cara mengembalikan perubahan dengan aman bila terjadi regresi.
`,
    'CHANGES.md': `# CHANGES: ${displayTitle} (\`${slug}\`)

Log delta untuk \`bug\`, \`spec_gap\`, dan \`change_request\` setelah spec awal disetujui.

<!-- Entri baru ditambahkan otomatis via tool spec_log_change -->
`,
  };
}
