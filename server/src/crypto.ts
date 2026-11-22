// Backend signing key (secp256k1, low-S) and the answer-hash salt. Both live in the data dir,
// which is gitignored. The proof payload format must match contract/src/identity.rs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const N = BigInt('0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141');
export const PROOF_VERSION = 'task-escrow/v1';

export type Secrets = { privateKey: crypto.KeyObject; publicKeyB64: string; salt: Buffer; tokenKey: Buffer };

export function loadSecrets(dataDir: string): Secrets {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'secrets.json');
  let s: { jwk: crypto.JsonWebKey; salt: string; tokenKey: string };
  if (fs.existsSync(file)) s = JSON.parse(fs.readFileSync(file, 'utf8'));
  else {
    const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'secp256k1' });
    s = {
      jwk: privateKey.export({ format: 'jwk' }),
      salt: crypto.randomBytes(32).toString('hex'),
      tokenKey: crypto.randomBytes(32).toString('hex'),
    };
    fs.writeFileSync(file, JSON.stringify(s), { mode: 0o600 });
  }
  const privateKey = crypto.createPrivateKey({ key: s.jwk, format: 'jwk' });
  const x = Buffer.from(s.jwk.x!, 'base64url');
  const y = Buffer.from(s.jwk.y!, 'base64url');
  const compressed = Buffer.concat([Buffer.from([y[y.length - 1] % 2 === 0 ? 2 : 3]), x]);
  return { privateKey, publicKeyB64: compressed.toString('base64'), salt: Buffer.from(s.salt, 'hex'), tokenKey: Buffer.from(s.tokenKey, 'hex') };
}

export const sha256hex = (data: string | Buffer) => crypto.createHash('sha256').update(data).digest('hex');

/** Signs sha256(payload) and returns a 64-byte r||s signature with low S, base64. */
export function signLowS(key: crypto.KeyObject, payload: string): string {
  const sig = crypto.sign('sha256', Buffer.from(payload, 'utf8'), { key, dsaEncoding: 'ieee-p1363' });
  let s = BigInt('0x' + sig.subarray(32).toString('hex'));
  if (s > N / 2n) s = N - s;
  return Buffer.concat([sig.subarray(0, 32), Buffer.from(s.toString(16).padStart(64, '0'), 'hex')]).toString('base64');
}

export type ProofFields = { chainId: string; contract: string; taskId: number; sender: string; did: string; answerHash: string; expires: number };

export function proofPayload(p: ProofFields): string {
  return [PROOF_VERSION, p.chainId, p.contract, p.taskId, p.sender, p.did, p.answerHash, p.expires].join('|');
}

/** Stable JSON: object keys sorted, so the same answers always hash the same. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

export const randomToken = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');

/** Deterministic access token for a task, so confirming twice returns the same token. */
export const taskToken = (tokenKey: Buffer, orderId: string) =>
  crypto.createHmac('sha256', tokenKey).update(`task-token|${orderId}`).digest('base64url');

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
