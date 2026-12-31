import Phaser from 'phaser';
import {
  ROLES,
  SECONDARY_ATTACK_COOLDOWN_MS,
  SECONDARY_ATTACK_LEVEL,
  SPECIES,
  TILE_INDEX,
  TILE_LEGEND,
  TILE_SIZE,
  WEAPONS,
  activeHotbarSkills,
  canCaptureWild,
  exitAt,
  fieldCaptureChance,
  getMap,
  getSkill,
  getTheme,
  isAdjacent,
  isWalkable,
  offsetTile,
  passiveTotals,
  type ActiveEffectKind,
  type AttackHit,
  type Direction,
  type RoleId,
  type DungeonStateSnapshot,
  type WorldPortalSnapshot,
  type SpecialAttackPattern,
  type Gender,
  type GameMapDef,
  type MapId,
  type NodeState,
  type PlayerProfile,
  type PublicPlayer,
  type RoomSnapshot,
  type SpeciesId,
  type WildSpawn,
  type WeaponId,
} from '@game/shared';
import {
  EVENTS,
  type GameBridge,
  type InteractTarget,
} from '../bridge';
import { baseFrame, playerTexture, walkAnimKey, wildAnimKey } from './BootScene';
import { normalizeKeybindKey } from '../keybinds';

const STEP_MS = 155;
const WILD_STEP_MS = 240;
const GROUND_OFFSET_Y = 6;

interface LocalView {
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  texture: string;
  gender: Gender;
  appearance: number;
  role?: RoleId;
  x: number;
  y: number;
  dir: Direction;
  moving: boolean;
  traveling: boolean;
  tween: Phaser.Tweens.Tween | null;
  nextAttackAt: number;
}

interface RemoteView {
  id: string;
  name: string;
  gender: Gender;
  appearance: number;
  role?: RoleId;
  texture: string;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  x: number;
  y: number;
  dir: Direction;
  queue: Array<{ x: number; y: number; dir: Direction }>;
  moving: boolean;
  tween: Phaser.Tweens.Tween | null;
}

interface WildView {
  id: string;
  speciesId: SpeciesId;
  level: number;
  hp: number;
  maxHp: number;
  aggro: boolean;
  boss: boolean;
  scale: number;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  barBg: Phaser.GameObjects.Rectangle;
  barFill: Phaser.GameObjects.Rectangle;
  x: number;
  y: number;
  dir: Direction;
  queue: Array<{ x: number; y: number; dir: Direction }>;
  moving: boolean;
  tween: Phaser.Tweens.Tween | null;
}

interface MovePayload {
  playerId: string;
  seq: number;
  x: number;
  y: number;
  dir: Direction;
}

interface AttackPayload {
  playerId: string;
  weapon: WeaponId;
  dir: Direction;
  secondary?: boolean;
  hits: AttackHit[];
}

interface SkillPayload {
  playerId: string;
  creatureId: string;
  speciesId: SpeciesId;
  kind: 'attack' | 'heal' | 'shield';
  hits?: AttackHit[];
  heal?: number;
  shield?: number;
  durationMs?: number;
}

interface HurtPayload {
  playerId: string;
  damage: number;
  absorbed: number;
  hp: number;
}

interface SummonSnapshotPayload {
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

interface SummonView {
  id: string;
  ownerId: string;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  x: number;
  y: number;
}

interface SummonAttackedPayload {
  summonId: string;
  ownerId: string;
  hits: AttackHit[];
}

interface CapturePayload {
  playerId: string;
  spawnId: string;
  success: boolean;
  chance: number;
}

interface AbilityCastPayload {
  playerId: string;
  skillId: string;
  dir?: Direction;
  kind?: ActiveEffectKind | 'special_attack';
  hits?: AttackHit[];
  heal?: number;
  shield?: number;
  haste?: number;
  damageBuff?: number;
  durationMs?: number;
  pattern?: SpecialAttackPattern;
  color?: string;
  tick?: boolean;
}

/**
 * Escena del mundo: tilemap, jugador local con predicción, jugadores remotos,
 * criaturas con HP/IA, combate de acción con armas, efectos y prompts.
 */
export class WorldScene extends Phaser.Scene {
  private bridge!: GameBridge;
  private bus!: Phaser.Events.EventEmitter;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;

  private mapId: MapId | null = null;
  private channel = 1;
  private local: LocalView | null = null;
  private readonly remotes = new Map<string, RemoteView>();
  private readonly wildViews = new Map<string, WildView>();
  private readonly summonViews = new Map<string, SummonView>();
  private readonly nodeViews = new Map<string, Phaser.GameObjects.Image>();
  private readonly runeViews = new Map<string, Phaser.GameObjects.Image>();
  private readonly runeLabelViews = new Map<string, Phaser.GameObjects.Text>();
  private readonly portalViews = new Map<string, Phaser.GameObjects.Image>();
  private readonly eventViews = new Map<string, Phaser.GameObjects.Image>();
  private readonly rockViews = new Map<string, Phaser.GameObjects.Graphics>();
  private readonly plateViews = new Map<string, Phaser.GameObjects.Image>();
  private readonly pathViews = new Map<string, Phaser.GameObjects.Graphics>();
  private readonly worldPortalViews: Phaser.GameObjects.GameObject[] = [];

  private currentTarget: InteractTarget | null = null;
  private currentTargetSig = '';
  private promptHidden = true;
  private lastRemoteClickId: string | null = null;
  private lastRemoteClickAt = 0;
  private readonly pressedKeys = new Set<string>();
  private keyQueue: string[] = [];

  private readonly onDomKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = normalizeKeybindKey(event.key);
    const binds = this.bridge.getSkillKeybinds();
    if (!Object.values(binds).includes(key)) return;
    if (this.bridge.isWorldLocked()) return;
    event.preventDefault();
    if (!this.pressedKeys.has(key)) {
      this.pressedKeys.add(key);
      if (!event.repeat) this.keyQueue.push(key);
    }
  };

  private readonly onDomKeyUp = (event: KeyboardEvent): void => {
    this.pressedKeys.delete(normalizeKeybindKey(event.key));
  };

  constructor() {
    super('World');
  }

  create(): void {
    this.bridge = this.registry.get('bridge') as GameBridge;
    this.bus = this.registry.get('events') as Phaser.Events.EventEmitter;
    const keyboard = this.input.keyboard;
    if (keyboard) {
      // enableCapture=false: Phaser NO debe hacer preventDefault global; si no,
      // las letras WASDE y Espacio no se pueden escribir en los inputs del DOM.
      const add = (code: number): Phaser.Input.Keyboard.Key => keyboard.addKey(code, false, false);
      this.keys = {
        up: add(Phaser.Input.Keyboard.KeyCodes.UP),
        down: add(Phaser.Input.Keyboard.KeyCodes.DOWN),
        left: add(Phaser.Input.Keyboard.KeyCodes.LEFT),
        right: add(Phaser.Input.Keyboard.KeyCodes.RIGHT),
        w: add(Phaser.Input.Keyboard.KeyCodes.W),
        s: add(Phaser.Input.Keyboard.KeyCodes.S),
        a: add(Phaser.Input.Keyboard.KeyCodes.A),
        d: add(Phaser.Input.Keyboard.KeyCodes.D),
        attack: add(Phaser.Input.Keyboard.KeyCodes.SPACE),
        attackJ: add(Phaser.Input.Keyboard.KeyCodes.J),
        secondaryAttack: add(Phaser.Input.Keyboard.KeyCodes.R),
        interact: add(Phaser.Input.Keyboard.KeyCodes.E),
        one: add(Phaser.Input.Keyboard.KeyCodes.ONE),
        two: add(Phaser.Input.Keyboard.KeyCodes.TWO),
        three: add(Phaser.Input.Keyboard.KeyCodes.THREE),
        four: add(Phaser.Input.Keyboard.KeyCodes.FOUR),
        five: add(Phaser.Input.Keyboard.KeyCodes.FIVE),
        six: add(Phaser.Input.Keyboard.KeyCodes.SIX),
        seven: add(Phaser.Input.Keyboard.KeyCodes.SEVEN),
        eight: add(Phaser.Input.Keyboard.KeyCodes.EIGHT),
        nine: add(Phaser.Input.Keyboard.KeyCodes.NINE),
        zero: add(Phaser.Input.Keyboard.KeyCodes.ZERO),
        z: add(Phaser.Input.Keyboard.KeyCodes.Z),
        x: add(Phaser.Input.Keyboard.KeyCodes.X),
      };
    }

    this.bus.on(EVENTS.worldReload, this.handleReload, this);
    this.bus.on(EVENTS.localCorrect, this.handleCorrect, this);
    this.bus.on(EVENTS.playerJoined, this.handlePlayerJoined, this);
    this.bus.on(EVENTS.playerLeft, this.handlePlayerLeft, this);
    this.bus.on(EVENTS.playerMoved, this.handlePlayerMoved, this);
    this.bus.on(EVENTS.playerFaced, this.handlePlayerFaced, this);
    this.bus.on(EVENTS.wildSpawned, this.handleWildSpawned, this);
    this.bus.on(EVENTS.wildUpdated, this.handleWildUpdated, this);
    this.bus.on(EVENTS.wildAttacked, this.handleWildAttacked, this);
    this.bus.on(EVENTS.wildMoved, this.handleWildMoved, this);
    this.bus.on(EVENTS.wildRemoved, this.handleWildRemoved, this);
    this.bus.on(EVENTS.nodeUpdated, this.handleNodeUpdated, this);
    this.bus.on(EVENTS.playerAttacked, this.handlePlayerAttacked, this);
    this.bus.on(EVENTS.playerHurt, this.handlePlayerHurt, this);
    this.bus.on(EVENTS.skillTriggered, this.handleSkillTriggered, this);
    this.bus.on(EVENTS.abilityCast, this.handleAbilityCast, this);
    this.bus.on(EVENTS.summonSpawned, this.handleSummonSpawned, this);
    this.bus.on(EVENTS.summonRemoved, this.handleSummonRemoved, this);
    this.bus.on(EVENTS.summonMoved, this.handleSummonMoved, this);
    this.bus.on(EVENTS.summonAttacked, this.handleSummonAttacked, this);
    this.bus.on(EVENTS.captureResult, this.handleCaptureResult, this);
    this.bus.on(EVENTS.levelUp, this.handleLevelUp, this);
    this.bus.on(EVENTS.dungeonState, this.handleDungeonState, this);
    this.bus.on(EVENTS.portalUpdated, this.renderWorldPortal, this);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.handleScaleResize, this);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.bus.off(EVENTS.worldReload, this.handleReload, this);
      this.bus.off(EVENTS.localCorrect, this.handleCorrect, this);
      this.bus.off(EVENTS.playerJoined, this.handlePlayerJoined, this);
      this.bus.off(EVENTS.playerLeft, this.handlePlayerLeft, this);
      this.bus.off(EVENTS.playerMoved, this.handlePlayerMoved, this);
      this.bus.off(EVENTS.playerFaced, this.handlePlayerFaced, this);
      this.bus.off(EVENTS.wildSpawned, this.handleWildSpawned, this);
      this.bus.off(EVENTS.wildUpdated, this.handleWildUpdated, this);
      this.bus.off(EVENTS.wildAttacked, this.handleWildAttacked, this);
      this.bus.off(EVENTS.wildMoved, this.handleWildMoved, this);
      this.bus.off(EVENTS.wildRemoved, this.handleWildRemoved, this);
      this.bus.off(EVENTS.nodeUpdated, this.handleNodeUpdated, this);
      this.bus.off(EVENTS.playerAttacked, this.handlePlayerAttacked, this);
      this.bus.off(EVENTS.playerHurt, this.handlePlayerHurt, this);
      this.bus.off(EVENTS.skillTriggered, this.handleSkillTriggered, this);
      this.bus.off(EVENTS.abilityCast, this.handleAbilityCast, this);
      this.bus.off(EVENTS.summonSpawned, this.handleSummonSpawned, this);
      this.bus.off(EVENTS.summonRemoved, this.handleSummonRemoved, this);
      this.bus.off(EVENTS.summonMoved, this.handleSummonMoved, this);
      this.bus.off(EVENTS.summonAttacked, this.handleSummonAttacked, this);
      this.bus.off(EVENTS.captureResult, this.handleCaptureResult, this);
      this.bus.off(EVENTS.levelUp, this.handleLevelUp, this);
      this.bus.off(EVENTS.dungeonState, this.handleDungeonState, this);
      this.bus.off(EVENTS.portalUpdated, this.renderWorldPortal, this);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleScaleResize, this);
      window.removeEventListener('keydown', this.onDomKeyDown);
      window.removeEventListener('keyup', this.onDomKeyUp);
    });

    window.addEventListener('keydown', this.onDomKeyDown);
    window.addEventListener('keyup', this.onDomKeyUp);

    this.cameras.main.setBackgroundColor('#17261f');
    const room = this.bridge.getRoom();
    if (room && this.bridge.getLocalPlayer()) this.loadMap(room);
  }

  override update(): void {
    if (!this.local || !this.mapId) return;
    const locked = this.bridge.isWorldLocked();

    if (locked) {
      if (!this.promptHidden) {
        this.bridge.setPrompt(null);
        this.promptHidden = true;
        this.currentTarget = null;
        this.currentTargetSig = '';
      }
      return;
    }

    const local = this.local;
    const dir = this.wantedDirection();
    if (dir && local.dir !== dir) this.faceLocal(dir);
    if (dir && !local.moving && !local.traveling) this.tryStep(dir);

    const interactPressed = Phaser.Input.Keyboard.JustDown(this.keys.interact);
    if (interactPressed && !local.moving && this.currentTarget && this.currentTarget.kind !== 'info') {
      this.bridge.interact(this.currentTarget);
    }

    const profile = this.bridge.getLocalPlayer();
    const binds = this.bridge.getSkillKeybinds();
    const skillsByKey = new Map<string, string[]>();
    for (const [skillId, key] of Object.entries(binds)) {
      if (!key) continue;
      const list = skillsByKey.get(key) ?? [];
      list.push(skillId);
      skillsByKey.set(key, list);
    }
    for (const key of this.keyQueue) {
      const skillIds = skillsByKey.get(key) ?? [];
      for (const skillId of skillIds) {
        if (skillId === 'ataque-primario') continue;
        const def = getSkill(skillId);
        if (!def) continue;
        if (profile && profile.level < def.unlockLevel) {
          this.bridge.interact({ kind: 'info', label: `«${def.name}» se desbloquea en el nivel ${def.unlockLevel}` });
          continue;
        }
        this.bridge.castAbility(skillId, local.dir);
      }
    }
    this.keyQueue.length = 0;
    const primaryKey = Object.entries(binds).find(([skillId]) => skillId === 'ataque-primario')?.[1];
    if (
      primaryKey &&
      this.pressedKeys.has(primaryKey) &&
      !local.moving &&
      !local.traveling &&
      this.time.now >= local.nextAttackAt
    ) {
      this.tryAttack(local.dir);
    }

    this.refreshPrompt();
  }

  /* ---------------------------------- Entrada local ---------------------------------- */

  private wantedDirection(): Direction | null {
    if (!this.keys) return null;
    if (this.keys.left.isDown || this.keys.a.isDown) return 'left';
    if (this.keys.right.isDown || this.keys.d.isDown) return 'right';
    if (this.keys.up.isDown || this.keys.w.isDown) return 'up';
    if (this.keys.down.isDown || this.keys.s.isDown) return 'down';
    return null;
  }

  private faceLocal(dir: Direction): void {
    const local = this.local;
    if (!local) return;
    local.dir = dir;
    if (!local.moving) {
      local.sprite.stop();
      local.sprite.setFrame(baseFrame(dir));
    }
    if (!local.traveling) this.bridge.sendFace(dir);
  }

  private tryStep(dir: Direction): void {
    const local = this.local;
    const mapId = this.mapId;
    const profile = this.bridge.getLocalPlayer();
    if (!local || !mapId || !profile) return;
    const map = getMap(mapId);
    const delta: Record<Direction, { dx: number; dy: number }> = {
      down: { dx: 0, dy: 1 },
      up: { dx: 0, dy: -1 },
      left: { dx: -1, dy: 0 },
      right: { dx: 1, dy: 0 },
    };
    const targetX = local.x + delta[dir].dx;
    const targetY = local.y + delta[dir].dy;
    const room = this.bridge.getRoom();
    const exit = exitAt(map, targetX, targetY);
    const lockedExit = exit && profile.level < exit.requiredLevel;

    const blocked =
      lockedExit ||
      !isWalkable(map, targetX, targetY) ||
      Boolean(room?.wilds.some((wild) => wild.x === targetX && wild.y === targetY));

    if (blocked) {
      if (local.dir !== dir) {
        local.dir = dir;
        if (!local.moving) {
          local.sprite.stop();
          local.sprite.setFrame(baseFrame(dir));
        }
      }
      return;
    }

    local.dir = dir;
    local.x = targetX;
    local.y = targetY;
    local.moving = true;
    const destination = this.tilePosition(targetX, targetY);
    // Paso Veloz & compañía: el paso dura menos y el servidor recarga el cubo de movimiento igual de rápido.
    const speed = this.bridge.getMoveSpeedMultiplier();
    const stepMs = Math.max(60, Math.round(STEP_MS / Math.max(1, speed)));
    const originX = local.container.x;
    const originY = local.container.y;
    const frameName = local.sprite.frame.name;
    local.sprite.play(walkAnimKey(local.gender, local.appearance, dir, local.role), true);
    this.bridge.sendMove(targetX, targetY, dir);
    if (exit) local.traveling = true;
    if (speed > 1.05) {
      const ghost = this.add
        .sprite(originX, originY, local.texture, frameName)
        .setOrigin(0.5, 1)
        .setDepth(5)
        .setAlpha(0.42);
      this.tweens.add({
        targets: ghost,
        alpha: 0,
        duration: stepMs + 90,
        ease: 'Linear',
        onComplete: () => ghost.destroy(),
      });
    }

    local.tween = this.tweens.add({
      targets: local.container,
      x: destination.x,
      y: destination.y,
      duration: stepMs,
      ease: 'Linear',
      onComplete: () => {
        local.tween = null;
        local.moving = false;
      },
    });
  }

  private tryAttack(dir: Direction): void {
    const local = this.local;
    const profile = this.bridge.getLocalPlayer();
    if (!local || !profile) return;
    const weapon = WEAPONS[profile.weapon];
    local.nextAttackAt = this.time.now + weapon.cooldownMs + 15;
    if (local.dir !== dir) this.faceLocal(dir);
    this.bridge.sendAttack(dir);
    this.playAttackEffect(profile.id, profile.weapon, dir, local.x, local.y);
  }

  private trySecondaryAttack(dir: Direction): void {
    const local = this.local;
    const profile = this.bridge.getLocalPlayer();
    if (!local || !profile) return;
    const weapon = WEAPONS[profile.weapon];
    local.nextAttackAt = this.time.now + Math.max(weapon.cooldownMs, SECONDARY_ATTACK_COOLDOWN_MS) + 15;
    if (local.dir !== dir) this.faceLocal(dir);
    this.bridge.sendSecondaryAttack(dir);
    this.playSecondaryAttackEffect(profile.id);
  }

  /* ---------------------------------- Mundo ---------------------------------- */

  private tilePosition(x: number, y: number): { x: number; y: number } {
    return { x: x * TILE_SIZE + TILE_SIZE / 2, y: y * TILE_SIZE + TILE_SIZE / 2 + GROUND_OFFSET_Y };
  }

  private makeLabel(text: string, color: string, fontSize = 26, scale = 0.27): Phaser.GameObjects.Text {
    return this.add
      .text(0, 0, text, {
        fontFamily: '"VT323", monospace',
        fontSize: `${fontSize}px`,
        color,
        stroke: '#241820',
        strokeThickness: 3,
        align: 'center',
      })
      .setOrigin(0.5, 1)
      .setScale(scale);
  }

  private makeNameLabel(name: string, color: string): Phaser.GameObjects.Text {
    return this.makeLabel(name, color, 26, 0.27).setPosition(0, -25);
  }

  private clearWorld(): void {
    if (this.local?.tween) this.local.tween.remove();
    for (const remote of this.remotes.values()) remote.tween?.remove();
    for (const wild of this.wildViews.values()) wild.tween?.remove();
    this.time.removeAllEvents();
    this.tweens.killAll();
    this.cameras.main.stopFollow();
    this.children.removeAll(true);
    this.local = null;
    this.remotes.clear();
    this.wildViews.clear();
    this.summonViews.clear();
    this.nodeViews.clear();
    this.runeViews.clear();
    this.runeLabelViews.clear();
    this.portalViews.clear();
    this.eventViews.clear();
    this.rockViews.clear();
    this.plateViews.clear();
    this.pathViews.clear();
    this.worldPortalViews.length = 0;
    this.currentTarget = null;
    this.currentTargetSig = '';
    this.mapId = null;
    this.bridge.setPrompt(null);
    this.promptHidden = true;
  }

  private handleReload(): void {
    const room = this.bridge.getRoom();
    if (room && this.bridge.getLocalPlayer()) this.loadMap(room);
    else this.clearWorld();
  }

  private loadMap(room: RoomSnapshot): void {
    const profile = this.bridge.getLocalPlayer();
    if (!profile) return;
    this.clearWorld();
    this.mapId = room.mapId;
    this.channel = room.channel;
    const map = getMap(room.mapId);
    const isDungeon = map.kind === 'dungeon';

    const dungeonTheme = isDungeon ? getTheme(map.theme) ?? getTheme('dungeon-infierno')! : null;
    if (dungeonTheme) this.ensureDungeonTileset(dungeonTheme.id, dungeonTheme.palette);
    const palette = isDungeon && dungeonTheme
      ? { background: dungeonTheme.palette.background, tint: 0xffffff }
      : this.mapPalette(map.id);
    const tilesetKey = isDungeon && dungeonTheme ? `dungeon_tileset_${dungeonTheme.id}` : 'tileset';
    const data = map.tiles.map((row) => row.map((ch) => TILE_INDEX[ch]));
    const tilemap = this.make.tilemap({ data, tileWidth: TILE_SIZE, tileHeight: TILE_SIZE });
    const tileset = tilemap.addTilesetImage(tilesetKey, tilesetKey, TILE_SIZE, TILE_SIZE, 0, 0);
    if (tileset) {
      const layer = tilemap.createLayer(0, tileset, 0, 0);
      layer?.setDepth(0);
      if (layer && !isDungeon) layer.setTint(palette.tint);
    }
    if (isDungeon && dungeonTheme) {
      this.cameras.main.setBackgroundColor(dungeonTheme.palette.background);
      // Oscuridad de la arena con el color de acento de su tema.
      const shade = parseInt(dungeonTheme.palette.background.replace('#', ''), 16);
      this.add
        .rectangle(0, 0, map.width * TILE_SIZE, map.height * TILE_SIZE, Number.isFinite(shade) ? shade : 0x050208, 0.2)
        .setOrigin(0)
        .setDepth(1);
      this.addDungeonAtmosphere(map, dungeonTheme.palette.accent);
    } else {
      this.cameras.main.setBackgroundColor(palette.background);
    }

    for (const npc of map.npcs) {
      const pos = this.tilePosition(npc.x, npc.y);
      this.add.image(pos.x, pos.y, npc.sprite).setOrigin(0.5, 1).setDepth(2);
      const shortName =
        npc.kind === 'board' ? 'Tablón' : npc.kind === 'shop' ? 'Bazar' : npc.kind === 'trainer' ? 'Maestra' : npc.kind === 'dungeon' ? 'Capitán' : npc.name;
      this.makeLabel(shortName, '#f4ead2', 22, 0.24)
        .setPosition(pos.x, pos.y - 22)
        .setDepth(2);
    }

    const nodes: NodeState[] =
      room.nodes.length > 0
        ? room.nodes
        : map.nodes.map((node) => ({ id: node.id, x: node.x, y: node.y, ready: true, respawnAt: null }));
    for (const node of nodes) {
      const pos = this.tilePosition(node.x, node.y);
      const sprite = this.add
        .image(pos.x, pos.y, node.ready ? 'berry_full' : 'berry_empty')
        .setOrigin(0.5, 1)
        .setDepth(2);
      this.nodeViews.set(node.id, sprite);
    }

    this.renderWorldPortal(room.portal ?? null);
    for (const wild of room.wilds) this.addWild(wild);
    for (const player of room.players) {
      if (player.id !== profile.id) this.addRemote(player);
    }
    this.addLocal(profile);

    const camera = this.cameras.main;
    camera.setBounds(0, 0, map.width * TILE_SIZE, map.height * TILE_SIZE);
    camera.setZoom(this.cameraZoom());
    camera.startFollow(this.local!.container, true, 0.18, 0.18);
    if (isDungeon) camera.fadeIn(420, 0, 0, 0);
    else camera.fadeIn(240, 12, 20, 17);
  }

  /** Paleta propia de cada mapa: fondo y tinte del tileset para diferenciar zonas. */
  private mapPalette(mapId: MapId): { background: string; tint: number } {
    const palettes: Partial<Record<MapId, { background: string; tint: number }>> = {
      'villa-raiz': { background: '#1a241c', tint: 0xffe4c0 },
      'ruta-1': { background: '#1f2814', tint: 0xffd7a0 },
      'bosque-de-musgo': { background: '#0b1f17', tint: 0xa8e0c0 },
      'lago-espejo': { background: '#0a1824', tint: 0xb8dcff },
      'claro-tranquilo': { background: '#1a1c2a', tint: 0xffe0f2 },
      'caverna-de-musgo': { background: '#0a140c', tint: 0xb0c890 },
      'caverna-de-cristal': { background: '#06121e', tint: 0xa8d8ff },
      'abismo-de-raiz': { background: '#100a18', tint: 0xb090c8 },
      'corazon-del-abismo': { background: '#180808', tint: 0xd88080 },
      'galeria-de-obsidiana': { background: '#06080e', tint: 0x8090b0 },
      'trono-de-las-sombras': { background: '#0a0612', tint: 0x9870b8 },
      'foso-de-los-antiguos': { background: '#0e1208', tint: 0xa8b070 },
      'santuario-del-vacio': { background: '#12061a', tint: 0xc080e0 },
      'plaza-sitiada': { background: '#050308', tint: 0xffffff },
      'ciudad-ambar': { background: '#102224', tint: 0xffe8c0 },
      'pantano-ambar': { background: '#0f2420', tint: 0xa8e0c0 },
      'ruinas-ambar': { background: '#1a1810', tint: 0xffd8a0 },
    };
    return palettes[mapId] ?? { background: '#17261f', tint: 0xffffff };
  }

  /** Genera un tileset infernal en memoria: basalto, lava, huesos y llamas. */
  private ensureHellTileset(): void {
    if (this.textures.exists('hell_tileset')) return;
    const size = TILE_SIZE;
    const texture = this.textures.createCanvas('hell_tileset', TILE_LEGEND.length * size, size);
    if (!texture) return;
    const ctx = texture.getContext();
    const hash = (x: number, y: number, seed: number): number => {
      let h = (x * 374761393 + y * 668265263 + seed * 1442695041) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    };
    const fillTile = (index: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(index * size, 0, size, size);
    };
    const pixel = (index: number, x: number, y: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(index * size + x, y, 1, 1);
    };
    TILE_LEGEND.forEach((tile, index) => {
      // Base: roca volcánica con grietas y ascuas.
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const n = hash(x, y, index);
          const color = n < 0.07 ? '#5a1a1a' : n < 0.13 ? '#ff5a1a' : n < 0.55 ? '#241318' : '#1a0d12';
          pixel(index, x, y, color);
        }
      }
      if (tile.char === 'w') {
        // Lava hirviendo.
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const n = hash(x, y, index + 3);
            pixel(index, x, y, n < 0.16 ? '#fff0a0' : n < 0.48 ? '#ff9a1a' : n < 0.82 ? '#e2380a' : '#7a1408');
          }
        }
        for (const [x, y] of [
          [3, 4],
          [10, 7],
          [5, 12],
          [12, 13],
        ] as const) {
          pixel(index, x, y, '#fff6c8');
          pixel(index, x + 1, y, '#ffd15a');
        }
        return;
      }
      if (tile.char === 'c' || tile.char === 'p') {
        // Losas de obsidiana / puente de ceniza.
        const base = tile.char === 'c' ? '#151018' : '#352220';
        fillTile(index, base);
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const grout = tile.char === 'c' ? y % 4 === 0 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 0 : hash(x, y, index) < 0.12;
            if (grout) pixel(index, x, y, tile.char === 'c' ? '#070409' : '#1c100f');
            else if (hash(x, y, index + 9) < 0.05) pixel(index, x, y, '#a82912');
          }
        }
        return;
      }
      if (tile.char === 'T') {
        // Muros de roca infernal con grietas de fuego.
        fillTile(index, '#130a0f');
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const n = hash(x, y, index + 17);
            if (n < 0.18) pixel(index, x, y, '#2b161b');
            else if (n < 0.24) pixel(index, x, y, '#ff4a12');
            else if (n < 0.27) pixel(index, x, y, '#ffb347');
          }
        }
        return;
      }
      if (tile.char === 'K') {
        // Pilar de llamas.
        fillTile(index, '#140a0e');
        for (let y = 1; y < 15; y++) {
          const t = (y - 1) / 13;
          const half = Math.max(1, Math.round(6 * (1 - Math.abs(t - 0.55) * 1.4)));
          ctx.fillStyle = t > 0.72 ? '#ffe17a' : t > 0.35 ? '#ff9a1a' : '#d92b0a';
          ctx.fillRect(index * size + 8 - half, y, half * 2, 1);
        }
        return;
      }
      if (tile.char === 'r') {
        // Calaveras y rocas con ojos rojos.
        fillTile(index, '#1a0d12');
        ctx.fillStyle = '#6b5a55';
        ctx.fillRect(index * size + 3, 4, 10, 8);
        ctx.fillRect(index * size + 5, 10, 6, 3);
        ctx.fillStyle = '#14080c';
        ctx.fillRect(index * size + 4, 7, 3, 2);
        ctx.fillRect(index * size + 9, 7, 3, 2);
        ctx.fillStyle = '#ff2020';
        ctx.fillRect(index * size + 5, 7, 1, 1);
        ctx.fillRect(index * size + 10, 7, 1, 1);
        return;
      }
      if (tile.char === 'f' || tile.char === 'M') {
        // Brasas y fuego entre las grietas.
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const n = hash(x, y, index + 31);
            if (n < 0.1) pixel(index, x, y, '#ffb347');
            else if (n < 0.22) pixel(index, x, y, '#ff4a12');
          }
        }
      }
    });
    texture.refresh();
  }

  /** Tinte distinto para los mismos animales según el lugar del mundo. */
  private wildTintForMap(mapId: MapId | null): number | null {
    if (!mapId) return null;
    const tints: Partial<Record<MapId, number>> = {
      'ruta-1': 0xffe0a8,
      'bosque-de-musgo': 0x98e08a,
      'lago-espejo': 0x8fd8ff,
      'claro-tranquilo': 0xffb0d8,
      'caverna-de-musgo': 0xc0d890,
      'caverna-de-cristal': 0x90d8ff,
      'abismo-de-raiz': 0xc090ff,
      'corazon-del-abismo': 0xff8888,
      'galeria-de-obsidiana': 0x98a8c8,
      'trono-de-las-sombras': 0xb888e0,
      'foso-de-los-antiguos': 0xd0c878,
      'santuario-del-vacio': 0xff88e0,
      'pantano-ambar': 0x90d8a8,
      'ruinas-ambar': 0xffc078,
    };
    return tints[mapId] ?? null;
  }

  /** Tileset procedural distinto para cada tema de mazmorra (paleta y semilla propias). */
  private ensureDungeonTileset(
    themeId: string,
    palette: { background: string; ground: string; path: string; accent: string },
  ): void {
    const key = `dungeon_tileset_${themeId}`;
    if (this.textures.exists(key)) return;
    const size = TILE_SIZE;
    const texture = this.textures.createCanvas(key, TILE_LEGEND.length * size, size);
    if (!texture) return;
    const ctx = texture.getContext();
    const shade = (hex: string, factor: number): string => {
      const clean = hex.replace('#', '');
      const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
      const value = parseInt(full, 16);
      const r = Math.max(0, Math.min(255, Math.round(((value >> 16) & 255) * factor)));
      const g = Math.max(0, Math.min(255, Math.round(((value >> 8) & 255) * factor)));
      const b = Math.max(0, Math.min(255, Math.round((value & 255) * factor)));
      return `rgb(${r},${g},${b})`;
    };
    const hash = (x: number, y: number, seed: number): number => {
      let h = (x * 374761393 + y * 668265263 + seed * 1442695041) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    };
    const fillTile = (index: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(index * size, 0, size, size);
    };
    const pixel = (index: number, x: number, y: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.fillRect(index * size + x, y, 1, 1);
    };
    const seedBase = [...themeId].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
    const ground = palette.ground;
    const groundDark = shade(ground, 0.62);
    const groundMid = shade(ground, 0.85);
    const groundLight = shade(ground, 1.22);
    const pathBase = palette.path;
    const pathDark = shade(pathBase, 0.5);
    const accent = palette.accent;
    const accentDark = shade(accent, 0.42);
    const accentLight = shade(accent, 1.5);
    const wall = shade(palette.background, 0.85);
    const wallMid = shade(palette.background, 1.7);
    const eye = accent;
    TILE_LEGEND.forEach((tile, index) => {
      const seed = index + seedBase;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const n = hash(x, y, seed);
          const color = n < 0.07 ? groundMid : n < 0.12 ? accentDark : n < 0.55 ? groundDark : ground;
          pixel(index, x, y, color);
        }
      }
      if (tile.char === 'w') {
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const n = hash(x, y, seed + 3);
            pixel(index, x, y, n < 0.16 ? accentLight : n < 0.48 ? accent : n < 0.82 ? accentDark : groundDark);
          }
        }
        return;
      }
      if (tile.char === 'c' || tile.char === 'p') {
        fillTile(index, tile.char === 'c' ? groundMid : pathBase);
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const grout = tile.char === 'c' ? y % 4 === 0 || (x + (Math.floor(y / 4) % 2) * 4) % 8 === 0 : hash(x, y, seed) < 0.12;
            if (grout) pixel(index, x, y, tile.char === 'c' ? shade(palette.background, 0.5) : pathDark);
            else if (hash(x, y, seed + 9) < 0.05) pixel(index, x, y, accent);
          }
        }
        return;
      }
      if (tile.char === 'T') {
        fillTile(index, wall);
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const n = hash(x, y, seed + 17);
            if (n < 0.2) pixel(index, x, y, wallMid);
            else if (n < 0.25) pixel(index, x, y, accent);
            else if (n < 0.28) pixel(index, x, y, accentLight);
          }
        }
        return;
      }
      if (tile.char === 'K') {
        fillTile(index, wall);
        for (let y = 1; y < 15; y++) {
          const t = (y - 1) / 13;
          const half = Math.max(1, Math.round(6 * (1 - Math.abs(t - 0.55) * 1.4)));
          ctx.fillStyle = t > 0.72 ? accentLight : t > 0.35 ? accent : accentDark;
          ctx.fillRect(index * size + 8 - half, y, half * 2, 1);
        }
        return;
      }
      if (tile.char === 'r') {
        fillTile(index, groundDark);
        ctx.fillStyle = groundLight;
        ctx.fillRect(index * size + 3, 4, 10, 8);
        ctx.fillRect(index * size + 5, 10, 6, 3);
        ctx.fillStyle = shade(palette.background, 0.5);
        ctx.fillRect(index * size + 4, 7, 3, 2);
        ctx.fillRect(index * size + 9, 7, 3, 2);
        ctx.fillStyle = eye;
        ctx.fillRect(index * size + 5, 7, 1, 1);
        ctx.fillRect(index * size + 10, 7, 1, 1);
        return;
      }
      if (tile.char === 'f' || tile.char === 'M') {
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const n = hash(x, y, seed + 31);
            if (n < 0.1) pixel(index, x, y, accentLight);
            else if (n < 0.22) pixel(index, x, y, accent);
          }
        }
      }
    });
    texture.refresh();
  }

  /** Fuegos, brasas y resplandor del color de acento de la mazmorra. */
  private addDungeonAtmosphere(map: GameMapDef, accentHex = '#ff5a1a'): void {
    const accent = parseInt(accentHex.replace('#', ''), 16);
    const accentColor = Number.isFinite(accent) ? accent : 0xff5a1a;
    const fires: Array<[number, number]> = [
      [2, 6],
      [21, 6],
      [2, 11],
      [21, 11],
      [8, 2],
      [15, 2],
      [8, 15],
      [15, 15],
    ];
    for (const [tx, ty] of fires) {
      const pos = this.tilePosition(tx, ty);
      const glow = this.add.circle(pos.x, pos.y - 10, 30, accentColor, 0.16).setDepth(3).setBlendMode(Phaser.BlendModes.ADD);
      const flame = this.add
        .image(pos.x, pos.y - 10, 'fx_orb')
        .setTint(accentColor)
        .setScale(0.95)
        .setDepth(8)
        .setBlendMode(Phaser.BlendModes.ADD);
      const core = this.add
        .image(pos.x, pos.y - 11, 'fx_star')
        .setTint(0xffffff)
        .setScale(0.5)
        .setDepth(8)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({
        targets: flame,
        scaleX: 1.18,
        scaleY: 0.78,
        alpha: 0.76,
        yoyo: true,
        repeat: -1,
        duration: 150 + ((tx + ty) % 5) * 35,
      });
      this.tweens.add({
        targets: core,
        y: pos.y - 15,
        alpha: 0.35,
        yoyo: true,
        repeat: -1,
        duration: 220 + ((tx * 3 + ty) % 4) * 60,
      });
      this.tweens.add({
        targets: glow,
        alpha: 0.28,
        scale: 1.22,
        yoyo: true,
        repeat: -1,
        duration: 340 + ((tx + ty * 2) % 3) * 90,
      });
    }
    // Brasas que suben desde el suelo.
    this.time.addEvent({
      delay: 170,
      loop: true,
      callback: () => {
        const x = Phaser.Math.Between(8, map.width * TILE_SIZE - 8);
        const y = Phaser.Math.Between(24, map.height * TILE_SIZE - 8);
        const ember = this.add
          .image(x, y, 'fx_star')
          .setTint(Phaser.Math.RND.pick([accentColor, accentColor, 0xffffff]))
          .setScale(0.28 + Math.random() * 0.3)
          .setAlpha(0.9)
          .setDepth(9)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: ember,
          y: y - 18 - Math.random() * 16,
          x: x + Phaser.Math.Between(-6, 6),
          alpha: 0,
          angle: 120,
          duration: 620 + Math.random() * 380,
          onComplete: () => ember.destroy(),
        });
      },
    });
  }

  /**
   * Zoom de cámara para aprovechar pantallas anchas sin pixelado borroso:
   * zoom 3 hasta 1600 px de ancho, 4 en pantallas mayores, y nunca menor del
   * necesario para que el mundo visible no supere el tamaño del mapa.
   */
  private cameraZoom(): number {
    const width = Math.max(320, this.scale.width || 960);
    const height = Math.max(200, this.scale.height || 540);
    const base = width >= 1600 ? 4 : 3;
    const map = this.mapId ? getMap(this.mapId) : null;
    if (!map) return base;
    const fit = Math.max(
      Math.ceil(width / (map.width * TILE_SIZE)),
      Math.ceil(height / (map.height * TILE_SIZE)),
    );
    return Math.max(base, fit);
  }

  private handleScaleResize(): void {
    const camera = this.cameras.main;
    if (!camera) return;
    camera.setZoom(this.cameraZoom());
  }

  private addLocal(profile: PlayerProfile): void {
    const role = profile.weapon === 'basic' ? undefined : profile.role;
    const texture = playerTexture(profile.gender, profile.appearance, role);
    const pos = this.tilePosition(profile.x, profile.y);
    const container = this.add.container(pos.x, pos.y).setDepth(6);
    const shadow = this.add.ellipse(0, -1, 13, 5, 0x120c14, 0.32);
    const sprite = this.add.sprite(0, 0, texture).setOrigin(0.5, 1).setFrame(baseFrame(profile.dir));
    const label = this.makeNameLabel(profile.name, '#ffe38a');
    container.add([shadow, sprite, label]);
    this.local = {
      container,
      sprite,
      texture,
      gender: profile.gender,
      appearance: profile.appearance,
      role,
      x: profile.x,
      y: profile.y,
      dir: profile.dir,
      moving: false,
      traveling: false,
      tween: null,
      nextAttackAt: 0,
    };
  }

  private addRemote(player: PublicPlayer): void {
    if (this.remotes.has(player.id)) return;
    const role = player.role ?? undefined;
    const texture = playerTexture(player.gender, player.appearance, role);
    const pos = this.tilePosition(player.x, player.y);
    const container = this.add.container(pos.x, pos.y).setDepth(5);
    const shadow = this.add.ellipse(0, -1, 13, 5, 0x120c14, 0.3);
    const sprite = this.add.sprite(0, 0, texture).setOrigin(0.5, 1).setFrame(baseFrame(player.dir));
    const label = this.makeNameLabel(player.name, '#f7f1df');
    container.add([shadow, sprite, label]);
    container.setInteractive(new Phaser.Geom.Rectangle(-9, -26, 18, 28), Phaser.Geom.Rectangle.Contains);
    container.on('pointerdown', () => {
      const now = this.time.now;
      if (this.lastRemoteClickId === player.id && now - this.lastRemoteClickAt <= 360) {
        this.lastRemoteClickId = null;
        this.lastRemoteClickAt = 0;
        this.bridge.inspectPlayer(player.id);
        return;
      }
      this.lastRemoteClickId = player.id;
      this.lastRemoteClickAt = now;
    });
    this.remotes.set(player.id, {
      id: player.id,
      name: player.name,
      gender: player.gender,
      appearance: player.appearance,
      role,
      texture,
      container,
      sprite,
      x: player.x,
      y: player.y,
      dir: player.dir,
      queue: [],
      moving: false,
      tween: null,
    });
  }

  /* ---------------------------------- Criaturas salvajes ---------------------------------- */

  private addWild(wild: WildSpawn): void {
    if (this.wildViews.has(wild.id)) return;
    const pos = this.tilePosition(wild.x, wild.y);
    const container = this.add.container(pos.x, pos.y).setDepth(4);
    const boss = Boolean(wild.boss);
    const scale = Math.max(1, wild.scale ?? (boss ? 3.8 : 1));
    const lift = (scale - 1) * 15;
    const dungeon = this.mapId ? getMap(this.mapId).kind === 'dungeon' : false;
    const sprite = this.add.sprite(0, 0, `ow_${wild.speciesId}`).setOrigin(0.5, 1).play(wildAnimKey(wild.speciesId));
    if (scale !== 1) sprite.setScale(scale);
    const label = this.makeLabel('', '#fff6dc', 18, boss ? 0.4 : 0.27).setPosition(0, -21 - lift);
    if (boss) label.setColor('#ff9a62');
    const barBg = this.add.rectangle(0, -18 - lift, boss ? 30 : 16, boss ? 6 : 4, 0x241820).setOrigin(0.5, 0.5);
    const barFill = this.add.rectangle(boss ? -14 : -7.5, -18 - lift, boss ? 28 : 15, boss ? 4 : 2.5, 0x5ad16a).setOrigin(0, 0.5);
    const shadow = this.add.ellipse(0, -1, 14 * scale, 5 * scale, 0x120c14, 0.3);
    const children: Phaser.GameObjects.GameObject[] = [shadow, sprite, label, barBg, barFill];
    if (dungeon) {
      // Las bestias de la mazmorra se ven retorcidas: tono enfermizo y ojos rojos.
      sprite.setTint(boss ? 0xff6a4a : 0xa85078);
      const eyeScale = Math.min(scale, 3.8);
      const eyeY = -9 * eyeScale;
      const eyeX = 3.1 * eyeScale;
      const eyeR = Math.max(1.2, 1.1 * eyeScale);
      children.push(
        this.add.circle(-eyeX, eyeY, eyeR, 0xff1a1a, 1),
        this.add.circle(eyeX, eyeY, eyeR, 0xff1a1a, 1),
      );
    } else {
      const areaTint = this.wildTintForMap(this.mapId);
      if (areaTint !== null) sprite.setTint(areaTint);
    }
    container.add(children);
    const view: WildView = {
      id: wild.id,
      speciesId: wild.speciesId,
      level: wild.level,
      hp: wild.hp,
      maxHp: wild.maxHp,
      aggro: wild.aggro,
      boss,
      scale,
      container,
      sprite,
      label,
      barBg,
      barFill,
      x: wild.x,
      y: wild.y,
      dir: wild.dir,
      queue: [],
      moving: false,
      tween: null,
    };
    this.applyWildVisual(view);
    this.wildViews.set(wild.id, view);
    container.setScale(0.5).setAlpha(0);
    this.tweens.add({ targets: container, scale: 1, alpha: 1, duration: 220, ease: 'Back.easeOut' });
  }

  private applyWildVisual(view: WildView, spawn?: WildSpawn): void {
    if (spawn) {
      view.hp = spawn.hp;
      view.maxHp = spawn.maxHp;
      view.aggro = spawn.aggro;
      view.level = spawn.level;
    }
    const ratio = Math.max(0, Math.min(1, view.hp / Math.max(1, view.maxHp)));
    view.label.setText(`${view.boss ? 'JEFE ' : ''}${view.aggro ? '!' : ''}Nv.${view.level}`);
    view.label.setColor(view.boss ? '#ff8a5a' : view.aggro ? '#ffb46e' : '#fff6dc');
    view.barFill.width = (view.boss ? 28 : 15) * ratio;
    const color = ratio > 0.5 ? 0x5ad16a : ratio > 0.2 ? 0xf0c24f : 0xe86a5a;
    view.barFill.setFillStyle(color, 1);
  }

  private handleWildSpawned(wild: WildSpawn): void {
    if (!this.mapId) return;
    this.addWild(wild);
  }

  private handleWildUpdated(wild: WildSpawn): void {
    const view = this.wildViews.get(wild.id);
    if (!view) return;
    this.applyWildVisual(view, wild);
  }

  /** Embestida visual del salvaje al atacar al personaje (el daño llega en player:hurt). */
  private handleWildAttacked(payload: {
    spawnId: string;
    targetId: string;
    ranged?: boolean;
    projectile?: 'fire' | 'orb' | 'spike';
    flightMs?: number;
  }): void {
    const view = this.wildViews.get(payload.spawnId);
    const target = this.actorPosition(payload.targetId);
    if (!view || !target) return;
    if (payload.ranged) {
      const kind = payload.projectile ?? 'fire';
      const texture = kind === 'fire' ? 'fx_star' : kind === 'orb' ? 'fx_orb' : 'fx_bullet';
      const tint = kind === 'fire' ? 0xff7a1a : kind === 'orb' ? 0x5ad8ff : 0x9be27a;
      const startX = view.container.x;
      const startY = view.container.y - 9;
      const projectile = this.add
        .image(startX, startY, texture)
        .setDepth(9)
        .setTint(tint)
        .setScale(kind === 'fire' ? 1.25 : 0.95)
        .setBlendMode(Phaser.BlendModes.ADD);
      if (kind === 'spike') projectile.setRotation(Math.atan2(target.y - 10 - startY, target.x - startX));
      this.tweens.add({
        targets: projectile,
        x: target.x,
        y: target.y - 10,
        duration: Math.max(100, payload.flightMs ?? 320),
        ease: 'Linear',
        onComplete: () => {
          const ring = this.add.graphics().setDepth(9);
          ring.lineStyle(3, tint, 0.9);
          ring.strokeCircle(target.x, target.y - 10, 8);
          this.tweens.add({ targets: ring, alpha: 0, scaleX: 1.6, scaleY: 1.6, duration: 180, onComplete: () => ring.destroy() });
          projectile.destroy();
        },
      });
      return;
    }
    if (view.moving) return;
    const baseX = view.container.x;
    const baseY = view.container.y;
    const dx = Math.sign(target.x - baseX);
    const dy = Math.sign(target.y - baseY);
    this.tweens.add({
      targets: view.container,
      x: baseX + dx * 9,
      y: baseY + dy * 6,
      duration: 95,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => {
        if (view.container.active) view.container.setPosition(baseX, baseY);
      },
    });
  }

  private handleWildMoved(payload: { spawnId: string; x: number; y: number; dir: Direction }): void {
    const view = this.wildViews.get(payload.spawnId);
    if (!view) return;
    const dx = Math.abs(payload.x - view.x);
    const dy = Math.abs(payload.y - view.y);
    if (dx + dy !== 1) {
      view.queue.length = 0;
      view.tween?.remove();
      view.tween = null;
      view.moving = false;
      view.x = payload.x;
      view.y = payload.y;
      view.dir = payload.dir;
      const pos = this.tilePosition(payload.x, payload.y);
      view.container.setPosition(pos.x, pos.y);
      return;
    }
    view.x = payload.x;
    view.y = payload.y;
    view.queue.push({ x: payload.x, y: payload.y, dir: payload.dir });
    if (!view.moving) this.processWildQueue(view);
  }

  private processWildQueue(view: WildView): void {
    const next = view.queue.shift();
    if (!next) {
      view.moving = false;
      return;
    }
    view.moving = true;
    view.dir = next.dir;
    view.sprite.play(wildAnimKey(view.speciesId), true);
    const destination = this.tilePosition(next.x, next.y);
    view.tween = this.tweens.add({
      targets: view.container,
      x: destination.x,
      y: destination.y,
      duration: WILD_STEP_MS,
      ease: 'Linear',
      onComplete: () => {
        view.tween = null;
        if (view.queue.length > 0) this.processWildQueue(view);
        else view.moving = false;
      },
    });
  }

  private handleWildRemoved(payload: { spawnId: string }): void {
    const view = this.wildViews.get(payload.spawnId);
    if (!view) return;
    view.tween?.remove();
    view.container.destroy(true);
    this.wildViews.delete(payload.spawnId);
  }

  private handleNodeUpdated(node: NodeState): void {
    const sprite = this.nodeViews.get(node.id);
    if (!sprite) return;
    sprite.setTexture(node.ready ? 'berry_full' : 'berry_empty');
  }

  /* ---------------------------------- Jugadores remotos ---------------------------------- */

  private handleCorrect(payload: { x: number; y: number; dir: Direction }): void {
    const local = this.local;
    if (!local) return;
    if (local.tween) {
      local.tween.remove();
      local.tween = null;
    }
    local.x = payload.x;
    local.y = payload.y;
    local.dir = payload.dir;
    local.moving = false;
    local.traveling = false;
    const pos = this.tilePosition(payload.x, payload.y);
    local.container.setPosition(pos.x, pos.y);
    local.sprite.stop();
    local.sprite.setFrame(baseFrame(payload.dir));
  }

  private handlePlayerJoined(player: PublicPlayer): void {
    if (!this.local || !this.mapId) return;
    if (player.mapId !== this.mapId || player.channel !== this.channel) return;
    const localProfile = this.bridge.getLocalPlayer();
    if (localProfile && player.id === localProfile.id) return;
    this.addRemote(player);
  }

  private handlePlayerLeft(playerId: string): void {
    const remote = this.remotes.get(playerId);
    if (!remote) return;
    remote.tween?.remove();
    remote.container.destroy(true);
    this.remotes.delete(playerId);
  }

  private handlePlayerMoved(payload: MovePayload): void {
    const remote = this.remotes.get(payload.playerId);
    if (!remote) return;
    remote.dir = payload.dir;
    const dx = Math.abs(payload.x - remote.x);
    const dy = Math.abs(payload.y - remote.y);
    if (dx + dy !== 1) {
      remote.queue.length = 0;
      remote.tween?.remove();
      remote.tween = null;
      remote.moving = false;
      remote.x = payload.x;
      remote.y = payload.y;
      const pos = this.tilePosition(payload.x, payload.y);
      remote.container.setPosition(pos.x, pos.y);
      remote.sprite.stop();
      remote.sprite.setFrame(baseFrame(payload.dir));
      return;
    }
    remote.x = payload.x;
    remote.y = payload.y;
    remote.queue.push({ x: payload.x, y: payload.y, dir: payload.dir });
    if (!remote.moving) this.processRemoteQueue(remote);
  }

  private handlePlayerFaced(payload: { playerId: string; dir: Direction }): void {
    const remote = this.remotes.get(payload.playerId);
    if (!remote) return;
    remote.dir = payload.dir;
    if (!remote.moving) {
      remote.sprite.stop();
      remote.sprite.setFrame(baseFrame(payload.dir));
    }
  }

  private processRemoteQueue(remote: RemoteView): void {
    const next = remote.queue.shift();
    if (!next) {
      remote.moving = false;
      remote.sprite.stop();
      remote.sprite.setFrame(baseFrame(remote.dir));
      return;
    }
    remote.moving = true;
    remote.dir = next.dir;
    remote.sprite.play(walkAnimKey(remote.gender, remote.appearance, next.dir, remote.role), true);
    const destination = this.tilePosition(next.x, next.y);
    remote.tween = this.tweens.add({
      targets: remote.container,
      x: destination.x,
      y: destination.y,
      duration: STEP_MS,
      ease: 'Linear',
      onComplete: () => {
        remote.tween = null;
        if (remote.queue.length > 0) this.processRemoteQueue(remote);
        else {
          remote.moving = false;
          remote.sprite.stop();
          remote.sprite.setFrame(baseFrame(remote.dir));
        }
      },
    });
  }

  /* ---------------------------------- Efectos de combate ---------------------------------- */

  private actorPosition(playerId: string, tile?: { x: number; y: number }): { x: number; y: number } | null {
    if (this.local && playerId === this.bridge.getLocalPlayer()?.id) {
      return { x: this.local.container.x, y: this.local.container.y };
    }
    const remote = this.remotes.get(playerId);
    if (remote) return { x: remote.container.x, y: remote.container.y };
    const summon = this.summonViews.get(playerId);
    if (summon) return { x: summon.container.x, y: summon.container.y };
    if (tile) return this.tilePosition(tile.x, tile.y);
    return null;
  }

  /** Dibuja el portal dinámico del mundo con el color de su nivel de peligro. */
  private renderWorldPortal(portal: WorldPortalSnapshot | null): void {
    for (const object of this.worldPortalViews) object.destroy();
    this.worldPortalViews.length = 0;
    if (!portal || !this.mapId) return;
    const pos = this.tilePosition(portal.x, portal.y);
    const tint = parseInt(portal.color.replace('#', ''), 16);
    const color = Number.isFinite(tint) ? tint : 0x5bd7ff;
    const ring = this.add.graphics().setDepth(5);
    ring.lineStyle(3, color, 0.9);
    ring.strokeCircle(pos.x, pos.y - 4, 13);
    const orb = this.add
      .image(pos.x, pos.y - 8, 'fx_orb')
      .setDepth(6)
      .setTint(color)
      .setScale(1.9)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({
      targets: orb,
      scale: 2.4,
      alpha: 0.75,
      yoyo: true,
      repeat: -1,
      duration: 760,
      ease: 'Sine.easeInOut',
    });
    const modeLabel = portal.minParty <= 1 ? 'individual' : `party de ${portal.minParty}`;
    const label = this.makeLabel(`Portal ${portal.tier} · ${portal.dangerLabel} · ${modeLabel}`, portal.color, 15, 0.25)
      .setOrigin(0.5)
      .setPosition(pos.x, pos.y - 27)
      .setDepth(8);
    this.worldPortalViews.push(ring, orb, label);
  }

  /** Dibuja runas del sello, portal y pistas de descubrimiento de la mazmorra. */
  private handleDungeonState(state: DungeonStateSnapshot | null): void {
    const isDungeon = this.mapId ? getMap(this.mapId).kind === 'dungeon' : false;
    if (!state || !isDungeon) {
      for (const image of this.runeViews.values()) image.destroy();
      for (const label of this.runeLabelViews.values()) label.destroy();
      for (const image of this.portalViews.values()) image.destroy();
      for (const image of this.eventViews.values()) image.destroy();
      for (const graphics of this.rockViews.values()) graphics.destroy();
      for (const image of this.plateViews.values()) image.destroy();
      for (const graphics of this.pathViews.values()) graphics.destroy();
      this.runeViews.clear();
      this.runeLabelViews.clear();
      this.portalViews.clear();
      this.eventViews.clear();
      this.rockViews.clear();
      this.plateViews.clear();
      this.pathViews.clear();
      return;
    }
    const active = new Set<string>();
    for (const rune of state.puzzle.runes) {
      if (rune.collected) continue;
      active.add(rune.id);
      if (!this.runeViews.has(rune.id)) {
        const pos = this.tilePosition(rune.x, rune.y);
        const image = this.add
          .image(pos.x, pos.y - 9, 'fx_star')
          .setTint(0xff6ae0)
          .setScale(1.25)
          .setDepth(7)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: image,
          y: pos.y - 14,
          alpha: 0.6,
          yoyo: true,
          repeat: -1,
          duration: 620,
          ease: 'Sine.easeInOut',
        });
        this.runeViews.set(rune.id, image);
      }
      if (state.puzzle.mode === 'acertijo' && rune.order !== undefined && !this.runeLabelViews.has(rune.id)) {
        const pos = this.tilePosition(rune.x, rune.y);
        const label = this.makeLabel(String(rune.order), '#fff6c8', 16, 0.26)
          .setOrigin(0.5)
          .setPosition(pos.x, pos.y + 3)
          .setDepth(8);
        this.runeLabelViews.set(rune.id, label);
      }
    }
    for (const [id, image] of [...this.runeViews.entries()]) {
      if (active.has(id)) continue;
      image.destroy();
      this.runeViews.delete(id);
    }
    for (const [id, label] of [...this.runeLabelViews.entries()]) {
      if (active.has(id)) continue;
      label.destroy();
      this.runeLabelViews.delete(id);
    }

    const activePortal = new Set<string>();
    const portal = state.portal;
    if (portal) {
      const centerPos = this.tilePosition(portal.x, portal.y);
      activePortal.add('portal-center');
      let center = this.portalViews.get('portal-center');
      if (!center) {
        center = this.add.image(centerPos.x, centerPos.y - 8, 'fx_orb').setDepth(6).setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: center,
          scale: 2.2,
          alpha: 0.65,
          yoyo: true,
          repeat: -1,
          duration: 900,
          ease: 'Sine.easeInOut',
        });
        this.portalViews.set('portal-center', center);
      }
      center.setTint(portal.open ? 0x66e6ff : 0x6a6375).setAlpha(portal.open ? 0.95 : 0.45);
      for (const rune of portal.runes) {
        const key = `portal-rune-${rune.id}`;
        activePortal.add(key);
        let image = this.portalViews.get(key);
        if (!image) {
          const pos = this.tilePosition(rune.x, rune.y);
          image = this.add
            .image(pos.x, pos.y - 6, 'fx_star')
            .setDepth(7)
            .setBlendMode(Phaser.BlendModes.ADD);
          this.portalViews.set(key, image);
        }
        image
          .setTint(rune.occupied ? 0x9dffb0 : portal.open ? 0x55ddff : 0x6a6375)
          .setAlpha(portal.open || rune.occupied ? 1 : 0.55);
      }
    }
    for (const [id, image] of [...this.portalViews.entries()]) {
      if (activePortal.has(id)) continue;
      image.destroy();
      this.portalViews.delete(id);
    }

    const activeEvents = new Set<string>();
    for (const event of state.events) {
      if (event.done || event.x === undefined || event.y === undefined) continue;
      activeEvents.add(event.id);
      let image = this.eventViews.get(event.id);
      if (!image) {
        const pos = this.tilePosition(event.x, event.y);
        const tint = event.kind === 'bendicion' ? 0x8ef08a : event.kind === 'tesoro' ? 0xffe17a : 0xc78cff;
        image = this.add.image(pos.x, pos.y - 8, 'fx_orb').setDepth(6).setTint(tint).setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: image,
          scale: 1.5,
          alpha: 0.65,
          yoyo: true,
          repeat: -1,
          duration: 780,
          ease: 'Sine.easeInOut',
        });
        this.eventViews.set(event.id, image);
      }
    }
    for (const [id, image] of [...this.eventViews.entries()]) {
      if (activeEvents.has(id)) continue;
      image.destroy();
      this.eventViews.delete(id);
    }

    const activePlates = new Set<string>();
    for (const plate of state.plates) {
      activePlates.add(plate.id);
      let image = this.plateViews.get(plate.id);
      if (!image) {
        const pos = this.tilePosition(plate.x, plate.y);
        image = this.add
          .image(pos.x, pos.y - 5, 'fx_orb')
          .setDepth(4)
          .setScale(0.75)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.plateViews.set(plate.id, image);
      }
      image.setTint(plate.occupied ? 0xffe17a : 0x55ddff).setAlpha(plate.occupied ? 0.95 : 0.65);
    }
    for (const [id, image] of [...this.plateViews.entries()]) {
      if (activePlates.has(id)) continue;
      image.destroy();
      this.plateViews.delete(id);
    }

    const activeRocks = new Set<string>();
    for (const rock of state.rocks) {
      activeRocks.add(rock.id);
      let graphics = this.rockViews.get(rock.id);
      if (!graphics) {
        graphics = this.add.graphics().setDepth(6);
        this.rockViews.set(rock.id, graphics);
      }
      const pos = this.tilePosition(rock.x, rock.y);
      graphics.clear();
      graphics.fillStyle(rock.onPlate ? 0x9ed48a : 0x8a7a6a, 1);
      graphics.fillCircle(pos.x, pos.y - 6, 9);
      graphics.lineStyle(2, 0x2b2130, 1);
      graphics.strokeCircle(pos.x, pos.y - 6, 9);
      graphics.fillStyle(0xc4b7a3, 0.8);
      graphics.fillCircle(pos.x - 3, pos.y - 9, 2.5);
    }
    for (const [id, graphics] of [...this.rockViews.entries()]) {
      if (activeRocks.has(id)) continue;
      graphics.destroy();
      this.rockViews.delete(id);
    }

    const activePath = new Set<string>();
    if (state.pathPuzzle) {
      const solved = state.pathPuzzle.solved;
      const color = solved ? 0x8ef08a : 0x5bd7ff;
      const dirs = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ] as const;
      for (const tile of state.pathPuzzle.tiles) {
        activePath.add(tile.id);
        let graphics = this.pathViews.get(tile.id);
        if (!graphics) {
          graphics = this.add.graphics().setDepth(5);
          this.pathViews.set(tile.id, graphics);
        }
        const pos = this.tilePosition(tile.x, tile.y);
        const cx = pos.x;
        const cy = pos.y - 6;
        graphics.clear();
        graphics.fillStyle(0x21182a, 0.72);
        graphics.fillRoundedRect(cx - 13, cy - 13, 26, 26, 5);
        graphics.lineStyle(2, color, 0.75);
        graphics.strokeRoundedRect(cx - 13, cy - 13, 26, 26, 5);
        graphics.lineStyle(5, color, 0.95);
        for (const side of tile.sides) {
          const [dx, dy] = dirs[side]!;
          graphics.lineBetween(cx, cy, cx + dx * 13, cy + dy * 13);
        }
        graphics.fillStyle(color, 1);
        graphics.fillCircle(cx, cy, 3.5);
      }
    }
    for (const [id, graphics] of [...this.pathViews.entries()]) {
      if (activePath.has(id)) continue;
      graphics.destroy();
      this.pathViews.delete(id);
    }
  }

  /** Celebración visual al subir de nivel: anillos, estrellas, destello y texto. */
  private handleLevelUp(payload: { level: number; playerId: string }): void {
    const local = this.local;
    const profile = this.bridge.getLocalPlayer();
    if (!local || !profile || profile.id !== payload.playerId) return;
    const x = local.container.x;
    const y = local.container.y - 8;

    const ring = this.add.graphics().setDepth(10);
    ring.lineStyle(4, 0xffe17a, 0.95);
    ring.strokeCircle(x, y, 11);
    this.tweens.add({
      targets: ring,
      scaleX: 3.6,
      scaleY: 3.6,
      alpha: 0,
      duration: 620,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    const inner = this.add.graphics().setDepth(10);
    inner.lineStyle(2, 0xfff6c8, 0.9);
    inner.strokeCircle(x, y, 6);
    this.tweens.add({
      targets: inner,
      scaleX: 2.8,
      scaleY: 2.8,
      alpha: 0,
      duration: 480,
      ease: 'Cubic.easeOut',
      onComplete: () => inner.destroy(),
    });

    for (let i = 0; i < 14; i++) {
      const angle = (Math.PI * 2 * i) / 14 + Math.random() * 0.3;
      const distance = 26 + Math.random() * 34;
      const star = this.add
        .image(x, y, 'fx_star')
        .setTint(i % 2 === 0 ? 0xffe17a : 0xfff6c8)
        .setScale(0.45 + Math.random() * 0.35)
        .setDepth(11)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({
        targets: star,
        x: x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance - 10,
        angle: 180,
        alpha: 0,
        duration: 560 + Math.random() * 260,
        ease: 'Quad.easeOut',
        onComplete: () => star.destroy(),
      });
    }

    const label = this.makeLabel(`¡NIVEL ${payload.level}!`, '#ffe17a', 38, 0.5)
      .setOrigin(0.5, 0.5)
      .setPosition(x, y - 30)
      .setDepth(12);
    this.tweens.add({
      targets: label,
      y: y - 64,
      alpha: 0,
      scaleX: 0.62,
      scaleY: 0.62,
      duration: 1350,
      ease: 'Quad.easeOut',
      onComplete: () => label.destroy(),
    });

    local.sprite.setTint(0xffe17a);
    this.time.delayedCall(260, () => {
      if (local.sprite.active) local.sprite.clearTint();
    });
    this.cameras.main.flash(180, 255, 225, 130);
  }

  private floatText(x: number, y: number, text: string, color = '#fff6dc'): void {
    const label = this.makeLabel(text, color, 22, 0.2).setOrigin(0.5, 0.5).setPosition(x, y).setDepth(12);
    this.tweens.add({
      targets: label,
      y: y - 15,
      alpha: 0,
      duration: 720,
      ease: 'Quad.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  private weaponEndWorld(tileX: number, tileY: number, dir: Direction, forward: number, side = 0): { x: number; y: number } {
    const target = offsetTile({ x: tileX, y: tileY }, dir, forward, side);
    const pos = this.tilePosition(target.x, target.y);
    return { x: pos.x, y: pos.y - 9 };
  }

  private playAttackEffect(playerId: string, weaponId: WeaponId, dir: Direction, tileX: number, tileY: number): void {
    const actor = this.actorPosition(playerId, { x: tileX, y: tileY });
    if (!actor) return;
    const weapon = WEAPONS[weaponId];
    const bodyX = actor.x;
    const bodyY = actor.y - 13;
    const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
    const dy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;

    if (weapon.kind === 'melee') {
      // El arco visual crece con el alcance del arma/rol: cuchillo corto, espada amplia.
      const radius = 16 + weapon.range * 11;
      const half = Math.min(1.2, 0.78 + weapon.range * 0.1);
      const centerAngle = dir === 'right' ? 0 : dir === 'left' ? Math.PI : dir === 'down' ? Math.PI / 2 : -Math.PI / 2;
      const g = this.add.graphics().setDepth(9);
      g.lineStyle(2 + weapon.range, 0xffffff, 0.95);
      g.beginPath();
      g.arc(bodyX + dx * 8, bodyY + dy * 5, radius, centerAngle - half, centerAngle + half, false);
      g.strokePath();
      g.lineStyle(Math.max(2, weapon.range), 0x9ff3ff, 0.85);
      g.beginPath();
      g.arc(bodyX + dx * 9, bodyY + dy * 5, radius - 8, centerAngle - half, centerAngle + half, false);
      g.strokePath();
      this.tweens.add({
        targets: g,
        alpha: 0,
        scaleX: 1.18,
        scaleY: 1.18,
        duration: 170,
        onComplete: () => g.destroy(),
      });
      return;
    }

    const startX = bodyX + dx * 8;
    const startY = bodyY + dy * 5;
    if (weapon.pattern === 'cone') {
      // Las estrellas recorren todo el alcance del Invocador.
      for (const side of [-1, 0, 1]) {
        const end = this.weaponEndWorld(tileX, tileY, dir, weapon.range, side);
        const star = this.add.image(startX, startY, 'fx_star').setDepth(9).setScale(1.1);
        this.tweens.add({
          targets: star,
          x: end.x,
          y: end.y,
          angle: 360,
          duration: Math.max(220, weapon.range * 42),
          delay: side === 0 ? 0 : 25,
          onComplete: () => star.destroy(),
        });
      }
      return;
    }

    const end = this.weaponEndWorld(tileX, tileY, dir, weapon.range);
    const texture = weaponId === 'wand' || weaponId === 'staff' ? 'fx_orb' : weaponId === 'bow' ? 'fx_arrow' : 'fx_bullet';
    const shot = this.add.image(startX, startY, texture).setDepth(9);
    if (weaponId === 'wand') shot.setTint(0xb98cff).setScale(1.1);
    else if (weaponId === 'staff') shot.setTint(0xffe08a).setScale(1.1);
    else shot.setRotation(dir === 'right' ? 0 : dir === 'left' ? Math.PI : dir === 'down' ? Math.PI / 2 : -Math.PI / 2);
    // La duración del proyectil acompaña el alcance real del arma.
    const speedFactor = weaponId === 'wand' || weaponId === 'staff' ? 36 : weaponId === 'bow' ? 46 : 32;
    const duration = Math.max(200, weapon.range * speedFactor);
    this.tweens.add({
      targets: shot,
      x: end.x,
      y: end.y,
      duration,
      ease: 'Linear',
      onComplete: () => {
        if (weaponId === 'wand') {
          const ring = this.add.graphics().setDepth(9);
          ring.lineStyle(3, 0xb98cff, 0.9);
          ring.strokeCircle(end.x, end.y, 11);
          this.tweens.add({ targets: ring, alpha: 0, scaleX: 1.6, scaleY: 1.6, duration: 190, onComplete: () => ring.destroy() });
        }
        shot.destroy();
      },
    });
  }

  /** Animación única para cada ataque de nivel 30+. Devuelve true si pintó su efecto propio. */
  private playSkillSignatureFx(
    skillId: string,
    actorX: number,
    actorY: number,
    bodyX: number,
    bodyY: number,
    dir: Direction,
    color: number,
    pattern: SpecialAttackPattern,
    firstTarget?: { x: number; y: number },
  ): boolean {
    const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
    const dy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;
    const centerX = actorX;
    const centerY = actorY - 10;
    if (skillId === 'lanza-solar') {
      const beam = this.add.graphics().setDepth(9);
      beam.lineStyle(8, color, 0.35);
      beam.beginPath();
      beam.moveTo(bodyX + dx * 8, bodyY + dy * 5);
      beam.lineTo(bodyX + dx * 160, bodyY + dy * 160);
      beam.strokePath();
      beam.lineStyle(3, 0xffffff, 0.95);
      beam.beginPath();
      beam.moveTo(bodyX + dx * 8, bodyY + dy * 5);
      beam.lineTo(bodyX + dx * 160, bodyY + dy * 160);
      beam.strokePath();
      this.tweens.add({ targets: beam, alpha: 0, duration: 360, onComplete: () => beam.destroy() });
      const sun = this.add.image(actorX, actorY - 12, 'fx_star').setDepth(10).setTint(color).setScale(1.8).setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: sun, scale: 3.2, angle: 180, alpha: 0, duration: 440, onComplete: () => sun.destroy() });
      return true;
    }
    if (skillId === 'onda-sismica') {
      for (let i = 0; i < 5; i++) {
        const ring = this.add.graphics().setDepth(8);
        ring.lineStyle(7 - i, color, 0.9 - i * 0.12);
        ring.strokeCircle(centerX, centerY, 18);
        this.tweens.add({
          targets: ring,
          scaleX: 5.5 + i * 1.1,
          scaleY: 5.5 + i * 1.1,
          alpha: 0,
          duration: 650 + i * 150,
          delay: i * 70,
          ease: 'Cubic.easeOut',
          onComplete: () => ring.destroy(),
        });
      }
      for (let i = 0; i < 18; i++) {
        const angle = (Math.PI * 2 * i) / 18;
        const rock = this.add.image(centerX, centerY, 'fx_bullet').setDepth(9).setTint(0xc9a06a).setScale(1.25).setRotation(angle);
        this.tweens.add({
          targets: rock,
          x: centerX + Math.cos(angle) * (120 + Math.random() * 30),
          y: centerY + Math.sin(angle) * (120 + Math.random() * 30) - 15,
          alpha: 0,
          duration: 620 + Math.random() * 150,
          ease: 'Quad.easeOut',
          onComplete: () => rock.destroy(),
        });
      }
      const dust = this.add.circle(centerX, centerY, 44, color, 0.18).setDepth(7).setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: dust, scale: 3.2, alpha: 0, duration: 620, onComplete: () => dust.destroy() });
      this.cameras.main.shake(320, 0.011);
      return true;
    }
    if (skillId === 'tormenta-de-fuego') {
      for (let i = -2; i <= 2; i++) {
        const angle = Math.atan2(dy, dx) + i * 0.22;
        const fire = this.add.image(bodyX, bodyY, 'fx_star').setDepth(9).setTint(i % 2 === 0 ? 0xff7a1a : 0xffc24a).setScale(1.35).setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: fire,
          x: bodyX + Math.cos(angle) * 96,
          y: bodyY + Math.sin(angle) * 96,
          angle: 240,
          alpha: 0.15,
          scale: 2.0,
          duration: 480 + Math.abs(i) * 40,
          ease: 'Quad.easeOut',
          onComplete: () => fire.destroy(),
        });
      }
      return true;
    }
    if (skillId === 'centella-celeste') {
      const endX = firstTarget ? firstTarget.x : actorX + dx * 150;
      const endY = firstTarget ? firstTarget.y - 10 : actorY - 10 + dy * 150;
      const bolt = this.add.graphics().setDepth(9);
      const segments = 8;
      const points: Array<{ x: number; y: number }> = [{ x: bodyX, y: bodyY }];
      for (let i = 1; i < segments; i++) {
        const t = i / segments;
        points.push({
          x: bodyX + (endX - bodyX) * t + (i % 2 === 0 ? -1 : 1) * (10 + Math.random() * 12),
          y: bodyY + (endY - bodyY) * t + (i % 2 === 0 ? 1 : -1) * (8 + Math.random() * 10),
        });
      }
      points.push({ x: endX, y: endY });
      bolt.lineStyle(7, color, 0.35);
      bolt.beginPath();
      points.forEach((point, index) => (index === 0 ? bolt.moveTo(point.x, point.y) : bolt.lineTo(point.x, point.y)));
      bolt.strokePath();
      bolt.lineStyle(2, 0xffffff, 0.95);
      bolt.beginPath();
      points.forEach((point, index) => (index === 0 ? bolt.moveTo(point.x, point.y) : bolt.lineTo(point.x, point.y)));
      bolt.strokePath();
      this.tweens.add({ targets: bolt, alpha: 0, duration: 420, onComplete: () => bolt.destroy() });
      const burst = this.add.image(endX, endY, 'fx_star').setDepth(10).setTint(color).setScale(1.6).setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: burst, scale: 3, angle: 180, alpha: 0, duration: 380, onComplete: () => burst.destroy() });
      return true;
    }
    if (skillId === 'vortice-abisal') {
      const vortex = this.add.graphics().setDepth(8).setPosition(centerX, centerY);
      for (let i = 0; i < 4; i++) {
        vortex.lineStyle(3, color, 0.85 - i * 0.15);
        vortex.beginPath();
        vortex.arc(0, 0, 18 + i * 12, i * 0.9, i * 0.9 + Math.PI * 1.35, false);
        vortex.strokePath();
      }
      this.tweens.add({ targets: vortex, angle: 540, scaleX: 1.7, scaleY: 1.7, alpha: 0, duration: 620, ease: 'Cubic.easeIn', onComplete: () => vortex.destroy() });
      for (let i = 0; i < 12; i++) {
        const angle = (Math.PI * 2 * i) / 12;
        const shadow = this.add.image(centerX + Math.cos(angle) * 62, centerY + Math.sin(angle) * 62, 'fx_orb').setDepth(9).setTint(color).setScale(0.7).setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({ targets: shadow, x: centerX, y: centerY, angle: 180, alpha: 0, duration: 560, ease: 'Cubic.easeIn', onComplete: () => shadow.destroy() });
      }
      return true;
    }
    if (skillId === 'juicio-estelar') {
      const baseX = firstTarget ? firstTarget.x : actorX + dx * 72;
      const baseY = firstTarget ? firstTarget.y : actorY + dy * 72;
      for (let i = 0; i < 10; i++) {
        const star = this.add
          .image(baseX + (Math.random() - 0.5) * 96, baseY - 110 - Math.random() * 50, 'fx_star')
          .setDepth(9)
          .setTint(color)
          .setScale(1.1)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: star,
          x: baseX + (Math.random() - 0.5) * 96,
          y: baseY + (Math.random() - 0.5) * 64,
          angle: 360,
          alpha: 0.15,
          duration: 360 + Math.random() * 220,
          delay: i * 35,
          onComplete: () => star.destroy(),
        });
      }
      return true;
    }
    if (skillId === 'devastacion-total') {
      this.cameras.main.flash(220, 255, 120, 80);
      this.cameras.main.shake(360, 0.012);
      for (let i = 0; i < 3; i++) {
        const blast = this.add.graphics().setDepth(8);
        blast.fillStyle(color, 0.14);
        blast.fillCircle(centerX, centerY, 26 + i * 8);
        blast.lineStyle(6 - i, i === 0 ? 0xffffff : color, 0.9);
        blast.strokeCircle(centerX, centerY, 28 + i * 12);
        this.tweens.add({
          targets: blast,
          scaleX: 2.8 - i * 0.4,
          scaleY: 2.8 - i * 0.4,
          alpha: 0,
          duration: 520 + i * 120,
          ease: 'Cubic.easeOut',
          onComplete: () => blast.destroy(),
        });
      }
      for (let i = 0; i < 18; i++) {
        const angle = (Math.PI * 2 * i) / 18;
        const spark = this.add.image(centerX, centerY, 'fx_star').setDepth(10).setTint(i % 2 === 0 ? color : 0xffd166).setScale(1.1).setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: spark,
          x: centerX + Math.cos(angle) * 120,
          y: centerY + Math.sin(angle) * 120,
          angle: 220,
          alpha: 0,
          duration: 560,
          ease: 'Quad.easeOut',
          onComplete: () => spark.destroy(),
        });
      }
      return true;
    }
    return false;
  }

  /** Dibujo luminoso común al lanzar cualquier ataque de habilidad. */
  private playAttackFlourish(x: number, y: number, color: number, pattern: string): void {
    const radius = pattern === 'around3' || pattern === 'cone4' ? 42 : 28;
    const sigil = this.add.graphics().setDepth(8).setPosition(x, y);
    sigil.lineStyle(3, color, 0.85);
    sigil.strokeCircle(0, 0, radius);
    sigil.lineStyle(2, 0xffffff, 0.55);
    sigil.strokeCircle(0, 0, radius * 0.62);
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8;
      sigil.lineStyle(2, color, 0.75);
      sigil.beginPath();
      sigil.moveTo(Math.cos(angle) * radius * 0.8, Math.sin(angle) * radius * 0.8);
      sigil.lineTo(Math.cos(angle) * radius * 1.18, Math.sin(angle) * radius * 1.18);
      sigil.strokePath();
    }
    this.tweens.add({
      targets: sigil,
      angle: 90,
      scaleX: 1.25,
      scaleY: 1.25,
      alpha: 0,
      duration: 480,
      ease: 'Cubic.easeOut',
      onComplete: () => sigil.destroy(),
    });
    for (let i = 0; i < 6; i++) {
      const angle = Math.random() * Math.PI * 2;
      const star = this.add
        .image(x, y, 'fx_star')
        .setDepth(9)
        .setTint(i % 2 === 0 ? color : 0xffffff)
        .setScale(0.5)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({
        targets: star,
        x: x + Math.cos(angle) * radius * 1.15,
        y: y + Math.sin(angle) * radius * 1.15,
        angle: 180,
        alpha: 0,
        duration: 460 + Math.random() * 180,
        ease: 'Quad.easeOut',
        onComplete: () => star.destroy(),
      });
    }
  }

  /** Ataque principal secundario (Nv. 30): onda expansiva que golpea a varios animales. */
  private playSecondaryAttackEffect(playerId: string): void {
    const actor = this.actorPosition(playerId);
    if (!actor) return;
    const x = actor.x;
    const y = actor.y - 10;
    const ring = this.add.graphics().setDepth(9);
    ring.lineStyle(5, 0xffc24a, 0.95);
    ring.strokeCircle(x, y, 40);
    ring.lineStyle(2, 0xffffff, 0.85);
    ring.strokeCircle(x, y, 26);
    this.tweens.add({
      targets: ring,
      scaleX: 1.5,
      scaleY: 1.5,
      alpha: 0,
      duration: 380,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI * 2 * i) / 10;
      const star = this.add
        .image(x, y, 'fx_star')
        .setTint(i % 2 === 0 ? 0xffc24a : 0xffffff)
        .setScale(0.55)
        .setDepth(10)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({
        targets: star,
        x: x + Math.cos(angle) * 68,
        y: y + Math.sin(angle) * 68,
        alpha: 0,
        angle: 180,
        duration: 360,
        ease: 'Quad.easeOut',
        onComplete: () => star.destroy(),
      });
    }
    this.cameras.main.shake(120, 0.004);
  }

  private showHit(hit: AttackHit): void {
    const view = this.wildViews.get(hit.spawnId);
    if (!view) return;
    const x = view.container.x;
    const y = view.container.y;
    view.sprite.setTintFill(0xffffff);
    this.time.delayedCall(80, () => {
      if (view.sprite.active) view.sprite.clearTint();
    });
    this.floatText(x, y - 25, `-${hit.damage}`, hit.defeated ? '#ffe17a' : '#fff6dc');
  }

  private handlePlayerAttacked(payload: AttackPayload): void {
    const localProfile = this.bridge.getLocalPlayer();
    if (!payload.playerId || payload.playerId === localProfile?.id) {
      // El efecto local ya se reprodujo al pulsar atacar.
    } else {
      const remote = this.remotes.get(payload.playerId);
      if (remote) {
        remote.dir = payload.dir;
        if (!remote.moving) {
          remote.sprite.stop();
          remote.sprite.setFrame(baseFrame(payload.dir));
        }
        if (payload.secondary) this.playSecondaryAttackEffect(payload.playerId);
        else this.playAttackEffect(payload.playerId, payload.weapon, payload.dir, remote.x, remote.y);
      }
    }
    for (const hit of payload.hits) this.showHit(hit);
  }

  private handleSkillTriggered(payload: SkillPayload): void {
    const actor = this.actorPosition(payload.playerId);
    if (!actor) return;
    const species = SPECIES[payload.speciesId];
    const color = Phaser.Display.Color.HexStringToColor(species.color).color;
    const bodyX = actor.x;
    const bodyY = actor.y - 13;

    if (payload.kind === 'attack' && payload.hits && payload.hits.length > 0) {
      const first = payload.hits[0];
      const targetView = this.wildViews.get(first.spawnId);
      const targetX = targetView ? targetView.container.x : bodyX + 24;
      const targetY = targetView ? targetView.container.y - 9 : bodyY;
      const orb = this.add.image(bodyX, bodyY, 'fx_orb').setDepth(9).setTint(color).setScale(1.3);
      this.tweens.add({
        targets: orb,
        x: targetX,
        y: targetY,
        duration: 190,
        ease: 'Quad.easeIn',
        onComplete: () => {
          const ring = this.add.graphics().setDepth(9);
          ring.lineStyle(3, color, 0.9);
          ring.strokeCircle(targetX, targetY, 10);
          this.tweens.add({ targets: ring, alpha: 0, scaleX: 1.7, scaleY: 1.7, duration: 180, onComplete: () => ring.destroy() });
          orb.destroy();
        },
      });
      this.time.delayedCall(170, () => {
        for (const hit of payload.hits ?? []) this.showHit(hit);
      });
    } else if (payload.kind === 'heal') {
      const amount = payload.heal ?? 0;
      this.floatText(bodyX, actor.y - 28, `+${amount}`, '#8ef08a');
      const spark = this.add.image(bodyX, bodyY, 'fx_orb').setDepth(9).setTint(0x7be37b).setScale(1.4);
      this.tweens.add({
        targets: spark,
        y: bodyY - 18,
        alpha: 0,
        scale: 2.4,
        duration: 520,
        onComplete: () => spark.destroy(),
      });
    } else if (payload.kind === 'shield') {
      const targetContainer =
        payload.playerId === this.bridge.getLocalPlayer()?.id ? this.local?.container : this.remotes.get(payload.playerId)?.container;
      this.floatText(bodyX, actor.y - 28, `Escudo +${payload.shield ?? 0}`, '#8fdcff');
      if (targetContainer) {
        const bubble = this.add.image(0, -12, 'fx_orb').setTint(0x66d9ff).setAlpha(0.35).setScale(3.2).setDepth(8);
        targetContainer.add(bubble);
        this.tweens.add({ targets: bubble, alpha: 0.2, scale: 3.5, duration: 520, yoyo: true, repeat: 1 });
        this.time.delayedCall(Math.min(payload.durationMs ?? 1500, 2200), () => bubble.destroy());
      }
    }
  }

  private handlePlayerHurt(payload: HurtPayload): void {
    const actor = this.actorPosition(payload.playerId);
    if (!actor) return;
    if (payload.damage > 0) {
      this.floatText(actor.x, actor.y - 28, `-${payload.damage}`, '#ff8a7a');
    } else if (payload.absorbed > 0) {
      this.floatText(actor.x, actor.y - 28, `Bloqueado ${payload.absorbed}`, '#8fdcff');
    }
    const sprite =
      payload.playerId === this.bridge.getLocalPlayer()?.id ? this.local?.sprite : this.remotes.get(payload.playerId)?.sprite;
    if (sprite && payload.damage > 0) {
      sprite.setTintFill(0xff8a7a);
      this.time.delayedCall(90, () => {
        if (sprite.active) sprite.clearTint();
      });
    }
    if (payload.playerId === this.bridge.getLocalPlayer()?.id && payload.damage > 0) {
      this.cameras.main.shake(90, 0.003);
    }
  }

  /* ---------------------------------- Efectos de habilidades del héroe ---------------------------------- */

  private actorContainer(playerId: string): Phaser.GameObjects.Container | null {
    if (this.local && playerId === this.bridge.getLocalPlayer()?.id) return this.local.container;
    return this.remotes.get(playerId)?.container ?? null;
  }

  private playShieldFx(container: Phaser.GameObjects.Container, durationMs: number): void {
    const bubble = this.add.image(0, -12, 'fx_orb').setTint(0x66d9ff).setAlpha(0.35).setScale(3.2).setDepth(8);
    container.add(bubble);
    this.tweens.add({ targets: bubble, alpha: 0.2, scale: 3.5, duration: 520, yoyo: true, repeat: 1 });
    this.time.delayedCall(Math.min(durationMs || 1800, 3200), () => {
      if (bubble.active) bubble.destroy();
    });
  }

  private playHasteFx(x: number, y: number, color: number): void {
    const g = this.add.graphics().setDepth(9);
    g.lineStyle(2, color, 0.9);
    for (const [ox, oy, len] of [
      [-9, -22, -22],
      [-5, -13, -18],
      [6, -24, -20],
      [8, -10, -16],
      [-11, -4, -14],
    ] as const) {
      g.lineBetween(x + ox, y + oy, x + ox + len, y + oy);
    }
    this.tweens.add({ targets: g, alpha: 0, duration: 560, ease: 'Quad.easeOut', onComplete: () => g.destroy() });
  }

  private playDamageAuraFx(x: number, y: number, color: number): void {
    const g = this.add.graphics().setDepth(8);
    g.fillStyle(color, 0.22);
    g.fillCircle(x, y, 13);
    g.lineStyle(3, color, 0.95);
    g.strokeCircle(x, y, 13);
    this.tweens.add({ targets: g, alpha: 0, duration: 700, ease: 'Quad.easeOut', onComplete: () => g.destroy() });
  }

  private playHealAuraFx(x: number, y: number, color: number): void {
    const g = this.add.graphics().setDepth(8);
    g.lineStyle(3, 0x8ef08a, 0.9);
    g.strokeCircle(x, y, 11);
    this.tweens.add({ targets: g, alpha: 0, scaleX: 1.4, scaleY: 1.4, duration: 520, onComplete: () => g.destroy() });
    for (const offset of [-8, 0, 8]) {
      const spark = this.add.image(x + offset, y + 8, 'fx_orb').setDepth(9).setTint(color).setScale(0.9);
      this.tweens.add({
        targets: spark,
        y: y - 20,
        alpha: 0,
        duration: 620,
        delay: Math.abs(offset) * 12,
        onComplete: () => spark.destroy(),
      });
    }
  }

  private playSpecialFx(
    actorX: number,
    actorY: number,
    bodyX: number,
    bodyY: number,
    dir: Direction,
    pattern: SpecialAttackPattern,
    color: number,
    firstTarget?: { x: number; y: number },
  ): void {
    const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
    const dy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;

    if (pattern === 'around1' || pattern === 'around2' || pattern === 'around3') {
      const radius = pattern === 'around1' ? 15 : pattern === 'around2' ? 28 : 44;
      const ring = this.add.graphics().setDepth(9);
      ring.lineStyle(4, color, 0.95);
      ring.strokeCircle(actorX, actorY - 10, radius);
      ring.lineStyle(2, 0xffffff, 0.8);
      ring.strokeCircle(actorX, actorY - 10, radius * 0.62);
      this.tweens.add({
        targets: ring,
        alpha: 0,
        scaleX: 1.25,
        scaleY: 1.25,
        duration: 300,
        ease: 'Quad.easeOut',
        onComplete: () => ring.destroy(),
      });
      return;
    }

    if (pattern === 'front1') {
      const centerAngle = dir === 'right' ? 0 : dir === 'left' ? Math.PI : dir === 'down' ? Math.PI / 2 : -Math.PI / 2;
      const g = this.add.graphics().setDepth(9);
      g.lineStyle(5, color, 0.95);
      g.beginPath();
      g.arc(bodyX + dx * 8, bodyY + dy * 5, 20, centerAngle - 0.95, centerAngle + 0.95, false);
      g.strokePath();
      g.lineStyle(2, 0xffffff, 0.9);
      g.beginPath();
      g.arc(bodyX + dx * 8, bodyY + dy * 5, 24, centerAngle - 0.7, centerAngle + 0.7, false);
      g.strokePath();
      this.tweens.add({
        targets: g,
        alpha: 0,
        scaleX: 1.15,
        scaleY: 1.15,
        duration: 210,
        onComplete: () => g.destroy(),
      });
      return;
    }

    if (pattern === 'line1' || pattern === 'line_pierce4') {
      const range = pattern === 'line1' ? 8 : 10;
      const startX = bodyX + dx * 8;
      const startY = bodyY + dy * 5;
      const endX = startX + dx * 16 * range;
      const endY = startY + dy * 16 * range;
      const beam = this.add.graphics().setDepth(9);
      beam.lineStyle(7, color, 0.45);
      beam.lineBetween(startX, startY, endX, endY);
      beam.lineStyle(3, 0xffffff, 0.95);
      beam.lineBetween(startX, startY, endX, endY);
      this.tweens.add({ targets: beam, alpha: 0, duration: 340, ease: 'Quad.easeOut', onComplete: () => beam.destroy() });
      const tip = this.add.image(endX, endY, 'fx_star').setDepth(9).setTint(color).setScale(1.3);
      this.tweens.add({ targets: tip, alpha: 0, scale: 2.2, duration: 300, onComplete: () => tip.destroy() });
      return;
    }

    if (pattern === 'splash_line') {
      const startX = bodyX + dx * 8;
      const startY = bodyY + dy * 5;
      const targetX = firstTarget ? firstTarget.x : startX + dx * 16 * 6;
      const targetY = firstTarget ? firstTarget.y - 9 : startY + dy * 16 * 6;
      const shot = this.add.image(startX, startY, 'fx_bullet').setDepth(9).setTint(color).setScale(1.2);
      this.tweens.add({
        targets: shot,
        x: targetX,
        y: targetY,
        duration: 170,
        ease: 'Quad.easeIn',
        onComplete: () => {
          shot.destroy();
          const ring = this.add.graphics().setDepth(9);
          ring.fillStyle(color, 0.25);
          ring.fillCircle(targetX, targetY, 15);
          ring.lineStyle(4, color, 0.95);
          ring.strokeCircle(targetX, targetY, 15);
          this.tweens.add({
            targets: ring,
            alpha: 0,
            scaleX: 1.5,
            scaleY: 1.5,
            duration: 260,
            onComplete: () => ring.destroy(),
          });
        },
      });
      return;
    }

    // cone4: abanico de tres estrellas.
    const spread = [-0.42, 0, 0.42];
    for (const angle of spread) {
      const baseAngle = Math.atan2(dy, dx) + angle;
      const endX = bodyX + Math.cos(baseAngle) * 16 * 3.4;
      const endY = bodyY + Math.sin(baseAngle) * 16 * 3.4;
      const star = this.add.image(bodyX + dx * 8, bodyY + dy * 5, 'fx_star').setDepth(9).setTint(color).setScale(1.1);
      this.tweens.add({
        targets: star,
        x: endX,
        y: endY,
        angle: 360,
        alpha: 0.2,
        duration: 300,
        onComplete: () => star.destroy(),
      });
    }
  }

  /** Animaciones de habilidades activas: buffs, escudo, curación y ataques especiales. */
  private handleAbilityCast(payload: AbilityCastPayload): void {
    const actor = this.actorPosition(payload.playerId);
    if (!actor) return;
    const bodyX = actor.x;
    const bodyY = actor.y - 13;
    const color = Phaser.Display.Color.HexStringToColor(payload.color ?? '#ffe38a').color;

    if (payload.tick) {
      if (payload.heal && payload.heal > 0) {
        this.floatText(actor.x, actor.y - 28, `+${payload.heal}`, '#8ef08a');
        const spark = this.add.image(bodyX, bodyY, 'fx_orb').setDepth(9).setTint(0x7be37b).setScale(1.1);
        this.tweens.add({
          targets: spark,
          y: bodyY - 16,
          alpha: 0,
          scale: 2,
          duration: 460,
          onComplete: () => spark.destroy(),
        });
      }
      return;
    }

    if (payload.kind === 'special_attack') {
      const dir = payload.dir ?? 'down';
      const firstView = payload.hits?.[0] ? this.wildViews.get(payload.hits[0].spawnId) : undefined;
      const firstTarget = firstView ? { x: firstView.container.x, y: firstView.container.y } : undefined;
      this.playAttackFlourish(actor.x, actor.y - 10, color, payload.pattern ?? 'front1');
      const signature = this.playSkillSignatureFx(
        payload.skillId ?? '',
        actor.x,
        actor.y,
        bodyX,
        bodyY,
        dir,
        color,
        payload.pattern ?? 'front1',
        firstTarget,
      );
      if (signature) {
        // Animación propia del ataque; el resaltado de impactos sigue abajo.
      } else if (payload.skillId === 'ataque-multiple') {
        this.playSecondaryAttackEffect(payload.playerId);
      } else {
        this.playSpecialFx(actor.x, actor.y, bodyX, bodyY, dir, payload.pattern ?? 'front1', color, firstTarget);
      }
      const delay = payload.pattern === 'splash_line' ? 180 : 110;
      this.time.delayedCall(delay, () => {
        for (const hit of payload.hits ?? []) this.showHit(hit);
      });
      return;
    }

    const container = this.actorContainer(payload.playerId);
    if (payload.shield) {
      if (container) this.playShieldFx(container, payload.durationMs ?? 2000);
      this.floatText(actor.x, actor.y - 30, `Escudo +${payload.shield}`, '#8fdcff');
    }
    if (payload.haste) this.playHasteFx(bodyX, bodyY, color);
    if (payload.damageBuff) this.playDamageAuraFx(bodyX, bodyY, color);
    if (payload.kind === 'heal_over_time' && payload.heal) {
      this.playHealAuraFx(bodyX, bodyY, color);
      this.floatText(actor.x, actor.y - 30, `+${payload.heal} HP/s`, '#8ef08a');
    }
    if (payload.haste && !payload.shield && !payload.damageBuff) {
      this.floatText(actor.x, actor.y - 30, '¡Velocidad!', '#9ff3ff');
    }
  }

  /* ---------------------------------- Invocaciones ---------------------------------- */

  private handleSummonSpawned(summon: SummonSnapshotPayload): void {
    if (!this.mapId) return;
    if (this.summonViews.has(summon.id)) return;
    const pos = this.tilePosition(summon.x, summon.y);
    const container = this.add.container(pos.x, pos.y).setDepth(5);
    const sprite = this.add.sprite(0, 0, `ow_${summon.speciesId}`).setOrigin(0.5, 1).play(wildAnimKey(summon.speciesId));
    const label = this.makeLabel(`${summon.name} Nv.${summon.level}`, '#a8e6ff', 15, 0.24).setPosition(0, -21);
    container.add([sprite, label]);
    const view: SummonView = { id: summon.id, ownerId: summon.ownerId, container, sprite, label, x: summon.x, y: summon.y };
    this.summonViews.set(summon.id, view);
    container.setScale(0.4).setAlpha(0);
    this.tweens.add({ targets: container, scale: 1, alpha: 1, duration: 260, ease: 'Back.easeOut' });
  }

  private handleSummonMoved(payload: { summonId: string; x: number; y: number }): void {
    const view = this.summonViews.get(payload.summonId);
    if (!view) return;
    const destination = this.tilePosition(payload.x, payload.y);
    view.x = payload.x;
    view.y = payload.y;
    this.tweens.add({
      targets: view.container,
      x: destination.x,
      y: destination.y,
      duration: 280,
      ease: 'Linear',
    });
  }

  private handleSummonRemoved(payload: { summonId: string }): void {
    const view = this.summonViews.get(payload.summonId);
    if (!view) return;
    this.tweens.add({
      targets: view.container,
      alpha: 0,
      scale: 0.4,
      duration: 220,
      onComplete: () => view.container.destroy(true),
    });
    this.summonViews.delete(payload.summonId);
  }

  private handleSummonAttacked(payload: SummonAttackedPayload): void {
    const view = this.summonViews.get(payload.summonId);
    if (!view) return;
    const bodyY = view.container.y - 10;
    for (const hit of payload.hits) {
      const targetView = this.wildViews.get(hit.spawnId);
      const targetX = targetView ? targetView.container.x : view.container.x + 24;
      const targetY = targetView ? targetView.container.y - 9 : bodyY;
      const orb = this.add.image(view.container.x, bodyY, 'fx_star').setDepth(9).setTint(0x9fe8ff).setScale(1.1);
      this.tweens.add({
        targets: orb,
        x: targetX,
        y: targetY,
        angle: 360,
        duration: 190,
        ease: 'Quad.easeIn',
        onComplete: () => orb.destroy(),
      });
      this.time.delayedCall(170, () => this.showHit(hit));
    }
  }

  private handleCaptureResult(payload: CapturePayload): void {
    const actor = this.actorPosition(payload.playerId);
    const view = this.wildViews.get(payload.spawnId);
    if (!actor) return;
    const targetX = view ? view.container.x : actor.x;
    const targetY = view ? view.container.y - 8 : actor.y - 16;
    const orb = this.add.image(actor.x, actor.y - 14, 'fx_orb').setDepth(9).setTint(0xffe066).setScale(1.25);
    this.tweens.add({
      targets: orb,
      x: targetX,
      y: targetY,
      duration: 190,
      ease: 'Quad.easeIn',
      onComplete: () => {
        orb.destroy();
        this.floatText(
          targetX,
          targetY - 18,
          payload.success ? '¡Capturado!' : `Falló (${Math.round(payload.chance * 100)}%)`,
          payload.success ? '#8ef08a' : '#ffb46e',
        );
      },
    });
  }

  /* ---------------------------------- Prompt de interacción ---------------------------------- */

  private findTarget(): InteractTarget | null {
    const local = this.local;
    const mapId = this.mapId;
    const profile = this.bridge.getLocalPlayer();
    if (!local || !mapId || !profile) return null;
    const room = this.bridge.getRoom();
    if (!room) return null;
    const me = { x: local.x, y: local.y };

    let infoWild: WildSpawn | null = null;
    for (const wild of room.wilds) {
      if (!isAdjacent(me, wild)) continue;
      if (canCaptureWild(wild.hp, wild.maxHp)) {
        const chance = fieldCaptureChance(
          wild.hp,
          wild.maxHp,
          profile.level,
          wild.level,
          passiveTotals(profile).captureBonus,
        );
        return {
          kind: 'wild',
          id: wild.id,
          label: `Capturar a ${SPECIES[wild.speciesId].name} Nv. ${wild.level} (${Math.round(chance * 100)}%)`,
        };
      }
      infoWild = wild;
    }

    for (const node of room.nodes) {
      if (isAdjacent(me, node) && node.ready) return { kind: 'node', id: node.id, label: 'Recoger bayas' };
    }

    const map = getMap(mapId);
    for (const npc of map.npcs) {
      if (!isAdjacent(me, npc)) continue;
      const label =
        npc.kind === 'board'
          ? 'Ver tablón de misiones'
          : npc.kind === 'healer'
            ? `Curar con ${npc.name}`
            : npc.kind === 'shop'
              ? 'Bazar: comprar animabolas y pociones'
              : npc.kind === 'trainer'
                ? `Maestra Eira: prueba del ${ROLES[profile.role].name}`
                : npc.kind === 'dungeon'
                  ? `${npc.name}: entrar en la mazmorra`
                  : 'Forja: mejorar arma';
      return {
        kind: 'npc',
        id: npc.id,
        npcKind: npc.kind,
        label,
        ...(npc.dungeonId ? { dungeonId: npc.dungeonId } : {}),
      };
    }

    if (infoWild) {
      return {
        kind: 'info',
        label: `Debilita a ${SPECIES[infoWild.speciesId].name} Nv. ${infoWild.level} con ${WEAPONS[profile.weapon].name} (≤50 % HP)`,
      };
    }

    for (const node of room.nodes) {
      if (isAdjacent(me, node) && !node.ready) return { kind: 'info', label: 'Arbusto vacío (regenerando)' };
    }

    for (const exit of map.exits) {
      if (!isAdjacent(me, exit)) continue;
      if (profile.level < exit.requiredLevel) {
        return {
          kind: 'info',
          label: `Nivel ${exit.requiredLevel} requerido · ${getMap(exit.toMapId).name}`,
        };
      }
      return { kind: 'info', label: `Camino a ${getMap(exit.toMapId).name}` };
    }
    return null;
  }

  private refreshPrompt(): void {
    const target = this.findTarget();
    const sig = target ? `${target.kind}:${'id' in target ? target.id : ''}:${target.label}` : '';
    if (sig === this.currentTargetSig) return;
    this.currentTargetSig = sig;
    this.currentTarget = target;
    this.bridge.setPrompt(target);
    this.promptHidden = target === null;
  }

  public refreshPromptSoon(): void {
    this.currentTargetSig = '__refresh__';
  }

  /** Instantánea de depuración (la usa el smoke test E2E). */
  public getDebugInfo(): {
    tile: { x: number; y: number; dir: Direction; moving: boolean; traveling: boolean } | null;
    remotes: string[];
    mapId: string | null;
    prompt: string | null;
    promptKind: string | null;
    camera: { zoom: number; viewWidth: number; viewHeight: number; tilesX: number; tilesY: number };
    wilds: Array<{ id: string; speciesId: string; level: number; hp: number; maxHp: number; aggro: boolean; x: number; y: number }>;
  } {
    const local = this.local;
    const cam = this.cameras.main;
    const viewWidth = cam ? this.scale.width : 0;
    const viewHeight = cam ? this.scale.height : 0;
    const zoom = cam ? cam.zoom : 1;
    return {
      tile: local
        ? { x: local.x, y: local.y, dir: local.dir, moving: local.moving, traveling: local.traveling }
        : null,
      remotes: [...this.remotes.values()].map((remote) => remote.name),
      mapId: this.mapId,
      prompt: this.currentTarget?.label ?? null,
      promptKind: this.currentTarget?.kind ?? null,
      camera: {
        zoom,
        viewWidth,
        viewHeight,
        tilesX: Math.round((viewWidth / zoom / TILE_SIZE) * 10) / 10,
        tilesY: Math.round((viewHeight / zoom / TILE_SIZE) * 10) / 10,
      },
      wilds: [...this.wildViews.values()].map((w) => ({
        id: w.id,
        speciesId: w.speciesId,
        level: w.level,
        hp: w.hp,
        maxHp: w.maxHp,
        aggro: w.aggro,
        x: w.x,
        y: w.y,
      })),
    };
  }
}
