import React, { useEffect, useMemo, useState } from 'react';
import { Icons, ToastStack, extractApiError, useToast } from './ui';

const AnalyticsPage = () => {
  const { toasts, push, dismiss } = useToast();
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/v1/admin/analytics?days=${days}`, { credentials: 'include' })
      .then((r) => r.json())
      .then((json) => {
        if (json.error) throw new Error(json.error);
        setData(json);
      })
      .catch((err) => push(extractApiError(err, 'Failed to load analytics'), 'error'))
      .finally(() => setLoading(false));
  }, [days, push]);

  const timeline = data?.timeline || [];
  const totals = data?.totals || {};
  const maxVal = useMemo(() => {
    let m = 1;
    for (const pt of timeline) {
      m = Math.max(m, (pt.clicks || 0) + (pt.downloads || 0));
    }
    return m;
  }, [timeline]);

  const totalDevices = (data?.devices || []).reduce((s, d) => s + Number(d.cnt || 0), 0) || 1;

  return (
    <div className="rey-dash">
      <div className="rey-dash-inner">
        <header className="rey-dash-header">
          <div>
            <a href="/admin" className="rey-back-link">
              {Icons.arrowLeft}
              <span>Back to Dashboard</span>
            </a>
            <p className="rey-eyebrow">
              <span className="rey-eyebrow-num">ANALYTICS</span> / privacy-friendly
            </p>
            <h1 className="rey-title">
              Analytics. <span className="rey-title-muted">No raw IPs, no bloat.</span>
            </h1>
            <p className="rey-subtitle">
              Lightweight click and skill download trends logged directly inside MySQL.
            </p>
          </div>
          <div className="rey-header-actions">
            <div className="rey-filter-tabs" role="tablist" aria-label="Time window">
              {[7, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  role="tab"
                  aria-selected={days === d}
                  className={`rey-filter-tab ${days === d ? 'is-active' : ''}`}
                  onClick={() => setDays(d)}
                >
                  Last {d} days
                </button>
              ))}
            </div>
          </div>
        </header>

        <section className="rey-kpi-grid">
          <div className="rey-kpi-card is-accent">
            <div className="rey-stat-top">
              <span className="rey-stat-icon">{Icons.arrowUpRight}</span>
              <span className="rey-stat-code">01</span>
            </div>
            <div className="rey-kpi-body">
              <div className="rey-kpi-value">{loading ? '-' : totals.clicks_period ?? 0}</div>
              <span className="rey-kpi-label">Link Clicks ({days}d)</span>
              <span className="rey-kpi-hint">{totals.clicks_total ?? 0} all-time</span>
            </div>
          </div>
          <div className="rey-kpi-card">
            <div className="rey-stat-top">
              <span className="rey-stat-icon">{Icons.download}</span>
              <span className="rey-stat-code">02</span>
            </div>
            <div className="rey-kpi-body">
              <div className="rey-kpi-value">{loading ? '-' : totals.downloads_period ?? 0}</div>
              <span className="rey-kpi-label">Skill Downloads ({days}d)</span>
              <span className="rey-kpi-hint">{totals.downloads_total ?? 0} all-time</span>
            </div>
          </div>
        </section>

        <section className="rey-panel" style={{ marginTop: '20px' }}>
          <div className="rey-panel-head rey-panel-head-row">
            <div>
              <h2 className="rey-panel-title">Daily Activity ({days} Days)</h2>
              <p className="rey-panel-desc">Short link clicks and skill downloads per day.</p>
            </div>
            <div className="rey-legend">
              <span><i className="rey-legend-dot is-live" />Link Clicks</span>
              <span><i className="rey-legend-dot is-draft" style={{ backgroundColor: '#10151e' }} />Skill Downloads</span>
            </div>
          </div>

          <div className="rey-chart-wrap">
            {timeline.map((pt) => {
              const clickPct = ((pt.clicks || 0) / maxVal) * 100;
              const dlPct = ((pt.downloads || 0) / maxVal) * 100;
              return (
                <div key={pt.day} className="rey-chart-col" title={`${pt.label}: ${pt.clicks} clicks, ${pt.downloads} downloads`}>
                  <div className="rey-chart-bar-area">
                    {pt.downloads > 0 && (
                      <div className="rey-chart-bar is-dl" style={{ height: `${Math.max(dlPct, 6)}%` }} />
                    )}
                    {pt.clicks > 0 && (
                      <div className="rey-chart-bar is-click" style={{ height: `${Math.max(clickPct, 6)}%` }} />
                    )}
                  </div>
                  <span className="rey-chart-label">
                    {days === 30 ? pt.day.slice(8) : pt.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rey-lower-grid">
          <div className="rey-panel">
            <div className="rey-panel-head">
              <h2 className="rey-panel-title">Top Short Links</h2>
              <p className="rey-panel-desc">Most clicked redirects.</p>
            </div>
            {data?.top_links?.length ? (
              <div className="rey-status-list">
                {data.top_links.map((l) => (
                  <a key={l.id} href="/admin/pages/shortLinks" className="rey-rank-row">
                    <span className="rey-mono-pill">/s/{l.code}</span>
                    <span className="rey-rank-name">{l.title || l.target_url}</span>
                    <span className="rey-mono-num">{l.clicks}</span>
                  </a>
                ))}
              </div>
            ) : (
              <div className="rey-empty">No short links created yet.</div>
            )}
          </div>

          <div className="rey-panel">
            <div className="rey-panel-head">
              <h2 className="rey-panel-title">Top Skills</h2>
              <p className="rey-panel-desc">Most downloaded packs.</p>
            </div>
            {data?.top_skills?.length ? (
              <div className="rey-status-list">
                {data.top_skills.map((sk) => (
                  <a key={sk.id} href={`/admin/resources/skills/records/${sk.id}/show`} className="rey-rank-row">
                    <span className="rey-rank-name">{sk.name}</span>
                    <span className="rey-mono-pill">v{sk.version}</span>
                    <span className="rey-mono-num">{sk.download_count} dl</span>
                  </a>
                ))}
              </div>
            ) : (
              <div className="rey-empty">No skills recorded yet.</div>
            )}
          </div>
        </section>

        <section className="rey-lower-grid">
          <div className="rey-panel">
            <div className="rey-panel-head">
              <h2 className="rey-panel-title">Device Breakdown ({days}d)</h2>
            </div>
            {data?.devices?.length ? (
              <div className="rey-dist-list">
                {data.devices.map((d) => (
                  <div key={d.device_type} className="rey-dist-row" style={{ gridTemplateColumns: '100px 1fr 56px' }}>
                    <span style={{ textTransform: 'capitalize', fontWeight: 500, fontSize: '13px' }}>{d.device_type}</span>
                    <div className="rey-dist-track">
                      <span className="rey-dist-bar is-live" style={{ width: `${(Number(d.cnt) / totalDevices) * 100}%` }} />
                    </div>
                    <strong className="rey-mono-num" style={{ textAlign: 'right' }}>{d.cnt}</strong>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rey-empty">No events logged in this period yet.</div>
            )}
          </div>

          <div className="rey-panel">
            <div className="rey-panel-head">
              <h2 className="rey-panel-title">Top Referrers ({days}d)</h2>
            </div>
            {data?.referrers?.length ? (
              <div className="rey-status-list">
                {data.referrers.map((r) => (
                  <div key={r.referrer_host} className="rey-status-row">
                    <span className="rey-mono-text">{r.referrer_host}</span>
                    <strong className="rey-mono-num">{r.cnt}</strong>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rey-empty">No referrer data yet.</div>
            )}
          </div>
        </section>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
};

export default AnalyticsPage;
