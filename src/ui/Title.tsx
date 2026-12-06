/** A tab's title block on the plotted sheet: the tab's name as one very wide word, set on the
 * orange datum line that rules the top of every tab; the tab's main controls stand at the line's
 * right end. */
import type { CSSProperties, ReactNode } from 'react';

/** A sheet's heading: a black title box at the sheet's top left corner, in the same wide capitals,
 * with an orange rule under it. `used` (0 to 1) shortens the rule to that share: the S/U sheet's
 * rule is as long as the allowance already spent. */
export const SheetHead = ({ children, className, used }: { children: ReactNode; className?: string; used?: number }) => (
  <div className={`svy-head${className ? ` ${className}` : ''}`} style={used === undefined ? undefined : ({ '--used': used } as CSSProperties)}>{children}</div>
);

export const Title = ({ word, className, children }: { word: string; className?: string; children?: ReactNode }) => (
  <div className={`svy-title${className ? ` ${className}` : ''}`}>
    <h1 className="svy-word">{word}</h1>
    {children && <div className="svy-side">{children}</div>}
  </div>
);
