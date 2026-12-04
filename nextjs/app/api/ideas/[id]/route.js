import validation from '../../../../server/validation.js';
import { fail, getStore, noContent, withUser } from '../../../../lib/api.js';

export const DELETE = withUser(async (_request, context, { user }) => {
  const { id } = await context.params;
  if (!validation.validRecordId(id)) return fail('Invalid idea ID.', 400);
  const store = await getStore();
  await store.deleteIdea(user.id, id);
  return noContent();
});
