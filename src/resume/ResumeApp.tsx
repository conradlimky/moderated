/** The Resume tab: a resume built from what the student entered in Moderated, shown as a finished A4
 * page they can edit in place, with a side panel (below the page on phones) to reorder, switch and
 * add entries. Every change is saved at once; text the student edited is never overwritten by the
 * app's data, only brought back when they choose "Reset to Moderated data". */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DndContext, MouseSensor, pointerWithin, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent } from '@dnd-kit/core';
import { HOME_KEY, readHomeProfile } from '@shared/host';
import { LEDGER_KEY, readLedger } from '@shared/moduleSync';
import * as storage from '@shared/storage';
import { COMMITMENTS_KEY, newId, readCommitments } from '../lib/commitments';
import { downloadFile, today as todayLocal } from '../lib/download';
import { gpaOf } from '../lib/grades/gpa';
import { GRADES_KEY, loadState } from '../lib/grades/state';
import { modGrade } from '../lib/grades/stats';
import { getDegree } from '../lib/compose';
import { HOME_DATA, type HomeDegree } from '../lib/home/data';
import { fromBusinessMajors } from '../lib/specialisations';
import {
  build, datesBeside, isEdited, modulesSoFar, moveEntry, moveSection, readResume, resetEntry, RESUME_KEY, SECTION_PLACE, setOn, suggestSkills, toTex, writeResume,
  type DegreeSource, type Field, type ResumeState, type SectionId, type Shown, type Sources,
} from '../lib/resume';
import { Button, IconButton, PickChip, Toggle } from '../ui';
import { Found } from '../lib/found';
import './resume.css';

const todayIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Singapore' });

/** GPA over released grades only: a resume reports what is done, not a prediction. */
const releasedGpa = () => {
  const S = loadState();
  const done = S.mods.filter((m) => { const g = modGrade(m, S.rho); return !g.kind && g.src === 'set'; });
  return gpaOf(done, false, { rho: S.rho, valid: new Set(done.filter((m) => m.su).map((m) => m.id)) }).v;
};

/** Module codes named anywhere in a degree's data (its requirements, its majors). */
const codesIn = (x: unknown) => [...new Set(JSON.stringify(x ?? null).match(/\b[A-Z]{2,4}\d{4}[A-Z]{0,2}\b/g) ?? [])];
const MAJORS_KEY = 'moderated.bbaMajors:';
/** A Home degree as the Resume reads it: the majors picked within it in the Planner, and its codes. */
const degreeSource = (d: HomeDegree): DegreeSource => {
  const majors = fromBusinessMajors(d.p ? storage.readJSON<string[]>(`${MAJORS_KEY}${d.p}`, []) : []);
  return { name: d.d, label: d.l, majors: majors.map((m) => m.label), codes: codesIn([getDegree(d.p), majors]) };
};

const readSources = (): Sources => {
  const home = readHomeProfile();
  const deg = HOME_DATA.degrees.find((d) => d.l === home?.degree || (!!home?.majorId && d.p === home.majorId));
  const second = home?.secondDegree ? HOME_DATA.degrees.find((d) => d.l === home.secondDegree) : undefined;
  return {
    name: home?.name ?? '',
    degrees: [deg, second].filter((d): d is HomeDegree => !!d).map(degreeSource),
    secondMajor: HOME_DATA.secondMajors.find((p) => p.id === home?.secondMajorId)?.label,
    minors: (home?.minorIds ?? []).map((id) => HOME_DATA.minors.find((p) => p.id === id)?.label).filter((x): x is string => !!x),
    college: home?.college ?? null,
    matric: home?.matric,
    modules: Object.values(readLedger()),
    commitments: readCommitments(),
    gpa: releasedGpa(),
    today: todayIso(),
  };
};

export const ResumeApp = () => {
  const [r, setR] = useState<ResumeState>(readResume);
  const [src, setSrc] = useState<Sources>(readSources);
  useEffect(() => storage.subscribe((k) => {
    if (k === null || k === RESUME_KEY) setR(readResume());
    if (k === null || [HOME_KEY, LEDGER_KEY, COMMITMENTS_KEY, GRADES_KEY].includes(k) || k.startsWith(MAJORS_KEY)) setSrc(readSources());
  }), []);
  /** Every change, saved at once, made to what is saved now (so two quick changes never undo each other). */
  const save = (fn: (r: ResumeState) => ResumeState) => { const next = fn(readResume()); setR(next); writeResume(next); };
  const sections = useMemo(() => build(src, r), [src, r]);
  const name = r.edits['header.name'] ?? src.name;

  const setText = (e: Shown, s: SectionId, field: Field, text: string) => save((x) => (e.own
    ? { ...x, own: { ...x.own, [s]: x.own[s].map((o) => (o.id === e.id ? { ...o, [field]: text } : o)) } }
    : { ...x, edits: { ...x.edits, [`${e.id}.${field}`]: text } }));
  const dates = (e: Shown, s: SectionId) => <Editable label={`${e.fields.title || e.fields.subtitle}: dates`} value={e.fields.dates} placeholder="Dates" onChange={(t) => setText(e, s, 'dates', t)} />;
  const place = (e: Shown, s: SectionId) => <Editable label={`${e.fields.title}: place`} value={e.fields.location} placeholder="Place" onChange={(t) => setText(e, s, 'location', t)} />;
  const setBullet = (e: Shown, s: SectionId, b: Shown['bullets'][number], text: string | null) => save((x) => {
    if (e.own) return { ...x, own: { ...x.own, [s]: x.own[s].map((o) => (o.id === e.id ? { ...o, bullets: text === null ? o.bullets.filter((y) => y.id !== b.id) : o.bullets.map((y) => (y.id === b.id ? { ...y, text } : y)) } : o)) } };
    if (b.added) return { ...x, added: { ...x.added, [e.id]: text === null ? (x.added[e.id] ?? []).filter((y) => y.id !== b.id) : (x.added[e.id] ?? []).map((y) => (y.id === b.id ? { ...y, text } : y)) } };
    return { ...x, edits: { ...x.edits, [`${e.id}.b.${b.id}`]: text ?? '' } };
  });
  const addBullet = (e: Shown, s: SectionId) => save((x) => (e.own
    ? { ...x, own: { ...x.own, [s]: x.own[s].map((o) => (o.id === e.id ? { ...o, bullets: [...o.bullets, { id: newId(), text: '' }] } : o)) } }
    : { ...x, added: { ...x.added, [e.id]: [...(x.added[e.id] ?? []), { id: newId(), text: '' }] } }));

  const page = (
    <article className="rs-page" aria-label="Resume page">
      <header className="rs-head">
        <h1><Editable label="Name" value={name} onChange={(t) => save((x) => ({ ...x, edits: { ...x.edits, 'header.name': t } }))} placeholder="Your name" /></h1>
        {r.edits['header.name'] !== undefined && <EditedMark onReset={() => save((x) => resetEntry(x, 'header'))} />}
        <p className="rs-contact">
          {(['phone', 'email', 'links'] as const).map((k) => (
            <span key={k} className={r.contact[k].trim() ? undefined : 'empty'}>
              <Editable label={{ phone: 'Phone', email: 'Email', links: 'LinkedIn or website' }[k]} value={r.contact[k]} placeholder={{ phone: 'Phone', email: 'Email', links: 'LinkedIn or website' }[k]}
                onChange={(t) => save((x) => ({ ...x, contact: { ...x.contact, [k]: t } }))} /></span>
          ))}
        </p>
      </header>
      {sections.map((s) => {
        const on = s.entries.filter((e) => e.on);
        if (!on.length) return null;
        return (
          <section key={s.id} className="rs-sec" aria-label={s.title}>
            <h2>{s.title}</h2>
            {s.id === 'skills' ? on.map((e) => (
              <p key={e.id} className="rs-skills"><b>Skills: </b><Editable label="Skills" value={e.fields.subtitle} onChange={(t) => setText(e, s.id, 'subtitle', t)} />
                {!e.own && isEdited(e.id, r) && <EditedMark onReset={() => save((x) => resetEntry(x, e.id))} />}</p>
            )) : on.map((e) => (
              <div key={e.id} className={`rs-entry${e.under ? ' rs-under' : ''}`}>
                {!e.under && <div className="rs-row"><b><Editable label={`${s.title}: title`} value={e.fields.title} placeholder="Title" onChange={(t) => setText(e, s.id, 'title', t)} /></b>
                  <span>{datesBeside(s.id) ? place(e, s.id) : dates(e, s.id)}</span></div>}
                <div className="rs-row rs-sub"><i><Editable label={`${e.fields.title || s.title}: ${s.id === 'education' ? 'degree' : 'organisation'}`} value={e.fields.subtitle} placeholder="Organisation" onChange={(t) => setText(e, s.id, 'subtitle', t)} /></i>
                  <i>{datesBeside(s.id) ? dates(e, s.id) : place(e, s.id)}</i></div>
                {e.bullets.length > 0 && <ul>{e.bullets.map((b) => (
                  <li key={b.id}><Editable label={`${e.fields.title}: point`} value={b.text} placeholder="What you did" onChange={(t) => setBullet(e, s.id, b, t)} /></li>
                ))}</ul>}
                {!e.own && isEdited(e.id, r) && <EditedMark onReset={() => save((x) => resetEntry(x, e.id))} />}
              </div>
            ))}
          </section>
        );
      })}
    </article>
  );

  return (
    <div className="resume">
      <div className="rs-main">
        <div className="rs-sheet">
          <div className="rs-tab" aria-hidden="true"><span className="staple" /><Found text="Resume" salt="resume" scr={['w', 'k', 'w']} /><span className="staple" /></div>
          {page}
        </div>
        <div className="rs-actions">
          <Button look="ink" icon="download" onClick={() => window.print()}>Download PDF</Button>
          <Button look="line" icon="download" onClick={() => downloadFile(`resume-${todayLocal()}.tex`, toTex(name, r.contact, sections), 'application/x-tex')}>Download .tex</Button>
        </div>
      </div>
      <Panel r={r} src={src} sections={sections} save={save} addBullet={addBullet} />
    </div>
  );
};

/** Text on the page, edited in place; saved on every keystroke. While it has focus the page never
 * rewrites it (so the cursor stays put). Enter finishes the line. */
const Editable = ({ value, onChange, label, placeholder }: { value: string; onChange: (t: string) => void; label: string; placeholder?: string }) => {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.textContent !== value) el.textContent = value;
  }, [value]);
  return (
    <span ref={ref} className="rs-edit" role="textbox" aria-label={label} contentEditable="plaintext-only" suppressContentEditableWarning tabIndex={0}
      data-placeholder={placeholder} onInput={(e) => onChange((e.currentTarget.textContent ?? '').replace(/\n/g, ' '))}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />
  );
};

const EditedMark = ({ onReset }: { onReset: () => void }) => (
  <span className="rs-edited">edited · <button type="button" onClick={onReset}>Reset to Moderated data</button></span>
);

/** A section lands on a section, an entry on an entry (the entries sit inside their section's row). */
const sameKind: CollisionDetection = (args) => pointerWithin(args).filter((h) => String(h.id).startsWith('sec:') === String(args.active.id).startsWith('sec:'));

/** One row the student can drag (by its handle) onto another row of the same list. */
const DragRow = ({ id, children, className }: { id: string; children: (handle: ReactNode) => ReactNode; className?: string }) => {
  const drag = useDraggable({ id });
  const drop = useDroppable({ id });
  const style = drag.transform ? { transform: `translate(${drag.transform.x}px, ${drag.transform.y}px)`, zIndex: 5, position: 'relative' as const } : undefined;
  return (
    <li ref={(el) => { drag.setNodeRef(el); drop.setNodeRef(el); }} style={style} className={`${className ?? ''}${drop.isOver ? ' over' : ''}`}>
      {children(<span className="rs-handle" aria-hidden="true" {...drag.listeners} {...drag.attributes} tabIndex={-1}>⋮⋮</span>)}
    </li>
  );
};

const Panel = ({ r, src, sections, save, addBullet }: {
  r: ResumeState; src: Sources; sections: ReturnType<typeof build>; save: (fn: (r: ResumeState) => ResumeState) => void;
  addBullet: (e: Shown, s: SectionId) => void;
}) => {
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }));
  const mods = modulesSoFar(src, r.options.planned);
  const suggested = suggestSkills(mods);
  const [skill, setSkill] = useState('');
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const [a, b] = [String(active.id), String(over.id)];
    if (a.startsWith('sec:') && b.startsWith('sec:')) { save((x) => moveSection(x, a.slice(4) as SectionId, x.layout.sections.indexOf(b.slice(4) as SectionId))); return; }
    const s = sections.find((x) => x.entries.some((e) => `${x.id}|${e.id}` === a));
    if (!s || !b.startsWith(`${s.id}|`)) return;
    const ids = s.entries.map((e) => e.id);
    save((x) => moveEntry(x, s.id, ids, a.split('|')[1], ids.indexOf(b.split('|')[1])));
  };
  const addSkill = (t: string) => { const v = t.trim(); if (v) save((x) => ({ ...x, skills: x.skills.includes(v) ? x.skills : [...x.skills, v] })); };
  return (
    <aside className="rs-panel" aria-label="Resume sections">
      <div className="rs-box">
        <h3>Contact</h3>
        {(['email', 'phone', 'links'] as const).map((k) => (
          <label key={k} className="rs-field">{{ email: 'Email', phone: 'Phone', links: 'LinkedIn or website' }[k]}
            <input className="ui-field" value={r.contact[k]} onChange={(e) => { const v = e.target.value; save((x) => ({ ...x, contact: { ...x.contact, [k]: v } })); }} /></label>
        ))}
      </div>
      <div className="rs-box">
        <h3>Include</h3>
        <Toggle tone="dark" checked={r.options.gpa} onChange={(on) => save((x) => ({ ...x, options: { ...x.options, gpa: on } }))}>
          GPA{src.gpa === null ? '' : ` (${src.gpa.toFixed(2)})`}</Toggle>
        <Toggle tone="dark" checked={r.options.relevant} onChange={(on) => save((x) => ({ ...x, options: { ...x.options, relevant: on } }))}>Relevant modules</Toggle>
        {r.options.relevant && (
          <div className="rs-chips" role="group" aria-label="Relevant modules">
            {mods.length ? mods.map((m) => <PickChip key={m.code} on={r.relevant.includes(m.code)} title={m.title}
              onClick={() => save((x) => ({ ...x, relevant: x.relevant.includes(m.code) ? x.relevant.filter((c) => c !== m.code) : [...x.relevant, m.code] }))}>{m.code}</PickChip>)
              : null}
          </div>
        )}
        <Toggle tone="dark" checked={r.options.planned} onChange={(on) => save((x) => ({ ...x, options: { ...x.options, planned: on } }))}>Planned modules and commitments</Toggle>
      </div>
      <div className="rs-box">
        <h3>Skills</h3>
        {suggested.length > 0 && <>
          <div className="rs-chips" role="group" aria-label="Suggested skills">
            {suggested.map((s) => <PickChip key={s} on={r.skills.includes(s)} onClick={() => save((x) => ({ ...x, skills: x.skills.includes(s) ? x.skills.filter((y) => y !== s) : [...x.skills, s] }))}>{s}</PickChip>)}
          </div>
        </>}
        <form className="rs-add-skill" onSubmit={(e) => { e.preventDefault(); addSkill(skill); setSkill(''); }}>
          <input className="ui-field" aria-label="Add skill" placeholder="Add skill" value={skill} onChange={(e) => setSkill(e.target.value)} />
          <Button look="line" icon="plus" type="submit">Add</Button>
        </form>
        {r.skills.filter((s) => !suggested.includes(s)).length > 0 && (
          <div className="rs-chips">{r.skills.filter((s) => !suggested.includes(s)).map((s) => (
            <span key={s} className="rs-own-skill">{s}<IconButton kind="remove" quiet label={`Remove ${s}`} onClick={() => save((x) => ({ ...x, skills: x.skills.filter((y) => y !== s) }))} /></span>
          ))}</div>
        )}
      </div>
      <DndContext sensors={sensors} onDragEnd={onDragEnd} collisionDetection={sameKind}>
        <ol className="rs-sections">
          {sections.map((s, si) => (
            <DragRow key={s.id} id={`sec:${s.id}`} className="rs-section">
              {(handle) => <>
                <div className="rs-sec-h">{handle}<b>{s.title}</b>
                  <button type="button" className="rs-mv" aria-label={`Move ${s.title} up`} disabled={si === 0} onClick={() => save((x) => moveSection(x, s.id, si - 1))}>↑</button>
                  <button type="button" className="rs-mv" aria-label={`Move ${s.title} down`} disabled={si === sections.length - 1} onClick={() => save((x) => moveSection(x, s.id, si + 1))}>↓</button>
                </div>
                <ul className="rs-entries">
                  {s.entries.map((e, i) => (
                    <DragRow key={e.id} id={`${s.id}|${e.id}`} className={e.on ? undefined : 'off'}>
                      {(h) => <>
                        {h}
                        <input type="checkbox" checked={e.on} aria-label={`Show ${e.fields.title || 'untitled entry'}`} onChange={(ev) => { const on = ev.target.checked; save((x) => setOn(x, s.id, e.id, on)); }} />
                        <span className="rs-e-name">{s.id === 'skills' ? 'Skills line' : e.fields.title || e.fields.subtitle || 'Untitled'}{!e.own && isEdited(e.id, r) && <small> · edited</small>}</span>
                        <button type="button" className="rs-mv" aria-label={`Move ${e.fields.title || 'entry'} up`} disabled={i === 0} onClick={() => save((x) => moveEntry(x, s.id, s.entries.map((y) => y.id), e.id, i - 1))}>↑</button>
                        <button type="button" className="rs-mv" aria-label={`Move ${e.fields.title || 'entry'} down`} disabled={i === s.entries.length - 1} onClick={() => save((x) => moveEntry(x, s.id, s.entries.map((y) => y.id), e.id, i + 1))}>↓</button>
                        {s.id !== 'skills' && <button type="button" className="rs-link" onClick={() => addBullet(e, s.id)}>+ Point</button>}
                        {!e.own && isEdited(e.id, r) && <button type="button" className="rs-link" onClick={() => save((x) => resetEntry(x, e.id))}>Reset to Moderated data</button>}
                        {e.own && <IconButton kind="remove" quiet label={`Delete ${e.fields.title || 'entry'}`} onClick={() => save((x) => ({ ...x, own: { ...x.own, [s.id]: x.own[s.id].filter((o) => o.id !== e.id) } }))} />}
                      </>}
                    </DragRow>
                  ))}
                </ul>
                {s.id !== 'skills' && <button type="button" className="rs-link rs-add" onClick={() => save((x) => ({ ...x, own: { ...x.own, [s.id]: [...x.own[s.id], { id: newId(), title: '', subtitle: '', dates: '', location: SECTION_PLACE[s.id] ?? '', bullets: [{ id: newId(), text: '' }] }] } }))}>
                  + Add {s.title}</button>}
              </>}
            </DragRow>
          ))}
        </ol>
      </DndContext>
    </aside>
  );
};
