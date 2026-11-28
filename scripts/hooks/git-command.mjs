// Tells whether a shell tool call really runs `git <verb>`, not just mentions it in text (a
// commit message, a here-string, a file being written). Reads the hook's stdin JSON.

/** The shell command from a PreToolUse hook's input, or the raw text if it isn't JSON. */
export function shellCommand(input) {
  try {
    const data = JSON.parse(input);
    const tool = data.tool_input ?? data.toolInput ?? data.input ?? {};
    return typeof tool === 'string' ? tool : String(tool.command ?? tool.cmd ?? '');
  } catch {
    return input;
  }
}

/** Removes quoted strings and here-strings, so words inside them don't count as commands. */
function withoutQuotes(command) {
  return command
    .replace(/@'[\s\S]*?'@/g, ' ')
    .replace(/@"[\s\S]*?"@/g, ' ')
    .replace(/'(?:[^']|'')*'/g, ' ')
    .replace(/"(?:[^"\\`]|\\.|`.)*"/g, ' ');
}

/** True when the command runs `git <verb>` as a command: at the start, or after ; & | or a new line. */
export function runsGit(input, verb) {
  const command = withoutQuotes(shellCommand(input));
  return new RegExp(`(?:^|[;&|\\n(]\\s*)git(?:\\s+-C\\s+\\S+)?\\s+${verb}\\b`).test(command);
}
