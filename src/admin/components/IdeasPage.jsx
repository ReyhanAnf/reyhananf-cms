import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ConfirmModal,
  Icons,
  ToastStack,
  extractApiError,
  formatRelativeDate,
  useToast,
} from './ui';

const STAGES = [
  { key: 'idea', label: 'Idea', next: 'scripting', nextLabel: 'Scripting' },
  { key: 'scripting', label: 'Scripting', next: 'ready', nextLabel: 'Ready' },
  { key: 'ready', label: 'Ready', next: 'published', nextLabel: 'Published' },
  { key: 'published', label: 'Published', next: null, nextLabel: null },
];

const EMPTY_IDEA = {
  title: '',
  kind: 'video',
  stage: 'idea',
  priority: 'medium',
  hook: '',
  reference_url: '',
  notes: '',
  tags: '',
};

const IdeaModal = ({ open, initial, saving, onSave, onClose }) => {
  const [form, setForm] = useState(EMPTY_IDEA);

  useEffect(() => {
    if (!open) return;
    if (initial) {
      setForm({
        id: initial.id,
        title: initial.title || '',
        kind: initial.kind || 'video',
        stage: initial.stage || 'idea',
        priority: initial.priority || 'medium',
        hook: initial.hook || '',
        reference_url: initial.reference_url || '',
        notes: initial.notes || '',
        tags: Array.isArray(initial.tags) ? initial.tags.join(', ') : '',
      });
    } else {
      setForm(EMPTY_IDEA);
    }
  }, [open, initial]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  return (
    <div className="rey-modal-backdrop" onClick={() => !saving && onClose?.()}>
      <div
        className="rey-modal-card rey-modal-wide"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rey-modal-head">
          <div>
            <h2 className="rey-modal-title" style={{ margin: 0 }}>
              {form.id ? 'Edit Idea' : 'Capture New Idea'}
            </h2>
            <p className="rey-modal-desc" style={{ marginTop: '4px' }}>
              Save quick ideas for AI educational videos, technical articles, side projects, or skills.
            </p>
          </div>
          <button type="button" className="rey-icon-btn" onClick={onClose} disabled={saving}>
            {Icons.x}
          </button>
        </div>

        <form
          style={{ marginTop: '18px', display: 'flex', flexDirection: 'column', gap: '14px' }}
          onSubmit={(e) => {
            e.preventDefault();
            onSave({
              ...form,
              tags: form.tags
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
            });
          }}
        >
          <div className="rey-field">
            <label className="rey-label">Title *</label>
            <input
              type="text"
              required
              className="rey-input"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g. Kenapa telinga pengap saat pesawat naik?"
            />
          </div>

          <div className="rey-field-row" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            <div className="rey-field">
              <label className="rey-label">Type</label>
              <select className="rey-input" value={form.kind} onChange={(e) => setForm((p) => ({ ...p, kind: e.target.value }))}>
                <option value="video">AI Video</option>
                <option value="article">Article</option>
                <option value="project">Project</option>
                <option value="skill">Skill</option>
              </select>
            </div>
            <div className="rey-field">
              <label className="rey-label">Stage</label>
              <select className="rey-input" value={form.stage} onChange={(e) => setForm((p) => ({ ...p, stage: e.target.value }))}>
                {STAGES.map((s) => (
                  <option key={s.key} value={s.key}>{s.label}</option>
                ))}
              </select>
            </div>
            <div className="rey-field">
              <label className="rey-label">Priority</label>
              <select className="rey-input" value={form.priority} onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>

          <div className="rey-field">
            <label className="rey-label">Hook / Angle</label>
            <input
              type="text"
              className="rey-input"
              value={form.hook}
              onChange={(e) => setForm((p) => ({ ...p, hook: e.target.value }))}
              placeholder="Opening line or main angle to grab attention..."
            />
          </div>

          <div className="rey-field-row">
            <div className="rey-field">
              <label className="rey-label">Reference URL (optional)</label>
              <input
                type="url"
                className="rey-input"
                value={form.reference_url}
                onChange={(e) => setForm((p) => ({ ...p, reference_url: e.target.value }))}
                placeholder="https://..."
              />
            </div>
            <div className="rey-field">
              <label className="rey-label">Tags (comma separated)</label>
              <input
                type="text"
                className="rey-input"
                value={form.tags}
                onChange={(e) => setForm((p) => ({ ...p, tags: e.target.value }))}
                placeholder="sains, go, laravel, explainer"
              />
            </div>
          </div>

          <div className="rey-field">
            <label className="rey-label">Notes / Outline</label>
            <textarea
              rows={4}
              className="rey-textarea"
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Key points, visual ideas, sources, or CTA..."
            />
          </div>

          <div className="rey-modal-actions">
            <button type="button" className="rey-pill-btn rey-pill-secondary" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="rey-pill-btn rey-pill-primary" disabled={saving}>
              {saving ? 'Saving...' : form.id ? 'Save Idea' : 'Add Idea'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const IdeasPage = () => {
  const { toasts, push, dismiss } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [queryText, setQueryText] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadIdeas = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/admin/ideas', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load ideas');
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      push(extractApiError(err, 'Failed to load ideas'), 'error');
    } finally {
      setLoading(false);
    }
  }, [push]);

  useEffect(() => {
    loadIdeas();
  }, [loadIdeas]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return items.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.hook} ${item.notes} ${(item.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, kindFilter, queryText]);

  const handleSave = async (payload) => {
    setSaving(true);
    try {
      const isEdit = Boolean(payload.id);
      const res = await fetch(isEdit ? `/api/v1/admin/ideas/${payload.id}` : '/api/v1/admin/ideas', {
        method: isEdit ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save idea');
      await loadIdeas();
      setModalOpen(false);
      setEditTarget(null);
      push(isEdit ? 'Idea updated.' : 'Idea captured.', 'success', 'Saved');
    } catch (err) {
      push(extractApiError(err, 'Failed to save idea'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveStage = async (item, nextStage) => {
    try {
      const res = await fetch(`/api/v1/admin/ideas/${item.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: nextStage }),
      });
      if (!res.ok) throw new Error('Failed to move stage');
      setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, stage: nextStage } : it)));
      push(`Moved "${item.title}" to ${nextStage}.`, 'success');
    } catch (err) {
      push(extractApiError(err, 'Failed to move idea'), 'error');
    }
  };

  const handleCopyBrief = async (item) => {
    const text = [
      `# ${item.title}`,
      `- Type: ${item.kind}`,
      `- Priority: ${item.priority}`,
      item.hook ? `- Hook / Angle: ${item.hook}` : null,
      item.reference_url ? `- Reference: ${item.reference_url}` : null,
      item.tags?.length ? `- Tags: ${item.tags.join(', ')}` : null,
      '',
      item.notes || '',
    ]
      .filter((l) => l !== null)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      push('Idea brief copied. Ready to paste into AI.', 'success', 'Copied');
    } catch {
      push('Clipboard blocked.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/admin/ideas/${deleteTarget.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to delete idea');
      setItems((prev) => prev.filter((it) => it.id !== deleteTarget.id));
      push(`Deleted "${deleteTarget.title}".`, 'success', 'Removed');
      setDeleteTarget(null);
    } catch (err) {
      push(extractApiError(err, 'Failed to delete idea'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="rey-dash">
      <div className="rey-dash-inner">
        <header className="rey-dash-header">
          <div>
            <p className="rey-eyebrow">
              <span className="rey-eyebrow-num">PLANNER</span> / idea_vault
            </p>
            <h1 className="rey-title">
              Idea Vault. <span className="rey-title-muted">Capture to publish.</span>
            </h1>
            <p className="rey-subtitle">
              Track AI video topics, articles, side projects, and skill ideas cleanly without bloating the CMS with video rendering.
            </p>
          </div>
          <div className="rey-header-actions">
            <button
              type="button"
              className="rey-pill-btn rey-pill-primary"
              onClick={() => {
                setEditTarget(null);
                setModalOpen(true);
              }}
            >
              {Icons.plus}
              <span>New Idea</span>
            </button>
          </div>
        </header>

        <div className="rey-panel" style={{ marginTop: '24px' }}>
          <div className="rey-table-toolbar">
            <div className="rey-search-wrap">
              <span className="rey-search-icon">{Icons.search}</span>
              <input
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search title, hook, notes, or tag..."
                className="rey-search-input"
              />
            </div>

            <div className="rey-filter-tabs" role="tablist">
              {[
                { value: 'all', label: 'All' },
                { value: 'video', label: 'Video' },
                { value: 'article', label: 'Article' },
                { value: 'project', label: 'Project' },
                { value: 'skill', label: 'Skill' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={kindFilter === opt.value}
                  className={`rey-filter-tab ${kindFilter === opt.value ? 'is-active' : ''}`}
                  onClick={() => setKindFilter(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="rey-table-empty"><p>Loading ideas...</p></div>
          ) : (
            <div className="rey-kanban">
              {STAGES.map((stage) => {
                const colItems = filtered.filter((it) => it.stage === stage.key);
                return (
                  <section key={stage.key} className="rey-kanban-col">
                    <div className="rey-kanban-head">
                      <strong>{stage.label}</strong>
                      <span className="rey-mono-pill">{colItems.length}</span>
                    </div>

                    {colItems.length === 0 ? (
                      <div className="rey-kanban-empty">No items</div>
                    ) : (
                      <div className="rey-kanban-cards">
                        {colItems.map((item) => (
                          <article key={item.id} className="rey-idea-card">
                            <div className="rey-grid-head">
                              <span className="rey-mini-chip" style={{ textTransform: 'capitalize' }}>
                                {item.kind}
                              </span>
                              <span className={`rey-priority is-${item.priority}`}>{item.priority}</span>
                            </div>

                            <strong className="rey-idea-title">{item.title}</strong>
                            {item.hook && <p className="rey-grid-sub">{item.hook}</p>}

                            <div className="rey-idea-foot">
                              <span className="rey-date-cell">{formatRelativeDate(item.updated_at)}</span>
                              <div className="rey-row-actions">
                                {stage.next && (
                                  <button
                                    type="button"
                                    className="rey-inline-link"
                                    title={`Move to ${stage.nextLabel}`}
                                    onClick={() => handleMoveStage(item, stage.next)}
                                  >
                                    -&gt; {stage.nextLabel}
                                  </button>
                                )}
                                <button type="button" className="rey-icon-btn" title="Copy AI brief" onClick={() => handleCopyBrief(item)}>
                                  {Icons.copy}
                                </button>
                                <button
                                  type="button"
                                  className="rey-icon-btn"
                                  title="Edit"
                                  onClick={() => {
                                    setEditTarget(item);
                                    setModalOpen(true);
                                  }}
                                >
                                  {Icons.edit}
                                </button>
                                <button type="button" className="rey-icon-btn is-danger" title="Delete" onClick={() => setDeleteTarget(item)}>
                                  {Icons.trash}
                                </button>
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <IdeaModal
        open={modalOpen}
        initial={editTarget}
        saving={saving}
        onSave={handleSave}
        onClose={() => setModalOpen(false)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        danger
        loading={deleting}
        title={`Delete "${deleteTarget?.title}"?`}
        description="This removes the idea permanently."
        confirmLabel="Delete idea"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
};

export default IdeasPage;
