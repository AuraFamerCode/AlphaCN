const SESSION_STORAGE_KEY = 'alphacnSessionToken';

function readSessionToken() {
  try {
    return window.localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeSessionToken(token) {
  try {
    if (token) window.localStorage.setItem(SESSION_STORAGE_KEY, token);
    else window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Keep the current session usable if browser storage is unavailable.
  }
}

export async function loadSession() {
  const token = readSessionToken();
  if (!token) return null;
  try {
    const result = await apiRequest('/api/auth/session', { token });
    return { access_token: token, user: result.user };
  } catch (error) {
    if (error.status === 401) {
      writeSessionToken(null);
      return null;
    }
    throw error;
  }
}

export async function signUp(email, password) {
  const result = await apiRequest('/api/auth/signup', { method: 'POST', body: { email, password } });
  writeSessionToken(result.session.access_token);
  return result.session;
}

export async function signIn(email, password) {
  const result = await apiRequest('/api/auth/signin', { method: 'POST', body: { email, password } });
  writeSessionToken(result.session.access_token);
  return result.session;
}

export async function signOut(token) {
  try {
    await apiRequest('/api/auth/signout', { token, method: 'POST' });
  } catch (error) {
    if (error.status !== 401) throw error;
  }
  writeSessionToken(null);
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
