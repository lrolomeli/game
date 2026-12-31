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
    mapIds: ['villa-raiz', 'ruta-1', 'bosque-de-musgo', 'lago-espejo', 'plaza-sitiada'],
    levelRange: [1, 10],
    music: ['town', 'route', 'forest', 'lake'],
    difficulty: {
      wildHpMultiplier: 1.75,
      wildDamageMultiplier: 1.15,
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
