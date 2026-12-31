import type { WeaponId } from '../types';

export type WeaponKind = 'melee' | 'projectile';
export type WeaponPattern = 'arc' | 'line' | 'splash' | 'cone' | 'spirit';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  /** Enfoque corto para la UI: rango + estilo de combate. */
  focus: string;
  description: string;
  kind: WeaponKind;
  pattern: WeaponPattern;
  /** Alcance en casillas. */
  range: number;
  cooldownMs: number;
  baseDamage: number;
  /** Número máximo de salvajes alcanzados por ataque. */
  maxTargets: number;
  color: string;
}

/** Todas las armas: `basic` es el arma de aprendiz; el resto son armas de rol. */
export const WEAPON_IDS: readonly WeaponId[] = ['basic', 'sword', 'knife', 'stars', 'staff', 'wand', 'bow', 'gun', 'grimoire'];
/** Armas que se obtienen al superar la prueba de un rol (nivel 3). */
export const ROLE_WEAPON_IDS: readonly WeaponId[] = ['sword', 'stars', 'staff', 'wand', 'bow', 'gun', 'grimoire'];

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  basic: {
    id: 'basic',
    name: 'Arma de aprendiz',
    focus: 'Cuerpo a cuerpo · básica',
    description: 'Un arma sencilla de entrenamiento. Supera la prueba de tu rol para obtener su arma.',
    kind: 'melee',
    pattern: 'arc',
    range: 1,
    cooldownMs: 320,
    baseDamage: 5,
    maxTargets: 1,
    color: '#d8c188',
  },
  sword: {
    id: 'sword',
    name: 'Espada',
    focus: 'Cuerpo a cuerpo · grupos',
    description: 'Tajo amplio en arco. Golpea varias casillas al frente y llega a 2 pasos.',
    kind: 'melee',
    pattern: 'arc',
    range: 3,
    cooldownMs: 430,
    baseDamage: 12,
    maxTargets: 4,
    color: '#e8edf5',
  },
  knife: {
    id: 'knife',
    name: 'Cuchillo',
    focus: 'Cuerpo a cuerpo · rápido',
    description: 'Puñaladas muy rápidas en arco corto. Gran daño sostenido de cerca.',
    kind: 'melee',
    pattern: 'arc',
    range: 1,
    cooldownMs: 250,
    baseDamage: 6,
    maxTargets: 3,
    color: '#d7e6c8',
  },
  stars: {
    id: 'stars',
    name: 'Estrellas arrojadizas',
    focus: 'Proyectil · abanico múltiple',
    description: 'Abanico de tres estrellas que puede alcanzar hasta a 3 salvajes a la vez. El arma veloz del Asesino.',
    kind: 'projectile',
    pattern: 'cone',
    range: 7,
    cooldownMs: 320,
    baseDamage: 5,
    maxTargets: 3,
    color: '#7fe3ff',
  },
  staff: {
    id: 'staff',
    name: 'Báculo',
    focus: 'Proyectil · luz',
    description: 'Rayo de luz recto de alcance medio. El arma del Clérigo para castigar y sostener al grupo.',
    kind: 'projectile',
    pattern: 'line',
    range: 8,
    cooldownMs: 560,
    baseDamage: 8,
    maxTargets: 1,
    color: '#ffe08a',
  },
  wand: {
    id: 'wand',
    name: 'Varita mágica',
    focus: 'Proyectil · explosión',
    description: 'Orbe mágico que estalla al impactar y daña a los salvajes adyacentes.',
    kind: 'projectile',
    pattern: 'splash',
    range: 7,
    cooldownMs: 520,
    baseDamage: 9,
    maxTargets: 4,
    color: '#b98cff',
  },
  bow: {
    id: 'bow',
    name: 'Arco',
    focus: 'Largo alcance · golpe fuerte',
    description: 'Flecha recta de largo alcance. Golpea fuerte al primer salvaje de la línea.',
    kind: 'projectile',
    pattern: 'line',
    range: 10,
    cooldownMs: 650,
    baseDamage: 15,
    maxTargets: 1,
    color: '#9be27a',
  },
  gun: {
    id: 'gun',
    name: 'Pistola',
    focus: 'Medio alcance · disparo rápido',
    description: 'Disparo recto y veloz de alcance medio. Ideal para hostigar sin acercarse.',
    kind: 'projectile',
    pattern: 'line',
    range: 8,
    cooldownMs: 380,
    baseDamage: 9,
    maxTargets: 1,
    color: '#ffd166',
  },
  grimoire: {
    id: 'grimoire',
    name: 'Grimorio',
    focus: 'Proyectil · espíritu que salta',
    description: 'Libro de espíritus animales: invoca un espíritu que golpea al primer salvaje de la línea y salta a otro cercano (hasta 2 objetivos).',
    kind: 'projectile',
    pattern: 'spirit',
    range: 6,
    cooldownMs: 460,
    baseDamage: 7,
    maxTargets: 2,
    color: '#a8e6ff',
  },
};

export function getWeapon(id: WeaponId): WeaponDef {
  return WEAPONS[id];
}

export const MAX_WEAPON_LEVEL = 100;

/**
 * Coste para subir del nivel actual al siguiente (clave = nivel actual).
 * Los primeros niveles mantienen los precios originales; a partir del 5 el
 * coste crece de forma progresiva hasta el nivel máximo de forja.
 */
export const WEAPON_UPGRADES: Record<number, { coins: number; essences: number }> = (() => {
  const upgrades: Record<number, { coins: number; essences: number }> = {
    1: { coins: 60, essences: 2 },
    2: { coins: 140, essences: 4 },
    3: { coins: 260, essences: 7 },
    4: { coins: 420, essences: 10 },
  };
  for (let level = 5; level < MAX_WEAPON_LEVEL; level++) {
    upgrades[level] = {
      coins: Math.round(420 + 120 * (level - 4) * (1 + 0.18 * (level - 4))),
      essences: Math.round(10 + 5 * (level - 4) * (1 + 0.12 * (level - 4))),
    };
  }
  return upgrades;
})();

/** Multiplicador de daño del arma por su nivel de forja (+12 % por nivel). */
export function weaponUpgradeMultiplier(weaponLevel: number): number {
  const lv = Math.max(1, Math.min(MAX_WEAPON_LEVEL, Math.floor(weaponLevel)));
  return 1 + 0.12 * (lv - 1);
}

/** Paquetes de animabolas que vende el bazar de Villa Raíz. */
export const BALL_PACKS: readonly { quantity: number; cost: number }[] = [
  { quantity: 1, cost: 18 },
  { quantity: 5, cost: 80 },
];

export const STARTING_ANIMABOLAS = 12;
export const BALL_COST_SINGLE = 18;
export const BALL_COST_PACK5 = 80;
