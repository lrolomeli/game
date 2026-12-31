import type { SkillClassId, SkillDef, SkillEffectDef, SkillTarget } from '../../types';

export interface ActiveSkillInput {
  id: string;
  classId: SkillClassId;
  name: string;
  roleNames?: SkillDef['roleNames'];
  roleDescriptions?: SkillDef['roleDescriptions'];
  short: string;
  unlockLevel: number;
  hotbarSlot: number | null;
  target: SkillTarget;
  cooldownByRank?: number[];
  cooldownMs?: number;
  hotkey?: string;
  manaCost?: number;
  manaCostByRank?: number[];
  description: string;
  color: string;
  effects: SkillEffectDef[];
  maxRank?: number;
  utility?: boolean;
}

export interface PassiveSkillInput {
  id: string;
  classId: SkillClassId;
  name: string;
  short: string;
  unlockLevel: number;
  description: string;
  color: string;
  effects: SkillEffectDef[];
  maxRank?: number;
}

/** Declara una habilidad activa con los valores por defecto del sistema. */
export function activeSkill(def: ActiveSkillInput): SkillDef {
  return {
    id: def.id,
    classId: def.classId,
    name: def.name,
    ...(def.roleNames ? { roleNames: def.roleNames } : {}),
    ...(def.roleDescriptions ? { roleDescriptions: def.roleDescriptions } : {}),
    short: def.short,
    kind: 'active',
    unlockLevel: def.unlockLevel,
    maxRank: def.maxRank ?? 3,
    cooldownMs: def.cooldownByRank?.[0] ?? def.cooldownMs ?? 0,
    ...(def.cooldownByRank ? { cooldownByRank: def.cooldownByRank } : {}),
    hotbarSlot: def.hotbarSlot,
    ...(def.hotkey ? { hotkey: def.hotkey } : {}),
    ...(def.manaCost !== undefined ? { manaCost: def.manaCost } : {}),
    ...(def.manaCostByRank ? { manaCostByRank: def.manaCostByRank } : {}),
    target: def.target,
    description: def.description,
    color: def.color,
    effects: def.effects,
    ...(def.utility ? { utility: true } : {}),
  };
}

/** Declara una habilidad pasiva (actúa siempre que esté aprendida). */
export function passiveSkill(def: PassiveSkillInput): SkillDef {
  return {
    id: def.id,
    classId: def.classId,
    name: def.name,
    short: def.short,
    kind: 'passive',
    unlockLevel: def.unlockLevel,
    maxRank: def.maxRank ?? 3,
    cooldownMs: 0,
    hotbarSlot: null,
    target: 'self',
    description: def.description,
    color: def.color,
    effects: def.effects,
  };
}

/** Rango máximo de las habilidades insignia de nivel 60+. */
export const SIGNATURE_MAX_RANK = 10;

/** Valores de daño crecientes por rango para una habilidad insignia. */
export function attackValues(base: number, step: number): number[] {
  return Array.from({ length: SIGNATURE_MAX_RANK }, (_, index) => Number((base + index * step).toFixed(2)));
}

/** Enfriamientos decrecientes por rango para una habilidad insignia. */
export function attackCooldowns(base: number, step: number): number[] {
  return Array.from({ length: SIGNATURE_MAX_RANK }, (_, index) => Math.max(1500, Math.round(base - index * step)));
}
