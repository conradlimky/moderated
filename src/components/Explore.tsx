/** Explore: every degree programme, every module and every extracurricular, a search and a filter panel.
 * Under the search, Degrees, Modules and Extracurriculars pick what to show (any number; none picked:
 * nothing). A search with none pressed looks in all three and presses the ones it finds something in
 * (and lets them go again once cleared), until the student presses one themself.
 * The filter button works once one is pressed. Its panel picks the faculties and the residences, one list
 * each for all three (a kind with none in a faculty or residence picked shows none: programmes are
 * NUS-wide; a residence's own modules are its, the rest NUS-wide; BizAd Club, after the Business School,
 * is the club's own groups), then each shown kind's own filters: degree types; module types (levels,
 * Bridging, Common curriculum), semesters and the degree that names a module; CCA types. */
import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { readHomeProfile } from '@shared/host';
import { HOME_DATA } from '../lib/home/data';
import { BIZAD, BIZAD_FACULTY, categoriesOf, DIRECTORY, facultiesOf, NUS_WIDE, pickList, residenceOf, residencesOf } from '../lib/ccas';
import { collectFaculties, filterProgrammes, GALLERY_KINDS, matchesPathwayQuery, PATHWAY_INFO, type GalleryKind } from '../lib/gallery';
import { Button, fieldClass, Icon, PickChip } from '../ui';
import { CcaGallery } from './CcaGallery';
import { ExploreGallery } from './ExploreGallery';
import { KIND_TAGS, programmeTag } from '../lib/moduleTags';
import { loadModules, moduleMatches, type ModuleList } from '../lib/moduleList';
import { ModuleGallery, MODULE_LEVELS, MODULE_SEMS } from './ModuleGallery';

type Domain = 'degrees' | 'modules' | 'extras';
const DOMAINS: [Domain, string][] = [['degrees', 'Degrees'], ['modules', 'Modules'], ['extras', 'Extracurriculars']];
const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

const Chips = <T extends string>({ label, options, on, onPick }: { label: string; options: [T, string][]; on: T[]; onPick: (v: T) => void }) => (
  <div className="ef-row" role="group" aria-label={label}>
    <span className="ui-label">{label}</span>
    <div className="ef-chips">
      {options.map(([id, l]) => <PickChip key={id} on={on.includes(id)} onClick={() => onPick(id)}>{l}</PickChip>)}
    </div>
  </div>
);

export const Explore = (props: Omit<ComponentProps<typeof ExploreGallery>, 'query' | 'kinds' | 'schools'>) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [kinds, setKinds] = useState<GalleryKind[]>([]);
  const [schools, setSchools] = useState<string[]>([]);
  const [levels, setLevels] = useState<string[]>([]);
  const [sems, setSems] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [degree, setDegree] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [residences, setResidences] = useState<string[]>([]);
  const [moduleList, setModuleList] = useState<ModuleList | null>(null);
  // the kinds pressed by a search, not by the student
  const [auto, setAuto] = useState(false);

  const shows = (d: Domain) => domains.includes(d);
  const showsModules = shows('modules');
  const any = domains.length > 0;
  // the module list (its faculties and residences join the filters, and a search looks in it) once wanted
  const wanted = any || !!query.trim();
  useEffect(() => {
    if (!wanted || moduleList) return;
    let live = true;
    loadModules().then((l) => { if (live) setModuleList(l); });
    return () => { live = false; };
  }, [wanted, moduleList]);

  // the programmes that tag modules, and the degree picker's groups
  const programmes = useMemo(() => [...props.majors.filter((m) => m.id !== 'your-degree'), ...props.secondMajors, ...props.minors],
    [props.majors, props.secondMajors, props.minors]);
  const degreeGroups: [string, typeof programmes][] = [['Primary majors', props.majors.filter((m) => m.id !== 'your-degree')],
    ['Second majors', props.secondMajors], ['Minors', props.minors]];

  const mine = residenceOf(readHomeProfile());

  // a search with nothing pressed (or only what a search pressed) presses the kinds it finds something in
  useEffect(() => {
    if (any && !auto) return;
    const q = query.trim();
    if (!q) { if (auto) { setDomains([]); setAuto(false); setOpen(false); } return; }
    const found: Domain[] = [];
    if (filterProgrammes(programmes, q).length || PATHWAY_INFO.some((i) => matchesPathwayQuery(i.kind === 'noc' ? { ...i, label: 'NOC' } : i, q))) found.push('degrees');
    if (moduleList && moduleMatches(moduleList, q)) found.push('modules');
    if (pickList(DIRECTORY, { residence: mine, query: q }).length) found.push('extras');
    setDomains(found);
    setAuto(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, moduleList]);
  // one faculty list for every kind: each faculty a programme, a module or a CCA names (a programme of two,
  // "A / B", is in each), BizAd Club after the Business School. A kind with none in a faculty picked shows none.
  const faculties = [...new Set([
    ...collectFaculties(programmes).flatMap((f) => f.value.split(' / ')),
    ...(moduleList?.faculties ?? []),
    ...facultiesOf(DIRECTORY),
  ])].sort().flatMap((f) => (f === BIZAD_FACULTY ? [f, BIZAD] : [f]));
  // one residence list for every kind: every residence a CCA or a module belongs to, and every house;
  // the student's first, then by name, after NUS-wide
  const residenceNames = new Map<string, string>([...residencesOf(DIRECTORY, mine),
    ...(moduleList?.residences ?? []).map((r): [string, string] => [r.id, r.name]), ...HOME_DATA.houses.map((h): [string, string] => [h.id, h.label])]);
  const residenceChips: [string, string][] = [[NUS_WIDE, 'NUS-wide'], ...[...residenceNames].sort((a, b) =>
    Number(b[0] === mine) - Number(a[0] === mine) || a[1].localeCompare(b[1]))];
  const active = kinds.length + schools.length + levels.length + sems.length + tags.length + (degree ? 1 : 0) + categories.length + residences.length;
  // a kind's own filters go when it stops showing
  const pickDomain = (d: Domain) => {
    const next = flip(domains, d);
    const still = (x: Domain) => next.includes(x);
    if (!still('degrees')) setKinds([]);
    if (!still('modules')) { setLevels([]); setSems([]); setTags([]); setDegree(''); }
    if (!still('extras')) setCategories([]);
    if (!next.length) setOpen(false);
    setDomains(next);
    setAuto(false);
  };
  const clear = () => { setKinds([]); setSchools([]); setLevels([]); setSems([]); setTags([]); setDegree(''); setCategories([]); setResidences([]); };

  return (
    <section className="explore" aria-label="Explore">
      <div className="explore-bar">
        <input type="search" className={fieldClass()} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Explore degrees, modules and extracurriculars" aria-label="Search Explore" />
        <button type="button" className={`explore-filter${active ? ' on' : ''}`} aria-label="Filters" aria-expanded={open && any} title="Filters"
          disabled={!any} onClick={() => setOpen(!open)}>
          <Icon name="filter" />{active > 0 && <b>{active}</b>}
        </button>
      </div>
      <div className="explore-kinds" role="group" aria-label="Show">
        {DOMAINS.map(([d, label]) => (
          <button key={d} type="button" className="explore-kind" aria-pressed={domains.includes(d)} onClick={() => pickDomain(d)}>{label}</button>
        ))}
      </div>
      {open && any && (
        <div className="explore-filters" role="group" aria-label="Filters">
          {faculties.length > 0 && <Chips label="Faculty" options={faculties.map((f): [string, string] => [f, f])} on={schools} onPick={(f) => setSchools(flip(schools, f))} />}
          <Chips label="Residence" options={residenceChips} on={residences} onPick={(r) => setResidences(flip(residences, r))} />
          {shows('degrees') && (
            <Chips label="Degree type" options={GALLERY_KINDS.map((k): [GalleryKind, string] => [k.id, k.label])} on={kinds} onPick={(k) => setKinds(flip(kinds, k))} />
          )}
          {showsModules && (<>
            <Chips label="Module type" options={[...MODULE_LEVELS, ...KIND_TAGS.map((t): [string, string] => [t, t])]} on={[...levels, ...tags]}
              onPick={(v) => (KIND_TAGS.includes(v) ? setTags(flip(tags, v)) : setLevels(flip(levels, v)))} />
            <Chips label="Semester" options={MODULE_SEMS} on={sems} onPick={(s) => setSems(flip(sems, s))} />
            <label className="ef-row"><span className="ui-label">Degree</span>
              <select className={fieldClass()} value={degree} onChange={(e) => setDegree(e.target.value)} aria-label="Degree">
                <option value="">Any degree</option>
                {degreeGroups.map(([label, list]) => (
                  <optgroup key={label} label={label}>
                    {list.map((p) => <option key={programmeTag(p)} value={programmeTag(p)}>{p.label}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
          </>)}
          {shows('extras') && (<>
            <Chips label="CCA type" options={categoriesOf(DIRECTORY).map((c): [string, string] => [c, c])} on={categories} onPick={(c) => setCategories(flip(categories, c))} />
          </>)}
          {active > 0 && <Button look="line" icon="x" onClick={clear}>Clear filters</Button>}
        </div>
      )}
      <div className="explore-results">
        {shows('degrees') && <ExploreGallery {...props} query={query} kinds={kinds} schools={schools} residences={residences} />}
        {showsModules && <ModuleGallery semesters={props.semesters} programmes={programmes} query={query} faculties={schools} residences={residences} levels={levels} sems={sems} tags={tags} degree={degree} />}
        {shows('extras') && <CcaGallery semesters={props.semesters} query={query} categories={categories} residences={residences} faculties={schools} />}
        {(any || !!query.trim()) && <p className="explore-none" role="status">No matches</p>}
      </div>
    </section>
  );
};
