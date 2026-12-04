import { getStore, json } from '../../../lib/api.js';

export const dynamic = 'force-dynamic';

export async function GET() {
  const store = await getStore();
  await store.healthCheck();
  return json({ ok: true, storage: 'sqlite-prisma' });
}
