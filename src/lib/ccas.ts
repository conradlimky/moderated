/**
 * The CCA directory: NUS-wide groups (shared/data/ccas/nus.json, from `npm run update-ccas`) and a
 * hand-kept list per residential college and hall (shared/data/ccas/residences/<id>.json). A saved
 * copy: the browser can't read these sites live.
 */
import type { HomeProfile } from '@shared/host';

export type CcaTag = 'varsity' | 'recreational' | 'ras' | 'business';
export interface Cca {
  id: string;
  name: string;
  categories: string[];
  tags: CcaTag[];
  about?: string;
  url?: string;
  /** the residence it belongs to (a college or hall id), for residence groups */
  residence?: string;
  residenceName?: string;
}
interface NusFile { reviewedOn: string; nusyncSavedOn?: string | null; sources?: Record<string, string | null>; groups: Omit<Cca, 'id'>[] }
interface ResidenceFile { residence: string; kind: 'college' | 'hall'; name: string; sourceUrl: string; reviewedOn: string; groups: { name: string; category: string; about?: string; url?: string }[] }

const first = <T,>(m: Record<string, T>) => Object.values(m)[0];
const NUS = first(import.meta.glob<NusFile>('../../shared/data/ccas/nus.json', { eager: true, import: 'default' }));
const RESIDENCES = Object.values(import.meta.glob<ResidenceFile>('../../shared/data/ccas/residences/*.json', { eager: true, import: 'default' }));
const COLLEGES = Object.values(import.meta.glob<{ id: string; label: string; homeNames?: string[] }>('../../shared/data/colleges/*.json', { eager: true, import: 'default' }));

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Every group: the residences' first (in file order), then NUS-wide. */
export const buildDirectory = (nus: NusFile | undefined, residences: ResidenceFile[]): Cca[] => [
  ...residences.flatMap((r) => r.groups.map((g) => ({
    id: `${r.residence}:${slug(g.name)}`, name: g.name, categories: [g.category], tags: [] as CcaTag[],
    ...(g.about ? { about: g.about } : {}), ...(g.url ? { url: g.url } : {}), residence: r.residence, residenceName: r.name,
  }))),
  ...(nus?.groups ?? []).map((g) => ({ ...g, id: `nus:${slug(g.name)}` })),
];
export const DIRECTORY: Cca[] = buildDirectory(NUS, RESIDENCES);
export const DIRECTORY_REVIEWED = NUS?.reviewedOn ?? null;

/** "Business clubs" is a category of its own in Explore: every group tagged business. */
export const BUSINESS = 'Business clubs';
export const categoriesOf = (list: Cca[]) => [...new Set(list.flatMap((c) => c.categories))].sort();
export const inCategory = (c: Cca, category: string | null) => !category || (category === BUSINESS ? c.tags.includes('business') : c.categories.includes(category));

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

export const TAG_LABELS: Record<CcaTag, string> = { varsity: 'Varsity', recreational: 'Recreational', ras: 'RAS', business: 'Business' };
