import { describe, expect, it } from 'vitest';
import {
  MAPS,
  MAX_TEAM_SIZE,
  MAX_WEAPON_LEVEL,
  MUSIC_TRACKS,
  QUESTS,
  ROLE_TRIAL_QUESTS,
  ROLE_IDS,
  ROLE_SKILLS,
  ROLES,
  SPECIES,
  SPECIES_LIST,
  TILE_BY_CHAR,
  TILE_LEGEND,
  UNIVERSAL_SKILLS,
  WEAPONS,
  WEAPON_IDS,
  ROLE_WEAPON_IDS,
  acceptQuest,
  claimQuest,
  collectForGatherQuest,
  progressCombatQuests,
  activeHotbarSkills,
  canLearnSkill,
  difficultyForMap,
  getMapList,
  getSkill,
  getUnlockedMaps,
  getWildSpawnPoints,
  isWalkable,
  learnSkill,
  maxHpWithSkills,
  mulberry32,
  nextChaseStep,
  nextUnlockHint,
  normalizeName,
  passiveTotals,
  playerMaxHp,
  playerXpToNext,
  rollFieldCapture,
  rollWeaponDamage,
  skillCooldownMs,
  skillCooldownWithPassives,
  skillEffectsText,
  specialAttackTargets,
  spentSkillPoints,
  statsFor,
  unlockNotices,
  unlocksAtLevel,
  validateContent,
  validateName,
  weaponTargetIds,
  wildAttackDamage,
  wildMaxHp,
  xpToNext,
  xpGainForCapture,
  xpGainForWin,
  exitAt,
  huntRewards,
  fieldCaptureChance,
  canCaptureWild,
  companionAttackDamage,
  companionHealAmount,
  companionShieldAmount,
  awardPlayerXp,
  awardXp,
  createCreature,
  visibleQuestsFor,
  type PlayerProfile,
  type QuestState,
  type WildSpawn,
  type SpeciesId,
  type TilePos,
} from '@game/shared';

describe('criaturas y compañeros', () => {
  it('incluye 7 criaturas originales con roles de ataque, curación y escudo', () => {
    expect(SPECIES_LIST).toHaveLength(7);
    expect(new Set(SPECIES_LIST.map((s) => s.id)).size).toBe(7);
    const roles = SPECIES_LIST.map((s) => s.role);
    expect(roles.filter((r) => r === 'attack').length).toBeGreaterThanOrEqual(3);
    expect(roles.filter((r) => r === 'heal').length).toBeGreaterThanOrEqual(2);
    expect(roles.filter((r) => r === 'shield').length).toBeGreaterThanOrEqual(1);
    for (const species of SPECIES_LIST) {
      expect(species.skill.name.length).toBeGreaterThan(2);
      expect(species.skill.description.length).toBeGreaterThan(10);
      expect(species.skill.cooldownMs).toBeGreaterThan(0);
      expect(species.skill.kind).toBe(species.role);
    }
  });

  it('calcula vida y ataque de salvajes crecientes con el nivel', () => {
    const lvl1 = statsFor('brasita', 1);
    const lvl5 = statsFor('brasita', 5);
    expect(lvl5.maxHp).toBeGreaterThan(lvl1.maxHp);
    expect(lvl5.atk).toBeGreaterThan(lvl1.atk);
    expect(statsFor('musgolin', 5).maxHp).toBeGreaterThan(statsFor('hojaverde', 2).maxHp);
    expect(statsFor('burbujin', 8).maxHp).toBeGreaterThan(statsFor('musgolin', 5).maxHp);
  });

  it('crea criaturas para equipo o mochila y las hace subir de nivel', () => {
    const starter = createCreature('c1', 'hojaverde', 5, { teamSlot: 0, caughtAt: 100 });
    expect(starter).toMatchObject({ speciesId: 'hojaverde', level: 5, xp: 0, teamSlot: 0, caughtAt: 100 });
    const needed = xpToNext(5);
    const result = awardXp(starter, needed + 3);
    expect(result.levelsGained).toEqual([6]);
    expect(starter.xp).toBe(3);
    expect(starter.level).toBe(6);
  });

  it('las habilidades escalan con el nivel y respetan el daño mínimo', () => {
    expect(companionAttackDamage('brasita', 5, () => 0)).toBeGreaterThan(0);
    expect(companionHealAmount('hojaverde', 5)).toBe(16); // 6 + 2 × nivel 5
    expect(companionShieldAmount('charquito', 5)).toBe(27); // 12 + 3 × nivel 5
  });
});

describe('progresión del personaje y desbloqueos', () => {
  it('sube de nivel al llegar a la XP necesaria y aumenta la vida máxima', () => {
    const profile = { level: 1, xp: 0, hp: 40, maxHp: 40, skillPoints: 1 };
    const result = awardPlayerXp(profile, playerXpToNext(1) + 5, 0);
    expect(result.levelsGained).toEqual([2]);
    expect(profile.level).toBe(2);
    expect(profile.maxHp).toBe(50);
    expect(profile.hp).toBe(50);
    expect(profile.skillPoints).toBe(2);
    expect(profile.xp).toBe(5);
  });

  it('desbloquea Bosque de Musgo en nivel 2 y Lago Espejo en nivel 3', () => {
    expect(getMapList().find((m) => m.id === 'bosque-de-musgo')!.requiredLevel).toBe(2);
    expect(getMapList().find((m) => m.id === 'lago-espejo')!.requiredLevel).toBe(3);
    expect(getUnlockedMaps(1).map((m) => m.id)).not.toContain('bosque-de-musgo');
    expect(getUnlockedMaps(2).map((m) => m.id)).toContain('bosque-de-musgo');
    expect(nextUnlockHint(1)).toContain('Bosque de Musgo');
  });

  it('reparte recompensas de caza y captura con monedas y esencias', () => {
    const win = huntRewards(3, false);
    const capture = huntRewards(3, true);
    expect(capture.playerXp).toBeGreaterThan(win.playerXp);
    expect(capture.companionXp).toBeGreaterThan(win.companionXp);
    expect(win.essences).toBe(1);
  });
});

describe('armas y combate de acción', () => {
  it('el arma de aprendiz es básica y las armas de rol son una por rol', () => {
    expect(WEAPON_IDS).toContain('basic');
    expect(WEAPON_IDS).toContain('staff');
    expect(ROLE_WEAPON_IDS).toHaveLength(7);
    expect(new Set(ROLE_WEAPON_IDS).size).toBe(7);
    expect(WEAPONS.basic.baseDamage).toBeLessThan(WEAPONS.sword.baseDamage);
    expect(WEAPONS.staff.pattern).toBe('line');
    for (const weaponId of WEAPON_IDS) {
      expect(WEAPONS[weaponId].cooldownMs).toBeGreaterThan(0);
      expect(WEAPONS[weaponId].range).toBeGreaterThanOrEqual(1);
    }
  });

  it('la espada golpea en arco y el cuchillo sólo a un paso', () => {
    const map = MAPS['villa-raiz'];
    const wilds: Array<WildSpawn & { id: string }> = [
      { id: 'f', speciesId: 'hojaverde', level: 1, x: 11, y: 10, hp: 10, maxHp: 10, aggro: false, dir: 'down' },
      { id: 's', speciesId: 'hojaverde', level: 1, x: 10, y: 9, hp: 10, maxHp: 10, aggro: false, dir: 'down' },
      { id: 'b', speciesId: 'hojaverde', level: 1, x: 12, y: 10, hp: 10, maxHp: 10, aggro: false, dir: 'down' },
    ];
    expect(weaponTargetIds('sword', { x: 10, y: 10 }, 'right', map, wilds)).toEqual(['f', 'b']);
    expect(weaponTargetIds('knife', { x: 10, y: 10 }, 'right', map, wilds)).toEqual(['f']);
  });

  it('arco y pistola golpean sólo al primer salvaje de la línea', () => {
    const map = MAPS['villa-raiz'];
    const wilds = [
      { id: 'a', speciesId: 'hojaverde', level: 1, x: 14, y: 10, hp: 10, maxHp: 10, aggro: false, dir: 'down' },
      { id: 'b', speciesId: 'hojaverde', level: 1, x: 18, y: 10, hp: 10, maxHp: 10, aggro: false, dir: 'down' },
    ] as Array<WildSpawn & { id: string }>;
    expect(weaponTargetIds('bow', { x: 10, y: 10 }, 'right', map, wilds)).toEqual(['a']);
    expect(weaponTargetIds('gun', { x: 10, y: 10 }, 'right', map, wilds)).toEqual(['a']);
  });

  it('los obstáculos bloquean los proyectiles', () => {
    const map = MAPS['villa-raiz'];
    const wilds = [
      { id: 'a', speciesId: 'hojaverde', level: 1, x: 13, y: 5, hp: 10, maxHp: 10, aggro: false, dir: 'down' },
    ] as Array<WildSpawn & { id: string }>;
    // (12,5) es pared de la casa: bloquea la línea.
    expect(weaponTargetIds('bow', { x: 10, y: 5 }, 'right', map, wilds)).toEqual([]);
    expect(weaponTargetIds('bow', { x: 10, y: 10 }, 'right', map, [])).toEqual([]);
  });

  it('la varita hace daño en área y las estrellas alcanzan hasta 3 objetivos', () => {
    const map = MAPS['villa-raiz'];
    const wilds = [
      { id: 'a', speciesId: 'hojaverde', level: 1, x: 14, y: 10, hp: 10, maxHp: 10, aggro: false, dir: 'down' },
      { id: 'b', speciesId: 'hojaverde', level: 1, x: 13, y: 10, hp: 10, maxHp: 10, aggro: false, dir: 'down' },
      { id: 'c', speciesId: 'hojaverde', level: 1, x: 14, y: 9, hp: 10, maxHp: 10, aggro: false, dir: 'down' },
      { id: 'd', speciesId: 'hojaverde', level: 1, x: 14, y: 11, hp: 10, maxHp: 10, aggro: false, dir: 'down' },
      { id: 'e', speciesId: 'hojaverde', level: 1, x: 15, y: 10, hp: 10, maxHp: 10, aggro: false, dir: 'down' },
    ] as Array<WildSpawn & { id: string }>;
    const splash = weaponTargetIds('wand', { x: 10, y: 10 }, 'right', map, wilds);
    expect(splash).toContain('b'); // impacto en (13,10)
    expect(splash).toContain('a'); // adyacente al impacto
    const cone = weaponTargetIds('stars', { x: 10, y: 10 }, 'right', map, wilds);
    expect(cone.length).toBeLessThanOrEqual(3);
  });

  it('la persecución BFS rodea el estanque en vez de quedarse atascada', () => {
    const map = MAPS['ruta-1'];
    const delta: Record<string, [number, number]> = {
      up: [0, -1],
      down: [0, 1],
      left: [-1, 0],
      right: [1, 0],
    };
    let pos = { x: 13, y: 10 };
    const target = { x: 19, y: 17 };
    const steps: string[] = [];
    for (let i = 0; i < 40; i++) {
      const step = nextChaseStep(map, pos, target, new Set());
      if (!step) break;
      steps.push(step);
      const [dx, dy] = delta[step];
      pos = { x: pos.x + dx, y: pos.y + dy };
      const ch = map.tiles[pos.y]?.[pos.x];
      expect(ch).not.toBe('w'); // nunca entra al agua
      if (Math.abs(pos.x - target.x) + Math.abs(pos.y - target.y) <= 1) break;
    }
    expect(steps.length).toBeGreaterThan(0);
    expect(Math.abs(pos.x - target.x) + Math.abs(pos.y - target.y)).toBeLessThanOrEqual(1);
  });

  it('el daño del arma escala con nivel de arma y de personaje', () => {
    const lvl1 = rollWeaponDamage('sword', 1, 1, () => 0.5);
    const lvl5 = rollWeaponDamage('sword', 5, 5, () => 0.5);
    expect(lvl5).toBeGreaterThan(lvl1);
  });

  it('la captura exige debilitar al salvaje (≤50 % HP) y mejora al bajar su vida', () => {
    expect(canCaptureWild(13, 24)).toBe(false);
    expect(canCaptureWild(12, 24)).toBe(true);
    expect(fieldCaptureChance(8, 24, 1, 1)).toBeGreaterThan(0.35);
    expect(fieldCaptureChance(2, 24, 1, 1)).toBeGreaterThan(fieldCaptureChance(8, 24, 1, 1));
    const roll = rollFieldCapture(12, 24, 1, 1, () => 0);
    expect(roll.success).toBe(true);
  });
});

describe('nombres, tokens y datos', () => {
  it('normaliza y valida nombres', () => {
    expect(normalizeName('  Ana   María ')).toBe('Ana María');
    expect(validateName('A').ok).toBe(false);
    expect(validateName('Ana').ok).toBe(true);
    expect(validateName('Ana<script>').ok).toBe(false);
  });

  it('todos los mapas son rectangulares y usan tiles del legend', () => {
    for (const map of getMapList()) {
      expect(map.tiles).toHaveLength(map.height);
      for (const row of map.tiles) {
        expect(row).toHaveLength(map.width);
        for (const ch of row) expect(TILE_BY_CHAR[ch]).toBeDefined();
      }
      expect(TILE_LEGEND.length).toBeGreaterThan(10);
    }
  });

  it('spawn, salidas, NPCs y nodos son coherentes en los mapas', () => {
    for (const map of getMapList()) {
      expect(isWalkable(map, map.spawn.x, map.spawn.y)).toBe(true);
      for (const exit of map.exits) {
        expect(MAPS[exit.toMapId]).toBeDefined();
        expect(isWalkable(MAPS[exit.toMapId], exit.toX, exit.toY)).toBe(true);
      }
      for (const npc of map.npcs) {
        expect(isWalkable(map, npc.x, npc.y)).toBe(false); // los NPCs ocupan casilla
      }
      for (const node of map.nodes) {
        expect(isWalkable(map, node.x, node.y)).toBe(false);
      }
    }
  });

  it('el pueblo tiene tablón, curandera, bazar, maestra y capitán', () => {
    const town = MAPS['villa-raiz'];
    const kinds = town.npcs.map((npc) => npc.kind);
    expect(kinds).toContain('board');
    expect(kinds).toContain('healer');
    expect(kinds).toContain('shop');
    expect(kinds).toContain('trainer');
    expect(kinds).toContain('dungeon');
  });

  it('los puntos de aparición son hierba alta y los mapas nuevos traen especies nuevas de mayor nivel', () => {
    for (const map of getMapList()) {
      for (const point of getWildSpawnPoints(map)) {
        expect(map.tiles[point.y][point.x]).toBe(',');
      }
    }
    const forest = MAPS['bosque-de-musgo'];
    expect(forest.encounterTable.some((e) => e.speciesId === 'musgolin')).toBe(true);
    const lake = MAPS['lago-espejo'];
    expect(lake.encounterTable.some((e) => e.speciesId === 'burbujin')).toBe(true);
  });

  it('hay 7 misiones normales con niveles 1, 2 y 3 y 7 pruebas de rol', () => {
    expect(QUESTS).toHaveLength(7);
    expect(QUESTS.filter((q) => q.requiredLevel === 1)).toHaveLength(3);
    expect(QUESTS.filter((q) => q.requiredLevel === 2)).toHaveLength(2);
    expect(QUESTS.filter((q) => q.requiredLevel === 3)).toHaveLength(2);
    expect(ROLE_TRIAL_QUESTS).toHaveLength(7);
    for (const trial of ROLE_TRIAL_QUESTS) {
      expect(trial.rewardRoleWeapon).toBe(true);
      expect(trial.requiredLevel).toBe(3);
    }
    expect(ROLE_TRIAL_QUESTS.map((q) => q.trialRole).sort()).toEqual([...ROLE_IDS].sort());
  });

  it('hay 10 pistas de música incluyendo el tema del registro y las de mazmorra', () => {
    expect(Object.keys(MUSIC_TRACKS)).toHaveLength(10);
    expect(MUSIC_TRACKS.menu).toBeDefined();
    for (const id of ['dungeon', 'cavern', 'abyss', 'sanctum', 'ruins'] as const) {
      expect(MUSIC_TRACKS[id]).toBeDefined();
    }
  });

  it('las mazmorras, arenas y zonas avanzadas usan música propia y variada', () => {
    const dungeonMusic = getMapList()
      .filter((map) => map.kind === 'dungeon' || map.kind === 'cave' || map.id === 'ruinas-ambar')
      .map((map) => map.music);
    expect(dungeonMusic).not.toContain('town');
    expect(dungeonMusic).not.toContain('lake');
    expect(new Set(dungeonMusic).size).toBeGreaterThanOrEqual(5);
    const arenaMusic = new Set(
      getMapList()
        .filter((map) => map.id.startsWith('arena-'))
        .map((map) => map.music),
    );
    expect(arenaMusic.size).toBeGreaterThanOrEqual(4);
  });
});

describe('contenido modular y validación', () => {
  it('el contenido registrado es coherente (roles, armas, habilidades, mazmorras, regiones)', () => {
    expect(validateContent()).toEqual([]);
    expect(getMapList()).toHaveLength(5); // 4 overworld + plaza-sitiada instanciada
    expect(SPECIES_LIST).toHaveLength(7);
    expect(QUESTS).toHaveLength(7);
    expect(Object.keys(MUSIC_TRACKS)).toHaveLength(10);
    expect(ROLE_IDS).toHaveLength(7);
    expect(ROLE_SKILLS['warrior']).toHaveLength(6);
    expect(getUnlockedMaps(1)).toHaveLength(2); // villa-raiz + ruta-1 (la plaza es instanciada)
    const arena = getMapList().find((m) => m.id === 'plaza-sitiada');
    expect(arena?.instanceOnly).toBe(true);
  });

  it('cada rol tiene 3 activas propias (1 personal + 2 de grupo) + 2 pasivas y 5 activas en la barra', () => {
    for (const roleId of ROLE_IDS) {
      const own = ROLE_SKILLS[roleId];
      expect(own).toHaveLength(6);
      const actives = own.filter((s) => s.kind === 'active');
      expect(actives).toHaveLength(4);
      expect(actives.map((s) => s.unlockLevel).sort()).toEqual([1, 2, 3, 5]);
      const partyPowers = actives.filter((s) => s.target === 'party');
      expect(partyPowers.length).toBeGreaterThanOrEqual(2);
      const passives = own.filter((s) => s.kind === 'passive');
      expect(passives).toHaveLength(2);
      const hotbar = activeHotbarSkills(roleId);
      expect(hotbar).toHaveLength(5);
      expect(hotbar[0]!.id).toBe('paso-veloz');
      for (const def of own) {
        expect(skillEffectsText(def, 1).length).toBeGreaterThan(5);
        expect(skillEffectsText(def, def.maxRank)).not.toBe(skillEffectsText(def, 1));
      }
    }
    const warrior = ROLES['warrior'];
    expect(warrior.combatRole).toBe('Tanque');
    expect(ROLES['cleric'].combatRole).toBe('Sanador');
    expect(ROLES['summoner'].weapon).toBe('stars');
    expect(ROLES['cleric'].weapon).toBe('staff');
  });

  it('cleric y summoner traen poderes de grupo de sanación/escudo y revive sólo existe en clérigo', () => {
    const clericIds = ROLE_SKILLS['cleric'].map((s) => s.id);
    expect(clericIds).toContain('bendicion');
    expect(clericIds).toContain('egida');
    expect(clericIds).toContain('resurreccion');
    const summonerIds = ROLE_SKILLS['summoner'].map((s) => s.id);
    expect(summonerIds).toContain('llamado-de-la-manada');
    expect(summonerIds).toContain('vinculo-salvaje');
    const reviveSkills = ROLE_IDS.flatMap((role) => ROLE_SKILLS[role]).filter((s) =>
      s.effects.some((e) => e.kind === 'revive'),
    );
    expect(reviveSkills.map((s) => s.classId)).toEqual(['cleric']);
    const tauntSkills = ROLE_IDS.flatMap((role) => ROLE_SKILLS[role]).filter((s) =>
      s.effects.some((e) => e.kind === 'taunt'),
    );
    expect(tauntSkills.map((s) => s.classId)).toEqual(['warrior']);
    const summonSkills = ROLE_IDS.flatMap((role) => ROLE_SKILLS[role]).filter((s) =>
      s.effects.some((e) => e.kind === 'summon'),
    );
    expect(summonSkills.map((s) => s.classId)).toEqual(['summoner']);
  });
});

describe('habilidades del héroe y puntos de habilidad', () => {
  type Learnable = {
    role: PlayerProfile['role'];
    level: number;
    skillPoints: number;
    skills: Record<string, number>;
    hp: number;
    maxHp: number;
  };
  function fresh(role: PlayerProfile['role'], level = 1): Learnable {
    return { role, level, skillPoints: level, skills: {}, hp: playerMaxHp(level), maxHp: playerMaxHp(level) };
  }

  it('aprender gasta 1 punto, respeta rol/nivel/rango y mejora el rango', () => {
    const assassin = fresh('assassin');
    expect(learnSkill(assassin, 'sombra')).toMatchObject({ ok: true, rank: 1, previousRank: 0 });
    expect(assassin.skills).toEqual({ sombra: 1 });
    expect(assassin.skillPoints).toBe(0);
    expect(canLearnSkill(assassin, 'bendicion')).toMatchObject({ ok: false, code: 'WRONG_CLASS' });

    const warrior = fresh('warrior', 2);
    expect(learnSkill(warrior, 'sombra')).toMatchObject({ ok: false, code: 'WRONG_CLASS' });
    expect(learnSkill(warrior, 'no-existe')).toMatchObject({ ok: false, code: 'UNKNOWN_SKILL' });
    expect(learnSkill(warrior, 'muro-de-escudos')).toMatchObject({ ok: false, code: 'LEVEL_TOO_LOW' });

    const war7 = fresh('warrior', 7);
    expect(learnSkill(war7, 'veterano')).toMatchObject({ ok: true, rank: 1 });
    expect(learnSkill(war7, 'veterano')).toMatchObject({ ok: true, rank: 2 });
    expect(learnSkill(war7, 'veterano')).toMatchObject({ ok: true, rank: 3 });
    expect(learnSkill(war7, 'veterano')).toMatchObject({ ok: false, code: 'MAX_RANK' });
    expect(spentSkillPoints(war7.skills)).toBe(3);
  });

  it('las pasivas aplican sus bonus: HP máximo, daño, enfriamiento, captura y curación', () => {
    const warrior: Learnable = { role: 'warrior', level: 10, skillPoints: 10, skills: {}, hp: 130, maxHp: 130 };
    expect(learnSkill(warrior, 'veterano')).toMatchObject({ ok: true, maxHpGain: 12 });
    expect(warrior.maxHp).toBe(142);
    expect(warrior.hp).toBe(142);
    expect(learnSkill(warrior, 'veterano')).toMatchObject({ ok: true, maxHpGain: 8 });
    expect(warrior.maxHp).toBe(150); // 130 base + 20 del rango 2
    expect(warrior.hp).toBe(150);
    expect(learnSkill(warrior, 'empuje')).toMatchObject({ ok: true });
    expect(maxHpWithSkills(warrior)).toBe(150);
    expect(passiveTotals(warrior)).toMatchObject({ maxHp: 20, weaponDamage: 0.08 });

    const assassin: Learnable = {
      role: 'assassin',
      level: 10,
      skillPoints: 0,
      skills: { 'filo-preciso': 2, 'reflejos-asesino': 1 },
      hp: 130,
      maxHp: 130,
    };
    const totals = passiveTotals(assassin);
    expect(totals.weaponDamage).toBeCloseTo(0.14);
    expect(totals.cooldownReduction).toBeCloseTo(0.1);
    const sombra = getSkill('sombra')!;
    expect(skillCooldownMs(sombra, 1)).toBe(7000);
    expect(skillCooldownMs(sombra, 3)).toBe(5000);
    expect(skillCooldownWithPassives(assassin, sombra, 1)).toBe(6300);

    const archer = { role: 'archer' as const, level: 10, skillPoints: 0, skills: { 'ojo-de-halcon': 2 } };
    expect(passiveTotals(archer).captureBonus).toBeCloseTo(0.08);
    const gunner = { role: 'gunslinger' as const, level: 10, skillPoints: 0, skills: { 'vendas-de-campo': 3 } };
    expect(passiveTotals(gunner).healingReceived).toBeCloseTo(0.35);
  });

  it('los patrones de ataque especial eligen objetivos correctamente', () => {
    const map = MAPS['villa-raiz'];
    const at = (id: string, x: number, y: number): WildSpawn & { id: string } => ({
      id,
      speciesId: 'hojaverde' as SpeciesId,
      level: 1,
      x,
      y,
      hp: 10,
      maxHp: 10,
      aggro: false,
      dir: 'down',
    });
    const line = [at('a', 10, 10), at('b', 12, 10), at('c', 14, 10), at('d', 16, 10), at('e', 18, 10)];
    expect(specialAttackTargets('line1', { x: 8, y: 10 }, 'right', map, line)).toEqual(['a']);
    expect(specialAttackTargets('line_pierce4', { x: 8, y: 10 }, 'right', map, line, 4)).toEqual(['a', 'b', 'c', 'd']);
    expect(specialAttackTargets('line_pierce4', { x: 8, y: 10 }, 'left', map, line)).toEqual([]);
    expect(specialAttackTargets('front1', { x: 9, y: 10 }, 'right', map, line)).toEqual(['a']);
    expect(specialAttackTargets('front1', { x: 8, y: 10 }, 'right', map, line)).toEqual([]);

    const cluster = [at('n', 11, 10), at('s', 9, 10), at('far', 12, 10), at('diag', 11, 11)];
    expect(specialAttackTargets('around1', { x: 10, y: 10 }, 'down', map, cluster).sort()).toEqual(['n', 's']);
    expect(specialAttackTargets('around2', { x: 10, y: 10 }, 'down', map, cluster).sort()).toEqual(['diag', 'far', 'n', 's']);

    const splash = [at('hit', 12, 10), at('adj', 12, 11), at('behind', 13, 10), at('adj2', 13, 11)];
    expect(specialAttackTargets('splash_line', { x: 8, y: 10 }, 'right', map, splash, 4)).toEqual(['hit', 'adj', 'behind']);
    expect(specialAttackTargets('splash_line', { x: 8, y: 10 }, 'right', map, splash, 1)).toEqual(['hit']);

    const cone = [at('c1', 9, 10), at('c2', 10, 9), at('c3', 11, 11), at('c4', 11, 10), at('c5', 12, 10)];
    const coneIds = specialAttackTargets('cone4', { x: 8, y: 10 }, 'right', map, cone, 4);
    expect(coneIds).toHaveLength(4);
    expect(coneIds[0]).toBe('c1');
    expect(coneIds).toContain('c4');
    expect(coneIds).not.toContain('c5');
  });
});

describe('dificultad regional y escalado de mazmorra', () => {
  it('la dificultad regional aumenta la vida y el daño de los salvajes sin alterar las estadísticas base', () => {
    expect(difficultyForMap('villa-raiz')).toEqual({ wildHpMultiplier: 1.75, wildDamageMultiplier: 1.15 });
    expect(difficultyForMap('ruta-1')).toEqual({ wildHpMultiplier: 1.75, wildDamageMultiplier: 1.15 });
    expect(statsFor('hojaverde', 2).maxHp).toBe(24);
    expect(wildMaxHp('hojaverde', 2)).toBe(24); // sin multiplicador: base intacta
    expect(wildMaxHp('hojaverde', 2, 1.75)).toBe(42);
    expect(wildMaxHp('musgolin', 5, 1.75)).toBe(75); // 43 × 1,75
    expect(wildMaxHp('burbujin', 8, 1.75)).toBe(91); // 52 × 1,75
    expect(wildMaxHp('hojaverde', 2, 0.0001)).toBe(1);
    const baseHit = wildAttackDamage('hojaverde', 2, 1, () => 0);
    const hardHit = wildAttackDamage('hojaverde', 2, 1, () => 0, 1.15);
    expect(baseHit).toBe(4);
    expect(hardHit).toBe(5);
    expect(hardHit).toBeGreaterThan(baseHit);
  });
});

describe('misiones remotas (diario)', () => {
  function questProfile(overrides: Partial<PlayerProfile> = {}): PlayerProfile {
    const quests: QuestState[] = [];
    return {
      id: 'p',
      name: 'Prueba',
      gender: 'female',
      appearance: 0,
      role: 'warrior',
      downed: false,
      weapon: 'sword',
      weaponLevel: 1,
      level: 1,
      xp: 0,
      hp: 40,
      maxHp: 40,
      animabolas: 12,
      potions: 0,
      returnMaps: 0,
      reviveItems: 0,
      mana: 999999,
      maxMana: 999999,
      money: 0,
      essences: 0,
      skillPoints: 1,
      skills: {},
      mapId: 'ruta-1',
      channel: 1,
      x: 5,
      y: 12,
      dir: 'right',
      team: [],
      box: [],
      quests,
      ...overrides,
    };
  }

  it('acepta y entrega misiones sin importar el mapa ni el tablón', () => {
    const profile = questProfile();
    expect(acceptQuest(profile, 'guardian-del-bosque')).toMatchObject({ ok: false, code: 'LEVEL_TOO_LOW' });
    expect(acceptQuest(profile, 'no-existe')).toMatchObject({ ok: false, code: 'UNKNOWN_QUEST' });
    expect(acceptQuest(profile, 'primer-vinculo')).toMatchObject({ ok: true });
    expect(acceptQuest(profile, 'primer-vinculo')).toMatchObject({ ok: false, code: 'QUEST_EXISTS' });
    expect(claimQuest(profile, 'primer-vinculo')).toMatchObject({ ok: false, code: 'QUEST_INCOMPLETE' });
    expect(claimQuest(profile, 'cazador-novato')).toMatchObject({ ok: false, code: 'QUEST_NOT_ACCEPTED' });

    const notices: string[] = [];
    progressCombatQuests(profile, 'ruta-1', true, notices);
    expect(profile.quests[0]).toMatchObject({ questId: 'primer-vinculo', progress: 1, status: 'ready' });
    expect(notices.join(' ')).toContain('diario');

    profile.xp = 90;
    const claimed = claimQuest(profile, 'primer-vinculo');
    expect(claimed.ok).toBe(true);
    expect(profile.money).toBe(60);
    expect(profile.animabolas).toBe(14);
    expect(profile.level).toBe(2);
    expect(profile.xp).toBe(10);
    expect(profile.maxHp).toBe(50);
    expect(profile.skillPoints).toBe(2); // 1 inicial + 1 por subir a nivel 2
    if (claimed.ok) expect(claimed.notices.join(' ')).toContain('punto de habilidad');
    expect(claimQuest(profile, 'primer-vinculo')).toMatchObject({ ok: false, code: 'QUEST_CLAIMED' });
  });

  it('las pruebas de rol se aceptan al nivel 3 y entregan el arma del rol', () => {
    const profile = questProfile({ role: 'cleric', weapon: 'basic' });
    const trial = ROLE_TRIAL_QUESTS.find((q) => q.trialRole === 'cleric')!;
    // De otro rol no se puede aceptar.
    expect(acceptQuest(questProfile({ role: 'warrior' }), trial.id)).toMatchObject({ ok: false, code: 'WRONG_ROLE' });
    // De nivel bajo tampoco.
    expect(acceptQuest(profile, trial.id)).toMatchObject({ ok: false, code: 'LEVEL_TOO_LOW' });

    const lvl3 = questProfile({ role: 'cleric', weapon: 'basic', level: 3 });
    expect(acceptQuest(lvl3, trial.id)).toMatchObject({ ok: true });
    expect(visibleQuestsFor(lvl3).some((q) => q.id === trial.id)).toBe(true);
    // Las pruebas no aceptadas no aparecen en el tablón/diario.
    expect(visibleQuestsFor(questProfile({ role: 'cleric' })).some((q) => q.id === trial.id)).toBe(false);
    expect(visibleQuestsFor(questProfile({ role: 'warrior' })).some((q) => q.id === trial.id)).toBe(false);

    for (let i = 0; i < 3; i++) progressCombatQuests(lvl3, 'bosque-de-musgo', false, []);
    expect(lvl3.quests[0]).toMatchObject({ status: 'ready', progress: 3 });
    expect(claimQuest(lvl3, trial.id)).toMatchObject({ ok: true });
    expect(lvl3.weapon).toBe('staff');
    expect(lvl3.weaponLevel).toBe(1);
    expect(lvl3.money).toBe(trial.rewardMoney);
    expect(lvl3.animabolas).toBe(12 + trial.rewardBalls);
    expect(lvl3.level).toBe(3); // 60 XP no alcanza para subir de nivel 3
    expect(lvl3.skillPoints).toBe(1);
  });

  it('el bonus de party multiplica la XP de misiones', () => {
    const profile = questProfile({ level: 2 });
    acceptQuest(profile, 'primer-vinculo');
    progressCombatQuests(profile, 'ruta-1', true, []);
    expect(claimQuest(profile, 'primer-vinculo', 1.2)).toMatchObject({ ok: true });
    // 20 XP × 1,2 = 24; nivel 1→2 necesita 100 XP: sigue en nivel 1 pero con la XP ajustada.
    expect(profile.xp).toBe(24);
  });

  it('recolectar avanza sólo la misión de recolección activa del mapa', () => {
    const profile = questProfile({ mapId: 'ruta-1' });
    const notices: string[] = [];
    expect(collectForGatherQuest(profile, 'ruta-1', notices)).toMatchObject({ ok: false, code: 'NO_GATHER' });
    acceptQuest(profile, 'cosecha-del-camino');
    for (let i = 1; i <= 5; i++) {
      const result = collectForGatherQuest(profile, 'ruta-1', notices);
      expect(result).toMatchObject({ ok: true, progress: i });
    }
    expect(profile.quests[0]).toMatchObject({ progress: 5, status: 'ready' });
    expect(notices.join(' ')).toContain('diario');
    expect(collectForGatherQuest(profile, 'ruta-1', notices)).toMatchObject({ ok: false, code: 'GATHER_READY' });
    expect(collectForGatherQuest(profile, 'lago-espejo', notices)).toMatchObject({ ok: false, code: 'NO_GATHER' });
  });
});
