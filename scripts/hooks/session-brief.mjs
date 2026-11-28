// Kiro SessionStart hook: prints the time left, the submission items still open, the spec and
// test counts, uncommitted work and the last commit, so every Kiro session starts from the same
// picture of where the project stands.
import { execSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DEADLINE = Date.parse('2026-12-04T22:00:00Z'); // Fri Dec 4, 2:00 PM PT
const TARGET = Date.parse('2026-12-04T16:30:00Z'); // Fri Dec 4, 10:00 PM IST, our own target
const left = (ms) => {
  if (ms <= 0) return 'passed';
  const hours = Math.floor(ms / 3_600_000);
  return `${Math.floor(hours / 24)} days ${hours % 24} hours`;
};
const read = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
};
const git = (args) => {
  try {
    return execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
};

// Submission items still open, from the checklist.
const checklist = read('Documents/submission-checklist.md');
const required = checklist.split('## Required in the submission')[1]?.split('\n## ')[0] ?? '';
const open = [...required.matchAll(/^- \[ \] \*\*([^*]+)\*\*/gm)].map((m) => m[1].replace(/[.:]$/, ''));

// Specs and properties.
let specs = 0;
let properties = 0;
try {
  for (const dir of readdirSync('.kiro/specs')) {
    if (!statSync(join('.kiro/specs', dir)).isDirectory()) continue;
    specs++;
    properties += (read(join('.kiro/specs', dir, 'design.md')).match(/^\*\*Property \d+:/gm) ?? []).length;
  }
} catch {
  // No specs yet.
}

const dirty = git('status --porcelain').split(/\r?\n/).filter((l) => l && !/^ M Documents\/screenshots\//.test(l));
const now = Date.now();
console.log(
  [
    'Ghostlight Isles session brief',
    `- Kiroween deadline: ${left(DEADLINE - now)} left (our submit target: ${left(TARGET - now)})`,
    `- Still open for the submission: ${open.length ? open.join('; ') : 'nothing'}`,
    `- Specs: ${specs}, with ${properties} numbered properties (npm run check:specs keeps every one tested)`,
    `- Uncommitted: ${dirty.length ? `${dirty.length} file${dirty.length === 1 ? '' : 's'}` : 'nothing'}`,
    `- Last commit: ${git('log -1 --format="%h %s (%cr)"') || 'none'}`,
    '- Hooks guard commits (tests, types, specs, assets, secrets) and pushes (build and smoke test).',
  ].join('\n'),
);
