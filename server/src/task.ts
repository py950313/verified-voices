// Task definitions, answer validation and the quality checks (attention and consistency).
export type ChoiceQuestion = {
  id: string;
  type: 'choice';
  text: string;
  options: string[];
  /** Attention check: the only acceptable option index. Hidden from respondents. */
  attention?: { expected: number };
  /**
   * Consistency check: questions sharing `group` ask the same thing in different words.
   * `key[i]` is the meaning of option i; answers are consistent when their keys match.
   * Hidden from respondents.
   */
  consistency?: { group: string; key: string[] };
};
export type TextQuestion = { id: string; type: 'text'; text: string; maxLength?: number };
export type Question = ChoiceQuestion | TextQuestion;

export type TaskDef = {
  title: string;
  description: string;
  questions: Question[];
  conditions: { regions?: string[]; minCredit?: number };
};

export type Answers = Record<string, number | string>;

const MAX_TEXT = 1000;

export class InputError extends Error {}

const str = (v: unknown, max: number, what: string): string => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw new InputError(`${what} must be 1..${max} characters`);
  return v.trim();
};

export function parseTaskDef(raw: unknown): TaskDef {
  if (!raw || typeof raw !== 'object') throw new InputError('task must be an object');
  const r = raw as Record<string, unknown>;
  const title = str(r.title, 120, 'title');
  const description = typeof r.description === 'string' ? r.description.slice(0, 2000) : '';
  if (!Array.isArray(r.questions) || r.questions.length === 0 || r.questions.length > 30) {
    throw new InputError('questions must be a list of 1..30');
  }
  const ids = new Set<string>();
  const groups = new Map<string, number>();
  const questions: Question[] = r.questions.map((q: unknown, i: number) => {
    const o = (q ?? {}) as Record<string, unknown>;
    // Names of Object.prototype members are not ids: `answers.__proto__ = x` would not store x.
    const id = typeof o.id === 'string' && /^[a-z0-9_-]{1,32}$/i.test(o.id) && !(o.id in Object.prototype) && o.id !== '__proto__' ? o.id : `q${i + 1}`;
    if (ids.has(id)) throw new InputError(`duplicate question id ${id}`);
    ids.add(id);
    const text = str(o.text, 500, `question ${id} text`);
    if (o.type === 'text') {
      // Anything but a positive whole number means the default: -1 or 0.5 used as a limit would cut
      // the end off every answer (or all of it) when it is stored.
      const wanted = Number(o.maxLength);
      const maxLength = Number.isInteger(wanted) && wanted >= 1 ? Math.min(wanted, MAX_TEXT) : MAX_TEXT;
      return { id, type: 'text', text, maxLength };
    }
    if (o.type !== 'choice') throw new InputError(`question ${id} type must be choice or text`);
    if (!Array.isArray(o.options) || o.options.length < 2 || o.options.length > 12) {
      throw new InputError(`question ${id} needs 2..12 options`);
    }
    const options = o.options.map((x, j) => str(x, 200, `question ${id} option ${j + 1}`));
    const cq: ChoiceQuestion = { id, type: 'choice', text, options };
    if (o.attention != null) {
      const expected = Number((o.attention as Record<string, unknown>).expected);
      if (!Number.isInteger(expected) || expected < 0 || expected >= options.length) {
        throw new InputError(`question ${id} attention.expected must be an option index`);
      }
      cq.attention = { expected };
    }
    if (o.consistency != null) {
      const c = o.consistency as Record<string, unknown>;
      const group = str(c.group, 32, `question ${id} consistency.group`);
      if (!Array.isArray(c.key) || c.key.length !== options.length) {
        throw new InputError(`question ${id} consistency.key needs one entry per option`);
      }
      cq.consistency = { group, key: c.key.map((k) => String(k)) };
      groups.set(group, (groups.get(group) ?? 0) + 1);
    }
    return cq;
  });
  for (const [g, n] of groups) if (n < 2) throw new InputError(`consistency group ${g} needs at least two questions`);
  // A condition that cannot be read is refused. Dropping it would open the task to everyone, and the
  // creator would pay for answers they asked to exclude.
  if (r.conditions != null && (typeof r.conditions !== 'object' || Array.isArray(r.conditions))) throw new InputError('conditions must be an object');
  const c = (r.conditions ?? {}) as Record<string, unknown>;
  const unknown = Object.keys(c).find((k) => k !== 'regions' && k !== 'minCredit');
  if (unknown !== undefined) throw new InputError(`unknown condition "${unknown.slice(0, 40)}" (known: regions, minCredit)`);
  const conditions: TaskDef['conditions'] = {};
  if (c.regions != null && !Array.isArray(c.regions)) throw new InputError('conditions.regions must be a list of region codes, e.g. ["twn","phl"]');
  if (Array.isArray(c.regions) && c.regions.length) {
    conditions.regions = c.regions.map((x) => {
      const code = typeof x === 'string' ? x.trim().toLowerCase() : '';
      if (!/^[a-z_]{2,20}$/.test(code)) throw new InputError(`conditions.regions: "${String(x).slice(0, 40)}" is not a region code (letters only, e.g. twn)`);
      return code;
    });
  }
  if (c.minCredit != null) conditions.minCredit = Math.max(0, Math.min(100, Number(c.minCredit) || 0));
  return { title, description, questions, conditions };
}

/** What respondents see: no expected answers, no consistency keys. */
export function publicDef(def: TaskDef) {
  return {
    title: def.title,
    description: def.description,
    conditions: def.conditions,
    questions: def.questions.map((q) => (q.type === 'choice' ? { id: q.id, type: q.type, text: q.text, options: q.options } : q)),
  };
}

export function validateAnswers(def: TaskDef, raw: unknown): Answers {
  if (!raw || typeof raw !== 'object') throw new InputError('answers must be an object');
  const a = raw as Record<string, unknown>;
  const out: Answers = {};
  for (const q of def.questions) {
    const v = a[q.id];
    if (q.type === 'choice') {
      if (!Number.isInteger(v) || (v as number) < 0 || (v as number) >= q.options.length) {
        throw new InputError(`answer ${q.id} must be an option index`);
      }
      out[q.id] = v as number;
    } else {
      if (typeof v !== 'string' || !v.trim()) throw new InputError(`answer ${q.id} is required`);
      out[q.id] = v.trim().slice(0, q.maxLength ?? MAX_TEXT);
    }
  }
  return out;
}

/** Question ids that failed an attention or consistency check. Empty means the answers pass. */
export function qualityProblems(def: TaskDef, answers: Answers): string[] {
  const problems = new Set<string>();
  const byGroup = new Map<string, { id: string; key: string }[]>();
  for (const q of def.questions) {
    if (q.type !== 'choice') continue;
    const v = answers[q.id] as number;
    if (q.attention && v !== q.attention.expected) problems.add(q.id);
    if (q.consistency) {
      const list = byGroup.get(q.consistency.group) ?? [];
      list.push({ id: q.id, key: q.consistency.key[v] });
      byGroup.set(q.consistency.group, list);
    }
  }
  for (const list of byGroup.values()) {
    if (new Set(list.map((x) => x.key)).size > 1) list.forEach((x) => problems.add(x.id));
  }
  return [...problems];
}
