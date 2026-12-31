import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/** Corazón del Abismo: la cueva más profunda, el mejor lugar para subir hasta nivel 255. */
function buildCave(): TileChar[][] {
  const width = 40;
  const height = 24;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  rect(g, 0, 12, 40, 2, 'p');

  rect(g, 5, 3, 8, 5, ',');
  rect(g, 27, 3, 8, 5, ',');
  rect(g, 5, 16, 8, 5, ',');
  rect(g, 27, 16, 8, 5, ',');

  rect(g, 15, 5, 2, 4, 'r');
  rect(g, 23, 15, 2, 4, 'r');
  for (const [x, y] of [
    [16, 13],
    [23, 10],
    [9, 11],
    [30, 12],
    [4, 16],
    [35, 5],
  ] as const) {
    decorate(g, x, y, 'K', ['.']);
  }

  // Pasillos verticales: norte al Abismo y sur a la Galería de Obsidiana.
  rect(g, 28, 0, 2, 13, 'p');
  rect(g, 10, 13, 2, 11, 'p');
  // Pequeño desvío lateral para el portal de regreso a Villa Raíz.
  rect(g, 4, 10, 1, 3, 'p');
  return g;
}

export const CORAZON_DEL_ABISMO_MAP: GameMapDef = {
  id: 'corazon-del-abismo',
  name: 'Corazón del Abismo',
  kind: 'cave',
  subtitle: 'El fondo de las cavernas: salvajes enormes y experiencia abundante',
  region: 'cavernas-de-raiz',
  theme: 'valle-verde',
  width: 40,
  height: 24,
  tiles: buildCave(),
  channels: 2,
  requiredLevel: 25,
  music: 'abyss',
  spawn: { x: 3, y: 12, dir: 'right' },
  exits: [
    { x: 0, y: 12, toMapId: 'abismo-de-raiz', toX: 36, toY: 10, toDir: 'left', requiredLevel: 1 },
    { x: 0, y: 13, toMapId: 'abismo-de-raiz', toX: 36, toY: 10, toDir: 'left', requiredLevel: 1 },
    { x: 39, y: 12, toMapId: 'galeria-de-obsidiana', toX: 2, toY: 12, toDir: 'right', requiredLevel: 35 },
    { x: 39, y: 13, toMapId: 'lago-espejo', toX: 38, toY: 13, toDir: 'left', requiredLevel: 3 },
    { x: 28, y: 0, toMapId: 'abismo-de-raiz', toX: 28, toY: 20, toDir: 'down', requiredLevel: 1 },
    { x: 29, y: 0, toMapId: 'abismo-de-raiz', toX: 28, toY: 20, toDir: 'down', requiredLevel: 1 },
    { x: 10, y: 23, toMapId: 'galeria-de-obsidiana', toX: 11, toY: 1, toDir: 'down', requiredLevel: 35 },
    { x: 11, y: 23, toMapId: 'galeria-de-obsidiana', toX: 11, toY: 1, toDir: 'down', requiredLevel: 35 },
    { x: 4, y: 10, toMapId: 'villa-raiz', toX: 10, toY: 1, toDir: 'down', requiredLevel: 1 },
  ],
  npcs: [],
  nodes: [],
  encounterTable: [
    { speciesId: 'chispin', weight: 30, minLevel: 45, maxLevel: 80 },
    { speciesId: 'burbujin', weight: 30, minLevel: 45, maxLevel: 80 },
    { speciesId: 'espinillo', weight: 25, minLevel: 45, maxLevel: 80 },
    { speciesId: 'brasita', weight: 15, minLevel: 45, maxLevel: 80 },
  ],
  maxWild: 18,
  spawnIntervalMs: 1200,
  wildTtlMs: 180_000,
};
