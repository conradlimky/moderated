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

/** Keys the site writes on its own when it opens (that old data was brought up to date): not the student's. */
const OWN_KEYS = new Set(['moderated.migrated']);
/** True when this device holds nothing of its own worth asking about: no saved key but the Home
 * profile (and the site's own keys), and that without a name. Then a save link is loaded without asking. */
export const isBlank = (mine: Snapshot) => {
  if (Object.keys(mine).some((k) => k !== 'moderated.profile' && !OWN_KEYS.has(k))) return false;
  try { return !JSON.parse(mine['moderated.profile'] || '{}').name; } catch { return true; }
};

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
