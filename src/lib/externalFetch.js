import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { slugify } from './sanitize.js';
import { scanSkillMarkdown } from './skillScanner.js';

const USER_AGENT = 'reyhananf-cms-bot/1.0 (+https://reyhananf.web.id)';
const ALLOWED_IMG_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
]);

function isPrivateIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    return (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.')
    );
  }
  return true;
}

export async function assertSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Local or internal hostnames are blocked.');
  }
  if (net.isIP(hostname) && isPrivateIp(hostname)) {
    throw new Error('Private IP addresses are blocked.');
  }
  try {
    const results = await dns.lookup(hostname, { all: true });
    if (!results.length) throw new Error('Hostname could not be resolved.');
    for (const r of results) {
      if (isPrivateIp(r.address)) throw new Error('Resolved IP points to a private network.');
    }
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'DNS lookup failed.');
  }
  return parsed;
}

async function fetchWithLimit(url, { timeoutMs = 6500, maxBytes = 1024 * 1024, accept = '*/*' } = {}) {
  await assertSafePublicUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: accept,
      },
    });
    if (!res.ok) throw new Error(`Remote server returned HTTP ${res.status}`);
    if (res.url) await assertSafePublicUrl(res.url);

    const reader = res.body?.getReader();
    if (!reader) return { res, buffer: Buffer.alloc(0) };
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`Remote file exceeds ${Math.round(maxBytes / 1024)} KB limit.`);
      }
      chunks.push(Buffer.from(value));
    }
    return { res, buffer: Buffer.concat(chunks) };
  } finally {
    clearTimeout(timer);
  }
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaTag(html, attrName, attrVal) {
  const re = new RegExp(
    `<meta[^>]+${attrName}=["']${attrVal}["'][^>]+content=["']([^"']*)["'][^>]*>|<meta[^>]+content=["']([^"']*)["'][^>]+${attrName}=["']${attrVal}["'][^>]*>`,
    'i'
  );
  const m = html.match(re);
  return decodeHtmlEntities(m?.[1] || m?.[2] || '');
}

export async function grabPageMeta(rawUrl, uploadDir) {
  const parsed = await assertSafePublicUrl(rawUrl);
  const { res, buffer } = await fetchWithLimit(parsed.toString(), {
    timeoutMs: 7000,
    maxBytes: 1024 * 1024,
    accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
  });
  const finalUrl = res.url || parsed.toString();
  const html = buffer.toString('utf8');

  const ogTitle = extractMetaTag(html, 'property', 'og:title');
  const twitterTitle = extractMetaTag(html, 'name', 'twitter:title');
  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const title = ogTitle || twitterTitle || decodeHtmlEntities(titleMatch?.[1] || '');

  const ogDesc = extractMetaTag(html, 'property', 'og:description');
  const metaDesc = extractMetaTag(html, 'name', 'description');
  const twitterDesc = extractMetaTag(html, 'name', 'twitter:description');
  const description = ogDesc || metaDesc || twitterDesc || '';

  const rawImage =
    extractMetaTag(html, 'property', 'og:image') ||
    extractMetaTag(html, 'name', 'twitter:image') ||
    extractMetaTag(html, 'property', 'og:image:secure_url');

  let imageUrl = '';
  let savedFilename = '';
  if (rawImage) {
    try {
      imageUrl = new URL(rawImage, finalUrl).toString();
      const imgRes = await fetchWithLimit(imageUrl, {
        timeoutMs: 7000,
        maxBytes: 5 * 1024 * 1024,
        accept: 'image/jpeg,image/png,image/webp,image/gif,*/*;q=0.2',
      });
      const contentType = String(imgRes.res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      const ext = ALLOWED_IMG_MIME.get(contentType);
      if (ext && imgRes.buffer.length > 0) {
        fs.mkdirSync(uploadDir, { recursive: true });
        savedFilename = `meta-${crypto.randomUUID().slice(0, 12)}${ext}`;
        fs.writeFileSync(path.join(uploadDir, savedFilename), imgRes.buffer);
      }
    } catch {
      // Keep metadata even if remote og:image refuses hotlinking
      savedFilename = '';
    }
  }

  return {
    source_url: finalUrl,
    title: title.slice(0, 200),
    description: description.slice(0, 600),
    remote_image_url: imageUrl,
    cover_image: savedFilename || imageUrl || '',
    downloaded: Boolean(savedFilename),
  };
}

function parseYamlFrontmatter(md) {
  const match = String(md || '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { meta: {}, body: md };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (key) meta[key] = val;
  }
  return { meta, body: md.slice(match[0].length) };
}

function auditSkillText(md) {
  const warnings = [];
  const rules = [
    { re: /curl\s+[^|\n]*\|\s*(ba)?sh/i, msg: 'Contains piped remote script execution (curl | sh).' },
    { re: /wget\s+[^|\n]*\|\s*(ba)?sh/i, msg: 'Contains piped remote script execution (wget | sh).' },
    { re: /\brm\s+-rf\s+\/(\s|$)/i, msg: 'Contains destructive root delete pattern (rm -rf /).' },
    { re: /ignore\s+(previous|all|above)\s+instructions/i, msg: 'Possible prompt injection phrase detected.' },
    { re: /\b(eval|exec)\s*\(\s*atob|Buffer\.from\([^)]*base64/i, msg: 'Contains encoded/obfuscated eval pattern.' },
    { re: /process\.env\.[A-Z0-9_]*(TOKEN|SECRET|PASSWORD|KEY)/i, msg: 'References secret environment variables; review before publishing.' },
  ];
  for (const rule of rules) {
    if (rule.re.test(md)) warnings.push(rule.msg);
  }
  return warnings;
}

function resolveGithubCandidates(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.hostname === 'raw.githubusercontent.com') {
    const dirBase = rawUrl.replace(/\/[^/]+$/, '');
    return {
      repoUrl: rawUrl,
      mdUrls: [rawUrl],
      jsonUrls: [`${dirBase}/skill.json`],
    };
  }
  if (parsed.hostname === 'github.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 2) {
      const owner = parts[0];
      const repo = parts[1].replace(/\.git$/i, '');
      const repoUrl = `https://github.com/${owner}/${repo}`;
      if (parts[2] === 'blob' && parts.length >= 5) {
        const branch = parts[3];
        const filePath = parts.slice(4).join('/');
        const rawFile = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`;
        const rawDir = rawFile.replace(/\/[^/]+$/, '');
        return {
          repoUrl,
          mdUrls: [rawFile],
          jsonUrls: [`${rawDir}/skill.json`],
        };
      }
      if (parts[2] === 'tree' && parts.length >= 4) {
        const branch = parts[3];
        const subPath = parts.slice(4).join('/');
        const prefix = subPath ? `${branch}/${subPath}` : branch;
        return {
          repoUrl,
          mdUrls: [`https://raw.githubusercontent.com/${owner}/${repo}/${prefix}/SKILL.md`],
          jsonUrls: [`https://raw.githubusercontent.com/${owner}/${repo}/${prefix}/skill.json`],
        };
      }
      return {
        repoUrl,
        mdUrls: [
          `https://raw.githubusercontent.com/${owner}/${repo}/main/SKILL.md`,
          `https://raw.githubusercontent.com/${owner}/${repo}/master/SKILL.md`,
        ],
        jsonUrls: [
          `https://raw.githubusercontent.com/${owner}/${repo}/main/skill.json`,
          `https://raw.githubusercontent.com/${owner}/${repo}/master/skill.json`,
        ],
      };
    }
  }
  return { repoUrl: rawUrl, mdUrls: [rawUrl], jsonUrls: [] };
}

async function discoverGithubSkillUrls(owner, repo, subPath = '') {
  const apiHeaders = {
    'User-Agent': USER_AGENT,
    Accept: 'application/vnd.github+json',
  };
  try {
    const repoMetaRes = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
      headers: apiHeaders,
      signal: AbortSignal.timeout(6500),
    });
    if (!repoMetaRes.ok) return { branch: '', mdUrls: [], jsonUrls: [] };
    const repoMeta = await repoMetaRes.json();
    const branch = String(repoMeta?.default_branch || 'main');

    const treeRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      {
        headers: apiHeaders,
        signal: AbortSignal.timeout(6500),
      }
    );
    if (!treeRes.ok) return { branch, mdUrls: [], jsonUrls: [] };
    const treeData = await treeRes.json();
    const blobs = Array.isArray(treeData?.tree) ? treeData.tree.filter((n) => n.type === 'blob' && typeof n.path === 'string') : [];

    const normSub = String(subPath || '').replace(/^\/+|\/+$/g, '').toLowerCase();
    const skillMatches = blobs
      .filter((n) => {
        const lower = n.path.toLowerCase();
        const isSkillFile = lower === 'skill.md' || lower.endsWith('/skill.md');
        if (!isSkillFile) return false;
        if (normSub && !lower.startsWith(`${normSub}/`) && lower !== normSub) return false;
        return true;
      })
      .sort((a, b) => a.path.split('/').length - b.path.split('/').length);

    if (skillMatches.length > 0) {
      const mdUrls = skillMatches.slice(0, 3).map(
        (m) => `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${m.path}`
      );
      const jsonUrls = skillMatches.slice(0, 3).map((m) => {
        const dir = m.path.includes('/') ? m.path.slice(0, m.path.lastIndexOf('/')) : '';
        const jPath = dir ? `${dir}/skill.json` : 'skill.json';
        return `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${jPath}`;
      });
      return { branch, mdUrls, jsonUrls };
    }

    return { branch, mdUrls: [], jsonUrls: [] };
  } catch {
    return { branch: '', mdUrls: [], jsonUrls: [] };
  }
}

export async function importSkillFromUrl(rawUrl) {
  await assertSafePublicUrl(rawUrl);
  const { repoUrl, mdUrls, jsonUrls } = resolveGithubCandidates(rawUrl);

  let skillMd = '';
  let fetchedMdUrl = '';
  let lastErr = null;
  const candidateJsonUrls = [...jsonUrls];

  const tryFetchMd = async (urls) => {
    for (const candidate of urls) {
      try {
        const { buffer } = await fetchWithLimit(candidate, {
          timeoutMs: 7000,
          maxBytes: 512 * 1024,
          accept: 'text/markdown,text/plain,*/*;q=0.5',
        });
        skillMd = buffer.toString('utf8');
        fetchedMdUrl = candidate;
        return true;
      } catch (err) {
        lastErr = err;
      }
    }
    return false;
  };

  let found = await tryFetchMd(mdUrls);

  // Fallback: discover SKILL.md anywhere in a GitHub repo via GitHub API tree
  if (!found) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.hostname === 'github.com') {
        const parts = parsed.pathname.split('/').filter(Boolean);
        if (parts.length >= 2) {
          const owner = parts[0];
          const repo = parts[1].replace(/\.git$/i, '');
          const subPath = parts[2] === 'tree' && parts.length >= 5 ? parts.slice(4).join('/') : '';
          const discovered = await discoverGithubSkillUrls(owner, repo, subPath);
          if (discovered.mdUrls.length > 0) {
            found = await tryFetchMd(discovered.mdUrls);
            candidateJsonUrls.unshift(...discovered.jsonUrls);
          } else if (!found) {
            throw new Error(
              `Tidak ditemukan file SKILL.md di repo github.com/${owner}/${repo} (mungkin repo belum memiliki SKILL.md, private, atau salah nama).`
            );
          }
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Tidak ditemukan file SKILL.md')) {
        throw err;
      }
      lastErr = err;
    }
  }

  if (!skillMd) {
    throw new Error(lastErr instanceof Error ? lastErr.message : 'Could not fetch SKILL.md from URL.');
  }

  let skillJson = null;
  for (const jUrl of candidateJsonUrls) {
    try {
      const { buffer } = await fetchWithLimit(jUrl, {
        timeoutMs: 5000,
        maxBytes: 128 * 1024,
        accept: 'application/json,text/plain,*/*;q=0.5',
      });
      skillJson = JSON.parse(buffer.toString('utf8'));
      break;
    } catch {
      // Optional sibling skill.json
    }
  }

  const { meta: fm } = parseYamlFrontmatter(skillMd);
  const rawName = skillJson?.displayName || skillJson?.name || fm.name || 'Imported Skill';
  const slug = slugify(skillJson?.name || fm.name || rawName) || 'imported-skill';
  const summary = String(skillJson?.description || fm.description || '').trim().slice(0, 400);
  const version = String(skillJson?.version || fm.version || '1.0.0').slice(0, 40);
  const installCmd = String(skillJson?.install || '').replace('{{platform}}', 'antigravity').slice(0, 500);
  const legacyWarnings = auditSkillText(skillMd);
  const scanReport = scanSkillMarkdown(skillMd, { name: slug });
  const warnings = Array.from(
    new Set([
      ...legacyWarnings,
      ...scanReport.findings.map((f) => `[${f.severity.toUpperCase()} L${f.line}] ${f.title}`),
    ])
  );

  return {
    source_url: fetchedMdUrl,
    audit: {
      status: scanReport.status === 'clean' && !legacyWarnings.length ? 'clean' : 'review',
      warnings,
      scan_report: scanReport,
    },
    skill: {
      name: String(rawName).slice(0, 180),
      slug,
      version,
      category: 'workflow',
      summary,
      repo_url: skillJson?.repository || repoUrl,
      install_cmd: installCmd,
      skill_md: skillMd,
      status: 'draft',
    },
    suggested_platforms: Array.isArray(skillJson?.platforms) ? skillJson.platforms : [],
  };
}
