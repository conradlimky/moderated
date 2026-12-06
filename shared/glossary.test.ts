import { describe, expect, it } from 'vitest';
import { inGlossaryWords } from './glossary';

describe('inGlossaryWords', () => {
  it('says module for course and mod, keeping case and plural', () => {
    expect(inGlossaryWords('20 units of EC courses')).toBe('20 units of EC modules');
    expect(inGlossaryWords('Courses, a course, COURSES, Mod, mods, MODS')).toBe('Modules, a module, MODULES, Module, modules, MODULES');
  });
  it('uses the new tab names', () => {
    expect(inGlossaryWords('Open the Module Planner or the Grade Predictor')).toBe('Open the Planner or the Calculator');
  });
  it('keeps words that only contain the letters, and reworded text', () => {
    expect(inGlossaryWords('Moderated · NUSMods · coursework · CourseDialogs · modular')).toBe('Moderated · NUSMods · coursework · CourseDialogs · modular');
    expect(inGlossaryWords(inGlossaryWords('Level-3000 business mods'))).toBe('Level-3000 business modules');
    expect(inGlossaryWords('Non-mod rows')).toBe('Non-module rows');
    expect(inGlossaryWords('courses.json and courses.py, nusmods.com/courses/CS1010, the mods.')).toBe('courses.json and courses.py, nusmods.com/courses/CS1010, the modules.');
  });
});
