// Kiro PreToolUse hook: blocks `git commit` unless no secret or .env file is staged, and the
// tests, the type check, the spec check and the asset credit check pass. Exit code 2 blocks the
// tool call and sends stderr back to the agent.
import { execSync } from 'node:child_process';
import { findSecrets } from './secrets.mjs';
import { runsGit } from './git-command.mjs';

let input = '';
if (!process.stdin.isTTY) {
  for await (const chunk of process.stdin) input += chunk;
}
if (!runsGit(input, 'commit')) process.exit(0);

const block = (message) => {
  process.stderr.write(`Commit blocked: ${message}\n`);
  process.exit(2);
};

// 1. Secrets: nothing staged may add a secret, and .env files never go in.
const run = (command) => execSync(command, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).toString();
try {
  const staged = run('git diff --cached --name-only').split(/\r?\n/).filter(Boolean);
  const envFiles = staged.filter((f) => /(^|\/)\.env(\.|$)/.test(f) && !f.endsWith('.env.example'));
  if (envFiles.length) block(`${envFiles.join(', ')} is staged. .env files hold secrets and stay out of git: run git restore --staged ${envFiles[0]}.`);
  const added = run('git diff --cached -U0 --no-color')
    .split(/\r?\n/)
    .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    .join('\n');
  const found = findSecrets(added);
  if (found.length) block(`the staged changes add ${found.map((f) => `${f.kind} (${f.sample})`).join(', ')}. Move it to .env or Netlify's environment variables, and rotate it if it was ever shared.`);
} catch (error) {
  if (error && typeof error === 'object' && 'status' in error && error.status === 2) throw error;
  // Not in a git repo: nothing staged to scan.
}

// 2. The checks every commit must pass.
const checks = [
  ['npm test', 'tests'],
  ['npm run typecheck', 'type check'],
  ['npm run check:specs', 'spec check (every property has a tagged test, docs state the right counts)'],
  ['npm run check:assets', 'asset credit check'],
  ['npm run check:integration', 'integration check (every troop and defense in the design doc, ghosts told apart in one place, every server module wired in)'],
  ['npm run check:hooks', 'hook self-test'],
];
for (const [command, label] of checks) {
  try {
    execSync(command, { stdio: 'pipe' });
  } catch (error) {
    const output = `${error.stdout ?? ''}${error.stderr ?? ''}`.slice(-2000);
    block(`the ${label} failed (\`${command}\`).\n${output}`);
  }
}
process.exit(0);
