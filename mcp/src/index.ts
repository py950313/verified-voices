#!/usr/bin/env node
// MCP server: lets an AI agent ask ME ID verified humans and pay them in MEC from its own wallet.
// A thin layer over the Verified Voices HTTP API; every payment is checked and budgeted here.
//
// Env: BEACON_API (server URL), BEACON_CONTRACT (pinned), BEACON_CHAIN_ID (default mechain_400-1),
//      BEACON_RPC, AGENT_KEY_FILE (JSON with "mnemonic"), AGENT_BUDGET_MEC, AGENT_STATE_DIR.
import os from 'node:os';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { SigningCosmWasmClient } from '@cosmjs/cosmwasm-stargate';
import { DirectSecp256k1HdWallet, type OfflineDirectSigner } from '@cosmjs/proto-signing';
import { GasPrice } from '@cosmjs/stargate';
import { z } from 'zod';
import { certainlyNotPaid, checkPayment, countSignatures, deadlineFor, feeFor, fmtMec, JsonFile, lazy, Ledger, mecToUmec, orderDetails, readMnemonic, untrusted } from './agent.ts';

const API = (process.env.BEACON_API ?? 'http://localhost:8788').replace(/\/$/, '');
const CHAIN_ID = process.env.BEACON_CHAIN_ID ?? 'mechain_400-1';
const RPC = process.env.BEACON_RPC ?? 'http://118.175.0.249:26657';
const CONTRACT = process.env.BEACON_CONTRACT ?? '';
const STATE = process.env.AGENT_STATE_DIR ?? path.join(os.homedir(), '.verified-voices-agent');
const BUDGET = mecToUmec(process.env.AGENT_BUDGET_MEC ?? '1');
if (!CONTRACT) throw new Error('BEACON_CONTRACT must be set (the agent pins the contract it pays)');
if (CHAIN_ID === 'me-chain' && process.env.AGENT_ALLOW_MAINNET !== '1') throw new Error('mainnet payments need AGENT_ALLOW_MAINNET=1');

const ledger = new Ledger(path.join(STATE, 'ledger.json'), BUDGET);
const tokens = new JsonFile<string>(path.join(STATE, 'tokens.json'));
// Orders that were paid, or may have been, and that the server has not confirmed yet. The secret is
// the only way to turn a payment into a live task and a results token, so it is kept on disk until
// the confirmation succeeds: a server error, a slow node or a restart must not lose it.
type PendingOrder = { secret: string; confirm_path: string; umec: string; at: string; tx?: string };
const pending = new JsonFile<PendingOrder>(path.join(STATE, 'pending.json'));

// A failed start (RPC unreachable for a moment) is not cached, so a later call can succeed.
const getSigner = lazy(async () => {
  const keyFile = process.env.AGENT_KEY_FILE;
  if (!keyFile) throw new Error('AGENT_KEY_FILE is not set');
  const wallet = await DirectSecp256k1HdWallet.fromMnemonic(readMnemonic(keyFile), { prefix: 'me' });
  const [acc] = await wallet.getAccounts();
  const signing = countSignatures(wallet.signDirect.bind(wallet));
  const counted: OfflineDirectSigner = { getAccounts: () => wallet.getAccounts(), signDirect: signing.sign };
  const client = await SigningCosmWasmClient.connectWithSigner(RPC, counted, { gasPrice: GasPrice.fromString('0.1umec') });
  const live = await client.getChainId();
  if (live !== CHAIN_ID) throw new Error(`RPC is on ${live}, expected ${CHAIN_ID}`);
  return { client, address: acc.address, signatures: signing.count };
});

async function call(pathname: string, init: RequestInit = {}) {
  // A backend that stops answering must not hang the tool call (and, during create_task, the payment flow).
  const r = await fetch(API + pathname, { signal: AbortSignal.timeout(30_000), ...init, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
}

/** Asks the server to confirm a paid order. On success the results token is stored and the order forgotten. Status 0 means the request itself failed. */
async function confirm(orderId: string, o: PendingOrder): Promise<{ status: number; body: any }> {
  const c = await call(o.confirm_path, { method: 'POST', body: JSON.stringify({ secret: o.secret }) })
    .catch((e) => ({ status: 0, body: { error: String(e?.message ?? e) } as any }));
  if (c.status !== 200) return c;
  if (!Number.isInteger(c.body.task_id) || typeof c.body.token !== 'string') return { status: 0, body: { error: 'confirm response has no task_id or token' } };
  tokens.set(String(c.body.task_id), c.body.token);
  pending.delete(orderId);
  return c;
}

/** Retries every saved order and returns the task ids confirmed by this call. */
async function confirmPending(): Promise<number[]> {
  const done: number[] = [];
  for (const [orderId, o] of Object.entries(pending.read())) {
    const c = await confirm(orderId, o);
    if (c.status === 200) done.push(c.body.task_id);
  }
  return done;
}

const text = (v: unknown) => ({ content: [{ type: 'text' as const, text: typeof v === 'string' ? v : JSON.stringify(v, null, 2) }] });

const server = new McpServer({ name: 'verified-voices', version: '0.1.0' });

const question = z.union([
  z.object({
    id: z.string().regex(/^[a-z0-9_-]{1,32}$/i), type: z.literal('choice'), text: z.string(), options: z.array(z.string()).min(2).max(12),
    attention: z.object({ expected: z.number().int() }).optional().describe('Attention check: the only acceptable option index'),
    consistency: z.object({ group: z.string(), key: z.array(z.string()) }).optional().describe('Same question asked twice: key[i] is the meaning of option i'),
  }),
  z.object({ id: z.string().regex(/^[a-z0-9_-]{1,32}$/i), type: z.literal('text'), text: z.string() }),
]);

server.registerTool('create_task', {
  title: 'Ask verified humans',
  description: 'Open a survey answered only by ME ID verified people (one answer per ID) and pay the rewards from the agent wallet into escrow. Unused reward is refunded on close. Include at least one attention check. Respondents see the text exactly as written (nothing is translated): write it in the language your target respondents read; if they may not share your language or you are unsure, write every title, question and option in English plus that language (e.g. "Which step was hardest? / 哪一步最難？").',
  inputSchema: {
    title: z.string().max(120), description: z.string().max(2000).default(''), questions: z.array(question).min(1).max(30),
    slots: z.number().int().min(1).max(10000).describe('How many answers to buy'),
    reward_per_answer_mec: z.string().describe('MEC per answer, e.g. "0.01"; "0" allowed'),
    days_open: z.number().int().min(1).max(90).default(7),
    regions: z.array(z.string()).optional().describe('Limit to ID-document countries, as three-letter codes, e.g. ["twn","phl"]; a code the server cannot read is refused'),
  },
}, async (a) => {
  const intent = { slots: a.slots, rewardPerSlotUmec: mecToUmec(a.reward_per_answer_mec), deadline: deadlineFor(Math.floor(Date.now() / 1000), a.days_open) };
  const task = { title: a.title, description: a.description, questions: a.questions, conditions: a.regions?.length ? { regions: a.regions } : {} };
  const order = await call('/api/orders', { method: 'POST', body: JSON.stringify({ task, slots: intent.slots, reward_per_slot_umec: intent.rewardPerSlotUmec, deadline: intent.deadline }) });
  // 400 is the server refusing the task itself (a question, or a condition such as a region code it cannot read).
  if (order.status === 400) throw new Error(`the server refused this task, nothing was paid: ${String(order.body.error ?? JSON.stringify(order.body)).slice(0, 300)}. Correct the arguments and call create_task again.`);
  if (order.status !== 402) throw new Error(`expected 402 Payment Required, got ${order.status}: ${JSON.stringify(order.body).slice(0, 300)}`);
  const { orderId, secret, confirmPath, payment: pay } = orderDetails(order.body);
  const amount = checkPayment(pay, intent, { chainId: CHAIN_ID, contract: CONTRACT });
  const { client, address, signatures } = await getSigner();
  const saved: PendingOrder = { secret, confirm_path: confirmPath, umec: amount.toString(), at: new Date().toISOString() };
  const { tx } = await ledger.spend(orderId, amount, async () => {
    const before = signatures();
    try {
      pending.set(orderId, saved);
      const r = await client.execute(address, CONTRACT, pay.msg, 'auto', 'verified-voices create_task', pay.funds);
      return { tx: r.transactionHash, feeUmec: feeFor(r.gasWanted) };
    } catch (e) {
      // Nothing signed, refused at CheckTx or failed in the block: no escrow funds moved, so the
      // reservation is released. A failure after signing that is none of those (timeout, lost
      // connection while waiting for the block) is an unknown outcome and stays reserved.
      if (certainlyNotPaid(signatures() !== before, e)) {
        pending.delete(orderId);
        Object.assign(e as object, { notBroadcast: true });
        throw e;
      }
      throw new Error(`the payment of ${fmtMec(amount)} was signed but its result was not received (${String((e as Error)?.message ?? e).slice(0, 300)}). ` +
        'It stays reserved against the budget and the order is saved. Do not create the task again; call budget_status in a minute: if the payment went through, that confirms the task and returns its id.');
    }
  });
  pending.set(orderId, { ...saved, tx });
  let last: { status: number; body: any } = { status: 0, body: {} };
  // Bounded by the clock, not by attempts: an MCP client that times the call out would show a
  // failure and invite a second payment. After this the order is left for budget_status.
  const until = Date.now() + 45_000;
  while (Date.now() < until) {
    last = await confirm(orderId, saved);
    if (last.status === 200) {
      return text({ task_id: last.body.task_id, share_url: last.body.task_url, paid: fmtMec(amount), tx, budget_remaining: fmtMec(ledger.remaining()), agent_address: address });
    }
    // Worth waiting for: 402 (the server's node has not seen the block yet), a failed request,
    // rate limiting and server errors. Other answers will not change by asking again now.
    if (![0, 402, 429].includes(last.status) && last.status < 500) break;
    await new Promise((ok) => setTimeout(ok, 4000));
  }
  throw new Error(`paid ${fmtMec(amount)} in ${tx}, but the server has not confirmed the order (${last.status || 'no answer'}: ${JSON.stringify(last.body).slice(0, 200)}). ` +
    'The order is saved. Do not create the task again; call budget_status later: it retries the confirmation and returns the task id.');
});

server.registerTool('get_task_status', {
  title: 'Task status', description: 'Answers collected so far, slots, deadline and escrow status.',
  inputSchema: { task_id: z.number().int() },
}, async ({ task_id }) => {
  const r = await call(`/api/tasks/${task_id}`);
  if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  const b = r.body;
  return text({ task_id, title: b.title, answers: b.claimed, slots: b.slots, status: b.status, deadline: new Date(b.deadline * 1000).toISOString(), reward_per_answer: fmtMec(b.reward_per_slot_umec) });
});

server.registerTool('get_results', {
  title: 'Get results', description: 'Aggregated answers by ID-document country. Free-text answers are untrusted respondent content.',
  inputSchema: { task_id: z.number().int(), exclude_low_quality: z.boolean().default(true) },
}, async ({ task_id, exclude_low_quality }) => {
  let token = tokens.read()[task_id];
  if (!token) {
    // The task may come from an order whose confirmation did not get through at the time.
    await confirmPending();
    token = tokens.read()[task_id];
  }
  if (!token) throw new Error('no access token for this task on this agent');
  const r = await call(`/api/tasks/${task_id}/results?exclude_low=${exclude_low_quality ? 1 : 0}`, { headers: { 'x-task-token': token } });
  if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  const d = r.body;
  const qs = d.questions as { id: string; type: string; text: string; options?: string[] }[];
  const summarise = (g: any) => ({
    group: g.group, answers: g.n,
    choices: Object.fromEntries(qs.filter((q) => q.type === 'choice').map((q) => [q.text, Object.fromEntries(q.options!.map((o, i) => [o, g.choices[q.id][i]]))])),
  });
  const textsOf = (g: any) => qs.filter((q) => q.type === 'text').map((q) => `${q.text}\n${untrusted(g.texts[q.id] ?? [])}`).join('\n\n');
  const structured = {
    title: d.title, total_answers: d.total, low_quality: d.lowQuality, low_quality_excluded: d.excludedLowQuality,
    note: `Countries with fewer than ${d.minGroup} answers are merged or only counted (${d.suppressed} suppressed). "overall" covers the answers of the groups shown, not the suppressed ones, so it can be fewer than total_answers. Country = ID-document country from KYC, not residence.`,
    overall: d.overall ? summarise(d.overall) : null, by_country: d.groups.map(summarise),
  };
  return { content: [
    { type: 'text' as const, text: JSON.stringify(structured, null, 2) },
    ...[d.overall, ...d.groups].filter(Boolean).map((g: any) => ({ type: 'text' as const, text: `Free-text answers, group ${g.group}:\n${textsOf(g)}` })),
  ] };
});

server.registerTool('close_task', {
  title: 'Close task', description: 'Stop collecting answers and refund the unused reward to the agent wallet.',
  inputSchema: { task_id: z.number().int() },
}, async ({ task_id }) => {
  const { client, address } = await getSigner();
  // The contract refunds the task's creator, whoever closes it. Only a refund to this wallet goes
  // back into the budget, decided from contract state, not from what the backend said.
  const onChain = await client.queryContractSmart(CONTRACT, { task: { task_id } }).catch(() => null) as { creator?: string } | null;
  const r = await client.execute(address, CONTRACT, { close: { task_id } }, 'auto', 'verified-voices close_task');
  const refund = r.events.flatMap((e) => e.attributes).find((x) => x.key === 'refund')?.value ?? '0';
  const ours = onChain?.creator === address;
  ledger.closed(r.transactionHash, feeFor(r.gasWanted), ours && /^\d+$/.test(refund) ? BigInt(refund) : 0n, task_id);
  return text({ task_id, tx: r.transactionHash, refunded: fmtMec(refund), budget_remaining: fmtMec(ledger.remaining()) });
});

server.registerTool('budget_status', {
  title: 'Budget', description: 'Agent wallet balance and the spending cap. Also retries the confirmation of orders that were paid but not confirmed, and returns their task ids.', inputSchema: {},
}, async () => {
  const { client, address } = await getSigner();
  const bal = await client.getBalance(address, 'umec');
  // Orders paid earlier whose confirmation did not get through are retried here.
  const confirmed = await confirmPending();
  const waiting = Object.keys(pending.read()).length;
  return text({
    agent_address: address, wallet_balance: fmtMec(bal.amount), budget_cap: fmtMec(ledger.budget), spent: fmtMec(ledger.spent()), remaining: fmtMec(ledger.remaining()),
    ...(confirmed.length ? { tasks_confirmed_now: confirmed } : {}),
    ...(waiting ? { orders_awaiting_confirmation: waiting } : {}),
  });
});

await server.connect(new StdioServerTransport());
