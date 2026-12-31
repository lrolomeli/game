import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import {
  BALL_PACKS,
  MAPS,
  MAX_TEAM_SIZE,
  MAX_WEAPON_LEVEL,
  SPECIES,
  SPECIES_LIST,
  STARTER_LEVEL,
  WEAPON_UPGRADES,
  WEAPONS,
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
  getQuest,
  getSkill,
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
  dungeonScaling,
  MAX_PARTY_SIZE,
  partyXpMultiplier,
  scaledEnemyCount,
  type DungeonDef,
  type DungeonOutcome,
  type DungeonResultSummary,
  type DungeonStateSnapshot,
  type PartyMemberInfo,
  type PartySnapshot,
  type SummonSnapshot,
  nextChaseStep,
  parseClientMessage,
  passiveTotals,
  progressCombatQuests,
  rollWeaponDamage,
  serializeServerMessage,
  skillCooldownWithPassives,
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
  type AbilityCastMessage,
  type ActiveEffectKind,
  type ActiveEffectState,
  type AttackHit,
  type ClientMessage,
  type CreatureInstance,
  type Direction,
  type GameMapDef,
  type Gender,
  type MapId,
  type NodeState,
  type PlayerEffectState,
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
}

interface SummonEntity {
  id: string;
  ownerId: string;
  speciesId: SpeciesId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  expiresAt: number;
  nextAttackAt: number;
  damage: number;
}

interface Party {
  id: string;
  leaderId: string;
  memberIds: string[];
  /** Invitaciones pendientes: objetivo → quién invitó y cuándo expira. */
  pending: Map<string, { fromId: string; expiresAt: number }>;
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
  /** Instante en que se lanza la próxima oleada (Infinity mientras haya enemigos). */
  nextWaveAt: number;
  bossSpawned: boolean;
  bossSpawnId: string | null;
  altarHp: number;
  altarMaxHp: number;
  scaling: ReturnType<typeof dungeonScaling>;
  returns: Map<string, { mapId: MapId; channel: number; x: number; y: number; dir: Direction }>;
  kills: number;
  xpGained: number;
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
}

const MOVE_BUCKET_CAPACITY = 3;
const MOVE_REFILL_PER_SECOND = 7;
const MSG_BUCKET_CAPACITY = 120;
const MSG_REFILL_PER_SECOND = 40;
const DEFAULT_TICK_MS = 250;
const HEARTBEAT_MS = 10_000;
const WILD_MOVE_COOLDOWN_MS = 650;
const WILD_ATTACK_COOLDOWN_MS = 1200;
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
      if (session.profile.downed && message.type !== 'face') {
        this.sendError(session, 'DOWNED', 'Estás caído. Espera a que te resuciten o al final de la incursión.');
        return;
      }
      switch (message.type) {
        case 'face':
          this.handleFace(session, message.dir);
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
        case 'quest:accept':
          this.handleQuestAccept(session, message.questId);
          break;
        case 'quest:claim':
          this.handleQuestClaim(session, message.questId);
          break;
        case 'shop:buyBalls':
          this.handleBuyBalls(session, message.quantity);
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
      if (party) this.removeMemberFromParty(party, profile.id);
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
      this.log(`Salió ${profile.name}`);
    }
    this.sessions.delete(session);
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
    const room: Room = {
      key,
      mapId,
      channel,
      sessions: new Map(),
      wilds: new Map(),
      summons: new Map(),
      nodes,
      nextSpawnAt: Date.now(),
      spawnPoints: getWildSpawnPoints(map),
      spawnIntervalMs: this.overrideSpawnInterval ?? map.spawnIntervalMs,
      wildTtlMs: this.overrideWildTtl ?? map.wildTtlMs,
    };
    this.rooms.set(key, room);
    return room;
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
    };
  }

  private addToRoom(session: Session, mapId: MapId, channel: number, announce: boolean): Room {
    const profile = session.profile!;
    const room = this.getOrCreateRoom(mapId, channel);
    room.sessions.set(profile.id, session);
    session.roomKey = room.key;
    profile.channel = channel;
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

  private nearNpc(session: Session, kind: 'board' | 'healer' | 'shop' | 'forge' | 'trainer' | 'dungeon') {
    const profile = session.profile!;
    const map = getMap(profile.mapId);
    return map.npcs.find((npc) => npc.kind === kind && isAdjacent(profile, npc)) ?? null;
  }

  /* ---------------------------------- Partys ---------------------------------- */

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
      members.push({
        id: memberId,
        name: profile?.name ?? '¿?',
        role: profile?.role ?? 'warrior',
        level: profile?.level ?? 0,
        hp: profile?.hp ?? 0,
        maxHp: profile?.maxHp ?? 1,
        mapId: profile?.mapId ?? 'villa-raiz',
        channel: profile?.channel ?? 1,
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
    const party: Party = { id: randomUUID(), leaderId, memberIds: [leaderId], pending: new Map() };
    this.parties.set(party.id, party);
    this.partyByPlayer.set(leaderId, party.id);
    this.pushParty(party);
    return party;
  }

  private removeMemberFromParty(party: Party, playerId: string): void {
    party.memberIds = party.memberIds.filter((id) => id !== playerId);
    party.pending.delete(playerId);
    this.partyByPlayer.delete(playerId);
    if (party.memberIds.length === 0) {
      this.parties.delete(party.id);
    } else {
      if (party.leaderId === playerId) party.leaderId = party.memberIds[0];
      this.pushParty(party);
    }
    const session = this.activeByPlayerId.get(playerId);
    if (session) this.send(session, { type: 'party:updated', party: null });
  }

  private pushPartyForPlayer(playerId: string): void {
    const party = this.partyOf(playerId);
    if (party) this.pushParty(party, playerId);
  }

  /* ---------------------------------- Mazmorras ---------------------------------- */

  private runOf(playerId: string): DungeonRun | null {
    const key = this.runByPlayer.get(playerId);
    return key ? this.dungeonRuns.get(key) ?? null : null;
  }

  private dungeonRoomKey(runId: string): string {
    return `dungeon:${runId}`;
  }

  private sendDungeonState(room: Room, run: DungeonRun): void {
    const now = Date.now();
    const state: DungeonStateSnapshot = {
      runId: run.id,
      dungeonId: run.dungeonId,
      name: run.def.name,
      phase: run.phase,
      wave: run.waveIndex,
      totalWaves: run.def.waves.length + 1,
      nextWaveInMs: run.nextWaveAt === Infinity ? null : Math.max(0, run.nextWaveAt - now),
      enemiesLeft: room.wilds.size,
      altar: { x: run.def.altar.x, y: run.def.altar.y, hp: run.altarHp, maxHp: run.altarMaxHp },
      bossSpawnId: run.bossSpawnId,
      bossName: run.bossSpawnId ? run.def.boss.name : null,
    };
    this.broadcast(room, { type: 'dungeon:state', state });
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

  private spawnSummon(session: Session, room: Room, power: number, now: number): void {
    const profile = session.profile!;
    this.removeSummonsOfOwner(room, profile.id, 'replaced');
    const level = profile.level;
    const maxHp = Math.round((20 + level * 4) * power);
    const summon: SummonEntity = {
      id: randomUUID(),
      ownerId: profile.id,
      speciesId: 'espinillo',
      x: profile.x,
      y: profile.y,
      hp: maxHp,
      maxHp,
      expiresAt: now + 15_000,
      nextAttackAt: now + 1200,
      damage: Math.max(4, Math.round((8 + level * 2) * power)),
    };
    room.summons.set(summon.id, summon);
    const snapshot: SummonSnapshot = {
      id: summon.id,
      ownerId: summon.ownerId,
      speciesId: summon.speciesId,
      x: summon.x,
      y: summon.y,
      hp: summon.hp,
      maxHp: summon.maxHp,
    };
    this.broadcast(room, { type: 'summon:spawned', summon: snapshot });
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

  private handleDungeonEnter(session: Session, dungeonId: string): void {
    const profile = session.profile!;
    if (this.runOf(profile.id)) {
      this.sendError(session, 'ALREADY_IN_DUNGEON', 'Ya estás dentro de una mazmorra.');
      return;
    }
    if (!this.nearNpc(session, 'dungeon')) {
      this.sendError(session, 'TOO_FAR', 'Acércate al Capitán Dorn en Villa Raíz para entrar en la Defensa.');
      return;
    }
    const def = getDungeon(dungeonId);
    if (!def) {
      this.sendError(session, 'UNKNOWN_DUNGEON', 'Esa mazmorra no existe.');
      return;
    }
    const party = this.partyOf(profile.id);
    const memberIds = party
      ? party.memberIds.filter((id) => this.activeByPlayerId.has(id) && this.activeByPlayerId.get(id)!.profile)
      : [];
    const memberSessions = memberIds.map((id) => this.activeByPlayerId.get(id)!);
    const levels = memberSessions.map((s) => s.profile!.level);
    const check = canEnterDungeon(def, levels, memberSessions.length);
    if (!check.ok) {
      this.sendError(session, check.code, check.message);
      return;
    }
    const now = Date.now();
    const runId = randomUUID();
    const room = this.getOrCreateRoomKey(this.dungeonRoomKey(runId), def.arenaMapId, 1);
    const averageLevel = levels.reduce((a, b) => a + b, 0) / Math.max(1, levels.length);
    const scaling = dungeonScaling(def, memberSessions.length, averageLevel);
    const run: DungeonRun = {
      id: runId,
      partyId: party?.id ?? '',
      dungeonId: def.id,
      def,
      roomKey: room.key,
      startedAt: now,
      phase: 'active',
      waveIndex: 0,
      nextWaveAt: now + def.startDelayMs,
      bossSpawned: false,
      bossSpawnId: null,
      altarHp: def.altar.maxHp,
      altarMaxHp: def.altar.maxHp,
      scaling,
      returns: new Map(),
      kills: 0,
      xpGained: 0,
    };
    const offsets: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ];
    const base = { x: 11, y: 12 };
    const placed: TilePos[] = [];
    for (const memberSession of memberSessions) {
      const memberProfile = memberSession.profile!;
      run.returns.set(memberProfile.id, {
        mapId: memberProfile.mapId,
        channel: memberProfile.channel,
        x: memberProfile.x,
        y: memberProfile.y,
        dir: memberProfile.dir,
      });
      this.leaveCurrentRoom(memberSession);
      memberProfile.mapId = def.arenaMapId;
      memberProfile.channel = 1;
      memberProfile.downed = false;
      memberProfile.hp = memberProfile.maxHp;
      let spot = base;
      for (const [dx, dy] of offsets) {
        const candidate = { x: base.x + dx, y: base.y + dy };
        if (!isWalkable(getMap(def.arenaMapId), candidate.x, candidate.y)) continue;
        if (placed.some((p) => p.x === candidate.x && p.y === candidate.y)) continue;
        spot = candidate;
        break;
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
    this.sendDungeonState(room, run);
    for (const memberSession of memberSessions) {
      this.sendNotice(
        memberSession,
        `¡Comienza la defensa! Oleadas en ${Math.round(def.startDelayMs / 1000)} s · dificultad: ${scaling.label}.`,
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
        role: message.role as RoleId,
        downed: false,
        weapon: 'basic',
        weaponLevel: 1,
        level: 1,
        xp: 0,
        hp: 40,
        maxHp: 40,
        animabolas: 12,
        money: 0,
        essences: 0,
        skillPoints: 1,
        skills: {},
        mapId: 'villa-raiz',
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
    this.log(`Entró ${profile.name} (${room.mapId}:${room.channel})${newCharacter ? ` · compañero ${starter?.name}` : ''}`);
  }

  /** Valida y normaliza un perfil existente antes de colocarlo en su sala. */
  private prepareExistingProfile(
    profile: PlayerProfile,
    channel: number,
  ): { ok: true; profile: PlayerProfile } | { ok: false; code: 'BAD_CHANNEL'; message: string } {
    const storedMap = MAPS[profile.mapId];
    if (!storedMap) {
      profile.mapId = 'villa-raiz';
      profile.channel = 1;
      profile.x = MAPS['villa-raiz'].spawn.x;
      profile.y = MAPS['villa-raiz'].spawn.y;
      profile.dir = MAPS['villa-raiz'].spawn.dir;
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
    profile.level = Math.max(1, Math.min(10, Math.floor(profile.level || 1)));
    profile.xp = Math.max(0, Math.floor(profile.xp || 0));
    profile.animabolas = Math.max(0, Math.floor(profile.animabolas ?? 0));
    profile.money = Math.max(0, Math.floor(profile.money || 0));
    profile.essences = Math.max(0, Math.floor(profile.essences || 0));
    profile.weaponLevel = Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.floor(profile.weaponLevel || 1)));
    if (!isGender(profile.gender)) profile.gender = 'male';
    if (!isValidAppearance(profile.appearance)) profile.appearance = 0;
    if (!isWeaponId(profile.weapon)) profile.weapon = 'basic';
    if (!isRoleId(profile.role)) profile.role = 'warrior';
    profile.downed = false;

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
    const exit = exitAt(map, message.x, message.y);
    if (exit && profile.level < exit.requiredLevel) {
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
    }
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
  }

  /* ---------------------------------- Combate de acción ---------------------------------- */

  private handleAttack(session: Session, dir: Direction): void {
    const profile = session.profile!;
    const room = this.currentRoom(session);
    if (!room) return;
    const now = Date.now();
    if (now < session.nextAttackAt) return; // respeta el enfriamiento sin spamear errores
    const weapon = WEAPON_CATALOG[profile.weapon];
    session.nextAttackAt = now + weapon.cooldownMs;
    profile.dir = dir;

    const map = getMap(profile.mapId);
    const wildsArray = [...room.wilds.values()];
    const targetIds = weaponTargetIds(profile.weapon, { x: profile.x, y: profile.y }, dir, map, wildsArray);
    const hits: AttackHit[] = [];
    const damageMult = this.weaponDamageMultiplier(session, profile, now);

    for (const id of targetIds) {
      const wild = room.wilds.get(id);
      if (!wild || wild.hp <= 0) continue;
      const damage = Math.max(
        1,
        Math.round(rollWeaponDamage(profile.weapon, profile.weaponLevel, profile.level, this.options.rng) * damageMult),
      );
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
      hits.push({ spawnId: wild.id, damage, hp: wild.hp, defeated: wild.hp <= 0 });
    }

    this.broadcast(room, {
      type: 'player:attacked',
      playerId: profile.id,
      weapon: profile.weapon,
      dir,
      hits,
    });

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
      const freeSlot = [0, 1, 2].find((slot) => !profile.team.some((c) => c.teamSlot === slot));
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
          ? `¡${captured.name} capturado! Se une a tu equipo (${profile.team.length}/3); su habilidad ${species.skill.name} ya está activa.`
          : `¡${captured.name} capturado! Tu equipo está completo; se guarda en la mochila (${profile.box.length}).`,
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
    const result = awardPlayerXp(profile, Math.round(amount * multiplier), passiveTotals(profile).maxHp);
    for (const level of result.levelsGained) {
      notices.push(`¡Subiste al nivel ${level}! +1 punto de habilidad.`);
      notices.push(...unlockNotices(level));
    }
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
      this.sendError(session, 'TEAM_FULL', 'Tu equipo ya tiene 3 criaturas. Guarda una en la mochila antes de equipar otra.');
      return;
    }
    const creature = profile.box.find((c) => c.id === creatureId);
    if (!creature) {
      this.sendError(session, 'NOT_IN_BOX', 'Esa criatura no está en tu mochila.');
      return;
    }
    const freeSlot = [0, 1, 2].find((slot) => !profile.team.some((c) => c.teamSlot === slot));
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
      `${creature.name} se une al equipo (${profile.team.length}/3). Su habilidad ${SPECIES[creature.speciesId].skill.name} ya está activa.`,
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
      this.sendError(session, 'TOO_FAR', 'Acércate a un curandero para recuperar tu vida.');
      return;
    }
    if (profile.hp >= profile.maxHp) {
      this.sendNotice(session, 'Tu personaje ya está en plena forma.', 'info');
      return;
    }
    profile.hp = profile.maxHp;
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(session, `${npc.name} ha curado a tu personaje.`, 'good');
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
    // Entregar también es remoto: el tablón sigue disponible, pero no es obligatorio volver.
    const result = claimQuest(profile, questId, this.partyMultiplierFor(profile));
    if (!result.ok) {
      this.sendError(session, result.code, result.message);
      return;
    }
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(
      session,
      `¡Misión entregada: ${result.quest.title}! +${result.quest.rewardMoney} monedas, +${result.quest.rewardBalls} animabolas, +${result.quest.rewardPlayerXp} XP.`,
      'good',
    );
    this.sendNotices(session, result.notices, 'good');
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
      this.sendError(session, 'MAX_WEAPON_LEVEL', 'Tu arma ya está en el nivel máximo (5).');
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
    const result = learnSkill(profile, skillId);
    if (!result.ok) {
      this.sendError(session, result.code, result.message);
      return;
    }
    this.commitProfile(session);
    this.sendProfile(session);
    this.sendNotice(
      session,
      result.previousRank === 0
        ? `Aprendiste «${result.skill.name}» (rango 1/${result.skill.maxRank}).`
        : `Mejoraste «${result.skill.name}» a rango ${result.rank}/${result.skill.maxRank}.`,
      'good',
    );
    if (result.maxHpGain > 0) this.sendNotice(session, `+${result.maxHpGain} HP máximo.`, 'good');
  }

  private abilityEffectValue(effect: SkillEffectDef, rank: number): number {
    return effect.values[Math.min(Math.max(0, rank - 1), effect.values.length - 1)] ?? 0;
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
    const readyAt = session.cooldowns.get(skillId) ?? 0;
    if (now < readyAt) {
      this.sendError(
        session,
        'ABILITY_COOLDOWN',
        `«${skill.name}» aún se está recargando (${Math.ceil((readyAt - now) / 1000)} s).`,
      );
      return;
    }
    const cd = skillCooldownWithPassives(profile, skill, rank);
    session.cooldowns.set(skillId, now + cd);

    const facing: Direction = skill.target === 'direction' && dir ? dir : profile.dir;
    if (skill.target === 'direction' && dir && profile.dir !== dir) {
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
    const payload: AbilityCastMessage = { ...base, skillName: skill.name };
    let effectsChanged = false;

    for (const effect of skill.effects) {
      const value = this.abilityEffectValue(effect, rank);
      switch (effect.kind) {
        case 'haste':
        case 'damage_buff':
        case 'shield':
        case 'heal_over_time':
        case 'damage_reduction': {
          const duration = effect.durationMs ?? 0;
          const effectState = {
            skillId,
            kind: effect.kind,
            value,
            expiresAt: now + duration,
            sourceId: profile.id,
            sourceName: profile.name,
            ...(effect.kind === 'heal_over_time' ? { nextTickAt: now + 1000 } : {}),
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
          payload.kind = effect.kind;
          payload.durationMs = Math.max(payload.durationMs ?? 0, duration);
          if (effect.kind === 'haste') payload.haste = value;
          if (effect.kind === 'damage_buff') payload.damageBuff = value;
          if (effect.kind === 'shield') payload.shield = value;
          if (effect.kind === 'heal_over_time') payload.heal = value;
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
          this.spawnSummon(session, room, value, now);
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
        case 'special_attack':
          special = effect;
          break;
        default:
          break;
      }
    }

    if (!special) {
      this.broadcast(room, payload);
    } else {
      const pattern = special.pattern ?? 'front1';
      const multiplier = this.abilityEffectValue(special, rank);
      const map = getMap(profile.mapId);
      const wildsArray = [...room.wilds.values()];
      const targetIds = specialAttackTargets(
        pattern,
        { x: profile.x, y: profile.y },
        facing,
        map,
        wildsArray,
        special.maxTargets ?? 4,
      );
      const damageMult = this.weaponDamageMultiplier(session, profile, now) * multiplier;
      const hits: AttackHit[] = [];
      for (const id of targetIds) {
        const wild = room.wilds.get(id);
        if (!wild || wild.hp <= 0) continue;
        const damage = Math.max(
          1,
          Math.round(rollWeaponDamage(profile.weapon, profile.weaponLevel, profile.level, this.options.rng) * damageMult),
        );
        wild.hp = Math.max(0, wild.hp - damage);
        const wasIdle = !wild.aggro;
        wild.aggro = true;
        wild.targetId = profile.id;
        wild.expiresAt = now + room.wildTtlMs;
        if (wasIdle) {
          wild.nextMoveAt = now + WILD_AGGRO_MOVE_DELAY_MS;
          wild.nextAttackAt = now + WILD_AGGRO_ATTACK_WINDUP_MS;
        }
        this.addThreat(wild, profile.id, damage * roleThreatMultiplier(profile.role));
        hits.push({ spawnId: wild.id, damage, hp: wild.hp, defeated: wild.hp <= 0 });
      }
      this.broadcast(room, { ...payload, kind: 'special_attack', pattern, hits });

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
      if (effect.kind === 'heal_over_time') {
        const received = 1 + passiveTotals(profile).healingReceived;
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

  private tickWild(room: Room, wild: WildEntity, now: number): void {
    if (wild.dungeonRunId) {
      this.tickDungeonWild(room, wild, now);
      return;
    }
    if (!wild.aggro) {
      if (now >= wild.expiresAt) {
        room.wilds.delete(wild.id);
        this.broadcast(room, { type: 'wild:removed', spawnId: wild.id, reason: 'expired' });
        return;
      }
      // Se enfada si el personaje se acerca demasiado.
      let nearest: Session | null = null;
      let best = WILD_AGGRO_RADIUS + 1;
      for (const session of room.sessions.values()) {
        const p = session.profile;
        if (!p) continue;
        const dist = manhattan(p, wild);
        if (dist >= 1 && dist <= WILD_AGGRO_RADIUS && dist < best) {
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
      }
      return;
    }

    const target = wild.targetId ? this.activeByPlayerId.get(wild.targetId) ?? null : null;
    const p = target?.profile ?? null;
    if (!target || !p || target.roomKey !== room.key) {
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
    wild.nextMoveAt = 0;
    wild.nextAttackAt = 0;
    wild.expiresAt = now + room.wildTtlMs;
    this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(wild) });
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
    this.damagePlayerSession(session, room, damage, now);
  }

  /**
   * Aplica daño a un héroe: reducción por `damage_reduction`, escudo, broadcast
   * de `player:hurt` y, si llega a 0 HP, estado caído en mazmorra o derrota
   * normal en el mundo abierto.
   */
  private damagePlayerSession(session: Session, room: Room, rawDamage: number, now: number): void {
    const profile = session.profile!;
    let damage = Math.max(0, rawDamage);
    let absorbed = 0;
    let reduction = 0;
    for (const effect of session.effects) {
      if (effect.kind === 'damage_reduction' && effect.expiresAt > now) reduction = Math.max(reduction, effect.value);
    }
    if (reduction > 0) damage = Math.max(1, Math.round(damage * (1 - reduction)));
    const shield = this.activeShield(session, now);
    if (shield) {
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

  private pickDungeonTarget(room: Room, wild: WildEntity): Session | null {
    if (wild.tauntedBy) {
      const session = room.sessions.get(wild.tauntedBy);
      const profile = session?.profile;
      if (session && profile && !profile.downed) return session;
      wild.tauntedBy = null;
    }
    if (wild.threat) {
      let best: Session | null = null;
      let bestThreat = 0;
      for (const [playerId, threat] of wild.threat) {
        const session = room.sessions.get(playerId);
        const profile = session?.profile;
        if (!session || !profile || profile.downed) continue;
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

    // Pulso de área del jefe.
    if (wild.isBoss && now >= (wild.nextPulseAt ?? now + 10_000)) {
      wild.nextPulseAt = now + 9000;
      const pulse = Math.max(5, Math.round((8 + wild.level * 1.5) * (wild.damageMultiplier ?? 1)));
      for (const session of [...room.sessions.values()]) {
        const profile = session.profile;
        if (!profile || profile.downed) continue;
        this.broadcast(room, { type: 'wild:attacked', spawnId: wild.id, targetId: profile.id });
        this.damagePlayerSession(session, room, pulse, now);
      }
      if (run.phase !== 'active') return;
    }

    let target = this.pickDungeonTarget(room, wild);
    if (!target && wild.isBoss) {
      // El jefe persigue al héroe vivo más cercano aunque no haya amenaza.
      let bestDist = Infinity;
      for (const session of room.sessions.values()) {
        const profile = session.profile;
        if (!profile || profile.downed) continue;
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
          wild.nextAttackAt = now + WILD_ATTACK_COOLDOWN_MS;
          this.wildAttackPlayer(target, room, wild, now);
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
        wild.nextAttackAt = now + WILD_ATTACK_COOLDOWN_MS;
        const damage = Math.max(3, Math.round((4 + wild.level * 1.15) * (wild.damageMultiplier ?? 1)));
        run.altarHp = Math.max(0, run.altarHp - damage);
        this.broadcast(room, { type: 'wild:attacked', spawnId: wild.id, targetId: 'altar' });
        this.sendDungeonState(room, run);
        if (run.altarHp <= 0) this.endDungeonRun(run, 'defeat');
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

  private tickDungeon(run: DungeonRun, room: Room, now: number): void {
    if (run.phase !== 'active') return;
    // Invocaciones.
    for (const summon of [...room.summons.values()]) {
      if (now >= summon.expiresAt) {
        room.summons.delete(summon.id);
        this.broadcast(room, { type: 'summon:removed', summonId: summon.id, reason: 'expired' });
        continue;
      }
      const ownerSession = room.sessions.get(summon.ownerId);
      if (!ownerSession?.profile) {
        room.summons.delete(summon.id);
        this.broadcast(room, { type: 'summon:removed', summonId: summon.id, reason: 'run-ended' });
        continue;
      }
      if (now < summon.nextAttackAt) continue;
      summon.nextAttackAt = now + 1400;
      let target: WildEntity | null = null;
      let best = Infinity;
      for (const wild of room.wilds.values()) {
        const dist = manhattan(wild, summon);
        if (dist >= 1 && dist <= 4 && dist < best) {
          best = dist;
          target = wild;
        }
      }
      if (!target) continue;
      const damage = Math.max(1, Math.round(summon.damage * (0.9 + 0.2 * this.options.rng())));
      target.hp = Math.max(0, target.hp - damage);
      target.aggro = true;
      this.addThreat(target, summon.ownerId, damage * 0.8);
      const hit: AttackHit = { spawnId: target.id, damage, hp: target.hp, defeated: target.hp <= 0 };
      this.broadcast(room, { type: 'summon:attacked', summonId: summon.id, ownerId: summon.ownerId, hits: [hit] });
      if (target.hp <= 0) {
        this.onDungeonWildDefeated(room, target);
        const notices: string[] = [];
        this.applyHuntRewards(ownerSession, target, false, notices);
        room.wilds.delete(target.id);
        this.broadcast(room, { type: 'wild:removed', spawnId: target.id, reason: 'fainted' });
        this.commitProfile(ownerSession);
        this.sendProfile(ownerSession);
        this.sendNotices(ownerSession, notices, 'good');
      } else {
        this.broadcast(room, { type: 'wild:updated', wild: toWildSpawn(target) });
      }
    }

    // Límite de tiempo.
    if (now - run.startedAt > run.def.timeLimitMs) {
      this.endDungeonRun(run, 'defeat');
      return;
    }
    if (run.altarHp <= 0) {
      this.endDungeonRun(run, 'defeat');
      return;
    }
    const alive = [...room.sessions.values()].filter((s) => s.profile && !s.profile.downed);
    if (alive.length === 0) {
      this.endDungeonRun(run, 'defeat');
      return;
    }

    // Oleadas.
    if (run.nextWaveAt !== Infinity && now >= run.nextWaveAt) {
      if (run.waveIndex < run.def.waves.length) {
        run.waveIndex += 1;
        this.spawnDungeonWave(run, room, now);
        run.nextWaveAt = Infinity;
        this.sendDungeonState(room, run);
        this.broadcast(room, {
          type: 'notice',
          message: `¡Oleada ${run.waveIndex} de ${run.def.waves.length}!`,
          tone: 'warn',
        });
      } else if (!run.bossSpawned) {
        run.bossSpawned = true;
        this.spawnDungeonBoss(run, room, now);
        run.nextWaveAt = Infinity;
        this.sendDungeonState(room, run);
        this.broadcast(room, {
          type: 'notice',
          message: `¡${run.def.boss.name} ha llegado!`,
          tone: 'warn',
        });
      }
    }

    // Oleada/jefe limpio → programa el siguiente paso.
    if (
      run.waveIndex >= 1 &&
      room.wilds.size === 0 &&
      run.nextWaveAt === Infinity
    ) {
      if (run.waveIndex >= run.def.waves.length && run.bossSpawned) {
        this.endDungeonRun(run, 'victory');
        return;
      }
      run.nextWaveAt = now + run.def.waveDelayMs;
      this.sendDungeonState(room, run);
    }
  }

  private spawnDungeonWild(
    run: DungeonRun,
    room: Room,
    speciesId: WildEntity['speciesId'],
    level: number,
    point: TilePos,
    now: number,
    options: { boss?: boolean; hpMultiplier?: number } = {},
  ): WildEntity {
    const maxHp = Math.max(
      1,
      Math.round(wildMaxHp(speciesId, level) * run.scaling.enemyHpMultiplier * (options.hpMultiplier ?? 1)),
    );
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
      damageMultiplier: run.scaling.enemyDamageMultiplier,
      dungeonRunId: run.id,
      isBoss: options.boss ?? false,
      nextPulseAt: now + 8000,
    };
    room.wilds.set(wild.id, wild);
    this.broadcast(room, { type: 'wild:spawned', wild: toWildSpawn(wild) });
    return wild;
  }

  private spawnDungeonWave(run: DungeonRun, room: Room, now: number): void {
    const wave = run.def.waves[Math.min(run.waveIndex, run.def.waves.length) - 1];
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
    const point = run.def.spawnPoints[0];
    const wild = this.spawnDungeonWild(
      run,
      room,
      run.def.boss.speciesId,
      Math.max(run.def.boss.level, run.scaling.enemyLevel),
      point,
      now,
      { boss: true, hpMultiplier: 3 },
    );
    run.bossSpawnId = wild.id;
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
      if (outcome === 'victory') {
        money = run.def.rewards.money + (firstClearInfo?.firstClear ? run.def.firstClearBonus.money : 0);
        essences = run.def.rewards.essences + (firstClearInfo?.firstClear ? run.def.firstClearBonus.essences : 0);
        animabolas = run.def.rewards.animabolas + (firstClearInfo?.firstClear ? run.def.firstClearBonus.animabolas : 0);
        profile.money += money;
        profile.essences += essences;
        profile.animabolas += animabolas;
      }
      const notices: string[] = [];
      if (outcome === 'victory') this.grantPlayerXp(session, run.def.rewards.xp, notices);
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
        totalWaves: run.def.waves.length + 1,
        kills: run.kills,
        xpLost: 0,
        xpGained: outcome === 'victory' ? Math.round(run.def.rewards.xp * this.partyMultiplierFor(profile)) : 0,
        money,
        essences,
        animabolas,
        firstClear: firstClearInfo?.firstClear ?? false,
        altarRatio: run.altarMaxHp > 0 ? run.altarHp / run.altarMaxHp : 0,
        durationMs: now - run.startedAt,
      };
      this.send(session, { type: 'dungeon:result', result: summary });
      const ret = run.returns.get(profile.id);
      if (ret) this.relocatePlayer(session, ret.mapId, ret.channel, ret.x, ret.y, ret.dir);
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
    const town = MAPS['villa-raiz'];
    const channel = profile.channel <= town.channels ? profile.channel : 1;
    this.relocatePlayer(session, 'villa-raiz', channel, town.spawn.x, town.spawn.y, town.spawn.dir);
    this.sendNotice(session, 'Tu personaje cayó en combate. Ha despertado curado en Villa Raíz.', 'warn');
  }

  private tickCompanionSkills(session: Session, room: Room, now: number): void {
    const profile = session.profile!;
    if (profile.team.length === 0) return;

    for (const member of [...profile.team].sort((a, b) => (a.teamSlot ?? 0) - (b.teamSlot ?? 0))) {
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
        const received = 1 + passiveTotals(profile).healingReceived;
        const amount = Math.max(1, Math.round(companionHealAmount(member.speciesId, member.level) * received));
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
      nextMoveAt: 0,
      nextAttackAt: 0,
      expiresAt: now + room.wildTtlMs,
    };
  }

  /** Atajo de pruebas (no accesible por red): fija nivel/XP del personaje. */
  setLevelForTest(playerId: string, level: number, xp = 0): boolean {
    const session = this.activeByPlayerId.get(playerId);
    const profile = session?.profile;
    if (!session || !profile) return false;
    profile.level = Math.max(1, Math.min(10, Math.floor(level)));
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
