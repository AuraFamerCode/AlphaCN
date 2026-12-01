'use strict';

const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const createLocalSkillDraft = require('../local-skill.js');
const generateSkill = require('../server/generate-skill.js');
const { createApp, validateEmailPassword, validateIdeaInput, validateSkillInput, validRecordId } = require('../server.js');
const { createStore } = require('../server/store.js');

function invokeHandler(method, body = {}, headers = {}) {
  const req = { method, body, headers };
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
  return Promise.resolve(generateSkill(req, res)).then(() => res);
}

async function createTestApp(t, { adminEmail = 'admin@alphacn.test', adminPassword = 'admin-test-password' } = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'alphacn-test-'));
  const dataFile = path.join(directory, 'accounts.json');
  const store = createStore({ filePath: dataFile, adminEmail, adminPassword });
  await store.initialize();
  const server = createServer(createApp({ store }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(directory, { recursive: true, force: true });
  });
  return { baseUrl: `http://127.0.0.1:${server.address().port}`, dataFile, store };
}

async function request(baseUrl, route, { token, method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = response.status === 204 ? null : await response.json();
  return { response, result };
}

test('local skill drafts have safe frontmatter and a usable workflow', () => {
  const markdown = createLocalSkillDraft('Review accessibility in a React application.');
  assert.match(markdown, /^---\nname: [a-z0-9-]+\ndescription: ".+"\n---/);
  assert.match(markdown, /## When to use/);
  assert.match(markdown, /## Workflow/);
  assert.match(markdown, /## Guidelines/);
  assert.match(markdown, /## Output format/);
});

test('local skill drafts normalize unusual prompts and reject invalid lengths', () => {
  const markdown = createLocalSkillDraft('你好，please build a useful, reusable workflow for this task');
  const name = markdown.match(/^name: (.+)$/m)[1];
  assert.match(name, /^[a-z0-9][a-z0-9-]{0,48}$/);
  assert.throws(() => createLocalSkillDraft('too short'), /20–3000/);
  assert.throws(() => createLocalSkillDraft('x'.repeat(3001)), /20–3000/);
});

test('AI generator rejects unsupported methods and validates prompts', async () => {
  const get = await invokeHandler('GET');
  assert.equal(get.statusCode, 405);
  assert.equal(get.headers.Allow, 'POST');

  const previousKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test-only';
  try {
    const invalid = await invokeHandler('POST', { prompt: 'short' }, { 'x-real-ip': 'test-validation' });
    assert.equal(invalid.statusCode, 400);
  } finally {
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
  }
});

test('AI generator returns a generated skill without a live provider request', async (t) => {
  const previousKey = process.env.OPENAI_API_KEY;
  const previousFetch = global.fetch;
  process.env.OPENAI_API_KEY = 'test-only';
  global.fetch = async (_url, options) => {
    const requestBody = JSON.parse(options.body);
    assert.equal(requestBody.model, 'gpt-4o-mini');
    return new Response(JSON.stringify({
      choices: [{ message: { content: '---\nname: test-skill\ndescription: Test skill.' } }],
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  t.after(() => {
    global.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
  });

  const response = await invokeHandler(
    'POST',
    { prompt: 'Review accessible forms in a React application.' },
    { 'x-real-ip': 'test-success' },
  );
  assert.equal(response.statusCode, 200);
  assert.match(response.body.markdown, /name: test-skill/);
});

test('backup merge keeps existing data and persists prompt and theme as raw strings', async () => {
  const { mergeBackupData, persistBackupData } = await import('../src/local-data.mjs');
  const available = new Set(['bento-dashboard', 'command-menu']);
  const backup = {
    format: 'alphacn-local-backup',
    version: 1,
    data: {
      savedComponents: ['command-menu', 'unknown-component'],
      skills: [{ id: 'new-skill', name: 'New skill', markdown: '# New', savedAt: '2026-01-01T00:00:00.000Z' }],
      submissions: [{ name: 'Example', url: 'https://example.com/repo', createdAt: '2026-01-01T00:00:00.000Z' }],
      prompt: '',
      theme: 'dark',
    },
  };
  const current = {
    savedComponents: ['bento-dashboard'],
    skills: [],
    submissions: [],
    prompt: 'Current prompt',
    theme: 'light',
  };
  const next = mergeBackupData(backup, current, available);
  const values = new Map();
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); },
  };

  persistBackupData(storage, next);

  assert.deepEqual(JSON.parse(storage.getItem('savedComponents')), ['bento-dashboard', 'command-menu']);
  assert.equal(storage.getItem('alphacnSkillPrompt'), '');
  assert.equal(storage.getItem('marketTheme'), 'dark');
  assert.deepEqual(JSON.parse(storage.getItem('alphacnSkills')).map((skill) => skill.id), ['new-skill']);
  assert.deepEqual(JSON.parse(storage.getItem('alphacnSubmissions')).map((item) => item.name), ['Example']);
});

test('backend validators enforce normalized email/password and account record shapes', () => {
  assert.deepEqual(validateEmailPassword({ email: '  USER@example.com ', password: 'password-123' }).value, {
    email: 'user@example.com',
    password: 'password-123',
  });
  assert.ok(validateEmailPassword({ email: 'invalid', password: 'password-123' }).error);
  assert.ok(validateEmailPassword({ email: 'user@example.com', password: 'short' }).error);
  assert.equal(validateSkillInput({ id: 'accessibility-review', name: 'Accessibility review', markdown: '# Review' }).value.id, 'accessibility-review');
  assert.equal(validateSkillInput({ id: '../invalid', name: 'Skill', markdown: '# Review' }).error, 'Use a valid skill ID.');
  assert.deepEqual(validateIdeaInput({ name: 'Command menu', url: 'https://github.com/example/menu' }).value, {
    name: 'Command menu',
    url: 'https://github.com/example/menu',
  });
  assert.ok(validateIdeaInput({ name: 'x', url: 'javascript:alert(1)' }).error);
  assert.equal(validRecordId('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(validRecordId('not-a-uuid'), false);
});

test('email/password signup, sign-in, admin seeding, session persistence and sign-out work', async (t) => {
  const { baseUrl, dataFile, store } = await createTestApp(t);
  const config = await request(baseUrl, '/api/config');
  assert.deepEqual(config.result, { configured: true, auth: 'email-password', storage: 'local-json', adminConfigured: true });
  const health = await request(baseUrl, '/api/health');
  assert.deepEqual(health.result, { ok: true, storage: 'local-json' });

  const adminUser = await store.findUserByEmail('admin@alphacn.test');
  assert.equal(adminUser.role, 'admin');
  assert.notEqual(adminUser.passwordHash, 'admin-test-password');

  const signup = await request(baseUrl, '/api/auth/signup', {
    method: 'POST', body: { email: '  PERSON@example.com ', password: 'user-password-123' },
  });
  assert.equal(signup.response.status, 200);
  assert.equal(signup.result.session.user.email, 'person@example.com');
  assert.equal(signup.result.session.user.role, 'user');
  const userToken = signup.result.session.access_token;

  const duplicate = await request(baseUrl, '/api/auth/signup', {
    method: 'POST', body: { email: 'person@example.com', password: 'user-password-123' },
  });
  assert.equal(duplicate.response.status, 409);

  const invalidLogin = await request(baseUrl, '/api/auth/signin', {
    method: 'POST', body: { email: 'person@example.com', password: 'wrong-password' },
  });
  assert.equal(invalidLogin.response.status, 401);
  assert.equal(invalidLogin.result.error, 'Email or password is incorrect.');

  const login = await request(baseUrl, '/api/auth/signin', {
    method: 'POST', body: { email: 'PERSON@example.com', password: 'user-password-123' },
  });
  assert.equal(login.response.status, 200);

  const adminLogin = await request(baseUrl, '/api/auth/signin', {
    method: 'POST', body: { email: 'admin@alphacn.test', password: 'admin-test-password' },
  });
  assert.equal(adminLogin.result.session.user.role, 'admin');
  const adminUsers = await request(baseUrl, '/api/admin/users', { token: adminLogin.result.session.access_token });
  assert.equal(adminUsers.response.status, 200);
  assert.equal(adminUsers.result.users.length, 2);
  assert.ok(adminUsers.result.users.every((user) => !Object.hasOwn(user, 'passwordHash')));

  const sessionBeforeRestart = signup.result.session.access_token;
  const fileContents = await fs.readFile(dataFile, 'utf8');
  assert.ok(!fileContents.includes(sessionBeforeRestart));
  assert.ok(!fileContents.includes('user-password-123'));

  const reopenedStore = createStore({ filePath: dataFile, adminEmail: 'admin@alphacn.test', adminPassword: 'admin-test-password' });
  await reopenedStore.initialize();
  const restartedServer = createServer(createApp({ store: reopenedStore }));
  await new Promise((resolve) => restartedServer.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => restartedServer.close(resolve)));
  const restartedBase = `http://127.0.0.1:${restartedServer.address().port}`;
  const persistedSession = await request(restartedBase, '/api/auth/session', { token: sessionBeforeRestart });
  assert.equal(persistedSession.result.user.email, 'person@example.com');

  const logout = await request(restartedBase, '/api/auth/signout', { token: sessionBeforeRestart, method: 'POST' });
  assert.equal(logout.response.status, 204);
  const expired = await request(restartedBase, '/api/auth/session', { token: sessionBeforeRestart });
  assert.equal(expired.response.status, 401);
  assert.notEqual(userToken, login.result.session.access_token);
});

test('saved workspace data is private per user and admin routes require the admin role', async (t) => {
  const { baseUrl } = await createTestApp(t);
  const signupUser = async (email) => request(baseUrl, '/api/auth/signup', {
    method: 'POST', body: { email, password: 'secure-password-123' },
  });
  const first = await signupUser('first@example.com');
  const second = await signupUser('second@example.com');
  const firstToken = first.result.session.access_token;
  const secondToken = second.result.session.access_token;

  const favorite = await request(baseUrl, '/api/favorites/command-menu', { token: firstToken, method: 'PUT' });
  assert.equal(favorite.response.status, 204);
  const skill = await request(baseUrl, '/api/skills', {
    token: firstToken,
    method: 'PUT',
    body: { id: 'review-skill', name: 'Review skill', markdown: '# Review' },
  });
  assert.equal(skill.result.skill.id, 'review-skill');
  const idea = await request(baseUrl, '/api/ideas', {
    token: firstToken,
    method: 'POST',
    body: { name: 'Useful menu', url: 'https://github.com/example/menu' },
  });
  assert.equal(idea.response.status, 201);

  const secondFavorites = await request(baseUrl, '/api/favorites', { token: secondToken });
  const secondSkills = await request(baseUrl, '/api/skills', { token: secondToken });
  const secondIdeas = await request(baseUrl, '/api/ideas', { token: secondToken });
  assert.deepEqual(secondFavorites.result.favorites, []);
  assert.deepEqual(secondSkills.result.skills, []);
  assert.deepEqual(secondIdeas.result.ideas, []);

  const forbiddenAdmin = await request(baseUrl, '/api/admin/users', { token: firstToken });
  assert.equal(forbiddenAdmin.response.status, 403);
  const unauthenticated = await request(baseUrl, '/api/favorites');
  assert.equal(unauthenticated.response.status, 401);
});

test('malformed JSON requests receive a clear client error', async (t) => {
  const { baseUrl } = await createTestApp(t, { adminEmail: 'admin@alphacn.test', adminPassword: '' });
  const response = await fetch(`${baseUrl}/api/config`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{',
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Request body must be valid JSON.' });
});
