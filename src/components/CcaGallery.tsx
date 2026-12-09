/** Explore's extracurriculars: the CCA directory in the same card and dialog style as programmes,
 * the student's residence first, filtered by the search and the categories, residences and faculties
 * picked (none picked: all; BizAd Club: its own groups). A group can be added
 * straight to the student's commitments for a chosen term. */
import { useState } from 'react';
import type { StudentSemester } from '@shared/types';
import { academicTerm, readHomeProfile } from '@shared/host';
import { DIRECTORY, inCategory, inFaculties, NUS_WIDE, pickList, residenceOf, tagsOf, type Cca } from '../lib/ccas';
import { newId, saveCommitment, termIdLabel } from '../lib/commitments';
import { Button, Dialog, fieldClass } from '../ui';
import { commitmentColumns } from './CommitmentPlan';
import { GalleryCard } from './ExploreGallery';
import { ShowMore, usePage } from './ShowMore';

export const CcaGallery = ({ semesters, query, categories, residences, faculties = [], list = DIRECTORY }: {
  semesters: StudentSemester[]; query: string; categories: string[]; residences: string[]; faculties?: string[]; list?: Cca[];
}) => {
  const [open, setOpen] = useState<Cca | null>(null);
  const home = readHomeProfile();
  const residence = residenceOf(home);
  const shown = pickList(list, { residence, query })
    .filter((c) => !categories.length || categories.some((k) => inCategory(c, k)))
    .filter((c) => !residences.length || residences.includes(c.residence ?? NUS_WIDE))
    .filter((c) => inFaculties(c, faculties));
  const [count, more] = usePage(JSON.stringify([query, categories, residences, faculties]));
  return (
    <>
      <ul role="list" aria-label="CCAs" className="explore-list">
        {shown.slice(0, count).map((c) => (
          <li key={c.id} className="min-w-0">
            <GalleryCard title={c.name} typeLabel={c.categories[0] ?? 'Group'} selected={c.residence === residence && !!residence}
              faculty={c.residenceName} selectedLabel="Your residence"
              meta={tagsOf(c).join(' · ') || undefined} onDetails={() => setOpen(c)} />
          </li>
        ))}
      </ul>
      <ShowMore shown={count} total={shown.length} what="extracurriculars" onMore={more} />
      {open && <CcaDetails cca={open} semesters={semesters} matric={home?.matric ?? `${academicTerm().year}-${academicTerm().year + 1}`} onClose={() => setOpen(null)} />}
    </>
  );
};

/** A group's details, and adding it to the student's commitments for a term. */
const CcaDetails = ({ cca, semesters, matric, onClose }: { cca: Cca; semesters: StudentSemester[]; matric: string; onClose: () => void }) => {
  const terms = commitmentColumns(semesters, matric).filter((c) => c.kind === 'term');
  const now = academicTerm();
  const current = `${now.year}-${now.year + 1}:${now.sem}`;
  const [term, setTerm] = useState(terms.find((t) => t.id === current)?.id ?? terms[0]?.id ?? current);
  const [added, setAdded] = useState(false);
  const add = () => {
    saveCommitment({ id: newId(), name: cca.name, type: 'cca', org: cca.name, terms: [term], entries: [] });
    setAdded(true);
  };
  return (
    <Dialog title={cca.name} subtitle={[cca.residenceName, ...cca.categories].filter(Boolean).join(' · ')} onClose={onClose}
      header={tagsOf(cca).length > 0 && <div className="flex flex-wrap gap-1.5">{tagsOf(cca).map((t) => <span key={t} className="rounded-full bg-ink/[0.07] px-2 py-0.5 text-xs font-semibold">{t}</span>)}</div>}>
      <div className="flex flex-col gap-3 text-sm">
        {cca.about && <p className="leading-relaxed">{cca.about}</p>}
        {cca.url && <a className="underline" href={cca.url} target="_blank" rel="noreferrer">Visit its page</a>}
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1"><span className="ui-label">Term</span>
            <select className={fieldClass()} value={term} onChange={(e) => { setTerm(e.target.value); setAdded(false); }} aria-label="Term">
              {(terms.length ? terms.map((t) => t.id) : [current]).map((id) => <option key={id} value={id}>{termIdLabel(id, matric)}</option>)}
            </select></label>
          <Button look="ink" icon={added ? 'check' : 'plus'} onClick={add}>{added ? 'Added' : 'Add commitment'}</Button>
        </div>
      </div>
    </Dialog>
  );
};
