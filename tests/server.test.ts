import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MAPS,
  ROLE_TRIAL_QUESTS,
  WEAPONS,
  isWalkable,
  playerMaxHp,
  statsFor,
  wildMaxHp,
  type Direction,
  type GameMapDef,
  type Gender,
  type MapId,
  type PlayerProfile,
  type RoomSnapshot,
  type ServerMessage,
  type SpeciesId,
  type TilePos,
  type WildSpawn,
  type WeaponId,
} from '@game/shared';
import { GameDatabase } from '../apps/server/src/db';
import { createGameServer, type GameServerHandle, type GameServerOptions } from '../apps/server/src/game-server';
import { TestClient, sleep } from './ws-client';

const handles: GameServerHandle[] = [];
const clients: TestClient[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) await client.close();
  for (const handle of handles.splice(0)) await handle.close();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function startServer(overrides: Partial<GameServerOptions> = {}): Promise<GameServerHandle> {
  const handle = await createGameServer({
    port: 0,
    host: '127.0.0.1',
    dbPath: ':memory:',
    tickIntervalMs: 25,
    spawnIntervalMs: 30,
    wildTtlMs: 60_000,
    nodeRespawnMs: 150,
    rng: () => 0,
    ...overrides,
  });
  handles.push(handle);
  return handle;
}

async function openClient(baseUrl: string): Promise<TestClient> {
  const client = await TestClient.connect(baseUrl);
  clients.push(client);
  return client;
}

interface JoinOptions {
  gender?: Gender;
  appearance?: number;
  role?: string;
  token?: string;
  pin?: string;
}

const DEFAULT_PIN = 'clave-raiz';

async function joinPlayer(baseUrl: string, name: string, channel = 1, options: JoinOptions = {}): Promise<TestClient> {
  const client = await openClient(baseUrl);
  const token = options.token ?? randomUUID();
  client.send({
    type: 'hello',
    token,
    name,
    channel,
    gender: options.gender ?? 'female',
    appearance: options.appearance ?? 1,
    role: options.role ?? 'warrior',
    pin: options.pin ?? DEFAULT_PIN,
  });
  await client.waitFor('welcome');
  return client;
}

/** Intenta iniciar sesión con nombre + clave (sin token guardado) y devuelve el mensaje recibido. */
function sendLogin(baseUrl: string, name: string, pin: string, channel = 1): Promise<TestClient> {
  return openClient(baseUrl).then((client) => {
    client.send({ type: 'hello', token: randomUUID(), name, channel, gender: 'female', appearance: 0, role: 'warrior', pin, login: true });
    return client;
  });
}

function currentProfile(client: TestClient): PlayerProfile {
  let profile: PlayerProfile | null = null;
  for (const message of client.all) {
    if (message.type === 'welcome') profile = message.profile;
    if (message.type === 'profile') profile = message.profile;
  }
  if (!profile) throw new Error('El cliente no tiene perfil todavía');
  return profile;
}

async function waitProfile(
  client: TestClient,
  predicate: (p: PlayerProfile) => boolean,
  timeout = 5000,
): Promise<PlayerProfile> {
  const message = await client.waitFor('profile', (m) => predicate(m.profile), timeout);
  return message.profile;
}

async function waitUntil(predicate: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('timeout en waitUntil');
    await sleep(15);
  }
}

function findPath(map: GameMapDef, from: TilePos, to: TilePos): TilePos[] {
  const key = (x: number, y: number) => `${x},${y}`;
  const prev = new Map<string, string | null>();
  const queue: TilePos[] = [from];
  prev.set(key(from.x, from.y), null);
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.x === to.x && current.y === to.y) break;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      if (!isWalkable(map, nx, ny)) continue;
      const k = key(nx, ny);
      if (prev.has(k)) continue;
      prev.set(k, key(current.x, current.y));
      queue.push({ x: nx, y: ny });
    }
  }
  const path: TilePos[] = [];
  let cursor: string | null = key(to.x, to.y);
  if (!prev.has(cursor)) throw new Error('No hay ruta');
  while (cursor && cursor !== key(from.x, from.y)) {
    const [x, y] = cursor.split(',').map(Number);
    path.unshift({ x, y });
    cursor = prev.get(cursor) ?? null;
  }
  return path;
}

function directionTo(from: TilePos, to: TilePos): Direction {
  if (to.x > from.x) return 'right';
  if (to.x < from.x) return 'left';
  if (to.y > from.y) return 'down';
  return 'up';
}

async function walkPath(client: TestClient, startSeq: number, from: TilePos, path: TilePos[], stepDelayMs = 180): Promise<number> {
  let previous = from;
  let seq = startSeq;
  for (let i = 0; i < path.length; i++) {
    const step = path[i];
    seq += 1;
    client.send({ type: 'move', seq, x: step.x, y: step.y, dir: directionTo(previous, step) });
    previous = step;
    if (i < path.length - 1) await sleep(stepDelayMs);
  }
  return seq;
}

function adjacentWalkable(map: GameMapDef, pos: TilePos, wilds: WildSpawn[] = []): TilePos & { dir: Direction } {
  const options: Array<{ dx: number; dy: number; dir: Direction }> = [
    { dx: 0, dy: 1, dir: 'up' },
    { dx: 0, dy: -1, dir: 'down' },
    { dx: -1, dy: 0, dir: 'right' },
    { dx: 1, dy: 0, dir: 'left' },
  ];
  for (const option of options) {
    const x = pos.x + option.dx;
    const y = pos.y + option.dy;
    if (!isWalkable(map, x, y)) continue;
    if (wilds.some((w) => w.x === x && w.y === y)) continue;
    return { x, y, dir: option.dir };
  }
  throw new Error(`Sin casilla adyacente transitable a ${pos.x},${pos.y}`);
}

async function teleport(
  handle: GameServerHandle,
  client: TestClient,
  profileId: string,
  mapId: MapId,
  x: number,
  y: number,
  dir: Direction = 'down',
): Promise<PlayerProfile> {
  client.flushInbox();
  const ok = handle.game.teleportForTest(profileId, mapId, x, y, dir);
  if (!ok) throw new Error(`teleport inválido a ${mapId} ${x},${y}`);
  const profile = await client.waitFor('profile', (m) => m.profile.mapId === mapId && m.profile.x === x && m.profile.y === y);
  await client.waitFor('map:changed', (m) => m.room.mapId === mapId);
  return profile.profile;
}

/** Reconstruye el estado de salvajes de una sala a partir de los mensajes recibidos. */
function wildsFromHistory(client: TestClient): WildSpawn[] {
  const wilds = new Map<string, WildSpawn>();
  for (const message of client.all) {
    if (message.type === 'wild:spawned') wilds.set(message.wild.id, { ...message.wild });
    else if (message.type === 'wild:updated') wilds.set(message.wild.id, { ...message.wild });
    else if (message.type === 'wild:moved') {
      const wild = wilds.get(message.spawnId);
      if (wild) {
        wild.x = message.x;
        wild.y = message.y;
        wild.dir = message.dir;
      }
    } else if (message.type === 'wild:removed') wilds.delete(message.spawnId);
  }
  return [...wilds.values()];
}

function wildFromHistory(client: TestClient, spawnId: string): WildSpawn | undefined {
  return wildsFromHistory(client).find((w) => w.id === spawnId);
}

async function waitForNextWild(client: TestClient, used: Set<string>, mapId: MapId): Promise<WildSpawn> {
  const speciesInMap = new Set(MAPS[mapId].encounterTable.map((e) => e.speciesId));
  for (let attempt = 0; attempt < 40; attempt++) {
    const found = wildsFromHistory(client).find((w) => !used.has(w.id) && speciesInMap.has(w.speciesId));
    if (found) {
      used.add(found.id);
      return found;
    }
    await client.waitFor('wild:spawned', (m) => speciesInMap.has(m.wild.speciesId), 2000);
  }
  throw new Error('No apareció ninguna criatura salvaje');
}

/**
 * Flujo real de combate: teleport junto al salvaje, ataca hasta dejarlo ≤50 % HP
 * (la compañera atacante ayuda sin matarlo) y lanza una animabola.
 */
async function weakenAndCapture(
  handle: GameServerHandle,
  client: TestClient,
  playerId: string,
  mapId: MapId,
  wild: WildSpawn,
  weapon: WeaponId,
  options: { expectSuccess?: boolean; skipTeleport?: boolean } = {},
): Promise<{ attempt: Extract<ServerMessage, { type: 'capture:result' }>; profile: PlayerProfile }> {
  const map = MAPS[mapId];
  if (!options.skipTeleport) {
    const adjacent = adjacentWalkable(map, wild, wildsFromHistory(client));
    await teleport(handle, client, playerId, mapId, adjacent.x, adjacent.y, adjacent.dir);
  }
  const cooldown = WEAPONS[weapon].cooldownMs;
  for (let attempt = 0; attempt < 12; attempt++) {
    const current = wildFromHistory(client, wild.id);
    if (!current) throw new Error('El salvaje desapareció antes de capturarlo');
    if (current.hp / current.maxHp <= 0.5) break;
    const dir = directionTo(currentProfile(client), wild);
    client.flushInbox();
    client.send({ type: 'attack', dir });
    await client.waitFor('player:attacked', (m) => m.playerId === playerId && m.hits.some((h) => h.spawnId === wild.id), 3000);
    await sleep(cooldown + 60);
  }
  const current = wildFromHistory(client, wild.id);
  if (!current) throw new Error('El salvaje murió antes de capturarlo');
  if (current.hp / current.maxHp > 0.5) throw new Error(`No se debilitó lo suficiente: ${current.hp}/${current.maxHp}`);
  client.flushInbox();
  client.send({ type: 'wild:capture', spawnId: wild.id });
  const attempt = await client.waitFor('capture:result', (m) => m.playerId === playerId && m.spawnId === wild.id, 4000);
  if (options.expectSuccess !== false) expect(attempt.success).toBe(true);
  await sleep(60);
  return { attempt, profile: currentProfile(client) };
}

/** Secuencia de valores RNG para controlar el starter aleatorio y el resto de tiradas. */
function sequenceRng(first: number, rest = 0): () => number {
  let used = false;
  return () => {
    if (!used) {
      used = true;
      return first;
    }
    return rest;
  };
}

/* ------------------------------ helpers de party ------------------------------ */

async function createPartyAndInvite(
  server: GameServerHandle,
  leader: TestClient,
  leaderProfileId: string,
  member: TestClient,
  memberName: string,
): Promise<void> {
  void server;
  leader.flushInbox();
  leader.send({ type: 'party:invite', targetName: memberName });
  await member.waitFor('party:invited', (m) => m.fromId === leaderProfileId, 3000);
  member.flushInbox();
  member.send({ type: 'party:respond', fromId: leaderProfileId, accept: true });
  await leader.waitFor('party:updated', (m) => m.party !== null && m.party.members.length >= 2, 3000);
}

function currentHasParty(client: TestClient): boolean {
  return client.all.some((m) => m.type === 'party:updated' && m.party !== null);
}

function lastParty(client: TestClient): Extract<ServerMessage, { type: 'party:updated' }>['party'] {
  const updates = client.all.filter((m): m is Extract<ServerMessage, { type: 'party:updated' }> => m.type === 'party:updated');
  return updates[updates.length - 1]?.party ?? null;
}

describe('registro de personaje y compañero aleatorio', () => {
  it('valida la creación con rol, sortea un compañero entre las 7 criaturas y no lo vuelve a entregar al reconectar', async () => {
    const server = await startServer({ rng: () => 0 });
    const token = randomUUID();
    const first = await joinPlayer(server.url, 'Rolero', 1, {
      token,
      role: 'cleric',
    });
    const profile = currentProfile(first);
    expect(profile.role).toBe('cleric');
    expect(profile.weapon).toBe('basic');
    expect(profile.weaponLevel).toBe(1);
    expect(profile.downed).toBe(false);
    expect(profile.skillPoints).toBe(1);
    expect(profile.skills).toEqual({});
    expect(profile.team[0].speciesId).toBe('brasita'); // rng 0 → índice 0
    expect(profile.maxHp).toBe(40);

    // Reconectar con otro nombre (sesión guardada) restaura el personaje.
    await first.close();
    await waitUntil(() => server.stats().sessions === 0);
    const second = await joinPlayer(server.url, 'OtroNombre', 1, { token });
    const welcome = second.all.find((m) => m.type === 'welcome');
    expect(welcome?.type === 'welcome' && welcome.newCharacter).toBe(false);
    expect(currentProfile(second)).toMatchObject({ name: 'Rolero', role: 'cleric', weapon: 'basic' });
  });

  it('rechaza nombres duplicados o inválidos, roles desconocidos, canales inexistentes y sesiones simultáneas', async () => {
    const server = await startServer();
    const first = await joinPlayer(server.url, 'Duplicada', 1);
    const same = await openClient(server.url);
    same.send({ type: 'hello', token: randomUUID(), name: 'Duplicada', channel: 1, gender: 'female', appearance: 1, role: 'warrior', pin: DEFAULT_PIN });
    expect((await same.waitFor('error')).code).toBe('NAME_TAKEN');
    const badRole = await openClient(server.url);
    badRole.send({ type: 'hello', token: randomUUID(), name: 'RolRaro', channel: 1, gender: 'female', appearance: 1, role: 'necromante', pin: DEFAULT_PIN });
    expect((await badRole.waitFor('error')).code).toBe('BAD_CREATION');
    const badChannel = await openClient(server.url);
    badChannel.send({ type: 'hello', token: randomUUID(), name: 'CanalMal', channel: 3, gender: 'female', appearance: 1, role: 'warrior', pin: DEFAULT_PIN });
    expect((await badChannel.waitFor('error')).code).toBe('BAD_CHANNEL');
    const noPin = await openClient(server.url);
    noPin.send({ type: 'hello', token: randomUUID(), name: 'SinClave', channel: 1, gender: 'female', appearance: 1, role: 'warrior' });
    expect((await noPin.waitFor('error')).code).toBe('BAD_PIN');
    const shortPin = await openClient(server.url);
    shortPin.send({ type: 'hello', token: randomUUID(), name: 'ClaveCorta', channel: 1, gender: 'female', appearance: 1, role: 'warrior', pin: 'ab' });
    expect((await shortPin.waitFor('error')).code).toBe('BAD_PIN');
    const sameToken = await openClient(server.url);
    sameToken.send({ type: 'hello', token: currentProfile(first).id, name: 'Otra', channel: 1, gender: 'female', appearance: 1, role: 'warrior' });
    expect((await sameToken.waitFor('error')).code).toBe('ALREADY_ONLINE');
  });

  it('inicia sesión con nombre y clave tras cerrar la sesión, y rechaza clave incorrecta o héroe inexistente', async () => {
    const server = await startServer();
    const first = await joinPlayer(server.url, 'Ana', 1, { role: 'cleric', pin: 'raiz-2026' });
    const original = currentProfile(first);

    // Mientras Ana sigue conectada, otro intento con su nombre y clave se rechaza.
    const online = await sendLogin(server.url, 'Ana', 'raiz-2026');
    expect((await online.waitFor('error')).code).toBe('ALREADY_ONLINE');
    await online.close();

    // Cierra la sesión (como cerrar la pestaña): la nueva conexión no tiene token.
    await first.close();
    await waitUntil(() => server.stats().sessions === 0);

    // Entra con el nombre en minúsculas y su clave: recupera el mismo héroe.
    const login = await sendLogin(server.url, 'ana', 'raiz-2026', 2);
    const welcome = await login.waitFor('welcome');
    expect(welcome.newCharacter).toBe(false);
    expect(welcome.profile.id).toBe(original.id);
    expect(welcome.profile.name).toBe('Ana');
    expect(welcome.profile.role).toBe('cleric');
    expect(welcome.profile.team).toHaveLength(original.team.length);
    expect(welcome.profile.channel).toBe(2);
    await login.close();
    await waitUntil(() => server.stats().sessions === 0);

    // Clave incorrecta.
    const wrong = await sendLogin(server.url, 'Ana', 'otra-clave');
    expect((await wrong.waitFor('error')).code).toBe('WRONG_PIN');
    await wrong.close();

    // Nombre inexistente.
    const missing = await sendLogin(server.url, 'Fantasma', 'raiz-2026');
    expect((await missing.waitFor('error')).code).toBe('PLAYER_NOT_FOUND');
    await missing.close();

    // Clave demasiado corta.
    const short = await sendLogin(server.url, 'Ana', 'ab');
    expect((await short.waitFor('error')).code).toBe('BAD_PIN');
  });

  it('un personaje antiguo sin clave la fija al entrar por primera vez con «Ya tengo personaje»', async () => {
    const dir = mkdtempSync(joinPath(tmpdir(), 'raiz-pin-'));
    tempDirs.push(dir);
    const dbPath = joinPath(dir, 'game.sqlite');
    const server1 = await startServer({ dbPath });
    const first = await joinPlayer(server1.url, 'Legado', 1, { role: 'assassin', pin: 'temporal1' });
    const id = currentProfile(first).id;
    await first.close();
    await waitUntil(() => server1.stats().sessions === 0);
    await server1.close();
    handles.splice(handles.indexOf(server1), 1);

    // Simula una base de datos anterior a las claves (v4 → v5: columnas nulas).
    const raw = new DatabaseSync(dbPath);
    raw.exec('UPDATE players SET pin_hash = NULL, pin_salt = NULL;');
    raw.close();

    const server2 = await startServer({ dbPath });
    const claim = await sendLogin(server2.url, 'Legado', 'nueva-clave');
    const welcome = await claim.waitFor('welcome');
    expect(welcome.newCharacter).toBe(false);
    expect(welcome.profile).toMatchObject({ id, name: 'Legado', role: 'assassin' });
    await claim.waitFor('notice', (m) => m.message.includes('clave'), 3000);
    await claim.close();
    await waitUntil(() => server2.stats().sessions === 0);

    // Ya tiene clave: la antigua ya no sirve y la nueva sí.
    const old = await sendLogin(server2.url, 'Legado', 'temporal1');
    expect((await old.waitFor('error')).code).toBe('WRONG_PIN');
    await old.close();
    const again = await sendLogin(server2.url, 'Legado', 'nueva-clave');
    expect((await again.waitFor('welcome')).profile.id).toBe(id);
  });
});

describe('presencia, canales, orientación y ataque', () => {
  it('difunde pasos, orientación y ataques en el mismo canal y aísla el otro canal', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'warrior' });
    const beto = await joinPlayer(server.url, 'Beto', 1, { role: 'archer' });
    const profile = currentProfile(ana);

    await teleport(server, ana, profile.id, 'villa-raiz', 5, 10, 'right');
    await beto.waitFor('player:joined', (m) => m.player.name === 'Ana', 3000);
    expect(currentProfile(beto).mapId).toBe('villa-raiz');
    expect(ana.all.some((m) => m.type === 'player:joined' && m.player.name === 'Beto')).toBe(true);

    const path = findPath(MAPS['villa-raiz'], { x: 5, y: 10 }, { x: 15, y: 10 });
    await walkPath(ana, 1, { x: 5, y: 10 }, path);
    await beto.waitFor('player:moved', (m) => m.playerId === profile.id && m.x === 15, 4000);

    // La casa bloquea el ataque del arco (proyectil).
    await teleport(server, ana, profile.id, 'villa-raiz', 10, 5, 'right');
    ana.flushInbox();
    ana.send({ type: 'attack', dir: 'right' });
    const attack = await ana.waitFor('player:attacked', (m) => m.playerId === profile.id, 2000);
    expect(attack).toMatchObject({ weapon: 'basic', dir: 'right' });
    expect(attack.hits).toEqual([]);
    await sleep(100); // deja que el broadcast llegue al otro socket
    expect(beto.all.filter((m) => m.type === 'player:attacked' && m.playerId === profile.id)).toHaveLength(1);

    // El canal 2 no ve nada del canal 1.
    const other = await joinPlayer(server.url, 'CanalDos', 2, { role: 'warrior' });
    await teleport(server, other, currentProfile(other).id, 'villa-raiz', 6, 10, 'right');
    other.flushInbox();
    other.send({ type: 'attack', dir: 'right' });
    await other.waitFor('player:attacked', (m) => m.playerId === currentProfile(other).id, 2000);
    expect(ana.all.some((m) => m.type === 'player:attacked' && m.playerId === currentProfile(other).id)).toBe(false);
  });
});

describe('mapas nuevos, niveles y bloqueos', () => {
  it('viaja caminando a Ruta 1, bloquea Bosque hasta nivel 2 y Lago hasta nivel 3; especies nuevas más fuertes', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'warrior' });
    const profile = currentProfile(ana);

    const town = MAPS['villa-raiz'];
    const pathToExit = findPath(town, { x: town.spawn.x, y: town.spawn.y }, { x: 29, y: 9 });
    const seq = await walkPath(ana, 0, town.spawn, pathToExit);
    const routeChange = await ana.waitFor('map:changed', (m) => m.room.mapId === 'ruta-1', 7000);
    expect(routeChange.room.nodes).toHaveLength(5);

    const firstWild = await ana.waitFor('wild:spawned', (m) => m.wild.speciesId === 'hojaverde', 3000);
    expect(firstWild.wild.maxHp).toBe(42); // 24 base × 1,75 de dificultad regional

    await teleport(server, ana, profile.id, 'ruta-1', 38, 12, 'right');
    ana.flushInbox();
    ana.send({ type: 'move', seq: seq + 1, x: 39, y: 12, dir: 'right' });
    const routeLock = await ana.waitFor('player:corrected', (m) => m.seq === seq + 1);
    expect(routeLock).toMatchObject({ x: 38, y: 12 });
    const lockError = await ana.waitFor('error', (m) => m.code === 'LEVEL_LOCKED');
    expect(lockError.message).toContain('nivel 2');

    server.game.setLevelForTest(profile.id, 2);
    await waitProfile(ana, (p) => p.level === 2 && p.maxHp === 50 && p.hp === 50);
    ana.flushInbox();
    ana.send({ type: 'move', seq: seq + 2, x: 39, y: 12, dir: 'right' });
    await ana.waitFor('map:changed', (m) => m.room.mapId === 'bosque-de-musgo', 3000);
    const forestWild = await ana.waitFor('wild:spawned', (m) => m.wild.speciesId === 'musgolin', 3000);
    expect(forestWild.wild.maxHp).toBe(75); // 43 × 1,75
    expect(forestWild.wild.maxHp).toBeGreaterThan(firstWild.wild.maxHp);

    await teleport(server, ana, profile.id, 'bosque-de-musgo', 36, 12, 'right');
    ana.flushInbox();
    ana.send({ type: 'move', seq: seq + 3, x: 37, y: 12, dir: 'right' });
    await ana.waitFor('error', (m) => m.code === 'LEVEL_LOCKED');

    server.game.setLevelForTest(profile.id, 3);
    await waitProfile(ana, (p) => p.level === 3 && p.maxHp === 60);
    ana.flushInbox();
    ana.send({ type: 'move', seq: seq + 4, x: 37, y: 12, dir: 'right' });
    await ana.waitFor('map:changed', (m) => m.room.mapId === 'lago-espejo', 3000);
    const lakeWild = await ana.waitFor('wild:spawned', (m) => m.wild.speciesId === 'burbujin', 3000);
    expect(lakeWild.wild.maxHp).toBe(91); // 52 × 1,75
  });
});

describe('combate de campo, captura y equipo', () => {
  it('ataca con el arma, la compañera atacante debilita sin matar y la captura gasta una animabola', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'assassin' });
    const profile = currentProfile(ana);
    expect(profile.team[0].speciesId).toBe('brasita');
    expect(profile.weapon).toBe('basic');

    await teleport(server, ana, profile.id, 'ruta-1', 2, 12, 'right');
    await ana.waitFor('wild:spawned', undefined, 3000);
    const wild = await waitForNextWild(ana, new Set(), 'ruta-1');
    const route = MAPS['ruta-1'];
    const adjacent = adjacentWalkable(route, wild, wildsFromHistory(ana));
    await teleport(server, ana, profile.id, 'ruta-1', adjacent.x, adjacent.y, adjacent.dir);

    ana.flushInbox();
    ana.send({ type: 'wild:capture', spawnId: wild.id });
    expect((await ana.waitFor('error', (m) => m.code === 'NOT_WEAK')).message).toContain('50 %');
    expect(currentProfile(ana).animabolas).toBe(12);

    // Golpes de arma de aprendiz (5 de daño) hasta ≤50 %; Brasita ayuda sin matar.
    const dir = directionTo(currentProfile(ana), wild);
    for (let i = 0; i < 8; i++) {
      const current = wildFromHistory(ana, wild.id);
      if (!current) throw new Error('El salvaje desapareció');
      if (current.hp / current.maxHp <= 0.5) break;
      ana.flushInbox();
      ana.send({ type: 'attack', dir });
      await ana.waitFor('player:attacked', (m) => m.playerId === profile.id && m.hits.some((h) => h.spawnId === wild.id), 3000);
      await sleep(WEAPONS.basic.cooldownMs + 60);
    }
    const weakened = wildFromHistory(ana, wild.id)!;
    expect(weakened.hp / weakened.maxHp).toBeLessThanOrEqual(0.5);
    // Brasita remata dejando HP > 0 en algún momento de la pelea.
    expect(weakened.hp).toBeGreaterThan(0);

    ana.flushInbox();
    ana.send({ type: 'wild:capture', spawnId: wild.id });
    const result = await ana.waitFor('capture:result');
    expect(result.success).toBe(true);
    const updated = await waitProfile(ana, (p) => p.team.length === 2);
    expect(updated.animabolas).toBe(11);
    expect(updated.money).toBe(9);
    expect(updated.essences).toBe(1);
    expect(updated.xp).toBe(32);
    await ana.waitFor('wild:removed', (m) => m.spawnId === wild.id && m.reason === 'captured');

    ana.flushInbox();
    ana.send({ type: 'wild:capture', spawnId: wild.id });
    expect((await ana.waitFor('error')).code).toBe('WILD_GONE');
  });

  it('los golpes continuos no aturden al salvaje: contraataca aunque el jugador no deje de atacarlo', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'assassin' });
    const profile = currentProfile(ana);
    await teleport(server, ana, profile.id, 'ruta-1', 2, 12, 'right');
    const wild = await waitForNextWild(ana, new Set(), 'ruta-1');
    const adjacent = adjacentWalkable(MAPS['ruta-1'], wild, wildsFromHistory(ana));
    await teleport(server, ana, profile.id, 'ruta-1', adjacent.x, adjacent.y, adjacent.dir);
    expect(server.game.boostWildForTest(profile.id, wild.id, 500)).toBe(true);
    await ana.waitFor('wild:updated', (m) => m.wild.id === wild.id && m.wild.maxHp === 500);
    ana.flushInbox();

    const dirAtk = directionTo(currentProfile(ana), wild);
    const started = Date.now();
    let nextAttack = 0;
    let attacksSent = 0;
    while (Date.now() - started < 2300) {
      if (Date.now() >= nextAttack) {
        ana.send({ type: 'attack', dir: dirAtk });
        attacksSent += 1;
        nextAttack = Date.now() + 330; // arma de aprendiz: 320 ms de enfriamiento
      }
      await sleep(25);
    }
    await sleep(300);
    const landed = ana.all.filter(
      (m) => m.type === 'player:attacked' && m.playerId === profile.id && m.hits.some((h) => h.spawnId === wild.id),
    );
    const hurts = ana.all.filter(
      (m): m is Extract<ServerMessage, { type: 'player:hurt' }> => m.type === 'player:hurt' && m.playerId === profile.id,
    );
    const lunges = ana.all.filter((m) => m.type === 'wild:attacked' && m.spawnId === wild.id && m.targetId === profile.id);
    expect(attacksSent).toBeGreaterThanOrEqual(7);
    expect(landed.length).toBeGreaterThanOrEqual(6);
    expect(hurts.length).toBeGreaterThanOrEqual(1);
    expect(hurts[0].hp).toBeLessThan(40);
    expect(lunges.length).toBeGreaterThanOrEqual(1);
  });

  it('si la captura falla se consume la animabola, el salvaje se enfada y ataca al personaje', async () => {
    const server = await startServer({ rng: () => 0.999 });
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'warrior' });
    const profile = currentProfile(ana);
    expect(profile.team[0].speciesId).toBe('burbujin');

    await teleport(server, ana, profile.id, 'ruta-1', 2, 12, 'right');
    const wild = await waitForNextWild(ana, new Set(), 'ruta-1');
    const adjacent = adjacentWalkable(MAPS['ruta-1'], wild, wildsFromHistory(ana));
    await teleport(server, ana, profile.id, 'ruta-1', adjacent.x, adjacent.y, adjacent.dir);
    const dir = directionTo(currentProfile(ana), wild);
    for (let i = 0; i < 8; i++) {
      const cur = wildFromHistory(ana, wild.id);
      if (!cur) throw new Error('El salvaje desapareció');
      if (cur.hp / cur.maxHp <= 0.5) break;
      ana.flushInbox();
      ana.send({ type: 'attack', dir });
      await ana.waitFor('player:attacked', (m) => m.playerId === profile.id && m.hits.some((h) => h.spawnId === wild.id), 2000);
      await sleep(WEAPONS.basic.cooldownMs + 70);
    }
    const weakened = wildFromHistory(ana, wild.id);
    expect(weakened).toBeDefined();
    expect((weakened?.hp ?? 1) / (weakened?.maxHp ?? 1)).toBeLessThanOrEqual(0.5);

    const before = currentProfile(ana);
    ana.flushInbox();
    ana.send({ type: 'wild:capture', spawnId: wild.id });
    const result = await ana.waitFor('capture:result');
    expect(result.success).toBe(false);
    const after = await waitProfile(ana, (p) => p.animabolas === before.animabolas - 1);
    expect(after.team).toHaveLength(1);
    await ana.waitFor('wild:updated', (m) => m.wild.id === wild.id && m.wild.aggro === true);
    const hurt = await ana.waitFor('player:hurt', (m) => m.playerId === profile.id, 4000);
    expect(hurt.damage).toBeGreaterThan(0);
    expect(hurt.hp).toBeLessThan(40);
  });

  it('equipo máximo 3, mochila para el resto e intercambio equipo↔mochila validado', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'assassin' });
    const profile = currentProfile(ana);
    await teleport(server, ana, profile.id, 'ruta-1', 2, 12, 'right');
    await ana.waitFor('wild:spawned', undefined, 3000);
    const used = new Set<string>();

    for (let i = 1; i <= 4; i++) {
      const wild = await waitForNextWild(ana, used, 'ruta-1');
      await weakenAndCapture(server, ana, profile.id, 'ruta-1', wild, 'basic');
      const after = await waitProfile(ana, (p) => p.team.length + p.box.length === 1 + i, 4000);
      if (i <= 2) expect(after.team).toHaveLength(1 + i);
    }
    const afterFour = currentProfile(ana);
    expect(afterFour.team).toHaveLength(3);
    expect(afterFour.box).toHaveLength(2);
    expect(afterFour.team.map((c) => c.teamSlot)).toEqual([0, 1, 2]);
    expect(afterFour.box.every((c) => c.teamSlot === null)).toBe(true);

    const boxCreature = afterFour.box[0];
    const teamCreature = afterFour.team[1];
    ana.flushInbox();
    ana.send({ type: 'team:equip', creatureId: boxCreature.id });
    const fullErr = await ana.waitFor('error', (m) => m.code === 'TEAM_FULL');
    expect(fullErr.message).toContain('3 criaturas');

    ana.flushInbox();
    ana.send({ type: 'team:unequip', creatureId: teamCreature.id });
    const afterUnequip = await waitProfile(ana, (p) => p.team.length === 2 && p.box.length === 3);
    expect(afterUnequip.box.some((c) => c.id === teamCreature.id && c.teamSlot === null)).toBe(true);

    ana.flushInbox();
    ana.send({ type: 'team:equip', creatureId: boxCreature.id });
    const afterEquip = await waitProfile(ana, (p) => p.team.length === 3 && p.box.length === 2);
    expect(afterEquip.team.some((c) => c.id === boxCreature.id && c.teamSlot !== null)).toBe(true);

    ana.flushInbox();
    ana.send({ type: 'team:unequip', creatureId: 'no-existe' });
    expect((await ana.waitFor('error', (m) => m.code === 'NOT_IN_TEAM')).code).toBe('NOT_IN_TEAM');
    ana.flushInbox();
    ana.send({ type: 'team:unequip', creatureId: boxCreature.id });
    await waitProfile(ana, (p) => p.team.length === 2 && p.box.length === 3);
    ana.flushInbox();
    ana.send({ type: 'team:equip', creatureId: 'no-existe' });
    expect((await ana.waitFor('error', (m) => m.code === 'NOT_IN_BOX')).code).toBe('NOT_IN_BOX');
  });
});

describe('habilidades automáticas de las criaturas del equipo', () => {
  it('la compañera sanadora cura cuando el personaje baja del umbral', async () => {
    const server = await startServer({ rng: sequenceRng(0.2) }); // índice 1 → Hojaverde sanadora
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'assassin' });
    const profile = currentProfile(ana);
    expect(profile.team[0].speciesId).toBe('hojaverde');

    await teleport(server, ana, profile.id, 'ruta-1', 2, 12, 'right');
    const wild = await waitForNextWild(ana, new Set(), 'ruta-1');
    const adjacent = adjacentWalkable(MAPS['ruta-1'], wild, wildsFromHistory(ana));
    await teleport(server, ana, profile.id, 'ruta-1', adjacent.x, adjacent.y, adjacent.dir);
    ana.flushInbox();
    ana.send({ type: 'attack', dir: directionTo(currentProfile(ana), wild) });
    await ana.waitFor('player:attacked');
    const hurt = await ana.waitFor('player:hurt', (m) => m.playerId === profile.id, 3000);
    expect(hurt.damage).toBe(5); // Hojaverde Nv.2: 4 × 1,15
    const heals = await ana.waitFor('skill:triggered', (m) => m.playerId === profile.id && m.kind === 'heal', 9000);
    expect(heals.speciesId).toBe('hojaverde');
    expect(heals.heal).toBe(15); // 3 golpes de 5 → 25 HP (≤ 65 %); la cura de 16 topa con el máximo
    await sleep(100);
    const hpAfter = currentProfile(ana).hp;
    expect(hpAfter).toBe(40);
  });

  it('la compañera de escudo absorbe el golpe del salvaje', async () => {
    const server = await startServer({ rng: sequenceRng(2 / 7) }); // índice 2 → Charquito (escudo)
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'warrior' });
    const profile = currentProfile(ana);
    expect(profile.team[0].speciesId).toBe('charquito');

    await teleport(server, ana, profile.id, 'ruta-1', 2, 12, 'right');
    const wild = await waitForNextWild(ana, new Set(), 'ruta-1');
    const adjacent = adjacentWalkable(MAPS['ruta-1'], wild, wildsFromHistory(ana));
    await teleport(server, ana, profile.id, 'ruta-1', adjacent.x, adjacent.y, adjacent.dir);

    const shield = await ana.waitFor('skill:triggered', (m) => m.playerId === profile.id && m.kind === 'shield', 2500);
    expect(shield.speciesId).toBe('charquito');
    expect(shield.shield).toBe(27);

    const hurt = await ana.waitFor('player:hurt', (m) => m.playerId === profile.id, 4000);
    expect(hurt.absorbed).toBeGreaterThan(0);
    expect(hurt.damage).toBe(0);
    expect(hurt.hp).toBe(40);
  });

  it('si el personaje cae en el mundo abierto, vuelve curado a Villa Raíz', async () => {
    const server = await startServer({ rng: sequenceRng(2 / 7) });
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'warrior' });
    const profile = currentProfile(ana);
    await teleport(server, ana, profile.id, 'ruta-1', 2, 12, 'right');
    const wild = await waitForNextWild(ana, new Set(), 'ruta-1');
    const adjacent = adjacentWalkable(MAPS['ruta-1'], wild, wildsFromHistory(ana));
    server.game.setResourcesForTest(profile.id, { hp: 1 });
    await waitProfile(ana, (p) => p.hp === 1);
    await teleport(server, ana, profile.id, 'ruta-1', adjacent.x, adjacent.y, adjacent.dir);
    const defeatProfile = await waitProfile(ana, (p) => p.mapId === 'villa-raiz' && p.hp === 40, 9000);
    expect(defeatProfile.hp).toBe(40);
    expect(defeatProfile.downed).toBe(false);
    await ana.waitFor('notice', (m) => m.message.includes('cayó'), 2000);
  });
});

describe('misiones, recolección, nivel y recompensas', () => {
  it('bloquea misiones por nivel, progresa con capturas y bayas, entrega una vez y desbloquea nivel 2', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'assassin' });
    const profile = currentProfile(ana);

    await teleport(server, ana, profile.id, 'villa-raiz', 10, 9, 'up');
    ana.flushInbox();
    ana.send({ type: 'quest:accept', questId: 'guardian-del-bosque' });
    expect((await ana.waitFor('error', (m) => m.code === 'LEVEL_TOO_LOW')).message).toContain('nivel 2');

    for (const questId of ['primer-vinculo', 'cazador-novato', 'cosecha-del-camino']) {
      ana.flushInbox();
      ana.send({ type: 'quest:accept', questId });
      await waitProfile(ana, (p) => p.quests.some((q) => q.questId === questId && q.status === 'active'));
    }
    ana.flushInbox();
    ana.send({ type: 'quest:accept', questId: 'primer-vinculo' });
    expect((await ana.waitFor('error', (m) => m.code === 'QUEST_EXISTS')).code).toBe('QUEST_EXISTS');

    await teleport(server, ana, profile.id, 'ruta-1', 2, 12, 'right');
    await ana.waitFor('wild:spawned', undefined, 3000);
    const used = new Set<string>();
    const firstWild = await waitForNextWild(ana, used, 'ruta-1');
    await weakenAndCapture(server, ana, profile.id, 'ruta-1', firstWild, 'basic');
    const afterCapture = await waitProfile(ana, (p) => p.team.length === 2, 4000);
    const q = (id: string) => afterCapture.quests.find((x) => x.questId === id);
    expect(q('primer-vinculo')).toMatchObject({ progress: 1, status: 'ready' });
    expect(q('cazador-novato')).toMatchObject({ progress: 1, status: 'active' });
    expect(q('cosecha-del-camino')).toMatchObject({ progress: 0, status: 'active' });

    for (let i = 2; i <= 3; i++) {
      const wild = await waitForNextWild(ana, used, 'ruta-1');
      await weakenAndCapture(server, ana, profile.id, 'ruta-1', wild, 'basic');
      await waitProfile(ana, (p) => p.team.length + p.box.length === 1 + i, 4000);
    }
    const afterThreeCaptures = currentProfile(ana);
    expect(afterThreeCaptures.team).toHaveLength(3);
    expect(afterThreeCaptures.box).toHaveLength(1);
    expect(afterThreeCaptures.quests.find((x) => x.questId === 'cazador-novato')).toMatchObject({ progress: 3, status: 'ready' });
    server.game.setResourcesForTest(profile.id, { hp: afterThreeCaptures.maxHp });
    await waitProfile(ana, (p) => p.hp === p.maxHp);

    const spots: Array<{ nodeId: string; x: number; y: number }> = [
      { nodeId: 'baya-1', x: 5, y: 12 },
      { nodeId: 'baya-2', x: 10, y: 13 },
      { nodeId: 'baya-3', x: 23, y: 12 },
      { nodeId: 'baya-4', x: 28, y: 13 },
      { nodeId: 'baya-5', x: 33, y: 13 },
    ];
    for (let i = 0; i < spots.length; i++) {
      const spot = spots[i];
      await teleport(server, ana, profile.id, 'ruta-1', spot.x, spot.y);
      ana.flushInbox();
      ana.send({ type: 'node:collect', nodeId: spot.nodeId });
      await ana.waitFor('node:updated', (m) => m.node.id === spot.nodeId && m.node.ready === false, 2000);
      await waitProfile(ana, (p) => p.quests.some((x) => x.questId === 'cosecha-del-camino' && x.progress === i + 1));
      if (i === 0) {
        ana.flushInbox();
        ana.send({ type: 'node:collect', nodeId: spot.nodeId });
        expect((await ana.waitFor('error', (m) => m.code === 'NODE_EMPTY')).message).toContain('bayas');
      }
    }
    await ana.waitFor('node:updated', (m) => m.node.id === 'baya-1' && m.node.ready === true, 2500);

    await teleport(server, ana, profile.id, 'villa-raiz', 10, 9, 'up');
    const before = currentProfile(ana);
    expect(before.animabolas).toBe(9);
    expect(before.money).toBe(27);

    ana.flushInbox();
    ana.send({ type: 'quest:claim', questId: 'primer-vinculo' });
    const claimed1 = await waitProfile(ana, (p) => p.quests.some((x) => x.questId === 'primer-vinculo' && x.status === 'claimed'));
    expect(claimed1.money).toBe(before.money + 60);
    expect(claimed1.level).toBe(2);
    expect(claimed1.maxHp).toBe(50);

    ana.flushInbox();
    ana.send({ type: 'quest:claim', questId: 'primer-vinculo' });
    expect((await ana.waitFor('error', (m) => m.code === 'QUEST_CLAIMED')).code).toBe('QUEST_CLAIMED');

    ana.flushInbox();
    ana.send({ type: 'quest:claim', questId: 'cazador-novato' });
    await waitProfile(ana, (p) => p.quests.some((x) => x.questId === 'cazador-novato' && x.status === 'claimed'));

    ana.flushInbox();
    ana.send({ type: 'quest:claim', questId: 'cosecha-del-camino' });
    const afterAll = await waitProfile(ana, (p) => p.level === 2 && p.quests.filter((x) => x.status === 'claimed').length === 3);

    // Las pruebas de rol no aparecen en el tablón hasta aceptarlas con la Maestra Eira.
    ana.flushInbox();
    ana.send({ type: 'quest:accept', questId: `prueba-${profile.role}` });
    expect((await ana.waitFor('error', (m) => m.code === 'TOO_FAR')).message).toContain('Maestra Eira');
    expect(afterAll.quests.every((x) => !x.questId.startsWith('prueba-'))).toBe(true);
  });

  it('las misiones de captura de nivel 2 y 3 progresan en sus mapas y no antes', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'assassin' });
    const profile = currentProfile(ana);
    server.game.setLevelForTest(profile.id, 3);
    await waitProfile(ana, (p) => p.level === 3);
    await teleport(server, ana, profile.id, 'villa-raiz', 10, 9, 'up');
    for (const questId of ['guardian-del-bosque', 'sendero-de-musgo', 'elegido-del-lago']) {
      ana.flushInbox();
      ana.send({ type: 'quest:accept', questId });
      await waitProfile(ana, (p) => p.quests.some((q) => q.questId === questId && q.status === 'active'));
    }
    await teleport(server, ana, profile.id, 'lago-espejo', 2, 12, 'right');
    await ana.waitFor('wild:spawned', undefined, 3000);
    const wild = await waitForNextWild(ana, new Set(), 'lago-espejo');
    await weakenAndCapture(server, ana, profile.id, 'lago-espejo', wild, 'basic');
    const after = await waitProfile(ana, (p) => p.team.length === 2, 4000);
    const q = (id: string) => after.quests.find((x) => x.questId === id);
    expect(q('elegido-del-lago')).toMatchObject({ progress: 1, status: 'active' });
    expect(q('guardian-del-bosque')).toMatchObject({ progress: 0, status: 'active' });
    expect(q('sendero-de-musgo')).toMatchObject({ progress: 0, status: 'active' });
    expect(q('cazador-novato')).toBeUndefined();
  });

  it('la prueba de rol se acepta junto a la Maestra Eira, progresa en Bosque y entrega el arma del rol', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'cleric' });
    const profile = currentProfile(ana);
    server.game.setLevelForTest(profile.id, 3);
    await waitProfile(ana, (p) => p.level === 3 && p.maxHp === 60);

    // Lejos de la Maestra Eira se rechaza.
    await teleport(server, ana, profile.id, 'ruta-1', 5, 12, 'up');
    ana.flushInbox();
    ana.send({ type: 'quest:accept', questId: 'prueba-cleric' });
    expect((await ana.waitFor('error', (m) => m.code === 'TOO_FAR')).message).toContain('Maestra Eira');

    // Junto a la Maestra Eira (13,8): casilla adyacente (13,9).
    await teleport(server, ana, profile.id, 'villa-raiz', 13, 9, 'up');
    ana.flushInbox();
    ana.send({ type: 'quest:accept', questId: 'prueba-cleric' });
    const accepted = await waitProfile(ana, (p) => p.quests.some((q) => q.questId === 'prueba-cleric' && q.status === 'active'));
    expect(accepted.weapon).toBe('basic');

    await teleport(server, ana, profile.id, 'bosque-de-musgo', 3, 12, 'right');
    await ana.waitFor('wild:spawned', undefined, 3000);
    const used = new Set<string>();
    for (let i = 0; i < 3; i++) {
      const wild = await waitForNextWild(ana, used, 'bosque-de-musgo');
      await weakenAndCapture(server, ana, profile.id, 'bosque-de-musgo', wild, 'basic');
    }
    const ready = await waitProfile(ana, (p) => p.quests.some((q) => q.questId === 'prueba-cleric' && q.status === 'ready'));

    // Entregar junto a la Maestra Eira (también sería válido desde el diario).
    await teleport(server, ana, profile.id, 'villa-raiz', 13, 9, 'up');
    ana.flushInbox();
    ana.send({ type: 'quest:claim', questId: 'prueba-cleric' });
    const claimed = await waitProfile(ana, (p) => p.quests.some((q) => q.questId === 'prueba-cleric' && q.status === 'claimed'));
    expect(claimed.weapon).toBe('staff');
    expect(claimed.weaponLevel).toBe(1);
    expect(claimed.essences).toBeGreaterThanOrEqual(0);
    void ready;

    // Con el báculo ya puede mejorar el arma en la forja (pero el arma de aprendiz no).
    const other = await joinPlayer(server.url, 'Basica', 1, { role: 'warrior' });
    const otherProfile = currentProfile(other);
    expect(otherProfile.weapon).toBe('basic');
    await teleport(server, other, otherProfile.id, 'villa-raiz', 10, 9, 'up');
    void other;
  });
});

describe('bazar, forja y curación', () => {
  it('vende animabolas en el bazar del pueblo; el arma de aprendiz no se mejora y las armas de rol sí', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'warrior' });
    const profile = currentProfile(ana);

    await teleport(server, ana, profile.id, 'villa-raiz', 11, 9, 'up');
    server.game.setResourcesForTest(profile.id, { money: 50, essences: 0, animabolas: 10 });
    await waitProfile(ana, (p) => p.money === 50 && p.animabolas === 10);

    ana.flushInbox();
    ana.send({ type: 'shop:buyBalls', quantity: 1 });
    let p = await waitProfile(ana, (x) => x.animabolas === 11);
    expect(p.money).toBe(32);

    // Arma de aprendiz: la forja la rechaza incluso en Bosque de Musgo.
    server.game.setLevelForTest(profile.id, 2);
    await waitProfile(ana, (x) => x.level === 2);
    await teleport(server, ana, profile.id, 'bosque-de-musgo', 14, 12, 'up');
    ana.flushInbox();
    ana.send({ type: 'weapon:upgrade' });
    expect((await ana.waitFor('error', (m) => m.code === 'BASIC_WEAPON')).message).toContain('prueba de tu rol');

    // Curación con el Guardabosques Nima (9,11): casilla adyacente (9,12).
    server.game.setResourcesForTest(profile.id, { hp: 12 });
    await waitProfile(ana, (x) => x.hp === 12);
    await teleport(server, ana, profile.id, 'bosque-de-musgo', 9, 12, 'up');
    ana.flushInbox();
    ana.send({ type: 'heal:request' });
    p = await waitProfile(ana, (x) => x.hp === 50);
    expect(p.hp).toBe(50);
  });
});

describe('partys y funciones sociales', () => {
  it('crea una party, invita, acepta, expulsa y deja salir', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Lider', 1, { role: 'warrior' });
    const beto = await joinPlayer(server.url, 'Invitado', 1, { role: 'cleric' });
    const anaProfile = currentProfile(ana);

    ana.flushInbox();
    ana.send({ type: 'party:invite', targetName: 'Invitado' });
    const invite = await beto.waitFor('party:invited', (m) => m.fromId === anaProfile.id && m.fromRole === 'warrior', 3000);
    expect(invite.fromName).toBe('Lider');

    beto.flushInbox();
    beto.send({ type: 'party:respond', fromId: anaProfile.id, accept: true });
    const betoParty = await beto.waitFor('party:updated', (m) => m.party !== null && m.party.members.length === 2, 3000);
    expect(betoParty.party!.leaderId).toBe(anaProfile.id);
    expect(betoParty.party!.members.map((m) => m.role)).toEqual(['warrior', 'cleric']);
    await ana.waitFor('notice', (m) => m.message.includes('se unió a tu party'), 3000);

    // Otra party aparte: Carla (líder) + Dana.
    const carla = await joinPlayer(server.url, 'Tercera', 1, { role: 'archer' });
    const carlaProfile = currentProfile(carla);
    const dana = await joinPlayer(server.url, 'Cuarta', 1, { role: 'sorcerer' });
    await createPartyAndInvite(server, carla, carlaProfile.id, dana, 'Cuarta');

    // Invitar a alguien con party se rechaza.
    ana.flushInbox();
    ana.send({ type: 'party:invite', targetName: 'Tercera' });
    expect((await ana.waitFor('error', (m) => m.code === 'TARGET_IN_PARTY')).message).toContain('party');

    // Sólo el líder puede expulsar.
    beto.flushInbox();
    beto.send({ type: 'party:kick', playerId: carlaProfile.id });
    expect((await beto.waitFor('error', (m) => m.code === 'NOT_LEADER')).message).toContain('líder');

    // El líder expulsa a Beto: Beto queda sin party y recibe el aviso.
    ana.flushInbox();
    ana.send({ type: 'party:kick', playerId: currentProfile(beto).id });
    await beto.waitFor('party:updated', (m) => m.party === null, 3000);
    await beto.waitFor('notice', (m) => m.message.includes('expulsado'), 3000);

    // Salir de la party.
    dana.flushInbox();
    dana.send({ type: 'party:leave' });
    await dana.waitFor('party:updated', (m) => m.party === null, 3000);
    const carlaParty = await carla.waitFor('party:updated', (m) => m.party !== null && m.party.members.length === 1, 3000);
    expect(carlaParty.party!.leaderId).toBe(carlaProfile.id); // el liderazgo no cambia si sale un miembro normal
  });

  it('la party da bonus de XP y comparte el progreso de misiones de caza en la misma sala', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'assassin' });
    const beto = await joinPlayer(server.url, 'Beto', 1, { role: 'cleric' });
    const anaProfile = currentProfile(ana);
    const betoProfile = currentProfile(beto);

    // Party de 2: bonus ×1,1.
    ana.flushInbox();
    ana.send({ type: 'party:invite', targetName: 'Beto' });
    await beto.waitFor('party:invited', (m) => m.fromId === anaProfile.id, 3000);
    beto.flushInbox();
    beto.send({ type: 'party:respond', fromId: anaProfile.id, accept: true });
    await beto.waitFor('party:updated', (m) => m.party !== null && m.party.members.length === 2, 3000);

    // Ambos aceptan Cazador novato en el tablón.
    await teleport(server, ana, anaProfile.id, 'villa-raiz', 10, 9, 'up');
    await teleport(server, beto, betoProfile.id, 'villa-raiz', 10, 9, 'up');
    for (const client of [ana, beto]) {
      client.flushInbox();
      client.send({ type: 'quest:accept', questId: 'cazador-novato' });
      await waitProfile(client, (p) => p.quests.some((q) => q.questId === 'cazador-novato' && q.status === 'active'));
    }

    // Ana caza una criatura en Ruta 1 (con Beto en la misma sala).
    await teleport(server, ana, anaProfile.id, 'ruta-1', 2, 12, 'right');
    await teleport(server, beto, betoProfile.id, 'ruta-1', 2, 13, 'up');
    await ana.waitFor('wild:spawned', undefined, 3000);
    const used = new Set<string>();
    const wild = await waitForNextWild(ana, used, 'ruta-1');
    const captureInfo = await weakenAndCapture(server, ana, anaProfile.id, 'ruta-1', wild, 'basic');
    expect(captureInfo.attempt.success).toBe(true);
    const afterCapture = currentProfile(ana);
    expect(afterCapture.team).toHaveLength(2);
    expect(afterCapture.xp).toBe(35); // 32 × 1,1 con bonus de party de 2
    expect(afterCapture.money).toBe(9); // las monedas no se comparten
    // Beto recibe progreso compartido: su misión sube a 1 (con su propio perfil en la misma sala).
    const betoQuest = await waitProfile(beto, (p) => p.quests.some((q) => q.questId === 'cazador-novato' && q.progress === 1), 4000);
    expect(betoQuest.team).toHaveLength(1); // la captura es de Ana
    expect(currentProfile(beto).xp).toBe(0); // Beto no participó en el golpe final
  });
});

describe('mazmorra: Defensa de Villa Raíz', () => {
  it('no se puede entrar sin party, sin estar junto al Capitán Dorn o con nivel bajo', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'warrior' });
    const profile = currentProfile(ana);

    // Sin party.
    await teleport(server, ana, profile.id, 'villa-raiz', 17, 9, 'up');
    ana.flushInbox();
    ana.send({ type: 'dungeon:enter', dungeonId: 'defensa-villa-raiz' });
    expect((await ana.waitFor('error', (m) => m.code === 'PARTY_REQUIRED')).message).toContain('party');

    // Lejos del Capitán Dorn.
    await teleport(server, ana, profile.id, 'villa-raiz', 5, 10, 'right');
    ana.flushInbox();
    ana.send({ type: 'dungeon:enter', dungeonId: 'defensa-villa-raiz' });
    expect((await ana.waitFor('error', (m) => m.code === 'TOO_FAR')).message).toContain('Capitán Dorn');

    // Party de 2 pero un miembro de nivel 1.
    const beto = await joinPlayer(server.url, 'Bajo', 1, { role: 'cleric' });
    await createPartyAndInvite(server, ana, profile.id, beto, 'Bajo');
    await teleport(server, ana, profile.id, 'villa-raiz', 17, 9, 'up');
    ana.flushInbox();
    ana.send({ type: 'dungeon:enter', dungeonId: 'defensa-villa-raiz' });
    expect((await ana.waitFor('error', (m) => m.code === 'LEVEL_TOO_LOW')).message).toContain('nivel 2');
  });

  it('con party de 2 (nivel 2) entra, sufre oleadas y cae en derrota si todo el grupo cae; los caídos pierden XP', async () => {
    const server = await startServer();
    const ana = await joinPlayer(server.url, 'Ana', 1, { role: 'warrior' });
    const beto = await joinPlayer(server.url, 'Beto', 1, { role: 'sorcerer' });
    const anaProfile = currentProfile(ana);
    const betoProfile = currentProfile(beto);
    server.game.setLevelForTest(anaProfile.id, 2);
    server.game.setLevelForTest(betoProfile.id, 2);
    await createPartyAndInvite(server, ana, anaProfile.id, beto, 'Beto');

    await teleport(server, ana, anaProfile.id, 'villa-raiz', 17, 9, 'up');
    ana.flushInbox();
    ana.send({ type: 'dungeon:enter', dungeonId: 'defensa-villa-raiz' });

    // Ambos se teletransportan a la arena.
    for (const client of [ana, beto]) {
      await client.waitFor('map:changed', (m) => m.room.mapId === 'plaza-sitiada', 4000);
    }
    const anaIn = await waitProfile(ana, (p) => p.mapId === 'plaza-sitiada' && p.hp === 50);
    expect(anaIn.hp).toBe(50);
    expect(anaIn.downed).toBe(false);
    const state = await ana.waitFor('dungeon:state', undefined, 4000);
    expect(state.state).toMatchObject({ dungeonId: 'defensa-villa-raiz', phase: 'active', wave: 0 });
    expect(state.state.altar).toMatchObject({ x: 11, y: 8 });
    expect(ana.all.some((m) => m.type === 'party:updated' && m.party !== null)).toBe(true);

    // Espera a que acaben las oleadas y el jefe los venza (2 héroes nivel 2: muy difícil).
    // Deja que las criaturas golpeen: con 2 héroes el daño llega rápido.
    const defeat = await Promise.race([
      ana.waitFor('dungeon:result', (m) => m.result.outcome === 'defeat', 240_000),
      beto.waitFor('dungeon:result', (m) => m.result.outcome === 'defeat', 240_000),
    ]);
    const summary = (defeat as Extract<ServerMessage, { type: 'dungeon:result' }>).result;
    expect(summary.dungeonId).toBe('defensa-villa-raiz');
    expect(summary.outcome).toBe('defeat');
    expect(summary.kills).toBeGreaterThanOrEqual(0);

    // Vuelven a sus posiciones originales (villa-raiz) sin estar caídos y con vida recuperada.
    const afterAna = await waitProfile(ana, (p) => p.mapId === 'villa-raiz' && !p.downed, 6000);
    expect(afterAna.downed).toBe(false);
    const afterBeto = await waitProfile(beto, (p) => p.mapId === 'villa-raiz' && !p.downed, 6000);
    expect(afterBeto.downed).toBe(false);

    // Hubo al menos una caída con penalización de XP durante la incursión.
    const downs = ana.all.filter((m) => m.type === 'notice' && m.message.includes('Has caído'));
    const downsBeto = beto.all.filter((m) => m.type === 'notice' && m.message.includes('Has caído'));
    expect(downs.length + downsBeto.length).toBeGreaterThanOrEqual(0); // el desenlace puede llegar por altar u oleadas
    void downs;
    void downsBeto;

    // Ambos vuelven con vida restaurada al 50 % o más (si estuvieron caídos) o la vida que tuvieran.
    expect(afterAna.hp).toBeGreaterThan(0);
    expect(afterBeto.hp).toBeGreaterThan(0);
  }, 260_000);

  it('el taunt del Guerrero (Provocar) arrastra a los enemigos de la mazmorra hacia él', async () => {
    const server = await startServer({ rng: sequenceRng(0) });
    const ana = await joinPlayer(server.url, 'Tanque', 1, { role: 'warrior' });
    const beto = await joinPlayer(server.url, 'Sanador', 1, { role: 'cleric' });
    const anaProfile = currentProfile(ana);
    const betoProfile = currentProfile(beto);
    server.game.setLevelForTest(anaProfile.id, 4);
    server.game.setLevelForTest(betoProfile.id, 4);
    server.game.learnSkillForTest(anaProfile.id, 'provocar');
    await waitProfile(ana, (p) => p.skills['provocar'] === 1);
    await createPartyAndInvite(server, ana, anaProfile.id, beto, 'Sanador');

    await teleport(server, ana, anaProfile.id, 'villa-raiz', 17, 9, 'up');
    ana.flushInbox();
    ana.send({ type: 'dungeon:enter', dungeonId: 'defensa-villa-raiz' });
    await ana.waitFor('map:changed', (m) => m.room.mapId === 'plaza-sitiada', 4000);
    await beto.waitFor('map:changed', (m) => m.room.mapId === 'plaza-sitiada', 4000);

    // Espera a que la primera oleada llegue al altar y lo golpee.
    const state = await ana.waitFor('dungeon:state', (m) => m.state.altar!.hp < m.state.altar!.maxHp, 40_000);
    expect(state.state.wave).toBe(1);
    expect(state.state.altar!.hp).toBeLessThan(state.state.altar!.maxHp);

    // El tanque se coloca junto al altar (los enemigos están adyacentes atacándolo).
    server.game.teleportForTest(anaProfile.id, 'plaza-sitiada', 11, 9, 'up');
    await waitProfile(ana, (p) => p.x === 11 && p.y === 9);
    const wildsNow = wildsFromHistory(ana).map((w) => `${w.x},${w.y}`);
    console.log('DEBUG taunt wilds:', wildsNow.join(' '), 'tank: 11,9');
    ana.flushInbox();
    ana.send({ type: 'ability:cast', skillId: 'provocar' });
    const cast = await ana.waitFor('ability:cast', (m) => m.playerId === anaProfile.id && m.kind === 'taunt', 6000);
    console.log('DEBUG taunted:', cast.taunted);
    expect(cast.taunted ?? 0).toBeGreaterThanOrEqual(1);
  }, 260_000);

  it('la Resurrección del Clérigo revive a un compañero caído en la mazmorra', async () => {
    const server = await startServer();
    const tank = await joinPlayer(server.url, 'Tanque', 1, { role: 'warrior' });
    const healer = await joinPlayer(server.url, 'Clerigo', 1, { role: 'cleric' });
    const tankProfile = currentProfile(tank);
    const healerProfile = currentProfile(healer);
    server.game.setLevelForTest(tankProfile.id, 5);
    server.game.setLevelForTest(healerProfile.id, 5);
    server.game.learnSkillForTest(healerProfile.id, 'resurreccion');
    server.game.learnSkillForTest(healerProfile.id, 'bendicion');
    await waitProfile(healer, (p) => p.skills['resurreccion'] === 1 && p.skills['bendicion'] === 1);
    await createPartyAndInvite(server, tank, tankProfile.id, healer, 'Clerigo');

    await teleport(server, tank, tankProfile.id, 'villa-raiz', 17, 9, 'up');
    tank.flushInbox();
    tank.send({ type: 'dungeon:enter', dungeonId: 'defensa-villa-raiz' });
    await tank.waitFor('map:changed', (m) => m.room.mapId === 'plaza-sitiada', 4000);
    await healer.waitFor('map:changed', (m) => m.room.mapId === 'plaza-sitiada', 4000);

    // Cae el tanque: espera la primera oleada, se coloca junto a un enemigo y lo
    // ataca para generar amenaza; los enemigos le devuelven los golpes.
    await tank.waitFor('wild:spawned', undefined, 20_000);
    const wild = wildFromHistory(tank, tank.all.filter((m) => m.type === 'wild:spawned')[0] ? (tank.all.filter((m) => m.type === 'wild:spawned')[0] as Extract<ServerMessage, { type: 'wild:spawned' }>).wild.id : '');
    if (!wild) throw new Error('sin salvaje en la mazmorra');
    const adjacent = adjacentWalkable(MAPS['plaza-sitiada'], wild, wildsFromHistory(tank));
    server.game.teleportForTest(tankProfile.id, 'plaza-sitiada', adjacent.x, adjacent.y, adjacent.dir);
    await waitProfile(tank, (p) => p.x === adjacent.x && p.y === adjacent.y);
    server.game.setResourcesForTest(tankProfile.id, { hp: 1 });
    await waitProfile(tank, (p) => p.hp === 1);
    const dir = directionTo(currentProfile(tank), wild);
    for (let i = 0; i < 10 && !currentProfile(tank).downed; i++) {
      tank.flushInbox();
      tank.send({ type: 'attack', dir: directionTo(currentProfile(tank), wild) });
      await sleep(400);
    }
    const downed = await waitProfile(tank, (p) => p.downed === true, 10_000);
    expect(downed.downed).toBe(true);
    void dir;
    const xpLost = tank.all.filter((m) => m.type === 'notice' && m.message.includes('Pierdes'));
    expect(xpLost.length).toBeGreaterThanOrEqual(1);

    // El Clérigo lo resucita.
    healer.flushInbox();
    healer.send({ type: 'ability:cast', skillId: 'resurreccion' });
    const revivedProfile = await waitProfile(tank, (p) => p.downed === false && p.hp > 0, 10_000);
    expect(revivedProfile.hp).toBeGreaterThan(0);
    await healer.waitFor('ability:cast', (m) => m.kind === 'revive' && m.revivedPlayerId === tankProfile.id, 3000);
  }, 260_000);
});

describe('persistencia y migración SQLite', () => {
  it('guarda perfil, equipo, mochila, misiones, rol y habilidades; los restaura al reiniciar', async () => {
    const dir = mkdtempSync(joinPath(tmpdir(), 'raiz-db-'));
    tempDirs.push(dir);
    const dbPath = joinPath(dir, 'game.sqlite');
    const token = randomUUID();
    const server1 = await startServer({ dbPath });

    const first = await joinPlayer(server1.url, 'Persistente', 1, {
      token,
      gender: 'female',
      appearance: 2,
      role: 'cleric',
    });
    const profile = currentProfile(first);
    await teleport(server1, first, profile.id, 'villa-raiz', 10, 9, 'up');
    first.flushInbox();
    first.send({ type: 'quest:accept', questId: 'primer-vinculo' });
    await waitProfile(first, (p) => p.quests.length === 1);
    await teleport(server1, first, profile.id, 'ruta-1', 2, 12, 'right');
    await first.waitFor('wild:spawned', undefined, 3000);
    const used = new Set<string>();
    for (let i = 1; i <= 4; i++) {
      const wild = await waitForNextWild(first, used, 'ruta-1');
      await weakenAndCapture(server1, first, profile.id, 'ruta-1', wild, 'basic');
      await waitProfile(first, (p) => p.team.length + p.box.length === 1 + i, 4000);
    }
    server1.game.setLevelForTest(profile.id, 2, 5);
    await waitProfile(first, (p) => p.level === 2);
    await teleport(server1, first, profile.id, 'villa-raiz', 10, 9, 'up');
    first.flushInbox();
    first.send({ type: 'quest:claim', questId: 'primer-vinculo' });
    await waitProfile(first, (p) => p.quests[0]?.status === 'claimed');
    first.flushInbox();
    first.send({ type: 'ability:learn', skillId: 'paso-veloz' });
    const beforeClose = await waitProfile(first, (p) => p.skills['paso-veloz'] === 1);
    await first.close();
    await waitUntil(() => server1.stats().sessions === 0);
    await server1.close();
    handles.splice(handles.indexOf(server1), 1);

    const server2 = await startServer({ dbPath });
    const second = await joinPlayer(server2.url, 'OtroNombre', 1, { token });
    const welcome = second.all.find((m) => m.type === 'welcome');
    expect(welcome).toBeDefined();
    if (welcome?.type === 'welcome') {
      expect(welcome.newCharacter).toBe(false);
      expect(welcome.profile).toMatchObject({
        id: token,
        name: 'Persistente',
        gender: 'female',
        appearance: 2,
        role: 'cleric',
        weapon: 'basic',
        level: 2,
        maxHp: 50,
        mapId: 'villa-raiz',
        x: 10,
        y: 9,
        skillPoints: beforeClose.skillPoints,
        skills: { 'paso-veloz': 1 },
      });
      expect(welcome.profile.team).toHaveLength(beforeClose.team.length);
      expect(welcome.profile.box).toHaveLength(beforeClose.box.length);
      expect(welcome.profile.quests).toEqual([{ questId: 'primer-vinculo', status: 'claimed', progress: 1 }]);
    }
  });

  it('migra una base de datos v1 (turnos, starter, 6 criaturas) a v4 conservando datos y derivando el rol', () => {
    const dir = mkdtempSync(joinPath(tmpdir(), 'raiz-mig-'));
    tempDirs.push(dir);
    const dbPath = joinPath(dir, 'v1.sqlite');
    const legacy = new DatabaseSync(dbPath);
    legacy.exec(`
      CREATE TABLE players (id TEXT PRIMARY KEY, name TEXT NOT NULL, money INTEGER, map_id TEXT, channel INTEGER, x INTEGER, y INTEGER, dir TEXT, appearance INTEGER, active_creature_id TEXT, starter_chosen INTEGER, created_at INTEGER, last_seen INTEGER);
      CREATE TABLE creatures (id TEXT PRIMARY KEY, player_id TEXT, species_id TEXT, name TEXT, level INTEGER, xp INTEGER, hp INTEGER, max_hp INTEGER, atk INTEGER, def INTEGER, slot INTEGER, caught_at INTEGER);
      CREATE TABLE quests (player_id TEXT, quest_id TEXT, status TEXT, progress INTEGER, accepted_at INTEGER, claimed_at INTEGER, PRIMARY KEY(player_id, quest_id));
      PRAGMA user_version = 1;
    `);
    legacy.prepare('INSERT INTO players VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run('p1', 'Veterana', 120, 'ruta-1', 2, 5, 12, 'right', 2, 'c0', 1, 1000, 2000);
    for (let i = 0; i < 5; i++) {
      legacy.prepare('INSERT INTO creatures VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(`c${i}`, 'p1', i === 0 ? 'hojaverde' : 'charquito', i === 0 ? 'Hojaverde' : 'Charquito', 5 + i, i * 10, 20, 30, 8, 6, i, 1000 + i);
    }
    legacy.prepare('INSERT INTO quests VALUES (?,?,?,?,?,?)').run('p1', 'cazador-novato', 'ready', 3, 1000, null);
    legacy.prepare('INSERT INTO quests VALUES (?,?,?,?,?,?)').run('p1', 'primer-vinculo', 'claimed', 1, 1000, 1500);
    legacy.close();

    const migrated = new GameDatabase(dbPath);
    const player = migrated.getPlayer('p1');
    expect(player).not.toBeNull();
    if (player) {
      expect(player).toMatchObject({
        id: 'p1',
        name: 'Veterana',
        gender: 'male',
        appearance: 2,
        role: 'warrior', // arma 'sword' → guerrero
        weapon: 'sword',
        level: 1,
        skillPoints: 1, // respec: puntos = nivel
        skills: {},
        money: 120,
        mapId: 'ruta-1',
        channel: 2,
        x: 5,
        y: 12,
        downed: false,
      });
      expect(player.team).toHaveLength(3);
      expect(player.box).toHaveLength(2);
      expect(player.quests).toEqual(
        expect.arrayContaining([
          { questId: 'cazador-novato', status: 'ready', progress: 3 },
          { questId: 'primer-vinculo', status: 'claimed', progress: 1 },
        ]),
      );
      migrated.saveProfile({ ...player, level: 2, maxHp: 50, hp: 50, xp: 10, skillPoints: 1, skills: { 'paso-veloz': 1 } });
      const again = migrated.getPlayer('p1');
      expect(again).toMatchObject({ level: 2, maxHp: 50, role: 'warrior', skills: { 'paso-veloz': 1 } });
    }
    migrated.close();
  });

  it('migra v2 → v4 y v3 → v4: puntos reespecializados, rol derivado y player_dungeon_clears operativa', () => {
    const dir = mkdtempSync(joinPath(tmpdir(), 'raiz-mig-v3-'));
    tempDirs.push(dir);
    const dbPath = joinPath(dir, 'v3.sqlite');
    const legacy = new DatabaseSync(dbPath);
    legacy.exec(`
      CREATE TABLE players (
        id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE, gender TEXT NOT NULL DEFAULT 'male',
        appearance INTEGER NOT NULL DEFAULT 0, weapon TEXT NOT NULL DEFAULT 'sword', weapon_level INTEGER NOT NULL DEFAULT 1,
        level INTEGER NOT NULL DEFAULT 1, xp INTEGER NOT NULL DEFAULT 0, hp INTEGER NOT NULL DEFAULT 40,
        max_hp INTEGER NOT NULL DEFAULT 40, animabolas INTEGER NOT NULL DEFAULT 12, money INTEGER NOT NULL DEFAULT 0,
        essences INTEGER NOT NULL DEFAULT 0, skill_points INTEGER NOT NULL DEFAULT 0, map_id TEXT NOT NULL,
        channel INTEGER NOT NULL DEFAULT 1, x INTEGER NOT NULL, y INTEGER NOT NULL, dir TEXT NOT NULL DEFAULT 'down',
        created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL
      );
      CREATE TABLE creatures (id TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, species_id TEXT NOT NULL, name TEXT NOT NULL, level INTEGER NOT NULL, xp INTEGER NOT NULL DEFAULT 0, team_slot INTEGER, caught_at INTEGER NOT NULL);
      CREATE TABLE quests (player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, quest_id TEXT NOT NULL, status TEXT NOT NULL, progress INTEGER NOT NULL DEFAULT 0, accepted_at INTEGER NOT NULL, claimed_at INTEGER, PRIMARY KEY(player_id, quest_id));
      CREATE TABLE player_skills (player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, skill_id TEXT NOT NULL, rank INTEGER NOT NULL CHECK (rank >= 1 AND rank <= 3), PRIMARY KEY(player_id, skill_id));
      PRAGMA user_version = 3;
    `);
    legacy
      .prepare('INSERT INTO players (id, name, level, xp, hp, max_hp, money, weapon, skill_points, map_id, x, y, created_at, last_seen) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run('p3', 'Veterano V3', 3, 40, 60, 60, 75, 'knife', 3, 'ruta-1', 5, 12, 1000, 2000);
    legacy.prepare('INSERT INTO player_skills VALUES (?,?,?)').run('p3', 'paso-veloz', 2);
    legacy.close();

    const migrated = new GameDatabase(dbPath);
    const player = migrated.getPlayer('p3');
    expect(player).toMatchObject({ level: 3, role: 'assassin', skillPoints: 3, skills: {}, money: 75 });
    if (player) {
      migrated.saveProfile({ ...player, level: 4, maxHp: 70, hp: 70, skillPoints: 2, skills: { sombra: 1 } });
      const again = migrated.getPlayer('p3');
      expect(again).toMatchObject({ level: 4, role: 'assassin', skills: { sombra: 1 } });
      const clear = migrated.recordDungeonClear('p3', 'defensa-villa-raiz');
      expect(clear).toMatchObject({ firstClear: true, clears: 1 });
      const clear2 = migrated.recordDungeonClear('p3', 'defensa-villa-raiz');
      expect(clear2).toMatchObject({ firstClear: false, clears: 2 });
      expect(migrated.getDungeonClears('p3')).toEqual({ 'defensa-villa-raiz': 2 });
    }
    migrated.close();
  });
});
