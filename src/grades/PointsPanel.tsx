/** The Calculator's points calculators: each scheme that applies to this student (by their hall or
 * their degree's school), worked out from their GPA, their commitments and what they enter. Never
 * shown as official: each says its status and source, and that the official calculation may differ. */
import { useEffect, useState, type ReactNode } from 'react';
import { HOME_KEY, readHomeProfile } from '@shared/host';
import * as storage from '@shared/storage';
import { COMMITMENTS_KEY, readCommitments } from '../lib/commitments';
import { HOME_DATA } from '../lib/home/data';
import { appliesTo, score, type EntriesPart, type Scheme } from '../lib/points/engine';
import { changeChoices, entriesFor, inputsFor, POINTS_KEY, readPoints, SCHEMES, semestersDone, type SchemeChoices } from '../lib/points/inputs';
import { newId } from '../lib/commitments';
import { Button, IconButton, fieldClass } from '../ui';

const STATUS = {
  official: 'Published by NUS',
  partial: 'Partly published: some values are estimates',
  template: 'Template: fill in the values from your handbook',
} as const;

const ayLabel = (ay: string) => `AY${ay.slice(2, 4)}/${ay.slice(7, 9)}`;
const num = (s: string) => (s.trim() === '' || !Number.isFinite(+s) ? null : +s);

/** The schemes for this student, kept current with Home, commitments and their own entries. */
const useSchemes = () => {
  const read = () => {
    const home = readHomeProfile();
    const school = HOME_DATA.degrees.find((d) => d.l === home?.degree || (!!home?.majorId && d.p === home.majorId))?.s ?? null;
    return { schemes: SCHEMES.filter((s) => appliesTo(s, { hall: home?.hall, school })), commitments: readCommitments(), choices: readPoints(), matric: home?.matric };
  };
  const [state, setState] = useState(read);
  useEffect(() => storage.subscribe((k) => { if (k === null || k === HOME_KEY || k === COMMITMENTS_KEY || k === POINTS_KEY) setState(read()); }), []);
  return state;
};

export const PointsPanel = ({ gpa }: { gpa: number | null }) => {
  const { schemes, commitments, choices, matric } = useSchemes();
  if (!schemes.length) return null;
  return (
    <section className="card points" aria-label="Points calculators">
      <h2>Points</h2>
      <p className="pt-lede">Estimates from your GPA, your commitments and what you enter here. The official calculation may differ.</p>
      {schemes.map((s) => <SchemeCard key={s.id} s={s} c={choices[s.id] ?? {}} gpa={gpa} commitments={commitments} matric={matric} />)}
    </section>
  );
};

const SchemeCard = ({ s, c, gpa, commitments, matric }: { s: Scheme; c: SchemeChoices; gpa: number | null; commitments: ReturnType<typeof readCommitments>; matric?: string }) => {
  const done = semestersDone(matric, new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Singapore' }));
  const r = score(s, inputsFor(s, commitments, c, gpa, done));
  const set = (fn: (c: SchemeChoices) => SchemeChoices) => changeChoices(s.id, fn);
  const first = +(matric ?? '2025').slice(0, 4);
  const years = Array.from({ length: 6 }, (_, i) => `${first + i}-${first + i + 1}`);
  return (
    <article className="pt-scheme" aria-label={s.label}>
      <header>
        <h3>{s.label}</h3>
        <span className={`pt-status ${s.status}`}>{STATUS[s.status]}</span>
      </header>
      <p className="pt-about">{s.about} <a href={s.sourceUrl} target="_blank" rel="noreferrer">Source</a>, checked {s.reviewedOn.split('-').reverse().join('/')}.</p>
      {s.parts.map((p, i) => {
        const pr = r.parts[i];
        const head = <div className="pt-part-h"><b>{p.label}</b>{p.weight !== undefined && s.total === 'weighted' && <small>{Math.round(p.weight * 100)}%</small>}
          <span className="pt-pts">{pr.points === null ? '?' : pr.points}{pr.max !== null ? ` / ${pr.max}` : ''}</span></div>;
        if (p.kind === 'gpa') return (
          <div key={p.id} className="pt-part">{head}
            <label className="pt-row">GPA {c.gpa === undefined || c.gpa === null ? <small>{gpa === null ? '(no grades in the Calculator yet)' : '(from the Calculator)'}</small> : <small>(your own figure)</small>}
              <input className={fieldClass('num')} inputMode="decimal" aria-label={`GPA for ${s.label}`} placeholder={gpa === null ? '' : gpa.toFixed(2)}
                value={c.gpa ?? ''} onChange={(e) => set((x) => ({ ...x, gpa: num(e.target.value) }))} /></label>
            {p.note && <p className="pt-note">{p.note}</p>}
          </div>
        );
        if (p.kind === 'seniority') return (
          <div key={p.id} className="pt-part">{head}
            <label className="pt-row">Semesters completed {c.counts?.[p.id] === undefined ? <small>{done === null ? '(set your matriculation term on Home)' : '(from your matriculation term)'}</small> : <small>(your own figure)</small>}
              <input className={fieldClass('num')} inputMode="numeric" aria-label={`${p.label}: semesters completed`} placeholder={done === null ? '' : String(done)} value={c.counts?.[p.id] ?? ''}
                onChange={(e) => { const v = num(e.target.value); set((x) => ({ ...x, counts: setValue(x.counts, p.id, v) })); }} /></label>
            {p.note && <p className="pt-note">{p.note}</p>}
          </div>
        );
        if (p.kind === 'count') return (
          <div key={p.id} className="pt-part">{head}
            <label className="pt-row">{p.prompt ?? 'How many'}
              <input className={fieldClass('num')} inputMode="numeric" aria-label={`${p.label}: ${(p.prompt ?? 'how many').toLowerCase()}`} value={c.counts?.[p.id] ?? ''}
                onChange={(e) => set((x) => ({ ...x, counts: { ...x.counts, [p.id]: num(e.target.value) ?? 0 } }))} /></label>
            {p.each === null && <ValueField label={`${p.label}: points each`} value={c.values?.[p.id]} onChange={(v) => set((x) => ({ ...x, values: setValue(x.values, p.id, v) }))} />}
            {p.note && <p className="pt-note">{p.note}</p>}
          </div>
        );
        return <EntriesBlock key={p.id} p={p} head={head} c={c} commitments={commitments} dropped={pr.dropped} years={years} set={set} />;
      })}
      <div className="pt-total" role="status">
        <b>Estimate</b> {r.total === null ? 'needs the values below' : `${r.total}${r.max !== null ? ` / ${r.max}` : ' points'}`}
        {r.missing.length > 0 && <small>Still to fill in: {r.missing.join('; ')}</small>}
      </div>
    </article>
  );
};

const setValue = (vs: Record<string, number> | undefined, k: string, v: number | null) => {
  const out = { ...vs };
  if (v === null) delete out[k]; else out[k] = v;
  return out;
};
const ValueField = ({ label, value, onChange }: { label: string; value?: number; onChange: (v: number | null) => void }) => (
  <label className="pt-row pt-value">{label}
    <input className={fieldClass('num')} inputMode="decimal" aria-label={label} value={value ?? ''} onChange={(e) => onChange(num(e.target.value))} /></label>
);

const EntriesBlock = ({ p, head, c, commitments, dropped, years, set }: {
  p: EntriesPart; head: ReactNode; c: SchemeChoices; commitments: ReturnType<typeof readCommitments>; dropped: { id: string; why: string }[];
  years: string[]; set: (fn: (c: SchemeChoices) => SchemeChoices) => void;
}) => {
  const list = entriesFor(p, commitments, c);
  const counting = [p.years && `the latest ${p.years} academic year${p.years > 1 ? 's' : ''}`, p.perYear && `at most ${p.perYear} a year`, p.best && `the best ${p.best}`].filter(Boolean);
  const cap = p.cap === undefined ? '' : `${counting.length ? ', up to' : 'Up to'} ${p.cap} points`;
  const rules = counting.length || cap ? `${counting.length ? `Counts ${counting.join(', ')}` : ''}${cap}.` : '';
  const manual = (fn: (l: NonNullable<SchemeChoices['manual']>[string]) => NonNullable<SchemeChoices['manual']>[string]) =>
    set((x) => ({ ...x, manual: { ...x.manual, [p.id]: fn(x.manual?.[p.id] ?? []) } }));
  return (
    <div className="pt-part">{head}
      {rules && <p className="pt-note">{rules}</p>}
      {p.note && <p className="pt-note">{p.note}</p>}
      <ul className="pt-entries">
        {list.map((e) => {
          const why = dropped.find((d) => d.id === e.id)?.why;
          return (
            <li key={e.id} className={!e.on || why ? 'out' : undefined}>
              {e.commitment ? (
                <label className="pt-on"><input type="checkbox" checked={e.on} aria-label={`Count ${e.label}, ${ayLabel(e.ay)}`}
                  onChange={(ev) => set((x) => ({ ...x, off: ev.target.checked ? (x.off ?? []).filter((k) => k !== e.key) : [...(x.off ?? []), e.key] }))} />
                  <span>{e.label}</span></label>
              ) : (
                <input className="ui-field pt-name" aria-label="Entry name" value={e.label} placeholder="What it was"
                  onChange={(ev) => manual((l) => l.map((x) => (x.id === e.id ? { ...x, label: ev.target.value } : x)))} />
              )}
              {e.commitment ? <small>{ayLabel(e.ay)}</small> : (
                <select className="ui-field" aria-label={`Year of ${e.label || 'entry'}`} value={e.ay} onChange={(ev) => manual((l) => l.map((x) => (x.id === e.id ? { ...x, ay: ev.target.value } : x)))}>
                  {years.map((y) => <option key={y} value={y}>{ayLabel(y)}</option>)}
                </select>
              )}
              <select className="ui-field" aria-label={`Level of ${e.label || 'entry'}, ${ayLabel(e.ay)}`} value={e.level ?? ''}
                onChange={(ev) => set((x) => ({ ...x, levels: { ...x.levels, [e.key]: ev.target.value } }))}>
                {p.levels.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
              </select>
              {!e.commitment && <IconButton kind="remove" quiet label={`Delete ${e.label || 'entry'}`} onClick={() => manual((l) => l.filter((x) => x.id !== e.id))} />}
              {why && <small className="pt-why">Not counted: {why}</small>}
            </li>
          );
        })}
      </ul>
      {!list.length && <p className="pt-note">{p.from?.length ? 'No commitments of this kind yet. Add them in the Timetable or the Planner, or add one here.' : 'Nothing added yet.'}</p>}
      <Button look="line" icon="plus" onClick={() => manual((l) => [...l, { id: newId(), label: '', ay: years.find((y) => y >= String(new Date().getFullYear() - 1)) ?? years[0], level: p.levels[0]?.id ?? null }])}>Add to {p.label}</Button>
      {p.levels.some((l) => l.points === null) && (
        <div className="pt-values">
          {p.levels.filter((l) => l.points === null).map((l) => (
            <ValueField key={l.id} label={`Points for ${l.label}`} value={c.values?.[`${p.id}.${l.id}`]} onChange={(v) => set((x) => ({ ...x, values: setValue(x.values, `${p.id}.${l.id}`, v) }))} />
          ))}
        </div>
      )}
    </div>
  );
};
