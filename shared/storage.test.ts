import { afterEach, describe, expect, it, vi } from 'vitest';
import * as storage from './storage';

const diskStorage = (disk: Map<string, string>) => ({
  getItem: vi.fn((k: string) => disk.get(k) ?? null),
  setItem: vi.fn((k: string, v: string) => { disk.set(k, v); }),
  removeItem: vi.fn((k: string) => { disk.delete(k); }),
  key: (i: number) => [...disk.keys()][i] ?? null,
  get length() { return disk.size; },
  clear: () => disk.clear(),
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('storage helper', () => {
  it('reads and writes the browser storage', () => {
    const disk = new Map<string, string>();
    vi.stubGlobal('localStorage', diskStorage(disk));
    storage.writeJSON('moderated.profile', { name: 'A' });
    expect(disk.get('moderated.profile')).toBe('{"name":"A"}');
    expect(storage.readJSON('moderated.profile', null)).toEqual({ name: 'A' });
    expect(storage.readJSON('missing', 'fallback')).toBe('fallback');
  });

  it('keeps data in memory when storage is blocked, and never throws', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('SecurityError'); } });
    expect(storage.write('studyplan:x', '1')).toBe(true);
    expect(storage.read('studyplan:x')).toBe('1');
    expect(storage.keys()).toContain('studyplan:x');
    storage.remove('studyplan:x');
    expect(storage.read('studyplan:x')).toBeNull();
  });

  it('still reads saved data when the quota is full, and reports the failed write', () => {
    const disk = new Map([['studyplan:x', 'old']]);
    const s = diskStorage(disk);
    s.setItem.mockImplementation(() => { throw new Error('QuotaExceededError'); });
    vi.stubGlobal('localStorage', s);
    expect(storage.write('studyplan:x', 'new')).toBe(false);
    expect(storage.read('studyplan:x')).toBe('old');
  });

  it('treats unreadable JSON as missing', () => {
    vi.stubGlobal('localStorage', diskStorage(new Map([['k', '{oops']])));
    expect(storage.readJSON('k', 7)).toBe(7);
  });

  it('removes keys under a prefix except the ones kept', () => {
    const disk = new Map([['p:a', '1'], ['p:b', '1'], ['q:a', '1']]);
    vi.stubGlobal('localStorage', diskStorage(disk));
    storage.removeWhere('p:', (rest) => rest === 'b');
    expect([...disk.keys()].sort()).toEqual(['p:b', 'q:a']);
  });

  it('tells subscribers about every change until they unsubscribe', () => {
    vi.stubGlobal('localStorage', diskStorage(new Map()));
    const heard: (string | null)[] = [];
    const stop = storage.subscribe((k) => heard.push(k));
    storage.write('a', '1');
    storage.remove('a');
    stop();
    storage.write('b', '1');
    expect(heard).toEqual(['a', 'a']);
  });
});

describe('quietly', () => {
  it('tells subscribers nothing about the changes it makes', async () => {
    const storage = await import('./storage');
    const seen: (string | null)[] = [];
    const off = storage.subscribe((k) => seen.push(k));
    storage.quietly(() => { storage.write('q.a', '1'); storage.remove('q.a'); });
    storage.write('q.b', '2');
    off();
    expect(seen).toEqual(['q.b']);
  });
});
