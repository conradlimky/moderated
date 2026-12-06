import { useEffect, useState, type ReactNode } from 'react';
import PlannerApp from '../App';
import { GradesApp } from '../grades/GradesApp';
import { Home } from '../home/Home';
import { TimetableApp } from '../timetable/TimetableApp';
import { navigate, useRoute, type Tab } from './route';
import { useGeneration } from './session';
import './shell.css';

/** Each tab has its own pane. Progress and Explore are drawn by the Planner (they read and change its
 * plan), into their own panes, so the Planner is built whenever either is opened. */
type Pane = Tab;
const DRAWN_BY_PLANNER: Pane[] = ['progress', 'explore'];
const needs = (pane: Pane): Pane[] => (DRAWN_BY_PLANNER.includes(pane) ? [pane, 'planner'] : [pane]);

/** Tab bar buttons after the wordmark (which is Home): the long label, and the short one for phones. */
const BUTTONS: { tab: Tab; label: string; short?: string }[] = [
  { tab: 'calculator', label: 'Calculator', short: 'Calc' },
  { tab: 'planner', label: 'Planner' },
  { tab: 'timetable', label: 'Timetable', short: 'Time' },
  { tab: 'resume', label: 'Resume' },
  { tab: 'progress', label: 'Progress', short: 'Prog' },
  { tab: 'explore', label: 'Explore' },
];

const Placeholder = ({ children }: { children: ReactNode }) => (
  <div style={{ padding: '48px 20px', color: '#dfe6ff', fontFamily: 'var(--mono)', textAlign: 'center' }}>{children}</div>
);

export const Shell = () => {
  const tab = useRoute();
  const generation = useGeneration();
  const pane: Pane = tab;
  // a pane is built the first time it is opened and then stays, so nothing the student did in it
  // is lost by switching tabs; the planner is also built in the background while Home is open
  const [opened, setOpened] = useState<Set<Pane>>(() => new Set(needs(pane)));
  useEffect(() => { setOpened((s) => (needs(pane).every((p) => s.has(p)) ? s : new Set([...s, ...needs(pane)]))); }, [pane]);
  useEffect(() => {
    const idle = (window as Window & { requestIdleCallback?: (f: () => void) => number }).requestIdleCallback ?? ((f: () => void) => f());
    const t = setTimeout(() => idle(() => setOpened((s) => (s.has('planner') ? s : new Set(s).add('planner')))), 1200);
    return () => clearTimeout(t);
  }, []);

  const panes: Record<Pane, () => ReactNode> = {
    home: () => <Home />,
    calculator: () => <GradesApp />,
    planner: () => <PlannerApp />,
    timetable: () => <TimetableApp />,
    resume: () => <Placeholder>The Resume tab is coming.</Placeholder>,
    progress: () => null,
    explore: () => null,
  };

  return (
    <>
      <header className="bar">
        <button type="button" className={`dymo wordmark${tab === 'home' ? ' on' : ''}`} aria-label="Home" title="Home"
          aria-selected={tab === 'home'} onClick={() => navigate('home')}>
          Moderated <small>· nus</small>
        </button>
        <nav className="tabs" role="tablist">
          {BUTTONS.map((b) => (
            <button key={b.tab} type="button" role="tab" className={tab === b.tab ? 'on' : ''} aria-selected={tab === b.tab}
              onClick={() => navigate(b.tab)}>
              {b.short ? <><span className="lg">{b.label}</span><span className="sm">{b.short}</span></> : b.label}
            </button>
          ))}
        </nav>
      </header>
      {(Object.keys(panes) as Pane[]).map((p) => (opened.has(p) || DRAWN_BY_PLANNER.includes(p)) && (
        <section key={`${p}:${generation}`} className="pane" id={`p-${p}`} hidden={p !== pane}>{opened.has(p) && panes[p]()}</section>
      ))}
    </>
  );
};
