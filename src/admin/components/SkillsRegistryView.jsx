import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiClient } from 'adminjs';
import {
  ConfirmModal,
  Icons,
  ToastStack,
  extractApiError,
  formatRelativeDate,
  useToast,
} from './ui';

const ViewListIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="8" y1="6" x2="21" y2="6" />
    <line x1="8" y1="12" x2="21" y2="12" />
    <line x1="8" y1="18" x2="21" y2="18" />
    <line x1="3" y1="6" x2="3.01" y2="6" />
    <line x1="3" y1="12" x2="3.01" y2="12" />
    <line x1="3" y1="18" x2="3.01" y2="18" />
  </svg>
);

const ViewGridIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

const SkillsRegistryView = () => {
  const { toasts, push, dismiss } = useToast();
  const [skills, setSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [queryText, setQueryText] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [groupBy, setGroupBy] = useState('category');
  const [viewMode, setViewMode] = useState('grid');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadSkills = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/admin/skills-overview', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load skills');
      setSkills(Array.isArray(data.skills) ? data.skills : []);
    } catch (err) {
      push(extractApiError(err, 'Failed to load skills'), 'error', 'Load error');
    } finally {
      setLoading(false);
    }
  }, [push]);

  useEffect(() => {
    loadSkills();
  }, [loadSkills]);

  const categories = useMemo(() => {
    const counts = new Map();
    for (const sk of skills) {
      const cat = String(sk.category || 'uncategorized').trim().toLowerCase();
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [skills]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return skills.filter((sk) => {
      if (statusFilter === 'published' && sk.status !== 'published') return false;
      if (statusFilter === 'draft' && sk.status !== 'draft') return false;
      const cat = String(sk.category || 'uncategorized').trim().toLowerCase();
      if (categoryFilter !== 'all' && cat !== categoryFilter) return false;
      if (q) {
        const hay = `${sk.name} ${sk.slug} ${sk.category} ${sk.summary} ${(sk.platform_names || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [skills, statusFilter, categoryFilter, queryText]);

  const groups = useMemo(() => {
    if (groupBy === 'flat') {
      return [{ key: 'all', title: 'All Skills', items: filtered }];
    }
    const map = new Map();
    for (const sk of filtered) {
      if (groupBy === 'platform') {
        const plats = sk.platform_names?.length ? sk.platform_names : ['Unassigned'];
        for (const pName of plats) {
          if (!map.has(pName)) map.set(pName, []);
          map.get(pName).push(sk);
        }
      } else {
        const cat = String(sk.category || 'uncategorized').trim();
        if (!map.has(cat)) map.set(cat, []);
        map.get(cat).push(sk);
      }
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, items]) => ({ key, title: key, items }));
  }, [filtered, groupBy]);

  const handleCopy = async (text, msg) => {
    try {
      await navigator.clipboard.writeText(text);
      push(msg, 'success', 'Copied');
    } catch {
      push('Clipboard blocked. Please copy manually.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const api = new ApiClient();
      await api.recordAction({
        resourceId: 'skills',
        recordId: deleteTarget.id,
        actionName: 'delete',
      });
      setSkills((prev) => prev.filter((s) => String(s.id) !== String(deleteTarget.id)));
      push(`Deleted "${deleteTarget.name}".`, 'success', 'Skill removed');
      setDeleteTarget(null);
    } catch (err) {
      push(extractApiError(err, 'Failed to delete skill'), 'error', 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const buildInstallCmd = (sk) => {
    if (sk.install_cmd && sk.install_cmd.trim()) return sk.install_cmd.trim();
    return `curl -fsSL "${window.location.origin}/api/v1/skills/${sk.slug}/download" -o "${sk.slug}.zip"`;
  };

  return (
    <div className="rey-dash">
      <div className="rey-dash-inner">
        <header className="rey-dash-header">
          <div>
            <p className="rey-eyebrow">
              <span className="rey-eyebrow-num">SKILLS</span> / registry
            </p>
            <h1 className="rey-title">
              Skills. <span className="rey-title-muted">Grouped by {groupBy}.</span>
            </h1>
            <p className="rey-subtitle">
              Browse installable agent skills grouped by category or compatible platform, copy install commands, or export packs.
            </p>
          </div>
          <div className="rey-header-actions">
            <a href="/api/v1/admin/export/all" className="rey-pill-btn rey-pill-secondary">
              {Icons.download}
              <span>Backup ZIP</span>
            </a>
            <a href="/admin/resources/skills/actions/new" className="rey-pill-btn rey-pill-primary">
              {Icons.plus}
              <span>New Skill</span>
            </a>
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
                placeholder="Search skill name, category, or platform..."
                className="rey-search-input"
              />
            </div>

            <div className="rey-toolbar-right">
              <div className="rey-filter-tabs" role="tablist" aria-label="Filter by status">
                {[
                  { value: 'all', label: 'All' },
                  { value: 'published', label: 'Published' },
                  { value: 'draft', label: 'Draft' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    role="tab"
                    aria-selected={statusFilter === opt.value}
                    className={`rey-filter-tab ${statusFilter === opt.value ? 'is-active' : ''}`}
                    onClick={() => setStatusFilter(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="rey-view-toggle" role="group" aria-label="Switch layout view">
                <button
                  type="button"
                  className={`rey-view-btn ${viewMode === 'table' ? 'is-active' : ''}`}
                  title="Table view"
                  onClick={() => setViewMode('table')}
                >
                  <ViewListIcon />
                </button>
                <button
                  type="button"
                  className={`rey-view-btn ${viewMode === 'grid' ? 'is-active' : ''}`}
                  title="Grid view"
                  onClick={() => setViewMode('grid')}
                >
                  <ViewGridIcon />
                </button>
              </div>
            </div>
          </div>

          <div className="rey-cat-strip">
            <div className="rey-cat-pills" role="group" aria-label="Filter by category">
              <button
                type="button"
                className={`rey-cat-pill ${categoryFilter === 'all' ? 'is-active' : ''}`}
                onClick={() => setCategoryFilter('all')}
              >
                All <span>{skills.length}</span>
              </button>
              {categories.map(([cat, cnt]) => (
                <button
                  key={cat}
                  type="button"
                  className={`rey-cat-pill ${categoryFilter === cat ? 'is-active' : ''}`}
                  style={{ textTransform: 'capitalize' }}
                  onClick={() => setCategoryFilter(cat)}
                >
                  {cat} <span>{cnt}</span>
                </button>
              ))}
            </div>

            <div className="rey-filter-tabs" role="group" aria-label="Group by">
              {[
                { value: 'category', label: 'By Category' },
                { value: 'platform', label: 'By Platform' },
                { value: 'flat', label: 'Flat' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`rey-filter-tab ${groupBy === opt.value ? 'is-active' : ''}`}
                  onClick={() => setGroupBy(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="rey-table-empty"><p>Loading skills registry...</p></div>
          ) : filtered.length === 0 ? (
            <div className="rey-table-empty">
              <div className="rey-table-empty-icon">{Icons.terminal}</div>
              <h3>No matching skills</h3>
              <p>Add your first installable skill or clear the active filters.</p>
              <a href="/admin/resources/skills/actions/new" className="rey-pill-btn rey-pill-primary">
                {Icons.plus}
                <span>New Skill</span>
              </a>
            </div>
          ) : (
            <div className="rey-group-list">
              {groups.map((grp) => {
                const totalDl = grp.items.reduce((sum, s) => sum + Number(s.download_count || 0), 0);
                return (
                  <section key={grp.key} className="rey-group-section">
                    <div className="rey-group-head">
                      <h2 className="rey-group-title">
                        {groupBy === 'platform' ? Icons.code : Icons.terminal}
                        <span>{grp.title}</span>
                      </h2>
                      <span className="rey-group-meta">
                        {grp.items.length} skill{grp.items.length === 1 ? '' : 's'} / {totalDl} downloads
                      </span>
                    </div>

                    {viewMode === 'grid' ? (
                      <div className="rey-grid-view" style={{ padding: 0 }}>
                        {grp.items.map((sk) => {
                          const cmd = buildInstallCmd(sk);
                          const showUrl = `/admin/resources/skills/records/${sk.id}/show`;
                          const editUrl = `/admin/resources/skills/records/${sk.id}/edit`;
                          return (
                            <article key={`${grp.key}-${sk.id}`} className="rey-grid-card">
                              <div className="rey-grid-body">
                                <div className="rey-grid-head">
                                  <div>
                                    <a href={showUrl} className="rey-grid-title">{sk.name}</a>
                                    <div style={{ marginTop: '4px', display: 'flex', gap: '6px', alignItems: 'center' }}>
                                      <span className="rey-mono-pill">v{sk.version || '1.0.0'}</span>
                                      <span className="rey-row-sub">{sk.category}</span>
                                    </div>
                                  </div>
                                  <span className={`rey-status ${sk.status === 'published' ? 'is-live' : 'is-draft'}`}>
                                    <span className="rey-status-dot" />
                                    <span>{sk.status === 'published' ? 'Live' : 'Draft'}</span>
                                  </span>
                                </div>

                                <p className="rey-grid-sub">{sk.summary || '-'}</p>

                                {sk.platform_names?.length > 0 && (
                                  <div className="rey-chip-row">
                                    {sk.platform_names.slice(0, 4).map((pName) => (
                                      <span key={pName} className="rey-mini-chip">{pName}</span>
                                    ))}
                                    {sk.platform_names.length > 4 && (
                                      <span className="rey-mini-chip is-muted">+{sk.platform_names.length - 4}</span>
                                    )}
                                  </div>
                                )}

                                <div className="rey-skill-cmd">
                                  <code title={cmd}>{cmd}</code>
                                  <button
                                    type="button"
                                    title="Copy install command"
                                    onClick={() => handleCopy(cmd, 'Install command copied.')}
                                  >
                                    {Icons.copy}
                                  </button>
                                </div>
                              </div>

                              <div className="rey-grid-footer">
                                <span className="rey-date-cell">{sk.download_count ?? 0} dl · {formatRelativeDate(sk.updated_at)}</span>
                                <div className="rey-row-actions">
                                  <a href={showUrl} className="rey-icon-btn" title="View">{Icons.eye}</a>
                                  <a href={editUrl} className="rey-icon-btn" title="Edit">{Icons.edit}</a>
                                  {sk.status === 'published' && (
                                    <a
                                      href={`/api/v1/skills/${sk.slug}/download`}
                                      className="rey-icon-btn"
                                      title="Download pack"
                                    >
                                      {Icons.download}
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    className="rey-icon-btn is-danger"
                                    title="Delete"
                                    onClick={() => setDeleteTarget(sk)}
                                  >
                                    {Icons.trash}
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rey-table-scroll" style={{ border: '1px solid var(--cms-border)', borderRadius: '14px' }}>
                        <table className="rey-table">
                          <thead>
                            <tr>
                              <th>Skill</th>
                              <th>Platforms</th>
                              <th>Version</th>
                              <th>Downloads</th>
                              <th>Status</th>
                              <th className="is-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {grp.items.map((sk) => {
                              const showUrl = `/admin/resources/skills/records/${sk.id}/show`;
                              const editUrl = `/admin/resources/skills/records/${sk.id}/edit`;
                              return (
                                <tr key={`${grp.key}-${sk.id}`}>
                                  <td>
                                    <div className="rey-cell-text">
                                      <a href={showUrl} className="rey-row-title">{sk.name}</a>
                                      <span className="rey-row-sub">{sk.slug}</span>
                                    </div>
                                  </td>
                                  <td>
                                    <div className="rey-chip-row">
                                      {(sk.platform_names || []).slice(0, 3).map((pName) => (
                                        <span key={pName} className="rey-mini-chip">{pName}</span>
                                      ))}
                                      {(sk.platform_names || []).length > 3 && (
                                        <span className="rey-mini-chip is-muted">+{sk.platform_names.length - 3}</span>
                                      )}
                                    </div>
                                  </td>
                                  <td><span className="rey-mono-pill">v{sk.version || '1.0.0'}</span></td>
                                  <td className="rey-mono-num">{sk.download_count ?? 0}</td>
                                  <td>
                                    <span className={`rey-status ${sk.status === 'published' ? 'is-live' : 'is-draft'}`}>
                                      <span className="rey-status-dot" />
                                      <span>{sk.status === 'published' ? 'Published' : 'Draft'}</span>
                                    </span>
                                  </td>
                                  <td className="is-right">
                                    <div className="rey-row-actions">
                                      <button
                                        type="button"
                                        className="rey-icon-btn"
                                        title="Copy install command"
                                        onClick={() => handleCopy(buildInstallCmd(sk), 'Install command copied.')}
                                      >
                                        {Icons.copy}
                                      </button>
                                      <a href={showUrl} className="rey-icon-btn" title="View">{Icons.eye}</a>
                                      <a href={editUrl} className="rey-icon-btn" title="Edit">{Icons.edit}</a>
                                      <button
                                        type="button"
                                        className="rey-icon-btn is-danger"
                                        title="Delete"
                                        onClick={() => setDeleteTarget(sk)}
                                      >
                                        {Icons.trash}
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        danger
        loading={deleting}
        title={`Delete "${deleteTarget?.name}"?`}
        description="This removes the skill record from MySQL."
        confirmLabel="Delete skill"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
};

export default SkillsRegistryView;
