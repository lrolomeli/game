import { MAX_PLAYER_LEVEL } from '../rules';
import type { RoleDef, RoleId, WeaponId } from '../types';

/**
 * Roles de batalla (clases). El rol se elige en el registro y no cambia nunca;
 * determina el árbol de habilidades y el arma que se obtiene al superar su
 * prueba de nivel 3. El arma en sí puede mejorar/forjarse, pero no cambia de rol.
 */
export const ROLES: Record<RoleId, RoleDef> = {
  warrior: {
    id: 'warrior',
    name: 'Guerrero',
    combatRole: 'Tanque',
    tagline: 'Protege al grupo y aguanta el daño',
    description:
      'Primera línea con mucha vida. Provoca a los enemigos, se blinda tras su muro de escudos y desata terremotos que golpean a todo lo visible.',
    weapon: 'sword',
    maxMana: 50,
    manaGrowth: 2,
    color: '#e8edf5',
  },
  cleric: {
    id: 'cleric',
    name: 'Clérigo',
    combatRole: 'Sanador',
    tagline: 'Sana, escuda y devuelve la vida a los caídos',
    description:
      'Soporte del grupo: rayos de luz para castigar, bendiciones que regeneran a todos, escudos protectores y la única resurrección del juego.',
    weapon: 'staff',
    maxMana: 140,
    manaGrowth: 4,
    color: '#ffe08a',
  },
  assassin: {
    id: 'assassin',
    name: 'Asesino',
    combatRole: 'DPS a distancia',
    tagline: 'Ráfagas veloces y emboscadas',
    description:
      'Se mueve entre las sombras y lanza estrellas arrojadizas. Encadena ráfagas velocísimas, se acelera con danza de sombras y marca puntos vitales para el grupo.',
    weapon: 'stars',
    maxMana: 55,
    manaGrowth: 2,
    color: '#c6a7ff',
  },
  sorcerer: {
    id: 'sorcerer',
    name: 'Hechicero',
    combatRole: 'DPS mágico',
    tagline: 'Daño en área y barreras arcanas',
    description:
      'La varita estalla en área, congela a los animales y desata tormentas de fuego. Potencia la magia del grupo y levanta barreras que reflejan daño.',
    weapon: 'wand',
    maxMana: 170,
    manaGrowth: 6,
    color: '#b98cff',
  },
  archer: {
    id: 'archer',
    name: 'Arquero',
    combatRole: 'DPS a distancia',
    tagline: 'Largo alcance y precisión',
    description:
      'Dispara desde atrás con el arco. Perfora carriles enemigos, impulsa al grupo con viento de colmena y dispara flechas relámpago en cadena.',
    weapon: 'bow',
    maxMana: 80,
    manaGrowth: 3,
    color: '#9be27a',
  },
  gunslinger: {
    id: 'gunslinger',
    name: 'Pistolero',
    combatRole: 'DPS a distancia',
    tagline: 'Disparos veloces y pólvora',
    description:
      'Hostiga a media distancia con la pistola. Sus balas rebotan y explotan, da cobertura evasiva al grupo y remata con una bala devastadora.',
    weapon: 'gun',
    maxMana: 60,
    manaGrowth: 2,
    color: '#ffd166',
  },
  summoner: {
    id: 'summoner',
    name: 'Invocador',
    combatRole: 'Invocador',
    tagline: 'Espíritus animales y vínculos de manada',
    description:
      'Comanda un grimorio de espíritus animales que luchan a su lado. Comparte robo de vida y protección con su manada, y desata juicios espirituales.',
    weapon: 'grimoire',
    maxMana: 155,
    manaGrowth: 5,
    color: '#a8e6ff',
  },
};

export const ROLE_IDS: readonly RoleId[] = [
  'warrior',
  'cleric',
  'assassin',
  'sorcerer',
  'archer',
  'gunslinger',
  'summoner',
];

/** Rol que corresponde a cada arma de rol (las armas de aprendiz no definen rol). */
export const ROLE_BY_WEAPON: Partial<Record<WeaponId, RoleId>> = {
  sword: 'warrior',
  stars: 'assassin',
  staff: 'cleric',
  wand: 'sorcerer',
  bow: 'archer',
  gun: 'gunslinger',
  grimoire: 'summoner',
};

export function getRole(id: RoleId): RoleDef {
  return ROLES[id];
}

export function isRoleId(value: unknown): value is RoleId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ROLES, value);
}

export function roleByWeapon(weapon: WeaponId): RoleId | undefined {
  return ROLE_BY_WEAPON[weapon];
}

export function roleWeapon(role: RoleId): WeaponId {
  return ROLES[role].weapon;
}

export function roleMaxMana(role: RoleId, level = 1): number {
  const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));
  return ROLES[role].maxMana + (lv - 1) * ROLES[role].manaGrowth;
}

export function roleWeaponIds(): WeaponId[] {
  return ROLE_IDS.map((role) => ROLES[role].weapon);
}
