'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { isValidEmail } = require('./validation.js');

const PROJECT_ROOT = path.join(__dirname, '..');
const DEFAULT_ADMIN_EMAIL = 'admin@alphacn.local';
const DEFAULT_DATABASE_URL = 'file:../data/alphacn.db';

function loadLocalEnvironment() {
  const envPath = path.join(PROJECT_ROOT, '.env.local');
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

function getAdminConfig(overrides = {}) {
  const email = String(overrides.adminEmail ?? process.env.ADMIN_EMAIL ?? DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
  if (!isValidEmail(email)) throw new Error('ADMIN_EMAIL must be a valid email address.');
  return { email, password: String(overrides.adminPassword ?? process.env.ADMIN_PASSWORD ?? '') };
}

function getDataFilePath(overrides = {}) {
  const configuredPath = overrides.legacyDataFilePath ?? process.env.DATA_FILE ?? path.join(PROJECT_ROOT, 'data', 'alphacn.json');
  return path.resolve(PROJECT_ROOT, configuredPath);
}

function getDatabaseUrl(overrides = {}) {
  if (overrides.databaseUrl) return String(overrides.databaseUrl);
  if (overrides.filePath) return `file:${path.resolve(PROJECT_ROOT, overrides.filePath)}`;
  return String(process.env.DATABASE_URL || DEFAULT_DATABASE_URL);
}

module.exports = { DEFAULT_ADMIN_EMAIL, DEFAULT_DATABASE_URL, getAdminConfig, getDataFilePath, getDatabaseUrl, loadLocalEnvironment };
