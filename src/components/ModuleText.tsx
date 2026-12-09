import { Fragment, useState } from 'react';
import { COURSES, listedUnits } from '../lib/courses';
import { CourseDetailModal } from './CourseDetailModal';

const CODE = /\b([A-Z]{2,4}\d{4}[A-Z]{0,2})\b/g;

/** Text in which every listed module code opens that module's details (description, reviews, prerequisites). */
export const ModuleText = ({ text }: { text: string }) => {
  const [open, setOpen] = useState<string | null>(null);
  const parts = text.split(CODE);
  return (
    <>
      {parts.map((part, i) => (i % 2 === 1 && COURSES[part]
        ? <button key={i} type="button" className="code-link" aria-label={`${part} details`}
          onClick={(e) => { e.stopPropagation(); setOpen(part); }}>{part}</button>
        : <Fragment key={i}>{part}</Fragment>))}
      {open && (
        <CourseDetailModal module={{ code: open, name: COURSES[open].name, mcs: listedUnits(open) ?? 4 }} onClose={() => setOpen(null)} />
      )}
    </>
  );
};
