import type { DungeonDef } from './types';
import { DUNGEON_FEATURES } from './features';

/** Primera mazmorra cooperativa: defiende el cristal de Villa Raíz. */
export const DEFENSA_VILLA_RAIZ: DungeonDef = {
  id: 'defensa-villa-raiz',
  name: 'Defensa de Villa Raíz',
  description:
    'El Infierno de Raíz está siendo asediado por ocho oleadas masivas de demonios y un jefe final colosal, el Musgolín Ancestral Colosal. Rodea un foso de lava, entre llamas y oscuridad: forma una party de 2 a 5 héroes, protege el altar y sobrevive.',
  arenaMapId: 'plaza-sitiada',
  requiredLevel: 2,
  enemyLevel: 22,
  minParty: 2,
  maxParty: 5,
  recommendedParty: 3,
  spawnPoints: [
    { x: 1, y: 8 },
    { x: 22, y: 8 },
    { x: 1, y: 9 },
    { x: 22, y: 9 },
    { x: 4, y: 8 },
    { x: 4, y: 9 },
    { x: 19, y: 8 },
    { x: 19, y: 9 },
    { x: 7, y: 4 },
    { x: 16, y: 4 },
    { x: 7, y: 13 },
    { x: 16, y: 13 },
    { x: 9, y: 4 },
    { x: 14, y: 4 },
    { x: 9, y: 13 },
    { x: 14, y: 13 },
    { x: 11, y: 1 },
    { x: 12, y: 1 },
    { x: 11, y: 16 },
    { x: 12, y: 16 },
  ],
  altar: { x: 11, y: 8, maxHp: 600 },
  waves: [
    {
      enemies: [
        { speciesId: 'hojaverde', count: 10 },
        { speciesId: 'charquito', count: 8 },
      ],
    },
    {
      enemies: [
        { speciesId: 'charquito', count: 10 },
        { speciesId: 'espinillo', count: 8 },
      ],
    },
    {
      enemies: [
        { speciesId: 'espinillo', count: 10 },
        { speciesId: 'hojaverde', count: 6 },
        { speciesId: 'musgolin', count: 4 },
      ],
    },
    {
      enemies: [
        { speciesId: 'musgolin', count: 8 },
        { speciesId: 'chispin', count: 8 },
        { speciesId: 'charquito', count: 4 },
      ],
    },
    {
      enemies: [
        { speciesId: 'espinillo', count: 10 },
        { speciesId: 'chispin', count: 8 },
        { speciesId: 'musgolin', count: 4 },
      ],
    },
    {
      enemies: [
        { speciesId: 'chispin', count: 10 },
        { speciesId: 'burbujin', count: 8 },
        { speciesId: 'espinillo', count: 4 },
      ],
    },
    {
      enemies: [
        { speciesId: 'burbujin', count: 10 },
        { speciesId: 'musgolin', count: 8 },
        { speciesId: 'chispin', count: 6 },
      ],
    },
    {
      enemies: [
        { speciesId: 'chispin', count: 10 },
        { speciesId: 'burbujin', count: 8 },
        { speciesId: 'espinillo', count: 6 },
        { speciesId: 'musgolin', count: 4 },
      ],
    },
  ],
  boss: {
    speciesId: 'musgolin',
    name: 'Musgolín Ancestral Colosal',
    level: 30,
    hpMultiplier: 24,
    damageMultiplier: 1.05,
    pulseIntervalMs: 6500,
    pulseMultiplier: 0.8,
    enrageAt: 0.5,
    enrageAdds: [
      { speciesId: 'espinillo', count: 2 },
      { speciesId: 'chispin', count: 2 },
      { speciesId: 'charquito', count: 2 },
    ],
    summonIntervalMs: 15000,
    summonAdds: [
      { speciesId: 'espinillo', count: 3 },
      { speciesId: 'charquito', count: 2 },
    ],
  },
  features: DUNGEON_FEATURES['defensa-villa-raiz']!,
  challenges: ['asedio', 'asedio', 'asedio'],
  startDelayMs: 4000,
  waveDelayMs: 3000,
  timeLimitMs: 1_800_000,
  rewards: { xp: 320, money: 180, essences: 5, animabolas: 5 },
  firstClearBonus: { money: 200, animabolas: 5, essences: 5 },
  color: '#f0743e',
};
