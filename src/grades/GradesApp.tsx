import { useState } from 'react';
import { ADD_CLOSED, type AddUI } from './AddPanel';
import { ModulePage } from './ModulePage';
import { PointsPanel } from './PointsPanel';
import { gpaOf } from '../lib/grades/gpa';
import { TermBoard } from './TermBoard';
import { useGrades } from './useGrades';
import './grades.css';

/** The Grade Predictor: the term board, or one mod's page. */
export const GradesApp = () => {
  const g = useGrades();
  const [ui, setUi] = useState<AddUI & { edit: string | null }>({ ...ADD_CLOSED, edit: null });
  const go = (v: string) => {
    g.update((S) => { S.view = v; });
    setUi({ ...ADD_CLOSED, edit: null });
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const m = g.S.view === 'home' ? null : g.S.mods.find((x) => x.id === g.S.view) || null;
  return (
    <div className="grades"><div className="wrap"><div id="view">
      {m ? <ModulePage key={m.id} m={m} g={g} go={go} /> : <><TermBoard g={g} go={go} ui={ui} setUi={setUi} /><PointsPanel gpa={{ gpa: gpaOf(g.S.mods, g.S.preSU, g.ctx).v, preSu: gpaOf(g.S.mods, true, g.ctx).v }} /></>}
    </div></div></div>
  );
};
