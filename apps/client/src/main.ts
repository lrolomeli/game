import '@fontsource/press-start-2p/400.css';
import '@fontsource/vt323/400.css';
import './style.css';
import Phaser from 'phaser';
import {
  getMap,
  getSkill,
  passiveTotals,
  skillDisplayName,
  skillCooldownWithPassives,
  type ClientMessage,
  type Direction,
  type PlayerEffectState,
  type PlayerProfile,
  type PartySnapshot,
  type RoomSnapshot,
  type ServerMessage,
} from '@game/shared';
import { MusicManager } from './audio';
import { EVENTS, type GameBridge, type InteractTarget } from './bridge';
import { loadKeybinds } from './keybinds';
import { NetClient } from './net';
import { BootScene } from './scenes/BootScene';
import { WorldScene } from './scenes/WorldScene';
import { GameUI, type AbilityStateView, type JoinData } from './ui';

const SESSION_KEY = 'raiz-session';
const KNOWN_ACCOUNT_KEY = 'raiz-known-account';

interface Session {
  token: string;
  name: string;
  channel: number;
}

type ConnectMode = 'join' | 'reconnect';

function generateToken(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function readStoredSession(): Session | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (typeof parsed.token !== 'string' || typeof parsed.name !== 'string' || typeof parsed.channel !== 'number') return null;
    return { token: parsed.token, name: parsed.name, channel: parsed.channel };
  } catch {
    return null;
  }
}

function writeStoredSession(session: Session): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* almacenamiento no disponible */
  }
}

function clearStoredSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* almacenamiento no disponible */
  }
}

function writeKnownAccount(session: Session): void {
  try {
    window.localStorage.setItem(KNOWN_ACCOUNT_KEY, JSON.stringify(session));
  } catch {
    /* almacenamiento no disponible */
  }
}

function cloneRoom(room: RoomSnapshot): RoomSnapshot {
  return {
    ...room,
    players: room.players.map((p) => ({ ...p })),
    wilds: room.wilds.map((w) => ({ ...w })),
    nodes: room.nodes.map((n) => ({ ...n })),
  };
}

/**
 * Controlador de la aplicación: conecta red, UI DOM, Phaser (mundo) y música.
 * Implementa GameBridge para la escena del mundo.
 */
class App implements GameBridge {
  private readonly ui: GameUI;
  private readonly music = new MusicManager();
  private readonly events = new Phaser.Events.EventEmitter();
  private game!: Phaser.Game;
  private net: NetClient | null = null;

  private session: Session | null = null;
  private profile: PlayerProfile | null = null;
  private room: RoomSnapshot | null = null;
  private seq = 0;
  private connecting = false;
  private reconnectInProgress = false;
  private awaitingWelcome = false;
  private pendingMode: ConnectMode = 'join';

  // Estado local de habilidades: efectos activos y enfriamientos con tiempos relativos.
  private effects: PlayerEffectState[] = [];
  private effectsAt = 0;
  private cooldowns: Record<string, number> = {};
  private cooldownsAt = 0;
  private party: PartySnapshot | null = null;
  private dungeonState: Extract<ServerMessage, { type: 'dungeon:state' }>['state'] | null = null;
  private keybinds: Record<string, string> = {};
  private readonly activeSummons = new Set<string>();

  constructor() {
    this.ui = new GameUI(document.getElementById('app')!, {
      onJoin: (data) => this.handleJoin(data),
      onQuickLogin: (account) => this.handleQuickLogin(account),
      onLogout: () => this.logout(),
      onReconnect: () => this.handleReconnect(),
      onVolumeChange: (volume) => this.music.setVolume(volume),
      onToggleMute: () => this.music.toggleMute(),
      onQuestAccept: (questId) => this.send({ type: 'quest:accept', questId }),
      onQuestClaim: (questId) => this.send({ type: 'quest:claim', questId }),
      onTeamEquip: (creatureId) => this.send({ type: 'team:equip', creatureId }),
      onTeamUnequip: (creatureId) => this.send({ type: 'team:unequip', creatureId }),
      onReviveCreature: (creatureId) => this.send({ type: 'creature:revive', creatureId }),
      onBuyBalls: (quantity) => this.send({ type: 'shop:buyBalls', quantity }),
      onBuyPotions: (quantity) => this.send({ type: 'shop:buyPotions', quantity }),
      onBuyManaPotions: (quantity) => this.send({ type: 'shop:buyManaPotions', quantity }),
      onBuyMaps: (quantity) => this.send({ type: 'shop:buyMaps', quantity }),
      onBuyRevives: (quantity) => this.send({ type: 'shop:buyRevives', quantity }),
      onUsePotion: () => {
        if (this.net?.isOpen && this.profile && !this.profile.downed) this.send({ type: 'potion:use' });
      },
      onUseManaPotion: () => {
        if (this.net?.isOpen && this.profile && !this.profile.downed) this.send({ type: 'mana-potion:use' });
      },
      onUseReturnMap: () => {
        if (this.net?.isOpen && this.profile && !this.profile.downed) this.send({ type: 'return:useMap' });
      },
      onUpgradeWeapon: () => this.send({ type: 'weapon:upgrade' }),
      onSkillLearn: (skillId) => {
        this.send({ type: 'ability:learn', skillId });
      },
      onAbilityCast: (skillId) => this.castAbility(skillId, this.profile?.dir ?? 'down'),
      onPartyInvite: (targetName) => {
        this.send({ type: 'party:invite', targetName });
      },
      onFriendAdd: (targetName) => {
        this.send({ type: 'friend:add', targetName });
      },
      onFriendRemove: (friendId) => {
        this.send({ type: 'friend:remove', friendId });
      },
      onInspectPlayer: (playerId) => {
        this.send({ type: 'player:inspect', playerId });
      },
      onAdminSetLevel: (level) => {
        this.send({ type: 'admin:setLevel', level });
      },
      onAdminSetRole: (role) => {
        this.send({ type: 'admin:setRole', role });
      },
      onAdminGod: (enabled) => {
        this.send({ type: 'admin:god', enabled });
      },
      onAdminKillAll: () => {
        this.send({ type: 'admin:killAll' });
      },
      onAdminTeleport: (mapId) => {
        this.send({ type: 'admin:teleport', mapId });
      },
      onAdminHeal: () => {
        this.send({ type: 'admin:heal' });
      },
      onAdminMana: () => {
        this.send({ type: 'admin:mana' });
      },
      onAdminResources: () => {
        this.send({ type: 'admin:resources' });
      },
      onAdminRequestPlayers: () => {
        this.send({ type: 'admin:players' });
      },
      onAdminMaxSkills: () => {
        this.send({ type: 'admin:maxSkills' });
      },
      onAdminTeleportToPlayer: (playerId) => {
        this.send({ type: 'admin:teleportToPlayer', playerId });
      },
      onAdminTeleportPlayerToMe: (playerId) => {
        this.send({ type: 'admin:teleportPlayerToMe', playerId });
      },
      onKeybindsChanged: (binds) => {
        this.keybinds = { ...binds };
      },
      onPartyRespond: (fromId, accept) => {
        this.send({ type: 'party:respond', fromId, accept });
      },
      onPartyLeave: () => {
        this.send({ type: 'party:leave' });
      },
      onPartyKick: (playerId) => {
        this.send({ type: 'party:kick', playerId });
      },
      onChatSend: (text) => {
        this.send({ type: 'chat:send', text });
      },
      onDungeonLeave: () => {
        this.send({ type: 'dungeon:leave' });
      },
      onDungeonEnter: (dungeonId) => {
        this.send({ type: 'dungeon:enter', dungeonId });
      },
    });
    this.music.onStateChange = (state) => this.ui.updateMusic(state);
    this.ui.updateMusic(this.music.getState());
    // Reloj de la barra de habilidades: enfriamientos y duración de buffs a 10 fps.
    window.setInterval(() => {
      if (this.profile) {
        this.ui.updateAbilityState(this.getAbilityView());
        this.ui.updateMinimap();
      }
    }, 100);

    // El primer clic o tecla en la pantalla de registro desbloquea el AudioContext
    // (política de autoplay de los navegadores) y arranca el tema del menú.
    const unlockAudio = (): void => {
      void this.music.unlock();
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio);
  }

  async start(): Promise<void> {
    try {
      await Promise.all([
        document.fonts.load('8px "Press Start 2P"'),
        document.fonts.load('20px "VT323"'),
      ]);
    } catch {
      /* las fuentes son opcionales */
    }
    this.createGame();
    this.music.setZone('menu');
    (window as unknown as { __RAIZ__?: unknown }).__RAIZ__ = {
      snapshot: () => {
        const world = this.game.scene.getScene('World') as WorldScene | null;
        return structuredClone({
          profile: this.profile,
          room: this.room,
          world: world && typeof world.getDebugInfo === 'function' ? world.getDebugInfo() : null,
          music: this.music.getState(),
          modalOpen: this.ui.hasBlockingModal(),
          joinVisible: this.ui.joinScreenVisible(),
          abilities: this.getAbilityView(),
          party: this.party,
          dungeon: this.dungeonState,
        });
      },
    };
  }

  private createGame(): void {
    const app = this;
    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game-root',
      width: 960,
      height: 540,
      backgroundColor: '#17261f',
      pixelArt: true,
      roundPixels: true,
      banner: false,
      audio: { noAudio: true },
      // RESIZE: el canvas llena #stage (sin letterboxing) y la cámara ajusta su zoom.
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.NO_CENTER,
        width: 960,
        height: 540,
      },
      scene: [BootScene, WorldScene],
      callbacks: {
        preBoot: (game) => {
          game.registry.set('bridge', app);
          game.registry.set('events', app.events);
        },
      },
    });
  }

  /* ---------------------------------- Conexión ---------------------------------- */

  private handleJoin(data: JoinData): void {
    if (this.connecting || this.profile) return;
    this.connecting = true;
    void this.music.unlock();

    const stored = readStoredSession();
    // En modo «Ya tengo personaje» siempre se valida la clave; en «Crear» se reutiliza la sesión de esta pestaña.
    const reuse = !data.login && stored && stored.name === data.name ? stored.token : null;
    const session: Session = { token: reuse ?? generateToken(), name: data.name, channel: data.channel };
    this.session = session;
    this.pendingMode = 'join';
    void this.openConnection(session, 'join', data);
  }

  private handleQuickLogin(account: Session): void {
    if (this.connecting || this.profile) return;
    this.connecting = true;
    void this.music.unlock();
    const session: Session = { token: account.token, name: account.name, channel: account.channel };
    this.session = session;
    this.pendingMode = 'join';
    void this.openConnection(session, 'join');
  }

  private logout(): void {
    if (this.profile) {
      writeKnownAccount({ token: this.profile.id, name: this.profile.name, channel: this.profile.channel });
    }
    const net = this.net;
    this.net = null;
    net?.close();
    clearStoredSession();
    this.profile = null;
    this.room = null;
    this.session = null;
    this.effects = [];
    this.cooldowns = {};
    this.activeSummons.clear();
    this.party = null;
    this.dungeonState = null;
    this.connecting = false;
    this.reconnectInProgress = false;
    this.awaitingWelcome = false;
    this.events.emit(EVENTS.worldReload);
    this.ui.logoutToJoin();
    this.music.setZone('menu');
  }

  private handleReconnect(): void {
    if (this.reconnectInProgress || !this.session) return;
    this.reconnectInProgress = true;
    void this.music.unlock();
    this.pendingMode = 'reconnect';
    void this.openConnection(this.session, 'reconnect');
  }

  private async openConnection(session: Session, mode: ConnectMode, creation?: JoinData): Promise<void> {
    this.net?.close();
    this.net = null;
    this.awaitingWelcome = true;
    const net = new NetClient({
      onMessage: (message) => this.onMessage(message, net),
      onClose: (event) => this.onSocketClose(net, mode, event),
      onError: () => undefined,
    });
    this.net = net;
    try {
      await net.connect();
    } catch {
      if (this.net !== net) return;
      this.net = null;
      this.awaitingWelcome = false;
      this.handleConnectFailure(mode, 'No se pudo conectar con el servidor. ¿Está levantado `npm run dev`?');
      return;
    }
    if (this.net !== net) return;
    const p = this.profile;
    net.send({
      type: 'hello',
      token: session.token,
      name: mode === 'join' ? (creation?.name ?? session.name) : session.name,
      channel: session.channel,
      gender: creation?.gender ?? p?.gender ?? 'male',
      appearance: creation?.appearance ?? p?.appearance ?? 0,
      role: creation?.role ?? p?.role ?? 'warrior',
      ...(creation?.pin ? { pin: creation.pin } : {}),
      ...(creation?.login ? { login: true } : {}),
    });
  }

  private handleConnectFailure(mode: ConnectMode, message: string): void {
    this.connecting = false;
    this.reconnectInProgress = false;
    if (mode === 'join') {
      this.ui.joinFailed(message);
    } else {
      this.ui.showDisconnected(message);
    }
  }

  private onSocketClose(net: NetClient, mode: ConnectMode, event: CloseEvent): void {
    if (this.net !== net) return;
    this.net = null;
    if (this.awaitingWelcome) {
      this.awaitingWelcome = false;
      this.handleConnectFailure(
        mode,
        mode === 'join'
          ? 'Se perdió la conexión antes de entrar. Inténtalo de nuevo.'
          : 'No se pudo reconectar con el servidor.',
      );
      return;
    }
    if (this.profile) {
      this.ui.showDisconnected(
        event.code === 1000
          ? 'El servidor cerró la conexión. Vuelve a entrar para continuar.'
          : 'Se perdió la conexión con el servidor. Tu progreso guardado está a salvo; vuelve a entrar para continuar.',
      );
    }
  }

  private send(message: ClientMessage): boolean {
    if (!this.net || !this.net.isOpen) return false;
    // La UI sólo envía acciones de modales/tienda; si no hay sesión, se ignora.
    this.net.send(message);
    return true;
  }

  /* ---------------------------------- Mensajes del servidor ---------------------------------- */

  private onMessage(message: ServerMessage, from: NetClient): void {
    if (from !== this.net) return;

    if (message.type === 'error') {
      this.handleServerError(message.code, message.message);
      return;
    }
    if (message.type === 'welcome') {
      this.handleWelcome(message);
      return;
    }
    if (message.type === 'notice') {
      this.ui.toast(message.message, message.tone ?? 'info');
      return;
    }
    if (!this.profile) return;

    switch (message.type) {
      case 'profile':
        this.applyProfile(message.profile);
        break;

      case 'map:changed':
        this.ui.closeModalOnMapChange();
        this.activeSummons.clear();
        this.room = cloneRoom(message.room);
        this.ui.updateRoom(this.room);
        this.events.emit(EVENTS.worldReload);
        this.music.setZone(getMap(this.room.mapId).music);
        break;

      case 'player:joined': {
        if (!this.room) break;
        if (!this.room.players.some((p) => p.id === message.player.id)) this.room.players.push({ ...message.player });
        this.ui.updateRoom(this.room);
        this.events.emit(EVENTS.playerJoined, message.player);
        break;
      }

      case 'player:left': {
        if (!this.room) break;
        this.room.players = this.room.players.filter((p) => p.id !== message.playerId);
        this.ui.updateRoom(this.room);
        this.events.emit(EVENTS.playerLeft, message.playerId);
        break;
      }

      case 'player:moved': {
        if (!this.room) break;
        const player = this.room.players.find((p) => p.id === message.playerId);
        if (player) {
          player.x = message.x;
          player.y = message.y;
          player.dir = message.dir;
        }
        this.events.emit(EVENTS.playerMoved, message);
        break;
      }

      case 'admin:players':
        this.ui.updateAdminPlayers(message.players);
        break;

      case 'chat:message':
        this.ui.pushChatMessage(message);
        this.events.emit(EVENTS.chatMessage, message);
        break;

      case 'player:faced': {
        if (!this.room) break;
        const player = this.room.players.find((p) => p.id === message.playerId);
        if (player) player.dir = message.dir;
        this.events.emit(EVENTS.playerFaced, { playerId: message.playerId, dir: message.dir });
        break;
      }

      case 'player:corrected': {
        if (!this.profile) break;
        this.profile.x = message.x;
        this.profile.y = message.y;
        this.profile.dir = message.dir;
        this.events.emit(EVENTS.localCorrect, { x: message.x, y: message.y, dir: message.dir });
        break;
      }

      case 'wild:spawned': {
        if (!this.room) break;
        if (!this.room.wilds.some((wild) => wild.id === message.wild.id)) this.room.wilds.push({ ...message.wild });
        this.events.emit(EVENTS.wildSpawned, message.wild);
        break;
      }

      case 'wild:attacked':
        this.events.emit(EVENTS.wildAttacked, message);
        break;

      case 'wild:updated': {
        if (!this.room) break;
        const index = this.room.wilds.findIndex((wild) => wild.id === message.wild.id);
        if (index >= 0) this.room.wilds[index] = { ...message.wild };
        this.events.emit(EVENTS.wildUpdated, message.wild);
        break;
      }

      case 'wild:moved': {
        if (!this.room) break;
        const wild = this.room.wilds.find((w) => w.id === message.spawnId);
        if (wild) {
          wild.x = message.x;
          wild.y = message.y;
          wild.dir = message.dir;
        }
        this.events.emit(EVENTS.wildMoved, message);
        break;
      }

      case 'wild:removed': {
        if (!this.room) break;
        this.room.wilds = this.room.wilds.filter((wild) => wild.id !== message.spawnId);
        this.events.emit(EVENTS.wildRemoved, { spawnId: message.spawnId, reason: message.reason });
        break;
      }

      case 'node:updated': {
        if (!this.room) break;
        const index = this.room.nodes.findIndex((node) => node.id === message.node.id);
        if (index >= 0) this.room.nodes[index] = { ...message.node };
        this.events.emit(EVENTS.nodeUpdated, message.node);
        break;
      }

      case 'portal:updated': {
        if (!this.room) break;
        this.room.portal = message.portal;
        this.ui.updateRoom(this.room);
        this.events.emit(EVENTS.portalUpdated, message.portal);
        break;
      }

      case 'player:attacked':
        this.events.emit(EVENTS.playerAttacked, message);
        break;

      case 'player:hurt':
        this.events.emit(EVENTS.playerHurt, message);
        break;

      case 'skill:triggered':
        this.events.emit(EVENTS.skillTriggered, message);
        break;

      case 'capture:result':
        this.events.emit(EVENTS.captureResult, message);
        break;

      case 'ability:cast':
        this.events.emit(EVENTS.abilityCast, message);
        break;

      case 'party:updated':
        this.party = message.party;
        this.ui.updateParty(message.party);
        break;

      case 'party:invited':
        this.ui.showPartyInvite(message.fromId, message.fromName, message.fromRole);
        break;

      case 'friends:updated':
        this.ui.updateFriends(message.friends);
        break;

      case 'player:profile':
        this.ui.showPlayerProfile(message.profile);
        break;

      case 'dungeon:state':
        this.dungeonState = message.state;
        this.ui.updateDungeonState(message.state);
        this.events.emit(EVENTS.dungeonState, message.state);
        break;

      case 'dungeon:result':
        this.dungeonState = null;
        this.ui.updateDungeonState(null);
        this.events.emit(EVENTS.dungeonState, null);
        this.ui.showDungeonResult(message.result);
        break;

      case 'summon:spawned':
        if (message.summon.ownerId === this.profile?.id) this.activeSummons.add(message.summon.id);
        this.events.emit(EVENTS.summonSpawned, message.summon);
        break;

      case 'summon:removed':
        this.activeSummons.delete(message.summonId);
        this.events.emit(EVENTS.summonRemoved, message);
        break;

      case 'summon:moved':
        this.events.emit(EVENTS.summonMoved, message);
        break;

      case 'summon:attacked':
        this.events.emit(EVENTS.summonAttacked, message);
        break;

      case 'effects:updated':
        this.effects = message.effects.map((effect) => ({ ...effect }));
        this.effectsAt = Date.now();
        this.cooldowns = { ...message.cooldowns };
        this.cooldownsAt = Date.now();
        this.ui.updateAbilityState(this.getAbilityView());
        break;

      default:
        break;
    }
  }

  private handleWelcome(message: Extract<ServerMessage, { type: 'welcome' }>): void {
    this.awaitingWelcome = false;
    this.connecting = false;
    this.reconnectInProgress = false;
    this.seq = 0;
    this.profile = message.profile;
    this.room = cloneRoom(message.room);
    this.effects = [];
    this.effectsAt = Date.now();
    this.cooldowns = {};
    this.cooldownsAt = Date.now();
    this.activeSummons.clear();
    this.party = null;
    this.dungeonState = null;
    this.ui.updateParty(null);
    this.ui.updateDungeonState(null);
    this.session = { token: message.profile.id, name: message.profile.name, channel: message.profile.channel };
    this.keybinds = loadKeybinds(message.profile.role);
    writeStoredSession(this.session);
    writeKnownAccount(this.session);
    this.ui.enterWorld(message.profile, this.room, message.newCharacter, message.starter);
    this.ui.updateAbilityState(this.getAbilityView());
    this.events.emit(EVENTS.worldReload);
    // La cabina aparece al entrar al mundo y cambia el tamaño de #stage: reajusta el canvas y el zoom.
    this.game.scale.refresh();
    this.music.setZone(getMap(message.profile.mapId).music);
  }

  private applyProfile(profile: PlayerProfile): void {
    const previousLevel = this.profile?.level ?? 0;
    const previousRole = this.profile?.role;
    const wasClassless = this.profile?.weapon === 'basic';
    this.profile = profile;
    const classChanged =
      (Boolean(previousRole) && previousRole !== profile.role) ||
      (wasClassless && profile.weapon !== 'basic');
    if (classChanged && this.room) this.events.emit(EVENTS.worldReload);
    if (previousRole && previousRole !== profile.role) this.keybinds = loadKeybinds(profile.role);
    if (Object.keys(this.keybinds).length === 0) this.keybinds = loadKeybinds(profile.role);
    if (this.session) {
      this.session = { token: profile.id, name: profile.name, channel: profile.channel };
      writeStoredSession(this.session);
      writeKnownAccount(this.session);
    }
    this.ui.updateProfile(profile);
    this.ui.updateAbilityState(this.getAbilityView());
    if (previousLevel > 0 && profile.level > previousLevel) {
      this.events.emit(EVENTS.levelUp, { level: profile.level, playerId: profile.id });
    }
  }

  /* ---------------------------------- Habilidades ---------------------------------- */

  /** Vista de efectos y enfriamientos con tiempos restantes ya descontados. */
  private getAbilityView(): AbilityStateView {
    const now = Date.now();
    const effects = this.effects
      .map((effect) => ({ ...effect, remainingMs: effect.remainingMs - (now - this.effectsAt) }))
      .filter((effect) => effect.remainingMs > 0);
    const cooldowns: Record<string, number> = {};
    for (const [skillId, remaining] of Object.entries(this.cooldowns)) {
      const left = remaining - (now - this.cooldownsAt);
      if (left > 0) cooldowns[skillId] = left;
    }
    return { effects, cooldowns };
  }

  /** Envía ability:cast si la habilidad está aprendida y lista; el servidor valida igualmente. */
  castAbility(skillId: string, dir: Direction): void {
    if (this.isWorldLocked()) return;
    const profile = this.profile;
    if (!profile) return;
    const def = getSkill(skillId);
    if (!def || def.kind !== 'active') return;
    const displayName = skillDisplayName(def, profile.role);
    if (profile.level < def.unlockLevel) {
      this.ui.toast(`«${displayName}» se desbloquea en el nivel ${def.unlockLevel}.`, 'warn');
      return;
    }
    const rank = profile.skills[skillId] ?? 0;
    if (rank < 1) {
      this.ui.toast(`Aprende «${displayName}» en Habilidades (K) para usar esta habilidad.`, 'warn');
      return;
    }
    const view = this.getAbilityView();
    const isSummonSkill = def.effects.some((effect) => effect.kind === 'summon');
    const recalling = isSummonSkill && this.activeSummons.size > 0;
    if (!recalling && (view.cooldowns[skillId] ?? 0) > 0) return;
    const facing = def.target === 'direction' || def.id === 'ataque-multiple' ? dir : undefined;
    this.profile = { ...profile, dir };
    const sent = this.send({ type: 'ability:cast', skillId, ...(facing ? { dir: facing } : {}) });
    if (!sent) return;
    if (recalling) return;
    // Respuesta inmediata en la barra; el servidor confirma el enfriamiento real con effects:updated.
    this.cooldowns = { ...view.cooldowns, [skillId]: skillCooldownWithPassives(profile, def, rank) };
    this.cooldownsAt = Date.now();
    this.ui.updateAbilityState(this.getAbilityView());
  }

  private handleServerError(_code: string, message: string): void {
    if (this.awaitingWelcome) {
      this.awaitingWelcome = false;
      this.net?.close();
      this.net = null;
      this.handleConnectFailure(this.pendingMode, message);
      return;
    }
    this.ui.toast(message, 'warn');
    this.ui.ackModal();
    try {
      const world = this.game.scene.getScene('World') as WorldScene | null;
      world?.refreshPromptSoon?.();
    } catch {
      /* la escena aún no existe */
    }
  }

  /* ---------------------------------- GameBridge ---------------------------------- */

  isWorldLocked(): boolean {
    return (
      !this.net?.isOpen ||
      !this.profile ||
      !this.room ||
      this.ui.hasBlockingModal() ||
      this.ui.isChatOpen() ||
      this.profile.downed
    );
  }

  getRoom(): RoomSnapshot | null {
    return this.room;
  }

  getLocalPlayer(): PlayerProfile | null {
    return this.profile;
  }

  sendMove(x: number, y: number, dir: Direction): void {
    if (this.isWorldLocked()) return;
    this.seq += 1;
    if (this.profile) {
      this.profile.x = x;
      this.profile.y = y;
      this.profile.dir = dir;
    }
    this.send({ type: 'move', seq: this.seq, x, y, dir });
  }

  sendFace(dir: Direction): void {
    if (this.isWorldLocked()) return;
    if (this.profile) this.profile.dir = dir;
    this.send({ type: 'face', dir });
  }

  getMoveSpeedMultiplier(): number {
    let mult = 1;
    for (const effect of this.getAbilityView().effects) {
      if (effect.kind === 'haste') mult = Math.max(mult, effect.value);
    }
    return mult;
  }

  getLocalEffectKinds(): string[] {
    return this.getAbilityView().effects.map((effect) => effect.kind);
  }

  getAttackSpeedMultiplier(): number {
    const profile = this.profile;
    if (!profile) return 1;
    let active = 0;
    for (const effect of this.getAbilityView().effects) {
      if (effect.kind === 'attack_speed') active = Math.max(active, effect.value);
    }
    const bonus = passiveTotals(profile).attackSpeed + active;
    return Math.max(0.2, Math.min(3, 1 + bonus));
  }

  sendAttack(dir: Direction): void {
    if (this.isWorldLocked()) return;
    this.send({ type: 'attack', dir });
  }

  sendSecondaryAttack(dir: Direction): void {
    if (this.isWorldLocked()) return;
    this.send({ type: 'attack', dir, secondary: true });
  }

  inspectPlayer(playerId: string): void {
    if (!this.net?.isOpen) return;
    this.send({ type: 'player:inspect', playerId });
  }

  getSkillKeybinds(): Record<string, string> {
    return this.keybinds;
  }

  setPrompt(target: InteractTarget | null): void {
    this.ui.setPrompt(target);
  }

  interact(target: InteractTarget): void {
    if (this.isWorldLocked()) return;
    if (target.kind === 'wild') {
      this.send({ type: 'wild:capture', spawnId: target.id });
    } else if (target.kind === 'node') {
      this.send({ type: 'node:collect', nodeId: target.id });
    } else if (target.kind === 'npc') {
      if (target.npcKind === 'board') this.ui.openBoard();
      else if (target.npcKind === 'healer') this.send({ type: 'heal:request' });
      else if (target.npcKind === 'shop') this.ui.openShop('shop');
      else if (target.npcKind === 'trainer') this.ui.openTrainer();
      else if (target.npcKind === 'dungeon') this.ui.openDungeon(target.dungeonId);
      else if (target.npcKind === 'dungeon-exit') this.ui.openLeaveDungeon();
      else this.ui.openShop('forge');
    }
  }
}

void new App().start();
