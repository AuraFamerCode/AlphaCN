'use strict';

// x402 (https://x402.org) payment protocol support.
//
// The resource server advertises a `PAYMENT-REQUIRED` challenge, verifies the
// client's `PAYMENT-SIGNATURE` payload, and settles it one of three ways:
//
//   facilitator  real verification and settlement through an x402 facilitator
//   simulated    a local ledger on this machine (server/local-chain.js): real
//                secp256k1 signatures, real balances, no network and no funds
//   local        payload shape only; no signature check, nothing moves
//
// `simulated` is the demo mode: it needs no faucet, wallet extension, or internet.

const crypto = require('node:crypto');
const localChain = require('./local-chain.js');

const X402_VERSION = 2;
// Ethereum Sepolia is the default testnet for agent payments.
const DEFAULT_NETWORK = 'eip155:11155111';
const DEFAULT_MAX_TIMEOUT_SECONDS = 60;
const MAX_PAYMENT_HEADER_LENGTH = 24_000;

// USDC contract addresses published by Circle for the supported networks.
const USDC_ASSETS = Object.freeze({
  'eip155:1': '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  'eip155:11155111': '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
  'eip155:8453': '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  'eip155:84532': '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
});

// EIP-712 domain names of the USDC contracts above.
const USDC_NAMES = Object.freeze({
  'eip155:1': 'USD Coin',
  'eip155:11155111': 'USDC',
  'eip155:8453': 'USD Coin',
  'eip155:84532': 'USDC',
});

// x402 v1 identified networks by name; v2 uses CAIP-2 identifiers.
const LEGACY_NETWORKS = Object.freeze({
  ethereum: 'eip155:1',
  sepolia: 'eip155:11155111',
  base: 'eip155:8453',
  'base-sepolia': 'eip155:84532',
  local: localChain.NETWORK,
});

const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const SIGNATURE_PATTERN = /^0x[0-9a-fA-F]{130}$/;
const NONCE_PATTERN = /^0x[0-9a-fA-F]{64}$/;
const AMOUNT_PATTERN = /^(0|[1-9]\d{0,17})$/;

function normalizeNetwork(value) {
  const network = String(value ?? '').trim();
  return LEGACY_NETWORKS[network] || network;
}

function legacyNetworkName(network) {
  if (network === 'eip155:1') return 'ethereum';
  if (network === 'eip155:11155111') return 'sepolia';
  if (network === 'eip155:8453') return 'base';
  if (network === 'eip155:84532') return 'base-sepolia';
  if (network === localChain.NETWORK) return 'local';
  return network;
}

function isValidAddress(value) {
  return typeof value === 'string' && ADDRESS_PATTERN.test(value);
}

function readSetting(overrides, key, envKey, fallback = '') {
  if (overrides[key] !== undefined) return overrides[key];
  return process.env[envKey] !== undefined ? process.env[envKey] : fallback;
}

function getPaymentConfig(overrides = {}) {
  // X402_CHAIN=local switches the whole server to the simulated chain: its own
  // network id, asset, and platform payee, so nothing points at a real network.
  const chainSetting = String(readSetting(overrides, 'chain', 'X402_CHAIN', '')).trim().toLowerCase();
  const simulated = chainSetting === 'local' || chainSetting === 'simulated';
  const networkDefault = simulated ? localChain.NETWORK : DEFAULT_NETWORK;
  const payToDefault = simulated ? localChain.addressForLabel('platform') : '';

  const payTo = String(readSetting(overrides, 'payTo', 'X402_PAY_TO', payToDefault)).trim();
  const network = String(readSetting(overrides, 'network', 'X402_NETWORK', networkDefault)).trim();
  const asset = String(readSetting(overrides, 'asset', 'X402_ASSET', simulated ? localChain.ASSET : USDC_ASSETS[network] || '')).trim();
  const assetName = String(readSetting(overrides, 'assetName', 'X402_ASSET_NAME', USDC_NAMES[network] || localChain.ASSET_NAME)).trim();
  const facilitatorUrl = String(readSetting(overrides, 'facilitatorUrl', 'X402_FACILITATOR_URL')).trim().replace(/\/+$/, '');
  const facilitatorToken = String(readSetting(overrides, 'facilitatorToken', 'X402_FACILITATOR_TOKEN')).trim();

  const configuredLocal = process.env.X402_ALLOW_LOCAL_SETTLEMENT;
  const localByDefault = process.env.NODE_ENV !== 'production';
  const allowLocalSettlement = overrides.allowLocalSettlement !== undefined
    ? Boolean(overrides.allowLocalSettlement)
    : configuredLocal === undefined ? localByDefault : configuredLocal !== '0' && configuredLocal !== 'false';

  const modes = simulated ? 'simulated' : facilitatorUrl ? 'facilitator' : allowLocalSettlement ? 'local' : 'disabled';
  return {
    enabled: modes !== 'disabled' && Boolean(asset),
    mode: modes,
    simulated,
    // An explicit chain instance, for tests. Falls back to the process chain.
    localChain: overrides.localChain || null,
    payTo,
    network,
    asset,
    assetName,
    assetVersion: '2',
    facilitatorUrl,
    facilitatorToken,
    allowLocalSettlement,
    maxTimeoutSeconds: Number(overrides.maxTimeoutSeconds ?? process.env.X402_MAX_TIMEOUT_SECONDS ?? DEFAULT_MAX_TIMEOUT_SECONDS),
  };
}

function paymentStatus(config) {
  return {
    enabled: Boolean(config.enabled),
    mode: config.mode,
    network: config.network,
    asset: config.asset,
    assetName: config.assetName,
    payToConfigured: isValidAddress(config.payTo),
    ...(config.mode === 'simulated' ? { chainId: localChain.CHAIN_ID, chain: 'local' } : {}),
  };
}

function buildPaymentRequirement({ priceMicros, payTo, config }) {
  return {
    scheme: 'exact',
    network: config.network,
    amount: String(priceMicros),
    asset: config.asset,
    payTo,
    maxTimeoutSeconds: config.maxTimeoutSeconds,
    extra: { name: config.assetName, version: config.assetVersion, assetTransferMethod: 'eip3009' },
  };
}

function buildPaymentRequired({ priceMicros, payTo, resourceUrl, description, config }) {
  const requirement = buildPaymentRequirement({ priceMicros, payTo, config });
  // Legacy x402 v1 clients read a `maxAmountRequired` entry from the same body.
  const legacyRequirement = {
    scheme: 'exact',
    network: legacyNetworkName(config.network),
    maxAmountRequired: String(priceMicros),
    resource: resourceUrl,
    description,
    mimeType: 'text/markdown',
    payTo,
    maxTimeoutSeconds: config.maxTimeoutSeconds,
    asset: config.asset,
    extra: { name: config.assetName, version: config.assetVersion },
  };
  return {
    x402Version: X402_VERSION,
    error: 'Payment is required to access this skill.',
    resource: {
      url: resourceUrl,
      description,
      mimeType: 'text/markdown',
      serviceName: 'AlphaCN Skills',
      tags: ['skills', 'agents'],
    },
    accepts: [requirement, legacyRequirement],
  };
}

function encodePaymentValue(value) {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64');
}

function decodePaymentValue(value) {
  return JSON.parse(Buffer.from(String(value), 'base64').toString('utf8'));
}

function readPaymentHeader(headers = {}) {
  const header = headers['payment-signature'] ?? headers['x-payment'];
  return typeof header === 'string' && header.trim() ? header.trim() : '';
}

function parsePaymentPayload(raw) {
  if (typeof raw !== 'string' || !raw || raw.length > MAX_PAYMENT_HEADER_LENGTH) return { error: 'invalid_payload' };

  let payload;
  try {
    payload = decodePaymentValue(raw);
  } catch {
    return { error: 'invalid_payload' };
  }
  if (!payload || typeof payload !== 'object') return { error: 'invalid_payload' };

  const version = Number(payload.x402Version);
  if (version !== 1 && version !== 2) return { error: 'invalid_x402_version' };

  const accepted = version === 2 ? payload.accepted : payload;
  const authorization = payload.payload?.authorization;
  if (!accepted || typeof accepted !== 'object' || !authorization || typeof authorization !== 'object') {
    return { error: 'invalid_payload' };
  }

  return {
    value: {
      version,
      payload,
      accepted,
      authorization,
      signature: payload.payload?.signature,
    },
  };
}

function inspectPayment(payment, requirement, { now = Date.now() } = {}) {
  const { accepted, authorization } = payment;

  if (accepted.scheme !== undefined && accepted.scheme !== 'exact') return { error: 'invalid_scheme' };
  if (normalizeNetwork(accepted.network) !== requirement.network) return { error: 'invalid_network' };
  if (accepted.asset !== undefined && String(accepted.asset).toLowerCase() !== requirement.asset.toLowerCase()) {
    return { error: 'invalid_exact_evm_payload_asset_mismatch' };
  }

  // x402 v1 payloads carry no amount; the requirement is authoritative there.
  const advertisedAmount = String(accepted.amount ?? accepted.maxAmountRequired ?? requirement.amount);
  if (!AMOUNT_PATTERN.test(advertisedAmount) || BigInt(advertisedAmount) < BigInt(requirement.amount)) {
    return { error: 'invalid_exact_evm_payload_authorization_value_mismatch' };
  }

  const { from, to, value, validAfter, validBefore, nonce } = authorization;
  if (!isValidAddress(from)) return { error: 'invalid_payload' };
  if (!isValidAddress(to) || to.toLowerCase() !== requirement.payTo.toLowerCase()) {
    return { error: 'invalid_exact_evm_payload_recipient_mismatch' };
  }
  if (!AMOUNT_PATTERN.test(String(value ?? '')) || BigInt(value) < BigInt(requirement.amount)) {
    return { error: 'invalid_exact_evm_payload_authorization_value_mismatch' };
  }
  if (!NONCE_PATTERN.test(String(nonce ?? ''))) return { error: 'invalid_exact_evm_payload_authorization_nonce' };
  if (!SIGNATURE_PATTERN.test(String(payment.signature ?? ''))) return { error: 'invalid_exact_evm_payload_signature' };

  const seconds = Math.floor(now / 1000);
  const after = Number(validAfter);
  const before = Number(validBefore);
  if (!Number.isFinite(after) || !Number.isFinite(before)) return { error: 'invalid_payload' };
  if (seconds < after) return { error: 'invalid_exact_evm_payload_authorization_valid_after' };
  if (seconds >= before) return { error: 'invalid_exact_evm_payload_authorization_valid_before' };

  return {
    value: {
      payer: from,
      nonce: String(nonce),
      amountMicros: Number(requirement.amount),
    },
  };
}

function normalizePayloadForRequirements(payload, requirement) {
  const accepted = payload.x402Version === 2 ? payload.accepted : payload;
  if (!accepted || typeof accepted !== 'object') return payload;
  const normalizedAccepted = { ...accepted, network: requirement.network };
  return payload.x402Version === 2
    ? { ...payload, accepted: normalizedAccepted }
    : { ...payload, network: requirement.network };
}

async function callFacilitator(config, route, body) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (config.facilitatorToken) headers.Authorization = `Bearer ${config.facilitatorToken}`;

  const response = await fetch(`${config.facilitatorUrl}${route}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw Object.assign(new Error(`Facilitator ${route} responded with ${response.status}.`), { status: response.status });
  }
  return response.json();
}

function localTransactionId({ payer, nonce, amountMicros }) {
  return `0x${crypto.createHash('sha256').update(`${payer.toLowerCase()}:${nonce}:${amountMicros}`).digest('hex')}`;
}

async function settlePayment({ payload, requirement, config, payer }) {
  if (config.mode === 'simulated') {
    const chain = config.localChain || localChain.getLocalChain();
    const settled = chain.settle({
      authorization: payload?.payload?.authorization,
      signature: payload?.payload?.signature,
      memo: requirement.description || '',
    });
    if (!settled.success) {
      return {
        success: false,
        errorReason: settled.errorReason,
        transaction: '',
        network: requirement.network,
        payer: settled.payer || payer,
        settlement: 'simulated',
      };
    }
    return {
      success: true,
      transaction: settled.transaction,
      network: requirement.network,
      payer: settled.payer,
      settlement: 'simulated',
    };
  }

  if (config.mode === 'facilitator') {
    const request = {
      x402Version: X402_VERSION,
      paymentPayload: normalizePayloadForRequirements(payload, requirement),
      paymentRequirements: requirement,
    };
    const verification = await callFacilitator(config, '/verify', request);
    if (!verification?.isValid) {
      return {
        success: false,
        errorReason: verification?.invalidReason || 'invalid_payload',
        transaction: '',
        network: requirement.network,
        payer: verification?.payer || payer,
        settlement: 'facilitator',
      };
    }

    const settled = await callFacilitator(config, '/settle', request);
    if (!settled?.success) {
      return {
        success: false,
        errorReason: settled?.errorReason || 'invalid_transaction_state',
        transaction: settled?.transaction || '',
        network: settled?.network || requirement.network,
        payer: settled?.payer || verification.payer || payer,
        settlement: 'facilitator',
      };
    }

    return {
      success: true,
      transaction: settled.transaction || '',
      network: settled.network || requirement.network,
      payer: settled.payer || verification.payer || payer,
      settlement: 'facilitator',
    };
  }

  if (config.mode !== 'local') {
    throw Object.assign(new Error('No x402 settlement backend is configured.'), { status: 503 });
  }

  return {
    success: true,
    transaction: localTransactionId({ payer, nonce: payload.payload?.authorization?.nonce || '', amountMicros: requirement.amount }),
    network: requirement.network,
    payer,
    settlement: 'local',
  };
}

function settlementPayload(settlement) {
  return {
    success: Boolean(settlement.success),
    transaction: settlement.transaction || '',
    network: settlement.network,
    payer: settlement.payer || '',
    ...(settlement.success ? {} : { errorReason: settlement.errorReason || 'invalid_payload' }),
  };
}

module.exports = {
  DEFAULT_NETWORK,
  USDC_ASSETS,
  X402_VERSION,
  buildPaymentRequired,
  buildPaymentRequirement,
  decodePaymentValue,
  encodePaymentValue,
  getPaymentConfig,
  inspectPayment,
  isValidAddress,
  legacyNetworkName,
  normalizeNetwork,
  parsePaymentPayload,
  paymentStatus,
  readPaymentHeader,
  settlePayment,
  settlementPayload,
};
