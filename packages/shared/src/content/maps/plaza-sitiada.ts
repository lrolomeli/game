import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/**
 * Arena instanciada para la mazmorra «Defensa de Villa Raíz»: una plaza
 * amurallada con un cristal-altar en el centro (tile `K`, no transitable) al
 * que llegan los enemigos desde las dos puertas laterales.
 */
function buildSiegePlaza(): TileChar[][] {
  const width = 24;
  const height = 18;
  const grid = makeGrid(width, height, '.');
  border(grid, 'T');

  // Plaza central de adoquines y caminos de entrada desde ambos lados.
  rect(grid, 7, 4, 10, 10, 'c');
  rect(grid, 1, 8, 22, 2, 'p');
  rect(grid, 11, 1, 2, 16, 'p');

  // Esquinas con arboledas y rocas decorativas (fuera de las rutas).
  rect(grid, 2, 2, 3, 3, 'T');
  rect(grid, 19, 2, 3, 3, 'T');
  rect(grid, 2, 13, 3, 3, 'T');
  rect(grid, 19, 13, 3, 3, 'T');
  decorate(grid, 6, 6, 'r', ['.']);
  decorate(grid, 17, 6, 'r', ['.']);
  decorate(grid, 6, 11, 'r', ['.']);
  decorate(grid, 17, 11, 'r', ['.']);
  for (const [x, y] of [
    [5, 5],
    [18, 5],
    [5, 12],
    [18, 12],
    [9, 15],
    [14, 2],
    [9, 2],
    [14, 15],
  ] as const) {
    decorate(grid, x, y, 'f', ['.']);
  }

  // El altar que se defiende (cristal en el centro de la plaza).
  grid[8][11] = 'K';
  return grid;
}

export const PLAZA_SITIADA_MAP: GameMapDef = {
  id: 'plaza-sitiada',
  name: 'Plaza Sitiada',
  kind: 'dungeon',
  subtitle: 'Defiende el cristal de Villa Raíz de las oleadas salvajes',
  region: 'valle-de-raiz',
  theme: 'valle-verde',
  instanceOnly: true,
  width: 24,
  height: 18,
  tiles: buildSiegePlaza(),
  channels: 1,
  requiredLevel: 2,
  music: 'town',
  spawn: { x: 11, y: 12, dir: 'up' },
  exits: [],
  npcs: [],
  nodes: [],
  encounterTable: [],
  maxWild: 0,
  spawnIntervalMs: 0,
  wildTtlMs: 0,
};
