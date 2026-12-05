# Verified Voices MCP server

Lets an AI agent ask ME ID verified humans and pay them in MEC from its own wallet.

Tools: `create_task`, `get_task_status`, `get_results`, `close_task`, `budget_status`.

Guards, in order:
1. The agent wallet holds only the budget, so its balance is the hard limit.
2. `AGENT_BUDGET_MEC` with a ledger written before each payment; concurrent calls queue up.
   Transaction fees count against it (0.001 MEC is held back while a payment is out), and the
   escrow `close_task` refunds from the agent's own tasks goes back into it.
3. Every 402 response is recomputed from the agent's own request: chain, the pinned
   `BEACON_CONTRACT`, slots, reward, deadline and funds must all match, or nothing is paid.
4. Respondent free text is returned inside `<untrusted_respondent_text>` so the model treats it as data.
5. An order that was paid but not yet confirmed by the backend is kept in `pending.json` (next to
   the ledger and task tokens in `AGENT_STATE_DIR`); `budget_status` retries its confirmation.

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
