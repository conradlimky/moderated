/** Small helpers of the Grade Predictor (legacy moderated.html). Values typed into fields stay as
 * the text typed, so "is it a number" is checked where they are used. */
export type Num = number | string | null | undefined;
export const isNum = (v: Num): boolean => v !== '' && v !== null && v !== undefined && !isNaN(+v);
export const r1 = (x: number) => Math.round(x * 10) / 10;
export const r2 = (x: number) => Math.round(x * 100) / 100;
export const fmt = (x: number | null | undefined, d = 1) => (isFinite(x as number) ? (+(x as number)).toFixed(d) : '—');
export const uid = () => Math.random().toString(36).slice(2, 9);
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
