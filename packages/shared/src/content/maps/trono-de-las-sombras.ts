import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/** Trono de las Sombras: criaturas de nivel 120-160. */
function buildCave(): TileChar[][] {
  const width = 40;
  const height = 24;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  rect(g, 0, 12, 40, 2, 'p');

  rect(g, 4, 3, 7, 5, ',');
  rect(g, 29, 3, 7, 5, ',');
  rect(g, 4, 16, 7, 5, ',');
  rect(g, 29, 16, 7, 5, ',');

  rect(g, 18, 3, 4, 3, 'r');
  rect(g, 18, 18, 4, 3, 'r');
  for (const [x, y] of [
    [13, 12],
    [26, 12],
    [7, 10],
    [32, 10],
    [7, 15],
    [32, 15],
  ] as const) {
    decorate(g, x, y, 'K', ['.']);
  }

  // Pasillos verticales: norte a la Galería y sur al Foso de los Antiguos.
  rect(g, 12, 0, 2, 13, 'p');
  rect(g, 26, 13, 2, 11, 'p');
  return g;
}

export const TRONO_DE_LAS_SOMBRAS_MAP: GameMapDef = {
  id: 'trono-de-las-sombras',
  name: 'Trono de las Sombras',
  kind: 'cave',
  subtitle: 'Un salón tenebroso donde acechan bestias de nivel 120-160',
  region: 'abismo-profundo',
  theme: 'valle-verde',
  width: 40,
  height: 24,
  tiles: buildCave(),
  channels: 2,
  requiredLevel: 55,
  music: 'sanctum',
  spawn: { x: 3, y: 12, dir: 'right' },
  exits: [
    { x: 0, y: 12, toMapId: 'galeria-de-obsidiana', toX: 38, toY: 12, toDir: 'left', requiredLevel: 1 },
    { x: 0, y: 13, toMapId: 'galeria-de-obsidiana', toX: 38, toY: 12, toDir: 'left', requiredLevel: 1 },
    { x: 39, y: 12, toMapId: 'foso-de-los-antiguos', toX: 2, toY: 13, toDir: 'right', requiredLevel: 85 },
    { x: 39, y: 13, toMapId: 'foso-de-los-antiguos', toX: 2, toY: 13, toDir: 'right', requiredLevel: 85 },
    { x: 12, y: 0, toMapId: 'galeria-de-obsidiana', toX: 13, toY: 22, toDir: 'down', requiredLevel: 1 },
    { x: 13, y: 0, toMapId: 'galeria-de-obsidiana', toX: 13, toY: 22, toDir: 'down', requiredLevel: 1 },
    { x: 26, y: 23, toMapId: 'foso-de-los-antiguos', toX: 26, toY: 1, toDir: 'down', requiredLevel: 85 },
    { x: 27, y: 23, toMapId: 'foso-de-los-antiguos', toX: 26, toY: 1, toDir: 'down', requiredLevel: 85 },
  ],
  npcs: [],
  nodes: [],
  encounterTable: [
    { speciesId: 'chispin', weight: 30, minLevel: 120, maxLevel: 160 },
    { speciesId: 'burbujin', weight: 25, minLevel: 120, maxLevel: 160 },
    { speciesId: 'espinillo', weight: 25, minLevel: 120, maxLevel: 160 },
    { speciesId: 'musgolin', weight: 20, minLevel: 120, maxLevel: 160 },
  ],
  maxWild: 20,
  spawnIntervalMs: 1000,
  wildTtlMs: 240_000,
};
