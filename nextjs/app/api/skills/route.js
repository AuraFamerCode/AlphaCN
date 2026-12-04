import serializers from '../../../server/serializers.js';
import validation from '../../../server/validation.js';
import { fail, getStore, json, readBody, withUser } from '../../../lib/api.js';

export const dynamic = 'force-dynamic';

export const GET = withUser(async (_request, _context, { user }) => {
  const store = await getStore();
  const skills = await store.listSkills(user.id);
  return json({ skills: skills.map(serializers.mapSkill) });
});

export const PUT = withUser(async (request, _context, { user }) => {
  const result = validation.validateSkillInput(await readBody(request));
  if (result.error) return fail(result.error, 400);

  const store = await getStore();
  const saved = await store.saveSkill(user.id, result.value);
  if (saved.error === 'limit') return fail('Keep up to 20 saved skills per account.', 409);
  return json({ skill: serializers.mapSkill(saved.skill) });
});
