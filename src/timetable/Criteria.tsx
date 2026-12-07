/** Generate Timetable's criteria, in a dialog: each saved as soon as it changes. No clashes always
 * comes first; these are met as far as they can be without one. */
import type { ReactNode } from 'react';
import type { FreeTime } from '../lib/timetable';
import { DAYS } from '../lib/timetable';
import { Button, Dialog, fieldClass, IconButton, PickChip, Toggle } from '../ui';
import type { ArrangePrefs } from './state';

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toMin = (v: string) => { const [h, m] = v.split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null; };
const WEEKDAYS = DAYS.slice(0, 5);

const Time = ({ label, value, onChange, disabled }: { label: string; value: number; onChange: (m: number) => void; disabled?: boolean }) => (
  <input type="time" step={900} className={fieldClass()} aria-label={label} value={hhmm(value)} disabled={disabled}
    onChange={(e) => { const m = toMin(e.target.value); if (m !== null) onChange(m); }} />
);
const Row = ({ children }: { children: ReactNode }) => <div className="ui-crit-row">{children}</div>;

/** `types`: the term's lesson types that can be watched recorded (`CS2040S|Lecture`). */
export const Criteria = ({ prefs, onChange, onClose, types }: { prefs: ArrangePrefs; onChange: (p: ArrangePrefs) => void; onClose: () => void; types: string[] }) => {
  // a criterion set to undefined is left out
  const set = (patch: Partial<ArrangePrefs>) => onChange(Object.fromEntries(Object.entries({ ...prefs, ...patch }).filter(([, v]) => v !== undefined)) as ArrangePrefs);
  const free = prefs.keepFree ?? [];
  const setFree = (i: number, f: Partial<FreeTime>) => set({ keepFree: free.map((x, j) => (j === i ? { ...x, ...f } : x)) });
  const days = prefs.daysOff ?? [];
  const ft = prefs.freeTime ?? { start: 12 * 60, end: 14 * 60, minutes: 60 };
  const rec = prefs.recorded ?? [];
  return (
    <Dialog title="Criteria" onClose={onClose} actions={[{ label: 'Done', onClick: onClose, variant: 'primary' }]}>
      <div className="ui-crit">
        <Row>
          <Toggle tone="dark" checked={prefs.earliest !== undefined} onChange={(on) => set({ earliest: on ? 9 * 60 : undefined })}>No lessons before</Toggle>
          <Time label="Earliest time" value={prefs.earliest ?? 9 * 60} disabled={prefs.earliest === undefined} onChange={(m) => set({ earliest: m })} />
        </Row>
        <Row>
          <Toggle tone="dark" checked={prefs.latest !== undefined} onChange={(on) => set({ latest: on ? 18 * 60 : undefined })}>No lessons after</Toggle>
          <Time label="Latest time" value={prefs.latest ?? 18 * 60} disabled={prefs.latest === undefined} onChange={(m) => set({ latest: m })} />
        </Row>
        <Row>
          <span className="ui-label">Days off</span>
          <div className="ui-crit-days" role="group" aria-label="Days off">
            {WEEKDAYS.map((d, i) => (
              <PickChip key={d} on={days.includes(i)} onClick={() => { const next = days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort(); set({ daysOff: next.length ? next : undefined }); }}>{d.slice(0, 3)}</PickChip>
            ))}
          </div>
        </Row>
        <Row>
          <Toggle tone="dark" checked={!!prefs.freeDay} onChange={(on) => set({ freeDay: on || undefined })}>Any one weekday free</Toggle>
        </Row>
        <fieldset className="ui-crit-free">
          <legend className="ui-label">Keep free</legend>
          {free.map((f, i) => (
            <div key={i} className="ui-crit-row" role="group" aria-label={`Kept free ${i + 1}`}>
              <select className={fieldClass()} aria-label="Day" value={f.day} onChange={(e) => setFree(i, { day: +e.target.value })}>
                <option value={-1}>Every day</option>
                {DAYS.slice(0, 6).map((d, n) => <option key={d} value={n}>{d}</option>)}
              </select>
              <Time label="From" value={f.start} onChange={(m) => setFree(i, { start: m })} />
              <Time label="To" value={f.end} onChange={(m) => setFree(i, { end: m })} />
              <IconButton kind="remove" label={`Remove kept free ${i + 1}`} onClick={() => { const next = free.filter((_, j) => j !== i); set({ keepFree: next.length ? next : undefined }); }} />
            </div>
          ))}
          <Button look="line" icon="plus" onClick={() => set({ keepFree: [...free, { day: -1, start: 12 * 60, end: 13 * 60 }] })}>Add time</Button>
        </fieldset>
        <Row>
          <Toggle tone="dark" checked={prefs.maxPerDay !== undefined} onChange={(on) => set({ maxPerDay: on ? 6 : undefined })}>At most</Toggle>
          <input type="number" min={1} max={14} step={1} className={fieldClass('num')} aria-label="Hours of class a day" value={prefs.maxPerDay ?? 6}
            disabled={prefs.maxPerDay === undefined} onChange={(e) => { const v = +e.target.value; if (v >= 1 && v <= 14) set({ maxPerDay: v }); }} />
          <span>hours of class a day</span>
        </Row>
        <Row>
          <Toggle tone="dark" checked={prefs.maxRun !== undefined} onChange={(on) => set({ maxRun: on ? 3 : undefined })}>At most</Toggle>
          <input type="number" min={1} max={14} step={1} className={fieldClass('num')} aria-label="Hours of class in a row" value={prefs.maxRun ?? 3}
            disabled={prefs.maxRun === undefined} onChange={(e) => { const v = +e.target.value; if (v >= 1 && v <= 14) set({ maxRun: v }); }} />
          <span>hours of class in a row</span>
        </Row>
        <Row>
          <Toggle tone="dark" checked={!!prefs.freeTime} onChange={(on) => set({ freeTime: on ? ft : undefined })}>Free time</Toggle>
          <input type="number" min={0.5} max={12} step={0.5} className={fieldClass('num')} aria-label="Hours of free time" value={ft.minutes / 60}
            disabled={!prefs.freeTime} onChange={(e) => { const v = +e.target.value; if (v >= 0.5 && v <= 12) set({ freeTime: { ...ft, minutes: Math.round(v * 60) } }); }} />
          <span>hours between</span>
          <Time label="Free time from" value={ft.start} disabled={!prefs.freeTime} onChange={(m) => set({ freeTime: { ...ft, start: m } })} />
          <span>and</span>
          <Time label="Free time to" value={ft.end} disabled={!prefs.freeTime} onChange={(m) => set({ freeTime: { ...ft, end: m } })} />
        </Row>
        <Row>
          <Toggle tone="dark" checked={!!prefs.fewerDays} onChange={(on) => set({ fewerDays: on || undefined })}>Fewer days on campus</Toggle>
        </Row>
        <Row>
          <Toggle tone="dark" checked={!!prefs.compact} onChange={(on) => set({ compact: on || undefined })}>Keep lessons close together</Toggle>
        </Row>
        {types.length > 0 && (
          <Row>
            <span className="ui-label">Watch recorded</span>
            <div className="ui-crit-days" role="group" aria-label="Watch recorded">
              {types.map((t) => (
                <PickChip key={t} on={rec.includes(t)} onClick={() => { const next = rec.includes(t) ? rec.filter((x) => x !== t) : [...rec, t]; set({ recorded: next.length ? next : undefined }); }}>{t.replace('|', ' ')}</PickChip>
              ))}
            </div>
          </Row>
        )}
      </div>
    </Dialog>
  );
};
