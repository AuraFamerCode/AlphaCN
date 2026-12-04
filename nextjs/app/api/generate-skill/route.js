import generateSkill from '../../../server/generate-skill.js';
import { clientIp, fail, getStore, json, readBody, withUser } from '../../../lib/api.js';

export const dynamic = 'force-dynamic';

export const POST = withUser(async (request, _context, { user }) => {
  const payload = await readBody(request);
  const prompt = typeof payload?.prompt === 'string' ? payload.prompt.trim() : '';
  if (prompt.length < 20 || prompt.length > 3000) return fail('Describe the task in 20–3000 characters.', 400);

  const store = await getStore();
  const job = await store.createAnalysisJob(user.id, 'Skill generation started.');

  let statusCode = 500;
  let body = { error: 'Skill generation failed.' };
  const capturedHeaders = {};
  const captured = {
    setHeader(name, value) { capturedHeaders[name] = value; return this; },
    status(code) { statusCode = code; return this; },
    json(value) { body = value; return this; },
  };
  const fakeRequest = {
    method: 'POST',
    body: { prompt },
    headers: {
      'x-forwarded-for': request.headers.get('x-forwarded-for') || '',
      'x-real-ip': request.headers.get('x-real-ip') || clientIp(request),
    },
  };

  try {
    await generateSkill(fakeRequest, captured);
  } catch (error) {
    console.error('[alphacn] Skill generation failed:', error?.name || 'unknown error');
  }

  const succeeded = statusCode >= 200 && statusCode < 300;
  try {
    await store.updateAnalysisJob(user.id, job.id, {
      status: succeeded ? 'completed' : 'failed',
      message: succeeded ? 'Skill draft generated.' : (body.error || 'Skill generation failed.'),
    });
  } catch (error) {
    console.error('[alphacn] Could not persist analysis status:', error?.name || 'unknown error');
  }

  return json(body, statusCode, capturedHeaders);
});
