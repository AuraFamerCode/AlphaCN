import { json } from '../../../../../lib/api.js';
import { chain, demoEnabled, demoUnavailable } from '../../../../../lib/demo.js';

export const dynamic = 'force-dynamic';

export async function POST() {
  if (!demoEnabled()) return demoUnavailable();
  const demo = chain();
  return json({ reset: true, ...demo.reset() });
}
