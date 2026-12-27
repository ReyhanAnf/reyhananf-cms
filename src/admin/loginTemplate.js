function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatLoginError(errorMessage) {
  if (!errorMessage) return '';
  if (errorMessage === 'invalidCredentials') {
    return 'Email or password is incorrect. Please try again.';
  }
  if (errorMessage === 'tooManyRequests') {
    return 'Too many login attempts. Please wait a minute before trying again.';
  }
  return escapeHtml(errorMessage);
}

export function renderCustomLogin({ action = '/admin/login', errorMessage = null, siteUrl = 'https://reyhananf.web.id' } = {}) {
  const safeAction = escapeHtml(action);
  const safeSiteUrl = escapeHtml(siteUrl);
  const friendlyError = formatLoginError(errorMessage);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Sign in · reyhananf.web.id CMS</title>
  <link rel="icon" type="image/svg+xml" href="/brand/logo.svg" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #f5f7fa;
      --surface: #fdfeff;
      --surface-muted: #edf1f6;
      --ink: #10151e;
      --display-muted: #69758a;
      --muted: #4d586b;
      --primary: #155eef;
      --border: #dde2ea;
      --border-strong: #c6cedb;
      --font-sans: "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif;
      --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      min-height: 100%;
      font-family: var(--font-sans);
      color: var(--ink);
      background-color: var(--bg);
      -webkit-font-smoothing: antialiased;
      overflow-x: clip;
    }

    body {
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: 28px 20px;
      position: relative;
      background-image:
        radial-gradient(64% 58% at 50% -6%, rgba(97, 173, 250, 0.42) 0%, transparent 72%),
        radial-gradient(48% 52% at 14% 16%, rgba(167, 219, 250, 0.46) 0%, transparent 68%),
        radial-gradient(44% 48% at 86% 18%, rgba(37, 99, 235, 0.2) 0%, transparent 70%);
      background-repeat: no-repeat;
    }

    body::before {
      content: "";
      position: fixed;
      inset: 0;
      pointer-events: none;
      background-image:
        linear-gradient(to right, rgba(16, 21, 30, 0.03) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(16, 21, 30, 0.03) 1px, transparent 1px);
      background-size: 64px 64px;
      mask-image: radial-gradient(70% 60% at 50% 30%, #000 0%, transparent 80%);
      -webkit-mask-image: radial-gradient(70% 60% at 50% 30%, #000 0%, transparent 80%);
    }

    .shell {
      position: relative;
      width: min(432px, 100%);
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .card {
      background-color: var(--surface);
      border: 1px solid var(--border);
      border-radius: 26px;
      padding: 36px 32px 32px;
      box-shadow:
        0 1px 2px rgba(16, 21, 30, 0.03),
        0 26px 56px -28px rgba(16, 21, 30, 0.16);
    }

    @media (max-width: 480px) {
      .card {
        padding: 28px 22px 24px;
        border-radius: 22px;
      }
    }

    .brand {
      display: inline-flex;
      align-items: center;
      gap: 12px;
      text-decoration: none;
      color: var(--ink);
      margin-bottom: 28px;
    }

    .brand img {
      width: 38px;
      height: 38px;
      border-radius: 11px;
      display: block;
    }

    .brand-text {
      display: flex;
      flex-direction: column;
      line-height: 1.2;
    }

    .brand-text strong {
      font-size: 14.5px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }

    .brand-text span {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--display-muted);
    }

    h1 {
      margin: 0;
      font-size: clamp(1.75rem, 4vw, 2.05rem);
      font-weight: 600;
      letter-spacing: -0.04em;
      line-height: 1.08;
      color: var(--ink);
    }

    h1 span {
      color: var(--display-muted);
    }

    .subtitle {
      margin: 10px 0 0;
      font-size: 13.5px;
      line-height: 1.6;
      color: var(--muted);
    }

    .alert {
      margin-top: 20px;
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 12px 14px;
      border-radius: 14px;
      border: 1px solid #fecaca;
      background-color: #fef2f2;
      color: #991b1b;
      font-size: 13px;
      line-height: 1.45;
    }

    .alert svg {
      flex-shrink: 0;
      margin-top: 1px;
    }

    form {
      margin-top: 26px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }

    label {
      font-size: 12px;
      font-weight: 600;
      color: var(--ink);
      letter-spacing: -0.01em;
    }

    .input-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }

    input[type="email"],
    input[type="password"],
    input[type="text"] {
      width: 100%;
      height: 46px;
      padding: 0 14px;
      border-radius: 13px;
      border: 1px solid var(--border);
      background-color: var(--bg);
      color: var(--ink);
      font-family: var(--font-sans);
      font-size: 14px;
      transition: border-color 150ms ease-out, background-color 150ms ease-out, box-shadow 150ms ease-out;
    }

    .pw-input {
      padding-right: 46px !important;
    }

    input::placeholder {
      color: #8a95a8;
    }

    input:hover {
      border-color: var(--border-strong);
    }

    input:focus {
      outline: none;
      background-color: var(--surface);
      border-color: var(--primary);
      box-shadow: 0 0 0 3px rgba(21, 94, 239, 0.14);
    }

    .pw-toggle {
      position: absolute;
      right: 6px;
      width: 34px;
      height: 34px;
      border: none;
      border-radius: 10px;
      background: transparent;
      color: var(--muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background-color 140ms ease-out, color 140ms ease-out;
    }

    .pw-toggle:hover {
      background-color: var(--surface-muted);
      color: var(--ink);
    }

    .pw-toggle:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 1px;
    }

    .submit-btn {
      margin-top: 8px;
      width: 100%;
      height: 48px;
      border: none;
      border-radius: 999px;
      background-color: var(--ink);
      color: var(--surface);
      font-family: var(--font-sans);
      font-size: 14px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      cursor: pointer;
      transition: background-color 160ms ease-out, transform 140ms ease-out;
    }

    .submit-btn:hover:not(:disabled) {
      background-color: var(--primary);
    }

    .submit-btn:active:not(:disabled) {
      transform: translateY(1px);
    }

    .submit-btn:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 3px;
    }

    .submit-btn:disabled {
      opacity: 0.72;
      cursor: wait;
    }

    .foot {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0 8px;
      font-size: 12.5px;
      color: var(--muted);
    }

    .foot a {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: var(--muted);
      text-decoration: none;
      font-weight: 500;
      transition: color 140ms ease-out;
    }

    .foot a:hover {
      color: var(--primary);
    }

    .foot span {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--display-muted);
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        transition-duration: 0.01ms !important;
        animation-duration: 0.01ms !important;
      }
    }
  </style>
</head>
<body>
  <main class="shell">
    <section class="card" aria-labelledby="login-heading">
      <a href="${safeSiteUrl}" class="brand">
        <img src="/brand/logo.svg" alt="reyhananf logo" />
        <div class="brand-text">
          <strong>reyhananf.web.id</strong>
          <span>Personal CMS &amp; Skills</span>
        </div>
      </a>

      <h1 id="login-heading">Sign in. <span>Workspace.</span></h1>
      <p class="subtitle">Manage portfolio entries, articles, design references, skills, prompts, and short links.</p>

      ${friendlyError ? `
      <div class="alert" role="alert">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
        <span>${friendlyError}</span>
      </div>` : ''}

      <form action="${safeAction}" method="POST" id="login-form">
        <div class="field">
          <label for="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autocomplete="username"
            autofocus
            placeholder="you@example.com"
          />
        </div>

        <div class="field">
          <label for="password">Password</label>
          <div class="input-wrap">
            <input
              id="password"
              name="password"
              type="password"
              required
              autocomplete="current-password"
              placeholder="Enter your password"
              class="pw-input"
            />
            <button type="button" class="pw-toggle" id="pw-toggle" aria-label="Show password" aria-pressed="false">
              <svg id="eye-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                <circle cx="12" cy="12" r="3"></circle>
              </svg>
            </button>
          </div>
        </div>

        <button type="submit" class="submit-btn" id="submit-btn">
          <span id="submit-label">Sign in</span>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="5" y1="12" x2="19" y2="12"></line>
            <polyline points="12 5 19 12 12 19"></polyline>
          </svg>
        </button>
      </form>
    </section>

    <div class="foot">
      <a href="${safeSiteUrl}">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <line x1="19" y1="12" x2="5" y2="12"></line>
          <polyline points="12 19 5 12 12 5"></polyline>
        </svg>
        <span>Back to portfolio</span>
      </a>
      <span>Private admin</span>
    </div>
  </main>

  <script>
    (function () {
      var pwInput = document.getElementById('password');
      var toggle = document.getElementById('pw-toggle');
      var eye = document.getElementById('eye-icon');
      var form = document.getElementById('login-form');
      var btn = document.getElementById('submit-btn');
      var label = document.getElementById('submit-label');

      if (toggle && pwInput && eye) {
        toggle.addEventListener('click', function () {
          var showing = pwInput.type === 'text';
          pwInput.type = showing ? 'password' : 'text';
          toggle.setAttribute('aria-pressed', showing ? 'false' : 'true');
          toggle.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
          eye.innerHTML = showing
            ? '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>'
            : '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path><line x1="1" y1="1" x2="23" y2="23"></line>';
        });
      }

      if (form && btn && label) {
        form.addEventListener('submit', function () {
          btn.disabled = true;
          label.textContent = 'Signing in...';
        });
      }
    })();
  </script>
</body>
</html>`;
}
