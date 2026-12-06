import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { Major, PlacedModule } from '@shared/types';
import { missingPrereqs } from '../lib/prereqs';
import { XIcon, EditIcon } from './Icons';
import { CourseDetailModal } from './CourseDetailModal';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { EditCourseDialog, WAIVED, type EditResult, type UpdateModule } from './CourseDialogs';
import { type CourseSharingProps } from './CourseSharingBadge';
import { FOCUS_RING } from '../lib/colors';

interface Props extends CourseSharingProps {
  module: PlacedModule;
  major: Major;
  completedCodes: string[];
  fromYear: number;
  fromSem: number;
  onDelete: (code: string, year?: number, sem?: number) => void;
  onEditModule?: UpdateModule;
  isOverlay?: boolean;
  moveTargets?: { year: number; sem: number; label: string }[];
  /** move the course to Waived (from the edit dialog) */
  onWaive?: (module: PlacedModule) => void;
  highlightMode?: 'self' | 'upstream' | 'downstream';
  isSelected?: boolean;
  onSelectModule?: (code: string) => void;
  onHoverModule?: (code: string | null) => void;
  allPlacedModules?: { code: string; year: number; sem: number }[];
}

export const ModuleCard = ({
  module,
  major,
  completedCodes,
  fromYear,
  fromSem,
  onDelete,
  onEditModule,
  isOverlay = false,
  moveTargets = [],
  onWaive,
  highlightMode,
  isSelected = false,
  onSelectModule,
  onHoverModule,
  allPlacedModules = [],
  allocation,
  onManageProgramme,
  doubleCount,
}: Props) => {
  const dc = doubleCount?.courses.get(module.code);
  const { setNodeRef: setDraggableNodeRef, listeners, attributes, transform, isDragging } = useDraggable({
    // a course can sit in several semesters (NEP2001A), so the id names the placement
    id: `${module.code}@${fromYear}-${fromSem}`,
    data: { module, fromYear, fromSem },
    disabled: isOverlay,
  });
  const { setNodeRef: setDroppableNodeRef, isOver: isDropTarget } = useDroppable({
    id: `module-${fromYear}-${fromSem}-${module.code}`,
    data: { type: 'module-card', year: fromYear, sem: fromSem, moduleCode: module.code },
    disabled: isOverlay,
  });

  const completedStr = completedCodes.join(',');
  // what this course still needs before it (see prereqs.ts: the same rule the sample plan uses)
  const prereqWarning = useMemo(() => (isOverlay ? null : missingPrereqs(module.code, completedCodes)),
    [module.code, completedStr, isOverlay]); // eslint-disable-line react-hooks/exhaustive-deps
  const [showTooltip, setShowTooltip] = useState(false);

  const [showDetail, setShowDetail] = useState(false);
  const [editing, setEditing] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const isTouch = useMediaQuery('(hover: none), (pointer: coarse)');
  const [touchControls, setTouchControls] = useState(false);


  useEffect(() => {
    if (showDetail || editing || isDragging) {
      setShowTooltip(false);
    }
  }, [showDetail, editing, isDragging]);

  const category = major.categories.find((c) => c.id === module.categoryId);

  const openEditor = () => setEditing(true);

  const handleDeleteClick = () => {
    onDelete(module.code, fromYear, fromSem);
  };

  // where the course can go from here: any semester, or Waived
  const here = `${fromYear}:${fromSem}`;
  const destinations = [...moveTargets.map((t) => ({ value: `${t.year}:${t.sem}`, label: t.label })), ...(onWaive ? [{ value: WAIVED, label: 'Waived' }] : [])];
  const saveEdit = (next: PlacedModule, destination: string): EditResult => {
    if (!onEditModule) return { ok: true };
    if (destination === WAIVED) {
      const result = onEditModule(module.code, next);
      if (result.ok) onWaive?.(next);
      return result;
    }
    const [year, sem] = destination.split(':').map(Number);
    return onEditModule(module.code, next, destination !== here ? { year, sem } : undefined);
  };

  let outlineStyle = 'none';
  if (highlightMode === 'self' || highlightMode === 'upstream' || isSelected) {
    outlineStyle = '2px solid rgb(20,20,19)';
  } else if (highlightMode === 'downstream') {
    outlineStyle = '2px dashed rgb(90,89,86)';
  } else if (prereqWarning) {
    outlineStyle = '2px dashed rgb(var(--pin))';
  }

  const opacityStyle = isDragging ? 0.35 : 1;

  const style: React.CSSProperties = {
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    opacity: opacityStyle,
    backgroundColor: category?.color ?? '#c8d2f6',
    outline: outlineStyle,
    outlineOffset: '-2px',
    boxShadow: isSelected ? '0 0 0 1px rgb(20,20,19), 0 4px 12px rgb(var(--ink) / 0.14)' : undefined,
    // Allow vertical scrolling over the card on touch; press-hold still triggers drag.
    touchAction: 'pan-y',
    transition: 'opacity 150ms ease, outline 150ms ease, box-shadow 150ms ease',
  };

  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number } | null>(null);

  // group-focus-within keeps controls reachable by keyboard (tabbing into the card),
  // not just mouse hover.
  const controlVisibility =
    isTouch
      ? (touchControls ? 'opacity-100' : 'opacity-0 pointer-events-none group-has-[:focus-visible]:opacity-100 group-has-[:focus-visible]:pointer-events-auto')
      : 'opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 transition-opacity duration-150';
  const showInsertBar = isDropTarget && !isDragging && !isOverlay;

  return (
    <div
      ref={(node) => {
        setDraggableNodeRef(node);
        setDroppableNodeRef(node);
        (cardRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
      }}
      style={style}
      data-code={module.code}
      className="relative group rounded-xl p-2.5 select-none hover:z-50 focus-within:z-50"
      onClick={() => {
        if (isDragging || isOverlay) return;
        if (isTouch) setTouchControls(open => !open);
        onSelectModule?.(module.code);
      }}
      onMouseEnter={() => {
        if (showDetail || editing || isTouch) return;
        onHoverModule?.(module.code);
        const rect = cardRef.current?.getBoundingClientRect();
        if (rect) {
          const spaceBelow = window.innerHeight - rect.bottom;
          const placeAbove = spaceBelow < 120 && rect.top > 120;
          const top = placeAbove
            ? Math.max(8, rect.top - 110)
            : Math.min(window.innerHeight - 115, rect.bottom + 4);
          const left = Math.max(12, Math.min(rect.left, window.innerWidth - 204));
          setTooltipPos({ left, top });
          setShowTooltip(true);
        }
      }}
      onMouseLeave={() => {
        onHoverModule?.(null);
        setShowTooltip(false);
      }}
    >
      {showInsertBar && (
        <div className="pointer-events-none absolute -top-1.5 left-2 right-2 z-40 h-1 rounded-full bg-ink shadow-soft" />
      )}

      {/* Drag handle area */}
      <div
        {...listeners}
        {...attributes}
        className="cursor-grab active:cursor-grabbing"
        style={{ userSelect: 'none' }}

      >
        <div className="flex items-start justify-between gap-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-mono text-xs font-bold text-ink leading-tight">{module.code}</span>
            {highlightMode === 'upstream' && (
              <span className="rounded bg-ink text-canvas text-[8px] font-mono font-bold px-1.5 py-0.5 tracking-tight">PREREQ</span>
            )}
            {highlightMode === 'downstream' && (
              <span className="rounded bg-canvas border border-ink/30 text-ink text-[8px] font-mono font-bold px-1.5 py-0.5 tracking-tight">UNLOCKS</span>
            )}
          </div>
          {dc && !isOverlay && (
            <button
              type="button"
              role="switch"
              aria-checked={!module.noDoubleCount}
              className={`dc-chip${dc.counted ? ' counted' : ''}`}
              title={module.noDoubleCount
                ? `Counts once. Switch on to count towards ${dc.with.join(' and ')} too.`
                : `Counts towards both your degree and ${dc.with.join(' and ')}. Switch off to count it once.`}
              aria-label={`Count ${module.code} towards both your degree and ${dc.with.join(' and ')}`}
              onClick={(e) => { e.stopPropagation(); setShowTooltip(false); doubleCount?.onToggle(module.code); }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <span className="dc-chip__track"><b aria-hidden="true">DBL</b><span /></span>
            </button>
          )}
        </div>
        <p className="text-[10px] sm:text-[11px] text-ink/75 leading-tight mt-0.5 line-clamp-2">{module.name}</p>
        <div className="flex items-center justify-between gap-1 mt-1 font-mono text-[9px] sm:text-[10px]">
          <div className="flex shrink-0 items-center gap-1">
            <span className="text-ink/80 font-semibold">{module.mcs} AU</span>
          </div>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
            {category && (
              <span className="truncate max-w-[68px] text-[9px] text-ink/70 font-sans font-medium">{category.label}</span>
            )}
          </div>
        </div>
      </div>

      {/* Portalled editor stays outside the grid layout and drag interaction. */}
      {!isOverlay && onEditModule && editing && (
        <EditCourseDialog module={module} major={major} destinations={destinations} current={here}
          onSave={saveEdit} onClose={() => setEditing(false)} />
      )}

      {/* Delete button */}
      {!isOverlay && (
        <button
          className={`absolute z-40 top-1 ${dc ? 'right-[46px]' : 'right-1'} flex h-6 w-6 items-center justify-center rounded-full bg-ink/75 text-canvas hover:bg-ink ${controlVisibility} transition-colors ${FOCUS_RING}`}
          onClick={(e) => { e.stopPropagation(); handleDeleteClick(); }}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label={`Remove ${module.code}`}
        >
          <XIcon className="h-3 w-3" />
        </button>
      )}


      {/* Details button */}
      {!isOverlay && (
        <button
          className={`absolute z-40 top-1 ${dc ? 'right-[74px]' : 'right-8'} flex h-6 w-6 items-center justify-center rounded-full bg-ink/75 text-[11px] font-serif italic text-canvas hover:bg-ink ${controlVisibility} transition-colors ${FOCUS_RING}`}
          onClick={(e) => {
            e.stopPropagation();
            setShowTooltip(false);
            onHoverModule?.(null);
            setShowDetail(true);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label={`Details for ${module.code}`}
          title="Course details"
        >
          i
        </button>
      )}

      {/* Hover tooltip — fixed viewport positioning portalled to body to render above all cards */}
      {showTooltip &&
        tooltipPos &&
        !isDragging &&
        !isOverlay &&
        !showDetail &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{ position: 'fixed', left: `${tooltipPos.left}px`, top: `${tooltipPos.top}px` }}
            className="z-[9999] w-48 rounded-xl bg-ink/85 backdrop-blur-md border border-canvas/15 text-canvas p-2.5 text-[10px] shadow-2xl pointer-events-none"
          >
            <div className="font-bold font-mono text-[11px] leading-none">{module.code}</div>
            <div className="mt-1 text-canvas/85 leading-tight line-clamp-2">{module.name}</div>
            <div className="mt-1 text-[9px] text-canvas/50">
              {module.mcs} AU · {category?.label ?? module.categoryId}
            </div>
            {prereqWarning && (
              <div className="mt-1 pt-1 border-t border-canvas/10" style={{ color: 'rgb(var(--pin-l))' }}>
                <span className="uppercase text-[8px] tracking-wide block mb-0.5">Missing prereqs</span>
                <span className="text-[9px] leading-tight block">{prereqWarning}</span>
              </div>
            )}
            <div className="mt-1 pt-1 border-t border-canvas/10 text-[8px] text-canvas/40">Click ⓘ for full details</div>
          </div>,
          document.body,
        )}

      {/* Course details */}
      {showDetail && (
        <CourseDetailModal
          module={module}
          major={major}
          completedCodes={completedCodes}
          currentSem={fromSem}
          currentYear={fromYear}
          allPlacedModules={allPlacedModules}
          onClose={() => setShowDetail(false)}
        />
      )}

      {!isOverlay && onEditModule && (
        <button type="button" onClick={e => { e.stopPropagation(); openEditor(); }} onPointerDown={e => e.stopPropagation()}
          className={`absolute z-40 bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-ink/75 text-canvas hover:bg-ink ${controlVisibility} ${FOCUS_RING}`}
          aria-label={`Edit ${module.code}`} title="Edit module">
          <EditIcon className="h-3 w-3" />
        </button>
      )}
    </div>
  );
};
