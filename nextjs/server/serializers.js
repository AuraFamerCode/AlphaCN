'use strict';

function toPublicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

function formatUsdc(micros) {
  const value = Number(micros);
  if (!Number.isFinite(value) || value < 0) return '0';
  return (value / 1_000_000).toFixed(6).replace(/\.?0+$/, '') || '0';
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

function mapListing(row, extra = {}) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    summary: row.summary,
    category: row.category,
    priceMicros: row.priceMicros,
    priceUsdc: formatUsdc(row.priceMicros),
    creatorName: row.creatorName,
    payoutAddress: row.payoutAddress || null,
    status: row.status,
    createdAt: row.created_at || row.createdAt,
    updatedAt: row.updated_at || row.updatedAt,
    ...extra,
  };
}

function mapPurchase(row) {
  return {
    id: row.id,
    listing: row.listing ? mapListing(row.listing) : null,
    amountMicros: row.amountMicros,
    amountUsdc: formatUsdc(row.amountMicros),
    network: row.network,
    transaction: row.transaction || null,
    createdAt: row.created_at || row.createdAt,
  };
}

module.exports = { formatUsdc, mapAnalysis, mapIdea, mapListing, mapPurchase, mapSkill, toPublicUser };
