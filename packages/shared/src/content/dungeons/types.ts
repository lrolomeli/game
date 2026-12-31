import type { DungeonChallengeKind, DungeonPuzzleMode, MapId, SpeciesId, TilePos } from '../../types';

export type DungeonFeatureEventKind = 'bendicion' | 'tesoro' | 'eco' | 'ninguno';

/** Contenido único de cada mazmorra por nivel: sello, rocas, sendero, emboscadas y eventos. */
export interface DungeonFeaturesDef {
  puzzleModes: [DungeonPuzzleMode, DungeonPuzzleMode, DungeonPuzzleMode];
  rockFloors: number[];
  pathFloors: number[];
  ambushFloors: number[];
  eventKinds: [DungeonFeatureEventKind, DungeonFeatureEventKind, DungeonFeatureEventKind];
}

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
  /** Multiplicador de vida extra del jefe sobre el escalado de la mazmorra. */
  hpMultiplier?: number;
  /** Multiplicador de daño extra del jefe. */
  damageMultiplier?: number;
  /** Intervalo y potencia del pulso de área del jefe. */
  pulseIntervalMs?: number;
  pulseMultiplier?: number;
  /** Al bajar de esta fracción de vida (0..1) el jefe se enfurece y llama refuerzos. */
  enrageAt?: number;
  enrageAdds?: DungeonEnemyDef[];
  /** Refuerzos periódicos que invoca el jefe durante el combate. */
  summonIntervalMs?: number;
  summonAdds?: DungeonEnemyDef[];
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
  /** Algunos niveles finales tienen dos jefes distintos a la vez. */
  bosses?: DungeonBossDef[];
  /** Combinación única de mecánicas y eventos de la mazmorra. */
  features: DungeonFeaturesDef;
  /** Prueba de cada uno de los 3 niveles (por defecto, asedio con oleadas y jefe). */
  challenges?: [DungeonChallengeKind, DungeonChallengeKind, DungeonChallengeKind];
  startDelayMs: number;
  waveDelayMs: number;
  timeLimitMs: number;
  rewards: { xp: number; money: number; essences: number; animabolas: number };
  firstClearBonus: { money: number; animabolas: number; essences: number };
  color: string;
}
