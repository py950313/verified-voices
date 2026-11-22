// Entry point: node src/main.ts (Node 24+, runs TypeScript directly).
import path from 'node:path';
import { assertSafe, loadConfig } from './config.ts';
import { restChain } from './chain.ts';
import { loadSecrets } from './crypto.ts';
import { Store } from './db.ts';
import { createServer } from './http.ts';
import { service } from './service.ts';

const cfg = loadConfig();
const chain = restChain(cfg);
assertSafe(cfg, await chain.chainId());
const secrets = loadSecrets(cfg.dataDir);
const store = new Store(path.join(cfg.dataDir, `${cfg.network}.sqlite`));
const now = () => Date.now() / 1000;
const purged = store.purge(now(), cfg.retentionDays);
const svc = service({ cfg, chain, store, secrets, now });

if (process.argv.includes('--pubkey')) {
  console.log(secrets.publicKeyB64);
  process.exit(0);
}

createServer(svc, cfg.webDir).listen(cfg.port, () => {
  console.log(`beacon server on ${cfg.publicUrl} (${cfg.network}, contract ${cfg.contract || 'NOT SET'})`);
  if (Object.keys(cfg.devIdentities).length) console.log('DEVELOPMENT IDENTITIES ACTIVE (testnet only)');
  if (purged) console.log(`retention: deleted ${purged} answers older than ${cfg.retentionDays} days after deadline`);
});
