import type {
  ActiveEffectKind,
  AttackHit,
  CreatureInstance,
  Direction,
  DungeonResultSummary,
  DungeonStateSnapshot,
  WorldPortalSnapshot,
  EnemyStatusKind,
  FriendInfo,
  Gender,
  InstantEffectKind,
  MapId,
  NodeState,
  PartySnapshot,
  PlayerEffectState,
  PlayerInspectProfile,
  PlayerProfile,
  PublicPlayer,
  RoleId,
  RoomSnapshot,
  SpecialAttackPattern,
  SpeciesId,
  SummonSnapshot,
  WeaponId,
  WildSpawn,
} from './types';
import { DIRECTIONS } from './types';
import { isRoleId } from './content/roles';

/* ----------------------------- Cliente -> Servidor ----------------------------- */

export type ClientMessage =
  | {
      type: 'hello';
      token: string;
      name: string;
      channel: number;
      gender: Gender;
      appearance: number;
      /** Rol de batalla elegido al crear el personaje (ignorado al reconectar). */
      role: string;
      /** Clave de acceso (4–32 caracteres): obligatoria al crear y al iniciar sesión. */
      pin?: string;
      /** true = entrar con un personaje existente (nombre + clave) en vez de crear uno nuevo. */
      login?: boolean;
    }
  | { type: 'face'; dir: Direction }
  | { type: 'chat:send'; text: string }
  | { type: 'move'; seq: number; x: number; y: number; dir: Direction }
  | { type: 'attack'; dir: Direction; secondary?: boolean }
  | { type: 'wild:capture'; spawnId: string }
  | { type: 'team:equip'; creatureId: string }
  | { type: 'team:unequip'; creatureId: string }
  | { type: 'creature:revive'; creatureId: string }
  | { type: 'node:collect'; nodeId: string }
  | { type: 'heal:request' }
  | { type: 'potion:use' }
  | { type: 'mana-potion:use' }
  | { type: 'return:useMap' }
  | { type: 'quest:accept'; questId: string }
  | { type: 'quest:claim'; questId: string }
  | { type: 'shop:buyBalls'; quantity: number }
  | { type: 'shop:buyPotions'; quantity: number }
  | { type: 'shop:buyManaPotions'; quantity: number }
  | { type: 'shop:buyMaps'; quantity: number }
  | { type: 'shop:buyRevives'; quantity: number }
  | { type: 'weapon:upgrade' }
  | { type: 'ability:learn'; skillId: string }
  | { type: 'ability:cast'; skillId: string; dir?: Direction }
  | { type: 'party:invite'; targetName: string }
  | { type: 'party:respond'; fromId: string; accept: boolean }
  | { type: 'party:leave' }
  | { type: 'party:kick'; playerId: string }
  | { type: 'dungeon:enter'; dungeonId: string }
  | { type: 'dungeon:leave' }
  | { type: 'friend:add'; targetName: string }
  | { type: 'friend:remove'; friendId: string }
  | { type: 'player:inspect'; playerId: string }
  | { type: 'admin:setLevel'; level: number }
  | { type: 'admin:setRole'; role: RoleId }
  | { type: 'admin:god'; enabled: boolean }
  | { type: 'admin:killAll' }
  | { type: 'admin:teleport'; mapId: string }
  | { type: 'admin:players' }
  | { type: 'admin:teleportToPlayer'; playerId: string }
  | { type: 'admin:teleportPlayerToMe'; playerId: string }
  | { type: 'admin:heal' }
  | { type: 'admin:mana' }
  | { type: 'admin:resources' }
  | { type: 'admin:maxSkills' };

/* ----------------------------- Servidor -> Cliente ----------------------------- */

export interface WelcomeMessage {
  type: 'welcome';
  profile: PlayerProfile;
  room: RoomSnapshot;
  serverTime: number;
  newCharacter: boolean;
  /** Compañero aleatorio entregado al crear el personaje. */
  starter?: CreatureInstance;
}

export interface MapChangedMessage {
  type: 'map:changed';
  room: RoomSnapshot;
  serverTime: number;
}

export interface PlayerAttackedMessage {
  type: 'player:attacked';
  playerId: string;
  weapon: WeaponId;
  dir: Direction;
  /** Segundo ataque principal (área, desbloqueado en nivel 30). */
  secondary?: boolean;
  hits: AttackHit[];
}

export interface PlayerHurtMessage {
  type: 'player:hurt';
  playerId: string;
  /** Daño real recibido tras absorber escudo. */
  damage: number;
  absorbed: number;
  hp: number;
  /** El ataque fue esquivado por completo. */
  evaded?: boolean;
}

export interface CaptureResultMessage {
  type: 'capture:result';
  playerId: string;
  spawnId: string;
  success: boolean;
  chance: number;
}

export interface SkillTriggeredMessage {
  type: 'skill:triggered';
  playerId: string;
  creatureId: string;
  speciesId: SpeciesId;
  kind: 'attack' | 'heal' | 'shield';
  hits?: AttackHit[];
  heal?: number;
  shield?: number;
  durationMs?: number;
}

export interface EffectsUpdatedMessage {
  type: 'effects:updated';
  /** Buffs/escudos activos del dueño de la sesión con tiempo restante. */
  effects: PlayerEffectState[];
  /** Enfriamientos restantes por id de habilidad (ms). */
  cooldowns: Record<string, number>;
}

export interface AbilityCastMessage {
  type: 'ability:cast';
  playerId: string;
  skillId: string;
  dir?: Direction;
  kind?: ActiveEffectKind | InstantEffectKind | EnemyStatusKind;
  hits?: AttackHit[];
  heal?: number;
  shield?: number;
  haste?: number;
  damageBuff?: number;
  damageReduction?: number;
  /** Valor genérico del efecto activo aplicado (velocidad de ataque, crítico, curación…). */
  effectValue?: number;
  durationMs?: number;
  pattern?: SpecialAttackPattern;
  color?: string;
  /** Tick de curación periódica: el cliente sólo muestra el +HP. */
  tick?: boolean;
  /** Invocación creada (kind summon). */
  summonId?: string;
  /** Aliado revivido (kind revive). */
  revivedPlayerId?: string;
  /** Número de enemigos provocados (kind taunt). */
  taunted?: number;
  /** Nombre de la habilidad (para textos de FX). */
  skillName?: string;
}

export interface AdminPlayerLocation {
  id: string;
  name: string;
  role: RoleId;
  level: number;
  mapId: MapId;
  mapName: string;
  dungeonName?: string;
  floor?: number;
  channel: number;
  x: number;
  y: number;
  downed: boolean;
}

export type ServerMessage =
  | WelcomeMessage
  | MapChangedMessage
  | { type: 'error'; code: string; message: string }
  | { type: 'notice'; message: string; tone?: 'info' | 'good' | 'warn' }
  | { type: 'profile'; profile: PlayerProfile }
  | { type: 'player:joined'; player: PublicPlayer }
  | { type: 'player:left'; playerId: string }
  | { type: 'player:moved'; playerId: string; seq: number; x: number; y: number; dir: Direction }
  | { type: 'player:faced'; playerId: string; dir: Direction }
  | { type: 'chat:message'; playerId: string; playerName: string; role: RoleId; text: string }
  | { type: 'player:corrected'; seq: number; x: number; y: number; dir: Direction }
  | PlayerAttackedMessage
  | PlayerHurtMessage
  | CaptureResultMessage
  | SkillTriggeredMessage
  | EffectsUpdatedMessage
  | AbilityCastMessage
  | { type: 'wild:spawned'; wild: WildSpawn }
  | {
      type: 'wild:attacked';
      spawnId: string;
      targetId: string;
      ranged?: boolean;
      projectile?: 'fire' | 'orb' | 'spike';
      flightMs?: number;
    }
  | { type: 'wild:updated'; wild: WildSpawn }
  | { type: 'wild:moved'; spawnId: string; x: number; y: number; dir: Direction }
  | { type: 'wild:removed'; spawnId: string; reason: 'fainted' | 'captured' | 'expired' }
  | { type: 'node:updated'; node: NodeState }
  | { type: 'party:updated'; party: PartySnapshot | null }
  | { type: 'party:invited'; fromId: string; fromName: string; fromRole: RoleId }
  | { type: 'portal:updated'; portal: WorldPortalSnapshot | null }
  | { type: 'dungeon:state'; state: DungeonStateSnapshot }
  | { type: 'dungeon:result'; result: DungeonResultSummary }
  | { type: 'friends:updated'; friends: FriendInfo[] }
  | { type: 'player:profile'; profile: PlayerInspectProfile }
  | { type: 'admin:players'; players: AdminPlayerLocation[] }
  | { type: 'summon:spawned'; summon: SummonSnapshot }
  | { type: 'summon:removed'; summonId: string; reason: 'expired' | 'run-ended' | 'replaced' | 'defeated' | 'recalled' }
  | { type: 'summon:moved'; summonId: string; x: number; y: number }
  | { type: 'summon:attacked'; summonId: string; ownerId: string; hits: AttackHit[] };

/* --------------------------------- Validación --------------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value);
}

function isString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxLength;
}

function isDirection(value: unknown): value is Direction {
  return typeof value === 'string' && (DIRECTIONS as readonly string[]).includes(value);
}

/**
 * Convierte un mensaje crudo del socket en un ClientMessage seguro.
 * Devuelve null si la forma no es válida. Las reglas de juego se validan en el servidor.
 */
export function parseClientMessage(input: unknown): ClientMessage | null {
  if (!isRecord(input) || typeof input.type !== 'string') return null;

  switch (input.type) {
    case 'hello':
      if (!isString(input.token, 64) || typeof input.name !== 'string' || input.name.length > 64) return null;
      if (!isInt(input.channel) || typeof input.gender !== 'string' || !isInt(input.appearance)) return null;
      if (typeof input.role !== 'string' || input.role.length > 20) return null;
      if (input.pin !== undefined && (typeof input.pin !== 'string' || input.pin.length > 64)) return null;
      if (input.login !== undefined && typeof input.login !== 'boolean') return null;
      return {
        type: 'hello',
        token: input.token,
        name: input.name,
        channel: input.channel,
        gender: input.gender as Gender,
        appearance: input.appearance,
        role: input.role,
        ...(input.pin !== undefined ? { pin: input.pin } : {}),
        ...(input.login === true ? { login: true } : {}),
      };

    case 'face':
      if (!isDirection(input.dir)) return null;
      return { type: 'face', dir: input.dir };

    case 'chat:send': {
      if (typeof input.text !== 'string' || input.text.length > 400) return null;
      const text = input.text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
      if (!text || text.length > 160) return null;
      return { type: 'chat:send', text };
    }

    case 'move':
      if (!isInt(input.seq) || !isInt(input.x) || !isInt(input.y) || !isDirection(input.dir)) return null;
      if (input.seq < 0 || input.seq > 2_000_000_000) return null;
      return { type: 'move', seq: input.seq, x: input.x, y: input.y, dir: input.dir };

    case 'attack':
      if (!isDirection(input.dir)) return null;
      if (input.secondary !== undefined && typeof input.secondary !== 'boolean') return null;
      return input.secondary === true
        ? { type: 'attack', dir: input.dir, secondary: true }
        : { type: 'attack', dir: input.dir };

    case 'wild:capture':
      if (!isString(input.spawnId, 80)) return null;
      return { type: 'wild:capture', spawnId: input.spawnId };

    case 'team:equip':
      if (!isString(input.creatureId, 80)) return null;
      return { type: 'team:equip', creatureId: input.creatureId };

    case 'team:unequip':
      if (!isString(input.creatureId, 80)) return null;
      return { type: 'team:unequip', creatureId: input.creatureId };

    case 'creature:revive':
      if (!isString(input.creatureId, 80)) return null;
      return { type: 'creature:revive', creatureId: input.creatureId };

    case 'node:collect':
      if (!isString(input.nodeId, 80)) return null;
      return { type: 'node:collect', nodeId: input.nodeId };

    case 'heal:request':
      return { type: 'heal:request' };

    case 'potion:use':
      return { type: 'potion:use' };

    case 'mana-potion:use':
      return { type: 'mana-potion:use' };

    case 'return:useMap':
      return { type: 'return:useMap' };

    case 'quest:accept':
      if (!isString(input.questId, 80)) return null;
      return { type: 'quest:accept', questId: input.questId };

    case 'quest:claim':
      if (!isString(input.questId, 80)) return null;
      return { type: 'quest:claim', questId: input.questId };

    case 'shop:buyBalls':
      if (!isInt(input.quantity) || input.quantity < 1 || input.quantity > 5) return null;
      return { type: 'shop:buyBalls', quantity: input.quantity };

    case 'shop:buyPotions':
      if (!isInt(input.quantity) || input.quantity < 1 || input.quantity > 5) return null;
      return { type: 'shop:buyPotions', quantity: input.quantity };

    case 'shop:buyManaPotions':
      if (!isInt(input.quantity) || input.quantity < 1 || input.quantity > 5) return null;
      return { type: 'shop:buyManaPotions', quantity: input.quantity };

    case 'shop:buyMaps':
      if (!isInt(input.quantity) || input.quantity < 1 || input.quantity > 5) return null;
      return { type: 'shop:buyMaps', quantity: input.quantity };

    case 'shop:buyRevives':
      if (!isInt(input.quantity) || input.quantity < 1 || input.quantity > 5) return null;
      return { type: 'shop:buyRevives', quantity: input.quantity };

    case 'weapon:upgrade':
      return { type: 'weapon:upgrade' };

    case 'ability:learn':
      if (!isString(input.skillId, 80)) return null;
      return { type: 'ability:learn', skillId: input.skillId };

    case 'ability:cast':
      if (!isString(input.skillId, 80)) return null;
      if (input.dir !== undefined && !isDirection(input.dir)) return null;
      return input.dir === undefined
        ? { type: 'ability:cast', skillId: input.skillId }
        : { type: 'ability:cast', skillId: input.skillId, dir: input.dir };

    case 'party:invite': {
      if (typeof input.targetName !== 'string' || input.targetName.length > 64) return null;
      const targetName = input.targetName.trim();
      if (!targetName) return null;
      return { type: 'party:invite', targetName };
    }

    case 'party:respond':
      if (!isString(input.fromId, 80)) return null;
      if (typeof input.accept !== 'boolean') return null;
      return { type: 'party:respond', fromId: input.fromId, accept: input.accept };

    case 'party:leave':
      return { type: 'party:leave' };

    case 'party:kick':
      if (!isString(input.playerId, 80)) return null;
      return { type: 'party:kick', playerId: input.playerId };

    case 'dungeon:enter':
      if (!isString(input.dungeonId, 80)) return null;
      return { type: 'dungeon:enter', dungeonId: input.dungeonId };

    case 'dungeon:leave':
      return { type: 'dungeon:leave' };

    case 'friend:add': {
      if (typeof input.targetName !== 'string' || input.targetName.length > 64) return null;
      const targetName = input.targetName.trim();
      if (!targetName) return null;
      return { type: 'friend:add', targetName };
    }

    case 'friend:remove':
      if (!isString(input.friendId, 80)) return null;
      return { type: 'friend:remove', friendId: input.friendId };

    case 'player:inspect':
      if (!isString(input.playerId, 80)) return null;
      return { type: 'player:inspect', playerId: input.playerId };

    case 'admin:setLevel':
      if (!isInt(input.level) || input.level < 1 || input.level > 255) return null;
      return { type: 'admin:setLevel', level: input.level };

    case 'admin:setRole':
      if (!isRoleId(input.role)) return null;
      return { type: 'admin:setRole', role: input.role };

    case 'admin:god':
      if (typeof input.enabled !== 'boolean') return null;
      return { type: 'admin:god', enabled: input.enabled };

    case 'admin:killAll':
      return { type: 'admin:killAll' };

    case 'admin:teleport':
      if (!isString(input.mapId, 80)) return null;
      return { type: 'admin:teleport', mapId: input.mapId };

    case 'admin:players':
      return { type: 'admin:players' };

    case 'admin:teleportToPlayer':
      if (!isString(input.playerId, 80)) return null;
      return { type: 'admin:teleportToPlayer', playerId: input.playerId };

    case 'admin:teleportPlayerToMe':
      if (!isString(input.playerId, 80)) return null;
      return { type: 'admin:teleportPlayerToMe', playerId: input.playerId };

    case 'admin:heal':
      return { type: 'admin:heal' };

    case 'admin:mana':
      return { type: 'admin:mana' };

    case 'admin:resources':
      return { type: 'admin:resources' };

    case 'admin:maxSkills':
      return { type: 'admin:maxSkills' };

    default:
      return null;
  }
}

export function serializeServerMessage(message: ServerMessage): string {
  return JSON.stringify(message);
}
