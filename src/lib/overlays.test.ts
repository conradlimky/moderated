import { beforeEach, describe, expect, it } from 'vitest';
import * as storage from '@shared/storage';
import { addOverlay, changeOverlay, freeSlots, overlayTerm, readOverlays, theirYear, writeOverlays } from './overlays';
import { applyAcademic, keyGroup, kindOf, replaced, shareSnapshot, snapshot } from './saveLink';

const profile = (o: object) => JSON.stringify({ v: 1, name: 'Alex Tan', matricNo: 'A0123456X', matric: '2025-2026', degree: 'Computer Science', majorId: 'computer-science', college: 'NUS College', hall: 'eusoff', ...o });
const THEIRS = {
  'moderated.profile': profile({}),
  'moderated.modules': JSON.stringify({ CS2040S: { code: 'CS2040S', title: 'DSA', units: 4, year: 2, sem: 1 }, MA1521: { code: 'MA1521', title: 'Calc', units: 4, year: 1, sem: 1 } }),
  'moderated.timetable': JSON.stringify({ terms: { '2-1': { CS2040S: { classes: { Lecture: '1' } } } } }),
  'moderated.commitments': JSON.stringify({ v: 1, items: [{ id: 'c1', name: 'Band', type: 'cca', terms: ['2026-2027:1'], entries: [] }] }),
  'moderated.v1': '{"grades":1}',
  'moderated.journal': '{"v":1}',
  'studyplan:computer-science': '{"plan":1}',
  'studyplan:profile': JSON.stringify({ name: 'Alex Tan', matricNumber: 'A0123456X', year: 2 }),
};

describe('backup and share links', () => {
  it('sorts every key into a group by its name', () => {
    expect(keyGroup('studyplan:computer-science')).toBe('academic');
    expect(keyGroup('moderated.autoWaived:cs:MA1301')).toBe('academic');
    expect(keyGroup('moderated.timetable')).toBe('timetable');
    expect(keyGroup('moderated.v1')).toBe('private');
    expect(keyGroup('moderated.journal')).toBe('private');
    expect(keyGroup('moderated.something-new')).toBe('private');
  });
  it('a share link holds no matric number, grades or journal, and says it is a share link', () => {
    const s = shareSnapshot(THEIRS);
    expect(kindOf(s)).toBe('share');
    expect(kindOf(THEIRS)).toBe('backup'); // links made before there were two kinds
    expect(JSON.stringify(s)).not.toContain('A0123456X');
    expect(s['moderated.v1']).toBeUndefined();
    expect(s['moderated.journal']).toBeUndefined();
    expect(JSON.parse(s['moderated.profile'])).toMatchObject({ name: 'Alex Tan', majorId: 'computer-science', matric: '2025-2026' });
    expect(JSON.parse(s['moderated.profile']).hall).toBeUndefined();
    expect(s['moderated.timetable']).toBe(THEIRS['moderated.timetable']);
    expect(s['moderated.commitments']).toBe(THEIRS['moderated.commitments']);
  });
  describe('on this device', () => {
    beforeEach(() => { for (const k of storage.keys()) storage.remove(k); });
    it('"Load academic plan" replaces the plan and academic setup, and keeps everything else', () => {
      storage.write('moderated.profile', JSON.stringify({ name: 'Me', matricNo: 'A0999999Z', majorId: 'economics', hall: 'raffles', minorIds: ['x'] }));
      storage.write('studyplan:economics', '{"mine":1}');
      storage.write('moderated.commitments', '{"v":1,"items":[]}');
      storage.write('moderated.journal', '{"mine":1}');
      expect(replaced(snapshot(), 'academic')).toEqual(['your plan and waivers', 'your degree, majors, minors and matriculation term']);
      expect(replaced(snapshot(), 'entire')).toContain('your journal');
      applyAcademic(shareSnapshot(THEIRS));
      const p = JSON.parse(storage.read('moderated.profile')!);
      expect(p).toMatchObject({ name: 'Me', matricNo: 'A0999999Z', hall: 'raffles', majorId: 'computer-science', matric: '2025-2026' });
      expect(p.minorIds).toBeUndefined();
      expect(storage.read('studyplan:economics')).toBeNull();
      expect(storage.read('studyplan:computer-science')).toBe('{"plan":1}');
      expect(storage.read('moderated.commitments')).toBe('{"v":1,"items":[]}');
      expect(storage.read('moderated.journal')).toBe('{"mine":1}');
    });
    it('overlays are added, refreshed by the same person, renamed, turned off and deleted', () => {
      let r = addOverlay([], THEIRS, '2026-12-01', 'a');
      expect(r.refreshed).toBe(false);
      writeOverlays(r.list);
      changeOverlay('a', (o) => ({ ...o, name: 'Alex (band)', on: false }));
      r = addOverlay(readOverlays(), { ...THEIRS, 'moderated.journal': '{}' }, '2026-12-07', 'b');
      expect(r.refreshed).toBe(true);
      expect(r.list).toHaveLength(1);
      expect(r.list[0]).toMatchObject({ id: 'a', name: 'Alex (band)', on: false, savedAt: '2026-12-07' });
      writeOverlays(r.list);
      changeOverlay('a', () => null);
      expect(readOverlays()).toEqual([]);
    });
  });
  it('places an overlay by academic year, from their matriculation term', () => {
    expect(theirYear(THEIRS, '2026-2027')).toBe(2);
    expect(theirYear(THEIRS, '2024-2025')).toBeNull();
    const t = overlayTerm(THEIRS, '2026-2027', 1);
    expect(t.modules.map((m) => m.code)).toEqual(['CS2040S']);
    expect(t.classes.CS2040S).toEqual({ Lecture: '1' });
    expect(t.commitments.map((c) => c.name)).toEqual(['Band']);
  });
  it('finds the weekday hours everyone is free, joined into runs', () => {
    const free = freeSlots([{ day: 0, start: 600, end: 720 }, { day: 0, start: 750, end: 780 }], [0], 8, 16);
    expect(free).toEqual([{ day: 0, start: 480, end: 600 }, { day: 0, start: 780, end: 960 }]);
  });
});
