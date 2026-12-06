import { describe, expect, it } from 'vitest';
import { isBlank, isSnapshot, presetIn } from './saveLink';

describe('save links', () => {
  it('counts a device blank when it holds no data of the student\'s own', () => {
    expect(isBlank({})).toBe(true);
    expect(isBlank({ 'moderated.profile': '{"matric":"2025-2026"}' })).toBe(true);
    // the site's own startup flag isn't the student's data
    expect(isBlank({ 'moderated.migrated': '2', 'moderated.profile': '{}' })).toBe(true);
    expect(isBlank({ 'moderated.profile': '{"name":"Tan"}' })).toBe(false);
    expect(isBlank({ 'studyplan:computer-science': '{}' })).toBe(false);
  });
  it('reads the preset from an address and checks a snapshot\'s shape', () => {
    expect(presetIn('#preset=zABC')).toBe('zABC');
    expect(presetIn('#home&preset=jXY&x=1')).toBe('jXY');
    expect(presetIn('#home')).toBeNull();
    expect(isSnapshot({ a: '1' })).toBe(true);
    expect(isSnapshot({ a: 1 })).toBe(false);
    expect(isSnapshot([])).toBe(false);
  });
});
