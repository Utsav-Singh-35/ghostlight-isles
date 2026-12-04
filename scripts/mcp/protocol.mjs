// A minimal Model Context Protocol server over stdio, with no packages: newline-delimited
// JSON-RPC 2.0 on stdin and stdout, logs on stderr only. Each server in this folder hands it
// a name and a list of tools; it answers initialize, ping, tools/list and tools/call.
import { createInterface } from 'node:readline';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository root, whatever directory Kiro starts the server in. */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

/** A tool's answer as plain text. */
export const text = (value) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });

/** A tool's answer when the call can't be done: the agent sees the reason, the server keeps running. */
export const failure = (message) => ({ content: [{ type: 'text', text: message }], isError: true });

/** An error a tool throws on purpose, shown to the agent as it is. */
export class ToolError extends Error {}

/**
 * Starts the server. `tools` is a list of { name, description, inputSchema, run(args) }, where
 * `run` returns a tool result (see `text`) or throws a ToolError.
 */
export function serve({ name, version, instructions, tools }) {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
  const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
  const error = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

  async function handle(message) {
    const { id, method, params } = message;
    const isRequest = id !== undefined && id !== null;
    switch (method) {
      case 'initialize': {
        const asked = params?.protocolVersion;
        return reply(id, {
          protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name, version },
          ...(instructions ? { instructions } : {}),
        });
      }
      case 'ping':
        return reply(id, {});
      case 'tools/list':
        return reply(id, { tools: tools.map(({ name: n, description, inputSchema }) => ({ name: n, description, inputSchema })) });
      case 'tools/call': {
        const tool = byName.get(params?.name);
        if (!tool) return error(id, -32602, `Unknown tool: ${params?.name}`);
        try {
          return reply(id, await tool.run(params?.arguments ?? {}));
        } catch (e) {
          if (!(e instanceof ToolError)) process.stderr.write(`[${name}] ${tool.name} failed: ${e?.stack ?? e}\n`);
          return reply(id, failure(e instanceof ToolError ? e.message : `${tool.name} failed: ${e?.message ?? e}`));
        }
      }
      default:
        // Notifications (initialized, cancelled) need no answer.
        if (isRequest) error(id, -32601, `Method not found: ${method}`);
    }
  }

  const lines = createInterface({ input: process.stdin });
  lines.on('line', (line) => {
    if (!line.trim()) return;
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return error(null, -32700, 'Parse error');
    }
    handle(message).catch((e) => process.stderr.write(`[${name}] ${e?.stack ?? e}\n`));
  });
  lines.on('close', () => process.exit(0));
  process.stderr.write(`[${name}] ready with ${tools.length} tools\n`);
}
