/** Explore's modules: every module NUS offers this year (shared/data/modules.json, from NUSMods), in the
 * same cards as programmes, narrowed by the search (code or title), faculties, levels and semesters, a
 * page at a time, and the residences picked (a residence's own modules; NUS-wide: the rest). A module taught in lettered sections (ACC1701A, B…: one title) is one card. Each card
 * carries its tags (Bridging, Sections, Common curriculum, the degrees that name it; src/lib/moduleTags.ts),
 * filtered by the tags picked (any of them) and one degree. Each opens its details, with its reviews. */
import { useEffect, useMemo, useState } from 'react';
import type { StudentSemester } from '@shared/types';
import { NUS_WIDE } from '../lib/ccas';
import { tagIndex, tagsOfModule, type TaggingProgramme } from '../lib/moduleTags';
import { CourseDetailModal } from './CourseDetailModal';
import { GalleryCard } from './ExploreGallery';
import { ShowMore, usePage } from './ShowMore';

/** [code, title, AU, faculty index (-1: a residence's module), semesters, residence index?] (scripts/update-modules.ts) */
type Row = [string, string, number, number, number[], number?];
export interface ModuleList { year: string; faculties: string[]; residences: { id: string; name: string }[]; modules: Row[] }
/** A card: a module, or a module's run of sections under its own code. A residence's own module (NUS
 * College's, a residential college's) has that residence and no faculty. */
export interface ModuleEntry { code: string; name: string; units: number; faculty?: string; residence?: { id: string; name: string }; sems: number[]; sections: string[] }

let loaded: Promise<ModuleList> | null = null;
export const loadModules = () => (loaded ??= import('@shared/data/modules.json').then((m) => (m.default ?? m) as unknown as ModuleList));

/** A search's matches among modules: code or title. */
export const moduleMatches = (list: ModuleList, query: string) => {
  const q = query.trim().toLowerCase();
  return list.modules.some(([code, name]) => code.toLowerCase().includes(q) || name.toLowerCase().includes(q));
};

// the code before the letter may end in a letter itself: ACC1701XA is a section of ACC1701X
const SECTION = /^(.+\d[A-Z]?)([A-Z])$/;
/** One entry a module: lettered codes with one title, from A on, are sections of the code before the letter. */
export const moduleEntries = (list: ModuleList): ModuleEntry[] => {
  const byCode = new Map(list.modules.map((r) => [r[0], r]));
  const isSection = (code: string, name: string) => {
    const m = SECTION.exec(code);
    return !!m && byCode.get(`${m[1]}A`)?.[1] === name && (m[2] === 'A' || byCode.get(`${m[1]}${String.fromCharCode(m[2].charCodeAt(0) - 1)}`)?.[1] === name);
  };
  const out = new Map<string, ModuleEntry>();
  for (const [code, name, units, f, sems, r] of list.modules) {
    const base = isSection(code, name) ? SECTION.exec(code)![1] : code;
    const e = out.get(base);
    if (e && base !== code) { e.sections.push(code); e.sems = [...new Set([...e.sems, ...sems])].sort(); continue; }
    if (!e) out.set(base, { code: base, name, units, ...(f >= 0 ? { faculty: list.faculties[f] } : {}), ...(r !== undefined ? { residence: list.residences[r] } : {}),
      sems, sections: base === code ? [] : [code] });
  }
  return [...out.values()];
};

export const MODULE_LEVELS: [string, string][] = [['1', '1000'], ['2', '2000'], ['3', '3000'], ['4', '4000'], ['5', '5000+']];
export const MODULE_SEMS: [string, string][] = [['1', 'Semester 1'], ['2', 'Semester 2'], ['3', 'Special Term 1'], ['4', 'Special Term 2']];
const SEM_SHORT: Record<number, string> = { 1: 'Sem 1', 2: 'Sem 2', 3: 'ST1', 4: 'ST2' };
const levelOf = (code: string) => { const d = /\d/.exec(code)?.[0] ?? '0'; return d >= '5' ? '5' : d; };

export const ModuleGallery = ({ semesters, programmes, query, faculties, residences, levels, sems, tags, degree }: {
  semesters: StudentSemester[]; programmes: TaggingProgramme[]; query: string; faculties: string[];
  /** residence ids picked; NUS_WIDE: modules tied to no residence */
  residences: string[]; levels: string[]; sems: string[];
  /** kind tags picked (any of them); `degree`: one programme's tag, or none */
  tags: string[]; degree: string;
}) => {
  const [entries, setEntries] = useState<ModuleEntry[]>([]);
  const [open, setOpen] = useState<ModuleEntry | null>(null);
  useEffect(() => { let live = true; loadModules().then((l) => { if (live) setEntries(moduleEntries(l)); }); return () => { live = false; }; }, []);
  const [count, more] = usePage(JSON.stringify([query, faculties, residences, levels, sems, tags, degree]));
  const index = useMemo(() => tagIndex(programmes), [programmes]);
  const tagged = useMemo(() => entries.map((e) => ({ ...e, tags: tagsOfModule(index, e.code, e.sections) })), [entries, index]);

  const planned = useMemo(() => new Set(semesters.flatMap((s) => s.modules.map((m) => m.code))), [semesters]);
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => tagged.filter((e) => (!q || e.code.toLowerCase().includes(q) || e.name.toLowerCase().includes(q))
    && (!faculties.length || (!!e.faculty && faculties.includes(e.faculty)))
    && (!residences.length || residences.includes(e.residence?.id ?? NUS_WIDE))
    && (!levels.length || levels.includes(levelOf(e.code)))
    && (!sems.length || e.sems.some((s) => sems.includes(String(s))))
    && (!tags.length || tags.some((t) => e.tags.includes(t)))
    && (!degree || e.tags.includes(degree))), [tagged, q, faculties, residences, levels, sems, tags, degree]);

  return (
    <>
      <ul role="list" aria-label="Modules" className="explore-list">
        {shown.slice(0, count).map((e) => (
          <li key={e.code} className="min-w-0">
            <GalleryCard title={`${e.code} ${e.name}`} typeLabel="Module" faculty={e.faculty ?? e.residence?.name}
              meta={[`${e.units} AU`, e.sems.map((s) => SEM_SHORT[s] ?? `Term ${s}`).join(', '),
                e.sections.length > 1 ? `Sections ${e.sections[0].slice(-1)}–${e.sections[e.sections.length - 1].slice(-1)}` : ''].filter(Boolean).join(' · ')}
              selected={planned.has(e.code) || e.sections.some((c) => planned.has(c))} selectedLabel="In your plan"
              tags={e.tags} onDetails={() => setOpen(e)} />
          </li>
        ))}
      </ul>
      <ShowMore shown={count} total={shown.length} what="modules" onMore={more} />
      {open && (
        <CourseDetailModal module={{ code: open.sections[0] ?? open.code, name: open.name, mcs: open.units }} reviewCode={open.code}
          title={open.code} onClose={() => setOpen(null)} />
      )}
    </>
  );
};
