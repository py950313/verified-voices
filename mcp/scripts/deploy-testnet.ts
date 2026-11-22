// Stores and instantiates contract/task_escrow.wasm on TESTNET with the agent key.
// Usage: AGENT_KEY_FILE=... node scripts/deploy-testnet.ts <wasm> <verifier_pubkey_b64> [admin]
import fs from 'node:fs';
import { SigningCosmWasmClient } from '@cosmjs/cosmwasm-stargate';
import { DirectSecp256k1HdWallet } from '@cosmjs/proto-signing';
import { GasPrice } from '@cosmjs/stargate';

const [wasmPath, pubkey, adminArg] = process.argv.slice(2);
const { mnemonic } = JSON.parse(fs.readFileSync(process.env.AGENT_KEY_FILE!, 'utf8'));
const wallet = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix: 'me' });
const [{ address }] = await wallet.getAccounts();
const client = await SigningCosmWasmClient.connectWithSigner('http://118.175.0.249:26657', wallet, { gasPrice: GasPrice.fromString('0.1umec') });
if ((await client.getChainId()) !== 'mechain_400-1') throw new Error('not testnet, abort');
const up = await client.upload(address, fs.readFileSync(wasmPath), 1.4, 'verified-voices task-escrow v0.1.0');
const admin = adminArg ?? address;
const inst = await client.instantiate(address, up.codeId, { admin, verifier_pubkey: pubkey, max_proof_ttl: 600 }, 'verified-voices-task-escrow', 1.4, { admin });
const out = { network: 'testnet', chain_id: 'mechain_400-1', code_id: up.codeId, store_tx: up.transactionHash, contract: inst.contractAddress, instantiate_tx: inst.transactionHash, admin, verifier_pubkey: pubkey, deployed_at: new Date().toISOString() };
fs.writeFileSync(new URL('../../deployments/testnet.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(out);
