'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from './backend.js';

const DASHBOARD_STATS = [
  ['users', 'Accounts'],
  ['activeSessions', 'Active sessions'],
  ['listings', 'Skill listings'],
  ['purchases', 'Skill purchases'],
  ['grossVolume', 'Marketplace volume'],
  ['catalogComponents', 'Catalog components'],
  ['favorites', 'Favorites'],
  ['skills', 'Saved skills'],
  ['ideas', 'Component ideas'],
  ['analysisJobs', 'Analysis jobs'],
  ['runningJobs', 'Jobs running'],
];

const ROLE_OPTIONS = ['buyer', 'creator', 'admin'];

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function formatUsdc(micros) {
  const value = Number(micros);
  if (!Number.isFinite(value) || value < 0) return '0';
  return `${(value / 1_000_000).toFixed(6).replace(/\.?0+$/, '') || '0'} USDC`;
}

export default function AdminDashboard({ accessToken, currentUserId, socketRevision, connection }) {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [manualRevision, setManualRevision] = useState(0);
  const [savingRole, setSavingRole] = useState('');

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

  async function changeRole(userId, role) {
    setSavingRole(userId);
    setError('');
    try {
      const result = await apiRequest(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
        token: accessToken,
        method: 'PATCH',
        body: { role },
      });
      setOverview((current) => current ? {
        ...current,
        users: current.users.map((user) => (user.id === userId ? { ...user, role: result.user.role } : user)),
      } : current);
    } catch (requestError) {
      setError(requestError.message || 'Could not change that role.');
    } finally {
      setSavingRole('');
    }
  }

  const stats = overview ? {
    ...overview.totals,
    grossVolume: formatUsdc(overview.totals.grossVolumeMicros),
    catalogComponents: overview.catalogComponents,
  } : null;

  return (
    <section className="admin-dashboard" id="admin-dashboard" aria-labelledby="admin-dashboard-title" aria-busy={loading}>
      <header className="admin-dashboard-header">
        <div>
          <p className="eyebrow">ALPHACN · ADMIN</p>
          <h2 id="admin-dashboard-title">Dashboard</h2>
          <p className="admin-dashboard-subtitle">A service-wide snapshot of accounts, roles, marketplace activity, and generation jobs.</p>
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
              <div><h3 id="admin-users-heading">Accounts</h3><p>Roles and saved-record counts; saved content and passwords are not exposed here.</p></div>
              <span className="draft-badge">{overview.users.length} total</span>
            </div>
            {overview.users.length ? <div className="admin-table-scroll">
              <table className="admin-table">
                <caption className="admin-visually-hidden">Account roles, creation dates, and workspace record counts</caption>
                <thead><tr><th scope="col">Account</th><th scope="col">Role</th><th scope="col">Joined</th><th scope="col">Favorites</th><th scope="col">Skills</th><th scope="col">Ideas</th><th scope="col">Jobs</th><th scope="col">Listings</th><th scope="col">Purchases</th></tr></thead>
                <tbody>{overview.users.map((user) => <tr key={user.id}>
                  <td className="admin-user-email">{user.email}</td>
                  <td>
                    {user.id === currentUserId
                      ? <span className={`admin-role${user.role === 'admin' ? ' is-admin' : ''}`}>{user.role}</span>
                      : <select
                        className="admin-role-select"
                        value={user.role}
                        disabled={savingRole === user.id}
                        aria-label={`Role for ${user.email}`}
                        onChange={(event) => changeRole(user.id, event.target.value)}
                      >{ROLE_OPTIONS.map((role) => <option key={role} value={role}>{role}</option>)}</select>}
                  </td>
                  <td>{formatDate(user.createdAt)}</td>
                  <td>{user.favoriteCount}</td>
                  <td>{user.skillCount}</td>
                  <td>{user.ideaCount}</td>
                  <td>{user.analysisJobCount}</td>
                  <td>{user.listingCount ?? 0}</td>
                  <td>{user.purchaseCount ?? 0}</td>
                </tr>)}</tbody>
              </table>
            </div> : <p className="admin-empty-state">No accounts yet.</p>}
          </section>

          <section className="admin-dashboard-panel" aria-labelledby="admin-sales-heading">
            <div className="admin-panel-heading">
              <div><h3 id="admin-sales-heading">Recent marketplace sales</h3><p>x402 payments settled for skill listings. Buyer accounts are not listed here.</p></div>
              <span className="draft-badge">{overview.totals.purchases} total</span>
            </div>
            {overview.recentSales?.length ? <div className="admin-table-scroll">
              <table className="admin-table admin-activity-table">
                <caption className="admin-visually-hidden">Recent marketplace sales with creator and amount</caption>
                <thead><tr><th scope="col">Listing</th><th scope="col">Creator</th><th scope="col">Amount</th><th scope="col">Network</th><th scope="col">Settled</th></tr></thead>
                <tbody>{overview.recentSales.map((sale) => <tr key={sale.id}>
                  <td className="admin-user-email">{sale.listingName}</td>
                  <td>{sale.creatorEmail}</td>
                  <td>{sale.amountUsdc} USDC</td>
                  <td>{sale.network}</td>
                  <td>{formatDate(sale.createdAt)}</td>
                </tr>)}</tbody>
              </table>
            </div> : <p className="admin-empty-state">No marketplace sales yet.</p>}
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
        <p className="admin-privacy-note">This view excludes passwords, session tokens, skill Markdown, and saved idea contents. Role changes apply immediately; you cannot change your own role.</p>
      </> : null}
    </section>
  );
}
