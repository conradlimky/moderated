import type { PlacedModule, SecondaryProgramme } from '@shared/types';
import { allocationKey, doubleCountCap, mayDoubleCount, type AllocationReport } from '../lib/requirementAllocation';

/** Per course: which programmes it may count towards alongside the primary degree,
 * whether it currently does, and the switch that lets the student say no. */
export interface DoubleCountInfo {
  courses: Map<string, { with: string[]; counted: boolean }>;
  onToggle: (code: string) => void;
}

/** Courses that may count towards both the primary degree and a double degree / second
 * major (minors share automatically, so they have no switch). A double degree names its
 * common courses, so any of them on the plan qualifies, whichever bucket it was filed
 * under; a second major falls back to courses that fit both programmes' rules. A course
 * counts for both unless the student switches it off. */
export const doubleCountCourses = (
  allocation: AllocationReport,
  programmes: SecondaryProgramme[],
  modules: PlacedModule[],
): DoubleCountInfo['courses'] => {
  const primary = allocation.programmes[0];
  const byCode = new Map(modules.map((m) => [m.code, m]));
  const primaryEligible = new Set([...primary.usedCodes, ...primary.rows.flatMap((r) => r.eligibleCodes)]);
  const out: DoubleCountInfo['courses'] = new Map();
  for (const source of programmes) {
    const pa = allocation.programmes.find((p) => p.key === allocationKey(source));
    const candidates = source.doubleCountCodes
      ? modules.map((m) => m.code)
      : pa ? [...new Set([...pa.usedCodes, ...pa.rows.flatMap((r) => r.eligibleCodes)])].filter((code) => primaryEligible.has(code)) : [];
    for (const code of candidates) {
      const module = byCode.get(code);
      if (!module || !mayDoubleCount(source, code)) continue;
      const entry = out.get(code) ?? { with: [], counted: !module.noDoubleCount };
      entry.with.push(source.label);
      out.set(code, entry);
    }
  }
  return out;
};

/** Units counted towards both degrees for one programme, per the switches on the blocks. */
export const doubleCountedUnits = (source: SecondaryProgramme, info: DoubleCountInfo['courses'], modules: PlacedModule[]): { units: number; codes: string[] } => {
  const codes = [...info].filter(([, v]) => v.counted && v.with.includes(source.label)).map(([code]) => code).sort();
  const mcs = new Map(modules.map((m) => [m.code, Math.min(m.mcs, source.unitCaps?.[m.code] ?? Infinity)]));
  return { units: codes.reduce((n, code) => n + (mcs.get(code) ?? 0), 0), codes };
};

interface Props {
  allocation: AllocationReport;
  info: DoubleCountInfo['courses'];
  modules: PlacedModule[];
  /** Double degree and second major only. */
  programmes: SecondaryProgramme[];
  primaryLabel: string;
}

/** Summary of how much counts twice; the switches themselves sit on the course blocks. */
export const DoubleCountPanel = ({ allocation, info, modules, programmes, primaryLabel }: Props) => {
  const sections = programmes.flatMap((source) => {
    const pa = allocation.programmes.find((p) => p.key === allocationKey(source));
    return pa ? [{ source, pa }] : [];
  });
  if (!sections.length) return null;

  return (
    <section className="dc-panel" aria-labelledby="dc-title">
      <h2 id="dc-title" className="dymo-col">Double counting</h2>
      {sections.map(({ source }) => {
        const cap = doubleCountCap(source);
        const { units: used, codes } = doubleCountedUnits(source, info, modules);
        const over = used > cap;
        return (
          <div key={source.id} className="dc-prog">
            <div className="dc-head">
              <div>
                <b>{primaryLabel} + {source.label}</b>
                <span>{source.kind === 'double-degree' ? 'Double degree' : 'Second major'} · up to {cap} AU can count towards both</span>
              </div>
              <div className={`dc-meter${over ? ' over' : ''}`} aria-label={`${used} of ${cap} AU double-counted`}>
                <span className="dc-num"><b>{used}</b> / {cap} AU</span>
                <span className="dc-bar"><i style={{ width: `${Math.min(100, cap ? (used / cap) * 100 : 0)}%` }} /></span>
              </div>
            </div>
            <p className="dc-empty">
              {codes.length
                ? <>Counting for both: <b className="dc-codes">{codes.join(', ')}</b>. </>
                : 'Nothing counts for both yet. '}
              {source.doubleCountCodes ? `Eligible courses: ${source.doubleCountCodes.join(', ')}. ` : ''}
              Use the switch on a course block to count it once instead.
            </p>
            {over && <p className="dc-warn">⚠ Over the {cap} AU limit: switch some courses off, or plan extra units.</p>}
          </div>
        );
      })}
    </section>
  );
};
