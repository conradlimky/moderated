/** Explore's CCAs: the CCA directory in the same gallery and detail-dialog style as programmes.
 * Category tabs follow the directory's categories, with Business clubs (every group tagged
 * business). A group can be added straight to the student's commitments for a chosen term. */
import { useState } from 'react';
import type { StudentSemester } from '@shared/types';
import { academicTerm, readHomeProfile } from '@shared/host';
import { BUSINESS, categoriesOf, DIRECTORY, inCategory, pickList, residenceOf, TAG_LABELS, type Cca } from '../lib/ccas';
import { newId, saveCommitment, termIdLabel } from '../lib/commitments';
import { Button, Dialog, fieldClass, Segmented } from '../ui';
import { commitmentColumns } from './CommitmentPlan';
import { GalleryCard } from './ExploreGallery';

const ALL = 'All';

export const CcaGallery = ({ semesters, list = DIRECTORY }: { semesters: StudentSemester[]; list?: Cca[] }) => {
  const [category, setCategory] = useState(ALL);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Cca | null>(null);
  const home = readHomeProfile();
  const residence = residenceOf(home);
  const tabs = [ALL, BUSINESS, ...categoriesOf(list)];
  const count = (t: string) => list.filter((c) => t === ALL || inCategory(c, t)).length;
  const shown = pickList(list, { residence, query, category: category === ALL ? null : category });
  return (
    <section className="flex min-w-0 flex-col gap-5" aria-label="CCAs">
      <div className="flex flex-col gap-2.5 rounded-2xl border border-ink/10 bg-paper/35 p-3">
        <Segmented look="open" label="CCA category" className="flex-wrap text-sm" value={category} onChange={setCategory}
          options={tabs.filter((t) => count(t) > 0 || t === ALL).map((t) => ({ id: t, label: <><span>{t}</span>
            <span className={`text-xs ${category === t ? 'text-canvas/70' : 'text-muted/70'}`}>{count(t)}</span></> }))} />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search groups" aria-label="Search CCAs"
          className="w-full rounded-xl border border-ink/15 bg-canvas px-3 py-2 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-pin sm:max-w-xs" />
      </div>
      {!shown.length ? (
        <div role="status" className="rounded-2xl border border-dashed border-ink/20 bg-paper/35 px-5 py-8 text-center">
          <p className="text-sm font-medium text-ink">{list.length ? 'No groups match.' : 'The CCA directory is empty.'}</p>
        </div>
      ) : (
        <ul role="list" className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((c) => (
            <li key={c.id} className="min-w-0">
              <GalleryCard title={c.name} typeLabel={c.categories[0] ?? 'Group'} selected={c.residence === residence && !!residence}
                faculty={c.residenceName} selectedLabel="Your residence"
                meta={c.tags.map((t) => TAG_LABELS[t]).join(' · ') || undefined} onDetails={() => setOpen(c)} />
            </li>
          ))}
        </ul>
      )}
      {open && <CcaDetails cca={open} semesters={semesters} matric={home?.matric ?? `${academicTerm().year}-${academicTerm().year + 1}`} onClose={() => setOpen(null)} />}
    </section>
  );
};

/** A group's details, and adding it to the student's commitments for a term. */
const CcaDetails = ({ cca, semesters, matric, onClose }: { cca: Cca; semesters: StudentSemester[]; matric: string; onClose: () => void }) => {
  const terms = commitmentColumns(semesters, matric).filter((c) => c.kind === 'term');
  const now = academicTerm();
  const current = `${now.year}-${now.year + 1}:${now.sem}`;
  const [term, setTerm] = useState(terms.find((t) => t.id === current)?.id ?? terms[0]?.id ?? current);
  const [added, setAdded] = useState<string | null>(null);
  const add = () => {
    saveCommitment({ id: newId(), name: cca.name, type: 'cca', org: cca.name, terms: [term], entries: [] });
    setAdded(termIdLabel(term, matric));
  };
  return (
    <Dialog title={cca.name} subtitle={[cca.residenceName, ...cca.categories].filter(Boolean).join(' · ')} onClose={onClose}
      header={cca.tags.length > 0 && <div className="flex flex-wrap gap-1.5">{cca.tags.map((t) => <span key={t} className="rounded-full bg-ink/[0.07] px-2 py-0.5 text-xs font-semibold">{TAG_LABELS[t]}</span>)}</div>}>
      <div className="flex flex-col gap-3 text-sm">
        {cca.about && <p className="leading-relaxed">{cca.about}</p>}
        {cca.tags.includes('ras') && <p className="text-xs text-muted">RAS: this group can recommend members for on-campus housing (Residence Admission Scheme).</p>}
        {cca.url && <a className="underline" href={cca.url} target="_blank" rel="noreferrer">Visit its page</a>}
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1"><span className="ui-label">Add to my commitments for</span>
            <select className={fieldClass()} value={term} onChange={(e) => { setTerm(e.target.value); setAdded(null); }} aria-label="Term">
              {(terms.length ? terms.map((t) => t.id) : [current]).map((id) => <option key={id} value={id}>{termIdLabel(id, matric)}</option>)}
            </select></label>
          <Button look="ink" icon="plus" onClick={add}>Add to commitments</Button>
        </div>
        {added && <p role="status" className="text-xs font-medium">Added to your commitments for {added}. Add its times in the Planner or Timetable.</p>}
      </div>
    </Dialog>
  );
};
