import { useMemo, useRef } from 'react';
import type {
  Major,
  SecondaryProgramme,
  SpecialProgramme,
  StudentSemester,
  WaivedModule,
} from '@shared/types';
import { Dialog } from './Dialog';
import {
  buildMajorRequirementGroups,
  buildProgrammeCoverage,
  coverageStatusLabel,
  getPathwayInfo,
  programmeKindLabel,
  secondarySelectionBlock,
  type MajorRequirementItem,
  type NocPreview,
  type ProgrammeCoverageRow,
} from '../lib/gallery';

export type ExploreDetail =
  | { kind: 'major'; major: Major }
  | { kind: 'secondary'; programme: SecondaryProgramme }
  | { kind: 'pathway'; id: SpecialProgramme }
  | { kind: 'noc' };

interface Props {
  target: ExploreDetail;
  majorId: string;
  secondMajorId: string | null;
  minorIds: string[];
  specialProgrammes: SpecialProgramme[];
  semesters: StudentSemester[];
  waivedModules: WaivedModule[];
  nocPreviews: NocPreview[];
  onClose: () => void;
  onRequestSwitchMajor: (id: string) => void;
  setSecondMajorId: (id: string | null) => void;
  toggleMinorId: (id: string) => void;
  togglePathway: (programme: SpecialProgramme) => void;
}

const actionButton = (primary: boolean, disabled = false): string =>
  `min-h-11 rounded-xl px-4 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-45 ${
    primary ? 'bg-ink text-canvas hover:opacity-90' : 'border border-ink/15 bg-canvas text-ink hover:bg-paper'
  }`;

export const ExploreDetailDialog = ({
  target,
  majorId,
  secondMajorId,
  minorIds,
  specialProgrammes,
  semesters,
  waivedModules,
  nocPreviews,
  onClose,
  onRequestSwitchMajor,
  setSecondMajorId,
  toggleMinorId,
  togglePathway,
}: Props) => {
  const skipRestoreRef = useRef<(() => void) | null>(null);
  const skipRestore = () => skipRestoreRef.current?.();

  const programme = target.kind === 'secondary' ? target.programme : null;
  const coverage = useMemo(
    () => (programme ? buildProgrammeCoverage(programme, semesters, waivedModules) : null),
    [programme, semesters, waivedModules],
  );

  const heading =
    target.kind === 'major'
      ? { title: target.major.label, subtitle: `${target.major.school} · ${target.major.batches.join(', ')}` }
      : target.kind === 'secondary'
        ? { title: target.programme.label, subtitle: `${programmeKindLabel(target.programme)}${target.programme.school ? ` · ${target.programme.school}` : ''}` }
        : target.kind === 'noc'
          ? { title: 'NOC', subtitle: 'NUS Overseas Colleges · Global pathway' }
          : { title: getPathwayInfo(target.id)?.label ?? target.id, subtitle: 'Global Pathway experience' };

  return (
    <Dialog size="lg" title={heading.title} subtitle={heading.subtitle} onClose={onClose} skipRestoreRef={skipRestoreRef}>
        <div className="flex flex-col gap-4">
          {target.kind === 'major' && (
            <MajorDetails
              major={target.major}
              isCurrent={target.major.id === majorId}
              onRequestSwitchMajor={(id) => {
                skipRestore();
                onRequestSwitchMajor(id);
              }}
            />
          )}

          {target.kind === 'secondary' && programme && coverage && (
            <SecondaryDetails
              programme={programme}
              coverage={coverage}
              selected={
                programme.kind === 'minor' ? minorIds.includes(programme.id) : secondMajorId === programme.id
              }
              blockReason={secondarySelectionBlock(programme, {
                majorId,
                secondMajorId,
                minorIds,
              })}
              onToggle={() => {
                if (programme.kind === 'minor') toggleMinorId(programme.id);
                else {
                  const isSelected = secondMajorId === programme.id;
                  setSecondMajorId(isSelected ? null : programme.id);
                }
              }}
            />
          )}

          {target.kind === 'noc' && (
            <NocDetails specialProgrammes={specialProgrammes} nocPreviews={nocPreviews} togglePathway={togglePathway} />
          )}

          {target.kind === 'pathway' && (
            <PathwayDetails
              id={target.id}
              selected={specialProgrammes.includes(target.id)}
              specialProgrammes={specialProgrammes}
              nocPreviews={nocPreviews}
              onToggle={() => togglePathway(target.id)}
            />
          )}
        </div>
    </Dialog>
  );
};

const MajorDetails = ({
  major,
  isCurrent,
  onRequestSwitchMajor,
}: {
  major: Major;
  isCurrent: boolean;
  onRequestSwitchMajor: (id: string) => void;
}) => {
  const groups = buildMajorRequirementGroups(major);

  return (
    <>
      <div className="flex items-center justify-between gap-3 rounded-xl border border-ink/10 bg-paper/55 px-3 py-2.5">
        <span className="text-sm text-muted">Degree target</span>
        <span className="text-sm font-semibold text-ink">{major.totalMcTarget} AU</span>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-ink">Curriculum breakdown</h3>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {major.categories.map((category) => (
            <li key={category.id} className="flex items-baseline justify-between gap-2 rounded-xl bg-paper/45 px-3 py-2">
              <span className="min-w-0 break-words text-sm text-ink">{category.label}</span>
              {category.mcTarget !== undefined && (
                <span className="shrink-0 text-xs text-muted">{category.mcTarget} AU</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-ink">Module requirements</h3>
        {groups.map((group) => (
          <div key={group.id} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-sm font-semibold text-ink">{group.label}</h4>
              {group.mcTarget !== undefined && (
                <span className="shrink-0 text-xs text-muted">{group.mcTarget} AU</span>
              )}
            </div>
            <ul className="flex flex-col gap-1.5">
              {group.requirements.map((requirement) => (
                <MajorRequirementRow key={requirement.name} requirement={requirement} />
              ))}
            </ul>
          </div>
        ))}
      </section>

      <p className="text-sm leading-relaxed text-muted">
        {isCurrent
          ? 'This is your current primary major.'
          : 'Switching replaces your current plan after you confirm; only the new major’s saved or generated plan is loaded.'}
      </p>
      {isCurrent ? (
        <p className="rounded-xl border border-ink/10 bg-paper/60 px-3 py-2 text-sm font-medium text-ink">
          Currently planning this major
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => onRequestSwitchMajor(major.id)} className={actionButton(true)}>
            Load generated plan
          </button>
          <span className="text-xs text-muted">You will be asked to confirm before anything changes.</span>
        </div>
      )}
    </>
  );
};

const MajorRequirementRow = ({ requirement }: { requirement: MajorRequirementItem }) => (
  <li className="rounded-xl bg-paper/45 px-3 py-2">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <span className="min-w-0 flex-1 break-words text-sm text-ink">{requirement.name}</span>
      {requirement.nonCourse ? (
        <span className="shrink-0 text-xs font-medium text-muted">Non-module requirement</span>
      ) : requirement.amount ? (
        <span className="shrink-0 text-xs text-muted">{requirement.amount}</span>
      ) : null}
    </div>
    {requirement.courses.length > 0 && (
      <p className="mt-1 break-words text-xs leading-snug text-muted">
        Eligible modules: {requirement.courses.join(', ')}
      </p>
    )}
    {requirement.alternatives.length > 0 && (
      <p className="mt-0.5 break-words text-xs leading-snug text-muted">
        Alternative: {requirement.alternatives.join(' · ')}
      </p>
    )}
    {requirement.globalPathway && (
      <p className="mt-0.5 text-xs leading-snug text-muted">Choose a pathway on the Home card.</p>
    )}
  </li>
);

const SecondaryDetails = ({
  programme,
  coverage,
  selected,
  blockReason,
  onToggle,
}: {
  programme: SecondaryProgramme;
  coverage: ReturnType<typeof buildProgrammeCoverage>;
  selected: boolean;
  blockReason?: string;
  onToggle: () => void;
}) => (
  <>
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <Fact label="Type" value={programmeKindLabel(programme)} />
      <Fact label="Target" value={`${programme.mcTarget} AU`} />
      <Fact label="Faculty" value={programme.school ?? 'Not listed'} />
    </dl>

    {coverage.authored ? (
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-ink">Checklist coverage</h3>
        <div className="rounded-xl border border-ink/10 bg-paper/55 px-3 py-2.5">
          <p className="text-sm font-medium leading-relaxed text-ink">
            {coverage.allCovered
              ? `All ${coverage.rows.length} module requirements are covered by your current plan.`
              : `${coverage.covered} of ${coverage.rows.length} module requirements covered by your current plan${coverage.partial > 0 ? ` · ${coverage.partial} partly covered` : ''}.`}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Checklist coverage only; transfers, substitutions, approvals and exact remaining units still
            need manual review.
          </p>
        </div>
        <ul className="flex flex-col gap-1.5">
          {coverage.rows.map((row) => (
            <CoverageRow key={row.name} row={row} />
          ))}
        </ul>
      </section>
    ) : (
      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold text-ink">Module requirements</h3>
        <div className="rounded-xl border border-ink/10 bg-paper/55 px-3 py-3">
          <p className="text-sm font-medium leading-relaxed text-ink">
            Manual review required — this planner does not store the module checklist for this programme.
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Target: {programme.mcTarget} AU. Confirm module rules, substitutions and eligibility with the
            official source or the programme office before relying on this planning choice.
          </p>
        </div>
      </section>
    )}

    {programme.sourceUrl && (
      <a
        href={programme.sourceUrl}
        target="_blank"
        rel="noreferrer"
        className="w-fit text-sm font-medium text-ink underline underline-offset-2"
      >
        Official NUS requirements ↗
      </a>
    )}

    {selected && (
      <p className="text-xs text-muted">
        Selected in your plan. Coverage updates as modules are placed, waived or removed.
      </p>
    )}
    {blockReason && <p className="text-xs font-medium text-amber-800">{blockReason}</p>}

    <div className="flex flex-wrap items-center gap-2 border-t border-ink/10 pt-3">
      <button
        type="button"
        onClick={onToggle}
        disabled={!selected && Boolean(blockReason)}
        className={actionButton(!selected)}
      >
        {selected ? 'Remove from plan' : `Add ${programmeKindLabel(programme).toLowerCase()}`}
      </button>
      {selected && (
        <span className="text-xs text-muted">
          Removing is always available, even if the combination later needs review.
        </span>
      )}
    </div>
  </>
);

const CoverageRow = ({ row }: { row: ProgrammeCoverageRow }) => (
  <li className="flex items-start gap-2 rounded-xl bg-paper/45 px-3 py-2">
    <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
      row.status === 'covered' ? 'bg-ink' : row.status === 'partial' ? 'bg-amber-500' : 'border border-muted'
    }`} />
    <div className="min-w-0 flex-1">
      <p className="break-words text-sm leading-relaxed text-ink">{row.name}</p>
      {row.info && row.status !== 'covered' && (
        <p className="mt-0.5 text-xs leading-snug text-amber-800">{row.info}</p>
      )}
    </div>
    <span className="shrink-0 text-right text-xs leading-snug text-muted">
      {row.have}/{row.need}{row.units ? 'u' : ''}
      <span className="block">{coverageStatusLabel[row.status]}</span>
    </span>
  </li>
);

const PathwayDetails = ({
  id,
  selected,
  specialProgrammes,
  nocPreviews,
  onToggle,
}: {
  id: SpecialProgramme;
  selected: boolean;
  specialProgrammes: SpecialProgramme[];
  nocPreviews: NocPreview[];
  onToggle: () => void;
}) => {
  const info = getPathwayInfo(id);
  if (!info) return null;
  const preview = id.startsWith('noc-')
    ? nocPreviews.find((candidate) => candidate.duration === id.slice(4))
    : undefined;
  const otherNoc = id.startsWith('noc-')
    ? specialProgrammes.find((programme) => programme.startsWith('noc-') && programme !== id)
    : undefined;
  const otherNocLabel = otherNoc ? getPathwayInfo(otherNoc)?.label ?? otherNoc : null;

  return (
    <>
      <ul className="flex flex-col gap-1.5">
        {info.effects.map((effect) => (
          <li key={effect} className="flex items-start gap-2 text-sm leading-relaxed text-muted">
            <span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink/50" />
            <span>{effect}</span>
          </li>
        ))}
      </ul>

      {preview && (
        <section className="rounded-xl border border-ink/10 bg-paper/55 px-3 py-2.5">
          <h3 className="text-sm font-semibold text-ink">Preview with {preview.label}</h3>
          <dl className="mt-2 flex flex-col gap-1.5">
            <PreviewRow
              label="Making Connections"
              value={preview.waiverCount > 0
                ? `${preview.defaultMceNeed} → ${preview.mceNeed} MCEs`
                : `${preview.defaultMceNeed} MCEs · no waiver`}
            />
            {preview.nusCollegeTarget !== null && preview.adjustedNusCollegeTarget !== null && (
              <PreviewRow
                label="NUS College AU target"
                value={preview.waiverCount > 0
                  ? `${preview.nusCollegeTarget} → ${preview.adjustedNusCollegeTarget} AU`
                  : `${preview.nusCollegeTarget} AU`}
              />
            )}
            <PreviewRow
              label="Unrestricted electives"
              value={preview.waiverCount > 0
                ? `${preview.ueTarget} → ${preview.adjustedUeTarget} AU`
                : `${preview.ueTarget} AU`}
            />
          </dl>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Previewed against your current primary major before any NOC adjustment. Choosing a different
            NOC replaces only the previous NOC duration.
          </p>
        </section>
      )}

      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {info.links.map((link) => (
          <a
            key={link.url}
            href={link.url}
            target="_blank"
            rel="noreferrer"
            className="text-sm font-medium text-ink underline underline-offset-2"
          >
            {link.label} ↗
          </a>
        ))}
      </div>

      {otherNocLabel && !selected && (
        <p className="text-xs text-muted">
          Selecting {info.label} replaces {otherNocLabel}; other pathways stay selected.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-ink/10 pt-3">
        <button type="button" onClick={onToggle} className={actionButton(!selected)}>
          {selected ? 'Remove from plan' : otherNocLabel ? 'Replace with this NOC' : 'Select pathway'}
        </button>
      </div>
    </>
  );
};

const Fact = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-xl border border-ink/10 bg-paper/55 px-3 py-2">
    <dt className="text-xs text-muted">{label}</dt>
    <dd className="mt-0.5 break-words text-sm font-semibold text-ink">{value}</dd>
  </div>
);

const PreviewRow = ({ label, value }: { label: string; value: string }) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className="text-xs text-muted">{label}</dt>
    <dd className="shrink-0 text-sm font-medium text-ink">{value}</dd>
  </div>
);

/** NOC as one pathway: the three durations side by side, chosen from the table. */
const NocDetails = ({ specialProgrammes, nocPreviews, togglePathway }: {
  specialProgrammes: SpecialProgramme[];
  nocPreviews: NocPreview[];
  togglePathway: (programme: SpecialProgramme) => void;
}) => {
  const current = specialProgrammes.find((p) => p.startsWith('noc-'));
  const label: Record<string, string> = { '3-month': '3 months', '6-month': '6 months', '1-year': '12 months' };
  return (
    <>
      <ul className="flex flex-col gap-1.5">
        {['Selecting NOC satisfies the planned Global Pathway requirement in your plan.',
          'Longer NOCs waive Making Connections electives (MCEs); HSS/ST domain and taught-module minimums still apply.',
          'Industry Experience credit needs an approved internship module placed on the plan.'].map((effect) => (
          <li key={effect} className="flex items-start gap-2 text-sm leading-relaxed text-muted">
            <span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ink/50" />
            <span>{effect}</span>
          </li>
        ))}
      </ul>
      <div className="shrink-0 overflow-x-auto">
        <table className="noc-table">
          <thead>
            <tr><th>Duration</th><th>MCEs waived</th><th>MCEs needed</th><th>NUS College</th><th>Electives</th><th aria-label="Choose" /></tr>
          </thead>
          <tbody>
            {nocPreviews.map((p) => {
              const id = `noc-${p.duration}` as SpecialProgramme;
              const on = current === id;
              return (
                <tr key={p.duration} className={on ? 'on' : ''}>
                  <th scope="row">{label[p.duration] ?? p.label}</th>
                  <td>{p.waiverCount}</td>
                  <td>{p.mceNeed} MCEs</td>
                  <td>{p.adjustedNusCollegeTarget ?? '—'} AU</td>
                  <td>{p.adjustedUeTarget} AU</td>
                  <td>
                    {on ? <span className="noc-table__on">In plan</span> : (
                      <button type="button" onClick={() => togglePathway(id)} aria-label={`Choose NOC for ${label[p.duration]}`}>Choose</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {(getPathwayInfo('noc-1-year')?.links ?? []).map((link) => (
          <a key={link.url} href={link.url} target="_blank" rel="noreferrer" className="text-sm font-medium text-ink underline underline-offset-2">{link.label} ↗</a>
        ))}
      </div>
      {current && (
        <div className="flex flex-wrap items-center gap-2 border-t border-ink/10 pt-3">
          <button type="button" onClick={() => togglePathway(current)} className={actionButton(false)}>Remove NOC from plan</button>
        </div>
      )}
    </>
  );
};
