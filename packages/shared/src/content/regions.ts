import type { MapId, MapMusicId } from '../types';
import { MAPS } from './maps';

/**
 * Dificultad de los salvajes por región. Se aplica al crear salvajes (vida
 * máxima) y al calcular su daño contra el personaje. Ajustar estos valores
 * cambia la dificultad de toda una región sin tocar el motor.
 */
export interface RegionDifficulty {
  wildHpMultiplier: number;
  wildDamageMultiplier: number;
}

export const DEFAULT_DIFFICULTY: RegionDifficulty = {
  wildHpMultiplier: 1,
  wildDamageMultiplier: 1,
};

/**
 * Regiones: agrupan mapas, tema, música, rango de niveles y dificultad de sus
 * salvajes. Para añadir una región nueva se crea su definición, sus mapas y su
 * tema, y se registra aquí.
 */
export interface RegionDef {
  id: string;
  name: string;
  description: string;
  themeId: string;
  mapIds: MapId[];
  /** Rango orientativo de niveles de la región. */
  levelRange: [number, number];
  music: MapMusicId[];
  difficulty: RegionDifficulty;
}

export const REGIONS: Record<string, RegionDef> = {
  'valle-de-raiz': {
    id: 'valle-de-raiz',
    name: 'Valle de Raíz',
    description: 'Villa Raíz y los caminos que llevan al bosque de musgo y al lago espejo.',
    themeId: 'valle-verde',
    mapIds: ['villa-raiz', 'ruta-1', 'bosque-de-musgo', 'lago-espejo', 'plaza-sitiada', 'claro-tranquilo'],
    levelRange: [1, 25],
    music: ['town', 'route', 'forest', 'lake', 'dungeon'],
    difficulty: {
      wildHpMultiplier: 1.75,
      wildDamageMultiplier: 1.15,
    },
  },
  'cavernas-de-raiz': {
    id: 'cavernas-de-raiz',
    name: 'Cavernas de Raíz',
    description: 'Cuevas salvajes bajo el lago: más criaturas, más peligro y mucha experiencia.',
    themeId: 'valle-verde',
    mapIds: ['caverna-de-musgo', 'caverna-de-cristal', 'abismo-de-raiz', 'corazon-del-abismo'],
    levelRange: [4, 255],
    music: ['cavern', 'abyss'],
    difficulty: {
      wildHpMultiplier: 2.1,
      wildDamageMultiplier: 1.3,
    },
  },
  'abismo-profundo': {
    id: 'abismo-profundo',
    name: 'Abismo Profundo',
    description: 'Los pisos más peligrosos bajo las cavernas: monstruos de élite hasta nivel 255.',
    themeId: 'valle-verde',
    mapIds: ['galeria-de-obsidiana', 'trono-de-las-sombras', 'foso-de-los-antiguos', 'santuario-del-vacio'],
    levelRange: [35, 255],
    music: ['abyss', 'sanctum'],
    difficulty: {
      wildHpMultiplier: 2.4,
      wildDamageMultiplier: 1.45,
    },
  },
  'costa-ambar': {
    id: 'costa-ambar',
    name: 'Costa Ámbar',
    description: 'Ciudad portuaria de Ciudad Ámbar, sus pantanos y sus ruinas antiguas.',
    themeId: 'costa-ambar',
    mapIds: ['ciudad-ambar', 'pantano-ambar', 'ruinas-ambar'],
    levelRange: [1, 25],
    music: ['town', 'route', 'ruins'],
    difficulty: {
      wildHpMultiplier: 1.6,
      wildDamageMultiplier: 1.15,
    },
  },
  arenas: {
    id: 'arenas',
    name: 'Arenas de Mazmorra',
    description: 'Arenas instanciadas con un diseño y una paleta propios para cada mazmorra.',
    themeId: 'valle-verde',
    mapIds: [
      'arena-foso-ruta',
      'arena-santuario-claro',
      'arena-guarida-musgo',
      'arena-sima-lago',
      'arena-madriguera-musgo',
      'arena-prision-cristal',
      'arena-foso-abismo',
      'arena-corazon-devorador',
      'arena-galeria-maldita',
      'arena-trono-prohibido',
      'arena-foso-antiguo',
      'arena-santuario-abisal',
    ],
    levelRange: [1, 255],
    music: ['dungeon', 'cavern', 'abyss', 'sanctum', 'ruins'],
    difficulty: {
      wildHpMultiplier: 1,
      wildDamageMultiplier: 1,
    },
  },
};

export function getRegion(id: string): RegionDef | undefined {
  return REGIONS[id];
}

export function getRegionForMap(mapId: MapId): RegionDef | undefined {
  const map = MAPS[mapId];
  if (!map) return undefined;
  return REGIONS[map.region];
}

/** Dificultad de los salvajes del mapa (la de su región, o neutra si falta). */
export function difficultyForMap(mapId: MapId): RegionDifficulty {
  return getRegionForMap(mapId)?.difficulty ?? DEFAULT_DIFFICULTY;
}

export function getRegionMaps(regionId: string): MapId[] {
  return REGIONS[regionId]?.mapIds.slice() ?? [];
}
