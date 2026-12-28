# FLOW: Spec-Driven Development Workflow + MCP Server (`spec-mcp`)

## 1. Alur Utama Fitur Baru (End-to-End)

```mermaid
flowchart TD
    A["Ide / Permintaan Fitur"] --> B{"Skala & Risiko?"}
    B -- "Kecil / Menengah" --> C["spec_init (mode: lite)<br/>SPEC.md + CHANGES.md"]
    B -- "Besar / API / DB / Auth" --> D["spec_init (mode: full)<br/>PRD + SPEC + FLOW + TASKS + CHANGES"]
    C --> E["Prompt: spec_architect<br/>(Read-Only Recon Repo + Tulis Spec)"]
    D --> E
    E --> F["Stop Gate 1: Review User<br/>(Opsional: spec_review)"]
    F -- "Revisi / Jawab Open Questions" --> E
    F -- "Approved" --> G["Prompt: spec_execute<br/>(1 task_id atomik per sesi)"]
    G --> H["Test / Build / Verifikasi"]
    H -- "Masih ada task" --> G
    H -- "Semua task selesai" --> I["Prompt: spec_audit<br/>(Cek Kode vs SPEC & Acceptance Criteria)"]
    I -- "Ada gap" --> J["Masuk Alur Triage"]
    I -- "Sesuai" --> K["Commit & Deploy"]
```

---

## 2. Alur Triage Bug & Input Baru (Anti-Spec Drift)

```mermaid
flowchart TD
    R["Bug / Edge Case / Input Baru"] --> T["Prompt: spec_triage<br/>(Read-Only terhadap docs/features/slug/)"]
    T --> K{"Klasifikasi?"}
    K -- "1. Bug Implementasi<br/>(Melanggar SPEC)" --> B1["Spec TIDAK diubah"]
    B1 --> B2["Tulis test reproduksi (fail)"]
    B2 --> B3["Fix kode minimal -> test hijau"]
    B3 --> B4["Catat ringkas via spec_log_change (type: bug)"]

    K -- "2. Spec Gap / Edge Case<br/>(Belum diatur SPEC)" --> G1["spec_log_change (type: spec_gap)"]
    G1 --> G2["Update SPEC.md (+ FLOW.md jika perlu)"]
    G2 --> G3["Approval singkat user"]
    G3 --> G4["Tambah test + patch kode"]

    K -- "3. Change Request / Fitur Baru<br/>(Ubah scope/API/bisnis)" --> C1["spec_log_change (type: change_request)"]
    C1 --> C2["Draft revisi PRD / SPEC / FLOW / TASKS"]
    C2 --> C3["Stop Gate: Wajib Approval User"]
    C3 -- "Ditolak" --> C4["Update status CR: rejected (arsip)"]
    C3 -- "Disetujui" --> C5["Eksekusi via spec_execute per task"]
```

---

## 3. Sequence Diagram: MCP Server <-> CMS <-> Workspace Lokal

```mermaid
sequenceDiagram
    participant U as Developer (IDE)
    participant A as AI Coding Agent
    participant M as spec-mcp (stdio lokal)
    participant F as Repo Lokal (docs/features/)
    participant C as reyhananf-cms (API)

    U->>A: Panggil prompt spec_architect(slug, problem)
    A->>M: prompts/get spec_architect
    alt Token aktif & cache miss
        M->>C: GET /api/v1/vault?category=spec-workflow (timeout 5s)
        alt CMS 200 OK
            C-->>M: Prompt canonical terbaru
        else Timeout / 401 / 5xx
            M->>M: Gunakan fallback template lokal
        end
    else Token kosong / offline mode
        M->>M: Gunakan fallback template lokal
    end
    M-->>A: Prompt ter-render + guard read-only
    A->>F: Recon codebase + panggil spec_init
    F-->>A: Folder docs/features/<slug>/ siap
    A->>F: Isi PRD.md, SPEC.md, FLOW.md, TASKS.md
    A-->>U: Stop Gate: Ringkasan + Open Questions
```

---

## 4. State Transition Entri `CHANGES.md`

```mermaid
stateDiagram-v2
    [*] --> proposed: spec_log_change
    proposed --> approved: User setuju
    proposed --> rejected: User tolak (alasan dicatat)
    approved --> done: Kode + test terverifikasi
    done --> [*]
    rejected --> [*]
```

---

## 5. Failure Paths & Fallback Matrix
| Kondisi Gagal | Perilaku yang Diharapkan |
| --- | --- |
| `reyhananf-cms` down / timeout > 5s | `cmsClient` otomatis fallback ke template lokal dan menandai `source: "local_fallback"`. |
| `VAULT_API_TOKEN` tidak valid (`401`) | Tidak crash dan tidak retry loop; catat peringatan ringkas ke `stderr`, fallback ke template lokal. |
| `feature_slug` invalid / path traversal | Tolak sebelum akses filesystem dengan pesan error eksplisit. |
| File spec sudah ada saat `spec_init` | Gagal aman (`overwrite: false`), beri tahu user file mana yang sudah ada. |
| `CHANGES.md` belum ada saat `spec_log_change` | Buat header `CHANGES.md` otomatis lalu tambahkan `CR-001`. |
