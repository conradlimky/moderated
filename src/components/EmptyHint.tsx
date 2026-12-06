import type { ReactNode } from 'react';

/** The note an empty semester or an empty Waived area shows. */
export const EmptyHint = ({ layout, children }: { layout: 'columns' | 'rows'; children: ReactNode }) => (layout === 'rows'
  ? <div className="flex items-center justify-center w-full py-3 text-center border border-dashed border-ink/15 rounded-xl"><p className="text-[10px] text-muted">{children}</p></div>
  : <p className="px-1 py-6 text-center text-[10px] leading-snug text-muted">{children}</p>);

