// Results by ID-document country with a k-anonymity floor: a country with fewer than `minGroup`
// answers is merged into "other"; if "other" is still too small it is counted in the total but
// not broken down. Creators never see which DID gave which answer.
import type { SubmissionRow } from './db.ts';
import { sha256hex } from './crypto.ts';
import type { TaskDef } from './task.ts';

export const UNLABELLED = 'me_earth';
export const OTHER = 'other';

export type GroupResult = {
  group: string;
  n: number;
  choices: Record<string, number[]>;
  texts: Record<string, string[]>;
};

export function aggregate(def: TaskDef, subs: SubmissionRow[], minGroup: number, excludeLow: boolean) {
  const used = subs.filter((s) => !(excludeLow && s.low_quality));
  const byRegion = new Map<string, SubmissionRow[]>();
  for (const s of used) {
    const r = s.region || UNLABELLED;
    byRegion.set(r, [...(byRegion.get(r) ?? []), s]);
  }
  const shown = new Map<string, SubmissionRow[]>();
  const other: SubmissionRow[] = [];
  for (const [r, list] of byRegion) {
    if (list.length >= minGroup) shown.set(r, list);
    else other.push(...list);
  }
  let suppressed = 0;
  if (other.length >= minGroup) shown.set(OTHER, other);
  else suppressed = other.length;

  const build = (group: string, list: SubmissionRow[], withTexts: boolean): GroupResult => {
    const choices: Record<string, number[]> = {};
    const texts: Record<string, string[]> = {};
    for (const q of def.questions) {
      if (q.type === 'choice') choices[q.id] = q.options.map(() => 0);
      else texts[q.id] = [];
    }
    // Stable but unlinkable order: sorted by a hash, not by time or DID.
    const ordered = [...list].sort((a, b) => sha256hex(a.answer_hash).localeCompare(sha256hex(b.answer_hash)));
    for (const s of ordered) {
      const a = JSON.parse(s.answers) as Record<string, number | string>;
      for (const q of def.questions) {
        if (q.type === 'choice') choices[q.id][a[q.id] as number]++;
        else if (withTexts) texts[q.id].push(String(a[q.id]));
      }
    }
    return { group, n: list.length, choices, texts };
  };

  const total = used.length;
  return {
    total,
    lowQuality: subs.filter((s) => s.low_quality).length,
    excludedLowQuality: excludeLow,
    minGroup,
    suppressed,
    // Below the floor even the overall breakdown could identify people, so only the count is shown.
    overall: total >= minGroup ? build('all', used, true) : null,
    groups: [...shown].sort((a, b) => b[1].length - a[1].length).map(([g, list]) => build(g, list, true)),
  };
}
