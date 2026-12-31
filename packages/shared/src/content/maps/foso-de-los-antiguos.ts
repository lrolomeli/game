import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/** Foso de los Antiguos: cazadero de élite con criaturas de nivel 165-210. */
function buildCave(): TileChar[][] {
  const width = 42;
  const height = 26;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  rect(g, 0, 13, 42, 2, 'p');

  rect(g, 4, 3, 8, 6, ',');
  rect(g, 30, 3, 8, 6, ',');
  rect(g, 4, 17, 8, 6, ',');
  rect(g, 30, 17, 8, 6, ',');

  rect(g, 16, 4, 3, 4, 'r');
  rect(g, 23, 18, 3, 4, 'r');
  for (const [x, y] of [
    [14, 13],
    [27, 13],
    [8, 11],
    [33, 11],
    [8, 16],
    [33, 16],
  ] as const) {
    decorate(g, x, y, 'K', ['.']);
  }

  // Pasillos verticales: norte al Trono y sur al Santuario del Vacío.
  rect(g, 26, 0, 2, 14, 'p');
  rect(g, 14, 14, 2, 12, 'p');
  return g;
}

export const FOSO_DE_LOS_ANTIGUOS_MAP: GameMapDef = {
  id: 'foso-de-los-antiguos',
  name: 'Foso de los Antiguos',
  kind: 'cave',
  subtitle: 'Abismo ancestral habitado por monstruos de nivel 165-210',
  region: 'abismo-profundo',
  theme: 'valle-verde',
  width: 42,
  height: 26,
  tiles: buildCave(),
  channels: 2,
  requiredLevel: 85,
  music: 'abyss',
  spawn: { x: 3, y: 13, dir: 'right' },
  exits: [
    { x: 0, y: 13, toMapId: 'trono-de-las-sombras', toX: 38, toY: 12, toDir: 'left', requiredLevel: 1 },
    { x: 0, y: 14, toMapId: 'trono-de-las-sombras', toX: 38, toY: 12, toDir: 'left', requiredLevel: 1 },
    { x: 41, y: 13, toMapId: 'santuario-del-vacio', toX: 2, toY: 13, toDir: 'right', requiredLevel: 130 },
    { x: 41, y: 14, toMapId: 'santuario-del-vacio', toX: 2, toY: 13, toDir: 'right', requiredLevel: 130 },
    { x: 26, y: 0, toMapId: 'trono-de-las-sombras', toX: 27, toY: 22, toDir: 'down', requiredLevel: 1 },
    { x: 27, y: 0, toMapId: 'trono-de-las-sombras', toX: 27, toY: 22, toDir: 'down', requiredLevel: 1 },
    { x: 14, y: 25, toMapId: 'santuario-del-vacio', toX: 14, toY: 1, toDir: 'down', requiredLevel: 130 },
    { x: 15, y: 25, toMapId: 'santuario-del-vacio', toX: 14, toY: 1, toDir: 'down', requiredLevel: 130 },
  ],
  npcs: [],
  nodes: [],
  encounterTable: [
    { speciesId: 'chispin', weight: 30, minLevel: 165, maxLevel: 210 },
    { speciesId: 'burbujin', weight: 25, minLevel: 165, maxLevel: 210 },
    { speciesId: 'espinillo', weight: 25, minLevel: 165, maxLevel: 210 },
    { speciesId: 'musgolin', weight: 20, minLevel: 165, maxLevel: 210 },
  ],
  maxWild: 20,
  spawnIntervalMs: 900,
  wildTtlMs: 240_000,
};
