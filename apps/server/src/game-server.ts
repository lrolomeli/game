import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ARENA_META,
  BALL_PACKS,
  MAPS,
  MAX_PLAYER_LEVEL,
  MAX_POTIONS,
  MAX_MANA_POTIONS,
  MAX_RETURN_MAPS,
  MAX_REVIVE_ITEMS,
  POTION_PACKS,
  MANA_POTION_PACKS,
  RETURN_MAP_PACKS,
  REVIVE_ITEM_PACKS,
  MAX_TEAM_SIZE,
  MAX_WEAPON_LEVEL,
  attackSkillDamageMultiplier,
  manaPotionRestoreAmount,
  potionDropChance,
  potionHealAmount,
  ROLES,
  SPECIES,
  SPECIES_LIST,
  STARTER_LEVEL,
  roleMaxMana,
  roleWeapon,
  WEAPON_UPGRADES,
  WEAPONS,
  weaponUpgradeMultiplier,
  acceptQuest,
  awardPlayerXp,
  awardXp,
  canCastSkill,
  claimQuest,
  collectForGatherQuest,
  canCaptureWild,
  DUNGEONS,
  getDungeon,
  companionAttackDamage,
  companionHealAmount,
  companionShieldAmount,
  createCreature,
  difficultyForMap,
  exitAt,
  fieldCaptureChance,
  getMap,
  getMapDungeonId,
  getQuest,
  getSkill,
  portalDangerForDungeon,
  getWildSpawnPoints,
  huntRewards,
  isAdjacent,
  isDirection,
  isGender,
  isRoleId,
  isSpecies,
  isValidAppearance,
  isValidChannel,
  isValidPin,
  isValidToken,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  isWalkable,
  isWeaponId,
  learnSkill,
  maxHpWithSkills,
  applyDeathXpPenalty,
  canEnterDungeon,
  CAPABILITY_INFO,
  CHALLENGE_INFO,
  capabilityForRole,
  challengeCapability,
  dungeonChallenges,
  dungeonScaling,
  MAX_PARTY_SIZE,
  partyXpMultiplier,
  scaledEnemyCount,
  type DungeonBossDef,
  type DungeonCapability,
  type DungeonChallengeKind,
  type DungeonDef,
  type DungeonEventKind,
  type DungeonOutcome,
  type DungeonPuzzleMode,
  type DungeonResultSummary,
  type DungeonStateSnapshot,
  type PartyMemberInfo,
  type PartySnapshot,
  type SummonSnapshot,
  type WorldPortalSnapshot,
  nextChaseStep,
  offsetTile,
  parseClientMessage,
  passiveTotals,
  progressCombatQuests,
  rollWeaponDamage,
  serializeServerMessage,
  skillCooldownWithPassives,
  skillDisplayName,
  skillManaCost,
  SECONDARY_ATTACK_MAX_TARGETS,
  roleThreatMultiplier,
  skillsForRole,
  specialAttackTargets,
  spentSkillPoints,
  unlockNotices,
  validateName,
  wildMaxHp,
  WEAPONS as WEAPON_CATALOG,
  weaponTargetIds,
  wildAttackDamage,
  wildProjectileFlightMs,
  wildProjectileKind,
  wildRangedAttackRange,
  type AbilityCastMessage,
  type ActiveEffectKind,
  type ActiveEffectState,
  type AttackHit,
  type ClientMessage,
  type CreatureInstance,
  type Direction,
  type FriendInfo,
  type GameMapDef,
  type Gender,
  type MapId,
  type NodeState,
  type PlayerEffectState,
  type PlayerInspectProfile,
  type PlayerProfile,
  type PublicPlayer,
  type RoleId,
  type RoomSnapshot,
  type ServerMessage,
  type SkillDef,
  type SkillEffectDef,
  type SpeciesId,
  type TilePos,
  type WeaponId,
  type WildSpawn,
} from '@game/shared';
import { GameDatabase } from './db';
import { createStaticHandler } from './static';

export interface GameServerOptions {
  port?: number;
  host?: string;
  dbPath?: string;
  clientDist?: string | null;
  spawnIntervalMs?: number;
  wildTtlMs?: number;
  nodeRespawnMs?: number;
  tickIntervalMs?: number;
  rng?: () => number;
  log?: (line: string) => void;
}

export interface GameServerHandle {
  port: number;
  url: string;
  db: GameDatabase;
  game: GameServer;
  close: () => Promise<void>;
  tick: (now?: number) => void;
  stats: () => { rooms: number; sessions: number; wilds: number };
}

interface Session {
  alive: boolean;
  ws: WebSocket;
  playerId: string | null;
  profile: PlayerProfile | null;
  roomKey: string | null;
  lastSeq: number;
  moveTokens: number;
  moveRefillAt: number;
  msgTokens: number;
  msgRefillAt: number;
  nextAttackAt: number;
  /** Enfriamiento de las habilidades automáticas de cada criatura del equipo. */
  skillReadyAt: Map<string, number>;
  /** Buffs/escudos activos del héroe (haste, heal_over_time, damage_buff, shield). */
  effects: ActiveEffectState[];
  /** Enfriamiento de las habilidades activas del héroe (skillId → instante listo). */
  cooldowns: Map<string, number>;
}

interface WildEntity {
  id: string;
  speciesId: SpeciesId;
  level: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  aggro: boolean;
  dir: Direction;
  targetId: string | null;
  nextMoveAt: number;
  nextAttackAt: number;
  expiresAt: number;
  /** Amenaza por jugador (mazmorras): el más amenazante es el objetivo. */
  threat?: Map<string, number>;
  /** Provocación activa: quién y hasta cuándo. */
  tauntedBy?: string | null;
  tauntUntil?: number;
  /** Multiplicador de daño regional/dungeon. */
  damageMultiplier?: number;
  /** Marca de mazmorra. */
  dungeonRunId?: string;
  isBoss?: boolean;
  nextPulseAt?: number;
  bossDef?: DungeonBossDef;
  nextSummonAt?: number;
  /** Congelación: mientras dure no se mueve, no ataca ni usa habilidades. */
  frozen?: boolean;
  frozenUntil?: number;
  /** Veneno: pierde vida cada segundo durante `poisonUntil`. */
  poisoned?: boolean;
  poisonUntil?: number;
  poisonNextTickAt?: number;
  poisonDamage?: number;
  poisonSourceId?: string;
  poisonSkillId?: string;
}

interface SummonEntity {
  id: string;
  creatureId: string;
  ownerId: string;
  speciesId: SpeciesId;
  name: string;
  level: number;
  x: number;
  y: number;
  dir: Direction;
  hp: number;
  maxHp: number;
  expiresAt: number;
  nextMoveAt: number;
  nextAttackAt: number;
  power: number;
}

interface Party {
  id: string;
  leaderId: string;
  memberIds: string[];
  /** Invitaciones pendientes: objetivo → quién invitó y cuándo expira. */
  pending: Map<string, { fromId: string; expiresAt: number }>;
  /** Última ficha conocida de miembros desconectados (nombre, rol, nivel, mapa). */
  cached: Map<string, { name: string; role: RoleId; level: number; mapId: MapId; channel: number }>;
}

interface DungeonRun {
  id: string;
  partyId: string;
  dungeonId: string;
  def: DungeonDef;
  roomKey: string;
  startedAt: number;
  phase: 'active' | 'victory' | 'defeat';
  /** Índice de la oleada actual (1..waves.length). */
  waveIndex: number;
  /** Nivel actual de la mazmorra (1..totalFloors) y oleadas ya lanzadas en este nivel. */
  floorIndex: number;
  totalFloors: number;
  wavesSpawnedOnFloor: number;
  /** Instante en que se lanza la próxima oleada (Infinity mientras haya enemigos). */
  nextWaveAt: number;
  bossSpawned: boolean;
  bossSpawnId: string | null;
  bossSpawnIds: string[];
  enragedBossIds: Set<string>;
  synergyBonus: number;
  altarHp: number;
  altarMaxHp: number;
  scaling: ReturnType<typeof dungeonScaling>;
  returns: Map<string, { mapId: MapId; channel: number; x: number; y: number; dir: Direction }>;
  kills: number;
  xpGained: number;
  /** Runas del sello repartidas por la arena (rompecabezas cooperativo). */
  puzzle: Array<{ id: string; x: number; y: number; collected: boolean; order?: number }>;
  puzzleMode: DungeonPuzzleMode;
  puzzleSolved: boolean;
  discoveries: number;
  story: string;
  events: Array<{
    id: string;
    kind: DungeonEventKind;
    title: string;
    description: string;
    done: boolean;
    x?: number;
    y?: number;
  }>;
  rocks: Array<{
    id: string;
    x: number;
    y: number;
    plateX: number;
    plateY: number;
    dirX: number;
    dirY: number;
    onPlate: boolean;
  }>;
  rocksSolved: boolean;
  pathPuzzle: Array<{ id: string; x: number; y: number; rotation: number }> | null;
  pathSolved: boolean;
  portalBlockedNotified: boolean;
  /** Portal al siguiente nivel y runas que debe pisar todo el grupo a la vez. */
  portal: TilePos;
  portalRunes: TilePos[];
  portalOpen: boolean;
  portalWaitingCount: number;
  /** Prueba del nivel actual: asedio, exploración o una capacidad de clase. */
  challengeKind: DungeonChallengeKind;
  seals: Array<{ id: string; x: number; y: number; capability: DungeonCapability; done: boolean }>;
  challengeDone: boolean;
  nextPulseAt: number;
}

interface RoomPortal {
  id: string;
  dungeonId: string;
  dungeonName: string;
  x: number;
  y: number;
  tier: WorldPortalSnapshot['tier'];
  color: string;
  dangerLabel: string;
  minParty: number;
  expiresAt: number;
}

interface Room {
  key: string;
  mapId: MapId;
  channel: number;
  sessions: Map<string, Session>;
  wilds: Map<string, WildEntity>;
  summons: Map<string, SummonEntity>;
  nodes: Map<string, NodeState>;
  nextSpawnAt: number;
  spawnPoints: TilePos[];
  spawnIntervalMs: number;
  wildTtlMs: number;
  portal: RoomPortal | null;
  nextPortalAt: number;
}

const MOVE_BUCKET_CAPACITY = 3;
const MOVE_REFILL_PER_SECOND = 7;
const MSG_BUCKET_CAPACITY = 120;
const MSG_REFILL_PER_SECOND = 40;
const DEFAULT_TICK_MS = 250;
const HEARTBEAT_MS = 10_000;
const WILD_MOVE_COOLDOWN_MS = 650;
const WILD_ATTACK_COOLDOWN_MS = 1200;
const WILD_RANGED_COOLDOWN_MS = 1500;
const WILD_AGGRO_RADIUS = 1;
const WILD_CALM_DISTANCE = 10;
// Primer ataque/paso al enfadarse. Los golpes posteriores NO retrasan estos tiempos.
const WILD_AGGRO_ATTACK_WINDUP_MS = 750;
const WILD_AGGRO_MOVE_DELAY_MS = 350;

type HeartbeatSocket = WebSocket & { isAlive?: boolean };

function roomKey(mapId: MapId, channel: number): string {
  return `${mapId}:${channel}`;
}

function rawToString(data: WebSocket.RawData): string {
  if (typeof data === 'string') return data;
  if (Buffer.isBuffer(data)) return data.toString('utf8');
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  return String(data);
}

function directionFromDelta(dx: number, dy: number): Direction {
  if (dx === 1) return 'right';
  if (dx === -1) return 'left';
  if (dy === 1) return 'down';
  return 'up';
}

function deltaFor(dir: Direction): TilePos {
  if (dir === 'right') return { x: 1, y: 0 };
  if (dir === 'left') return { x: -1, y: 0 };
  if (dir === 'down') return { x: 0, y: 1 };
  return { x: 0, y: -1 };
}

function manhattan(a: TilePos, b: TilePos): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function distanceToSegment(point: TilePos, a: TilePos, b: TilePos): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return Math.hypot(point.x - a.x, point.y - a.y);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

function cloneCreature(c: CreatureInstance): CreatureInstance {
  return { ...c };
}

function cloneProfile(profile: PlayerProfile): PlayerProfile {
  return {
    ...profile,
    team: profile.team.map(cloneCreature),
    box: profile.box.map(cloneCreature),
    quests: profile.quests.map((q) => ({ ...q })),
    skills: { ...profile.skills },
  };
}

function toPublicPlayer(profile: PlayerProfile): PublicPlayer {
  return {
    id: profile.id,
    name: profile.name,
    mapId: profile.mapId,
    channel: profile.channel,
    x: profile.x,
    y: profile.y,
    dir: profile.dir,
    gender: profile.gender,
    appearance: profile.appearance,
    role: profile.weapon === 'basic' ? null : profile.role,
  };
}

function toWildSpawn(wild: WildEntity): WildSpawn {
  return {
    id: wild.id,
    speciesId: wild.speciesId,
    level: wild.level,
    x: wild.x,
    y: wild.y,
    hp: wild.hp,
    maxHp: wild.maxHp,
    aggro: wild.aggro,
    dir: wild.dir,
    ...(wild.isBoss ? { boss: true, scale: 3.8 } : {}),
    ...(wild.frozen ? { frozen: true } : {}),
    ...(wild.poisoned ? { poisoned: true } : {}),
  };
}

/**
 * Servidor autoritativo: salas mapa:canal, presencia, apariciones, combate de
 * acción con armas, captura con animabolas, equipo de 3 + mochila, habilidades
 * automáticas de las criaturas, misiones y progresión del personaje.
 */
function hashPin(pin: string, salt: string): string {
  return scryptSync(pin, salt, 32).toString('hex');
}

function verifyPin(pin: string, stored: { hash: string; salt: string }): boolean {
  const candidate = Buffer.from(hashPin(pin, stored.salt), 'hex');
  const expected = Buffer.from(stored.hash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

const PIN_RULE_MESSAGE = `La clave de acceso necesita entre ${PIN_MIN_LENGTH} y ${PIN_MAX_LENGTH} caracteres, sin espacios.`;

export class GameServer {
  readonly db: GameDatabase;
  private readonly httpServer: Server;
  private readonly wss: WebSocketServer;
  private readonly options: Required<Pick<GameServerOptions, 'nodeRespawnMs' | 'tickIntervalMs' | 'rng'>> & {
    log?: (line: string) => void;
  };
  private readonly rooms = new Map<string, Room>();
  private readonly sessions = new Set<Session>();
  private readonly activeByPlayerId = new Map<string, Session>();
  private readonly parties = new Map<string, Party>();
  private readonly partyByPlayer = new Map<string, string>();
  private readonly dungeonRuns = new Map<string, DungeonRun>();
  private readonly runByPlayer = new Map<string, string>();
  private readonly tickTimer: NodeJS.Timeout;
  private readonly heartbeatTimer: NodeJS.Timeout;
  private readonly staticHandler: ReturnType<typeof createStaticHandler>;
  private readonly overrideSpawnInterval: number | null;
  private readonly overrideWildTtl: number | null;
  private closed = false;

  constructor(options: GameServerOptions = {}) {
    this.options = {
      nodeRespawnMs: options.nodeRespawnMs ?? 45_000,
      tickIntervalMs: options.tickIntervalMs ?? DEFAULT_TICK_MS,
      rng: options.rng ?? Math.random,
      log: options.log,
    };
    this.overrideSpawnInterval = options.spawnIntervalMs ?? null;
    this.overrideWildTtl = options.wildTtlMs ?? null;
    this.db = new GameDatabase(options.dbPath ?? 'data/game.sqlite');
    this.loadPersistedParties();
    this.staticHandler = createStaticHandler(options.clientDist ?? null);
    this.httpServer = createServer((req, res) => this.handleHttp(req, res));
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
    this.wss.on('connection', (ws) => this.handleConnection(ws));
    this.httpServer.on('upgrade', (req, socket, head) => this.handleUpgrade(req, socket, head));

    const interval = Math.max(20, this.options.tickIntervalMs);
    this.tickTimer = setInterval(() => this.tick(), interval);
    this.tickTimer.unref?.();
    this.heartbeatTimer = setInterval(() => {
      for (const session of this.sessions) {
        if (!session.alive) continue;
        const ws = session.ws as HeartbeatSocket;
        if (ws.isAlive === false) {
          ws.terminate();
          continue;
        }
        ws.isAlive = false;
        try {
          ws.ping();
        } catch {
          /* el cierre limpiará la sesión */
        }
      }
    }, HEARTBEAT_MS);
    this.heartbeatTimer.unref?.();
  }

  async listen(port: number, host = '0.0.0.0'): Promise<number> {
    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => reject(error);
      this.httpServer.once('error', onError);
      this.httpServer.listen(port, host, () => {
        this.httpServer.off('error', onError);
        resolve();
      });
    });
    const address = this.httpServer.address();
    return typeof address === 'object' && address ? address.port : port;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.tickTimer);
    clearInterval(this.heartbeatTimer);
    for (const session of this.sessions) {
      session.alive = false;
      try {
        session.ws.terminate();
      } catch {
        /* ignorar */
      }
    }
    this.sessions.clear();
    this.activeByPlayerId.clear();
    this.rooms.clear();
    await new Promise<void>((resolve) => {
      this.wss.close(() => resolve());
      this.httpServer.closeAllConnections?.();
      this.httpServer.close(() => resolve());
    });
    this.db.close();
  }

  stats(): { rooms: number; sessions: number; wilds: number } {
    let wilds = 0;
    for (const room of this.rooms.values()) wilds += room.wilds.size;
    return { rooms: this.rooms.size, sessions: this.sessions.size, wilds };
  }

  /* ---------------------------------- HTTP / WS ---------------------------------- */

  private handleHttp(req: IncomingMessage, res: ServerResponse): void {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, ...this.stats(), serverTime: Date.now() }));
      return;
    }
    if (url.pathname === '/api/maps') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify(
          Object.values(MAPS).map((m) => ({
            id: m.id,
            name: m.name,
            channels: m.channels,
            requiredLevel: m.requiredLevel,
            music: m.music,
            width: m.width,
            height: m.height,
          })),
        ),
      );
      return;
    }
    if (this.staticHandler(req, res)) return;
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('No encontrado. En desarrollo usa Vite (npm run dev); en producción ejecuta npm run build.');
  }

  private handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    let pathname = '';
    try {
      pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname !== '/ws') {
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(req, socket, head, (ws) => this.wss.emit('connection', ws, req));
  }

  private handleConnection(ws: WebSocket): void {
    const now = Date.now();
    const session: Session = {
      alive: true,
      ws,
      playerId: null,
      profile: null,
      roomKey: null,
      lastSeq: 0,
      moveTokens: MOVE_BUCKET_CAPACITY,
      moveRefillAt: now,
      msgTokens: MSG_BUCKET_CAPACITY,
      msgRefillAt: now,
      nextAttackAt: 0,
      skillReadyAt: new Map(),
      effects: [],
      cooldowns: new Map(),
    };
    this.sessions.add(session);
    const heartbeat = ws as HeartbeatSocket;
    heartbeat.isAlive = true;
    ws.on('pong', () => {
      heartbeat.isAlive = true;
    });
    ws.on('message', (data) => this.onRawMessage(session, rawToString(data)));
    ws.on('close', () => this.onClose(session));
    ws.on('error', () => {
      /* el evento close limpia la sesión */
    });
  }

  private onRawMessage(session: Session, raw: string): void {
    if (!session.alive || this.closed) return;
    const now = Date.now();
    session.msgTokens = Math.min(
      MSG_BUCKET_CAPACITY,
      session.msgTokens + ((now - session.msgRefillAt) / 1000) * MSG_REFILL_PER_SECOND,
    );
    session.msgRefillAt = now;
    if (session.msgTokens < 1) return;
    session.msgTokens -= 1;

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    const message = parseClientMessage(parsed);
    if (!message) {
      this.sendError(session, 'BAD_MESSAGE', 'Mensaje no válido.');
      return;
    }

    try {
      if (message.type === 'hello') {
        this.handleHello(session, message);
        return;
      }
      if (!session.profile) {
        this.sendError(session, 'NOT_JOINED', 'Primero debes entrar en el juego.');
        return;
      }
      if (session.profile.downed && message.type !== 'face' && message.type !== 'chat:send') {
        this.sendError(session, 'DOWNED', 'Estás caído. Espera a que te resuciten o al final de la incursión.');
        return;
      }
      switch (message.type) {
        case 'face':
          this.handleFace(session, message.dir);
          break;
        case 'chat:send':
          this.handleChatSend(session, message.text);
          break;
        case 'move':
          this.handleMove(session, message);
          break;
        case 'attack':
          this.handleAttack(session, message.dir);
          break;
        case 'wild:capture':
          this.handleWildCapture(session, message.spawnId);
          break;
        case 'team:equip':
          this.handleTeamEquip(session, message.creatureId);
          break;
        case 'team:unequip':
          this.handleTeamUnequip(session, message.creatureId);
          break;
        case 'node:collect':
          this.handleCollect(session, message.nodeId);
          break;
        case 'heal:request':
          this.handleHeal(session);
          break;
        case 'potion:use':
          this.handleUsePotion(session);
          break;
        case 'mana-potion:use':
          this.handleUseManaPotion(session);
          break;
        case 'return:useMap':
          this.handleUseReturnMap(session);
          break;
        case 'quest:accept':
          this.handleQuestAccept(session, message.questId);
          break;
        case 'quest:claim':
          this.handleQuestClaim(session, message.questId);
          break;
        case 'shop:buyBalls':
          this.handleBuyBalls(session, message.quantity);
          break;
        case 'shop:buyPotions':
          this.handleBuyPotions(session, message.quantity);
          break;
        case 'shop:buyManaPotions':
          this.handleBuyManaPotions(session, message.quantity);
          break;
        case 'shop:buyMaps':
          this.handleBuyMaps(session, message.quantity);
          break;
        case 'shop:buyRevives':
          this.handleBuyRevives(session, message.quantity);
          break;
        case 'creature:revive':
          this.handleReviveCreature(session, message.creatureId);
          break;
        case 'weapon:upgrade':
          this.handleWeaponUpgrade(session);
          break;
        case 'ability:learn':
          this.handleAbilityLearn(session, message.skillId);
          break;
        case 'ability:cast':
          this.handleAbilityCast(session, message.skillId, message.dir);
          break;
        case 'dungeon:leave':
          this.handleDungeonLeave(session);
          break;
        case 'party:invite':
          this.handlePartyInvite(session, message.targetName);
          break;
        case 'party:respond':
          this.handlePartyRespond(session, message.fromId, message.accept);
          break;
        case 'party:leave':
          this.handlePartyLeave(session);
          break;
        case 'party:kick':
          this.handlePartyKick(session, message.playerId);
          break;
        case 'dungeon:enter':
          this.handleDungeonEnter(session, message.dungeonId);
          break;
        case 'friend:add':
          this.handleFriendAdd(session, message.targetName);
          break;
        case 'friend:remove':
          this.handleFriendRemove(session, message.friendId);
          break;
        case 'player:inspect':
          this.handlePlayerInspect(session, message.playerId);
          break;
        case 'admin:setLevel':
          this.handleAdminSetLevel(session, message.level);
          break;
        case 'admin:setRole':
          this.handleAdminSetRole(session, message.role);
          break;
        case 'admin:god':
          this.handleAdminGod(session, message.enabled);
          break;
        case 'admin:killAll':
          this.handleAdminKillAll(session);
          break;
        case 'admin:teleport':
          this.handleAdminTeleport(session, message.mapId);
          break;
        case 'admin:players':
          this.handleAdminPlayers(session);
          break;
        case 'admin:teleportToPlayer':
          this.handleAdminTeleportToPlayer(session, message.playerId);
          break;
        case 'admin:teleportPlayerToMe':
          this.handleAdminTeleportPlayerToMe(session, message.playerId);
          break;
        case 'admin:heal':
          this.handleAdminHeal(session);
          break;
        case 'admin:mana':
          this.handleAdminMana(session);
          break;
        case 'admin:resources':
          this.handleAdminResources(session);
          break;
        case 'admin:maxSkills':
          this.handleAdminMaxSkills(session);
          break;
      }
    } catch (error) {
      this.log(`Error procesando ${message.type} de ${session.profile?.name ?? '?'}: ${(error as Error).stack ?? error}`);
      this.sendError(session, 'INTERNAL', 'Algo salió mal en el servidor. Inténtalo de nuevo.');
    }
  }

  private onClose(session: Session): void {
    if (!session.alive) return;
    session.alive = false;
    const profile = session.profile;
    if (profile) {
      const runKey = this.runByPlayer.get(profile.id);
      if (runKey) {
        const run = this.dungeonRuns.get(runKey);
        this.runByPlayer.delete(profile.id);
        const room = this.rooms.get(runKey);
        if (room) this.removeSummonsOfOwner(room, profile.id, 'run-ended');
        // Si la sala de mazmorra queda vacía, se aborta la incursión en silencio.
        if (run && (!room || room.sessions.size <= 1)) {
          this.dungeonRuns.delete(runKey);
          this.rooms.delete(runKey);
        }
      }
      const party = this.partyOf(profile.id);
      if (party) {
        // La party permanece (también tras reinicios): el miembro queda como desconectado.
        party.cached.set(profile.id, {
          name: profile.name,
          role: profile.role,
          level: profile.level,
          mapId: profile.mapId,
          channel: profile.channel,
        });
        this.pushParty(party);
      }
    }
    this.leaveCurrentRoom(session);
    if (profile) {
      if (session.playerId && this.activeByPlayerId.get(session.playerId) === session) {
        this.activeByPlayerId.delete(session.playerId);
      }
      try {
        this.db.saveProfile(profile);
      } catch (error) {
        this.log(`No se pudo guardar al desconectar ${profile.name}: ${(error as Error).message}`);
      }
      this.notifyFriends(profile.id);
      this.log(`Salió ${profile.name}`);
    }
    this.sessions.delete(session);
  }

  /* ---------------------------------- Administración ---------------------------------- */

  private isAdminName(name: string): boolean {
    const configured = process.env.ADMIN_NAMES?.trim() || 'Pelon';
    return configured
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean)
      .includes(name.trim().toLowerCase());
  }

  private requireAdmin(session: Session): PlayerProfile | null {
    const profile = session.profile;
    if (!profile?.admin) {
      this.sendError(session, 'FORBIDDEN', 'Sólo un administrador puede usar este poder.');
      return null;
    }
    return profile;
  }

  private handleAdminSetLevel(session: Session, level: number): void {
    const profile = this.requireAdmin(session);
    if (!profile) return;
    const target = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));
    profile.level = target;
    profile.xp = 0;
    profile.skillPoints = Math.max(0, target - spentSkillPoints(profile.skills));
    profile.maxHp = maxHpWithSkills(profile);
    profile.hp = profile.maxHp;
    profile.maxMana = roleMaxMana(profile.role, profile.level);
    profile.mana = profile.maxMana;
    this.commitProfile(session);
    this.sendProfile(session);
    if (profile.adminGodMode) profile.adminGodMode = true;
    this.sendNotice(session, `Nivel de administrador fijado en ${target}.`, 'good');
    this.notifyFriends(profile.id);
    const party = this.partyOf(profile.id);
    if (party) this.pushParty(party);
  }

  private handleAdminSetRole(session: Session, role: RoleId): void {
    const profile = this.requireAdmin(session);
    if (!profile) return;
    if (!isRoleId(role)) {
      this.sendError(session, 'BAD_ROLE', 'Esa clase no existe.');
      return;
    }
    profile.role = role;
    profile.weapon = roleWeapon(role);
    profile.skills = {};
    profile.skillPoints = Math.max(0, profile.level);
    profile.maxHp = maxHpWithSkills(profile);
    profile.hp = profile.maxHp;
    profile.maxMana = roleMaxMana(role, profile.level);
    profile.mana = profile.maxMana;
    session.cooldowns.clear();
    session.skillReadyAt.clear();
    this.clearEffects(session);
    this.commitProfile(session);
    this.sendProfile(session);
    this.pushPartyForPlayer(profile.id);
    this.sendNotice(
      session,
      `Clase de administrador cambiada a ${ROLES[role].name}. Se reiniciaron tus habilidades para que pruebes su rama.`,
      'good',
    );
  }

  private handleAdminGod(session: Session, enabled: boolean): void {
    const profile = this.requireAdmin(session);
    if (!profile) return;
    profile.adminGodMode = enabled;
    this.sendProfile(session);
    this.sendNotice(session, enabled ? 'Modo Dios activado: no recibirás daño.' : 'Modo Dios desactivado.', 'info');
  }

  private handleAdminKillAll(session: Session): void {
    this.requireAdmin(session);
    const room = this.currentRoom(session);
    if (!room) return;
    const wilds = [...room.wilds.values()];
    for (const wild of wilds) {
      this.onDungeonWildDefeated(room, wild);
      room.wilds.delete(wild.id);
      this.broadcast(room, { type: 'wild:removed', spawnId: wild.id, reason: 'fainted' });
    }
    this.broadcast(room, {
      type: 'notice',
      message: `Administrador eliminó ${wilds.length} monstruo${wilds.length === 1 ? '' : 's'} de la sala.`,
      tone: 'warn',
    });
    const run = room.key.startsWith('dungeon:') ? this.dungeonRuns.get(room.key) : null;
    if (run) this.sendDungeonState(room, run);
  }

  /** Sale de la incursión actual sin penalizaciones antes de un viaje de admin. */
  private abandonAdminDungeon(session: Session): void {
    const profile = session.profile;
    if (!profile) return;
    const runKey = this.runByPlayer.get(profile.id);
    if (!runKey) return;
    const room = this.rooms.get(runKey);
    this.runByPlayer.delete(profile.id);
    if (!room) return;
    this.removeSummonsOfOwner(room, profile.id, 'run-ended');
    if (room.sessions.size <= 1) {
      room.wilds.clear();
      room.summons.clear();
      this.dungeonRuns.delete(runKey);
      this.rooms.delete(runKey);
    }
  }

  private handleAdminTeleport(session: Session, rawMapId: string): void {
    const profile = this.requireAdmin(session);
    if (!profile) return;
    if (!Object.prototype.hasOwnProperty.call(MAPS, rawMapId)) {
      this.sendError(session, 'UNKNOWN_MAP', 'Ese mapa no existe.');
      return;
    }
    const mapId = rawMapId as MapId;
    const map = MAPS[mapId];
    if (map.instanceOnly) {
      const dungeon = Object.values(DUNGEONS).find((entry) => entry.arenaMapId === mapId);
      if (!dungeon) {
        this.sendError(session, 'INSTANCE_MAP', 'Esa arena no pertenece a ninguna mazmorra.');
        return;
      }
      this.abandonAdminDungeon(session);
      this.handleDungeonEnter(session, dungeon.id, true, true);
      return;
    }
    this.abandonAdminDungeon(session);
    this.runByPlayer.delete(profile.id);
    const channel = Math.min(Math.max(1, profile.channel), map.channels);
    this.relocatePlayer(session, mapId, channel, map.spawn.x, map.spawn.y, map.spawn.dir);
    this.sendNotice(session, `Administrador: teletransportado a ${map.name}.`, 'good');
  }

  private handleAdminPlayers(session: Session): void {
    const profile = this.requireAdmin(session);
    if (!profile) return;
    const players = [...this.activeByPlayerId.values()]
      .map((other) => other.profile)
      .filter((other): other is PlayerProfile => Boolean(other))
      .map((other) => {
        const run = this.runOf(other.id);
        return {
          id: other.id,
          name: other.name,
          role: other.role,
          level: other.level,
          mapId: other.mapId,
          mapName: getMap(other.mapId).name,
          ...(run ? { dungeonName: run.def.name, floor: run.floorIndex } : {}),
          channel: other.channel,
          x: other.x,
          y: other.y,
          downed: other.downed,
        };
      })
      .sort((a, b) => (a.mapName + a.name).localeCompare(b.mapName + b.name));
    this.send(session, { type: 'admin:players', players });
  }

  private findAdminTeleportSpot(
    map: GameMapDef,
    target: PlayerProfile,
    room: Room | null,
  ): TilePos {
    const occupied = (x: number, y: number): boolean => {
      if (room?.wilds && this.wildAt(room, x, y)) return true;
      if (room) {
        for (const other of room.sessions.values()) {
          const p = other.profile;
          if (p && p.x === x && p.y === y) return true;
        }
      }
      return false;
    };
    const offsets: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
      [0, 0],
    ];
    for (const [dx, dy] of offsets) {
      const x = target.x + dx;
      const y = target.y + dy;
      if (!isWalkable(map, x, y) || exitAt(map, x, y)) continue;
      if (dx === 0 && dy === 0) continue;
      if (occupied(x, y)) continue;
      return { x, y };
    }
    if (isWalkable(map, target.x, target.y) && !occupied(target.x, target.y)) {
      return { x: target.x, y: target.y };
    }
    return { x: map.spawn.x, y: map.spawn.y };
  }

  private handleAdminTeleportToPlayer(session: Session, playerId: string): void {
    const profile = this.requireAdmin(session);
    if (!profile) return;
    const target = this.activeByPlayerId.get(playerId);
    const targetProfile = target?.profile;
    if (!target || !targetProfile) {
      this.sendError(session, 'PLAYER_NOT_FOUND', 'Ese héroe ya no está en línea.');
      return;
    }
    if (targetProfile.id === profile.id) {
      this.sendNotice(session, 'Ya estás en tu propia ubicación.', 'info');
      return;
    }
    const targetMap = getMap(targetProfile.mapId);
    const targetRoom = target.roomKey ? this.rooms.get(target.roomKey) ?? null : null;
    const targetRun = targetRoom ? this.dungeonRuns.get(targetRoom.key) ?? null : null;
    if (targetRun && targetRoom) {
      this.abandonAdminDungeon(session);
      this.leaveCurrentRoom(session);
      const spot = this.findAdminTeleportSpot(targetMap, targetProfile, targetRoom);
      profile.mapId = targetRoom.mapId;
      profile.channel = targetRoom.channel;
      profile.x = spot.x;
      profile.y = spot.y;
      profile.dir = targetProfile.dir;
      profile.downed = false;
      if (profile.hp <= 0) profile.hp = profile.maxHp;
      targetRoom.sessions.set(profile.id, session);
      session.roomKey = targetRoom.key;
      this.runByPlayer.set(profile.id, targetRoom.key);
      this.commitProfile(session);
      this.sendProfile(session);
      this.broadcast(targetRoom, { type: 'player:joined', player: toPublicPlayer(profile) }, profile.id);
      this.send(session, {
        type: 'map:changed',
        room: this.roomSnapshot(targetRoom, profile.id),
        serverTime: Date.now(),
      });
      this.sendDungeonState(targetRoom, targetRun);
      this.sendNotice(
        session,
        `Administrador: teletransportado junto a ${targetProfile.name} en ${targetRun.def.name}.`,
        'good',
      );
      return;
    }
    if (targetMap.instanceOnly) {
      this.sendError(session, 'INSTANCE_MAP', `${targetProfile.name} está en una instancia en la que no se puede entrar.`);
      return;
    }
    this.abandonAdminDungeon(session);
    const channel = Math.min(Math.max(1, targetProfile.channel), targetMap.channels);
    const spot = this.findAdminTeleportSpot(targetMap, targetProfile, targetRoom);
    this.runByPlayer.delete(profile.id);
    this.relocatePlayer(session, targetProfile.mapId, channel, spot.x, spot.y, targetProfile.dir);
    this.sendNotice(session, `Administrador: teletransportado junto a ${targetProfile.name}.`, 'good');
  }

  /** Trae a otro héroe junto al administrador (al mundo abierto o a su misma incursión). */
  private handleAdminTeleportPlayerToMe(session: Session, playerId: string): void {
    const profile = this.requireAdmin(session);
    if (!profile) return;
    const target = this.activeByPlayerId.get(playerId);
    const targetProfile = target?.profile;
    if (!target || !targetProfile) {
      this.sendError(session, 'PLAYER_NOT_FOUND', 'Ese héroe ya no está en línea.');
      return;
    }
    if (targetProfile.id === profile.id) {
      this.sendNotice(session, 'Ya estás en tu propia ubicación.', 'info');
      return;
    }
    const adminRoom = session.roomKey ? this.rooms.get(session.roomKey) ?? null : null;
    const adminRun = adminRoom ? this.dungeonRuns.get(adminRoom.key) ?? null : null;
    const adminMap = getMap(profile.mapId);
    if (adminRun && adminRoom) {
      this.abandonAdminDungeon(target);
      this.leaveCurrentRoom(target);
      const spot = this.findAdminTeleportSpot(adminMap, profile, adminRoom);
      targetProfile.mapId = adminRoom.mapId;
      targetProfile.channel = adminRoom.channel;
      targetProfile.x = spot.x;
      targetProfile.y = spot.y;
      targetProfile.dir = profile.dir;
      targetProfile.downed = false;
      if (targetProfile.hp <= 0) targetProfile.hp = Math.max(1, targetProfile.maxHp);
      adminRoom.sessions.set(targetProfile.id, target);
      target.roomKey = adminRoom.key;
      this.runByPlayer.set(targetProfile.id, adminRoom.key);
      this.commitProfile(target);
      this.sendProfile(target);
      this.broadcast(adminRoom, { type: 'player:joined', player: toPublicPlayer(targetProfile) }, targetProfile.id);
      this.send(target, {
        type: 'map:changed',
        room: this.roomSnapshot(adminRoom, targetProfile.id),
        serverTime: Date.now(),
      });
      this.sendDungeonState(adminRoom, adminRun);
    } else {
      this.abandonAdminDungeon(target);
      const spot = this.findAdminTeleportSpot(adminMap, profile, adminRoom);
      this.runByPlayer.delete(targetProfile.id);
      this.relocatePlayer(target, profile.mapId, profile.channel, spot.x, spot.y, profile.dir);
    }
    this.sendNotice(target, `Un administrador te ha trasladado junto a ${profile.name}.`, 'warn');
    this.sendNotice(session, `Administrador: has trasladado a ${targetProfile.name} junto a ti.`, 'good');
  }

  private handleAdminHeal(session: Session): void {
    const profile = this.requireAdmin(session);
    if (!profile) return;
    profile.hp = profile.maxHp;
    profile.mana = profile.maxMana;
    this.commitProfile(session);
    this.sendProfile(session);
    this.pushPartyForPlayer(profile.id);
    this.sendNotice(session, 'Vida y maná restaurados al máximo.', 'good');
  }

  private handleAdminMana(session: Session): void {
    const profile = this.requireAdmin(session);
    if (!profile) return;
    profile.mana = profile.maxMana;
    this.commitProfile(session);
    this.sendProfile(session);
    this.pushPartyForPlayer(profile.id);
    this.sendNotice(session, `Maná restaurado al máximo (${profile.mana}/${profile.maxMana}).`, 'good');
  }

  private handleAdminMaxSkills(session: Session): void {
    const profile = this.requireAdmin(session);
    if (!profile) return;
    const skills = skillsForRole(profile.role);
    let count = 0;
    for (const skill of skills) {
      if (skill.maxRank > 0) {
        profile.skills[skill.id] = skill.maxRank;
        count += 1;
      }
    }
    profile.skillPoints = 0;
    profile.maxHp = maxHpWithSkills(profile);
    profile.hp = profile.maxHp;
    profile.maxMana = roleMaxMana(profile.role, profile.level);
    profile.mana = profile.maxMana;
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendEffects(session);
    this.pushPartyForPlayer(profile.id);
    this.sendNotice(session, `Administrador: ${count} habilidades llevadas al rango máximo.`, 'good');
  }

  private handleAdminResources(session: Session): void {
    const profile = this.requireAdmin(session);
    if (!profile) return;
    profile.money += 50000;
    profile.essences += 500;
    profile.animabolas += 99;
    profile.potions = Math.min(MAX_POTIONS, (profile.potions ?? 0) + 99);
    profile.manaPotions = Math.min(MAX_MANA_POTIONS, (profile.manaPotions ?? 0) + 99);
    profile.returnMaps = Math.min(MAX_RETURN_MAPS, (profile.returnMaps ?? 0) + 19);
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(
      session,
      'Administrador: recursos añadidos (+50000 monedas, +500 esencias, +99 animabolas, +99 pociones, +99 pociones de maná, +19 mapas).',
      'good',
    );
  }

  /* ---------------------------------- Utilidades ---------------------------------- */

  private send(session: Session, message: ServerMessage): void {
    if (!session.alive) return;
    if (session.ws.readyState !== WebSocket.OPEN) return;
    try {
      session.ws.send(serializeServerMessage(message));
    } catch {
      /* el socket se cerrará y limpiará la sesión */
    }
  }

  private sendError(session: Session, code: string, message: string): void {
    this.send(session, { type: 'error', code, message });
  }

  private sendNotice(session: Session, message: string, tone: 'info' | 'good' | 'warn' = 'info'): void {
    this.send(session, { type: 'notice', message, tone });
  }

  private sendNotices(session: Session, notices: string[], tone: 'info' | 'good' | 'warn' = 'good'): void {
    for (const message of notices) this.sendNotice(session, message, tone);
  }

  private sendProfile(session: Session): void {
    if (!session.profile) return;
    this.send(session, { type: 'profile', profile: cloneProfile(session.profile) });
  }

  private broadcast(room: Room, message: ServerMessage, exceptPlayerId?: string): void {
    const payload = serializeServerMessage(message);
    for (const session of room.sessions.values()) {
      if (session.playerId === exceptPlayerId) continue;
      if (!session.alive || session.ws.readyState !== WebSocket.OPEN) continue;
      try {
        session.ws.send(payload);
      } catch {
        /* se limpiará al cerrar */
      }
    }
  }

  private log(line: string): void {
    this.options.log?.(line);
  }

  private currentRoom(session: Session): Room | null {
    if (!session.roomKey) return null;
    return this.rooms.get(session.roomKey) ?? null;
  }

  private getOrCreateRoom(mapId: MapId, channel: number): Room {
    return this.getOrCreateRoomKey(roomKey(mapId, channel), mapId, channel);
  }

  private getOrCreateRoomKey(key: string, mapId: MapId, channel: number): Room {
    const existing = this.rooms.get(key);
    if (existing) return existing;
    const map = getMap(mapId);
    const nodes = new Map<string, NodeState>();
    for (const node of map.nodes) {
      nodes.set(node.id, { id: node.id, x: node.x, y: node.y, ready: true, respawnAt: null });
    }
    const now = Date.now();
    const canSpawnPortal = map.kind !== 'dungeon' && Boolean(getMapDungeonId(mapId));
    const room: Room = {
      key,
      mapId,
      channel,
      sessions: new Map(),
      wilds: new Map(),
      summons: new Map(),
      nodes,
      nextSpawnAt: now,
      spawnPoints: getWildSpawnPoints(map),
      spawnIntervalMs: this.overrideSpawnInterval ?? map.spawnIntervalMs,
      wildTtlMs: this.overrideWildTtl ?? map.wildTtlMs,
      portal: null,
      nextPortalAt: canSpawnPortal ? now + 10_000 + Math.floor(this.options.rng() * 15_000) : Infinity,
    };
    this.rooms.set(key, room);
    return room;
  }

  private toWorldPortal(portal: RoomPortal): WorldPortalSnapshot {
    return {
      id: portal.id,
      dungeonId: portal.dungeonId,
      dungeonName: portal.dungeonName,
      x: portal.x,
      y: portal.y,
      tier: portal.tier,
      color: portal.color,
      dangerLabel: portal.dangerLabel,
      minParty: portal.minParty,
    };
  }

  private roomSnapshot(room: Room, excludePlayerId: string): RoomSnapshot {
    const players: PublicPlayer[] = [];
    for (const session of room.sessions.values()) {
      if (!session.profile || session.profile.id === excludePlayerId) continue;
      players.push(toPublicPlayer(session.profile));
    }
    return {
      mapId: room.mapId,
      channel: room.channel,
      players,
      wilds: [...room.wilds.values()].map(toWildSpawn),
      nodes: [...room.nodes.values()].map((n) => ({ ...n })),
      portal: room.portal ? this.toWorldPortal(room.portal) : null,
    };
  }

  /** Elige una casilla libre para que aparezca un portal en el mundo. */
  private pickWorldPortalTile(room: Room, map: GameMapDef): TilePos | null {
    const candidates: TilePos[] = [];
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (!isWalkable(map, x, y) || exitAt(map, x, y)) continue;
        if (Math.abs(x - map.spawn.x) + Math.abs(y - map.spawn.y) < 4) continue;
        if (!this.wildAt(room, x, y)) {
          let occupied = false;
          for (const summon of room.summons.values()) {
            if (Math.abs(summon.x - x) + Math.abs(summon.y - y) <= 1) {
              occupied = true;
              break;
            }
          }
          for (const session of room.sessions.values()) {
            const p = session.profile;
            if (!p) continue;
            if (Math.abs(p.x - x) + Math.abs(p.y - y) <= 2) {
              occupied = true;
              break;
            }
          }
          if (!occupied) candidates.push({ x, y });
        }
      }
    }
    if (candidates.length === 0) return null;
    return candidates[Math.floor(this.options.rng() * candidates.length) % candidates.length]!;
  }

  private tickRoomPortal(room: Room, now: number): void {
    if (room.key.startsWith('dungeon:')) return;
    const map = getMap(room.mapId);
    const dungeonId = getMapDungeonId(room.mapId);
    if (!dungeonId || map.kind === 'dungeon' || room.sessions.size === 0) return;
    if (room.portal) {
      if (now < room.portal.expiresAt) return;
      room.portal = null;
      room.nextPortalAt = now + 45_000 + Math.floor(this.options.rng() * 45_000);
      this.broadcast(room, { type: 'portal:updated', portal: null });
      this.broadcast(room, {
        type: 'notice',
        message: 'El portal se ha desvanecido... otro podría abrirse pronto.',
        tone: 'info',
      });
      return;
    }
    if (now < room.nextPortalAt) return;
    const def = getDungeon(dungeonId);
    if (!def) return;
    const point = this.pickWorldPortalTile(room, map);
    if (!point) {
      room.nextPortalAt = now + 15_000;
      return;
    }
    const danger = portalDangerForDungeon(def);
    const partyNote = def.minParty <= 1 ? 'se puede entrar solo' : `requiere party de ${def.minParty} jugadores`;
    const portal: RoomPortal = {
      id: randomUUID(),
      dungeonId: def.id,
      dungeonName: def.name,
      x: point.x,
      y: point.y,
      tier: danger.tier,
      color: danger.color,
      dangerLabel: danger.label,
      minParty: def.minParty,
      expiresAt: now + 75_000 + Math.floor(this.options.rng() * 30_000),
    };
    room.portal = portal;
    this.broadcast(room, { type: 'portal:updated', portal: this.toWorldPortal(portal) });
    this.broadcast(room, {
      type: 'notice',
      message: `¡Un portal ${danger.tier} (${danger.label}, ${partyNote}) ha aparecido en ${map.name}! Pisa su centro para entrar.`,
      tone: 'warn',
    });
  }

  private addToRoom(session: Session, mapId: MapId, channel: number, announce: boolean): Room {
    const profile = session.profile!;
    const room = this.getOrCreateRoom(mapId, channel);
    const wasEmpty = room.sessions.size === 0;
    room.sessions.set(profile.id, session);
    session.roomKey = room.key;
    profile.channel = channel;
    if (
      wasEmpty &&
      !room.portal &&
      getMap(mapId).kind !== 'dungeon' &&
      getMapDungeonId(mapId)
    ) {
      room.nextPortalAt = Date.now() + 10_000 + Math.floor(this.options.rng() * 15_000);
    }
    if (announce) {
      this.broadcast(room, { type: 'player:joined', player: toPublicPlayer(profile) }, profile.id);
    }
    return room;
  }

  private leaveCurrentRoom(session: Session): void {
    const key = session.roomKey;
    session.roomKey = null;
    if (!key) return;
    const room = this.rooms.get(key);
    if (!room) return;
    room.sessions.delete(session.playerId ?? '');
    if (session.playerId) {
      this.broadcast(room, { type: 'player:left', playerId: session.playerId });
    }
    if (room.sessions.size === 0) this.rooms.delete(room.key);
  }

  private commitProfile(session: Session): void {
    const profile = session.profile;
    if (!profile) return;
    this.db.saveProfile(profile);
  }

  private wildAt(room: Room, x: number, y: number): WildEntity | undefined {
    for (const wild of room.wilds.values()) {
      if (wild.x === x && wild.y === y) return wild;
    }
    return undefined;
  }

  /** Los NPCs se usan con doble clic: basta con que estén en el mapa actual. */
  private nearNpc(session: Session, kind: 'board' | 'healer' | 'shop' | 'forge' | 'trainer' | 'dungeon') {
    const profile = session.profile!;
    const map = getMap(profile.mapId);
    return map.npcs.find((npc) => npc.kind === kind) ?? null;
  }

  /* ---------------------------------- Partys ---------------------------------- */

  private loadPersistedParties(): void {
    for (const row of this.db.getParties()) {
      const memberIds: string[] = [];
      const cached: Party['cached'] = new Map();
      for (const memberId of row.memberIds) {
        const profile = this.db.getPlayer(memberId);
        if (!profile) continue;
        memberIds.push(memberId);
        cached.set(memberId, {
          name: profile.name,
          role: profile.role,
          level: profile.level,
          mapId: profile.mapId,
          channel: profile.channel,
        });
      }
      if (memberIds.length === 0) {
        this.db.deleteParty(row.id);
        continue;
      }
      const leaderId = memberIds.includes(row.leaderId) ? row.leaderId : memberIds[0]!;
      const party: Party = {
        id: row.id,
        leaderId,
        memberIds,
        pending: new Map(),
        cached,
      };
      this.parties.set(party.id, party);
      for (const memberId of memberIds) this.partyByPlayer.set(memberId, party.id);
    }
  }

  private persistParty(party: Party): void {
    this.db.saveParty({ id: party.id, leaderId: party.leaderId, memberIds: party.memberIds });
  }

  private partyOf(playerId: string): Party | null {
    const partyId = this.partyByPlayer.get(playerId);
    return partyId ? this.parties.get(partyId) ?? null : null;
  }

  private partySnapshot(party: Party): PartySnapshot {
    const now = Date.now();
    const members: PartyMemberInfo[] = [];
    for (const memberId of party.memberIds) {
      const session = this.activeByPlayerId.get(memberId);
      const profile = session?.profile;
      const offline = party.cached.get(memberId);
      members.push({
        id: memberId,
        name: profile?.name ?? offline?.name ?? '¿?',
        role: profile?.role ?? offline?.role ?? 'warrior',
        level: profile?.level ?? offline?.level ?? 0,
        hp: profile?.hp ?? 0,
        maxHp: profile?.maxHp ?? 1,
        mapId: profile?.mapId ?? offline?.mapId ?? 'villa-raiz',
        channel: profile?.channel ?? offline?.channel ?? 1,
        downed: profile?.downed ?? false,
        online: Boolean(session?.alive && profile),
        effects: (session?.effects ?? [])
          .filter((e) => e.expiresAt > now)
          .map((e) => ({ kind: e.kind, skillId: e.skillId, remainingMs: Math.max(0, e.expiresAt - now) })),
      });
    }
    return { id: party.id, leaderId: party.leaderId, members };
  }

  private pushParty(party: Party | null, onlyPlayerId?: string): void {
    if (!party) {
      if (onlyPlayerId) {
        const session = this.activeByPlayerId.get(onlyPlayerId);
        if (session) this.send(session, { type: 'party:updated', party: null });
      }
      return;
    }
    const snapshot = this.partySnapshot(party);
    for (const memberId of party.memberIds) {
      if (onlyPlayerId && memberId !== onlyPlayerId) continue;
      const session = this.activeByPlayerId.get(memberId);
      if (session) this.send(session, { type: 'party:updated', party: snapshot });
    }
  }

  private createParty(leaderId: string): Party {
    const party: Party = { id: randomUUID(), leaderId, memberIds: [leaderId], pending: new Map(), cached: new Map() };
    this.parties.set(party.id, party);
    this.partyByPlayer.set(leaderId, party.id);
    this.persistParty(party);
    this.pushParty(party);
    return party;
  }

  private removeMemberFromParty(party: Party, playerId: string): void {
    party.memberIds = party.memberIds.filter((id) => id !== playerId);
    party.pending.delete(playerId);
    this.partyByPlayer.delete(playerId);
    if (party.memberIds.length === 0) {
      this.parties.delete(party.id);
      this.db.deleteParty(party.id);
    } else {
      if (party.leaderId === playerId) party.leaderId = party.memberIds[0];
      this.persistParty(party);
      this.pushParty(party);
    }
    const session = this.activeByPlayerId.get(playerId);
    if (session) this.send(session, { type: 'party:updated', party: null });
  }

  private pushPartyForPlayer(playerId: string): void {
    const party = this.partyOf(playerId);
    // Se envía a todos los miembros para que la vida del panel de party quede sincronizada.
    if (party) this.pushParty(party);
  }

  /* ---------------------------------- Mazmorras ---------------------------------- */

  private runOf(playerId: string): DungeonRun | null {
    const key = this.runByPlayer.get(playerId);
    return key ? this.dungeonRuns.get(key) ?? null : null;
  }

  private dungeonRoomKey(runId: string): string {
    return `dungeon:${runId}`;
  }

  private dungeonFloorRanges(def: DungeonDef): Array<{ start: number; end: number }> {
    const total = Math.max(1, def.waves.length);
    const floors = 3;
    const base = Math.floor(total / floors);
    const remainder = total % floors;
    const ranges: Array<{ start: number; end: number }> = [];
    let cursor = 0;
    for (let i = 0; i < floors; i++) {
      const size = Math.max(1, base + (i < remainder ? 1 : 0));
      ranges.push({ start: cursor, end: Math.min(total, cursor + size) });
      cursor += size;
    }
    return ranges;
  }

  private dungeonFloorMode(floor: number): DungeonPuzzleMode {
    return floor >= 3 ? 'acertijo' : floor === 2 ? 'laberinto' : 'runas';
  }

  private dungeonPuzzleMeta(mode: DungeonPuzzleMode): { title: string; hint: string } {
    if (mode === 'acertijo') {
      return {
        title: 'Acertijo de las runas',
        hint: 'Pisa las runas en orden: 1, 2, 3... Si fallas el orden, el sello se reinicia.',
      };
    }
    if (mode === 'laberinto') {
      return {
        title: 'Laberinto del sello',
        hint: 'Las runas se ocultan en los rincones más lejanos de la arena. Explora el laberinto.',
      };
    }
    return {
      title: 'Sello de runas',
      hint: 'Recoge todas las runas repartidas por la arena para despertar al guardián.',
    };
  }

  private dungeonFloorName(run: DungeonRun): string {
    const title =
      run.challengeKind === 'asedio'
        ? this.dungeonPuzzleMeta(run.puzzleMode).title
        : CHALLENGE_INFO[run.challengeKind].title;
    return `Nivel ${run.floorIndex}/${run.totalFloors} · ${title}`;
  }

  private currentFloorBosses(run: DungeonRun): DungeonBossDef[] {
    const baseList = run.def.bosses && run.def.bosses.length > 0 ? run.def.bosses : [run.def.boss];
    if (run.floorIndex >= run.totalFloors) return baseList;
    const base = baseList[(run.floorIndex - 1) % baseList.length]!;
    const guardianName =
      run.floorIndex === 1 ? `Guardián de las Runas de ${run.def.name}` : `Guardián del Laberinto de ${run.def.name}`;
    const baseHp = base.hpMultiplier ?? 8;
    const baseDamage = base.damageMultiplier ?? 1.5;
    return [
      {
        ...base,
        name: guardianName,
        level: Math.max(1, Math.round(Math.max(base.level, run.scaling.enemyLevel) * 0.82)),
        hpMultiplier: Math.max(3, baseHp * 0.48),
        damageMultiplier: baseDamage * 0.85,
        enrageAt: base.enrageAt !== undefined ? Math.min(0.9, base.enrageAt + 0.12) : undefined,
        enrageAdds: base.enrageAdds?.map((add) => ({ ...add, count: Math.max(1, Math.ceil(add.count * 0.5)) })),
        summonAdds: base.summonAdds?.map((add) => ({ ...add, count: Math.max(1, Math.ceil(add.count * 0.5)) })),
      },
    ];
  }

  private currentFloorBoss(run: DungeonRun): DungeonBossDef {
    return this.currentFloorBosses(run)[0]!;
  }

  private sendDungeonState(room: Room, run: DungeonRun): void {
    const now = Date.now();
    const meta = this.dungeonPuzzleMeta(run.puzzleMode);
    const aliveProfiles = [...room.sessions.values()]
      .map((session) => session.profile)
      .filter((profile): profile is NonNullable<typeof profile> => Boolean(profile && !profile.downed));
    const occupiedRunes = new Set<string>();
    for (const profile of aliveProfiles) {
      if (run.portalRunes.some((rune) => rune.x === profile.x && rune.y === profile.y)) {
        occupiedRunes.add(`${profile.x},${profile.y}`);
      }
    }
    const state: DungeonStateSnapshot = {
      runId: run.id,
      dungeonId: run.dungeonId,
      name: run.def.name,
      phase: run.phase,
      floor: run.floorIndex,
      totalFloors: run.totalFloors,
      floorName: this.dungeonFloorName(run),
      story: run.story,
      events: run.events.map((event) => ({ ...event })),
      wave: run.waveIndex,
      totalWaves: run.def.waves.length,
      nextWaveInMs: run.nextWaveAt === Infinity ? null : Math.max(0, run.nextWaveAt - now),
      timeLeftMs: Math.max(0, run.def.timeLimitMs - (now - run.startedAt)),
      enemiesLeft: room.wilds.size,
      altar:
        run.challengeKind === 'asedio'
          ? { x: run.def.altar.x, y: run.def.altar.y, hp: run.altarHp, maxHp: run.altarMaxHp }
          : null,
      bossSpawnId: run.bossSpawnId,
      bossName: run.bossSpawnId ? this.currentFloorBosses(run).map((boss) => boss.name).join(' y ') : null,
      rocks: run.rocks.map((rock) => ({ id: rock.id, x: rock.x, y: rock.y, onPlate: rock.onPlate })),
      plates: run.rocks.map((rock) => ({
        id: `placa-${rock.id}`,
        x: rock.plateX,
        y: rock.plateY,
        occupied: rock.onPlate,
      })),
      rocksSolved: run.rocksSolved,
      pathPuzzle: run.pathPuzzle
        ? {
            solved: run.pathSolved,
            tiles: run.pathPuzzle.map((tile) => ({
              id: tile.id,
              x: tile.x,
              y: tile.y,
              sides: this.pathTileSides(tile.rotation),
            })),
          }
        : null,
      puzzle: {
        mode: run.puzzleMode,
        title: meta.title,
        hint: meta.hint,
        total: run.puzzle.length,
        collected: run.puzzle.filter((rune) => rune.collected).length,
        runes: run.puzzle.map((rune) => ({ ...rune })),
      },
      challenge: {
        kind: run.challengeKind,
        title: CHALLENGE_INFO[run.challengeKind].title,
        hint: CHALLENGE_INFO[run.challengeKind].hint,
        done: run.challengeDone,
        pulseInMs: run.nextPulseAt === Infinity ? null : Math.max(0, run.nextPulseAt - now),
        seals: run.seals.map((seal) => ({ ...seal })),
      },
      portal: {
        x: run.portal.x,
        y: run.portal.y,
        open: run.portalOpen,
        waiting: run.portalWaitingCount,
        required: this.portalRequiredPlayers(run, room),
        runes: run.portalRunes.map((rune, index) => ({
          id: `portal-${index + 1}`,
          x: rune.x,
          y: rune.y,
          occupied: occupiedRunes.has(`${rune.x},${rune.y}`),
        })),
      },
    };
    this.broadcast(room, { type: 'dungeon:state', state });
  }

  /** Elige casillas alcanzables y repartidas para el sello de runas del nivel. */
  private createDungeonPuzzle(
    map: GameMapDef,
    count: number,
    mode: DungeonPuzzleMode = 'runas',
  ): Array<{ id: string; x: number; y: number; collected: boolean; order?: number }> {
    const start = map.spawn;
    const distances = new Map<string, number>();
    const queue: TilePos[] = [{ x: start.x, y: start.y }];
    distances.set(`${start.x},${start.y}`, 0);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curDist = distances.get(`${cur.x},${cur.y}`) ?? 0;
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ] as const) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const key = `${nx},${ny}`;
        if (!isWalkable(map, nx, ny) || distances.has(key)) continue;
        distances.set(key, curDist + 1);
        queue.push({ x: nx, y: ny });
      }
    }
    const candidates: Array<TilePos & { d: number }> = [];
    for (const [key, d] of distances) {
      if (d < 3) continue;
      const [x, y] = key.split(',').map(Number);
      candidates.push({ x: x!, y: y!, d });
    }
    if (mode === 'laberinto') {
      candidates.sort((a, b) => b.d - a.d + (this.options.rng() - 0.5) * 0.01);
    } else {
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(this.options.rng() * (i + 1));
        const tmp = candidates[i]!;
        candidates[i] = candidates[j]!;
        candidates[j] = tmp;
      }
    }
    const chosen: TilePos[] = [];
    const wanted = Math.max(1, Math.min(count, candidates.length));
    const minDistance = Math.max(2, Math.floor(Math.min(map.width, map.height) / 8));
    for (const candidate of candidates) {
      if (chosen.length >= wanted) break;
      if (chosen.every((p) => Math.abs(p.x - candidate.x) + Math.abs(p.y - candidate.y) >= minDistance)) {
        chosen.push({ x: candidate.x, y: candidate.y });
      }
    }
    for (const candidate of candidates) {
      if (chosen.length >= wanted) break;
      if (!chosen.some((p) => p.x === candidate.x && p.y === candidate.y)) {
        chosen.push({ x: candidate.x, y: candidate.y });
      }
    }
    return chosen.map((point, index) => ({
      id: `runa-${index + 1}`,
      x: point.x,
      y: point.y,
      collected: false,
      ...(mode === 'acertijo' ? { order: index + 1 } : {}),
    }));
  }

  private createDungeonPortal(
    map: GameMapDef,
    puzzle: Array<{ x: number; y: number }>,
    maxParty: number,
    altar: TilePos,
  ): { center: TilePos; runes: TilePos[] } {
    const start = map.spawn;
    const seen = new Set<string>([`${start.x},${start.y}`]);
    const queue: TilePos[] = [{ x: start.x, y: start.y }];
    const reachable: TilePos[] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (Math.abs(cur.x - start.x) + Math.abs(cur.y - start.y) >= 4) reachable.push(cur);
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ] as const) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const key = `${nx},${ny}`;
        if (!isWalkable(map, nx, ny) || seen.has(key)) continue;
        seen.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
    for (let i = reachable.length - 1; i > 0; i--) {
      const j = Math.floor(this.options.rng() * (i + 1));
      [reachable[i], reachable[j]] = [reachable[j]!, reachable[i]!];
    }
    const blocked = new Set(puzzle.map((rune) => `${rune.x},${rune.y}`));
    blocked.add(`${altar.x},${altar.y}`);
    blocked.add(`${start.x},${start.y}`);
    const free = (x: number, y: number): boolean => {
      const key = `${x},${y}`;
      return !blocked.has(key) && isWalkable(map, x, y) && !exitAt(map, x, y);
    };
    for (const center of reachable) {
      if (!free(center.x, center.y)) continue;
      const attemptBlocked = new Set(blocked);
      const runes: TilePos[] = [];
      const spots: TilePos[] = [];
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue;
          const dist = Math.abs(dx) + Math.abs(dy);
          if (dist <= 2) spots.push({ x: center.x + dx, y: center.y + dy });
        }
      }
      spots.sort((a, b) => {
        const da = Math.abs(a.x - center.x) + Math.abs(a.y - center.y);
        const db = Math.abs(b.x - center.x) + Math.abs(b.y - center.y);
        return da - db || Math.abs(a.x - center.x) - Math.abs(b.x - center.x);
      });
      for (const spot of spots) {
        if (runes.length >= maxParty) break;
        const key = `${spot.x},${spot.y}`;
        if (attemptBlocked.has(key) || !free(spot.x, spot.y)) continue;
        attemptBlocked.add(key);
        runes.push(spot);
      }
      if (runes.length >= maxParty) return { center, runes };
    }
    const fallbackRunes: TilePos[] = [];
    for (const point of reachable) {
      const key = `${point.x},${point.y}`;
      if (blocked.has(key) || !free(point.x, point.y)) continue;
      blocked.add(key);
      fallbackRunes.push(point);
      if (fallbackRunes.length >= maxParty) break;
    }
    return { center: fallbackRunes[0] ?? start, runes: fallbackRunes };
  }

  private pickDungeonEventTile(map: GameMapDef, blocked: Set<string>): TilePos {
    const start = map.spawn;
    const seen = new Set<string>([`${start.x},${start.y}`]);
    const queue: TilePos[] = [{ x: start.x, y: start.y }];
    const candidates: TilePos[] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const key = `${cur.x},${cur.y}`;
      if (!blocked.has(key) && Math.abs(cur.x - start.x) + Math.abs(cur.y - start.y) >= 2) candidates.push(cur);
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ] as const) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const nkey = `${nx},${ny}`;
        if (!isWalkable(map, nx, ny) || seen.has(nkey)) continue;
        seen.add(nkey);
        queue.push({ x: nx, y: ny });
      }
    }
    if (candidates.length === 0) return { x: start.x, y: start.y };
    return candidates[Math.floor(this.options.rng() * candidates.length) % candidates.length]!;
  }

  /** Paneles necesarios para abrir la puerta: los mínimos de la mazmorra (el admin solo necesita 1). */
  private portalRequiredPlayers(run: DungeonRun, room: Room): number {
    const alive = [...room.sessions.values()].filter((session) => session.profile && !session.profile.downed);
    const hasAdmin = alive.some((session) => session.profile?.admin);
    const needed = Math.min(run.def.minParty, Math.max(1, run.portalRunes.length));
    if (hasAdmin) return Math.min(needed, Math.max(1, alive.length));
    return needed;
  }

  private setupDungeonFloor(run: DungeonRun, map: GameMapDef, floor: number): void {
    const features = run.def.features;
    const challengeKind = dungeonChallenges(run.def)[floor - 1] ?? 'asedio';
    run.floorIndex = floor;
    run.challengeKind = challengeKind;
    run.challengeDone = challengeKind === 'asedio' || challengeKind === 'exploracion';
    run.seals = [];
    run.nextPulseAt = Infinity;
    run.puzzleMode = features.puzzleModes[floor - 1] ?? this.dungeonFloorMode(floor);
    run.puzzle = this.createDungeonPuzzle(map, 3 + floor, run.puzzleMode);
    run.puzzleSolved = false;
    const portal = this.createDungeonPortal(map, run.puzzle, run.def.minParty, run.def.altar);
    run.portal = portal.center;
    run.portalRunes = portal.runes;
    run.portalOpen = false;
    run.portalWaitingCount = 0;
    const blocked = new Set<string>([
      `${run.portal.x},${run.portal.y}`,
      `${map.spawn.x},${map.spawn.y}`,
      `${run.def.altar.x},${run.def.altar.y}`,
    ]);
    for (const rune of run.puzzle) blocked.add(`${rune.x},${rune.y}`);
    for (const rune of run.portalRunes) blocked.add(`${rune.x},${rune.y}`);

    const eventKind = features.eventKinds[floor - 1] ?? 'ninguno';
    let eventTile: TilePos | null = null;
    if (eventKind !== 'ninguno') {
      eventTile = this.pickDungeonEventTile(map, blocked);
      blocked.add(`${eventTile.x},${eventTile.y}`);
    }

    const pathEnabled = features.pathFloors.includes(floor);
    run.pathPuzzle = pathEnabled ? this.createDungeonPathPuzzle(map, blocked) : null;
    if (run.pathPuzzle) {
      for (const tile of run.pathPuzzle) blocked.add(`${tile.x},${tile.y}`);
      run.pathSolved = false;
    } else {
      run.pathSolved = true;
    }

    const rockEnabled = features.rockFloors.includes(floor);
    run.rocks = rockEnabled ? this.createDungeonRockPuzzle(map, blocked, 2) : [];
    run.rocksSolved = run.rocks.length === 0;
    run.portalBlockedNotified = false;

    run.events = [];
    if (eventKind !== 'ninguno' && eventTile) {
      const interactive =
        eventKind === 'bendicion'
          ? {
              kind: 'bendicion' as const,
              title: 'Fuente de luz',
              description: 'Pisa su resplandor para que todo el grupo recupere un 25 % de su vida máxima.',
            }
          : eventKind === 'tesoro'
            ? {
                kind: 'tesoro' as const,
                title: 'Cofre antiguo',
                description: 'Pisa el cofre para repartir monedas, esencias y una poción entre todo el grupo.',
              }
            : {
                kind: 'eco' as const,
                title: 'Eco del pasado',
                description: 'Escucha el eco para que todo el grupo gane +15 % de daño durante 20 s.',
              };
      run.events.push({
        id: `evento-${floor}-${interactive.kind}`,
        ...interactive,
        x: eventTile.x,
        y: eventTile.y,
        done: false,
      });
    }
    if (features.ambushFloors.includes(floor)) {
      run.events.push({
        id: `evento-${floor}-emboscada`,
        kind: 'emboscada',
        title: 'Emboscada oculta',
        description: 'Al superar la primera oleada de este nivel, criaturas ocultas atacarán por sorpresa.',
        done: false,
      });
    }

    const threatName =
      run.def.bosses && run.def.bosses.length > 1
        ? 'los dos señores del trono'
        : floor >= run.totalFloors
          ? 'el señor del trono'
          : 'el guardián que custodia el descenso';
    const modeFlavor =
      run.puzzleMode === 'laberinto'
        ? 'Las runas se esconden en los rincones más lejanos del laberinto.'
        : run.puzzleMode === 'acertijo'
          ? 'Las runas numeradas deben activarse en el orden correcto o el sello se reinicia.'
          : 'Las runas del sello están repartidas por la sala.';
    const extras: string[] = [];
    if (run.pathPuzzle) extras.push('Pisa las piezas del sendero para girarlas y conectar el camino al portal.');
    if (run.rocks.length > 0) extras.push('Empuja las rocas sobre las placas de presión para desbloquear el portal.');
    if (features.ambushFloors.includes(floor)) extras.push('Una emboscada acecha tras la primera oleada.');
    run.story = `Nivel ${floor} de ${run.def.name}: ${modeFlavor} Vence a ${threatName}.${extras.length > 0 ? ` ${extras.join(' ')}` : ''}`;
    if (challengeKind !== 'asedio' && challengeKind !== 'exploracion') {
      run.puzzle = [];
      run.puzzleSolved = true;
      run.rocks = [];
      run.rocksSolved = true;
      run.pathPuzzle = null;
      run.pathSolved = true;
      run.events = [];
      this.setupDungeonChallenge(run, map, floor, Date.now());
      run.story = `Nivel ${floor} de ${run.def.name}: ${CHALLENGE_INFO[challengeKind].title}. ${CHALLENGE_INFO[challengeKind].hint}`;
    }
    if (challengeKind !== 'asedio') {
      run.nextWaveAt = Infinity;
      run.bossSpawned = false;
    }
  }

  private pathTileSides(rotation: number): number[] {
    return [rotation % 4, (rotation + 1) % 4];
  }

  /** Comprueba si las piezas del sendero conectan la entrada superior con la salida inferior. */
  private isDungeonPathSolved(tiles: Array<{ id: string; x: number; y: number; rotation: number }>): boolean {
    if (tiles.length !== 4) return false;
    const byPos = new Map<string, number>();
    tiles.forEach((tile, index) => byPos.set(`${tile.x},${tile.y}`, index));
    const originX = Math.min(...tiles.map((tile) => tile.x));
    const originY = Math.min(...tiles.map((tile) => tile.y));
    const start = byPos.get(`${originX},${originY}`);
    const exit = byPos.get(`${originX},${originY + 1}`);
    if (start === undefined || exit === undefined) return false;
    const dirs = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ] as const;
    const sideOf = (tile: (typeof tiles)[number], side: number): boolean => this.pathTileSides(tile.rotation).includes(side);
    if (!sideOf(tiles[start]!, 0)) return false;
    const seen = new Set<number>([start]);
    const queue = [start];
    while (queue.length > 0) {
      const currentIndex = queue.shift()!;
      const current = tiles[currentIndex]!;
      if (currentIndex === exit && sideOf(current, 2)) return true;
      for (const side of this.pathTileSides(current.rotation)) {
        const [dx, dy] = dirs[side]!;
        const nextIndex = byPos.get(`${current.x + dx},${current.y + dy}`);
        if (nextIndex === undefined || seen.has(nextIndex)) continue;
        const next = tiles[nextIndex]!;
        if (!sideOf(next, (side + 2) % 4)) continue;
        seen.add(nextIndex);
        queue.push(nextIndex);
      }
    }
    return false;
  }

  private createDungeonPathPuzzle(
    map: GameMapDef,
    blocked: Set<string>,
  ): Array<{ id: string; x: number; y: number; rotation: number }> | null {
    const free = (x: number, y: number): boolean =>
      isWalkable(map, x, y) && !exitAt(map, x, y) && !blocked.has(`${x},${y}`);
    const origins: TilePos[] = [];
    for (let y = 1; y < map.height - 3; y++) {
      for (let x = 1; x < map.width - 3; x++) {
        if (free(x, y) && free(x + 1, y) && free(x, y + 1) && free(x + 1, y + 1)) {
          origins.push({ x, y });
        }
      }
    }
    if (origins.length === 0) return null;
    for (let i = origins.length - 1; i > 0; i--) {
      const j = Math.floor(this.options.rng() * (i + 1));
      [origins[i], origins[j]] = [origins[j]!, origins[i]!];
    }
    const origin = origins[0]!;
    const tiles = [
      { id: 'sendero-1', x: origin.x, y: origin.y, rotation: 0 },
      { id: 'sendero-2', x: origin.x + 1, y: origin.y, rotation: 0 },
      { id: 'sendero-3', x: origin.x, y: origin.y + 1, rotation: 0 },
      { id: 'sendero-4', x: origin.x + 1, y: origin.y + 1, rotation: 0 },
    ];
    for (let attempt = 0; attempt < 20; attempt++) {
      for (const tile of tiles) tile.rotation = Math.floor(this.options.rng() * 4) % 4;
      if (!this.isDungeonPathSolved(tiles)) return tiles;
    }
    tiles[0]!.rotation = (tiles[0]!.rotation + 1) % 4;
    return tiles;
  }

  private rotateDungeonPath(session: Session, room: Room): void {
    if (!room.key.startsWith('dungeon:')) return;
    const run = this.dungeonRuns.get(room.key);
    const profile = session.profile;
    if (!run || run.phase !== 'active' || !profile || !run.pathPuzzle || run.pathSolved) return;
    const tile = run.pathPuzzle.find((item) => item.x === profile.x && item.y === profile.y);
    if (!tile) return;
    tile.rotation = (tile.rotation + 1) % 4;
    if (this.isDungeonPathSolved(run.pathPuzzle)) {
      run.pathSolved = true;
      this.broadcast(room, {
        type: 'notice',
        message: `${profile.name} conectó el sendero de piezas. ¡El camino al portal está abierto!`,
        tone: 'good',
      });
    }
    this.sendDungeonState(room, run);
  }

  /** Genera pares roca/placa en pasillos rectos libres; cada roca solo avanza hacia su placa. */
  private createDungeonRockPuzzle(
    map: GameMapDef,
    blocked: Set<string>,
    count: number,
  ): Array<{
    id: string;
    x: number;
    y: number;
    plateX: number;
    plateY: number;
    dirX: number;
    dirY: number;
    onPlate: boolean;
  }> {
    const free = (x: number, y: number): boolean =>
      isWalkable(map, x, y) && !exitAt(map, x, y) && !blocked.has(`${x},${y}`);
    const candidates: TilePos[][] = [];
    const scanLine = (cells: TilePos[]): void => {
      const runs: TilePos[][] = [];
      let current: TilePos[] = [];
      for (const cell of cells) {
        if (free(cell.x, cell.y)) current.push(cell);
        else {
          if (current.length >= 3) runs.push(current);
          current = [];
        }
      }
      if (current.length >= 3) runs.push(current);
      for (const run of runs) {
        const window = run.length >= 4 ? 4 : 3;
        for (let i = 0; i <= run.length - window; i += Math.max(1, window - 2)) {
          candidates.push(run.slice(i, i + window));
        }
      }
    };
    for (let y = 1; y < map.height - 1; y++) {
      const row: TilePos[] = [];
      for (let x = 1; x < map.width - 1; x++) row.push({ x, y });
      scanLine(row);
    }
    for (let x = 1; x < map.width - 1; x++) {
      const col: TilePos[] = [];
      for (let y = 1; y < map.height - 1; y++) col.push({ x, y });
      scanLine(col);
    }
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(this.options.rng() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!];
    }
    const used = new Set(blocked);
    const rocks: Array<{
      id: string;
      x: number;
      y: number;
      plateX: number;
      plateY: number;
      dirX: number;
      dirY: number;
      onPlate: boolean;
    }> = [];
    for (const cells of candidates) {
      if (rocks.length >= count) break;
      if (cells.some((cell) => used.has(`${cell.x},${cell.y}`))) continue;
      const rock = cells[1]!;
      const plate = cells[cells.length - 1]!;
      const dirX = Math.sign(plate.x - rock.x);
      const dirY = Math.sign(plate.y - rock.y);
      rocks.push({
        id: `roca-${rocks.length + 1}`,
        x: rock.x,
        y: rock.y,
        plateX: plate.x,
        plateY: plate.y,
        dirX,
        dirY,
        onPlate: false,
      });
      for (const cell of cells) used.add(`${cell.x},${cell.y}`);
    }
    return rocks;
  }

  private dungeonRockAt(room: Room, x: number, y: number) {
    if (!room.key.startsWith('dungeon:')) return undefined;
    const run = this.dungeonRuns.get(room.key);
    if (!run || run.phase !== 'active') return undefined;
    return run.rocks.find((rock) => rock.x === x && rock.y === y);
  }

  private pushDungeonRock(
    session: Session,
    room: Room,
    rock: { id: string; x: number; y: number; plateX: number; plateY: number; dirX: number; dirY: number; onPlate: boolean },
    dx: number,
    dy: number,
  ): boolean {
    const run = this.dungeonRuns.get(room.key);
    const profile = session.profile;
    if (!run || !profile) return false;
    if (rock.onPlate) return false;
    const towardX = Math.sign(rock.plateX - rock.x);
    const towardY = Math.sign(rock.plateY - rock.y);
    if (dx !== towardX || dy !== towardY) return false;
    const nx = rock.x + dx;
    const ny = rock.y + dy;
    const map = getMap(room.mapId);
    if (!isWalkable(map, nx, ny) || exitAt(map, nx, ny)) return false;
    if (run.rocks.some((other) => other.id !== rock.id && other.x === nx && other.y === ny)) return false;
    if (this.wildAt(room, nx, ny)) return false;
    for (const other of room.sessions.values()) {
      const p = other.profile;
      if (p && p.x === nx && p.y === ny) return false;
    }
    rock.x = nx;
    rock.y = ny;
    const landed = rock.x === rock.plateX && rock.y === rock.plateY;
    if (landed) {
      rock.onPlate = true;
      const placed = run.rocks.filter((item) => item.onPlate).length;
      this.broadcast(room, {
        type: 'notice',
        message: `${profile.name} encajó una roca en su placa (${placed}/${run.rocks.length}).`,
        tone: 'info',
      });
      if (placed >= run.rocks.length) {
        run.rocksSolved = true;
        this.broadcast(room, {
          type: 'notice',
          message: '¡Todas las rocas están en sus placas! El portal ha quedado desbloqueado.',
          tone: 'good',
        });
      }
    }
    this.sendDungeonState(room, run);
    return true;
  }

  private addThreat(wild: WildEntity, playerId: string, amount: number): void {
    if (!wild.threat) wild.threat = new Map();
    wild.threat.set(playerId, (wild.threat.get(playerId) ?? 0) + amount);
  }

  private onDungeonWildDefeated(room: Room, wild: WildEntity): void {
    if (!wild.dungeonRunId) return;
    const run = this.dungeonRuns.get(wild.dungeonRunId);
    if (run) run.kills += 1;
    void room;
  }

  private removeSummonsOfOwner(room: Room, ownerId: string, reason: 'expired' | 'run-ended' | 'replaced'): void {
    for (const [summonId, summon] of [...room.summons.entries()]) {
      if (summon.ownerId !== ownerId) continue;
      room.summons.delete(summonId);
      this.broadcast(room, { type: 'summon:removed', summonId, reason });
    }
  }

  private spawnSummon(
    session: Session,
    room: Room,
    power: number,
    durationMs: number,
    now: number,
  ): void {
    const profile = session.profile!;
    this.removeSummonsOfOwner(room, profile.id, 'replaced');
    const effectivePower = power * (1 + passiveTotals(profile).summonPower);
    const map = getMap(room.mapId);
    const chosen = profile.team
      .filter((c) => !c.fallen)
      .sort((a, b) => (a.teamSlot ?? 0) - (b.teamSlot ?? 0));
    const count = chosen.length;
    const occupied = new Set<string>();
    for (const wild of room.wilds.values()) occupied.add(`${wild.x},${wild.y}`);
    for (const existing of room.summons.values()) occupied.add(`${existing.x},${existing.y}`);
    for (const other of room.sessions.values()) {
      const p = other.profile;
      if (p) occupied.add(`${p.x},${p.y}`);
    }
    const offsets: TilePos[] = [];
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const dist = Math.abs(dx) + Math.abs(dy);
        if (dist >= 1 && dist <= 3) offsets.push({ x: dx, y: dy });
      }
    }
    offsets.sort((a, b) => {
      const da = Math.abs(a.x) + Math.abs(a.y);
      const db = Math.abs(b.x) + Math.abs(b.y);
      return da - db || Math.abs(b.x) - Math.abs(a.x) || b.y - a.y;
    });
    const spots: TilePos[] = [];
    for (const offset of offsets) {
      if (spots.length >= count) break;
      const x = profile.x + offset.x;
      const y = profile.y + offset.y;
      const key = `${x},${y}`;
      if (occupied.has(key)) continue;
      if (!isWalkable(map, x, y) || exitAt(map, x, y)) continue;
      occupied.add(key);
      spots.push({ x, y });
    }
    for (let i = 0; i < count; i++) {
      const creature = chosen[i]!;
      const summonLevel = Math.max(profile.level, creature.level);
      const spot = spots[i] ?? spots[spots.length - 1] ?? { x: profile.x, y: profile.y };
      const maxHp = Math.round((20 + summonLevel * 4) * effectivePower);
      const summon: SummonEntity = {
        id: randomUUID(),
        creatureId: creature.id,
        ownerId: profile.id,
        speciesId: creature.speciesId,
        name: creature.name,
        level: summonLevel,
        x: spot.x,
        y: spot.y,
        dir: profile.dir,
        hp: maxHp,
        maxHp,
        expiresAt: now + durationMs,
        nextMoveAt: now + 320 + i * 60,
        nextAttackAt: now + 900 + i * 80,
        power: effectivePower,
      };
      room.summons.set(summon.id, summon);
      const snapshot: SummonSnapshot = {
        id: summon.id,
        ownerId: summon.ownerId,
        speciesId: summon.speciesId,
        name: summon.name,
        level: summon.level,
        x: summon.x,
        y: summon.y,
        hp: summon.hp,
        maxHp: summon.maxHp,
      };
      this.broadcast(room, { type: 'summon:spawned', summon: snapshot });
    }
  }

  private tickSummons(room: Room, now: number): void {
    if (room.summons.size === 0) return;
    const map = getMap(room.mapId);
    for (const summon of [...room.summons.values()]) {
      if (!room.summons.has(summon.id)) continue;
      if (now >= summon.expiresAt) {
        room.summons.delete(summon.id);
        this.broadcast(room, { type: 'summon:removed', summonId: summon.id, reason: 'expired' });
        continue;
      }
      const ownerSession = room.sessions.get(summon.ownerId);
      const owner = ownerSession?.profile;
      if (!ownerSession || !owner || owner.downed) {
        room.summons.delete(summon.id);
        this.broadcast(room, { type: 'summon:removed', summonId: summon.id, reason: 'run-ended' });
        continue;
      }

      let target: WildEntity | null = null;
      if (!map.friendlyWilds) {
        let best = Infinity;
        for (const wild of room.wilds.values()) {
          if (wild.hp <= 0) continue;
          const dist = manhattan(wild, summon);
          if (dist < best) {
            best = dist;
            target = wild;
          }
        }
      }

      if (!target) {
        if (now < summon.nextMoveAt) continue;
        if (manhattan(owner, summon) <= 2) continue;
        const blocked = new Set<string>();
        for (const wild of room.wilds.values()) blocked.add(`${wild.x},${wild.y}`);
        for (const other of room.summons.values()) {
          if (other.id !== summon.id) blocked.add(`${other.x},${other.y}`);
        }
        for (const other of room.sessions.values()) {
          const p = other.profile;
          if (p && p.id !== summon.ownerId) blocked.add(`${p.x},${p.y}`);
        }
        const dir = nextChaseStep(map, summon, owner, blocked);
        if (!dir) {
          summon.nextMoveAt = now + 350;
          continue;
        }
        const delta = deltaFor(dir);
        const nx = summon.x + delta.x;
        const ny = summon.y + delta.y;
        if (!isWalkable(map, nx, ny) || exitAt(map, nx, ny)) {
          summon.nextMoveAt = now + 350;
          continue;
        }
        summon.x = nx;
        summon.y = ny;
        summon.dir = dir;
        summon.nextMoveAt = now + 420 + Math.floor(this.options.rng() * 140);
        this.broadcast(room, { type: 'summon:moved', summonId: summon.id, x: nx, y: ny });
        continue;
      }

      const dist = manhattan(target, summon);
      if (dist <= 1) {
        if (now < summon.nextAttackAt) continue;
        summon.nextAttackAt = now + 850 + Math.floor(this.options.rng() * 180);
        const upgrade = weaponUpgradeMultiplier(owner.weaponLevel);
        const levelPart = (8 + summon.level * 2) * upgrade;
        const weaponPart = rollWeaponDamage(owner.weapon, owner.weaponLevel, owner.level, this.options.rng);
        const damage = Math.max(
          1,
          Math.round((levelPart + weaponPart * 0.75) * summon.power * (0.95 + 0.1 * this.options.rng())),
        );
        const dealt = Math.min(target.hp, damage);
        target.hp = Math.max(0, target.hp - damage);
        target.aggro = true;
        target.targetId = owner.id;
        target.expiresAt = now + room.wildTtlMs;
        this.addThreat(target, owner.id, damage * 0.8);
        const hit: AttackHit = { spawnId: target.id, damage, hp: target.hp, defeated: target.hp <= 0 };
        this.broadcast(room, {
          type: 'summon:attacked',
          summonId: summon.id,
          ownerId: summon.ownerId,
          hits: [hit],
        });
        this.applyLifesteal(ownerSession, room, dealt, now);
        if (target.hp <= 0) {
          this.onDungeonWildDefeated(room, target);
          const notices: string[] = [];
          this.applyHuntRewards(ownerSession, target, false, notices);
          room.wilds.delete(target.id);
          room.summons.delete(summon.id);
          this.broadcast(room, { type: 'wild:removed', spawnId: target.id, reason: 'fainted' });
          this.broadcast(room, { type: 'summon:removed', summonId: summon.id, reason: 'expired' });
          this.commitProfile(ownerSession);
          this.sendProfile(ownerSession);
          this.sendNotices(ownerSession, notices, 'good');
        } else {
          this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(target) });
        }
        continue;
      }

      if (now < summon.nextMoveAt) continue;
      const blocked = new Set<string>();
      for (const wild of room.wilds.values()) {
        if (wild.id !== target.id) blocked.add(`${wild.x},${wild.y}`);
      }
      for (const other of room.summons.values()) {
        if (other.id !== summon.id) blocked.add(`${other.x},${other.y}`);
      }
      for (const other of room.sessions.values()) {
        const p = other.profile;
        if (p) blocked.add(`${p.x},${p.y}`);
      }
      const dir = nextChaseStep(map, summon, target, blocked);
      if (!dir) {
        summon.nextMoveAt = now + 350;
        continue;
      }
      const delta = deltaFor(dir);
      const nx = summon.x + delta.x;
      const ny = summon.y + delta.y;
      if (!isWalkable(map, nx, ny) || exitAt(map, nx, ny)) {
        summon.nextMoveAt = now + 350;
        continue;
      }
      summon.x = nx;
      summon.y = ny;
      summon.dir = dir;
      summon.nextMoveAt = now + 420 + Math.floor(this.options.rng() * 140);
      this.broadcast(room, { type: 'summon:moved', summonId: summon.id, x: nx, y: ny });
    }
  }


  /* ---------------------------------- Efectos y habilidades del héroe ---------------------------------- */

  /** Multiplicador de velocidad de movimiento por efectos `haste` activos. */
  private hasteMultiplier(session: Session, now: number): number {
    let mult = 1;
    for (const effect of session.effects) {
      if (effect.kind === 'haste' && effect.expiresAt > now) mult = Math.max(mult, effect.value);
    }
    return mult;
  }

  private activeShield(session: Session, now: number): ActiveEffectState | undefined {
    return session.effects.find((e) => e.kind === 'shield' && e.expiresAt > now && e.value > 0);
  }

  /** Coloca un efecto activo: los del mismo tipo se renuevan/reemplazan, no se apilan. */
  private applyEffect(session: Session, effect: Omit<ActiveEffectState, 'id'>): ActiveEffectState {
    session.effects = session.effects.filter((e) => e.kind !== effect.kind);
    const created: ActiveEffectState = { id: randomUUID(), ...effect };
    session.effects.push(created);
    return created;
  }

  /** Valor del efecto activo de un tipo (el mayor si hubiera varios), 0 si no está activo. */
  private activeEffectMax(session: Session, kind: ActiveEffectKind, now: number): number {
    let best = 0;
    for (const effect of session.effects) {
      if (effect.kind === kind && effect.expiresAt > now) best = Math.max(best, effect.value);
    }
    return best;
  }

  /** Multiplicador de velocidad de ataque: pasiva + efecto temporal `attack_speed`. */
  private attackSpeedMultiplier(session: Session, profile: PlayerProfile, now: number): number {
    const bonus = passiveTotals(profile).attackSpeed + this.activeEffectMax(session, 'attack_speed', now);
    return Math.max(0.2, Math.min(3, 1 + bonus));
  }

  /** Multiplicador de curación recibida: pasiva + efecto temporal `healing_received`. */
  private healingReceivedMultiplier(session: Session, profile: PlayerProfile, now: number): number {
    return 1 + passiveTotals(profile).healingReceived + this.activeEffectMax(session, 'healing_received', now);
  }

  /** Tirada de crítico para un ataque (arma o habilidad). */
  private rollCritical(
    session: Session,
    profile: PlayerProfile,
    now: number,
    isSkill: boolean,
  ): { crit: boolean; mult: number } {
    const chance =
      0.05 +
      this.activeEffectMax(session, 'crit_chance', now) +
      (isSkill ? this.activeEffectMax(session, 'spell_crit', now) : 0);
    const crit = this.options.rng() < Math.min(0.95, chance);
    if (!crit) return { crit: false, mult: 1 };
    const mult =
      1.5 + passiveTotals(profile).critDamage + this.activeEffectMax(session, 'crit_damage', now);
    return { crit: true, mult: Math.max(1, mult) };
  }

  /** Robo de vida: cura al atacante un % del daño real infligido (pasiva + efecto activo). */
  private applyLifesteal(session: Session, room: Room, damageDealt: number, now: number): void {
    if (damageDealt <= 0) return;
    const profile = session.profile;
    if (!profile || profile.downed || profile.hp <= 0) return;
    const totals = passiveTotals(profile);
    const pct = Math.min(
      0.6,
      totals.lifesteal + this.activeEffectMax(session, 'lifesteal', now),
    );
    if (pct <= 0 || profile.hp >= profile.maxHp) return;
    const healed = Math.min(profile.maxHp - profile.hp, Math.max(1, Math.round(damageDealt * pct)));
    if (healed <= 0) return;
    profile.hp += healed;
    this.commitProfile(session);
    this.sendProfile(session);
    this.broadcast(room, {
      type: 'ability:cast',
      playerId: profile.id,
      skillId: 'lifesteal',
      heal: healed,
      tick: true,
      color: '#ff8a5a',
    });
    this.pushPartyForPlayer(profile.id);
  }

  /** Envía al dueño sus efectos activos y enfriamientos con tiempos relativos. */
  private sendEffects(session: Session, now: number = Date.now()): void {
    if (!session.alive || !session.profile) return;
    const effects: PlayerEffectState[] = [];
    for (const e of session.effects) {
      if (e.expiresAt > now) {
        effects.push({ id: e.id, skillId: e.skillId, kind: e.kind, value: e.value, remainingMs: e.expiresAt - now });
      }
    }
    const cooldowns: Record<string, number> = {};
    for (const [skillId, readyAt] of session.cooldowns) {
      if (readyAt > now) cooldowns[skillId] = readyAt - now;
    }
    this.send(session, { type: 'effects:updated', effects, cooldowns });
  }

  /** Multiplicador de daño del arma: pasivas + buffs temporales de daño. */
  private weaponDamageMultiplier(session: Session, profile: PlayerProfile, now: number): number {
    let mult = 1 + passiveTotals(profile).weaponDamage;
    for (const effect of session.effects) {
      if (effect.kind === 'damage_buff' && effect.expiresAt > now) mult *= effect.value;
    }
    return mult;
  }

  private clearEffects(session: Session, alsoCooldowns = false): void {
    session.effects = [];
    if (alsoCooldowns) session.cooldowns.clear();
  }

  /* ---------------------------------- Handlers de party y mazmorra ---------------------------------- */

  private handlePartyInvite(session: Session, targetName: string): void {
    const profile = session.profile!;
    const lowered = targetName.trim().toLocaleLowerCase('es');
    if (!lowered) return;
    const targetSession = [...this.activeByPlayerId.values()].find(
      (other) => other.profile && other.alive && other.profile.name.toLocaleLowerCase('es') === lowered,
    );
    if (!targetSession?.profile) {
      this.sendError(session, 'PLAYER_NOT_FOUND', 'No hay nadie en línea con ese nombre.');
      return;
    }
    if (targetSession.profile.id === profile.id) {
      this.sendError(session, 'SELF_INVITE', 'No puedes invitarte a ti mismo.');
      return;
    }
    let party = this.partyOf(profile.id);
    if (!party) party = this.createParty(profile.id);
    if (party.memberIds.includes(targetSession.profile.id)) {
      this.sendError(session, 'ALREADY_IN_PARTY', 'Ya está en tu party.');
      return;
    }
    if (party.memberIds.length >= MAX_PARTY_SIZE) {
      this.sendError(session, 'PARTY_FULL', `Tu party ya tiene ${MAX_PARTY_SIZE} héroes.`);
      return;
    }
    if (this.partyOf(targetSession.profile.id)) {
      this.sendError(session, 'TARGET_IN_PARTY', 'Ese héroe ya tiene party.');
      return;
    }
    const now = Date.now();
    party.pending.set(targetSession.profile.id, { fromId: profile.id, expiresAt: now + 30_000 });
    this.send(targetSession, {
      type: 'party:invited',
      fromId: profile.id,
      fromName: profile.name,
      fromRole: profile.role,
    });
    this.send(session, { type: 'notice', message: `Invitación enviada a ${targetSession.profile.name}.`, tone: 'info' });
  }

  private handlePartyRespond(session: Session, fromId: string, accept: boolean): void {
    const profile = session.profile!;
    const inviterParty = this.partyOf(fromId);
    const pending = inviterParty?.pending.get(profile.id);
    if (!inviterParty || !pending || pending.fromId !== fromId || pending.expiresAt < Date.now()) {
      this.sendError(session, 'INVITE_EXPIRED', 'Esa invitación ya no es válida.');
      if (inviterParty) inviterParty.pending.delete(profile.id);
      return;
    }
    inviterParty.pending.delete(profile.id);
    const inviterSession = this.activeByPlayerId.get(fromId);
    if (!inviterSession?.profile) {
      this.sendError(session, 'INVITE_EXPIRED', 'Quien te invitó ya no está en línea.');
      return;
    }
    if (!accept) {
      this.send(inviterSession, { type: 'notice', message: `${profile.name} rechazó tu invitación.`, tone: 'info' });
      return;
    }
    if (inviterParty.memberIds.includes(profile.id)) return;
    if (inviterParty.memberIds.length >= MAX_PARTY_SIZE) {
      this.sendError(session, 'PARTY_FULL', `Esa party ya tiene ${MAX_PARTY_SIZE} héroes.`);
      return;
    }
    if (this.partyOf(profile.id)) {
      this.sendError(session, 'TARGET_IN_PARTY', 'Ya tienes party.');
      return;
    }
    inviterParty.memberIds.push(profile.id);
    this.partyByPlayer.set(profile.id, inviterParty.id);
    inviterParty.cached.set(profile.id, {
      name: profile.name,
      role: profile.role,
      level: profile.level,
      mapId: profile.mapId,
      channel: profile.channel,
    });
    this.persistParty(inviterParty);
    this.pushParty(inviterParty);
    this.send(inviterSession, { type: 'notice', message: `${profile.name} se unió a tu party (${inviterParty.memberIds.length}/${MAX_PARTY_SIZE}).`, tone: 'good' });
    this.send(session, { type: 'notice', message: `Te uniste a la party de ${inviterSession.profile.name}.`, tone: 'good' });
  }

  private handlePartyLeave(session: Session): void {
    const profile = session.profile!;
    if (this.runOf(profile.id)) {
      this.sendError(session, 'IN_DUNGEON', 'No puedes abandonar la party dentro de una mazmorra.');
      return;
    }
    const party = this.partyOf(profile.id);
    if (!party) {
      this.sendError(session, 'NO_PARTY', 'No tienes party.');
      return;
    }
    this.removeMemberFromParty(party, profile.id);
    this.sendNotice(session, 'Saliste de la party.', 'info');
  }

  private handlePartyKick(session: Session, playerId: string): void {
    const profile = session.profile!;
    const party = this.partyOf(profile.id);
    if (!party) {
      this.sendError(session, 'NO_PARTY', 'No tienes party.');
      return;
    }
    if (party.leaderId !== profile.id) {
      this.sendError(session, 'NOT_LEADER', 'Sólo el líder puede expulsar miembros.');
      return;
    }
    if (!party.memberIds.includes(playerId) || playerId === profile.id) {
      this.sendError(session, 'NOT_IN_PARTY', 'Ese héroe no está en tu party.');
      return;
    }
    if (this.runOf(playerId)) {
      this.sendError(session, 'IN_DUNGEON', 'No puedes expulsar a alguien dentro de una mazmorra.');
      return;
    }
    const targetSession = this.activeByPlayerId.get(playerId);
    this.removeMemberFromParty(party, playerId);
    if (targetSession) {
      this.sendNotice(targetSession, 'Fuiste expulsado de la party.', 'warn');
    }
  }

  /* ----------------------------------- Amigos ----------------------------------- */

  private friendsFor(playerId: string): FriendInfo[] {
    const rows = this.db.getFriendSummaries(playerId);
    return rows
      .map((row) => {
        const active = this.activeByPlayerId.get(row.id);
        const online = Boolean(active && active.alive && active.profile);
        const profile = active?.profile;
        return {
          id: row.id,
          name: profile?.name ?? row.name,
          level: profile?.level ?? row.level,
          role: (profile?.role ?? row.role) as RoleId,
          online,
          mapId: (profile?.mapId ?? row.mapId) as MapId,
          channel: profile?.channel ?? row.channel,
          lastSeen: row.lastSeen,
        };
      })
      .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
  }

  private sendFriends(session: Session): void {
    if (!session.profile) return;
    this.send(session, { type: 'friends:updated', friends: this.friendsFor(session.profile.id) });
  }

  /** Actualiza la lista de amigos de todos los contactos en línea de este jugador. */
  private notifyFriends(playerId: string): void {
    const friendIds = this.db.getFriendSummaries(playerId).map((row) => row.id);
    for (const friendId of friendIds) {
      const friendSession = this.activeByPlayerId.get(friendId);
      if (friendSession) this.sendFriends(friendSession);
    }
  }

  private handleFriendAdd(session: Session, rawName: string): void {
    const profile = session.profile!;
    const nameResult = validateName(rawName);
    if (!nameResult.ok) {
      this.sendError(session, 'INVALID_NAME', nameResult.message);
      return;
    }
    const targetId = this.db.getPlayerIdByName(nameResult.name);
    if (!targetId) {
      this.sendError(session, 'PLAYER_NOT_FOUND', `No existe ningún héroe llamado ${nameResult.name}.`);
      return;
    }
    if (targetId === profile.id) {
      this.sendError(session, 'SELF_FRIEND', 'No puedes agregarte a ti mismo como amigo.');
      return;
    }
    if (this.db.areFriends(profile.id, targetId)) {
      this.sendNotice(session, `${nameResult.name} ya está en tu lista de amigos.`, 'info');
      this.sendFriends(session);
      return;
    }
    this.db.addFriend(profile.id, targetId);
    this.sendFriends(session);
    const targetSession = this.activeByPlayerId.get(targetId);
    if (targetSession?.profile) {
      this.sendFriends(targetSession);
      this.sendNotice(targetSession, `${profile.name} te ha añadido como amigo.`, 'info');
    }
    this.sendNotice(session, `${nameResult.name} añadido a tu lista de amigos.`, 'good');
  }

  private handleFriendRemove(session: Session, friendId: string): void {
    const profile = session.profile!;
    const friend = this.db.getPlayer(friendId);
    this.db.removeFriend(profile.id, friendId);
    this.sendFriends(session);
    const targetSession = this.activeByPlayerId.get(friendId);
    if (targetSession?.profile) {
      this.sendFriends(targetSession);
      this.sendNotice(targetSession, `${profile.name} te ha eliminado de su lista de amigos.`, 'info');
    }
    this.sendNotice(session, `${friend?.name ?? 'Amigo'} eliminado de tu lista.`, 'info');
  }

  private handlePlayerInspect(session: Session, targetId: string): void {
    const actor = session.profile!;
    const targetSession = this.activeByPlayerId.get(targetId);
    const target = targetSession?.profile ?? this.db.getPlayer(targetId);
    if (!target) {
      this.sendError(session, 'PLAYER_NOT_FOUND', 'Ese héroe ya no existe.');
      return;
    }
    const online = Boolean(targetSession?.alive && targetSession.profile);
    const inspect: PlayerInspectProfile = {
      id: target.id,
      name: target.name,
      role: target.role,
      level: target.level,
      hp: target.hp,
      maxHp: target.maxHp,
      weapon: target.weapon,
      weaponLevel: target.weaponLevel,
      mapId: target.mapId,
      channel: target.channel,
      online,
      isFriend: this.db.areFriends(actor.id, target.id),
      team: target.team.map((creature) => ({
        speciesId: creature.speciesId,
        name: creature.name,
        level: creature.level,
      })),
    };
    this.send(session, { type: 'player:profile', profile: inspect });
  }

  /** Abandona la incursión actual desde el Guía de Salida; el resto de la party puede continuar. */
  private handleDungeonLeave(session: Session): void {
    const profile = session.profile;
    if (!profile) return;
    const runKey = this.runByPlayer.get(profile.id);
    const run = runKey ? this.dungeonRuns.get(runKey) : null;
    const room = run ? this.rooms.get(run.roomKey) ?? null : null;
    if (!run || !room) {
      this.sendError(session, 'NOT_IN_DUNGEON', 'No estás dentro de ninguna mazmorra.');
      return;
    }
    const ret = run.returns.get(profile.id);
    const town = MAPS['villa-raiz'];
    const returnTarget =
      ret && !getMap(ret.mapId).instanceOnly
        ? ret
        : {
            mapId: 'villa-raiz' as const,
            channel: Math.min(profile.channel, town.channels),
            x: town.spawn.x,
            y: town.spawn.y,
            dir: town.spawn.dir,
          };
    const others = [...room.sessions.values()].filter((other) => other !== session && other.profile);
    this.removeSummonsOfOwner(room, profile.id, 'run-ended');
    this.leaveCurrentRoom(session);
    this.runByPlayer.delete(profile.id);
    run.returns.delete(profile.id);
    profile.downed = false;
    if (profile.hp <= 0) profile.hp = Math.max(1, profile.maxHp);
    this.clearEffects(session);
    if (others.length > 0) {
      this.broadcast(room, {
        type: 'notice',
        message: `${profile.name} ha abandonado la mazmorra. La incursión continúa para el resto.`,
        tone: 'info',
      });
      this.sendDungeonState(room, run);
    } else {
      run.phase = 'defeat';
      this.dungeonRuns.delete(run.roomKey);
      room.wilds.clear();
      room.summons.clear();
      this.rooms.delete(run.roomKey);
    }
    this.relocatePlayer(session, returnTarget.mapId, returnTarget.channel, returnTarget.x, returnTarget.y, returnTarget.dir);
    this.sendNotice(session, `Has salido de ${run.def.name}.`, 'good');
  }

  private handleDungeonEnter(session: Session, dungeonId: string, fromPortal = false, forceSolo = false): void {
    const profile = session.profile!;
    const previousRunKey = this.runByPlayer.get(profile.id);
    if (previousRunKey) {
      const previousRun = this.dungeonRuns.get(previousRunKey);
      const previousRoom = this.rooms.get(previousRunKey);
      const stillActive = Boolean(
        previousRun &&
          previousRun.phase === 'active' &&
          previousRoom &&
          previousRoom.sessions.has(profile.id),
      );
      if (stillActive) {
        this.sendError(session, 'ALREADY_IN_DUNGEON', 'Ya estás dentro de una mazmorra.');
        return;
      }
      // Incursión terminada o sala huérfana: limpia la marca para permitir volver a entrar.
      this.runByPlayer.delete(profile.id);
      if (profile.mapId === 'plaza-sitiada') {
        const town = MAPS['villa-raiz'];
        profile.mapId = 'villa-raiz';
        profile.channel = Math.min(profile.channel, town.channels);
        profile.x = town.spawn.x;
        profile.y = town.spawn.y;
        profile.dir = town.spawn.dir;
        this.sendProfile(session);
      }
    }
    const def = getDungeon(dungeonId);
    if (!def) {
      this.sendError(session, 'UNKNOWN_DUNGEON', 'Esa mazmorra no existe.');
      return;
    }
    if (!fromPortal) {
      const currentMap = getMap(profile.mapId);
      const dungeonNpcs = currentMap.npcs.filter((npc) => npc.kind === 'dungeon');
      const nearNpc = dungeonNpcs.find((npc) => isAdjacent(profile, npc));
      const nearMatchingNpc = nearNpc && (!nearNpc.dungeonId || nearNpc.dungeonId === dungeonId);
      if (!nearMatchingNpc) {
        const targetNpc = dungeonNpcs.find((npc) => npc.dungeonId === dungeonId) ?? nearNpc;
        const npcName = targetNpc?.name ?? 'un portal';
        this.sendError(session, 'TOO_FAR', `Busca un portal en ${currentMap.name} para entrar en ${def.name}.`);
        void npcName;
        return;
      }
    }
    const party = forceSolo ? null : this.partyOf(profile.id);
    const memberIds = party
      ? party.memberIds.filter((id) => this.activeByPlayerId.has(id) && this.activeByPlayerId.get(id)!.profile)
      : [];
    let memberSessions = memberIds.map((id) => this.activeByPlayerId.get(id)!);
    if (forceSolo) memberSessions = [session];
    else if (memberSessions.length === 0 && (profile.admin || def.minParty <= 1)) memberSessions.push(session);
    const levels = memberSessions.map((s) => s.profile!.level);
    const roles = memberSessions.map((s) => s.profile!.role);
    const check = canEnterDungeon(def, levels, memberSessions.length, roles);
    if (!check.ok && !profile.admin) {
      this.sendError(session, check.code, check.message);
      return;
    }
    const now = Date.now();
    const runId = randomUUID();
    const room = this.getOrCreateRoomKey(this.dungeonRoomKey(runId), def.arenaMapId, 1);
    const averageLevel = levels.reduce((a, b) => a + b, 0) / Math.max(1, levels.length);
    const scaling = dungeonScaling(def, memberSessions.length, averageLevel);
    const arenaForRun = getMap(def.arenaMapId);
    const distinctRoles = new Set(memberSessions.map((member) => member.profile!.role)).size;
    const synergyBonus = Math.min(0.4, Math.max(0, distinctRoles - 1) * 0.1);
    const run: DungeonRun = {
      id: runId,
      partyId: party?.id ?? '',
      dungeonId: def.id,
      def,
      roomKey: room.key,
      startedAt: now,
      phase: 'active',
      waveIndex: 0,
      floorIndex: 1,
      totalFloors: 3,
      wavesSpawnedOnFloor: 0,
      nextWaveAt: now + def.startDelayMs,
      bossSpawned: false,
      bossSpawnId: null,
      bossSpawnIds: [],
      enragedBossIds: new Set(),
      synergyBonus,
      altarHp: def.altar.maxHp,
      altarMaxHp: def.altar.maxHp,
      scaling,
      returns: new Map(),
      kills: 0,
      xpGained: 0,
      puzzle: [],
      puzzleMode: 'runas',
      puzzleSolved: false,
      discoveries: 0,
      story: '',
      events: [],
      rocks: [],
      rocksSolved: true,
      pathPuzzle: null,
      pathSolved: true,
      portalBlockedNotified: false,
      portal: { x: arenaForRun.spawn.x, y: arenaForRun.spawn.y },
      portalRunes: [],
      portalOpen: false,
      portalWaitingCount: 0,
      challengeKind: 'asedio',
      seals: [],
      challengeDone: true,
      nextPulseAt: Infinity,
    };
    this.setupDungeonFloor(run, arenaForRun, 1);
    const offsets: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ];
    const arenaMap = arenaForRun;
    const base = { x: arenaMap.spawn.x, y: arenaMap.spawn.y };
    const placed: TilePos[] = [];
    for (const memberSession of memberSessions) {
      const memberProfile = memberSession.profile!;
      const returnMap = getMap(memberProfile.mapId);
      if (forceSolo && returnMap.kind === 'dungeon') {
        const town = MAPS['villa-raiz'];
        run.returns.set(memberProfile.id, {
          mapId: 'villa-raiz',
          channel: Math.min(memberProfile.channel, town.channels),
          x: town.spawn.x,
          y: town.spawn.y,
          dir: town.spawn.dir,
        });
      } else {
        run.returns.set(memberProfile.id, {
          mapId: memberProfile.mapId,
          channel: memberProfile.channel,
          x: memberProfile.x,
          y: memberProfile.y,
          dir: memberProfile.dir,
        });
      }
      this.leaveCurrentRoom(memberSession);
      memberProfile.mapId = def.arenaMapId;
      memberProfile.channel = 1;
      memberProfile.downed = false;
      memberProfile.hp = memberProfile.maxHp;
      let spot = base;
      if (run.challengeKind === 'salas') {
        const seal = run.seals.find((entry) => entry.capability === capabilityForRole(memberProfile.role));
        const zones = seal ? this.salasSpawnSpots(arenaMap, seal) : [];
        spot = zones.find((p) => !placed.some((q) => q.x === p.x && q.y === p.y)) ?? base;
      } else {
        for (const [dx, dy] of offsets) {
          const candidate = { x: base.x + dx, y: base.y + dy };
          if (!isWalkable(arenaMap, candidate.x, candidate.y)) continue;
          if (placed.some((p) => p.x === candidate.x && p.y === candidate.y)) continue;
          spot = candidate;
          break;
        }
      }
      placed.push(spot);
      memberProfile.x = spot.x;
      memberProfile.y = spot.y;
      memberProfile.dir = 'up';
      this.clearEffects(memberSession);
      memberSession.cooldowns.clear();
      memberSession.skillReadyAt.clear();
      room.sessions.set(memberProfile.id, memberSession);
      memberSession.roomKey = room.key;
      this.runByPlayer.set(memberProfile.id, room.key);
      this.commitProfile(memberSession);
      this.sendProfile(memberSession);
      this.send(memberSession, {
        type: 'map:changed',
        room: this.roomSnapshot(room, memberProfile.id),
        serverTime: now,
      });
    }
    for (const memberSession of memberSessions) {
      const memberProfile = memberSession.profile!;
      this.broadcast(room, { type: 'player:joined', player: toPublicPlayer(memberProfile) }, memberProfile.id);
    }
    this.dungeonRuns.set(room.key, run);
    if (party) this.pushParty(party);
    for (const memberProfile of memberSessions.map((s) => s.profile)) {
      if (memberProfile) this.notifyFriends(memberProfile.id);
    }
    this.sendDungeonState(room, run);
    const firstChallenge = CHALLENGE_INFO[run.challengeKind];
    for (const memberSession of memberSessions) {
      this.sendNotice(
        memberSession,
        `¡Comienza la incursión! Planta 1 · ${firstChallenge.title}: ${firstChallenge.hint} · dificultad: ${scaling.label}${synergyBonus > 0 ? ` · sinergia de clases: +${Math.round(synergyBonus * 100)} % recompensas` : ''}.`,
        'warn',
      );
    }
    this.log(`Mazmorra ${def.id} iniciada (${memberSessions.length} héroes, ${scaling.label})`);
  }

  /* ---------------------------------- Entrada ---------------------------------- */

  private handleHello(session: Session, message: Extract<ClientMessage, { type: 'hello' }>): void {
    if (session.profile) {
      this.sendError(session, 'ALREADY_JOINED', 'Ya estás dentro de la partida.');
      return;
    }
    if (!isValidToken(message.token)) {
      this.sendError(session, 'BAD_TOKEN', 'Sesión inválida. Recarga la página e inténtalo de nuevo.');
      return;
    }
    if (!isValidChannel(message.channel)) {
      this.sendError(session, 'BAD_CHANNEL', 'Canal no válido.');
      return;
    }
    if (!message.login && this.activeByPlayerId.has(message.token)) {
      this.sendError(session, 'ALREADY_ONLINE', 'Esta partida ya está abierta en otra pestaña o navegador.');
      return;
    }

    const now = Date.now();
    let profile = this.db.getPlayer(message.token);
    let newCharacter = false;
    let starter: CreatureInstance | undefined;
    let pinToStore: { hash: string; salt: string } | null = null;
    let legacyPinNotice: string | null = null;

    if (profile) {
      // Reconexión con el token guardado en la pestaña: no necesita clave.
      const prepared = this.prepareExistingProfile(profile, message.channel);
      if (!prepared.ok) {
        this.sendError(session, prepared.code, prepared.message);
        return;
      }
      profile = prepared.profile;
    } else if (message.login) {
      // Inicio de sesión con un personaje existente: nombre + clave.
      const nameResult = validateName(message.name);
      if (!nameResult.ok) {
        this.sendError(session, 'INVALID_NAME', nameResult.message);
        return;
      }
      const playerId = this.db.getPlayerIdByName(nameResult.name);
      if (!playerId) {
        this.sendError(session, 'PLAYER_NOT_FOUND', 'No existe ningún héroe con ese nombre. Revísalo o crea uno nuevo.');
        return;
      }
      if (this.activeByPlayerId.has(playerId)) {
        this.sendError(session, 'ALREADY_ONLINE', 'Ese héroe ya está conectado en otra pestaña o navegador.');
        return;
      }
      if (!isValidPin(message.pin)) {
        this.sendError(session, 'BAD_PIN', `Escribe tu clave de acceso. ${PIN_RULE_MESSAGE}`);
        return;
      }
      const storedPin = this.db.getPlayerPin(playerId);
      if (storedPin) {
        if (!verifyPin(message.pin, storedPin)) {
          this.sendError(session, 'WRONG_PIN', 'Clave incorrecta. Inténtalo de nuevo.');
          return;
        }
      } else {
        // Personajes anteriores a las claves: la clave escrita queda guardada como suya.
        const salt = randomBytes(16).toString('hex');
        this.db.setPlayerPin(playerId, hashPin(message.pin, salt), salt);
        legacyPinNotice = 'Tu héroe no tenía clave: la que has escrito queda guardada para las próximas veces.';
      }
      const loaded = this.db.getPlayer(playerId);
      if (!loaded) {
        this.sendError(session, 'PLAYER_NOT_FOUND', 'No existe ningún héroe con ese nombre. Revísalo o crea uno nuevo.');
        return;
      }
      const prepared = this.prepareExistingProfile(loaded, message.channel);
      if (!prepared.ok) {
        this.sendError(session, prepared.code, prepared.message);
        return;
      }
      profile = prepared.profile;
    } else {
      const nameResult = validateName(message.name);
      if (!nameResult.ok) {
        this.sendError(session, 'INVALID_NAME', nameResult.message);
        return;
      }
      const name = nameResult.name;
      const existingId = this.db.getPlayerIdByName(name);
      if (existingId) {
        this.sendError(session, 'NAME_TAKEN', 'Ese nombre ya está en uso. Si es tu héroe, entra con «Ya tengo personaje» y tu clave.');
        return;
      }
      const lowered = name.toLocaleLowerCase('es');
      for (const other of this.activeByPlayerId.values()) {
        if (other.profile && other.profile.name.toLocaleLowerCase('es') === lowered) {
          this.sendError(session, 'NAME_TAKEN', 'Ese nombre ya está en uso. Si es tu héroe, entra con «Ya tengo personaje» y tu clave.');
          return;
        }
      }
      if (!isGender(message.gender) || !isValidAppearance(message.appearance) || !isRoleId(message.role)) {
        this.sendError(session, 'BAD_CREATION', 'Elige un género, aspecto y rol válidos.');
        return;
      }
      if (!isValidPin(message.pin)) {
        this.sendError(session, 'BAD_PIN', PIN_RULE_MESSAGE);
        return;
      }
      const town = MAPS['villa-raiz'];
      if (message.channel > town.channels) {
        this.sendError(session, 'BAD_CHANNEL', 'Ese canal no existe.');
        return;
      }
      // Compañero inicial aleatorio entre las 7 criaturas.
      const roll = this.options.rng();
      const index = Math.min(SPECIES_LIST.length - 1, Math.max(0, Math.floor(roll * SPECIES_LIST.length)));
      starter = createCreature(randomUUID(), SPECIES_LIST[index].id, STARTER_LEVEL, { teamSlot: 0, caughtAt: now });
      profile = {
        id: message.token,
        name,
        gender: message.gender,
        appearance: message.appearance,
        role: 'warrior',
        downed: false,
        weapon: 'basic',
        weaponLevel: 1,
        level: 1,
        xp: 0,
        hp: 40,
        maxHp: 40,
        animabolas: 12,
        potions: 5,
        manaPotions: 3,
        returnMaps: 2,
        reviveItems: 1,
        mana: roleMaxMana('warrior', 1),
        maxMana: roleMaxMana('warrior', 1),
        admin: this.isAdminName(name),
        adminGodMode: false,
        money: 0,
        essences: 0,
        skillPoints: 1,
        skills: {},
        mapId: 'villa-raiz',
        lastCity: 'villa-raiz',
        channel: message.channel,
        x: town.spawn.x,
        y: town.spawn.y,
        dir: town.spawn.dir,
        team: [starter],
        box: [],
        quests: [],
      };
      const salt = randomBytes(16).toString('hex');
      pinToStore = { hash: hashPin(message.pin, salt), salt };
      newCharacter = true;
    }

    session.playerId = profile.id;
    session.profile = profile;
    this.activeByPlayerId.set(profile.id, session);
    this.commitProfile(session);
    if (pinToStore) this.db.setPlayerPin(profile.id, pinToStore.hash, pinToStore.salt);
    const room = this.addToRoom(session, profile.mapId, profile.channel, true);
    this.send(session, {
      type: 'welcome',
      profile: cloneProfile(profile),
      room: this.roomSnapshot(room, profile.id),
      serverTime: now,
      newCharacter,
      ...(starter ? { starter: cloneCreature(starter) } : {}),
    });
    if (legacyPinNotice) this.sendNotice(session, legacyPinNotice, 'good');
    this.sendFriends(session);
    const reconnectParty = this.partyOf(profile.id);
    if (reconnectParty) {
      if (reconnectParty.cached.has(profile.id)) reconnectParty.cached.delete(profile.id);
      this.pushParty(reconnectParty);
    }
    this.notifyFriends(profile.id);
    this.log(`Entró ${profile.name} (${room.mapId}:${room.channel})${newCharacter ? ` · compañero ${starter?.name}` : ''}`);
  }

  /** Valida y normaliza un perfil existente antes de colocarlo en su sala. */
  private prepareExistingProfile(
    profile: PlayerProfile,
    channel: number,
  ): { ok: true; profile: PlayerProfile } | { ok: false; code: 'BAD_CHANNEL'; message: string } {
    const storedMap = MAPS[profile.mapId];
    if (!storedMap || storedMap.instanceOnly) {
      const cityId = profile.lastCity && MAPS[profile.lastCity]?.kind === 'town' ? profile.lastCity : 'villa-raiz';
      const city = MAPS[cityId];
      profile.mapId = cityId;
      profile.channel = 1;
      profile.x = city.spawn.x;
      profile.y = city.spawn.y;
      profile.dir = city.spawn.dir;
    }
    const map = MAPS[profile.mapId];
    if (channel > map.channels) {
      return { ok: false, code: 'BAD_CHANNEL', message: 'Ese canal no existe en tu mapa actual.' };
    }
    profile.channel = channel;
    if (!isWalkable(map, profile.x, profile.y) || exitAt(map, profile.x, profile.y)) {
      profile.x = map.spawn.x;
      profile.y = map.spawn.y;
      profile.dir = map.spawn.dir;
    }
    this.normalizeLoadedProfile(profile);
    return { ok: true, profile };
  }

  private normalizeLoadedProfile(profile: PlayerProfile): void {
    profile.admin = this.isAdminName(profile.name);
    profile.adminGodMode = false;
    profile.lastCity =
      profile.lastCity && MAPS[profile.lastCity]?.kind === 'town' ? profile.lastCity : 'villa-raiz';
    profile.level = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(profile.level || 1)));
    profile.xp = Math.max(0, Math.floor(profile.xp || 0));
    profile.animabolas = Math.max(0, Math.floor(profile.animabolas ?? 0));
    profile.potions = Math.max(0, Math.min(MAX_POTIONS, Math.floor(profile.potions ?? 0)));
    profile.manaPotions = Math.max(0, Math.min(MAX_MANA_POTIONS, Math.floor(profile.manaPotions ?? 0)));
    profile.returnMaps = Math.max(0, Math.min(MAX_RETURN_MAPS, Math.floor(profile.returnMaps ?? 0)));
    profile.reviveItems = Math.max(0, Math.min(MAX_REVIVE_ITEMS, Math.floor(profile.reviveItems ?? 0)));
    profile.money = Math.max(0, Math.floor(profile.money || 0));
    profile.essences = Math.max(0, Math.floor(profile.essences || 0));
    profile.weaponLevel = Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.floor(profile.weaponLevel || 1)));
    if (!isGender(profile.gender)) profile.gender = 'male';
    if (!isValidAppearance(profile.appearance)) profile.appearance = 0;
    if (!isRoleId(profile.role)) profile.role = 'warrior';
    const loadedWeapon = profile.weapon as string;
    if (profile.role === 'summoner' && (loadedWeapon === 'stars' || loadedWeapon === 'totem')) {
      profile.weapon = 'grimoire';
    }
    if (profile.role === 'assassin' && loadedWeapon === 'knife') profile.weapon = 'stars';
    if (!isWeaponId(profile.weapon)) profile.weapon = 'basic';
    const nextMaxMana = roleMaxMana(profile.role, profile.level);
    const previousMaxMana = profile.maxMana;
    const previousMana = profile.mana;
    const hadFullOrUnlimitedMana =
      previousMaxMana === undefined ||
      previousMaxMana >= 999_999 ||
      previousMana === undefined ||
      previousMana >= previousMaxMana;
    profile.maxMana = nextMaxMana;
    profile.mana = hadFullOrUnlimitedMana
      ? nextMaxMana
      : Math.max(0, Math.min(nextMaxMana, Math.floor(previousMana)));
    profile.downed = false;

    // La antigua Flecha Relámpago del Arquero ahora es Flecha Bomba.
    if (profile.role === 'archer' && profile.skills?.['centella-celeste']) {
      const legacyRank = profile.skills['centella-celeste'];
      if (!profile.skills['flecha-bomba']) profile.skills['flecha-bomba'] = legacyRank;
      delete profile.skills['centella-celeste'];
    }

    // Habilidades: sólo ids válidos de la clase del personaje, rango 1..maxRank.
    const allowed = new Set(skillsForRole(profile.role).map((skill) => skill.id));
    const cleanSkills: Record<string, number> = {};
    for (const [skillId, rawRank] of Object.entries(profile.skills ?? {})) {
      const def = getSkill(skillId);
      if (!def || !allowed.has(skillId)) continue;
      const rank = Math.max(0, Math.min(def.maxRank, Math.floor(rawRank || 0)));
      if (rank > 0) cleanSkills[skillId] = rank;
    }
    profile.skills = cleanSkills;
    profile.skillPoints = Math.max(
      0,
      Math.floor(profile.skillPoints ?? Math.max(0, profile.level - spentSkillPoints(cleanSkills))),
    );
    profile.maxHp = maxHpWithSkills(profile);
    profile.hp = profile.hp > 0 ? Math.min(profile.maxHp, Math.floor(profile.hp)) : profile.maxHp;

    const seen = new Set<string>();
    const all = [...profile.team, ...profile.box].filter((c) => {
      if (!c || seen.has(c.id) || !isSpecies(c.speciesId)) return false;
      c.fallen = Boolean(c.fallen);
      seen.add(c.id);
      return true;
    });
    const team: CreatureInstance[] = [];
    const usedSlots = new Set<number>();
    for (const creature of all.sort((a, b) => a.caughtAt - b.caughtAt)) {
      if (
        creature.teamSlot !== null &&
        Number.isInteger(creature.teamSlot) &&
        creature.teamSlot >= 0 &&
        creature.teamSlot < MAX_TEAM_SIZE &&
        !usedSlots.has(creature.teamSlot) &&
        team.length < MAX_TEAM_SIZE
      ) {
        usedSlots.add(creature.teamSlot);
        team.push(creature);
      } else {
        creature.teamSlot = null;
      }
    }
    profile.team = team.sort((a, b) => (a.teamSlot ?? 0) - (b.teamSlot ?? 0));
    profile.box = all.filter((c) => c.teamSlot === null).sort((a, b) => a.caughtAt - b.caughtAt);
    profile.quests = profile.quests.filter((q) => getQuest(q.questId));
  }

  /* ---------------------------------- Movimiento y orientación ---------------------------------- */

  /** Chat efímero de sala: sólo lo reciben los héroes en la misma ubicación; no se persiste. */
  private handleChatSend(session: Session, text: string): void {
    const profile = session.profile;
    const room = this.currentRoom(session);
    if (!profile || !room) return;
    this.broadcast(room, {
      type: 'chat:message',
      playerId: profile.id,
      playerName: profile.name,
      role: profile.role,
      text,
    });
  }

  private handleFace(session: Session, dir: Direction): void {
    const profile = session.profile!;
    if (profile.dir === dir) return;
    profile.dir = dir;
    const room = this.currentRoom(session);
    if (room) this.broadcast(room, { type: 'player:faced', playerId: profile.id, dir }, profile.id);
  }

  private handleMove(session: Session, message: Extract<ClientMessage, { type: 'move' }>): void {
    const profile = session.profile!;
    if (message.seq <= session.lastSeq) return;
    const map = getMap(profile.mapId);
    const room = this.currentRoom(session);
    if (!room) {
      this.sendError(session, 'NO_ROOM', 'No estás en ninguna sala.');
      return;
    }
    const dx = message.x - profile.x;
    const dy = message.y - profile.y;
    const reject = (): void => {
      this.send(session, {
        type: 'player:corrected',
        seq: message.seq,
        x: profile.x,
        y: profile.y,
        dir: profile.dir,
      });
    };
    if (Math.abs(dx) + Math.abs(dy) !== 1) {
      reject();
      return;
    }
    if (!isWalkable(map, message.x, message.y) || this.wildAt(room, message.x, message.y)) {
      reject();
      return;
    }
    const targetRock = this.dungeonRockAt(room, message.x, message.y);
    const exit = exitAt(map, message.x, message.y);
    if (exit && !profile.admin && profile.level < exit.requiredLevel) {
      reject();
      this.sendError(
        session,
        'LEVEL_LOCKED',
        `Alcanza el nivel ${exit.requiredLevel} para entrar en ${getMap(exit.toMapId).name}.`,
      );
      return;
    }

    const now = Date.now();
    // Paso Veloz (u otra prisa): el cubo se recarga más rápido mientras dura.
    const haste = this.hasteMultiplier(session, now);
    session.moveTokens = Math.min(
      MOVE_BUCKET_CAPACITY,
      session.moveTokens + ((now - session.moveRefillAt) / 1000) * MOVE_REFILL_PER_SECOND * haste,
    );
    session.moveRefillAt = now;
    if (session.moveTokens < 1) {
      reject();
      return;
    }
    session.moveTokens -= 1;
    if (targetRock && !this.pushDungeonRock(session, room, targetRock, dx, dy)) {
      session.moveTokens = Math.min(MOVE_BUCKET_CAPACITY, session.moveTokens + 1);
      reject();
      return;
    }
    session.lastSeq = message.seq;

    profile.x = message.x;
    profile.y = message.y;
    profile.dir = directionFromDelta(dx, dy);
    this.broadcast(
      room,
      { type: 'player:moved', playerId: profile.id, seq: message.seq, x: profile.x, y: profile.y, dir: profile.dir },
      profile.id,
    );
    if (exit) {
      this.relocatePlayer(session, exit.toMapId, profile.channel, exit.toX, exit.toY, exit.toDir);
    } else {
      this.collectDungeonRune(session, room, now);
      this.collectDungeonEvent(session, room, now);
      this.rotateDungeonPath(session, room);
      this.checkDungeonSealsAt(session, room, now, false);
      this.tryUseWorldPortal(session, room);
    }
  }

  /** Si el héroe pisa un portal del mundo, entra en su mazmorra (y se consume el portal). */
  private tryUseWorldPortal(session: Session, room: Room): void {
    const portal = room.portal;
    const profile = session.profile;
    if (!portal || !profile) return;
    if (profile.x !== portal.x || profile.y !== portal.y) return;
    if (room.key.startsWith('dungeon:') || this.runOf(profile.id)) return;
    const beforeMap = profile.mapId;
    this.handleDungeonEnter(session, portal.dungeonId, true);
    if (profile.mapId !== beforeMap || this.runByPlayer.has(profile.id)) {
      room.portal = null;
      room.nextPortalAt = Date.now() + 45_000 + Math.floor(this.options.rng() * 45_000);
      this.broadcast(room, { type: 'portal:updated', portal: null });
    }
  }

  /** Activa un evento descubierto al pisar su casilla (fuente, cofre o eco). */
  private collectDungeonEvent(session: Session, room: Room, now: number): void {
    if (!room.key.startsWith('dungeon:')) return;
    const run = this.dungeonRuns.get(room.key);
    const profile = session.profile;
    if (!run || run.phase !== 'active' || !profile) return;
    const event = run.events.find(
      (item) => !item.done && item.x === profile.x && item.y === profile.y,
    );
    if (!event) return;
    event.done = true;
    run.discoveries += 1;
    const members = [...room.sessions.values()].filter((member) => member.profile);
    if (event.kind === 'bendicion') {
      for (const member of members) {
        const p = member.profile!;
        if (p.downed) continue;
        const healed = Math.max(1, Math.round(p.maxHp * 0.25));
        p.hp = Math.min(p.maxHp, p.hp + healed);
        this.commitProfile(member);
        this.sendProfile(member);
      }
      this.broadcast(room, {
        type: 'notice',
        message: `${profile.name} descubrió ${event.title}: todo el grupo recupera un 25 % de vida.`,
        tone: 'good',
      });
    } else if (event.kind === 'tesoro') {
      const coins = 30 + run.floorIndex * 15;
      for (const member of members) {
        const p = member.profile!;
        p.money += coins;
        p.essences += 2;
        p.potions = Math.min(MAX_POTIONS, (p.potions ?? 0) + 1);
        this.commitProfile(member);
        this.sendProfile(member);
      }
      this.broadcast(room, {
        type: 'notice',
        message: `${profile.name} abrió ${event.title}: +${coins} monedas, +2 esencias y +1 poción para cada héroe.`,
        tone: 'good',
      });
    } else if (event.kind === 'eco') {
      for (const member of members) {
        this.applyEffect(member, {
          skillId: event.id,
          kind: 'damage_buff',
          value: 1.15,
          expiresAt: now + 20_000,
          sourceId: profile.id,
          sourceName: event.title,
        });
        this.sendEffects(member, now);
      }
      this.broadcast(room, {
        type: 'notice',
        message: `${profile.name} escuchó ${event.title}: el grupo gana +15 % de daño durante 20 s.`,
        tone: 'good',
      });
    }
    this.sendDungeonState(room, run);
  }

  /** Recoge automáticamente una runa del sello si el jugador pisa su casilla. */
  private collectDungeonRune(session: Session, room: Room, now: number): void {
    if (!room.key.startsWith('dungeon:')) return;
    const run = this.dungeonRuns.get(room.key);
    const profile = session.profile;
    if (!run || run.phase !== 'active' || !profile) return;
    const rune = run.puzzle.find((piece) => !piece.collected && piece.x === profile.x && piece.y === profile.y);
    if (!rune) return;
    const alreadyCollected = run.puzzle.filter((piece) => piece.collected).length;
    if (run.puzzleMode === 'acertijo' && rune.order !== alreadyCollected + 1) {
      for (const piece of run.puzzle) piece.collected = false;
      this.broadcast(room, {
        type: 'notice',
        message: `${profile.name} activó una runa fuera de orden. El acertijo se ha reiniciado: empieza por la runa 1.`,
        tone: 'warn',
      });
      this.sendDungeonState(room, run);
      return;
    }
    rune.collected = true;
    const collected = run.puzzle.filter((piece) => piece.collected).length;
    this.broadcast(room, {
      type: 'notice',
      message:
        run.puzzleMode === 'acertijo'
          ? `${profile.name} activó la runa ${rune.order} (${collected}/${run.puzzle.length}).`
          : `${profile.name} recogió una runa del sello (${collected}/${run.puzzle.length}).`,
      tone: 'info',
    });
    if (collected >= run.puzzle.length && !run.puzzleSolved) {
      run.puzzleSolved = true;
      run.discoveries += 1;
      const isFinalFloor = run.floorIndex >= run.totalFloors;
      this.broadcast(room, {
        type: 'notice',
        message: isFinalFloor
          ? '¡Sello de runas completado! El jefe final ha despertado.'
          : `¡Sello del Nivel ${run.floorIndex} completado! El guardián ha despertado.`,
        tone: 'good',
      });
      const range = this.dungeonFloorRanges(run.def)[run.floorIndex - 1]!;
      const floorWaveTotal = range.end - range.start;
      if (
        run.wavesSpawnedOnFloor >= floorWaveTotal &&
        !run.bossSpawned &&
        run.nextWaveAt === Infinity &&
        room.wilds.size === 0
      ) {
        run.nextWaveAt = now + 1800;
      }
    }
    this.sendDungeonState(room, run);
  }

  private relocatePlayer(
    session: Session,
    mapId: MapId,
    channel: number,
    x: number,
    y: number,
    dir: Direction,
  ): void {
    const profile = session.profile!;
    const oldRoom = this.currentRoom(session);
    if (oldRoom) this.removeSummonsOfOwner(oldRoom, profile.id, 'run-ended');
    this.leaveCurrentRoom(session);
    profile.mapId = mapId;
    if (getMap(mapId).kind === 'town') profile.lastCity = mapId;
    profile.x = x;
    profile.y = y;
    profile.dir = dir;
    this.clearEffects(session);
    const room = this.addToRoom(session, mapId, channel, true);
    this.commitProfile(session);
    this.sendProfile(session);
    this.send(session, {
      type: 'map:changed',
      room: this.roomSnapshot(room, profile.id),
      serverTime: Date.now(),
    });
    this.sendEffects(session);
    const party = this.partyOf(profile.id);
    if (party) this.pushParty(party);
    this.notifyFriends(profile.id);
  }

  /* ---------------------------------- Combate de acción ---------------------------------- */

  private handleAttack(session: Session, dir: Direction): void {
    const profile = session.profile!;
    const room = this.currentRoom(session);
    if (!room) return;
    const now = Date.now();
    if (now < session.nextAttackAt) return; // respeta el enfriamiento sin spamear errores
    const weapon = WEAPON_CATALOG[profile.weapon];
    session.nextAttackAt = now + Math.max(100, Math.round(weapon.cooldownMs / this.attackSpeedMultiplier(session, profile, now)));
    profile.dir = dir;
    this.breakStealth(session, now);

    const map = getMap(profile.mapId);
    const wildsArray = [...room.wilds.values()];
    const weaponTargets = weaponTargetIds(profile.weapon, { x: profile.x, y: profile.y }, dir, map, wildsArray);
    // El ataque principal básico golpea solo al primer animal; el espíritu del grimorio salta a un segundo objetivo.
    const targetIds =
      weapon.pattern === 'spirit' ? weaponTargets.slice(0, weapon.maxTargets) : weaponTargets.slice(0, 1);
    const hits: AttackHit[] = [];
    const damageMult =
      this.weaponDamageMultiplier(session, profile, now) *
      attackSkillDamageMultiplier(profile, 'ataque-primario');
    let dealtTotal = 0;

    for (const id of targetIds) {
      const wild = room.wilds.get(id);
      if (!wild || wild.hp <= 0) continue;
      const crit = this.rollCritical(session, profile, now, false);
      const damage = Math.max(
        1,
        Math.round(
          rollWeaponDamage(profile.weapon, profile.weaponLevel, profile.level, this.options.rng) *
            damageMult *
            crit.mult,
        ),
      );
      dealtTotal += Math.min(wild.hp, damage);
      wild.hp = Math.max(0, wild.hp - damage);
      const wasIdle = !wild.aggro;
      wild.aggro = true;
      wild.targetId = profile.id;
      wild.expiresAt = now + room.wildTtlMs;
      // Importante: si ya estaba enfadado, los golpes no tocan sus temporizadores.
      if (wasIdle) {
        wild.nextMoveAt = now + WILD_AGGRO_MOVE_DELAY_MS;
        wild.nextAttackAt = now + WILD_AGGRO_ATTACK_WINDUP_MS;
      }
      this.addThreat(wild, profile.id, damage * roleThreatMultiplier(profile.role));
      hits.push({ spawnId: wild.id, damage, hp: wild.hp, defeated: wild.hp <= 0, ...(crit.crit ? { crit: true } : {}) });
    }

    this.broadcast(room, {
      type: 'player:attacked',
      playerId: profile.id,
      weapon: profile.weapon,
      dir,
      hits,
    });
    this.applyLifesteal(session, room, dealtTotal, now);

    const notices: string[] = [];
    let changed = false;
    for (const hit of hits) {
      const wild = room.wilds.get(hit.spawnId);
      if (!wild) continue;
      if (wild.hp <= 0) {
        this.onDungeonWildDefeated(room, wild);
        this.applyHuntRewards(session, wild, false, notices);
        room.wilds.delete(wild.id);
        this.broadcast(room, { type: 'wild:removed', spawnId: wild.id, reason: 'fainted' });
        changed = true;
      } else {
        this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(wild) });
      }
    }
    if (changed) {
      this.commitProfile(session);
      this.sendProfile(session);
      this.sendNotices(session, notices, 'good');
    }
  }

  private handleWildCapture(session: Session, spawnId: string): void {
    const profile = session.profile!;
    const room = this.currentRoom(session);
    if (!room) return;
    const wild = room.wilds.get(spawnId);
    if (!wild) {
      this.sendError(session, 'WILD_GONE', 'Esa criatura ya no está disponible.');
      return;
    }
    if (!isAdjacent(profile, wild)) {
      this.sendError(session, 'TOO_FAR', 'Acércate a la criatura para lanzar una animabola.');
      return;
    }
    const species = SPECIES[wild.speciesId];
    if (!canCaptureWild(wild.hp, wild.maxHp)) {
      this.sendError(session, 'NOT_WEAK', `Debilita primero a ${species.name} (debe quedar al 50 % de HP o menos).`);
      return;
    }
    if (profile.animabolas < 1) {
      this.sendError(session, 'NO_BALLS', 'No te quedan animabolas. Compra más en el Bazar de Villa Raíz.');
      return;
    }
    const now = Date.now();
    profile.animabolas -= 1;
    const chance = fieldCaptureChance(
      wild.hp,
      wild.maxHp,
      profile.level,
      wild.level,
      passiveTotals(profile).captureBonus,
    );
    const roll = this.options.rng();
    const success = roll < chance;
    this.broadcast(room, { type: 'capture:result', playerId: profile.id, spawnId: wild.id, success, chance });

    if (success) {
      const notices: string[] = [];
      this.applyHuntRewards(session, wild, true, notices);
      const freeSlot = Array.from({ length: MAX_TEAM_SIZE }, (_, i) => i).find(
        (slot) => !profile.team.some((c) => c.teamSlot === slot),
      );
      const goesToTeam = profile.team.length < MAX_TEAM_SIZE && freeSlot !== undefined;
      const captured = createCreature(randomUUID(), wild.speciesId, wild.level, {
        teamSlot: goesToTeam ? freeSlot : null,
        caughtAt: now,
      });
      if (goesToTeam) {
        profile.team.push(captured);
        profile.team.sort((a, b) => (a.teamSlot ?? 0) - (b.teamSlot ?? 0));
        session.skillReadyAt.delete(captured.id);
      } else {
        profile.box.push(captured);
      }
      this.onDungeonWildDefeated(room, wild);
      room.wilds.delete(wild.id);
      this.broadcast(room, { type: 'wild:removed', spawnId: wild.id, reason: 'captured' });
      this.commitProfile(session);
      this.sendProfile(session);
      this.sendNotices(session, notices, 'good');
      this.sendNotice(
        session,
        goesToTeam
          ? `¡${captured.name} capturado! Se une a tu equipo (${profile.team.length}/${MAX_TEAM_SIZE}); su habilidad ${species.skill.name} ya está activa.`
          : `¡${captured.name} capturado! Tu equipo está completo (${MAX_TEAM_SIZE}/${MAX_TEAM_SIZE}); se guarda en la mochila (${profile.box.length}).`,
        'good',
      );
      return;
    }

    // Fallo: la animabola se consume y el salvaje se enfada y contraataca pronto.
    // Sólo se adelanta su próximo ataque; nunca se retrasa ni se reinicia su movimiento.
    const wasIdle = !wild.aggro;
    wild.aggro = true;
    wild.targetId = profile.id;
    wild.expiresAt = now + room.wildTtlMs;
    if (wasIdle) {
      wild.nextMoveAt = now + WILD_MOVE_COOLDOWN_MS;
      wild.nextAttackAt = now + WILD_AGGRO_MOVE_DELAY_MS;
    } else {
      wild.nextAttackAt = Math.min(wild.nextAttackAt || now + WILD_AGGRO_MOVE_DELAY_MS, now + WILD_AGGRO_MOVE_DELAY_MS);
    }
    this.addThreat(wild, profile.id, 25 * roleThreatMultiplier(profile.role));
    this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(wild) });
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(session, 'La animabola se rompió... ¡la criatura contraataca!', 'warn');
  }

  /**
   * Aplica recompensas de caza/captura: XP y nivel del personaje, XP de las
   * criaturas del equipo, monedas, esencias y progreso de misiones de caza/captura.
   */
  private applyHuntRewards(session: Session, wild: WildEntity, captured: boolean, notices: string[]): void {
    const profile = session.profile!;
    const room = this.currentRoom(session);
    const rewards = huntRewards(wild.level, captured);
    profile.money += rewards.coins;
    profile.essences += rewards.essences;
    let droppedPotions = rewards.potions;
    if (this.options.rng() < potionDropChance(wild.level, captured)) droppedPotions += 1;
    if (droppedPotions > 0) {
      const before = profile.potions;
      profile.potions = Math.min(MAX_POTIONS, profile.potions + droppedPotions);
      const gained = profile.potions - before;
      if (gained > 0) {
        notices.push(
          `Botín: ${SPECIES[wild.speciesId].name} soltó ${gained} poción${gained === 1 ? '' : 'es'} (tienes ${profile.potions}).`,
        );
      }
    }
    if (this.options.rng() < potionDropChance(wild.level, captured) * 0.5) {
      const before = profile.manaPotions ?? 0;
      profile.manaPotions = Math.min(MAX_MANA_POTIONS, before + 1);
      const gained = profile.manaPotions - before;
      if (gained > 0) {
        notices.push(
          `Botín: ${SPECIES[wild.speciesId].name} soltó ${gained} poción${gained === 1 ? '' : 'es'} de maná (tienes ${profile.manaPotions}).`,
        );
      }
    }
    this.grantPlayerXp(session, rewards.playerXp, notices);
    const multiplier = this.partyMultiplierFor(profile);
    for (const creature of profile.team) {
      const xpResult = awardXp(creature, Math.round(rewards.companionXp * multiplier));
      for (const level of xpResult.levelsGained) {
        notices.push(`¡${creature.name} sube al nivel ${level}!`);
      }
    }
    progressCombatQuests(profile, profile.mapId, captured, notices);
    if (room) this.shareCombatQuestProgress(room, profile, profile.mapId, captured);
    this.sharePartyHuntXp(profile, wild.level, captured);
  }

  /**
   * Reparte la XP de una caza/captura entre el resto de miembros en línea de
   * la party: cada héroe recibe la XP de personaje (con su bono de party) y sus
   * criaturas activas reciben la XP de compañero correspondiente.
   */
  private sharePartyHuntXp(actorProfile: PlayerProfile, wildLevel: number, captured: boolean): void {
    const party = this.partyOf(actorProfile.id);
    if (!party) return;
    const rewards = huntRewards(wildLevel, captured);
    for (const memberId of party.memberIds) {
      if (memberId === actorProfile.id) continue;
      const memberSession = this.activeByPlayerId.get(memberId);
      const memberProfile = memberSession?.profile;
      if (!memberSession || !memberProfile || !memberSession.alive) continue;
      const notices: string[] = [];
      this.grantPlayerXp(memberSession, rewards.playerXp, notices);
      const multiplier = this.partyMultiplierFor(memberProfile);
      for (const creature of memberProfile.team) {
        const xpResult = awardXp(creature, Math.round(rewards.companionXp * multiplier));
        for (const level of xpResult.levelsGained) {
          notices.push(`¡${creature.name} sube al nivel ${level}!`);
        }
      }
      const partyXp = Math.round(rewards.playerXp * multiplier);
      this.commitProfile(memberSession);
      this.sendProfile(memberSession);
      this.sendNotice(
        memberSession,
        `Tu party ${captured ? 'capturó' : 'cazó'} una criatura: +${partyXp} XP.`,
        'good',
      );
      this.sendNotices(memberSession, notices, 'good');
    }
  }

  /**
   * Suma XP al personaje teniendo en cuenta el bono pasivo de HP máximo.
   * Cada nivel entrega +1 punto de habilidad y avisos de desbloqueo.
   */
  private grantPlayerXp(session: Session, amount: number, notices: string[]): void {
    const profile = session.profile!;
    const party = this.partyOf(profile.id);
    const partySize = party ? party.memberIds.filter((id) => this.activeByPlayerId.has(id)).length : 1;
    const multiplier = partyXpMultiplier(partySize);
    let xpBonus = 0;
    const now = Date.now();
    for (const effect of session.effects) {
      if (effect.kind === 'xp_bonus' && effect.expiresAt > now) xpBonus = Math.max(xpBonus, effect.value);
    }
    const previousMaxMana = profile.maxMana ?? roleMaxMana(profile.role, profile.level);
    const previousMana = profile.mana ?? previousMaxMana;
    const result = awardPlayerXp(
      profile,
      Math.round(amount * multiplier * (1 + xpBonus)),
      passiveTotals(profile).maxHp,
    );
    if (result.levelsGained.length > 0) {
      const nextMaxMana = roleMaxMana(profile.role, profile.level);
      profile.maxMana = nextMaxMana;
      profile.mana = Math.max(
        0,
        Math.min(nextMaxMana, Math.floor(previousMana + Math.max(0, nextMaxMana - previousMaxMana))),
      );
    }
    for (const level of result.levelsGained) {
      notices.push(`¡Subiste al nivel ${level}! +1 punto de habilidad.`);
      notices.push(...unlockNotices(level, profile.role));
    }
    // Refresca la barra/modal de party para que todos vean el nivel y la vida nuevos.
    if (party) this.pushParty(party);
    if (result.levelsGained.length > 0) this.notifyFriends(profile.id);
  }

  /** Multiplicador de XP del personaje según su party (1 solo = ×1). */
  private partyMultiplierFor(profile: PlayerProfile): number {
    const party = this.partyOf(profile.id);
    const size = party ? party.memberIds.filter((id) => this.activeByPlayerId.has(id)).length : 1;
    return partyXpMultiplier(size);
  }

  /** Comparte el progreso de misiones de caza/captura con el resto de la party en la sala. */
  private shareCombatQuestProgress(room: Room, actorProfile: PlayerProfile, mapId: MapId, captured: boolean): void {
    const party = this.partyOf(actorProfile.id);
    if (!party) return;
    for (const memberId of party.memberIds) {
      if (memberId === actorProfile.id) continue;
      const memberSession = room.sessions.get(memberId);
      const memberProfile = memberSession?.profile;
      if (!memberSession || !memberProfile || memberProfile.downed) continue;
      const before = JSON.stringify(memberProfile.quests);
      const notices: string[] = [];
      progressCombatQuests(memberProfile, mapId, captured, notices);
      if (JSON.stringify(memberProfile.quests) === before) continue;
      this.commitProfile(memberSession);
      this.sendProfile(memberSession);
      this.sendNotices(memberSession, notices, 'good');
    }
  }

  /* ---------------------------------- Equipo y mochila ---------------------------------- */

  private handleTeamEquip(session: Session, creatureId: string): void {
    const profile = session.profile!;
    if (profile.team.length >= MAX_TEAM_SIZE) {
      this.sendError(
        session,
        'TEAM_FULL',
        `Tu equipo ya tiene ${MAX_TEAM_SIZE} criaturas. Guarda una en la mochila antes de equipar otra.`,
      );
      return;
    }
    const creature = profile.box.find((c) => c.id === creatureId);
    if (!creature) {
      this.sendError(session, 'NOT_IN_BOX', 'Esa criatura no está en tu mochila.');
      return;
    }
    const freeSlot = Array.from({ length: MAX_TEAM_SIZE }, (_, i) => i).find(
      (slot) => !profile.team.some((c) => c.teamSlot === slot),
    );
    if (freeSlot === undefined) {
      this.sendError(session, 'TEAM_FULL', 'No hay ranuras libres en el equipo.');
      return;
    }
    profile.box = profile.box.filter((c) => c.id !== creatureId);
    creature.teamSlot = freeSlot;
    profile.team.push(creature);
    profile.team.sort((a, b) => (a.teamSlot ?? 0) - (b.teamSlot ?? 0));
    session.skillReadyAt.delete(creature.id);
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(
      session,
      `${creature.name} se une al equipo (${profile.team.length}/${MAX_TEAM_SIZE}).${creature.fallen ? ' Está caída: revívela para que pueda actuar o ser invocada.' : ` Su habilidad ${SPECIES[creature.speciesId].skill.name} ya está activa.`}`,
      'good',
    );
  }

  private handleTeamUnequip(session: Session, creatureId: string): void {
    const profile = session.profile!;
    const creature = profile.team.find((c) => c.id === creatureId);
    if (!creature) {
      this.sendError(session, 'NOT_IN_TEAM', 'Esa criatura no está en tu equipo.');
      return;
    }
    profile.team = profile.team.filter((c) => c.id !== creatureId);
    creature.teamSlot = null;
    profile.box.push(creature);
    profile.box.sort((a, b) => a.caughtAt - b.caughtAt);
    session.skillReadyAt.delete(creature.id);
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(session, `${creature.name} pasa a la mochila. Su habilidad deja de estar activa.`, 'info');
  }

  /* ---------------------------------- Curación, misiones, recolección, tienda y forja ---------------------------------- */

  private handleHeal(session: Session): void {
    const profile = session.profile!;
    const npc = this.nearNpc(session, 'healer');
    if (!npc) {
      this.sendError(session, 'TOO_FAR', 'Acércate a un curandero de una ciudad para recuperar tu vida o revivir a tus animales.');
      return;
    }
    const fallen = [...profile.team, ...profile.box].filter((c) => c.fallen);
    const needsHeal = profile.hp < profile.maxHp;
    if (!needsHeal && fallen.length === 0) {
      this.sendNotice(session, 'Tu personaje y tus animales ya están en plena forma.', 'info');
      return;
    }
    if (needsHeal) profile.hp = profile.maxHp;
    for (const creature of fallen) creature.fallen = false;
    this.commitProfile(session);
    this.sendProfile(session);
    this.pushPartyForPlayer(profile.id);
    const parts: string[] = [];
    if (needsHeal) parts.push(`${npc.name} ha curado a tu personaje`);
    if (fallen.length > 0) parts.push(`ha revivido a ${fallen.length} criatura${fallen.length === 1 ? '' : 's'}`);
    this.sendNotice(session, `${parts.join(' y ')}.`, 'good');
  }

  /** Usa un objeto de revivir para devolver a un animal caído. */
  private handleReviveCreature(session: Session, creatureId: string): void {
    const profile = session.profile!;
    const creature = [...profile.team, ...profile.box].find((c) => c.id === creatureId);
    if (!creature) {
      this.sendError(session, 'NOT_FOUND', 'Esa criatura no está en tu equipo ni en tu mochila.');
      return;
    }
    if (!creature.fallen) {
      this.sendError(session, 'NOT_FALLEN', `${creature.name} no está caída.`);
      return;
    }
    if (profile.reviveItems < 1) {
      this.sendError(
        session,
        'NO_REVIVE_ITEMS',
        'No tienes objetos de revivir. Cómpralos en el Bazar o acude a un curandero de ciudad para revivir a todos gratis.',
      );
      return;
    }
    profile.reviveItems -= 1;
    creature.fallen = false;
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(session, `${creature.name} ha vuelto a la vida.`, 'good');
  }

  /** Usa una poción del inventario: cura un porcentaje de la vida máxima. */
  private handleUsePotion(session: Session): void {
    const profile = session.profile!;
    if (profile.hp >= profile.maxHp) {
      this.sendNotice(session, 'Tu personaje ya está en plena forma.', 'info');
      return;
    }
    if (profile.potions < 1) {
      this.sendError(session, 'NO_POTIONS', 'No te quedan pociones. Caza animales para conseguir botín o cómpralas en el Bazar.');
      return;
    }
    profile.potions -= 1;
    const now = Date.now();
    const received = this.healingReceivedMultiplier(session, profile, now);
    const healed = Math.min(
      profile.maxHp - profile.hp,
      Math.max(1, Math.round(potionHealAmount(profile.maxHp) * received)),
    );
    profile.hp += healed;
    this.commitProfile(session);
    this.sendProfile(session);
    this.pushPartyForPlayer(profile.id);
    this.sendNotice(session, `Bebes una poción y recuperas ${healed} HP (${profile.hp}/${profile.maxHp}).`, 'good');
  }

  /** Usa una poción de maná del inventario según el maná máximo de la clase. */
  private handleUseManaPotion(session: Session): void {
    const profile = session.profile!;
    if (profile.mana >= profile.maxMana) {
      this.sendNotice(session, 'Tu maná ya está al máximo.', 'info');
      return;
    }
    if ((profile.manaPotions ?? 0) < 1) {
      this.sendError(
        session,
        'NO_MANA_POTIONS',
        'No te quedan pociones de maná. Cómpralas en el Bazar de Villa Raíz o consíguelas como botín.',
      );
      return;
    }
    profile.manaPotions = (profile.manaPotions ?? 0) - 1;
    const restored = Math.min(profile.maxMana - profile.mana, manaPotionRestoreAmount(profile.maxMana));
    profile.mana += restored;
    this.commitProfile(session);
    this.sendProfile(session);
    this.pushPartyForPlayer(profile.id);
    this.sendNotice(
      session,
      `Bebes una poción de maná y recuperas ${restored} de maná (${profile.mana}/${profile.maxMana}).`,
      'good',
    );
  }

  /** Usa un mapa de regreso para teletransportarse a Villa Raíz. */
  private handleUseReturnMap(session: Session): void {
    const profile = session.profile!;
    const map = getMap(profile.mapId);
    if (this.runOf(profile.id) || map.kind === 'dungeon') {
      this.sendError(session, 'IN_DUNGEON', 'No puedes usar un mapa de regreso dentro de una mazmorra.');
      return;
    }
    if (profile.mapId === 'villa-raiz') {
      this.sendNotice(session, 'Ya estás en Villa Raíz.', 'info');
      return;
    }
    if (profile.returnMaps < 1) {
      this.sendError(session, 'NO_RETURN_MAPS', 'No tienes mapas de regreso. Cómpralos en el Bazar de Villa Raíz.');
      return;
    }
    profile.returnMaps -= 1;
    const town = MAPS['villa-raiz'];
    this.relocatePlayer(
      session,
      'villa-raiz',
      Math.min(profile.channel <= town.channels ? profile.channel : 1, town.channels),
      town.spawn.x,
      town.spawn.y,
      town.spawn.dir,
    );
    this.sendNotice(session, 'Usaste un mapa de regreso: has vuelto a Villa Raíz.', 'good');
  }

  private handleQuestAccept(session: Session, questId: string): void {
    const profile = session.profile!;
    // Aceptar ya no exige estar junto al tablón: se puede desde el diario (Q) en cualquier lugar.
    // Las pruebas de rol se inician hablando con la Maestra Eira.
    const quest = getQuest(questId);
    if (quest?.trialRole && !this.nearNpc(session, 'trainer')) {
      this.sendError(session, 'TOO_FAR', 'Acércate a la Maestra Eira en Villa Raíz para iniciar tu prueba de rol.');
      return;
    }
    const result = acceptQuest(profile, questId);
    if (!result.ok) {
      this.sendError(session, result.code, result.message);
      return;
    }
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(session, `Misión aceptada: ${result.quest.title}.`, 'info');
  }

  private handleQuestClaim(session: Session, questId: string): void {
    const profile = session.profile!;
    const claimingQuest = getQuest(questId);
    if (claimingQuest?.trialRole && !this.nearNpc(session, 'trainer')) {
      this.sendError(
        session,
        'TOO_FAR',
        'Vuelve con la Maestra Eira en Villa Raíz para recibir tu clase, vestimenta y arma.',
      );
      return;
    }
    // El resto de misiones se pueden entregar desde el diario en cualquier lugar.
    const previousMaxMana = profile.maxMana ?? roleMaxMana(profile.role, profile.level);
    const previousMana = profile.mana ?? previousMaxMana;
    const previousLevel = profile.level;
    const result = claimQuest(profile, questId, this.partyMultiplierFor(profile));
    if (!result.ok) {
      this.sendError(session, result.code, result.message);
      return;
    }
    if (result.quest.rewardRoleWeapon) {
      profile.maxHp = maxHpWithSkills(profile);
      profile.hp = profile.maxHp;
      profile.maxMana = roleMaxMana(profile.role, profile.level);
      profile.mana = profile.maxMana;
      session.cooldowns.clear();
      session.skillReadyAt.clear();
      this.clearEffects(session);
    } else if (profile.level > previousLevel) {
      const nextMaxMana = roleMaxMana(profile.role, profile.level);
      profile.maxMana = nextMaxMana;
      profile.mana = Math.max(
        0,
        Math.min(nextMaxMana, Math.floor(previousMana + Math.max(0, nextMaxMana - previousMaxMana))),
      );
    }
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(
      session,
      `¡Misión entregada: ${result.quest.title}! +${result.quest.rewardMoney} monedas, +${result.quest.rewardBalls} animabolas, +${result.quest.rewardPlayerXp} XP.`,
      'good',
    );
    this.sendNotices(session, result.notices, 'good');
    const party = this.partyOf(profile.id);
    if (party) this.pushParty(party);
  }

  private handleCollect(session: Session, nodeId: string): void {
    const profile = session.profile!;
    const room = this.currentRoom(session);
    if (!room) return;
    const map = getMap(room.mapId);
    const def = map.nodes.find((n) => n.id === nodeId);
    const node = room.nodes.get(nodeId);
    if (!def || !node) {
      this.sendError(session, 'NODE_NOT_FOUND', 'Ese arbusto no existe en este mapa.');
      return;
    }
    if (!isAdjacent(profile, def)) {
      this.sendError(session, 'TOO_FAR', 'Acércate al arbusto para recoger sus bayas.');
      return;
    }
    if (!node.ready) {
      this.sendError(session, 'NODE_EMPTY', 'Ese arbusto todavía no tiene bayas.');
      return;
    }
    const notices: string[] = [];
    const result = collectForGatherQuest(profile, room.mapId, notices);
    if (!result.ok) {
      this.sendNotice(
        session,
        result.code === 'GATHER_READY'
          ? 'Ya tienes las bayas de este lugar. Entrega la misión desde el diario (Q).'
          : `No tienes una misión de recolección activa para ${map.name}. Acéptala desde el diario (Q).`,
        'warn',
      );
      return;
    }
    node.ready = false;
    node.respawnAt = Date.now() + this.options.nodeRespawnMs;
    this.broadcast(room, { type: 'node:updated', node: { ...node } });
    this.commitProfile(session);
    this.sendProfile(session);
    if (result.status === 'ready') {
      this.sendNotice(
        session,
        `¡Has reunido todas las bayas (${result.progress}/${result.quest.targetCount})! Misión lista: ${result.quest.title}. Entrégala desde el diario (Q).`,
        'good',
      );
    } else {
      this.sendNotice(session, `Baya recogida (${result.progress}/${result.quest.targetCount}).`, 'good');
    }
  }

  private handleBuyBalls(session: Session, quantity: number): void {
    const profile = session.profile!;
    if (!this.nearNpc(session, 'shop')) {
      this.sendError(session, 'TOO_FAR', 'Acércate al Tendero Tilo en la plaza de Villa Raíz.');
      return;
    }
    const pack = BALL_PACKS.find((p) => p.quantity === quantity);
    if (!pack) {
      this.sendError(session, 'BAD_QUANTITY', 'Sólo se venden animabolas sueltas o en paquetes de 5.');
      return;
    }
    if (profile.money < pack.cost) {
      this.sendError(session, 'NO_MONEY', `Necesitas ${pack.cost} monedas y tienes ${profile.money}.`);
      return;
    }
    profile.money -= pack.cost;
    profile.animabolas += pack.quantity;
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(
      session,
      `Compraste ${pack.quantity} animabola${pack.quantity === 1 ? '' : 's'} por ${pack.cost} monedas.`,
      'good',
    );
  }

  private handleBuyPotions(session: Session, quantity: number): void {
    const profile = session.profile!;
    if (!this.nearNpc(session, 'shop')) {
      this.sendError(session, 'TOO_FAR', 'Acércate al Tendero Tilo en la plaza de Villa Raíz.');
      return;
    }
    const pack = POTION_PACKS.find((p) => p.quantity === quantity);
    if (!pack) {
      this.sendError(session, 'BAD_QUANTITY', 'Sólo se venden pociones sueltas o en paquetes de 5.');
      return;
    }
    if (profile.potions + pack.quantity > MAX_POTIONS) {
      this.sendError(session, 'POTIONS_FULL', `No puedes llevar más de ${MAX_POTIONS} pociones.`);
      return;
    }
    if (profile.money < pack.cost) {
      this.sendError(session, 'NO_MONEY', `Necesitas ${pack.cost} monedas y tienes ${profile.money}.`);
      return;
    }
    profile.money -= pack.cost;
    profile.potions += pack.quantity;
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(
      session,
      `Compraste ${pack.quantity} poción${pack.quantity === 1 ? '' : 'es'} por ${pack.cost} monedas.`,
      'good',
    );
  }

  private handleBuyManaPotions(session: Session, quantity: number): void {
    const profile = session.profile!;
    if (!this.nearNpc(session, 'shop')) {
      this.sendError(session, 'TOO_FAR', 'Acércate al Tendero Tilo en la plaza de Villa Raíz.');
      return;
    }
    const pack = MANA_POTION_PACKS.find((p) => p.quantity === quantity);
    if (!pack) {
      this.sendError(session, 'BAD_QUANTITY', 'Sólo se venden pociones de maná sueltas o en paquetes de 5.');
      return;
    }
    if ((profile.manaPotions ?? 0) + pack.quantity > MAX_MANA_POTIONS) {
      this.sendError(session, 'MANA_POTIONS_FULL', `No puedes llevar más de ${MAX_MANA_POTIONS} pociones de maná.`);
      return;
    }
    if (profile.money < pack.cost) {
      this.sendError(session, 'NO_MONEY', `Necesitas ${pack.cost} monedas y tienes ${profile.money}.`);
      return;
    }
    profile.money -= pack.cost;
    profile.manaPotions = (profile.manaPotions ?? 0) + pack.quantity;
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(
      session,
      `Compraste ${pack.quantity} poción${pack.quantity === 1 ? '' : 'es'} de maná por ${pack.cost} monedas.`,
      'good',
    );
  }

  private handleBuyMaps(session: Session, quantity: number): void {
    const profile = session.profile!;
    if (!this.nearNpc(session, 'shop')) {
      this.sendError(session, 'TOO_FAR', 'Acércate al Tendero Tilo en la plaza de Villa Raíz.');
      return;
    }
    const pack = RETURN_MAP_PACKS.find((p) => p.quantity === quantity);
    if (!pack) {
      this.sendError(session, 'BAD_QUANTITY', 'Sólo se venden mapas de regreso sueltos o en paquetes de 5.');
      return;
    }
    if (profile.returnMaps + pack.quantity > MAX_RETURN_MAPS) {
      this.sendError(session, 'MAPS_FULL', `No puedes llevar más de ${MAX_RETURN_MAPS} mapas de regreso.`);
      return;
    }
    if (profile.money < pack.cost) {
      this.sendError(session, 'NO_MONEY', `Necesitas ${pack.cost} monedas y tienes ${profile.money}.`);
      return;
    }
    profile.money -= pack.cost;
    profile.returnMaps += pack.quantity;
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(
      session,
      `Compraste ${pack.quantity} mapa${pack.quantity === 1 ? '' : 's'} de regreso por ${pack.cost} monedas.`,
      'good',
    );
  }

  private handleBuyRevives(session: Session, quantity: number): void {
    const profile = session.profile!;
    if (!this.nearNpc(session, 'shop')) {
      this.sendError(session, 'TOO_FAR', 'Acércate a un tendero para comprar objetos de revivir.');
      return;
    }
    const pack = REVIVE_ITEM_PACKS.find((p) => p.quantity === quantity);
    if (!pack) {
      this.sendError(session, 'BAD_QUANTITY', 'Sólo se venden objetos de revivir sueltos o en paquetes de 5.');
      return;
    }
    if (profile.reviveItems + pack.quantity > MAX_REVIVE_ITEMS) {
      this.sendError(session, 'REVIVES_FULL', `No puedes llevar más de ${MAX_REVIVE_ITEMS} objetos de revivir.`);
      return;
    }
    if (profile.money < pack.cost) {
      this.sendError(session, 'NO_MONEY', `Necesitas ${pack.cost} monedas y tienes ${profile.money}.`);
      return;
    }
    profile.money -= pack.cost;
    profile.reviveItems += pack.quantity;
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(
      session,
      `Compraste ${pack.quantity} objeto${pack.quantity === 1 ? '' : 's'} de revivir por ${pack.cost} monedas.`,
      'good',
    );
  }

  private handleWeaponUpgrade(session: Session): void {
    const profile = session.profile!;
    const npc = this.nearNpc(session, 'forge');
    if (!npc) {
      this.sendError(
        session,
        'TOO_FAR',
        'Las forjas están en los nuevos mundos: busca a la Forjadora Mirta en Bosque de Musgo o a Forjador Bruno en Lago Espejo.',
      );
      return;
    }
    if (profile.weapon === 'basic') {
      this.sendError(session, 'BASIC_WEAPON', 'Supera la prueba de tu rol (nivel 3, Maestra Eira) para obtener tu arma antes de mejorarla.');
      return;
    }
    if (profile.weaponLevel >= MAX_WEAPON_LEVEL) {
      this.sendError(session, 'MAX_WEAPON_LEVEL', `Tu arma ya está en el nivel máximo (${MAX_WEAPON_LEVEL}).`);
      return;
    }
    const weapon = WEAPONS[profile.weapon];
    const cost = WEAPON_UPGRADES[profile.weaponLevel];
    if (!cost) {
      this.sendError(session, 'MAX_WEAPON_LEVEL', 'Tu arma ya está en el nivel máximo.');
      return;
    }
    if (profile.money < cost.coins || profile.essences < cost.essences) {
      this.sendError(
        session,
        'NO_MATERIALS',
        `Para mejorar ${weapon.name} necesitas ${cost.coins} monedas y ${cost.essences} esencias (tienes ${profile.money} y ${profile.essences}).`,
      );
      return;
    }
    profile.money -= cost.coins;
    profile.essences -= cost.essences;
    profile.weaponLevel += 1;
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(
      session,
      `${npc.name} mejora tu ${weapon.name} al nivel ${profile.weaponLevel}. ¡+12 % de daño!`,
      'good',
    );
  }

  /* ---------------------------------- Habilidades del héroe ---------------------------------- */

  private handleAbilityLearn(session: Session, skillId: string): void {
    const profile = session.profile!;
    if (profile.weapon === 'basic') {
      this.sendError(
        session,
        'NO_CLASS',
        'Todavía eres Aspirante. Completa la prueba de la Maestra Eira (Nv. 3) para elegir tu clase y recibir su vestimenta y arma.',
      );
      return;
    }
    const result = learnSkill(profile, skillId);
    if (!result.ok) {
      this.sendError(session, result.code, result.message);
      return;
    }
    this.commitProfile(session);
    this.sendProfile(session);
    const learnedName = skillDisplayName(result.skill, profile.role);
    this.sendNotice(
      session,
      result.previousRank === 0
        ? `Aprendiste «${learnedName}» (rango 1/${result.skill.maxRank}).`
        : `Mejoraste «${learnedName}» a rango ${result.rank}/${result.skill.maxRank}.`,
      'good',
    );
    if (result.maxHpGain > 0) this.sendNotice(session, `+${result.maxHpGain} HP máximo.`, 'good');
  }

  private abilityEffectValue(effect: SkillEffectDef, rank: number): number {
    return effect.values[Math.min(Math.max(0, rank - 1), effect.values.length - 1)] ?? 0;
  }

  /**
   * Objetivos del ataque múltiple según la clase: cada rol tiene una forma
   * distinta de elegir a quién golpea.
   */
  private multiAttackTargetIds(
    role: RoleId,
    profile: PlayerProfile,
    room: Room,
    map: GameMapDef,
    facing: Direction,
  ): string[] {
    const origin = { x: profile.x, y: profile.y };
    const wilds = [...room.wilds.values()].filter((wild) => wild.hp > 0);
    const maxTargets = SECONDARY_ATTACK_MAX_TARGETS;
    const wildAtPos = (x: number, y: number): WildEntity | undefined =>
      wilds.find((wild) => wild.x === x && wild.y === y);
    const sortedNear = (center: TilePos, radius: number, includeCenter: boolean): WildEntity[] =>
      wilds
        .map((wild) => ({ wild, dist: manhattan(wild, center) }))
        .filter(({ dist }) => (includeCenter ? dist <= radius : dist >= 1 && dist <= radius))
        .sort((a, b) => a.dist - b.dist)
        .map(({ wild }) => wild);

    if (role === 'warrior' || role === 'cleric') {
      return specialAttackTargets('around3', origin, facing, map, wilds, maxTargets);
    }

    if (role === 'assassin') {
      return sortedNear(origin, 5, false)
        .slice(0, 4)
        .map((wild) => wild.id);
    }

    if (role === 'sorcerer') {
      let impact: WildEntity | null = null;
      for (let forward = 1; forward <= 7; forward++) {
        const tile = offsetTile(origin, facing, forward, 0);
        if (!isWalkable(map, tile.x, tile.y)) break;
        const wild = wildAtPos(tile.x, tile.y);
        if (wild) {
          impact = wild;
          break;
        }
      }
      if (!impact) return [];
      const ids = [impact.id];
      for (const wild of sortedNear(impact, 3, true)) {
        if (ids.includes(wild.id)) continue;
        ids.push(wild.id);
        if (ids.length >= maxTargets) break;
      }
      return ids;
    }

    if (role === 'archer') {
      let impactTile: TilePos | null = null;
      for (let forward = 1; forward <= 8; forward++) {
        const tile = offsetTile(origin, facing, forward, 0);
        if (!isWalkable(map, tile.x, tile.y)) break;
        impactTile = tile;
        if (wildAtPos(tile.x, tile.y)) break;
      }
      if (!impactTile) return [];
      return sortedNear(impactTile, 2, true)
        .slice(0, maxTargets)
        .map((wild) => wild.id);
    }

    if (role === 'gunslinger') {
      const dirs: Direction[] = ['up', 'down', 'left', 'right'];
      const seen = new Set<string>();
      const candidates: Array<{ wild: WildEntity; dist: number }> = [];
      for (const dir of dirs) {
        for (let forward = 1; forward <= 6; forward++) {
          const tile = offsetTile(origin, dir, forward, 0);
          if (!isWalkable(map, tile.x, tile.y)) break;
          const wild = wildAtPos(tile.x, tile.y);
          if (!wild || seen.has(wild.id)) continue;
          seen.add(wild.id);
          candidates.push({ wild, dist: manhattan(wild, origin) });
        }
      }
      candidates.sort((a, b) => a.dist - b.dist);
      return candidates.slice(0, maxTargets).map(({ wild }) => wild.id);
    }

    if (role === 'summoner') {
      const ownSummons = [...room.summons.values()].filter((summon) => summon.ownerId === profile.id);
      const candidates: Array<{ wild: WildEntity; dist: number }> = [];
      for (const wild of wilds) {
        let best = Infinity;
        const toPlayer = manhattan(wild, origin);
        if (toPlayer >= 1 && toPlayer <= 4) best = toPlayer;
        for (const summon of ownSummons) {
          const toSummon = manhattan(wild, summon);
          if (toSummon >= 1 && toSummon <= 2) best = Math.min(best, toSummon);
        }
        if (Number.isFinite(best)) candidates.push({ wild, dist: best });
      }
      candidates.sort((a, b) => a.dist - b.dist);
      return candidates.slice(0, maxTargets).map(({ wild }) => wild.id);
    }

    return specialAttackTargets('around3', origin, facing, map, wilds, maxTargets);
  }

  /** La Aureola Sagrada del Clérigo sana al instante un 15 % del daño infligido. */
  private healClericHalo(room: Room, casterProfile: PlayerProfile, dealtTotal: number, now: number): void {
    if (dealtTotal <= 0) return;
    const base = Math.max(1, Math.round(dealtTotal * 0.15 * (1 + passiveTotals(casterProfile).healPower)));
    const party = this.partyOf(casterProfile.id);
    const memberIds = party ? party.memberIds : [casterProfile.id];
    for (const memberId of memberIds) {
      const memberSession = room.sessions.get(memberId);
      const memberProfile = memberSession?.profile;
      if (!memberSession || !memberProfile || memberProfile.downed) continue;
      if (memberId !== casterProfile.id && manhattan(memberProfile, casterProfile) > 5) continue;
      const received = this.healingReceivedMultiplier(memberSession, memberProfile, now);
      const healed = Math.min(memberProfile.maxHp - memberProfile.hp, Math.max(0, Math.round(base * received)));
      if (healed <= 0) continue;
      memberProfile.hp += healed;
      this.commitProfile(memberSession);
      this.sendProfile(memberSession);
      this.pushPartyForPlayer(memberId);
      this.broadcast(room, {
        type: 'ability:cast',
        playerId: memberId,
        skillId: 'ataque-multiple',
        kind: 'heal_over_time',
        heal: healed,
        tick: true,
        color: '#ffe08a',
      });
    }
  }

  /**
   * Lanza una habilidad activa: aplica buffs/escudos/regeneración o resuelve
   * un ataque especial con el patrón de la habilidad. Los golpes especiales
   * enfadan igual que un ataque normal y tampoco tocan los relojes de un
   * salvaje que ya estaba enfadado.
   */
  private handleAbilityCast(session: Session, skillId: string, dir?: Direction): void {
    const profile = session.profile!;
    const room = this.currentRoom(session);
    if (!room) return;
    const now = Date.now();
    const requestedSkill = getSkill(skillId);
    if (requestedSkill?.effects.some((e) => e.kind === 'summon')) {
      const ownSummons = [...room.summons.values()].filter((s) => s.ownerId === profile.id);
      if (ownSummons.length > 0) {
        for (const summon of ownSummons) {
          room.summons.delete(summon.id);
          this.broadcast(room, { type: 'summon:removed', summonId: summon.id, reason: 'recalled' });
        }
        this.sendNotice(
          session,
          `Guardas a ${ownSummons.length} criatura${ownSummons.length === 1 ? '' : 's'} invocada${ownSummons.length === 1 ? '' : 's'}.`,
          'info',
        );
        return;
      }
      if (!profile.team.some((c) => !c.fallen)) {
        this.sendError(
          session,
          'NO_CREATURES',
          'No tienes criaturas vivas en tu equipo. Revive a tus animales con un objeto o en un curandero de ciudad.',
        );
        return;
      }
    }
    const check = canCastSkill(profile, skillId);
    if (!check.ok) {
      this.sendError(session, check.code, check.message);
      return;
    }
    const { skill, rank } = check;
    if (skill.target === 'direction' && !dir) {
      this.sendError(session, 'BAD_MESSAGE', 'Esa habilidad necesita una dirección.');
      return;
    }
    if (skill.effects.some((e) => e.kind === 'revive') && !this.findDownedAlly(room, profile)) {
      this.sendError(session, 'NO_TARGET', 'No hay nadie caído que resucitar.');
      return;
    }
    const preFacing: Direction = dir ?? profile.dir;
    const teleportEffect = skill.effects.find((e) => e.kind === 'teleport');
    const teleportLanding = teleportEffect
      ? this.computeTeleportLanding(profile, room, preFacing, this.abilityEffectValue(teleportEffect, rank))
      : null;
    if (teleportEffect && !teleportLanding) {
      this.sendError(session, 'NO_TARGET', 'No hay ninguna casilla transitable en esa dirección dentro del alcance de Traslación.');
      return;
    }
    const precisionEffect = skill.effects.find((e) => e.kind === 'precision');
    if (precisionEffect) {
      const run = this.dungeonRuns.get(room.key) ?? null;
      const seal = this.findPrecisionSeal(run, profile, preFacing, this.abilityEffectValue(precisionEffect, rank));
      if (!seal) {
        this.sendError(session, 'NO_TARGET', 'No hay ningún sello de puntería en esa dirección dentro del alcance.');
        return;
      }
    }

    let spentMana = false;
    const manaCost = skillManaCost(skill, rank);
    if (manaCost > 0) {
      if (profile.mana < manaCost) {
        this.sendError(
          session,
          'NO_MANA',
          `No tienes maná suficiente para «${skillDisplayName(skill, profile.role)}» (necesitas ${manaCost} y tienes ${profile.mana}).`,
        );
        return;
      }
      profile.mana -= manaCost;
      spentMana = true;
    }
    const skillLabel = skillDisplayName(skill, profile.role);
    const readyAt = session.cooldowns.get(skillId) ?? 0;
    if (now < readyAt) {
      this.sendError(
        session,
        'ABILITY_COOLDOWN',
        `«${skillLabel}» aún se está recargando (${Math.ceil((readyAt - now) / 1000)} s).`,
      );
      return;
    }
    const cd = skillCooldownWithPassives(profile, skill, rank);
    session.cooldowns.set(skillId, now + cd);

    const isMultiAttack = skillId === 'ataque-multiple';
    const usesFacing = skill.target === 'direction' || isMultiAttack;
    const facing: Direction = usesFacing && dir ? dir : profile.dir;
    if (usesFacing && dir && profile.dir !== dir) {
      profile.dir = dir;
      this.broadcast(room, { type: 'player:faced', playerId: profile.id, dir }, profile.id);
    }
    const base: AbilityCastMessage = {
      type: 'ability:cast',
      playerId: profile.id,
      skillId,
      dir: facing,
      color: skill.color,
    };

    let special: SkillEffectDef | undefined;
    let freezeMs = 0;
    const payload: AbilityCastMessage = { ...base, skillName: skillLabel };
    let effectsChanged = false;

    for (const effect of skill.effects) {
      const value = this.abilityEffectValue(effect, rank);
      switch (effect.kind) {
        case 'haste':
        case 'damage_buff':
        case 'shield':
        case 'heal_over_time':
        case 'mana_regen':
        case 'damage_reduction':
        case 'xp_bonus':
        case 'attack_speed':
        case 'evasion':
        case 'crit_chance':
        case 'crit_damage':
        case 'spell_power':
        case 'spell_crit':
        case 'thorns':
        case 'lifesteal':
        case 'healing_received': {
          const duration = effect.durationMs ?? 0;
          // La potencia de curación del lanzador se aplica al valor guardado del efecto.
          const storedValue =
            effect.kind === 'heal_over_time'
              ? value * (1 + passiveTotals(profile).healPower)
              : value;
          const effectState = {
            skillId,
            kind: effect.kind,
            value: storedValue,
            expiresAt: now + duration,
            sourceId: profile.id,
            sourceName: profile.name,
            ...(effect.kind === 'heal_over_time' || effect.kind === 'mana_regen'
              ? { nextTickAt: now + 1000 }
              : {}),
          };
          if (skill.target === 'party') {
            const party = this.partyOf(profile.id);
            const memberIds = party ? party.memberIds : [profile.id];
            for (const memberId of memberIds) {
              const memberSession = room.sessions.get(memberId);
              const memberProfile = memberSession?.profile;
              if (!memberSession || !memberProfile || memberProfile.downed) continue;
              this.applyEffect(memberSession, effectState);
              this.sendEffects(memberSession, now);
            }
            if (party) this.pushParty(party);
          } else {
            this.applyEffect(session, effectState);
          }
          effectsChanged = true;
          if (!payload.kind) payload.kind = effect.kind;
          payload.durationMs = Math.max(payload.durationMs ?? 0, duration);
          if (payload.effectValue === undefined) payload.effectValue = storedValue;
          if (effect.kind === 'haste') payload.haste = value;
          if (effect.kind === 'damage_buff') payload.damageBuff = value;
          if (effect.kind === 'shield') payload.shield = value;
          if (effect.kind === 'heal_over_time') payload.heal = storedValue;
          if (effect.kind === 'damage_reduction') payload.damageReduction = value;
          break;
        }
        case 'taunt': {
          let taunted = 0;
          for (const wild of room.wilds.values()) {
            if (manhattan(wild, profile) > value) continue;
            wild.tauntedBy = profile.id;
            wild.tauntUntil = now + (effect.durationMs ?? 5000);
            this.addThreat(wild, profile.id, 999_999);
            taunted += 1;
          }
          payload.kind = 'taunt';
          payload.taunted = taunted;
          payload.durationMs = effect.durationMs;
          break;
        }
        case 'summon': {
          this.spawnSummon(session, room, value, effect.durationMs ?? 18_000, now);
          effectsChanged = true;
          payload.kind = 'summon';
          payload.durationMs = effect.durationMs;
          break;
        }
        case 'revive': {
          const targetSession = this.findDownedAlly(room, profile);
          if (!targetSession?.profile) break;
          const targetProfile = targetSession.profile;
          targetProfile.downed = false;
          targetProfile.hp = Math.min(targetProfile.maxHp, Math.max(1, Math.round(targetProfile.maxHp * value)));
          this.commitProfile(targetSession);
          this.sendProfile(targetSession);
          this.sendNotice(targetSession, `¡${profile.name} te ha devuelto a la vida!`, 'good');
          this.pushPartyForPlayer(targetProfile.id);
          payload.kind = 'revive';
          payload.revivedPlayerId = targetProfile.id;
          break;
        }
        case 'stealth': {
          const duration = value;
          this.applyEffect(session, {
            skillId,
            kind: 'stealth',
            value: 1,
            expiresAt: now + duration,
            sourceId: profile.id,
            sourceName: profile.name,
          });
          effectsChanged = true;
          payload.kind = 'stealth';
          payload.durationMs = duration;
          break;
        }
        case 'colossus': {
          const duration = value;
          this.applyEffect(session, {
            skillId,
            kind: 'colossus',
            value: 4,
            expiresAt: now + duration,
            sourceId: profile.id,
            sourceName: profile.name,
          });
          effectsChanged = true;
          payload.kind = 'colossus';
          payload.durationMs = duration;
          break;
        }
        case 'teleport': {
          if (teleportLanding) {
            profile.x = teleportLanding.x;
            profile.y = teleportLanding.y;
            profile.dir = facing;
            this.broadcast(
              room,
              { type: 'player:moved', playerId: profile.id, seq: session.lastSeq, x: profile.x, y: profile.y, dir: facing },
              profile.id,
            );
            this.send(session, {
              type: 'player:corrected',
              seq: session.lastSeq,
              x: profile.x,
              y: profile.y,
              dir: facing,
            });
            this.checkDungeonSealsAt(session, room, now, true);
            this.commitProfile(session);
            this.sendProfile(session);
          }
          payload.kind = 'teleport';
          break;
        }
        case 'precision': {
          const run = this.dungeonRuns.get(room.key) ?? null;
          const seal = this.findPrecisionSeal(run, profile, facing, value);
          if (run && seal) this.activateDungeonSeal(run, room, seal, profile, now);
          payload.kind = 'precision';
          break;
        }
        case 'freeze':
          freezeMs = Math.max(freezeMs, effect.durationMs ?? 0);
          break;
        case 'special_attack':
          special = effect;
          break;
        default:
          break;
      }
    }

    if (special) this.breakStealth(session, now);
    if (!special) {
      this.broadcast(room, payload);
    } else {
      const pattern = special.pattern ?? 'front1';
      const multiplier = this.abilityEffectValue(special, rank);
      const map = getMap(profile.mapId);
      const wildsArray = [...room.wilds.values()];
      const targetIds = isMultiAttack
        ? this.multiAttackTargetIds(profile.role, profile, room, map, facing)
        : specialAttackTargets(
            pattern,
            { x: profile.x, y: profile.y },
            facing,
            map,
            wildsArray,
            special.maxTargets ?? 4,
          );
      const skillPowerMult =
        (1 + passiveTotals(profile).skillPower) *
        Math.max(1, this.activeEffectMax(session, 'spell_power', now));
      const damageMult = this.weaponDamageMultiplier(session, profile, now) * multiplier * skillPowerMult;
      const hits: AttackHit[] = [];
      let dealtTotal = 0;
      for (const id of targetIds) {
        const wild = room.wilds.get(id);
        if (!wild || wild.hp <= 0) continue;
        const wasPoisoned = Boolean(wild.poisoned);
        const crit = this.rollCritical(session, profile, now, true);
        const damage = Math.max(
          1,
          Math.round(
            rollWeaponDamage(profile.weapon, profile.weaponLevel, profile.level, this.options.rng) *
              damageMult *
              crit.mult,
          ),
        );
        dealtTotal += Math.min(wild.hp, damage);
        wild.hp = Math.max(0, wild.hp - damage);
        const wasIdle = !wild.aggro;
        wild.aggro = true;
        wild.targetId = profile.id;
        wild.expiresAt = now + room.wildTtlMs;
        if (wasIdle) {
          wild.nextMoveAt = now + WILD_AGGRO_MOVE_DELAY_MS;
          wild.nextAttackAt = now + WILD_AGGRO_ATTACK_WINDUP_MS;
        }
        if (freezeMs > 0 && wild.hp > 0) {
          wild.frozen = true;
          wild.frozenUntil = Math.max(wild.frozenUntil ?? 0, now + freezeMs);
        }
        if (isMultiAttack && profile.role === 'sorcerer' && wild.hp > 0) {
          const poisonDamage = Math.max(1, Math.round(damage * 0.25));
          wild.poisoned = true;
          wild.poisonDamage = Math.max(wild.poisonDamage ?? 0, poisonDamage);
          wild.poisonUntil = Math.max(wild.poisonUntil ?? 0, now + 5000);
          if (!wasPoisoned || !wild.poisonNextTickAt || wild.poisonNextTickAt <= now) {
            wild.poisonNextTickAt = now + 1000;
          }
          wild.poisonSourceId = profile.id;
          wild.poisonSkillId = skillId;
        }
        this.addThreat(wild, profile.id, damage * roleThreatMultiplier(profile.role));
        hits.push({ spawnId: wild.id, damage, hp: wild.hp, defeated: wild.hp <= 0, ...(crit.crit ? { crit: true } : {}) });
      }
      if (payload.kind && payload.kind !== 'special_attack') {
        this.broadcast(room, payload);
      }
      this.broadcast(room, { ...payload, kind: 'special_attack', pattern, hits });
      this.applyLifesteal(session, room, dealtTotal, now);

      if (isMultiAttack && profile.role === 'warrior') {
        for (const hit of hits) {
          const wild = room.wilds.get(hit.spawnId);
          if (!wild || wild.hp <= 0) continue;
          wild.tauntedBy = profile.id;
          wild.tauntUntil = now + 2500;
          wild.aggro = true;
          wild.targetId = profile.id;
          this.addThreat(wild, profile.id, 999_999);
        }
      } else if (isMultiAttack && profile.role === 'cleric') {
        this.healClericHalo(room, profile, dealtTotal, now);
      }

      const notices: string[] = [];
      let changed = false;
      for (const hit of hits) {
        const wild = room.wilds.get(hit.spawnId);
        if (!wild) continue;
        if (wild.hp <= 0) {
          this.onDungeonWildDefeated(room, wild);
          this.applyHuntRewards(session, wild, false, notices);
          room.wilds.delete(wild.id);
          this.broadcast(room, { type: 'wild:removed', spawnId: wild.id, reason: 'fainted' });
          changed = true;
        } else {
          this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(wild) });
        }
      }
      if (changed) {
        this.commitProfile(session);
        this.sendProfile(session);
        this.sendNotices(session, notices, 'good');
      }
    }

    if (effectsChanged) {
      this.sendEffects(session, now);
      this.pushPartyForPlayer(profile.id);
    }
    if (spentMana) {
      this.commitProfile(session);
      this.sendProfile(session);
    }
  }

  private computeTeleportLanding(
    profile: PlayerProfile,
    room: Room,
    dir: Direction,
    range: number,
  ): TilePos | null {
    const map = getMap(profile.mapId);
    const delta = deltaFor(dir);
    let landing: TilePos | null = null;
    for (let step = 1; step <= range; step++) {
      const x = profile.x + delta.x * step;
      const y = profile.y + delta.y * step;
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) break;
      if (!isWalkable(map, x, y)) continue;
      if (this.wildAt(room, x, y)) continue;
      if ([...room.sessions.values()].some((other) => other !== undefined && other.profile && other.profile.id !== profile.id && other.profile.x === x && other.profile.y === y)) continue;
      landing = { x, y };
    }
    return landing;
  }

  private findDownedAlly(room: Room, casterProfile: PlayerProfile): Session | null {
    for (const session of room.sessions.values()) {
      const profile = session.profile;
      if (!profile || !profile.downed) continue;
      if (profile.id === casterProfile.id) continue;
      return session;
    }
    return null;
  }

  /** Avanza los efectos activos del héroe: ticks de curación y caducidad. */
  private tickPlayerEffects(session: Session, room: Room, now: number): void {
    if (session.effects.length === 0) return;
    const profile = session.profile!;
    let changed = false;
    const remaining: ActiveEffectState[] = [];
    for (const effect of session.effects) {
      if (effect.kind === 'mana_regen') {
        let nextTick = effect.nextTickAt ?? now + 1000;
        while (nextTick <= effect.expiresAt && now >= nextTick) {
          nextTick += 1000;
          const gained = Math.min(profile.maxMana - profile.mana, Math.max(1, Math.round(effect.value)));
          if (gained > 0) {
            profile.mana += gained;
            this.commitProfile(session);
            this.sendProfile(session);
          }
        }
        effect.nextTickAt = nextTick;
        if (now >= effect.expiresAt && nextTick > effect.expiresAt) {
          changed = true;
          continue;
        }
        remaining.push(effect);
        continue;
      }
      if (effect.kind === 'heal_over_time') {
        const received = this.healingReceivedMultiplier(session, profile, now);
        const perTick = Math.max(1, Math.round(effect.value * received));
        let nextTick = effect.nextTickAt ?? now + 1000;
        while (nextTick <= effect.expiresAt && now >= nextTick) {
          nextTick += 1000;
          const healed = Math.min(perTick, profile.maxHp - profile.hp);
          if (healed > 0) {
            profile.hp += healed;
            for (const wild of room.wilds.values()) {
              if (!wild.aggro) continue;
              this.addThreat(wild, profile.id, healed * 0.5 * roleThreatMultiplier(profile.role));
            }
            const skill = getSkill(effect.skillId);
            this.broadcast(room, {
              type: 'ability:cast',
              playerId: profile.id,
              skillId: effect.skillId,
              kind: 'heal_over_time',
              heal: healed,
              tick: true,
              color: skill?.color,
            });
            this.commitProfile(session);
            this.sendProfile(session);
            this.pushPartyForPlayer(profile.id);
          }
        }
        effect.nextTickAt = nextTick;
        if (now >= effect.expiresAt && nextTick > effect.expiresAt) {
          changed = true;
          continue;
        }
        remaining.push(effect);
        continue;
      }
      if (now >= effect.expiresAt) {
        changed = true;
        continue;
      }
      remaining.push(effect);
    }
    if (changed) {
      session.effects = remaining;
      this.sendEffects(session, now);
    }
  }

  /* ---------------------------------- Tick: nodos, salvajes, habilidades, apariciones ---------------------------------- */

  public tick(now: number = Date.now()): void {
    if (this.closed) return;
    for (const room of [...this.rooms.values()]) {
      for (const node of room.nodes.values()) {
        if (!node.ready && node.respawnAt !== null && now >= node.respawnAt) {
          node.ready = true;
          node.respawnAt = null;
          this.broadcast(room, { type: 'node:updated', node: { ...node } });
        }
      }

      for (const wild of [...room.wilds.values()]) {
        if (!room.wilds.has(wild.id)) continue;
        this.tickWild(room, wild, now);
      }

      this.tickRoomPortal(room, now);
      this.tickSummons(room, now);

      for (const session of [...room.sessions.values()]) {
        if (!session.alive || !session.profile) continue;
        this.tickPlayerEffects(session, room, now);
        this.tickCompanionSkills(session, room, now);
      }

      if (room.key.startsWith('dungeon:')) {
        const run = this.dungeonRuns.get(room.key);
        if (run) this.tickDungeon(run, room, now);
      }

      const map = getMap(room.mapId);
      if (map.maxWild <= 0 || room.sessions.size === 0) continue;
      if (room.wilds.size >= map.maxWild || now < room.nextSpawnAt) continue;
      const wild = this.createWild(room, now);
      if (wild) {
        room.wilds.set(wild.id, wild);
        this.broadcast(room, { type: 'wild:spawned', wild: toWildSpawn(wild) });
      }
      room.nextSpawnAt = now + room.spawnIntervalMs;
    }
  }

  /** Aplica el daño periódico del veneno; devuelve true si el salvaje murió. */
  private tickWildPoison(room: Room, wild: WildEntity, now: number): boolean {
    if (!wild.poisoned) return false;
    const end = wild.poisonUntil ?? 0;
    let next = wild.poisonNextTickAt ?? now + 1000;
    const hits: AttackHit[] = [];
    while (wild.hp > 0 && next <= end && now >= next) {
      next += 1000;
      const damage = Math.max(1, wild.poisonDamage ?? 1);
      wild.hp = Math.max(0, wild.hp - damage);
      hits.push({ spawnId: wild.id, damage, hp: wild.hp, defeated: wild.hp <= 0 });
    }
    if (hits.length > 0) {
      this.broadcast(room, {
        type: 'ability:cast',
        playerId: wild.poisonSourceId ?? '',
        skillId: wild.poisonSkillId ?? 'ataque-multiple',
        kind: 'poison',
        hits,
        color: '#8ef08a',
      });
    }
    if (wild.hp <= 0) {
      const sourceSession = wild.poisonSourceId ? room.sessions.get(wild.poisonSourceId) : undefined;
      this.onDungeonWildDefeated(room, wild);
      room.wilds.delete(wild.id);
      this.broadcast(room, { type: 'wild:removed', spawnId: wild.id, reason: 'fainted' });
      if (sourceSession?.profile) {
        const notices: string[] = [];
        this.applyHuntRewards(sourceSession, wild, false, notices);
        this.commitProfile(sourceSession);
        this.sendProfile(sourceSession);
        this.sendNotices(sourceSession, notices, 'good');
      }
      return true;
    }
    wild.poisonNextTickAt = next;
    if (next > end) {
      wild.poisoned = false;
      wild.poisonUntil = 0;
      wild.poisonNextTickAt = 0;
      wild.poisonDamage = 0;
      wild.poisonSourceId = undefined;
      wild.poisonSkillId = undefined;
    }
    if (hits.length > 0 || !wild.poisoned) {
      this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(wild) });
    }
    return false;
  }

  private tickWild(room: Room, wild: WildEntity, now: number): void {
    if (this.tickWildPoison(room, wild, now)) return;
    if (wild.frozen) {
      if (now < (wild.frozenUntil ?? 0)) return;
      wild.frozen = false;
      wild.frozenUntil = 0;
      this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(wild) });
    }
    if (wild.dungeonRunId) {
      this.tickDungeonWild(room, wild, now);
      return;
    }
    const map = getMap(room.mapId);
    if (wild.aggro && map.friendlyWilds) {
      // En los mapas amistosos los salvajes nunca atacan ni persiguen.
      wild.aggro = false;
      wild.targetId = null;
      wild.nextAttackAt = 0;
      this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(wild) });
    }
    if (!wild.aggro) {
      if (now >= wild.expiresAt) {
        room.wilds.delete(wild.id);
        this.broadcast(room, { type: 'wild:removed', spawnId: wild.id, reason: 'expired' });
        return;
      }
      // Se enfada si el personaje entra en su radio de ataque (cuerpo a cuerpo o a distancia).
      if (!map.friendlyWilds) {
        const aggroRadius = Math.max(WILD_AGGRO_RADIUS, wildRangedAttackRange(wild.level));
        let nearest: Session | null = null;
        let best = aggroRadius + 1;
        for (const session of room.sessions.values()) {
          const p = session.profile;
          if (!p || p.downed || this.isStealthed(session, now)) continue;
          const dist = manhattan(p, wild);
          if (dist >= 1 && dist <= aggroRadius && dist < best) {
            best = dist;
            nearest = session;
          }
        }
        if (nearest && nearest.profile) {
          wild.aggro = true;
          wild.targetId = nearest.profile.id;
          wild.expiresAt = now + room.wildTtlMs;
          wild.nextMoveAt = now + WILD_AGGRO_MOVE_DELAY_MS;
          wild.nextAttackAt = now + WILD_AGGRO_ATTACK_WINDUP_MS;
          this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(wild) });
          return;
        }
      }
      // Deambula libremente por todo el mapa aunque nadie lo ataque.
      if (now >= wild.nextMoveAt) {
        wild.nextMoveAt = now + 850 + Math.floor(this.options.rng() * 1100);
        const step = this.chooseWanderStep(room, map, wild);
        if (step) {
          wild.x = step.x;
          wild.y = step.y;
          wild.dir = step.dir;
          this.broadcast(room, { type: 'wild:moved', spawnId: wild.id, x: wild.x, y: wild.y, dir: wild.dir });
        }
      }
      return;
    }

    const target = wild.targetId ? this.activeByPlayerId.get(wild.targetId) ?? null : null;
    const p = target?.profile ?? null;
    if (!target || !p || target.roomKey !== room.key || this.isStealthed(target, now)) {
      this.calmWild(room, wild, now);
      return;
    }
    const dist = manhattan(p, wild);
    if (dist > WILD_CALM_DISTANCE) {
      this.calmWild(room, wild, now);
      return;
    }
    if (dist === 1) {
      if (now >= wild.nextAttackAt) {
        wild.nextAttackAt = now + WILD_ATTACK_COOLDOWN_MS;
        this.wildAttackPlayer(target, room, wild, now);
      }
      return;
    }
    const rangedRange = wildRangedAttackRange(wild.level);
    if (rangedRange > 1 && dist <= rangedRange) {
      if (now >= wild.nextAttackAt) {
        wild.nextAttackAt = now + WILD_RANGED_COOLDOWN_MS;
        this.wildRangedAttackPlayer(target, room, wild, now);
      }
      return;
    }
    if (now < wild.nextMoveAt) return;
    wild.nextMoveAt = now + WILD_MOVE_COOLDOWN_MS;
    const step = this.chooseWildStep(room, getMap(room.mapId), wild, p);
    if (step) {
      wild.x = step.x;
      wild.y = step.y;
      wild.dir = step.dir;
      this.broadcast(room, { type: 'wild:moved', spawnId: wild.id, x: wild.x, y: wild.y, dir: wild.dir });
    }
  }

  private calmWild(room: Room, wild: WildEntity, now: number): void {
    wild.aggro = false;
    wild.targetId = null;
    wild.nextMoveAt = now + 600;
    wild.nextAttackAt = 0;
    wild.expiresAt = now + room.wildTtlMs;
    this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(wild) });
  }

  /** Paso aleatorio de un salvaje que deambula libremente sin estar enfadado. */
  private chooseWanderStep(
    room: Room,
    map: GameMapDef,
    wild: WildEntity,
  ): { x: number; y: number; dir: Direction } | null {
    const blocked = new Set<string>();
    for (const other of room.wilds.values()) {
      if (other.id !== wild.id) blocked.add(`${other.x},${other.y}`);
    }
    for (const session of room.sessions.values()) {
      const other = session.profile;
      if (other) blocked.add(`${other.x},${other.y}`);
    }
    const dirs: Direction[] = ['up', 'down', 'left', 'right'];
    const start = Math.floor(this.options.rng() * dirs.length) % dirs.length;
    for (let i = 0; i < dirs.length; i++) {
      const dir = dirs[(start + i) % dirs.length];
      const delta = deltaFor(dir);
      const nx = wild.x + delta.x;
      const ny = wild.y + delta.y;
      if (blocked.has(`${nx},${ny}`)) continue;
      if (!isWalkable(map, nx, ny)) continue;
      if (exitAt(map, nx, ny)) continue;
      return { x: nx, y: ny, dir };
    }
    return null;
  }

  private chooseWildStep(room: Room, map: GameMapDef, wild: WildEntity, target: TilePos): { x: number; y: number; dir: Direction } | null {
    const blocked = new Set<string>();
    for (const other of room.wilds.values()) {
      if (other.id !== wild.id) blocked.add(`${other.x},${other.y}`);
    }
    for (const session of room.sessions.values()) {
      const other = session.profile;
      if (other) blocked.add(`${other.x},${other.y}`);
    }
    const dir = nextChaseStep(map, { x: wild.x, y: wild.y }, { x: target.x, y: target.y }, blocked);
    if (!dir) return null;
    const delta = deltaFor(dir);
    return { x: wild.x + delta.x, y: wild.y + delta.y, dir };
  }

  private wildAttackPlayer(session: Session, room: Room, wild: WildEntity, now: number): void {
    const profile = session.profile!;
    this.broadcast(room, { type: 'wild:attacked', spawnId: wild.id, targetId: profile.id });
    const difficulty = difficultyForMap(room.mapId);
    const damage = wildAttackDamage(
      wild.speciesId,
      wild.level,
      profile.level,
      this.options.rng,
      difficulty.wildDamageMultiplier,
    );
    this.damagePlayerSession(session, room, damage, now, wild);
  }

  /** Ataque a distancia de salvajes de nivel alto: hechizo, orbe o proyectil de fuego. */
  private wildRangedAttackPlayer(session: Session, room: Room, wild: WildEntity, now: number): void {
    const profile = session.profile!;
    const guardian = this.pickProjectileGuardian(room, profile, wild);
    this.broadcast(room, {
      type: 'wild:attacked',
      spawnId: wild.id,
      targetId: guardian?.id ?? profile.id,
      ranged: true,
      projectile: wildProjectileKind(wild.speciesId),
      flightMs: wildProjectileFlightMs(wild.level),
    });
    const difficulty = difficultyForMap(room.mapId);
    const targetLevel = guardian?.level ?? profile.level;
    const damage = wildAttackDamage(
      wild.speciesId,
      wild.level,
      targetLevel,
      this.options.rng,
      difficulty.wildDamageMultiplier,
    );
    if (!guardian) {
      this.damagePlayerSession(session, room, damage, now, wild);
      return;
    }
    guardian.hp = Math.max(0, guardian.hp - damage);
    if (guardian.hp > 0) return;
    room.summons.delete(guardian.id);
    this.broadcast(room, { type: 'summon:removed', summonId: guardian.id, reason: 'defeated' });
    const creature = [...profile.team, ...profile.box].find((c) => c.id === guardian.creatureId);
    if (creature) creature.fallen = true;
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(
      session,
      `${guardian.name} cayó defendiéndote del proyectil. No podrá invocarse hasta que la revivas.`,
      'warn',
    );
  }

  private pickProjectileGuardian(room: Room, owner: PlayerProfile, wild: WildEntity): SummonEntity | null {
    let best: SummonEntity | null = null;
    let bestScore = Infinity;
    for (const summon of room.summons.values()) {
      if (summon.ownerId !== owner.id || summon.hp <= 0) continue;
      const toOwner = manhattan(summon, owner);
      const toWild = manhattan(summon, wild);
      let score: number | null = null;
      if (toOwner <= 2) score = toOwner;
      else if (toWild <= 1) score = 2 + toWild * 0.1;
      else {
        const lineDist = distanceToSegment(summon, wild, owner);
        if (lineDist <= 1.25) score = 3 + lineDist;
      }
      if (score !== null && score < bestScore) {
        bestScore = score;
        best = summon;
      }
    }
    return best;
  }

  /**
   * Aplica daño a un héroe: reducción por `damage_reduction`, escudo, broadcast
   * de `player:hurt` y, si llega a 0 HP, estado caído en mazmorra o derrota
   * normal en el mundo abierto.
   */
  private damagePlayerSession(
    session: Session,
    room: Room,
    rawDamage: number,
    now: number,
    attacker?: WildEntity,
  ): void {
    const profile = session.profile!;
    if (profile.admin && profile.adminGodMode) return;
    // Coloso: el Guerrero absorbe el daño destinado a un aliado cercano y lo recibe reducido.
    if (rawDamage > 0) {
      const guardian = this.findColossusGuardian(room, session, now);
      if (guardian) {
        this.damagePlayerSession(guardian, room, rawDamage, now, attacker);
        return;
      }
      if (this.activeEffectMax(session, 'colossus', now) > 0) {
        rawDamage = Math.max(1, Math.round(rawDamage * 0.3));
      }
    }
    const totals = passiveTotals(profile);
    // Evasión: pasiva + efecto temporal `evasion`. Un golpe esquivado no hace daño ni consume escudo.
    if (rawDamage > 0) {
      const evadeChance = Math.min(0.75, totals.evasion + this.activeEffectMax(session, 'evasion', now));
      if (evadeChance > 0 && this.options.rng() < evadeChance) {
        this.broadcast(room, {
          type: 'player:hurt',
          playerId: profile.id,
          damage: 0,
          absorbed: 0,
          hp: profile.hp,
          evaded: true,
        });
        return;
      }
    }
    let damage = Math.max(0, rawDamage);
    let absorbed = 0;
    const reduction = Math.min(
      0.85,
      totals.damageReduction + this.activeEffectMax(session, 'damage_reduction', now),
    );
    if (reduction > 0 && damage > 0) damage = Math.max(1, Math.round(damage * (1 - reduction)));
    const shield = this.activeShield(session, now);
    if (shield && damage > 0) {
      absorbed = Math.min(shield.value, damage);
      shield.value -= absorbed;
      damage -= absorbed;
      if (shield.value <= 0) session.effects = session.effects.filter((e) => e !== shield);
      this.sendEffects(session, now);
      this.pushPartyForPlayer(profile.id);
    }
    if (damage > 0) profile.hp = Math.max(0, profile.hp - damage);
    this.broadcast(room, {
      type: 'player:hurt',
      playerId: profile.id,
      damage,
      absorbed,
      hp: profile.hp,
    });
    // Espinas: refleja un porcentaje del daño realmente recibido al atacante cuerpo a cuerpo.
    if (attacker && damage > 0 && attacker.hp > 0) {
      const thornsBase = this.activeEffectMax(session, 'thorns', now);
      if (thornsBase > 0) {
        const pct = thornsBase * (1 + totals.thornsPower);
        const reflected = Math.max(1, Math.round(damage * pct));
        attacker.hp = Math.max(0, attacker.hp - reflected);
        attacker.aggro = true;
        attacker.targetId = profile.id;
        attacker.expiresAt = now + room.wildTtlMs;
        const hit: AttackHit = {
          spawnId: attacker.id,
          damage: reflected,
          hp: attacker.hp,
          defeated: attacker.hp <= 0,
        };
        this.broadcast(room, {
          type: 'ability:cast',
          playerId: profile.id,
          skillId: 'thorns',
          kind: 'thorns',
          hits: [hit],
          color: '#b98cff',
        });
        if (attacker.hp <= 0) {
          this.onDungeonWildDefeated(room, attacker);
          const notices: string[] = [];
          this.applyHuntRewards(session, attacker, false, notices);
          room.wilds.delete(attacker.id);
          this.broadcast(room, { type: 'wild:removed', spawnId: attacker.id, reason: 'fainted' });
          this.commitProfile(session);
          this.sendProfile(session);
          this.sendNotices(session, notices, 'good');
        } else {
          this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(attacker) });
        }
      }
    }
    if (profile.hp <= 0) {
      if (this.runOf(profile.id)) {
        this.handleDowned(session, now);
      } else {
        this.defeatPlayer(session);
      }
      return;
    }
    if (damage > 0 || absorbed > 0) {
      this.commitProfile(session);
      this.sendProfile(session);
      this.pushPartyForPlayer(profile.id);
    }
  }

  private handleDowned(session: Session, now: number): void {
    const profile = session.profile!;
    const lost = applyDeathXpPenalty(profile);
    profile.downed = true;
    profile.hp = 0;
    this.clearEffects(session);
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendEffects(session, now);
    this.pushPartyForPlayer(profile.id);
    this.sendNotice(
      session,
      `Has caído en la defensa. Pierdes ${lost} XP; espera a que te resuciten o al final de la incursión.`,
      'warn',
    );
    const room = this.currentRoom(session);
    const run = room ? this.dungeonRuns.get(room.key) : null;
    if (run) {
      const alive = [...room!.sessions.values()].filter((s) => s.profile && !s.profile.downed);
      if (alive.length === 0) this.endDungeonRun(run, 'defeat');
    }
  }

  /* ---------------------------------- IA de mazmorra ---------------------------------- */

  private pickDungeonTarget(room: Room, wild: WildEntity, now: number): Session | null {
    if (wild.tauntedBy) {
      if ((wild.tauntUntil ?? 0) > now) {
        const session = room.sessions.get(wild.tauntedBy);
        const profile = session?.profile;
        if (session && profile && !profile.downed && !this.isStealthed(session, now)) return session;
      }
      wild.tauntedBy = null;
      wild.tauntUntil = 0;
    }
    if (wild.threat) {
      let best: Session | null = null;
      let bestThreat = 0;
      for (const [playerId, threat] of wild.threat) {
        const session = room.sessions.get(playerId);
        const profile = session?.profile;
        if (!session || !profile || profile.downed) continue;
        if (this.isStealthed(session, now)) continue;
        if (threat > bestThreat) {
          best = session;
          bestThreat = threat;
        }
      }
      if (best) return best;
    }
    return null;
  }

  private tickDungeonWild(room: Room, wild: WildEntity, now: number): void {
    const run = this.dungeonRuns.get(wild.dungeonRunId ? `dungeon:${wild.dungeonRunId}` : '');
    if (!run || run.phase !== 'active') return;
    const bossDef = wild.bossDef ?? this.currentFloorBoss(run);
    const isBoss = Boolean(wild.isBoss);

    // Fase de furia del jefe final: al bajar del umbral llama refuerzos y acelera sus ataques.
    if (isBoss && !run.enragedBossIds.has(wild.id)) {
      const threshold = bossDef.enrageAt;
      if (threshold !== undefined && wild.hp > 0 && wild.hp / wild.maxHp <= threshold) {
        run.enragedBossIds.add(wild.id);
        this.broadcast(room, {
          type: 'notice',
          message: `¡${bossDef.name} se enfurece y llama refuerzos!`,
          tone: 'warn',
        });
        if (bossDef.enrageAdds) {
          let index = 0;
          for (const enemy of bossDef.enrageAdds) {
            const count = scaledEnemyCount(enemy.count, run.scaling.enemyCountMultiplier);
            for (let i = 0; i < count; i++) {
              const point = run.def.spawnPoints[index % run.def.spawnPoints.length];
              index += 1;
              this.spawnDungeonWild(run, room, enemy.speciesId, run.scaling.enemyLevel, point, now);
            }
          }
        }
      }
    }
    const enraged = isBoss && run.enragedBossIds.has(wild.id);

    // Pulso de área del jefe (más fuerte y frecuente cuando está enfurecido).
    if (isBoss && now >= (wild.nextPulseAt ?? now + (bossDef.pulseIntervalMs ?? 9000))) {
      const baseInterval = bossDef.pulseIntervalMs ?? 9000;
      wild.nextPulseAt = now + Math.max(2500, Math.round(baseInterval * (enraged ? 0.6 : 1)));
      const pulse = Math.max(
        5,
        Math.round(
          (6 + wild.level * 1.1) *
            (wild.damageMultiplier ?? 1) *
            (bossDef.pulseMultiplier ?? 1) *
            (enraged ? 1.2 : 1),
        ),
      );
      for (const session of [...room.sessions.values()]) {
        const profile = session.profile;
        if (!profile || profile.downed) continue;
        if (this.isStealthed(session, now)) continue;
        this.broadcast(room, { type: 'wild:attacked', spawnId: wild.id, targetId: profile.id });
        this.damagePlayerSession(session, room, pulse, now);
      }
      if (run.phase !== 'active') return;
    }

    // Algunos jefes invocan refuerzos periódicamente (ataque distinto al pulso).
    if (
      isBoss &&
      bossDef.summonIntervalMs &&
      bossDef.summonAdds &&
      bossDef.summonAdds.length > 0 &&
      now >= (wild.nextSummonAt ?? now + bossDef.summonIntervalMs)
    ) {
      wild.nextSummonAt = now + bossDef.summonIntervalMs;
      let addIndex = room.wilds.size;
      for (const enemy of bossDef.summonAdds) {
        const count = scaledEnemyCount(enemy.count, run.scaling.enemyCountMultiplier);
        for (let i = 0; i < count; i++) {
          const point = run.def.spawnPoints[addIndex % run.def.spawnPoints.length];
          addIndex += 1;
          this.spawnDungeonWild(run, room, enemy.speciesId, run.scaling.enemyLevel, point, now);
        }
      }
      this.broadcast(room, {
        type: 'notice',
        message: `¡${bossDef.name} invoca refuerzos!`,
        tone: 'warn',
      });
    }

    let target = this.pickDungeonTarget(room, wild, now);
    if (!target && wild.isBoss) {
      // El jefe persigue al héroe vivo más cercano aunque no haya amenaza.
      let bestDist = Infinity;
      for (const session of room.sessions.values()) {
        const profile = session.profile;
        if (!profile || profile.downed) continue;
        if (this.isStealthed(session, now)) continue;
        const dist = manhattan(profile, wild);
        if (dist < bestDist) {
          bestDist = dist;
          target = session;
        }
      }
    }

    if (target?.profile) {
      const profile = target.profile;
      const dist = manhattan(profile, wild);
      if (dist === 1) {
        if (now >= wild.nextAttackAt) {
          wild.nextAttackAt = now + (enraged ? 900 : WILD_ATTACK_COOLDOWN_MS);
          this.wildAttackPlayer(target, room, wild, now);
        }
        return;
      }
      const rangedRange = wildRangedAttackRange(wild.level);
      if (rangedRange > 1 && dist <= rangedRange) {
        if (now >= wild.nextAttackAt) {
          wild.nextAttackAt = now + (enraged ? 1100 : WILD_RANGED_COOLDOWN_MS);
          this.wildRangedAttackPlayer(target, room, wild, now);
        }
        return;
      }
      if (now < wild.nextMoveAt) return;
      wild.nextMoveAt = now + WILD_MOVE_COOLDOWN_MS;
      const step = this.chooseWildStep(room, getMap(room.mapId), wild, profile);
      if (step) {
        wild.x = step.x;
        wild.y = step.y;
        wild.dir = step.dir;
        this.broadcast(room, { type: 'wild:moved', spawnId: wild.id, x: wild.x, y: wild.y, dir: wild.dir });
      }
      return;
    }

    // Sin amenaza: marchan hacia el altar y lo golpean.
    const altarPos = { x: run.def.altar.x, y: run.def.altar.y };
    if (manhattan(altarPos, wild) === 1) {
      if (now >= wild.nextAttackAt) {
        wild.nextAttackAt = now + (enraged ? 800 : WILD_ATTACK_COOLDOWN_MS);
        const damage = Math.max(
          3,
          Math.round((4 + wild.level * 1.15) * (wild.damageMultiplier ?? 1) * (enraged ? 1.35 : 1)),
        );
        const altarBefore = run.altarHp;
        run.altarHp = Math.max(0, run.altarHp - damage);
        this.broadcast(room, { type: 'wild:attacked', spawnId: wild.id, targetId: 'altar' });
        if (altarBefore > 0 && run.altarHp <= 0) {
          this.broadcast(room, {
            type: 'notice',
            message: '¡El altar se ha roto! La incursión continúa hasta que caiga todo el grupo.',
            tone: 'warn',
          });
        }
        this.sendDungeonState(room, run);
      }
      return;
    }
    if (now < wild.nextMoveAt) return;
    wild.nextMoveAt = now + WILD_MOVE_COOLDOWN_MS;
    const step = this.chooseWildStep(room, getMap(room.mapId), wild, altarPos);
    if (step) {
      wild.x = step.x;
      wild.y = step.y;
      wild.dir = step.dir;
      this.broadcast(room, { type: 'wild:moved', spawnId: wild.id, x: wild.x, y: wild.y, dir: wild.dir });
    }
  }


  /* ------------------------------ Pruebas de capacidad ------------------------------ */

  private isStealthed(session: Session, now: number): boolean {
    return this.activeEffectMax(session, 'stealth', now) > 0;
  }

  private breakStealth(session: Session, now: number): void {
    if (!session.effects.some((e) => e.kind === 'stealth' && e.expiresAt > now)) return;
    session.effects = session.effects.filter((e) => e.kind !== 'stealth');
    this.sendEffects(session, now);
    if (session.profile) this.pushPartyForPlayer(session.profile.id);
  }

  private findColossusGuardian(room: Room, target: Session, now: number): Session | null {
    const targetProfile = target.profile;
    if (!targetProfile) return null;
    let best: Session | null = null;
    let bestDist = Infinity;
    for (const other of room.sessions.values()) {
      if (other === target) continue;
      const profile = other.profile;
      if (!profile || profile.downed) continue;
      if (this.activeEffectMax(other, 'colossus', now) <= 0) continue;
      const dist = Math.abs(profile.x - targetProfile.x) + Math.abs(profile.y - targetProfile.y);
      if (dist > 4) continue;
      if (dist < bestDist) {
        bestDist = dist;
        best = other;
      }
    }
    return best;
  }

  private setupDungeonChallenge(run: DungeonRun, map: GameMapDef, floor: number, now: number): void {
    const kind = run.challengeKind;
    if (kind === 'asedio' || kind === 'exploracion') return;
    const blocked = new Set<string>([
      `${run.portal.x},${run.portal.y}`,
      `${map.spawn.x},${map.spawn.y}`,
      `${run.def.altar.x},${run.def.altar.y}`,
    ]);
    for (const rune of run.portalRunes) blocked.add(`${rune.x},${rune.y}`);
    const sanctum = Object.values(ARENA_META).find((meta) => meta.mapId === map.id)?.sanctum;
    const seals: DungeonRun['seals'] = [];
    const addSeal = (capability: DungeonCapability, pos: TilePos | null): void => {
      if (!pos) return;
      if (seals.some((entry) => entry.x === pos.x && entry.y === pos.y)) return;
      blocked.add(`${pos.x},${pos.y}`);
      seals.push({ id: `sello-${capability}-${seals.length + 1}`, x: pos.x, y: pos.y, capability, done: false });
    };
    if (kind === 'salas') {
      addSeal('traslacion', sanctum ?? this.pickChallengeSealTile(map, blocked, 4));
      for (const capability of ['fuerza', 'sigilo', 'precision'] as const) {
        addSeal(capability, this.pickChallengeSealTile(map, blocked, 4));
      }
    } else if (kind === 'traslacion') {
      addSeal('traslacion', sanctum ?? this.pickChallengeSealTile(map, blocked, 5));
    } else if (kind === 'precision') {
      addSeal('precision', this.pickChallengeSealTile(map, blocked, 4));
      addSeal('precision', this.pickChallengeSealTile(map, blocked, 5));
    } else {
      const capability = challengeCapability(kind);
      if (capability) addSeal(capability, this.pickChallengeSealTile(map, blocked, 3));
    }
    run.seals = seals;
    run.challengeDone = seals.length === 0;
    run.nextPulseAt = kind === 'sigilo' || kind === 'fuerza' ? now + 5000 : Infinity;
    void floor;
  }

  private pickChallengeSealTile(map: GameMapDef, blocked: Set<string>, minDist: number): TilePos | null {
    const start = map.spawn;
    const seen = new Set<string>([`${start.x},${start.y}`]);
    const queue: TilePos[] = [{ x: start.x, y: start.y }];
    const candidates: TilePos[] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const dist = Math.abs(cur.x - start.x) + Math.abs(cur.y - start.y);
      if (dist >= minDist && !blocked.has(`${cur.x},${cur.y}`) && isWalkable(map, cur.x, cur.y)) {
        candidates.push(cur);
      }
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ] as const) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        const key = `${nx},${ny}`;
        if (seen.has(key) || !isWalkable(map, nx, ny) || exitAt(map, nx, ny)) continue;
        seen.add(key);
        queue.push({ x: nx, y: ny });
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort(
      (a, b) =>
        Math.abs(b.x - start.x) + Math.abs(b.y - start.y) - (Math.abs(a.x - start.x) + Math.abs(a.y - start.y)),
    );
    const pool = candidates.slice(0, Math.max(1, Math.ceil(candidates.length * 0.45)));
    return pool[Math.floor(this.options.rng() * pool.length) % pool.length] ?? null;
  }

  private salasSpawnSpots(map: GameMapDef, seal: DungeonRun['seals'][number]): TilePos[] {
    const spots: TilePos[] = [];
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (x === seal.x && y === seal.y) continue;
        if (!isWalkable(map, x, y) || exitAt(map, x, y)) continue;
        const dist = Math.abs(x - seal.x) + Math.abs(y - seal.y);
        if (dist >= 1 && dist <= 3) spots.push({ x, y });
      }
    }
    spots.sort((a, b) => {
      const da = Math.abs(a.x - seal.x) + Math.abs(a.y - seal.y);
      const db = Math.abs(b.x - seal.x) + Math.abs(b.y - seal.y);
      return da - db || a.y - b.y || a.x - b.x;
    });
    return spots;
  }

  private checkDungeonSealsAt(session: Session, room: Room, now: number, viaTeleport: boolean): void {
    if (!room.key.startsWith('dungeon:')) return;
    const run = this.dungeonRuns.get(room.key);
    const profile = session.profile;
    if (!run || run.phase !== 'active' || !profile) return;
    if (run.challengeKind === 'asedio' || run.challengeKind === 'exploracion') return;
    const seal = run.seals.find((entry) => !entry.done && entry.x === profile.x && entry.y === profile.y);
    if (!seal) return;
    const capability = seal.capability;
    let ok = false;
    if (capability === 'sigilo') ok = this.isStealthed(session, now);
    else if (capability === 'fuerza') ok = this.activeEffectMax(session, 'colossus', now) > 0;
    else if (capability === 'traslacion') ok = viaTeleport && capabilityForRole(profile.role) === 'traslacion';
    if (!ok) {
      if (capability === 'sigilo') {
        this.sendNotice(session, 'Necesitas Sigilo activo para activar este sello.', 'warn');
      } else if (capability === 'fuerza') {
        this.sendNotice(session, 'Necesitas Coloso activo para activar este sello.', 'warn');
      } else if (capability === 'traslacion') {
        this.sendNotice(session, 'Solo Traslación puede activar este sello desde la cámara.', 'warn');
      }
      return;
    }
    this.activateDungeonSeal(run, room, seal, profile, now);
  }

  private activateDungeonSeal(
    run: DungeonRun,
    room: Room,
    seal: DungeonRun['seals'][number],
    profile: PlayerProfile,
    now: number,
  ): void {
    if (seal.done) return;
    seal.done = true;
    this.broadcast(room, {
      type: 'notice',
      message: `${profile.name} activó el sello de ${CAPABILITY_INFO[seal.capability].label}.`,
      tone: 'info',
    });
    if (run.seals.every((entry) => entry.done)) {
      run.challengeDone = true;
      run.nextPulseAt = Infinity;
      run.discoveries += 1;
      this.broadcast(room, {
        type: 'notice',
        message: `¡${CHALLENGE_INFO[run.challengeKind].title} completada! El portal se ha desbloqueado.`,
        tone: 'good',
      });
      if (run.challengeKind !== 'asedio' && !run.portalOpen && room.wilds.size === 0) {
        this.openDungeonPortal(run, room);
      }
    }
    this.sendDungeonState(room, run);
    void now;
  }

  private findPrecisionSeal(
    run: DungeonRun | null,
    profile: { x: number; y: number },
    dir: Direction,
    range: number,
  ): DungeonRun['seals'][number] | null {
    if (!run) return null;
    const delta = deltaFor(dir);
    for (let step = 1; step <= range; step++) {
      const x = profile.x + delta.x * step;
      const y = profile.y + delta.y * step;
      const seal = run.seals.find(
        (entry) => !entry.done && entry.capability === 'precision' && entry.x === x && entry.y === y,
      );
      if (seal) return seal;
    }
    return null;
  }

  private openDungeonPortal(run: DungeonRun, room: Room): void {
    if (run.portalOpen) return;
    run.portalOpen = true;
    run.portalWaitingCount = 0;
    this.sendDungeonState(room, run);
    this.broadcast(room, {
      type: 'notice',
      message:
        run.floorIndex >= run.totalFloors
          ? 'La salida de la mazmorra se ha abierto. Todo el grupo debe pisar una runa del portal a la vez.'
          : `La puerta al Nivel ${run.floorIndex + 1} se ha abierto. Todo el grupo debe pisar una runa del portal a la vez.`,
      tone: 'good',
    });
  }

  private tickDungeonSpecialFloor(run: DungeonRun, room: Room, now: number, alive: Session[]): void {
    if (run.challengeKind === 'exploracion') {
      if (room.wilds.size > 0) return;
      if (!run.puzzleSolved || !run.rocksSolved || !run.pathSolved) return;
      this.openDungeonPortal(run, room);
      return;
    }
    if (!run.challengeDone) {
      if ((run.challengeKind === 'sigilo' || run.challengeKind === 'fuerza') && now >= run.nextPulseAt) {
        run.nextPulseAt = now + 5000;
        if (run.challengeKind === 'sigilo') {
          const seal = run.seals.find((entry) => entry.capability === 'sigilo');
          if (seal) {
            this.broadcast(room, {
              type: 'notice',
              message: 'El centinela emite un pulso de luz: sólo el sigilo evita su golpe.',
              tone: 'warn',
            });
            for (const session of alive) {
              const profile = session.profile;
              if (!profile || profile.downed || this.isStealthed(session, now)) continue;
              if (Math.abs(profile.x - seal.x) + Math.abs(profile.y - seal.y) > 5) continue;
              this.damagePlayerSession(session, room, Math.max(50, Math.round(profile.maxHp * 2.5)), now);
            }
          }
        } else {
          this.broadcast(room, {
            type: 'notice',
            message: '¡La estatua golpea el suelo! Coloso debe absorber la embestida.',
            tone: 'warn',
          });
          for (const session of [...alive]) {
            if (run.phase !== 'active') break;
            const profile = session.profile;
            if (!profile || profile.downed) continue;
            this.damagePlayerSession(session, room, Math.max(50, Math.round(profile.maxHp * 2.5)), now);
          }
        }
        if (run.phase === 'active') this.sendDungeonState(room, run);
      }
      return;
    }
    if (!run.portalOpen && room.wilds.size === 0) this.openDungeonPortal(run, room);
  }

  private tickDungeon(run: DungeonRun, room: Room, now: number): void {
    if (run.phase !== 'active') return;

    // Límite de tiempo.
    if (now - run.startedAt > run.def.timeLimitMs) {
      this.broadcast(room, {
        type: 'notice',
        message: 'Se agotó el tiempo de la incursión.',
        tone: 'warn',
      });
      this.endDungeonRun(run, 'defeat');
      return;
    }
    const alive = [...room.sessions.values()].filter((s) => s.profile && !s.profile.downed);
    if (alive.length === 0) {
      this.endDungeonRun(run, 'defeat');
      return;
    }

    if (run.portalOpen) {
      this.tickDungeonPortal(run, room, alive);
      return;
    }

    if (run.challengeKind !== 'asedio') {
      this.tickDungeonSpecialFloor(run, room, now, alive);
      return;
    }

    const ranges = this.dungeonFloorRanges(run.def);
    const range = ranges[run.floorIndex - 1] ?? ranges[ranges.length - 1]!;
    const floorWaveTotal = range.end - range.start;
    const meta = this.dungeonPuzzleMeta(run.puzzleMode);

    // Oleadas del nivel actual.
    if (run.nextWaveAt !== Infinity && now >= run.nextWaveAt) {
      if (run.wavesSpawnedOnFloor < floorWaveTotal) {
        const waveIndex = range.start + run.wavesSpawnedOnFloor;
        run.wavesSpawnedOnFloor += 1;
        run.waveIndex = waveIndex + 1;
        this.spawnDungeonWave(run, room, now, waveIndex);
        run.nextWaveAt = Infinity;
        this.sendDungeonState(room, run);
        this.broadcast(room, {
          type: 'notice',
          message: `¡Nivel ${run.floorIndex}/${run.totalFloors} · Oleada ${run.wavesSpawnedOnFloor}/${floorWaveTotal}!`,
          tone: 'warn',
        });
        if (run.wavesSpawnedOnFloor >= floorWaveTotal && !run.puzzleSolved) {
          this.broadcast(room, {
            type: 'notice',
            message: `${meta.title}: ${meta.hint}`,
            tone: 'info',
          });
        }
      } else if (!run.bossSpawned) {
        const bosses = this.currentFloorBosses(run);
        const bossNames = bosses.map((boss) => boss.name).join(' y ');
        if (!run.puzzleSolved) {
          run.nextWaveAt = Infinity;
          this.sendDungeonState(room, run);
          this.broadcast(room, {
            type: 'notice',
            message: `¡${bossNames} está sellado! ${meta.hint}`,
            tone: 'warn',
          });
        } else {
          run.bossSpawned = true;
          run.nextWaveAt = Infinity;
          this.spawnDungeonBoss(run, room, now);
          this.sendDungeonState(room, run);
          this.broadcast(room, {
            type: 'notice',
            message: bosses.length > 1 ? `¡${bossNames} han llegado a la vez!` : `¡${bossNames} ha llegado!`,
            tone: 'warn',
          });
        }
      }
    }

    // Sala limpia: siguiente oleada, jefe o portal.
    if (room.wilds.size === 0 && run.nextWaveAt === Infinity) {
      if (run.bossSpawned) {
        if (run.floorIndex >= run.totalFloors) {
          this.endDungeonRun(run, 'victory');
          return;
        }
        if (!run.rocksSolved || !run.pathSolved) {
          if (!run.portalBlockedNotified) {
            run.portalBlockedNotified = true;
            const pending: string[] = [];
            if (!run.rocksSolved) pending.push('empujad las rocas hasta las placas');
            if (!run.pathSolved) pending.push('conectad las piezas del sendero pisándolas para girarlas');
            this.sendDungeonState(room, run);
            this.broadcast(room, {
              type: 'notice',
              message: `El portal sigue bloqueado: ${pending.join(' y ')}.`,
              tone: 'warn',
            });
          }
          return;
        }
        run.portalOpen = true;
        run.portalWaitingCount = 0;
        this.sendDungeonState(room, run);
        this.broadcast(room, {
          type: 'notice',
          message: `La puerta al Nivel ${run.floorIndex + 1} se ha abierto. Todo el grupo debe pisar una runa del portal a la vez.`,
          tone: 'good',
        });
        return;
      }
      const ambush = run.events.find((event) => event.kind === 'emboscada' && !event.done);
      if (ambush && run.wavesSpawnedOnFloor >= 1) {
        ambush.done = true;
        run.discoveries += 1;
        const sourceWave =
          run.def.waves[range.start + Math.max(0, run.wavesSpawnedOnFloor - 1)] ?? run.def.waves[range.start];
        if (sourceWave) {
          let index = 0;
          for (const enemy of sourceWave.enemies) {
            const count = Math.max(
              1,
              Math.round(scaledEnemyCount(enemy.count, run.scaling.enemyCountMultiplier) * 0.4),
            );
            for (let i = 0; i < count; i++) {
              const point = run.def.spawnPoints[index % run.def.spawnPoints.length]!;
              index += 1;
              this.spawnDungeonWild(run, room, enemy.speciesId, run.scaling.enemyLevel, point, now);
            }
          }
        }
        this.sendDungeonState(room, run);
        this.broadcast(room, {
          type: 'notice',
          message: `¡Emboscada! ${ambush.description}`,
          tone: 'warn',
        });
        return;
      }
      if (run.wavesSpawnedOnFloor >= floorWaveTotal) {
        if (!run.puzzleSolved) return;
        run.nextWaveAt = now + Math.min(1800, run.def.waveDelayMs);
        this.sendDungeonState(room, run);
        return;
      }
      if (run.wavesSpawnedOnFloor >= 1) {
        run.nextWaveAt = now + run.def.waveDelayMs;
        this.sendDungeonState(room, run);
      }
    }
  }

  private tickDungeonPortal(run: DungeonRun, room: Room, alive: Session[]): void {
    const runeIndex = new Map<string, number>();
    run.portalRunes.forEach((rune, index) => runeIndex.set(`${rune.x},${rune.y}`, index));
    const onRunes = alive.filter((session) => {
      const profile = session.profile;
      return profile ? runeIndex.has(`${profile.x},${profile.y}`) : false;
    });
    const distinctRunes = new Set<number>();
    for (const session of onRunes) {
      const profile = session.profile!;
      const index = runeIndex.get(`${profile.x},${profile.y}`);
      if (index !== undefined) distinctRunes.add(index);
    }
    const waiting = distinctRunes.size;
    const required = this.portalRequiredPlayers(run, room);
    if (waiting !== run.portalWaitingCount) {
      const previous = run.portalWaitingCount;
      run.portalWaitingCount = waiting;
      this.sendDungeonState(room, run);
      if (waiting > previous) {
        this.broadcast(room, {
          type: 'notice',
          message: `Panel del portal ocupado (${waiting}/${required}).`,
          tone: 'info',
        });
      }
    }
    if (required > 0 && waiting >= required) {
      this.advanceDungeonFloor(run, room);
    }
  }

  private advanceDungeonFloor(run: DungeonRun, room: Room): void {
    if (run.floorIndex >= run.totalFloors) return;
    const now = Date.now();
    for (const [summonId, summon] of [...room.summons.entries()]) {
      room.summons.delete(summonId);
      this.broadcast(room, { type: 'summon:removed', summonId, reason: 'run-ended' });
    }
    room.wilds.clear();
    run.wavesSpawnedOnFloor = 0;
    run.bossSpawned = false;
    run.bossSpawnId = null;
    run.bossSpawnIds = [];
    run.enragedBossIds.clear();
    run.nextWaveAt = now + run.def.waveDelayMs;
    const arenaMap = getMap(room.mapId);
    this.setupDungeonFloor(run, arenaMap, run.floorIndex + 1);

    const offsets: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ];
    const base = arenaMap.spawn;
    const placed: TilePos[] = [];
    for (const session of room.sessions.values()) {
      const profile = session.profile;
      if (!profile) continue;
      let spot: TilePos = { x: base.x, y: base.y };
      if (run.challengeKind === 'salas') {
        const seal = run.seals.find((entry) => entry.capability === capabilityForRole(profile.role));
        const zones = seal ? this.salasSpawnSpots(arenaMap, seal) : [];
        spot = zones.find((p) => !placed.some((q) => q.x === p.x && q.y === p.y)) ?? spot;
      } else {
        for (const [dx, dy] of offsets) {
          const candidate = { x: base.x + dx, y: base.y + dy };
          if (!isWalkable(arenaMap, candidate.x, candidate.y)) continue;
          if (placed.some((p) => p.x === candidate.x && p.y === candidate.y)) continue;
          spot = candidate;
          break;
        }
      }
      placed.push(spot);
      profile.x = spot.x;
      profile.y = spot.y;
      profile.dir = 'up';
    }
    for (const session of room.sessions.values()) {
      const profile = session.profile;
      if (!profile) continue;
      this.sendProfile(session);
      this.send(session, {
        type: 'map:changed',
        room: this.roomSnapshot(room, profile.id),
        serverTime: now,
      });
    }
    this.sendDungeonState(room, run);
    const floorInfo =
      run.challengeKind === 'asedio'
        ? this.dungeonPuzzleMeta(run.puzzleMode)
        : CHALLENGE_INFO[run.challengeKind];
    this.broadcast(room, {
      type: 'notice',
      message: `¡Descendéis al Nivel ${run.floorIndex}/${run.totalFloors}! ${floorInfo.title}: ${floorInfo.hint}`,
      tone: 'good',
    });
  }

  private spawnDungeonWild(
    run: DungeonRun,
    room: Room,
    speciesId: WildEntity['speciesId'],
    level: number,
    point: TilePos,
    now: number,
    options: { boss?: boolean; hpMultiplier?: number; damageMultiplier?: number; bossDef?: DungeonBossDef } = {},
  ): WildEntity {
    const maxHp = Math.max(
      1,
      Math.round(wildMaxHp(speciesId, level) * run.scaling.enemyHpMultiplier * (options.hpMultiplier ?? 1)),
    );
    const bossDef = options.bossDef;
    const wild: WildEntity = {
      id: randomUUID(),
      speciesId,
      level,
      x: point.x,
      y: point.y,
      hp: maxHp,
      maxHp,
      aggro: true,
      dir: 'right',
      targetId: null,
      nextMoveAt: now + 400,
      nextAttackAt: now + 900,
      expiresAt: Infinity,
      threat: new Map(),
      tauntedBy: null,
      tauntUntil: 0,
      damageMultiplier: run.scaling.enemyDamageMultiplier * (options.damageMultiplier ?? 1),
      dungeonRunId: run.id,
      isBoss: options.boss ?? false,
      nextPulseAt: now + (bossDef?.pulseIntervalMs ?? 9000),
      ...(bossDef ? { bossDef } : {}),
      ...(bossDef?.summonIntervalMs ? { nextSummonAt: now + bossDef.summonIntervalMs } : {}),
    };
    room.wilds.set(wild.id, wild);
    this.broadcast(room, { type: 'wild:spawned', wild: toWildSpawn(wild) });
    return wild;
  }

  private spawnDungeonWave(run: DungeonRun, room: Room, now: number, waveIndex: number): void {
    const wave = run.def.waves[waveIndex];
    if (!wave) return;
    const spawnPoints = run.def.spawnPoints;
    let index = 0;
    for (const enemy of wave.enemies) {
      const count = scaledEnemyCount(enemy.count, run.scaling.enemyCountMultiplier);
      for (let i = 0; i < count; i++) {
        const point = spawnPoints[index % spawnPoints.length];
        index += 1;
        this.spawnDungeonWild(run, room, enemy.speciesId, run.scaling.enemyLevel, point, now);
      }
    }
  }

  private spawnDungeonBoss(run: DungeonRun, room: Room, now: number): void {
    const bosses = this.currentFloorBosses(run);
    const ids: string[] = [];
    bosses.forEach((boss, index) => {
      const point = run.def.spawnPoints[(index * 3) % run.def.spawnPoints.length]!;
      const wild = this.spawnDungeonWild(
        run,
        room,
        boss.speciesId,
        Math.max(boss.level, run.scaling.enemyLevel),
        point,
        now,
        {
          boss: true,
          hpMultiplier: boss.hpMultiplier ?? 8,
          damageMultiplier: boss.damageMultiplier ?? 1.5,
          bossDef: boss,
        },
      );
      ids.push(wild.id);
    });
    run.bossSpawnIds = ids;
    run.bossSpawnId = ids[0] ?? null;
    run.enragedBossIds.clear();
  }

  private endDungeonRun(run: DungeonRun, outcome: DungeonOutcome): void {
    if (run.phase !== 'active') return;
    run.phase = outcome === 'victory' ? 'victory' : 'defeat';
    const now = Date.now();
    const room = this.rooms.get(run.roomKey);
    if (room) this.sendDungeonState(room, run);
    const memberSessions = room ? [...room.sessions.values()] : [];
    for (const session of memberSessions) {
      const profile = session.profile;
      if (!profile) continue;
      const firstClearInfo = outcome === 'victory' ? this.db.recordDungeonClear(profile.id, run.def.id, now) : null;
      let money = 0;
      let essences = 0;
      let animabolas = 0;
      const synergyMult = 1 + run.synergyBonus;
      if (outcome === 'victory') {
        money = Math.round((run.def.rewards.money + (firstClearInfo?.firstClear ? run.def.firstClearBonus.money : 0)) * synergyMult);
        essences = Math.round((run.def.rewards.essences + (firstClearInfo?.firstClear ? run.def.firstClearBonus.essences : 0)) * synergyMult);
        animabolas = Math.round((run.def.rewards.animabolas + (firstClearInfo?.firstClear ? run.def.firstClearBonus.animabolas : 0)) * synergyMult);
        profile.money += money;
        profile.essences += essences;
        profile.animabolas += animabolas;
      }
      const notices: string[] = [];
      if (outcome === 'victory') this.grantPlayerXp(session, Math.round(run.def.rewards.xp * synergyMult), notices);
      this.removeSummonsOfOwner(room!, profile.id, 'run-ended');
      this.clearEffects(session);
      if (profile.downed) {
        profile.downed = false;
        profile.hp = Math.max(1, Math.round(profile.maxHp * 0.5));
      }
      this.commitProfile(session);
      this.sendProfile(session);
      if (notices.length > 0) this.sendNotices(session, notices, 'good');
      const summary: DungeonResultSummary = {
        dungeonId: run.def.id,
        name: run.def.name,
        outcome,
        wavesCleared: run.waveIndex,
        totalWaves: run.def.waves.length,
        floorsCleared: run.floorIndex,
        discoveries: run.discoveries,
        synergyBonus: run.synergyBonus,
        kills: run.kills,
        xpLost: 0,
        xpGained: outcome === 'victory' ? Math.round(run.def.rewards.xp * synergyMult * this.partyMultiplierFor(profile)) : 0,
        money,
        essences,
        animabolas,
        firstClear: firstClearInfo?.firstClear ?? false,
        altarRatio: run.altarMaxHp > 0 ? run.altarHp / run.altarMaxHp : 0,
        puzzleSolved: run.puzzleSolved,
        durationMs: now - run.startedAt,
      };
      this.send(session, { type: 'dungeon:result', result: summary });
      const ret = run.returns.get(profile.id);
      const town = MAPS['villa-raiz'];
      if (ret) this.relocatePlayer(session, ret.mapId, ret.channel, ret.x, ret.y, ret.dir);
      else this.relocatePlayer(session, 'villa-raiz', Math.min(profile.channel, town.channels), town.spawn.x, town.spawn.y, town.spawn.dir);
      this.runByPlayer.delete(profile.id);
    }
    this.dungeonRuns.delete(run.roomKey);
    if (room) {
      room.wilds.clear();
      room.summons.clear();
    }
    this.log(`Mazmorra ${run.def.id} terminada (${outcome})`);
  }

  private defeatPlayer(session: Session): void {
    const profile = session.profile!;
    profile.hp = profile.maxHp;
    this.clearEffects(session, true);
    const cityId =
      profile.lastCity && MAPS[profile.lastCity]?.kind === 'town' ? profile.lastCity : 'villa-raiz';
    const town = MAPS[cityId];
    const channel = profile.channel <= town.channels ? profile.channel : 1;
    this.relocatePlayer(session, cityId, channel, town.spawn.x, town.spawn.y, town.spawn.dir);
    this.sendNotice(session, `Tu personaje cayó en combate. Ha despertado curado en ${town.name}.`, 'warn');
  }

  private tickCompanionSkills(session: Session, room: Room, now: number): void {
    const profile = session.profile!;
    if (profile.team.length === 0) return;

    for (const member of [...profile.team].sort((a, b) => (a.teamSlot ?? 0) - (b.teamSlot ?? 0))) {
      if (member.fallen) continue;
      const species = SPECIES[member.speciesId];
      const skill = species.skill;
      const readyAt = session.skillReadyAt.get(member.id) ?? 0;
      if (now < readyAt) continue;

      if (skill.kind === 'attack') {
        // Los compañeros ayudan a debilitar, pero no le quitan la captura al jugador:
        // sólo atacan salvajes por encima del 50 % de HP y nunca los dejan a 0.
        let target: WildEntity | null = null;
        let best = Infinity;
        for (const wild of room.wilds.values()) {
          if (!wild.aggro || wild.hp <= 1) continue;
          if (wild.hp / wild.maxHp <= 0.5) continue;
          const dist = manhattan(profile, wild);
          if (dist >= 1 && dist <= skill.range && dist < best) {
            best = dist;
            target = wild;
          }
        }
        if (!target) continue;
        session.skillReadyAt.set(member.id, now + skill.cooldownMs);
        const rolled = companionAttackDamage(member.speciesId, member.level, this.options.rng);
        const damage = Math.max(1, Math.min(rolled, target.hp - 1));
        target.hp = Math.max(1, target.hp - damage);
        target.aggro = true;
        target.targetId = target.targetId ?? profile.id;
        target.expiresAt = now + room.wildTtlMs;
        this.addThreat(target, profile.id, damage * 0.7 * roleThreatMultiplier(profile.role));
        const hit: AttackHit = { spawnId: target.id, damage, hp: target.hp, defeated: false };
        this.broadcast(room, {
          type: 'skill:triggered',
          playerId: profile.id,
          creatureId: member.id,
          speciesId: member.speciesId,
          kind: 'attack',
          hits: [hit],
        });
        this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(target) });
      } else if (skill.kind === 'heal') {
        if (profile.hp >= profile.maxHp) continue;
        if (profile.hp / profile.maxHp > skill.healThreshold) continue;
        session.skillReadyAt.set(member.id, now + skill.cooldownMs);
        const received = this.healingReceivedMultiplier(session, profile, now);
        const healPower = 1 + passiveTotals(profile).healPower;
        const amount = Math.max(
          1,
          Math.round(companionHealAmount(member.speciesId, member.level) * received * healPower),
        );
        const healed = Math.min(amount, profile.maxHp - profile.hp);
        profile.hp += healed;
        if (healed > 0) {
          for (const wild of room.wilds.values()) {
            if (!wild.aggro) continue;
            this.addThreat(wild, profile.id, healed * 0.5 * roleThreatMultiplier(profile.role));
          }
        }
        this.broadcast(room, {
          type: 'skill:triggered',
          playerId: profile.id,
          creatureId: member.id,
          speciesId: member.speciesId,
          kind: 'heal',
          heal: healed,
        });
        this.commitProfile(session);
        this.sendProfile(session);
        this.pushPartyForPlayer(profile.id);
      } else {
        if (this.activeShield(session, now)) continue;
        let danger = false;
        for (const wild of room.wilds.values()) {
          if (wild.aggro && manhattan(profile, wild) <= skill.range) {
            danger = true;
            break;
          }
        }
        if (!danger) continue;
        session.skillReadyAt.set(member.id, now + skill.cooldownMs);
        const amount = companionShieldAmount(member.speciesId, member.level);
        this.applyEffect(session, {
          skillId: `companion-${member.speciesId}`,
          kind: 'shield',
          value: amount,
          expiresAt: now + skill.shieldDurationMs,
        });
        this.sendEffects(session, now);
        this.broadcast(room, {
          type: 'skill:triggered',
          playerId: profile.id,
          creatureId: member.id,
          speciesId: member.speciesId,
          kind: 'shield',
          shield: amount,
          durationMs: skill.shieldDurationMs,
        });
      }
    }
  }

  /* ---------------------------------- Apariciones ---------------------------------- */

  private createWild(room: Room, now: number): WildEntity | null {
    const map = getMap(room.mapId);
    if (map.encounterTable.length === 0) return null;
    const eligible = room.spawnPoints.filter((point) => {
      if (this.wildAt(room, point.x, point.y)) return false;
      for (const session of room.sessions.values()) {
        const p = session.profile;
        if (!p) continue;
        if ((p.x === point.x && p.y === point.y) || manhattan(p, point) < 3) return false;
      }
      return true;
    });
    if (eligible.length === 0) return null;

    const point = eligible[Math.floor(this.options.rng() * eligible.length) % eligible.length];
    const totalWeight = map.encounterTable.reduce((sum, entry) => sum + entry.weight, 0);
    let roll = this.options.rng() * totalWeight;
    let chosen = map.encounterTable[map.encounterTable.length - 1];
    for (const entry of map.encounterTable) {
      roll -= entry.weight;
      if (roll < 0) {
        chosen = entry;
        break;
      }
    }
    const span = Math.max(0, chosen.maxLevel - chosen.minLevel);
    const level = Math.max(chosen.minLevel, Math.min(chosen.maxLevel, chosen.minLevel + Math.floor(this.options.rng() * (span + 1))));
    const maxHp = wildMaxHp(chosen.speciesId, level, difficultyForMap(room.mapId).wildHpMultiplier);
    return {
      id: randomUUID(),
      speciesId: chosen.speciesId,
      level,
      x: point.x,
      y: point.y,
      hp: maxHp,
      maxHp,
      aggro: false,
      dir: 'down',
      targetId: null,
      nextMoveAt: now + 500 + Math.floor(this.options.rng() * 1500),
      nextAttackAt: 0,
      expiresAt: now + room.wildTtlMs,
    };
  }

  /** Atajo de pruebas (no accesible por red): fija nivel/XP del personaje. */
  setLevelForTest(playerId: string, level: number, xp = 0): boolean {
    const session = this.activeByPlayerId.get(playerId);
    const profile = session?.profile;
    if (!session || !profile) return false;
    profile.level = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));
    profile.xp = Math.max(0, Math.floor(xp));
    // Atajo de pruebas: los puntos disponibles reflejan los niveles ganados.
    profile.skillPoints = Math.max(0, profile.level - spentSkillPoints(profile.skills));
    profile.maxHp = maxHpWithSkills(profile);
    profile.hp = profile.maxHp;
    this.commitProfile(session);
    this.sendProfile(session);
    return true;
  }

  /** Atajo de pruebas (no accesible por red): fija recursos/vida para probar tienda, forja y curación. */
  setResourcesForTest(
    playerId: string,
    resources: { money?: number; essences?: number; animabolas?: number; hp?: number },
  ): boolean {
    const session = this.activeByPlayerId.get(playerId);
    const profile = session?.profile;
    if (!session || !profile) return false;
    if (resources.money !== undefined) profile.money = Math.max(0, Math.floor(resources.money));
    if (resources.essences !== undefined) profile.essences = Math.max(0, Math.floor(resources.essences));
    if (resources.animabolas !== undefined) profile.animabolas = Math.max(0, Math.floor(resources.animabolas));
    if (resources.hp !== undefined) profile.hp = Math.max(1, Math.min(profile.maxHp, Math.floor(resources.hp)));
    this.commitProfile(session);
    this.sendProfile(session);
    return true;
  }

  /** Atajo de pruebas (no accesible por red): cambia la vida de un salvaje de la sala. */
  boostWildForTest(playerId: string, spawnId: string, hp: number): boolean {
    const session = this.activeByPlayerId.get(playerId);
    const room = session ? this.currentRoom(session) : null;
    const wild = room?.wilds.get(spawnId);
    if (!room || !wild) return false;
    wild.hp = Math.max(1, Math.floor(hp));
    wild.maxHp = wild.hp;
    this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(wild) });
    return true;
  }

  /** Atajo de pruebas (no accesible por red): aprende una habilidad gastando un punto. */
  learnSkillForTest(playerId: string, skillId: string): boolean {
    const session = this.activeByPlayerId.get(playerId);
    const profile = session?.profile;
    if (!session || !profile) return false;
    const result = learnSkill(profile, skillId);
    if (result.ok) {
      this.commitProfile(session);
      this.sendProfile(session);
      return true;
    }
    return false;
  }

  /** Atajo de pruebas (no accesible por red): instantánea del perfil activo. */
  getPlayerForTest(playerId: string): PlayerProfile | null {
    const session = this.activeByPlayerId.get(playerId);
    return session?.profile ? cloneProfile(session.profile) : null;
  }

  /** Atajo de pruebas (no accesible por red): mueve a un jugador a una casilla. */
  teleportForTest(playerId: string, mapId: MapId, x: number, y: number, dir: Direction = 'down'): boolean {
    const session = this.activeByPlayerId.get(playerId);
    const profile = session?.profile;
    if (!session || !profile) return false;
    const map = getMap(mapId);
    if (!isWalkable(map, x, y) || exitAt(map, x, y)) return false;
    const currentRoomObj = this.currentRoom(session);
    const sameRoom = currentRoomObj
      ? currentRoomObj.mapId === mapId && (currentRoomObj.key.startsWith('dungeon:') || session.roomKey === roomKey(mapId, profile.channel))
      : false;
    if (sameRoom) {
      const room = currentRoomObj;
      if (!room) return false;
      profile.x = x;
      profile.y = y;
      profile.dir = dir;
      this.broadcast(room, { type: 'player:left', playerId: profile.id }, profile.id);
      this.broadcast(room, { type: 'player:joined', player: toPublicPlayer(profile) }, profile.id);
      this.sendProfile(session);
      this.send(session, {
        type: 'map:changed',
        room: this.roomSnapshot(room, profile.id),
        serverTime: Date.now(),
      });
      return true;
    }
    const channel = profile.channel <= map.channels ? profile.channel : 1;
    this.relocatePlayer(session, mapId, channel, x, y, dir);
    return true;
  }
}

export async function createGameServer(options: GameServerOptions = {}): Promise<GameServerHandle> {
  const game = new GameServer(options);
  const port = await game.listen(options.port ?? 3000, options.host ?? '0.0.0.0');
  return {
    port,
    url: `http://localhost:${port}`,
    db: game.db,
    game,
    tick: (now?: number) => game.tick(now),
    stats: () => game.stats(),
    close: () => game.close(),
  };
}
