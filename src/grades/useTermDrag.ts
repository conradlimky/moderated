import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { GradesState } from '../lib/grades/types';

/** Where a dragged mod row can land: a year tab, a semester button, before another row, or the
 * term's list. */
export interface DropTarget { kind: 'ay' | 'sem' | 'row' | 'list'; v?: string | number }

const targetAt = (root: HTMLElement | null, x: number, y: number): DropTarget | null => {
  const el = document.elementFromPoint(x, y);
  if (!el || !root || !root.contains(el)) return null;
  const ay = el.closest<HTMLElement>('.aytabs button[data-v]');
  if (ay) return { kind: 'ay', v: ay.dataset.v };
  const sem = el.closest<HTMLElement>('.seg button[data-v]');
  if (sem) return { kind: 'sem', v: +sem.dataset.v! };
  const row = el.closest<HTMLElement>('.mods .mod[data-id]');
  if (row) return { kind: 'row', v: row.dataset.id };
  if (el.closest('.mods')) return { kind: 'list' };
  return null;
};
const keyOf = (t: DropTarget | null) => (t ? `${t.kind}:${t.v ?? ''}` : null);

/** Drag a mod row onto a year tab or a semester button to move it there; hovering a tab for a
 * moment opens that term, so the row can also be dropped among its mods (reorder). Mouse drags
 * start after a few pixels; touch drags start after a short press. As in the legacy page. */
export const useTermDrag = (root: React.RefObject<HTMLElement | null>, update: (fn: (S: GradesState) => void) => void,
  modsOf: () => GradesState['mods']) => {
  const [dragId, setDragId] = useState<string | null>(null);
  const [hot, setHot] = useState<DropTarget | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const D = useRef({ id: null as string | null, pointer: null as number | null, startX: 0, startY: 0, rowId: '', active: false,
    pressTimer: 0 as ReturnType<typeof setTimeout> | 0, hotTimer: 0 as ReturnType<typeof setTimeout> | 0, hot: null as string | null, justDropped: false });
  const [label, setLabel] = useState('');

  const moveGhost = (x: number, y: number) => {
    if (ghost.current) { ghost.current.style.left = x + 12 + 'px'; ghost.current.style.top = y + 12 + 'px'; }
  };
  const clearHot = () => { clearTimeout(D.current.hotTimer); D.current.hot = null; setHot(null); };
  const start = useCallback((id: string, x: number, y: number) => {
    const m = modsOf().find((q) => q.id === id);
    if (!m) return;
    Object.assign(D.current, { active: true, id });
    setDragId(id);
    setLabel(`${m.code}${m.title ? ' · ' + m.title : ''}`);
    requestAnimationFrame(() => moveGhost(x, y));
    document.body.classList.add('is-dragging');
  }, [modsOf]);
  const end = useCallback(() => {
    const d = D.current;
    clearTimeout(d.pressTimer); clearHot();
    document.body.classList.remove('is-dragging');
    if (d.active) { d.justDropped = true; setTimeout(() => { d.justDropped = false; }, 50); }
    Object.assign(d, { id: null, active: false, pointer: null, hot: null });
    setDragId(null);
  }, []);
  const over = (x: number, y: number) => {
    moveGhost(x, y);
    const t = targetAt(root.current, x, y), key = keyOf(t);
    if (key === D.current.hot) return;
    clearHot(); D.current.hot = key;
    if (!t) return;
    setHot(t);
    if (t.kind === 'ay' || t.kind === 'sem') {
      // linger to open that term, so the mod can be dropped into its list
      D.current.hotTimer = setTimeout(() => {
        update((S) => { S.term = t.kind === 'ay' ? { ay: t.v as string, sem: S.term.sem } : { ay: S.term.ay, sem: t.v as number }; });
        D.current.hot = null; setHot(null);
      }, 550);
    }
  };
  const drop = (x: number, y: number) => {
    const t = targetAt(root.current, x, y), id = D.current.id;
    end();
    if (!id || !t) return;
    update((S) => {
      const m = S.mods.find((q) => q.id === id);
      if (!m) return;
      let ay = S.term.ay, sem = S.term.sem, before: string | null = null;
      if (t.kind === 'ay') ay = t.v as string;
      else if (t.kind === 'sem') sem = t.v as number;
      else if (t.kind === 'row') { if (t.v === m.id) return; before = t.v as string; }
      if (S.mods.some((q) => q.id !== m.id && q.code === m.code && q.ay === ay && +q.sem === +sem)) return;
      m.ay = ay; m.sem = +sem;
      if (before) { S.mods = S.mods.filter((q) => q.id !== m.id); const i = S.mods.findIndex((q) => q.id === before); S.mods.splice(i < 0 ? S.mods.length : i, 0, m); }
      S.term = { ay, sem: +sem };
    });
  };

  // pointer moves and releases are followed on the whole page, as a drag can leave the row
  const handlers = useRef({ over, drop, end, start });
  handlers.current = { over, drop, end, start };
  useEffect(() => {
    const d = D.current;
    const move = (e: PointerEvent) => {
      if (d.pointer !== e.pointerId) return;
      if (!d.active) {
        const far = Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 6;
        if (e.pointerType === 'touch') { if (far) { clearTimeout(d.pressTimer); d.pointer = null; } return; } // a swipe scrolls instead
        if (far) handlers.current.start(d.rowId, e.clientX, e.clientY); else return;
      }
      e.preventDefault(); handlers.current.over(e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => {
      if (d.pointer !== e.pointerId) return;
      if (d.active) handlers.current.drop(e.clientX, e.clientY); else { clearTimeout(d.pressTimer); d.pointer = null; }
    };
    const cancel = () => { if (d.active) handlers.current.end(); else { clearTimeout(d.pressTimer); d.pointer = null; } };
    const touch = (e: TouchEvent) => { if (d.active) e.preventDefault(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && d.active) handlers.current.end(); };
    // a click right after a drop is not a click on what lies under it
    const click = (e: MouseEvent) => { if (d.justDropped) { d.justDropped = false; e.preventDefault(); e.stopPropagation(); } };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('touchmove', touch, { passive: false });
    document.addEventListener('keydown', key);
    document.addEventListener('click', click, true);
    return () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('touchmove', touch);
      document.removeEventListener('keydown', key);
      document.removeEventListener('click', click, true);
      document.body.classList.remove('is-dragging');
    };
  }, []);

  /** Pointer-down on a mod row: interactive parts of the row never start a drag. */
  const onRowPointerDown = (e: RPointerEvent<HTMLElement>, id: string) => {
    if (e.button > 0 || (e.target as Element).closest('button,select,input,label,[data-stop]')) return;
    const d = D.current;
    Object.assign(d, { pointer: e.pointerId, startX: e.clientX, startY: e.clientY, rowId: id });
    if (e.pointerType === 'touch') {
      const pid = e.pointerId;
      d.pressTimer = setTimeout(() => {
        if (d.pointer === pid) { start(id, d.startX, d.startY); if (navigator.vibrate) navigator.vibrate(10); }
      }, 280);
    }
  };
  const hotClass = (t: DropTarget) => {
    if (!hot || hot.kind !== t.kind || hot.v !== t.v) return '';
    if (t.kind === 'row') return t.v !== dragId ? 'drop-before' : '';
    return 'drop-hot';
  };
  return { dragId, label, ghost, hotClass, onRowPointerDown };
};
