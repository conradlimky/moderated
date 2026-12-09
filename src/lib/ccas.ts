/**
 * The CCA directory: NUS-wide groups (shared/data/ccas/nus.json, from `npm run update-ccas`) and a
 * hand-kept list per residential college, hall and house (shared/data/ccas/residences/<id>.json). A saved
 * copy: the browser can't read these sites live.
 */
import type { HomeProfile } from '@shared/host';

export type CcaTag = 'varsity' | 'recreational' | 'bizad';
export interface Cca {
  id: string;
  name: string;
  categories: string[];
  tags: CcaTag[];
  /** the faculty or school it belongs to (named as the degree files name it) */
  faculty?: string;
  about?: string;
  url?: string;
  /** the residence it belongs to (a college or hall id), for residence groups */
  residence?: string;
  residenceName?: string;
}
interface NusFile { reviewedOn: string; nusyncSavedOn?: string | null; sources?: Record<string, string | null>; groups: Omit<Cca, 'id'>[] }
interface ResidenceFile { residence: string; kind: 'college' | 'hall' | 'house'; name: string; sourceUrl: string; reviewedOn: string; groups: { name: string; category: string; about?: string; url?: string }[] }

const first = <T,>(m: Record<string, T>) => Object.values(m)[0];
const NUS = first(import.meta.glob<NusFile>('../../shared/data/ccas/nus.json', { eager: true, import: 'default' }));
const RESIDENCES = Object.values(import.meta.glob<ResidenceFile>('../../shared/data/ccas/residences/*.json', { eager: true, import: 'default' }));
const COLLEGES = Object.values(import.meta.glob<{ id: string; label: string; homeNames?: string[] }>('../../shared/data/colleges/*.json', { eager: true, import: 'default' }));

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Every group: the residences' first (in file order), then NUS-wide. Each id is unique: a name that
 * slugs like an earlier one ("Kindle", "Kindle+") gets a number. */
export const buildDirectory = (nus: NusFile | undefined, residences: ResidenceFile[]): Cca[] => {
  const seen = new Map<string, number>();
  const unique = (id: string) => { const n = (seen.get(id) ?? 0) + 1; seen.set(id, n); return n === 1 ? id : `${id}-${n}`; };
  return [
    ...residences.flatMap((r) => r.groups.map((g) => ({
      id: unique(`${r.residence}:${slug(g.name)}`), name: g.name, categories: [g.category], tags: [] as CcaTag[],
      ...(g.about ? { about: g.about } : {}), ...(g.url ? { url: g.url } : {}), residence: r.residence, residenceName: r.name,
    }))),
    ...(nus?.groups ?? []).map((g) => ({ ...g, id: unique(`nus:${slug(g.name)}`) })),
  ];
};
export const DIRECTORY: Cca[] = buildDirectory(NUS, RESIDENCES);

/** The residence filter's value for groups open to all of NUS. */
export const NUS_WIDE = 'nus';
/** Every residence with groups in the directory: the student's first, then by name. */
export const residencesOf = (list: Cca[], mine: string | null) =>
  [...new Map(list.filter((c) => c.residence).map((c) => [c.residence!, c.residenceName ?? c.residence!])).entries()]
    .sort(([a, x], [b, y]) => Number(b === mine) - Number(a === mine) || x.localeCompare(y));

export const categoriesOf = (list: Cca[]) => [...new Set(list.flatMap((c) => c.categories))].sort();
export const inCategory = (c: Cca, category: string | null) => !category || c.categories.includes(category);

/** The faculty filter's value for the BizAd Club's groups (they are the Business School's too). */
export const BIZAD = 'BizAd Club';
export const BIZAD_FACULTY = 'NUS Business School';
export const facultiesOf = (list: Cca[]) => [...new Set(list.flatMap((c) => c.faculty ?? []))].sort();
/** Whether a group is in any of the faculties picked (BizAd Club: its own groups); none picked: all. */
export const inFaculties = (c: Cca, picked: string[]) => !picked.length
  || picked.some((f) => (f === BIZAD ? c.tags.includes('bizad') : c.faculty === f));
/** A group's tags as shown: its faculty first, then its own. */
export const tagsOf = (c: Cca) => [...(c.faculty ? [c.faculty] : []), ...c.tags.map((t) => TAG_LABELS[t])];

/** The student's residence id: their hall, else their college (named on Home). */
export const residenceOf = (p: HomeProfile | null) => p?.hall
  ?? COLLEGES.find((c) => c.label === p?.college || c.homeNames?.includes(p?.college ?? ''))?.id ?? null;

/** The picker's list: the student's residence first, then NUS-wide groups, then other residences';
 * matching the search (name, category or residence) and category. */
export const pickList = (list: Cca[], opts: { residence: string | null; query?: string; category?: string | null }) => {
  const q = (opts.query ?? '').trim().toLowerCase();
  const rank = (c: Cca) => (c.residence ? (c.residence === opts.residence ? 0 : 2) : 1);
  return list
    .filter((c) => inCategory(c, opts.category ?? null))
    .filter((c) => !q || [c.name, ...c.categories, c.residenceName ?? ''].some((s) => s.toLowerCase().includes(q)))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
};

/** Home's warning when the directory is older than one semester (about 26 weeks). */
export const directoryAgeNote = (reviewedOn: string | null, today: string) => {
  if (!reviewedOn) return null;
  const days = Math.floor((Date.parse(today) - Date.parse(reviewedOn)) / 864e5);
  return days > 26 * 7 ? `The CCA directory was last updated on ${reviewedOn}, more than a semester ago. Groups may have changed.` : null;
};

export const TAG_LABELS: Record<CcaTag, string> = { varsity: 'Varsity', recreational: 'Recreational', bizad: BIZAD };
