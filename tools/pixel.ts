import { PNG } from 'pngjs';

export type RGBA = [number, number, number, number];

export function rgb(hex: string, alpha = 255): RGBA {
  const clean = hex.replace('#', '');
  const value = Number.parseInt(clean, 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff, alpha];
}

export function makeImage(width: number, height: number): PNG {
  const png = new PNG({ width, height });
  png.data.fill(0);
  return png;
}

export function put(img: PNG, x: number, y: number, color: RGBA): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (ix < 0 || iy < 0 || ix >= img.width || iy >= img.height) return;
  const i = (img.width * iy + ix) << 2;
  img.data[i] = color[0];
  img.data[i + 1] = color[1];
  img.data[i + 2] = color[2];
  img.data[i + 3] = color[3];
}

export function getPixel(img: PNG, x: number, y: number): RGBA {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return [0, 0, 0, 0];
  const i = (img.width * y + x) << 2;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
}

export function fill(img: PNG, color: RGBA): void {
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) put(img, x, y, color);
  }
}

export function rect(img: PNG, x: number, y: number, w: number, h: number, color: RGBA): void {
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) put(img, xx, yy, color);
  }
}

export function frameRect(img: PNG, x: number, y: number, w: number, h: number, color: RGBA): void {
  rect(img, x, y, w, 1, color);
  rect(img, x, y + h - 1, w, 1, color);
  rect(img, x, y, 1, h, color);
  rect(img, x + w - 1, y, 1, h, color);
}

export function ellipse(img: PNG, cx: number, cy: number, rx: number, ry: number, color: RGBA): void {
  if (rx <= 0 || ry <= 0) return;
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) put(img, x, y, color);
    }
  }
}

export function triangle(
  img: PNG,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  color: RGBA,
): void {
  const minX = Math.floor(Math.min(x1, x2, x3));
  const maxX = Math.ceil(Math.max(x1, x2, x3));
  const minY = Math.floor(Math.min(y1, y2, y3));
  const maxY = Math.ceil(Math.max(y1, y2, y3));
  const sign = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
    (ax - cx) * (by - cy) - (bx - cx) * (ay - cy);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const d1 = sign(px, py, x1, y1, x2, y2);
      const d2 = sign(px, py, x2, y2, x3, y3);
      const d3 = sign(px, py, x3, y3, x1, y1);
      const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
      const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
      if (!(hasNeg && hasPos)) put(img, x, y, color);
    }
  }
}

export function line(img: PNG, x1: number, y1: number, x2: number, y2: number, color: RGBA): void {
  let x0 = Math.round(x1);
  let y0 = Math.round(y1);
  const xEnd = Math.round(x2);
  const yEnd = Math.round(y2);
  const dx = Math.abs(xEnd - x0);
  const dy = Math.abs(yEnd - y0);
  const sx = x0 < xEnd ? 1 : -1;
  const sy = y0 < yEnd ? 1 : -1;
  let err = dx - dy;
  for (;;) {
    put(img, x0, y0, color);
    if (x0 === xEnd && y0 === yEnd) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
}

/** Copia píxeles con alfa > 0 (para componer sprites). */
export function blit(dst: PNG, src: PNG, ox: number, oy: number): void {
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const c = getPixel(src, x, y);
      if (c[3] === 0) continue;
      if (c[3] === 255) put(dst, ox + x, oy + y, c);
      else {
        const old = getPixel(dst, ox + x, oy + y);
        const a = c[3] / 255;
        const outA = c[3] + Math.round((old[3] * (1 - a)));
        const blend = (i: number) => Math.round(c[i] * a + old[i] * (1 - a));
        put(dst, ox + x, oy + y, [blend(0), blend(1), blend(2), outA]);
      }
    }
  }
}

/** Copia todos los píxeles (incluidos transparentes), útil para tiles opacos. */
export function blitRaw(dst: PNG, src: PNG, ox: number, oy: number): void {
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      put(dst, ox + x, oy + y, getPixel(src, x, y));
    }
  }
}

export function flipHorizontal(src: PNG): PNG {
  const out = makeImage(src.width, src.height);
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) put(out, src.width - 1 - x, y, getPixel(src, x, y));
  }
  return out;
}

/** Añade un contorno de 1px alrededor de los píxeles opacos. */
export function addOutline(img: PNG, color: RGBA): void {
  const copy = PNG.sync.write(img);
  const src = PNG.sync.read(copy);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (getPixel(src, x, y)[3] > 0) continue;
      const neighbors = [
        getPixel(src, x + 1, y),
        getPixel(src, x - 1, y),
        getPixel(src, x, y + 1),
        getPixel(src, x, y - 1),
      ];
      if (neighbors.some((c) => c[3] > 160)) put(img, x, y, color);
    }
  }
}

/** Ajusta un sprite 32x32 a un frame 16x16 con margen de 1px. */
export function shrinkTo16(src: PNG, marginTop: number): PNG {
  const out = makeImage(16, 16);
  const size = 14;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sx = Math.min(src.width - 1, Math.floor(((x + 0.5) * src.width) / size));
      const sy = Math.min(src.height - 1, Math.floor(((y + 0.5) * src.height) / size));
      const c = getPixel(src, sx, sy);
      if (c[3] > 0) put(out, x + 1, y + marginTop, c);
    }
  }
  return out;
}

/** Ruido determinista sencillo para texturas de tiles. */
export function hash2(x: number, y: number, seed = 0): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) >>> 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = (h ^ (h >>> 16)) >>> 0;
  return h;
}
