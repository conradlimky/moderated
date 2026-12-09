/** The Calculator's points calculators: each scheme that applies to this student (by their hall or
 * their degree's school), worked out from their GPA, their commitments and what they enter. */
import { useEffect, useState, type ReactNode } from 'react';
import { HOME_KEY, readHomeProfile } from '@shared/host';
import * as storage from '@shared/storage';
import { COMMITMENTS_KEY, readCommitments } from '../lib/commitments';
import { HOME_DATA } from '../lib/home/data';
import { appliesTo, score, type EntriesPart, type Scheme } from '../lib/points/engine';
import { changeChoices, entriesFor, inputsFor, POINTS_KEY, readPicks, readPoints, SCHEMES, semestersDone, writePick, type SchemeChoices } from '../lib/points/inputs';
import { newId } from '../lib/commitments';
import { Button, Icon, fieldClass, Segmented } from '../ui';
import { Found } from '../lib/found';

const ayLabel = (ay: string) => `AY${ay.slice(2, 4)}/${ay.slice(7, 9)}`;
const num = (s: string) => (s.trim() === '' || !Number.isFinite(+s) ? null : +s);

/** A scheme as one student sees it: whose it is (a degree, a hall) and what it is called on the card. */
interface Option { key: string; owner: string; title: string; scheme: Scheme }

/** The schemes for this student, kept current with Home, commitments and their own entries: their
 * hall's, and one per degree (a double degree has two) whose school runs one. */
const useSchemes = () => {
  const read = () => {
    const home = readHomeProfile();
    const degrees = [home?.degree ?? HOME_DATA.degrees.find((d) => !!home?.majorId && d.p === home.majorId)?.l, home?.secondDegree]
      .flatMap((l) => HOME_DATA.degrees.filter((d) => d.l === l).slice(0, 1));
    const hall = [...HOME_DATA.halls, ...HOME_DATA.houses].find((h) => h.id === home?.hall);
    const options = (kind: 'hall' | 'sep'): Option[] => {
      const seen = new Set<string>();
      const all = kind === 'hall'
        ? SCHEMES.filter((s) => appliesTo(s, { hall: home?.hall })).map((s) => ({ key: s.id, owner: hall?.label ?? 'Hall', title: `${hall?.label ?? 'Hall'} Points`, scheme: s }))
        : degrees.flatMap((d) => SCHEMES.filter((s) => !s.appliesTo.halls?.length && appliesTo(s, { school: d.s }))
          .map((s) => ({ key: s.id, owner: d.l, title: `${d.l} SEP Points`, scheme: s })));
      // two degrees in one school share its scheme: it is shown once
      return all.filter((o) => !seen.has(o.key) && !!seen.add(o.key));
    };
    return { hall: options('hall'), sep: options('sep'), commitments: readCommitments(), choices: readPoints(), matric: home?.matric };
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

/** Hall points first, then exchange (SEP) points: each a card of its own. A student with two
 * schemes in one card (a double degree in two schools) switches between them. */
/** `gpa`: the Calculator's GPA, and before S/U (`preSu`) for a scheme that asks for that. */
export const PointsPanel = ({ gpa }: { gpa: Gpas }) => {
  const { hall, sep, commitments, choices, matric } = useSchemes();
  const groups = [
    { id: 'hall', label: hall[0]?.scheme.label ?? 'Hall points', head: <Highlighter />, list: hall },
    { id: 'sep', label: 'SEP points', head: <Clip />, list: sep },
  ];
  return (<>{groups.filter((g) => g.list.length).map((g) => (
    <PointsCard key={g.id} {...g} gpa={gpa} commitments={commitments} choices={choices} matric={matric} />
  ))}</>);
};

const PointsCard = ({ id, label, head, list, gpa, commitments, choices, matric }: {
  id: string; label: string; head: ReactNode; list: Option[]; gpa: Gpas;
  commitments: ReturnType<typeof readCommitments>; choices: ReturnType<typeof readPoints>; matric?: string;
}) => {
  const [pick, setPick] = useState(() => readPicks()[id] ?? list[0].key);
  const o = list.find((x) => x.key === pick) ?? list[0];
  const choose = (key: string) => { setPick(key); writePick(id, key); };
  return (
    <section className={`card tab points ${id}`} aria-label={label}>
      {head}
      <SchemeCard s={o.scheme} title={o.title} c={choices[o.scheme.id] ?? {}} gpa={gpa} commitments={commitments} matric={matric}
        pick={list.length > 1 && <Segmented label="Degree" className="pt-pick" value={o.key} onChange={choose} options={list.map((x) => ({ id: x.key, label: x.owner }))} />} />
    </section>
  );
};

type Gpas = { gpa: number | null; preSu: number | null };
const SchemeCard = ({ s, title, pick, c, gpa: gpas, commitments, matric }: { s: Scheme; title: string; pick: ReactNode; c: SchemeChoices; gpa: Gpas; commitments: ReturnType<typeof readCommitments>; matric?: string }) => {
  const gpa = s.parts.some((p) => p.kind === 'gpa' && p.preSu) ? gpas.preSu : gpas.gpa;
  const done = semestersDone(matric, new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Singapore' }));
  const r = score(s, inputsFor(s, commitments, c, gpa, done));
  const set = (fn: (c: SchemeChoices) => SchemeChoices) => changeChoices(s.id, fn);
  const first = +(matric ?? '2025').slice(0, 4);
  const years = Array.from({ length: 6 }, (_, i) => `${first + i}-${first + i + 1}`);
  const field = (label: string, value: number | undefined | null, placeholder: string, onChange: (v: number | null) => void) => (
    <NumField key={label} label={label} value={value ?? null} placeholder={placeholder} onChange={onChange} />
  );
  return (
    <article className="pt-scheme" aria-label={title}>
      <div className="pt-top">
        <div className="pt-big" role="status" aria-label={`Total for ${title}`}>
          <Found text={r.total === null ? '–' : String(r.total)} salt={s.id} scr={['o', 'k', 'o']} />{r.max !== null && <small>/{r.max}</small>}</div>
        <h3 className="pt-name">{title}</h3>
        {pick}
      </div>
      {s.parts.map((p, i) => {
        const pr = r.parts[i];
        const pts = <span className="pt-pts">{pr.points === null ? '–' : pr.points}{pr.max !== null ? ` / ${pr.max}` : ''}</span>;
        const head = (input?: ReactNode) => <div className="pt-part-h"><b>{p.label}</b>{input}{pts}</div>;
        if (p.kind === 'gpa') return (
          <div key={p.id} className="pt-part">{head(field(`${p.label} for ${s.label}`, c.gpa, gpa === null ? '' : gpa.toFixed(2), (v) => set((x) => ({ ...x, gpa: v }))))}</div>
        );
        if (p.kind === 'seniority') return (
          <div key={p.id} className="pt-part">{head(field(`${p.label}: semesters completed`, c.counts?.[p.id], done === null ? '' : String(done),
            (v) => set((x) => ({ ...x, counts: setValue(x.counts, p.id, v) }))))}</div>
        );
        if (p.kind === 'count') return (
          <div key={p.id} className="pt-part">{head(field(`${p.label}: ${(p.prompt ?? 'how many').toLowerCase()}`, c.counts?.[p.id], '',
            (v) => set((x) => ({ ...x, counts: { ...x.counts, [p.id]: v ?? 0 } }))))}</div>
        );
        return <EntriesBlock key={p.id} p={p} head={head()} c={c} commitments={commitments} dropped={pr.dropped} years={years} set={set} />;
      })}
    </article>
  );
};

/** A number typed as text, saved as each keystroke makes a number (so "4." stays while "4.25" is typed). */
const NumField = ({ label, value, placeholder, onChange }: { label: string; value: number | null; placeholder: string; onChange: (v: number | null) => void }) => {
  const [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => { if (num(text) !== value) setText(value === null ? '' : String(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <input className={fieldClass('num')} inputMode="decimal" aria-label={label} placeholder={placeholder} value={text}
    onChange={(e) => { setText(e.target.value); onChange(num(e.target.value)); }} />;
};
/** A name given to an entry, or (empty) the commitment's own again. */
const setText = (vs: Record<string, string> | undefined, k: string, v: string) => {
  const out = { ...vs };
  if (v.trim()) out[k] = v; else delete out[k];
  return out;
};
const setValue = (vs: Record<string, number> | undefined, k: string, v: number | null) => {
  const out = { ...vs };
  if (v === null) delete out[k]; else out[k] = v;
  return out;
};
const EntriesBlock = ({ p, head, c, commitments, dropped, years, set }: {
  p: EntriesPart; head: ReactNode; c: SchemeChoices; commitments: ReturnType<typeof readCommitments>; dropped: { id: string; why: string }[];
  years: string[]; set: (fn: (c: SchemeChoices) => SchemeChoices) => void;
}) => {
  const list = entriesFor(p, commitments, c);
  const [open, setOpen] = useState<string[]>([]);
  const toggle = (k: string) => setOpen((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]));
  const manual = (fn: (l: NonNullable<SchemeChoices['manual']>[string]) => NonNullable<SchemeChoices['manual']>[string]) =>
    set((x) => ({ ...x, manual: { ...x.manual, [p.id]: fn(x.manual?.[p.id] ?? []) } }));
  const add = () => {
    const id = newId();
    manual((l) => [...l, { id, label: '', ay: years.find((y) => y >= String(new Date().getFullYear() - 1)) ?? years[0], level: p.levels[0]?.id ?? null }]);
    setOpen((o) => [...o, `${p.id}:${id}`]);
  };
  return (
    <div className="pt-part">{head}
      <ul className="pt-entries">
        {list.map((e) => {
          const why = dropped.find((d) => d.id === e.id)?.why
            ?? (p.minWeeks && e.weeks != null && e.weeks < p.minWeeks ? `shorter than ${p.minWeeks} weeks` : undefined);
          const name = e.label || 'Untitled', at = ayLabel(e.ay), isOpen = open.includes(e.key);
          return (
            <li key={e.key} className={`pt-card${!e.on || why ? ' out' : ''}`}>
              <div className="pt-card-h">
                <input type="checkbox" checked={e.on} aria-label={`Count ${name}, ${at}`}
                  onChange={(ev) => set((x) => ({ ...x, off: ev.target.checked ? (x.off ?? []).filter((k) => k !== e.key) : [...(x.off ?? []), e.key] }))} />
                <button type="button" className="pt-card-t" aria-expanded={isOpen} aria-label={`${name}, ${at}: ${isOpen ? 'close' : 'edit'}`} onClick={() => toggle(e.key)}>
                  <b>{name}</b>
                  <small>{at} · {p.levels.find((l) => l.id === e.level)?.label ?? ''}</small>
                  <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" /></svg>
                </button>
              </div>
              {why && <small className="pt-why" role="alert"><Icon name="warn" /> {why[0].toUpperCase() + why.slice(1)}</small>}
              {isOpen && (
                <div className="pt-card-b">
                  <label className="pt-f wide"><span>Name</span>
                    <input className="ui-field" aria-label="Entry name" value={e.label} placeholder={e.commitment ? '' : 'What it was'}
                      onChange={(ev) => { const v = ev.target.value; if (e.commitment) set((x) => ({ ...x, labels: setText(x.labels, e.key, v) })); else manual((l) => l.map((x) => (x.id === e.id ? { ...x, label: v } : x))); }} /></label>
                  <label className="pt-f"><span>Year</span>
                    <select className="ui-field" aria-label={`Year of ${name}`} value={e.ay} disabled={!!e.commitment}
                      onChange={(ev) => manual((l) => l.map((x) => (x.id === e.id ? { ...x, ay: ev.target.value } : x)))}>
                      {(years.includes(e.ay) ? years : [e.ay, ...years]).map((y) => <option key={y} value={y}>{ayLabel(y)}</option>)}
                    </select></label>
                  <label className="pt-f"><span>Level</span>
                    <select className="ui-field" aria-label={`Level of ${name}, ${at}`} value={e.level ?? ''}
                      onChange={(ev) => set((x) => ({ ...x, levels: { ...x.levels, [e.key]: ev.target.value } }))}>
                      {p.levels.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                    </select></label>
                  {!e.commitment && <Button look="line" className="pt-del" onClick={() => manual((l) => l.filter((x) => x.id !== e.id))}>Delete entry</Button>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <Button look="line" icon="plus" onClick={add}>Add {p.label}</Button>
    </div>
  );
};
