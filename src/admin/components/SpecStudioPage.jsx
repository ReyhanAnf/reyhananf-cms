import React, { useCallback, useEffect, useMemo, useState } from 'react';
import SpecMarkdownView, { MarkdownPreview } from './SpecMarkdownView';
import {
  ConfirmModal,
  Icons,
  ToastStack,
  extractApiError,
  formatRelativeDate,
  useToast,
} from './ui';

const SIMPLE_STATUSES = [
  { key: 'planning', label: 'Planning', dbStage: 'spec' },
  { key: 'building', label: 'Building', dbStage: 'in_progress' },
  { key: 'done', label: 'Done', dbStage: 'done' },
];

const SIMPLE_STATUS_MAP = Object.fromEntries(SIMPLE_STATUSES.map((s) => [s.key, s]));

function toSimpleStatus(stage) {
  if (stage === 'done') return 'done';
  if (stage === 'in_progress' || stage === 'audit') return 'building';
  return 'planning';
}

function fromSimpleStatus(simpleKey) {
  return SIMPLE_STATUS_MAP[simpleKey]?.dbStage || 'spec';
}

const STACK_PRESETS = [
  { key: 'laravel-livewire', label: 'Laravel + Livewire / Vue / Blade', short: 'Laravel', verify: 'php artisan test' },
  { key: 'nodejs-express', label: 'Node.js + Express', short: 'Node.js', verify: 'npm test' },
  { key: 'go-backend', label: 'Go Backend', short: 'Go', verify: 'go test ./...' },
  { key: 'nextjs-web', label: 'Next.js / Frontend', short: 'Next.js', verify: 'npm run build' },
  { key: 'general', label: 'General / Multi-stack', short: 'General', verify: 'Jalankan test suite proyek' },
];

const STACK_MAP = Object.fromEntries(STACK_PRESETS.map((s) => [s.key, s]));

function getStackTemplate(stackKey, projectName = '', repoName = '') {
  const title = (projectName || '').trim() || '<Nama Project>';
  const repo = (repoName || '').trim() || '<nama-repo>';

  const templates = {
    'laravel-livewire': {
      rules_md: `# Rules: ${title} (Laravel + Livewire / Vue / Blade)
- **Target Repo:** ${repo}
- **Correctness & Blast Radius:** Ubah seminimal mungkin sesuai scope task. Jangan refactor modul lain tanpa diminta.
- **Validation & Security:**
  - Wajib pakai Form Request atau validasi eksplisit di boundary (controller / Livewire action).
  - Wajib authorization check (Policy / Gate / middleware) pada semua endpoint yang mengakses resource user/tenant.
  - Dilarang raw SQL string interpolation; selalu gunakan Eloquent / Query Builder binding.
- **Database & Migration:**
  - Migration harus aman di-rollback (method \`down()\` jelas) dan tambahkan index pada foreign key / kolom filter utama.
  - Hindari N+1 query dengan eager loading (\`with()\`).
- **Testing & Verifikasi:**
  - Tambah Feature/Unit test untuk business logic & edge cases penting.
  - Perintah verifikasi wajib: \`php artisan test\`.
- **Backward Compatibility:** Jangan ubah kontrak route/API/response lama tanpa mencatat \`change_request\`.`,
      architecture_md: `# Architecture: ${title}
- **Recon Awal:** Cek \`routes/web.php\`, \`routes/api.php\`, \`app/Http/Controllers/\`, \`app/Livewire/\`, \`app/Models/\`, \`app/Services/\`, \`database/migrations/\`, dan \`tests/\`.
- **Pola Layer:** Route -> Controller / Livewire Component (tipis) -> Action / Service (business logic) -> Eloquent Model / DB.
- **Config & Assets:** Cek \`config/\`, \`.env.example\`, dan \`vite.config.js\` / \`package.json\`.`,
    },
    'nodejs-express': {
      rules_md: `# Rules: ${title} (Node.js + Express)
- **Target Repo:** ${repo}
- **ESM & Error Handling:** Gunakan \`async/await\` dengan \`try/catch\`, kembalikan error HTTP terstruktur tanpa membocorkan stack trace / SQL / secret.
- **Validation & Security:**
  - Validasi input di boundary (\`zod\` atau guard eksplisit).
  - Selalu gunakan parameterized queries (\`?\`).
  - Endpoint privat wajib auth + rate limiting; token dibandingkan memakai \`crypto.timingSafeEqual\`.
  - Validasi path file agar bebas path traversal (\`path.resolve\` + prefix check).
- **Backward Compatibility:** Jaga kontrak JSON endpoint publik tetap konsisten.
- **Testing & Verifikasi:** Jalankan \`node --check\` dan \`npm test\`.`,
      architecture_md: `# Architecture: ${title}
- **Recon Awal:** Cek \`app.js\` / \`src/index.js\`, \`src/config.js\`, \`src/db.js\`, \`src/routes/\`, \`src/lib/\`, dan \`package.json\`.
- **Pola Layer:** Express Router (validation + auth) -> Service/Helper -> MySQL Pool.`,
    },
    'go-backend': {
      rules_md: `# Rules: ${title} (Go Backend)
- **Target Repo:** ${repo}
- **Idiomatic Go:** Tangani semua error secara eksplisit (jangan diabaikan dengan \`_\`). Bungkus konteks error dengan \`fmt.Errorf("...: %w", err)\`.
- **Context & Timeout:** Selalu teruskan \`context.Context\` pada call DB dan HTTP keluar dengan timeout yang jelas.
- **Concurrency & Safety:** Hindari race condition pada shared state; jaga graceful shutdown untuk HTTP server.
- **Security:** Validasi input request, gunakan parameterized SQL, dan jangan hardcode secret.
- **Testing & Verifikasi:** Jalankan \`go test ./...\` dan \`go vet ./...\`.`,
      architecture_md: `# Architecture: ${title}
- **Recon Awal:** Cek \`go.mod\`, \`cmd/\`, \`internal/handler/\`, \`internal/service/\`, \`internal/repository/\`, dan file config.
- **Prinsip Dependency:** Handler -> Service -> Repository (interface kecil di sisi consumer).`,
    },
    'nextjs-web': {
      rules_md: `# Rules: ${title} (Next.js / Frontend)
- **Target Repo:** ${repo}
- **Design Discipline:** Konsisten dengan design tokens yang ada; hindari UI slop dan layout yang patah di mobile/desktop.
- **Resilience:** Tangani loading, empty, error, dan offline fallback state secara eksplisit.
- **Performance & Accessibility:** Pastikan semantic HTML, kontras terbaca, keyboard focus jelas, dan tidak memicu re-render/fetch berlebihan.
- **Security:** Jangan taruh secret di \`NEXT_PUBLIC_*\`; sanitasi HTML bila ada konten dinamis.
- **Testing & Verifikasi:** Jalankan \`npm run build\` (dan lint/test bila tersedia).`,
      architecture_md: `# Architecture: ${title}
- **Recon Awal:** Cek \`src/app/\` (atau \`pages/\`), \`components/\`, \`lib/\`, \`data/\`, \`public/\`, dan \`next.config.*\`.
- **Data Flow:** Utamakan fetch terpusat di \`lib/\` dengan timeout dan fallback yang aman.`,
    },
    general: {
      rules_md: `# Rules: ${title}
- **Target Repo:** ${repo}
- Minimalkan blast radius; ikuti pola dan utilitas yang sudah ada di codebase.
- Validasi semua input di boundary dan tangani error secara eksplisit.
- Jangan ubah schema DB / kontrak API publik tanpa mencatat perubahan dan persetujuan.
- Verifikasi wajib dengan test/build utama proyek sebelum menandai selesai.`,
      architecture_md: `# Architecture: ${title}
- **Recon Awal:** Periksa entry point, konfigurasi utama, modul bisnis, dan test suite.
- **Boundary & Modul Utama:** (tulis ringkasan modul inti project di sini)`,
    },
  };

  return templates[stackKey] || templates.general;
}

const STEPS = [
  { num: 1, key: 'plan', label: '1. Plan', desc: 'PRD & Spec' },
  { num: 2, key: 'flow', label: '2. Flow', desc: 'Diagram & Error' },
  { num: 3, key: 'build', label: '3. Build', desc: 'Tasks' },
  { num: 4, key: 'ship', label: '4. Bugs & Ship', desc: 'Changes & Audit' },
];

const EMPTY_PROJECT_FORM = {
  id: null,
  name: '',
  slug: '',
  repo_name: '',
  stack_preset: 'laravel-livewire',
  description: '',
  rules_md: '',
  architecture_md: '',
};

const EMPTY_SPEC_FORM = {
  project_id: '',
  title: '',
  slug: '',
  repo_name: '',
  stack_preset: 'laravel-livewire',
  mode: 'full',
  summary: '',
  tags: '',
};

function buildPromptText(ws, kind, extra = {}, project = null) {
  const stack = STACK_MAP[ws.stack_preset] || STACK_MAP.general;
  const simpleStatus = SIMPLE_STATUS_MAP[toSimpleStatus(ws.stage)]?.label || 'Planning';
  const header = [
    `Master Project: ${project?.name || ws.project_name || '-'} (${project?.slug || ws.project_slug || '-'})`,
    `Feature Spec: ${ws.title} (${ws.slug})`,
    `Target Repo: ${ws.repo_name || project?.repo_name || ws.slug}`,
    `Stack: ${stack.label}`,
    `Status: ${simpleStatus}`,
    `Verifikasi: ${stack.verify}`,
  ].join('\n');

  const rulesBlock = project?.rules_md
    ? `\n--- ATURAN MASTER PROJECT (WAJIB DIIKUTI) ---\n${project.rules_md.trim()}\n`
    : '';

  if (kind === 'plan') {
    return `# Mode: Plan Feature (READ-ONLY)
${header}
${rulesBlock}
Ringkasan Tujuan:
${ws.summary || '(isi ringkasan fitur)'}

Instruksi:
1. Recon codebase (${stack.label}) terlebih dulu. Jangan menebak nama file, route, tabel, atau kolom.
2. Ikuti seluruh aturan Master Project di atas.
3. Susun PRD (tujuan, non-goals, open questions) dan SPEC (kontrak API, DB, validasi, edge cases, acceptance criteria).
4. Jika terhubung MCP \`reyhananf-spec\`, simpan hasil final lewat \`cms_spec_upsert\` (project_slug: "${project?.slug || ws.project_slug || ''}", slug: "${ws.slug}").
5. Stop Gate: tunggu persetujuan sebelum menulis kode produksi.`;
  }

  if (kind === 'review') {
    return `# Mode: Spec Review (READ-ONLY)
${header}
${rulesBlock}
--- SPEC.md ---
${ws.spec_md || '(kosong)'}

Instruksi:
Tinjau kritis kesesuaian codebase, aturan Master Project, kontrak API/DB, validasi, security, edge cases, dan keterujian. Urutkan temuan High -> Medium -> Low. Jangan ubah kode produksi.`;
  }

  if (kind === 'flow') {
    return `# Mode: Design Flow Diagram (READ-ONLY)
${header}
${rulesBlock}
--- Ringkasan SPEC.md ---
${(ws.spec_md || '').slice(0, 3500)}

Instruksi:
Buatkan diagram Mermaid (flowchart atau sequence diagram) yang mencakup happy path, failure path, timeout/fallback, dan matriks kondisi gagal. Jika terhubung MCP \`reyhananf-spec\`, simpan ke \`flow_md\` lewat \`cms_spec_upsert\`.`;
  }

  if (kind === 'execute_task' && extra.task) {
    const t = extra.task;
    const detailsBlock = t.details && String(t.details).trim()
      ? `\n--- Detail Task ---\n${String(t.details).trim()}\n`
      : '';
    return `# Mode: Execute Single Task
${header}
${rulesBlock}
Target Task: ${t.id} - ${t.title}
File Target: ${t.files || '(sesuai SPEC.md)'}
${detailsBlock}
--- Ringkasan SPEC.md ---
${(ws.spec_md || '').slice(0, 3500)}

Aturan Wajib:
1. Kerjakan HANYA task ${t.id}. Jangan refactor di luar scope.
2. Patuhi seluruh aturan Master Project di atas.
3. Jika menemukan Spec Gap atau konflik dengan kode nyata, berhenti dan catat via \`cms_spec_log_change\`.
4. Jalankan verifikasi (${stack.verify}) dan laporkan output nyatanya.`;
  }

  if (kind === 'triage') {
    const report = extra.change
      ? `[${extra.change.id}] (${extra.change.type}) ${extra.change.title}\nTrigger: ${extra.change.trigger || '-'}`
      : '(tempel laporan bug atau input baru di sini)';
    return `# Mode: Bug & Change Triage (READ-ONLY)
${header}
${rulesBlock}
Laporan:
${report}

Langkah Wajib:
1. Cocokkan laporan dengan aturan Master Project, PRD, SPEC, dan FLOW.
2. Klasifikasikan tepat satu: bug | spec_gap | change_request.
3. Jelaskan akar masalah, dampak dokumen/kode, dan opsi solusi minimal.
4. Stop Gate: tunggu konfirmasi sebelum mengubah kode atau kontrak.`;
  }

  return `# Mode: Final Spec Audit (READ-ONLY)
${header}
${rulesBlock}
Tasks: ${(ws.tasks_json || []).filter((t) => t.done).length}/${(ws.tasks_json || []).length} selesai
Open Changes: ${(ws.changes_json || []).filter((c) => c.status !== 'done' && c.status !== 'rejected').length}

Instruksi:
Bandingkan git status/diff aktual terhadap aturan Master Project, SPEC.md, FLOW.md, dan Acceptance Criteria. Beri status PASS/FAIL/UNTESTED per kriteria, catat gap, lalu simpulkan READY atau NEEDS FIX.`;
}

function nextChangeId(changes) {
  let maxNum = 0;
  for (const c of changes || []) {
    const m = String(c.id || '').match(/CR-(\d+)/i);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `CR-${String(maxNum + 1).padStart(3, '0')}`;
}

function nextTaskId(tasks) {
  let maxNum = 0;
  for (const t of tasks || []) {
    const m = String(t.id || '').match(/T(\d+)/i);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `T${maxNum + 1}`;
}

const SlideDrawer = ({ open, title, subtitle, onClose, disabled, children, footer }) => {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !disabled) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, disabled, onClose]);

  if (!open) return null;

  return (
    <div className="rey-drawer-backdrop" onClick={() => !disabled && onClose?.()}>
      <aside
        className="rey-drawer-panel"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rey-drawer-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="rey-icon-btn" onClick={onClose} disabled={disabled}>
            {Icons.x}
          </button>
        </div>
        <div className="rey-drawer-body">{children}</div>
        {footer && <div className="rey-drawer-foot">{footer}</div>}
      </aside>
    </div>
  );
};

const ProjectDrawer = ({ open, initial, saving, onSave, onClose }) => {
  const [form, setForm] = useState(EMPTY_PROJECT_FORM);
  const [rulesTouched, setRulesTouched] = useState(false);
  const [archTouched, setArchTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setRulesTouched(false);
    setArchTouched(false);
    if (initial) {
      setForm({
        id: initial.id,
        name: initial.name || '',
        slug: initial.slug || '',
        repo_name: initial.repo_name || '',
        stack_preset: initial.stack_preset || 'laravel-livewire',
        description: initial.description || '',
        rules_md: initial.rules_md || '',
        architecture_md: initial.architecture_md || '',
      });
    } else {
      const tpl = getStackTemplate('laravel-livewire', '', '');
      setForm({
        ...EMPTY_PROJECT_FORM,
        rules_md: tpl.rules_md,
        architecture_md: tpl.architecture_md,
      });
    }
  }, [open, initial]);

  const handleStackChange = (nextStack) => {
    setForm((p) => {
      if (p.id) return { ...p, stack_preset: nextStack };
      const tpl = getStackTemplate(nextStack, p.name, p.repo_name);
      return {
        ...p,
        stack_preset: nextStack,
        rules_md: rulesTouched ? p.rules_md : tpl.rules_md,
        architecture_md: archTouched ? p.architecture_md : tpl.architecture_md,
      };
    });
  };

  const applyStackTemplate = () => {
    const tpl = getStackTemplate(form.stack_preset, form.name, form.repo_name);
    setForm((p) => ({ ...p, rules_md: tpl.rules_md, architecture_md: tpl.architecture_md }));
    setRulesTouched(false);
    setArchTouched(false);
  };

  const formId = 'rey-spec-project-form';

  return (
    <SlideDrawer
      open={open}
      disabled={saving}
      title={form.id ? `Edit Project: ${form.name}` : 'New Project'}
      subtitle="Aturan & arsitektur project otomatis dipakai AI lewat Prompt & MCP."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="rey-pill-btn rey-pill-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form={formId} className="rey-pill-btn rey-pill-primary" disabled={saving}>
            {saving ? 'Saving...' : form.id ? 'Save Project' : 'Create Project'}
          </button>
        </>
      }
    >
      <form
        id={formId}
        className="rey-drawer-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(form);
        }}
      >
        <div className="rey-field-row">
          <div className="rey-field">
            <label className="rey-label">Project Name *</label>
            <input
              type="text"
              required
              className="rey-input"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="e.g. Talents Mapping App"
            />
          </div>
          <div className="rey-field">
            <label className="rey-label">Slug (MCP key)</label>
            <input
              type="text"
              className="rey-input rey-mono-input"
              value={form.slug}
              disabled={Boolean(form.id)}
              onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
              placeholder="auto-generated"
            />
          </div>
        </div>

        <div className="rey-field-row">
          <div className="rey-field">
            <label className="rey-label">Target Repo</label>
            <input
              type="text"
              className="rey-input rey-mono-input"
              value={form.repo_name}
              onChange={(e) => setForm((p) => ({ ...p, repo_name: e.target.value }))}
              placeholder="e.g. talents-mapping-laravel"
            />
          </div>
          <div className="rey-field">
            <label className="rey-label">Stack</label>
            <select
              className="rey-input"
              value={form.stack_preset}
              onChange={(e) => handleStackChange(e.target.value)}
            >
              {STACK_PRESETS.map((s) => (
                <option key={s.key} value={s.key}>{s.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="rey-field">
          <label className="rey-label">Description</label>
          <textarea
            rows={2}
            className="rey-textarea"
            style={{ minHeight: '76px' }}
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            placeholder="Gambaran singkat project..."
          />
        </div>

        <div className="rey-field">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '6px' }}>
            <label className="rey-label" style={{ margin: 0 }}>Project Rules (rules_md)</label>
            <button
              type="button"
              className="rey-studio-link-btn"
              onClick={applyStackTemplate}
            >
              Isi Template Stack
            </button>
          </div>
          <textarea
            rows={8}
            spellCheck={false}
            className="rey-mono-textarea"
            value={form.rules_md}
            onChange={(e) => {
              setRulesTouched(true);
              setForm((p) => ({ ...p, rules_md: e.target.value }));
            }}
            placeholder="Otomatis terisi template best-practice sesuai Stack yang dipilih..."
          />
        </div>

        <div className="rey-field">
          <label className="rey-label">Architecture Notes (architecture_md)</label>
          <textarea
            rows={6}
            spellCheck={false}
            className="rey-mono-textarea"
            value={form.architecture_md}
            onChange={(e) => {
              setArchTouched(true);
              setForm((p) => ({ ...p, architecture_md: e.target.value }));
            }}
            placeholder="Struktur folder, modul inti, relasi DB/API utama..."
          />
        </div>
      </form>
    </SlideDrawer>
  );
};

const SpecDrawer = ({ open, projects, defaultProjectId, saving, onCreate, onClose }) => {
  const [form, setForm] = useState(EMPTY_SPEC_FORM);

  useEffect(() => {
    if (!open) return;
    const matched = projects.find((p) => String(p.id) === String(defaultProjectId));
    setForm({
      ...EMPTY_SPEC_FORM,
      project_id: matched ? String(matched.id) : '',
      repo_name: matched ? (matched.repo_name || '') : '',
      stack_preset: matched ? (matched.stack_preset || 'laravel-livewire') : 'laravel-livewire',
    });
  }, [open, projects, defaultProjectId]);

  const handleProjectChange = (projId) => {
    const matched = projects.find((p) => String(p.id) === String(projId));
    setForm((p) => ({
      ...p,
      project_id: projId,
      repo_name: matched && matched.repo_name ? matched.repo_name : p.repo_name,
      stack_preset: matched ? matched.stack_preset : p.stack_preset,
    }));
  };

  const formId = 'rey-new-spec-form';

  return (
    <SlideDrawer
      open={open}
      disabled={saving}
      title="New Feature"
      subtitle="Mulai lembar kerja fitur baru dari Step 1 (Plan)."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="rey-pill-btn rey-pill-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form={formId} className="rey-pill-btn rey-pill-primary" disabled={saving}>
            {saving ? 'Creating...' : 'Create & Open'}
          </button>
        </>
      }
    >
      <form
        id={formId}
        className="rey-drawer-form"
        onSubmit={(e) => {
          e.preventDefault();
          onCreate({
            ...form,
            project_id: form.project_id ? Number(form.project_id) : null,
            tags: form.tags
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          });
        }}
      >
        <div className="rey-field">
          <label className="rey-label">Project</label>
          <select
            className="rey-input"
            value={form.project_id}
            onChange={(e) => handleProjectChange(e.target.value)}
          >
            <option value="">(Standalone)</option>
            {projects.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="rey-field">
          <label className="rey-label">Feature Title *</label>
          <input
            type="text"
            required
            className="rey-input"
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            placeholder="e.g. Export Laporan PDF Partner"
          />
        </div>

        <div className="rey-field-row">
          <div className="rey-field">
            <label className="rey-label">Slug (optional)</label>
            <input
              type="text"
              className="rey-input rey-mono-input"
              value={form.slug}
              onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
              placeholder="auto-generated"
            />
          </div>
          <div className="rey-field">
            <label className="rey-label">Stack</label>
            <select
              className="rey-input"
              value={form.stack_preset}
              onChange={(e) => setForm((p) => ({ ...p, stack_preset: e.target.value }))}
            >
              {STACK_PRESETS.map((s) => (
                <option key={s.key} value={s.key}>{s.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="rey-field">
          <label className="rey-label">Summary / Problem</label>
          <textarea
            rows={4}
            className="rey-textarea"
            style={{ minHeight: '104px' }}
            value={form.summary}
            onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
            placeholder="Masalah apa yang ingin diselesaikan?"
          />
        </div>

        <div className="rey-field">
          <label className="rey-label">Target Repo (optional)</label>
          <input
            type="text"
            className="rey-input rey-mono-input"
            value={form.repo_name}
            onChange={(e) => setForm((p) => ({ ...p, repo_name: e.target.value }))}
            placeholder="auto dari project"
          />
        </div>
      </form>
    </SlideDrawer>
  );
};

const EditSpecInfoDrawer = ({ open, draft, projects, saving, onApply, onClose }) => {
  const [form, setForm] = useState({
    project_id: '',
    title: '',
    repo_name: '',
    stack_preset: 'laravel-livewire',
    mode: 'full',
    summary: '',
  });

  useEffect(() => {
    if (!open || !draft) return;
    setForm({
      project_id: draft.project_id ? String(draft.project_id) : '',
      title: draft.title || '',
      repo_name: draft.repo_name || '',
      stack_preset: draft.stack_preset || 'laravel-livewire',
      mode: draft.mode || 'full',
      summary: draft.summary || '',
    });
  }, [open, draft]);

  const formId = 'rey-edit-spec-info-form';

  return (
    <SlideDrawer
      open={open}
      disabled={saving}
      title="Edit Feature Info"
      subtitle="Ubah metadata fitur tanpa meninggalkan lembar kerja."
      onClose={onClose}
      footer={
        <>
          <button type="button" className="rey-pill-btn rey-pill-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form={formId} className="rey-pill-btn rey-pill-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Apply & Save'}
          </button>
        </>
      }
    >
      <form
        id={formId}
        className="rey-drawer-form"
        onSubmit={(e) => {
          e.preventDefault();
          onApply(form);
        }}
      >
        <div className="rey-field">
          <label className="rey-label">Feature Title *</label>
          <input
            type="text"
            required
            className="rey-input"
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
          />
        </div>

        <div className="rey-field">
          <label className="rey-label">Master Project</label>
          <select
            className="rey-input"
            value={form.project_id}
            onChange={(e) => setForm((p) => ({ ...p, project_id: e.target.value }))}
          >
            <option value="">(Standalone)</option>
            {projects.map((p) => (
              <option key={p.id} value={String(p.id)}>{p.name}</option>
            ))}
          </select>
        </div>

        <div className="rey-field-row">
          <div className="rey-field">
            <label className="rey-label">Target Repo</label>
            <input
              type="text"
              className="rey-input rey-mono-input"
              value={form.repo_name}
              onChange={(e) => setForm((p) => ({ ...p, repo_name: e.target.value }))}
            />
          </div>
          <div className="rey-field">
            <label className="rey-label">Stack</label>
            <select
              className="rey-input"
              value={form.stack_preset}
              onChange={(e) => setForm((p) => ({ ...p, stack_preset: e.target.value }))}
            >
              {STACK_PRESETS.map((s) => (
                <option key={s.key} value={s.key}>{s.label}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="rey-field">
          <label className="rey-label">Mode</label>
          <select
            className="rey-input"
            value={form.mode}
            onChange={(e) => setForm((p) => ({ ...p, mode: e.target.value }))}
          >
            <option value="full">Full (PRD + Spec + Flow + Tasks)</option>
            <option value="lite">Lite (Spec + Changes)</option>
          </select>
        </div>

        <div className="rey-field">
          <label className="rey-label">Summary</label>
          <textarea
            rows={4}
            className="rey-textarea"
            style={{ minHeight: '104px' }}
            value={form.summary}
            onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
          />
        </div>
      </form>
    </SlideDrawer>
  );
};

const ConnectMcpDrawer = ({ open, activeProject, onClose, onCopy, onNotify }) => {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [clientTab, setClientTab] = useState('remote_json');
  const [envTab, setEnvTab] = useState('current');
  const [installTab, setInstallTab] = useState('antigravity');
  const [localToken, setLocalToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [tokenRevealed, setTokenRevealed] = useState(false);
  const [revealFormOpen, setRevealFormOpen] = useState(false);
  const [revealPassword, setRevealPassword] = useState('');
  const [revealing, setRevealing] = useState(false);
  const [revealError, setRevealError] = useState('');

  const isLocalHost =
    typeof window !== 'undefined' &&
    ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);

  const loadInfo = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/admin/specs/mcp-info', { credentials: 'include' });
      const data = await res.json();
      if (res.ok) setInfo(data);
    } catch {
      setInfo(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setLocalToken('');
      setShowToken(false);
      setTokenRevealed(false);
      setRevealFormOpen(false);
      setRevealPassword('');
      setRevealError('');
      return;
    }
    loadInfo();
  }, [open, loadInfo]);

  const handleRevealToken = async (e) => {
    e.preventDefault();
    if (!revealPassword) {
      setRevealError('Masukkan password akun admin terlebih dulu.');
      return;
    }
    setRevealing(true);
    setRevealError('');
    try {
      const res = await fetch('/api/v1/admin/specs/reveal-token', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: revealPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setRevealError(data?.error || 'Password salah atau gagal mengambil token.');
        return;
      }
      setLocalToken(String(data.token || ''));
      setTokenRevealed(true);
      setRevealFormOpen(false);
      setRevealPassword('');
      setRevealError('');
      onNotify?.('Token berhasil diambil dan otomatis terpasang di config MCP di bawah.', 'success', 'Verified');
    } catch {
      setRevealError('Gagal menghubungi server.');
    } finally {
      setRevealing(false);
    }
  };

  const handleClearToken = () => {
    setLocalToken('');
    setShowToken(false);
    setTokenRevealed(false);
    setRevealFormOpen(false);
    setRevealPassword('');
    setRevealError('');
  };

  const handleRemoveConn = async (connId) => {
    try {
      const res = await fetch(`/api/v1/admin/specs/mcp-connections/${connId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (res.ok) loadInfo();
    } catch {
      // ignore
    }
  };

  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const targetUrl = isLocalHost && envTab === 'prod' ? 'https://cms.reyhananf.web.id' : currentOrigin;
  const mcpUrl = `${targetUrl}/api/v1/mcp`;
  const mcpPath = isLocalHost && info?.mcp_entry_path
    ? info.mcp_entry_path
    : '<LOCAL_PATH>/reyhananf-cms/tools/spec-mcp/src/index.js';
  const wsRoot = isLocalHost && info?.workspace_root
    ? info.workspace_root
    : '<TARGET_PROJECT_ROOT>';
  const tokenValue = localToken.trim() || '<YOUR_VAULT_API_TOKEN>';
  const skillSlug = info?.skill?.slug || 'spec-studio-workflow';
  const skillUrl = `${targetUrl}/api/v1/skills/${skillSlug}/skill.md`;
  const connections = Array.isArray(info?.connections) ? info.connections : [];
  const onlineCount = Number(info?.online_count || 0);

  const configSnippet = clientTab === 'remote_json'
    ? JSON.stringify(
        {
          mcpServers: {
            'reyhananf-spec': {
              url: mcpUrl,
              headers: {
                Authorization: `Bearer ${tokenValue}`,
                'X-MCP-Client-Name': 'antigravity',
              },
            },
          },
        },
        null,
        2
      )
    : clientTab === 'remote_toml'
    ? `[mcp_servers.reyhananf-spec]
url = "${mcpUrl}"

[mcp_servers.reyhananf-spec.http_headers]
Authorization = "Bearer ${tokenValue}"
X-MCP-Client-Name = "codex"`
    : JSON.stringify(
        {
          mcpServers: {
            'reyhananf-spec': {
              command: 'node',
              args: [mcpPath],
              env: {
                SPEC_CMS_BASE_URL: targetUrl,
                SPEC_VAULT_API_TOKEN: tokenValue,
                SPEC_WORKSPACE_ROOT: wsRoot,
                SPEC_CLIENT_NAME: 'antigravity',
              },
            },
          },
        },
        null,
        2
      );

  const installCmds = {
    antigravity: `New-Item -ItemType Directory -Force -Path ".agents\\skills\\${skillSlug}" | Out-Null; Invoke-WebRequest -Uri "${skillUrl}" -OutFile ".agents\\skills\\${skillSlug}\\SKILL.md"`,
    claude: `mkdir -p ".claude/skills/${skillSlug}" && curl -fsSL "${skillUrl}" -o ".claude/skills/${skillSlug}/SKILL.md"`,
    cursor: `mkdir -p ".cursor/rules" && curl -fsSL "${skillUrl}" -o ".cursor/rules/${skillSlug}.mdc"`,
    codex: `mkdir -p ".codex/skills/${skillSlug}" && curl -fsSL "${skillUrl}" -o ".codex/skills/${skillSlug}/SKILL.md"`,
  };

  const genTokenCmd = `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`;
  const projSlug = activeProject?.slug || '<project-slug>';
  const remoteJsonForPrompt = JSON.stringify(
    {
      mcpServers: {
        'reyhananf-spec': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${tokenValue}`,
            'X-MCP-Client-Name': 'antigravity',
          },
        },
      },
    },
    null,
    2
  );
  const projectContextBlock = activeProject
    ? [
        `- Master Project: **${activeProject.name}** (slug: \`${activeProject.slug}\`)`,
        `- Target Repo: \`${activeProject.repo_name || '-'}\``,
        `- Stack: ${STACK_MAP[activeProject.stack_preset]?.label || activeProject.stack_preset}`,
        `- Setelah MCP aktif, panggil \`cms_project_get("${activeProject.slug}")\` untuk memuat aturan terbaru.`,
      ].join('\n')
    : `- Belum ada project spesifik yang dipilih. Setelah MCP aktif, panggil \`cms_projects_list()\` lalu tanya saya project mana yang aktif.`;

  const fullSetupPrompt = `# Setup Integrasi Spec Studio MCP + Skill

Tolong hubungkan workspace / AI client ini ke **reyhananf-cms Spec Studio** menggunakan **Remote Streamable HTTP MCP** (tidak butuh clone repo CMS atau path lokal Linux).

## 1. Daftarkan Remote MCP Server
Tambahkan entry \`reyhananf-spec\` berikut ke konfigurasi MCP client kamu (contoh Antigravity: \`~/.gemini/config/mcp_config.json\`, tanpa menghapus MCP server lain yang sudah ada):

\`\`\`json
${remoteJsonForPrompt}
\`\`\`

## 2. Pasang Skill \`spec-studio-workflow\`
Unduh dan pasang file skill dari URL ini:
- Skill URL: ${skillUrl}
- ZIP Pack (opsional): ${targetUrl}/api/v1/skills/${skillSlug}/download
- Target path Antigravity: \`.agents/skills/${skillSlug}/SKILL.md\` (atau global \`~/.gemini/config/skills/${skillSlug}/SKILL.md\`)

## 3. Konteks Master Project Aktif
${projectContextBlock}

## 4. Verifikasi & Keamanan
1. Pastikan tool \`cms_projects_list\`, \`cms_project_get\`, \`cms_spec_upsert\`, dan \`cms_spec_log_change\` terdaftar.
2. Tarik aturan project dari server dan konfirmasi sudah siap mengikuti alur 4 langkah (Plan -> Flow -> Build -> Bugs & Ship).
3. Jangan pernah menampilkan ulang token secara plaintext di ringkasan, dan jangan commit token ke git.`;

  return (
    <SlideDrawer
      open={open}
      title="Connect MCP & Skill"
      subtitle="Tinggal copy-paste untuk menghubungkan chat AI / repo lain (Laravel, Node.js, Go, Next.js) ke Spec Studio."
      onClose={onClose}
      footer={
        <button type="button" className="rey-pill-btn rey-pill-primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <div className="rey-connect-stack">
        <section className="rey-connect-section">
          <div className="rey-connect-sec-head">
            <h3>1. Server Token Status</h3>
            <span className={`rey-spec-stage-pill ${info?.token_configured ? 'is-done' : 'is-audit'}`}>
              {loading ? 'Checking...' : info?.token_configured ? 'VAULT_API_TOKEN Active' : 'Not Set in .env'}
            </span>
          </div>

          {info?.token_configured ? (
            <>
              {!tokenRevealed ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <p className="rey-connect-hint" style={{ marginBottom: 0 }}>
                    Token aktif di server. Verifikasi password login CMS untuk mengambil token dan otomatis memasukkannya ke config MCP di bawah.
                  </p>
                  {!revealFormOpen ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                      <button
                        type="button"
                        className="rey-pill-btn rey-pill-primary rey-btn-sm"
                        onClick={() => {
                          setRevealFormOpen(true);
                          setRevealError('');
                        }}
                      >
                        {Icons.lock}
                        <span>Ambil Token</span>
                      </button>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleRevealToken}
                      style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '12px', borderRadius: '10px', border: '1px solid var(--cms-border)', background: 'var(--cms-surface)' }}
                    >
                      <label className="rey-label">Password Akun Admin</label>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <input
                          type="password"
                          autoFocus
                          className="rey-input"
                          style={{ flex: '1 1 200px' }}
                          value={revealPassword}
                          onChange={(e) => setRevealPassword(e.target.value)}
                          placeholder="Masukkan password login CMS..."
                        />
                        <button
                          type="submit"
                          className="rey-pill-btn rey-pill-primary rey-btn-sm"
                          disabled={revealing}
                        >
                          {revealing ? 'Checking...' : 'Verifikasi & Ambil'}
                        </button>
                        <button
                          type="button"
                          className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                          disabled={revealing}
                          onClick={() => {
                            setRevealFormOpen(false);
                            setRevealPassword('');
                            setRevealError('');
                          }}
                        >
                          Batal
                        </button>
                      </div>
                      {revealError && (
                        <p style={{ margin: 0, fontSize: '12px', color: '#b42318', fontWeight: 600 }}>
                          {revealError}
                        </p>
                      )}
                    </form>
                  )}
                </div>
              ) : (
                <div className="rey-field">
                  <label className="rey-label">Token Aktif (otomatis terpasang di config MCP, akan dihapus saat drawer ditutup)</label>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                    <input
                      type={showToken ? 'text' : 'password'}
                      readOnly
                      className="rey-input rey-mono-input"
                      style={{ flex: '1 1 200px' }}
                      value={localToken}
                    />
                    <button
                      type="button"
                      className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                      onClick={() => setShowToken((v) => !v)}
                    >
                      {showToken ? 'Hide' : 'Show'}
                    </button>
                    <button
                      type="button"
                      className="rey-pill-btn rey-pill-primary rey-btn-sm"
                      onClick={() => onCopy(localToken, 'VAULT_API_TOKEN')}
                    >
                      {Icons.copy}
                      <span>Copy</span>
                    </button>
                    <button
                      type="button"
                      className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                      onClick={handleClearToken}
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <p className="rey-connect-hint">
                Generate token lalu tempel ke <code>.env</code> CMS sebagai <code>VAULT_API_TOKEN</code> (restart server setelah mengubah <code>.env</code>).
              </p>
              <div className="rey-code-wrap">
                <div className="rey-code-head">
                  <span>PowerShell Generate Token</span>
                  <button type="button" onClick={() => onCopy(genTokenCmd, 'Generate token command')}>Copy</button>
                </div>
                <pre className="rey-code-block">{genTokenCmd}</pre>
              </div>
              <div className="rey-field" style={{ marginTop: '10px' }}>
                <label className="rey-label">Temp Token Preview (lokal browser saja, tidak dikirim ke server)</label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type={showToken ? 'text' : 'password'}
                    className="rey-input rey-mono-input"
                    value={localToken}
                    onChange={(e) => setLocalToken(e.target.value)}
                    placeholder="Paste token di sini agar langsung masuk ke config di bawah..."
                  />
                  <button
                    type="button"
                    className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                    onClick={() => setShowToken((v) => !v)}
                  >
                    {showToken ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>

        <section className="rey-connect-section" style={{ borderColor: '#b7d2fb', background: '#f4f8ff' }}>
          <div className="rey-connect-sec-head">
            <h3>Quick Connect (1-Click Copy All)</h3>
            <span className="rey-spec-stage-pill is-building">MCP + Skill + Konteks</span>
          </div>
          <p className="rey-connect-hint">
            Satu tombol copy berisi config Remote MCP, link install Skill, dan konteks Master Project aktif{activeProject ? ` (${activeProject.name})` : ''}. Tinggal paste ke chat AI mana pun.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              className="rey-pill-btn rey-pill-primary rey-btn-sm"
              onClick={() => onCopy(fullSetupPrompt, 'Full Setup Prompt (MCP + Skill + Konteks)')}
            >
              {Icons.copy}
              <span>Copy Full Setup Prompt</span>
            </button>
          </div>
          <details style={{ marginTop: '10px' }}>
            <summary style={{ cursor: 'pointer', fontSize: '12px', fontWeight: 600, color: 'var(--cms-primary)' }}>
              Preview prompt lengkap
            </summary>
            <div className="rey-code-wrap" style={{ marginTop: '8px' }}>
              <div className="rey-code-head">
                <span>full-setup-prompt.md</span>
                <button type="button" onClick={() => onCopy(fullSetupPrompt, 'Full Setup Prompt')}>Copy</button>
              </div>
              <pre className="rey-code-block">{fullSetupPrompt}</pre>
            </div>
          </details>
        </section>

        <section className="rey-connect-section">
          <div className="rey-connect-sec-head">
            <h3>2. Copy-Paste MCP Config</h3>
            {isLocalHost && (
              <div className="rey-sub-switch">
                <button
                  type="button"
                  className={`rey-sub-switch-btn ${envTab === 'current' ? 'is-active' : ''}`}
                  onClick={() => setEnvTab('current')}
                >
                  Local / Current
                </button>
                <button
                  type="button"
                  className={`rey-sub-switch-btn ${envTab === 'prod' ? 'is-active' : ''}`}
                  onClick={() => setEnvTab('prod')}
                >
                  Production
                </button>
              </div>
            )}
          </div>
          <p className="rey-connect-hint">
            Pakai <strong>Remote URL</strong> agar langsung jalan di Windows/Mac/Linux tanpa clone repo CMS dan tanpa path lokal.
          </p>
          <div className="rey-sub-switch" style={{ marginBottom: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`rey-sub-switch-btn ${clientTab === 'remote_json' ? 'is-active' : ''}`}
              onClick={() => setClientTab('remote_json')}
            >
              Remote URL (JSON)
            </button>
            <button
              type="button"
              className={`rey-sub-switch-btn ${clientTab === 'remote_toml' ? 'is-active' : ''}`}
              onClick={() => setClientTab('remote_toml')}
            >
              Codex (TOML)
            </button>
            <button
              type="button"
              className={`rey-sub-switch-btn ${clientTab === 'local_stdio' ? 'is-active' : ''}`}
              onClick={() => setClientTab('local_stdio')}
            >
              Local Stdio (Opsional)
            </button>
          </div>
          <div className="rey-code-wrap">
            <div className="rey-code-head">
              <span>{clientTab === 'remote_toml' ? 'config.toml' : 'mcp_config.json'}</span>
              <button type="button" onClick={() => onCopy(configSnippet, 'MCP config')}>Copy Config</button>
            </div>
            <pre className="rey-code-block">{configSnippet}</pre>
          </div>
        </section>

        <section className="rey-connect-section">
          <div className="rey-connect-sec-head">
            <h3>3. Connected MCP Clients ({onlineCount} online)</h3>
            <button
              type="button"
              className="rey-pill-btn rey-pill-secondary rey-btn-sm"
              onClick={loadInfo}
              disabled={loading}
            >
              <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
          {connections.length === 0 ? (
            <p className="rey-connect-hint" style={{ marginBottom: 0 }}>
              Belum ada client MCP yang terhubung. Saat server MCP berjalan dengan token aktif, koneksi akan otomatis tercatat di sini (heartbeat setiap 60 detik).
            </p>
          ) : (
            <div className="rey-conn-list">
              {connections.map((c) => (
                <div key={c.id} className="rey-conn-row">
                  <span className={`rey-conn-dot ${c.is_online ? 'is-online' : ''}`} title={c.is_online ? 'Online' : 'Idle / Offline'} />
                  <div className="rey-conn-info">
                    <div className="rey-conn-title">
                      <strong>{c.client_name || 'spec-mcp'}</strong>
                      {c.hostname && <small>{c.hostname}</small>}
                      <span className="rey-spec-task-id">{c.last_action}</span>
                    </div>
                    <div className="rey-conn-meta">
                      {c.workspace_path && <code>{c.workspace_path}</code>}
                      <span>{formatRelativeDate(c.last_seen_at)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="rey-icon-btn rey-icon-btn-danger"
                    title="Remove log"
                    onClick={() => handleRemoveConn(c.id)}
                  >
                    {Icons.trash}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rey-connect-section">
          <div className="rey-connect-sec-head">
            <h3>4. Download &amp; Install Skill</h3>
            <span className="rey-spec-stage-pill is-building">
              {skillSlug} v{info?.skill?.version || '1.0.0'}
            </span>
          </div>
          <p className="rey-connect-hint">
            Skill ini mengajarkan AI cara menarik aturan Master Project, menjalankan alur 4 langkah, triage bug, dan sinkronisasi 2 arah ke Spec Studio.
          </p>
          <div className="rey-connect-downloads">
            <a
              href={`/api/v1/skills/${skillSlug}/download`}
              className="rey-pill-btn rey-pill-primary rey-btn-sm"
              style={{ textDecoration: 'none' }}
            >
              {Icons.download}
              <span>Download Skill (.zip)</span>
            </a>
            <a
              href={`/api/v1/skills/${skillSlug}/skill.md`}
              download="SKILL.md"
              className="rey-pill-btn rey-pill-secondary rey-btn-sm"
              style={{ textDecoration: 'none' }}
            >
              {Icons.download}
              <span>Download SKILL.md</span>
            </a>
          </div>
          <div className="rey-sub-switch" style={{ marginTop: '10px', marginBottom: '8px', flexWrap: 'wrap' }}>
            {[
              { k: 'antigravity', l: 'Antigravity (PS)' },
              { k: 'claude', l: 'Claude Code' },
              { k: 'cursor', l: 'Cursor' },
              { k: 'codex', l: 'Codex' },
            ].map((p) => (
              <button
                key={p.k}
                type="button"
                className={`rey-sub-switch-btn ${installTab === p.k ? 'is-active' : ''}`}
                onClick={() => setInstallTab(p.k)}
              >
                {p.l}
              </button>
            ))}
          </div>
          <div className="rey-code-wrap">
            <div className="rey-code-head">
              <span>1-Line Install Command</span>
              <button type="button" onClick={() => onCopy(installCmds[installTab], 'Install command')}>Copy</button>
            </div>
            <pre className="rey-code-block">{installCmds[installTab]}</pre>
          </div>
        </section>

        <section className="rey-connect-section">
          <div className="rey-connect-sec-head">
            <h3>5. Quick Chat Commands</h3>
          </div>
          <div className="rey-connect-triggers">
            <button
              type="button"
              className="rey-connect-trigger-btn"
              onClick={() =>
                onCopy(
                  `Ambil aturan project "${projSlug}" dari CMS lewat MCP tool cms_project_get, lalu ikuti aturannya untuk diskusi kita.`,
                  'Pull rules command'
                )
              }
            >
              <strong>Tarik Aturan Project</strong>
              <span>Copy perintah cms_project_get(&quot;{projSlug}&quot;)</span>
            </button>
            <button
              type="button"
              className="rey-connect-trigger-btn"
              onClick={() =>
                onCopy(
                  `Spec ini sudah final. Simpan PRD, SPEC, FLOW, dan TASKS-nya ke Spec Studio di bawah project "${projSlug}" lewat MCP tool cms_spec_upsert.`,
                  'Save spec command'
                )
              }
            >
              <strong>Simpan Hasil Final ke CMS</strong>
              <span>Copy perintah cms_spec_upsert()</span>
            </button>
            <button
              type="button"
              className="rey-connect-trigger-btn"
              onClick={() =>
                onCopy(
                  `Triage laporan ini sebagai bug, spec_gap, atau change_request lalu catat ke Spec Studio lewat MCP tool cms_spec_log_change.`,
                  'Log bug/CR command'
                )
              }
            >
              <strong>Catat Bug / Revisi</strong>
              <span>Copy perintah cms_spec_log_change()</span>
            </button>
          </div>
        </section>
      </div>
    </SlideDrawer>
  );
};

const TaskDetailDrawer = ({ open, task, saving, onSave, onCopyPrompt, onClose }) => {
  const [form, setForm] = useState({ id: '', title: '', files: '', details: '', done: false });
  const [detailMode, setDetailMode] = useState('preview');

  useEffect(() => {
    if (!open || !task) return;
    const text = task.details || task.description || '';
    setForm({
      id: task.id || '',
      title: task.title || '',
      files: task.files || '',
      details: text,
      done: Boolean(task.done),
    });
    setDetailMode(text.trim() ? 'preview' : 'edit');
  }, [open, task]);

  const formId = 'rey-task-detail-form';

  return (
    <SlideDrawer
      open={open}
      disabled={saving}
      title={task ? `Task ${task.id}` : 'Task Detail'}
      subtitle="Lihat atau edit rincian teknis, file target, dan catatan implementasi task ini."
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="rey-pill-btn rey-pill-secondary"
            onClick={() => onCopyPrompt?.({ ...task, ...form })}
            disabled={saving || !task}
          >
            {Icons.copy}
            <span>Prompt Task</span>
          </button>
          <button type="button" className="rey-pill-btn rey-pill-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form={formId} className="rey-pill-btn rey-pill-primary" disabled={saving}>
            {saving ? 'Saving...' : 'Apply & Save'}
          </button>
        </>
      }
    >
      <form
        id={formId}
        className="rey-drawer-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave?.(form);
        }}
      >
        <div className="rey-field">
          <label className="rey-label">Judul Task *</label>
          <input
            type="text"
            required
            className="rey-input"
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
          />
        </div>

        <div className="rey-field">
          <label className="rey-label">Status</label>
          <label className="rey-check-row">
            <input
              type="checkbox"
              checked={Boolean(form.done)}
              onChange={(e) => setForm((p) => ({ ...p, done: e.target.checked }))}
            />
            <span>{form.done ? 'Selesai (Done)' : 'Belum selesai'}</span>
          </label>
        </div>

        <div className="rey-field">
          <label className="rey-label">File Target</label>
          <textarea
            rows={3}
            spellCheck={false}
            className="rey-textarea rey-mono-input"
            style={{ minHeight: '84px' }}
            value={form.files}
            onChange={(e) => setForm((p) => ({ ...p, files: e.target.value }))}
            placeholder="Pisahkan dengan koma atau baris baru..."
          />
        </div>

        <div className="rey-field">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
            <label className="rey-label" style={{ margin: 0 }}>Detail / Catatan Implementasi</label>
            <div className="rey-sub-switch">
              <button
                type="button"
                className={`rey-sub-switch-btn ${detailMode === 'preview' ? 'is-active' : ''}`}
                onClick={() => setDetailMode('preview')}
              >
                Preview
              </button>
              <button
                type="button"
                className={`rey-sub-switch-btn ${detailMode === 'edit' ? 'is-active' : ''}`}
                onClick={() => setDetailMode('edit')}
              >
                Raw
              </button>
            </div>
          </div>
          {detailMode === 'preview' ? (
            <div className="rey-md-preview-card" style={{ minHeight: '220px' }}>
              <MarkdownPreview content={form.details} emptyText="Belum ada detail. Klik Raw untuk menulis catatan." />
            </div>
          ) : (
            <textarea
              rows={10}
              spellCheck={false}
              className="rey-mono-textarea"
              value={form.details}
              onChange={(e) => setForm((p) => ({ ...p, details: e.target.value }))}
              placeholder="Tulis langkah teknis, edge cases, atau acceptance criteria khusus task ini..."
            />
          )}
        </div>
      </form>
    </SlideDrawer>
  );
};

const SpecStudioPage = () => {
  const { toasts, push, dismiss } = useToast();
  const [projects, setProjects] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const [projectFilter, setProjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [queryText, setQueryText] = useState('');

  const [projectDrawerOpen, setProjectDrawerOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [savingProject, setSavingProject] = useState(false);
  const [deleteProjectTarget, setDeleteProjectTarget] = useState(null);
  const [deletingProject, setDeletingProject] = useState(false);

  const [createSpecOpen, setCreateSpecOpen] = useState(false);
  const [creatingSpec, setCreatingSpec] = useState(false);
  const [editInfoOpen, setEditInfoOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [onlineMcpCount, setOnlineMcpCount] = useState(0);

  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeStep, setActiveStep] = useState('plan');
  const [planSubTab, setPlanSubTab] = useState('prd');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskFiles, setNewTaskFiles] = useState('');
  const [selectedTask, setSelectedTask] = useState(null);

  const [newChange, setNewChange] = useState({
    type: 'bug',
    title: '',
    trigger: '',
    doc_impact: '',
    code_impact: '',
    issue_key: '',
    issue_url: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [projRes, specRes, mcpRes] = await Promise.all([
        fetch('/api/v1/admin/spec-projects', { credentials: 'include' }),
        fetch('/api/v1/admin/specs', { credentials: 'include' }),
        fetch('/api/v1/admin/specs/mcp-info', { credentials: 'include' }).catch(() => null),
      ]);
      const projData = await projRes.json();
      const specData = await specRes.json();
      if (!projRes.ok) throw new Error(projData.error || 'Failed to load projects');
      if (!specRes.ok) throw new Error(specData.error || 'Failed to load specs');
      setProjects(Array.isArray(projData.items) ? projData.items : []);
      setItems(Array.isArray(specData.items) ? specData.items : []);
      if (mcpRes && mcpRes.ok) {
        const mcpData = await mcpRes.json().catch(() => null);
        if (mcpData) setOnlineMcpCount(Number(mcpData.online_count || 0));
      }
    } catch (err) {
      push(extractApiError(err, 'Failed to load Spec Studio data'), 'error');
    } finally {
      setLoading(false);
    }
  }, [push]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activeProject = useMemo(() => {
    if (projectFilter === 'all' || projectFilter === 'none') return null;
    return projects.find((p) => String(p.id) === String(projectFilter)) || null;
  }, [projects, projectFilter]);

  const draftProject = useMemo(() => {
    if (!draft?.project_id) return null;
    return projects.find((p) => Number(p.id) === Number(draft.project_id)) || null;
  }, [projects, draft]);

  const openWorkspace = (item) => {
    setSelectedId(item.id);
    setDraft({
      ...item,
      project_id: item.project_id ? String(item.project_id) : '',
      tasks_json: Array.isArray(item.tasks_json) ? item.tasks_json : [],
      changes_json: Array.isArray(item.changes_json) ? item.changes_json : [],
      tags: Array.isArray(item.tags) ? item.tags : [],
    });
    setDirty(false);
    const simple = toSimpleStatus(item.stage);
    if (simple === 'building') {
      setActiveStep('build');
    } else if (simple === 'done') {
      setActiveStep('ship');
    } else {
      setActiveStep('plan');
    }
    setPlanSubTab(item.mode === 'lite' ? 'spec' : 'prd');
  };

  const updateDraft = (patch) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
  };

  const handleSaveProject = async (payload) => {
    setSavingProject(true);
    try {
      const isEdit = Boolean(payload.id);
      const res = await fetch(
        isEdit ? `/api/v1/admin/spec-projects/${payload.id}` : '/api/v1/admin/spec-projects',
        {
          method: isEdit ? 'PATCH' : 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save project');
      const saved = data.item;
      await loadAll();
      setProjectDrawerOpen(false);
      setEditingProject(null);
      if (!isEdit) setProjectFilter(String(saved.id));
      push(isEdit ? 'Project rules updated.' : `Project "${saved.name}" created.`, 'success', 'Saved');
    } catch (err) {
      push(extractApiError(err, 'Failed to save project'), 'error');
    } finally {
      setSavingProject(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!deleteProjectTarget) return;
    setDeletingProject(true);
    try {
      const res = await fetch(`/api/v1/admin/spec-projects/${deleteProjectTarget.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete project');
      if (String(projectFilter) === String(deleteProjectTarget.id)) {
        setProjectFilter('all');
      }
      setDeleteProjectTarget(null);
      await loadAll();
      push('Project deleted. Existing features moved to Standalone.', 'success', 'Deleted');
    } catch (err) {
      push(extractApiError(err, 'Failed to delete project'), 'error');
    } finally {
      setDeletingProject(false);
    }
  };

  const handleCopyProjectRules = async (project) => {
    if (!project) return;
    const text = [
      `# Project Context: ${project.name} (${project.slug})`,
      `Target Repo: ${project.repo_name || '-'}`,
      `Stack: ${STACK_MAP[project.stack_preset]?.label || project.stack_preset}`,
      `MCP Hint: Gunakan cms_project_get("${project.slug}") untuk baca aturan terbaru, lalu cms_spec_upsert() untuk simpan spec final.`,
      '',
      project.rules_md || '',
      '',
      project.architecture_md || '',
    ].join('\n').trim();
    try {
      await navigator.clipboard.writeText(text);
      push(`Copied rules for "${project.name}".`, 'success', 'Copied');
    } catch {
      push('Clipboard blocked. Please copy manually.', 'error');
    }
  };

  const handleCopyText = async (text, label = 'text') => {
    try {
      await navigator.clipboard.writeText(text);
      push(`Copied ${label}.`, 'success', 'Copied');
    } catch {
      push('Clipboard blocked. Please copy manually.', 'error');
    }
  };

  const handleSave = async (overrideDraft = null, silent = false) => {
    const payload = overrideDraft || draft;
    if (!payload?.id) return false;
    setSaving(true);
    try {
      const res = await fetch(`/api/v1/admin/specs/${payload.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: payload.project_id ? Number(payload.project_id) : null,
          title: payload.title,
          repo_name: payload.repo_name,
          stack_preset: payload.stack_preset,
          mode: payload.mode,
          stage: payload.stage,
          summary: payload.summary,
          prd_md: payload.prd_md,
          spec_md: payload.spec_md,
          flow_md: payload.flow_md,
          tasks_json: payload.tasks_json,
          changes_json: payload.changes_json,
          tags: payload.tags,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save feature');
      const saved = data.item;
      setItems((prev) => prev.map((it) => (it.id === saved.id ? saved : it)));
      setDraft({
        ...saved,
        project_id: saved.project_id ? String(saved.project_id) : '',
      });
      setDirty(false);
      if (!silent) push('Saved.', 'success', 'Saved');
      return true;
    } catch (err) {
      push(extractApiError(err, 'Failed to save feature'), 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSpec = async (payload) => {
    setCreatingSpec(true);
    try {
      const res = await fetch('/api/v1/admin/specs', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, stage: 'spec' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create feature');
      const created = data.item;
      await loadAll();
      setCreateSpecOpen(false);
      openWorkspace(created);
      push(`Created "${created.title}".`, 'success', 'Created');
    } catch (err) {
      push(extractApiError(err, 'Failed to create feature'), 'error');
    } finally {
      setCreatingSpec(false);
    }
  };

  const handleDeleteSpec = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/admin/specs/${deleteTarget.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete feature');
      setItems((prev) => prev.filter((it) => it.id !== deleteTarget.id));
      if (selectedId === deleteTarget.id) {
        setSelectedId(null);
        setDraft(null);
        setDirty(false);
      }
      setDeleteTarget(null);
      await loadAll();
      push('Feature deleted.', 'success', 'Deleted');
    } catch (err) {
      push(extractApiError(err, 'Failed to delete feature'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyPrompt = async (kind, label, extra = {}) => {
    if (!draft) return;
    try {
      const text = buildPromptText(draft, kind, extra, draftProject);
      await navigator.clipboard.writeText(text);
      push(`Copied ${label} prompt.`, 'success', 'Copied');
    } catch {
      push('Clipboard blocked. Please copy manually.', 'error');
    }
  };

  const handleSimpleStatusChange = async (newSimple) => {
    if (!draft) return;
    const nextStage = fromSimpleStatus(newSimple);
    const next = { ...draft, stage: nextStage };
    setDraft(next);
    await handleSave(next);
  };

  const handleNextStep = async () => {
    const idx = STEPS.findIndex((s) => s.key === activeStep);
    if (idx < 0 || idx >= STEPS.length - 1) return;
    const nextStep = STEPS[idx + 1];
    let nextDraft = draft;
    if (activeStep === 'flow' && toSimpleStatus(draft.stage) === 'planning') {
      nextDraft = { ...draft, stage: 'in_progress' };
      setDraft(nextDraft);
      await handleSave(nextDraft, true);
      push('Moved to Building stage.', 'success');
    } else if (dirty) {
      await handleSave(nextDraft, true);
    }
    setActiveStep(nextStep.key);
  };

  const handlePrevStep = () => {
    const idx = STEPS.findIndex((s) => s.key === activeStep);
    if (idx > 0) setActiveStep(STEPS[idx - 1].key);
  };

  const handleApplyInfo = async (infoForm) => {
    if (!draft) return;
    const next = { ...draft, ...infoForm };
    setDraft(next);
    const ok = await handleSave(next);
    if (ok) setEditInfoOpen(false);
  };

  const handleAddTask = (e) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title || !draft) return;
    const nextTask = {
      id: nextTaskId(draft.tasks_json),
      title,
      files: newTaskFiles.trim(),
      details: '',
      done: false,
    };
    updateDraft({ tasks_json: [...(draft.tasks_json || []), nextTask] });
    setNewTaskTitle('');
    setNewTaskFiles('');
  };

  const handleSaveTaskDetail = async (updatedTask) => {
    if (!draft) return;
    const prevTask = (draft.tasks_json || []).find((item) => item.id === updatedTask.id);
    const nextTasks = (draft.tasks_json || []).map((item) =>
      item.id === updatedTask.id
        ? {
            ...item,
            title: updatedTask.title.trim() || item.title,
            files: updatedTask.files.trim(),
            details: updatedTask.details,
            done: Boolean(updatedTask.done),
          }
        : item
    );
    let nextChanges = draft.changes_json || [];
    if (prevTask?.change_id) {
      nextChanges = nextChanges.map((c) =>
        c.id === prevTask.change_id
          ? { ...c, status: updatedTask.done ? 'done' : (c.status === 'done' ? 'approved' : c.status) }
          : c
      );
    }
    const nextDraft = { ...draft, tasks_json: nextTasks, changes_json: nextChanges };
    setDraft(nextDraft);
    const ok = await handleSave(nextDraft);
    if (ok) setSelectedTask(null);
  };

  const handleToggleTask = (task) => {
    if (!draft) return;
    const nextDone = !task.done;
    const nextTasks = (draft.tasks_json || []).map((item) =>
      item.id === task.id ? { ...item, done: nextDone } : item
    );
    let nextChanges = draft.changes_json || [];
    if (task.change_id) {
      nextChanges = nextChanges.map((c) =>
        c.id === task.change_id
          ? { ...c, status: nextDone ? 'done' : (c.status === 'done' ? 'approved' : c.status) }
          : c
      );
    }
    updateDraft({ tasks_json: nextTasks, changes_json: nextChanges });
  };

  const handleConvertChangeToTask = async (change) => {
    if (!draft || !change) return;
    const existing = (draft.tasks_json || []).find((t) => t.change_id === change.id);
    if (existing) {
      setActiveStep('build');
      setSelectedTask(existing);
      return;
    }
    const detailLines = [
      `Ref Change: ${change.id} (${change.type})`,
      change.trigger && change.trigger !== '-' ? `Trigger: ${change.trigger}` : '',
      change.doc_impact && change.doc_impact !== '-' ? `Doc Impact: ${change.doc_impact}` : '',
      change.issue_key ? `External Issue: ${change.issue_key}` : '',
      change.issue_url ? `Issue URL: ${change.issue_url}` : '',
    ].filter(Boolean);
    const newTask = {
      id: nextTaskId(draft.tasks_json),
      title: `[${change.id}] ${change.title}`,
      files: change.code_impact && change.code_impact !== '-' ? change.code_impact : '',
      details: detailLines.join('\n'),
      change_id: change.id,
      done: change.status === 'done',
    };
    const nextChanges = (draft.changes_json || []).map((c) =>
      c.id === change.id && c.status === 'proposed' ? { ...c, status: 'approved' } : c
    );
    const nextDraft = {
      ...draft,
      tasks_json: [...(draft.tasks_json || []), newTask],
      changes_json: nextChanges,
    };
    setDraft(nextDraft);
    const ok = await handleSave(nextDraft, true);
    if (ok) {
      push(`${change.id} ditambahkan sebagai ${newTask.id} di tab Build.`, 'success', 'Linked');
    }
  };

  const handleAddChange = (e) => {
    e.preventDefault();
    const title = newChange.title.trim();
    if (!title || !draft) return;
    const entry = {
      id: nextChangeId(draft.changes_json),
      date: new Date().toISOString().slice(0, 10),
      type: newChange.type,
      title,
      trigger: newChange.trigger.trim() || '-',
      doc_impact: newChange.doc_impact.trim() || '-',
      code_impact: newChange.code_impact.trim() || '-',
      issue_key: newChange.issue_key.trim(),
      issue_url: newChange.issue_url.trim(),
      status: 'proposed',
    };
    updateDraft({ changes_json: [entry, ...(draft.changes_json || [])] });
    setNewChange({
      type: 'bug',
      title: '',
      trigger: '',
      doc_impact: '',
      code_impact: '',
      issue_key: '',
      issue_url: '',
    });
  };

  const projectScopedItems = useMemo(() => {
    return items.filter((item) => {
      if (projectFilter === 'all') return true;
      if (projectFilter === 'none') return !item.project_id;
      return String(item.project_id) === String(projectFilter);
    });
  }, [items, projectFilter]);

  const filteredItems = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return projectScopedItems.filter((item) => {
      if (statusFilter !== 'all' && toSimpleStatus(item.stage) !== statusFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.slug} ${item.project_name || ''} ${item.repo_name} ${item.stack_preset} ${item.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [projectScopedItems, statusFilter, queryText]);

  const statusCounts = useMemo(() => {
    const counts = { all: projectScopedItems.length, planning: 0, building: 0, done: 0 };
    for (const it of projectScopedItems) {
      counts[toSimpleStatus(it.stage)] += 1;
    }
    return counts;
  }, [projectScopedItems]);

  const unassignedCount = useMemo(() => items.filter((i) => !i.project_id).length, [items]);

  // -------------------------
  // Workspace Editor View (Unified 4-Step Linear Flow)
  // -------------------------
  if (draft) {
    const tasks = draft.tasks_json || [];
    const doneCount = tasks.filter((t) => t.done).length;
    const pct = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;
    const changes = draft.changes_json || [];
    const openChanges = changes.filter((c) => c.status !== 'done' && c.status !== 'rejected').length;
    const simpleStatus = toSimpleStatus(draft.stage);
    const stackInfo = STACK_MAP[draft.stack_preset] || STACK_MAP.general;
    const currentStepIdx = STEPS.findIndex((s) => s.key === activeStep);
    const nextStepObj = currentStepIdx < STEPS.length - 1 ? STEPS[currentStepIdx + 1] : null;

    return (
      <div className="rey-dash">
        <div className="rey-dash-inner">
          <div className="rey-studio-editor-head">
            <div className="rey-studio-editor-title">
              <button
                type="button"
                className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                onClick={() => {
                  setSelectedId(null);
                  setDraft(null);
                  setDirty(false);
                }}
              >
                {Icons.arrowLeft}
                <span>Back</span>
              </button>
              <div>
                <div className="rey-studio-title-line">
                  <h1>{draft.title}</h1>
                  {dirty && <span className="rey-spec-dirty">Unsaved</span>}
                </div>
                <div className="rey-studio-meta-line">
                  <span>{draftProject ? draftProject.name : 'Standalone'}</span>
                  <span>/</span>
                  <span>{stackInfo.short}</span>
                  <span>/</span>
                  <select
                    className={`rey-studio-status-select is-${simpleStatus}`}
                    value={simpleStatus}
                    disabled={saving}
                    onChange={(e) => handleSimpleStatusChange(e.target.value)}
                    aria-label="Feature status"
                  >
                    {SIMPLE_STATUSES.map((s) => (
                      <option key={s.key} value={s.key}>{s.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="rey-studio-link-btn"
                    onClick={() => setEditInfoOpen(true)}
                  >
                    Edit info
                  </button>
                  {draftProject && (
                    <button
                      type="button"
                      className="rey-studio-link-btn"
                      onClick={() => {
                        setEditingProject(draftProject);
                        setProjectDrawerOpen(true);
                      }}
                    >
                      Project rules
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="rey-spec-topbar-actions">
              <a
                href={`/api/v1/admin/specs/${draft.id}/export.zip`}
                className="rey-pill-btn rey-pill-secondary"
                style={{ textDecoration: 'none' }}
              >
                {Icons.download}
                <span>.zip</span>
              </a>
              <button
                type="button"
                className="rey-pill-btn rey-pill-primary"
                disabled={saving}
                onClick={() => handleSave()}
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                className="rey-icon-btn rey-icon-btn-danger"
                title="Delete feature"
                onClick={() => setDeleteTarget(draft)}
              >
                {Icons.trash}
              </button>
            </div>
          </div>

          <div className="rey-step-rail" role="tablist" aria-label="Workflow steps">
            {STEPS.map((step, idx) => {
              const isCurrent = step.key === activeStep;
              const isPassed = idx < currentStepIdx;
              return (
                <button
                  key={step.key}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  className={`rey-step-rail-item ${isCurrent ? 'is-active' : ''} ${isPassed ? 'is-passed' : ''}`}
                  onClick={() => setActiveStep(step.key)}
                >
                  <span className="rey-step-rail-num">{step.num}</span>
                  <span className="rey-step-rail-text">
                    <strong>{step.label.replace(/^\d+\.\s*/, '')}</strong>
                    <small>
                      {step.key === 'build'
                        ? `${doneCount}/${tasks.length} tasks`
                        : step.key === 'ship' && openChanges > 0
                        ? `${openChanges} open`
                        : step.desc}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="rey-spec-panel">
            {activeStep === 'plan' && (
              <div>
                <div className="rey-spec-panel-head" style={{ marginBottom: '12px' }}>
                  <div className="rey-sub-switch" role="tablist">
                    <button
                      type="button"
                      className={`rey-sub-switch-btn ${planSubTab === 'prd' ? 'is-active' : ''}`}
                      onClick={() => setPlanSubTab('prd')}
                    >
                      PRD.md
                    </button>
                    <button
                      type="button"
                      className={`rey-sub-switch-btn ${planSubTab === 'spec' ? 'is-active' : ''}`}
                      onClick={() => setPlanSubTab('spec')}
                    >
                      SPEC.md
                    </button>
                  </div>
                </div>

                {planSubTab === 'prd' ? (
                  <SpecMarkdownView
                    title={`${draft.title} / PRD.md`}
                    value={draft.prd_md || ''}
                    onChange={(val) => updateDraft({ prd_md: val })}
                    placeholder="Masalah, tujuan, non-goals, user stories, dan open questions..."
                    onSave={() => handleSave()}
                    saving={saving}
                    dirty={dirty}
                    extraActions={
                      <button
                        type="button"
                        className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                        onClick={() => handleCopyPrompt('plan', 'Plan')}
                      >
                        {Icons.copy}
                        <span>Copy Plan Prompt</span>
                      </button>
                    }
                  />
                ) : (
                  <SpecMarkdownView
                    title={`${draft.title} / SPEC.md`}
                    value={draft.spec_md || ''}
                    onChange={(val) => updateDraft({ spec_md: val })}
                    placeholder="Kontrak API, database, validasi, edge cases, dan acceptance criteria..."
                    onSave={() => handleSave()}
                    saving={saving}
                    dirty={dirty}
                    extraActions={
                      <button
                        type="button"
                        className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                        onClick={() => handleCopyPrompt('review', 'Spec Review')}
                      >
                        {Icons.copy}
                        <span>Copy Review Prompt</span>
                      </button>
                    }
                  />
                )}
              </div>
            )}

            {activeStep === 'flow' && (
              <div>
                <div className="rey-spec-panel-head" style={{ marginBottom: '12px' }}>
                  <div>
                    <h3>Flow Diagram &amp; Failure Path</h3>
                    <p>Diagram Mermaid beserta kondisi gagal / fallback.</p>
                  </div>
                </div>
                <SpecMarkdownView
                  title={`${draft.title} / FLOW.md`}
                  value={draft.flow_md || ''}
                  onChange={(val) => updateDraft({ flow_md: val })}
                  placeholder="Tulis diagram Mermaid dan matriks failure path..."
                  onSave={() => handleSave()}
                  saving={saving}
                  dirty={dirty}
                  extraActions={
                    <button
                      type="button"
                      className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                      onClick={() => handleCopyPrompt('flow', 'Flow Diagram')}
                    >
                      {Icons.copy}
                      <span>Copy Flow Prompt</span>
                    </button>
                  }
                />
              </div>
            )}

            {activeStep === 'build' && (
              <div>
                <div className="rey-spec-panel-head">
                  <div>
                    <h3>Tasks ({doneCount}/{tasks.length})</h3>
                    <p>Centang per task selesai atau copy prompt khusus 1 task agar AI fokus.</p>
                  </div>
                  <div className="rey-spec-progress-inline">
                    <div className="rey-spec-bar"><span style={{ width: `${pct}%` }} /></div>
                    <span>{pct}%</span>
                  </div>
                </div>

                <form className="rey-spec-add-row" onSubmit={handleAddTask}>
                  <input
                    type="text"
                    className="rey-input"
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    placeholder="Tambah task (e.g. Buat migration & validasi request)"
                  />
                  <input
                    type="text"
                    className="rey-input rey-mono-input"
                    value={newTaskFiles}
                    onChange={(e) => setNewTaskFiles(e.target.value)}
                    placeholder="File target (opsional)"
                  />
                  <button type="submit" className="rey-pill-btn rey-pill-primary">Add Task</button>
                </form>

                <div className="rey-spec-list">
                  {tasks.length === 0 && (
                    <div className="rey-spec-empty">Belum ada task. Tambahkan langkah implementasi di atas.</div>
                  )}
                  {tasks.map((t) => (
                    <div key={t.id} className={`rey-spec-task-row ${t.done ? 'is-done' : ''}`}>
                      <label className="rey-spec-task-check">
                        <input
                          type="checkbox"
                          checked={Boolean(t.done)}
                          onChange={() => handleToggleTask(t)}
                        />
                        <span className="rey-spec-task-id">{t.id}</span>
                      </label>
                      <div
                        className="rey-spec-task-body rey-spec-task-clickable"
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedTask(t)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedTask(t);
                          }
                        }}
                      >
                        <div className="rey-spec-task-title-row">
                          <strong>{t.title}</strong>
                          {t.change_id && (
                            <span className="rey-spec-task-id">{t.change_id}</span>
                          )}
                          {(t.details || t.description) && (
                            <span className="rey-spec-detail-dot">Detail</span>
                          )}
                        </div>
                        {t.files && <code>{t.files}</code>}
                        {(t.details || t.description) && (
                          <p className="rey-spec-task-preview">
                            {String(t.details || t.description).trim()}
                          </p>
                        )}
                      </div>
                      <div className="rey-spec-task-actions">
                        <button
                          type="button"
                          className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                          onClick={() => setSelectedTask(t)}
                        >
                          <span>Detail</span>
                        </button>
                        <button
                          type="button"
                          className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                          onClick={() => handleCopyPrompt('execute_task', `Execute ${t.id}`, { task: t })}
                        >
                          {Icons.copy}
                          <span>Prompt Task</span>
                        </button>
                        <button
                          type="button"
                          className="rey-icon-btn rey-icon-btn-danger"
                          title="Remove task"
                          onClick={() =>
                            updateDraft({ tasks_json: tasks.filter((item) => item.id !== t.id) })
                          }
                        >
                          {Icons.trash}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeStep === 'ship' && (
              <div>
                <div className="rey-spec-panel-head">
                  <div>
                    <h3>Bugs, Changes &amp; Audit ({changes.length})</h3>
                    <p>Catat bug atau revisi di sini, lalu copy Final Audit Prompt sebelum rilis.</p>
                  </div>
                  <button
                    type="button"
                    className="rey-pill-btn rey-pill-secondary"
                    onClick={() => handleCopyPrompt('audit', 'Final Audit')}
                  >
                    {Icons.copy}
                    <span>Copy Audit Prompt</span>
                  </button>
                </div>

                <form className="rey-spec-change-form-v2" onSubmit={handleAddChange}>
                  <select
                    className="rey-input"
                    value={newChange.type}
                    onChange={(e) => setNewChange((p) => ({ ...p, type: e.target.value }))}
                  >
                    <option value="bug">bug</option>
                    <option value="spec_gap">spec_gap</option>
                    <option value="change_request">change_request</option>
                  </select>
                  <input
                    type="text"
                    className="rey-input"
                    value={newChange.title}
                    onChange={(e) => setNewChange((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Judul singkat"
                  />
                  <input
                    type="text"
                    className="rey-input"
                    value={newChange.trigger}
                    onChange={(e) => setNewChange((p) => ({ ...p, trigger: e.target.value }))}
                    placeholder="Trigger / gejala"
                  />
                  <input
                    type="text"
                    className="rey-input"
                    value={newChange.doc_impact}
                    onChange={(e) => setNewChange((p) => ({ ...p, doc_impact: e.target.value }))}
                    placeholder="Dampak dokumen"
                  />
                  <input
                    type="text"
                    className="rey-input"
                    value={newChange.code_impact}
                    onChange={(e) => setNewChange((p) => ({ ...p, code_impact: e.target.value }))}
                    placeholder="Dampak kode / file"
                  />
                  <input
                    type="text"
                    className="rey-input rey-mono-input"
                    value={newChange.issue_key}
                    onChange={(e) => setNewChange((p) => ({ ...p, issue_key: e.target.value }))}
                    placeholder="Issue key (opsional: TM-12)"
                  />
                  <input
                    type="url"
                    className="rey-input"
                    value={newChange.issue_url}
                    onChange={(e) => setNewChange((p) => ({ ...p, issue_url: e.target.value }))}
                    placeholder="URL Jira / GitHub (opsional)"
                  />
                  <button type="submit" className="rey-pill-btn rey-pill-primary">Log</button>
                </form>

                <div className="rey-spec-list">
                  {changes.length === 0 && (
                    <div className="rey-spec-empty">Belum ada bug atau change request. Siap di-audit &amp; ditandai Done.</div>
                  )}
                  {changes.map((c) => {
                    const linkedTask = tasks.find((t) => t.change_id === c.id);
                    return (
                    <div key={c.id} className="rey-spec-change-card">
                      <div className="rey-spec-change-head">
                        <div className="rey-spec-change-title">
                          <span className="rey-spec-task-id">{c.id}</span>
                          <span className={`rey-spec-type-tag is-${c.type}`}>{c.type}</span>
                          <strong>{c.title}</strong>
                          {(c.issue_key || c.issue_url) && (
                            c.issue_url ? (
                              <a
                                href={c.issue_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rey-spec-issue-link"
                              >
                                {c.issue_key || 'Issue'}
                              </a>
                            ) : (
                              <span className="rey-spec-issue-link">{c.issue_key}</span>
                            )
                          )}
                        </div>
                        <div className="rey-spec-task-actions">
                          <select
                            className="rey-input rey-input-sm"
                            value={c.status || 'proposed'}
                            onChange={(e) =>
                              updateDraft({
                                changes_json: changes.map((item) =>
                                  item.id === c.id ? { ...item, status: e.target.value } : item
                                ),
                              })
                            }
                          >
                            <option value="proposed">proposed</option>
                            <option value="approved">approved</option>
                            <option value="done">done</option>
                            <option value="rejected">rejected</option>
                          </select>
                          <button
                            type="button"
                            className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                            onClick={() => handleConvertChangeToTask(c)}
                          >
                            <span>{linkedTask ? `-> ${linkedTask.id}` : 'Jadikan Task'}</span>
                          </button>
                          <button
                            type="button"
                            className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                            onClick={() => handleCopyPrompt('triage', `Triage ${c.id}`, { change: c })}
                          >
                            {Icons.copy}
                            <span>Triage</span>
                          </button>
                          <button
                            type="button"
                            className="rey-icon-btn rey-icon-btn-danger"
                            title="Delete entry"
                            onClick={() =>
                              updateDraft({ changes_json: changes.filter((item) => item.id !== c.id) })
                            }
                          >
                            {Icons.trash}
                          </button>
                        </div>
                      </div>
                      <div className="rey-spec-change-meta">
                        <span><strong>Date:</strong> {c.date || '-'}</span>
                        <span><strong>Trigger:</strong> {c.trigger || '-'}</span>
                        <span><strong>Doc:</strong> {c.doc_impact || '-'}</span>
                        <span><strong>Code:</strong> {c.code_impact || '-'}</span>
                      </div>
                    </div>
                  );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="rey-step-footer">
            <div>
              {currentStepIdx > 0 && (
                <button
                  type="button"
                  className="rey-pill-btn rey-pill-secondary"
                  onClick={handlePrevStep}
                >
                  {Icons.arrowLeft}
                  <span>Step Sebelumnya</span>
                </button>
              )}
            </div>
            <div>
              {nextStepObj ? (
                <button
                  type="button"
                  className="rey-pill-btn rey-pill-primary"
                  disabled={saving}
                  onClick={handleNextStep}
                >
                  <span>{dirty ? `Save & Lanjut ke ${nextStepObj.label}` : `Lanjut ke ${nextStepObj.label}`}</span>
                </button>
              ) : simpleStatus === 'done' ? (
                <span className="rey-spec-stage-pill is-done" style={{ padding: '8px 14px', fontSize: '13px' }}>
                  Completed
                </span>
              ) : (
                <button
                  type="button"
                  className="rey-pill-btn rey-pill-primary"
                  disabled={saving}
                  onClick={() => handleSimpleStatusChange('done')}
                >
                  <span>Mark as Done</span>
                </button>
              )}
            </div>
          </div>

          <EditSpecInfoDrawer
            open={editInfoOpen}
            draft={draft}
            projects={projects}
            saving={saving}
            onApply={handleApplyInfo}
            onClose={() => !saving && setEditInfoOpen(false)}
          />
          <TaskDetailDrawer
            open={Boolean(selectedTask)}
            task={selectedTask}
            saving={saving}
            onSave={handleSaveTaskDetail}
            onCopyPrompt={(t) => handleCopyPrompt('execute_task', `Execute ${t.id}`, { task: t })}
            onClose={() => !saving && setSelectedTask(null)}
          />
          <ProjectDrawer
            open={projectDrawerOpen}
            initial={editingProject}
            saving={savingProject}
            onSave={handleSaveProject}
            onClose={() => {
              if (!savingProject) {
                setProjectDrawerOpen(false);
                setEditingProject(null);
              }
            }}
          />
          <ConnectMcpDrawer
          open={connectOpen}
          activeProject={activeProject}
          onClose={() => setConnectOpen(false)}
          onCopy={handleCopyText}
          onNotify={push}
        />
        <ConfirmModal
            open={Boolean(deleteTarget)}
            title="Delete Feature"
            message={`Hapus permanen "${deleteTarget?.title || ''}" beserta seluruh dokumen dan task-nya?`}
            confirmLabel="Delete"
            loading={deleting}
            onConfirm={handleDeleteSpec}
            onCancel={() => !deleting && setDeleteTarget(null)}
          />
          <ToastStack toasts={toasts} dismiss={dismiss} />
        </div>
      </div>
    );
  }

  // -------------------------
  // Directory View (Clean 2-Column: Projects Left -> Features Right)
  // -------------------------
  return (
    <div className="rey-dash">
      <div className="rey-dash-inner">
        <header className="rey-dash-header">
          <div>
            <p className="rey-eyebrow">
              <span className="rey-eyebrow-num">WORKFLOW</span> / spec_studio
            </p>
            <h1 className="rey-title">
              Spec Studio. <span className="rey-title-muted">Plan to ship.</span>
            </h1>
            <p className="rey-subtitle">
              Pilih project di kiri, lalu kelola fitur mengikuti alur 4 langkah: Plan, Flow, Build, Bugs &amp; Ship.
            </p>
          </div>
          <div className="rey-header-actions">
            <button
              type="button"
              className="rey-pill-btn rey-pill-secondary"
              onClick={() => setConnectOpen(true)}
            >
              {onlineMcpCount > 0 ? <span className="rey-conn-dot is-online" /> : Icons.terminal}
              <span>{onlineMcpCount > 0 ? `Connect MCP (${onlineMcpCount} online)` : 'Connect MCP & Skill'}</span>
            </button>
          </div>
        </header>

        <div className="rey-panel rey-studio-split">
          <aside className="rey-studio-sidebar" aria-label="Master projects">
            <div className="rey-studio-side-head">
              <span>Projects</span>
              <button
                type="button"
                className="rey-studio-add-btn"
                title="Add project"
                onClick={() => {
                  setEditingProject(null);
                  setProjectDrawerOpen(true);
                }}
              >
                {Icons.plus}
              </button>
            </div>

            <button
              type="button"
              className={`rey-studio-proj-item ${projectFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => setProjectFilter('all')}
            >
              <span className="rey-studio-proj-name">All Projects</span>
              <span className="rey-studio-proj-count">{items.length}</span>
            </button>

            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`rey-studio-proj-item ${String(projectFilter) === String(p.id) ? 'is-active' : ''}`}
                onClick={() => setProjectFilter(String(p.id))}
              >
                <div className="rey-studio-proj-info">
                  <span className="rey-studio-proj-name">{p.name}</span>
                  <small>{STACK_MAP[p.stack_preset]?.short || p.stack_preset}</small>
                </div>
                <span className="rey-studio-proj-count">{p.spec_count || 0}</span>
              </button>
            ))}

            {unassignedCount > 0 && (
              <button
                type="button"
                className={`rey-studio-proj-item ${projectFilter === 'none' ? 'is-active' : ''}`}
                onClick={() => setProjectFilter('none')}
              >
                <span className="rey-studio-proj-name">Standalone</span>
                <span className="rey-studio-proj-count">{unassignedCount}</span>
              </button>
            )}

            {projects.length === 0 && (
              <div className="rey-studio-side-empty">
                Belum ada project. Klik tombol <strong>+</strong> di atas untuk menambah Master Project.
              </div>
            )}
          </aside>

          <section className="rey-studio-main">
            <div className="rey-studio-main-head">
              <div>
                <h2>
                  {activeProject
                    ? activeProject.name
                    : projectFilter === 'none'
                    ? 'Standalone Features'
                    : 'All Features'}
                </h2>
                <p>
                  {activeProject
                    ? `${activeProject.repo_name || activeProject.slug} / ${STACK_MAP[activeProject.stack_preset]?.label || activeProject.stack_preset}`
                    : 'Klik fitur untuk membuka lembar kerja 4 langkah.'}
                </p>
              </div>
              <div className="rey-studio-main-actions">
                {activeProject && (
                  <>
                    <button
                      type="button"
                      className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                      onClick={() => handleCopyProjectRules(activeProject)}
                    >
                      {Icons.copy}
                      <span>Copy Rules</span>
                    </button>
                    <button
                      type="button"
                      className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                      onClick={() => {
                        setEditingProject(activeProject);
                        setProjectDrawerOpen(true);
                      }}
                    >
                      <span>Edit Rules</span>
                    </button>
                    <button
                      type="button"
                      className="rey-icon-btn rey-icon-btn-danger"
                      title="Delete project"
                      onClick={() => setDeleteProjectTarget(activeProject)}
                    >
                      {Icons.trash}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="rey-pill-btn rey-pill-primary rey-btn-sm"
                  onClick={() => setCreateSpecOpen(true)}
                >
                  {Icons.plus}
                  <span>New Feature</span>
                </button>
              </div>
            </div>

            <div className="rey-studio-toolbar">
              <div className="rey-spec-filters">
                <button
                  type="button"
                  className={`rey-spec-filter-btn ${statusFilter === 'all' ? 'is-active' : ''}`}
                  onClick={() => setStatusFilter('all')}
                >
                  All ({statusCounts.all})
                </button>
                {SIMPLE_STATUSES.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    className={`rey-spec-filter-btn ${statusFilter === s.key ? 'is-active' : ''}`}
                    onClick={() => setStatusFilter(s.key)}
                  >
                    {s.label} ({statusCounts[s.key]})
                  </button>
                ))}
              </div>
              <input
                type="search"
                className="rey-input rey-spec-search"
                placeholder="Search feature..."
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
              />
            </div>

            {loading ? (
              <div className="rey-spec-empty">Loading features...</div>
            ) : filteredItems.length === 0 ? (
              <div className="rey-spec-empty">
                Belum ada fitur di sini. Klik <strong>New Feature</strong> untuk mulai dari Step 1 (Plan).
              </div>
            ) : (
              <div className="rey-studio-feature-list">
                {filteredItems.map((item) => {
                  const tasks = Array.isArray(item.tasks_json) ? item.tasks_json : [];
                  const done = tasks.filter((t) => t.done).length;
                  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
                  const changes = Array.isArray(item.changes_json) ? item.changes_json : [];
                  const openCr = changes.filter((c) => c.status !== 'done' && c.status !== 'rejected').length;
                  const simple = toSimpleStatus(item.stage);
                  const stack = STACK_MAP[item.stack_preset] || STACK_MAP.general;

                  return (
                    <div
                      key={item.id}
                      className="rey-studio-feature-row"
                      onClick={() => openWorkspace(item)}
                    >
                      <div className="rey-studio-feature-info">
                        <div className="rey-studio-feature-title">
                          <strong>{item.title}</strong>
                          <span className={`rey-spec-stage-pill is-${simple}`}>
                            {SIMPLE_STATUS_MAP[simple].label}
                          </span>
                          {openCr > 0 && <span className="rey-spec-open-cr">{openCr} open CR</span>}
                        </div>
                        <div className="rey-studio-feature-sub">
                          {projectFilter === 'all' && item.project_name && (
                            <span className="rey-spec-proj-tag">{item.project_name}</span>
                          )}
                          <span>{stack.short}</span>
                          <code>{item.slug}</code>
                          <span>{formatRelativeDate(item.updated_at)}</span>
                        </div>
                      </div>
                      <div className="rey-spec-progress-inline">
                        <div className="rey-spec-bar"><span style={{ width: `${pct}%` }} /></div>
                        <span>{done}/{tasks.length}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <ProjectDrawer
          open={projectDrawerOpen}
          initial={editingProject}
          saving={savingProject}
          onSave={handleSaveProject}
          onClose={() => {
            if (!savingProject) {
              setProjectDrawerOpen(false);
              setEditingProject(null);
            }
          }}
        />
        <SpecDrawer
          open={createSpecOpen}
          projects={projects}
          defaultProjectId={activeProject ? activeProject.id : ''}
          saving={creatingSpec}
          onCreate={handleCreateSpec}
          onClose={() => !creatingSpec && setCreateSpecOpen(false)}
        />
        <ConnectMcpDrawer
          open={connectOpen}
          activeProject={activeProject}
          onClose={() => setConnectOpen(false)}
          onCopy={handleCopyText}
          onNotify={push}
        />
        <ConfirmModal
          open={Boolean(deleteProjectTarget)}
          title="Delete Project"
          message={`Hapus project "${deleteProjectTarget?.name || ''}"? Semua fitur di dalamnya tetap aman sebagai Standalone.`}
          confirmLabel="Delete Project"
          loading={deletingProject}
          onConfirm={handleDeleteProject}
          onCancel={() => !deletingProject && setDeleteProjectTarget(null)}
        />
        <ToastStack toasts={toasts} dismiss={dismiss} />
      </div>
    </div>
  );
};

export default SpecStudioPage;
