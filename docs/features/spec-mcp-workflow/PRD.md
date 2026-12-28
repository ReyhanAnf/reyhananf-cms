# PRD: Spec-Driven Development Workflow + MCP Server (`spec-mcp`)

## 1. Latar Belakang & Masalah
Saat membangun atau merawat fitur menggunakan AI coding agent di banyak repo (seperti `reyhananf-cms` dan `reyhananf.github.io`), alur prompting ad-hoc menimbulkan tiga masalah berulang:
1. AI langsung menulis kode sebelum kontrak API, schema DB, dan edge case disepakati.
2. Konteks arsitektur dan aturan produksi (mis. quirks LiteSpeed, PowerShell, design tokens) harus di-copy-paste ulang di setiap chat baru.
3. Ketika muncul bug atau permintaan input baru di tengah pengembangan, kode berubah tanpa pembaruan dokumen sehingga `SPEC`/`FLOW` menjadi basi.

## 2. Tujuan (Goals)
- Menyediakan **sistem standar Spec-Driven Development** per fitur (`PRD.md`, `SPEC.md`, `FLOW.md`, `TASKS.md`, `CHANGES.md`) dengan mode proporsional (`lite` vs `full`).
- Menyimpan **template prompt canonical** di `vault_items` pada `reyhananf-cms` sehingga mudah diedit dari `/admin` dan dipakai lintas tool AI.
- Membangun **MCP Server lokal (`stdio`)** yang otomatis:
  - menyediakan prompt workflow (`spec_architect`, `spec_review`, `spec_execute`, `spec_triage`, `spec_audit`),
  - membuat kerangka dokumen fitur (`spec_init`),
  - mencatat perubahan/bug terstruktur (`spec_log_change`),
  - menginjeksi konteks repo/CMS (`cms_get_context`) dan skill (`cms://skills/{slug}/skill.md`) tanpa copy-paste manual.
- Menjaga **zero impact** pada produksi cPanel selama pengembangan awal (server MCP tidak mengubah runtime `app.js` produksi kecuali fitur token read-only vault disetujui).

## 3. Non-Goals (Yang Sengaja Tidak Dibangun di v1)
- Tidak membangun MCP server remote/HTTP publik di cPanel (menghindari permukaan serangan & overhead LiteSpeed di v1).
- Tidak memberi MCP hak tulis/hapus ke database MySQL produksi (akses CMS murni read-only di v1).
- Tidak menggantikan GitHub Issues/Jira; `CHANGES.md` hanya mencatat delta yang mengubah keputusan teknis/spec di dalam repo.
- Tidak mengubah schema tabel `vault_items` yang sudah ada di MySQL pada v1 (menggunakan `category`, `tags`, `title`, dan `content` yang sudah tersedia).

## 4. Aktor & Pengguna
- **Developer (Reyhan):** Merancang fitur, menyetujui stop gate, melakukan triage bug/CR, dan mengelola prompt canonical melalui `/admin` (Prompt & Snippet Vault).
- **AI Coding Agent (Antigravity / Cursor / Claude Code / Codex):** Mengonsumsi MCP Prompts, Resources, dan Tools untuk merancang, mengaudit, dan mengeksekusi task secara disiplin.

## 5. User Stories
1. Sebagai developer, saya ingin menjalankan satu prompt `spec_architect` agar AI memeriksa codebase terlebih dulu, membuat paket dokumen `docs/features/<slug>/`, lalu berhenti menunggu persetujuan.
2. Sebagai developer, saya ingin melaporkan bug atau input fitur baru dengan `spec_triage` agar AI mengklasifikasikannya (`bug` vs `spec_gap` vs `change_request`) dan memperbarui dokumen sebelum menyentuh kode bila perlu.
3. Sebagai developer, saya ingin menjalankan `spec_execute` per satu `task_id` agar blast radius kecil dan setiap langkah terverifikasi sebelum lanjut.
4. Sebagai developer, saya ingin mengedit template prompt di `reyhananf-cms` (`/admin/pages/vault`) tanpa perlu rebuild kode MCP server.
5. Sebagai developer, saya ingin MCP tetap berfungsi **offline** menggunakan fallback template lokal apabila CMS sedang down atau belum diberi token.

## 6. Aturan Bisnis & Governance
- **Mode Proporsional:**
  - `lite`: `SPEC.md` + `CHANGES.md` (untuk perubahan kecil/menengah, refactor terbatas, bugfix non-trivial).
  - `full`: `PRD.md` + `SPEC.md` + `FLOW.md` + `TASKS.md` + `CHANGES.md` (untuk fitur baru, perubahan API/DB, auth, atau integrasi lintas repo).
- **Aturan Triage 3 Jalur:**
  - `bug`: kode melanggar `SPEC.md` -> spec tidak berubah, buat test reproduksi, perbaiki kode, catat hasil di `CHANGES.md` / `TASKS.md`.
  - `spec_gap`: kondisi belum diatur di `SPEC.md` -> update `SPEC.md` (+ `FLOW.md` bila mengubah alur), catat di `CHANGES.md`, lalu patch test + kode.
  - `change_request`: mengubah scope/aturan bisnis/kontrak API -> tulis entri CR di `CHANGES.md`, revisi `PRD/SPEC/FLOW/TASKS`, **wajib approval**, baru implementasi.
- **Stop Gate Wajib:** Agent dilarang mengubah kode produksi pada mode `spec_architect`, `spec_review`, `spec_triage`, dan `spec_audit`.
- **Single Source of Truth:** Template prompt punya `fallback` lokal di folder MCP; bila `VAULT_API_TOKEN` aktif, versi terbaru di `reyhananf-cms` (`category = 'spec-workflow'`) diprioritaskan.

## 7. Metrik Keberhasilan
- Waktu setup spesifikasi fitur baru dari ide ke dokumen siap review < 5 menit.
- 0 perubahan kode produksi tanpa spec/keputusan yang tercatat untuk fitur skala menengah/besar.
- 100% prompt workflow dapat dipakai ulang baik lewat copy manual di Vault `/admin` maupun lewat MCP client.
- MCP lolos smoke test (`tools/list`, `prompts/list`, `resources/list`, `spec_init`, `spec_log_change`, offline fallback) tanpa error.

## 8. Open Questions (Butuh Keputusan Sebelum Eksekusi)
1. **Lokasi package MCP Server:**
   - **Opsi A (Direkomendasikan):** `tools/spec-mcp/` di dalam repo `reyhananf-cms` dengan `package.json` terpisah (tidak ikut di-install cPanel, tidak perlu repo baru).
   - **Opsi B:** Repo terpisah `d:\07_PROJECTS\Personal\spec-mcp` (lebih rapi jika dipakai di banyak repo kantor & personal).
2. **Integrasi Vault CMS:**
   - **Opsi A (Direkomendasikan untuk full setup):** Tambah endpoint read-only `GET /api/v1/vault` bertoken (`Authorization: Bearer <VAULT_API_TOKEN>`) di `reyhananf-cms`, plus fallback lokal bila offline.
   - **Opsi B:** Lokal-only dulu di v1 (tanpa menyentuh endpoint `reyhananf-cms`).
3. **Target client MCP utama:** Konfigurasi mana yang perlu digenerate contohnya (Antigravity, Cursor, Claude Code, Codex)?
4. **Seeder Prompt ke `vault_items`:** Apakah langsung siapkan script seed idempotent (`scripts/seed-vault-prompts.js`) yang aman dijalankan di lokal & produksi?
