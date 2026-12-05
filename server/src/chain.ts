// Read-only access to ME Hub REST: contract queries and ME ID lookups.
import type { Config, DevIdentity } from './config.ts';

async function getJson(url: string): Promise<{ status: number; body: any }> {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  const text = await r.text();
  try {
    return { status: r.status, body: JSON.parse(text) };
  } catch {
    return { status: r.status, body: text };
  }
}

export type ChainTask = {
  id: number; creator: string; order_commit: string; meta_hash: string; slots: number; claimed: number;
  reward_per_slot: string; escrow: string; deadline: number; created_at: number; status: 'open' | 'closed'; refunded: string;
};
export type ChainClaim = { address: string; answer_hash: string; at: number };

export type ContractTx = { hash: string; height: number; time: string; action: string; task_id?: number };

export type Chain = {
  chainId(): Promise<string>;
  query<T>(msg: object): Promise<T>;
  identity(address: string): Promise<Identity | null>;
  /** Recent transactions that executed the contract, newest first. */
  contractTxs?(limit: number): Promise<ContractTx[]>;
};

export type Identity = { did: string; kycLevel: string; status: string; region: string; dev?: boolean };

export function restChain(cfg: Config): Chain {
  return {
    async chainId() {
      const r = await getJson(`${cfg.rest}/cosmos/base/tendermint/v1beta1/node_info`);
      return r.body?.default_node_info?.network;
    },
    async query<T>(msg: object): Promise<T> {
      if (!cfg.contract) throw new Error('BEACON_CONTRACT is not set');
      const q = Buffer.from(JSON.stringify(msg)).toString('base64');
      const r = await getJson(`${cfg.rest}/cosmwasm/wasm/v1/contract/${cfg.contract}/smart/${encodeURIComponent(q)}`);
      if (r.status !== 200) throw new Error(`contract query failed: ${JSON.stringify(r.body).slice(0, 200)}`);
      return r.body.data as T;
    },
    async contractTxs(limit: number): Promise<ContractTx[]> {
      if (!cfg.contract) return [];
      const ev = encodeURIComponent(`wasm._contract_address='${cfg.contract}'`);
      // Cosmos SDK 0.47 reads `limit` here and ignores `pagination.limit`.
      const r = await getJson(`${cfg.rest}/cosmos/tx/v1beta1/txs?events=${ev}&limit=${limit}&page=1&order_by=2`);
      // A node without a transaction index answers with an error body; that is "unavailable", not "no transactions".
      if (r.status !== 200 || !Array.isArray(r.body?.tx_responses)) throw new Error(`tx search failed (HTTP ${r.status})`);
      return r.body.tx_responses.slice(0, limit).map((t: any) => {
        const attrs = (t.events ?? []).filter((e: any) => e.type === 'wasm').flatMap((e: any) => e.attributes ?? []);
        const get = (k: string) => attrs.find((a: any) => a.key === k)?.value;
        const id = get('task_id');
        return { hash: t.txhash, height: Number(t.height), time: t.timestamp, action: get('action') ?? 'execute', task_id: id ? Number(id) : undefined };
      });
    },
    async identity(address: string): Promise<Identity | null> {
      const dev: DevIdentity | undefined = cfg.devIdentities[address];
      if (dev) return { did: dev.did, kycLevel: dev.kycLevel, status: 'DID_STATUS_ACTIVE', region: dev.region, dev: true };
      const r = await getJson(`${cfg.identityRest}/metaearth/did/did?address=${encodeURIComponent(address)}`);
      const info = r.status === 200 ? r.body?.info : undefined;
      if (!info?.did) {
        // "No ME ID" is the node's own answer: HTTP 500 "DID not found", 400 for an address it cannot
        // decode, or a record without a DID. Any other reply is a failing node or proxy, and must not
        // tell a verified person that they have no ME ID.
        const answered = r.status === 200 ? r.body != null && typeof r.body === 'object' : r.status === 400 || /DID not found/i.test(String(r.body?.message ?? ''));
        if (answered) return null;
        throw new Error(`ME ID lookup failed (HTTP ${r.status})`);
      }
      // The region written into the KYC credential by the official issuer (ID-document country).
      // A lookup that times out or is answered by something other than the node is an error, not
      // "no country on record": the answer would be stored under the wrong country for good.
      let region = '';
      const k = await getJson(`${cfg.identityRest}/metaearth/kyc/KYC?did=${encodeURIComponent(info.did)}`);
      if (k.body == null || typeof k.body !== 'object') throw new Error(`ME ID country lookup failed (HTTP ${k.status})`);
      if (k.body.kyc?.data) region = Buffer.from(k.body.kyc.data, 'base64').toString('utf8');
      if (!/^[a-z_]{2,20}$/.test(region)) region = typeof info.regionId === 'string' && /^[a-z_]{2,20}$/.test(info.regionId) ? info.regionId : '';
      return { did: String(info.did), kycLevel: info.kycLevel, status: info.status, region };
    },
  };
}

export const ADDRESS_RE = /^me1[02-9ac-hj-np-z]{38,58}$/;
