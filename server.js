'use strict';

const http = require('node:http');
const path = require('node:path');
const { createApp } = require('./server/app.js');
const { loadLocalEnvironment } = require('./server/config.js');
const { migrateDatabase } = require('./server/database.js');
const { attachWebSocket } = require('./server/realtime.js');
const { store: defaultStore } = require('./server/store.js');
const validation = require('./server/validation.js');

const PROJECT_ROOT = __dirname;

async function start({ store = defaultStore } = {}) {
  loadLocalEnvironment();
  migrateDatabase(store.getDatabaseUrl());
  await store.initialize();
  const production = process.env.NODE_ENV === 'production' || process.argv.includes('--production');
  const app = createApp({ production, store });
  const server = http.createServer(app);
  let vite;

  if (!production) {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({
      configFile: path.join(PROJECT_ROOT, 'vite.config.mjs'),
      appType: 'spa',
      server: { middlewareMode: true, hmr: { server } },
    });
    app.use(vite.middlewares);
  }

  const websocketServer = attachWebSocket(server, { store });
  const portArg = process.argv.indexOf('--port');
  const port = Number(process.env.PORT || (portArg >= 0 ? process.argv[portArg + 1] : '') || 5178);
  const host = process.env.HOST || '0.0.0.0';
  server.listen(port, host, () => {
    console.log(`AlphaCN ${production ? 'server' : 'development server'} listening on ${host}:${port}`);
  });

  const shutdown = () => {
    websocketServer.close();
    server.close(async () => {
      if (vite) await vite.close();
      await store.close();
      process.exit(0);
    });
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  return server;
}

if (require.main === module) {
  start().catch((error) => {
    console.error('[alphacn] Server startup failed:', error?.message || 'unknown error');
    process.exitCode = 1;
  });
}

module.exports = { createApp, start, ...validation };
