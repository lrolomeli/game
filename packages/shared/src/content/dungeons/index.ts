import type { DungeonDef } from './types';
import { DEFENSA_VILLA_RAIZ } from './defensa-villa-raiz';
import { ZONE_DUNGEONS } from './por-mapa';

export type {
  DungeonBossDef,
  DungeonDef,
  DungeonEnemyDef,
  DungeonFeaturesDef,
  DungeonFeatureEventKind,
  DungeonWaveDef,
} from './types';
export { DUNGEON_FEATURES } from './features';

export const DUNGEONS: Record<string, DungeonDef> = {
  'defensa-villa-raiz': DEFENSA_VILLA_RAIZ,
  ...Object.fromEntries(ZONE_DUNGEONS.map((dungeon) => [dungeon.id, dungeon])),
};

export const DUNGEON_IDS: readonly string[] = Object.keys(DUNGEONS);

export const DEFAULT_DUNGEON_ID = 'defensa-villa-raiz';

export function getDungeon(id: string): DungeonDef | undefined {
  return DUNGEONS[id];
}

export function getDungeonList(): DungeonDef[] {
  return DUNGEON_IDS.map((id) => DUNGEONS[id]);
}
