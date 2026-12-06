import { describe, expect, it } from 'vitest';
import { checkCode, checkHtml, checkJson, fixCode, fixJson } from './check-terms';

const words = (hits: { text: string }[]) => hits.map((h) => h.text);

describe('check-terms', () => {
  it('flags the words in text people see', () => {
    const src = [
      'const a = <p>No courses yet</p>;',
      'const b = <input placeholder="Course code" aria-label={`Edit ${code}`} />;',
      "const c = <li>{n === 1 ? 'mod' : 'mods'}</li>;",
      "const d = 'Total MCs';",
      "const e = `Your CAP is ${x}`;",
    ].join('\n');
    expect(words(checkCode('x.tsx', src))).toEqual(['No courses yet', 'Course code', 'mod', 'mods', 'Total MCs', 'Your CAP is …']);
    expect(words(checkCode('x.tsx', "const t = <p>Open the Grade Predictor or the Module Planner</p>;"))).toHaveLength(1);
  });

  it('leaves names in code alone', () => {
    const src = [
      "import { CourseDialogs } from './CourseDialogs';",
      "const k = { courses: 1, 'courses': 2 }; k['courses'];",
      "type T = 'course' | 'mod';",
      "const id = `mod-${y}-${s}`, path = `/modules/${c}.json`, key = 'moderated.modules';",
      'const a = <div className="course mod" data-kind="mod" id="courses" key="mod" />;',
      '// a comment about courses and MCs',
      "const url = 'https://nusmods.com/courses/CS1010';",
      "const fine = 'Modules in Moderated, from NUSMods', cap = 'Y1S1 cap';",
    ].join('\n');
    expect(checkCode('x.tsx', src)).toEqual([]);
  });

  it("lets a line quote NUSMods' own wording when it says so", () => {
    expect(checkCode('x.ts', "const t = 'This course is offered'; // check-terms: NUSMods")).toEqual([]);
  });

  it('reads the string values of data files, not their keys or ids', () => {
    const json = JSON.stringify({ courses: ['CS1010'], categories: [{ id: 'courses', label: 'Courses' }], name: '20 units of EC courses' });
    expect(words(checkJson('d.json', json))).toEqual(['categories[0].label: Courses', 'name: 20 units of EC courses']);
  });

  it('--fix rewrites only the flagged strings, and data files keep their layout', () => {
    const src = "const mods = 1;\nconst a = <p title=\"Mod code\">{mods} mods</p>;";
    expect(fixCode(src, checkCode('x.tsx', src))).toBe("const mods = 1;\nconst a = <p title=\"Module code\">{mods} modules</p>;");
    expect(fixJson('{\n  "Level-3000 mods": {"id": "mods", "name": "Level-3000 mods"}\n}')).toBe('{\n  "Level-3000 modules": {"id": "mods", "name": "Level-3000 modules"}\n}');
  });

  it("reads index.html's visible text", () => {
    expect(words(checkHtml('i.html', '<title>Moderated</title>\n<meta name="description" content="Plan your courses">'))).toHaveLength(1);
  });
});
