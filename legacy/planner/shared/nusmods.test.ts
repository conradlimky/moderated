import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  fetchNusModsModuleDetail,
  formatPrerequisiteSummary,
  checkSemesterAvailability,
  clearNusModsCachesForTesting,
  type NusModsModuleDetail,
} from './nusmods';

// Builds a minimal fetch Response stand-in. `ok: false` simulates a 404 from the NUSMods API.
const jsonResponse = (body: unknown, ok = true) => ({ ok, json: async () => body });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('searchNusModsModules', () => {
  // The module-list cache lives at module scope (`listCache`), so a fresh module instance is
  // imported for every test in this block. Without this, a search in one test would populate the
  // cache and silently suppress the `fetch` call a later test expects to observe.
  let searchNusModsModules: typeof import('./nusmods').searchNusModsModules;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.resetModules();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    ({ searchNusModsModules } = await import('./nusmods'));
  });

  it('returns no results for a query under 2 chars, since a 1-char search would fetch the entire module list for nothing', async () => {
    const result = await searchNusModsModules(' a ');
    expect(result.items).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('matches on module code case-insensitively', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        { moduleCode: 'CS1101S', title: 'Programming Methodology', semesters: [1] },
        { moduleCode: 'MA1521', title: 'Calculus', semesters: [1, 2] },
      ]),
    );
    const result = await searchNusModsModules('cs1101s');
    expect(result.items.map((m) => m.moduleCode)).toEqual(['CS1101S']);
  });

  it('matches on module title case-insensitively', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        { moduleCode: 'CS1101S', title: 'Programming Methodology', semesters: [1] },
        { moduleCode: 'MA1521', title: 'Calculus', semesters: [1, 2] },
      ]),
    );
    const result = await searchNusModsModules('CALCULUS');
    expect(result.items.map((m) => m.moduleCode)).toEqual(['MA1521']);
  });

  it('truncates results to the default limit of 20 when more modules match than the limit allows', async () => {
    const modules = Array.from({ length: 25 }, (_, i) => ({
      moduleCode: `CS1${String(i).padStart(3, '0')}`,
      title: `Test Module ${i}`,
      semesters: [1],
    }));
    fetchMock.mockResolvedValue(jsonResponse(modules));
    const result = await searchNusModsModules('cs1');
    expect(result.items).toHaveLength(20);
  });

  it('caches the module list per acad year, so a second search does not refetch the whole list', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([{ moduleCode: 'CS1101S', title: 'Programming Methodology', semesters: [1] }]),
    );
    await searchNusModsModules('cs1101s');
    await searchNusModsModules('programming');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('fetchNusModsModuleDetail', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    clearNusModsCachesForTesting();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  // the module list is checked before the detail page is requested (no 404 per missing module)
  const routed = (details: (NusModsModuleDetail | { title: string } | null)[]) => {
    const queue = [...details];
    fetchMock.mockImplementation(async (url: string) => (/moduleList\.json$/.test(url)
      ? jsonResponse([{ moduleCode: 'CS1101S', title: 'Programming Methodology' }])
      : jsonResponse(queue.length > 1 ? queue.shift() : queue[0], (queue.length > 1 ? queue[0] : queue[0]) !== null)));
  };
  const detailCalls = () => fetchMock.mock.calls.map((c) => String(c[0])).filter((u) => /\/modules\//.test(u));
  const detail: NusModsModuleDetail = { moduleCode: 'CS1101S', title: 'Programming Methodology' };

  it('returns the parsed detail when the first attempted acad year succeeds', async () => {
    routed([detail]);
    const result = await fetchNusModsModuleDetail('CS1101S');
    expect(detailCalls()).toHaveLength(1);
    expect(detailCalls()[0]).toMatch(/\/v2\/\d{4}-\d{4}\/modules\/CS1101S\.json$/);
    expect(result.detail).toEqual(detail);
  });

  it('tries preferredAcadYear first when that year is published', async () => {
    routed([detail]);
    const result = await fetchNusModsModuleDetail('CS1101S', '2020-2021');
    expect(detailCalls()[0]).toContain('/v2/2020-2021/modules/CS1101S.json');
    expect(result.acadYear).toBe('2020-2021');
  });

  it('treats a malformed payload missing moduleCode as a failure and continues the retry loop', async () => {
    let n = 0;
    fetchMock.mockImplementation(async (url: string) => (/moduleList\.json$/.test(url)
      ? jsonResponse([{ moduleCode: 'CS1101S', title: 'Programming Methodology' }])
      : jsonResponse(n++ === 0 ? { title: 'Missing module code' } : detail)));
    const result = await fetchNusModsModuleDetail('CS1101S');
    expect(detailCalls()).toHaveLength(2);
    expect(result.detail).toEqual(detail);
  });

  it('throws synchronously without calling fetch when the module code is empty or whitespace-only', async () => {
    await expect(fetchNusModsModuleDetail('   ')).rejects.toThrow('Module code is required');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('formatPrerequisiteSummary', () => {
  it('prefers the raw `prerequisite` string over `prereqTree` when both are present', () => {
    const detail: NusModsModuleDetail = {
      moduleCode: 'CS2100',
      title: 'Computer Organisation',
      prerequisite: '  CS1010 or equivalent  ',
      prereqTree: { or: ['CS1010', 'CS1101S'] },
    };
    expect(formatPrerequisiteSummary(detail)).toBe('CS1010 or equivalent');
  });

  it('falls back to a tree-derived string when `prerequisite` is absent', () => {
    const detail: NusModsModuleDetail = {
      moduleCode: 'CS2100',
      title: 'Computer Organisation',
      prereqTree: { or: ['CS1010', 'CS1101S'] },
    };
    expect(formatPrerequisiteSummary(detail)).toBe('(CS1010 or CS1101S)');
  });

  it('returns the literal fallback string when neither `prerequisite` nor `prereqTree` is present', () => {
    const detail: NusModsModuleDetail = { moduleCode: 'CS2100', title: 'Computer Organisation' };
    expect(formatPrerequisiteSummary(detail)).toBe('No listed prerequisites.');
  });
});

describe('checkSemesterAvailability', () => {
  it('returns available when the semester is offered', () => {
    const detail: NusModsModuleDetail = {
      moduleCode: 'CS1101S',
      title: 'Programming Methodology',
      semesterData: [{ semester: 1 }, { semester: 2 }],
    };
    const res = checkSemesterAvailability(detail, 1);
    expect(res.isAvailable).toBe(true);
    expect(res.warning).toBeNull();
  });

  it('flags warning when placed in a semester where the course is not offered', () => {
    const detail: NusModsModuleDetail = {
      moduleCode: 'CS4234',
      title: 'Optimisation Algorithms',
      semesterData: [{ semester: 1 }],
    };
    const res = checkSemesterAvailability(detail, 2);
    expect(res.isAvailable).toBe(false);
    expect(res.warning).toBe('Not usually offered in Sem 2 (typically offered in Sem 1)');
  });

  it('handles empty or missing semesterData gracefully without false alarm', () => {
    const detail: NusModsModuleDetail = {
      moduleCode: 'CS3203',
      title: 'Software Engineering Project',
    };
    const res = checkSemesterAvailability(detail, 2);
    expect(res.isAvailable).toBe(true);
    expect(res.hasSemesterData).toBe(false);
    expect(res.warning).toBeNull();
  });
});

