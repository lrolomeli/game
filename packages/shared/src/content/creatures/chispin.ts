import type { SpeciesDef } from '../../types';
import { BASE_SKILL } from './base';

/** Lago Espejo · atacante de dos golpes. */
export const CHISPIN: SpeciesDef = {
  id: 'chispin',
  name: 'Chispín',
  type: 'fire',
  role: 'attack',
  description: 'Una chispa inquieta que salta de un lado a otro. Ataca dos veces muy rápido.',
  skill: {
    ...BASE_SKILL,
    kind: 'attack',
    name: 'Doble Chispa',
    description: 'Dos golpes rápidos al salvaje enfadado más cercano a 2 casillas.',
    range: 2,
    cooldownMs: 1600,
    power: 3,
    scaling: 0.8,
    hits: 2,
  },
  baseHp: 20,
  hpGrowth: 3.4,
  baseAtk: 7.0,
  atkGrowth: 1.65,
  color: '#ffb02e',
};
