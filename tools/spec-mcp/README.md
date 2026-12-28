# `reyhananf-spec-mcp`

Local `stdio` MCP server untuk workflow **Spec-Driven Development** (`PRD.md`, `SPEC.md`, `FLOW.md`, `TASKS.md`, `CHANGES.md`) yang terintegrasi dengan **Prompt & Snippet Vault** di `reyhananf-cms` (dengan fallback offline otomatis).

## Instalasi

```powershell
cd d:\07_PROJECTS\Personal\reyhananf-cms\tools\spec-mcp
npm.cmd install
npm.cmd test
```

> Catatan: `tools/spec-mcp/` memiliki `package.json` terpisah dan di-exclude dari `.github/workflows/deploy-cpanel.yml`, jadi tidak membebani server cPanel.

## Environment Variables
- `SPEC_CMS_BASE_URL` (default: `https://cms.reyhananf.web.id`)
- `SPEC_VAULT_API_TOKEN` (opsional: cocokkan dengan `VAULT_API_TOKEN` di `.env` server CMS; bila kosong otomatis pakai fallback template lokal)
- `SPEC_WORKSPACE_ROOT` (opsional: root repo target, default `process.cwd()`)
- `SPEC_CACHE_TTL_MS` (opsional: default `60000`)

## Contoh Konfigurasi MCP Client

Ganti placeholder `<YOUR_VAULT_API_TOKEN>` hanya di file konfigurasi lokal milikmu (jangan pernah commit ke git).

### Antigravity / Cursor / Claude Code (`mcpServers`)

```json
{
  "mcpServers": {
    "reyhananf-spec": {
      "command": "node",
      "args": ["d:/07_PROJECTS/Personal/reyhananf-cms/tools/spec-mcp/src/index.js"],
      "env": {
        "SPEC_CMS_BASE_URL": "https://cms.reyhananf.web.id",
        "SPEC_VAULT_API_TOKEN": "<YOUR_VAULT_API_TOKEN>",
        "SPEC_WORKSPACE_ROOT": "d:/07_PROJECTS/Personal/reyhananf-cms"
      }
    }
  }
}
```

### Codex CLI (`config.toml`)

```toml
[mcp_servers.reyhananf-spec]
command = "node"
args = ["d:/07_PROJECTS/Personal/reyhananf-cms/tools/spec-mcp/src/index.js"]

[mcp_servers.reyhananf-spec.env]
SPEC_CMS_BASE_URL = "https://cms.reyhananf.web.id"
SPEC_VAULT_API_TOKEN = "<YOUR_VAULT_API_TOKEN>"
SPEC_WORKSPACE_ROOT = "d:/07_PROJECTS/Personal/reyhananf-cms"
```

## Sinkronisasi Prompt ke CMS Vault
Dari root `reyhananf-cms`:

```powershell
npm.cmd run db:seed:vault
```

Edit prompt di `/admin/pages/vault` (kategori `spec-workflow`). Perubahan otomatis terbaca oleh MCP server setelah cache 60 detik berakhir.

## Daftar Kemampuan
- **Tools (Lokal & Vault):** `spec_init`, `spec_list`, `spec_log_change`, `vault_list`, `vault_get`, `cms_get_context`
- **Tools (2-Arah Spec Studio CMS):** `cms_projects_list`, `cms_project_get`, `cms_specs_list`, `cms_spec_get`, `cms_spec_upsert`, `cms_spec_log_change`
- **Prompts:** `spec_architect`, `spec_review`, `spec_execute`, `spec_triage`, `spec_audit`
- **Resources:** `spec://{feature_slug}/{doc}`, `cms://skills/{slug}/skill.md`, `cms://context/skills`
