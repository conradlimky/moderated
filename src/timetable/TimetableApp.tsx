/** The Timetable tab: the plan's mods in one semester, on a week grid (a list per day on phones).
 * One class per lesson type; click a lesson to see its other classes faintly and pick one; lock
 * lessons, hide mods; clashes, exams, AU and contact hours. Every change is saved at once. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { ayShort } from '@shared/common';
import { academicTerm, HOME_KEY, readHomeProfile, yearOfStudy } from '@shared/host';
import { changeLedger, LEDGER_KEY, readLedger, type SyncEntry } from '@shared/moduleSync';
import { isWholeLoad, loadTimetable, pruneTimetableCache, searchNusModsModules, TIMETABLE_CACHE_PREFIX, type NusModsModuleSummary, type TimetableLoad } from '@shared/nusmods';
import * as storage from '@shared/storage';
import { useIsMobile } from '../hooks/useIsMobile';
import { COURSES, listedUnits } from '../lib/courses';
import { spanOf, termUnits } from '../lib/studyPlan';
import { familyMembers, isSectionCode } from '../lib/variants';
import { Found } from '../lib/found';
import {
  acadYearOf, arrange, assignColours, dropClass, variantClasses, examSchedule, termStart, toIcs, chosenLessons, classesOf, clashes, clock, contactHours, DAY_SHORT, DAYS, examClashes, examLabel,
  gridShape, lanes, lessonsOf, moduleLessons, EVERY_DAY, parseTerm, resolveChoice, termKey, termName, termWeeksOf, typeShort, weeksLabel, type Exam, type Lesson, type Variant,
} from '../lib/timetable';
import { Button, Dialog, EmptyState, GenerateBlock, Icon, IconButton, PickChip, Segmented, Toggle, ViewButton, fieldClass } from '../ui';
import { Criteria } from './Criteria';
import { addDays, bothForms, mondayOf, weeksFor, type Week } from '../lib/calendar';
import {
  COMMITMENTS_KEY, REPEAT_LABELS, datedLesson, deleteCommitment, entryDates, isPast, isSession, meetsInWeek, newId, readCommitments, saveCommitment, sessionsIn,
  termId, termSpan, typeLabel, type Commitment, type Session,
} from '../lib/commitments';
import { CommitmentForm, entryLabel } from '../components/CommitmentForm';
import { changeOverlay, freeSlots, overlayTerm, OVERLAYS_KEY, readOverlays, type Slot } from '../lib/overlays';
import { deadlinesOf, dueSoon, type Deadline } from '../lib/load';
import { tightTravel } from '../lib/travel';
import { GRADES_KEY, loadState } from '../lib/grades/state';
import { downloadFile, openLink } from '../lib/download';
import { pack } from '../lib/saveLink';
import { dropChoice, readTimetable, TIMETABLE_KEY, updateChoice, writeTimetable, type ArrangePrefs, type ModChoice, type OwnLesson, type TimetableState } from './state';
import './timetable.css';

const lessonId = (l: Lesson) => `${l.variant ?? l.code}|${l.lessonType}|${l.classNo}|${l.day}|${l.start}`;
/** Today in Singapore, "2026-12-07". */
const todayIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Singapore' });
/** A code that is a module of its own in the planner's catalogue, not a section of another. */
const isOwnModule = (code: string) => listedUnits(code) !== undefined && !isSectionCode(code);
const hoursLabel = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)} h`;

/** The terms to choose from: four years of two semesters (more when the plan has later years),
 * and a special term when the plan has mods in it or it is on show, each after its semester (S1, ST1, S2, ST2). */
const termsOf = (ledger: SyncEntry[], view: string, now: number) => {
  const years = Math.max(4, now, ...ledger.map((e) => e.year));
  const used = new Set([...ledger.map((e) => termKey(e.year, e.sem)), view]);
  const out: string[] = [];
  for (let y = 1; y <= years; y++) for (const s of [1, 3, 2, 4]) if (s <= 2 || used.has(termKey(y, s))) out.push(termKey(y, s));
  return out;
};

export const TimetableApp = () => {
  const [state, setState] = useState<TimetableState>(readTimetable);
  const [book, setBook] = useState(readLedger);
  const [home, setHome] = useState(readHomeProfile);
  const [cacheTick, setCacheTick] = useState(0);
  const [commitments, setCommitments] = useState(readCommitments);
  const [deadlines, setDeadlines] = useState(() => deadlinesOf(loadState()));
  const [overlays, setOverlays] = useState(readOverlays);
  useEffect(() => storage.subscribe((k) => {
    if (k === null || k === OVERLAYS_KEY) setOverlays(readOverlays());
    if (k === null || k === GRADES_KEY) setDeadlines(deadlinesOf(loadState()));
    if (k === null || k === COMMITMENTS_KEY) setCommitments(readCommitments());
    if (k === null || k === TIMETABLE_KEY) setState(readTimetable());
    if (k === null || k === LEDGER_KEY) setBook(readLedger());
    if (k === null || k === HOME_KEY) setHome(readHomeProfile());
    if (k === null || k.startsWith(TIMETABLE_CACHE_PREFIX)) setCacheTick((t) => t + 1);
  }), []);
  useEffect(() => { pruneTimetableCache(); }, []);
  const save = (next: TimetableState) => { setState(next); writeTimetable(next); };

  const nowAy = academicTerm();
  const matric = home?.matric ?? `${nowAy.year}-${nowAy.year + 1}`;
  const nowYear = yearOfStudy(matric) ?? 1;
  const view = state.view ?? termKey(nowYear, nowAy.sem);
  const { year, sem } = parseTerm(view);
  const ay = acadYearOf(year, matric);
  const ledger = useMemo(() => Object.values(book), [book]);
  const terms = termsOf(ledger, view, nowYear);
  // a module over several semesters (NEP3002) is listed once, where it starts; it is in the regular semesters after it too
  const covers = (e: SyncEntry) => {
    if (e.year === year && e.sem === sem) return true;
    const span = spanOf(e.code);
    if (span === 1 || sem > 2 || e.sem > 2) return false;
    const gap = (year * 2 + sem) - (e.year * 2 + e.sem);
    return gap > 0 && gap < span;
  };
  const mods = useMemo(() => ledger.filter(covers).map((e) => ({ ...e, units: termUnits(e.code, e.units) })).sort((a, b) => a.code.localeCompare(b.code)), [ledger, year, sem]); // eslint-disable-line react-hooks/exhaustive-deps
  const saved = state.terms[view] ?? {};
  // overlays that are on: other people's modules, classes and commitments in this academic year and term
  const ovTerms = useMemo(() => overlays.filter((o) => o.on).map((o) => ({ o, ...overlayTerm(o.data, ay, sem) })), [overlays, ay, sem]);
  const allCodes = [...new Set([...mods.map((m) => m.code), ...ovTerms.flatMap((t) => t.modules.map((m) => m.code))])];
  const codes = allCodes.join(',');
  const sections = allCodes.map((c) => saved[c]?.section ?? '').join(',');

  // each mod's lessons for this term, from NUSMods (kept in the browser, fetched again daily)
  const [loads, setLoads] = useState<Record<string, TimetableLoad | undefined>>({});
  const loadedFor = useRef('');
  useEffect(() => {
    let live = true;
    // (a module over two years has other lessons in each)
    const sameTerm = loadedFor.current === `${ay}:${sem}`;
    loadedFor.current = `${ay}:${sem}`;
    setLoads((was) => Object.fromEntries(allCodes.map((c) => [c, sameTerm ? was[c] : undefined])));
    for (const c of allCodes) void loadTimetable(c, ay, sem, { section: saved[c]?.section, own: isOwnModule }).then((r) => { if (live) setLoads((was) => ({ ...was, [c]: r })); });
    return () => { live = false; };
  }, [codes, sections, ay, sem, cacheTick]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadedSection = (code: string) => { const r = loads[code]; return r?.status === 'ok' && r.data.sections?.length ? r.data.code : undefined; };
  const lessons = useMemo(() => Object.fromEntries(mods.map((m) => {
    const r = loads[m.code];
    return [m.code, moduleLessons(m.code, saved[m.code]?.own,
      () => (r?.status === 'ok' ? lessonsOf(m.code, r.data.semester, r.data.sections?.length ? r.data.code : undefined) : []))];
  })), [mods, loads, saved]);
  const choice = Object.fromEntries(mods.map((m) => [m.code, resolveChoice(lessons[m.code], saved[m.code]?.classes)]));
  const colours = assignColours(mods.map((m) => m.code), Object.fromEntries(mods.map((m) => [m.code, saved[m.code]?.colour])));
  // a mod keeps its colour: save the ones just given out
  useEffect(() => {
    const fresh = mods.filter((m) => saved[m.code]?.colour === undefined);
    if (!fresh.length) return;
    let next = readTimetable();
    for (const m of fresh) next = updateChoice(next, view, m.code, (c) => ({ ...c, colour: colours[m.code] }));
    save(next);
  }, [codes, view]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = mods.filter((m) => !saved[m.code]?.hidden);

  // the term's weeks (NUS's calendar, or the pattern from week 1's Monday), the week on show, and
  // commitments: recurring ones in the typical week, every one that happens in a chosen week
  const known = termStart(ay, sem);
  const start = { date: state.weekOne?.[view] ?? known.date };
  const weeks = useMemo(() => weeksFor(ay, sem, start.date), [ay, sem, start.date]);
  const here = termId(ay, sem);
  const weeksOf = termWeeksOf(matric, state.weekOne);
  const today = todayIso();
  const thisWeek = weeks.find((w) => w.monday === mondayOf(today)) ?? null;
  const week: Week | null = weeks.find((w) => w.label === state.week?.[view]) ?? null;
  const showPast = !!state.showPast;
  const sessions = sessionsIn(commitments, weeks, weeksOf, { week, today, showPast });
  const recurring = week ? sessionsIn(commitments, weeks, weeksOf, { today }) : sessions;
  const span = termSpan(weeks);
  const termCommitments = commitments.filter((c) => c.terms.includes(here)
    || (span && c.entries.some((e) => entryDates(e, c, weeksOf).some((d) => d >= span.from && d <= span.to))));
  const inWeek = (l: Lesson) => !week || meetsInWeek(l, week);
  // the Calculator's deadlines: by day in the week on show, and the next two weeks' in the side list
  const dueByDay: Record<number, Deadline[]> = {};
  if (week) for (const d of deadlines) if (d.date >= week.monday && d.date <= addDays(week.monday, 6)) (dueByDay[(Date.parse(d.date) - Date.parse(week.monday)) / 864e5] ??= []).push(d);
  const soon = dueSoon(deadlines, today);
  const dated = (ls: Lesson[]) => ls.map((l) => datedLesson(l, weeks)).filter(inWeek);

  // Generate Timetable: each press finds another arrangement of the shown mods' unlocked lessons, as good
  // as the first (no more clashes, preferences met as well), never one already used, and uses it
  // (Undo goes back). Hidden mods and locked lessons stay as they are.
  const prefs = state.prefs ?? {};
  const arrangeable = shown.filter((m) => lessons[m.code]?.length);
  const lockedOf = Object.fromEntries(arrangeable.map((m) => [m.code, saved[m.code]?.locked ?? []]));
  const [tried, setTried] = useState<{ keys: string[]; tier?: number }>({ keys: [] });
  const basis = JSON.stringify([view, lockedOf, prefs, arrangeable.map((m) => m.code), commitments]);
  useEffect(() => setTried({ keys: [] }), [basis]);
  const shownChoice = choice;
  const chosen = dated(shown.flatMap((m) => chosenLessons(lessons[m.code], shownChoice[m.code])));
  const onGrid: Lesson[] = [...chosen, ...sessions];
  const clashing = clashes(onGrid);
  // overlays are only drawn: never in clashes, hours or Generate Timetable
  const overlay = ovTerms.flatMap(({ o, modules, classes, commitments: theirs }) => {
    const ls = modules.flatMap((m) => { const r = loads[m.code]; const all = r?.status === 'ok' ? lessonsOf(m.code, r.data.semester) : []; return chosenLessons(all, resolveChoice(all, classes[m.code])); });
    return [...dated(ls), ...sessionsIn(theirs, weeks, weeksOf, { week, today })].map((l) => ({ l, who: o.name }));
  });
  const free = ovTerms.length ? freeSlots([...onGrid, ...overlay.map((x) => x.l)]) : [];
  const clashIds = new Set(clashing.flatMap(([a, b]) => [lessonId(a), lessonId(b)]));
  const exams: Exam[] = mods.flatMap((m) => {
    const r = loads[m.code];
    return r?.status === 'ok' && r.data.semester.examDate ? [{ code: m.code, date: r.data.semester.examDate, duration: r.data.semester.examDuration ?? 120 }] : [];
  });
  const examClash = examClashes(exams);
  const trips = tightTravel(onGrid);
  const au = mods.reduce((n, m) => n + (m.units || 0), 0);

  // the lesson clicked: its other classes show faintly until one is picked
  const [picked, setPicked] = useState<{ code: string; type: string } | null>(null);
  useEffect(() => setPicked(null), [view]);
  const isLocked = (code: string, type: string) => !!saved[code]?.locked?.includes(type);

  const setClass = (code: string, type: string, classNo: string) => {
    save(updateChoice(state, view, code, (c) => ({ ...c, classes: { ...choice[code], ...c.classes, [type]: classNo } })));
    setPicked(null);
  };
  const toggleLock = (code: string, type: string) => save(updateChoice(state, view, code, (c) => {
    const locked = c.locked ?? [];
    // a lesson is locked to the class it shows
    return { ...c, classes: { ...choice[code], ...c.classes, [type]: choice[code][type] }, locked: locked.includes(type) ? locked.filter((t) => t !== type) : [...locked, type] };
  }));
  const toggleHidden = (code: string) => save(updateChoice(state, view, code, (c) => ({ ...c, hidden: !c.hidden || undefined })));
  const removeMod = (code: string) => {
    changeLedger((b) => { delete b[code]; return b; });
    save(dropChoice(readTimetable(), view, code));
  };
  /** Every section's lessons of a mod taught in sections (ACC1701A, B…), by section; none for one that isn't. */
  const sectionLessons = async (code: string): Promise<Record<string, Lesson[]> | null> => {
    const r = loads[code], list = r?.status === 'ok' ? r.data.sections ?? [] : [];
    if (list.length < 2) return null;
    const all = await Promise.all(list.map((section) => loadTimetable(code, ay, sem, { section, own: isOwnModule })));
    return Object.fromEntries(list.flatMap((section, i) => {
      const x = all[i];
      return x.status === 'ok' ? [[section, lessonsOf(code, x.data.semester, section)]] : [];
    }));
  };
  /** A mod's variants, loaded once a visit: its own lessons, each other section's, and each family
   * module's (NTW2041 for NTW2035), by the code the lessons are listed under. */
  type Loaded = { by: Record<string, Lesson[]>; of: Record<string, Variant> };
  const [variants, setVariants] = useState<Record<string, Loaded>>({});
  const loading = useRef<Record<string, Promise<Loaded>>>({});
  useEffect(() => { setVariants({}); loading.current = {}; }, [view]);
  const loadVariants = (code: string): Promise<Loaded> => loading.current[code] ??= (async () => {
    const own = loadedSection(code) ?? code;
    const by: Record<string, Lesson[]> = { [own]: lessons[code] ?? [] }, of: Record<string, Variant> = { [own]: { module: code, ...(loadedSection(code) ? { section: own } : {}) } };
    const secs = await sectionLessons(code);
    for (const [k, ls] of Object.entries(secs ?? {})) { by[k] = ls; of[k] = { module: code, section: k }; }
    const members = familyMembers(code).filter((m) => !ledger.some((x) => x.code === m)); // (not one already in the plan)
    const all = await Promise.all(members.map((m) => loadTimetable(m, ay, sem, { own: isOwnModule })));
    all.forEach((r, i) => {
      if (r.status !== 'ok' || !r.data.semester.timetable?.length) return;
      const k = r.data.code;
      by[k] = lessonsOf(code, r.data.semester, k); of[k] = { module: members[i], ...(r.data.sections?.length ? { section: k } : {}) };
    });
    const loaded = { by, of };
    setVariants((was) => ({ ...was, [code]: loaded }));
    return loaded;
  })();
  /** The mod takes a variant's classes: another section, or another module of its family in its
   * place in the plan (keeping the colour). */
  const takeVariant = (code: string, key: string, v: Variant, classes: Record<string, string>) => {
    let next = readTimetable();
    if (v.module === code) {
      next = updateChoice(next, view, code, ({ locked, ...x }) => (key !== ownKey(code) ? { ...x, section: key, classes } : { ...x, ...(locked ? { locked } : {}), classes: { ...x.classes, ...classes } }));
    } else {
      const was = readLedger()[code];
      if (!was) return;
      changeLedger((b) => { const { [code]: _old, ...rest } = b; return { ...rest, [v.module]: { code: v.module, title: COURSES[v.module]?.name ?? v.module, units: listedUnits(v.module) ?? was.units, year: was.year, sem: was.sem } }; });
      const colour = next.terms[view]?.[code]?.colour;
      next = updateChoice(dropChoice(next, view, code), view, v.module, (x) => ({ ...x, ...(colour !== undefined ? { colour } : {}), classes, ...(v.section ? { section: v.section } : {}) }));
    }
    save(next);
    setPicked(null);
  };
  // a lesson dragged on the grid takes the class of its type nearest where it was let go, from any variant
  const moveLesson = async (l: Lesson, day: number, minute: number) => {
    const code = l.code;
    const own = saved[code]?.own;
    if (own?.length) { // the student's own time moves where it was let go, by quarter hours; an every-day time keeps its days
      const t = own.find((x) => (x.type.trim() || 'Lesson') === l.lessonType && x.start === l.start && x.end === l.end && (x.day === l.day || x.day === EVERY_DAY));
      if (!t) return;
      const start = Math.max(0, Math.min(24 * 60 - (t.end - t.start), Math.round(minute / 15) * 15));
      save(updateChoice(readTimetable(), view, code, (c) => ({ ...c, own: (c.own ?? []).map((x) => (x.id === t.id
        ? { ...x, day: x.day === EVERY_DAY ? EVERY_DAY : day, start, end: start + (t.end - t.start) } : x)) })));
      return;
    }
    setBusy(true);
    const { by, of } = await loadVariants(code).finally(() => setBusy(false));
    const r = dropClass(by, { section: ownKey(code), classes: choice[code], lessons: chosenLessons(lessons[code], choice[code]) }, l.lessonType, day, minute);
    if (r) takeVariant(code, r.section, of[r.section], r.classes);
  };
  // a faint lesson clicked: that class, in its variant
  const pickAlternative = (l: Lesson) => {
    const key = l.variant ?? l.code;
    if (key === ownKey(l.code)) { setClass(l.code, l.lessonType, l.classNo); return; }
    const v = variants[l.code]?.of[key], ls = variants[l.code]?.by[key];
    if (v && ls) takeVariant(l.code, key, v, variantClasses(ls, l.lessonType, l.classNo, chosenLessons(lessons[l.code], choice[l.code])));
  };
  // its other classes, and the same lesson type in every other variant (section or family module)
  const ownKey = (code: string) => loadedSection(code) ?? code;
  const alternatives = picked && !isLocked(picked.code, picked.type) && !saved[picked.code]?.own?.length
    ? dated([...(lessons[picked.code]?.filter((l) => l.lessonType === picked.type && l.classNo !== choice[picked.code]?.[picked.type]) ?? []),
      ...Object.entries(variants[picked.code]?.by ?? {}).filter(([k]) => k !== ownKey(picked.code)).flatMap(([, ls]) => ls.filter((l) => l.lessonType === picked.type))])
    : [];
  useEffect(() => { if (picked) void loadVariants(picked.code); }, [picked]); // eslint-disable-line react-hooks/exhaustive-deps
  const setPrefs = (p: ArrangePrefs) => save({ ...readTimetable(), prefs: p });
  // every generated arrangement can be undone, back to the timetable before the first one
  const [applied, setApplied] = useState<Record<string, ModChoice>[]>([]);
  useEffect(() => setApplied([]), [view]);
  const [busy, setBusy] = useState(false);
  const autoArrange = async () => {
    // commitments go in as modules with one class each, which are never moved
    const fixed: Record<string, Lesson[]> = {};
    for (const x of recurring) (fixed[x.code] ??= []).push(x);
    // a mod taught in sections (ACC1701A, B…) offers every section's lessons
    setBusy(true);
    const sections: Record<string, Record<string, Lesson[]>> = {};
    await Promise.all(arrangeable.map(async (m) => {
      if (lockedOf[m.code].length) return;
      const all = await sectionLessons(m.code);
      if (all) sections[m.code] = Object.fromEntries(Object.entries(all).map(([k, ls]) => [k, ls.map((l) => datedLesson(l, weeks))]));
    }));
    setBusy(false);
    const run = (keys: string[]) => arrange({ ...Object.fromEntries(arrangeable.map((m) => [m.code, lessons[m.code].map((l) => datedLesson(l, weeks))])), ...fixed }, choice, lockedOf, prefs,
      { exclude: new Set(keys), maxTier: tried.tier, sections });
    let keys = tried.keys, r = run(keys);
    if (!r && keys.length) { keys = []; r = run(keys); } // every arrangement used: start again
    if (!r) return;
    setTried({ keys: [...keys, r.key], tier: tried.tier ?? r.tier });
    // the loads took a moment: start from what is saved now, and only if the term is still on show
    const fresh = readTimetable();
    if ((fresh.view ?? view) !== view) return;
    const before = fresh.terms[view] ?? {};
    let next = fresh;
    for (const [code, c] of Object.entries(r.choice)) {
      if (!(code in lessons)) continue; // a commitment
      const section = r.section[code];
      next = updateChoice(next, view, code, (x) => (section && section !== (x.section ?? loadedSection(code))
        ? { ...x, section, classes: c } : { ...x, classes: { ...x.classes, ...c } }));
    }
    // an arrangement that changes nothing is no step to undo
    if (JSON.stringify(next.terms?.[view]) === JSON.stringify(before)) return;
    setApplied((a) => [...a, before]);
    save(next);
    setPicked(null);
  };
  /** Back to the classes and sections before the last arrangement; locks, hidden modules and
   * colours changed since stay as they are. */
  const undoArrange = () => {
    const last = applied[applied.length - 1];
    if (!last) return;
    const now = readTimetable();
    const cur = now.terms[view] ?? {};
    const term = Object.fromEntries([...new Set([...Object.keys(cur), ...Object.keys(last)])].map((code) => {
      const { classes: _c, section: _s, ...keep } = cur[code] ?? {};
      const { classes, section } = last[code] ?? {};
      return [code, { ...keep, ...(classes ? { classes } : {}), ...(section ? { section } : {}) }];
    }));
    save({ ...now, terms: { ...now.terms, [view]: term } });
    setApplied((a) => a.slice(0, -1));
  };

  // the exams view and the calendar file
  const mode = state.mode ?? 'week';
  const [ownOf, setOwnOf] = useState<SyncEntry | null>(null);
  const [exporting, setExporting] = useState<'file' | 'dateline' | null>(null);
  // a module whose lessons haven't loaded would look dropped in Dateline, and last year's would replace this year's
  const allLoaded = shown.every((m) => isWholeLoad(loads[m.code]));
  const termIcs = () => {
    // every commitment time in the term, past ones included
    const others = span ? termCommitments.flatMap((c) => c.entries.flatMap((e) => entryDates(e, c, weeksOf).filter((d) => d >= span.from && d <= span.to).map((date) => ({
      uid: `${c.id}-${e.id}-${date}`, id: `${c.id}-${e.id}`, date, start: e.start, end: e.end, summary: c.role ? `${c.name} (${c.role})` : c.name, location: e.venue,
      description: [typeLabel(c.type), c.org, c.notes].filter(Boolean).join('\n'),
    })))) : [];
    return toIcs(shown.map((m) => ({
      code: m.code, section: loadedSection(m.code), title: m.title, lessons: chosenLessons(lessons[m.code], choice[m.code]).map((l) => datedLesson(l, weeks)), exam: exams.find((e) => e.code === m.code),
    })), start.date, sem, Date.now(), others, allLoaded ? here : undefined);
  };
  const exportTerm = () => {
    const ics = termIcs();
    if (exporting === 'dateline') void pack({ ics }).then((data) => openLink(`dateline://import?data=${data}`));
    else downloadFile(`moderated-${termName(year, sem)}-${ay}.ics`, ics, 'text/calendar');
    setExporting(null);
  };

  /** Adds a mod to this term; a mod the plan has in another term can be moved here instead. */
  const addMod = (code: string, title: string): { message: string; move?: () => void } | null => {
    const there = readLedger()[code];
    if (there?.year === year && there.sem === sem) return { message: `${code} is already in ${termName(year, sem)}.` };
    if (there) return {
      message: `${code} is already in your plan, in ${termName(there.year, there.sem)}.`,
      move: () => changeLedger((b) => ({ ...b, [code]: { ...b[code], year, sem } })),
    };
    changeLedger((b) => ({ ...b, [code]: { code, title, units: listedUnits(code) ?? 4, year, sem } }));
    return null;
  };

  // the commitment form: a new one (from the button or the grid) or one already saved
  const [editing, setEditing] = useState<{ c: Commitment; isNew: boolean } | null>(null);
  const blank = (entries: Commitment['entries'] = []): Commitment => ({ id: newId(), name: '', type: 'cca', terms: [here], entries });
  /** From the grid: in the typical week a weekly time on that day, in a chosen week a one-time event on
   * that date. With commitments saved, the student first picks which one the time is for (or a new one). */
  const [choosing, setChoosing] = useState<Commitment['entries'][number] | null>(null);
  const thisTerm = commitments.filter((c) => c.terms.includes(here)).sort((a, b) => a.name.localeCompare(b.name));
  const addFromGrid = (day: number, from: number, to: number) => {
    const entry: Commitment['entries'][number] = week
      ? { id: newId(), kind: 'once', date: addDays(week.monday, day), start: from, end: to }
      : { id: newId(), kind: 'weekly', day, start: from, end: to, repeat: { mode: 'teaching' } };
    if (thisTerm.length) setChoosing(entry);
    else setEditing({ isNew: true, c: blank([entry]) });
  };
  /** Saves the new time on the picked commitment, with this term among its terms, then opens its form. */
  const addTimeTo = (c: Commitment, entry: Commitment['entries'][number]) => {
    const next = { ...c, terms: c.terms.includes(here) ? c.terms : [...c.terms, here], entries: [...c.entries, entry] };
    saveCommitment(next);
    setEditing({ isNew: false, c: next });
  };
  const commitmentHours = recurring.reduce((n, x) => n + (x.end - x.start), 0) / 60;

  const offline = mods.filter((m) => loads[m.code]?.status === 'offline');
  const none = mods.filter((m) => loads[m.code]?.status === 'none' && !lessons[m.code]?.length);
  const mobile = useIsMobile();

  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicked(null); };

  return (
    <div className="tt" onKeyDown={onKey}>
      <div className="wrap">
        <div className="tt-head">
          <div className="timecard" aria-label="Timetable"><span className="tc-slot" /><Found text="Timetable" salt="time" scr={['w', 'k', 'w']} /></div>
          <Arrange prefs={prefs} types={[...new Set(arrangeable.flatMap((m) => lessons[m.code].map((l) => `${m.code}|${l.lessonType}`)))]} onPrefs={setPrefs} onArrange={() => void autoArrange()} disabled={!arrangeable.length || busy} onUndo={applied.length ? undoArrange : undefined}
            exams={mode === 'exams'} onExams={(on) => save({ ...state, mode: on ? 'exams' : 'week' })} />
        </div>

        <div className="tt-bar">
          <div role="group" aria-label="Term" className="ui-pills tt-terms">
            {terms.map((t) => {
              const p = parseTerm(t), n = ledger.filter((e) => termKey(e.year, e.sem) === t).length;
              return (
                <button key={t} type="button" aria-pressed={t === view} className={t === view ? 'on' : undefined} onClick={() => save({ ...state, view: t })}>
                  {termName(p.year, p.sem)}{n > 0 && <small>{n}</small>}
                </button>
              );
            })}
          </div>
          <p className="tt-sum" aria-live="polite">
            <b>{termName(year, sem)}</b> · {ayShort(ay)} · {mods.length} {mods.length === 1 ? 'module' : 'modules'} · {au} AU · {hoursLabel(contactHours(chosen))} of class a week
            {commitmentHours > 0 && <> · {hoursLabel(commitmentHours)} of commitments</>}
          </p>
        </div>

        <section className="tt-card tt-grid-card" aria-label={`Timetable for ${termName(year, sem)}`}>
          <div className="tt-tools">
            {mode === 'week' && !mobile && <Segmented label="Layout" value={state.flip ? 'rows' : 'columns'} onChange={(v) => save({ ...state, flip: v === 'rows' || undefined })}
              options={[{ id: 'columns', label: 'Columns' }, { id: 'rows', label: 'Rows' }]} />}
            <Button look="line" icon="calendar" onClick={() => setExporting('file')} disabled={!mods.length && !termCommitments.length}>Calendar file</Button>
            <Button look="line" icon="share" onClick={() => setExporting('dateline')} disabled={!allLoaded || (!mods.length && !termCommitments.length)}>Send to Dateline</Button>
          </div>
          {mode === 'week' && (
            <WeekPicker weeks={weeks} value={week?.label ?? null} thisWeek={thisWeek?.label ?? null}
              onChange={(l) => { const w = { ...state.week }; if (l) w[view] = l; else delete w[view]; save({ ...state, week: w }); }} />
          )}
          {mode === 'week' && overlays.length > 0 && (
            <div className="tt-overlays" role="group" aria-label="Overlays">
              <span>Overlays</span>
              {overlays.map((o) => <PickChip key={o.id} on={o.on} onClick={() => changeOverlay(o.id, (x) => ({ ...x, on: !x.on }))}>{o.name}</PickChip>)}
            </div>
          )}
          {mode === 'exams' ? (
            mods.length > 0 && <ExamList exams={exams} mods={mods} />
          ) : mobile ? (
            <DayList lessons={onGrid} colours={colours} clashIds={clashIds} monday={week?.monday} due={dueByDay} onSession={(x) => setEditing({ c: x.commitment, isNew: false })} />
          ) : (
            <Grid flip={!!state.flip} chosen={onGrid} overlay={overlay} free={free} alternatives={alternatives} colours={colours} clashIds={clashIds} picked={picked} monday={week?.monday} due={dueByDay}
              locked={isLocked} onPick={(l) => setPicked(picked?.code === l.code && picked.type === l.lessonType ? null : { code: l.code, type: l.lessonType })}
              onAlternative={pickAlternative} onMove={(l, d, m) => void moveLesson(l, d, m)} onSession={(x) => setEditing({ c: x.commitment, isNew: false })} onAdd={addFromGrid} />
          )}
          {mode === 'week' && ovTerms.length > 0 && <FreeList slots={free} names={ovTerms.map((t) => t.o.name)} week={week} />}
          <div className="tt-adds">
            <AddMod onAdd={addMod} here={termName(year, sem)} />
            <Button look="line" icon="plus" onClick={() => setEditing({ isNew: true, c: blank() })}>Add commitment</Button>
          </div>
        </section>

        <section className="tt-side" aria-label="Modules this term">
          <Warnings offline={offline.map((m) => m.code)} none={none.map((m) => m.code)} examClashes={examClash} trips={trips} />
          {mods.length > 0 && <h3 className="tt-side-head">Modules</h3>}
          <div className="tt-side-cards">
            {mods.map((m) => (
              <ModPanel key={m.code} mod={m} load={loads[m.code]} lessons={lessons[m.code]} choice={choice[m.code]} colour={colours[m.code]}
                hidden={!!saved[m.code]?.hidden} locked={saved[m.code]?.locked ?? []} clashIds={clashIds}
                onClass={(t, c) => setClass(m.code, t, c)} onLock={(t) => toggleLock(m.code, t)} onHide={() => toggleHidden(m.code)} onRemove={() => removeMod(m.code)}
                onSection={(code) => save(updateChoice(state, view, m.code, (c) => ({ ...c, section: code, classes: undefined, locked: undefined })))}
                own={!!saved[m.code]?.own?.length} onOwn={() => setOwnOf(m)} />
            ))}
            {soon.length > 0 && <DueSoon items={soon} />}
          </div>
          {termCommitments.length > 0 && (
            <CommitmentList items={termCommitments} today={today} showPast={showPast} clashIds={clashIds} sessions={sessions}
              onShowPast={(on) => save({ ...state, showPast: on || undefined })} onEdit={(c) => setEditing({ c, isNew: false })} />
          )}
        </section>
      </div>
      {editing && (
        <CommitmentForm key={editing.c.id} initial={editing.c} isNew={editing.isNew} here={{ ay, sem }} weeksOf={weeksOf}
          onSave={saveCommitment} onDelete={() => { deleteCommitment(editing.c.id); setEditing(null); }} onClose={() => setEditing(null)} />
      )}
      {choosing && (
        <Dialog size="sm" title="Add time" subtitle={`${DAY_SHORT[choosing.kind === 'weekly' ? choosing.day : (Date.parse(choosing.date) - Date.parse(mondayOf(choosing.date))) / 864e5]} ${clock(choosing.start)}–${clock(choosing.end)}`}
          onClose={() => setChoosing(null)}>
          <ul className="tt-pick">
            {thisTerm.map((c) => (
              <li key={c.id}><Button look="line" className="tt-pick-item" onClick={() => { addTimeTo(c, choosing); setChoosing(null); }}>
                <b>{c.name || 'Untitled'}</b><small>{[typeLabel(c.type), c.org, c.role].filter(Boolean).join(' · ')}</small></Button></li>
            ))}
          </ul>
          <Button look="ink" icon="plus" onClick={() => { setEditing({ isNew: true, c: blank([choosing]) }); setChoosing(null); }}>Add commitment</Button>
        </Dialog>
      )}
      {ownOf && (
        <OwnTimes code={ownOf.code} term={termName(year, sem)} times={saved[ownOf.code]?.own ?? []} onClose={() => setOwnOf(null)}
          onChange={(own) => save(updateChoice(readTimetable(), view, ownOf.code, (c) => ({ ...c, own: own.length ? own : undefined })))} />
      )}
      {exporting && (
        <ExportDialog to={exporting} term={termName(year, sem)} start={start} onStart={(d) => save({ ...state, weekOne: { ...state.weekOne, [view]: d } })}
          onClose={() => setExporting(null)} onExport={exportTerm} />
      )}
    </div>
  );
};

/** Warnings, the first line of the tools: modules NUSMods can't be reached for, modules with no
 * lessons this semester, exam clashes, and back-to-back lessons too far apart. Lesson clashes show on the grid. */
const Warnings = ({ offline, none, examClashes: examPairs, trips }: { offline: string[]; none: string[]; examClashes: [Exam, Exam][]; trips: [Lesson, Lesson, number][] }) => {
  const list = (codes: string[]) => codes.join(', ');
  const notes = [
    offline.length && `Offline: ${list(offline)}`,
    none.length && `No lessons this semester: ${list(none)}`,
    ...examPairs.map(([a, b]) => `Exam clash: ${a.code} and ${b.code}, ${examLabel(a)}`),
    ...trips.map(([a, b, t]) => `Far apart: ${a.variant ?? a.code} to ${b.variant ?? b.code}, ${DAY_SHORT[b.day]} ${clock(b.start)}, ${t} min`),
  ].filter((x): x is string => !!x);
  if (!notes.length) return null;
  return <ul className="tt-notes">{notes.map((n) => <li key={n} role="alert"><Icon name="warn" /> {n}</li>)}</ul>;
};

const lessonLabel = (l: Lesson) => `${l.variant ?? l.code} ${l.lessonType} ${l.classNo}, ${DAYS[l.day]} ${clock(l.start)}–${clock(l.end)}${l.venue ? `, ${l.venue}` : ''}, ${weeksLabel(l.weeks)}`;

/** The week grid: a column a day, an hour a row. Each empty hour is a block: hovering (or tapping, on
 * a touch screen) shows "+ Add commitment"; clicking it, or dragging down across several, opens the
 * commitment form with that day and time. Arrow keys move between blocks and Enter opens the form. */
const Grid = ({ flip = false, chosen, overlay = [], free = [], alternatives, colours, clashIds, picked, locked, monday, due = {}, onPick, onAlternative, onMove, onSession, onAdd }: {
  /** days as rows and hours across */
  flip?: boolean;
  chosen: Lesson[]; alternatives: Lesson[]; colours: Record<string, number>; clashIds: Set<string>;
  picked: { code: string; type: string } | null; locked: (code: string, type: string) => boolean;
  /** the Monday of the week on show (none: the typical week) */
  monday?: string;
  /** deadlines by day of the week on show */
  due?: Record<number, Deadline[]>;
  onPick: (l: Lesson) => void; onAlternative: (l: Lesson) => void; onSession: (s: Session) => void;
  /** a lesson dragged and let go: the day and time its start was let go at */
  onMove?: (l: Lesson, day: number, minute: number) => void;
  onAdd: (day: number, from: number, to: number) => void;
  /** other people's lessons and commitments (overlays), drawn faintly; never clicked or counted */
  overlay?: { l: Lesson; who: string }[];
  /** hours everyone (you and the overlays on) is free */
  free?: Slot[];
}) => {
  const shape = gridShape([...chosen, ...alternatives, ...overlay.map((x) => x.l)]);
  const isFree = (d: number, h: number) => free.some((f) => f.day === d && f.start <= h * 60 && f.end >= (h + 1) * 60);
  const span = (shape.to - shape.from) * 60;
  const hours = Array.from({ length: shape.to - shape.from }, (_, i) => shape.from + i);
  /** A box in a day's track: where it starts and how long it runs along the hours, and its lane across.
   * Flipped, the hours run left to right and the lanes top to bottom. */
  const place = (at: number, len: number, lane = 0, of = 1): CSSProperties => flip
    ? { left: `${at}%`, width: `${len}%`, top: `${(lane / of) * 100}%`, height: `${100 / of}%` }
    : { top: `${at}%`, height: `${len}%`, left: `${(lane / of) * 100}%`, width: `${100 / of}%` };
  /** A lesson keeps its full size: one that clashes overlaps the one before, a little in from it. */
  const stack = (at: number, len: number, lane: number): CSSProperties => flip
    ? { left: `${at}%`, width: `${len}%`, top: `${lane * 14}px`, height: `calc(100% - ${lane * 14}px)`, zIndex: lane + 1 }
    : { top: `${at}%`, height: `${len}%`, left: `${lane * 14}px`, width: `calc(100% - ${lane * 14}px)`, zIndex: lane + 1 };
  const at = (l: { start: number; end: number }) => [((l.start - shape.from * 60) / span) * 100, ((l.end - l.start) / span) * 100] as const;
  // grid areas: unflipped, days are columns after the hours column; flipped, days are rows under the hours row
  const cellAt = (row: number, col: number): CSSProperties => (flip ? { gridRow: col, gridColumn: row } : { gridRow: row, gridColumn: col });
  const filled = (d: number, h: number) => chosen.some((l) => l.day === d && l.start < (h + 1) * 60 && l.end > h * 60);
  const [drag, setDragState] = useState<{ day: number; from: number; to: number } | null>(null);
  // the drag as it is now, for the pointer being let go before the next render
  const dragNow = useRef(drag);
  const setDrag = (d: typeof drag) => { dragNow.current = d; setDragState(d); };
  const [armed, setArmed] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const pointer = useRef('mouse');
  const ref = useRef<HTMLDivElement>(null);
  // a drag ends wherever the pointer is let go
  const dragging = !!drag;
  useEffect(() => {
    if (!dragging) return;
    // the hour under the pointer, in the column the drag started in
    const over = (e: PointerEvent) => {
      const now = dragNow.current, cell = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-cell]');
      const [d, h] = (cell?.dataset.cell ?? '').split(':').map(Number);
      if (now && cell && d === now.day && h !== now.to) setDrag({ ...now, to: h });
    };
    const up = (e: PointerEvent) => {
      over(e);
      const d = dragNow.current;
      setDrag(null);
      if (d) onAdd(d.day, Math.min(d.from, d.to) * 60, (Math.max(d.from, d.to) + 1) * 60);
    };
    window.addEventListener('pointermove', over);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', over); window.removeEventListener('pointerup', up); };
  }, [dragging]); // eslint-disable-line react-hooks/exhaustive-deps
  // a lesson carried with the pointer: it follows it, then lands on the day and time under it
  const [carry, setCarryState] = useState<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const carryNow = useRef<{ l: Lesson; id: string; x0: number; y0: number; grab: number; moved: boolean } | null>(null);
  const carried = useRef(false); // the click that ends a carry is not a pick
  const carrying = !!carry;
  const startCarry = (e: React.PointerEvent<HTMLElement>, l: Lesson) => {
    if (!onMove || e.button !== 0 || e.pointerType === 'touch') return;
    const r = e.currentTarget.getBoundingClientRect();
    const frac = flip ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
    carryNow.current = { l, id: lessonId(l), x0: e.clientX, y0: e.clientY, grab: frac * (l.end - l.start), moved: false };
    setCarryState({ id: lessonId(l), dx: 0, dy: 0, moved: false });
  };
  useEffect(() => {
    if (!carrying) return;
    const over = (e: PointerEvent) => {
      const c = carryNow.current;
      if (!c) return;
      const dx = e.clientX - c.x0, dy = e.clientY - c.y0;
      if (!c.moved && Math.hypot(dx, dy) < 6) return;
      c.moved = true;
      setCarryState({ id: c.id, dx, dy, moved: true });
    };
    const up = (e: PointerEvent) => {
      const c = carryNow.current;
      carryNow.current = null;
      setCarryState(null);
      // (a fast drag may send no move before it is let go)
      if (!c || !(c.moved || Math.hypot(e.clientX - c.x0, e.clientY - c.y0) >= 6)) return;
      // (the click that may follow this release, on the lesson itself)
      carried.current = true;
      setTimeout(() => { carried.current = false; });
      const col = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-day]');
      if (!col) return;
      const r = col.getBoundingClientRect();
      const frac = flip ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
      onMove?.(c.l, +col.dataset.day!, Math.round(shape.from * 60 + frac * span - c.grab));
    };
    window.addEventListener('pointermove', over);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', over); window.removeEventListener('pointerup', up); };
  }, [carrying]); // eslint-disable-line react-hooks/exhaustive-deps
  const empty = shape.days.flatMap((d) => hours.filter((h) => !filled(d, h)).map((h) => `${d}:${h}`));
  const tabStop = focus && empty.includes(focus) ? focus : empty[0];
  const move = (d: number, h: number, dd: number, dh: number) => {
    for (let x = d + dd, y = h + dh; shape.days.includes(x) && y >= shape.from && y < shape.to; x += dd, y += dh) {
      if (!filled(x, y)) { setFocus(`${x}:${y}`); ref.current?.querySelector<HTMLButtonElement>(`[data-cell="${x}:${y}"]`)?.focus(); return; }
    }
  };
  const inDrag = (d: number, h: number) => !!drag && drag.day === d && h >= Math.min(drag.from, drag.to) && h <= Math.max(drag.from, drag.to);
  return (
    <div ref={ref} className={`tt-grid${flip ? ' flip' : ''}`} style={{ '--days': shape.days.length, '--hours': hours.length } as CSSProperties}>
      <div className="tt-corner" style={cellAt(1, 1)} />
      {shape.days.map((d, i) => <div key={d} className="tt-day-head" style={cellAt(1, i + 2)}>{DAY_SHORT[d]}{monday && <small>{addDays(monday, d).slice(8)}/{addDays(monday, d).slice(5, 7)}</small>}
        {due[d]?.map((x) => <span key={x.code + x.name} className="tt-due" title={`${x.code} ${x.name} due`}>Due: {x.code} {x.name}</span>)}</div>)}
      <div className="tt-hours" style={cellAt(2, 1)}>{hours.map((h) => <span key={h}>{String(h).padStart(2, '0')}00</span>)}</div>
      {shape.days.map((d, di) => {
        const items = [...chosen.filter((l) => l.day === d).map((l) => ({ l, alt: false })), ...alternatives.filter((l) => l.day === d).map((l) => ({ l, alt: true }))]
          .map((x) => ({ ...x, start: x.l.start, end: x.l.end }));
        return (
          <div key={d} className="tt-col" data-day={d} aria-label={DAYS[d]} style={cellAt(2, di + 2)}>
            {hours.map((h, i) => {
              if (filled(d, h)) return null;
              const id = `${d}:${h}`;
              return (
                <button key={id} type="button" data-cell={id} tabIndex={id === tabStop ? 0 : -1}
                  className={`tt-cell${armed === id ? ' armed' : ''}${inDrag(d, h) ? ' drag' : ''}${isFree(d, h) ? ' free' : ''}`}
                  style={place((i / hours.length) * 100, 100 / hours.length)}
                  aria-label={`Add commitment, ${DAYS[d]} ${clock(h * 60)}–${clock((h + 1) * 60)}`}
                  onPointerDown={(e) => {
                    pointer.current = e.pointerType;
                    if (e.pointerType === 'mouse' && e.button === 0) { e.preventDefault(); setDrag({ day: d, from: h, to: h }); }
                  }}
                  onFocus={() => setFocus(id)}
                  onClick={(e) => {
                    if (e.detail === 0) onAdd(d, h * 60, (h + 1) * 60); // keyboard
                    else if (pointer.current !== 'mouse') { if (armed === id) { setArmed(null); onAdd(d, h * 60, (h + 1) * 60); } else setArmed(id); }
                  }}
                  onKeyDown={(e) => {
                    const step = (flip ? { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] } : { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] })[e.key];
                    if (step) { e.preventDefault(); move(d, h, step[0], step[1]); }
                  }}>
                  <span>+ Add commitment</span>
                </button>
              );
            })}
            {lanes(overlay.filter((x) => x.l.day === d).map((x) => ({ ...x, start: x.l.start, end: x.l.end }))).map(({ item: { l, who }, lane, of }) => (
              <div key={`${who}|${lessonId(l)}`} className={`tt-ov${isSession(l) ? ' cm' : ''}`}
                style={place(...at(l), lane, of)}
                title={`${who}: ${isSession(l) ? l.commitment.name : `${l.code} ${l.lessonType} ${l.classNo}`}, ${clock(l.start)}–${clock(l.end)}`}>
                <span>{who}</span> {isSession(l) ? l.commitment.name : `${l.code} ${typeShort(l.lessonType)}`}
              </div>
            ))}
            {lanes(items).map(({ item: { l, alt }, lane, of }) => {
              const on = picked?.code === l.code && picked.type === l.lessonType && !alt;
              const box = stack(...at(l), lane);
              if (isSession(l)) return (
                <button key={lessonId(l)} type="button" className={`tt-lesson tt-cm${clashIds.has(lessonId(l)) ? ' clash' : ''}`} style={box}
                  aria-label={`${l.commitment.name}, ${typeLabel(l.commitment.type)}, ${DAYS[l.day]} ${clock(l.start)}–${clock(l.end)}${l.venue ? `, ${l.venue}` : ''}. Edit`}
                  onClick={() => onSession(l)}>
                  <b>{l.commitment.name}</b>
                  <span>{l.commitment.role ?? typeLabel(l.commitment.type)}</span>
                  <span className="v">{l.venue}</span>
                </button>
              );
              const held = !alt && !!carry?.moved && carry.id === lessonId(l);
              const movable = !alt && !locked(l.code, l.lessonType);
              return (
                <button key={lessonId(l) + (alt ? ':alt' : '')} type="button"
                  className={`tt-lesson${alt ? ' alt' : ''}${on ? ' on' : ''}${clashIds.has(lessonId(l)) && !alt ? ' clash' : ''}${movable && onMove ? ' movable' : ''}${held ? ' held' : ''}`}
                  style={{ ...box, '--c': `var(--mod-${colours[l.code] ?? 0})`, ...(held && carry ? { transform: `translate(${carry.dx}px, ${carry.dy}px)` } : {}) } as CSSProperties}
                  aria-label={alt ? `Switch to ${lessonLabel(l)}` : `${lessonLabel(l)}${locked(l.code, l.lessonType) ? ', locked' : ''}`}
                  aria-pressed={alt ? undefined : on}
                  onPointerDown={movable ? (e) => startCarry(e, l) : undefined}
                  onClick={() => { if (carried.current) { carried.current = false; return; } if (alt) onAlternative(l); else onPick(l); }}>
                  <b>{l.variant ?? l.code}</b>
                  <span>{typeShort(l.lessonType)} [{l.classNo}]{locked(l.code, l.lessonType) && !alt && <> <Icon name="lock" className="lk" /></>}</span>
                  <span className="v">{l.venue}</span>
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

/** Phones: the week as a list per day. */
const DayList = ({ lessons, colours, clashIds, monday, due = {}, onSession }: {
  lessons: Lesson[]; colours: Record<string, number>; clashIds: Set<string>; monday?: string; due?: Record<number, Deadline[]>; onSession: (s: Session) => void;
}) => {
  const days = [...new Set([...lessons.map((l) => l.day), ...Object.keys(due).map(Number)])].sort();
  if (!days.length) return <EmptyState look="quiet">Nothing to show this week.</EmptyState>;
  return (
    <div className="tt-days">
      {days.map((d) => (
        <section key={d} aria-label={DAYS[d]}>
          <h3>{DAYS[d]}{monday && <small> {bothForms(addDays(monday, d))}</small>}</h3>
          {due[d]?.map((x) => <p key={x.code + x.name} className="tt-due">Due: {x.code} {x.name}</p>)}
          <ul>
            {lessons.filter((l) => l.day === d).sort((a, b) => a.start - b.start).map((l) => isSession(l) ? (
              <li key={lessonId(l)} className={`cm${clashIds.has(lessonId(l)) ? ' clash' : ''}`}>
                <span className="t">{clock(l.start)}–{clock(l.end)}</span>
                <button type="button" className="w" onClick={() => onSession(l)}><b>{l.commitment.name}</b> {l.commitment.role ?? typeLabel(l.commitment.type)}
                  <small>{[l.venue, weeksLabel(l.weeks)].filter(Boolean).join(' · ')}</small></button>
              </li>
            ) : (
              <li key={lessonId(l)} className={clashIds.has(lessonId(l)) ? 'clash' : undefined} style={{ '--c': `var(--mod-${colours[l.code] ?? 0})` } as CSSProperties}>
                <span className="t">{clock(l.start)}–{clock(l.end)}</span>
                <span className="w"><b>{l.code}</b> {l.lessonType} {l.classNo}<small>{[l.venue, weeksLabel(l.weeks)].filter(Boolean).join(' · ')}</small></span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
};

/** The hours you and every overlay that is on are all free, Monday to Friday, 8am to 10pm. */
const FreeList = ({ slots, names, week }: { slots: Slot[]; names: string[]; week: Week | null }) => (
  <div className="tt-free" aria-label="Free for everyone">
    <h3>Free for you and {names.join(', ')}{week ? `, ${week.label}` : ', typical week'}</h3>
    {slots.length ? (
      <ul>{DAYS.slice(0, 5).map((day, d) => {
        const runs = slots.filter((f) => f.day === d);
        return runs.length ? <li key={day}><b>{day}</b> {runs.map((f) => `${clock(f.start)}–${clock(f.end)}`).join(', ')}</li> : null;
      })}</ul>
    ) : <p>No hour between 8am and 10pm on a weekday is free for everyone.</p>}
  </div>
);

/** The typical week, or one week of the term (today's marked). */
const WeekPicker = ({ weeks, value, thisWeek, onChange }: {
  weeks: Week[]; value: string | null; thisWeek: string | null; onChange: (label: string | null) => void;
}) => (
  <div className="tt-weeks">
    <div role="group" aria-label="Week on show" className="ui-pills tt-weekpills">
      <button type="button" aria-pressed={value === null} className={value === null ? 'on' : undefined} onClick={() => onChange(null)}>Weekly</button>
      {weeks.map((w) => (
        <button key={w.label} type="button" aria-pressed={value === w.label} className={`${value === w.label ? 'on' : ''}${w.label === thisWeek ? ' now' : ''}`.trim() || undefined}
          title={`${bothForms(w.monday)}${w.label === thisWeek ? ' · this week' : ''}`} aria-current={w.label === thisWeek ? 'date' : undefined}
          onClick={() => onChange(w.label)}>{w.label}</button>
      ))}
    </div>
  </div>
);

/** The Calculator's deadlines in the next two weeks. */
const DueSoon = ({ items }: { items: Deadline[] }) => (
  <section className="tt-cms tt-soon" aria-label="Due soon">
    <div className="tt-cms-head"><h3>Due soon</h3></div>
    <ul className="tt-cm-times">{items.map((d) => <li key={d.code + d.name + d.date}><b>{d.code}</b> {d.name}{d.weight ? ` (${d.weight}%)` : ''} · {bothForms(d.date)}</li>)}</ul>
  </section>
);

/** This term's commitments in the side list, under their own heading, a card each: each time, past
 * one-time events hidden unless asked for. */
const CommitmentList = ({ items, today, showPast, clashIds, sessions, onShowPast, onEdit }: {
  items: Commitment[]; today: string; showPast: boolean; clashIds: Set<string>; sessions: Session[];
  onShowPast: (on: boolean) => void; onEdit: (c: Commitment) => void;
}) => {
  const past = items.reduce((n, c) => n + c.entries.filter((e) => isPast(e, today)).length, 0);
  return (
    <section className="tt-cms" aria-label="Commitments this term">
      <div className="tt-cms-head"><h3 className="tt-side-head">Commitments</h3>
        {past > 0 && <Toggle checked={showPast} onChange={onShowPast}>Show past ({past})</Toggle>}</div>
      <div className="tt-side-cards">{items.map((c) => {
        const clash = sessions.some((x) => x.commitment.id === c.id && clashIds.has(lessonId(x)));
        const entries = c.entries.filter((e) => showPast || !isPast(e, today));
        return (
          <div key={c.id} className="tt-mod tt-cm-item" data-commitment={c.id}>
            <div className="tt-mod-head">
              <div className="nm"><b>{c.name}</b>{clash && <span className="tag bad">Clash</span>}
                <small>{[typeLabel(c.type), c.org, c.role].filter(Boolean).join(' · ')}</small></div>
              <IconButton kind="edit" label={`Edit ${c.name}`} onClick={() => onEdit(c)} />
            </div>
            {entries.length ? <ul className="tt-cm-times">{entries.map((e) => <li key={e.id} className={isPast(e, today) ? 'past' : undefined}>{entryLabel(e, bothForms)}</li>)}</ul>
              : <p className="tt-mod-note">{c.entries.length ? 'Only past times.' : 'No times yet.'}</p>}
          </div>
        );
      })}</div>
    </section>
  );
};

/** A mod in the side list: its classes (a choice per lesson type, each lockable), exam, AU. */
const ModPanel = ({ mod, load, lessons, choice, colour, hidden, locked, clashIds, onClass, onLock, onHide, onRemove, onSection, own, onOwn }: {
  mod: SyncEntry; load: TimetableLoad | undefined; lessons: Lesson[]; choice: Record<string, string>; colour: number;
  hidden: boolean; locked: string[]; clashIds: Set<string>;
  onClass: (type: string, classNo: string) => void; onLock: (type: string) => void; onHide: () => void; onRemove: () => void;
  onSection: (code: string) => void; own: boolean; onOwn: () => void;
}) => {
  const classes = classesOf(lessons);
  const ok = load?.status === 'ok' ? load.data : null;
  const clash = lessons.some((l) => clashIds.has(lessonId(l)));
  return (
    <div className={`tt-mod${hidden ? ' is-hidden' : ''}`} style={{ '--c': `var(--mod-${colour})` } as CSSProperties} data-code={mod.code}>
      <div className="tt-mod-head">
        <div className="nm"><b>{ok?.code ?? mod.code}</b>{clash && !hidden && <span className="tag bad">Clash</span>}
          <small>{mod.title || ok?.title || ''} · {mod.units} AU</small></div>
        <IconButton kind="edit" label={`Edit ${mod.code} lesson times`} onClick={onOwn} />
        <IconButton kind={hidden ? 'show' : 'hide'} label={hidden ? `Show ${mod.code}` : `Hide ${mod.code}`} pressed={hidden} onClick={onHide} />
        <IconButton kind="remove" label={`Remove ${mod.code} from the plan`} onClick={onRemove} />
      </div>
      {own ? <ul className="tt-cm-times">{lessons.map((l, i) => <li key={i}>{l.lessonType} · {DAY_SHORT[l.day]} {clock(l.start)}–{clock(l.end)}</li>)}</ul>
        : !load ? <p className="tt-mod-note">Loading lessons…</p>
        : load.status === 'offline' ? <p className="tt-mod-note">Offline: no lessons kept for this module.</p>
          : load.status === 'none' ? <p className="tt-mod-note">No lessons this semester.</p>
            : (
              <ul className="tt-types">
                {ok?.sections && ok.sections.length > 1 && (
                  <li>
                    <span className="ty">SEC</span>
                    <select className={fieldClass()} aria-label={`${mod.code} section`} value={ok.code} onChange={(e) => onSection(e.target.value)}>
                      {ok.sections.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </li>
                )}
                {[...classes].map(([type, byClass]) => {
                  const lock = locked.includes(type);
                  return (
                    <li key={type}>
                      <span className="ty" title={type}>{typeShort(type)}</span>
                      <select className={fieldClass()} aria-label={`${mod.code} ${type} class`} value={choice[type]} disabled={lock}
                        onChange={(e) => onClass(type, e.target.value)}>
                        {[...byClass].map(([no, ls]) => (
                          <option key={no} value={no}>{no} · {ls.map((l) => `${DAY_SHORT[l.day]} ${clock(l.start)}–${clock(l.end)}`).join(', ')}</option>
                        ))}
                      </select>
                      <IconButton kind={lock ? 'lock' : 'unlock'} pressed={lock} label={lock ? `Unlock ${mod.code} ${type}` : `Lock ${mod.code} ${type}`} onClick={() => onLock(type)} />
                    </li>
                  );
                })}
              </ul>
            )}
      {ok && <p className="tt-exam">{ok.semester.examDate ? <>Exam: {examLabel({ date: ok.semester.examDate, duration: ok.semester.examDuration ?? 120 })}</> : 'No exam listed'}</p>}
    </div>
  );
};

/** Add a mod to this term (and so to the plan): search NUSMods by code or title. */
const AddMod = ({ onAdd, here }: { onAdd: (code: string, title: string) => { message: string; move?: () => void } | null; here: string }) => {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<NusModsModuleSummary[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'offline'>('idle');
  const [error, setError] = useState<{ message: string; move?: () => void } | null>(null);
  const [active, setActive] = useState(0);
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    if (q.trim().length < 2) { setItems([]); setState('idle'); return; }
    setState('loading');
    const t = setTimeout(() => {
      searchNusModsModules(q, 8).then((r) => { if (n === seq.current) { setItems(r.items); setActive(0); setState('idle'); } })
        .catch(() => { if (n === seq.current) { setItems([]); setState('offline'); } });
    }, 150);
    return () => clearTimeout(t);
  }, [q]);
  const pick = (m: NusModsModuleSummary) => {
    const err = onAdd(m.moduleCode, m.title);
    setQ(''); setItems([]);
    if (err) setError(err); else close();
  };
  const [open, setOpen] = useState(false);
  const close = () => { setOpen(false); setQ(''); setItems([]); setError(null); };
  return (
    <div className="tt-add">
      <Button look="line" icon="plus" aria-haspopup="dialog" onClick={() => setOpen(true)}>Add module</Button>
      {open && (
      <Dialog size="md" title="Add module" subtitle={here} onClose={close} actions={[{ label: 'Done', onClick: close, variant: 'secondary' }]}>
      <input id="tt-q" className={fieldClass()} value={q} placeholder="Module code or title" aria-label="Module code or title" autoComplete="off" spellCheck={false} autoFocus
        role="combobox" aria-expanded={items.length > 0} aria-controls="tt-results"
        onChange={(e) => { setQ(e.target.value); setError(null); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          if (e.key === 'Enter' && items[active]) { e.preventDefault(); pick(items[active]); }
        }} />
      {items.length > 0 && (
        <ul id="tt-results" role="listbox" className="tt-results">
          {items.map((m, i) => (
            <li key={m.moduleCode} role="option" aria-selected={i === active}>
              <Button look="ghost" className="tt-result" onClick={() => pick(m)}><b>{m.moduleCode}</b> {m.title}</Button>
            </li>
          ))}
        </ul>
      )}
      {state === 'offline' && <p className="tt-mod-note">Offline: NUSMods search needs a connection.</p>}
      {error && (
        <p className="tt-err" role="alert">{error.message}
          {error.move && <Button look="line" className="tt-move" onClick={() => { error.move!(); close(); }}>Move it to {here}</Button>}
        </p>
      )}
      </Dialog>
      )}
    </div>
  );
};


/** Generate Timetable, at the top right: each press applies a new arrangement; Add criteria, inside it,
 * opens the preferences; Exam View under it, then the CourseReg Simulator. */
const Arrange = ({ prefs, onPrefs, onArrange, disabled, onUndo, exams, onExams, types }: {
  prefs: ArrangePrefs; types: string[]; onPrefs: (p: ArrangePrefs) => void; onArrange: () => void; disabled: boolean; onUndo?: () => void;
  exams: boolean; onExams: (on: boolean) => void;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="tt-arrange">
      <GenerateBlock label="Generate Timetable" onGenerate={onArrange} disabled={disabled} onUndo={onUndo} criteria={Object.keys(prefs).length} onCriteria={() => setOpen(true)} />
      <ViewButton on={exams} onChange={onExams}>Exam View</ViewButton>
      {/* the CourseReg Simulator, drawn here by the Planner (it needs the plan's programmes) */}
      <div id="tt-coursereg" className="tt-coursereg" />
      {open && <Criteria prefs={prefs} onChange={onPrefs} onClose={() => setOpen(false)} types={types} />}
    </div>
  );
};

const examDay = (iso: string) => new Date(iso).toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Singapore' });
const examTime = (iso: string, plus = 0) => new Date(Date.parse(iso) + plus * 60_000).toLocaleTimeString('en-SG', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Singapore' });

/** The term's exams in date order, clashes marked; mods without a final exam listed after. */
const ExamList = ({ exams, mods }: { exams: Exam[]; mods: SyncEntry[] }) => {
  const list = examSchedule(exams);
  const without = mods.filter((m) => !exams.some((e) => e.code === m.code));
  const days = [...new Set(list.map((e) => examDay(e.date)))];
  return (
    <div className="tt-exams">
      {!list.length && <EmptyState look="quiet">No exam dates for this term's modules on NUSMods.</EmptyState>}
      {days.map((d) => (
        <section key={d}>
          <h3>{d}</h3>
          <ul>
            {list.filter((e) => examDay(e.date) === d).map((e) => (
              <li key={e.code} className={e.clashesWith.length ? 'clash' : undefined}>
                <span className="t">{examTime(e.date)}–{examTime(e.date, e.duration)}</span>
                <span><b>{e.code}</b> {mods.find((m) => m.code === e.code)?.title}
                  {e.clashesWith.length > 0 && <small>Clashes with {e.clashesWith.join(', ')}</small>}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {without.length > 0 && <p className="tt-mod-note">No final exam listed: {without.map((m) => m.code).join(', ')}.</p>}
    </div>
  );
};

/** The calendar file, or the same sent to Dateline: every meeting of the chosen lessons, and the exams, from week 1's Monday. */
const ExportDialog = ({ to, term, start, onStart, onClose, onExport }: {
  to: 'file' | 'dateline'; term: string; start: { date: string }; onStart: (d: string) => void; onClose: () => void; onExport: () => void;
}) => (
  <Dialog title={to === 'file' ? `Calendar file for ${term}` : `Send ${term} to Dateline`} subtitle={to === 'file' ? '.ics' : undefined} onClose={onClose} size="sm"
    actions={[{ label: 'Cancel', onClick: onClose, variant: 'secondary' }, { label: to === 'file' ? 'Download' : 'Send', onClick: onExport, variant: 'primary' }]}>
    <label className="ui-label" htmlFor="tt-week1">Monday of week 1</label>
    <input id="tt-week1" type="date" className={fieldClass()} value={start.date} onChange={(e) => { if (e.target.value) onStart(e.target.value); }} />
  </Dialog>
);

const toMinutes = (t: string) => (/^\d{2}:\d{2}$/.test(t) ? +t.slice(0, 2) * 60 + +t.slice(3, 5) : null);
/** The kinds of lesson a time can be, as NUSMods names them. */
const LESSON_KINDS = ['Lecture', 'Tutorial', 'Laboratory', 'Recitation', 'Sectional Teaching', 'Seminar-Style Module Class', 'Workshop', 'Lesson'];
const TEACHING_WEEKS = Array.from({ length: 13 }, (_, i) => i + 1);
type WeeksMode = 'teaching' | 'odd' | 'even' | 'chosen';
const weeksMode = (w?: number[]): WeeksMode => (!w ? 'teaching' : !w.length ? 'chosen'
  : w.every((n) => n % 2) && w.length === 7 ? 'odd' : w.every((n) => !(n % 2)) && w.length === 6 ? 'even' : 'chosen');

const blankTime = (): OwnLesson => ({ id: newId(), type: 'Lesson', day: 0, start: 10 * 60, end: 12 * 60 });
/** A module's own lesson times, laid out like a commitment's: a card per time. With none yet, one blank
 * time is ready to fill in; it is saved once the student changes it (only opening the dialog changes nothing). */
const OwnTimes = ({ code, term, times: initial, onChange, onClose }: { code: string; term: string; times: OwnLesson[]; onChange: (own: OwnLesson[]) => void; onClose: () => void }) => {
  // each change starts from the latest list, so quick changes never undo each other
  const latest = useRef(initial.length ? initial : [blankTime()]);
  const [times, setTimes] = useState(latest.current);
  const commit = (next: OwnLesson[]) => { latest.current = next; setTimes(next); onChange(next); };
  const set = (id: string, patch: Partial<OwnLesson>) => commit(latest.current.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  return (
    <Dialog size="md" title={code} subtitle={term} onClose={onClose}>
      {times.map((t, i) => {
        const kind = t.type.trim() || 'Lesson', mode = chosen[t.id] ? 'chosen' : weeksMode(t.weeks);
        return (
          <div key={t.id} className="cm-entry" role="group" aria-label={`Time ${i + 1}`}>
            <div className="cm-entry-head">
              <span className="ui-label">Time {i + 1}</span>
              <IconButton kind="remove" label={`Remove time ${i + 1}`} onClick={() => commit(latest.current.filter((x) => x.id !== t.id))} />
            </div>
            <div className="cm-row">
              <label className="cm-f"><span className="ui-label">Kind</span>
                <select className={fieldClass()} aria-label="Kind" value={kind} onChange={(e) => set(t.id, { type: e.target.value })}>
                  {[...new Set([...LESSON_KINDS, kind])].map((k) => <option key={k} value={k}>{k}</option>)}
                </select></label>
              <label className="cm-f"><span className="ui-label">Day</span>
                <select className={fieldClass()} aria-label="Day" value={t.day} onChange={(e) => set(t.id, { day: +e.target.value })}>
                  {DAYS.map((d, n) => <option key={d} value={n}>{d}</option>)}
                  <option value={EVERY_DAY}>Every day (Mon–Fri)</option>
                </select></label>
              <label className="cm-f cm-narrow"><span className="ui-label">From</span>
                <input className={fieldClass()} type="time" step={900} aria-label="From" value={clock(t.start)} onChange={(e) => { const m = toMinutes(e.target.value); if (m !== null) set(t.id, { start: m }); }} /></label>
              <label className="cm-f cm-narrow"><span className="ui-label">To</span>
                <input className={fieldClass()} type="time" step={900} aria-label="To" value={clock(t.end)} onChange={(e) => { const m = toMinutes(e.target.value); if (m !== null) set(t.id, { end: m }); }} /></label>
              <label className="cm-f"><span className="ui-label">Venue</span>
                <input className={fieldClass()} aria-label="Venue" value={t.venue ?? ''} onChange={(e) => set(t.id, { venue: e.target.value || undefined })} /></label>
            </div>
            {t.end <= t.start && <small className="tt-own-bad">Ends before it starts</small>}
            <div className="cm-repeat">
              <label className="cm-f"><span className="ui-label">Weeks</span>
                <select className={fieldClass()} aria-label="Weeks" value={mode} onChange={(e) => {
                  const m = e.target.value as WeeksMode;
                  setChosen((c) => ({ ...c, [t.id]: m === 'chosen' }));
                  set(t.id, { weeks: m === 'odd' ? TEACHING_WEEKS.filter((n) => n % 2) : m === 'even' ? TEACHING_WEEKS.filter((n) => !(n % 2)) : m === 'chosen' ? t.weeks : undefined });
                }}>
                  {(['teaching', 'odd', 'even', 'chosen'] as const).map((m) => <option key={m} value={m}>{REPEAT_LABELS[m]}</option>)}
                </select></label>
              {mode === 'chosen' && (
                <div className="cm-chips" role="group" aria-label="Weeks picked">
                  {TEACHING_WEEKS.map((n) => {
                    const on = !!t.weeks?.includes(n);
                    return <PickChip key={n} square on={on} aria-pressed={on} onClick={() => {
                      const w = (latest.current.find((x) => x.id === t.id)?.weeks ?? []);
                      const next = on ? w.filter((x) => x !== n) : [...w, n].sort((a, b) => a - b);
                      set(t.id, { weeks: next });
                    }}>W{n}</PickChip>;
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })}
      <div className="tt-own-foot">
        <Button look="line" icon="plus" onClick={() => commit([...latest.current, blankTime()])}>Add time</Button>
        <Button look="ink" onClick={onClose}>Done</Button>
      </div>
    </Dialog>
  );
};
