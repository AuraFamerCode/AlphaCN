'use strict';

const { ROLE_VALUES } = require('./authorization.js');

const MAX_SKILLS_PER_USER = 20;
const MAX_IDEAS_PER_USER = 50;
const MAX_LISTINGS_PER_CREATOR = 20;
const MAX_MARKDOWN_LENGTH = 120_000;
const MAX_PRICE_MICROS = 1_000_000_000;
const LISTING_CATEGORIES = Object.freeze([
  'General',
  'Frontend',
  'Backend',
  'Testing',
  'Security',
  'Data',
  'DevOps',
  'Writing',
]);
const PRICE_PATTERN = /^(0|[1-9]\d{0,3})(\.\d{1,6})?$/;
const PAYOUT_ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validateEmailPassword(body) {
  const email = normalizeEmail(body?.email);
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!isValidEmail(email)) return { error: 'Enter a valid email address.' };
  if (password.length < 8 || password.length > 128) return { error: 'Password must be between 8 and 128 characters.' };
  return { value: { email, password } };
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

function parsePriceToMicros(value) {
  const raw = typeof value === 'number' && Number.isFinite(value)
    ? String(value)
    : typeof value === 'string' ? value.trim() : '';
  if (!PRICE_PATTERN.test(raw)) return null;
  const [whole, fraction = ''] = raw.split('.');
  const micros = Number(whole) * 1_000_000 + Number(fraction.padEnd(6, '0'));
  return Number.isSafeInteger(micros) && micros <= MAX_PRICE_MICROS ? micros : null;
}

function normalizePayoutAddress(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') return null;
  const address = value.trim();
  return PAYOUT_ADDRESS_PATTERN.test(address) ? address : null;
}

function validateListingInput(body) {
  const skillId = typeof body?.skillId === 'string' ? body.skillId.trim() : '';
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const summary = typeof body?.summary === 'string' ? body.summary.trim() : '';
  const category = typeof body?.category === 'string' ? body.category.trim() : '';
  const creatorName = typeof body?.creatorName === 'string' ? body.creatorName.trim() : '';
  const priceMicros = parsePriceToMicros(body?.priceUsdc ?? '0');
  const payoutAddress = normalizePayoutAddress(body?.payoutAddress);

  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(skillId)) return { error: 'Choose a saved skill to publish.' };
  if (name.length < 3 || name.length > 80) return { error: 'Listing name must be between 3 and 80 characters.' };
  if (summary.length < 10 || summary.length > 400) return { error: 'Summary must be between 10 and 400 characters.' };
  if (!LISTING_CATEGORIES.includes(category)) return { error: `Choose a category: ${LISTING_CATEGORIES.join(', ')}.` };
  if (creatorName.length < 2 || creatorName.length > 60) return { error: 'Creator name must be between 2 and 60 characters.' };
  if (priceMicros === null) return { error: 'Price must be a USDC amount between 0 and 1,000 with up to 6 decimals.' };
  if (payoutAddress === null) return { error: 'Payout address must be a 0x-prefixed 20-byte address.' };

  return { value: { skillId, name, summary, category, creatorName, priceMicros, payoutAddress } };
}

function validateListingUpdate(body) {
  const value = {};

  if (body?.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 3 || name.length > 80) return { error: 'Listing name must be between 3 and 80 characters.' };
    value.name = name;
  }
  if (body?.summary !== undefined) {
    const summary = typeof body.summary === 'string' ? body.summary.trim() : '';
    if (summary.length < 10 || summary.length > 400) return { error: 'Summary must be between 10 and 400 characters.' };
    value.summary = summary;
  }
  if (body?.category !== undefined) {
    const category = typeof body.category === 'string' ? body.category.trim() : '';
    if (!LISTING_CATEGORIES.includes(category)) return { error: `Choose a category: ${LISTING_CATEGORIES.join(', ')}.` };
    value.category = category;
  }
  if (body?.creatorName !== undefined) {
    const creatorName = typeof body.creatorName === 'string' ? body.creatorName.trim() : '';
    if (creatorName.length < 2 || creatorName.length > 60) return { error: 'Creator name must be between 2 and 60 characters.' };
    value.creatorName = creatorName;
  }
  if (body?.priceUsdc !== undefined) {
    const priceMicros = parsePriceToMicros(body.priceUsdc);
    if (priceMicros === null) return { error: 'Price must be a USDC amount between 0 and 1,000 with up to 6 decimals.' };
    value.priceMicros = priceMicros;
  }
  if (body?.payoutAddress !== undefined) {
    const payoutAddress = normalizePayoutAddress(body.payoutAddress);
    if (payoutAddress === null) return { error: 'Payout address must be a 0x-prefixed 20-byte address.' };
    value.payoutAddress = payoutAddress;
  }
  if (body?.status !== undefined) {
    if (!['published', 'archived'].includes(body.status)) return { error: 'Status must be published or archived.' };
    value.status = body.status;
  }

  if (!Object.keys(value).length) return { error: 'Nothing to update.' };
  return { value };
}

function validateRoleInput(body) {
  const role = typeof body?.role === 'string' ? body.role.trim() : '';
  if (!ROLE_VALUES.includes(role)) return { error: `Role must be one of ${ROLE_VALUES.join(', ')}.` };
  return { value: { role } };
}

function validRecordId(id) {
  return typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id);
}

module.exports = {
  LISTING_CATEGORIES,
  MAX_IDEAS_PER_USER,
  MAX_LISTINGS_PER_CREATOR,
  MAX_MARKDOWN_LENGTH,
  MAX_PRICE_MICROS,
  MAX_SKILLS_PER_USER,
  isValidEmail,
  normalizeEmail,
  normalizePayoutAddress,
  parsePriceToMicros,
  validRecordId,
  validateEmailPassword,
  validateIdeaInput,
  validateListingInput,
  validateListingUpdate,
  validateRoleInput,
  validateSkillInput,
};
