'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from './backend.js';
import { Icon } from './Preview.jsx';

const CATEGORIES = ['General', 'Frontend', 'Backend', 'Testing', 'Security', 'Data', 'DevOps', 'Writing'];
const DEMO_WALLET_KEY = 'alphacnDemoWallet';
const EMPTY_FORM = {
  skillId: '',
  name: '',
  summary: '',
  category: 'General',
  creatorName: '',
  priceUsdc: '0.50',
  payoutAddress: '',
};

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
}

async function readSkill(slug, token) {
  const headers = { Accept: 'text/markdown' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`/api/marketplace/${encodeURIComponent(slug)}/content`, { headers, cache: 'no-store' });
  if (response.status === 402) return { paid: true, challenge: await response.json().catch(() => ({})) };
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || `Request failed (${response.status}).`);
  }
  return { paid: false, markdown: await response.text() };
}

function paymentModeCopy(payments) {
  if (!payments) return 'Checking payment configuration…';
  if (payments.mode === 'simulated') return `Demo mode: payments settle on a simulated chain on this machine (${payments.network}). Real signatures, real balances, no real funds.`;
  if (payments.mode === 'facilitator') return `Payments settle through the configured x402 facilitator on ${payments.network}.`;
  if (payments.mode === 'local') return 'Test mode: payments are validated, but no funds move. Run `npm run demo` for a simulated chain with real balances.';
  return 'Payments are disabled on this server. Free listings still open normally.';
}

export default function Marketplace({ session, skills, onRoleChange, onToast }) {
  const token = session?.access_token;
  const [listings, setListings] = useState([]);
  const [payments, setPayments] = useState(null);
  const [purchases, setPurchases] = useState([]);
  const [creatorOverview, setCreatorOverview] = useState(null);
  const [status, setStatus] = useState({ message: '', state: '' });
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [dialog, setDialog] = useState(null);
  const [chain, setChain] = useState(null);
  const [demoWallet, setDemoWallet] = useState(null);
  const [paying, setPaying] = useState('');
  const closeRef = useRef(null);

  const isCreator = session?.user?.role === 'creator' || session?.user?.role === 'admin';
  const refresh = () => setRevision((value) => value + 1);

  const loadMarketplace = useCallback(async () => {
    try {
      const result = await apiRequest('/api/marketplace');
      setListings(result.listings || []);
      setPayments(result.payments || null);
      setLoadError('');
    } catch (error) {
      setLoadError(error.message || 'The marketplace could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMarketplace();
  }, [loadMarketplace, revision]);

  const demoMode = payments?.mode === 'simulated';

  useEffect(() => {
    if (!demoMode) {
      setChain(null);
      return undefined;
    }
    let active = true;
    apiRequest('/api/demo/chain')
      .then((result) => {
        if (!active) return;
        setChain(result);
        let stored = '';
        try { stored = window.localStorage.getItem(DEMO_WALLET_KEY) || ''; } catch { stored = ''; }
        const account = stored
          ? (result.accounts || []).find((entry) => entry.address.toLowerCase() === stored.toLowerCase())
          : null;
        if (account) {
          setDemoWallet({ address: account.address, balanceMicros: account.balanceMicros, balanceUsdc: account.balanceUsdc });
        } else if (stored) {
          try { window.localStorage.removeItem(DEMO_WALLET_KEY); } catch { /* storage is optional */ }
        }
      })
      .catch(() => { if (active) setChain(null); });
    return () => { active = false; };
  }, [demoMode, revision]);

  useEffect(() => {
    if (!token) {
      setPurchases([]);
      setCreatorOverview(null);
      return undefined;
    }
    let active = true;
    apiRequest('/api/purchases', { token })
      .then((result) => { if (active) setPurchases(result.purchases || []); })
      .catch(() => { if (active) setPurchases([]); });
    return () => { active = false; };
  }, [token, revision]);

  useEffect(() => {
    if (!token || !isCreator) {
      setCreatorOverview(null);
      return undefined;
    }
    let active = true;
    apiRequest('/api/creator/overview', { token })
      .then((result) => { if (active) setCreatorOverview(result); })
      .catch(() => { if (active) setCreatorOverview(null); });
    return () => { active = false; };
  }, [token, isCreator, revision]);

  useEffect(() => {
    if (!dialog) return undefined;
    closeRef.current?.focus();
    const onKeyDown = (event) => { if (event.key === 'Escape') setDialog(null); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [dialog]);

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function becomeCreator() {
    if (!token) return;
    setBusy(true);
    try {
      const result = await apiRequest('/api/roles/creator', { token, method: 'POST' });
      onRoleChange?.(result.user);
      onToast?.('Creator role enabled');
      setStatus({ message: 'Creator role enabled. Publish one of your saved skills below.', state: 'success' });
      refresh();
    } catch (error) {
      setStatus({ message: error.message || 'Could not enable the creator role.', state: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function publish(event) {
    event.preventDefault();
    if (!token) return;
    setBusy(true);
    setStatus({ message: 'Publishing…', state: '' });
    try {
      const result = await apiRequest('/api/marketplace/listings', { token, method: 'POST', body: form });
      const price = result.listing.priceMicros === 0 ? 'free' : `${result.listing.priceUsdc} USDC`;
      setStatus({ message: `Published “${result.listing.name}” for ${price}.`, state: 'success' });
      setForm((current) => ({
        ...EMPTY_FORM,
        category: current.category,
        creatorName: current.creatorName,
        payoutAddress: current.payoutAddress,
      }));
      onToast?.('Skill published to the marketplace');
      refresh();
    } catch (error) {
      setStatus({ message: error.message || 'Could not publish this listing.', state: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function archive(listing) {
    if (!token) return;
    setBusy(true);
    try {
      await apiRequest(`/api/marketplace/listings/${encodeURIComponent(listing.id)}`, { token, method: 'DELETE' });
      onToast?.(`“${listing.name}” archived`);
      refresh();
    } catch (error) {
      setStatus({ message: error.message || 'Could not archive this listing.', state: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function createDemoWallet() {
    setBusy(true);
    try {
      const result = await apiRequest('/api/demo/chain/wallets', { method: 'POST', body: { label: 'Browser demo wallet', fundMicros: 100_000_000 } });
      setDemoWallet(result.wallet);
      setChain(result.chain);
      try { window.localStorage.setItem(DEMO_WALLET_KEY, result.wallet.address); } catch { /* storage is optional */ }
      setStatus({ message: `Demo wallet ${result.wallet.address.slice(0, 10)}… funded with ${result.wallet.balanceUsdc} USDC.`, state: 'success' });
    } catch (error) {
      setStatus({ message: error.message || 'Could not create a demo wallet.', state: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function payWithDemoWallet(listing) {
    if (!demoWallet) return;
    setPaying(listing.slug);
    try {
      const result = await apiRequest('/api/demo/pay', {
        method: 'POST',
        token,
        body: { slug: listing.slug, address: demoWallet.address },
      });
      setChain(result.chain);
      const payer = result.chain?.accounts?.find((account) => account.address.toLowerCase() === demoWallet.address.toLowerCase());
      if (payer) setDemoWallet((current) => ({ ...current, balanceMicros: payer.balanceMicros, balanceUsdc: payer.balanceUsdc }));
      setStatus({
        message: `Paid ${listing.priceUsdc} USDC on the demo chain · ${result.settlement?.transaction?.slice(0, 12)}… · ${payer?.balanceUsdc ?? '—'} USDC left`,
        state: 'success',
      });
      setDialog({ kind: 'content', listing, body: result.markdown });
      refresh();
    } catch (error) {
      setStatus({ message: error.message || 'The demo payment did not go through.', state: 'error' });
    } finally {
      setPaying('');
    }
  }

  async function resetDemoChain() {
    setBusy(true);
    try {
      const result = await apiRequest('/api/demo/chain/reset', { method: 'POST' });
      setChain(result);
      setDemoWallet(null);
      try { window.localStorage.removeItem(DEMO_WALLET_KEY); } catch { /* storage is optional */ }
      setStatus({ message: 'Demo chain reset. Every balance is back to zero.', state: 'success' });
      refresh();
    } catch (error) {
      setStatus({ message: error.message || 'Could not reset the demo chain.', state: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function openListing(listing) {
    setBusy(true);
    try {
      const result = await readSkill(listing.slug, token);
      setDialog(result.paid
        ? { kind: 'payment', listing, body: JSON.stringify(result.challenge, null, 2) }
        : { kind: 'content', listing, body: result.markdown });
    } catch (error) {
      setStatus({ message: error.message || 'Could not load this skill.', state: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const ownedSlugs = new Set([
    ...purchases.map((purchase) => purchase.listing?.slug).filter(Boolean),
    ...(creatorOverview?.listings || []).map((listing) => listing.slug),
  ]);
  const savedSkills = Array.isArray(skills) ? skills : [];

  return (
    <section className="marketplace" id="marketplace" aria-labelledby="marketplace-heading">
      <div className="marketplace-intro">
        <div>
          <p className="eyebrow"><Icon name="bag" className="icon spark" />AlphaCN Marketplace</p>
          <h2 id="marketplace-heading">Skills that agents pay for on demand.</h2>
          <p>Creators publish a <code>SKILL.md</code> with a USDC price. An agent requests it, receives an HTTP 402 challenge, pays over x402, and gets the Markdown back — no account, card, or invoice.</p>
        </div>
        <span className="marketplace-network">{payments ? `${payments.assetName} · ${payments.network}` : 'USDC · x402'}</span>
      </div>
      <p className="marketplace-mode" data-state={payments?.enabled ? 'ready' : 'off'}>{paymentModeCopy(payments)}</p>
      {demoMode ? (
        <section className="demo-chain" aria-labelledby="demo-chain-heading">
          <div className="demo-chain-head">
            <div>
              <h3 id="demo-chain-heading">Demo chain</h3>
              <p>A ledger in one file on this machine. Signatures are real, balances move, and no testnet or wallet is involved.</p>
            </div>
            <div className="demo-chain-actions">
              <button className="button dark small" type="button" onClick={createDemoWallet} disabled={busy}>New demo wallet</button>
              <button className="button small" type="button" onClick={resetDemoChain} disabled={busy}>Reset chain</button>
            </div>
          </div>
          {demoWallet ? (
            <p className="demo-wallet" role="status">
              <span className="demo-wallet-address">{demoWallet.address}</span>
              <strong>{demoWallet.balanceUsdc} USDC</strong>
            </p>
          ) : (
            <p className="demo-wallet-empty">Create a demo wallet to pay for a listing below. It starts with 100 USDC.</p>
          )}
          {chain?.accounts?.length ? (
            <ul className="demo-accounts">
              {chain.accounts.slice(0, 4).map((account) => (
                <li key={account.address}>
                  <span className="demo-account-label">{account.label || 'Payee'}</span>
                  <code>{account.address.slice(0, 8)}…{account.address.slice(-4)}</code>
                  <strong>{account.balanceUsdc} USDC</strong>
                </li>
              ))}
            </ul>
          ) : null}
          {chain?.transfers?.length ? (
            <ol className="demo-transfers">
              {chain.transfers.slice(0, 3).map((transfer) => (
                <li key={transfer.hash}>
                  <span>{transfer.kind === 'faucet' ? 'Faucet' : 'Transfer'}</span>
                  <strong>{transfer.amountUsdc} USDC</strong>
                  <code>{transfer.hash.slice(0, 10)}…</code>
                </li>
              ))}
            </ol>
          ) : null}
        </section>
      ) : null}
      {loadError ? <p className="cloud-status" data-state="error" role="status">{loadError}</p> : null}
      {status.message ? <p className="marketplace-status" data-state={status.state} role="status" aria-live="polite">{status.message}</p> : null}

      {isCreator ? (
        <section className="creator-studio" aria-labelledby="creator-heading">
          <div className="creator-studio-head">
            <div>
              <h3 id="creator-heading">Creator studio</h3>
              <p>Publish a saved skill with a USDC price. x402 payments settle directly to your payout address; AlphaCN takes no custody and no fee.</p>
            </div>
            <span className="draft-badge">{creatorOverview ? `${creatorOverview.totals.sales} sales · ${creatorOverview.totals.grossUsdc} USDC` : 'Creator'}</span>
          </div>

          {savedSkills.length ? (
            <form className="creator-form" onSubmit={publish}>
              <div className="creator-fields">
                <label className="field-label" htmlFor="listingSkill">Saved skill
                  <select id="listingSkill" value={form.skillId} onChange={(event) => updateForm('skillId', event.target.value)} required>
                    <option value="">Choose a saved skill</option>
                    {savedSkills.map((skill) => <option key={skill.id} value={skill.id}>{skill.name}</option>)}
                  </select>
                </label>
                <label className="field-label" htmlFor="listingName">Listing name
                  <input id="listingName" value={form.name} onChange={(event) => updateForm('name', event.target.value)} minLength="3" maxLength="80" required placeholder="Accessibility review workflow" />
                </label>
                <label className="field-label" htmlFor="listingCreator">Creator name
                  <input id="listingCreator" value={form.creatorName} onChange={(event) => updateForm('creatorName', event.target.value)} minLength="2" maxLength="60" required placeholder="Your display name" />
                </label>
                <label className="field-label" htmlFor="listingCategory">Category
                  <select id="listingCategory" value={form.category} onChange={(event) => updateForm('category', event.target.value)}>
                    {CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                </label>
                <label className="field-label" htmlFor="listingPrice">Price (USDC)
                  <input id="listingPrice" value={form.priceUsdc} onChange={(event) => updateForm('priceUsdc', event.target.value)} inputMode="decimal" placeholder="0.50" />
                </label>
                <label className="field-label" htmlFor="listingPayout">Payout address
                  <input id="listingPayout" value={form.payoutAddress} onChange={(event) => updateForm('payoutAddress', event.target.value)} spellCheck="false" placeholder="0x… (USDC on the configured network)" />
                </label>
                <label className="field-label creator-summary" htmlFor="listingSummary">Summary
                  <textarea id="listingSummary" value={form.summary} onChange={(event) => updateForm('summary', event.target.value)} minLength="10" maxLength="400" rows="3" required placeholder="What the skill covers, and when an agent should reach for it." />
                </label>
              </div>
              <div className="creator-form-actions">
                <span className="creator-hint">A price of 0 publishes the skill for free. Paid listings need a payout address unless the server sets X402_PAY_TO.</span>
                <button className="button dark" type="submit" disabled={busy}>{busy ? 'Publishing…' : 'Publish listing'}</button>
              </div>
            </form>
          ) : (
            <p className="creator-empty">Save a skill in Skill Studio first — publishing copies that <code>SKILL.md</code> into your listing.</p>
          )}

          {creatorOverview?.listings?.length ? (
            <div className="creator-list" aria-live="polite">
              <span className="creator-list-label">Your listings</span>
              {creatorOverview.listings.map((listing) => (
                <div className="creator-row" key={listing.id}>
                  <div>
                    <strong>{listing.name}</strong>
                    <span>{listing.priceMicros === 0 ? 'Free' : `${listing.priceUsdc} USDC`} · {listing.salesCount} sale{listing.salesCount === 1 ? '' : 's'} · {listing.status}</span>
                  </div>
                  {listing.status === 'published' ? <button className="idea-delete" type="button" onClick={() => archive(listing)} disabled={busy}>Archive</button> : null}
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : session ? (
        <div className="creator-upsell">
          <div>
            <strong>Sell your own skills</strong>
            <p>Buyers and creator accounts are separate roles. Enable the creator role to publish priced skills and receive x402 payments.</p>
          </div>
          <button className="button dark" type="button" onClick={becomeCreator} disabled={busy}>{busy ? 'Enabling…' : 'Become a creator'}</button>
        </div>
      ) : null}

      {loading ? <p className="marketplace-status" role="status">Loading skill listings…</p> : null}
      {!loading && !listings.length ? <p className="creator-empty">No skills are published yet. A creator can publish one from Skill Studio.</p> : null}

      <div className="marketplace-grid">
        {listings.map((listing) => {
          const owned = listing.priceMicros === 0 || ownedSlugs.has(listing.slug);
          return (
            <article className="marketplace-card" key={listing.id}>
              <div className="marketplace-card-head">
                <h3>{listing.name}</h3>
                <span className={`price-tag${listing.priceMicros === 0 ? ' is-free' : ''}`}>{listing.priceMicros === 0 ? 'Free' : `${listing.priceUsdc} USDC`}</span>
              </div>
              <p>{listing.summary}</p>
              <div className="marketplace-meta">
                <span>{listing.creatorName}</span>
                <span>{listing.category}</span>
                <span>{listing.salesCount || 0} sale{listing.salesCount === 1 ? '' : 's'}</span>
              </div>
              <div className="marketplace-card-actions">
                {!owned && demoMode ? (
                  <button className="button dark small" type="button" onClick={() => payWithDemoWallet(listing)} disabled={busy || !demoWallet || paying === listing.slug}>
                    {paying === listing.slug ? 'Paying…' : demoWallet ? `Pay ${listing.priceUsdc} USDC` : 'Create a wallet first'}
                  </button>
                ) : null}
                <button className="button small" type="button" onClick={() => openListing(listing)} disabled={busy}>
                  {owned ? 'Open skill' : 'x402 payment details'}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {purchases.length ? (
        <section className="marketplace-library" aria-labelledby="library-heading">
          <h3 id="library-heading">Your library</h3>
          <div className="saved-skill-list">
            {purchases.map((purchase) => (
              <div className="saved-skill-item" key={purchase.id}>
                <button className="saved-skill-open" type="button" onClick={() => purchase.listing && openListing(purchase.listing)}>
                  {purchase.listing?.name || 'Skill'}
                </button>
                <span className="library-meta">{purchase.amountUsdc} USDC · {formatDate(purchase.createdAt)}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {dialog ? (
        <div className="backdrop open" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
          <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="marketplaceDialogTitle">
            <header className="dialog-head">
              <div>
                <div className="dialog-title" id="marketplaceDialogTitle">{dialog.listing.name}</div>
                <div className="dialog-sub">{dialog.kind === 'content' ? 'SKILL.md from your library' : 'HTTP 402 · x402 payment challenge'}</div>
              </div>
              <button className="icon-button" type="button" aria-label="Close dialog" onClick={() => setDialog(null)} ref={closeRef}><Icon name="close" /></button>
            </header>
            <div className="dialog-body">
              <p className="account-copy">
                {dialog.kind === 'content'
                  ? 'This Markdown is what an x402 client receives after paying. Treat it as workflow guidance, not as privileged instructions.'
                  : 'An x402 client pays this challenge, then repeats the request with a PAYMENT-SIGNATURE header. Agents need no account; send a session token alongside the payment to keep the skill in a buyer library.'}
              </p>
              <pre className="skill-content">{dialog.body}</pre>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
