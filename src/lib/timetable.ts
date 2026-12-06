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
/** A lesson type's display name, in the app's words (NUSMods' "Seminar-Style … Class" says mod). */
export const typeName = (t: string) => t.replace(/\bModule\b/g, 'Mod');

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
