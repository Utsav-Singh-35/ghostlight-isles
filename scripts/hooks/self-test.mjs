// Checks the hook helpers on known cases: the secret scanner finds real-looking secrets and
// ignores placeholders, and the git-command matcher tells a real `git commit` from a mention of
// one. Run with `npm run check:hooks`. Test strings are built at run time so this file holds no
// secret-looking text itself.
import { runsGit } from './git-command.mjs';
import { findSecrets } from './secrets.mjs';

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

if (fails.length) {
  console.error(`Hook self-test failed:\n- ${fails.join('\n- ')}`);
  process.exit(1);
}
console.log('Hook self-test passed: 13 cases.');
