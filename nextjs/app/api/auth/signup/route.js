import auth from '../../../../server/auth.js';
import validation from '../../../../server/validation.js';
import { authLimiter, clientIp, fail, getStore, json, readBody } from '../../../../lib/api.js';

export const POST = async (request) => {
  const limit = authLimiter(clientIp(request));
  if (!limit.ok) {
    return json({ error: 'Too many sign-in attempts. Wait a while, then try again.' }, 429, {
      'Retry-After': String(limit.retryAfter),
    });
  }

  const result = validation.validateEmailPassword(await readBody(request));
  if (result.error) return fail(result.error, 400);

  const store = await getStore();
  try {
    const passwordHash = await auth.hashPassword(result.value.password);
    const user = await store.createUser({ email: result.value.email, passwordHash });
    const token = await store.createSession(user.id);
    return json({ session: { access_token: token, user } });
  } catch (error) {
    if (error.code === 'EMAIL_TAKEN') {
      return fail('An account with this email already exists. Sign in instead.', 409);
    }
    throw error;
  }
};
