import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/** Pantano de Ámbar: charcas, pasarelas y criaturas de nivel medio. */
function buildSwamp(): TileChar[][] {
  const width = 36;
  const height = 24;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  // Charcas con orillas de arena.
  rect(g, 4, 3, 8, 5, 's');
  rect(g, 5, 4, 6, 3, 'w');
  rect(g, 22, 3, 9, 5, 's');
  rect(g, 23, 4, 7, 3, 'w');
  rect(g, 6, 16, 9, 5, 's');
  rect(g, 7, 17, 7, 3, 'w');
  rect(g, 23, 16, 8, 5, 's');
  rect(g, 24, 17, 6, 3, 'w');

  // Caminos y pasarela central.
  rect(g, 0, 12, 36, 2, 'p');
  rect(g, 18, 0, 2, 24, 'p');
  rect(g, 18, 4, 2, 4, 'P');

  // Zones de hierba alta para las criaturas.
  rect(g, 13, 4, 4, 3, ',');
  rect(g, 20, 8, 3, 3, ',');
  rect(g, 1, 15, 4, 4, ',');
  rect(g, 31, 13, 3, 4, ',');

  // Árboles, juncos y flores.
  rect(g, 2, 2, 2, 3, 'T');
  rect(g, 32, 2, 2, 3, 'T');
  rect(g, 2, 19, 2, 3, 'T');
  rect(g, 32, 19, 2, 3, 'T');
  for (const [x, y] of [
    [4, 4],
    [30, 4],
    [6, 17],
    [30, 17],
  ] as const) {
    decorate(g, x, y, 'j', ['s']);
  }
  for (const [x, y] of [
    [16, 8],
    [20, 16],
    [10, 11],
    [26, 13],
  ] as const) {
    decorate(g, x, y, 'f', ['.']);
  }
  return g;
}

export const PANTANO_AMBAR_MAP: GameMapDef = {
  id: 'pantano-ambar',
  name: 'Pantano de Ámbar',
  kind: 'forest',
  subtitle: 'Charcas turquesa, pasarelas de madera y fauna distinta',
  region: 'costa-ambar',
  theme: 'costa-ambar',
  width: 36,
  height: 24,
  tiles: buildSwamp(),
  channels: 2,
  requiredLevel: 4,
  music: 'route',
  spawn: { x: 4, y: 12, dir: 'right' },
  exits: [
    { x: 0, y: 12, toMapId: 'ciudad-ambar', toX: 15, toY: 4, toDir: 'down', requiredLevel: 1 },
    { x: 0, y: 13, toMapId: 'ciudad-ambar', toX: 15, toY: 4, toDir: 'down', requiredLevel: 1 },
    { x: 35, y: 12, toMapId: 'ruinas-ambar', toX: 29, toY: 10, toDir: 'right', requiredLevel: 8 },
    { x: 35, y: 13, toMapId: 'ruinas-ambar', toX: 29, toY: 10, toDir: 'right', requiredLevel: 8 },
  ],
  npcs: [],
  nodes: [
    { id: 'ambar-baya-1', x: 15, y: 8 },
    { id: 'ambar-baya-2', x: 25, y: 10 },
    { id: 'ambar-baya-3', x: 16, y: 20 },
  ],
  encounterTable: [
    { speciesId: 'musgolin', weight: 30, minLevel: 6, maxLevel: 12 },
    { speciesId: 'charquito', weight: 30, minLevel: 6, maxLevel: 12 },
    { speciesId: 'burbujin', weight: 25, minLevel: 6, maxLevel: 12 },
    { speciesId: 'hojaverde', weight: 15, minLevel: 6, maxLevel: 12 },
  ],
  maxWild: 14,
  spawnIntervalMs: 2000,
  wildTtlMs: 180_000,
};
