import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/** Caverna de Musgo: primera cueva, salvajes de nivel medio y muchos spawns. */
function buildCave(): TileChar[][] {
  const width = 36;
  const height = 22;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  // Pasillo principal que cruza la cueva de oeste a este.
  rect(g, 0, 10, 36, 2, 'p');

  // Zonas de hierba alta (puntos de aparición).
  rect(g, 5, 2, 7, 5, ',');
  rect(g, 23, 2, 8, 5, ',');
  rect(g, 5, 14, 7, 5, ',');
  rect(g, 23, 14, 8, 5, ',');

  // Pilares de roca y cristales decorativos.
  rect(g, 14, 5, 2, 2, 'r');
  rect(g, 20, 15, 2, 2, 'r');
  for (const [x, y] of [
    [15, 8],
    [19, 3],
    [20, 18],
    [3, 7],
    [32, 15],
  ] as const) {
    decorate(g, x, y, 'K', ['.']);
  }

  // Pasillos verticales: norte al Lago, sur a la Caverna de Cristal.
  rect(g, 2, 0, 2, 11, 'p');
  rect(g, 30, 11, 2, 11, 'p');
  return g;
}

export const CAVERNA_DE_MUSGO_MAP: GameMapDef = {
  id: 'caverna-de-musgo',
  name: 'Caverna de Musgo',
  kind: 'cave',
  subtitle: 'Cuevas húmedas con salvajes que no dudarán en atacar',
  region: 'cavernas-de-raiz',
  theme: 'valle-verde',
  width: 36,
  height: 22,
  tiles: buildCave(),
  channels: 2,
  requiredLevel: 4,
  music: 'cavern',
  spawn: { x: 3, y: 10, dir: 'right' },
  exits: [
    { x: 0, y: 10, toMapId: 'lago-espejo', toX: 38, toY: 12, toDir: 'left', requiredLevel: 1 },
    { x: 0, y: 11, toMapId: 'lago-espejo', toX: 38, toY: 12, toDir: 'left', requiredLevel: 1 },
    { x: 35, y: 10, toMapId: 'caverna-de-cristal', toX: 2, toY: 9, toDir: 'right', requiredLevel: 8 },
    { x: 35, y: 11, toMapId: 'caverna-de-cristal', toX: 2, toY: 9, toDir: 'right', requiredLevel: 8 },
    { x: 2, y: 0, toMapId: 'lago-espejo', toX: 7, toY: 22, toDir: 'down', requiredLevel: 1 },
    { x: 3, y: 0, toMapId: 'lago-espejo', toX: 7, toY: 22, toDir: 'down', requiredLevel: 1 },
    { x: 30, y: 21, toMapId: 'caverna-de-cristal', toX: 30, toY: 1, toDir: 'down', requiredLevel: 8 },
    { x: 31, y: 21, toMapId: 'caverna-de-cristal', toX: 30, toY: 1, toDir: 'down', requiredLevel: 8 },
  ],
  npcs: [],
  nodes: [],
  encounterTable: [
    { speciesId: 'musgolin', weight: 30, minLevel: 6, maxLevel: 12 },
    { speciesId: 'espinillo', weight: 30, minLevel: 6, maxLevel: 12 },
    { speciesId: 'hojaverde', weight: 20, minLevel: 6, maxLevel: 12 },
    { speciesId: 'charquito', weight: 20, minLevel: 6, maxLevel: 12 },
  ],
  maxWild: 12,
  spawnIntervalMs: 1800,
  wildTtlMs: 180_000,
};
