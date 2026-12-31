import type { TilePos } from '../../types';
import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

function buildForest(): TileChar[][] {
  const width = 38;
  const height = 24;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  // Caminos: oeste (Ruta 1), este (Lago Espejo) y rama norte.
  rect(g, 0, 12, 38, 2, 'p');
  rect(g, 17, 4, 2, 8, 'p');
  rect(g, 15, 3, 6, 2, 'p');

  // Suelos de musgo.
  rect(g, 3, 2, 11, 8, 'm');
  rect(g, 22, 3, 12, 7, 'm');
  rect(g, 4, 16, 10, 5, 'm');
  rect(g, 22, 16, 11, 5, 'm');

  // Estanque con orilla de arena (x11..16, y15..20).
  rect(g, 11, 15, 6, 6, 's');
  rect(g, 12, 16, 4, 4, 'w');

  // Hierba alta.
  rect(g, 6, 4, 5, 4, ',');
  rect(g, 25, 4, 6, 4, ',');
  rect(g, 6, 17, 5, 4, ',');
  rect(g, 24, 17, 6, 4, ',');

  // Arboledas.
  rect(g, 2, 2, 2, 3, 'T');
  rect(g, 34, 2, 2, 3, 'T');
  rect(g, 2, 19, 2, 3, 'T');
  rect(g, 34, 19, 2, 3, 'T');

  // Setas gigantes decorativas.
  for (const [x, y] of [
    [9, 9],
    [21, 10],
    [14, 6],
    [22, 14],
    [31, 14],
    [31, 9],
    [13, 3],
  ] as const) {
    decorate(g, x, y, 'M', ['.', 'm']);
  }

  const flowers: TilePos[] = [
    { x: 4, y: 11 },
    { x: 12, y: 10 },
    { x: 23, y: 11 },
    { x: 29, y: 14 },
    { x: 6, y: 15 },
    { x: 19, y: 16 },
    { x: 33, y: 11 },
    { x: 21, y: 5 },
    { x: 32, y: 22 },
  ];
  for (const f of flowers) decorate(g, f.x, f.y, 'f', ['.', 'm']);

  // Caminos verticales: norte a Ruta 1 y sur a Lago Espejo.
  rect(g, 17, 0, 2, 4, 'p');
  rect(g, 7, 13, 2, 11, 'p');
  // Atajo oeste hacia el Claro Tranquilo.
  rect(g, 0, 14, 3, 1, 'p');
  return g;
}

export const BOSQUE_DE_MUSGO_MAP: GameMapDef = {
  id: 'bosque-de-musgo',
    name: 'Bosque de Musgo',
    kind: 'forest',
    subtitle: 'Setas gigantes, musgo y criaturas más fuertes',
  region: 'valle-de-raiz',
  theme: 'valle-verde',
    width: 38,
    height: 24,
    tiles: buildForest(),
    channels: 2,
    requiredLevel: 2,
    music: 'forest',
    spawn: { x: 3, y: 12, dir: 'right' },
    exits: [
      { x: 0, y: 12, toMapId: 'ruta-1', toX: 36, toY: 12, toDir: 'left', requiredLevel: 1 },
      { x: 0, y: 13, toMapId: 'ruta-1', toX: 36, toY: 12, toDir: 'left', requiredLevel: 1 },
      { x: 37, y: 12, toMapId: 'lago-espejo', toX: 3, toY: 12, toDir: 'right', requiredLevel: 3 },
      { x: 37, y: 13, toMapId: 'lago-espejo', toX: 3, toY: 12, toDir: 'right', requiredLevel: 3 },
      { x: 17, y: 0, toMapId: 'ruta-1', toX: 20, toY: 22, toDir: 'down', requiredLevel: 1 },
      { x: 18, y: 0, toMapId: 'ruta-1', toX: 20, toY: 22, toDir: 'down', requiredLevel: 1 },
      { x: 7, y: 23, toMapId: 'lago-espejo', toX: 8, toY: 1, toDir: 'down', requiredLevel: 3 },
      { x: 8, y: 23, toMapId: 'lago-espejo', toX: 8, toY: 1, toDir: 'down', requiredLevel: 3 },
      { x: 0, y: 14, toMapId: 'claro-tranquilo', toX: 30, toY: 9, toDir: 'right', requiredLevel: 1 },
    ],
    npcs: [
      { id: 'forja-bosque', name: 'Forjadora Mirta', kind: 'forge', x: 14, y: 11, sprite: 'npc_smith_moss' },
    ],
    nodes: [
      { id: 'baya-b1', x: 5, y: 11 },
      { id: 'baya-b2', x: 11, y: 14 },
      { id: 'baya-b3', x: 22, y: 11 },
      { id: 'baya-b4', x: 30, y: 14 },
      { id: 'baya-b5', x: 33, y: 10 },
    ],
    encounterTable: [
      { speciesId: 'musgolin', weight: 40, minLevel: 5, maxLevel: 10 },
      { speciesId: 'espinillo', weight: 35, minLevel: 5, maxLevel: 10 },
      { speciesId: 'hojaverde', weight: 15, minLevel: 5, maxLevel: 10 },
      { speciesId: 'charquito', weight: 10, minLevel: 5, maxLevel: 10 },
    ],
    maxWild: 12,
    spawnIntervalMs: 2000,
    wildTtlMs: 180_000,
};
