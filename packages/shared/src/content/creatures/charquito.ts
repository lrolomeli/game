import type { SpeciesDef } from '../../types';
import { BASE_SKILL } from './base';

/** Ruta 1 · defensora de agua. */
export const CHARQUITO: SpeciesDef = {
  id: 'charquito',
  name: 'Charquito',
  type: 'water',
  role: 'shield',
  description: 'Una gotita curiosa que envuelve a su entrenador en burbujas protectoras.',
  skill: {
    ...BASE_SKILL,
    kind: 'shield',
    name: 'Burbuja Protectora',
    description: 'Crea un escudo que absorbe daño cuando hay salvajes enfadados a 4 casillas.',
    range: 4,
    cooldownMs: 12000,
    power: 12,
    scaling: 3,
    shieldDurationMs: 6000,
  },
  baseHp: 22,
  hpGrowth: 3.6,
  baseAtk: 5.5,
  atkGrowth: 1.3,
  color: '#4593d6',
};
