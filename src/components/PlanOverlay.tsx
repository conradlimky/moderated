/** The Planner's overlays: under each term, the modules of every overlay that is on (other people's
 * plans from their save links), drawn faintly, with the ones you share marked. Only drawn: they
 * never count toward your AU, requirements or prerequisites. */
import { useEffect, useState } from 'react';
import { academicTerm, HOME_KEY, readHomeProfile } from '@shared/host';
import * as storage from '@shared/storage';
import { overlayTerm, OVERLAYS_KEY, readOverlays } from '../lib/overlays';
import { acadYearOf } from '../lib/timetable';

/** The overlays that are on, and this student's matriculation term, kept current. */
export const useOverlays = () => {
  const [state, setState] = useState(() => ({ list: readOverlays().filter((o) => o.on), home: readHomeProfile() }));
  useEffect(() => storage.subscribe((k) => {
    if (k === null || k === OVERLAYS_KEY || k === HOME_KEY) setState({ list: readOverlays().filter((o) => o.on), home: readHomeProfile() });
  }), []);
  const now = academicTerm();
  return { list: state.list, matric: state.home?.matric ?? `${now.year}-${now.year + 1}` };
};

export const PlanOverlay = ({ year, sem, mine, overlays }: { year: number; sem: number; mine: string[]; overlays: ReturnType<typeof useOverlays> }) => {
  const ay = acadYearOf(year, overlays.matric);
  const rows = overlays.list.map((o) => ({ o, modules: overlayTerm(o.data, ay, sem).modules })).filter((r) => r.modules.length);
  if (!rows.length) return null;
  return (
    <div className="plan-ov" aria-label="Overlays this term">
      {rows.map(({ o, modules }) => (
        <div key={o.id}>
          <b>{o.name}</b>
          <ul>{modules.map((m) => {
            const shared = mine.includes(m.code);
            return <li key={m.code} className={shared ? 'shared' : undefined} title={`${m.code} ${m.title}${shared ? ' · you both take it' : ''}`}>{m.code}{shared && <span> · shared</span>}</li>;
          })}</ul>
        </div>
      ))}
    </div>
  );
};
