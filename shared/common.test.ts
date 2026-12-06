import { describe, expect, it } from 'vitest';
import { ayShort, ayStart, hash } from './common';

describe('common helpers (legacy common.js)', () => {
  it('hashes like the legacy FNV-1a', () => {
    expect(hash('')).toBe(2166136261);
    expect(hash('id|0|A')).toBe(hash('id|0|A'));
    expect(hash('a')).toBe(3826002220);
  });
  it('starts the academic year in August', () => {
    expect(ayStart(new Date(2026, 6, 31))).toBe(2025);
    expect(ayStart(new Date(2026, 7, 1))).toBe(2026);
  });
  it('shortens an academic year', () => {
    expect(ayShort('2026-2027')).toBe('AY26/27');
  });
});
