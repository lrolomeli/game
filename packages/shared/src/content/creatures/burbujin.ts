import type { SpeciesDef } from '../../types';
import { BASE_SKILL } from './base';

/** Lago Espejo · atacante a distancia. */
export const BURBUJIN: SpeciesDef = {
  id: 'burbujin',
  name: 'Burbujín',
  type: 'water',
  role: 'attack',
  description: 'Una burbuja aventurera que dispara chorros de agua a distancia.',
  skill: {
    ...BASE_SKILL,
    kind: 'attack',
    name: 'Chorro',
    description: 'Dispara agua a 4 casillas contra el salvaje enfadado más cercano.',
    range: 4,
    cooldownMs: 2400,
    power: 6,
    scaling: 1.4,
  },
  baseHp: 25,
  hpGrowth: 3.9,
  baseAtk: 6.4,
  atkGrowth: 1.5,
  color: '#45b6d9',
};
