import type { TilePos } from '../../types';
import type { TileChar } from '../tiles';

/** Utilidades de construcción de mapas por casillas (rejilla de caracteres). */

export function makeGrid(width: number, height: number, fill: TileChar): TileChar[][] {
  return Array.from({ length: height }, () => Array.from({ length: width }, () => fill));
}

export function rect(
  grid: TileChar[][],
  x: number,
  y: number,
  width: number,
  height: number,
  ch: TileChar,
): void {
  for (let yy = y; yy < y + height; yy++) {
    for (let xx = x; xx < x + width; xx++) {
      if (grid[yy] && xx >= 0 && xx < grid[yy].length) grid[yy][xx] = ch;
    }
  }
}

export function put(grid: TileChar[][], x: number, y: number, ch: TileChar): void {
  if (grid[y] && x >= 0 && x < grid[y].length) grid[y][x] = ch;
}

/** Coloca decoración sólo sobre suelo base permitido, sin pisar caminos ni objetos. */
export function decorate(
  grid: TileChar[][],
  x: number,
  y: number,
  ch: TileChar,
  allowed: readonly TileChar[] = ['.', 'm'],
): void {
  if (grid[y] && x >= 0 && x < grid[y].length && allowed.includes(grid[y][x])) grid[y][x] = ch;
}

export function border(grid: TileChar[][], ch: TileChar): void {
  const height = grid.length;
  const width = grid[0].length;
  for (let x = 0; x < width; x++) {
    grid[0][x] = ch;
    grid[height - 1][x] = ch;
  }
  for (let y = 0; y < height; y++) {
    grid[y][0] = ch;
    grid[y][width - 1] = ch;
  }
}

/** Aplica decoración puntual (flores, rocas, juncos…) sobre las casillas permitidas. */
export function scatter(
  grid: TileChar[][],
  points: readonly TilePos[],
  ch: TileChar,
  allowed: readonly TileChar[],
): void {
  for (const p of points) decorate(grid, p.x, p.y, ch, allowed);
}
