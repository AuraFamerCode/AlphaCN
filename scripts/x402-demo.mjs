#!/usr/bin/env node

// Local x402 demo client.
//
// Requests a paid skill listing, prints the HTTP 402 challenge, builds a
// payment payload, and retries with PAYMENT-SIGNATURE. It only works against a
// server in local settlement mode (the default outside production): local mode
// validates the payload shape but neither verifies the signature nor moves
// funds. A real x402 client signs an EIP-3009 authorization with a wallet.
//
//   npm run x402:demo -- <listing-slug> [--token <session-token>]

import crypto from 'node:crypto';

const args = process.argv.slice(2);
const slug = args.find((argument) => !argument.startsWith('--'));
const tokenIndex = args.indexOf('--token');
const token = tokenIndex >= 0 ? args[tokenIndex + 1] : process.env.ALPHACN_TOKEN;
const baseUrl = (process.env.ALPHACN_URL || 'http://localhost:5178').replace(/\/+$/, '');
const payer = process.env.X402_DEMO_PAYER || `0x${crypto.randomBytes(20).toString('hex')}`;

function decode(header) {
  return JSON.parse(Buffer.from(header, 'base64').toString('utf8'));
}

async function main() {
  if (!slug) {
    console.error('Usage: npm run x402:demo -- <listing-slug> [--token <session-token>]');
    process.exitCode = 1;
    return;
  }

  const url = `${baseUrl}/api/marketplace/${encodeURIComponent(slug)}/content`;
  const headers = { Accept: 'text/markdown' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const first = await fetch(url, { headers });
  if (first.ok) {
    console.log('No payment needed: free listing, or this account already owns it.\n');
    console.log(await first.text());
    return;
  }
  if (first.status !== 402) {
    console.error(`Unexpected ${first.status}: ${await first.text()}`);
    process.exitCode = 1;
    return;
  }

  const requiredHeader = first.headers.get('payment-required');
  if (!requiredHeader) {
    console.error('The server did not send a PAYMENT-REQUIRED header.');
    process.exitCode = 1;
    return;
  }

  const required = decode(requiredHeader);
  const requirement = (required.accepts || []).find((option) => option.amount !== undefined);
  if (!requirement) {
    console.error('The server did not offer an x402 v2 payment requirement.');
    process.exitCode = 1;
    return;
  }

  console.log(`402 Payment Required — ${Number(requirement.amount) / 1e6} USDC on ${requirement.network}`);
  console.log(`Pay ${requirement.payTo} in ${requirement.asset}\n`);

  const now = Math.floor(Date.now() / 1000);
  const payment = {
    x402Version: 2,
    resource: required.resource,
    accepted: requirement,
    payload: {
      signature: `0x${'ab'.repeat(65)}`,
      authorization: {
        from: payer,
        to: requirement.payTo,
        value: requirement.amount,
        validAfter: String(now - 60),
        validBefore: String(now + 300),
        nonce: `0x${crypto.randomBytes(32).toString('hex')}`,
      },
    },
  };

  const second = await fetch(url, {
    headers: {
      ...headers,
      'PAYMENT-SIGNATURE': Buffer.from(JSON.stringify(payment)).toString('base64'),
    },
  });

  if (!second.ok) {
    console.error(`Payment failed (${second.status}): ${await second.text()}`);
    process.exitCode = 1;
    return;
  }

  const settlementHeader = second.headers.get('payment-response');
  if (settlementHeader) {
    const settlement = decode(settlementHeader);
    const mode = second.headers.get('x-alphacn-settlement') || 'unknown';
    console.log(`Settled ${settlement.transaction} (${mode} mode, payer ${settlement.payer})\n`);
  }
  console.log(await second.text());
}

main().catch((error) => {
  console.error(error?.message || 'The x402 demo client failed.');
  process.exitCode = 1;
});
