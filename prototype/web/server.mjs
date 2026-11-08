// PROTOTYPE - throwaway risk spike. Run: node prototype/web/server.mjs  -> http://localhost:8787
// No dependencies. Proxies ME REST (HTTP-only nodes), looks up DIDs, signs attestations.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = 8787;
const REST = { mainnet: 'http://118.175.0.247:11317', testnet: 'http://118.175.0.249:1317' };
const WASM = process.env.SPIKE_WASM || path.join(DIR, 'spike.wasm');
const KEYFILE = path.join(DIR, '.spike-key-PROTOTYPE-wipe-me.json');

// ---- backend attestation key (secp256k1), persisted so the instantiated contract keeps matching ----
let keyJwk;
if (fs.existsSync(KEYFILE)) keyJwk = JSON.parse(fs.readFileSync(KEYFILE, 'utf8'));
else {
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'secp256k1' });
  keyJwk = privateKey.export({ format: 'jwk' });
  fs.writeFileSync(KEYFILE, JSON.stringify(keyJwk));
}
const privKey = crypto.createPrivateKey({ key: keyJwk, format: 'jwk' });
const b64u = (s) => Buffer.from(s, 'base64url');
const x = b64u(keyJwk.x), y = b64u(keyJwk.y);
const compressedPub = Buffer.concat([Buffer.from([y[y.length - 1] % 2 === 0 ? 2 : 3]), x]);
const N = BigInt('0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141');
function signPayload(payload) {
  const sig = crypto.sign('sha256', Buffer.from(payload, 'utf8'), { key: privKey, dsaEncoding: 'ieee-p1363' });
  let s = BigInt('0x' + sig.subarray(32).toString('hex'));
  if (s > N / 2n) s = N - s; // low-S
  return Buffer.concat([sig.subarray(0, 32), Buffer.from(s.toString(16).padStart(64, '0'), 'hex')]).toString('base64');
}

async function getJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const text = await r.text();
  try { return { status: r.status, body: JSON.parse(text) }; } catch { return { status: r.status, body: text }; }
}

async function didLookup(address) {
  const out = {};
  for (const net of ['mainnet', 'testnet']) {
    const did = await getJson(`${REST[net]}/metaearth/did/did?address=${encodeURIComponent(address)}`).catch((e) => ({ error: String(e) }));
    const bal = await getJson(`${REST[net]}/cosmos/bank/v1beta1/balances/${encodeURIComponent(address)}`).catch((e) => ({ error: String(e) }));
    const didStr = did?.body?.info?.did || did?.body?.didInfo?.did || did?.body?.did_info?.did;
    let region = null;
    if (didStr) {
      const kyc = await getJson(`${REST[net]}/metaearth/kyc/KYC?did=${didStr}`).catch(() => null);
      const data = kyc?.body?.kyc?.data;
      region = data ? Buffer.from(data, 'base64').toString('utf8') : null;
    }
    out[net] = { did, region, balances: bal?.body?.balances ?? bal };
  }
  return out;
}

async function txLookup(hash) {
  const r = await getJson(`${REST.testnet}/cosmos/tx/v1beta1/txs/${hash}`);
  const events = r.body?.tx_response?.events || [];
  const contractAddrs = events.flatMap((e) => (e.attributes || []).filter((a) => a.key === '_contract_address').map((a) => a.value));
  const codeIds = events.flatMap((e) => (e.attributes || []).filter((a) => a.key === 'code_id').map((a) => a.value));
  return { code: r.body?.tx_response?.code, raw_log: r.body?.tx_response?.raw_log, contractAddrs: [...new Set(contractAddrs)], codeIds: [...new Set(codeIds)], events, httpStatus: r.status };
}

function send(res, status, obj, type = 'application/json') {
  res.writeHead(status, { 'content-type': type });
  res.end(type === 'application/json' ? JSON.stringify(obj, null, 2) : obj);
}

http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (u.pathname === '/') return send(res, 200, fs.readFileSync(path.join(DIR, 'index.html')), 'text/html; charset=utf-8');
    if (u.pathname === '/api/wasm') return send(res, 200, { b64: fs.readFileSync(WASM).toString('base64'), bytes: fs.statSync(WASM).size });
    if (u.pathname === '/api/pubkey') return send(res, 200, { pubkey: compressedPub.toString('base64') });
    if (u.pathname === '/api/did') return send(res, 200, await didLookup(u.searchParams.get('address')));
    if (u.pathname === '/api/tx') return send(res, 200, await txLookup(u.searchParams.get('hash')));
    if (u.pathname === '/api/state') {
      const q = Buffer.from(JSON.stringify({ state: {} })).toString('base64');
      return send(res, 200, await getJson(`${REST.testnet}/cosmwasm/wasm/v1/contract/${u.searchParams.get('contract')}/smart/${q}`));
    }
    if (u.pathname === '/api/sign') {
      const payload = u.searchParams.get('payload') || '';
      return send(res, 200, { payload, signature: signPayload(payload) });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    send(res, 500, { error: String(e?.stack || e) });
  }
}).listen(PORT, () => console.log(`PROTOTYPE spike on http://localhost:${PORT}  (wasm: ${WASM})`));
