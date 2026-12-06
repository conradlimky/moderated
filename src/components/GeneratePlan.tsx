/** "Generate Plan" in the Planner's header: builds a plan from everything entered on Home (degree,
 * second degree, majors, minors, college, pathways). Disabled, with the reason, until Home has a
 * degree; asks before replacing a plan that has modules in it. */
import { useState, useSyncExternalStore } from 'react';
import { GENERATE_KEY, HOME_KEY, readHomeProfile } from '@shared/host';
import * as storage from '@shared/storage';
import { plannedCount } from '../lib/home/profile';
import { Button, Dialog } from '../ui';

const subscribe = (fn: () => void) => storage.subscribe((k) => { if (k === null || k === HOME_KEY) fn(); });
const homeDegree = () => readHomeProfile()?.degree ?? '';

export const GeneratePlan = () => {
  const degree = useSyncExternalStore(subscribe, homeDegree, homeDegree);
  const [asking, setAsking] = useState(false);
  const run = () => { setAsking(false); storage.write(GENERATE_KEY, String(Date.now())); };
  const start = () => (plannedCount(readHomeProfile()?.majorId) ? setAsking(true) : run());
  return (
    <>
      <Button look="pin" icon="wand" lift className="gen-plan" disabled={!degree} title={degree ? 'Build a plan from your degree and programmes on Home' : 'Enter your degree on Home first'}
        onClick={start}>Generate Plan</Button>
      {!degree && <span className="gen-why">Enter your degree on Home first</span>}
      {asking && (
        <Dialog size="sm" title="Replace your plan?" onClose={() => setAsking(false)}
          actions={[{ label: 'Keep my plan', onClick: () => setAsking(false), variant: 'secondary' }, { label: 'Generate Plan', onClick: run, variant: 'danger' }]}>
          <p className="text-sm leading-relaxed text-muted">This replaces your current plan with a generated plan.</p>
        </Dialog>
      )}
    </>
  );
};
