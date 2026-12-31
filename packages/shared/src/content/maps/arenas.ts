import type { MapId, MapMusicId, TilePos } from '../../types';
import type { GameMapDef } from './types';
import type { TileChar } from '../tiles';
import { TILE_BY_CHAR } from '../tiles';
import { makeGrid } from './helpers';

type ArenaShape = 'plaza' | 'cross' | 'diamond' | 'circle' | 'ring' | 'checker' | 'stripes';
type ObstaclePattern = 'pillars' | 'blocks' | 'lava' | 'crystals' | 'walls' | 'rings';

interface ArenaConfig {
  dungeonId: string;
  mapId: MapId;
  music: MapMusicId;
  theme: string;
  name: string;
  subtitle: string;
  width: number;
  height: number;
  base: TileChar;
  shape: ArenaShape;
  obstacles: ObstaclePattern;
  obstacleCount: number;
  seed: number;
}

export interface ArenaMeta {
  mapId: MapId;
  altar: TilePos;
  spawnPoints: TilePos[];
  spawn: TilePos & { dir: 'down' | 'left' | 'right' | 'up' };
  /** Cámara sellada de 3×3 accesible sólo con teletransporte (pruebas de traslación). */
  sanctum: TilePos;
}

const CONFIGS: ArenaConfig[] = [
  {
    dungeonId: 'foso-de-la-ruta',
    mapId: 'arena-foso-ruta',
    music: 'dungeon',
    theme: 'dungeon-foso-ruta',
    name: 'Arena del Foso de la Ruta',
    subtitle: 'Foso terroso de la Ruta 1',
    width: 24,
    height: 18,
    base: '.',
    shape: 'stripes',
    obstacles: 'pillars',
    obstacleCount: 12,
    seed: 101,
  },
  {
    dungeonId: 'santuario-del-claro',
    mapId: 'arena-santuario-claro',
    music: 'ruins',
    theme: 'dungeon-claro',
    name: 'Arena del Santuario del Claro',
    subtitle: 'Santuario rosado entre flores oscuras',
    width: 22,
    height: 17,
    base: 'm',
    shape: 'diamond',
    obstacles: 'blocks',
    obstacleCount: 8,
    seed: 202,
  },
  {
    dungeonId: 'guarida-de-musgo',
    mapId: 'arena-guarida-musgo',
    music: 'cavern',
    theme: 'dungeon-bosque',
    name: 'Arena de la Guarida de Musgo',
    subtitle: 'Claro invadido por raíces y musgo',
    width: 26,
    height: 19,
    base: 'm',
    shape: 'circle',
    obstacles: 'lava',
    obstacleCount: 8,
    seed: 303,
  },
  {
    dungeonId: 'sima-del-lago',
    mapId: 'arena-sima-lago',
    music: 'cavern',
    theme: 'dungeon-lago',
    name: 'Arena de la Sima del Lago',
    subtitle: 'Fondo acuático con abismos y corrientes',
    width: 28,
    height: 20,
    base: '.',
    shape: 'cross',
    obstacles: 'lava',
    obstacleCount: 10,
    seed: 404,
  },
  {
    dungeonId: 'madriguera-de-musgo',
    mapId: 'arena-madriguera-musgo',
    music: 'cavern',
    theme: 'dungeon-madriguera',
    name: 'Arena de la Madriguera',
    subtitle: 'Túnel verde y húmedo bajo la caverna',
    width: 24,
    height: 20,
    base: 'm',
    shape: 'checker',
    obstacles: 'walls',
    obstacleCount: 12,
    seed: 505,
  },
  {
    dungeonId: 'prision-de-cristal',
    mapId: 'arena-prision-cristal',
    music: 'cavern',
    theme: 'dungeon-cristal',
    name: 'Arena de la Prisión de Cristal',
    subtitle: 'Cámara helada llena de prismas',
    width: 30,
    height: 20,
    base: 'm',
    shape: 'diamond',
    obstacles: 'crystals',
    obstacleCount: 14,
    seed: 606,
  },
  {
    dungeonId: 'foso-del-abismo',
    mapId: 'arena-foso-abismo',
    music: 'abyss',
    theme: 'dungeon-abismo',
    name: 'Arena del Foso del Abismo',
    subtitle: 'Foso violeta en las profundidades',
    width: 26,
    height: 22,
    base: 'm',
    shape: 'cross',
    obstacles: 'pillars',
    obstacleCount: 14,
    seed: 707,
  },
  {
    dungeonId: 'corazon-devorador',
    mapId: 'arena-corazon-devorador',
    music: 'abyss',
    theme: 'dungeon-corazon',
    name: 'Arena del Corazón Devorador',
    subtitle: 'Cámara carmesí palpitante',
    width: 28,
    height: 22,
    base: '.',
    shape: 'circle',
    obstacles: 'rings',
    obstacleCount: 10,
    seed: 808,
  },
  {
    dungeonId: 'galeria-maldita',
    mapId: 'arena-galeria-maldita',
    music: 'abyss',
    theme: 'dungeon-galeria',
    name: 'Arena de la Galería Maldita',
    subtitle: 'Galería de obsidiana y acero',
    width: 32,
    height: 22,
    base: 'm',
    shape: 'stripes',
    obstacles: 'walls',
    obstacleCount: 16,
    seed: 909,
  },
  {
    dungeonId: 'trono-prohibido',
    mapId: 'arena-trono-prohibido',
    music: 'sanctum',
    theme: 'dungeon-trono',
    name: 'Arena del Trono Prohibido',
    subtitle: 'Salón de sombras y columnas retorcidas',
    width: 30,
    height: 24,
    base: 'm',
    shape: 'ring',
    obstacles: 'blocks',
    obstacleCount: 14,
    seed: 1010,
  },
  {
    dungeonId: 'foso-antiguo',
    mapId: 'arena-foso-antiguo',
    music: 'abyss',
    theme: 'dungeon-foso',
    name: 'Arena del Foso Antiguo',
    subtitle: 'Ruinas olvidadas bajo una luz enfermiza',
    width: 32,
    height: 24,
    base: '.',
    shape: 'checker',
    obstacles: 'lava',
    obstacleCount: 14,
    seed: 1111,
  },
  {
    dungeonId: 'santuario-abisal',
    mapId: 'arena-santuario-abisal',
    music: 'sanctum',
    theme: 'dungeon-santuario',
    name: 'Arena del Santuario Abisal',
    subtitle: 'Cima del vacío con grietas de energía',
    width: 34,
    height: 24,
    base: 'm',
    shape: 'ring',
    obstacles: 'crystals',
    obstacleCount: 18,
    seed: 1212,
  },
];

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isBlocked(ch: TileChar): boolean {
  return !TILE_BY_CHAR[ch].walkable;
}

function paintArena(
  grid: TileChar[][],
  cfg: ArenaConfig,
  cx: number,
  cy: number,
): void {
  const { width: w, height: h } = cfg;
  const radius = Math.max(3, Math.min(w, h) / 2 - 3.5);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      let inside = false;
      switch (cfg.shape) {
        case 'plaza':
          inside = x >= 3 && x < w - 3 && y >= 3 && y < h - 3;
          break;
        case 'diamond':
          inside = Math.abs(dx) + Math.abs(dy) <= Math.max(4, Math.floor(radius));
          break;
        case 'circle':
          inside = dx * dx + dy * dy <= radius * radius;
          break;
        case 'ring':
          inside = dx * dx + dy * dy <= radius * radius && dx * dx + dy * dy >= (radius - 3) * (radius - 3);
          break;
        case 'cross':
          inside = Math.abs(dx) <= 2 || Math.abs(dy) <= 2;
          break;
        case 'checker':
          inside = (x + y) % 2 === 0;
          break;
        case 'stripes':
          inside = y % 4 < 2;
          break;
      }
      if (inside) grid[y][x] = 'c';
    }
  }
  void cy;
}

function buildArena(cfg: ArenaConfig): { map: GameMapDef; meta: ArenaMeta } {
  const { width: w, height: h } = cfg;
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  const altar: TilePos = { x: cx, y: cy };

  for (let attempt = 0; attempt < 30; attempt++) {
    const rng = makeRng(cfg.seed + attempt * 7919);
    const grid = makeGrid(w, h, 'T');
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) grid[y][x] = cfg.base;
    }
    paintArena(grid, cfg, cx, cy);
    const nearAltar = (x: number, y: number): boolean => Math.abs(x - cx) + Math.abs(y - cy) <= 3;
    const canPlace = (x: number, y: number): boolean =>
      x >= 2 && y >= 2 && x < w - 2 && y < h - 2 && !nearAltar(x, y);

    const count = Math.max(0, cfg.obstacleCount - Math.floor(attempt / 4));
    for (let i = 0; i < count * 4; i++) {
      const x = 2 + Math.floor(rng() * Math.max(1, w - 4));
      const y = 2 + Math.floor(rng() * Math.max(1, h - 4));
      if (!canPlace(x, y)) continue;
      if (cfg.obstacles === 'pillars') {
        grid[y][x] = i % 3 === 0 ? 'K' : 'r';
      } else if (cfg.obstacles === 'blocks') {
        grid[y][x] = 'r';
        if (x + 1 < w - 2 && y + 1 < h - 2 && canPlace(x + 1, y)) grid[y][x + 1] = 'r';
        if (x + 1 < w - 2 && y + 1 < h - 2 && canPlace(x, y + 1)) grid[y + 1][x] = 'r';
        if (x + 1 < w - 2 && y + 1 < h - 2 && canPlace(x + 1, y + 1)) grid[y + 1][x + 1] = 'r';
      } else if (cfg.obstacles === 'lava') {
        grid[y][x] = 'w';
        if (x + 1 < w - 2 && canPlace(x + 1, y)) grid[y][x + 1] = 'w';
        if (x + 2 < w - 2 && canPlace(x + 2, y)) grid[y][x + 2] = 'w';
        if (y + 1 < h - 2 && canPlace(x, y + 1)) grid[y + 1][x] = 'w';
      } else if (cfg.obstacles === 'crystals') {
        grid[y][x] = 'K';
        if (x + 1 < w - 2 && canPlace(x + 1, y) && rng() < 0.5) grid[y][x + 1] = 'K';
      } else if (cfg.obstacles === 'walls') {
        const horizontal = rng() < 0.5;
        for (let len = 0; len < 3; len++) {
          const nx = x + (horizontal ? len : 0);
          const ny = y + (horizontal ? 0 : len);
          if (canPlace(nx, ny)) grid[ny][nx] = 'T';
        }
      } else if (cfg.obstacles === 'rings') {
        const angle = rng() * Math.PI * 2;
        const dist = 4 + rng() * 2;
        const nx = Math.round(cx + Math.cos(angle) * dist);
        const ny = Math.round(cy + Math.sin(angle) * dist);
        if (canPlace(nx, ny)) grid[ny][nx] = 'K';
      }
      if (i > count * 4) break;
    }

    // Laberinto: muros con puertas irregulares forman pasillos, cámaras y rincones.
    const mazeRng = makeRng(cfg.seed + attempt * 104729 + 77);
    for (let y = 2; y < h - 2; y++) {
      for (let x = 2; x < w - 2; x++) {
        if (nearAltar(x, y)) continue;
        if (isBlocked(grid[y][x])) continue;
        const vertical = x % 4 === 0;
        const horizontal = y % 4 === 0;
        if (!vertical && !horizontal) continue;
        const wallChance = vertical && horizontal ? 0.3 : 0.52;
        if (mazeRng() >= wallChance) continue;
        grid[y][x] = mazeRng() < 0.18 ? 'K' : 'T';
      }
    }

    grid[cy][cx] = 'K';
    // Garantiza salida alrededor del altar.
    for (const [dx, dy] of [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && isBlocked(grid[ny][nx])) grid[ny][nx] = cfg.base;
    }

    // Cámara sellada (3×3 interior rodeada de muro) en una esquina: sólo se entra con Traslación.
    const cornerSpecs = [
      { cx: 3, cy: 3, ax: 6, ay: 3 },
      { cx: w - 4, cy: 3, ax: w - 7, ay: 3 },
      { cx: 3, cy: h - 4, ax: 6, ay: h - 4 },
      { cx: w - 4, cy: h - 4, ax: w - 7, ay: h - 4 },
    ];
    const corner = cornerSpecs[attempt % cornerSpecs.length]!;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = corner.cx + dx;
        const ny = corner.cy + dy;
        if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
        grid[ny][nx] = Math.abs(dx) <= 1 && Math.abs(dy) <= 1 ? cfg.base : 'T';
      }
    }
    const sanctum: TilePos = { x: corner.cx, y: corner.cy };

    // BFS desde las casillas adyacentes al altar.
    const reachable: TilePos[] = [];
    const seen = new Set<string>();
    const queue: TilePos[] = [];
    for (const [dx, dy] of [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ] as const) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (isBlocked(grid[ny][nx])) continue;
      const key = `${nx},${ny}`;
      if (!seen.has(key)) {
        seen.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
    while (queue.length > 0) {
      const cur = queue.shift()!;
      reachable.push(cur);
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ] as const) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
        if (isBlocked(grid[ny][nx])) continue;
        const key = `${nx},${ny}`;
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push({ x: nx, y: ny });
      }
    }

    if (!seen.has(`${corner.ax},${corner.ay}`)) continue;
    const candidates = reachable.filter(
      (p) => Math.abs(p.x - cx) + Math.abs(p.y - cy) >= 5,
    );
    if (candidates.length < 4) continue;

    const points: TilePos[] = [];
    for (let sector = 0; sector < 8; sector++) {
      const targetAngle = (Math.PI * 2 * sector) / 8;
      let best: TilePos | null = null;
      let bestScore = Infinity;
      for (const p of candidates) {
        if (points.some((q) => q.x === p.x && q.y === p.y)) continue;
        const angle = Math.atan2(p.y - cy, p.x - cx);
        const diff = Math.abs(Math.atan2(Math.sin(angle - targetAngle), Math.cos(angle - targetAngle)));
        const dist = Math.abs(p.x - cx) + Math.abs(p.y - cy);
        const score = diff * 8 + Math.abs(dist - 7) * 0.3;
        if (score < bestScore) {
          bestScore = score;
          best = p;
        }
      }
      if (best) points.push(best);
    }
    if (points.length < 4) continue;

    // Punto de aparición del jugador: abajo al centro, siempre conectado.
    let spawn = points[0];
    let bestSpawnScore = Infinity;
    for (const p of reachable) {
      const score = Math.abs(p.x - cx) + Math.abs(p.y - (h - 3));
      if (score < bestSpawnScore) {
        bestSpawnScore = score;
        spawn = p;
      }
    }

    // Guía de salida junto al punto de aparición: permite abandonar la incursión.
    let exitSpot: TilePos | null = null;
    let bestScore = -1;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const ex = spawn.x + dx;
      const ey = spawn.y + dy;
      if (ex < 1 || ey < 1 || ex >= w - 1 || ey >= h - 1) continue;
      if (isBlocked(grid[ey][ex])) continue;
      if (points.some((p) => p.x === ex && p.y === ey)) continue;
      let score = 0;
      for (const [ox, oy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = ex + ox;
        const ny = ey + oy;
        if (nx >= 1 && ny >= 1 && nx < w - 1 && ny < h - 1 && !isBlocked(grid[ny][nx])) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        exitSpot = { x: ex, y: ey };
      }
    }
    const tile = (char: TileChar): TileChar => char;
    void tile;
    const map: GameMapDef = {
      id: cfg.mapId,
      name: cfg.name,
      kind: 'dungeon',
      subtitle: cfg.subtitle,
      instanceOnly: true,
      region: 'arenas',
      theme: cfg.theme,
      width: w,
      height: h,
      tiles: grid,
      channels: 1,
      requiredLevel: 1,
      music: cfg.music,
      spawn: { x: spawn.x, y: spawn.y, dir: 'up' },
      exits: [],
      npcs: exitSpot
        ? [{ id: `salida-${cfg.mapId}`, name: 'Guía de Salida', kind: 'dungeon-exit', x: exitSpot.x, y: exitSpot.y, sprite: 'npc_hermit' }]
        : [],
      nodes: [],
      encounterTable: [],
      maxWild: 0,
      spawnIntervalMs: 0,
      wildTtlMs: 0,
    };
    const meta: ArenaMeta = {
      mapId: cfg.mapId,
      altar,
      spawnPoints: points,
      spawn: map.spawn,
      sanctum,
    };
    return { map, meta };
  }

  // Respaldo determinista si todos los intentos fallan.
  const grid = makeGrid(w, h, 'T');
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) grid[y][x] = cfg.base;
  }
  grid[cy][cx] = 'K';
  const spawnPoints: TilePos[] = [
    { x: 2, y: 2 },
    { x: w - 3, y: 2 },
    { x: 2, y: h - 3 },
    { x: w - 3, y: h - 3 },
  ];
  const spawn = { x: cx, y: h - 3, dir: 'up' as const };
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const nx = 3 + dx;
      const ny = 3 + dy;
      if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
      grid[ny][nx] = Math.abs(dx) <= 1 && Math.abs(dy) <= 1 ? cfg.base : 'T';
    }
  }
  return {
    map: {
      id: cfg.mapId,
      name: cfg.name,
      kind: 'dungeon',
      subtitle: cfg.subtitle,
      instanceOnly: true,
      region: 'arenas',
      theme: cfg.theme,
      width: w,
      height: h,
      tiles: grid,
      channels: 1,
      requiredLevel: 1,
      music: cfg.music,
      spawn,
      exits: [],
      npcs: [
        { id: `salida-${cfg.mapId}`, name: 'Guía de Salida', kind: 'dungeon-exit', x: Math.min(w - 2, spawn.x + 1), y: spawn.y, sprite: 'npc_hermit' },
      ],
      nodes: [],
      encounterTable: [],
      maxWild: 0,
      spawnIntervalMs: 0,
      wildTtlMs: 0,
    },
    meta: { mapId: cfg.mapId, altar, spawnPoints, spawn, sanctum: { x: 3, y: 3 } },
  };
}

export const ARENA_MAPS: Record<string, GameMapDef> = {};
export const ARENA_META: Record<string, ArenaMeta> = {};

for (const cfg of CONFIGS) {
  const { map, meta } = buildArena(cfg);
  ARENA_MAPS[cfg.mapId] = map;
  ARENA_META[cfg.dungeonId] = meta;
}
