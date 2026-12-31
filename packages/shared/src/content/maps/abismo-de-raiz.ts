import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/** Abismo de Raíz: cueva profunda con salvajes de nivel alto. */
function buildCave(): TileChar[][] {
  const width = 38;
  const height = 22;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  rect(g, 0, 10, 38, 2, 'p');

  rect(g, 5, 2, 8, 5, ',');
  rect(g, 25, 2, 8, 5, ',');
  rect(g, 5, 14, 8, 5, ',');
  rect(g, 25, 14, 8, 5, ',');

  // Grandes pilares rocosos.
  rect(g, 16, 4, 2, 4, 'r');
  rect(g, 20, 15, 2, 4, 'r');
  for (const [x, y] of [
    [15, 10],
    [22, 10],
    [3, 4],
    [35, 18],
    [9, 12],
    [29, 11],
  ] as const) {
    decorate(g, x, y, 'K', ['.']);
  }

  // Pasillos verticales: norte a Caverna de Cristal y sur al Corazón.
  rect(g, 12, 0, 2, 11, 'p');
  rect(g, 28, 11, 2, 11, 'p');
  return g;
}

export const ABISMO_DE_RAIZ_MAP: GameMapDef = {
  id: 'abismo-de-raiz',
  name: 'Abismo de Raíz',
  kind: 'cave',
  subtitle: 'Cavernas profundas donde cada criatura es una amenaza',
  region: 'cavernas-de-raiz',
  theme: 'valle-verde',
  width: 38,
  height: 22,
  tiles: buildCave(),
  channels: 2,
  requiredLevel: 14,
  music: 'abyss',
  spawn: { x: 3, y: 10, dir: 'right' },
  exits: [
    { x: 0, y: 10, toMapId: 'caverna-de-cristal', toX: 31, toY: 9, toDir: 'left', requiredLevel: 1 },
    { x: 0, y: 11, toMapId: 'caverna-de-cristal', toX: 31, toY: 9, toDir: 'left', requiredLevel: 1 },
    { x: 37, y: 10, toMapId: 'corazon-del-abismo', toX: 2, toY: 12, toDir: 'right', requiredLevel: 25 },
    { x: 37, y: 11, toMapId: 'galeria-de-obsidiana', toX: 2, toY: 13, toDir: 'right', requiredLevel: 35 },
    { x: 12, y: 0, toMapId: 'caverna-de-cristal', toX: 12, toY: 18, toDir: 'down', requiredLevel: 1 },
    { x: 13, y: 0, toMapId: 'caverna-de-cristal', toX: 12, toY: 18, toDir: 'down', requiredLevel: 1 },
    { x: 28, y: 21, toMapId: 'corazon-del-abismo', toX: 29, toY: 1, toDir: 'down', requiredLevel: 25 },
    { x: 29, y: 21, toMapId: 'corazon-del-abismo', toX: 29, toY: 1, toDir: 'down', requiredLevel: 25 },
  ],
  npcs: [],
  nodes: [],
  encounterTable: [
    { speciesId: 'chispin', weight: 30, minLevel: 25, maxLevel: 40 },
    { speciesId: 'burbujin', weight: 30, minLevel: 25, maxLevel: 40 },
    { speciesId: 'espinillo', weight: 25, minLevel: 25, maxLevel: 40 },
    { speciesId: 'musgolin', weight: 15, minLevel: 25, maxLevel: 40 },
  ],
  maxWild: 16,
  spawnIntervalMs: 1400,
  wildTtlMs: 180_000,
};
