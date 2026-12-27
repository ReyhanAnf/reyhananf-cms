import React, { useEffect, useState } from 'react';
import { Icons, ToastStack, extractApiError, useToast } from './ui';

const DEFAULT_TECH_STACK = [
  {
    id: 'production',
    eyebrow: '01 / Used in production',
    title: 'Current Project Stack',
    description:
      "So far, my shipped web projects are built in Laravel with Livewire, Vue, or Blade, organized to match each project's real needs.",
    muted: false,
    items: [
      { name: 'Laravel', role: 'Primary backend', logo: '/tech/laravel.svg', monogram: '', highlight: false },
      { name: 'PHP', role: 'Server runtime', logo: '/tech/php.png', monogram: '', highlight: false },
      { name: 'Livewire', role: 'Reactive UI', logo: '', monogram: 'LW', highlight: false },
      { name: 'Blade', role: 'Server templates', logo: '', monogram: 'BL', highlight: false },
      { name: 'Vue.js', role: 'Frontend UI', logo: '/tech/vuejs.svg', monogram: '', highlight: false },
      { name: 'Tailwind CSS', role: 'Responsive styling', logo: '/tech/tailwind.svg', monogram: '', highlight: false },
    ],
  },
  {
    id: 'tooling',
    eyebrow: '02 / Data & workflow',
    title: 'Storage & Daily Tooling',
    description: '',
    muted: false,
    items: [
      { name: 'MySQL', role: 'Relational DB', logo: '/tech/mysql.svg', monogram: '', highlight: false },
      { name: 'PostgreSQL', role: 'Relational DB', logo: '/tech/postgresql.svg', monogram: '', highlight: false },
      { name: 'Docker', role: 'Environments', logo: '/tech/docker.svg', monogram: '', highlight: false },
      { name: 'Git', role: 'Version control', logo: '/tech/git.svg', monogram: '', highlight: false },
    ],
  },
  {
    id: 'exploring',
    eyebrow: '03 / Learning & next',
    title: 'Exploring Beyond Current Stack',
    description:
      'I want to grow into Go for backend work. No production Go project yet, just steady practice alongside personal builds in React, Next.js, and Python.',
    muted: true,
    items: [
      { name: 'Go (Golang)', role: 'Learning, HackerRank Basic', logo: '/tech/go.svg', monogram: '', highlight: true },
      { name: 'React', role: 'Side builds', logo: '/tech/reactjs.svg', monogram: '', highlight: false },
      { name: 'Next.js', role: 'Portfolio & web', logo: '/tech/next.svg', monogram: '', highlight: false },
      { name: 'Python', role: 'CLI & desktop', logo: '/tech/python.svg', monogram: '', highlight: false },
      { name: 'Django', role: 'ML prototypes', logo: '/tech/django.svg', monogram: '', highlight: false },
    ],
  },
];

const ProfileSettingsPage = () => {
  const { toasts, push, dismiss } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingIdx, setUploadingIdx] = useState(null);
  const [tagDraft, setTagDraft] = useState('');
  const [form, setForm] = useState({
    full_name: '',
    role_title: '',
    headline: '',
    headline_muted: '',
    bio: '',
    location: 'Indonesia',
    availability: '',
    email: '',
    github_url: '',
    linkedin_url: '',
    resume_url: '',
    working_with: [],
    experiences: [],
    tech_stack: [],
    achievements: [],
  });

  useEffect(() => {
    fetch('/api/v1/admin/profile', { credentials: 'include' })
      .then((r) => r.json())
      .then((data) => {
        if (data?.profile) setForm((prev) => ({ ...prev, ...data.profile }));
      })
      .catch((err) => push(extractApiError(err, 'Failed to load profile'), 'error'))
      .finally(() => setLoading(false));
  }, [push]);

  const update = (key, val) => setForm((prev) => ({ ...prev, [key]: val }));

  const addTechTag = (raw) => {
    const next = String(raw || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!next.length) return;
    update('working_with', Array.from(new Set([...(form.working_with || []), ...next])));
    setTagDraft('');
  };

  const removeTechTag = (tag) => {
    update(
      'working_with',
      (form.working_with || []).filter((t) => t !== tag)
    );
  };

  const addExperience = () => {
    update('experiences', [
      ...(form.experiences || []),
      { company: '', role: '', period: '', summary: '' },
    ]);
  };

  const updateExp = (idx, field, val) => {
    update(
      'experiences',
      (form.experiences || []).map((exp, i) => (i === idx ? { ...exp, [field]: val } : exp))
    );
  };

  const removeExp = (idx) => {
    update(
      'experiences',
      (form.experiences || []).filter((_, i) => i !== idx)
    );
  };

  const loadDefaultStack = () => {
    update('tech_stack', JSON.parse(JSON.stringify(DEFAULT_TECH_STACK)));
    push('Loaded default 3-group stack. Click Save Profile to apply.', 'success', 'Defaults loaded');
  };

  const addStackGroup = () => {
    update('tech_stack', [
      ...(form.tech_stack || []),
      {
        id: `group-${Date.now()}`,
        eyebrow: `0${(form.tech_stack || []).length + 1} / Stack`,
        title: '',
        description: '',
        muted: false,
        items: [],
      },
    ]);
  };

  const updateStackGroup = (gIdx, field, val) => {
    update(
      'tech_stack',
      (form.tech_stack || []).map((g, i) => (i === gIdx ? { ...g, [field]: val } : g))
    );
  };

  const removeStackGroup = (gIdx) => {
    update(
      'tech_stack',
      (form.tech_stack || []).filter((_, i) => i !== gIdx)
    );
  };

  const addStackItem = (gIdx) => {
    update(
      'tech_stack',
      (form.tech_stack || []).map((g, i) =>
        i === gIdx
          ? {
              ...g,
              items: [...(g.items || []), { name: '', role: '', logo: '', monogram: '', highlight: false }],
            }
          : g
      )
    );
  };

  const updateStackItem = (gIdx, itemIdx, field, val) => {
    update(
      'tech_stack',
      (form.tech_stack || []).map((g, i) =>
        i === gIdx
          ? {
              ...g,
              items: (g.items || []).map((item, j) => (j === itemIdx ? { ...item, [field]: val } : item)),
            }
          : g
      )
    );
  };

  const removeStackItem = (gIdx, itemIdx) => {
    update(
      'tech_stack',
      (form.tech_stack || []).map((g, i) =>
        i === gIdx ? { ...g, items: (g.items || []).filter((_, j) => j !== itemIdx) } : g
      )
    );
  };

  const addAchievement = () => {
    update('achievements', [
      ...(form.achievements || []),
      { title: '', issuer: '', date: '', type: 'cert', credential_url: '', image_url: '', summary: '' },
    ]);
  };

  const updateAchievement = (idx, field, val) => {
    update(
      'achievements',
      (form.achievements || []).map((item, i) => (i === idx ? { ...item, [field]: val } : item))
    );
  };

  const removeAchievement = (idx) => {
    update(
      'achievements',
      (form.achievements || []).filter((_, i) => i !== idx)
    );
  };

  const uploadAchievementImage = async (idx, file) => {
    if (!file) return;
    setUploadingIdx(idx);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/v1/admin/upload/image', {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      updateAchievement(idx, 'image_url', data.url || data.filename || '');
      push('Certificate image uploaded.', 'success', 'Uploaded');
    } catch (err) {
      push(extractApiError(err, 'Upload failed'), 'error', 'Upload error');
    } finally {
      setUploadingIdx(null);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/v1/admin/profile', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save profile');
      push('Portfolio profile saved. Publish snapshot to sync reyhananf.web.id.', 'success', 'Profile updated');
    } catch (err) {
      push(extractApiError(err, 'Failed to save profile'), 'error', 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const copyApiUrl = async () => {
    const url = `${window.location.origin}/api/v1/profile`;
    try {
      await navigator.clipboard.writeText(url);
      push(`Copied ${url}`, 'success', 'API URL copied');
    } catch {
      push('Clipboard blocked.', 'error');
    }
  };

  return (
    <div className="rey-dash">
      <div className="rey-dash-inner">
        <form onSubmit={handleSave} className="rey-form-shell">
          <header className="rey-dash-header">
            <div>
              <a href="/admin" className="rey-back-link">
                {Icons.arrowLeft}
                <span>Back to Dashboard</span>
              </a>
              <p className="rey-eyebrow">
                <span className="rey-eyebrow-num">SETTINGS</span> / site_profile
              </p>
              <h1 className="rey-title">
                Portfolio Profile. <span className="rey-title-muted">Single source of truth.</span>
              </h1>
              <p className="rey-subtitle">
                Manage bio, stack list, social links, CV URL, and work experience served via <code>/api/v1/profile</code>.
              </p>
            </div>
            <div className="rey-header-actions">
              <button type="button" className="rey-pill-btn rey-pill-secondary" onClick={copyApiUrl}>
                {Icons.copy}
                <span>Copy API URL</span>
              </button>
              <button type="submit" disabled={saving || loading} className="rey-pill-btn rey-pill-primary">
                {Icons.check}
                <span>{saving ? 'Saving...' : 'Save Profile'}</span>
              </button>
            </div>
          </header>

          {loading ? (
            <div className="rey-panel rey-empty" style={{ marginTop: '24px' }}>Loading profile...</div>
          ) : (
            <div className="rey-form-grid">
              <div className="rey-panel rey-form-card">
                <div className="rey-card-head">
                  <h2 className="rey-card-title">Identity &amp; Bio</h2>
                  <span className="rey-card-meta">hero section</span>
                </div>

                <div className="rey-field-row">
                  <div className="rey-field">
                    <label className="rey-label">Full Name *</label>
                    <input
                      type="text"
                      required
                      className="rey-input"
                      value={form.full_name}
                      onChange={(e) => update('full_name', e.target.value)}
                    />
                  </div>
                  <div className="rey-field">
                    <label className="rey-label">Role Title *</label>
                    <input
                      type="text"
                      required
                      className="rey-input"
                      value={form.role_title}
                      onChange={(e) => update('role_title', e.target.value)}
                    />
                  </div>
                </div>

                <div className="rey-field-row">
                  <div className="rey-field">
                    <label className="rey-label">Headline (Primary) *</label>
                    <input
                      type="text"
                      required
                      className="rey-input"
                      value={form.headline}
                      onChange={(e) => update('headline', e.target.value)}
                      placeholder="Practical web apps."
                    />
                  </div>
                  <div className="rey-field">
                    <label className="rey-label">Headline (Muted)</label>
                    <input
                      type="text"
                      className="rey-input"
                      value={form.headline_muted}
                      onChange={(e) => update('headline_muted', e.target.value)}
                      placeholder="Built for everyday work."
                    />
                  </div>
                </div>

                <div className="rey-field">
                  <label className="rey-label">Bio / Intro</label>
                  <textarea
                    rows={4}
                    className="rey-textarea"
                    value={form.bio}
                    onChange={(e) => update('bio', e.target.value)}
                  />
                </div>

                <div className="rey-field">
                  <label className="rey-label">Working With (Stack Chips)</label>
                  <div className="rey-tag-box">
                    {(form.working_with || []).map((tag) => (
                      <span key={tag} className="rey-tag-chip">
                        <span>{tag}</span>
                        <button type="button" className="rey-tag-remove" onClick={() => removeTechTag(tag)}>×</button>
                      </span>
                    ))}
                    <input
                      type="text"
                      className="rey-tag-input"
                      value={tagDraft}
                      placeholder="Add Laravel, Go (learning), MySQL..."
                      onChange={(e) => setTagDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          addTechTag(tagDraft);
                        }
                      }}
                      onBlur={() => {
                        if (tagDraft.trim()) addTechTag(tagDraft);
                      }}
                    />
                  </div>
                </div>

                <div className="rey-divider" />

                <div className="rey-card-head" style={{ borderBottom: 'none', paddingBottom: 0 }}>
                  <h2 className="rey-card-title">Experience ({(form.experiences || []).length})</h2>
                  <button type="button" className="rey-pill-btn rey-pill-secondary rey-btn-sm" onClick={addExperience}>
                    {Icons.plus}
                    <span>Add Experience</span>
                  </button>
                </div>

                {(form.experiences || []).map((exp, idx) => (
                  <div key={idx} className="rey-exp-card">
                    <div className="rey-field-row">
                      <div className="rey-field">
                        <label className="rey-label">Company</label>
                        <input
                          type="text"
                          className="rey-input"
                          value={exp.company || ''}
                          onChange={(e) => updateExp(idx, 'company', e.target.value)}
                          placeholder="PT. Pandu Potensi Indonesia"
                        />
                      </div>
                      <div className="rey-field">
                        <label className="rey-label">Role</label>
                        <input
                          type="text"
                          className="rey-input"
                          value={exp.role || ''}
                          onChange={(e) => updateExp(idx, 'role', e.target.value)}
                          placeholder="Full Stack Web Developer"
                        />
                      </div>
                    </div>
                    <div className="rey-field-row">
                      <div className="rey-field">
                        <label className="rey-label">Period</label>
                        <input
                          type="text"
                          className="rey-input"
                          value={exp.period || ''}
                          onChange={(e) => updateExp(idx, 'period', e.target.value)}
                          placeholder="2024 - Present"
                        />
                      </div>
                      <div className="rey-field" style={{ justifyContent: 'flex-end' }}>
                        <button type="button" className="rey-pill-btn rey-pill-danger-outline rey-btn-sm" onClick={() => removeExp(idx)}>
                          {Icons.trash}
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                    <div className="rey-field">
                      <label className="rey-label">Summary</label>
                      <textarea
                        rows={2}
                        className="rey-textarea"
                        style={{ minHeight: '76px' }}
                        value={exp.summary || ''}
                        onChange={(e) => updateExp(idx, 'summary', e.target.value)}
                      />
                    </div>
                  </div>
                ))}

                <div className="rey-divider" />

                <div className="rey-card-head" style={{ borderBottom: 'none', paddingBottom: 0 }}>
                  <div>
                    <h2 className="rey-card-title">Tools &amp; Stack ({(form.tech_stack || []).length} groups)</h2>
                    <p style={{ fontSize: '12px', color: 'var(--rey-muted)', marginTop: '2px' }}>
                      Controls the &quot;Tools I use. And where I&apos;m heading.&quot; section live on your portfolio.
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {!(form.tech_stack || []).length && (
                      <button type="button" className="rey-pill-btn rey-pill-secondary rey-btn-sm" onClick={loadDefaultStack}>
                        <span>Load Default Stack</span>
                      </button>
                    )}
                    <button type="button" className="rey-pill-btn rey-pill-secondary rey-btn-sm" onClick={addStackGroup}>
                      {Icons.plus}
                      <span>Add Group</span>
                    </button>
                  </div>
                </div>

                {(form.tech_stack || []).map((group, gIdx) => (
                  <div key={group.id || gIdx} className="rey-exp-card" style={{ gap: '12px' }}>
                    <div className="rey-field-row">
                      <div className="rey-field">
                        <label className="rey-label">Eyebrow</label>
                        <input
                          type="text"
                          className="rey-input"
                          value={group.eyebrow || ''}
                          onChange={(e) => updateStackGroup(gIdx, 'eyebrow', e.target.value)}
                          placeholder="01 / Used in production"
                        />
                      </div>
                      <div className="rey-field">
                        <label className="rey-label">Group Title *</label>
                        <input
                          type="text"
                          className="rey-input"
                          value={group.title || ''}
                          onChange={(e) => updateStackGroup(gIdx, 'title', e.target.value)}
                          placeholder="Current Project Stack"
                        />
                      </div>
                    </div>

                    <div className="rey-field">
                      <label className="rey-label">Description (optional)</label>
                      <textarea
                        rows={2}
                        className="rey-textarea"
                        style={{ minHeight: '64px' }}
                        value={group.description || ''}
                        onChange={(e) => updateStackGroup(gIdx, 'description', e.target.value)}
                      />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(group.muted)}
                          onChange={(e) => updateStackGroup(gIdx, 'muted', e.target.checked)}
                        />
                        <span>Sky-blue highlight card (&quot;Learning &amp; next&quot; style)</span>
                      </label>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button type="button" className="rey-pill-btn rey-pill-secondary rey-btn-sm" onClick={() => addStackItem(gIdx)}>
                          {Icons.plus}
                          <span>Add Tool</span>
                        </button>
                        <button type="button" className="rey-pill-btn rey-pill-danger-outline rey-btn-sm" onClick={() => removeStackGroup(gIdx)}>
                          {Icons.trash}
                          <span>Remove Group</span>
                        </button>
                      </div>
                    </div>

                    {(group.items || []).map((item, itemIdx) => (
                      <div
                        key={itemIdx}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr) minmax(0,1.1fr) 72px auto',
                          gap: '8px',
                          alignItems: 'end',
                          paddingTop: '8px',
                          borderTop: '1px dashed var(--rey-border)',
                        }}
                      >
                        <div className="rey-field" style={{ marginBottom: 0 }}>
                          <label className="rey-label">Name</label>
                          <input
                            type="text"
                            className="rey-input"
                            value={item.name || ''}
                            onChange={(e) => updateStackItem(gIdx, itemIdx, 'name', e.target.value)}
                            placeholder="Go (Golang)"
                          />
                        </div>
                        <div className="rey-field" style={{ marginBottom: 0 }}>
                          <label className="rey-label">Role / Note</label>
                          <input
                            type="text"
                            className="rey-input"
                            value={item.role || ''}
                            onChange={(e) => updateStackItem(gIdx, itemIdx, 'role', e.target.value)}
                            placeholder="Primary backend"
                          />
                        </div>
                        <div className="rey-field" style={{ marginBottom: 0 }}>
                          <label className="rey-label">Logo Path / URL</label>
                          <input
                            type="text"
                            className="rey-input rey-mono-input"
                            value={item.logo || ''}
                            onChange={(e) => updateStackItem(gIdx, itemIdx, 'logo', e.target.value)}
                            placeholder="/tech/go.svg"
                          />
                        </div>
                        <div className="rey-field" style={{ marginBottom: 0 }}>
                          <label className="rey-label">Mono</label>
                          <input
                            type="text"
                            className="rey-input rey-mono-input"
                            value={item.monogram || ''}
                            onChange={(e) => updateStackItem(gIdx, itemIdx, 'monogram', e.target.value)}
                            placeholder="LW"
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingBottom: '6px' }}>
                          <label title="Highlight border" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={Boolean(item.highlight)}
                              onChange={(e) => updateStackItem(gIdx, itemIdx, 'highlight', e.target.checked)}
                            />
                            <span>Hi</span>
                          </label>
                          <button
                            type="button"
                            className="rey-pill-btn rey-pill-danger-outline rey-btn-sm"
                            onClick={() => removeStackItem(gIdx, itemIdx)}
                            title="Remove tool"
                          >
                            {Icons.trash}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}

                <div className="rey-divider" />

                <div className="rey-card-head" style={{ borderBottom: 'none', paddingBottom: 0 }}>
                  <div>
                    <h2 className="rey-card-title">Certifications &amp; Achievements ({(form.achievements || []).length})</h2>
                    <p style={{ fontSize: '12px', color: 'var(--rey-muted)', marginTop: '2px' }}>
                      Curate 3 to 6 standout certificates, awards, or milestones shown under Experience.
                    </p>
                  </div>
                  <button type="button" className="rey-pill-btn rey-pill-secondary rey-btn-sm" onClick={addAchievement}>
                    {Icons.plus}
                    <span>Add Achievement</span>
                  </button>
                </div>

                {(form.achievements || []).map((ach, idx) => (
                  <div key={idx} className="rey-exp-card">
                    <div className="rey-field-row">
                      <div className="rey-field">
                        <label className="rey-label">Title *</label>
                        <input
                          type="text"
                          className="rey-input"
                          value={ach.title || ''}
                          onChange={(e) => updateAchievement(idx, 'title', e.target.value)}
                          placeholder="Go (Basic)"
                        />
                      </div>
                      <div className="rey-field">
                        <label className="rey-label">Issuer / Organizer</label>
                        <input
                          type="text"
                          className="rey-input"
                          value={ach.issuer || ''}
                          onChange={(e) => updateAchievement(idx, 'issuer', e.target.value)}
                          placeholder="HackerRank"
                        />
                      </div>
                    </div>
                    <div className="rey-field-row">
                      <div className="rey-field">
                        <label className="rey-label">Date</label>
                        <input
                          type="text"
                          className="rey-input"
                          value={ach.date || ''}
                          onChange={(e) => updateAchievement(idx, 'date', e.target.value)}
                          placeholder="May 2024"
                        />
                      </div>
                      <div className="rey-field">
                        <label className="rey-label">Type</label>
                        <select
                          className="rey-input"
                          value={ach.type || 'cert'}
                          onChange={(e) => updateAchievement(idx, 'type', e.target.value)}
                        >
                          <option value="cert">Certificate</option>
                          <option value="award">Award / Competition</option>
                          <option value="milestone">Milestone</option>
                        </select>
                      </div>
                    </div>
                    <div className="rey-field-row">
                      <div className="rey-field">
                        <label className="rey-label">Credential URL (optional)</label>
                        <input
                          type="url"
                          className="rey-input rey-mono-input"
                          value={ach.credential_url || ''}
                          onChange={(e) => updateAchievement(idx, 'credential_url', e.target.value)}
                          placeholder="https://www.hackerrank.com/certificates/..."
                        />
                      </div>
                      <div className="rey-field">
                        <label className="rey-label">Image / Certificate Scan</label>
                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          <input
                            type="text"
                            className="rey-input rey-mono-input"
                            value={ach.image_url || ''}
                            onChange={(e) => updateAchievement(idx, 'image_url', e.target.value)}
                            placeholder="/uploads/... or URL"
                          />
                          <label className="rey-pill-btn rey-pill-secondary rey-btn-sm" style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>
                            <span>{uploadingIdx === idx ? 'Uploading...' : 'Upload'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              style={{ display: 'none' }}
                              onChange={(e) => uploadAchievementImage(idx, e.target.files?.[0])}
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                    <div className="rey-field-row">
                      <div className="rey-field">
                        <label className="rey-label">Short Note (optional)</label>
                        <input
                          type="text"
                          className="rey-input"
                          value={ach.summary || ''}
                          onChange={(e) => updateAchievement(idx, 'summary', e.target.value)}
                          placeholder="Optional 1-line context."
                        />
                      </div>
                      <div className="rey-field" style={{ justifyContent: 'flex-end' }}>
                        <button type="button" className="rey-pill-btn rey-pill-danger-outline rey-btn-sm" onClick={() => removeAchievement(idx)}>
                          {Icons.trash}
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rey-form-side">
                <div className="rey-panel rey-form-card">
                  <div className="rey-card-head">
                    <h2 className="rey-card-title">Status &amp; Links</h2>
                    <span className="rey-card-meta">public API</span>
                  </div>

                  <div className="rey-field">
                    <label className="rey-label">Location</label>
                    <input
                      type="text"
                      className="rey-input"
                      value={form.location}
                      onChange={(e) => update('location', e.target.value)}
                    />
                  </div>
                  <div className="rey-field">
                    <label className="rey-label">Availability Note</label>
                    <input
                      type="text"
                      className="rey-input"
                      value={form.availability}
                      onChange={(e) => update('availability', e.target.value)}
                      placeholder="Open to collaborating"
                    />
                  </div>
                  <div className="rey-field">
                    <label className="rey-label">Contact Email</label>
                    <input
                      type="email"
                      className="rey-input"
                      value={form.email}
                      onChange={(e) => update('email', e.target.value)}
                    />
                  </div>
                  <div className="rey-field">
                    <label className="rey-label">GitHub URL</label>
                    <input
                      type="url"
                      className="rey-input"
                      value={form.github_url}
                      onChange={(e) => update('github_url', e.target.value)}
                    />
                  </div>
                  <div className="rey-field">
                    <label className="rey-label">LinkedIn URL</label>
                    <input
                      type="url"
                      className="rey-input"
                      value={form.linkedin_url}
                      onChange={(e) => update('linkedin_url', e.target.value)}
                    />
                  </div>
                  <div className="rey-field">
                    <label className="rey-label">CV / Resume URL</label>
                    <input
                      type="text"
                      className="rey-input rey-mono-input"
                      value={form.resume_url}
                      onChange={(e) => update('resume_url', e.target.value)}
                      placeholder="/s/cv or https://..."
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </form>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
};

export default ProfileSettingsPage;
