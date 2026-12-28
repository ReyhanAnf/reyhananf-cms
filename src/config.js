import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

// Always resolve AdminJS pre-built bundle relative to project root (safe under LiteSpeed lsnode.js cwd)
if (!process.env.ADMIN_JS_TMP_DIR) {
  process.env.ADMIN_JS_TMP_DIR = path.join(ROOT_DIR, '.adminjs');
}

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: (process.env.NODE_ENV || 'development') === 'production',
  port: Number(process.env.PORT || 3000),
  cmsBaseUrl: (process.env.CMS_BASE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  shortBaseUrl: (process.env.SHORT_BASE_URL || '').replace(/\/+$/, ''),
  portfolioSiteUrl: (process.env.PORTFOLIO_SITE_URL || 'https://reyhananf.web.id').replace(/\/+$/, ''),
  sessionSecret: process.env.SESSION_SECRET || 'dev-only-insecure-secret-change-in-production-32chars',
  corsOrigins: (process.env.CORS_ORIGINS || 'https://reyhananf.web.id,http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  databaseUrl: process.env.DATABASE_URL || '',
  vaultApiToken: (process.env.VAULT_API_TOKEN || '').trim(),
  pgSsl: process.env.PG_SSL === 'true',
  uploadDir: path.resolve(ROOT_DIR, process.env.UPLOAD_DIR || 'storage/uploads'),
  skillFilesDir: path.resolve(ROOT_DIR, process.env.SKILL_FILES_DIR || 'storage/skills'),
  designAssetsDir: path.resolve(ROOT_DIR, process.env.DESIGN_ASSETS_DIR || 'storage/design_assets'),
  github: {
    token: process.env.GITHUB_TOKEN || '',
    owner: process.env.GITHUB_OWNER || 'ReyhanAnf',
    repo: process.env.GITHUB_REPO || 'reyhananf.github.io',
    workflowId: process.env.GITHUB_WORKFLOW_ID || 'nextjs.yml',
    ref: process.env.GITHUB_REF || 'master',
  },
};
