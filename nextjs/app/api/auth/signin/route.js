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
  const user = await store.findUserByEmail(result.value.email);
  if (!user || !(await auth.verifyPassword(result.value.password, user.passwordHash))) {
    return fail('Email or password is incorrect.', 401);
  }

  const token = await store.createSession(user.id);
  return json({
    session: {
      access_token: token,
      user: { id: user.id, email: user.email, role: user.role, createdAt: user.createdAt },
    },
  });
};
