'use strict';

const crypto = require('node:crypto');
const { WebSocket, WebSocketServer } = require('ws');
const { createPublicClient, createUserClient, getSupabaseConfig } = require('./config.js');
const { mapAnalysis } = require('./serializers.js');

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

function attachWebSocket(server) {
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
    let channel = null;
    let realtimeClient = null;
    let authTimer = setTimeout(() => websocket.close(4408, 'Authentication timed out'), 5000);

    const send = (message) => {
      if (websocket.readyState === WebSocket.OPEN) websocket.send(JSON.stringify(message));
    };

    const cleanupChannel = () => {
      if (!channel || !realtimeClient) return;
      const activeChannel = channel;
      channel = null;
      realtimeClient.removeChannel(activeChannel).catch(() => {});
    };

    const authenticate = async (message) => {
      if (message?.type !== 'auth' || typeof message.accessToken !== 'string' || message.accessToken.length > 8192) {
        websocket.close(4401, 'Authentication required');
        return;
      }

      const config = getSupabaseConfig();
      if (!config) {
        websocket.close(1011, 'Account services are not configured');
        return;
      }

      const authClient = createPublicClient(config);
      const { data, error } = await authClient.auth.getUser(message.accessToken);
      if (error || !data?.user) {
        websocket.close(4401, 'Session expired');
        return;
      }

      authenticated = true;
      clearTimeout(authTimer);
      authTimer = null;
      realtimeClient = createUserClient(config, message.accessToken);
      await realtimeClient.realtime.setAuth(message.accessToken);
      channel = realtimeClient.channel(`alphacn-analysis-${data.user.id}-${crypto.randomUUID()}`)
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'analysis_jobs',
          filter: `user_id=eq.${data.user.id}`,
        }, (payload) => {
          const row = payload.new && Object.keys(payload.new).length ? payload.new : payload.old;
          if (!row || row.user_id !== data.user.id) return;
          send({ type: 'analysis.update', job: mapAnalysis(row) });
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') send({ type: 'ready' });
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            send({ type: 'connection.error', message: 'Live updates are temporarily unavailable.' });
          }
        });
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
      cleanupChannel();
    });
    websocket.on('error', cleanupChannel);
  });

  return wss;
}

module.exports = { attachWebSocket, sameOrigin };
