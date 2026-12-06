import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { esc } from '@shared/common';
import { termMods } from '../lib/grades/gpa';
import { CODE_RE, cleanCode, fetchModule, loadList, search, type ListItem } from '../lib/grades/nusmods';
import { buildModule } from '../lib/grades/scheme';
import { termLabel } from '../lib/grades/terms';
import type { GradesState } from '../lib/grades/types';

/** The NUSMods list for the term on show, loaded once per year (as the legacy page kept it). */
type ListState = 'idle' | 'loading' | 'ok' | 'fail';
let LIST: ListItem[] = [], STATE: ListState = 'idle', LISTAY: string | null = null, LISTP: Promise<void> | null = null;
const subs = new Set<() => void>();
const changed = () => subs.forEach((f) => f());
export const loadModList = (ay: string) => {
  if (LISTAY === ay && (STATE === 'ok' || STATE === 'loading')) return LISTP;
  STATE = 'loading'; LISTAY = ay; changed();
  LISTP = loadList(ay).then((d) => { LIST = d || []; STATE = d ? 'ok' : 'fail'; changed(); });
  return LISTP;
};
const useList = () => {
  const state = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => STATE);
  return { state, list: LIST };
};

export interface AddUI { add: boolean; custom: boolean; err: string; pre: { code?: string; title?: string; units?: string | number } | null }
export const ADD_CLOSED: AddUI = { add: false, custom: false, err: '', pre: null };

/** "+ Add mod": NUSMods search with autocomplete, or a custom mod. */
export const AddPanel = ({ S, ui, setUi, update }: {
  S: GradesState; ui: AddUI; setUi: (u: AddUI) => void; update: (fn: (S: GradesState) => void) => void;
}) => {
  const { state, list } = useList();
  const custom = ui.custom || state === 'fail';
  const [q, setQ] = useState('');
  const [acOpen, setAcOpen] = useState(false);
  const [acI, setAcI] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const qRef = useRef<HTMLInputElement>(null);
  const acRef = useRef<HTMLUListElement>(null);
  const [form, setForm] = useState({ code: '', title: '', units: '4' });

  // opening the search puts the cursor in it; a custom form starts from what was typed
  useEffect(() => {
    if (ui.add && !custom) qRef.current?.focus();
  }, [ui.add, custom]);
  useEffect(() => {
    if (ui.add && custom) {
      const p = ui.pre || {};
      setForm({ code: p.code || '', title: p.title || '', units: String(p.units ?? 4) });
    }
  }, [ui.add, custom, ui.pre]);
  // a click anywhere outside the search box closes its list
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!(e.target as Element).closest?.('.search')) setAcOpen(false); };
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, []);

  if (!ui.add) return (
    <div style={{ marginBottom: 12 }}>
      <button className="btn pin" onClick={() => { setUi({ add: true, custom: false, err: '', pre: null }); setQ(''); void loadModList(S.term.ay); }}>+ Add module</button>
    </div>
  );
  const close = () => setUi(ADD_CLOSED);

  const items = q.trim() ? search(list, q) : [];
  const code = cleanCode(q);
  type Li = { c?: string; t?: string; custom?: string };
  const lis: Li[] = items.length ? items : state === 'loading' ? [] : [{ custom: code }];

  const addModule = async (c: string) => {
    const T = { ...S.term };
    if (termMods(S.mods, T.ay, T.sem).some((m) => m.code === c)) { close(); return; }
    setQ(''); setBusy(c); setAcOpen(false);
    const d = await fetchModule(c, T.ay);
    const fromList = LIST.find((m) => m.c === c);
    setBusy(null);
    update((S2) => { S2.mods.push(buildModule(c, d, T, fromList && !d ? { title: fromList.t } : null)); });
    close();
  };
  const pick = (li: Li) => {
    if (li.c) void addModule(li.c);
    else { setUi({ add: true, custom: true, err: '', pre: { code: li.custom } }); setTimeout(() => document.getElementById('c_title')?.focus()); }
  };
  const addCustom = () => {
    const c = cleanCode(form.code), title = form.title.trim(), units = String(form.units).trim();
    const pre = { code: c, title, units };
    const err = (!CODE_RE.test(c) ? 'Enter a module code, e.g. CS1010.' : '')
      || (termMods(S.mods, S.term.ay, S.term.sem).some((x) => x.code === c) ? `${c} is already in ${termLabel(S.term.ay, S.term.sem)}.` : '')
      || (!/^\d{1,2}$/.test(units) ? 'Units must be a whole number, 0 or more.' : '');
    if (err) { setUi({ ...ui, err, pre }); return; }
    update((S2) => { S2.mods.push(buildModule(c, null, S2.term, { title, units })); });
    close();
  };
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } };

  if (!custom) return (
    <div className="addp">
      <div className="row" style={{ flexWrap: 'nowrap', alignItems: 'stretch', gap: 6 }}>
        <div className="search" style={{ flex: 1 }}>
          <svg className="glass" viewBox="0 0 16 16"><circle cx="6.5" cy="6.5" r="5" fill="none" stroke="rgb(var(--ink))" strokeWidth="2" /><path d="M10.4 10.4 15 15" stroke="rgb(var(--ink))" strokeWidth="2.2" strokeLinecap="round" /></svg>
          <input className="f" id="q" ref={qRef} type="text" autoComplete="off" spellCheck={false} value={q} disabled={!!busy}
            placeholder={busy ? `Fetching ${busy}…` : state === 'ok' ? 'Module code or title' : 'Loading NUSMods…'}
            onChange={(e) => { setQ(e.target.value); setAcI(0); setAcOpen(!!e.target.value.trim()); }}
            onFocus={() => { if (q) { setAcI(0); setAcOpen(true); } }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setAcI((i) => Math.min(lis.length - 1, i + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setAcI((i) => Math.max(0, i - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); if (q.trim() && lis[acI]) pick(lis[acI]); }
              else if (e.key === 'Escape') setAcOpen(false);
            }} />
          <ul className="ac" id="ac" ref={acRef} hidden={!acOpen || !q.trim()}>
            {items.length ? items.map((m, i) => (
              <li key={m.c} className={i === acI ? 'on' : ''} ref={i === acI ? (n) => n?.scrollIntoView({ block: 'nearest' }) : undefined}
                onMouseDown={(e) => { e.preventDefault(); pick(m); }}><b>{m.c}</b><span>{m.t}</span></li>
            )) : state === 'loading' ? <li className="add">Loading…</li>
              : <li className="add on" onMouseDown={(e) => { e.preventDefault(); pick({ custom: code }); }}
                dangerouslySetInnerHTML={{ __html: `Add <b>${esc(code)}</b> as a custom module` }} />}
          </ul>
        </div>
        <button className="btn" onClick={() => { setUi({ add: true, custom: true, err: '', pre: { code: q.trim().toUpperCase() } }); setTimeout(() => document.getElementById('c_code')?.focus()); }}>Custom</button>
        <button className="x" title="Close" onClick={close}>×</button>
      </div>
    </div>
  );
  return (
    <div className="addp">
      <div className="cform">
        <div><span className="lab">Code</span><input className="f" id="c_code" value={form.code} placeholder="CS1010" onKeyDown={enter} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
        <div className="nm"><span className="lab">Name</span><input className="f" id="c_title" value={form.title} placeholder="Programming Methodology" onKeyDown={enter} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
        <div><span className="lab">Units</span><input className="f num" id="c_units" inputMode="numeric" value={form.units} onKeyDown={enter} onChange={(e) => setForm({ ...form, units: e.target.value })} /></div>
      </div>
      {ui.err && <div className="err">{ui.err}</div>}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn pin" onClick={addCustom}>Add</button>
        {state === 'fail' ? <span className="note">NUSMods unreachable</span>
          : <button className="btn ghost" onClick={() => setUi({ ...ui, custom: false, err: '' })}>Search NUSMods</button>}
        <button className="btn ghost" onClick={close}>Cancel</button>
      </div>
    </div>
  );
};
