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
export type MusicId =
  | 'menu'
  | 'town'
  | 'route'
  | 'forest'
  | 'lake'
  | 'dungeon'
  | 'cavern'
  | 'abyss'
  | 'sanctum'
  | 'ruins';
export type MapMusicId = Exclude<MusicId, 'menu'>;
export type MapId =
  | 'villa-raiz'
  | 'ruta-1'
  | 'bosque-de-musgo'
  | 'lago-espejo'
  | 'plaza-sitiada'
  | 'claro-tranquilo'
  | 'caverna-de-musgo'
  | 'caverna-de-cristal'
  | 'abismo-de-raiz'
  | 'corazon-del-abismo'
  | 'galeria-de-obsidiana'
  | 'trono-de-las-sombras'
  | 'foso-de-los-antiguos'
  | 'santuario-del-vacio'
  | 'arena-foso-ruta'
  | 'arena-santuario-claro'
  | 'arena-guarida-musgo'
  | 'arena-sima-lago'
  | 'arena-madriguera-musgo'
  | 'arena-prision-cristal'
  | 'arena-foso-abismo'
  | 'arena-corazon-devorador'
  | 'arena-galeria-maldita'
  | 'arena-trono-prohibido'
  | 'arena-foso-antiguo'
  | 'arena-santuario-abisal'
  | 'ciudad-ambar'
  | 'pantano-ambar'
  | 'ruinas-ambar';
export type Gender = 'male' | 'female';
export type WeaponId = 'basic' | 'sword' | 'knife' | 'stars' | 'staff' | 'wand' | 'bow' | 'gun' | 'grimoire';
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
  /** 0..4 si está en el equipo activo; null si está en la mochila. */
  teamSlot: number | null;
  caughtAt: number;
  /** Caída al morir mientras estaba invocada: no puede invocarse hasta revivirla. */
  fallen?: boolean;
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
export type ActiveEffectKind =
  | 'haste'
  | 'heal_over_time'
  | 'mana_regen'
  | 'damage_buff'
  | 'shield'
  | 'damage_reduction'
  | 'xp_bonus'
  | 'attack_speed'
  | 'evasion'
  | 'crit_chance'
  | 'crit_damage'
  | 'spell_power'
  | 'spell_crit'
  | 'thorns'
  | 'lifesteal'
  | 'healing_received'
  | 'stealth'
  | 'colossus';
export type PassiveEffectKind =
  | 'max_hp'
  | 'weapon_damage'
  | 'cooldown_reduction'
  | 'capture_bonus'
  | 'healing_received'
  | 'damage_reduction'
  | 'heal_power'
  | 'attack_speed'
  | 'crit_damage'
  | 'skill_power'
  | 'thorns_power'
  | 'evasion'
  | 'summon_power'
  | 'lifesteal';
export type SpecialAttackPattern =
  | 'around1'
  | 'around2'
  | 'around3'
  | 'vision'
  | 'front1'
  | 'line1'
  | 'line_pierce4'
  | 'splash_line'
  | 'cone4'
  | 'arc3'
  | 'volley'
  | 'ricochet'
  | 'blast'
  | 'chain'
  | 'cross'
  | 'nova'
  | 'barrage'
  | 'supernova'
  | 'blades'
  | 'smite'
  | 'halo'
  | 'bomb';
/** Efectos instantáneos (no dejan un buff en el objetivo). */
export type InstantEffectKind =
  | 'special_attack'
  | 'explosion'
  | 'taunt'
  | 'summon'
  | 'revive'
  | 'teleport'
  | 'precision';
/** Estados que se aplican a los animales salvajes. */
export type EnemyStatusKind = 'poison' | 'freeze' | 'slow';
export type SkillEffectKind = ActiveEffectKind | PassiveEffectKind | InstantEffectKind | EnemyStatusKind;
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
  /** Nombres específicos por rol (el ataque múltiple universal cambia de nombre en cada clase). */
  roleNames?: Partial<Record<RoleId, string>>;
  /** Descripciones específicas por rol para habilidades universales con mecánicas de clase. */
  roleDescriptions?: Partial<Record<RoleId, string>>;
  short: string;
  kind: 'active' | 'passive';
  unlockLevel: number;
  maxRank: number;
  /** Enfriamiento base en ms (rango 1). Si existe `cooldownByRank`, manda éste. */
  cooldownMs: number;
  /** Enfriamiento por rango en ms (índice 0 = rango 1). */
  cooldownByRank?: number[];
  /** Ranura de la barra de acción (0..4) para habilidades activas; null para pasivas o tecla especial. */
  hotbarSlot: number | null;
  /** Tecla especial para habilidades activas fuera de la barra (Ej. R, Espacio/J). */
  hotkey?: string;
  /** Coste de maná por lanzamiento (0 o ausente = gratis). */
  manaCost?: number;
  /** Coste de maná por rango (índice 0 = rango 1); si existe, manda sobre manaCost. */
  manaCostByRank?: number[];
  target: SkillTarget;
  description: string;
  color: string;
  effects: SkillEffectDef[];
  /** Habilidad de utilidad de mazmorra (tecla 7): fuera de la barra principal. */
  utility?: boolean;
}

export interface RoleDef {
  id: RoleId;
  name: string;
  combatRole: CombatRole;
  tagline: string;
  description: string;
  /** Arma que obtiene el rol al superar su prueba de nivel 3. */
  weapon: WeaponId;
  /** Maná máximo al nivel 1 (los roles mágicos tienen mucho más). */
  maxMana: number;
  /** Maná máximo adicional por cada nivel subido. */
  manaGrowth: number;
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
  /** Pociones curativas obtenidas como botín o compradas en el bazar. */
  potions: number;
  /** Pociones de maná consumibles. */
  manaPotions?: number;
  /** Mapas de regreso a Villa Raíz (consumibles). */
  returnMaps: number;
  /** Maná actual y máximo de la clase. */
  mana: number;
  maxMana: number;
  /** Objetos para revivir a un animal caído. */
  reviveItems: number;
  /** Facultades de administrador (no se persisten; se asignan por nombre). */
  admin?: boolean;
  adminGodMode?: boolean;
  /** Última ciudad visitada; se usa para reaparecer al morir. */
  lastCity?: MapId;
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
  /** Equipo activo: como máximo 5 criaturas (teamSlot 0..4). */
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
  /** null mientras el héroe es Aspirante y aún no elige clase con la Maestra Eira. */
  role: RoleId | null;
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
  /** Jefe de mazmorra: el cliente lo dibuja mucho más grande y con nombre especial. */
  boss?: boolean;
  /** Escala visual opcional para jefes u otros salvajes especiales. */
  scale?: number;
  /** Estados activos del salvaje. */
  poisoned?: boolean;
  frozen?: boolean;
  slowed?: boolean;
}

export interface NodeState {
  id: string;
  x: number;
  y: number;
  ready: boolean;
  respawnAt: number | null;
}

export type PortalDangerTier = 'verde' | 'azul' | 'amarillo' | 'naranja' | 'rojo';

export interface WorldPortalSnapshot {
  id: string;
  dungeonId: string;
  dungeonName: string;
  x: number;
  y: number;
  tier: PortalDangerTier;
  color: string;
  dangerLabel: string;
  minParty: number;
}

export interface RoomSnapshot {
  mapId: MapId;
  channel: number;
  players: PublicPlayer[];
  wilds: WildSpawn[];
  nodes: NodeState[];
  portal?: WorldPortalSnapshot | null;
}

export interface AttackHit {
  spawnId: string;
  damage: number;
  hp: number;
  defeated: boolean;
  /** Golpe crítico (sólo informativo para el cliente). */
  crit?: boolean;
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
  /** Catálogo de origen relativo a la raíz del repo; si falta, usa MUSIC_SOURCE_RELATIVE. */
  source?: string;
}

/* ----------------------------------- Amigos ----------------------------------- */

export interface FriendInfo {
  id: string;
  name: string;
  level: number;
  role: RoleId;
  online: boolean;
  mapId: MapId;
  channel: number;
  lastSeen: number;
}

/** Reseña pública de un jugador para el doble clic / lista de amigos. */
export interface PlayerInspectProfile {
  id: string;
  name: string;
  role: RoleId;
  level: number;
  hp: number;
  maxHp: number;
  weapon: WeaponId;
  weaponLevel: number;
  mapId: MapId;
  channel: number;
  online: boolean;
  isFriend: boolean;
  team: Array<{ speciesId: SpeciesId; name: string; level: number }>;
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
  name: string;
  level: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
}

/* ----------------------------------- Mazmorras ----------------------------------- */

export type DungeonOutcome = 'victory' | 'defeat';
export type DungeonPuzzleMode = 'runas' | 'laberinto' | 'acertijo';
export type DungeonEventKind = 'bendicion' | 'tesoro' | 'emboscada' | 'eco';
/** Capacidad de clase que una mazmorra puede exigir (pruebas duras). */
export type DungeonCapability = 'fuerza' | 'sigilo' | 'traslacion' | 'precision';
/** Tipo de prueba por nivel: oleadas, exploración o una prueba de capacidad. */
export type DungeonChallengeKind =
  | 'asedio'
  | 'exploracion'
  | 'sigilo'
  | 'fuerza'
  | 'traslacion'
  | 'precision'
  | 'salas';

export interface DungeonChallengeSnapshot {
  kind: DungeonChallengeKind;
  title: string;
  hint: string;
  done: boolean;
  pulseInMs: number | null;
  seals: Array<{ id: string; x: number; y: number; capability: DungeonCapability; done: boolean }>;
}

export interface DungeonEventSnapshot {
  id: string;
  kind: DungeonEventKind;
  title: string;
  description: string;
  done: boolean;
  x?: number;
  y?: number;
}

export interface DungeonStateSnapshot {
  runId: string;
  dungeonId: string;
  name: string;
  phase: 'active' | 'victory' | 'defeat';
  floor: number;
  totalFloors: number;
  floorName: string;
  story: string;
  events: DungeonEventSnapshot[];
  wave: number;
  totalWaves: number;
  /** Tiempo restante aproximado hasta la próxima oleada (ms) o null. */
  nextWaveInMs: number | null;
  /** Tiempo restante antes de que se agote la incursión (ms). */
  timeLeftMs: number;
  enemiesLeft: number;
  altar: { x: number; y: number; hp: number; maxHp: number } | null;
  bossSpawnId: string | null;
  bossName: string | null;
  /** Rompecabezas cooperativo del sello: runas repartidas por la arena. */
  puzzle: {
    mode: DungeonPuzzleMode;
    title: string;
    hint: string;
    total: number;
    collected: number;
    runes: Array<{ id: string; x: number; y: number; collected: boolean; order?: number }>;
  };
  /** Rocas empujables y placas de presión que bloquean el portal. */
  rocks: Array<{ id: string; x: number; y: number; onPlate: boolean }>;
  plates: Array<{ id: string; x: number; y: number; occupied: boolean }>;
  rocksSolved: boolean;
  /** Mini-juego de conectar caminos (solo en algunas mazmorras/niveles). */
  pathPuzzle: {
    solved: boolean;
    tiles: Array<{ id: string; x: number; y: number; sides: number[] }>;
  } | null;
  /** Prueba de capacidad del nivel (sigilo, traslación, fuerza, precisión o salas). */
  challenge: DungeonChallengeSnapshot;
  /** Salida al siguiente nivel: requiere que todo el grupo pise sus runas. */
  portal: {
    x: number;
    y: number;
    open: boolean;
    waiting: number;
    required: number;
    runes: Array<{ id: string; x: number; y: number; occupied: boolean }>;
  } | null;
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
  /** Si el grupo completó el sello de runas de la mazmorra. */
  puzzleSolved: boolean;
  floorsCleared?: number;
  discoveries?: number;
  synergyBonus?: number;
  durationMs: number;
}
