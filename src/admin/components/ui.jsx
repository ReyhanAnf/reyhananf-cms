import React, { useCallback, useEffect, useState } from 'react';

export const Icon = ({ children, size = 16 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const Icons = {
  briefcase: (
    <Icon>
      <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
      <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
    </Icon>
  ),
  flask: (
    <Icon>
      <path d="M9 3h6" />
      <path d="M10 3v6.5L4.5 19a2 2 0 0 0 1.75 3h11.5a2 2 0 0 0 1.75-3L14 9.5V3" />
    </Icon>
  ),
  fileText: (
    <Icon>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </Icon>
  ),
  bookmark: (
    <Icon>
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </Icon>
  ),
  terminal: (
    <Icon>
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" y1="19" x2="20" y2="19" />
    </Icon>
  ),
  download: (
    <Icon size={15}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </Icon>
  ),
  arrowUpRight: (
    <Icon size={15}>
      <line x1="7" y1="17" x2="17" y2="7" />
      <polyline points="7 7 17 7 17 17" />
    </Icon>
  ),
  arrowLeft: (
    <Icon size={14}>
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </Icon>
  ),
  uploadCloud: (
    <Icon size={15}>
      <polyline points="16 16 12 12 8 16" />
      <line x1="12" y1="12" x2="12" y2="21" />
      <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3" />
    </Icon>
  ),
  plus: (
    <Icon size={15}>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </Icon>
  ),
  clock: (
    <Icon size={16}>
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </Icon>
  ),
  lock: (
    <Icon size={15}>
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </Icon>
  ),
  search: (
    <Icon size={15}>
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </Icon>
  ),
  eye: (
    <Icon size={15}>
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </Icon>
  ),
  edit: (
    <Icon size={15}>
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </Icon>
  ),
  trash: (
    <Icon size={15}>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </Icon>
  ),
  copy: (
    <Icon size={15}>
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </Icon>
  ),
  code: (
    <Icon size={15}>
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </Icon>
  ),
  image: (
    <Icon size={18}>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <polyline points="21 15 16 10 5 21" />
    </Icon>
  ),
  paperclip: (
    <Icon size={15}>
      <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </Icon>
  ),
  check: (
    <Icon size={15}>
      <polyline points="20 6 9 17 4 12" />
    </Icon>
  ),
  alertCircle: (
    <Icon size={16}>
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </Icon>
  ),
  x: (
    <Icon size={16}>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </Icon>
  ),
  star: (
    <Icon size={14}>
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </Icon>
  ),
};

export function parseTags(raw) {
  if (Array.isArray(raw)) return raw.map(String).map((s) => s.trim()).filter(Boolean);
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed.map(String).map((s) => s.trim()).filter(Boolean) : [];
      } catch {
        return [];
      }
    }
    return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

export function extractFlatArray(params, key) {
  if (!params) return [];
  const direct = params[key];
  if (direct !== undefined && direct !== null) return parseTags(direct);
  const flatKeys = Object.keys(params)
    .filter((k) => k.startsWith(`${key}.`))
    .sort((a, b) => Number(a.split('.')[1]) - Number(b.split('.')[1]));
  if (flatKeys.length) return parseTags(flatKeys.map((k) => params[k]));
  return [];
}

export function parseAttachments(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.filter((item) => item && typeof item === 'object');
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item === 'object') : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function extractFlatAttachments(params, key = 'attachments') {
  if (!params) return [];
  const raw = params[key];
  if (raw !== undefined && raw !== null && typeof raw === 'string') {
    return parseAttachments(raw);
  }
  if (Array.isArray(raw)) {
    return parseAttachments(raw);
  }
  const byIdx = {};
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escaped}\\.(\\d+)\\.(.+)$`);
  for (const k of Object.keys(params)) {
    const m = k.match(re);
    if (!m) continue;
    const idx = Number(m[1]);
    byIdx[idx] = byIdx[idx] || {};
    byIdx[idx][m[2]] = params[k];
  }
  return Object.keys(byIdx)
    .map(Number)
    .sort((a, b) => a - b)
    .map((idx) => byIdx[idx]);
}

export function getImageUrl(value, folder = 'uploads') {
  if (!value) return '';
  const str = String(value).trim();
  if (!str) return '';
  if (str.startsWith('http://') || str.startsWith('https://') || str.startsWith('/')) return str;
  return `/${folder}/${str}`;
}

export function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (!num) return '0 B';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeDate(input) {
  if (!input) return '-';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function extractApiError(err, fallback = 'Something went wrong. Please try again.') {
  if (!err) return fallback;
  const respData = err.response?.data;
  if (respData?.record?.errors && typeof respData.record.errors === 'object') {
    const entries = Object.entries(respData.record.errors)
      .map(([k, v]) => `${k}: ${v?.message || 'invalid'}`);
    if (entries.length) return entries.join(' | ');
  }
  if (respData?.notice?.message) return String(respData.notice.message);
  if (typeof respData?.error === 'string' && respData.error.trim()) return respData.error;
  if (typeof respData?.message === 'string' && respData.message.trim()) return respData.message;
  const msg = err instanceof Error ? err.message : String(err);
  if (/failed to fetch|networkerror|network error/i.test(msg)) {
    return 'Cannot reach CMS server. Make sure npm run dev is running and try again.';
  }
  if (/status code 500/i.test(msg)) {
    return 'Server error while saving (500). Check the terminal log for details.';
  }
  if (/status code 401/i.test(msg)) {
    return 'Your session expired. Please sign in again.';
  }
  return msg || fallback;
}

export function useToast() {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback((message, type = 'info', title = '') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type, title }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, type === 'error' ? 5200 : 3400);
  }, []);

  return { toasts, push, dismiss };
}

export const ToastStack = ({ toasts, onDismiss }) => {
  if (!toasts?.length) return null;
  return (
    <div className="rey-toast-stack" role="region" aria-label="Notifications" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`rey-toast rey-toast-${t.type || 'info'}`}>
          <span className="rey-toast-icon">
            {t.type === 'success' ? Icons.check : t.type === 'error' ? Icons.alertCircle : Icons.bookmark}
          </span>
          <div className="rey-toast-body">
            {t.title && <strong className="rey-toast-title">{t.title}</strong>}
            <span className="rey-toast-msg">{t.message}</span>
          </div>
          <button
            type="button"
            className="rey-toast-close"
            aria-label="Close notification"
            onClick={() => onDismiss(t.id)}
          >
            {Icons.x}
          </button>
        </div>
      ))}
    </div>
  );
};

export const ConfirmModal = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !loading) onCancel?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;
  return (
    <div className="rey-modal-backdrop" onClick={() => !loading && onCancel?.()}>
      <div
        className="rey-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="rey-confirm-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rey-modal-head">
          <div className={`rey-modal-icon ${danger ? 'is-danger' : ''}`}>
            {danger ? Icons.trash : Icons.alertCircle}
          </div>
          <button
            type="button"
            className="rey-icon-btn"
            aria-label="Close modal"
            disabled={loading}
            onClick={onCancel}
          >
            {Icons.x}
          </button>
        </div>
        <h2 id="rey-confirm-title" className="rey-modal-title">{title}</h2>
        {description && <p className="rey-modal-desc">{description}</p>}
        <div className="rey-modal-actions">
          <button
            type="button"
            className="rey-pill-btn rey-pill-secondary"
            disabled={loading}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`rey-pill-btn ${danger ? 'rey-pill-danger' : 'rey-pill-primary'}`}
            disabled={loading}
            onClick={onConfirm}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const TextPreviewModal = ({ open, title, subtitle, text, downloadHref, onCopy, onClose }) => {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="rey-modal-backdrop" onClick={onClose}>
      <div
        className="rey-modal-card rey-modal-wide"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rey-modal-head">
          <div>
            <h2 className="rey-modal-title" style={{ margin: 0 }}>{title}</h2>
            {subtitle && <p className="rey-modal-desc" style={{ marginTop: '4px' }}>{subtitle}</p>}
          </div>
          <button type="button" className="rey-icon-btn" aria-label="Close modal" onClick={onClose}>
            {Icons.x}
          </button>
        </div>
        <pre className="rey-modal-code">{text}</pre>
        <div className="rey-modal-actions">
          {downloadHref && (
            <a href={downloadHref} className="rey-pill-btn rey-pill-secondary">
              {Icons.download}
              <span>Download ZIP pack</span>
            </a>
          )}
          <button type="button" className="rey-pill-btn rey-pill-primary" onClick={onCopy}>
            {Icons.copy}
            <span>Copy for AI</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const LightboxModal = ({ src, alt, caption, onClose }) => {
  useEffect(() => {
    if (!src) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [src, onClose]);

  if (!src) return null;
  return (
    <div className="rey-modal-backdrop is-dark" onClick={onClose}>
      <div className="rey-lightbox" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="rey-lightbox-close" aria-label="Close preview" onClick={onClose}>
          {Icons.x}
        </button>
        <img src={src} alt={alt || 'Preview'} />
        {caption && <p className="rey-lightbox-caption">{caption}</p>}
      </div>
    </div>
  );
};
