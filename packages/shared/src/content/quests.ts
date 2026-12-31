import type { QuestDef, QuestState, RoleId } from '../types';
import { ROLES } from './roles';
import { WEAPONS } from './weapons';

/**
 * 7 misiones de ejemplo: 3 de nivel 1, 2 de nivel 2 (Bosque de Musgo)
 * y 2 de nivel 3 (Lago Espejo). Las misiones bloqueadas se muestran en el
 * tablón con candado y el servidor valida el nivel al aceptarlas.
 */
export const QUESTS: readonly QuestDef[] = [
  {
    id: 'primer-vinculo',
    title: 'Primer vínculo',
    description: 'Debilita a una criatura salvaje y captúrala con una animabola en Ruta 1.',
    kind: 'capture',
    requiredLevel: 1,
    mapId: 'ruta-1',
    targetCount: 1,
    rewardMoney: 60,
    rewardBalls: 2,
    rewardPlayerXp: 20,
    rewardXp: 25,
  },
  {
    id: 'cazador-novato',
    title: 'Cazador novato',
    description: 'Caza 3 criaturas salvajes en Ruta 1. Derrotarlas o capturarlas cuenta.',
    kind: 'hunt',
    requiredLevel: 1,
    mapId: 'ruta-1',
    targetCount: 3,
    rewardMoney: 120,
    rewardBalls: 3,
    rewardPlayerXp: 60,
    rewardXp: 45,
  },
  {
    id: 'cosecha-del-camino',
    title: 'Cosecha del camino',
    description: 'Reúne 5 bayas de los arbustos de Ruta 1. Se regeneran con el tiempo.',
    kind: 'gather',
    requiredLevel: 1,
    mapId: 'ruta-1',
    targetCount: 5,
    rewardMoney: 80,
    rewardBalls: 2,
    rewardPlayerXp: 40,
    rewardXp: 35,
  },
  {
    id: 'guardian-del-bosque',
    title: 'Guardián del bosque',
    description: 'Captura 3 criaturas en Bosque de Musgo para demostrar tu vínculo.',
    kind: 'capture',
    requiredLevel: 2,
    mapId: 'bosque-de-musgo',
    targetCount: 3,
    rewardMoney: 180,
    rewardBalls: 4,
    rewardPlayerXp: 90,
    rewardXp: 60,
  },
  {
    id: 'sendero-de-musgo',
    title: 'Sendero de musgo',
    description: 'Derrota o captura 4 criaturas en Bosque de Musgo.',
    kind: 'hunt',
    requiredLevel: 2,
    mapId: 'bosque-de-musgo',
    targetCount: 4,
    rewardMoney: 160,
    rewardBalls: 3,
    rewardPlayerXp: 80,
    rewardXp: 55,
  },
  {
    id: 'elegido-del-lago',
    title: 'Elegido del lago',
    description: 'Captura 2 criaturas en Lago Espejo. Solo disponible en el nivel 3.',
    kind: 'capture',
    requiredLevel: 3,
    mapId: 'lago-espejo',
    targetCount: 2,
    rewardMoney: 260,
    rewardBalls: 5,
    rewardPlayerXp: 130,
    rewardXp: 80,
  },
  {
    id: 'espuma-y-cristal',
    title: 'Espuma y cristal',
    description: 'Recolecta 5 bayas en Lago Espejo entre cristales y puentes de madera.',
    kind: 'gather',
    requiredLevel: 3,
    mapId: 'lago-espejo',
    targetCount: 5,
    rewardMoney: 220,
    rewardBalls: 4,
    rewardPlayerXp: 110,
    rewardXp: 70,
  },
];

const TRIAL_ROLES: readonly RoleId[] = [
  'warrior',
  'cleric',
  'assassin',
  'sorcerer',
  'archer',
  'gunslinger',
  'summoner',
];

/**
 * Pruebas de rol (nivel 3): se aceptan hablando con la Maestra Eira en Villa
 * Raíz, no aparecen como «disponibles» en el tablón/diario hasta aceptarlas y
 * al entregarlas desbloquean el arma del rol.
 */
export const ROLE_TRIAL_QUESTS: readonly QuestDef[] = TRIAL_ROLES.map((role) => {
  const def = ROLES[role];
  const weapon = WEAPONS[def.weapon];
  return {
    id: `prueba-${role}`,
    title: `Prueba del ${def.name}`,
    description: `Habla con la Maestra Eira en Villa Raíz y demuestra tu valor: caza 3 criaturas en Bosque de Musgo para reclamar tu ${weapon.name}.`,
    kind: 'hunt',
    requiredLevel: 3,
    mapId: 'bosque-de-musgo',
    targetCount: 3,
    rewardMoney: 80,
    rewardBalls: 2,
    rewardPlayerXp: 60,
    rewardXp: 40,
    trialRole: role,
    rewardRoleWeapon: true,
  };
});

/** Lista completa: 7 misiones normales + 7 pruebas de rol. */
export const ALL_QUESTS: readonly QuestDef[] = [...QUESTS, ...ROLE_TRIAL_QUESTS];

export const QUEST_BY_ID: Record<string, QuestDef> = Object.fromEntries(
  ALL_QUESTS.map((quest) => [quest.id, quest]),
);

export function getQuest(id: string): QuestDef | undefined {
  return QUEST_BY_ID[id];
}

/** Prueba de rol que corresponde a un rol concreto. */
export function getRoleTrialQuest(role: RoleId): QuestDef {
  const quest = ROLE_TRIAL_QUESTS.find((q) => q.trialRole === role);
  if (!quest) throw new Error(`No hay prueba para el rol ${role}`);
  return quest;
}

/**
 * Misiones visibles en tablón/diario: las 7 normales más la prueba del rol
 * propio sólo si ya está aceptada o completada (las pruebas se inician con la Maestra Eira).
 */
export function visibleQuestsFor(profile: { role: RoleId; quests: Pick<QuestState, 'questId'>[] }): QuestDef[] {
  return ALL_QUESTS.filter(
    (quest) =>
      !quest.trialRole ||
      (quest.trialRole === profile.role && profile.quests.some((state) => state.questId === quest.id)),
  );
}
