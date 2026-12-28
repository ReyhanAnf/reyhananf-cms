import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import CommandPalette from './CommandPalette';
import { Icons } from './ui';

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard', href: '/admin', match: (p) => p === '/admin' || p === '/admin/', customIcon: 'grid' },
      { label: 'Analytics', href: '/admin/pages/analytics', match: (p) => p.startsWith('/admin/pages/analytics'), customIcon: 'chart' },
    ],
  },
  {
    label: 'Portfolio',
    items: [
      { label: 'Projects', href: '/admin/resources/projects', match: (p) => p.startsWith('/admin/resources/projects'), icon: Icons.briefcase },
      { label: 'Profile Settings', href: '/admin/pages/profile', match: (p) => p.startsWith('/admin/pages/profile'), customIcon: 'user' },
    ],
  },
  {
    label: 'Content',
    items: [
      { label: 'Articles', href: '/admin/resources/articles', match: (p) => p.startsWith('/admin/resources/articles'), icon: Icons.fileText },
      { label: 'Design Refs', href: '/admin/resources/design_refs', match: (p) => p.startsWith('/admin/resources/design_refs'), icon: Icons.bookmark },
      { label: 'Idea Vault', href: '/admin/pages/ideas', match: (p) => p.startsWith('/admin/pages/ideas'), icon: Icons.star },
      { label: 'Spec Studio', href: '/admin/pages/specs', match: (p) => p.startsWith('/admin/pages/specs'), customIcon: 'layers' },
      { label: 'Prompt Vault', href: '/admin/pages/vault', match: (p) => p.startsWith('/admin/pages/vault'), icon: Icons.code },
      { label: 'Link Shortener', href: '/admin/pages/shortLinks', match: (p) => p.startsWith('/admin/pages/shortLinks'), icon: Icons.arrowUpRight },
    ],
  },
  {
    label: 'Skills',
    items: [
      { label: 'Skills', href: '/admin/resources/skills', match: (p) => p === '/admin/resources/skills' || p.startsWith('/admin/resources/skills/'), icon: Icons.terminal },
      { label: 'Skill Platforms', href: '/admin/resources/skill_platforms', match: (p) => p.startsWith('/admin/resources/skill_platforms'), icon: Icons.code },
      { label: 'Platform Map', href: '/admin/resources/skill_platform_map', match: (p) => p.startsWith('/admin/resources/skill_platform_map'), icon: Icons.paperclip },
    ],
  },
  {
    label: 'System',
    items: [
      { label: 'Publish Logs', href: '/admin/resources/publish_logs', match: (p) => p.startsWith('/admin/resources/publish_logs'), icon: Icons.clock },
      { label: 'Change Password', href: '/admin/pages/changePassword', match: (p) => p.startsWith('/admin/pages/changePassword'), icon: Icons.lock },
    ],
  },
];

const HomeGridIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);

const ChartIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="18" y1="20" x2="18" y2="10" />
    <line x1="12" y1="20" x2="12" y2="4" />
    <line x1="6" y1="20" x2="6" y2="14" />
  </svg>
);

const UserIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

const LayersIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polygon points="12 2 2 7 12 12 22 7 12 2" />
    <polyline points="2 12 12 17 22 12" />
    <polyline points="2 17 12 22 22 17" />
  </svg>
);

const SidebarNav = (props) => {
  const { isVisible } = props;
  const location = useLocation();
  const pathname = location.pathname || '/admin';
  const [cmdOpen, setCmdOpen] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <aside
        data-css="sidebar"
        className={`rey-sidebar ${isVisible ? 'visible' : 'hidden'}`}
        aria-label="Admin navigation"
      >
        <a href="/admin" className="rey-sidebar-brand">
          <img src="/brand/logo.svg" alt="reyhananf" />
          <div className="rey-sidebar-brand-text">
            <strong>reyhananf</strong>
            <span>CMS &amp; Skills</span>
          </div>
        </a>

        <div style={{ padding: '12px 12px 0' }}>
          <button
            type="button"
            className="rey-cmd-trigger"
            onClick={() => setCmdOpen(true)}
            aria-label="Open global search"
          >
            <span className="rey-cmd-trigger-left">
              {Icons.search}
              <span>Quick search...</span>
            </span>
            <kbd className="rey-kbd">Ctrl K</kbd>
          </button>
        </div>

        <nav className="rey-sidebar-nav">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="rey-nav-group">
              <span className="rey-nav-label">{group.label}</span>
              {group.items.map((item) => {
                const active = item.match(pathname);
                return (
                  <a
                    key={item.href}
                    href={item.href}
                    className={`rey-nav-item ${active ? 'is-active' : ''}`}
                    aria-current={active ? 'page' : undefined}
                  >
                    <span className="rey-nav-icon">
                      {item.customIcon === 'grid' ? (
                        <HomeGridIcon />
                      ) : item.customIcon === 'chart' ? (
                        <ChartIcon />
                      ) : item.customIcon === 'user' ? (
                        <UserIcon />
                      ) : item.customIcon === 'layers' ? (
                        <LayersIcon />
                      ) : (
                        item.icon
                      )}
                    </span>
                    <span>{item.label}</span>
                  </a>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="rey-sidebar-footer">
          <a href="/api/v1/admin/export/all" className="rey-nav-item rey-nav-export">
            <span className="rey-nav-icon">{Icons.download}</span>
            <span>Backup All (.zip)</span>
          </a>
          <a href="/admin/logout" className="rey-nav-item rey-nav-logout">
            <span className="rey-nav-icon">{Icons.arrowLeft}</span>
            <span>Sign out</span>
          </a>
        </div>
      </aside>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </>
  );
};

export default SidebarNav;
