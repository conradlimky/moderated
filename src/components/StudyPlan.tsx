import { useState, useEffect, useMemo } from 'react';
import type { AddOrMoveModule, UpdateModule } from './CourseDialogs';
import type { Major, StudentSemester, WaivedModule, SecondaryProgramme, NocDuration, SpecialProgramme } from '@shared/types';
import type { RequirementStatus, Stats } from '../lib/studyPlan';
import { rowWaivers } from '../lib/studyPlan';
import { allocateRequirements, doubleCountCap } from '../lib/requirementAllocation';
import type { AppDestination } from '../lib/navigation';
import { ExploreGallery } from './ExploreGallery';
import { StatsSummary } from './StatsSummary';
import { SemesterGrid } from './SemesterGrid';
import { doubleCountCourses, doubleCountedUnits } from './DoubleCountPanel';
import { Dialog } from './Dialog';
import { PrintView } from './PrintView';
import { CompetencyExplorer } from './competency/CompetencyExplorer';
import { Found } from '../lib/found';
import { readHomeProfile, writeHomeProfile, GENERATE_KEY } from '@shared/host';

interface Props {
  majors: Major[];
  major: Major;
  majorId: string;
  secondMajors: SecondaryProgramme[];
  minors: SecondaryProgramme[];
  doubleDegreeId: string | null;
  secondMajorId: string | null;
  minorIds: string[];
  setSecondMajorId: (id: string | null) => void;
  toggleMinorId: (id: string) => void;
  nocDuration: NocDuration | null;
  specialProgrammes: SpecialProgramme[];
  togglePathway: (programme: SpecialProgramme) => void;
  polytechnicApcUnits?: number;
  requirementMappings: Record<string, string[]>;
  addRequirementMapping: (requirementName: string, moduleCode: string) => void;
  removeRequirementMapping: (requirementName: string, moduleCode: string) => void;
  semesters: StudentSemester[];
  waivedModules: WaivedModule[];
  stats: Stats;
  requirements: RequirementStatus[];
  switchMajor: (id: string) => void;
  addOrMoveModule: AddOrMoveModule;
  deleteModule: (code: string, year?: number, sem?: number) => void;
  updateModule: UpdateModule;
  addWaivedModule: (module: WaivedModule) => void;
  deleteWaivedModule: (code: string) => void;
  getCompletedCodes: (year: number, sem: number) => string[];
  addSpecialTerm: (year: number, sem: number) => void;
  deleteSpecialTerm: (year: number, sem: number) => void;
  studentName: string;
  matricNumber: string;
  studentYear: string;
  isReviewMode?: boolean;
  reviewOwnerName?: string;
  onExitReviewMode?: () => void;
  doubleDegreeProgramme?: SecondaryProgramme | null;
  toggleDoubleCount?: (code: string) => void;
}

export const StudyPlan = ({
  majors,
  major,
  majorId,
  secondMajors,
  minors,
  doubleDegreeId,
  secondMajorId,
  minorIds,
  setSecondMajorId,
  toggleMinorId,
  nocDuration,
  specialProgrammes,
  togglePathway,
  requirementMappings,
  addRequirementMapping,
  removeRequirementMapping,
  semesters,
  waivedModules,
  stats,
  switchMajor,
  addOrMoveModule,
  deleteModule,
  updateModule,
  addWaivedModule,
  deleteWaivedModule,
  getCompletedCodes,
  addSpecialTerm,
  deleteSpecialTerm,
  polytechnicApcUnits = 0,
  studentName,
  matricNumber,
  studentYear,
  isReviewMode = false,
  reviewOwnerName,
  onExitReviewMode,
  doubleDegreeProgramme = null,
  toggleDoubleCount,
}: Props) => {
  // the site's top tabs (Module Planner / Progress / Explore) pick the page; there is no sidebar here
  const [activePage, setActivePage] = useState<AppDestination>(() => {
    try {
      const p = (window.parent as Window & { __moderatedPage?: string }).__moderatedPage;
      return p === 'visualise' || p === 'explore' ? p : 'home';
    } catch {
      return 'home';
    }
  });
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const page = e.data?.moderated === 'page' ? e.data.page : null;
      if (page === 'home' || page === 'visualise' || page === 'explore') { setActivePage(page); window.scrollTo(0, 0); }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);
  const [pendingMajorId, setPendingMajorId] = useState<string | null>(null);

  const reviewLabel = reviewOwnerName?.trim() || 'Shared plan';

  const handleSwitchMajor = (id: string) => {
    setPendingMajorId(id);
  };

  // Explore's "Load sample plan": the degree becomes the student's (as a single degree, on Home
  // too), and the planner generates its sample plan once the switch has gone through
  const confirmSwitchMajor = () => {
    if (!pendingMajorId) return;
    const label = majors.find((m) => m.id === pendingMajorId)?.label ?? '';
    const home = readHomeProfile() ?? {};
    writeHomeProfile({ ...home, v: Date.now(), degree: label, majorId: pendingMajorId, secondDegree: '', doubleDegreeId: null } as typeof home);
    try { localStorage.setItem(GENERATE_KEY, String(Date.now())); } catch { /* storage unavailable */ }
    switchMajor(pendingMajorId);
    setPendingMajorId(null);
  };

  const declaredSecondaries = useMemo(() => {
    const second = secondMajors.find(item => item.id === secondMajorId);
    return [...(doubleDegreeProgramme ? [doubleDegreeProgramme] : []), ...(second ? [second] : []), ...minors.filter(item => minorIds.includes(item.id))];
  }, [doubleDegreeProgramme, secondMajors, minors, secondMajorId, minorIds]);
  const allocation = useMemo(() => allocateRequirements(major, declaredSecondaries, semesters, rowWaivers(waivedModules), requirementMappings, specialProgrammes),
    [major, declaredSecondaries, semesters, waivedModules, requirementMappings, specialProgrammes]);
  // waived courses carry no units, so only planned courses can count twice
  const plannedModules = [...new Map(semesters.flatMap(s => s.modules).map(m => [m.code, m])).values()];
  const doubleCount = useMemo(() => toggleDoubleCount ? {
    courses: doubleCountCourses(allocation, declaredSecondaries.filter(p => p.kind !== 'minor'), plannedModules),
    onToggle: toggleDoubleCount,
  } : undefined, [allocation, declaredSecondaries, toggleDoubleCount]); // eslint-disable-line react-hooks/exhaustive-deps
  const doubleCounted = Object.fromEntries(declaredSecondaries.filter(p => p.kind === 'double-degree').map(p => {
    const { units, codes } = doubleCountedUnits(p, doubleCount?.courses ?? new Map(), plannedModules);
    return [p.id, { units, codes, cap: doubleCountCap(p) }];
  }));
  const allocatedPrimaryRequirements = allocation.programmes[0].rows.filter(row => row.id.startsWith('requirement:'));
  const programmeIssues = allocation.programmes.filter(programme => allocation.manualIssues.some(issue => issue.includes(programme.label))).map(programme => programme.key);


  return (
    <>
      <div data-page={activePage} className={`planner-shell min-h-screen bg-canvas print:hidden`}>
        <div className="app-frame flex min-h-screen min-w-0">
          <div className="flex min-w-0 flex-1 flex-col">

            {isReviewMode && (
              <div className="border-b border-ink/10 bg-sky-100/70 px-4 py-2 sm:px-6">
                <div className="mx-auto flex max-w-[2560px] w-full flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-sky-950">
                    <span className="rounded-full bg-sky-950 px-2 py-0.5 font-medium text-canvas">Review mode</span>
                    <span className="leading-snug">Reviewing {reviewLabel}. Edits stay temporary.</span>
                  </div>
                  {onExitReviewMode && (
                    <button
                      type="button"
                      onClick={onExitReviewMode}
                      className="rounded-xl bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-canvas/75"
                    >
                      Exit review
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="relative flex min-h-0 flex-1 min-w-0">
              <main className="flex min-w-0 flex-1 flex-col">
                {activePage === 'home' && (
                  <>
                    <div className="plan-top px-6 pt-10 pb-6">
                      <div className="max-w-[2560px] mx-auto w-full">
                        <div className="bookmark" aria-label="Planner"><span className="bm-body"><Found text="PLanner" salt="plan" scr={['w', 'k', 'w']} /></span></div>
                        <StatsSummary
                          major={major}
                          stats={stats}
                          programmeAllocations={allocation.programmes}
                          programmeIssues={programmeIssues}
                          semesters={semesters}
                          waivedModules={waivedModules}
                          requirements={allocatedPrimaryRequirements}
                          requirementMappings={requirementMappings}
                          addRequirementMapping={addRequirementMapping}
                          removeRequirementMapping={removeRequirementMapping}
                          polytechnicApcUnits={polytechnicApcUnits}
                          doubleCounted={doubleCounted}
                          secondaries={declaredSecondaries}
                        />
                      </div>
                    </div>


                    <div className="max-w-[2560px] mx-auto px-4 sm:px-6 py-6 w-full">
                      <div className="flex min-w-0 flex-col gap-5">
                        <SemesterGrid
                          allocation={allocation}
                          doubleCount={doubleCount}
                          semesters={semesters}
                          major={major}
                          waivedModules={waivedModules}
                          addOrMoveModule={addOrMoveModule}
                          deleteModule={deleteModule}
                          updateModule={updateModule}
                          addWaivedModule={addWaivedModule}
                          deleteWaivedModule={deleteWaivedModule}
                          getCompletedCodes={getCompletedCodes}
                          addSpecialTerm={addSpecialTerm}
                          deleteSpecialTerm={deleteSpecialTerm}
                        />
                      </div>
                    </div>
                  </>
                )}

                {activePage === 'visualise' && (
                  <div className="felt-page max-w-[2560px] mx-auto px-4 sm:px-6 pt-10 pb-10 w-full">
                    <div className="sticky-note" aria-label="Progress"><Found text="Progress" salt="prog" scr={['w', 'o', 'k']} /></div>
                    <CompetencyExplorer
                      major={major}
                      semesters={semesters}
                      waivedModules={waivedModules}
                      studentYear={studentYear}
                    />
                  </div>
                )}

                {activePage === 'explore' && (
                  <div className="felt-page max-w-[2560px] mx-auto px-4 sm:px-6 pt-10 pb-10 w-full">
                    <div className="ship-tag" aria-label="Explore"><span className="ship-tag__body"><Found text="Explore" salt="expl" scr={['w', 'k', 'w']} /></span></div>
                    <ExploreGallery
                      majors={majors}
                      majorId={majorId}
                      secondMajors={secondMajors}
                      minors={minors}
                      secondMajorId={secondMajorId}
                      minorIds={minorIds}
                      specialProgrammes={specialProgrammes}
                      semesters={semesters}
                      waivedModules={waivedModules}
                      onRequestSwitchMajor={handleSwitchMajor}
                      setSecondMajorId={setSecondMajorId}
                      toggleMinorId={toggleMinorId}
                      togglePathway={togglePathway}
                    />
                  </div>
                )}
              </main>

            </div>
          </div>
        </div>



        {pendingMajorId && (
          <Dialog size="sm" title="Load sample plan?" onClose={() => setPendingMajorId(null)}
            actions={[
              { label: 'Keep my plan', onClick: () => setPendingMajorId(null), variant: 'primary' },
              { label: 'Load sample plan', onClick: confirmSwitchMajor, variant: 'danger' },
            ]}>
            <p className="text-sm leading-relaxed text-muted">
              This replaces your plan with a sample plan for {majors.find((m) => m.id === pendingMajorId)?.label ?? 'this degree'} as a single degree.
            </p>
          </Dialog>
        )}

      </div>
      <PrintView
        studentName={studentName}
        matricNumber={matricNumber}
        studentYear={studentYear}
        major={major}
        stats={stats}
        requirements={allocatedPrimaryRequirements}
        allocation={allocation}
        semesters={semesters}
        waivedModules={waivedModules}
        secondMajors={secondMajors}
        minors={minors}
        doubleDegreeId={doubleDegreeId}
        secondMajorId={secondMajorId}
        minorIds={minorIds}
        nocDuration={nocDuration}
        specialProgrammes={specialProgrammes}
        polytechnicApcUnits={polytechnicApcUnits}
      />
    </>
  );
};

