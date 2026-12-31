import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/**
 * Claro tranquilo: zona segura con animales amistosos que pasean por el mapa
 * pero nunca atacan. Ideal para descansar, capturar sin riesgo o pasear.
 */
function buildClaro(): TileChar[][] {
  const width = 32;
  const height = 20;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  // Camino de entrada oeste y ramal norte.
  rect(g, 0, 9, 32, 2, 'p');
  rect(g, 15, 2, 2, 8, 'p');

  // Praderas donde pasean los animales amistosos.
  rect(g, 5, 3, 6, 4, ',');
  rect(g, 21, 3, 6, 4, ',');
  rect(g, 6, 14, 6, 4, ',');
  rect(g, 20, 14, 7, 4, ',');

  // Arboledas y flores decorativas.
  rect(g, 11, 6, 2, 2, 'T');
  rect(g, 19, 6, 2, 2, 'T');
  rect(g, 2, 2, 2, 3, 'T');
  rect(g, 28, 2, 2, 3, 'T');
  rect(g, 2, 16, 2, 3, 'T');
  rect(g, 28, 16, 2, 3, 'T');
  decorate(g, 8, 10, 'f', ['.']);
  decorate(g, 23, 10, 'f', ['.']);
  decorate(g, 16, 14, 'f', ['.']);
  decorate(g, 12, 16, 'f', ['.']);

  // Camino vertical sur hacia Villa Raíz.
  rect(g, 15, 10, 2, 10, 'p');
  return g;
}

export const CLARO_TRANQUILO_MAP: GameMapDef = {
  id: 'claro-tranquilo',
  name: 'Claro Tranquilo',
  kind: 'forest',
  subtitle: 'Un santuario donde los animales son amistosos y no atacan',
  region: 'valle-de-raiz',
  theme: 'valle-verde',
  friendlyWilds: true,
  width: 32,
  height: 20,
  tiles: buildClaro(),
  channels: 2,
  requiredLevel: 1,
  music: 'forest',
  spawn: { x: 3, y: 9, dir: 'right' },
  exits: [
    { x: 0, y: 9, toMapId: 'ruta-1', toX: 20, toY: 4, toDir: 'left', requiredLevel: 1 },
    { x: 0, y: 10, toMapId: 'ruta-1', toX: 20, toY: 4, toDir: 'left', requiredLevel: 1 },
    { x: 15, y: 19, toMapId: 'villa-raiz', toX: 20, toY: 1, toDir: 'up', requiredLevel: 1 },
    { x: 16, y: 19, toMapId: 'villa-raiz', toX: 20, toY: 1, toDir: 'up', requiredLevel: 1 },
    { x: 31, y: 9, toMapId: 'bosque-de-musgo', toX: 2, toY: 14, toDir: 'right', requiredLevel: 1 },
    { x: 31, y: 10, toMapId: 'bosque-de-musgo', toX: 2, toY: 14, toDir: 'right', requiredLevel: 1 },
  ],
  npcs: [],
  nodes: [],
  encounterTable: [
    { speciesId: 'hojaverde', weight: 45, minLevel: 1, maxLevel: 3 },
    { speciesId: 'charquito', weight: 30, minLevel: 1, maxLevel: 3 },
    { speciesId: 'brasita', weight: 25, minLevel: 1, maxLevel: 3 },
  ],
  maxWild: 6,
  spawnIntervalMs: 5500,
  wildTtlMs: 240_000,
};
