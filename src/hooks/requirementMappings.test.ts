import { describe, expect, it } from 'vitest';
import { normalizeRequirementMappings } from './useStudyPlan';

describe('saved requirement mappings', () => {
  it('reads a mapping saved under a row name from before the glossary rewording', () => {
    expect(normalizeRequirementMappings({ 'Level-3000 business courses': ['MKT3402'], 'Level-3000 business mods': ['FIN3101', 'MKT3402'], Bad: 'x' }))
      .toEqual({ 'Level-3000 business mods': ['MKT3402', 'FIN3101'] });
  });
});
