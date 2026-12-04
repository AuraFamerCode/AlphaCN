'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createServer } = require('node:http');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const createLocalSkillDraft = require('../local-skill.js');
const generateSkill = require('../server/generate-skill.js');
const validation = require('../server/validation.js');
const x402 = require('../server/x402.js');

const { validateEmailPassword, validateIdeaInput, validateSkillInput, validRecordId } = validation;
const { decodePaymentValue, getPaymentConfig } = x402;

const TEST_PLATFORM_PAY_TO = `0x${'11'.repeat(20)}`;
const TEST_PAYOUT_ADDRESS = `0x${'22'.repeat(20)}`;
const TEST_PAYER = `0x${'33'.repeat(20)}`;
const USDC_ETHEREUM_SEPOLIA = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';

function testPaymentConfig(overrides = {}) {
  return getPaymentConfig({ payTo: TEST_PLATFORM_PAY_TO, allowLocalSettlement: true, ...overrides });
}

function buildLocalPayment({ requirement, payer = TEST_PAYER }) {
  const now = Math.floor(Date.now() / 1000);
  return {
    x402Version: 2,
    resource: { url: 'http://localhost/api/marketplace/skill/content', mimeType: 'text/markdown' },
    accepted: requirement,
    payload: {
      signature: `0x${'ab'.repeat(65)}`,
      authorization: {
        from: payer,
        to: requirement.payTo,
        value: requirement.amount,
        validAfter: String(now - 60),
        validBefore: String(now + 300),
        nonce: `0x${crypto.randomBytes(32).toString('hex')}`,
      },
    },
  };
}

async function fetchContent(baseUrl, route, { token, payment, header } = {}) {
  const headers = { Accept: 'text/markdown' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (payment) headers['PAYMENT-SIGNATURE'] = Buffer.from(JSON.stringify(payment)).toString('base64');
  if (header) headers['PAYMENT-SIGNATURE'] = header;
  const response = await fetch(`${baseUrl}${route}`, { headers });
  const text = await response.text();
  const isJson = (response.headers.get('content-type') || '').includes('application/json');
  return { response, text, result: isJson ? JSON.parse(text) : null };
}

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

async function createTestApp(t, { adminEmail = 'admin@alphacn.test', adminPassword = 'admin-test-password', paymentConfig = testPaymentConfig() } = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'alphacn-test-'));
  const dataFile = path.join(directory, 'accounts.db');
  const store = createStore({ filePath: dataFile, adminEmail, adminPassword });
  migrateDatabase(store.getDatabaseUrl());
  await store.initialize();
  const server = createServer(createApp({ store, paymentConfig }));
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
  const { buildComponentPreviewHtml } = await import('../components/component-download.mjs');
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

test('backup merge keeps existing data and persists prompt and theme as raw strings', async () => {
  const { mergeBackupData, persistBackupData } = await import('../components/local-data.mjs');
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

const { spawn } = require('node:child_process');
const { WebSocket } = require('ws');

const PROJECT_ROOT = path.join(__dirname, '..');

async function waitForServer(baseUrl) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {
      // keep waiting
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('The Next.js server did not start.');
}

async function startServer(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'alphacn-next-'));
  const port = 5200 + Math.floor(Math.random() * 300);
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server.js', '--port', String(port)], {
    cwd: PROJECT_ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      HOST: '127.0.0.1',
      DATABASE_URL: `file:${path.join(directory, 'accounts.db')}`,
      ADMIN_EMAIL: 'admin@alphacn.test',
      ADMIN_PASSWORD: 'admin-test-password',
      X402_ALLOW_LOCAL_SETTLEMENT: '1',
      X402_PAY_TO: '',
      X402_FACILITATOR_URL: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });

  t.after(async () => {
    child.kill('SIGTERM');
    await new Promise((resolve) => setTimeout(resolve, 300));
    await fs.rm(directory, { recursive: true, force: true });
  });

  try {
    await waitForServer(baseUrl);
  } catch (error) {
    throw new Error(`${error.message}\n${output}`);
  }
  return { baseUrl, output: () => output };
}

async function request(baseUrl, route, { token, method = 'GET', body, headers = {} } = {}) {
  const requestHeaders = { Accept: 'application/json', ...headers };
  if (token) requestHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const isJson = (response.headers.get('content-type') || '').includes('application/json');
  return { response, text, result: isJson && text ? JSON.parse(text) : null };
}

function buildPayment({ requirement, payer = TEST_PAYER }) {
  const now = Math.floor(Date.now() / 1000);
  return {
    x402Version: 2,
    resource: { url: 'http://127.0.0.1/api/marketplace/skill/content', mimeType: 'text/markdown' },
    accepted: requirement,
    payload: {
      signature: `0x${'ab'.repeat(65)}`,
      authorization: {
        from: payer,
        to: requirement.payTo,
        value: requirement.amount,
        validAfter: String(now - 60),
        validBefore: String(now + 300),
        nonce: `0x${crypto.randomBytes(32).toString('hex')}`,
      },
    },
  };
}

test('Next.js app exposes accounts, roles, marketplace, and x402 payments', async (t) => {
  const { baseUrl } = await startServer(t);

  const health = await request(baseUrl, '/api/health');
  assert.deepEqual(health.result, { ok: true, storage: 'sqlite-prisma' });

  const config = await request(baseUrl, '/api/config');
  assert.deepEqual(config.result.roles, ['admin', 'creator', 'buyer']);
  assert.equal(config.result.auth, 'email-password');
  assert.equal(config.result.payments.enabled, true);
  assert.equal(config.result.payments.mode, 'local');
  assert.equal(config.result.payments.network, 'eip155:11155111');
  assert.equal(config.result.payments.asset, USDC_ETHEREUM_SEPOLIA);

  const catalog = await request(baseUrl, '/api/catalog');
  assert.ok(catalog.result.components.length > 0);

  const signup = await request(baseUrl, '/api/auth/signup', {
    method: 'POST', body: { email: '  NEXT@example.com ', password: 'next-password-123' },
  });
  assert.equal(signup.response.status, 200);
  assert.equal(signup.result.session.user.email, 'next@example.com');
  assert.equal(signup.result.session.user.role, 'buyer');
  const token = signup.result.session.access_token;
  assert.equal(Object.hasOwn(signup.result.session.user, 'passwordHash'), false);

  const session = await request(baseUrl, '/api/auth/session', { token });
  assert.equal(session.result.user.email, 'next@example.com');

  const favorite = await request(baseUrl, '/api/favorites/command-menu', { token, method: 'PUT' });
  assert.equal(favorite.response.status, 204);
  assert.deepEqual((await request(baseUrl, '/api/favorites', { token })).result.favorites, ['command-menu']);

  const unauthorized = await request(baseUrl, '/api/favorites');
  assert.equal(unauthorized.response.status, 401);
  const forbiddenAdmin = await request(baseUrl, '/api/admin/overview', { token });
  assert.equal(forbiddenAdmin.response.status, 403);

  await request(baseUrl, '/api/skills', {
    token,
    method: 'PUT',
    body: { id: 'paid-next', name: 'Paid next', markdown: '---\nname: paid-next\n---\n# Paid next\n\nStep one.' },
  });

  const buyerPublish = await request(baseUrl, '/api/marketplace/listings', {
    token,
    method: 'POST',
    body: { skillId: 'paid-next', name: 'Too early', summary: 'Should be rejected for buyers.', category: 'Testing', creatorName: 'Next', priceUsdc: '1' },
  });
  assert.equal(buyerPublish.response.status, 403);

  const upgrade = await request(baseUrl, '/api/roles/creator', { token, method: 'POST' });
  assert.equal(upgrade.result.user.role, 'creator');
  assert.equal((await request(baseUrl, '/api/auth/session', { token })).result.user.role, 'creator');

  const published = await request(baseUrl, '/api/marketplace/listings', {
    token,
    method: 'POST',
    body: {
      skillId: 'paid-next',
      name: 'Paid next skill',
      summary: 'A paid Next.js skill listing for agents.',
      category: 'Testing',
      creatorName: 'Next',
      priceUsdc: '0.25',
      payoutAddress: TEST_PAYOUT_ADDRESS,
    },
  });
  assert.equal(published.response.status, 201);
  assert.equal(published.result.listing.priceUsdc, '0.25');
  const listing = published.result.listing;

  const anonymous = await request(baseUrl, `/api/marketplace/${listing.slug}/content`);
  assert.equal(anonymous.response.status, 402);
  const challenge = decodePaymentValue(anonymous.response.headers.get('payment-required'));
  assert.equal(challenge.x402Version, 2);
  assert.equal(challenge.accepts[0].amount, '250000');
  assert.equal(challenge.accepts[0].network, 'eip155:11155111');
  assert.equal(challenge.accepts[0].asset, USDC_ETHEREUM_SEPOLIA);
  assert.equal(challenge.accepts[1].network, 'sepolia');

  const buyerSignup = await request(baseUrl, '/api/auth/signup', {
    method: 'POST', body: { email: 'payer@example.com', password: 'payer-password-123' },
  });
  const buyerToken = buyerSignup.result.session.access_token;
  assert.equal(buyerSignup.result.session.user.role, 'buyer');

  const creatorView = await request(baseUrl, `/api/marketplace/${listing.slug}/content`, { token });
  assert.equal(creatorView.response.headers.get('x-alphacn-access'), 'creator');

  const payment = buildPayment({ requirement: challenge.accepts[0] });
  const paid = await request(baseUrl, `/api/marketplace/${listing.slug}/content`, {
    token: buyerToken,
    headers: { 'PAYMENT-SIGNATURE': Buffer.from(JSON.stringify(payment)).toString('base64') },
  });
  assert.equal(paid.response.status, 200);
  assert.match(paid.text, /# Paid next/);
  assert.equal(paid.response.headers.get('x-alphacn-access'), 'paid');
  const settlement = decodePaymentValue(paid.response.headers.get('payment-response'));
  assert.equal(settlement.success, true);
  assert.match(settlement.transaction, /^0x[0-9a-f]{64}$/);

  const purchases = await request(baseUrl, '/api/purchases', { token: buyerToken });
  assert.equal(purchases.result.purchases.length, 1);
  assert.equal(purchases.result.purchases[0].listing.slug, listing.slug);

  const replay = await request(baseUrl, `/api/marketplace/${listing.slug}/content`, {
    headers: { 'PAYMENT-SIGNATURE': Buffer.from(JSON.stringify(payment)).toString('base64') },
  });
  assert.equal(replay.response.status, 402);
  assert.match(replay.result.error, /nonce_used/);

  const free = await request(baseUrl, `/api/marketplace/${listing.slug}`);
  assert.equal(free.result.listing.priceMicros, 250000);
  assert.equal(Object.hasOwn(free.result.listing, 'skillMarkdown'), false);

  const creatorOverview = await request(baseUrl, '/api/creator/overview', { token });
  assert.equal(creatorOverview.result.totals.sales, 1);
  assert.equal(creatorOverview.result.totals.grossUsdc, '0.25');

  const adminSignin = await request(baseUrl, '/api/auth/signin', {
    method: 'POST', body: { email: 'admin@alphacn.test', password: 'admin-test-password' },
  });
  assert.equal(adminSignin.result.session.user.role, 'admin');
  const adminToken = adminSignin.result.session.access_token;

  const overview = await request(baseUrl, '/api/admin/overview', { token: adminToken });
  assert.equal(overview.result.totals.users, 3);
  assert.equal(overview.result.totals.purchases, 1);
  assert.equal(overview.result.totals.grossVolumeMicros, 250000);
  assert.equal(overview.result.recentSales[0].amountUsdc, '0.25');
  assert.equal(overview.result.users.some((user) => Object.hasOwn(user, 'passwordHash')), false);

  const otherSignup = await request(baseUrl, '/api/auth/signup', {
    method: 'POST', body: { email: 'other-next@example.com', password: 'other-password-123' },
  });
  const otherToken = otherSignup.result.session.access_token;
  const selfRole = await request(baseUrl, '/api/admin/users/' + adminSignin.result.session.user.id + '/role', {
    token: adminToken, method: 'PATCH', body: { role: 'buyer' },
  });
  assert.equal(selfRole.response.status, 409);

  const promote = await request(baseUrl, '/api/admin/users/' + otherSignup.result.session.user.id + '/role', {
    token: adminToken, method: 'PATCH', body: { role: 'creator' },
  });
  assert.equal(promote.response.status, 200);
  assert.equal(promote.result.user.role, 'creator');
  assert.equal((await request(baseUrl, '/api/creator/overview', { token: otherToken })).response.status, 200);

  const archive = await request(baseUrl, `/api/marketplace/listings/${listing.id}`, { token, method: 'DELETE' });
  assert.equal(archive.response.status, 204);
  const hidden = await request(baseUrl, `/api/marketplace/${listing.slug}/content`);
  assert.equal(hidden.response.status, 404);

  const signout = await request(baseUrl, '/api/auth/signout', { token: otherToken, method: 'POST' });
  assert.equal(signout.response.status, 204);
  assert.equal((await request(baseUrl, '/api/auth/session', { token: otherToken })).response.status, 401);
});

test('Next.js WebSocket streams only the connected user analysis events', async (t) => {
  const { baseUrl } = await startServer(t);
  const port = new URL(baseUrl).port;

  const first = await request(baseUrl, '/api/auth/signup', {
    method: 'POST', body: { email: 'socket-first@example.com', password: 'first-password-123' },
  });
  const second = await request(baseUrl, '/api/auth/signup', {
    method: 'POST', body: { email: 'socket-second@example.com', password: 'second-password-123' },
  });
  const admin = await request(baseUrl, '/api/auth/signin', {
    method: 'POST', body: { email: 'admin@alphacn.test', password: 'admin-test-password' },
  });

  function openSocket() {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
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
      }, 8000);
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

  const listed = await request(baseUrl, '/api/marketplace');
  assert.deepEqual(listed.result.listings, []);

  const sockets = [];
  t.after(() => { for (const socket of sockets) socket.terminate(); });

  const adminSocket = await openSocket();
  const firstSocket = await openSocket();
  const secondSocket = await openSocket();
  sockets.push(adminSocket, firstSocket, secondSocket);
  await Promise.all([
    authenticate(adminSocket, admin.result.session.access_token),
    authenticate(firstSocket, first.result.session.access_token),
    authenticate(secondSocket, second.result.session.access_token),
  ]);

  const invalid = await openSocket();
  sockets.push(invalid);
  const closed = new Promise((resolve) => invalid.once('close', (code) => resolve(code)));
  invalid.send(JSON.stringify({ type: 'auth', accessToken: 'not-a-session' }));
  assert.equal(await closed, 4401);

  const adminActivity = nextMessage(adminSocket, (message) => message.type === 'admin.analysis.update');
  const firstUpdate = nextMessage(firstSocket, (message) => message.type === 'analysis.update');
  await request(baseUrl, '/api/skills', {
    token: first.result.session.access_token,
    method: 'PUT',
    body: { id: 'socket-skill', name: 'Socket skill', markdown: '# Socket skill' },
  });
  const started = await request(baseUrl, '/api/generate-skill', {
    token: first.result.session.access_token,
    method: 'POST',
    body: { prompt: 'Review accessible forms in a React application.' },
  });
  // Without an OpenAI key the job completes as failed, which still emits updates.
  assert.ok(started.response.status >= 400);

  const [delivered, adminEvent] = await Promise.all([firstUpdate, adminActivity]);
  assert.equal(adminEvent.type, 'admin.analysis.update');
  assert.ok(delivered.job.id);

  const secondReceived = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      secondSocket.off('message', onMessage);
      resolve(false);
    }, 300);
    const onMessage = () => {
      clearTimeout(timer);
      resolve(true);
    };
    secondSocket.once('message', onMessage);
  });
  assert.equal(secondReceived, false);

  const pong = nextMessage(firstSocket, (message) => message.type === 'pong');
  firstSocket.send(JSON.stringify({ type: 'ping' }));
  await pong;
});
