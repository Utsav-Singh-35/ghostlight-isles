// Tests the custom MCP servers the way Kiro talks to them: starts each one over stdio, runs the
// handshake, lists its tools and calls them. `npm run check:mcp`. Add `--db` to also call the
// database server (it needs MONGODB_URI in .env; it prints counts only), and `--shot` to render a
// screenshot through the dev server (it needs npm run build first).
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { ROOT } from './protocol.mjs';

const withDb = process.argv.includes('--db');
const withShot = process.argv.includes('--shot');
const NAME = /^[a-zA-Z][a-zA-Z0-9_]*$/;
let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`);
  if (!ok) failures++;
};

function start(file) {
  const child = spawn(process.execPath, [join(ROOT, 'scripts', 'mcp', file)], { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = new Map();
  let next = 1;
  let stray = '';
  createInterface({ input: child.stdout }).on('line', (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      stray += line;
      return;
    }
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  });
  child.stderr.resume();
  const call = (method, params, timeout = 30_000) =>
    new Promise((done, fail) => {
      const id = next++;
      const timer = setTimeout(() => fail(new Error(`${method} timed out`)), timeout);
      waiting.set(id, (m) => (clearTimeout(timer), done(m)));
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  const notify = (method) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method })}\n`);
  return { call, notify, stray: () => stray, stop: () => child.stdin.end() };
}

async function handshake(server, file) {
  const init = await server.call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'self-test', version: '1' } });
  check(init.result?.protocolVersion === '2025-06-18' && init.result?.capabilities?.tools, `${file}: initialize`);
  server.notify('notifications/initialized');
  const list = await server.call('tools/list', {});
  const tools = list.result?.tools ?? [];
  check(tools.length > 0 && tools.every((t) => NAME.test(t.name) && t.description && t.inputSchema?.type === 'object'), `${file}: ${tools.length} tools with Kiro-safe names, descriptions and schemas (${tools.map((t) => t.name).join(', ')})`);
  const unknown = await server.call('no/such/method', {});
  check(unknown.error?.code === -32601, `${file}: unknown methods get "method not found"`);
  return tools;
}

const tool = (server, name, args, timeout) => server.call('tools/call', { name, arguments: args }, timeout).then((m) => m.result);
const body = (result) => result?.content?.find((c) => c.type === 'text')?.text ?? '';

const dev = start('ghostlight-dev.mjs');
await handshake(dev, 'ghostlight-dev');
let r = await tool(dev, 'spec_property', { spec: 'landing-parties', number: 13 });
const prop = r && !r.isError ? JSON.parse(body(r)) : {};
check(prop.statement?.startsWith('**Property 13: Every troop is drawn whole.') && prop.tests?.some((t) => t.file === 'src/render/troopMeshes.test.ts'), 'spec_property finds landing-parties Property 13 and its test');
r = await tool(dev, 'spec_property', { spec: 'landing-parties', number: 99 });
check(r?.isError && /has no Property 99/.test(body(r)), 'spec_property says when a property does not exist');
r = await tool(dev, 'spec_property', { spec: '../../etc', number: 1 });
check(r?.isError, 'spec_property refuses a path instead of a spec name');
r = await tool(dev, 'balance_value', { path: 'CITADEL.garrisonRing' });
check(!r?.isError && /= 12$/.test(body(r).trim()), 'balance_value reads CITADEL.garrisonRing from balance.ts');
r = await tool(dev, 'balance_value', {});
check(!r?.isError && JSON.parse(body(r)).tables.includes('TROOPS'), 'balance_value lists the tables');
r = await tool(dev, 'balance_value', { path: 'CITADEL.nothing' });
check(r?.isError && /Keys at that level/.test(body(r)), 'balance_value names the keys when one is missing');
r = await tool(dev, 'screenshot', { scene: 'base; rm -rf /' });
check(r?.isError, 'screenshot refuses a scene name with shell characters');
if (withShot) {
  r = await tool(dev, 'screenshot', { scene: 'lineup' }, 300_000);
  check(!r?.isError && r?.content?.some((c) => c.type === 'image' && c.mimeType === 'image/png' && c.data.length > 10_000), 'screenshot renders the crew lineup and returns a PNG');
}
check(dev.stray() === '', 'ghostlight-dev writes nothing but JSON-RPC to stdout');
dev.stop();

const db = start('ghostlight-db.mjs');
await handshake(db, 'ghostlight-db');
r = await tool(db, 'leaderboard_top', { limit: 500 });
check(r?.isError && /1 to 25/.test(body(r)), 'leaderboard_top refuses a limit over 25');
if (withDb) {
  r = await tool(db, 'game_stats', {}, 30_000);
  const stats = r && !r.isError ? JSON.parse(body(r)) : {};
  check(Number.isInteger(stats.captains) && stats.captains >= stats.signedUp, `game_stats reads the live database (${stats.captains ?? '?'} captains, ${stats.signedUp ?? '?'} signed up)`);
  check(!/mongodb(\+srv)?:\/\//.test(body(r)), 'game_stats never returns the connection string');
  r = await tool(db, 'leaderboard_top', { limit: 3 }, 30_000);
  check(!r?.isError && Array.isArray(JSON.parse(body(r))), 'leaderboard_top reads the live leaderboard');
}
check(db.stray() === '', 'ghostlight-db writes nothing but JSON-RPC to stdout');
db.stop();

console.log(failures ? `MCP self-test: ${failures} failed` : 'MCP self-test passed.');
process.exit(failures ? 1 : 0);
