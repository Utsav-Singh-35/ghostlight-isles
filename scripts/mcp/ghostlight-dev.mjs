// ghostlight-dev: a custom MCP server that gives Kiro the project's own facts as tools.
//   spec_property  a correctness property's text, what it validates, and the test tagged with it
//   balance_value  a number (or table) from src/sim/balance.ts, read from the live file
//   screenshot     a scene of the production build, rendered in Chrome, returned as an image
// Read-only apart from screenshot, which writes PNGs under .tmpview/mcp-shots/.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, ToolError, serve, text } from './protocol.mjs';

const SPECS = join(ROOT, '.kiro', 'specs');
const BALANCE = join(ROOT, 'src', 'sim', 'balance.ts');
const SPEC_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SCENE_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const BALANCE_PATH = /^[A-Z][A-Z0-9_]*(\.[A-Za-z0-9_]+)*$/;

async function testFiles(dir = join(ROOT, 'src')) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await testFiles(path)));
    else if (entry.name.endsWith('.test.ts')) out.push(path);
  }
  return out;
}

/** Whether a tag line claims property `n`: "Property 3" or "Properties 2, 3 and 4". */
function claims(line, spec, n) {
  const m = line.match(new RegExp(`Feature: ${spec}, Propert(?:y|ies) ([0-9][0-9 ,]*(?:(?:and|and Property) [0-9]+)*)`));
  return !!m && (m[1].match(/\d+/g) ?? []).map(Number).includes(n);
}

async function specProperty({ spec, number }) {
  if (typeof spec !== 'string' || !SPEC_NAME.test(spec)) throw new ToolError('spec must be a spec folder name, such as "landing-parties".');
  const n = Number(number);
  if (!Number.isInteger(n) || n < 1) throw new ToolError('number must be a whole number from 1.');
  const designPath = join(SPECS, spec, 'design.md');
  if (!existsSync(designPath)) {
    const names = (await readdir(SPECS, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
    throw new ToolError(`No spec "${spec}". Specs: ${names.join(', ')}.`);
  }
  const lines = (await readFile(designPath, 'utf8')).split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith(`**Property ${n}:`));
  const numbers = lines.map((l) => l.match(/^\*\*Property (\d+):/)?.[1]).filter(Boolean).map(Number);
  if (at < 0) throw new ToolError(`${spec} has no Property ${n}. Its properties: ${numbers.join(', ') || 'none'}.`);
  const statement = lines[at];
  const validates = /Validates/.test(statement) ? statement.match(/\*\*Validates:[^*]*\*\*|Validates:.*$/)?.[0] : lines[at + 1]?.match(/Validates:.*$/)?.[0];
  const tests = [];
  for (const file of await testFiles()) {
    const body = (await readFile(file, 'utf8')).split(/\r?\n/);
    body.forEach((line, i) => {
      if (!claims(line, spec, n)) return;
      const name = body.slice(i, i + 6).map((l) => l.match(/\b(?:it|test)\(\s*['"`](.+?)['"`]/)?.[1]).find(Boolean);
      tests.push({ file: relative(ROOT, file).replaceAll('\\', '/'), line: i + 1, ...(name ? { name } : {}) });
    });
  }
  return text({
    spec,
    property: n,
    statement: statement.replace(/\*\*Validates:.*$/, '').trim(),
    validates: validates?.replace(/\*/g, '').replace(/^Validates:\s*/, '').trim() ?? null,
    tests,
    ...(tests.length ? {} : { warning: 'No test is tagged with this property, so npm run check:specs will fail.' }),
  });
}

async function balanceValue({ path }) {
  const { mtimeMs } = await stat(BALANCE);
  // Node strips the TypeScript types; the query makes each edit load fresh.
  const balance = await import(`${pathToFileURL(BALANCE).href}?v=${mtimeMs}`);
  if (path === undefined || path === '') return text({ tables: Object.keys(balance) });
  if (typeof path !== 'string' || !BALANCE_PATH.test(path)) throw new ToolError('path must look like "CITADEL" or "TROOPS.fortGarrison".');
  let value = balance;
  for (const key of path.split('.')) {
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, key)) {
      const keys = value && typeof value === 'object' ? Object.keys(value) : [];
      throw new ToolError(`balance.ts has no ${path}. Keys at that level: ${keys.slice(0, 60).join(', ')}.`);
    }
    value = value[key];
  }
  const json = JSON.stringify(value, null, 2);
  return text(`${path} = ${json.length > 20000 ? `${json.slice(0, 20000)}\n… (cut at 20,000 characters)` : json}`);
}

function run(args, timeoutMs) {
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1' } });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timer);
      done({ code, output: output.slice(-4000) });
    });
  });
}

async function screenshot({ scene }) {
  if (typeof scene !== 'string' || !SCENE_NAME.test(scene)) throw new ToolError('scene must be a name such as "base", "fort3", "zoomline", "kraken" or "practice-siege".');
  if (!existsSync(join(ROOT, 'dist', 'index.html'))) throw new ToolError('There is no production build. Run npm run build first.');
  const dir = join(ROOT, '.tmpview', 'mcp-shots', `${scene}-${Date.now()}`);
  const { code, output } = await run([join(ROOT, 'scripts', 'shots.mjs'), dir, scene], 240_000);
  const files = existsSync(dir) ? (await readdir(dir)).filter((f) => f.endsWith('.png')).sort() : [];
  if (code !== 0 || !files.length) throw new ToolError(`shots.mjs gave no picture of "${scene}" (exit ${code}).\n${output}`);
  const first = join(dir, files[0]);
  return {
    content: [
      { type: 'text', text: `${files.length} screenshot(s) of "${scene}" in ${relative(ROOT, dir).replaceAll('\\', '/')}: ${files.join(', ')}. The first is attached.` },
      { type: 'image', data: (await readFile(first)).toString('base64'), mimeType: 'image/png' },
    ],
  };
}

serve({
  name: 'ghostlight-dev',
  version: '1.0.0',
  instructions: 'Facts about the Ghostlight Isles repo: spec properties and their tests, balance numbers, and screenshots of the build.',
  tools: [
    {
      name: 'spec_property',
      description: "Finds a correctness property in a spec's design.md: its statement, the requirements it validates, and every test tagged with it (file, line and test name).",
      inputSchema: {
        type: 'object',
        properties: {
          spec: { type: 'string', description: 'The spec folder in .kiro/specs, such as "landing-parties" or "pumpkins".' },
          number: { type: 'integer', minimum: 1, description: 'The property number.' },
        },
        required: ['spec', 'number'],
        additionalProperties: false,
      },
      run: specProperty,
    },
    {
      name: 'balance_value',
      description: 'Reads a gameplay number or table from src/sim/balance.ts as it is on disk now. With no path, lists the tables.',
      inputSchema: {
        type: 'object',
        properties: { path: { type: 'string', description: 'A table and keys joined by dots, such as "CITADEL" or "TROOPS.fortGarrison".' } },
        additionalProperties: false,
      },
      run: balanceValue,
    },
    {
      name: 'screenshot',
      description: 'Renders one scene of the production build (dist/) in headless Chrome with scripts/shots.mjs and returns the first picture. Takes up to a few minutes. Needs npm run build first.',
      inputSchema: {
        type: 'object',
        properties: { scene: { type: 'string', description: 'A shots.mjs scene: base, sea, fort1 to fort5, land1 to land5, lineup, zoomline, zoomghosts, kraken, ambush, flare, costume, coins, or a scenario name.' } },
        required: ['scene'],
        additionalProperties: false,
      },
      run: screenshot,
    },
  ],
});
