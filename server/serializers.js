'use strict';

function toPublicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

function mapSkill(row) {
  return { id: row.id, name: row.name, markdown: row.markdown, savedAt: row.saved_at || row.savedAt };
}

function mapIdea(row) {
  return { id: row.id, name: row.name, url: row.url, createdAt: row.created_at || row.createdAt };
}

function mapAnalysis(row) {
  return {
    id: row.id,
    kind: row.job_type || row.kind,
    status: row.status,
    message: row.message,
    createdAt: row.created_at || row.createdAt,
    updatedAt: row.updated_at || row.updatedAt,
  };
}

module.exports = { mapAnalysis, mapIdea, mapSkill, toPublicUser };
