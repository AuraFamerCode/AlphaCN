import catalogData from '../../../../components/catalog-data.json';
import { getStore, json, withRole } from '../../../../lib/api.js';

export const dynamic = 'force-dynamic';

export const GET = withRole(['admin'], async () => {
  const store = await getStore();
  const overview = await store.getAdminOverview();
  return json({ ...overview, catalogComponents: catalogData.components.length });
});
