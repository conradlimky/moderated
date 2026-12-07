/**
 * Commitments: CCAs, committees, work, personal plans and the like, shared by the Timetable and the
 * Planner, saved under `moderated.commitments` (so they travel in save links and save files).
 *
 * Each has schedule entries, one-time (a date) or recurring (a day of the week, in all teaching
 * weeks, odd or even teaching weeks, chosen weeks, or between two dates). A recurring entry that
 * follows weeks runs in each of the commitment's terms. The Timetable shows entries as sessions:
 * the same shape as a module's lessons, so clashes, lanes and Auto-arrange treat both alike.
 */
import * as storage from '@shared/storage';
import { addDays, mondayOf, teachingWeek, weekday, type Week } from './calendar';
import type { Lesson } from './timetable';

export const COMMITMENTS_KEY = 'moderated.commitments';

export const COMMITMENT_TYPES = [
  ['academics', 'Academics'], ['cca', 'CCA'], ['committee', 'Committee'], ['work', 'Work / internship'],
  ['competition', 'Competition / award'], ['personal', 'Personal'],
  // no longer offered in the form; kept so commitments saved with it still read
  ['break', 'Break plans'],
] as const;
export type CommitmentType = (typeof COMMITMENT_TYPES)[number][0];
/** A commitment saved without a name is called by its organisation, else its type. */
export const named = (c: Commitment): Commitment => (c.name.trim() ? c : { ...c, name: c.org?.trim() || typeLabel(c.type) });
export const typeLabel = (t: CommitmentType) => COMMITMENT_TYPES.find(([id]) => id === t)?.[1] ?? t;

/** Which weeks a recurring entry runs in. */
export type Repeat =
  | { mode: 'teaching' } | { mode: 'odd' } | { mode: 'even' }
  | { mode: 'chosen'; weeks: string[] }
  | { mode: 'range'; from: string; to: string };
export const REPEAT_LABELS: Record<Repeat['mode'], string> = {
  teaching: 'All teaching weeks (W1–W13)', odd: 'Odd teaching weeks', even: 'Even teaching weeks', chosen: 'Select weeks…', range: 'Select dates…',
};

interface EntryBase { id: string; start: number; end: number; venue?: string }
export interface OnceEntry extends EntryBase { kind: 'once'; date: string }
export interface WeeklyEntry extends EntryBase { kind: 'weekly'; day: number; repeat: Repeat }
export type ScheduleEntry = OnceEntry | WeeklyEntry;

export interface Commitment {
  id: string;
  name: string;
  type: CommitmentType;
  org?: string;
  role?: string;
  /** the terms it runs in ("2026-2027:1") */
  terms: string[];
  hoursPerWeek?: number;
  notes?: string;
  entries: ScheduleEntry[];
}

/** A term by academic year and term number ("2026-2027:1"), or one of the year's breaks: the
 * December vacation ("2026-2027:dec") and the May–July vacation with Special Terms 1 and 2 ("2026-2027:mayjul"). */
export const termId = (ay: string, sem: number | Break) => `${ay}:${sem}`;
export type Break = 'dec' | 'mayjul';
export const TERM_RE = /^\d{4}-\d{4}:([1-4]|dec|mayjul)$/;
/** "Y2S1", "Y2ST1" (the December break), "Y2ST2" (the May–July break); Year 1 is the matriculation year */
export const termIdLabel = (id: string, matric: string) => {
  const [ay, t] = id.split(':');
  const y = +ay.slice(0, 4) - +matric.slice(0, 4) + 1;
  return t === 'dec' ? `Y${y}ST1` : t === 'mayjul' ? `Y${y}ST2` : `Y${y}${+t <= 2 ? `S${t}` : t === '3' ? 'ST1' : 'ST2'}`;
};
/** The next term of the same kind: S1 → S2 → next year's S1, ST1 → ST2 → next year's S1, and a
 * break → the same break next year. */
export const nextTermId = (id: string) => {
  const [ay, t] = id.split(':');
  const next = `${+ay.slice(0, 4) + 1}-${+ay.slice(0, 4) + 2}`;
  return t === '1' || t === '3' ? `${ay}:${+t + 1}` : t === 'dec' || t === 'mayjul' ? `${next}:${t}` : `${next}:1`;
};

export const newId = () => Math.random().toString(36).slice(2, 10);

// ── Saved data ───────────────────────────────────────────────────────────────────────────────

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined);
const mins = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 24 * 60 ? v : null);

const normalizeRepeat = (v: unknown): Repeat => {
  if (!isObj(v)) return { mode: 'teaching' };
  if (v.mode === 'odd' || v.mode === 'even') return { mode: v.mode };
  if (v.mode === 'chosen' && Array.isArray(v.weeks)) return { mode: 'chosen', weeks: v.weeks.filter((w): w is string => typeof w === 'string') };
  if (v.mode === 'range' && typeof v.from === 'string' && ISO.test(v.from) && typeof v.to === 'string' && ISO.test(v.to)) return { mode: 'range', from: v.from, to: v.to };
  return { mode: 'teaching' };
};

const normalizeEntry = (v: unknown): ScheduleEntry | null => {
  if (!isObj(v)) return null;
  const start = mins(v.start), end = mins(v.end);
  if (start === null || end === null || end <= start) return null;
  const base = { id: str(v.id) ?? newId(), start, end, ...(str(v.venue) ? { venue: v.venue as string } : {}) };
  if (v.kind === 'once' && typeof v.date === 'string' && ISO.test(v.date)) return { ...base, kind: 'once', date: v.date };
  if (v.kind === 'weekly' && typeof v.day === 'number' && v.day >= 0 && v.day <= 6) return { ...base, kind: 'weekly', day: v.day, repeat: normalizeRepeat(v.repeat) };
  return null;
};

/** Saved commitments as they are, with anything malformed left out. */
export const normalizeCommitments = (v: unknown): Commitment[] => {
  const list = isObj(v) && Array.isArray(v.items) ? v.items : [];
  return list.flatMap((c): Commitment[] => {
    if (!isObj(c) || typeof c.name !== 'string') return [];
    const type = COMMITMENT_TYPES.some(([id]) => id === c.type) ? (c.type as CommitmentType) : 'personal';
    const hours = typeof c.hoursPerWeek === 'number' && c.hoursPerWeek >= 0 ? c.hoursPerWeek : undefined;
    return [{
      id: str(c.id) ?? newId(), name: c.name, type,
      ...(str(c.org) ? { org: c.org as string } : {}), ...(str(c.role) ? { role: c.role as string } : {}),
      terms: Array.isArray(c.terms) ? c.terms.filter((t): t is string => typeof t === 'string' && TERM_RE.test(t)) : [],
      ...(hours !== undefined ? { hoursPerWeek: hours } : {}), ...(str(c.notes) ? { notes: c.notes as string } : {}),
      entries: Array.isArray(c.entries) ? c.entries.map(normalizeEntry).filter((e): e is ScheduleEntry => !!e) : [],
    }];
  });
};

export const readCommitments = () => normalizeCommitments(storage.readJSON<unknown>(COMMITMENTS_KEY, null));
export const writeCommitments = (items: Commitment[]) => { storage.writeJSON(COMMITMENTS_KEY, { v: 1, items }); };
/** One commitment added or changed (by id), saved at once. */
export const saveCommitment = (c: Commitment) => {
  const all = readCommitments();
  const i = all.findIndex((x) => x.id === c.id);
  writeCommitments(i < 0 ? [...all, c] : all.map((x) => (x.id === c.id ? c : x)));
};
export const deleteCommitment = (id: string) => writeCommitments(readCommitments().filter((c) => c.id !== id));

// ── When entries happen ──────────────────────────────────────────────────────────────────────

const weekEnd = (w: Week) => addDays(w.monday, 6);
/** The first and last day of a term's weeks. */
export const termSpan = (weeks: Week[]) => (weeks.length ? { from: weeks[0].monday, to: weekEnd(weeks[weeks.length - 1]) } : null);

/** Whether a recurring entry runs in a week of a term. */
const runsInWeek = (r: Repeat, w: Week) => {
  const n = teachingWeek(w.label);
  if (r.mode === 'teaching') return n !== null;
  if (r.mode === 'odd') return n !== null && n % 2 === 1;
  if (r.mode === 'even') return n !== null && n % 2 === 0;
  if (r.mode === 'chosen') return r.weeks.includes(w.label);
  return false;
};

/** Every date an entry happens on. `weeksOf` gives a term's weeks ("2026-2027:1" → its weeks). */
export const entryDates = (e: ScheduleEntry, c: Commitment, weeksOf: (term: string) => Week[]): string[] => {
  if (e.kind === 'once') return [e.date];
  if (e.repeat.mode === 'range') {
    const out: string[] = [];
    for (let d = addDays(e.repeat.from, (e.day - weekday(e.repeat.from) + 7) % 7); d <= e.repeat.to; d = addDays(d, 7)) out.push(d);
    return out;
  }
  const r = e.repeat;
  return [...new Set(c.terms.flatMap((t) => weeksOf(t).filter((w) => runsInWeek(r, w)).map((w) => addDays(w.monday, e.day))))].sort();
};

/** Whether a one-time entry's week has ended (it is then hidden unless the student asks to see past events). */
export const isPast = (e: ScheduleEntry, today: string) => e.kind === 'once' && addDays(mondayOf(e.date), 6) < today;

/** A commitment's entry on the timetable, in the shape of a lesson. */
export interface Session extends Lesson { commitment: Commitment; entry: ScheduleEntry }
export const isSession = (l: Lesson): l is Session => 'commitment' in l;

/** What the Timetable shows of commitments in a term: in the typical week, recurring entries that
 * run in the term; in one week, every entry that happens in it. One-time entries whose week has
 * ended are left out unless `showPast`. */
export const sessionsIn = (commitments: Commitment[], weeks: Week[], weeksOf: (term: string) => Week[],
  opts: { week?: Week | null; today: string; showPast?: boolean }): Session[] => {
  const span = opts.week ? { from: opts.week.monday, to: weekEnd(opts.week) } : termSpan(weeks);
  if (!span) return [];
  const out: Session[] = [];
  for (const c of commitments) for (const e of c.entries) {
    if (e.kind === 'once' && (!opts.week || (!opts.showPast && isPast(e, opts.today)))) continue;
    const dates = entryDates(e, c, weeksOf).filter((d) => d >= span.from && d <= span.to);
    if (!dates.length) continue;
    out.push({
      code: `@${c.id}`, lessonType: e.id, classNo: '1', day: e.kind === 'once' ? weekday(e.date) : e.day,
      start: e.start, end: e.end, weeks: { dates }, venue: e.venue ?? '', commitment: c, entry: e,
    });
  }
  return out;
};

/** A module's lesson with its weeks as dates, from the term's weeks, so it can be compared with
 * commitments (and shown in one week). */
export const datedLesson = (l: Lesson, weeks: Week[]): Lesson => {
  if (!('numbers' in l.weeks) || !weeks.length) return l;
  const byNumber = new Map(weeks.flatMap((w) => { const n = teachingWeek(w.label); return n ? [[n, w.monday] as const] : []; }));
  return { ...l, weeks: { dates: l.weeks.numbers.flatMap((n) => (byNumber.has(n) ? [addDays(byNumber.get(n)!, l.day)] : [])) } };
};

/** Whether a lesson or session meets in a week. */
export const meetsInWeek = (l: Lesson, w: Week) => 'dates' in l.weeks && l.weeks.dates.some((d) => d >= w.monday && d <= weekEnd(w));

/** Hours a week a commitment takes: what the student wrote, else its weekly times added up. */
export const weeklyHours = (c: Commitment) => c.hoursPerWeek
  ?? c.entries.reduce((n, e) => n + (e.kind === 'weekly' ? (e.end - e.start) / 60 : 0), 0);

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
/** A copy for the next term of the same kind ("Continue next term"): the same details and weekly
 * times; one-time events stay with the original. */
export const continueNext = (c: Commitment, from: string): Commitment => ({
  ...c, id: newId(), terms: [nextTermId(from)],
  entries: c.entries.filter((e) => e.kind === 'weekly' && e.repeat.mode !== 'range').map((e) => ({ ...e, id: newId() })),
});
