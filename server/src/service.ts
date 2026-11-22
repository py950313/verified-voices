// Business logic shared by the web pages and the agent HTTP API.
import type { Config } from './config.ts';
import type { Chain, ChainClaim, ChainTask, Identity } from './chain.ts';
import { ADDRESS_RE } from './chain.ts';
import { canonical, proofPayload, randomToken, safeEqual, sha256hex, signLowS, taskToken, type Secrets } from './crypto.ts';
import type { Store } from './db.ts';
import { aggregate } from './results.ts';
import { InputError, parseTaskDef, publicDef, qualityProblems, validateAnswers } from './task.ts';

const KYC_RANK: Record<string, number> = { KYC_LEVEL_ONE: 1, KYC_LEVEL_TWO: 2, KYC_LEVEL_THREE: 3 };
/** Proofs are valid a little under the contract's 600-second limit to leave room for clock skew. */
const PROOF_TTL = 540;

export class HttpError extends Error {
  status: number;
  body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.error ?? status));
    this.status = status;
    this.body = body;
  }
}

export type Deps = { cfg: Config; chain: Chain; store: Store; secrets: Secrets; now: () => number };

export function service(d: Deps) {
  const { cfg, chain, store, secrets } = d;
  const now = () => Math.floor(d.now());

  async function chainTask(taskId: number): Promise<ChainTask> {
    return chain.query<ChainTask>({ task: { task_id: taskId } });
  }

  function requireTask(taskId: number) {
    const t = store.getTask(taskId);
    if (!t) throw new HttpError(404, { error: 'task not found' });
    return t;
  }

  function checkToken(taskId: number, token: unknown) {
    const t = requireTask(taskId);
    if (typeof token !== 'string' || !safeEqual(token, taskToken(secrets.tokenKey, t.order_id))) {
      throw new HttpError(403, { error: 'invalid task token' });
    }
    return t;
  }

  /** Pulls every on-chain claim of a task and settles it locally (mark claimed, apply credit once). */
  async function sync(taskId: number) {
    let start: string | undefined;
    for (;;) {
      const page = await chain.query<{ did: string; claim: ChainClaim }[]>({ claims: { task_id: taskId, start_after: start, limit: 100 } });
      for (const { did, claim } of page) {
        const sub = store.submissionByHash(claim.answer_hash);
        if (!sub || sub.did !== did || sub.task_id !== taskId) continue;
        store.markClaimed(sub.id, now());
        if (sub.low_quality) store.applyCredit(did, taskId, -cfg.credit.lowQualityPenalty, cfg.credit.start, now());
      }
      if (page.length < 100) break;
      start = page[page.length - 1].did;
    }
  }

  async function eligibility(taskId: number, address: string) {
    if (!ADDRESS_RE.test(address)) throw new InputError('address must be a me1... address');
    const t = requireTask(taskId);
    const ct = await chainTask(taskId);
    const deny = (reason: string, extra: object = {}) => ({ eligible: false as const, reason, ...extra });
    if (ct.status !== 'open') return deny('task_closed');
    if (now() >= ct.deadline) return deny('task_expired');
    if (ct.claimed >= ct.slots) return deny('task_full');
    const id: Identity | null = await chain.identity(address);
    if (!id) return deny('no_me_id');
    if (id.status !== 'DID_STATUS_ACTIVE') return deny('me_id_inactive');
    if ((KYC_RANK[id.kycLevel] ?? 0) < (KYC_RANK[cfg.requiredKycLevel] ?? 2)) return deny('kyc_level_too_low', { kycLevel: id.kycLevel });
    const regions = t.def.conditions.regions;
    if (regions?.length && !regions.includes(id.region)) return deny('region_not_allowed', { region: id.region });
    const credit = store.credit(id.did, cfg.credit.start);
    const floor = Math.max(cfg.credit.threshold, t.def.conditions.minCredit ?? 0);
    if (credit < floor) return deny('credit_too_low', { credit, floor });
    const claimed = await chain.query<ChainClaim | null>({ claimed: { task_id: taskId, did: id.did } });
    if (claimed) return deny('already_claimed');
    return { eligible: true as const, did: id.did, region: id.region, credit, dev: id.dev ?? false };
  }

  return {
    sync,
    eligibility,

    info() {
      return {
        network: cfg.network,
        chainId: cfg.chainId,
        contract: cfg.contract,
        verifierPubkey: secrets.publicKeyB64,
        devIdentities: Object.keys(cfg.devIdentities).length > 0,
        minGroup: cfg.minGroup,
      };
    },

    /**
     * Step 1 of payment (HTTP 402). The secret is returned once; its hash goes on chain with the
     * payment, and only someone holding the secret can turn that payment into a results token.
     */
    createOrder(body: Record<string, unknown>, source: 'web' | 'api') {
      const def = parseTaskDef(body.task);
      const slots = Number(body.slots);
      if (!Number.isInteger(slots) || slots < 1 || slots > 10000) throw new InputError('slots must be 1..10000');
      const reward = String(body.reward_per_slot_umec ?? '');
      if (!/^\d{1,20}$/.test(reward)) throw new InputError('reward_per_slot_umec must be an integer string in umec');
      const deadline = Number(body.deadline);
      if (!Number.isInteger(deadline) || deadline < now() + 600 || deadline > now() + 90 * 86400) {
        throw new InputError('deadline must be a unix time between 10 minutes and 90 days from now');
      }
      const total = (BigInt(reward) * BigInt(slots)).toString();
      const secret = randomToken(32);
      const orderCommit = sha256hex(secret);
      const metaHash = sha256hex(canonical(def));
      const orderId = randomToken(12);
      store.insertOrder({ order_id: orderId, commit_hash: orderCommit, def: JSON.stringify(def), meta_hash: metaHash, slots, reward, deadline, source, created_at: now() });
      return {
        order_id: orderId,
        secret,
        payment: {
          chain_id: cfg.chainId,
          contract: cfg.contract,
          msg: { create_task: { slots, reward_per_slot: reward, deadline, order_commit: orderCommit, meta_hash: metaHash } },
          funds: total === '0' ? [] : [{ denom: 'umec', amount: total }],
          total_umec: total,
        },
        confirm: { method: 'POST', path: `/api/orders/${orderId}/confirm`, body: { secret: '<the secret above>' } },
      };
    },

    /** Step 2: verify the payment from contract state (not from a tx hash) and issue the token. */
    async confirmOrder(orderId: string, secret: unknown) {
      const o = store.getOrder(orderId);
      if (!o) throw new HttpError(404, { error: 'order not found' });
      if (typeof secret !== 'string' || !safeEqual(sha256hex(secret), o.commit_hash)) throw new HttpError(403, { error: 'wrong secret' });
      const ct = await chain.query<ChainTask | null>({ task_by_commit: { order_commit: o.commit_hash } });
      if (!ct) throw new HttpError(402, { error: 'payment not found on chain yet', retry_after_seconds: 6 });
      const mismatch = ct.slots !== o.slots || ct.reward_per_slot !== o.reward || ct.deadline !== o.deadline || ct.meta_hash !== o.meta_hash;
      if (mismatch) throw new HttpError(409, { error: 'on-chain task does not match the order' });
      if (o.task_id == null) store.activateTask(o, ct.id, now());
      const token = taskToken(secrets.tokenKey, o.order_id);
      return {
        task_id: ct.id,
        token,
        task_url: `${cfg.publicUrl}/#/task/${ct.id}`,
        results_url: `${cfg.publicUrl}/#/results/${ct.id}?token=${token}`,
        creator: ct.creator,
      };
    },

    async publicTask(taskId: number) {
      const t = requireTask(taskId);
      const ct = await chainTask(taskId);
      return {
        task_id: taskId,
        ...publicDef(t.def),
        slots: ct.slots,
        claimed: ct.claimed,
        reward_per_slot_umec: ct.reward_per_slot,
        deadline: ct.deadline,
        status: ct.status,
        creator: ct.creator,
        contract: cfg.contract,
        chain_id: cfg.chainId,
      };
    },

    /**
     * Checks answers and issues a claim proof. The first failed quality check asks for a retry;
     * a later failure is accepted but marked low quality. Credit is only deducted once the claim
     * lands on chain, which only the address owner can do; that stops someone from submitting bad
     * answers under another person's address to lower their score.
     */
    async submit(taskId: number, body: Record<string, unknown>) {
      if (body.consent !== true) throw new InputError('consent to the privacy notice is required');
      const address = String(body.address ?? '');
      const el = await eligibility(taskId, address);
      if (!el.eligible) throw new HttpError(403, { error: 'not eligible', ...el });
      const t = requireTask(taskId);
      const answers = validateAnswers(t.def, body.answers);
      const problems = qualityProblems(t.def, answers);
      let lowQuality = false;
      if (problems.length) {
        const failedBefore = store.failedAttempts(taskId, el.did);
        store.addFailedAttempt(taskId, el.did);
        if (failedBefore === 0) return { retry: true, problems };
        lowQuality = true;
      }
      const answerHash = sha256hex(Buffer.concat([secrets.salt, Buffer.from(canonical({ taskId, did: el.did, answers, nonce: randomToken(16) }))]));
      const expires = now() + PROOF_TTL;
      const signature = signLowS(secrets.privateKey, proofPayload({ chainId: cfg.chainId, contract: cfg.contract, taskId, sender: address, did: el.did, answerHash, expires }));
      store.insertSubmission({ task_id: taskId, did: el.did, address, region: el.region, answers, answer_hash: answerHash, low_quality: lowQuality, created_at: now() });
      return {
        retry: false,
        low_quality: lowQuality,
        contract: cfg.contract,
        msg: { claim: { task_id: taskId, did: el.did, answer_hash: answerHash, expires, signature } },
      };
    },

    async confirmClaim(taskId: number) {
      requireTask(taskId);
      await sync(taskId);
      return { ok: true };
    },

    async results(taskId: number, token: unknown, excludeLow: boolean) {
      const t = checkToken(taskId, token);
      await sync(taskId);
      const ct = await chainTask(taskId);
      return {
        task_id: taskId,
        title: t.def.title,
        questions: publicDef(t.def).questions,
        chain: { status: ct.status, slots: ct.slots, claimed: ct.claimed, escrow: ct.escrow, refunded: ct.refunded, deadline: ct.deadline },
        ...aggregate(t.def, store.claimedSubmissions(taskId), cfg.minGroup, excludeLow),
      };
    },

    closeMsg(taskId: number, token: unknown) {
      checkToken(taskId, token);
      return { contract: cfg.contract, msg: { close: { task_id: taskId } } };
    },

    /** Public real-usage numbers for the demo: no per-person data. */
    async stats() {
      const ids = store.listTaskIds();
      let claims = 0;
      const countries = new Set<string>();
      for (const id of ids) {
        const subs = store.claimedSubmissions(id);
        claims += subs.length;
        subs.forEach((s) => s.region && s.region !== 'me_earth' && countries.add(s.region));
      }
      return { network: cfg.network, contract: cfg.contract, tasks: ids.length, verified_answers: claims, countries: countries.size };
    },
  };
}

export type Service = ReturnType<typeof service>;
