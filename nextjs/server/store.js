'use strict';

const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const { PrismaClient } = require('@prisma/client');
const { createSessionToken, hashPassword, hashSessionToken } = require('./auth.js');
const { ROLES } = require('./authorization.js');
const { getAdminConfig, getDataFilePath, getDatabaseUrl } = require('./config.js');
const { formatUsdc, mapListing, mapPurchase, toPublicUser } = require('./serializers.js');

const STORE_VERSION = 1;
const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_SKILLS_PER_USER = 20;
const MAX_IDEAS_PER_USER = 50;
const MAX_LISTINGS_PER_CREATOR = 20;

function mapLegacyRole(role) {
  return role === ROLES.ADMIN || role === ROLES.CREATOR ? role : ROLES.BUYER;
}

function slugify(value) {
  const slug = String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'skill';
}

async function availableSlug(database, name) {
  const base = slugify(name);
  let candidate = base;
  for (let suffix = 2; suffix < 50; suffix += 1) {
    const existing = await database.listing.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing) return candidate;
    candidate = `${base}-${suffix}`;
  }
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

function isLegacyState(value) {
  return Boolean(value && value.version === STORE_VERSION &&
    ['users', 'sessions', 'favorites', 'skills', 'ideas', 'analysisJobs'].every((key) => Array.isArray(value[key])));
}

function asDate(value, label) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Legacy account data contains an invalid ${label} timestamp.`);
  return date;
}

function publicSkill(skill) {
  const { userId: _userId, ...result } = skill;
  return result;
}

function publicIdea(idea) {
  const { userId: _userId, nameKey: _nameKey, urlKey: _urlKey, ...result } = idea;
  return result;
}

function publicJob(job) {
  const { userId: _userId, ...result } = job;
  return result;
}

async function importLegacyData(database, legacyFilePath) {
  if (!legacyFilePath) return false;

  let content;
  try {
    content = await fs.readFile(legacyFilePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }

  let state;
  try {
    state = JSON.parse(content);
  } catch {
    throw new Error(`Could not parse legacy account data at ${legacyFilePath}.`);
  }
  if (!isLegacyState(state)) throw new Error(`Legacy account data at ${legacyFilePath} has an unsupported format.`);
  if (await database.user.count() > 0) return false;

  await database.$transaction(async (transaction) => {
    if (await transaction.user.count() > 0) return;

    await transaction.user.createMany({ data: state.users.map((user) => ({
      id: user.id,
      email: user.email,
      role: mapLegacyRole(user.role),
      passwordHash: user.passwordHash,
      createdAt: asDate(user.createdAt, 'user creation'),
    })) });
    await transaction.session.createMany({ data: state.sessions.map((session) => ({
      tokenHash: session.tokenHash,
      userId: session.userId,
      expiresAt: asDate(session.expiresAt, 'session expiration'),
    })) });
    await transaction.favorite.createMany({ data: state.favorites.map((favorite) => ({
      userId: favorite.userId,
      componentId: favorite.componentId,
      createdAt: asDate(favorite.createdAt, 'favorite creation'),
    })) });
    await transaction.skill.createMany({ data: state.skills.map((skill) => ({
      userId: skill.userId,
      id: skill.id,
      name: skill.name,
      markdown: skill.markdown,
      savedAt: asDate(skill.savedAt, 'skill save'),
    })) });
    await transaction.idea.createMany({ data: state.ideas.map((idea) => ({
      id: idea.id,
      userId: idea.userId,
      name: idea.name,
      url: idea.url,
      nameKey: idea.name.toLowerCase(),
      urlKey: idea.url.toLowerCase(),
      createdAt: asDate(idea.createdAt, 'idea creation'),
    })) });
    await transaction.analysisJob.createMany({ data: state.analysisJobs.map((job) => ({
      id: job.id,
      userId: job.userId,
      kind: job.kind,
      status: job.status,
      message: job.message,
      createdAt: asDate(job.createdAt, 'analysis job creation'),
      updatedAt: asDate(job.updatedAt, 'analysis job update'),
    })) });
  });
  return true;
}

function createStore(options = {}) {
  let client;
  let initialization;
  const events = new EventEmitter();
  const databaseUrl = () => getDatabaseUrl(options);
  const legacyFilePath = options.legacyDataFilePath !== undefined
    ? getDataFilePath(options)
    : options.filePath === undefined && options.databaseUrl === undefined
      ? getDataFilePath(options)
      : null;

  function database() {
    if (!client) {
      client = new PrismaClient({ datasources: { db: { url: databaseUrl() } } });
    }
    return client;
  }

  async function loadState() {
    const db = database();
    await db.$connect();
    await importLegacyData(db, legacyFilePath);

    const admin = getAdminConfig(options);
    if (admin.password) {
      if (admin.password.length < 8 || admin.password.length > 128) {
        throw new Error('ADMIN_PASSWORD must be between 8 and 128 characters.');
      }
      const passwordHash = await hashPassword(admin.password);
      await db.user.upsert({
        where: { email: admin.email },
        update: { role: ROLES.ADMIN, passwordHash },
        create: {
          id: crypto.randomUUID(),
          email: admin.email,
          role: ROLES.ADMIN,
          passwordHash,
        },
      });
    }
  }

  function initialize() {
    if (!initialization) {
      initialization = loadState().catch((error) => {
        initialization = null;
        throw error;
      });
    }
    return initialization;
  }

  async function ready() {
    await initialize();
    return database();
  }

  return {
    events,
    getDatabaseUrl: databaseUrl,
    initialize,
    async close() {
      if (client) await client.$disconnect();
    },
    async healthCheck() {
      const db = await ready();
      await db.$queryRawUnsafe('SELECT 1');
      return true;
    },
    getAdminEmail() {
      return getAdminConfig(options).email;
    },
    isAdminConfigured() {
      return Boolean(getAdminConfig(options).password);
    },
    async createUser(user) {
      const db = await ready();
      try {
        const created = await db.user.create({
          data: { email: user.email, role: ROLES.BUYER, passwordHash: user.passwordHash },
        });
        return toPublicUser(created);
      } catch (error) {
        if (error.code === 'P2002') {
          const duplicate = new Error('An account with this email already exists.');
          duplicate.code = 'EMAIL_TAKEN';
          throw duplicate;
        }
        throw error;
      }
    },
    async findUserByEmail(email) {
      const db = await ready();
      return db.user.findUnique({ where: { email } });
    },
    async createSession(userId) {
      const db = await ready();
      const token = createSessionToken();
      const now = new Date();
      await db.$transaction([
        db.session.deleteMany({ where: { expiresAt: { lte: now } } }),
        db.session.create({
          data: {
            tokenHash: hashSessionToken(token),
            userId,
            expiresAt: new Date(now.getTime() + SESSION_LIFETIME_MS),
          },
        }),
      ]);
      return token;
    },
    async getUserForToken(token) {
      if (typeof token !== 'string' || token.length > 256) return null;
      const db = await ready();
      const session = await db.session.findUnique({
        where: { tokenHash: hashSessionToken(token) },
        include: { user: true },
      });
      return session && session.expiresAt.getTime() > Date.now() ? toPublicUser(session.user) : null;
    },
    async revokeSession(token) {
      if (typeof token !== 'string') return;
      const db = await ready();
      await db.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
    },
    async updatePassword(userId, passwordHash) {
      const db = await ready();
      return db.$transaction(async (transaction) => {
        const result = await transaction.user.updateMany({ where: { id: userId }, data: { passwordHash } });
        if (!result.count) return false;
        await transaction.session.deleteMany({ where: { userId } });
        return true;
      });
    },
    async listUsers() {
      const db = await ready();
      const users = await db.user.findMany({ orderBy: { email: 'asc' } });
      return users.map(toPublicUser);
    },
    async getAdminOverview() {
      const db = await ready();
      const now = new Date();
      const [userRows, activeSessions, favorites, skills, ideas, analysisJobs, runningJobs, recentJobs, listings, purchases, grossVolume, recentSales] = await Promise.all([
        db.user.findMany({
          orderBy: { email: 'asc' },
          select: {
            id: true,
            email: true,
            role: true,
            createdAt: true,
            _count: { select: { favorites: true, skills: true, ideas: true, analysisJobs: true, listings: true, purchases: true } },
          },
        }),
        db.session.count({ where: { expiresAt: { gt: now } } }),
        db.favorite.count(),
        db.skill.count(),
        db.idea.count(),
        db.analysisJob.count(),
        db.analysisJob.count({ where: { status: 'running' } }),
        db.analysisJob.findMany({
          orderBy: { updatedAt: 'desc' },
          take: 10,
          include: { user: { select: { email: true } } },
        }),
        db.listing.count(),
        db.purchase.count(),
        db.purchase.aggregate({ _sum: { amountMicros: true } }),
        db.purchase.findMany({
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: { listing: { select: { name: true, slug: true, creator: { select: { email: true } } } } },
        }),
      ]);

      const users = userRows.map((user) => ({
        id: user.id,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
        favoriteCount: user._count.favorites,
        skillCount: user._count.skills,
        ideaCount: user._count.ideas,
        analysisJobCount: user._count.analysisJobs,
        listingCount: user._count.listings,
        purchaseCount: user._count.purchases,
      }));
      return {
        generatedAt: now.toISOString(),
        totals: {
          users: userRows.length,
          activeSessions,
          favorites,
          skills,
          ideas,
          analysisJobs,
          runningJobs,
          listings,
          purchases,
          grossVolumeMicros: grossVolume._sum.amountMicros || 0,
        },
        users,
        recentAnalysisJobs: recentJobs.map((job) => {
          const { userId: _userId, user, ...publicJobFields } = job;
          return { ...publicJobFields, email: user.email };
        }),
        recentSales: recentSales.map((purchase) => ({
          id: purchase.id,
          listingName: purchase.listing.name,
          listingSlug: purchase.listing.slug,
          creatorEmail: purchase.listing.creator.email,
          amountMicros: purchase.amountMicros,
          amountUsdc: formatUsdc(purchase.amountMicros),
          network: purchase.network,
          createdAt: purchase.createdAt,
        })),
      };
    },
    async listPublicListings({ query = '' } = {}) {
      const db = await ready();
      const term = String(query).trim().slice(0, 120);
      const listings = await db.listing.findMany({
        where: {
          status: 'published',
          ...(term ? {
            OR: [
              { name: { contains: term } },
              { summary: { contains: term } },
              { creatorName: { contains: term } },
              { category: { contains: term } },
            ],
          } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 60,
        include: { _count: { select: { purchases: true } } },
      });
      return listings.map((listing) => mapListing(listing, { salesCount: listing._count.purchases }));
    },
    async getListingBySlug(slug) {
      if (typeof slug !== 'string' || !slug) return null;
      const db = await ready();
      return db.listing.findUnique({ where: { slug } });
    },
    async publishListing(creatorId, input, { platformPayTo = '' } = {}) {
      const db = await ready();
      const payoutAddress = input.payoutAddress || platformPayTo || '';
      if (input.priceMicros > 0 && !payoutAddress) return { error: 'payee_missing' };

      const skill = await db.skill.findUnique({ where: { userId_id: { userId: creatorId, id: input.skillId } } });
      if (!skill) return { error: 'skill_missing' };

      return db.$transaction(async (transaction) => {
        const published = await transaction.listing.count({ where: { creatorId, status: 'published' } });
        if (published >= MAX_LISTINGS_PER_CREATOR) return { error: 'limit' };
        const created = await transaction.listing.create({
          data: {
            creatorId,
            slug: await availableSlug(transaction, input.name),
            name: input.name,
            summary: input.summary,
            category: input.category,
            priceMicros: input.priceMicros,
            payoutAddress: input.payoutAddress || null,
            creatorName: input.creatorName,
            skillMarkdown: skill.markdown,
            status: 'published',
          },
        });
        return { listing: mapListing(created, { salesCount: 0 }) };
      });
    },
    async updateListing(actor, id, input, { platformPayTo = '' } = {}) {
      const db = await ready();
      const listing = await db.listing.findUnique({ where: { id } });
      if (!listing) return { error: 'missing' };
      if (listing.creatorId !== actor.id && actor.role !== ROLES.ADMIN) return { error: 'forbidden' };

      const priceMicros = input.priceMicros === undefined ? listing.priceMicros : input.priceMicros;
      const payoutAddress = input.payoutAddress === undefined ? listing.payoutAddress : input.payoutAddress || null;
      if (priceMicros > 0 && !payoutAddress && !platformPayTo) return { error: 'payee_missing' };

      const updated = await db.listing.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.summary !== undefined ? { summary: input.summary } : {}),
          ...(input.category !== undefined ? { category: input.category } : {}),
          ...(input.creatorName !== undefined ? { creatorName: input.creatorName } : {}),
          ...(input.priceMicros !== undefined ? { priceMicros } : {}),
          ...(input.payoutAddress !== undefined ? { payoutAddress } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
      });
      return { listing: mapListing(updated) };
    },
    async archiveListing(actor, id) {
      const db = await ready();
      const listing = await db.listing.findUnique({ where: { id }, select: { id: true, creatorId: true } });
      if (!listing) return { error: 'missing' };
      if (listing.creatorId !== actor.id && actor.role !== ROLES.ADMIN) return { error: 'forbidden' };
      await db.listing.update({ where: { id: listing.id }, data: { status: 'archived' } });
      return { ok: true };
    },
    async getCreatorOverview(creatorId) {
      const db = await ready();
      const [rows, aggregate, buyers, recent] = await Promise.all([
        db.listing.findMany({
          where: { creatorId },
          orderBy: { createdAt: 'desc' },
          include: { _count: { select: { purchases: true } } },
        }),
        db.purchase.aggregate({ where: { listing: { creatorId } }, _sum: { amountMicros: true }, _count: { _all: true } }),
        db.purchase.groupBy({ by: ['buyerId'], where: { listing: { creatorId }, buyerId: { not: null } } }),
        db.purchase.findMany({
          where: { listing: { creatorId } },
          orderBy: { createdAt: 'desc' },
          take: 10,
          include: { listing: { select: { slug: true, name: true } } },
        }),
      ]);

      const grossMicros = aggregate._sum.amountMicros || 0;
      return {
        listings: rows.map((listing) => mapListing(listing, { salesCount: listing._count.purchases })),
        totals: {
          listings: rows.length,
          published: rows.filter((listing) => listing.status === 'published').length,
          sales: aggregate._count._all,
          buyers: buyers.length,
          grossMicros,
          grossUsdc: formatUsdc(grossMicros),
        },
        recentSales: recent.map((purchase) => ({
          id: purchase.id,
          listingSlug: purchase.listing.slug,
          listingName: purchase.listing.name,
          amountMicros: purchase.amountMicros,
          amountUsdc: formatUsdc(purchase.amountMicros),
          network: purchase.network,
          transaction: purchase.transaction || null,
          createdAt: purchase.createdAt,
        })),
      };
    },
    async listPurchases(buyerId) {
      const db = await ready();
      const purchases = await db.purchase.findMany({
        where: { buyerId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { listing: true },
      });
      return purchases.map(mapPurchase);
    },
    async hasPurchase(listingId, buyerId) {
      if (!buyerId) return false;
      const db = await ready();
      const purchase = await db.purchase.findFirst({ where: { listingId, buyerId }, select: { id: true } });
      return Boolean(purchase);
    },
    async recordPurchase({ listingId, buyerId = null, payerAddress = null, amountMicros, network, transaction = null }) {
      const db = await ready();
      if (buyerId) {
        const existing = await db.purchase.findFirst({ where: { listingId, buyerId } });
        if (existing) return existing;
      }
      return db.purchase.create({
        data: { listingId, buyerId, payerAddress, amountMicros, network, transaction },
      });
    },
    async reservePayment({ listingId, network, nonce, payer, amountMicros }) {
      const db = await ready();
      try {
        const payment = await db.payment.create({
          data: { listingId, network, nonce, payer, amountMicros, status: 'pending' },
        });
        return { payment };
      } catch (error) {
        if (error.code === 'P2002') return { error: 'replay' };
        throw error;
      }
    },
    async completePayment(id, settlement) {
      const db = await ready();
      return db.payment.update({
        where: { id },
        data: {
          status: 'settled',
          transaction: settlement.transaction || null,
          settlement: settlement.settlement || null,
          settledAt: new Date(),
        },
      });
    },
    async failPayment(id) {
      const db = await ready();
      await db.payment.deleteMany({ where: { id, status: 'pending' } });
    },
    async upgradeToCreator(userId) {
      const db = await ready();
      const user = await db.user.findUnique({ where: { id: userId } });
      if (!user) return null;
      if (user.role !== ROLES.BUYER) return toPublicUser(user);
      const updated = await db.user.update({ where: { id: userId }, data: { role: ROLES.CREATOR } });
      return toPublicUser(updated);
    },
    async setUserRole(actorId, userId, role) {
      if (!Object.values(ROLES).includes(role)) return { error: 'invalid_role' };
      if (actorId === userId) return { error: 'self' };
      const db = await ready();
      const existing = await db.user.findUnique({ where: { id: userId }, select: { id: true } });
      if (!existing) return { error: 'missing' };
      const updated = await db.user.update({ where: { id: userId }, data: { role } });
      return { user: toPublicUser(updated) };
    },
    async listFavorites(userId) {
      const db = await ready();
      const favorites = await db.favorite.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
      return favorites.map((favorite) => favorite.componentId);
    },
    async addFavorite(userId, componentId) {
      const db = await ready();
      await db.favorite.upsert({
        where: { userId_componentId: { userId, componentId } },
        update: {},
        create: { userId, componentId },
      });
    },
    async removeFavorite(userId, componentId) {
      const db = await ready();
      await db.favorite.deleteMany({ where: { userId, componentId } });
    },
    async listSkills(userId) {
      const db = await ready();
      const skills = await db.skill.findMany({ where: { userId }, orderBy: { savedAt: 'desc' } });
      return skills.map(publicSkill);
    },
    async saveSkill(userId, skill) {
      const db = await ready();
      return db.$transaction(async (transaction) => {
        const existing = await transaction.skill.findUnique({ where: { userId_id: { userId, id: skill.id } } });
        if (!existing && await transaction.skill.count({ where: { userId } }) >= MAX_SKILLS_PER_USER) {
          return { error: 'limit' };
        }
        const saved = await transaction.skill.upsert({
          where: { userId_id: { userId, id: skill.id } },
          update: { name: skill.name, markdown: skill.markdown, savedAt: new Date() },
          create: { userId, id: skill.id, name: skill.name, markdown: skill.markdown },
        });
        return { skill: publicSkill(saved) };
      });
    },
    async deleteSkill(userId, id) {
      const db = await ready();
      await db.skill.deleteMany({ where: { userId, id } });
    },
    async listIdeas(userId) {
      const db = await ready();
      const ideas = await db.idea.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
      return ideas.map(publicIdea);
    },
    async createIdea(userId, idea) {
      const db = await ready();
      const nameKey = idea.name.toLowerCase();
      const urlKey = idea.url.toLowerCase();
      try {
        return await db.$transaction(async (transaction) => {
          if (await transaction.idea.count({ where: { userId } }) >= MAX_IDEAS_PER_USER) return { error: 'limit' };
          const duplicate = await transaction.idea.findUnique({
            where: { userId_nameKey_urlKey: { userId, nameKey, urlKey } },
          });
          if (duplicate) return { error: 'duplicate' };
          const created = await transaction.idea.create({ data: { userId, ...idea, nameKey, urlKey } });
          return { idea: publicIdea(created) };
        });
      } catch (error) {
        if (error.code === 'P2002') return { error: 'duplicate' };
        throw error;
      }
    },
    async deleteIdea(userId, id) {
      const db = await ready();
      await db.idea.deleteMany({ where: { userId, id } });
    },
    async listAnalysisJobs(userId) {
      const db = await ready();
      const jobs = await db.analysisJob.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' }, take: 20 });
      return jobs.map(publicJob);
    },
    async createAnalysisJob(userId, message) {
      const db = await ready();
      const now = new Date();
      const created = await db.analysisJob.create({
        data: { userId, kind: 'skill_generation', status: 'running', message, createdAt: now, updatedAt: now },
      });
      const job = publicJob(created);
      events.emit('analysis.update', { userId, job });
      return job;
    },
    async updateAnalysisJob(userId, id, update) {
      const db = await ready();
      const current = await db.analysisJob.findFirst({ where: { userId, id }, select: { id: true } });
      if (!current) return null;
      const updated = await db.analysisJob.update({
        where: { id: current.id },
        data: { status: update.status, message: update.message },
      });
      const job = publicJob(updated);
      events.emit('analysis.update', { userId, job });
      return job;
    },
  };
}

// Route handlers and the custom server are separate bundles in one process.
// A shared global keeps a single store and event emitter, so WebSocket
// subscribers see jobs created by HTTP route handlers.
const store = globalThis.__alphacnStore || (globalThis.__alphacnStore = createStore());

module.exports = { createStore, importLegacyData, store };
