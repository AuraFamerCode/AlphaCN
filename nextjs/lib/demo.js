import clientModule from '../server/x402-client.js';
import localChainModule from '../server/local-chain.js';
import x402Module from '../server/x402.js';
import { payments, session } from './api.js';

// The demo chain is the same CommonJS module the Express app uses, so both apps
// read and write one ledger under data/.
const { payForResource } = clientModule;
const localChain = localChainModule;

export const demoEnabled = () => payments.mode === 'simulated';

export function demoUnavailable() {
  return Response.json(
    { error: 'The local demo chain is off. Restart the server with X402_CHAIN=local.' },
    { status: 404, headers: { 'Cache-Control': 'no-store' } },
  );
}

export function chain() {
  return localChain.getLocalChain();
}

// A self-request must reach the same listener the caller used. `request.url`
// can say localhost, which Node resolves to ::1 first; the server listens on
// 0.0.0.0, so use the Host header the client actually sent.
export function originOf(request) {
  const headers = request.headers;
  const host = headers.get('host') || new URL(request.url).host;
  const proto = headers.get('x-forwarded-proto') || 'http';
  return `${proto}://${host.replace(/^localhost(?=[:/]|$)/, '127.0.0.1')}`;
}

export { localChain, payForResource, session };
