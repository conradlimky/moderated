import * as storage from './storage';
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
  if (!response.ok) throw new Error(`Unable to load NUSMods mod list for ${acadYear}`);

  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) throw new Error(`Unexpected mod list payload for ${acadYear}`);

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
  if (!normalizedCode) throw new Error('Mod code is required');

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

  throw lastError instanceof Error ? lastError : new Error(`Mod ${normalizedCode} not found in NUSMods`);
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

/* ---------- timetables (the Timetable tab) ---------- */

/** A lesson as NUSMods lists it; see src/lib/timetable.ts for how it is read. */
export interface NusModsLesson {
  classNo: string; lessonType: string; day: string; startTime: string; endTime: string;
  weeks: number[] | { start: string; end: string; weekInterval?: number; weeks?: number[] };
  venue?: string; size?: number;
}
export interface NusModsSemesterTimetable { semester: number; timetable?: NusModsLesson[]; examDate?: string; examDuration?: number }

/** One mod in one academic year, as kept in the browser: `none` when that year doesn't list it. */
interface CachedYear { t: number; none?: true; title?: string; units?: number; sems?: NusModsSemesterTimetable[] }

export interface ModuleTimetable {
  code: string; title: string; units: number;
  /** the academic year the lessons come from */
  acadYear: string;
  /** that year's data for the semester asked for (lessons and exam) */
  semester: NusModsSemesterTimetable;
  /** true when the lessons are from an earlier year than the one asked for, because that year's
   * timetable isn't published: an estimate */
  estimate: boolean;
  /** when the data was fetched from NUSMods */
  fetchedAt: number;
}
export type TimetableLoad =
  | { status: 'ok'; data: ModuleTimetable; offline: boolean }
  /** NUSMods has no lessons for this mod in this semester in any recent year */
  | { status: 'none'; title?: string; units?: number }
  /** NUSMods can't be reached and nothing is kept for this mod */
  | { status: 'offline' };

/** Kept a day, then fetched again in the background. Left out of save links (`moderated.list.`). */
export const TIMETABLE_CACHE_PREFIX = 'moderated.list.module.';
const DAY = 864e5;
const cacheKey = (ay: string, code: string) => `${TIMETABLE_CACHE_PREFIX}${ay}.${code}`;

class Offline extends Error {}
const inFlight = new Map<string, Promise<CachedYear>>();

/** Fetch one year of a mod from NUSMods and keep it; throws Offline when NUSMods can't be reached. */
const fetchYear = (ay: string, code: string): Promise<CachedYear> => {
  const key = cacheKey(ay, code);
  let p = inFlight.get(key);
  if (!p) {
    p = (async () => {
      let r: Response;
      try { r = await fetch(`${API_BASE}/${ay}/modules/${encodeURIComponent(code)}.json`); } catch { throw new Offline(); }
      if (r.status === 404) { const none: CachedYear = { t: Date.now(), none: true }; storage.writeJSON(key, none); return none; }
      if (!r.ok) throw new Offline();
      const d = (await r.json()) as Omit<NusModsModuleDetail, 'semesterData'> & { semesterData?: NusModsSemesterTimetable[] };
      const kept: CachedYear = {
        t: Date.now(), title: d.title, units: Number(d.moduleCredit) || 0,
        sems: (d.semesterData ?? []).map((s) => ({ semester: s.semester, timetable: s.timetable ?? [], examDate: s.examDate, examDuration: s.examDuration })),
      };
      storage.writeJSON(key, kept);
      return kept;
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, p);
  }
  return p;
};

/** A year of a mod: what the browser keeps (fetched again in the background once it is a day old),
 * else from NUSMods. `offline` says NUSMods couldn't be reached and the data is what was kept. */
const yearOf = async (ay: string, code: string): Promise<{ year: CachedYear; offline: boolean }> => {
  const kept = storage.readJSON<CachedYear | null>(cacheKey(ay, code), null);
  if (kept && Date.now() - kept.t < DAY) return { year: kept, offline: false };
  if (kept) {
    // shown at once; the fresh copy replaces it when it comes (the tab listens to storage)
    void fetchYear(ay, code).catch(() => {});
    return { year: kept, offline: typeof navigator !== 'undefined' && navigator.onLine === false };
  }
  return { year: await fetchYear(ay, code), offline: false };
};

/** The years to try for a semester of `ay`: that year (at most next year, which NUSMods publishes
 * before it starts), then the two before it, whose lessons serve as an estimate. */
export const timetableYears = (ay: string, now = new Date()): string[] => {
  const latest = academicTerm(now).year + 1;
  const first = Math.min(+ay.slice(0, 4), latest);
  return [first, first - 1, first - 2].map((y) => `${y}-${y + 1}`);
};

/** A mod's lessons and exam for a semester of an academic year. */
export const loadTimetable = async (code: string, ay: string, semester: number): Promise<TimetableLoad> => {
  const c = code.trim().toUpperCase();
  let reached = false, offline = false, title: string | undefined, units: number | undefined;
  for (const year of timetableYears(ay)) {
    let got: { year: CachedYear; offline: boolean };
    try { got = await yearOf(year, c); } catch (e) { if (e instanceof Offline) { offline = true; continue; } throw e; }
    reached = true;
    offline ||= got.offline;
    title ??= got.year.title; units ??= got.year.units;
    const sem = got.year.sems?.find((s) => s.semester === semester);
    if (sem && (sem.timetable?.length || sem.examDate)) {
      return { status: 'ok', offline, data: { code: c, title: got.year.title ?? c, units: got.year.units ?? 0, acadYear: year, semester: sem, estimate: year !== ay, fetchedAt: got.year.t } };
    }
  }
  return reached ? { status: 'none', title, units } : { status: 'offline' };
};

/** Forget kept timetables older than a month, so the browser's storage doesn't fill up. */
export const pruneTimetableCache = (now = Date.now()) => {
  storage.removeWhere(TIMETABLE_CACHE_PREFIX, (rest) => {
    const v = storage.readJSON<CachedYear | null>(TIMETABLE_CACHE_PREFIX + rest, null);
    return !!v && now - v.t < 30 * DAY;
  });
};
