import serializers from '../../../server/serializers.js';
import validation from '../../../server/validation.js';
import { fail, getStore, json, readBody, withUser } from '../../../lib/api.js';

export const dynamic = 'force-dynamic';

export const GET = withUser(async (_request, _context, { user }) => {
  const store = await getStore();
  const ideas = await store.listIdeas(user.id);
  return json({ ideas: ideas.map(serializers.mapIdea) });
});

export const POST = withUser(async (request, _context, { user }) => {
  const result = validation.validateIdeaInput(await readBody(request));
  if (result.error) return fail(result.error, 400);

  const store = await getStore();
  const created = await store.createIdea(user.id, result.value);
  if (created.error === 'limit') return fail('Keep up to 50 ideas per account.', 409);
  if (created.error === 'duplicate') return fail('This idea is already saved.', 409);
  return json({ idea: serializers.mapIdea(created.idea) }, 201);
});
