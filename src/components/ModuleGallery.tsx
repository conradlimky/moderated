/** Explore's modules: every module NUS offers this year (shared/data/modules.json, from NUSMods), in the
 * same cards as programmes, narrowed by the search (code or title), faculties, levels and semesters, a
 * page at a time, and the residences picked (a residence's own modules; NUS-wide: the rest). Each section
 * of a module (ACC1701A, B…) is a card of its own, with its professors and reviews. Each card carries its
 * tags (Bridging, Common curriculum, the degrees that name it or its module; src/lib/moduleTags.ts),
 * filtered by the tags picked (any of them) and one degree. Each opens its details, with its reviews. */
import { useEffect, useMemo, useState } from 'react';
import type { StudentSemester } from '@shared/types';
import { NUS_WIDE } from '../lib/ccas';
import { loadModules, sectionsIn, type ModuleRow } from '../lib/moduleList';
import { tagIndex, tagsOfModule, type TaggingProgramme } from '../lib/moduleTags';
import { useProfessors } from '../lib/professors';
import { readTimetable } from '../timetable/state';
import { CourseDetailModal } from './CourseDetailModal';
import { GalleryCard } from './ExploreGallery';
import { ShowMore, usePage } from './ShowMore';

/** A card: a module, or one section of a module (`base`: ACC1701 for ACC1701A). A residence's own module
 * (NUS College's, a residential college's) has that residence and no faculty. */
interface ModuleEntry { code: string; name: string; units: number; faculty?: string; residence?: { id: string; name: string }; sems: number[]; base?: string }
const PROFS_SHOWN = 2;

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
  useEffect(() => { let live = true; loadModules().then((l) => {
    if (!live) return;
    const { baseOf } = sectionsIn(l.modules);
    setEntries(l.modules.map(([code, name, units, f, sems, r]: ModuleRow) => ({ code, name, units, sems, base: baseOf.get(code),
      ...(f >= 0 ? { faculty: l.faculties[f] } : {}), ...(r !== undefined ? { residence: l.residences[r] } : {}) })));
  }); return () => { live = false; }; }, []);
  const [count, more] = usePage(JSON.stringify([query, faculties, residences, levels, sems, tags, degree]));
  const index = useMemo(() => tagIndex(programmes), [programmes]);
  const tagged = useMemo(() => entries.map((e) => ({ ...e, tags: tagsOfModule(index, e.code, e.base ? [e.base] : []) })), [entries, index]);

  const professors = useProfessors();

  // a planned module's section is the one its timetable takes; every section until one is taken
  const planned = useMemo(() => new Set(semesters.flatMap((s) => s.modules.map((m) => m.code))), [semesters]);
  const taken = new Map(Object.values(readTimetable().terms).flatMap((t) => Object.entries(t).flatMap(([code, c]) => (c.section ? [[code, c.section] as const] : []))));
  const inPlan = (e: ModuleEntry) => planned.has(e.code) || (!!e.base && planned.has(e.base) && (taken.get(e.base) ?? e.code) === e.code);
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => tagged.filter((e) => (!q || e.code.toLowerCase().includes(q) || e.name.toLowerCase().includes(q))
    && (!faculties.length || (!!e.faculty && faculties.includes(e.faculty)))
    && (!residences.length || residences.includes(e.residence?.id ?? NUS_WIDE))
    && (!levels.length || levels.includes(levelOf(e.code)))
    && (!sems.length || e.sems.some((s) => sems.includes(String(s))))
    && (!tags.length || tags.some((t) => e.tags.includes(t)))
    && (!degree || e.tags.includes(degree))), [tagged, q, faculties, residences, levels, sems, tags, degree]);

  // the first few professors of either semester, and how many more
  const namesOn = (code: string) => {
    const names = [...new Set(Object.values(professors?.[code] ?? {}).flat())];
    return names.slice(0, PROFS_SHOWN).join(', ') + (names.length > PROFS_SHOWN ? ` +${names.length - PROFS_SHOWN}` : '');
  };

  return (
    <>
      <ul role="list" aria-label="Modules" className="explore-list">
        {shown.slice(0, count).map((e) => (
          <li key={e.code} className="min-w-0">
            <GalleryCard title={`${e.code} ${e.name}`} typeLabel="Module" faculty={e.faculty ?? e.residence?.name}
              meta={[`${e.units} AU`, e.sems.map((s) => SEM_SHORT[s] ?? `Term ${s}`).join(', '),
                namesOn(e.code)].filter(Boolean).join(' · ')}
              selected={inPlan(e)} selectedLabel="In your plan"
              tags={e.tags} onDetails={() => setOpen(e)} />
          </li>
        ))}
      </ul>
      <ShowMore shown={count} total={shown.length} what="modules" onMore={more} />
      {open && (
        <CourseDetailModal module={{ code: open.code, name: open.name, mcs: open.units }} onClose={() => setOpen(null)} />
      )}
    </>
  );
};
