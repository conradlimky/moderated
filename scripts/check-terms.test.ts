import { describe, expect, it } from 'vitest';
import { checkCode, checkHtml, checkJson } from './check-terms';

const words = (hits: { text: string }[]) => hits.map((h) => h.text);

describe('check-terms', () => {
  it('flags the words in text people see', () => {
    const src = [
      'const a = <p>No courses yet</p>;',
      'const b = <input placeholder="Course code" aria-label={`Edit ${code}`} />;',
      "const c = <li>{n === 1 ? 'module' : 'modules'}</li>;",
      "const d = 'Total MCs';",
      "const e = `Your CAP is ${x}`;",
    ].join('\n');
    expect(words(checkCode('x.tsx', src))).toEqual(['No courses yet', 'Course code', 'module', 'modules', 'Total MCs', 'Your CAP is …']);
  });

  it('leaves names in code alone', () => {
    const src = [
      "import { CourseDialogs } from './CourseDialogs';",
      "const k = { courses: 1, 'courses': 2 }; k['courses'];",
      "type T = 'course' | 'module';",
      "const id = `module-${y}-${s}`, path = `/modules/${c}.json`, key = 'moderated.modules';",
      'const a = <div className="course module" data-kind="module" id="courses" key="module" />;',
      '// a comment about courses and MCs',
      "const url = 'https://nusmods.com/courses/CS1010';",
      "const fine = 'Module Planner', cap = 'Y1S1 cap';",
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

  it("reads index.html's visible text", () => {
    expect(words(checkHtml('i.html', '<title>Moderated</title>\n<meta name="description" content="Plan your courses">'))).toHaveLength(1);
  });
});
