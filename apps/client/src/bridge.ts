import type { Direction, PlayerProfile, RoomSnapshot } from '@game/shared';
import type { NpcKind } from '@game/shared';

export type InteractTarget =
  | { kind: 'wild'; id: string; label: string }
  | { kind: 'node'; id: string; label: string }
  | { kind: 'npc'; id: string; npcKind: NpcKind; label: string; dungeonId?: string }
  | { kind: 'info'; label: string };

/**
 * Contrato entre la capa Phaser (mundo) y la aplicación que gestiona red y UI.
 * Las escenas leen el estado actual a través de este puente y emiten acciones.
 */
export interface GameBridge {
  isWorldLocked(): boolean;
  getRoom(): RoomSnapshot | null;
  getLocalPlayer(): PlayerProfile | null;
  sendMove(x: number, y: number, dir: Direction): void;
  sendFace(dir: Direction): void;
  sendAttack(dir: Direction): void;
  /** Segundo ataque principal en área (desbloqueado en nivel 30). */
  sendSecondaryAttack(dir: Direction): void;
  /** Pide la reseña de otro jugador (doble clic sobre su personaje). */
  inspectPlayer(playerId: string): void;
  /** Atajos de teclado personalizados para habilidades activas. */
  getSkillKeybinds(): Record<string, string>;
  /** Lanza una habilidad activa del héroe en la dirección indicada (si la usa). */
  castAbility(skillId: string, dir: Direction): void;
  /** Multiplicador de velocidad de paso actual (Paso Veloz, Viento de Colmena…). */
  getMoveSpeedMultiplier(): number;
  /** Multiplicador de velocidad de ataque actual (Danza de Sombras, Reflejos…). */
  getAttackSpeedMultiplier(): number;
  /** Efectos activos del héroe local (para sigilo/coloso y otras pistas visuales). */
  getLocalEffectKinds(): string[];
  setPrompt(target: InteractTarget | null): void;
  interact(target: InteractTarget): void;
}

export const EVENTS = {
  worldReload: 'world:reload',
  localCorrect: 'world:local-correct',
  wildSpawned: 'world:wild-spawned',
  wildUpdated: 'world:wild-updated',
  wildAttacked: 'world:wild-attacked',
  wildMoved: 'world:wild-moved',
  wildRemoved: 'world:wild-removed',
  nodeUpdated: 'world:node-updated',
  playerJoined: 'world:player-joined',
  playerLeft: 'world:player-left',
  playerMoved: 'world:player-moved',
  playerFaced: 'world:player-faced',
  chatMessage: 'world:chat-message',
  playerAttacked: 'world:player-attacked',
  playerHurt: 'world:player-hurt',
  skillTriggered: 'world:skill-triggered',
  abilityCast: 'world:ability-cast',
  captureResult: 'world:capture-result',
  summonSpawned: 'world:summon-spawned',
  summonRemoved: 'world:summon-removed',
  summonMoved: 'world:summon-moved',
  summonAttacked: 'world:summon-attacked',
  dungeonState: 'world:dungeon-state',
  dungeonResult: 'world:dungeon-result',
  portalUpdated: 'world:portal-updated',
  levelUp: 'world:level-up',
  partyUpdated: 'world:party-updated',
  partyInvited: 'world:party-invited',
  openBackpack: 'ui:open-backpack',
  openBoard: 'ui:open-board',
  openShop: 'ui:open-shop',
} as const;
