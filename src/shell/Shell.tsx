import { useEffect, useState, type ReactNode } from 'react';
import PlannerApp from '../App';
import { Home } from '../home/Home';
import { navigate, useRoute, type Tab } from './route';
import { useGeneration } from './session';
import './shell.css';

/** Each pane of the site. Progress and Explore are pages of the Module Planner. */
type Pane = 'home' | 'grades' | 'planner' | 'timetable';
const paneOf = (tab: Tab): Pane => (tab === 'progress' || tab === 'explore' ? 'planner' : tab);

/** Tab bar buttons after the wordmark (which is Home): the long label, and the short one for phones. */
const BUTTONS: { tab: Tab; label: string; short?: string }[] = [
  { tab: 'grades', label: 'Grade Predictor', short: 'Grades' },
  { tab: 'planner', label: 'Module Planner', short: 'Planner' },
  { tab: 'timetable', label: 'Timetable' },
  { tab: 'progress', label: 'Progress' },
  { tab: 'explore', label: 'Explore' },
];

const Placeholder = ({ children }: { children: ReactNode }) => (
  <div style={{ padding: '48px 20px', color: '#dfe6ff', fontFamily: 'var(--mono)', textAlign: 'center' }}>{children}</div>
);

export const Shell = () => {
  const tab = useRoute();
  const generation = useGeneration();
  const pane = paneOf(tab);
  // a pane is built the first time it is opened and then stays, so nothing the student did in it
  // is lost by switching tabs; the planner is also built in the background while Home is open
  const [opened, setOpened] = useState<Set<Pane>>(() => new Set([pane]));
  useEffect(() => { setOpened((s) => (s.has(pane) ? s : new Set(s).add(pane))); }, [pane]);
  useEffect(() => {
    const idle = (window as Window & { requestIdleCallback?: (f: () => void) => number }).requestIdleCallback ?? ((f: () => void) => f());
    const t = setTimeout(() => idle(() => setOpened((s) => (s.has('planner') ? s : new Set(s).add('planner')))), 1200);
    return () => clearTimeout(t);
  }, []);

  const panes: Record<Pane, () => ReactNode> = {
    home: () => <Home />,
    grades: () => <Placeholder>The Grade Predictor is being ported (Phase 0, step 5).</Placeholder>,
    planner: () => <PlannerApp />,
    timetable: () => <Placeholder>Timetable arrives in Phase 2.</Placeholder>,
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
      {(Object.keys(panes) as Pane[]).map((p) => opened.has(p) && (
        <section key={`${p}:${generation}`} className="pane" id={`p-${p}`} hidden={p !== pane}>{panes[p]()}</section>
      ))}
    </>
  );
};
