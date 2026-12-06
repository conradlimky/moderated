import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '../ui';
import type {
  Major,
  SecondaryProgramme,
  SpecialProgramme,
  StudentSemester,
  WaivedModule,
} from '@shared/types';
import {
  PATHWAY_INFO,
  buildNocPreviews,
  byLabel,
  filterProgrammes,
  getPathwayInfo,
  matchesPathwayQuery,
  programmeKindLabel,
  secondarySelectionBlock,
  type GalleryKind,
} from '../lib/gallery';
import { ExploreDetailDialog, type ExploreDetail } from './ExploreDetailDialog';

interface Props {
  majors: Major[];
  majorId: string;
  secondMajors: SecondaryProgramme[];
  minors: SecondaryProgramme[];
  secondMajorId: string | null;
  minorIds: string[];
  specialProgrammes: SpecialProgramme[];
  semesters: StudentSemester[];
  waivedModules: WaivedModule[];
  onRequestSwitchMajor: (id: string) => void;
  setSecondMajorId: (id: string | null) => void;
  toggleMinorId: (id: string) => void;
  togglePathway: (programme: SpecialProgramme) => void;
}

/** Explore's programmes: primary majors, second majors, minors and global pathways, filtered by the
 * search, the programme types picked (none picked: all) and a faculty. */
export const ExploreGallery = ({
  majors,
  majorId,
  secondMajors,
  minors,
  secondMajorId,
  minorIds,
  specialProgrammes,
  semesters,
  waivedModules,
  onRequestSwitchMajor,
  setSecondMajorId,
  toggleMinorId,
  togglePathway,
  query,
  kinds,
  schools,
}: Props & { query: string; kinds: GalleryKind[]; schools: string[] }) => {
  const [detail, setDetail] = useState<ExploreDetail | null>(null);
  const shows = (k: GalleryKind) => !kinds.length || kinds.includes(k);

  const visibleMajors = shows('major') ? filterProgrammes(majors.filter((m) => m.id !== 'your-degree'), query, schools) : [];
  const visibleSecondary = [
    ...(shows('second-major') ? filterProgrammes(secondMajors, query, schools) : []),
    ...(shows('minor') ? filterProgrammes(minors, query, schools) : []),
  ];
  // pathways have no faculty: a faculty filter leaves them out
  const pathwaysOn = shows('overseas') && !schools.length;
  const visiblePathways = useMemo(
    () => (pathwaysOn ? PATHWAY_INFO.filter((info) => info.kind !== 'noc' && matchesPathwayQuery(info, query)) : []),
    [pathwaysOn, query],
  );
  // pathways and NOC share one alphabetical list
  const overseasOrder = useMemo(() => {
    const labels = [...visiblePathways.map((info) => getPathwayInfo(info.id)?.label ?? info.label), 'NOC'].sort(byLabel);
    return (label: string) => 10000 + labels.indexOf(label);
  }, [visiblePathways]);
  const nocPreviews = useMemo(() => buildNocPreviews(majors, majorId), [majors, majorId]);

  const nocVisible = pathwaysOn && matchesPathwayQuery({ ...PATHWAY_INFO.find((i) => i.kind === 'noc')!, label: 'NOC' }, query);
  const currentNoc = specialProgrammes.find((p) => p.startsWith('noc-'));

  return (
    <>
        <ul role="list" aria-label="Programmes" className="explore-list">
          {visibleMajors.map((major) => (
              <li key={major.id} className="min-w-0">
                <GalleryCard
                  title={major.label}
                  typeLabel="Primary major"
                  faculty={major.school}
                  meta={`${major.totalMcTarget} AU`}
                  selected={major.id === majorId}
                  selectedLabel="Current plan"
                  onDetails={() => setDetail({ kind: 'major', major })}
                  action={
                    <Button look="pin" icon="wand" lift className="gen-plan gen-plan--sm" onClick={() => onRequestSwitchMajor(major.id)}
                      aria-label={`Generate plan for ${major.label}`}>Generate plan</Button>
                  }
                />
              </li>
            ))}

          {visibleSecondary.map((programme) => {
              const selected =
                programme.kind === 'minor' ? minorIds.includes(programme.id) : secondMajorId === programme.id;
              const blockReason = secondarySelectionBlock(programme, { majorId, secondMajorId, minorIds });
              return (
                <li key={`${programme.kind}-${programme.id}`} className="min-w-0">
                  <GalleryCard
                    title={programme.label}
                    typeLabel={programmeKindLabel(programme)}
                    faculty={programme.school}
                    meta={
                      programme.requirements.length > 0
                        ? `${programme.mcTarget} AU`
                        : `${programme.mcTarget} AU · Manual review`
                    }
                    selected={selected}
                    selectedLabel={selected ? 'In plan' : undefined}
                    onDetails={() => setDetail({ kind: 'secondary', programme })}
                    blockReason={selected ? undefined : blockReason}
                    action={
                      <button
                        type="button"
                        onClick={() => {
                          if (programme.kind === 'minor') toggleMinorId(programme.id);
                          else setSecondMajorId(selected ? null : programme.id);
                        }}
                        disabled={!selected && Boolean(blockReason)}
                        aria-label={selected ? `Remove ${programme.label} from plan` : `Add ${programme.label} to plan`}
                        className={`min-h-11 rounded-xl px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                          selected
                            ? 'border border-ink/15 bg-canvas text-ink hover:bg-paper'
                            : 'bg-ink text-canvas hover:opacity-90'
                        }`}
                      >
                        {selected ? 'Remove' : 'Add'}
                      </button>
                    }
                  />
                </li>
              );
            })}

          {visiblePathways.map((info) => {
              const selected = specialProgrammes.includes(info.id);
              const otherNoc = info.id.startsWith('noc-')
                ? specialProgrammes.find((programme) => programme.startsWith('noc-') && programme !== info.id)
                : undefined;
              return (
                <li key={info.id} className="min-w-0" style={{ order: overseasOrder(getPathwayInfo(info.id)?.label ?? info.label) }}>
                  <GalleryCard
                    title={getPathwayInfo(info.id)?.label ?? info.label}
                    typeLabel="Global pathway"
                    faculty={info.faculty}
                    selected={selected}
                    selectedLabel={selected ? 'In plan' : undefined}
                    onDetails={() => setDetail({ kind: 'pathway', id: info.id })}
                    action={
                      <button
                        type="button"
                        onClick={() => togglePathway(info.id)}
                        aria-label={selected ? `Remove ${info.label} from plan` : `Select ${info.label}`}
                        className={`min-h-11 rounded-xl px-3 py-1.5 text-sm font-medium transition-colors ${
                          selected
                            ? 'border border-ink/15 bg-canvas text-ink hover:bg-paper'
                            : 'bg-ink text-canvas hover:opacity-90'
                        }`}
                      >
                        {selected ? 'Remove' : otherNoc ? 'Replace NOC' : 'Select'}
                      </button>
                    }
                  />
                </li>
              );
            })}

          {nocVisible && (
            <li className="min-w-0" style={{ order: overseasOrder('NOC') }}>
              <GalleryCard
                title="NOC"
                typeLabel="Global pathway"
                faculty="NUS Overseas Colleges"
                selected={Boolean(currentNoc)}
                selectedLabel={currentNoc ? 'In plan' : undefined}
                onDetails={() => setDetail({ kind: 'noc' })}
                action={
                  <button
                    type="button"
                    onClick={() => togglePathway(currentNoc ?? 'noc-3-month')}
                    aria-label={currentNoc ? 'Remove NOC from plan' : 'Select NOC'}
                    className={`min-h-11 rounded-xl px-3 py-1.5 text-sm font-medium transition-colors ${
                      currentNoc ? 'border border-ink/15 bg-canvas text-ink hover:bg-paper' : 'bg-ink text-canvas hover:opacity-90'
                    }`}
                  >
                    {currentNoc ? 'Remove' : 'Select'}
                  </button>
                }
              />
            </li>
          )}
        </ul>

      {detail && (
        <ExploreDetailDialog
          target={detail}
          majorId={majorId}
          secondMajorId={secondMajorId}
          minorIds={minorIds}
          specialProgrammes={specialProgrammes}
          semesters={semesters}
          waivedModules={waivedModules}
          nocPreviews={nocPreviews}
          onClose={() => setDetail(null)}
          onRequestSwitchMajor={(id) => {
            setDetail(null);
            onRequestSwitchMajor(id);
          }}
          setSecondMajorId={setSecondMajorId}
          toggleMinorId={toggleMinorId}
          togglePathway={togglePathway}
        />
      )}
    </>
  );
};

export const GalleryCard = ({
  title,
  typeLabel,
  faculty,
  meta,
  selected,
  selectedLabel,
  action,
  blockReason,
  onDetails,
}: {
  title: string;
  typeLabel: string;
  faculty?: string;
  meta?: string;
  selected: boolean;
  selectedLabel?: string;
  action?: ReactNode;
  blockReason?: string;
  onDetails: () => void;
}) => (
  <article
    className={`flex h-full min-w-0 flex-col gap-2 rounded-2xl border bg-paper/45 p-4 ${
      selected ? 'border-ink/30' : 'border-ink/10'
    }`}
  >
    <div className="flex min-w-0 items-start justify-between gap-2">
      <h2 className="min-w-0 break-words text-sm font-semibold leading-snug text-ink">{title}</h2>
      <span className="shrink-0 rounded-full bg-ink/[0.07] px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
        {typeLabel}
      </span>
    </div>
    {faculty && <p className="break-words text-xs leading-snug text-muted">{faculty}</p>}
    {meta && <p className="text-xs leading-snug text-muted">{meta}</p>}
    {selected && selectedLabel && (
      <p className="text-xs font-medium text-ink">{selectedLabel}</p>
    )}
    {blockReason && <p className="text-xs leading-snug text-amber-800">{blockReason}</p>}
    <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
      <button
        type="button"
        onClick={onDetails}
        aria-label={`View details for ${title}`}
        className="min-h-11 rounded-xl px-3 py-1.5 text-sm font-medium text-ink underline-offset-2 transition-colors hover:bg-ink/[0.06]"
      >
        View details
      </button>
      {action}
    </div>
  </article>
);
