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

/**
 * `orderKey` is a backend secret that fixes the order of the free-text lists. Each answer_hash is
 * public on chain next to its DID and address, so an order derived from the hash alone would let
 * anyone holding the results match every answer to a person.
 */
export function aggregate(def: TaskDef, subs: SubmissionRow[], minGroup: number, excludeLowAsked: boolean, orderKey: Buffer) {
  // The results with and without low-quality answers differ by exactly those answers. When a
  // country has between 1 and minGroup-1 of them, the two views subtracted give those few people's
  // answers, so the exclusion is only applied when every country has none or at least minGroup.
  const lowByRegion = new Map<string, number>();
  for (const s of subs) if (s.low_quality) lowByRegion.set(s.region || UNLABELLED, (lowByRegion.get(s.region || UNLABELLED) ?? 0) + 1);
  const exclusionSafe = [...lowByRegion.values()].every((n) => n >= minGroup);
  const excludeLow = excludeLowAsked && exclusionSafe;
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
    // Stable but unlinkable order: sorted by a keyed hash, not by time, DID or anything on chain.
    const rank = (s: SubmissionRow) => sha256hex(Buffer.concat([orderKey, Buffer.from(`results-order|${s.answer_hash}`)]));
    const ordered = list.map((s) => ({ s, r: rank(s) })).sort((a, b) => a.r.localeCompare(b.r)).map((x) => x.s);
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
  // The overall breakdown covers the answers of the shown groups only. With the suppressed answers
  // in it, "overall minus the shown countries" would be exactly the answers the floor hides. Some
  // group is shown whenever the total reaches the floor, so below the floor this is empty.
  const visible = [...shown.values()].flat();
  return {
    total,
    lowQuality: subs.filter((s) => s.low_quality).length,
    excludedLowQuality: excludeLow,
    // Asked for but not applied, because it would single out a few people (see above).
    exclusionRefused: excludeLowAsked && !exclusionSafe,
    minGroup,
    suppressed,
    // Below the floor even the overall breakdown could identify people, so only the count is shown.
    overall: visible.length ? build('all', visible, true) : null,
    groups: [...shown].sort((a, b) => b[1].length - a[1].length).map(([g, list]) => build(g, list, true)),
  };
}
