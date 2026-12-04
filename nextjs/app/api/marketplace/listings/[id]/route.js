import validation from '../../../../../server/validation.js';
import { fail, getStore, noContent, readBody, withRole } from '../../../../../lib/api.js';
import { payments } from '../../../../../lib/payments.js';

export const PATCH = withRole(['creator', 'admin'], async (request, context, { user }) => {
  const { id } = await context.params;
  if (!validation.validRecordId(id)) return fail('Invalid listing ID.', 400);

  const result = validation.validateListingUpdate(await readBody(request));
  if (result.error) return fail(result.error, 400);

  const store = await getStore();
  const updated = await store.updateListing(user, id, result.value, { platformPayTo: payments.payTo });
  if (updated.error === 'missing') return fail('Listing not found.', 404);
  if (updated.error === 'forbidden') return fail('This listing belongs to another creator.', 403);
  if (updated.error === 'payee_missing') return fail('Add a creator payout address, or configure X402_PAY_TO on the server, before pricing this skill.', 400);
  return json({ listing: updated.listing });
});

export const DELETE = withRole(['creator', 'admin'], async (_request, context, { user }) => {
  const { id } = await context.params;
  if (!validation.validRecordId(id)) return fail('Invalid listing ID.', 400);

  const store = await getStore();
  const archived = await store.archiveListing(user, id);
  if (archived.error === 'missing') return fail('Listing not found.', 404);
  if (archived.error === 'forbidden') return fail('This listing belongs to another creator.', 403);
  return noContent();
});
