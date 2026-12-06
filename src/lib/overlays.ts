/** Overlays: other people's plans, opened from their save links and kept beside your own under
 * `moderated.overlays`. Each is saved under the person's name; it can be turned on or off, renamed
 * or deleted, and a newer link from the same person refreshes it. An overlay is only ever drawn:
 * your actions never change it, and it never counts toward your load, requirements or clashes. */
import * as storage from '@shared/storage';
import type { SyncEntry } from '@shared/moduleSync';
import { normalizeCommitments, type Commitment } from './commitments';
import { whoIn, type Snapshot } from './saveLink';

export const OVERLAYS_KEY = 'moderated.overlays';

export interface Overlay {
  id: string;
  /** what you call it (starts as their name) */
  name: string;
  /** the name in their Home profile: a newer link with the same name refreshes this overlay */
  from: string;
  on: boolean;
  /** when the link was last opened (ISO) */
  savedAt: string;
  data: Snapshot;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export const normalizeOverlays = (v: unknown): Overlay[] => (isObj(v) && Array.isArray(v.items) ? v.items : []).flatMap((o): Overlay[] => {
  if (!isObj(o) || typeof o.id !== 'string' || !isObj(o.data)) return [];
  const data = Object.fromEntries(Object.entries(o.data).filter((e): e is [string, string] => typeof e[1] === 'string'));
  return [{ id: o.id, name: typeof o.name === 'string' ? o.name : '', from: typeof o.from === 'string' ? o.from : '', on: o.on !== false, savedAt: typeof o.savedAt === 'string' ? o.savedAt : '', data }];
});
export const readOverlays = () => normalizeOverlays(storage.readJSON<unknown>(OVERLAYS_KEY, null));
export const writeOverlays = (items: Overlay[]) => { storage.writeJSON(OVERLAYS_KEY, { v: 1, items }); };

const same = (a: string, b: string) => !!a.trim() && a.trim().toLowerCase() === b.trim().toLowerCase();

/** A link's data added as an overlay, or refreshing the overlay from the same person (keeping your
 * name for it and whether it is on). */
export const addOverlay = (list: Overlay[], data: Snapshot, now: string, id: string): { list: Overlay[]; refreshed: boolean } => {
  const from = whoIn(data);
  const there = list.find((o) => same(o.from, from));
  if (there) return { list: list.map((o) => (o === there ? { ...o, data, savedAt: now } : o)), refreshed: true };
  return { list: [...list, { id, name: from || `Overlay ${list.length + 1}`, from, on: true, savedAt: now, data }], refreshed: false };
};

/** One change to one overlay (rename, on/off), saved at once. */
export const changeOverlay = (id: string, fn: (o: Overlay) => Overlay | null) =>
  writeOverlays(readOverlays().flatMap((o) => (o.id === id ? [fn(o)].filter((x): x is Overlay => !!x) : [o])));

const parse = <T>(s: string | undefined, fallback: T): T => { try { return s ? (JSON.parse(s) as T) : fallback; } catch { return fallback; } };

/** Their year of study in an academic year ("2026-2027"), from the matriculation term in their profile. */
export const theirYear = (data: Snapshot, ay: string): number | null => {
  const matric = parse<{ matric?: string }>(data['moderated.profile'], {}).matric;
  if (!matric || !/^\d{4}/.test(matric)) return null;
  const y = +ay.slice(0, 4) - +matric.slice(0, 4) + 1;
  return y >= 1 ? y : null;
};

/** What an overlay holds for one academic year and term: their modules, their chosen classes, and
 * their commitments (to be placed in the same weeks as yours). */
export const overlayTerm = (data: Snapshot, ay: string, sem: number) => {
  const year = theirYear(data, ay);
  const book = parse<Record<string, SyncEntry>>(data['moderated.modules'], {});
  const tt = parse<{ terms?: Record<string, Record<string, { classes?: Record<string, string>; hidden?: boolean }>> }>(data['moderated.timetable'], {});
  const choices = year ? tt.terms?.[`${year}-${sem}`] ?? {} : {};
  const modules = year ? Object.values(book).filter((e) => isObj(e) && e.year === year && e.sem === sem && !choices[e.code]?.hidden).sort((a, b) => a.code.localeCompare(b.code)) : [];
  const commitments: Commitment[] = normalizeCommitments(parse<unknown>(data['moderated.commitments'], null));
  return { modules, classes: Object.fromEntries(modules.map((m) => [m.code, choices[m.code]?.classes ?? {}])), commitments };
};

export interface Slot { day: number; start: number; end: number }

/** The hours no one is busy in, Monday to Friday from 8am to 10pm, joined into runs. `busy` holds
 * everyone's lessons and commitments for the week on show. */
export const freeSlots = (busy: Slot[], days = [0, 1, 2, 3, 4], from = 8, to = 22): Slot[] => {
  const out: Slot[] = [];
  for (const day of days) {
    let run: Slot | null = null;
    for (let h = from; h < to; h++) {
      const free = !busy.some((b) => b.day === day && b.start < (h + 1) * 60 && b.end > h * 60);
      if (free && run) run.end = (h + 1) * 60;
      else if (free) { run = { day, start: h * 60, end: (h + 1) * 60 }; out.push(run); }
      else run = null;
    }
  }
  return out;
};
