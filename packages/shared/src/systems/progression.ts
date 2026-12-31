import { getMapList } from '../content/maps';
import { QUESTS } from '../content/quests';
import { getSkill, skillDisplayName } from '../content/skills';
import {
  MANA_POTION_MIN_RESTORE,
  MANA_POTION_RESTORE_PERCENT,
  MAX_PLAYER_LEVEL,
  POTION_HEAL_PERCENT,
  POTION_MIN_HEAL,
  SECONDARY_ATTACK_LEVEL,
} from '../rules';
import type { RoleId } from '../types';

export const PLAYER_BASE_HP = 40;
export const PLAYER_HP_PER_LEVEL = 10;
export const PLAYER_DAMAGE_PER_LEVEL = 0.06;

/**
 * XP necesaria para el siguiente nivel. Hasta el nivel 10 mantiene la curva
 * original; a partir de ahí crece más despacio para que los 255 niveles sean
 * alcanzables con el contenido de las cavernas.
 */
export function playerXpToNext(level: number): number {
  if (level <= 10) return 100 + (level - 1) * 120;
  // La progresión a partir del nivel 11 es ~20× más lenta para que llegar
  // al nivel 73 cueste muchas horas de juego y no se alcance en dos horas.
  return (1180 + (level - 11) * 35) * 20;
}

/** Curación de una poción (porcentaje de vida máxima, con mínimo). */
export function potionHealAmount(maxHp: number): number {
  return Math.max(POTION_MIN_HEAL, Math.round(Math.max(1, maxHp) * POTION_HEAL_PERCENT));
}

/** Maná que restaura una poción según el maná máximo de la clase. */
export function manaPotionRestoreAmount(maxMana: number): number {
  return Math.max(MANA_POTION_MIN_RESTORE, Math.round(Math.max(1, maxMana) * MANA_POTION_RESTORE_PERCENT));
}

/** Probabilidad de que un salvaje suelte una poción al ser derrotado o capturado. */
export function potionDropChance(wildLevel: number, captured: boolean): number {
  const base = captured ? 0.5 : 0.22;
  return Math.min(0.85, base + Math.max(0, wildLevel) * 0.004);
}

export function playerMaxHp(level: number, bonus = 0): number {
  const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));
  return PLAYER_BASE_HP + (lv - 1) * PLAYER_HP_PER_LEVEL + Math.max(0, Math.round(bonus));
}

export interface PlayerLevelResult {
  levelsGained: number[];
  previousMaxHp: number;
}

export interface PlayerXpTarget {
  level: number;
  xp: number;
  hp: number;
  maxHp: number;
  /** Si está presente, gana +1 punto de habilidad por cada nivel subido. */
  skillPoints?: number;
}

/**
 * Suma XP al personaje y aplica subidas de nivel. Muta el perfil:
 * +10 HP máximo por nivel (más el bono pasivo `maxHpBonus`), cura el aumento,
 * descuenta la XP necesaria y entrega +1 punto de habilidad por nivel.
 */
export function awardPlayerXp(profile: PlayerXpTarget, amount: number, maxHpBonus = 0): PlayerLevelResult {
  const result: PlayerLevelResult = { levelsGained: [], previousMaxHp: profile.maxHp };
  if (amount <= 0 || profile.level >= MAX_PLAYER_LEVEL) return result;
  profile.xp += amount;
  while (profile.level < MAX_PLAYER_LEVEL && profile.xp >= playerXpToNext(profile.level)) {
    profile.xp -= playerXpToNext(profile.level);
    const oldMax = profile.maxHp;
    profile.level += 1;
    profile.maxHp = playerMaxHp(profile.level, maxHpBonus);
    profile.hp = Math.min(profile.maxHp, profile.hp + Math.max(0, profile.maxHp - oldMax));
    result.levelsGained.push(profile.level);
    if (profile.skillPoints !== undefined) profile.skillPoints += 1;
  }
  if (profile.level >= MAX_PLAYER_LEVEL) profile.xp = 0;
  return result;
}

export function playerDamageMultiplier(level: number): number {
  return 1 + PLAYER_DAMAGE_PER_LEVEL * (Math.max(1, Math.min(MAX_PLAYER_LEVEL, level)) - 1);
}

export interface HuntRewards {
  playerXp: number;
  companionXp: number;
  coins: number;
  essences: number;
  /** Pociones garantizadas (las capturas siempre sueltan una). */
  potions: number;
}

/** Recompensas por cazar (derrotar o capturar) a un salvaje de cierto nivel. */
export function huntRewards(wildLevel: number, captured: boolean): HuntRewards {
  return {
    playerXp: captured ? 20 + wildLevel * 6 : 12 + wildLevel * 4,
    companionXp: captured ? 12 + wildLevel * 5 : 10 + wildLevel * 4,
    coins: 5 + wildLevel * 2,
    essences: 1 + Math.floor(wildLevel / 5),
    potions: captured ? 1 : 0,
  };
}

export interface LevelUnlocks {
  maps: string[];
  quests: string[];
}

/** Mapas y misiones que se desbloquean exactamente en `level`. */
export function unlocksAtLevel(level: number): LevelUnlocks {
  return {
    maps: getMapList()
      .filter((map) => !map.instanceOnly && map.requiredLevel === level)
      .map((map) => map.name),
    quests: QUESTS.filter((quest) => quest.requiredLevel === level).map((quest) => quest.title),
  };
}

/** Avisos legibles para mostrar al subir de nivel. */
export function unlockNotices(level: number, role?: RoleId | null): string[] {
  const unlocks = unlocksAtLevel(level);
  const notices: string[] = [];
  for (const map of unlocks.maps) notices.push(`Nuevo mapa desbloqueado: ${map}. Encuentra su forja para mejorar tu arma.`);
  if (unlocks.quests.length > 0) {
    notices.push(`Nuevas misiones disponibles en el diario: ${unlocks.quests.join(', ')}.`);
  }
  if (level === SECONDARY_ATTACK_LEVEL) {
    const secondary = getSkill('ataque-multiple');
    const name = secondary ? skillDisplayName(secondary, role) : 'Ataque Múltiple';
    notices.push(`¡Nuevo ataque desbloqueado: «${name}»! Pulsa R para usar tu ataque múltiple.`);
  }
  return notices;
}
