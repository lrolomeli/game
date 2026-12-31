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
  skillDisplayName,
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
  frozen: boolean;
  poisoned: boolean;
  baseTint: number | null;
  ice: Phaser.GameObjects.Graphics;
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
  evaded?: boolean;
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
  kind?: ActiveEffectKind | 'special_attack' | 'poison';
  hits?: AttackHit[];
  heal?: number;
  shield?: number;
  haste?: number;
  damageBuff?: number;
  effectValue?: number;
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
  private readonly sealViews = new Map<string, Phaser.GameObjects.Image>();
  private readonly chatBubbles = new Map<string, Phaser.GameObjects.Container>();
  private readonly rockViews = new Map<string, Phaser.GameObjects.Graphics>();
  private readonly plateViews = new Map<string, Phaser.GameObjects.Image>();
  private readonly pathViews = new Map<string, Phaser.GameObjects.Graphics>();
  private readonly worldPortalViews: Phaser.GameObjects.GameObject[] = [];

  private currentTarget: InteractTarget | null = null;
  private currentTargetSig = '';
  private promptHidden = true;
  private lastRemoteClickId: string | null = null;
  private lastRemoteClickAt = 0;
  private lastNpcClickId: string | null = null;
  private lastNpcClickAt = 0;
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
    this.bus.on(EVENTS.chatMessage, this.handleChatMessage, this);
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
      this.bus.off(EVENTS.chatMessage, this.handleChatMessage, this);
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
    const effectKinds = this.bridge.getLocalEffectKinds();
    if (this.local) {
      const colossus = effectKinds.includes('colossus');
      const stealthed = effectKinds.includes('stealth');
      this.local.container.setScale(colossus ? 1.55 : 1);
      this.local.container.setAlpha(stealthed ? 0.4 : 1);
    }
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
          this.bridge.interact({
            kind: 'info',
            label: `«${skillDisplayName(def, profile.role)}» se desbloquea en el nivel ${def.unlockLevel}`,
          });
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
    const speed = this.bridge.getAttackSpeedMultiplier();
    local.nextAttackAt = this.time.now + weapon.cooldownMs / speed + 15;
    if (local.dir !== dir) this.faceLocal(dir);
    this.bridge.sendAttack(dir);
    this.playAttackEffect(profile.id, profile.weapon, dir, local.x, local.y);
  }

  private trySecondaryAttack(dir: Direction): void {
    const local = this.local;
    const profile = this.bridge.getLocalPlayer();
    if (!local || !profile) return;
    const weapon = WEAPONS[profile.weapon];
    const speed = this.bridge.getAttackSpeedMultiplier();
    local.nextAttackAt = this.time.now + Math.max(weapon.cooldownMs, SECONDARY_ATTACK_COOLDOWN_MS) / speed + 15;
    if (local.dir !== dir) this.faceLocal(dir);
    this.bridge.sendSecondaryAttack(dir);
    this.playSecondaryAttackEffect(profile.id, profile.role);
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
    this.chatBubbles.clear();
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
      const npcImage = this.add.image(pos.x, pos.y, npc.sprite).setOrigin(0.5, 1).setDepth(2);
      npcImage.setInteractive();
      npcImage.on('pointerdown', () => {
        const now = this.time.now;
        if (this.lastNpcClickId === npc.id && now - this.lastNpcClickAt <= 360) {
          this.lastNpcClickId = null;
          this.lastNpcClickAt = 0;
          this.bridge.interact({
            kind: 'npc',
            id: npc.id,
            npcKind: npc.kind,
            label: npc.name,
            ...(npc.dungeonId ? { dungeonId: npc.dungeonId } : {}),
          });
          return;
        }
        this.lastNpcClickId = npc.id;
        this.lastNpcClickAt = now;
      });
      const shortName =
        npc.kind === 'board'
          ? 'Tablón'
          : npc.kind === 'shop'
            ? 'Bazar'
            : npc.kind === 'trainer'
              ? 'Maestra'
              : npc.kind === 'dungeon'
                ? 'Capitán'
                : npc.kind === 'dungeon-exit'
                  ? 'Salida'
                  : npc.name;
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
   * Zoom de cámara referido a una vista fija de 960×540 a zoom 3:
   * el contenido (mapa, sprites, FX) se escala de forma uniforme con el
   * tamaño de la pantalla, de modo que el rango visible de mundo sea el
   * mismo en cualquier resolución. Si el mapa es más pequeño que esa vista,
   * se aumenta el zoom lo justo para no mostrar fuera de sus límites.
   */
  private cameraZoom(): number {
    const width = Math.max(320, this.scale.width || 960);
    const height = Math.max(200, this.scale.height || 540);
    const REFERENCE_WIDTH = 960;
    const REFERENCE_HEIGHT = 540;
    const REFERENCE_ZOOM = 3;
    const base =
      REFERENCE_ZOOM * Math.min(width / REFERENCE_WIDTH, height / REFERENCE_HEIGHT);
    const map = this.mapId ? getMap(this.mapId) : null;
    if (!map) return base;
    const fit = Math.max(
      width / (map.width * TILE_SIZE),
      height / (map.height * TILE_SIZE),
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
    let baseTint: number | null = null;
    if (dungeon) {
      // Las bestias de la mazmorra se ven retorcidas: tono enfermizo y ojos rojos.
      baseTint = boss ? 0xff6a4a : 0xa85078;
      sprite.setTint(baseTint);
      const eyeScale = Math.min(scale, 3.8);
      const eyeY = -9 * eyeScale;
      const eyeX = 3.1 * eyeScale;
      const eyeR = Math.max(1.2, 1.1 * eyeScale);
      children.push(
        this.add.circle(-eyeX, eyeY, eyeR, 0xff1a1a, 1),
        this.add.circle(eyeX, eyeY, eyeR, 0xff1a1a, 1),
      );
    } else {
      baseTint = this.wildTintForMap(this.mapId);
      if (baseTint !== null) sprite.setTint(baseTint);
    }
    const ice = this.add.graphics();
    ice.fillStyle(0x8fdcff, 0.35);
    ice.fillEllipse(0, -8 * scale, 18 * scale, 22 * scale);
    ice.lineStyle(1.5, 0xe8fbff, 0.9);
    ice.strokeEllipse(0, -8 * scale, 18 * scale, 22 * scale);
    ice.setVisible(false);
    children.push(ice);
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
      frozen: Boolean(wild.frozen),
      poisoned: Boolean(wild.poisoned),
      baseTint,
      ice,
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
      view.frozen = Boolean(spawn.frozen);
      view.poisoned = Boolean(spawn.poisoned);
    }
    const ratio = Math.max(0, Math.min(1, view.hp / Math.max(1, view.maxHp)));
    view.label.setText(
      `${view.frozen ? '❄ ' : ''}${view.poisoned ? '☠ ' : ''}${view.boss ? 'JEFE ' : ''}${view.aggro ? '!' : ''}Nv.${view.level}`,
    );
    view.label.setColor(
      view.frozen ? '#bff4ff' : view.poisoned ? '#a8f08a' : view.boss ? '#ff8a5a' : view.aggro ? '#ffb46e' : '#fff6dc',
    );
    view.ice.setVisible(view.frozen);
    this.refreshWildTint(view);
    view.barFill.width = (view.boss ? 28 : 15) * ratio;
    const color = ratio > 0.5 ? 0x5ad16a : ratio > 0.2 ? 0xf0c24f : 0xe86a5a;
    view.barFill.setFillStyle(color, 1);
  }

  private refreshWildTint(view: WildView): void {
    if (!view.sprite.active) return;
    if (view.frozen) view.sprite.setTint(0x9fe8ff);
    else if (view.poisoned) view.sprite.setTint(0x9be27a);
    else if (view.baseTint !== null) view.sprite.setTint(view.baseTint);
    else view.sprite.clearTint();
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

  /** Globo de texto sobre el personaje que habla; dura unos segundos y no se guarda. */
  private handleChatMessage(message: {
    playerId: string;
    playerName: string;
    role: RoleId;
    text: string;
  }): void {
    const localProfile = this.bridge.getLocalPlayer();
    const container =
      localProfile && message.playerId === localProfile.id
        ? this.local?.container
        : this.remotes.get(message.playerId)?.container;
    if (!container) return;
    const previous = this.chatBubbles.get(message.playerId);
    if (previous) previous.destroy(true);
    const bubbleText = this.add
      .text(0, 0, message.text, {
        fontFamily: '"VT323", monospace',
        fontSize: '24px',
        color: '#fff6d8',
        stroke: '#241820',
        strokeThickness: 3,
        align: 'center',
        wordWrap: { width: 340, useAdvancedWrap: true },
      })
      .setOrigin(0.5, 1)
      .setScale(0.3);
    const width = Math.min(120, bubbleText.displayWidth) + 10;
    const height = bubbleText.displayHeight + 8;
    const background = this.add.graphics();
    background.fillStyle(0x1b1421, 0.94);
    background.fillRoundedRect(-width / 2, -height - 2, width, height, 6);
    background.lineStyle(2, 0xd8c188, 0.9);
    background.strokeRoundedRect(-width / 2, -height - 2, width, height, 6);
    background.fillTriangle(-5, -2, 5, -2, 0, 6);
    bubbleText.setPosition(0, -4);
    const bubble = this.add.container(0, -36, [background, bubbleText]);
    container.add(bubble);
    this.chatBubbles.set(message.playerId, bubble);
    this.time.delayedCall(4200, () => {
      if (this.chatBubbles.get(message.playerId) !== bubble) return;
      this.chatBubbles.delete(message.playerId);
      if (bubble.active) bubble.destroy(true);
    });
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
      for (const image of this.sealViews.values()) image.destroy();
      for (const graphics of this.rockViews.values()) graphics.destroy();
      for (const image of this.plateViews.values()) image.destroy();
      for (const graphics of this.pathViews.values()) graphics.destroy();
      this.runeViews.clear();
      this.runeLabelViews.clear();
      this.portalViews.clear();
      this.eventViews.clear();
      this.sealViews.clear();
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

    const activeSeals = new Set<string>();
    const sealColors: Record<string, number> = {
      fuerza: 0xff9d4d,
      sigilo: 0xc6a7ff,
      traslacion: 0x5bd7ff,
      precision: 0x9be27a,
    };
    for (const seal of state.challenge?.seals ?? []) {
      if (seal.done) continue;
      activeSeals.add(seal.id);
      let image = this.sealViews.get(seal.id);
      if (!image) {
        const pos = this.tilePosition(seal.x, seal.y);
        image = this.add
          .image(pos.x, pos.y - 8, 'fx_star')
          .setTint(sealColors[seal.capability] ?? 0xffffff)
          .setScale(1.35)
          .setDepth(7)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: image,
          y: pos.y - 13,
          alpha: 0.65,
          yoyo: true,
          repeat: -1,
          duration: 760,
          ease: 'Sine.easeInOut',
        });
        this.sealViews.set(seal.id, image);
      }
    }
    for (const [id, image] of [...this.sealViews.entries()]) {
      if (activeSeals.has(id)) continue;
      image.destroy();
      this.sealViews.delete(id);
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
      // Las estrellas arrojadizas del Asesino recorren todo su alcance en abanico.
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

    if (weapon.pattern === 'spirit') {
      // Espíritu del grimorio: viaja en línea y salta a un objetivo cercano.
      const end = this.weaponEndWorld(tileX, tileY, dir, weapon.range);
      const spirit = this.add
        .image(startX, startY, 'fx_orb')
        .setDepth(9)
        .setTint(0xa8e6ff)
        .setScale(1.2)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({
        targets: spirit,
        x: end.x,
        y: end.y,
        duration: Math.max(200, weapon.range * 34),
        ease: 'Linear',
        onComplete: () => {
          spirit.destroy();
          const bounceX = end.x + (dir === 'up' || dir === 'down' ? 26 : 0);
          const bounceY = end.y + (dir === 'left' || dir === 'right' ? 26 : 0);
          const spark = this.add
            .image(end.x, end.y, 'fx_star')
            .setDepth(9)
            .setTint(0xffe17a)
            .setScale(0.9)
            .setBlendMode(Phaser.BlendModes.ADD);
          this.tweens.add({
            targets: spark,
            x: bounceX,
            y: bounceY,
            angle: 180,
            alpha: 0,
            duration: 230,
            ease: 'Quad.easeOut',
            onComplete: () => spark.destroy(),
          });
        },
      });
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
    const radius = pattern === 'around3' || pattern === 'halo' || pattern === 'cone4' ? 42 : 28;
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

  private playerRole(playerId: string): RoleId | undefined {
    const local = this.bridge.getLocalPlayer();
    if (local?.id === playerId) return local.role;
    return this.remotes.get(playerId)?.role;
  }

  /** Ataque múltiple (Nv. 30): cada rol tiene su propio gesto visual. */
  private playSecondaryAttackEffect(
    playerId: string,
    roleOverride?: RoleId | null,
    info?: { dir?: Direction; hits?: AttackHit[] },
  ): void {
    const actor = this.actorPosition(playerId);
    if (!actor) return;
    const x = actor.x;
    const y = actor.y - 10;
    const role = roleOverride ?? this.playerRole(playerId);

    if (role === 'warrior') {
      const steel = 0xe8edf5;
      const gold = 0xf4d35e;
      const dust = this.add.graphics().setDepth(8).setPosition(x, y);
      dust.fillStyle(gold, 0.12);
      dust.fillCircle(0, 0, 44);
      dust.lineStyle(4, gold, 0.85);
      dust.strokeCircle(0, 0, 42);
      this.tweens.add({
        targets: dust,
        scaleX: 1.28,
        scaleY: 1.28,
        alpha: 0,
        duration: 340,
        ease: 'Cubic.easeOut',
        onComplete: () => dust.destroy(),
      });
      const blades = this.add.graphics().setDepth(9).setPosition(x, y);
      for (let i = 0; i < 3; i++) {
        const radius = 46 - i * 11;
        blades.lineStyle(5 - i, i === 0 ? 0xffffff : steel, 0.9 - i * 0.18);
        blades.beginPath();
        blades.arc(0, 0, radius, -0.85, 0.85, false);
        blades.strokePath();
        blades.beginPath();
        blades.arc(0, 0, radius, Math.PI - 0.85, Math.PI + 0.85, false);
        blades.strokePath();
      }
      this.tweens.add({
        targets: blades,
        angle: 210,
        scaleX: 1.25,
        scaleY: 1.25,
        alpha: 0,
        duration: 360,
        ease: 'Cubic.easeOut',
        onComplete: () => blades.destroy(),
      });
      for (let i = 0; i < 12; i++) {
        const angle = (Math.PI * 2 * i) / 12 + 0.25;
        const shard = this.add
          .image(x + Math.cos(angle) * 22, y + Math.sin(angle) * 22, 'fx_bullet')
          .setDepth(9)
          .setTint(i % 2 === 0 ? gold : steel)
          .setScale(1.05);
        this.tweens.add({
          targets: shard,
          x: x + Math.cos(angle) * 68,
          y: y + Math.sin(angle) * 68,
          alpha: 0,
          duration: 360,
          ease: 'Quad.easeOut',
          onComplete: () => shard.destroy(),
        });
      }
      this.cameras.main.shake(140, 0.005);
      return;
    }

    if (role === 'cleric') {
      const gold = 0xffe08a;
      const ivory = 0xfff6d8;
      const halo = this.add.graphics().setDepth(8).setPosition(x, y);
      halo.fillStyle(gold, 0.1);
      halo.fillCircle(0, 0, 40);
      halo.lineStyle(5, gold, 0.9);
      halo.strokeCircle(0, 0, 38);
      halo.lineStyle(2, ivory, 0.9);
      halo.strokeCircle(0, 0, 24);
      for (let i = 0; i < 12; i++) {
        const angle = (Math.PI * 2 * i) / 12;
        const outer = i % 2 === 0 ? 50 : 44;
        halo.lineStyle(i % 2 === 0 ? 3 : 2, i % 2 === 0 ? gold : ivory, 0.75);
        halo.beginPath();
        halo.moveTo(Math.cos(angle) * 28, Math.sin(angle) * 28);
        halo.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
        halo.strokePath();
      }
      this.tweens.add({
        targets: halo,
        scaleX: 1.3,
        scaleY: 1.3,
        alpha: 0,
        duration: 520,
        ease: 'Cubic.easeOut',
        onComplete: () => halo.destroy(),
      });
      const pillar = this.add.graphics().setDepth(8);
      pillar.lineStyle(4, gold, 0.35);
      pillar.lineBetween(x, y - 66, x, y + 8);
      pillar.lineStyle(1, ivory, 0.9);
      pillar.lineBetween(x, y - 62, x, y + 6);
      this.tweens.add({ targets: pillar, alpha: 0, duration: 400, onComplete: () => pillar.destroy() });
      for (let i = 0; i < 10; i++) {
        const angle = (Math.PI * 2 * i) / 10;
        const startX = x + Math.cos(angle) * 34;
        const startY = y + Math.sin(angle) * 22;
        const spark = this.add
          .image(startX, startY, 'fx_star')
          .setDepth(10)
          .setTint(i % 2 === 0 ? gold : ivory)
          .setScale(0.75)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: spark,
          x: startX + Math.cos(angle) * 8,
          y: y - 42 - (i % 4) * 5,
          angle: 180,
          alpha: 0,
          duration: 540 + i * 22,
          delay: i * 18,
          ease: 'Quad.easeOut',
          onComplete: () => spark.destroy(),
        });
      }
      return;
    }

    if (role === 'assassin') {
      const violet = 0xc6a7ff;
      const white = 0xffffff;
      const dark = 0x6b46d6;
      const sigil = this.add.graphics().setDepth(9).setPosition(x, y);
      for (let i = 0; i < 4; i++) {
        const radius = 42 - i * 8;
        const start = i * 0.5;
        sigil.lineStyle(i === 0 ? 4 : 2, i % 2 === 0 ? white : violet, 0.9 - i * 0.12);
        sigil.beginPath();
        sigil.arc(0, 0, radius, start, start + 0.95, false);
        sigil.strokePath();
        sigil.beginPath();
        sigil.arc(0, 0, radius, start + Math.PI, start + Math.PI + 0.95, false);
        sigil.strokePath();
      }
      this.tweens.add({
        targets: sigil,
        angle: -260,
        scaleX: 1.3,
        scaleY: 1.3,
        alpha: 0,
        duration: 300,
        ease: 'Cubic.easeOut',
        onComplete: () => sigil.destroy(),
      });
      for (let i = 0; i < 14; i++) {
        const angle = (Math.PI * 2 * i) / 14 + 0.2;
        const streak = this.add
          .image(x + Math.cos(angle) * 12, y + Math.sin(angle) * 12, 'fx_star')
          .setDepth(10)
          .setTint(i % 3 === 0 ? white : i % 3 === 1 ? violet : dark)
          .setScale(0.65)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: streak,
          x: x + Math.cos(angle + 0.35) * 62,
          y: y + Math.sin(angle + 0.35) * 62,
          angle: 280,
          alpha: 0,
          duration: 280 + (i % 4) * 25,
          ease: 'Quad.easeOut',
          onComplete: () => streak.destroy(),
        });
      }
      const slash = this.add.graphics().setDepth(9).setPosition(x, y);
      slash.lineStyle(5, white, 0.85);
      slash.beginPath();
      slash.arc(0, 0, 32, -2.4, -1.2, false);
      slash.strokePath();
      this.tweens.add({
        targets: slash,
        scaleX: 1.3,
        scaleY: 1.3,
        alpha: 0,
        duration: 240,
        onComplete: () => slash.destroy(),
      });
      return;
    }

    if (role === 'sorcerer') {
      const violet = 0xb98cff;
      const pink = 0xff7ad9;
      const rune = this.add.graphics().setDepth(8).setPosition(x, y);
      rune.fillStyle(violet, 0.12);
      rune.fillCircle(0, 0, 42);
      rune.lineStyle(3, violet, 0.9);
      rune.strokeCircle(0, 0, 42);
      rune.lineStyle(2, pink, 0.85);
      rune.strokeCircle(0, 0, 28);
      const points = Array.from({ length: 6 }, (_, i) => {
        const angle = (Math.PI * 2 * i) / 6;
        return { x: Math.cos(angle) * 40, y: Math.sin(angle) * 40 };
      });
      rune.lineStyle(2, 0xffffff, 0.55);
      for (let offset = 0; offset < 2; offset++) {
        rune.beginPath();
        for (let i = 0; i < 3; i++) {
          const point = points[(i * 2 + offset) % 6]!;
          if (i === 0) rune.moveTo(point.x, point.y);
          else rune.lineTo(point.x, point.y);
        }
        rune.closePath();
        rune.strokePath();
      }
      for (let i = 0; i < 12; i++) {
        const angle = (Math.PI * 2 * i) / 12;
        rune.lineStyle(2, i % 3 === 0 ? pink : violet, 0.8);
        rune.beginPath();
        rune.moveTo(Math.cos(angle) * 46, Math.sin(angle) * 46);
        rune.lineTo(Math.cos(angle) * 52, Math.sin(angle) * 52);
        rune.strokePath();
      }
      this.tweens.add({
        targets: rune,
        angle: 120,
        scaleX: 1.35,
        scaleY: 1.35,
        alpha: 0,
        duration: 520,
        ease: 'Cubic.easeOut',
        onComplete: () => rune.destroy(),
      });
      for (let i = 0; i < 8; i++) {
        const angle = (Math.PI * 2 * i) / 8 + 0.39;
        const orb = this.add
          .image(x + Math.cos(angle) * 18, y + Math.sin(angle) * 18, 'fx_orb')
          .setDepth(9)
          .setTint(i % 2 === 0 ? violet : pink)
          .setScale(0.85)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: orb,
          x: x + Math.cos(angle) * 68,
          y: y + Math.sin(angle) * 68,
          scale: 1.35,
          alpha: 0,
          duration: 460,
          delay: i * 15,
          ease: 'Quad.easeOut',
          onComplete: () => orb.destroy(),
        });
      }
      // Relámpago recto hasta el primer impacto y ramificación automática a los cercanos.
      const dir = info?.dir ?? 'down';
      const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
      const dy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;
      const hitViews = (info?.hits ?? [])
        .map((hit) => this.wildViews.get(hit.spawnId))
        .filter((view): view is WildView => Boolean(view));
      const endX = hitViews[0] ? hitViews[0]!.container.x : x + dx * 16 * 7;
      const endY = hitViews[0] ? hitViews[0]!.container.y - 9 : y + dy * 16 * 7;
      this.drawLightningBolt(x + dx * 8, y - 3 + dy * 5, endX, endY, violet, 0xffffff);
      for (let i = 1; i < hitViews.length; i++) {
        this.drawLightningBolt(endX, endY, hitViews[i]!.container.x, hitViews[i]!.container.y - 9, i % 2 === 0 ? violet : pink, 0xffffff);
      }
      for (const view of hitViews) {
        const puff = this.add.graphics().setDepth(9);
        puff.fillStyle(0x8ef08a, 0.25);
        puff.fillCircle(view.container.x, view.container.y - 8, 10);
        puff.lineStyle(2, 0x9be27a, 0.9);
        puff.strokeCircle(view.container.x, view.container.y - 8, 11);
        this.tweens.add({
          targets: puff,
          scaleX: 1.8,
          scaleY: 1.8,
          alpha: 0,
          duration: 480,
          onComplete: () => puff.destroy(),
        });
      }
      return;
    }

    if (role === 'archer') {
      const green = 0x9be27a;
      const pale = 0xe9ffd6;
      const gust = this.add.graphics().setDepth(8).setPosition(x, y);
      gust.lineStyle(3, green, 0.85);
      gust.strokeCircle(0, 0, 38);
      gust.lineStyle(2, pale, 0.75);
      for (let i = 0; i < 4; i++) {
        const start = (Math.PI / 2) * i + 0.3;
        gust.beginPath();
        gust.arc(0, 0, 46 - i * 4, start, start + 0.9, false);
        gust.strokePath();
      }
      this.tweens.add({
        targets: gust,
        angle: 150,
        scaleX: 1.35,
        scaleY: 1.35,
        alpha: 0,
        duration: 400,
        ease: 'Cubic.easeOut',
        onComplete: () => gust.destroy(),
      });
      for (let i = 0; i < 12; i++) {
        const angle = (Math.PI * 2 * i) / 12 + 0.12;
        const arrow = this.add
          .image(x + Math.cos(angle) * 14, y + Math.sin(angle) * 14, 'fx_arrow')
          .setDepth(9)
          .setTint(i % 2 === 0 ? green : pale)
          .setRotation(angle)
          .setScale(0.9);
        this.tweens.add({
          targets: arrow,
          x: x + Math.cos(angle) * 78,
          y: y + Math.sin(angle) * 78,
          scale: 1.15,
          alpha: 0,
          duration: 320,
          delay: (i % 4) * 18,
          ease: 'Quad.easeOut',
          onComplete: () => arrow.destroy(),
        });
      }
      return;
    }

    if (role === 'gunslinger') {
      const gold = 0xffd166;
      const ember = 0xff9d4d;
      const cream = 0xfff6d8;
      const ring = this.add.graphics().setDepth(8).setPosition(x, y);
      ring.fillStyle(gold, 0.1);
      ring.fillCircle(0, 0, 44);
      ring.lineStyle(3, gold, 0.85);
      ring.strokeCircle(0, 0, 42);
      ring.lineStyle(2, cream, 0.75);
      ring.strokeCircle(0, 0, 24);
      this.tweens.add({
        targets: ring,
        scaleX: 1.45,
        scaleY: 1.45,
        alpha: 0,
        duration: 360,
        ease: 'Cubic.easeOut',
        onComplete: () => ring.destroy(),
      });
      for (let i = 0; i < 8; i++) {
        const angle = (Math.PI * 2 * i) / 8 + Math.PI / 8;
        const startX = x + Math.cos(angle) * 74;
        const startY = y + Math.sin(angle) * 74;
        const endX = x + Math.cos(angle) * 20;
        const endY = y + Math.sin(angle) * 20;
        const muzzle = this.add
          .image(startX, startY, 'fx_star')
          .setDepth(9)
          .setTint(gold)
          .setScale(0.8)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: muzzle,
          scale: 1.9,
          angle: 180,
          alpha: 0,
          duration: 190,
          delay: i * 12,
          onComplete: () => muzzle.destroy(),
        });
        const bullet = this.add
          .image(startX, startY, 'fx_bullet')
          .setDepth(10)
          .setTint(i % 2 === 0 ? gold : ember)
          .setScale(1.05);
        this.tweens.add({
          targets: bullet,
          x: endX,
          y: endY,
          alpha: 0,
          duration: 190,
          delay: i * 12,
          ease: 'Quad.easeIn',
          onComplete: () => bullet.destroy(),
        });
      }
      this.time.delayedCall(175, () => {
        const burst = this.add
          .image(x, y, 'fx_star')
          .setDepth(10)
          .setTint(cream)
          .setScale(0.6)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: burst,
          scale: 2.6,
          angle: 180,
          alpha: 0,
          duration: 280,
          ease: 'Quad.easeOut',
          onComplete: () => burst.destroy(),
        });
      });
      this.cameras.main.shake(100, 0.003);
      return;
    }

    if (role === 'summoner') {
      const cyan = 0xa8e6ff;
      const gold = 0xffe17a;
      const pulse = this.add.graphics().setDepth(8).setPosition(x, y);
      pulse.lineStyle(3, cyan, 0.85);
      pulse.strokeCircle(0, 0, 42);
      pulse.lineStyle(1, 0xffffff, 0.7);
      pulse.strokeCircle(0, 0, 26);
      this.tweens.add({
        targets: pulse,
        scaleX: 1.5,
        scaleY: 1.5,
        alpha: 0,
        duration: 460,
        ease: 'Cubic.easeOut',
        onComplete: () => pulse.destroy(),
      });
      const orbit = this.add.container(x, y).setDepth(9);
      const lines = this.add.graphics();
      lines.lineStyle(1.5, cyan, 0.75);
      lines.strokeCircle(0, 0, 36);
      const points = Array.from({ length: 8 }, (_, i) => {
        const angle = (Math.PI * 2 * i) / 8;
        const radius = i % 2 === 0 ? 36 : 25;
        return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
      });
      lines.beginPath();
      for (let i = 0; i < 8; i++) {
        const point = points[(i * 3) % 8]!;
        if (i === 0) lines.moveTo(point.x, point.y);
        else lines.lineTo(point.x, point.y);
      }
      lines.closePath();
      lines.strokePath();
      orbit.add(lines);
      for (let i = 0; i < 8; i++) {
        const point = points[i]!;
        const star = this.add
          .image(point.x, point.y, 'fx_star')
          .setTint(i % 2 === 0 ? cyan : gold)
          .setScale(i % 2 === 0 ? 0.85 : 0.65)
          .setBlendMode(Phaser.BlendModes.ADD);
        orbit.add(star);
      }
      this.tweens.add({
        targets: orbit,
        angle: 180,
        scaleX: 1.35,
        scaleY: 1.35,
        alpha: 0,
        duration: 520,
        ease: 'Cubic.easeOut',
        onComplete: () => orbit.destroy(true),
      });
      return;
    }

    // Reserva para el Aspirante o roles desconocidos.
    const ring = this.add.graphics().setDepth(9).setPosition(x, y);
    ring.lineStyle(5, 0xffc24a, 0.95);
    ring.strokeCircle(0, 0, 40);
    ring.lineStyle(2, 0xffffff, 0.85);
    ring.strokeCircle(0, 0, 26);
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

  private showHit(hit: AttackHit, poison = false): void {
    const view = this.wildViews.get(hit.spawnId);
    if (!view) return;
    const x = view.container.x;
    const y = view.container.y;
    view.sprite.setTintFill(0xffffff);
    this.time.delayedCall(80, () => {
      if (view.sprite.active) this.refreshWildTint(view);
    });
    this.floatText(
      x,
      y - 25,
      poison ? `☠ -${hit.damage}` : hit.crit ? `-${hit.damage} ¡CRÍT!` : `-${hit.damage}`,
      poison ? '#a8f08a' : hit.crit ? '#ffd166' : hit.defeated ? '#ffe17a' : '#fff6dc',
    );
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
        if (payload.secondary) this.playSecondaryAttackEffect(payload.playerId, remote.role);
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
    if (payload.evaded) {
      this.floatText(actor.x, actor.y - 28, '¡Esquivado!', '#c9f4ff');
    } else if (payload.damage > 0) {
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

  /** Dibuja un relámpago quebrado entre dos puntos. */
  private drawLightningBolt(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: number,
    core: number,
  ): void {
    const bolt = this.add.graphics().setDepth(9);
    const segments = 8;
    const points: Array<{ x: number; y: number }> = [{ x: x1, y: y1 }];
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      points.push({
        x: x1 + (x2 - x1) * t + (i % 2 === 0 ? -1 : 1) * (8 + Math.random() * 12),
        y: y1 + (y2 - y1) * t + (i % 2 === 0 ? 1 : -1) * (6 + Math.random() * 10),
      });
    }
    points.push({ x: x2, y: y2 });
    bolt.lineStyle(8, color, 0.35);
    bolt.beginPath();
    points.forEach((point, index) => (index === 0 ? bolt.moveTo(point.x, point.y) : bolt.lineTo(point.x, point.y)));
    bolt.strokePath();
    bolt.lineStyle(3, core, 0.95);
    bolt.beginPath();
    points.forEach((point, index) => (index === 0 ? bolt.moveTo(point.x, point.y) : bolt.lineTo(point.x, point.y)));
    bolt.strokePath();
    this.tweens.add({ targets: bolt, alpha: 0, duration: 420, ease: 'Quad.easeOut', onComplete: () => bolt.destroy() });
    const burst = this.add
      .image(x2, y2, 'fx_star')
      .setDepth(10)
      .setTint(color)
      .setScale(1.1)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: burst, scale: 2.2, angle: 180, alpha: 0, duration: 320, onComplete: () => burst.destroy() });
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
    targets: Array<{ x: number; y: number }> = [],
  ): void {
    const dx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
    const dy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;
    const angle0 = Math.atan2(dy, dx);
    const startX = bodyX + dx * 8;
    const startY = bodyY + dy * 5;

    if (pattern === 'around1' || pattern === 'around2' || pattern === 'around3' || pattern === 'halo') {
      const radius = pattern === 'around1' ? 15 : pattern === 'around2' ? 28 : 44;
      const ring = this.add.graphics().setDepth(9);
      ring.lineStyle(4, color, 0.95);
      ring.strokeCircle(actorX, actorY - 10, radius);
      ring.lineStyle(2, 0xffffff, 0.8);
      ring.strokeCircle(actorX, actorY - 10, radius * 0.62);
      if (pattern === 'halo') {
        ring.lineStyle(2, color, 0.7);
        for (let i = 0; i < 8; i++) {
          const angle = (Math.PI * 2 * i) / 8;
          ring.beginPath();
          ring.moveTo(actorX + Math.cos(angle) * radius * 0.72, actorY - 10 + Math.sin(angle) * radius * 0.72);
          ring.lineTo(actorX + Math.cos(angle) * radius * 1.08, actorY - 10 + Math.sin(angle) * radius * 1.08);
          ring.strokePath();
        }
      }
      this.tweens.add({
        targets: ring,
        angle: pattern === 'halo' ? 45 : 0,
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

    if (pattern === 'bomb') {
      const endX = firstTarget ? firstTarget.x : bodyX + dx * 16 * 8;
      const endY = firstTarget ? firstTarget.y - 9 : bodyY + dy * 16 * 8;
      const shot = this.add
        .image(startX, startY, 'fx_arrow')
        .setDepth(9)
        .setTint(0xffb347)
        .setScale(1.25)
        .setRotation(Math.atan2(endY - startY, endX - startX));
      this.tweens.add({
        targets: shot,
        x: endX,
        y: endY,
        duration: 210,
        ease: 'Quad.easeIn',
        onComplete: () => {
          shot.destroy();
          const blast = this.add.graphics().setDepth(9);
          blast.fillStyle(0xffb347, 0.22);
          blast.fillCircle(endX, endY, 32);
          blast.lineStyle(5, 0xffd166, 0.95);
          blast.strokeCircle(endX, endY, 32);
          blast.lineStyle(2, 0xffffff, 0.85);
          blast.strokeCircle(endX, endY, 18);
          this.tweens.add({
            targets: blast,
            scaleX: 1.35,
            scaleY: 1.35,
            alpha: 0,
            duration: 340,
            ease: 'Cubic.easeOut',
            onComplete: () => blast.destroy(),
          });
          for (let i = 0; i < 12; i++) {
            const angle = (Math.PI * 2 * i) / 12;
            const spark = this.add
              .image(endX, endY, 'fx_star')
              .setDepth(10)
              .setTint(i % 2 === 0 ? 0xffd166 : 0xff7a1a)
              .setScale(0.9)
              .setBlendMode(Phaser.BlendModes.ADD);
            this.tweens.add({
              targets: spark,
              x: endX + Math.cos(angle) * 48,
              y: endY + Math.sin(angle) * 48,
              angle: 200,
              alpha: 0,
              duration: 420,
              ease: 'Quad.easeOut',
              onComplete: () => spark.destroy(),
            });
          }
          this.cameras.main.shake(140, 0.005);
        },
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

    if (pattern === 'cross') {
      const g = this.add.graphics().setDepth(9);
      g.lineStyle(5, color, 0.85);
      for (const [ox, oy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        g.beginPath();
        g.moveTo(actorX, actorY - 10);
        g.lineTo(actorX + ox * 48, actorY - 10 + oy * 48);
        g.strokePath();
      }
      g.lineStyle(2, 0xffffff, 0.9);
      for (const [ox, oy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        g.beginPath();
        g.moveTo(actorX, actorY - 10);
        g.lineTo(actorX + ox * 44, actorY - 10 + oy * 44);
        g.strokePath();
      }
      this.tweens.add({ targets: g, alpha: 0, scaleX: 1.15, scaleY: 1.15, duration: 360, onComplete: () => g.destroy() });
      for (const [ox, oy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const star = this.add
          .image(actorX + ox * 48, actorY - 10 + oy * 48, 'fx_star')
          .setDepth(9)
          .setTint(color)
          .setScale(1.2)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({ targets: star, angle: 180, alpha: 0, scale: 2, duration: 380, onComplete: () => star.destroy() });
      }
      return;
    }

    if (pattern === 'nova' || pattern === 'supernova') {
      const radius = pattern === 'supernova' ? 80 : 64;
      const ring = this.add.graphics().setDepth(9);
      ring.fillStyle(color, 0.12);
      ring.fillCircle(actorX, actorY - 10, radius);
      ring.lineStyle(5, color, 0.95);
      ring.strokeCircle(actorX, actorY - 10, radius);
      ring.lineStyle(2, 0xffffff, 0.8);
      ring.strokeCircle(actorX, actorY - 10, radius * 0.55);
      this.tweens.add({ targets: ring, alpha: 0, scaleX: 1.2, scaleY: 1.2, duration: 420, ease: 'Quad.easeOut', onComplete: () => ring.destroy() });
      const count = pattern === 'supernova' ? 14 : 10;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count;
        const star = this.add
          .image(actorX, actorY - 10, 'fx_star')
          .setDepth(9)
          .setTint(i % 2 === 0 ? color : 0xffffff)
          .setScale(0.9)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({
          targets: star,
          x: actorX + Math.cos(angle) * radius,
          y: actorY - 10 + Math.sin(angle) * radius,
          angle: 200,
          alpha: 0,
          duration: 400,
          ease: 'Quad.easeOut',
          onComplete: () => star.destroy(),
        });
      }
      return;
    }

    if (pattern === 'smite') {
      const tx = firstTarget ? firstTarget.x : startX + dx * 80;
      const ty = firstTarget ? firstTarget.y - 9 : startY + dy * 80;
      const pillar = this.add.graphics().setDepth(9);
      pillar.lineStyle(8, color, 0.4);
      pillar.lineBetween(tx, ty - 170, tx, ty);
      pillar.lineStyle(3, 0xffffff, 0.95);
      pillar.lineBetween(tx, ty - 170, tx, ty);
      this.tweens.add({ targets: pillar, alpha: 0, duration: 360, onComplete: () => pillar.destroy() });
      const burst = this.add.image(tx, ty, 'fx_star').setDepth(10).setTint(color).setScale(1.5).setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({ targets: burst, scale: 3, angle: 180, alpha: 0, duration: 360, onComplete: () => burst.destroy() });
      return;
    }

    if (pattern === 'arc3' || pattern === 'blades') {
      const radius = pattern === 'arc3' ? 32 : 46;
      const half = pattern === 'arc3' ? 1.25 : 1.45;
      const layers = pattern === 'blades' ? 3 : 1;
      for (let layer = 0; layer < layers; layer++) {
        const g = this.add.graphics().setDepth(9);
        const r = radius - layer * 10;
        g.lineStyle(4 - layer, layer === 0 ? 0xffffff : color, 0.95 - layer * 0.15);
        g.beginPath();
        g.arc(bodyX + dx * 6, bodyY + dy * 4, r, angle0 - half + layer * 0.12, angle0 + half - layer * 0.12, false);
        g.strokePath();
        this.tweens.add({
          targets: g,
          alpha: 0,
          scaleX: 1.2,
          scaleY: 1.2,
          duration: 220 + layer * 40,
          delay: layer * 35,
          onComplete: () => g.destroy(),
        });
      }
      for (let i = 0; i < (pattern === 'blades' ? 6 : 3); i++) {
        const offset = (i - ((pattern === 'blades' ? 6 : 3) - 1) / 2) * 0.32;
        const angle = angle0 + offset;
        const star = this.add.image(bodyX + dx * 6, bodyY + dy * 4, 'fx_star').setDepth(9).setTint(color).setScale(0.9);
        this.tweens.add({
          targets: star,
          x: bodyX + Math.cos(angle) * radius * 1.15,
          y: bodyY + Math.sin(angle) * radius * 1.15,
          angle: 260,
          alpha: 0,
          duration: 250,
          onComplete: () => star.destroy(),
        });
      }
      return;
    }

    if (pattern === 'volley') {
      for (const side of [-1, 0, 1]) {
        const sx = startX + (dir === 'up' || dir === 'down' ? side * 16 : 0);
        const sy = startY + (dir === 'left' || dir === 'right' ? side * 16 : 0);
        const ex = sx + dx * 16 * 8;
        const ey = sy + dy * 16 * 8;
        const arrow = this.add
          .image(sx, sy, 'fx_arrow')
          .setDepth(9)
          .setTint(color)
          .setRotation(angle0)
          .setScale(1.15);
        this.tweens.add({ targets: arrow, x: ex, y: ey, alpha: 0.35, duration: 380, ease: 'Quad.easeOut', onComplete: () => arrow.destroy() });
      }
      return;
    }

    if (pattern === 'ricochet') {
      const first = targets[0] ?? firstTarget ?? { x: startX + dx * 16 * 4, y: startY + dy * 16 * 4 };
      const tx = first.x;
      const ty = first.y - 9;
      const shot = this.add.image(startX, startY, 'fx_bullet').setDepth(9).setTint(color).setScale(1.25);
      this.tweens.add({
        targets: shot,
        x: tx,
        y: ty,
        duration: 150,
        ease: 'Quad.easeIn',
        onComplete: () => {
          shot.destroy();
          const second = targets[1];
          if (second) {
            const bx = second.x;
            const by = second.y - 9;
            const bounce = this.add.graphics().setDepth(9);
            bounce.lineStyle(4, color, 0.8);
            bounce.lineBetween(tx, ty, bx, by);
            bounce.lineStyle(2, 0xffffff, 0.95);
            bounce.lineBetween(tx, ty, bx, by);
            this.tweens.add({ targets: bounce, alpha: 0, duration: 240, onComplete: () => bounce.destroy() });
            const spark = this.add.image(bx, by, 'fx_star').setDepth(9).setTint(color).setScale(1.2);
            this.tweens.add({ targets: spark, scale: 2, angle: 180, alpha: 0, duration: 240, onComplete: () => spark.destroy() });
          }
          const ring = this.add.graphics().setDepth(9);
          ring.lineStyle(3, color, 0.9);
          ring.strokeCircle(tx, ty, 10);
          this.tweens.add({ targets: ring, alpha: 0, scaleX: 1.6, scaleY: 1.6, duration: 200, onComplete: () => ring.destroy() });
        },
      });
      return;
    }

    if (pattern === 'blast') {
      const first = targets[0] ?? firstTarget;
      const tx = first ? first.x : startX + dx * 16 * 4;
      const ty = first ? first.y - 9 : startY + dy * 16 * 4;
      const shot = this.add.image(startX, startY, 'fx_bullet').setDepth(9).setTint(color).setScale(1.3);
      this.tweens.add({
        targets: shot,
        x: tx,
        y: ty,
        duration: 170,
        ease: 'Quad.easeIn',
        onComplete: () => {
          shot.destroy();
          const ring = this.add.graphics().setDepth(9);
          ring.fillStyle(color, 0.22);
          ring.fillCircle(tx, ty, 32);
          ring.lineStyle(5, color, 0.95);
          ring.strokeCircle(tx, ty, 32);
          ring.lineStyle(2, 0xffffff, 0.85);
          ring.strokeCircle(tx, ty, 18);
          this.tweens.add({ targets: ring, alpha: 0, scaleX: 1.35, scaleY: 1.35, duration: 320, ease: 'Quad.easeOut', onComplete: () => ring.destroy() });
        },
      });
      return;
    }

    if (pattern === 'chain') {
      const points: Array<{ x: number; y: number }> = [{ x: startX, y: startY }];
      if (targets.length > 0) {
        for (const target of targets) points.push({ x: target.x, y: target.y - 9 });
      } else {
        const base = firstTarget ?? { x: startX + dx * 80, y: startY + dy * 80 };
        points.push({ x: base.x, y: base.y - 9 });
        for (let i = 1; i < 4; i++) {
          points.push({
            x: base.x + (Math.random() - 0.5) * 90,
            y: base.y - 9 + (Math.random() - 0.5) * 90,
          });
        }
      }
      const bolt = this.add.graphics().setDepth(10);
      const draw = (): void => {
        bolt.clear();
        for (let i = 0; i < points.length - 1; i++) {
          const a = points[i]!;
          const b = points[i + 1]!;
          const midX = (a.x + b.x) / 2 + (Math.random() - 0.5) * 18;
          const midY = (a.y + b.y) / 2 + (Math.random() - 0.5) * 18;
          bolt.lineStyle(7, color, 0.35);
          bolt.beginPath();
          bolt.moveTo(a.x, a.y);
          bolt.lineTo(midX, midY);
          bolt.lineTo(b.x, b.y);
          bolt.strokePath();
          bolt.lineStyle(2, 0xffffff, 0.95);
          bolt.beginPath();
          bolt.moveTo(a.x, a.y);
          bolt.lineTo(midX, midY);
          bolt.lineTo(b.x, b.y);
          bolt.strokePath();
        }
      };
      draw();
      const redraw = this.time.addEvent({ delay: 55, repeat: 4, callback: draw });
      this.time.delayedCall(redraw.delay * 5, () => {
        redraw.remove(false);
        this.tweens.add({ targets: bolt, alpha: 0, duration: 220, onComplete: () => bolt.destroy() });
      });
      for (const point of points.slice(1)) {
        const burst = this.add.image(point.x, point.y, 'fx_star').setDepth(10).setTint(color).setScale(1.1);
        this.tweens.add({ targets: burst, scale: 0, angle: 180, duration: 280, onComplete: () => burst.destroy() });
      }
      return;
    }

    if (pattern === 'barrage') {
      const total = 7;
      for (let i = 0; i < total; i++) {
        const offset = (i - (total - 1) / 2) * 0.16;
        const angle = angle0 + offset;
        const bullet = this.add.image(startX, startY, 'fx_bullet').setDepth(9).setTint(color).setScale(0.95);
        this.tweens.add({
          targets: bullet,
          x: startX + Math.cos(angle) * 16 * 6,
          y: startY + Math.sin(angle) * 16 * 6,
          angle: 180,
          alpha: 0.15,
          duration: 340,
          delay: i * 22,
          ease: 'Quad.easeOut',
          onComplete: () => bullet.destroy(),
        });
      }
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
    if (payload.kind === 'poison') {
      for (const hit of payload.hits ?? []) this.showHit(hit, true);
      return;
    }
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
      const hitTargets: Array<{ x: number; y: number }> = [];
      for (const hit of payload.hits ?? []) {
        const view = this.wildViews.get(hit.spawnId);
        if (view) hitTargets.push({ x: view.container.x, y: view.container.y });
      }
      const firstTarget = hitTargets[0];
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
        this.playSecondaryAttackEffect(payload.playerId, this.playerRole(payload.playerId), {
          dir,
          hits: payload.hits,
        });
      } else {
        this.playSpecialFx(
          actor.x,
          actor.y,
          bodyX,
          bodyY,
          dir,
          payload.pattern ?? 'front1',
          color,
          firstTarget,
          hitTargets,
        );
      }
      const delay =
        payload.pattern === 'splash_line' ||
        payload.pattern === 'blast' ||
        payload.pattern === 'chain' ||
        payload.pattern === 'bomb'
          ? 180
          : 110;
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
    if (payload.kind === 'attack_speed') {
      this.playHasteFx(bodyX, bodyY, color);
      const pct = Math.round((payload.effectValue ?? 0) * 100);
      this.floatText(actor.x, actor.y - 30, `+${pct}% vel. ataque`, '#c6a7ff');
    } else if (payload.kind === 'evasion') {
      const pct = Math.round((payload.effectValue ?? 0) * 100);
      this.playHasteFx(bodyX, bodyY, color);
      this.floatText(actor.x, actor.y - 30, `+${pct}% esquiva`, '#8fdcff');
    } else if (payload.kind === 'crit_chance') {
      const pct = Math.round((payload.effectValue ?? 0) * 100);
      this.playDamageAuraFx(bodyX, bodyY, color);
      this.floatText(actor.x, actor.y - 30, `+${pct}% crítico`, '#ff8a5a');
    } else if (payload.kind === 'crit_damage') {
      const pct = Math.round((payload.effectValue ?? 0) * 100);
      this.playDamageAuraFx(bodyX, bodyY, color);
      this.floatText(actor.x, actor.y - 30, `+${pct}% daño crítico`, '#ffd166');
    } else if (payload.kind === 'spell_power') {
      this.playDamageAuraFx(bodyX, bodyY, color);
      this.floatText(actor.x, actor.y - 30, `Poder mágico ×${(payload.effectValue ?? 1).toFixed(2)}`, '#ff9d4d');
    } else if (payload.kind === 'spell_crit') {
      const pct = Math.round((payload.effectValue ?? 0) * 100);
      this.playDamageAuraFx(bodyX, bodyY, color);
      this.floatText(actor.x, actor.y - 30, `+${pct}% crít. mágico`, '#7fe3ff');
    } else if (payload.kind === 'thorns') {
      if (!payload.hits?.length) {
        const pct = Math.round((payload.effectValue ?? 0) * 100);
        if (container) this.playShieldFx(container, payload.durationMs ?? 2000);
        this.floatText(actor.x, actor.y - 30, `Refleja ${pct}%`, '#b98cff');
      }
    } else if (payload.kind === 'lifesteal') {
      const pct = Math.round((payload.effectValue ?? 0) * 100);
      this.playHealAuraFx(bodyX, bodyY, color);
      this.floatText(actor.x, actor.y - 30, `+${pct}% robo de vida`, '#ff8a5a');
    } else if (payload.kind === 'healing_received') {
      const pct = Math.round((payload.effectValue ?? 0) * 100);
      this.playHealAuraFx(bodyX, bodyY, color);
      this.floatText(actor.x, actor.y - 30, `+${pct}% curación recibida`, '#b8ecff');
    } else if (payload.haste && !payload.shield && !payload.damageBuff) {
      this.floatText(actor.x, actor.y - 30, '¡Velocidad!', '#9ff3ff');
    }
    if (payload.hits?.length) {
      this.time.delayedCall(90, () => {
        for (const hit of payload.hits ?? []) this.showHit(hit);
      });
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
                  : npc.kind === 'dungeon-exit'
                    ? `Hablar con ${npc.name}: salir de la mazmorra`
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
