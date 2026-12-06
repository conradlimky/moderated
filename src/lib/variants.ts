/**
 * Two kinds of module variants, for the Timetable.
 *
 * Sections: one module taught in sections with a letter each (ACC1701A, B, C…; NGN2001A…M), the
 * same title, lettered from A with no gaps, at least two. A student takes one section. A lettered
 * code outside such a run is a module of its own (ACC1701X, CS1010E, CS1231S, GEA1000N): another
 * module with the same title, not a section.
 *
 * Families: modules that fill one requirement a college names by a pattern (NTW*, NHS*, UTC11*,
 * RVX*). A student takes any one, so one can stand in for another: on the grid an NTW module can
 * become another NTW module.
 */
import { COURSES } from './courses';
import { matchesFulfiller, spanOf } from './studyPlan';

const COLLEGES = Object.values(import.meta.glob<{ rows?: { fulfilledBy?: string[] }[] }>('../../shared/data/colleges/*.json', { eager: true, import: 'default' }));
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LETTERED = /^([A-Z]+\d{4})([A-Z])$/;

/** The sections of a module the catalogue lists ("NGN2001" → NGN2001A … NGN2001M); none for most. */
export const catalogueSections = (base: string): string[] => {
  const title = COURSES[base]?.name ?? COURSES[base + 'A']?.name;
  const out: string[] = [];
  for (const l of LETTERS) {
    const c = base + l;
    if (!COURSES[c] || COURSES[c].name !== title) break;
    out.push(c);
  }
  return out.length >= 2 ? out : [];
};
/** Whether a code is a section of another module (NGN2001B), not a module of its own (CS1010E). */
export const isSectionCode = (code: string): boolean => {
  const m = LETTERED.exec(code);
  return !!m && catalogueSections(m[1]).includes(code);
};
/** Every module the catalogue lists in sections, with them. */
export const sectionedModules = (): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  for (const code of Object.keys(COURSES)) {
    const m = LETTERED.exec(code);
    if (m && m[2] === 'A' && !out[m[1]]) { const s = catalogueSections(m[1]); if (s.length) out[m[1]] = s; }
  }
  return out;
};

/** The patterns colleges fill with any one matching module (NTW*, UTC11*). */
export const FAMILY_PATTERNS: string[] = [...new Set(COLLEGES.flatMap((c) => (c.rows ?? []).flatMap((r) => (r.fulfilledBy ?? []).filter((f) => f.endsWith('*')))))].sort();
/** The pattern a module can be swapped within (NTW2035 → "NTW*"); null for a module no college names so. */
export const familyOf = (code: string): string | null => FAMILY_PATTERNS.find((p) => matchesFulfiller(code, p)) ?? null;
/** The other modules of a module's family in the catalogue: those offered, that are modules of their
 * own (a section is reached through its module), read in one semester. */
export const familyMembers = (code: string): string[] => {
  const p = familyOf(code);
  return p ? Object.keys(COURSES).filter((c) => c !== code && matchesFulfiller(c, p) && !COURSES[c].x && !isSectionCode(c) && spanOf(c) === 1).sort() : [];
};
