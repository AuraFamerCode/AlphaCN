import { getStore, json, withUser } from '../../../lib/api.js';

export const dynamic = 'force-dynamic';

export const GET = withUser(async (_request, _context, { user }) => {
  const store = await getStore();
  return json({ purchases: await store.listPurchases(user.id) });
});
