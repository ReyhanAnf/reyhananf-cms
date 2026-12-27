import { config } from '../config.js';
import { query } from '../db.js';

export async function triggerPublishWorkflow(userId = null) {
  const { token, owner, repo, workflowId, ref } = config.github;

  if (!token) {
    const msg = 'GITHUB_TOKEN is not configured on the server.';
    await logPublish(userId, 'failed', null, msg);
    return { ok: false, status: 400, message: msg };
  }

  const endpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/${encodeURIComponent(workflowId)}/dispatches`;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
        'User-Agent': 'reyhananf-cms/1.0',
      },
      body: JSON.stringify({ ref }),
      signal: AbortSignal.timeout(15000),
    });

    if (res.status === 204 || res.ok) {
      const msg = `Triggered ${owner}/${repo} (${workflowId} on ${ref}).`;
      await logPublish(userId, 'triggered', res.status, msg);
      return { ok: true, status: res.status, message: msg };
    }

    const body = await res.text().catch(() => '');
    const msg = `GitHub API returned ${res.status}: ${body.slice(0, 300)}`;
    await logPublish(userId, 'failed', res.status, msg);
    return { ok: false, status: res.status, message: msg };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error triggering workflow';
    await logPublish(userId, 'failed', null, msg);
    return { ok: false, status: 500, message: msg };
  }
}

async function logPublish(userId, status, httpStatus, message) {
  try {
    await query(
      `INSERT INTO publish_logs (triggered_by, status, http_status, message)
       VALUES (?, ?, ?, ?)`,
      [userId, status, httpStatus, message]
    );
  } catch (err) {
    console.error('[publish_logs] Failed to persist log:', err);
  }
}
