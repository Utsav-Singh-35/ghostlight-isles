// Art review: screenshots of practice scenarios and the open sea, for checking a rendering change.
// Build first (npm run build). Usage: npm run shots -- <outDir> [fort1..fort5 | low5 | land1..land5 | sea | base
// | lineup | zoomline | kraken | ambush | flare | costume | <any scenario name>]
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const out = process.argv[2];
const wanted = process.argv.slice(3);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const server = await preview({ logLevel: 'silent', preview: { port: 4327, strictPort: false, open: false, host: '127.0.0.1' } });
const base = (server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4327/').replace(/\/$/, '');
const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--ignore-gpu-blocklist'] });
await mkdir(out, { recursive: true });
const errors = [];

async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/${query}`);
  await page.waitForFunction(() => window.__ghostlight?.ready === true, null, { timeout: 30000 });
  return page;
}

try {
  for (const what of wanted) {
    if (what === 'zoomline') {
      const page = await open('?calm&scenario=lineup');
      await sleep(2500);
      await page.mouse.move(640, 360);
      for (let k = 0; k < 6; k++) { await page.mouse.wheel(0, -400); await sleep(80); }
      await sleep(2000);
      for (let k = 0; k < 3; k++) { await page.screenshot({ path: join(out, `zoomline-${k}.png`) }); await sleep(450); }
      await page.close();
      continue;
    }
    if (what === 'base') {
      const page = await open('?calm&skipIntro');
      await sleep(1500);
      await page.keyboard.press('Tab');
      await sleep(4500);
      await sleep(300);
      await page.screenshot({ path: join(out, 'base.png') });
      await page.close();
      continue;
    }
    const land = /^land([1-5])$/.exec(what);
    if (land) {
      const page = await open(`?calm&scenario=practice-fort-${land[1]}`);
      await page.keyboard.press('KeyW');
      await page.keyboard.press('KeyW');
      await page.keyboard.down('KeyL');
      await page.keyboard.down('KeyQ');
      await page.keyboard.down('KeyE');
      for (let s = 0; s < 14; s++) {
        await sleep(1000);
        const b = await page.evaluate(() => window.__ghostlight.battle());
        console.log('t', s, JSON.stringify({ landing: b?.landing, boats: b?.landingBoats, ship: b?.shipAt, landed: b?.landed }));
        if (b && !b.landed && s > 2) {
          const style = await page.addStyleTag({ content: '.overlay { visibility: hidden !important; }' });
          await page.screenshot({ path: join(out, `${what}-row${s}.png`) });
          await style.evaluate((n) => n.remove());
        }
      }
      await page.screenshot({ path: join(out, `${what}-a.png`) });
      await page.keyboard.press('KeyS');
      await page.keyboard.press('KeyS');
      await page.keyboard.press('KeyC');
      await sleep(6000);
      await page.screenshot({ path: join(out, `${what}-b.png`) });
      console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.stats())), JSON.stringify(await page.evaluate(() => window.__ghostlight.battle())));
      await page.close();
      continue;
    }
    const fort = /^(fort|low)([1-5])$/.exec(what);
    if (fort) {
      const page = await open(`?calm&scenario=practice-fort-${fort[2]}${fort[1] === 'low' ? '&quality=low' : ''}`);
      await sleep(3500);
      await page.screenshot({ path: join(out, `${what}-a.png`) });
      await page.keyboard.press('KeyW');
      await sleep(7000);
      await page.screenshot({ path: join(out, `${what}-b.png`) });
      console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.stats())));
      await page.close();
    } else if (what === 'kraken' || what === 'ambush') {
      const page = await open(`?calm&scenario=practice-${what}`);
      if (what === 'ambush') await page.keyboard.press('KeyW');
      await sleep(what === 'kraken' ? 12000 : 5000);
      await page.screenshot({ path: join(out, `${what}-a.png`) });
      await page.keyboard.down('KeyX');
      await page.keyboard.down('KeyQ');
      await page.keyboard.down('KeyE');
      await sleep(what === 'kraken' ? 9000 : 3000);
      await page.screenshot({ path: join(out, `${what}-b.png`) });
      console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.stats())), JSON.stringify(await page.evaluate(() => window.__ghostlight.powers())));
      await page.close();
    } else if (what === 'flare' || what === 'costume') {
      const page = await open('?calm&skipIntro');
      await sleep(1500);
      if (what === 'costume') {
        await page.keyboard.press('Tab');
        await sleep(800);
        await page.getByRole('tab', { name: 'Captain' }).click();
        for (const name of ['Black sails', 'Skull', 'Tar black', 'Candlelight']) {
          await page.locator('.bp-swatch', { hasText: new RegExp(`^${name}$`) }).first().click();
          await sleep(500);
        }
        await page.screenshot({ path: join(out, 'costume-panel.png') });
        await page.keyboard.press('Tab');
        await sleep(2500);
      } else {
        await page.keyboard.press('KeyW');
        await sleep(6000);
        await page.keyboard.press('KeyF');
        await sleep(2500);
      }
      await page.screenshot({ path: join(out, `${what}.png`) });
      console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.stats())), JSON.stringify(await page.evaluate(() => window.__ghostlight.sea())), JSON.stringify(await page.evaluate(() => window.__ghostlight.costume())));
      await page.close();
    } else if (what === 'sea') {
      const page = await open('?calm&skipIntro');
      await page.keyboard.press('KeyW');
      await sleep(150);
      await page.keyboard.press('KeyW');
      await page.waitForFunction(() => /haunted/.test(document.querySelector('.context-prompt:not([hidden]) .cp-title')?.textContent ?? ''), null, { timeout: 40000 }).catch(() => {});
      await sleep(500);
      await page.screenshot({ path: join(out, 'sea-a.png') });
      console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.stats())));
      await page.close();
    } else {
      const page = await open(`?calm&scenario=${what}`);
      await sleep(4000);
      await page.screenshot({ path: join(out, `${what}.png`) });
      console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.stats())));
      await page.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(errors.length ? `errors: ${errors.slice(0, 5).join(' | ')}` : 'no errors');
