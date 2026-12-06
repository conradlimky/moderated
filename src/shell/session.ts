import { useSyncExternalStore } from 'react';
import { loadProfile } from '../lib/home/profile';
import { migrateStorage } from '../lib/migrate';

/** Saved data from older builds is brought up to date before any tab reads it: Home's profile
 * (an NUS College-bound degree, a pairing id) and the planner's plans. Runs at startup, whichever
 * tab opens first, and again after a save link or save file is loaded. Every step is safe to repeat. */
export const bringUpToDate = () => { loadProfile(); migrateStorage(); };
bringUpToDate();

/** Loading a save link or save file replaces everything saved. Every tab is then built again from
 * the loaded data (the old site dropped its frames for the same reason). */
let generation = 0;
const listeners = new Set<() => void>();
export const reloadApps = () => { bringUpToDate(); generation++; listeners.forEach((fn) => fn()); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const useGeneration = () => useSyncExternalStore(subscribe, () => generation, () => generation);
