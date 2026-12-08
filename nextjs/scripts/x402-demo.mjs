#!/usr/bin/env node

// Local x402 demo client.
//
// Requests a paid skill listing, prints the HTTP 402 challenge, builds a payment
// payload, and retries with PAYMENT-SIGNATURE. Against a server in `simulated`
// mode (X402_CHAIN=local, which `npm run demo` sets) it creates a demo wallet,
// signs a real authorization through the demo chain, and a real balance moves.
// Against `local` mode it sends a well-formed payload whose signature is never
// checked, because that mode moves nothing.
//
//   npm run x402:demo -- <listing-slug> [--token <session-token>]
//
// Environment: ALPHACN_URL (default http://localhost:5178), ALPHACN_TOKEN,
// X402_DEMO_PAYER (a fixed address for local mode).

import crypto from 'node:crypto';

const args = process.argv.slice(2);
const slug = args.find((argument) => !argument.startsWith('--'));
const tokenIndex = args.indexOf('--token');
const token = tokenIndex >= 0 ? args[tokenIndex + 1] : process.env.ALPHACN_TOKEN;
const baseUrl = (process.env.ALPHACN_URL || 'http://localhost:5178').replace(/\/+$/, '');
const fixedPayer = process.env.X402_DEMO_PAYER || '';

function decode(header) {
  return JSON.parse(Buffer.from(header, 'base64').toString('utf8'));
}

function encode(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64');
}

async function readPayments() {
  const response = await fetch(`${baseUrl}/api/config`, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`The server at ${baseUrl} answered ${response.status}. Is it running?`);
  const config = await response.json();
  return config.payments || { mode: 'unknown' };
}

async function makeSigner(payments) {
  if (payments.mode === 'simulated') {
    const created = await fetch(`${baseUrl}/api/demo/chain/wallets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'x402 demo client', fundMicros: 100_000_000 }),
    });
    if (!created.ok) throw new Error(`Could not create a demo wallet: ${await created.text()}`);
    const { wallet } = await created.json();
    console.log(`Demo wallet ${wallet.address} funded with ${wallet.balanceUsdc} USDC\n`);
    return {
      address: wallet.address,
      describe: `simulated chain (${payments.network})`,
      async sign(authorization) {
        const response = await fetch(`${baseUrl}/api/demo/chain/sign`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ address: wallet.address, authorization }),
        });
        if (!response.ok) throw new Error(`The demo chain refused to sign: ${await response.text()}`);
        const { signature } = await response.json();
        return signature;
      },
    };
  }

  const address = fixedPayer || `0x${crypto.randomBytes(20).toString('hex')}`;
  return {
    address,
    describe: `${payments.mode} mode, where the signature is not checked`,
    async sign() {
      return `0x${'ab'.repeat(65)}`;
    },
  };
}

async function main() {
  if (!slug) {
    console.error('Usage: npm run x402:demo -- <listing-slug> [--token <session-token>]');
    console.error('Find a slug with: curl -s http://localhost:5178/api/marketplace');
    process.exitCode = 1;
    return;
  }

  const payments = await readPayments();
  if (payments.mode === 'disabled') {
    console.error('Payments are disabled on this server. Start it with X402_CHAIN=local, or run `npm run demo`.');
    process.exitCode = 1;
    return;
  }

  const signer = await makeSigner(payments);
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

  console.log(`402 Payment Required — ${Number(requirement.amount) / 1e6} ${payments.assetName || 'USDC'} on ${requirement.network}`);
  console.log(`Pay ${requirement.payTo} in ${requirement.asset}`);
  console.log(`Signing as ${signer.address} on the ${signer.describe}\n`);

  const now = Math.floor(Date.now() / 1000);
  const authorization = {
    from: signer.address,
    to: requirement.payTo,
    value: String(requirement.amount),
    validAfter: String(now - 60),
    validBefore: String(now + 300),
    nonce: `0x${crypto.randomBytes(32).toString('hex')}`,
  };
  const signature = await signer.sign(authorization);

  const payment = {
    x402Version: 2,
    resource: required.resource,
    accepted: requirement,
    payload: { signature, authorization },
  };
  const paymentHeader = encode(payment);

  const second = await fetch(url, {
    headers: { ...headers, 'PAYMENT-SIGNATURE': paymentHeader },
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

  if (payments.mode === 'simulated') {
    console.log('\nA replayed authorization is refused. Try it:');
    console.log(`  curl -s -o /dev/null -w '%{http_code}\\n' -H 'PAYMENT-SIGNATURE: ${paymentHeader}' ${url}`);
    console.log('It returns 402 with invalid_exact_evm_payload_authorization_nonce_used.');
  }
}

main().catch((error) => {
  console.error(error?.message || 'The x402 demo client failed.');
  process.exitCode = 1;
});
