// The game server on Netlify: the shared handler with MongoDB as its store, served at /api/*.
// Set MONGODB_URI and JWT_SECRET (at least 32 characters) in the site's environment variables;
// MONGODB_DB is optional (default "ghostlight"). Without them, or when the database can't be
// reached, the health check fails and the game plays on the player's device instead.
import type { Config } from '@netlify/functions';
import { MongoStore } from '../../src/storage/mongoStore';
import { createServerlessApi } from '../../src/storage/serverless';

export default createServerlessApi({
  env: () => process.env,
  open: (uri, dbName) => new MongoStore(uri, dbName),
});

export const config: Config = { path: '/api/*' };
