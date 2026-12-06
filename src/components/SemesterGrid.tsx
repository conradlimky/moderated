import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Segmented } from '../ui';
import type { AddOrMoveModule, UpdateModule } from './CourseDialogs';
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
import { useDroppable } from '@dnd-kit/core';
import type { Major, PlacedModule, StudentSemester, WaivedModule } from '@shared/types';
import * as storage from '@shared/storage';
import { prereqBases } from '../lib/prereqs';
import { RULES } from '../lib/rules';
import { courseBase, semesterLabel } from '../lib/studyPlan';
import { Dialog } from './Dialog';
import { AddCourseDialog } from './CourseDialogs';
import type { CourseSharingProps } from './CourseSharingBadge';
import { ModuleCard } from './ModuleCard';
import { WaivedCourses } from './WaivedCourses';
import { PlusIcon, XIcon } from './Icons';
import { PlanOverlay, useOverlays } from './PlanOverlay';

const { underload: UNDERLOAD_MCS, normal: OVERLOAD_MCS, firstSemesterMax: YEAR_ONE_MAX_MCS } = RULES.semesterLoad;

interface Props extends CourseSharingProps {
  semesters: StudentSemester[];
  major: Major;
  waivedModules: WaivedModule[];
  addOrMoveModule: AddOrMoveModule;
  deleteModule: (code: string, year?: number, sem?: number) => void;
  updateModule: UpdateModule;
  addWaivedModule: (module: WaivedModule) => void;
  deleteWaivedModule: (code: string) => void;
  getCompletedCodes: (year: number, sem: number) => string[];
  addSpecialTerm: (year: number, sem: number) => void;
  deleteSpecialTerm: (year: number, sem: number) => void;
}

/** The Planner's own view settings (its layout). */
const PLANNER_KEY = 'moderated.planner';

export const SemesterGrid = ({
  semesters,
  major,
  waivedModules,
  addOrMoveModule,
  deleteModule,
  updateModule,
  addWaivedModule,
  deleteWaivedModule,
  getCompletedCodes,
  addSpecialTerm,
  deleteSpecialTerm,
  allocation,
  doubleCount,
  onManageProgramme,
}: Props) => {
  const [activeDrag, setActiveDrag] = useState<PlacedModule | null>(null);
  const overlays = useOverlays();
  const [moveError, setMoveError] = useState<string | null>(null);
  const [hoveredModuleCode, setHoveredModuleCode] = useState<string | null>(null);
  const [selectedModuleCode, setSelectedModuleCode] = useState<string | null>(null);

  const activeDependencyCode = selectedModuleCode ?? hoveredModuleCode;

  const handleSelectModule = (code: string) => {
    setSelectedModuleCode((current) => (current === code ? null : code));
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedModuleCode) {
        setSelectedModuleCode(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedModuleCode]);

  const allPlacedModules = useMemo(() => {
    return semesters.flatMap((s) =>
      s.modules.map((m) => ({ code: m.code, year: s.year, sem: s.sem }))
    );
  }, [semesters]);

  const getHighlightMode = (moduleCode: string): 'self' | 'upstream' | 'downstream' | undefined => {
    if (!activeDependencyCode) return undefined;
    if (moduleCode === activeDependencyCode) return 'self';
    // upstream: a course the active one needs; downstream: a course that needs the active one
    if (prereqBases(activeDependencyCode).includes(courseBase(moduleCode))) return 'upstream';
    if (prereqBases(moduleCode).includes(courseBase(activeDependencyCode))) return 'downstream';

    return undefined;
  };

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Press-and-hold to drag on touch, so a normal swipe still scrolls the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );

  const moveModule = (module: PlacedModule, year: number, sem: number, insertBeforeCode?: string) => {
    const target = semesters.find((s) => s.year === year && s.sem === sem);
    if (!target) return;
    if (!canPlaceModule(target, module)) {
      setMoveError(`Y1S1 cannot exceed ${YEAR_ONE_MAX_MCS} AU.`);
      return;
    }
    addOrMoveModule(year, sem, module, insertBeforeCode);
  };

  // a planned course moved to Waived (dragged there, or chosen in its edit dialog)
  const waiveModule = (module: PlacedModule) => {
    if (!waivedModules.some((m) => m.code === module.code)) addWaivedModule({ ...module });
  };

  const handleDragStart = (event: DragStartEvent) => {
    const module = event.active.data.current?.module as PlacedModule | undefined;
    setActiveDrag(module ?? null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDrag(null);
    const { active, over } = event;
    if (!over) return;
    const module = active.data.current?.module as PlacedModule;
    if (over.id === 'waived') { waiveModule(module); return; }
    const dropData = over.data.current as ModuleDropData | undefined;
    if (dropData?.type === 'module-card') {
      if (dropData.moduleCode === module.code) return;
      moveModule(module, dropData.year, dropData.sem, dropData.moduleCode);
      return;
    }
    const [year, sem] = (over.id as string).split('-').map(Number);
    moveModule(module, year, sem);
  };

  const waivedCodes = waivedModules.map((module) => module.code);
  const moveTargets = semesters.map((s) => ({
    year: s.year,
    sem: s.sem,
    label: semesterLabel(s.year, s.sem),
  }));

  const has = (year: number, sem: number) => semesters.some((s) => s.year === year && s.sem === sem);
  /** A divider adds the special terms of the year before it. */
  const specialTermsOf = (year: number) => [3, 4].map((sem) => ({ year, sem })).filter((t) => !has(t.year, t.sem));
  /** "Add semester" extends the plan past Y4: Y5S1, then Y5S2, Y6S1 … (up to Y6S2). */
  const nextExtraSemester = (() => {
    for (let year = 5; year <= 6; year++) for (const sem of [1, 2]) if (!has(year, sem)) return { year, sem };
    return null;
  })();
  const yearBreak = (i: number) => i > 0 && semesters[i].year !== semesters[i - 1].year;

  // the layout is kept (`moderated.planner`), as the Timetable keeps its own
  const [viewMode, setViewModeState] = useState<'columns' | 'rows'>(() => (storage.readJSON<{ layout?: string }>(PLANNER_KEY, {}).layout === 'rows' ? 'rows' : 'columns'));
  const setViewMode = (layout: 'columns' | 'rows') => { setViewModeState(layout); storage.writeJSON(PLANNER_KEY, { ...storage.readJSON<object>(PLANNER_KEY, {}), layout }); };

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="flex flex-col gap-3">

        {/* one layout switch: columns scroll sideways, rows stack */}
        <div className={viewMode === 'columns'
          ? 'flex gap-2.5 items-stretch overflow-x-auto pt-1 pb-6 sm:pb-8 scroll-smooth snap-x snap-mandatory -mx-2 px-2 sm:mx-0 sm:px-0'
          : 'flex flex-col gap-3'}>
          <div id="sem-col-waived" className={viewMode === 'columns' ? 'snap-start flex-1 min-w-[160px] flex flex-col' : ''}>
            <WaivedCourses major={major} waivedModules={waivedModules} onAdd={addWaivedModule} onDelete={deleteWaivedModule}
              onEdit={(oldCode, updates) => updateModule(oldCode, updates)}
              onMove={(year, sem, module) => moveModule(module, year, sem)} moveTargets={moveTargets} layout={viewMode} />
          </div>
          {semesters.map((semester, i) => (
            <Fragment key={`${semester.year}-${semester.sem}`}>
              {yearBreak(i) && (
                <YearDivider prev={semesters[i - 1].year} next={semester.year} orientation={viewMode === 'columns' ? 'vertical' : 'horizontal'}
                  options={specialTermsOf(semesters[i - 1].year)} onAdd={addSpecialTerm} />
              )}
              <div id={`sem-col-${semester.year}-${semester.sem}`} className={viewMode === 'columns' ? 'snap-start flex-1 min-w-[160px] flex flex-col' : ''}>
                <SemesterBox
                  layout={viewMode}
                  semester={semester}
                  major={major}
                  addOrMoveModule={addOrMoveModule}
                  deleteModule={deleteModule}
                  updateModule={updateModule}
                  onWaive={waiveModule}
                  completedCodes={Array.from(new Set([...waivedCodes, ...getCompletedCodes(semester.year, semester.sem)]))}
                  moveTargets={moveTargets}
                  onDeleteSpecialTerm={deleteSpecialTerm}
                  getHighlightMode={getHighlightMode}
                  onHoverModule={setHoveredModuleCode}
                  allPlacedModules={allPlacedModules}
                  allocation={allocation}
                  doubleCount={doubleCount}
                  onManageProgramme={onManageProgramme}
                  selectedModuleCode={selectedModuleCode}
                  onSelectModule={handleSelectModule}
                />
                <PlanOverlay year={semester.year} sem={semester.sem} mine={semester.modules.map((m) => m.code)} overlays={overlays} />
              </div>
            </Fragment>
          ))}
          {semesters.length > 0 && (
            <YearDivider prev={semesters[semesters.length - 1].year} next={null} orientation={viewMode === 'columns' ? 'vertical' : 'horizontal'} last
              options={specialTermsOf(semesters[semesters.length - 1].year)} onAdd={addSpecialTerm} addSemester={nextExtraSemester} />
          )}
        </div>
        {/* layout switch sits under the plan */}
        <div className="flex justify-end px-1">
            <Segmented look="pills" label="Plan layout" className="bg-paper/80 text-[10px] sm:text-xs" value={viewMode} onChange={setViewMode}
            options={[
              { id: 'columns', title: 'Columns view: horizontal scroll across semesters', label: <><span className="text-[9px]">❚❚❚</span> Columns</> },
              { id: 'rows', title: 'Rows view: vertical stack of horizontal semester rows', label: <><span className="text-[9px]">☰</span> Rows</> },
            ]} />
        </div>
      </div>

      {moveError && (
        <Dialog size="sm" title="Move unavailable" onClose={() => setMoveError(null)}
          actions={[{ label: 'OK', onClick: () => setMoveError(null), variant: 'primary' }]}>
          <p className="text-sm leading-relaxed text-muted">{moveError}</p>
        </Dialog>
      )}

      <DragOverlay dropAnimation={null}>
        {activeDrag && (
          <ModuleCard
            module={activeDrag}
            major={major}
            completedCodes={[]}
            fromYear={0}
            fromSem={0}
            onDelete={() => undefined}
            isOverlay
          />
        )}
      </DragOverlay>
    </DndContext>
  );
};


interface ModuleDropData {
  type: 'module-card';
  year: number;
  sem: number;
  moduleCode: string;
}

interface ColumnProps extends CourseSharingProps {
  semester: StudentSemester;
  major: Major;
  addOrMoveModule: AddOrMoveModule;
  deleteModule: (code: string, year?: number, sem?: number) => void;
  updateModule: UpdateModule;
  completedCodes: string[];
  moveTargets: { year: number; sem: number; label: string }[];
  onDeleteSpecialTerm?: (year: number, sem: number) => void;
  getHighlightMode?: (code: string) => 'self' | 'upstream' | 'downstream' | undefined;
  onHoverModule?: (code: string | null) => void;
  allPlacedModules?: { code: string; year: number; sem: number }[];
  selectedModuleCode?: string | null;
  onSelectModule?: (code: string) => void;
}

/** One semester, as a column (columns view) or a row (rows view): its courses, its load, and + to add one. */
const SemesterBox = ({
  layout,
  semester,
  major,
  addOrMoveModule,
  deleteModule,
  updateModule,
  onWaive,
  completedCodes,
  moveTargets,
  onDeleteSpecialTerm,
  getHighlightMode,
  onHoverModule,
  allPlacedModules,
  selectedModuleCode,
  onSelectModule,
  allocation,
  doubleCount,
  onManageProgramme,
}: ColumnProps & { layout: 'columns' | 'rows'; onWaive: (module: PlacedModule) => void }) => {
  const [isAdding, setIsAdding] = useState(false);
  const { setNodeRef, isOver } = useDroppable({ id: `${semester.year}-${semester.sem}` });
  const totalMcs = getSemesterMcs(semester);
  const loadWarning = getLoadWarning(semester.year, semester.sem, totalMcs);
  const label = semesterLabel(semester.year, semester.sem);
  const rows = layout === 'rows';

  return (
    <div ref={setNodeRef}
      className={`sem-col svy-sheet relative flex flex-col p-2.5 pl-4 transition-colors w-full ${rows ? '' : 'flex-1 min-w-[160px] hover:z-30 focus-within:z-30'}`}
      style={{ backgroundColor: isOver ? 'rgb(255 91 26 / .14)' : 'rgb(255,255,255)', '--load': Math.min(1, totalMcs / OVERLOAD_MCS) } as CSSProperties}>
      <span className="sem-gauge" aria-hidden="true" />
      <div className={rows ? 'flex items-center justify-between mb-3 px-1' : 'sem-head mb-3 px-1'}>
        <div className={rows ? 'flex items-center gap-2.5' : 'contents'}>
          <span className="dymo-col">{label}</span>
          <span className="sem-mc"><b>{totalMcs}</b> AU</span>
          {rows && loadWarning && (
            <span className={loadWarning.className} title={loadWarning.detail} aria-label={loadWarning.label}>
              <span>{loadWarning.word}</span> <b>{loadWarning.amount}</b>
            </span>
          )}
        </div>
        <div className={rows ? 'flex items-center gap-1.5' : 'sem-btns'}>
          <button type="button" onClick={() => setIsAdding((open) => !open)} aria-expanded={isAdding}
            className="flex h-6 w-6 items-center justify-center rounded-full bg-ink text-canvas transition-colors hover:bg-ink/80"
            aria-label={isAdding ? `Close add module for ${label}` : `Add module to ${label}`}>
            {isAdding ? <XIcon /> : <PlusIcon />}
          </button>
        </div>
      </div>

      {!rows && loadWarning && <LoadWarningChip warning={loadWarning} />}

      {isAdding && (
        <AddCourseDialog title={`Add module · ${label}`} major={major} onClose={() => setIsAdding(false)}
          onAdd={(module) => {
            if (!canPlaceModule(semester, module)) return `Y1S1 max is ${YEAR_ONE_MAX_MCS} AU.`;
            addOrMoveModule(semester.year, semester.sem, module);
            setIsAdding(false);
            return null;
          }} />
      )}

      <div className={rows ? 'flex gap-2 overflow-x-auto py-1.5 px-0.5 scrollbar-none items-stretch min-h-[75px]' : 'flex flex-col gap-2 flex-1'}>
        {semester.modules.map((module) => {
          const card = (
            <ModuleCard key={module.code} module={module} major={major} completedCodes={completedCodes}
              fromYear={semester.year} fromSem={semester.sem} onDelete={deleteModule} onEditModule={updateModule}
              moveTargets={moveTargets} onWaive={onWaive} highlightMode={getHighlightMode?.(module.code)}
              isSelected={selectedModuleCode === module.code} onSelectModule={onSelectModule} onHoverModule={onHoverModule}
              allPlacedModules={allPlacedModules} allocation={allocation} doubleCount={doubleCount} onManageProgramme={onManageProgramme} />
          );
          return rows ? <div key={module.code} className="w-[155px] min-w-[155px] flex-shrink-0">{card}</div> : card;
        })}
        {isOver && !rows && <div className="pointer-events-none mx-2 my-1 h-1 rounded-full bg-ink shadow-soft" />}
      </div>
      <RemoveTermButton semester={semester} onDelete={onDeleteSpecialTerm} />
    </div>
  );
};

interface LoadWarning {
  label: string;
  /** The word (left) and the amount (right) of the tag. */
  word: string;
  amount: string;
  detail: string;
  className: string;
}

const LoadWarningChip = ({ warning }: { warning: LoadWarning }) => (
  // mb-4 (not mb-2): the first module card's corner controls (edit/delete/move)
  // sit on negative offsets that poke above the card's own top edge on
  // hover/focus, so this needs enough clearance to not collide with them.
  <div className={`${warning.className} load-chip--bar mb-4`} title={warning.detail} aria-label={warning.label}>
    <span>{warning.word}</span><b>{warning.amount}</b>
  </div>
);

const getSemesterMcs = (semester: StudentSemester): number =>
  semester.modules.reduce((sum, module) => sum + module.mcs, 0);

const getProjectedSemesterMcs = (semester: StudentSemester, module: PlacedModule): number =>
  semester.modules
    .filter((existingModule) => existingModule.code !== module.code)
    .reduce((sum, existingModule) => sum + existingModule.mcs, module.mcs);

const canPlaceModule = (semester: StudentSemester, module: PlacedModule): boolean =>
  semester.year !== 1 || semester.sem !== 1 || getProjectedSemesterMcs(semester, module) <= YEAR_ONE_MAX_MCS;

const getLoadWarning = (year: number, sem: number, totalMcs: number): LoadWarning | null => {
  if (sem === 3 || sem === 4) return null; // special terms have no normal load
  if (year === 1 && sem === 1 && totalMcs > YEAR_ONE_MAX_MCS) {
    return { word: 'Y1S1 cap', amount: `+${totalMcs - YEAR_ONE_MAX_MCS}`, label: `Y1S1 cap +${totalMcs - YEAR_ONE_MAX_MCS}`, detail: `Max ${YEAR_ONE_MAX_MCS} AU in Y1S1`, className: 'load-chip load-chip--cap' };
  }

  if (totalMcs > OVERLOAD_MCS) {
    return { word: 'Overload', amount: `+${totalMcs - OVERLOAD_MCS}`, label: `Overload +${totalMcs - OVERLOAD_MCS}`, detail: `${totalMcs - OVERLOAD_MCS} AU above ${OVERLOAD_MCS}`, className: 'load-chip load-chip--over' };
  }

  if ((sem === 1 || sem === 2) && totalMcs > 0 && totalMcs < UNDERLOAD_MCS) {
    return { word: 'Underload', amount: `−${UNDERLOAD_MCS - totalMcs}`, label: `Underload −${UNDERLOAD_MCS - totalMcs}`, detail: `${UNDERLOAD_MCS - totalMcs} AU below ${UNDERLOAD_MCS}`, className: 'load-chip load-chip--under' };
  }

  return null;
};

/** Orange rule after a year. Its + adds that year's special terms; the last
 * rule, after the final year, can also add the next semester (Y5S1, Y5S2 …). */
const YearDivider = ({ prev, next, options, onAdd, orientation, last = false, addSemester = null }: {
  prev: number;
  next: number | null;
  options: { year: number; sem: number }[];
  onAdd: (year: number, sem: number) => void;
  orientation: 'vertical' | 'horizontal';
  last?: boolean;
  addSemester?: { year: number; sem: number } | null;
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const enabled = options.length > 0 || Boolean(addSemester);
  const what = addSemester ? `a Y${prev} special term or a semester` : `a Y${prev} special term`;
  return (
    <div ref={ref} className={`year-div year-div--${orientation}${last ? ' year-div--last' : ''}`} role="separator"
      aria-label={next ? `Between Y${prev} and Y${next}` : `After Y${prev}`}>
      <span className="year-div__line" aria-hidden="true" />
      {enabled && <div className="year-div__hub">
        <button
          type="button"
          className="year-div__plus"
          onClick={() => setOpen((o) => !o)}
          disabled={!enabled}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={enabled ? `Add ${what}` : `Y${prev} already has special terms 1 and 2`}
          title={enabled ? `Add ${what}` : `Y${prev} already has special terms 1 and 2`}
        >
          +
        </button>
        {open && (
          <div className="year-div__menu" role="menu">
            {options.length > 0 && <span className="year-div__menu-title">Add special term</span>}
            {options.map((o) => (
              <button key={`${o.year}-${o.sem}`} type="button" role="menuitem"
                onClick={() => { onAdd(o.year, o.sem); setOpen(false); }}>
                <b>{semesterLabel(o.year, o.sem)}</b>
              </button>
            ))}
            {addSemester && (
              <>
                <span className="year-div__menu-title">Add semester</span>
                <button type="button" role="menuitem" onClick={() => { onAdd(addSemester.year, addSemester.sem); setOpen(false); }}>
                  <b>{semesterLabel(addSemester.year, addSemester.sem)}</b>
                </button>
              </>
            )}
          </div>
        )}
      </div>}
    </div>
  );
};

/** Special terms and semesters past Y4 can be taken out again: a black button at the foot of the term. */
const RemoveTermButton = ({ semester, onDelete }: { semester: StudentSemester; onDelete?: (year: number, sem: number) => void }) => {
  const [asking, setAsking] = useState(false);
  if (!onDelete || !(semester.sem === 3 || semester.sem === 4 || semester.year > 4)) return null;
  const label = semesterLabel(semester.year, semester.sem);
  const n = semester.modules.length;
  return (<>
    <button
      type="button"
      className="term-remove"
      onClick={() => (n === 0 ? onDelete(semester.year, semester.sem) : setAsking(true))}
      aria-label={`Remove ${label}`}
      title={`Remove ${label}`}
    >
      <XIcon />
    </button>
    {asking && (
      <Dialog size="sm" title={`Remove ${label}?`} onClose={() => setAsking(false)}
        actions={[{ label: 'Cancel', onClick: () => setAsking(false), variant: 'secondary' }, { label: 'Remove', onClick: () => { setAsking(false); onDelete(semester.year, semester.sem); }, variant: 'primary' }]}>
        <p className="text-sm leading-relaxed text-muted">Its {n} module{n === 1 ? '' : 's'} go with it.</p>
      </Dialog>
    )}
  </>
  );
};
