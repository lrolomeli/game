import { DUNGEONS } from './content/dungeons';
import { MAPS, MAP_IDS, getWildSpawnPoints, isWalkable, tileAt } from './content/maps';
import { MUSIC_TRACKS } from './content/music';
import { ALL_QUESTS } from './content/quests';
import { REGIONS } from './content/regions';
import { ROLE_BY_WEAPON, ROLE_IDS, ROLES, isRoleId, roleWeaponIds } from './content/roles';
import { ROLE_SKILLS, SKILLS, UNIVERSAL_SKILLS, skillsForRole } from './content/skills';
import { THEMES } from './content/themes';
import { TILE_BY_CHAR } from './content/tiles';
import { ROLE_WEAPON_IDS, WEAPONS, WEAPON_IDS } from './content/weapons';
import { SPECIES_LIST } from './content/creatures';
import { MAX_CREATURE_LEVEL, MAX_PLAYER_LEVEL } from './rules';
import type { SkillDef, SkillEffectKind, SpecialAttackPattern } from './types';


const ACTIVE_EFFECT_KINDS: readonly SkillEffectKind[] = [
  'haste',
  'heal_over_time',
  'mana_regen',
  'damage_buff',
  'shield',
  'damage_reduction',
  'xp_bonus',
  'attack_speed',
  'evasion',
  'crit_chance',
  'crit_damage',
  'spell_power',
  'spell_crit',
  'thorns',
  'lifesteal',
  'healing_received',
];
const PASSIVE_EFFECT_KINDS: readonly SkillEffectKind[] = [
  'max_hp',
  'weapon_damage',
  'cooldown_reduction',
  'capture_bonus',
  'healing_received',
  'damage_reduction',
  'heal_power',
  'attack_speed',
  'crit_damage',
  'skill_power',
  'thorns_power',
  'evasion',
  'summon_power',
  'lifesteal',
];
const DIRECTION_PATTERNS: readonly SpecialAttackPattern[] = [
  'front1',
  'line1',
  'line_pierce4',
  'splash_line',
  'cone4',
  'arc3',
  'volley',
  'ricochet',
  'blast',
  'chain',
  'barrage',
  'blades',
  'bomb',
];
const AREA_PATTERNS: readonly SpecialAttackPattern[] = [
  'around1',
  'around2',
  'around3',
  'vision',
  'cross',
  'nova',
  'supernova',
  'smite',
  'halo',
];

function duplicates(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) dup.add(id);
    seen.add(id);
  }
  return [...dup];
}

/**
 * Valida la coherencia de todo el contenido (roles, armas, habilidades,
 * especies, mapas, misiones, mazmorras, música, temas y regiones). Devuelve
 * una lista de problemas legibles; vacía significa contenido consistente.
 * Se ejecuta en tests, con `npm run validate:content` y al arrancar el servidor.
 */
export function validateContent(): string[] {
  const errors: string[] = [];
  const err = (message: string): void => {
    errors.push(message);
  };

  /* ------------------------------- Especies ------------------------------- */
  for (const id of duplicates(SPECIES_LIST.map((s) => s.id))) err(`Especie duplicada: ${id}`);
  for (const species of SPECIES_LIST) {
    if (species.skill.kind !== species.role) err(`Especie ${species.id}: su habilidad no coincide con su rol.`);
    if (!(species.baseHp > 0) || !(species.baseAtk > 0)) err(`Especie ${species.id}: estadísticas base inválidas.`);
    if (species.skill.cooldownMs <= 0) err(`Especie ${species.id}: cooldown de habilidad inválido.`);
    if (species.role === 'attack' && species.skill.range <= 0) err(`Especie ${species.id}: falta alcance de habilidad.`);
  }

  /* -------------------------- Armas y roles -------------------------- */
  for (const id of duplicates(WEAPON_IDS)) err(`Arma duplicada: ${id}`);
  for (const id of ROLE_WEAPON_IDS) {
    if (!WEAPON_IDS.includes(id)) err(`Arma de rol ${id}: no está en WEAPON_IDS.`);
  }
  for (const id of WEAPON_IDS) {
    const weapon = WEAPONS[id];
    if (!weapon || weapon.id !== id) err(`Arma ${id}: definición ausente o con id incoherente.`);
    else {
      if (weapon.cooldownMs <= 0) err(`Arma ${id}: enfriamiento inválido.`);
      if (weapon.range < 1 || weapon.maxTargets < 1) err(`Arma ${id}: rango u objetivos inválidos.`);
      if (!(weapon.baseDamage > 0)) err(`Arma ${id}: daño base inválido.`);
    }
  }
  for (const id of duplicates(ROLE_IDS)) err(`Rol duplicado: ${id}`);
  for (const roleId of ROLE_IDS) {
    const role = ROLES[roleId];
    if (!role || role.id !== roleId) err(`Rol ${roleId}: definición ausente o incoherente.`);
    else {
      if (role.weapon !== ROLES[roleId].weapon || !ROLE_WEAPON_IDS.includes(role.weapon)) {
        err(`Rol ${roleId}: arma de rol inválida.`);
      }
      if (ROLE_BY_WEAPON[role.weapon] !== roleId) err(`Rol ${roleId}: ROLE_BY_WEAPON no apunta de vuelta.`);
      if (!role.name || !role.combatRole || !role.tagline || !role.description) err(`Rol ${roleId}: faltan textos.`);
      if (!(role.maxMana > 0)) err(`Rol ${roleId}: maná máximo inválido.`);
      if (!(role.manaGrowth > 0)) err(`Rol ${roleId}: crecimiento de maná inválido.`);
    }
    if (!ROLE_SKILLS[roleId] || ROLE_SKILLS[roleId].length === 0) err(`Rol ${roleId}: no tiene rama de habilidades.`);
  }
  if (duplicates(roleWeaponIds()).length > 0) err('Dos roles comparten la misma arma.');

  /* ------------------------------ Habilidades ------------------------------ */
  for (const id of duplicates(SKILLS.map((s) => s.id))) err(`Habilidad duplicada: ${id}`);
  for (const def of UNIVERSAL_SKILLS) {
    if (def.classId !== 'universal') err(`Habilidad universal ${def.id}: classId inválido.`);
    if (def.kind === 'active' && def.hotbarSlot !== 0 && !(def.hotbarSlot === null && def.hotkey)) {
      err(`Habilidad universal ${def.id}: debe ocupar la ranura 0 (tecla 1) o tener una tecla especial.`);
    }
    if (def.kind === 'passive') {
      if (def.hotbarSlot !== null) err(`Habilidad universal ${def.id}: una maestría pasiva no ocupa ranura.`);
      if (!def.effects.every((e) => PASSIVE_EFFECT_KINDS.includes(e.kind))) {
        err(`Habilidad universal ${def.id}: maestría con efecto no pasivo.`);
      }
    }
  }
  for (const def of SKILLS) {
    const isUniversal = def.classId === 'universal';
    if (!isUniversal && !isRoleId(def.classId)) {
      err(`Habilidad ${def.id}: rol desconocido ${def.classId}.`);
    }
    if (def.unlockLevel < 1 || def.unlockLevel > MAX_PLAYER_LEVEL) err(`Habilidad ${def.id}: nivel de desbloqueo inválido.`);
    if (def.maxRank < 1) err(`Habilidad ${def.id}: rango máximo inválido.`);
    if (def.effects.length === 0) err(`Habilidad ${def.id}: no declara efectos.`);
    if (def.roleNames) {
      for (const roleId of ROLE_IDS) {
        if (!def.roleNames[roleId]?.trim()) err(`Habilidad ${def.id}: falta el nombre para el rol ${roleId}.`);
      }
      const names = ROLE_IDS.map((roleId) => def.roleNames?.[roleId]);
      if (new Set(names).size !== names.length) err(`Habilidad ${def.id}: los nombres por rol deben ser distintos.`);
    }
    if (def.kind === 'active') {
      if (def.hotbarSlot === null) {
        if (!def.hotkey) err(`Habilidad ${def.id}: activa sin ranura necesita una tecla especial.`);
      } else if (def.hotbarSlot < 0 || def.hotbarSlot > 4) {
        err(`Habilidad ${def.id}: las activas necesitan una ranura 0..4.`);
      }
      if (!(def.cooldownMs > 0) && !(def.manaCost && def.manaCost > 0) && !def.hotkey) {
        err(`Habilidad ${def.id}: las activas necesitan enfriamiento o maná.`);
      }
      if (def.cooldownByRank && def.cooldownByRank.length !== def.maxRank) {
        err(`Habilidad ${def.id}: cooldownByRank debe tener un valor por rango.`);
      }
      if (def.manaCostByRank && def.manaCostByRank.length !== def.maxRank) {
        err(`Habilidad ${def.id}: manaCostByRank debe tener un valor por rango.`);
      }
      if (!def.effects.some((e) => ACTIVE_EFFECT_KINDS.includes(e.kind) || !PASSIVE_EFFECT_KINDS.includes(e.kind))) {
        err(`Habilidad ${def.id}: activa sin efecto activo.`);
      }
    } else {
      if (def.hotbarSlot !== null) err(`Habilidad ${def.id}: las pasivas no ocupan ranura.`);
      if (!def.effects.every((e) => PASSIVE_EFFECT_KINDS.includes(e.kind))) {
        err(`Habilidad ${def.id}: pasiva con efecto no pasivo.`);
      }
    }
    for (const effect of def.effects) {
      if (effect.values.length < def.maxRank) err(`Habilidad ${def.id}: el efecto ${effect.kind} necesita un valor por rango.`);
      if (effect.values.some((v) => !Number.isFinite(v) || v <= 0)) err(`Habilidad ${def.id}: valores de ${effect.kind} inválidos.`);
      if (
        def.kind === 'active' &&
        (ACTIVE_EFFECT_KINDS.includes(effect.kind) || effect.kind === 'taunt' || effect.kind === 'summon')
      ) {
        if (!(effect.durationMs && effect.durationMs > 0)) err(`Habilidad ${def.id}: el efecto ${effect.kind} necesita duración.`);
      }
      if (effect.kind === 'revive' && effect.values.some((v) => v > 1)) {
        err(`Habilidad ${def.id}: revive no puede superar el 100 % de vida.`);
      }
      switch (def.target) {
        case 'direction':
          if (effect.kind === 'teleport' || effect.kind === 'precision') break;
          if (effect.kind !== 'special_attack' || !effect.pattern || !DIRECTION_PATTERNS.includes(effect.pattern)) {
            err(`Habilidad ${def.id}: target direction sólo admite ataques especiales direccionales o utilidades de dirección.`);
          }
          break;
        case 'party':
          if (
            !ACTIVE_EFFECT_KINDS.includes(effect.kind) &&
            !(effect.kind === 'special_attack' && effect.pattern && AREA_PATTERNS.includes(effect.pattern))
          ) {
            err(`Habilidad ${def.id}: los poderes de grupo sólo aplican buffs o un ataque en área (${effect.kind} no permitido).`);
          }
          break;
        case 'ally_downed':
          if (effect.kind !== 'revive') err(`Habilidad ${def.id}: ally_downed sólo admite revive.`);
          break;
        case 'self':
        default:
          if (effect.kind === 'revive') err(`Habilidad ${def.id}: revive requiere target ally_downed.`);
          if (effect.kind === 'special_attack') {
            if (!effect.pattern) err(`Habilidad ${def.id}: special_attack sin patrón.`);
            else if (!AREA_PATTERNS.includes(effect.pattern)) {
              err(`Habilidad ${def.id}: el patrón ${effect.pattern} necesita target direction.`);
            }
          }
          break;
      }
    }
    if (def.target !== 'self' && def.target !== 'direction' && def.target !== 'party' && def.target !== 'ally_downed') {
      err(`Habilidad ${def.id}: objetivo inválido.`);
    }
  }
  const passiveKindsByRole = new Map<string, string>();
  const activeKindsByRole = new Map<string, string>();
  const patternsByRole = new Map<string, string>();
  for (const roleId of ROLE_IDS) {
    const own = ROLE_SKILLS[roleId] ?? [];
    for (const def of own) {
      if (def.classId !== roleId) err(`Habilidad ${def.id}: está en la rama de ${roleId} pero declara clase ${def.classId}.`);
    }
    if (duplicates(own.map((s) => s.id)).length > 0) err(`Rama ${roleId}: ids de habilidad duplicados.`);
    const actives = own.filter((s) => s.kind === 'active');
    const coreActives = actives.filter((s) => s.hotbarSlot !== null);
    const utilityActives = actives.filter((s) => s.hotbarSlot === null && s.utility);
    const signatureActives = actives.filter((s) => s.hotbarSlot === null && !s.utility);
    const passives = own.filter((s) => s.kind === 'passive');
    if (coreActives.length !== 4) err(`Rol ${roleId}: debe tener exactamente 4 habilidades activas propias en la barra.`);
    if (signatureActives.length !== 1) err(`Rol ${roleId}: debe tener exactamente 1 habilidad insignia fuera de la barra.`);
    if (utilityActives.length !== 1) err(`Rol ${roleId}: debe tener exactamente 1 habilidad de utilidad de mazmorra.`);
    if (passives.length !== 2) err(`Rol ${roleId}: debe tener exactamente 2 habilidades pasivas.`);
    for (const skill of signatureActives) {
      if (!skill.hotkey) err(`Habilidad ${skill.id}: la activa insignia necesita tecla especial.`);
      if (skill.unlockLevel < 30) err(`Habilidad ${skill.id}: la activa insignia debe desbloquearse en nivel 30 o superior.`);
    }
    const tierCounts = [0, 0, 0];
    for (const skill of skillsForRole(roleId)) {
      if (skill.utility) continue;
      const tier =
        skill.unlockLevel <= 29 ? 0 : skill.unlockLevel <= 59 ? 1 : skill.unlockLevel <= 89 ? 2 : -1;
      if (tier < 0) {
        err(`Rol ${roleId}: ${skill.id} debe desbloquearse entre los niveles 1 y 89 (3 etapas).`);
      } else {
        tierCounts[tier] += 1;
      }
    }
    if (Math.max(...tierCounts) - Math.min(...tierCounts) > 1) {
      err(
        `Rol ${roleId}: las habilidades deben repartirse equitativamente entre las 3 etapas (${tierCounts.join('/')}).`,
      );
    }
    const ownSlots = coreActives.map((s) => s.hotbarSlot).sort((a, b) => (a ?? -1) - (b ?? -1));
    if (ownSlots.join(',') !== '1,2,3,4') err(`Rol ${roleId}: las activas propias deben ocupar las ranuras 1..4.`);
    const hotbar = skillsForRole(roleId).filter((s) => s.kind === 'active' && s.hotbarSlot !== null);
    const slots = new Set(hotbar.map((s) => s.hotbarSlot));
    if (hotbar.length !== 5 || slots.size !== 5 || [...slots].some((s) => s === null || s < 0 || s > 4)) {
      err(`Rol ${roleId}: la barra de acción debe tener 5 habilidades activas en ranuras 0..4.`);
    }
    for (const u of UNIVERSAL_SKILLS) {
      if (!skillsForRole(roleId).some((s) => s.id === u.id)) err(`Rol ${roleId}: le falta la habilidad universal ${u.id}.`);
    }
    // Cada rol debe tener al menos un poder que afecte a la party.
    if (!actives.some((s) => s.target === 'party')) err(`Rol ${roleId}: necesita al menos un poder de grupo (target party).`);
    // Las pasivas no se repiten entre roles: cada clase tiene su propio sello mecánico.
    for (const passive of passives) {
      for (const effect of passive.effects) {
        const owner = passiveKindsByRole.get(effect.kind);
        if (owner && owner !== roleId) {
          err(`Pasiva repetida: ${roleId} y ${owner} comparten el efecto pasivo ${effect.kind}.`);
        } else if (!owner) {
          passiveKindsByRole.set(effect.kind, roleId);
        }
      }
    }
    // Los efectos activos y patrones de ataque tampoco se repiten entre ramas:
    // cada clase mantiene una identidad mecánica propia.
    for (const active of actives) {
      for (const effect of active.effects) {
        if (ACTIVE_EFFECT_KINDS.includes(effect.kind)) {
          const owner = activeKindsByRole.get(effect.kind);
          if (owner && owner !== roleId) {
            err(`Efecto activo repetido: ${roleId} y ${owner} comparten ${effect.kind}.`);
          } else if (!owner) {
            activeKindsByRole.set(effect.kind, roleId);
          }
        }
        if (effect.kind === 'special_attack' && effect.pattern) {
          const owner = patternsByRole.get(effect.pattern);
          if (owner && owner !== roleId) {
            err(`Patrón repetido: ${roleId} y ${owner} comparten el patrón ${effect.pattern}.`);
          } else if (!owner) {
            patternsByRole.set(effect.pattern, roleId);
          }
        }
      }
    }
  }

  /* --------------------------------- Mapas --------------------------------- */
  for (const id of duplicates(MAP_IDS)) err(`Mapa duplicado: ${id}`);
  const npcIds = new Set<string>();
  const nodeIds = new Set<string>();
  for (const mapId of MAP_IDS) {
    const map = MAPS[mapId];
    if (map.id !== mapId) err(`Mapa ${mapId}: el campo id no coincide.`);
    if (map.tiles.length !== map.height) err(`Mapa ${mapId}: altura de tiles (${map.tiles.length}) ≠ ${map.height}.`);
    for (let y = 0; y < map.tiles.length; y++) {
      if (map.tiles[y].length !== map.width) err(`Mapa ${mapId}: fila ${y} mide ${map.tiles[y].length} ≠ ${map.width}.`);
      for (const ch of map.tiles[y]) {
        if (!TILE_BY_CHAR[ch]) err(`Mapa ${mapId}: tile desconocido "${ch}".`);
      }
    }
    if (!isWalkable(map, map.spawn.x, map.spawn.y)) err(`Mapa ${mapId}: spawn no transitable.`);
    if (map.channels < 1) err(`Mapa ${mapId}: canales inválidos.`);
    if (map.requiredLevel < 1 || map.requiredLevel > MAX_PLAYER_LEVEL) err(`Mapa ${mapId}: nivel requerido inválido.`);
    if (!MUSIC_TRACKS[map.music]) err(`Mapa ${mapId}: música desconocida ${map.music}.`);
    if (!REGIONS[map.region]) err(`Mapa ${mapId}: región desconocida ${map.region}.`);
    else if (!REGIONS[map.region].mapIds.includes(mapId)) err(`Mapa ${mapId}: no figura en su región ${map.region}.`);
    if (!THEMES[map.theme]) err(`Mapa ${mapId}: tema desconocido ${map.theme}.`);
    for (const exit of map.exits) {
      const dest = MAPS[exit.toMapId];
      if (!dest) {
        err(`Mapa ${mapId}: salida hacia mapa inexistente ${exit.toMapId}.`);
        continue;
      }
      if (tileAt(map, exit.x, exit.y) === null) err(`Mapa ${mapId}: salida fuera del mapa (${exit.x},${exit.y}).`);
      if (!isWalkable(dest, exit.toX, exit.toY)) err(`Mapa ${mapId}: llegada a ${dest.id} no transitable (${exit.toX},${exit.toY}).`);
      if (exit.requiredLevel < 1 || exit.requiredLevel > MAX_PLAYER_LEVEL) err(`Mapa ${mapId}: nivel de salida inválido.`);
    }
    for (const npc of map.npcs) {
      if (npcIds.has(npc.id)) err(`NPC duplicado: ${npc.id}`);
      npcIds.add(npc.id);
      if (tileAt(map, npc.x, npc.y) === null) err(`Mapa ${mapId}: NPC ${npc.id} fuera del mapa.`);
      else if (!TILE_BY_CHAR[tileAt(map, npc.x, npc.y)!].walkable) err(`Mapa ${mapId}: NPC ${npc.id} sobre tile no transitable.`);
    }
    for (const node of map.nodes) {
      if (nodeIds.has(node.id)) err(`Arbusto duplicado: ${node.id}`);
      nodeIds.add(node.id);
      const tile = tileAt(map, node.x, node.y);
      if (tile === null || !TILE_BY_CHAR[tile].walkable) err(`Mapa ${mapId}: arbusto ${node.id} en casilla no transitable.`);
    }
    for (const entry of map.encounterTable) {
      if (!SPECIES_LIST.some((s) => s.id === entry.speciesId)) err(`Mapa ${mapId}: especie de encuentro desconocida ${entry.speciesId}.`);
      if (!(entry.weight > 0) || entry.minLevel > entry.maxLevel || entry.minLevel < 1) {
        err(`Mapa ${mapId}: encuentro inválido para ${entry.speciesId}.`);
      }
    }
    if (map.encounterTable.length > 0) {
      if (map.maxWild < 1) err(`Mapa ${mapId}: sin cupo de salvajes.`);
      if (getWildSpawnPoints(map).length === 0) err(`Mapa ${mapId}: sin puntos de aparición en hierba alta.`);
      if (!(map.spawnIntervalMs > 0) || !(map.wildTtlMs > 0)) err(`Mapa ${mapId}: tiempos de salvajes inválidos.`);
    }
    if (map.instanceOnly && map.exits.length > 0) err(`Mapa instanciado ${mapId}: no debe tener salidas al mundo abierto.`);
  }

  /* -------------------------------- Misiones -------------------------------- */
  for (const id of duplicates(ALL_QUESTS.map((q) => q.id))) err(`Misión duplicada: ${id}`);
  for (const quest of ALL_QUESTS) {
    if (!MAPS[quest.mapId]) err(`Misión ${quest.id}: mapa desconocido ${quest.mapId}.`);
    if (!['hunt', 'capture', 'gather'].includes(quest.kind)) err(`Misión ${quest.id}: tipo inválido.`);
    if (!(quest.targetCount > 0)) err(`Misión ${quest.id}: objetivo inválido.`);
    if (quest.requiredLevel < 1 || quest.requiredLevel > MAX_PLAYER_LEVEL) err(`Misión ${quest.id}: nivel inválido.`);
    if (quest.rewardMoney < 0 || quest.rewardBalls < 0 || quest.rewardPlayerXp < 0 || quest.rewardXp < 0) {
      err(`Misión ${quest.id}: recompensas negativas.`);
    }
    if (quest.trialRole) {
      if (!ROLE_IDS.includes(quest.trialRole)) err(`Misión ${quest.id}: rol de prueba desconocido.`);
      if (!quest.rewardRoleWeapon) err(`Misión ${quest.id}: una prueba de rol debe entregar el arma del rol.`);
      if (quest.requiredLevel < 3) err(`Misión ${quest.id}: la prueba de rol es de nivel 3 o superior.`);
      if (MAPS[quest.mapId]?.instanceOnly) err(`Misión ${quest.id}: no puede progresar en un mapa instanciado.`);
    } else if (quest.rewardRoleWeapon) {
      err(`Misión ${quest.id}: sólo las pruebas de rol entregan el arma del rol.`);
    }
  }
  for (const roleId of ROLE_IDS) {
    const trials = ALL_QUESTS.filter((q) => q.trialRole === roleId);
    if (trials.length !== 1) err(`Rol ${roleId}: debe tener exactamente una prueba de rol.`);
  }

  /* --------------------------------- Música --------------------------------- */
  if (!MUSIC_TRACKS.menu) err('Música: falta el tema del menú.');
  for (const [id, track] of Object.entries(MUSIC_TRACKS)) {
    if (!track || track.id !== id) err(`Música ${id}: id incoherente.`);
    if (!track?.ogg) err(`Música ${id}: falta archivo OGG.`);
    if (!(track?.durationSec > 0)) err(`Música ${id}: duración inválida.`);
  }
  for (const id of duplicates(Object.values(MUSIC_TRACKS).map((t) => t.ogg))) err(`Archivo de música duplicado: ${id}`);

  /* -------------------------- Regiones y temas -------------------------- */
  for (const region of Object.values(REGIONS)) {
    if (!THEMES[region.themeId]) err(`Región ${region.id}: tema desconocido ${region.themeId}.`);
    for (const mapId of region.mapIds) {
      if (!MAPS[mapId]) err(`Región ${region.id}: mapa inexistente ${mapId}.`);
      else if (MAPS[mapId].region !== region.id) err(`Región ${region.id}: el mapa ${mapId} pertenece a otra región.`);
    }
    for (const music of region.music) {
      if (!MUSIC_TRACKS[music]) err(`Región ${region.id}: música desconocida ${music}.`);
    }
    if (region.levelRange[0] > region.levelRange[1]) err(`Región ${region.id}: rango de niveles inválido.`);
    if (!region.difficulty) err(`Región ${region.id}: falta la dificultad de salvajes.`);
    else {
      if (!(region.difficulty.wildHpMultiplier > 0)) err(`Región ${region.id}: wildHpMultiplier inválido.`);
      if (!(region.difficulty.wildDamageMultiplier > 0)) err(`Región ${region.id}: wildDamageMultiplier inválido.`);
    }
  }
  for (const theme of Object.values(THEMES)) {
    if (!theme.tileset) err(`Tema ${theme.id}: falta tileset.`);
  }

  /* ------------------------------- Mazmorras ------------------------------- */
  for (const [id, def] of Object.entries(DUNGEONS)) {
    if (def.id !== id) err(`Mazmorra ${id}: id incoherente.`);
    const arena = MAPS[def.arenaMapId];
    if (!arena) {
      err(`Mazmorra ${id}: arena inexistente ${def.arenaMapId}.`);
    } else {
      if (!arena.instanceOnly) err(`Mazmorra ${id}: la arena ${def.arenaMapId} debe ser instanceOnly.`);
      if (!(def.altar.x >= 0 && def.altar.y >= 0 && def.altar.x < arena.width && def.altar.y < arena.height)) {
        err(`Mazmorra ${id}: altar fuera de la arena.`);
      } else {
        if (isWalkable(arena, def.altar.x, def.altar.y)) err(`Mazmorra ${id}: el altar debe estar en una casilla no transitable.`);
        if (tileAt(arena, def.altar.x, def.altar.y) !== 'K') err(`Mazmorra ${id}: el altar debe coincidir con un tile K (cristal).`);
      }
      for (const point of def.spawnPoints) {
        if (!isWalkable(arena, point.x, point.y)) err(`Mazmorra ${id}: punto de aparición (${point.x},${point.y}) no transitable.`);
      }
    }
    if (def.spawnPoints.length === 0) err(`Mazmorra ${id}: sin puntos de aparición.`);
    if (!(def.altar.maxHp > 0)) err(`Mazmorra ${id}: vida del altar inválida.`);
    if (def.minParty < 1) err(`Mazmorra ${id}: la party mínima debe ser al menos 1.`);
    if (def.maxParty < def.minParty || def.maxParty > 6) err(`Mazmorra ${id}: tamaño máximo de party inválido.`);
    if (def.challenges && def.challenges.length !== 3) err(`Mazmorra ${id}: debe declarar 3 pruebas por nivel.`);
    if (def.challenges) {
      for (const kind of def.challenges) {
        if (!['asedio', 'exploracion', 'sigilo', 'fuerza', 'traslacion', 'precision', 'salas'].includes(kind)) {
          err(`Mazmorra ${id}: prueba de nivel desconocida ${kind}.`);
        }
      }
    }
    if (def.minParty >= 6 && id !== 'santuario-abisal') {
      err(`Mazmorra ${id}: sólo la mazmorra más difícil (Santuario Abisal) puede exigir 6 héroes.`);
    }
    if (def.recommendedParty < def.minParty || def.recommendedParty > def.maxParty) {
      err(`Mazmorra ${id}: recommendedParty fuera de rango.`);
    }
    if (def.requiredLevel < 1 || def.requiredLevel > MAX_PLAYER_LEVEL) err(`Mazmorra ${id}: nivel requerido inválido.`);
    if (def.enemyLevel < 1 || def.enemyLevel > MAX_CREATURE_LEVEL) err(`Mazmorra ${id}: nivel de enemigos inválido.`);
    if (def.waves.length === 0) err(`Mazmorra ${id}: sin oleadas.`);
    for (const wave of def.waves) {
      if (wave.enemies.length === 0) err(`Mazmorra ${id}: oleada vacía.`);
      for (const enemy of wave.enemies) {
        if (!SPECIES_LIST.some((s) => s.id === enemy.speciesId)) err(`Mazmorra ${id}: enemigo desconocido ${enemy.speciesId}.`);
        if (!(enemy.count >= 1)) err(`Mazmorra ${id}: cantidad de enemigos inválida.`);
      }
    }
    if (!SPECIES_LIST.some((s) => s.id === def.boss.speciesId)) err(`Mazmorra ${id}: jefe desconocido ${def.boss.speciesId}.`);
    if (!def.boss.name || !(def.boss.level >= 1)) err(`Mazmorra ${id}: jefe inválido.`);
    if (!(def.startDelayMs >= 0) || !(def.waveDelayMs > 0) || !(def.timeLimitMs > 0)) err(`Mazmorra ${id}: tiempos inválidos.`);
    for (const key of ['xp', 'money', 'essences', 'animabolas'] as const) {
      if (def.rewards[key] < 0) err(`Mazmorra ${id}: recompensa ${key} negativa.`);
    }
    for (const key of ['money', 'animabolas', 'essences'] as const) {
      if (def.firstClearBonus[key] < 0) err(`Mazmorra ${id}: bonus de primer claro ${key} negativo.`);
    }
  }

  return errors;
}
