import { fail, json, readBody } from '../../../../../lib/api.js';
import { chain, demoEnabled, demoUnavailable, localChain } from '../../../../../lib/demo.js';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  if (!demoEnabled()) return demoUnavailable();
  const body = await readBody(request);
  const demo = chain();
  const address = typeof body?.address === 'string' ? body.address.trim() : '';
  const micros = body?.micros === undefined ? demo.defaultFaucetMicros : Number(body.micros);
  const result = demo.fund(address, micros);
  if (result.error === 'invalid_address') return fail('Enter a 0x-prefixed 20-byte address.', 400);
  if (result.error === 'invalid_amount') return fail('micros must be a positive integer.', 400);
  if (result.error === 'amount_too_large') return fail(`The faucet sends at most ${localChain.formatUsdc(result.maxMicros)} USDC at a time.`, 400);
  return json({
    address: result.address,
    balanceMicros: result.balanceMicros,
    balanceUsdc: localChain.formatUsdc(result.balanceMicros),
    chain: demo.snapshot(),
  });
}
