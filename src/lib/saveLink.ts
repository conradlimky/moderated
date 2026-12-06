/** Everything the student saved, as one link (`#preset=`) or one file. Ported from
 * legacy/shell.html. The link holds `z` + deflate-raw + base64url, or `j` + plain base64url when
 * the browser can't compress. */
import * as storage from '@shared/storage';

/** Saved keys: anything starting `moderated.` or `studyplan`. NUSMods list caches are fetched again
 * on demand, so they stay out. */
const SAVE_RE = /^(moderated\.|studyplan)/;
const SKIP_RE = /^moderated\.list\./;
export const isSavedKey = (k: string) => SAVE_RE.test(k) && !SKIP_RE.test(k);

export type Snapshot = Record<string, string>;

export const snapshot = (): Snapshot => {
  const o: Snapshot = {};
  for (const k of storage.keys()) if (isSavedKey(k)) { const v = storage.read(k); if (v !== null) o[k] = v; }
  return o;
};

/** Replaces every saved key with the snapshot's, quietly: the caller rebuilds every tab after. */
export const applySnapshot = (data: Snapshot) => storage.quietly(() => {
  for (const k of Object.keys(snapshot())) storage.remove(k);
  for (const [k, v] of Object.entries(data)) if (isSavedKey(k) && typeof v === 'string') storage.write(k, v);
});

const b64u = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = (str: string) => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export const pack = async (obj: unknown): Promise<string> => {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream !== 'undefined') {
    try {
      const st = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      return 'z' + b64u(new Uint8Array(await new Response(st).arrayBuffer()));
    } catch { /* fall back to plain */ }
  }
  return 'j' + b64u(bytes);
};

export const unpack = async (str: string): Promise<unknown> => {
  const bytes = unb64u(str.slice(1));
  if (str[0] === 'z') {
    const st = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return JSON.parse(await new Response(st).text());
  }
  return JSON.parse(new TextDecoder().decode(bytes));
};

/** Whether a snapshot is a plausible save: an object of strings. */
export const isSnapshot = (data: unknown): data is Snapshot =>
  !!data && typeof data === 'object' && !Array.isArray(data) && Object.values(data).every((v) => typeof v === 'string');

/** The `preset=` data in an address, or null. */
export const presetIn = (hash: string) => hash.match(/(?:^#|&)preset=([^&]+)/)?.[1] ?? null;

/** The name a snapshot's Home profile holds. */
export const whoIn = (data: Snapshot) => { try { return JSON.parse(data['moderated.profile'] || '{}').name || ''; } catch { return ''; } };

export const pageURL = () => location.href.split('#')[0];

export const copyText = async (t: string) => {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* fall back */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = t; ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
};

// ── Backup and share links ───────────────────────────────────────────────────────────────────

/** Which kind of link: a full backup (everything; every link made before there were two kinds) or
 * a share link (name, degree, plan, timetable and commitments: no matric number, grades, journal
 * or resume). The kind travels in the packed data under this key. */
export type LinkKind = 'backup' | 'share';
const KIND = '$kind';
export const kindOf = (data: Snapshot): LinkKind => (data[KIND] === 'share' ? 'share' : 'backup');

/** What a saved key holds. One rule for every key, by its name. */
export type KeyGroup = 'profile' | 'academic' | 'timetable' | 'commitments' | 'private' | 'site';
export const keyGroup = (k: string): KeyGroup => {
  if (k === 'moderated.profile') return 'profile';
  if (k.startsWith('studyplan') || k === 'moderated.modules' || /^moderated\.(autoWaived|bridgeRemoved|appliedV)/.test(k)) return 'academic';
  if (k === 'moderated.timetable') return 'timetable';
  if (k === 'moderated.commitments') return 'commitments';
  if (k === 'moderated.migrated' || k === 'moderated.generate' || k.startsWith('moderated.sync.')) return 'site';
  // grades, journal, load settings, resume, overlays of other people, and anything new: private
  return 'private';
};

/** The profile fields that are academic setup (taken by "Load academic plan" and kept in share links). */
const ACADEMIC_PROFILE = ['v', 'matric', 'degree', 'degreeLabel', 'majorId', 'secondDegree', 'doubleDegreeId', 'secondMajorId', 'minorIds', 'admission', 'pathways', 'college'] as const;
const pick = (json: string | undefined, fields: readonly string[]) => {
  try { const o = JSON.parse(json ?? '{}'); return Object.fromEntries(fields.filter((f) => f in o).map((f) => [f, o[f]])); } catch { return {}; }
};

/** A share link's data: the name and academic setup from the profile, the plan, timetable and
 * commitments; the planner's own profile without its matric number. */
export const shareSnapshot = (all: Snapshot = snapshot()): Snapshot => {
  const out: Snapshot = { [KIND]: 'share' };
  for (const [k, v] of Object.entries(all)) {
    const g = keyGroup(k);
    if (g === 'profile') out[k] = JSON.stringify({ ...pick(v, ACADEMIC_PROFILE), ...pick(v, ['name']) });
    else if (k === 'studyplan:profile') out[k] = JSON.stringify({ ...pick(v, ['name', 'year']), matricNumber: '' });
    else if (g === 'academic' || g === 'timetable' || g === 'commitments') out[k] = v;
  }
  return out;
};

export const linkFor = async (kind: LinkKind) => `${pageURL()}#preset=${await pack(kind === 'share' ? shareSnapshot() : snapshot())}`;

/** "Load academic plan": the link's modules, waivers and academic setup replace this device's;
 * everything else here (name, residence, commitments, timetable, grades, journal) stays. */
export const applyAcademic = (data: Snapshot) => storage.quietly(() => {
  const mine = snapshot();
  for (const k of Object.keys(mine)) if (keyGroup(k) === 'academic' && k !== 'studyplan:profile') storage.remove(k);
  // each tab reconciles with the new shared list from scratch: the Calculator's modules stay and
  // join the plan, rather than reading as removed
  storage.removeWhere('moderated.sync.');
  for (const [k, v] of Object.entries(data)) if (isSavedKey(k) && keyGroup(k) === 'academic' && k !== 'studyplan:profile') storage.write(k, v);
  const keep = (() => { try { return JSON.parse(mine['moderated.profile'] ?? '{}'); } catch { return {}; } })();
  for (const f of ACADEMIC_PROFILE) delete keep[f];
  storage.write('moderated.profile', JSON.stringify({ ...keep, ...pick(data['moderated.profile'], ACADEMIC_PROFILE) }));
});

/** What of this device's data a choice would replace, in words, before anything is replaced. */
export const replaced = (mine: Snapshot, how: 'entire' | 'academic'): string[] => {
  const has = (g: KeyGroup) => Object.keys(mine).some((k) => keyGroup(k) === g);
  const modules = (() => { try { return Object.keys(JSON.parse(mine['moderated.modules'] ?? '{}')).length; } catch { return 0; } })();
  const out: string[] = [];
  if (has('academic')) out.push(`your plan${modules ? ` (${modules} module${modules === 1 ? '' : 's'})` : ''} and waivers`);
  if (mine['moderated.profile']) out.push(how === 'entire' ? 'your Home profile' : 'your degree, majors, minors and matriculation term');
  if (how === 'entire') {
    if (has('timetable')) out.push('your timetable');
    if (has('commitments')) out.push('your commitments');
    const priv = Object.keys(mine).filter((k) => keyGroup(k) === 'private');
    if (priv.includes('moderated.v1')) out.push('your Calculator grades');
    if (priv.includes('moderated.journal')) out.push('your journal');
    if (priv.some((k) => k.startsWith('moderated.resume'))) out.push('your resume');
    if (priv.includes('moderated.overlays')) out.push('your overlays');
  }
  return out;
};
