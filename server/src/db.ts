// SQLite storage (node:sqlite). Raw answers live only here, never on chain.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { Answers, TaskDef } from './task.ts';

export type OrderRow = {
  order_id: string; commit_hash: string; def: string; meta_hash: string; slots: number; reward: string;
  deadline: number; source: string; created_at: number; task_id: number | null;
};
export type SubmissionRow = {
  id: number; task_id: number; did: string; address: string; region: string; answers: string;
  answer_hash: string; low_quality: number; created_at: number; claimed_at: number | null;
  /** 1 when the respondent agreed to a privacy notice that included the AI summary line. */
  ai_notice: number;
};

export class Store {
  db: DatabaseSync;

  constructor(file: string) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      -- Deleted rows (erasure requests, retention) are overwritten with zeros instead of lingering in
      -- free pages, where file copies and backups/ snapshots would carry them along.
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS orders (
        order_id TEXT PRIMARY KEY, commit_hash TEXT NOT NULL UNIQUE, def TEXT NOT NULL, meta_hash TEXT NOT NULL,
        slots INTEGER NOT NULL, reward TEXT NOT NULL, deadline INTEGER NOT NULL, source TEXT NOT NULL,
        created_at INTEGER NOT NULL, task_id INTEGER UNIQUE);
      CREATE TABLE IF NOT EXISTS tasks (
        task_id INTEGER PRIMARY KEY, order_id TEXT NOT NULL UNIQUE, def TEXT NOT NULL,
        created_at INTEGER NOT NULL, deadline INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL, did TEXT NOT NULL, address TEXT NOT NULL,
        region TEXT NOT NULL, answers TEXT NOT NULL, answer_hash TEXT NOT NULL UNIQUE, low_quality INTEGER NOT NULL,
        created_at INTEGER NOT NULL, claimed_at INTEGER, ai_notice INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS sub_task_did ON submissions(task_id, did);
      CREATE TABLE IF NOT EXISTS failed_attempts (
        task_id INTEGER NOT NULL, did TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (task_id, did));
      CREATE TABLE IF NOT EXISTS credit (did TEXT PRIMARY KEY, score INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS summaries (
        task_id INTEGER NOT NULL, cache_key TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL,
        PRIMARY KEY (task_id, cache_key));
      CREATE TABLE IF NOT EXISTS credit_events (
        did TEXT NOT NULL, task_id INTEGER NOT NULL, delta INTEGER NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY (did, task_id));
    `);
    // Databases made before the AI notice was recorded: those answers were given without it.
    const cols = this.db.prepare('PRAGMA table_info(submissions)').all() as { name: string }[];
    if (!cols.some((c) => c.name === 'ai_notice')) this.db.exec('ALTER TABLE submissions ADD COLUMN ai_notice INTEGER NOT NULL DEFAULT 0');
  }

  insertOrder(o: Omit<OrderRow, 'task_id'>) {
    this.db.prepare(`INSERT INTO orders (order_id, commit_hash, def, meta_hash, slots, reward, deadline, source, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(o.order_id, o.commit_hash, o.def, o.meta_hash, o.slots, o.reward, o.deadline, o.source, o.created_at);
  }
  getOrder(id: string) {
    return this.db.prepare('SELECT * FROM orders WHERE order_id = ?').get(id) as OrderRow | undefined;
  }

  /** Binds a paid on-chain task to its order. The UNIQUE constraints stop one payment being used twice. */
  activateTask(order: OrderRow, taskId: number, now: number) {
    this.db.exec('BEGIN');
    try {
      this.db.prepare('UPDATE orders SET task_id = ? WHERE order_id = ? AND task_id IS NULL').run(taskId, order.order_id);
      this.db.prepare('INSERT INTO tasks (task_id, order_id, def, created_at, deadline) VALUES (?, ?, ?, ?, ?)')
        .run(taskId, order.order_id, order.def, now, order.deadline);
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  getTask(taskId: number) {
    const r = this.db.prepare('SELECT * FROM tasks WHERE task_id = ?').get(taskId) as
      | { task_id: number; order_id: string; def: string; created_at: number; deadline: number } | undefined;
    return r && { ...r, def: JSON.parse(r.def) as TaskDef };
  }
  /** Public counts for the home page: tasks, claimed answers and countries (not the unlabelled group). */
  stats(): { tasks: number; verified_answers: number; countries: number } {
    const r = this.db.prepare(`SELECT (SELECT COUNT(*) FROM tasks) AS tasks,
      (SELECT COUNT(*) FROM submissions WHERE claimed_at IS NOT NULL) AS verified_answers,
      (SELECT COUNT(DISTINCT region) FROM submissions WHERE claimed_at IS NOT NULL AND region != '' AND region != 'me_earth') AS countries`).get() as
      { tasks: number; verified_answers: number; countries: number };
    return { tasks: Number(r.tasks), verified_answers: Number(r.verified_answers), countries: Number(r.countries) };
  }
  listTaskIds(): number[] {
    return (this.db.prepare('SELECT task_id FROM tasks ORDER BY task_id DESC LIMIT 200').all() as { task_id: number }[]).map((r) => r.task_id);
  }

  credit(did: string, start: number): number {
    const r = this.db.prepare('SELECT score FROM credit WHERE did = ?').get(did) as { score: number } | undefined;
    return r?.score ?? start;
  }
  /** Applies a credit change once per (did, task). Returns false if it was already applied. */
  applyCredit(did: string, taskId: number, delta: number, start: number, now: number): boolean {
    const ins = this.db.prepare('INSERT OR IGNORE INTO credit_events (did, task_id, delta, at) VALUES (?, ?, ?, ?)').run(did, taskId, delta, now);
    if (ins.changes === 0) return false;
    this.db.prepare(`INSERT INTO credit (did, score) VALUES (?, ?) ON CONFLICT(did) DO UPDATE SET score = score + ?`)
      .run(did, start + delta, delta);
    return true;
  }

  failedAttempts(taskId: number, did: string): number {
    const r = this.db.prepare('SELECT n FROM failed_attempts WHERE task_id = ? AND did = ?').get(taskId, did) as { n: number } | undefined;
    return r?.n ?? 0;
  }
  addFailedAttempt(taskId: number, did: string) {
    this.db.prepare(`INSERT INTO failed_attempts (task_id, did, n) VALUES (?, ?, 1)
      ON CONFLICT(task_id, did) DO UPDATE SET n = n + 1`).run(taskId, did);
  }

  insertSubmission(s: { task_id: number; did: string; address: string; region: string; answers: Answers; answer_hash: string; low_quality: boolean; created_at: number; ai_notice: boolean }) {
    this.db.prepare(`INSERT INTO submissions (task_id, did, address, region, answers, answer_hash, low_quality, created_at, ai_notice)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(s.task_id, s.did, s.address, s.region, JSON.stringify(s.answers), s.answer_hash, s.low_quality ? 1 : 0, s.created_at, s.ai_notice ? 1 : 0);
  }
  submissionByHash(hash: string) {
    return this.db.prepare('SELECT * FROM submissions WHERE answer_hash = ?').get(hash) as SubmissionRow | undefined;
  }
  markClaimed(id: number, now: number) {
    this.db.prepare('UPDATE submissions SET claimed_at = ? WHERE id = ? AND claimed_at IS NULL').run(now, id);
  }
  claimedSubmissions(taskId: number) {
    return this.db.prepare('SELECT * FROM submissions WHERE task_id = ? AND claimed_at IS NOT NULL').all(taskId) as SubmissionRow[];
  }

  getSummary(taskId: number, key: string): string | undefined {
    const r = this.db.prepare('SELECT body FROM summaries WHERE task_id = ? AND cache_key = ?').get(taskId, key) as { body: string } | undefined;
    return r?.body;
  }
  putSummary(taskId: number, key: string, body: string, now: number) {
    this.db.prepare('INSERT OR REPLACE INTO summaries (task_id, cache_key, body, created_at) VALUES (?, ?, ?, ?)').run(taskId, key, body, now);
  }

  /**
   * A respondent's deletion request: every answer given with this ME ID (or from this address) is
   * deleted, with the AI summaries of those tasks, which were made from them. The chain keeps its
   * public record that the address claimed the task, and that record (not this table) is what stops
   * a second answer to the same task. With `withScore` the quality score and failed attempts kept
   * against the ME ID go too; without it they stay, as they are what keeps a respondent whose
   * answers were rejected from starting over. `dryRun` reports the same counts and deletes nothing.
   */
  eraseRespondent(who: { did?: string; address?: string }, withScore = false, dryRun = false): { answers: number; tasks: number[]; dids: string[] } {
    if (!who.did && !who.address) throw new Error('need a DID or an address');
    const where = 'did = ? OR address = ?';
    const args = [who.did ?? '', who.address ?? ''];
    this.db.exec('BEGIN');
    try {
      const rows = this.db.prepare(`SELECT DISTINCT task_id, did FROM submissions WHERE ${where}`).all(...args) as { task_id: number; did: string }[];
      const tasks = [...new Set(rows.map((r) => r.task_id))];
      const dids = [...new Set([...rows.map((r) => r.did), ...(who.did ? [who.did] : [])])];
      const r = this.db.prepare(`DELETE FROM submissions WHERE ${where}`).run(...args);
      for (const t of tasks) this.db.prepare('DELETE FROM summaries WHERE task_id = ?').run(t);
      if (withScore) {
        for (const d of dids) {
          this.db.prepare('DELETE FROM credit WHERE did = ?').run(d);
          this.db.prepare('DELETE FROM credit_events WHERE did = ?').run(d);
          this.db.prepare('DELETE FROM failed_attempts WHERE did = ?').run(d);
        }
      }
      // A dry run counts what would go and changes nothing.
      this.db.exec(dryRun ? 'ROLLBACK' : 'COMMIT');
      return { answers: Number(r.changes), tasks, dids };
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** Retention: raw answers (and summaries made from them) of tasks whose deadline passed more than `days` ago are deleted. */
  purge(now: number, days: number): number {
    const cutoff = now - days * 86400;
    const old = `SELECT task_id FROM tasks WHERE deadline < ?`;
    const r = this.db.prepare(`DELETE FROM submissions WHERE task_id IN (${old})`).run(cutoff);
    this.db.prepare(`DELETE FROM summaries WHERE task_id IN (${old})`).run(cutoff);
    return Number(r.changes);
  }
}
