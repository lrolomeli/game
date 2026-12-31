import { ROLE_SKILLS, UNIVERSAL_SKILLS, type RoleId, type SkillDef } from '@game/shared';

const STORAGE_PREFIX = 'raiz-keybinds-v1:';

export function normalizeKeybindKey(key: string): string {
  if (key === ' ' || key === 'Spacebar') return 'Space';
  if (key.length === 1) return key.toUpperCase();
  return key;
}

function defaultKeyForSkill(def: SkillDef): string | null {
  if (def.kind !== 'active') return null;
  if (def.hotbarSlot !== null) return String(def.hotbarSlot + 1);
  if (def.hotkey) {
    const first = def.hotkey.split('/')[0].trim();
    return normalizeKeybindKey(first === 'Espacio' ? 'Space' : first);
  }
  return null;
}

export function skillsForRole(role: RoleId): SkillDef[] {
  return [...UNIVERSAL_SKILLS, ...ROLE_SKILLS[role]];
}

export function defaultKeybinds(role: RoleId): Record<string, string> {
  const map: Record<string, string> = {};
  for (const def of skillsForRole(role)) {
    const key = defaultKeyForSkill(def);
    if (key) map[def.id] = key;
  }
  return map;
}

export function loadKeybinds(role: RoleId): Record<string, string> {
  const defaults = defaultKeybinds(role);
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${role}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const allowed = new Set(skillsForRole(role).filter((def) => def.kind === 'active').map((def) => def.id));
    for (const [skillId, key] of Object.entries(parsed)) {
      if (allowed.has(skillId) && typeof key === 'string' && key.length > 0) {
        defaults[skillId] = normalizeKeybindKey(key);
      }
    }
  } catch {
    /* almacenamiento no disponible */
  }
  return defaults;
}

export function saveKeybinds(role: RoleId, binds: Record<string, string>): void {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${role}`, JSON.stringify(binds));
  } catch {
    /* almacenamiento no disponible */
  }
}
