import type { Direction, MapId, MapMusicId, SpeciesId, TilePos } from '../../types';
import type { TileChar } from '../tiles';

export type NpcKind = 'board' | 'healer' | 'shop' | 'forge' | 'trainer' | 'dungeon';

export interface NpcDef {
  id: string;
  name: string;
  kind: NpcKind;
  x: number;
  y: number;
  sprite: string;
}

export interface BerryNodeDef {
  id: string;
  x: number;
  y: number;
}

export interface ExitDef {
  x: number;
  y: number;
  toMapId: MapId;
  toX: number;
  toY: number;
  toDir: Direction;
  /** Nivel mínimo del personaje para poder cruzar esta salida. */
  requiredLevel: number;
}

export interface EncounterEntry {
  speciesId: SpeciesId;
  weight: number;
  minLevel: number;
  maxLevel: number;
}

/**
 * Definición completa y puramente de datos de un mapa. El motor no conoce
 * ningún id concreto: añadir un mapa es crear su archivo y registrarlo.
 */
export interface GameMapDef {
  id: MapId;
  name: string;
  kind: 'town' | 'route' | 'forest' | 'lake' | 'dungeon';
  subtitle: string;
  /** Mapa de mazmorra: no aparece en desbloqueos ni se viaja a él desde el mundo abierto. */
  instanceOnly?: boolean;
  /** Región a la que pertenece (ver content/regions.ts). */
  region: string;
  /** Tema visual/ambiental (ver content/themes.ts). */
  theme: string;
  width: number;
  height: number;
  tiles: TileChar[][];
  channels: number;
  requiredLevel: number;
  music: MapMusicId;
  spawn: TilePos & { dir: Direction };
  exits: ExitDef[];
  npcs: NpcDef[];
  nodes: BerryNodeDef[];
  encounterTable: EncounterEntry[];
  maxWild: number;
  spawnIntervalMs: number;
  wildTtlMs: number;
}
