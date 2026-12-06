import { COMMITMENT_TYPES, type Commitment } from '../lib/commitments';
import { Found, Ticks } from '../lib/found';
import { mayDoubleCount, type ProgrammeAllocation } from '../lib/requirementAllocation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Major, MajorCategory, Module, PlacedModule, StudentSemester, WaivedModule } from '@shared/types';
import type { RequirementStatus, Stats } from '../lib/studyPlan';
import { computeProgrammeElectives, matchesFulfiller } from '../lib/studyPlan';
import { isPartId, partsOf } from '../lib/parts';
import { MUTED } from '../lib/colors';
import { loadNusModsModuleList, type NusModsModuleSummary } from '@shared/nusmods';
import * as storage from '@shared/storage';
import { suggestCourses, type Suggestion } from '../lib/suggestions';
import { defaultPick, fromBusinessMajors, fromElectiveTracks, fromFocusAreas, progressNote, specialisationStatuses, type Specialisation } from '../lib/specialisations';
import { DblContext, useIsDbl } from '../lib/dblContext';
import { CourseInfoContext, useCourseInfo } from '../lib/courseInfo';
import { COURSES, listedUnits } from '../lib/courses';
import { CourseChips } from './CourseChips';
import { courseBase } from '../lib/studyPlan';
import type { RequirementRule, SecondaryProgramme } from '@shared/types';
import { Icon, IconButton, PickChip } from '../ui';

export interface CourseInfo { name: string; mcs: number; waived?: boolean }

interface Props {
  programmeAllocations?: ProgrammeAllocation[];
  programmeIssues?: string[];
  major: Major;
  stats: Stats;
  semesters: StudentSemester[];
  waivedModules: WaivedModule[];
  requirements: RequirementStatus[];
  requirementMappings: Record<string, string[]>;
  addRequirementMapping: (requirementName: string, moduleCode: string) => void;
  removeRequirementMapping: (requirementName: string, moduleCode: string) => void;
  polytechnicApcUnits?: number;
  /** Units the student lets count towards both degrees, per double degree id. */
  doubleCounted?: Record<string, { units: number; cap: number; codes: string[] }>;
  /** Declared double degree / second major / minors, for their rules. */
  secondaries?: SecondaryProgramme[];
}

export const StatsSummary = ({
  major,
  stats,
  semesters,
  waivedModules,
  requirements,
  requirementMappings,
  addRequirementMapping,
  removeRequirementMapping,
  polytechnicApcUnits = 0,
  programmeAllocations = [],
  doubleCounted = {},
  secondaries = [],
}: Props) => {
  const [openId, setOpenId] = useState<string | null>(null);
  const openCategory = major.categories.find((cat) => cat.id === openId) ?? null;
  const courses = new Map<string, CourseInfo>();
  // a course read across several semesters (NEP2001A) shows its full units
  for (const m of semesters.flatMap((sem) => sem.modules)) {
    const seen = courses.get(m.code);
    courses.set(m.code, { name: m.name, mcs: (seen?.mcs ?? 0) + m.mcs });
  }
  for (const m of waivedModules) courses.set(m.code, { name: m.name, mcs: m.mcs, waived: true });
  const lookup = (code: string) => courses.get(code);
  // NUSMods course list, loaded when a panel opens, for "what could fill this" suggestions
  const [courseList, setCourseList] = useState<NusModsModuleSummary[]>([]);
  useEffect(() => {
    if (!openId || courseList.length) return;
    let live = true;
    loadNusModsModuleList().then((list) => { if (live) setCourseList(list); }).catch(() => undefined);
    return () => { live = false; };
  }, [openId, courseList.length]);
  const suggest = (rule: RequirementRule | undefined) =>
    rule && !rule.noSuggest ? suggestCourses(rule, courses.keys(), courseList, major.moduleCatalog) : [];
  // a BBA double degree shows as two buckets: Business Foundation and Business Major
  const titles = new Map(courseList.map((m) => [m.moduleCode, m.title]));
  const catalogs = [major.moduleCatalog, ...secondaries.map((p) => p.moduleCatalog ?? {})];
  const nameOf = (code: string) => lookup(code)?.name ?? catalogs.map((c) => c[code]?.name).find(Boolean) ?? COURSES[code]?.name ?? titles.get(code)
    ?? titles.get([...titles.keys()].find((k) => courseBase(k) === courseBase(code)) ?? '');
  const unitsOf = (code: string) => lookup(code)?.mcs ?? listedUnits(code)
    ?? catalogs.map((c) => c[code]?.mcs).find((u) => u !== undefined) ?? 4;
  const ruleOf = (name: string) => major.requirements.find((r) => r.name === name) ?? secondaries.flatMap((p) => p.requirements).find((r) => r.name === name);
  const courseInfo = { nameOf, unitsOf, ruleOf };
  // Every programme the student adds (second degree, second major, minor) is a set of parts, one card
  // each. A course counts on one card, its owner, and lowers what any other part using it still needs
  // (DBL): CS1231S stays on the CS card and is DBL on a Mathematics second major.
  const placed = new Map(semesters.flatMap((sem) => sem.modules).map((m) => [m.code, m]));
  const filedIn = (code: string) => placed.get(code)?.categoryId ?? waivedModules.find((w) => w.code === code)?.categoryId;
  // a course the first degree itself names (MA1521 in CS + BAIS) may count towards both
  const homeCourse = (code: string) => major.defaultPlan.some((e) => e.moduleCode === code)
    || major.requirements.some((r) => r.categoryId && !isPartId(r.categoryId) && r.fulfilledBy.includes(code));
  // first-degree courses a pairing lets count as its electives (CS4246 as a business elective) are the first degree's
  const firstDegree = (programme: SecondaryProgramme, code: string) => (programme.bizElectiveCodes ?? []).some((c) => courseBase(c) === courseBase(code));
  const partList = secondaries.flatMap((programme) => {
    const pa = programmeAllocations.find((a) => a.kind === programme.kind && a.id === programme.id);
    const rows = (pa?.rows ?? []).filter((row) => row.id !== 'programme-total' && !row.categoryBased);
    const groupOf = (name: string) => programme.requirements.find((rule) => rule.name === name)?.group ?? programme.groups?.[0]?.id;
    return partsOf(programme).map((part) => ({ ...part, rows: rows.filter((row) => groupOf(row.name) === part.group) }));
  });
  const usersOf = new Map<string, typeof partList>();
  for (const part of partList) {
    for (const code of new Set(part.rows.flatMap((row) => row.codes))) {
      if (!firstDegree(part.programme, code)) usersOf.set(code, [...(usersOf.get(code) ?? []), part]);
    }
  }
  const ownerOf = (code: string): string | undefined => {
    const filed = filedIn(code);
    const users = usersOf.get(code) ?? [];
    if (users.some((part) => part.id === filed)) return filed;
    if (filed && !isPartId(filed) && filed !== 'unrestricted-electives' && (!users.length
      || (homeCourse(code) && !placed.get(code)?.noDoubleCount && users.every((part) => mayDoubleCount(part.programme, code))))) return filed;
    return users[0]?.id ?? filed;
  };
  const cards = new Map(partList.map((part) => {
    const unitsIn = (code: string) => Math.min(lookup(code)?.mcs ?? 4, part.programme.unitCaps?.[code] ?? Infinity);
    const codes = [...new Set(part.rows.flatMap((row) => row.codes))].filter((code) => lookup(code) && !lookup(code)!.waived);
    let dblCodes = codes.filter((code) => ownerOf(code) !== part.id);
    // everything the part owns counts on its card, including courses beyond what its rows need
    const owned = [...new Set([...codes, ...placed.keys()])].filter((code) => ownerOf(code) === part.id && !lookup(code)?.waived);
    let value = owned.reduce((n, code) => n + unitsIn(code), 0);
    let dbl = dblCodes.reduce((n, code) => n + unitsIn(code), 0);
    if (part.group === 'business-major') {
      // a business major counts every course of the chosen majors; first-degree courses switched to
      // DBL that count as business electives lower what it needs
      const majorRules = part.programme.requirements.filter((rule) => rule.group === part.group);
      const own = [...courses.entries()].filter(([code, info]) => !info.waived && !firstDegree(part.programme, code)
        && majorRules.some((rule) => rule.fulfilledBy.some((f) => matchesFulfiller(code, f))));
      value = [...new Set([...own.map(([code]) => code), ...owned])].reduce((n, code) => n + unitsIn(code), 0);
      const counted = doubleCounted[part.programme.id]?.codes ?? [];
      dblCodes = (part.programme.bizElectiveCodes ?? []).flatMap((code) => counted.filter((c) => courseBase(c) === courseBase(code)));
      dbl = dblCodes.reduce((n, code) => n + unitsIn(code), 0);
    }
    const base = major.categories.find((c) => c.id === part.id)?.mcTarget ?? part.units;
    return [part.id, { ...part, value, owned, dblCodes, target: Math.max(0, base - dbl),
      cuts: [...(major.targetCuts?.[part.id] ?? []), ...(dbl ? [{ label: 'DBL', units: dbl }] : [])] }];
  }));
  const ownValue = (catId: string) => (stats.byCategory[catId] ?? 0) - semesters.flatMap((sem) => sem.modules)
    .filter((m) => m.categoryId === catId && ownerOf(m.code) !== catId).reduce((n, m) => n + m.mcs, 0);
  // unrestricted electives are whatever the degree total leaves after every other card
  const ueTarget = Math.max(0, major.totalMcTarget - major.categories.reduce((n, cat) =>
    n + (cat.id === 'unrestricted-electives' ? 0 : cards.get(cat.id)?.target ?? cat.mcTarget ?? 0), 0));
  const openPart = openId ? cards.get(openId) ?? null : null;
  const cardTarget = major.categories.reduce((n, cat) =>
    n + (cat.id === 'unrestricted-electives' ? ueTarget : cards.get(cat.id)?.target ?? cat.mcTarget ?? 0), 0);
  const apcUnits = polytechnicApcUnits ?? 0;
  const effectiveTotalMc = stats.totalMc + apcUnits;
  const remainingDegreeMc = Math.max(0, cardTarget - effectiveTotalMc);

  const dynamicUeTarget = ueTarget;

  // the student's first degree is their home faculty: it decides which integrated honours thesis applies
  const ddpProgramme = secondaries.find((p) => p.kind === 'double-degree');
  const businessHome = /business/i.test(major.school);
  const thesis = businessHome ? undefined : ddpProgramme?.homeTheses?.computing;
  const bizThesis = businessHome ? ddpProgramme?.homeTheses?.business : undefined;
  const dblCodes = secondaries.flatMap((p) => (p.kind === 'double-degree' ? p.doubleCountCodes ?? [] : []));
  return (
    <DblContext.Provider value={dblCodes}>
    <CourseInfoContext.Provider value={courseInfo}>
    <div className="flex flex-col gap-3 w-full">
      <div className="flex flex-wrap gap-2.5 w-full items-stretch">
        <TotalStatCard
          value={stats.totalMc}
          target={cardTarget}
          remaining={remainingDegreeMc}
          apcUnits={apcUnits}
          dblLeft={Object.values(doubleCounted).length ? Object.values(doubleCounted).reduce((n, c) => n + Math.max(0, c.cap - c.units), 0) : undefined}
        />
        {major.categories.map((cat) => {
          const part = cards.get(cat.id);
          if (part) return (
            <StatCard key={part.id} label={part.label} value={part.value} target={part.target} color={cat.color} cuts={part.cuts}
              isOpen={openId === part.id} controlsId={`category-panel-${part.id}`}
              onClick={() => setOpenId((current) => (current === part.id ? null : part.id))} />
          );
          const isUe = cat.id === 'unrestricted-electives';
          const target = isUe ? ueTarget : cat.mcTarget;
          return (
            <StatCard
              key={cat.id}
              label={cat.label}
              value={ownValue(cat.id) + (isUe ? apcUnits : 0)}
              target={target}
              color={cat.color}
              isOpen={openId === cat.id}
              controlsId={`category-panel-${cat.id}`}
              detail={isUe && target === 0 ? 'Not needed: your other programmes cover the total' : undefined}
              badge={isUe && apcUnits > 0 ? `+${apcUnits} APC` : undefined}
              cuts={major.targetCuts?.[cat.id]}
              onClick={() => setOpenId((current) => (current === cat.id ? null : cat.id))}
            />
          );
        })}
      </div>

      {openPart && openPart.group === 'business-major' ? (
        <BusinessMajorPanel id={`category-panel-${openPart.id}`} color={openPart.color}
          rows={openPart.rows} value={openPart.value} target={openPart.target}
          lookup={lookup} nameOf={nameOf} planned={[...courses.keys()]} majorIds={openPart.programme.businessMajors ?? []} storeKey={`moderated.bbaMajors:${openPart.programme.id}`}
          internships={[...(openPart.programme.businessInternships ?? []), ...(bizThesis ? [bizThesis] : [])]} />
      ) : openPart && (
        <DblContext.Provider value={openPart.dblCodes}>
          <section id={`category-panel-${openPart.id}`} className="rounded-4xl bg-paper p-5 shadow-soft" style={{ borderTop: `5px solid ${openPart.color}` }}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
              <h2 className="text-sm font-semibold text-ink">{openPart.label}</h2>
              <span className="text-xs text-muted">{openPart.value}/{openPart.target} AU</span>
            </div>
            {openPart.rows.length ? (
              <ul className="grid items-start gap-2 grid-cols-1 sm:grid-cols-3 xl:grid-cols-6">
                {openPart.rows.map((row) => <RequirementRow key={row.id} req={row} lookup={lookup}
                  options={row.fulfilled ? undefined : suggest(openPart.programme.requirements.find((rule) => rule.name === row.name))} />)}
              </ul>
            ) : (
              // a programme listed without its course rules: the courses the student filed to it
              <>
                <p className="mb-3 text-xs text-muted">This programme's module rules aren't in the planner yet. Choose it under "Counts toward" when you edit a module to count it here; check the requirements with the faculty.</p>
                {openPart.owned.length ? (
                  <ul className="grid items-start gap-2 grid-cols-1 sm:grid-cols-3 xl:grid-cols-6">
                    {openPart.owned.map((code) => <ModuleStatusRow key={code} module={{ code, name: lookup(code)?.name ?? nameOf(code) ?? '', mcs: lookup(code)?.mcs ?? 4 }} fulfilled />)}
                  </ul>
                ) : <p className="text-xs text-muted">No modules counted here yet.</p>}
              </>
            )}
          </section>
        </DblContext.Provider>
      )}
      {openCategory && !openPart && openCategory.id === 'business-major' && major.businessMajors?.length ? (
        <BusinessMajorPanel id={`category-panel-${openCategory.id}`} color={openCategory.color}
          rows={requirements.filter((r) => r.categoryId === openCategory.id).map((r) => ({ ...r, id: (r as { id?: string }).id ?? r.name }))} value={ownValue(openCategory.id)} target={openCategory.mcTarget ?? 0}
          lookup={lookup} nameOf={nameOf} planned={[...courses.keys()]} majorIds={major.businessMajors} storeKey={`moderated.bbaMajors:${major.id}`}
          internships={major.businessInternships ?? []} />
      ) : openCategory && !openPart && (
        <CategoryPanel
          id={`category-panel-${openCategory.id}`}
          category={openCategory}
          major={major}
          stats={stats}
          semesters={semesters}
          waivedModules={waivedModules}
          requirements={requirements}
          requirementMappings={requirementMappings}
          addRequirementMapping={addRequirementMapping}
          removeRequirementMapping={removeRequirementMapping}
          dynamicUeTarget={dynamicUeTarget}
          polytechnicApcUnits={apcUnits}
          lookup={lookup}
          suggest={suggest}
          placedMc={ownValue(openCategory.id)}
          thesis={thesis}
        />
      )}
    </div>
    </CourseInfoContext.Provider>
    </DblContext.Provider>
  );
};

/** Several picks stored as a list; the last one can't be switched off. */
const usePicks = (key: string, fallback: string[]) => {
  const [picks, setPicks] = useState<string[]>(() => {
    const v = storage.readJSON<unknown>(key, null); return Array.isArray(v) && v.length ? v : fallback;
  });
  const toggle = (id: string) => setPicks((cur) => {
    const next = cur.includes(id) ? (cur.length > 1 ? cur.filter((x) => x !== id) : cur) : [...cur, id];
    storage.writeJSON(key, next);
    return next;
  });
  return [picks, toggle] as const;
};

const PickChips = ({ label, options, picks, onToggle }: {
  label: string;
  options: { id: string; label: string; note: string; done: boolean }[];
  picks: string[];
  onToggle: (id: string) => void;
}) => (
  <div className="mb-4">
    <p className="mb-1.5 text-[10px] uppercase tracking-wide text-muted">{label} · pick one or more</p>
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((o) => {
        const on = picks.includes(o.id);
        return (
          <PickChip key={o.id} on={on} done={o.done} onClick={() => onToggle(o.id)}
            title={on && picks.length === 1 ? 'At least one must stay selected' : undefined}>
            <span>{o.label}</span>{o.note && <i>{o.note}</i>}
          </PickChip>
        );
      })}
    </div>
  </div>
);

/** The BBA side's major: General Management (the card's own rows) or one or more named BBA majors. */
const BusinessMajorPanel = ({ id, color, rows, value, target, lookup, nameOf, planned, majorIds, storeKey, internships = [] }: {
  id: string; color: string;
  rows: (RequirementStatus & { id: string; codes?: string[]; unit?: string })[];
  value: number; target: number;
  lookup: (code: string) => CourseInfo | undefined;
  nameOf: (code: string) => string | undefined;
  planned: string[];
  majorIds: string[]; storeKey: string;
  internships?: string[];
}) => {
  const generalDone = rows.every(r => r.fulfilled);
  return (
    <section id={id} className="rounded-4xl bg-paper p-5 shadow-soft" style={{ borderTop: `5px solid ${color}` }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <h2 className="text-sm font-semibold text-ink">Business Major</h2>
        <span className="text-xs text-muted">{value}/{target} AU</span>
      </div>
      <SpecialisationPanel label="Business majors" specs={fromBusinessMajors(majorIds)} planned={planned} storeKey={storeKey}
        lookup={lookup} nameOf={nameOf} internships={internships}
        extra={{ id: 'general-management', label: 'General Management', done: generalDone, content: (
          <ul className="grid items-start gap-2 grid-cols-1 sm:grid-cols-3">
            {rows.map(r => <RequirementRow key={r.id} req={r} lookup={lookup} />)}
          </ul>
        ) }} />
    </section>
  );
};

/** Specialisations within a card (CS focus areas, BBA majors), one way for every kind: pick one
 * or more; each shows its compulsory courses, then its groups and electives. See specialisations.ts. */
const SpecialisationPanel = ({ label, specs, planned, storeKey, lookup, nameOf, internships = [], extra }: {
  label: string;
  specs: Specialisation[];
  planned: string[];
  storeKey: string;
  lookup: (code: string) => CourseInfo | undefined;
  nameOf: (code: string) => string | undefined;
  internships?: string[];
  /** a pick that isn't a specialisation (General Management: the card's own rows) */
  extra?: { id: string; label: string; done: boolean; content: ReactNode };
}) => {
  const statuses = specialisationStatuses(specs, planned);
  const [picks, toggle] = usePicks(storeKey, [defaultPick(statuses) ?? extra?.id ?? statuses[0]?.spec.id ?? '']);
  const placedAs = (code: string, alt: string[] = []) => [code, ...alt].flatMap((c) => planned.filter((p) => courseBase(p) === courseBase(c)))[0];
  const row = (code: string, alt?: string[]) => {
    const placed = placedAs(code, alt);
    const info = placed ? lookup(placed) : undefined;
    return <ModuleStatusRow key={code} module={{ code: placed ?? code, name: info?.name ?? nameOf(code) ?? '', mcs: info?.mcs ?? 0 }}
      fulfilled={Boolean(placed)} status={info?.waived ? 'Waived' : undefined} />;
  };
  const has = (code: string) => Boolean(placedAs(code));
  return (
    <div className="mb-2 flex flex-col gap-4">
      <PickChips label={label} picks={picks} onToggle={toggle} options={[
        ...(extra ? [{ id: extra.id, label: extra.label, note: extra.done ? 'complete' : '', done: extra.done }] : []),
        ...statuses.map(st => ({ id: st.spec.id, label: st.spec.label, note: progressNote(st), done: st.complete })),
      ]} />
      {internships.length > 0 && (
        <div>
          <p className="mb-1.5 text-[10px] uppercase tracking-wide text-muted">Internships & dissertations</p>
          <ul className="grid items-start gap-2 grid-cols-1 sm:grid-cols-3">{internships.map(code => row(code))}</ul>
        </div>
      )}
      {extra && picks.includes(extra.id) && (
        <div>
          <h3 className="mb-2 text-xs font-semibold text-ink">{extra.label}{extra.done ? ' · complete' : ''}</h3>
          {extra.content}
        </div>
      )}
      {statuses.filter(st => picks.includes(st.spec.id)).map(st => (
        <div key={st.spec.id} className="flex flex-col gap-3">
          <h3 className="text-xs font-semibold text-ink">{st.spec.label}{st.complete ? ' · complete' : ''}</h3>
          {st.spec.compulsory.length > 0 && (
            <div>
              <p className="mb-1.5 text-[10px] uppercase tracking-wide text-muted">Compulsory · {st.compulsoryDone.length}/{st.spec.compulsory.length}</p>
              <ul className="grid items-start gap-2 grid-cols-1 sm:grid-cols-3">
                {st.spec.compulsory.map(code => row(code, st.spec.alternatives?.[code]))}
              </ul>
            </div>
          )}
          {st.spec.groups.map((g, i) => (
            <CourseChips key={g.label} codes={g.courses} has={has} names={nameOf} alt={st.spec.alternatives}
              label={`${g.label} · choose ${g.count} · ${Math.min(st.groups[i].done.length, g.count)}/${g.count}${g.senior && g.senior.count ? `, at least ${g.senior.count} at level ${g.senior.level}` : ''}`} />
          ))}
          {st.spec.electives?.length ? <CourseChips label="Electives" codes={st.spec.electives} has={has} names={nameOf} /> : null}
        </div>
      ))}
    </div>
  );
};

/** The Planner's header in the Commitments view: how many commitments (Academics left out), big,
 * then a card a type with how many of each. */
export const CommitmentStats = ({ items }: { items: Commitment[] }) => {
  const mine = items.filter((c) => c.type !== 'academics');
  const types = COMMITMENT_TYPES.filter(([t]) => t !== 'academics' && (t !== 'break' || mine.some((c) => c.type === t)));
  return (
    <div className="flex flex-col gap-3 w-full">
      <div className="flex flex-wrap gap-2.5 w-full items-stretch">
        <div className="total-hero">
          <div className="th-num"><Found text={String(mine.length)} salt="commitments" /><span className="th-of">{mine.length === 1 ? 'commitment' : 'commitments'}</span></div>
        </div>
        {types.map(([t, label]) => (
          <StatCard key={t} label={label} value={mine.filter((c) => c.type === t).length} color="rgb(var(--pin))" />
        ))}
      </div>
    </div>
  );
};

const TotalStatCard = ({
  value,
  target,
  remaining,
  apcUnits = 0,
  dblLeft,
}: {
  value: number;
  target: number;
  remaining: number;
  apcUnits?: number;
  /** Double-counting allowance still unused. */
  dblLeft?: number;
}) => {
  const totalEffective = value + apcUnits;
  return (
    <div className="total-hero">
      <div className="th-num"><Found text={String(totalEffective)} salt="total" /><span className="th-of">/ {target} Academic Units</span></div>
      <Ticks value={totalEffective} target={target} />
      <div className="th-sub">
        {remaining ? <span>{remaining} to go</span> : null}
        {apcUnits > 0 && <span className="load-chip load-chip--over">{apcUnits} APC</span>}
        {dblLeft !== undefined && <span className="load-chip load-chip--over">{dblLeft} DBL remaining</span>}
      </div>
    </div>
  );
};

const StatCard = ({
  label,
  value,
  target,
  color,
  isOpen = false,
  controlsId,
  badge,
  detail,
  opensDialog = false,
  onClick,
  cuts,
}: {
  /** What lowered this target: waived courses, PWW, NOC, double counting. */
  cuts?: { label: string; units: number }[];
  label: string;
  value: number;
  target?: number;
  color: string;
  isOpen?: boolean;
  controlsId?: string;
  badge?: string;
  detail?: string;
  opensDialog?: boolean;
  onClick?: () => void;
}) => {
  const pct = target ? Math.min(100, (value / target) * 100) : null;
  const className =
    'stat-card flex flex-1 min-w-[124px] flex-col justify-between px-3.5 py-2.5 text-left cursor-pointer select-none';
  const style = {
    borderLeftColor: color,
    boxShadow: isOpen ? '0 0 0 2px rgb(var(--pin))' : undefined,
  };
  const content = (
    <>
      <span className="stat-card__label text-[10px] text-ink/75 font-bold tracking-wider uppercase">{label}</span>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-bold text-ink leading-tight mt-0.5">
        <span className="whitespace-nowrap">
          {value}
          {target !== undefined && <span className="text-xs font-normal text-ink/60 ml-1">/ {target}</span>}
        </span>
        {cuts?.map((cut) => <span key={cut.label} className="load-chip load-chip--over load-chip--sm">{cut.label} −{cut.units}</span>)}
        {badge && (
          <span className="rounded bg-ink/15 text-[8px] font-mono font-bold px-1 py-0.5 text-ink flex-shrink-0">
            {badge}
          </span>
        )}
      </div>
      {detail && <p className="mt-1 text-[10px] font-medium text-ink/70">{detail}</p>}
      {pct !== null && target !== undefined && <Ticks value={value} target={target} />}
    </>
  );

  if (!onClick) {
    return (
      <div className={className} style={style}>
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      className={className}
      style={style}
      aria-expanded={opensDialog ? undefined : isOpen}
      aria-haspopup={opensDialog ? 'dialog' : undefined}
      aria-controls={controlsId}
      onClick={onClick}
    >
      {content}
    </button>
  );
};

const CategoryPanel = ({
  id,
  category,
  major,
  stats,
  semesters,
  waivedModules,
  requirements,
  requirementMappings,
  addRequirementMapping,
  removeRequirementMapping,
  dynamicUeTarget,
  polytechnicApcUnits,
  lookup,
  suggest,
  thesis,
  placedMc,
}: {
  placedMc: number;
  lookup: (code: string) => CourseInfo | undefined;
  thesis?: string;
  suggest: (rule: RequirementRule | undefined) => Suggestion[];
  id: string;
  category: MajorCategory;
  major: Major;
  stats: Stats;
  semesters: StudentSemester[];
  waivedModules: WaivedModule[];
  requirements: RequirementStatus[];
  requirementMappings: Record<string, string[]>;
  addRequirementMapping: (requirementName: string, moduleCode: string) => void;
  removeRequirementMapping: (requirementName: string, moduleCode: string) => void;
  dynamicUeTarget: number;
  polytechnicApcUnits?: number;
}) => {
  const isUe = category.id === 'unrestricted-electives';
  const apcUnits = isUe ? (polytechnicApcUnits ?? 0) : 0;
  const categoryRequirements = requirements.filter((req) => req.categoryId === category.id);
  const expectedModules = major.defaultPlan
    .filter((entry) => entry.categoryId === category.id)
    .map((entry) => major.moduleCatalog[entry.moduleCode])
    .filter((module): module is Module => Boolean(module));
  const placedModules = semesters.flatMap((semester) =>
    semester.modules.filter((module) => module.categoryId === category.id),
  );
  const waivedForCategory = waivedModules.filter((module) => module.categoryId === category.id);
  const placedCodes = new Set(placedModules.map((module) => module.code));
  const waivedCodes = new Set(waivedForCategory.map((module) => module.code));
  const rawPlacedMc = placedMc;
  const effectivePlacedMc = rawPlacedMc + apcUnits;
  const hasTarget = isUe ? true : category.mcTarget !== undefined;
  const targetMc = isUe ? dynamicUeTarget : (category.mcTarget ?? 0);
  const showBreadthDepth = category.id === major.breadthDepth?.categoryId;
  const showProgrammeElectives = category.id === major.programmeElectives?.categoryId;

  // All modules currently on the planner (any category) plus waived ones, deduped by
  // code — the pool a requirement row can pick a manual mapping candidate from.
  const plannerModules: PlacedModule[] = [];
  const seenPlannerCodes = new Set<string>();
  for (const module of [...semesters.flatMap((s) => s.modules), ...waivedModules]) {
    if (seenPlannerCodes.has(module.code)) continue;
    seenPlannerCodes.add(module.code);
    plannerModules.push(module);
  }
  const allPlacedCodes = new Set(plannerModules.map((module) => module.code));

  return (
    <section
      id={id}
      className="rounded-4xl bg-paper p-5 shadow-soft"
      style={{ borderTop: `5px solid ${category.color}` }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <h2 className="text-sm font-semibold text-ink">{category.label}</h2>
        {hasTarget && (
          <span className="text-xs text-muted">
            {effectivePlacedMc}/{targetMc} AU
            {apcUnits > 0 ? ` (incl. ${apcUnits} AU APC)` : ''}
          </span>
        )}
      </div>


      {showBreadthDepth && (
        <FocusAreaPanel major={major} semesters={semesters} waivedModules={waivedModules} lookup={lookup} thesis={thesis} />
      )}

      {showProgrammeElectives && (
        <ProgrammeElectivesPanel major={major} semesters={semesters} waivedModules={waivedModules} lookup={lookup} />
      )}

      {showBreadthDepth || showProgrammeElectives ? null : categoryRequirements.length > 0 ? (
        <div className="flex flex-col gap-4">
          <ul className="grid items-start gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {categoryRequirements.map((req) => {
              const rule = major.requirements.find((r) => r.name === req.name);
              const mappedCodes = requirementMappings[req.name] ?? [];
              const candidates = rule
                ? plannerModules.filter(
                    (module) =>
                      !rule.fulfilledBy.some((fulfiller) => matchesFulfiller(module.code, fulfiller)) &&
                      !mappedCodes.includes(module.code),
                  )
                : [];
              return (
                <RequirementRow
                  key={req.name}
                  req={req}
                  lookup={lookup}
                  options={req.fulfilled ? undefined : suggest(rule)}
                  mappedCodes={mappedCodes}
                  placedCodes={allPlacedCodes}
                  candidates={candidates}
                  onAddMapping={(code) => addRequirementMapping(req.name, code)}
                  onRemoveMapping={(code) => removeRequirementMapping(req.name, code)}
                />
              );
            })}
          </ul>
          {waivedForCategory.some((m) => !categoryRequirements.some((r) => ((r as { codes?: string[] }).codes ?? []).includes(m.code))) && (
            <ul className="grid items-start gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {waivedForCategory.filter((m) => !categoryRequirements.some((r) => ((r as { codes?: string[] }).codes ?? []).includes(m.code))).map((module) => (
                <ModuleStatusRow key={module.code} module={module} fulfilled status="Waived" />
              ))}
            </ul>
          )}
        </div>
      ) : expectedModules.length > 0 ? (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {waivedForCategory.filter((module) => !expectedModules.some((e) => e.code === module.code)).map((module) => (
            <ModuleStatusRow key={module.code} module={module} fulfilled status="Waived" />
          ))}
          {expectedModules.map((module) => (
            <ModuleStatusRow
              key={module.code}
              module={module}
              fulfilled={placedCodes.has(module.code) || waivedCodes.has(module.code)}
              status={waivedCodes.has(module.code) ? 'Waived' : undefined}
            />
          ))}

        </ul>
      ) : (
        <div className="flex flex-col gap-3">
          {placedModules.length > 0 || waivedForCategory.length > 0 ? (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {placedModules.map((module) => (
                <ModuleStatusRow key={module.code} module={module} fulfilled />
              ))}
              {waivedForCategory.map((module) => (
                <ModuleStatusRow key={module.code} module={module} fulfilled status="Waived" />
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">No modules added yet.</p>
          )}
        </div>
      )}
    </section>
  );
};


/** Programme electives (BA, BAIS), laid out like a focus area: the electives on the plan as
 * course blocks, then each elective list as code-over-name chips. */
const ProgrammeElectivesPanel = ({ major, semesters, waivedModules, lookup }: {
  major: Major;
  semesters: StudentSemester[];
  waivedModules: WaivedModule[];
  lookup: (code: string) => CourseInfo | undefined;
}) => {
  const pe = computeProgrammeElectives(major, semesters, waivedModules);
  const cfg = major.programmeElectives;
  if (!pe || !cfg) return null;
  return (
    <BucketPanel categoryId={cfg.categoryId} semesters={semesters} waivedModules={waivedModules} lookup={lookup}
      heading={`Electives on your plan · ${Math.min(pe.matchedCourses.length, pe.minCourses)}/${pe.minCourses}`
        + (cfg.minLevel4000Courses ? `, at least ${cfg.minLevel4000Courses} at level 4000` : '')
        + (cfg.minPrefixCourses?.length ? `, ${cfg.minPrefixCourses.map((r) => `${r.minCourses} ${r.prefix}-coded`).join(', ')}` : '')}
      lists={cfg.categories.map((cat) => ({ label: cat.label, courses: cat.courses }))}
      specs={{ label: 'Specialisations', items: fromElectiveTracks(cfg.specialisations), storeKey: `moderated.specialisations:${major.id}` }} />
  );
};

/** A bucket filled from course lists (Breadth & Depth without focus areas, programme electives):
 * what's planned in it, the lists to pick from, then any specialisation tracks. */
const BucketPanel = ({ categoryId, heading, lists, specs, semesters, waivedModules, lookup }: {
  categoryId: string;
  heading: string;
  lists: { label: string; courses: string[] }[];
  specs?: { label: string; items: Specialisation[]; storeKey: string };
  semesters: StudentSemester[];
  waivedModules: WaivedModule[];
  lookup: (code: string) => CourseInfo | undefined;
}) => {
  const all = [...semesters.flatMap((s) => s.modules), ...waivedModules];
  const placed = [...new Set(all.filter((m) => m.categoryId === categoryId).map((m) => m.code))];
  const has = (code: string) => Boolean(lookup(code));
  return (
    <div className="mb-2 flex flex-col gap-4">
      <div>
        <p className="mb-1.5 text-[10px] uppercase tracking-wide text-muted">{heading}</p>
        {placed.length ? (
          <ul className="grid items-start gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {placed.map((code) => {
              const info = lookup(code);
              return <ModuleStatusRow key={code} module={{ code, name: info?.name ?? '', mcs: info?.mcs ?? 0 }} fulfilled status={info?.waived ? 'Waived' : undefined} />;
            })}
          </ul>
        ) : <p className="text-xs text-muted">No modules planned here yet.</p>}
      </div>
      {lists.map((l) => <CourseChips key={l.label} label={l.label} codes={l.courses} has={has} />)}
      {specs && specs.items.length > 0 && (
        <SpecialisationPanel label={specs.label} specs={specs.items} storeKey={specs.storeKey} lookup={lookup}
          nameOf={(code) => lookup(code)?.name} planned={[...new Set(all.map((m) => m.code))]} />
      )}
    </div>
  );
};

/** Pick a focus area; its primaries show as course rows, its electives as chips, and any other
 * Breadth & Depth courses on the plan below them. */
const FocusAreaPanel = ({ major, semesters, waivedModules, lookup, thesis }: {
  major: Major; semesters: StudentSemester[]; waivedModules: WaivedModule[];
  lookup: (code: string) => CourseInfo | undefined;
  /** The double degree's integrated honours thesis for this home faculty (XFC4101). */
  thesis?: string;
}) => {
  const specs = fromFocusAreas(major.focusAreas);
  // the industry attachment every Breadth & Depth plan includes
  const compulsory = [...(major.breadthDepth?.internships ?? []), ...(thesis ? [thesis] : [])];
  const bd = major.breadthDepth;
  if (!specs.length && bd) return (
    <BucketPanel categoryId={bd.categoryId} semesters={semesters} waivedModules={waivedModules} lookup={lookup}
      heading={`On your plan · at least ${bd.minLevel4000Units} AU at level 4000`}
      lists={[
        ...(bd.technicalElectives ? [{ label: `Technical electives · at least ${bd.technicalElectives.minUnits} AU`, courses: bd.technicalElectives.courses }] : []),
        { label: `Industry experience · ${bd.industryExperience.minUnits} to ${bd.industryExperience.maxUnits} AU`, courses: bd.industryExperience.courses },
      ]} />
  );
  if (!specs.length) return null;
  const planned = [...new Set([...semesters.flatMap((s) => s.modules), ...waivedModules].map((m) => m.code))];
  return (
    <SpecialisationPanel label="Focus areas" specs={specs} planned={planned} storeKey={`moderated.focusAreas:${major.id}`}
      lookup={lookup} nameOf={(code) => lookup(code)?.name ?? major.moduleCatalog[code]?.name} internships={compulsory} />
  );
};

const Suggestions = ({ options }: { options: Suggestion[] }) => {
  const [all, setAll] = useState(false);
  const shown = all ? options.slice(0, 80) : options.slice(0, 6);
  return (
    <span className="req-suggest">
      {shown.map((o) => <span key={o.code} className="req-chip" title={o.name}>{o.code}{o.name ? <i>{o.name}</i> : null}</span>)}
      {options.length > 6 && (
        <button type="button" className="req-more" onClick={(e) => { e.stopPropagation(); setAll((v) => !v); }}>
          {all ? 'Show fewer' : `+${options.length - 6} more`}
        </button>
      )}
    </span>
  );
};

export const RequirementRow = ({
  req,
  mappedCodes,
  placedCodes,
  candidates,
  onAddMapping,
  onRemoveMapping,
  lookup,
  options,
}: {
  /** Courses that could still fill this row, when it isn't met. */
  options?: Suggestion[];
  req: RequirementStatus & { codes?: string[]; unit?: string };
  /** Course details by code, so a row reads like a course block (code, name, units). */
  lookup?: (code: string) => CourseInfo | undefined;
  mappedCodes?: string[];
  placedCodes?: Set<string>;
  candidates?: PlacedModule[];
  onAddMapping?: (code: string) => void;
  onRemoveMapping?: (code: string) => void;
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const containerRef = useRef<HTMLLIElement>(null);
  const showMappingUi = Boolean(onAddMapping && onRemoveMapping);
  const hasCandidates = Boolean(candidates && candidates.length > 0);

  useEffect(() => {
    if (!pickerOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pickerOpen]);

  // Every row reads like a course block: a code over a name, units on the right.
  // A single course: its code and name. A row with a stand-in (NTW20XX): the stand-in until a
  // course fills it. A group: its label over the courses used (or the options).
  const info = useCourseInfo();
  const rule = info.ruleOf(req.name);
  const used = (req.codes ?? []).filter((code) => lookup?.(code));
  const named = req.name.match(/\(([^)]*)\)\s*$/)?.[1];
  const label = req.name.replace(/\s*\([^)]*\)\s*$/, '');
  const single = Boolean(named && /^[A-Z]{2,4}\d{4}[A-Z]*$/.test(named));
  const asCourse = single || Boolean(rule?.display);
  const nameOfCode = (code: string) => lookup?.(code)?.name ?? info.nameOf(code);
  const title = asCourse ? (used[0] ?? rule?.display?.code ?? named!) : label;
  const subtitle = asCourse
    ? (used[0] ? nameOfCode(used[0]) : undefined) ?? rule?.display?.name ?? label
    : used.length ? used.map((code) => (used.length === 1 ? `${code} · ${nameOfCode(code) ?? ''}` : code)).join(used.length === 1 ? '' : ' · ')
      : named ?? '';
  const allWaived = used.length > 0 && used.every((code) => lookup?.(code)?.waived);
  const units = used.reduce((n, code) => n + (lookup?.(code)?.mcs ?? 0), 0);
  // units the row asks for when nothing fills it yet (XFC4101: 12; a GE course: 4)
  const firstCode = rule?.fulfilledBy.find((f) => !f.endsWith('*'));
  const plannedUnits = rule?.display?.units ?? (single ? info.unitsOf(named!) : firstCode ? info.unitsOf(firstCode) : 4);
  const right = req.need > 1 ? `${req.have}/${req.need}${req.unit === 'AU' ? ' AU' : ''}`
    : allWaived ? 'Waived' : used.length ? `${units} AU` : rule && !rule.fulfilledBy.length ? '' : `${plannedUnits} AU`;
  // a row that is one course already names it: nothing to suggest
  const suggestions = single ? [] : (options ?? []);

  return (
    <li
      ref={containerRef}
      className={`relative flex min-h-10 flex-col gap-1 rounded-2xl px-3 py-2 ${allWaived ? 'waived-row' : 'bg-canvas/60'}`}
    >
      <div className="flex items-start gap-2.5 w-full">
        <StatusDot fulfilled={req.fulfilled} />
        <div className="flex flex-col min-w-0 flex-grow">
          <span
            className="font-mono text-xs font-bold leading-relaxed break-words"
            style={{ color: req.fulfilled ? 'rgb(20,20,19)' : MUTED }}
          >
            {title}
          </span>
          {subtitle && <span className="text-[11px] text-muted leading-snug">{subtitle}</span>}
          {suggestions.length > 0 && <Suggestions options={suggestions} />}
          {req.warning && (
            <span className="text-[10px] text-amber-800 font-medium leading-snug mt-0.5">⚠ {req.warning}</span>
          )}
          {req.info && !req.fulfilled && (
            <span className="text-[10px] text-amber-800 font-medium leading-snug mt-0.5">
              {req.info}
            </span>
          )}
        </div>
        {right && (
          <span className={`ml-auto flex-shrink-0 text-[10px] text-muted ${req.need > 1 ? 'rounded-full bg-ink/10 px-2 py-0.5' : ''}`}>
            {right}
          </span>
        )}
        {showMappingUi && (
          <button
            type="button"
            onClick={() => setPickerOpen((open) => !open)}
            disabled={!hasCandidates}
            title="Link a module from your plan to this requirement"
            aria-label="Link a module from your plan to this requirement"
            className={`flex-shrink-0 text-sm leading-none transition-colors ${
              hasCandidates ? 'text-muted hover:text-ink' : 'cursor-not-allowed text-muted/30'
            } ${!right ? 'ml-auto' : ''}`}
          >
            ⊕
          </button>
        )}
      </div>

      {showMappingUi && mappedCodes && mappedCodes.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 pl-[1.625rem]">
          {mappedCodes.map((code) => {
            const dormant = !placedCodes?.has(code);
            return (
              <span
                key={code}
                title={dormant ? 'Not currently on your planner — not counting' : undefined}
                className={`inline-flex items-center gap-1 rounded-full bg-ink/10 px-2 py-0.5 text-[10px] ${
                  dormant ? 'opacity-40' : ''
                }`}
              >
                <span className="font-mono">{code}</span>
                <IconButton kind="remove" quiet className="text-[10px]" label={`Remove ${code} from this requirement`} onClick={() => onRemoveMapping?.(code)} />
              </span>
            );
          })}
        </div>
      )}

      {pickerOpen && hasCandidates && (
        <div className="absolute right-0 top-full z-40 mt-1 max-h-48 w-56 overflow-y-auto rounded-2xl border border-ink/10 bg-paper shadow-soft">
          {candidates?.map((module) => (
            <button
              key={module.code}
              type="button"
              onClick={() => {
                onAddMapping?.(module.code);
                setPickerOpen(false);
              }}
              className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left hover:bg-canvas"
            >
              <span className="font-mono text-xs font-bold text-ink">{module.code}</span>
              <span className="truncate text-[11px] text-muted">{module.name}</span>
            </button>
          ))}
        </div>
      )}
    </li>
  );
};


const ModuleStatusRow = ({
  module,
  fulfilled,
  status,
}: {
  module: Module;
  fulfilled: boolean;
  status?: string;
}) => {
  const isDbl = useIsDbl();
  return (
  <li className={`flex min-h-10 items-start gap-2.5 rounded-2xl px-3 py-2 ${status === 'Waived' ? 'waived-row' : 'bg-canvas/60'}`}>
    <StatusDot fulfilled={fulfilled} />
    <div className="flex min-w-0 flex-col">
      <span
        className="font-mono text-xs font-bold leading-relaxed"
        style={{ color: fulfilled ? 'rgb(20,20,19)' : MUTED }}
      >
        {module.code}
        {isDbl(module.code) && <span className="dbl-tag ml-1.5 align-middle">DBL</span>}
      </span>
      <span className="truncate text-[11px] text-muted">{module.name}</span>
    </div>
    <span className="ml-auto flex-shrink-0 text-[10px] text-muted">{status ?? `${module.mcs} AU`}</span>
  </li>
  );
};

export const StatusDot = ({ fulfilled }: { fulfilled: boolean }) => (
  <span
    className="mt-0.5 flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full text-[10px]"
    style={{
      backgroundColor: fulfilled ? 'rgb(20,20,19)' : 'transparent',
      border: fulfilled ? 'none' : `1.5px solid ${MUTED}`,
    }}
  >
    {fulfilled && (
      <Icon name="check" className="h-2.5 w-2.5 text-[rgb(239,238,231)]" />
    )}
  </span>
);
