'use strict';

const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const { PrismaClient } = require('@prisma/client');
const { createSessionToken, hashPassword, hashSessionToken } = require('./auth.js');
const { ROLES } = require('./authorization.js');
const { getAdminConfig, getDataFilePath, getDatabaseUrl } = require('./config.js');
const { toPublicUser } = require('./serializers.js');

const STORE_VERSION = 1;
const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_SKILLS_PER_USER = 20;
const MAX_IDEAS_PER_USER = 50;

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
      role: user.role || ROLES.USER,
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
          data: { email: user.email, role: ROLES.USER, passwordHash: user.passwordHash },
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
      const [userRows, activeSessions, favorites, skills, ideas, analysisJobs, runningJobs, recentJobs] = await Promise.all([
        db.user.findMany({
          orderBy: { email: 'asc' },
          select: {
            id: true,
            email: true,
            role: true,
            createdAt: true,
            _count: { select: { favorites: true, skills: true, ideas: true, analysisJobs: true } },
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
      }));
      return {
        generatedAt: now.toISOString(),
        totals: { users: userRows.length, activeSessions, favorites, skills, ideas, analysisJobs, runningJobs },
        users,
        recentAnalysisJobs: recentJobs.map((job) => {
          const { userId: _userId, user, ...publicJobFields } = job;
          return { ...publicJobFields, email: user.email };
        }),
      };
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

const store = createStore();

module.exports = { createStore, importLegacyData, store };
