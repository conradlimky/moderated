/**
 * The Resume, as pure functions. It is built from what the student already entered (Home, the plan,
 * the Calculator, commitments) and kept under `moderated.resume` with their edits:
 *  - content: every entry has a stable id, fields and an array of bullets. Generated text is worked
 *    out afresh each time; any text the student edited is kept in `edits` and wins over it, and a
 *    point they removed stays removed (`removed`). Changing what a point is made from (the GPA and
 *    Relevant modules choices) brings that point back fresh;
 *  - layout: the order of the sections, and for each section an `order` and an `enabled` array of
 *    entry ids. Reordering or switching entries never touches the content.
 * Private: in save files and backup links, never in a share link.
 */
import * as storage from '@shared/storage';
import type { SyncEntry } from '@shared/moduleSync';
import { addDays, weeksFor } from './calendar';
import { appointments, type Commitment } from './commitments';
import { termStart } from './timetable';
import skillData from '../../shared/data/resume/skills.json';
import university from '../../shared/data/rules/university.json';

/** A degree's usual length in years: its units at a normal load of 40 a year (160 → 4). */
const USUAL_YEARS = Math.ceil(university.degreeUnits / 40);

export const RESUME_KEY = 'moderated.resume';

export const SECTIONS = ['education', 'experience', 'leadership', 'awards', 'projects', 'skills'] as const;
export type BuiltIn = (typeof SECTIONS)[number];
/** A section the app has, or one the student added (`x:<id>`, its title in `custom`). */
export type SectionId = BuiltIn | `x:${string}`;
export const SECTION_TITLES: Record<BuiltIn, string> = {
  education: 'Education', experience: 'Experience', leadership: 'Leadership & Activities', awards: 'Awards & Competitions', projects: 'Projects', skills: 'Skills',
};
/** Which commitment types fill which section. */
const FROM: Partial<Record<SectionId, Commitment['type'][]>> = { experience: ['work'], leadership: ['cca', 'committee'], awards: ['competition'] };

export const FIELDS = ['title', 'dates', 'subtitle', 'location'] as const;
export type Field = (typeof FIELDS)[number];
export interface Bullet { id: string; text: string }
/** An entry as the student made it (Projects, or anything added by hand). */
export interface OwnEntry { id: string; title: string; subtitle: string; dates: string; location: string; bullets: Bullet[] }

/** A contact field the student added under Email and Mobile no.: a kind the page draws an icon for
 * (LinkedIn, Website, GitHub), or one of their own with its own name. */
export const CONTACT_KINDS = ['linkedin', 'website', 'github', 'other'] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];
export const CONTACT_LABELS: Record<ContactKind, string> = { linkedin: 'LinkedIn', website: 'Website', github: 'GitHub', other: 'Other' };
export interface ContactField { id: string; kind: ContactKind; label: string; value: string }
/** Email, Mobile no. and the added fields; `order` and `hidden` hold their ids ('phone', 'email' or a field's id). */
export interface Contact { email: string; phone: string; extra: ContactField[]; order: string[]; hidden: string[] }
/** A line of the contact, in the student's order: its id, kind, name and value, and whether it is shown. */
export interface ContactRow { id: string; kind: ContactKind | 'phone' | 'email'; label: string; value: string; on: boolean }
export const contactRows = (c: Contact): ContactRow[] => {
  const all: ContactRow[] = [
    { id: 'phone', kind: 'phone', label: 'Mobile no.', value: c.phone, on: true }, { id: 'email', kind: 'email', label: 'Email', value: c.email, on: true },
    ...c.extra.map((f) => ({ id: f.id, kind: f.kind, label: f.kind === 'other' ? f.label || 'Other' : CONTACT_LABELS[f.kind], value: f.value, on: true })),
  ];
  return ordered(all.map((x) => x.id), c.order).map((id) => all.find((x) => x.id === id)!).map((x) => ({ ...x, on: !c.hidden.includes(x.id) }));
};
/** What a link is, from its address (an older save kept them all in one text). */
export const kindOfLink = (v: string): ContactKind => (/linkedin\.com/i.test(v) ? 'linkedin' : /github\.com/i.test(v) ? 'github' : 'website');

export interface ResumeState {
  contact: Contact;
  /** text the student edited in a generated entry: `<entry>.<field>` or `<entry>.b.<bullet>` */
  edits: Record<string, string>;
  /** generated points the student removed: `<entry>.b.<bullet>` */
  removed: string[];
  /** bullets the student added to a generated entry */
  added: Record<string, Bullet[]>;
  /** the order of a generated entry's points, as the student dragged them (bullet ids) */
  points: Record<string, string[]>;
  /** sections the student added, with the titles they gave them */
  custom: { id: `x:${string}`; title: string }[];
  /** the student's own titles for the app's sections */
  titles: Partial<Record<BuiltIn, string>>;
  /** entries the student added, by section */
  own: Record<SectionId, OwnEntry[]>;
  layout: {
    sections: SectionId[];
    order: Record<SectionId, string[]>;
    enabled: Record<SectionId, string[]>;
    /** ids the student switched on or off at least once (any other entry is on: a new commitment shows up) */
    seen: Record<SectionId, string[]>;
    /** sections folded shut in the side panel */
    collapsed: SectionId[];
    /** sections switched off: kept, not on the page */
    hidden: SectionId[];
  };
  options: { gpa: boolean; relevant: boolean };
  /** module codes picked for the Relevant modules line */
  relevant: string[];
  /** skills on the resume: picked suggestions and the student's own */
  skills: string[];
  /** the line (group) each of the student's own skills goes on, by skill: "Languages" */
  skillGroups: Record<string, string>;
}

const bySection = <T>(f: () => T) => Object.fromEntries(SECTIONS.map((s) => [s, f()])) as Record<SectionId, T>;
export const blankResume = (): ResumeState => ({
  contact: { email: '', phone: '', extra: [], order: [], hidden: [] }, edits: {}, removed: [], added: {}, points: {}, custom: [], titles: {}, own: bySection(() => []),
  layout: { sections: [...SECTIONS], order: bySection(() => []), enabled: bySection(() => []), seen: bySection(() => []), collapsed: [], hidden: [] },
  options: { gpa: true, relevant: true }, relevant: [], skills: [], skillGroups: {},
});

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const bullets = (v: unknown): Bullet[] => (Array.isArray(v) ? v.filter(isObj).filter((b) => typeof b.id === 'string').map((b) => ({ id: b.id as string, text: str(b.text) })) : []);
const ids = (v: unknown, all: SectionId[]) => Object.fromEntries(all.map((s) => [s, isObj(v) ? strs(v[s]) : []])) as Record<SectionId, string[]>;

export const normalizeResume = (v: unknown): ResumeState => {
  const out = blankResume();
  if (!isObj(v)) return out;
  if (isObj(v.contact)) {
    const c = v.contact;
    const extra = Array.isArray(c.extra)
      ? c.extra.filter(isObj).filter((f) => typeof f.id === 'string').map((f): ContactField => ({
        id: f.id as string, kind: (CONTACT_KINDS as readonly unknown[]).includes(f.kind) ? f.kind as ContactKind : 'other', label: str(f.label), value: str(f.value),
      }))
      // an older save: one text of links, each a field of its own
      : str(c.links).split(/[,\n]/).map((x) => x.trim()).filter(Boolean).map((value, i): ContactField => ({ id: `link${i}`, kind: kindOfLink(value), label: '', value }));
    out.contact = { email: str(c.email), phone: str(c.phone), extra, order: strs(c.order), hidden: strs(c.hidden) };
  }
  if (isObj(v.edits)) {
    const edits = Object.entries(v.edits).filter((e): e is [string, string] => typeof e[1] === 'string');
    // an older save marked a removed point with empty text
    const gone = (k: string, t: string) => t === '' && k.includes('.b.') && !Array.isArray(v.removed);
    out.edits = Object.fromEntries(edits.filter(([k, t]) => !gone(k, t)));
    out.removed = edits.filter(([k, t]) => gone(k, t)).map(([k]) => k);
  }
  out.removed = [...new Set([...out.removed, ...strs(v.removed)])];
  if (isObj(v.added)) out.added = Object.fromEntries(Object.entries(v.added).map(([k, b]) => [k, bullets(b)]));
  if (isObj(v.points)) out.points = Object.fromEntries(Object.entries(v.points).map(([k, b]) => [k, strs(b)]));
  if (Array.isArray(v.custom)) out.custom = v.custom.filter(isObj).filter((c) => typeof c.id === 'string' && c.id.startsWith('x:')).map((c) => ({ id: c.id as `x:${string}`, title: str(c.title) }));
  if (isObj(v.titles)) out.titles = Object.fromEntries(Object.entries(v.titles).filter((e): e is [BuiltIn, string] => (SECTIONS as readonly string[]).includes(e[0]) && typeof e[1] === 'string'));
  const all: SectionId[] = [...SECTIONS, ...out.custom.map((c) => c.id)];
  const own = isObj(v.own) ? v.own : {};
  for (const s of all) out.own[s] = (Array.isArray(own[s]) ? own[s] as unknown[] : []).filter(isObj).filter((e) => typeof e.id === 'string')
    .map((e) => ({ id: e.id as string, title: str(e.title), subtitle: str(e.subtitle), dates: str(e.dates), location: str(e.location), bullets: bullets(e.bullets) }));
  const layout = isObj(v.layout) ? v.layout : {};
  const secs = strs(layout.sections).filter((s): s is SectionId => (all as string[]).includes(s));
  out.layout = { sections: [...new Set([...secs, ...all])], order: ids(layout.order, all), enabled: ids(layout.enabled, all), seen: ids(layout.seen, all),
    collapsed: strs(layout.collapsed).filter((s): s is SectionId => (all as string[]).includes(s)), hidden: strs(layout.hidden).filter((s): s is SectionId => (all as string[]).includes(s)) };
  if (isObj(v.options)) out.options = { gpa: v.options.gpa !== false, relevant: v.options.relevant !== false };
  out.relevant = strs(v.relevant);
  out.skills = strs(v.skills);
  if (isObj(v.skillGroups)) out.skillGroups = Object.fromEntries(Object.entries(v.skillGroups).filter((e): e is [string, string] => typeof e[1] === 'string' && !!e[1].trim()));
  // an older save had one Skills line, which the student may have edited: its skills become theirs
  const line = out.edits['skills.subtitle'];
  if (line !== undefined) {
    const { 'skills.subtitle': _, ...edits } = out.edits;
    out.edits = edits;
    out.skills = [...new Set(line.split(',').map((x) => x.trim()).filter(Boolean))];
  }
  return out;
};
export const readResume = () => normalizeResume(storage.readJSON<unknown>(RESUME_KEY, null));
export const writeResume = (s: ResumeState) => { storage.writeJSON(RESUME_KEY, s); };

// ── dates ───────────────────────────────────────────────────────────────────────────────────────

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Aug 2026" */
export const monthYear = (iso: string) => `${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;

/** The first and last day of a term ("2026-2027:1"; the breaks ":dec" and ":mayjul" too), from NUS's
 * calendar files, or the usual pattern for a year without one. */
export const termDates = (term: string): { from: string; to: string } => {
  const ay = term.slice(0, 9), part = term.slice(10), y = +ay.slice(0, 4);
  if (part === 'dec') return { from: `${y}-12-01`, to: `${y}-12-31` };
  if (part === 'mayjul') return { from: `${y + 1}-05-01`, to: `${y + 1}-07-31` };
  const sem = +part;
  const weeks = weeksFor(ay, sem);
  if (weeks.length) return { from: weeks[0].monday, to: addDays(weeks[weeks.length - 1].monday, 6) };
  const from = termStart(ay, sem).date;
  return { from, to: addDays(from, (sem <= 2 ? 17 : 6) * 7 - 1) };
};

/** A date range for a set of terms: "Aug 2025 – Present", "Jan 2026 – Apr 2026", "May 2027". */
export const termRange = (terms: string[], today: string) => {
  if (!terms.length) return '';
  const spans = terms.map(termDates);
  const from = spans.reduce((a, s) => (s.from < a ? s.from : a), spans[0].from);
  const to = spans.reduce((a, s) => (s.to > a ? s.to : a), spans[0].to);
  if (from <= today && to >= today) return `${monthYear(from)} – Present`;
  return monthYear(from) === monthYear(to) ? monthYear(from) : `${monthYear(from)} – ${monthYear(to)}`;
};
/** Whether a set of terms has begun by today (a resume describes what has been done). */
export const begun = (terms: string[], today: string) => terms.some((t) => termDates(t).from <= today);

// ── content ─────────────────────────────────────────────────────────────────────────────────────

/** What the Resume reads from the rest of the app. */
export interface Sources {
  name: string;
  /** the degrees, the home one first */
  degrees: DegreeSource[];
  secondMajor?: string;
  minors: string[];
  college?: string | null;
  matric?: string;
  /** the plan's modules (year of study, semester) */
  modules: SyncEntry[];
  commitments: Commitment[];
  /** GPA over released grades, if any */
  gpa: number | null;
  today: string;
}

/** A degree: its name and label on Home ("BComp (Hons)", "Computer Science"), the majors picked
 * within it (a BBA major), and the module codes its requirements and majors name. */
export interface DegreeSource { name: string; label: string; majors?: string[]; codes?: string[] }

/** A generated entry, before the student's edits. `under`: drawn as another line of the entry above
 * it (a double degree's second degree, under the university). */
export interface Generated { id: string; fields: Record<Field, string>; bullets: Bullet[]; under?: boolean }

const ayOf = (matric: string, year: number) => { const a = +matric.slice(0, 4) + year - 1; return `${a}-${a + 1}`; };

/** Every module in the plan, in the order they are taken. */
export const planModules = (src: Sources) =>
  !src.matric ? [] : [...src.modules].sort((a, b) => a.year - b.year || a.sem - b.sem || a.code.localeCompare(b.code));

/** The line a skill goes on under Skills: the student's own group for it, else its group in the
 * skills data, else "Skills". */
export const skillGroup = (r: ResumeState, skill: string) =>
  r.skillGroups[skill]?.trim() || skillData.skills.find((s) => s.skill === skill)?.group || 'Skills';
/** Every group in the skills data and the student's own, A to Z. */
export const skillGroupNames = (r: ResumeState) => [...new Set([...skillData.skills.map((s) => s.group), ...Object.values(r.skillGroups)])].sort();

/** Skills suggested by module titles (one rule: a skill's word appears in a title), A to Z. */
export const suggestSkills = (mods: SyncEntry[]) => skillData.skills
  .filter((s) => mods.some((m) => s.words.some((w) => m.title.toLowerCase().includes(w))))
  .map((s) => s.skill).sort();

const and = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** The full name of each award in a degree's name ("BComp (Hons)" → "Bachelor of Computing"). */
const AWARDS: Record<string, string> = {
  BA: 'Bachelor of Arts', BBA: 'Bachelor of Business Administration', BComp: 'Bachelor of Computing', BEng: 'Bachelor of Engineering',
  BES: 'Bachelor of Environmental Studies', BMus: 'Bachelor of Music', BPharm: 'Bachelor of Pharmacy', BSc: 'Bachelor of Science',
  BSocSci: 'Bachelor of Social Sciences', LLB: 'Bachelor of Laws',
};
/** A degree as a resume writes it: its awards in full, then "in" its majors, else its label, unless the
 * name already says it ("Bachelor of Business Administration in Applied Business Analytics"). */
export const degreeLine = (d: DegreeSource) => {
  const name = d.name.replace(/\s*\([^)]*\)/g, '').split(/\s*\/\s*/).map((x) => AWARDS[x.trim()] ?? x.trim()).join(' / ');
  const subject = d.majors?.length ? and(d.majors) : d.label;
  return name.toLowerCase().includes(subject.toLowerCase()) ? name : `${name} in ${subject}`;
};
/** The base of a module code, without its letter suffix (CS1231S → CS1231). */
const base = (code: string) => code.replace(/[A-Z]+$/, '');
const names = (codes: string[] | undefined, code: string) => !!codes?.some((c) => c === code || base(c) === base(code));

/** The education entry: NUS and the home degree with its second major, minors and college; a second
 * degree as a line of its own under it. Each degree has the years, and the relevant modules its
 * requirements name (the home degree has those no other degree names, and the GPA). */
const education = (src: Sources, r: ResumeState): Generated[] => {
  if (!src.degrees.length && !src.matric) return [];
  const [home, ...others] = src.degrees;
  const parts = [
    home && degreeLine(home),
    src.secondMajor && `Second Major in ${src.secondMajor}`,
    src.minors.length && `${src.minors.length > 1 ? 'Minors' : 'Minor'} in ${and(src.minors)}`,
  ].filter(Boolean) as string[];
  let dates = '';
  if (src.matric) {
    const start = termDates(`${src.matric}:1`).from;
    // expected graduation: the plan's last term, but never before the degree's usual length
    const last = src.modules.reduce((a, m) => Math.max(a, m.year * 10 + Math.min(m.sem, 2)), USUAL_YEARS * 10 + 2);
    const endTerm = `${ayOf(src.matric, Math.floor(last / 10))}:${last % 10}`;
    const end = termDates(endTerm).to;
    dates = `${monthYear(start)} – ${monthYear(end)}${end >= src.today ? ' (expected)' : ''}`;
  }
  const mods = r.options.relevant ? planModules(src).filter((m) => r.relevant.includes(m.code)) : [];
  const degreeOf = (code: string) => Math.max(0, others.findIndex((d) => names(d.codes, code) && !names(home?.codes, code)) + 1);
  const relevant = (i: number): Bullet[] => {
    const mine = mods.filter((m) => degreeOf(m.code) === i);
    return mine.length ? [{ id: 'relevant', text: `Relevant modules: ${mine.map((m) => m.title).join(', ')}` }] : [];
  };
  const gpa: Bullet[] = r.options.gpa && src.gpa !== null ? [{ id: 'gpa', text: `GPA: ${src.gpa.toFixed(2)} / 5.00` }] : [];
  return [
    { id: 'edu:nus', fields: { title: 'National University of Singapore', dates, subtitle: [parts.join(', '), src.college].filter(Boolean).join('; '), location: 'Singapore' }, bullets: [...gpa, ...relevant(0)] },
    ...others.map((d, i): Generated => ({ id: `edu:nus:${i + 2}`, under: true, fields: { title: '', dates, subtitle: degreeLine(d), location: '' }, bullets: relevant(i + 1) })),
  ];
};

/** The place every entry of a section has, generated or added: CCAs and committees are at NUS. */
export const SECTION_PLACE: Partial<Record<SectionId, string>> = { leadership: 'National University of Singapore' };

/** A commitment's entry: its role and organisation, its terms as dates, its notes as bullets. */
const fromCommitment = (c: Commitment, today: string, place = ''): Generated => ({
  id: `c:${c.id}`,
  fields: {
    title: c.role || c.name,
    dates: termRange(c.terms, today),
    subtitle: c.role ? [c.org, c.name].find((x) => x && x !== c.role) ?? '' : c.org ?? '',
    location: place,
  },
  bullets: (c.notes ?? '').split('\n').map((t) => t.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean).map((text, i) => ({ id: `n${i}`, text })),
});

/** The last day of a set of terms (newest entries first). */
const latest = (terms: string[]) => terms.map((t) => termDates(t).to).sort().pop() ?? '';

/** Every generated entry, by section: what the app's data says, before edits and layout. */
export const generate = (src: Sources, r: ResumeState): Record<SectionId, Generated[]> => {
  const out = bySection<Generated[]>(() => []);
  out.education = education(src, r);
  for (const s of SECTIONS) {
    const types = FROM[s];
    if (types) out[s] = appointments(src.commitments).filter((c) => types.includes(c.type) && begun(c.terms, src.today))
      .sort((a, b) => latest(b.terms).localeCompare(latest(a.terms)) || a.name.localeCompare(b.name))
      .map((c) => fromCommitment(c, src.today, SECTION_PLACE[s]));
  }
  // a line per group, in the order the student first picked a skill of it
  const groups = [...new Set(r.skills.map((s) => skillGroup(r, s)))];
  out.skills = groups.map((g) => ({ id: `skills:${g}`, fields: { title: g, dates: '', subtitle: r.skills.filter((s) => skillGroup(r, s) === g).join(', '), location: '' }, bullets: [] }));
  return out;
};

/** An entry as the page shows it: the student's edits over the generated text. */
export interface Shown {
  id: string;
  own: boolean;
  fields: Record<Field, string>;
  bullets: (Bullet & { added: boolean })[];
  on: boolean;
  /** drawn as another line of the entry above it */
  under?: boolean;
}

export const applyEdits = (g: Generated, r: ResumeState): Shown => {
  const fields = { ...g.fields };
  for (const f of FIELDS) fields[f] = r.edits[`${g.id}.${f}`] ?? fields[f];
  const gen = g.bullets.filter((b) => !r.removed.includes(`${g.id}.b.${b.id}`))
    .map((b) => ({ id: b.id, text: r.edits[`${g.id}.b.${b.id}`] ?? b.text, added: false }));
  const all = [...gen, ...(r.added[g.id] ?? []).map((b) => ({ ...b, added: true }))];
  const order = ordered(all.map((b) => b.id), r.points[g.id] ?? []);
  return { id: g.id, own: false, fields, bullets: order.map((id) => all.find((b) => b.id === id)!), on: true, ...(g.under ? { under: true } : {}) };
};

/** A generated point made afresh in every entry (its edits and removal dropped): after the student
 * changes what it is made from, such as "gpa" or "relevant". */
export const freshPoint = (r: ResumeState, bullet: string): ResumeState => {
  const mine = (k: string) => k.endsWith(`.b.${bullet}`);
  return { ...r, edits: Object.fromEntries(Object.entries(r.edits).filter(([k]) => !mine(k))), removed: r.removed.filter((k) => !mine(k)) };
};
/** Moves a point of an entry to another place among its points (`to` is its new index). */
export const movePoint = (r: ResumeState, s: SectionId, e: Shown, id: string, to: number): ResumeState => {
  const list = e.bullets.map((b) => b.id).filter((x) => x !== id);
  list.splice(Math.max(0, Math.min(to, list.length)), 0, id);
  if (e.own) return { ...r, own: { ...r.own, [s]: r.own[s].map((o) => (o.id === e.id ? { ...o, bullets: list.map((x) => o.bullets.find((b) => b.id === x)!).filter(Boolean) } : o)) } };
  return { ...r, points: { ...r.points, [e.id]: list } };
};

/** Ids in the order the student set; entries they never placed follow in their natural order. */
export const ordered = (ids: string[], order: string[]) => [...order.filter((x) => ids.includes(x)), ...ids.filter((x) => !order.includes(x))];
/** Whether an entry is on: as the student set it, else on (so a new commitment shows up). */
export const isOn = (r: ResumeState, s: SectionId, id: string) => !r.layout.seen[s].includes(id) || r.layout.enabled[s].includes(id);

export const setOn = (r: ResumeState, s: SectionId, id: string, on: boolean): ResumeState => ({
  ...r, layout: {
    ...r.layout,
    enabled: { ...r.layout.enabled, [s]: on ? [...new Set([...r.layout.enabled[s], id])] : r.layout.enabled[s].filter((x) => x !== id) },
    seen: { ...r.layout.seen, [s]: [...new Set([...r.layout.seen[s], id])] },
  },
});
/** Moves an entry to another place among those shown (`to` is its new index). */
export const moveEntry = (r: ResumeState, s: SectionId, all: string[], id: string, to: number): ResumeState => {
  const list = ordered(all, r.layout.order[s]).filter((x) => x !== id);
  list.splice(Math.max(0, Math.min(to, list.length)), 0, id);
  return { ...r, layout: { ...r.layout, order: { ...r.layout.order, [s]: list } } };
};
/** A new section of the student's own, last, titled as they type (`id` starts `x:`). */
export const addSection = (r: ResumeState, id: `x:${string}`, title = ''): ResumeState => ({
  ...r, custom: [...r.custom, { id, title }], own: { ...r.own, [id]: [] },
  layout: { ...r.layout, sections: [...r.layout.sections, id], order: { ...r.layout.order, [id]: [] }, enabled: { ...r.layout.enabled, [id]: [] }, seen: { ...r.layout.seen, [id]: [] } },
});
/** Any section's title, as the student types it (empty: the app's title, or "New section"). */
export const renameSection = (r: ResumeState, id: SectionId, title: string): ResumeState => (id.startsWith('x:')
  ? { ...r, custom: r.custom.map((c) => (c.id === id ? { ...c, title } : c)) }
  : { ...r, titles: { ...r.titles, [id]: title } });
/** Deletes a section the student added, with its entries. */
export const removeSection = (r: ResumeState, id: SectionId): ResumeState => {
  const drop = <T>(o: Record<SectionId, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id)) as Record<SectionId, T>;
  return { ...r, custom: r.custom.filter((c) => c.id !== id), own: drop(r.own),
    layout: { sections: r.layout.sections.filter((x) => x !== id), order: drop(r.layout.order), enabled: drop(r.layout.enabled), seen: drop(r.layout.seen), collapsed: r.layout.collapsed.filter((x) => x !== id), hidden: r.layout.hidden.filter((x) => x !== id) } };
};
/** A section's title: the app's, or the one the student gave theirs. */
export const sectionTitle = (r: ResumeState, s: SectionId) => (s.startsWith('x:') ? r.custom.find((c) => c.id === s)?.title : r.titles[s as BuiltIn])?.trim()
  || (s.startsWith('x:') ? 'New section' : SECTION_TITLES[s as BuiltIn]);
export const moveSection = (r: ResumeState, s: SectionId, to: number): ResumeState => {
  const list = r.layout.sections.filter((x) => x !== s);
  list.splice(Math.max(0, Math.min(to, list.length)), 0, s);
  return { ...r, layout: { ...r.layout, sections: list } };
};

/** The resume as shown: each section's entries, edited, in order, with whether each is on. */
export const build = (src: Sources, r: ResumeState) => {
  const gen = generate(src, r);
  return r.layout.sections.map((s) => {
    const all: Shown[] = [
      ...(gen[s] ?? []).map((g) => applyEdits(g, r)),
      ...(r.own[s] ?? []).map((e): Shown => ({ id: e.id, own: true, fields: { title: e.title, dates: e.dates, subtitle: e.subtitle, location: e.location }, bullets: e.bullets.map((b) => ({ ...b, added: true })), on: true })),
    ];
    const order = ordered(all.map((e) => e.id), r.layout.order[s]);
    return { id: s, title: sectionTitle(r, s), custom: s.startsWith('x:'), on: !r.layout.hidden.includes(s), entries: order.map((id) => all.find((e) => e.id === id)!).map((e) => ({ ...e, on: isOn(r, s, e.id) })) };
  });
};

/** Where the dates go: in Education, beside the degree (the place beside the university, as in
 * Jake's Resume); elsewhere beside the title. */
export const datesBeside = (s: SectionId) => s === 'education';

// ── LaTeX ───────────────────────────────────────────────────────────────────────────────────────

/** Text made safe for LaTeX: its special characters written as commands. */
export const texEscape = (t: string) => t
  .replace(/\\/g, '\u0000')
  .replace(/([&%$#_{}])/g, '\\$1')
  .replace(/~/g, '\\textasciitilde{}')
  .replace(/\^/g, '\\textasciicircum{}')
  .replace(/</g, '\\textless{}').replace(/>/g, '\\textgreater{}')
  .replace(/\u0000/g, '\\textbackslash{}')
  .replace(/–/g, '--').replace(/—/g, '---')
  .replace(/‘/g, '`').replace(/’/g, "'").replace(/“/g, '``').replace(/”/g, "''")
  .replace(/…/g, '\\ldots{}').replace(/[\u00a0\u2007\u202f]/g, ' ');

/** Bold in a point: the text between two `**`, made bold on the page and in the .tex. */
export const boldParts = (t: string): { text: string; bold: boolean }[] => {
  const parts = t.split('**');
  // an unclosed ** is only text
  if (parts.length % 2 === 0) parts.splice(-2, 2, `${parts[parts.length - 2]}**${parts[parts.length - 1]}`);
  return parts.map((text, i) => ({ text, bold: i % 2 === 1 })).filter((p) => p.text);
};
const fromParts = (parts: { text: string; bold: boolean }[]) => {
  const merged: { text: string; bold: boolean }[] = [];
  for (const p of parts) { const last = merged[merged.length - 1]; if (last && last.bold === p.bold) last.text += p.text; else if (p.text) merged.push({ ...p }); }
  return merged.map((p) => (p.bold ? `**${p.text}**` : p.text)).join('');
};
/** Bold or not, characters `a` to `b` of a point's plain text (nothing selected: the word at `a`):
 * all bold already, they stop being bold; otherwise they all become bold. */
export const toggleBold = (t: string, a: number, b: number) => {
  const chars = boldParts(t).flatMap((p) => [...p.text].map((c) => ({ c, bold: p.bold })));
  let lo = Math.max(0, Math.min(a, b)), hi = Math.min(chars.length, Math.max(a, b));
  if (lo === hi) {
    const word = (i: number) => i >= 0 && i < chars.length && /\S/.test(chars[i].c);
    while (word(lo - 1)) lo--;
    while (word(hi)) hi++;
  }
  if (lo >= hi) return t;
  const on = !chars.slice(lo, hi).every((x) => x.bold);
  return fromParts(chars.map((x, i) => ({ text: x.c, bold: i >= lo && i < hi ? on : x.bold })));
};
const texRich = (t: string) => boldParts(t).map((p) => (p.bold ? `\\textbf{${texEscape(p.text)}}` : texEscape(p.text))).join('');

/** The resume as a LaTeX file in the style of Jake's Resume (MIT licence, github.com/jakegut/resume). */
/** The contact line's icon in LaTeX (fontawesome5), as on the page. */
const TEX_ICON: Record<ContactKind | 'phone' | 'email', string> = { phone: '\\faPhone', email: '\\faEnvelope', linkedin: '\\faLinkedin', website: '\\faGlobe', github: '\\faGithub', other: '\\faLink' };
/** The contact line as printed: the rows shown and filled in, in order. */
export const contactItems = (c: Contact) => contactRows(c).filter((x) => x.on && x.value.trim());

export const toTex = (name: string, contact: Contact, sections: ReturnType<typeof build>) => {
  const e = texEscape;
  const head = contactItems(contact).map((x) => `${TEX_ICON[x.kind]}~${e(x.value)}`).join(' $|$ ');
  const body = sections.map((s) => {
    if (!s.on) return '';
    const entries = s.entries.filter((x) => x.on);
    if (!entries.length) return '';
    if (s.id === 'skills') return `\\section{${e(s.title)}}\n\\begin{itemize}[leftmargin=0.15in, label={}]\n  \\small{\\item{\n${entries.map((x) => `    \\textbf{${e(x.fields.title)}}{: ${e(x.fields.subtitle)}}`).join(' \\\\\n')}\n  }}\n\\end{itemize}\n`;
    const items = entries.map((x) => {
      const bl = x.bullets.filter((b) => b.text.trim());
      const f = x.fields, [right, subRight] = datesBeside(s.id) ? [f.location, f.dates] : [f.dates, f.location];
      const head = x.under ? `  \\resumeSubSubheading\n    {${e(f.subtitle)}}{${e(f.dates)}}\n`
        : `  \\resumeSubheading\n    {${e(f.title)}}{${e(right)}}\n    {${e(f.subtitle)}}{${e(subRight)}}\n`;
      return `${head}${bl.length ? `    \\resumeItemListStart\n${bl.map((b) => `      \\resumeItem{${texRich(b.text)}}`).join('\n')}\n    \\resumeItemListEnd\n` : ''}`;
    }).join('');
    return `\\section{${e(s.title)}}\n  \\resumeSubHeadingListStart\n${items}  \\resumeSubHeadingListEnd\n`;
  }).filter(Boolean).join('\n');
  return `%-------------------------
% Resume in LaTeX, made by Moderated
% Layout after Jake's Resume by Jake Gutierrez (MIT licence): https://github.com/jakegut/resume
%-------------------------
\\documentclass[a4paper,11pt]{article}
\\usepackage{latexsym}
\\usepackage[a4paper,margin=0.5in]{geometry}
\\usepackage{titlesec}
\\usepackage{marvosym}
\\usepackage[usenames,dvipsnames]{color}
\\usepackage{enumitem}
\\usepackage[hidelinks]{hyperref}
\\usepackage{fancyhdr}
\\usepackage[english]{babel}
\\usepackage{tabularx}
\\usepackage{fontawesome5}
\\pagestyle{fancy}
\\fancyhf{}
\\renewcommand{\\headrulewidth}{0pt}
\\renewcommand{\\footrulewidth}{0pt}
\\urlstyle{same}
\\raggedbottom
\\raggedright
\\setlength{\\tabcolsep}{0in}
\\titleformat{\\section}{\\vspace{-4pt}\\scshape\\raggedright\\large}{}{0em}{}[\\color{black}\\titlerule \\vspace{-5pt}]
\\newcommand{\\resumeItem}[1]{\\item\\small{{#1 \\vspace{-2pt}}}}
\\newcommand{\\resumeSubheading}[4]{
  \\vspace{-2pt}\\item
    \\begin{tabular*}{0.97\\textwidth}[t]{l@{\\extracolsep{\\fill}}r}
      \\textbf{#1} & #2 \\\\
      \\textit{\\small#3} & \\textit{\\small #4} \\\\
    \\end{tabular*}\\vspace{-7pt}
}
\\newcommand{\\resumeSubSubheading}[2]{
    \\item
    \\begin{tabular*}{0.97\\textwidth}{l@{\\extracolsep{\\fill}}r}
      \\textit{\\small#1} & \\textit{\\small #2} \\\\
    \\end{tabular*}\\vspace{-7pt}
}
\\renewcommand\\labelitemii{$\\vcenter{\\hbox{\\tiny$\\bullet$}}$}
\\newcommand{\\resumeSubHeadingListStart}{\\begin{itemize}[leftmargin=0.15in, label={}]}
\\newcommand{\\resumeSubHeadingListEnd}{\\end{itemize}}
\\newcommand{\\resumeItemListStart}{\\begin{itemize}}
\\newcommand{\\resumeItemListEnd}{\\end{itemize}\\vspace{-5pt}}

\\begin{document}

\\begin{center}
    \\textbf{\\Huge \\scshape ${e(name)}} \\\\ \\vspace{1pt}
    \\small ${head}
\\end{center}

${body}
\\end{document}
`;
};
