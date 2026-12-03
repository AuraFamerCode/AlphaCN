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
const { migrateDatabase } = require('../server/database.js');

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
  const dataFile = path.join(directory, 'accounts.db');
  const store = createStore({ filePath: dataFile, adminEmail, adminPassword });
  migrateDatabase(store.getDatabaseUrl());
  await store.initialize();
  const server = createServer(createApp({ store }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await store.close();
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

test('component preview exports are standalone HTML snapshots with escaped metadata', async () => {
  const { buildComponentPreviewHtml } = await import('../src/component-download.mjs');
  const html = buildComponentPreviewHtml(
    { name: 'Search <menu>', category: 'Navigation & tools', description: 'A "quick" menu & search.' },
    '<div class="mini"><strong>Example preview</strong></div>',
  );

  assert.match(html, /<title>Search &lt;menu&gt; — AlphaCN preview<\/title>/);
  assert.match(html, /Navigation &amp; tools preview/);
  assert.match(html, /A &quot;quick&quot; menu &amp; search\./);
  assert.match(html, /<div class="mini"><strong>Example preview<\/strong><\/div>/);
  assert.match(html, /Original component source is not included/);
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
  assert.deepEqual(config.result, { configured: true, auth: 'email-password', storage: 'sqlite-prisma', adminConfigured: true });
  const health = await request(baseUrl, '/api/health');
  assert.deepEqual(health.result, { ok: true, storage: 'sqlite-prisma' });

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
  const fileContents = await fs.readFile(dataFile);
  assert.equal(fileContents.includes(sessionBeforeRestart), false);
  assert.equal(fileContents.includes('user-password-123'), false);

  const reopenedStore = createStore({ filePath: dataFile, adminEmail: 'admin@alphacn.test', adminPassword: 'admin-test-password' });
  await reopenedStore.initialize();
  const restartedServer = createServer(createApp({ store: reopenedStore }));
  await new Promise((resolve) => restartedServer.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => restartedServer.close(resolve));
    await reopenedStore.close();
  });
  const restartedBase = `http://127.0.0.1:${restartedServer.address().port}`;
  const persistedSession = await request(restartedBase, '/api/auth/session', { token: sessionBeforeRestart });
  assert.equal(persistedSession.result.user.email, 'person@example.com');

  const logout = await request(restartedBase, '/api/auth/signout', { token: sessionBeforeRestart, method: 'POST' });
  assert.equal(logout.response.status, 204);
  const expired = await request(restartedBase, '/api/auth/session', { token: sessionBeforeRestart });
  assert.equal(expired.response.status, 401);
  assert.notEqual(userToken, login.result.session.access_token);
});

test('legacy JSON account data is imported once into the Prisma database', async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'alphacn-import-test-'));
  const legacyDataFile = path.join(directory, 'accounts.json');
  const databaseFile = path.join(directory, 'accounts.db');
  const createdAt = '2026-01-01T00:00:00.000Z';
  await fs.writeFile(legacyDataFile, JSON.stringify({
    version: 1,
    users: [{ id: 'legacy-user', email: 'legacy@example.test', role: 'user', passwordHash: 'legacy-password-hash', createdAt }],
    sessions: [{ tokenHash: 'a'.repeat(64), userId: 'legacy-user', expiresAt: '2099-01-01T00:00:00.000Z' }],
    favorites: [{ userId: 'legacy-user', componentId: 'command-menu', createdAt }],
    skills: [{ userId: 'legacy-user', id: 'legacy-skill', name: 'Legacy skill', markdown: '# Preserve me', savedAt: createdAt }],
    ideas: [{ id: 'legacy-idea', userId: 'legacy-user', name: 'Legacy idea', url: 'https://example.test/repo', createdAt }],
    analysisJobs: [{ id: 'legacy-job', userId: 'legacy-user', kind: 'skill_generation', status: 'completed', message: 'Imported job.', createdAt, updatedAt: createdAt }],
  }));

  const store = createStore({ filePath: databaseFile, legacyDataFilePath: legacyDataFile, adminPassword: '' });
  let reopenedStore;
  t.after(async () => {
    await reopenedStore?.close();
    await store.close();
    await fs.rm(directory, { recursive: true, force: true });
  });
  migrateDatabase(store.getDatabaseUrl());
  await store.initialize();
  const legacyUser = await store.findUserByEmail('legacy@example.test');
  assert.equal(legacyUser.role, 'user');
  assert.deepEqual(await store.listFavorites(legacyUser.id), ['command-menu']);
  assert.equal((await store.listSkills(legacyUser.id))[0].markdown, '# Preserve me');
  assert.equal((await store.listIdeas(legacyUser.id))[0].id, 'legacy-idea');
  assert.equal((await store.listAnalysisJobs(legacyUser.id))[0].id, 'legacy-job');

  reopenedStore = createStore({ filePath: databaseFile, adminPassword: '' });
  await reopenedStore.initialize();
  assert.equal((await reopenedStore.listUsers()).length, 1);
});

test('saved workspace data is private per user and admin routes require the admin role', async (t) => {
  const { baseUrl, store } = await createTestApp(t);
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
  await store.createAnalysisJob(first.result.session.user.id, 'Skill generation started.');

  const secondFavorites = await request(baseUrl, '/api/favorites', { token: secondToken });
  const secondSkills = await request(baseUrl, '/api/skills', { token: secondToken });
  const secondIdeas = await request(baseUrl, '/api/ideas', { token: secondToken });
  assert.deepEqual(secondFavorites.result.favorites, []);
  assert.deepEqual(secondSkills.result.skills, []);
  assert.deepEqual(secondIdeas.result.ideas, []);

  const forbiddenAdmin = await request(baseUrl, '/api/admin/users', { token: firstToken });
  assert.equal(forbiddenAdmin.response.status, 403);
  const forbiddenOverview = await request(baseUrl, '/api/admin/overview', { token: firstToken });
  assert.equal(forbiddenOverview.response.status, 403);

  const adminLogin = await request(baseUrl, '/api/auth/signin', {
    method: 'POST', body: { email: 'admin@alphacn.test', password: 'admin-test-password' },
  });
  const overview = await request(baseUrl, '/api/admin/overview', { token: adminLogin.result.session.access_token });
  assert.equal(overview.response.status, 200);
  assert.deepEqual(overview.result.totals, {
    users: 3,
    activeSessions: 3,
    favorites: 1,
    skills: 1,
    ideas: 1,
    analysisJobs: 1,
    runningJobs: 1,
  });
  const firstSummary = overview.result.users.find((user) => user.email === 'first@example.com');
  assert.equal(firstSummary.favoriteCount, 1);
  assert.equal(firstSummary.skillCount, 1);
  assert.equal(firstSummary.ideaCount, 1);
  assert.equal(firstSummary.analysisJobCount, 1);
  assert.equal(Object.hasOwn(firstSummary, 'passwordHash'), false);
  assert.equal(Object.hasOwn(overview.result, 'skills'), false);
  assert.equal(overview.result.recentAnalysisJobs[0].email, 'first@example.com');
  assert.equal(overview.result.recentAnalysisJobs[0].status, 'running');
  const overviewJson = JSON.stringify(overview.result);
  assert.equal(overviewJson.includes('# Review'), false);
  assert.equal(overviewJson.includes('Useful menu'), false);
  assert.equal(overviewJson.includes('https://github.com/example/menu'), false);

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



test('authenticated WebSocket relays only the connected user analysis events', async (t) => {
  const { WebSocket } = require('ws');
  const { attachWebSocket } = require('../server/realtime.js');
  const { hashPassword } = require('../server/auth.js');
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'alphacn-ws-test-'));
  const store = createStore({ filePath: path.join(directory, 'accounts.db'), adminEmail: 'admin@example.test', adminPassword: 'admin-test-password' });
  migrateDatabase(store.getDatabaseUrl());
  await store.initialize();
  const adminUser = await store.findUserByEmail('admin@example.test');
  const firstUser = await store.createUser({ email: 'socket-first@example.test', passwordHash: await hashPassword('first-test-password') });
  const secondUser = await store.createUser({ email: 'socket-second@example.test', passwordHash: await hashPassword('second-test-password') });
  const adminToken = await store.createSession(adminUser.id);
  const firstToken = await store.createSession(firstUser.id);
  const secondToken = await store.createSession(secondUser.id);
  const server = createServer(createApp({ store }));
  const websocketServer = attachWebSocket(server, { store });
  const clients = new Set();
  websocketServer.on('connection', (socket) => clients.add(socket));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const origin = `http://127.0.0.1:${port}`;
  const socketUrl = `ws://127.0.0.1:${port}/ws`;

  t.after(async () => {
    for (const socket of clients) socket.terminate();
    await new Promise((resolve) => websocketServer.close(resolve));
    await new Promise((resolve) => server.close(resolve));
    await store.close();
    await fs.rm(directory, { recursive: true, force: true });
  });

  function openSocket() {
    const socket = new WebSocket(socketUrl, { origin });
    return new Promise((resolve, reject) => {
      socket.once('open', () => resolve(socket));
      socket.once('error', reject);
    });
  }

  function nextMessage(socket, predicate = () => true) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.off('message', onMessage);
        reject(new Error('Timed out waiting for a WebSocket message.'));
      }, 2000);
      const onMessage = (data) => {
        let message;
        try {
          message = JSON.parse(data.toString());
        } catch (error) {
          clearTimeout(timer);
          socket.off('message', onMessage);
          reject(error);
          return;
        }
        if (!predicate(message)) return;
        clearTimeout(timer);
        socket.off('message', onMessage);
        resolve(message);
      };
      socket.on('message', onMessage);
    });
  }

  async function authenticate(socket, token) {
    const ready = nextMessage(socket, (message) => message.type === 'ready');
    socket.send(JSON.stringify({ type: 'auth', accessToken: token }));
    return ready;
  }

  const rejectedSocket = await openSocket();
  const rejected = new Promise((resolve) => rejectedSocket.once('close', (code) => resolve(code)));
  rejectedSocket.send(JSON.stringify({ type: 'auth', accessToken: 'not-a-valid-session' }));
  assert.equal(await rejected, 4401);

  const adminSocket = await openSocket();
  const firstSocket = await openSocket();
  const secondSocket = await openSocket();
  await Promise.all([
    authenticate(adminSocket, adminToken),
    authenticate(firstSocket, firstToken),
    authenticate(secondSocket, secondToken),
  ]);
  assert.equal(store.events.listenerCount('analysis.update'), 3);

  const adminActivity = nextMessage(adminSocket, (message) => message.type === 'admin.analysis.update');
  const firstUpdate = nextMessage(firstSocket, (message) => message.type === 'analysis.update');
  const job = await store.createAnalysisJob(firstUser.id, 'Generating a skill.');
  const [delivered, adminEvent] = await Promise.all([firstUpdate, adminActivity]);
  assert.equal(delivered.job.id, job.id);
  assert.equal(delivered.job.status, 'running');
  assert.equal(adminEvent.type, 'admin.analysis.update');

  const secondReceivedEvent = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      secondSocket.off('message', onMessage);
      resolve(false);
    }, 100);
    const onMessage = () => {
      clearTimeout(timer);
      resolve(true);
    };
    secondSocket.once('message', onMessage);
  });
  assert.equal(secondReceivedEvent, false);

  const updatedEvent = nextMessage(firstSocket, (message) => message.type === 'analysis.update');
  const adminUpdatedEvent = nextMessage(adminSocket, (message) => message.type === 'admin.analysis.update');
  await store.updateAnalysisJob(firstUser.id, job.id, { status: 'completed', message: 'Skill draft generated.' });
  assert.equal((await updatedEvent).job.status, 'completed');
  await adminUpdatedEvent;

  const pong = nextMessage(firstSocket, (message) => message.type === 'pong');
  firstSocket.send(JSON.stringify({ type: 'ping' }));
  await pong;

  const adminClosed = new Promise((resolve) => adminSocket.once('close', resolve));
  const firstClosed = new Promise((resolve) => firstSocket.once('close', resolve));
  const secondClosed = new Promise((resolve) => secondSocket.once('close', resolve));
  const serverSideClosed = [...clients]
    .filter((socket) => socket.readyState === WebSocket.OPEN)
    .map((socket) => new Promise((resolve) => socket.once('close', resolve)));
  adminSocket.close();
  firstSocket.close();
  secondSocket.close();
  await Promise.all([adminClosed, firstClosed, secondClosed, ...serverSideClosed]);
  assert.equal(store.events.listenerCount('analysis.update'), 0);
});
