// Runs the real MCP server (src/index.ts) over stdio against a local stand-in for the HTTP API.
// Protects the recovery of a paid order: the secret saved before paying is used to confirm the
// order on a later call, the results token is stored without dropping older tokens, and a 402
// response that could not be confirmed later is refused before anything is paid. Also what the
// agent is told: that "overall" leaves out suppressed answers, and why the backend refused a task
// (HTTP 400). Passing does NOT test signing or the chain (no wallet is configured, no RPC is
// reachable from here), nor the real backend: the stand-in only mimics its answers.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

test('a paid order is confirmed on a later call; results and refusals are explained to the agent', async () => {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-state-'));
  const readState = (name: string) => JSON.parse(fs.readFileSync(path.join(state, name), 'utf8'));
  // What create_task leaves behind when the payment went out but the confirmation did not succeed.
  fs.writeFileSync(path.join(state, 'pending.json'), JSON.stringify({
    'order-abc12345': { secret: 's3cret', confirm_path: '/api/orders/order-abc12345/confirm', umec: '3000000', at: '2026-11-30T00:00:00.000Z', tx: 'AB'.repeat(32) },
  }));
  fs.writeFileSync(path.join(state, 'tokens.json'), JSON.stringify({ 3: 'token-3' }));

  const seen: string[] = [];
  const orders: any[] = [];
  let confirms = 0;
  const api = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d)).on('end', () => {
      const send = (status: number, v: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(v));
      seen.push(`${req.method} ${req.url}`);
      if (req.method === 'POST' && req.url === '/api/orders/order-abc12345/confirm') {
        if (JSON.parse(body).secret !== 's3cret') return send(403, { error: 'wrong secret' });
        confirms += 1;
        // The first attempt hits a server whose node is unreachable.
        if (confirms === 1) return send(502, { error: 'upstream or internal error' });
        return send(200, { task_id: 7, token: 'token-7', task_url: 'http://local/#/task/7' });
      }
      if (req.method === 'GET' && req.url === '/api/tasks/7/results?exclude_low=1') {
        if (req.headers['x-task-token'] !== 'token-7') return send(403, { error: 'invalid task token' });
        // 9 answers, 3 of them from countries below the floor: counted in the total, in no breakdown.
        const shown = { n: 6, choices: { use: [6, 0] }, texts: { why: ['because'] } };
        return send(200, {
          title: 'Recovered task', total: 9, lowQuality: 0, excludedLowQuality: true, minGroup: 5, suppressed: 3,
          questions: [{ id: 'use', type: 'choice', text: 'Use it?', options: ['Yes', 'No'] }, { id: 'why', type: 'text', text: 'Why?' }],
          overall: { group: 'all', ...shown }, groups: [{ group: 'twn', ...shown }],
        });
      }
      if (req.method === 'POST' && req.url === '/api/orders') {
        const order = JSON.parse(body);
        orders.push(order);
        // Like the backend: a condition it cannot read is refused, not dropped.
        const unreadable = (order.task.conditions.regions ?? []).find((r: string) => !/^[a-z_]{2,20}$/.test(r.trim().toLowerCase()));
        if (unreadable) return send(400, { error: `conditions.regions: "${unreadable}" is not a region code (letters only, e.g. twn)` });
        // A 402 without the confirm path: paying it would leave an order that can never be confirmed.
        return send(402, { order_id: 'order-new', secret: 'x', payment: {} });
      }
      send(404, { error: 'not found' });
    });
  });
  await new Promise<void>((ok) => api.listen(0, '127.0.0.1', ok));
  const port = (api.address() as { port: number }).port;

  const mcp = new Client({ name: 'test', version: '0' });
  try {
    await mcp.connect(new StdioClientTransport({
      command: process.execPath, args: ['src/index.ts'], cwd: path.join(import.meta.dirname, '..'),
      env: {
        ...(process.env as Record<string, string>), BEACON_API: `http://127.0.0.1:${port}`, BEACON_CONTRACT: 'me1pinned', BEACON_CHAIN_ID: 'mechain_400-1',
        BEACON_RPC: 'http://127.0.0.1:1', AGENT_KEY_FILE: '', AGENT_BUDGET_MEC: '1', AGENT_STATE_DIR: state,
      },
    }));
    const tool = async (name: string, args: Record<string, unknown>) => {
      const r: any = await mcp.callTool({ name, arguments: args });
      return { error: r.isError === true, text: r.content.map((c: any) => c.text).join('\n') as string };
    };

    // The server still cannot confirm: no token yet, and the order must stay saved.
    const early = await tool('get_results', { task_id: 7 });
    assert.ok(early.error && /no access token/.test(early.text), early.text);
    assert.deepEqual(Object.keys(readState('pending.json')), ['order-abc12345']);

    // Now it can: the order is confirmed with the saved secret and the results come back.
    const later = await tool('get_results', { task_id: 7 });
    assert.ok(!later.error && /Recovered task/.test(later.text), later.text);
    assert.deepEqual(readState('tokens.json'), { 3: 'token-3', 7: 'token-7' });
    assert.deepEqual(readState('pending.json'), {});
    assert.equal(confirms, 2);
    // The overall breakdown leaves out the suppressed answers; the agent is told so.
    const structured = JSON.parse(later.text.slice(0, later.text.indexOf('\nFree-text answers')));
    assert.deepEqual([structured.total_answers, structured.overall.answers, structured.by_country[0].answers], [9, 6, 6]);
    assert.match(structured.note, /3 suppressed/);
    assert.match(structured.note, /"overall" covers the answers of the groups shown, not the suppressed ones/);

    const ask = { title: 't', questions: [{ id: 'a', type: 'text', text: 'x' }], slots: 1, reward_per_answer_mec: '0.01', days_open: 1 };
    // A region the backend cannot read comes back as its own message, before anything is paid.
    const badRegion = await tool('create_task', { ...ask, regions: ['twn', 'Taiwan (ROC)'] });
    assert.ok(badRegion.error && /refused this task, nothing was paid: conditions\.regions: "Taiwan \(ROC\)" is not a region code/.test(badRegion.text), badRegion.text);
    assert.deepEqual(orders.at(-1).task.conditions, { regions: ['twn', 'Taiwan (ROC)'] }, 'conditions go out as an object with a list');

    const refused = await tool('create_task', { ...ask, reward_per_answer_mec: '00.010' });
    assert.ok(refused.error && /refusing to pay/.test(refused.text), refused.text);
    assert.deepEqual(orders.at(-1).task.conditions, {}, 'no regions: an empty object, not a missing or null field');
    assert.equal(orders.at(-1).reward_per_slot_umec, '1000000', 'the reward is sent in canonical form');
    assert.deepEqual(readState('pending.json'), {}, 'nothing is saved for an order that was not paid');
    assert.deepEqual(readState('ledger.json'), [], 'nothing is reserved either');
    assert.ok(seen.includes('POST /api/orders'));
  } finally {
    await mcp.close();
    await new Promise((ok) => api.close(ok));
  }
});
