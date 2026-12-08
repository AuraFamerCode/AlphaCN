import { bearer, fail, json, readBody } from '../../../../lib/api.js';
import { chain, demoEnabled, demoUnavailable, localChain, originOf, payForResource } from '../../../../lib/demo.js';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  if (!demoEnabled()) return demoUnavailable();
  const body = await readBody(request);
  const demo = chain();
  const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
  const address = typeof body?.address === 'string' ? body.address.trim() : '';
  if (!slug) return fail('Choose a listing to pay for.', 400);
  if (!localChain.isAddress(address)) return fail('Choose a demo wallet first.', 400);
  if (!demo.hasWallet(address)) return fail('That address has no signing key on the demo chain. Create a demo wallet instead.', 400);

  const result = await payForResource({
    url: `${originOf(request)}/api/marketplace/${encodeURIComponent(slug)}/content`,
    token: bearer(request),
    address,
    sign: (value) => demo.sign({ address, authorization: value }),
  });

  if (!result.paid) {
    return json({
      error: result.error || 'The payment did not go through.',
      settlement: result.settlement || null,
      requirement: result.requirement || null,
      chain: demo.snapshot(),
    }, result.status === 200 ? 402 : result.status);
  }

  return json({
    paid: true,
    markdown: result.markdown,
    settlement: result.settlement,
    mode: result.mode,
    requirement: result.requirement,
    authorization: result.authorization,
    paymentHeader: result.paymentHeader,
    chain: demo.snapshot(),
  });
}
