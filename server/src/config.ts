// Runtime configuration from environment variables. See ../.env.example.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAINNET_CHAIN_ID = 'me-chain';

const NETWORKS = {
  testnet: { chainId: 'mechain_400-1', rest: 'http://118.175.0.249:1317', rpc: 'http://118.175.0.249:26657' },
  mainnet: { chainId: MAINNET_CHAIN_ID, rest: 'http://118.175.0.247:11317', rpc: 'http://118.175.0.247:16657' },
} as const;
type NetworkName = keyof typeof NETWORKS;

const here = path.dirname(fileURLToPath(import.meta.url));

export type DevIdentity = { did: string; region: string; kycLevel: string };

export type Config = {
  network: NetworkName;
  chainId: string;
  rest: string;
  rpc: string;
  /** Network whose ME IDs are read. Defaults to the task network. */
  identityNetwork: NetworkName;
  /** REST used for DID/KYC lookups. Defaults to `rest` when both are the same network. */
  identityRest: string;
  /** Chain id of the network the ME IDs are read from. */
  identityChainId: string;
  /** Interface to listen on; unset means all. */
  host: string | undefined;
  contract: string;
  port: number;
  publicUrl: string;
  dataDir: string;
  webDir: string;
  requiredKycLevel: string;
  credit: { start: number; lowQualityPenalty: number; threshold: number };
  /** k-anonymity floor for any group shown on the results page. */
  minGroup: number;
  retentionDays: number;
  /** Database snapshots into `<dataDir>/backups`: every `hours` hours (0 = off), newest `keep` kept. */
  backup: { hours: number; keep: number };
  /** Explicitly labelled development identities. Refused on mainnet (see assertSafe). */
  devIdentities: Record<string, DevIdentity>;
  /** AI summary of free-text answers; null when off. */
  aiSummary: { model: string } | null;
  /** Block explorer base URL (`<base>/transactions/<hash>`, `<base>/accountDetails/<address>`), or empty. */
  explorer: string;
  /** API requests allowed per client address per minute: all requests, and POSTs (which write or call the node). */
  rateLimit: { perMinute: number; writesPerMinute: number };
  /**
   * Number of trusted proxies in front of the server (0 = none). The client address is then the
   * X-Forwarded-For entry that many places from the end: 1 for one proxy or tunnel, 2 for a CDN in
   * front of the host's proxy.
   */
  trustProxy: number;
};

/** Empty and whitespace-only values count as unset, so `NAME=` in an env file keeps the default. */
const opt = (v: string | undefined) => v?.trim() || undefined;

function int(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max = Number.MAX_SAFE_INTEGER): number {
  const raw = opt(env[name]);
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} must be an integer from ${min} to ${max}, got "${raw}"`);
  return n;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const network = (opt(env.BEACON_NETWORK) ?? 'testnet') as NetworkName;
  if (!(network in NETWORKS)) throw new Error(`BEACON_NETWORK must be testnet or mainnet, got ${network}`);
  const n = NETWORKS[network];
  const identityNet = (opt(env.BEACON_IDENTITY_NETWORK) ?? network) as NetworkName;
  if (!(identityNet in NETWORKS)) throw new Error('BEACON_IDENTITY_NETWORK must be testnet or mainnet');
  // Testnet ME IDs are not checked people; paying mainnet MEC for them would defeat the point. The
  // reverse (testnet tasks, real mainnet ME IDs) is how the ME Pass flow is tried out, so it stays.
  if (network === 'mainnet' && identityNet !== 'mainnet') throw new Error('BEACON_NETWORK=mainnet needs mainnet ME IDs: leave BEACON_IDENTITY_NETWORK unset or set it to mainnet');
  const port = int(env, 'PORT', 8788, 1, 65535);
  // A level name the eligibility check does not know would quietly count as level two.
  const requiredKycLevel = opt(env.BEACON_REQUIRED_KYC) ?? 'KYC_LEVEL_TWO';
  if (!/^KYC_LEVEL_(ONE|TWO|THREE|FOUR|FIVE)$/.test(requiredKycLevel)) {
    throw new Error(`BEACON_REQUIRED_KYC must be KYC_LEVEL_ONE to KYC_LEVEL_FIVE, got "${requiredKycLevel}"`);
  }
  const rest = opt(env.BEACON_REST) ?? n.rest;
  return {
    network,
    chainId: n.chainId,
    rest,
    rpc: opt(env.BEACON_RPC) ?? n.rpc,
    identityNetwork: identityNet,
    // A custom BEACON_REST for the task network also serves its ME ID lookups.
    identityRest: opt(env.BEACON_IDENTITY_REST) ?? (identityNet === network ? rest : NETWORKS[identityNet].rest),
    identityChainId: NETWORKS[identityNet].chainId,
    host: opt(env.BEACON_HOST),
    contract: opt(env.BEACON_CONTRACT) ?? '',
    port,
    publicUrl: (opt(env.BEACON_PUBLIC_URL) ?? `http://localhost:${port}`).replace(/\/$/, ''),
    dataDir: opt(env.BEACON_DATA_DIR) ?? path.join(here, '..', 'data'),
    webDir: opt(env.BEACON_WEB_DIR) ?? path.join(here, '..', '..', 'web'),
    requiredKycLevel,
    credit: { start: 100, lowQualityPenalty: 20, threshold: 60 },
    minGroup: int(env, 'BEACON_MIN_GROUP', 5, 1),
    retentionDays: int(env, 'BEACON_RETENTION_DAYS', 90, 1),
    // setInterval delays above 2^31 ms (~596 h) fire at once, so the interval is capped at 24 days.
    backup: { hours: int(env, 'BEACON_BACKUP_HOURS', 24, 0, 24 * 24), keep: int(env, 'BEACON_BACKUP_KEEP', 7, 1, 1000) },
    devIdentities: opt(env.BEACON_DEV_IDENTITIES) ? JSON.parse(env.BEACON_DEV_IDENTITIES!) : {},
    aiSummary: opt(env.BEACON_AI_SUMMARY) === 'claude' ? { model: opt(env.BEACON_AI_MODEL) ?? 'claude-opus-5-5' } : null,
    explorer: (opt(env.BEACON_EXPLORER) ?? (network === 'mainnet' ? 'https://explorer.mec.me' : '')).replace(/\/$/, ''),
    // A limit that is not a positive integer would switch the limiter off (NaN) or block everyone (0).
    rateLimit: { perMinute: int(env, 'BEACON_RATE_LIMIT', 300, 1), writesPerMinute: int(env, 'BEACON_WRITE_RATE_LIMIT', 60, 1) },
    trustProxy: int(env, 'BEACON_TRUST_PROXY', 0, 0, 5),
  };
}

/** Development identities must never be active against mainnet, whatever the configuration says. */
export function assertSafe(cfg: Config, liveChainId: string): void {
  if (liveChainId !== cfg.chainId) throw new Error(`node reports chain ${liveChainId}, expected ${cfg.chainId}`);
  const dev = Object.keys(cfg.devIdentities).length > 0;
  if (dev && (liveChainId === MAINNET_CHAIN_ID || cfg.network === 'mainnet')) {
    throw new Error('development identities are not allowed on mainnet; unset BEACON_DEV_IDENTITIES');
  }
}
