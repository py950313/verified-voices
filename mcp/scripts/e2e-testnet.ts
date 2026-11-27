// End-to-end on TESTNET: real contract, real server, the real MCP server over stdio, real txs.
// Respondents use labelled development identities (testnet only; the server refuses them on
// mainnet). Protects the whole chain of custody: agent pays -> respondents claim -> agent reads
// results -> refund. Fails if any rule (one answer per DID, proof bound to sender, retry then
// low quality, refund) does not hold on chain. Passing does NOT cover the ME Pass extension UI or
// real ME IDs; those need a person with the extension.
// Usage: node scripts/e2e-testnet.ts   (needs deployments/testnet.json and the agent key)
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { SigningCosmWasmClient } from '@cosmjs/cosmwasm-stargate';
import { DirectSecp256k1HdWallet } from '@cosmjs/proto-signing';
import { GasPrice } from '@cosmjs/stargate';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..');
const dep = JSON.parse(fs.readFileSync(path.join(root, 'deployments', 'testnet.json'), 'utf8'));
const RPC = 'http://118.175.0.249:26657';
const AGENT_KEY = path.join(root, 'prototype', 'agent', '.agent-key-PROTOTYPE-wipe-me.json');
const STATE = path.join(root, 'mcp', '.state', 'e2e');
const PORT = 8799;
const API = `http://localhost:${PORT}`;
fs.mkdirSync(STATE, { recursive: true });

const results: { step: string; ok: boolean; detail?: unknown }[] = [];
const check = (step: string, ok: boolean, detail?: unknown) => { results.push({ step, ok, detail }); console.log(ok ? 'PASS' : 'FAIL', step, detail ? JSON.stringify(detail).slice(0, 200) : ''); };

async function wallet(name: string) {
  const f = path.join(STATE, `${name}.json`);
  let mnemonic: string;
  if (fs.existsSync(f)) mnemonic = JSON.parse(fs.readFileSync(f, 'utf8')).mnemonic;
  else { mnemonic = (await DirectSecp256k1HdWallet.generate(24, { prefix: 'me' })).mnemonic; fs.writeFileSync(f, JSON.stringify({ network: 'testnet-only', mnemonic })); }
  const w = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix: 'me' });
  const [{ address }] = await w.getAccounts();
  const client = await SigningCosmWasmClient.connectWithSigner(RPC, w, { gasPrice: GasPrice.fromString('0.1umec') });
  return { address, client };
}
const api = async (p: string, init: RequestInit = {}) => {
  const r = await fetch(API + p, { ...init, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } });
  return { status: r.status, body: (await r.json()) as any };
};

const agentKey = JSON.parse(fs.readFileSync(AGENT_KEY, 'utf8'));
const agentW = await DirectSecp256k1HdWallet.fromMnemonic(agentKey.mnemonic, { prefix: 'me' });
const [{ address: agentAddr }] = await agentW.getAccounts();
const agent = await SigningCosmWasmClient.connectWithSigner(RPC, agentW, { gasPrice: GasPrice.fromString('0.1umec') });
const alice = await wallet('alice');
const bob = await wallet('bob');
const nobody = await wallet('nobody');
for (const r of [alice, bob]) {
  const bal = BigInt((await agent.getBalance(r.address, 'umec')).amount);
  if (bal < 2_000_000n) await agent.sendTokens(agentAddr, r.address, [{ denom: 'umec', amount: '3000000' }], 'auto', 'e2e gas');
}

// Server with dev identities for the two respondents (testnet only) and a group floor of 1 so
// the 2-person test can show a breakdown. Production uses 5.
// Bob gives a low-quality answer in every run, which costs his identity 20 credit. With a fixed DID the
// fourth run would find him below the threshold of 60, so his development DID is new each run.
const dev = { [alice.address]: { did: 'dev-alice', region: 'twn', kycLevel: 'KYC_LEVEL_TWO' }, [bob.address]: { did: `dev-bob-${Date.now().toString(36)}`, region: 'phl', kycLevel: 'KYC_LEVEL_TWO' } };
// Same signing key as the deployed contract, separate database from real testnet use.
fs.mkdirSync(path.join(STATE, 'server'), { recursive: true });
fs.copyFileSync(path.join(root, 'server', 'data', 'secrets.json'), path.join(STATE, 'server', 'secrets.json'));
const server: ChildProcess = spawn(process.execPath, ['src/main.ts'], {
  cwd: path.join(root, 'server'),
  env: { ...process.env, PORT: String(PORT), BEACON_CONTRACT: dep.contract, BEACON_DATA_DIR: path.join(STATE, 'server'), BEACON_DEV_IDENTITIES: JSON.stringify(dev), BEACON_MIN_GROUP: '1' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise<void>((ok) => server.stdout!.on('data', (d) => String(d).includes('beacon server') && ok()));
const pub = (await api('/api/info')).body.verifierPubkey;
check('server key matches the contract verifier key', pub === dep.verifier_pubkey, { pub });

const mcp = new Client({ name: 'e2e', version: '0' });
await mcp.connect(new StdioClientTransport({
  command: process.execPath, args: ['src/index.ts'], cwd: path.join(root, 'mcp'),
  env: { ...(process.env as Record<string, string>), BEACON_API: API, BEACON_CONTRACT: dep.contract, AGENT_KEY_FILE: AGENT_KEY, AGENT_BUDGET_MEC: '0.5', AGENT_STATE_DIR: path.join(STATE, 'agent') },
}));
const tool = async (name: string, args: Record<string, unknown>) => {
  const r: any = await mcp.callTool({ name, arguments: args });
  if (r.isError) throw new Error(r.content?.[0]?.text);
  return r.content.map((c: any) => c.text).join('\n');
};
const agentBefore = BigInt((await agent.getBalance(agentAddr, 'umec')).amount);

const created = JSON.parse(await tool('create_task', {
  title: 'E2E: ME Pass friction', description: 'testnet e2e',
  questions: [
    { id: 'freq', type: 'choice', text: 'How often do you open ME Pass?', options: ['Daily', 'Weekly', 'Rarely'], consistency: { group: 'f', key: ['d', 'w', 'r'] } },
    { id: 'attn', type: 'choice', text: 'Choose Blue.', options: ['Red', 'Blue'], attention: { expected: 1 } },
    { id: 'freq2', type: 'choice', text: 'Days per week using ME Pass?', options: ['0-1', '2-5', '6-7'], consistency: { group: 'f', key: ['r', 'w', 'd'] } },
    { id: 'stuck', type: 'text', text: 'Where did you get stuck?' },
  ],
  slots: 3, reward_per_answer_mec: '0.01', days_open: 1,
}));
const id = created.task_id;
check('agent paid 0.03 MEC into escrow via MCP and got a task', created.paid === '0.03 MEC' && Number.isInteger(id), created);
const overBudget = await tool('create_task', { title: 'too big', questions: [{ id: 'a', type: 'text', text: 'x' }], slots: 100, reward_per_answer_mec: '0.01', days_open: 1 }).then(() => null, (e) => String(e));
check('agent refuses a task over its budget', /over budget/.test(overBudget ?? ''), overBudget);

const claim = async (who: typeof alice, msg: object) => who.client.execute(who.address, dep.contract, msg, 'auto');
const GOOD = { freq: 0, attn: 1, freq2: 2, stuck: 'The bridge page did not load' };
const BAD = { freq: 0, attn: 0, freq2: 0, stuck: 'asdf' };

const n = await api(`/api/tasks/${id}/eligibility`, { method: 'POST', body: JSON.stringify({ address: nobody.address }) });
check('wallet without ME ID is refused', n.body.reason === 'no_me_id', n.body);

const a = await api(`/api/tasks/${id}/submit`, { method: 'POST', body: JSON.stringify({ address: alice.address, answers: GOOD, consent: true }) });
const stolen = await claim(bob, a.body.msg).then(() => 'accepted', (e) => String(e));
check('another wallet cannot use Alice\'s proof (contract rejects)', /bad proof signature/.test(stolen), stolen.slice(0, 160));
const aTx = await claim(alice, a.body.msg);
check('Alice claims with ME Pass-style contract execute', aTx.transactionHash.length === 64, { tx: aTx.transactionHash });
const again = await claim(alice, a.body.msg).then(() => 'accepted', (e) => String(e));
check('same DID cannot claim twice (contract)', /already claimed/.test(again), again.slice(0, 160));
const el = await api(`/api/tasks/${id}/eligibility`, { method: 'POST', body: JSON.stringify({ address: alice.address }) });
check('server also reports already_claimed', el.body.reason === 'already_claimed', el.body);

const b1 = await api(`/api/tasks/${id}/submit`, { method: 'POST', body: JSON.stringify({ address: bob.address, answers: BAD, consent: true }) });
check('first failed quality check asks for a retry', b1.status === 422 && b1.body.retry, b1.body);
const b2 = await api(`/api/tasks/${id}/submit`, { method: 'POST', body: JSON.stringify({ address: bob.address, answers: BAD, consent: true }) });
check('second failure is accepted as low quality', b2.status === 200 && b2.body.low_quality === true, { low_quality: b2.body.low_quality });
// On-chain identity (contract 0.2.0): the contract asks ME Hub itself through the wasm DID query.
const REAL_TESTNET_DID = { address: 'me1q30g0n5fe3e2lgsxwsdgt8qn44ajjxseehxhzl', did: '0000000000001' };
const seen: any = await agent.queryContractSmart(dep.contract, { chain_identity: { address: REAL_TESTNET_DID.address } });
const none: any = await agent.queryContractSmart(dep.contract, { chain_identity: { address: bob.address } });
check('contract reads a real testnet ME ID through the wasm DID query', seen?.did === REAL_TESTNET_DID.did && seen?.status === 'DID_STATUS_ACTIVE' && none === null, { seen, none });
const setChainId = (on: boolean) => agent.execute(agentAddr, dep.contract, { update_config: { chain_identity: on } }, 'auto');
await setChainId(true);
let noRealId: string;
try {
  noRealId = await claim(bob, b2.body.msg).then(() => 'accepted', (e) => String(e));
} finally {
  // The shared testnet contract must not stay in the stricter mode if this script stops here.
  await setChainId(false);
}
check('with chain_identity on, a valid backend proof without a real ME ID is refused on chain', /no active ME ID on chain/.test(noRealId), noRealId.slice(0, 160));

const bBefore = BigInt((await bob.client.getBalance(bob.address, 'umec')).amount);
const bTx = await claim(bob, b2.body.msg);
const bAfter = BigInt((await bob.client.getBalance(bob.address, 'umec')).amount);
check('low-quality answer is still paid (reward minus gas)', bAfter - bBefore > 900_000n && bAfter - bBefore <= 1_000_000n, { delta: String(bAfter - bBefore), tx: bTx.transactionHash });
await api(`/api/tasks/${id}/claimed`, { method: 'POST', body: '{}' });

const status = JSON.parse(await tool('get_task_status', { task_id: id }));
check('status shows 2 of 3 answers', status.answers === 2 && status.slots === 3, status);
const res = await tool('get_results', { task_id: id, exclude_low_quality: false });
check('agent results include both countries and wrap free text as untrusted', /"twn"/.test(res) && /"phl"/.test(res) && res.includes('<untrusted_respondent_text>') && res.includes('bridge page'), res.slice(0, 300));
const resEx = await tool('get_results', { task_id: id, exclude_low_quality: true });
check('excluding low quality drops Bob', /"total_answers": 1/.test(resEx), resEx.slice(0, 200));

const closed = JSON.parse(await tool('close_task', { task_id: id }));
check('close refunds the unused 0.01 MEC', closed.refunded === '0.01 MEC', closed);
const agentAfter = BigInt((await agent.getBalance(agentAddr, 'umec')).amount);
const budget = JSON.parse(await tool('budget_status', {}));
check('agent net spend = 2 rewards + gas', agentBefore - agentAfter >= 2_000_000n && agentBefore - agentAfter < 3_000_000n, { spent: String(agentBefore - agentAfter), budget });

// Close leftovers from earlier failed runs so no test MEC stays locked.
for (let t = 1; t < id; t++) {
  const task: any = await agent.queryContractSmart(dep.contract, { task: { task_id: t } }).catch(() => null);
  if (task?.status === 'open' && task.creator === agentAddr) await agent.execute(agentAddr, dep.contract, { close: { task_id: t } }, 'auto');
}
await mcp.close();
server.kill();
const summary = { when: new Date().toISOString(), contract: dep.contract, task_id: id, create_tx: created.tx, claim_txs: [aTx.transactionHash, bTx.transactionHash], close_tx: closed.tx, results };
fs.writeFileSync(path.join(root, 'deployments', 'testnet-e2e.json'), JSON.stringify(summary, null, 1));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
