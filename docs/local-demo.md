# Demo without a testnet

AlphaCN's paid skills settle over x402, which normally needs USDC on a testnet:
a faucet, a funded wallet, sometimes a bridge. This project ships a **simulated
chain** instead — one JSON file on this machine with accounts, balances, and a
transfer log. Signatures are real secp256k1 ECDSA; the network, faucet, and funds
are not.

That means the whole paid-skill flow runs offline, in one command, with no wallet
extension and nothing to sign up for.

## Human: one command

```sh
npm run demo
```

It starts a server on a free port, seeds a creator, a saved skill, and a listing
priced at 0.50 USDC, funds a demo wallet, buys the skill once, and prints the URL:

```text
App:         http://127.0.0.1:5179
Marketplace: http://127.0.0.1:5179/#marketplace
Checks: 19 of 19 passed.
```

Open the Marketplace. There is a **Demo chain** panel above the listings:

1. **New demo wallet** — creates a wallet with 100.00 USDC, no faucet.
2. **Pay 0.5 USDC** on a listing — runs the whole x402 handshake and opens the
   `SKILL.md` it bought.
3. The panel shows the balances move, the transfer log, and the transaction hash.
4. **Reset chain** empties the ledger and starts over.

Nothing is charged, nothing is sent, and the ledger file is `data/demo/chain.json`.
Press Ctrl-C to stop the server.

## Agent or terminal: one command

```sh
npm run demo:check
```

Same scenario, no browser, exits 0 on success and 1 on failure:

```text
1. Chain
PASS  demo chain answers  USDC on eip155:31337
PASS  a funded demo wallet is created  0x1292… · 100.00 USDC
2. Creator publishes a paid skill
PASS  listing published at 0.50 USDC  demo-accessibility-review-mxe39l7u · 0.5 USDC
3. An unpaid request is challenged
PASS  content returns 402  status 402
4. The buyer pays
PASS  payment settles  tx 0xa36039757d23…
PASS  the payer is debited 0.50 USDC  0.50 USDC
5. The same authorization cannot be spent twice
PASS  a replayed authorization is refused  …nonce_used
6. A tampered amount is refused
PASS  an edited authorization fails its signature  …signature
7. Balances and ledger
PASS  the payee holds exactly 0.50 USDC
19 of 19 checks passed.
```

Use `--port <n>` to choose the port. If any check fails, the command prints the
last lines of the server log, so a failure is diagnosable without hunting.

## Buy a skill as an agent, by hand

Against a running demo server, this is the whole protocol — the same one a paid
agent uses on a real network:

```sh
# 1. Find something to buy.
curl -s http://127.0.0.1:5179/api/marketplace | jq '.listings[] | {slug, priceUsdc}'

# 2. Ask for it unpaid: 402 with a PAYMENT-REQUIRED challenge.
curl -si http://127.0.0.1:5179/api/marketplace/<slug>/content | head -20

# 3. Buy it with a demo wallet (one call; the chain signs for you).
curl -s -X POST http://127.0.0.1:5179/api/demo/chain/wallets \
  -H 'Content-Type: application/json' \
  -d '{"label":"agent wallet","fundMicros":100000000}' | jq '.wallet'

curl -s -X POST http://127.0.0.1:5179/api/demo/pay \
  -H 'Content-Type: application/json' \
  -d '{"slug":"<slug>","address":"<wallet address>"}' | jq '{paid, settlement}'
```

Or let the bundled client do it, including a real signature it builds itself:

```sh
ALPHACN_URL=http://127.0.0.1:5179 npm run x402:demo -- <slug>
```

It prints the challenge, the payer, the settlement, the skill Markdown, and a
`curl` line that replays the same authorization to prove it is refused.

## The simulated chain

`server/local-chain.js` keeps everything in `data/local-chain.json`
(`data/demo/chain.json` for `npm run demo`):

| Property | Value |
| --- | --- |
| Network | `eip155:31337`, chain id `31337` (the usual local-dev id) |
| Asset | `0x5FbDB2315678afecb367f032d93F642f64180aa3`, 6 decimals, name `USDC` |
| Signatures | secp256k1 ECDSA over a SHA-256 digest of the authorization |
| Replay guard | every spent nonce is recorded and refused a second time |
| Balance guard | a payer below the price gets `insufficient_funds` |
| Faucet | 100.00 USDC per wallet by default, 10,000.00 maximum |

Where it differs from Ethereum, on purpose: the digest is SHA-256 over canonical
JSON rather than EIP-712's keccak-256, addresses are derived by hashing the public
key, and there is no chain, mempool, or contract. The authorization object has the
same shape as an EIP-3009 `TransferWithAuthorization`, so a payload written here
reads like a real one — but do not treat it as a transaction.

## Endpoints

Available only when the server starts with `X402_CHAIN=local`; otherwise they
answer `404` with a message saying so.

| Route | Purpose |
| --- | --- |
| `GET /api/demo/chain` | network, accounts with balances, recent transfers |
| `POST /api/demo/chain/wallets` | `{label, fundMicros}` → a wallet the chain can sign for |
| `POST /api/demo/chain/fund` | `{address, micros}` → mint test USDC to any address |
| `POST /api/demo/chain/sign` | `{address, authorization}` → a signature, for clients building their own payload |
| `POST /api/demo/chain/reset` | empty the ledger |
| `POST /api/demo/pay` | `{slug, address}` → challenge, sign, settle, and return the skill in one call |

## Turn it on for a normal dev server

```sh
X402_CHAIN=local npm run dev
```

Then `http://localhost:5178/#marketplace` shows the same panel, and an agent can
use the endpoints above. Without the variable the server stays in its usual modes:
`facilitator` when one is configured, `local` (shape-only, no funds move) in
development, `disabled` in production.

## Read the receipt

A settled payment comes back with headers and a body a client can print:

```text
PAYMENT-RESPONSE: {success, transaction, network, payer}   (base64 JSON)
X-AlphaCN-Settlement: simulated
X-AlphaCN-Transaction: 0xa36039757d23…
X-AlphaCN-Access: paid
```

The balances that moved are in `GET /api/demo/chain`, and each transfer keeps its
hash, both addresses, the amount, and the listing memo.

## Limits

- The ledger is a file, not a database. Two servers writing it at once will
  overwrite each other; run one.
- `data/` is ignored by Git, so a demo wallet is not portable and has no value.
- `npm run demo` seeds demo accounts in `data/demo/demo.db`; the main
  `data/alphacn.db` is untouched.
- Never enable this in production. The signing route exists so a demo can pay
  without a wallet; treat it as a faucet that also signs.
