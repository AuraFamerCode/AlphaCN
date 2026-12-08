'use strict';

const path = require('node:path');
const express = require('express');
const generateSkill = require('./generate-skill.js');
const { store: defaultStore } = require('./store.js');
const {
  buildPaymentRequired,
  encodePaymentValue,
  getPaymentConfig,
  inspectPayment,
  isValidAddress,
  parsePaymentPayload,
  paymentStatus,
  readPaymentHeader,
  settlePayment,
  settlementPayload,
} = require('./x402.js');
const { ROLES, requireRole } = require('./authorization.js');
const localChain = require('./local-chain.js');
const { payForResource } = require('./x402-client.js');
const { mapAnalysis, mapIdea, mapListing, mapSkill, toPublicUser } = require('./serializers.js');
const { hashPassword, verifyPassword } = require('./auth.js');
const {
  validateEmailPassword,
  validRecordId,
  validateIdeaInput,
  validateListingInput,
  validateListingUpdate,
  validateRoleInput,
  validateSkillInput,
} = require('./validation.js');
const catalogData = require('../src/catalog-data.json');

const PROJECT_ROOT = path.join(__dirname, '..');
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const MAX_AUTH_ATTEMPTS = 10;
const PAYMENT_WINDOW_MS = 60 * 1000;
const MAX_PAYMENT_ATTEMPTS = 30;

function createApp({ production = false, store: accountStore = defaultStore, paymentConfig } = {}) {
  const app = express();
  const payments = paymentConfig || getPaymentConfig();
  const authAttempts = new Map();
  const paymentAttempts = new Map();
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
    res.json({
      configured: true,
      auth: 'email-password',
      storage: 'sqlite-prisma',
      adminConfigured: accountStore.isAdminConfigured(),
      roles: Object.values(ROLES),
      payments: paymentStatus(payments),
    });
  });

  app.get('/api/catalog', (_req, res) => {
    res.json({ components: catalogData.components });
  });

  // ---------------------------------------------------------------- demo chain
  // A simulated Ethereum + USDC ledger on this machine, for demos and tests.
  // Nothing here reaches a network or moves real funds. The whole section is
  // hidden unless the server runs with X402_CHAIN=local.

  const demoEnabled = () => payments.mode === 'simulated';

  function demoUnavailable(res) {
    return res.status(404).json({
      error: 'The local demo chain is off. Restart the server with X402_CHAIN=local, or run `npm run demo`.',
    });
  }

  app.get('/api/demo/chain', (_req, res) => {
    if (!demoEnabled()) return demoUnavailable(res);
    const chain = localChain.getLocalChain();
    return res.json({
      enabled: true,
      mode: payments.mode,
      payments: paymentStatus(payments),
      faucet: { defaultMicros: chain.defaultFaucetMicros, maxMicros: chain.maxFaucetMicros, defaultUsdc: localChain.formatUsdc(chain.defaultFaucetMicros) },
      ...chain.snapshot(),
    });
  });

  app.post('/api/demo/chain/wallets', (req, res) => {
    if (!demoEnabled()) return demoUnavailable(res);
    const chain = localChain.getLocalChain();
    const label = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 40) : '';
    const requested = req.body?.fundMicros === undefined ? chain.defaultFaucetMicros : Number(req.body.fundMicros);
    if (!Number.isFinite(requested) || requested < 0 || requested > chain.maxFaucetMicros) {
      return res.status(400).json({ error: `fundMicros must be between 0 and ${chain.maxFaucetMicros}.` });
    }
    const wallet = chain.createDemoWallet({ label: label || 'Demo wallet', fund: Math.trunc(requested) });
    return res.status(201).json({
      wallet: { address: wallet.address, balanceMicros: chain.balanceOf(wallet.address), balanceUsdc: localChain.formatUsdc(chain.balanceOf(wallet.address)) },
      chain: chain.snapshot(),
    });
  });

  app.post('/api/demo/chain/fund', (req, res) => {
    if (!demoEnabled()) return demoUnavailable(res);
    const chain = localChain.getLocalChain();
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    const micros = req.body?.micros === undefined ? chain.defaultFaucetMicros : Number(req.body.micros);
    const result = chain.fund(address, micros);
    if (result.error === 'invalid_address') return res.status(400).json({ error: 'Enter a 0x-prefixed 20-byte address.' });
    if (result.error === 'invalid_amount') return res.status(400).json({ error: 'micros must be a positive integer.' });
    if (result.error === 'amount_too_large') return res.status(400).json({ error: `The faucet sends at most ${localChain.formatUsdc(result.maxMicros)} USDC at a time.` });
    return res.json({ address: result.address, balanceMicros: result.balanceMicros, balanceUsdc: localChain.formatUsdc(result.balanceMicros), chain: chain.snapshot() });
  });

  // A signing oracle for demo wallets, so an external x402 client can build and
  // sign its own payload instead of using the one-click /api/demo/pay route.
  // Demo wallets hold no real funds and exist only in this file.
  app.post('/api/demo/chain/sign', (req, res) => {
    if (!demoEnabled()) return demoUnavailable(res);
    const chain = localChain.getLocalChain();
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    const authorization = req.body?.authorization;
    if (!localChain.isAddress(address)) return res.status(400).json({ error: 'Send a 0x-prefixed 20-byte address.' });
    if (!chain.hasWallet(address)) return res.status(404).json({ error: 'That address has no signing key on the demo chain.' });
    if (!authorization || typeof authorization !== 'object') return res.status(400).json({ error: 'Send an authorization object.' });
    if (String(authorization.from || '').toLowerCase() !== address.toLowerCase()) {
      return res.status(400).json({ error: 'authorization.from must match the signing address.' });
    }
    const signed = chain.sign({ address, authorization });
    if (signed.error) return res.status(404).json({ error: 'That address has no signing key on the demo chain.' });
    return res.json({ signature: signed.signature, address, network: chain.network });
  });

  app.post('/api/demo/chain/reset', (req, res) => {
    if (!demoEnabled()) return demoUnavailable(res);
    const chain = localChain.getLocalChain();
    return res.json({ reset: true, ...chain.reset() });
  });

  // One-click purchase with a wallet the demo chain signs for. This is the same
  // request an external x402 client makes; only the signer differs.
  app.post('/api/demo/pay', async (req, res) => {
    if (!demoEnabled()) return demoUnavailable(res);
    const chain = localChain.getLocalChain();
    const slug = typeof req.body?.slug === 'string' ? req.body.slug.trim() : '';
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    if (!slug) return res.status(400).json({ error: 'Choose a listing to pay for.' });
    if (!localChain.isAddress(address)) return res.status(400).json({ error: 'Choose a demo wallet first.' });
    if (!chain.hasWallet(address)) return res.status(400).json({ error: 'That address has no signing key on the demo chain. Create a demo wallet instead.' });

    const listing = await accountStore.getListingBySlug(slug);
    if (!listing) return res.status(404).json({ error: 'Skill listing not found.' });

    const authorization = req.get('authorization') || '';
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1] || '';
    const result = await payForResource({
      url: `${requestOrigin(req)}/api/marketplace/${encodeURIComponent(slug)}/content`,
      token,
      address,
      sign: (value) => chain.sign({ address, authorization: value }),
    });

    if (!result.paid) {
      return res.status(result.status === 200 ? 402 : result.status).json({
        error: result.error || 'The payment did not go through.',
        settlement: result.settlement || null,
        requirement: result.requirement || null,
        chain: chain.snapshot(),
      });
    }

    return res.json({
      paid: true,
      markdown: result.markdown,
      settlement: result.settlement,
      mode: result.mode,
      requirement: result.requirement,
      authorization: result.authorization,
      paymentHeader: result.paymentHeader,
      chain: chain.snapshot(),
    });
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

  app.patch('/api/admin/users/:id/role', requireUser, requireRole(ROLES.ADMIN), async (req, res) => {
    if (!validRecordId(req.params.id)) return res.status(400).json({ error: 'Invalid account ID.' });
    const validation = validateRoleInput(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });
    const result = await accountStore.setUserRole(req.user.id, req.params.id, validation.value.role);
    if (result.error === 'self') return res.status(409).json({ error: 'Choose another account; you cannot change your own role.' });
    if (result.error === 'missing') return res.status(404).json({ error: 'Account not found.' });
    return res.json({ user: result.user });
  });

  async function optionalUser(req) {
    const authorization = req.get('authorization') || '';
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) return null;
    return accountStore.getUserForToken(token);
  }

  function requestOrigin(req) {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
    const proto = String(req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http')).split(',')[0].trim();
    return `${proto}://${host}`;
  }

  function allowPaymentAttempt(req, res) {
    const now = Date.now();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const entry = paymentAttempts.get(ip);
    if (!entry || now - entry.startedAt >= PAYMENT_WINDOW_MS) {
      paymentAttempts.set(ip, { startedAt: now, count: 1 });
      return true;
    }
    entry.count += 1;
    if (entry.count > MAX_PAYMENT_ATTEMPTS) {
      res.setHeader('Retry-After', String(Math.ceil((PAYMENT_WINDOW_MS - (now - entry.startedAt)) / 1000)));
      res.status(429).json({ error: 'Too many payment attempts. Wait a minute, then try again.' });
      return false;
    }
    return true;
  }

  function sendPaymentRequired(res, challenge) {
    res.status(402);
    res.setHeader('PAYMENT-REQUIRED', encodePaymentValue(challenge));
    return res.json(challenge);
  }

  function sendPaymentFailure(res, { challenge, reason, payer = '' }) {
    const payment = settlementPayload({
      success: false,
      errorReason: reason,
      transaction: '',
      network: payments.network,
      payer,
    });
    res.status(402);
    res.setHeader('PAYMENT-REQUIRED', encodePaymentValue(challenge));
    res.setHeader('PAYMENT-RESPONSE', encodePaymentValue(payment));
    res.setHeader('X-PAYMENT-RESPONSE', encodePaymentValue(payment));
    return res.json({ ...challenge, error: `Payment was not accepted (${reason}).` });
  }

  function sendSkillContent(res, listing, { access, settlement } = {}) {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('X-AlphaCN-Skill', listing.slug);
    res.setHeader('X-AlphaCN-Access', access);
    if (settlement) {
      const payment = settlementPayload(settlement);
      res.setHeader('PAYMENT-RESPONSE', encodePaymentValue(payment));
      res.setHeader('X-PAYMENT-RESPONSE', encodePaymentValue(payment));
      res.setHeader('X-AlphaCN-Settlement', settlement.settlement || 'unknown');
      res.setHeader('X-AlphaCN-Transaction', settlement.transaction || '');
    }
    return res.send(`${String(listing.skillMarkdown).trim()}\n`);
  }

  app.get('/api/marketplace', async (req, res) => {
    const listings = await accountStore.listPublicListings({ query: typeof req.query.q === 'string' ? req.query.q : '' });
    res.json({ listings, payments: paymentStatus(payments) });
  });

  app.get('/api/marketplace/:slug', async (req, res) => {
    const listing = await accountStore.getListingBySlug(req.params.slug);
    if (!listing) return res.status(404).json({ error: 'Skill listing not found.' });

    const viewer = await optionalUser(req);
    const creator = Boolean(viewer && viewer.id === listing.creatorId);
    const admin = Boolean(viewer && viewer.role === ROLES.ADMIN);
    if (listing.status !== 'published' && !creator && !admin) return res.status(404).json({ error: 'Skill listing not found.' });

    const purchased = viewer ? await accountStore.hasPurchase(listing.id, viewer.id) : false;
    return res.json({
      listing: mapListing(listing),
      access: { free: listing.priceMicros === 0, purchased, creator, admin },
      payments: paymentStatus(payments),
    });
  });

  app.get('/api/marketplace/:slug/content', async (req, res) => {
    const listing = await accountStore.getListingBySlug(req.params.slug);
    if (!listing) return res.status(404).json({ error: 'Skill listing not found.' });

    const viewer = await optionalUser(req);
    const creator = Boolean(viewer && viewer.id === listing.creatorId);
    const admin = Boolean(viewer && viewer.role === ROLES.ADMIN);
    if (listing.status !== 'published' && !creator && !admin) return res.status(404).json({ error: 'Skill listing not found.' });

    if (listing.priceMicros === 0) return sendSkillContent(res, listing, { access: 'free' });
    if (creator || admin) return sendSkillContent(res, listing, { access: admin ? 'admin' : 'creator' });
    if (viewer && await accountStore.hasPurchase(listing.id, viewer.id)) {
      return sendSkillContent(res, listing, { access: 'purchased' });
    }

    const payTo = listing.payoutAddress || payments.payTo;
    if (!payments.enabled || !isValidAddress(payTo)) {
      return res.status(503).json({
        error: 'Purchases for this skill are not configured on this server. Set X402_PAY_TO, or let the creator add a payout address.',
        payments: paymentStatus(payments),
      });
    }

    const resourceUrl = `${requestOrigin(req)}/api/marketplace/${listing.slug}/content`;
    const challenge = buildPaymentRequired({
      priceMicros: listing.priceMicros,
      payTo,
      resourceUrl,
      description: `${listing.name} — a coding-agent skill by ${listing.creatorName}.`,
      config: payments,
    });
    const requirement = challenge.accepts[0];

    const rawPayment = readPaymentHeader(req.headers);
    if (!rawPayment) return sendPaymentRequired(res, challenge);
    if (!allowPaymentAttempt(req, res)) return undefined;

    const parsed = parsePaymentPayload(rawPayment);
    if (parsed.error) return sendPaymentFailure(res, { challenge, reason: parsed.error, payer: '' });

    const inspection = inspectPayment(parsed.value, requirement);
    if (inspection.error) {
      return sendPaymentFailure(res, {
        challenge,
        reason: inspection.error,
        payer: parsed.value.authorization.from,
      });
    }

    const reservation = await accountStore.reservePayment({
      listingId: listing.id,
      network: requirement.network,
      nonce: inspection.value.nonce,
      payer: inspection.value.payer,
      amountMicros: Number(requirement.amount),
    });
    if (reservation.error === 'replay') {
      return sendPaymentFailure(res, {
        challenge,
        reason: 'invalid_exact_evm_payload_authorization_nonce_used',
        payer: inspection.value.payer,
      });
    }

    let settlement;
    try {
      settlement = await settlePayment({
        payload: parsed.value.payload,
        requirement,
        config: payments,
        payer: inspection.value.payer,
      });
    } catch (error) {
      await accountStore.failPayment(reservation.payment.id);
      console.error('[alphacn] x402 settlement failed:', error?.name || 'unknown error');
      return sendPaymentFailure(res, {
        challenge,
        reason: 'unexpected_settle_error',
        payer: inspection.value.payer,
      });
    }

    if (!settlement.success) {
      await accountStore.failPayment(reservation.payment.id);
      return sendPaymentFailure(res, {
        challenge,
        reason: settlement.errorReason,
        payer: settlement.payer,
      });
    }

    await accountStore.completePayment(reservation.payment.id, settlement);
    await accountStore.recordPurchase({
      listingId: listing.id,
      buyerId: viewer?.id ?? null,
      payerAddress: settlement.payer,
      amountMicros: Number(requirement.amount),
      network: requirement.network,
      transaction: settlement.transaction,
    });
    return sendSkillContent(res, listing, { access: 'paid', settlement });
  });

  app.post('/api/marketplace/listings', requireUser, requireRole(ROLES.CREATOR, ROLES.ADMIN), async (req, res) => {
    const validation = validateListingInput(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });

    const result = await accountStore.publishListing(req.user.id, validation.value, { platformPayTo: payments.payTo });
    if (result.error === 'skill_missing') return res.status(404).json({ error: 'Save this skill to your workspace before publishing it.' });
    if (result.error === 'limit') return res.status(409).json({ error: 'Keep up to 20 published listings per creator.' });
    if (result.error === 'payee_missing') return res.status(400).json({ error: 'Add a creator payout address, or configure X402_PAY_TO on the server, before publishing a paid skill.' });
    return res.status(201).json({ listing: result.listing });
  });

  app.patch('/api/marketplace/listings/:id', requireUser, requireRole(ROLES.CREATOR, ROLES.ADMIN), async (req, res) => {
    if (!validRecordId(req.params.id)) return res.status(400).json({ error: 'Invalid listing ID.' });
    const validation = validateListingUpdate(req.body);
    if (validation.error) return res.status(400).json({ error: validation.error });

    const result = await accountStore.updateListing(req.user, req.params.id, validation.value, { platformPayTo: payments.payTo });
    if (result.error === 'missing') return res.status(404).json({ error: 'Listing not found.' });
    if (result.error === 'forbidden') return res.status(403).json({ error: 'This listing belongs to another creator.' });
    if (result.error === 'payee_missing') return res.status(400).json({ error: 'Add a creator payout address, or configure X402_PAY_TO on the server, before pricing this skill.' });
    return res.json({ listing: result.listing });
  });

  app.delete('/api/marketplace/listings/:id', requireUser, requireRole(ROLES.CREATOR, ROLES.ADMIN), async (req, res) => {
    if (!validRecordId(req.params.id)) return res.status(400).json({ error: 'Invalid listing ID.' });
    const result = await accountStore.archiveListing(req.user, req.params.id);
    if (result.error === 'missing') return res.status(404).json({ error: 'Listing not found.' });
    if (result.error === 'forbidden') return res.status(403).json({ error: 'This listing belongs to another creator.' });
    return res.status(204).end();
  });

  app.get('/api/creator/overview', requireUser, requireRole(ROLES.CREATOR, ROLES.ADMIN), async (req, res) => {
    res.json(await accountStore.getCreatorOverview(req.user.id));
  });

  app.get('/api/purchases', requireUser, async (req, res) => {
    res.json({ purchases: await accountStore.listPurchases(req.user.id) });
  });

  app.post('/api/roles/creator', requireUser, async (req, res) => {
    const user = await accountStore.upgradeToCreator(req.user.id);
    if (!user) return res.status(404).json({ error: 'Account not found.' });
    return res.json({ user });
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
