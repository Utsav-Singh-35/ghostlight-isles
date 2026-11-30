import { describe, expect, it, vi } from 'vitest';
import { MemoryStore } from '../server/memoryStore';
import { createServerlessApi, type DatabaseStore } from './serverless';

const SECRET = 'a-test-signing-key-that-is-long-enough-0123456789';
const request = (path: string, init?: RequestInit) => new Request(`http://site${path}`, init);

/** A memory store whose database answers, fails or never answers. */
function fakeStore(ping: () => Promise<void>): DatabaseStore {
  const store = new MemoryStore() as unknown as DatabaseStore;
  store.ping = ping;
  return store;
}

describe('accounts spec: the serverless entry', () => {
  it('fails the health check until MONGODB_URI and a long JWT_SECRET are set', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const env of [{}, { MONGODB_URI: 'mongodb://db' }, { MONGODB_URI: 'mongodb://db', JWT_SECRET: 'short' }]) {
      const api = createServerlessApi({ env: () => env, open: () => fakeStore(async () => {}) });
      const response = await api(request('/api/health'));
      expect(response.status).toBe(503);
      expect((await response.json()).ok).toBe(false);
    }
    quiet.mockRestore();
  });

  it('passes the health check only when the database answers, and serves the game', async () => {
    const opened: string[] = [];
    const api = createServerlessApi({
      env: () => ({ MONGODB_URI: 'mongodb://db', JWT_SECRET: SECRET }),
      open: (uri, db) => {
        opened.push(`${uri}/${db}`);
        return fakeStore(async () => {});
      },
    });
    const health = await api(request('/api/health'));
    expect(health.status).toBe(200);
    expect((await health.json()).ok).toBe(true);
    const guest = await api(request('/api/guest', { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } }));
    expect(guest.status).toBe(200);
    expect(typeof (await guest.json()).token).toBe('string');
    // A warm function keeps its store, in the default database.
    expect(opened).toEqual(['mongodb://db/ghostlight']);
  });

  it('fails the health check fast when the database is down or silent, then tries again afresh', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    let opens = 0;
    const pings = [() => Promise.reject(new Error('bad auth')), () => new Promise<void>(() => {}), () => Promise.resolve()];
    const api = createServerlessApi({
      env: () => ({ MONGODB_URI: 'mongodb://db', JWT_SECRET: SECRET, MONGODB_DB: 'test' }),
      open: () => fakeStore(pings[opens++]!),
      pingMs: 50,
    });
    const down = await api(request('/api/health'));
    expect(down.status).toBe(503);
    expect((await down.json()).error).toBe('The game server cannot reach its database.');
    const started = Date.now();
    expect((await api(request('/api/health'))).status).toBe(503);
    expect(Date.now() - started).toBeLessThan(1000);
    expect((await api(request('/api/health'))).status).toBe(200);
    expect(opens).toBe(3);
    // The connection string is never logged.
    for (const call of quiet.mock.calls) expect(String(call.join(' '))).not.toContain('mongodb://');
    quiet.mockRestore();
  });
});
