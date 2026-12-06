import { useSyncExternalStore } from 'react';

/** The site's tabs, by their address (`#home`, `#grades` …). Progress and Explore are pages of the
 * Module Planner with their own buttons in the tab bar, as in the old site. */
export const TABS = ['home', 'grades', 'planner', 'timetable', 'progress', 'explore'] as const;
export type Tab = (typeof TABS)[number];

/** Which tab an address opens. A save link (`preset=`) opens Home, a shared plan (`i=` / `import=`)
 * the Module Planner; otherwise the tab the address starts with, else Home. */
export const tabFromHash = (hash: string): Tab => {
  const h = hash.replace(/^#/, '');
  if (/(^|&)preset=/.test(h)) return 'home';
  if (/(^|&)(i|import)=/.test(h)) return 'planner';
  return TABS.find((t) => h.startsWith(t)) ?? 'home';
};

/** The Module Planner's page for a tab, or null when the tab is not one of its pages. */
export const plannerPageOf = (tab: Tab) =>
  tab === 'planner' ? 'home' as const : tab === 'progress' ? 'visualise' as const : tab === 'explore' ? 'explore' as const : null;

const listeners = new Set<() => void>();
let current: Tab = typeof location === 'undefined' ? 'home' : tabFromHash(location.hash);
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
  window.addEventListener('hashchange', () => set(tabFromHash(location.hash)));
}

const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
/** The tab on show; re-renders when it changes. */
export const useRoute = (): Tab => useSyncExternalStore(subscribe, () => current, () => current);
