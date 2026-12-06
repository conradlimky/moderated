/** Modules shared between the Module Planner and the Grade Predictor.
 *
 * Both apps keep their own data and reconcile it with one shared ledger (keyed by module code)
 * through a three-way merge against the ledger as this app last saw it. That lets each app tell
 * "I added/moved/removed this" apart from "the other app did", so changes flow both ways and a
 * move never wipes data the other app holds for that module. The same algorithm is copied into
 * the Grade Predictor's script. */
export interface SyncEntry { code: string; title: string; units: number; year: number; sem: number }
export type SyncBook = Record<string, SyncEntry>;
export interface SyncChanges { add: SyncEntry[]; remove: string[]; move: SyncEntry[] }

export const LEDGER_KEY = 'moderated.modules';
const snapKey = (app: string) => `moderated.sync.${app}`;
const read = (key: string): SyncBook | null => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const write = (key: string, v: SyncBook) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage unavailable */ } };
const sameTerm = (a: SyncEntry, b: SyncEntry) => a.year === b.year && a.sem === b.sem;

export const reconcileModules = (app: 'planner' | 'grades', current: SyncBook): SyncChanges => {
  const ledger: SyncBook = { ...(read(LEDGER_KEY) || {}) };
  const seen = read(snapKey(app)) || {};
  const out: SyncChanges = { add: [], remove: [], move: [] };
  const codes = new Set([...Object.keys(current), ...Object.keys(seen), ...Object.keys(ledger)]);
  for (const code of codes) {
    const a = current[code], s = seen[code], l = ledger[code];
    if (a && !s) ledger[code] = a;                                   // added here
    else if (!a && s) delete ledger[code];                           // removed here
    else if (a && s) {
      if (!sameTerm(a, s)) ledger[code] = a;                         // moved here
      else if (!l) out.remove.push(code);                            // removed elsewhere
      else if (!sameTerm(l, s)) out.move.push(l);                    // moved elsewhere
    } else if (l) out.add.push(l);                                   // added elsewhere
  }
  const changed = JSON.stringify(ledger) !== JSON.stringify(read(LEDGER_KEY) || {});
  if (changed) write(LEDGER_KEY, ledger);
  write(snapKey(app), ledger);
  return out;
};
export const hasChanges = (c: SyncChanges) => c.add.length + c.remove.length + c.move.length > 0;
