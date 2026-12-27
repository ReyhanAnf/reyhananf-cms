import React, { useEffect, useState } from 'react';
import { Icons, ToastStack, extractApiError, useToast } from './ui';

const ChangePasswordPage = () => {
  const { toasts, push, dismiss } = useToast();
  const [user, setUser] = useState(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/v1/admin/account/me', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) setUser(data.user);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      push('New password must be at least 8 characters.', 'error', 'Validation error');
      return;
    }
    if (newPassword !== confirmPassword) {
      push('New password and confirmation do not match.', 'error', 'Validation error');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/v1/admin/account/password', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update password.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      push('Password updated successfully.', 'success', 'Security updated');
    } catch (err) {
      push(extractApiError(err, 'Failed to update password.'), 'error', 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rey-dash">
      <div className="rey-dash-inner rey-narrow">
        <header className="rey-dash-header">
          <div>
            <a href="/admin" className="rey-back-link">
              {Icons.arrowLeft}
              <span>Back to Dashboard</span>
            </a>
            <p className="rey-eyebrow">
              <span className="rey-eyebrow-num">ACCOUNT</span> / security
            </p>
            <h1 className="rey-title">
              Change Password. <span className="rey-title-muted">Keep CMS access safe.</span>
            </h1>
            <p className="rey-subtitle">
              {user?.email ? `Signed in as ${user.email}.` : 'Update your admin account password.'}
            </p>
          </div>
        </header>

        <form onSubmit={handleSubmit} className="rey-panel rey-form-card" style={{ marginTop: '24px' }}>
          <div className="rey-card-head">
            <h2 className="rey-card-title">Password Settings</h2>
            <span className="rey-card-meta">bcrypt cost 12</span>
          </div>

          <div className="rey-field">
            <label className="rey-label" htmlFor="cur-pw">Current Password *</label>
            <input
              id="cur-pw"
              type="password"
              required
              autoComplete="current-password"
              className="rey-input"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
            />
          </div>

          <div className="rey-field-row">
            <div className="rey-field">
              <label className="rey-label" htmlFor="new-pw">New Password *</label>
              <input
                id="new-pw"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                className="rey-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
              />
            </div>

            <div className="rey-field">
              <label className="rey-label" htmlFor="cfm-pw">Confirm New Password *</label>
              <input
                id="cfm-pw"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                className="rey-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat new password"
              />
            </div>
          </div>

          <div className="rey-divider" />

          <div className="rey-footer-actions" style={{ justifyContent: 'flex-end' }}>
            <a href="/admin" className="rey-pill-btn rey-pill-secondary">Cancel</a>
            <button type="submit" disabled={saving} className="rey-pill-btn rey-pill-primary">
              {Icons.lock}
              <span>{saving ? 'Updating...' : 'Update Password'}</span>
            </button>
          </div>
        </form>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
};

export default ChangePasswordPage;
