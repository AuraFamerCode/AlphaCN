import serializers from '../../../../server/serializers.js';
import { fail, getStore, json, paymentsStatus, session } from '../../../../lib/api.js';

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

  const purchased = user ? await store.hasPurchase(listing.id, user.id) : false;
  return json({
    listing: serializers.mapListing(listing),
    access: { free: listing.priceMicros === 0, purchased, creator, admin },
    payments: paymentsStatus(),
  });
}
