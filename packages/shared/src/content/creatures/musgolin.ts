import type { SpeciesDef } from '../../types';
import { BASE_SKILL } from './base';

/** Bosque de Musgo · sanadora fuerte. */
export const MUSGOLIN: SpeciesDef = {
  id: 'musgolin',
  name: 'Musgolín',
  type: 'grass',
  role: 'heal',
  description: 'Una bolita de musgo esponjosa que crece en el corazón del bosque.',
  skill: {
    ...BASE_SKILL,
    kind: 'heal',
    name: 'Regeneración',
    description: 'Cura una gran cantidad de vida cuando el personaje baja del 70 %.',
    cooldownMs: 12000,
    power: 10,
    scaling: 3,
    healThreshold: 0.7,
  },
  baseHp: 26,
  hpGrowth: 4.2,
  baseAtk: 5.8,
  atkGrowth: 1.35,
  color: '#6da85a',
};
