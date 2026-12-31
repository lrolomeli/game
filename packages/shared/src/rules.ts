import { SPECIES } from './content/creatures';
import { WEAPONS } from './content/weapons';
import type { CreatureInstance, Direction, Gender, SpeciesId, WeaponId } from './types';
import { DIRECTIONS } from './types';

export const MAX_TEAM_SIZE = 5;
export const STARTER_LEVEL = 5;
export const MAX_CREATURE_LEVEL = 255;
export const MAX_PLAYER_LEVEL = 255;
export const NAME_MAX_LENGTH = 16;

/** Pociones: cura un porcentaje de la vida máxima y se compran en el bazar. */
/** Segundo ataque principal: golpe en área que desbloquea el héroe al nivel 30. */
export const SECONDARY_ATTACK_LEVEL = 30;
export const SECONDARY_ATTACK_COOLDOWN_MS = 0;
export const SECONDARY_ATTACK_DAMAGE_MULT = 1.15;
export const SECONDARY_ATTACK_MAX_TARGETS = 6;
export const SECONDARY_ATTACK_MANA_COST = 15;
export const ATTACK_SKILL_MAX_RANK = 20;

export const POTION_HEAL_PERCENT = 0.25;
export const POTION_MIN_HEAL = 20;
export const MAX_POTIONS = 99;
export const POTION_PACKS: readonly { quantity: number; cost: number }[] = [
  { quantity: 1, cost: 30 },
  { quantity: 5, cost: 130 },
];

/** Pociones de maná: restauran un porcentaje del maná máximo de la clase. */
export const MANA_POTION_RESTORE_PERCENT = 0.35;
export const MANA_POTION_MIN_RESTORE = 15;
export const MAX_MANA_POTIONS = 99;
export const MANA_POTION_PACKS: readonly { quantity: number; cost: number }[] = [
  { quantity: 1, cost: 32 },
  { quantity: 5, cost: 140 },
];
export const MAX_RETURN_MAPS = 99;
export const RETURN_MAP_PACKS: readonly { quantity: number; cost: number }[] = [
  { quantity: 1, cost: 35 },
  { quantity: 5, cost: 150 },
];
export const MAX_REVIVE_ITEMS = 99;
export const REVIVE_ITEM_PACKS: readonly { quantity: number; cost: number }[] = [
  { quantity: 1, cost: 180 },
  { quantity: 5, cost: 800 },
];

export interface WildStats {
  maxHp: number;
  atk: number;
}

export function statsFor(speciesId: SpeciesId, level: number): WildStats {
  const species = SPECIES[speciesId];
  const lv = Math.max(1, Math.min(MAX_CREATURE_LEVEL, Math.floor(level)));
  return {
    maxHp: Math.round(species.baseHp + species.hpGrowth * (lv - 1)),
    atk: Math.round(species.baseAtk + species.atkGrowth * (lv - 1)),
  };
}

/**
 * Vida máxima de un salvaje salvaje aplicando el multiplicador de dificultad
 * de su región (`wildHpMultiplier`). `statsFor` sigue siendo la base para
 * criaturas capturadas y para tests de reglas.
 */
export function wildMaxHp(speciesId: SpeciesId, level: number, hpMultiplier = 1): number {
  const mult = Number.isFinite(hpMultiplier) && hpMultiplier > 0 ? hpMultiplier : 1;
  return Math.max(1, Math.round(statsFor(speciesId, level).maxHp * mult));
}

export function createCreature(
  id: string,
  speciesId: SpeciesId,
  level: number,
  options: { teamSlot?: number | null; caughtAt?: number; xp?: number } = {},
): CreatureInstance {
  const species = SPECIES[speciesId];
  return {
    id,
    speciesId,
    name: species.name,
    level: Math.max(1, Math.min(MAX_CREATURE_LEVEL, Math.floor(level))),
    xp: Math.max(0, options.xp ?? 0),
    teamSlot: options.teamSlot ?? null,
    caughtAt: options.caughtAt ?? Date.now(),
    fallen: false,
  };
}

export function xpToNext(level: number): number {
  return 18 + level * 12;
}

/** XP de compañera al derrotar a un salvaje. */
export function xpGainForWin(wildLevel: number): number {
  return 10 + wildLevel * 4;
}

/** XP de compañera al capturar a un salvaje. */
export function xpGainForCapture(wildLevel: number): number {
  return 12 + wildLevel * 5;
}

export interface XpResult {
  levelsGained: number[];
}

/** Suma XP a una criatura del equipo y aplica subidas de nivel. Muta la instancia. */
export function awardXp(creature: CreatureInstance, amount: number): XpResult {
  const result: XpResult = { levelsGained: [] };
  if (amount <= 0 || creature.level >= MAX_CREATURE_LEVEL) return result;
  creature.xp += amount;
  while (creature.level < MAX_CREATURE_LEVEL && creature.xp >= xpToNext(creature.level)) {
    creature.xp -= xpToNext(creature.level);
    creature.level += 1;
    result.levelsGained.push(creature.level);
  }
  if (creature.level >= MAX_CREATURE_LEVEL) creature.xp = 0;
  return result;
}

/** Normaliza el nombre: recorta, colapsa espacios y aplica NFC. */
export function normalizeName(raw: string): string {
  return raw.normalize('NFC').trim().replace(/\s+/g, ' ');
}

const NAME_PATTERN = /^[\p{L}\p{N}_ -]+$/u;

export function validateName(raw: string): { ok: true; name: string } | { ok: false; message: string } {
  const name = normalizeName(raw);
  if (name.length < 2) return { ok: false, message: 'El nombre necesita al menos 2 caracteres.' };
  if (name.length > NAME_MAX_LENGTH) {
    return { ok: false, message: `El nombre admite como máximo ${NAME_MAX_LENGTH} caracteres.` };
  }
  if (!NAME_PATTERN.test(name)) {
    return { ok: false, message: 'Usa sólo letras, números, espacios, guion o guion bajo.' };
  }
  return { ok: true, name };
}

const TOKEN_PATTERN = /^[a-zA-Z0-9-]{16,64}$/;

export function isValidToken(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 32;

/**
 * Clave de acceso del personaje para volver a entrar tras cerrar sesión:
 * 4–32 caracteres, sin espacios.
 */
export function isValidPin(pin: unknown): pin is string {
  if (typeof pin !== 'string') return false;
  if (pin.length < PIN_MIN_LENGTH || pin.length > PIN_MAX_LENGTH) return false;
  return !/\s/.test(pin);
}

export function isValidChannel(channel: number): boolean {
  return Number.isInteger(channel) && channel >= 1 && channel <= 99;
}

export function appearanceForName(name: string): number {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return hash % 3;
}

export function isDirection(value: unknown): value is Direction {
  return typeof value === 'string' && (DIRECTIONS as readonly string[]).includes(value);
}

export function isSpecies(value: unknown): value is SpeciesId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(SPECIES, value);
}

export function isGender(value: unknown): value is Gender {
  return value === 'male' || value === 'female';
}

export function isWeaponId(value: unknown): value is WeaponId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(WEAPONS, value);
}

export function isValidAppearance(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** PRNG determinista (mulberry32) para pruebas de integración. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
