# Verified Voices MCP server

Lets an AI agent ask ME ID verified humans and pay them in MEC from its own wallet.

Tools: `create_task`, `get_task_status`, `get_results`, `close_task`, `budget_status`.

Guards, in order:
1. The agent wallet holds only the budget, so its balance is the hard limit.
2. `AGENT_BUDGET_MEC` with a ledger written before each payment; concurrent calls queue up.
   Transaction fees count against it (0.001 MEC is held back while a payment is out), and the
   escrow `close_task` refunds goes back into it when the contract records this wallet as the
   task's creator (the contract refunds the creator, whoever closes).
3. Every 402 response is recomputed from the agent's own request: chain, the pinned
   `BEACON_CONTRACT`, slots, reward, deadline and funds must all match, the `order_commit` must be
   the hash of the returned secret and the confirm path must be that order's, or nothing is paid.
   (`meta_hash` is only format-checked.)
4. Respondent free text is returned inside `<untrusted_respondent_text>` so the model treats it as data.
5. An order that was paid but not yet confirmed by the backend is kept in `pending.json` (next to
   the ledger and task tokens in `AGENT_STATE_DIR`, default `~/.verified-voices-agent`);
   `budget_status` retries its confirmation. `create_task` waits at most 45 seconds for it, so an
   MCP client timeout does not look like a failure. After a "paid but not confirmed" or "unknown
   outcome" error, do not call `create_task` again; the amount stays reserved until the order is
   confirmed (there is no automatic release, and one state dir should serve one MCP process).

Other settings: `BEACON_API`, `BEACON_RPC`, `BEACON_CHAIN_ID`, `AGENT_ALLOW_MAINNET=1` (needed
for mainnet). Runs on Node 24 or later (TypeScript run directly).

Claude Code / Claude Desktop config:

```json
{
  "mcpServers": {
    "verified-voices": {
      "command": "node",
      "args": ["<repo>/mcp/src/index.ts"],
      "env": {
        "BEACON_API": "http://localhost:8788",
        "BEACON_CONTRACT": "me1y532kwl07tpqf2q8gjcfzyj3qnfp8qyax7cg4gsqpsp9pwad24tqfatnpk",
        "AGENT_KEY_FILE": "<path to a testnet key file>",
        "AGENT_BUDGET_MEC": "0.5"
      }
    }
  }
}
```

Mainnet payments are refused unless `AGENT_ALLOW_MAINNET=1`.
