import type { DungeonDef } from './types';
import { DUNGEON_FEATURES } from './features';
import type { DungeonChallengeKind, SpeciesId } from '../../types';
import { ARENA_META } from '../maps/arenas';

interface ZoneDungeonTemplate {
  id: string;
  name: string;
  requiredLevel: number;
  enemyLevel: number;
  species: [SpeciesId, SpeciesId, SpeciesId];
  bossSpecies: SpeciesId;
  bossName: string;
  bossLevel: number;
  color: string;
  /** Se puede entrar en solitario (minParty 1). */
  solo?: boolean;
  /** Jugadores mínimos para los paneles cooperativos (por defecto 4, o 5 en mazmorras tardías). */
  requiredParty?: number;
  /** Nivel final con dos jefes diferentes a la vez. */
  duo?: boolean;
  /** Pruebas de los 3 niveles (por defecto: asedio en todos). */
  challenges: [DungeonChallengeKind, DungeonChallengeKind, DungeonChallengeKind];
  /** Tamaño máximo de party (6 sólo en la mazmorra más difícil). */
  maxParty?: number;
  /** Jefe que invoca refuerzos periódicamente. */
  summoner?: boolean;
}

const TEMPLATES: ZoneDungeonTemplate[] = [
  {
    id: 'foso-de-la-ruta',
    challenges: ['exploracion', 'asedio', 'asedio'],
    name: 'Foso de la Ruta',
    requiredLevel: 2,
    enemyLevel: 4,
    solo: true,
    species: ['hojaverde', 'charquito', 'brasita'],
    bossSpecies: 'espinillo',
    bossName: 'Rey Espinillo de la Ruta',
    bossLevel: 6,
    color: '#c98a4a',
  },
  {
    id: 'santuario-del-claro',
    challenges: ['exploracion', 'sigilo', 'asedio'],
    name: 'Santuario del Claro',
    requiredLevel: 3,
    enemyLevel: 3,
    solo: true,
    species: ['hojaverde', 'charquito', 'brasita'],
    bossSpecies: 'hojaverde',
    bossName: 'Hojaverde Ancestral',
    bossLevel: 5,
    color: '#f08aa8',
  },
  {
    id: 'guarida-de-musgo',
    challenges: ['asedio', 'fuerza', 'asedio'],
    requiredParty: 2,
    name: 'Guarida de Musgo',
    requiredLevel: 5,
    enemyLevel: 8,
    species: ['musgolin', 'espinillo', 'hojaverde'],
    bossSpecies: 'musgolin',
    bossName: 'Musgolín Colosal del Bosque',
    bossLevel: 10,
    color: '#6fa85d',
  },
  {
    id: 'sima-del-lago',
    challenges: ['exploracion', 'traslacion', 'asedio'],
    name: 'Sima del Lago',
    requiredLevel: 8,
    enemyLevel: 12,
    solo: true,
    species: ['burbujin', 'chispin', 'charquito'],
    bossSpecies: 'burbujin',
    bossName: 'Burbujín Abisal',
    bossLevel: 16,
    color: '#4aa8d8',
  },
  {
    id: 'madriguera-de-musgo',
    challenges: ['sigilo', 'asedio', 'exploracion'],
    name: 'Madriguera de Musgo',
    requiredLevel: 5,
    enemyLevel: 10,
    solo: true,
    species: ['musgolin', 'espinillo', 'charquito'],
    bossSpecies: 'espinillo',
    bossName: 'Espinillo Cavernario',
    bossLevel: 14,
    color: '#7a9a4a',
  },
  {
    id: 'prision-de-cristal',
    challenges: ['exploracion', 'traslacion', 'precision'],
    requiredParty: 2,
    name: 'Prisión de Cristal',
    requiredLevel: 10,
    enemyLevel: 18,
    species: ['chispin', 'burbujin', 'espinillo'],
    bossSpecies: 'chispin',
    bossName: 'Chispín Prismático',
    bossLevel: 22,
    color: '#6ac8f0',
  },
  {
    id: 'foso-del-abismo',
    challenges: ['fuerza', 'sigilo', 'asedio'],
    requiredParty: 2,
    name: 'Foso del Abismo',
    requiredLevel: 16,
    enemyLevel: 30,
    species: ['burbujin', 'chispin', 'musgolin'],
    bossSpecies: 'burbujin',
    bossName: 'Burbujín del Abismo',
    bossLevel: 34,
    color: '#7a5ac8',
  },
  {
    id: 'corazon-devorador',
    challenges: ['precision', 'fuerza', 'asedio'],
    requiredParty: 2,
    name: 'Corazón Devorador',
    requiredLevel: 25,
    enemyLevel: 55,
    species: ['musgolin', 'brasita', 'chispin'],
    bossSpecies: 'musgolin',
    bossName: 'Corazón Musgoso Devorador',
    bossLevel: 60,
    color: '#c84848',
  },
  {
    id: 'galeria-maldita',
    challenges: ['sigilo', 'precision', 'asedio'],
    requiredParty: 3,
    name: 'Galería Maldita',
    requiredLevel: 35,
    enemyLevel: 95,
    species: ['chispin', 'burbujin', 'espinillo'],
    bossSpecies: 'espinillo',
    bossName: 'Espinillo de Obsidiana',
    bossLevel: 105,
    color: '#8090b8',
  },
  {
    id: 'trono-prohibido',
    challenges: ['traslacion', 'fuerza', 'asedio'],
    requiredParty: 3,
    name: 'Trono Prohibido',
    requiredLevel: 55,
    enemyLevel: 135,
    species: ['burbujin', 'chispin', 'brasita'],
    bossSpecies: 'chispin',
    bossName: 'Chispín de las Sombras',
    bossLevel: 145,
    color: '#9a6ad0',
  },
  {
    id: 'foso-antiguo',
    challenges: ['salas', 'asedio', 'asedio'],
    requiredParty: 4,
    name: 'Foso Antiguo',
    requiredLevel: 85,
    enemyLevel: 185,
    species: ['espinillo', 'musgolin', 'chispin'],
    bossSpecies: 'burbujin',
    bossName: 'Burbujín Antiguo',
    bossLevel: 195,
    color: '#a8b060',
  },
  {
    id: 'santuario-abisal',
    challenges: ['salas', 'asedio', 'asedio'],
    requiredParty: 6,
    maxParty: 6,
    name: 'Santuario Abisal',
    requiredLevel: 130,
    enemyLevel: 235,
    species: ['chispin', 'burbujin', 'espinillo'],
    bossSpecies: 'chispin',
    bossName: 'Chispín del Vacío',
    bossLevel: 245,
    color: '#d070e8',
  },
];

function buildZoneDungeon(t: ZoneDungeonTemplate, index: number): DungeonDef {
  const base = t.enemyLevel;
  const [primary, secondary, tertiary] = t.species;
  const big = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));
  const waves = [
    {
      enemies: [
        { speciesId: primary, count: big(4 + Math.floor(base / 5), 4, 24) },
        { speciesId: secondary, count: big(2 + Math.floor(base / 8), 2, 18) },
      ],
    },
    {
      enemies: [
        { speciesId: secondary, count: big(4 + Math.floor(base / 6), 4, 22) },
        { speciesId: tertiary, count: big(2 + Math.floor(base / 9), 2, 16) },
      ],
    },
    {
      enemies: [
        { speciesId: primary, count: big(4 + Math.floor(base / 6), 4, 22) },
        { speciesId: tertiary, count: big(3 + Math.floor(base / 8), 3, 18) },
      ],
    },
    {
      enemies: [
        { speciesId: secondary, count: big(5 + Math.floor(base / 7), 5, 24) },
        { speciesId: primary, count: big(3 + Math.floor(base / 9), 3, 18) },
      ],
    },
    {
      enemies: [
        { speciesId: tertiary, count: big(5 + Math.floor(base / 8), 5, 24) },
        { speciesId: primary, count: big(4 + Math.floor(base / 8), 4, 22) },
        { speciesId: secondary, count: big(3 + Math.floor(base / 10), 3, 20) },
      ],
    },
  ];
  const xp = Math.max(180, Math.round(base * 14));
  const money = Math.max(100, Math.round(base * 7));
  const essences = Math.max(2, Math.floor(base / 8));
  const animabolas = Math.max(3, Math.floor(base / 20));
  const arena = ARENA_META[t.id];
  const maxParty = t.maxParty ?? 5;
  const minParty = t.solo ? 1 : Math.min(maxParty, Math.max(1, t.requiredParty ?? 2));
  const duo = t.duo ?? index % 3 === 1;
  const summoner = t.summoner ?? index % 2 === 1;
  const hpMultiplier = 14 + Math.min(16, Math.floor(base / 12));
  const damageMultiplier = 0.85 + Math.min(0.6, base / 500);
  const pulseIntervalMs = Math.max(3500, 7000 - Math.floor(base / 50) * 250);
  const primaryBoss = {
    speciesId: t.bossSpecies,
    name: t.bossName,
    level: t.bossLevel,
    hpMultiplier: duo ? hpMultiplier * 0.78 : hpMultiplier,
    damageMultiplier,
    pulseIntervalMs,
    pulseMultiplier: 0.75,
    enrageAt: 0.45,
    enrageAdds: [
      { speciesId: secondary, count: Math.max(2, Math.min(5, Math.floor(base / 40) + 2)) },
    ],
    ...(summoner
      ? {
          summonIntervalMs: Math.max(9000, 14000 - Math.floor(base / 40) * 300),
          summonAdds: [{ speciesId: tertiary, count: Math.max(2, Math.min(4, Math.floor(base / 60) + 2)) }],
        }
      : {}),
  };
  const secondSpecies = t.species[1] === t.bossSpecies ? t.species[2] : t.species[1];
  const secondBoss = duo
    ? {
        speciesId: secondSpecies,
        name: `Eco de ${t.bossName}`,
        level: Math.max(1, t.bossLevel - 1),
        hpMultiplier: hpMultiplier * 0.52,
        damageMultiplier: damageMultiplier * 0.82,
        pulseIntervalMs: Math.max(3000, pulseIntervalMs - 800),
        pulseMultiplier: 0.55,
        enrageAt: 0.5,
        enrageAdds: [{ speciesId: primary, count: 2 }],
        summonIntervalMs: Math.max(10000, 15000 - Math.floor(base / 40) * 300),
        summonAdds: [{ speciesId: secondary, count: 2 }],
      }
    : null;
  return {
    id: t.id,
    name: t.name,
    description: `Mazmorra de ${t.name}: tres niveles de criaturas de nivel ${base} con pruebas propias (${t.challenges.join(', ')}), sellos, laberintos y acertijos, guardianes intermedios y ${duo ? 'dos jefes finales distintos' : 'un jefe final propio'}: ${t.bossName}${duo ? ` y su Eco` : ''}. Algunas pruebas exigen clases concretas (fuerza, sigilo, traslación o precisión). ${t.solo ? 'Se puede explorar en solitario o en party.' : `Requiere una party de al menos ${minParty} héroes.`}`,
    arenaMapId: arena.mapId,
    requiredLevel: t.requiredLevel,
    enemyLevel: base,
    minParty,
    maxParty,
    recommendedParty: t.solo ? Math.min(maxParty, 3) : Math.min(maxParty, Math.max(minParty, t.requiredParty ?? minParty)),
    spawnPoints: arena.spawnPoints,
    altar: { ...arena.altar, maxHp: 500 + Math.round(base * 25) },
    waves,
    boss: primaryBoss,
    ...(secondBoss ? { bosses: [primaryBoss, secondBoss] } : {}),
    features: DUNGEON_FEATURES[t.id]!,
    challenges: t.challenges,
    startDelayMs: 4500,
    waveDelayMs: 3200,
    timeLimitMs: 1_800_000,
    rewards: { xp, money, essences, animabolas },
    firstClearBonus: { money: Math.round(money * 1.4), animabolas: animabolas + 2, essences: essences + 1 },
    color: t.color,
  };
}

/** Una mazmorra distinta por cada zona/nivel del mundo, además de la de Villa Raíz. */
export const ZONE_DUNGEONS: DungeonDef[] = TEMPLATES.map((template, index) => buildZoneDungeon(template, index));
