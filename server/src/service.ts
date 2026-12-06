// Business logic shared by the web pages and the agent HTTP API.
import type { Config } from './config.ts';
import type { Chain, ChainClaim, ChainTask, Identity } from './chain.ts';
import { ADDRESS_RE } from './chain.ts';
import { canonical, proofPayload, randomToken, safeEqual, sha256hex, signLowS, taskToken, type Secrets } from './crypto.ts';
import type { Store } from './db.ts';
import { aggregate } from './results.ts';
import { summaryInput, type Summarizer, type SummaryResult } from './summary.ts';
import { InputError, parseTaskDef, publicDef, qualityProblems, validateAnswers } from './task.ts';

// Same ranks as the contract's `kyc_rank` (contract/src/identity.rs).
const KYC_RANK: Record<string, number> = { KYC_LEVEL_ONE: 1, KYC_LEVEL_TWO: 2, KYC_LEVEL_THREE: 3, KYC_LEVEL_FOUR: 4, KYC_LEVEL_FIVE: 5 };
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

export type Deps = { cfg: Config; chain: Chain; store: Store; secrets: Secrets; now: () => number; summarizer?: Summarizer };
type ContractConfig = { admin: string; paused: boolean; chain_identity?: boolean; min_kyc_level?: number; max_proof_ttl?: number };

export function service(d: Deps) {
  const { cfg, chain, store, secrets } = d;
  const now = () => Math.floor(d.now());
  let contractCfg: { at: number; value: ContractConfig | null } = { at: -Infinity, value: null };
  async function contractConfig(): Promise<ContractConfig | null> {
    if (now() - contractCfg.at > 60) {
      const value = await chain.query<ContractConfig>({ config: {} }).catch(() => contractCfg.value);
      contractCfg = { at: now(), value };
    }
    return contractCfg.value;
  }
  const summaries = new Map<string, Promise<SummaryResult>>();
  const lastSync = new Map<number, number>();

  /** Every task in the contract, oldest first (the query pages by 100). */
  async function allTasks(): Promise<ChainTask[]> {
    const out: ChainTask[] = [];
    let start: number | undefined;
    while (out.length < 5000) {
      const page = await chain.query<ChainTask[]>({ tasks: { start_after: start, limit: 100 } });
      out.push(...page);
      if (page.length < 100) break;
      start = page[page.length - 1].id;
    }
    return out;
  }

  async function loadEvidence() {
    const c = await contractConfig();
    const tasks = cfg.contract ? await allTasks() : [];
    // Some nodes run without a transaction index; the page then says the list is unavailable.
    const txs = chain.contractTxs ? await chain.contractTxs(20).catch(() => null) : null;
    return {
      network: cfg.network,
      chain_id: cfg.chainId,
      contract: cfg.contract,
      chain_identity: c?.chain_identity === true,
      explorer: cfg.explorer,
      task_count: tasks.length,
      claims_on_chain: tasks.reduce((n, x) => n + x.claimed, 0),
      // Newest first; the totals above cover every task.
      tasks: tasks.slice(-50).reverse().map((x) => ({ id: x.id, slots: x.slots, claimed: x.claimed, reward_per_slot_umec: x.reward_per_slot, status: x.status, created_at: x.created_at, deadline: x.deadline })),
      recent_txs: txs,
    };
  }
  let evidenceCache: { at: number; value: ReturnType<typeof loadEvidence> } | null = null;
  let statsCache: { at: number; value: Record<string, unknown> } | null = null;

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
    // When the contract checks ME IDs itself, a proof it would refuse must not be issued: the
    // respondent would answer and then fail to claim. So its minimum level applies here too, and a
    // development identity (which does not exist on chain) cannot answer.
    const c = await contractConfig();
    // A paused contract refuses every claim, so no answers are taken (and no proofs signed) meanwhile.
    if (c?.paused === true) return deny('contract_paused');
    const onChain = c?.chain_identity === true;
    if (onChain && id.dev) return deny('dev_identity_not_on_chain');
    const need = Math.max(KYC_RANK[cfg.requiredKycLevel] ?? 2, onChain ? c?.min_kyc_level ?? 0 : 0);
    if ((KYC_RANK[id.kycLevel] ?? 0) < need) return deny('kyc_level_too_low', { kycLevel: id.kycLevel });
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
    /**
     * What anyone may learn about an address: whether it can answer and why not. The DID, country,
     * KYC level and especially the private credit score stay on the server, or any visitor could
     * read them for any address (and link a score drop to one claim).
     */
    async publicEligibility(taskId: number, address: string) {
      const el = await eligibility(taskId, address);
      return el.eligible ? { eligible: true as const } : { eligible: false as const, reason: el.reason };
    },

    async info() {
      const c = await contractConfig();
      return {
        network: cfg.network,
        chainId: cfg.chainId,
        contract: cfg.contract,
        verifierPubkey: secrets.publicKeyB64,
        devIdentities: Object.keys(cfg.devIdentities).length > 0,
        minGroup: cfg.minGroup,
        // The contract itself checks each respondent's ME ID on ME Hub (see contract/src/identity.rs).
        chainIdentity: c?.chain_identity === true,
        aiSummary: !!(cfg.aiSummary && d.summarizer),
        explorer: cfg.explorer,
        // Public REST of the chain, for raw transaction links when there is no explorer.
        rest: cfg.rest,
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
      const rawReward = String(body.reward_per_slot_umec ?? '');
      if (!/^\d{1,20}$/.test(rawReward)) throw new InputError('reward_per_slot_umec must be an integer string in umec');
      // Canonical form, as the contract stores it: "0100" is kept on chain as "100", and confirmOrder
      // compares the two as strings.
      const reward = BigInt(rawReward).toString();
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
      // Read again: another confirm of this order may have activated it while the chain was queried.
      if (store.getOrder(orderId)?.task_id == null) store.activateTask(o, ct.id, now());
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
      if (!el.eligible) throw new HttpError(403, { error: 'not eligible', eligible: false, reason: el.reason });
      const t = requireTask(taskId);
      const answers = validateAnswers(t.def, body.answers);
      const problems = qualityProblems(t.def, answers);
      // After a second failed check every later proof for this task is low quality too; otherwise a
      // respondent could keep submitting until one set passes and claim only that proof.
      const failedBefore = store.failedAttempts(taskId, el.did);
      let lowQuality = failedBefore >= 2;
      if (problems.length) {
        store.addFailedAttempt(taskId, el.did);
        if (failedBefore === 0) return { retry: true, problems };
        lowQuality = true;
      }
      const answerHash = sha256hex(Buffer.concat([secrets.salt, Buffer.from(canonical({ taskId, did: el.did, answers, nonce: randomToken(16) }))]));
      // The admin can lower the contract's limit; a proof longer than it would be refused on claim.
      const limit = (await contractConfig())?.max_proof_ttl;
      const expires = now() + (typeof limit === 'number' && limit > 0 ? Math.min(PROOF_TTL, limit - 60) : PROOF_TTL);
      const signature = signLowS(secrets.privateKey, proofPayload({ chainId: cfg.chainId, contract: cfg.contract, taskId, sender: address, did: el.did, answerHash, expires }));
      // Recorded per answer: the AI line is only on the privacy notice while AI summaries are on, so
      // answers given before that (or through a client that did not show it) are never sent to the model.
      const aiNotice = body.ai_notice === true && !!(cfg.aiSummary && d.summarizer);
      store.insertSubmission({ task_id: taskId, did: el.did, address, region: el.region, answers, answer_hash: answerHash, low_quality: lowQuality, created_at: now(), ai_notice: aiNotice });
      return {
        retry: false,
        low_quality: lowQuality,
        contract: cfg.contract,
        msg: { claim: { task_id: taskId, did: el.did, answer_hash: answerHash, expires, signature } },
      };
    },

    async confirmClaim(taskId: number) {
      requireTask(taskId);
      // Anyone can call this, and a sync reads every claim of the task from the node, so it runs at
      // most once every 5 seconds per task (the results page syncs on its own anyway).
      const last = lastSync.get(taskId) ?? -Infinity;
      if (now() - last >= 5) {
        lastSync.set(taskId, now());
        await sync(taskId);
      }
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
        ...aggregate(t.def, store.claimedSubmissions(taskId), cfg.minGroup, excludeLow, secrets.salt),
      };
    },

    /**
     * AI summary of the free-text answers the creator can already see (groups above the
     * k-anonymity floor), cached per answer count so it is made once per new answer. Only answers
     * whose respondent agreed to the notice with the AI line are used; the floor applies to those.
     */
    async summary(taskId: number, token: unknown, excludeLow: boolean, language: 'zh' | 'en') {
      const t = checkToken(taskId, token);
      if (!cfg.aiSummary || !d.summarizer) throw new HttpError(501, { error: 'AI summary is not enabled on this server' });
      await sync(taskId);
      const claimed = store.claimedSubmissions(taskId);
      const agreed = claimed.filter((s) => s.ai_notice === 1);
      const withoutNotice = claimed.length - agreed.length;
      const agg = aggregate(t.def, agreed, cfg.minGroup, excludeLow, secrets.salt);
      const groups = [agg.overall, ...agg.groups].filter((g) => g != null);
      const input = summaryInput(t.def, groups, language);
      if (!input) {
        throw new HttpError(409, {
          error: `not enough answers to summarise (minimum ${cfg.minGroup} from respondents who agreed to AI processing) or no free-text questions`,
          answers_without_ai_notice: withoutNotice,
        });
      }
      const configured = cfg.aiSummary.model;
      const key = `${agg.total}|${excludeLow ? 1 : 0}|${language}|${configured}`;
      // `answers` is what the summary was made from: the shown groups, without suppressed answers.
      // `model` is the model that wrote it, which is not the configured one after an API fallback.
      const reply = (cached: boolean, { model, ...summary }: SummaryResult) =>
        ({ cached, answers: agg.overall?.n ?? agg.total, answers_without_ai_notice: withoutNotice, model: model ?? configured, summary });
      const cached = store.getSummary(taskId, key);
      if (cached) return reply(true, JSON.parse(cached));
      // Concurrent requests for the same summary share one model call.
      const mk = `${taskId}|${key}`;
      if (!summaries.has(mk)) {
        const job = d.summarizer(input).then(
          (s) => { store.putSummary(taskId, key, JSON.stringify(s), now()); return s; },
          (e) => { throw new HttpError(502, { error: `AI summary failed: ${String((e as Error).message ?? e).slice(0, 200)}` }); },
        );
        summaries.set(mk, job.finally(() => summaries.delete(mk)));
      }
      return reply(false, await summaries.get(mk)!);
    },

    /** Public, on-chain evidence of real use: contract settings, tasks and recent transactions. */
    async evidence() {
      // Anyone can call this, so the node is asked at most once every 15 seconds. A failed read is
      // reported (never shown as "0 tasks") and not cached.
      if (!evidenceCache || now() - evidenceCache.at >= 15) {
        const value = loadEvidence();
        evidenceCache = { at: now(), value };
        value.catch(() => { if (evidenceCache?.value === value) evidenceCache = null; });
      }
      return evidenceCache.value;
    },

    closeMsg(taskId: number, token: unknown) {
      checkToken(taskId, token);
      return { contract: cfg.contract, msg: { close: { task_id: taskId } } };
    },

    /** Public real-usage numbers for the demo: no per-person data. */
    async stats() {
      // Counted in SQL and cached for 15 seconds: this is public and must not load every answer.
      if (!statsCache || now() - statsCache.at >= 15) statsCache = { at: now(), value: { network: cfg.network, contract: cfg.contract, ...store.stats() } };
      return statsCache.value;
    },
  };
}

export type Service = ReturnType<typeof service>;
