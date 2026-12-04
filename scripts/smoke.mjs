// Browser smoke test: serves the production build with Vite's preview server (which also serves the
// game API at /api, like Netlify), drives the game in the installed Chrome or Edge, checks it really
// works and stays inside the performance budget, and saves screenshots.
// Usage: npm run build && npm run smoke
import { mkdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const DIST = resolve('dist');
const SHOTS = resolve('Documents', 'screenshots');
const BUDGET = { drawCalls: 150, pointLights: 4 };
const SPAWN = { x: 0, z: 85 };

async function startServer() {
  const server = await preview({ logLevel: 'silent', preview: { port: 4317, strictPort: false, open: false, host: '127.0.0.1' } });
  const url = server.resolvedUrls?.local[0] ?? 'http://127.0.0.1:4317/';
  return { server, base: url.replace(/\/$/, '') };
}

async function launchBrowser() {
  const attempts = [
    { channel: 'chrome', args: ['--ignore-gpu-blocklist'] },
    { channel: 'msedge', args: ['--ignore-gpu-blocklist'] },
    { channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  ];
  let lastError;
  for (const attempt of attempts) {
    try {
      return await chromium.launch({ headless: true, ...attempt });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${message}`);
};

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Sails a fort battle with the keyboard the way the server tests' autopilot does: circle the
 * island 14 m off its shore with the island to port, both broadsides held. Stops when it ends.
 */
async function sailLikeTheAutopilot(page, timeoutMs) {
  await page.keyboard.down('KeyQ');
  await page.keyboard.down('KeyE');
  let held = null;
  const ends = Date.now() + timeoutMs;
  try {
    while (Date.now() < ends) {
      const s = await page.evaluate(() => ({ ship: window.__ghostlight.ship(), battle: window.__ghostlight.battle() }));
      if (!s.battle || s.battle.result) break;
      const { x, z, heading } = s.ship;
      // Round a shaped island the ring follows its hills: the debug readout gives the hull's reach in 32 directions.
      const reach = s.battle.reach;
      const at = ((Math.atan2(x, z) / (2 * Math.PI)) * reach.length + reach.length) % reach.length;
      const k = Math.floor(at);
      const ring = reach[k] + (reach[(k + 1) % reach.length] - reach[k]) * (at - k) + 14;
      const error = Math.hypot(x, z) - ring;
      const desired = Math.atan2(x, z) - (Math.PI / 2 + Math.max(-0.6, Math.min(0.9, error * 0.03)));
      const rudder = Math.round(Math.max(-1, Math.min(1, -wrapAngle(desired - heading) * 2.5)));
      const want = rudder > 0 ? 'KeyD' : rudder < 0 ? 'KeyA' : null;
      if (want !== held) {
        if (held) await page.keyboard.up(held);
        if (want) await page.keyboard.down(want);
        held = want;
      }
      await sleep(50);
    }
  } finally {
    if (held) await page.keyboard.up(held);
    await page.keyboard.up('KeyQ');
    await page.keyboard.up('KeyE');
  }
}

/** Opens the game. Pages are calm (no automatic Blood Moon sieges) unless `calm: false`. */
async function openGame(browser, base, query, errors, { calm = true } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  const q = calm ? `${query}${query.includes('?') ? '&' : '?'}calm` : query;
  await page.goto(`${base}/${q}`);
  await page.waitForFunction(() => window.__ghostlight?.ready === true, null, { timeout: 30000 });
  return page;
}

async function main() {
  await stat(join(DIST, 'index.html')).catch(() => {
    throw new Error('No production build found. Run `npm run build` first.');
  });
  await mkdir(SHOTS, { recursive: true });
  const { server, base } = await startServer();
  const browser = await launchBrowser();
  const errors = [];
  const report = {};

  try {
    // High graphics, with the title screen.
    const page = await openGame(browser, base, '?seed=smoke-test&fresh', errors);
    report.gpu = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
    });
    await page.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 }).catch(() => {});
    const captain = await page.evaluate(() => window.__ghostlight.captain());
    check(captain && captain.online === true && captain.name.length > 1, `a guest captain is created online (${captain?.name})`);
    check(captain && captain.resources.gold === 600, 'a new captain starts with 600 gold');
    await page.reload();
    await page.waitForFunction(() => window.__ghostlight?.ready === true && window.__ghostlight.captain() !== null, null, { timeout: 30000 });
    const again = await page.evaluate(() => window.__ghostlight.captain());
    check(again && captain && again.name === captain.name, 'the captain is remembered after a reload');
    await sleep(1500);
    check(await page.locator('.intro').isVisible(), 'the title screen shows on load');
    check((await page.locator('.screen-warning').count()) === 0, 'a laptop-sized window gets no small-screen warning (guest-demo 6)');
    check((await page.evaluate(() => window.__ghostlight.mode)) === 'intro', 'the camera circles the ship during the intro');
    check((await page.locator('.intro .intro-account-buttons').isVisible()) && /guest/.test((await page.locator('.intro-account-text').textContent()) ?? ''), 'the title screen offers Sign up and Log in to a guest');
    await page.screenshot({ path: join(SHOTS, '01-intro.png') });

    await page.getByRole('button', { name: 'Set sail' }).click();
    await sleep(300);
    await page.keyboard.press('KeyW');
    await sleep(150);
    await page.keyboard.press('KeyW');
    await sleep(4000);
    await page.keyboard.down('KeyD');
    await sleep(1200);
    await page.keyboard.up('KeyD');
    await sleep(4000);

    const ship = await page.evaluate(() => window.__ghostlight.ship());
    const high = await page.evaluate(() => window.__ghostlight.stats());
    report.high = { ...high, ship };
    await page.screenshot({ path: join(SHOTS, '02-sailing.png') });

    check((await page.evaluate(() => window.__ghostlight.mode)) === 'sail', 'Set sail hands control to the player');
    check(ship.sailLevel === 2, 'two presses of W set full sail');
    const moved = Math.hypot(ship.x - SPAWN.x, ship.z - SPAWN.z);
    check(moved > 20, `the ship sailed away from the spawn (${moved.toFixed(1)} m)`);
    check(Math.abs(ship.heading) > 0.05, `holding D turned the ship (heading ${ship.heading.toFixed(3)} rad)`);
    check(high.drawCalls <= BUDGET.drawCalls, `High: ${high.drawCalls} draw calls (budget ${BUDGET.drawCalls})`);
    check(high.pointLights <= BUDGET.pointLights, `High: ${high.pointLights} point lights (budget ${BUDGET.pointLights})`);
    check(high.postProcessing && high.shadows, 'High draws the cinematic look: bloom, the grade and moon shadows, within the budget');
    check(!(await page.locator('.intro').isVisible().catch(() => false)), 'the title screen is gone after setting sail');
    await page.close();

    // Low graphics, straight into the game.
    const low = await openGame(browser, base, '?seed=smoke-test&quality=low&skipIntro', errors);
    await low.keyboard.press('KeyW');
    await sleep(3000);
    const lowStats = await low.evaluate(() => window.__ghostlight.stats());
    report.low = lowStats;
    await low.screenshot({ path: join(SHOTS, '03-low-graphics.png') });
    check(lowStats.pixelRatio === 1, 'Low graphics uses pixel ratio 1');
    check(!lowStats.postProcessing && !lowStats.shadows, 'Low graphics has no post-processing and no shadows');
    check(lowStats.drawCalls <= BUDGET.drawCalls, `Low: ${lowStats.drawCalls} draw calls (budget ${BUDGET.drawCalls})`);
    await low.close();

    // With no server, the same rules run in the browser and save to localStorage.
    const offline = await openGame(browser, base, '?seed=smoke-test&skipIntro&offline&fresh', errors);
    await offline.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 }).catch(() => {});
    const local = await offline.evaluate(() => window.__ghostlight.captain());
    check(local && local.online === false && local.resources.gold === 600, 'offline play creates a captain saved on this device');
    check(await offline.locator('.cb-status').textContent().then((t) => t === 'Saved on this device'), 'the HUD says progress is saved on this device');
    await offline.close();

    // Capture the first haunted island by solving its Lantern Lines, in the standard sea.
    const cap = await openGame(browser, base, '?skipIntro&fresh', errors);
    await cap.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 });
    await sleep(300);
    const firstOrder = await cap.evaluate(() => window.__ghostlight.orders());
    const orderTitle = await cap.locator('.orders-title').textContent().catch(() => '');
    check(firstOrder.visible && firstOrder.current === 1 && /1 of 7/.test(orderTitle ?? ''), `a new captain sees the first of the captain's orders (${orderTitle})`);
    check((await cap.evaluate(() => window.__ghostlight.sound().state)) === 'waiting', 'no audio starts before the first key press');
    await cap.keyboard.press('KeyW');
    await sleep(400);
    check((await cap.evaluate(() => window.__ghostlight.orders().current)) === 2, 'raising the sails ticks off the first order');
    check((await cap.evaluate(() => window.__ghostlight.sound().state)) === 'running', 'the first key press starts the audio');
    const prompted = await cap
      .waitForFunction(() => /haunted/.test(document.querySelector('.context-prompt:not([hidden]) .cp-title')?.textContent ?? ''), null, { timeout: 30000 })
      .then(() => true)
      .catch(() => false);
    check(prompted, 'sailing toward a haunted island offers to capture it');
    const promptText = await cap.locator('.context-prompt .cp-detail').textContent().catch(() => '');
    check(/Fort level 1 of 5/.test(promptText ?? '') && !(await cap.getByRole('button', { name: /Lantern Lines/ }).count()), `the prompt shows the fort's level and offers only a battle (${promptText})`);
    // The label moves with the camera every frame, so send the click straight to it.
    await cap.locator('.island-label.island-haunted', { hasText: 'Coffin Rock' }).first().dispatchEvent('click');
    await sleep(300);
    const reportTitle = await cap.locator('.context-prompt:not([hidden]) .cp-title').textContent().catch(() => '');
    check(/fort 1 of 5/.test(reportTitle ?? ''), `clicking a fort's name opens its fort report (${reportTitle})`);
    const reportText = (await cap.locator('.context-prompt:not([hidden])').textContent().catch(() => '')) ?? '';
    check(/Toughness ★☆☆☆☆/.test(reportText), 'the fort report shows its toughness in stars');
    await cap.keyboard.press('KeyS');
    await cap.keyboard.press('Digit1');
    await cap.waitForFunction(() => window.__ghostlight.mode === 'battle', null, { timeout: 10000 }).catch(() => {});
    check((await cap.evaluate(() => window.__ghostlight.mode)) === 'battle', 'pressing 1 starts the battle for the fort');
    await sleep(6000);
    await cap.screenshot({ path: join(SHOTS, '07-capture-battle.png') });
    await sailLikeTheAutopilot(cap, 170000);
    await cap.waitForFunction(() => window.__ghostlight.resultShowing(), null, { timeout: 15000 }).catch(() => {});
    const capturedCheer = await cap.evaluate(() => window.__ghostlight.battle()?.victory);
    check(capturedCheer?.cheering === true, 'breaking the fort is celebrated before the result card (Victory! and a cheer)');
    const capturedCoins = await cap.evaluate(() => window.__ghostlight.battle()?.coins ?? 0);
    check(capturedCoins >= 24, `gold coins burst from the fort's broken towers and keep (combat 7: ${capturedCoins} coins)`);
    const afterCapture = await cap.evaluate(() => window.__ghostlight.captain());
    check(afterCapture && afterCapture.captured.includes(1), 'breaking the fort in the browser captures the island on the server');
    check(afterCapture && afterCapture.resources.gold > 600, `the capture pays its reward (${afterCapture?.resources.gold} gold)`);
    const rewardText = (await cap.locator('.result-lines').first().textContent().catch(() => '')) ?? '';
    check(/silenced/.test(rewardText) && /In all:/.test(rewardText), 'the result card breaks the reward down, guns silenced and all');
    await cap.screenshot({ path: join(SHOTS, '08-island-captured.png') });
    await cap.getByRole('button', { name: 'Back to the sea' }).click();
    await sleep(1500);
    await cap.screenshot({ path: join(SHOTS, '09-warm-island.png') });
    const ordersAfter = await cap.evaluate(() => window.__ghostlight.orders());
    check(ordersAfter.done.includes('island') && ordersAfter.done.includes('capture'), `the capture ticks off its orders (${ordersAfter.done.join(', ')})`);
    await cap.keyboard.press('KeyM');
    // The HUD redraws its labels on the next frame, so wait for it instead of reading at once.
    await cap.waitForFunction(() => [...document.querySelectorAll('.hud-top-right button')].some((b) => b.textContent === 'Sound: Off'), null, { timeout: 2000 }).catch(() => {});
    const muted = await cap.evaluate(() => window.__ghostlight.sound());
    const soundLabel = await cap.getByRole('button', { name: /^Sound:/ }).textContent();
    check(!muted.enabled && soundLabel === 'Sound: Off', `M turns the sound off and the HUD says so (${soundLabel})`);
    await cap.getByRole('button', { name: /^Sound:/ }).click();
    check((await cap.evaluate(() => window.__ghostlight.sound().enabled)) === true, 'the HUD button turns it back on');
    await cap.close();

    // Build a Spirit Lantern on Last Light from the base panel.
    const basePage = await openGame(browser, base, '?skipIntro&fresh', errors);
    await basePage.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 });
    await basePage.keyboard.press('Tab');
    const panelOpen = await basePage.locator('.base-panel').isVisible();
    check(panelOpen, 'Tab opens the base panel');
    check((await basePage.evaluate(() => window.__ghostlight.citadel())) === false, 'a level 1 Last Light has its lighthouse alone, with no citadel yet');
    // Grow Last Light: buy East Point, and see a tower spot come with it (island-shapes).
    const spotsBefore = (await basePage.locator('.bp-section', { hasText: /^Towers:/ }).textContent()) ?? '';
    await basePage.locator('.bp-slot', { hasText: 'East Point' }).getByRole('button', { name: /^Buy/ }).click();
    await basePage.waitForFunction(() => (window.__ghostlight.captain()?.land ?? []).includes('eastPoint'), null, { timeout: 10000 }).catch(() => {});
    const grown = await basePage.evaluate(() => window.__ghostlight.captain());
    check(grown?.land?.includes('eastPoint') && grown.resources.gold === 300, `buying East Point costs 300 gold (${grown?.resources.gold} gold left)`);
    const spotsAfter = (await basePage.locator('.bp-section', { hasText: /^Towers:/ }).textContent()) ?? '';
    check(/of 7 spots/.test(spotsAfter), `East Point adds a tower spot ("${spotsBefore}" then "${spotsAfter}")`);
    // Place a Spirit Lantern by clicking a spot on the new headland (free-placement).
    await basePage.locator('.bp-place').getByRole('button', { name: /Place a Spirit Lantern/ }).click();
    await sleep(600);
    let aim = null;
    for (const [x, z] of [[50, 18], [46, 22], [54, 12], [44, 14], [52, 24]]) {
      const p = await basePage.evaluate(([px, pz]) => window.__ghostlight.screenOf(px, pz), [x, z]);
      const onCanvas = p.visible && (await basePage.evaluate(([sx, sy]) => document.elementFromPoint(sx, sy)?.tagName === 'CANVAS', [p.x, p.y]));
      if (onCanvas) {
        aim = { x: p.x, y: p.y, spot: [x, z] };
        break;
      }
    }
    check(aim !== null, 'East Point shows in the base view, clear of the panels');
    if (aim) {
      await basePage.mouse.move(aim.x - 20, aim.y);
      await basePage.mouse.move(aim.x, aim.y, { steps: 4 });
      await sleep(300);
      const marker = await basePage.evaluate(() => window.__ghostlight.placement());
      check(marker?.ok === true, `the marker says the spot is allowed (${marker?.problem ?? 'allowed'})`);
      await basePage.screenshot({ path: join(SHOTS, '24-place-defense.png') });
      await basePage.mouse.click(aim.x, aim.y);
    }
    await basePage.waitForFunction(() => window.__ghostlight.captain()?.defenses === 2, null, { timeout: 10000 }).catch(() => {});
    const builder = await basePage.evaluate(() => window.__ghostlight.captain());
    check(builder && builder.defenses === 2, 'clicking the spot builds the Spirit Lantern there');
    const placed = builder?.spots?.find((d) => d.type === 'spiritLantern');
    check(placed && aim && Math.hypot(placed.x - aim.spot[0], placed.z - aim.spot[1]) < 3, `the lantern stands where it was clicked (${placed?.x?.toFixed?.(1)}, ${placed?.z?.toFixed?.(1)})`);
    check(builder && builder.resources.gold === 150 && builder.resources.ectoplasm === 10, `the server charges exactly 150 gold and 20 ectoplasm (${builder?.resources.gold} gold, ${builder?.resources.ectoplasm} ectoplasm left)`);
    // free-placement 5: a click on the built lantern picks it up to move it; Esc leaves it where it is.
    if (placed) {
      const foot = await basePage.evaluate(([px, pz]) => window.__ghostlight.screenOf(px, pz), [placed.x, placed.z]);
      await basePage.mouse.click(foot.x, foot.y - 12);
      await sleep(300);
      const picking = await basePage.evaluate(() => window.__ghostlight.placing());
      check(picking?.type === 'spiritLantern' && typeof picking.slot === 'number', `clicking the lantern on the island picks it up to move it (${JSON.stringify(picking)})`);
      await basePage.keyboard.press('Escape');
      await sleep(200);
      check((await basePage.evaluate(() => window.__ghostlight.placing())) === null && (await basePage.locator('.base-panel').isVisible()), 'Esc puts the picked-up lantern back and keeps the base view open');
    }
    await sleep(2500);
    await basePage.screenshot({ path: join(SHOTS, '10-base.png') });
    await basePage.getByRole('tab', { name: 'Shipwright' }).click().catch(() => {});
    await sleep(200);
    const wright = (await basePage.locator('.base-panel').textContent()) ?? '';
    check(/Pumpkin Mortar/.test(wright), 'the shipwright offers the Pumpkin Mortar');
    check(/Harpoon Gun/.test(wright) && /Rocket Volley/.test(wright), 'the shipwright offers the Harpoon Gun and the Rocket Volley');
    check(/Brig 1: your flagship/.test(wright) && /Galleon:/.test(wright), 'the shipwright lists the fleet and ships to build');
    await basePage.getByRole('tab', { name: 'Tavern' }).click().catch(() => {});
    await sleep(200);
    const tavern = (await basePage.locator('.base-panel').textContent()) ?? '';
    check(/Cutlass Buccaneer: 3 aboard, 2 ashore/.test(tavern) && /Ship's Surgeon/.test(tavern), 'the Tavern shows the starting crew aboard and ashore');
    await basePage.locator('.bp-slot', { hasText: 'Lantern Archer' }).getByRole('button', { name: /Recruit ashore/ }).click();
    await basePage.waitForFunction(() => /Lantern Archer: 1 aboard, 1 ashore/.test(document.querySelector('.base-panel')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {});
    check(/Lantern Archer: 1 aboard, 1 ashore/.test((await basePage.locator('.base-panel').textContent()) ?? ''), 'recruiting at the Tavern posts an Archer ashore');
    // base-building 3.5: a left drag on the island pans the base view; landing-parties 8: the crew walk about.
    const homeCrewBefore = await basePage.evaluate(() => window.__ghostlight.crew());
    const baseCamBefore = await basePage.evaluate(() => window.__ghostlight.camera());
    await basePage.mouse.move(900, 380);
    await basePage.mouse.down();
    await basePage.mouse.move(1100, 520, { steps: 10 });
    await basePage.mouse.up();
    await sleep(2500);
    const baseCamAfter = await basePage.evaluate(() => window.__ghostlight.camera());
    const basePanned = Math.hypot(baseCamAfter.x - baseCamBefore.x, baseCamAfter.z - baseCamBefore.z);
    check(basePanned > 5, `a left drag pans the base view across Last Light (${basePanned.toFixed(1)} m)`);
    const homeCrewAfter = await basePage.evaluate(() => window.__ghostlight.crew());
    const homeCrewMoved = homeCrewAfter.filter((p, i) => homeCrewBefore[i] && Math.hypot(p.x - homeCrewBefore[i].x, p.z - homeCrewBefore[i].z) > 1).length;
    check(homeCrewAfter.length >= 3 && homeCrewMoved >= 2, `the crew ashore walk about Last Light (${homeCrewMoved} of ${homeCrewAfter.length} moved)`);
    await basePage.keyboard.press('Tab');
    check(!(await basePage.locator('.base-panel').isVisible()), 'Tab closes the base panel again');
    await basePage.close();

    // Create an account from the Account panel, stay logged in after a reload, log out, log back in.
    const acct = await openGame(browser, base, '?skipIntro&fresh', errors);
    await acct.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 });
    const guestId = await acct.evaluate(() => window.__ghostlight.captain().name);
    check(/Guest: sign up/.test((await acct.locator('.cb-account').textContent()) ?? ''), 'the captain bar tells a guest to sign up to keep their captain');
    await acct.getByRole('button', { name: 'Sign up / Log in' }).click();
    const createForm = acct.getByRole('form', { name: 'Sign up' });
    check(await createForm.isVisible(), 'the Account panel opens on Sign up for a guest');
    const username = `Smoke_${Date.now().toString(36).slice(-6)}`;
    await createForm.getByLabel('Username').fill(username);
    await createForm.getByLabel('Password', { exact: true }).fill('short');
    await createForm.getByRole('button', { name: 'Create account and keep my captain' }).click();
    await acct.waitForFunction(() => (document.querySelector('.ac-form .ac-error')?.textContent ?? '') !== '', null, { timeout: 10000 }).catch(() => {});
    check(/Passwords need/.test((await createForm.locator('.ac-error').textContent()) ?? ''), 'the account form says why a short password is refused');
    await createForm.getByLabel('Password', { exact: true }).fill('lanterns-burn-late');
    await createForm.getByLabel('Confirm password').fill('lanterns-burn-lat');
    await createForm.getByRole('button', { name: 'Create account and keep my captain' }).click();
    check(/don't match/.test((await createForm.locator('.ac-error').textContent()) ?? ''), 'sign up catches a mistyped confirmation');
    await createForm.getByLabel('Confirm password').fill('lanterns-burn-late');
    await createForm.getByRole('button', { name: 'Create account and keep my captain' }).click();
    await acct.waitForFunction((u) => window.__ghostlight.captain()?.username === u, username, { timeout: 15000 }).catch(() => {});
    const afterRegister = await acct.evaluate(() => window.__ghostlight.captain());
    check(afterRegister.username === username && afterRegister.name === username, `creating an account keeps the captain and names it ${username} (was ${guestId})`);
    check(/· Guest/.test((await acct.locator('.cb-name').textContent()) ?? '') === false, 'the captain bar stops saying Guest');
    await acct.reload();
    await acct.waitForFunction(() => window.__ghostlight?.ready === true && window.__ghostlight.captain() !== null, null, { timeout: 30000 });
    check((await acct.evaluate(() => window.__ghostlight.captain().username)) === username, 'a reload stays logged in');
    await acct.getByRole('button', { name: username, exact: true }).click();
    await Promise.all([acct.waitForEvent('load'), acct.getByRole('button', { name: 'Log out' }).click()]);
    await acct.waitForFunction(() => window.__ghostlight?.ready === true && window.__ghostlight.captain() !== null, null, { timeout: 30000 });
    check((await acct.evaluate(() => window.__ghostlight.captain().username)) === null, 'logging out goes back to a guest');
    await acct.getByRole('button', { name: 'Sign up / Log in' }).click();
    await acct.getByRole('tab', { name: 'Log in' }).click();
    const loginForm = acct.getByRole('form', { name: 'Log in' });
    await loginForm.getByLabel('Username').fill(username.toLowerCase());
    await loginForm.getByLabel('Password', { exact: true }).fill('lanterns-burn-late');
    await Promise.all([acct.waitForEvent('load'), loginForm.getByRole('button', { name: 'Log in' }).click()]);
    await acct.waitForFunction(() => window.__ghostlight?.ready === true && window.__ghostlight.captain() !== null, null, { timeout: 30000 });
    check((await acct.evaluate(() => window.__ghostlight.captain().username)) === username, 'logging in with the username in any case brings the captain back');
    await acct.screenshot({ path: join(SHOTS, '17-account.png') });
    await acct.close();

    // Raid a rival from the raid list, then read the Captain's Log.
    const raidPage = await openGame(browser, base, '?skipIntro&fresh', errors);
    await raidPage.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 });
    await raidPage.keyboard.press('KeyR');
    await raidPage.waitForSelector('.side-panel:not([hidden]) .sp-row', { timeout: 10000 }).catch(() => {});
    const targetCount = await raidPage.locator('.side-panel .sp-row').count();
    check(targetCount === 8, `R lists islands to raid (${targetCount})`);
    const stars = await raidPage.locator('.side-panel .sp-row .toughness').count();
    check(stars === targetCount, `every raid target shows its toughness in stars (${stars} of ${targetCount})`);
    check(await raidPage.locator('.cb-trial').textContent().then((t) => /Trial: every weapon for [1-3] more/.test(t ?? '')), 'a captain early in their trial is told about it');
    await raidPage.screenshot({ path: join(SHOTS, '11-raid-list.png') });
    await raidPage.locator('.side-panel .sp-row').last().getByRole('button').click();
    await raidPage.waitForFunction(() => window.__ghostlight.mode === 'battle', null, { timeout: 10000 }).catch(() => {});
    check((await raidPage.evaluate(() => window.__ghostlight.mode)) === 'battle', 'choosing a target starts the raid battle');
    await sleep(1500);
    await raidPage.getByRole('button', { name: 'Retreat' }).click();
    await raidPage.waitForFunction(() => window.__ghostlight.resultShowing(), null, { timeout: 10000 }).catch(() => {});
    check(await raidPage.locator('.result-title').textContent().then((t) => /held|raided/.test(t ?? '')), 'the raid ends with a result card from the server');
    check((await raidPage.evaluate(() => window.__ghostlight.battle()?.victory?.cheering)) === false, 'retreating with nothing won shows no celebration');
    await raidPage.getByRole('button', { name: 'Back to the sea' }).click();
    await raidPage.keyboard.press('KeyL');
    await raidPage.waitForSelector('.side-panel:not([hidden]) .sp-row-title', { timeout: 10000 }).catch(() => {});
    check(await raidPage.locator('.side-panel .sp-row-title').first().textContent().then((t) => /Raid on/.test(t ?? '')), 'the Captain’s Log reports the raid');
    await raidPage.getByRole('tab', { name: 'Leaderboard' }).click();
    await raidPage.waitForSelector('.sp-rank', { timeout: 10000 }).catch(() => {});
    check((await raidPage.locator('.sp-rank').count()) === 10, 'the leaderboard shows the top 10');
    await raidPage.screenshot({ path: join(SHOTS, '12-leaderboard.png') });
    await raidPage.close();

    // The demo for guests (guest-demo): a new guest starts with the demo base, is told it is for guests
    // only, sees the demo islands first in the raid list and raids the biggest.
    const demo = await openGame(browser, base, '?skipIntro', errors);
    await demo.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 });
    const demoCaptain = await demo.evaluate(() => window.__ghostlight.captain());
    check(demoCaptain?.demo === true && demoCaptain.homeLevel === 3 && demoCaptain.land.length === 5 && demoCaptain.defenses === 21, `a new guest starts with the demo base (level ${demoCaptain?.homeLevel}, ${demoCaptain?.land?.length} plots, ${demoCaptain?.defenses} defenses)`);
    check(/Demo guest: sign up to start your own captain/.test((await demo.locator('.cb-account').textContent()) ?? ''), 'the captain bar tells a demo guest that signing up starts their own captain');
    await demo.keyboard.press('Tab');
    await sleep(800);
    check(await demo.locator('.base-panel .bp-demo').isVisible(), 'the base panel says the demo base is for guests');
    await demo.waitForFunction(() => window.__ghostlight.citadel(), null, { timeout: 10000 }).catch(() => {});
    check((await demo.evaluate(() => window.__ghostlight.citadel())) === true, 'a level 3 Last Light has its citadel round the lighthouse (base-building 5)');
    const demoPumpkins = await demo.evaluate(() => window.__ghostlight.pumpkins());
    check(demoPumpkins >= 19, `jack-o'-lanterns stand round the lighthouse, on the barracks and at the citadel (pumpkins 1: ${demoPumpkins})`);
    const demoCauldron = await demo.evaluate(() => window.__ghostlight.cauldron());
    check(demoCauldron === 0.2, `the barracks cauldron holds the ectoplasm store's share, 300 of 1,500 (pumpkins 5: ${demoCauldron})`);
    const clockLit = await demo.evaluate(() => window.__ghostlight.pumpkinClock());
    const moonLine = (await demo.locator('.cb-moon').first().textContent().catch(() => '')) ?? '';
    check(Number.isInteger(clockLit) && clockLit >= 0 && clockLit <= 6 && (clockLit === 6 || moonLine.includes(`${clockLit} of 6 pumpkins lit`)), `the lighthouse pumpkins count down to the Blood Moon, and the captain bar says so (pumpkins 4: ${clockLit} lit; "${moonLine}")`);
    await sleep(3500);
    await demo.screenshot({ path: join(SHOTS, '25-demo-base.png') });
    const demoStats = await demo.evaluate(() => window.__ghostlight.stats());
    check(demoStats.drawCalls <= BUDGET.drawCalls && demoStats.pointLights <= BUDGET.pointLights, `Demo base: ${demoStats.drawCalls} draw calls, ${demoStats.pointLights} point lights`);
    await demo.keyboard.press('Tab');
    await sleep(500);
    await demo.keyboard.press('KeyR');
    await demo.waitForSelector('.side-panel:not([hidden]) .sp-row', { timeout: 10000 }).catch(() => {});
    const demoRows = await demo.locator('.side-panel .sp-row .sp-row-title').allTextContents();
    check(demoRows.length > 3 && demoRows.slice(0, 3).every((t) => /\(demo island\)/.test(t)), `the raid list opens with the three demo islands (${demoRows.slice(0, 3).join('; ')})`);
    check((await demo.locator('.side-panel .sp-demo').isVisible()) && (await demo.locator('.side-panel .sp-search').count()) === 0, 'the raid list says demo guests raid demo islands, with no search for other captains');
    await demo.locator('.side-panel .sp-row', { hasText: 'Bess Harrow' }).getByRole('button').click();
    await demo.waitForFunction(() => window.__ghostlight.mode === 'battle', null, { timeout: 10000 }).catch(() => {});
    await demo.keyboard.press('KeyW');
    await demo.keyboard.press('KeyW');
    await sleep(9000);
    const demoRaid = await demo.evaluate(() => window.__ghostlight.battle());
    const demoRaidStats = await demo.evaluate(() => window.__ghostlight.stats());
    await demo.screenshot({ path: join(SHOTS, '26-demo-raid.png') });
    check(demoRaid && demoRaid.mode === 'assault' && demoRaid.structuresStanding >= 15 && demoRaid.escorts === 2, `the biggest demo island is a fortress, raided with the demo fleet (${demoRaid?.structuresStanding} standing, ${demoRaid?.escorts} escorts)`);
    check(demoRaidStats.drawCalls <= BUDGET.drawCalls && demoRaidStats.pointLights <= BUDGET.pointLights, `Demo raid: ${demoRaidStats.drawCalls} draw calls, ${demoRaidStats.pointLights} point lights`);
    await demo.getByRole('button', { name: 'Retreat' }).click();
    await demo.waitForFunction(() => window.__ghostlight.resultShowing(), null, { timeout: 10000 }).catch(() => {});
    await demo.getByRole('button', { name: 'Back to the sea' }).click();
    await sleep(500);
    await demo.keyboard.press('KeyL');
    await demo.getByRole('tab', { name: 'Leaderboard' }).click();
    await demo.waitForSelector('.sp-rank', { timeout: 10000 }).catch(() => {});
    check(await demo.locator('.side-panel .sp-demo').isVisible(), 'the leaderboard tells a demo guest that other captains don\'t see them');
    await demo.locator('.side-panel:not(.account-panel):not([hidden])').getByRole('button', { name: 'Close' }).click();
    await sleep(300);
    await demo.locator('.cb-account').click();
    await sleep(300);
    check(await demo.getByRole('form', { name: 'Sign up' }).getByRole('button', { name: 'Create account and start fresh' }).isVisible(), 'the sign-up form tells a demo guest their account starts fresh');
    await demo.close();

    // Summon the Blood Moon: the night turns red and the ghost fleet comes for Last Light.
    const moon = await openGame(browser, base, '?skipIntro&fresh', errors, { calm: false });
    await moon.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 });
    await moon.getByRole('button', { name: 'Summon the Blood Moon' }).click();
    await sleep(3000);
    const red = await moon.evaluate(() => window.__ghostlight.moon());
    check(red.red > 0.5 && red.fleetComing, `summoning turns the night red and the fleet sets out (red ${red.red.toFixed(2)})`);
    const bargains = await moon.locator('.cc-bargain:not([hidden]) .cc-choice').count();
    check(bargains === 4, `while the fleet sails, the Blood Moon offers its three bargains and "No bargain" (${bargains} choices)`);
    await moon.screenshot({ path: join(SHOTS, '13-blood-moon.png') });
    await moon.waitForFunction(() => window.__ghostlight.mode === 'battle', null, { timeout: 15000 }).catch(() => {});
    await sleep(10000);
    const siegeState = await moon.evaluate(() => window.__ghostlight.battle());
    check(siegeState && siegeState.mode === 'siege' && siegeState.ghosts > 0, `the fleet arrives and the siege of Last Light begins (${siegeState?.ghosts ?? 0} ghosts afloat)`);
    const strayLabels = await moon.locator('.island-label:not([hidden])').count();
    check(strayLabels === 0, `no island labels hang over the battle (${strayLabels} showing)`);
    await moon.screenshot({ path: join(SHOTS, '14-siege.png') });
    await moon.close();

    // base-building 5.5: a demo guest's Last Light (level 3) is besieged with its castle standing.
    const castle = await openGame(browser, base, '?skipIntro', errors, { calm: false });
    await castle.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 });
    await castle.getByRole('button', { name: 'Summon the Blood Moon' }).click();
    await castle.waitForFunction(() => window.__ghostlight.mode === 'battle', null, { timeout: 40000 }).catch(() => {});
    await castle.waitForFunction(() => window.__ghostlight.battle()?.citadelDrawn === true, null, { timeout: 15000 }).catch(() => {});
    const castleSiege = await castle.evaluate(() => window.__ghostlight.battle());
    check(castleSiege && castleSiege.mode === 'siege' && castleSiege.citadel === true && castleSiege.citadelDrawn === true, `a level 3 Last Light is besieged with its castle standing and drawn (marked ${castleSiege?.citadel}, drawn ${castleSiege?.citadelDrawn})`);
    await sleep(8000);
    await castle.screenshot({ path: join(SHOTS, '28-siege-castle.png') });
    const castleStats = await castle.evaluate(() => window.__ghostlight.stats());
    check(castleStats.drawCalls <= BUDGET.drawCalls, `Siege with the castle: ${castleStats.drawCalls} draw calls (budget ${BUDGET.drawCalls})`);
    await castle.close();

    // Sink in a raid, wake in Davy Jones' Locker and escape it.
    const deep = await openGame(browser, base, '?skipIntro&fresh', errors);
    await deep.waitForFunction(() => window.__ghostlight.captain() !== null, null, { timeout: 15000 });
    await deep.keyboard.press('KeyR');
    await deep.waitForSelector('.side-panel:not([hidden]) .sp-row', { timeout: 10000 });
    const strongest = await deep.$$eval('.side-panel .sp-row .sp-row-detail', (rows) => {
      let best = 0;
      let bestCount = -1;
      rows.forEach((row, i) => {
        const count = Number(/(\d+) defense/.exec(row.textContent ?? '')?.[1] ?? 0);
        if (count > bestCount) {
          best = i;
          bestCount = count;
        }
      });
      return best;
    });
    await deep.locator('.side-panel .sp-row').nth(strongest).getByRole('button').click();
    await deep.waitForFunction(() => window.__ghostlight.mode === 'battle', null, { timeout: 10000 });
    await deep.keyboard.press('KeyW');
    await deep.waitForFunction(() => window.__ghostlight.resultShowing(), null, { timeout: 160000 }).catch(() => {});
    const sankInRaid = await deep.evaluate(() => window.__ghostlight.battle()?.result?.shipSunk === true);
    check(sankInRaid, 'sitting under the guns of a strong island sinks the ship');
    await deep.getByRole('button', { name: 'Back to the sea' }).click();
    await deep.waitForSelector('.locker:not([hidden])', { timeout: 10000 }).catch(() => {});
    const crewAfter = await deep.evaluate(() => window.__ghostlight.captain());
    check(await deep.locator('.locker').isVisible(), "a sunk ship wakes in Davy Jones' Locker");
    check(crewAfter && (crewAfter.crew.gunner === 'ghost' || crewAfter.crew.navigator === 'ghost'), 'one drowned crew member comes back as a ghost');
    await deep.screenshot({ path: join(SHOTS, '15-davy-jones-locker.png') });
    await deep.keyboard.press('Digit1');
    await deep.waitForTimeout(300);
    const shut = !(await deep.locator('.base-panel').isVisible()) && !(await deep.locator('.context-prompt').isVisible());
    check(shut, 'island actions stay shut while the ship lies in the Locker');
    await deep.getByRole('button', { name: /Escape/ }).click();
    await deep.waitForFunction(() => window.__ghostlight.puzzle() !== null, null, { timeout: 10000 }).catch(() => {});
    await deep.screenshot({ path: join(SHOTS, '16-locker-escape.png') });
    for (const m of (await deep.evaluate(() => window.__ghostlight.puzzle())) ?? []) {
      if (m.current !== m.solution) await deep.locator(`[data-cell="${m.cell}"]`).click();
    }
    await deep.waitForFunction(() => window.__ghostlight.resultShowing(), null, { timeout: 10000 }).catch(() => {});
    check(await deep.locator('.result-title').textContent().then((t) => t === 'You rise from the deep'), 'solving the escape frees the ship with nothing lost');
    const freed = await deep.evaluate(() => window.__ghostlight.captain());
    check(freed && freed.sunk === false, 'the server marks the ship afloat again');
    await deep.close();

    // guest-demo 6: a phone is told the game is made for a laptop or desktop, and can carry on.
    const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const phone = await phoneContext.newPage();
    await phone.goto(`${base}/?calm`);
    await phone.waitForSelector('.screen-warning', { timeout: 15000 }).catch(() => {});
    check(await phone.locator('.screen-warning').isVisible(), 'a phone is told the game is made for a laptop or desktop');
    await phone.screenshot({ path: join(SHOTS, '27-phone-warning.png') });
    await phone.getByRole('button', { name: 'Continue anyway' }).click();
    check((await phone.locator('.screen-warning').count()) === 0, 'Continue anyway closes the warning on a phone');
    await phoneContext.close();

    // A fort battle: sail in at full sail, fire both broadsides, then retreat.
    const fort = await openGame(browser, base, '?seed=smoke-test&scenario=practice-fort', errors);
    check((await fort.evaluate(() => window.__ghostlight.mode)) === 'battle', 'the fort scenario opens a battle');
    await fort.keyboard.press('KeyW');
    await fort.keyboard.down('KeyL');
    await sleep(9000);
    await fort.keyboard.up('KeyL');
    await fort.keyboard.press('KeyT');
    await sleep(200);
    const locked = await fort.evaluate(() => window.__ghostlight.battle()?.lock ?? 0);
    check(locked > 0, `T locks the guns on a target (id ${locked})`);
    // combat 6.5: a click on a weapon fires it as its key does, through the recorded input.
    const inputsBefore = await fort.evaluate(() => window.__ghostlight.battle()?.shotsFired ?? 0);
    await fort.locator('.bh-meter-click', { hasText: 'Port guns' }).click();
    await sleep(400);
    const inputsAfter = await fort.evaluate(() => window.__ghostlight.battle()?.shotsFired ?? 0);
    check(inputsAfter > inputsBefore, `clicking Port guns fires them through the recorded input (${inputsBefore} then ${inputsAfter} changes)`);
    await fort.keyboard.down('KeyQ');
    await fort.keyboard.down('KeyE');
    await fort.keyboard.down('KeyA');
    await sleep(9000);
    const fortBattle = await fort.evaluate(() => window.__ghostlight.battle());
    const fortStats = await fort.evaluate(() => window.__ghostlight.stats());
    report.fort = { ...fortStats, battle: fortBattle };
    await fort.screenshot({ path: join(SHOTS, '04-fort-battle.png') });
    await fort.keyboard.up('KeyQ');
    await fort.keyboard.up('KeyE');
    await fort.keyboard.up('KeyA');
    check(fortBattle && fortBattle.tick > 400, `the fort battle runs (${fortBattle?.tick} ticks)`);
    check(fortBattle && fortBattle.pumpkinShots > 0, `the fort's Cannon Towers fire pumpkins (pumpkins 3: up to ${fortBattle?.pumpkinShots} in flight at once)`);
    check(fortBattle && fortBattle.escorts === 1, `a sloop escort sails into the practice battle (${fortBattle?.escorts} afloat)`);
    check(fortBattle && fortBattle.landed && fortBattle.boats === 1, `L lands the party near the shore, with a gunboat in support (${fortBattle?.troopsAshore} ashore against ${fortBattle?.defenders} defenders)`);
    check(fortBattle && fortBattle.shotsFired >= 2, `the player's inputs are recorded for replay (${fortBattle?.shotsFired} changes)`);
    check(fortStats.drawCalls <= BUDGET.drawCalls, `Fort battle: ${fortStats.drawCalls} draw calls (budget ${BUDGET.drawCalls})`);
    // battle-map: the map of the fight shows at the top right, with both sides' counts filled in.
    const fortMap = await fort.evaluate(() => {
      const map = document.querySelector('.bm');
      const canvas = map?.querySelector('canvas');
      const box = canvas?.getBoundingClientRect();
      return { shown: !!map && !map.closest('[hidden]') && (box?.width ?? 0) > 100, right: box ? window.innerWidth - box.right : -1, top: box?.top ?? -1, text: map?.textContent ?? '' };
    });
    check(fortMap.shown && fortMap.top < 60 && fortMap.right < 60 && /\d+ ashore/.test(fortMap.text) && /\d+ troops?/.test(fortMap.text) && /\d+ ghost ships?/.test(fortMap.text), `the battle map shows at the top right with both sides' counts ("${fortMap.text.replace(/\s+/g, ' ').trim()}")`);
    const heard = await fort.evaluate(() => window.__ghostlight.sound());
    check(heard.state === 'running' && heard.cues > 0, `the battle is heard: audio ${heard.state}, ${heard.cues} sounds started`);
    await fort.getByRole('button', { name: 'Retreat' }).click();
    await fort.waitForFunction(() => window.__ghostlight.resultShowing(), null, { timeout: 10000 }).catch(() => {});
    check(await fort.evaluate(() => window.__ghostlight.resultShowing()), 'retreating ends the battle with a result card');
    await fort.screenshot({ path: join(SHOTS, '05-battle-result.png') });
    await fort.getByRole('button', { name: 'Back to the sea' }).click();
    await sleep(500);
    check((await fort.evaluate(() => window.__ghostlight.mode)) === 'sail', 'Back to the sea returns to sailing');
    await fort.close();

    // The captain: J takes him ashore at the fort, W walks him, Space swings his cutlass, and the
    // ship waits unmanned; at the shore J rows him back to the helm.
    const lead = await openGame(browser, base, '?seed=smoke-test&scenario=practice-fort', errors);
    await lead.waitForFunction(() => window.__ghostlight.captainModel(), null, { timeout: 20000 }).catch(() => {});
    check(await lead.evaluate(() => window.__ghostlight.captainModel()), "the captain's model loads");
    await lead.keyboard.press('KeyW');
    await lead.keyboard.press('KeyW');
    for (let s = 0; s < 40; s++) {
      await sleep(500);
      if (await lead.locator('.bh-captain-action:not([hidden])').count()) break;
    }
    check(await lead.locator('.bh-captain-action', { hasText: 'Go ashore (J)' }).isVisible(), 'near the shore, the captain card offers "Go ashore (J)"');
    await lead.keyboard.press('KeyJ');
    await lead.waitForFunction(() => window.__ghostlight.battle()?.captain?.place === 'ashore', null, { timeout: 15000 }).catch(() => {});
    const landed = await lead.evaluate(() => window.__ghostlight.battle());
    check(landed?.captain?.place === 'ashore', 'J rows the captain ashore in the jolly boat');
    check(await lead.locator('.bh-captain-action', { hasText: 'Back to the ship (J)' }).isVisible(), 'on the beach, the captain card offers "Back to the ship (J)"');
    await lead.keyboard.down('KeyW');
    await lead.keyboard.down('Space');
    await sleep(3000);
    await lead.keyboard.up('KeyW');
    await sleep(1200);
    const walked = await lead.evaluate(() => window.__ghostlight.battle());
    await lead.screenshot({ path: join(SHOTS, '22-captain-ashore.png') });
    await lead.keyboard.up('Space');
    const inland = landed?.captain && walked?.captain ? Math.hypot(walked.captain.x - landed.captain.x, walked.captain.z - landed.captain.z) : 0;
    check(inland > 6, `W walks the captain inland (${inland.toFixed(1)} m)`);
    const fortView = await lead.evaluate(() => window.__ghostlight.view());
    check(fortView.above >= 1 && fortView.sightline > 0, `ashore in battle, the camera stays above the island and in sight of him (${fortView.above.toFixed(1)} m up, view ${fortView.sightline.toFixed(1)} m clear)`);
    check(walked?.captain?.struckAt > 0, 'Space swings his cutlass');
    check(walked?.sailLevel === 0, 'with nobody at the helm, the ship furls her sails');
    check(await lead.locator('.bh-tip', { hasText: 'Nobody is at the helm' }).isVisible(), 'the HUD says the helm is unmanned');
    await lead.keyboard.down('KeyS');
    await sleep(3400);
    await lead.keyboard.up('KeyS');
    await lead.keyboard.press('KeyJ');
    await lead.waitForFunction(() => window.__ghostlight.battle()?.captain?.place === 'aboard', null, { timeout: 15000 }).catch(() => {});
    check((await lead.evaluate(() => window.__ghostlight.battle()?.captain?.place)) === 'aboard', 'back at the shore, J rows him back to the helm');
    const leadStats = await lead.evaluate(() => window.__ghostlight.stats());
    check(leadStats.drawCalls <= BUDGET.drawCalls, `Captain ashore: ${leadStats.drawCalls} draw calls (budget ${BUDGET.drawCalls})`);
    await lead.close();

    // At sea: J by Last Light lands him, he walks, and the HUD keeps to its side columns.
    const stroll = await openGame(browser, base, '?seed=smoke-test&skipIntro&fresh', errors);
    await stroll.waitForFunction(() => window.__ghostlight.captainModel(), null, { timeout: 20000 }).catch(() => {});
    await sleep(1500);
    check(await stroll.locator('.context-prompt .cp-action', { hasText: 'Go ashore' }).isVisible(), 'by Last Light, the prompt offers "J Go ashore"');
    await stroll.keyboard.press('KeyJ');
    await stroll.waitForFunction(() => window.__ghostlight.shore()?.place === 'ashore', null, { timeout: 15000 }).catch(() => {});
    const ashoreAt = await stroll.evaluate(() => window.__ghostlight.shore());
    check(ashoreAt?.place === 'ashore', 'J rows the captain ashore on Last Light');
    await stroll.keyboard.down('KeyW');
    await sleep(2000);
    await stroll.keyboard.up('KeyW');
    const strolled = await stroll.evaluate(() => window.__ghostlight.shore());
    check(ashoreAt && strolled && Math.hypot(strolled.x - ashoreAt.x, strolled.z - ashoreAt.z) > 5, 'W walks him across the island');
    check((await stroll.evaluate(() => window.__ghostlight.ship().sailLevel)) === 0, 'the ship waits with her sails furled');
    await stroll.screenshot({ path: join(SHOTS, '23-captain-at-sea.png') });
    // Nothing of the HUD sits in the middle of the screen: only the small strip at the bottom.
    const middle = await stroll.evaluate(() => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const pieces = [...document.querySelectorAll('.hud-col > * > *, .hud-bottom')].filter((e) => e instanceof HTMLElement && e.offsetParent !== null);
      return pieces
        .map((e) => ({ name: e.className, r: e.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && r.left < w * 0.66 && r.right > w * 0.34 && r.top < h * 0.7)
        .map(({ name }) => name);
    });
    check(middle.length === 0, `the HUD keeps to its side columns and a bottom strip${middle.length ? ` (in the middle: ${middle.join(', ')})` : ''}`);
    const strip = await stroll.evaluate(() => document.querySelector('.hud-bottom')?.getBoundingClientRect().height ?? 0);
    check(strip < 200, `the bottom strip is small (${Math.round(strip)} px tall)`);
    // The owner's report (Dec 2): inland on Last Light the camera went into the hill. Walk him up it and
    // turn the view round so the camera is uphill of him, where the old camera was underground.
    await stroll.keyboard.down('KeyW');
    await sleep(3000);
    await stroll.keyboard.up('KeyW');
    await stroll.mouse.move(640, 360);
    await stroll.mouse.down();
    await stroll.mouse.move(640 + Math.PI / 0.006, 360, { steps: 20 });
    await stroll.mouse.up();
    await sleep(1500);
    const hillView = await stroll.evaluate(() => window.__ghostlight.view());
    check(hillView.above >= 1 && hillView.sightline > 0, `inland on Last Light, the camera stays above the hill and in sight of him (${hillView.above.toFixed(1)} m up, view ${hillView.sightline.toFixed(1)} m clear)`);
    await stroll.close();

    // A siege under the Blood Moon: the ghosts close in on Last Light.
    const siege = await openGame(browser, base, '?seed=smoke-test&scenario=practice-siege', errors);
    await sleep(14000);
    const siegeBattle = await siege.evaluate(() => window.__ghostlight.battle());
    const siegeStats = await siege.evaluate(() => window.__ghostlight.stats());
    report.siege = { ...siegeStats, battle: siegeBattle };
    await siege.screenshot({ path: join(SHOTS, '06-siege.png') });
    check(siegeBattle && siegeBattle.mode === 'siege' && siegeBattle.tick > 300, 'the siege scenario runs');
    check(siegeStats.drawCalls <= BUDGET.drawCalls, `Siege: ${siegeStats.drawCalls} draw calls (budget ${BUDGET.drawCalls})`);
    await siege.close();

    // The kraken: tentacles rise one at a time, and X puts the Black Spot on one.
    const kraken = await openGame(browser, base, '?seed=smoke-test&scenario=practice-kraken', errors);
    await sleep(12000);
    await kraken.keyboard.down('KeyX');
    await sleep(400);
    await kraken.keyboard.up('KeyX');
    const krakenPowers = await kraken.evaluate(() => window.__ghostlight.powers());
    const krakenStats = await kraken.evaluate(() => window.__ghostlight.stats());
    report.kraken = { ...krakenStats, powers: krakenPowers };
    await kraken.screenshot({ path: join(SHOTS, '19-kraken.png') });
    check(krakenPowers && krakenPowers.tentacles === 4 && krakenPowers.tentaclesUp >= 2, `the kraken's tentacles rise in turn (${krakenPowers?.tentaclesUp} of ${krakenPowers?.tentacles} up)`);
    check(krakenPowers && krakenPowers.ability === 'blackSpot' && krakenPowers.marked > 0 && krakenPowers.cooldown > 0, 'X puts the Black Spot on a tentacle and the power recharges');
    check(krakenStats.drawCalls <= BUDGET.drawCalls && krakenStats.pointLights <= BUDGET.pointLights, `Kraken: ${krakenStats.drawCalls} draw calls, ${krakenStats.pointLights} point lights`);
    await kraken.close();

    // An ambush at sea: no keep, ghosts hunting the ship, and the Will-o'-Wisp drawing their fire.
    const ambush = await openGame(browser, base, '?seed=smoke-test&scenario=practice-ambush', errors);
    await ambush.keyboard.press('KeyW');
    await sleep(4000);
    await ambush.keyboard.down('KeyX');
    await sleep(400);
    await ambush.keyboard.up('KeyX');
    const ambushBattle = await ambush.evaluate(() => window.__ghostlight.battle());
    const ambushPowers = await ambush.evaluate(() => window.__ghostlight.powers());
    await ambush.screenshot({ path: join(SHOTS, '20-ambush.png') });
    check(ambushBattle && ambushBattle.mode === 'ambush' && ambushBattle.structuresStanding === 0 && ambushBattle.ghosts === 2, `the ambush is fought round a bare reef against ${ambushBattle?.ghosts} ghost ships`);
    check(ambushPowers && ambushPowers.wisp, "X lights the Will-o'-Wisp");
    await ambush.getByRole('button', { name: 'Retreat' }).click();
    await ambush.waitForFunction(() => window.__ghostlight.resultShowing(), null, { timeout: 10000 }).catch(() => {});
    check(await ambush.locator('.result-title').textContent().then((t) => t === 'You got away'), 'retreating from an ambush sails clear');
    await ambush.close();

    // The open sea: fog banks and drifters, the flare, the wardrobe and the day's bounties.
    const sea = await openGame(browser, base, '?skipIntro', errors);
    await sleep(1500);
    await sea.keyboard.press('KeyF');
    await sleep(1200);
    const seaState = await sea.evaluate(() => window.__ghostlight.sea());
    const seaStats = await sea.evaluate(() => window.__ghostlight.stats());
    check(seaState.banks === 6 && seaState.drifters === 3, `the sea holds ${seaState.banks} fog banks and ${seaState.drifters} drifters`);
    check(seaState.flare, 'F fires a flare at sea');
    const notices = await sea.evaluate(() => [...document.querySelectorAll('.notice-kraken:not([hidden]), .notice-fleet:not([hidden]), .choice-card:not([hidden])')].length);
    check(notices <= 1, `at most one sea event asks for attention at a time (${notices} showing)`);
    check(seaStats.drawCalls <= BUDGET.drawCalls && seaStats.pointLights <= BUDGET.pointLights, `Sea with a flare: ${seaStats.drawCalls} draw calls, ${seaStats.pointLights} point lights`);
    await sea.keyboard.press('Tab');
    await sleep(600);
    await sea.getByRole('tab', { name: 'Captain' }).click();
    // The panel redraws after each change is saved, so wait for it before the next click (and try a missed click once more).
    const wear = async (name, done) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        await sea.locator('.bp-swatch', { hasText: new RegExp(`^${name}$`) }).first().click();
        const ok = await sea.waitForFunction(done, null, { timeout: 5000 }).then(() => true, () => false);
        if (ok) return;
      }
    };
    await wear('Black sails', () => window.__ghostlight.costume()?.sail === 'black');
    await sleep(400);
    await wear('Skull', () => window.__ghostlight.costume()?.figurehead === 'skull');
    const worn = await sea.evaluate(() => window.__ghostlight.costume());
    check(worn && worn.sail === 'black' && worn.figurehead === 'skull', 'the wardrobe dresses the ship in black sails and a skull figurehead');
    check((await sea.locator('.bp-swatch-locked').count()) > 0, 'locked costumes say what unlocks them');
    await sea.screenshot({ path: join(SHOTS, '21-wardrobe.png') });
    await sea.keyboard.press('Tab');
    await sleep(500);
    await sea.keyboard.press('KeyL');
    await sleep(500);
    await sea.getByRole('tab', { name: 'Bounties' }).click();
    await sleep(800);
    check((await sea.locator('.side-panel .sp-row').count()) === 3, "the Captain's Log shows today's three bounties");
    await sea.close();

    // Every character in a row, for the art, in front of a fresh Last Light. (Behind a demo base this
    // art-only scene draws about 160 calls; the demo's own views are checked above.)
    const crew = await openGame(browser, base, '?scenario=lineup&fresh', errors);
    await sleep(3500);
    await crew.screenshot({ path: join(SHOTS, '18-crew-lineup.png') });
    const crewStats = await crew.evaluate(() => window.__ghostlight.stats());
    check(crewStats.drawCalls <= BUDGET.drawCalls, `the crew lineup draws within budget (${crewStats.drawCalls} draw calls)`);
    await crew.close();

    check(errors.length === 0, `no console errors${errors.length ? `: ${errors.slice(0, 5).join(' | ')}` : ''}`);
  } finally {
    await browser.close();
    await server.close();
  }

  console.log(JSON.stringify(report, null, 2));
  console.log(`Screenshots saved to ${SHOTS}`);
  if (failures.length) {
    console.error(`\n${failures.length} check(s) failed.`);
    process.exit(1);
  }
  console.log('\nSmoke test passed.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
