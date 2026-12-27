import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from './ui';

const QUICK_COMMANDS = [
  { type: 'Go to', title: 'Dashboard', href: '/admin' },
  { type: 'Create', title: 'New Project or Playground', href: '/admin/resources/projects/actions/new' },
  { type: 'Create', title: 'Write New Article', href: '/admin/resources/articles/actions/new' },
  { type: 'Create', title: 'Save Design Reference', href: '/admin/resources/design_refs/actions/new' },
  { type: 'Create', title: 'Add Installable Skill', href: '/admin/resources/skills/actions/new' },
  { type: 'Tool', title: 'Idea Vault (Video / Content Planner)', href: '/admin/pages/ideas' },
  { type: 'Tool', title: 'Prompt & Snippet Vault', href: '/admin/pages/vault' },
  { type: 'Tool', title: 'Link Shortener & QR Generator', href: '/admin/pages/shortLinks' },
  { type: 'Tool', title: 'Analytics (Clicks & Downloads)', href: '/admin/pages/analytics' },
  { type: 'Settings', title: 'Portfolio Profile & Experience', href: '/admin/pages/profile' },
  { type: 'Settings', title: 'Change Password', href: '/admin/pages/changePassword' },
  { type: 'Action', title: 'Download Full Backup (.zip)', href: '/api/v1/admin/export/all' },
];

const CommandPalette = ({ open, onClose }) => {
  const [queryText, setQueryText] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setQueryText('');
    setResults([]);
    setActiveIndex(0);
    window.setTimeout(() => inputRef.current?.focus(), 20);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const q = queryText.trim();
    if (!q) {
      setResults([]);
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/admin/search?q=${encodeURIComponent(q)}`, {
          credentials: 'include',
        });
        const data = await res.json();
        if (!cancelled && res.ok) {
          setResults(Array.isArray(data.results) ? data.results : []);
          setActiveIndex(0);
        }
      } catch {
        // ignore transient search errors
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, queryText]);

  const items = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const filteredCmds = q
      ? QUICK_COMMANDS.filter((c) => `${c.type} ${c.title}`.toLowerCase().includes(q))
      : QUICK_COMMANDS;
    return q ? [...results, ...filteredCmds] : filteredCmds;
  }, [queryText, results]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        window.location.href = items[activeIndex].href;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, items, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div className="rey-modal-backdrop" onClick={onClose}>
      <div
        className="rey-cmd-card"
        role="dialog"
        aria-modal="true"
        aria-label="Global search and command palette"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="rey-cmd-head">
          <span className="rey-cmd-icon">{Icons.search}</span>
          <input
            ref={inputRef}
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search projects, articles, skills, design refs, short links, or commands..."
            className="rey-cmd-input"
          />
          <kbd className="rey-kbd">Esc</kbd>
        </div>

        <div className="rey-cmd-list">
          {loading && <div className="rey-cmd-empty">Searching MySQL...</div>}
          {!loading && items.length === 0 && (
            <div className="rey-cmd-empty">No matching records or commands.</div>
          )}
          {!loading &&
            items.map((item, idx) => (
              <a
                key={`${item.href}-${idx}`}
                href={item.href}
                className={`rey-cmd-item ${idx === activeIndex ? 'is-active' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
              >
                <div className="rey-cmd-item-left">
                  <span className="rey-cmd-type">{item.type}</span>
                  <div className="rey-cmd-item-text">
                    <strong>{item.title}</strong>
                    {item.subtitle && <span>{item.subtitle}</span>}
                  </div>
                </div>
                <span className="rey-cmd-arrow">{Icons.arrowUpRight}</span>
              </a>
            ))}
        </div>

        <div className="rey-cmd-foot">
          <span>Use arrow keys to navigate, Enter to open</span>
          <span>Ctrl+K anywhere</span>
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
