import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fetchVaultItems } from '../src/cmsClient.js';
import {
  initFeatureSpec,
  listFeatureSpecs,
  logFeatureChange,
  readFeatureDoc,
} from '../src/specStore.js';
import {
  extractPlaceholders,
  renderTemplate,
  validateDocName,
  validateSlug,
} from '../src/validators.js';

let tempRoot = '';

before(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'spec-mcp-test-'));
});

after(async () => {
  if (tempRoot) {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
});

test('validateSlug accepts valid kebab-case and rejects traversal/invalid slugs', () => {
  assert.equal(validateSlug('auth-refresh-token'), 'auth-refresh-token');
  assert.equal(validateSlug('v2-api'), 'v2-api');
  assert.throws(() => validateSlug('../secret'));
  assert.throws(() => validateSlug('UpperCase'));
  assert.throws(() => validateSlug('ab'));
  assert.throws(() => validateSlug('has space'));
});

test('validateDocName enforces strict allowlist', () => {
  assert.equal(validateDocName('SPEC.md'), 'SPEC.md');
  assert.throws(() => validateDocName('../../.env'));
  assert.throws(() => validateDocName('README.md'));
});

test('placeholder extraction and template rendering', () => {
  const tpl = 'Slug: {{feature_slug}}, Task: {{task_id}}, Repeat: {{feature_slug}}';
  assert.deepEqual(extractPlaceholders(tpl), ['feature_slug', 'task_id']);
  assert.equal(
    renderTemplate(tpl, { feature_slug: 'demo-feat', task_id: 'T1' }),
    'Slug: demo-feat, Task: T1, Repeat: demo-feat'
  );
});

test('spec_init creates full pack, guards overwrite, and supports lite mode', async () => {
  const full = await initFeatureSpec({
    workspaceRoot: tempRoot,
    featureSlug: 'full-feature',
    mode: 'full',
    title: 'Full Feature',
    summary: 'Testing full mode',
  });
  assert.deepEqual(full.files, ['PRD.md', 'SPEC.md', 'FLOW.md', 'TASKS.md', 'CHANGES.md']);

  await assert.rejects(() =>
    initFeatureSpec({
      workspaceRoot: tempRoot,
      featureSlug: 'full-feature',
      mode: 'full',
    })
  );

  const lite = await initFeatureSpec({
    workspaceRoot: tempRoot,
    featureSlug: 'lite-feature',
    mode: 'lite',
    title: 'Lite Feature',
  });
  assert.deepEqual(lite.files, ['SPEC.md', 'CHANGES.md']);
});

test('spec_log_change auto-increments CR IDs and spec_list summarizes packs', async () => {
  const first = await logFeatureChange({
    workspaceRoot: tempRoot,
    featureSlug: 'full-feature',
    type: 'spec_gap',
    title: 'Handle 413 payload too large',
    trigger: 'Upload > 5MB returned 500',
    docImpact: 'SPEC.md',
    codeImpact: 'src/routes/upload.js',
  });
  assert.equal(first.id, 'CR-001');

  const second = await logFeatureChange({
    workspaceRoot: tempRoot,
    featureSlug: 'full-feature',
    type: 'bug',
    title: 'Fix empty tag filter',
    trigger: 'Empty string query returned no items',
    status: 'done',
  });
  assert.equal(second.id, 'CR-002');

  const list = await listFeatureSpecs({ workspaceRoot: tempRoot });
  const fullEntry = list.features.find((f) => f.slug === 'full-feature');
  assert.ok(fullEntry);
  assert.equal(fullEntry.cr_count, 2);
  assert.equal(fullEntry.tasks_total, 3);
  assert.equal(fullEntry.tasks_done, 0);

  const doc = await readFeatureDoc({
    workspaceRoot: tempRoot,
    featureSlug: 'full-feature',
    docName: 'CHANGES.md',
  });
  assert.match(doc.content, /## CR-001/);
  assert.match(doc.content, /## CR-002/);
});

test('fetchVaultItems falls back cleanly when token is unset', async () => {
  const res = await fetchVaultItems({ category: 'spec-workflow' }, { vaultApiToken: '' });
  assert.equal(res.source, 'local_fallback');
  assert.ok(res.items.length >= 5);
  assert.ok(res.items.some((i) => i.title === 'spec_architect'));
  assert.ok(res.items.some((i) => i.title === 'spec_triage'));
});
