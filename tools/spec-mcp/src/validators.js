import path from 'node:path';

export const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;
export const ALLOWED_DOCS = ['PRD.md', 'SPEC.md', 'FLOW.md', 'TASKS.md', 'CHANGES.md'];

export function validateSlug(slug) {
  const value = String(slug || '').trim();
  if (!SLUG_REGEX.test(value)) {
    throw new Error(
      `Invalid feature_slug "${value}". Use lowercase kebab-case (3-64 chars, letters/digits/hyphens only).`
    );
  }
  return value;
}

export function validateDocName(docName) {
  const value = String(docName || '').trim();
  if (!ALLOWED_DOCS.includes(value)) {
    throw new Error(`Invalid doc "${value}". Allowed values: ${ALLOWED_DOCS.join(', ')}.`);
  }
  return value;
}

export function resolveFeaturesRoot(workspaceRoot) {
  const base = path.resolve(workspaceRoot || process.cwd());
  return path.resolve(base, 'docs', 'features');
}

export function resolveSafeFeatureDir(workspaceRoot, slug) {
  const validSlug = validateSlug(slug);
  const featuresRoot = resolveFeaturesRoot(workspaceRoot);
  const targetDir = path.resolve(featuresRoot, validSlug);
  if (!targetDir.startsWith(featuresRoot + path.sep)) {
    throw new Error(`Path traversal rejected for feature_slug "${validSlug}".`);
  }
  return { validSlug, featuresRoot, targetDir };
}

export function extractPlaceholders(text) {
  const source = String(text || '');
  const found = new Set();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let match;
  while ((match = re.exec(source)) !== null) {
    found.add(match[1]);
  }
  return Array.from(found);
}

export function renderTemplate(text, vars = {}) {
  return String(text || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key) => {
    if (Object.prototype.hasOwnProperty.call(vars, key) && vars[key] !== undefined && vars[key] !== null) {
      return String(vars[key]);
    }
    return full;
  });
}
