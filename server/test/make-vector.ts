// Writes contract/testdata/node_vector.json: a proof signed by the backend code, for the contract
// test `node_signed_proof_verifies`. Uses a throwaway key; regenerate with node test/make-vector.ts.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { proofPayload, signLowS } from '../src/crypto.ts';
const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'secp256k1' });
const jwk = privateKey.export({ format: 'jwk' });
const x = Buffer.from(jwk.x!, 'base64url'); const y = Buffer.from(jwk.y!, 'base64url');
const pubkey = Buffer.concat([Buffer.from([y[y.length - 1] % 2 === 0 ? 2 : 3]), x]).toString('base64');
// cosmwasm-std 1.5 mock_env(): chain "cosmos-testnet-14002", contract "cosmos2contract".
const f = { chainId: 'cosmos-testnet-14002', contract: 'cosmos2contract', taskId: 7, sender: 'alice', did: '2408054818907', answerHash: 'ab'.repeat(32), expires: 1571797719 + 300 };
fs.writeFileSync(new URL('../../contract/testdata/node_vector.json', import.meta.url), JSON.stringify({ pubkey, signature: signLowS(privateKey, proofPayload(f)), ...f }, null, 1));
