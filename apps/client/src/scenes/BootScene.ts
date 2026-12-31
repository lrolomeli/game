import Phaser from 'phaser';
import { ROLE_IDS, SPECIES_LIST, type Direction, type Gender, type RoleId } from '@game/shared';

export const DIR_ROW: Record<Direction, number> = { down: 0, left: 1, right: 2, up: 3 };

export function baseFrame(dir: Direction): number {
  return DIR_ROW[dir] * 4;
}

export function playerTexture(gender: Gender, appearance: number, role?: RoleId): string {
  const base = `player_${gender === 'male' ? 'm' : 'f'}_${appearance}`;
  return role ? `${base}_${role}` : base;
}

export function walkAnimKey(gender: Gender, appearance: number, dir: Direction, role?: RoleId): string {
  const base = playerTexture(gender, appearance, role);
  return `${base}-walk-${dir}`;
}

export function wildAnimKey(speciesId: string): string {
  return `wild-${speciesId}`;
}

/**
 * Carga los assets originales generados por `npm run assets` y registra las
 * animaciones de 4 frames para jugadores (hombre/mujer × 3 paletas) y de
 * 2 frames para las 7 criaturas.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    const base = '/assets';
    this.load.image('tileset', `${base}/tileset.png`);
    for (const style of ['m', 'f'] as const) {
      for (let i = 0; i < 3; i++) {
        this.load.spritesheet(`player_${style}_${i}`, `${base}/player_${style}_${i}.png`, {
          frameWidth: 16,
          frameHeight: 24,
        });
        for (const role of ROLE_IDS) {
          this.load.spritesheet(`player_${style}_${i}_${role}`, `${base}/player_${style}_${i}_${role}.png`, {
            frameWidth: 16,
            frameHeight: 24,
          });
        }
      }
    }
    for (const npc of ['npc_board', 'npc_healer', 'npc_merchant', 'npc_ranger', 'npc_hermit', 'npc_smith_moss', 'npc_smith_lake']) {
      this.load.image(npc, `${base}/${npc}.png`);
    }
    this.load.image('berry_full', `${base}/berry_full.png`);
    this.load.image('berry_empty', `${base}/berry_empty.png`);
    for (const species of SPECIES_LIST) {
      this.load.image(`battle_${species.id}`, `${base}/battle_${species.id}.png`);
      this.load.spritesheet(`ow_${species.id}`, `${base}/ow_${species.id}.png`, { frameWidth: 16, frameHeight: 16 });
    }
    for (const fx of ['fx_orb', 'fx_arrow', 'fx_bullet', 'fx_star']) {
      this.load.image(fx, `${base}/${fx}.png`);
    }
  }

  create(): void {
    const dirs: Direction[] = ['down', 'left', 'right', 'up'];
    for (const style of ['m', 'f'] as const) {
      for (let appearance = 0; appearance < 3; appearance++) {
        const textures = [`player_${style}_${appearance}`, ...ROLE_IDS.map((role) => `player_${style}_${appearance}_${role}`)];
        for (const texture of textures) {
          dirs.forEach((dir, row) => {
            const base = row * 4;
            const key = `${texture}-walk-${dir}`;
            if (!this.anims.exists(key)) {
              this.anims.create({
                key,
                frames: [base + 1, base + 2, base + 3, base + 2].map((frame) => ({ frame, key: texture })),
                frameRate: 14,
                repeat: -1,
              });
            }
          });
        }
      }
    }
    for (const species of SPECIES_LIST) {
      if (!this.anims.exists(wildAnimKey(species.id))) {
        this.anims.create({
          key: wildAnimKey(species.id),
          frames: [
            { key: `ow_${species.id}`, frame: 0 },
            { key: `ow_${species.id}`, frame: 1 },
          ],
          frameRate: 2,
          repeat: -1,
        });
      }
    }
    this.scene.start('World');
  }
}
