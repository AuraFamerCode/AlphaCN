import validation from '../../../../../../server/validation.js';
import { fail, getStore, json, readBody, withRole } from '../../../../../../lib/api.js';

export const PATCH = withRole(['admin'], async (request, context, { user: actor }) => {
  const { id } = await context.params;
  if (!validation.validRecordId(id)) return fail('Invalid account ID.', 400);

  const result = validation.validateRoleInput(await readBody(request));
  if (result.error) return fail(result.error, 400);

  const store = await getStore();
  const changed = await store.setUserRole(actor.id, id, result.value.role);
  if (changed.error === 'self') return fail('Choose another account; you cannot change your own role.', 409);
  if (changed.error === 'missing') return fail('Account not found.', 404);
  return json({ user: changed.user });
});
