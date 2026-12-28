# TASKS: Implementasi Full Setup `spec-mcp` + Prompt Vault

> Dokumen ini **belum dieksekusi**. Setiap fase baru dijalankan setelah disetujui sesuai Open Questions di `PRD.md`.

## Phase 0: Penyelesaian Prasyarat Repo `reyhananf-cms` (Terpisah)
- [ ] Review & commit/push perubahan lokal TinyMCE yang tertunda (`SmartForm.jsx`, `admin-theme.css`, `setup.js`).
- [ ] Pastikan keputusan Open Questions di `PRD.md` sudah final (lokasi folder MCP, Opsi endpoint Vault CMS, target client MCP).

---

## Phase 1: Prompt Canonical & Seeder Vault (Low Risk)
**Target:** Semua template prompt Spec-Driven tersedia di `vault_items` CMS maupun sebagai markdown fallback.
- [ ] Buat `scripts/seed-vault-prompts.js` (idempotent, tidak menimpa edit manual user kecuali `--force`).
- [ ] Isi 5 prompt canonical (`spec_architect`, `spec_review`, `spec_execute`, `spec_triage`, `spec_audit`) di kategori `spec-workflow`.
- [ ] Tambahkan 1-2 snippet pendamping (`CHANGE_ENTRY_TEMPLATE`, `SPEC_LITE_CHECKLIST`).
- **Verifikasi:** Jalankan `node scripts/seed-vault-prompts.js` dua kali di lokal; pastikan tidak ada duplikasi row di `vault_items`.

---

## Phase 2: Endpoint Read-Only Bertoken di `reyhananf-cms` (Medium Risk, Opsional Opsi A)
**Target:** `spec-mcp` bisa menarik prompt terbaru dari `/admin` dengan aman dan fail-closed.
- [ ] `src/config.js`: tambah `vaultApiToken: process.env.VAULT_API_TOKEN || ''`.
- [ ] `.env.example`: dokumentasikan `VAULT_API_TOKEN=` (tanpa nilai secret).
- [ ] `src/routes/public.js`: tambah `GET /api/v1/vault` dengan:
  - fail-closed bila `config.vaultApiToken` kosong (`404`/`503`),
  - perbandingan `crypto.timingSafeEqual`,
  - `express-rate-limit` (60/menit),
  - filter opsional `kind`, `category`, `tag`, `q`.
- **Verifikasi:** Test manual/curl 3 skenario: (1) env kosong -> disabled, (2) token salah -> `401`, (3) token benar -> `200` dengan payload JSON sesuai `SPEC.md`.
- **Rollback:** Kosongkan `VAULT_API_TOKEN` di `.env` cPanel (endpoint langsung nonaktif tanpa redeploy), atau revert commit route.

---

## Phase 3: Build MCP Server `spec-mcp` (Low Risk, Terisolasi)
**Target:** Server MCP `stdio` siap pakai di `tools/spec-mcp/` (atau repo terpisah sesuai keputusan) tanpa memengaruhi bundle/deploy cPanel.
- [ ] Inisialisasi `package.json` terpisah (`@modelcontextprotocol/sdk`, `zod`, `"type": "module"`).
- [ ] Implementasi `src/config.js` dan `src/cmsClient.js` (timeout 5s, cache TTL 60s, fallback offline).
- [ ] Buat folder `src/templates/` berisi template dokumen (`PRD`, `SPEC`, `FLOW`, `TASKS`, `CHANGES`) + fallback 5 prompt canonical.
- [ ] Implementasi Tools: `spec_init`, `spec_list`, `spec_log_change`, `vault_list`, `vault_get`, `cms_get_context`.
- [ ] Implementasi Prompts: `spec_architect`, `spec_review`, `spec_execute`, `spec_triage`, `spec_audit`.
- [ ] Implementasi Resources: `spec://{feature_slug}/{doc}`, `cms://skills/{slug}/skill.md`, `cms://context/skills`.
- [ ] Jika berada di dalam repo `reyhananf-cms`, pastikan `.github/workflows/deploy-cpanel.yml` mengecualikan `tools/spec-mcp/` dan `.gitignore` mengecualikan `tools/spec-mcp/node_modules/`.
- **Verifikasi:** Jalankan `node --test test/smoke.test.js` untuk menguji validasi slug, guard path traversal, `spec_init` (lite & full), `spec_log_change` (auto-increment `CR-001` -> `CR-002`), dan offline fallback.

---

## Phase 4: Registrasi Client AI & Uji Alur Nyata (End-to-End)
- [ ] Siapkan contoh konfigurasi MCP JSON untuk client pilihan (Antigravity / Cursor / Claude Code / Codex) tanpa hardcode token di repo (gunakan env).
- [ ] Uji end-to-end dengan 1 fitur uji coba (mis. `docs/features/shortener-redirect-fix/`):
  - panggil `spec_architect` -> pastikan stop di gate,
  - panggil `spec_triage` untuk simulasi 1 bug & 1 spec gap -> cek `CHANGES.md`,
  - cek `cms://skills/ui-ux-pro-max/skill.md`.
- [ ] Tulis `README.md` ringkas di folder `spec-mcp` (cara install, cara connect, cara edit prompt dari Vault CMS, troubleshooting stdio).

---

## Ringkasan Risiko & Mitigasi
| Risiko | Dampak | Mitigasi |
| --- | --- | --- |
| Token API bocor di stdout/log/git | Tinggi | Secret hanya di env, tidak dicetak ke log/error, `.env` masuk `.gitignore`. |
| `tools/spec-mcp` ikut ter-upload ke cPanel | Rendah-Sedang | Exclude di `deploy-cpanel.yml`, `package.json` root tidak disentuh. |
| `console.log` merusak JSON-RPC stdio | Sedang | Semua logging MCP wajib via `console.error`. |
| CMS down saat developer bekerja | Rendah | Cache 60s + fallback template lokal otomatis. |
| Prompt di Vault ter-edit & merusak placeholder | Rendah | `vault_get` melaporkan daftar placeholder yang ditemukan; fallback lokal selalu tersedia. |
