import { academicTerm } from './host';
export interface NusModsModuleSummary {
  moduleCode: string;
  title: string;
  semesters: number[];
  acadYear: string;
}

export interface NusModsSemesterData {
  semester: number;
}

export interface NusModsModuleDetail {
  acadYear?: string;
  moduleCode: string;
  title: string;
  description?: string;
  moduleCredit?: string;
  department?: string;
  faculty?: string;
  semesterData?: NusModsSemesterData[];
  prerequisite?: string;
  preclusion?: string;
  corequisite?: string;
  prereqTree?: unknown;
}

const API_BASE = 'https://api.nusmods.com/v2';
const listCache = new Map<string, NusModsModuleSummary[]>();
const detailCache = new Map<string, { acadYear: string; detail: NusModsModuleDetail }>();

export const clearNusModsCachesForTesting = (): void => {
  listCache.clear();
  listPromises.clear();
  detailCache.clear();
};

const toAcadYearSlug = (startYear: number): string => `${startYear}-${startYear + 1}`;

const getLikelyAcadYearStart = (date: Date): number => academicTerm(date).year;

const getAcadYearCandidates = (): string[] => {
  const start = getLikelyAcadYearStart(new Date());
  // next year's data is not published until late in the current year, so never ask for it
  return [toAcadYearSlug(start), toAcadYearSlug(start - 1)];
};

const uniqNumbers = (values: number[]): number[] => Array.from(new Set(values)).sort((a, b) => a - b);

const isModuleSummary = (value: unknown): value is { moduleCode: string; title: string; semesters?: number[] } => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.moduleCode === 'string' && typeof candidate.title === 'string';
};

const listPromises = new Map<string, Promise<NusModsModuleSummary[]>>();
/** One request per academic year, shared by every caller; a failed year stays failed. */
const fetchModuleListForAcadYear = (acadYear: string): Promise<NusModsModuleSummary[]> => {
  let pending = listPromises.get(acadYear);
  if (!pending) { pending = loadModuleListForAcadYear(acadYear); listPromises.set(acadYear, pending); }
  return pending;
};
const loadModuleListForAcadYear = async (acadYear: string): Promise<NusModsModuleSummary[]> => {
  const cached = listCache.get(acadYear);
  if (cached) return cached;

  const response = await fetch(`${API_BASE}/${acadYear}/moduleList.json`);
  if (!response.ok) throw new Error(`Unable to load NUSMods module list for ${acadYear}`);

  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) throw new Error(`Unexpected module list payload for ${acadYear}`);

  const list = payload
    .filter(isModuleSummary)
    .map((entry) => ({
      moduleCode: entry.moduleCode,
      title: entry.title,
      semesters: uniqNumbers(Array.isArray(entry.semesters) ? entry.semesters.filter((sem) => Number.isInteger(sem)) : []),
      acadYear,
    }));

  listCache.set(acadYear, list);
  return list;
};

const fetchWithAcadYearFallback = async <T>(fetcher: (acadYear: string) => Promise<T>): Promise<{ acadYear: string; data: T }> => {
  const candidates = getAcadYearCandidates();
  let lastError: unknown = null;

  for (const acadYear of candidates) {
    try {
      const data = await fetcher(acadYear);
      return { acadYear, data };
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Unable to load data from NUSMods API');
};

const formatPrereqTree = (tree: unknown): string | null => {
  if (!tree) return null;
  if (typeof tree === 'string') return tree;
  if (Array.isArray(tree)) {
    const parts = tree.map((child) => formatPrereqTree(child)).filter((part): part is string => Boolean(part));
    return parts.length > 0 ? parts.join(' and ') : null;
  }
  if (typeof tree === 'object') {
    const record = tree as Record<string, unknown>;
    if (Array.isArray(record.and)) {
      const parts = record.and.map((child) => formatPrereqTree(child)).filter((part): part is string => Boolean(part));
      return parts.length > 0 ? `(${parts.join(' and ')})` : null;
    }
    if (Array.isArray(record.or)) {
      const parts = record.or.map((child) => formatPrereqTree(child)).filter((part): part is string => Boolean(part));
      return parts.length > 0 ? `(${parts.join(' or ')})` : null;
    }
  }
  return null;
};

export const formatPrerequisiteSummary = (detail: NusModsModuleDetail): string => {
  if (detail.prerequisite && detail.prerequisite.trim().length > 0) return detail.prerequisite.trim();
  const fromTree = formatPrereqTree(detail.prereqTree);
  return fromTree ?? 'No listed prerequisites.';
};

/** The whole NUSMods course list (cached after the first load). */
export const loadNusModsModuleList = async (): Promise<NusModsModuleSummary[]> =>
  (await fetchWithAcadYearFallback(fetchModuleListForAcadYear)).data;

export const searchNusModsModules = async (
  query: string,
  limit = 20,
): Promise<{ acadYear: string; items: NusModsModuleSummary[] }> => {
  const normalized = query.trim().toLowerCase();
  if (normalized.length < 2) return { acadYear: getAcadYearCandidates()[0], items: [] };

  const { acadYear, data } = await fetchWithAcadYearFallback(fetchModuleListForAcadYear);

  const items = data
    .filter((m) => m.moduleCode.toLowerCase().includes(normalized) || m.title.toLowerCase().includes(normalized))
    .slice(0, limit);

  return { acadYear, items };
};

export const fetchNusModsModuleDetail = async (
  moduleCode: string,
  preferredAcadYear?: string,
): Promise<{ acadYear: string; detail: NusModsModuleDetail }> => {
  const normalizedCode = moduleCode.trim().toUpperCase();
  if (!normalizedCode) throw new Error('Module code is required');

  const cached = detailCache.get(normalizedCode);
  if (cached && (!preferredAcadYear || cached.acadYear === preferredAcadYear)) {
    return cached;
  }

  const published = (ay: string) => Number(ay.slice(0, 4)) <= getLikelyAcadYearStart(new Date());
  const candidates = preferredAcadYear && published(preferredAcadYear)
    ? [preferredAcadYear, ...getAcadYearCandidates().filter((item) => item !== preferredAcadYear)]
    : getAcadYearCandidates();

  let lastError: unknown = null;

  for (const acadYear of candidates) {
    try {
      // only request the detail page when that year's module list has the module: avoids a 404 per missing module
      const list = await fetchModuleListForAcadYear(acadYear).catch(() => null);
      if (!list || !list.some((m) => m.moduleCode === normalizedCode)) continue;
      const response = await fetch(`${API_BASE}/${acadYear}/modules/${normalizedCode}.json`);
      if (!response.ok) continue;
      const payload = (await response.json()) as NusModsModuleDetail;
      if (!payload || typeof payload !== 'object' || typeof payload.moduleCode !== 'string') continue;
      const result = { acadYear, detail: payload };
      detailCache.set(normalizedCode, result);
      return result;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error(`Module ${normalizedCode} not found in NUSMods`);
};

export interface NusModsSemesterAvailability {
  hasSemesterData: boolean;
  offeredSemesters: number[];
  isAvailable: boolean;
  warning: string | null;
}

export const checkSemesterAvailability = (
  detail: NusModsModuleDetail,
  currentSem: number,
): NusModsSemesterAvailability => {
  const offered = detail.semesterData?.map((s) => s.semester) ?? [];
  if (offered.length === 0) {
    return {
      hasSemesterData: false,
      offeredSemesters: [],
      isAvailable: true,
      warning: null,
    };
  }

  const isAvailable = offered.includes(currentSem);
  if (isAvailable) {
    return {
      hasSemesterData: true,
      offeredSemesters: offered,
      isAvailable: true,
      warning: null,
    };
  }

  const semNames: Record<number, string> = {
    1: 'Sem 1',
    2: 'Sem 2',
    3: 'Special Term I',
    4: 'Special Term II',
  };
  const offeredStr = offered.map((s) => semNames[s] ?? `Sem ${s}`).join(', ');
  const currentStr = semNames[currentSem] ?? `Sem ${currentSem}`;

  return {
    hasSemesterData: true,
    offeredSemesters: offered,
    isAvailable: false,
    warning: `Not usually offered in ${currentStr} (typically offered in ${offeredStr})`,
  };
};
