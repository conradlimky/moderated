import {
  DndContext, DragOverlay, MeasuringStrategy, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors,
  type CollisionDetection, type DragEndEvent, type DragOverEvent, type DragStartEvent, type Modifier,
} from '@dnd-kit/core';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { GradesState } from '../lib/grades/types';

/** Interactive parts of a mod row (switches, selects, buttons) never start a drag. */
const startsDrag = (e: Event) => !(e.target as Element).closest('button,select,input,label,[data-stop]');
class RowMouseSensor extends MouseSensor {
  static activators = [{ eventName: 'onMouseDown' as const, handler: ({ nativeEvent: e }: { nativeEvent: MouseEvent }) => e.button === 0 && startsDrag(e) }];
}
class RowTouchSensor extends TouchSensor {
  static activators = [{ eventName: 'onTouchStart' as const, handler: ({ nativeEvent: e }: { nativeEvent: TouchEvent }) => startsDrag(e) }];
}

/** Drop targets, in the order they win when the pointer is over more than one. */
const ORDER = ['ay', 'sem', 'row', 'list'];
const kindOf = (id: string | number) => String(id).split(':')[0];
const valueOf = (id: string | number) => String(id).slice(String(id).indexOf(':') + 1);
/** The target under the pointer, as the legacy page found it with elementFromPoint. */
const underPointer: CollisionDetection = (args) =>
  pointerWithin(args).sort((a, b) => ORDER.indexOf(kindOf(a.id)) - ORDER.indexOf(kindOf(b.id))).slice(0, 1);

const pointOf = (e: Event | null) => {
  if (!e) return { x: 0, y: 0 };
  if ('touches' in e && (e as TouchEvent).touches.length) { const t = (e as TouchEvent).touches[0]; return { x: t.clientX, y: t.clientY }; }
  return { x: (e as MouseEvent).clientX, y: (e as MouseEvent).clientY };
};
/** The ghost follows the pointer, 12px below and to the right of it. */
const atPointer: Modifier = ({ transform, activatorEvent, draggingNodeRect }) => {
  if (!draggingNodeRect) return transform;
  const p = pointOf(activatorEvent);
  return { ...transform, x: transform.x + p.x - draggingNodeRect.left + 12, y: transform.y + p.y - draggingNodeRect.top + 12 };
};

/** Drag a mod row onto a year tab or a semester button to move it there; hovering a tab for a
 * moment opens that term, so the row can also be dropped among its mods (before the row it is
 * dropped on). Mouse drags start after 6px; touch drags after a 280ms press. As in the legacy page. */
export const TermDrag = ({ update, label, children }: {
  update: (fn: (S: GradesState) => void) => void; label: (id: string) => string; children: ReactNode;
}) => {
  const sensors = useSensors(
    useSensor(RowMouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(RowTouchSensor, { activationConstraint: { delay: 280, tolerance: 6 } }),
  );
  const [active, setActive] = useState<string | null>(null);
  const hover = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stopHover = () => clearTimeout(hover.current);
  useEffect(() => () => { stopHover(); document.body.classList.remove('is-dragging'); }, []);

  const start = (e: DragStartEvent) => {
    setActive(valueOf(e.active.id));
    document.body.classList.add('is-dragging');
    if (e.activatorEvent.type.startsWith('touch') && navigator.vibrate) navigator.vibrate(10);
  };
  const over = (e: DragOverEvent) => {
    stopHover();
    const id = e.over?.id;
    if (id === undefined) return;
    const kind = kindOf(id), v = valueOf(id);
    // linger on a year or semester to open it, so the mod can be dropped into its list
    if (kind === 'ay' || kind === 'sem') hover.current = setTimeout(() => update((S) => {
      S.term = kind === 'ay' ? { ay: v, sem: S.term.sem } : { ay: S.term.ay, sem: +v };
    }), 550);
  };
  const end = () => { stopHover(); setActive(null); document.body.classList.remove('is-dragging'); };
  const drop = (e: DragEndEvent) => {
    end();
    const id = valueOf(e.active.id), target = e.over?.id;
    if (target === undefined) return;
    const kind = kindOf(target), v = valueOf(target);
    update((S) => {
      const m = S.mods.find((q) => q.id === id);
      if (!m) return;
      let ay = S.term.ay, sem = S.term.sem, before: string | null = null;
      if (kind === 'ay') ay = v;
      else if (kind === 'sem') sem = +v;
      else if (kind === 'row') { if (v === m.id) return; before = v; }
      if (S.mods.some((q) => q.id !== m.id && q.code === m.code && q.ay === ay && +q.sem === +sem)) return;
      m.ay = ay; m.sem = +sem;
      if (before) { S.mods = S.mods.filter((q) => q.id !== m.id); const i = S.mods.findIndex((q) => q.id === before); S.mods.splice(i < 0 ? S.mods.length : i, 0, m); }
      S.term = { ay, sem: +sem };
    });
  };
  return (
    <DndContext sensors={sensors} collisionDetection={underPointer} autoScroll={false}
      measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
      onDragStart={start} onDragOver={over} onDragEnd={drop} onDragCancel={end}>
      <DragActive.Provider value={active}>{children}</DragActive.Provider>
      <DragOverlay dropAnimation={null} modifiers={[atPointer]}>
        {active && <div className="drag-ghost" style={{ position: 'static' }}>{label(active)}</div>}
      </DragOverlay>
    </DndContext>
  );
};

const DragActive = createContext<string | null>(null);

/** A year tab, semester button or the term's list as a drop target: `drop-hot` while a mod is over it. */
export const useDropTarget = (kind: 'ay' | 'sem' | 'list', v: string | number = '') => {
  const { setNodeRef, isOver } = useDroppable({ id: `${kind}:${v}` });
  return { ref: setNodeRef, hot: isOver ? 'drop-hot' : '' };
};

/** A mod row: draggable, and a drop target that puts the dragged mod before it. */
export const useDragRow = (id: string) => {
  const active = useContext(DragActive);
  const drag = useDraggable({ id: `mod:${id}` });
  const drop = useDroppable({ id: `row:${id}` });
  return {
    ref: (n: HTMLElement | null) => { drag.setNodeRef(n); drop.setNodeRef(n); },
    listeners: drag.listeners, attributes: drag.attributes,
    cls: `${active === id ? 'dragging' : ''} ${drop.isOver && active !== id ? 'drop-before' : ''}`,
  };
};
