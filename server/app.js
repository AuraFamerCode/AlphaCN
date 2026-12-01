'use strict';

const path = require('node:path');
const express = require('express');
const generateSkill = require('./generate-skill.js');
const { store: defaultStore } = require('./store.js');
const { ROLES, requireRole } = require('./authorization.js');
const { mapAnalysis, mapIdea, mapSkill, toPublicUser } = require('./serializers.js');
const { hashPassword, verifyPassword } = require('./auth.js');
const {
  validateEmailPassword,
  validRecordId,
  validateIdeaInput,
  validateSkillInput,
} = require('./validation.js');
const catalogData = require('../src/catalog-data.json');

const PROJECT_ROOT = path.join(__dirname, '..');
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const MAX_AUTH_ATTEMPTS = 10;

function createApp({ production = false, store: accountStore = defaultStore } = {}) {
  const app = express();
  const authAttempts = new Map();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '140kb' }));

  function rateLimitAuth(req, res, next) {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const entry = authAttempts.get(ip);
    if (!entry || now - entry.startedAt >= AUTH_WINDOW_MS) {
      authAttempts.set(ip, { startedAt: now, count: 1 });
      return next();
    }
    entry.count += 1;
    if (entry.count > MAX_AUTH_ATTEMPTS) {
      res.setHeader('Retry-After', String(Math.ceil((AUTH_WINDOW_MS - (now - entry.startedAt)) / 1000)));
      return res.status(429).json({ error: 'Too many sign-in attempts. Wait a while, then try again.' });
    }
    return next();
  }

  function sessionResponse(res, user, token) {
    res.json({ session: { access_token: token, user: toPublicUser(user) } });
  }

  app.get('/api/health', async (_req, res) => {
    await accountStore.healthCheck();
    res.json({ ok: true, storage: 'sqlite-prisma' });
  });

  app.get('/api/config', (_req, res) => {
    res.json({ configured: true, auth: 'email-password', storage: 'sqlite-prisma', adminConfigured: accountStore.isAdminConfigured() });
  });

  app.get('/api/catalog', (_req, res) => {
    res.json({ components: catalogData.components });
  });

  app.post('/api/auth/signup', rateLimitAuth, async (req, res) => {
    const validation = validateEmailPassword(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });

    try {
      const passwordHash = await hashPassword(validation.value.password);
      const user = await accountStore.createUser({ email: validation.value.email, passwordHash });
      const token = await accountStore.createSession(user.id);
      return sessionResponse(res, user, token);
    } catch (error) {
      if (error.code === 'EMAIL_TAKEN') return res.status(409).json({ error: 'An account with this email already exists. Sign in instead.' });
      throw error;
    }
  });

  app.post('/api/auth/signin', rateLimitAuth, async (req, res) => {
    const validation = validateEmailPassword(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    const user = await accountStore.findUserByEmail(validation.value.email);
    if (!user || !(await verifyPassword(validation.value.password, user.passwordHash))) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }
    const token = await accountStore.createSession(user.id);
    return sessionResponse(res, user, token);
  });

  async function requireUser(req, res, next) {
    const authorization = req.get('authorization') || '';
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return res.status(401).json({ error: 'Sign in to continue.' });

    const user = await accountStore.getUserForToken(token);
    if (!user) return res.status(401).json({ error: 'Your session has expired. Sign in again.' });
    req.user = user;
    req.accessToken = token;
    return next();
  }

  app.get('/api/auth/session', requireUser, (req, res) => {
    res.json({ user: req.user });
  });

  app.post('/api/auth/signout', requireUser, async (req, res) => {
    await accountStore.revokeSession(req.accessToken);
    res.status(204).end();
  });

  app.get('/api/admin/users', requireUser, requireRole(ROLES.ADMIN), async (_req, res) => {
    res.json({ users: await accountStore.listUsers() });
  });

  app.get('/api/admin/overview', requireUser, requireRole(ROLES.ADMIN), async (_req, res) => {
    const overview = await accountStore.getAdminOverview();
    res.json({ ...overview, catalogComponents: catalogData.components.length });
  });

  app.get('/api/favorites', requireUser, async (req, res) => {
    res.json({ favorites: await accountStore.listFavorites(req.user.id) });
  });

  app.put('/api/favorites/:componentId', requireUser, async (req, res) => {
    const componentId = req.params.componentId;
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(componentId)) return res.status(400).json({ error: 'Invalid component ID.' });
    await accountStore.addFavorite(req.user.id, componentId);
    res.status(204).end();
  });

  app.delete('/api/favorites/:componentId', requireUser, async (req, res) => {
    const componentId = req.params.componentId;
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(componentId)) return res.status(400).json({ error: 'Invalid component ID.' });
    await accountStore.removeFavorite(req.user.id, componentId);
    res.status(204).end();
  });

  app.get('/api/skills', requireUser, async (req, res) => {
    const skills = await accountStore.listSkills(req.user.id);
    res.json({ skills: skills.map(mapSkill) });
  });

  app.put('/api/skills', requireUser, async (req, res) => {
    const validation = validateSkillInput(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    const result = await accountStore.saveSkill(req.user.id, validation.value);
    if (result.error === 'limit') return res.status(409).json({ error: 'Keep up to 20 saved skills per account.' });
    res.json({ skill: mapSkill(result.skill) });
  });

  app.delete('/api/skills/:id', requireUser, async (req, res) => {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid skill ID.' });
    await accountStore.deleteSkill(req.user.id, req.params.id);
    res.status(204).end();
  });

  app.get('/api/ideas', requireUser, async (req, res) => {
    const ideas = await accountStore.listIdeas(req.user.id);
    res.json({ ideas: ideas.map(mapIdea) });
  });

  app.post('/api/ideas', requireUser, async (req, res) => {
    const validation = validateIdeaInput(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    const result = await accountStore.createIdea(req.user.id, validation.value);
    if (result.error === 'limit') return res.status(409).json({ error: 'Keep up to 50 ideas per account.' });
    if (result.error === 'duplicate') return res.status(409).json({ error: 'This idea is already saved.' });
    res.status(201).json({ idea: mapIdea(result.idea) });
  });

  app.delete('/api/ideas/:id', requireUser, async (req, res) => {
    if (!validRecordId(req.params.id)) return res.status(400).json({ error: 'Invalid idea ID.' });
    await accountStore.deleteIdea(req.user.id, req.params.id);
    res.status(204).end();
  });

  app.get('/api/analysis', requireUser, async (req, res) => {
    const jobs = await accountStore.listAnalysisJobs(req.user.id);
    res.json({ jobs: jobs.map(mapAnalysis) });
  });

  app.post('/api/generate-skill', requireUser, async (req, res) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (prompt.length < 20 || prompt.length > 3000) return res.status(400).json({ error: 'Describe the task in 20–3000 characters.' });

    const job = await accountStore.createAnalysisJob(req.user.id, 'Skill generation started.');
    let statusCode = 500;
    let payload = { error: 'Skill generation failed.' };
    const capturedHeaders = {};
    const capturedResponse = {
      setHeader(name, value) { capturedHeaders[name] = value; return this; },
      status(code) { statusCode = code; return this; },
      json(body) { payload = body; return this; },
    };

    try {
      await generateSkill(req, capturedResponse);
    } catch (error) {
      console.error('[alphacn] Skill generation failed:', error?.name || 'unknown error');
    }

    const succeeded = statusCode >= 200 && statusCode < 300;
    const update = {
      status: succeeded ? 'completed' : 'failed',
      message: succeeded ? 'Skill draft generated.' : (payload.error || 'Skill generation failed.'),
    };
    try {
      await accountStore.updateAnalysisJob(req.user.id, job.id, update);
    } catch (error) {
      console.error('[alphacn] Could not persist analysis status:', error?.name || 'unknown error');
    }
    res.status(statusCode).set(capturedHeaders).json(payload);
  });

  if (production) {
    const distPath = path.join(PROJECT_ROOT, 'dist');
    app.use(express.static(distPath, { index: false }));
    app.use((req, res) => {
      if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API route not found.' });
      if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(404).end();
      return res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.use((error, _req, res, _next) => {
    if (res.headersSent) return;
    if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large.' });
    if (error?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body must be valid JSON.' });
    console.error('[alphacn] Request failed:', error?.name || 'unknown error');
    res.status(500).json({ error: 'The server could not complete this request.' });
  });

  return app;
}

module.exports = { createApp };
