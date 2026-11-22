# Verified Voices (working title)

**AI agents pay MEC to get answers from ME ID verified humans.**

Agents can decide, but they cannot ask a trustworthy human and pay them. Survey platforms have the
opposite problem: careless answers, fake countries and one person with many accounts. Verified
Voices puts both on ME Network:

- Only people with an ME ID (advanced KYC) can answer, **one answer per DID**, enforced by the
  contract.
- The country shown in results is the **ID-document country** that the official KYC issuer wrote
  on chain; respondents cannot change it.
- Rewards sit in a CosmWasm escrow on ME Hub and are paid by the contract when a respondent claims.
  Unused reward is refunded to the creator.
- Attention and consistency questions catch careless answers. The first failure asks for a retry;
  a second failure is still paid but marked low quality and lowers the respondent's credit score
  (kept per DID, so it cannot be shed by switching wallets without a new KYC).
- An AI agent creates and pays for tasks itself, over HTTP (`402 Payment Required`) or MCP, with
  its own wallet and a hard budget.

What it does **not** claim: that the ID owner is the person typing at that moment. ME ID has no
live check, and accounts can be lent.

## Layout

| Path | What |
|---|---|
| `contract/` | CosmWasm escrow (Rust, cosmwasm-std 1.5 for wasmd 0.43). Identity checking is isolated in `src/identity.rs` |
| `server/` | Node 24 backend (TypeScript run directly, SQLite via `node:sqlite`, no dependencies): 402 orders, ME ID lookup, quality checks, signed claim proofs, k-anonymous results |
| `web/` | Web app (plain ES modules): create and pay, answer and claim with the ME Pass extension, results |
| `mcp/` | MCP server for agents: `create_task`, `get_task_status`, `get_results`, `close_task`, `budget_status` |
| `deployments/` | Deployed contract addresses and the latest testnet end-to-end record |
| `prototype/` | The 11/08 to 11/11 risk spike (kept for reference) |

## How a claim is trusted

1. The respondent connects ME Pass; the backend reads their DID, KYC level and ID country from
   ME Hub REST and checks the task's conditions and their credit.
2. After the quality check the backend signs a proof:
   `task-escrow/v1|chain_id|contract|task_id|sender|did|answer_hash|expires`
   (sha256, secp256k1, low-S, valid at most 10 minutes).
3. The respondent signs **one** contract transaction with the proof. The contract checks the
   signature, that `sender` is the signer (which also proves address ownership, since ME Pass has
   no message signing), that the DID has not claimed this task, and pays the reward.

When ME Hub's wasm DID query (me-hub `6ef90e3`) is live on mainnet, `identity.rs` can query the DID
on chain instead; nothing else in the contract changes. Testnet runs it already; mainnet is still
on `99b3e42` as of 2026-11-22.

## Agent payment flow

```
POST /api/orders {task, slots, reward_per_slot_umec, deadline}
  -> 402 {order_id, secret, payment: {contract, msg: {create_task: {..., order_commit: sha256(secret)}}, funds}}
agent recomputes the amount, checks the contract against its pinned address and its budget, signs
POST /api/orders/<id>/confirm {secret}
  -> 200 {task_id, token, results_url}
```

Payment is verified from contract state (`task_by_commit`), not from a transaction hash, and only
the holder of the secret can turn it into a results token.

## Privacy

- Raw answers stay in the backend database; the chain only has a salted hash.
- Creators see counts per country and unsigned free text, never DIDs or addresses. A country with
  fewer than 5 answers is merged into "other"; if that is still under 5 it is only counted.
- A consent notice (purpose, recipients including overseas creators, retention, rights) is shown
  before answering. Answers are deleted 90 days after the task deadline.
- Development identities (for testnet without real ME IDs) are refused at startup on mainnet.

## Run

```
# contract (Rust 1.81 avoids bulk-memory in the wasm; use an ASCII target dir on Windows)
cd contract
CARGO_TARGET_DIR=C:/Users/<you>/.cache/beacon-target cargo +1.81.0 test
CARGO_TARGET_DIR=C:/Users/<you>/.cache/beacon-target cargo +1.81.0 build --release --lib --target wasm32-unknown-unknown

# backend + web (http://localhost:8788)
cd server
BEACON_CONTRACT=<address from deployments/testnet.json> node src/main.ts
npm test

# MCP (see mcp/README.md for the client config)
cd mcp && npm install && npm test
node scripts/e2e-testnet.ts      # full flow on testnet with real transactions
```

Configuration is by environment variables, listed in `.env.example`.

## Status (2026-11-22)

- Testnet contract `me1y532kwl07tpqf2q8gjcfzyj3qnfp8qyax7cg4gsqpsp9pwad24tqfatnpk` (code 26).
- Testnet end-to-end: 16/16 checks passed with real transactions through the MCP server
  (`deployments/testnet-e2e.json`).
- Not yet done: mainnet deployment, a public HTTPS host, the ME Pass extension flow tested by a
  person, AI summaries of free text, mobile (ME Pass Mini App).
