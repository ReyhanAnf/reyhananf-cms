#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { config } from './config.js';
import {
  fetchPublicProfile,
  fetchSkillMarkdown,
  fetchSkillRegistry,
  fetchSpecProjects,
  fetchSpecWorkspaces,
  fetchVaultItems,
  pushSpecChange,
  sendMcpPing,
  updateSpecChange,
  upsertSpecProject,
  upsertSpecWorkspace,
} from './cmsClient.js';
import {
  initFeatureSpec,
  listFeatureSpecs,
  logFeatureChange,
  readFeatureDoc,
} from './specStore.js';
import { extractPlaceholders, renderTemplate } from './validators.js';

const server = new McpServer({
  name: 'reyhananf-spec-mcp',
  version: '1.0.0',
});

function jsonResult(payload) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
  };
}

async function getPromptTemplate(title) {
  const vault = await fetchVaultItems({ category: 'spec-workflow' });
  const match = vault.items.find((item) => item.title === title);
  if (match) {
    return { source: vault.source, content: match.content };
  }
  const fallback = await fetchVaultItems({ category: 'spec-workflow' }, { vaultApiToken: '' });
  const fbMatch = fallback.items.find((item) => item.title === title);
  return {
    source: 'local_fallback',
    content: fbMatch ? fbMatch.content : `Template "${title}" not found.`,
  };
}

// -------------------------
// Tools
// -------------------------
server.tool(
  'spec_init',
  'Scaffold docs/features/<feature_slug>/ with standard PRD/SPEC/FLOW/TASKS/CHANGES markdown templates.',
  {
    feature_slug: z.string().describe('Lowercase kebab-case slug, e.g. shortener-redirect-fix'),
    mode: z.enum(['lite', 'full']).default('full').describe('lite = SPEC+CHANGES, full = all 5 docs'),
    title: z.string().optional().describe('Human readable feature title'),
    summary: z.string().optional().describe('Short problem/goal summary'),
    workspace_root: z.string().optional().describe('Target repo root path (defaults to SPEC_WORKSPACE_ROOT)'),
    overwrite: z.boolean().default(false).describe('Allow overwriting existing spec files'),
  },
  async (args) => {
    const result = await initFeatureSpec({
      workspaceRoot: args.workspace_root || config.workspaceRoot,
      featureSlug: args.feature_slug,
      mode: args.mode,
      title: args.title,
      summary: args.summary,
      overwrite: args.overwrite,
    });
    return jsonResult(result);
  }
);

server.tool(
  'spec_list',
  'List all feature spec packs under docs/features/ along with task progress and change log count.',
  {
    workspace_root: z.string().optional().describe('Target repo root path (defaults to SPEC_WORKSPACE_ROOT)'),
  },
  async (args) => {
    const result = await listFeatureSpecs({
      workspaceRoot: args.workspace_root || config.workspaceRoot,
    });
    return jsonResult(result);
  }
);

server.tool(
  'spec_log_change',
  'Append a structured CR-NNN entry (bug, spec_gap, or change_request) to docs/features/<slug>/CHANGES.md.',
  {
    feature_slug: z.string().describe('Lowercase kebab-case slug'),
    type: z.enum(['bug', 'spec_gap', 'change_request']),
    title: z.string().min(3),
    trigger: z.string().min(3),
    doc_impact: z.string().optional().default('-'),
    code_impact: z.string().optional().default('-'),
    status: z.enum(['proposed', 'approved', 'rejected', 'done']).optional().default('proposed'),
    workspace_root: z.string().optional(),
  },
  async (args) => {
    const result = await logFeatureChange({
      workspaceRoot: args.workspace_root || config.workspaceRoot,
      featureSlug: args.feature_slug,
      type: args.type,
      title: args.title,
      trigger: args.trigger,
      docImpact: args.doc_impact,
      codeImpact: args.code_impact,
      status: args.status,
    });
    return jsonResult(result);
  }
);

server.tool(
  'vault_list',
  'List prompts and snippets from reyhananf-cms Vault (falls back to local templates if offline or token unset).',
  {
    kind: z.enum(['prompt', 'snippet']).optional(),
    category: z.string().optional(),
    tag: z.string().optional(),
    q: z.string().optional(),
  },
  async (args) => {
    const result = await fetchVaultItems(args);
    return jsonResult({
      source: result.source,
      reason: result.reason,
      count: result.items.length,
      items: result.items.map((item) => ({
        id: item.id,
        kind: item.kind,
        title: item.title,
        category: item.category,
        language: item.language,
        tags: item.tags,
        notes: item.notes,
        is_pinned: Boolean(item.is_pinned),
        placeholders: extractPlaceholders(item.content),
      })),
    });
  }
);

server.tool(
  'vault_get',
  'Get full content of a Vault prompt/snippet by exact title or ID, including detected {{placeholders}}.',
  {
    title_or_id: z.string().min(1),
  },
  async ({ title_or_id }) => {
    const result = await fetchVaultItems({});
    const target = String(title_or_id).trim().toLowerCase();
    const item = result.items.find(
      (it) => String(it.id).toLowerCase() === target || String(it.title).toLowerCase() === target
    );
    if (!item) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Vault item "${title_or_id}" not found (source: ${result.source}).` }],
      };
    }
    return jsonResult({
      source: result.source,
      item,
      placeholders: extractPlaceholders(item.content),
    });
  }
);

server.tool(
  'cms_get_context',
  'Fetch safe public context from reyhananf-cms (profile + skills summary) and detect local workspace docs.',
  {
    workspace_root: z.string().optional(),
  },
  async (args) => {
    const root = path.resolve(args.workspace_root || config.workspaceRoot);
    const localFiles = [];
    for (const candidate of ['README.md', 'AGENTS.md', 'package.json']) {
      try {
        await fs.access(path.join(root, candidate));
        localFiles.push(candidate);
      } catch {
        // ignore missing
      }
    }

    const [profileRes, skillsRes] = await Promise.allSettled([
      fetchPublicProfile(),
      fetchSkillRegistry(),
    ]);

    return jsonResult({
      cms_base_url: config.cmsBaseUrl,
      workspace_root: root,
      local_files_detected: localFiles,
      profile: profileRes.status === 'fulfilled'
        ? {
            full_name: profileRes.value?.profile?.full_name,
            role_title: profileRes.value?.profile?.role_title,
            working_with: profileRes.value?.profile?.working_with,
          }
        : { error: 'Unavailable' },
      skills: skillsRes.status === 'fulfilled'
        ? (skillsRes.value?.skills || []).map((s) => ({
            slug: s.slug,
            name: s.name,
            version: s.version,
            category: s.category,
          }))
        : { error: 'Unavailable' },
    });
  }
);

server.tool(
  'cms_projects_list',
  'List Master Projects from Spec Studio in reyhananf-cms (requires SPEC_VAULT_API_TOKEN).',
  {},
  async () => {
    const res = await fetchSpecProjects();
    return jsonResult({
      source: res.source,
      reason: res.reason,
      count: res.items.length,
      items: res.items.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        repo_name: p.repo_name,
        stack_preset: p.stack_preset,
        updated_at: p.updated_at,
      })),
    });
  }
);

server.tool(
  'cms_project_get',
  'Get full rules_md and architecture_md for a Master Project from reyhananf-cms so the AI conversation follows server rules.',
  {
    slug: z.string().min(1),
  },
  async ({ slug }) => {
    const res = await fetchSpecProjects({ slug });
    if (res.source !== 'cms') {
      return {
        isError: true,
        content: [{ type: 'text', text: `Spec Projects API unavailable (${res.reason || res.source}).` }],
      };
    }
    const item = res.items.find((p) => p.slug === slug);
    if (!item) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Master project "${slug}" not found in CMS.` }],
      };
    }
    return jsonResult({ source: res.source, project: item });
  }
);

server.tool(
  'cms_project_upsert',
  'Create or update a Master Project (rules_md, architecture_md, stack_preset) in Spec Studio on reyhananf-cms.',
  {
    slug: z.string().min(1),
    name: z.string().optional(),
    repo_name: z.string().optional(),
    stack_preset: z.string().optional(),
    description: z.string().optional(),
    rules_md: z.string().optional(),
    architecture_md: z.string().optional(),
  },
  async (args) => {
    const result = await upsertSpecProject(args);
    return jsonResult(result);
  }
);

server.tool(
  'cms_specs_list',
  'List live Spec Studio workspaces saved in reyhananf-cms (requires SPEC_VAULT_API_TOKEN).',
  {
    stage: z.enum(['discovery', 'spec', 'approved', 'in_progress', 'audit', 'done']).optional(),
    project_slug: z.string().optional(),
  },
  async (args) => {
    const res = await fetchSpecWorkspaces({ stage: args.stage, project_slug: args.project_slug });
    return jsonResult({
      source: res.source,
      reason: res.reason,
      count: res.items.length,
      items: res.items.map((ws) => ({
        id: ws.id,
        slug: ws.slug,
        project_slug: ws.project_slug,
        project_name: ws.project_name,
        title: ws.title,
        repo_name: ws.repo_name,
        stack_preset: ws.stack_preset,
        mode: ws.mode,
        stage: ws.stage,
        tasks_done: (ws.tasks_json || []).filter((t) => t.done).length,
        tasks_total: (ws.tasks_json || []).length,
        changes_count: (ws.changes_json || []).length,
        updated_at: ws.updated_at,
      })),
    });
  }
);

server.tool(
  'cms_spec_upsert',
  'Push finalized PRD, SPEC, FLOW, TASKS, or stage from an AI conversation directly to Spec Studio on reyhananf-cms.',
  {
    slug: z.string().min(1),
    title: z.string().optional(),
    project_slug: z.string().optional(),
    repo_name: z.string().optional(),
    stack_preset: z.string().optional(),
    mode: z.enum(['lite', 'full']).optional(),
    stage: z.enum(['discovery', 'spec', 'approved', 'in_progress', 'audit', 'done']).optional(),
    summary: z.string().optional(),
    prd_md: z.string().optional(),
    spec_md: z.string().optional(),
    flow_md: z.string().optional(),
    tasks_json: z.array(z.object({
      id: z.string(),
      title: z.string(),
      files: z.string().optional().default(''),
      details: z.string().optional().default(''),
      done: z.boolean().optional().default(false),
    })).optional(),
    tags: z.array(z.string()).optional(),
  },
  async (args) => {
    const result = await upsertSpecWorkspace(args);
    return jsonResult(result);
  }
);

server.tool(
  'cms_spec_log_change',
  'Push a bug, spec_gap, or change_request directly into a Spec Studio workspace on reyhananf-cms.',
  {
    slug: z.string().min(1),
    type: z.enum(['bug', 'spec_gap', 'change_request']),
    title: z.string().min(3),
    trigger: z.string().min(3),
    doc_impact: z.string().optional().default('-'),
    code_impact: z.string().optional().default('-'),
    issue_key: z.string().optional().default(''),
    issue_url: z.string().optional().default(''),
    status: z.enum(['proposed', 'approved', 'rejected', 'done']).optional().default('proposed'),
  },
  async ({ slug, ...payload }) => {
    const result = await pushSpecChange(slug, payload);
    return jsonResult(result);
  }
);

server.tool(
  'cms_spec_update_change',
  'Update status or details of an existing bug/CR entry (e.g. mark CR-001 as done after fixing).',
  {
    slug: z.string().min(1),
    change_id: z.string().min(1),
    type: z.enum(['bug', 'spec_gap', 'change_request']).optional(),
    title: z.string().optional(),
    trigger: z.string().optional(),
    doc_impact: z.string().optional(),
    code_impact: z.string().optional(),
    issue_key: z.string().optional(),
    issue_url: z.string().optional(),
    status: z.enum(['proposed', 'approved', 'rejected', 'done']).optional(),
  },
  async ({ slug, change_id, ...payload }) => {
    const result = await updateSpecChange(slug, change_id, payload);
    return jsonResult(result);
  }
);

server.tool(
  'cms_spec_get',
  'Get full PRD, SPEC, FLOW, TASKS, and CHANGES for one Spec Studio workspace from reyhananf-cms.',
  {
    slug: z.string().min(1),
  },
  async ({ slug }) => {
    const res = await fetchSpecWorkspaces({ slug });
    if (res.source !== 'cms') {
      return {
        isError: true,
        content: [{ type: 'text', text: `Specs API unavailable (${res.reason || res.source}).` }],
      };
    }
    const item = res.items.find((ws) => ws.slug === slug);
    if (!item) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Spec workspace "${slug}" not found in CMS.` }],
      };
    }
    return jsonResult({ source: res.source, item });
  }
);

// -------------------------
// Prompts
// -------------------------
server.prompt(
  'spec_architect',
  'Read-only architecture & spec planning prompt (creates PRD/SPEC/FLOW/TASKS and stops at gate).',
  {
    feature_slug: z.string(),
    problem_and_goal: z.string(),
    mode: z.enum(['lite', 'full']).optional(),
    actors: z.string().optional(),
    constraints: z.string().optional(),
  },
  async (args) => {
    const tpl = await getPromptTemplate('spec_architect');
    const rendered = renderTemplate(tpl.content, {
      feature_slug: args.feature_slug,
      mode: args.mode || 'full',
      problem_and_goal: args.problem_and_goal,
      actors: args.actors || 'Developer / End User',
      constraints: args.constraints || 'Ikuti konvensi repo dan minimalkan blast radius.',
    });
    return {
      messages: [
        { role: 'user', content: { type: 'text', text: rendered } },
      ],
    };
  }
);

server.prompt(
  'spec_review',
  'Read-only critical review prompt for an existing feature spec pack.',
  {
    feature_slug: z.string(),
    focus: z.string().optional(),
  },
  async (args) => {
    const tpl = await getPromptTemplate('spec_review');
    const rendered = renderTemplate(tpl.content, {
      feature_slug: args.feature_slug,
      focus: args.focus || 'Kelengkapan kontrak, edge cases, keamanan, dan kompatibilitas mundur.',
    });
    return {
      messages: [
        { role: 'user', content: { type: 'text', text: rendered } },
      ],
    };
  }
);

server.prompt(
  'spec_execute',
  'Focused prompt that locks the agent to execute exactly one task_id from TASKS.md.',
  {
    feature_slug: z.string(),
    task_id: z.string(),
  },
  async (args) => {
    const tpl = await getPromptTemplate('spec_execute');
    const rendered = renderTemplate(tpl.content, {
      feature_slug: args.feature_slug,
      task_id: args.task_id,
    });
    return {
      messages: [
        { role: 'user', content: { type: 'text', text: rendered } },
      ],
    };
  }
);

server.prompt(
  'spec_triage',
  'Read-only bug, spec_gap, and change_request triage prompt.',
  {
    feature_slug: z.string(),
    report: z.string(),
  },
  async (args) => {
    const tpl = await getPromptTemplate('spec_triage');
    const rendered = renderTemplate(tpl.content, {
      feature_slug: args.feature_slug,
      report: args.report,
    });
    return {
      messages: [
        { role: 'user', content: { type: 'text', text: rendered } },
      ],
    };
  }
);

server.prompt(
  'spec_audit',
  'Post-implementation audit prompt comparing git diff against SPEC.md and Acceptance Criteria.',
  {
    feature_slug: z.string(),
  },
  async (args) => {
    const tpl = await getPromptTemplate('spec_audit');
    const rendered = renderTemplate(tpl.content, {
      feature_slug: args.feature_slug,
    });
    return {
      messages: [
        { role: 'user', content: { type: 'text', text: rendered } },
      ],
    };
  }
);

// -------------------------
// Resources
// -------------------------
server.resource(
  'feature-doc',
  new ResourceTemplate('spec://{feature_slug}/{doc}', { list: undefined }),
  async (uri, { feature_slug, doc }) => {
    const result = await readFeatureDoc({
      workspaceRoot: config.workspaceRoot,
      featureSlug: String(feature_slug),
      docName: String(doc),
    });
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: result.content,
        },
      ],
    };
  }
);

server.resource(
  'cms-skill-md',
  new ResourceTemplate('cms://skills/{slug}/skill.md', { list: undefined }),
  async (uri, { slug }) => {
    const markdown = await fetchSkillMarkdown(String(slug));
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: markdown,
        },
      ],
    };
  }
);

server.resource(
  'cms-skills-registry',
  'cms://context/skills',
  async (uri) => {
    const registry = await fetchSkillRegistry();
    return {
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(registry, null, 2),
        },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[spec-mcp] Started stdio server.');
  if (config.vaultApiToken) {
    sendMcpPing('connected').catch(() => {});
    const timer = setInterval(() => {
      sendMcpPing('heartbeat').catch(() => {});
    }, 60000);
    if (typeof timer.unref === 'function') timer.unref();
  }
}

main().catch((err) => {
  console.error('[spec-mcp] Fatal error:', err);
  process.exit(1);
});
