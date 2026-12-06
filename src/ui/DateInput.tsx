/** A date, typed or picked in either of two forms that always convert into each other: a date
 * ("21/01/27") or a week and day of NUS's calendar ("W2 Thu"). Switching keeps the same day. The
 * date is always shown in both forms; a date in a vacation has no week and day. */
import { useEffect, useId, useRef, useState } from 'react';
import { bothForms, CALENDARS, DAY_NAMES, parseDate, parseWeekDay, shortDate, termOf, termWeeks, weekDayLabel, type Parsed } from '../lib/calendar';
import { fieldClass, Segmented } from './controls';

type Mode = 'date' | 'week';
const formOf = (mode: Mode, iso: string) => (!iso ? '' : mode === 'date' ? shortDate(iso) : weekDayLabel(iso) ?? '');

export const DateInput = ({ label, value, onChange, term, id }: {
  label: string;
  /** "2027-01-21", or '' for none yet */
  value: string;
  onChange: (iso: string) => void;
  /** the term a week and day are read in when the date doesn't name one (no date yet, or a vacation) */
  term?: { ay: string; sem: number };
  id?: string;
}) => {
  const auto = useId();
  const field = id ?? auto;
  const [mode, setMode] = useState<Mode>('date');
  const [text, setText] = useState(() => formOf(mode, value));
  const [touched, setTouched] = useState(false);
  const where = (value && termOf(value)) || term;
  const parse = (t: string): Parsed => (mode === 'date' ? parseDate(t)
    : where ? parseWeekDay(t, where.ay, where.sem) : { ok: false, error: 'Pick a date first: there is no term to read the week in.' });
  // the value changed from outside: show it, unless the text already says it
  const textNow = useRef(text);
  textNow.current = text;
  useEffect(() => {
    const p = parse(textNow.current);
    if (!(p.ok && p.date === value)) { setText(formOf(mode, value)); setTouched(false); }
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  // switching form keeps the same day
  const switchMode = (m: Mode) => { setMode(m); setText(formOf(m, value)); setTouched(false); };

  const p = text.trim() ? parse(text) : null;
  const weeks = where && CALENDARS[where.ay] ? termWeeks(CALENDARS[where.ay], where.sem) : [];
  const vacation = mode === 'week' && value && !weekDayLabel(value);
  const type = (t: string) => {
    setText(t); setTouched(true);
    const r = t.trim() ? parse(t) : null;
    if (r?.ok) onChange(r.date);
  };
  return (
    <div className="ui-date" role="group" aria-label={label}>
      <div className="ui-date-top">
        <label className="ui-label" htmlFor={field}>{label}</label>
        <Segmented label={`${label}: enter as`} value={mode} onChange={switchMode}
          options={[{ id: 'date', label: 'Date' }, { id: 'week', label: 'Week/Day' }]} />
      </div>
      <div className="ui-date-row">
        <input id={field} className={fieldClass()} value={text} autoComplete="off" spellCheck={false}
          placeholder={mode === 'date' ? 'DD/MM/YY' : 'W2 Thu'} list={mode === 'week' ? `${field}-weeks` : undefined}
          aria-invalid={!!(touched && p && !p.ok)} aria-describedby={`${field}-both`}
          onChange={(e) => type(e.target.value)} onBlur={() => setTouched(true)} />
        {mode === 'date' && (
          <input type="date" className={`${fieldClass()} ui-date-pick`} aria-label={`${label}: pick from a calendar`} value={value}
            onChange={(e) => { if (e.target.value) { onChange(e.target.value); setText(shortDate(e.target.value)); } }} />
        )}
        {mode === 'week' && (
          <datalist id={`${field}-weeks`}>
            {weeks.flatMap((w) => DAY_NAMES.map((d) => <option key={w.label + d} value={`${w.label} ${d}`} />))}
          </datalist>
        )}
      </div>
      <p id={`${field}-both`} className={`ui-date-both${touched && p && !p.ok ? ' bad' : ''}`} aria-live="polite">
        {touched && p && !p.ok ? p.error
          : vacation ? `${shortDate(value)} is in a vacation, so it has no week and day. Type a week and day to choose a date in the next term.`
            : value ? bothForms(value) : ''}
      </p>
    </div>
  );
};
