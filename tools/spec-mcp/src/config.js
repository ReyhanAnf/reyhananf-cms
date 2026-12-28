import crypto from 'node:crypto';
import os from 'node:os';

const workspaceRoot = process.env.SPEC_WORKSPACE_ROOT || process.cwd();
const clientName = (process.env.SPEC_CLIENT_NAME || 'spec-mcp').trim() || 'spec-mcp';
const hostname = os.hostname();
const clientId =
  (process.env.SPEC_CLIENT_ID || '').trim() ||
  crypto.createHash('sha1').update(`${clientName}|${hostname}|${workspaceRoot}`).digest('hex').slice(0, 16);

export const config = {
  cmsBaseUrl: (process.env.SPEC_CMS_BASE_URL || 'https://cms.reyhananf.web.id').replace(/\/+$/, ''),
  vaultApiToken: (process.env.SPEC_VAULT_API_TOKEN || '').trim(),
  workspaceRoot,
  clientName,
  hostname,
  clientId,
  cacheTtlMs: Number(process.env.SPEC_CACHE_TTL_MS || 60000),
  requestTimeoutMs: 5000,
};
