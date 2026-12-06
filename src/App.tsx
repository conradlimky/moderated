import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GENERATE_KEY, hostWindow, readHomeProfile, writeHomeProfile, yearOfStudy } from '@shared/host';
import { collegeIdFromHome } from './lib/compose';
import { migrateMajorId } from './lib/migrate';
import { normalizeDoubleDegreeId } from './hooks/useStudyPlan';

import { isSpecialProgramme } from '@shared/pathways';
import type { SpecialProgramme } from '@shared/types';
import { reconcileModules, hasChanges, LEDGER_KEY, type SyncBook } from '@shared/moduleSync';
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

const clearImportHash = () => {
  try {
    const host = hostWindow();
    host.history.replaceState(null, '', host.location.pathname + host.location.search + (host === window ? '' : '#planner'));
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
  // the site shows this planner again after Home or the Grade Predictor changed something: read
  // both again here (the planner stays loaded, so nothing the student did is reloaded over)
  const [homeTick, setHomeTick] = useState(0);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === LEDGER_KEY || e.key === null) setLedgerTick((t) => t + 1); };
    const onMessage = (e: MessageEvent) => { if (e.data?.moderated === 'refresh') { setLedgerTick((t) => t + 1); setHomeTick((t) => t + 1); } };
    window.addEventListener('storage', onStorage);
    window.addEventListener('message', onMessage);
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('message', onMessage); };
  }, []);
  // layout effect: the shared list is up to date before the student can switch tab
  useLayoutEffect(() => {
    if (plan.isReviewMode) return;
    const book: SyncBook = {};
    // a course in several semesters (NEP2001A) is listed once, in the semester it starts
    for (const s of plan.semesters) for (const m of s.modules) if (!book[m.code]) book[m.code] = { code: m.code, title: m.name, units: m.mcs, year: s.year, sem: s.sem };
    const changes = reconcileModules('planner', book);
    if (hasChanges(changes)) plan.applyExternalModules(changes);
  }, [plan.semesters, ledgerTick, plan.isReviewMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Home tab → planner: apply the degree, double degree, second major and minors the student
  // entered on Home (once per Home save), then mirror later planner changes back to Home.
  useEffect(() => {
    const home = readHomeProfile() ?? {};
    if (plan.isReviewMode) return;
    const version = String(home.v ?? 0);
    if (localStorage.getItem('moderated.appliedV') === version) {
      // the degree itself is owned by Home; only programme choices made here flow back
      writeHomeProfile({ ...home, doubleDegreeId: plan.doubleDegreeId,
        secondMajorId: plan.secondMajorId, minorIds: plan.minorIds,
        admission: plan.polytechnicApcUnits ?? 0, pathways: homePathways(plan.specialProgrammes) });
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
    localStorage.setItem('moderated.appliedV', version);
  }, [homeTick, plan.majorId, plan.collegeId, plan.doubleDegreeId, plan.secondMajorId, plan.minorIds, plan.specialProgrammes, plan.polytechnicApcUnits, plan.isReviewMode]); // eslint-disable-line react-hooks/exhaustive-deps
  // Home's "Generate sample plan" leaves a request; it runs once the planner has applied Home's
  // degree, college and programmes, so the plan is for the combination the student just entered.
  const [generateTick, setGenerateTick] = useState(0);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === GENERATE_KEY && e.newValue) setGenerateTick((t) => t + 1); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  // Home's degree, college and programmes reach the planner over a render or two; a choice the
  // planner can't take as Home has it (it normalises it) would otherwise keep the request waiting
  // and let it fire later over the student's edits, so it waits one render at most and expires.
  const waitedFor = useRef<string | null>(null);
  useEffect(() => {
    const request = localStorage.getItem(GENERATE_KEY);
    if (plan.isReviewMode || !request) return;
    if (!(Date.now() - Number(request) < 120000)) { localStorage.removeItem(GENERATE_KEY); return; }
    const home = readHomeProfile() ?? {};
    if (localStorage.getItem('moderated.appliedV') !== String(home.v ?? 0)) return;
    const homeMajorId = migrateMajorId(home.majorId);
    if (homeMajorId && plan.majors.some((m) => m.id === homeMajorId) && plan.majorId !== homeMajorId) return;
    const wantSecond = plan.secondMajors.some((p) => p.id === home.secondMajorId) ? home.secondMajorId : null;
    const wantMinors = (home.minorIds ?? []).filter((id) => plan.minors.some((p) => p.id === id));
    const settled = plan.collegeId === collegeIdFromHome(home.college)
      && !(typeof home.admission === 'number' && home.admission !== (plan.polytechnicApcUnits ?? 0))
      && (wantSecond ?? null) === (plan.secondMajorId ?? null)
      && wantMinors.length === plan.minorIds.length && wantMinors.every((id) => plan.minorIds.includes(id))
      && ((home.doubleDegreeId ?? null) === plan.doubleDegreeId || normalizeDoubleDegreeId(home.doubleDegreeId) === plan.doubleDegreeId);
    if (!settled && waitedFor.current !== request) { waitedFor.current = request; setGenerateTick((t) => t + 1); return; }
    localStorage.removeItem(GENERATE_KEY);
    plan.generateSamplePlan();
  }, [generateTick, homeTick, plan.majorId, plan.collegeId, plan.doubleDegreeId, plan.secondMajorId, plan.minorIds, plan.specialProgrammes, plan.polytechnicApcUnits, plan.isReviewMode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const hasImport =
      hostWindow().location.hash.includes(`${IMPORT_HASH_KEY}=`) ||
      hostWindow().location.hash.includes(`${SHORT_IMPORT_HASH_KEY}=`);
    if (!hasImport) return;
    const payload = readImportFromHash(hostWindow().location.hash);
    if (payload) setPendingImport(payload);
    else setImportError(true);
    // Clear the hash either way so a refresh doesn't retry the import.
    clearImportHash();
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
          <span>Study plan updated from advisor</span>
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
