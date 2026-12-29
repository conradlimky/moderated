/** Every module NUS offers this year (shared/data/modules.json, scripts/update-modules.ts), loaded the
 * first time it is wanted, and which of them are sections of one module. */

/** [code, title, AU, faculty index (-1: a residence's module), semesters, residence index?] */
export type ModuleRow = [string, string, number, number, number[], number?];
export interface ModuleList { year: string; faculties: string[]; residences: { id: string; name: string }[]; modules: ModuleRow[] }

let loaded: Promise<ModuleList> | null = null;
export const loadModules = () => (loaded ??= import('@shared/data/modules.json').then((m) => (m.default ?? m) as unknown as ModuleList));

/** A search's matches among modules: code or title. */
export const moduleMatches = (list: ModuleList, query: string) => {
  const q = query.trim().toLowerCase();
  return list.modules.some(([code, name]) => code.toLowerCase().includes(q) || name.toLowerCase().includes(q));
};

// the code before the letter may end in a letter itself: ACC1701XA is a section of ACC1701X
const LETTERED = /^(.+\d[A-Z]?)([A-Z])$/;
/** A section not offered this year leaves a gap (NGN2001C, then F); a longer one starts other modules
 * (CS1010A, then CS1010E; ACC1701E, then ACC1701X). */
const MAX_MISSING = 2;

export interface Sections { baseOf: Map<string, string>; sectionsOf: Map<string, string[]> }
/** The modules taught in sections: codes of one title lettered on from A, at least two of them. */
export const sectionsIn = (modules: readonly (readonly [string, string, ...unknown[]])[]): Sections => {
  const runs = new Map<string, { base: string; codes: string[] }>();
  for (const [code, name] of [...modules].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const m = LETTERED.exec(code);
    if (!m) continue;
    const key = `${m[1]}|${name}`, run = runs.get(key);
    if (!run) { if (m[2] === 'A') runs.set(key, { base: m[1], codes: [code] }); continue; }
    const last = run.codes[run.codes.length - 1];
    if (code.charCodeAt(code.length - 1) - last.charCodeAt(last.length - 1) <= MAX_MISSING + 1) run.codes.push(code);
  }
  const out: Sections = { baseOf: new Map(), sectionsOf: new Map() };
  for (const { base, codes } of runs.values()) if (codes.length > 1) {
    out.sectionsOf.set(base, codes);
    for (const c of codes) out.baseOf.set(c, base);
  }
  return out;
};

let sections: Promise<Sections> | null = null;
export const loadSections = () => (sections ??= loadModules().then((l) => sectionsIn(l.modules)));
