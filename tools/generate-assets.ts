import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { TILE_LEGEND, type TileChar } from '@game/shared';
import {
  addOutline,
  blit,
  ellipse,
  fill,
  flipHorizontal,
  frameRect,
  getPixel,
  hash2,
  line,
  makeImage,
  put,
  rect,
  rgb,
  shrinkTo16,
  triangle,
  type RGBA,
} from './pixel';

const here = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(here, '../apps/client/public/assets');
mkdirSync(OUT_DIR, { recursive: true });

function save(name: string, image: PNG): void {
  const buffer = PNG.sync.write(image);
  writeFileSync(resolve(OUT_DIR, name), buffer);
  console.log(`  ✓ ${name} (${image.width}×${image.height}, ${(buffer.length / 1024).toFixed(1)} KB)`);
}

/* ============================================================================
 * TILES 16×16
 * ========================================================================== */

const C = {
  outline: rgb('#2a1c25'),
  grass: rgb('#6cbe55'),
  grassDark: rgb('#58a548'),
  grassLight: rgb('#83d267'),
  tallBase: rgb('#4a9344'),
  tallDark: rgb('#2f6b34'),
  tallMid: rgb('#3f8a41'),
  tallLight: rgb('#70bf62'),
  path: rgb('#e2c886'),
  pathDark: rgb('#caa966'),
  pathLight: rgb('#f3dfa9'),
  cobble: rgb('#bcb6a8'),
  cobbleDark: rgb('#88847a'),
  cobbleLight: rgb('#d8d3c5'),
  sand: rgb('#e8d49a'),
  sandDark: rgb('#d1ba7c'),
  sandLight: rgb('#f5e8bd'),
  water: rgb('#3e8fdd'),
  waterDark: rgb('#2f76c6'),
  waterLight: rgb('#7cc7f3'),
  waterFoam: rgb('#d7effc'),
  trunk: rgb('#7d4d2d'),
  trunkDark: rgb('#5d3720'),
  leafDark: rgb('#18492d'),
  leaf: rgb('#2f8442'),
  leafMid: rgb('#3d9a4b'),
  leafLight: rgb('#57b65a'),
  wood: rgb('#a9743f'),
  woodDark: rgb('#704927'),
  woodLight: rgb('#c89558'),
  plaster: rgb('#f1e2c2'),
  plasterShade: rgb('#decca8'),
  stone: rgb('#b4a28b'),
  stoneDark: rgb('#948470'),
  roof: rgb('#c9513d'),
  roofDark: rgb('#9d392f'),
  roofLight: rgb('#e1735b'),
  glass: rgb('#7fc8e8'),
  glassLight: rgb('#d8f2fb'),
  doorWood: rgb('#9b5e34'),
  doorDark: rgb('#7b4624'),
  rock: rgb('#8f959b'),
  rockDark: rgb('#62686f'),
  rockLight: rgb('#c4cad0'),
  gold: rgb('#f4cf5e'),
  berry: rgb('#df4343'),
  berryDark: rgb('#a6282f'),
  flowerRed: rgb('#e85454'),
  flowerYellow: rgb('#f5d45a'),
  flowerWhite: rgb('#fff6e6'),
};

function baseGrass(seed = 3): PNG {
  const img = makeImage(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = hash2(x, y, seed) % 29;
      put(img, x, y, h < 3 ? C.grassDark : h === 7 ? C.grassLight : C.grass);
    }
  }
  // Briznas
  for (const [x, y] of [
    [2, 4],
    [7, 2],
    [12, 6],
    [4, 11],
    [10, 12],
    [14, 13],
    [5, 7],
  ] as const) {
    put(img, x, y, C.grassDark);
    put(img, x, y + 1, C.grassLight);
  }
  return img;
}

function tileTallGrass(): PNG {
  const img = makeImage(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = hash2(x, y, 11) % 17;
      put(img, x, y, h < 4 ? C.tallDark : h === 8 ? C.tallMid : C.tallBase);
    }
  }
  // Matas altas en 4 columnas
  for (const cx of [2, 6, 10, 14]) {
    triangle(img, cx - 2, 16, cx, 5, cx + 2, 16, C.tallDark);
    triangle(img, cx - 1, 16, cx + 1, 8, cx + 1, 16, C.tallMid);
    put(img, cx, 6, C.tallLight);
    put(img, cx, 7, C.tallLight);
    put(img, cx - 1, 10, C.tallLight);
    put(img, cx + 1, 12, C.tallLight);
    put(img, cx - 2, 15, C.tallDark);
  }
  for (const [x, y] of [
    [4, 4],
    [8, 3],
    [12, 5],
    [0, 9],
  ] as const) {
    put(img, x, y, C.tallMid);
  }
  return img;
}

function tilePath(): PNG {
  const img = makeImage(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = hash2(x, y, 21) % 31;
      put(img, x, y, h < 3 ? C.pathDark : h === 10 ? C.pathLight : C.path);
    }
  }
  for (const [x, y] of [
    [3, 5],
    [11, 3],
    [7, 11],
    [13, 12],
  ] as const) {
    rect(img, x, y, 2, 1, C.pathDark);
    put(img, x, y, C.pathLight);
  }
  // Borde suave superior/inferior
  for (let x = 0; x < 16; x++) {
    if (hash2(x, 0, 5) % 3 === 0) put(img, x, 0, C.grassDark);
    if (hash2(x, 15, 5) % 3 === 0) put(img, x, 15, C.grass);
  }
  return img;
}

function tileCobble(): PNG {
  const img = makeImage(16, 16);
  fill(img, C.cobbleDark);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const offset = row % 2 === 0 ? 0 : 2;
      const x = col * 4 - offset;
      const y = row * 4;
      rect(img, x + 1, y + 1, 3, 3, C.cobble);
      put(img, x + 1, y + 1, C.cobbleLight);
      put(img, x + 2, y + 1, C.cobbleLight);
      if (x < 0) {
        rect(img, 13, y + 1, 3, 3, C.cobble);
        put(img, 13, y + 1, C.cobbleLight);
      }
      if (x + 4 > 16) {
        rect(img, 0, y + 1, 1, 3, C.cobble);
      }
    }
  }
  return img;
}

function tileFlowers(): PNG {
  const img = baseGrass(31);
  const flower = (cx: number, cy: number, petal: RGBA) => {
    put(img, cx, cy - 1, petal);
    put(img, cx - 1, cy, petal);
    put(img, cx + 1, cy, petal);
    put(img, cx, cy + 1, petal);
    put(img, cx, cy, C.flowerYellow);
    put(img, cx, cy + 2, C.tallDark);
    put(img, cx, cy + 3, C.tallMid);
  };
  flower(4, 5, C.flowerRed);
  flower(11, 9, C.flowerWhite);
  flower(7, 12, C.flowerYellow);
  return img;
}

function tileSand(): PNG {
  const img = makeImage(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = hash2(x, y, 41) % 23;
      put(img, x, y, h < 3 ? C.sandDark : h === 9 ? C.sandLight : C.sand);
    }
  }
  for (const [x, y] of [
    [4, 4],
    [11, 8],
    [6, 12],
  ] as const) {
    rect(img, x, y, 2, 1, C.sandDark);
  }
  return img;
}

function tileWater(): PNG {
  const img = makeImage(16, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const wave = (x + y * 2) % 8 < 2;
      put(img, x, y, wave ? C.waterDark : C.water);
    }
  }
  for (const [x, y] of [
    [2, 3],
    [9, 1],
    [5, 7],
    [12, 8],
    [2, 12],
    [10, 13],
  ] as const) {
    rect(img, x, y, 3, 1, C.waterLight);
    put(img, x + 1, y - 1, C.waterFoam);
  }
  return img;
}

function tileTree(): PNG {
  const img = baseGrass(51);
  ellipse(img, 8, 8, 8.4, 8.4, C.leafDark);
  ellipse(img, 8, 8, 7.2, 7.2, C.leaf);
  ellipse(img, 5.2, 5.2, 3.2, 2.8, C.leafMid);
  ellipse(img, 4.6, 4.6, 2.2, 1.8, C.leafLight);
  ellipse(img, 10.5, 10, 2.6, 2.2, C.leafMid);
  ellipse(img, 11, 5, 1.6, 1.4, C.leafLight);
  // Hojas sueltas
  for (const [x, y, c] of [
    [3, 9, C.leafDark],
    [7, 11, C.leafDark],
    [12, 8, C.leafDark],
    [6, 3, C.leafLight],
    [9, 7, C.leafLight],
    [2, 6, C.leafMid],
  ] as const) {
    put(img, x, y, c);
  }
  return img;
}

function tileHouseBase(): PNG {
  const img = makeImage(16, 16);
  fill(img, C.plaster);
  for (let x = 0; x < 16; x += 4) {
    for (let y = 3; y < 13; y += 5) put(img, x + 1, y, C.plasterShade);
  }
  rect(img, 0, 0, 16, 2, C.woodDark);
  rect(img, 0, 2, 16, 1, C.wood);
  rect(img, 0, 13, 16, 3, C.stone);
  rect(img, 0, 13, 16, 1, C.stoneDark);
  for (let x = 1; x < 16; x += 5) rect(img, x, 14, 2, 1, C.stoneDark);
  return img;
}

function tileWindow(): PNG {
  const img = tileHouseBase();
  rect(img, 4, 3, 8, 9, C.woodDark);
  rect(img, 5, 4, 6, 7, C.glass);
  rect(img, 5, 4, 2, 2, C.glassLight);
  put(img, 6, 6, C.glassLight);
  rect(img, 7, 4, 1, 7, C.wood);
  rect(img, 5, 7, 6, 1, C.wood);
  rect(img, 3, 12, 10, 1, C.woodDark);
  return img;
}

function tileDoor(): PNG {
  const img = tileHouseBase();
  rect(img, 3, 3, 10, 12, C.woodDark);
  rect(img, 4, 4, 8, 11, C.doorWood);
  rect(img, 5, 5, 2, 4, C.doorDark);
  rect(img, 9, 5, 2, 4, C.doorDark);
  rect(img, 5, 10, 6, 4, C.doorDark);
  rect(img, 5, 10, 6, 1, C.wood);
  put(img, 10, 9, C.gold);
  return img;
}

function tileRoof(): PNG {
  const img = makeImage(16, 16);
  fill(img, C.roof);
  for (let y = 0; y < 16; y += 4) {
    rect(img, 0, y, 16, 1, C.roofDark);
    rect(img, 0, y + 1, 16, 1, C.roofLight);
    for (let x = y % 8 === 0 ? 3 : 7; x < 16; x += 8) {
      rect(img, x, y + 1, 1, 3, C.roofDark);
    }
  }
  return img;
}

function tileFence(): PNG {
  const img = baseGrass(61);
  for (const x of [2, 12]) {
    rect(img, x, 4, 2, 11, C.woodDark);
    rect(img, x, 4, 1, 11, C.wood);
    put(img, x, 3, C.woodLight);
  }
  for (const y of [7, 11]) {
    rect(img, 0, y, 16, 2, C.woodDark);
    rect(img, 0, y, 16, 1, C.woodLight);
  }
  return img;
}

function tileRock(): PNG {
  const img = baseGrass(71);
  ellipse(img, 8, 9, 6.2, 5.2, C.rockDark);
  ellipse(img, 8, 8.5, 5.4, 4.4, C.rock);
  ellipse(img, 6, 6.5, 2.2, 1.6, C.rockLight);
  ellipse(img, 10.5, 10.5, 1.8, 1.1, C.rockDark);
  put(img, 11, 6, C.rockLight);
  return img;
}

function tileBush(): PNG {
  const img = baseGrass(81);
  ellipse(img, 8, 9, 6.4, 5.4, C.leafDark);
  ellipse(img, 8, 8.5, 5.4, 4.4, C.leaf);
  ellipse(img, 5.5, 6.5, 2.2, 1.6, C.leafMid);
  ellipse(img, 10.5, 10, 2, 1.4, C.leafLight);
  for (const [x, y] of [
    [4, 9],
    [9, 6],
    [11, 10],
    [7, 11],
  ] as const) {
    put(img, x, y, C.berry);
    put(img, x, y + 1, C.berryDark);
  }
  return img;
}

function tileMoss(): PNG {
  const img = makeImage(16, 16);
  const base = rgb('#557d46');
  const dark = rgb('#40673b');
  const light = rgb('#7aa35c');
  const bright = rgb('#9cc474');
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = hash2(x, y, 91) % 29;
      put(img, x, y, h < 5 ? dark : h === 9 ? light : base);
    }
  }
  for (const [x, y] of [
    [3, 3],
    [9, 5],
    [13, 10],
    [5, 12],
    [10, 13],
  ] as const) {
    put(img, x, y, bright);
    put(img, x + 1, y + 1, light);
    put(img, x, y + 1, dark);
  }
  // Pequeños brotes
  put(img, 7, 8, bright);
  put(img, 7, 9, light);
  put(img, 12, 3, light);
  return img;
}

function tileMushroom(): PNG {
  const img = baseGrass(101);
  // Seta grande: tallo y sombrero rojo con lunares.
  const outline = rgb('#3a1f2b');
  ellipse(img, 8, 8, 7.4, 6.2, outline);
  ellipse(img, 8, 8, 6.4, 5.2, rgb('#d94b45'));
  ellipse(img, 6.2, 6.2, 3.0, 2.0, rgb('#f07a6a'));
  rect(img, 6, 11, 5, 5, outline);
  rect(img, 7, 11, 3, 5, rgb('#f1dfc2'));
  rect(img, 7, 15, 3, 1, rgb('#c9b08a'));
  for (const [x, y] of [
    [5, 7],
    [10, 6],
    [12, 9],
    [7, 10],
  ] as const) {
    rect(img, x, y, 2, 2, rgb('#fff3da'));
  }
  put(img, 4, 12, rgb('#4f9a48'));
  put(img, 11, 13, rgb('#4f9a48'));
  return img;
}

function tileBridge(): PNG {
  const img = makeImage(16, 16);
  fill(img, rgb('#6d4526'));
  for (let y = 0; y < 16; y += 4) {
    rect(img, 0, y, 16, 3, rgb('#b8834c'));
    rect(img, 0, y, 16, 1, rgb('#d3a064'));
    rect(img, 0, y + 3, 16, 1, rgb('#8a5e34'));
    for (let x = 2; x < 16; x += 5) put(img, x, y + 1, rgb('#6d4526'));
  }
  rect(img, 0, 0, 2, 16, rgb('#7b4d2b'));
  rect(img, 14, 0, 2, 16, rgb('#7b4d2b'));
  rect(img, 1, 0, 1, 16, rgb('#c9965b'));
  rect(img, 14, 0, 1, 16, rgb('#c9965b'));
  return img;
}

function tileCrystal(): PNG {
  const img = baseGrass(111);
  const line = rgb('#17345c');
  const mid = rgb('#4fc3e8');
  const light = rgb('#a8efff');
  const purple = rgb('#8f7de0');
  triangle(img, 8, 1, 4, 14, 12, 14, line);
  triangle(img, 8, 3, 5.5, 13, 10.5, 13, mid);
  triangle(img, 8, 3, 7.5, 12, 10.5, 13, light);
  triangle(img, 4, 7, 1, 15, 7, 15, line);
  triangle(img, 4, 8, 2.2, 14, 6, 14, purple);
  triangle(img, 12, 6, 9, 15, 15, 15, line);
  triangle(img, 12, 7.5, 10, 14, 13.5, 14, line);
  triangle(img, 12, 7.5, 11, 14, 13.5, 14, purple);
  for (const [x, y] of [
    [7, 6],
    [3, 11],
    [11, 9],
    [13, 10],
  ] as const) {
    put(img, x, y, rgb('#ffffff'));
  }
  return img;
}

function tileReeds(): PNG {
  const img = tileSand();
  const dark = rgb('#2d6b3c');
  const mid = rgb('#4a9b4e');
  const light = rgb('#8fd06d');
  for (const [x, h, top] of [
    [3, 11, true],
    [6, 9, false],
    [9, 12, true],
    [12, 8, false],
    [14, 10, true],
  ] as const) {
    const topY = 16 - h;
    rect(img, x, topY, 1, h, mid);
    put(img, x + 1, 16 - Math.floor(h * 0.75), light);
    put(img, x - 1, 16 - Math.floor(h * 0.55), light);
    if (top) {
      rect(img, x, topY, 2, 3, dark);
      put(img, x, topY, rgb('#7a5230'));
    }
  }
  return img;
}

function makeTile(ch: TileChar): PNG {
  switch (ch) {
    case '.':
      return baseGrass();
    case ',':
      return tileTallGrass();
    case 'p':
      return tilePath();
    case 'c':
      return tileCobble();
    case 'f':
      return tileFlowers();
    case 's':
      return tileSand();
    case 'w':
      return tileWater();
    case 'T':
      return tileTree();
    case 'H':
      return tileHouseBase();
    case 'W':
      return tileWindow();
    case 'D':
      return tileDoor();
    case 'R':
      return tileRoof();
    case 'F':
      return tileFence();
    case 'r':
      return tileRock();
    case 'b':
      return tileBush();
    case 'm':
      return tileMoss();
    case 'M':
      return tileMushroom();
    case 'P':
      return tileBridge();
    case 'K':
      return tileCrystal();
    case 'j':
      return tileReeds();
  }
}

function generateTileset(): void {
  const tileset = makeImage(TILE_LEGEND.length * 16, 16);
  // Fondo semitransparente para depuración (nunca se ve en el juego).
  TILE_LEGEND.forEach((tile, index) => {
    const image = makeTile(tile.char);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) put(tileset, index * 16 + x, y, getPixel(image, x, y));
    }
  });
  save('tileset.png', tileset);
}

/* ============================================================================
 * PERSONAJES 16×24 (4 direcciones × 4 frames)
 * ========================================================================== */

interface Palette {
  cap: RGBA;
  capDark: RGBA;
  shirt: RGBA;
  shirtDark: RGBA;
  pants: RGBA;
  pantsDark: RGBA;
  shoes: RGBA;
  hair: RGBA;
  pack: RGBA;
  packDark: RGBA;
}

const SKIN = rgb('#f0c399');
const SKIN_DARK = rgb('#cf9468');
const EYE = rgb('#241a22');
const OUTLINE = C.outline;

type SpriteStyle = 'm' | 'f';
type RoleStyle = 'warrior' | 'cleric' | 'assassin' | 'sorcerer' | 'archer' | 'gunslinger' | 'summoner';
const PLAYER_ROLES: RoleStyle[] = ['warrior', 'cleric', 'assassin', 'sorcerer', 'archer', 'gunslinger', 'summoner'];
const ROLE_OUTFITS: Record<RoleStyle, Partial<Palette>> = {
  warrior: {
    cap: rgb('#c7d0dc'), capDark: rgb('#7e8a99'),
    shirt: rgb('#b23a3a'), shirtDark: rgb('#7a2424'),
    pants: rgb('#3a3f4a'), pantsDark: rgb('#252932'),
    pack: rgb('#d4a64a'), packDark: rgb('#8f6a2b'),
  },
  cleric: {
    cap: rgb('#fff7e0'), capDark: rgb('#d8c79a'),
    shirt: rgb('#f6f0dc'), shirtDark: rgb('#cdbf9e'),
    pants: rgb('#e8d9b0'), pantsDark: rgb('#b8a57c'),
    pack: rgb('#f0c24f'), packDark: rgb('#b18425'),
  },
  assassin: {
    cap: rgb('#4a4a5a'), capDark: rgb('#2c2c38'),
    shirt: rgb('#35313f'), shirtDark: rgb('#211e28'),
    pants: rgb('#2b2933'), pantsDark: rgb('#1b1921'),
    pack: rgb('#8a4ab8'), packDark: rgb('#5f2f82'),
  },
  sorcerer: {
    cap: rgb('#6c45b8'), capDark: rgb('#452b7a'),
    shirt: rgb('#7d55c8'), shirtDark: rgb('#553394'),
    pants: rgb('#3a3155'), pantsDark: rgb('#28213c'),
    pack: rgb('#5bd7ff'), packDark: rgb('#2f92b8'),
  },
  archer: {
    cap: rgb('#3f8f5a'), capDark: rgb('#276040'),
    shirt: rgb('#5aa85a'), shirtDark: rgb('#37723c'),
    pants: rgb('#6a5236'), pantsDark: rgb('#483624'),
    pack: rgb('#d9b36a'), packDark: rgb('#9a7a3c'),
  },
  gunslinger: {
    cap: rgb('#7a5236'), capDark: rgb('#4f3420'),
    shirt: rgb('#a85a35'), shirtDark: rgb('#703a22'),
    pants: rgb('#3f3a4a'), pantsDark: rgb('#292631'),
    pack: rgb('#e0a24a'), packDark: rgb('#9f6a2a'),
  },
  summoner: {
    cap: rgb('#2f9aa8'), capDark: rgb('#1f6b77'),
    shirt: rgb('#3fb8c8'), shirtDark: rgb('#2b8594'),
    pants: rgb('#2f3f55'), pantsDark: rgb('#1f2a3a'),
    pack: rgb('#f4cf5e'), packDark: rgb('#b38b2e'),
  },
};
function paletteForRole(base: Palette, role?: RoleStyle): Palette {
  return role ? { ...base, ...ROLE_OUTFITS[role], hair: base.hair } : base;
}

const PLAYER_PALETTES: Palette[] = [
  {
    cap: rgb('#d94a3d'),
    capDark: rgb('#a52f2f'),
    shirt: rgb('#3f6fb8'),
    shirtDark: rgb('#2c4f8a'),
    pants: rgb('#39405c'),
    pantsDark: rgb('#282d43'),
    shoes: rgb('#2b2a31'),
    hair: rgb('#4b3122'),
    pack: rgb('#d6a04a'),
    packDark: rgb('#a8792f'),
  },
  {
    cap: rgb('#3f9c5a'),
    capDark: rgb('#2a7243'),
    shirt: rgb('#e0803e'),
    shirtDark: rgb('#b55c29'),
    pants: rgb('#56443a'),
    pantsDark: rgb('#3c2f29'),
    shoes: rgb('#2b2a31'),
    hair: rgb('#2f2b3a'),
    pack: rgb('#4b83b8'),
    packDark: rgb('#35618c'),
  },
  {
    cap: rgb('#7d58b8'),
    capDark: rgb('#5a3c8f'),
    shirt: rgb('#2e9690'),
    shirtDark: rgb('#1f6f6c'),
    pants: rgb('#3f3f4a'),
    pantsDark: rgb('#2c2c36'),
    shoes: rgb('#2b2a31'),
    hair: rgb('#8a5a2b'),
    pack: rgb('#c85f6d'),
    packDark: rgb('#984450'),
  },
];

function drawLegsFront(img: PNG, frame: number, pal: Palette): void {
  const legs: Array<{ y: number; h: number; shoeY: number }> = [
    { y: 17, h: 4, shoeY: 21 },
    { y: 17, h: 4, shoeY: 21 },
  ];
  if (frame === 1) {
    legs[0] = { y: 17, h: 5, shoeY: 22 };
    legs[1] = { y: 17, h: 3, shoeY: 20 };
  } else if (frame === 3) {
    legs[0] = { y: 17, h: 3, shoeY: 20 };
    legs[1] = { y: 17, h: 5, shoeY: 22 };
  }
  // pierna izquierda
  rect(img, 4, legs[0].y, 3, legs[0].h, pal.pants);
  rect(img, 4, legs[0].y, 1, legs[0].h, pal.pantsDark);
  rect(img, 3, legs[0].shoeY, 4, 2, pal.shoes);
  // pierna derecha
  rect(img, 9, legs[1].y, 3, legs[1].h, pal.pants);
  rect(img, 11, legs[1].y, 1, legs[1].h, pal.pantsDark);
  rect(img, 9, legs[1].shoeY, 4, 2, pal.shoes);
}

function drawArmsFront(img: PNG, frame: number, pal: Palette): void {
  const leftY = frame === 3 ? 11 : 12;
  const rightY = frame === 1 ? 11 : 12;
  // brazo izquierdo
  rect(img, 2, leftY, 2, 4, pal.shirt);
  rect(img, 2, leftY + 4, 2, 1, SKIN);
  // brazo derecho
  rect(img, 12, rightY, 2, 4, pal.shirtDark);
  rect(img, 12, rightY + 4, 2, 1, SKIN);
}

function drawFrontFrame(pal: Palette, up: boolean, frame: number, style: SpriteStyle = 'm', variant = 0, role?: RoleStyle): PNG {
  const img = makeImage(16, 24);
  drawLegsFront(img, frame, pal);

  // Torso con más volumen, cinturón y detalles por apariencia.
  rect(img, 4, 11, 8, 6, pal.shirt);
  rect(img, 4, 11, 1, 6, pal.shirtDark);
  rect(img, 11, 11, 1, 6, pal.shirtDark);
  rect(img, 6, 11, 4, 1, pal.shirtDark);
  rect(img, 7, 12, 1, 3, pal.shirtDark);
  rect(img, 5, 12, 1, 2, pal.shirt);
  rect(img, 4, 15, 8, 1, pal.packDark);
  put(img, 7, 15, C.gold);
  put(img, 8, 15, C.gold);
  rect(img, 4, 16, 8, 1, pal.pantsDark);
  drawArmsFront(img, frame, pal);
  // Variantes de equipamiento: 0 correas, 1 capa/hombros, 2 tabardo.
  if (variant === 0) {
    for (const [x, y] of [[5, 12], [6, 13], [7, 14], [8, 15]] as const) put(img, x, y, pal.pack);
    rect(img, 3, 11, 1, 2, pal.packDark);
    rect(img, 12, 11, 1, 2, pal.packDark);
  } else if (variant === 1) {
    rect(img, 1, 11, 2, 4, pal.pack);
    rect(img, 2, 11, 1, 4, pal.packDark);
    rect(img, 13, 11, 2, 4, pal.pack);
    rect(img, 13, 11, 1, 4, pal.packDark);
    rect(img, 4, 11, 2, 1, pal.shirtDark);
    rect(img, 10, 11, 2, 1, pal.shirtDark);
  } else {
    rect(img, 6, 11, 4, 5, pal.pack);
    rect(img, 7, 11, 2, 5, pal.packDark);
    rect(img, 3, 11, 2, 1, pal.packDark);
    rect(img, 11, 11, 2, 1, pal.packDark);
  }

  if (up) {
    // Mochila y nuca
    rect(img, 5, 11, 6, 4, pal.pack);
    rect(img, 6, 14, 4, 1, pal.packDark);
    rect(img, 5, 11, 1, 4, pal.packDark);
    if (style === 'f') {
      // Melena larga de espaldas
      rect(img, 3, 2, 10, 5, pal.hair);
      rect(img, 4, 2, 8, 1, pal.cap);
      rect(img, 2, 6, 2, 7, pal.hair);
      rect(img, 12, 6, 2, 7, pal.hair);
      rect(img, 3, 7, 10, 3, pal.hair);
      rect(img, 4, 9, 8, 1, pal.capDark);
      rect(img, 6, 10, 4, 1, SKIN_DARK);
      rect(img, 11, 4, 2, 2, pal.shirt);
    } else {
      rect(img, 3, 2, 10, 4, pal.cap);
      rect(img, 4, 2, 8, 1, pal.capDark);
      rect(img, 2, 5, 12, 2, pal.cap);
      rect(img, 2, 6, 12, 1, pal.capDark);
      rect(img, 3, 7, 10, 3, pal.hair);
      rect(img, 4, 9, 8, 1, pal.capDark);
      rect(img, 6, 10, 4, 1, SKIN_DARK);
    }
  } else if (style === 'f') {
    // Cabeza de frente con melena y cinta
    rect(img, 3, 2, 10, 5, pal.hair);
    rect(img, 4, 2, 8, 1, pal.cap);
    rect(img, 2, 5, 2, 8, pal.hair);
    rect(img, 12, 5, 2, 8, pal.hair);
    rect(img, 4, 6, 8, 1, pal.hair);
    rect(img, 4, 7, 1, 4, SKIN_DARK);
    rect(img, 11, 7, 1, 4, SKIN_DARK);
    rect(img, 5, 7, 6, 4, SKIN);
    rect(img, 5, 6, 6, 1, pal.hair);
    put(img, 6, 8, EYE);
    put(img, 9, 8, EYE);
    put(img, 6, 9, SKIN_DARK);
    put(img, 9, 9, SKIN_DARK);
    put(img, 7, 10, SKIN_DARK);
    put(img, 8, 10, SKIN_DARK);
    rect(img, 11, 3, 2, 2, pal.shirt);
    rect(img, 13, 5, 1, 4, pal.cap);
  } else {
    // Cabeza de frente con gorra
    rect(img, 2, 5, 12, 2, pal.cap);
    rect(img, 2, 6, 12, 1, pal.capDark);
    rect(img, 3, 2, 10, 4, pal.cap);
    rect(img, 4, 2, 8, 1, pal.capDark);
    rect(img, 3, 7, 2, 2, pal.hair);
    rect(img, 11, 7, 2, 2, pal.hair);
    rect(img, 5, 7, 6, 4, SKIN);
    rect(img, 4, 8, 1, 1, SKIN_DARK);
    rect(img, 11, 8, 1, 1, SKIN_DARK);
    put(img, 6, 8, EYE);
    put(img, 9, 8, EYE);
    put(img, 6, 9, SKIN_DARK);
    put(img, 9, 9, SKIN_DARK);
    put(img, 7, 10, SKIN_DARK);
    put(img, 8, 10, SKIN_DARK);
  }
  // Accesorios de cabeza distintos para que cada apariencia tenga silueta propia.
  if (variant === 1) {
    rect(img, 3, 2, 10, 2, pal.hair);
    rect(img, 3, 4, 10, 1, pal.cap);
    rect(img, 2, 4, 1, 2, pal.capDark);
    rect(img, 13, 4, 1, 2, pal.capDark);
    rect(img, 4, 2, 4, 1, pal.capDark);
  } else if (variant === 2) {
    triangle(img, 8, 0, 3, 5, 13, 5, pal.capDark);
    triangle(img, 8, 1, 4.5, 4.5, 11.5, 4.5, pal.cap);
    rect(img, 2, 5, 12, 1, pal.capDark);
    put(img, 7, 2, pal.pack);
    put(img, 8, 2, pal.packDark);
  }
  if (role === 'warrior') {
    rect(img, 2, 11, 3, 1, pal.cap);
    rect(img, 11, 11, 3, 1, pal.cap);
    rect(img, 7, 13, 2, 2, C.gold);
    rect(img, 7, 3, 2, 1, pal.capDark);
  } else if (role === 'cleric') {
    rect(img, 6, 12, 1, 4, C.gold);
    rect(img, 5, 13, 3, 1, C.gold);
    put(img, 8, 2, C.gold);
  } else if (role === 'assassin') {
    rect(img, 5, 9, 6, 1, pal.packDark);
    put(img, 4, 9, pal.packDark);
    put(img, 11, 9, pal.packDark);
    rect(img, 7, 12, 1, 3, pal.pack);
  } else if (role === 'sorcerer') {
    triangle(img, 8, 0, 3, 5, 13, 5, pal.capDark);
    triangle(img, 8, 1, 4.5, 4.5, 11.5, 4.5, pal.cap);
    rect(img, 2, 5, 12, 1, pal.capDark);
    put(img, 8, 2, C.gold);
    rect(img, 4, 13, 8, 1, pal.pack);
  } else if (role === 'archer') {
    put(img, 12, 2, pal.pack);
    put(img, 13, 1, pal.packDark);
    for (const [x, y] of [[4, 12], [5, 13], [6, 14]] as const) put(img, x, y, pal.packDark);
  } else if (role === 'gunslinger') {
    rect(img, 2, 4, 12, 1, pal.capDark);
    rect(img, 4, 1, 8, 3, pal.cap);
    rect(img, 5, 1, 6, 1, pal.pack);
    rect(img, 4, 14, 8, 2, pal.shirtDark);
  } else if (role === 'summoner') {
    rect(img, 4, 3, 8, 1, C.gold);
    rect(img, 7, 2, 2, 1, C.gold);
    rect(img, 6, 12, 4, 2, pal.pack);
    put(img, 7, 13, pal.packDark);
  }
  addOutline(img, OUTLINE);
  return img;
}

function drawLeftFrame(pal: Palette, frame: number, style: SpriteStyle = 'm', variant = 0, role?: RoleStyle): PNG {
  const img = makeImage(16, 24);
  // Piernas de perfil
  if (frame === 1) {
    rect(img, 9, 17, 3, 4, pal.pantsDark);
    rect(img, 9, 21, 4, 2, pal.shoes);
    rect(img, 3, 17, 3, 4, pal.pants);
    rect(img, 2, 21, 4, 2, pal.shoes);
  } else if (frame === 3) {
    rect(img, 8, 18, 3, 3, pal.pantsDark);
    rect(img, 9, 21, 4, 2, pal.shoes);
    rect(img, 5, 17, 3, 4, pal.pants);
    rect(img, 5, 21, 4, 2, pal.shoes);
  } else {
    rect(img, 8, 17, 3, 4, pal.pantsDark);
    rect(img, 9, 21, 4, 2, pal.shoes);
    rect(img, 5, 17, 3, 4, pal.pants);
    rect(img, 4, 21, 4, 2, pal.shoes);
  }

  if (style === 'f') {
    rect(img, 10, 6, 4, 8, pal.hair);
    rect(img, 12, 8, 2, 6, pal.hair);
    rect(img, 11, 8, 1, 5, pal.capDark);
  } else {
    rect(img, 11, 11, 2, 4, pal.pack);
    rect(img, 11, 14, 2, 1, pal.packDark);
  }

  // Torso de perfil con cinturón y variantes de espalda.
  rect(img, 5, 11, 6, 6, pal.shirt);
  rect(img, 10, 11, 1, 6, pal.shirtDark);
  rect(img, 6, 11, 3, 1, pal.shirtDark);
  rect(img, 5, 15, 6, 1, pal.packDark);
  put(img, 7, 15, C.gold);
  rect(img, 5, 16, 6, 1, pal.pantsDark);
  if (variant === 1) {
    rect(img, 10, 11, 2, 4, pal.pack);
    rect(img, 11, 11, 1, 4, pal.packDark);
  } else if (variant === 2) {
    rect(img, 6, 11, 1, 4, pal.pack);
    rect(img, 7, 12, 1, 3, pal.packDark);
  }

  // Brazo que se balancea
  if (frame === 1) {
    rect(img, 4, 12, 2, 4, pal.shirt);
    rect(img, 4, 16, 2, 1, SKIN);
  } else if (frame === 3) {
    rect(img, 8, 12, 2, 4, pal.shirtDark);
    rect(img, 8, 16, 2, 1, SKIN);
  } else {
    rect(img, 6, 12, 2, 4, pal.shirt);
    rect(img, 6, 16, 2, 1, SKIN);
  }

  if (style === 'f') {
    // Cabeza de perfil con melena y coleta
    rect(img, 4, 2, 8, 5, pal.hair);
    rect(img, 5, 2, 6, 1, pal.cap);
    rect(img, 8, 6, 4, 3, pal.hair);
    rect(img, 9, 8, 1, 4, pal.capDark);
    rect(img, 4, 7, 5, 4, SKIN);
    rect(img, 4, 6, 5, 1, pal.hair);
    rect(img, 8, 7, 1, 4, SKIN_DARK);
    put(img, 5, 8, EYE);
    put(img, 4, 10, SKIN_DARK);
  } else {
    // Cabeza mirando a la izquierda con gorra
    rect(img, 4, 2, 8, 4, pal.cap);
    rect(img, 5, 2, 6, 1, pal.capDark);
    rect(img, 1, 5, 6, 2, pal.cap);
    rect(img, 5, 6, 2, 1, pal.capDark);
    rect(img, 4, 7, 5, 4, SKIN);
    rect(img, 8, 6, 4, 5, pal.hair);
    rect(img, 8, 6, 1, 5, SKIN_DARK);
    rect(img, 9, 9, 3, 1, pal.capDark);
    put(img, 5, 8, EYE);
    put(img, 4, 10, SKIN_DARK);
    put(img, 8, 10, SKIN);
  }
  if (variant === 1) {
    rect(img, 4, 2, 8, 2, pal.hair);
    rect(img, 4, 4, 8, 1, pal.cap);
    rect(img, 3, 4, 1, 2, pal.capDark);
  } else if (variant === 2) {
    triangle(img, 8, 0, 3, 5, 13, 5, pal.capDark);
    triangle(img, 8, 1, 4.5, 4.5, 11.5, 4.5, pal.cap);
    rect(img, 2, 5, 12, 1, pal.capDark);
    put(img, 7, 2, pal.pack);
  }
  if (role === 'warrior') {
    rect(img, 5, 11, 2, 1, pal.cap);
    rect(img, 7, 13, 2, 2, C.gold);
  } else if (role === 'cleric') {
    rect(img, 6, 12, 1, 4, C.gold);
    rect(img, 5, 13, 3, 1, C.gold);
  } else if (role === 'assassin') {
    rect(img, 4, 9, 5, 1, pal.packDark);
    rect(img, 6, 12, 1, 3, pal.pack);
  } else if (role === 'sorcerer') {
    triangle(img, 8, 0, 3, 5, 13, 5, pal.capDark);
    triangle(img, 8, 1, 4.5, 4.5, 11.5, 4.5, pal.cap);
    rect(img, 2, 5, 12, 1, pal.capDark);
    put(img, 8, 2, C.gold);
  } else if (role === 'archer') {
    put(img, 9, 2, pal.pack);
    put(img, 10, 1, pal.packDark);
    put(img, 4, 13, pal.pack);
    put(img, 5, 14, pal.packDark);
  } else if (role === 'gunslinger') {
    rect(img, 2, 4, 12, 1, pal.capDark);
    rect(img, 4, 1, 8, 3, pal.cap);
    rect(img, 5, 1, 6, 1, pal.pack);
  } else if (role === 'summoner') {
    rect(img, 5, 3, 6, 1, C.gold);
    put(img, 8, 2, C.gold);
  }

  addOutline(img, OUTLINE);
  return img;
}

function makePlayerSheet(pal: Palette, style: SpriteStyle, variant = 0, role?: RoleStyle): PNG {
  const rolePal = paletteForRole(pal, role);
  const sheet = makeImage(64, 96);
  const frames: Record<'down' | 'left' | 'right' | 'up', PNG[]> = {
    down: [],
    left: [],
    right: [],
    up: [],
  };
  for (let f = 0; f < 4; f++) {
    frames.down.push(drawFrontFrame(rolePal, false, f, style, variant, role));
    const left = drawLeftFrame(rolePal, f, style, variant, role);
    frames.left.push(left);
    frames.right.push(flipHorizontal(left));
    frames.up.push(drawFrontFrame(rolePal, true, f, style, variant, role));
  }
  const order: Array<keyof typeof frames> = ['down', 'left', 'right', 'up'];
  order.forEach((dir, row) => {
    frames[dir].forEach((frame, col) => blit(sheet, frame, col * 16, row * 24));
  });
  return sheet;
}

/** Retrato 32×48 (2×) del frame idle mirando al frente para la UI. */
function makePortrait(pal: Palette, style: SpriteStyle, variant = 0, role?: RoleStyle): PNG {
  const frame = drawFrontFrame(paletteForRole(pal, role), false, 0, style, variant, role);
  const out = makeImage(32, 48);
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 16; x++) {
      const c = getPixel(frame, x, y);
      if (c[3] === 0) continue;
      rect(out, x * 2, y * 2, 2, 2, c);
    }
  }
  return out;
}

function makeHealer(): PNG {
  const img = makeImage(16, 24);
  const pal: Palette = {
    cap: rgb('#f8f5ef'),
    capDark: rgb('#e3d3dc'),
    shirt: rgb('#f8f5ef'),
    shirtDark: rgb('#dfd3dd'),
    pants: rgb('#e789a6'),
    pantsDark: rgb('#c45f85'),
    shoes: rgb('#e8e2dc'),
    hair: rgb('#8a5a3c'),
    pack: rgb('#e789a6'),
    packDark: rgb('#c45f85'),
  };
  // Vestido: piernas con falda rosa en lugar de pantalón
  rect(img, 4, 17, 8, 2, pal.pants);
  rect(img, 4, 19, 8, 1, pal.pantsDark);
  rect(img, 5, 20, 2, 2, SKIN);
  rect(img, 9, 20, 2, 2, SKIN);
  rect(img, 4, 22, 3, 1, pal.shoes);
  rect(img, 9, 22, 3, 1, pal.shoes);
  rect(img, 4, 11, 8, 6, pal.shirt);
  rect(img, 4, 11, 1, 6, pal.shirtDark);
  rect(img, 11, 11, 1, 6, pal.shirtDark);
  rect(img, 2, 12, 2, 4, pal.shirt);
  rect(img, 2, 16, 2, 1, SKIN);
  rect(img, 12, 12, 2, 4, pal.shirt);
  rect(img, 12, 16, 2, 1, SKIN);
  // Cruz roja en el pecho
  const red = rgb('#d9434e');
  rect(img, 7, 12, 2, 4, red);
  rect(img, 6, 13, 4, 2, red);
  // Cabeza
  rect(img, 2, 5, 12, 2, pal.cap);
  rect(img, 2, 6, 12, 1, pal.capDark);
  rect(img, 3, 2, 10, 4, pal.cap);
  rect(img, 4, 2, 8, 1, rgb('#ffffff'));
  rect(img, 4, 3, 3, 2, rgb('#f7d7de'));
  rect(img, 3, 7, 2, 2, pal.hair);
  rect(img, 11, 7, 2, 2, pal.hair);
  rect(img, 5, 7, 6, 4, SKIN);
  put(img, 6, 8, EYE);
  put(img, 9, 8, EYE);
  put(img, 6, 9, SKIN_DARK);
  put(img, 9, 9, SKIN_DARK);
  put(img, 7, 10, rgb('#c45f85'));
  put(img, 8, 10, rgb('#c45f85'));
  rect(img, 6, 4, 1, 2, red);
  rect(img, 5, 5, 3, 1, red);
  addOutline(img, OUTLINE);
  return img;
}

function makeBoard(): PNG {
  const img = makeImage(16, 24);
  // Postes
  rect(img, 3, 12, 2, 11, C.woodDark);
  rect(img, 3, 12, 1, 11, C.wood);
  rect(img, 11, 12, 2, 11, C.woodDark);
  rect(img, 11, 12, 1, 11, C.wood);
  // Tejadillo azul
  rect(img, 1, 2, 14, 2, rgb('#3b6ea5'));
  rect(img, 2, 1, 12, 1, rgb('#5b90c7'));
  rect(img, 0, 4, 16, 1, rgb('#284f7a'));
  // Tablón
  rect(img, 1, 5, 14, 11, C.woodDark);
  rect(img, 2, 6, 12, 9, C.wood);
  for (let y = 7; y < 15; y += 3) rect(img, 2, y, 12, 1, C.woodDark);
  // Notas
  const paper = rgb('#fff4d6');
  const paper2 = rgb('#ffe6a8');
  rect(img, 3, 7, 4, 4, paper);
  rect(img, 4, 8, 2, 1, rgb('#a08e78'));
  rect(img, 4, 10, 2, 1, rgb('#a08e78'));
  put(img, 5, 7, rgb('#d9434e'));
  rect(img, 9, 8, 4, 3, paper2);
  rect(img, 10, 9, 2, 1, rgb('#a08e78'));
  put(img, 11, 8, rgb('#3b6ea5'));
  rect(img, 9, 12, 4, 3, paper);
  rect(img, 10, 13, 2, 1, rgb('#a08e78'));
  put(img, 11, 12, C.berry);
  addOutline(img, OUTLINE);
  return img;
}

/* ============================================================================
 * CRIATURAS 32×32 + overworld 16×16 × 2 frames
 * ========================================================================== */

const CREATURE_OUTLINE = rgb('#2b1c29');

interface CreaturePalette {
  line: RGBA;
  body: RGBA;
  bodyDark: RGBA;
  bodyLight: RGBA;
  belly: RGBA;
  bellyLight: RGBA;
  accent: RGBA;
  accentDark: RGBA;
  cheek: RGBA;
  eyeWhite: RGBA;
  pupil: RGBA;
}

const EYE_WHITE = rgb('#ffffff');
const PUPIL = rgb('#241a28');

function drawEyes(
  img: PNG,
  leftX: number,
  rightX: number,
  y: number,
  rx = 2.6,
  ry = 3.1,
  pupilOffsetX = 1,
  pupilOffsetY = 1,
): void {
  ellipse(img, leftX, y, rx, ry, EYE_WHITE);
  ellipse(img, rightX, y, rx, ry, EYE_WHITE);
  ellipse(img, leftX + pupilOffsetX, y + pupilOffsetY, rx * 0.52, ry * 0.58, PUPIL);
  ellipse(img, rightX + pupilOffsetX, y + pupilOffsetY, rx * 0.52, ry * 0.58, PUPIL);
  put(img, leftX - 1, y - 1, EYE_WHITE);
  put(img, rightX - 1, y - 1, EYE_WHITE);
}

function drawHojaverde(): PNG {
  const img = makeImage(32, 32);
  const p: CreaturePalette = {
    line: rgb('#1d4b2c'),
    body: rgb('#5dbb5d'),
    bodyDark: rgb('#3d944f'),
    bodyLight: rgb('#7fd46c'),
    belly: rgb('#b6e58c'),
    bellyLight: rgb('#dcf5b9'),
    accent: rgb('#9be262'),
    accentDark: rgb('#4d9c4a'),
    cheek: rgb('#f2a78f'),
    eyeWhite: EYE_WHITE,
    pupil: PUPIL,
  };

  // Hoja y tallo en la cabeza (detrás del cuerpo)
  ellipse(img, 10.5, 6.5, 5.2, 3.1, p.accentDark);
  ellipse(img, 10.5, 6.2, 4.4, 2.4, p.accent);
  ellipse(img, 21.5, 5.2, 5.2, 3.1, p.accentDark);
  ellipse(img, 21.5, 4.9, 4.4, 2.4, p.bodyLight);
  line(img, 15, 13, 16, 5, p.accentDark);
  line(img, 16, 13, 16, 4, p.bodyDark);
  line(img, 12, 6, 15, 9, p.accentDark);
  line(img, 20, 5, 17, 8, p.bodyDark);
  // Tallo principal
  rect(img, 15, 9, 2, 5, p.accentDark);

  // Patitas
  ellipse(img, 10, 29, 3.4, 2.2, p.bodyDark);
  ellipse(img, 22, 29, 3.4, 2.2, p.bodyDark);

  // Cuerpo redondeado
  ellipse(img, 16, 21, 11.5, 10, p.bodyDark);
  ellipse(img, 16, 20.5, 10.6, 9.2, p.body);
  ellipse(img, 16, 25, 7.2, 5, p.belly);
  ellipse(img, 16, 24.2, 5.6, 3.3, p.bellyLight);
  ellipse(img, 10.5, 16.5, 4.2, 2.3, p.bodyLight);
  ellipse(img, 7.5, 20, 1.6, 2.4, p.bodyDark);
  ellipse(img, 24.5, 20, 1.6, 2.4, p.bodyDark);
  // Manchas
  ellipse(img, 25, 24, 1.8, 1.2, p.bodyDark);
  ellipse(img, 6.5, 24, 1.4, 1.1, p.bodyDark);

  // Cara
  drawEyes(img, 11, 21, 20, 2.7, 3.2);
  ellipse(img, 5.8, 24, 1.7, 1.0, p.cheek);
  ellipse(img, 26.2, 24, 1.7, 1.0, p.cheek);
  put(img, 15, 25, p.line);
  put(img, 16, 26, p.line);
  put(img, 17, 25, p.line);

  addOutline(img, CREATURE_OUTLINE);
  return img;
}

function drawBrasita(): PNG {
  const img = makeImage(32, 32);
  const p = {
    line: rgb('#6b2420'),
    body: rgb('#f07d3c'),
    bodyDark: rgb('#c9552a'),
    bodyLight: rgb('#ffb45c'),
    belly: rgb('#ffe2aa'),
    bellyLight: rgb('#fff2d2'),
    flame: rgb('#ffd447'),
    flameLight: rgb('#fff3a6'),
    flameRed: rgb('#e84f2c'),
    cheek: rgb('#e84f2c'),
  };

  // Cola con llama (detrás, a la derecha)
  ellipse(img, 27.5, 18.5, 3.8, 5.6, p.flameRed);
  ellipse(img, 27.8, 19, 2.8, 4.3, p.flame);
  ellipse(img, 28, 20, 1.5, 2.6, p.flameLight);

  // Orejas triangulares
  triangle(img, 7.5, 15, 8.5, 6, 14.5, 12.5, p.body);
  triangle(img, 8.6, 13, 9.2, 8, 12.3, 12, p.bodyLight);
  triangle(img, 17.5, 12.5, 23.5, 6, 24.5, 15, p.body);
  triangle(img, 19.7, 12, 22.8, 8, 23.4, 13, p.bodyLight);

  // Patitas
  ellipse(img, 9.5, 29, 3.2, 1.9, p.bodyDark);
  ellipse(img, 20.5, 29, 3.2, 1.9, p.bodyDark);

  // Cuerpo
  ellipse(img, 15, 21.2, 11.4, 9.8, p.bodyDark);
  ellipse(img, 15, 20.8, 10.4, 8.8, p.body);
  ellipse(img, 15, 25, 6.8, 4.4, p.belly);
  ellipse(img, 15, 24.2, 5.2, 2.8, p.bellyLight);
  ellipse(img, 11, 16, 4, 2.1, p.bodyLight);
  ellipse(img, 25, 23, 1.6, 2.2, p.bodyDark);
  ellipse(img, 5.5, 22, 1.4, 2.2, p.bodyDark);

  // Mechón de fuego entre las orejas
  ellipse(img, 15.5, 8, 3.6, 5.8, p.flameRed);
  ellipse(img, 15.5, 8.6, 2.7, 4.6, p.flame);
  ellipse(img, 15.5, 9.4, 1.5, 2.8, p.flameLight);

  // Cara
  drawEyes(img, 9.5, 20.5, 19.5, 2.8, 3.2);
  ellipse(img, 4.6, 23.5, 1.7, 1.0, p.cheek);
  ellipse(img, 25.4, 23.5, 1.7, 1.0, p.cheek);
  put(img, 14, 25, p.line);
  put(img, 15, 26, p.line);
  put(img, 16, 26, p.line);
  put(img, 17, 25, p.line);

  addOutline(img, CREATURE_OUTLINE);
  return img;
}

function drawCharquito(): PNG {
  const img = makeImage(32, 32);
  const p = {
    line: rgb('#17345c'),
    body: rgb('#4aa0e2'),
    bodyDark: rgb('#2f7cc2'),
    bodyLight: rgb('#86cdf5'),
    belly: rgb('#d8f1ff'),
    bellyLight: rgb('#f0faff'),
    fin: rgb('#6fd0e8'),
    finDark: rgb('#3e9ec8'),
    cheek: rgb('#f29bb0'),
  };

  // Aletas laterales
  ellipse(img, 4.5, 22, 3.3, 4.8, p.finDark);
  ellipse(img, 4.2, 22, 2.5, 4.0, p.fin);
  ellipse(img, 27.5, 22, 3.3, 4.8, p.finDark);
  ellipse(img, 27.8, 22, 2.5, 4.0, p.fin);

  // Gota: punta y cuerpo
  triangle(img, 16, 3, 9.5, 17, 22.5, 17, p.bodyDark);
  ellipse(img, 16, 21, 11.4, 9.8, p.bodyDark);
  triangle(img, 16, 5, 11.5, 17, 20.5, 17, p.body);
  ellipse(img, 16, 20.5, 10.4, 8.9, p.body);
  // Brillo superior izquierdo
  ellipse(img, 11.8, 14.5, 3.0, 2.2, p.bodyLight);
  ellipse(img, 10.5, 13.8, 1.4, 1.0, p.bellyLight);
  // Aletita superior
  ellipse(img, 16, 5, 2.2, 3.4, p.fin);
  ellipse(img, 16, 6, 1.2, 2.1, p.bellyLight);

  // Barriga
  ellipse(img, 16, 25, 6.7, 4.2, p.belly);
  ellipse(img, 16, 24.2, 4.9, 2.6, p.bellyLight);
  // Costados
  ellipse(img, 6.3, 21.5, 1.5, 2.2, p.bodyDark);
  ellipse(img, 25.7, 21.5, 1.5, 2.2, p.bodyDark);

  // Cara
  drawEyes(img, 10, 22, 20, 2.9, 3.4);
  ellipse(img, 4.8, 24.5, 1.6, 1.0, p.cheek);
  ellipse(img, 26.2, 24.5, 1.6, 1.0, p.cheek);
  put(img, 15, 25, p.line);
  put(img, 16, 26, p.line);
  put(img, 17, 25, p.line);

  // Burbujas
  ellipse(img, 27.5, 8.5, 2.2, 2.2, p.bodyLight);
  put(img, 26, 8, p.bellyLight);
  ellipse(img, 28, 14, 1.4, 1.4, p.bodyLight);
  ellipse(img, 24, 4.5, 1.2, 1.2, p.bodyLight);

  addOutline(img, CREATURE_OUTLINE);
  return img;
}

function makeOverworldSheet(battle: PNG): PNG {
  const sheet = makeImage(32, 16);
  const frameA = shrinkTo16(battle, 1);
  const frameB = shrinkTo16(battle, 0);
  blit(sheet, frameA, 0, 0);
  blit(sheet, frameB, 16, 0);
  return sheet;
}

/* ============================================================================
 * BAYAS
 * ========================================================================== */

function makeBerry(full: boolean): PNG {
  const img = makeImage(16, 16);
  const dark = rgb('#1d4b2c');
  const mid = rgb('#2f8a43');
  const light = rgb('#56b65a');
  ellipse(img, 8, 9, 6.4, 5.6, dark);
  ellipse(img, 8, 8.5, 5.5, 4.7, mid);
  ellipse(img, 5.5, 6.5, 2.4, 1.8, light);
  ellipse(img, 10.8, 10.2, 2, 1.5, light);
  if (full) {
    for (const [x, y] of [
      [4, 8],
      [9, 6],
      [11, 10],
      [6, 11],
      [8, 9],
    ] as const) {
      put(img, x, y, C.berry);
      put(img, x, y + 1, C.berryDark);
      put(img, x - 1, y, rgb('#ff7b6e'));
    }
  }
  addOutline(img, C.outline);
  return img;
}

/* ============================================================================
 * NPCs ADICIONALES
 * ========================================================================== */

interface NpcLook {
  cap: string;
  capDark: string;
  shirt: string;
  shirtDark: string;
  pants: string;
  pantsDark: string;
  hair: string;
  shoes: string;
  accent: string;
  accessory: 'cross' | 'coin' | 'leaf' | 'drop' | 'hammer';
}

function makeNpc(def: NpcLook): PNG {
  const img = makeImage(16, 24);
  const pal: Palette = {
    cap: rgb(def.cap),
    capDark: rgb(def.capDark),
    shirt: rgb(def.shirt),
    shirtDark: rgb(def.shirtDark),
    pants: rgb(def.pants),
    pantsDark: rgb(def.pantsDark),
    shoes: rgb(def.shoes),
    hair: rgb(def.hair),
    pack: rgb(def.accent),
    packDark: rgb(def.shirtDark),
  };
  // Vestido/túnica con piernas
  rect(img, 4, 17, 8, 2, pal.pants);
  rect(img, 4, 19, 8, 1, pal.pantsDark);
  rect(img, 5, 20, 2, 2, SKIN);
  rect(img, 9, 20, 2, 2, SKIN);
  rect(img, 4, 22, 3, 1, pal.shoes);
  rect(img, 9, 22, 3, 1, pal.shoes);
  rect(img, 4, 11, 8, 6, pal.shirt);
  rect(img, 4, 11, 1, 6, pal.shirtDark);
  rect(img, 11, 11, 1, 6, pal.shirtDark);
  rect(img, 2, 12, 2, 4, pal.shirt);
  rect(img, 2, 16, 2, 1, SKIN);
  rect(img, 12, 12, 2, 4, pal.shirt);
  rect(img, 12, 16, 2, 1, SKIN);
  const accent = rgb(def.accent);
  const red = rgb('#d9434e');
  const gold = rgb('#f4cf5e');
  if (def.accessory === 'cross') {
    rect(img, 7, 12, 2, 4, red);
    rect(img, 6, 13, 4, 2, red);
  } else if (def.accessory === 'coin') {
    ellipse(img, 8, 13.5, 2.6, 2.6, rgb('#6a4a18'));
    ellipse(img, 8, 13.5, 1.9, 1.9, gold);
    put(img, 7, 12, rgb('#fff3b0'));
    rect(img, 11, 13, 2, 3, rgb('#8a5a2b'));
  } else if (def.accessory === 'leaf') {
    ellipse(img, 8, 13, 2.6, 1.6, rgb('#9be27a'));
    ellipse(img, 8, 13, 1.8, 0.9, rgb('#d7f5a8'));
    rect(img, 7, 14, 1, 2, rgb('#3d7a3a'));
  } else if (def.accessory === 'drop') {
    ellipse(img, 8, 14, 2.1, 2.4, rgb('#4aa8e0'));
    triangle(img, 8, 10, 5.8, 13, 10.2, 13, rgb('#4aa8e0'));
    put(img, 7, 13, rgb('#d8f4ff'));
  } else {
    // Martillo cruzado
    rect(img, 5, 12, 5, 2, rgb('#b8c0c8'));
    rect(img, 5, 12, 5, 1, rgb('#eef3f7'));
    rect(img, 8, 13, 1, 4, rgb('#8a5a2b'));
    put(img, 9, 12, rgb('#6f7982'));
  }
  // Cabeza
  rect(img, 2, 5, 12, 2, pal.cap);
  rect(img, 2, 6, 12, 1, pal.capDark);
  rect(img, 3, 2, 10, 4, pal.cap);
  rect(img, 4, 2, 8, 1, pal.capDark);
  if (def.accessory === 'hammer') {
    rect(img, 6, 3, 4, 1, accent);
  }
  rect(img, 3, 7, 2, 2, pal.hair);
  rect(img, 11, 7, 2, 2, pal.hair);
  rect(img, 5, 7, 6, 4, SKIN);
  put(img, 6, 8, EYE);
  put(img, 9, 8, EYE);
  put(img, 6, 9, SKIN_DARK);
  put(img, 9, 9, SKIN_DARK);
  put(img, 7, 10, SKIN_DARK);
  put(img, 8, 10, SKIN_DARK);
  addOutline(img, OUTLINE);
  return img;
}

const NPC_DEFS: Record<string, NpcLook> = {
  npc_healer: {
    cap: '#f8f5ef', capDark: '#e3d3dc', shirt: '#f8f5ef', shirtDark: '#dfd3dd',
    pants: '#e789a6', pantsDark: '#c45f85', hair: '#8a5a3c', shoes: '#e8e2dc', accent: '#d9434e', accessory: 'cross',
  },
  npc_merchant: {
    cap: '#e8b63b', capDark: '#a8781c', shirt: '#8a5fb8', shirtDark: '#5f3f8a',
    pants: '#5b4636', pantsDark: '#3c2e24', hair: '#3a2a25', shoes: '#2b2a31', accent: '#f4cf5e', accessory: 'coin',
  },
  npc_ranger: {
    cap: '#3f8f5a', capDark: '#276040', shirt: '#4f9f6a', shirtDark: '#2f6f4a',
    pants: '#6a5236', pantsDark: '#483624', hair: '#8a5a2b', shoes: '#3a2e24', accent: '#9be27a', accessory: 'leaf',
  },
  npc_hermit: {
    cap: '#5a7fa8', capDark: '#36557c', shirt: '#3f8890', shirtDark: '#28626b',
    pants: '#4a5568', pantsDark: '#30384a', hair: '#d8d8d2', shoes: '#2b2a31', accent: '#7fe3ff', accessory: 'drop',
  },
  npc_smith_moss: {
    cap: '#7a4a2a', capDark: '#4f2e1a', shirt: '#b8643c', shirtDark: '#7c3e22',
    pants: '#4a3b32', pantsDark: '#30261f', hair: '#2f211c', shoes: '#2b2a31', accent: '#c9d1d8', accessory: 'hammer',
  },
  npc_smith_lake: {
    cap: '#4a6a8a', capDark: '#2e4866', shirt: '#c96a3f', shirtDark: '#8e4424',
    pants: '#3f3f4a', pantsDark: '#2a2a33', hair: '#9a9a9a', shoes: '#2b2a31', accent: '#e0e6ec', accessory: 'hammer',
  },
};

/* ============================================================================
 * CRIATURAS NUEVAS: Musgolín, Espinillo, Chispín, Burbujín
 * ========================================================================== */

function drawMusgolin(): PNG {
  const img = makeImage(32, 32);
  // Seta en la cabeza (detrás del cuerpo)
  ellipse(img, 16, 7.5, 9.2, 5.4, rgb('#4a2f23'));
  ellipse(img, 16, 7, 8.2, 4.5, rgb('#b85c42'));
  ellipse(img, 12, 5.2, 3.2, 1.6, rgb('#d97a55'));
  for (const [x, y] of [[9.5, 7], [16, 4.8], [22, 7.5], [13, 9], [19.5, 5.8]] as const) {
    ellipse(img, x, y, 1.3, 1.0, rgb('#fff0d4'));
  }
  rect(img, 14, 10, 4, 5, rgb('#d9c7a3'));
  // Patitas
  ellipse(img, 10, 29, 3.3, 2.0, rgb('#4f6f3a'));
  ellipse(img, 22, 29, 3.3, 2.0, rgb('#4f6f3a'));
  // Cuerpo de musgo
  ellipse(img, 16, 21, 11.2, 9.5, rgb('#4f6f3a'));
  ellipse(img, 16, 20.5, 10.2, 8.6, rgb('#7fa25a'));
  ellipse(img, 16, 25, 6.6, 4.3, rgb('#c7d697'));
  ellipse(img, 16, 24.2, 5.0, 2.8, rgb('#e3edbf'));
  ellipse(img, 10.5, 16.5, 3.8, 2.2, rgb('#a9c97a'));
  ellipse(img, 25.2, 23.5, 1.7, 2.2, rgb('#5f7f44'));
  ellipse(img, 6.4, 22.5, 1.5, 2.0, rgb('#5f7f44'));
  // Musgo extra
  ellipse(img, 9, 23.5, 1.6, 1.0, rgb('#6f9450'));
  ellipse(img, 23.5, 17.2, 1.5, 1.0, rgb('#6f9450'));
  // Cara
  drawEyes(img, 11, 21, 20, 2.7, 3.2);
  ellipse(img, 5.8, 24, 1.7, 1.0, rgb('#f2a78f'));
  ellipse(img, 26.2, 24, 1.7, 1.0, rgb('#f2a78f'));
  put(img, 15, 25, rgb('#36512c'));
  put(img, 16, 26, rgb('#36512c'));
  put(img, 17, 25, rgb('#36512c'));
  addOutline(img, CREATURE_OUTLINE);
  return img;
}

function drawEspinillo(): PNG {
  const img = makeImage(32, 32);
  const spikeDark = rgb('#3f4a24');
  const spikeMid = rgb('#6c7d35');
  const spikeLight = rgb('#b8c967');
  // Púas de la espalda
  const spikes: Array<[number, number, number, number, number, number]> = [
    [16, 2, 11.5, 11, 20.5, 11],
    [8, 6, 7, 15, 14, 12],
    [24, 6, 18, 12, 25, 15],
    [3, 13, 8, 18, 10, 13],
    [29, 13, 22, 13, 24, 18],
  ];
  for (const [x1, y1, x2, y2, x3, y3] of spikes) {
    triangle(img, x1, y1, x2, y2, x3, y3, spikeDark);
    triangle(img, (x1 + x2 + x3) / 3 + 0.5, (y1 + y2 + y3) / 3 - 0.5, (x1 + x2) / 2, (y1 + y2) / 2, (x1 + x3) / 2, (y1 + y3) / 2, spikeMid);
  }
  for (const [x, y] of [[16, 3], [8, 7], [24, 7], [4, 13], [28, 13]] as const) put(img, x, y, spikeLight);
  // Patitas
  ellipse(img, 10, 29, 3.2, 1.9, rgb('#4e5a2a'));
  ellipse(img, 22, 29, 3.2, 1.9, rgb('#4e5a2a'));
  // Cuerpo
  ellipse(img, 16, 22, 10.4, 8.2, rgb('#4e5a2a'));
  ellipse(img, 16, 21.5, 9.4, 7.2, rgb('#8b9f45'));
  ellipse(img, 16, 25.4, 6.4, 3.9, rgb('#f1e2ad'));
  ellipse(img, 16, 24.8, 5.0, 2.7, rgb('#fff3cf'));
  ellipse(img, 10.8, 17.6, 3.4, 1.9, spikeLight);
  ellipse(img, 24.6, 21.5, 1.6, 2.0, rgb('#6c7d35'));
  ellipse(img, 6.4, 21.5, 1.5, 2.0, rgb('#6c7d35'));
  // Púas frontales pequeñas
  triangle(img, 15, 13, 13.5, 17, 16.5, 17, spikeDark);
  triangle(img, 20.5, 15, 19, 18.5, 22, 18.5, spikeDark);
  // Cara
  drawEyes(img, 11, 21, 20.2, 2.6, 3.1);
  ellipse(img, 5.8, 24.2, 1.6, 0.9, rgb('#f2a78f'));
  ellipse(img, 26.2, 24.2, 1.6, 0.9, rgb('#f2a78f'));
  put(img, 15, 25, rgb('#3f4a24'));
  put(img, 16, 26, rgb('#3f4a24'));
  put(img, 17, 25, rgb('#3f4a24'));
  addOutline(img, CREATURE_OUTLINE);
  return img;
}

function drawChispin(): PNG {
  const img = makeImage(32, 32);
  const dark = rgb('#b85a1f');
  const body = rgb('#ffd23e');
  const light = rgb('#fff08a');
  // Cola rayo
  triangle(img, 24, 23, 30, 16, 28, 22, rgb('#ffb02e'));
  triangle(img, 28, 22, 31, 13, 29, 23, rgb('#ffe45c'));
  triangle(img, 25, 24, 31, 22, 27, 28, rgb('#ffb02e'));
  // Orejas
  triangle(img, 7.5, 15, 7, 4.5, 13.5, 12, dark);
  triangle(img, 8.5, 13.5, 8, 7, 11.5, 11.5, body);
  triangle(img, 18.5, 12, 25, 4.5, 24.5, 15, dark);
  triangle(img, 20.5, 11.5, 23.6, 7, 23.4, 13.5, body);
  // Patitas
  ellipse(img, 10, 29.2, 3.1, 1.8, dark);
  ellipse(img, 21, 29.2, 3.1, 1.8, dark);
  // Cuerpo
  ellipse(img, 15.2, 21.4, 10.3, 8.9, dark);
  ellipse(img, 15.2, 21, 9.3, 7.9, body);
  ellipse(img, 15.2, 25.2, 6.1, 3.9, rgb('#fff2b0'));
  ellipse(img, 15.2, 24.5, 4.7, 2.6, rgb('#fffbe0'));
  ellipse(img, 10.6, 16.8, 3.6, 2.0, light);
  ellipse(img, 24.4, 21, 1.5, 2.0, rgb('#e89a2a'));
  ellipse(img, 5.9, 21, 1.4, 2.0, rgb('#e89a2a'));
  // Cara
  drawEyes(img, 10.2, 20.4, 20, 2.7, 3.2);
  ellipse(img, 5.2, 23.8, 1.6, 0.9, rgb('#e85440'));
  ellipse(img, 25.2, 23.8, 1.6, 0.9, rgb('#e85440'));
  put(img, 14, 25, rgb('#8a3c14'));
  put(img, 15, 26, rgb('#8a3c14'));
  put(img, 16, 26, rgb('#8a3c14'));
  put(img, 17, 25, rgb('#8a3c14'));
  addOutline(img, CREATURE_OUTLINE);
  return img;
}

function drawBurbujin(): PNG {
  const img = makeImage(32, 32);
  const dark = rgb('#216f95');
  const body = rgb('#45b6d9');
  const light = rgb('#9be4f5');
  // Aletas laterales
  ellipse(img, 4.2, 22, 3.2, 4.5, dark);
  ellipse(img, 4, 22, 2.3, 3.7, rgb('#5fc6dd'));
  ellipse(img, 27.8, 22, 3.2, 4.5, dark);
  ellipse(img, 28, 22, 2.3, 3.7, rgb('#5fc6dd'));
  // Cresta / gota
  triangle(img, 16, 2.5, 10, 16, 22, 16, dark);
  ellipse(img, 16, 21, 11.2, 9.4, dark);
  triangle(img, 16, 4.5, 11.8, 16, 20.2, 16, body);
  ellipse(img, 16, 20.5, 10.2, 8.4, body);
  // Brillo y barriga
  ellipse(img, 11.5, 14.8, 3.0, 2.2, light);
  ellipse(img, 10.2, 14, 1.4, 0.9, rgb('#e2f8ff'));
  ellipse(img, 16, 25, 6.6, 4.1, rgb('#e2f8ff'));
  ellipse(img, 16, 24.2, 4.8, 2.6, rgb('#f5fcff'));
  ellipse(img, 6.2, 21.5, 1.5, 2.1, rgb('#2b8cb8'));
  ellipse(img, 25.8, 21.5, 1.5, 2.1, rgb('#2b8cb8'));
  // Cara
  drawEyes(img, 10, 22, 20, 2.9, 3.4);
  ellipse(img, 4.9, 24.4, 1.6, 1.0, rgb('#f2a0b5'));
  ellipse(img, 27.1, 24.4, 1.6, 1.0, rgb('#f2a0b5'));
  put(img, 15, 25, rgb('#17496b'));
  put(img, 16, 26, rgb('#17496b'));
  put(img, 17, 25, rgb('#17496b'));
  // Burbujas
  ellipse(img, 27.8, 8, 2.4, 2.4, rgb('#7fe3ff'));
  put(img, 26, 7, rgb('#ffffff'));
  ellipse(img, 29, 13.5, 1.5, 1.5, rgb('#7fe3ff'));
  ellipse(img, 23.5, 4.5, 1.2, 1.2, rgb('#7fe3ff'));
  addOutline(img, CREATURE_OUTLINE);
  return img;
}

/* ============================================================================
 * ICONOS DE ARMA Y EFECTOS
 * ========================================================================== */

function makeWeaponIcon(id: 'sword' | 'knife' | 'stars' | 'wand' | 'bow' | 'gun' | 'grimoire'): PNG {
  const img = makeImage(20, 20);
  const dark = rgb('#2a2230');
  const steel = rgb('#d9e2ec');
  const steelLight = rgb('#ffffff');
  const wood = rgb('#8a5a2b');
  const gold = rgb('#f4cf5e');
  if (id === 'sword') {
    line(img, 7, 13, 17, 3, dark);
    line(img, 8, 14, 18, 4, steel);
    line(img, 9, 13, 17, 5, steelLight);
    line(img, 5, 12, 9, 16, dark);
    line(img, 6, 12, 10, 16, gold);
    line(img, 6, 15, 3, 18, dark);
    line(img, 5, 14, 2, 17, wood);
    rect(img, 1, 17, 3, 2, gold);
  } else if (id === 'knife') {
    line(img, 8, 12, 16, 4, dark);
    line(img, 9, 13, 17, 5, steel);
    line(img, 9, 11, 15, 5, steelLight);
    line(img, 5, 12, 9, 16, dark);
    line(img, 6, 12, 9, 15, gold);
    line(img, 7, 14, 3, 18, dark);
    line(img, 6, 13, 2, 17, wood);
    rect(img, 1, 17, 3, 2, gold);
  } else if (id === 'wand') {
    line(img, 3, 18, 13, 8, dark);
    line(img, 3, 17, 12, 8, wood);
    line(img, 4, 17, 12, 9, rgb('#b9813d'));
    ellipse(img, 14.5, 6, 4.4, 4.4, dark);
    ellipse(img, 14.5, 6, 3.4, 3.4, rgb('#9a6cff'));
    ellipse(img, 14.5, 6, 2.0, 2.0, rgb('#d7c4ff'));
    put(img, 13, 4, rgb('#ffffff'));
    put(img, 5, 10, gold);
    put(img, 10, 16, gold);
  } else if (id === 'bow') {
    const curve: Array<[number, number]> = [
      [7, 2],
      [4, 5],
      [2, 8],
      [2, 11],
      [4, 14],
      [7, 17],
      [10, 14],
      [12, 10],
      [10, 5],
    ];
    for (let i = 0; i < curve.length; i++) {
      const [x, y] = curve[i];
      rect(img, x, y, 2, 2, dark);
      if (i > 0) line(img, curve[i - 1][0] + 1, curve[i - 1][1] + 1, x + 1, y + 1, dark);
    }
    for (let i = 1; i < curve.length - 1; i += 1) {
      const [x, y] = curve[i];
      rect(img, x, y, 1, 1, wood);
    }
    rect(img, 7, 2, 1, 16, rgb('#f4ead2'));
    put(img, 7, 2, steelLight);
    put(img, 7, 17, steelLight);
    line(img, 7, 10, 15, 10, steel);
    triangle(img, 14, 8.5, 18, 10, 14, 11.5, steelLight);
    put(img, 16, 10, gold);
  } else if (id === 'gun') {
    rect(img, 3, 7, 14, 4, dark);
    rect(img, 4, 8, 12, 2, steel);
    rect(img, 4, 8, 9, 1, steelLight);
    rect(img, 17, 6, 2, 6, rgb('#5f6a75'));
    rect(img, 6, 11, 4, 6, dark);
    rect(img, 7, 11, 3, 5, wood);
    rect(img, 9, 15, 2, 2, rgb('#3a2a25'));
    rect(img, 11, 11, 2, 3, dark);
    put(img, 12, 12, gold);
  } else if (id === 'grimoire') {
    // Grimorio de tapas oscuras con páginas y un espíritu cian.
    rect(img, 4, 4, 12, 14, dark);
    rect(img, 5, 5, 10, 11, rgb('#5b4a7a'));
    rect(img, 6, 6, 9, 9, rgb('#d9c9a8'));
    rect(img, 6, 6, 8, 1, rgb('#fff4d8'));
    rect(img, 4, 4, 2, 14, rgb('#3d3157'));
    rect(img, 5, 15, 10, 2, rgb('#d9e2ec'));
    put(img, 6, 16, rgb('#9aa4b0'));
    put(img, 13, 16, rgb('#9aa4b0'));
    ellipse(img, 10.5, 10, 3.2, 3.2, dark);
    ellipse(img, 10.5, 10, 2.3, 2.3, rgb('#5fc8e8'));
    ellipse(img, 10.5, 10, 1.1, 1.1, rgb('#e8fbff'));
    put(img, 14, 7, rgb('#ffe17a'));
    put(img, 7, 13, rgb('#ffe17a'));
  } else {
    const star = (cx: number, cy: number, r: number, color: RGBA, core: RGBA): void => {
      ellipse(img, cx, cy, r, r, color);
      triangle(img, cx, cy - r * 1.7, cx - r * 0.45, cy, cx + r * 0.45, cy, color);
      triangle(img, cx, cy + r * 1.7, cx - r * 0.45, cy, cx + r * 0.45, cy, color);
      triangle(img, cx - r * 1.7, cy, cx, cy - r * 0.45, cx, cy + r * 0.45, color);
      triangle(img, cx + r * 1.7, cy, cx, cy - r * 0.45, cx, cy + r * 0.45, color);
      ellipse(img, cx, cy, r * 0.45, r * 0.45, core);
    };
    star(6, 5.5, 2.2, rgb('#2b8cb8'), rgb('#ffffff'));
    star(14, 10, 2.4, rgb('#7fe3ff'), rgb('#ffffff'));
    star(7, 14.5, 2.0, rgb('#f4cf5e'), rgb('#fffbe0'));
  }
  return img;
}

function makeFxOrb(): PNG {
  const img = makeImage(12, 12);
  ellipse(img, 6, 6, 5.8, 5.8, rgb('#ffffff', 60));
  ellipse(img, 6, 6, 4.2, 4.2, rgb('#ffffff', 140));
  ellipse(img, 6, 6, 2.7, 2.7, rgb('#ffffff'));
  put(img, 4, 4, rgb('#ffffff'));
  return img;
}

function makeFxArrow(): PNG {
  const img = makeImage(16, 6);
  rect(img, 1, 2, 10, 2, rgb('#c9965b'));
  rect(img, 1, 2, 10, 1, rgb('#e6bd86'));
  triangle(img, 10, 0, 16, 3, 10, 6, rgb('#d9e2ec'));
  put(img, 12, 2, rgb('#ffffff'));
  put(img, 12, 3, rgb('#ffffff'));
  rect(img, 0, 1, 3, 2, rgb('#9be27a'));
  rect(img, 0, 3, 3, 2, rgb('#ffffff'));
  return img;
}

function makeFxBullet(): PNG {
  const img = makeImage(8, 4);
  rect(img, 0, 1, 6, 2, rgb('#ffd166'));
  rect(img, 0, 1, 6, 1, rgb('#fff3b0'));
  put(img, 7, 1, rgb('#ffffff'));
  put(img, 7, 2, rgb('#ffffff'));
  return img;
}

function makeFxStar(): PNG {
  const img = makeImage(10, 10);
  ellipse(img, 5, 5, 2.6, 2.6, rgb('#7fe3ff'));
  triangle(img, 5, 0, 3.2, 5, 6.8, 5, rgb('#7fe3ff'));
  triangle(img, 5, 10, 3.2, 5, 6.8, 5, rgb('#7fe3ff'));
  triangle(img, 0, 5, 5, 3.2, 5, 6.8, rgb('#7fe3ff'));
  triangle(img, 10, 5, 5, 3.2, 5, 6.8, rgb('#7fe3ff'));
  ellipse(img, 5, 5, 1.5, 1.5, rgb('#ffffff'));
  return img;
}

/* ============================================================================
 * MAIN
 * ========================================================================== */

console.log('Generando arte original en apps/client/public/assets …');
generateTileset();
const generatedFiles: string[] = ['tileset.png'];

const styles: SpriteStyle[] = ['m', 'f'];
for (const style of styles) {
  PLAYER_PALETTES.forEach((palette, index) => {
    const sheetName = `player_${style}_${index}.png`;
    save(sheetName, makePlayerSheet(palette, style, index % 3));
    generatedFiles.push(sheetName);
    const portraitName = `portrait_${style}_${index}.png`;
    save(portraitName, makePortrait(palette, style, index % 3));
    generatedFiles.push(portraitName);
    for (const role of PLAYER_ROLES) {
      const roleSheet = `player_${style}_${index}_${role}.png`;
      save(roleSheet, makePlayerSheet(palette, style, index % 3, role));
      generatedFiles.push(roleSheet);
      const rolePortrait = `portrait_${style}_${index}_${role}.png`;
      save(rolePortrait, makePortrait(palette, style, index % 3, role));
      generatedFiles.push(rolePortrait);
    }
  });
}

save('npc_board.png', makeBoard());
generatedFiles.push('npc_board.png');
for (const [name, def] of Object.entries(NPC_DEFS)) {
  const fileName = `${name}.png`;
  save(fileName, makeNpc(def));
  generatedFiles.push(fileName);
}

const creatures: Array<[string, () => PNG]> = [
  ['brasita', drawBrasita],
  ['hojaverde', drawHojaverde],
  ['charquito', drawCharquito],
  ['musgolin', drawMusgolin],
  ['espinillo', drawEspinillo],
  ['chispin', drawChispin],
  ['burbujin', drawBurbujin],
];
for (const [id, draw] of creatures) {
  const battle = draw();
  save(`battle_${id}.png`, battle);
  generatedFiles.push(`battle_${id}.png`);
  save(`ow_${id}.png`, makeOverworldSheet(battle));
  generatedFiles.push(`ow_${id}.png`);
}

save('berry_full.png', makeBerry(true));
generatedFiles.push('berry_full.png');
save('berry_empty.png', makeBerry(false));
generatedFiles.push('berry_empty.png');

for (const id of ['sword', 'knife', 'stars', 'wand', 'bow', 'gun', 'grimoire'] as const) {
  const fileName = `weapon_${id}.png`;
  save(fileName, makeWeaponIcon(id));
  generatedFiles.push(fileName);
}

for (const [fileName, image] of [
  ['fx_orb.png', makeFxOrb()],
  ['fx_arrow.png', makeFxArrow()],
  ['fx_bullet.png', makeFxBullet()],
  ['fx_star.png', makeFxStar()],
] as const) {
  save(fileName, image);
  generatedFiles.push(fileName);
}

const manifest = {
  generatedBy: 'tools/generate-assets.ts',
  tileSize: 16,
  tiles: TILE_LEGEND.map((tile, index) => ({ index, char: tile.char, name: tile.name, walkable: tile.walkable })),
  files: generatedFiles,
};
writeFileSync(resolve(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('Listo. Assets originales generados sin usar material de terceros.');
