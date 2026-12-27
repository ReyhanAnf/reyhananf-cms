import React, { useEffect, useMemo, useState } from 'react';
import {
  ConfirmModal,
  Icons,
  TextPreviewModal,
  ToastStack,
  formatRelativeDate,
  useToast,
} from './ui';

const DIST_ROWS = [
  { key: 'work', label: 'Selected Work', href: '/admin/resources/projects', icon: Icons.briefcase },
  { key: 'playground', label: 'Playground', href: '/admin/resources/projects', icon: Icons.flask },
  { key: 'articles', label: 'Articles', href: '/admin/resources/articles', icon: Icons.fileText },
  { key: 'design_refs', label: 'Design Refs', href: '/admin/resources/design_refs', icon: Icons.bookmark },
  { key: 'skills', label: 'Skills', href: '/admin/resources/skills', icon: Icons.terminal },
];

const ACTIVITY_TABS = [
  { value: 'all', label: 'All' },
  { value: 'projects', label: 'Projects' },
  { value: 'articles', label: 'Articles' },
  { value: 'design_refs', label: 'Design Refs' },
  { value: 'skills', label: 'Skills' },
];

const PublishDashboard = () => {
  const { toasts, push, dismiss } = useToast();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [aiPreview, setAiPreview] = useState(null);
  const [activityTab, setActivityTab] = useState('all');

  const loadSummary = async () => {
    try {
      const res = await fetch('/api/v1/admin/summary', { credentials: 'include' });
      if (!res.ok) return;
      setSummary(await res.json());
    } catch (err) {
      console.error('[dashboard] Failed to load summary:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  const handlePublish = async () => {
    setPublishing(true);
    try {
      const res = await fetch('/api/v1/admin/publish', {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.error || 'Publish failed.');
      push(data.message || 'GitHub Pages build triggered.', 'success', 'Publish triggered');
      setConfirmPublish(false);
      await loadSummary();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Network error', 'error', 'Publish failed');
    } finally {
      setPublishing(false);
    }
  };

  const handleCopyRegistry = async () => {
    const url = summary?.system?.registry_url;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      push('Skill registry URL copied to clipboard.', 'success', 'Copied');
    } catch {
      push('Clipboard blocked. Copy manually from System Status.', 'error');
    }
  };

  const handleOpenAiBundle = async (id, title) => {
    try {
      const res = await fetch(`/api/v1/admin/design-refs/${id}/ai-bundle`, {
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load AI brief.');
      setAiPreview({
        title: `AI Design Brief: ${title}`,
        subtitle: 'Includes notes, tags, cover URL, asset list, and inline text files.',
        text: data.markdown,
        downloadHref: `/api/v1/admin/design-refs/${id}/download`,
      });
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to build AI brief', 'error');
    }
  };

  const handleCopyPreviewText = async () => {
    if (!aiPreview?.text) return;
    try {
      await navigator.clipboard.writeText(aiPreview.text);
      push('AI brief copied. Ready to paste.', 'success', 'Copied for AI');
    } catch {
      push('Clipboard blocked. Select text manually.', 'error');
    }
  };

  const counts = summary?.counts || {};
  const breakdown = summary?.breakdown || {};
  const system = summary?.system || {};
  const topSkills = summary?.top_skills || [];

  const maxBucketTotal = useMemo(() => {
    let max = 1;
    for (const row of DIST_ROWS) {
      const b = breakdown[row.key] || { published: 0, draft: 0 };
      max = Math.max(max, Number(b.published || 0) + Number(b.draft || 0));
    }
    return max;
  }, [breakdown]);

  const filteredActivity = useMemo(() => {
    const items = summary?.recent_items || [];
    if (activityTab === 'all') return items;
    return items.filter((i) => i.resource === activityTab);
  }, [summary, activityTab]);

  const kpis = [
    {
      code: '01',
      label: 'Published Live',
      value: counts.published_total ?? 0,
      hint: `of ${counts.total_items ?? 0} total entries`,
      href: '/admin/resources/projects',
      icon: Icons.check,
      accent: true,
    },
    {
      code: '02',
      label: 'Draft Queue',
      value: counts.drafts_total ?? 0,
      hint: 'waiting to be published',
      href: '/admin/resources/projects',
      icon: Icons.edit,
    },
    {
      code: '03',
      label: 'Design Assets',
      value: counts.design_assets ?? 0,
      hint: `across ${counts.design_refs ?? 0} reference(s)`,
      href: '/admin/resources/design_refs',
      icon: Icons.paperclip,
    },
    {
      code: '04',
      label: 'Skill Downloads',
      value: counts.total_downloads ?? 0,
      hint: `${counts.skills ?? 0} skills / ${counts.platforms ?? 0} platforms`,
      href: '/admin/resources/skills',
      icon: Icons.download,
    },
  ];

  const quickActions = [
    { label: 'New Project', desc: 'Work or playground', href: '/admin/resources/projects/actions/new', icon: Icons.briefcase },
    { label: 'Write Article', desc: 'TinyMCE editor', href: '/admin/resources/articles/actions/new', icon: Icons.fileText },
    { label: 'Design Ref', desc: 'Multi-asset AI pack', href: '/admin/resources/design_refs/actions/new', icon: Icons.bookmark },
    { label: 'Add Skill', desc: 'SKILL.md or ZIP', href: '/admin/resources/skills/actions/new', icon: Icons.terminal },
  ];

  return (
    <div className="rey-dash">
      <div className="rey-dash-inner">
        <header className="rey-dash-header">
          <div>
            <p className="rey-eyebrow">
              <span className="rey-eyebrow-num">DASHBOARD</span> / reyhananf.web.id
            </p>
            <h1 className="rey-title">
              Workspace.{' '}
              <span className="rey-title-muted">
                {summary?.user?.name ? `${summary.user.name}.` : 'Overview.'}
              </span>
            </h1>
            <p className="rey-subtitle">
              Live status from MySQL across portfolio entries, articles, multi-asset design references, and installable skills.
            </p>
          </div>

          <div className="rey-header-actions">
            <a
              href={system.target_site || 'https://reyhananf.web.id'}
              target="_blank"
              rel="noopener noreferrer"
              className="rey-pill-btn rey-pill-secondary"
            >
              <span>View live site</span>
              {Icons.arrowUpRight}
            </a>
            <button
              type="button"
              disabled={publishing}
              onClick={() => setConfirmPublish(true)}
              className="rey-pill-btn rey-pill-primary"
            >
              {Icons.uploadCloud}
              <span>{publishing ? 'Publishing...' : 'Publish Snapshot'}</span>
            </button>
          </div>
        </header>

        {/* Hero KPI strip */}
        <section className="rey-kpi-grid" aria-label="Key metrics">
          {kpis.map((item) => (
            <a key={item.code} href={item.href} className={`rey-kpi-card ${item.accent ? 'is-accent' : ''}`}>
              <div className="rey-stat-top">
                <span className="rey-stat-icon">{item.icon}</span>
                <span className="rey-stat-code">{item.code}</span>
              </div>
              <div className="rey-kpi-body">
                <div className="rey-kpi-value">{loading ? '-' : item.value}</div>
                <span className="rey-kpi-label">{item.label}</span>
                <span className="rey-kpi-hint">{item.hint}</span>
              </div>
            </a>
          ))}
        </section>

        {/* Quick Create Tiles */}
        <section className="rey-quick-grid" aria-label="Quick create">
          {quickActions.map((act) => (
            <a key={act.href} href={act.href} className="rey-quick-tile">
              <span className="rey-quick-icon">{act.icon}</span>
              <span className="rey-quick-tile-text">
                <strong>{act.label}</strong>
                <span>{act.desc}</span>
              </span>
              <span className="rey-quick-arrow">{Icons.plus}</span>
            </a>
          ))}
        </section>

        {/* Analytics row: Content Distribution + System Status */}
        <section className="rey-lower-grid">
          <div className="rey-panel">
            <div className="rey-panel-head rey-panel-head-row">
              <div>
                <h2 className="rey-panel-title">Content Distribution</h2>
                <p className="rey-panel-desc">Published vs draft records across every CMS collection.</p>
              </div>
              <div className="rey-legend">
                <span><i className="rey-legend-dot is-live" />Published</span>
                <span><i className="rey-legend-dot is-draft" />Draft</span>
              </div>
            </div>

            <div className="rey-dist-list">
              {DIST_ROWS.map((row) => {
                const b = breakdown[row.key] || { published: 0, draft: 0 };
                const total = Number(b.published || 0) + Number(b.draft || 0);
                const pubPct = total ? (Number(b.published || 0) / maxBucketTotal) * 100 : 0;
                const draftPct = total ? (Number(b.draft || 0) / maxBucketTotal) * 100 : 0;

                return (
                  <a key={row.key} href={row.href} className="rey-dist-row">
                    <div className="rey-dist-label">
                      <span className="rey-dist-icon">{row.icon}</span>
                      <span>{row.label}</span>
                    </div>
                    <div className="rey-dist-track" aria-hidden="true">
                      {total > 0 && (
                        <>
                          <span className="rey-dist-bar is-live" style={{ width: `${pubPct}%` }} />
                          <span className="rey-dist-bar is-draft" style={{ width: `${draftPct}%` }} />
                        </>
                      )}
                    </div>
                    <div className="rey-dist-count">
                      <strong>{total}</strong>
                      <span>{b.published} live</span>
                    </div>
                  </a>
                );
              })}
            </div>
          </div>

          <div className="rey-panel">
            <div className="rey-panel-head rey-panel-head-row">
              <div>
                <h2 className="rey-panel-title">System &amp; Sync Status</h2>
                <p className="rey-panel-desc">Live connection and deployment health.</p>
              </div>
              <span className="rey-panel-icon">{Icons.lock}</span>
            </div>

            <div className="rey-status-list">
              <div className="rey-status-row">
                <span>MySQL Database</span>
                <span className="rey-status is-live">
                  <span className="rey-status-dot" />
                  <span>Connected</span>
                </span>
              </div>
              <div className="rey-status-row">
                <span>GitHub Deploy Token</span>
                <span className={`rey-status ${system.github_configured ? 'is-live' : 'is-draft'}`}>
                  <span className="rey-status-dot" />
                  <span>{system.github_configured ? 'Configured' : 'Not set'}</span>
                </span>
              </div>
              <div className="rey-status-row">
                <span>Last Snapshot</span>
                <span className="rey-mono-text" style={{ color: 'var(--cms-muted)' }}>
                  {system.last_publish
                    ? `${system.last_publish.status} (${formatRelativeDate(system.last_publish.created_at)})`
                    : 'Never published'}
                </span>
              </div>
            </div>

            <div className="rey-system-actions">
              <a href="/api/v1/admin/export/all" className="rey-pill-btn rey-pill-primary rey-btn-sm">
                {Icons.download}
                <span>Backup All (.zip)</span>
              </a>
              <button type="button" className="rey-pill-btn rey-pill-secondary rey-btn-sm" onClick={handleCopyRegistry}>
                {Icons.copy}
                <span>Copy registry URL</span>
              </button>
              <a href="/admin/pages/changePassword" className="rey-pill-btn rey-pill-secondary rey-btn-sm">
                {Icons.lock}
                <span>Change password</span>
              </a>
            </div>
          </div>
        </section>

        {/* Bottom row: Recent Activity + Top Skills & Publish History */}
        <section className="rey-lower-grid">
          <div className="rey-panel">
            <div className="rey-panel-head rey-panel-head-row" style={{ flexWrap: 'wrap' }}>
              <div>
                <h2 className="rey-panel-title">Recent Content Activity</h2>
                <p className="rey-panel-desc">Latest updated items across your workspace.</p>
              </div>
              <div className="rey-filter-tabs" role="tablist" aria-label="Filter recent items">
                {ACTIVITY_TABS.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    role="tab"
                    aria-selected={activityTab === t.value}
                    className={`rey-filter-tab ${activityTab === t.value ? 'is-active' : ''}`}
                    onClick={() => setActivityTab(t.value)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredActivity.length ? (
              <div>
                {filteredActivity.map((item) => (
                  <div key={`${item.resource}-${item.id}`} className="rey-log-row">
                    <div className="rey-cell-main" style={{ minWidth: 0 }}>
                      {item.resource !== 'skills' && (
                        <a href={`/admin/resources/${item.resource}/records/${item.id}/show`} className="rey-thumb" style={{ width: '50px', height: '36px' }}>
                          {item.thumb ? <img src={item.thumb} alt="" /> : Icons.image}
                        </a>
                      )}
                      <div className="rey-activity-left">
                        <a
                          href={`/admin/resources/${item.resource}/records/${item.id}/show`}
                          className="rey-activity-title"
                        >
                          {item.title}
                        </a>
                        <span className="rey-activity-sub">
                          {item.label}
                          {item.asset_count ? ` · ${item.asset_count} file(s)` : ''}
                          {typeof item.downloads === 'number' ? ` · ${item.downloads} dl` : ''}
                          {' · '}
                          {formatRelativeDate(item.updated_at)}
                        </span>
                      </div>
                    </div>

                    <div className="rey-row-actions">
                      <span className={`rey-status ${item.status === 'published' ? 'is-live' : 'is-draft'}`}>
                        <span className="rey-status-dot" />
                        <span>{item.status === 'published' ? 'Published' : 'Draft'}</span>
                      </span>
                      {item.resource === 'design_refs' && (
                        <>
                          <button
                            type="button"
                            className="rey-icon-btn"
                            title="Copy for AI"
                            onClick={() => handleOpenAiBundle(item.id, item.title)}
                          >
                            {Icons.code}
                          </button>
                          <a
                            href={`/api/v1/admin/design-refs/${item.id}/download`}
                            className="rey-icon-btn"
                            title="Download ZIP pack"
                          >
                            {Icons.download}
                          </a>
                        </>
                      )}
                      <a
                        href={`/admin/resources/${item.resource}/records/${item.id}/edit`}
                        className="rey-icon-btn"
                        title="Edit"
                      >
                        {Icons.edit}
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rey-empty">
                {loading ? 'Loading workspace activity...' : 'No records in this category yet.'}
              </div>
            )}
          </div>

          <div className="rey-form-side">
            <div className="rey-panel">
              <div className="rey-panel-head rey-panel-head-row">
                <div>
                  <h2 className="rey-panel-title">Top Skills</h2>
                  <p className="rey-panel-desc">Ranked by registry downloads.</p>
                </div>
                <span className="rey-panel-icon">{Icons.terminal}</span>
              </div>

              {topSkills.length ? (
                <div className="rey-status-list">
                  {topSkills.map((sk, idx) => (
                    <a
                      key={sk.id}
                      href={`/admin/resources/skills/records/${sk.id}/show`}
                      className="rey-rank-row"
                    >
                      <span className="rey-rank-num">{String(idx + 1).padStart(2, '0')}</span>
                      <span className="rey-rank-name">{sk.name}</span>
                      <span className="rey-mono-pill">{sk.download_count ?? 0} dl</span>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="rey-empty" style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'flex-start' }}>
                  <span>No skills published yet.</span>
                  <a href="/admin/resources/skills/actions/new" className="rey-inline-link">
                    Add your first skill
                  </a>
                </div>
              )}
            </div>

            <div className="rey-panel">
              <div className="rey-panel-head rey-panel-head-row">
                <div>
                  <h2 className="rey-panel-title">Publish History</h2>
                  <p className="rey-panel-desc">Recent GitHub Actions triggers.</p>
                </div>
                <span className="rey-panel-icon">{Icons.clock}</span>
              </div>

              {summary?.recent_publishes?.length ? (
                <div>
                  {summary.recent_publishes.slice(0, 4).map((log) => (
                    <div key={log.id} className="rey-log-row">
                      <span>
                        <span
                          className={`rey-log-status ${
                            log.status === 'triggered' ? 'rey-log-ok' : 'rey-log-err'
                          }`}
                        >
                          {log.status}
                        </span>
                        {log.message}
                      </span>
                      <span className="rey-log-time">
                        {formatRelativeDate(log.created_at)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rey-empty">
                  No publish runs recorded yet.
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      <ConfirmModal
        open={confirmPublish}
        loading={publishing}
        title="Publish snapshot to GitHub Pages?"
        description="Triggers GitHub Actions to rebuild reyhananf.web.id using all currently published projects, articles, design references, and skills."
        confirmLabel="Trigger publish"
        onConfirm={handlePublish}
        onCancel={() => setConfirmPublish(false)}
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

export default PublishDashboard;
