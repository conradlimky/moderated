/** The semester journal: each term's goals (done, dropped or still open) and dated entries beneath
 * them, newest first. Past terms stay readable. Saved after every change; private (never in a link
 * meant for sharing). */
import { useEffect, useState } from 'react';
import type { StudentSemester } from '@shared/types';
import { academicTerm, readHomeProfile } from '@shared/host';
import * as storage from '@shared/storage';
import { bothForms } from '../../lib/calendar';
import { newId, termIdLabel } from '../../lib/commitments';
import { changeTerm, entriesNewestFirst, JOURNAL_KEY, readJournal, type Goal } from '../../lib/journal';
import { Button, DateInput, fieldClass, IconButton } from '../../ui';
import { commitmentColumns } from '../CommitmentPlan';

const todayIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Singapore' });

export const Journal = ({ semesters }: { semesters: StudentSemester[] }) => {
  const [journal, setJournal] = useState(readJournal);
  useEffect(() => storage.subscribe((k) => { if (k === null || k === JOURNAL_KEY) setJournal(readJournal()); }), []);
  const now = academicTerm();
  const matric = readHomeProfile()?.matric ?? `${now.year}-${now.year + 1}`;
  const terms = commitmentColumns(semesters, matric).filter((c) => c.kind === 'term').map((c) => c.id);
  const current = `${now.year}-${now.year + 1}:${now.sem}`;
  const [term, setTerm] = useState(terms.includes(current) ? current : terms[0] ?? current);
  const t = journal[term];
  const [goal, setGoal] = useState('');
  const [entry, setEntry] = useState({ date: todayIso(), text: '' });
  const setGoalOf = (id: string, fn: (g: Goal) => Goal) => changeTerm(term, (x) => ({ ...x, goals: x.goals.map((g) => (g.id === id ? fn(g) : g)) }));
  const [ay, s] = term.split(':');

  return (
    <section className="journal" aria-labelledby="journal-h">
      <div className="journal-head">
        <h2 id="journal-h" className="load-h">Journal</h2>
        <select className={fieldClass()} value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Journal term">
          {(terms.length ? terms : [current]).map((id) => <option key={id} value={id}>{termIdLabel(id, matric)}{journal[id] ? '' : ' (empty)'}</option>)}
        </select>
      </div>
      <p className="load-note">Private: kept on this device and in your save file, never in a link you share.</p>

      <h3>Goals</h3>
      <ul className="journal-goals">
        {(t?.goals ?? []).map((g) => (
          <li key={g.id} className={g.status}>
            <input className={fieldClass()} value={g.text} aria-label="Goal" onChange={(e) => setGoalOf(g.id, (x) => ({ ...x, text: e.target.value }))} />
            {g.status === 'open' ? <>
              <Button look="ghost" onClick={() => setGoalOf(g.id, (x) => ({ ...x, status: 'done' }))} aria-label={`Mark ${g.text} done`}>Done</Button>
              <Button look="ghost" onClick={() => setGoalOf(g.id, (x) => ({ ...x, status: 'dropped' }))} aria-label={`Drop ${g.text}`}>Drop</Button>
            </> : <>
              <span className="journal-status">{g.status === 'done' ? 'Done' : 'Dropped'}</span>
              <Button look="ghost" onClick={() => setGoalOf(g.id, (x) => ({ ...x, status: 'open' }))} aria-label={`Reopen ${g.text}`}>Reopen</Button>
            </>}
            <IconButton kind="remove" label={`Delete goal ${g.text}`} onClick={() => changeTerm(term, (x) => ({ ...x, goals: x.goals.filter((y) => y.id !== g.id) }))} />
          </li>
        ))}
      </ul>
      <form className="journal-add" onSubmit={(e) => {
        e.preventDefault();
        if (!goal.trim()) return;
        changeTerm(term, (x) => ({ ...x, goals: [...x.goals, { id: newId(), text: goal.trim(), status: 'open' }] }));
        setGoal('');
      }}>
        <input className={fieldClass()} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Aim: 4.5 GPA · Keep tennis · Apply for SEP" aria-label="New goal" />
        <Button look="line" type="submit" icon="plus">Add goal</Button>
      </form>

      <h3>Entries</h3>
      <form className="journal-entry-add" onSubmit={(e) => {
        e.preventDefault();
        if (!entry.text.trim()) return;
        changeTerm(term, (x) => ({ ...x, entries: [...x.entries, { id: newId(), date: entry.date, text: entry.text.trim() }] }));
        setEntry({ date: entry.date, text: '' });
      }}>
        <DateInput label="Entry date" value={entry.date} term={{ ay, sem: /^[1-4]$/.test(s) ? +s : 1 }} onChange={(d) => setEntry({ ...entry, date: d })} />
        <textarea className={fieldClass()} rows={3} value={entry.text} onChange={(e) => setEntry({ ...entry, text: e.target.value })} placeholder="How the week went" aria-label="New entry" />
        <Button look="line" type="submit" icon="plus">Add entry</Button>
      </form>
      <ol className="journal-entries">
        {entriesNewestFirst(t).map((x) => (
          <li key={x.id}>
            <div className="journal-entry-head"><b>{bothForms(x.date)}</b>
              <IconButton kind="remove" label={`Delete the entry of ${bothForms(x.date)}`} onClick={() => changeTerm(term, (j) => ({ ...j, entries: j.entries.filter((y) => y.id !== x.id) }))} /></div>
            <textarea className={fieldClass()} rows={Math.max(2, x.text.split('\n').length)} value={x.text} aria-label={`Entry of ${bothForms(x.date)}`}
              onChange={(e) => changeTerm(term, (j) => ({ ...j, entries: j.entries.map((y) => (y.id === x.id ? { ...y, text: e.target.value } : y)) }))} />
          </li>
        ))}
      </ol>
      {!t?.entries.length && <p className="load-note">No entries for {termIdLabel(term, matric)} yet.</p>}
    </section>
  );
};
