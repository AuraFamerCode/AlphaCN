import { useEffect, useState } from 'react';
import { apiRequest } from './backend.js';

const DASHBOARD_STATS = [
  ['users', 'Accounts'],
  ['activeSessions', 'Active sessions'],
  ['catalogComponents', 'Catalog components'],
  ['favorites', 'Favorites'],
  ['skills', 'Saved skills'],
  ['ideas', 'Component ideas'],
  ['analysisJobs', 'Analysis jobs'],
  ['runningJobs', 'Jobs running'],
];

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

export default function AdminDashboard({ accessToken, socketRevision, connection }) {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [manualRevision, setManualRevision] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setError('');

    apiRequest('/api/admin/overview', { token: accessToken, signal: controller.signal })
      .then((result) => {
        if (active) setOverview(result);
      })
      .catch((requestError) => {
        if (active && requestError.name !== 'AbortError') {
          setError(requestError.message || 'Could not load the admin overview.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [accessToken, manualRevision, socketRevision]);

  const stats = overview ? { ...overview.totals, catalogComponents: overview.catalogComponents } : null;

  return (
    <section className="admin-dashboard" id="admin-dashboard" aria-labelledby="admin-dashboard-title" aria-busy={loading}>
      <header className="admin-dashboard-header">
        <div>
          <p className="eyebrow">ALPHACN · ADMIN</p>
          <h2 id="admin-dashboard-title">Dashboard</h2>
          <p className="admin-dashboard-subtitle">A service-wide snapshot of accounts, saved record counts, and generation activity.</p>
        </div>
        <div className="admin-dashboard-actions">
          <span className="analysis-activity" data-state={connection}>
            <span className="analysis-indicator" aria-hidden="true" />
            {connection === 'connected' ? 'Live updates on' : connection === 'connecting' ? 'Connecting' : 'Live updates reconnecting'}
          </span>
          <button className="button" type="button" onClick={() => setManualRevision((revision) => revision + 1)} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh overview'}
          </button>
        </div>
      </header>

      {error ? <div className="admin-dashboard-error" role="alert"><span>{error}</span><button className="button small" type="button" onClick={() => setManualRevision((revision) => revision + 1)}>Try again</button></div> : null}
      {!overview && loading ? <p className="admin-dashboard-state" role="status">Loading the admin overview…</p> : null}
      {!overview && !loading && !error ? <p className="admin-dashboard-state">No overview data is available yet.</p> : null}

      {overview ? <>
        <div className="admin-stats-grid" role="group" aria-label="Application totals">
          {DASHBOARD_STATS.map(([key, label]) => (
            <article className="admin-stat-card" key={key}>
              <span>{label}</span>
              <strong>{stats[key] ?? 0}</strong>
            </article>
          ))}
        </div>

        <div className="admin-dashboard-panels">
          <section className="admin-dashboard-panel" aria-labelledby="admin-users-heading">
            <div className="admin-panel-heading">
              <div><h3 id="admin-users-heading">Accounts</h3><p>Account details and saved-record counts; saved content is not exposed here.</p></div>
              <span className="draft-badge">{overview.users.length} total</span>
            </div>
            {overview.users.length ? <div className="admin-table-scroll">
              <table className="admin-table">
                <caption className="admin-visually-hidden">Account roles, creation dates, and workspace record counts</caption>
                <thead><tr><th scope="col">Account</th><th scope="col">Role</th><th scope="col">Joined</th><th scope="col">Favorites</th><th scope="col">Skills</th><th scope="col">Ideas</th><th scope="col">Jobs</th></tr></thead>
                <tbody>{overview.users.map((user) => <tr key={user.id}>
                  <td className="admin-user-email">{user.email}</td>
                  <td><span className={`admin-role${user.role === 'admin' ? ' is-admin' : ''}`}>{user.role}</span></td>
                  <td>{formatDate(user.createdAt)}</td>
                  <td>{user.favoriteCount}</td>
                  <td>{user.skillCount}</td>
                  <td>{user.ideaCount}</td>
                  <td>{user.analysisJobCount}</td>
                </tr>)}</tbody>
              </table>
            </div> : <p className="admin-empty-state">No accounts yet.</p>}
          </section>

          <section className="admin-dashboard-panel" aria-labelledby="admin-activity-heading">
            <div className="admin-panel-heading">
              <div><h3 id="admin-activity-heading">Recent analysis activity</h3><p>Most recently updated skill-generation jobs.</p></div>
              <span className="draft-badge">Updated {formatDate(overview.generatedAt)}</span>
            </div>
            {overview.recentAnalysisJobs.length ? <div className="admin-table-scroll">
              <table className="admin-table admin-activity-table">
                <caption className="admin-visually-hidden">Recent job status and account</caption>
                <thead><tr><th scope="col">Account</th><th scope="col">Status</th><th scope="col">Details</th><th scope="col">Updated</th></tr></thead>
                <tbody>{overview.recentAnalysisJobs.map((job) => <tr key={job.id}>
                  <td className="admin-user-email">{job.email}</td>
                  <td><span className={`admin-job-status is-${job.status}`}>{job.status}</span></td>
                  <td>{job.message}</td>
                  <td>{formatDate(job.updatedAt)}</td>
                </tr>)}</tbody>
              </table>
            </div> : <p className="admin-empty-state">No analysis jobs have run yet.</p>}
          </section>
        </div>
        <p className="admin-privacy-note">This view excludes passwords, session tokens, skill Markdown, and saved idea contents.</p>
      </> : null}
    </section>
  );
}
