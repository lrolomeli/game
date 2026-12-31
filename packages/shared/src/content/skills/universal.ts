import { activeSkill } from './helpers';
import {
  ATTACK_SKILL_MAX_RANK,
  SECONDARY_ATTACK_LEVEL,
  SECONDARY_ATTACK_MANA_COST,
  SECONDARY_ATTACK_MAX_TARGETS,
} from '../../rules';

const PRIMARY_ATTACK_VALUES = Array.from({ length: ATTACK_SKILL_MAX_RANK }, (_, index) =>
  Number((1.05 + index * 0.04).toFixed(2)),
);
const MULTI_ATTACK_VALUES = Array.from({ length: ATTACK_SKILL_MAX_RANK }, (_, index) =>
  Number((1.15 + index * 0.06).toFixed(2)),
);

/**
 * Habilidades universales: sólo las básicas de inicio (Paso Veloz y los dos
 * ataques principales). Todo lo demás es propio de cada clase.
 */
export const UNIVERSAL_SKILLS = [
  activeSkill({
    id: 'paso-veloz',
    classId: 'universal',
    name: 'Paso Veloz',
    short: 'VE',
    unlockLevel: 1,
    hotbarSlot: 0,
    target: 'self',
    cooldownByRank: [24_000, 21_000, 18_000],
    color: '#7fe3ff',
    description:
      'Acelera tu paso durante 8 s: velocidad de movimiento ×1,30 / 1,40 / 1,50. Sirve para recorrer el mundo más rápido.',
    effects: [{ kind: 'haste', values: [1.3, 1.4, 1.5], durationMs: 8000 }],
  }),
  activeSkill({
    id: 'ataque-primario',
    classId: 'universal',
    name: 'Ataque Principal',
    short: 'AP',
    unlockLevel: 1,
    hotbarSlot: null,
    hotkey: 'Espacio/J',
    target: 'direction',
    cooldownMs: 0,
    maxRank: ATTACK_SKILL_MAX_RANK,
    color: '#f4d35e',
    description:
      'Tu ataque principal de arma. Se aprende y sube de rango con puntos: ×1,05 de daño en rango 1 hasta ×1,81 en rango 20.',
    effects: [{ kind: 'special_attack', pattern: 'front1', values: PRIMARY_ATTACK_VALUES }],
  }),
  activeSkill({
    id: 'ataque-multiple',
    classId: 'universal',
    name: 'Ataque Múltiple',
    roleNames: {
      warrior: 'Barrido del Bastión',
      cleric: 'Aureola Sagrada',
      assassin: 'Estrellas Fugaces',
      sorcerer: 'Estallido Arcano',
      archer: 'Tormenta de Flechas',
      gunslinger: 'Fuego Cruzado',
      summoner: 'Órbita de Espíritus',
    },
    roleDescriptions: {
      warrior:
        'Giras tu espada en un barrido circular de radio 3 que golpea hasta 6 animales y los provoca durante 2,5 s para que te ataquen. Sin enfriamiento: úsalo cuando tengas magia. Daño ×1,15 en rango 1 hasta ×2,29 en rango 20.',
      cleric:
        'Despliegas una aureola de luz que daña hasta 6 animales en radio 3 y sana al instante un 15 % del daño infligido a ti y a los aliados cercanos. Sin enfriamiento: úsala cuando tengas magia. Daño ×1,15 en rango 1 hasta ×2,29 en rango 20.',
      assassin:
        'Lanzas una ráfaga de estrellas arrojadizas a los animales más cercanos en un radio de 5 casillas, alcanzando hasta 4 objetivos. Sin enfriamiento: úsalas cuando tengas magia. Daño ×1,15 en rango 1 hasta ×2,29 en rango 20.',
      sorcerer:
        'Disparas un rayo arcano en línea recta: impacta al primer animal a 7 casillas y se ramifica automáticamente a los animales en radio 3 del impacto, hasta 6 objetivos. Los alcanzados quedan envenenados y pierden un 25 % del daño cada segundo durante 5 s. Sin enfriamiento: úsalo cuando tengas magia. Daño ×1,15 en rango 1 hasta ×2,29 en rango 20.',
      archer:
        'Disparas una flecha explosiva en tu dirección: estalla en radio 2 al impactar (o al final del recorrido) y daña a todos los animales de la zona, hasta 6 objetivos. Sin enfriamiento: úsala cuando tengas magia. Daño ×1,15 en rango 1 hasta ×2,29 en rango 20.',
      gunslinger:
        'Disparas en cruz en las cuatro direcciones, con 6 casillas de alcance por rayo, alcanzando hasta 6 animales. Sin enfriamiento: úsalo cuando tengas magia. Daño ×1,15 en rango 1 hasta ×2,29 en rango 20.',
      summoner:
        'Tus espíritus giran en órbita y golpean hasta 6 animales en radio 4 a tu alrededor y en radio 2 alrededor de tus criaturas invocadas. Sin enfriamiento: úsalo cuando tengas magia. Daño ×1,15 en rango 1 hasta ×2,29 en rango 20.',
    },
    short: 'AM',
    unlockLevel: SECONDARY_ATTACK_LEVEL,
    hotbarSlot: null,
    hotkey: 'R',
    target: 'self',
    cooldownMs: 0,
    manaCost: SECONDARY_ATTACK_MANA_COST,
    maxRank: ATTACK_SKILL_MAX_RANK,
    color: '#ffc24a',
    description:
      'Golpe en área de radio 3 alrededor del héroe que daña hasta 6 animales a la vez. Cada clase cambia por completo su mecánica y su nombre. Sin enfriamiento: puede usarse en todo momento siempre que tengas magia. Daño ×1,15 en rango 1 hasta ×2,29 en rango 20.',
    effects: [
      { kind: 'special_attack', pattern: 'around3', values: MULTI_ATTACK_VALUES, maxTargets: SECONDARY_ATTACK_MAX_TARGETS },
    ],
  }),
];
