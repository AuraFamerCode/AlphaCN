import { fail, json, readBody } from '../../../../../lib/api.js';
import { chain, demoEnabled, demoUnavailable, localChain } from '../../../../../lib/demo.js';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  if (!demoEnabled()) return demoUnavailable();
  const body = await readBody(request);
  const demo = chain();
  const address = typeof body?.address === 'string' ? body.address.trim() : '';
  const authorization = body?.authorization;
  if (!localChain.isAddress(address)) return fail('Send a 0x-prefixed 20-byte address.', 400);
  if (!demo.hasWallet(address)) return fail('That address has no signing key on the demo chain.', 404);
  if (!authorization || typeof authorization !== 'object') return fail('Send an authorization object.', 400);
  if (String(authorization.from || '').toLowerCase() !== address.toLowerCase()) {
    return fail('authorization.from must match the signing address.', 400);
  }
  const signed = demo.sign({ address, authorization });
  if (signed.error) return fail('That address has no signing key on the demo chain.', 404);
  return json({ signature: signed.signature, address, network: demo.network });
}
