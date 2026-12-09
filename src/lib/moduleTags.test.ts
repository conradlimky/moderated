import { describe, expect, it } from 'vitest';
import { composeMajor, listDegrees, listProgrammes } from './compose';
import { BRIDGING, COMMON, programmeTag, tagIndex, tagsOfModule } from './moduleTags';

const majors = listDegrees().map((d) => composeMajor(d.id)!).filter(Boolean);
const index = tagIndex([...majors, ...listProgrammes('second-major'), ...listProgrammes('minor')]);

describe('module tags', () => {
  it('names the degrees whose own requirements name a module, by code or pattern', () => {
    expect(tagsOfModule(index, 'CS2040S')).toEqual(expect.arrayContaining(['Computer Science']));
    expect(tagsOfModule(index, 'EC3101')).toEqual(expect.arrayContaining(['Economics']));
  });
  it('tags the common curriculum once, not with every degree that shares it', () => {
    const tags = tagsOfModule(index, 'GEA1000');
    expect(tags).toContain(COMMON);
    expect(tags.length).toBeLessThan(10);
  });
  it('tags bridging modules first; a module in sections takes what names any section, with no tag of its own', () => {
    expect(tagsOfModule(index, 'MA1301')[0]).toBe(BRIDGING);
    expect(tagsOfModule(index, 'ACC1701', ['ACC1701A', 'ACC1701B'])).not.toContain('Sections');
    expect(tagsOfModule(index, 'ACC1701', ['ACC1701A', 'ACC1701B'])).toContain('Accountancy');
  });
  it('a pattern leaves out its excluded codes; a bare * names nothing', () => {
    const own = tagIndex([{ label: 'X', requirements: [{ name: 'r', fulfilledBy: ['AB1*', '*'], excludedCodes: ['AB1001'] }] }]);
    expect(tagsOfModule(own, 'AB1002')).toEqual(['X']);
    expect(tagsOfModule(own, 'AB1001')).toEqual([]);
    expect(tagsOfModule(own, 'ZZ9999')).toEqual([]);
  });
  it('primary majors come before second majors and minors', () => {
    const tags = tagsOfModule(index, 'CS2040S');
    expect(tags.indexOf('Computer Science')).toBeLessThan(tags.findIndex((t) => t.endsWith(' minor')));
  });
  it('second majors and minors say so', () => {
    expect(programmeTag({ label: 'Anthropology', kind: 'minor', requirements: [] })).toBe('Anthropology minor');
    expect(programmeTag({ label: 'Anthropology', kind: 'second-major', requirements: [] })).toBe('Anthropology second major');
  });
});
