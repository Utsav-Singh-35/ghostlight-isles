// Kiro PreToolUse hook: blocks `git push` unless the production build succeeds and the browser
// smoke test passes (gameplay, accounts, the performance budget, no console errors). The smoke
// test plays the real build in Chrome, so this is what a judge would see.
import { execSync } from 'node:child_process';
import { runsGit } from './git-command.mjs';

let input = '';
if (!process.stdin.isTTY) for await (const chunk of process.stdin) input += chunk;
if (!runsGit(input, 'push')) process.exit(0);

for (const [command, label] of [
  ['npm run build', 'production build'],
  ['node scripts/smoke.mjs', 'browser smoke test'],
]) {
  try {
    execSync(command, { stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    const output = `${error.stdout ?? ''}${error.stderr ?? ''}`;
    const failures = output.split(/\r?\n/).filter((l) => /^FAIL|Error/.test(l)).slice(0, 12).join('\n');
    process.stderr.write(`Push blocked: the ${label} failed (\`${command}\`).\n${failures || output.slice(-1500)}\n`);
    process.exit(2);
  }
}
process.exit(0);
