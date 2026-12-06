import { describe, expect, it } from 'vitest';
import { isSnapshot, presetIn } from './saveLink';

describe('save links', () => {
  it('reads the preset from an address and checks a snapshot\'s shape', () => {
    expect(presetIn('#preset=zABC')).toBe('zABC');
    expect(presetIn('#home&preset=jXY&x=1')).toBe('jXY');
    expect(presetIn('#home')).toBeNull();
    expect(isSnapshot({ a: '1' })).toBe(true);
    expect(isSnapshot({ a: 1 })).toBe(false);
    expect(isSnapshot([])).toBe(false);
  });
});
