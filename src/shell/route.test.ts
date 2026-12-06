import { describe, expect, it } from 'vitest';
import { plannerPageOf, tabFromHash } from './route';

describe('tab addresses', () => {
  it.each([
    ['', 'home'], ['#', 'home'], ['#home', 'home'], ['#grades', 'grades'], ['#planner', 'planner'],
    ['#timetable', 'timetable'], ['#progress', 'progress'], ['#explore', 'explore'], ['#nonsense', 'home'],
  ])('%s opens %s', (hash, tab) => expect(tabFromHash(hash)).toBe(tab));

  it('opens Home for a save link and the Module Planner for a shared plan', () => {
    expect(tabFromHash('#preset=zAbc')).toBe('home');
    expect(tabFromHash('#i=abc')).toBe('planner');
    expect(tabFromHash('#import=abc')).toBe('planner');
    expect(tabFromHash('#planner&i=abc')).toBe('planner');
  });

  it('maps tabs to the planner\'s pages', () => {
    expect(plannerPageOf('planner')).toBe('home');
    expect(plannerPageOf('progress')).toBe('visualise');
    expect(plannerPageOf('explore')).toBe('explore');
    expect(plannerPageOf('grades')).toBeNull();
  });
});
