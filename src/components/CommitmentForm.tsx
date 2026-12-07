/** The commitment form, the same from the Timetable's button, its grid, and the Planner: name, type,
 * organisation (a CCA's from the directory as you type) and role, hours, and its times. A time's
 * Weeks list says when it meets: every teaching week, odd or even ones, picked weeks, between two
 * dates, or one date. It runs in the term it was added to.
 * A new commitment is saved by "Add commitment"; one already saved is saved after every change. */
import { useState } from 'react';
import { DAY_NAMES, weekday, type Week } from '../lib/calendar';
import {
  COMMITMENT_TYPES, entryDates, named, newId, REPEAT_LABELS, type Commitment, type CommitmentType, type Repeat, type ScheduleEntry,
} from '../lib/commitments';
import { DAYS } from '../lib/timetable';
import { readHomeProfile } from '@shared/host';
import { DIRECTORY, pickList, residenceOf } from '../lib/ccas';
import { Button, DateInput, Dialog, fieldClass, IconButton, PickChip } from '../ui';

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toMin = (v: string) => { const [h, m] = v.split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null; };

/** What stops a commitment from being saved, if anything. */
export const commitmentProblem = (c: Commitment): string | null => {
  for (const [i, e] of c.entries.entries()) {
    const n = c.entries.length > 1 ? ` (time ${i + 1})` : '';
    if (e.end <= e.start) return `The end time must be after the start time${n}.`;
    if (e.kind === 'once' && !e.date) return `Choose a date${n}.`;
    if (e.kind === 'weekly' && e.repeat.mode === 'range' && (!e.repeat.from || !e.repeat.to || e.repeat.to < e.repeat.from)) return `Choose the first and last dates, in order${n}.`;
    if (e.kind === 'weekly' && e.repeat.mode !== 'range' && !c.terms.length) return `Choose the terms it runs in${n}.`;
  }
  return null;
};

export const CommitmentForm = ({ initial, isNew, here, weeksOf, onSave, onDelete, onClose }: {
  initial: Commitment;
  isNew: boolean;
  /** the term the form was opened from: dates and weeks are read in it */
  here: { ay: string; sem: number };
  weeksOf: (term: string) => Week[];
  onSave: (c: Commitment) => void;
  onDelete?: () => void;
  onClose: () => void;
}) => {
  const [c, setC] = useState(initial);
  const problem = commitmentProblem(c);
  const change = (next: Commitment) => {
    setC(next);
    if (!isNew && !commitmentProblem(next)) onSave(named(next));
  };
  const set = <K extends keyof Commitment>(k: K, v: Commitment[K]) => change({ ...c, [k]: v });
  const setEntry = (id: string, fn: (e: ScheduleEntry) => ScheduleEntry) => set('entries', c.entries.map((e) => (e.id === id ? fn(e) : e)));
  const labels = [...new Set(c.terms.flatMap((t) => weeksOf(t).map((w) => w.label)))];
  const addEntry = () => set('entries', [...c.entries, { id: newId(), kind: 'weekly', day: 0, start: 18 * 60, end: 20 * 60, repeat: { mode: 'teaching' } }]);

  return (
    <Dialog title={isNew ? 'Add commitment' : `Edit ${initial.name || 'commitment'}`} onClose={onClose}
      actions={isNew
        ? [{ label: 'Cancel', onClick: onClose, variant: 'secondary' }, { label: 'Add commitment', onClick: () => { if (!problem) { onSave(named(c)); onClose(); } }, variant: 'primary' }]
        : [...(onDelete ? [{ label: 'Remove', onClick: onDelete, variant: 'danger' as const }] : []), { label: 'Done', onClick: onClose, variant: 'primary' }]}>
      <div className="cm-form">
        <div className="cm-row">
          <label className="cm-f cm-wide"><span className="ui-label">Name</span>
            <input aria-label="Name" className={fieldClass()} value={c.name} onChange={(e) => set('name', e.target.value)} placeholder="Hall band practice" autoFocus /></label>
          <label className="cm-f"><span className="ui-label">Type</span>
            <select aria-label="Type" className={fieldClass()} value={c.type} onChange={(e) => set('type', e.target.value as CommitmentType)}>
              {COMMITMENT_TYPES.filter(([t]) => t !== 'break' || t === c.type).map(([id, l]) => <option key={id} value={id}>{l}</option>)}
            </select></label>
        </div>
        <div className="cm-row">
          <label className="cm-f"><span className="ui-label">Organisation</span>
            <input aria-label="Organisation" className={fieldClass()} value={c.org ?? ''} list={c.type === 'cca' ? 'cm-ccas' : undefined}
              onChange={(e) => {
                const org = e.target.value || undefined, g = c.type === 'cca' ? DIRECTORY.find((x) => x.name === org) : undefined;
                change({ ...c, org, name: g && !c.name ? g.name : c.name });
              }} placeholder={c.type === 'cca' ? 'Start typing a CCA' : ''} /></label>
          {c.type === 'cca' && <datalist id="cm-ccas">{pickList(DIRECTORY, { residence: residenceOf(readHomeProfile()) }).map((g) => <option key={g.id} value={g.name} />)}</datalist>}
          <label className="cm-f"><span className="ui-label">Role</span>
            <input aria-label="Role" className={fieldClass()} value={c.role ?? ''} onChange={(e) => set('role', e.target.value || undefined)} placeholder="Member" /></label>
          <label className="cm-f cm-narrow"><span className="ui-label">Hours a week</span>
            <input aria-label="Hours a week" className={fieldClass('num')} type="number" min={0} step={0.5} value={c.hoursPerWeek ?? ''} placeholder="from times"
              onChange={(e) => set('hoursPerWeek', e.target.value === '' ? undefined : Math.max(0, +e.target.value))} /></label>
        </div>
        <fieldset className="cm-f"><legend className="ui-label">Times</legend>
          {c.entries.map((e, i) => (
            <div key={e.id} className="cm-entry" role="group" aria-label={`Time ${i + 1}`}>
              <div className="cm-entry-head">
                <span className="ui-label">Time {i + 1}</span>
                <IconButton kind="remove" label={`Remove time ${i + 1}`} onClick={() => set('entries', c.entries.filter((x) => x.id !== e.id))} />
              </div>
              <div className="cm-row">
                {e.kind === 'once' ? (
                  <div className="cm-f cm-wide"><DateInput label="Date" value={e.date} term={here} onChange={(d) => setEntry(e.id, (x) => ({ ...x, date: d }))} /></div>
                ) : (
                  <label className="cm-f"><span className="ui-label">Day</span>
                    <select aria-label="Day" className={fieldClass()} value={e.day} onChange={(ev) => setEntry(e.id, (x) => ({ ...x, day: +ev.target.value }))}>
                      {DAYS.map((d, n) => <option key={d} value={n}>{d}</option>)}
                    </select></label>
                )}
                <label className="cm-f cm-narrow"><span className="ui-label">From</span>
                  <input aria-label="From" className={fieldClass()} type="time" step={900} value={hhmm(e.start)} onChange={(ev) => { const m = toMin(ev.target.value); if (m !== null) setEntry(e.id, (x) => ({ ...x, start: m })); }} /></label>
                <label className="cm-f cm-narrow"><span className="ui-label">To</span>
                  <input aria-label="To" className={fieldClass()} type="time" step={900} value={hhmm(e.end)} onChange={(ev) => { const m = toMin(ev.target.value); if (m !== null) setEntry(e.id, (x) => ({ ...x, end: m })); }} /></label>
                <label className="cm-f"><span className="ui-label">Venue</span>
                  <input aria-label="Venue" className={fieldClass()} value={e.venue ?? ''} onChange={(ev) => setEntry(e.id, (x) => ({ ...x, venue: ev.target.value || undefined }))} /></label>
              </div>
              <div className="cm-repeat">
                <label className="cm-f"><span className="ui-label">Weeks</span>
                  <select aria-label="Weeks" className={fieldClass()} value={e.kind === 'once' ? 'once' : e.repeat.mode} onChange={(ev) => {
                    const mode = ev.target.value as Repeat['mode'] | 'once';
                    setEntry(e.id, (x) => (mode === 'once'
                      ? (x.kind === 'once' ? x : { id: x.id, start: x.start, end: x.end, venue: x.venue, kind: 'once', date: entryDates(x, c, weeksOf)[0] || '' })
                      : { id: x.id, start: x.start, end: x.end, venue: x.venue, kind: 'weekly', day: x.kind === 'weekly' ? x.day : x.date ? weekday(x.date) : 0,
                        repeat: mode === 'chosen' ? { mode, weeks: [] } : mode === 'range' ? { mode, from: '', to: '' } : { mode } }));
                  }}>
                    {(Object.keys(REPEAT_LABELS) as Repeat['mode'][]).map((m) => <option key={m} value={m}>{REPEAT_LABELS[m]}</option>)}
                    <option value="once">One date</option>
                  </select></label>
                {e.kind === 'weekly' && (<>
                  {e.repeat.mode === 'chosen' && (
                    <div className="cm-chips" role="group" aria-label="Weeks picked">
                      {labels.map((l) => {
                        const r = e.repeat as Extract<Repeat, { mode: 'chosen' }>, on = r.weeks.includes(l);
                        return <PickChip key={l} square on={on} aria-pressed={on}
                          onClick={() => setEntry(e.id, (x) => ({ ...x, repeat: { mode: 'chosen', weeks: on ? r.weeks.filter((w) => w !== l) : [...r.weeks, l] } } as ScheduleEntry))}>{l}</PickChip>;
                      })}
                    </div>
                  )}
                  {e.repeat.mode === 'range' && (
                    <div className="cm-row">
                      {(['from', 'to'] as const).map((k) => (
                        <div key={k} className="cm-f"><DateInput label={k === 'from' ? 'First date' : 'Last date'} term={here}
                          value={(e.repeat as Extract<Repeat, { mode: 'range' }>)[k]}
                          onChange={(d) => setEntry(e.id, (x) => ({ ...x, repeat: { ...(x as Extract<ScheduleEntry, { kind: 'weekly' }>).repeat, [k]: d } } as ScheduleEntry))} /></div>
                      ))}
                    </div>
                  )}
                </>)}
              </div>
            </div>
          ))}
          <Button look="line" icon="plus" onClick={addEntry}>Add time</Button>
        </fieldset>

        {problem && <p className="cm-problem" role="status">{isNew ? problem : `Not saved until this is fixed: ${problem}`}</p>}
      </div>
    </Dialog>
  );
};

/** "Tue 19:00–21:00 · All teaching weeks", "W2 Thu · 21/01/27, 10:00–12:00" */
export const entryLabel = (e: ScheduleEntry, both: (iso: string) => string) => e.kind === 'once'
  ? `${both(e.date)}, ${hhmm(e.start)}–${hhmm(e.end)}${e.venue ? `, ${e.venue}` : ''}`
  : `${DAY_NAMES[e.day]} ${hhmm(e.start)}–${hhmm(e.end)}${e.venue ? `, ${e.venue}` : ''} · ${e.repeat.mode === 'chosen' ? (e.repeat.weeks.join(', ') || 'no weeks chosen')
    : e.repeat.mode === 'range' ? `${both(e.repeat.from)} to ${both(e.repeat.to)}` : REPEAT_LABELS[e.repeat.mode]}`;
