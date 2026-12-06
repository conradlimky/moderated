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
import { CALENDARS, termWeeks } from './calendar';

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
}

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
export const lessonsOf = (code: string, sem: RawSemester | undefined): Lesson[] => (sem?.timetable ?? [])
  .map((l) => ({ l, day: DAYS.indexOf(l.day as (typeof DAYS)[number]) }))
  .filter(({ l, day }) => day >= 0 && /^\d{4}$/.test(l.startTime) && /^\d{4}$/.test(l.endTime))
  .map(({ l, day }) => ({
    code, lessonType: l.lessonType, classNo: l.classNo, day,
    start: minutes(l.startTime), end: minutes(l.endTime), weeks: weeksOf(l.weeks), venue: l.venue ?? '',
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

// ── Auto-arrange ────────────────────────────────────────────────────────────────────────────

/** What Auto-arrange tries for, most important first after "no clashes". */
export interface ArrangeGoals {
  /** keep one weekday (Monday to Friday) free */
  freeDay?: boolean;
  /** no lessons starting before 9am */
  noEarly?: boolean;
  /** keep each day's lessons close together (short gaps) */
  compact?: boolean;
}
export interface ArrangeResult {
  /** mod → lesson type → class number, for every mod given */
  choice: Record<string, Record<string, string>>;
  /** what changed */
  moves: { code: string; type: string; from: string; to: string }[];
  /** clashing pairs left (only when no clash-free set exists) */
  clashes: number;
  /** lessons starting before 9am */
  early: number;
  /** the first weekday without lessons, or null */
  freeDay: number | null;
  /** the arrangement by its lesson times (classes at the same times count as one arrangement) */
  key: string;
  /** what it costs in clashes and preferences, before gaps and changes: a later arrangement is
   * only offered when it is as good as the first */
  tier: number;
}
export interface ArrangeOptions {
  /** search steps at most (the best found so far is kept) */
  budget?: number;
  /** arrangements already shown (their `key`s), not to be found again */
  exclude?: ReadonlySet<string>;
  /** the worst `tier` to accept */
  maxTier?: number;
}

const EARLY = 9 * 60;
// One cost, in order of importance: a clash outweighs everything below it, and so on down to
// moving a class the student had (the least change wins a tie).
const COST = { clash: 1e7, freeDay: 1e5, early: 1e3, gapHour: 10, move: 1 };

/** Minutes of gaps between lessons, day by day. */
const gapMinutes = (lessons: Lesson[]) => {
  let gaps = 0;
  for (let d = 0; d < 7; d++) {
    const day = lessons.filter((l) => l.day === d).sort((a, b) => a.start - b.start);
    let end = day[0]?.end ?? 0;
    for (const l of day.slice(1)) { if (l.start > end) gaps += l.start - end; end = Math.max(end, l.end); }
  }
  return gaps;
};
const firstFreeWeekday = (lessons: Lesson[]) => [0, 1, 2, 3, 4].find((d) => !lessons.some((l) => l.day === d)) ?? null;
const sameTimes = (ls: Lesson[]) => ls.map((l) => `${l.day}.${l.start}.${l.end}.${JSON.stringify(l.weeks)}`).sort().join('|');

/**
 * Picks a class for every lesson type that isn't locked, so that nothing clashes and the goals
 * are met as far as they can be. Locked lesson types (and types with one class) keep their class.
 * A branch-and-bound search: lesson types with the fewest choices first, cheapest classes first,
 * classes at the same times tried once; with "a free day", each weekday is tried as the free one.
 * Returns null when every arrangement within `maxTier` is in `exclude` (or none was reached).
 */
export const arrange = (
  mods: Record<string, Lesson[]>, current: Record<string, Record<string, string>>, locked: Record<string, string[]>,
  goals: ArrangeGoals = {}, { budget = 60_000, exclude = new Set(), maxTier = Infinity }: ArrangeOptions = {},
): ArrangeResult | null => {
  const fixed: Lesson[] = [];
  const choice: Record<string, Record<string, string>> = {};
  const slots: { code: string; type: string; now: string; options: { classNo: string; lessons: Lesson[]; times: string }[] }[] = [];
  for (const [code, lessons] of Object.entries(mods)) {
    const now = resolveChoice(lessons, current[code]);
    choice[code] = { ...now };
    for (const [type, byClass] of classesOf(lessons)) {
      if (byClass.size === 1 || locked[code]?.includes(type)) { fixed.push(...byClass.get(now[type])!); continue; }
      const seen = new Map<string, { classNo: string; lessons: Lesson[]; times: string }>();
      // the class the student has comes first, so it stands for any class at the same times
      for (const [classNo, ls] of [...byClass].sort(([a], [b]) => +(b === now[type]) - +(a === now[type]))) {
        const times = sameTimes(ls);
        if (!seen.has(times)) seen.set(times, { classNo, lessons: ls, times });
      }
      slots.push({ code, type, now: now[type], options: [...seen.values()] });
    }
  }
  slots.sort((a, b) => a.options.length - b.options.length || a.code.localeCompare(b.code) || a.type.localeCompare(b.type));
  const keyOf = (picks: number[]) => slots.map((s, i) => `${s.code} ${s.type} ${s.options[picks[i]].times}`).join('\n');

  const tierCost = (ls: Lesson[], placed: Lesson[], free: number) => {
    let c = 0;
    for (const l of ls) {
      for (const p of placed) if (overlaps(l, p)) c += COST.clash;
      if (goals.noEarly && l.start < EARLY) c += COST.early;
      if (l.day === free) c += COST.freeDay;
    }
    return c;
  };
  const gapCost = (placed: Lesson[]) => (goals.compact ? Math.round((gapMinutes(placed) / 60) * COST.gapHour) : 0);

  let best: { cost: number; tier: number; picks: number[] } | null = null;
  const search = (free: number, steps: number) => {
    const picks: number[] = [];
    let left = steps;
    const fixedTier = fixed.reduce((c, l, i) => c + tierCost([l], fixed.slice(0, i), free), 0);
    const go = (i: number, placed: Lesson[], tier: number, moves: number) => {
      if (tier > maxTier || tier + moves >= (best?.cost ?? Infinity) || left-- <= 0) return;
      if (i === slots.length) {
        const total = tier + moves + gapCost(placed);
        if (total < (best?.cost ?? Infinity) && !exclude.has(keyOf(picks))) best = { cost: total, tier, picks: [...picks] };
        return;
      }
      const s = slots[i];
      const tries = s.options.map((o, k) => ({ k, o, t: tierCost(o.lessons, placed, free), m: o.classNo === s.now ? 0 : COST.move }))
        .sort((a, b) => a.t + a.m - (b.t + b.m));
      for (const { k, o, t, m } of tries) {
        picks[i] = k;
        go(i + 1, placed.concat(o.lessons), tier + t, moves + m);
      }
    };
    go(0, fixed, fixedTier, 0);
  };
  const frees = goals.freeDay ? [0, 1, 2, 3, 4] : [-1];
  for (const d of frees) search(d, Math.ceil(budget / frees.length));
  if (!best) return null;
  const found = best as { cost: number; tier: number; picks: number[] };

  const moves: ArrangeResult['moves'] = [];
  slots.forEach((s, i) => {
    const to = s.options[found.picks[i]].classNo;
    if (to !== s.now) moves.push({ code: s.code, type: s.type, from: s.now, to });
    choice[s.code][s.type] = to;
  });
  const result = Object.entries(mods).flatMap(([code, ls]) => chosenLessons(ls, choice[code]));
  return {
    choice, moves, clashes: clashes(result).length,
    early: result.filter((l) => l.start < EARLY).length, freeDay: firstFreeWeekday(result),
    key: keyOf(found.picks), tier: found.tier,
  };
};

// ── Calendar export ─────────────────────────────────────────────────────────────────────────

/** The `n`th Monday of a month (month 1–12). */
const nthMonday = (year: number, month: number, n: number) => {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return new Date(Date.UTC(year, month - 1, 1 + ((8 - first) % 7) + (n - 1) * 7)).toISOString().slice(0, 10);
};
/** The Monday of week 1 of a term: from NUS's calendar when the app has that year's file
 * (shared/data/calendar), else by rule (Semester 1: 2nd Monday of August; Semester 2: 2nd Monday of January; Special Term 1:
 * 2nd Monday of May; Special Term 2: 4th Monday of June), which is then an estimate. */
export const termStart = (ay: string, sem: number): { date: string; estimate: boolean } => {
  const known = CALENDARS[ay] && termWeeks(CALENDARS[ay], sem).find((w) => w.label === 'W1');
  if (known) return { date: known.monday, estimate: false };
  const y = +ay.slice(0, 4);
  const [year, month, n] = sem === 1 ? [y, 8, 2] : sem === 2 ? [y + 1, 1, 2] : sem === 3 ? [y + 1, 5, 2] : [y + 1, 6, 4];
  return { date: nthMonday(year, month, n), estimate: true };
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
  const parts = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) parts.push(' ' + line.slice(i, i + 74));
  return parts.join('\r\n');
};
/** Singapore time (UTC+8, no daylight saving) to an iCalendar UTC stamp. */
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const sgt = (date: string, min: number) => Date.parse(`${date}T00:00:00+08:00`) + min * 60_000;

export interface IcsMod { code: string; title: string; lessons: Lesson[]; exam?: { date: string; duration: number } }
/** Any other event on a date (a commitment's), times in minutes after midnight, Singapore time. */
export interface IcsEvent { uid: string; date: string; start: number; end: number; summary: string; location?: string; description?: string }
/** An iCalendar file: one event for each meeting of each chosen lesson, each exam, and each other event. */
export const toIcs = (mods: IcsMod[], weekOne: string, sem: number, now = Date.now(), others: IcsEvent[] = []): string => {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Moderated//Timetable//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  const event = (uid: string, start: number, end: number, summary: string, location: string, description: string) => lines.push(
    'BEGIN:VEVENT', `UID:${uid}@moderated`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${icsText(summary)}`, ...(location ? [`LOCATION:${icsText(location)}`] : []), `DESCRIPTION:${icsText(description)}`, 'END:VEVENT');
  for (const m of mods) {
    for (const l of m.lessons) for (const date of lessonDates(l, weekOne, sem)) {
      event(`${m.code}-${l.lessonType}-${l.classNo}-${date}-${l.start}`.replace(/\s+/g, ''), sgt(date, l.start), sgt(date, l.end),
        `${m.code} ${l.lessonType} ${l.classNo}`, l.venue, m.title);
    }
    if (m.exam) {
      const start = Date.parse(m.exam.date);
      event(`${m.code}-exam-${m.exam.date.slice(0, 10)}`, start, start + m.exam.duration * 60_000, `${m.code} Exam`, '', m.title);
    }
  }
  for (const o of others) event(o.uid, sgt(o.date, o.start), sgt(o.date, o.end), o.summary, o.location ?? '', o.description ?? '');
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
};

/** The exams in date order, each with the exams it clashes with. */
export const examSchedule = (exams: Exam[]) => {
  const pairs = examClashes(exams);
  return [...exams].sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.code.localeCompare(b.code))
    .map((e) => ({ ...e, clashesWith: pairs.flatMap(([a, b]) => (a === e ? [b.code] : b === e ? [a.code] : [])) }));
};
