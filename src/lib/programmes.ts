import { academicTerm } from '@shared/host';
import officialDdps from '@shared/data/rules/double-degree-programmes.json';
import type { SecondaryProgramme } from '@shared/types';
/** The first term a programme takes students, from its notes ("with effect from Semester 2
 * AY2026/27", "wef AY2026/2027"): Semester 1 when only the year is given. */
export const startTerm = (notes?: string): { year: number; sem: number } | null => {
  const m = notes?.match(/(?:with effect from|effective from|wef)\s+(?:semester\s*(\d)\s*,?\s*)?AY\s?(\d{4})/i);
  return m ? { year: Number(m[2]), sem: Number(m[1] ?? 1) } : null;
};

export const programmeRestriction = (programme: SecondaryProgramme, majorId: string, secondMajorId: string | null, minorIds: string[]): string | undefined => {
  if (programme.excludedPrimaryIds?.includes(majorId)) return 'Not offered with your primary major.';
  if (programme.kind === 'minor' && secondMajorId === programme.id) return 'Already selected as your second major.';
  if (programme.kind === 'second-major' && minorIds.includes(programme.id)) return 'Remove the minor in this subject first.';
  const start = startTerm(programme.notes);
  const now = academicTerm();
  if (start && (start.year > now.year || (start.year === now.year && start.sem > now.sem))) return `Offered from Semester ${start.sem}, AY${start.year}/${String(start.year + 1).slice(2)}.`;
  return undefined;
};

export const DDP_SOURCE = 'https://www.nus.edu.sg/registrar/academic-information-policies/undergraduate-students/special-programmes/double-degree-programmes';
export const DDP_FRAMEWORK = `${DDP_SOURCE}/double-degree-programme-framework-and-guidelines`;
/** The official double degree programmes (shared/data/rules/double-degree-programmes.json). */
export const DOUBLE_DEGREES = officialDdps.programmes.map((p) => ({ id: p.id, label: p.label, primaryIds: p.sides[0], sourceUrl: DDP_SOURCE }));
