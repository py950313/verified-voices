// Stores and instantiates (or migrates) contract/task_escrow.wasm.
//
//   node scripts/deploy.ts --network testnet --key <file> [--migrate]
//   node scripts/deploy.ts --network mainnet --key <file> --admin <me1 cold wallet> [--yes]
//   node scripts/deploy.ts --new-key <file>          # make a fresh deployer key and print its address
//   add --new-contract to deploy again on a network that already has a record (kept as a dated copy)
//
// Mainnet without --yes is a dry run: it prints what would be sent and the expected fee, and sends
// nothing. The deployer key only pays fees (about 0.015 MEC); `--admin` (the user's own ME Pass or
// cold wallet) controls config changes and migrations. On mainnet the contract checks each
// respondent's ME ID on chain (`chain_identity`), unless --no-chain-identity is given.
//
// The verifier key is the backend's signing key, read from (or created in) the server data dir:
// server/data for testnet, server/data-mainnet for mainnet. Run the mainnet server with
// BEACON_DATA_DIR pointing at the same directory.
//
// --code-id <n> skips the upload and reuses code that is already stored (for example when an
// earlier run stored the code but failed before instantiating). After a mainnet deploy the script
// asks the new contract for the admin's ME ID, which shows that the on-chain DID query works there.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { SigningCosmWasmClient } from '@cosmjs/cosmwasm-stargate';
import { DirectSecp256k1HdWallet } from '@cosmjs/proto-signing';
import { GasPrice } from '@cosmjs/stargate';
import { loadSecrets } from '../../server/src/crypto.ts';

const NETS = {
  testnet: { chainId: 'mechain_400-1', rpc: 'http://118.175.0.249:26657' },
  mainnet: { chainId: 'me-chain', rpc: 'http://118.175.0.247:16657' },
} as const;
const GAS_PRICE = '0.1umec';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');

const { values: a } = parseArgs({
  options: {
    network: { type: 'string' }, key: { type: 'string' }, admin: { type: 'string' }, 'data-dir': { type: 'string' },
    wasm: { type: 'string', default: path.join(root, 'contract', 'task_escrow.wasm') },
    migrate: { type: 'boolean', default: false }, yes: { type: 'boolean', default: false },
    'no-chain-identity': { type: 'boolean', default: false }, 'new-key': { type: 'string' }, 'code-id': { type: 'string' },
    'new-contract': { type: 'boolean', default: false },
  },
});

if (a['new-key']) {
  if (fs.existsSync(a['new-key'])) throw new Error(`${a['new-key']} exists; not overwriting`);
  const w = await DirectSecp256k1HdWallet.generate(24, { prefix: 'me' });
  fs.writeFileSync(a['new-key'], JSON.stringify({ purpose: 'verified-voices deployer (fees only)', mnemonic: w.mnemonic }), { mode: 0o600 });
  console.log(`deployer address: ${(await w.getAccounts())[0].address}\nkey written to ${a['new-key']} (keep it out of git; it only needs ~0.02 MEC)`);
  process.exit(0);
}

const network = a.network as keyof typeof NETS;
if (!(network in NETS)) throw new Error('--network testnet|mainnet');
const net = NETS[network];
if (!a.key) throw new Error('--key <file with {"mnemonic": "..."}> is required');
const mainnet = network === 'mainnet';
if (mainnet && !a.admin) throw new Error('mainnet needs --admin <address of your own cold wallet / ME Pass>');
const depFile = path.join(root, 'deployments', `${network}.json`);
const dataDir = a['data-dir'] ?? path.join(root, 'server', mainnet ? 'data-mainnet' : 'data');
const verifier = loadSecrets(dataDir).publicKeyB64;
const chainIdentity = !a['no-chain-identity'] && mainnet;

const { mnemonic } = JSON.parse(fs.readFileSync(a.key, 'utf8'));
const wallet = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix: 'me' });
const [{ address }] = await wallet.getAccounts();
// Storing ~1 MB of wasm can take longer than the 60 s default to land in a block; a timeout there
// would throw after the code (or contract) is already on chain and before it is recorded.
const client = await SigningCosmWasmClient.connectWithSigner(net.rpc, wallet, { gasPrice: GasPrice.fromString(GAS_PRICE), broadcastTimeoutMs: 300_000 });
const live = await client.getChainId();
if (live !== net.chainId) throw new Error(`RPC is on ${live}, expected ${net.chainId}; abort`);
const wasm = fs.readFileSync(a.wasm);
const balance = (await client.getBalance(address, 'umec')).amount;
const admin = a.admin ?? address;
const init = { admin, verifier_pubkey: verifier, max_proof_ttl: 600, chain_identity: chainIdentity, min_kyc_level: 2 };
const reuse = a['code-id'] ? Number(a['code-id']) : null;
if (reuse != null && (!Number.isInteger(reuse) || reuse < 1)) throw new Error('--code-id must be a positive integer');

// A migration is checked before anything is paid for: the deployment record must exist, and only
// the contract's wasm admin can migrate it. On mainnet that is the --admin wallet, not this key.
let prev: Record<string, any> | null = null;
let migrateSigner: { wasm_admin: string | undefined; signer_is_admin: boolean } | undefined;
// Without --migrate an existing record means this network already has the contract: a second one
// would be instantiated and the record of the first overwritten. --new-contract keeps the old record
// under a dated name and deploys a new contract on purpose.
if (!a.migrate && fs.existsSync(depFile) && !a['new-contract']) {
  throw new Error(`${path.relative(root, depFile)} already records a contract on ${network}. Use --migrate to upgrade it, ` +
    'or --new-contract to deploy another one (the old record is kept as a dated copy). Nothing was sent.');
}
if (a.migrate) {
  if (!fs.existsSync(depFile)) throw new Error(`--migrate needs ${depFile} (the record of the contract to migrate)`);
  prev = JSON.parse(fs.readFileSync(depFile, 'utf8'));
  const info = await client.getContract(prev!.contract);
  migrateSigner = { wasm_admin: info.admin, signer_is_admin: info.admin === address };
}

const plan = {
  network, chain_id: live, deployer: address, deployer_balance_umec: balance, wasm: path.relative(root, a.wasm), wasm_bytes: wasm.length,
  action: `${reuse ? `reuse code ${reuse}` : 'upload'} + ${a.migrate ? 'migrate existing contract' : 'instantiate'}`, instantiate_msg: a.migrate ? undefined : init,
  ...(a.migrate ? { contract: prev!.contract, ...migrateSigner } : { wasm_admin: admin }), verifier_data_dir: path.relative(root, dataDir),
  // Measured on testnet for this wasm (code 50): 1454669 umec to store, 41827 to instantiate, 36487 to migrate.
  expected_fee: reuse ? 'about 0.0005 MEC (instantiate or migrate, ~0.4M gas limit at 0.1 umec/gas)'
    : 'about 0.015 MEC (store ~14.5M gas limit + instantiate or migrate ~0.4M at 0.1 umec/gas)',
};
console.log(JSON.stringify(plan, null, 1));
if (migrateSigner && !migrateSigner.signer_is_admin) {
  throw new Error(`${address} is not the wasm admin of ${prev!.contract} (admin: ${migrateSigner.wasm_admin ?? 'none'}), so its migrate would be refused. ` +
    'Nothing was sent. Run this with the admin wallet\'s key, or have the admin wallet send the migrate message itself.');
}
if (mainnet && !a.yes) {
  console.log('\nDRY RUN: nothing sent. Re-run with --yes after the owner has approved this exact plan.');
  process.exit(0);
}
// Storing the code is nearly all of the fee. A re-run with --code-id (after a run that stored the
// code and then failed) comes from a wallet that has already paid for it, so it needs far less.
const needed = reuse ? 200_000n : 2_000_000n;
if (BigInt(balance) < needed) throw new Error(`deployer ${address} has ${balance} umec; fund it with at least ${reuse ? '0.002' : '0.02'} MEC first`);

let up: { codeId: number; transactionHash: string | null };
if (reuse) {
  // Reusing code is only safe if it is exactly the wasm in this repo.
  const stored = await client.getCodeDetails(reuse);
  if (Buffer.compare(Buffer.from(stored.data), wasm) !== 0) throw new Error(`code ${reuse} on chain is not ${a.wasm}; abort`);
  up = { codeId: reuse, transactionHash: null };
} else {
  const r = await client.upload(address, wasm, 1.4, 'verified-voices task-escrow');
  up = { codeId: r.codeId, transactionHash: r.transactionHash };
  console.log(`stored code ${up.codeId} tx ${up.transactionHash} (if a later step fails, re-run with --code-id ${up.codeId})`);
}
let out: Record<string, unknown>;
if (prev) {
  const m = await client.migrate(address, prev.contract, up.codeId, {}, 1.4);
  out = { ...prev, code_id: up.codeId, store_tx: up.transactionHash ?? prev.store_tx, migrate_tx: m.transactionHash, previous_code_id: prev.code_id, migrated_at: new Date().toISOString() };
} else {
  const inst = await client.instantiate(address, up.codeId, init, 'verified-voices-task-escrow', 1.4, { admin });
  out = {
    network, chain_id: live, code_id: up.codeId, store_tx: up.transactionHash, contract: inst.contractAddress, instantiate_tx: inst.transactionHash,
    admin, verifier_pubkey: verifier, chain_identity: chainIdentity, deployed_at: new Date().toISOString(),
  };
}
// The transaction is on chain now. Record it before the read-only checks below, so a node timeout
// there cannot lose the contract address (and lead to a second deployment on a re-run).
if (!prev && fs.existsSync(depFile)) {
  const kept = depFile.replace(/\.json$/, `.replaced-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.renameSync(depFile, kept);
  console.log(`previous record kept as ${path.relative(root, kept)}`);
}
const save = () => fs.writeFileSync(depFile, JSON.stringify(out, null, 1));
save();
console.log(`contract ${out.contract} recorded in ${path.relative(root, depFile)}`);
out.contract_config = await client.queryContractSmart(out.contract as string, { config: {} })
  .catch((e) => ({ error: `config read failed after the transaction succeeded: ${String(e.message ?? e)}` }));
if (chainIdentity) {
  // Read-only: the contract looks the admin up on ME Hub. A result proves the wasm DID query works
  // on this network before any task is opened.
  const seen = await client.queryContractSmart(out.contract as string, { chain_identity: { address: admin } }).catch((e) => ({ error: String(e.message ?? e) }));
  out.chain_identity_check = { address: admin, result: seen };
}
save();
console.log(out);
if (chainIdentity && !(out.chain_identity_check as any).result?.did) {
  console.log(`\nWARNING: the contract could not read an ME ID for ${admin}. If that address has an ME ID, the on-chain DID query is not working ` +
    'as expected: check with an address that has one before opening tasks, or have the admin send update_config {"chain_identity": false}.');
}
