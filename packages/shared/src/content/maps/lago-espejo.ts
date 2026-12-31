import type { TilePos } from '../../types';
import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

function buildLake(): TileChar[][] {
  const width = 40;
  const height = 24;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  // Camino de entrada oeste y salida este hacia las cavernas.
  rect(g, 0, 12, 40, 2, 'p');

  // Lago: orilla de arena, agua, dos puentes de madera.
  rect(g, 12, 14, 18, 9, 's');
  rect(g, 13, 15, 16, 7, 'w');
  rect(g, 20, 14, 2, 9, 'P');
  rect(g, 12, 18, 18, 2, 'P');

  // Hierba alta.
  rect(g, 4, 3, 7, 5, ',');
  rect(g, 29, 3, 8, 5, ',');
  rect(g, 5, 16, 5, 4, ',');
  rect(g, 31, 16, 6, 5, ',');

  // Arboledas.
  rect(g, 2, 2, 2, 3, 'T');
  rect(g, 37, 2, 2, 3, 'T');
  rect(g, 2, 19, 2, 3, 'T');
  rect(g, 37, 19, 2, 3, 'T');

  // Cristales.
  for (const [x, y] of [
    [15, 5],
    [24, 6],
    [16, 10],
    [25, 10],
    [3, 14],
    [36, 14],
    [11, 16],
    [30, 16],
  ] as const) {
    decorate(g, x, y, 'K', ['.']);
  }

  // Juncos en el borde de la arena.
  for (const [x, y] of [
    [12, 17],
    [29, 17],
    [12, 21],
    [29, 21],
  ] as const) {
    decorate(g, x, y, 'j', ['s']);
  }

  const flowers: TilePos[] = [
    { x: 4, y: 10 },
    { x: 11, y: 10 },
    { x: 31, y: 10 },
    { x: 36, y: 11 },
    { x: 8, y: 14 },
    { x: 33, y: 14 },
    { x: 10, y: 22 },
    { x: 33, y: 22 },
  ];
  for (const f of flowers) decorate(g, f.x, f.y, 'f', ['.']);

  // Pasillo vertical que cruza el mapa de norte a sur (Bosque ↔ Caverna).
  rect(g, 7, 0, 2, 24, 'p');
  return g;
}

export const LAGO_ESPEJO_MAP: GameMapDef = {
  id: 'lago-espejo',
    name: 'Lago Espejo',
    kind: 'lake',
    subtitle: 'Puentes de madera, cristales y salvajes de nivel alto',
  region: 'valle-de-raiz',
  theme: 'valle-verde',
    width: 40,
    height: 24,
    tiles: buildLake(),
    channels: 2,
    requiredLevel: 3,
    music: 'lake',
    spawn: { x: 3, y: 12, dir: 'right' },
    exits: [
      { x: 0, y: 12, toMapId: 'bosque-de-musgo', toX: 35, toY: 12, toDir: 'left', requiredLevel: 1 },
      { x: 0, y: 13, toMapId: 'bosque-de-musgo', toX: 35, toY: 12, toDir: 'left', requiredLevel: 1 },
      { x: 39, y: 12, toMapId: 'caverna-de-musgo', toX: 2, toY: 10, toDir: 'right', requiredLevel: 4 },
      { x: 39, y: 13, toMapId: 'corazon-del-abismo', toX: 2, toY: 13, toDir: 'right', requiredLevel: 25 },
      { x: 7, y: 0, toMapId: 'bosque-de-musgo', toX: 7, toY: 22, toDir: 'down', requiredLevel: 1 },
      { x: 8, y: 0, toMapId: 'bosque-de-musgo', toX: 7, toY: 22, toDir: 'down', requiredLevel: 1 },
      { x: 7, y: 23, toMapId: 'caverna-de-musgo', toX: 3, toY: 1, toDir: 'down', requiredLevel: 4 },
      { x: 8, y: 23, toMapId: 'caverna-de-musgo', toX: 3, toY: 1, toDir: 'down', requiredLevel: 4 },
    ],
    npcs: [
      { id: 'forja-lago', name: 'Forjador Bruno', kind: 'forge', x: 15, y: 11, sprite: 'npc_smith_lake' },
    ],
    nodes: [
      { id: 'baya-l1', x: 5, y: 11 },
      { id: 'baya-l2', x: 11, y: 14 },
      { id: 'baya-l3', x: 23, y: 11 },
      { id: 'baya-l4', x: 30, y: 14 },
      { id: 'baya-l5', x: 34, y: 15 },
    ],
    encounterTable: [
      { speciesId: 'burbujin', weight: 40, minLevel: 8, maxLevel: 14 },
      { speciesId: 'chispin', weight: 35, minLevel: 8, maxLevel: 14 },
      { speciesId: 'brasita', weight: 15, minLevel: 8, maxLevel: 14 },
      { speciesId: 'charquito', weight: 10, minLevel: 8, maxLevel: 14 },
    ],
    maxWild: 14,
    spawnIntervalMs: 1800,
    wildTtlMs: 180_000,
};
