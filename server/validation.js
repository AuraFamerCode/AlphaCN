'use strict';

const MAX_SKILLS_PER_USER = 20;
const MAX_IDEAS_PER_USER = 50;
const MAX_MARKDOWN_LENGTH = 120_000;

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

module.exports = {
  MAX_IDEAS_PER_USER,
  MAX_MARKDOWN_LENGTH,
  MAX_SKILLS_PER_USER,
  validRecordId,
  validateIdeaInput,
  validateSkillInput,
};
