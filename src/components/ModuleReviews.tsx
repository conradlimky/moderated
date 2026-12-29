import type { ReactNode } from 'react';
import { useReview, type Scale } from '../lib/reviews';

const Part = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-1">
    <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
    {children}
  </div>
);

/** Five boxes, filled up to the score, with the score beside them. */
const Meter = ({ label, scale }: { label: string; scale: Scale }) => (
  <Part label={label}>
    <div className="flex items-center gap-2">
      <span className="rv-meter" role="img" aria-label={`${label} ${scale.score} out of 5`}>
        {[0, 1, 2, 3, 4].map((i) => (
          <i key={i} style={{ '--fill': `${Math.max(0, Math.min(1, scale.score - i)) * 100}%` } as React.CSSProperties} />
        ))}
      </span>
      <b className="font-mono text-xs">{scale.score.toFixed(1)}/5</b>
    </div>
    {scale.note && <p className="text-xs leading-relaxed text-ink/80">{scale.note}</p>}
  </Part>
);

/** Students' reviews of a module: about, assessment, teaching (a section's), workload and difficulty out of 5, the usual grade, tips,
 * and links to where they were read. Nothing shows for a module with no reviews. */
export const ModuleReviews = ({ code }: { code: string }) => {
  const r = useReview(code);
  if (!r) return null;
  return (
    <section className="rv flex flex-col gap-3 rounded-2xl border border-ink/10 bg-paper/60 p-3" aria-label="Reviews">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">Reviews</h3>
        {(r.latest || r.reviews) && (
          <span className="text-[11px] text-muted">{[r.latest, r.reviews ? `${r.reviews} ${r.reviews === 1 ? 'review' : 'reviews'}` : ''].filter(Boolean).join(' · ')}</span>
        )}
      </div>
      {r.about && <Part label="About"><p className="text-xs leading-relaxed text-ink/80">{r.about}</p></Part>}
      {r.assessment && <Part label="Assessment"><p className="text-xs leading-relaxed text-ink/80">{r.assessment}</p></Part>}
      {(r.teaching || r.workload || r.difficulty) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {r.teaching && <Meter label="Teaching" scale={r.teaching} />}
          {r.workload && <Meter label="Workload" scale={r.workload} />}
          {r.difficulty && <Meter label="Difficulty" scale={r.difficulty} />}
        </div>
      )}
      {r.grade && <Part label="Expected grade"><p className="font-mono text-sm font-semibold text-ink">{r.grade}</p></Part>}
      {r.tips && <Part label="Tips"><p className="text-xs leading-relaxed text-ink/80">{r.tips}</p></Part>}
      {r.sources.length > 0 && (
        <div className="flex flex-wrap gap-3 border-t border-ink/10 pt-2">
          {r.sources.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer"
              className="text-[11px] font-medium text-ink underline underline-offset-2 hover:opacity-70">{s.label}</a>
          ))}
        </div>
      )}
    </section>
  );
};
