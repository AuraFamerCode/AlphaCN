'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const express = require('express');
const { createClient } = require('@supabase/supabase-js');
const { WebSocket, WebSocketServer } = require('ws');
const generateSkill = require('./server/generate-skill.js');

const ROOT = __dirname;
const MAX_SKILLS_PER_USER = 20;
const MAX_IDEAS_PER_USER = 50;
const MAX_MARKDOWN_LENGTH = 120_000;

function loadLocalEnvironment() {
  const envPath = path.join(ROOT, '.env.local');
  if (!fs.existsSync(envPath)) return;

  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }
    process.env[match[1]] = value;
  }
}

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey) return null;

  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol)) return null;
    if (parsed.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) return null;
    return { url: parsed.origin, anonKey };
  } catch {
    return null;
  }
}

function createPublicClient(config) {
  return createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function createUserClient(config, accessToken) {
  return createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

function validateSkillInput(body) {
  const id = typeof body?.id === 'string' ? body.id.trim() : '';
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const markdown = typeof body?.markdown === 'string' ? body.markdown.trim() : '';
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(id)) return { error: 'Use a valid skill ID.' };
  if (!name || name.length > 120) return { error: 'Skill name must be between 1 and 120 characters.' };
  if (!markdown || markdown.length > MAX_MARKDOWN_LENGTH) return { error: 'Skill content must be between 1 and 120,000 characters.' };
  return { value: { id, name, markdown } };
}

function validateIdeaInput(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const url = typeof body?.url === 'string' ? body.url.trim() : '';
  if (name.length < 2 || name.length > 80) return { error: 'Idea name must be between 2 and 80 characters.' };
  if (url.length > 2048) return { error: 'Repository URL is too long.' };
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('unsupported protocol');
  } catch {
    return { error: 'Enter a valid HTTP or HTTPS repository URL.' };
  }
  return { value: { name, url } };
}

function validRecordId(id) {
  return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id);
}

function sendDatabaseError(res, error) {
  console.error('[alphacn] Supabase request failed:', error?.code || error?.name || 'unknown error');
  if (error?.code === '23505') return res.status(409).json({ error: 'That record already exists.' });
  if (error?.code === '23503') return res.status(400).json({ error: 'The selected catalog item does not exist.' });
  return res.status(502).json({ error: 'The database request failed. Check that the Supabase migration has been applied.' });
}

function mapSkill(row) {
  return { id: row.id, name: row.name, markdown: row.markdown, savedAt: row.saved_at };
}

function mapIdea(row) {
  return { id: row.id, name: row.name, url: row.url, createdAt: row.created_at };
}

function mapAnalysis(row) {
  return {
    id: row.id,
    kind: row.job_type,
    status: row.status,
    message: row.message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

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
    req.accessToken = token;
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
    const distPath = path.join(ROOT, 'dist');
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
    if (error instanceof SyntaxError) return res.status(400).json({ error: 'Request body must be valid JSON.' });
    console.error('[alphacn] Request failed:', error?.name || 'unknown error');
    res.status(500).json({ error: 'The server could not complete this request.' });
  });

  return app;
}

function sameOrigin(origin, request) {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const forwardedHost = String(request.headers['x-forwarded-host'] || request.headers.host || '').split(',')[0].trim();
    const forwardedProto = String(request.headers['x-forwarded-proto'] || (request.socket.encrypted ? 'https' : 'http')).split(',')[0].trim();
    return parsed.origin === `${forwardedProto}://${forwardedHost}`;
  } catch {
    return false;
  }
}

function attachWebSocket(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (pathname !== '/ws') return;
    if (!sameOrigin(request.headers.origin, request)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (websocket) => wss.emit('connection', websocket, request));
  });

  wss.on('connection', (websocket) => {
    let authenticated = false;
    let channel = null;
    let realtimeClient = null;
    let authTimer = setTimeout(() => websocket.close(4408, 'Authentication timed out'), 5000);

    const send = (message) => {
      if (websocket.readyState === WebSocket.OPEN) websocket.send(JSON.stringify(message));
    };

    websocket.on('message', async (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        websocket.close(4400, 'Invalid message');
        return;
      }

      if (!authenticated) {
        if (message?.type !== 'auth' || typeof message.accessToken !== 'string' || message.accessToken.length > 8192) {
          websocket.close(4401, 'Authentication required');
          return;
        }
        const config = getSupabaseConfig();
        if (!config) {
          websocket.close(1011, 'Account services are not configured');
          return;
        }
        const authClient = createPublicClient(config);
        const { data, error } = await authClient.auth.getUser(message.accessToken);
        if (error || !data?.user) {
          websocket.close(4401, 'Session expired');
          return;
        }
        authenticated = true;
        clearTimeout(authTimer);
        authTimer = null;

        realtimeClient = createUserClient(config, message.accessToken);
        await realtimeClient.realtime.setAuth(message.accessToken);
        channel = realtimeClient.channel(`alphacn-analysis-${data.user.id}-${crypto.randomUUID()}`)
          .on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: 'analysis_jobs',
            filter: `user_id=eq.${data.user.id}`,
          }, (payload) => {
            const row = payload.new && Object.keys(payload.new).length ? payload.new : payload.old;
            if (!row || row.user_id !== data.user.id) return;
            send({ type: 'analysis.update', job: mapAnalysis(row) });
          })
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') send({ type: 'ready' });
            if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') send({ type: 'connection.error', message: 'Live updates are temporarily unavailable.' });
          });
        return;
      }

      if (message?.type === 'ping') send({ type: 'pong' });
      else websocket.close(4400, 'Unsupported message');
    });

    websocket.on('close', () => {
      if (authTimer) clearTimeout(authTimer);
      if (channel && realtimeClient) realtimeClient.removeChannel(channel).catch(() => {});
    });
    websocket.on('error', () => {
      if (channel && realtimeClient) realtimeClient.removeChannel(channel).catch(() => {});
    });
  });

  return wss;
}

async function start() {
  loadLocalEnvironment();
  const production = process.env.NODE_ENV === 'production' || process.argv.includes('--production');
  const app = createApp({ production });
  const server = http.createServer(app);
  let vite;

  if (!production) {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({
      configFile: path.join(ROOT, 'vite.config.mjs'),
      appType: 'spa',
      server: { middlewareMode: true, hmr: { server } },
    });
    app.use(vite.middlewares);
  }

  const websocketServer = attachWebSocket(server);
  const portArg = process.argv.indexOf('--port');
  const port = Number(process.env.PORT || (portArg >= 0 ? process.argv[portArg + 1] : '') || 5178);
  const host = process.env.HOST || '0.0.0.0';
  server.listen(port, host, () => {
    console.log(`AlphaCN ${production ? 'server' : 'development server'} listening on ${host}:${port}`);
  });

  const shutdown = () => {
    websocketServer.close();
    server.close(async () => {
      if (vite) await vite.close();
      process.exit(0);
    });
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

if (require.main === module) {
  start().catch((error) => {
    console.error('[alphacn] Server startup failed:', error?.message || 'unknown error');
    process.exitCode = 1;
  });
}

module.exports = { createApp, getSupabaseConfig, validateIdeaInput, validateSkillInput, validRecordId };