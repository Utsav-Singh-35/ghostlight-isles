/**
 * The game server for a serverless host (the Netlify Function): checks its settings and, for the
 * health check, that the database answers; then hands every request to the shared handler. Node
 * only, like the rest of src/storage. Without settings, or when the database can't be reached,
 * the health check fails, so the game plays on the device instead of failing on the first move.
 */
import { handle } from '../server/api';
import type { ServerContext, Store } from '../server/router';

/** A store that can say whether its database answers. */
export interface DatabaseStore extends Store {
  ping(): Promise<void>;
}

/** The health check gives the database this long: well inside the client's 6 s wait. */
export const HEALTH_PING_MS = 4500;

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const reply = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });

/** Resolves when `work` does, or rejects after `ms`. */
async function within(work: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([work, new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}

export interface ServerlessOptions {
  /** The environment: `MONGODB_URI`, `JWT_SECRET` and optionally `MONGODB_DB`. Read on every request. */
  readonly env: () => Readonly<Record<string, string | undefined>>;
  /** Opens the store for a connection string and database name. */
  readonly open: (uri: string, dbName: string) => DatabaseStore;
  readonly pingMs?: number;
}

/** One request handler for the whole API, reusing the store while the function stays warm. */
export function createServerlessApi(options: ServerlessOptions): (request: Request) => Promise<Response> {
  let store: DatabaseStore | null = null;
  return async (request) => {
    const env = options.env();
    const uri = env.MONGODB_URI;
    const jwtSecret = env.JWT_SECRET;
    if (!uri || !jwtSecret || jwtSecret.length < 32) {
      console.error('The game server needs MONGODB_URI and a JWT_SECRET of at least 32 characters.');
      return reply(503, { ok: false, error: 'The game server is not set up yet.' });
    }
    store ??= options.open(uri, env.MONGODB_DB || 'ghostlight');
    if (new URL(request.url).pathname.replace(/\/+$/, '') === '/api/health') {
      try {
        await within(store.ping(), options.pingMs ?? HEALTH_PING_MS);
      } catch (error) {
        // A wrong password, a blocked address or a paused cluster. Never log the URI itself.
        console.error('The game server could not reach its database:', error instanceof Error ? error.message : 'unknown error');
        store = null;
        return reply(503, { ok: false, error: 'The game server cannot reach its database.' });
      }
    }
    const ctx: ServerContext = {
      store,
      now: () => Date.now(),
      random: () => crypto.getRandomValues(new Uint32Array(1))[0]!,
      jwtSecret,
    };
    return handle(request, ctx);
  };
}
