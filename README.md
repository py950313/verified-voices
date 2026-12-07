# Verified Voices (working title)

**AI agents pay MEC to get answers from ME ID verified humans.**

Agents can decide, but they cannot ask a trustworthy human and pay them. Survey platforms have the
opposite problem: careless answers, fake countries and one person with many accounts. Verified
Voices puts both on ME Network:

- Only people with an ME ID (advanced KYC) can answer (the testnet demo also accepts labelled
  development identities), and the contract pays **one answer per DID and per address**. When
  `chain_identity` is on (the mainnet default; the current testnet contract has it off so the demo
  identities work), the contract also **looks up the respondent's ME ID on ME Hub itself** (wasm
  DID query, live since the v2.0.18 upgrade) before it pays.
- The country shown in results is the **ID-document country** that the official KYC issuer wrote
  on chain; respondents cannot change it.
- Rewards sit in a CosmWasm escrow on ME Hub and are paid by the contract when a respondent claims.
  Unused reward is refunded to the creator.
- Attention and consistency questions catch careless answers. The first failure asks for a retry;
  a second failure is still paid but marked low quality and lowers the respondent's credit score
  (kept per DID, so it cannot be shed by switching wallets without a new KYC).
- An AI agent creates and pays for tasks itself, over HTTP (`402 Payment Required`) or MCP, with
  its own wallet and a hard budget.
- Free-text answers can be summarised by Claude into "what people in each country get stuck on",
  from de-identified text of groups that already pass the k-anonymity floor (optional).
- A public on-chain record page (`#/evidence`) lists the contract's tasks, paid claims and recent
  transactions, read straight from ME Hub.

What it does **not** claim: that the ID owner is the person typing at that moment. ME ID has no
live check, and accounts can be lent.

## Layout

| Path | What |
|---|---|
| `contract/` | CosmWasm escrow (Rust, cosmwasm-std 1.5 for wasmd 0.43). Identity checking is isolated in `src/identity.rs` |
| `server/` | Node 24 backend (TypeScript run directly, SQLite via `node:sqlite`; one dependency, the Anthropic SDK, used only for optional AI summaries): 402 orders, ME ID lookup, quality checks, signed claim proofs, k-anonymous results, on-chain record |
| `web/` | Web app (plain ES modules): create and pay, answer and claim with the ME Pass extension, results, on-chain record |
| `Dockerfile` | Backend + web image for any container host; `/data` must be a persistent volume |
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
4. With `chain_identity` on (the mainnet default), the contract also calls ME Hub's wasm Stargate
   query `/metaearth.did.Query/Did` for the sender and requires an active DID, KYC level 2 or
   higher, and that DID to be the one in the proof. A leaked backend key alone can then no longer
   pay wallets without a real ME ID. The query is public too:
   `{"chain_identity":{"address":"me1..."}}` returns `{did, status, kyc_level}` or `null`.

The wasm DID query (me-hub `6ef90e3`) is live on both networks: mainnet runs `1e9eff8a`
(v2.0.18, 2026-11-17) and testnet `4826eefb`. The testnet end-to-end run checks it against a real
testnet ME ID. Testnet keeps `chain_identity` off so development identities can claim; region
conditions are still checked by the backend, because the chain query has no country.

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
  fewer than 5 answers is merged into "other"; if that is still under 5 it is only counted. The
  overall breakdown (and the AI summary) is made from the answers of the groups that are shown, so
  it can cover fewer answers than the total; otherwise subtracting the shown countries from it
  would reveal the answers the floor hides.
- A consent notice (purpose, recipients including overseas creators, retention, rights) is shown
  before answering. Answers are deleted 90 days after the task deadline.
- A respondent's request to delete their answers is handled on the backend host with
  `node src/erase-respondent.ts --address me1...` or `--did <ME ID>` (from `server/`; a dry run
  unless `--yes`; `--with-score` also deletes their credit history). It deletes their answers,
  country and address and the AI summaries of the tasks they answered (made again on request);
  the chain's public record that the address claimed the task stays.
- The server snapshots its database into `<data dir>/backups` at startup and every 24 hours, keeping
  the newest 7 (`BEACON_BACKUP_HOURS`, `BEACON_BACKUP_KEEP`; `0` hours turns it off). A snapshot
  still holds answers that were erased or purged after it was taken, until it rotates out (7 days
  with the defaults). Copy the backups and `secrets.json` (the proof signing key) off the host;
  without that key the contract admin has to rotate `verifier_pubkey`.
- Development identities (for testnet without real ME IDs) are refused at startup on mainnet.
- AI summaries are off unless `BEACON_AI_SUMMARY=claude`. When on, only text from groups the
  creator can already see is sent, after removing e-mails, phone and ID numbers, addresses, links
  and handles (pattern based, best effort); the consent notice says so, and only answers given
  under a notice that had that line are sent (answers from before AI summaries were turned on
  never are). Large groups are sampled (150 answers per question, 400 characters each). Summaries
  are cached per answer count and deleted with the answers.

## Run

```
# contract (Rust 1.81 avoids bulk-memory in the wasm; use an ASCII target dir on Windows)
cd contract
CARGO_TARGET_DIR=C:/Users/<you>/.cache/beacon-target cargo +1.81.0 test
CARGO_TARGET_DIR=C:/Users/<you>/.cache/beacon-target cargo +1.81.0 build --release --lib --target wasm32-unknown-unknown

# backend + web (http://localhost:8788)
cd server
npm install
BEACON_CONTRACT=<address from deployments/testnet.json> node src/main.ts
npm test

# MCP (see mcp/README.md for the client config)
cd mcp && npm install && npm test
node scripts/e2e-testnet.ts      # full flow on testnet with real transactions

# container (mount a volume that holds the secrets.json matching the contract's verifier key;
# BEACON_PUBLIC_URL is the address people reach it at, used in the task and results links)
docker build -t verified-voices .
docker run -p 8788:8788 -v vv-data:/data -e BEACON_CONTRACT=<address> -e BEACON_PUBLIC_URL=https://<your host> verified-voices
```

Configuration is by environment variables, listed in `.env.example`. With `BEACON_CONTRACT` set,
the server refuses to start if it cannot read the contract's config, if its signing key is not the
contract's `verifier_pubkey`, if the ME ID node (`BEACON_IDENTITY_REST`) is on another chain, if the contract checks ME IDs on chain while the backend reads them from
another network, or if a setting has a value it cannot use (an unknown `BEACON_REQUIRED_KYC`
level, a limit that is not a whole number). When the contract checks ME IDs, the backend applies
the contract's minimum KYC level too and development identities cannot answer. API requests are
rate limited per client address (300 a minute, 60 of them POSTs); set `BEACON_TRUST_PROXY` to the
number of proxies in front (1 for one reverse proxy or tunnel, 2 for a CDN plus the host's proxy),
and `BEACON_HOST=127.0.0.1` when the proxy runs on the same machine, so nobody can reach the port
directly with a forged `X-Forwarded-For`. IPv6 clients are counted per /64 network.

Privacy limits on the results: the eligibility check tells a visitor only whether an address can
answer and why not (never its DID, country or credit score); "exclude low-quality answers" is not
applied while some country has between 1 and 4 of them, since comparing the two views would reveal
those answers; after a second failed quality check every later proof for that task is marked low
quality. Results tokens are accepted only in the `x-task-token` header.

## Deploy

```
cd mcp
node scripts/deploy.ts --network testnet --key <key file> [--migrate]
node scripts/deploy.ts --new-key <path outside the repo>/deployer-mainnet.key.json   # fresh fee-only key
node scripts/deploy.ts --network mainnet --key <path outside the repo>/deployer-mainnet.key.json --admin <your ME Pass address>
```

Keep key files outside the repository folder, so a stray `git add -f`, a zip of the folder or a
synced backup cannot carry them along. Mainnet without `--yes` is a dry run that prints the plan and sends nothing. The deployer only pays
fees (about 0.015 MEC to store and instantiate, measured on testnet); `--admin` controls
configuration and migrations. The mainnet contract checks
ME IDs on chain unless `--no-chain-identity` is given; right after deploying, the script asks the
new contract for the admin's ME ID to show that the on-chain lookup works. `--code-id <n>` reuses
code that is already stored (it must be byte-identical to `contract/task_escrow.wasm`; testnet
code 50 is). The contract address is written to `deployments/<network>.json` as soon as the
transaction succeeds, before the read-only checks. `--migrate` is checked before anything is paid:
it needs that record, and the signing key must be the contract's wasm admin. Without `--migrate`
an existing record stops the script before anything is sent, so a re-run cannot deploy a second
contract by mistake; `--new-contract` deploys another one and keeps the old record as a dated copy. The backend key for mainnet lives in
`server/data-mainnet` (run the server with `BEACON_NETWORK=mainnet BEACON_DATA_DIR=data-mainnet`).

## Status (2026-12-07)

- Mainnet contract (2026-12-07) `me1mf6ptkssddfmxvhdx0ech0k03ktp6kf9yk59renau2gvht3nq2gqpl5u9a`,
  code 6, `chain_identity` on, minimum KYC level 2; the contract reads a real mainnet ME ID
  (`deployments/mainnet.json`). No tasks or claims on mainnet yet. The submitted public site runs on testnet; a mainnet site runs separately.
- Testnet contract `me1y532kwl07tpqf2q8gjcfzyj3qnfp8qyax7cg4gsqpsp9pwad24tqfatnpk`, migrated
  in place from code 26 (0.1.0) to code 50 (0.2.0, on-chain ME ID check).
- Testnet end-to-end (2026-12-05, task 8): 18/18 checks passed with real transactions through the
  MCP server, including the contract reading a real testnet ME ID and refusing a valid proof from a
  wallet without one (`chain_identity` switched on for that check). The respondents were labelled
  development identities and the k floor was set to 1 for the run (`deployments/testnet-e2e.json`).
- Tests: contract 11, backend 48, MCP 17.
- ME Pass extension flow (2026-12-06, task 12): create and pay, answer with a retry, claim, view
  results and close with refund, all signed in the real extension in a desktop browser (driven by
  an agent; the respondent was a labelled development identity on a local testnet backend).
- Public testnet site behind a Cloudflare tunnel (temporary URL; see the submission notes).
- Not yet done: a first real mainnet claim, a live AI summary run
  (needs an Anthropic API key), mobile (ME Pass Mini App).

## License

Apache License 2.0, see `LICENSE` and `NOTICE`. Icon shapes come from Lucide (ISC),
see `THIRD_PARTY_NOTICES.md`.
