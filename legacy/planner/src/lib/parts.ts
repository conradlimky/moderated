/**
 * Every programme a student adds to their degree (a second degree, a second major, a minor) is a
 * set of parts, one card each, and each part has its rows. These helpers name the cards.
 */
import type { RequirementRule, SecondaryProgramme } from '@shared/types';

const PART_COLORS: Record<SecondaryProgramme['kind'], string> = { 'double-degree': '#ffd9a8', 'second-major': '#ffbfa3', minor: '#a9bbf3' };

/** The card id of one part of an add-on programme. */
export const partId = (p: Pick<SecondaryProgramme, 'id' | 'kind' | 'groups'>, group?: string) =>
  p.kind === 'double-degree' || (p.groups?.length ?? 0) > 1 ? `${p.kind}-${p.id}--${group}` : `${p.kind}-${p.id}`;
export const isPartId = (categoryId: string) => /^(double-degree|second-major|minor)-/.test(categoryId);
/** Every part of the programmes the student adds, as the cards the planner shows. */
export const partsOf = (p: SecondaryProgramme) => (p.groups ?? []).map((g) => ({
  id: partId(p, g.id), group: g.id, label: g.label, units: g.units, color: g.color ?? PART_COLORS[p.kind], programme: p,
}));
/** The part a row of a programme belongs to. */
export const partOfRule = (p: SecondaryProgramme, rule: RequirementRule) => partId(p, rule.group ?? p.groups?.[0]?.id);
export const programmeOfPart = (programmes: SecondaryProgramme[], categoryId: string) =>
  programmes.find((p) => partsOf(p).some((part) => part.id === categoryId)) ?? null;

