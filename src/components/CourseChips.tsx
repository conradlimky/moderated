import { useIsDbl } from '../lib/dblContext';
import { useCourseInfo } from '../lib/courseInfo';

/** A labelled run of courses, each a code over its name (like the suggestions under a row):
 * planned ones filled in, double-countable ones tagged DBL. */
export const CourseChips = ({ label, codes, has, alt, names }: {
  label: string;
  codes: string[];
  has: (code: string) => boolean;
  /** kept for callers; every chip has the same outline style */
  muted?: boolean;
  /** Other codes that stand in for one (TR3002N for BSN3702). */
  alt?: Record<string, string[]>;
  names?: (code: string) => string | undefined;
}) => {
  const isDbl = useIsDbl();
  const info = useCourseInfo();
  return (
    <div className="mb-2 last:mb-0">
      <p className="mb-1.5 text-[10px] uppercase tracking-wide text-muted">{label}</p>
      <div className="req-suggest mt-0">
        {codes.map((code) => {
          const name = names?.(code) ?? info.nameOf(code);
          const or = alt?.[code] ? `or ${alt[code].join(' / ')}` : '';
          return (
            <span key={code} className={`req-chip${has(code) ? ' req-chip--on' : ''}`} title={[name, or].filter(Boolean).join(' · ') || undefined}>
              <span className="inline-flex items-center gap-1">{code}{or ? '*' : ''}{isDbl(code) && <span className="dbl-tag">DBL</span>}</span>
              {name ? <i>{name}</i> : null}
            </span>
          );
        })}
      </div>
    </div>
  );
};
