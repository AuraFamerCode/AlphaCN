import { getStore, json, paymentsStatus } from '../../../lib/api.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const store = await getStore();
  const query = new URL(request.url).searchParams.get('q') || '';
  const listings = await store.listPublicListings({ query });
  return json({ listings, payments: paymentsStatus() });
}
