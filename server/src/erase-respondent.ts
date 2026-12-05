// Deletes one respondent's answers on request (the consent notice promises access, correction and
// deletion). Run on the host of the backend, with the same environment as the server:
//
//   node src/erase-respondent.ts --address me1...          # dry run: shows what would be deleted
//   node src/erase-respondent.ts --address me1... --yes    # deletes
//   node src/erase-respondent.ts --did <ME ID> --yes [--with-score]
//
// The chain's public record that the address claimed a task cannot be deleted; this removes the
// answers, the country and the address kept off chain, and the AI summaries made from them.
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig } from './config.ts';
import { Store } from './db.ts';
import { ADDRESS_RE } from './chain.ts';

const { values: a } = parseArgs({
  options: { address: { type: 'string' }, did: { type: 'string' }, yes: { type: 'boolean', default: false }, 'with-score': { type: 'boolean', default: false } },
});
if (!a.address && !a.did) throw new Error('give --address me1... or --did <ME ID>');
if (a.address && !ADDRESS_RE.test(a.address)) throw new Error('--address must be a me1... address');

const cfg = loadConfig();
const file = path.join(cfg.dataDir, `${cfg.network}.sqlite`);
const store = new Store(file);
const r = store.eraseRespondent({ address: a.address, did: a.did }, a['with-score'], !a.yes);
console.log(JSON.stringify({ database: file, deleted: a.yes, answers: r.answers, tasks: r.tasks, quality_score_too: a['with-score'] }, null, 1));
if (!a.yes) console.log('\nDRY RUN: nothing deleted. Re-run with --yes to delete.');
