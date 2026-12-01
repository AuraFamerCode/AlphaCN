'use strict';

const path = require('node:path');
const express = require('express');
const generateSkill = require('./generate-skill.js');
const { createPublicClient, createUserClient, getSupabaseConfig } = require('./config.js');
const { sendDatabaseError } = require('./database-errors.js');
const { mapAnalysis, mapIdea, mapSkill } = require('./serializers.js');
const {
  MAX_IDEAS_PER_USER,
  MAX_SKILLS_PER_USER,
  validRecordId,
  validateIdeaInput,
  validateSkillInput,
} = require('./validation.js');

const PROJECT_ROOT = path.join(__dirname, '..');

function createApp({ production = false } = {}) {
  const app = express();
  const publicConfig = getSupabaseConfig();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(express.json({ limit: '140kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, databaseConfigured: Boolean(publicConfig) });
  });

  app.get('/api/config', (_req, res) => {
    if (!publicConfig) return res.json({ configured: false });
    res.json({ configured: true, supabaseUrl: publicConfig.url, supabaseAnonKey: publicConfig.anonKey });
  });

  app.get('/api/catalog', async (_req, res) => {
    if (!publicConfig) return res.status(503).json({ error: 'Shared catalog is not configured.' });
    const { data, error } = await createPublicClient(publicConfig)
      .from('catalog_components')
      .select('id,name,category,description,author,initials,downloads,likes,updated,kind,type,tag')
      .order('id', { ascending: true });
    if (error) return sendDatabaseError(res, error);
    res.json({ components: data || [] });
  });

  async function requireUser(req, res, next) {
    if (!publicConfig) return res.status(503).json({ error: 'Account services are not configured.' });
    const authorization = req.get('authorization') || '';
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return res.status(401).json({ error: 'Sign in to continue.' });

    const authClient = createPublicClient(publicConfig);
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data?.user) return res.status(401).json({ error: 'Your session has expired. Sign in again.' });
    req.user = data.user;
    req.db = createUserClient(publicConfig, token);
    next();
  }

  app.get('/api/favorites', requireUser, async (req, res) => {
    const { data, error } = await req.db.from('user_favorites').select('component_id').order('created_at');
    if (error) return sendDatabaseError(res, error);
    res.json({ favorites: (data || []).map((row) => row.component_id) });
  });

  app.put('/api/favorites/:componentId', requireUser, async (req, res) => {
    const componentId = req.params.componentId;
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(componentId)) return res.status(400).json({ error: 'Invalid component ID.' });
    const { error } = await req.db.from('user_favorites').insert({ user_id: req.user.id, component_id: componentId });
    if (error && error.code !== '23505') return sendDatabaseError(res, error);
    res.status(204).end();
  });

  app.delete('/api/favorites/:componentId', requireUser, async (req, res) => {
    const componentId = req.params.componentId;
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(componentId)) return res.status(400).json({ error: 'Invalid component ID.' });
    const { error } = await req.db.from('user_favorites').delete().eq('user_id', req.user.id).eq('component_id', componentId);
    if (error) return sendDatabaseError(res, error);
    res.status(204).end();
  });

  app.get('/api/skills', requireUser, async (req, res) => {
    const { data, error } = await req.db.from('saved_skills').select('id,name,markdown,saved_at').order('saved_at', { ascending: false }).limit(MAX_SKILLS_PER_USER);
    if (error) return sendDatabaseError(res, error);
    res.json({ skills: (data || []).map(mapSkill) });
  });

  app.put('/api/skills', requireUser, async (req, res) => {
    const validation = validateSkillInput(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    const skill = validation.value;
    const { data: existing, error: lookupError } = await req.db.from('saved_skills').select('id').eq('user_id', req.user.id).eq('id', skill.id).maybeSingle();
    if (lookupError) return sendDatabaseError(res, lookupError);
    if (!existing) {
      const { count, error: countError } = await req.db.from('saved_skills').select('id', { count: 'exact', head: true }).eq('user_id', req.user.id);
      if (countError) return sendDatabaseError(res, countError);
      if (count >= MAX_SKILLS_PER_USER) return res.status(409).json({ error: `Keep up to ${MAX_SKILLS_PER_USER} saved skills per account.` });
    }
    const { data, error } = await req.db.from('saved_skills').upsert({
      user_id: req.user.id,
      id: skill.id,
      name: skill.name,
      markdown: skill.markdown,
      saved_at: new Date().toISOString(),
    }, { onConflict: 'user_id,id' }).select('id,name,markdown,saved_at').single();
    if (error) return sendDatabaseError(res, error);
    res.status(200).json({ skill: mapSkill(data) });
  });

  app.delete('/api/skills/:id', requireUser, async (req, res) => {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid skill ID.' });
    const { error } = await req.db.from('saved_skills').delete().eq('user_id', req.user.id).eq('id', req.params.id);
    if (error) return sendDatabaseError(res, error);
    res.status(204).end();
  });

  app.get('/api/ideas', requireUser, async (req, res) => {
    const { data, error } = await req.db.from('component_ideas').select('id,name,url,created_at').order('created_at', { ascending: false }).limit(MAX_IDEAS_PER_USER);
    if (error) return sendDatabaseError(res, error);
    res.json({ ideas: (data || []).map(mapIdea) });
  });

  app.post('/api/ideas', requireUser, async (req, res) => {
    const validation = validateIdeaInput(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    const { data: existing, error: lookupError } = await req.db.from('component_ideas').select('id').eq('user_id', req.user.id);
    if (lookupError) return sendDatabaseError(res, lookupError);
    if ((existing || []).length >= MAX_IDEAS_PER_USER) return res.status(409).json({ error: `Keep up to ${MAX_IDEAS_PER_USER} ideas per account.` });

    const { data, error } = await req.db.from('component_ideas').insert({
      user_id: req.user.id,
      ...validation.value,
    }).select('id,name,url,created_at').single();
    if (error) return sendDatabaseError(res, error);
    res.status(201).json({ idea: mapIdea(data) });
  });

  app.delete('/api/ideas/:id', requireUser, async (req, res) => {
    if (!validRecordId(req.params.id)) return res.status(400).json({ error: 'Invalid idea ID.' });
    const { error } = await req.db.from('component_ideas').delete().eq('user_id', req.user.id).eq('id', req.params.id);
    if (error) return sendDatabaseError(res, error);
    res.status(204).end();
  });

  app.get('/api/analysis', requireUser, async (req, res) => {
    const { data, error } = await req.db.from('analysis_jobs')
      .select('id,job_type,status,message,created_at,updated_at')
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) return sendDatabaseError(res, error);
    res.json({ jobs: (data || []).map(mapAnalysis) });
  });

  app.post('/api/generate-skill', requireUser, async (req, res) => {
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (prompt.length < 20 || prompt.length > 3000) return res.status(400).json({ error: 'Describe the task in 20–3000 characters.' });

    const { data: job, error: createError } = await req.db.from('analysis_jobs').insert({
      user_id: req.user.id,
      job_type: 'skill_generation',
      status: 'running',
      message: 'Skill generation started.',
    }).select('id').single();
    if (createError) return sendDatabaseError(res, createError);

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
      updated_at: new Date().toISOString(),
    };
    const { error: updateError } = await req.db.from('analysis_jobs').update(update).eq('user_id', req.user.id).eq('id', job.id);
    if (updateError) console.error('[alphacn] Could not persist analysis status:', updateError.code || updateError.name || 'unknown error');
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