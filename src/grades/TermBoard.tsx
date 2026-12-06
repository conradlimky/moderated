import { useState, type ReactNode } from 'react';
import { ayShort } from '@shared/common';
import { Found } from '../lib/found';
import { GRADES, PASS } from '../lib/grades/curve';
import { eraserParts, ringSvg, rulerSvg, type RulerItem } from '../lib/grades/draw';
import { auThrough, cgpaThrough, gpaOf, termMods } from '../lib/grades/gpa';
import { CODE_RE, cleanCode } from '../lib/grades/nusmods';
import { stats, modGrade } from '../lib/grades/stats';
import { SU_Y1, isSU, suLetter, suWarn } from '../lib/grades/su';
import { homeProfile } from '../lib/grades/state';
import { SEMS, ayList, nowTerm, termLabel, yearOf } from '../lib/grades/terms';
import type { GradeMod } from '../lib/grades/types';
import { AddPanel, loadModList, type AddUI } from './AddPanel';
import { Field } from './Field';
import { SvgBox } from './SvgBox';
import type { Grades } from './useGrades';
import { TermDrag, useDragRow, useDropTarget } from './useTermDrag';
import { Button, EmptyState, IconButton, Toggle, segClass } from '../ui';

/** The cGPA in cut-paper letters, or a faint -.-- before there is one. */
export const CgText = ({ v }: { v: number | null }) => v == null
  ? <span style={{ fontFamily: "'IBM Plex Mono'", fontWeight: 600, opacity: 0.35 }}>-.--</span>
  : <Found text={v.toFixed(2)} salt="cgpa" />;

export const SuWarnings = ({ m, g }: { m: GradeMod; g: Grades }) => (
  <>{suWarn(m, g.su, g.base, g.S.rho).map((w, i) => <span key={i} className={`suw ${w.cls}`} title={w.title}>⚠ {w.text}</span>)}</>
);

export const TermOptions = ({ g }: { g: Grades }) => (
  <>{ayList(g.S).map((a) => SEMS.map(([s]) => <option key={`${a}|${s}`} value={`${a}|${s}`}>{termLabel(a, s)}</option>))}</>
);

const Pencil = () => (
  <div className="pencil" aria-label="Grades"><span className="pend" /><span className="barrel"><Found text="Grades" salt="pencil" scr={['w', 'o', 'w']} /></span>
    <svg className="ptip" viewBox="0 0 60 52" preserveAspectRatio="none"><path d="M0 0 L60 26 L0 52Z" fill="rgb(var(--pin))" /><path d="M42 18.2 L60 26 L42 33.8Z" fill="rgb(var(--ink))" /></svg></div>
);

const SuCard = ({ g }: { g: Grades }) => {
  const { S, su: R, update } = g, used = R.y1 + R.later;
  const over = Object.values(R.flags).some((f) => /limit|carry|left after/.test(f)) || R.rows.some((r) => r.left < 0); // red only when the allowance itself is exceeded
  const { worn, shavings } = eraserParts(used);
  return (
    <section className="card tab sutab" id="sumeter">
      <div className="eraser" aria-label="S/U"><span className="rub l" /><span className="sleeve"><Found text="S/U" salt="eraser" scr={['w', 'k', 'w']} /></span>
        <span className="rub r" style={{ width: worn }} /><span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: shavings }} /></div>
      <div className="subox">
        <div className="sul"><div className="su-ring"><span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: ringSvg(R) }} />
          <div className={`rnum ${over ? 'over' : ''}`}><b>{used + R.planned}</b><span className="of32">/ {SU_Y1}</span></div></div></div>
        <table className="suplan"><thead><tr><th /><th>S/U’d</th><th>Plan</th><th>Left</th></tr></thead><tbody>
          {R.rows.map((r) => (
            <tr key={r.y} className={r.y === R.now ? 'now' : ''}><th>Y{r.y}</th><td>{r.mods}</td>
              <td><Field className="ui-field ui-field--num" inputMode="numeric" placeholder="0" value={S.suPlan[r.y] ?? ''}
                onValue={(v) => update((S2) => { S2.suPlan[r.y] = v.trim(); })} /></td>
              <td className={r.left < 0 ? 'bad' : ''}>{r.left}</td></tr>
          ))}
        </tbody></table>
      </div>
    </section>
  );
};

const ModRow = ({ m, g, go, onEdit }: { m: GradeMod; g: Grades; go: (v: string) => void; onEdit: () => void }) => {
  const { update, S } = g, gr = modGrade(m, S.rho), drag = useDragRow(m.id);
  let gcell;
  if (gr.kind === 'cscu') {
    const st = stats(m, S.rho);
    gcell = <span className="gchip">{m.actual || (st && st.anyDone ? (st.gi <= PASS ? 'CS' : 'CU') : 'CS/CU')}</span>;
  } else {
    const st = stats(m, S.rho), pred = st && st.anyDone ? st.g : null;
    gcell = (
      <select className={`gsel ${m.actual ? 'act' : pred ? '' : 'none'}`} title="Grade" value={m.actual}
        onChange={(e) => update((S2) => { S2.mods.find((x) => x.id === m.id)!.actual = e.target.value; })}>
        <option value="">{pred || '—'}</option>{GRADES.map((x) => <option key={x.g} value={x.g}>{x.g}</option>)}</select>
    );
  }
  const suTxt = isSU(m, g.ctx) && !gr.kind && gr.g ? ` · ${suLetter(gr.g)}` : '';
  return (
    <div className={`mod ${drag.cls}`} data-id={m.id} ref={drag.ref} {...drag.attributes} {...drag.listeners} role={undefined} tabIndex={undefined}
      onClick={(e) => { if (!(e.target as Element).closest('[data-stop],button')) go(m.id); }}>
      <span className="code">{m.code}</span>
      <span className="tt">{m.title || '—'}<small>{m.units} units{m.mode === 'cscu' ? ' · CS/CU' : ''}{suTxt}</small></span>
      <span className="sucell" data-stop="1">{m.mode === 'letter' && <><SuWarnings m={m} g={g} /><Toggle tone="dark" checked={m.su} onChange={(on) => update((S2) => { S2.mods.find((x) => x.id === m.id)!.su = on; })}>S/U</Toggle></>}</span>
      <span className="gcell" data-stop="1">{gcell}</span>
      <IconButton kind="edit" label="Edit module" onClick={onEdit} />
      <IconButton kind="remove" label="Remove" onClick={() => update((S2) => { S2.mods = S2.mods.filter((x) => x.id !== m.id); })} />
    </div>
  );
};

const EditRow = ({ m, g, err, setErr, done }: { m: GradeMod; g: Grades; err: string; setErr: (e: string) => void; done: () => void }) => {
  const [f, setF] = useState({ code: m.code, title: m.title, units: String(m.units), term: `${m.ay}|${m.sem}`, mode: m.mode, su: m.suEligible !== false });
  const save = () => {
    const code = cleanCode(f.code), title = f.title.trim(), units = f.units.trim();
    const [ay, sem] = f.term.split('|');
    const e = (!CODE_RE.test(code) ? 'Enter a module code, e.g. CS1010.' : '')
      || (g.S.mods.some((x) => x.id !== m.id && x.code === code && x.ay === ay && +x.sem === +sem) ? `${code} is already in ${termLabel(ay, sem)}.` : '')
      || (!/^\d{1,2}$/.test(units) ? 'Units must be a whole number, 0 or more.' : '');
    if (e) { setErr(e); return; }
    g.update((S2) => {
      const t = S2.mods.find((x) => x.id === m.id);
      if (!t) return;
      if (t.mode !== f.mode) t.actual = '';
      Object.assign(t, { code, title, units: +units, ay, sem: +sem, mode: f.mode });
      t.suEligible = f.su ? (t.suEligible === false ? true : t.suEligible) : false;
      if (t.mode === 'cscu') t.su = false;
    });
    done();
  };
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); save(); } };
  return (
    <div className="medit" data-id={m.id}>
      <div><span className="ui-label">Code</span><input className="ui-field" id="e_code" autoFocus value={f.code} onKeyDown={enter} onChange={(e) => setF({ ...f, code: e.target.value })} /></div>
      <div className="nm"><span className="ui-label">Name</span><input className="ui-field" id="e_title" value={f.title} onKeyDown={enter} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
      <div><span className="ui-label">Units</span><input className="ui-field ui-field--num" id="e_units" inputMode="numeric" value={f.units} onKeyDown={enter} onChange={(e) => setF({ ...f, units: e.target.value })} /></div>
      <div className="two"><span className="ui-label">Semester</span><select className="ui-field" id="e_term" value={f.term} onChange={(e) => setF({ ...f, term: e.target.value })}><TermOptions g={g} /></select></div>
      <div><span className="ui-label">Grading</span><select className="ui-field" id="e_mode" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as GradeMod['mode'] })}><option value="letter">A-F</option><option value="cscu">CS/CU</option></select></div>
      <Toggle tone="dark" className="full" inputProps={{ id: 'e_su' }} checked={f.su} onChange={(on) => setF({ ...f, su: on })}>S/U allowed</Toggle>
      {err && <div className="err full">{err}</div>}
      <div className="row full"><Button look="pin" onClick={save}>Save</Button><Button look="ghost" onClick={done}>Cancel</Button></div>
    </div>
  );
};

const DropButton = ({ kind, v, className, onClick, children }: { kind: 'ay' | 'sem'; v: string | number; className: string; onClick: () => void; children: ReactNode }) => {
  const t = useDropTarget(kind, v);
  return <button ref={t.ref} data-v={v} className={`${className} ${t.hot}`} onClick={onClick}>{children}</button>;
};
const ModList = ({ children }: { children: ReactNode }) => {
  const t = useDropTarget('list');
  return <div ref={t.ref} className={`mods ${t.hot}`}>{children}</div>;
};

/** The term board: the cGPA ruler, the term's mods with add, edit and drag between terms, and the
 * S/U allowance. */
export const TermBoard = ({ g, go, ui, setUi }: { g: Grades; go: (v: string) => void; ui: AddUI & { edit: string | null }; setUi: (u: AddUI & { edit: string | null }) => void }) => {
  const { S, update, ctx } = g, T = S.term;
  const c = cgpaThrough(S.mods, T.ay, T.sem, S.preSU, ctx), sg = gpaOf(termMods(S.mods, T.ay, T.sem), S.preSU, ctx), A = auThrough(S.mods, T.ay, T.sem, ctx);
  const mods = termMods(S.mods, T.ay, T.sem);
  const ruler = (W: number) => {
    const items: RulerItem[] = [];
    for (const m of mods) { const gr = modGrade(m, S.rho); if (gr.kind === 'cscu' || !gr.g) continue; items.push({ m, g: gr, su: isSU(m, ctx) && !S.preSU }); }
    return rulerSvg(W, items, c.v);
  };
  const hp = homeProfile(), ay0 = +nowTerm().ay.slice(0, 4);
  const matrics = Array.from({ length: 7 }, (_, i) => `${ay0 - 5 + i}-${ay0 - 4 + i}`);
  const setAdd = (u: AddUI) => setUi({ ...u, edit: ui.edit });
  return (
    <TermDrag update={update} label={(id) => { const m = S.mods.find((x) => x.id === id); return m ? `${m.code}${m.title ? ' · ' + m.title : ''}` : ''; }}>
      <section className="board">
        <div className="hero">
          <div>
            <div className="lbl">{S.preSU ? 'cGPA before S/U' : 'cGPA'} · {termLabel(T.ay, T.sem)}</div>
            <div className="big" id="cg"><CgText v={c.v} /></div>
          </div>
          <div className="side">
            <div className="t" id="cgu">{A.au ? `${A.au} Academic Units` : ''}</div>
            <div style={{ marginTop: 12 }}><Toggle checked={S.preSU} onChange={(on) => update((S2) => { S2.preSU = on; })}>pre-S/U</Toggle></div>
          </div>
        </div>
        <SvgBox id="homesvg" draw={ruler} onOpen={go} />
      </section>
      <div className="card tab">
        <Pencil />
        <div className="row" style={{ justifyContent: 'space-between' }}>
          {hp && hp.matric ? <span />
            : <label className="row" style={{ gap: 8 }}><h2 style={{ margin: 0 }}>Matriculated</h2>
              <select className="ui-field" style={{ width: 'auto' }} value={S.matric} onChange={(e) => update((S2) => { S2.matric = e.target.value; if (!ayList(S2).includes(S2.term.ay)) S2.term.ay = e.target.value; })}>
                {matrics.map((a) => <option key={a} value={a}>{ayShort(a)}</option>)}</select></label>}
          <span className="semgpa">{sg.v != null && <>sem GPA <b>{sg.v.toFixed(2)}</b></>}</span>
        </div>
        <div className="termbar">
          <div className="aytabs">{ayList(S).map((a) => (
            <DropButton key={a} kind="ay" v={a} className={`${a === T.ay ? 'on' : ''} ${S.mods.some((m) => m.ay === a) ? 'has' : ''}`}
              onClick={() => { update((S2) => { S2.term.ay = a; }); setUi({ ...ui, edit: null }); if (ui.add) void loadModList(a); }}>
              <small>Y{yearOf(a, S.matric)}</small> {ayShort(a)}</DropButton>))}</div>
          <div className={segClass()}>{SEMS.map(([s, l]) => (
            <DropButton key={s} kind="sem" v={s} className={`${s === T.sem ? 'on' : ''} ${termMods(S.mods, T.ay, s).length ? 'has' : ''}`}
              onClick={() => { update((S2) => { S2.term.sem = s; }); setUi({ ...ui, edit: null }); }}>{l}</DropButton>))}</div>
        </div>
        <div id="addbox"><AddPanel S={S} ui={ui} setUi={setAdd} update={update} /></div>
        <ModList>{mods.length ? mods.map((m) => ui.edit === m.id
          ? <EditRow key={m.id} m={m} g={g} err={ui.err} setErr={(err) => setUi({ ...ui, err })} done={() => setUi({ ...ui, edit: null, err: '' })} />
          : <ModRow key={m.id} m={m} g={g} go={go} onEdit={() => setUi({ ...ui, edit: m.id, err: '' })} />)
          : <EmptyState>No modules in {termLabel(T.ay, T.sem)}</EmptyState>}</ModList>
      </div>
      <SuCard g={g} />
    </TermDrag>
  );
};
