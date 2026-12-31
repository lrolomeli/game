import type { MapId, SpeciesId, TilePos } from '../../types';

export interface DungeonEnemyDef {
  speciesId: SpeciesId;
  count: number;
}

export interface DungeonWaveDef {
  enemies: DungeonEnemyDef[];
}

export interface DungeonBossDef {
  speciesId: SpeciesId;
  name: string;
  level: number;
}

/**
 * Definición de una mazmorra instanciada. Las oleadas, el jefe, el altar a
 * defender, los puntos de aparición y las recompensas son datos puros.
 */
export interface DungeonDef {
  id: string;
  name: string;
  description: string;
  arenaMapId: MapId;
  /** Nivel mínimo de cada miembro de la party. */
  requiredLevel: number;
  /** Nivel de referencia de los enemigos (para el escalado por nivel medio). */
  enemyLevel: number;
  minParty: number;
  maxParty: number;
  /** Tamaño de party para el que está equilibrada la mazmorra. */
  recommendedParty: number;
  spawnPoints: TilePos[];
  altar: { x: number; y: number; maxHp: number };
  waves: DungeonWaveDef[];
  boss: DungeonBossDef;
  startDelayMs: number;
  waveDelayMs: number;
  timeLimitMs: number;
  rewards: { xp: number; money: number; essences: number; animabolas: number };
  firstClearBonus: { money: number; animabolas: number; essences: number };
  color: string;
}
