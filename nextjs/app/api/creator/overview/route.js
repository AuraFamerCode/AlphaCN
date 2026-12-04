import { getStore, json, withRole } from '../../../../lib/api.js';

export const dynamic = 'force-dynamic';

export const GET = withRole(['creator', 'admin'], async (_request, _context, { user }) => {
  const store = await getStore();
  return json(await store.getCreatorOverview(user.id));
});
