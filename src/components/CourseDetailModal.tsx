import { termRank } from '../lib/studyPlan';
import { useEffect, useState, useMemo } from 'react';
import { Dialog } from './Dialog';
import type { Major, PlacedModule } from '@shared/types';
import {
  fetchNusModsModuleDetail,
  formatPrerequisiteSummary,
  checkSemesterAvailability,
} from '@shared/nusmods';
import { missingPrereqs, prereqBases } from '../lib/prereqs';
import { courseBase } from '../lib/studyPlan';
import type { NusModsModuleDetail } from '@shared/nusmods';
import { MUTED } from '../lib/colors';
import { Icon } from '../ui';
import { ModuleReviews } from './ModuleReviews';

interface Props {
  /** a module in the plan, or one named anywhere else (Explore), with no category */
  module: Pick<PlacedModule, 'code' | 'name' | 'mcs'> & { categoryId?: string };
  major?: Major;
  /** the code its reviews are under, when not its own (a section's module: ACC1701 for ACC1701A) */
  reviewCode?: string;
  /** the heading, when not the module's code (a module's code over its sections) */
  title?: string;
  /** courses read before it; omitted for a waived course, which needs nothing */
  completedCodes?: string[];
  onClose: () => void;
  currentSem?: number;
  currentYear?: number;
  allPlacedModules?: { code: string; year: number; sem: number }[];
}

const semesterName = (sem: number): string =>
  ({ 1: 'Semester 1', 2: 'Semester 2', 3: 'Special Term 1', 4: 'Special Term 2' }[sem] ?? `Semester ${sem}`);

export const CourseDetailModal = ({
  module,
  major,
  reviewCode,
  title,
  completedCodes,
  onClose,
  currentSem,
  currentYear,
  allPlacedModules = [],
}: Props) => {
  const [detail, setDetail] = useState<NusModsModuleDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const category = major?.categories.find((c) => c.id === module.categoryId);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    fetchNusModsModuleDetail(module.code)
      .then(({ detail }) => {
        if (cancelled) return;
        setDetail(detail);
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [module.code]);

  // the same rules as the course card and the sample plan (prereqs.ts), from the course data
  const missing = completedCodes ? missingPrereqs(module.code, completedCodes) : null;
  const semAvailability = detail && currentSem ? checkSemesterAvailability(detail, currentSem) : null;
  const semesters = detail?.semesterData?.map((s) => s.semester) ?? [];

  // planned courses that name this one in their prerequisites
  const dependents = useMemo(() => allPlacedModules
    .filter((placed) => placed.code !== module.code && prereqBases(placed.code).includes(courseBase(module.code)))
    .map((placed) => ({ ...placed, isScheduledEarlier: currentYear !== undefined && currentSem !== undefined
      && termRank(placed.year, placed.sem) <= termRank(currentYear, currentSem) })),
  [allPlacedModules, module.code, currentYear, currentSem]);

  return (
    <Dialog size="lg" title={<span className="font-mono">{title ?? module.code}</span>} subtitle={detail?.title ?? module.name} onClose={onClose}
      header={
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Pill>{module.mcs} AU</Pill>
          {category && <Pill style={{ backgroundColor: category.color, color: 'rgb(20,20,19)' }}>{category.label}</Pill>}
          {detail?.acadYear && <Pill>AY{detail.acadYear}</Pill>}
        </div>
      }>
        {status === 'loading' && <p className="text-xs text-muted">Loading module details…</p>}
        {status === 'error' && (
          <div className="flex flex-col gap-4">
            <p className="text-xs text-muted">Couldn&rsquo;t load details from NUSMods for this module.</p>
            <ModuleReviews code={reviewCode ?? module.code} />
          </div>
        )}

        {status === 'ready' && detail && (
          <div className="flex flex-col gap-4">
            {semAvailability && !semAvailability.isAvailable && (
              <div
                className="rounded-2xl px-3 py-2 text-xs leading-relaxed"
                style={{
                  backgroundColor: 'rgb(254,243,199)',
                  color: 'rgb(180,83,9)',
                  border: '1px solid rgba(180,83,9,0.2)',
                }}
              >
                <span className="font-semibold">Out of order: </span>
                {semAvailability.warning}
              </div>
            )}

            {missing && (
              <div
                className="rounded-2xl px-3 py-2 text-xs leading-relaxed"
                style={{ backgroundColor: 'rgb(254,243,199)', color: 'rgb(180,83,9)' }}
              >
                <span className="font-semibold">Prerequisites not met: </span>
                {missing}
              </div>
            )}

            {dependents.length > 0 && (
              <Section label="Unlocked in your plan">
                <div className="flex flex-wrap gap-1.5">
                  {dependents.map((dep) => (
                    <span
                      key={dep.code}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-mono ${
                        dep.isScheduledEarlier
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : 'bg-canvas text-ink border border-ink/10'
                      }`}
                    >
                      <span className="font-bold">{dep.code}</span>
                      <span className="text-[10px] opacity-75 font-sans">(Y{dep.year}S{dep.sem})</span>
                      {dep.isScheduledEarlier && (
                        <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-amber-800"><Icon name="warn" /> Needs this</span>
                      )}
                    </span>
                  ))}
                </div>
                {dependents.some((d) => d.isScheduledEarlier) && (
                  <p className="inline-flex items-center gap-1 text-[10px] text-amber-800 font-medium">
                    <Icon name="warn" /> Needed by an earlier module
                  </p>
                )}
              </Section>
            )}

            {detail.description && (
              <Section label="Description">
                <p className="text-xs leading-relaxed text-ink/80">{detail.description}</p>
              </Section>
            )}

            <ModuleReviews code={reviewCode ?? module.code} />

            <Section label="Prerequisites">
              <p className="text-xs leading-relaxed text-ink/80">{formatPrerequisiteSummary(detail)}</p>
            </Section>

            {detail.preclusion && (
              <Section label="Preclusions">
                <p className="text-xs leading-relaxed text-ink/80">{detail.preclusion}</p>
              </Section>
            )}

            {detail.corequisite && (
              <Section label="Corequisites">
                <p className="text-xs leading-relaxed text-ink/80">{detail.corequisite}</p>
              </Section>
            )}

            <div className="flex flex-wrap gap-6">
              {semesters.length > 0 && (
                <Section label="Offered in">
                  <div className="flex flex-wrap gap-1.5">
                    {semesters.map((s) => (
                      <Pill key={s}>{semesterName(s)}</Pill>
                    ))}
                  </div>
                </Section>
              )}
              {(detail.department || detail.faculty) && (
                <Section label="Offered by">
                  <p className="text-xs leading-relaxed text-ink/80">
                    {[detail.department, detail.faculty].filter(Boolean).join(' · ')}
                  </p>
                </Section>
              )}
            </div>

            <a
              href={`https://nusmods.com/courses/${module.code}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-medium text-ink underline underline-offset-2 hover:opacity-70"
            >
              NUSMods
            </a>
          </div>
        )}
    </Dialog>
  );
};

const Section = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-1.5">
    <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
    {children}
  </div>
);

const Pill = ({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) => (
  <span
    className="rounded-full px-2.5 py-0.5 text-[10px] font-medium"
    style={style ?? { backgroundColor: 'rgb(var(--ink) / 0.08)', color: MUTED }}
  >
    {children}
  </span>
);
