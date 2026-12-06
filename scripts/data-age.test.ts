import { describe, expect, it } from 'vitest';
import { dataAgeWarning } from './data-age';

describe('courses.json age', () => {
  const now = Date.parse('2026-12-07T10:00:00Z');
  it('is quiet for a week, then says how old it is and what to run', () => {
    expect(dataAgeWarning(now - 7 * 864e5, now)).toBeNull();
    expect(dataAgeWarning(now - 9 * 864e5, now)).toBe('shared/data/courses.json is 9 days old. Run "npm run update-data" for NUSMods\' latest modules.');
  });
});
