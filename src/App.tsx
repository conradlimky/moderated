import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GENERATE_KEY, HOME_KEY, readHomeProfile, writeHomeProfile, yearOfStudy } from '@shared/host';
import * as storage from '@shared/storage';
import { fullUnits } from './lib/studyPlan';
import { collegeIdFromHome } from './lib/compose';
import { migrateMajorId } from './lib/migrate';
import { normalizeDoubleDegreeId } from './hooks/useStudyPlan';

import { isSpecialProgramme } from '@shared/pathways';
import type { SpecialProgramme, StudentSemester } from '@shared/types';
import { reconcileModules, hasChanges, LEDGER_KEY, type SyncBook, type SyncChanges } from '@shared/moduleSync';
import { useStudyPlan } from './hooks/useStudyPlan';
import { useProfile } from './hooks/useProfile';
import { StudyPlan } from './components/StudyPlan';
import { ImportModal } from './components/ImportModal';
import {
  readImportFromHash,
  IMPORT_HASH_KEY,
  SHORT_IMPORT_HASH_KEY,
  type SharePayload,
  type ShareProfile,
} from '@shared/share';

/** How long a sample-plan request waits for Home's choices to reach the plan. */
const SETTLE_MS = 3000;

const clearImportHash = () => {
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.search + '#planner');
  } catch {
    /* sandboxed viewers block history changes */
  }
};

const homePathways = (list: SpecialProgramme[]): string[] =>
  [...new Set(list.map((p) => (p.startsWith('noc-') ? 'noc' : p)))];

const App = () => {
  const plan = useStudyPlan();
  const { profile, setName, setYear, importProfile } = useProfile();
  const [pendingImport, setPendingImport] = useState<SharePayload | null>(null);
  const [reviewProfile, setReviewProfile] = useState<ShareProfile | null>(null);
  const [importError, setImportError] = useState(false);

  // Module Planner ⇄ Grade Predictor: keep both apps' modules in step through the shared ledger.
  const [ledgerTick, setLedgerTick] = useState(0);
  // Home or the Grade Predictor changed something: read it again here as soon as it is saved
  // (the planner stays loaded, so nothing the student did is reloaded over)
  const [homeTick, setHomeTick] = useState(0);
  useEffect(() => storage.subscribe((key) => {
    if (key === LEDGER_KEY || key === null) setLedgerTick((t) => t + 1);
    if (key === HOME_KEY || key === null) setHomeTick((t) => t + 1);
  }), []);
  const taking = useRef<{ base: StudentSemester[]; changes: SyncChanges[] } | null>(null);
  // layout effect: the shared list is up to date before the student can switch tab
  useLayoutEffect(() => {
    if (plan.isReviewMode) return;
    const book: SyncBook = {};
    // a course in several semesters (NEP3002) is listed once, in the semester it starts, with its AU over the whole span
    for (const s of plan.semesters) for (const m of s.modules) if (!book[m.code]) book[m.code] = { code: m.code, title: m.name, units: fullUnits(m.code, m.mcs), year: s.year, sem: s.sem };
    // changes taken in from the shared list reach the plan on the next render; a run before then
    // (a second write, React running effects twice) reads the plan as if they had, or it would
    // take a mod not yet placed for one the student removed here
    const pending = taking.current?.base === plan.semesters ? taking.current.changes : [];
    for (const c of pending) {
      for (const code of c.remove) delete book[code];
      for (const e of [...c.move, ...c.add]) book[e.code] = { ...e };
    }
    if (!pending.length) taking.current = null;
    const changes = reconcileModules('planner', book);
    if (!hasChanges(changes)) return;
    taking.current = { base: plan.semesters, changes: [...pending, changes] };
    plan.applyExternalModules(changes);
  }, [plan.semesters, ledgerTick, plan.isReviewMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const lastSeen = useRef<string | null>(null);
  // Home tab → planner: apply the degree, double degree, second major and minors the student
  // entered on Home (once per Home save), then mirror later planner changes back to Home.
  useEffect(() => {
    const home = readHomeProfile() ?? {};
    if (plan.isReviewMode) return;
    const version = String(home.v ?? 0);
    const choices = { doubleDegreeId: plan.doubleDegreeId, secondMajorId: plan.secondMajorId, minorIds: plan.minorIds,
      admission: plan.polytechnicApcUnits ?? 0, pathways: homePathways(plan.specialProgrammes) };
    const seen = JSON.stringify(choices), changedHere = seen !== lastSeen.current;
    lastSeen.current = seen;
    if (storage.read('moderated.appliedV') === version) {
      // the degree itself is owned by Home; only programme choices the student changed here flow
      // back (a run before Home's choices have reached the plan's state changed nothing here)
      if (changedHere) writeHomeProfile({ ...home, ...choices });
      return;
    }
    const homeMajorId = migrateMajorId(home.majorId);
    if (homeMajorId && homeMajorId !== plan.majorId && plan.majors.some((m) => m.id === homeMajorId)) {
      plan.switchMajor(homeMajorId);
      return; // runs again once the major has switched
    }
    // the college is a modifier on the degree (NUS College replaces part of the common curriculum)
    const homeCollege = collegeIdFromHome(home.college);
    if (homeCollege !== plan.collegeId) plan.setCollegeId(homeCollege);
    plan.setDoubleDegreeId(home.doubleDegreeId ?? null);
    plan.setSecondMajorId(plan.secondMajors.some((p) => p.id === home.secondMajorId) ? home.secondMajorId ?? null : null);
    const want = (home.minorIds ?? []).filter((id) => plan.minors.some((p) => p.id === id));
    plan.minorIds.filter((id) => !want.includes(id)).forEach(plan.toggleMinorId);
    want.filter((id) => !plan.minorIds.includes(id)).forEach(plan.toggleMinorId);
    if (typeof home.admission === 'number') plan.setPolytechnicApcUnits(home.admission);
    if (Array.isArray(home.pathways)) {
      // Home's "NOC" has no duration: keep a duration already chosen here, otherwise the 3-month one (no waivers)
      const noc = plan.specialProgrammes.find((p) => p.startsWith('noc-')) ?? 'noc-3-month';
      const want = home.pathways.map((p) => (p === 'noc' ? noc : p)).filter(isSpecialProgramme);
      plan.specialProgrammes.filter((p) => !want.includes(p)).forEach(plan.togglePathway);
      want.filter((p) => !plan.specialProgrammes.includes(p)).forEach(plan.togglePathway);
    }
    if (home.name) setName(home.name);
    const y = yearOfStudy(home.matric);
    if (y) setYear(`Year ${Math.min(y, 6)}`);
    storage.write('moderated.appliedV', version);
  }, [homeTick, plan.majorId, plan.collegeId, plan.doubleDegreeId, plan.secondMajorId, plan.minorIds, plan.specialProgrammes, plan.polytechnicApcUnits, plan.isReviewMode]); // eslint-disable-line react-hooks/exhaustive-deps
  // Home's "Generate sample plan" leaves a request; it runs once the planner has applied Home's
  // degree, college and programmes, so the plan is for the combination the student just entered.
  const [generateTick, setGenerateTick] = useState(0);
  useEffect(() => storage.subscribe((key) => {
    if (key === GENERATE_KEY && storage.read(GENERATE_KEY)) setGenerateTick((t) => t + 1);
  }), []);
  // Home's degree, college and programmes reach the planner over a few renders (a double degree
  // takes two); the request waits until the plan has them all. A choice the planner can't take as
  // Home has it (it normalises it) would otherwise keep it waiting and let it fire later over the
  // student's edits, so it waits SETTLE_MS at most.
  useEffect(() => {
    const request = storage.read(GENERATE_KEY);
    if (plan.isReviewMode || !request) return;
    if (!(Date.now() - Number(request) < 120000)) { storage.remove(GENERATE_KEY); return; }
    const home = readHomeProfile() ?? {};
    if (storage.read('moderated.appliedV') !== String(home.v ?? 0)) return;
    const homeMajorId = migrateMajorId(home.majorId);
    if (homeMajorId && plan.majors.some((m) => m.id === homeMajorId) && plan.majorId !== homeMajorId) return;
    const wantSecond = plan.secondMajors.some((p) => p.id === home.secondMajorId) ? home.secondMajorId : null;
    const wantMinors = (home.minorIds ?? []).filter((id) => plan.minors.some((p) => p.id === id));
    const settled = plan.collegeId === collegeIdFromHome(home.college)
      && !(typeof home.admission === 'number' && home.admission !== (plan.polytechnicApcUnits ?? 0))
      && (wantSecond ?? null) === (plan.secondMajorId ?? null)
      && wantMinors.length === plan.minorIds.length && wantMinors.every((id) => plan.minorIds.includes(id))
      && ((home.doubleDegreeId ?? null) === plan.doubleDegreeId || normalizeDoubleDegreeId(home.doubleDegreeId) === plan.doubleDegreeId);
    if (!settled && Date.now() - Number(request) < SETTLE_MS) {
      const t = setTimeout(() => setGenerateTick((n) => n + 1), 50);
      return () => clearTimeout(t);
    }
    storage.remove(GENERATE_KEY);
    plan.generateSamplePlan();
  }, [generateTick, homeTick, plan.majorId, plan.collegeId, plan.doubleDegreeId, plan.secondMajorId, plan.minorIds, plan.specialProgrammes, plan.polytechnicApcUnits, plan.isReviewMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // a share link is read when the planner opens and whenever one is pasted into an open tab
  useEffect(() => {
    const read = () => {
      const hasImport =
        window.location.hash.includes(`${IMPORT_HASH_KEY}=`) ||
        window.location.hash.includes(`${SHORT_IMPORT_HASH_KEY}=`);
      if (!hasImport) return;
      const payload = readImportFromHash(window.location.hash);
      if (payload) setPendingImport(payload);
      else setImportError(true);
      // Clear the hash either way so a refresh doesn't retry the import.
      clearImportHash();
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const confirmImport = () => {
    if (!pendingImport) return;
    const ok = plan.loadSharedPlan(pendingImport.plan, 'personal');
    if (ok) {
      importProfile(pendingImport.profile);
      setReviewProfile(null);
    }
    setPendingImport(null);
  };

  const openReviewImport = () => {
    if (!pendingImport) return;
    const ok = plan.loadSharedPlan(pendingImport.plan, 'review');
    if (ok) {
      setReviewProfile(pendingImport.profile);
      setPendingImport(null);
    }
  };

  const exitReviewMode = () => {
    plan.exitReviewMode();
    setReviewProfile(null);
  };

  if (!plan.major) {
    return (
      <div className="flex items-center justify-center h-screen bg-canvas text-ink">
        No majors configured.
      </div>
    );
  }

  const pendingMajorLabel = pendingImport
    ? plan.majors.find((m) => m.id === pendingImport.plan.majorId)?.label ?? null
    : null;
  const isReviewMode = plan.isReviewMode && reviewProfile !== null;
  const displayedProfile = isReviewMode ? reviewProfile : profile;

  return (
    <>
      <StudyPlan
        {...plan}
        studentName={displayedProfile.name}
        matricNumber={displayedProfile.matricNumber}
        studentYear={displayedProfile.year}
        isReviewMode={isReviewMode}
        reviewOwnerName={reviewProfile?.name}
        onExitReviewMode={exitReviewMode}
      />
      {pendingImport && (
        <ImportModal
          payload={pendingImport}
          majorLabel={pendingMajorLabel}
          onConfirm={confirmImport}
          onReview={openReviewImport}
          onCancel={() => setPendingImport(null)}
        />
      )}
      {importError && (
        <div className="app-toast fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-ink px-4 py-3 text-sm text-canvas shadow-lg">
          <span>Couldn&apos;t read this share link.</span>
          <button
            type="button"
            onClick={() => setImportError(false)}
            className="ml-3 font-medium underline underline-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}
      {plan.lastRemovedModule && (
        <div className="app-toast fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-ink px-4 py-3 text-sm text-canvas shadow-lg">
          <span>{plan.lastRemovedModule.module.code} removed</span>
          <button
            type="button"
            onClick={plan.undoDelete}
            className="ml-3 font-medium underline underline-offset-2"
          >
            Undo
          </button>
        </div>
      )}
      {plan.hasAiUndo && (
        <div className="app-toast fixed bottom-6 left-1/2 z-50 -translate-x-1/2 flex items-center gap-2 rounded-2xl bg-ink px-4 py-3 text-sm text-canvas shadow-lg">
          <span>Plan updated</span>
          <button
            type="button"
            onClick={plan.undoAiPlan}
            className="ml-2 font-medium underline underline-offset-2 hover:opacity-80"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={plan.dismissAiUndo}
            className="ml-2 text-xs opacity-60 hover:opacity-100"
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}
    </>
  );
};

export default App;
