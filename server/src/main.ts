// Entry point: node src/main.ts (Node 24+, runs TypeScript directly).
import path from 'node:path';
import { assertSafe, loadConfig } from './config.ts';
import { restChain } from './chain.ts';
import { loadSecrets } from './crypto.ts';
import { snapshot } from './backup.ts';
import { Store } from './db.ts';
import { createServer } from './http.ts';
import { service } from './service.ts';
import { claudeSummarizer } from './summary.ts';

const cfg = loadConfig();
const chain = restChain(cfg);
assertSafe(cfg, await chain.chainId());
const secrets = loadSecrets(cfg.dataDir);
const store = new Store(path.join(cfg.dataDir, `${cfg.network}.sqlite`));
const now = () => Date.now() / 1000;
const purged = store.purge(now(), cfg.retentionDays);
const summarizer = cfg.aiSummary ? claudeSummarizer(cfg.aiSummary.model) : undefined;
const svc = service({ cfg, chain, store, secrets, now, summarizer });

if (process.argv.includes('--pubkey')) {
  console.log(secrets.publicKeyB64);
  process.exit(0);
}

// Every proof this backend signs must verify under the contract's key. A fresh data dir (for example
// a new container without its volume) makes a new key, and every claim would then fail on chain.
// The check cannot be skipped when the node is slow: a server that starts without it would sign
// proofs nobody can redeem. So the config read is retried, and startup stops if it keeps failing.
async function readContractConfig() {
  let last: unknown;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      return await chain.query<{ verifier_pubkey: string; chain_identity?: boolean }>({ config: {} });
    } catch (e) {
      last = e;
      if (attempt < 4) await new Promise((r) => setTimeout(r, 3000));
    }
  }
  throw new Error(`cannot read the config of contract ${cfg.contract} from ${cfg.rest} (${String((last as Error)?.message ?? last).slice(0, 200)}); ` +
    'not starting, because the signing key and the ME ID settings cannot be checked');
}
const onChain = cfg.contract ? await readContractConfig() : null;
if (onChain && onChain.verifier_pubkey !== secrets.publicKeyB64) {
  throw new Error(`signing key in ${cfg.dataDir} (${secrets.publicKeyB64}) is not the contract's verifier_pubkey (${onChain.verifier_pubkey}). ` +
    'Use the data dir that holds the matching secrets.json, or have the contract admin rotate verifier_pubkey with update_config.');
}
// When the contract checks ME IDs on chain, the backend must read identities from the same chain,
// or every proof would name a DID the contract cannot find.
const live = onChain?.chain_identity === true;
if (live && cfg.identityNetwork !== cfg.network) throw new Error('contract has chain_identity on: BEACON_IDENTITY_NETWORK must match BEACON_NETWORK');
// The ME ID node is checked too: an override pointing at the other network would let its identities answer.
if (cfg.identityRest !== cfg.rest) {
  const r = await fetch(`${cfg.identityRest}/cosmos/base/tendermint/v1beta1/node_info`, { signal: AbortSignal.timeout(15_000) }).then((x) => x.json()).catch(() => null) as any;
  const got = r?.default_node_info?.network;
  if (got !== cfg.identityChainId) throw new Error(`ME ID node ${cfg.identityRest} reports chain ${got ?? '(no answer)'}, expected ${cfg.identityChainId}`);
}

// BEACON_HOST=127.0.0.1 behind a local proxy (tunnel): then only the proxy can reach the port, so
// nobody can send a forged X-Forwarded-For to it directly.
createServer(svc, cfg.webDir, { rateLimit: cfg.rateLimit, trustProxy: cfg.trustProxy }).listen(cfg.port, cfg.host, () => {
  console.log(`beacon server on ${cfg.publicUrl} (${cfg.network}, contract ${cfg.contract || 'NOT SET'})`);
  if (Object.keys(cfg.devIdentities).length) console.log('DEVELOPMENT IDENTITIES ACTIVE (testnet only)');
  if (live) console.log('contract checks ME IDs on chain');
  if (live && Object.keys(cfg.devIdentities).length) console.log('WARNING: development identities cannot answer while the contract checks ME IDs on chain');
  if (cfg.aiSummary) console.log(`AI summaries on (${cfg.aiSummary.model}); answers are de-identified before they are sent`);
  if (purged) console.log(`retention: deleted ${purged} answers older than ${cfg.retentionDays} days after deadline`);
});

// The retention period runs from each task's deadline, so it is also applied while the server stays
// up, not only at the next restart.
setInterval(() => {
  try {
    const n = store.purge(now(), cfg.retentionDays);
    if (n) console.log(`retention: deleted ${n} answers older than ${cfg.retentionDays} days after deadline`);
  } catch (e) {
    console.error('retention purge failed', e);
  }
}, 6 * 3600 * 1000).unref();

// Consistent database snapshots (see backup.ts). A failed snapshot is logged and retried at the
// next interval; it never stops the server.
if (cfg.backup.hours > 0) {
  const dir = path.join(cfg.dataDir, 'backups');
  let running = false;
  const takeSnapshot = async () => {
    if (running) return;
    running = true;
    try {
      const r = await snapshot(store.db, dir, cfg.network, cfg.backup.keep);
      console.log(`backup: ${r.file} (${r.pages} pages${r.removed.length ? `, removed ${r.removed.length} old` : ''})`);
      for (const err of r.errors) console.error(`backup: could not delete ${err}`);
    } catch (e) {
      console.error('backup failed', e);
    } finally {
      running = false;
    }
  };
  void takeSnapshot();
  setInterval(takeSnapshot, cfg.backup.hours * 3600 * 1000).unref();
}
