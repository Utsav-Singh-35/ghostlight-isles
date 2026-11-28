// Kiro UserPromptSubmit hook: stops a message that contains what looks like a real secret before
// it reaches the agent or the chat history, and says what to do instead. Exit code 2 blocks.
import { findSecrets } from './secrets.mjs';

let input = '';
if (!process.stdin.isTTY) for await (const chunk of process.stdin) input += chunk;
let prompt = process.env.USER_PROMPT ?? '';
try {
  const data = JSON.parse(input);
  prompt = data.prompt ?? data.user_prompt ?? prompt;
} catch {
  prompt ||= input;
}
const found = findSecrets(String(prompt));
if (found.length === 0) process.exit(0);
const kinds = [...new Set(found.map((f) => f.kind))].join(', ');
process.stderr.write(
  [
    `Not sent: your message contains ${kinds}.`,
    'Secrets never need to go in chat. Put them in .env (git ignores it; .env.example lists the names) or in Netlify\'s environment variables.',
    'If this secret was ever shared or committed, rotate it now (MongoDB Atlas: Database Access, edit the user, new password).',
  ].join('\n') + '\n',
);
process.exit(2);
