import AdminJS from 'adminjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT_DIR } from '../src/config.js';
import { componentLoader } from '../src/admin/setup.js';
import { pool } from '../src/db.js';

// Pre-bundle AdminJS React components locally before uploading to shared hosting (cPanel).
// On cPanel production, set ADMIN_JS_SKIP_BUNDLE=true so Node serves .adminjs/bundle.js directly.
process.env.NODE_ENV = 'production';

try {
  const bundlerEntry = pathToFileURL(
    path.join(ROOT_DIR, 'node_modules/adminjs/lib/backend/bundler/index.js')
  ).href;
  const { componentsBundler, generateUserComponentEntry, COMPONENTS_ENTRY_PATH } = await import(
    bundlerEntry
  );

  const adminJs = new AdminJS({ rootPath: '/admin', componentLoader });
  await componentsBundler.createEntry({
    content: generateUserComponentEntry(adminJs, COMPONENTS_ENTRY_PATH),
  });
  await componentsBundler.build();
  console.log('[admin:bundle] Production bundle generated at .adminjs/bundle.js');
} finally {
  await pool.end().catch(() => {});
  process.exit(0);
}
