// Consistent snapshots of the SQLite store, taken by the server itself.
//
// Copying `<network>.sqlite` while the server runs is not safe: the database and its write-ahead
// log are copied at different moments. SQLite's online backup API (node:sqlite `backup`) copies a
// consistent image instead, and because it runs on the server's own connection, writes made
// meanwhile are included rather than restarting it.
import fs from 'node:fs';
import path from 'node:path';
import { backup, type DatabaseSync } from 'node:sqlite';

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z').replace('T', '-');

/** Snapshot names sort by time: `<prefix>-YYYYMMDD-HHMMSSZ.sqlite`. */
export const snapshotPattern = (prefix: string) =>
  new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-\\d{8}-\\d{6}Z\\.sqlite$`);

export type SnapshotResult = { file: string; pages: number; removed: string[]; errors: string[] };

/** Delete one file; a locked file (Windows: open in a viewer, antivirus) is reported, not thrown. */
function remove(file: string, errors: string[]): boolean {
  try {
    fs.rmSync(file, { force: true });
    return true;
  } catch (e) {
    errors.push(`${path.basename(file)}: ${(e as Error).message}`);
    return false;
  }
}

/**
 * Write a snapshot into `dir`, then keep only the newest `keep` snapshots with this prefix.
 * The copy is written to a `.partial` file first and renamed when complete, so a crash never
 * leaves a half-written file that looks like a snapshot. Other files in `dir` are never touched.
 */
export async function snapshot(db: DatabaseSync, dir: string, prefix: string, keep: number, now = new Date()): Promise<SnapshotResult> {
  if (!Number.isInteger(keep) || keep < 1) throw new Error('keep must be a positive integer');
  fs.mkdirSync(dir, { recursive: true });
  const pattern = snapshotPattern(prefix);
  const partialOf = (name: string) => pattern.test(name.replace(/\.partial$/, '')) && name.endsWith('.partial');
  const errors: string[] = [];
  // Leftovers of an interrupted snapshot.
  for (const n of fs.readdirSync(dir)) if (partialOf(n)) remove(path.join(dir, n), errors);

  const name = `${prefix}-${stamp(now)}.sqlite`;
  const final = path.join(dir, name);
  const partial = `${final}.partial`;
  let pages: number;
  try {
    pages = await backup(db, partial);
    fs.renameSync(partial, final);
  } catch (e) {
    remove(partial, []); // best effort; the original error is the one worth reporting
    throw e;
  }

  // The new snapshot is never rotated out, even when the clock went back and its name sorts first.
  const older = fs.readdirSync(dir).filter((n) => pattern.test(n) && n !== name).sort();
  const removed = older.slice(0, Math.max(0, older.length - (keep - 1))).filter((n) => remove(path.join(dir, n), errors));
  return { file: final, pages, removed, errors };
}
