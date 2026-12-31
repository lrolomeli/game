import { getSkill, skillsForRole } from '../content/skills';
import type { PlayerProfile, RoleId, SkillDef, SpecialAttackPattern, WeaponId } from '../types';
import { playerMaxHp } from './progression';

/** Habilidades activas por defecto: 1 universal + 4 activas del rol. */
export const HOTBAR_SIZE = 5;

export interface PassiveTotals {
  maxHp: number;
  weaponDamage: number;
  cooldownReduction: number;
  captureBonus: number;
  healingReceived: number;
}

export interface SkillProfileSlice {
  role: RoleId;
  level: number;
  skillPoints: number;
  skills: Record<string, number>;
}

/** Rango aprendido de una habilidad (0 = no aprendida). */
export function skillRank(profile: { skills: Record<string, number> }, skillId: string): number {
  return Math.max(0, Math.floor(profile.skills[skillId] ?? 0));
}

/** Enfriamiento de una habilidad según su rango (antes de reducciones pasivas). */
/** Habilidades que conservan enfriamiento; el resto puede usarse continuamente. */
const COOLDOWN_SKILL_IDS = new Set([
  'resurreccion',
  'llamado-de-la-manada',
  'lanza-solar',
  'onda-sismica',
  'vortice-abisal',
  'devastacion-total',
]);

export function skillCooldownMs(def: SkillDef, rank: number): number {
  if (def.kind === 'active' && !COOLDOWN_SKILL_IDS.has(def.id)) return 0;
  const idx = Math.max(0, Math.min(def.maxRank, Math.floor(rank)) - 1);
  if (def.cooldownByRank && def.cooldownByRank.length > 0) {
    return def.cooldownByRank[Math.min(idx, def.cooldownByRank.length - 1)];
  }
  return def.cooldownMs;
}

/** Valor de un efecto de la habilidad para un rango (1..maxRank). */
export function skillEffectValue(def: SkillDef, kind: string, rank: number): number | undefined {
  const effect = def.effects.find((e) => e.kind === kind);
  if (!effect) return undefined;
  const idx = Math.max(0, Math.min(def.maxRank, Math.floor(rank)) - 1);
  return effect.values[Math.min(idx, effect.values.length - 1)];
}

/** Multiplicador de daño de un ataque especial (1 si la habilidad no lo es). */
export function skillDamageMultiplier(def: SkillDef, rank: number): number {
  return skillEffectValue(def, 'special_attack', rank) ?? 1;
}

/** Suma de todos los bonus pasivos aprendidos por el personaje. */
export function passiveTotals(profile: { role: RoleId; skills: Record<string, number> }): PassiveTotals {
  const totals: PassiveTotals = {
    maxHp: 0,
    weaponDamage: 0,
    cooldownReduction: 0,
    captureBonus: 0,
    healingReceived: 0,
  };
  for (const def of skillsForRole(profile.role)) {
    const rank = skillRank(profile, def.id);
    if (rank <= 0) continue;
    for (const effect of def.effects) {
      const value = effect.values[Math.min(rank - 1, effect.values.length - 1)] ?? 0;
      switch (effect.kind) {
        case 'max_hp':
          totals.maxHp += value;
          break;
        case 'weapon_damage':
          totals.weaponDamage += value;
          break;
        case 'cooldown_reduction':
          totals.cooldownReduction += value;
          break;
        case 'capture_bonus':
          totals.captureBonus += value;
          break;
        case 'healing_received':
          totals.healingReceived += value;
          break;
        default:
          break;
      }
    }
  }
  totals.cooldownReduction = Math.min(0.6, totals.cooldownReduction);
  return totals;
}

/** Vida máxima efectiva: base por nivel + bono pasivo de habilidades. */
export function maxHpWithSkills(profile: { level: number; role: RoleId; skills: Record<string, number> }): number {
  return playerMaxHp(profile.level, passiveTotals(profile).maxHp);
}

/** Enfriamiento real de una habilidad activa tras aplicar la reducción pasiva. */
export function skillCooldownWithPassives(profile: SkillProfileSlice, def: SkillDef, rank: number): number {
  const cd = skillCooldownMs(def, rank) * (1 - passiveTotals(profile).cooldownReduction);
  if (cd <= 0) return 0;
  return Math.max(500, Math.round(cd));
}

/** Coste de maná de una habilidad para un rango concreto. */
export function skillManaCost(def: SkillDef, rank: number): number {
  const idx = Math.max(0, Math.min(def.maxRank, Math.floor(rank)) - 1);
  if (def.manaCostByRank && def.manaCostByRank.length > 0) {
    return def.manaCostByRank[Math.min(idx, def.manaCostByRank.length - 1)];
  }
  return def.manaCost ?? 0;
}

/** Multiplicador de daño del Ataque Principal según su rango (rango 0 = ataque básico ×1). */
export function attackSkillDamageMultiplier(
  profile: { skills: Record<string, number> },
  skillId = 'ataque-primario',
): number {
  const def = getSkill(skillId);
  if (!def) return 1;
  const rank = skillRank(profile, skillId);
  if (rank <= 0) return skillId === 'ataque-primario' ? 1 : 0;
  return skillEffectValue(def, 'special_attack', rank) ?? 1;
}

/** Puntos de habilidad gastados (suma de rangos). */
export function spentSkillPoints(skills: Record<string, number>): number {
  return Object.values(skills).reduce((sum, rank) => sum + Math.max(0, Math.floor(rank || 0)), 0);
}

/** Habilidades activas de la barra (índice 0..4 = teclas 1..5). */
export function activeHotbarSkills(role: RoleId): Array<SkillDef | undefined> {
  const slots: Array<SkillDef | undefined> = new Array(HOTBAR_SIZE).fill(undefined);
  for (const def of skillsForRole(role)) {
    if (def.kind !== 'active' || def.hotbarSlot === null) continue;
    if (def.hotbarSlot >= 0 && def.hotbarSlot < HOTBAR_SIZE) slots[def.hotbarSlot] = def;
  }
  return slots;
}

/* --------------------------------- Aprender --------------------------------- */

export type LearnSkillResult =
  | { ok: true; skill: SkillDef; rank: number; previousRank: number; maxHpGain: number }
  | { ok: false; code: string; message: string };

export function canLearnSkill(
  profile: SkillProfileSlice,
  skillId: string,
): { ok: true; skill: SkillDef; nextRank: number } | { ok: false; code: string; message: string } {
  const anySkill = getSkill(skillId);
  if (!anySkill) return { ok: false, code: 'UNKNOWN_SKILL', message: 'Esa habilidad no existe.' };
  const skill = skillsForRole(profile.role).find((s) => s.id === skillId);
  if (!skill) {
    return { ok: false, code: 'WRONG_CLASS', message: 'Esa habilidad pertenece a otro rol y tu rol es permanente.' };
  }
  const current = skillRank(profile, skillId);
  if (profile.level < skill.unlockLevel) {
    return {
      ok: false,
      code: 'LEVEL_TOO_LOW',
      message: `Alcanza el nivel ${skill.unlockLevel} para aprender «${skill.name}».`,
    };
  }
  if (current >= skill.maxRank) {
    return {
      ok: false,
      code: 'MAX_RANK',
      message: `«${skill.name}» ya está en su rango máximo (${skill.maxRank}).`,
    };
  }
  if (profile.skillPoints < 1) {
    return { ok: false, code: 'NO_SKILL_POINTS', message: 'No te quedan puntos de habilidad. Sube de nivel para conseguir más.' };
  }
  return { ok: true, skill, nextRank: current + 1 };
}

/**
 * Aprende (rango 0→1) o mejora (rango N→N+1) una habilidad gastando 1 punto.
 * Muta el perfil: puntos, rangos y, si la pasiva sube la vida máxima, cura la diferencia.
 */
export function learnSkill(
  profile: SkillProfileSlice & { hp: number; maxHp: number },
  skillId: string,
): LearnSkillResult {
  const check = canLearnSkill(profile, skillId);
  if (!check.ok) return check;
  const { skill, nextRank } = check;
  const previousRank = nextRank - 1;
  const oldMax = profile.maxHp;
  profile.skills = { ...profile.skills, [skillId]: nextRank };
  profile.skillPoints -= 1;
  profile.maxHp = maxHpWithSkills(profile);
  const maxHpGain = Math.max(0, profile.maxHp - oldMax);
  if (maxHpGain > 0) profile.hp = Math.min(profile.maxHp, profile.hp + maxHpGain);
  return { ok: true, skill, rank: nextRank, previousRank, maxHpGain };
}

/* --------------------------------- Textos --------------------------------- */

const PATTERN_LABEL: Record<SpecialAttackPattern, string> = {
  around1: 'Golpea a todos los enemigos adyacentes',
  around2: 'Daña en radio de 2 casillas',
  around3: 'Daña en radio de 3 casillas',
  vision: 'Golpea a todos los enemigos visibles en tu rango de visión',
  front1: 'Golpe instantáneo al objetivo de delante',
  line1: 'Disparo instantáneo en línea',
  line_pierce4: 'Atraviesa hasta 4 enemigos en línea',
  splash_line: 'Impacto explosivo + enemigos adyacentes',
  cone4: 'Abanico de hasta 4 objetivos',
};

function mult(value: number): string {
  return `×${value.toFixed(2).replace('.', ',')}`;
}

function pct(value: number): string {
  return `${Math.round(value * 100)} %`;
}

function secs(ms: number | undefined): string {
  return `${Math.round((ms ?? 0) / 100) / 10} s`;
}

/** Resumen legible de los efectos de una habilidad en un rango concreto. */
export function skillEffectsText(def: SkillDef, rank: number): string {
  const idx = Math.max(0, Math.min(def.maxRank, Math.floor(rank)) - 1);
  const parts: string[] = [];
  for (const effect of def.effects) {
    const value = effect.values[Math.min(idx, effect.values.length - 1)] ?? 0;
    switch (effect.kind) {
      case 'haste':
        parts.push(`Velocidad ${mult(value)} durante ${secs(effect.durationMs)}`);
        break;
      case 'heal_over_time':
        parts.push(`+${value} HP/s durante ${secs(effect.durationMs)}`);
        break;
      case 'mana_regen':
        parts.push(`+${value} maná/s durante ${secs(effect.durationMs)}`);
        break;
      case 'xp_bonus':
        parts.push(`+${pct(value)} XP durante ${secs(effect.durationMs)}`);
        break;
      case 'damage_buff':
        parts.push(`Daño ${mult(value)} durante ${secs(effect.durationMs)}`);
        break;
      case 'shield':
        parts.push(`Escudo de ${value} de absorción durante ${secs(effect.durationMs)}`);
        break;
      case 'damage_reduction':
        parts.push(`−${pct(value)} daño recibido durante ${secs(effect.durationMs)}`);
        break;
      case 'special_attack':
        parts.push(`${PATTERN_LABEL[effect.pattern ?? 'front1']} (${mult(value)})`);
        break;
      case 'taunt':
        parts.push(`Provoca en radio ${value} casillas durante ${secs(effect.durationMs)}`);
        break;
      case 'summon':
        parts.push(`Invoca un espíritu animal (poder ${mult(value)}) durante ${secs(effect.durationMs)}`);
        break;
      case 'revive':
        parts.push(`Revive a un aliado caído con ${pct(value)} de su vida máxima`);
        break;
      case 'max_hp':
        parts.push(`+${value} HP máximo`);
        break;
      case 'weapon_damage':
        parts.push(`+${pct(value)} daño de arma`);
        break;
      case 'cooldown_reduction':
        parts.push(`−${pct(value)} enfriamiento de habilidades`);
        break;
      case 'capture_bonus':
        parts.push(`+${pct(value)} probabilidad de captura`);
        break;
      case 'healing_received':
        parts.push(`+${pct(value)} curación recibida`);
        break;
      default:
        break;
    }
  }
  return parts.join(' · ');
}

/** ¿Puede el personaje lanzar esta habilidad activa ahora mismo (sin mirar enfriamiento)? */
export function canCastSkill(
  profile: Pick<PlayerProfile, 'role' | 'skills'>,
  skillId: string,
): { ok: true; skill: SkillDef; rank: number } | { ok: false; code: string; message: string } {
  const anySkill = getSkill(skillId);
  if (!anySkill) return { ok: false, code: 'UNKNOWN_SKILL', message: 'Esa habilidad no existe.' };
  const skill = skillsForRole(profile.role).find((s) => s.id === skillId);
  if (!skill) return { ok: false, code: 'WRONG_CLASS', message: 'Esa habilidad no pertenece a tu rol.' };
  const rank = skillRank(profile, skillId);
  if (rank < 1) return { ok: false, code: 'NOT_LEARNED', message: `Primero aprende «${skill.name}» en Habilidades (K).` };
  if (skill.kind !== 'active') {
    return { ok: false, code: 'PASSIVE_SKILL', message: `«${skill.name}» es pasiva y actúa siempre que esté aprendida.` };
  }
  return { ok: true, skill, rank };
}

/** Tipo de daño/amenaza base por rol (el tanque genera más amenaza). */
export function roleThreatMultiplier(role: RoleId): number {
  if (role === 'warrior') return 1.6;
  if (role === 'cleric') return 0.7;
  return 1;
}

export type { WeaponId };
