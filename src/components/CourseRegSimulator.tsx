/** The Planner's CourseReg Simulator: for a term and a round (CourseReg Round 1–3, TutReg 1–3), the
 * bids to make (src/lib/coursereg.ts: main choices with reserves, or TutReg's ranked list), from the term's planned modules, the student's own
 * substitutes and order, what is allocated already, and the classes the Timetable has. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DndContext, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import type { Major, SecondaryProgramme, StudentSemester } from '@shared/types';
import { academicTerm, HOME_KEY, readHomeProfile, yearOfStudy } from '@shared/host';
import { loadTimetable, searchNusModsModules, type NusModsModuleSummary, type TimetableLoad } from '@shared/nusmods';
import * as storage from '@shared/storage';
import { listedUnits } from '../lib/courses';
import { termUnits } from '../lib/studyPlan';
import { isSectionCode } from '../lib/variants';
import { acadYearOf, classesOf, clock, DAY_SHORT, lessonsOf, termKey, termName, typeShort, type Lesson } from '../lib/timetable';
import { readTimetable, TIMETABLE_KEY } from '../timetable/state';
import { RULES } from '../lib/rules';
import {
  BIDS, chanceOver, courseBids, COURSEREG_KEY, fitShares, inRound, isTutReg, isTutType, liveKey, mainSlots, normalizeCourseReg, ordered, outlooks, priorityScore, rankBids, reportFor, reserveChance, roundUnits, rowOf, ROUNDS, simulate, standing, tierOf, winChance,
  type Bid, type BidOption, type CourseRegState, type DemandData, type LiveCounts, type Round, type Slot, type TermChoices,
} from '../lib/coursereg';
import { Button, Dialog, EmptyState, IconButton, PickChip, Segmented, fieldClass } from '../ui';

const isOwnModule = (code: string) => listedUnits(code) !== undefined && !isSectionCode(code);
const readState = () => normalizeCourseReg(storage.readJSON<unknown>(COURSEREG_KEY, null));
const BLANK: TermChoices = { extra: [], order: [], allocated: [] };
let demandFile: Promise<DemandData> | undefined;
const loadDemand = () => (demandFile ??= import('@shared/data/coursereg/demand.json').then((m) => (m.default ?? m) as unknown as DemandData));

// one decimal place; 100% and 0% only when certain
const pct = (p: number) => `${(p >= 1 ? 100 : p <= 0 ? 0 : Math.min(99.9, Math.max(0.1, p * 100))).toFixed(1)}%`;

/** A module's lessons this term, per variant: its own code, or each section's (ACC1701A, B…). */
type Variants = { code: string; title: string; variants: { code: string; lessons: Lesson[] }[] };
const loadVariants = async (code: string, ay: string, sem: number): Promise<Variants | 'none' | 'offline'> => {
  const first = await loadTimetable(code, ay, sem, { own: isOwnModule });
  if (first.status !== 'ok') return first.status;
  const all: TimetableLoad[] = first.data.sections?.length
    ? await Promise.all(first.data.sections.map((section) => loadTimetable(code, ay, sem, { section, own: isOwnModule })))
    : [first];
  const variants = all.flatMap((r) => (r.status === 'ok' ? [{ code: r.data.code, lessons: lessonsOf(code, r.data.semester, r.data.sections?.length ? r.data.code : undefined) }] : []));
  return { code, title: first.data.title, variants };
};

const when = (ls: Lesson[]) => ls.map((l) => `${DAY_SHORT[l.day]} ${clock(l.start)}–${clock(l.end)}`).join(', ');

export const CourseRegSimulator = ({ semesters, major, secondaries }: {
  semesters: StudentSemester[]; major: Major; secondaries: SecondaryProgramme[];
}) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="ui-view" aria-haspopup="dialog" onClick={() => setOpen(true)}>CourseReg Simulator</button>
      {open && <Simulator semesters={semesters} major={major} secondaries={secondaries} onClose={() => setOpen(false)} />}
    </>
  );
};

const Simulator = ({ semesters, major, secondaries, onClose }: {
  semesters: StudentSemester[]; major: Major; secondaries: SecondaryProgramme[]; onClose: () => void;
}) => {
  const [state, setState] = useState<CourseRegState>(readState);
  const [timetable, setTimetable] = useState(readTimetable);
  const [home, setHome] = useState(readHomeProfile);
  useEffect(() => storage.subscribe((k) => {
    if (k === null || k === COURSEREG_KEY) setState(readState());
    if (k === null || k === TIMETABLE_KEY) setTimetable(readTimetable());
    if (k === null || k === HOME_KEY) setHome(readHomeProfile());
  }), []);
  const save = (next: CourseRegState) => { setState(next); storage.writeJSON(COURSEREG_KEY, next); };

  // the regular semesters of the plan; the next one to start is on show until the student picks one
  const now = academicTerm();
  const matric = home?.matric ?? `${now.year}-${now.year + 1}`;
  const nowYear = yearOfStudy(matric) ?? 1;
  const terms = semesters.filter((s) => s.sem <= 2).map((s) => termKey(s.year, s.sem)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const next = now.sem === 1 ? termKey(nowYear, 2) : termKey(nowYear + 1, 1);
  const term = state.term && terms.includes(state.term) ? state.term : terms.includes(next) ? next : terms[0];
  const round: Round = state.round ?? 'Round 1';
  const [year, sem] = (term ?? '1-1').split('-').map(Number);
  const ay = acadYearOf(year, matric);
  const choices = (term && state.terms[term]) || BLANK;
  const change = (f: (c: TermChoices) => TermChoices) => term && save({ ...state, term, terms: { ...state.terms, [term]: f(choices) } });

  const planned = semesters.find((s) => s.year === year && s.sem === sem)?.modules ?? [];
  const codes = ordered([...new Set([...planned.map((m) => m.code), ...choices.extra])], choices.order);
  const allocated = new Set(choices.allocated);
  const tiers = useMemo(() => Object.fromEntries(codes.map((c) => [c, tierOf(c, major, secondaries)])), [codes.join(), major, secondaries]); // eslint-disable-line react-hooks/exhaustive-deps

  // every module's lessons this term, every section of it
  const [loads, setLoads] = useState<Record<string, Variants | 'none' | 'offline' | undefined>>({});
  useEffect(() => {
    let live = true;
    for (const c of codes) if (!loads[`${ay}:${sem}:${c}`]) void loadVariants(c, ay, sem).then((r) => { if (live) setLoads((was) => ({ ...was, [`${ay}:${sem}:${c}`]: r })); });
    return () => { live = false; };
  }, [codes.join(), ay, sem]); // eslint-disable-line react-hooks/exhaustive-deps
  const of = (c: string) => { const r = loads[`${ay}:${sem}:${c}`]; return typeof r === 'object' ? r : undefined; };
  const pending = codes.some((c) => loads[`${ay}:${sem}:${c}`] === undefined);
  const offline = codes.filter((c) => loads[`${ay}:${sem}:${c}`] === 'offline');
  const saved = (term && timetable.terms[term]) || {};
  const titleOf = (c: string) => planned.find((m) => m.code === c)?.name ?? of(c)?.title ?? c;

  // a module's classes taken (the Timetable's, else the first of each type) and the variant they are in
  const taken = (c: string) => {
    const v = of(c);
    if (!v?.variants.length) return { lessons: [] as Lesson[], variant: undefined };
    const variant = v.variants.find((x) => x.code === saved[c]?.section) ?? v.variants[0];
    const byType = classesOf(variant.lessons);
    const lessons = [...byType].flatMap(([t, classes]) => classes.get(saved[c]?.classes?.[t] ?? '') ?? [...classes.values()][0]);
    return { lessons, variant };
  };

  // NUS's last Demand and Allocation Report for this round
  const [demand, setDemand] = useState<DemandData>({});
  useEffect(() => { void loadDemand().then(setDemand); }, []);
  const report = reportFor(demand, `${ay.slice(0, 4)}-${sem}`, round);

  // what CourseReg shows now, typed by the student; the bids wait for them to leave the boxes, so
  // the list keeps still while they type
  const live = choices.live?.[round] ?? {};
  const [typing, setTyping] = useState<LiveCounts | null>(null);
  const settled = typing ?? live, liveNow = JSON.stringify(settled);
  // every class of the term's modules, by the name its live counts are kept under
  const classes = useMemo(() => new Map(codes.flatMap((c) => (of(c)?.variants ?? []).flatMap((v) => {
    const main = [...classesOf(v.lessons)].find(([t]) => !isTutType(t));
    return main ? [...main[1]].map(([classNo, lessons]) => ({ code: c, variant: v.code !== c ? v.code : undefined, lessonType: main[0], classNo, lessons })) : [];
  })).map((o): [string, BidOption] => [liveKey(o), o])), [codes.join(), loads, ay, sem]); // eslint-disable-line react-hooks/exhaustive-deps
  const seen = useMemo(() => outlooks(settled, (k) => { const o = classes.get(k); return o && rowOf(report, o); }), [liveNow, classes, report]); // eslint-disable-line react-hooks/exhaustive-deps
  // a class's chance at a rank, by the live counts, else the report
  const chanceOf = (o: BidOption, rank: number, reserve?: boolean) => {
    const row = rowOf(report, o), outlook = seen.get(liveKey(o)) ?? (row && [row]);
    return outlook && chanceOver(reserve ? reserveChance : winChance, standing(priorityScore(tiers[o.code], year, rank)), outlook);
  };

  const considered = state.timetable !== false;
  // a module's AU this term, and the most the round's allocated and main choices come to
  const unitsOf = (c: string) => termUnits(c, planned.find((m) => m.code === c)?.mcs ?? listedUnits(c) ?? 4);
  const cap = roundUnits(round, RULES.semesterLoad.max);
  const { bids, held, heldUnits, fit, over } = useMemo(() => {
    if (!term) return { bids: [] as Bid[], held: [] as Lesson[], heldUnits: 0, fit: undefined, over: [] as string[] };
    const tut = isTutReg(round);
    // TutReg: the modules held (planned ones, and substitutes allocated); CourseReg: the ones still to get
    const mods = tut ? codes.filter((c) => planned.some((m) => m.code === c) || allocated.has(c))
      : codes.filter((c) => !allocated.has(c) && inRound(round, tiers[c]));
    const heldMods = tut ? mods : codes.filter((c) => allocated.has(c));
    const held = heldMods.flatMap((c) => taken(c).lessons.filter((l) => !isTutType(l.lessonType) || (tut && allocated.has(`${c}:${l.lessonType}`))));
    const slots: Slot[] = [];
    for (const c of mods) {
      const v = of(c);
      if (!v) continue;
      if (tut) {
        const { variant } = taken(c);
        for (const [t, classes] of variant ? classesOf(variant.lessons) : []) {
          if (!isTutType(t) || allocated.has(`${c}:${t}`)) continue;
          const options: BidOption[] = [...classes].map(([classNo, lessons]) => ({ code: c, variant: variant!.code !== c ? variant!.code : undefined, lessonType: t, classNo, lessons }));
          const at = options.findIndex((o) => o.classNo === saved[c]?.classes?.[t]);
          slots.push({ key: `${c}:${t}`, options, preferred: at < 0 ? undefined : at });
        }
      } else {
        // a class of the module's first lesson type that comes with it (a lecture or sectional group), in every section
        const options: BidOption[] = v.variants.flatMap((x): BidOption[] => {
          const main = [...classesOf(x.lessons)].find(([t]) => !isTutType(t));
          const variant = x.code !== c ? x.code : undefined;
          return main ? [...main[1]].map(([classNo, lessons]) => ({ code: c, variant, lessonType: main[0], classNo, lessons })) : [{ code: c, variant, lessons: [] }];
        });
        // the Timetable's section and class, when the student picked one there
        const at = !saved[c]?.section && !saved[c]?.classes ? -1 : options.findIndex((o) => (o.variant ?? c) === taken(c).variant?.code
          && (!o.lessonType || o.classNo === (saved[c]?.classes?.[o.lessonType] ?? o.classNo)));
        slots.push({ key: c, options: options.length ? options : [{ code: c, lessons: [] }], preferred: at < 0 ? undefined : at });
      }
    }
    const heldUnits = tut ? 0 : heldMods.reduce((n, c) => n + unitsOf(c), 0);
    // with the timetable considered: how well each class fits the clash-free timetables
    const fitOf = (of: Slot[]) => (considered ? fitShares(of, held, timetable.prefs) : undefined);
    if (tut) {
      const fit = fitOf(slots);
      return { bids: rankBids(slots, held, BIDS, undefined, fit?.shares), held, heldUnits, fit, over: [] };
    }
    const main = mainSlots(slots, held, unitsOf, cap - heldUnits), rest = slots.filter((s) => !main.includes(s));
    const fit = fitOf(main);
    return { bids: courseBids(main, rest, held, report || seen.size ? (o, i, reserve) => chanceOf(o, i + 1, reserve) : undefined, fit?.shares), held, heldUnits, fit, over: rest.map((s) => s.key) };
  }, [term, round, codes.join(), choices.allocated.join(), loads, saved, report, seen, considered, timetable.prefs]); // eslint-disable-line react-hooks/exhaustive-deps

  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const list = codes.filter((c) => c !== active.id);
    list.splice(list.indexOf(String(over.id)) + (codes.indexOf(String(active.id)) < codes.indexOf(String(over.id)) ? 1 : 0), 0, String(active.id));
    change((c) => ({ ...c, order: list }));
  };
  const toggle = (key: string) => change((c) => ({ ...c, allocated: c.allocated.includes(key) ? c.allocated.filter((k) => k !== key) : [...c.allocated, key] }));
  const tut = isTutReg(round);

  // how many of the clash-free timetables hold a bid's class
  const fitCount = (b: Bid) => (b.reserveOf && b.reserveOf !== b.slot ? undefined : [...fit?.counts ?? []].find(([o]) => o.code === b.code && o.variant === b.variant && o.lessonType === b.lessonType && o.classNo === b.classNo)?.[1] ?? 0);
  // the bids' Priority Scores, and a simulation of the round
  const scored = bids.map((b) => priorityScore(tiers[b.code], year, b.rank));
  const mains = bids.filter((b) => !b.reserveOf);
  const mainUnits = heldUnits + mains.reduce((n, b) => n + unitsOf(b.code), 0);
  const runKey = JSON.stringify([round, bids.map((b) => [b.slot, b.variant, b.classNo, b.reserveOf]), heldUnits, liveNow]);
  const [run, setRun] = useState<{ key: string; result: ReturnType<typeof simulate> } | null>(null);
  const result = run?.key === runKey ? run.result : undefined;
  const runSimulation = () => setRun({ key: runKey, result: simulate(bids, bids.map((b) => chanceOf(b, b.rank, !!b.reserveOf)),
    { held, heldUnits, units: unitsOf, maxUnits: cap }) });

  // the boxes for a class's live counts, NUS's last report showing where one is empty
  const setLive = (key: string, field: 'vacancy' | 'selected', text: string) => change((c) => {
    const { [field]: _, ...rest } = live[key] ?? {}, { [key]: __, ...others } = live;
    const next = /^\d{1,4}$/.test(text) ? { ...rest, [field]: Number(text) } : rest;
    return { ...c, live: { ...c.live, [round]: Object.keys(next).length ? { ...others, [key]: next } : others } };
  });
  const liveBoxes = (o: BidOption) => {
    const key = liveKey(o), row = rowOf(report, o);
    const box = (label: string, field: 'vacancy' | 'selected', last: number | string | undefined) => (
      <label>{label}
        <input className={fieldClass('num')} data-live inputMode="numeric" maxLength={4} autoComplete="off" aria-label={`${label} ${key}`}
          value={live[key]?.[field] ?? ''} placeholder={last === undefined ? '' : String(last)} onChange={(e) => setLive(key, field, e.target.value.trim())}
          onFocus={() => setTyping((t) => t ?? live)} onBlur={(e) => { if (!(e.relatedTarget instanceof HTMLElement && 'live' in e.relatedTarget.dataset)) setTyping(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      </label>
    );
    return <span className="cr-live">{box('Selected', 'selected', row?.[1])}{box('Vacancy', 'vacancy', row ? row[0] ?? 'Full' : undefined)}</span>;
  };
  // classes with live counts that the list has no place for, kept in reach
  const listed = new Set(bids.map(liveKey));
  const unlisted = tut ? [] : [...classes].filter(([k, o]) => live[k] && !listed.has(k) && !allocated.has(o.code));

  // a bid's class, chance, times and figures (a reserve shares its main choice's Priority Score)
  const bidLines = (b: Bid) => {
    const i = bids.indexOf(b), s = scored[i], n = fitCount(b);
    return (<>
      <span><b>{b.variant ?? b.code}</b> {b.lessonType && `${typeShort(b.lessonType)} ${b.classNo}`}
        {result?.bids[i] !== undefined && <span className="cr-chance">{pct(result.bids[i]!)}</span>}</span>
      <span className="cr-when">{when(b.lessons)}{fit && n !== undefined && <> · In {n} of {fit.total} timetables</>}</span>
      {!tut && (
        <span className="cr-score">
          {!b.reserveOf && <span title="Priority Score: category × year × rank">Score {s.score} <i>{s.a} × {s.b} × {s.c}</i></span>}
          {b.classNo && liveBoxes(b)}
        </span>
      )}
    </>);
  };

  return (
    <Dialog size="lg" title="CourseReg Simulator" subtitle={term ? termName(year, sem) : undefined} onClose={onClose} actions={[{ label: 'Done', onClick: onClose, variant: 'secondary' }]}>
      {!term ? <EmptyState>Add modules to a semester in your plan first.</EmptyState> : (
        <div className="cr">
          <div className="cr-top">
            <label className="ui-label" htmlFor="cr-term">Term</label>
            <select id="cr-term" className={fieldClass()} value={term} onChange={(e) => save({ ...state, term: e.target.value })}>
              {terms.map((t) => { const [y, s] = t.split('-').map(Number); return <option key={t} value={t}>{termName(y, s)}</option>; })}
            </select>
            <Segmented label="Round" look="pills" value={round} onChange={(r) => save({ ...state, round: r })} options={ROUNDS.map((r) => ({ id: r, label: r }))} />
            <PickChip on={considered} onClick={() => save({ ...state, timetable: !considered })}>Consider timetable</PickChip>
          </div>
          <div className="cr-cols">
            <section aria-label="Modules">
              <h3 className="cr-h">Modules</h3>
              <DndContext sensors={sensors} onDragEnd={onDragEnd}>
                <ol className="cr-mods">
                  {codes.map((c) => {
                    const extra = !planned.some((m) => m.code === c);
                    const tutTypes = [...new Set(taken(c).lessons.map((l) => l.lessonType))].filter(isTutType);
                    return (
                      <DragRow key={c} id={c} className={!tut && (allocated.has(c) || !inRound(round, tiers[c])) ? 'cr-off' : undefined}>
                        {(handle) => (<>
                          {handle}
                          <span className="cr-mod"><b>{c}</b> <span>{titleOf(c)}</span></span>
                          {over.includes(c) && <span className="cr-over">Over {cap} AU</span>}
                          <span className="cr-tier">{tiers[c]}</span>
                          {result?.slots[c] !== undefined && <span className="cr-chance">{pct(result.slots[c]!)}</span>}
                          {tut
                            ? tutTypes.map((t) => <PickChip key={t} on={allocated.has(`${c}:${t}`)} onClick={() => toggle(`${c}:${t}`)} title={`${t} allocated`}>{typeShort(t)}</PickChip>)
                            : <PickChip on={allocated.has(c)} onClick={() => toggle(c)}>Allocated</PickChip>}
                          {extra && <IconButton kind="remove" quiet label={`Remove ${c}`} onClick={() => change((x) => ({ ...x, extra: x.extra.filter((e) => e !== c), allocated: x.allocated.filter((k) => k !== c && !k.startsWith(`${c}:`)) }))} />}
                        </>)}
                      </DragRow>
                    );
                  })}
                </ol>
              </DndContext>
              <AddModule have={codes} onAdd={(code) => change((x) => ({ ...x, extra: [...x.extra, code] }))} />
            </section>
            <section aria-label="Bids">
              <h3 className="cr-h">{tut ? <>Bids <span>{bids.length}/{BIDS}</span></> : <>Main list <span>{mainUnits}/{cap} AU</span></>}</h3>
              {(report || seen.size > 0) && bids.length > 0 && !pending && (
                <div className="cr-run">
                  <Button look="pin" onClick={runSimulation}>Run simulation</Button>
                  {result?.all !== undefined && <span className="cr-all" aria-label="Chance of every module">All modules <b>{pct(result.all)}</b></span>}
                </div>
              )}
              {offline.length > 0 && <p className="cr-warn">Offline: {offline.join(', ')}</p>}
              {pending ? <EmptyState look="quiet">Loading lessons from NUSMods</EmptyState>
                : !bids.length ? <EmptyState look="quiet">Nothing to bid for</EmptyState> : (
                <ol className="cr-bids">
                  {mains.map((m) => {
                    const reserves = bids.filter((b) => b.reserveOf === m.slot);
                    return (
                      <li key={m.rank}>
                        <span className="cr-rank">{m.rank}</span>
                        {bidLines(m)}
                        {reserves.length > 0 && (
                          <ol className="cr-reserves" aria-label={`Reserves for ${m.code}`}>
                            {reserves.map((b, n) => <li key={n}><span className="cr-tag">Reserve {n + 1}</span>{bidLines(b)}</li>)}
                          </ol>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
              {unlisted.length > 0 && !pending && (<>
                <h3 className="cr-h cr-rest">Other classes</h3>
                <ul className="cr-reserves" aria-label="Other classes">
                  {unlisted.map(([k, o]) => <li key={k}><span><b>{o.variant ?? o.code}</b> {typeShort(o.lessonType!)} {o.classNo}</span><span className="cr-score">{liveBoxes(o)}</span></li>)}
                </ul>
              </>)}
            </section>
          </div>
        </div>
      )}
    </Dialog>
  );
};

/** One module the student drags (by its handle) onto another to reorder. */
const DragRow = ({ id, children, className }: { id: string; children: (handle: ReactNode) => ReactNode; className?: string }) => {
  const drag = useDraggable({ id });
  const drop = useDroppable({ id });
  const style = drag.transform ? { transform: `translate(${drag.transform.x}px, ${drag.transform.y}px)`, zIndex: 5, position: 'relative' as const } : undefined;
  return (
    <li ref={(el) => { drag.setNodeRef(el); drop.setNodeRef(el); }} style={style} className={`${className ?? ''}${drop.isOver ? ' over' : ''}`}>
      {children(<span className="cr-handle" aria-hidden="true" {...drag.listeners} {...drag.attributes} tabIndex={-1}>⋮⋮</span>)}
    </li>
  );
};

/** Add a substitute module: search NUSMods by code or title. */
const AddModule = ({ have, onAdd }: { have: string[]; onAdd: (code: string) => void }) => {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<NusModsModuleSummary[]>([]);
  const [offline, setOffline] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    if (q.trim().length < 2) { setItems([]); return; }
    const t = setTimeout(() => {
      searchNusModsModules(q, 6).then((r) => { if (n === seq.current) { setItems(r.items.filter((m) => !have.includes(m.moduleCode))); setOffline(false); } })
        .catch(() => { if (n === seq.current) { setItems([]); setOffline(true); } });
    }, 150);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="cr-add">
      <input className={fieldClass()} value={q} placeholder="Add module" aria-label="Add module" autoComplete="off" spellCheck={false} onChange={(e) => setQ(e.target.value)} />
      {items.length > 0 && (
        <ul className="cr-results">
          {items.map((m) => <li key={m.moduleCode}><Button look="ghost" onClick={() => { onAdd(m.moduleCode); setQ(''); setItems([]); }}><b>{m.moduleCode}</b> {m.title}</Button></li>)}
        </ul>
      )}
      {offline && <p className="cr-warn">Offline: NUSMods search needs a connection.</p>}
    </div>
  );
};
