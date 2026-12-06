import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadMajors, loadSecondMajors, loadMinors } from '../hooks/useStudyPlan';
import { computeRequirements, computeStats, defaultPlanToSemesters } from './studyPlan';
import { StudyPlan } from '../components/StudyPlan';

describe('app shell smoke', () => {
  it('renders the planner with a card per bucket', () => {
    const majors = loadMajors();
    const major = majors.find((candidate) => candidate.id === 'computer-science')!;
    const semesters = defaultPlanToSemesters(major);
    const waivedModules = major.defaultWaivedModules ?? [];
    const markup = renderToStaticMarkup(createElement(StudyPlan, {
      majors, major, majorId: major.id, secondMajors: loadSecondMajors(), minors: loadMinors(),
      doubleDegreeId: null, secondMajorId: null, minorIds: [], setSecondMajorId: () => {}, toggleMinorId: () => {},
      nocDuration: null, specialProgrammes: [], togglePathway: () => {},
      requirementMappings: {}, addRequirementMapping: () => {}, removeRequirementMapping: () => {},
      semesters, waivedModules,
      stats: computeStats(major, semesters, waivedModules),
      requirements: computeRequirements(major, semesters, waivedModules),
      switchMajor: () => {},
      addOrMoveModule: () => {}, deleteModule: () => {},
      updateModule: () => ({ ok: true } as const), addWaivedModule: () => {}, deleteWaivedModule: () => {},
      getCompletedCodes: () => [], addSpecialTerm: () => {}, deleteSpecialTerm: () => {},
      studentName: 'Test Student', matricNumber: '', studentYear: 'Year 2',
    }));
    for (const cat of major.categories) expect(markup).toContain(cat.label.replace(/&/g, '&amp;'));
  });
});
