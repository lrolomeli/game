import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/** Ruinas de Ámbar: laberinto de muros rotos y criaturas de nivel alto. */
function buildRuins(): TileChar[][] {
  const width = 34;
  const height = 22;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  // Pasillo principal y cruce central.
  rect(g, 0, 10, 34, 2, 'p');
  rect(g, 16, 0, 2, 22, 'p');

  // Salas y muros derruidos (sin bloquear los pasillos).
  rect(g, 4, 3, 8, 1, 'H');
  rect(g, 4, 3, 1, 5, 'H');
  rect(g, 23, 3, 7, 1, 'H');
  rect(g, 29, 3, 1, 5, 'H');
  rect(g, 4, 18, 8, 1, 'H');
  rect(g, 4, 14, 1, 5, 'H');
  rect(g, 23, 18, 7, 1, 'H');
  rect(g, 29, 14, 1, 5, 'H');

  // Charcas y cristales.
  rect(g, 6, 6, 5, 3, 'w');
  rect(g, 24, 6, 5, 3, 'w');
  for (const [x, y] of [
    [13, 4],
    [22, 4],
    [13, 18],
    [22, 18],
    [8, 12],
    [27, 12],
  ] as const) {
    decorate(g, x, y, 'K', ['.']);
  }
  for (const [x, y] of [
    [11, 8],
    [21, 8],
    [11, 14],
    [21, 14],
  ] as const) {
    decorate(g, x, y, 'r', ['.']);
  }
  // Hierba alta donde acechan las criaturas.
  rect(g, 6, 13, 4, 3, ',');
  rect(g, 19, 13, 4, 3, ',');
  rect(g, 25, 13, 4, 3, ',');
  return g;
}

export const RUINAS_AMBAR_MAP: GameMapDef = {
  id: 'ruinas-ambar',
  name: 'Ruinas de Ámbar',
  kind: 'cave',
  subtitle: 'Muros antiguos, agua estancada y bestias de nivel 14-24',
  region: 'costa-ambar',
  theme: 'costa-ambar',
  width: 34,
  height: 22,
  tiles: buildRuins(),
  channels: 2,
  requiredLevel: 8,
  music: 'ruins',
  spawn: { x: 4, y: 10, dir: 'right' },
  exits: [
    { x: 0, y: 10, toMapId: 'ciudad-ambar', toX: 28, toY: 9, toDir: 'down', requiredLevel: 1 },
    { x: 0, y: 11, toMapId: 'ciudad-ambar', toX: 28, toY: 9, toDir: 'down', requiredLevel: 1 },
    { x: 33, y: 10, toMapId: 'pantano-ambar', toX: 32, toY: 12, toDir: 'left', requiredLevel: 4 },
    { x: 33, y: 11, toMapId: 'pantano-ambar', toX: 32, toY: 12, toDir: 'left', requiredLevel: 4 },
  ],
  npcs: [],
  nodes: [],
  encounterTable: [
    { speciesId: 'espinillo', weight: 30, minLevel: 14, maxLevel: 24 },
    { speciesId: 'chispin', weight: 30, minLevel: 14, maxLevel: 24 },
    { speciesId: 'burbujin', weight: 25, minLevel: 14, maxLevel: 24 },
    { speciesId: 'musgolin', weight: 15, minLevel: 14, maxLevel: 24 },
  ],
  maxWild: 16,
  spawnIntervalMs: 1600,
  wildTtlMs: 180_000,
};
