export const SPEC_STUDIO_SKILL_MD = `---
name: spec-studio-workflow
description: Senior Spec-Driven Development workflow integrated with reyhananf-cms Spec Studio & Remote MCP (https://cms.reyhananf.web.id/api/v1/mcp). Use when planning a new feature (PRD/SPEC/FLOW/TASKS), reviewing a spec, executing one task at a time, triaging bugs/spec gaps/change requests, or syncing project rules and finalized specs with Spec Studio across Laravel, Node.js, Go, or Next.js repositories.
---

# Spec Studio Workflow (\`reyhananf-spec\` Remote MCP)

Ikuti alur ini setiap kali merancang fitur, mengerjakan task dari spesifikasi, atau menangani bug/revisi pada project yang terhubung ke **Spec Studio (\`reyhananf-cms\`)**.

## 1. Sebelum Bertindak: Tarik Aturan Master Project
Jika MCP server \`reyhananf-spec\` tersedia:
1. Panggil \`cms_projects_list\` untuk melihat daftar Master Project.
2. Panggil \`cms_project_get("<project_slug>")\` untuk membaca \`rules_md\` dan \`architecture_md\` dari server.
3. **Patuhi seluruh aturan \`rules_md\` tersebut** selama merancang, menulis kode, maupun menguji (mis. konvensi Laravel/Livewire/Vue/Blade, aturan migrasi, perintah test).
4. Jika MCP belum terhubung atau offline, beri tahu user secara singkat lalu lanjutkan dengan file lokal \`docs/features/<slug>/\`.

## 2. Alur Linear 4 Langkah (Dengan Stop Gate)
1. **Step 1 - Plan (\`PRD.md\` & \`SPEC.md\`) [READ-ONLY]:**
   - Recon codebase nyata terlebih dulu; jangan menebak nama file, route, tabel, atau kolom.
   - Tulis tujuan, **Non-Goals**, **Open Questions**, kontrak API/DB, validasi, auth/security, edge cases, dan Acceptance Criteria (Given/When/Then).
   - **Stop Gate:** Tunggu persetujuan user sebelum menulis kode produksi.
2. **Step 2 - Flow (\`FLOW.md\`) [READ-ONLY]:**
   - Buat diagram Mermaid (flowchart / sequence / state) yang mencakup happy path, failure path, dan fallback matrix.
3. **Step 3 - Build (\`Tasks\`):**
   - Pecah implementasi menjadi task kecil atomik (\`T1\`, \`T2\`, ...).
   - Kerjakan **tepat satu task per sesi** dengan blast radius minimal.
   - Jalankan verifikasi nyata (mis. \`php artisan test\`, \`npm test\`, \`go test ./...\`, \`npm run build\`).
   - Jika menemukan gap atau konflik dengan \`SPEC.md\`, berhenti dan laporkan untuk dicatat.
4. **Step 4 - Bugs & Ship (\`Changes\` & \`Audit\`):**
   - Cocokkan \`git diff\` terhadap \`SPEC.md\`, \`FLOW.md\`, dan Acceptance Criteria.
   - Beri status \`PASS\` / \`FAIL\` / \`UNTESTED\` dengan bukti nyata.

## 3. Cara Menangani Bug & Input Baru (Triage 3 Jalur)
Klasifikasikan setiap laporan sebelum menyentuh kode:
- **\`bug\`**: kode melanggar \`SPEC.md\` yang sudah ada -> spec tidak berubah, tambah test reproduksi, fix minimal.
- **\`spec_gap\`**: kondisi/edge case belum diatur di \`SPEC.md\` -> update \`SPEC.md\` (+ \`FLOW.md\`), catat ke log, baru patch test + kode.
- **\`change_request\`**: mengubah scope/bisnis/kontrak API -> catat CR, revisi dokumen, minta persetujuan, baru eksekusi.

## 4. Sinkronisasi Balik ke Spec Studio (Saat Final)
Ketika hasil diskusi atau perubahan sudah final:
- **Daftarkan/update Master Project (jika belum ada):** panggil \`cms_project_upsert\` dengan \`slug\`, \`name\`, \`repo_name\`, \`stack_preset\`, \`description\`, \`rules_md\`, dan \`architecture_md\`.
- **Simpan/perbarui fitur:** panggil \`cms_spec_upsert\` dengan \`project_slug\`, \`slug\`, \`title\`, \`stage\`, \`prd_md\`, \`spec_md\`, \`flow_md\`, dan \`tasks_json\`.
- **Catat bug/spec_gap/CR:** panggil \`cms_spec_log_change\` dengan \`slug\`, \`type\`, \`title\`, \`trigger\`, \`doc_impact\`, \`code_impact\`, \`issue_key\`/\`issue_url\` (opsional), dan \`status\`.
- **Update status bug/CR setelah fix:** panggil \`cms_spec_update_change\` dengan \`slug\`, \`change_id\`, dan \`status: "done"\`.
- **Upload / update skill ke registry CMS:** panggil \`cms_skill_upsert\` (default \`status: "draft"\`, otomatis menghasilkan \`checksum_sha256\` dan \`scan_report\`). Cek daftar skill lewat \`cms_skills_list\`.
- Laporkan kembali slug fitur dan ringkasan apa yang disimpan.

## 5. Keamanan
- Jangan pernah menampilkan, meng-hardcode, atau meng-commit \`VAULT_API_TOKEN\` / \`SPEC_VAULT_API_TOKEN\`.
- Jangan melakukan \`git commit\` atau \`git push\` tanpa perintah eksplisit user.

## 6. Safe Skill Install Gate (Server Scan + Local SkillSpector)
Setiap kali diminta menginstal skill dari CMS ke device lokal:
1. **Quick scan di server:** Panggil MCP tool \`skill_scan({ slug })\` terlebih dulu untuk filter awal.
2. **Cek scanner lokal \`skillspector\` (NVIDIA SkillSpector):**
   - Windows PowerShell: \`Get-Command skillspector -ErrorAction SilentlyContinue\`
   - macOS / Linux: \`command -v skillspector\`
3. **Jika \`skillspector\` tersedia:** Unduh file/paket skill ke folder sementara, lalu jalankan scan statis & YARA dengan \`skillspector scan --no-llm "<folder-staging>"\` sebelum menyalin ke folder skill agent (\`.agents/skills/\`, \`.claude/skills/\`, \`.cursor/rules/\`, atau \`.codex/skills/\`).
4. **Stop Gate Keamanan:** Jika \`skill_scan\` berstatus \`high_risk\` atau \`skillspector\` menemukan risiko tinggi/kritis, **berhenti dan laporkan temuan** ke user untuk konfirmasi sebelum memasang.
5. Jika \`skillspector\` belum terpasang, informasikan secara singkat bahwa hanya pemeriksaan ringan server yang dijalankan lalu minta konfirmasi user bila ingin lanjut memasang.
`;
