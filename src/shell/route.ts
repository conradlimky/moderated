import { useSyncExternalStore } from 'react';

/** The site's tabs, by their address (`#home`, `#calculator` …), in tab-bar order after Home. */
export const TABS = ['home', 'calculator', 'planner', 'timetable', 'resume', 'progress', 'explore'] as const;
export type Tab = (typeof TABS)[number];

/** Older addresses and the tabs they open now: the Grade Predictor's, and the planner's own names
 * for its pages. */
const OLD: Record<string, Tab> = { grades: 'calculator', visualise: 'progress', plan: 'planner' };

/** Which tab an address opens. A save link (`preset=`) opens Home, a shared plan (`i=` / `import=`)
 * the Planner; otherwise the tab (or older address) the address starts with, else Home. */
export const tabFromHash = (hash: string): Tab => {
  const h = hash.replace(/^#/, '');
  if (/(^|&)preset=/.test(h)) return 'home';
  if (/(^|&)(i|import)=/.test(h)) return 'planner';
  const word = h.match(/^[a-z]+/)?.[0] ?? '';
  return TABS.find((t) => t === word) ?? OLD[word] ?? 'home';
};

const listeners = new Set<() => void>();
let current: Tab = typeof location === 'undefined' ? 'home' : tabFromHash(location.hash);
// an older address is rewritten to the tab's own (link data stays for the tab that reads it)
if (typeof location !== 'undefined' && !location.hash.includes('=') && location.hash.slice(1) !== current && location.hash.length > 1) {
  try { history.replaceState(null, '', `#${current}`); } catch { /* address changes blocked */ }
}
const set = (tab: Tab) => {
  if (tab === current) return;
  current = tab;
  listeners.forEach((fn) => fn());
};

/** Opens a tab. The address follows (so a refresh stays on it) unless it still holds link data,
 * which the tab that reads it clears. The address is replaced, not added to the history. */
export const navigate = (tab: Tab) => {
  if (typeof location !== 'undefined' && !location.hash.includes('=')) {
    try { history.replaceState(null, '', `#${tab}`); } catch { /* address changes blocked */ }
  }
  set(tab);
  if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'instant' });
};

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    const tab = tabFromHash(location.hash);
    if (!location.hash.includes('=') && location.hash.slice(1) !== tab) {
      try { history.replaceState(null, '', `#${tab}`); } catch { /* address changes blocked */ }
    }
    set(tab);
  });
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
/** The tab on show; re-renders when it changes. */
export const useRoute = (): Tab => useSyncExternalStore(subscribe, () => current, () => current);
