import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ConfirmModal,
  Icons,
  ToastStack,
  extractApiError,
  formatRelativeDate,
  useToast,
} from './ui';

const EMPTY_FORM = {
  kind: 'prompt',
  title: '',
  category: 'coding',
  language: 'text',
  content: '',
  tags: '',
  notes: '',
  is_pinned: false,
};

const VaultModal = ({ open, initial, saving, onSave, onClose }) => {
  const [form, setForm] = useState(EMPTY_FORM);

  useEffect(() => {
    if (!open) return;
    if (initial) {
      setForm({
        id: initial.id,
        kind: initial.kind || 'prompt',
        title: initial.title || '',
        category: initial.category || 'general',
        language: initial.language || 'text',
        content: initial.content || '',
        tags: Array.isArray(initial.tags) ? initial.tags.join(', ') : '',
        notes: initial.notes || '',
        is_pinned: Boolean(initial.is_pinned),
      });
    } else {
      setForm(EMPTY_FORM);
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
              {form.id ? 'Edit Vault Item' : 'New Prompt or Snippet'}
            </h2>
            <p className="rey-modal-desc" style={{ marginTop: '4px' }}>
              Keep proven prompts, CLI commands, and reusable snippets one click away.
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
          <div className="rey-field-row">
            <div className="rey-field">
              <label className="rey-label">Title *</label>
              <input
                type="text"
                required
                className="rey-input"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Strict Laravel PR Review Prompt"
              />
            </div>
            <div className="rey-field">
              <label className="rey-label">Type</label>
              <select
                className="rey-input"
                value={form.kind}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    kind: e.target.value,
                    language: e.target.value === 'snippet' && p.language === 'text' ? 'bash' : p.language,
                  }))
                }
              >
                <option value="prompt">Prompt</option>
                <option value="snippet">Code / CLI Snippet</option>
              </select>
            </div>
          </div>

          <div className="rey-field-row">
            <div className="rey-field">
              <label className="rey-label">Category</label>
              <input
                type="text"
                className="rey-input"
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                placeholder="coding, video-ai, sql, git"
              />
            </div>
            <div className="rey-field">
              <label className="rey-label">Language</label>
              <input
                type="text"
                className="rey-input rey-mono-input"
                value={form.language}
                onChange={(e) => setForm((p) => ({ ...p, language: e.target.value }))}
                placeholder="text, bash, sql, php, go, js"
              />
            </div>
          </div>

          <div className="rey-field">
            <label className="rey-label">Content *</label>
            <textarea
              required
              rows={9}
              spellCheck={false}
              className="rey-mono-textarea"
              value={form.content}
              onChange={(e) => setForm((p) => ({ ...p, content: e.target.value }))}
              placeholder="Paste your reusable prompt or snippet here..."
            />
          </div>

          <div className="rey-field-row">
            <div className="rey-field">
              <label className="rey-label">Tags (comma separated)</label>
              <input
                type="text"
                className="rey-input"
                value={form.tags}
                onChange={(e) => setForm((p) => ({ ...p, tags: e.target.value }))}
                placeholder="laravel, review, ai-video"
              />
            </div>
            <div className="rey-field" style={{ justifyContent: 'flex-end' }}>
              <label className="rey-check-row">
                <input
                  type="checkbox"
                  checked={form.is_pinned}
                  onChange={(e) => setForm((p) => ({ ...p, is_pinned: e.target.checked }))}
                />
                <span>Pin to top of Vault</span>
              </label>
            </div>
          </div>

          <div className="rey-field">
            <label className="rey-label">Notes (optional)</label>
            <input
              type="text"
              className="rey-input"
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="When to use this prompt or snippet"
            />
          </div>

          <div className="rey-modal-actions">
            <button type="button" className="rey-pill-btn rey-pill-secondary" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="rey-pill-btn rey-pill-primary" disabled={saving}>
              {saving ? 'Saving...' : form.id ? 'Save Changes' : 'Add to Vault'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const VaultPage = () => {
  const { toasts, push, dismiss } = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [queryText, setQueryText] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/admin/vault', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load vault');
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      push(extractApiError(err, 'Failed to load vault'), 'error');
    } finally {
      setLoading(false);
    }
  }, [push]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const categories = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      const c = String(item.category || 'general').toLowerCase();
      map.set(c, (map.get(c) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [items]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return items.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      if (catFilter !== 'all' && String(item.category || 'general').toLowerCase() !== catFilter) return false;
      if (q) {
        const hay = `${item.title} ${item.category} ${item.language} ${item.content} ${(item.tags || []).join(' ')} ${item.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, kindFilter, catFilter, queryText]);

  const handleSave = async (payload) => {
    setSaving(true);
    try {
      const isEdit = Boolean(payload.id);
      const res = await fetch(isEdit ? `/api/v1/admin/vault/${payload.id}` : '/api/v1/admin/vault', {
        method: isEdit ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save item');
      await loadItems();
      setModalOpen(false);
      setEditTarget(null);
      push(isEdit ? 'Vault item updated.' : 'Added to Prompt & Snippet Vault.', 'success', 'Saved');
    } catch (err) {
      push(extractApiError(err, 'Failed to save item'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (item) => {
    try {
      await navigator.clipboard.writeText(item.content || '');
      fetch(`/api/v1/admin/vault/${item.id}/copy`, { method: 'POST', credentials: 'include' }).catch(() => {});
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, copy_count: Number(it.copy_count || 0) + 1 } : it))
      );
      push(`Copied "${item.title}".`, 'success', 'Copied');
    } catch {
      push('Clipboard blocked. Please copy manually.', 'error');
    }
  };

  const handleTogglePin = async (item) => {
    try {
      const res = await fetch(`/api/v1/admin/vault/${item.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_pinned: !item.is_pinned }),
      });
      if (!res.ok) throw new Error('Failed to update pin');
      await loadItems();
    } catch (err) {
      push(extractApiError(err, 'Failed to update pin'), 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/admin/vault/${deleteTarget.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Failed to delete item');
      setItems((prev) => prev.filter((it) => it.id !== deleteTarget.id));
      push(`Deleted "${deleteTarget.title}".`, 'success', 'Removed');
      setDeleteTarget(null);
    } catch (err) {
      push(extractApiError(err, 'Failed to delete item'), 'error');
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
              <span className="rey-eyebrow-num">VAULT</span> / prompts &amp; snippets
            </p>
            <h1 className="rey-title">
              Prompt &amp; Snippet Vault. <span className="rey-title-muted">Copy in one click.</span>
            </h1>
            <p className="rey-subtitle">
              Reusable prompts for daily coding and AI video scripts alongside CLI, SQL, and code snippets.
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
              <span>New Item</span>
            </button>
          </div>
        </header>

        <div className="rey-panel rey-table-shell">
          <div className="rey-table-toolbar">
            <div className="rey-search-wrap">
              <span className="rey-search-icon">{Icons.search}</span>
              <input
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search title, prompt text, snippet, or tag..."
                className="rey-search-input"
              />
            </div>

            <div className="rey-filter-tabs" role="tablist">
              {[
                { value: 'all', label: 'All' },
                { value: 'prompt', label: 'Prompts' },
                { value: 'snippet', label: 'Snippets' },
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

          {categories.length > 0 && (
            <div className="rey-cat-strip">
              <div className="rey-cat-pills">
                <button
                  type="button"
                  className={`rey-cat-pill ${catFilter === 'all' ? 'is-active' : ''}`}
                  onClick={() => setCatFilter('all')}
                >
                  All <span>{items.length}</span>
                </button>
                {categories.map(([cat, cnt]) => (
                  <button
                    key={cat}
                    type="button"
                    className={`rey-cat-pill ${catFilter === cat ? 'is-active' : ''}`}
                    style={{ textTransform: 'capitalize' }}
                    onClick={() => setCatFilter(cat)}
                  >
                    {cat} <span>{cnt}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading ? (
            <div className="rey-table-empty"><p>Loading vault...</p></div>
          ) : filtered.length === 0 ? (
            <div className="rey-table-empty">
              <div className="rey-table-empty-icon">{Icons.code}</div>
              <h3>Vault is empty</h3>
              <p>Save your favorite review prompt, video script prompt, or CLI command to reuse anytime.</p>
              <button
                type="button"
                className="rey-pill-btn rey-pill-primary"
                onClick={() => {
                  setEditTarget(null);
                  setModalOpen(true);
                }}
              >
                {Icons.plus}
                <span>Add First Item</span>
              </button>
            </div>
          ) : (
            <div className="rey-grid-view">
              {filtered.map((item) => (
                <article key={item.id} className="rey-grid-card">
                  <div className="rey-grid-body">
                    <div className="rey-grid-head">
                      <div>
                        <strong className="rey-grid-title">{item.title}</strong>
                        <div style={{ marginTop: '5px', display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                          <span className="rey-mono-pill">{item.kind}</span>
                          <span className="rey-mini-chip" style={{ textTransform: 'capitalize' }}>{item.category}</span>
                          {item.language && item.language !== 'text' && (
                            <span className="rey-mini-chip is-muted">{item.language}</span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="rey-icon-btn"
                        style={{ color: item.is_pinned ? '#d97706' : undefined }}
                        title={item.is_pinned ? 'Unpin' : 'Pin to top'}
                        onClick={() => handleTogglePin(item)}
                      >
                        {Icons.star}
                      </button>
                    </div>

                    <pre className="rey-vault-preview">{item.content}</pre>

                    {item.notes && <p className="rey-grid-sub">{item.notes}</p>}
                  </div>

                  <div className="rey-grid-footer">
                    <span className="rey-date-cell">{item.copy_count ?? 0}x · {formatRelativeDate(item.updated_at)}</span>
                    <div className="rey-row-actions">
                      <button type="button" className="rey-icon-btn" title="Copy" onClick={() => handleCopy(item)}>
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
        </div>
      </div>

      <VaultModal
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
        description="This removes the item permanently from your vault."
        confirmLabel="Delete item"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
};

export default VaultPage;
