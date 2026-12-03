// Kiro Stop hook: before the agent hands a turn back with uncommitted work, that work must
// type-check and pass the spec and integration checks, and changed game rules must pass their
// simulation tests. The full tests and the browser smoke test stay with the commit and push gates.
// It reads changes from git, so it sees files written by shell commands, which Kiro's file hooks
// don't. A failure exits 1, so Kiro sends the errors back to the agent, which fixes them before
// stopping. The same failure three times in a row lets the turn end with a warning, so a broken
// setup can't trap the agent.
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const STATE_DIR = 'node_modules/.cache/ghostlight-hooks';
const STATE = `${STATE_DIR}/finish-line.json`;
/** The fingerprint of src/sim's changes when the simulation tests last passed here. */
const SIM_GREEN = `${STATE_DIR}/sim-green.txt`;
const CHECKS = [
  ['npm run typecheck', 'type check'],
  ['npm run check:specs', 'spec check'],
  ['npm run check:integration', 'integration check'],
];
export const MAX_REPEATS = 3;

/** Whether to send a failure back: the same failure as last time counts up, a new one starts at 1. */
export function decide(previous, failure) {
  const count = previous && previous.key === failure.key ? previous.count + 1 : 1;
  return { block: count < MAX_REPEATS, state: { key: failure.key, count } };
}

function main() {
  const run = (command) => execSync(command, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 }).toString();
  let dirty = '';
  try {
    dirty = run('git status --porcelain -- src scripts .kiro Documents README.md package.json').trim();
  } catch {
    return 0;
  }
  if (!dirty) return 0;
  // Changed game rules need their tests, however the files were written (file hooks miss shell
  // writes; git doesn't). Skipped when the rules are as they were at the last green run.
  const checks = [...CHECKS];
  let simPrint = '';
  try {
    const status = run('git status --porcelain -- src/sim');
    simPrint = status ? `${status}\n${run('git diff HEAD -- src/sim')}`.length + ':' + hash(`${status}\n${run('git diff HEAD -- src/sim')}`) : '';
  } catch {
    simPrint = '';
  }
  let green = '';
  try {
    green = readFileSync(SIM_GREEN, 'utf8');
  } catch {
    green = '';
  }
  if (simPrint && simPrint !== green) checks.push(['npm run test:sim', 'simulation tests']);
  for (const [command, label] of checks) {
    try {
      run(command);
    } catch (error) {
      const output = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim().slice(-1800);
      let previous = null;
      try {
        previous = JSON.parse(readFileSync(STATE, 'utf8'));
      } catch {
        previous = null;
      }
      const { block, state } = decide(previous, { key: `${label}\n${output.slice(-400)}` });
      mkdirSync(STATE_DIR, { recursive: true });
      writeFileSync(STATE, JSON.stringify(state));
      if (!block) {
        process.stderr.write(`Finish line: the ${label} has failed ${MAX_REPEATS} times in a row with the same errors, so the turn ends here. Fix this first next time:\n${output}\n`);
        return 0;
      }
      process.stderr.write(`Finish line: the work isn't done yet, because the ${label} fails (\`${command}\`). Fix it before stopping:\n${output}\n`);
      return 1;
    }
  }
  rmSync(STATE, { force: true });
  if (simPrint) {
    mkdirSync(STATE_DIR, { recursive: true });
    writeFileSync(SIM_GREEN, simPrint);
  }
  return 0;
}

/** FNV-1a of some text, as hex. */
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit(main());
