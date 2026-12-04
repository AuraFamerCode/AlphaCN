import x402 from '../server/x402.js';
import { payments, json } from './api.js';

const { buildPaymentRequired, encodePaymentValue, settlementPayload } = x402;

export { payments };

export function challengeFor({ listing, payTo, resourceUrl }) {
  return buildPaymentRequired({
    priceMicros: listing.priceMicros,
    payTo,
    resourceUrl,
    description: `${listing.name} — a coding-agent skill by ${listing.creatorName}.`,
    config: payments,
  });
}

export function paymentRequired(challenge) {
  return json(challenge, 402, { 'PAYMENT-REQUIRED': encodePaymentValue(challenge) });
}

export function paymentFailure(challenge, { reason, payer = '' }) {
  const payment = settlementPayload({
    success: false,
    errorReason: reason,
    transaction: '',
    network: payments.network,
    payer,
  });
  const encoded = encodePaymentValue(payment);
  return json({ ...challenge, error: `Payment was not accepted (${reason}).` }, 402, {
    'PAYMENT-REQUIRED': encodePaymentValue(challenge),
    'PAYMENT-RESPONSE': encoded,
    'X-PAYMENT-RESPONSE': encoded,
  });
}

export function skillContent(listing, { access, settlement } = {}) {
  const headers = {
    'Content-Type': 'text/markdown; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-AlphaCN-Skill': listing.slug,
    'X-AlphaCN-Access': access,
  };
  if (settlement) {
    const encoded = encodePaymentValue(settlementPayload(settlement));
    headers['PAYMENT-RESPONSE'] = encoded;
    headers['X-PAYMENT-RESPONSE'] = encoded;
    headers['X-AlphaCN-Settlement'] = settlement.settlement || 'unknown';
    headers['X-AlphaCN-Transaction'] = settlement.transaction || '';
  }
  return new Response(`${String(listing.skillMarkdown).trim()}\n`, { status: 200, headers });
}
