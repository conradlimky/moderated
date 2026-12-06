/** The Calculator's points calculators: each scheme that applies to this student (by their hall or
 * their degree's school), worked out from their GPA, their commitments and what they enter. */
import { useEffect, useState, type ReactNode } from 'react';
import { HOME_KEY, readHomeProfile } from '@shared/host';
import * as storage from '@shared/storage';
import { COMMITMENTS_KEY, readCommitments } from '../lib/commitments';
import { HOME_DATA } from '../lib/home/data';
import { appliesTo, score, type EntriesPart, type Scheme } from '../lib/points/engine';
import { changeChoices, entriesFor, inputsFor, POINTS_KEY, readPoints, SCHEMES, semestersDone, type SchemeChoices } from '../lib/points/inputs';
import { newId } from '../lib/commitments';
import { Button, Icon, IconButton, fieldClass } from '../ui';
import { Found } from '../lib/found';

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

/** A highlighter (Hall) and a binder clip holding a tag (SEP), hanging over each card's top left like
 * the pencil and eraser, in the site's black, white and orange. */
const Highlighter = () => (
  <div className="hilite" aria-hidden="true"><span className="cap" /><span className="barrel"><Found text="Hall" salt="hilite" scr={['w', 'k', 'w']} /></span><span className="nib" /></div>
);
const Clip = () => (
  <div className="clip" aria-hidden="true"><span className="wires" /><span className="jaw" /><span className="tag"><Found text="SEP" salt="clip" scr={['w', 'k', 'w']} /></span></div>
);

/** Hall points first, then exchange (SEP) points: each a card of its own. */
export const PointsPanel = ({ gpa }: { gpa: number | null }) => {
  const { schemes, commitments, choices, matric } = useSchemes();
  const groups = [
    { id: 'hall', label: 'Hall points', head: <Highlighter />, list: schemes.filter((s) => s.appliesTo.halls?.length) },
    { id: 'sep', label: 'SEP points', head: <Clip />, list: schemes.filter((s) => !s.appliesTo.halls?.length) },
  ];
  return (<>{groups.filter((g) => g.list.length).map((g) => (
    <section key={g.id} className={`card tab points ${g.id}`} aria-label={g.label}>
      {g.head}
      {g.list.map((s) => <SchemeCard key={s.id} s={s} titled={g.list.length > 1} c={choices[s.id] ?? {}} gpa={gpa} commitments={commitments} matric={matric} />)}
    </section>
  ))}</>);
};

const SchemeCard = ({ s, titled, c, gpa, commitments, matric }: { s: Scheme; titled: boolean; c: SchemeChoices; gpa: number | null; commitments: ReturnType<typeof readCommitments>; matric?: string }) => {
  const done = semestersDone(matric, new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Singapore' }));
  const r = score(s, inputsFor(s, commitments, c, gpa, done));
  const set = (fn: (c: SchemeChoices) => SchemeChoices) => changeChoices(s.id, fn);
  const first = +(matric ?? '2025').slice(0, 4);
  const years = Array.from({ length: 6 }, (_, i) => `${first + i}-${first + i + 1}`);
  const field = (label: string, value: number | undefined | null, placeholder: string, onChange: (v: number | null) => void) => (
    <input className={fieldClass('num')} inputMode="decimal" aria-label={label} placeholder={placeholder} value={value ?? ''} onChange={(e) => onChange(num(e.target.value))} />
  );
  return (
    <article className="pt-scheme" aria-label={s.label}>
      <div className="pt-top">
        {titled && <h3>{s.label}</h3>}
        <div className="pt-big" role="status" aria-label={`Total for ${s.label}`}>
          <Found text={r.total === null ? '–' : String(r.total)} salt={s.id} scr={['o', 'k', 'o']} />{r.max !== null && <small>/{r.max}</small>}</div>
      </div>
      {s.parts.map((p, i) => {
        const pr = r.parts[i];
        const pts = <span className="pt-pts">{pr.points === null ? '–' : pr.points}{pr.max !== null ? ` / ${pr.max}` : ''}</span>;
        const head = (input?: ReactNode) => <div className="pt-part-h"><b>{p.label}</b>{input}{pts}</div>;
        if (p.kind === 'gpa') return (
          <div key={p.id} className="pt-part">{head(field(`GPA for ${s.label}`, c.gpa, gpa === null ? '' : gpa.toFixed(2), (v) => set((x) => ({ ...x, gpa: v }))))}</div>
        );
        if (p.kind === 'seniority') return (
          <div key={p.id} className="pt-part">{head(field(`${p.label}: semesters completed`, c.counts?.[p.id], done === null ? '' : String(done),
            (v) => set((x) => ({ ...x, counts: setValue(x.counts, p.id, v) }))))}</div>
        );
        if (p.kind === 'count') return (
          <div key={p.id} className="pt-part">{head(field(`${p.label}: ${(p.prompt ?? 'how many').toLowerCase()}`, c.counts?.[p.id], '',
            (v) => set((x) => ({ ...x, counts: { ...x.counts, [p.id]: v ?? 0 } }))))}
            {p.each === null && <ValueField label={`${p.label}: points each`} value={c.values?.[p.id]} onChange={(v) => set((x) => ({ ...x, values: setValue(x.values, p.id, v) }))} />}
          </div>
        );
        return <EntriesBlock key={p.id} p={p} head={head()} c={c} commitments={commitments} dropped={pr.dropped} years={years} set={set} />;
      })}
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
  const manual = (fn: (l: NonNullable<SchemeChoices['manual']>[string]) => NonNullable<SchemeChoices['manual']>[string]) =>
    set((x) => ({ ...x, manual: { ...x.manual, [p.id]: fn(x.manual?.[p.id] ?? []) } }));
  return (
    <div className="pt-part">{head}
      <ul className="pt-entries">
        {list.map((e) => {
          const why = dropped.find((d) => d.id === e.id)?.why
            ?? (p.minWeeks && e.weeks != null && e.weeks < p.minWeeks ? `shorter than ${p.minWeeks} weeks` : undefined);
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
              {why && <small className="pt-why" role="alert"><Icon name="warn" /> {why[0].toUpperCase() + why.slice(1)}</small>}
            </li>
          );
        })}
      </ul>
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
