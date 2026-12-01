'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PROJECT_ROOT = path.join(__dirname, '..');
const SCHEMA_PATH = path.join(PROJECT_ROOT, 'prisma', 'schema.prisma');

function ensureSqliteDirectory(databaseUrl) {
  if (typeof databaseUrl !== 'string' || !databaseUrl.startsWith('file:')) {
    throw new Error('DATABASE_URL must use a SQLite file URL such as file:../data/alphacn.db.');
  }

  const filePath = decodeURIComponent(databaseUrl.slice('file:'.length).split('?')[0]);
  if (!filePath || filePath === ':memory:') return;
  const resolvedPath = path.isAbsolute(filePath)
    ? filePath
    : path.resolve(path.dirname(SCHEMA_PATH), filePath);
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
}

function migrateDatabase(databaseUrl) {
  ensureSqliteDirectory(databaseUrl);
  try {
    execFileSync(path.join(PROJECT_ROOT, 'node_modules', '.bin', 'prisma'), [
      'migrate',
      'deploy',
      '--schema',
      SCHEMA_PATH,
    ], {
      cwd: PROJECT_ROOT,
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: 'inherit',
    });
  } catch (error) {
    const details = error.stderr ? String(error.stderr).trim() : error.message;
    throw new Error(`Prisma database migrations failed: ${details}`);
  }
}

module.exports = { ensureSqliteDirectory, migrateDatabase };
