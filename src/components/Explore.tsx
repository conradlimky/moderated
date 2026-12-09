/** Explore: every degree programme, every module and every extracurricular, a search and a filter panel.
 * Under the search, Degrees, Modules and Extracurriculars pick what to show (any number; none picked: nothing).
 * The panel picks the faculties (for all three: a module and a CCA belong to one too; BizAd Club, after
 * the Business School, is its own groups) and each shown kind's own filters: degree types; levels,
 * semesters, tags and the degree that names a module; CCA categories and residences. */
import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import { readHomeProfile } from '@shared/host';
import { BIZAD, BIZAD_FACULTY, categoriesOf, DIRECTORY, facultiesOf, NUS_WIDE, residenceOf, residencesOf } from '../lib/ccas';
import { collectFaculties, GALLERY_KINDS, type GalleryKind } from '../lib/gallery';
import { Button, fieldClass, Icon, PickChip } from '../ui';
import { CcaGallery } from './CcaGallery';
import { ExploreGallery } from './ExploreGallery';
import { KIND_TAGS, programmeTag } from '../lib/moduleTags';
import { loadModules, ModuleGallery, MODULE_LEVELS, MODULE_SEMS } from './ModuleGallery';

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
  const [moduleFaculties, setModuleFaculties] = useState<string[]>([]);

  const shows = (d: Domain) => domains.includes(d);
  const showsModules = shows('modules');
  useEffect(() => {
    if (!showsModules || moduleFaculties.length) return;
    let live = true;
    loadModules().then((l) => { if (live) setModuleFaculties(l.faculties); });
    return () => { live = false; };
  }, [showsModules, moduleFaculties.length]);

  // the programmes that tag modules, and the degree picker's groups
  const programmes = useMemo(() => [...props.majors.filter((m) => m.id !== 'your-degree'), ...props.secondMajors, ...props.minors],
    [props.majors, props.secondMajors, props.minors]);
  const degreeGroups: [string, typeof programmes][] = [['Primary majors', props.majors.filter((m) => m.id !== 'your-degree')],
    ['Second majors', props.secondMajors], ['Minors', props.minors]];

  const mine = residenceOf(readHomeProfile());
  // every faculty a shown programme, module or CCA names (a programme of two, "A / B", is in each); BizAd Club after the Business School
  const faculties = [...new Set([
    ...(shows('degrees') ? collectFaculties([...props.majors.filter((m) => m.id !== 'your-degree'), ...props.secondMajors, ...props.minors]).flatMap((f) => f.value.split(' / ')) : []),
    ...(showsModules ? moduleFaculties : []),
    ...(shows('extras') ? facultiesOf(DIRECTORY) : []),
  ])].sort().flatMap((f) => (f === BIZAD_FACULTY && shows('extras') ? [f, BIZAD] : [f]));
  // the BizAd Club is the Business School's, for programmes and modules
  const facultyNames = schools.map((f) => (f === BIZAD ? BIZAD_FACULTY : f));
  const active = kinds.length + schools.length + levels.length + sems.length + tags.length + (degree ? 1 : 0) + categories.length + residences.length;
  // a kind's own filters go when it stops showing
  const pickDomain = (d: Domain) => {
    const next = flip(domains, d);
    const still = (x: Domain) => next.includes(x);
    if (!still('degrees')) setKinds([]);
    if (!still('modules')) { setLevels([]); setSems([]); setTags([]); setDegree(''); }
    if (!still('extras')) { setCategories([]); setResidences([]); }
    setDomains(next);
  };
  const clear = () => { setKinds([]); setSchools([]); setLevels([]); setSems([]); setTags([]); setDegree(''); setCategories([]); setResidences([]); };

  return (
    <section className="explore" aria-label="Explore">
      <div className="explore-bar">
        <input type="search" className={fieldClass()} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Explore degrees, modules and extracurriculars" aria-label="Search Explore" />
        <button type="button" className={`explore-filter${active ? ' on' : ''}`} aria-label="Filters" aria-expanded={open} title="Filters" onClick={() => setOpen(!open)}>
          <Icon name="filter" />{active > 0 && <b>{active}</b>}
        </button>
      </div>
      <div className="explore-kinds" role="group" aria-label="Show">
        {DOMAINS.map(([d, label]) => (
          <button key={d} type="button" className="explore-kind" aria-pressed={domains.includes(d)} onClick={() => pickDomain(d)}>{label}</button>
        ))}
      </div>
      {open && (
        <div className="explore-filters" role="group" aria-label="Filters">
          {faculties.length > 0 && <Chips label="Faculty" options={faculties.map((f): [string, string] => [f, f])} on={schools} onPick={(f) => setSchools(flip(schools, f))} />}
          {shows('degrees') && (
            <Chips label="Degree type" options={GALLERY_KINDS.map((k): [GalleryKind, string] => [k.id, k.label])} on={kinds} onPick={(k) => setKinds(flip(kinds, k))} />
          )}
          {showsModules && (<>
            <Chips label="Level" options={MODULE_LEVELS} on={levels} onPick={(l) => setLevels(flip(levels, l))} />
            <Chips label="Semester" options={MODULE_SEMS} on={sems} onPick={(s) => setSems(flip(sems, s))} />
            <Chips label="Tag" options={KIND_TAGS.map((t): [string, string] => [t, t])} on={tags} onPick={(t) => setTags(flip(tags, t))} />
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
            <Chips label="Category" options={categoriesOf(DIRECTORY).map((c): [string, string] => [c, c])} on={categories} onPick={(c) => setCategories(flip(categories, c))} />
            <Chips label="Residence" options={[[NUS_WIDE, 'NUS-wide'], ...residencesOf(DIRECTORY, mine)]} on={residences} onPick={(r) => setResidences(flip(residences, r))} />
          </>)}
          {active > 0 && <Button look="line" icon="x" onClick={clear}>Clear filters</Button>}
        </div>
      )}
      <div className="explore-results">
        {shows('degrees') && <ExploreGallery {...props} query={query} kinds={kinds} schools={facultyNames} />}
        {showsModules && <ModuleGallery semesters={props.semesters} programmes={programmes} query={query} faculties={facultyNames} levels={levels} sems={sems} tags={tags} degree={degree} />}
        {shows('extras') && <CcaGallery semesters={props.semesters} query={query} categories={categories} residences={residences} faculties={schools} />}
        {domains.length > 0 && <p className="explore-none" role="status">No matches</p>}
      </div>
    </section>
  );
};
