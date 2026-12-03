// Checks every spec in .kiro/specs: the three files exist, requirements use EARS (SHALL),
// design properties are numbered 1..n and each says which requirement it validates, every
// property has a test tagged `Feature: <spec>, Property N`, and the docs' counts are right.
// Run with `npm run check:specs`; the commit gate runs it too.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SPECS = '.kiro/specs';
const problems = [];
const warn = (spec, text) => problems.push(`${spec}: ${text}`);

/** Every *.test.ts under src/, read once. */
function testFiles(dir = 'src', out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) testFiles(path, out);
    else if (name.endsWith('.test.ts')) out.push(readFileSync(path, 'utf8'));
  }
  return out;
}
const tests = testFiles().join('\n');

/** Property numbers a test file claims for a spec: "Feature: kraken, Property 1" or "Properties 2, 3 and 4". */
function testedProperties(spec) {
  const found = new Set();
  const pattern = new RegExp(`Feature: ${spec.replace(/[-]/g, '\\-')}, Propert(?:y|ies) ([0-9][0-9 ,]*(?:(?:and|and Property) [0-9]+)*)`, 'g');
  for (const match of tests.matchAll(pattern)) for (const n of match[1].match(/\d+/g) ?? []) found.add(Number(n));
  return found;
}

let specCount = 0;
let propertyCount = 0;
for (const spec of readdirSync(SPECS).filter((d) => statSync(join(SPECS, d)).isDirectory()).sort()) {
  specCount++;
  const read = (file) => {
    try {
      return readFileSync(join(SPECS, spec, file), 'utf8');
    } catch {
      warn(spec, `missing ${file}`);
      return '';
    }
  };
  const requirements = read('requirements.md');
  const design = read('design.md');
  const tasks = read('tasks.md');
  if (requirements) {
    if (!/^## Introduction/m.test(requirements)) warn(spec, 'requirements.md has no Introduction');
    if (!/^## Glossary/m.test(requirements)) warn(spec, 'requirements.md has no Glossary');
    const reqs = requirements.match(/^### Requirement \d+/gm) ?? [];
    if (reqs.length === 0) warn(spec, 'requirements.md has no "### Requirement N" sections');
    const criteria = requirements.match(/^\d+\. .+$/gm) ?? [];
    const weak = criteria.filter((c) => !/\bSHALL\b/.test(c));
    if (weak.length) warn(spec, `${weak.length} acceptance criteria without SHALL, e.g. "${weak[0].slice(0, 70)}"`);
  }
  if (design) {
    if (!/^## Correctness properties/im.test(design)) warn(spec, 'design.md has no "## Correctness properties" section');
    const numbers = [...design.matchAll(/^\*\*Property (\d+):/gm)].map((m) => Number(m[1]));
    propertyCount += numbers.length;
    const sorted = [...numbers].sort((a, b) => a - b);
    if (sorted.some((n, i) => n !== i + 1)) warn(spec, `properties should be numbered 1 to ${numbers.length} with none missing or repeated (found ${numbers.join(', ')})`);
    // Each property says which requirements it validates, on its own line or the next.
    const lines = design.split(/\r?\n/);
    lines.forEach((line, i) => {
      if (/^\*\*Property \d+:/.test(line) && !/Validates/.test(line) && !/Validates/.test(lines[i + 1] ?? '')) warn(spec, `${line.slice(2, 40)}… doesn't say which requirement it validates`);
    });
    const claimed = [...testedProperties(spec)].filter((n) => !numbers.includes(n));
    if (claimed.length) warn(spec, `tests are tagged with properties the design doesn't have: ${claimed.join(', ')}`);
    const tested = testedProperties(spec);
    const untested = numbers.filter((n) => !tested.has(n));
    if (untested.length) warn(spec, `no test tagged "Feature: ${spec}, Property N" for ${untested.join(', ')}`);
  }
  if (tasks) {
    const open = (tasks.match(/^\s*- \[ \]/gm) ?? []).length;
    if (open && process.argv.includes('--done')) warn(spec, `${open} tasks not ticked`);
  }
}

// The counts the README and the write-ups state must match the repo.
const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'twenty-one', 'twenty-two', 'twenty-three', 'twenty-four', 'twenty-five', 'twenty-six', 'twenty-seven', 'twenty-eight', 'twenty-nine', 'thirty'];
const docs = { 'README.md': readFileSync('README.md', 'utf8'), 'Documents/how-i-used-kiro.md': readFileSync('Documents/how-i-used-kiro.md', 'utf8'), 'Documents/devpost-description.md': readFileSync('Documents/devpost-description.md', 'utf8') };
for (const [file, text] of Object.entries(docs)) {
  for (const m of text.matchAll(/\b(\d+|[a-z-]+) specs\b/gi)) {
    const said = /^\d+$/.test(m[1]) ? Number(m[1]) : words.indexOf(m[1].toLowerCase());
    if (said >= 0 && said !== specCount) problems.push(`${file}: says "${m[0]}" but there are ${specCount} specs`);
  }
  for (const m of text.matchAll(/(\d+) (?:numbered )?correctness properties|correctness properties \((\d+) in all\)/g)) {
    const said = Number(m[1] ?? m[2]);
    if (said !== propertyCount) problems.push(`${file}: says ${said} properties but the specs have ${propertyCount}`);
  }
}

if (problems.length) {
  console.error(`Spec check: ${problems.length} problem${problems.length === 1 ? '' : 's'}\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Spec check passed: ${specCount} specs, ${propertyCount} properties, each with a tagged test.`);
