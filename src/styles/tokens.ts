/** The colours of src/styles/tokens.css for code that can't use CSS variables (canvas drawing). */
export type Token = 'felt' | 'felt-d' | 'felt-l' | 'pin' | 'pin-d' | 'pin-l' | 'ink' | 'muted' | 'line' | 'canvas' | 'paper' | 'tag' | 'ok' | 'bad';

/** A token as a colour string, read from the page's styles: `token('ink', .5)` → "rgb(16 19 29 / 0.5)". */
export const token = (name: Token, alpha = 1): string => {
  const v = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  return `rgb(${v || '0 0 0'} / ${alpha})`;
};
