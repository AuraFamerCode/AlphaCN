import { fail, getStore, json, withUser } from '../../../../lib/api.js';

export const POST = withUser(async (_request, _context, { user }) => {
  const store = await getStore();
  const upgraded = await store.upgradeToCreator(user.id);
  if (!upgraded) return fail('Account not found.', 404);
  return json({ user: upgraded });
});
