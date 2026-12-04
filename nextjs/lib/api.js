import storeModule from '../server/store.js';
import x402Module from '../server/x402.js';

// The server modules are CommonJS; the default import carries module.exports.
const { store } = storeModule;

export const payments = x402Module.getPaymentConfig();

let initialization;
export function getStore() {
  if (!initialization) initialization = store.initialize();
  return initialization.then(() => store);
}

export const ROLE_VALUES = ['admin', 'creator', 'buyer'];

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

export function fail(message, status = 400) {
  return json({ error: message }, status);
}

export function noContent() {
  return new Response(null, { status: 204 });
}

export async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || '';
  return forwarded.split(',')[0].trim() || 'unknown';
}

export function createLimiter({ windowMs, max }) {
  const windows = new Map();
  return function allow(key) {
    const now = Date.now();
    const entry = windows.get(key);
    if (!entry || now - entry.startedAt >= windowMs) {
      windows.set(key, { startedAt: now, count: 1 });
      return { ok: true };
    }
    entry.count += 1;
    if (entry.count > max) {
      return { ok: false, retryAfter: Math.max(1, Math.ceil((windowMs - (now - entry.startedAt)) / 1000)) };
    }
    return { ok: true };
  };
}

export const authLimiter = createLimiter({ windowMs: 15 * 60 * 1000, max: 10 });
export const paymentLimiter = createLimiter({ windowMs: 60 * 1000, max: 30 });

export function bearer(request) {
  const header = request.headers.get('authorization') || '';
  return header.match(/^Bearer\s+(.+)$/i)?.[1] || '';
}

export async function session(request) {
  const token = bearer(request);
  if (!token) return { user: null, token: null };
  const accountStore = await getStore();
  return { user: await accountStore.getUserForToken(token), token };
}

export function withUser(handler) {
  return async (request, context) => {
    const auth = await session(request);
    if (!auth.user) return fail('Sign in to continue.', 401);
    return handler(request, context, auth);
  };
}

export function withRole(roles, handler) {
  return withUser(async (request, context, auth) => {
    if (!roles.includes(auth.user.role)) {
      return fail('You do not have permission to access this resource.', 403);
    }
    return handler(request, context, auth);
  });
}

export const paymentsStatus = () => x402Module.paymentStatus(payments);

export const isPaymentConfigured = () => {
  const status = x402Module.paymentStatus(payments);
  return Boolean(status.enabled);
};
