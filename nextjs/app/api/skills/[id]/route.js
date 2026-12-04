import { fail, getStore, noContent, withUser } from '../../../../lib/api.js';

const SKILL_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;

export const DELETE = withUser(async (_request, context, { user }) => {
  const { id } = await context.params;
  if (!SKILL_ID.test(id)) return fail('Invalid skill ID.', 400);
  const store = await getStore();
  await store.deleteSkill(user.id, id);
  return noContent();
});
