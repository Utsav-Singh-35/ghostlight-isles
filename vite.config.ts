import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, runnerImport, type Plugin } from 'vite';

type Handler = (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
type DevApiModule = { createDevApi(options?: { mongoUri?: string; mongoDb?: string; jwtSecret?: string }): Handler };

const DEV_API = '/src/server/devMiddleware.ts';

/**
 * Loads the game server on the first /api request, through Vite's own module loader. The config
 * itself imports nothing from src/, so Vite can load it natively (no bundling, no extension
 * rules), and server code edits are picked up on the dev server.
 */
function lazyApi(load: () => Promise<Handler>): Handler {
  let api: Promise<Handler> | null = null;
  // Start loading as soon as the server is set up, so the first player rarely waits.
  setTimeout(() => {
    api ??= load();
    api.catch(() => (api = null));
  }, 0);
  return (req, res, next) => {
    if (!req.url || !req.url.startsWith('/api/')) {
      next();
      return;
    }
    // The client gives the health check 2.5 s before it plays offline: answer it at once, and let
    // the requests that follow wait for the server to finish loading.
    if (req.url === '/api/health') {
      res.statusCode = 200;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify({ ok: true, now: Date.now() }));
      return;
    }
    api ??= load();
    api.then((handler) => handler(req, res, next)).catch((error: unknown) => {
      api = null;
      console.error(error);
      res.statusCode = 500;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'The game server could not start. See the terminal.' }));
    });
  };
}

/**
 * Serves the game API at /api, like Netlify does online. `npm run dev` uses MongoDB when `.env`
 * sets MONGODB_URI; `npm run preview` (and so the smoke test) always uses memory, so tests never
 * write to the real database.
 */
function gameApi(env: Record<string, string>): Plugin {
  return {
    name: 'ghostlight-api',
    configureServer(server) {
      server.middlewares.use(
        lazyApi(async () => {
          const mod = (await server.ssrLoadModule(DEV_API)) as DevApiModule;
          return mod.createDevApi({ mongoUri: env.MONGODB_URI, mongoDb: env.MONGODB_DB, jwtSecret: env.JWT_SECRET });
        }),
      );
    },
    configurePreviewServer(server) {
      server.middlewares.use(
        lazyApi(async () => {
          const { module } = await runnerImport<DevApiModule>(DEV_API, { configFile: false, logLevel: 'error', root: process.cwd() });
          return module.createDevApi();
        }),
      );
    },
  };
}

export default defineConfig(({ mode }) => {
  // Every variable from .env, not only VITE_ ones. They stay on the server: nothing here reaches the browser.
  const env = loadEnv(mode, process.cwd(), '');
  return {
    // Relative asset paths, so the build works from any folder or host path.
    base: './',
    plugins: [gameApi(env)],
    build: {
      target: 'es2022',
      sourcemap: true,
      // three.js alone is about 700 KB minified, plus about 30 KB of post-processing; warn only above that.
      chunkSizeWarningLimit: 1000,
    },
    server: {
      port: 5173,
    },
  };
});
