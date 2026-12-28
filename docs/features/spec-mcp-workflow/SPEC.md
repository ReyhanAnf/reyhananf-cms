# SPEC: Spec-Driven Development Workflow + MCP Server (`spec-mcp`)

## 1. Arsitektur Komponen

```text
reyhananf-cms (Production / Local)
├── table: vault_items (existing, tidak diubah schema-nya)
├── table: skills (existing)
├── GET /api/v1/skills/registry.json (existing, publik)
├── GET /api/v1/skills/:slug/skill.md (existing, publik)
├── GET /api/v1/portfolio (existing, publik)
└── GET /api/v1/vault (NEW, opsional, read-only Bearer token)

tools/spec-mcp/ (atau repo terpisah spec-mcp/)
├── package.json              # terpisah dari root package.json CMS (cPanel tidak terpengaruh)
├── src/
│   ├── index.js              # entrypoint MCP stdio server
│   ├── config.js             # env loader (SPEC_CMS_URL, VAULT_API_TOKEN, DEFAULT_WORKSPACE)
│   ├── cmsClient.js          # fetch ke CMS (timeout 5s, cache TTL 60s, fallback offline)
│   ├── templates/            # template markdown PRD, SPEC, FLOW, TASKS, CHANGES + prompt fallback
│   ├── tools/                # spec_init, spec_list, spec_log_change, vault_list, vault_get, cms_get_context
│   ├── prompts/              # spec_architect, spec_review, spec_execute, spec_triage, spec_audit
│   └── resources/            # spec://{slug}/{doc}, cms://skills/{slug}/skill.md, cms://context
└── test/
    └── smoke.test.js         # test node:test untuk validator, path-safety, scaffold, dan fallback
```

**Catatan Deploy cPanel (`reyhananf-cms`):**
- Root `package.json` **tidak ditambah** dependency `@modelcontextprotocol/sdk`.
- Pastikan `.github/workflows/deploy-cpanel.yml` mengecualikan `tools/spec-mcp` (atau jika repo terpisah, nol dampak sama sekali).

---

## 2. Kontrak API Baru di `reyhananf-cms` (Opsional / Opsi A)

### `GET /api/v1/vault`
Endpoint read-only untuk mengambil prompt/snippet dari tabel `vault_items` (tanpa mengubah schema tabel).

- **Auth:** Wajib header `Authorization: Bearer <VAULT_API_TOKEN>`.
  - Gunakan perbandingan konstan (`crypto.timingSafeEqual`) terhadap `config.vaultApiToken`.
  - Jika env `VAULT_API_TOKEN` kosong/tidak diset di server -> endpoint mengembalikan `404` atau `503` (disabled by default, fail-closed).
- **Rate Limit:** 60 req/menit per IP (menggunakan `express-rate-limit` yang sudah ada di repo).
- **Query Params (opsional):**
  - `kind`: `prompt | snippet`
  - `category`: string (mis. `spec-workflow`)
  - `tag`: string
  - `q`: keyword search (case-insensitive pada `title`, `notes`, `tags`)
- **Response `200 OK`:**
  ```json
  {
    "schema_version": 1,
    "generated_at": "2026-12-28T09:00:00.000Z",
    "items": [
      {
        "id": 12,
        "kind": "prompt",
        "title": "spec_architect",
        "category": "spec-workflow",
        "language": "markdown",
        "content": "...",
        "tags": ["sdd", "spec", "architect"],
        "notes": "Fase perancangan read-only PRD/SPEC/FLOW/TASKS",
        "is_pinned": true,
        "updated_at": "2026-12-28T09:00:00.000Z"
      }
    ]
  }
  ```
- **Error Matrix:**
  - `401 Unauthorized`: header tidak ada atau token tidak cocok.
  - `404 Not Found` / `503 Service Unavailable`: `VAULT_API_TOKEN` belum dikonfigurasi (feature off).
  - `429 Too Many Requests`: melewati rate limit.
  - `500 Internal Server Error`: error DB (jangan bocorkan detail SQL/env).

---

## 3. Spesifikasi MCP Server (`spec-mcp`)

- **Transport:** `stdio` (`@modelcontextprotocol/sdk` + `zod`).
- **Environment Variables:**
  - `SPEC_CMS_BASE_URL` (default: `https://cms.reyhananf.web.id`)
  - `SPEC_VAULT_API_TOKEN` (opsional; kosong = pakai template lokal)
  - `SPEC_WORKSPACE_ROOT` (opsional; default `process.cwd()`, wajib validasi path traversal)
  - `SPEC_CACHE_TTL_MS` (default: `60000`)

### 3.1 MCP Tools
| Tool | Input Schema (`zod`) | Output & Perilaku |
| --- | --- | --- |
| `spec_init` | `{ feature_slug, mode: 'lite' \| 'full', title?, summary?, workspace_root?, overwrite?: false }` | Membuat `docs/features/<slug>/` berisi template dokumen sesuai `mode`. Menolak overwrite bila file sudah ada kecuali `overwrite: true`. |
| `spec_list` | `{ workspace_root? }` | Daftar semua fitur di `docs/features/` beserta file yang tersedia dan status terakhir dari `CHANGES.md` / `TASKS.md`. |
| `spec_log_change` | `{ feature_slug, type: 'bug' \| 'spec_gap' \| 'change_request', title, trigger, doc_impact?, code_impact?, status?: 'proposed' \| 'approved' \| 'done', workspace_root? }` | Auto-increment ID (`CR-001`, `CR-002`, ...) dan append entri terstruktur ke `CHANGES.md` secara aman. |
| `vault_list` | `{ kind?, category?, tag?, q? }` | Ambil prompt/snippet dari CMS (`GET /api/v1/vault`) jika token aktif, atau kembalikan daftar fallback lokal dengan flag `source: 'cms' \| 'local_fallback'`. |
| `vault_get` | `{ title_or_id }` | Ambil satu item vault lengkap + daftar placeholder `{{var}}` yang terdeteksi di konten. |
| `cms_get_context` | `{ project_hint? }` | Mengembalikan ringkasan konteks aman dari CMS (daftar `skills` terbaru, metadata `profile` publik) + template aturan workspace lokal bila file `AGENTS.md`/`README.md` ada. |

### 3.2 MCP Prompts (Canonical Workflow Prompts)
Semua prompt dibaca dari `vault_items` (`category = 'spec-workflow'`, dicocokkan lewat `title`) dengan fallback lokal identik.

| Prompt Name | Argumen | Fungsi |
| --- | --- | --- |
| `spec_architect` | `feature_slug`, `problem_and_goal`, `mode?`, `actors?`, `constraints?` | Fase read-only: recon repo -> buat/lengkapi dokumen spec -> tampilkan Open Questions -> **stop gate**. |
| `spec_review` | `feature_slug`, `focus?` | Audit kritis dokumen spec (ambiguitas, edge case bolong, security, backward compatibility, blast radius). |
| `spec_execute` | `feature_slug`, `task_id` | Eksekusi tepat satu task dari `TASKS.md`, verifikasi test/build, tandai selesai, lalu **stop**. |
| `spec_triage` | `feature_slug`, `report` | Triage bug/input baru ke `bug` / `spec_gap` / `change_request`, siapkan draft `CHANGES.md` + diff spec sebelum ubah kode. |
| `spec_audit` | `feature_slug` | Verifikasi pasca-implementasi: cocokkan diff kode terhadap `SPEC.md`, `FLOW.md`, dan Acceptance Criteria. |

### 3.3 MCP Resources
- `spec://{feature_slug}/{doc}` -> `doc` terbatas pada enum `PRD.md | SPEC.md | FLOW.md | TASKS.md | CHANGES.md`.
- `cms://skills/{slug}/skill.md` -> proxy read-only ke `/api/v1/skills/:slug/skill.md`.
- `cms://context/skills` -> daftar skill registry dari `/api/v1/skills/registry.json`.

---

## 4. Validasi & Keamanan (Wajib)
- **Slug Validation:** Regex ketat `/^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/` (lowercase kebab-case).
- **Path Traversal Guard:** Semua baca/tulis file di `workspace_root` wajib di-resolve dengan `path.resolve` dan diverifikasi `resolved.startsWith(path.resolve(docsRoot) + path.sep)`.
- **No Secret Leakage:** Token `SPEC_VAULT_API_TOKEN` tidak boleh pernah muncul di output tool, error message, atau log stderr.
- **No Arbitrary Execution:** MCP tidak menyediakan tool shell/exec.
- **Stdio Cleanliness:** Semua log debug MCP wajib ke `console.error` (stderr), jangan pernah `console.log` ke stdout karena merusak protokol JSON-RPC stdio.

---

## 5. Kompatibilitas Mundur & Performa
- Endpoint publik existing (`/health`, `/profile`, `/portfolio`, `/skills/*`, `/s/:code`) tidak berubah.
- Endpoint `/api/v1/admin/*` tidak berubah.
- Timeout HTTP ke CMS dibatasi `5000ms` dengan in-memory cache `60s` agar tool MCP tetap responsif dan tidak membanjiri LiteSpeed.

---

## 6. Seed Prompt Canonical (`scripts/seed-vault-prompts.js`)
Menyisipkan 5 prompt canonical ke `vault_items` (`category = 'spec-workflow'`, `language = 'markdown'`, `tags = ["sdd","mcp","workflow"]`) secara idempotent (cek berdasarkan `title` + `category` agar tidak duplikat saat dijalankan ulang; tidak menimpa item yang sudah diedit user kecuali flag `--force` diberikan).

---

## 7. Acceptance Criteria (Given / When / Then)
1. **Scaffold Aman:**
   - *Given* folder `docs/features/auth-refresh/` belum ada,
   - *When* memanggil `spec_init({ feature_slug: 'auth-refresh', mode: 'full' })`,
   - *Then* terbuat tepat 5 file (`PRD.md`, `SPEC.md`, `FLOW.md`, `TASKS.md`, `CHANGES.md`) tanpa menimpa file di luar folder tersebut.
2. **Penolakan Path Traversal:**
   - *Given* input `feature_slug: '../secret'`,
   - *When* memanggil `spec_init` atau `spec_log_change`,
   - *Then* tool menolak dengan error validasi dan tidak menulis/membaca file apa pun.
3. **Auto-increment Change Log:**
   - *Given* `CHANGES.md` sudah memiliki `CR-001`,
   - *When* memanggil `spec_log_change` dengan `type: 'spec_gap'`,
   - *Then* entri baru otomatis bernomor `CR-002` dengan timestamp ISO dan format markdown valid.
4. **Offline Fallback:**
   - *Given* `SPEC_CMS_BASE_URL` tidak dapat dijangkau atau token kosong,
   - *When* memanggil `vault_list` atau prompt `spec_architect`,
   - *Then* MCP mengembalikan template fallback lokal dalam < 5s (atau instan bila tanpa token) dengan `source: 'local_fallback'`.
5. **Fail-Closed Auth CMS:**
   - *Given* `VAULT_API_TOKEN` diset di `.env` server,
   - *When* request `GET /api/v1/vault` dikirim tanpa header/token salah,
   - *Then* CMS mengembalikan `401 Unauthorized` dan tidak mengirim data `vault_items`.
