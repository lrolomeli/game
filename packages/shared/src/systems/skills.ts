import { getSkill, skillDisplayName, skillsForRole } from '../content/skills';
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
  damageReduction: number;
  healPower: number;
  attackSpeed: number;
  critDamage: number;
  skillPower: number;
  thornsPower: number;
  evasion: number;
  summonPower: number;
  lifesteal: number;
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
export function skillCooldownMs(def: SkillDef, rank: number): number {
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
    damageReduction: 0,
    healPower: 0,
    attackSpeed: 0,
    critDamage: 0,
    skillPower: 0,
    thornsPower: 0,
    evasion: 0,
    summonPower: 0,
    lifesteal: 0,
  };
  for (const def of skillsForRole(profile.role)) {
    if (def.kind !== 'passive') continue;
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
        case 'damage_reduction':
          totals.damageReduction += value;
          break;
        case 'heal_power':
          totals.healPower += value;
          break;
        case 'attack_speed':
          totals.attackSpeed += value;
          break;
        case 'crit_damage':
          totals.critDamage += value;
          break;
        case 'skill_power':
          totals.skillPower += value;
          break;
        case 'thorns_power':
          totals.thornsPower += value;
          break;
        case 'evasion':
          totals.evasion += value;
          break;
        case 'summon_power':
          totals.summonPower += value;
          break;
        case 'lifesteal':
          totals.lifesteal += value;
          break;
        default:
          break;
      }
    }
  }
  totals.cooldownReduction = Math.min(0.6, totals.cooldownReduction);
  totals.damageReduction = Math.min(0.75, totals.damageReduction);
  totals.evasion = Math.min(0.6, totals.evasion);
  totals.lifesteal = Math.min(0.5, totals.lifesteal);
  totals.attackSpeed = Math.min(1.5, totals.attackSpeed);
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
  const displayName = skillDisplayName(skill, profile.role);
  if (profile.level < skill.unlockLevel) {
    return {
      ok: false,
      code: 'LEVEL_TOO_LOW',
      message: `Alcanza el nivel ${skill.unlockLevel} para aprender «${displayName}».`,
    };
  }
  if (current >= skill.maxRank) {
    return {
      ok: false,
      code: 'MAX_RANK',
      message: `«${displayName}» ya está en su rango máximo (${skill.maxRank}).`,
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
  line_pierce4: 'Atraviesa hasta 5 enemigos en línea',
  splash_line: 'Impacto explosivo + enemigos adyacentes',
  cone4: 'Abanico de hasta 5 objetivos',
  arc3: 'Tajo en arco corto hasta 3 objetivos',
  volley: 'Carril ancho que atraviesa hasta 4 objetivos',
  ricochet: 'Disparo que rebota a un objetivo cercano',
  blast: 'Impacto que estalla en radio de 2 casillas',
  chain: 'Relámpago que salta entre hasta 6 objetivos',
  cross: 'Constelación en cruz alrededor del héroe',
  nova: 'Estallido en radio de 4 casillas',
  barrage: 'Abanico amplio hasta 6 objetivos',
  supernova: 'Explosión en radio de 5 casillas',
  blades: 'Abanico de cuchillas de 3 casillas hasta 8 objetivos',
  smite: 'Rayo sobre el enemigo más cercano en 6 casillas',
  halo: 'Aureola que daña en radio 3 casillas',
  bomb: 'Flecha explosiva que estalla en radio 2 casillas',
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
export function skillEffectsText(def: SkillDef, rank: number, role?: RoleId | null): string {
  const idx = Math.max(0, Math.min(def.maxRank, Math.floor(rank)) - 1);
  const parts: string[] = [];
  if (def.id === 'ataque-multiple') {
    const value = skillEffectValue(def, 'special_attack', rank) ?? 1;
    const dmg = `(${mult(value)})`;
    switch (role) {
      case 'warrior':
        return `Barrido circular radio 3 · provoca 2,5 s · hasta 6 objetivos ${dmg}`;
      case 'cleric':
        return `Aureola radio 3 · hasta 6 objetivos · cura 15 % del daño ${dmg}`;
      case 'assassin':
        return `Estrellas a 5 casillas · hasta 4 objetivos ${dmg}`;
      case 'sorcerer':
        return `Rayo en línea 7 · ramifica en radio 3 del impacto · envenena 5 s (25 %/s) · hasta 6 objetivos ${dmg}`;
      case 'archer':
        return `Flecha explosiva en radio 2 · hasta 6 objetivos ${dmg}`;
      case 'gunslinger':
        return `Disparos en cruz · alcance 6 · hasta 6 objetivos ${dmg}`;
      case 'summoner':
        return `Espíritus en radio 4 y radio 2 de tus invocaciones · hasta 6 objetivos ${dmg}`;
      default:
        return `Área de radio 3 · hasta 6 objetivos ${dmg}`;
    }
  }
  for (const effect of def.effects) {
    const value = effect.values[Math.min(idx, effect.values.length - 1)] ?? 0;
    const dur = effect.durationMs && effect.durationMs > 0 ? ` durante ${secs(effect.durationMs)}` : '';
    switch (effect.kind) {
      case 'haste':
        parts.push(`Velocidad ${mult(value)}${dur}`);
        break;
      case 'heal_over_time':
        parts.push(`+${value} HP/s${dur}`);
        break;
      case 'mana_regen':
        parts.push(`+${value} maná/s${dur}`);
        break;
      case 'xp_bonus':
        parts.push(`+${pct(value)} XP${dur}`);
        break;
      case 'damage_buff':
        parts.push(`Daño ${mult(value)}${dur}`);
        break;
      case 'shield':
        parts.push(`Escudo de ${value} de absorción${dur}`);
        break;
      case 'damage_reduction':
        parts.push(`−${pct(value)} daño recibido${dur}`);
        break;
      case 'attack_speed':
        parts.push(`+${pct(value)} velocidad de ataque${dur}`);
        break;
      case 'evasion':
        parts.push(`+${pct(value)} probabilidad de esquivar${dur}`);
        break;
      case 'crit_chance':
        parts.push(`+${pct(value)} probabilidad de crítico${dur}`);
        break;
      case 'crit_damage':
        parts.push(`+${pct(value)} daño crítico${dur}`);
        break;
      case 'spell_power':
        parts.push(`Daño de habilidad ${mult(value)}${dur}`);
        break;
      case 'spell_crit':
        parts.push(`+${pct(value)} crítico de habilidad${dur}`);
        break;
      case 'thorns':
        parts.push(`Refleja ${pct(value)} del daño recibido${dur}`);
        break;
      case 'lifesteal':
        parts.push(`+${pct(value)} robo de vida${dur}`);
        break;
      case 'healing_received':
        parts.push(`+${pct(value)} curación recibida${dur}`);
        break;
      case 'special_attack':
        parts.push(`${PATTERN_LABEL[effect.pattern ?? 'front1']} (${mult(value)})`);
        break;
      case 'taunt':
        parts.push(`Provoca en radio ${value} casillas${dur}`);
        break;
      case 'summon':
        parts.push(`Invoca un espíritu animal (poder ${mult(value)})${dur}`);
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
      case 'heal_power':
        parts.push(`+${pct(value)} curación realizada`);
        break;
      case 'skill_power':
        parts.push(`+${pct(value)} daño de habilidad`);
        break;
      case 'thorns_power':
        parts.push(`+${pct(value)} daño reflejado`);
        break;
      case 'summon_power':
        parts.push(`+${pct(value)} poder de invocación`);
        break;
      case 'stealth':
        parts.push(`Invisible para los monstruos ${secs(value)}`);
        break;
      case 'colossus':
        parts.push(`Coloso: absorbe el daño del grupo ${secs(value)}`);
        break;
      case 'teleport':
        parts.push(`Teletransporte hasta ${value} casillas en línea recta`);
        break;
      case 'precision':
        parts.push(`Dispara a sellos lejanos hasta ${value} casillas`);
        break;
      case 'freeze':
        parts.push(`Detiene ${secs(effect.durationMs)} en radio ${value}`);
        break;
      case 'poison':
        parts.push(`Envenena ${secs(effect.durationMs)} (${Math.round(value * 100)} % de daño por segundo)`);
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
  const displayName = skillDisplayName(skill, profile.role);
  if (rank < 1) return { ok: false, code: 'NOT_LEARNED', message: `Primero aprende «${displayName}» en Habilidades (K).` };
  if (skill.kind !== 'active') {
    return { ok: false, code: 'PASSIVE_SKILL', message: `«${displayName}» es pasiva y actúa siempre que esté aprendida.` };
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
