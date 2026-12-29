import { useEffect, useState } from 'react';
import { loadSections } from '../lib/moduleList';
import { loadProfessors, professorsOf } from '../lib/professors';

/** Who teaches a module, by semester; a module taught in sections lists each section's. Nothing shows
 * for a module with no professors listed. */
export const ModuleProfessors = ({ code }: { code: string }) => {
  const [rows, setRows] = useState<ReturnType<typeof professorsOf>>([]);
  useEffect(() => {
    let live = true;
    setRows([]);
    Promise.all([loadProfessors(), loadSections()]).then(([all, sections]) => { if (live) setRows(professorsOf(all, code, sections)); }, () => {});
    return () => { live = false; };
  }, [code]);
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-1.5" aria-label="Professors">
      <p className="text-[10px] uppercase tracking-wide text-muted">Professors</p>
      <ul className="flex flex-col gap-1 text-xs leading-relaxed text-ink/80">
        {rows.flatMap((r) => Object.entries(r.terms).map(([sem, names]) => (
          <li key={r.code + sem}>
            <b className="font-mono font-semibold text-ink">{r.code === code ? '' : `${r.code} `}Sem {sem}</b> {names.join(', ')}
          </li>
        )))}
      </ul>
    </section>
  );
};
