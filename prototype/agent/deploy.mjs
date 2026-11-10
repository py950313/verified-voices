// PROTOTYPE - testnet only. Store + instantiate + Ping(with funds) + Attest using the agent wallet.
// Needs the spike server running (node prototype/web/server.mjs) for /api/pubkey and /api/sign.
import fs from 'node:fs';
import { SigningCosmWasmClient } from '@cosmjs/cosmwasm-stargate';
import { GasPrice } from '@cosmjs/stargate';
import { loadWallet } from './wallet.mjs';

const RPC = 'http://118.175.0.249:26657';
const SPIKE = 'http://localhost:8787';
const WASM = new URL('../web/spike.wasm', import.meta.url);
const j = async (p) => (await fetch(SPIKE + p)).json();

const { wallet, address } = await loadWallet();
const client = await SigningCosmWasmClient.connectWithSigner(RPC, wallet, { gasPrice: GasPrice.fromString('0.1umec') });
if ((await client.getChainId()) !== 'mechain_400-1') throw new Error('not testnet, abort');
console.log('agent', address, await client.getBalance(address, 'umec'));

const up = await client.upload(address, fs.readFileSync(WASM), 1.4);
console.log('store', { codeId: up.codeId, tx: up.transactionHash, gas: up.gasUsed });

const { pubkey } = await j('/api/pubkey');
const inst = await client.instantiate(address, up.codeId, { verifier_pubkey: pubkey }, 'beacon-spike', 1.4, { admin: address });
console.log('instantiate', { contract: inst.contractAddress, tx: inst.transactionHash });

const ping = await client.execute(address, inst.contractAddress, { ping: { note: 'agent ping' } }, 1.4, '', [{ denom: 'umec', amount: '1' }]);
console.log('ping', { tx: ping.transactionHash, funds: ping.events.flatMap(e => e.attributes).filter(a => a.key === 'funds').map(a => a.value) });

const payload = JSON.stringify({ addr: address, task: 'spike', exp: Date.now() + 600000 });
const { signature } = await j('/api/sign?payload=' + encodeURIComponent(payload));
const att = await client.execute(address, inst.contractAddress, { attest: { payload, signature } }, 1.4);
console.log('attest ok', att.transactionHash);

try {
  await client.execute(address, inst.contractAddress, { attest: { payload: payload + 'x', signature } }, 1.4);
  console.log('BAD: tampered attest accepted');
} catch (e) { console.log('tampered attest rejected:', String(e.message).slice(0, 160)); }

console.log('state', JSON.stringify(await client.queryContractSmart(inst.contractAddress, { state: {} })));
console.log('balance after', await client.getBalance(address, 'umec'));
