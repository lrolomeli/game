import type { TilePos } from '../../types';
import type { GameMapDef } from './types';
import { border, decorate, makeGrid, put, rect } from './helpers';
import type { TileChar } from '../tiles';

function buildTown(): TileChar[][] {
  const width = 30;
  const height = 20;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  // Tres casas con tejado, paredes, ventanas y puerta.
  for (const hx of [3, 13, 21]) {
    rect(g, hx, 2, 5, 2, 'R');
    put(g, hx, 4, 'H');
    put(g, hx + 1, 4, 'W');
    put(g, hx + 2, 4, 'H');
    put(g, hx + 3, 4, 'W');
    put(g, hx + 4, 4, 'H');
    put(g, hx, 5, 'H');
    put(g, hx + 1, 5, 'H');
    put(g, hx + 2, 5, 'D');
    put(g, hx + 3, 5, 'H');
    put(g, hx + 4, 5, 'H');
    put(g, hx + 2, 6, 'p');
  }

  // Calle principal, plaza y salida este.
  rect(g, 4, 7, 23, 2, 'p');
  rect(g, 4, 9, 26, 2, 'p');
  rect(g, 9, 8, 8, 5, 'c');

  // Macizos de árboles decorativos.
  rect(g, 2, 15, 5, 2, 'T');
  rect(g, 22, 15, 6, 2, 'T');

  const flowers: TilePos[] = [
    { x: 2, y: 6 },
    { x: 9, y: 6 },
    { x: 19, y: 6 },
    { x: 27, y: 6 },
    { x: 2, y: 11 },
    { x: 27, y: 12 },
    { x: 7, y: 13 },
    { x: 11, y: 13 },
    { x: 19, y: 12 },
    { x: 24, y: 13 },
    { x: 8, y: 16 },
    { x: 12, y: 16 },
    { x: 15, y: 15 },
    { x: 18, y: 16 },
    { x: 20, y: 17 },
    { x: 9, y: 14 },
    { x: 19, y: 14 },
  ];
  for (const f of flowers) decorate(g, f.x, f.y, 'f', ['.']);

  // Camino vertical norte hacia el Claro Tranquilo.
  rect(g, 19, 0, 2, 7, 'p');

  // Dos pasajes de alto nivel: uno a mitad de camino y otro al final.
  rect(g, 9, 0, 2, 7, 'p'); // norte: Corazón del Abismo (nivel medio-alto)
  rect(g, 14, 12, 2, 8, 'p'); // sur: Santuario del Vacío (nivel final)
  return g;
}

export const VILLA_RAIZ_MAP: GameMapDef = {
  id: 'villa-raiz',
    name: 'Villa Raíz',
    kind: 'town',
    subtitle: 'Un pueblo tranquilo entre colinas',
  region: 'valle-de-raiz',
  theme: 'valle-verde',
    width: 30,
    height: 20,
    tiles: buildTown(),
    channels: 2,
    requiredLevel: 1,
    music: 'town',
    spawn: { x: 13, y: 11, dir: 'down' },
    exits: [
      { x: 29, y: 9, toMapId: 'ruta-1', toX: 4, toY: 12, toDir: 'right', requiredLevel: 1 },
      { x: 29, y: 10, toMapId: 'ruta-1', toX: 4, toY: 12, toDir: 'right', requiredLevel: 1 },
      { x: 19, y: 0, toMapId: 'claro-tranquilo', toX: 16, toY: 18, toDir: 'down', requiredLevel: 1 },
      { x: 20, y: 0, toMapId: 'claro-tranquilo', toX: 16, toY: 18, toDir: 'down', requiredLevel: 1 },
      { x: 9, y: 0, toMapId: 'corazon-del-abismo', toX: 5, toY: 12, toDir: 'down', requiredLevel: 25 },
      { x: 10, y: 0, toMapId: 'corazon-del-abismo', toX: 5, toY: 12, toDir: 'down', requiredLevel: 25 },
      { x: 14, y: 19, toMapId: 'santuario-del-vacio', toX: 5, toY: 13, toDir: 'up', requiredLevel: 130 },
      { x: 15, y: 19, toMapId: 'santuario-del-vacio', toX: 5, toY: 13, toDir: 'up', requiredLevel: 130 },
    ],
    npcs: [
      { id: 'tablon', name: 'Tablón de misiones', kind: 'board', x: 10, y: 8, sprite: 'npc_board' },
      { id: 'curandera', name: 'Curandera Lía', kind: 'healer', x: 15, y: 8, sprite: 'npc_healer' },
      { id: 'bazar', name: 'Tendero Tilo', kind: 'shop', x: 11, y: 8, sprite: 'npc_merchant' },
      { id: 'maestra-eira', name: 'Maestra Eira', kind: 'trainer', x: 13, y: 8, sprite: 'npc_smith_lake' },
      { id: 'capitan-dorn', name: 'Capitán Dorn', kind: 'dungeon', x: 17, y: 8, sprite: 'npc_ranger', dungeonId: 'defensa-villa-raiz' },
    ],
    nodes: [],
    encounterTable: [],
    maxWild: 0,
    spawnIntervalMs: 0,
    wildTtlMs: 0,
};
