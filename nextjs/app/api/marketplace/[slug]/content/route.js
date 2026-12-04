import x402 from '../../../../../server/x402.js';
import { clientIp, fail, getStore, json, paymentLimiter, session } from '../../../../../lib/api.js';
import { payments, challengeFor, paymentFailure, paymentRequired, skillContent } from '../../../../../lib/payments.js';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const { slug } = await context.params;
  const store = await getStore();
  const listing = await store.getListingBySlug(slug);
  if (!listing) return fail('Skill listing not found.', 404);

  const { user } = await session(request);
  const creator = Boolean(user && user.id === listing.creatorId);
  const admin = Boolean(user && user.role === 'admin');
  if (listing.status !== 'published' && !creator && !admin) return fail('Skill listing not found.', 404);

  if (listing.priceMicros === 0) return skillContent(listing, { access: 'free' });
  if (creator || admin) return skillContent(listing, { access: admin ? 'admin' : 'creator' });
  if (user && await store.hasPurchase(listing.id, user.id)) return skillContent(listing, { access: 'purchased' });

  const payTo = listing.payoutAddress || payments.payTo;
  if (!payments.enabled || !x402.isValidAddress(payTo)) {
    return fail('Purchases for this skill are not configured on this server. Set X402_PAY_TO, or let the creator add a payout address.', 503);
  }

  const resourceUrl = `${new URL(request.url).origin}/api/marketplace/${listing.slug}/content`;
  const challenge = challengeFor({ listing, payTo, resourceUrl });
  const requirement = challenge.accepts[0];

  const rawPayment = x402.readPaymentHeader(Object.fromEntries(request.headers));
  if (!rawPayment) return paymentRequired(challenge);

  const limit = paymentLimiter(clientIp(request));
  if (!limit.ok) {
    return json({ error: 'Too many payment attempts. Wait a minute, then try again.' }, 429, {
      'Retry-After': String(limit.retryAfter),
    });
  }

  const parsed = x402.parsePaymentPayload(rawPayment);
  if (parsed.error) return paymentFailure(challenge, { reason: parsed.error });

  const inspection = x402.inspectPayment(parsed.value, requirement);
  if (inspection.error) {
    return paymentFailure(challenge, { reason: inspection.error, payer: parsed.value.authorization.from });
  }

  const reservation = await store.reservePayment({
    listingId: listing.id,
    network: requirement.network,
    nonce: inspection.value.nonce,
    payer: inspection.value.payer,
    amountMicros: Number(requirement.amount),
  });
  if (reservation.error === 'replay') {
    return paymentFailure(challenge, {
      reason: 'invalid_exact_evm_payload_authorization_nonce_used',
      payer: inspection.value.payer,
    });
  }

  let settlement;
  try {
    settlement = await x402.settlePayment({
      payload: parsed.value.payload,
      requirement,
      config: payments,
      payer: inspection.value.payer,
    });
  } catch (error) {
    await store.failPayment(reservation.payment.id);
    console.error('[alphacn] x402 settlement failed:', error?.name || 'unknown error');
    return paymentFailure(challenge, { reason: 'unexpected_settle_error', payer: inspection.value.payer });
  }

  if (!settlement.success) {
    await store.failPayment(reservation.payment.id);
    return paymentFailure(challenge, { reason: settlement.errorReason, payer: settlement.payer });
  }

  await store.completePayment(reservation.payment.id, settlement);
  await store.recordPurchase({
    listingId: listing.id,
    buyerId: user?.id ?? null,
    payerAddress: settlement.payer,
    amountMicros: Number(requirement.amount),
    network: requirement.network,
    transaction: settlement.transaction,
  });
  return skillContent(listing, { access: 'paid', settlement });
}
