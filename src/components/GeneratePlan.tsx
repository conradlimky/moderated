/** "Generate Plan" in the Planner's header: builds a plan from everything entered on Home (degree,
 * second degree, majors, minors, college, pathways). Disabled, with the reason, until Home has a
 * degree; asks before replacing a plan that has modules in it. Inside it, Undo goes back one plan at
 * a time and Add criteria opens the criteria, each saved as soon as it changes. */
import { useState, useSyncExternalStore } from 'react';
import { GENERATE_KEY, HOME_KEY, readHomeProfile } from '@shared/host';
import * as storage from '@shared/storage';
import { plannedCount } from '../lib/home/profile';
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
          <Toggle tone="dark" checked={!!goals.lightFinal} onChange={(on) => set({ lightFinal: on || undefined })}>Lighter final year</Toggle>
        </div>
      </div>
    </Dialog>
  );
};

export const GeneratePlan = ({ onUndo }: { onUndo?: () => void }) => {
  const degree = useSyncExternalStore(subscribe, homeDegree, homeDegree);
  const goals = goalsOf(JSON.parse(useSyncExternalStore(subscribe, goalsText, goalsText) || '{}'));
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState(false);
  const run = () => { setAsking(false); storage.write(GENERATE_KEY, String(Date.now())); };
  const start = () => (plannedCount(readHomeProfile()?.majorId) ? setAsking(true) : run());
  return (
    <>
      <GenerateBlock label="Generate Plan" onGenerate={start} disabled={!degree} title={degree ? 'Build a plan from your degree and programmes on Home' : 'Enter your degree on Home first'}
        onUndo={onUndo} criteria={Object.keys(goals).length} onCriteria={() => setOpen(true)} />
      {open && <Criteria goals={goals} onClose={() => setOpen(false)} />}
      {asking && (
        <Dialog size="sm" title="Replace your plan?" onClose={() => setAsking(false)}
          actions={[{ label: 'Keep my plan', onClick: () => setAsking(false), variant: 'secondary' }, { label: 'Generate Plan', onClick: run, variant: 'danger' }]}>
          <p className="text-sm leading-relaxed text-muted">This replaces your current plan with a generated plan.</p>
        </Dialog>
      )}
    </>
  );
};
