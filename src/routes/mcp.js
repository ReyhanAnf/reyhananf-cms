import express from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { query } from '../db.js';
import { isSafeHttpUrl, normalizeStringArray, sha256Hex, slugify } from '../lib/sanitize.js';
import { scanSkillMarkdown } from '../lib/skillScanner.js';

const SPEC_STAGES = new Set(['discovery', 'spec', 'approved', 'in_progress', 'audit', 'done']);
const SPEC_MODES = new Set(['lite', 'full']);
const CHANGE_TYPES = new Set(['bug', 'spec_gap', 'change_request']);
const CHANGE_STATUSES = new Set(['proposed', 'approved', 'rejected', 'done']);

const STACK_PRESET_MAP = {
  'laravel-livewire': 'laravel-livewire',
  laravel: 'laravel-livewire',
  livewire: 'laravel-livewire',
  'nodejs-express': 'nodejs-express',
  node: 'nodejs-express',
  nodejs: 'nodejs-express',
  express: 'nodejs-express',
  'go-backend': 'go-backend',
  go: 'go-backend',
  golang: 'go-backend',
  'nextjs-web': 'nextjs-web',
  next: 'nextjs-web',
  nextjs: 'nextjs-web',
  react: 'nextjs-web',
  general: 'general',
};

function normalizeStackPreset(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return STACK_PRESET_MAP[key] || 'general';
}

const mcpLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many MCP requests. Please try again in a minute.' },
});

function parseJsonArraySafe(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapSpecRow(row) {
  return {
    id: row.id,
    project_id: row.project_id ? Number(row.project_id) : null,
    project_slug: row.project_slug || null,
    project_name: row.project_name || null,
    project_rules_md: row.project_rules_md || '',
    project_architecture_md: row.project_architecture_md || '',
    slug: row.slug,
    title: row.title,
    repo_name: row.repo_name || '',
    stack_preset: row.stack_preset || 'laravel-livewire',
    mode: row.mode || 'full',
    stage: row.stage || 'discovery',
    summary: row.summary || '',
    prd_md: row.prd_md || '',
    spec_md: row.spec_md || '',
    flow_md: row.flow_md || '',
    tasks_json: parseJsonArraySafe(row.tasks_json),
    changes_json: parseJsonArraySafe(row.changes_json),
    tags: normalizeStringArray(row.tags),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function renderTemplate(text, vars = {}) {
  return String(text || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key) => {
    if (Object.prototype.hasOwnProperty.call(vars, key) && vars[key] !== undefined && vars[key] !== null) {
      return String(vars[key]);
    }
    return full;
  });
}

function extractPlaceholders(text) {
  const found = new Set();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let match;
  while ((match = re.exec(String(text || ''))) !== null) {
    found.add(match[1]);
  }
  return Array.from(found);
}

const MCP_TOOLS = [
  {
    name: 'cms_projects_list',
    description: 'List Master Projects from Spec Studio in reyhananf-cms.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'cms_project_get',
    description: 'Get full rules_md and architecture_md for a Master Project so the AI conversation follows server rules.',
    inputSchema: {
      type: 'object',
      properties: { slug: { type: 'string', description: 'Master project slug' } },
      required: ['slug'],
    },
  },
  {
    name: 'cms_project_upsert',
    description: 'Create or update a Master Project (name, repo_name, stack_preset, description, rules_md, architecture_md) in Spec Studio.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'Master project slug (kebab-case)' },
        name: { type: 'string', description: 'Display name (required when creating)' },
        repo_name: { type: 'string' },
        stack_preset: {
          type: 'string',
          description: 'laravel-livewire (or laravel), nodejs-express, go-backend, nextjs-web, general',
        },
        description: { type: 'string' },
        rules_md: { type: 'string' },
        architecture_md: { type: 'string' },
      },
      required: ['slug'],
    },
  },
  {
    name: 'cms_specs_list',
    description: 'List Spec Studio feature workspaces saved in reyhananf-cms.',
    inputSchema: {
      type: 'object',
      properties: {
        project_slug: { type: 'string' },
        stage: { type: 'string', enum: ['discovery', 'spec', 'approved', 'in_progress', 'audit', 'done'] },
      },
    },
  },
  {
    name: 'cms_spec_get',
    description: 'Get full PRD, SPEC, FLOW, TASKS, and CHANGES for one Spec Studio feature workspace.',
    inputSchema: {
      type: 'object',
      properties: { slug: { type: 'string', description: 'Feature workspace slug' } },
      required: ['slug'],
    },
  },
  {
    name: 'cms_spec_upsert',
    description: 'Create or update finalized PRD, SPEC, FLOW, TASKS, or stage directly in Spec Studio on reyhananf-cms.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string' },
        title: { type: 'string' },
        project_slug: { type: 'string' },
        repo_name: { type: 'string' },
        stack_preset: { type: 'string' },
        mode: { type: 'string', enum: ['lite', 'full'] },
        stage: { type: 'string', enum: ['discovery', 'spec', 'approved', 'in_progress', 'audit', 'done'] },
        summary: { type: 'string' },
        prd_md: { type: 'string' },
        spec_md: { type: 'string' },
        flow_md: { type: 'string' },
        tasks_json: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              title: { type: 'string' },
              files: { type: 'string' },
              details: { type: 'string', description: 'Optional detailed notes, steps, or acceptance criteria for the task' },
              done: { type: 'boolean' },
            },
            required: ['id', 'title'],
          },
        },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['slug'],
    },
  },
  {
    name: 'cms_spec_log_change',
    description: 'Log a bug, spec_gap, or change_request directly into a Spec Studio feature workspace.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'Feature workspace slug' },
        type: { type: 'string', enum: ['bug', 'spec_gap', 'change_request'] },
        title: { type: 'string' },
        trigger: { type: 'string' },
        doc_impact: { type: 'string' },
        code_impact: { type: 'string' },
        issue_key: { type: 'string', description: 'Optional external ticket key, e.g. TM-123 or #42' },
        issue_url: { type: 'string', description: 'Optional Jira/GitHub issue URL' },
        status: { type: 'string', enum: ['proposed', 'approved', 'rejected', 'done'] },
      },
      required: ['slug', 'type', 'title', 'trigger'],
    },
  },
  {
    name: 'cms_spec_update_change',
    description: 'Update status or details of an existing bug/CR entry (e.g. mark CR-001 as done after fixing).',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'Feature workspace slug' },
        change_id: { type: 'string', description: 'Change ID, e.g. CR-001' },
        type: { type: 'string', enum: ['bug', 'spec_gap', 'change_request'] },
        title: { type: 'string' },
        trigger: { type: 'string' },
        doc_impact: { type: 'string' },
        code_impact: { type: 'string' },
        issue_key: { type: 'string' },
        issue_url: { type: 'string' },
        status: { type: 'string', enum: ['proposed', 'approved', 'rejected', 'done'] },
      },
      required: ['slug', 'change_id'],
    },
  },
  {
    name: 'vault_list',
    description: 'List prompts and snippets from reyhananf-cms Prompt Vault.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['prompt', 'snippet'] },
        category: { type: 'string' },
        tag: { type: 'string' },
        q: { type: 'string' },
      },
    },
  },
  {
    name: 'vault_get',
    description: 'Get full content of a Prompt Vault item by exact title or ID.',
    inputSchema: {
      type: 'object',
      properties: { title_or_id: { type: 'string' } },
      required: ['title_or_id'],
    },
  },
  {
    name: 'skill_scan',
    description: 'Run lightweight static security scan on a CMS skill (by slug) or raw SKILL.md content before installing.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'Published skill slug stored in reyhananf-cms' },
        content: { type: 'string', description: 'Raw SKILL.md content to scan (optional if slug is provided)' },
      },
    },
  },
  {
    name: 'cms_skills_list',
    description: 'List skills registered in reyhananf-cms (draft and published).',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['draft', 'published'] },
        category: { type: 'string' },
      },
    },
  },
  {
    name: 'cms_skill_upsert',
    description: 'Create or update a skill (SKILL.md + metadata) in reyhananf-cms registry. Defaults to status=draft and returns security scan_report.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'Skill slug (kebab-case)' },
        name: { type: 'string', description: 'Display name' },
        version: { type: 'string', description: 'Semantic version, default 1.0.0' },
        category: { type: 'string', description: 'Category, default workflow' },
        summary: { type: 'string', description: 'Short summary' },
        skill_md: { type: 'string', description: 'Full SKILL.md content (required on create)' },
        repo_url: { type: 'string', description: 'Optional source GitHub URL' },
        install_cmd: { type: 'string', description: 'Optional custom install command' },
        platforms: { type: 'array', items: { type: 'string' }, description: 'Platform slugs e.g. ["antigravity","claude-code","cursor","codex"]' },
        status: { type: 'string', enum: ['draft', 'published'], description: 'Default draft for safe review' },
      },
      required: ['slug'],
    },
  },
];

function toolJson(data, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    ...(isError ? { isError: true } : {}),
  };
}

async function executeTool(name, args = {}) {
  if (name === 'cms_projects_list') {
    const rows = await query(
      `SELECT id, slug, name, repo_name, stack_preset, description, updated_at
       FROM spec_projects
       ORDER BY updated_at DESC, id DESC`
    );
    return toolJson({ count: rows.length, items: rows });
  }

  if (name === 'cms_project_get') {
    const slug = String(args.slug || '').trim();
    if (!slug) return toolJson({ error: 'slug is required' }, true);
    const rows = await query(
      `SELECT id, slug, name, repo_name, stack_preset, description, rules_md, architecture_md, updated_at
       FROM spec_projects
       WHERE LOWER(slug) = LOWER(?) LIMIT 1`,
      [slug]
    );
    if (!rows.length) return toolJson({ error: `Master project "${slug}" not found.` }, true);
    return toolJson({ project: rows[0] });
  }

  if (name === 'cms_project_upsert') {
    const slug = slugify(args.slug || args.name || '').slice(0, 120);
    if (!slug) return toolJson({ error: 'Valid slug or name is required.' }, true);

    const existingRows = await query(`SELECT * FROM spec_projects WHERE slug = ? LIMIT 1`, [slug]);
    if (existingRows.length) {
      const cur = existingRows[0];
      const projName = args.name !== undefined && String(args.name).trim()
        ? String(args.name).trim().slice(0, 180)
        : cur.name;
      const repoName = args.repo_name !== undefined ? String(args.repo_name).trim().slice(0, 160) : (cur.repo_name || '');
      const stackPreset = args.stack_preset !== undefined && String(args.stack_preset).trim()
        ? normalizeStackPreset(args.stack_preset)
        : (cur.stack_preset || 'general');
      const description = args.description !== undefined ? String(args.description).trim().slice(0, 2000) : (cur.description || '');
      const rulesMd = args.rules_md !== undefined ? String(args.rules_md) : (cur.rules_md || '');
      const archMd = args.architecture_md !== undefined ? String(args.architecture_md) : (cur.architecture_md || '');

      await query(
        `UPDATE spec_projects
         SET name = ?, repo_name = ?, stack_preset = ?, description = ?, rules_md = ?, architecture_md = ?
         WHERE id = ?`,
        [projName, repoName, stackPreset, description, rulesMd, archMd, cur.id]
      );
      const rows = await query(`SELECT * FROM spec_projects WHERE id = ? LIMIT 1`, [cur.id]);
      return toolJson({ action: 'updated', project: rows[0] });
    }

    const projName = String(args.name || '').trim().slice(0, 180);
    if (!projName) return toolJson({ error: 'name is required when creating a new master project.' }, true);
    const repoName = String(args.repo_name || slug).trim().slice(0, 160);
    const stackPreset = normalizeStackPreset(args.stack_preset);
    const description = String(args.description || '').trim().slice(0, 2000);

    const result = await query(
      `INSERT INTO spec_projects (slug, name, repo_name, stack_preset, description, rules_md, architecture_md)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [slug, projName, repoName, stackPreset, description, String(args.rules_md || ''), String(args.architecture_md || '')]
    );
    const rows = await query(`SELECT * FROM spec_projects WHERE id = ? LIMIT 1`, [result.insertId]);
    return toolJson({ action: 'created', project: rows[0] });
  }

  if (name === 'cms_specs_list') {
    const stageFilter = String(args.stage || '').trim().toLowerCase();
    const projFilter = String(args.project_slug || '').trim().toLowerCase();
    const rows = await query(
      `SELECT w.*, p.slug AS project_slug, p.name AS project_name
       FROM spec_workspaces w
       LEFT JOIN spec_projects p ON p.id = w.project_id
       ORDER BY w.updated_at DESC, w.id DESC`
    );
    const items = rows
      .map(mapSpecRow)
      .filter((ws) => {
        if (stageFilter && ws.stage.toLowerCase() !== stageFilter) return false;
        if (projFilter && String(ws.project_slug || '').toLowerCase() !== projFilter) return false;
        return true;
      })
      .map((ws) => ({
        id: ws.id,
        slug: ws.slug,
        project_slug: ws.project_slug,
        project_name: ws.project_name,
        title: ws.title,
        repo_name: ws.repo_name,
        stack_preset: ws.stack_preset,
        mode: ws.mode,
        stage: ws.stage,
        tasks_done: ws.tasks_json.filter((t) => t.done).length,
        tasks_total: ws.tasks_json.length,
        changes_count: ws.changes_json.length,
        updated_at: ws.updated_at,
      }));
    return toolJson({ count: items.length, items });
  }

  if (name === 'cms_spec_get') {
    const slug = String(args.slug || '').trim();
    if (!slug) return toolJson({ error: 'slug is required' }, true);
    const rows = await query(
      `SELECT w.*, p.slug AS project_slug, p.name AS project_name,
              p.rules_md AS project_rules_md, p.architecture_md AS project_architecture_md
       FROM spec_workspaces w
       LEFT JOIN spec_projects p ON p.id = w.project_id
       WHERE LOWER(w.slug) = LOWER(?) LIMIT 1`,
      [slug]
    );
    if (!rows.length) return toolJson({ error: `Spec workspace "${slug}" not found.` }, true);
    return toolJson({ item: mapSpecRow(rows[0]) });
  }

  if (name === 'cms_spec_upsert') {
    const slug = slugify(args.slug || args.title || '').slice(0, 120);
    if (!slug) return toolJson({ error: 'Valid slug or title is required.' }, true);

    let projRow = null;
    if (typeof args.project_slug === 'string' && args.project_slug.trim()) {
      const pRows = await query(
        `SELECT * FROM spec_projects WHERE LOWER(slug) = LOWER(?) LIMIT 1`,
        [args.project_slug.trim()]
      );
      if (!pRows.length) return toolJson({ error: `Master project "${args.project_slug.trim()}" not found.` }, true);
      projRow = pRows[0];
    }

    const existingRows = await query(`SELECT * FROM spec_workspaces WHERE slug = ? LIMIT 1`, [slug]);
    if (existingRows.length) {
      const cur = existingRows[0];
      const projectId = projRow ? projRow.id : cur.project_id;
      const title = args.title !== undefined && String(args.title).trim() ? String(args.title).trim().slice(0, 200) : cur.title;
      const repoName = args.repo_name !== undefined ? String(args.repo_name).trim().slice(0, 160) : (cur.repo_name || '');
      const stackPreset = args.stack_preset !== undefined && String(args.stack_preset).trim()
        ? String(args.stack_preset).trim().slice(0, 80)
        : (cur.stack_preset || 'laravel-livewire');
      const mode = args.mode !== undefined && SPEC_MODES.has(args.mode) ? args.mode : cur.mode;
      const stage = args.stage !== undefined && SPEC_STAGES.has(args.stage) ? args.stage : cur.stage;
      const summary = args.summary !== undefined ? String(args.summary).trim().slice(0, 2000) : (cur.summary || '');
      const prdMd = args.prd_md !== undefined ? String(args.prd_md) : (cur.prd_md || '');
      const specMd = args.spec_md !== undefined ? String(args.spec_md) : (cur.spec_md || '');
      const flowMd = args.flow_md !== undefined ? String(args.flow_md) : (cur.flow_md || '');
      const tasksJson = args.tasks_json !== undefined
        ? JSON.stringify(parseJsonArraySafe(args.tasks_json))
        : JSON.stringify(parseJsonArraySafe(cur.tasks_json));
      const tags = args.tags !== undefined
        ? JSON.stringify(normalizeStringArray(args.tags))
        : JSON.stringify(normalizeStringArray(cur.tags));

      await query(
        `UPDATE spec_workspaces
         SET project_id = ?, title = ?, repo_name = ?, stack_preset = ?, mode = ?, stage = ?, summary = ?,
             prd_md = ?, spec_md = ?, flow_md = ?, tasks_json = ?, tags = ?
         WHERE id = ?`,
        [projectId, title, repoName, stackPreset, mode, stage, summary, prdMd, specMd, flowMd, tasksJson, tags, cur.id]
      );
      const rows = await query(
        `SELECT w.*, p.slug AS project_slug, p.name AS project_name
         FROM spec_workspaces w
         LEFT JOIN spec_projects p ON p.id = w.project_id
         WHERE w.id = ? LIMIT 1`,
        [cur.id]
      );
      return toolJson({ action: 'updated', item: mapSpecRow(rows[0]) });
    }

    const title = String(args.title || '').trim().slice(0, 200);
    if (!title) return toolJson({ error: 'title is required when creating a new spec workspace.' }, true);
    const repoName = String(args.repo_name || (projRow ? projRow.repo_name : '') || '').trim().slice(0, 160);
    const stackPreset = String(args.stack_preset || (projRow ? projRow.stack_preset : 'laravel-livewire')).trim().slice(0, 80);
    const mode = SPEC_MODES.has(args.mode) ? args.mode : 'full';
    const stage = SPEC_STAGES.has(args.stage) ? args.stage : 'spec';
    const summary = String(args.summary || '').trim().slice(0, 2000);

    const result = await query(
      `INSERT INTO spec_workspaces (project_id, slug, title, repo_name, stack_preset, mode, stage, summary, prd_md, spec_md, flow_md, tasks_json, changes_json, tags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        projRow ? projRow.id : null,
        slug,
        title,
        repoName,
        stackPreset,
        mode,
        stage,
        summary,
        String(args.prd_md || ''),
        String(args.spec_md || ''),
        String(args.flow_md || ''),
        JSON.stringify(parseJsonArraySafe(args.tasks_json)),
        '[]',
        JSON.stringify(normalizeStringArray(args.tags)),
      ]
    );
    const rows = await query(
      `SELECT w.*, p.slug AS project_slug, p.name AS project_name
       FROM spec_workspaces w
       LEFT JOIN spec_projects p ON p.id = w.project_id
       WHERE w.id = ? LIMIT 1`,
      [result.insertId]
    );
    return toolJson({ action: 'created', item: mapSpecRow(rows[0]) });
  }

  if (name === 'cms_spec_log_change') {
    const slug = String(args.slug || '').trim();
    const title = String(args.title || '').trim().slice(0, 200);
    if (!slug || !title) return toolJson({ error: 'slug and title are required.' }, true);
    const existingRows = await query(`SELECT * FROM spec_workspaces WHERE slug = ? LIMIT 1`, [slug]);
    if (!existingRows.length) return toolJson({ error: `Spec workspace "${slug}" not found.` }, true);
    const cur = existingRows[0];
    const changes = parseJsonArraySafe(cur.changes_json);
    let maxNum = 0;
    for (const c of changes) {
      const m = String(c?.id || '').match(/CR-(\d+)/i);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    const rawIssueUrl = String(args.issue_url || '').trim().slice(0, 500);
    const issueUrl = rawIssueUrl && isSafeHttpUrl(rawIssueUrl) ? rawIssueUrl : '';
    const entry = {
      id: `CR-${String(maxNum + 1).padStart(3, '0')}`,
      date: new Date().toISOString().slice(0, 10),
      type: CHANGE_TYPES.has(args.type) ? args.type : 'change_request',
      title,
      trigger: String(args.trigger || '-').trim().slice(0, 1000),
      doc_impact: String(args.doc_impact || '-').trim().slice(0, 500),
      code_impact: String(args.code_impact || '-').trim().slice(0, 500),
      issue_key: String(args.issue_key || '').trim().slice(0, 60),
      issue_url: issueUrl,
      status: CHANGE_STATUSES.has(args.status) ? args.status : 'proposed',
    };
    const nextChanges = [entry, ...changes];
    await query(`UPDATE spec_workspaces SET changes_json = ? WHERE id = ?`, [JSON.stringify(nextChanges), cur.id]);
    return toolJson({ entry, slug });
  }

  if (name === 'cms_spec_update_change') {
    const slug = String(args.slug || '').trim();
    const changeId = String(args.change_id || '').trim().toUpperCase();
    if (!slug || !changeId) return toolJson({ error: 'slug and change_id are required.' }, true);
    const existingRows = await query(`SELECT * FROM spec_workspaces WHERE slug = ? LIMIT 1`, [slug]);
    if (!existingRows.length) return toolJson({ error: `Spec workspace "${slug}" not found.` }, true);
    const cur = existingRows[0];
    const changes = parseJsonArraySafe(cur.changes_json);
    const idx = changes.findIndex((c) => String(c?.id || '').toUpperCase() === changeId);
    if (idx < 0) return toolJson({ error: `Change "${changeId}" not found in "${slug}".` }, true);
    const prev = changes[idx];
    let issueUrl = prev.issue_url || '';
    if (args.issue_url !== undefined) {
      const rawUrl = String(args.issue_url || '').trim().slice(0, 500);
      issueUrl = rawUrl && isSafeHttpUrl(rawUrl) ? rawUrl : '';
    }
    const updated = {
      ...prev,
      type: args.type !== undefined && CHANGE_TYPES.has(args.type) ? args.type : prev.type,
      title: args.title !== undefined && String(args.title).trim() ? String(args.title).trim().slice(0, 200) : prev.title,
      trigger: args.trigger !== undefined ? String(args.trigger || '-').trim().slice(0, 1000) : prev.trigger,
      doc_impact: args.doc_impact !== undefined ? String(args.doc_impact || '-').trim().slice(0, 500) : prev.doc_impact,
      code_impact: args.code_impact !== undefined ? String(args.code_impact || '-').trim().slice(0, 500) : prev.code_impact,
      issue_key: args.issue_key !== undefined ? String(args.issue_key || '').trim().slice(0, 60) : (prev.issue_key || ''),
      issue_url: issueUrl,
      status: args.status !== undefined && CHANGE_STATUSES.has(args.status) ? args.status : prev.status,
    };
    const nextChanges = changes.map((c, i) => (i === idx ? updated : c));
    await query(`UPDATE spec_workspaces SET changes_json = ? WHERE id = ?`, [JSON.stringify(nextChanges), cur.id]);
    return toolJson({ entry: updated, slug });
  }

  if (name === 'vault_list') {
    const kindFilter = String(args.kind || '').trim().toLowerCase();
    const catFilter = String(args.category || '').trim().toLowerCase();
    const tagFilter = String(args.tag || '').trim().toLowerCase();
    const qFilter = String(args.q || '').trim().toLowerCase();
    const rows = await query(
      `SELECT id, kind, title, category, language, content, tags, notes, is_pinned, updated_at
       FROM vault_items
       ORDER BY is_pinned DESC, updated_at DESC, id DESC`
    );
    const items = rows
      .map((r) => ({ ...r, tags: normalizeStringArray(r.tags), is_pinned: Boolean(r.is_pinned) }))
      .filter((it) => {
        if (kindFilter && it.kind !== kindFilter) return false;
        if (catFilter && String(it.category || '').toLowerCase() !== catFilter) return false;
        if (tagFilter && !it.tags.some((t) => String(t).toLowerCase() === tagFilter)) return false;
        if (qFilter) {
          const hay = `${it.title} ${it.category} ${it.notes || ''} ${it.tags.join(' ')}`.toLowerCase();
          if (!hay.includes(qFilter)) return false;
        }
        return true;
      })
      .map((it) => ({
        id: it.id,
        kind: it.kind,
        title: it.title,
        category: it.category,
        language: it.language,
        tags: it.tags,
        notes: it.notes,
        placeholders: extractPlaceholders(it.content),
      }));
    return toolJson({ count: items.length, items });
  }

  if (name === 'vault_get') {
    const target = String(args.title_or_id || '').trim().toLowerCase();
    if (!target) return toolJson({ error: 'title_or_id is required' }, true);
    const rows = await query(`SELECT * FROM vault_items ORDER BY is_pinned DESC, updated_at DESC`);
    const found = rows.find((r) => String(r.id) === target || String(r.title).toLowerCase() === target);
    if (!found) return toolJson({ error: `Vault item "${args.title_or_id}" not found.` }, true);
    return toolJson({
      item: { ...found, tags: normalizeStringArray(found.tags), is_pinned: Boolean(found.is_pinned) },
      placeholders: extractPlaceholders(found.content),
    });
  }

  if (name === 'skill_scan') {
    let content = typeof args.content === 'string' ? args.content : '';
    let skillName = '';
    if (args.slug) {
      const slug = String(args.slug).trim();
      const rows = await query(`SELECT slug, name, skill_md FROM skills WHERE slug = ? LIMIT 1`, [slug]);
      if (!rows.length) return toolJson({ error: `Skill "${slug}" not found.` }, true);
      content = rows[0].skill_md || '';
      skillName = rows[0].slug || rows[0].name || '';
    }
    if (!content.trim()) {
      return toolJson({ error: 'Provide either slug or non-empty content to scan.' }, true);
    }
    return toolJson({ report: scanSkillMarkdown(content, { name: skillName }) });
  }

  if (name === 'cms_skills_list') {
    const statusFilter = String(args.status || '').trim().toLowerCase();
    const catFilter = String(args.category || '').trim().toLowerCase();
    const rows = await query(
      `SELECT id, slug, name, version, category, summary, repo_url, download_count, status, updated_at
       FROM skills
       ORDER BY updated_at DESC, id DESC`
    );
    const items = rows.filter((r) => {
      if (statusFilter && String(r.status || '').toLowerCase() !== statusFilter) return false;
      if (catFilter && String(r.category || '').toLowerCase() !== catFilter) return false;
      return true;
    });
    return toolJson({ count: items.length, items });
  }

  if (name === 'cms_skill_upsert') {
    const slug = slugify(args.slug || args.name || '').slice(0, 160);
    if (!slug) return toolJson({ error: 'Valid slug or name is required.' }, true);
    const existingRows = await query(`SELECT * FROM skills WHERE slug = ? LIMIT 1`, [slug]);
    const skillMd = args.skill_md !== undefined ? String(args.skill_md) : (existingRows[0]?.skill_md || '');
    if (!skillMd.trim()) return toolJson({ error: 'skill_md is required.' }, true);

    const checksum = sha256Hex(skillMd);
    const status = args.status === 'published' || args.status === 'draft'
      ? args.status
      : (existingRows[0]?.status || 'draft');
    const rawRepoUrl = args.repo_url !== undefined ? String(args.repo_url || '').trim().slice(0, 500) : (existingRows[0]?.repo_url || '');
    const repoUrl = rawRepoUrl && isSafeHttpUrl(rawRepoUrl) ? rawRepoUrl : '';
    const installCmd = args.install_cmd !== undefined ? String(args.install_cmd || '').trim().slice(0, 600) : (existingRows[0]?.install_cmd || '');
    const category = String(args.category || existingRows[0]?.category || 'workflow').trim().slice(0, 80) || 'workflow';
    const version = String(args.version || existingRows[0]?.version || '1.0.0').trim().slice(0, 40) || '1.0.0';
    const summary = String(args.summary !== undefined ? args.summary : (existingRows[0]?.summary || '')).trim().slice(0, 1000);
    const skillName = String(args.name || existingRows[0]?.name || slug).trim().slice(0, 180);

    let action = 'created';
    let skillId = null;
    if (existingRows.length) {
      action = 'updated';
      skillId = existingRows[0].id;
      await query(
        `UPDATE skills
         SET name = ?, version = ?, category = ?, summary = ?, skill_md = ?,
             checksum_sha256 = ?, repo_url = ?, install_cmd = ?, status = ?
         WHERE id = ?`,
        [skillName, version, category, summary, skillMd, checksum, repoUrl || null, installCmd || null, status, skillId]
      );
    } else {
      const result = await query(
        `INSERT INTO skills (slug, name, version, category, summary, skill_md, checksum_sha256, repo_url, install_cmd, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [slug, skillName, version, category, summary, skillMd, checksum, repoUrl || null, installCmd || null, status]
      );
      skillId = result.insertId;
    }

    if (Array.isArray(args.platforms) && args.platforms.length > 0 && skillId) {
      const slugs = args.platforms.map((p) => String(p || '').trim().toLowerCase()).filter(Boolean);
      if (slugs.length > 0) {
        const platRows = await query(
          `SELECT id FROM skill_platforms WHERE slug IN (${slugs.map(() => '?').join(',')})`,
          slugs
        );
        for (const pr of platRows) {
          await query(`INSERT IGNORE INTO skill_platform_map (skill_id, platform_id) VALUES (?, ?)`, [skillId, pr.id]);
        }
      }
    }

    const rows = await query(
      `SELECT id, slug, name, version, category, summary, checksum_sha256, repo_url, install_cmd, download_count, status, updated_at
       FROM skills WHERE id = ? LIMIT 1`,
      [skillId]
    );
    const scanReport = scanSkillMarkdown(skillMd, { name: slug });
    return toolJson({ action, skill: rows[0], scan_report: scanReport });
  }

  return toolJson({ error: `Unknown tool: ${name}` }, true);
}

async function handleRpcMessage(msg, req, recordMcpClient) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') {
    return {
      jsonrpc: '2.0',
      id: msg?.id ?? null,
      error: { code: -32600, message: 'Invalid Request' },
    };
  }

  const isNotification = !Object.prototype.hasOwnProperty.call(msg, 'id') || msg.id === undefined;
  const { id, method, params = {} } = msg;

  if (isNotification) {
    if (method === 'notifications/initialized') {
      recordMcpClient?.(req, 'mcp:initialized');
    }
    return null;
  }

  try {
    if (method === 'initialize') {
      recordMcpClient?.(req, 'mcp:initialize');
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : '2025-03-26',
          capabilities: { tools: {}, prompts: {}, resources: {} },
          serverInfo: { name: 'reyhananf-spec-mcp', version: '1.1.0' },
        },
      };
    }

    if (method === 'ping') {
      recordMcpClient?.(req, 'mcp:ping');
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
    }

    if (method === 'tools/call') {
      const toolName = String(params?.name || '');
      const toolArgs = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      recordMcpClient?.(req, `tool:${toolName || 'unknown'}`);
      const toolResult = await executeTool(toolName, toolArgs);
      return { jsonrpc: '2.0', id, result: toolResult };
    }

    if (method === 'prompts/list') {
      const rows = await query(
        `SELECT title, notes, content FROM vault_items WHERE category = 'spec-workflow' AND kind = 'prompt' ORDER BY title ASC`
      );
      return {
        jsonrpc: '2.0',
        id,
        result: {
          prompts: rows.map((r) => ({
            name: r.title,
            description: r.notes || '',
            arguments: extractPlaceholders(r.content).map((argName) => ({ name: argName, required: false })),
          })),
        },
      };
    }

    if (method === 'prompts/get') {
      const promptName = String(params?.name || '').trim();
      const rows = await query(
        `SELECT title, notes, content FROM vault_items WHERE category = 'spec-workflow' AND title = ? LIMIT 1`,
        [promptName]
      );
      if (!rows.length) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: `Prompt "${promptName}" not found.` } };
      }
      const rendered = renderTemplate(rows[0].content, params?.arguments || {});
      return {
        jsonrpc: '2.0',
        id,
        result: {
          description: rows[0].notes || '',
          messages: [{ role: 'user', content: { type: 'text', text: rendered } }],
        },
      };
    }

    if (method === 'resources/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            { uri: 'cms://projects', name: 'Master Projects', mimeType: 'application/json' },
            { uri: 'cms://skills/registry', name: 'Skills Registry', mimeType: 'application/json' },
          ],
        },
      };
    }

    if (method === 'resources/read') {
      const uri = String(params?.uri || '');
      if (uri === 'cms://projects') {
        const rows = await query(`SELECT slug, name, repo_name, stack_preset, description FROM spec_projects ORDER BY updated_at DESC`);
        return {
          jsonrpc: '2.0',
          id,
          result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(rows, null, 2) }] },
        };
      }
      if (uri === 'cms://skills/registry') {
        const rows = await query(`SELECT slug, name, version, category, summary FROM skills WHERE status = 'published' ORDER BY name ASC`);
        return {
          jsonrpc: '2.0',
          id,
          result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(rows, null, 2) }] },
        };
      }
      const projMatch = uri.match(/^cms:\/\/projects\/([^/]+)$/);
      if (projMatch) {
        const rows = await query(`SELECT * FROM spec_projects WHERE LOWER(slug) = LOWER(?) LIMIT 1`, [decodeURIComponent(projMatch[1])]);
        if (!rows.length) {
          return { jsonrpc: '2.0', id, error: { code: -32002, message: 'Project resource not found' } };
        }
        return {
          jsonrpc: '2.0',
          id,
          result: { contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(rows[0], null, 2) }] },
        };
      }
      const skillMatch = uri.match(/^cms:\/\/skills\/([^/]+)\/skill\.md$/);
      if (skillMatch) {
        const rows = await query(`SELECT skill_md FROM skills WHERE slug = ? AND status = 'published' LIMIT 1`, [decodeURIComponent(skillMatch[1])]);
        if (!rows.length) {
          return { jsonrpc: '2.0', id, error: { code: -32002, message: 'Skill resource not found' } };
        }
        return {
          jsonrpc: '2.0',
          id,
          result: { contents: [{ uri, mimeType: 'text/markdown', text: rows[0].skill_md || '' }] },
        };
      }
      return { jsonrpc: '2.0', id, error: { code: -32002, message: `Resource not found: ${uri}` } };
    }

    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
  } catch (err) {
    console.error('[api/mcp] RPC error:', err?.message || 'Error');
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: 'Internal MCP error' },
    };
  }
}

export function createMcpRouter({ verifyBearerToken, recordMcpClient }) {
  const router = express.Router();

  router.use(mcpLimiter);
  router.use((req, res, next) => {
    if (!config.vaultApiToken) {
      res.status(503).json({ error: 'Remote MCP is disabled (VAULT_API_TOKEN not configured).' });
      return;
    }
    if (!verifyBearerToken(req, config.vaultApiToken)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    next();
  });

  router.get('/', (_req, res) => {
    res.setHeader('Allow', 'POST, DELETE');
    res.status(405).json({ error: 'Method Not Allowed. Use POST for stateless Streamable HTTP MCP.' });
  });

  router.delete('/', (_req, res) => {
    res.status(204).end();
  });

  router.post('/', async (req, res) => {
    const body = req.body;
    if (Array.isArray(body)) {
      const responses = [];
      for (const msg of body) {
        const out = await handleRpcMessage(msg, req, recordMcpClient);
        if (out !== null) responses.push(out);
      }
      if (!responses.length) {
        res.status(202).end();
        return;
      }
      res.json(responses);
      return;
    }

    const out = await handleRpcMessage(body, req, recordMcpClient);
    if (out === null) {
      res.status(202).end();
      return;
    }
    res.json(out);
  });

  return router;
}
