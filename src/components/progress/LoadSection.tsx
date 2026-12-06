/** Progress's Load section: each term's estimated hours a week (modules by AU at an adjustable
 * hours-per-AU rate, plus commitments), and one term's weeks, W0 to the exams: lesson hours,
 * commitment sessions (past ones included) and deadlines, so crunch weeks stand out. Separate from
 * the AU limits, which stay modules-only. */
import { useEffect, useMemo, useState } from 'react';
import type { StudentSemester } from '@shared/types';
import { academicTerm, HOME_KEY, readHomeProfile } from '@shared/host';
import { loadTimetable, type TimetableLoad } from '@shared/nusmods';
import * as storage from '@shared/storage';
import { shortDate, weeksFor } from '../../lib/calendar';
import { COMMITMENTS_KEY, datedLesson, entryDates, readCommitments, termIdLabel, termSpan } from '../../lib/commitments';
import { GRADES_KEY, loadState } from '../../lib/grades/state';
import { DEFAULT_HOURS_PER_AU, deadlinesOf, LOAD_KEY, readHoursPerAu, semesterLoad, weekLoad, writeHoursPerAu } from '../../lib/load';
import { chosenLessons, lessonsOf, resolveChoice, termStart, type Lesson } from '../../lib/timetable';
import { readTimetable, TIMETABLE_KEY } from '../../timetable/state';
import { fieldClass } from '../../ui';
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

  return (
    <section className="load" aria-labelledby="load-h">
      <h2 id="load-h" className="load-h">Load</h2>
      <p className="load-note">Estimated hours a week. Modules count {rate} h per AU ({DEFAULT_HOURS_PER_AU} h is NUS's guideline: about 10 h for a 4-AU module); commitments count their own hours. This is separate from the AU limits.</p>
      <label className="load-rate">Hours per AU
        <input className={fieldClass('num')} type="number" min={0.5} max={10} step={0.25} value={rate} aria-label="Hours per AU"
          onChange={(e) => { const v = +e.target.value; if (v > 0 && v <= 10) writeHoursPerAu(v); }} /></label>
      <ul className="load-terms" aria-label="Semester load">
        {load.map((l) => {
          const total = l.modules + l.commitments;
          if (!total && !columns.find((c) => c.id === l.id && c.kind === 'term')) return null;
          return (
            <li key={l.id} aria-label={`${termIdLabel(l.id, matric)}: ${h(total)} a week (${h(l.modules)} modules, ${h(l.commitments)} commitments)`}>
              <span className="load-term">{termIdLabel(l.id, matric)}</span>
              <span className="load-bar"><span className="m" style={{ width: `${(l.modules / top) * 100}%` }} /><span className="c" style={{ width: `${(l.commitments / top) * 100}%` }} /></span>
              <span className="load-num"><b>{h(total)}</b> · {l.au} AU{l.commitments ? ` + ${h(l.commitments)}` : ''}</span>
            </li>
          );
        })}
      </ul>
      {col && (
        <>
          <div className="load-week-head">
            <h3>Week by week</h3>
            <select className={fieldClass()} value={col.id} onChange={(e) => setChosen(e.target.value)} aria-label="Term for week load">
              {terms.map((t) => <option key={t.id} value={t.id}>{termIdLabel(t.id, matric)}</option>)}
            </select>
          </div>
          <WeekLoad key={col.id} ay={col.ay} sem={+col.id.slice(10)} year={col.year} codes={col.modules.map((m) => m.code)} tick={tick} />
        </>
      )}
    </section>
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
  const waiting = codes.some((c) => !loads[c]);
  return (
    <div className="load-weeks">
      {waiting && <p className="load-note">Loading lessons…</p>}
      <ol className="load-bars" aria-label="Week load">
        {rows.map((r) => {
          const total = r.lessons + r.commitments;
          const crunch = r.deadlines.length >= 2 || (avg > 0 && total > avg * 1.25);
          const due = r.deadlines.map((d) => `${d.code} ${d.name}`).join(', ');
          return (
            <li key={r.label} className={crunch ? 'crunch' : undefined}
              title={`${r.label} from ${shortDate(r.monday)}: ${h(r.lessons)} lessons, ${h(r.commitments)} commitments${due ? `; due: ${due}` : ''}`}
              aria-label={`${r.label}: ${h(total)}${r.deadlines.length ? `, ${r.deadlines.length} due` : ''}${crunch ? ', busy week' : ''}`}>
              <span className="lw"><span className="c" style={{ height: `${(r.commitments / top) * 100}%` }} /><span className="m" style={{ height: `${(r.lessons / top) * 100}%` }} /></span>
              {r.deadlines.length > 0 && <span className="due">{r.deadlines.length}</span>}
              <span className="lab">{r.label}</span>
            </li>
          );
        })}
      </ol>
      <p className="load-key"><span className="m" /> lessons <span className="c" /> commitments <span className="d">n</span> deadlines · outlined: a busy week (two or more deadlines, or a quarter above the term's usual)</p>
    </div>
  );
};
