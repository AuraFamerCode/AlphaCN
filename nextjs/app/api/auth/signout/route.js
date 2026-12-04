import { getStore, noContent, withUser } from '../../../../lib/api.js';

export const POST = withUser(async (_request, _context, { token }) => {
  const store = await getStore();
  await store.revokeSession(token);
  return noContent();
});
