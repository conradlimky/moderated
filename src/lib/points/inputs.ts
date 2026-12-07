/** What the points calculators work from: the schemes in shared/data/points/, the student's own
 * entries and choices (saved under `moderated.points`, private: never in a share link), and entries
 * made from their commitments (a CCA in each academic year it runs). */
import * as storage from '@shared/storage';
import { ayStart } from '@shared/common';
import type { Commitment } from '../commitments';
import { termDates } from '../resume';
import { levelFor, type Entry, type EntriesPart, type Inputs, type Scheme } from './engine';

const FILES = import.meta.glob<Scheme>('../../../shared/data/points/*.json', { eager: true, import: 'default' });
export const SCHEMES: Scheme[] = Object.values(FILES).sort((a, b) => a.label.localeCompare(b.label));

export const POINTS_KEY = 'moderated.points';

/** What the student set for one scheme. */
export interface SchemeChoices {
  /** their own GPA figure instead of the Calculator's */
  gpa?: number | null;
  /** entries added by hand, by part */
  manual?: Record<string, Entry[]>;
  /** a level chosen for an entry (by `<part>:<entry id>`), over the one its role suggests */
  levels?: Record<string, string>;
  /** entries switched off (`<part>:<entry id>`), from commitments or added by hand */
  off?: string[];
  /** a name given here to an entry from a commitment (`<part>:<entry id>`) */
  labels?: Record<string, string>;
  counts?: Record<string, number>;
  /** values filled in where the scheme publishes none */
  values?: Record<string, number>;
}
export type PointsState = Record<string, SchemeChoices>;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const nums = (v: unknown) => (isObj(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]))) : {});
const strs = (v: unknown) => (isObj(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string')) : {});
const entry = (v: unknown): Entry[] => (isObj(v) && typeof v.id === 'string' && typeof v.label === 'string' && typeof v.ay === 'string'
  ? [{ id: v.id, label: v.label, ay: v.ay, level: typeof v.level === 'string' ? v.level : null }] : []);

export const normalizePoints = (v: unknown): PointsState => {
  const out: PointsState = {};
  if (!isObj(v) || !isObj(v.schemes)) return out;
  for (const [id, c] of Object.entries(v.schemes)) {
    if (!isObj(c)) continue;
    out[id] = {
      ...(typeof c.gpa === 'number' || c.gpa === null ? { gpa: c.gpa as number | null } : {}),
      manual: isObj(c.manual) ? Object.fromEntries(Object.entries(c.manual).map(([k, l]) => [k, Array.isArray(l) ? l.flatMap(entry) : []])) : {},
      levels: strs(c.levels),
      labels: strs(c.labels),
      off: Array.isArray(c.off) ? c.off.filter((x): x is string => typeof x === 'string') : [],
      counts: nums(c.counts),
      values: nums(c.values),
    };
  }
  return out;
};
export const readPoints = () => normalizePoints(storage.readJSON<unknown>(POINTS_KEY, null));
/** Which scheme each card shows (a double degree's SEP card has two), by card. */
export const readPicks = (): Record<string, string> => { const v = storage.readJSON<unknown>(POINTS_KEY, null); return isObj(v) ? strs(v.picks) : {}; };
export const writePoints = (s: PointsState) => { storage.writeJSON(POINTS_KEY, { v: 1, schemes: s, picks: readPicks() }); };
export const writePick = (card: string, key: string) => { storage.writeJSON(POINTS_KEY, { v: 1, schemes: readPoints(), picks: { ...readPicks(), [card]: key } }); };
/** One change to one scheme's choices, saved at once. */
export const changeChoices = (id: string, fn: (c: SchemeChoices) => SchemeChoices) => {
  const all = readPoints();
  writePoints({ ...all, [id]: fn(all[id] ?? {}) });
};

/** How many weeks a commitment spans: a weekly time runs all term; one-time dates span first to last.
 * Null when it has no times. */
export const weeksOf = (c: Commitment) => {
  const span = (a: string, b: string) => Math.floor((Date.parse(b) - Date.parse(a)) / 864e5 / 7) + 1;
  const once = c.entries.flatMap((e) => (e.kind === 'once' ? [e.date] : [])).sort();
  const spans = c.entries.map((e) => (e.kind === 'once' ? span(once[0], once[once.length - 1])
    : e.repeat.mode === 'range' ? span(e.repeat.from, e.repeat.to) : e.repeat.mode === 'chosen' ? e.repeat.weeks.length : e.repeat.mode === 'teaching' ? 13 : 7));
  return spans.length ? Math.max(...spans) : null;
};

const ayOf = (date: string) => { const y = ayStart(new Date(date)); return `${y}-${y + 1}`; };
/** Commitments of the same type, name and role are one appointment (a term carried on to the next
 * is saved as a new commitment): one commitment over all their terms and times, by the first's id. */
export const appointments = (commitments: Commitment[]): Commitment[] => {
  const by = new Map<string, Commitment>();
  for (const c of commitments) {
    const k = [c.type, c.name, c.role ?? ''].map((x) => x.trim().toLowerCase()).join('|');
    const had = by.get(k);
    by.set(k, had ? { ...had, terms: [...new Set([...had.terms, ...c.terms])].sort(), entries: [...had.entries, ...c.entries] } : c);
  }
  return [...by.values()];
};
/** Entries made from commitments for a part: one per appointment of its types per academic year it runs. */
export const fromCommitments = (p: EntriesPart, commitments: Commitment[]): (Entry & { commitment: string })[] =>
  appointments(commitments).filter((c) => p.from?.includes(c.type)).flatMap((c) =>
    [...new Set([...c.terms.map((t) => t.slice(0, 9)), ...c.entries.flatMap((e) => (e.kind === 'once' ? [ayOf(e.date)] : []))])].sort().slice(p.per === 'commitment' ? -1 : 0).map((ay) => ({
      id: p.per === 'commitment' ? c.id : `${c.id}@${ay}`, commitment: c.id, ay,
      label: `${c.name || 'Untitled'}${c.role ? ` (${c.role})` : ''}`,
      level: levelFor(c.role, p.levels), weeks: weeksOf(c),
    })));

/** Every entry a part has: from commitments and by hand, each on unless switched off, with chosen names and levels.
 * Choices are kept per part (`key`), so one commitment can be at different levels in different parts. */
export const entriesFor = (p: EntriesPart, commitments: Commitment[], c: SchemeChoices) => {
  const auto = fromCommitments(p, commitments).map((e) => ({ ...e, key: `${p.id}:${e.id}` })).map((e) => ({ ...e, label: c.labels?.[e.key] || e.label }));
  const manual = (c.manual?.[p.id] ?? []).map((e) => ({ ...e, key: `${p.id}:${e.id}`, commitment: null as string | null }));
  return [...auto, ...manual].map((e) => ({ ...e, on: !c.off?.includes(e.key), level: c.levels?.[e.key] ?? e.level }));
};

/** Semesters 1 and 2 finished (exams over) between matriculating and today. */
export const semestersDone = (matric: string | undefined, today: string) => {
  if (!matric || !/^\d{4}/.test(matric)) return null;
  let n = 0;
  for (let y = +matric.slice(0, 4); y <= +today.slice(0, 4); y++) for (const sem of [1, 2]) if (termDates(`${y}-${y + 1}:${sem}`).to < today) n++;
  return n;
};

/** The engine's inputs for a scheme. A number the student typed (`counts[part]`) wins over the app's for seniority. */
export const inputsFor = (s: Scheme, commitments: Commitment[], c: SchemeChoices, calculatorGpa: number | null, semesters: number | null = null): Inputs => ({
  gpa: c.gpa !== undefined && c.gpa !== null ? c.gpa : calculatorGpa,
  semesters: s.parts.find((p) => p.kind === 'seniority' && c.counts?.[p.id] !== undefined) ? c.counts![s.parts.find((p) => p.kind === 'seniority')!.id] : semesters,
  entries: Object.fromEntries(s.parts.flatMap((p) => (p.kind === 'entries' ? [[p.id, entriesFor(p, commitments, c).filter((e) => e.on)]] : []))),
  counts: c.counts ?? {},
  values: c.values ?? {},
});
