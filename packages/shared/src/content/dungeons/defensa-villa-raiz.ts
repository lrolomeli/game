import type { DungeonDef } from './types';

/** Primera mazmorra cooperativa: defiende el cristal de Villa Raíz. */
export const DEFENSA_VILLA_RAIZ: DungeonDef = {
  id: 'defensa-villa-raiz',
  name: 'Defensa de Villa Raíz',
  description:
    'El cristal de la plaza está siendo asediado. Forma una party de 2 a 5 héroes, protege el altar de las oleadas y derrota al Musgolín Ancestral. Con menos de 4 personas la defensa es muy exigente.',
  arenaMapId: 'plaza-sitiada',
  requiredLevel: 2,
  enemyLevel: 3,
  minParty: 2,
  maxParty: 5,
  recommendedParty: 4,
  spawnPoints: [
    { x: 1, y: 8 },
    { x: 22, y: 8 },
    { x: 1, y: 9 },
    { x: 22, y: 9 },
  ],
  altar: { x: 11, y: 8, maxHp: 450 },
  waves: [
    { enemies: [{ speciesId: 'hojaverde', count: 3 }] },
    {
      enemies: [
        { speciesId: 'hojaverde', count: 2 },
        { speciesId: 'charquito', count: 2 },
      ],
    },
    {
      enemies: [
        { speciesId: 'espinillo', count: 2 },
        { speciesId: 'charquito', count: 3 },
      ],
    },
    {
      enemies: [
        { speciesId: 'espinillo', count: 2 },
        { speciesId: 'musgolin', count: 2 },
      ],
    },
  ],
  boss: { speciesId: 'musgolin', name: 'Musgolín Ancestral', level: 6 },
  startDelayMs: 5000,
  waveDelayMs: 4500,
  timeLimitMs: 300_000,
  rewards: { xp: 150, money: 90, essences: 2, animabolas: 3 },
  firstClearBonus: { money: 120, animabolas: 3, essences: 2 },
  color: '#f0743e',
};
