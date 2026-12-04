// Art review: screenshots of practice scenarios and the open sea, for checking a rendering change.
// Build first (npm run build). Usage: npm run shots -- <outDir> [fort1..fort5 | low5 | land1..land5 | sea | base
// | lineup | zoomline | zoomghosts | kraken | ambush | flare | costume | <any scenario name>]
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
    if (what === 'zoomline' || what === 'zoomghosts') {
      // zoomghosts drags the view across to the dead at the left end of the row first.
      const page = await open('?calm&scenario=lineup');
      await sleep(2500);
      if (what === 'zoomghosts') {
        await page.mouse.move(380, 420);
        await page.mouse.down();
        await page.mouse.move(760, 420, { steps: 14 });
        await page.mouse.up();
        await sleep(800);
        // Turn the view a little, so the four-legged hound shows its side.
        await page.mouse.move(640, 420);
        await page.mouse.down({ button: 'right' });
        await page.mouse.move(520, 420, { steps: 10 });
        await page.mouse.up({ button: 'right' });
        await sleep(800);
      }
      await page.mouse.move(640, 360);
      for (let k = 0; k < 6; k++) { await page.mouse.wheel(0, -400); await sleep(80); }
      await sleep(2000);
      for (let k = 0; k < 3; k++) { await page.screenshot({ path: join(out, `${what}-${k}.png`) }); await sleep(450); }
      await page.close();
      continue;
    }
    if (what === 'demo') {
      // guest-demo: a new guest's title screen, demo base, raid list and a raid on the biggest demo island.
      const page = await open('?calm');
      await page.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 }).catch(() => {});
      await sleep(1500);
      await page.screenshot({ path: join(out, 'demo-intro.png') });
      await page.getByRole('button', { name: 'Set sail' }).click();
      await sleep(1200);
      await page.screenshot({ path: join(out, 'demo-sea.png') });
      await page.keyboard.press('Tab');
      await sleep(4500);
      await page.screenshot({ path: join(out, 'demo-base.png') });
      await page.keyboard.press('Tab');
      await sleep(600);
      await page.keyboard.press('KeyR');
      await page.waitForSelector('.side-panel:not([hidden]) .sp-row', { timeout: 10000 }).catch(() => {});
      await sleep(400);
      await page.screenshot({ path: join(out, 'demo-raids.png') });
      await page.locator('.side-panel .sp-row', { hasText: 'Bess Harrow' }).getByRole('button').click();
      await page.waitForFunction(() => window.__ghostlight.mode === 'battle', null, { timeout: 10000 }).catch(() => {});
      await page.keyboard.press('KeyW');
      await page.keyboard.press('KeyW');
      await sleep(9000);
      await page.screenshot({ path: join(out, 'demo-raid.png') });
      console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.captain())), JSON.stringify(await page.evaluate(() => window.__ghostlight.stats())));
      await page.close();
      continue;
    }
    if (what === 'pan') {
      // base-building 3.5: in the base view, a left drag pans, a right drag turns, the wheel zooms out.
      const page = await open('?calm&skipIntro');
      await sleep(1500);
      await page.keyboard.press('Tab');
      await sleep(4000);
      await page.mouse.move(900, 400);
      await page.mouse.down();
      await page.mouse.move(900, 650, { steps: 12 });
      await page.mouse.up();
      await sleep(1500);
      await page.screenshot({ path: join(out, 'pan-a.png') });
      await page.mouse.move(900, 400);
      await page.mouse.down({ button: 'right' });
      await page.mouse.move(1150, 400, { steps: 12 });
      await page.mouse.up({ button: 'right' });
      await sleep(1500);
      await page.screenshot({ path: join(out, 'pan-b.png') });
      for (let k = 0; k < 10; k++) {
        await page.mouse.wheel(0, 400);
        await sleep(60);
      }
      await sleep(1500);
      await page.screenshot({ path: join(out, 'pan-c.png') });
      console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.stats())));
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
    if (what === 'coins') {
      // combat 7: loot coins burst from practice fort 3's towers (a screenshot-only burst; the battle doesn't change).
      const page = await open('?calm&scenario=practice-fort-3');
      await sleep(3500);
      await page.evaluate(() => window.__ghostlight.previewCoins());
      for (const [k, wait] of [[0, 250], [1, 450], [2, 900]]) {
        await sleep(wait);
        await page.screenshot({ path: join(out, `coins-${k}.png`) });
      }
      console.log(what, JSON.stringify({ coins: (await page.evaluate(() => window.__ghostlight.battle()))?.coins, stats: await page.evaluate(() => window.__ghostlight.stats()) }));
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
    } else if (what === 'helm' || what === 'seashore') {
      // The captain at the wheel, then (seashore) rowed ashore on Last Light and walking inland.
      const page = await open('?calm&skipIntro');
      await page.waitForFunction(() => window.__ghostlight.captainModel(), null, { timeout: 20000 }).catch(() => {});
      await sleep(1500);
      if (what === 'helm') {
        await page.screenshot({ path: join(out, 'helm-a.png') });
        // Orbit round to the ship's quarter and close in, to see him at the wheel.
        await page.mouse.move(640, 300);
        await page.mouse.down();
        await page.mouse.move(820, 330, { steps: 12 });
        await page.mouse.up();
        for (let k = 0; k < 3; k++) { await page.mouse.wheel(0, -400); await sleep(80); }
        await sleep(1200);
        await page.screenshot({ path: join(out, 'helm-b.png') });
      } else {
        await page.keyboard.press('KeyJ');
        await sleep(1800);
        await page.screenshot({ path: join(out, 'seashore-row.png') });
        await page.waitForFunction(() => window.__ghostlight.shore()?.place === 'ashore', null, { timeout: 15000 }).catch(() => {});
        await sleep(600);
        await page.screenshot({ path: join(out, 'seashore-a.png') });
        await page.keyboard.down('KeyW');
        await sleep(2500);
        await page.keyboard.up('KeyW');
        await sleep(400);
        await page.screenshot({ path: join(out, 'seashore-b.png') });
        console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.shore())));
      }
      console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.stats())));
      await page.close();
    } else if (what === 'hill') {
      // The owner's report (Dec 2): ashore on Last Light, walk up the hill, then turn the view round
      // so the camera is uphill of the captain, and walk on. The camera must stay above the ground.
      const page = await open('?calm&skipIntro');
      await page.waitForFunction(() => window.__ghostlight.captainModel(), null, { timeout: 20000 }).catch(() => {});
      await sleep(1200);
      await page.keyboard.press('KeyJ');
      await page.waitForFunction(() => window.__ghostlight.shore()?.place === 'ashore', null, { timeout: 15000 }).catch(() => {});
      await page.keyboard.down('KeyW');
      await sleep(5000);
      await page.keyboard.up('KeyW');
      await sleep(800);
      await page.screenshot({ path: join(out, 'hill-a.png') });
      await page.mouse.move(640, 360);
      await page.mouse.down();
      await page.mouse.move(640 + Math.PI / 0.006, 360, { steps: 20 });
      await page.mouse.up();
      await sleep(1500);
      await page.screenshot({ path: join(out, 'hill-b.png') });
      await page.keyboard.down('KeyA');
      await sleep(2500);
      await page.keyboard.up('KeyA');
      await sleep(800);
      await page.screenshot({ path: join(out, 'hill-c.png') });
      console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.shore())), JSON.stringify(await page.evaluate(() => window.__ghostlight.stats())));
      await page.close();
    } else if (what === 'ashore') {
      // Practice fort 1: sail in, J over the side, walk inland and swing the cutlass, then back to the shore.
      const page = await open('?calm&scenario=practice-fort-1');
      await page.waitForFunction(() => window.__ghostlight.captainModel(), null, { timeout: 20000 }).catch(() => {});
      await page.keyboard.press('KeyW');
      await page.keyboard.press('KeyW');
      for (let s = 0; s < 40; s++) {
        await sleep(500);
        await page.keyboard.press('KeyJ');
        const c = (await page.evaluate(() => window.__ghostlight.battle()))?.captain;
        if (c && c.place !== 'aboard') break;
      }
      await sleep(1200);
      await page.screenshot({ path: join(out, 'ashore-row.png') });
      await page.waitForFunction(() => window.__ghostlight.battle()?.captain?.place === 'ashore', null, { timeout: 15000 }).catch(() => {});
      await sleep(500);
      await page.screenshot({ path: join(out, 'ashore-a.png') });
      await page.keyboard.down('KeyW');
      await page.keyboard.down('Space');
      await sleep(3500);
      await page.keyboard.up('KeyW');
      await sleep(1500);
      await page.screenshot({ path: join(out, 'ashore-b.png') });
      await page.keyboard.up('Space');
      console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.stats())), JSON.stringify(await page.evaluate(() => window.__ghostlight.battle()?.captain)));
      await page.close();
    } else if (what === 'land') {
      // Last Light drawn with every plot (a preview: the captain's land doesn't change), from two sides.
      const page = await open('?calm&skipIntro');
      await sleep(1200);
      await page.evaluate(() => window.__ghostlight.previewLand(['eastPoint', 'barracksPoint', 'westPoint', 'wreckersPoint', 'islet']));
      // The base view (Tab) frames Last Light; drag from the open water on the right to turn it.
      await page.keyboard.press('Tab');
      await sleep(1500);
      await page.mouse.move(900, 300);
      await page.mouse.down();
      await page.mouse.move(900, 330, { steps: 10 });
      await page.mouse.up();
      await sleep(2500);
      await page.screenshot({ path: join(out, 'land-a.png') });
      await page.mouse.move(700, 360);
      await page.mouse.down();
      await page.mouse.move(1100, 360, { steps: 14 });
      await page.mouse.up();
      await sleep(2500);
      await page.screenshot({ path: join(out, 'land-b.png') });
      console.log(what, JSON.stringify(await page.evaluate(() => window.__ghostlight.stats())));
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
