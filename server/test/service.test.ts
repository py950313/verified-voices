// Service tests against an in-memory fake of the contract's query interface.
// Protects: the 402 commit-reveal payment flow, eligibility rules, the retry-then-low-quality
// rule, credit applied only after an on-chain claim and only once, the k-anonymity floor on
// results, and that issued proofs verify under the backend public key.
// Fails if: a payment can be redeemed without the secret or twice, a mismatching on-chain task is
// accepted, credit can be lowered without a claim, or a small country group is shown on its own.
// Passing does NOT prove the real contract accepts these proofs; see contract tests and
// test/make-vector.ts (which writes the vector the contract test checks) for the shared payload format.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { assertSafe, loadConfig, type Config } from '../src/config.ts';
import { restChain, type Chain, type ChainTask, type Identity } from '../src/chain.ts';
import { loadSecrets, proofPayload, sha256hex } from '../src/crypto.ts';
import { Store } from '../src/db.ts';
import { clientKey, ipv6Prefix, rateLimiter } from '../src/http.ts';
import { HttpError, service } from '../src/service.ts';
import { InputError, parseTaskDef, publicDef, validateAnswers } from '../src/task.ts';
import { claudeSummarizer, deidentify, MAX_ANSWER_CHARS, MAX_ANSWERS_PER_GROUP, summaryInput, type Summarizer, type SummaryInput } from '../src/summary.ts';
import { DatabaseSync } from 'node:sqlite';

const CONTRACT = 'me1contractxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
const addr = (n: number) => 'me1' + String(n).padStart(38, 'q').replace(/[^02-9ac-hj-np-z]/g, 'q');

const TASK = {
  title: 'ME Pass feedback',
  description: 'Where do you get stuck?',
  questions: [
    { id: 'use', type: 'choice', text: 'How often do you open ME Pass?', options: ['Daily', 'Weekly', 'Rarely'], consistency: { group: 'freq', key: ['d', 'w', 'r'] } },
    { id: 'attn', type: 'choice', text: 'Choose "Blue" to show you are reading.', options: ['Red', 'Blue'], attention: { expected: 1 } },
    { id: 'use2', type: 'choice', text: 'In a normal week, how many days do you use ME Pass?', options: ['0-1', '2-5', '6-7'], consistency: { group: 'freq', key: ['r', 'w', 'd'] } },
    { id: 'stuck', type: 'text', text: 'Where did you get stuck?' },
  ],
  conditions: {},
};
const GOOD = { use: 0, attn: 1, use2: 2, stuck: 'The bridge screen' };

function fakeChain(identities: Record<string, Identity>) {
  const tasks = new Map<number, ChainTask>();
  const claims = new Map<number, Map<string, { address: string; answer_hash: string; at: number }>>();
  let next = 1;
  const config = { admin: addr(999), paused: false, chain_identity: true, min_kyc_level: 2 };
  const chain: Chain = {
    async chainId() { return 'mechain_400-1'; },
    async identity(a) { return identities[a] ?? null; },
    async query<T>(msg: any): Promise<T> {
      if (msg.task) { const t = tasks.get(msg.task.task_id); if (!t) throw new Error('not found'); return t as T; }
      if (msg.config) return { ...config } as T;
      if (msg.tasks) return [...tasks.values()].filter((t) => t.id > (msg.tasks.start_after ?? 0)).slice(0, msg.tasks.limit ?? 30) as T;
      if (msg.task_by_commit) return ([...tasks.values()].find((t) => t.order_commit === msg.task_by_commit.order_commit) ?? null) as T;
      if (msg.claimed) return (claims.get(msg.claimed.task_id)?.get(msg.claimed.did) ?? null) as T;
      if (msg.claims) {
        const all = [...(claims.get(msg.claims.task_id) ?? new Map())].sort(([a], [b]) => a.localeCompare(b));
        return all.filter(([d]) => !msg.claims.start_after || d > msg.claims.start_after).slice(0, msg.claims.limit).map(([did, claim]) => ({ did, claim })) as T;
      }
      throw new Error('unknown query ' + JSON.stringify(msg));
    },
  };
  return {
    chain,
    config,
    pay(m: any, creator = addr(900)) {
      const id = next++;
      tasks.set(id, { id, creator, order_commit: m.order_commit, meta_hash: m.meta_hash, slots: m.slots, claimed: 0, reward_per_slot: m.reward_per_slot, escrow: '0', deadline: m.deadline, created_at: 0, status: 'open', refunded: '0' });
      return id;
    },
    claim(taskId: number, sender: string, c: { did: string; answer_hash: string }) {
      const t = tasks.get(taskId)!;
      t.claimed++;
      if (!claims.has(taskId)) claims.set(taskId, new Map());
      claims.get(taskId)!.set(c.did, { address: sender, answer_hash: c.answer_hash, at: 0 });
    },
  };
}

function setup(identities: Record<string, Identity> = {}, over: Partial<Config> = {}, summarizer?: Summarizer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beacon-'));
  const cfg = { ...loadConfig({ BEACON_CONTRACT: CONTRACT, BEACON_DATA_DIR: dir } as any), ...over };
  const fake = fakeChain(identities);
  const secrets = loadSecrets(dir);
  const store = new Store(':memory:');
  let t = 1_800_000_000;
  const svc = service({ cfg, chain: fake.chain, store, secrets, now: () => t, summarizer });
  return { cfg, fake, secrets, store, svc, advance: (s: number) => (t += s), now: () => t };
}

async function paidTask(s: ReturnType<typeof setup>, slots = 10, reward = '100000') {
  const o = s.svc.createOrder({ task: TASK, slots, reward_per_slot_umec: reward, deadline: s.now() + 86400 }, 'api');
  const id = s.fake.pay(o.payment.msg.create_task);
  const c = await s.svc.confirmOrder(o.order_id, o.secret);
  return { ...c, id, order: o };
}

const reason = (r: { eligible: boolean }) => (r as { reason?: string }).reason;
const ident = (did: string, region = 'twn', kycLevel = 'KYC_LEVEL_TWO'): Identity => ({ did, region, kycLevel, status: 'DID_STATUS_ACTIVE' });

test('402 order: funds equal slots x reward; confirm needs the secret and the on-chain task', async () => {
  const s = setup();
  const o = s.svc.createOrder({ task: TASK, slots: 3, reward_per_slot_umec: '250', deadline: s.now() + 3600 }, 'api');
  assert.deepEqual(o.payment.funds, [{ denom: 'umec', amount: '750' }]);
  await assert.rejects(s.svc.confirmOrder(o.order_id, 'guess'), (e: HttpError) => e.status === 403);
  await assert.rejects(s.svc.confirmOrder(o.order_id, o.secret), (e: HttpError) => e.status === 402);
  s.fake.pay(o.payment.msg.create_task);
  const a = await s.svc.confirmOrder(o.order_id, o.secret);
  const b = await s.svc.confirmOrder(o.order_id, o.secret);
  assert.equal(a.token, b.token);
  assert.equal(a.task_id, 1);
});

test('confirm rejects an on-chain task that does not match the order', async () => {
  const s = setup();
  const o = s.svc.createOrder({ task: TASK, slots: 3, reward_per_slot_umec: '250', deadline: s.now() + 3600 }, 'api');
  s.fake.pay({ ...o.payment.msg.create_task, slots: 1 });
  await assert.rejects(s.svc.confirmOrder(o.order_id, o.secret), (e: HttpError) => e.status === 409);
});

test('eligibility: no ME ID, KYC level, region condition, already claimed', async () => {
  const s = setup({ [addr(1)]: ident('11'), [addr(2)]: ident('12', 'twn', 'KYC_LEVEL_ONE'), [addr(3)]: ident('13', 'phl') });
  const { id } = await paidTask(s);
  assert.equal(reason(await s.svc.eligibility(id, addr(9))), 'no_me_id');
  assert.equal(reason(await s.svc.eligibility(id, addr(2))), 'kyc_level_too_low');
  assert.equal((await s.svc.eligibility(id, addr(1))).eligible, true);
  await assert.rejects(s.svc.eligibility(id, 'not-an-address'), InputError);
  const o = s.svc.createOrder({ task: { ...TASK, conditions: { regions: ['twn'] } }, slots: 2, reward_per_slot_umec: '0', deadline: s.now() + 3600 }, 'web');
  const id2 = s.fake.pay(o.payment.msg.create_task);
  await s.svc.confirmOrder(o.order_id, o.secret);
  assert.equal(reason(await s.svc.eligibility(id2, addr(3))), 'region_not_allowed');
});

test('quality: first failure asks for a retry, the second is accepted as low quality', async () => {
  const s = setup({ [addr(1)]: ident('11') });
  const { id } = await paidTask(s);
  const bad = { ...GOOD, attn: 0, use2: 0 };
  const r1 = await s.svc.submit(id, { address: addr(1), answers: bad, consent: true });
  assert.equal(r1.retry, true);
  assert.deepEqual(new Set((r1 as any).problems), new Set(['attn', 'use', 'use2']));
  const r2 = await s.svc.submit(id, { address: addr(1), answers: bad, consent: true });
  assert.equal(r2.retry, false);
  assert.equal((r2 as any).low_quality, true);
  await assert.rejects(s.svc.submit(id, { address: addr(1), answers: GOOD }), InputError); // no consent
});

test('issued proof verifies under the backend key over the shared payload format', async () => {
  const s = setup({ [addr(1)]: ident('11') });
  const { id } = await paidTask(s);
  const r: any = await s.svc.submit(id, { address: addr(1), answers: GOOD, consent: true });
  const c = r.msg.claim;
  const payload = proofPayload({ chainId: 'mechain_400-1', contract: CONTRACT, taskId: id, sender: addr(1), did: '11', answerHash: c.answer_hash, expires: c.expires });
  const sig = Buffer.from(c.signature, 'base64');
  assert.equal(sig.length, 64);
  const ok = crypto.verify('sha256', Buffer.from(payload), { key: s.secrets.privateKey, dsaEncoding: 'ieee-p1363' }, sig);
  assert.equal(ok, true);
  const N = BigInt('0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141');
  assert.ok(BigInt('0x' + sig.subarray(32).toString('hex')) <= N / 2n, 'low-S');
  assert.ok(c.expires - s.now() <= 600);
});

test('credit drops only after the low-quality claim lands on chain, and only once', async () => {
  const s = setup({ [addr(1)]: ident('11') });
  const { id } = await paidTask(s);
  const bad = { ...GOOD, attn: 0 };
  await s.svc.submit(id, { address: addr(1), answers: bad, consent: true });
  const r: any = await s.svc.submit(id, { address: addr(1), answers: bad, consent: true });
  assert.equal(s.store.credit('11', 100), 100, 'no deduction before the claim');
  s.fake.claim(id, addr(1), r.msg.claim);
  await s.svc.confirmClaim(id);
  await s.svc.confirmClaim(id);
  assert.equal(s.store.credit('11', 100), 80);
  assert.equal(reason(await s.svc.eligibility(id, addr(1))), 'already_claimed');
});

test('credit below the threshold blocks new tasks', async () => {
  const s = setup({ [addr(1)]: ident('11') });
  for (let k = 0; k < 3; k++) s.store.applyCredit('11', 1000 + k, -20, 100, 0);
  const { id } = await paidTask(s);
  assert.equal(reason(await s.svc.eligibility(id, addr(1))), 'credit_too_low');
});

test('results: token required; countries under 5 answers merge into other or are suppressed', async () => {
  const ids: Record<string, Identity> = {};
  const regions = [...Array(6).fill('twn'), 'phl', 'phl', 'idn'];
  regions.forEach((r, i) => (ids[addr(i + 1)] = ident(String(100 + i), r)));
  const s = setup(ids);
  const { id, token } = await paidTask(s, 20);
  for (let i = 0; i < regions.length; i++) {
    const r: any = await s.svc.submit(id, { address: addr(i + 1), answers: GOOD, consent: true });
    s.fake.claim(id, addr(i + 1), r.msg.claim);
  }
  await assert.rejects(s.svc.results(id, 'nope', false), (e: HttpError) => e.status === 403);
  const res = await s.svc.results(id, token, false);
  assert.equal(res.total, 9);
  assert.deepEqual(res.groups.map((g) => [g.group, g.n]), [['twn', 6]]);
  assert.equal(res.suppressed, 3);
  assert.deepEqual(res.overall!.choices.use, [6, 0, 0], 'the 3 suppressed answers are counted in the total only');
  assert.ok(!JSON.stringify(res).includes('"did"'), 'no DIDs in results');
});

test('task definitions: hidden checks, consistency groups need two questions', () => {
  const def = parseTaskDef(TASK);
  const pub = JSON.stringify(publicDef(def));
  assert.ok(!pub.includes('expected') && !pub.includes('"key"'));
  assert.throws(() => parseTaskDef({ ...TASK, questions: [TASK.questions[0]] }), InputError);
});

test('development identities are refused on mainnet', () => {
  const dev = JSON.stringify({ [addr(1)]: { did: 'dev1', region: 'twn', kycLevel: 'KYC_LEVEL_TWO' } });
  assert.throws(() => assertSafe(loadConfig({ BEACON_NETWORK: 'mainnet', BEACON_DEV_IDENTITIES: dev } as any), 'me-chain'));
  assert.throws(() => assertSafe(loadConfig({ BEACON_DEV_IDENTITIES: dev } as any), 'me-chain'));
  assert.doesNotThrow(() => assertSafe(loadConfig({ BEACON_DEV_IDENTITIES: dev } as any), 'mechain_400-1'));
});

test('de-identification removes contact details and ID numbers, keeps ordinary numbers', () => {
  const out = deidentify('Mail me at jane.doe@mail.co, call +63 912 345 6789, my DID 2408054818907, wallet me1smcqxnxyrqafpa33ha3vnc3h2d0hczhcq6xcyz, see https://x.co/a or @janedoe. Failed 2 times on v3.5.9, 50% of the time.');
  for (const leaked of ['jane.doe', '912', '2408054818907', 'me1smcq', 'x.co', '@janedoe']) assert.ok(!out.includes(leaked), `${leaked} in ${out}`);
  for (const kept of ['2 times', 'v3.5.9', '50%']) assert.ok(out.includes(kept), `${kept} missing from ${out}`);
});

// Protects the AI summary path: it is off unless configured, needs the results token, never runs
// below the k-anonymity floor, sends only de-identified text from groups the creator can already
// see, and calls the model once per answer count. Fails if contact details reach the model or a
// small country is sent as its own group.
test('AI summary: off by default, token, floor, de-identified input, cached per answer count', async () => {
  const ids: Record<string, Identity> = {};
  const regions = [...Array(5).fill('twn'), 'phl', 'idn'];
  regions.forEach((r, i) => (ids[addr(i + 1)] = ident(String(200 + i), r)));
  const calls: SummaryInput[] = [];
  const summarizer: Summarizer = async (input) => {
    calls.push(input);
    return { overall: [{ issue: 'Bridge screen fails', mentions: input.groups[0].n, example: 'The bridge did not load' }], by_group: [], note: '' };
  };

  const off = setup(ids);
  const t0 = await paidTask(off, 20);
  await assert.rejects(off.svc.summary(t0.id, t0.token, false, 'en'), (e: HttpError) => e.status === 501);

  const s = setup(ids, { aiSummary: { model: 'test-model' } }, summarizer);
  const { id, token } = await paidTask(s, 20);
  const answer = async (i: number, stuck: string) => {
    const r: any = await s.svc.submit(id, { address: addr(i + 1), answers: { ...GOOD, stuck }, consent: true, ai_notice: true });
    s.fake.claim(id, addr(i + 1), r.msg.claim);
  };
  await answer(0, 'Bridge failed. Mail me at a.b@mail.co or +886 912 345 678');
  for (let i = 1; i < 4; i++) await answer(i, 'The bridge screen');
  await assert.rejects(s.svc.summary(id, 'nope', false, 'en'), (e: HttpError) => e.status === 403);
  await assert.rejects(s.svc.summary(id, token, false, 'en'), (e: HttpError) => e.status === 409, 'below the floor nothing is sent');
  assert.equal(calls.length, 0);
  for (let i = 4; i < regions.length; i++) await answer(i, `Staking page, from ${regions[i]}`);

  const r = await s.svc.summary(id, token, false, 'zh');
  assert.equal(r.cached, false);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].groups.map((g) => [g.group, g.n]), [['all', 5], ['twn', 5]], 'phl and idn (1 each) are not sent, as groups or inside "all"');
  assert.equal(r.answers, 5, 'the number of answers the summary was made from');
  assert.equal(calls[0].language, 'zh');
  const sent = JSON.stringify(calls[0]);
  assert.ok(!sent.includes('from phl') && !sent.includes('from idn'), 'text of suppressed answers stays in the backend');
  assert.ok(!sent.includes('mail.co') && !sent.includes('912'), 'contact details removed');
  assert.ok(!sent.includes('"did"') && !sent.includes('me1'), 'no DIDs or addresses');
  const again = await s.svc.summary(id, token, false, 'zh');
  assert.equal(again.cached, true);
  assert.equal(calls.length, 1, 'same answers: no second model call');
});

test('info and evidence report the contract on-chain ME ID check and claims', async () => {
  const s = setup({ [addr(1)]: ident('11') });
  const { id } = await paidTask(s);
  const r: any = await s.svc.submit(id, { address: addr(1), answers: GOOD, consent: true });
  s.fake.claim(id, addr(1), r.msg.claim);
  assert.equal((await s.svc.info()).chainIdentity, true);
  const ev = await s.svc.evidence();
  assert.equal(ev.chain_identity, true);
  assert.equal(ev.claims_on_chain, 1);
  assert.deepEqual(ev.tasks.map((t) => [t.id, t.claimed]), [[id, 1]]);
  assert.ok(!JSON.stringify(ev).includes('"did"'));
});

test('evidence counts every task past one query page, lists the newest and is cached briefly', async () => {
  const s = setup();
  for (let i = 0; i < 130; i++) s.fake.pay({ order_commit: `c${i}`, meta_hash: 'm', slots: 3, reward_per_slot: '1', deadline: s.now() + 1000 });
  const ev = await s.svc.evidence();
  assert.equal(ev.task_count, 130);
  assert.equal(ev.tasks.length, 50);
  assert.equal(ev.tasks[0].id, 130, 'newest first');
  assert.equal(ev.recent_txs, null, 'no transaction index: unavailable, not an empty list');
  s.fake.pay({ order_commit: 'late', meta_hash: 'm', slots: 3, reward_per_slot: '1', deadline: s.now() + 1000 });
  assert.equal((await s.svc.evidence()).task_count, 130, 'served from cache');
  s.advance(16);
  assert.equal((await s.svc.evidence()).task_count, 131);
});

test('rate limiter allows the limit per window and reports the wait; client key ignores forged forwarding', () => {
  let t = 0;
  const hit = rateLimiter(3, 60_000, () => t);
  assert.deepEqual([hit('a'), hit('a'), hit('a')], [0, 0, 0]);
  assert.equal(hit('a'), 60);
  assert.equal(hit('b'), 0, 'other clients are unaffected');
  t = 59_000;
  assert.equal(hit('a'), 1);
  t = 60_000;
  assert.equal(hit('a'), 0, 'new window');
  const req = (xff: string | undefined) => ({ headers: xff ? { 'x-forwarded-for': xff } : {}, socket: { remoteAddress: '10.0.0.1' } }) as any;
  assert.equal(clientKey(req('6.6.6.6, 203.0.113.9'), 1), '203.0.113.9', 'last entry is the one the proxy added');
  assert.equal(clientKey(req('6.6.6.6'), 0), '10.0.0.1', 'header ignored without a trusted proxy');
  assert.equal(clientKey(req(undefined), 1), '10.0.0.1');
  // CDN in front of the host's proxy: the last entry is the CDN node, shared by many visitors.
  assert.equal(clientKey(req('6.6.6.6, 198.51.100.7, 172.70.0.1'), 2), '198.51.100.7', 'second from the end with two proxies');
  assert.equal(clientKey(req('6.6.6.6'), 2), '10.0.0.1', 'fewer entries than trusted proxies: header not from them');
});

// Protects the startup configuration: a custom node serves ME ID lookups of its own network, an
// empty value keeps the default, and a limit that is not a positive integer stops startup (NaN
// would switch the rate limiter off, 0 would block every request).
test('config: custom REST also serves ME IDs, empty values keep defaults, bad numbers are refused', () => {
  const c = loadConfig({ BEACON_NETWORK: 'mainnet', BEACON_REST: 'https://my-node.example:1317', BEACON_EXPLORER: '', BEACON_TRUST_PROXY: '' } as any);
  assert.equal(c.identityRest, 'https://my-node.example:1317');
  assert.equal(c.identityNetwork, c.network);
  assert.equal(c.explorer, 'https://explorer.mec.me', 'empty BEACON_EXPLORER keeps the mainnet default');
  assert.equal(c.trustProxy, 0);
  const other = loadConfig({ BEACON_NETWORK: 'testnet', BEACON_IDENTITY_NETWORK: 'mainnet', BEACON_REST: 'https://my-node.example:1317' } as any);
  assert.equal(other.identityRest, 'http://118.175.0.247:11317', 'another identity network keeps its own node');
  assert.throws(() => loadConfig({ BEACON_NETWORK: 'mainnet', BEACON_IDENTITY_NETWORK: 'testnet' } as any), /mainnet ME IDs/, 'mainnet rewards for testnet ME IDs');
  assert.equal(loadConfig({ BEACON_TRUST_PROXY: '2' } as any).trustProxy, 2);
  for (const bad of ['300 # per minute', '0', '-5', '1.5', 'abc']) {
    assert.throws(() => loadConfig({ BEACON_RATE_LIMIT: bad } as any), /BEACON_RATE_LIMIT/, bad);
  }
  assert.throws(() => loadConfig({ BEACON_WRITE_RATE_LIMIT: 'x' } as any), /BEACON_WRITE_RATE_LIMIT/);
});

// Protects respondents from answering a task they cannot be paid for: when the contract checks ME
// IDs itself, the backend must not sign a proof the contract will refuse. Fails if the contract's
// minimum KYC level is ignored or a development identity is let through.
test('eligibility follows the contract when it checks ME IDs: its minimum KYC level, no development identities', async () => {
  const s = setup({ [addr(1)]: ident('11'), [addr(2)]: ident('12', 'twn', 'KYC_LEVEL_THREE'), [addr(3)]: { ...ident('13'), dev: true } });
  const { id } = await paidTask(s);
  assert.equal((await s.svc.eligibility(id, addr(1))).eligible, true, 'contract minimum 2, respondent 2');
  assert.equal(reason(await s.svc.eligibility(id, addr(3))), 'dev_identity_not_on_chain');
  s.fake.config.min_kyc_level = 3;
  s.advance(61); // the contract config is cached for a minute
  assert.equal(reason(await s.svc.eligibility(id, addr(1))), 'kyc_level_too_low');
  await assert.rejects(s.svc.submit(id, { address: addr(1), answers: GOOD, consent: true }), (e: HttpError) => e.status === 403);
  assert.equal((await s.svc.eligibility(id, addr(2))).eligible, true);
  s.fake.config.chain_identity = false;
  s.advance(61);
  assert.equal((await s.svc.eligibility(id, addr(1))).eligible, true, 'backend-only check: backend level applies');
  assert.equal((await s.svc.eligibility(id, addr(3))).eligible, true, 'development identity works when the contract does not check');
});

// Protects the consent boundary of the AI summary: only answers given under a notice that had the
// AI line go to the model. Fails if answers from before AI summaries were turned on, or from a
// client that did not show the line, are sent.
test('AI summary uses only answers given under the AI notice', async () => {
  const ids: Record<string, Identity> = {};
  // addr() maps the digit 1 to q (bech32 has no 1), so only numbers without it give distinct addresses.
  const who = [2, 3, 4, 5, 6, 7, 8, 9, 20, 22, 23, 24].map(addr);
  who.forEach((a, i) => (ids[a] = ident(String(300 + i))));
  const calls: SummaryInput[] = [];
  const summarizer: Summarizer = async (input) => { calls.push(input); return { overall: [], by_group: [], note: '' }; };
  const s = setup(ids, { aiSummary: { model: 'test-model' } }, summarizer);
  const { id, token } = await paidTask(s, 20);
  const answer = async (i: number, stuck: string, aiNotice?: boolean) => {
    const r: any = await s.svc.submit(id, { address: who[i], answers: { ...GOOD, stuck }, consent: true, ...(aiNotice === undefined ? {} : { ai_notice: aiNotice }) });
    s.fake.claim(id, who[i], r.msg.claim);
  };
  for (let i = 0; i < 6; i++) await answer(i, `before the notice ${i}`);
  for (let i = 6; i < 10; i++) await answer(i, `agreed ${i}`, true);
  const few = await s.svc.summary(id, token, false, 'en').catch((e: HttpError) => e);
  assert.equal((few as HttpError).status, 409, '4 agreed answers are below the floor of 5, although 10 exist');
  assert.equal((few as HttpError).body.answers_without_ai_notice, 6);
  assert.equal(calls.length, 0);
  await answer(10, 'agreed 10', true);
  const r = await s.svc.summary(id, token, false, 'en');
  assert.equal(r.answers, 5);
  assert.equal(r.answers_without_ai_notice, 6);
  const sent = JSON.stringify(calls[0]);
  assert.ok(sent.includes('agreed 10') && !sent.includes('before the notice'), sent);

  // With AI summaries off the flag is not recorded, whatever the client sends.
  const off = setup(ids);
  const t0 = await paidTask(off, 20);
  await off.svc.submit(t0.id, { address: who[0], answers: GOOD, consent: true, ai_notice: true });
  assert.equal((off.store.db.prepare('SELECT ai_notice FROM submissions').get() as any).ai_notice, 0);
});

// Protects answers stored before the ai_notice column existed: the database still opens and those
// answers count as given without the notice.
test('a database from before the AI notice column is upgraded in place', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'beacon-db-')), 'old.sqlite');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL, did TEXT NOT NULL, address TEXT NOT NULL,
    region TEXT NOT NULL, answers TEXT NOT NULL, answer_hash TEXT NOT NULL UNIQUE, low_quality INTEGER NOT NULL,
    created_at INTEGER NOT NULL, claimed_at INTEGER);
    INSERT INTO submissions (task_id, did, address, region, answers, answer_hash, low_quality, created_at, claimed_at) VALUES (1, 'd', 'a', 'twn', '{}', 'h', 0, 1, 2);`);
  old.close();
  const store = new Store(file);
  assert.equal(store.claimedSubmissions(1)[0].ai_notice, 0);
  store.insertSubmission({ task_id: 1, did: 'e', address: 'b', region: 'twn', answers: {}, answer_hash: 'h2', low_quality: false, created_at: 3, ai_notice: true });
  assert.equal(store.submissionByHash('h2')!.ai_notice, 1);
  store.db.close();
});

// Protects the de-identification promise in the privacy notice for the forms people in the target
// regions actually type: full-width digits, handles in CJK, links without a scheme, messaging-app
// IDs. Also fails if text right after a link is swallowed or ordinary words are removed.
test('de-identification covers full-width, CJK and messaging-app forms without eating the answer', () => {
  const cases: [string, string[], string[]][] = [
    ['加我 LINE: jane_doe88 或 t.me/janedoe', ['jane_doe88', 'janedoe', 't.me'], ['加我']],
    ['電話０９１２３４５６７８ 找＠小明', ['０９１２', '0912345678', '小明'], ['電話']],
    ['請看https://x.com/a這裡卡住了很久', ['x.com'], ['這裡卡住了很久']],
    ['IG id foo.bar and wechat：abc_123, 微信号 qwe12345', ['foo.bar', 'abc_123', 'qwe12345'], []],
    ['The line is broken at step 3; signal: weak; node.js/express is fine, a/b test', [], ['line is broken', 'signal: weak', 'node.js/express', 'a/b test']],
  ];
  for (const [input, gone, kept] of cases) {
    const out = deidentify(input);
    for (const g of gone) assert.ok(!out.includes(g), `${g} still in ${out}`);
    for (const k of kept) assert.ok(out.includes(k), `${k} missing from ${out}`);
  }
});

// Protects the model call from unbounded input: a task with thousands of answers is sampled and
// long answers are cut, and the input says so. Fails if every answer is sent.
test('summary input is bounded: large groups are sampled evenly and long answers cut', () => {
  const def = parseTaskDef(TASK);
  const texts = Array.from({ length: 2000 }, (_, i) => `answer ${i} ${'x'.repeat(900)}`);
  const big = { group: 'all', n: 2000, choices: {}, texts: { stuck: texts } };
  const small = { group: 'twn', n: 3, choices: {}, texts: { stuck: ['a', 'b', 'c'] } };
  const input = summaryInput(def, [big, small], 'en')!;
  assert.equal(input.groups[0].answers.stuck.length, MAX_ANSWERS_PER_GROUP);
  assert.equal(input.groups[0].sampled, MAX_ANSWERS_PER_GROUP);
  assert.equal(input.groups[0].n, 2000);
  assert.ok(input.groups[0].answers.stuck.every((x) => x.length <= MAX_ANSWER_CHARS));
  assert.ok(input.groups[0].answers.stuck[0].startsWith('answer 0 ') && input.groups[0].answers.stuck.at(-1)!.startsWith('answer 198'), 'spread over the whole list');
  assert.equal(input.groups[1].sampled, undefined);
  assert.deepEqual(input.groups[1].answers.stuck, ['a', 'b', 'c']);
  assert.ok(JSON.stringify(input).length < 200_000);
});

// Protects the on-chain record page from showing "no transactions" when the node cannot search
// them. Fails if an error reply is read as an empty list, or more rows than asked for come back.
test('transaction search: an error reply is a failure, and the result is limited', async (t) => {
  const cfg = loadConfig({ BEACON_CONTRACT: CONTRACT, BEACON_REST: 'http://node.test' } as any);
  const urls: string[] = [];
  let reply: { status: number; body: unknown } = { status: 500, body: { code: 13, message: 'transaction indexing is disabled' } };
  t.mock.method(globalThis, 'fetch', async (url: string) => { urls.push(String(url)); return new Response(JSON.stringify(reply.body), { status: reply.status }); });
  const chain = restChain(cfg);
  await assert.rejects(chain.contractTxs!(20), /tx search failed/);
  reply = { status: 200, body: { tx_responses: Array.from({ length: 30 }, (_, i) => ({ txhash: `H${i}`, height: String(100 - i), timestamp: 't', events: [{ type: 'wasm', attributes: [{ key: 'action', value: 'claim' }, { key: 'task_id', value: '4' }] }] })) } };
  const txs = await chain.contractTxs!(20);
  assert.equal(txs.length, 20);
  assert.deepEqual(txs[0], { hash: 'H0', height: 100, time: 't', action: 'claim', task_id: 4 });
  assert.match(urls[1], /[?&]limit=20(&|$)/);
  reply = { status: 200, body: { tx_responses: [] } };
  assert.deepEqual(await chain.contractTxs!(20), [], 'a real empty list stays an empty list');
});

// Protects the promise that creators never learn which DID gave which answer. Every claim's
// answer_hash is public on chain next to the DID and address, so the order of the free-text list
// must not be computable from it. Fails if sorting the public hashes reproduces the order.
test('results: free-text order cannot be rebuilt from the public on-chain answer hashes', async () => {
  const ids: Record<string, Identity> = {};
  const who = [2, 3, 4, 5, 6, 7, 8, 9, 20, 22].map(addr);
  who.forEach((a, i) => (ids[a] = ident(String(400 + i))));
  const s = setup(ids);
  const { id, token } = await paidTask(s, 20);
  const onChain: { hash: string; text: string }[] = [];
  for (let i = 0; i < who.length; i++) {
    const r: any = await s.svc.submit(id, { address: who[i], answers: { ...GOOD, stuck: `text ${i}` }, consent: true });
    s.fake.claim(id, who[i], r.msg.claim);
    onChain.push({ hash: r.msg.claim.answer_hash, text: `text ${i}` });
  }
  const res = await s.svc.results(id, token, false);
  const shown = res.overall!.texts.stuck;
  assert.deepEqual([...shown].sort(), onChain.map((c) => c.text).sort(), 'every answer is listed once');
  const rebuilt = [...onChain].sort((a, b) => sha256hex(a.hash).localeCompare(sha256hex(b.hash))).map((c) => c.text);
  assert.notDeepEqual(shown, rebuilt, 'order follows sha256(answer_hash), which anyone can compute from the chain');
  assert.notDeepEqual(shown, [...onChain].sort((a, b) => a.hash.localeCompare(b.hash)).map((c) => c.text));
  assert.notDeepEqual(shown, onChain.map((c) => c.text), 'not in claim order either');
  assert.deepEqual((await s.svc.results(id, token, false)).overall!.texts.stuck, shown, 'stable between requests');
  assert.deepEqual(res.groups[0].texts.stuck, shown, 'same order in the country group');
});

// Protects the k-anonymity floor against subtraction: answers from countries that are "only
// counted" must not appear in the overall breakdown either, or overall minus the shown countries
// gives exactly the hidden answers. Fails if a hidden answer's text or choice can be recovered.
test('results: suppressed answers are only counted, also in the overall breakdown', async () => {
  const ids: Record<string, Identity> = {};
  const who = [2, 3, 4, 5, 6, 7, 8].map(addr);
  who.forEach((a, i) => (ids[a] = ident(String(500 + i), i < 6 ? 'twn' : 'phl')));
  const calls: SummaryInput[] = [];
  const summarizer: Summarizer = async (input) => { calls.push(input); return { overall: [], by_group: [], note: '' }; };
  const s = setup(ids, { aiSummary: { model: 'test-model' } }, summarizer);
  const { id, token } = await paidTask(s, 20);
  for (let i = 0; i < who.length; i++) {
    const answers = i < 6 ? { ...GOOD, stuck: `twn text ${i}` } : { use: 1, attn: 1, use2: 1, stuck: 'the only phl text' };
    const r: any = await s.svc.submit(id, { address: who[i], answers, consent: true, ai_notice: true });
    s.fake.claim(id, who[i], r.msg.claim);
  }
  const res = await s.svc.results(id, token, false);
  assert.equal(res.total, 7, 'the hidden answer is still counted');
  assert.equal(res.suppressed, 1);
  assert.deepEqual(res.groups.map((g) => [g.group, g.n]), [['twn', 6]]);
  assert.ok(!JSON.stringify(res).includes('the only phl text'), 'hidden free text is not in the overall list');
  assert.deepEqual(res.overall!.choices.use, [6, 0, 0], 'overall minus twn must not leave the phl respondent');
  assert.equal(res.overall!.n, 6);
  await s.svc.summary(id, token, false, 'en');
  assert.ok(!JSON.stringify(calls[0]).includes('the only phl text'), 'nor sent to the model');
});

// Protects respondents with a valid ME ID from being told they have none (or being filed under no
// country) when the node is merely failing. Fails if a gateway error or a timeout is read as
// "no ME ID" or as "no country on record".
test('ME ID lookup: only "not found" means no ME ID; node failures are errors, not answers', async (t) => {
  const cfg = loadConfig({ BEACON_CONTRACT: CONTRACT, BEACON_REST: 'http://node.test' } as any);
  type Reply = { status: number; body: unknown } | 'timeout';
  let did: Reply = { status: 500, body: { code: 2, message: 'codespace did code 111: DID not found', details: [] } };
  let kyc: Reply = { status: 200, body: { kyc: { data: Buffer.from('twn').toString('base64') } } };
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const r = String(url).includes('/metaearth/did/') ? did : kyc;
    if (r === 'timeout') throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status });
  });
  const chain = restChain(cfg);
  assert.equal(await chain.identity(addr(2)), null, 'the node says the address has no DID');
  did = { status: 400, body: { code: 3, message: 'invalid address: decoding bech32 failed', details: [] } };
  assert.equal(await chain.identity(addr(2)), null, 'an address the chain rejects has no ME ID');
  const failures: Reply[] = [
    { status: 502, body: '<html>Bad Gateway</html>' },
    { status: 429, body: 'slow down' },
    { status: 500, body: { code: 13, message: 'internal error', details: [] } },
    { status: 200, body: '<html>maintenance</html>' },
  ];
  for (const failing of failures) {
    did = failing;
    await assert.rejects(chain.identity(addr(2)), /ME ID lookup failed/, JSON.stringify(failing));
  }
  did = { status: 200, body: { info: { did: '777', kycLevel: 'KYC_LEVEL_TWO', status: 'DID_STATUS_ACTIVE', regionId: '' } } };
  assert.deepEqual(await chain.identity(addr(2)), { did: '777', kycLevel: 'KYC_LEVEL_TWO', status: 'DID_STATUS_ACTIVE', region: 'twn' });
  kyc = 'timeout';
  await assert.rejects(chain.identity(addr(2)), /timeout/, 'a timed-out country lookup must not become "no country"');
  kyc = { status: 502, body: '<html>Bad Gateway</html>' };
  await assert.rejects(chain.identity(addr(2)), /country lookup failed/);
  kyc = { status: 500, body: { code: 13, message: 'KYC not found', details: [] } };
  assert.equal((await chain.identity(addr(2)))!.region, '', 'the node says there is no KYC record: no country on record');
});

// Protects respondents from answering while the contract is paused: every claim would be refused.
test('eligibility: a paused contract takes no answers', async () => {
  const s = setup({ [addr(2)]: ident('12') });
  const { id } = await paidTask(s);
  assert.equal((await s.svc.eligibility(id, addr(2))).eligible, true);
  s.fake.config.paused = true;
  s.advance(61); // the contract config is cached for a minute
  assert.equal(reason(await s.svc.eligibility(id, addr(2))), 'contract_paused');
  await assert.rejects(s.svc.submit(id, { address: addr(2), answers: GOOD, consent: true }), (e: HttpError) => e.status === 403);
});

// Protects creators from paying for answers outside the countries they asked for: a region
// condition that cannot be understood must be refused, not dropped (which opens the task to all).
// Also fails if a text length limit that is not a positive whole number cuts answers short.
test('task definitions: an unusable region condition is refused, a bad maxLength falls back to the default', () => {
  const withRegions = (regions: unknown) => parseTaskDef({ ...TASK, conditions: { regions } });
  assert.deepEqual(withRegions(['TWN', ' phl ']).conditions.regions, ['twn', 'phl']);
  assert.equal(withRegions([]).conditions.regions, undefined);
  assert.equal(parseTaskDef({ ...TASK, conditions: {} }).conditions.regions, undefined);
  for (const bad of ['twn', ['zh-TW'], ['twn', 886], ['twn', ''], { 0: 'twn' }]) {
    assert.throws(() => withRegions(bad), InputError, JSON.stringify(bad));
  }
  // The same for a condition under a name the backend does not know, or in the wrong shape.
  for (const bad of [{ region: 'twn' }, { countries: ['twn'] }, ['twn'], 'twn']) {
    assert.throws(() => parseTaskDef({ ...TASK, conditions: bad }), InputError, JSON.stringify(bad));
  }
  assert.deepEqual(parseTaskDef({ ...TASK, conditions: { regions: ['twn'], minCredit: 80 } }).conditions, { regions: ['twn'], minCredit: 80 });
  assert.deepEqual(parseTaskDef({ ...TASK, conditions: null }).conditions, {});
  const textQ = (maxLength: unknown) => parseTaskDef({ ...TASK, questions: [{ id: 't', type: 'text', text: 'Why?', maxLength }] });
  for (const odd of [-1, 0.5, 0, 'abc', null, undefined, 5000]) {
    const def = textQ(odd);
    assert.equal((def.questions[0] as { maxLength?: number }).maxLength, 1000, String(odd));
    assert.equal(validateAnswers(def, { t: 'the whole answer' }).t, 'the whole answer', String(odd));
  }
  assert.equal((textQ(50).questions[0] as { maxLength?: number }).maxLength, 50);
});

// Protects a paid task from being locked out of its results: the contract stores amounts in
// canonical form ("0100" becomes "100"), so the order must hold the same form or confirm answers
// 409 forever. Also fails if two confirms at the same moment make one of them fail.
test('orders: reward is kept in canonical form, and concurrent confirms both succeed', async () => {
  const s = setup();
  const o = s.svc.createOrder({ task: TASK, slots: 3, reward_per_slot_umec: '0100', deadline: s.now() + 3600 }, 'api');
  assert.equal(o.payment.msg.create_task.reward_per_slot, '100');
  assert.deepEqual(o.payment.funds, [{ denom: 'umec', amount: '300' }]);
  // What the chain keeps: Uint128 parses "0100" and serialises it as "100".
  s.fake.pay({ ...o.payment.msg.create_task, reward_per_slot: String(BigInt(o.payment.msg.create_task.reward_per_slot)) });
  const [a, b] = await Promise.all([s.svc.confirmOrder(o.order_id, o.secret), s.svc.confirmOrder(o.order_id, o.secret)]);
  assert.equal(a.task_id, b.task_id);
  assert.equal(a.token, b.token);
});

test('config: an unknown BEACON_REQUIRED_KYC stops startup instead of meaning level two', () => {
  for (const bad of ['KYC_LEVEL_3', '3', 'kyc_level_three']) assert.throws(() => loadConfig({ BEACON_REQUIRED_KYC: bad } as any), /BEACON_REQUIRED_KYC/, bad);
  assert.equal(loadConfig({ BEACON_REQUIRED_KYC: 'KYC_LEVEL_THREE' } as any).requiredKycLevel, 'KYC_LEVEL_THREE');
  assert.equal(loadConfig({ BEACON_REQUIRED_KYC: '' } as any).requiredKycLevel, 'KYC_LEVEL_TWO');
});

// Protects the "which model wrote this" line under a summary: when the API serves the request on a
// fallback model, that model is reported, also from the cache. The fake client stands in for the
// SDK; nothing is sent.
test('AI summary reports the fallback model when one served the request', async () => {
  const parsed = { overall: [], by_group: [], note: 'n' };
  const reply = (iterations: unknown) => ({ stop_reason: 'end_turn', parsed_output: parsed, model: 'ignored', usage: { iterations } });
  let next: unknown = reply([{ type: 'message', model: 'claude-opus-5-5' }, { type: 'fallback_message', model: 'claude-opus-4-8' }]);
  const client = { beta: { messages: { parse: async () => next } } } as any;
  const run = claudeSummarizer('claude-opus-5-5', client);
  const input: SummaryInput = { title: 't', language: 'en', questions: [], groups: [] };
  assert.equal((await run(input)).model, 'claude-opus-4-8');
  for (const none of [[{ type: 'message', model: 'claude-opus-5-5' }], [], null]) {
    next = reply(none);
    assert.equal((await run(input)).model, undefined, 'no fallback: the configured model is reported');
  }

  const ids: Record<string, Identity> = {};
  const who = [2, 3, 4, 5, 6].map(addr);
  who.forEach((a, i) => (ids[a] = ident(String(600 + i))));
  const s = setup(ids, { aiSummary: { model: 'claude-opus-5-5' } }, async () => ({ ...parsed, model: 'claude-opus-4-8' }));
  const { id, token } = await paidTask(s, 20);
  for (const a of who) {
    const r: any = await s.svc.submit(id, { address: a, answers: GOOD, consent: true, ai_notice: true });
    s.fake.claim(id, a, r.msg.claim);
  }
  const fresh = await s.svc.summary(id, token, false, 'en');
  assert.equal(fresh.model, 'claude-opus-4-8');
  assert.deepEqual(fresh.summary, parsed, 'the model name is not mixed into the summary itself');
  const cached = await s.svc.summary(id, token, false, 'en');
  assert.deepEqual([cached.cached, cached.model, cached.summary], [true, 'claude-opus-4-8', parsed]);
});

// Protects the retention promise in the privacy notice: answers and the summaries made from them
// go once the task deadline is more than the retention period back; newer tasks are untouched.
test('retention: purge deletes answers and summaries of tasks past the period, nothing else', () => {
  const store = new Store(':memory:');
  const day = 86400;
  const now = 1_800_000_000;
  for (const [taskId, deadline] of [[1, now - 91 * day], [2, now - 89 * day]] as const) {
    const order = { order_id: `o${taskId}`, commit_hash: `c${taskId}`, def: JSON.stringify(parseTaskDef(TASK)), meta_hash: 'm', slots: 1, reward: '0', deadline, source: 'api', created_at: 0 };
    store.insertOrder(order);
    store.activateTask({ ...order, task_id: null }, taskId, 0);
    store.insertSubmission({ task_id: taskId, did: 'd', address: 'a', region: 'twn', answers: GOOD, answer_hash: `claimed${taskId}`, low_quality: false, created_at: 1, ai_notice: false });
    store.markClaimed(store.submissionByHash(`claimed${taskId}`)!.id, 2);
    store.insertSubmission({ task_id: taskId, did: 'e', address: 'b', region: 'twn', answers: GOOD, answer_hash: `unclaimed${taskId}`, low_quality: false, created_at: 1, ai_notice: false });
    store.putSummary(taskId, 'k', '{}', 3);
  }
  assert.equal(store.purge(now, 90), 2, 'claimed and unclaimed answers of the old task');
  assert.equal(store.submissionByHash('claimed1'), undefined);
  assert.equal(store.submissionByHash('unclaimed1'), undefined);
  assert.equal(store.getSummary(1, 'k'), undefined);
  assert.equal(store.claimedSubmissions(2).length, 1);
  assert.ok(store.submissionByHash('unclaimed2'));
  assert.equal(store.getSummary(2, 'k'), '{}');
  assert.equal(store.purge(now, 90), 0);
});

// Protects the deletion promise in the consent notice: a respondent's answers (and summaries made
// from them) go, other respondents' stay, and a dry run deletes nothing.
test('erase a respondent: answers and summaries of their tasks go, a dry run changes nothing', () => {
  const st = new Store(':memory:');
  const sub = (task_id: number, did: string, address: string, h: string) => st.insertSubmission({ task_id, did, address, region: 'twn', answers: { q: 0 }, answer_hash: h, low_quality: false, created_at: 1, ai_notice: true });
  sub(1, 'd1', 'me1aaa', 'h1'); sub(2, 'd1', 'me1aaa', 'h2'); sub(1, 'd2', 'me1bbb', 'h3');
  st.putSummary(1, 'k', '{}', 1); st.putSummary(3, 'k', '{}', 1);
  st.applyCredit('d1', 1, -20, 100, 1);
  const count = () => (st.db.prepare('SELECT COUNT(*) AS n FROM submissions').get() as { n: number }).n;
  const dry = st.eraseRespondent({ address: 'me1aaa' }, true, true);
  assert.equal(dry.answers, 2);
  assert.equal(count(), 3, 'dry run deletes nothing');
  assert.equal(st.credit('d1', 100), 80);
  const r = st.eraseRespondent({ address: 'me1aaa' });
  assert.deepEqual([r.answers, r.tasks.sort()], [2, [1, 2]]);
  assert.equal(count(), 1);
  assert.equal(st.submissionByHash('h3')?.did, 'd2');
  assert.equal(st.getSummary(1, 'k'), undefined, 'summary made from the deleted answer is gone');
  assert.equal(st.getSummary(3, 'k'), '{}');
  assert.equal(st.credit('d1', 100), 80, 'quality score kept without withScore');
  st.eraseRespondent({ did: 'd1' }, true);
  assert.equal(st.credit('d1', 100), 100);
  assert.throws(() => st.eraseRespondent({}), /DID or an address/);
});

// Protects: the low-quality toggle cannot be used to read the answers of fewer people than the
// floor. Fails if: results with and without the toggle differ by one or two people's answers.
test('results: excluding low-quality answers is refused when it would single out a few people', async () => {
  const ids: Record<string, Identity> = {};
  for (let i = 1; i <= 6; i++) ids[addr(i)] = ident(String(200 + i));
  const s = setup(ids);
  const { id, token } = await paidTask(s, 20);
  for (let i = 1; i <= 6; i++) {
    const answers = i === 6 ? { ...GOOD, attn: 0 } : GOOD;
    if (i === 6) await s.svc.submit(id, { address: addr(i), answers, consent: true });
    const r: any = await s.svc.submit(id, { address: addr(i), answers, consent: true });
    s.fake.claim(id, addr(i), r.msg.claim);
  }
  const all = await s.svc.results(id, token, false);
  const excl = await s.svc.results(id, token, true);
  assert.equal(all.lowQuality, 1);
  assert.equal(excl.excludedLowQuality, false, 'one low-quality answer: the exclusion is not applied');
  assert.equal(excl.exclusionRefused, true);
  assert.deepEqual(excl.overall, all.overall);
});

// Protects: the quality check cannot be beaten by trying until one set of answers passes.
// Fails if: a clean proof is issued after the second failed check.
test('quality: after the second failure every later proof for the task is low quality', async () => {
  const s = setup({ [addr(1)]: ident('11') });
  const { id } = await paidTask(s);
  const bad = { ...GOOD, attn: 0 };
  await s.svc.submit(id, { address: addr(1), answers: bad, consent: true });
  await s.svc.submit(id, { address: addr(1), answers: bad, consent: true });
  const r: any = await s.svc.submit(id, { address: addr(1), answers: GOOD, consent: true });
  assert.equal(r.low_quality, true);
});

// Protects: a visitor cannot read the DID, country, KYC level or private credit score of an address.
test('public eligibility tells only whether and why, never identity details or credit', async () => {
  const s = setup({ [addr(1)]: ident('11'), [addr(2)]: ident('12') });
  for (let k = 0; k < 3; k++) s.store.applyCredit('12', 1000 + k, -20, 100, 0);
  const { id } = await paidTask(s);
  assert.deepEqual(await s.svc.publicEligibility(id, addr(1)), { eligible: true });
  assert.deepEqual(await s.svc.publicEligibility(id, addr(2)), { eligible: false, reason: 'credit_too_low' });
  await assert.rejects(s.svc.submit(id, { address: addr(2), answers: GOOD, consent: true }),
    (e: HttpError) => e.status === 403 && !('credit' in e.body) && !('did' in e.body));
});

test('question ids that are Object.prototype names are replaced, so answers to them are kept', () => {
  const def = parseTaskDef({ title: 't', questions: [{ id: '__proto__', type: 'text', text: 'a' }, { id: 'constructor', type: 'text', text: 'b' }] });
  assert.deepEqual(def.questions.map((q) => q.id), ['q1', 'q2']);
});

test('rate-limit key groups an IPv6 address by its /64 network; IPv4 is kept as is', () => {
  assert.equal(ipv6Prefix('2001:db8:1:2:aaaa::1'), '2001:db8:1:2::/64');
  assert.equal(ipv6Prefix('2001:0db8:0001:0002:ffff:ffff:ffff:ffff'), '2001:db8:1:2::/64');
  assert.equal(ipv6Prefix('2001:db8::5'), '2001:db8:0:0::/64');
  assert.equal(ipv6Prefix('203.0.113.9'), '203.0.113.9');
  assert.equal(ipv6Prefix('::ffff:203.0.113.9'), '::ffff:203.0.113.9');
});
