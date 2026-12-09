import { describe, expect, it } from 'vitest';
import { buildModuleList } from './update-modules';

const sem = [{ semester: 1 }];
describe('update-modules', () => {
  it('gives a residence its own modules, with no faculty; the rest their faculty by its full name', () => {
    const list = buildModuleList([
      { moduleCode: 'UTC1102', title: 'T', faculty: 'Residential College', department: 'Tembusu College', semesterData: sem },
      { moduleCode: 'NTW2001', title: 'W', faculty: 'NUS College', department: "NUS College Dean's Office", semesterData: sem },
      { moduleCode: 'CS2040S', title: 'D', moduleCredit: '4', faculty: 'Computing', department: 'Computer Science', semesterData: sem },
      { moduleCode: 'XX1000', title: 'Not offered', faculty: 'Computing' },
    ], '2026-2027', { tembusu: 'Tembusu College', 'nus-college': 'NUS College' });
    expect(list.faculties).toEqual(['School of Computing']);
    expect(list.residences).toEqual([{ id: 'nus-college', name: 'NUS College' }, { id: 'tembusu', name: 'Tembusu College' }]);
    expect(list.modules).toEqual([['CS2040S', 'D', 4, 0, [1]], ['NTW2001', 'W', 4, -1, [1], 0], ['UTC1102', 'T', 4, -1, [1], 1]]);
  });
  it('stops at a residence department it does not know', () => {
    expect(() => buildModuleList([{ moduleCode: 'UTX1000', title: 'X', faculty: 'Residential College', department: 'New College', semesterData: sem }], '2026-2027'))
      .toThrow(/New College/);
  });
});
