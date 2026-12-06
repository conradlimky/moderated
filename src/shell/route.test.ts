import { describe, expect, it } from 'vitest';
import { tabFromHash } from './route';

describe('tab addresses', () => {
  it.each([
    ['', 'home'], ['#', 'home'], ['#home', 'home'], ['#calculator', 'calculator'], ['#planner', 'planner'],
    ['#timetable', 'timetable'], ['#resume', 'resume'], ['#progress', 'progress'], ['#explore', 'explore'], ['#nonsense', 'home'],
  ])('%s opens %s', (hash, tab) => expect(tabFromHash(hash)).toBe(tab));

  it('sends older addresses to the tabs that have their pages now', () => {
    expect(tabFromHash('#grades')).toBe('calculator');
    expect(tabFromHash('#visualise')).toBe('progress');
    expect(tabFromHash('#plan')).toBe('planner');
    expect(tabFromHash('#plannerish')).toBe('home');
  });

  it('opens Home for a save link and the Planner for a shared plan', () => {
    expect(tabFromHash('#preset=zAbc')).toBe('home');
    expect(tabFromHash('#i=abc')).toBe('planner');
    expect(tabFromHash('#import=abc')).toBe('planner');
    expect(tabFromHash('#planner&i=abc')).toBe('planner');
  });
});
