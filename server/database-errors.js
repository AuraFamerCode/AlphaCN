'use strict';

function sendDatabaseError(res, error) {
  console.error('[alphacn] Supabase request failed:', error?.code || error?.name || 'unknown error');
  if (error?.code === '23505') return res.status(409).json({ error: 'That record already exists.' });
  if (error?.code === '23503') return res.status(400).json({ error: 'The selected catalog item does not exist.' });
  return res.status(502).json({ error: 'The database request failed. Check that the Supabase migration has been applied.' });
}

module.exports = { sendDatabaseError };
