import type { SkillClassId, SkillDef, SkillEffectDef, SkillTarget } from '../../types';

export interface ActiveSkillInput {
  id: string;
  classId: SkillClassId;
  name: string;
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
