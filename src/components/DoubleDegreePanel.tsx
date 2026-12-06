import { DOUBLE_DEGREES } from '../lib/programmes';
import { getDegree } from '../lib/compose';
import { RULES } from '../lib/rules';

/** The double degree on the printed plan: its name, and the plan's AU against the minimum. */
export const DoubleDegreePanel = ({ id, majorId, totalUnits }: { id: string; majorId: string; totalUnits: number }) => {
  // the planner stores the second degree's id (older saves: the pairing's id)
  const second = getDegree(id);
  const programme = second ? { label: `${getDegree(majorId)?.label ?? 'Your degree'} + ${second.label}` } : DOUBLE_DEGREES.find(p => p.id === id);
  if (!programme) return null;
  return <section className="dd-panel p-4 text-xs">
    <h3 className="font-semibold">Double degree · {programme.label}</h3>
    <div className="mt-2">{totalUnits} / {RULES.doubleDegree.minUnits} AU</div>
  </section>;
};
