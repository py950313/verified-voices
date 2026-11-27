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
  /** REST used for DID/KYC lookups. Defaults to the task network. */
  identityRest: string;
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
  /** Explicitly labelled development identities. Refused on mainnet (see assertSafe). */
  devIdentities: Record<string, DevIdentity>;
  /** AI summary of free-text answers; null when off. */
  aiSummary: { model: string } | null;
  /** Block explorer base URL (`<base>/transactions/<hash>`, `<base>/accountDetails/<address>`), or empty. */
  explorer: string;
  /** API requests allowed per client address per minute: all requests, and POSTs (which write or call the node). */
  rateLimit: { perMinute: number; writesPerMinute: number };
  /** Behind a reverse proxy or tunnel: take the client address from the last X-Forwarded-For entry. */
  trustProxy: boolean;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const network = (env.BEACON_NETWORK ?? 'testnet') as NetworkName;
  if (!(network in NETWORKS)) throw new Error(`BEACON_NETWORK must be testnet or mainnet, got ${network}`);
  const n = NETWORKS[network];
  const identityNet = (env.BEACON_IDENTITY_NETWORK ?? network) as NetworkName;
  if (!(identityNet in NETWORKS)) throw new Error('BEACON_IDENTITY_NETWORK must be testnet or mainnet');
  const port = Number(env.PORT ?? 8788);
  return {
    network,
    chainId: n.chainId,
    rest: env.BEACON_REST ?? n.rest,
    rpc: env.BEACON_RPC ?? n.rpc,
    identityRest: env.BEACON_IDENTITY_REST ?? NETWORKS[identityNet].rest,
    contract: env.BEACON_CONTRACT ?? '',
    port,
    publicUrl: (env.BEACON_PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/$/, ''),
    dataDir: env.BEACON_DATA_DIR ?? path.join(here, '..', 'data'),
    webDir: env.BEACON_WEB_DIR ?? path.join(here, '..', '..', 'web'),
    requiredKycLevel: env.BEACON_REQUIRED_KYC ?? 'KYC_LEVEL_TWO',
    credit: { start: 100, lowQualityPenalty: 20, threshold: 60 },
    minGroup: Number(env.BEACON_MIN_GROUP ?? 5),
    retentionDays: Number(env.BEACON_RETENTION_DAYS ?? 90),
    devIdentities: env.BEACON_DEV_IDENTITIES ? JSON.parse(env.BEACON_DEV_IDENTITIES) : {},
    aiSummary: env.BEACON_AI_SUMMARY === 'claude' ? { model: env.BEACON_AI_MODEL ?? 'claude-opus-5-5' } : null,
    explorer: (env.BEACON_EXPLORER ?? (network === 'mainnet' ? 'https://explorer.mec.me' : '')).replace(/\/$/, ''),
    rateLimit: { perMinute: Number(env.BEACON_RATE_LIMIT ?? 300), writesPerMinute: Number(env.BEACON_WRITE_RATE_LIMIT ?? 60) },
    trustProxy: env.BEACON_TRUST_PROXY === '1',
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
