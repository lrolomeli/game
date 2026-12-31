import type { RoleId, SkillClassId, SkillDef } from '../../types';
import { ARCHER_SKILLS } from './archer';
import { ASSASSIN_SKILLS } from './assassin';
import { CLERIC_SKILLS } from './cleric';
import { GUNSLINGER_SKILLS } from './gunslinger';
import { SORCERER_SKILLS } from './sorcerer';
import { SUMMONER_SKILLS } from './summoner';
import { UNIVERSAL_SKILLS } from './universal';
import { WARRIOR_SKILLS } from './warrior';

export {
  ARCHER_SKILLS,
  ASSASSIN_SKILLS,
  CLERIC_SKILLS,
  GUNSLINGER_SKILLS,
  SORCERER_SKILLS,
  SUMMONER_SKILLS,
  UNIVERSAL_SKILLS,
  WARRIOR_SKILLS,
};

/** Rama de rol (el rol se elige en el registro y es permanente). */
export const ROLE_SKILLS: Record<RoleId, readonly SkillDef[]> = {
  warrior: WARRIOR_SKILLS,
  cleric: CLERIC_SKILLS,
  assassin: ASSASSIN_SKILLS,
  sorcerer: SORCERER_SKILLS,
  archer: ARCHER_SKILLS,
  gunslinger: GUNSLINGER_SKILLS,
  summoner: SUMMONER_SKILLS,
};

/** Registro global de habilidades (universales + todas las ramas de rol). */
export const SKILLS: readonly SkillDef[] = [
  ...UNIVERSAL_SKILLS,
  ...WARRIOR_SKILLS,
  ...CLERIC_SKILLS,
  ...ASSASSIN_SKILLS,
  ...SORCERER_SKILLS,
  ...ARCHER_SKILLS,
  ...GUNSLINGER_SKILLS,
  ...SUMMONER_SKILLS,
];

export const SKILL_BY_ID: Record<string, SkillDef> = Object.fromEntries(SKILLS.map((skill) => [skill.id, skill]));

export function getSkill(id: string): SkillDef | undefined {
  return SKILL_BY_ID[id];
}

/** Nombre visible de una habilidad para un rol (con variantes como el ataque múltiple de cada clase). */
export function skillDisplayName(def: SkillDef, role?: RoleId | null): string {
  return (role && def.roleNames?.[role]) || def.name;
}

/** Descripción visible de una habilidad para un rol (con variantes como el ataque múltiple). */
export function skillDescription(def: SkillDef, role?: RoleId | null): string {
  return (role && def.roleDescriptions?.[role]) || def.description;
}

/** Todas las habilidades que puede aprender un personaje de este rol. */
export function skillsForRole(role: RoleId): SkillDef[] {
  return [...UNIVERSAL_SKILLS, ...ROLE_SKILLS[role]];
}

/** Compatibilidad: acepta un rol o `'universal'`. */
export function skillsForClass(classId: SkillClassId): SkillDef[] {
  return classId === 'universal' ? [...UNIVERSAL_SKILLS] : skillsForRole(classId);
}

export function skillBelongsToRole(skill: SkillDef, role: RoleId): boolean {
  return skill.classId === 'universal' || skill.classId === role;
}
