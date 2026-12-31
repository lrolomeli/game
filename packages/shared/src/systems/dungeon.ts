import type { DungeonDef } from '../content/dungeons/types';
import type { PortalDangerTier } from '../types';

export interface PortalDangerInfo {
  tier: PortalDangerTier;
  color: string;
  label: string;
}

/** Color del portal según el nivel de peligro de la mazmorra (verde → azul → amarillo → naranja → rojo). */
export function portalDangerForDungeon(def: DungeonDef): PortalDangerInfo {
  const level = Math.max(1, def.enemyLevel);
  if (level <= 10) return { tier: 'verde', color: '#5fe08a', label: 'peligro bajo' };
  if (level <= 40) return { tier: 'azul', color: '#5bd7ff', label: 'peligro intermedio' };
  if (level <= 90) return { tier: 'amarillo', color: '#ffe066', label: 'peligro alto' };
  if (level <= 160) return { tier: 'naranja', color: '#ff9f43', label: 'peligro muy alto' };
  return { tier: 'rojo', color: '#ff4d4d', label: 'peligro extremo' };
}

/** Penalización de muerte en mazmorra/defensa: 10 % de la XP del nivel actual. */
export const DEATH_XP_PENALTY_FRACTION = 0.1;

/**
 * Aplica la penalización de XP al caer en una mazmorra o defensa. Nunca baja
 * de nivel: sólo se pierde un porcentaje de la XP acumulada del nivel actual.
 * Devuelve la XP perdida.
 */
export function applyDeathXpPenalty(profile: { xp: number }): number {
  const xp = Math.max(0, Math.floor(profile.xp || 0));
  const lost = Math.ceil(xp * DEATH_XP_PENALTY_FRACTION);
  profile.xp = Math.max(0, xp - lost);
  return lost;
}

export type DungeonDifficultyLabel = 'Muy difícil' | 'Difícil' | 'Equilibrada' | 'Cómoda';

export interface DungeonScaling {
  enemyLevel: number;
  /** Multiplicador de vida de los enemigos (incluye tamaño de party y nivel). */
  enemyHpMultiplier: number;
  /** Multiplicador de daño de los enemigos (incluye tamaño de party y nivel). */
  enemyDamageMultiplier: number;
  /** Multiplicador de cantidad de enemigos por oleada. */
  enemyCountMultiplier: number;
  sizeFactor: number;
  levelFactor: number;
  label: DungeonDifficultyLabel;
}

const SIZE_HP: Record<number, number> = { 1: 1.55, 2: 1.35, 3: 1.12, 4: 1, 5: 0.9 };
const SIZE_DMG: Record<number, number> = { 1: 1.45, 2: 1.25, 3: 1.12, 4: 1, 5: 0.92 };

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Escalado de una mazmorra según el tamaño de la party (2–5) y la media de
 * nivel de sus miembros frente al nivel de la mazmorra:
 * - Con 2 héroes los enemigos tienen más vida/daño y salen algo menos, pero
 *   cada héroe carga con mucho más: la defensa es «Muy difícil».
 * - Con 4 héroes es el punto «Equilibrado»; con 5, «Cómoda».
 * - Si la party está por encima del nivel de la mazmorra baja la dificultad
 *   (hasta ×0,7); si va por debajo sube (hasta ×1,5).
 */
export function dungeonScaling(def: DungeonDef, partySize: number, averageLevel: number): DungeonScaling {
  const size = clamp(Math.floor(partySize || def.minParty), def.minParty, def.maxParty);
  const sizeFactor = SIZE_HP[size] ?? 1;
  const levelDelta = averageLevel - def.enemyLevel;
  const levelFactor = clamp(1 - levelDelta * 0.07, 0.7, 1.5);
  const sizeDamage = SIZE_DMG[size] ?? 1;
  const enemyCountMultiplier = clamp(0.6 + 0.1 * size, 0.8, 1.05);
  const enemyLevel = Math.max(1, def.enemyLevel + Math.floor(levelDelta / 2));
  const score = size - def.recommendedParty - levelDelta * 0.4;
  const label: DungeonDifficultyLabel =
    score <= -1.2 ? 'Muy difícil' : score <= -0.3 ? 'Difícil' : score < 0.5 ? 'Equilibrada' : 'Cómoda';
  return {
    enemyLevel,
    enemyHpMultiplier: Math.round(sizeFactor * levelFactor * 100) / 100,
    enemyDamageMultiplier: Math.round(sizeDamage * levelFactor * 100) / 100,
    enemyCountMultiplier: Math.round(enemyCountMultiplier * 100) / 100,
    sizeFactor,
    levelFactor: Math.round(levelFactor * 100) / 100,
    label,
  };
}

/** Cantidad de enemigos de un grupo base tras aplicar el escalado por tamaño. */
export function scaledEnemyCount(baseCount: number, enemyCountMultiplier: number): number {
  return Math.max(1, Math.round(baseCount * enemyCountMultiplier));
}

export type DungeonPartyCheck =
  | { ok: true }
  | { ok: false; code: 'PARTY_REQUIRED' | 'PARTY_TOO_SMALL' | 'PARTY_FULL' | 'LEVEL_TOO_LOW'; message: string };

/** Valida si una party cumple los requisitos mínimos para entrar. */
export function canEnterDungeon(
  def: DungeonDef,
  memberLevels: readonly number[],
  memberCount = memberLevels.length,
): DungeonPartyCheck {
  if (memberCount === 0) {
    return { ok: false, code: 'PARTY_REQUIRED', message: `Necesitas una party de al menos ${def.minParty} héroes para entrar en ${def.name}.` };
  }
  if (memberCount < def.minParty) {
    return {
      ok: false,
      code: 'PARTY_TOO_SMALL',
      message: `${def.name} exige una party de al menos ${def.minParty} héroes (recomendado ${def.recommendedParty}). Ahora hay ${memberCount}.`,
    };
  }
  if (memberCount > def.maxParty) {
    return { ok: false, code: 'PARTY_FULL', message: `${def.name} admite como máximo ${def.maxParty} héroes.` };
  }
  const low = memberLevels.find((level) => level < def.requiredLevel);
  if (low !== undefined) {
    return {
      ok: false,
      code: 'LEVEL_TOO_LOW',
      message: `Todos los miembros deben ser al menos nivel ${def.requiredLevel} para entrar en ${def.name}.`,
    };
  }
  return { ok: true };
}
