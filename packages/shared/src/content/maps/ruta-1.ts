import type { TilePos } from '../../types';
import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

function buildRoute(): TileChar[][] {
  const width = 40;
  const height = 24;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  // Entrada oeste, camino principal y salida este hacia el bosque.
  rect(g, 0, 12, 40, 2, 'p');

  // Camino norte y claro.
  rect(g, 19, 5, 2, 8, 'p');
  rect(g, 17, 4, 6, 2, 'p');

  // Zonas de hierba alta.
  rect(g, 6, 3, 6, 4, ',');
  rect(g, 26, 3, 7, 5, ',');
  rect(g, 7, 16, 6, 5, ',');
  rect(g, 25, 16, 7, 5, ',');

  // Estanque con orilla de arena.
  rect(g, 13, 15, 6, 6, 's');
  rect(g, 14, 16, 4, 4, 'w');

  // Arboledas.
  rect(g, 2, 3, 3, 3, 'T');
  rect(g, 14, 2, 2, 2, 'T');
  rect(g, 34, 2, 4, 4, 'T');
  rect(g, 34, 8, 4, 3, 'T');
  rect(g, 2, 17, 3, 4, 'T');
  rect(g, 34, 16, 4, 5, 'T');

  // Rocas y vallas decorativas.
  for (const [x, y] of [
    [5, 14],
    [32, 11],
    [22, 15],
    [15, 10],
  ] as const) {
    decorate(g, x, y, 'r', ['.']);
  }
  for (const [x, y] of [
    [10, 11],
    [11, 11],
    [28, 11],
    [29, 11],
  ] as const) {
    decorate(g, x, y, 'F', ['.']);
  }

  const flowers: TilePos[] = [
    { x: 1, y: 10 },
    { x: 2, y: 14 },
    { x: 12, y: 10 },
    { x: 17, y: 11 },
    { x: 23, y: 10 },
    { x: 24, y: 9 },
    { x: 33, y: 6 },
    { x: 33, y: 7 },
    { x: 13, y: 14 },
    { x: 19, y: 14 },
    { x: 22, y: 16 },
    { x: 23, y: 20 },
    { x: 1, y: 14 },
    { x: 33, y: 14 },
    { x: 5, y: 15 },
    { x: 15, y: 14 },
  ];
  for (const f of flowers) decorate(g, f.x, f.y, 'f', ['.']);

  // Camino vertical sur hacia el Bosque de Musgo.
  rect(g, 19, 13, 2, 11, 'p');
  // Desvío norte hacia la Costa Ámbar (Ciudad Ámbar).
  rect(g, 30, 0, 2, 12, 'p');
  return g;
}

export const RUTA_1_MAP: GameMapDef = {
  id: 'ruta-1',
    name: 'Ruta 1',
    kind: 'route',
    subtitle: 'Hierba alta, bayas y criaturas salvajes',
  region: 'valle-de-raiz',
  theme: 'valle-verde',
    width: 40,
    height: 24,
    tiles: buildRoute(),
    channels: 2,
    requiredLevel: 1,
    music: 'route',
    spawn: { x: 4, y: 12, dir: 'right' },
    exits: [
      { x: 0, y: 12, toMapId: 'villa-raiz', toX: 27, toY: 9, toDir: 'left', requiredLevel: 1 },
      { x: 0, y: 13, toMapId: 'villa-raiz', toX: 27, toY: 9, toDir: 'left', requiredLevel: 1 },
      { x: 39, y: 12, toMapId: 'bosque-de-musgo', toX: 3, toY: 12, toDir: 'right', requiredLevel: 2 },
      { x: 39, y: 13, toMapId: 'bosque-de-musgo', toX: 3, toY: 12, toDir: 'right', requiredLevel: 2 },
      { x: 22, y: 4, toMapId: 'claro-tranquilo', toX: 2, toY: 9, toDir: 'right', requiredLevel: 1 },
      { x: 19, y: 23, toMapId: 'bosque-de-musgo', toX: 18, toY: 1, toDir: 'up', requiredLevel: 2 },
      { x: 20, y: 23, toMapId: 'bosque-de-musgo', toX: 18, toY: 1, toDir: 'up', requiredLevel: 2 },
      { x: 30, y: 0, toMapId: 'ciudad-ambar', toX: 15, toY: 18, toDir: 'down', requiredLevel: 1 },
      { x: 31, y: 0, toMapId: 'ciudad-ambar', toX: 15, toY: 18, toDir: 'down', requiredLevel: 1 },
    ],
    // Sin curanderos fuera de Villa Raíz: las pociones y el botín son la única cura.
    npcs: [],
    nodes: [
      { id: 'baya-1', x: 5, y: 11 },
      { id: 'baya-2', x: 10, y: 14 },
      { id: 'baya-3', x: 23, y: 11 },
      { id: 'baya-4', x: 28, y: 14 },
      { id: 'baya-5', x: 33, y: 14 },
    ],
    encounterTable: [
      { speciesId: 'hojaverde', weight: 45, minLevel: 2, maxLevel: 6 },
      { speciesId: 'charquito', weight: 30, minLevel: 2, maxLevel: 6 },
      { speciesId: 'brasita', weight: 25, minLevel: 2, maxLevel: 6 },
    ],
    maxWild: 10,
    spawnIntervalMs: 2200,
    wildTtlMs: 180_000,
};
