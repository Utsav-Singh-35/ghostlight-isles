// ghostlight-db: a custom MCP server that answers questions about the live game's players from
// MongoDB, read-only. It reads MONGODB_URI and MONGODB_DB from .env itself (as demo-account.mjs
// does), so the connection string never goes into .kiro/settings/mcp.json or the chat, and it
// never prints it. Only counts and public leaderboard names come back: no tokens, no hashes.
//   game_stats       how many captains, how many signed up, how many played lately, and their totals
//   leaderboard_top  the top captains by infamy, as the in-game leaderboard shows them
import { MongoClient } from 'mongodb';
import { loadEnv } from 'vite';
import { ROOT, ToolError, serve, text } from './protocol.mjs';

const HOUR = 3_600_000;
let client;

async function database() {
  const env = { ...loadEnv('development', ROOT, ''), ...process.env };
  if (!env.MONGODB_URI) throw new ToolError('MONGODB_URI is not set in .env, so there is no database to read.');
  if (!client) {
    client = new MongoClient(env.MONGODB_URI, { maxPoolSize: 2, serverSelectionTimeoutMS: 8000, readPreference: 'secondaryPreferred' });
    try {
      await client.connect();
    } catch (e) {
      client = undefined;
      // The driver's message can quote the host; keep only its kind.
      throw new ToolError(`Could not reach MongoDB (${e?.name ?? 'error'}). Check Network Access in Atlas and the password in .env.`);
    }
  }
  return client.db(env.MONGODB_DB || 'ghostlight');
}

const STAT_KEYS = ['raidsWon', 'captures', 'ghostRaidsRepelled', 'ghostShipsSunk', 'timesSunk', 'driftersBoarded', 'treasuresDug', 'ambushesWon', 'krakenSlain', 'visitsAnswered', 'bountiesClaimed'];

async function gameStats() {
  const db = await database();
  const now = Date.now();
  const players = await db
    .collection('players')
    .find({}, { projection: { 'data.username': 1, 'data.demo': 1, 'data.createdAt': 1, 'data.homeLevel': 1, 'data.captured': 1, 'data.stats': 1, updatedAt: 1 } })
    .toArray();
  const seen = (p, hours) => p.updatedAt instanceof Date && now - p.updatedAt.getTime() <= hours * HOUR;
  const totals = Object.fromEntries(STAT_KEYS.map((k) => [k, 0]));
  let played = 0;
  for (const p of players) {
    const stats = p.data?.stats ?? {};
    let any = false;
    for (const k of STAT_KEYS) {
      const v = Number(stats[k]) || 0;
      totals[k] += v;
      if (v > 0 && k !== 'timesSunk') any = true;
    }
    if (any) played++;
  }
  const signedUp = players.filter((p) => p.data?.username).length;
  return text({
    captains: players.length,
    signedUp,
    guests: players.length - signedUp,
    demoGuests: players.filter((p) => p.data?.demo).length,
    playedABattle: played,
    savedInLast24Hours: players.filter((p) => seen(p, 24)).length,
    savedInLast7Days: players.filter((p) => seen(p, 24 * 7)).length,
    firstCaptainCreated: players.reduce((min, p) => Math.min(min, Number(p.data?.createdAt) || Infinity), Infinity),
    totals,
    note: 'Counts every captain saved in MongoDB, including the developer\'s own test captains. The ten rival captains are bots and are not counted.',
  });
}

async function leaderboardTop({ limit = 10 }) {
  const n = Number(limit);
  if (!Number.isInteger(n) || n < 1 || n > 25) throw new ToolError('limit must be a whole number from 1 to 25.');
  const db = await database();
  const rows = await db
    .collection('leaderboard')
    .find({ 'data.demo': { $ne: true } }, { projection: { 'data.name': 1, 'data.infamy': 1, 'data.homeLevel': 1, 'data.username': 1 } })
    .sort({ 'data.infamy': -1 })
    .limit(n)
    .toArray();
  return text(rows.map((r, i) => ({ rank: i + 1, name: r.data?.name, infamy: r.data?.infamy ?? 0, homeLevel: r.data?.homeLevel, signedUp: !!r.data?.username })));
}

serve({
  name: 'ghostlight-db',
  version: '1.0.0',
  instructions: 'Read-only facts about the live Ghostlight Isles players, from MongoDB. Never returns secrets or personal data beyond public captain names.',
  tools: [
    {
      name: 'game_stats',
      description: 'Counts the captains saved in the live MongoDB database: signed up, guests, demo guests, who played a battle, who played lately, and their summed battle stats. Read-only.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      run: gameStats,
    },
    {
      name: 'leaderboard_top',
      description: 'The top captains by infamy, as the in-game leaderboard shows them (demo guests left out). Read-only.',
      inputSchema: {
        type: 'object',
        properties: { limit: { type: 'integer', minimum: 1, maximum: 25, description: 'How many captains, 1 to 25. Default 10.' } },
        additionalProperties: false,
      },
      run: leaderboardTop,
    },
  ],
});

process.on('exit', () => client?.close().catch(() => {}));
