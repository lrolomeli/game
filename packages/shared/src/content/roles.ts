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
      'Primera línea con mucha vida. Provoca a los enemigos para que lo ataquen y levanta gritos y escudos que fortalecen a toda la party.',
    weapon: 'sword',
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
    color: '#ffe08a',
  },
  assassin: {
    id: 'assassin',
    name: 'Asesino',
    combatRole: 'DPS cuerpo a cuerpo',
    tagline: 'Golpes rápidos y emboscadas',
    description:
      'Se mueve entre las sombras con el cuchillo. Castiga objetivos aislados y comparte velocidad y marcas de daño con su party.',
    weapon: 'knife',
    color: '#c6a7ff',
  },
  sorcerer: {
    id: 'sorcerer',
    name: 'Hechicero',
    combatRole: 'DPS mágico',
    tagline: 'Daño en área y barreras arcanas',
    description:
      'La varita estalla en área. Escuda y potencia el daño de todo el grupo con barreras y amplificaciones arcanas.',
    weapon: 'wand',
    color: '#b98cff',
  },
  archer: {
    id: 'archer',
    name: 'Arquero',
    combatRole: 'DPS a distancia',
    tagline: 'Largo alcance y precisión',
    description:
      'Dispara desde atrás con el arco. Sus flechas perforan filas enemigas y sus marcas mejoran la velocidad y el daño del grupo.',
    weapon: 'bow',
    color: '#9be27a',
  },
  gunslinger: {
    id: 'gunslinger',
    name: 'Pistolero',
    combatRole: 'DPS a distancia',
    tagline: 'Disparos veloces y pólvora',
    description:
      'Hostiga a media distancia con la pistola. Potencia las armas del grupo y ofrece cobertura que reduce el daño recibido.',
    weapon: 'gun',
    color: '#ffd166',
  },
  summoner: {
    id: 'summoner',
    name: 'Invocador',
    combatRole: 'Invocador',
    tagline: 'Espíritus animales y vínculos de manada',
    description:
      'Comanda estrellas y espíritus animales que luchan a su lado. Comparte regeneración y escudos con su manada.',
    weapon: 'stars',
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
  staff: 'cleric',
  knife: 'assassin',
  wand: 'sorcerer',
  bow: 'archer',
  gun: 'gunslinger',
  stars: 'summoner',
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

export function roleWeaponIds(): WeaponId[] {
  return ROLE_IDS.map((role) => ROLES[role].weapon);
}
