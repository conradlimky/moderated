/**
 * `npm run update-ccas [-- <saved NUSync page>]` writes shared/data/ccas/nus.json, the NUS-wide CCA
 * directory, from:
 *  - NUSync's directory (nusync.nus.edu.sg/club_signup?view=all), keeping NUSync's categories.
 *    NUSync lists groups only to signed-in students, so the script reads the page as saved from a
 *    signed-in browser (File → Save Page As…, "Webpage, HTML only") when its path is given;
 *  - ras.json: OSA's list of groups in the Residence Admission Scheme;
 *  - varsity.json: NUS's varsity and recreational sports groups (varsity / recreational tags);
 *  - business.json: the hand-kept business clubs;
 *  - faculties.json: each group's faculty, and the BizAd Club's groups (bizad tag).
 * Names say NUS for the National University of Singapore (`shortName`); groups are merged by name;
 * residences, offices and test groups are left out (`isCca`), and a group with no category is filed
 * under Other. Without a saved NUSync page the directory is the three lists.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const NUSYNC_URL = 'https://nusync.nus.edu.sg/club_signup?view=all';
export type Tag = 'varsity' | 'recreational' | 'bizad';
export interface Group { name: string; categories: string[]; tags: Tag[]; faculty?: string; about?: string; url?: string }

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** The groups on a saved NUSync (CampusGroups) list page: one list item per group, its name in the
 * item's heading link, and under it a line "Parent - Category, Category" (the parent is the office
 * that oversees it). Badges such as "x3" are counts, not categories. */
export const parseNusync = (html: string): (Group & { parent: string })[] => {
  const out: (Group & { parent: string })[] = [];
  for (const item of html.split(/<li[^>]*class="[^"]*list-group-item(?![-_\w])[^"]*"/).slice(1)) {
    const head = item.match(/<h[2-5][^>]*>([\s\S]*?)<\/h[2-5]>/)?.[1];
    const link = head?.match(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/);
    const name = text(link?.[2] ?? head ?? '');
    if (!name) continue;
    const line = text(item.match(/<p[^>]*class="[^"]*grey-element[^"]*"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '');
    const [parent, cats = ''] = line.split(/ - (.*)/s);
    const categories = cats.split(',').map((c) => c.trim()).filter(Boolean);
    const url = link?.[1] && !link[1].startsWith('javascript') ? new URL(link[1], NUSYNC_URL).href : undefined;
    out.push({ name, parent: parent.trim(), categories: [...new Set(categories)], tags: [], ...(url ? { url } : {}) });
  }
  return out;
};

/** Where a student lives, not a group they join. */
export const RESIDENCE_KINDS = ['Halls', 'Houses', 'Residences', 'Residential Colleges'];
/** Whether a group is a CCA: not a residence, not an office (a faculty, a department, or anything
 * NUSync files as an office, or under an office with no category of its own), not a test group. */
export const isCca = (g: Group & { parent?: string }) =>
  g.parent !== 'Residential Life' && !g.categories.some((c) => RESIDENCE_KINDS.includes(c) || c === 'Office')
  && !(['NUS Offices', 'Department'].includes(g.parent ?? '') && !g.categories.length) && !/\(test\)/i.test(g.name);
/** The category of a group no list gives one. */
export const OTHER = 'Other';

const NUS_FULL = /\b(?:the )?National University of Singapore\b/gi;
/** A name says NUS for the National University of Singapore: "The National University of Singapore
 * History Society" is "NUS History Society", "The Photographic Society of the National University of
 * Singapore" (or "… of NUS") is "NUS Photographic Society". */
export const shortName = (name: string) => {
  const n = name.replace(NUS_FULL, 'NUS').replace(/\s+/g, ' ').trim();
  const of = n.match(/^(?:the )?(.+?) of (?:the )?NUS$/i);
  return of ? `NUS ${of[1]}` : n;
};

/** "NUS Students' Business Club" and "NUS Students Business Club" are one group; so are "Comics &
 * Animation" and "Comics and Animation". */
export const key = (name: string) => name.toLowerCase().replace(/&/g, 'and').replace(/^(nus|nusu)\s+/, '').replace(/[^a-z0-9]+/g, '');

interface Listed { name: string; category?: string; tag?: string; about?: string; url?: string }
/** NUSync's groups (if any) with the lists merged in: names shortened, then a group of the same name
 * (NUSync lists some twice) takes the other's categories and tags; groups NUSync doesn't have added. */
export const merge = (nusync: Group[], lists: { tag?: Tag | ((g: Listed) => Tag); groups: Listed[] }[]): Group[] => {
  const byKey = new Map<string, Group>();
  const add = (g: Group) => {
    const k = key(g.name), was = byKey.get(k);
    if (!was) { byKey.set(k, { ...g, categories: [...g.categories], tags: [...g.tags] }); return; }
    for (const c of g.categories) if (!was.categories.includes(c)) was.categories.push(c);
    for (const t of g.tags) if (!was.tags.includes(t)) was.tags.push(t);
    was.about ??= g.about; was.url ??= g.url;
  };
  for (const g of nusync) add({ ...g, name: shortName(g.name) });
  for (const list of lists) for (const g of list.groups) {
    const tag = typeof list.tag === 'function' ? list.tag(g) : list.tag;
    // a list fills in a category only where the group has none
    const was = byKey.get(key(shortName(g.name)));
    const category = g.category && !was?.categories.length ? [g.category] : [];
    add({ name: shortName(g.name), categories: category, tags: tag ? [tag] : [], ...(g.about ? { about: g.about } : {}), ...(g.url ? { url: g.url } : {}) });
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
};

export interface FacultyList { name: string; prefixes?: string[]; groups: string[]; bizad?: string[] }
/** Each group's faculty (by its name, or the prefix NUSync gives a faculty's own groups, "CDE - "), and
 * the bizad tag on the BizAd Club's groups. */
export const withFaculties = (groups: Group[], faculties: FacultyList[]): Group[] => groups.map((g) => {
  const k = key(g.name);
  const f = faculties.find((x) => x.prefixes?.some((p) => g.name.startsWith(p)) || x.groups.some((n) => key(shortName(n)) === k));
  const bizad = faculties.some((x) => x.bizad?.some((n) => key(shortName(n)) === k));
  return { ...g, ...(f ? { faculty: f.name } : {}), tags: bizad && !g.tags.includes('bizad') ? [...g.tags, 'bizad'] : g.tags };
});

const main = () => {
  const dir = join(import.meta.dirname, '..', 'shared', 'data', 'ccas');
  const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const saved = process.argv[2];
  const nusync = saved ? parseNusync(readFileSync(saved, 'utf8')) : [];
  if (saved && !nusync.length) throw new Error(`No groups found in ${saved}. Save NUSync's group list while signed in, with every group shown.`);
  const ras = read('ras.json'), varsity = read('varsity.json'), business = read('business.json'), faculties = read('faculties.json');
  const groups = withFaculties(merge(nusync.filter(isCca).map(({ parent: _, ...g }) => g), [
    { groups: ras.groups },
    { tag: (g) => (g.tag === 'recreational' ? 'recreational' : 'varsity'), groups: varsity.groups },
    { groups: business.groups },
  ]), faculties.faculties).filter(isCca).map((g) => (g.categories.length ? g : { ...g, categories: [OTHER] }));
  const today = new Date().toISOString().slice(0, 10);
  const old = (() => { try { return read('nus.json'); } catch { return {}; } })();
  const out = {
    about: 'NUS-wide student groups, made by `npm run update-ccas` (scripts/update-ccas.ts). Categories are NUSync\'s. Tags: varsity / recreational (sports), bizad (the BizAd Club). faculty: the faculty a group belongs to.',
    sources: { nusync: saved ? NUSYNC_URL : old.sources?.nusync ?? null, ras: ras.sourceUrl, varsity: varsity.sourceUrl, business: business.sourceUrl, faculties: 'faculties.json' },
    nusyncSavedOn: saved ? today : old.nusyncSavedOn ?? null,
    reviewedOn: today,
    categories: [...new Set(groups.flatMap((g) => g.categories))].sort(),
    groups,
  };
  writeFileSync(join(dir, 'nus.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(`Wrote ${groups.length} groups (${nusync.length} from NUSync) to shared/data/ccas/nus.json.`);
};
if (process.argv[1]?.endsWith('update-ccas.ts')) main();
