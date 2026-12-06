/** Progress's Workload: Semester shows each term's estimated hours a week (modules by AU at an
 * adjustable hours-per-AU rate, plus commitments); Weekly shows one term's weeks, W0 to the exams
 * (lesson hours, commitment sessions, deadlines). Each is a Jenga tower, a block an hour: module
 * hours orange, commitments black, layers of three turning each way. A busy week leans, its top
 * block pushed out; deadlines are paper flags on top. Separate from the AU limits. */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { hash } from '@shared/common';
import type { StudentSemester } from '@shared/types';
import { academicTerm, HOME_KEY, readHomeProfile } from '@shared/host';
import { loadTimetable, type TimetableLoad } from '@shared/nusmods';
import * as storage from '@shared/storage';
import { shortDate, weeksFor } from '../../lib/calendar';
import { COMMITMENTS_KEY, datedLesson, entryDates, readCommitments, termIdLabel, termSpan } from '../../lib/commitments';
import { GRADES_KEY, loadState } from '../../lib/grades/state';
import { deadlinesOf, LOAD_KEY, readHoursPerAu, semesterLoad, weekLoad, writeHoursPerAu } from '../../lib/load';
import { chosenLessons, lessonsOf, resolveChoice, termStart, type Lesson } from '../../lib/timetable';
import { readTimetable, TIMETABLE_KEY } from '../../timetable/state';
import { fieldClass, Segmented } from '../../ui';
import { Found } from '../../lib/found';
import { commitmentColumns } from '../CommitmentPlan';

const h = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} h`;

export const LoadSection = ({ semesters }: { semesters: StudentSemester[] }) => {
  const [tick, setTick] = useState(0);
  useEffect(() => storage.subscribe((k) => {
    if (k === null || [HOME_KEY, COMMITMENTS_KEY, GRADES_KEY, LOAD_KEY, TIMETABLE_KEY].includes(k)) setTick((t) => t + 1);
  }), []);
  const now = academicTerm();
  const matric = readHomeProfile()?.matric ?? `${now.year}-${now.year + 1}`;
  const rate = readHoursPerAu();
  const commitments = useMemo(readCommitments, [tick]);
  const columns = commitmentColumns(semesters, matric);
  const load = semesterLoad(columns.map((c) => ({ id: c.id, au: c.modules.reduce((n, m) => n + (m.mcs ?? 0), 0) })), commitments, rate);
  const top = Math.max(1, ...load.map((l) => l.modules + l.commitments));
  const terms = columns.filter((c) => c.kind === 'term');
  const current = `${now.year}-${now.year + 1}:${now.sem}`;
  const [chosen, setChosen] = useState(() => terms.find((t) => t.id === current)?.id ?? terms[0]?.id ?? '');
  const col = terms.find((t) => t.id === chosen) ?? terms[0];

  const [mode, setMode] = useState<'semester' | 'weekly'>('semester');
  const shown = load.filter((l) => l.modules + l.commitments > 0 || columns.find((c) => c.id === l.id)?.kind === 'term');
  return (
    <section className="load" aria-label="Workload">
      <div className="sticky-note" aria-hidden="true"><Found text="Workload" salt="workload" scr={['w', 'k', 'w']} /></div>
      <div className="load-bar-top">
        <Segmented label="Workload by" value={mode} onChange={setMode} options={[{ id: 'semester', label: 'Semester' }, { id: 'weekly', label: 'Weekly' }]} />
        {mode === 'weekly' && col && (
          <select className={fieldClass()} value={col.id} onChange={(e) => setChosen(e.target.value)} aria-label="Term for week load">
            {terms.map((t) => <option key={t.id} value={t.id}>{termIdLabel(t.id, matric)}</option>)}
          </select>
        )}
        <label className="load-rate">Hours per AU
          <input className={fieldClass('num')} type="number" min={0.5} max={10} step={0.25} value={rate} aria-label="Hours per AU"
            onChange={(e) => { const v = +e.target.value; if (v > 0 && v <= 10) writeHoursPerAu(v); }} /></label>
      </div>
      {mode === 'semester' ? (
        <Towers label="Semester load" unit={unitFor(top)} items={shown.map((l) => ({
          id: l.id, label: termIdLabel(l.id, matric), m: l.modules, c: l.commitments,
          name: `${termIdLabel(l.id, matric)}: ${h(l.modules + l.commitments)} a week (${h(l.modules)} modules, ${h(l.commitments)} commitments)`,
        }))} />
      ) : col && <WeekLoad key={col.id} ay={col.ay} sem={+col.id.slice(10)} year={col.year} codes={col.modules.map((m) => m.code)} tick={tick} />}
      <p className="load-key"><span className="m" /> modules <span className="c" /> commitments</p>
    </section>
  );
};

/** How many hours a block stands for: one, unless the tallest tower would be too tall. */
const unitFor = (top: number) => Math.max(1, Math.ceil(top / 45));

interface TowerItem { id: string; label: string; m: number; c: number; name: string; due?: number; busy?: boolean }

/** A row of Jenga towers, one per term or week. */
const Towers = ({ items, unit, label }: { items: TowerItem[]; unit: number; label: string }) => (
  <ol className="jenga-row" aria-label={label}>
    {items.map((t) => <Tower key={t.id} t={t} unit={unit} />)}
  </ol>
);

/** One tower: a block per `unit` hours, modules at the bottom, commitments above, three to a layer,
 * layers turning each way (block ends, then long sides). Each block sits a little off true. */
const Tower = ({ t, unit }: { t: TowerItem; unit: number }) => {
  const blocks = [...Array(Math.round(t.m / unit)).fill('m'), ...Array(Math.round(t.c / unit)).fill('c')] as ('m' | 'c')[];
  const layers: ('m' | 'c')[][] = [];
  for (let i = 0; i < blocks.length; i += 3) layers.push(blocks.slice(i, i + 3));
  const jitter = (k: string): CSSProperties => {
    const x = hash(`${t.id}|${k}`);
    return { transform: `translate(${((x % 5) - 2) * 0.4}px, 0) rotate(${(((x >>> 4) % 5) - 2) * 0.35}deg)` };
  };
  return (
    <li className={`jenga${t.busy ? ' busy' : ''}`} aria-label={t.name}>
      <span className="jenga-h">{t.due ? <span className="jenga-flag" title={`${t.due} due`}>{t.due}</span> : null}{h(t.m + t.c)}</span>
      <span className="jenga-stack">
        {layers.map((l, i) => (
          <span key={i} className={`jl ${i % 2 ? 'side' : 'ends'}${t.busy && i === layers.length - 1 ? ' out' : ''}`}>
            {l.map((b, j) => <span key={j} className={`jb ${b}`} style={jitter(`${i}.${j}`)} />)}
          </span>
        ))}
      </span>
      <span className="jenga-lab">{t.label}</span>
    </li>
  );
};

/** One term's weeks as bars: lessons (from the Timetable's classes), commitments, and deadlines. */
const WeekLoad = ({ ay, sem, year, codes, tick }: { ay: string; sem: number; year: number; codes: string[]; tick: number }) => {
  const [loads, setLoads] = useState<Record<string, TimetableLoad>>({});
  useEffect(() => {
    let live = true;
    for (const c of codes) void loadTimetable(c, ay, sem).then((r) => { if (live) setLoads((was) => ({ ...was, [c]: r })); });
    return () => { live = false; };
  }, [codes.join(','), ay, sem]); // eslint-disable-line react-hooks/exhaustive-deps
  const tt = readTimetable();
  const view = `${year}-${sem}`;
  const weeks = weeksFor(ay, sem, tt.weekOne?.[view] ?? termStart(ay, sem).date);
  const span = termSpan(weeks);
  const commitments = readCommitments();
  void tick;
  const lessons: Lesson[] = codes.flatMap((c) => {
    const r = loads[c];
    if (r?.status !== 'ok' || tt.terms[view]?.[c]?.hidden) return [];
    const ls = lessonsOf(c, r.data.semester);
    return chosenLessons(ls, resolveChoice(ls, tt.terms[view]?.[c]?.classes)).map((l) => datedLesson(l, weeks));
  });
  const weeksOf = (t: string) => { const [a, s] = t.split(':'); return /^[1-4]$/.test(s) ? weeksFor(a, +s, termStart(a, +s).date) : []; };
  const sessions: Lesson[] = span ? commitments.flatMap((c) => c.entries.map((e) => ({
    code: c.id, lessonType: e.id, classNo: '1', day: 0, start: e.start, end: e.end, venue: '',
    weeks: { dates: entryDates(e, c, (t) => (t === `${ay}:${sem}` ? weeks : weeksOf(t))).filter((d) => d >= span.from && d <= span.to) },
  }))) : [];
  const rows = weekLoad(weeks, lessons, sessions, deadlinesOf(loadState()));
  const teaching = rows.filter((r) => /^W\d/.test(r.label) && r.label !== 'W0');
  const avg = teaching.reduce((n, r) => n + r.lessons + r.commitments, 0) / Math.max(1, teaching.length);
  const top = Math.max(1, ...rows.map((r) => r.lessons + r.commitments));
  return (
    <Towers label="Week load" unit={unitFor(top)} items={rows.map((r) => {
      const total = r.lessons + r.commitments;
      const busy = r.deadlines.length >= 2 || (avg > 0 && total > avg * 1.25);
      return {
        id: r.label, label: r.label, m: r.lessons, c: r.commitments, due: r.deadlines.length, busy,
        name: `${r.label} from ${shortDate(r.monday)}: ${h(total)}${r.deadlines.length ? `, ${r.deadlines.length} due` : ''}${busy ? ', busy week' : ''}`,
      };
    })} />
  );
};
