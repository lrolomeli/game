import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CreatureInstance,
  Direction,
  Gender,
  MapId,
  PlayerProfile,
  RoleId,
  QuestState,
  QuestStatus,
  SpeciesId,
  WeaponId,
} from '@game/shared';

const SCHEMA_VERSION = 16;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  gender TEXT NOT NULL DEFAULT 'male',
  appearance INTEGER NOT NULL DEFAULT 0,
  role TEXT NOT NULL DEFAULT 'warrior',
  weapon TEXT NOT NULL DEFAULT 'basic',
  weapon_level INTEGER NOT NULL DEFAULT 1,
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  hp INTEGER NOT NULL DEFAULT 40,
  max_hp INTEGER NOT NULL DEFAULT 40,
  animabolas INTEGER NOT NULL DEFAULT 12,
  potions INTEGER NOT NULL DEFAULT 0,
  mana_potions INTEGER NOT NULL DEFAULT 0,
  return_maps INTEGER NOT NULL DEFAULT 0,
  revive_items INTEGER NOT NULL DEFAULT 1,
  mana INTEGER NOT NULL DEFAULT 50,
  max_mana INTEGER NOT NULL DEFAULT 50,
  money INTEGER NOT NULL DEFAULT 0,
  essences INTEGER NOT NULL DEFAULT 0,
  skill_points INTEGER NOT NULL DEFAULT 0,
  map_id TEXT NOT NULL,
  last_city TEXT NOT NULL DEFAULT 'villa-raiz',
  channel INTEGER NOT NULL DEFAULT 1,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  dir TEXT NOT NULL DEFAULT 'down',
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  pin_hash TEXT,
  pin_salt TEXT
);

CREATE TABLE IF NOT EXISTS creatures (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  species_id TEXT NOT NULL,
  name TEXT NOT NULL,
  level INTEGER NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  team_slot INTEGER CHECK (team_slot IS NULL OR (team_slot >= 0 AND team_slot <= 4)),
  fallen INTEGER NOT NULL DEFAULT 0,
  caught_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS quests (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  quest_id TEXT NOT NULL,
  status TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  accepted_at INTEGER NOT NULL,
  claimed_at INTEGER,
  PRIMARY KEY(player_id, quest_id)
);

CREATE TABLE IF NOT EXISTS player_skills (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL,
  rank INTEGER NOT NULL CHECK (rank >= 1),
  PRIMARY KEY(player_id, skill_id)
);

CREATE INDEX IF NOT EXISTS idx_creatures_player ON creatures(player_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_creatures_team_slot
  ON creatures(player_id, team_slot) WHERE team_slot IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_quests_player ON quests(player_id);
CREATE INDEX IF NOT EXISTS idx_skills_player ON player_skills(player_id);

CREATE TABLE IF NOT EXISTS player_dungeon_clears (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  dungeon_id TEXT NOT NULL,
  clears INTEGER NOT NULL DEFAULT 0,
  first_clear_at INTEGER,
  last_clear_at INTEGER,
  PRIMARY KEY(player_id, dungeon_id)
);

CREATE TABLE IF NOT EXISTS friends (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(player_id, friend_id)
);
CREATE INDEX IF NOT EXISTS idx_friends_player ON friends(player_id);

CREATE TABLE IF NOT EXISTS parties (
  id TEXT PRIMARY KEY,
  leader_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS party_members (
  player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_party_members_party ON party_members(party_id);
`;

interface PlayerRow {
  id: string;
  name: string;
  gender: string;
  appearance: number;
  role: string;
  weapon: string;
  weapon_level: number;
  level: number;
  xp: number;
  hp: number;
  max_hp: number;
  animabolas: number;
  potions: number;
  mana_potions: number;
  return_maps: number;
  revive_items: number;
  mana: number;
  max_mana: number;
  money: number;
  essences: number;
  skill_points: number;
  map_id: string;
  last_city: string;
  channel: number;
  x: number;
  y: number;
  dir: string;
}

interface CreatureRow {
  id: string;
  species_id: string;
  name: string;
  level: number;
  xp: number;
  team_slot: number | null;
  fallen: number;
  caught_at: number;
}

interface QuestRow {
  quest_id: string;
  status: string;
  progress: number;
}

interface SkillRow {
  skill_id: string;
  rank: number;
}

interface V1PlayerRow {
  id: string;
  name: string;
  money: number;
  map_id: string;
  channel: number;
  x: number;
  y: number;
  dir: string;
  appearance: number;
  created_at: number;
  last_seen: number;
}

interface V1CreatureRow {
  id: string;
  player_id: string;
  species_id: string;
  name: string;
  level: number;
  xp: number;
  slot: number;
  caught_at: number;
}

interface V1QuestRow {
  player_id: string;
  quest_id: string;
  status: string;
  progress: number;
  accepted_at: number;
  claimed_at: number | null;
}

/**
 * Persistencia SQLite. `saveProfile` guarda una instantánea completa del
 * jugador (perfil + equipo/mochila + misiones) dentro de una transacción atómica.
 * La versión 2 sustituye el combate por turnos por personaje con nivel, arma,
 * animabolas y equipo de 3 + mochila.
 */
export class GameDatabase {
  private readonly db: DatabaseSync;

  constructor(filePath: string) {
    if (filePath !== ':memory:') mkdirSync(dirname(filePath), { recursive: true });
    this.db = new DatabaseSync(filePath);
    if (filePath !== ':memory:') this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initialize();
  }

  private tableColumns(table: string): string[] {
    const rows = this.db.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{ name: string }>;
    return rows.map((row) => row.name);
  }

  private initialize(): void {
    const columns = this.tableColumns('players');
    if (columns.length === 0) {
      // Base de datos nueva.
      this.db.exec(SCHEMA);
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      return;
    }
    // v1 no tenía columna `weapon`; v2 no tenía `skill_points`; v3 no tenía `role`; v4 no tenía claves.
    if (!columns.includes('weapon')) this.migrateV1ToV3();
    else if (!columns.includes('skill_points')) this.migrateV2ToV3();
    if (!this.tableColumns('players').includes('role')) this.migrateV3ToV4();
    if (!this.tableColumns('players').includes('pin_hash')) this.migrateV4ToV5();
    if (!this.tableColumns('players').includes('potions')) this.migrateV5ToV6();
    if (this.skillsTableHasRankLimit()) this.migrateV6ToV7();
    if (!this.tableColumns('players').includes('return_maps')) this.migrateV8ToV9();
    if (!this.tableColumns('players').includes('mana')) this.migrateV9ToV10();
    if (!this.tableColumns('players').includes('last_city')) this.migrateV10ToV11();
    if (!this.tableColumns('players').includes('revive_items')) this.migrateV11ToV12();
    if (this.needsWeaponRemap()) this.migrateV12ToV13();
    if (!this.tableColumns('players').includes('mana_potions')) this.migrateV14ToV15();
    this.db.exec(SCHEMA);
    this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
  }

  /** Migra v14 → v15: inventario de pociones de maná. */
  private migrateV14ToV15(): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec('ALTER TABLE players ADD COLUMN mana_potions INTEGER NOT NULL DEFAULT 0;');
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  private needsWeaponRemap(): boolean {
    const row = this.db
      .prepare(
        "SELECT 1 AS hit FROM players WHERE (weapon IN ('stars', 'totem') AND role = 'summoner') OR (weapon = 'knife' AND role = 'assassin') LIMIT 1",
      )
      .get() as { hit?: number } | undefined;
    return Boolean(row);
  }

  /** Migra v12 → v14: el Asesino hereda las estrellas arrojadizas y el Invocador pasa al grimorio. */
  private migrateV12ToV13(): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec("UPDATE players SET weapon = 'grimoire' WHERE weapon IN ('stars', 'totem') AND role = 'summoner';");
      this.db.exec("UPDATE players SET weapon = 'stars' WHERE weapon = 'knife' AND role = 'assassin';");
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  /** Migra v11 → v12: equipo de 5 criaturas, estado caído y objetos de revivir. */
  private migrateV11ToV12(): void {
    this.db.exec('PRAGMA foreign_keys = OFF;');
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec('DROP INDEX IF EXISTS idx_creatures_player;');
      this.db.exec('DROP INDEX IF EXISTS idx_creatures_team_slot;');
      this.db.exec('ALTER TABLE players ADD COLUMN revive_items INTEGER NOT NULL DEFAULT 1;');
      this.db.exec('ALTER TABLE creatures RENAME TO creatures_old;');
      this.db.exec(`
        CREATE TABLE creatures (
          id TEXT PRIMARY KEY,
          player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
          species_id TEXT NOT NULL,
          name TEXT NOT NULL,
          level INTEGER NOT NULL,
          xp INTEGER NOT NULL DEFAULT 0,
          team_slot INTEGER CHECK (team_slot IS NULL OR (team_slot >= 0 AND team_slot <= 4)),
          fallen INTEGER NOT NULL DEFAULT 0,
          caught_at INTEGER NOT NULL
        );
      `);
      this.db.exec(`
        INSERT INTO creatures (id, player_id, species_id, name, level, xp, team_slot, fallen, caught_at)
        SELECT id, player_id, species_id, name, level, xp, team_slot, 0, caught_at FROM creatures_old;
      `);
      this.db.exec('DROP TABLE creatures_old;');
      this.db.exec('CREATE INDEX IF NOT EXISTS idx_creatures_player ON creatures(player_id);');
      this.db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_creatures_team_slot
        ON creatures(player_id, team_slot) WHERE team_slot IS NOT NULL;`);
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    } finally {
      this.db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  /** Migra v10 → v11: última ciudad visitada para reaparecer al morir. */
  private migrateV10ToV11(): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec("ALTER TABLE players ADD COLUMN last_city TEXT NOT NULL DEFAULT 'villa-raiz';");
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  /** Migra v9 → v10: maná actual/máximo (por ahora ilimitado para todos). */
  private migrateV9ToV10(): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec('ALTER TABLE players ADD COLUMN mana INTEGER NOT NULL DEFAULT 999999;');
      this.db.exec('ALTER TABLE players ADD COLUMN max_mana INTEGER NOT NULL DEFAULT 999999;');
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  /** Migra v8 → v9: mapas de regreso a Villa Raíz sin tocar partidas existentes. */
  private migrateV8ToV9(): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec('ALTER TABLE players ADD COLUMN return_maps INTEGER NOT NULL DEFAULT 0;');
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  private skillsTableHasRankLimit(): boolean {
    const row = this.db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'player_skills'")
      .get() as unknown as { sql?: string } | undefined;
    return Boolean(row?.sql && /rank\s*<=\s*3/i.test(row.sql));
  }

  /** Migra v6 → v7: quita el límite de rango 3 de player_skills conservando todo el progreso. */
  private migrateV6ToV7(): void {
    this.db.exec('PRAGMA foreign_keys = OFF;');
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec('ALTER TABLE player_skills RENAME TO player_skills_old;');
      this.db.exec(`
        CREATE TABLE player_skills (
          player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
          skill_id TEXT NOT NULL,
          rank INTEGER NOT NULL CHECK (rank >= 1),
          PRIMARY KEY(player_id, skill_id)
        );
      `);
      this.db.exec('INSERT INTO player_skills (player_id, skill_id, rank) SELECT player_id, skill_id, rank FROM player_skills_old;');
      this.db.exec('DROP TABLE player_skills_old;');
      this.db.exec('CREATE INDEX IF NOT EXISTS idx_skills_player ON player_skills(player_id);');
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    } finally {
      this.db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  /** Migra v5 → v6: inventario de pociones (no toca ninguna partida existente). */
  private migrateV5ToV6(): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec('ALTER TABLE players ADD COLUMN potions INTEGER NOT NULL DEFAULT 0;');
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  /** Migra v4 → v5: clave de acceso opcional (los personajes antiguos la fijan al entrar por primera vez). */
  private migrateV4ToV5(): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec('ALTER TABLE players ADD COLUMN pin_hash TEXT;');
      this.db.exec('ALTER TABLE players ADD COLUMN pin_salt TEXT;');
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  /** Migra v3 → v4: rol (derivado del arma), reespecialización y tabla de clears de mazmorra. */
  private migrateV3ToV4(): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec("ALTER TABLE players ADD COLUMN role TEXT NOT NULL DEFAULT 'warrior';");
      this.db.exec(`UPDATE players SET role = CASE weapon
        WHEN 'knife' THEN 'assassin'
        WHEN 'wand' THEN 'sorcerer'
        WHEN 'bow' THEN 'archer'
        WHEN 'gun' THEN 'gunslinger'
        WHEN 'stars' THEN 'summoner'
        WHEN 'staff' THEN 'cleric'
        WHEN 'sword' THEN 'warrior'
        ELSE 'warrior' END;`);
      // Reespecialización completa: los puntos vuelven a ser iguales al nivel.
      this.db.exec('UPDATE players SET skill_points = level;');
      this.db.exec('DELETE FROM player_skills;');
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS player_dungeon_clears (
          player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
          dungeon_id TEXT NOT NULL,
          clears INTEGER NOT NULL DEFAULT 0,
          first_clear_at INTEGER,
          last_clear_at INTEGER,
          PRIMARY KEY(player_id, dungeon_id)
        );
      `);
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  /** Migra v2 → v3: puntos de habilidad (uno por nivel) y tabla player_skills. */
  private migrateV2ToV3(): void {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec('ALTER TABLE players ADD COLUMN skill_points INTEGER NOT NULL DEFAULT 0;');
      this.db.exec('UPDATE players SET skill_points = level;');
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS player_skills (
          player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
          skill_id TEXT NOT NULL,
          rank INTEGER NOT NULL CHECK (rank >= 1 AND rank <= 3),
          PRIMARY KEY(player_id, skill_id)
        );
      `);
      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  /** Migra una base de datos del MVP anterior (v1) directamente a v3 conservando jugadores, criaturas y misiones. */
  private migrateV1ToV3(): void {
    const players = this.db.prepare('SELECT * FROM players').all() as unknown as V1PlayerRow[];
    const creatures = this.db.prepare('SELECT * FROM creatures').all() as unknown as V1CreatureRow[];
    const quests = this.db.prepare('SELECT * FROM quests').all() as unknown as V1QuestRow[];

    this.db.exec('PRAGMA foreign_keys = OFF;');
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db.exec('DROP TABLE IF EXISTS quests; DROP TABLE IF EXISTS creatures; DROP TABLE IF EXISTS players;');
      this.db.exec(SCHEMA);

      const insertPlayer = this.db.prepare(
        `INSERT INTO players
          (id, name, gender, appearance, weapon, weapon_level, level, xp, hp, max_hp, animabolas, money, essences, skill_points, map_id, channel, x, y, dir, created_at, last_seen)
         VALUES (?, ?, 'male', ?, 'sword', 1, 1, 0, 40, 40, 12, ?, 0, 1, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const p of players) {
        insertPlayer.run(
          p.id,
          p.name,
          p.appearance ?? 0,
          p.money ?? 0,
          p.map_id,
          p.channel ?? 1,
          p.x,
          p.y,
          p.dir ?? 'down',
          p.created_at ?? Date.now(),
          p.last_seen ?? Date.now(),
        );
      }

      const insertCreature = this.db.prepare(
        `INSERT INTO creatures (id, player_id, species_id, name, level, xp, team_slot, caught_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const sorted = [...creatures].sort((a, b) => a.slot - b.slot);
      for (const c of sorted) {
        insertCreature.run(
          c.id,
          c.player_id,
          c.species_id,
          c.name,
          c.level,
          c.xp ?? 0,
          c.slot >= 0 && c.slot < 3 ? c.slot : null,
          c.caught_at ?? Date.now(),
        );
      }

      const insertQuest = this.db.prepare(
        `INSERT INTO quests (player_id, quest_id, status, progress, accepted_at, claimed_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      for (const q of quests) {
        insertQuest.run(q.player_id, q.quest_id, q.status, q.progress, q.accepted_at ?? Date.now(), q.claimed_at ?? null);
      }

      this.db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    } finally {
      this.db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  close(): void {
    this.db.close();
  }

  getPlayer(id: string): PlayerProfile | null {
    const row = this.db.prepare('SELECT * FROM players WHERE id = ?').get(id) as unknown as PlayerRow | undefined;
    if (!row) return null;

    const creatureRows = this.db
      .prepare('SELECT * FROM creatures WHERE player_id = ? ORDER BY caught_at ASC, id ASC')
      .all(id) as unknown as CreatureRow[];
    const questRows = this.db.prepare('SELECT * FROM quests WHERE player_id = ?').all(id) as unknown as QuestRow[];
    const skillRows = this.db
      .prepare('SELECT skill_id, rank FROM player_skills WHERE player_id = ?')
      .all(id) as unknown as SkillRow[];
    const skills: Record<string, number> = {};
    for (const row of skillRows) skills[row.skill_id] = row.rank;

    const creatures: CreatureInstance[] = creatureRows.map((c) => ({
      id: c.id,
      speciesId: c.species_id as SpeciesId,
      name: c.name,
      level: c.level,
      xp: c.xp,
      teamSlot: c.team_slot,
      caughtAt: c.caught_at,
      fallen: c.fallen === 1,
    }));
    const team = creatures.filter((c) => c.teamSlot !== null).sort((a, b) => (a.teamSlot ?? 0) - (b.teamSlot ?? 0));
    const box = creatures.filter((c) => c.teamSlot === null);
    const quests: QuestState[] = questRows.map((q) => ({
      questId: q.quest_id,
      status: q.status as QuestStatus,
      progress: q.progress,
    }));

    return {
      id: row.id,
      name: row.name,
      gender: row.gender as Gender,
      appearance: row.appearance,
      role: row.role as RoleId,
      downed: false,
      weapon: row.weapon as WeaponId,
      weaponLevel: row.weapon_level,
      level: row.level,
      xp: row.xp,
      hp: row.hp,
      maxHp: row.max_hp,
      animabolas: row.animabolas,
      potions: row.potions ?? 0,
      manaPotions: row.mana_potions ?? 0,
      returnMaps: row.return_maps ?? 0,
      reviveItems: row.revive_items ?? 0,
      mana: row.mana ?? 50,
      maxMana: row.max_mana ?? 50,
      money: row.money,
      essences: row.essences,
      skillPoints: row.skill_points,
      skills,
      mapId: row.map_id as MapId,
      lastCity: (row.last_city ?? 'villa-raiz') as MapId,
      channel: row.channel,
      x: row.x,
      y: row.y,
      dir: row.dir as Direction,
      team,
      box,
      quests,
    };
  }

  /** Devuelve la clave cifrada del personaje, o null si aún no tiene. */
  getPlayerPin(playerId: string): { hash: string; salt: string } | null {
    const row = this.db.prepare('SELECT pin_hash, pin_salt FROM players WHERE id = ?').get(playerId) as unknown as
      | { pin_hash: string | null; pin_salt: string | null }
      | undefined;
    if (!row || !row.pin_hash || !row.pin_salt) return null;
    return { hash: row.pin_hash, salt: row.pin_salt };
  }

  /** Guarda la clave cifrada del personaje (scrypt + sal). */
  setPlayerPin(playerId: string, hash: string, salt: string): void {
    this.db.prepare('UPDATE players SET pin_hash = ?, pin_salt = ? WHERE id = ?').run(hash, salt, playerId);
  }

  getPlayerIdByName(name: string): string | null {
    const row = this.db.prepare('SELECT id FROM players WHERE name = ? COLLATE NOCASE').get(name) as unknown as
      | { id: string }
      | undefined;
    return row?.id ?? null;
  }

  saveProfile(profile: PlayerProfile, now: number = Date.now()): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO players
            (id, name, gender, appearance, role, weapon, weapon_level, level, xp, hp, max_hp, animabolas, potions, mana_potions, return_maps, revive_items, mana, max_mana, money, essences, skill_points, map_id, last_city, channel, x, y, dir, created_at, last_seen)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             gender = excluded.gender,
             appearance = excluded.appearance,
             role = excluded.role,
             weapon = excluded.weapon,
             weapon_level = excluded.weapon_level,
             level = excluded.level,
             xp = excluded.xp,
             hp = excluded.hp,
             max_hp = excluded.max_hp,
             animabolas = excluded.animabolas,
             potions = excluded.potions,
             mana_potions = excluded.mana_potions,
             return_maps = excluded.return_maps,
             revive_items = excluded.revive_items,
             mana = excluded.mana,
             max_mana = excluded.max_mana,
             money = excluded.money,
             essences = excluded.essences,
             skill_points = excluded.skill_points,
             map_id = excluded.map_id,
             last_city = excluded.last_city,
             channel = excluded.channel,
             x = excluded.x,
             y = excluded.y,
             dir = excluded.dir,
             last_seen = excluded.last_seen`,
        )
        .run(
          profile.id,
          profile.name,
          profile.gender,
          profile.appearance,
          profile.role,
          profile.weapon,
          profile.weaponLevel,
          profile.level,
          profile.xp,
          profile.hp,
          profile.maxHp,
          profile.animabolas,
          profile.potions,
          profile.manaPotions ?? 0,
          profile.returnMaps,
          profile.reviveItems,
          profile.mana,
          profile.maxMana,
          profile.money,
          profile.essences,
          profile.skillPoints,
          profile.mapId,
          profile.lastCity ?? 'villa-raiz',
          profile.channel,
          profile.x,
          profile.y,
          profile.dir,
          now,
          now,
        );

      // Libera las ranuras primero para evitar conflictos al reasignar equipo.
      this.db.prepare('UPDATE creatures SET team_slot = NULL WHERE player_id = ? AND team_slot IS NOT NULL').run(profile.id);
      const upsertCreature = this.db.prepare(
        `INSERT INTO creatures (id, player_id, species_id, name, level, xp, team_slot, fallen, caught_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           species_id = excluded.species_id,
           name = excluded.name,
           level = excluded.level,
           xp = excluded.xp,
           team_slot = excluded.team_slot,
           fallen = excluded.fallen`,
      );
      for (const c of [...profile.team, ...profile.box]) {
        upsertCreature.run(
          c.id,
          profile.id,
          c.speciesId,
          c.name,
          c.level,
          c.xp,
          c.teamSlot,
          c.fallen ? 1 : 0,
          c.caughtAt,
        );
      }

      const upsertQuest = this.db.prepare(
        `INSERT INTO quests (player_id, quest_id, status, progress, accepted_at, claimed_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(player_id, quest_id) DO UPDATE SET
           status = excluded.status,
           progress = excluded.progress,
           claimed_at = COALESCE(quests.claimed_at, excluded.claimed_at)`,
      );
      for (const q of profile.quests) {
        upsertQuest.run(profile.id, q.questId, q.status, q.progress, now, q.status === 'claimed' ? now : null);
      }

      // Las habilidades aprendidas nunca se pierden: se reescribe el mapa completo.
      this.db.prepare('DELETE FROM player_skills WHERE player_id = ?').run(profile.id);
      const insertSkill = this.db.prepare('INSERT INTO player_skills (player_id, skill_id, rank) VALUES (?, ?, ?)');
      for (const [skillId, rank] of Object.entries(profile.skills)) {
        const clean = Math.max(1, Math.floor(rank || 0));
        if (rank >= 1) insertSkill.run(profile.id, skillId, clean);
      }

      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /** Registra un claro de mazmorra y devuelve si era el primero y el total acumulado. */
  recordDungeonClear(
    playerId: string,
    dungeonId: string,
    now: number = Date.now(),
  ): { firstClear: boolean; clears: number } {
    const row = this.db
      .prepare('SELECT clears FROM player_dungeon_clears WHERE player_id = ? AND dungeon_id = ?')
      .get(playerId, dungeonId) as unknown as { clears: number } | undefined;
    const firstClear = !row;
    this.db
      .prepare(
        `INSERT INTO player_dungeon_clears (player_id, dungeon_id, clears, first_clear_at, last_clear_at)
         VALUES (?, ?, 1, ?, ?)
         ON CONFLICT(player_id, dungeon_id) DO UPDATE SET
           clears = player_dungeon_clears.clears + 1,
           last_clear_at = excluded.last_clear_at`,
      )
      .run(playerId, dungeonId, firstClear ? now : null, now);
    return { firstClear, clears: (row?.clears ?? 0) + 1 };
  }

  getDungeonClears(playerId: string): Record<string, number> {
    const rows = this.db
      .prepare('SELECT dungeon_id, clears FROM player_dungeon_clears WHERE player_id = ?')
      .all(playerId) as unknown as Array<{ dungeon_id: string; clears: number }>;
    const result: Record<string, number> = {};
    for (const row of rows) result[row.dungeon_id] = row.clears;
    return result;
  }

  /** Carga las partys persistentes (sobreviven a reinicios y desconexiones). */
  getParties(): Array<{ id: string; leaderId: string; memberIds: string[] }> {
    const rows = this.db
      .prepare('SELECT id, leader_id FROM parties ORDER BY created_at, id')
      .all() as unknown as Array<{ id: string; leader_id: string }>;
    const memberStmt = this.db.prepare(
      'SELECT player_id FROM party_members WHERE party_id = ? ORDER BY joined_at, player_id',
    );
    const result: Array<{ id: string; leaderId: string; memberIds: string[] }> = [];
    for (const row of rows) {
      const memberRows = memberStmt.all(row.id) as unknown as Array<{ player_id: string }>;
      const memberIds = memberRows.map((m) => m.player_id);
      if (memberIds.length === 0) continue;
      const leaderId = memberIds.includes(row.leader_id) ? row.leader_id : memberIds[0]!;
      result.push({ id: row.id, leaderId, memberIds });
    }
    return result;
  }

  saveParty(party: { id: string; leaderId: string; memberIds: string[] }, now: number = Date.now()): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO parties (id, leader_id, created_at) VALUES (?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET leader_id = excluded.leader_id`,
        )
        .run(party.id, party.leaderId, now);
      this.db.prepare('DELETE FROM party_members WHERE party_id = ?').run(party.id);
      const removeOther = this.db.prepare('DELETE FROM party_members WHERE player_id = ?');
      const insert = this.db.prepare(
        'INSERT INTO party_members (player_id, party_id, joined_at) VALUES (?, ?, ?)',
      );
      for (const playerId of party.memberIds) {
        removeOther.run(playerId);
        insert.run(playerId, party.id, now);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  deleteParty(partyId: string): void {
    this.db.prepare('DELETE FROM parties WHERE id = ?').run(partyId);
  }

  /** Añade una amistad mutua (dos filas) sin duplicar. */
  addFriend(playerId: string, friendId: string, now: number = Date.now()): void {
    if (playerId === friendId) return;
    const stmt = this.db.prepare(
      'INSERT OR IGNORE INTO friends (player_id, friend_id, created_at) VALUES (?, ?, ?)',
    );
    stmt.run(playerId, friendId, now);
    stmt.run(friendId, playerId, now);
  }

  /** Elimina la amistad en ambos sentidos. */
  removeFriend(playerId: string, friendId: string): void {
    this.db
      .prepare(
        'DELETE FROM friends WHERE (player_id = ? AND friend_id = ?) OR (player_id = ? AND friend_id = ?)',
      )
      .run(playerId, friendId, friendId, playerId);
  }

  areFriends(playerId: string, friendId: string): boolean {
    const row = this.db
      .prepare('SELECT 1 AS ok FROM friends WHERE player_id = ? AND friend_id = ?')
      .get(playerId, friendId) as unknown as { ok: number } | undefined;
    return Boolean(row);
  }

  getFriendSummaries(playerId: string): Array<{
    id: string;
    name: string;
    level: number;
    role: string;
    mapId: string;
    channel: number;
    lastSeen: number;
  }> {
    const rows = this.db
      .prepare(
        `SELECT p.id, p.name, p.level, p.role, p.map_id, p.channel, p.last_seen
         FROM friends f
         JOIN players p ON p.id = f.friend_id
         WHERE f.player_id = ?
         ORDER BY p.name COLLATE NOCASE ASC`,
      )
      .all(playerId) as unknown as Array<{
      id: string;
      name: string;
      level: number;
      role: string;
  map_id: string;
  last_city: string;
  channel: number;
      last_seen: number;
    }>;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      level: row.level,
      role: row.role,
      mapId: row.map_id,
      channel: row.channel,
      lastSeen: row.last_seen,
    }));
  }

  deletePlayer(id: string): void {
    this.db.prepare('DELETE FROM players WHERE id = ?').run(id);
  }
}
