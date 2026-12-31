import { SPECIES } from '../content/creatures';
import { exitAt, isWalkable, type GameMapDef } from '../content/maps';
import { WEAPONS, weaponUpgradeMultiplier } from '../content/weapons';
import { clamp, SECONDARY_ATTACK_MAX_TARGETS, type WildStats } from '../rules';
import { playerDamageMultiplier } from './progression';
import type { Direction, SpecialAttackPattern, SpeciesId, TilePos, WeaponId } from '../types';

export const CAPTURE_HP_THRESHOLD = 0.5;

/** Desplaza (forward, side) respecto a la orientación del atacante. */
export function offsetTile(origin: TilePos, dir: Direction, forward: number, side: number): TilePos {
  switch (dir) {
    case 'right':
      return { x: origin.x + forward, y: origin.y + side };
    case 'left':
      return { x: origin.x - forward, y: origin.y + side };
    case 'down':
      return { x: origin.x + side, y: origin.y + forward };
    case 'up':
      return { x: origin.x + side, y: origin.y - forward };
  }
}

interface TargetableWild extends TilePos {
  id: string;
}

function wildAt(wilds: ReadonlyArray<TargetableWild>, x: number, y: number): TargetableWild | undefined {
  return wilds.find((wild) => wild.x === x && wild.y === y);
}

/**
 * Calcula qué salvajes alcanza un arma en un ataque, en orden de prioridad.
 * - arc: arco cuerpo a cuerpo (espada/cuchillo).
 * - line: primer salvaje de la línea; árboles, agua, paredes y NPCs bloquean.
 * - splash: primer impacto + salvajes adyacentes a ese impacto (varita).
 * - cone: abanico de estrellas, hasta 3 objetivos.
 */
export function weaponTargetIds(
  weaponId: WeaponId,
  origin: TilePos,
  dir: Direction,
  map: GameMapDef,
  wilds: ReadonlyArray<TargetableWild>,
): string[] {
  const weapon = WEAPONS[weaponId];
  const targets: string[] = [];
  const add = (wild: TargetableWild | undefined): void => {
    if (wild && !targets.includes(wild.id) && targets.length < weapon.maxTargets) targets.push(wild.id);
  };

  if (weapon.pattern === 'arc') {
    for (let forward = 1; forward <= weapon.range; forward++) {
      for (const side of [-1, 0, 1]) {
        const tile = offsetTile(origin, dir, forward, side);
        add(wildAt(wilds, tile.x, tile.y));
      }
    }
    return targets;
  }

  if (weapon.pattern === 'line') {
    for (let forward = 1; forward <= weapon.range; forward++) {
      const tile = offsetTile(origin, dir, forward, 0);
      if (!isWalkable(map, tile.x, tile.y)) break;
      const wild = wildAt(wilds, tile.x, tile.y);
      if (wild) {
        add(wild);
        break;
      }
    }
    return targets;
  }

  if (weapon.pattern === 'splash') {
    let impact: { tile: TilePos; wild: TargetableWild } | null = null;
    for (let forward = 1; forward <= weapon.range; forward++) {
      const tile = offsetTile(origin, dir, forward, 0);
      if (!isWalkable(map, tile.x, tile.y)) break;
      const wild = wildAt(wilds, tile.x, tile.y);
      if (wild) {
        impact = { tile, wild };
        break;
      }
    }
    if (!impact) return targets;
    add(impact.wild);
    const nearby = wilds
      .filter(
        (wild) =>
          wild.id !== impact!.wild.id &&
          Math.abs(wild.x - impact!.tile.x) + Math.abs(wild.y - impact!.tile.y) === 1,
      )
      .sort(
        (a, b) =>
          Math.abs(a.x - origin.x) +
          Math.abs(a.y - origin.y) -
          (Math.abs(b.x - origin.x) + Math.abs(b.y - origin.y)),
      );
    for (const wild of nearby) add(wild);
    return targets;
  }

  if (weapon.pattern === 'spirit') {
    // Espíritu del grimorio: impacta al primero de la línea y salta a otro cercano.
    const first = firstWildInLine(origin, dir, map, wilds, weapon.range);
    if (!first) return targets;
    add(first);
    const bounce = wildsWithin(first, wilds, 4, new Set([first.id]))[0];
    add(bounce);
    return targets;
  }

  // cone (estrellas)
  const candidates: Array<{ wild: TargetableWild; score: number }> = [];
  for (let forward = 1; forward <= weapon.range; forward++) {
    const sides = forward >= weapon.range ? [0] : [-1, 0, 1];
    for (const side of sides) {
      const tile = offsetTile(origin, dir, forward, side);
      if (!isWalkable(map, tile.x, tile.y)) continue;
      const wild = wildAt(wilds, tile.x, tile.y);
      if (wild) candidates.push({ wild, score: forward * 10 + Math.abs(side) });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  for (const candidate of candidates) add(candidate.wild);
  return targets;
}

/**
 * Objetivos del segundo ataque principal (nivel 30+): golpe en área alrededor
 * del héroe que puede dañar a varios animales a la vez.
 */
export function secondaryAttackTargetIds(
  origin: TilePos,
  dir: Direction,
  map: GameMapDef,
  wilds: ReadonlyArray<TargetableWild>,
  maxTargets = SECONDARY_ATTACK_MAX_TARGETS,
): string[] {
  return specialAttackTargets('around2', origin, dir, map, wilds, maxTargets);
}

/** Daño de un ataque del personaje: arma + nivel de arma + nivel de personaje. */
export function rollWeaponDamage(
  weaponId: WeaponId,
  weaponLevel: number,
  playerLevel: number,
  rng: () => number = Math.random,
): number {
  const weapon = WEAPONS[weaponId];
  const upgrade = weaponUpgradeMultiplier(weaponLevel);
  const variance = 0.9 + 0.2 * rng();
  return Math.max(1, Math.round(weapon.baseDamage * upgrade * playerDamageMultiplier(playerLevel) * variance));
}

/** Daño de la habilidad de ataque de una criatura del equipo (incluye multi-golpe). */
export function companionAttackDamage(
  speciesId: SpeciesId,
  level: number,
  rng: () => number = Math.random,
): number {
  const skill = SPECIES[speciesId].skill;
  const variance = 0.9 + 0.2 * rng();
  return Math.max(1, Math.round((skill.power + skill.scaling * level) * skill.hits * variance));
}

export function companionHealAmount(speciesId: SpeciesId, level: number): number {
  const skill = SPECIES[speciesId].skill;
  return Math.max(1, Math.round(skill.power + skill.scaling * level));
}

export function companionShieldAmount(speciesId: SpeciesId, level: number): number {
  const skill = SPECIES[speciesId].skill;
  return Math.max(1, Math.round(skill.power + skill.scaling * level));
}

/**
 * Daño de un salvaje al personaje; crece con el nivel del salvaje y baja con
 * el del personaje. `damageMultiplier` es el multiplicador de dificultad de la
 * región (`wildDamageMultiplier`).
 */
export function wildAttackDamage(
  speciesId: SpeciesId,
  wildLevel: number,
  playerLevel: number,
  rng: () => number = Math.random,
  damageMultiplier = 1,
): number {
  const species = SPECIES[speciesId];
  const strength = species.baseAtk / 6.5;
  const variance = 0.9 + 0.1 * rng();
  const raw = (3 + wildLevel * 1.05) * strength * variance - (Math.max(1, playerLevel) - 1) * 0.4;
  const mult = Number.isFinite(damageMultiplier) && damageMultiplier > 0 ? damageMultiplier : 1;
  return Math.max(1, Math.round(raw * mult));
}

/** Nivel mínimo a partir del cual los salvajes atacan a distancia. */
export const WILD_RANGED_MIN_LEVEL = 12;

/** Alcance de ataque a distancia según el nivel del salvaje (0 = solo cuerpo a cuerpo). */
export function wildRangedAttackRange(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  if (lv < WILD_RANGED_MIN_LEVEL) return 0;
  return Math.min(7, 3 + Math.floor((lv - WILD_RANGED_MIN_LEVEL) / 60));
}

/** Velocidad del proyectil: cuanto más alto el nivel, menos tarda en llegar. */
export function wildProjectileFlightMs(level: number): number {
  return Math.max(100, Math.round(650 - Math.max(1, Math.floor(level)) * 2));
}

/** Tipo de proyectil según la especie del salvaje. */
export function wildProjectileKind(speciesId: SpeciesId): 'fire' | 'orb' | 'spike' {
  const type = SPECIES[speciesId].type;
  if (type === 'fire') return 'fire';
  if (type === 'water') return 'orb';
  return 'spike';
}

export function canCaptureWild(hp: number, maxHp: number): boolean {
  return maxHp > 0 && hp > 0 && hp / maxHp <= CAPTURE_HP_THRESHOLD;
}

/**
 * Probabilidad de captura en campo:
 * - 35 % justo al 50 % de HP, subiendo hasta ~92 % cerca de 0.
 * - Ajuste de ±2 % por diferencia de nivel.
 * - Acotada a [15 %, 95 %]. Devuelve 0 si el salvaje no está debilitado.
 */
export function fieldCaptureChance(
  wildHp: number,
  wildMaxHp: number,
  playerLevel: number,
  wildLevel: number,
  bonus = 0,
): number {
  if (!canCaptureWild(wildHp, wildMaxHp)) return 0;
  const depth = (CAPTURE_HP_THRESHOLD - wildHp / wildMaxHp) / CAPTURE_HP_THRESHOLD;
  const raw = 0.35 + 0.57 * clamp(depth, 0, 1) + 0.02 * (playerLevel - wildLevel) + bonus;
  return clamp(raw, 0.15, 0.95);
}

export function rollFieldCapture(
  wildHp: number,
  wildMaxHp: number,
  playerLevel: number,
  wildLevel: number,
  rng: () => number = Math.random,
  bonus = 0,
): { success: boolean; chance: number; roll: number } {
  const chance = fieldCaptureChance(wildHp, wildMaxHp, playerLevel, wildLevel, bonus);
  const roll = rng();
  return { success: chance > 0 && roll < chance, chance, roll };
}


/** Rangos fijos de los patrones de ataque especial (en casillas). */
const SPECIAL_RANGES: Record<SpecialAttackPattern, number> = {
  around1: 1,
  around2: 2,
  around3: 3,
  vision: 10,
  front1: 1,
  line1: 8,
  line_pierce4: 10,
  splash_line: 6,
  cone4: 4,
  arc3: 2,
  volley: 8,
  ricochet: 8,
  blast: 8,
  chain: 8,
  cross: 3,
  nova: 4,
  barrage: 6,
  supernova: 5,
  blades: 3,
  smite: 6,
  halo: 3,
  bomb: 8,
};

/** Primer salvaje en línea recta (con alcance y bloqueo de terreno). */
function firstWildInLine(
  origin: TilePos,
  dir: Direction,
  map: GameMapDef,
  wilds: ReadonlyArray<TargetableWild>,
  range: number,
): TargetableWild | undefined {
  for (let forward = 1; forward <= range; forward++) {
    const tile = offsetTile(origin, dir, forward, 0);
    if (!isWalkable(map, tile.x, tile.y)) return undefined;
    const wild = wildAt(wilds, tile.x, tile.y);
    if (wild) return wild;
  }
  return undefined;
}

/** Salvajes dentro de un radio Manhattan, del más cercano al más lejano. */
function wildsWithin(
  center: TilePos,
  wilds: ReadonlyArray<TargetableWild>,
  radius: number,
  exclude: ReadonlySet<string> = new Set(),
): TargetableWild[] {
  return wilds
    .filter((wild) => {
      if (exclude.has(wild.id)) return false;
      const dist = Math.abs(wild.x - center.x) + Math.abs(wild.y - center.y);
      return dist >= 1 && dist <= radius;
    })
    .sort(
      (a, b) =>
        Math.abs(a.x - center.x) +
        Math.abs(a.y - center.y) -
        (Math.abs(b.x - center.x) + Math.abs(b.y - center.y)),
    );
}


/**
 * Objetivos alcanzados por un ataque especial de habilidad. Los patrones
 * direccionales usan `dir`; los de área (`around1`, `around2`) ignoran la
 * orientación. El terreno bloquea los proyectiles/ondas, nunca los salvajes
 * ya alcanzados (salvo en `line1`, que se detiene en el primero).
 */
export function specialAttackTargets(
  pattern: SpecialAttackPattern,
  origin: TilePos,
  dir: Direction,
  map: GameMapDef,
  wilds: ReadonlyArray<TargetableWild>,
  maxTargets = 4,
): string[] {
  const targets: string[] = [];
  const add = (wild: TargetableWild | undefined): void => {
    if (wild && !targets.includes(wild.id) && targets.length < maxTargets) targets.push(wild.id);
  };

  if (
    pattern === 'around1' ||
    pattern === 'around2' ||
    pattern === 'around3' ||
    pattern === 'halo' ||
    pattern === 'vision'
  ) {
    const radius = SPECIAL_RANGES[pattern];
    const nearby = wilds
      .filter((wild) => {
        const dx = Math.abs(wild.x - origin.x);
        const dy = Math.abs(wild.y - origin.y);
        const dist = pattern === 'vision' ? Math.max(dx, dy) : dx + dy;
        return dist >= 1 && dist <= radius;
      })
      .sort((a, b) => {
        const da = Math.max(Math.abs(a.x - origin.x), Math.abs(a.y - origin.y));
        const db = Math.max(Math.abs(b.x - origin.x), Math.abs(b.y - origin.y));
        return da - db;
      });
    for (const wild of nearby) add(wild);
    return targets;
  }

  if (pattern === 'front1') {
    const tile = offsetTile(origin, dir, 1, 0);
    add(wildAt(wilds, tile.x, tile.y));
    return targets;
  }

  if (pattern === 'line1' || pattern === 'line_pierce4') {
    const range = SPECIAL_RANGES[pattern];
    const pierce = pattern === 'line_pierce4';
    for (let forward = 1; forward <= range; forward++) {
      const tile = offsetTile(origin, dir, forward, 0);
      if (!isWalkable(map, tile.x, tile.y)) break;
      const wild = wildAt(wilds, tile.x, tile.y);
      if (!wild) continue;
      add(wild);
      if (!pierce) break;
    }
    return targets;
  }

  if (pattern === 'splash_line') {
    const range = SPECIAL_RANGES.splash_line;
    let impact: { tile: TilePos; wild: TargetableWild } | null = null;
    for (let forward = 1; forward <= range; forward++) {
      const tile = offsetTile(origin, dir, forward, 0);
      if (!isWalkable(map, tile.x, tile.y)) break;
      const wild = wildAt(wilds, tile.x, tile.y);
      if (wild) {
        impact = { tile, wild };
        break;
      }
    }
    if (!impact) return targets;
    add(impact.wild);
    const nearby = wilds
      .filter(
        (wild) =>
          wild.id !== impact!.wild.id &&
          Math.abs(wild.x - impact!.tile.x) + Math.abs(wild.y - impact!.tile.y) === 1,
      )
      .sort(
        (a, b) =>
          Math.abs(a.x - impact!.wild.x) + Math.abs(a.y - impact!.wild.y) -
          (Math.abs(b.x - impact!.wild.x) + Math.abs(b.y - impact!.wild.y)),
      );
    for (const wild of nearby) add(wild);
    return targets;
  }

  if (pattern === 'smite') {
    const nearby = wildsWithin(origin, wilds, SPECIAL_RANGES.smite, new Set());
    add(nearby[0]);
    return targets;
  }

  if (pattern === 'cross') {
    const radius = SPECIAL_RANGES.cross;
    const nearby = wilds
      .filter((wild) => {
        const dx = Math.abs(wild.x - origin.x);
        const dy = Math.abs(wild.y - origin.y);
        const dist = dx + dy;
        return dist >= 1 && dist <= radius && (dx === 0 || dy === 0);
      })
      .sort(
        (a, b) =>
          Math.abs(a.x - origin.x) +
          Math.abs(a.y - origin.y) -
          (Math.abs(b.x - origin.x) + Math.abs(b.y - origin.y)),
      );
    for (const wild of nearby) add(wild);
    return targets;
  }

  if (pattern === 'nova' || pattern === 'supernova') {
    for (const wild of wildsWithin(origin, wilds, SPECIAL_RANGES[pattern])) add(wild);
    return targets;
  }

  if (pattern === 'arc3') {
    const range = SPECIAL_RANGES.arc3;
    const candidates: Array<{ wild: TargetableWild; score: number }> = [];
    for (let forward = 1; forward <= range; forward++) {
      for (const side of [-1, 0, 1]) {
        const tile = offsetTile(origin, dir, forward, side);
        if (!isWalkable(map, tile.x, tile.y)) continue;
        const wild = wildAt(wilds, tile.x, tile.y);
        if (wild) candidates.push({ wild, score: forward * 10 + Math.abs(side) });
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    for (const candidate of candidates) add(candidate.wild);
    return targets;
  }

  if (pattern === 'blades') {
    const range = SPECIAL_RANGES.blades;
    const candidates: Array<{ wild: TargetableWild; score: number }> = [];
    for (let forward = 1; forward <= range; forward++) {
      for (const side of [-1, 0, 1]) {
        const tile = offsetTile(origin, dir, forward, side);
        if (!isWalkable(map, tile.x, tile.y)) continue;
        const wild = wildAt(wilds, tile.x, tile.y);
        if (wild) candidates.push({ wild, score: forward * 10 + Math.abs(side) });
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    for (const candidate of candidates) add(candidate.wild);
    return targets;
  }

  if (pattern === 'bomb') {
    const range = SPECIAL_RANGES.bomb;
    let impactTile: TilePos | null = null;
    for (let forward = 1; forward <= range; forward++) {
      const tile = offsetTile(origin, dir, forward, 0);
      if (!isWalkable(map, tile.x, tile.y)) break;
      impactTile = tile;
      if (wildAt(wilds, tile.x, tile.y)) break;
    }
    if (!impactTile) return targets;
    const nearby = wilds
      .map((wild) => ({
        wild,
        dist: Math.abs(wild.x - impactTile!.x) + Math.abs(wild.y - impactTile!.y),
      }))
      .filter(({ dist }) => dist <= 2)
      .sort((a, b) => a.dist - b.dist);
    for (const { wild } of nearby) add(wild);
    return targets;
  }

  if (pattern === 'volley') {
    const range = SPECIAL_RANGES.volley;
    const lanes = [0, -1, 1];
    const perLane: Array<TargetableWild[]> = lanes.map(() => []);
    for (const [index, side] of lanes.entries()) {
      for (let forward = 1; forward <= range; forward++) {
        const tile = offsetTile(origin, dir, forward, side);
        if (!isWalkable(map, tile.x, tile.y)) break;
        const wild = wildAt(wilds, tile.x, tile.y);
        if (wild) perLane[index]!.push(wild);
      }
    }
    for (let forward = 0; forward < range; forward++) {
      for (const lane of perLane) {
        if (lane[forward]) add(lane[forward]);
      }
    }
    return targets;
  }

  if (pattern === 'ricochet') {
    const first = firstWildInLine(origin, dir, map, wilds, SPECIAL_RANGES.ricochet);
    if (!first) return targets;
    add(first);
    const bounce = wildsWithin(first, wilds, 4, new Set([first.id]))[0];
    add(bounce);
    return targets;
  }

  if (pattern === 'blast') {
    const impact = firstWildInLine(origin, dir, map, wilds, SPECIAL_RANGES.blast);
    if (!impact) return targets;
    add(impact);
    for (const wild of wildsWithin(impact, wilds, 2, new Set([impact.id]))) add(wild);
    return targets;
  }

  if (pattern === 'chain') {
    const first = firstWildInLine(origin, dir, map, wilds, SPECIAL_RANGES.chain);
    if (!first) return targets;
    let current: TargetableWild = first;
    add(current);
    const hit = new Set<string>([current.id]);
    while (targets.length < maxTargets) {
      const next: TargetableWild | undefined = wildsWithin(current, wilds, 3, hit)[0];
      if (!next) break;
      add(next);
      hit.add(next.id);
      current = next;
    }
    return targets;
  }

  if (pattern === 'barrage') {
    const range = SPECIAL_RANGES.barrage;
    const candidates: Array<{ wild: TargetableWild; score: number }> = [];
    for (let forward = 1; forward <= range; forward++) {
      const maxSide = forward <= 1 ? 1 : 2;
      for (let side = -maxSide; side <= maxSide; side++) {
        const tile = offsetTile(origin, dir, forward, side);
        if (!isWalkable(map, tile.x, tile.y)) continue;
        const wild = wildAt(wilds, tile.x, tile.y);
        if (wild) candidates.push({ wild, score: forward * 10 + Math.abs(side) });
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    for (const candidate of candidates) add(candidate.wild);
    return targets;
  }

  // cone4: abanico de 4 casillas de alcance, hasta `maxTargets` objetivos.
  const range = SPECIAL_RANGES.cone4;
  const candidates: Array<{ wild: TargetableWild; score: number }> = [];
  for (let forward = 1; forward <= range; forward++) {
    const sides = forward >= range ? [0] : [-1, 0, 1];
    for (const side of sides) {
      const tile = offsetTile(origin, dir, forward, side);
      if (!isWalkable(map, tile.x, tile.y)) continue;
      const wild = wildAt(wilds, tile.x, tile.y);
      if (wild) candidates.push({ wild, score: forward * 10 + Math.abs(side) });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  for (const candidate of candidates) add(candidate.wild);
  return targets;
}

/**
 * Siguiente paso de persecución por casillas usando BFS: rodea árboles, agua,
 * rocas, NPCs y casillas ocupadas. Devuelve null si ya está adyacente o no hay ruta.
 */
export function nextChaseStep(
  map: GameMapDef,
  from: TilePos,
  target: TilePos,
  blocked: ReadonlySet<string> = new Set(),
): Direction | null {
  if (Math.abs(from.x - target.x) + Math.abs(from.y - target.y) <= 1) return null;
  const key = (x: number, y: number): string => `${x},${y}`;
  const visited = new Set<string>([key(from.x, from.y)]);
  const dirs: Array<{ dir: Direction; dx: number; dy: number }> = [
    { dir: 'up', dx: 0, dy: -1 },
    { dir: 'down', dx: 0, dy: 1 },
    { dir: 'left', dx: -1, dy: 0 },
    { dir: 'right', dx: 1, dy: 0 },
  ];
  const queue: Array<{ x: number; y: number; first: Direction | null }> = [{ x: from.x, y: from.y, first: null }];
  let head = 0;
  let expanded = 0;
  while (head < queue.length && expanded < 420) {
    const current = queue[head++];
    expanded += 1;
    for (const step of dirs) {
      const nx = current.x + step.dx;
      const ny = current.y + step.dy;
      if (Math.abs(nx - target.x) + Math.abs(ny - target.y) > 14) continue;
      if (nx === target.x && ny === target.y) continue;
      const k = key(nx, ny);
      if (visited.has(k) || blocked.has(k)) continue;
      if (!isWalkable(map, nx, ny) || exitAt(map, nx, ny)) continue;
      visited.add(k);
      const first = current.first ?? step.dir;
      if (Math.abs(nx - target.x) + Math.abs(ny - target.y) === 1) return first;
      queue.push({ x: nx, y: ny, first });
    }
  }
  return null;
}

export type { WildStats };
