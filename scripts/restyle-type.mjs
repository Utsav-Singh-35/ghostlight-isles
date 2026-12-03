// One-off restyle (Dec 4, D3): self-hosted fonts, one type scale, and the display font for big titles.
// Run once: node scripts/restyle-type.mjs. It rewrites src/ui/styles.css in place and is safe to rerun.
import { readFileSync, writeFileSync } from 'node:fs';

const path = 'src/ui/styles.css';
const source = readFileSync(path, 'utf8');
const nl = source.includes('\r\n') ? '\r\n' : '\n';
let lines = source.split(/\r?\n/);
if (lines.some((l) => l.includes("font-family: 'Pirata One'"))) {
  console.log('already restyled');
  process.exit(0);
}

// The type scale: every font size in the sheet maps to one of these steps.
const STEPS = [
  [0.7, '--fs-2xs'],
  [0.78, '--fs-xs'],
  [0.86, '--fs-sm'],
  [0.94, '--fs-md'],
  [1.08, '--fs-lg'],
  [1.6, '--fs-xl'],
  [Infinity, '--fs-2xl'],
];
const step = (rem) => STEPS.find(([max]) => rem <= max)[1];

// Big titles get the display face; card titles get the text face in bold.
const DISPLAY = new Set(['.intro-title', '.intro-tagline', '.hud-brand', '.bh-title', '.result-title', '.puzzle-title', '.bp-title', '.locker-title', '.fatal h1', '.cc-title']);

let selector = '';
let changed = 0;
lines = lines.map((line) => {
  const trimmed = line.trim();
  if (trimmed.endsWith('{')) selector = trimmed.slice(0, -1).trim();
  let out = line;
  // Sizes inside font-size and the font shorthand (not inside clamp(), which already scales).
  if (/^\s*(font-size|font):/.test(out) && !out.includes('clamp(')) {
    out = out.replace(/(\d*\.?\d+)rem/g, (m, n) => `var(${step(Number(n))})`);
  }
  if (out.includes('var(--title-font)')) {
    if (DISPLAY.has(selector)) {
      out = out.replace('var(--title-font)', 'var(--display-font)').replace('font: italic ', 'font: 400 ');
    } else {
      out = out.replace(/font: 400 /, 'font: 700 ');
      if (/font-family: var\(--title-font\)/.test(out)) out = `${out}${nl}  font-weight: 700;`;
    }
  }
  if (out !== line) changed++;
  return out;
});

const head = `@font-face {
  font-family: 'Pirata One';
  src: url('/fonts/pirata-one.woff2') format('woff2');
  font-weight: 400;
  font-display: swap;
}
@font-face {
  font-family: 'Alegreya Sans';
  src: url('/fonts/alegreya-sans-400.woff2') format('woff2');
  font-weight: 400;
  font-display: swap;
}
@font-face {
  font-family: 'Alegreya Sans';
  src: url('/fonts/alegreya-sans-500.woff2') format('woff2');
  font-weight: 500 600;
  font-display: swap;
}
@font-face {
  font-family: 'Alegreya Sans';
  src: url('/fonts/alegreya-sans-700.woff2') format('woff2');
  font-weight: 700 800;
  font-display: swap;
}`.split('\n');

let text = [...head, ...lines].join('\n');
text = text
  .replace("  --title-font: Georgia, 'Palatino Linotype', 'Book Antiqua', serif;\n  --ui-font: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;", `  /* Pirata One for the big titles, Alegreya Sans for everything else (both OFL, in public/fonts). */
  --display-font: 'Pirata One', Georgia, serif;
  --title-font: 'Alegreya Sans', Georgia, serif;
  --ui-font: 'Alegreya Sans', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  /* One type scale for the whole HUD. */
  --fs-2xs: 0.74rem;
  --fs-xs: 0.82rem;
  --fs-sm: 0.9rem;
  --fs-md: 0.98rem;
  --fs-lg: 1.12rem;
  --fs-xl: 1.4rem;
  --fs-2xl: 2.1rem;`)
  .replace('  --panel: rgba(5, 10, 20, 0.62);', '  --panel: rgba(6, 11, 22, 0.74);');
writeFileSync(path, text.split('\n').join(nl));
console.log(`restyled ${changed} lines`);
