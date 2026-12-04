import catalogData from '../../../components/catalog-data.json';
import { json } from '../../../lib/api.js';

export async function GET() {
  return json({ components: catalogData.components });
}
