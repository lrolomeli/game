import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/** Caverna de Cristal: segunda cueva, salvajes más fuertes y gran densidad. */
function buildCave(): TileChar[][] {
  const width = 34;
  const height = 20;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  // Pasillo central.
  rect(g, 0, 9, 34, 2, 'p');

  // Praderas de cristal (apariciones).
  rect(g, 4, 2, 6, 4, ',');
  rect(g, 24, 2, 6, 4, ',');
  rect(g, 4, 13, 6, 4, ',');
  rect(g, 24, 13, 6, 4, ',');

  // Cristales y rocas.
  decorate(g, 16, 4, 'K', ['.']);
  decorate(g, 17, 15, 'K', ['.']);
  decorate(g, 11, 6, 'r', ['.']);
  decorate(g, 23, 12, 'r', ['.']);
  decorate(g, 2, 3, 'K', ['.']);
  decorate(g, 31, 16, 'K', ['.']);

  // Pasillos verticales: norte a Caverna de Musgo y sur al Abismo.
  rect(g, 29, 0, 2, 10, 'p');
  rect(g, 12, 10, 2, 10, 'p');
  return g;
}

export const CAVERNA_DE_CRISTAL_MAP: GameMapDef = {
  id: 'caverna-de-cristal',
  name: 'Caverna de Cristal',
  kind: 'cave',
  subtitle: 'Galerías relucientes llenas de criaturas salvajes y mayor botín',
  region: 'cavernas-de-raiz',
  theme: 'valle-verde',
  width: 34,
  height: 20,
  tiles: buildCave(),
  channels: 2,
  requiredLevel: 8,
  music: 'cavern',
  spawn: { x: 2, y: 9, dir: 'right' },
  exits: [
    { x: 0, y: 9, toMapId: 'caverna-de-musgo', toX: 33, toY: 10, toDir: 'left', requiredLevel: 1 },
    { x: 0, y: 10, toMapId: 'caverna-de-musgo', toX: 33, toY: 10, toDir: 'left', requiredLevel: 1 },
    { x: 33, y: 9, toMapId: 'abismo-de-raiz', toX: 2, toY: 10, toDir: 'right', requiredLevel: 14 },
    { x: 33, y: 10, toMapId: 'abismo-de-raiz', toX: 2, toY: 10, toDir: 'right', requiredLevel: 14 },
    { x: 29, y: 0, toMapId: 'caverna-de-musgo', toX: 30, toY: 20, toDir: 'down', requiredLevel: 1 },
    { x: 30, y: 0, toMapId: 'caverna-de-musgo', toX: 30, toY: 20, toDir: 'down', requiredLevel: 1 },
    { x: 12, y: 19, toMapId: 'abismo-de-raiz', toX: 13, toY: 1, toDir: 'down', requiredLevel: 14 },
    { x: 13, y: 19, toMapId: 'abismo-de-raiz', toX: 13, toY: 1, toDir: 'down', requiredLevel: 14 },
  ],
  npcs: [],
  nodes: [],
  encounterTable: [
    { speciesId: 'espinillo', weight: 30, minLevel: 14, maxLevel: 24 },
    { speciesId: 'chispin', weight: 30, minLevel: 14, maxLevel: 24 },
    { speciesId: 'burbujin', weight: 25, minLevel: 14, maxLevel: 24 },
    { speciesId: 'musgolin', weight: 15, minLevel: 14, maxLevel: 24 },
  ],
  maxWild: 14,
  spawnIntervalMs: 1600,
  wildTtlMs: 180_000,
};
