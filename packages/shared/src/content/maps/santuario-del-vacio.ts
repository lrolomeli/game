import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/** Santuario del Vacío: el mapa más peligroso, hasta nivel 255. */
function buildCave(): TileChar[][] {
  const width = 44;
  const height = 26;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  rect(g, 0, 13, 44, 2, 'p');

  rect(g, 4, 3, 8, 6, ',');
  rect(g, 32, 3, 8, 6, ',');
  rect(g, 4, 17, 8, 6, ',');
  rect(g, 32, 17, 8, 6, ',');

  rect(g, 17, 4, 3, 4, 'r');
  rect(g, 24, 18, 3, 4, 'r');
  rect(g, 21, 3, 2, 2, 'r');
  rect(g, 21, 21, 2, 2, 'r');
  for (const [x, y] of [
    [14, 13],
    [29, 13],
    [8, 11],
    [35, 11],
    [8, 16],
    [35, 16],
  ] as const) {
    decorate(g, x, y, 'K', ['.']);
  }

  // Pasillo vertical norte hacia el Foso de los Antiguos.
  rect(g, 14, 0, 2, 14, 'p');
  // Pequeño desvío lateral para el portal de regreso a Villa Raíz.
  rect(g, 4, 10, 1, 4, 'p');
  return g;
}

export const SANTUARIO_DEL_VACIO_MAP: GameMapDef = {
  id: 'santuario-del-vacio',
  name: 'Santuario del Vacío',
  kind: 'cave',
  subtitle: 'El desafío final: monstruos de nivel 215 a 255',
  region: 'abismo-profundo',
  theme: 'valle-verde',
  width: 44,
  height: 26,
  tiles: buildCave(),
  channels: 2,
  requiredLevel: 130,
  music: 'sanctum',
  spawn: { x: 3, y: 13, dir: 'right' },
  exits: [
    { x: 0, y: 13, toMapId: 'foso-de-los-antiguos', toX: 40, toY: 13, toDir: 'left', requiredLevel: 1 },
    { x: 0, y: 14, toMapId: 'foso-de-los-antiguos', toX: 40, toY: 13, toDir: 'left', requiredLevel: 1 },
    { x: 14, y: 0, toMapId: 'foso-de-los-antiguos', toX: 15, toY: 24, toDir: 'down', requiredLevel: 1 },
    { x: 15, y: 0, toMapId: 'foso-de-los-antiguos', toX: 15, toY: 24, toDir: 'down', requiredLevel: 1 },
    { x: 4, y: 10, toMapId: 'villa-raiz', toX: 14, toY: 18, toDir: 'up', requiredLevel: 1 },
  ],
  npcs: [],
  nodes: [],
  encounterTable: [
    { speciesId: 'chispin', weight: 30, minLevel: 215, maxLevel: 255 },
    { speciesId: 'burbujin', weight: 25, minLevel: 215, maxLevel: 255 },
    { speciesId: 'espinillo', weight: 25, minLevel: 215, maxLevel: 255 },
    { speciesId: 'brasita', weight: 20, minLevel: 215, maxLevel: 255 },
  ],
  maxWild: 22,
  spawnIntervalMs: 800,
  wildTtlMs: 240_000,
};
