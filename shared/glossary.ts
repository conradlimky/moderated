/** CLAUDE.md's glossary as a rewrite: "course"/"module" → "mod", keeping case and plural
 * ("Module Planner" stays). Requirement row names were reworded this way, and a row's name is
 * also its key (saved mappings, double-degree rules), so older saved names go through this too.
 * Idempotent: reworded text has nothing left to change. */
export const inGlossaryWords = (text: string): string =>
  text.replace(/\b(courses?|modules?|Courses?|Modules?|COURSES?|MODULES?)\b(?! Planner\b)/g, (w) => {
    const mod = /s$/i.test(w) ? 'mods' : 'mod';
    return w === w.toUpperCase() ? mod.toUpperCase() : /^[A-Z]/.test(w) ? 'M' + mod.slice(1) : mod;
  });
