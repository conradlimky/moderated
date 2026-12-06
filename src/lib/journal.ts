/**
 * The semester journal (Progress): each term's goals and dated entries, saved under
 * `moderated.journal`. Private: kept in save files, never in a link meant for sharing.
 */
import * as storage from '@shared/storage';
import { newId, TERM_RE } from './commitments';

export const JOURNAL_KEY = 'moderated.journal';
export interface Goal { id: string; text: string; status: 'open' | 'done' | 'dropped' }
export interface Entry { id: string; date: string; text: string }
export interface TermJournal { goals: Goal[]; entries: Entry[] }
export type Journal = Record<string, TermJournal>;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const normalizeJournal = (v: unknown): Journal => {
  const terms = isObj(v) && isObj(v.terms) ? v.terms : {};
  const out: Journal = {};
  for (const [id, t] of Object.entries(terms)) {
    if (!TERM_RE.test(id) || !isObj(t)) continue;
    out[id] = {
      goals: (Array.isArray(t.goals) ? t.goals : []).flatMap((g): Goal[] => isObj(g) && typeof g.text === 'string'
        ? [{ id: typeof g.id === 'string' ? g.id : newId(), text: g.text, status: g.status === 'done' || g.status === 'dropped' ? g.status : 'open' }] : []),
      entries: (Array.isArray(t.entries) ? t.entries : []).flatMap((e): Entry[] => isObj(e) && typeof e.text === 'string' && typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date)
        ? [{ id: typeof e.id === 'string' ? e.id : newId(), date: e.date, text: e.text }] : []),
    };
  }
  return out;
};
export const readJournal = () => normalizeJournal(storage.readJSON<unknown>(JOURNAL_KEY, null));
export const writeJournal = (j: Journal) => storage.writeJSON(JOURNAL_KEY, { v: 1, terms: j });
/** One term's journal changed, saved at once. */
export const changeTerm = (term: string, fn: (t: TermJournal) => TermJournal) => {
  const j = readJournal();
  writeJournal({ ...j, [term]: fn(j[term] ?? { goals: [], entries: [] }) });
};
/** Entries newest first. */
export const entriesNewestFirst = (t: TermJournal | undefined) => [...(t?.entries ?? [])].sort((a, b) => b.date.localeCompare(a.date));
