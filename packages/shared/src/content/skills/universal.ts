import { activeSkill } from './helpers';

/**
 * Única habilidad universal: utilidad de movimiento para cualquier rol.
 * El resto de habilidades (incluidos los poderes de grupo) son propias de cada rol.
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
];
