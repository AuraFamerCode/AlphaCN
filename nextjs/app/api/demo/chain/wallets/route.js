import { fail, json, readBody } from '../../../../../lib/api.js';
import { chain, demoEnabled, demoUnavailable, localChain } from '../../../../../lib/demo.js';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  if (!demoEnabled()) return demoUnavailable();
  const body = await readBody(request);
  const demo = chain();
  const label = typeof body?.label === 'string' ? body.label.trim().slice(0, 40) : '';
  const requested = body?.fundMicros === undefined ? demo.defaultFaucetMicros : Number(body.fundMicros);
  if (!Number.isFinite(requested) || requested < 0 || requested > demo.maxFaucetMicros) {
    return fail(`fundMicros must be between 0 and ${demo.maxFaucetMicros}.`, 400);
  }
  const wallet = demo.createDemoWallet({ label: label || 'Demo wallet', fund: Math.trunc(requested) });
  const balanceMicros = demo.balanceOf(wallet.address);
  return json({
    wallet: { address: wallet.address, balanceMicros, balanceUsdc: localChain.formatUsdc(balanceMicros) },
    chain: demo.snapshot(),
  }, 201);
}
