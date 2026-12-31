import type { SpeciesDef } from '../../types';
import { BASE_SKILL } from './base';

/** Bosque de Musgo · atacante cuerpo a cuerpo. */
export const ESPINILLO: SpeciesDef = {
  id: 'espinillo',
  name: 'Espinillo',
  type: 'grass',
  role: 'attack',
  description: 'Un erizo de espinas leñosas que no duda en embestir por su entrenador.',
  skill: {
    ...BASE_SKILL,
    kind: 'attack',
    name: 'Púas',
    description: 'Golpe cuerpo a cuerpo fuerte contra el salvaje enfadado más cercano a 2 casillas.',
    range: 2,
    cooldownMs: 2800,
    power: 8,
    scaling: 1.8,
  },
  baseHp: 24,
  hpGrowth: 4.0,
  baseAtk: 7.2,
  atkGrowth: 1.7,
  color: '#8a9a45',
};
