import { useEffect, useState } from 'react';
import type { Sections } from './moduleList';

/** code → semester → who teaches it this academic year (shared/data/professors.json). */
export type Professors = Record<string, Record<string, string[]>>;

/** Who teaches a module, by the code they are listed under: its own; a section with none, its module's;
 * a module with none, each of its sections'. */
export const professorsOf = (all: Professors, code: string, { baseOf, sectionsOf }: Sections): { code: string; terms: Record<string, string[]> }[] => {
  const base = baseOf.get(code);
  const codes = all[code] ? [code] : base ? [base] : sectionsOf.get(code) ?? [];
  return codes.flatMap((c) => (all[c] ? [{ code: c, terms: all[c] }] : []));
};

let loaded: Promise<Professors> | null = null;
export const loadProfessors = (): Promise<Professors> =>
  (loaded ??= import('@shared/data/professors.json').then((m) => (m.default ?? m) as unknown as Professors));

/** The whole list; null while loading. */
export const useProfessors = (): Professors | null => {
  const [all, setAll] = useState<Professors | null>(null);
  useEffect(() => { let live = true; loadProfessors().then((p) => { if (live) setAll(p); }, () => {}); return () => { live = false; }; }, []);
  return all;
};
