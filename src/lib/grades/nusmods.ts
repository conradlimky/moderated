/** NUSMods for the Grade Predictor: the mod list of a year (kept 5 days under `moderated.list.<ay>`,
 * left out of save links) and mod pages. Never asks for a year that isn't published yet. */
import * as storage from '@shared/storage';
import type { ModDetail } from './scheme';
import { nowTerm } from './terms';

const API = 'https://api.nusmods.com/v2/';
export interface ListItem { c: string; t: string }

/** Academic years to try for one: itself (or this year, if later), then back to AY2022/23. */
export const ayFallbacks = (ay: string, ay0 = +nowTerm().ay.slice(0, 4)) => {
  const out: string[] = [];
  for (let y = Math.min(+ay.slice(0, 4), ay0); y >= 2022; y--) out.push(`${y}-${y + 1}`);
  return out;
};

const LISTS: Record<string, Promise<ListItem[] | null>> = {};
export const yearList = (a: string) => {
  if (!LISTS[a]) LISTS[a] = (async () => {
    const key = 'moderated.list.' + a;
    const c = storage.readJSON<{ t: number; d: ListItem[] } | null>(key, null);
    if (c && Date.now() - c.t < 5 * 864e5 && c.d.length) return c.d;
    try {
      const r = await fetch(API + a + '/moduleList.json');
      if (!r.ok) return null;
      const d = ((await r.json()) as { moduleCode: string; title: string }[]).map((m) => ({ c: m.moduleCode, t: m.title }));
      storage.writeJSON(key, { t: Date.now(), d });
      return d;
    } catch { return null; }
  })();
  return LISTS[a];
};

/** The mod list for a term's year, from the newest published of up to three years; null when
 * NUSMods can't be reached. */
export const loadList = async (ay: string): Promise<ListItem[] | null> => {
  for (const a of ayFallbacks(ay).slice(0, 3)) { const d = await yearList(a); if (d && d.length) return d; }
  return null;
};

/** A mod's NUSMods page, from the newest of up to three years that lists it. */
export const fetchModule = async (code: string, ay: string): Promise<ModDetail | null> => {
  for (const a of ayFallbacks(ay).slice(0, 3)) {
    const list = await yearList(a);
    if (!list) continue;
    if (!list.some((m) => m.c === code)) continue; // only request pages that exist
    try { const r = await fetch(API + a + '/modules/' + encodeURIComponent(code) + '.json'); if (r.ok) return await r.json(); } catch { return null; }
  }
  return null;
};

/** Search by code, then title: exact code, code prefix, title prefix, title contains. */
export const search = (list: ListItem[], str: string) => {
  const s = str.trim().toUpperCase();
  if (!s) return [];
  const sc = s.replace(/\s+/g, '');
  const out: [number, ListItem][] = [];
  for (const m of list) {
    let r = -1;
    const T = m.t.toUpperCase();
    if (m.c === sc) r = 0; else if (m.c.startsWith(sc)) r = 1; else if (T.startsWith(s)) r = 2; else if (T.includes(s)) r = 3;
    if (r >= 0) out.push([r, m]);
  }
  out.sort((a, b) => a[0] - b[0] || a[1].c.length - b[1].c.length || a[1].c.localeCompare(b[1].c));
  return out.slice(0, 8).map((x) => x[1]);
};

export const cleanCode = (s: string) => (s || '').trim().toUpperCase().replace(/\s+/g, '');
export const CODE_RE = /^[A-Z0-9][A-Z0-9-]{1,14}$/;
