import type { MapId, TilePos } from '../../types';
import { TILE_BY_CHAR, TILE_SIZE, type TileChar } from '../tiles';
import { BOSQUE_DE_MUSGO_MAP } from './bosque-de-musgo';
import { LAGO_ESPEJO_MAP } from './lago-espejo';
import { PLAZA_SITIADA_MAP } from './plaza-sitiada';
import { RUTA_1_MAP } from './ruta-1';
import { VILLA_RAIZ_MAP } from './villa-raiz';
import type { BerryNodeDef, ExitDef, GameMapDef, NpcDef } from './types';

export type { BerryNodeDef, EncounterEntry, ExitDef, GameMapDef, NpcDef, NpcKind } from './types';

/**
 * Registro de mapas. Cada mapa vive en su propio archivo de datos; aquí sólo
 * se ensamblan y se exponen consultas genéricas que usa el motor.
 */
export const MAPS: Record<MapId, GameMapDef> = {
  'villa-raiz': VILLA_RAIZ_MAP,
  'ruta-1': RUTA_1_MAP,
  'bosque-de-musgo': BOSQUE_DE_MUSGO_MAP,
  'lago-espejo': LAGO_ESPEJO_MAP,
  'plaza-sitiada': PLAZA_SITIADA_MAP,
};

export const MAP_IDS = Object.keys(MAPS) as MapId[];

export function getMap(id: MapId): GameMapDef {
  return MAPS[id];
}

export function getMapList(): GameMapDef[] {
  return MAP_IDS.map((id) => MAPS[id]);
}

export function isInside(map: GameMapDef, x: number, y: number): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < map.width && y < map.height;
}

export function tileAt(map: GameMapDef, x: number, y: number): TileChar | null {
  if (!isInside(map, x, y)) return null;
  return map.tiles[y][x];
}

export function npcAt(map: GameMapDef, x: number, y: number): NpcDef | undefined {
  return map.npcs.find((npc) => npc.x === x && npc.y === y);
}

export function nodeAt(map: GameMapDef, x: number, y: number): BerryNodeDef | undefined {
  return map.nodes.find((node) => node.x === x && node.y === y);
}

export function exitAt(map: GameMapDef, x: number, y: number): ExitDef | undefined {
  return map.exits.find((exit) => exit.x === x && exit.y === y);
}

/**
 * Colisión estática compartida por cliente y servidor: tiles no transitables,
 * NPCs y arbustos de bayas. Jugadores y criaturas se validan aparte.
 */
export function isWalkable(map: GameMapDef, x: number, y: number): boolean {
  const ch = tileAt(map, x, y);
  if (ch === null) return false;
  if (!TILE_BY_CHAR[ch].walkable) return false;
  if (npcAt(map, x, y)) return false;
  if (nodeAt(map, x, y)) return false;
  return true;
}

/** Devuelve las casillas de hierba alta válidas para apariciones. */
export function getWildSpawnPoints(map: GameMapDef): TilePos[] {
  if (map.encounterTable.length === 0) return [];
  const points: TilePos[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (map.tiles[y][x] !== ',') continue;
      if (Math.abs(x - map.spawn.x) + Math.abs(y - map.spawn.y) < 7) continue;
      if (npcAt(map, x, y) || nodeAt(map, x, y)) continue;
      points.push({ x, y });
    }
  }
  return points;
}

export function isAdjacent(a: TilePos, b: TilePos): boolean {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
}

export function tileCenter(x: number, y: number): TilePos {
  return { x: x * TILE_SIZE + TILE_SIZE / 2, y: y * TILE_SIZE + TILE_SIZE / 2 };
}

export function getUnlockedMaps(level: number): GameMapDef[] {
  return getMapList().filter((map) => !map.instanceOnly && map.requiredLevel <= level);
}

/** Etiqueta del siguiente desbloqueo para la cabecera/diario, o null si está todo abierto. */
export function nextUnlockHint(level: number): string | null {
  for (let target = level + 1; target <= 10; target++) {
    const maps = getMapList().filter((map) => !map.instanceOnly && map.requiredLevel === target);
    if (maps.length > 0) {
      return `Nv. ${target} · ${maps.map((m) => m.name).join(' / ')}`;
    }
  }
  return null;
}
