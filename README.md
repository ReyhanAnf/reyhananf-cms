# `reyhananf-cms`

Lightweight Node.js headless CMS, Skill Registry, Link Shortener (with styled QR), Prompt & Snippet Vault, Idea Vault, and Privacy-Friendly Analytics powering **`reyhananf.web.id`**.

## Stack
- **Runtime:** Node.js 20+ (cPanel `Setup Node.js App`)
- **Framework:** Express + AdminJS v7 (bespoke theme & custom React views)
- **Database:** MySQL / MariaDB (`mysql2` + `express-mysql-session`)
- **Editors:** TinyMCE 7 self-hosted (`articles.content_html`) + Markdown monospace editor (`skills.skill_md`)
- **Security:** bcrypt session auth (`express-mysql-session`), SSRF-safe external fetch (`metaGrabber` & GitHub skill importer), HTML sanitization (`sanitize-html`), rate-limited skill downloads, UUID uploads

## Quick Start (Local)
```bash
npm install
cp .env.example .env   # fill DATABASE_URL, SESSION_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm run db:migrate
npm run db:seed
npm run db:seed:projects   # optional: seed existing projects + covers
npm run db:seed:skills     # optional: seed ui-ux-pro-max skill pack
npm run dev
```
Open `http://localhost:3000/admin`.

## Deploying to cPanel (`Setup Node.js App`)
1. Pre-bundle AdminJS **locally** (prevents Out of Memory on shared hosting):
   ```bash
   npm run admin:bundle
   ```
   This generates `.adminjs/bundle.js` using AdminJS's built-in Rollup bundler.
2. Create a MySQL database & user in cPanel -> **MySQL Databases**.
3. Upload the project files **including `.adminjs/`** (exclude `node_modules/` and `.env`) to your app folder (e.g. `cms.reyhananf.web.id`).
   - Also copy `storage/uploads/`, `storage/skills/`, and `storage/design_assets/` if you want your local seeded covers/packages on the server.
4. In cPanel -> **Setup Node.js App**:
   - Node.js version: `20` or `22`
   - Application mode: `Production`
   - Application startup file: `app.js`
   - Environment variables (from `.env.example`):
     - `NODE_ENV=production`
     - `CMS_BASE_URL=https://cms.reyhananf.web.id`
     - `PORTFOLIO_SITE_URL=https://reyhananf.web.id`
     - `SHORT_BASE_URL=` *(optional dedicated shortener domain)*
     - `ADMIN_JS_SKIP_BUNDLE=true` *(uses pre-built `.adminjs/bundle.js`)*
     - `SESSION_SECRET=<strong random string >= 32 chars>`
     - `DATABASE_URL=mysql://<user>:<pass>@127.0.0.1:3306/<db_name>`
     - `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`
     - `CORS_ORIGINS=https://reyhananf.web.id,https://cms.reyhananf.web.id`
5. In cPanel **Terminal** inside the app's virtual environment:
   ```bash
   npm install --omit=dev
   npm run db:migrate
   npm run db:seed
   ```
   *(Optional: export/import your local data via **Backup All (.zip)** or MySQL dump.)*
6. Restart the app from **Setup Node.js App**.

## Automated Deploy via GitHub Actions (SSH to cPanel)
Workflow: `.github/workflows/deploy-cpanel.yml` (runs on push to `main`/`master` or manual `workflow_dispatch`).

Add these **Repository Secrets** in GitHub -> Settings -> Secrets and variables -> Actions:
- `SSH_HOST`: server hostname or IP
- `SSH_PORT`: SSH port (leave blank or `22` if default, or custom cPanel port e.g. `2222` / `65002`)
- `SSH_USER`: cPanel SSH username
- `SSH_PRIVATE_KEY`: private key matching a public key authorized in cPanel -> **SSH Access**
- `CPANEL_APP_DIR`: absolute path to the Node.js app directory (e.g. `/home/<user>/cms.reyhananf.web.id`)
- `CPANEL_NODE_VENV`: path to cPanel virtualenv activate script shown in **Setup Node.js App** (e.g. `/home/<user>/nodevenv/cms.reyhananf.web.id/20/bin/activate`)

What the workflow does safely:
1. Runs `npm ci` + `npm run admin:bundle` in GitHub Actions (prevents cPanel Out of Memory).
2. Uploads code + `.adminjs/` via `rsync` over SSH, **preserving** `.env`, `node_modules/`, `tmp/`, and all uploaded files in `storage/`.
3. Activates cPanel Node virtualenv, runs `npm install --omit=dev`, `npm run db:migrate`, and triggers Passenger restart via `touch tmp/restart.txt`.

## Public Endpoints
- `GET /api/v1/health`
- `GET /api/v1/profile`
- `GET /api/v1/portfolio` (`profile`, `projects` + `gallery`, `playground`, `articles`, `design_refs` + `attachments`)
- `GET /api/v1/skills/registry.json` (`?platform=...&q=...`)
- `GET /api/v1/skills/:slug/skill.md`
- `GET /api/v1/skills/:slug/download`
- `GET /s/:code` *(dynamic-domain short link 302 redirect)*
