import { getStore, json, paymentsStatus, ROLE_VALUES } from '../../../lib/api.js';

export const dynamic = 'force-dynamic';

export async function GET() {
  const store = await getStore();
  return json({
    configured: true,
    auth: 'email-password',
    storage: 'sqlite-prisma',
    adminConfigured: store.isAdminConfigured(),
    roles: ROLE_VALUES,
    payments: paymentsStatus(),
  });
}
