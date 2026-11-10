# Risk spike verdict (2026-11-11, UTC+8) - ME testnet mechain_400-1, node 99b3e42

All three links work end to end.

| Question | Answer | Evidence |
|---|---|---|
| cosmwasm-std 1.5 deploys on wasmd 0.43 / wasmvm 1.4.1? | Yes | code_id 14, store tx 8F4E7553...C8EB |
| Instantiate | Yes | contract me10jc4vr9vfq0ykkmfvfgz430w8z6hwdlqhmjdy9jypts8wfrrwnnqc4zfuv, tx E53D8DDE...5B2E |
| `funds` unit | Raw umec, no conversion, both via CosmJS and ME Pass `ContractExecution` (`[{"denom":"umec","amount":"1"}]` arrives as `1umec`; the extension displays it as 0.00000001 MEC) | ping tx BE082D58...A16D (agent), F014BF95...686C (ME Pass) |
| Backend secp256k1 attestation verified on chain | Yes; tampered payload rejected with `bad signature` | attest tx 1CBC13D3...B28E (agent), B42B8E55...6ED4 (ME Pass) |
| ME Pass extension executes contracts from a localhost dApp | Yes, after switching the extension to Testnet; approval needs the "I have verified..." checkbox | see above |
| Cost | Store + instantiate + 3 executes ~0.01 MEC; extension execute fee ~0.0001 MEC | |

Not yet verified: contract deploy through the extension (`ContractDeploy`), same address across chains for the phone wallet, mobile Mini App `sendAuthSign`.
Agent wallet (testnet only): me1smcqxnxyrqafpa33ha3vnc3h2d0hczhcq6xcyz, key in gitignored `agent/.agent-key-PROTOTYPE-wipe-me.json`.
