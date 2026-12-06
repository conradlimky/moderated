/** CLAUDE.md's glossary as a rewrite, for the app's own wording: "course" and "mod" → "module",
 * keeping case and plural; the tab names "Grade Predictor" → "Calculator" and "Module Planner" →
 * "Planner". Requirement row names are worded this way, and a row's name is also its key (saved
 * mappings, double-degree rules), so older saved names go through this too. Words that only
 * contain the letters ("Moderated", "NUSMods", "coursework") and file names are left alone. Idempotent. */
export const inGlossaryWords = (text: string): string =>
  text
    .replace(/\bGrade Predictor\b/g, 'Calculator')
    .replace(/\bModule Planner\b/g, 'Planner')
    // a word in a file name or path ("courses.json", "/modules/") is a name, not wording
    .replace(/(?<![/\w.])(courses?|mods?|Courses?|Mods?|COURSES?|MODS?)\b(?!\.\w|\/)/g, (w) => {
      const m = /s$/i.test(w) ? 'modules' : 'module';
      return w === w.toUpperCase() ? m.toUpperCase() : /^[A-Z]/.test(w) ? 'M' + m.slice(1) : m;
    });
