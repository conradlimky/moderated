/** Explore: every programme and every extracurricular in one list, a search, and a filter panel.
 * The panel picks what to show (Modules, Extracurriculars; none picked: both), the faculties (for
 * both: a CCA belongs to one too; BizAd Club, after the Business School, is its own groups), and
 * inside each one picked, its own filters: programme types; CCA categories and residences. */
import { useState, type ComponentProps } from 'react';
import { readHomeProfile } from '@shared/host';
import { BIZAD, BIZAD_FACULTY, categoriesOf, DIRECTORY, facultiesOf, NUS_WIDE, residenceOf, residencesOf } from '../lib/ccas';
import { collectFaculties, GALLERY_KINDS, type GalleryKind } from '../lib/gallery';
import { Button, fieldClass, Icon, PickChip } from '../ui';
import { CcaGallery } from './CcaGallery';
import { ExploreGallery } from './ExploreGallery';

type Domain = 'modules' | 'extras';
const DOMAINS: [Domain, string][] = [['modules', 'Modules'], ['extras', 'Extracurriculars']];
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
  const [categories, setCategories] = useState<string[]>([]);
  const [residences, setResidences] = useState<string[]>([]);

  const mine = residenceOf(readHomeProfile());
  // every faculty a programme or a CCA names (a programme of two, "A / B", is in each); BizAd Club after the Business School
  const faculties = [...new Set([...collectFaculties([...props.majors.filter((m) => m.id !== 'your-degree'), ...props.secondMajors, ...props.minors])
    .flatMap((f) => f.value.split(' / ')), ...facultiesOf(DIRECTORY)])].sort()
    .flatMap((f) => (f === BIZAD_FACULTY ? [f, BIZAD] : [f]));
  // the BizAd Club is the Business School's, for programmes
  const programmeSchools = schools.map((f) => (f === BIZAD ? BIZAD_FACULTY : f));
  const active = domains.length + kinds.length + schools.length + categories.length + residences.length;
  const shows = (d: Domain) => !domains.length || domains.includes(d);
  // a domain's own filters go with it
  const pickDomain = (d: Domain) => {
    if (domains.includes(d) && d === 'modules') setKinds([]);
    if (domains.includes(d) && d === 'extras') { setCategories([]); setResidences([]); }
    setDomains(flip(domains, d));
  };
  const clear = () => { setDomains([]); setKinds([]); setSchools([]); setCategories([]); setResidences([]); };

  return (
    <section className="explore" aria-label="Explore">
      <div className="explore-bar">
        <input type="search" className={fieldClass()} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search Explore" />
        <button type="button" className={`explore-filter${active ? ' on' : ''}`} aria-label="Filters" aria-expanded={open} title="Filters" onClick={() => setOpen(!open)}>
          <Icon name="filter" />{active > 0 && <b>{active}</b>}
        </button>
      </div>
      {open && (
        <div className="explore-filters" role="group" aria-label="Filters">
          <Chips label="Show" options={DOMAINS} on={domains} onPick={pickDomain} />
          <Chips label="Faculty" options={faculties.filter((f) => f !== BIZAD || shows('extras')).map((f): [string, string] => [f, f])} on={schools} onPick={(f) => setSchools(flip(schools, f))} />
          {domains.includes('modules') && (
            <Chips label="Programme" options={GALLERY_KINDS.map((k): [GalleryKind, string] => [k.id, k.label])} on={kinds} onPick={(k) => setKinds(flip(kinds, k))} />
          )}
          {domains.includes('extras') && (<>
            <Chips label="Category" options={categoriesOf(DIRECTORY).map((c): [string, string] => [c, c])} on={categories} onPick={(c) => setCategories(flip(categories, c))} />
            <Chips label="Residence" options={[[NUS_WIDE, 'NUS-wide'], ...residencesOf(DIRECTORY, mine)]} on={residences} onPick={(r) => setResidences(flip(residences, r))} />
          </>)}
          {active > 0 && <Button look="line" icon="x" onClick={clear}>Clear filters</Button>}
        </div>
      )}
      <div className="explore-results">
        {shows('modules') && <ExploreGallery {...props} query={query} kinds={kinds} schools={programmeSchools} />}
        {shows('extras') && <CcaGallery semesters={props.semesters} query={query} categories={categories} residences={residences} faculties={schools} />}
        <p className="explore-none" role="status">No matches</p>
      </div>
    </section>
  );
};
