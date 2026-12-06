import legacy from '@shared/data/rules/legacy-ids.json';
/**
 * Saved data from before the layered programme data. Degrees used to be NUS College-bound
 * ("computer-science-nusc"); they are now plain degrees with NUS College as a modifier, and a
 * double degree is stored as the second degree's id instead of the pairing's id.
 * Runs once per browser; every step is safe to repeat.
 */
import { LEGACY_DDP_IDS } from './compose';

export const LEGACY_MAJOR_IDS: Record<string, string> = legacy.majors;
export const LEGACY_COLLEGE = legacy.college;

export const migrateMajorId = (id: string | null | undefined) => (id ? LEGACY_MAJOR_IDS[id] ?? id : id);
export const migrateDoubleDegreeId = (id: string | null | undefined) => (id ? LEGACY_DDP_IDS[id] ?? id : null);

type Json = Record<string, unknown>;
const read = (key: string): Json | null => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ } };
const keys = () => { const out: string[] = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k) out.push(k); } } catch { /* blocked */ } return out; };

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
  try {
    if (localStorage.getItem('moderated.migrated') === '2') return;
  } catch { return; }
  for (const [oldId, newId] of Object.entries(LEGACY_MAJOR_IDS)) {
    const old = read(`studyplan:${oldId}`);
    if (old && !read(`studyplan:${newId}`)) {
      old.majorId = newId;
      old.collegeId = LEGACY_COLLEGE;
      old.doubleDegreeId = migrateDoubleDegreeId(old.doubleDegreeId as string | null);
      write(`studyplan:${newId}`, old);
    }
    if (old) try { localStorage.removeItem(`studyplan:${oldId}`); } catch { /* blocked */ }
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
  try {
    const last = localStorage.getItem('studyplan:lastMajorId');
    if (last && LEGACY_MAJOR_IDS[last]) localStorage.setItem('studyplan:lastMajorId', LEGACY_MAJOR_IDS[last]);
  } catch { /* blocked */ }
  // the Home card's own profile is migrated by Home (shell.html), which always loads first
  try { localStorage.setItem('moderated.migrated', '2'); } catch { /* blocked */ }
};

function move(from: string, to: string) {
  try {
    const v = localStorage.getItem(from);
    if (v !== null && localStorage.getItem(to) === null) localStorage.setItem(to, v);
    localStorage.removeItem(from);
  } catch { /* blocked */ }
}

