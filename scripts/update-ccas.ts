/**
 * `npm run update-ccas [-- <saved NUSync page>]` writes shared/data/ccas/nus.json, the NUS-wide CCA
 * directory, from:
 *  - NUSync's directory (nusync.nus.edu.sg/club_signup?view=all), keeping NUSync's categories.
 *    NUSync lists groups only to signed-in students, so the script reads the page as saved from a
 *    signed-in browser (File → Save Page As…, "Webpage, HTML only") when its path is given;
 *  - ras.json: OSA's list of groups in the Residence Admission Scheme (RAS tag);
 *  - varsity.json: NUS's varsity and recreational sports groups (varsity / recreational tags);
 *  - business.json: the hand-kept business clubs (business tag).
 * Groups are merged by name; without a saved NUSync page the directory is the three lists.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const NUSYNC_URL = 'https://nusync.nus.edu.sg/club_signup?view=all';
export type Tag = 'varsity' | 'recreational' | 'ras' | 'business';
export interface Group { name: string; categories: string[]; tags: Tag[]; about?: string; url?: string }

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** The groups on a saved NUSync (CampusGroups) list page: one list item per group, its name in the
 * item's heading link, its categories in the item's category labels. */
export const parseNusync = (html: string): Group[] => {
  const out: Group[] = [];
  for (const item of html.split(/<li[^>]*class="[^"]*list-group-item(?![-_\w])[^"]*"/).slice(1)) {
    const head = item.match(/<h[2-5][^>]*>([\s\S]*?)<\/h[2-5]>/)?.[1];
    const link = head?.match(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/);
    const name = text(link?.[2] ?? head ?? '');
    if (!name) continue;
    const categories = [...item.matchAll(/<(?:span|a|div)[^>]*class="[^"]*(?:category|label-cg|badge)[^"]*"[^>]*>([\s\S]*?)<\/(?:span|a|div)>/g)]
      .map((m) => text(m[1])).filter((c) => c && c.length < 40);
    const url = link?.[1] && !link[1].startsWith('javascript') ? new URL(link[1], NUSYNC_URL).href : undefined;
    out.push({ name, categories: [...new Set(categories)], tags: [], ...(url ? { url } : {}) });
  }
  return out;
};

/** "NUS Students' Business Club" and "NUS Students Business Club" are one group. */
export const key = (name: string) => name.toLowerCase().replace(/^(nus|nusu)\s+/, '').replace(/[^a-z0-9]+/g, '');

interface Listed { name: string; category?: string; tag?: Tag; about?: string; url?: string }
/** NUSync's groups (if any) with the three lists merged in: tags added to the group of the same
 * name, and groups NUSync doesn't have added. */
export const merge = (nusync: Group[], lists: { tag: Tag | ((g: Listed) => Tag); groups: Listed[] }[]): Group[] => {
  const byKey = new Map<string, Group>(nusync.map((g) => [key(g.name), { ...g, tags: [...g.tags] }]));
  for (const list of lists) for (const g of list.groups) {
    const tag = typeof list.tag === 'function' ? list.tag(g) : list.tag;
    const k = key(g.name), was = byKey.get(k);
    if (was) {
      if (!was.tags.includes(tag)) was.tags.push(tag);
      if (!was.categories.length && g.category) was.categories.push(g.category);
      was.about ??= g.about; was.url ??= g.url;
    } else byKey.set(k, { name: g.name, categories: g.category ? [g.category] : [], tags: [tag], ...(g.about ? { about: g.about } : {}), ...(g.url ? { url: g.url } : {}) });
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
};

const main = () => {
  const dir = join(import.meta.dirname, '..', 'shared', 'data', 'ccas');
  const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'));
  const saved = process.argv[2];
  const nusync = saved ? parseNusync(readFileSync(saved, 'utf8')) : [];
  if (saved && !nusync.length) throw new Error(`No groups found in ${saved}. Save NUSync's group list while signed in, with every group shown.`);
  const ras = read('ras.json'), varsity = read('varsity.json'), business = read('business.json');
  const groups = merge(nusync, [
    { tag: 'ras', groups: ras.groups },
    { tag: (g) => (g.tag === 'recreational' ? 'recreational' : 'varsity'), groups: varsity.groups },
    { tag: 'business', groups: business.groups },
  ]);
  const today = new Date().toISOString().slice(0, 10);
  const old = (() => { try { return read('nus.json'); } catch { return {}; } })();
  const out = {
    about: 'NUS-wide student groups, made by `npm run update-ccas` (scripts/update-ccas.ts). Categories are NUSync\'s. Tags: varsity / recreational (sports), ras (Residence Admission Scheme), business.',
    sources: { nusync: saved ? NUSYNC_URL : old.sources?.nusync ?? null, ras: ras.sourceUrl, varsity: varsity.sourceUrl, business: business.sourceUrl },
    nusyncSavedOn: saved ? today : old.nusyncSavedOn ?? null,
    reviewedOn: today,
    categories: [...new Set(groups.flatMap((g) => g.categories))].sort(),
    groups,
  };
  writeFileSync(join(dir, 'nus.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(`Wrote ${groups.length} groups (${nusync.length} from NUSync) to shared/data/ccas/nus.json.`);
};
if (process.argv[1]?.endsWith('update-ccas.ts')) main();
