import type { GameMapDef } from './types';
import { border, decorate, makeGrid, rect } from './helpers';
import type { TileChar } from '../tiles';

/** Ciudad portuaria de la Costa Ámbar: plaza, puerto y casas de madera. */
function buildCity(): TileChar[][] {
  const width = 32;
  const height = 20;
  const g = makeGrid(width, height, '.');
  border(g, 'T');

  // Dársenas al sur, a ambos lados del puente central.
  rect(g, 2, 14, 10, 4, 'w');
  rect(g, 20, 14, 10, 4, 'w');
  rect(g, 2, 13, 10, 1, 's');
  rect(g, 20, 13, 10, 1, 's');

  // Calle principal, paseo marítimo y plaza.
  rect(g, 0, 9, 32, 2, 'p');
  rect(g, 14, 0, 2, 20, 'p');
  rect(g, 9, 6, 12, 8, 'c');

  // Puente de madera sobre el centro del puerto.
  rect(g, 14, 14, 2, 4, 'P');

  // Casas de tejado claro.
  for (const hx of [3, 23]) {
    rect(g, hx, 2, 5, 2, 'R');
    for (let i = 0; i < 5; i++) {
      g[4][hx + i] = i % 2 === 0 ? 'H' : 'W';
      g[5][hx + i] = 'H';
    }
    g[5][hx + 2] = 'D';
  }

  // Árboles y flores.
  rect(g, 2, 6, 2, 2, 'T');
  rect(g, 28, 6, 2, 2, 'T');
  rect(g, 2, 11, 2, 2, 'T');
  rect(g, 28, 11, 2, 2, 'T');
  for (const [x, y] of [
    [8, 8],
    [21, 8],
    [8, 12],
    [21, 12],
    [11, 16],
    [19, 16],
  ] as const) {
    decorate(g, x, y, 'f', ['.', 's']);
  }
  return g;
}

export const CIUDAD_AMBAR_MAP: GameMapDef = {
  id: 'ciudad-ambar',
  name: 'Ciudad Ámbar',
  kind: 'town',
  subtitle: 'Ciudad portuaria de aguas turquesa y madera dorada',
  region: 'costa-ambar',
  theme: 'costa-ambar',
  width: 32,
  height: 20,
  tiles: buildCity(),
  channels: 2,
  requiredLevel: 1,
  music: 'town',
  spawn: { x: 14, y: 11, dir: 'down' },
  exits: [
    { x: 14, y: 19, toMapId: 'ruta-1', toX: 30, toY: 3, toDir: 'down', requiredLevel: 1 },
    { x: 15, y: 19, toMapId: 'ruta-1', toX: 30, toY: 3, toDir: 'down', requiredLevel: 1 },
    { x: 14, y: 0, toMapId: 'pantano-ambar', toX: 4, toY: 12, toDir: 'down', requiredLevel: 1 },
    { x: 15, y: 0, toMapId: 'pantano-ambar', toX: 4, toY: 12, toDir: 'down', requiredLevel: 1 },
    { x: 31, y: 9, toMapId: 'ruinas-ambar', toX: 2, toY: 10, toDir: 'right', requiredLevel: 1 },
    { x: 31, y: 10, toMapId: 'ruinas-ambar', toX: 2, toY: 10, toDir: 'right', requiredLevel: 1 },
  ],
  npcs: [
    { id: 'ambar-curandera', name: 'Curandera Marea', kind: 'healer', x: 10, y: 8, sprite: 'npc_healer' },
    { id: 'ambar-bazar', name: 'Tendera Coral', kind: 'shop', x: 12, y: 8, sprite: 'npc_merchant' },
    { id: 'ambar-forja', name: 'Forjador Ámbar', kind: 'forge', x: 18, y: 8, sprite: 'npc_smith_lake' },
    { id: 'ambar-tablon', name: 'Tablón del Puerto', kind: 'board', x: 19, y: 11, sprite: 'npc_board' },
  ],
  nodes: [],
  encounterTable: [],
  maxWild: 0,
  spawnIntervalMs: 0,
  wildTtlMs: 0,
};
