export type Direction = 'down' | 'left' | 'right' | 'up';
export const DIRECTIONS: readonly Direction[] = ['down', 'left', 'right', 'up'];

export type CreatureType = 'fire' | 'grass' | 'water';
export type SpeciesId =
  | 'brasita'
  | 'hojaverde'
  | 'charquito'
  | 'musgolin'
  | 'espinillo'
  | 'chispin'
  | 'burbujin';

export type CreatureRole = 'attack' | 'heal' | 'shield';
export type MusicId = 'menu' | 'town' | 'route' | 'forest' | 'lake';
export type MapMusicId = Exclude<MusicId, 'menu'>;
export type MapId = 'villa-raiz' | 'ruta-1' | 'bosque-de-musgo' | 'lago-espejo' | 'plaza-sitiada';
export type Gender = 'male' | 'female';
export type WeaponId = 'basic' | 'sword' | 'knife' | 'staff' | 'wand' | 'bow' | 'gun' | 'stars';
/** Rol de batalla (clase) elegido en el registro. Es permanente. */
export type RoleId = 'warrior' | 'cleric' | 'assassin' | 'sorcerer' | 'archer' | 'gunslinger' | 'summoner';
export type CombatRole = 'Tanque' | 'Sanador' | 'DPS cuerpo a cuerpo' | 'DPS mágico' | 'DPS a distancia' | 'Invocador';
export type QuestKind = 'hunt' | 'capture' | 'gather';

export interface TilePos {
  x: number;
  y: number;
}

export interface CreatureSkillDef {
  kind: CreatureRole;
  name: string;
  description: string;
  /** Alcance en casillas para ataque/escudo; 0 si no aplica. */
  range: number;
  cooldownMs: number;
  power: number;
  scaling: number;
  hits: number;
  /** Porcentaje de vida por debajo del cual se activa la curación (0..1). */
  healThreshold: number;
  shieldDurationMs: number;
}

export interface SpeciesDef {
  id: SpeciesId;
  name: string;
  type: CreatureType;
  role: CreatureRole;
  description: string;
  skill: CreatureSkillDef;
  baseHp: number;
  hpGrowth: number;
  baseAtk: number;
  atkGrowth: number;
  color: string;
}

export interface CreatureInstance {
  id: string;
  speciesId: SpeciesId;
  name: string;
  level: number;
  xp: number;
  /** 0..2 si está en el equipo activo; null si está en la mochila. */
  teamSlot: number | null;
  caughtAt: number;
}

export interface QuestDef {
  id: string;
  title: string;
  description: string;
  kind: QuestKind;
  requiredLevel: number;
  mapId: MapId;
  targetCount: number;
  rewardMoney: number;
  rewardBalls: number;
  rewardPlayerXp: number;
  /** XP para cada criatura del equipo activo. */
  rewardXp: number;
  /** Prueba de rol: sólo la acepta el rol indicado hablando con la Maestra Eira. */
  trialRole?: RoleId;
  /** Al entregarla se obtiene el arma del rol. */
  rewardRoleWeapon?: boolean;
}

export type QuestStatus = 'active' | 'ready' | 'claimed';

export interface QuestState {
  questId: string;
  status: QuestStatus;
  progress: number;
}

export type SkillClassId = 'universal' | RoleId;
export type ActiveEffectKind = 'haste' | 'heal_over_time' | 'damage_buff' | 'shield' | 'damage_reduction';
export type PassiveEffectKind = 'max_hp' | 'weapon_damage' | 'cooldown_reduction' | 'capture_bonus' | 'healing_received';
export type SpecialAttackPattern = 'around1' | 'around2' | 'front1' | 'line1' | 'line_pierce4' | 'splash_line' | 'cone4';
/** Efectos instantáneos (no dejan un buff en el objetivo). */
export type InstantEffectKind = 'special_attack' | 'taunt' | 'summon' | 'revive';
export type SkillEffectKind = ActiveEffectKind | PassiveEffectKind | InstantEffectKind;
export type SkillTarget = 'self' | 'direction' | 'party' | 'ally_downed';

export interface SkillEffectDef {
  kind: SkillEffectKind;
  /** Un valor por rango (rango 1 = índice 0). */
  values: number[];
  durationMs?: number;
  pattern?: SpecialAttackPattern;
  maxTargets?: number;
}

export interface SkillDef {
  id: string;
  classId: SkillClassId;
  name: string;
  short: string;
  kind: 'active' | 'passive';
  unlockLevel: number;
  maxRank: number;
  /** Enfriamiento base en ms (rango 1). Si existe `cooldownByRank`, manda éste. */
  cooldownMs: number;
  /** Enfriamiento por rango en ms (índice 0 = rango 1). */
  cooldownByRank?: number[];
  /** Ranura de la barra de acción (0..4) para habilidades activas; null para pasivas. */
  hotbarSlot: number | null;
  target: SkillTarget;
  description: string;
  color: string;
  effects: SkillEffectDef[];
}

export interface RoleDef {
  id: RoleId;
  name: string;
  combatRole: CombatRole;
  tagline: string;
  description: string;
  /** Arma que obtiene el rol al superar su prueba de nivel 3. */
  weapon: WeaponId;
  color: string;
}

export interface ActiveEffectState {
  id: string;
  skillId: string;
  kind: ActiveEffectKind;
  value: number;
  expiresAt: number;
  /** Sólo para `heal_over_time`: instante del próximo tick de curación. */
  nextTickAt?: number;
  /** Quién lanzó el efecto (para mostrar buffs de grupo). */
  sourceId?: string;
  sourceName?: string;
}

/** Efecto activo tal y como viaja al cliente (tiempos relativos). */
export interface PlayerEffectState {
  id: string;
  skillId: string;
  kind: ActiveEffectKind;
  value: number;
  remainingMs: number;
  sourceName?: string;
}

export interface PlayerProfile {
  id: string;
  name: string;
  gender: Gender;
  appearance: number;
  role: RoleId;
  weapon: WeaponId;
  weaponLevel: number;
  level: number;
  xp: number;
  hp: number;
  maxHp: number;
  animabolas: number;
  money: number;
  essences: number;
  skillPoints: number;
  /** Rangos aprendidos por id de habilidad (1..3). */
  skills: Record<string, number>;
  mapId: MapId;
  channel: number;
  x: number;
  y: number;
  dir: Direction;
  /** Caído en una mazmorra: espera resurrección o el final de la incursión. No se persiste. */
  downed: boolean;
  /** Equipo activo: como máximo 3 criaturas (teamSlot 0..2). */
  team: CreatureInstance[];
  /** Mochila: todas las criaturas capturadas que no están en el equipo. */
  box: CreatureInstance[];
  quests: QuestState[];
}

export interface PublicPlayer {
  id: string;
  name: string;
  mapId: MapId;
  channel: number;
  x: number;
  y: number;
  dir: Direction;
  gender: Gender;
  appearance: number;
}

export interface WildSpawn {
  id: string;
  speciesId: SpeciesId;
  level: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  aggro: boolean;
  dir: Direction;
}

export interface NodeState {
  id: string;
  x: number;
  y: number;
  ready: boolean;
  respawnAt: number | null;
}

export interface RoomSnapshot {
  mapId: MapId;
  channel: number;
  players: PublicPlayer[];
  wilds: WildSpawn[];
  nodes: NodeState[];
}

export interface AttackHit {
  spawnId: string;
  damage: number;
  hp: number;
  defeated: boolean;
}

export interface MusicTrackDef {
  id: MusicId;
  title: string;
  seed: string;
  bpm: number;
  key: string;
  description: string;
  /** Archivo .ogg relativo a apps/client/public/audio. */
  ogg: string;
  /** Archivo .wav opcional (no se copia por defecto por tamaño). */
  wav: string;
  durationSec: number;
}

/* ------------------------------------ Party ------------------------------------ */

export interface PartyMemberInfo {
  id: string;
  name: string;
  role: RoleId;
  level: number;
  hp: number;
  maxHp: number;
  mapId: MapId;
  channel: number;
  downed: boolean;
  online: boolean;
  effects: Array<{ kind: ActiveEffectKind; skillId: string; remainingMs: number }>;
}

export interface PartySnapshot {
  id: string;
  leaderId: string;
  members: PartyMemberInfo[];
}

/* ----------------------------------- Invocaciones ----------------------------------- */

export interface SummonSnapshot {
  id: string;
  ownerId: string;
  speciesId: SpeciesId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
}

/* ----------------------------------- Mazmorras ----------------------------------- */

export type DungeonOutcome = 'victory' | 'defeat';

export interface DungeonStateSnapshot {
  runId: string;
  dungeonId: string;
  name: string;
  phase: 'active' | 'victory' | 'defeat';
  wave: number;
  totalWaves: number;
  /** Tiempo restante aproximado hasta la próxima oleada (ms) o null. */
  nextWaveInMs: number | null;
  enemiesLeft: number;
  altar: { x: number; y: number; hp: number; maxHp: number } | null;
  bossSpawnId: string | null;
  bossName: string | null;
}

export interface DungeonResultSummary {
  dungeonId: string;
  name: string;
  outcome: DungeonOutcome;
  wavesCleared: number;
  totalWaves: number;
  kills: number;
  xpLost: number;
  xpGained: number;
  money: number;
  essences: number;
  animabolas: number;
  firstClear: boolean;
  /** Estado del altar al terminar (0..1), o null si no aplica. */
  altarRatio: number | null;
  durationMs: number;
}
