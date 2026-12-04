'use strict';

const { WebSocket, WebSocketServer } = require('ws');
const { ROLES } = require('./authorization.js');
const { store: defaultStore } = require('./store.js');

function sameOrigin(origin, request) {
  if (!origin) return true;

  try {
    const parsed = new URL(origin);
    const forwardedHost = String(request.headers['x-forwarded-host'] || request.headers.host || '').split(',')[0].trim();
    const forwardedProto = String(request.headers['x-forwarded-proto'] || (request.socket.encrypted ? 'https' : 'http')).split(',')[0].trim();
    return parsed.origin === `${forwardedProto}://${forwardedHost}`;
  } catch {
    return false;
  }
}

function attachWebSocket(server, { store = defaultStore } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  server.on('upgrade', (request, socket, head) => {
    let pathname;
    try {
      pathname = new URL(request.url, 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }

    if (pathname !== '/ws') return;
    if (!sameOrigin(request.headers.origin, request)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (websocket) => wss.emit('connection', websocket, request));
  });

  wss.on('connection', (websocket) => {
    let authenticated = false;
    let eventHandler = null;
    let authTimer = setTimeout(() => websocket.close(4408, 'Authentication timed out'), 5000);

    const send = (message) => {
      if (websocket.readyState === WebSocket.OPEN) websocket.send(JSON.stringify(message));
    };

    const cleanup = () => {
      if (eventHandler) {
        store.events.removeListener('analysis.update', eventHandler);
        eventHandler = null;
      }
    };

    const authenticate = async (message) => {
      if (message?.type !== 'auth' || typeof message.accessToken !== 'string' || message.accessToken.length > 8192) {
        websocket.close(4401, 'Authentication required');
        return;
      }

      const user = await store.getUserForToken(message.accessToken);
      if (!user) {
        websocket.close(4401, 'Session expired');
        return;
      }

      authenticated = true;
      clearTimeout(authTimer);
      authTimer = null;
      eventHandler = ({ userId, job }) => {
        if (user.role === ROLES.ADMIN) send({ type: 'admin.analysis.update' });
        if (userId === user.id) send({ type: 'analysis.update', job });
      };
      store.events.on('analysis.update', eventHandler);
      send({ type: 'ready' });
    };

    const handleMessage = async (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        websocket.close(4400, 'Invalid message');
        return;
      }

      if (!authenticated) {
        await authenticate(message);
        return;
      }

      if (message?.type === 'ping') send({ type: 'pong' });
      else websocket.close(4400, 'Unsupported message');
    };

    websocket.on('message', (raw) => {
      handleMessage(raw).catch((error) => {
        console.error('[alphacn] WebSocket request failed:', error?.name || 'unknown error');
        websocket.close(1011, 'Live updates are temporarily unavailable');
      });
    });

    websocket.on('close', () => {
      if (authTimer) clearTimeout(authTimer);
      cleanup();
    });
    websocket.on('error', cleanup);
  });

  return wss;
}

module.exports = { attachWebSocket, sameOrigin };
