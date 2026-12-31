import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/** Galería de Obsidiana: primera zona de élite tras el Corazón del Abismo. */
function buildCave(): TileChar[][] {
  const width = 40;
  const height = 24;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  rect(g, 0, 12, 40, 2, 'p');

  rect(g, 4, 3, 7, 5, ',');
  rect(g, 28, 3, 8, 5, ',');
  rect(g, 4, 16, 7, 5, ',');
  rect(g, 28, 16, 8, 5, ',');

  rect(g, 15, 5, 2, 4, 'r');
  rect(g, 23, 15, 2, 4, 'r');
  for (const [x, y] of [
    [16, 13],
    [23, 10],
    [9, 12],
    [31, 12],
    [4, 16],
    [35, 5],
  ] as const) {
    decorate(g, x, y, 'K', ['.']);
  }

  // Pasillos verticales: norte al Corazón y sur al Trono de las Sombras.
  rect(g, 10, 0, 2, 13, 'p');
  rect(g, 12, 13, 2, 11, 'p');
  return g;
}

export const GALERIA_DE_OBSIDIANA_MAP: GameMapDef = {
  id: 'galeria-de-obsidiana',
  name: 'Galería de Obsidiana',
  kind: 'cave',
  subtitle: 'Cavernas de roca negra con bestias de nivel 85-115',
  region: 'abismo-profundo',
  theme: 'valle-verde',
  width: 40,
  height: 24,
  tiles: buildCave(),
  channels: 2,
  requiredLevel: 35,
  music: 'abyss',
  spawn: { x: 3, y: 12, dir: 'right' },
  exits: [
    { x: 0, y: 12, toMapId: 'corazon-del-abismo', toX: 38, toY: 12, toDir: 'left', requiredLevel: 1 },
    { x: 0, y: 13, toMapId: 'abismo-de-raiz', toX: 36, toY: 10, toDir: 'left', requiredLevel: 14 },
    { x: 39, y: 12, toMapId: 'trono-de-las-sombras', toX: 2, toY: 12, toDir: 'right', requiredLevel: 55 },
    { x: 39, y: 13, toMapId: 'trono-de-las-sombras', toX: 2, toY: 12, toDir: 'right', requiredLevel: 55 },
    { x: 10, y: 0, toMapId: 'corazon-del-abismo', toX: 11, toY: 22, toDir: 'down', requiredLevel: 1 },
    { x: 11, y: 0, toMapId: 'corazon-del-abismo', toX: 11, toY: 22, toDir: 'down', requiredLevel: 1 },
    { x: 12, y: 23, toMapId: 'trono-de-las-sombras', toX: 13, toY: 1, toDir: 'down', requiredLevel: 55 },
    { x: 13, y: 23, toMapId: 'trono-de-las-sombras', toX: 13, toY: 1, toDir: 'down', requiredLevel: 55 },
  ],
  npcs: [],
  nodes: [],
  encounterTable: [
    { speciesId: 'chispin', weight: 30, minLevel: 85, maxLevel: 115 },
    { speciesId: 'burbujin', weight: 30, minLevel: 85, maxLevel: 115 },
    { speciesId: 'espinillo', weight: 25, minLevel: 85, maxLevel: 115 },
    { speciesId: 'brasita', weight: 15, minLevel: 85, maxLevel: 115 },
  ],
  maxWild: 18,
  spawnIntervalMs: 1150,
  wildTtlMs: 240_000,
};
