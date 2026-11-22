// Service tests against an in-memory fake of the contract's query interface.
// Protects: the 402 commit-reveal payment flow, eligibility rules, the retry-then-low-quality
// rule, credit applied only after an on-chain claim and only once, the k-anonymity floor on
// results, and that issued proofs verify under the backend public key.
// Fails if: a payment can be redeemed without the secret or twice, a mismatching on-chain task is
// accepted, credit can be lowered without a claim, or a small country group is shown on its own.
// Passing does NOT prove the real contract accepts these proofs; see contract tests and
// test/vector.test.ts for the shared payload format.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { assertSafe, loadConfig } from '../src/config.ts';
import type { Chain, ChainTask, Identity } from '../src/chain.ts';
import { loadSecrets, proofPayload } from '../src/crypto.ts';
import { Store } from '../src/db.ts';
import { HttpError, service } from '../src/service.ts';
import { InputError, parseTaskDef, publicDef } from '../src/task.ts';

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
  const chain: Chain = {
    async chainId() { return 'mechain_400-1'; },
    async identity(a) { return identities[a] ?? null; },
    async query<T>(msg: any): Promise<T> {
      if (msg.task) { const t = tasks.get(msg.task.task_id); if (!t) throw new Error('not found'); return t as T; }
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

function setup(identities: Record<string, Identity> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beacon-'));
  const cfg = { ...loadConfig({ BEACON_CONTRACT: CONTRACT, BEACON_DATA_DIR: dir } as any) };
  const fake = fakeChain(identities);
  const secrets = loadSecrets(dir);
  const store = new Store(':memory:');
  let t = 1_800_000_000;
  const svc = service({ cfg, chain: fake.chain, store, secrets, now: () => t });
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
  assert.deepEqual(res.overall!.choices.use, [9, 0, 0]);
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
