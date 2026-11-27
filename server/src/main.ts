// Entry point: node src/main.ts (Node 24+, runs TypeScript directly).
import path from 'node:path';
import { assertSafe, loadConfig } from './config.ts';
import { restChain } from './chain.ts';
import { loadSecrets } from './crypto.ts';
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
const onChain = cfg.contract ? await chain.query<{ verifier_pubkey: string }>({ config: {} }).catch(() => null) : null;
if (onChain && onChain.verifier_pubkey !== secrets.publicKeyB64) {
  throw new Error(`signing key in ${cfg.dataDir} (${secrets.publicKeyB64}) is not the contract's verifier_pubkey (${onChain.verifier_pubkey}). ` +
    'Use the data dir that holds the matching secrets.json, or have the contract admin rotate verifier_pubkey with update_config.');
}
// When the contract checks ME IDs on chain, the backend must read identities from the same chain,
// or every proof would name a DID the contract cannot find.
const live = (await svc.info()).chainIdentity;
if (live && cfg.identityRest !== cfg.rest) throw new Error('contract has chain_identity on: BEACON_IDENTITY_NETWORK must match BEACON_NETWORK');

createServer(svc, cfg.webDir, { rateLimit: cfg.rateLimit, trustProxy: cfg.trustProxy }).listen(cfg.port, () => {
  console.log(`beacon server on ${cfg.publicUrl} (${cfg.network}, contract ${cfg.contract || 'NOT SET'})`);
  if (Object.keys(cfg.devIdentities).length) console.log('DEVELOPMENT IDENTITIES ACTIVE (testnet only)');
  if (live) console.log('contract checks ME IDs on chain');
  if (cfg.aiSummary) console.log(`AI summaries on (${cfg.aiSummary.model}); answers are de-identified before they are sent`);
  if (purged) console.log(`retention: deleted ${purged} answers older than ${cfg.retentionDays} days after deadline`);
});
