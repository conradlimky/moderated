/** What the Timetable saves, under `moderated.timetable` (so it travels in save links and save
 * files with everything else). The mods themselves are not here: they are the plan's, read from
 * and written to the shared mod list (`moderated.modules`, shared/moduleSync.ts). */
import * as storage from '@shared/storage';
import { EVERY_DAY, type ArrangeGoals } from '../lib/timetable';

export const TIMETABLE_KEY = 'moderated.timetable';

/** A mod's choices in one term. */
export interface ModChoice {
  /** lesson type → class number */
  classes?: Record<string, string>;
  /** lesson types whose class is locked: never switched, never moved by Auto-arrange */
  locked?: string[];
  hidden?: boolean;
  /** its colour in the palette (tokens.css `--mod-0` …) */
  colour?: number;
  /** the NUSMods section taken ("ACC1701B") when the module's lessons are listed under sections */
  section?: string;
  /** the student's own lesson times this term, used in place of NUSMods's */
  own?: OwnLesson[];
}

/** A lesson time the student set: its kind ("Lecture"; empty reads as "Lesson"), a day (0 = Monday …
 * 6 = Sunday, or EVERY_DAY), start and end in minutes after midnight, venue, and its teaching weeks
 * (not saved: W1–W13; an empty list: none). */
export interface OwnLesson { id: string; type: string; day: number; start: number; end: number; venue?: string; weeks?: number[] }

/** Generate Timetable's criteria (`ArrangeGoals`). An older save's "no lessons before 9am" reads as
 * an earliest time of 9:00. */
export type ArrangePrefs = ArrangeGoals;

export interface TimetableState {
  /** the term on show ("2-1": Year 2 Semester 1) */
  view?: string;
  /** term → mod code → choices */
  terms: Record<string, Record<string, ModChoice>>;
  prefs?: ArrangePrefs;
  /** what the grid card shows: the week, or the term's exams */
  mode?: 'week' | 'exams';
  /** term → the Monday of week 1, when the student corrected it for calendar export */
  weekOne?: Record<string, string>;
  /** term → the week on show ("W2", "Recess"…); a term not listed shows the typical week */
  week?: Record<string, string>;
  /** one-time commitments whose week has ended are shown too */
  showPast?: boolean;
  /** the week grid with days as rows and hours across (the axes flipped) */
  flip?: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);

/** Saved state as it is, with anything malformed left out. */
export const normalizeTimetable = (v: unknown): TimetableState => {
  const out: TimetableState = { terms: {} };
  if (!isObj(v)) return out;
  if (typeof v.view === 'string' && /^\d+-[1-4]$/.test(v.view)) out.view = v.view;
  if (isObj(v.terms)) for (const [term, mods] of Object.entries(v.terms)) {
    if (!/^\d+-[1-4]$/.test(term) || !isObj(mods)) continue;
    const t: Record<string, ModChoice> = {};
    for (const [code, c] of Object.entries(mods)) {
      if (!isObj(c)) continue;
      const m: ModChoice = {};
      if (isObj(c.classes)) m.classes = Object.fromEntries(Object.entries(c.classes).filter((e): e is [string, string] => typeof e[1] === 'string'));
      const locked = strings(c.locked);
      if (locked?.length) m.locked = locked;
      if (c.hidden === true) m.hidden = true;
      if (typeof c.colour === 'number' && Number.isInteger(c.colour) && c.colour >= 0) m.colour = c.colour;
      if (typeof c.section === 'string' && /^[A-Z]{2,4}\d{4}[A-Z]{0,2}$/.test(c.section)) m.section = c.section;
      if (Array.isArray(c.own)) {
        const own = c.own.filter(isObj).flatMap((l): OwnLesson[] => {
          const ok = typeof l.id === 'string' && [l.day, l.start, l.end].every((n) => typeof n === 'number' && Number.isInteger(n))
            && (l.day as number) >= 0 && (l.day as number) <= EVERY_DAY && (l.start as number) >= 0 && (l.end as number) <= 24 * 60;
          if (!ok) return [];
          const o: OwnLesson = { id: l.id as string, type: typeof l.type === 'string' ? l.type : '', day: l.day as number, start: l.start as number, end: l.end as number };
          if (typeof l.venue === 'string' && l.venue) o.venue = l.venue;
          const weeks = Array.isArray(l.weeks) ? [...new Set(l.weeks.filter((w): w is number => Number.isInteger(w) && w >= 1 && w <= 13))].sort((a, b) => a - b) : [];
          if (Array.isArray(l.weeks)) o.weeks = weeks;
          return [o];
        });
        if (own.length) m.own = own;
      }
      t[code] = m;
    }
    out.terms[term] = t;
  }
  if (isObj(v.prefs)) out.prefs = prefsOf(v.prefs);
  if (v.mode === 'week' || v.mode === 'exams') out.mode = v.mode;
  if (isObj(v.weekOne)) out.weekOne = Object.fromEntries(Object.entries(v.weekOne).filter((e): e is [string, string] => /^\d+-[1-4]$/.test(e[0]) && typeof e[1] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e[1])));
  if (isObj(v.week)) out.week = Object.fromEntries(Object.entries(v.week).filter((e): e is [string, string] => /^\d+-[1-4]$/.test(e[0]) && typeof e[1] === 'string'));
  if (v.showPast === true) out.showPast = true;
  if (v.flip === true) out.flip = true;
  return out;
};

export const readTimetable = () => normalizeTimetable(storage.readJSON<unknown>(TIMETABLE_KEY, null));
export const writeTimetable = (s: TimetableState) => { storage.writeJSON(TIMETABLE_KEY, s); };

/** One change to a mod's choices in a term, saved at once. */
export const updateChoice = (s: TimetableState, term: string, code: string, fn: (c: ModChoice) => ModChoice): TimetableState => ({
  ...s, terms: { ...s.terms, [term]: { ...s.terms[term], [code]: fn(s.terms[term]?.[code] ?? {}) } },
});

/** A mod's choices dropped from a term (it left the plan there). */
export const dropChoice = (s: TimetableState, term: string, code: string): TimetableState => {
  const t = { ...s.terms[term] };
  delete t[code];
  return { ...s, terms: { ...s.terms, [term]: t } };
};

const minute = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 24 * 60 ? x : undefined);
const weekday = (x: unknown) => typeof x === 'number' && Number.isInteger(x) && x >= -1 && x <= 6;
/** The saved criteria, each kept only when it is well formed. */
const prefsOf = (p: Record<string, unknown>): ArrangePrefs => {
  const out: ArrangePrefs = {};
  const earliest = minute(p.earliest) ?? (p.noEarly === true ? 9 * 60 : undefined);
  if (earliest !== undefined) out.earliest = earliest;
  const latest = minute(p.latest);
  if (latest !== undefined) out.latest = latest;
  if (Array.isArray(p.daysOff)) { const d = [...new Set(p.daysOff.filter((x) => weekday(x) && x >= 0))] as number[]; if (d.length) out.daysOff = d.sort(); }
  if (p.freeDay === true) out.freeDay = true;
  if (Array.isArray(p.keepFree)) {
    const k = p.keepFree.filter(isObj).flatMap((f) => (weekday(f.day) && minute(f.start) !== undefined && minute(f.end) !== undefined
      ? [{ day: f.day as number, start: f.start as number, end: f.end as number }] : []));
    if (k.length) out.keepFree = k;
  }
  if (typeof p.maxPerDay === 'number' && p.maxPerDay > 0 && p.maxPerDay <= 24) out.maxPerDay = p.maxPerDay;
  if (p.fewerDays === true) out.fewerDays = true;
  if (p.compact === true) out.compact = true;
  const f = isObj(p.freeTime) ? p.freeTime : null;
  if (f && minute(f.start) !== undefined && minute(f.end) !== undefined && typeof f.minutes === 'number' && f.minutes > 0 && f.minutes <= 24 * 60)
    out.freeTime = { start: f.start as number, end: f.end as number, minutes: f.minutes };
  if (typeof p.maxRun === 'number' && p.maxRun > 0 && p.maxRun <= 24) out.maxRun = p.maxRun;
  const rec = strings(p.recorded)?.filter((x) => /^[^|]+\|.+$/.test(x));
  if (rec?.length) out.recorded = [...new Set(rec)];
  return out;
};
