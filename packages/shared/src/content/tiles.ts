export type TileChar =
  | '.'
  | ','
  | 'p'
  | 'c'
  | 'f'
  | 's'
  | 'w'
  | 'T'
  | 'H'
  | 'W'
  | 'D'
  | 'R'
  | 'F'
  | 'r'
  | 'b'
  | 'm'
  | 'M'
  | 'P'
  | 'K'
  | 'j';

export interface TileDef {
  char: TileChar;
  name: string;
  walkable: boolean;
}

/**
 * Orden oficial de tiles en tileset.png. El índice de cada tile es su posición
 * en este array (el generador de assets y el cliente usan el mismo orden).
 */
export const TILE_LEGEND: readonly TileDef[] = [
  { char: '.', name: 'grass', walkable: true },
  { char: ',', name: 'tall-grass', walkable: true },
  { char: 'p', name: 'path', walkable: true },
  { char: 'c', name: 'cobble', walkable: true },
  { char: 'f', name: 'flowers', walkable: true },
  { char: 's', name: 'sand', walkable: true },
  { char: 'w', name: 'water', walkable: false },
  { char: 'T', name: 'tree', walkable: false },
  { char: 'H', name: 'wall', walkable: false },
  { char: 'W', name: 'window', walkable: false },
  { char: 'D', name: 'door', walkable: false },
  { char: 'R', name: 'roof', walkable: false },
  { char: 'F', name: 'fence', walkable: false },
  { char: 'r', name: 'rock', walkable: false },
  { char: 'b', name: 'bush', walkable: false },
  { char: 'm', name: 'moss', walkable: true },
  { char: 'M', name: 'mushroom', walkable: false },
  { char: 'P', name: 'bridge', walkable: true },
  { char: 'K', name: 'crystal', walkable: false },
  { char: 'j', name: 'reeds', walkable: false },
];

export const TILE_INDEX: Record<TileChar, number> = Object.fromEntries(
  TILE_LEGEND.map((tile, index) => [tile.char, index]),
) as Record<TileChar, number>;

export const TILE_BY_CHAR: Record<TileChar, TileDef> = Object.fromEntries(
  TILE_LEGEND.map((tile) => [tile.char, tile]),
) as Record<TileChar, TileDef>;

export const TILE_SIZE = 16;
