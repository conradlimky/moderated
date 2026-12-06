/** The Timetable tab: the plan's mods in one semester, on a week grid (a list per day on phones).
 * One class per lesson type; click a lesson to see its other classes faintly and pick one; lock
 * lessons, hide mods; clashes, exams, AU and contact hours. Every change is saved at once. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { ayShort } from '@shared/common';
import { academicTerm, HOME_KEY, readHomeProfile, yearOfStudy } from '@shared/host';
import { changeLedger, LEDGER_KEY, readLedger, type SyncEntry } from '@shared/moduleSync';
import { loadTimetable, pruneTimetableCache, searchNusModsModules, TIMETABLE_CACHE_PREFIX, type NusModsModuleSummary, type TimetableLoad } from '@shared/nusmods';
import * as storage from '@shared/storage';
import { useIsMobile } from '../hooks/useIsMobile';
import { listedUnits } from '../lib/courses';
import { Found } from '../lib/found';
import {
  acadYearOf, arrange, assignColours, examSchedule, termStart, toIcs, chosenLessons, classesOf, clashes, clock, contactHours, DAY_SHORT, DAYS, examClashes, examLabel,
  gridShape, lanes, lessonsOf, parseTerm, resolveChoice, termKey, termName, typeShort, weeksLabel, type ArrangeResult, type Exam, type Lesson,
} from '../lib/timetable';
import { Button, Dialog, EmptyState, Icon, IconButton, Segmented, Toggle, fieldClass } from '../ui';
import { downloadFile } from '../lib/download';
import { dropChoice, readTimetable, TIMETABLE_KEY, updateChoice, writeTimetable, type ArrangePrefs, type ModChoice, type TimetableState } from './state';
import './timetable.css';

const lessonId = (l: Lesson) => `${l.code}|${l.lessonType}|${l.classNo}|${l.day}|${l.start}`;
const hoursLabel = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)} h`;

/** The terms to choose from: four years of two semesters (more when the plan has later years),
 * and a special term when the plan has mods in it or it is on show. */
const termsOf = (ledger: SyncEntry[], view: string, now: number) => {
  const years = Math.max(4, now, ...ledger.map((e) => e.year));
  const used = new Set([...ledger.map((e) => termKey(e.year, e.sem)), view]);
  const out: string[] = [];
  for (let y = 1; y <= years; y++) for (let s = 1; s <= 4; s++) if (s <= 2 || used.has(termKey(y, s))) out.push(termKey(y, s));
  return out;
};

export const TimetableApp = () => {
  const [state, setState] = useState<TimetableState>(readTimetable);
  const [book, setBook] = useState(readLedger);
  const [home, setHome] = useState(readHomeProfile);
  const [cacheTick, setCacheTick] = useState(0);
  useEffect(() => storage.subscribe((k) => {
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
  const mods = useMemo(() => ledger.filter((e) => e.year === year && e.sem === sem).sort((a, b) => a.code.localeCompare(b.code)), [ledger, year, sem]);
  const codes = mods.map((m) => m.code).join(',');
  const saved = state.terms[view] ?? {};

  // each mod's lessons for this term, from NUSMods (kept in the browser, fetched again daily)
  const [loads, setLoads] = useState<Record<string, TimetableLoad | undefined>>({});
  useEffect(() => {
    let live = true;
    setLoads((was) => Object.fromEntries(mods.map((m) => [m.code, was[m.code]])));
    for (const m of mods) void loadTimetable(m.code, ay, sem).then((r) => { if (live) setLoads((was) => ({ ...was, [m.code]: r })); });
    return () => { live = false; };
  }, [codes, ay, sem, cacheTick]); // eslint-disable-line react-hooks/exhaustive-deps

  const lessons = useMemo(() => Object.fromEntries(mods.map((m) => {
    const r = loads[m.code];
    return [m.code, r?.status === 'ok' ? lessonsOf(m.code, r.data.semester) : []];
  })), [mods, loads]);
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

  // Auto-arrange: each press finds another arrangement of the shown mods' unlocked lessons, as good
  // as the first (no more clashes, preferences met as well), never one already found. It is shown
  // on the grid; Back and Forward go through those found; only the one picked is applied and saved.
  // Hidden mods and locked lessons stay as they are.
  const prefs = state.prefs ?? {};
  const arrangeable = shown.filter((m) => lessons[m.code]?.length);
  const lockedOf = Object.fromEntries(arrangeable.map((m) => [m.code, saved[m.code]?.locked ?? []]));
  const [found, setFound] = useState<{ list: ArrangeResult[]; at: number; none?: boolean } | null>(null);
  const basis = JSON.stringify([view, lockedOf, prefs, arrangeable.map((m) => m.code)]);
  useEffect(() => setFound(null), [basis]);
  const previewing = found?.list[found.at] ?? null;
  const shownChoice = previewing ? { ...choice, ...previewing.choice } : choice;
  const chosen = shown.flatMap((m) => chosenLessons(lessons[m.code], shownChoice[m.code]));
  const clashing = clashes(chosen);
  const clashIds = new Set(clashing.flatMap(([a, b]) => [lessonId(a), lessonId(b)]));
  const exams: Exam[] = mods.flatMap((m) => {
    const r = loads[m.code];
    return r?.status === 'ok' && r.data.semester.examDate ? [{ code: m.code, date: r.data.semester.examDate, duration: r.data.semester.examDuration ?? 120 }] : [];
  });
  const examClash = examClashes(exams);
  const au = mods.reduce((n, m) => n + (m.units || 0), 0);

  // the lesson clicked: its other classes show faintly until one is picked
  const [picked, setPicked] = useState<{ code: string; type: string } | null>(null);
  useEffect(() => setPicked(null), [view]);
  const isLocked = (code: string, type: string) => !!saved[code]?.locked?.includes(type);
  const alternatives = picked && !isLocked(picked.code, picked.type)
    ? lessons[picked.code]?.filter((l) => l.lessonType === picked.type && l.classNo !== choice[picked.code]?.[picked.type]) ?? []
    : [];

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
  const setPref = (k: keyof ArrangePrefs, on: boolean) => save({ ...state, prefs: { ...prefs, [k]: on } });
  const findArrangement = () => {
    const list = found?.list ?? [];
    const r = arrange(Object.fromEntries(arrangeable.map((m) => [m.code, lessons[m.code]])), choice, lockedOf, prefs,
      { exclude: new Set(list.map((x) => x.key)), maxTier: list[0]?.tier });
    setFound(r ? { list: [...list, r], at: list.length } : { list, at: found?.at ?? 0, none: true });
    setPicked(null);
  };
  const [applied, setApplied] = useState<{ text: string; before: Record<string, ModChoice> } | null>(null);
  useEffect(() => setApplied(null), [view]);
  const useArrangement = () => {
    if (!previewing) return;
    let next = state;
    for (const [code, c] of Object.entries(previewing.choice)) next = updateChoice(next, view, code, (x) => ({ ...x, classes: { ...x.classes, ...c } }));
    save(next);
    setApplied({ text: `Applied: ${arrangeReport(previewing, prefs)}`, before: saved });
    setFound(null);
  };
  const undoArrange = () => {
    if (!applied) return;
    const now = readTimetable();
    save({ ...now, terms: { ...now.terms, [view]: applied.before } });
    setApplied(null);
  };

  // the exams view and the calendar file
  const mode = state.mode ?? 'week';
  const [exporting, setExporting] = useState(false);
  const known = termStart(ay, sem);
  const start = { date: state.weekOne?.[view] ?? known.date, estimate: !state.weekOne?.[view] && known.estimate };
  const downloadIcs = () => {
    const ics = toIcs(shown.map((m) => ({
      code: m.code, title: m.title, lessons: chosenLessons(lessons[m.code], choice[m.code]), exam: exams.find((e) => e.code === m.code),
    })), start.date, sem);
    downloadFile(`moderated-${termName(year, sem)}-${ay}.ics`, ics, 'text/calendar');
    setExporting(false);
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

  const offline = mods.filter((m) => loads[m.code]?.status === 'offline');
  const kept = mods.filter((m) => { const r = loads[m.code]; return r?.status === 'ok' && r.offline; });
  const estimates = mods.filter((m) => { const r = loads[m.code]; return r?.status === 'ok' && r.data.estimate; });
  const none = mods.filter((m) => loads[m.code]?.status === 'none');
  const mobile = useIsMobile();

  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicked(null); };

  return (
    <div className="tt" onKeyDown={onKey}>
      <div className="wrap">
        <div className="timecard" aria-label="Timetable"><span className="tc-slot" /><Found text="Timetable" salt="time" scr={['w', 'k', 'w']} /></div>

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
          </p>
        </div>

        <Notes offline={offline.map((m) => m.code)} kept={kept.map((m) => m.code)} estimates={estimates.map((m) => [m.code, (loads[m.code] as Extract<TimetableLoad, { status: 'ok' }>).data.acadYear])}
          none={none.map((m) => m.code)} clashes={clashing} examClashes={examClash} ay={ay} />

        <div className="tt-main">
          <section className="tt-card tt-grid-card" aria-label={`Timetable for ${termName(year, sem)}`}>
            {mods.length > 0 && (
              <div className="tt-tools">
                <Segmented label="Show" value={mode} onChange={(m) => save({ ...state, mode: m })}
                  options={[{ id: 'week', label: 'Week' }, { id: 'exams', label: `Exams${exams.length ? ` (${exams.length})` : ''}` }]} />
                <Button look="line" icon="calendar" onClick={() => setExporting(true)}>Calendar file</Button>
              </div>
            )}
            {!mods.length ? (
              <EmptyState>No modules in {termName(year, sem)} yet. Add one here or in the Planner.</EmptyState>
            ) : mode === 'exams' ? (
              <ExamList exams={exams} mods={mods} />
            ) : mobile ? (
              <DayList lessons={chosen} colours={colours} clashIds={clashIds} />
            ) : (
              <Grid chosen={chosen} alternatives={alternatives} colours={colours} clashIds={clashIds} picked={picked}
                locked={isLocked} onPick={(l) => !previewing && setPicked(picked?.code === l.code && picked.type === l.lessonType ? null : { code: l.code, type: l.lessonType })}
                onAlternative={(l) => setClass(l.code, l.lessonType, l.classNo)} />
            )}
            {!mobile && mode === 'week' && mods.length > 0 && <p className="tt-hint">{previewing ? 'Showing an arrangement Auto-arrange found. Use it, or close it to see your classes.' : picked ? (isLocked(picked.code, picked.type)
              ? `${picked.code} ${picked.type} is locked. Unlock it in the list to switch class.`
              : alternatives.length ? 'Pick one of the faint classes to switch to it, or press Escape.' : `${picked.code} ${picked.type} has no other class.`)
              : 'Click a lesson to see its other classes.'}</p>}
          </section>

          <aside className="tt-card tt-side" aria-label="Modules this term">
            <AddMod onAdd={addMod} here={termName(year, sem)} />
            {mods.length > 0 && (
              <ArrangeBox prefs={prefs} onPref={setPref} onFind={findArrangement} disabled={!arrangeable.length} found={found}
                onGo={(at) => found && setFound({ ...found, at })} onUse={useArrangement} onClose={() => setFound(null)}
                applied={applied?.text} onUndo={applied ? undoArrange : undefined} />
            )}
            {mods.map((m) => (
              <ModPanel key={m.code} mod={m} load={loads[m.code]} lessons={lessons[m.code]} choice={choice[m.code]} colour={colours[m.code]}
                hidden={!!saved[m.code]?.hidden} locked={saved[m.code]?.locked ?? []} clashIds={clashIds}
                onClass={(t, c) => setClass(m.code, t, c)} onLock={(t) => toggleLock(m.code, t)} onHide={() => toggleHidden(m.code)} onRemove={() => removeMod(m.code)} />
            ))}
          </aside>
        </div>
      </div>
      {exporting && (
        <ExportDialog term={termName(year, sem)} start={start} onStart={(d) => save({ ...state, weekOne: { ...state.weekOne, [view]: d } })}
          onClose={() => setExporting(false)} onDownload={downloadIcs} />
      )}
    </div>
  );
};

/** What the student should know: offline, estimates, mods without lessons, clashes. */
const Notes = ({ offline, kept, estimates, none, clashes: pairs, examClashes: examPairs, ay }: {
  offline: string[]; kept: string[]; estimates: [string, string][]; none: string[];
  clashes: [Lesson, Lesson][]; examClashes: [Exam, Exam][]; ay: string;
}) => {
  const list = (codes: string[]) => codes.join(', ');
  const notes: { kind: 'bad' | 'warn' | 'info'; text: string }[] = [];
  if (offline.length) notes.push({ kind: 'bad', text: `Offline: NUSMods can't be reached, and no lessons are kept on this device for ${list(offline)}. They appear once you're back online.` });
  if (kept.length) notes.push({ kind: 'warn', text: `Offline: showing the lessons kept on this device for ${list(kept)}. They update once NUSMods can be reached.` });
  if (estimates.length) notes.push({ kind: 'info', text: `Estimate: ${ayShort(ay)}'s timetable isn't published yet for ${list(estimates.map(([c]) => c))}, so these are ${list([...new Set(estimates.map(([, y]) => ayShort(y)))])}'s lessons. Times may change.` });
  if (none.length) notes.push({ kind: 'info', text: `NUSMods lists no lessons this semester for ${list(none)}.` });
  if (pairs.length) notes.push({ kind: 'bad', text: `${pairs.length === 1 ? 'Clash' : `${pairs.length} clashes`}: ${pairs.map(([a, b]) =>
    `${a.code} ${typeShort(a.lessonType)} ${a.classNo} and ${b.code} ${typeShort(b.lessonType)} ${b.classNo} (${DAY_SHORT[a.day]} ${clock(Math.max(a.start, b.start))}–${clock(Math.min(a.end, b.end))})`).join('; ')}.` });
  if (examPairs.length) notes.push({ kind: 'bad', text: `Exam ${examPairs.length === 1 ? 'clash' : 'clashes'}: ${examPairs.map(([a, b]) => `${a.code} and ${b.code} (${examLabel(a)})`).join('; ')}.` });
  if (!notes.length) return null;
  return <ul className="tt-notes">{notes.map((n, i) => <li key={i} className={n.kind} role={n.kind === 'bad' ? 'alert' : undefined}>{n.text}</li>)}</ul>;
};

const lessonLabel = (l: Lesson) => `${l.code} ${l.lessonType} ${l.classNo}, ${DAYS[l.day]} ${clock(l.start)}–${clock(l.end)}${l.venue ? `, ${l.venue}` : ''}, ${weeksLabel(l.weeks)}`;

/** The week grid: a column a day, an hour a row. */
const Grid = ({ chosen, alternatives, colours, clashIds, picked, locked, onPick, onAlternative }: {
  chosen: Lesson[]; alternatives: Lesson[]; colours: Record<string, number>; clashIds: Set<string>;
  picked: { code: string; type: string } | null; locked: (code: string, type: string) => boolean;
  onPick: (l: Lesson) => void; onAlternative: (l: Lesson) => void;
}) => {
  const shape = gridShape([...chosen, ...alternatives]);
  const span = (shape.to - shape.from) * 60;
  const hours = Array.from({ length: shape.to - shape.from }, (_, i) => shape.from + i);
  return (
    <div className="tt-grid" style={{ '--days': shape.days.length, '--hours': hours.length } as CSSProperties}>
      <div className="tt-corner" />
      {shape.days.map((d) => <div key={d} className="tt-day-head">{DAY_SHORT[d]}</div>)}
      <div className="tt-hours">{hours.map((h) => <span key={h}>{String(h).padStart(2, '0')}00</span>)}</div>
      {shape.days.map((d) => {
        const items = [...chosen.filter((l) => l.day === d).map((l) => ({ l, alt: false })), ...alternatives.filter((l) => l.day === d).map((l) => ({ l, alt: true }))]
          .map((x) => ({ ...x, start: x.l.start, end: x.l.end }));
        return (
          <div key={d} className="tt-col" aria-label={DAYS[d]}>
            {lanes(items).map(({ item: { l, alt }, lane, of }) => {
              const on = picked?.code === l.code && picked.type === l.lessonType && !alt;
              return (
                <button key={lessonId(l) + (alt ? ':alt' : '')} type="button"
                  className={`tt-lesson${alt ? ' alt' : ''}${on ? ' on' : ''}${clashIds.has(lessonId(l)) && !alt ? ' clash' : ''}`}
                  style={{ top: `${((l.start - shape.from * 60) / span) * 100}%`, height: `${((l.end - l.start) / span) * 100}%`,
                    left: `${(lane / of) * 100}%`, width: `${100 / of}%`, '--c': `var(--mod-${colours[l.code] ?? 0})` } as CSSProperties}
                  aria-label={alt ? `Switch to ${lessonLabel(l)}` : `${lessonLabel(l)}${locked(l.code, l.lessonType) ? ', locked' : ''}`}
                  aria-pressed={alt ? undefined : on}
                  onClick={() => (alt ? onAlternative(l) : onPick(l))}>
                  <b>{l.code}</b>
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
const DayList = ({ lessons, colours, clashIds }: { lessons: Lesson[]; colours: Record<string, number>; clashIds: Set<string> }) => {
  const days = [...new Set(lessons.map((l) => l.day))].sort();
  if (!days.length) return <EmptyState look="quiet">No lessons to show.</EmptyState>;
  return (
    <div className="tt-days">
      {days.map((d) => (
        <section key={d} aria-label={DAYS[d]}>
          <h3>{DAYS[d]}</h3>
          <ul>
            {lessons.filter((l) => l.day === d).sort((a, b) => a.start - b.start).map((l) => (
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

/** A mod in the side list: its classes (a choice per lesson type, each lockable), exam, AU. */
const ModPanel = ({ mod, load, lessons, choice, colour, hidden, locked, clashIds, onClass, onLock, onHide, onRemove }: {
  mod: SyncEntry; load: TimetableLoad | undefined; lessons: Lesson[]; choice: Record<string, string>; colour: number;
  hidden: boolean; locked: string[]; clashIds: Set<string>;
  onClass: (type: string, classNo: string) => void; onLock: (type: string) => void; onHide: () => void; onRemove: () => void;
}) => {
  const classes = classesOf(lessons);
  const ok = load?.status === 'ok' ? load.data : null;
  const clash = lessons.some((l) => clashIds.has(lessonId(l)));
  return (
    <div className={`tt-mod${hidden ? ' is-hidden' : ''}`} style={{ '--c': `var(--mod-${colour})` } as CSSProperties} data-code={mod.code}>
      <div className="tt-mod-head">
        <div className="nm"><b>{mod.code}</b>{clash && !hidden && <span className="tag bad">Clash</span>}{ok?.estimate && <span className="tag">Estimate · {ayShort(ok.acadYear)}</span>}
          <small>{mod.title || ok?.title || ''} · {mod.units} AU</small></div>
        <IconButton kind={hidden ? 'show' : 'hide'} label={hidden ? `Show ${mod.code}` : `Hide ${mod.code}`} pressed={hidden} onClick={onHide} />
        <IconButton kind="remove" label={`Remove ${mod.code} from the plan`} onClick={onRemove} />
      </div>
      {!load ? <p className="tt-mod-note">Loading lessons…</p>
        : load.status === 'offline' ? <p className="tt-mod-note">Offline: no lessons kept for this module.</p>
          : load.status === 'none' ? <p className="tt-mod-note">No lessons this semester.</p>
            : (
              <ul className="tt-types">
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
    setError(err);
    setQ(''); setItems([]);
  };
  return (
    <div className="tt-add">
      <label className="ui-label" htmlFor="tt-q">Add a module to this term</label>
      <input id="tt-q" className={fieldClass()} value={q} placeholder="Module code or title" autoComplete="off" spellCheck={false}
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
          {error.move && <Button look="line" className="tt-move" onClick={() => { error.move!(); setError(null); }}>Move it to {here}</Button>}
        </p>
      )}
    </div>
  );
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What an arrangement changes, in a sentence or two. */
const arrangeReport = (r: ArrangeResult, prefs: ArrangePrefs) => {
  const parts = [r.moves.length ? `${plural(r.moves.length, 'class', 'classes')} changed.` : 'Your classes as they are.'];
  parts.push(r.clashes ? `${plural(r.clashes, 'clash', 'clashes')} can't be avoided (locked lessons, or no other class fits).` : 'No clashes.');
  if (prefs.freeDay) parts.push(r.freeDay === null ? 'No weekday could be kept free.' : `${DAYS[r.freeDay]} is free.`);
  if (prefs.noEarly) parts.push(r.early ? `${plural(r.early, 'lesson')} still start${r.early === 1 ? 's' : ''} before 9am.` : 'Nothing before 9am.');
  return parts.join(' ');
};

/** Auto-arrange: the preferences (saved at once), the button, and the arrangements found. */
const ArrangeBox = ({ prefs, onPref, onFind, disabled, found, onGo, onUse, onClose, applied, onUndo }: {
  prefs: ArrangePrefs; onPref: (k: keyof ArrangePrefs, on: boolean) => void; onFind: () => void; disabled: boolean;
  found: { list: ArrangeResult[]; at: number; none?: boolean } | null; onGo: (at: number) => void; onUse: () => void; onClose: () => void;
  applied?: string; onUndo?: () => void;
}) => {
  const r = found?.list[found.at];
  return (
    <div className="tt-arrange" role="group" aria-label="Auto-arrange">
      <div className="tt-prefs">
        <Toggle tone="dark" checked={!!prefs.noEarly} onChange={(on) => onPref('noEarly', on)}>No lessons before 9am</Toggle>
        <Toggle tone="dark" checked={!!prefs.freeDay} onChange={(on) => onPref('freeDay', on)}>Keep a weekday free</Toggle>
        <Toggle tone="dark" checked={!!prefs.compact} onChange={(on) => onPref('compact', on)}>Keep lessons close together</Toggle>
      </div>
      <Button look="ink" icon="wand" onClick={onFind} disabled={disabled || !!found?.none}>{found?.list.length ? 'Another arrangement' : 'Auto-arrange'}</Button>
      <p className="tt-mod-note">Finds classes without clashes, a different set each time, as backups for CourseReg. Locked lessons and hidden modules stay as they are.</p>
      {found && (
        <div className="tt-found" role="status">
          {r && <p><b>Arrangement {found.at + 1} of {found.list.length}</b> (shown on the timetable): {arrangeReport(r, prefs)}</p>}
          {found.none && <p>{found.list.length ? `Found ${plural(found.list.length, 'arrangement')}; there are no others.` : 'No arrangement found.'}</p>}
          <div className="tt-found-bar">
            <Button look="line" onClick={() => onGo(found.at - 1)} disabled={found.at === 0} aria-label="Previous arrangement">‹ Back</Button>
            <Button look="line" onClick={() => onGo(found.at + 1)} disabled={found.at >= found.list.length - 1} aria-label="Next arrangement">Forward ›</Button>
            {r && <Button look="ink" onClick={onUse}>Use this</Button>}
            <Button look="ghost" onClick={onClose}>Close</Button>
          </div>
        </div>
      )}
      {applied && <p className="tt-arranged" role="status">{applied}{onUndo && <Button look="line" className="tt-move" onClick={onUndo}>Undo</Button>}</p>}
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

/** The calendar file: every meeting of the chosen lessons, and the exams, from week 1's Monday. */
const ExportDialog = ({ term, start, onStart, onClose, onDownload }: {
  term: string; start: { date: string; estimate: boolean }; onStart: (d: string) => void; onClose: () => void; onDownload: () => void;
}) => (
  <Dialog title={`Calendar file for ${term}`} subtitle="For Google Calendar, Apple Calendar or Outlook (.ics)" onClose={onClose} size="sm"
    actions={[{ label: 'Cancel', onClick: onClose, variant: 'secondary' }, { label: 'Download', onClick: onDownload, variant: 'primary' }]}>
    <label className="ui-label" htmlFor="tt-week1">Monday of week 1</label>
    <input id="tt-week1" type="date" className={fieldClass()} value={start.date} onChange={(e) => { if (e.target.value) onStart(e.target.value); }} />
    <p className="tt-mod-note">{start.estimate
      ? "Estimated: NUS's calendar for this term isn't in Moderated. Check it against NUS's academic calendar."
      : 'From NUS\'s academic calendar.'} Recess week (after week 6) is skipped. Hidden modules are left out.</p>
  </Dialog>
);
