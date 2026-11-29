import { createClient } from '@supabase/supabase-js';

let clientPromise;

export async function loadAuthClient() {
  if (!clientPromise) {
    clientPromise = fetch('/api/config', { cache: 'no-store' })
      .then(async (response) => {
        const config = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(config.error || 'Could not load account configuration.');
        if (!config.configured) return { client: null, configured: false };
        if (typeof config.supabaseUrl !== 'string' || typeof config.supabaseAnonKey !== 'string') {
          throw new Error('Account configuration is incomplete.');
        }
        return {
          configured: true,
          client: createClient(config.supabaseUrl, config.supabaseAnonKey, {
            auth: {
              autoRefreshToken: true,
              detectSessionInUrl: true,
              flowType: 'pkce',
              persistSession: true,
            },
          }),
        };
      })
      .catch((error) => {
        clientPromise = null;
        throw error;
      });
  }
  return clientPromise;
}

export async function apiRequest(path, { token, method = 'GET', body, signal } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: 'no-store',
  });
  if (response.status === 204) return null;
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return result;
}

export function connectAnalysisSocket(accessToken, onEvent, onStatus = () => {}) {
  let socket;
  let retryTimer;
  let retryDelay = 1000;
  let active = true;

  const connect = () => {
    if (!active) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
    onStatus('connecting');
    socket.addEventListener('open', () => {
      retryDelay = 1000;
      socket.send(JSON.stringify({ type: 'auth', accessToken }));
    });
    socket.addEventListener('message', (event) => {
      try {
        const message = JSON.parse(event.data);
        if (message.type === 'ready') onStatus('connected');
        else if (message.type === 'connection.error') onStatus('degraded');
        onEvent(message);
      } catch {
        // Ignore malformed events; the REST API remains the source of truth.
      }
    });
    socket.addEventListener('error', () => onStatus('degraded'));
    socket.addEventListener('close', () => {
      onStatus('disconnected');
      if (!active) return;
      retryTimer = window.setTimeout(connect, retryDelay);
      retryDelay = Math.min(retryDelay * 2, 30_000);
    });
  };

  connect();
  return () => {
    active = false;
    window.clearTimeout(retryTimer);
    socket?.close(1000, 'Session changed');
  };
}
