import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';

/** A drawing that fits the width of its box, redrawn when the box is resized. Clicks on an element
 * with data-act="open" call `onOpen` with its data-id. */
export const SvgBox = ({ id, draw, onOpen }: { id: string; draw: (width: number) => string; onOpen?: (id: string) => void }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    let t: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => setWidth(el.clientWidth), 120); });
    ro.observe(el);
    return () => { clearTimeout(t); ro.disconnect(); };
  }, []);
  const click = (e: MouseEvent) => {
    const t = (e.target as Element).closest('[data-act="open"]');
    if (t && onOpen) onOpen((t as HTMLElement).dataset.id!);
  };
  return <div ref={ref} className="svgbox" id={id} onClick={click} dangerouslySetInnerHTML={{ __html: width ? draw(width) : '' }} />;
};
