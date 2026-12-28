import { config as defaultConfig } from './config.js';
import { FALLBACK_VAULT_ITEMS } from './templates/prompts.js';

const cache = new Map();

function mcpHeaders(cfg) {
  return {
    'X-MCP-Client-Id': String(cfg.clientId || 'spec-mcp'),
    'X-MCP-Client-Name': String(cfg.clientName || 'spec-mcp'),
    'X-MCP-Hostname': String(cfg.hostname || ''),
    'X-MCP-Workspace': String(cfg.workspaceRoot || ''),
  };
}

function getCached(key, ttlMs) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value, ttlMs) {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function filterVaultItems(items, { kind, category, tag, q } = {}) {
  const kindFilter = String(kind || '').trim().toLowerCase();
  const categoryFilter = String(category || '').trim().toLowerCase();
  const tagFilter = String(tag || '').trim().toLowerCase();
  const qFilter = String(q || '').trim().toLowerCase();

  return items.filter((item) => {
    if (kindFilter && (kindFilter === 'prompt' || kindFilter === 'snippet') && item.kind !== kindFilter) {
      return false;
    }
    if (categoryFilter && String(item.category || '').toLowerCase() !== categoryFilter) {
      return false;
    }
    if (tagFilter && !(Array.isArray(item.tags) && item.tags.some((t) => String(t).toLowerCase() === tagFilter))) {
      return false;
    }
    if (qFilter) {
      const hay = `${item.title} ${item.category} ${item.notes || ''} ${(item.tags || []).join(' ')}`.toLowerCase();
      if (!hay.includes(qFilter)) return false;
    }
    return true;
  });
}

export async function fetchVaultItems(filters = {}, overrides = {}) {
  const cfg = { ...defaultConfig, ...overrides };
  const ttlMs = Number.isFinite(cfg.cacheTtlMs) ? cfg.cacheTtlMs : 60000;
  const cacheKey = `vault:${cfg.cmsBaseUrl}:${cfg.vaultApiToken ? 'auth' : 'anon'}`;

  if (!cfg.vaultApiToken) {
    return {
      source: 'local_fallback',
      reason: 'SPEC_VAULT_API_TOKEN is not set',
      items: filterVaultItems(FALLBACK_VAULT_ITEMS, filters),
    };
  }

  const cached = getCached(cacheKey, ttlMs);
  if (cached) {
    return {
      source: cached.source,
      items: filterVaultItems(cached.items, filters),
    };
  }

  try {
    const res = await fetch(`${cfg.cmsBaseUrl}/api/v1/vault`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.vaultApiToken}`,
        Accept: 'application/json',
        ...mcpHeaders(cfg),
      },
      signal: AbortSignal.timeout(cfg.requestTimeoutMs || 5000),
    });

    if (!res.ok) {
      console.error(`[spec-mcp] Vault API returned HTTP ${res.status}; falling back to local templates.`);
      return {
        source: 'local_fallback',
        reason: `CMS returned HTTP ${res.status}`,
        items: filterVaultItems(FALLBACK_VAULT_ITEMS, filters),
      };
    }

    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    setCached(cacheKey, { source: 'cms', items }, ttlMs);
    return {
      source: 'cms',
      items: filterVaultItems(items, filters),
    };
  } catch (err) {
    console.error(`[spec-mcp] Vault API unreachable (${err?.name || 'Error'}); falling back to local templates.`);
    return {
      source: 'local_fallback',
      reason: 'CMS unreachable or timed out',
      items: filterVaultItems(FALLBACK_VAULT_ITEMS, filters),
    };
  }
}

export async function fetchSkillRegistry(overrides = {}) {
  const cfg = { ...defaultConfig, ...overrides };
  const cacheKey = `skills:${cfg.cmsBaseUrl}`;
  const cached = getCached(cacheKey, cfg.cacheTtlMs || 60000);
  if (cached) return cached;

  const res = await fetch(`${cfg.cmsBaseUrl}/api/v1/skills/registry.json`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(cfg.requestTimeoutMs || 5000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch skill registry (HTTP ${res.status})`);
  }
  const data = await res.json();
  setCached(cacheKey, data, cfg.cacheTtlMs || 60000);
  return data;
}

export async function fetchSkillMarkdown(slug, overrides = {}) {
  const cfg = { ...defaultConfig, ...overrides };
  const cleanSlug = String(slug || '').trim();
  if (!cleanSlug) throw new Error('Skill slug is required.');
  const res = await fetch(`${cfg.cmsBaseUrl}/api/v1/skills/${encodeURIComponent(cleanSlug)}/skill.md`, {
    method: 'GET',
    headers: { Accept: 'text/markdown, text/plain' },
    signal: AbortSignal.timeout(cfg.requestTimeoutMs || 5000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch skill "${cleanSlug}" (HTTP ${res.status})`);
  }
  return await res.text();
}

export async function fetchPublicProfile(overrides = {}) {
  const cfg = { ...defaultConfig, ...overrides };
  const cacheKey = `profile:${cfg.cmsBaseUrl}`;
  const cached = getCached(cacheKey, cfg.cacheTtlMs || 60000);
  if (cached) return cached;

  const res = await fetch(`${cfg.cmsBaseUrl}/api/v1/profile`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(cfg.requestTimeoutMs || 5000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch public profile (HTTP ${res.status})`);
  }
  const data = await res.json();
  setCached(cacheKey, data, cfg.cacheTtlMs || 60000);
  return data;
}

export async function fetchSpecWorkspaces({ slug, stage, project_slug } = {}, overrides = {}) {
  const cfg = { ...defaultConfig, ...overrides };
  if (!cfg.vaultApiToken) {
    return { source: 'disabled', reason: 'SPEC_VAULT_API_TOKEN is not set', items: [] };
  }

  const params = new URLSearchParams();
  if (slug) params.set('slug', String(slug).trim());
  if (stage) params.set('stage', String(stage).trim());
  if (project_slug) params.set('project_slug', String(project_slug).trim());
  const qs = params.toString();
  const url = `${cfg.cmsBaseUrl}/api/v1/specs${qs ? `?${qs}` : ''}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.vaultApiToken}`,
        Accept: 'application/json',
        ...mcpHeaders(cfg),
      },
      signal: AbortSignal.timeout(cfg.requestTimeoutMs || 5000),
    });
    if (!res.ok) {
      return { source: 'error', reason: `CMS returned HTTP ${res.status}`, items: [] };
    }
    const data = await res.json();
    return {
      source: 'cms',
      items: Array.isArray(data?.items) ? data.items : [],
    };
  } catch (err) {
    console.error(`[spec-mcp] Specs API unreachable (${err?.name || 'Error'}).`);
    return { source: 'error', reason: 'CMS unreachable or timed out', items: [] };
  }
}

export async function fetchSpecProjects({ slug } = {}, overrides = {}) {
  const cfg = { ...defaultConfig, ...overrides };
  if (!cfg.vaultApiToken) {
    return { source: 'disabled', reason: 'SPEC_VAULT_API_TOKEN is not set', items: [] };
  }
  const qs = slug ? `?slug=${encodeURIComponent(String(slug).trim())}` : '';
  try {
    const res = await fetch(`${cfg.cmsBaseUrl}/api/v1/spec-projects${qs}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${cfg.vaultApiToken}`,
        Accept: 'application/json',
        ...mcpHeaders(cfg),
      },
      signal: AbortSignal.timeout(cfg.requestTimeoutMs || 5000),
    });
    if (!res.ok) {
      return { source: 'error', reason: `CMS returned HTTP ${res.status}`, items: [] };
    }
    const data = await res.json();
    return { source: 'cms', items: Array.isArray(data?.items) ? data.items : [] };
  } catch (err) {
    console.error(`[spec-mcp] Spec projects API unreachable (${err?.name || 'Error'}).`);
    return { source: 'error', reason: 'CMS unreachable or timed out', items: [] };
  }
}

export async function upsertSpecProject(payload, overrides = {}) {
  const cfg = { ...defaultConfig, ...overrides };
  if (!cfg.vaultApiToken) {
    throw new Error('SPEC_VAULT_API_TOKEN is not set. Configure token to sync projects to CMS.');
  }
  const res = await fetch(`${cfg.cmsBaseUrl}/api/v1/spec-projects/upsert`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.vaultApiToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...mcpHeaders(cfg),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(cfg.requestTimeoutMs || 8000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `CMS returned HTTP ${res.status}`);
  }
  return data;
}

export async function upsertSpecWorkspace(payload, overrides = {}) {
  const cfg = { ...defaultConfig, ...overrides };
  if (!cfg.vaultApiToken) {
    throw new Error('SPEC_VAULT_API_TOKEN is not set. Configure token to sync specs to CMS.');
  }
  const res = await fetch(`${cfg.cmsBaseUrl}/api/v1/specs/upsert`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.vaultApiToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...mcpHeaders(cfg),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(cfg.requestTimeoutMs || 8000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `CMS returned HTTP ${res.status}`);
  }
  return data;
}

export async function pushSpecChange(slug, payload, overrides = {}) {
  const cfg = { ...defaultConfig, ...overrides };
  if (!cfg.vaultApiToken) {
    throw new Error('SPEC_VAULT_API_TOKEN is not set. Configure token to log changes to CMS.');
  }
  const res = await fetch(`${cfg.cmsBaseUrl}/api/v1/specs/${encodeURIComponent(String(slug).trim())}/changes`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.vaultApiToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...mcpHeaders(cfg),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(cfg.requestTimeoutMs || 8000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `CMS returned HTTP ${res.status}`);
  }
  return data;
}

export async function updateSpecChange(slug, changeId, payload, overrides = {}) {
  const cfg = { ...defaultConfig, ...overrides };
  if (!cfg.vaultApiToken) {
    throw new Error('SPEC_VAULT_API_TOKEN is not set. Configure token to update changes in CMS.');
  }
  const url = `${cfg.cmsBaseUrl}/api/v1/specs/${encodeURIComponent(String(slug).trim())}/changes/${encodeURIComponent(String(changeId).trim())}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${cfg.vaultApiToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...mcpHeaders(cfg),
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(cfg.requestTimeoutMs || 8000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `CMS returned HTTP ${res.status}`);
  }
  return data;
}

export async function sendMcpPing(action = 'heartbeat', overrides = {}) {
  const cfg = { ...defaultConfig, ...overrides };
  if (!cfg.vaultApiToken) return false;
  try {
    const res = await fetch(`${cfg.cmsBaseUrl}/api/v1/mcp/ping`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.vaultApiToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...mcpHeaders(cfg),
      },
      body: JSON.stringify({ action }),
      signal: AbortSignal.timeout(cfg.requestTimeoutMs || 5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
