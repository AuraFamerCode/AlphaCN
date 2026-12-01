'use strict';

const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { test } = require('node:test');
const createLocalSkillDraft = require('../local-skill.js');
const generateSkill = require('../server/generate-skill.js');
const { createApp, validateIdeaInput, validateSkillInput, validRecordId } = require('../server.js');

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

test('API rejects unsupported methods and validates prompts', async () => {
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

test('API returns a generated skill without making a live provider request', async (t) => {
  const previousKey = process.env.OPENAI_API_KEY;
  const previousFetch = global.fetch;
  process.env.OPENAI_API_KEY = 'test-only';
  global.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    assert.equal(request.model, 'gpt-4o-mini');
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



test('backend validators enforce account record shapes', () => {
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

test('backend exposes setup status and rejects shared-data access until configured', async (t) => {
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_ANON_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_ANON_KEY;
  t.after(() => {
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = previousKey;
  });

  const server = createServer(createApp());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const config = await fetch(`${baseUrl}/api/config`);
  assert.deepEqual(await config.json(), { configured: false });
  const health = await fetch(`${baseUrl}/api/health`);
  assert.deepEqual(await health.json(), { ok: true, databaseConfigured: false });
  const catalog = await fetch(`${baseUrl}/api/catalog`);
  assert.equal(catalog.status, 503);
  const favorites = await fetch(`${baseUrl}/api/favorites`);
  assert.equal(favorites.status, 503);
});



test('configured account routes require a bearer token before reaching Supabase', async (t) => {
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_ANON_KEY;
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'test-anon-key';
  t.after(() => {
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = previousKey;
  });

  const server = createServer(createApp());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/favorites`);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: 'Sign in to continue.' });
});


test('malformed JSON requests receive a clear client error', async (t) => {
  const server = createServer(createApp());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/config`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{',
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Request body must be valid JSON.' });
});
