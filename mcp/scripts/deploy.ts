// Stores and instantiates (or migrates) contract/task_escrow.wasm.
//
//   node scripts/deploy.ts --network testnet --key <file> [--migrate]
//   node scripts/deploy.ts --network mainnet --key <file> --admin <me1 cold wallet> [--yes]
//   node scripts/deploy.ts --new-key <file>          # make a fresh deployer key and print its address
//
// Mainnet without --yes is a dry run: it prints what would be sent and the expected fee, and sends
// nothing. The deployer key only pays fees (about 0.01 MEC); `--admin` (the user's own ME Pass or
// cold wallet) controls config changes and migrations. On mainnet the contract checks each
// respondent's ME ID on chain (`chain_identity`), unless --no-chain-identity is given.
//
// The verifier key is the backend's signing key, read from (or created in) the server data dir:
// server/data for testnet, server/data-mainnet for mainnet. Run the mainnet server with
// BEACON_DATA_DIR pointing at the same directory.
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
    'no-chain-identity': { type: 'boolean', default: false }, 'new-key': { type: 'string' },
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
const client = await SigningCosmWasmClient.connectWithSigner(net.rpc, wallet, { gasPrice: GasPrice.fromString(GAS_PRICE) });
const live = await client.getChainId();
if (live !== net.chainId) throw new Error(`RPC is on ${live}, expected ${net.chainId}; abort`);
const wasm = fs.readFileSync(a.wasm);
const balance = (await client.getBalance(address, 'umec')).amount;
const admin = a.admin ?? address;
const init = { admin, verifier_pubkey: verifier, max_proof_ttl: 600, chain_identity: chainIdentity, min_kyc_level: 2 };

const plan = {
  network, chain_id: live, deployer: address, deployer_balance_umec: balance, wasm: path.relative(root, a.wasm), wasm_bytes: wasm.length,
  action: a.migrate ? 'upload + migrate existing contract' : 'upload + instantiate', instantiate_msg: a.migrate ? undefined : init,
  wasm_admin: admin, verifier_data_dir: path.relative(root, dataDir),
  expected_fee: 'about 0.01 MEC (store ~6.5M gas + instantiate ~0.2M gas at 0.1 umec/gas)',
};
console.log(JSON.stringify(plan, null, 1));
if (mainnet && !a.yes) {
  console.log('\nDRY RUN: nothing sent. Re-run with --yes after the owner has approved this exact plan.');
  process.exit(0);
}
if (BigInt(balance) < 2_000_000n) throw new Error(`deployer ${address} has ${balance} umec; fund it with at least 0.02 MEC first`);

const up = await client.upload(address, wasm, 1.4, 'verified-voices task-escrow');
console.log(`stored code ${up.codeId} tx ${up.transactionHash}`);
let out: Record<string, unknown>;
if (a.migrate) {
  const prev = JSON.parse(fs.readFileSync(depFile, 'utf8'));
  const m = await client.migrate(address, prev.contract, up.codeId, {}, 1.4);
  out = { ...prev, code_id: up.codeId, store_tx: up.transactionHash, migrate_tx: m.transactionHash, previous_code_id: prev.code_id, migrated_at: new Date().toISOString() };
} else {
  const inst = await client.instantiate(address, up.codeId, init, 'verified-voices-task-escrow', 1.4, { admin });
  out = {
    network, chain_id: live, code_id: up.codeId, store_tx: up.transactionHash, contract: inst.contractAddress, instantiate_tx: inst.transactionHash,
    admin, verifier_pubkey: verifier, chain_identity: chainIdentity, deployed_at: new Date().toISOString(),
  };
}
out.contract_config = await client.queryContractSmart(out.contract as string, { config: {} });
fs.writeFileSync(depFile, JSON.stringify(out, null, 1));
console.log(out);
