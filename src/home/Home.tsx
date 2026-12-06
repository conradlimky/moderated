import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { downloadFile, today } from '../lib/download';
import { ayShort, ayStart } from '@shared/common';
import { academicTerm, HOME_KEY } from '@shared/host';
import { missingCalendars } from '../lib/calendar';
import { DIRECTORY_REVIEWED, directoryAgeNote } from '../lib/ccas';
import * as storage from '@shared/storage';
import { Found } from '../lib/found';
import { HOME_DATA, type HomeDegree } from '../lib/home/data';
import {
  ADMISSION, PATHWAYS, barcodeBars, blocked, degreeDataNote, degreeMatches, degreeOf, initials, loadProfile, nameSize,
  saveProfile, secondMatches, secondSub, setDegree, setSecond, yearOf, type Profile,
} from '../lib/home/profile';
import { applyAcademic, applySnapshot, copyText, isSavedKey, isSnapshot, kindOf, linkFor, presetIn, replaced, snapshot, unpack, whoIn, type LinkKind, type Snapshot } from '../lib/saveLink';
import { addOverlay, changeOverlay, OVERLAYS_KEY, readOverlays, writeOverlays } from '../lib/overlays';
import { newId } from '../lib/commitments';
import { navigate } from '../shell/route';
import { Button, Chip, IconButton, PickChip, Toggle } from '../ui';
import { reloadApps } from '../shell/session';
import './home.css';

const DATA = HOME_DATA;

const Barcode = ({ text }: { text?: string }) => {
  const { bars, width } = barcodeBars(text);
  return (
    <svg width={Math.round(width * 1.9)} height="58" viewBox={`0 0 ${width} 34`} preserveAspectRatio="none" aria-hidden="true">
      {bars.map((b, i) => <rect key={i} x={b.x} y="0" width={b.w} height="34" fill="rgb(var(--ink))" />)}
    </svg>
  );
};

// a save link in the address is read once, even when Home is built twice (React's strict mode)
let handledPreset: string | null = null;

type AcField = 'deg' | 'deg2';

export const Home = () => {
  const [P, setP] = useState<Profile>(() => loadProfile());
  // the Module Planner writes its programme choices back to the profile: show them at once
  useEffect(() => storage.subscribe((key) => { if (key === HOME_KEY || key === null) setP(loadProfile()); }), []);
  const update = (next: Profile) => setP(saveProfile(next));

  const now = ayStart();
  const ays: string[] = [];
  for (let y = now - 6; y <= now + 1; y++) ays.push(`${y}-${y + 1}`);
  const deg = degreeOf(P);
  // degree requirements that may be out of date for this student, first degree and second
  const nowAy = academicTerm().year, currentAy = `${nowAy}-${nowAy + 1}`;
  const stale = [deg, DATA.degrees.find((d) => d.l === P.secondDegree)].map((d) => degreeDataNote(d, P.matric, currentAy));
  const sub2 = secondSub(P);
  // NUS calendars the app should have (this academic year and the next) but doesn't
  const noCalendar = missingCalendars([currentAy, `${nowAy + 1}-${nowAy + 2}`]);
  const ccaNote = directoryAgeNote(DIRECTORY_REVIEWED, new Date().toISOString().slice(0, 10));

  // ---- the name box grows with its text ----
  const nameRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const t = nameRef.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight}px`;
  }, [P.name]);

  // ---- degree autocomplete ----
  const [ac, setAc] = useState<{ field: AcField; items: HomeDegree[]; i: number } | null>(null);
  const draw = (field: AcField, profile: Profile, q: string) => {
    const items = field === 'deg' ? degreeMatches(q) : secondMatches(profile, q);
    setAc(items.length ? { field, items, i: 0 } : null);
  };
  const pick = (field: AcField, label: string) => {
    if (field === 'deg') update(setSecond(setDegree(P, label), P.secondDegree || ''));
    else update(setSecond(P, label));
    setAc(null);
  };
  const onAcKey = (field: AcField) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (!ac || ac.field !== field) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setAc({ ...ac, i: Math.min(ac.items.length - 1, ac.i + 1) }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAc({ ...ac, i: Math.max(0, ac.i - 1) }); }
    else if (e.key === 'Enter') { e.preventDefault(); const d = ac.items[ac.i]; if (d) pick(field, d.l); }
    else if (e.key === 'Escape') setAc(null);
  };
  const hideAc = (field: AcField) => setTimeout(() => setAc((a) => (a?.field === field ? null : a)), 120);
  const acList = (field: AcField) => ac?.field === field && (
    <ul className="ac">
      {ac.items.map((d, i) => (
        <li key={d.l} className={i === ac.i ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); pick(field, d.l); }}>
          <b>{d.l}</b><i>{`${d.d} · ${d.s}`}</i>
        </li>
      ))}
    </ul>
  );

  const progOption = (p: (typeof DATA.minors)[number], kind: 'minor' | 'second-major', selected: boolean) => {
    const why = blocked(P, p, kind);
    return <option key={p.id} value={p.id} disabled={!!why && !selected}>{p.label}{why && !selected ? ` (${why})` : ''}</option>;
  };


  // ---- save link ----
  // two links: a backup (everything) and a share link (name, degree, plan, timetable, commitments)
  const [copied, setCopied] = useState<LinkKind | null>(null);
  const [manualLink, setManualLink] = useState<{ kind: LinkKind; link: string } | null>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const saveLink = async (kind: LinkKind) => {
    const link = await linkFor(kind);
    const ok = await copyText(link);
    if (ok) { setCopied(kind); setManualLink(null); setTimeout(() => setCopied((c) => (c === kind ? null : c)), 2600); }
    else setManualLink({ kind, link });
  };
  useEffect(() => { if (manualLink !== null) { linkRef.current?.focus(); linkRef.current?.select(); } }, [manualLink]);

  // ---- opened from a save link or file: always ask what to do with it ----
  const [preset, setPreset] = useState<{ data: Snapshot; who: string; from: 'link' | 'file' } | null>(null);
  const [overlayNote, setOverlayNote] = useState('');
  const [overlays, setOverlays] = useState(readOverlays);
  useEffect(() => storage.subscribe((k) => { if (k === null || k === OVERLAYS_KEY) setOverlays(readOverlays()); }), []);
  const [fileError, setFileError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  /** Saved data from a link or a file: the student decides what to do with it. */
  const offer = (data: Snapshot, from: 'link' | 'file') => { setOverlayNote(''); setPreset({ data, who: whoIn(data), from }); };
  const overlay = (data: Snapshot) => {
    const r = addOverlay(readOverlays(), data, new Date().toISOString(), newId());
    writeOverlays(r.list);
    const name = whoIn(data) || 'This plan';
    setOverlayNote(`${r.refreshed ? `${name}'s overlay is updated` : `${name} is added as an overlay`}. It shows faintly in the Planner and the Timetable.`);
  };
  // ---- save file: every saved key in one JSON file ----
  const downloadSave = () => downloadFile(`moderated-save-${today()}.json`, JSON.stringify(snapshot(), null, 1), 'application/json');
  const loadSave = async (file: File | undefined) => {
    if (!file) return;
    setFileError('');
    let data: unknown = null;
    try { data = JSON.parse(await file.text()); } catch { /* not JSON */ }
    if (!isSnapshot(data) || !Object.keys(data).some(isSavedKey)) { setFileError(`${file.name} isn't a Moderated save file.`); return; }
    offer(data, 'file');
  };
  const load = (data: Snapshot) => { applySnapshot(data); reloadApps(); };
  const loadAcademic = (data: Snapshot) => { applyAcademic(data); reloadApps(); };
  useEffect(() => {
    const read = async () => {
      const m = presetIn(location.hash);
      if (!m || handledPreset === m) return;
      handledPreset = m;
      let data: unknown = null;
      try { data = await unpack(m); } catch { /* not a save link */ }
      try { history.replaceState(null, '', '#home'); } catch { /* blocked */ }
      handledPreset = null; // the address no longer holds it: the same link opened again is asked about again
      navigate('home');
      if (!isSnapshot(data)) return;
      offer(data, 'link');
    };
    void read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  return (
    <div className="home">
      {preset && <PresetPrompt preset={preset} onClose={() => setPreset(null)} onEntire={load} onAcademic={loadAcademic} onOverlay={overlay} />}
      {overlayNote && <div className="preset done" role="status">{overlayNote}</div>}
      <div className="strap" aria-hidden="true"><span><b>MODERATED · NUS · MODERATED · NUS · MODERATED</b></span></div>
      <div className="clip" aria-hidden="true" />
      <div className="sleeve"><div className="idcard">
        <div className="id-head"><span>Student</span><span className="yr">Year {Math.min(6, yearOf(P.matric))}</span></div>
        <div className="id-top">
          <div className="photo" id="photo"><Found text={initials(P.name)} salt="id" scr={['w', 'o', 'w']} /></div>
          <div className="id-who">
            <div className="id-ids">
              <textarea ref={nameRef} className={`id-name ${nameSize(P.name)}`} id="h-name" rows={1} placeholder="Your name" aria-label="Name"
                autoComplete="name" value={P.name || ''}
                onChange={(e) => update({ ...P, name: e.target.value.replace(/\s*\n\s*/g, ' ') })}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />
              <input className="id-matric" id="h-mno" value={P.matricNo || ''} placeholder="A0123456X" aria-label="Matric number" maxLength={12}
                onChange={(e) => update({ ...P, matricNo: e.target.value.toUpperCase() })} />
            </div>
            <label className="id-mat"><span>Matriculated</span>
              <select id="h-mat" aria-label="Matriculated" value={P.matric} onChange={(e) => update({ ...P, matric: e.target.value })}>
                {ays.map((a) => <option key={a} value={a}>{ayShort(a)}</option>)}
              </select>
            </label>
          </div>
        </div>
        <div className="idf-list">
          <label className="idf"><span>Degree</span><div>
            <input id="h-deg" value={P.degree || ''} placeholder="Start typing your degree" autoComplete="off" aria-label="Degree"
              onChange={(e) => { const next = setSecond(setDegree(P, e.target.value), P.secondDegree || ''); update(next); draw('deg', next, e.target.value); }}
              onKeyDown={onAcKey('deg')} onBlur={() => hideAc('deg')} />
            <small id="h-degsub">{deg ? `${deg.d} · ${deg.s}` : ''}</small>
            {stale[0] && <small className="stale" role="note">{stale[0]}</small>}</div>{acList('deg')}</label>
          <label className="idf"><span>Second degree</span><div>
            <input id="h-deg2" value={P.secondDegree || ''} placeholder={P.degree ? 'None, or start typing' : 'Enter your degree first'} autoComplete="off" aria-label="Second degree"
              onChange={(e) => { const next = setSecond(P, e.target.value); update(next); draw('deg2', next, e.target.value); }}
              onFocus={(e) => draw('deg2', P, e.target.value)}
              onKeyDown={onAcKey('deg2')} onBlur={() => hideAc('deg2')} />
            <small id="h-deg2sub">{sub2 && (sub2.bad ? <b className="bad">{sub2.text}</b> : sub2.text)}</small>
            {stale[1] && <small className="stale" role="note">{stale[1]}</small>}</div>{acList('deg2')}</label>
          <label className="idf"><span>Second major</span>
            <select id="h-sm" aria-label="Second major" value={P.secondMajorId ?? ''} onChange={(e) => update({ ...P, secondMajorId: e.target.value || null })}>
              <option value="">None</option>
              {DATA.secondMajors.map((m) => progOption(m, 'second-major', m.id === P.secondMajorId))}
            </select>
          </label>
          <div className="idf"><span>Minors</span><div>
            {P.minorIds.length > 0 && (
              <div className="chips">
                {P.minorIds.map((id) => (
                  <Chip key={id} onRemove={() => update({ ...P, minorIds: P.minorIds.filter((x) => x !== id) })}>{DATA.minors.find((x) => x.id === id)?.label ?? id}</Chip>
                ))}
              </div>
            )}
            {P.minorIds.length < DATA.maxMinors && (
              <select id="h-mi" aria-label="Add a minor" value=""
                onChange={(e) => { const v = e.target.value; if (v && !P.minorIds.includes(v) && P.minorIds.length < DATA.maxMinors) update({ ...P, minorIds: [...P.minorIds, v] }); }}>
                <option value="">{P.minorIds.length ? 'Add another' : 'None'}</option>
                {DATA.minors.filter((m) => !P.minorIds.includes(m.id)).map((m) => progOption(m, 'minor', false))}
              </select>
            )}
          </div></div>
          <label className="idf"><span>Residence</span>
            {/* a college is saved as `college` (it drives requirements, as before); a hall or house as `hall` */}
            <select id="h-col" aria-label="Residence" value={P.hall ? `hall:${P.hall}` : P.college ?? ''}
              onChange={(e) => {
                const v = e.target.value;
                update(v.startsWith('hall:') ? { ...P, college: null, hall: v.slice(5) } : { ...P, college: v || null, hall: null });
              }}>
              <option value="">None</option>
              <optgroup label="Residential Colleges">
                {DATA.colleges.map((c) => <option key={c} value={c}>{c}</option>)}
              </optgroup>
              <optgroup label="Halls">
                {DATA.halls.map((h) => <option key={h.id} value={`hall:${h.id}`}>{h.label}</option>)}
              </optgroup>
              <optgroup label="Houses">
                {DATA.houses.map((h) => <option key={h.id} value={`hall:${h.id}`}>{h.label}</option>)}
              </optgroup>
            </select>
          </label>
          <div className="idf"><span>Global pathway</span>
            <div className="chips" role="group" aria-label="Global pathways">
              {PATHWAYS.map(([id, l]) => {
                const on = P.pathways.includes(id);
                return (
                  <PickChip key={id} square on={on}
                    onClick={() => update({ ...P, pathways: on ? P.pathways.filter((x) => x !== id) : [...P.pathways, id] })}>{l}</PickChip>
                );
              })}
            </div>
          </div>
          <label className="idf"><span>Admission</span>
            <select id="h-adm" aria-label="Admission pathway" value={+(P.admission ?? 0) || 0} onChange={(e) => update({ ...P, admission: +e.target.value || 0 })}>
              {ADMISSION.map(([u, l]) => <option key={u} value={u}>{l}</option>)}
            </select>
          </label>
        </div>
        <div className="id-foot">
          <div className="bc-wrap">
            <button type="button" className="bc" title="Copy a backup link: everything you've entered" aria-label="Copy backup link" onClick={() => saveLink('backup')}>
              <span id="bc"><Barcode text={P.matricNo} /></span>
            </button>
            <div className="bc-links">
              <button type="button" className={`bc-cap${copied === 'backup' ? ' done' : ''}`} title="Copy a link that holds everything you've entered, to open on another device" onClick={() => saveLink('backup')}>
                {copied === 'backup' ? 'Link copied' : 'Backup'}</button>
              <button type="button" className={`bc-cap${copied === 'share' ? ' done' : ''}`} title="Copy a link for a friend: your name, degree, plan, timetable and commitments. No matric number, grades, journal or resume." onClick={() => saveLink('share')}>
                {copied === 'share' ? 'Link copied' : 'Share'}</button>
            </div>
          </div>
        </div>
      </div></div>
      <div className="linkbox" id="linkbox" hidden={manualLink === null}>
        <span>{manualLink?.kind === 'share'
          ? 'Copy this link for a friend. It holds your name, degree, plan, timetable and commitments.'
          : 'Copy this link. Opening it on another device offers to load everything you\'ve entered.'}</span>
        <input ref={linkRef} id="linkout" readOnly aria-label="Save link" value={manualLink?.link ?? ''} />
      </div>
      <div className="savefile">
        <Button look="tape" lift onClick={downloadSave} title="A file of everything saved on this device">Download save file</Button>
        <Button look="tape" lift onClick={() => fileRef.current?.click()} title="Load a save file downloaded from Moderated">Load save file</Button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden
          onChange={(e) => { void loadSave(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      {fileError && <div className="savefile-err" role="alert">{fileError}</div>}
      {overlays.length > 0 && (
        <section className="overlays" aria-label="Overlays">
          <h2>Overlays</h2>
          <p>Other people's plans, opened from their links. They show faintly in the Planner and the Timetable and never change your plan.</p>
          <ul>
            {overlays.map((o) => (
              <li key={o.id}>
                <input aria-label={`Name of overlay ${o.name}`} value={o.name} onChange={(e) => changeOverlay(o.id, (x) => ({ ...x, name: e.target.value }))} />
                <small>{o.savedAt ? `Updated ${o.savedAt.slice(8, 10)}/${o.savedAt.slice(5, 7)}/${o.savedAt.slice(2, 4)}` : ''}</small>
                <Toggle tone="dark" checked={o.on} onChange={(on) => changeOverlay(o.id, (x) => ({ ...x, on }))} inputProps={{ 'aria-label': `Show ${o.name}` }}>Show</Toggle>
                <IconButton kind="remove" label={`Delete overlay ${o.name}`} onClick={() => changeOverlay(o.id, () => null)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {noCalendar.length > 0 && (
        <p className="calnote" role="note">
          Moderated doesn't have NUS's academic calendar for {noCalendar.map((y) => `AY${y.slice(2, 4)}/${y.slice(7, 9)}`).join(' or ')} yet,
          so week numbers and dates for {noCalendar.length > 1 ? 'those years' : 'that year'} are estimates.
        </p>
      )}
      {ccaNote && <p className="calnote" role="note">{ccaNote}</p>}
    </div>
  );
};

/** What to do with a save link or file: load all of it (backups only), load only the academic plan,
 * keep it beside your own as an overlay, or keep yours. Each load says exactly what it replaces. */
const PresetPrompt = ({ preset, onClose, onEntire, onAcademic, onOverlay }: {
  preset: { data: Snapshot; who: string; from: 'link' | 'file' }; onClose: () => void;
  onEntire: (d: Snapshot) => void; onAcademic: (d: Snapshot) => void; onOverlay: (d: Snapshot) => void;
}) => {
  const mine = snapshot();
  const kind = kindOf(preset.data);
  const what = (how: 'entire' | 'academic') => {
    const list = replaced(mine, how);
    return list.length ? `Replaces ${list.join(', ')}.` : 'Nothing saved here is replaced.';
  };
  const go = (fn: (d: Snapshot) => void) => () => { const d = preset.data; onClose(); fn(d); };
  return (
    <div className="preset" role="alert">
      <b>This {kind === 'share' ? 'share ' : ''}{preset.from} holds {preset.who ? `${preset.who}'s` : 'a'} {kind === 'share' ? 'plan' : 'saved setup'}.</b>
      <ul className="preset-opts">
        {kind === 'backup' && <li><Button look="tape-pin" onClick={go(onEntire)}>Load entire plan</Button><span>Everything in it. {what('entire')}</span></li>}
        <li><Button look={kind === 'share' ? 'tape-pin' : 'tape'} onClick={go(onAcademic)}>Load academic plan</Button>
          <span>Its modules, waivers, degree, majors and minors. {what('academic')} Your name, commitments, timetable, grades and journal stay.</span></li>
        <li><Button look="tape" onClick={go(onOverlay)}>Overlay plan</Button><span>Show it faintly beside yours in the Planner and the Timetable. Nothing of yours is replaced.</span></li>
        <li><Button look="tape" onClick={onClose}>Keep mine</Button><span>Close this and change nothing.</span></li>
      </ul>
    </div>
  );
};
