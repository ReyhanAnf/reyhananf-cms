import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { ROOT_DIR, config } from './src/config.js';
import publicRoutes from './src/routes/public.js';
import adminRoutes from './src/routes/admin.js';
import shortRoutes from './src/routes/short.js';
import { createAdminRouter, createSessionMiddleware } from './src/admin/setup.js';

const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || config.corsOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  })
);

// Serve brand assets (AdminJS custom theme + monogram logo)
app.use('/brand', express.static(path.join(ROOT_DIR, 'public/brand'), { maxAge: 0, etag: true }));

// Serve self-hosted TinyMCE assets from npm package (no cloud API key required)
app.use('/vendor/tinymce', express.static(path.join(ROOT_DIR, 'node_modules/tinymce')));

// Serve uploaded images publicly for preview and build-time snapshot sync
app.use('/uploads', express.static(config.uploadDir, { maxAge: '7d' }));

// Serve design reference attachments (images inline, other files forced download with nosniff)
app.use(
  '/design-assets',
  (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const ext = req.path.slice(req.path.lastIndexOf('.')).toLowerCase();
    if (!['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext)) {
      res.setHeader('Content-Disposition', 'attachment');
    }
    next();
  },
  express.static(config.designAssetsDir, { maxAge: '7d' })
);

// Shared PostgreSQL-backed session for AdminJS and /api/v1/admin endpoints
const sessionMiddleware = createSessionMiddleware();

// Public read-only API + skill registry & download
app.use('/api/v1', express.json({ limit: '1mb' }), publicRoutes);

// Admin-only upload, summary & publish endpoints (re-use shared AdminJS session)
app.use('/api/v1/admin', sessionMiddleware, express.json({ limit: '2mb' }), adminRoutes);

// Public dynamic-domain short link redirector (/s/:code)
app.use('/s', shortRoutes);

app.get('/', (_req, res) => {
  res.json({
    service: 'reyhananf-cms',
    site: config.portfolioSiteUrl,
    endpoints: {
      health: '/api/v1/health',
      profile: '/api/v1/profile',
      portfolio: '/api/v1/portfolio',
      skills: '/api/v1/skills/registry.json',
      admin: '/admin',
    },
  });
});

// Serve pre-built AdminJS component bundle using absolute ROOT_DIR (dotfiles: 'allow' required because '.adminjs' starts with a dot)
app.get('/admin/frontend/assets/components.bundle.js', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.type('application/javascript; charset=utf-8');
  res.sendFile(path.join(ROOT_DIR, '.adminjs', 'bundle.js'), { dotfiles: 'allow' }, (err) => {
    if (err) next(err);
  });
});

// Mount AdminJS asynchronously (no top-level await so LiteSpeed lsnode.js can require() app.js cleanly)
async function startServer() {
  const { adminJs, router: adminRouter } = await createAdminRouter();
  app.use(adminJs.options.rootPath, adminRouter);

  app.use((err, _req, res, _next) => {
    console.error('[server] Unhandled error:', err);
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
  });

  app.listen(config.port, () => {
    console.log(`[reyhananf-cms] Listening on port ${config.port}`);
    console.log(`[reyhananf-cms] AdminJS available at ${adminJs.options.rootPath}`);
  });
}

startServer().catch((err) => {
  console.error('[reyhananf-cms] Fatal startup error:', err);
  process.exit(1);
});

export default app;
