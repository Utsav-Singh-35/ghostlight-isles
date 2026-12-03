// Kiro shell hooks for the files a shell command writes. Kiro's file-save and file-create hooks
// fire only for the agent's own write tools, and much of this project is edited through shell
// commands (PowerShell here), so those writes went unchecked: changing balance.ts through
// PowerShell never woke the design-doc hook. `before` (PreToolUse, shell) notes every watched
// file's size and time; `after` (PostToolUse, shell) finds what the command changed, logs it and
// saves the reminders the file hooks would have given. The idea came from a Kiroween 2026 write-up
// whose hooks saw about 5% of the writes.
import { appendFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const STATE_DIR = 'node_modules/.cache/ghostlight-hooks';
const STATE = `${STATE_DIR}/shell-before.json`;
const PENDING = `${STATE_DIR}/shell-pending.txt`;
const WATCHED = ['src', 'public', '.kiro/specs'];

/** What to do about each kind of file, in the words of the matching file hook. */
const RULES = [
  { test: /^src\/sim\/troops\.ts$/, say: 'troops.ts changed: if a troop type was added, wire it in (names, stats, Tavern role, ghost list, meshes, design doc) and run `npm run check:integration`.' },
  { test: /^src\/sim\/layout\.ts$/, say: 'layout.ts changed: if a defense type was added, wire it in (names, costs, stats, meshes, base panel role, design doc).' },
  { test: /^src\/sim\/balance\.ts$/, say: 'balance.ts changed: bring Documents/game-design.md into line (and the README and Devpost text for headline numbers).' },
  { test: /^src\/sim\/.+\.ts$/, say: 'Game rules changed: run `npm run test:sim` and act on any shrunk counterexample.' },
  { test: /^src\/server\/[A-Za-z]+\.ts$/, created: true, say: 'New server module: name the spec that covers it, import it in src/server/api.ts if it has routes, and test it through testServer.' },
  { test: /^src\/sim\/[A-Za-z]+\.ts$/, created: true, say: 'New rules module: name the spec that covers it, or write the spec first.' },
  { test: /^src\/(render|ui)\/.+\.(ts|css)$/, say: 'Rendering or interface changed: keep to 150 draw calls and 4 point lights, and look at a screenshot (`npm run shots`) before committing.' },
  { test: /^public\/(models|audio|textures|fonts)\//, say: 'New asset: run `npm run check:assets` and credit it in Documents/credits.md.' },
  { test: /^\.kiro\/specs\/[^/]+\/design\.md$/, say: 'A design changed: every property needs a test tagged `Feature: <spec>, Property N` (`npm run check:specs`).' },
];

/** The reminders for files a command changed (`created` are new files), each once, in rule order. */
export function remindersFor(changed, created = []) {
  const isNew = new Set(created);
  const all = [...new Set([...changed, ...created])].map((f) => f.replace(/\\/g, '/'));
  return RULES.filter((rule) => all.some((f) => rule.test.test(f) && (!rule.created || isNew.has(f)))).map((rule) => rule.say);
}

/** Every watched file's size and time. */
function snapshot() {
  const out = {};
  const walk = (dir) => {
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else {
        const s = statSync(path);
        out[path] = `${s.size}:${Math.round(s.mtimeMs)}`;
      }
    }
  };
  for (const dir of WATCHED) walk(dir);
  return out;
}

/** What changed between two snapshots: changed files, new files and deleted files. */
export function compare(before, after) {
  const changed = [];
  const created = [];
  for (const [path, stamp] of Object.entries(after)) {
    if (!(path in before)) created.push(path);
    else if (before[path] !== stamp) changed.push(path);
  }
  const deleted = Object.keys(before).filter((path) => !(path in after));
  return { changed, created, deleted };
}

async function main() {
  // Drain stdin (the tool call), which this hook doesn't need.
  if (!process.stdin.isTTY) for await (const chunk of process.stdin) void chunk;
  if (process.argv[2] === 'before') {
    mkdirSync(STATE_DIR, { recursive: true });
    writeFileSync(STATE, JSON.stringify(snapshot()));
    // A PreToolUse hook's output reaches the agent; deliver what the last command left behind.
    let pending = '';
    try {
      pending = readFileSync(PENDING, 'utf8');
      rmSync(PENDING, { force: true });
    } catch {
      pending = '';
    }
    if (pending) process.stdout.write(pending);
    return;
  }
  let before;
  try {
    before = JSON.parse(readFileSync(STATE, 'utf8'));
  } catch {
    return;
  }
  const { changed, created, deleted } = compare(before, snapshot());
  const reminders = remindersFor(changed, created);
  // A short log, so it's possible to count what the hook saw (the lesson it came from).
  try {
    appendFileSync(`${STATE_DIR}/shell-after.log`, `${new Date().toISOString()} changed=${changed.length} new=${created.length} deleted=${deleted.length} reminders=${reminders.length}\n`);
  } catch {
    // Logging is best effort.
  }
  if (reminders.length === 0) return;
  const files = [...created.map((f) => `${f} (new)`), ...changed, ...deleted.map((f) => `${f} (deleted)`)];
  const shown = files.slice(0, 6).join(', ') + (files.length > 6 ? ` and ${files.length - 6} more` : '');
  // A PostToolUse hook's output never reached the agent in Kiro IDE (tested Dec 3, with exit 0 and
  // exit 1), so the reminders wait in a file for the next PreToolUse to print. That didn't show in
  // testing either, so the Stop hook (finish-line.mjs), which reads changes from git, is the check
  // that holds; this hook's log is the record of what shell commands wrote.
  appendFileSync(PENDING, `Reminder from the shell-writes hook: an earlier shell command wrote ${shown}. File hooks don't see shell writes, so:\n- ${reminders.join('\n- ')}\n`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit((await main()) ?? 0);
