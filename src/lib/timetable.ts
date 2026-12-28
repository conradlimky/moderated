/**
 * The Timetable's rules, as pure functions: lessons from NUSMods' timetable data, classes (all the
 * sessions of one class number go together), the class chosen for each lesson type, weeks, clashes,
 * exam clashes, contact hours and the grid's shape.
 *
 * The edge cases follow NUSMods (github.com/nusmodifications/nusmods, MIT licence): a lesson's
 * weeks are either week numbers or a date range, one class is taken per lesson type, and two
 * sessions clash only when their times overlap in at least one week they share. No NUSMods code is
 * copied here.
 */
import { CALENDARS, termWeeks, usualWeekOne, weeksFor, type Week } from './calendar';

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/** NUSMods' week range: lessons from `start` to `end` (dates), every `weekInterval` weeks, or only on
 * the listed weeks of that range (week 1 is the week of `start`). */
export interface WeekRange { start: string; end: string; weekInterval?: number; weeks?: number[] }
export interface RawLesson {
  classNo: string; lessonType: string; day: string; startTime: string; endTime: string;
  weeks: number[] | WeekRange; venue?: string; size?: number;
}
export interface RawSemester { semester: number; timetable?: RawLesson[]; examDate?: string; examDuration?: number }

/** When a lesson runs: teaching-week numbers, or the dates of a range. */
export type Weeks = { numbers: number[] } | { dates: string[] };

export interface Lesson {
  code: string; lessonType: string; classNo: string;
  /** 0 = Monday … 6 = Sunday */
  day: number;
  /** minutes after midnight */
  start: number; end: number;
  weeks: Weeks; venue: string;
  /** the code the lesson is listed under when it isn't the module's own: a section (ACC1701B), or
   * another module of its family (NTW2041 for NTW2035) */
  variant?: string;
}

/** The day of an own lesson time that meets every weekday, Monday to Friday. */
export const EVERY_DAY = 7;
/** A module's lessons from the times the student entered: each meets every teaching week (W1–W13),
 * one class per kind of lesson; an every-day time meets Monday to Friday. A time whose end is not
 * after its start is left out, and the same lesson at the same time counts once. */
export const ownLessons = (code: string, own: { type: string; day: number; start: number; end: number; venue?: string; weeks?: number[] }[] = []): Lesson[] => {
  const seen = new Set<string>();
  return own
    .filter((l) => l.end > l.start && l.weeks?.length !== 0)
    .flatMap((l) => (l.day === EVERY_DAY ? [0, 1, 2, 3, 4] : [l.day]).map((day) => ({
      code, lessonType: l.type.trim() || 'Lesson', classNo: '1', day, start: l.start, end: l.end,
      weeks: { numbers: l.weeks ?? Array.from({ length: 13 }, (_, i) => i + 1) }, venue: l.venue ?? '',
    })))
    .filter((l) => { const k = `${l.lessonType}|${l.day}|${l.start}|${l.end}|${l.weeks.numbers}`; return !seen.has(k) && !!seen.add(k); });
};
/** A module's lessons in a term: the times the student entered, if any, else NUSMods's. */
export const moduleLessons = (code: string, own: Parameters<typeof ownLessons>[1], nusmods: () => Lesson[]) => (own?.length ? ownLessons(code, own) : nusmods());

/** "1430" → 870 */
export const minutes = (hhmm: string) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(2, 4);

const DAY_MS = 864e5;
const addDays = (iso: string, n: number) => new Date(Date.parse(iso.slice(0, 10) + 'T00:00:00Z') + n * DAY_MS).toISOString().slice(0, 10);

export const weeksOf = (w: RawLesson['weeks']): Weeks => {
  if (Array.isArray(w)) return { numbers: [...new Set(w)].sort((a, b) => a - b) };
  const start = w.start.slice(0, 10), end = w.end.slice(0, 10);
  if (w.weeks?.length) return { dates: w.weeks.map((n) => addDays(start, (n - 1) * 7)).filter((d) => d <= end) };
  const dates: string[] = [], step = 7 * Math.max(1, w.weekInterval ?? 1);
  for (let d = start, i = 0; d <= end && i < 60; d = addDays(d, step), i++) dates.push(d);
  return { dates };
};

/** Whether two lessons share a week. Week numbers and dates can't be compared without the
 * semester's calendar, so a lesson of each kind is taken to share one: a clash is never missed. */
export const shareWeek = (a: Weeks, b: Weeks): boolean => {
  if ('numbers' in a && 'numbers' in b) return a.numbers.some((n) => b.numbers.includes(n));
  if ('dates' in a && 'dates' in b) return a.dates.some((d) => b.dates.includes(d));
  return true;
};

/** A semester's lessons for one mod. Lessons on a day NUSMods doesn't name are left out. */
export const lessonsOf = (code: string, sem: RawSemester | undefined, variant?: string): Lesson[] => (sem?.timetable ?? [])
  .map((l) => ({ l, day: DAYS.indexOf(l.day as (typeof DAYS)[number]) }))
  .filter(({ l, day }) => day >= 0 && /^\d{4}$/.test(l.startTime) && /^\d{4}$/.test(l.endTime))
  .map(({ l, day }) => ({
    code, lessonType: l.lessonType, classNo: l.classNo, day,
    start: minutes(l.startTime), end: minutes(l.endTime), weeks: weeksOf(l.weeks), venue: l.venue ?? '', ...(variant && variant !== code ? { variant } : {}),
  }));

/** The order lesson types are listed in: the big ones first, then NUSMods' order. */
const TYPE_ORDER = ['Lecture', 'Sectional Teaching', 'Seminar-Style Module Class', 'Packaged Lecture', 'Recitation', 'Tutorial', // check-terms: NUSMods
  'Packaged Tutorial', 'Laboratory', 'Workshop', 'Design Lecture', 'Tutorial Type 2', 'Tutorial Type 3', 'Mini-Project'];
const typeRank = (t: string) => { const i = TYPE_ORDER.indexOf(t); return i < 0 ? TYPE_ORDER.length : i; };
const natural = new Intl.Collator('en', { numeric: true }).compare;

/** NUSMods' short names for lesson types. */
const TYPE_SHORT: Record<string, string> = {
  Lecture: 'LEC', 'Sectional Teaching': 'SEC', 'Seminar-Style Module Class': 'SEM', 'Packaged Lecture': 'PLEC', // check-terms: NUSMods
  Recitation: 'REC', Tutorial: 'TUT', 'Packaged Tutorial': 'PTUT', Laboratory: 'LAB', Workshop: 'WS',
  'Design Lecture': 'DLEC', 'Tutorial Type 2': 'TUT2', 'Tutorial Type 3': 'TUT3', 'Mini-Project': 'PROJ',
};
export const typeShort = (t: string) => TYPE_SHORT[t] ?? t.split(/\s+/).map((w) => w[0]).join('').toUpperCase();

/** Lesson type → class number → its sessions, in display order. */
export const classesOf = (lessons: Lesson[]): Map<string, Map<string, Lesson[]>> => {
  const out = new Map<string, Map<string, Lesson[]>>();
  const types = [...new Set(lessons.map((l) => l.lessonType))].sort((a, b) => typeRank(a) - typeRank(b) || a.localeCompare(b));
  for (const t of types) {
    const byClass = new Map<string, Lesson[]>();
    for (const no of [...new Set(lessons.filter((l) => l.lessonType === t).map((l) => l.classNo))].sort(natural)) {
      byClass.set(no, lessons.filter((l) => l.lessonType === t && l.classNo === no).sort((a, b) => a.day - b.day || a.start - b.start));
    }
    out.set(t, byClass);
  }
  return out;
};

/** The class taken for each lesson type: the saved one while it still exists, else the first. */
export const resolveChoice = (lessons: Lesson[], saved: Record<string, string> = {}): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [t, byClass] of classesOf(lessons)) out[t] = byClass.has(saved[t]) ? saved[t] : [...byClass.keys()][0];
  return out;
};

export const chosenLessons = (lessons: Lesson[], choice: Record<string, string>) =>
  lessons.filter((l) => choice[l.lessonType] === l.classNo);

export const overlaps = (a: Lesson, b: Lesson) => a.day === b.day && a.start < b.end && b.start < a.end && shareWeek(a.weeks, b.weeks);

/** Every pair of sessions that clash (each pair once). */
export const clashes = (lessons: Lesson[]): [Lesson, Lesson][] => {
  const out: [Lesson, Lesson][] = [];
  for (let i = 0; i < lessons.length; i++) for (let j = i + 1; j < lessons.length; j++) {
    if (overlaps(lessons[i], lessons[j])) out.push([lessons[i], lessons[j]]);
  }
  return out;
};

export interface Exam { code: string; date: string; duration: number }
/** Exams that overlap in time (each pair once). */
export const examClashes = (exams: Exam[]): [Exam, Exam][] => {
  const out: [Exam, Exam][] = [];
  const span = (e: Exam) => { const s = Date.parse(e.date); return [s, s + e.duration * 6e4] as const; };
  for (let i = 0; i < exams.length; i++) for (let j = i + 1; j < exams.length; j++) {
    const [a0, a1] = span(exams[i]), [b0, b1] = span(exams[j]);
    if (a0 < b1 && b0 < a1) out.push([exams[i], exams[j]]);
  }
  return out;
};

/** Hours of class in a week the student attends every chosen session. */
export const contactHours = (lessons: Lesson[]) => lessons.reduce((n, l) => n + (l.end - l.start), 0) / 60;

/** The grid: Monday to Friday, 8am to 10pm, wider only when a lesson needs it (Saturday, an early
 * or late class). Hours are whole. */
export const gridShape = (lessons: Lesson[]) => {
  const last = Math.max(4, ...lessons.map((l) => l.day));
  return {
    days: Array.from({ length: last + 1 }, (_, i) => i),
    from: Math.min(8, ...lessons.map((l) => Math.floor(l.start / 60))),
    to: Math.max(22, ...lessons.map((l) => Math.ceil(l.end / 60))),
  };
};

/** Side-by-side places for one day's lessons: overlapping lessons share the width, each in a lane. */
export const lanes = <T extends { start: number; end: number }>(items: T[]): { item: T; lane: number; of: number }[] => {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: { item: T; lane: number; of: number }[] = [];
  let group: { item: T; lane: number; of: number }[] = [], groupEnd = -1;
  const close = () => { const of = Math.max(1, ...group.map((g) => g.lane + 1)); for (const g of group) g.of = of; out.push(...group); group = []; };
  for (const item of sorted) {
    if (item.start >= groupEnd) { close(); groupEnd = -1; }
    const busy = new Set(group.filter((g) => g.item.end > item.start).map((g) => g.lane));
    let lane = 0;
    while (busy.has(lane)) lane++;
    group.push({ item, lane, of: 1 });
    groupEnd = Math.max(groupEnd, item.end);
  }
  close();
  return out;
};

/** "10:00", "14:30" */
export const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** "Weeks 1–6, 8–13", or the dates of a range ("11 Aug – 17 Nov"). */
export const weeksLabel = (w: Weeks): string => {
  if ('dates' in w) {
    if (!w.dates.length) return '';
    const f = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-SG', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    return w.dates.length === 1 ? f(w.dates[0]) : `${f(w.dates[0])} – ${f(w.dates[w.dates.length - 1])}`;
  }
  const runs: string[] = [];
  for (let i = 0; i < w.numbers.length; i++) {
    let j = i;
    while (j + 1 < w.numbers.length && w.numbers[j + 1] === w.numbers[j] + 1) j++;
    runs.push(i === j ? `${w.numbers[i]}` : `${w.numbers[i]}–${w.numbers[j]}`);
    i = j;
  }
  return `${w.numbers.length === 1 ? 'Week' : 'Weeks'} ${runs.join(', ')}`;
};

/** An exam's time in Singapore: "Wed 26 Nov, 1:00 pm · 2 h". */
export const examLabel = (e: { date: string; duration: number }) => {
  const d = new Date(e.date);
  const day = d.toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Singapore' });
  const time = d.toLocaleTimeString('en-SG', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Singapore' });
  const h = e.duration / 60;
  return `${day}, ${time} · ${Number.isInteger(h) ? h : h.toFixed(1)} h`;
};

/** How many colours the shared palette has (tokens.css `--mod-0` … `--mod-7`). */
export const PALETTE_SIZE = 8;

/** A colour for each mod: the one it already has, else the first the term isn't using yet, so a
 * mod keeps its colour when others come and go. */
export const assignColours = (codes: string[], saved: Record<string, number | undefined>): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const c of codes) if (saved[c] !== undefined) out[c] = saved[c]!;
  for (const c of codes) {
    if (out[c] !== undefined) continue;
    const used = Object.values(out);
    let i = 0;
    while (used.includes(i) && i < PALETTE_SIZE) i++;
    out[c] = i < PALETTE_SIZE ? i : used.length % PALETTE_SIZE;
  }
  return out;
};

/** A term of the plan, by year of study: "2-1" is Year 2 Semester 1 (3 and 4 are the special terms). */
export const termKey = (year: number, sem: number) => `${year}-${sem}`;
export const parseTerm = (key: string) => { const [y, s] = key.split('-').map(Number); return { year: y, sem: s }; };
export const termName = (year: number, sem: number) => `Y${year}${sem <= 2 ? `S${sem}` : sem === 3 ? 'ST1' : 'ST2'}`;
/** The academic year a year of study falls in, counted from the matriculation year ("2025-2026"). */
export const acadYearOf = (year: number, matric: string) => { const a = +matric.slice(0, 4) + year - 1; return `${a}-${a + 1}`; };

// ── Dragging a lesson ──────────────────────────────────────────────────────────────────────

const weekMinute = (l: { day: number; start: number }) => l.day * 1440 + l.start;
const classesByNo = (ls: Lesson[], type: string) => {
  const by = new Map<string, Lesson[]>();
  for (const l of ls) if (l.lessonType === type) by.set(l.classNo, [...(by.get(l.classNo) ?? []), l]);
  return [...by];
};
const nearest = (ls: Lesson[], at: number) => Math.min(...ls.map((l) => Math.abs(weekMinute(l) - at)));

/** What a variant of a module is: one of its sections, or another module of its family (with that
 * module's section, when it has sections). */
export interface Variant { module: string; section?: string }

/** The classes a module takes in a variant once one lesson type's class is chosen there: the other
 * lesson types take the classes nearest the ones it had. */
export const variantClasses = (ls: Lesson[], type: string, classNo: string, had: Lesson[]): Record<string, string> => {
  const classes: Record<string, string> = { [type]: classNo };
  for (const t of new Set(ls.map((l) => l.lessonType))) {
    if (t === type) continue;
    const was = had.filter((l) => l.lessonType === t);
    const options = classesByNo(ls, t).map(([no, cls]) => ({ no, d: was.length ? Math.min(...was.map((h) => nearest(cls, weekMinute(h)))) : 0 }));
    classes[t] = options.reduce((a, b) => (b.d < a.d ? b : a)).no;
  }
  return classes;
};

/**
 * Where a lesson dropped at (day, minute) goes: the class of the same lesson type whose lesson starts
 * nearest that time in the week, from any of the module's variants (its sections ACC1701A, B…; the
 * other modules of its family; a module with neither has one, its own code). In another variant, the
 * module's other lesson types take the classes nearest the ones they had. Ties keep the variant,
 * then the class, it has.
 */
export const dropClass = (
  bySection: Record<string, Lesson[]>,
  now: { section: string; classes: Record<string, string>; lessons: Lesson[] },
  type: string, day: number, minute: number,
): { section: string; classes: Record<string, string> } | null => {
  const at = day * 1440 + minute;
  let best: { section: string; classNo: string; d: number; rank: number } | null = null;
  for (const [section, ls] of Object.entries(bySection)) {
    for (const [classNo, cls] of classesByNo(ls, type)) {
      const d = nearest(cls, at), rank = Number(section !== now.section) * 2 + Number(classNo !== now.classes[type]);
      if (!best || d < best.d || (d === best.d && rank < best.rank)) best = { section, classNo, d, rank };
    }
  }
  if (!best) return null;
  if (best.section === now.section) return { section: best.section, classes: { ...now.classes, [type]: best.classNo } };
  return { section: best.section, classes: variantClasses(bySection[best.section], type, best.classNo, now.lessons) };
};

// ── Generate Timetable ──────────────────────────────────────────────────────────────────────

/** A time to keep free: on one weekday (0 = Monday), or every day (-1), from `start` to `end` (minutes). */
export interface FreeTime { day: number; start: number; end: number }
/** What the student asks of a generated timetable. No clashes always comes first: these are met as
 * far as they can be without one. */
export interface ArrangeGoals {
  /** no lessons starting before this (minutes after midnight) */
  earliest?: number;
  /** no lessons ending after this */
  latest?: number;
  /** these weekdays free (0 = Monday) */
  daysOff?: number[];
  /** any one weekday (Monday to Friday) free */
  freeDay?: boolean;
  /** times kept free */
  keepFree?: FreeTime[];
  /** at most this many hours of class a day */
  maxPerDay?: number;
  /** as few days with lessons as can be */
  fewerDays?: boolean;
  /** each day's lessons close together: no gap over two hours */
  compact?: boolean;
  /** every day with lessons keeps `minutes` free in one stretch between `start` and `end` */
  freeTime?: { start: number; end: number; minutes: number };
  /** at most this many hours of class in a row */
  maxRun?: number;
  /** lesson types watched recorded (`CS2040S|Lecture`): like an online lesson, held to no time */
  recorded?: string[];
}
export interface ArrangeResult {
  /** mod → lesson type → class number, for every mod given */
  choice: Record<string, Record<string, string>>;
  /** mod → the section taken, for mods given with sections */
  section: Record<string, string>;
  /** what changed */
  moves: { code: string; type: string; from: string; to: string }[];
  /** clashing pairs left: only those no arrangement avoids */
  clashes: number;
  /** lessons outside the times asked for (before the earliest, after the latest, in a time kept free) */
  outside: number;
  /** the first weekday without lessons, or null */
  freeDay: number | null;
  /** the arrangement by its sections and lesson times (classes at the same times count as one) */
  key: string;
  /** what it costs in the student's criteria, before gaps, days and changes: a later arrangement
   * is only offered when it is as good as the first */
  tier: number;
}
export interface ArrangeOptions {
  /** search steps at most (the best found so far is kept) */
  budget?: number;
  /** arrangements already shown (their `key`s), not to be found again */
  exclude?: ReadonlySet<string>;
  /** the worst `tier` to accept */
  maxTier?: number;
  /** mods taught in sections (ACC1701A, B…): every section's lessons, by section code */
  sections?: Record<string, Record<string, Lesson[]>>;
}

// Costs, most important first: a lesson on a day kept free, a lesson outside the times asked for,
// an hour over the day's most, a day on campus, an hour of gaps, and last a class changed.
const COST = { dayOff: 1e5, outside: 1e3, overHour: 1e3, day: 30, gapHour: 10, move: 1, clash: 1e9 };

/** A lesson held to no time on campus: online (an E-Learn or E-Hybrid venue) or watched recorded.
 * It still can't clash, but no criterion about days or times counts it. */
const isOnline = (l: Lesson, g: ArrangeGoals) => /^E-(Learn|Hybrid)/i.test(l.venue) || !!g.recorded?.includes(`${l.code}|${l.lessonType}`);
/** The lessons that tie the student to a time, day by day. */
const byDay = (ls: Lesson[], g: ArrangeGoals) => {
  const days: Lesson[][] = Array.from({ length: 7 }, () => []);
  for (const l of ls) if (!isOnline(l, g)) days[l.day].push(l);
  return days.map((d) => d.sort((a, b) => a.start - b.start));
};
/** A day's lessons as runs of back-to-back time: [start, end] each. */
const runsOf = (day: Lesson[]) => {
  const runs: [number, number][] = [];
  for (const l of day) { const last = runs[runs.length - 1]; if (last && l.start <= last[1]) last[1] = Math.max(last[1], l.end); else runs.push([l.start, l.end]); }
  return runs;
};
/** The longest free stretch between `start` and `end` on a day with these runs. */
const longestFree = (runs: [number, number][], start: number, end: number) => {
  let best = 0, from = start;
  for (const [a, b] of runs) { if (b <= start) continue; if (a >= end) break; best = Math.max(best, a - from); from = Math.max(from, b); }
  return Math.max(best, end - from);
};
const freeTimeHit = (l: Lesson, f: FreeTime) => (f.day < 0 || f.day === l.day) && l.start < f.end && f.start < l.end;
/** A lesson that goes against the student's criteria: on a day off, before the earliest time, after
 * the latest, or in a time kept free. */
export const breaksGoals = (l: Lesson, g: ArrangeGoals) => isOutside(l, g) || (!isOnline(l, g) && !!g.daysOff?.includes(l.day));
const isOutside = (l: Lesson, g: ArrangeGoals) => !isOnline(l, g) && ((g.earliest !== undefined && l.start < g.earliest) || (g.latest !== undefined && l.end > g.latest)
  || !!g.keepFree?.some((f) => freeTimeHit(l, f)));

/** Gaps of up to two hours are fine: only the time past that counts. */
const GAP_OK = 120;
const firstFreeWeekday = (lessons: Lesson[], g: ArrangeGoals) => { const days = byDay(lessons, g); return [0, 1, 2, 3, 4].find((d) => !days[d].length) ?? null; };
const sameTimes = (ls: Lesson[]) => ls.map((l) => `${l.day}.${l.start}.${l.end}.${JSON.stringify(l.weeks)}`).sort().join('|');
/** Costs that need the whole week, from the lessons tied to a time: hours over the day's most or
 * over the most in a row, a day without its free time, and (`all`) days used and long gaps. */
const weekCost = (ls: Lesson[], g: ArrangeGoals, all = true) => {
  let c = 0;
  for (const day of byDay(ls, g)) {
    if (!day.length) continue;
    const runs = runsOf(day);
    const h = day.reduce((n, l) => n + (l.end - l.start), 0) / 60;
    if (g.maxPerDay && h > g.maxPerDay) c += Math.ceil(h - g.maxPerDay) * COST.overHour;
    if (g.maxRun) for (const [a, b] of runs) if ((b - a) / 60 > g.maxRun) c += Math.ceil((b - a) / 60 - g.maxRun) * COST.overHour;
    if (g.freeTime && longestFree(runs, g.freeTime.start, g.freeTime.end) < g.freeTime.minutes) c += COST.overHour;
    if (all && g.fewerDays) c += COST.day;
    if (all && g.compact) for (let i = 1; i < runs.length; i++) c += Math.round((Math.max(0, runs[i][0] - runs[i - 1][1] - GAP_OK) / 60) * COST.gapHour);
  }
  return c;
};

interface Opt { slot: number; classNo: string; lessons: Lesson[]; times: string; cost: number; move: number }
interface Slot { code: string; type: string; now: string; opts: number[] }

/**
 * Generate Timetable: picks a section (for mods taught in sections) and a class for every lesson
 * type that isn't locked, so that nothing clashes, then meets the student's criteria as far as it
 * can. Locked lesson types (and types with one class) keep their class; a mod with a locked lesson
 * keeps its section. Lessons always keep their own times.
 *
 * No clashes is a rule, not a cost: a constraint search where taking a class rules out every
 * class that clashes with it, a branch ends as soon as a lesson type has no class left, and the
 * lesson type with the fewest classes left goes next. Among clash-free timetables, the cheapest by
 * the criteria wins (branch and bound). Only when no clash-free timetable exists is the one with
 * the fewest clashes given. Returns null when every arrangement within `maxTier` is in `exclude`.
 */
export const arrange = (
  mods: Record<string, Lesson[]>, current: Record<string, Record<string, string>>, locked: Record<string, string[]>,
  goals: ArrangeGoals = {}, { budget = 200_000, exclude = new Set(), maxTier = Infinity, sections = {} }: ArrangeOptions = {},
): ArrangeResult | null => {
  // each mod's choices of section: the one it has first; a mod with a locked lesson keeps its own
  const codes = Object.keys(mods);
  const variants = codes.map((code) => {
    const all = sections[code];
    if (!all || locked[code]?.length) return [{ section: '', lessons: mods[code] }];
    const own = Object.keys(all).find((k) => all[k] === mods[code] || sameTimes(all[k]) === sameTimes(mods[code]));
    return Object.keys(all).sort((a, b) => +(b === own) - +(a === own) || a.localeCompare(b)).map((k) => ({ section: k, lessons: all[k] }));
  });
  // every combination of sections (most mods have one), the student's own first
  let combos: number[][] = [[]];
  for (const v of variants) combos = combos.flatMap((c) => v.map((_, i) => [...c, i])).slice(0, 256);

  const frees = goals.freeDay && !goals.daysOff?.length ? [0, 1, 2, 3, 4] : [-1];
  const runs = combos.length * frees.length;
  let best: { total: number; tier: number; key: string; combo: number[]; picks: Map<number, number>; slots: Slot[]; opts: Opt[]; hard: boolean } | null = null;

  for (const hard of [true, false]) {
    for (const combo of combos) for (const free of frees) {
      const daysOff = new Set([...(goals.daysOff ?? []), ...(free >= 0 ? [free] : [])]);
      const lessonCost = (ls: Lesson[]) => ls.reduce((c, l) => c + (daysOff.has(l.day) && !isOnline(l, goals) ? COST.dayOff : 0) + (isOutside(l, goals) ? COST.outside : 0), 0);
      const fixed: Lesson[] = [];
      const slots: Slot[] = [];
      const opts: Opt[] = [];
      codes.forEach((code, mi) => {
        const lessons = variants[mi][combo[mi]].lessons;
        const now = resolveChoice(lessons, current[code]);
        for (const [type, byClass] of classesOf(lessons)) {
          if (byClass.size === 1 || locked[code]?.includes(type)) { fixed.push(...byClass.get(now[type])!); continue; }
          const slot: Slot = { code, type, now: now[type], opts: [] };
          const seen = new Set<string>();
          // the class the student has comes first, so it stands for any class at the same times
          for (const [classNo, ls] of [...byClass].sort(([a], [b]) => +(b === now[type]) - +(a === now[type]))) {
            const times = sameTimes(ls);
            if (seen.has(times)) continue;
            seen.add(times);
            slot.opts.push(opts.length);
            opts.push({ slot: slots.length, classNo, lessons: ls, times, cost: lessonCost(ls), move: classNo === now[type] ? 0 : COST.move });
          }
          slots.push(slot);
        }
      });
      // which options clash with each other, and with the lessons that can't move
      const conflicts = opts.map(() => [] as number[]);
      for (let i = 0; i < opts.length; i++) for (let j = i + 1; j < opts.length; j++) {
        if (opts[i].slot !== opts[j].slot && opts[i].lessons.some((a) => opts[j].lessons.some((b) => overlaps(a, b)))) { conflicts[i].push(j); conflicts[j].push(i); }
      }
      const withFixed = opts.map((o) => o.lessons.reduce((n, a) => n + fixed.filter((b) => overlaps(a, b)).length, 0));
      // clashes among lessons that can't move still count: another section may avoid them
      const fixedCost = lessonCost(fixed);
      const fixedClashes = clashes(fixed).length * COST.clash;
      const sectionKey = codes.map((c, mi) => variants[mi][combo[mi]].section).join(',');
      const keyOf = (picks: Map<number, number>) => `${sectionKey}\n${slots.map((s, i) => `${s.code} ${s.type} ${opts[picks.get(i)!].times}`).join('\n')}`;

      // forward checking: `dead[o]` counts the chosen classes that rule option o out
      const dead = new Int32Array(opts.length);
      opts.forEach((o, i) => { if (hard && withFixed[i]) dead[i] = 1; });
      const alive = (s: Slot) => s.opts.filter((o) => !dead[o]);
      const picks = new Map<number, number>();
      let left = Math.ceil(budget / runs);
      const go = (spent: number, tier: number) => {
        if (left-- <= 0) return;
        const open = slots.map((s, i) => i).filter((i) => !picks.has(i));
        if (!open.length) {
          const chosen = [...fixed, ...[...picks.values()].flatMap((o) => opts[o].lessons)];
          const total = spent + weekCost(chosen, goals);
          const t = tier + weekCost(chosen, goals, false);
          if (t > maxTier || total >= (best?.total ?? Infinity)) return;
          const key = keyOf(picks);
          if (!exclude.has(key)) best = { total, tier: t, key, combo, picks: new Map(picks), slots, opts, hard };
          return;
        }
        // the lesson type with the fewest classes left next; a lesson type with none left ends the branch
        let next = open[0], fewest = Infinity, bound = spent;
        for (const i of open) {
          const a = alive(slots[i]);
          if (!a.length) return;
          if (a.length < fewest) { fewest = a.length; next = i; }
          bound += Math.min(...a.map((o) => opts[o].cost + opts[o].move));
        }
        if (bound >= (best?.total ?? Infinity) || tier > maxTier) return;
        const clashCost = (o: number) => (hard ? 0 : (withFixed[o] + conflicts[o].filter((x) => [...picks.values()].includes(x)).length) * COST.clash);
        const tries = alive(slots[next]).map((o) => ({ o, c: opts[o].cost + opts[o].move + clashCost(o) })).sort((a, b) => a.c - b.c);
        for (const { o, c } of tries) {
          picks.set(next, o);
          if (hard) for (const x of conflicts[o]) dead[x]++;
          go(spent + c, tier + opts[o].cost);
          if (hard) for (const x of conflicts[o]) dead[x]--;
          picks.delete(next);
        }
      };
      go(fixedCost + fixedClashes, fixedCost);
    }
    // a clash-free timetable was found: the fallback with clashes is not needed
    if (best) break;
  }
  if (!best) return null;
  const found = best as NonNullable<typeof best>;

  const choice: Record<string, Record<string, string>> = {};
  const section: Record<string, string> = {};
  const moves: ArrangeResult['moves'] = [];
  codes.forEach((code, mi) => {
    const v = variants[mi][found.combo[mi]];
    choice[code] = resolveChoice(v.lessons, current[code]);
    if (v.section) section[code] = v.section;
  });
  found.slots.forEach((s, i) => {
    const to = found.opts[found.picks.get(i)!].classNo;
    if (to !== s.now) moves.push({ code: s.code, type: s.type, from: s.now, to });
    choice[s.code][s.type] = to;
  });
  const result = codes.flatMap((code, mi) => chosenLessons(variants[mi][found.combo[mi]].lessons, choice[code]));
  return {
    choice, section, moves, clashes: clashes(result).length,
    outside: result.filter((l) => isOutside(l, goals)).length, freeDay: firstFreeWeekday(result, goals),
    key: found.key, tier: found.tier,
  };
};

// ── Calendar export ─────────────────────────────────────────────────────────────────────────

/** The Monday of week 1 of a term, from NUS's calendar for that year; an estimate when the app built
 * that year's calendar by NUS's usual pattern (or has none at all). */
export const termStart = (ay: string, sem: number): { date: string; estimate: boolean } => {
  const cal = CALENDARS[ay], known = cal && termWeeks(cal, sem).find((w) => w.label === 'W1');
  return known ? { date: known.monday, estimate: !!cal.built } : { date: usualWeekOne(ay, sem), estimate: true };
};
/** A term's weeks ("2026-2027:1") as every tab counts them: NUS's calendar, or the Monday of
 * week 1 the student set in the Timetable, or the usual pattern. A break has no weeks. */
export const termWeeksOf = (matric: string, weekOne: Record<string, string> | undefined) => (t: string): Week[] => {
  const [ay, s] = t.split(':');
  if (!/^[1-4]$/.test(s)) return [];
  const sem = +s, year = +ay.slice(0, 4) - +matric.slice(0, 4) + 1;
  return weeksFor(ay, sem, weekOne?.[termKey(year, sem)] ?? termStart(ay, sem).date);
};
/** The date a lesson falls on in a teaching week. Semesters have a recess week after week 6;
 * special terms don't. */
export const lessonDate = (weekOne: string, sem: number, week: number, day: number) =>
  addDays(weekOne, (week - 1 + (sem <= 2 && week > 6 ? 1 : 0)) * 7 + day);
/** Every date a lesson meets on. */
export const lessonDates = (l: Lesson, weekOne: string, sem: number) =>
  'numbers' in l.weeks ? l.weeks.numbers.map((w) => lessonDate(weekOne, sem, w, l.day)) : l.weeks.dates;

const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** Lines over 75 characters continue on the next line, after a space (RFC 5545). */
const fold = (line: string): string => {
  const parts: string[] = [];
  for (let i = 0; i < line.length;) {
    let end = i + (i ? 74 : 75);
    if (/[\uD800-\uDBFF]/.test(line[end - 1] ?? '') && end < line.length) end -= 1; // an emoji stays whole
    parts.push(line.slice(i, end));
    i = end;
  }
  return parts.join('\r\n ');
};
/** Singapore time (UTC+8, no daylight saving) to an iCalendar UTC stamp. */
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const sgt = (date: string, min: number) => Date.parse(`${date}T00:00:00+08:00`) + min * 60_000;

/** `section`: the lettered section the lessons come from (NGN2001F), named in each lesson's title. */
export interface IcsMod { code: string; section?: string; title: string; lessons: Lesson[]; exam?: { date: string; duration: number } }
/** Any other event on a date (a commitment's), times in minutes after midnight, Singapore time. */
export interface IcsEvent { uid: string; /** the same for every date, and when the time moves */ id?: string; date: string; start: number; end: number; summary: string; location?: string; description?: string }
/** An iCalendar file: one event for each meeting of each chosen lesson, each exam, and each other event.
 * Give the term ("2026-2027:1") only when nothing in it is missing: Dateline removes what isn't in the file. */
export const toIcs = (mods: IcsMod[], weekOne: string, sem: number, now = Date.now(), others: IcsEvent[] = [], term?: string): string => {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Moderated//Timetable//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  if (term) lines.push(`X-WR-CALNAME:Moderated ${term.split(':')[0]} ${['S1', 'S2', 'ST1', 'ST2'][+term.split(':')[1] - 1]}`, 'X-WR-TIMEZONE:Asia/Singapore', `X-MODERATED-TERM:${term}`, `LAST-MODIFIED:${stamp(now)}`);
  const event = (uid: string, id: string, start: number, end: number, summary: string, location: string, description: string) => lines.push(
    'BEGIN:VEVENT', `UID:${uid}@moderated`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${icsText(summary)}`, ...(location ? [`LOCATION:${icsText(location)}`] : []), `DESCRIPTION:${icsText(description)}`, `X-MODERATED-ID:${icsText(id)}`, 'END:VEVENT');
  for (const m of mods) {
    for (const l of m.lessons) for (const date of lessonDates(l, weekOne, sem)) {
      event(`${m.code}-${l.lessonType}-${l.classNo}-${date}-${l.start}`.replace(/\s+/g, ''), `${m.code} ${l.lessonType}`, sgt(date, l.start), sgt(date, l.end),
        `${m.section ?? m.code} ${l.lessonType} ${l.classNo}`, l.venue, m.title);
    }
    if (m.exam) {
      const start = Date.parse(m.exam.date);
      event(`${m.code}-exam-${m.exam.date.slice(0, 10)}`, `${m.code} exam`, start, start + m.exam.duration * 60_000, `${m.code} Exam`, '', m.title);
    }
  }
  for (const o of others) event(o.uid, o.id ?? o.uid, sgt(o.date, o.start), sgt(o.date, o.end), o.summary, o.location ?? '', o.description ?? '');
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
};

/** The exams in date order, each with the exams it clashes with. */
export const examSchedule = (exams: Exam[]) => {
  const pairs = examClashes(exams);
  return [...exams].sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.code.localeCompare(b.code))
    .map((e) => ({ ...e, clashesWith: pairs.flatMap(([a, b]) => (a === e ? [b.code] : b === e ? [a.code] : [])) }));
};
