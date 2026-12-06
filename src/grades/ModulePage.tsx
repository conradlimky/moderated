import { useEffect, useRef, useState } from 'react';
import { Found } from '../lib/found';
import { GRADES, LAST, PASS, S_OK } from '../lib/grades/curve';
import { curveSvg } from '../lib/grades/draw';
import { fetchModule } from '../lib/grades/nusmods';
import { cohortOf, guessScheme, mkAssess, semInfo } from '../lib/grades/scheme';
import { maxOf, meanOf, stats, type Stats } from '../lib/grades/stats';
import { isSU } from '../lib/grades/su';
import { termLabel } from '../lib/grades/terms';
import type { Assessment, GradeMod, GradesState } from '../lib/grades/types';
import { fmt, isNum, r1, r2, uid } from '../lib/grades/util';
import { Field } from './Field';
import { SuWarnings, TermOptions } from './TermBoard';
import { SvgBox } from './SvgBox';
import type { Grades } from './useGrades';
import { Button, DateInput, IconButton, Toggle, segClass } from '../ui';
import { bothForms } from '../lib/calendar';

type Up = (fn: (S: GradesState, m: GradeMod) => void) => void;

/** An assessment's due date (optional), as a date or a week and day of the module's term. */
const DueDate = ({ m, a, onDue }: { m: GradeMod; a: Assessment; onDue: (d: string | null) => void }) => {
  const [open, setOpen] = useState(false);
  const sem = m.sem <= 2 ? m.sem : 3;
  if (!open) return (
    <div className="duec">
      {a.due ? <><span className="due-set">Due {bothForms(a.due)}</span>
        <Button look="ghost" onClick={() => setOpen(true)} aria-label={`Change when ${a.name || 'this assessment'} is due`}>Change</Button>
        <Button look="ghost" onClick={() => onDue(null)} aria-label={`Clear when ${a.name || 'this assessment'} is due`}>Clear</Button></>
        : <Button look="ghost" onClick={() => setOpen(true)} aria-label={`Add when ${a.name || 'this assessment'} is due`}>+ Due date</Button>}
    </div>
  );
  return (
    <div className="duec duec--open">
      <DateInput label={`${a.name || 'Assessment'} due`} value={a.due ?? ''} term={{ ay: m.ay, sem }} onChange={(d) => onDue(d)} />
      <Button look="ghost" onClick={() => setOpen(false)}>Done</Button>
    </div>
  );
};

const ARow = ({ m, a, i, wt, upm }: { m: GradeMod; a: Assessment; i: number; wt: boolean; upm: Up }) => {
  const mx = maxOf(a), w = +a.w! || 0;
  const show = (v: Assessment['s']) => (isNum(v) ? (wt ? r2(w * (+v!) / mx) : v) : '');
  const ph = wt ? r2(w * meanOf(a) / mx) : meanOf(a);
  // a score or mean typed as % of the weight is stored as a raw score
  const set = (f: keyof Assessment) => (raw: string) => upm((_, m2) => {
    const t = m2.assess[i], v = raw.trim();
    if (f === 'name') t.name = raw;
    else if ((f === 's' || f === 'mean') && wt) {
      const mx2 = maxOf(t), w2 = +t.w! || 0;
      t[f] = v === '' ? '' : (!isNum(v) || w2 <= 0 ? t[f] : Math.round(+v * mx2 / w2 * 10000) / 10000);
    } else (t as unknown as Record<string, unknown>)[f] = v;
  });
  return (
    <div className="arow" data-i={i}>
      <div className="namec"><span className="mlabel">Name</span><Field className="ui-field" value={a.name} onValue={set('name')} /></div>
      <div className="wc"><span className="mlabel">Weight %</span><Field className="ui-field ui-field--num" inputMode="decimal" value={a.w} onValue={set('w')} /></div>
      <div className="sc"><span className="mlabel">Score</span>{wt
        ? <div className="pair" style={{ gridTemplateColumns: '1fr auto' }}><Field className="ui-field ui-field--num" inputMode="decimal" placeholder="—" value={show(a.s)} onValue={set('s')} /><span className="of">&nbsp;/ {w}</span></div>
        : <div className="pair"><Field className="ui-field ui-field--num" inputMode="decimal" placeholder="—" value={show(a.s)} onValue={set('s')} /><span className="sl">/</span><Field className="ui-field ui-field--num" inputMode="decimal" value={a.max} onValue={set('max')} /></div>}</div>
      <div className="mc"><span className="mlabel">Mean</span><div className="pair" style={{ gridTemplateColumns: '1fr auto' }}><Field className="ui-field ui-field--num" inputMode="decimal" placeholder={String(ph)} value={show(a.mean)} onValue={set('mean')} /><span className="of">&nbsp;/ {wt ? w : mx}</span></div></div>
      <div className="sdc"><span className="mlabel">SD</span><Field className="ui-field ui-field--num" inputMode="decimal" placeholder={String(r1(m.sd * mx / 100))} value={a.sd} onValue={set('sd')} /></div>
      <div className="xc"><IconButton kind="remove" label="Remove" onClick={() => upm((_, m2) => { m2.assess.splice(i, 1); })} /></div>
      <DueDate m={m} a={a} onDue={(d) => upm((_, m2) => { if (d) m2.assess[i].due = d; else delete m2.assess[i].due; })} />
    </div>
  );
};

const Overall = ({ m, st, wt }: { m: GradeMod; st: Stats | null; wt: boolean }) => {
  const W = m.assess.reduce((a, b) => a + (isNum(b.w) ? +b.w! : 0), 0);
  const n2 = (x: number) => (isFinite(x) ? String(+(+x).toFixed(2)) : '—'); // same 2-decimal, no-trailing-zero style as the rows
  const sc = st && st.anyDone ? (wt ? `${n2(st.E / st.k)} / ${n2(st.WC / st.k)}` : `${fmt(st.soFar)}%`) : '—';
  const mn = st ? (wt ? `${n2(st.M / st.k)} / ${n2(W)}` : `${fmt(st.M)}%`) : '—';
  return (
    <div className="afoot" id="overall"><span className="lbl">Overall</span><span style={{ textAlign: 'right' }} className={Math.abs(W - 100) > 0.01 ? 'warn' : ''}>{fmt(W, 0)}%</span>
      <span>{sc}</span><span>{mn}</span><span className="sdc e" /><span className="e" /></div>
  );
};

const Prediction = ({ m, st, g }: { m: GradeMod; st: Stats | null; g: Grades }) => {
  if (!st) return <div className="card" id="pred"><h2>Prediction</h2></div>;
  if (m.mode === 'cscu') {
    const pPass = 1 - st.probs[LAST];
    return (
      <div className="card" id="pred"><h2>Prediction</h2>
        <div className="bigg"><span className="g"><Found text={st.anyDone ? (st.gi <= PASS ? 'CS' : 'CU') : '?'} salt={'p' + m.code} /></span><span>{st.anyDone && <>P(pass) <b>{fmt(pPass * 100, 0)}%</b></>}</span></div>
        <div className="facts"><div><span className="k">Pass line</span><span>{fmt(st.cut[PASS])}%</span></div></div>
      </div>
    );
  }
  const mx = Math.max(...st.probs), best = st.anyDone ? st.probs.indexOf(mx) : st.gi;
  return (
    <div className="card" id="pred"><h2>Prediction</h2>
      <div className="bigg"><span className="g"><Found text={st.g} salt={'p' + m.code} /></span>
        <span>{st.anyDone && <>total <b>{fmt(st.mu)}%</b>{st.sd > 0.01 ? ` ± ${fmt(st.sd)}` : ''}<br /></>}<span className="note">class {fmt(st.M)}%</span></span></div>
      <div className="probs">{st.probs.map((p, i) => <div key={i} className={`pb ${i === best ? 'top' : ''}`} style={{ height: `${Math.max(1.5, p / mx * 100)}%` }}>{p >= 0.005 && <span>{fmt(p * 100, 0)}%</span>}</div>)}</div>
      <div className="plab">{GRADES.map((x) => <span key={x.g}>{x.g}</span>)}</div>
      <div className="facts">
        {st.anyDone && <div><span className="k">So far</span><span>{fmt(st.soFar)}% vs {fmt(st.classSoFar)}% ({fmt(st.WC, 0)}% done){st.zSoFar != null ? `, z ${st.zSoFar >= 0 ? '+' : ''}${fmt(st.zSoFar, 2)}` : ''}</span></div>}
        <div><span className="k">Position</span><span>top {fmt(st.top * 100)}%{st.rank ? `, #${st.rank} of ${st.n}` : ''}</span></div>
        {!!st.n && <div><span className="k">Cohort error</span><span>rank ±{fmt(st.dkw! * 100)} pts (95%, n={st.n}); cut-offs ±{fmt(st.se[5], 1)}–{fmt(st.se[0], 1)} marks</span></div>}
        <div><span className="k">Grade point</span><span>{GRADES[st.gi].gp.toFixed(1)}{isSU(m, g.ctx) ? ` → ${S_OK.has(st.g) ? 'S' : 'U'}` : ''}</span></div>
      </div>
    </div>
  );
};

const Target = ({ m, st, upm }: { m: GradeMod; st: Stats | null; upm: Up }) => {
  if (!st) return <div className="card" id="target"><h2>Target</h2></div>;
  if (m.mode === 'cscu') return <div className="card" id="target"><h2>Target</h2><p className="need">Pass: total ≥ <b>{fmt(st.cut[PASS])}%</b></p></div>;
  const ti = Math.max(0, GRADES.findIndex((x) => x.g === m.target));
  const tIdx = Math.min(ti, PASS), cutv = st.cut[tIdx];
  let body;
  if (st.allDone) {
    body = <p className="need">{st.mu >= cutv ? <><span className="ok">Cleared</span> by {fmt(st.mu - cutv)} marks</> : <><span className="bad">Short</span> by {fmt(cutv - st.mu)} marks</>}</p>;
  } else {
    const need = st.need(tIdx)!;
    const remMean = st.rem.reduce((a, r) => a + r.w * r.mean, 0) / st.rem.reduce((a, r) => a + r.w, 0) * 100;
    const verdict = need <= 0 ? <span className="ok">Secured</span>
      : need > 100 ? <><span className="bad">Out of reach</span> ({fmt(need, 0)}% needed)</>
        : <><span className="v">{fmt(need, 0)}%</span> on what’s left <span className="note">(class ~{fmt(remMean, 0)}%)</span></>;
    body = <><p className="need">{verdict}</p>
      {need > 0 && need <= 100 && <ul className="needlist">{st.rem.map((r) => <li key={r.a.id}><span>{r.a.name || '—'}</span><b>{fmt(need / 100 * r.mx, 1)} / {r.mx}</b></li>)}</ul>}</>;
  }
  return (
    <div className="card" id="target"><h2>Target</h2>
      <div className="row" style={{ margin: '8px 0 4px' }}>
        <select className="ui-field" style={{ width: 'auto' }} value={m.target} onChange={(e) => upm((_, m2) => { m2.target = e.target.value; })}>{GRADES.slice(0, LAST).map((x) => <option key={x.g}>{x.g}</option>)}</select>
        <span>total ≥ <b>{fmt(cutv)}%</b></span></div>
      {body}
      <div className="cuts">{GRADES.slice(0, LAST).map((x, i) => <div key={x.g} className={i === tIdx ? 'tg' : ''}><b>{x.g}</b>{fmt(st.cut[i])}</div>)}<div><b>F</b>&lt; {fmt(st.cut[PASS])}</div></div>
    </div>
  );
};

/** One mod: its class curve, assessments, prediction, target and the model's variables. */
export const ModulePage = ({ m, g, go }: { m: GradeMod; g: Grades; go: (v: string) => void }) => {
  const { S, update } = g, wt = S.disp === 'weighted', st = stats(m, S.rho), n = cohortOf(m);
  const upm: Up = (fn) => update((S2) => { const t = S2.mods.find((x) => x.id === m.id); if (t) fn(S2, t); });
  const table = useRef<HTMLDivElement>(null);
  const selectLast = useRef(false);
  useEffect(() => {
    if (!selectLast.current) return;
    selectLast.current = false;
    const rows = table.current?.querySelectorAll('.arow');
    rows?.[rows.length - 1]?.querySelector('input')?.select();
  });
  const reguess = async () => {
    const d = await fetchModule(m.code, m.ay), i = semInfo(d).find((x) => x.sem == m.sem) || { exam: true }; // eslint-disable-line eqeqeq
    upm((_, t) => { t.assess = mkAssess(guessScheme(d, t.code, i.exam)); if (d) t.semInfo = semInfo(d); });
  };
  return (
    <>
      <section className="board">
        <button className="back" onClick={() => go('home')}>← {termLabel(m.ay, m.sem)}</button>
        <div className="hero">
          <div className="big" style={{ fontSize: 'clamp(44px,8.5vw,104px)' }}><Found text={m.code} salt="m" /></div>
          <div className="side">
            <div className="t">{m.title || ''}</div>
            <div className="m">{m.units} units{m.faculty ? ' · ' + m.faculty : ''} · {termLabel(m.ay, m.sem)}</div>
          </div>
        </div>
        <SvgBox id="modsvg" draw={(W) => curveSvg(W, st, (st && st.n) || n || 200)} />
      </section>
      <div className="work">
        <div className="col">
          <div className="card">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <h2>Assessments</h2>
              <div className={segClass()}>
                <button className={S.disp === 'raw' ? 'on' : ''} onClick={() => update((S2) => { S2.disp = 'raw'; })}>Raw score</button>
                <button className={S.disp === 'weighted' ? 'on' : ''} onClick={() => update((S2) => { S2.disp = 'weighted'; })}>%</button>
              </div>
            </div>
            <div className="row" style={{ marginBottom: 14, gap: 14 }}>
              <div className={segClass()}>
                {(['letter', 'cscu'] as const).map((v) => <button key={v} className={m.mode === v ? 'on' : ''}
                  onClick={() => upm((_, t) => { if (t.mode !== v) t.actual = ''; t.mode = v; if (t.mode === 'cscu') t.su = false; })}>{v === 'letter' ? 'A-F' : 'CS/CU'}</button>)}
              </div>
              {m.mode === 'letter' && <><Toggle tone="dark" checked={m.su} onChange={(on) => upm((_, t) => { t.su = on; })}>S/U</Toggle><SuWarnings m={m} g={g} /></>}
            </div>
            <div id="atable" ref={table} className={m.showSD ? '' : 'hide-sd'} style={{ '--sdcol': m.showSD ? '78px' : '0px' } as React.CSSProperties}>
              <div className="ahead"><span>Name</span><span style={{ textAlign: 'right' }}>Weight</span><span>{wt ? 'Score, %' : 'Raw score'}</span><span>{wt ? 'Mean, %' : 'Mean score'}</span><span className="sdc">SD</span><span /></div>
              {m.assess.map((a, i) => <ARow key={a.id} m={m} a={a} i={i} wt={wt} upm={upm} />)}
              <Overall m={m} st={st} wt={wt} />
            </div>
            <div className="fgrade"><span className="lbl">Final grade</span>
              <select className="ui-field" value={m.actual} onChange={(e) => upm((_, t) => { t.actual = e.target.value; })}><option value="">Unreleased</option>
                {(m.mode === 'cscu' ? ['CS', 'CU'] : GRADES.map((x) => x.g)).map((x) => <option key={x}>{x}</option>)}</select></div>
            <div className="row" style={{ marginTop: 12, justifyContent: 'space-between' }}>
              <div className="row"><Button look="pin" onClick={() => { selectLast.current = true; upm((_, t) => { t.assess.push({ id: uid(), name: 'New assessment', w: 0, s: '', max: 100, mean: '', sd: '', _m: 74 }); }); }}>+ Add assessment</Button>
                <Button look="ghost" onClick={() => upm((_, t) => { t.showSD = !t.showSD; })}>{m.showSD ? 'Hide SD' : 'Add SD'}</Button></div>
              <Button look="ghost" onClick={() => void reguess()}>Reset scheme</Button>
            </div>
          </div>
        </div>
        <div className="col">
          <Prediction m={m} st={st} g={g} />
          <Target m={m} st={st} upm={upm} />
          <div className="card">
            <h2>Variables</h2>
            <div className="kv"><span>Semester</span><select className="ui-field" value={`${m.ay}|${m.sem}`} onChange={(e) => { const [ay, sem] = e.target.value.split('|'); update((S2) => { const t = S2.mods.find((x) => x.id === m.id); if (t) { t.ay = ay; t.sem = +sem; } S2.term = { ay, sem: +sem }; }); }}><TermOptions g={g} /></select></div>
            <div className="kv"><span>Cohort size</span><Field className="ui-field ui-field--num" inputMode="numeric" placeholder={String(n || '?')} value={m.cohort} onValue={(v) => upm((_, t) => { t.cohort = v.trim(); })} /></div>
            <div className="kv"><span>Default SD, % of max</span><Field className="ui-field ui-field--num" inputMode="decimal" value={m.sd} onValue={(v) => upm((_, t) => { if (isNum(v.trim()) && +v > 0) t.sd = +v; })} /></div>
            <div className="kv"><span>Correlation between assessments</span><Field className="ui-field ui-field--num" inputMode="decimal" value={S.rho} onValue={(v) => update((S2) => { if (isNum(v.trim())) S2.rho = Math.max(0, Math.min(0.95, +v)); })} /></div>
          </div>
        </div>
      </div>
    </>
  );
};
