import { useSyncExternalStore } from 'react';

/** Loading a save link or save file replaces everything saved. Every tab is then built again from
 * the loaded data (the old site dropped its frames for the same reason). */
let generation = 0;
const listeners = new Set<() => void>();
export const reloadApps = () => { generation++; listeners.forEach((fn) => fn()); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const useGeneration = () => useSyncExternalStore(subscribe, () => generation, () => generation);
