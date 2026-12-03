// Integration check: the places a new troop type, defense type or server feature must reach that
// the type checker can't see. Run by the commit gate and the Stop hook, or with
// `npm run check:integration`.
//
// Adapted from the Kiroween 2025 Grand Prize winner (Kiro-InteractionKit), whose three
// "auto-integrate" hooks asked the agent to wire every new gesture into each place it belongs.
// Our auto-integrate hooks ask the same for troops, defenses and server features; this script
// turns the parts of that list a machine can check into a check that fails.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The entries of `const NAME = { key: 'Text', ... }` in some source: each key and its text. */
export function namesIn(source, constName) {
  const start = source.indexOf(`const ${constName}`);
  if (start < 0) return [];
  const open = source.indexOf('{', start);
  const close = source.indexOf('};', open);
  if (open < 0 || close < 0) return [];
  return [...source.slice(open + 1, close).matchAll(/^\s*(\w+):\s*(['"])(.*?)\2,?\s*$/gm)].map((m) => ({ key: m[1], name: m[3] }));
}

/** The strings in `const NAME ... = ['a', 'b'];`. */
export function listIn(source, constName) {
  const start = source.indexOf(`const ${constName}`);
  if (start < 0) return [];
  const open = source.indexOf('[', source.indexOf('=', start));
  const close = source.indexOf(']', open);
  return [...source.slice(open, close).matchAll(/'(\w+)'/g)].map((m) => m[1]);
}

/** Lines that compare a value with two or more of these type names, a hand-made list that a new type would miss. */
export function handListedLines(source, types) {
  const out = [];
  source.split(/\r?\n/).forEach((line, i) => {
    const named = new Set(types.filter((t) => new RegExp(`===\\s*'${t}'`).test(line)));
    if (named.size >= 2) out.push(i + 1);
  });
  return out;
}

/** The modules a server API file imports for their routes: `import './name';`. */
export function importedModules(apiSource) {
  return [...apiSource.matchAll(/^import '\.\/(\w+)';/gm)].map((m) => m[1]);
}

function sourceFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(path));
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) out.push(path);
  }
  return out;
}

function main() {
  const read = (path) => readFileSync(path, 'utf8');
  const problems = [];
  const design = read('Documents/game-design.md');
  const troops = read('src/sim/troops.ts');

  // 1. Every troop and defense is in the design doc under the name the game shows.
  for (const { key, name } of [...namesIn(troops, 'TROOP_NAMES'), ...namesIn(read('src/sim/base.ts'), 'DEFENSE_NAMES')]) {
    if (!design.includes(name)) problems.push(`Documents/game-design.md doesn't mention ${name} (${key}). Add it to the troops or defenses table.`);
  }

  // 2. Ghost types are told apart with isGhostTroop, never a hand-made list that a new ghost would miss.
  const ghosts = listIn(troops, 'GHOST_TROOPS');
  if (ghosts.length === 0) problems.push('src/sim/troops.ts: GHOST_TROOPS was not found.');
  for (const file of sourceFiles('src')) {
    if (file.replace(/\\/g, '/').endsWith('src/sim/troops.ts')) continue;
    for (const line of handListedLines(read(file), ghosts)) problems.push(`${file.replace(/\\/g, '/')}:${line} lists ghost troop types by hand. Use isGhostTroop() from src/sim/troops.ts.`);
  }

  // 3. Every server module with routes is imported by the API, or its routes never answer.
  const imported = new Set(importedModules(read('src/server/api.ts')));
  for (const file of sourceFiles('src/server')) {
    const name = file.replace(/\\/g, '/').split('/').pop().replace(/\.ts$/, '');
    if (/\broute\('(GET|POST)'/.test(read(file)) && !imported.has(name)) problems.push(`src/server/${name}.ts registers routes but src/server/api.ts doesn't import it: add import './${name}';`);
  }

  if (problems.length) {
    console.error(`Integration check: ${problems.length} problem${problems.length === 1 ? '' : 's'}\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  const troopCount = namesIn(troops, 'TROOP_NAMES').length;
  console.log(`Integration check passed: ${troopCount} troop types and every defense in the design doc, ghosts told apart in one place, ${imported.size} server modules wired in.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
