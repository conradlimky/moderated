import { useMemo } from 'react';
import type { Major, StudentSemester, WaivedModule } from '@shared/types';
import { buildSemesterTimeline, extractGraphNodesAndLinks, extractRiverData } from './competencyData';
import { ForceGraphView } from './ForceGraphView';
import { RiverView } from './RiverView';
import { SpiderChart } from './SpiderChart';

interface Props {
  major: Major;
  semesters: StudentSemester[];
  waivedModules: WaivedModule[];
  /** Optional profile year ("Year 2") used to mark earlier years completed. */
  studentYear?: string;
}

/** The Progress tab: the spider chart, then the river, then the network graph. Each graph carries
 * its own key. */
export const CompetencyExplorer = ({ major, semesters, waivedModules, studentYear }: Props) => {
  const currentYear = useMemo(() => {
    const match = studentYear?.match(/\d+/);
    const parsed = match ? Number.parseInt(match[0], 10) : NaN;
    return Number.isFinite(parsed) ? parsed : undefined;
  }, [studentYear]);

  const timeline = useMemo(() => buildSemesterTimeline(semesters), [semesters]);
  const graph = useMemo(
    () => extractGraphNodesAndLinks(major, semesters, waivedModules, { currentYear }),
    [major, semesters, waivedModules, currentYear],
  );
  const river = useMemo(() => extractRiverData(major, semesters, waivedModules), [major, semesters, waivedModules]);

  const openPlanner = () => {
    try { window.parent.postMessage({ moderated: 'tab', tab: 'planner' }, '*'); } catch { /* not embedded */ }
  };

  return (
    <section className="flex flex-col gap-3 print:hidden">
      <h1 className="sr-only">Progress</h1>
      <SpiderChart totals={river.cumulativeTotals} />
      {graph.nodes.length === 0 ? (
        <div className="flex h-[320px] flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-ink/20 bg-[#f6f8fc]/55 px-6 text-center">
          <div>
            <h2 className="text-sm font-semibold text-ink">No modules placed yet</h2>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-muted">Add modules to your semester plan to see the river and the network.</p>
          </div>
          <button type="button" onClick={openPlanner}
            className="rounded-xl bg-ink px-3 py-1.5 text-xs font-medium text-canvas transition-opacity hover:opacity-85">
            Open Module Planner
          </button>
        </div>
      ) : (
        <>
          <div className="h-[480px] shrink-0 lg:h-[600px]"><RiverView data={river} /></div>
          <div className="h-[480px] shrink-0 lg:h-[600px]"><ForceGraphView graph={graph} timeline={timeline} /></div>
        </>
      )}
    </section>
  );
};
