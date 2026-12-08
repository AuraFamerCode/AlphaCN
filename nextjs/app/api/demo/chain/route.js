import { json, paymentsStatus } from '../../../../lib/api.js';
import { chain, demoEnabled, demoUnavailable, localChain } from '../../../../lib/demo.js';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!demoEnabled()) return demoUnavailable();
  const demo = chain();
  return json({
    enabled: true,
    payments: paymentsStatus(),
    faucet: {
      defaultMicros: demo.defaultFaucetMicros,
      maxMicros: demo.maxFaucetMicros,
      defaultUsdc: localChain.formatUsdc(demo.defaultFaucetMicros),
    },
    ...demo.snapshot(),
  });
}
