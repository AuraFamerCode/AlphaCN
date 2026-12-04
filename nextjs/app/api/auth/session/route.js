import { getStore, json, withUser } from '../../../../lib/api.js';

export const dynamic = 'force-dynamic';

export const GET = withUser(async (request) => {
  const store = await getStore();
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const user = await store.getUserForToken(token);
  return json({ user });
});
