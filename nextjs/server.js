'use strict';

const { createServer } = require('node:http');
const next = require('next');
const { loadLocalEnvironment } = require('./server/config.js');
const { migrateDatabase } = require('./server/database.js');
const { attachWebSocket } = require('./server/realtime.js');
const { store } = require('./server/store.js');

async function start() {
  loadLocalEnvironment();
  migrateDatabase(store.getDatabaseUrl());
  await store.initialize();

  const dev = process.env.NODE_ENV !== 'production' && !process.argv.includes('--production');
  // Keep development output apart from a production build in .next.
  if (dev && !process.env.NEXT_DIST_DIR) process.env.NEXT_DIST_DIR = '.next-dev';
  const app = next({ dev, dir: __dirname });
  await app.prepare();
  const handle = app.getRequestHandler();

  const server = createServer((request, response) => {
    handle(request, response).catch((error) => {
      console.error('[alphacn] Request failed:', error?.name || 'unknown error');
      if (!response.headersSent) response.statusCode = 500;
      response.end('The server could not complete this request.');
    });
  });

  const websocketServer = attachWebSocket(server, { store });
  const portArg = process.argv.indexOf('--port');
  const port = Number(process.env.PORT || (portArg >= 0 ? process.argv[portArg + 1] : '') || 3000);
  const host = process.env.HOST || '0.0.0.0';
  server.listen(port, host, () => {
    console.log(`AlphaCN Next.js ${dev ? 'development' : 'production'} server listening on ${host}:${port}`);
  });

  const shutdown = () => {
    websocketServer.close();
    server.close(async () => {
      await store.close();
      await app.close();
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

module.exports = { start };
