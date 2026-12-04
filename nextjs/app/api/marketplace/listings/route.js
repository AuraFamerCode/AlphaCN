import validation from '../../../../server/validation.js';
import { fail, getStore, json, readBody, withRole } from '../../../../lib/api.js';
import { payments } from '../../../../lib/payments.js';

export const POST = withRole(['creator', 'admin'], async (request, _context, { user }) => {
  const result = validation.validateListingInput(await readBody(request));
  if (result.error) return fail(result.error, 400);

  const store = await getStore();
  const published = await store.publishListing(user.id, result.value, { platformPayTo: payments.payTo });
  if (published.error === 'skill_missing') return fail('Save this skill to your workspace before publishing it.', 404);
  if (published.error === 'limit') return fail('Keep up to 20 published listings per creator.', 409);
  if (published.error === 'payee_missing') return fail('Add a creator payout address, or configure X402_PAY_TO on the server, before publishing a paid skill.', 400);
  return json({ listing: published.listing }, 201);
});
