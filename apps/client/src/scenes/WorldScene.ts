import Phaser from 'phaser';
import {
  ROLES,
  SPECIES,
  TILE_INDEX,
  TILE_SIZE,
  WEAPONS,
  activeHotbarSkills,
  canCaptureWild,
  exitAt,
  fieldCaptureChance,
  getMap,
  isAdjacent,
  isWalkable,
  offsetTile,
  passiveTotals,
  type ActiveEffectKind,
  type AttackHit,
  type Direction,
  type SpecialAttackPattern,
  type Gender,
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

const STEP_MS = 155;
const WILD_STEP_MS = 240;
const GROUND_OFFSET_Y = 6;

interface LocalView {
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Sprite;
  texture: string;
  gender: Gender;
  appearance: number;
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

  private currentTarget: InteractTarget | null = null;
  private currentTargetSig = '';
  private promptHidden = true;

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
        interact: add(Phaser.Input.Keyboard.KeyCodes.E),
        one: add(Phaser.Input.Keyboard.KeyCodes.ONE),
        two: add(Phaser.Input.Keyboard.KeyCodes.TWO),
        three: add(Phaser.Input.Keyboard.KeyCodes.THREE),
        four: add(Phaser.Input.Keyboard.KeyCodes.FOUR),
        five: add(Phaser.Input.Keyboard.KeyCodes.FIVE),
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
    this.bus.on(EVENTS.summonAttacked, this.handleSummonAttacked, this);
    this.bus.on(EVENTS.captureResult, this.handleCaptureResult, this);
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
      this.bus.off(EVENTS.summonAttacked, this.handleSummonAttacked, this);
      this.bus.off(EVENTS.captureResult, this.handleCaptureResult, this);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.handleScaleResize, this);
    });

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

    const attackHeld = this.keys.attack.isDown || this.keys.attackJ.isDown;
    if (attackHeld && !local.moving && !local.traveling && this.time.now >= local.nextAttackAt) {
      this.tryAttack(local.dir);
    }

    // Habilidades activas: teclas 1–5 según la barra de la clase.
    const profile = this.bridge.getLocalPlayer();
    if (profile) {
      const abilityKeys = [this.keys.one, this.keys.two, this.keys.three, this.keys.four, this.keys.five];
      const hotbar = activeHotbarSkills(profile.role);
      for (let slot = 0; slot < abilityKeys.length; slot++) {
        if (!Phaser.Input.Keyboard.JustDown(abilityKeys[slot])) continue;
        const skill = hotbar[slot];
        if (skill) this.bridge.castAbility(skill.id, local.dir);
      }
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
    local.sprite.play(walkAnimKey(local.gender, local.appearance, dir), true);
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

    const data = map.tiles.map((row) => row.map((ch) => TILE_INDEX[ch]));
    const tilemap = this.make.tilemap({ data, tileWidth: TILE_SIZE, tileHeight: TILE_SIZE });
    const tileset = tilemap.addTilesetImage('tileset', 'tileset', TILE_SIZE, TILE_SIZE, 0, 0);
    if (tileset) {
      const layer = tilemap.createLayer(0, tileset, 0, 0);
      layer?.setDepth(0);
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

    for (const wild of room.wilds) this.addWild(wild);
    for (const player of room.players) {
      if (player.id !== profile.id) this.addRemote(player);
    }
    this.addLocal(profile);

    const camera = this.cameras.main;
    camera.setBounds(0, 0, map.width * TILE_SIZE, map.height * TILE_SIZE);
    camera.setZoom(this.cameraZoom());
    camera.startFollow(this.local!.container, true, 0.18, 0.18);
    camera.fadeIn(240, 12, 20, 17);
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
    const texture = playerTexture(profile.gender, profile.appearance);
    const pos = this.tilePosition(profile.x, profile.y);
    const container = this.add.container(pos.x, pos.y).setDepth(6);
    const sprite = this.add.sprite(0, 0, texture).setOrigin(0.5, 1).setFrame(baseFrame(profile.dir));
    const label = this.makeNameLabel(profile.name, '#ffe38a');
    container.add([sprite, label]);
    this.local = {
      container,
      sprite,
      texture,
      gender: profile.gender,
      appearance: profile.appearance,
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
    const texture = playerTexture(player.gender, player.appearance);
    const pos = this.tilePosition(player.x, player.y);
    const container = this.add.container(pos.x, pos.y).setDepth(5);
    const sprite = this.add.sprite(0, 0, texture).setOrigin(0.5, 1).setFrame(baseFrame(player.dir));
    const label = this.makeNameLabel(player.name, '#f7f1df');
    container.add([sprite, label]);
    this.remotes.set(player.id, {
      id: player.id,
      name: player.name,
      gender: player.gender,
      appearance: player.appearance,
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
    const sprite = this.add.sprite(0, 0, `ow_${wild.speciesId}`).setOrigin(0.5, 1).play(wildAnimKey(wild.speciesId));
    const label = this.makeLabel('', '#fff6dc', 18, 0.27).setPosition(0, -21);
    const barBg = this.add.rectangle(0, -18, 16, 4, 0x241820).setOrigin(0.5, 0.5);
    const barFill = this.add.rectangle(-7.5, -18, 15, 2.5, 0x5ad16a).setOrigin(0, 0.5);
    container.add([sprite, label, barBg, barFill]);
    const view: WildView = {
      id: wild.id,
      speciesId: wild.speciesId,
      level: wild.level,
      hp: wild.hp,
      maxHp: wild.maxHp,
      aggro: wild.aggro,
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
    view.label.setText(`${view.aggro ? '!' : ''}Nv.${view.level}`);
    view.label.setColor(view.aggro ? '#ffb46e' : '#fff6dc');
    view.barFill.width = 15 * ratio;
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
  private handleWildAttacked(payload: { spawnId: string; targetId: string }): void {
    const view = this.wildViews.get(payload.spawnId);
    const target = this.actorPosition(payload.targetId);
    if (!view || !target || view.moving) return;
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
    remote.sprite.play(walkAnimKey(remote.gender, remote.appearance, next.dir), true);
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
    if (tile) return this.tilePosition(tile.x, tile.y);
    return null;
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
      const radius = weapon.range >= 2 ? 25 : 16;
      const half = weapon.range >= 2 ? 1.0 : 0.85;
      const centerAngle = dir === 'right' ? 0 : dir === 'left' ? Math.PI : dir === 'down' ? Math.PI / 2 : -Math.PI / 2;
      const g = this.add.graphics().setDepth(9);
      g.lineStyle(weapon.range >= 2 ? 4 : 3, 0xffffff, 0.95);
      g.beginPath();
      g.arc(bodyX + dx * 8, bodyY + dy * 5, radius, centerAngle - half, centerAngle + half, false);
      g.strokePath();
      if (weapon.range < 2) {
        g.lineStyle(2, 0x9ff3ff, 0.85);
        g.beginPath();
        g.arc(bodyX + dx * 9, bodyY + dy * 5, 10, centerAngle - half, centerAngle + half, false);
        g.strokePath();
      }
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
      for (const side of [-1, 0, 1]) {
        const end = this.weaponEndWorld(tileX, tileY, dir, 3, side);
        const star = this.add.image(startX, startY, 'fx_star').setDepth(9).setScale(1.1);
        this.tweens.add({
          targets: star,
          x: end.x,
          y: end.y,
          angle: 360,
          duration: 300,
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
    const duration = weaponId === 'wand' || weaponId === 'staff' ? 240 : weaponId === 'bow' ? weapon.range * 55 : weapon.range * 34;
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
        this.playAttackEffect(payload.playerId, payload.weapon, payload.dir, remote.x, remote.y);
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

    if (pattern === 'around1' || pattern === 'around2') {
      const radius = pattern === 'around1' ? 15 : 28;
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
      this.playSpecialFx(actor.x, actor.y, bodyX, bodyY, dir, payload.pattern ?? 'front1', color, firstTarget);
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
    const sprite = this.add.sprite(0, 0, `ow_${summon.speciesId}`).setOrigin(0.5, 1).setTint(0x9fe8ff).play(wildAnimKey(summon.speciesId));
    const label = this.makeLabel('Espíritu', '#9fe8ff', 16, 0.24).setPosition(0, -21);
    container.add([sprite, label]);
    const view: SummonView = { id: summon.id, ownerId: summon.ownerId, container, sprite, label, x: summon.x, y: summon.y };
    this.summonViews.set(summon.id, view);
    container.setScale(0.4).setAlpha(0);
    this.tweens.add({ targets: container, scale: 1, alpha: 1, duration: 260, ease: 'Back.easeOut' });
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
              ? 'Bazar: comprar animabolas'
              : npc.kind === 'trainer'
                ? `Maestra Eira: prueba del ${ROLES[profile.role].name}`
                : npc.kind === 'dungeon'
                  ? 'Capitán Dorn: mazmorra de la party'
                  : 'Forja: mejorar arma';
      return { kind: 'npc', id: npc.id, npcKind: npc.kind, label };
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
      if (isAdjacent(me, exit) && profile.level < exit.requiredLevel) {
        return {
          kind: 'info',
          label: `Nivel ${exit.requiredLevel} requerido · ${getMap(exit.toMapId).name}`,
        };
      }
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
