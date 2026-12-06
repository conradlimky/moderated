import legacy from '@shared/data/rules/legacy-ids.json';
/**
 * Saved data from before the layered programme data. Degrees used to be NUS College-bound
 * ("computer-science-nusc"); they are now plain degrees with NUS College as a modifier, and a
 * double degree is stored as the second degree's id instead of the pairing's id.
 * Runs once per browser; every step is safe to repeat.
 */
import { LEGACY_DDP_IDS } from './compose';
import * as storage from '@shared/storage';

export const LEGACY_MAJOR_IDS: Record<string, string> = legacy.majors;
export const LEGACY_COLLEGE = legacy.college;

export const migrateMajorId = (id: string | null | undefined) => (id ? LEGACY_MAJOR_IDS[id] ?? id : id);
export const migrateDoubleDegreeId = (id: string | null | undefined) => (id ? LEGACY_DDP_IDS[id] ?? id : null);

type Json = Record<string, unknown>;
const read = (key: string): Json | null => storage.readJSON<Json | null>(key, null);
const write = (key: string, value: unknown) => { storage.writeJSON(key, value); };
const keys = storage.keys;

/** Sample plans used real GEN course codes (GEN2001 …) as elective placeholders; GEN is the
 * Communities & Engagement pillar, so they now use UE0001 …. */
const renamePlaceholders = (plan: Json): boolean => {
  const sems = Array.isArray(plan.semesters) ? plan.semesters as { modules?: { code: string; name?: string }[] }[] : [];
  const all = sems.flatMap((s) => s.modules ?? []);
  const taken = new Set(all.map((m) => m.code));
  let n = 0, changed = false;
  for (const m of all) {
    if (!/^GEN200\d$/.test(m.code) || !/^Unrestricted Elective/i.test(m.name ?? '')) continue;
    let code: string;
    do code = `UE${String(++n).padStart(4, '0')}`; while (taken.has(code));
    taken.add(code);
    m.code = code; m.name = 'Unrestricted Elective'; changed = true;
  }
  return changed;
};

export const migrateStorage = () => {
  if (storage.read('moderated.migrated') === '2') return;
  for (const [oldId, newId] of Object.entries(LEGACY_MAJOR_IDS)) {
    const old = read(`studyplan:${oldId}`);
    if (old && !read(`studyplan:${newId}`)) {
      old.majorId = newId;
      old.collegeId = LEGACY_COLLEGE;
      old.doubleDegreeId = migrateDoubleDegreeId(old.doubleDegreeId as string | null);
      write(`studyplan:${newId}`, old);
    }
    if (old) storage.remove(`studyplan:${oldId}`);
  }
  for (const k of keys()) {
    if (k.startsWith('studyplan:') && !['studyplan:profile', 'studyplan:onboarded', 'studyplan:lastMajorId'].includes(k)) {
      const plan = read(k);
      if (plan && typeof plan === 'object' && renamePlaceholders(plan)) write(k, plan);
    }
    // per-degree and per-programme picks and one-off waiver flags follow the new ids
    let m = k.match(/^moderated\.focusAreas:(.+)$/);
    if (m && LEGACY_MAJOR_IDS[m[1]]) { move(k, `moderated.focusAreas:${LEGACY_MAJOR_IDS[m[1]]}`); continue; }
    m = k.match(/^moderated\.bbaMajors:(.+)$/);
    if (m && LEGACY_DDP_IDS[m[1]]) { move(k, `moderated.bbaMajors:${LEGACY_DDP_IDS[m[1]]}`); continue; }
    m = k.match(/^moderated\.ddpWaived:([^:]+):([^:]+)(?::(.+))?$/);
    if (m) { move(k, `moderated.autoWaived:${migrateMajorId(m[1])}:${m[3] ?? 'ES2002'}`); continue; }
  }
  const last = storage.read('studyplan:lastMajorId');
  if (last && LEGACY_MAJOR_IDS[last]) storage.write('studyplan:lastMajorId', LEGACY_MAJOR_IDS[last]);
  // the Home card's own profile is migrated by Home (shell.html), which always loads first
  storage.write('moderated.migrated', '2');
};

function move(from: string, to: string) {
  const v = storage.read(from);
  if (v !== null && storage.read(to) === null) storage.write(to, v);
  storage.remove(from);
}

