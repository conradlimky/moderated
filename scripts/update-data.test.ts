import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildCourses, prereq, pythonJSON, type Module } from './update-data';

describe('update-data (port of courses.py)', () => {
  it('reads prerequisites exactly as courses.py did', () => {
    // 150 NUSMods prerequisite sentences with what courses.py made of them
    const cases = JSON.parse(readFileSync(new URL('./fixtures/prereq-cases.json', import.meta.url), 'utf8')) as [string, string | null][];
    for (const [text, want] of cases) expect([text, prereq(text)]).toEqual([text, want]);
  });

  it('writes JSON laid out as Python json.dump(indent=0) did', () => {
    expect(pythonJSON({ A: { name: 'x "y" é', mcs: 2.5 }, B: {}, C: [] })).toBe('{\n"A":{\n"name":"x \\"y\\" é",\n"mcs":2.5\n},\n"B":{},\n"C":[]\n}');
  });

  it('builds entries: units, single semester, not offered, bridging, codes NUSMods lacks', () => {
    const dump: Module[] = [
      { moduleCode: 'CS1010', title: 'Programming', moduleCredit: '4', semesterData: [{ semester: 1 }, { semester: 2 }] },
      { moduleCode: 'CS2040', title: 'Data Structures', moduleCredit: '2.0', semesterData: [{ semester: 2 }],
        prerequisite: 'If undertaking an Undergraduate Degree THEN ( must have completed 1 of CS1010/CS1101S at a grade of at least D )' },
      { moduleCode: 'MA1301', title: 'Introductory Mathematics', moduleCredit: 'x', semesterData: [], preclusion: 'If undertaking an Undergraduate Degree THEN ( must not have completed 9758 MATHEMATICS )' },
      { moduleCode: 'CS3230', title: 'Design and Analysis of Algorithms', semesterData: [{ semester: 3 }] },
      { moduleCode: 'CS3230R', title: 'Algorithms (R)' },
      { moduleCode: 'CS3881', title: 'Student exchange credit' },
    ];
    const docs = [{ requirements: [{ fulfilledBy: ['CS1010', 'CS2040', 'CS9999', 'UE0001', 'CS3*'] }] }];
    const r = buildCourses(dump, docs, { CS9999: { name: 'Retired' } });
    expect(r.out).toEqual({
      CS1010: { name: 'Programming' },
      CS2040: { name: 'Data Structures', mcs: 2, sem: 2, pre: '((CS1010|CS1101S))' },
      CS3230: { name: 'Design and Analysis of Algorithms' },
      CS9999: { name: 'Retired' },
      MA1301: { name: 'Introductory Mathematics', x: 1, b: 1 },
    });
    expect(r.missing).toEqual(['CS9999']);
    expect(r.bridging).toEqual(['MA1301']);
  });
});
