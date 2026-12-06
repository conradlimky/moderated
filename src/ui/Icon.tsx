/** The one icon set. Every icon is drawn on the same grid with the same stroke, in currentColor,
 * so it takes the colour and size of the text around it (1em square unless a class says otherwise). */
const PATHS = {
  plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
  x: <><path d="M18 6 6 18" /><path d="m6 6 12 12" /></>,
  edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" /></>,
  search: <><circle cx="10" cy="10" r="7" /><path d="m15.5 15.5 6 6" /></>,
  chevron: <path d="m6 9 6 6 6-6" />,
  check: <path d="M4 12.5 9.5 18 20 6" />,
  lock: <><rect x="4.5" y="10.5" width="15" height="10" rx="1.5" /><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" /></>,
  unlock: <><rect x="4.5" y="10.5" width="15" height="10" rx="1.5" /><path d="M8 10.5V7a4 4 0 0 1 7.7-1.5" /></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  'eye-off': <><path d="M3 3l18 18" /><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.1 4" /><path d="M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 5.4-1.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>,
  download: <><path d="M12 4v11" /><path d="m7 10.5 5 5 5-5" /><path d="M4.5 20h15" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="1.5" /><path d="M3.5 10h17" /><path d="M8 3v4M16 3v4" /></>,
  wand: <><path d="m4 20 11-11" /><path d="m13 7 4 4" /><path d="M18 3v4M16 5h4M20 11v3M18.5 12.5h3" /></>,
  link: <><path d="M10 13.5a4.5 4.5 0 0 0 6.4.4l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.6 1.6" /><path d="M14 10.5a4.5 4.5 0 0 0-6.4-.4l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.6-1.6" /></>,
  share: <><circle cx="18" cy="5.5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="18.5" r="2.5" /><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1" /></>,
  'file-down': <><path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8Z" /><path d="M14 3v5h5" /><path d="M12 11v6.5" /><path d="m9 14.5 3 3 3-3" /></>,
  'file-up': <><path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8Z" /><path d="M14 3v5h5" /><path d="M12 17.5V11" /><path d="m9 14 3-3 3 3" /></>,
  filter: <path d="M3.5 5h17l-6.5 7.5v6l-4 2v-8Z" />,
  warn: <><path d="M12 3.5 22 20.5H2Z" /><path d="M12 10v4.5" /><path d="M12 17.6v.1" /></>,
} as const;

export type IconName = keyof typeof PATHS;

/** Thicker strokes read better on the small marks (plus, x, check, chevron). */
const BOLD: ReadonlySet<IconName> = new Set(['plus', 'x', 'check', 'chevron']);

export const Icon = ({ name, className = 'h-[1em] w-[1em]', title }: { name: IconName; className?: string; title?: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={BOLD.has(name) ? 2.5 : 2} strokeLinecap="round"
    strokeLinejoin="round" className={className} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
    {title && <title>{title}</title>}
    {PATHS[name]}
  </svg>
);
