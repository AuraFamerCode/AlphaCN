import { getStore, json, withRole } from '../../../../lib/api.js';

export const dynamic = 'force-dynamic';

export const GET = withRole(['admin'], async () => {
  const store = await getStore();
  return json({ users: await store.listUsers() });
});
