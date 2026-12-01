'use strict';

const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createSessionToken, hashPassword, hashSessionToken } = require('./auth.js');
const { getAdminConfig, getDataFilePath } = require('./config.js');
const { toPublicUser } = require('./serializers.js');

const STORE_VERSION = 1;
const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_SKILLS_PER_USER = 20;
const MAX_IDEAS_PER_USER = 50;

function emptyState() {
  return { version: STORE_VERSION, users: [], sessions: [], favorites: [], skills: [], ideas: [], analysisJobs: [] };
}

function isStoreState(value) {
  return value && value.version === STORE_VERSION &&
    ['users', 'sessions', 'favorites', 'skills', 'ideas', 'analysisJobs'].every((key) => Array.isArray(value[key]));
}

function createStore(options = {}) {
  let state;
  let dataFile;
  let initialization;
  let mutationQueue = Promise.resolve();
  const events = new EventEmitter();

  async function persist() {
    const directory = path.dirname(dataFile);
    await fs.mkdir(directory, { recursive: true });
    const temporaryFile = `${dataFile}.${process.pid}.tmp`;
    await fs.writeFile(temporaryFile, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
    await fs.rename(temporaryFile, dataFile);
  }

  async function loadState() {
    dataFile = getDataFilePath(options);
    try {
      const content = await fs.readFile(dataFile, 'utf8');
      const parsed = JSON.parse(content);
      if (!isStoreState(parsed)) throw new Error('The local account data file has an unsupported format.');
      state = parsed;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      state = emptyState();
    }

    const admin = getAdminConfig(options);
    if (admin.password) {
      if (admin.password.length < 8 || admin.password.length > 128) {
        throw new Error('ADMIN_PASSWORD must be between 8 and 128 characters.');
      }
      const passwordHash = await hashPassword(admin.password);
      const existing = state.users.find((user) => user.email === admin.email);
      if (existing) {
        existing.role = 'admin';
        existing.passwordHash = passwordHash;
      } else {
        state.users.push({
          id: cryptoRandomId(),
          email: admin.email,
          role: 'admin',
          passwordHash,
          createdAt: new Date().toISOString(),
        });
      }
      await persist();
    } else if (!state.version) {
      await persist();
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

  async function read(operation) {
    await initialize();
    return operation(state);
  }

  function mutate(operation) {
    const task = mutationQueue.then(async () => {
      await initialize();
      const result = await operation(state);
      await persist();
      return result;
    });
    mutationQueue = task.catch(() => {});
    return task;
  }

  return {
    events,
    initialize,
    getAdminEmail() {
      return getAdminConfig(options).email;
    },
    isAdminConfigured() {
      return Boolean(getAdminConfig(options).password);
    },
    async createUser(user) {
      return mutate((data) => {
        if (data.users.some((entry) => entry.email === user.email)) {
          const error = new Error('An account with this email already exists.');
          error.code = 'EMAIL_TAKEN';
          throw error;
        }
        const created = {
          id: cryptoRandomId(),
          email: user.email,
          role: 'user',
          passwordHash: user.passwordHash,
          createdAt: new Date().toISOString(),
        };
        data.users.push(created);
        return toPublicUser(created);
      });
    },
    async findUserByEmail(email) {
      return read((data) => data.users.find((user) => user.email === email) || null);
    },
    async createSession(userId) {
      const token = createSessionToken();
      await mutate((data) => {
        const now = Date.now();
        data.sessions = data.sessions.filter((session) => Date.parse(session.expiresAt) > now);
        data.sessions.push({
          tokenHash: hashSessionToken(token),
          userId,
          expiresAt: new Date(now + SESSION_LIFETIME_MS).toISOString(),
        });
      });
      return token;
    },
    async getUserForToken(token) {
      if (typeof token !== 'string' || token.length > 256) return null;
      const tokenHash = hashSessionToken(token);
      return read((data) => {
        const session = data.sessions.find((entry) => entry.tokenHash === tokenHash && Date.parse(entry.expiresAt) > Date.now());
        const user = session && data.users.find((entry) => entry.id === session.userId);
        return user ? toPublicUser(user) : null;
      });
    },
    async revokeSession(token) {
      if (typeof token !== 'string') return;
      const tokenHash = hashSessionToken(token);
      await mutate((data) => {
        data.sessions = data.sessions.filter((entry) => entry.tokenHash !== tokenHash);
      });
    },
    async updatePassword(userId, passwordHash) {
      return mutate((data) => {
        const user = data.users.find((entry) => entry.id === userId);
        if (!user) return false;
        user.passwordHash = passwordHash;
        data.sessions = data.sessions.filter((entry) => entry.userId !== userId);
        return true;
      });
    },
    async listUsers() {
      return read((data) => data.users.map(toPublicUser).sort((a, b) => a.email.localeCompare(b.email)));
    },
    async listFavorites(userId) {
      return read((data) => data.favorites.filter((entry) => entry.userId === userId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((entry) => entry.componentId));
    },
    async addFavorite(userId, componentId) {
      return mutate((data) => {
        if (!data.favorites.some((entry) => entry.userId === userId && entry.componentId === componentId)) {
          data.favorites.push({ userId, componentId, createdAt: new Date().toISOString() });
        }
      });
    },
    async removeFavorite(userId, componentId) {
      return mutate((data) => {
        data.favorites = data.favorites.filter((entry) => !(entry.userId === userId && entry.componentId === componentId));
      });
    },
    async listSkills(userId) {
      return read((data) => data.skills.filter((skill) => skill.userId === userId)
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
        .map(({ userId: _userId, ...skill }) => skill));
    },
    async saveSkill(userId, skill) {
      return mutate((data) => {
        const index = data.skills.findIndex((entry) => entry.userId === userId && entry.id === skill.id);
        if (index === -1 && data.skills.filter((entry) => entry.userId === userId).length >= MAX_SKILLS_PER_USER) {
          return { error: 'limit' };
        }
        const savedSkill = { ...skill, userId, savedAt: new Date().toISOString() };
        if (index === -1) data.skills.push(savedSkill);
        else data.skills[index] = savedSkill;
        const { userId: _userId, ...publicSkill } = savedSkill;
        return { skill: publicSkill };
      });
    },
    async deleteSkill(userId, id) {
      return mutate((data) => {
        data.skills = data.skills.filter((skill) => !(skill.userId === userId && skill.id === id));
      });
    },
    async listIdeas(userId) {
      return read((data) => data.ideas.filter((idea) => idea.userId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(({ userId: _userId, ...idea }) => idea));
    },
    async createIdea(userId, idea) {
      return mutate((data) => {
        const userIdeas = data.ideas.filter((entry) => entry.userId === userId);
        if (userIdeas.length >= MAX_IDEAS_PER_USER) return { error: 'limit' };
        if (userIdeas.some((entry) => entry.name.toLowerCase() === idea.name.toLowerCase() && entry.url.toLowerCase() === idea.url.toLowerCase())) {
          return { error: 'duplicate' };
        }
        const createdIdea = { id: cryptoRandomId(), userId, ...idea, createdAt: new Date().toISOString() };
        data.ideas.push(createdIdea);
        const { userId: _userId, ...publicIdea } = createdIdea;
        return { idea: publicIdea };
      });
    },
    async deleteIdea(userId, id) {
      return mutate((data) => {
        data.ideas = data.ideas.filter((idea) => !(idea.userId === userId && idea.id === id));
      });
    },
    async listAnalysisJobs(userId) {
      return read((data) => data.analysisJobs.filter((job) => job.userId === userId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 20)
        .map(({ userId: _userId, ...job }) => job));
    },
    async createAnalysisJob(userId, message) {
      const job = await mutate((data) => {
        const created = {
          id: cryptoRandomId(),
          userId,
          kind: 'skill_generation',
          status: 'running',
          message,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        data.analysisJobs.push(created);
        const { userId: _userId, ...publicJob } = created;
        return publicJob;
      });
      events.emit('analysis.update', { userId, job });
      return job;
    },
    async updateAnalysisJob(userId, id, update) {
      const job = await mutate((data) => {
        const current = data.analysisJobs.find((entry) => entry.userId === userId && entry.id === id);
        if (!current) return null;
        current.status = update.status;
        current.message = update.message;
        current.updatedAt = new Date().toISOString();
        const { userId: _userId, ...publicJob } = current;
        return publicJob;
      });
      if (job) events.emit('analysis.update', { userId, job });
      return job;
    },
  };
}

function cryptoRandomId() {
  return crypto.randomUUID();
}

const store = createStore();

module.exports = { createStore, store };
