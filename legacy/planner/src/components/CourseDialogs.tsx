/**
 * The two course forms, used by every place a course can be added or edited (a semester, the
 * Waived column): one way to search, one set of fields, one validation.
 */
import { useEffect, useRef, useState } from 'react';
import type { Major, PlacedModule } from '@shared/types';
import { fetchNusModsModuleDetail, searchNusModsModules, type NusModsModuleSummary } from '@shared/nusmods';
import { autoCategoryId } from '../lib/studyPlan';
import { Dialog } from './Dialog';
import { Dropdown } from './Dropdown';

export type EditResult = { ok: true } | { ok: false; error: string };
/** The plan's own edit and add actions (useStudyPlan), as the components receive them. */
export type UpdateModule = (oldCode: string, updates: PlacedModule, destination?: { year: number; sem: number }) => EditResult;
export type AddOrMoveModule = (year: number, sem: number, module: PlacedModule, insertBeforeCode?: string) => void;
/** Where a course can go: "Y1:S2" style "year:sem", or "waived". */
interface Destination { value: string; label: string }
export const WAIVED = 'waived';

const AUTO = '__auto__';
const field = 'w-full rounded-xl border border-ink/10 bg-paper px-3 py-2.5 text-base text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-ink/20';
const label = 'text-xs text-muted';
/** whole units only; 0 is a real value (STR1000, STR2000) */
const parseUnits = (raw: string): number | null => (/^\d{1,2}$/.test(raw.trim()) ? Number(raw.trim()) : null);
const UnitsInput = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <input type="number" min="0" max="40" step="1" inputMode="numeric" value={value} aria-label="Units (AU)" className={field}
    onKeyDown={(e) => { if (['-', '+', '.', 'e', 'E', ','].includes(e.key)) e.preventDefault(); }}
    onChange={(e) => onChange(e.target.value)} />
);
const Buttons = ({ save, onCancel, disabled }: { save: string; onCancel: () => void; disabled?: boolean }) => (
  <div className="mt-1 flex gap-1">
    <button type="submit" disabled={disabled} className="flex-1 rounded-lg bg-ink py-2.5 text-sm font-medium text-canvas disabled:opacity-40">{save}</button>
    <button type="button" onClick={onCancel} className="flex-1 rounded-lg bg-ink/10 py-2.5 text-sm font-medium text-ink/70">Cancel</button>
  </div>
);

/** Search NUSMods (or type a custom course), then units and the card it counts toward. */
export const AddCourseDialog = ({ title, major, onAdd, onClose }: {
  title: string;
  major: Major;
  /** returns an error to show, or null when added */
  onAdd: (module: PlacedModule) => string | null;
  onClose: () => void;
}) => {
  const [query, setQuery] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [units, setUnits] = useState('4');
  const [categoryId, setCategoryId] = useState(AUTO);
  const [custom, setCustom] = useState(false);
  const [suggestions, setSuggestions] = useState<NusModsModuleSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (formRef.current && !formRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => { document.removeEventListener('mousedown', close); if (debounce.current) clearTimeout(debounce.current); };
  }, []);

  const search = (value: string) => {
    setQuery(value); setCode(value.toUpperCase()); setName(''); setUnits(String(major.moduleCatalog[value.toUpperCase()]?.mcs ?? 4)); setError(null);
    if (debounce.current) clearTimeout(debounce.current);
    if (value.trim().length < 2) { setSuggestions([]); setOpen(false); return; }
    debounce.current = setTimeout(async () => {
      setLoading(true);
      try { const { items } = await searchNusModsModules(value, 8); setSuggestions(items); setOpen(items.length > 0); }
      catch { setSuggestions([]); }
      finally { setLoading(false); }
    }, 300);
  };
  const pick = async (item: NusModsModuleSummary) => {
    setOpen(false); setQuery(item.moduleCode); setCode(item.moduleCode); setName(item.title); setLoading(true);
    try { const { detail } = await fetchNusModsModuleDetail(item.moduleCode, item.acadYear); setUnits(detail.moduleCredit ?? units); }
    catch { /* keep the units shown */ }
    finally { setLoading(false); }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (!c) return;
    const mcs = units.trim() === '' ? major.moduleCatalog[c]?.mcs ?? 4 : parseUnits(units);
    if (mcs === null) { setError('Units must be a whole number, 0 or more.'); return; }
    const err = onAdd({ code: c, name: name.trim() || major.moduleCatalog[c]?.name || c, mcs, categoryId: categoryId === AUTO ? autoCategoryId(major, c) : categoryId });
    if (err) setError(err);
  };
  const autoLabel = major.categories.find((cat) => cat.id === autoCategoryId(major, code))?.label ?? '—';

  return (
    <Dialog title={title} onClose={onClose}>
      <form ref={formRef} onSubmit={submit} className="relative flex flex-col gap-3">
        {custom ? (
          <>
            <input type="text" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="Course code" placeholder="Course code" className={field} autoComplete="off" autoFocus />
            <label className={label}>Course name</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Special Topics in…" className={field} autoComplete="off" />
          </>
        ) : (
          <div className="relative">
            <input type="text" value={query} onChange={(e) => search(e.target.value)} onFocus={() => suggestions.length > 0 && setOpen(true)}
              aria-label="Course code" placeholder="Course code or title" className={field} autoComplete="off" autoFocus />
            {loading && <span className="absolute right-4 top-3 text-xs text-muted">…</span>}
            {open && (
              <ul className="absolute left-0 right-0 top-full z-40 mt-1 max-h-60 overflow-hidden overflow-y-auto rounded-2xl bg-ink shadow-soft">
                {suggestions.map((item) => (
                  <li key={item.moduleCode}>
                    <button type="button" className="w-full px-3 py-2 text-left transition-colors hover:bg-canvas/10" onClick={() => pick(item)}>
                      <span className="block font-mono text-xs font-bold text-canvas">{item.moduleCode}</span>
                      <span className="block truncate text-xs text-canvas/60">{item.title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {name && <p className="mt-1.5 line-clamp-2 text-xs leading-snug text-muted">{name}</p>}
          </div>
        )}
        <button type="button" onClick={() => { setCustom(!custom); setSuggestions([]); setOpen(false); }}
          className="self-start text-xs font-medium text-muted underline-offset-2 hover:text-ink hover:underline">
          {custom ? '← Search instead' : '+ Add a course NUSMods doesn’t list'}
        </button>
        <label className={label}>Units (AU)</label>
        <UnitsInput value={units} onChange={(v) => { setError(null); setUnits(v); }} />
        <label className={label}>Counts toward</label>
        <Dropdown variant="field" ariaLabel="Counts toward" value={categoryId} onChange={setCategoryId} className={field}
          options={[{ value: AUTO, label: `Auto → ${autoLabel}` }, ...major.categories.map((cat) => ({ value: cat.id, label: cat.label }))]} />
        {error && <p className="text-xs font-medium leading-snug text-red-700">{error}</p>}
        <Buttons save="Add" onCancel={onClose} disabled={!code.trim()} />
      </form>
    </Dialog>
  );
};

/** Code, name, units, the card it counts toward, and where it sits (a semester or Waived). */
export const EditCourseDialog = ({ module, major, destinations, current, onSave, onClose }: {
  module: PlacedModule;
  major: Major;
  destinations: Destination[];
  current: string;
  onSave: (next: PlacedModule, destination: string) => EditResult;
  onClose: () => void;
}) => {
  const [code, setCode] = useState(module.code);
  const [name, setName] = useState(module.name);
  const [units, setUnits] = useState(String(module.mcs));
  const [categoryId, setCategoryId] = useState(module.categoryId);
  const [destination, setDestination] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    const result = onSave({ ...module, code: c, name: name.trim() || c, mcs: parseUnits(units) ?? NaN, categoryId }, destination);
    if (!result.ok) setError(result.error);
    else onClose();
  };
  return (
    <Dialog title={`Edit ${module.code}`} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className={label}>Course code</label>
        <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} className={field} aria-label={`Course code for ${module.code}`} />
        <label className={label}>Course name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} className={field} aria-label={`Course name for ${module.code}`} />
        <label className={label}>Units (AU)</label>
        <UnitsInput value={units} onChange={setUnits} />
        <label className={label}>Counts toward</label>
        <Dropdown variant="field" ariaLabel={`Requirement bucket for ${module.code}`} value={categoryId} onChange={setCategoryId} className={field}
          options={major.categories.map((cat) => ({ value: cat.id, label: cat.label }))} />
        {destinations.length > 1 && <>
          <label className={label}>Semester</label>
          <Dropdown variant="field" ariaLabel="Semester" value={destination} onChange={setDestination} className={field} options={destinations} />
        </>}
        {error && <p className="text-xs font-medium leading-snug text-red-700">{error}</p>}
        <Buttons save="Save" onCancel={onClose} />
      </form>
    </Dialog>
  );
};
