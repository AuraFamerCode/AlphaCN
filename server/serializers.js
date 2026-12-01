'use strict';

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

module.exports = { mapAnalysis, mapIdea, mapSkill };
