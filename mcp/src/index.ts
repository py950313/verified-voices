#!/usr/bin/env node
// MCP server: lets an AI agent ask ME ID verified humans and pay them in MEC from its own wallet.
// A thin layer over the Verified Voices HTTP API; every payment is checked and budgeted here.
//
// Env: BEACON_API (server URL), BEACON_CONTRACT (pinned), BEACON_CHAIN_ID (default mechain_400-1),
//      BEACON_RPC, AGENT_KEY_FILE (JSON with "mnemonic"), AGENT_BUDGET_MEC, AGENT_STATE_DIR.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { SigningCosmWasmClient } from '@cosmjs/cosmwasm-stargate';
import { DirectSecp256k1HdWallet } from '@cosmjs/proto-signing';
import { GasPrice } from '@cosmjs/stargate';
import { z } from 'zod';
import { checkPayment, fmtMec, Ledger, mecToUmec, untrusted, type Payment } from './agent.ts';

const API = (process.env.BEACON_API ?? 'http://localhost:8788').replace(/\/$/, '');
const CHAIN_ID = process.env.BEACON_CHAIN_ID ?? 'mechain_400-1';
const RPC = process.env.BEACON_RPC ?? 'http://118.175.0.249:26657';
const CONTRACT = process.env.BEACON_CONTRACT ?? '';
const STATE = process.env.AGENT_STATE_DIR ?? path.join(os.homedir(), '.verified-voices-agent');
const BUDGET = mecToUmec(process.env.AGENT_BUDGET_MEC ?? '1');
if (!CONTRACT) throw new Error('BEACON_CONTRACT must be set (the agent pins the contract it pays)');
if (CHAIN_ID === 'me-chain' && process.env.AGENT_ALLOW_MAINNET !== '1') throw new Error('mainnet payments need AGENT_ALLOW_MAINNET=1');

const ledger = new Ledger(path.join(STATE, 'ledger.json'), BUDGET);
const tokensFile = path.join(STATE, 'tokens.json');
const tokens: Record<string, string> = fs.existsSync(tokensFile) ? JSON.parse(fs.readFileSync(tokensFile, 'utf8')) : {};
const saveToken = (id: number, tok: string) => { tokens[id] = tok; fs.writeFileSync(tokensFile, JSON.stringify(tokens), { mode: 0o600 }); };

let signer: Promise<{ client: SigningCosmWasmClient; address: string }> | null = null;
function getSigner() {
  signer ??= (async () => {
    const keyFile = process.env.AGENT_KEY_FILE;
    if (!keyFile) throw new Error('AGENT_KEY_FILE is not set');
    const { mnemonic } = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
    const wallet = await DirectSecp256k1HdWallet.fromMnemonic(mnemonic, { prefix: 'me' });
    const [acc] = await wallet.getAccounts();
    const client = await SigningCosmWasmClient.connectWithSigner(RPC, wallet, { gasPrice: GasPrice.fromString('0.1umec') });
    const live = await client.getChainId();
    if (live !== CHAIN_ID) throw new Error(`RPC is on ${live}, expected ${CHAIN_ID}`);
    return { client, address: acc.address };
  })();
  return signer;
}

async function call(pathname: string, init: RequestInit = {}) {
  const r = await fetch(API + pathname, { ...init, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } });
  return { status: r.status, body: (await r.json().catch(() => ({}))) as any };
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
  description: 'Open a survey answered only by ME ID verified people (one answer per ID) and pay the rewards from the agent wallet into escrow. Unused reward is refunded on close. Include at least one attention check.',
  inputSchema: {
    title: z.string().max(120), description: z.string().max(2000).default(''), questions: z.array(question).min(1).max(30),
    slots: z.number().int().min(1).max(10000).describe('How many answers to buy'),
    reward_per_answer_mec: z.string().describe('MEC per answer, e.g. "0.01"; "0" allowed'),
    days_open: z.number().int().min(1).max(90).default(7),
    regions: z.array(z.string()).optional().describe('Limit to ID-document countries, e.g. ["twn","phl"]'),
  },
}, async (a) => {
  const intent = { slots: a.slots, rewardPerSlotUmec: mecToUmec(a.reward_per_answer_mec), deadline: Math.floor(Date.now() / 1000) + a.days_open * 86400 };
  const task = { title: a.title, description: a.description, questions: a.questions, conditions: a.regions?.length ? { regions: a.regions } : {} };
  const order = await call('/api/orders', { method: 'POST', body: JSON.stringify({ task, slots: intent.slots, reward_per_slot_umec: intent.rewardPerSlotUmec, deadline: intent.deadline }) });
  if (order.status !== 402) throw new Error(`expected 402 Payment Required, got ${order.status}: ${JSON.stringify(order.body).slice(0, 300)}`);
  const pay: Payment = order.body.payment;
  const amount = checkPayment(pay, intent, { chainId: CHAIN_ID, contract: CONTRACT });
  const { client, address } = await getSigner();
  const { tx } = await ledger.spend(order.body.order_id, amount, async () => {
    try {
      const r = await client.execute(address, CONTRACT, pay.msg, 'auto', 'verified-voices create_task', pay.funds);
      return { tx: r.transactionHash };
    } catch (e) {
      // Simulation, CheckTx and DeliverTx failures move no escrow funds, so the reservation is
      // released. Only a timeout after submission ("was submitted but was not yet found") is an
      // unknown outcome and stays reserved.
      if (!/was submitted but was not yet found/i.test(String(e))) Object.assign(e as object, { notBroadcast: true });
      throw e;
    }
  });
  for (let i = 0; i < 20; i++) {
    const c = await call(order.body.confirm.path, { method: 'POST', body: JSON.stringify({ secret: order.body.secret }) });
    if (c.status === 200) {
      saveToken(c.body.task_id, c.body.token);
      return text({ task_id: c.body.task_id, share_url: c.body.task_url, paid: fmtMec(amount), tx, budget_remaining: fmtMec(ledger.remaining()), agent_address: address });
    }
    if (c.status !== 402) throw new Error(`confirm failed: ${JSON.stringify(c.body)}`);
    await new Promise((ok) => setTimeout(ok, 4000));
  }
  throw new Error(`paid in ${tx} but the server did not see the task yet; call get_task_status later`);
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
  const token = tokens[task_id];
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
    note: `Countries with fewer than ${d.minGroup} answers are merged or only counted (${d.suppressed} suppressed). Country = ID-document country from KYC, not residence.`,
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
  const r = await client.execute(address, CONTRACT, { close: { task_id } }, 'auto', 'verified-voices close_task');
  const refund = r.events.flatMap((e) => e.attributes).find((x) => x.key === 'refund')?.value ?? '0';
  return text({ task_id, tx: r.transactionHash, refunded: fmtMec(refund) });
});

server.registerTool('budget_status', {
  title: 'Budget', description: 'Agent wallet balance and the spending cap.', inputSchema: {},
}, async () => {
  const { client, address } = await getSigner();
  const bal = await client.getBalance(address, 'umec');
  return text({ agent_address: address, wallet_balance: fmtMec(bal.amount), budget_cap: fmtMec(ledger.budget), spent: fmtMec(ledger.spent()), remaining: fmtMec(ledger.remaining()) });
});

await server.connect(new StdioServerTransport());
