/** "Generate Plan" in the Planner's header: builds a plan from everything entered on Home (degree,
 * second degree, majors, minors, college, pathways). Disabled, with the reason, until Home has a
 * degree. It replaces the plan at once; Undo, inside it, goes back one plan at a time, and Add
 * criteria opens the criteria, each saved as soon as it changes. */
import { useState, useSyncExternalStore } from 'react';
import { GENERATE_KEY, HOME_KEY, readHomeProfile } from '@shared/host';
import * as storage from '@shared/storage';
import { goalsOf, PLAN_GOALS_KEY, type PlanGoals } from '../lib/generate';
import { RULES } from '../lib/rules';
import { Dialog, fieldClass, GenerateBlock, Toggle } from '../ui';

const subscribe = (fn: () => void) => storage.subscribe((k) => { if (k === null || k === HOME_KEY || k === PLAN_GOALS_KEY) fn(); });
const homeDegree = () => readHomeProfile()?.degree ?? '';
const goalsText = () => storage.read(PLAN_GOALS_KEY) ?? '{}';
const LOAD = RULES.semesterLoad;

const Criteria = ({ goals, onClose }: { goals: PlanGoals; onClose: () => void }) => {
  // a criterion switched off is left out
  const set = (patch: Partial<PlanGoals>) => storage.writeJSON(PLAN_GOALS_KEY, goalsOf({ ...goals, ...patch }));
  return (
    <Dialog title="Criteria" onClose={onClose} actions={[{ label: 'Done', onClick: onClose, variant: 'primary' }]}>
      <div className="ui-crit">
        <div className="ui-crit-row">
          <Toggle tone="dark" checked={goals.load !== undefined} onChange={(on) => set({ load: on ? LOAD.normal : undefined })}>Aim for</Toggle>
          <input type="number" min={LOAD.underload - 6} max={LOAD.max} step={1} className={fieldClass('num')} aria-label="AU a semester" value={goals.load ?? LOAD.normal}
            disabled={goals.load === undefined} onChange={(e) => { const v = +e.target.value; if (v >= LOAD.underload - 6 && v <= LOAD.max) set({ load: v }); }} />
          <span>AU a semester</span>
        </div>
        <div className="ui-crit-row">
          <Toggle tone="dark" checked={!!goals.share} onChange={(on) => set({ share: on || undefined })}>Most double counting</Toggle>
        </div>
        <div className="ui-crit-row">
          <Toggle tone="dark" checked={goals.lightTerm !== undefined} onChange={(on) => set({ lightTerm: on ? '3.1' : undefined })}>Lighter</Toggle>
          <select className={fieldClass()} aria-label="Lighter semester" value={goals.lightTerm ?? '3.1'} disabled={goals.lightTerm === undefined}
            onChange={(e) => set({ lightTerm: e.target.value })}>
            {[1, 2, 3, 4, 5, 6].flatMap((y) => [1, 2].map((s) => <option key={`${y}.${s}`} value={`${y}.${s}`}>Y{y}S{s}</option>))}
          </select>
        </div>
        <div className="ui-crit-row">
          <Toggle tone="dark" checked={!!goals.lightFinal} onChange={(on) => set({ lightFinal: on || undefined })}>Lighter final year</Toggle>
        </div>
      </div>
    </Dialog>
  );
};

export const GeneratePlan = ({ onUndo }: { onUndo?: () => void }) => {
  const degree = useSyncExternalStore(subscribe, homeDegree, homeDegree);
  const goals = goalsOf(JSON.parse(useSyncExternalStore(subscribe, goalsText, goalsText) || '{}'));
  const [open, setOpen] = useState(false);
  const run = () => storage.write(GENERATE_KEY, String(Date.now()));
  return (
    <>
      <GenerateBlock label="Generate Plan" onGenerate={run} disabled={!degree} title={degree ? 'Build a plan from your degree and programmes on Home' : 'Enter your degree on Home first'}
        onUndo={onUndo} criteria={Object.keys(goals).length} onCriteria={() => setOpen(true)} />
      {open && <Criteria goals={goals} onClose={() => setOpen(false)} />}
    </>
  );
};
