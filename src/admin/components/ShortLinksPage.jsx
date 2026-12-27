import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ConfirmModal,
  Icons,
  ToastStack,
  extractApiError,
  formatRelativeDate,
  useToast,
} from './ui';

const LinkIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </svg>
);

const QrIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <rect x="14" y="14" width="3" height="3" />
    <path d="M21 14v3h-3" />
    <path d="M14 21h3" />
    <path d="M21 21h.01" />
  </svg>
);

const QR_STYLE_OPTIONS = [
  { key: 'cobalt', label: 'Cobalt (Site)' },
  { key: 'obsidian', label: 'Obsidian' },
  { key: 'dark', label: 'Dark' },
];

const QrModal = ({ open, link, onCopyUrl, onToast, onClose }) => {
  const [theme, setTheme] = useState('cobalt');
  const [downloadingPng, setDownloadingPng] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !link) return null;

  const svgPreviewUrl = `/api/v1/admin/short-links/${link.id}/qr.svg?theme=${theme}`;
  const svgDownloadUrl = `/api/v1/admin/short-links/${link.id}/qr.svg?theme=${theme}&download=1`;

  const renderPngBlob = async () => {
    const res = await fetch(svgPreviewUrl, { credentials: 'include' });
    if (!res.ok) throw new Error('Failed to load QR SVG');
    const svgText = await res.text();
    const svgBlob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const objUrl = URL.createObjectURL(svgBlob);
    try {
      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = objUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = 1024;
      canvas.height = 1024;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, 1024, 1024);
      return await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))), 'image/png');
      });
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  };

  const handleDownloadPng = async () => {
    setDownloadingPng(true);
    try {
      const blob = await renderPngBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `qr-${link.code}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast?.(`Downloaded qr-${link.code}.png (1024x1024).`, 'success', 'PNG ready');
    } catch (err) {
      onToast?.(extractApiError(err, 'Failed to export PNG'), 'error');
    } finally {
      setDownloadingPng(false);
    }
  };

  const handleCopyPng = async () => {
    try {
      const blob = await renderPngBlob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      onToast?.('QR image copied to clipboard.', 'success', 'Copied PNG');
    } catch {
      onToast?.('Browser blocked image clipboard. Use Download PNG instead.', 'error');
    }
  };

  return (
    <div className="rey-modal-backdrop" onClick={onClose}>
      <div
        className="rey-modal-card"
        style={{ width: 'min(440px, 100%)' }}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rey-modal-head">
          <div>
            <h2 className="rey-modal-title" style={{ margin: 0 }}>QR Code</h2>
            <p className="rey-modal-desc" style={{ marginTop: '4px', fontFamily: 'var(--cms-font-mono)', fontSize: '12px' }}>
              {link.short_url}
            </p>
          </div>
          <button type="button" className="rey-icon-btn" aria-label="Close QR modal" onClick={onClose}>
            {Icons.x}
          </button>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', marginTop: '18px' }}>
          <img
            src={svgPreviewUrl}
            alt={`QR code for ${link.short_url}`}
            style={{ width: '256px', height: '256px', borderRadius: '18px', display: 'block' }}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', marginTop: '16px' }}>
          <div className="rey-filter-tabs" role="group" aria-label="QR color theme">
            {QR_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={`rey-filter-tab ${theme === opt.key ? 'is-active' : ''}`}
                onClick={() => setTheme(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rey-modal-actions" style={{ justifyContent: 'center', marginTop: '18px' }}>
          <button type="button" className="rey-pill-btn rey-pill-secondary rey-btn-sm" onClick={() => onCopyUrl(link.short_url)}>
            {Icons.copy}
            <span>Copy URL</span>
          </button>
          <button type="button" className="rey-pill-btn rey-pill-secondary rey-btn-sm" onClick={handleCopyPng}>
            {Icons.image}
            <span>Copy PNG</span>
          </button>
          <a href={svgDownloadUrl} className="rey-pill-btn rey-pill-secondary rey-btn-sm">
            {Icons.download}
            <span>SVG</span>
          </a>
          <button
            type="button"
            disabled={downloadingPng}
            className="rey-pill-btn rey-pill-primary rey-btn-sm"
            onClick={handleDownloadPng}
          >
            {Icons.download}
            <span>{downloadingPng ? 'Saving...' : 'PNG'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

const EditLinkModal = ({ open, prefix, link, onSave, onCancel, saving }) => {
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [status, setStatus] = useState('active');
  const [expiresAt, setExpiresAt] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open || !link) return;
    setCode(link.code || '');
    setTitle(link.title || '');
    setTargetUrl(link.target_url || '');
    setStatus(link.status || 'active');
    setExpiresAt(link.expires_at ? String(link.expires_at).slice(0, 16) : '');
    setNotes(link.notes || '');
  }, [open, link]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !saving) onCancel?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onCancel]);

  if (!open || !link) return null;

  return (
    <div className="rey-modal-backdrop" onClick={() => !saving && onCancel?.()}>
      <div
        className="rey-modal-card rey-modal-wide"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rey-modal-head">
          <div>
            <h2 className="rey-modal-title" style={{ margin: 0 }}>Edit Short Link</h2>
            <p className="rey-modal-desc" style={{ marginTop: '4px' }}>
              Changes take effect immediately on redirects.
            </p>
          </div>
          <button type="button" className="rey-icon-btn" onClick={onCancel} disabled={saving}>
            {Icons.x}
          </button>
        </div>

        <form
          style={{ marginTop: '18px', display: 'flex', flexDirection: 'column', gap: '14px' }}
          onSubmit={(e) => {
            e.preventDefault();
            onSave({
              id: link.id,
              code,
              title,
              target_url: targetUrl,
              status,
              expires_at: expiresAt || null,
              notes,
            });
          }}
        >
          <div className="rey-field">
            <label className="rey-label">Target URL *</label>
            <input
              type="url"
              required
              className="rey-input"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
            />
          </div>

          <div className="rey-field-row">
            <div className="rey-field">
              <label className="rey-label">Short Code *</label>
              <div className="rey-prefix-input">
                <span className="rey-prefix-text">{prefix}</span>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="rey-mono-input"
                />
              </div>
            </div>
            <div className="rey-field">
              <label className="rey-label">Label / Title</label>
              <input
                type="text"
                className="rey-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. CV Download"
              />
            </div>
          </div>

          <div className="rey-field-row">
            <div className="rey-field">
              <label className="rey-label">Status</label>
              <select className="rey-input" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
              </select>
            </div>
            <div className="rey-field">
              <label className="rey-label">Expires At (optional)</label>
              <input
                type="datetime-local"
                className="rey-input"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
              />
            </div>
          </div>

          <div className="rey-field">
            <label className="rey-label">Notes (optional)</label>
            <input
              type="text"
              className="rey-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Campaign or placement notes"
            />
          </div>

          <div className="rey-modal-actions">
            <button type="button" className="rey-pill-btn rey-pill-secondary" onClick={onCancel} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="rey-pill-btn rey-pill-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const ShortLinksPage = () => {
  const { toasts, push, dismiss } = useToast();
  const [links, setLinks] = useState([]);
  const [prefix, setPrefix] = useState('');
  const [loading, setLoading] = useState(true);
  const [queryText, setQueryText] = useState('');
  const [filter, setFilter] = useState('all');

  const [targetUrl, setTargetUrl] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [title, setTitle] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [creating, setCreating] = useState(false);

  const [editTarget, setEditTarget] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [qrTarget, setQrTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadLinks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/v1/admin/short-links', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load short links');
      setLinks(Array.isArray(data.links) ? data.links : []);
      setPrefix(data.prefix || `${window.location.origin}/s/`);
    } catch (err) {
      push(extractApiError(err, 'Failed to load short links'), 'error', 'Load error');
    } finally {
      setLoading(false);
    }
  }, [push]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  const copyShortUrl = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      push(`Copied ${url}`, 'success', 'Link copied');
    } catch {
      push('Clipboard blocked. Please copy manually.', 'error');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch('/api/v1/admin/short-links', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_url: targetUrl,
          code: customCode,
          title,
          expires_at: expiresAt || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create short link');
      setLinks((prev) => [data.link, ...prev]);
      setTargetUrl('');
      setCustomCode('');
      setTitle('');
      setExpiresAt('');
      await copyShortUrl(data.link.short_url);
    } catch (err) {
      push(extractApiError(err, 'Failed to shorten URL'), 'error', 'Create failed');
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async (payload) => {
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/v1/admin/short-links/${payload.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update short link');
      setLinks((prev) => prev.map((l) => (l.id === payload.id ? data.link : l)));
      setEditTarget(null);
      push('Short link updated.', 'success', 'Saved');
    } catch (err) {
      push(extractApiError(err, 'Failed to update short link'), 'error', 'Update failed');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleStatus = async (item) => {
    const nextStatus = item.status === 'active' ? 'paused' : 'active';
    try {
      const res = await fetch(`/api/v1/admin/short-links/${item.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update status');
      setLinks((prev) => prev.map((l) => (l.id === item.id ? data.link : l)));
      push(`Link "${item.code}" is now ${nextStatus}.`, 'info');
    } catch (err) {
      push(extractApiError(err, 'Failed to toggle status'), 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/admin/short-links/${deleteTarget.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete link');
      setLinks((prev) => prev.filter((l) => l.id !== deleteTarget.id));
      push(`Deleted "/s/${deleteTarget.code}".`, 'success', 'Removed');
      setDeleteTarget(null);
    } catch (err) {
      push(extractApiError(err, 'Failed to delete link'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return links.filter((item) => {
      if (filter === 'active' && (item.status !== 'active' || item.is_expired)) return false;
      if (filter === 'paused' && item.status !== 'paused') return false;
      if (filter === 'expired' && !item.is_expired) return false;
      if (q) {
        const hay = `${item.code} ${item.title} ${item.target_url} ${item.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [links, filter, queryText]);

  const activeCount = links.filter((l) => l.status === 'active' && !l.is_expired).length;
  const totalClicks = links.reduce((sum, l) => sum + Number(l.clicks || 0), 0);

  return (
    <div className="rey-dash">
      <div className="rey-dash-inner">
        <header className="rey-dash-header">
          <div>
            <p className="rey-eyebrow">
              <span className="rey-eyebrow-num">TOOLS</span> / short_links
            </p>
            <h1 className="rey-title">
              Link Shortener. <span className="rey-title-muted">Dynamic domain.</span>
            </h1>
            <p className="rey-subtitle">
              Active base prefix follows your current domain automatically (or set <code>SHORT_BASE_URL</code> in <code>.env</code> anytime).
            </p>
          </div>
          <div className="rey-header-actions">
            <span className="rey-mono-pill" style={{ padding: '10px 14px', borderRadius: '999px', border: '1px solid var(--cms-border)', background: 'var(--cms-surface)' }}>
              {prefix || `${window.location.origin}/s/`}
            </span>
          </div>
        </header>

        <section className="rey-kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
          <div className="rey-kpi-card is-accent">
            <div className="rey-stat-top">
              <span className="rey-stat-icon"><LinkIcon /></span>
              <span className="rey-stat-code">01</span>
            </div>
            <div className="rey-kpi-body">
              <div className="rey-kpi-value">{links.length}</div>
              <span className="rey-kpi-label">Total Links</span>
              <span className="rey-kpi-hint">saved in MySQL</span>
            </div>
          </div>
          <div className="rey-kpi-card">
            <div className="rey-stat-top">
              <span className="rey-stat-icon">{Icons.check}</span>
              <span className="rey-stat-code">02</span>
            </div>
            <div className="rey-kpi-body">
              <div className="rey-kpi-value">{activeCount}</div>
              <span className="rey-kpi-label">Active</span>
              <span className="rey-kpi-hint">redirecting live</span>
            </div>
          </div>
          <div className="rey-kpi-card">
            <div className="rey-stat-top">
              <span className="rey-stat-icon">{Icons.arrowUpRight}</span>
              <span className="rey-stat-code">03</span>
            </div>
            <div className="rey-kpi-body">
              <div className="rey-kpi-value">{totalClicks}</div>
              <span className="rey-kpi-label">Total Clicks</span>
              <span className="rey-kpi-hint">tracked via 302 redirect</span>
            </div>
          </div>
        </section>

        {/* Quick Shorten Card */}
        <form onSubmit={handleCreate} className="rey-panel rey-form-card" style={{ marginTop: '20px' }}>
          <div className="rey-card-head">
            <h2 className="rey-card-title">Create Short Link</h2>
            <span className="rey-card-meta">auto-copies after create</span>
          </div>

          <div className="rey-field-row">
            <div className="rey-field">
              <label className="rey-label" htmlFor="sl-target">Destination URL *</label>
              <input
                id="sl-target"
                type="url"
                required
                className="rey-input"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://example.com/very/long/path"
              />
            </div>
            <div className="rey-field">
              <label className="rey-label" htmlFor="sl-code">Custom Code (optional)</label>
              <div className="rey-prefix-input">
                <span className="rey-prefix-text">/s/</span>
                <input
                  id="sl-code"
                  type="text"
                  className="rey-mono-input"
                  value={customCode}
                  onChange={(e) => setCustomCode(e.target.value)}
                  placeholder="auto-random"
                />
              </div>
            </div>
          </div>

          <div className="rey-field-row">
            <div className="rey-field">
              <label className="rey-label" htmlFor="sl-title">Label / Title (optional)</label>
              <input
                id="sl-title"
                type="text"
                className="rey-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Portfolio CV 2026"
              />
            </div>
            <div className="rey-field">
              <label className="rey-label" htmlFor="sl-exp">Expires At (optional)</label>
              <input
                id="sl-exp"
                type="datetime-local"
                className="rey-input"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
              />
            </div>
          </div>

          <div className="rey-footer-actions">
            <button type="submit" disabled={creating} className="rey-pill-btn rey-pill-primary">
              {Icons.plus}
              <span>{creating ? 'Creating...' : 'Shorten Link'}</span>
            </button>
          </div>
        </form>

        {/* Short Links Table */}
        <div className="rey-panel rey-table-shell">
          <div className="rey-table-toolbar">
            <div className="rey-search-wrap">
              <span className="rey-search-icon">{Icons.search}</span>
              <input
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search code, title, or destination..."
                className="rey-search-input"
              />
            </div>

            <div className="rey-filter-tabs" role="tablist">
              {[
                { value: 'all', label: 'All' },
                { value: 'active', label: 'Active' },
                { value: 'paused', label: 'Paused' },
                { value: 'expired', label: 'Expired' },
              ].map((opt) => (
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
          </div>

          {loading ? (
            <div className="rey-table-empty"><p>Loading short links...</p></div>
          ) : filtered.length === 0 ? (
            <div className="rey-table-empty">
              <div className="rey-table-empty-icon"><LinkIcon /></div>
              <h3>No short links yet</h3>
              <p>Paste a destination URL above to generate your first dynamic short link.</p>
            </div>
          ) : (
            <div className="rey-table-scroll">
              <table className="rey-table">
                <thead>
                  <tr>
                    <th>Short URL</th>
                    <th>Destination</th>
                    <th>Clicks</th>
                    <th>Status</th>
                    <th>Updated</th>
                    <th className="is-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => {
                    const isExpired = Boolean(item.is_expired);
                    const stateClass = isExpired || item.status === 'paused' ? 'is-draft' : 'is-live';
                    const stateLabel = isExpired ? 'Expired' : item.status === 'paused' ? 'Paused' : 'Active';

                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="rey-cell-text">
                            <span className="rey-row-title" style={{ fontFamily: 'var(--cms-font-mono)', fontSize: '12.5px' }}>
                              /s/{item.code}
                            </span>
                            <span className="rey-row-sub">{item.title || item.short_url}</span>
                          </div>
                        </td>
                        <td>
                          <a
                            href={item.target_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rey-row-sub"
                            style={{ color: 'var(--cms-primary)', display: 'block', maxWidth: '300px' }}
                            title={item.target_url}
                          >
                            {item.target_url}
                          </a>
                        </td>
                        <td className="rey-mono-num">{item.clicks ?? 0}</td>
                        <td>
                          <button
                            type="button"
                            className={`rey-status ${stateClass}`}
                            style={{ border: 'none', cursor: 'pointer' }}
                            title="Click to toggle active/paused"
                            onClick={() => handleToggleStatus(item)}
                          >
                            <span className="rey-status-dot" />
                            <span>{stateLabel}</span>
                          </button>
                        </td>
                        <td className="rey-date-cell">{formatRelativeDate(item.last_clicked_at || item.updated_at)}</td>
                        <td className="is-right">
                          <div className="rey-row-actions">
                            <button
                              type="button"
                              className="rey-icon-btn"
                              title="QR Code"
                              aria-label={`Generate QR code for ${item.code}`}
                              onClick={() => setQrTarget(item)}
                            >
                              <QrIcon />
                            </button>
                            <button
                              type="button"
                              className="rey-icon-btn"
                              title="Copy short URL"
                              onClick={() => copyShortUrl(item.short_url)}
                            >
                              {Icons.copy}
                            </button>
                            <a
                              href={item.short_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rey-icon-btn"
                              title="Open redirect"
                            >
                              {Icons.arrowUpRight}
                            </a>
                            <button
                              type="button"
                              className="rey-icon-btn"
                              title="Edit"
                              onClick={() => setEditTarget(item)}
                            >
                              {Icons.edit}
                            </button>
                            <button
                              type="button"
                              className="rey-icon-btn is-danger"
                              title="Delete"
                              onClick={() => setDeleteTarget(item)}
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
        </div>
      </div>

      <QrModal
        open={Boolean(qrTarget)}
        link={qrTarget}
        onCopyUrl={copyShortUrl}
        onToast={push}
        onClose={() => setQrTarget(null)}
      />

      <EditLinkModal
        open={Boolean(editTarget)}
        prefix={prefix}
        link={editTarget}
        saving={savingEdit}
        onSave={handleSaveEdit}
        onCancel={() => setEditTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        danger
        loading={deleting}
        title={`Delete "/s/${deleteTarget?.code}"?`}
        description="This short URL will stop redirecting immediately."
        confirmLabel="Delete link"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
};

export default ShortLinksPage;
