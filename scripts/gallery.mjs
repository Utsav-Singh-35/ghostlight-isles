// Devpost gallery: one clean 1920x1080 screenshot of each key moment, from the production build.
// Build first (npm run build). Usage: node scripts/gallery.mjs [outDir] [scene ...]
// The HUD stays (it shows how the game plays); only the tutorial card and pop-up event cards are
// hidden, so each picture shows one moment.
import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const out = process.argv[2] ?? 'Documents/gallery';
const only = process.argv.slice(3);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const server = await preview({ logLevel: 'silent', preview: { port: 4331, strictPort: false, open: false, host: '127.0.0.1' } });
const base = (server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4331/').replace(/\/$/, '');
const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--ignore-gpu-blocklist'] });
await mkdir(out, { recursive: true });
const errors = [];

// Each page is a new browser context, so a new demo guest.
async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/${query}`);
  await page.waitForFunction(() => window.__ghostlight?.ready === true, null, { timeout: 30000 });
  await page.addStyleTag({ content: '.orders, .cc-visit { display: none !important; }' });
  return page;
}
/** Hides the kraken's "has risen" notice and the slow-graphics tip (headless Chrome renders slowly), which have no class of their own. */
const hideNotices = (page) =>
  page.evaluate(() => {
    for (const el of document.querySelectorAll('.overlay div')) {
      if (/^(The kraken has risen|Running slowly)/.test(el.textContent?.trim() ?? '') && el.querySelector('button')) el.style.display = 'none';
    }
  });
async function shot(page, name) {
  await hideNotices(page);
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log('saved', name);
}

/** Waits until the world's Blood Moon (which follows the clock) is over, so a shot shows a calm night. */
async function calmNight() {
  const page = await open('?calm&skipIntro');
  await page.waitForFunction(() => /rises in/.test(document.querySelector('.overlay')?.textContent ?? ''), null, { timeout: 420000, polling: 2000 });
  await page.close();
}

const SCENES = {
  async '01-title'() {
    const page = await open('?calm');
    await sleep(3500);
    await shot(page, '01-title');
    await page.close();
  },
  async '02-sailing'() {
    // A calm night, so this differs from the Blood Moon shot.
    await calmNight();
    const page = await open('?calm&skipIntro');
    await page.keyboard.press('KeyW');
    await sleep(150);
    await page.keyboard.press('KeyW');
    await sleep(5200);
    await shot(page, '02-sailing');
    await page.close();
  },
  async '03-fort-battle'() {
    const page = await open('?calm&scenario=practice-fort-3');
    await page.keyboard.press('KeyW');
    await sleep(6500);
    await page.keyboard.down('KeyQ');
    await page.keyboard.down('KeyE');
    await sleep(1200);
    await shot(page, '03-fort-battle');
    await page.close();
  },
  async '04-loot-coins'() {
    const page = await open('?calm&scenario=practice-fort-3');
    await sleep(3500);
    await page.evaluate(() => window.__ghostlight.previewCoins());
    await sleep(450);
    await shot(page, '04-loot-coins');
    await page.close();
  },
  async '05-captain-ashore'() {
    const page = await open('?calm&scenario=practice-fort-1');
    await page.waitForFunction(() => window.__ghostlight.captainModel(), null, { timeout: 20000 }).catch(() => {});
    await page.keyboard.press('KeyW');
    await page.keyboard.press('KeyW');
    for (let s = 0; s < 40; s++) {
      await sleep(500);
      await page.keyboard.press('KeyJ');
      if ((await page.evaluate(() => window.__ghostlight.battle()))?.captain?.place !== 'aboard') break;
    }
    await page.waitForFunction(() => window.__ghostlight.battle()?.captain?.place === 'ashore', null, { timeout: 15000 }).catch(() => {});
    await page.keyboard.down('KeyW');
    await page.keyboard.down('Space');
    await sleep(3000);
    await page.keyboard.up('KeyW');
    await sleep(900);
    await shot(page, '05-captain-ashore');
    await page.close();
  },
  async '06-landing-party'() {
    const page = await open('?calm&scenario=practice-fort-3');
    await page.keyboard.press('KeyW');
    await page.keyboard.press('KeyW');
    await page.keyboard.down('KeyL');
    await page.keyboard.down('KeyQ');
    await page.keyboard.down('KeyE');
    await page.waitForFunction(() => window.__ghostlight.battle()?.landed === true, null, { timeout: 30000 }).catch(() => {});
    await page.keyboard.press('KeyS');
    await page.keyboard.press('KeyS');
    // Landing turns on the watch-the-fight camera by itself (C would turn it off).
    await sleep(6000);
    await shot(page, '06-landing-party');
    await page.close();
  },
  async '07-last-light'() {
    const page = await open('?calm&skipIntro');
    await sleep(1500);
    await page.keyboard.press('Tab');
    await sleep(4800);
    await shot(page, '07-last-light');
    await page.close();
  },
  async '08-blood-moon'() {
    const page = await open('?calm&skipIntro');
    await page.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 });
    await page.getByRole('button', { name: 'Summon the Blood Moon' }).click();
    await sleep(3500);
    await shot(page, '08-blood-moon');
    await page.close();
  },
  async '09-castle-siege'() {
    const page = await open('?skipIntro');
    await page.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 });
    await page.getByRole('button', { name: 'Summon the Blood Moon' }).click();
    await page.waitForFunction(() => window.__ghostlight.mode === 'battle', null, { timeout: 40000 }).catch(() => {});
    await page.waitForFunction(() => window.__ghostlight.battle()?.citadelDrawn === true, null, { timeout: 15000 }).catch(() => {});
    // About 16 seconds in, the green ghost ships close on the island.
    await sleep(16000);
    await shot(page, '09-castle-siege');
    await page.getByText('Last Light holds').waitFor({ timeout: 40000 });
    await sleep(1200);
    await shot(page, '09b-last-light-holds');
    await page.close();
  },
  async '10-kraken'() {
    const page = await open('?calm&scenario=practice-kraken');
    await sleep(12000);
    await page.keyboard.press('KeyX');
    await sleep(1500);
    await shot(page, '10-kraken');
    await page.close();
  },
  async '11-raid'() {
    const page = await open('?calm&skipIntro');
    await page.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 }).catch(() => {});
    await sleep(800);
    await page.keyboard.press('KeyR');
    await page.waitForSelector('.side-panel:not([hidden]) .sp-row', { timeout: 10000 });
    await sleep(500);
    await shot(page, '11a-raid-list');
    await page.locator('.side-panel .sp-row', { hasText: 'Bess Harrow' }).getByRole('button').click();
    await page.waitForFunction(() => window.__ghostlight.mode === 'battle', null, { timeout: 10000 }).catch(() => {});
    await page.keyboard.press('KeyW');
    await page.keyboard.press('KeyW');
    await sleep(9000);
    await page.keyboard.down('KeyQ');
    await sleep(900);
    await shot(page, '11-raid');
    await page.close();
  },
  async '12-ambush'() {
    const page = await open('?calm&scenario=practice-ambush');
    await page.keyboard.press('KeyW');
    await sleep(5500);
    await shot(page, '12-ambush');
    await page.close();
  },
  async '13-crew'() {
    await calmNight();
    const page = await open('?calm&scenario=lineup');
    await sleep(2500);
    // Turn the camera to the front of the lineup (0.006 radians a pixel) before its slow orbit moves on.
    await page.mouse.move(400, 400);
    await page.mouse.down();
    await page.mouse.move(531, 400, { steps: 8 });
    await page.mouse.up();
    await page.mouse.move(640, 300);
    await page.mouse.wheel(0, -300);
    await sleep(2400);
    await shot(page, '13-crew');
    await page.close();
  },
};

try {
  for (const [name, take] of Object.entries(SCENES)) {
    if (only.length && !only.includes(name)) continue;
    try {
      await take();
    } catch (e) {
      console.log('FAILED', name, String(e).slice(0, 200));
    }
  }
  if (!only.length) {
    // Taken by the smoke test, which sinks a ship to get there (minutes of play).
    await copyFile('Documents/screenshots/15-davy-jones-locker.png', join(out, '14-davy-jones-locker.png'));
    await copyFile('Documents/screenshots/architecture.png', join(out, '15-architecture.png'));
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(errors.length ? `errors: ${errors.slice(0, 5).join(' | ')}` : 'no errors');
process.exit(0);
