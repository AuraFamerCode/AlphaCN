import serializers from '../../../server/serializers.js';
import { getStore, json, withUser } from '../../../lib/api.js';

export const dynamic = 'force-dynamic';

export const GET = withUser(async (_request, _context, { user }) => {
  const store = await getStore();
  const jobs = await store.listAnalysisJobs(user.id);
  return json({ jobs: jobs.map(serializers.mapAnalysis) });
});
