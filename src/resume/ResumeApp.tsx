/** The Resume tab: a resume built from what the student entered in Moderated, shown as a finished A4
 * page they can edit in place, with a side panel (below the page on phones) to reorder, switch and
 * add entries. Every change is saved at once; text the student edited is never overwritten by the
 * app's data. */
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
  addSection, build, CONTACT_KINDS, CONTACT_LABELS, boldParts, datesBeside, freshPoint, planModules, plainOffset, skillGroupNames, toggleBold, moveEntry, movePoint, moveSection, readResume, removeSection, renameSection, RESUME_KEY, SECTION_PLACE, setOn, suggestSkills, toTex, writeResume,
  type ContactField, type ContactKind, type DegreeSource, type Field, type ResumeState, type SectionId, type Shown, type Sources,
} from '../lib/resume';
import { Button, IconButton, PickChip, Toggle } from '../ui';
import { Found } from '../lib/found';
import { ContactIcon } from './ContactIcon';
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
    const k = `${e.id}.b.${b.id}`;
    return text === null ? { ...x, removed: [...x.removed, k] } : { ...x, edits: { ...x.edits, [k]: text } };
  });
  const addBullet = (e: Shown, s: SectionId) => save((x) => (e.own
    ? { ...x, own: { ...x.own, [s]: x.own[s].map((o) => (o.id === e.id ? { ...o, bullets: [...o.bullets, { id: newId(), text: '' }] } : o)) } }
    : { ...x, added: { ...x.added, [e.id]: [...(x.added[e.id] ?? []), { id: newId(), text: '' }] } }));

  const page = (
    <article className="rs-page" aria-label="Resume page">
      <header className="rs-head">
        <h1><Editable label="Name" value={name} onChange={(t) => save((x) => ({ ...x, edits: { ...x.edits, 'header.name': t } }))} placeholder="Your name" /></h1>
        <p className="rs-contact">
          {(['phone', 'email'] as const).map((k) => (
            <span key={k} className={r.contact[k].trim() ? undefined : 'empty'}><ContactIcon kind={k} />
              <Editable label={FIXED_LABEL[k]} value={r.contact[k]} placeholder={FIXED_LABEL[k]}
                onChange={(t) => save((x) => ({ ...x, contact: { ...x.contact, [k]: t } }))} /></span>
          ))}
          {r.contact.extra.map((f) => (
            <span key={f.id} className={f.value.trim() ? undefined : 'empty'}><ContactIcon kind={f.kind} />
              <Editable label={fieldName(f)} value={f.value} placeholder={fieldName(f)} onChange={(t) => save((x) => setField(x, f.id, { value: t }))} /></span>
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
              <p key={e.id} className="rs-skills"><b>{e.fields.title}: </b><Editable label={`Skills: ${e.fields.title}`} value={e.fields.subtitle} onChange={(t) => setText(e, s.id, 'subtitle', t)} /></p>
            )) : on.map((e) => (
              <div key={e.id} className={`rs-entry${e.under ? ' rs-under' : ''}`}>
                {!e.under && <div className="rs-row"><b><Editable label={`${s.title}: title`} value={e.fields.title} placeholder="Title" onChange={(t) => setText(e, s.id, 'title', t)} /></b>
                  <span>{datesBeside(s.id) ? place(e, s.id) : dates(e, s.id)}</span></div>}
                <div className="rs-row rs-sub"><i><Editable label={`${e.fields.title || s.title}: ${s.id === 'education' ? 'degree' : 'organisation'}`} value={e.fields.subtitle} placeholder="Organisation" onChange={(t) => setText(e, s.id, 'subtitle', t)} /></i>
                  <i>{datesBeside(s.id) ? dates(e, s.id) : place(e, s.id)}</i></div>
                {e.bullets.length > 0 && <ul>{e.bullets.map((b) => (
                  <li key={b.id}><Editable rich label={`${e.fields.title}: point`} value={b.text} placeholder="What you did" onChange={(t) => setBullet(e, s.id, b, t)} /></li>
                ))}</ul>}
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
      <Panel r={r} src={src} sections={sections} save={save} addBullet={addBullet} setBullet={setBullet} />
    </div>
  );
};

/** Text on the page, edited in place; saved on every keystroke. While it has focus the page never
 * rewrites it (so the cursor stays put). Enter finishes the line. A `rich` text (a point) shows its
 * bold, and ⌘B / Ctrl+B makes the selected words bold or not. */
const Editable = ({ value, onChange, label, placeholder, rich }: { value: string; onChange: (t: string) => void; label: string; placeholder?: string; rich?: boolean }) => {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && read(el, rich) !== value) draw(el, value, rich);
  }, [value, rich]);
  return (
    <span ref={ref} className="rs-edit" role="textbox" aria-label={label} contentEditable="plaintext-only" suppressContentEditableWarning tabIndex={0}
      data-placeholder={placeholder} onInput={(e) => onChange(read(e.currentTarget, rich))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        if (rich && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
          e.preventDefault();
          const el = e.currentTarget, [a, b] = selectionIn(el);
          const next = toggleBold(read(el, true), a, b);
          draw(el, next, true);
          select(el, a, b);
          onChange(next);
        }
      }} />
  );
};
/** An editable's text: with bold marks (`**`) around its bold runs when rich. */
const read = (el: HTMLElement, rich?: boolean) => (!rich ? el.textContent ?? ''
  : [...el.childNodes].map((n) => (n.nodeName === 'B' ? `**${n.textContent}**` : n.textContent)).join('').replace(/\*{4}/g, '')).replace(/\n/g, ' ');
const draw = (el: HTMLElement, value: string, rich?: boolean) => {
  if (!rich) { el.textContent = value; return; }
  el.replaceChildren(...boldParts(value).map((p) => { if (!p.bold) return document.createTextNode(p.text); const b = document.createElement('b'); b.textContent = p.text; return b; }));
};
/** The selection in an editable, as offsets in its plain text. */
const selectionIn = (el: HTMLElement): [number, number] => {
  const sel = window.getSelection();
  if (!sel?.rangeCount) return [0, 0];
  const r = sel.getRangeAt(0), at = (node: Node, offset: number) => { const x = document.createRange(); x.setStart(el, 0); x.setEnd(node, offset); return x.toString().length; };
  return [at(r.startContainer, r.startOffset), at(r.endContainer, r.endOffset)];
};
const select = (el: HTMLElement, a: number, b: number) => {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), r = document.createRange();
  let n = 0, start = false;
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    const len = t.textContent?.length ?? 0;
    if (!start && a <= n + len) { r.setStart(t, a - n); start = true; }
    if (start && b <= n + len) { r.setEnd(t, b - n); window.getSelection()?.removeAllRanges(); window.getSelection()?.addRange(r); return; }
    n += len;
  }
};

const FIXED_LABEL = { phone: 'Mobile no.', email: 'Email' } as const;
/** A contact field's name: its kind's, or the one the student gave their own. */
const fieldName = (f: ContactField) => (f.kind === 'other' ? f.label || 'Own field' : CONTACT_LABELS[f.kind]);
const setField = (x: ResumeState, id: string, patch: Partial<ContactField>): ResumeState =>
  ({ ...x, contact: { ...x.contact, extra: x.contact.extra.map((f) => (f.id === id ? { ...f, ...patch } : f)) } });


/** A section lands on a section, an entry on an entry, a point on a point (each sits inside the row above it). */
const kindOf = (id: string) => (id.startsWith('sec:') ? 'sec' : id.startsWith('pt:') ? 'pt' : 'entry');
const sameKind: CollisionDetection = (args) => pointerWithin(args).filter((h) => kindOf(String(h.id)) === kindOf(String(args.active.id)));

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

const Panel = ({ r, src, sections, save, addBullet, setBullet }: {
  r: ResumeState; src: Sources; sections: ReturnType<typeof build>; save: (fn: (r: ResumeState) => ResumeState) => void;
  addBullet: (e: Shown, s: SectionId) => void; setBullet: (e: Shown, s: SectionId, b: Shown['bullets'][number], text: string | null) => void;
}) => {
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const [a, b] = [String(active.id), String(over.id)];
    if (kindOf(a) !== kindOf(b)) return;
    if (kindOf(a) === 'sec') { save((x) => moveSection(x, a.slice(4) as SectionId, x.layout.sections.indexOf(b.slice(4) as SectionId))); return; }
    if (kindOf(a) === 'pt') {
      const [sa, ea, pa] = a.slice(3).split('|'), [sb, eb, pb] = b.slice(3).split('|');
      const e = sections.find((x) => x.id === sa)?.entries.find((y) => y.id === ea);
      if (!e || sa !== sb || ea !== eb) return;
      save((x) => movePoint(x, sa as SectionId, e, pa, e.bullets.findIndex((y) => y.id === pb)));
      return;
    }
    const s = sections.find((x) => x.entries.some((e) => `${x.id}|${e.id}` === a));
    if (!s || !b.startsWith(`${s.id}|`)) return;
    const ids = s.entries.map((e) => e.id);
    save((x) => moveEntry(x, s.id, ids, a.split('|')[1], ids.indexOf(b.split('|')[1])));
  };
  return (
    <aside className="rs-panel" aria-label="Resume sections">
      <ContactBox r={r} save={save} />
      <DndContext sensors={sensors} onDragEnd={onDragEnd} collisionDetection={sameKind}>
        <ol className="rs-sections">
          {sections.map((s) => (
            <DragRow key={s.id} id={`sec:${s.id}`} className="rs-section">
              {(handle) => <>
                <div className="rs-sec-h">{handle}
                  {s.custom
                    ? <>
                      <input className="rs-sec-name" aria-label="Section title" placeholder="Section title" autoFocus={!r.custom.find((c) => c.id === s.id)?.title}
                        value={r.custom.find((c) => c.id === s.id)?.title ?? ''} onChange={(e) => { const t = e.target.value; save((x) => renameSection(x, s.id, t)); }} />
                      <IconButton kind="remove" quiet label={`Delete section ${s.title}`} onClick={() => save((x) => removeSection(x, s.id))} />
                    </>
                    : <b>{s.title}</b>}
                </div>
                {s.id !== 'skills' && <ul className="rs-entries">
                  {s.entries.map((e) => (
                    <DragRow key={e.id} id={`${s.id}|${e.id}`} className={e.on ? undefined : 'off'}>
                      {(h) => <>
                        <div className="rs-e-row">
                          {h}
                          <input type="checkbox" checked={e.on} aria-label={`Show ${e.fields.title || 'untitled entry'}`} onChange={(ev) => { const on = ev.target.checked; save((x) => setOn(x, s.id, e.id, on)); }} />
                          <span className="rs-e-name">{e.fields.title || e.fields.subtitle || 'Untitled'}</span>
                          <button type="button" className="rs-link" onClick={() => addBullet(e, s.id)}>+ Add info</button>
                          <span className="rs-e-end">
                            {e.own && <IconButton kind="remove" quiet label={`Delete ${e.fields.title || 'entry'}`} onClick={() => save((x) => ({ ...x, own: { ...x.own, [s.id]: x.own[s.id].filter((o) => o.id !== e.id) } }))} />}
                          </span>
                        </div>
                        {e.bullets.length > 0 && (
                          <ul className="rs-points">
                            {e.bullets.map((b) => (
                              <DragRow key={b.id} id={`pt:${s.id}|${e.id}|${b.id}`}>
                                {(ph) => <>
                                  {ph}
                                  <input className="ui-field" aria-label={`${e.fields.title || e.fields.subtitle || s.title}: point`} placeholder="What you did" value={b.text}
                                    onChange={(ev) => setBullet(e, s.id, b, ev.target.value)}
                                    onKeyDown={(ev) => {
                                      if (!(ev.metaKey || ev.ctrlKey) || ev.key.toLowerCase() !== 'b') return;
                                      ev.preventDefault();
                                      const t = ev.currentTarget, v = t.value;
                                      setBullet(e, s.id, b, toggleBold(v, plainOffset(v, t.selectionStart ?? 0), plainOffset(v, t.selectionEnd ?? 0)));
                                    }} />
                                  <IconButton kind="remove" quiet label={`Remove point ${b.text || ''}`.trim()} onClick={() => setBullet(e, s.id, b, null)} />
                                </>}
                              </DragRow>
                            ))}
                          </ul>
                        )}
                      </>}
                    </DragRow>
                  ))}
                </ul>}
                {s.id !== 'skills' && <button type="button" className="rs-link rs-add" onClick={() => save((x) => ({ ...x, own: { ...x.own, [s.id]: [...x.own[s.id], { id: newId(), title: '', subtitle: '', dates: '', location: SECTION_PLACE[s.id] ?? '', bullets: [{ id: newId(), text: '' }] }] } }))}>
                  + Add {s.title}</button>}
                {s.id === 'education' && <IncludeBox r={r} src={src} save={save} />}
                {s.id === 'skills' && <SkillsBox r={r} src={src} save={save} />}
              </>}
            </DragRow>
          ))}
        </ol>
      </DndContext>
      <Button look="line" icon="plus" className="rs-add-section" onClick={() => save((x) => addSection(x, `x:${newId()}`))}>Add section</Button>
    </aside>
  );
};

type Save = (fn: (r: ResumeState) => ResumeState) => void;

/** Email and Mobile no., then the fields the student added (LinkedIn, Website, GitHub or their own). */
const ContactBox = ({ r, save }: { r: ResumeState; save: Save }) => {
  const [adding, setAdding] = useState(false);
  const add = (kind: ContactKind) => { save((x) => ({ ...x, contact: { ...x.contact, extra: [...x.contact.extra, { id: newId(), kind, label: '', value: '' }] } })); setAdding(false); };
  const taken = new Set(r.contact.extra.map((f) => f.kind));
  return (
    <div className="rs-box">
      <div className="rs-sec-h"><b>Contact</b></div>
      {(['email', 'phone'] as const).map((k) => (
        <label key={k} className="rs-field">{FIXED_LABEL[k]}
          <input className="ui-field" type={k === 'email' ? 'email' : 'tel'} value={r.contact[k]} onChange={(e) => { const v = e.target.value; save((x) => ({ ...x, contact: { ...x.contact, [k]: v } })); }} /></label>
      ))}
      {r.contact.extra.map((f) => (
        <div key={f.id} className="rs-field">
          {f.kind === 'other'
            ? <input className="rs-field-name" aria-label="Field name" placeholder="Field name" value={f.label} onChange={(e) => { const v = e.target.value; save((x) => setField(x, f.id, { label: v })); }} />
            : <span>{CONTACT_LABELS[f.kind]}</span>}
          <span className="rs-field-row">
            <input className="ui-field" aria-label={fieldName(f)} value={f.value} onChange={(e) => { const v = e.target.value; save((x) => setField(x, f.id, { value: v })); }} />
            <IconButton kind="remove" quiet label={`Remove ${fieldName(f)}`} onClick={() => save((x) => ({ ...x, contact: { ...x.contact, extra: x.contact.extra.filter((y) => y.id !== f.id) } }))} />
          </span>
        </div>
      ))}
      {adding
        ? <div className="rs-chips" role="group" aria-label="Add field">
          {CONTACT_KINDS.filter((k) => k === 'other' || !taken.has(k)).map((k) => <PickChip key={k} on={false} onClick={() => add(k)}>{CONTACT_LABELS[k]}</PickChip>)}
        </div>
        : <Button look="line" icon="plus" className="rs-add-field" onClick={() => setAdding(true)}>Add field</Button>}
    </div>
  );
};

/** Under Education: what its points include (GPA, relevant modules: any module in the plan). */
const IncludeBox = ({ r, src, save }: { r: ResumeState; src: Sources; save: Save }) => {
  const mods = planModules(src);
  return (
    <div className="rs-sub-box">
      <Toggle tone="dark" checked={r.options.gpa} onChange={(on) => save((x) => ({ ...freshPoint(x, 'gpa'), options: { ...x.options, gpa: on } }))}>
        GPA{src.gpa === null ? '' : ` (${src.gpa.toFixed(2)})`}</Toggle>
      <Toggle tone="dark" checked={r.options.relevant} onChange={(on) => save((x) => ({ ...freshPoint(x, 'relevant'), options: { ...x.options, relevant: on } }))}>Relevant modules</Toggle>
      {r.options.relevant && mods.length > 0 && (
        <div className="rs-chips" role="group" aria-label="Relevant modules">
          {mods.map((m) => <PickChip key={m.code} on={r.relevant.includes(m.code)} title={m.title}
            onClick={() => save((x) => ({ ...freshPoint(x, 'relevant'), relevant: x.relevant.includes(m.code) ? x.relevant.filter((c) => c !== m.code) : [...x.relevant, m.code] }))}>{m.code}</PickChip>)}
        </div>
      )}
    </div>
  );
};

/** Under Skills: skills suggested by the modules so far, and the student's own. */
const SkillsBox = ({ r, src, save }: { r: ResumeState; src: Sources; save: Save }) => {
  const suggested = suggestSkills(planModules(src));
  const [skill, setSkill] = useState(''), [group, setGroup] = useState('');
  const addSkill = (t: string) => {
    const v = t.trim(), g = group.trim();
    if (v) save((x) => ({ ...x, skills: x.skills.includes(v) ? x.skills : [...x.skills, v], skillGroups: g ? { ...x.skillGroups, [v]: g } : x.skillGroups }));
  };
  const own = r.skills.filter((s) => !suggested.includes(s));
  return (
    <div className="rs-sub-box">
      {suggested.length > 0 && (
        <div className="rs-chips" role="group" aria-label="Suggested skills">
          {suggested.map((s) => <PickChip key={s} on={r.skills.includes(s)} onClick={() => save((x) => ({ ...x, skills: x.skills.includes(s) ? x.skills.filter((y) => y !== s) : [...x.skills, s] }))}>{s}</PickChip>)}
        </div>
      )}
      <form className="rs-add-skill" onSubmit={(e) => { e.preventDefault(); addSkill(skill); setSkill(''); }}>
        <input className="ui-field rs-group" aria-label="Skill group" placeholder="Group" list="rs-groups" value={group} onChange={(e) => setGroup(e.target.value)} />
        <datalist id="rs-groups">{skillGroupNames(r).map((g) => <option key={g} value={g} />)}</datalist>
        <input className="ui-field" aria-label="Add skill" placeholder="Add skill" value={skill} onChange={(e) => setSkill(e.target.value)} />
        <Button look="line" icon="plus" type="submit">Add skill</Button>
      </form>
      {own.length > 0 && (
        <div className="rs-chips">{own.map((s) => (
          <span key={s} className="rs-own-skill">{s}<IconButton kind="remove" quiet label={`Remove ${s}`} onClick={() => save((x) => { const { [s]: _, ...skillGroups } = x.skillGroups; return { ...x, skills: x.skills.filter((y) => y !== s), skillGroups }; })} /></span>
        ))}</div>
      )}
    </div>
  );
};
