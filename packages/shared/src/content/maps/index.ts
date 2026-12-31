import type { MapId, TilePos } from '../../types';
import { MAX_PLAYER_LEVEL } from '../../rules';
import { TILE_BY_CHAR, TILE_SIZE, type TileChar } from '../tiles';
import { ABISMO_DE_RAIZ_MAP } from './abismo-de-raiz';
import { ARENA_MAPS } from './arenas';
import { BOSQUE_DE_MUSGO_MAP } from './bosque-de-musgo';
import { CAVERNA_DE_CRISTAL_MAP } from './caverna-de-cristal';
import { CAVERNA_DE_MUSGO_MAP } from './caverna-de-musgo';
import { CIUDAD_AMBAR_MAP } from './ciudad-ambar';
import { CLARO_TRANQUILO_MAP } from './claro-tranquilo';
import { CORAZON_DEL_ABISMO_MAP } from './corazon-del-abismo';
import { FOSO_DE_LOS_ANTIGUOS_MAP } from './foso-de-los-antiguos';
import { GALERIA_DE_OBSIDIANA_MAP } from './galeria-de-obsidiana';
import { LAGO_ESPEJO_MAP } from './lago-espejo';
import { PANTANO_AMBAR_MAP } from './pantano-ambar';
import { PLAZA_SITIADA_MAP } from './plaza-sitiada';
import { RUINAS_AMBAR_MAP } from './ruinas-ambar';
import { RUTA_1_MAP } from './ruta-1';
import { SANTUARIO_DEL_VACIO_MAP } from './santuario-del-vacio';
import { TRONO_DE_LAS_SOMBRAS_MAP } from './trono-de-las-sombras';
import { VILLA_RAIZ_MAP } from './villa-raiz';
import type { BerryNodeDef, ExitDef, GameMapDef, NpcDef } from './types';

export type { BerryNodeDef, EncounterEntry, ExitDef, GameMapDef, NpcDef, NpcKind } from './types';
export { ARENA_META } from './arenas';

interface DungeonEntranceDef {
  name: string;
  x: number;
  y: number;
  sprite: string;
  dungeonId: string;
}

/** Un guardián de mazmorra distinta en cada zona del mundo. */
const DUNGEON_ENTRANCES: Partial<Record<MapId, DungeonEntranceDef>> = {
  'villa-raiz': { name: 'Portal de la Defensa', x: 17, y: 8, sprite: 'npc_ranger', dungeonId: 'defensa-villa-raiz' },
  'ruta-1': { name: 'Vigía de la Ruta', x: 20, y: 11, sprite: 'npc_ranger', dungeonId: 'foso-de-la-ruta' },
  'claro-tranquilo': { name: 'Guía del Claro', x: 24, y: 9, sprite: 'npc_hermit', dungeonId: 'santuario-del-claro' },
  'bosque-de-musgo': { name: 'Guardiana Nima', x: 20, y: 11, sprite: 'npc_ranger', dungeonId: 'guarida-de-musgo' },
  'lago-espejo': { name: 'Ermitaño Mateo', x: 9, y: 11, sprite: 'npc_hermit', dungeonId: 'sima-del-lago' },
  'caverna-de-musgo': { name: 'Eco de la Cueva', x: 18, y: 10, sprite: 'npc_smith_moss', dungeonId: 'madriguera-de-musgo' },
  'caverna-de-cristal': { name: 'Custodio de Cristal', x: 18, y: 9, sprite: 'npc_smith_lake', dungeonId: 'prision-de-cristal' },
  'abismo-de-raiz': { name: 'Sombra Antigua', x: 20, y: 10, sprite: 'npc_ranger', dungeonId: 'foso-del-abismo' },
  'corazon-del-abismo': { name: 'Corazón Viviente', x: 20, y: 12, sprite: 'npc_hermit', dungeonId: 'corazon-devorador' },
  'galeria-de-obsidiana': { name: 'Guardián de Obsidiana', x: 22, y: 12, sprite: 'npc_ranger', dungeonId: 'galeria-maldita' },
  'trono-de-las-sombras': { name: 'Rey de las Sombras', x: 22, y: 12, sprite: 'npc_hermit', dungeonId: 'trono-prohibido' },
  'foso-de-los-antiguos': { name: 'Anciano del Foso', x: 22, y: 13, sprite: 'npc_smith_moss', dungeonId: 'foso-antiguo' },
  'santuario-del-vacio': { name: 'Voz del Vacío', x: 22, y: 13, sprite: 'npc_smith_lake', dungeonId: 'santuario-abisal' },
};

function withDungeonEntrance(map: GameMapDef): GameMapDef {
  return map;
}

/** Mazmorra asociada a un mapa: los portales aparecen de forma dinámica en el mundo. */
export function getMapDungeonId(mapId: MapId): string | null {
  return DUNGEON_ENTRANCES[mapId]?.dungeonId ?? null;
}

/**
 * Registro de mapas. Cada mapa vive en su propio archivo de datos; aquí sólo
 * se ensamblan y se exponen consultas genéricas que usa el motor.
 */
export const MAPS: Record<MapId, GameMapDef> = {
  'villa-raiz': withDungeonEntrance(VILLA_RAIZ_MAP),
  'ruta-1': withDungeonEntrance(RUTA_1_MAP),
  'bosque-de-musgo': withDungeonEntrance(BOSQUE_DE_MUSGO_MAP),
  'lago-espejo': withDungeonEntrance(LAGO_ESPEJO_MAP),
  'plaza-sitiada': withDungeonEntrance(PLAZA_SITIADA_MAP),
  'claro-tranquilo': withDungeonEntrance(CLARO_TRANQUILO_MAP),
  'caverna-de-musgo': withDungeonEntrance(CAVERNA_DE_MUSGO_MAP),
  'caverna-de-cristal': withDungeonEntrance(CAVERNA_DE_CRISTAL_MAP),
  'abismo-de-raiz': withDungeonEntrance(ABISMO_DE_RAIZ_MAP),
  'corazon-del-abismo': withDungeonEntrance(CORAZON_DEL_ABISMO_MAP),
  'galeria-de-obsidiana': withDungeonEntrance(GALERIA_DE_OBSIDIANA_MAP),
  'trono-de-las-sombras': withDungeonEntrance(TRONO_DE_LAS_SOMBRAS_MAP),
  'foso-de-los-antiguos': withDungeonEntrance(FOSO_DE_LOS_ANTIGUOS_MAP),
  'santuario-del-vacio': withDungeonEntrance(SANTUARIO_DEL_VACIO_MAP),
  'ciudad-ambar': withDungeonEntrance(CIUDAD_AMBAR_MAP),
  'pantano-ambar': withDungeonEntrance(PANTANO_AMBAR_MAP),
  'ruinas-ambar': withDungeonEntrance(RUINAS_AMBAR_MAP),
} as Record<MapId, GameMapDef>;
Object.assign(MAPS, ARENA_MAPS);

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
  const npc = npcAt(map, x, y);
  // El Guía de Salida no bloquea el paso: se puede hablar con él por doble clic desde cualquier punto.
  if (npc && npc.kind !== 'dungeon-exit') return false;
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
  for (let target = level + 1; target <= MAX_PLAYER_LEVEL; target++) {
    const maps = getMapList().filter((map) => !map.instanceOnly && map.requiredLevel === target);
    if (maps.length > 0) {
      return `Nv. ${target} · ${maps.map((m) => m.name).join(' / ')}`;
    }
  }
  return null;
}
