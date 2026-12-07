/**
 * One engine for every points scheme (hall re-admission points, faculty exchange points…). A scheme
 * is a data file in shared/data/points/: who it applies to, its components with their weights, caps
 * and counting rules, its source and how much of it NUS publishes. Pure functions only: the inputs
 * (GPA, entries from commitments, what the student typed) are gathered by `inputs.ts`.
 *
 * Status: "official" when NUS publishes the full rules, "partial" when some values are missing or
 * inferred, "template" when the student fills in the values from their own handbook. A result is
 * never shown as official: every result carries its scheme's status and source.
 */

export type Status = 'official' | 'partial' | 'template';

/** One level an entry can be at (Member, Committee, Leader…). `points: null` is a value the student
 * fills in. `roles` are words in a commitment's role that suggest this level. */
export interface Level { id: string; label: string; points: number | null; roles?: string[]; default?: boolean }

interface Base {
  id: string;
  label: string;
  /** share of a weighted total (0–1); in a "sum" scheme it is unused */
  weight?: number;
  note?: string;
}
/** The GPA, scaled against `outOf` (5); with `points`, turned into that many points at most. `preSu`:
 * the GPA before S/U, every graded module counted. */
export interface GpaPart extends Base { kind: 'gpa'; outOf: number; points?: number; preSu?: boolean }
/** Entries (CCAs, roles, achievements), each at a level, counted by rules. */
export interface EntriesPart extends Base {
  kind: 'entries';
  /** an entry that runs fewer weeks than this gets a warning */
  minWeeks?: number;
  /** commitment types that fill it (the student can add others by hand) */
  from?: string[];
  levels: Level[];
  /** one entry per commitment ("commitment") or per commitment per academic year it runs ("year", the default) */
  per?: 'year' | 'commitment';
  /** only the N highest-scoring entries in all */
  best?: number;
  /** at most N entries in each academic year */
  perYear?: number;
  /** only the most recent N academic years */
  years?: number;
  /** at most this many points */
  cap?: number;
}
/** A number the student types (events attended, talks…), times points each. `prompt` names the number. */
export interface CountPart extends Base { kind: 'count'; each: number | null; cap?: number; prompt?: string }
/** Seniority: semesters completed since matriculating (Semesters 1 and 2), times points each. */
export interface SeniorityPart extends Base { kind: 'seniority'; each: number; cap?: number }
export type Part = GpaPart | EntriesPart | CountPart | SeniorityPart;

export interface Scheme {
  id: string;
  label: string;
  status: Status;
  /** shown to students in one of these halls (ids in shared/data/halls) or schools (as degree files name them) */
  appliesTo: { halls?: string[]; schools?: string[] };
  /** "weighted": each part scaled to its weight, out of 100; "sum": points added up */
  total: 'weighted' | 'sum';
  parts: Part[];
  sourceUrl: string;
  reviewedOn: string;
  about: string;
}

/** An entry in a part: a CCA in one academic year, at a level. */
export interface Entry { id: string; label: string; ay: string; level: string | null; weeks?: number | null }

export interface Inputs {
  gpa: number | null;
  /** semesters completed (for seniority), or null when the matriculation term isn't known */
  semesters: number | null;
  entries: Record<string, Entry[]>;
  counts: Record<string, number>;
  /** values the student filled in where the scheme has none: `<part>.<level>` or `<part>` (points each) */
  values: Record<string, number>;
}

export interface PartResult {
  id: string;
  label: string;
  points: number | null;
  /** the most it can give: its cap, or 100 × weight in a weighted scheme */
  max: number | null;
  counted: string[];
  /** entries left out, with why */
  dropped: { id: string; why: string }[];
}
export interface Result { total: number | null; max: number | null; parts: PartResult[]; missing: string[] }

const round = (n: number) => Math.round(n * 100) / 100;

/** Whether a scheme is for this student. */
export const appliesTo = (s: Scheme, who: { hall?: string | null; school?: string | null }) =>
  (!!who.hall && !!s.appliesTo.halls?.includes(who.hall)) || (!!who.school && !!s.appliesTo.schools?.some((x) => who.school!.includes(x)));

/** The level a role suggests: the highest level whose words appear in it, else the default level, else the first. */
export const levelFor = (role: string | undefined, levels: Level[]) => {
  const r = (role ?? '').toLowerCase();
  const hit = [...levels].reverse().find((l) => l.roles?.some((w) => r.includes(w.toLowerCase())));
  return (hit ?? levels.find((l) => l.default) ?? levels[0])?.id ?? null;
};

const pointsOf = (p: EntriesPart, level: string | null, values: Inputs['values']) => {
  const l = p.levels.find((x) => x.id === level);
  if (!l) return 0;
  return l.points ?? values[`${p.id}.${l.id}`] ?? null;
};

/** An entries part: newest `years` academic years, at most `perYear` a year, the `best` overall, capped. */
const entriesScore = (p: EntriesPart, list: Entry[], values: Inputs['values'], missing: Set<string>): PartResult => {
  const dropped: PartResult['dropped'] = [];
  const scored = list.map((e) => ({ e, pts: pointsOf(p, e.level, values) }));
  for (const s of scored) if (s.pts === null) missing.add(`${p.label}: ${p.levels.find((l) => l.id === s.e.level)?.label}`);
  let keep = scored.filter((s) => s.pts !== null) as { e: Entry; pts: number }[];
  if (p.years) {
    const recent = [...new Set(keep.map((s) => s.e.ay))].sort().reverse().slice(0, p.years);
    for (const s of keep) if (!recent.includes(s.e.ay)) dropped.push({ id: s.e.id, why: `only the latest ${p.years} academic year${p.years > 1 ? 's' : ''} count` });
    keep = keep.filter((s) => recent.includes(s.e.ay));
  }
  keep.sort((a, b) => b.pts - a.pts);
  if (p.perYear) {
    const n: Record<string, number> = {};
    keep = keep.filter((s) => {
      n[s.e.ay] = (n[s.e.ay] ?? 0) + 1;
      if (n[s.e.ay] <= p.perYear!) return true;
      dropped.push({ id: s.e.id, why: `only ${p.perYear} a year count` });
      return false;
    });
  }
  if (p.best && keep.length > p.best) {
    for (const s of keep.slice(p.best)) dropped.push({ id: s.e.id, why: `only the best ${p.best} count` });
    keep = keep.slice(0, p.best);
  }
  const sum = keep.reduce((t, s) => t + s.pts, 0);
  const hasNull = scored.some((s) => s.pts === null);
  return { id: p.id, label: p.label, points: hasNull ? null : round(p.cap !== undefined ? Math.min(sum, p.cap) : sum), max: p.cap ?? null, counted: keep.map((s) => s.e.id),
    // leaving out an entry worth nothing loses nothing, so it isn't reported
    dropped: dropped.filter((d) => (scored.find((s) => s.e.id === d.id)?.pts ?? 0) > 0) };
};

/** A scheme's result for these inputs. Anything the student still has to fill in makes the parts it
 * touches (and the total) unknown, listed in `missing`. */
export const score = (s: Scheme, inputs: Inputs): Result => {
  const missing = new Set<string>();
  const parts: PartResult[] = s.parts.map((p) => {
    const base = { id: p.id, label: p.label, counted: [], dropped: [] };
    if (p.kind === 'gpa') {
      if (inputs.gpa === null) missing.add('GPA');
      if (inputs.gpa === null) return { ...base, points: null, max: p.points ?? p.outOf };
      return p.points ? { ...base, points: round(Math.min(inputs.gpa / p.outOf, 1) * p.points), max: p.points } : { ...base, points: round(inputs.gpa), max: p.outOf };
    }
    if (p.kind === 'seniority') {
      if (inputs.semesters === null) missing.add('Semesters completed');
      return { ...base, points: inputs.semesters === null ? null : round(p.cap !== undefined ? Math.min(inputs.semesters * p.each, p.cap) : inputs.semesters * p.each), max: p.cap ?? null };
    }
    if (p.kind === 'count') {
      const each = p.each ?? inputs.values[p.id] ?? null;
      if (each === null) missing.add(`${p.label}: points each`);
      const n = inputs.counts[p.id] ?? 0;
      return { ...base, points: each === null ? null : round(p.cap !== undefined ? Math.min(n * each, p.cap) : n * each), max: p.cap ?? null };
    }
    return entriesScore(p, inputs.entries[p.id] ?? [], inputs.values, missing);
  });
  if (s.total === 'sum') {
    const known = parts.every((p) => p.points !== null);
    const max = parts.every((p) => p.max !== null) ? parts.reduce((t, p) => t + p.max!, 0) : null;
    return { total: known ? round(parts.reduce((t, p) => t + p.points!, 0)) : null, max, parts, missing: [...missing] };
  }
  // weighted: each part as a share of its most (GPA out of 5, a capped part out of its cap), times its weight, out of 100
  const weighted = parts.map((r, i) => {
    const p = s.parts[i], w = (p.weight ?? 0) * 100;
    const share = r.points === null || !r.max ? null : Math.min(r.points / r.max, 1);
    return { ...r, points: share === null ? null : round(share * w), max: round(w) };
  });
  const known = weighted.every((p) => p.points !== null);
  return { total: known ? round(weighted.reduce((t, p) => t + p.points!, 0)) : null, max: 100, parts: weighted, missing: [...missing] };
};
