// Sets up a registered captain for the demo video: the guest demo's base (Last Light at level 3
// with every plot and its towers and mines), its fleet and weapons, its crew and storage, under the
// captain's own name and login. Their id, username, password, reports, infamy and captured islands stay.
//
// Usage: node scripts/demo-account.mjs <username>           shows what would change, writes nothing
//        node scripts/demo-account.mjs <username> --write   saves a backup in .tmpview/backups, then writes
//
// It reads MONGODB_URI and MONGODB_DB from .env (the same database `npm run dev` uses) and never prints them.
// It loads the game's own TypeScript (the store, the profile rules, the demo) through Vite, so the
// account is written exactly as the server writes it.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer, loadEnv } from 'vite';

const [username, flag] = process.argv.slice(2);
if (!username || (flag !== undefined && flag !== '--write')) {
  console.error('Usage: node scripts/demo-account.mjs <username> [--write]');
  process.exit(1);
}
const env = loadEnv('development', process.cwd(), '');
if (!env.MONGODB_URI) {
  console.error('MONGODB_URI is not set in .env.');
  process.exit(1);
}

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] } });
let failed = false;
try {
  const { MongoStore, closeMongoClients } = await vite.ssrLoadModule('/src/storage/mongoStore.ts');
  const { findByUsername, saveProfile, baseRating } = await vite.ssrLoadModule('/src/server/players.ts');
  const { demoProfile } = await vite.ssrLoadModule('/src/sim/demo.ts');
  const store = new MongoStore(env.MONGODB_URI, env.MONGODB_DB || 'ghostlight');
  try {
    const before = await findByUsername(store, username);
    if (!before) throw new Error(`No registered captain has the username "${username}".`);
    const now = Date.now();
    const demo = demoProfile(before.id, before.name, now);
    const after = {
      ...before,
      resources: demo.resources,
      homeLevel: demo.homeLevel,
      land: demo.land,
      defenses: demo.defenses,
      weapons: demo.weapons,
      fleet: demo.fleet,
      troops: demo.troops,
      trialBattles: 0,
      sunk: false,
      battle: null,
    };
    // A registered captain is never a demo guest: the demo mark would keep them apart from other captains.
    delete after.demo;
    const sum = (o) => Object.values(o ?? {}).reduce((a, b) => a + (b ?? 0), 0);
    const describe = (p) =>
      `level ${p.homeLevel}, ${(p.land ?? []).length} plots, ${p.defenses.filter((d) => d.type !== 'mine').length} towers, ${p.defenses.filter((d) => d.type === 'mine').length} mines, ` +
      `fleet ${(p.fleet?.ships ?? ['sloop']).join('/')}, ${sum(p.troops?.ship)} troops aboard and ${sum(p.troops?.island)} ashore, ${p.resources.gold} gold, ${p.resources.ectoplasm} ectoplasm, rating ${baseRating(p)}`;
    console.log(`Captain ${before.name} (${before.username}), id ${before.id}`);
    console.log(`  now:   ${describe(before)}`);
    console.log(`  after: ${describe(after)}`);
    console.log(`  kept: name, login, ${before.reports.length} reports, ${before.infamy} infamy, ${before.captured.length} captured islands`);
    if (flag === '--write') {
      const dir = join('.tmpview', 'backups');
      mkdirSync(dir, { recursive: true });
      const backup = join(dir, `${before.username}-${now}.json`);
      writeFileSync(backup, JSON.stringify(before, null, 2));
      await saveProfile({ store, now: () => now }, after);
      const check = await findByUsername(store, username);
      if (!check || check.homeLevel !== after.homeLevel || check.defenses.length !== after.defenses.length) throw new Error('The account did not read back as written.');
      console.log(`Saved. A backup of the old account is in ${backup} (it holds the password hash, so keep it private).`);
    } else {
      console.log('Nothing written. Add --write to save it.');
    }
  } finally {
    await closeMongoClients();
  }
} catch (error) {
  failed = true;
  console.error(String(error instanceof Error ? error.message : error));
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
