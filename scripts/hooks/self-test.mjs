// Checks the hook helpers on known cases: the secret scanner finds real-looking secrets and
// ignores placeholders, and the git-command matcher tells a real `git commit` from a mention of
// one. Run with `npm run check:hooks`. Test strings are built at run time so this file holds no
// secret-looking text itself.
import { runsGit } from './git-command.mjs';
import { findSecrets } from './secrets.mjs';
import { compare, remindersFor } from './shell-writes.mjs';
import { MAX_REPEATS, decide } from './finish-line.mjs';
import { handListedLines, importedModules, listIn, namesIn } from '../check-integration.mjs';

const fails = [];
const expect = (ok, what) => {
  if (!ok) fails.push(what);
};
const tool = (command) => JSON.stringify({ tool_name: 'execute_pwsh', tool_input: { command } });

// Secrets.
const fakeUri = ['mongodb+srv://utsav', ':', 'hunter2-real', '@cluster0.example.mongodb.net/ghostlight'].join('');
expect(findSecrets(fakeUri).length === 1, 'finds a MongoDB URL with a password');
expect(findSecrets('MONGODB_URI=mongodb+srv://<user>:<password>@cluster0.example.mongodb.net').length === 0, 'ignores the .env.example placeholder');
expect(findSecrets(['GOCSPX', '-', 'a'.repeat(28)].join('')).length === 1, 'finds a Google client secret');
expect(findSecrets(['-----BEGIN ', 'PRIVATE KEY-----'].join('')).length === 1, 'finds a private key');
expect(findSecrets('JWT_SECRET=change-me-to-a-long-random-string').length === 0, 'ignores a placeholder JWT secret');
expect(findSecrets('a normal message about the kraken').length === 0, 'ignores plain text');

// Git commands.
expect(runsGit(tool('git add src; git commit -q -m "x"'), 'commit'), 'sees git commit after a semicolon');
expect(runsGit(tool('git commit -m "x"'), 'commit'), 'sees git commit at the start');
expect(!runsGit(tool("Set-Content a.txt 'run git commit later'"), 'commit'), 'ignores git commit inside quotes');
expect(!runsGit(tool('$t = @\'\ngit commit\n\'@'), 'commit'), 'ignores git commit inside a here-string');
expect(!runsGit(tool('npm test'), 'commit'), 'ignores other commands');
expect(runsGit(tool('Start-Sleep 5; git push -q origin main'), 'push'), 'sees git push');
expect(!runsGit(tool('git commit -m "then git push"'), 'push'), 'ignores git push inside a commit message');
// Shell writes: what changed, and which reminders it brings.
const seen = compare({ 'src/sim/a.ts': '1:1', 'src/ui/b.ts': '2:2', 'src/sim/gone.ts': '3:3' }, { 'src/sim/a.ts': '1:5', 'src/ui/b.ts': '2:2', 'src/server/fresh.ts': '4:4' });
expect(seen.changed.join() === 'src/sim/a.ts' && seen.created.join() === 'src/server/fresh.ts' && seen.deleted.join() === 'src/sim/gone.ts', 'tells changed, new and deleted files apart');
expect(remindersFor(['src/sim/balance.ts']).length === 2, 'balance.ts brings the design-doc and the simulation-test reminders');
expect(remindersFor(['src/server/base.ts']).length === 0 && remindersFor([], ['src/server/feature.ts']).length === 1, 'a server module is a reminder only when it is new');
expect(remindersFor(['src\\render\\ocean.ts']).length === 1, 'reads Windows paths');
expect(remindersFor(['README.md', 'scripts/smoke.mjs']).length === 0, 'stays quiet about files no hook watches');
// Finish line: a repeated failure lets the turn end; a new one is always sent back.
let state = null;
for (let k = 1; k < MAX_REPEATS; k++) {
  const d = decide(state, { key: 'type check\nTS2304' });
  expect(d.block, `sends a failure back (repeat ${k})`);
  state = d.state;
}
expect(!decide(state, { key: 'type check\nTS2304' }).block, `lets the turn end after ${MAX_REPEATS} identical failures`);
expect(decide(state, { key: 'spec check\n3 problems' }).block, 'sends a different failure back at once');
// Integration check: the parsers it relies on.
const names = namesIn("export const TROOP_NAMES = {\n  deckhand: 'Deckhand',\n  surgeon: \"Ship's Surgeon\",\n};", 'TROOP_NAMES');
expect(names.length === 2 && names[1].name === "Ship's Surgeon", 'reads names in either kind of quotes');
expect(listIn("export const GHOST_TROOPS: readonly GhostTroop[] = ['rattler', 'grabber'];", 'GHOST_TROOPS').join() === 'rattler,grabber', 'reads the ghost list');
expect(handListedLines("const a = 1;\nconst g = t === 'rattler' || t === 'grabber';\nif (t === 'rattler') x();", ['rattler', 'grabber']).join() === '2', 'finds a hand-made list of ghost types, not a single comparison');
expect(importedModules("import './account';\nimport './base';\nimport { x } from './router';").join() === 'account,base', 'reads the API module imports');
const total = 13 + 5 + MAX_REPEATS + 1 + 4;

if (fails.length) {
  console.error(`Hook self-test failed:\n- ${fails.join('\n- ')}`);
  process.exit(1);
}
console.log(`Hook self-test passed: ${total} cases.`);
