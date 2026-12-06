#!/usr/bin/env node
// Syncs GitHub labels from .github/labels.json using the gh CLI.
// Run manually by the repository owner:
//   node scripts/sync-labels.mjs [--dry-run] [--repo owner/repo]

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const labelsPath = join(root, '.github/labels.json');

function parseArgs(argv) {
  let dryRun = false;
  let repo = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--repo') {
      repo = argv[i + 1] || null;
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/sync-labels.mjs [--dry-run] [--repo owner/repo]');
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { dryRun, repo };
}

function main() {
  const { dryRun, repo } = parseArgs(process.argv.slice(2));
  const labels = JSON.parse(readFileSync(labelsPath, 'utf8'));
  if (!Array.isArray(labels) || labels.length === 0) {
    throw new Error(`Expected non-empty array in ${labelsPath}`);
  }

  for (const label of labels) {
    const { name, color, description } = label;
    if (!name || !/^[0-9a-fA-F]{6}$/.test(color || '') || !description) {
      throw new Error(`Invalid label entry: ${JSON.stringify(label)}`);
    }
    const args = [
      'label',
      'create',
      name,
      '--color',
      color,
      '--description',
      description,
      '--force',
    ];
    if (repo) {
      args.push('--repo', repo);
    }
    if (dryRun) {
      console.log(`gh ${args.map((a) => (a.includes(' ') ? JSON.stringify(a) : a)).join(' ')}`);
    } else {
      execFileSync('gh', args, { stdio: 'inherit' });
    }
  }
}

main();
