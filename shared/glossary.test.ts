import { describe, expect, it } from 'vitest';
import { inGlossaryWords } from './glossary';

describe('inGlossaryWords', () => {
  it('says mod for course and module, keeping case and plural', () => {
    expect(inGlossaryWords('20 units of EC courses')).toBe('20 units of EC mods');
    expect(inGlossaryWords('Courses, a course, COURSES, Module, modules')).toBe('Mods, a mod, MODS, Mod, mods');
  });
  it('keeps the name Module Planner, words that only contain the letters, and reworded text', () => {
    expect(inGlossaryWords('Module Planner · coursework · CourseDialogs')).toBe('Module Planner · coursework · CourseDialogs');
    expect(inGlossaryWords(inGlossaryWords('Level-3000 business courses'))).toBe('Level-3000 business mods');
  });
});
