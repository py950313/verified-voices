// Runs create_task in the real MCP server (src/index.ts) against local stand-ins for the node RPC
// and the HTTP API, with a throwaway key. Protects what happens to the budget and to the order
// secret in each outcome of a payment: refused before signing, refused by the node, sent with the
// result lost, and paid with the first confirmation failing. Fails if a reservation is released
// while the transaction may still land, if a payment that certainly did not happen stays reserved,
// or if a paid order cannot be confirmed later. Passing does NOT prove anything about the real
// chain: the stand-in only answers the few RPC calls cosmjs makes, with made-up results.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { DirectSecp256k1HdWallet } from '@cosmjs/proto-signing';

// Minimal protobuf writers for the three query answers cosmjs decodes.
const varint = (n: number): number[] => (n >= 0x80 ? [(n & 0x7f) | 0x80, ...varint(Math.floor(n / 128))] : [n]);
const bytes = (field: number, b: number[]) => [(field << 3) | 2, ...varint(b.length), ...b];
const text = (field: number, s: string) => bytes(field, [...Buffer.from(s)]);
const int = (field: number, n: number) => [field << 3, ...varint(n)];
const b64 = (b: number[]) => Buffer.from(b).toString('base64');

function listen(handler: (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void) {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d)).on('end', () => handler(req, body, res));
  });
  return new Promise<{ url: string; close: () => Promise<unknown> }>((ok) => server.listen(0, '127.0.0.1', () =>
    ok({ url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, close: () => new Promise((done) => server.close(done)) })));
}

test('create_task: budget and order secret in each payment outcome', { timeout: 120_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-pay-'));
  const state = path.join(dir, 'state');
  const readState = (name: string) => JSON.parse(fs.readFileSync(path.join(state, name), 'utf8'));
  const wallet = await DirectSecp256k1HdWallet.generate(12, { prefix: 'me' });
  const [{ address }] = await wallet.getAccounts();
  const keyFile = path.join(dir, 'agent.json');
  fs.writeFileSync(keyFile, JSON.stringify({ mnemonic: wallet.mnemonic }));

  // ---- node RPC stand-in (Tendermint 0.37 JSON-RPC, like ME Hub) ----
  const node = { simulate: 'ok' as 'ok' | 'fail', checkTx: 'ok' as 'ok' | 'refuse', search: 'found' as 'found' | 'down', broadcasts: 0 };
  const sent = new Map<string, string>();
  const rpc = await listen((_req, body, res) => {
    const { id, method, params } = JSON.parse(body);
    const reply = (result: unknown) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id, result }));
    const query = (value: number[]) => reply({ response: { code: 0, log: '', info: '', index: '0', key: null, value: b64(value), proofOps: null, height: '100', codespace: '' } });
    if (method === 'status') {
      return reply({
        node_info: { protocol_version: { p2p: '8', block: '11', app: '0' }, id: '23ef09dca9e0d998b466363f9896bc9e105d8e19', listen_addr: 'tcp://0.0.0.0:26656', network: 'mechain_400-1', version: '0.37.5', channels: '40202122233038606100', moniker: 'stand-in', other: { tx_index: 'on', rpc_address: 'tcp://0.0.0.0:26657' } },
        sync_info: { latest_block_hash: 'C0'.repeat(32), latest_app_hash: 'E6'.repeat(32), latest_block_height: '100', latest_block_time: '2026-11-29T19:20:50.085837308Z', earliest_block_hash: 'BB'.repeat(32), earliest_app_hash: 'E3'.repeat(32), earliest_block_height: '1', earliest_block_time: '2026-01-26T13:41:43.286280058Z', catching_up: false },
        validator_info: { address: '98'.repeat(20), pub_key: { type: 'tendermint/PubKeyEd25519', value: Buffer.alloc(32, 1).toString('base64') }, voting_power: '1' },
      });
    }
    if (method === 'abci_query' && params.path === '/cosmos.auth.v1beta1.Query/Account') {
      return query(bytes(1, [...text(1, '/cosmos.auth.v1beta1.BaseAccount'), ...bytes(2, [...text(1, address), ...int(3, 7), ...int(4, node.broadcasts)])]));
    }
    if (method === 'abci_query' && params.path === '/cosmos.bank.v1beta1.Query/Balance') return query(bytes(1, [...text(1, 'umec'), ...text(2, '50000000')]));
    if (method === 'abci_query' && params.path === '/cosmos.tx.v1beta1.Service/Simulate') {
      if (node.simulate === 'fail') return reply({ response: { code: 6, log: 'failed to execute message; message index: 0: contract is paused', info: '', index: '0', key: null, value: null, proofOps: null, height: '100', codespace: 'sdk' } });
      return query(bytes(1, [...int(1, 300000), ...int(2, 200000)]));
    }
    if (method === 'broadcast_tx_sync') {
      if (node.checkTx === 'refuse') return reply({ code: 13, data: '', log: 'insufficient fee', codespace: 'sdk', hash: 'CD'.repeat(32) });
      node.broadcasts += 1;
      const hash = crypto.createHash('sha256').update(Buffer.from(params.tx, 'base64')).digest('hex').toUpperCase();
      sent.set(hash, params.tx);
      return reply({ code: 0, data: '', log: '', codespace: '', hash });
    }
    if (method === 'tx_search') {
      // The node accepted the transaction, then stops answering while the agent waits for the block.
      if (node.search === 'down') return void res.writeHead(500).end('gateway error');
      const hash = /tx\.hash='([0-9A-F]{64})'/.exec(params.query)?.[1] ?? '';
      const tx = sent.get(hash);
      if (!tx) return reply({ txs: [], total_count: '0' });
      const events = [{ type: 'wasm', attributes: [{ key: 'action', value: 'create_task' }, { key: 'task_id', value: '12' }] }];
      return reply({ txs: [{ tx, tx_result: { code: 0, log: '', gas_wanted: '280000', gas_used: '200000', events }, height: '101', index: 0, hash }], total_count: '1' });
    }
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message: `stand-in has no ${method}` } }));
  });

  // ---- HTTP API stand-in ----
  const server = { orders: 0, confirmCalls: new Map<string, number>(), confirmAnswers: new Map<string, (n: number) => [number, unknown]>() };
  const api = await listen((req, body, res) => {
    const send = (status: number, v: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(v));
    const confirm = /^\/api\/orders\/(order-\d+)\/confirm$/.exec(req.url ?? '');
    if (req.method === 'POST' && req.url === '/api/orders') {
      const o = JSON.parse(body);
      const n = ++server.orders;
      const total = (BigInt(o.reward_per_slot_umec) * BigInt(o.slots)).toString();
      return send(402, {
        order_id: `order-${n}`, secret: `secret-${n}`,
        payment: { chain_id: 'mechain_400-1', contract: address, msg: { create_task: { slots: o.slots, reward_per_slot: o.reward_per_slot_umec, deadline: o.deadline, order_commit: crypto.createHash('sha256').update(`secret-${n}`).digest('hex'), meta_hash: 'b'.repeat(64) } }, funds: [{ denom: 'umec', amount: total }], total_umec: total },
        confirm: { method: 'POST', path: `/api/orders/order-${n}/confirm` },
      });
    }
    if (req.method === 'POST' && confirm) {
      const id = confirm[1];
      if (JSON.parse(body).secret !== id.replace('order', 'secret')) return send(403, { error: 'wrong secret' });
      const n = (server.confirmCalls.get(id) ?? 0) + 1;
      server.confirmCalls.set(id, n);
      const [status, answer] = (server.confirmAnswers.get(id) ?? (() => [402, { error: 'payment not found on chain yet' }]))(n);
      return send(status, answer);
    }
    send(404, { error: 'not found' });
  });

  const mcp = new Client({ name: 'test', version: '0' });
  try {
    await mcp.connect(new StdioClientTransport({
      command: process.execPath, args: ['src/index.ts'], cwd: path.join(import.meta.dirname, '..'),
      env: {
        ...(process.env as Record<string, string>), BEACON_API: api.url, BEACON_RPC: rpc.url, BEACON_CONTRACT: address, BEACON_CHAIN_ID: 'mechain_400-1',
        AGENT_KEY_FILE: keyFile, AGENT_BUDGET_MEC: '0.1', AGENT_STATE_DIR: state,
      },
    }));
    const tool = async (name: string, args: Record<string, unknown> = {}) => {
      const r: any = await mcp.callTool({ name, arguments: args }, undefined, { timeout: 110_000 });
      return { error: r.isError === true, text: r.content.map((c: any) => c.text).join('\n') as string };
    };
    const create = (slots: number) => tool('create_task', { title: 't', questions: [{ id: 'a', type: 'text', text: 'x' }], slots, reward_per_answer_mec: '0.01', days_open: 90 });
    const budget = async () => JSON.parse((await tool('budget_status')).text);
    const kinds = (order: string) => (readState('ledger.json') as { order_id: string; kind: string }[]).filter((e) => e.order_id === order).map((e) => e.kind);

    // 1. Refused by the simulation: nothing is signed, so nothing stays reserved or saved.
    node.simulate = 'fail';
    const sim = await create(3);
    assert.ok(sim.error && /Query failed with \(6\)/.test(sim.text), sim.text);
    assert.deepEqual(kinds('order-1'), ['reserve', 'released']);
    assert.deepEqual(readState('pending.json'), {});
    node.simulate = 'ok';

    // 2. Signed, but the node refuses it at CheckTx: released as well.
    node.checkTx = 'refuse';
    const refused = await create(3);
    assert.ok(refused.error && /Broadcasting transaction failed with code 13/.test(refused.text), refused.text);
    assert.deepEqual(kinds('order-2'), ['reserve', 'released']);
    assert.deepEqual(readState('pending.json'), {});
    assert.equal((await budget()).remaining, '0.1 MEC');
    node.checkTx = 'ok';

    // 3. Accepted by the node, then the connection fails while waiting for the block. The
    // transaction may still be included, so the amount stays reserved and the secret is kept.
    node.search = 'down';
    const lost = await create(3);
    assert.ok(lost.error && /signed but its result was not received/.test(lost.text) && /budget_status/.test(lost.text), lost.text);
    assert.equal(node.broadcasts, 1);
    assert.deepEqual(kinds('order-3'), ['reserve']);
    assert.equal(readState('pending.json')['order-3'].secret, 'secret-3');
    let b = await budget();
    assert.deepEqual([b.remaining, b.orders_awaiting_confirmation, b.tasks_confirmed_now], ['0.069 MEC', 1, undefined]);
    // It did land. The next budget_status confirms the order with the saved secret.
    server.confirmAnswers.set('order-3', () => [200, { task_id: 11, token: 'token-11', task_url: 'http://local/#/task/11' }]);
    b = await budget();
    assert.deepEqual([b.remaining, b.orders_awaiting_confirmation, b.tasks_confirmed_now], ['0.069 MEC', undefined, [11]]);
    assert.deepEqual(readState('tokens.json'), { 11: 'token-11' });
    assert.deepEqual(readState('pending.json'), {});
    node.search = 'found';

    // 4. Paid; the server's first answer to the confirmation is an error. The agent asks again
    // instead of giving up on a task it has paid for.
    server.confirmAnswers.set('order-4', (n) => (n === 1 ? [502, { error: 'upstream or internal error' }] : [200, { task_id: 12, token: 'token-12', task_url: 'http://local/#/task/12' }]));
    const paid = await create(3);
    assert.ok(!paid.error, paid.text);
    const out = JSON.parse(paid.text);
    assert.deepEqual([out.task_id, out.paid, out.budget_remaining], [12, '0.03 MEC', '0.03872 MEC']);
    assert.ok(sent.has(out.tx));
    assert.deepEqual(kinds('order-4'), ['reserve', 'paid']);
    assert.equal(server.confirmCalls.get('order-4'), 2);
    assert.deepEqual(readState('tokens.json'), { 11: 'token-11', 12: 'token-12' });
    assert.deepEqual(readState('pending.json'), {});

    // 5. The reservation kept in step 3 counts against the cap like a payment.
    const over = await create(5);
    assert.ok(over.error && /over budget: needs 0.05 MEC plus up to 0.001 MEC in fees, remaining 0.03872 MEC of 0.1 MEC/.test(over.text), over.text);
    assert.equal(node.broadcasts, 2);
  } finally {
    await mcp.close();
    await rpc.close();
    await api.close();
  }
});
