/** Every read and write of saved data goes through here. Browser storage can be blocked
 * (private windows, strict privacy settings, a full quota); then the data is kept in memory
 * for this visit instead, and no call ever throws. Listeners hear about every change, from this
 * page (`write`, `remove`) and from other browser tabs of the app (the `storage` event). */

type Listener = (key: string | null) => void;

const memory = new Map<string, string>();
const memoryStore: Storage = {
  getItem: (k) => (memory.has(k) ? memory.get(k)! : null),
  setItem: (k, v) => { memory.set(k, String(v)); },
  removeItem: (k) => { memory.delete(k); },
  clear: () => memory.clear(),
  key: (i) => [...memory.keys()][i] ?? null,
  get length() { return memory.size; },
};

/** The browser's storage when it can be read, else the in-memory store. Only a failed read counts
 * as blocked: a full quota still reads (so saved data is never hidden) and its writes just fail.
 * Looked up on every call, and checked once per storage object, so a test can stub `localStorage`. */
let checked: Storage | null = null;
let readable = false;
const store = (): Storage => {
  let s: Storage | undefined;
  try { s = globalThis.localStorage; } catch { return memoryStore; }
  if (!s) return memoryStore;
  if (checked !== s) {
    checked = s;
    try { s.getItem('moderated.profile'); readable = true; } catch { readable = false; }
  }
  return readable ? s : memoryStore;
};

const listeners = new Set<Listener>();
let quiet = 0;
const notify = (key: string | null) => {
  if (quiet) return;
  listeners.forEach((fn) => { try { fn(key); } catch { /* a listener's own bug */ } });
};

/** Runs `fn` without telling subscribers about its changes. For replacing everything at once
 * (loading a save link or file), after which every tab is built again from what was saved: no tab
 * sees, or merges, a half-written state. */
export const quietly = <T>(fn: () => T): T => {
  quiet++;
  try { return fn(); } finally { quiet--; }
};

export const read = (key: string): string | null => {
  try { return store().getItem(key); } catch { return null; }
};

export const readJSON = <T>(key: string, fallback: T): T => {
  const raw = read(key);
  if (raw === null) return fallback;
  try { return JSON.parse(raw) as T; } catch { return fallback; }
};

/** Returns false when the value could not be kept (quota full). Listeners hear only of real
 * changes, so a tab that writes back what it just read doesn't set off another round. */
export const write = (key: string, value: string): boolean => {
  if (read(key) === value) return true;
  let ok = true;
  try { store().setItem(key, value); } catch { ok = false; }
  if (ok) notify(key);
  return ok;
};

export const writeJSON = (key: string, value: unknown): boolean => write(key, JSON.stringify(value));

export const remove = (key: string) => {
  if (read(key) === null) return;
  try { store().removeItem(key); } catch { /* blocked */ }
  notify(key);
};

export const keys = (): string[] => {
  const out: string[] = [];
  try {
    const s = store();
    for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k !== null) out.push(k); }
  } catch { /* blocked */ }
  return out;
};

/** Removes every key that starts with `prefix` and is not kept by `keep`. */
export const removeWhere = (prefix: string, keep: (rest: string) => boolean = () => false) => {
  for (const k of keys()) if (k.startsWith(prefix) && !keep(k.slice(prefix.length))) remove(k);
};

/** Calls `fn` with the changed key (null: everything may have changed) until the returned
 * function is called. */
export const subscribe = (fn: Listener): (() => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => notify(e.key));
}
