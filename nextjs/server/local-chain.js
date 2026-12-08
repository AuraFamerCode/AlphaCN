'use strict';

// A simulated Ethereum + USDC ledger for demos and tests.
//
// This is not a blockchain and not a network: it is one JSON file on this
// machine holding account balances, a nonce set, and a transfer log. It exists
// so the x402 flow can be exercised end to end — a real signature over a real
// authorization, a real balance moving from payer to payee — with no testnet
// faucet, no wallet extension, no facilitator, and no funds anywhere.
//
// Signatures are real secp256k1 ECDSA, produced and checked with node:crypto.
// The digest is SHA-256 over a canonical JSON message rather than EIP-712's
// keccak-256, and addresses are derived by hashing the public key rather than
// with keccak-256 either. That difference is deliberate: nothing here should be
// mistaken for a transaction on Ethereum.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const CHAIN_ID = 31337;
const NETWORK = 'eip155:31337';
// The usual first-deployed contract address on a local Hardhat node.
const ASSET = '0x5FbDB2315678afecb367f032d93F642f64180aa3';
const ASSET_NAME = 'USDC';
const DECIMALS = 6;

const DEFAULT_FAUCET_MICROS = 100_000_000; // 100.00 USDC
const MAX_FAUCET_MICROS = 10_000_000_000; // 10,000.00 USDC
const MAX_TRANSFERS = 100;
const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const SIGNATURE_PATTERN = /^0x[0-9a-fA-F]{130}$/;

function isAddress(value) {
  return typeof value === 'string' && ADDRESS_PATTERN.test(value);
}

function lower(value) {
  return String(value ?? '').toLowerCase();
}

// Deterministic, readable addresses for payees that need no key: the platform
// payee, and any payout address a listing names.
function addressForLabel(label) {
  const digest = crypto.createHash('sha256').update(`alphacn-sim:${String(label)}`).digest('hex');
  return `0x${digest.slice(-40)}`;
}

function addressFromPublicKey(publicKeyPem) {
  const der = crypto.createPublicKey(publicKeyPem).export({ type: 'spki', format: 'der' });
  return `0x${crypto.createHash('sha256').update(der).digest('hex').slice(-40)}`;
}

// The exact bytes both sides sign. Every field that decides where funds go is
// covered, so a signature cannot be moved to another amount or payee.
function canonicalMessage(authorization) {
  return JSON.stringify({
    type: 'TransferWithAuthorization',
    chainId: CHAIN_ID,
    from: lower(authorization.from),
    to: lower(authorization.to),
    value: String(authorization.value),
    validAfter: String(authorization.validAfter),
    validBefore: String(authorization.validBefore),
    nonce: lower(authorization.nonce),
  });
}

function signAuthorization(privateKeyPem, authorization) {
  const signature = crypto.sign('sha256', Buffer.from(canonicalMessage(authorization), 'utf8'), {
    key: privateKeyPem,
    dsaEncoding: 'ieee-p1363',
  });
  // x402 signatures are 65 bytes (r, s, v); the trailing byte is not checked by
  // this chain, which keeps the payload shape identical to a real EIP-3009 one.
  return `0x${signature.toString('hex')}1b`;
}

function verifyAuthorization(publicKeyPem, authorization, signature) {
  if (!SIGNATURE_PATTERN.test(String(signature ?? ''))) return false;
  const raw = String(signature).slice(2, 130);
  try {
    return crypto.verify(
      'sha256',
      Buffer.from(canonicalMessage(authorization), 'utf8'),
      { key: publicKeyPem, dsaEncoding: 'ieee-p1363' },
      Buffer.from(raw, 'hex'),
    );
  } catch {
    return false;
  }
}

function formatUsdc(micros) {
  return (Number(micros || 0) / 10 ** DECIMALS).toFixed(2);
}

function emptyState() {
  return {
    version: 1,
    chainId: CHAIN_ID,
    network: NETWORK,
    asset: ASSET,
    assetName: ASSET_NAME,
    decimals: DECIMALS,
    accounts: {},
    transfers: [],
    nonces: {},
    createdAt: new Date().toISOString(),
  };
}

function createLocalChain({ filePath = null, clock = () => Date.now() } = {}) {
  let state = emptyState();
  let loadedMtime = -1;

  function fileMtime() {
    if (!filePath) return -1;
    try {
      return fs.statSync(filePath).mtimeMs;
    } catch {
      return -1;
    }
  }

  function load() {
    if (!filePath) return;
    try {
      const stored = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (stored && stored.version === 1 && stored.accounts && typeof stored.accounts === 'object') {
        state = { ...emptyState(), ...stored };
      }
    } catch {
      // A missing or unreadable file is a fresh chain; nothing to recover.
    }
    loadedMtime = fileMtime();
  }

  // The same ledger file can be opened by more than one module instance (each
  // Next.js route handler builds its own). Reload when the file moved on, so a
  // wallet created in one request is signable in the next.
  function refresh() {
    if (!filePath) return;
    const current = fileMtime();
    if (current !== loadedMtime) load();
  }

  function save() {
    if (!filePath) return;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const temporary = `${filePath}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`);
    fs.renameSync(temporary, filePath);
    loadedMtime = fileMtime();
  }

  load();

  function ensureAccount(address, { label = '', publicKey = '' } = {}) {
    const key = lower(address);
    if (!state.accounts[key]) {
      state.accounts[key] = {
        address,
        label,
        publicKey,
        balanceMicros: 0,
        createdAt: new Date(clock()).toISOString(),
      };
    } else {
      if (label && !state.accounts[key].label) state.accounts[key].label = label;
      if (publicKey && !state.accounts[key].publicKey) state.accounts[key].publicKey = publicKey;
    }
    return state.accounts[key];
  }

  function recordFaucet(account, amount) {
    state.transfers.unshift({
      hash: `0x${crypto.randomBytes(32).toString('hex')}`,
      kind: 'faucet',
      from: null,
      to: account.address,
      amountMicros: amount,
      at: new Date(clock()).toISOString(),
    });
    state.transfers = state.transfers.slice(0, MAX_TRANSFERS);
  }

  // A new wallet with a real keypair. The private key is returned once, to the
  // caller that asked for it, and never again from snapshot().
  function createWallet({ label = 'Demo wallet', fund = 0 } = {}) {
    refresh();
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'secp256k1' });
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
    const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    const address = addressFromPublicKey(publicKeyPem);
    const account = ensureAccount(address, { label, publicKey: publicKeyPem });
    if (fund > 0) {
      const amount = Math.min(Math.trunc(Number(fund)), MAX_FAUCET_MICROS);
      account.balanceMicros += amount;
      recordFaucet(account, amount);
    }
    save();
    return { address: account.address, publicKey: publicKeyPem, privateKey: privateKeyPem, balanceMicros: account.balanceMicros };
  }

  function fund(address, micros = DEFAULT_FAUCET_MICROS) {
    refresh();
    if (!isAddress(address)) return { error: 'invalid_address' };
    const amount = Math.trunc(Number(micros));
    if (!Number.isFinite(amount) || amount <= 0) return { error: 'invalid_amount' };
    if (amount > MAX_FAUCET_MICROS) return { error: 'amount_too_large', maxMicros: MAX_FAUCET_MICROS };
    const account = ensureAccount(address, { label: 'Faucet recipient' });
    account.balanceMicros += amount;
    recordFaucet(account, amount);
    save();
    return { address: account.address, balanceMicros: account.balanceMicros, amountMicros: amount };
  }

  function settle({ authorization, signature, memo = '' }) {
    refresh();
    const { from, to, value, validAfter, validBefore, nonce } = authorization || {};
    if (!isAddress(from) || !isAddress(to)) return { success: false, errorReason: 'invalid_payload' };

    const payer = state.accounts[lower(from)];
    if (!payer || !payer.publicKey) return { success: false, errorReason: 'invalid_payer_unknown' };
    if (!verifyAuthorization(payer.publicKey, authorization, signature)) {
      return { success: false, errorReason: 'invalid_exact_evm_payload_signature' };
    }

    const nonceKey = lower(nonce);
    if (state.nonces[nonceKey]) return { success: false, errorReason: 'invalid_exact_evm_payload_authorization_nonce_used' };

    const seconds = Math.floor(clock() / 1000);
    if (seconds < Number(validAfter)) return { success: false, errorReason: 'invalid_exact_evm_payload_authorization_valid_after' };
    if (seconds >= Number(validBefore)) return { success: false, errorReason: 'invalid_exact_evm_payload_authorization_valid_before' };

    const amount = Number(value);
    if (!Number.isFinite(amount) || amount <= 0) return { success: false, errorReason: 'invalid_exact_evm_payload_authorization_value' };
    if (payer.balanceMicros < amount) {
      return {
        success: false,
        errorReason: 'insufficient_funds',
        payer: payer.address,
        balanceMicros: payer.balanceMicros,
        requiredMicros: amount,
      };
    }

    const payee = ensureAccount(to, { label: 'Payee' });
    payer.balanceMicros -= amount;
    payee.balanceMicros += amount;

    const transaction = `0x${crypto.createHash('sha256').update(`${lower(from)}:${nonceKey}:${amount}:${clock()}`).digest('hex')}`;
    state.nonces[nonceKey] = transaction;
    state.transfers.unshift({
      hash: transaction,
      kind: 'transfer',
      from: payer.address,
      to: payee.address,
      amountMicros: amount,
      nonce: nonceKey,
      memo,
      at: new Date(clock()).toISOString(),
    });
    state.transfers = state.transfers.slice(0, MAX_TRANSFERS);
    save();

    return {
      success: true,
      transaction,
      payer: payer.address,
      payee: payee.address,
      amountMicros: amount,
      balances: {
        payer: { address: payer.address, balanceMicros: payer.balanceMicros },
        payee: { address: payee.address, balanceMicros: payee.balanceMicros },
      },
    };
  }

  function sign({ address, authorization }) {
    refresh();
    const account = state.accounts[lower(address)];
    if (!account || !account.privateKey) return { error: 'unknown_wallet' };
    return { signature: signAuthorization(account.privateKey, authorization) };
  }

  // Signing needs the key. It is held by the chain (never handed to the browser
  // beyond the one call that created the wallet) so the demo UI can pay without
  // a wallet extension or a signing library in the page.
  function createDemoWallet({ label = 'Demo wallet', fund = 0 } = {}) {
    refresh();
    const wallet = createWallet({ label, fund });
    state.accounts[lower(wallet.address)].privateKey = wallet.privateKey;
    save();
    return { address: wallet.address, publicKey: wallet.publicKey, balanceMicros: wallet.balanceMicros };
  }

  function balanceOf(address) {
    const account = state.accounts[lower(address)];
    return account ? account.balanceMicros : 0;
  }

  function hasWallet(address) {
    refresh();
    const account = state.accounts[lower(address)];
    return Boolean(account && account.privateKey);
  }

  function snapshot() {
    refresh();
    const accounts = Object.values(state.accounts)
      .map((account) => ({
        address: account.address,
        label: account.label || '',
        balanceMicros: account.balanceMicros,
        balanceUsdc: formatUsdc(account.balanceMicros),
        hasKey: Boolean(account.privateKey),
      }))
      .sort((left, right) => right.balanceMicros - left.balanceMicros);
    return {
      chainId: state.chainId,
      network: state.network,
      asset: state.asset,
      assetName: state.assetName,
      decimals: state.decimals,
      accounts,
      transfers: state.transfers.slice(0, 25).map((transfer) => ({
        ...transfer,
        amountUsdc: formatUsdc(transfer.amountMicros),
      })),
      totalMicros: accounts.reduce((sum, account) => sum + account.balanceMicros, 0),
      totalUsdc: formatUsdc(accounts.reduce((sum, account) => sum + account.balanceMicros, 0)),
      fundedWallets: accounts.filter((account) => account.hasKey).length,
    };
  }

  function reset() {
    state = emptyState();
    save();
    return snapshot();
  }

  return {
    asset: ASSET,
    assetName: ASSET_NAME,
    chainId: CHAIN_ID,
    decimals: DECIMALS,
    network: NETWORK,
    addressForLabel,
    balanceOf,
    createDemoWallet,
    createWallet,
    fund,
    hasWallet,
    reset,
    settle,
    sign,
    snapshot,
    defaultFaucetMicros: DEFAULT_FAUCET_MICROS,
    maxFaucetMicros: MAX_FAUCET_MICROS,
    formatUsdc,
  };
}

// process.cwd(), not __dirname: bundlers rewrite __dirname in server bundles,
// which would put the ledger somewhere nobody looks. X402_CHAIN_FILE overrides.
const defaultFilePath = path.join(process.cwd(), 'data', 'local-chain.json');
let singleton = null;

function getLocalChain() {
  if (!singleton) {
    const filePath = process.env.X402_CHAIN_FILE || defaultFilePath;
    singleton = createLocalChain({ filePath });
  }
  return singleton;
}

module.exports = {
  ASSET,
  ASSET_NAME,
  CHAIN_ID,
  DEFAULT_FAUCET_MICROS,
  MAX_FAUCET_MICROS,
  NETWORK,
  addressForLabel,
  addressFromPublicKey,
  canonicalMessage,
  createLocalChain,
  formatUsdc,
  getLocalChain,
  isAddress,
  signAuthorization,
  verifyAuthorization,
};
