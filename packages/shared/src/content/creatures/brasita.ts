import type { SpeciesDef } from '../../types';
import { BASE_SKILL } from './base';

/** Ruta 1 · atacante básica de fuego. */
export const BRASITA: SpeciesDef = {
  id: 'brasita',
  name: 'Brasita',
  type: 'fire',
  role: 'attack',
  description: 'Una cría de fuego juguetona. Su penacho se aviva cuando se emociona.',
  skill: {
    ...BASE_SKILL,
    kind: 'attack',
    name: 'Ascua',
    description: 'Lanza una brasa al salvaje enfadado más cercano a 3 casillas.',
    range: 3,
    cooldownMs: 2200,
    power: 5,
    scaling: 1.5,
  },
  baseHp: 18,
  hpGrowth: 3.2,
  baseAtk: 6.5,
  atkGrowth: 1.5,
  color: '#f0743e',
};
