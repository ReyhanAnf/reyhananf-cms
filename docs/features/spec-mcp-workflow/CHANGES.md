# CHANGES: Spec-Driven Development Workflow + MCP Server (`spec-mcp-workflow`)

Log delta untuk `bug`, `spec_gap`, dan `change_request` setelah spec awal disetujui.

## CR-001 | 2026-12-28 | change_request | status: done
- **Judul:** Initial full setup implementation (Opsi A)
- **Trigger:** Persetujuan user ("Proceed semuanya") untuk membangun endpoint read-only `GET /api/v1/vault`, seeder prompt idempotent, exclude deploy cPanel, dan MCP server lokal `tools/spec-mcp/`.
- **Dampak Dokumen:** `docs/features/spec-mcp-workflow/` (PRD, SPEC, FLOW, TASKS, CHANGES).
- **Dampak Kode:** `src/config.js`, `.env.example`, `src/routes/public.js`, `package.json`, `scripts/seed-vault-prompts.js`, `.github/workflows/deploy-cpanel.yml`, `tools/spec-mcp/*`.
