// Database snapshot tests (src/backup.ts).
// Protects: a snapshot of a live WAL database holds every row committed before it; rotation keeps
// only the newest N snapshots of the same prefix and never the one just written (even if the clock
// went back); leftovers of an interrupted snapshot are cleared, also when the rename fails;
// unrelated files are never touched; deleted rows are zeroed (secure_delete) so snapshots do not
// carry them; the backup settings reject values that would make the timer fire constantly.
// Fails if: a snapshot misses rows, rotation deletes the newest file or another network's file, a
// .partial file is left behind or kept as a snapshot, or secure_delete is off.
// Not covered: writes made while a snapshot is in progress (SQLite's backup API handles those).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { snapshot, snapshotPattern } from '../src/backup.ts';
import { loadConfig } from '../src/config.ts';
import { Store } from '../src/db.ts';

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'vv-backup-'));
}

function addOrders(store: Store, from: number, n: number) {
  const ins = store.db.prepare(`INSERT INTO orders (order_id, commit_hash, def, meta_hash, slots, reward, deadline, source, created_at)
    VALUES (?, ?, '{}', 'm', 1, '1', 0, 'test', 0)`);
  for (let i = from; i < from + n; i++) ins.run(`o${i}`, `c${i}`);
}

const count = (file: string) => {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return (db.prepare('SELECT COUNT(*) AS n FROM orders').get() as { n: number }).n;
  } finally {
    db.close();
  }
};

test('a snapshot of a live WAL database has every committed row', async () => {
  const dir = tmp();
  const store = new Store(path.join(dir, 'testnet.sqlite'));
  addOrders(store, 0, 500);
  const r1 = await snapshot(store.db, path.join(dir, 'backups'), 'testnet', 7, new Date('2026-12-06T04:00:00Z'));
  assert.equal(path.basename(r1.file), 'testnet-20261206-040000Z.sqlite');
  assert.equal(count(r1.file), 500);
  // The live database keeps changing; the next snapshot sees the new rows, the old one does not.
  addOrders(store, 500, 3);
  const r2 = await snapshot(store.db, path.join(dir, 'backups'), 'testnet', 7, new Date('2026-12-07T04:00:00Z'));
  assert.equal(count(r2.file), 503);
  assert.equal(count(r1.file), 500);
  // The snapshot is a complete database on its own: no -wal file is needed to read it.
  assert.ok(!fs.existsSync(`${r2.file}-wal`) || fs.statSync(`${r2.file}-wal`).size === 0);
  store.db.close();
});

test('rotation keeps the newest N snapshots of the same prefix and nothing else is touched', async () => {
  const dir = tmp();
  const backups = path.join(dir, 'backups');
  fs.mkdirSync(backups);
  const keepMe = ['mainnet-20260101-000000Z.sqlite', 'notes.txt', 'testnet-old.sqlite'];
  for (const n of keepMe) fs.writeFileSync(path.join(backups, n), 'x');
  const store = new Store(path.join(dir, 'testnet.sqlite'));
  addOrders(store, 0, 1);
  const removed: string[] = [];
  for (const day of [1, 2, 3, 4]) {
    const r = await snapshot(store.db, backups, 'testnet', 2, new Date(`2026-12-0${day}T00:00:00Z`));
    removed.push(...r.removed.map((f) => path.basename(f)));
  }
  const left = fs.readdirSync(backups).sort();
  assert.deepEqual(left, [...keepMe, 'testnet-20261203-000000Z.sqlite', 'testnet-20261204-000000Z.sqlite'].sort());
  assert.deepEqual(removed, ['testnet-20261201-000000Z.sqlite', 'testnet-20261202-000000Z.sqlite']);
  store.db.close();
});

test('leftovers of an interrupted snapshot are cleared and never count as snapshots', async () => {
  const dir = tmp();
  const backups = path.join(dir, 'backups');
  fs.mkdirSync(backups);
  fs.writeFileSync(path.join(backups, 'testnet-20261201-000000Z.sqlite.partial'), 'half');
  fs.writeFileSync(path.join(backups, 'mainnet-20261201-000000Z.sqlite.partial'), 'other network');
  const store = new Store(path.join(dir, 'testnet.sqlite'));
  const r = await snapshot(store.db, backups, 'testnet', 1, new Date('2026-12-02T00:00:00Z'));
  assert.deepEqual(fs.readdirSync(backups).sort(), ['mainnet-20261201-000000Z.sqlite.partial', path.basename(r.file)].sort());
  store.db.close();
});

test('a failed snapshot leaves no file behind', async () => {
  const dir = tmp();
  const store = new Store(path.join(dir, 'testnet.sqlite'));
  store.db.close();
  await assert.rejects(snapshot(store.db, path.join(dir, 'backups'), 'testnet', 3));
  assert.deepEqual(fs.readdirSync(path.join(dir, 'backups')), []);
});

test('a snapshot whose rename fails removes its .partial file', async () => {
  const dir = tmp();
  const backups = path.join(dir, 'backups');
  // A directory with the snapshot's name makes the rename fail after the copy was written.
  fs.mkdirSync(path.join(backups, 'testnet-20261206-000000Z.sqlite'), { recursive: true });
  const store = new Store(path.join(dir, 'testnet.sqlite'));
  addOrders(store, 0, 1);
  await assert.rejects(snapshot(store.db, backups, 'testnet', 3, new Date('2026-12-06T00:00:00Z')));
  assert.deepEqual(fs.readdirSync(backups), ['testnet-20261206-000000Z.sqlite']);
  store.db.close();
});

test('the snapshot just written survives rotation when the clock went back', async () => {
  const dir = tmp();
  const backups = path.join(dir, 'backups');
  const store = new Store(path.join(dir, 'testnet.sqlite'));
  for (const day of [5, 6]) await snapshot(store.db, backups, 'testnet', 2, new Date(`2026-12-0${day}T00:00:00Z`));
  const r = await snapshot(store.db, backups, 'testnet', 2, new Date('2020-01-01T00:00:00Z'));
  assert.ok(fs.existsSync(r.file));
  assert.deepEqual(fs.readdirSync(backups).sort(), ['testnet-20200101-000000Z.sqlite', 'testnet-20261206-000000Z.sqlite']);
  assert.deepEqual(r.removed, ['testnet-20261205-000000Z.sqlite']);
  store.db.close();
});

test('deleted rows are zeroed, so neither the database nor a snapshot keeps their bytes', async () => {
  const dir = tmp();
  const store = new Store(path.join(dir, 'testnet.sqlite'));
  assert.equal((store.db.prepare('PRAGMA secure_delete').get() as { secure_delete: number }).secure_delete, 1);
  const marker = 'ERASE-ME-' + 'x'.repeat(2000);
  store.db.prepare(`INSERT INTO orders (order_id, commit_hash, def, meta_hash, slots, reward, deadline, source, created_at)
    VALUES ('gone', 'cg', ?, 'm', 1, '1', 0, 'test', 0)`).run(marker);
  store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  store.db.prepare("DELETE FROM orders WHERE order_id = 'gone'").run();
  store.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const r = await snapshot(store.db, path.join(dir, 'backups'), 'testnet', 1);
  assert.ok(!fs.readFileSync(r.file).includes('ERASE-ME-'), 'snapshot still holds the deleted text');
  assert.ok(!fs.readFileSync(path.join(dir, 'testnet.sqlite')).includes('ERASE-ME-'), 'database still holds the deleted text');
  store.db.close();
});

test('snapshot names match only their own prefix', () => {
  const p = snapshotPattern('testnet');
  assert.ok(p.test('testnet-20261206-040000Z.sqlite'));
  assert.ok(!p.test('mainnet-20261206-040000Z.sqlite'));
  assert.ok(!p.test('testnet-20261206-040000Z.sqlite.partial'));
  assert.ok(!p.test('testnet.sqlite'));
  assert.ok(!snapshotPattern('a.b').test('aXb-20261206-040000Z.sqlite'));
});

test('backup settings: defaults, off switch, and limits', () => {
  assert.deepEqual(loadConfig({}).backup, { hours: 24, keep: 7 });
  assert.equal(loadConfig({ BEACON_BACKUP_HOURS: '0' }).backup.hours, 0);
  // Above ~596 hours setInterval would fire immediately and keep firing.
  assert.throws(() => loadConfig({ BEACON_BACKUP_HOURS: String(24 * 25) }), /BEACON_BACKUP_HOURS/);
  assert.throws(() => loadConfig({ BEACON_BACKUP_KEEP: '0' }), /BEACON_BACKUP_KEEP/);
  assert.throws(() => loadConfig({ BEACON_BACKUP_HOURS: '1.5' }), /BEACON_BACKUP_HOURS/);
});
