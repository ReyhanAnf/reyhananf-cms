import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiClient } from 'adminjs';
import {
  ConfirmModal,
  Icons,
  TextPreviewModal,
  ToastStack,
  extractApiError,
  extractFlatArray,
  extractFlatAttachments,
  formatRelativeDate,
  getImageUrl,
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

const RESOURCE_META = {
  projects: {
    eyebrow: 'PORTFOLIO',
    title: 'Projects.',
    muted: 'Selected Work & Playground.',
    subtitle: 'Search, filter, preview, or switch between table and grid view.',
    createLabel: 'New Project',
    supportsGrid: true,
    defaultView: 'table',
    filterOptions: [
      { value: 'all', label: 'All' },
      { value: 'work', label: 'Selected Work' },
      { value: 'playground', label: 'Playground' },
      { value: 'published', label: 'Published' },
      { value: 'draft', label: 'Draft' },
    ],
  },
  articles: {
    eyebrow: 'CONTENT',
    title: 'Articles.',
    muted: 'Technical notes & essays.',
    subtitle: 'Manage posts written with self-hosted TinyMCE.',
    createLabel: 'New Article',
    supportsGrid: true,
    defaultView: 'table',
    filterOptions: [
      { value: 'all', label: 'All' },
      { value: 'published', label: 'Published' },
      { value: 'draft', label: 'Draft' },
    ],
  },
  design_refs: {
    eyebrow: 'CONTENT',
    title: 'Design Refs.',
    muted: 'Multi-asset moodboard.',
    subtitle: 'Store multiple screenshots and reference files, copy or download as an AI-ready pack.',
    createLabel: 'New Reference',
    supportsGrid: true,
    defaultView: 'grid',
    filterOptions: [
      { value: 'all', label: 'All' },
      { value: 'published', label: 'Published' },
      { value: 'draft', label: 'Draft' },
    ],
  },
  skills: {
    eyebrow: 'SKILLS',
    title: 'Skills.',
    muted: 'Installable registry.',
    subtitle: 'Publish SKILL.md packs and track downloads.',
    createLabel: 'New Skill',
    supportsGrid: true,
    defaultView: 'table',
    filterOptions: [
      { value: 'all', label: 'All' },
      { value: 'published', label: 'Published' },
      { value: 'draft', label: 'Draft' },
    ],
  },
  skill_platforms: {
    eyebrow: 'SKILLS',
    title: 'Skill Platforms.',
    muted: 'Target install directories.',
    subtitle: 'Configure platforms shown on the public skills registry.',
    createLabel: 'New Platform',
    supportsGrid: true,
    defaultView: 'table',
    filterOptions: [{ value: 'all', label: 'All' }],
  },
  skill_platform_map: {
    eyebrow: 'SKILLS',
    title: 'Platform Map.',
    muted: 'Skill compatibility links.',
    subtitle: 'Assign skills to supported AI coding platforms.',
    createLabel: 'New Mapping',
    supportsGrid: false,
    defaultView: 'table',
    filterOptions: [{ value: 'all', label: 'All' }],
  },
  publish_logs: {
    eyebrow: 'SYSTEM',
    title: 'Publish Logs.',
    muted: 'Deployment history.',
    subtitle: 'Read-only log of GitHub Actions snapshot triggers.',
    createLabel: null,
    readOnly: true,
    supportsGrid: false,
    defaultView: 'table',
    filterOptions: [
      { value: 'all', label: 'All' },
      { value: 'triggered', label: 'Triggered' },
      { value: 'failed', label: 'Failed' },
    ],
  },
};

function recordSearchText(resourceId, params) {
  const tags = extractFlatArray(params, resourceId === 'projects' ? 'tech_tags' : 'tags').join(' ');
  return [
    params.title,
    params.name,
    params.slug,
    params.summary,
    params.excerpt,
    params.notes,
    params.category,
    params.source_url,
    params.version,
    params.install_hint,
    params.message,
    params.skill_id,
    params.platform_id,
    tags,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

const SmartList = (props) => {
  const { resource } = props;
  const resourceId = resource.id;
  const meta = RESOURCE_META[resourceId] || {
    eyebrow: 'RESOURCE',
    title: `${resourceId}.`,
    muted: '',
    subtitle: '',
    createLabel: 'Create New',
    supportsGrid: false,
    defaultView: 'table',
    filterOptions: [{ value: 'all', label: 'All' }],
  };

  const viewStorageKey = `rey_cms_view_${resourceId}`;
  const readInitialView = () => {
    if (!meta.supportsGrid) return 'table';
    try {
      const saved = window.localStorage.getItem(viewStorageKey);
      if (saved === 'grid' || saved === 'table') return saved;
    } catch {
      // ignore storage errors
    }
    return meta.defaultView || 'table';
  };

  const { toasts, push, dismiss } = useToast();
  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [perPage] = useState(25);
  const [loading, setLoading] = useState(true);
  const [queryText, setQueryText] = useState('');
  const [filter, setFilter] = useState('all');
  const [viewMode, setViewMode] = useState(readInitialView);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [aiPreview, setAiPreview] = useState(null);

  const changeViewMode = (mode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(viewStorageKey, mode);
    } catch {
      // ignore
    }
  };

  const loadRecords = useCallback(async (targetPage = 1) => {
    setLoading(true);
    try {
      const api = new ApiClient();
      const res = await api.resourceAction({
        resourceId,
        actionName: 'list',
        params: { page: targetPage, perPage },
      });
      const fetched = Array.isArray(res.data?.records) ? res.data.records : [];
      setRows(fetched);
      setTotalCount(Number(res.data?.meta?.total ?? fetched.length));
    } catch (err) {
      push(extractApiError(err, 'Failed to load records'), 'error', 'Load error');
    } finally {
      setLoading(false);
    }
  }, [resourceId, perPage, push]);

  useEffect(() => {
    setFilter('all');
    setQueryText('');
    setPage(1);
    setViewMode(readInitialView());
    loadRecords(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resourceId]);

  useEffect(() => {
    if (page > 1) loadRecords(page);
  }, [page, loadRecords]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return rows.filter((rec) => {
      const p = rec.params || {};
      if (filter === 'published' && p.status !== 'published') return false;
      if (filter === 'draft' && p.status !== 'draft') return false;
      if (filter === 'work' && p.kind !== 'work') return false;
      if (filter === 'playground' && p.kind !== 'playground') return false;
      if (filter === 'triggered' && p.status !== 'triggered') return false;
      if (filter === 'failed' && p.status !== 'failed') return false;
      if (q && !recordSearchText(resourceId, p).includes(q)) return false;
      return true;
    });
  }, [rows, filter, queryText, resourceId]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const api = new ApiClient();
      const res = await api.recordAction({
        resourceId,
        recordId: deleteTarget.id,
        actionName: 'delete',
      });
      if (res.data?.notice?.type === 'error') {
        throw new Error(res.data.notice.message || 'Delete failed');
      }
      setRows((prev) => prev.filter((r) => String(r.id) !== String(deleteTarget.id)));
      setTotalCount((prev) => Math.max(0, prev - 1));
      push(`Deleted "${deleteTarget.label}".`, 'success', 'Record removed');
      setDeleteTarget(null);
    } catch (err) {
      push(extractApiError(err, 'Failed to delete record'), 'error', 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyAi = async (rec) => {
    const p = rec.params || {};
    try {
      if (resourceId === 'design_refs') {
        const res = await fetch(`/api/v1/admin/design-refs/${rec.id}/ai-bundle`, {
          credentials: 'include',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to build AI bundle');
        setAiPreview({
          title: `AI Pack: ${p.title || 'Design Ref'}`,
          subtitle: 'Copy directly into ChatGPT, Claude, Gemini, or Antigravity.',
          text: data.markdown,
          downloadHref: `/api/v1/admin/design-refs/${rec.id}/download`,
        });
        return;
      }

      const tagsKey = resourceId === 'projects' ? 'tech_tags' : 'tags';
      const jsonObj = {
        ...p,
        ...(resourceId === 'projects' || resourceId === 'articles' || resourceId === 'design_refs'
          ? { [tagsKey]: extractFlatArray(p, tagsKey) }
          : {}),
      };
      delete jsonObj.id;
      delete jsonObj.created_at;
      delete jsonObj.updated_at;
      await navigator.clipboard.writeText(JSON.stringify(jsonObj, null, 2));
      push('Record JSON copied to clipboard.', 'success', 'Copied');
    } catch (err) {
      push(extractApiError(err, 'Could not copy AI data'), 'error');
    }
  };

  const handleCopyPreviewText = async () => {
    if (!aiPreview?.text) return;
    try {
      await navigator.clipboard.writeText(aiPreview.text);
      push('Full AI design brief copied. Ready to paste.', 'success', 'Copied for AI');
    } catch {
      push('Clipboard blocked. Select and copy manually from the modal.', 'error');
    }
  };

  const hasStatus = ['projects', 'articles', 'design_refs', 'skills'].includes(resourceId);
  const hasAiActions = ['projects', 'articles', 'design_refs', 'skills'].includes(resourceId);
  const publishedCount = hasStatus ? rows.filter((r) => r.params?.status === 'published').length : 0;
  const draftCount = hasStatus ? rows.length - publishedCount : 0;

  return (
    <div className="rey-dash">
      <div className="rey-dash-inner">
        <header className="rey-dash-header">
          <div>
            <p className="rey-eyebrow">
              <span className="rey-eyebrow-num">{meta.eyebrow}</span> / {resourceId}
            </p>
            <h1 className="rey-title">
              {meta.title}{' '}
              {meta.muted && <span className="rey-title-muted">{meta.muted}</span>}
            </h1>
            <p className="rey-subtitle">{meta.subtitle}</p>
          </div>
          <div className="rey-header-actions">
            <a href="/api/v1/admin/export/all" className="rey-pill-btn rey-pill-secondary">
              {Icons.download}
              <span>Backup ZIP</span>
            </a>
            {meta.createLabel && (
              <a
                href={`/admin/resources/${resourceId}/actions/new`}
                className="rey-pill-btn rey-pill-primary"
              >
                {Icons.plus}
                <span>{meta.createLabel}</span>
              </a>
            )}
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
                placeholder="Search records..."
                className="rey-search-input"
              />
            </div>

            <div className="rey-toolbar-right">
              {meta.filterOptions.length > 1 && (
                <div className="rey-filter-tabs" role="tablist" aria-label="Filter records">
                  {meta.filterOptions.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      role="tab"
                      aria-selected={filter === opt.value}
                      className={`rey-filter-tab ${filter === opt.value ? 'is-active' : ''}`}
                      onClick={() => setFilter(opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {meta.supportsGrid && (
                <div className="rey-view-toggle" role="group" aria-label="Switch layout view">
                  <button
                    type="button"
                    className={`rey-view-btn ${viewMode === 'table' ? 'is-active' : ''}`}
                    title="Table view"
                    aria-label="Table view"
                    aria-pressed={viewMode === 'table'}
                    onClick={() => changeViewMode('table')}
                  >
                    <ViewListIcon />
                  </button>
                  <button
                    type="button"
                    className={`rey-view-btn ${viewMode === 'grid' ? 'is-active' : ''}`}
                    title="Grid view"
                    aria-label="Grid view"
                    aria-pressed={viewMode === 'grid'}
                    onClick={() => changeViewMode('grid')}
                  >
                    <ViewGridIcon />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="rey-table-meta">
            <span>
              {loading ? 'Loading records...' : (
                <>
                  Showing <strong>{filtered.length}</strong> of <strong>{totalCount}</strong> items
                </>
              )}
            </span>
            <span className="rey-table-meta-right">
              {hasStatus
                ? `${publishedCount} published / ${draftCount} draft`
                : meta.readOnly
                ? 'read-only log'
                : `${rows.length} rows`}
            </span>
          </div>

          {loading ? (
            <div className="rey-table-empty">
              <p>Loading {resourceId}...</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="rey-table-empty">
              <div className="rey-table-empty-icon">{Icons.bookmark}</div>
              <h3>No matching records</h3>
              <p>
                {rows.length === 0
                  ? meta.createLabel
                    ? `Start by adding your first entry with "${meta.createLabel}".`
                    : 'No activity recorded yet.'
                  : 'Try clearing the search query or switching filter tabs.'}
              </p>
              {rows.length === 0 && meta.createLabel && (
                <a
                  href={`/admin/resources/${resourceId}/actions/new`}
                  className="rey-pill-btn rey-pill-primary"
                >
                  {Icons.plus}
                  <span>{meta.createLabel}</span>
                </a>
              )}
            </div>
          ) : viewMode === 'grid' && meta.supportsGrid ? (
            <div className="rey-grid-view">
              {filtered.map((rec) => {
                const p = rec.params || {};
                const label = p.title || p.name || `#${rec.id}`;
                const thumb =
                  resourceId === 'design_refs'
                    ? getImageUrl(p.screenshot_image)
                    : getImageUrl(p.cover_image);
                const tags =
                  resourceId === 'projects'
                    ? extractFlatArray(p, 'tech_tags')
                    : extractFlatArray(p, 'tags');
                const attachments =
                  resourceId === 'design_refs' ? extractFlatAttachments(p) : [];
                const totalAssets = attachments.length + (p.screenshot_image ? 1 : 0);
                const showUrl = `/admin/resources/${resourceId}/records/${rec.id}/show`;
                const editUrl = `/admin/resources/${resourceId}/records/${rec.id}/edit`;

                return (
                  <article key={rec.id} className="rey-grid-card">
                    {resourceId !== 'skills' && resourceId !== 'skill_platforms' && (
                      <a href={showUrl} className="rey-grid-media">
                        {thumb ? (
                          <img src={thumb} alt={label} loading="lazy" />
                        ) : (
                          <span className="rey-thumb-empty">{Icons.image}</span>
                        )}
                        {resourceId === 'design_refs' && (
                          <span className="rey-grid-badge">
                            {Icons.paperclip}
                            <span>{totalAssets}</span>
                          </span>
                        )}
                      </a>
                    )}

                    <div className="rey-grid-body">
                      <div className="rey-grid-head">
                        <a href={showUrl} className="rey-grid-title">
                          {label}
                        </a>
                        {hasStatus && (
                          <span className={`rey-status ${p.status === 'published' ? 'is-live' : 'is-draft'}`}>
                            <span className="rey-status-dot" />
                            <span>{p.status === 'published' ? 'Live' : 'Draft'}</span>
                          </span>
                        )}
                      </div>

                      <p className="rey-grid-sub">
                        {resourceId === 'skill_platforms'
                          ? p.install_hint || p.slug || '-'
                          : resourceId === 'skills'
                          ? `v${p.version || '1.0.0'} · ${p.download_count ?? 0} downloads`
                          : resourceId === 'design_refs'
                          ? p.source_url || '-'
                          : p.summary || p.excerpt || p.slug || '-'}
                      </p>

                      {tags.length > 0 && (
                        <div className="rey-chip-row">
                          {tags.slice(0, 3).map((tag) => (
                            <span key={tag} className="rey-mini-chip">{tag}</span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rey-grid-footer">
                      <span className="rey-date-cell">{formatRelativeDate(p.updated_at)}</span>
                      <div className="rey-row-actions">
                        <a href={showUrl} className="rey-icon-btn" title="View">{Icons.eye}</a>
                        <a href={editUrl} className="rey-icon-btn" title="Edit">{Icons.edit}</a>
                        {hasAiActions && (
                          <button
                            type="button"
                            className="rey-icon-btn"
                            title={resourceId === 'design_refs' ? 'Copy AI brief' : 'Copy JSON'}
                            onClick={() => handleCopyAi(rec)}
                          >
                            {Icons.code}
                          </button>
                        )}
                        {resourceId === 'design_refs' && (
                          <a
                            href={`/api/v1/admin/design-refs/${rec.id}/download`}
                            className="rey-icon-btn"
                            title="Download ZIP pack"
                          >
                            {Icons.download}
                          </a>
                        )}
                        <button
                          type="button"
                          className="rey-icon-btn is-danger"
                          title="Delete"
                          onClick={() => setDeleteTarget({ id: rec.id, label })}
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
            <div className="rey-table-scroll">
              <table className="rey-table">
                <thead>
                  {resourceId === 'skill_platforms' && (
                    <tr>
                      <th>Platform</th>
                      <th>Slug</th>
                      <th>Install Path Hint</th>
                      <th>Order</th>
                      <th className="is-right">Actions</th>
                    </tr>
                  )}
                  {resourceId === 'skill_platform_map' && (
                    <tr>
                      <th>Skill ID</th>
                      <th>Platform ID</th>
                      <th className="is-right">Actions</th>
                    </tr>
                  )}
                  {resourceId === 'publish_logs' && (
                    <tr>
                      <th>Status</th>
                      <th>HTTP</th>
                      <th>Message</th>
                      <th>Time</th>
                      <th className="is-right">View</th>
                    </tr>
                  )}
                  {hasAiActions && (
                    <tr>
                      <th>Entry</th>
                      {resourceId === 'projects' && <th>Type</th>}
                      {resourceId === 'design_refs' && <th>Assets</th>}
                      {resourceId === 'skills' && <th>Version</th>}
                      <th>{resourceId === 'skills' ? 'Downloads' : 'Tags'}</th>
                      <th>Status</th>
                      <th>Updated</th>
                      <th className="is-right">Actions</th>
                    </tr>
                  )}
                </thead>
                <tbody>
                  {filtered.map((rec) => {
                    const p = rec.params || {};
                    const showUrl = `/admin/resources/${resourceId}/records/${rec.id}/show`;
                    const editUrl = `/admin/resources/${resourceId}/records/${rec.id}/edit`;

                    if (resourceId === 'skill_platforms') {
                      const label = p.name || `#${rec.id}`;
                      return (
                        <tr key={rec.id}>
                          <td>
                            <a href={showUrl} className="rey-row-title">{label}</a>
                          </td>
                          <td><span className="rey-mono-pill">{p.slug || '-'}</span></td>
                          <td><span className="rey-mono-text" style={{ color: 'var(--cms-muted)' }}>{p.install_hint || '-'}</span></td>
                          <td className="rey-mono-num">{p.sort_order ?? 100}</td>
                          <td className="is-right">
                            <div className="rey-row-actions">
                              <a href={editUrl} className="rey-icon-btn" title="Edit">{Icons.edit}</a>
                              <button
                                type="button"
                                className="rey-icon-btn is-danger"
                                title="Delete"
                                onClick={() => setDeleteTarget({ id: rec.id, label })}
                              >
                                {Icons.trash}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    if (resourceId === 'skill_platform_map') {
                      const label = `Skill ${p.skill_id} -> Platform ${p.platform_id}`;
                      return (
                        <tr key={rec.id}>
                          <td><span className="rey-mono-pill">skill #{p.skill_id}</span></td>
                          <td><span className="rey-mono-pill">platform #{p.platform_id}</span></td>
                          <td className="is-right">
                            <div className="rey-row-actions">
                              <a href={editUrl} className="rey-icon-btn" title="Edit">{Icons.edit}</a>
                              <button
                                type="button"
                                className="rey-icon-btn is-danger"
                                title="Delete"
                                onClick={() => setDeleteTarget({ id: rec.id, label })}
                              >
                                {Icons.trash}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    if (resourceId === 'publish_logs') {
                      return (
                        <tr key={rec.id}>
                          <td>
                            <span className={`rey-status ${p.status === 'triggered' ? 'is-live' : 'is-draft'}`}>
                              <span className="rey-status-dot" />
                              <span>{p.status}</span>
                            </span>
                          </td>
                          <td><span className="rey-mono-pill">{p.http_status || '-'}</span></td>
                          <td>{p.message || '-'}</td>
                          <td className="rey-date-cell">{formatRelativeDate(p.created_at)}</td>
                          <td className="is-right">
                            <a href={showUrl} className="rey-icon-btn" title="View">{Icons.eye}</a>
                          </td>
                        </tr>
                      );
                    }

                    const label = p.title || p.name || `#${rec.id}`;
                    const thumb =
                      resourceId === 'design_refs'
                        ? getImageUrl(p.screenshot_image)
                        : getImageUrl(p.cover_image);
                    const tags =
                      resourceId === 'projects'
                        ? extractFlatArray(p, 'tech_tags')
                        : extractFlatArray(p, 'tags');
                    const attachments =
                      resourceId === 'design_refs' ? extractFlatAttachments(p) : [];
                    const totalAssets = attachments.length + (p.screenshot_image ? 1 : 0);

                    return (
                      <tr key={rec.id}>
                        <td>
                          <div className="rey-cell-main">
                            {resourceId !== 'skills' && (
                              <a href={showUrl} className="rey-thumb">
                                {thumb ? (
                                  <img src={thumb} alt="" loading="lazy" />
                                ) : (
                                  <span className="rey-thumb-empty">{Icons.image}</span>
                                )}
                              </a>
                            )}
                            <div className="rey-cell-text">
                              <a href={showUrl} className="rey-row-title">
                                {label}
                                {(p.is_featured === true || p.is_featured === 1 || p.is_featured === '1') && (
                                  <span className="rey-star-mark" title="Featured">
                                    {Icons.star}
                                  </span>
                                )}
                              </a>
                              <span className="rey-row-sub">
                                {resourceId === 'design_refs'
                                  ? p.source_url || '-'
                                  : p.slug || p.category || '-'}
                              </span>
                            </div>
                          </div>
                        </td>

                        {resourceId === 'projects' && (
                          <td>
                            <span className="rey-kind-text">
                              {p.kind === 'playground' ? 'Playground' : 'Selected Work'}
                            </span>
                          </td>
                        )}

                        {resourceId === 'design_refs' && (
                          <td>
                            <span className="rey-asset-count">
                              {Icons.paperclip}
                              <span>{totalAssets} file{totalAssets === 1 ? '' : 's'}</span>
                            </span>
                          </td>
                        )}

                        {resourceId === 'skills' && (
                          <td>
                            <span className="rey-mono-pill">v{p.version || '1.0.0'}</span>
                          </td>
                        )}

                        <td>
                          {resourceId === 'skills' ? (
                            <span className="rey-mono-num">{p.download_count ?? 0}</span>
                          ) : tags.length ? (
                            <div className="rey-chip-row">
                              {tags.slice(0, 3).map((tag) => (
                                <span key={tag} className="rey-mini-chip">{tag}</span>
                              ))}
                              {tags.length > 3 && (
                                <span className="rey-mini-chip is-muted">+{tags.length - 3}</span>
                              )}
                            </div>
                          ) : (
                            <span className="rey-muted-dash">-</span>
                          )}
                        </td>

                        <td>
                          <span className={`rey-status ${p.status === 'published' ? 'is-live' : 'is-draft'}`}>
                            <span className="rey-status-dot" />
                            <span>{p.status === 'published' ? 'Published' : 'Draft'}</span>
                          </span>
                        </td>

                        <td className="rey-date-cell">{formatRelativeDate(p.updated_at)}</td>

                        <td className="is-right">
                          <div className="rey-row-actions">
                            <a href={showUrl} className="rey-icon-btn" title="View details" aria-label={`View ${label}`}>
                              {Icons.eye}
                            </a>
                            <a href={editUrl} className="rey-icon-btn" title="Edit" aria-label={`Edit ${label}`}>
                              {Icons.edit}
                            </a>
                            <button
                              type="button"
                              className="rey-icon-btn"
                              title={resourceId === 'design_refs' ? 'Copy AI brief' : 'Copy JSON'}
                              aria-label={`Copy AI data for ${label}`}
                              onClick={() => handleCopyAi(rec)}
                            >
                              {Icons.code}
                            </button>
                            {resourceId === 'design_refs' && (
                              <a
                                href={`/api/v1/admin/design-refs/${rec.id}/download`}
                                className="rey-icon-btn"
                                title="Download AI Pack (.zip)"
                                aria-label={`Download ZIP for ${label}`}
                              >
                                {Icons.download}
                              </a>
                            )}
                            <button
                              type="button"
                              className="rey-icon-btn is-danger"
                              title="Delete"
                              aria-label={`Delete ${label}`}
                              onClick={() => setDeleteTarget({ id: rec.id, label })}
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

          {totalCount > perPage && (
            <div className="rey-table-meta" style={{ borderTop: '1px solid rgba(221, 226, 234, 0.72)', borderBottom: 'none', padding: '12px 22px' }}>
              <span>Page <strong>{page}</strong> of <strong>{Math.ceil(totalCount / perPage)}</strong></span>
              <div className="rey-row-actions">
                <button
                  type="button"
                  className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="rey-pill-btn rey-pill-secondary rey-btn-sm"
                  disabled={page >= Math.ceil(totalCount / perPage) || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        danger
        loading={deleting}
        title={`Delete "${deleteTarget?.label}"?`}
        description="This record will be permanently removed from MySQL. Published snapshots remain unchanged until the next sync."
        confirmLabel="Delete record"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <TextPreviewModal
        open={Boolean(aiPreview)}
        title={aiPreview?.title || ''}
        subtitle={aiPreview?.subtitle}
        text={aiPreview?.text || ''}
        downloadHref={aiPreview?.downloadHref}
        onCopy={handleCopyPreviewText}
        onClose={() => setAiPreview(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
};

export default SmartList;
