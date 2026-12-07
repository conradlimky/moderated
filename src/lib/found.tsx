import type { CSSProperties } from 'react';

import { FONTS, hash } from '@shared/common';

// Cut-paper letters, the display type used across the Moderated site (legacy common.js found()).
/** The letter styles for a light ground: every letter on a tile, never bare white (`n`), which a white card would hide. */
export const ON_PAPER = ['w', 'o', 'k', 'o', 'w', 'k'];
export const Found = ({ text, salt = '', scr = ['w', 'o', 'k', 'n', 'w', 'k'] }: { text: string; salt?: string; scr?: string[] }) => (
  <>
    {[...text].map((ch, i) => {
      if (ch === ' ') return <span key={i} style={{ display: 'inline-block', width: '.28em' }} />;
      const h = hash(`${salt}|${i}|${ch}`);
      // a light ground (no bare white letters asked for) takes an ink full stop
      if (ch === '.') return <span key={i} className={`fl dot${scr.includes('n') ? '' : ' ink'}`}>.</span>;
      const f = FONTS[h % FONTS.length], sc = scr[(h >>> 4) % scr.length];
      const rot = (((h >>> 8) % 11) - 5) * 0.4, dy = (((h >>> 12) % 3) - 1) * 0.6;
      const c = [(h >>> 14) % 6, (h >>> 17) % 7, (h >>> 20) % 6, (h >>> 23) % 7];
      const style: CSSProperties = {
        fontFamily: f,
        fontWeight: f.includes('Plex') ? 600 : 400,
        transform: `rotate(${rot}deg) translateY(${dy}px)`,
        clipPath: sc === 'n' ? undefined : `polygon(${c[0]}% 0,100% ${c[1]}%,${100 - c[2]}% 100%,0 ${100 - c[3]}%)`,
      };
      return <span key={i} className={`fl ${sc}`} style={style}>{ch}</span>;
    })}
  </>
);

/** A strip of ruler ticks, one per 4 units; filled ticks are units already placed. */
export const Ticks = ({ value, target }: { value: number; target: number }) => {
  const n = Math.max(1, Math.min(48, Math.ceil(target / 4)));
  const on = Math.min(n, Math.floor(value / 4 + 1e-9));
  return (
    <div className="ticks" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} className={`${i < on ? 'on' : ''} ${(i + 1) % 5 === 0 ? 'maj' : ''}`} />
      ))}
    </div>
  );
};
