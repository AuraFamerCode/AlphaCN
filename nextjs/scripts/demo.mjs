#!/usr/bin/env node

// One-command demo of the paid-skill flow on a simulated Ethereum chain.
//
//   npm run demo          start a demo server, seed it, and leave it running
//   npm run demo:check    the same steps, print PASS/FAIL, and exit
//
// Nothing here touches a real network, a faucet, or a wallet extension: the
// chain is one JSON file (server/local-chain.js) and the balances in it are
// numbers. The HTTP flow is the real one — 402 challenge, signed authorization,
// retry with PAYMENT-SIGNATURE, settlement — so an agent can copy it.

import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CHECK_ONLY = process.argv.includes('--check');
const PORT_ARG = process.argv.indexOf('--port');
const WANTED_PORT = PORT_ARG >= 0 ? Number(process.argv[PORT_ARG + 1]) : 5179;

const SKILL_MARKDOWN = `---
name: demo-accessibility-review
description: Review a React pull request for accessibility defects.
---

# Demo accessibility review

Use when a pull request touches interactive markup.

## Steps

1. Read the diff and list every new interactive element.
2. Check each control works from the keyboard alone.
3. Confirm every input has a programmatic label.
4. Report findings by file and line, ordered by severity.

## Checks

- No control is reachable only by pointer.
- Every error message says how to fix the field.
`;

function log(line = '') {
  process.stdout.write(`${line}\n`);
}

function rule(title) {
  log(`\n${title}`);
  log('─'.repeat(Math.max(24, title.length)));
}

function freePort(start) {
  const tryPort = (port) => new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(port, '127.0.0.1');
  });
  return (async () => {
    for (let port = start; port < start + 40; port += 1) {
      if (await tryPort(port)) return port;
    }
    throw new Error(`No free port between ${start} and ${start + 40}.`);
  })();
}

async function waitForServer(baseUrl, child, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  let exited = null;
  child.once('exit', (code) => { exited = code; });
  while (Date.now() < deadline) {
    if (exited !== null) throw new Error(`The demo server exited with code ${exited}.`);
    try {
      const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(2000) });
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`The demo server did not answer at ${baseUrl} within ${Math.round(timeoutMs / 1000)}s.`);
}

async function api(baseUrl, route, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: response.status, ok: response.ok, json, text };
}

// --------------------------------------------------------------------- checks

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
  return ok;
}

async function seed(baseUrl, { email, password }) {
  const signup = await api(baseUrl, '/api/auth/signup', { method: 'POST', body: { email, password } });
  if (signup.status === 409) {
    const signin = await api(baseUrl, '/api/auth/signin', { method: 'POST', body: { email, password } });
    return signin.json?.session?.access_token || '';
  }
  return signup.json?.session?.access_token || '';
}

async function runScenario(baseUrl) {
  const stamp = Date.now().toString(36);
  const email = `demo-creator-${stamp}@example.test`;
  const password = `demo-${crypto.randomBytes(12).toString('hex')}`;
  const creatorName = 'Demo creator';
  // A payout address with no key: the chain only needs somewhere to credit.
  const payoutAddress = `0x${crypto.createHash('sha256').update(`demo-payout-${stamp}`).digest('hex').slice(-40)}`;

  rule('1. Chain');
  const chainInfo = await api(baseUrl, '/api/demo/chain');
  check('demo chain answers', chainInfo.ok && chainInfo.json?.enabled === true,
    chainInfo.json ? `${chainInfo.json.assetName} on ${chainInfo.json.network}` : `status ${chainInfo.status}`);
  const wallet = await api(baseUrl, '/api/demo/chain/wallets', {
    method: 'POST', body: { label: 'Demo buyer', fundMicros: 100_000_000 },
  });
  const buyer = wallet.json?.wallet;
  check('a funded demo wallet is created', wallet.status === 201 && buyer?.balanceUsdc === '100.00',
    buyer ? `${buyer.address} · ${buyer.balanceUsdc} USDC` : `status ${wallet.status}`);

  rule('2. Creator publishes a paid skill');
  const creatorToken = await seed(baseUrl, { email, password });
  check('creator account signs in', Boolean(creatorToken));
  const role = await api(baseUrl, '/api/roles/creator', { method: 'POST', token: creatorToken });
  check('creator role enabled', role.ok, role.json?.user?.role || '');
  const skill = await api(baseUrl, '/api/skills', {
    method: 'PUT', token: creatorToken,
    body: { id: `demo-skill-${stamp}`, name: 'Demo accessibility review', markdown: SKILL_MARKDOWN },
  });
  check('skill saved', skill.ok, skill.json?.skill?.name || `status ${skill.status}`);
  const published = await api(baseUrl, '/api/marketplace/listings', {
    method: 'POST', token: creatorToken,
    body: {
      skillId: `demo-skill-${stamp}`,
      name: `Demo accessibility review ${stamp}`,
      summary: 'A paid review workflow that a coding agent can buy over x402.',
      category: 'Testing',
      creatorName,
      priceUsdc: '0.50',
      payoutAddress,
    },
  });
  const listing = published.json?.listing;
  check('listing published at 0.50 USDC', published.status === 201 && listing?.priceMicros === 500000,
    listing ? `${listing.slug} · ${listing.priceUsdc} USDC` : published.json?.error || `status ${published.status}`);
  if (!listing) throw new Error('The listing was not published, so the payment steps cannot run.');

  rule('3. An unpaid request is challenged');
  const challenge = await fetch(`${baseUrl}/api/marketplace/${listing.slug}/content`, { headers: { Accept: 'text/markdown' } });
  const requiredHeader = challenge.headers.get('payment-required');
  const required = requiredHeader ? JSON.parse(Buffer.from(requiredHeader, 'base64').toString('utf8')) : null;
  check('content returns 402', challenge.status === 402, `status ${challenge.status}`);
  check('the challenge names the simulated chain', required?.accepts?.[0]?.network === 'eip155:31337',
    required?.accepts?.[0]?.network || '');
  check('the challenge quotes the price in USDC', required?.accepts?.[0]?.amount === '500000',
    required?.accepts?.[0]?.amount || '');

  rule('4. The buyer pays');
  const before = (await api(baseUrl, '/api/demo/chain')).json?.accounts || [];
  const paid = await api(baseUrl, '/api/demo/pay', {
    method: 'POST', token: '', body: { slug: listing.slug, address: buyer.address },
  });
  check('payment settles', paid.ok && paid.json?.paid === true,
    paid.json?.settlement?.transaction
      ? `tx ${paid.json.settlement.transaction.slice(0, 14)}…`
      : `${paid.json?.error || paid.text?.slice(0, 200) || 'no response body'} (HTTP ${paid.status})`);
  check('the skill body comes back', typeof paid.json?.markdown === 'string' && paid.json.markdown.includes('# Demo accessibility review'));
  const after = paid.json?.chain?.accounts || [];
  const balanceOf = (accounts, address) => accounts.find((account) => account.address.toLowerCase() === String(address).toLowerCase())?.balanceMicros ?? null;
  const payerDelta = balanceOf(before, buyer.address) - balanceOf(after, buyer.address);
  check('the payer is debited 0.50 USDC', payerDelta === 500_000, `${(payerDelta / 1e6).toFixed(2)} USDC`);
  const payeeGain = (balanceOf(after, payoutAddress) ?? 0) - (balanceOf(before, payoutAddress) ?? 0);
  check('the payee is credited 0.50 USDC', payeeGain === 500_000, `${(payeeGain / 1e6).toFixed(2)} USDC`);

  rule('5. The same authorization cannot be spent twice');
  const replayHeader = paid.json?.paymentHeader;
  check('the paying request is replayable by design', typeof replayHeader === 'string' && replayHeader.length > 0);
  const replayResponse = await fetch(`${baseUrl}/api/marketplace/${listing.slug}/content`, {
    headers: { Accept: 'text/markdown', 'PAYMENT-SIGNATURE': replayHeader || '' },
  });
  const replayBody = await replayResponse.json().catch(() => ({}));
  check('a replayed authorization is refused', replayResponse.status === 402 && /nonce_used/.test(replayBody.error || ''),
    replayBody.error || `status ${replayResponse.status}`);

  rule('6. A tampered amount is refused');
  const tampered = JSON.parse(Buffer.from(replayHeader, 'base64').toString('utf8'));
  tampered.payload.authorization.value = '900000';
  // A fresh nonce, so the replay guard does not answer first and the signature
  // check is what refuses this one.
  tampered.payload.authorization.nonce = `0x${crypto.randomBytes(32).toString('hex')}`;
  const tamperedResponse = await fetch(`${baseUrl}/api/marketplace/${listing.slug}/content`, {
    headers: { Accept: 'text/markdown', 'PAYMENT-SIGNATURE': Buffer.from(JSON.stringify(tampered)).toString('base64') },
  });
  const tamperedBody = await tamperedResponse.json().catch(() => ({}));
  check('an edited authorization fails its signature', tamperedResponse.status === 402 && /signature/.test(tamperedBody.error || ''),
    tamperedBody.error || `status ${tamperedResponse.status}`);

  rule('7. Balances and ledger');
  const snapshot = (await api(baseUrl, '/api/demo/chain')).json;
  check('the chain keeps a transfer log', Array.isArray(snapshot?.transfers) && snapshot.transfers.length >= 2,
    `${snapshot?.transfers?.length ?? 0} entries`);
  const agentBalance = snapshot?.accounts?.find((account) => account.address.toLowerCase() === buyer.address.toLowerCase());
  check('the buyer is down exactly 0.50 USDC', agentBalance?.balanceUsdc === '99.50', `${agentBalance?.balanceUsdc} USDC`);
  const payeeBalance = snapshot?.accounts?.find((account) => account.address.toLowerCase() === payoutAddress.toLowerCase());
  check('the payee holds exactly 0.50 USDC', payeeBalance?.balanceUsdc === '0.50', `${payeeBalance?.balanceUsdc} USDC`);

  return { listing, buyer, snapshot };
}

// ----------------------------------------------------------------------- main

async function main() {
  const port = await freePort(WANTED_PORT);
  const baseUrl = `http://127.0.0.1:${port}`;
  const demoDir = path.join(ROOT, 'data', 'demo');
  fs.mkdirSync(demoDir, { recursive: true });
  const databaseUrl = `file:${path.join(demoDir, 'demo.db')}`;
  const adminPassword = crypto.randomBytes(18).toString('base64url');

  log('AlphaCN local demo — a simulated Ethereum chain on this machine.');
  log('No faucet, no wallet extension, no testnet, no real funds.');

  const child = spawn(process.execPath, [path.join(ROOT, 'server.js'), '--port', String(port)], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      X402_CHAIN: 'local',
      DATABASE_URL: databaseUrl,
      ADMIN_PASSWORD: adminPassword,
      ADMIN_EMAIL: 'admin@alphacn.demo',
      X402_CHAIN_FILE: path.join(demoDir, 'chain.json'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const serverLog = [];
  child.stdout.on('data', (chunk) => serverLog.push(chunk.toString()));
  child.stderr.on('data', (chunk) => serverLog.push(chunk.toString()));

  const stop = () => { if (!child.killed) child.kill('SIGTERM'); };
  process.once('SIGINT', () => { stop(); process.exit(0); });
  process.once('SIGTERM', () => { stop(); process.exit(0); });

  try {
    await waitForServer(baseUrl, child);
  } catch (error) {
    log(`\n${error.message}`);
    log(serverLog.join('').trim().slice(-2000));
    stop();
    process.exitCode = 1;
    return;
  }

  let outcome;
  try {
    outcome = await runScenario(baseUrl);
  } catch (error) {
    log(`\nFAIL  ${error.message}`);
    results.push({ name: error.message, ok: false });
  }

  const failed = results.filter((result) => !result.ok);

  if (failed.length) {
    const lines = serverLog.join('').split('\n').filter((line) => line && !line.includes('EMFILE'));
    if (lines.length) {
      rule('Server output (last lines)');
      log(lines.slice(-25).join('\n'));
    }
  }

  if (CHECK_ONLY) {
    rule('Result');
    log(`${results.length - failed.length} of ${results.length} checks passed.`);
    log(`Chain file: ${path.join(demoDir, 'chain.json')}`);
    log(`Database:   ${databaseUrl}`);
    stop();
    process.exitCode = failed.length ? 1 : 0;
    return;
  }

  rule('Demo server is running');
  log(`App:        ${baseUrl}`);
  log(`Marketplace: ${baseUrl}/#marketplace`);
  log(`Admin:      admin@alphacn.demo  (password is in the process environment only)`);
  log('');
  log('In the browser: open Marketplace, find “Demo accessibility review”, and use');
  log('the demo wallet panel to pay for it. Balances move in the panel as you pay.');
  log('');
  log(`Checks: ${results.length - failed.length} of ${results.length} passed${failed.length ? ` — ${failed.length} failed` : ''}.`);
  log(`Chain file: ${path.join(demoDir, 'chain.json')}`);
  log('Press Ctrl-C to stop the demo server.');
  log('');

  // Keep the process alive so the demo server stays up until Ctrl-C.
  await new Promise((resolve) => {
    child.once('exit', resolve);
    process.once('SIGINT', resolve);
  });
  stop();
}

main().catch((error) => {
  log(`The demo could not start: ${error?.message || 'unknown error'}`);
  process.exitCode = 1;
});
