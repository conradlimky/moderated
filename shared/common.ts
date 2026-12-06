/** Helpers every tab shares (from legacy common.js). React escapes text itself, so `esc` is only
 * for markup built as text (the Grade Predictor's drawings); `$` has no use in React. The
 * cut-paper lettering `found()` is the `Found` component in src/lib/found.tsx. */
import { academicTerm } from './host';

/** FNV-1a: a stable number for a string, so the same text always gets the same look. */
export const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

/** The cut-paper letters' fonts, one picked per character. */
export const FONTS = ["'Archivo Black'", "'DM Serif Display'", "'Rubik Mono One'", "'Bowlby One'", "'IBM Plex Mono'"];

/** The year the academic year a date falls in starts: from August 2026 that is 2026. */
export const ayStart = (d = new Date()) => academicTerm(d).year;

/** "2026-2027" → "AY26/27". */
export const ayShort = (ay: string) => `AY${ay.slice(2, 4)}/${ay.slice(7, 9)}`;

/** Escapes text for HTML or SVG markup. */
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
