import { useId, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useModalFocus } from '../hooks/useModalFocus';
import { XIcon } from './Icons';

interface DialogAction {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'danger' | 'secondary';
}

const WIDTH = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' } as const;
const buttonClass = (variant: DialogAction['variant'] = 'secondary') =>
  variant === 'primary' ? 'bg-ink text-canvas hover:bg-ink/90' : variant === 'danger' ? 'bg-red-100 text-red-800 hover:bg-red-200' : 'bg-ink/10 text-ink/70 hover:bg-ink/15';

/** Every dialog in the planner: drawn above the page, closed by ✕, Escape or a click outside,
 * keeps keyboard focus inside while open and returns it after. Pointer events stop here, so a
 * dialog opened from a course card never starts a drag or a hover card underneath. */
export const Dialog = ({ title, subtitle, header, onClose, children, actions, size = 'md', skipRestoreRef }: {
  title: ReactNode;
  subtitle?: ReactNode;
  /** extra content under the title (badges) */
  header?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
  /** buttons along the bottom */
  actions?: DialogAction[];
  size?: keyof typeof WIDTH;
  /** set to a function that, called before closing, leaves focus where the next screen puts it */
  skipRestoreRef?: MutableRefObject<(() => void) | null>;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // the tab on show when it opened (fixed then, so switching tabs hides it with its tab)
  const [host] = useState(() => (typeof document === 'undefined' ? null : document.querySelector('section.pane:not([hidden])') ?? document.body));
  const { skipRestore } = useModalFocus({ active: true, modal: true, containerRef: ref, onClose });
  if (skipRestoreRef) skipRestoreRef.current = skipRestore;
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  const dialog = (
    <div className="fixed inset-x-0 bottom-0 top-[var(--bar,0px)] z-[100] flex items-start justify-center overflow-y-auto bg-ink/35 p-4 sm:p-8"
      onPointerDown={stop} onMouseEnter={stop} onMouseMove={stop}
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className={`my-auto w-full ${WIDTH[size]} rounded-3xl bg-canvas p-5 text-ink shadow-soft focus:outline-none`}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="break-words text-base font-semibold leading-snug">{title}</h2>
            {subtitle && <p className="mt-0.5 break-words text-sm text-muted">{subtitle}</p>}
            {header}
          </div>
          <button type="button" onClick={onClose} aria-label="Close dialog"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-ink/10"><XIcon className="h-4 w-4" /></button>
        </div>
        {children}
        {actions && actions.length > 0 && (
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {actions.map((a) => (
              <button key={a.label} type="button" onClick={a.onClick}
                className={`rounded-2xl px-4 py-2 text-sm font-medium transition-colors ${buttonClass(a.variant)}`}>{a.label}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
  // A dialog belongs to the tab it was opened in (as when each app had its own frame): it covers
  // that tab below the tab bar and hides with it. Rendered in place where there is no page (tests).
  return host ? createPortal(dialog, host) : dialog;
};
