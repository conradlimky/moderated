/** The Planner's Commitments view: the same term-by-term columns as Modules, with a December break
 * after each Semester 1 and a May–July break (with the special terms) after each Semester 2. Cards
 * are grouped by type; Academics shows the term's modules and AU.
 * Commitments never count toward the AU load limits: their hours are shown, nothing more. */
import { Fragment, useEffect, useState } from 'react';
import type { StudentSemester } from '@shared/types';
import { HOME_KEY, readHomeProfile, academicTerm } from '@shared/host';
import * as storage from '@shared/storage';
import {
  COMMITMENT_TYPES, COMMITMENTS_KEY, continueNext, deleteCommitment, newId, readCommitments, saveCommitment, termId, termIdLabel, typeLabel,
  weeklyHours, type Break, type Commitment, type CommitmentType,
} from '../lib/commitments';
import { DEFAULT_HOURS_PER_AU, readStudyHours, setStudyHours, STUDY_HOURS_KEY, studyHours } from '../lib/load';
import { acadYearOf, termWeeksOf } from '../lib/timetable';
import { readTimetable } from '../timetable/state';
import { Button, fieldClass } from '../ui';
import { Dialog } from './Dialog';
import { CommitmentForm } from './CommitmentForm';

const hours = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)} h a week`;

type Column = { id: string; kind: 'term' | Break; year: number; ay: string; modules: StudentSemester['modules'] };

/** The columns: each year's semesters in the plan, the December break after Semester 1, and the
 * May–July break after Semester 2, which holds that year's special-term modules. */
export const commitmentColumns = (semesters: StudentSemester[], matric: string): Column[] => {
  const years = [...new Set(semesters.map((s) => s.year))].sort((a, b) => a - b);
  return years.flatMap((year) => {
    const ay = acadYearOf(year, matric);
    const sem = (n: number) => semesters.find((s) => s.year === year && s.sem === n);
    const out: Column[] = [];
    if (sem(1)) out.push({ id: termId(ay, 1), kind: 'term', year, ay, modules: sem(1)!.modules });
    out.push({ id: termId(ay, 'dec'), kind: 'dec', year, ay, modules: [] });
    if (sem(2)) out.push({ id: termId(ay, 2), kind: 'term', year, ay, modules: sem(2)!.modules });
    out.push({ id: termId(ay, 'mayjul'), kind: 'mayjul', year, ay, modules: [...(sem(3)?.modules ?? []), ...(sem(4)?.modules ?? [])] });
    return out;
  });
};

export const CommitmentPlan = ({ semesters }: { semesters: StudentSemester[] }) => {
  const [items, setItems] = useState(readCommitments);
  const [home, setHome] = useState(readHomeProfile);
  useEffect(() => storage.subscribe((k) => {
    if (k === null || k === COMMITMENTS_KEY) setItems(readCommitments());
    if (k === null || k === HOME_KEY) setHome(readHomeProfile());
    if (k === null || k === STUDY_HOURS_KEY) setOwn(readStudyHours());
  }), []);
  const [own, setOwn] = useState(readStudyHours);
  const [hoursOf, setHoursOf] = useState<Column | null>(null);
  const now = academicTerm();
  const matric = home?.matric ?? `${now.year}-${now.year + 1}`;
  const columns = commitmentColumns(semesters, matric);
  const [editing, setEditing] = useState<{ c: Commitment; isNew: boolean; here: Column } | null>(null);
  const weeksOf = termWeeksOf(matric, readTimetable().weekOne);
  const add = (col: Column, type: CommitmentType) => setEditing({ here: col, isNew: true, c: { id: newId(), name: '', type, terms: [col.id], entries: [] } });

  return (
    <div className="cmp" aria-label="Commitments by term">
      <div className="cmp-cols">
        {columns.map((col) => {
          const here = items.filter((c) => c.terms.includes(col.id));
          const au = col.modules.reduce((n, m) => n + (m.mcs ?? 0), 0);
          const total = here.reduce((n, c) => n + weeklyHours(c), 0);
          const types = COMMITMENT_TYPES.filter(([t]) => t !== 'academics' && here.some((c) => c.type === t));
          return (
            <section key={col.id} className={`cmp-col${col.kind === 'term' ? '' : ' cmp-break'}`} aria-label={termIdLabel(col.id, matric)} data-term={col.id}>
              <div className="sem-head mb-3 px-1">
                <span className="dymo-col">{termIdLabel(col.id, matric)}</span>
                {total > 0 && <span className="sem-mc">{hours(total)}</span>}
                <div className="sem-btns">
                  <Button look="ink" icon="plus" className="cmp-add" aria-label={`Add commitment to ${termIdLabel(col.id, matric)}`} title="Add commitment" onClick={() => add(col, col.kind === 'term' ? 'cca' : 'work')} />
                </div>
              </div>
              {(col.kind === 'term' || col.modules.length > 0) && (
                <div className="cmp-card cmp-acad">
                  <b>Academics</b>
                  <small>{col.modules.length} {col.modules.length === 1 ? 'module' : 'modules'} · {au} AU{col.kind === 'mayjul' ? ' in the special terms' : ''}</small>
                  <small>{hours(studyHours(col.id, au, DEFAULT_HOURS_PER_AU, own))}</small>
                  <div className="cmp-btns">
                    <Button look="ghost" onClick={() => setHoursOf(col)} aria-label={`Edit study hours in ${termIdLabel(col.id, matric)}`}>Edit</Button>
                  </div>
                </div>
              )}
              {types.map(([t, label]) => (
                <Fragment key={t}>
                  <h4 className="cmp-type">{label}</h4>
                  {here.filter((c) => c.type === t).map((c) => (
                    <div key={c.id} className="cmp-card" data-commitment={c.id}>
                      <b>{c.name}</b>
                      <small>{[c.org, c.role].filter(Boolean).join(' · ') || typeLabel(c.type)}</small>
                      {weeklyHours(c) > 0 && <small>{hours(weeklyHours(c))}</small>}
                      {c.terms.length > 1 && <small>Also in {c.terms.filter((x) => x !== col.id).map((x) => termIdLabel(x, matric)).join(', ')}</small>}
                      <div className="cmp-btns">
                        <Button look="ghost" onClick={() => setEditing({ c, isNew: false, here: col })} aria-label={`Edit ${c.name}`}>Edit</Button>
                        <Button look="ghost" onClick={() => saveCommitment(continueNext(c, col.id))} aria-label={`Continue ${c.name} next term`}>Continue next term</Button>
                      </div>
                    </div>
                  ))}
                </Fragment>
              ))}
            </section>
          );
        })}
      </div>
      {hoursOf && <StudyHours term={termIdLabel(hoursOf.id, matric)} id={hoursOf.id} own={own[hoursOf.id]}
        estimate={hoursOf.modules.reduce((n, m) => n + (m.mcs ?? 0), 0) * DEFAULT_HOURS_PER_AU} onClose={() => setHoursOf(null)} />}
      {editing && (
        <CommitmentForm key={editing.c.id} initial={editing.c} isNew={editing.isNew} weeksOf={weeksOf}
          here={{ ay: editing.here.ay, sem: editing.here.kind === 'dec' ? 2 : editing.here.kind === 'mayjul' ? 3 : +editing.here.id.slice(10) }}
          onSave={saveCommitment} onDelete={() => { deleteCommitment(editing.c.id); setEditing(null); }} onClose={() => setEditing(null)} />
      )}
    </div>
  );
};

/** A term's study hours a week, for Progress's Workload: saved as typed; left empty, the AU estimate. */
const StudyHours = ({ term, id, own, estimate, onClose }: { term: string; id: string; own?: number; estimate: number; onClose: () => void }) => {
  const [text, setText] = useState(own === undefined ? '' : String(own));
  const change = (t: string) => {
    setText(t);
    const n = Number(t);
    if (!t.trim()) setStudyHours(id, null);
    else if (Number.isFinite(n) && n >= 0) setStudyHours(id, Math.min(168, n));
  };
  return (
    <Dialog size="sm" title={`Academics · ${term}`} onClose={onClose} actions={[{ label: 'Done', onClick: onClose, variant: 'primary' }]}>
      <label className="flex flex-col gap-1 text-sm">Hours a week
        <input className={fieldClass()} type="number" min={0} max={168} step={0.5} inputMode="decimal" value={text}
          placeholder={String(+estimate.toFixed(1))} onChange={(e) => change(e.target.value)} autoFocus />
      </label>
    </Dialog>
  );
};
