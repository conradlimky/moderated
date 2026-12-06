/** Fills that tell categories apart in black, white and orange only: solid white, orange and its
 * tints, and the survey chart's hatching and stippling (tokens.css). A category keeps the same fill
 * wherever it is drawn: the fill is chosen from its colour in the degree data, so two categories
 * with different colours there get different fills here. */
const FILLS = [
  '#fff',
  'rgb(var(--pin) / .3)',
  'var(--hatch-o) #fff',
  'var(--dots-k) 0 0 / 7px 7px #fff',
  'var(--lines-k) #fff',
  'rgb(var(--pin) / .62)',
  'var(--dots-o) 0 0 / 7px 7px rgb(var(--pin) / .14)',
  'var(--hatch-k) rgb(var(--pin) / .26)',
  'var(--cross-o) #fff',
  'rgb(var(--ink) / .12)',
];
const hash = (s: string) => { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
/** The CSS `background` for a category's colour (any string). */
export const fillFor = (key: string | undefined): string => FILLS[key ? hash(key) % FILLS.length : 0];
/** The same fill as an inline style. */
export const swatch = (key: string | undefined) => ({ background: fillFor(key) });
