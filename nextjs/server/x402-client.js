'use strict';

// An x402 client that pays with a wallet held by the local simulated chain.
//
// It is the same three steps a real x402 client takes — request, read the 402
// challenge, repeat the request with a signed PAYMENT-SIGNATURE — but the
// signing key lives in server/local-chain.js instead of a wallet extension, so
// it works with no browser wallet, no testnet faucet, and no network.
//
// Against a server in `local` mode the signature is not checked, so the same
// client also drives that mode.

const crypto = require('node:crypto');
const { decodePaymentValue } = require('./x402.js');

function buildAuthorization({ requirement, from, now = Date.now() }) {
  const seconds = Math.floor(now / 1000);
  return {
    from,
    to: requirement.payTo,
    value: String(requirement.amount),
    validAfter: String(seconds - 60),
    validBefore: String(seconds + Math.min(Number(requirement.maxTimeoutSeconds) || 300, 600)),
    nonce: `0x${crypto.randomBytes(32).toString('hex')}`,
  };
}

function buildPaymentPayload({ challenge, requirement, authorization, signature }) {
  return {
    x402Version: 2,
    resource: challenge.resource,
    accepted: requirement,
    payload: { signature, authorization },
  };
}

function pickRequirement(challenge) {
  return (challenge?.accepts || []).find((option) => option.amount !== undefined) || null;
}

// One full purchase. `sign(authorization)` returns `{ signature }` or `{ error }`.
async function payForResource({
  url,
  token = '',
  address,
  sign,
  headers = {},
  fetchImpl = fetch,
  now = Date.now(),
}) {
  const baseHeaders = { Accept: 'text/markdown', ...headers };
  if (token) baseHeaders.Authorization = `Bearer ${token}`;

  const first = await fetchImpl(url, { headers: baseHeaders });
  if (first.ok) {
    return { status: first.status, paid: false, markdown: await first.text() };
  }
  if (first.status !== 402) {
    return { status: first.status, error: `Unexpected ${first.status} response.`, body: await first.text() };
  }

  const requiredHeader = first.headers.get('payment-required');
  if (!requiredHeader) return { status: 402, error: 'The server sent no PAYMENT-REQUIRED header.' };

  const challenge = decodePaymentValue(requiredHeader);
  const requirement = pickRequirement(challenge);
  if (!requirement) return { status: 402, error: 'The challenge offered no x402 v2 requirement.', challenge };

  const authorization = buildAuthorization({ requirement, from: address, now });
  const signed = await sign(authorization);
  if (!signed || signed.error) {
    return { status: 402, error: `Could not sign the authorization (${signed?.error || 'no signature'}).`, challenge, requirement };
  }

  const payload = buildPaymentPayload({ challenge, requirement, authorization, signature: signed.signature });
  const paymentHeader = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
  const second = await fetchImpl(url, {
    headers: { ...baseHeaders, 'PAYMENT-SIGNATURE': paymentHeader },
  });

  const settlementHeader = second.headers.get('payment-response');
  const settlement = settlementHeader ? decodePaymentValue(settlementHeader) : null;
  const mode = second.headers.get('x-alphacn-settlement') || '';

  if (!second.ok) {
    const text = await second.text();
    let reason = settlement?.errorReason || '';
    try {
      reason = JSON.parse(text).error || reason;
    } catch {
      // The body was not JSON; keep the settlement reason.
    }
    return { status: second.status, paid: false, error: reason || 'Payment was rejected.', challenge, requirement, settlement, paymentHeader };
  }

  return {
    status: second.status,
    paid: true,
    markdown: await second.text(),
    settlement,
    mode,
    requirement,
    authorization,
    // The exact header that paid, so a caller can prove a replay is refused.
    paymentHeader,
  };
}

module.exports = { buildAuthorization, buildPaymentPayload, payForResource, pickRequirement };
