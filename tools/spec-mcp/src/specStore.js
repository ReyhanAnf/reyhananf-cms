import fs from 'node:fs/promises';
import path from 'node:path';
import { buildDocTemplates } from './templates/docs.js';
import {
  resolveFeaturesRoot,
  resolveSafeFeatureDir,
  validateDocName,
} from './validators.js';

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function initFeatureSpec({
  workspaceRoot,
  featureSlug,
  mode = 'full',
  title,
  summary,
  overwrite = false,
}) {
  const { validSlug, targetDir } = resolveSafeFeatureDir(workspaceRoot, featureSlug);
  const selectedDocs = mode === 'lite'
    ? ['SPEC.md', 'CHANGES.md']
    : ['PRD.md', 'SPEC.md', 'FLOW.md', 'TASKS.md', 'CHANGES.md'];

  if (!overwrite) {
    const existing = [];
    for (const docName of selectedDocs) {
      if (await pathExists(path.join(targetDir, docName))) {
        existing.push(docName);
      }
    }
    if (existing.length > 0) {
      throw new Error(
        `Feature "${validSlug}" already has existing files: ${existing.join(', ')}. Set overwrite=true to replace them.`
      );
    }
  }

  await fs.mkdir(targetDir, { recursive: true });
  const templates = buildDocTemplates({
    slug: validSlug,
    title: title || validSlug,
    summary,
    dateIso: new Date().toISOString().slice(0, 10),
  });

  const written = [];
  for (const docName of selectedDocs) {
    const filePath = path.join(targetDir, docName);
    await fs.writeFile(filePath, templates[docName], 'utf8');
    written.push(docName);
  }

  return {
    feature_slug: validSlug,
    mode,
    dir: targetDir,
    files: written,
  };
}

export async function listFeatureSpecs({ workspaceRoot }) {
  const featuresRoot = resolveFeaturesRoot(workspaceRoot);
  if (!(await pathExists(featuresRoot))) {
    return { root: featuresRoot, features: [] };
  }

  const entries = await fs.readdir(featuresRoot, { withFileTypes: true });
  const features = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const featureDir = path.join(featuresRoot, entry.name);
    const files = (await fs.readdir(featureDir)).filter((f) => f.endsWith('.md')).sort();

    let crCount = 0;
    if (files.includes('CHANGES.md')) {
      const changesContent = await fs.readFile(path.join(featureDir, 'CHANGES.md'), 'utf8');
      const matches = changesContent.match(/^##\s+CR-\d+/gm);
      crCount = matches ? matches.length : 0;
    }

    let tasksDone = 0;
    let tasksTotal = 0;
    if (files.includes('TASKS.md')) {
      const tasksContent = await fs.readFile(path.join(featureDir, 'TASKS.md'), 'utf8');
      const doneMatches = tasksContent.match(/^\s*-\s*\[[xX]\]\s+/gm);
      const todoMatches = tasksContent.match(/^\s*-\s*\[\s\]\s+/gm);
      tasksDone = doneMatches ? doneMatches.length : 0;
      tasksTotal = tasksDone + (todoMatches ? todoMatches.length : 0);
    }

    features.push({
      slug: entry.name,
      files,
      cr_count: crCount,
      tasks_done: tasksDone,
      tasks_total: tasksTotal,
    });
  }

  features.sort((a, b) => a.slug.localeCompare(b.slug));
  return { root: featuresRoot, features };
}

export async function logFeatureChange({
  workspaceRoot,
  featureSlug,
  type,
  title,
  trigger,
  docImpact = '-',
  codeImpact = '-',
  status = 'proposed',
}) {
  const { validSlug, targetDir } = resolveSafeFeatureDir(workspaceRoot, featureSlug);
  await fs.mkdir(targetDir, { recursive: true });
  const changesPath = path.join(targetDir, 'CHANGES.md');

  let content = '';
  if (await pathExists(changesPath)) {
    content = await fs.readFile(changesPath, 'utf8');
  } else {
    content = buildDocTemplates({ slug: validSlug })['CHANGES.md'];
  }

  let maxNum = 0;
  const re = /^##\s+CR-(\d+)/gm;
  let match;
  while ((match = re.exec(content)) !== null) {
    const n = Number(match[1]);
    if (Number.isFinite(n) && n > maxNum) maxNum = n;
  }

  const nextId = `CR-${String(maxNum + 1).padStart(3, '0')}`;
  const dateIso = new Date().toISOString().slice(0, 10);
  const entry = [
    '',
    `## ${nextId} | ${dateIso} | ${type} | status: ${status}`,
    `- **Judul:** ${title}`,
    `- **Trigger:** ${trigger}`,
    `- **Dampak Dokumen:** ${docImpact}`,
    `- **Dampak Kode:** ${codeImpact}`,
    '',
  ].join('\n');

  const updated = content.trimEnd() + '\n' + entry;
  await fs.writeFile(changesPath, updated, 'utf8');

  return {
    id: nextId,
    feature_slug: validSlug,
    path: changesPath,
    entry: entry.trim(),
  };
}

export async function readFeatureDoc({ workspaceRoot, featureSlug, docName }) {
  const validDoc = validateDocName(docName);
  const { validSlug, targetDir } = resolveSafeFeatureDir(workspaceRoot, featureSlug);
  const filePath = path.resolve(targetDir, validDoc);
  if (!filePath.startsWith(targetDir + path.sep)) {
    throw new Error(`Path traversal rejected for doc "${validDoc}".`);
  }
  const content = await fs.readFile(filePath, 'utf8');
  return {
    feature_slug: validSlug,
    doc: validDoc,
    path: filePath,
    content,
  };
}
