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
  // Suelo de musgo oscuro y muros de roca: una caverna, no una plaza alegre.
  const grid = makeGrid(width, height, 'm');
  border(grid, 'T');

  // Foso de lava alrededor de la arena (los pasillos lo cruzan como puentes).
  rect(grid, 1, 1, 22, 1, 'w');
  rect(grid, 1, 16, 22, 1, 'w');
  rect(grid, 1, 2, 1, 14, 'w');
  rect(grid, 22, 2, 1, 14, 'w');

  // Arena central de piedra infernal y pasillos de entrada desde ambos lados.
  rect(grid, 7, 4, 10, 10, 'c');
  rect(grid, 1, 8, 22, 2, 'p');
  rect(grid, 11, 1, 2, 16, 'p');

  // Esquinas con muros de roca y rocas decorativas.
  rect(grid, 2, 2, 3, 3, 'T');
  rect(grid, 19, 2, 3, 3, 'T');
  rect(grid, 2, 13, 3, 3, 'T');
  rect(grid, 19, 13, 3, 3, 'T');
  decorate(grid, 6, 6, 'r', ['m']);
  decorate(grid, 17, 6, 'r', ['m']);
  decorate(grid, 6, 11, 'r', ['m']);
  decorate(grid, 17, 11, 'r', ['m']);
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
    decorate(grid, x, y, 'K', ['m']);
  }

  // El altar que se defiende (cristal en el centro de la caverna).
  grid[8][11] = 'K';
  return grid;
}

export const PLAZA_SITIADA_MAP: GameMapDef = {
  id: 'plaza-sitiada',
  name: 'El Infierno de Raíz',
  kind: 'dungeon',
  subtitle: 'Lava, fuego y oscuridad: defiende el cristal de las oleadas infernales',
  region: 'valle-de-raiz',
  theme: 'dungeon-infierno',
  instanceOnly: true,
  width: 24,
  height: 18,
  tiles: buildSiegePlaza(),
  channels: 1,
  requiredLevel: 2,
  music: 'dungeon',
  spawn: { x: 11, y: 12, dir: 'up' },
  exits: [],
  npcs: [{ id: 'salida-plaza-sitiada', name: 'Guía de Salida', kind: 'dungeon-exit', x: 12, y: 12, sprite: 'npc_hermit' }],
  nodes: [],
  encounterTable: [],
  maxWild: 0,
  spawnIntervalMs: 0,
  wildTtlMs: 0,
};
