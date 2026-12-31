import { ALL_QUESTS, getQuest, visibleQuestsFor } from '../content/quests';
import { ROLES } from '../content/roles';
import { WEAPONS } from '../content/weapons';
import { awardXp } from '../rules';
import type { MapId, PlayerProfile, QuestDef, RoleId } from '../types';
import { awardPlayerXp, unlockNotices } from './progression';
import { passiveTotals } from './skills';

/**
 * Motor de misiones: aceptar y entregar no depende del tablón (se puede hacer
 * desde el diario en cualquier lugar). Las pruebas de rol se inician hablando
 * con la Maestra Eira y entregan el arma del rol.
 */
export type QuestAvailability = 'locked' | 'available' | 'active' | 'ready' | 'claimed';

export function questAvailability(profile: Pick<PlayerProfile, 'level' | 'quests'>, quest: QuestDef): QuestAvailability {
  const state = profile.quests.find((q) => q.questId === quest.id);
  if (state) return state.status;
  return profile.level < quest.requiredLevel ? 'locked' : 'available';
}

export interface QuestBoardEntry {
  quest: QuestDef;
  status: QuestAvailability;
  progress: number;
}

/** Vista del tablón/diario: las 7 normales + la prueba del rol propio si ya está en curso/entregada. */
export function questBoard(profile: Pick<PlayerProfile, 'level' | 'quests' | 'role'>): QuestBoardEntry[] {
  return visibleQuestsFor(profile).map((quest) => {
    const state = profile.quests.find((q) => q.questId === quest.id);
    return {
      quest,
      status: questAvailability(profile, quest),
      progress: state?.progress ?? 0,
    };
  });
}

type QuestOk = { ok: true; quest: QuestDef; notices: string[] };
type QuestErr = { ok: false; code: string; message: string };

/** Acepta una misión desde cualquier lugar si el nivel y el rol lo permiten. */
export function acceptQuest(
  profile: Pick<PlayerProfile, 'level' | 'quests' | 'weapon'> & { role: RoleId },
  questId: string,
): QuestOk | QuestErr {
  const quest = getQuest(questId);
  if (!quest) return { ok: false, code: 'UNKNOWN_QUEST', message: 'Esa misión no existe.' };
  if (quest.trialRole && quest.trialRole !== profile.role && profile.weapon !== 'basic') {
    return { ok: false, code: 'WRONG_ROLE', message: 'Esa prueba pertenece a otro rol.' };
  }
  if (quest.trialRole && profile.weapon === 'basic') {
    const activeTrial = profile.quests.some((state) => {
      const other = getQuest(state.questId);
      return Boolean(other?.trialRole) && state.status !== 'claimed';
    });
    if (activeTrial) {
      return {
        ok: false,
        code: 'TRIAL_IN_PROGRESS',
        message: 'Ya tienes una prueba de clase en curso. Complétala antes de elegir otra.',
      };
    }
  }
  if (profile.level < quest.requiredLevel) {
    return {
      ok: false,
      code: 'LEVEL_TOO_LOW',
      message: `Alcanza el nivel ${quest.requiredLevel} para aceptar «${quest.title}».`,
    };
  }
  if (profile.quests.some((q) => q.questId === questId)) {
    return { ok: false, code: 'QUEST_EXISTS', message: 'Ya tienes esa misión aceptada o completada.' };
  }
  profile.quests.push({ questId, status: 'active', progress: 0 });
  return { ok: true, quest, notices: [] };
}

/**
 * Entrega una misión lista desde cualquier lugar. Aplica recompensas de
 * monedas, animabolas, XP del personaje (con puntos de habilidad y bonus de
 * party opcional) y del equipo. Las pruebas de rol entregan el arma del rol.
 */
export function claimQuest(
  profile: Pick<
    PlayerProfile,
    'level' | 'xp' | 'hp' | 'maxHp' | 'money' | 'animabolas' | 'quests' | 'team' | 'role' | 'skills' | 'weapon' | 'weaponLevel'
  > & { skillPoints: number },
  questId: string,
  xpMultiplier = 1,
): QuestOk | QuestErr {
  const quest = getQuest(questId);
  const state = profile.quests.find((q) => q.questId === questId);
  if (!quest || !state) {
    return { ok: false, code: 'QUEST_NOT_ACCEPTED', message: 'Primero acepta esa misión.' };
  }
  if (state.status === 'claimed') {
    return { ok: false, code: 'QUEST_CLAIMED', message: 'Esa misión ya fue entregada.' };
  }
  if (state.progress < quest.targetCount) {
    return {
      ok: false,
      code: 'QUEST_INCOMPLETE',
      message: `Aún falta progreso: ${state.progress}/${quest.targetCount}.`,
    };
  }

  state.status = 'claimed';
  state.progress = quest.targetCount;
  profile.money += quest.rewardMoney;
  profile.animabolas += quest.rewardBalls;

  const notices: string[] = [];
  const xpMult = Math.max(1, xpMultiplier);
  const levelResult = awardPlayerXp(
    profile,
    Math.round(quest.rewardPlayerXp * xpMult),
    passiveTotals(profile).maxHp,
  );
  for (const level of levelResult.levelsGained) {
    notices.push(`¡Subiste al nivel ${level}! +1 punto de habilidad.`);
    notices.push(...unlockNotices(level));
  }
  for (const creature of profile.team) {
    const xpResult = awardXp(creature, Math.round(quest.rewardXp * xpMult));
    for (const level of xpResult.levelsGained) {
      notices.push(`¡${creature.name} sube al nivel ${level}!`);
    }
  }
  if (quest.rewardRoleWeapon && quest.trialRole) {
    const chosenRole = quest.trialRole;
    const weapon = WEAPONS[ROLES[chosenRole].weapon];
    profile.role = chosenRole;
    profile.weapon = weapon.id;
    profile.weaponLevel = 1;
    profile.skills = {};
    profile.skillPoints = Math.max(profile.skillPoints, profile.level);
    notices.push(
      `¡La Maestra Eira te ha otorgado la vestimenta y el arma de ${ROLES[chosenRole].name}: ${weapon.name}!`,
    );
  }
  return { ok: true, quest, notices };
}

/** Progreso de misiones de caza/captura al derrotar o capturar un salvaje. */
export function progressCombatQuests(
  profile: Pick<PlayerProfile, 'quests'>,
  mapId: MapId,
  captured: boolean,
  notices: string[],
): void {
  for (const state of profile.quests) {
    if (state.status === 'claimed') continue;
    const quest = getQuest(state.questId);
    if (!quest || (quest.kind !== 'hunt' && quest.kind !== 'capture')) continue;
    if (quest.mapId !== mapId) continue;
    if (quest.kind === 'capture' && !captured) continue;
    if (state.progress >= quest.targetCount) continue;
    state.progress += 1;
    if (state.progress >= quest.targetCount) {
      state.status = 'ready';
      notices.push(`Misión lista: ${quest.title}. Entrégala desde el diario (Q).`);
    }
  }
}

/** Progreso de una misión de recolección activa en el mapa actual. */
export function collectForGatherQuest(
  profile: Pick<PlayerProfile, 'quests'>,
  mapId: MapId,
  notices: string[],
): { ok: true; quest: QuestDef; progress: number; status: 'active' | 'ready' } | { ok: false; code: 'NO_GATHER' | 'GATHER_READY' } {
  const entry = profile.quests.find((q) => {
    const quest = getQuest(q.questId);
    return quest?.kind === 'gather' && quest.mapId === mapId && q.status === 'active' && q.progress < quest.targetCount;
  });
  if (!entry) {
    const ready = profile.quests.some((q) => {
      const quest = getQuest(q.questId);
      return quest?.kind === 'gather' && quest.mapId === mapId && q.status === 'ready';
    });
    return { ok: false, code: ready ? 'GATHER_READY' : 'NO_GATHER' };
  }
  const quest = getQuest(entry.questId)!;
  entry.progress = Math.min(quest.targetCount, entry.progress + 1);
  if (entry.progress >= quest.targetCount) {
    entry.status = 'ready';
    notices.push(`Misión lista: ${quest.title}. Entrégala desde el diario (Q).`);
  }
  return { ok: true, quest, progress: entry.progress, status: entry.status as 'active' | 'ready' };
}

export { ALL_QUESTS };
