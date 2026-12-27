import React, { useEffect, useState } from 'react';
import { Icons, ToastStack, extractApiError, useToast } from './ui';

const ProfileSettingsPage = () => {
  const { toasts, push, dismiss } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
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
