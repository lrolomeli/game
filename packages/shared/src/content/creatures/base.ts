import type { CreatureSkillDef } from '../../types';

/** Valores neutros de habilidad; cada criatura sobrescribe sólo lo que usa. */
export const BASE_SKILL: Omit<CreatureSkillDef, 'kind' | 'name' | 'description'> = {
  range: 0,
  cooldownMs: 0,
  power: 0,
  scaling: 0,
  hits: 1,
  healThreshold: 0,
  shieldDurationMs: 0,
};
