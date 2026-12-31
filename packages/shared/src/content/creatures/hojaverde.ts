import type { SpeciesDef } from '../../types';
import { BASE_SKILL } from './base';

/** Ruta 1 · sanadora de planta. */
export const HOJAVERDE: SpeciesDef = {
  id: 'hojaverde',
  name: 'Hojaverde',
  type: 'grass',
  role: 'heal',
  description: 'Un brote tranquilo con una hoja brillante. Su rocío cura heridas.',
  skill: {
    ...BASE_SKILL,
    kind: 'heal',
    name: 'Rocío Verde',
    description: 'Cura a tu personaje cuando baja del 65 % de su vida.',
    cooldownMs: 8000,
    power: 6,
    scaling: 2,
    healThreshold: 0.65,
  },
  baseHp: 20,
  hpGrowth: 3.5,
  baseAtk: 6.0,
  atkGrowth: 1.4,
  color: '#4faa55',
};
