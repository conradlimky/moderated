import { useState } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { Major, WaivedModule } from '@shared/types';
import { PlusIcon, XIcon, EditIcon } from './Icons';
import { FOCUS_RING } from '../lib/colors';
import { CourseDetailModal } from './CourseDetailModal';
import { AddCourseDialog, EditCourseDialog, WAIVED, type EditResult } from './CourseDialogs';
import { EmptyHint } from './EmptyHint';
import { useMediaQuery } from '../hooks/useMediaQuery';

type OnEdit = (oldCode: string, updates: WaivedModule) => EditResult;
type MoveTarget = { year: number; sem: number; label: string };
type OnMove = (year: number, sem: number, module: WaivedModule) => void;

/** A waived course block: same remove / details / edit controls as a planned course. */
const WaivedCard = ({ module, major, onDelete, onEdit, onMove, moveTargets = [], compact = false }: {
  module: WaivedModule; major: Major; onDelete: (code: string) => void; onEdit?: OnEdit;
  onMove?: OnMove; moveTargets?: MoveTarget[]; compact?: boolean;
}) => {
  // waived courses drag into a semester like any other course
  const { setNodeRef, listeners, attributes, transform, isDragging } = useDraggable({
    id: `waived:${module.code}`,
    data: { module, fromYear: 0, fromSem: 0 },
  });
  const category = major.categories.find((cat) => cat.id === module.categoryId);
  const isTouch = useMediaQuery('(hover: none), (pointer: coarse)');
  const [touchControls, setTouchControls] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [editing, setEditing] = useState(false);
  const controls = isTouch
    ? (touchControls ? 'opacity-100' : 'opacity-0 pointer-events-none group-has-[:focus-visible]:opacity-100 group-has-[:focus-visible]:pointer-events-auto')
    : 'opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 transition-opacity duration-150';
  const btn = `absolute z-40 flex h-6 w-6 items-center justify-center rounded-full bg-ink/75 text-canvas hover:bg-ink ${controls} ${FOCUS_RING}`;
  const destinations = [{ value: WAIVED, label: 'Waived' }, ...(onMove ? moveTargets.map((t) => ({ value: `${t.year}:${t.sem}`, label: t.label })) : [])];
  const save = (next: WaivedModule, destination: string): EditResult => {
    if (!onEdit) return { ok: true };
    const result = onEdit(module.code, next);
    if (result.ok && destination !== WAIVED && onMove) {
      const [year, sem] = destination.split(':').map(Number);
      onMove(year, sem, next);
    }
    return result;
  };

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      className={`relative group rounded-xl p-2.5 cursor-grab active:cursor-grabbing select-none ${compact ? 'flex-shrink-0 w-[155px]' : ''}`}
      style={{
        // waived: a paler, dashed block, since it adds no units
        backgroundColor: `color-mix(in srgb, ${category?.color ?? '#c8d2f6'} 45%, #ffffff)`,
        border: '1.5px dashed rgb(var(--ink) / .45)',
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        opacity: isDragging ? 0.35 : 1,
        touchAction: 'pan-y',
      }}
      onClick={() => { if (isTouch) setTouchControls((open) => !open); }}
    >
      <span className="font-mono text-xs font-bold text-ink leading-tight">{module.code}</span>
      <p className="text-[10px] sm:text-[11px] text-ink/75 leading-tight mt-0.5 line-clamp-2">{module.name}</p>
      <div className="flex items-center justify-between gap-1 mt-1 font-mono text-[9px] sm:text-[10px]">
        <span className="text-ink/80 font-semibold">Waived</span>
        {category && <span className="truncate max-w-[68px] text-[9px] text-ink/70 font-sans font-medium">{category.label}</span>}
      </div>
      <button type="button" className={`${btn} top-1 right-1`} aria-label={`Remove waived ${module.code}`} onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); onDelete(module.code); }}>
        <XIcon className="h-3 w-3" />
      </button>
      <button type="button" className={`${btn} top-1 right-8 text-[11px] font-serif italic`} aria-label={`Details for ${module.code}`} title="Module details" onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); setShowDetail(true); }}>
        i
      </button>
      {onEdit && (
        <button type="button" className={`${btn} bottom-1 right-1`} aria-label={`Edit ${module.code}`} title="Edit module" onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); setEditing(true); }}>
          <EditIcon className="h-3 w-3" />
        </button>
      )}
      {showDetail && (
        <CourseDetailModal module={module} major={major} onClose={() => setShowDetail(false)} />
      )}
      {editing && (
        <EditCourseDialog module={module} major={major} destinations={destinations} current={WAIVED}
          onSave={save} onClose={() => setEditing(false)} />
      )}
    </div>
  );
};

interface Props {
  major: Major;
  waivedModules: WaivedModule[];
  onAdd: (module: WaivedModule) => void;
  onDelete: (code: string) => void;
  onEdit?: OnEdit;
  onMove?: OnMove;
  moveTargets?: MoveTarget[];
  layout?: 'columns' | 'rows';
}

/** The Waived area: courses that count without being read here (exemptions, bridging courses,
 * college or double-degree waivers). Planned courses can be dropped on it to waive them. */
export const WaivedCourses = ({ major, waivedModules, onAdd, onDelete, onEdit, onMove, moveTargets, layout = 'columns' }: Props) => {
  const { setNodeRef, isOver } = useDroppable({ id: 'waived', data: { type: 'waived' } });
  const [isAdding, setIsAdding] = useState(false);
  const rows = layout === 'rows';
  return (
    <div ref={setNodeRef}
      className={`waived-col flex flex-col rounded-2xl p-2.5 w-full${rows ? '' : ' flex-1 min-w-[160px] h-full min-h-full'}${isOver ? ' is-over' : ''}`}>
      <div className={`flex items-center justify-between px-1 ${rows ? 'mb-2' : 'mb-3'}`}>
        <span className="dymo-col">Waived</span>
        <button type="button" onClick={() => setIsAdding((open) => !open)} aria-expanded={isAdding}
          className="flex h-6 w-6 items-center justify-center rounded-full bg-ink/75 text-canvas transition-colors hover:bg-ink"
          aria-label={isAdding ? 'Close waived module search' : 'Add waived module'}>
          {isAdding ? <XIcon /> : <PlusIcon />}
        </button>
      </div>
      {isAdding && (
        <AddCourseDialog title="Add a waived module" major={major} onClose={() => setIsAdding(false)}
          onAdd={(module) => { onAdd(module); setIsAdding(false); return null; }} />
      )}
      <div className={rows ? 'flex gap-2 overflow-x-auto pb-1 scrollbar-none items-stretch min-h-[75px]' : 'flex flex-col gap-2 flex-1'}>
        {waivedModules.map((module) => (
          <WaivedCard key={module.code} module={module} major={major} onDelete={onDelete} onEdit={onEdit} onMove={onMove} moveTargets={moveTargets} compact={rows} />
        ))}
        {waivedModules.length === 0 && <EmptyHint layout={layout}>No waived modules. Tap + to add one.</EmptyHint>}
      </div>
    </div>
  );
};
