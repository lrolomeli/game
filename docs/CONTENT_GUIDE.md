# Guía de contenido

Recetas para añadir contenido sin tocar el motor. Después de cualquier cambio ejecuta:

```bash
npm run validate:content   # comprueba referencias, ids, salidas, habilidades…
npm test                   # reglas + integración
npm run typecheck
```

`validateContent()` (en `packages/shared/src/validation.ts`) también se ejecuta al arrancar el servidor: si algo es incoherente, el proceso falla con la lista de problemas.

## Añadir una criatura

1. Crea `packages/shared/src/content/creatures/<id>.ts` con un `SpeciesDef` (id, nombre, tipo, rol, descripción, habilidad automática y estadísticas). Usa `BASE_SKILL` de `./base`.
2. Añade el id a la unión `SpeciesId` de `packages/shared/src/types.ts` y al array `SPECIES_LIST` de `content/creatures/index.ts`.
   - El **orden** de `SPECIES_LIST` determina el sorteo del compañero inicial; añade al final para no alterar sorteados existentes.
3. Si aparece en salvajes, añádelo a `encounterTable` del mapa correspondiente (o a las oleadas de una mazmorra).
4. Añade su arte (`battle_<id>.png` y `ow_<id>.png`) al generador y regenera con `npm run assets` (o copia los PNG en `apps/client/public/assets`).
5. `validateContent()` verificará que rol y habilidad coinciden, que tiene estadísticas válidas y que los mapas que lo usan existen.

## Añadir un mapa

1. Crea `packages/shared/src/content/maps/<id>.ts` con un `GameMapDef`:
   - `tiles`: rejilla de caracteres del `TILE_LEGEND` (`content/tiles.ts`), `width`/`height` coherentes.
   - `region` y `theme`: ids existentes en `content/regions.ts` / `content/themes.ts`.
   - `spawn` transitable, `exits` con destino y llegada transitables, `npcs` y `nodes` sobre casillas válidas.
   - `encounterTable` con especies existentes; si hay encuentros, `maxWild`, `spawnIntervalMs` y `wildTtlMs` positivos y al menos una casilla de hierba alta (`','`) lejos del spawn.
   - `instanceOnly: true` si el mapa sólo existe dentro de una mazmorra (no sale en «mapas disponibles» por nivel ni en la validación de regiones como mapa de mundo). `plaza-sitiada` es el ejemplo: arena 24×18 con el altar en `K`.
2. Añade el id a la unión `MapId` de `types.ts`, impórtalo en `content/maps/index.ts` y regístralo en `MAPS`.
3. Añade el mapa a `mapIds` de su región en `content/regions.ts` (salvo los `instanceOnly`).
4. Conecta salidas desde/hacia otros mapas (con `requiredLevel`). Los portales se conservan por canal.
5. Opcional: nueva música en `content/music.ts` (y `npm run audio:import`), nuevos NPCs (necesitan sprite en `BootScene`) o nodos.

## Añadir un tema o una región

- **Tema** (`content/themes.ts`): añade una entrada a `THEMES` con `tileset` y `palette`. Los mapas lo referencian por id en `theme`.
- **Región** (`content/regions.ts`): añade una entrada a `REGIONS` con `themeId`, `mapIds`, `levelRange`, `music` y `difficulty`. Cada mapa de la región debe declarar `region: '<id>'`.
- **Dificultad de la región:** `difficulty: { wildHpMultiplier, wildDamageMultiplier }`. `wildMaxHp` aplica el multiplicador de vida al crear salvajes y `wildAttackDamage` aplica el de daño; `validation.ts` exige ambos > 0. La región actual usa `1.75` y `1.15`.
- Con los sistemas actuales, una región nueva se crea sólo con datos + assets (tileset/PNG) y, si hace falta, ampliando las uniones `MapId`/`MusicId` de `types.ts`.

## Añadir un rol

Los roles viven en `packages/shared/src/content/roles.ts` (`ROLES`, `ROLE_IDS`, `ROLE_BY_WEAPON`). Cada `RoleDef` tiene id, nombre, `combatRole` (Tanque, Sanador, DPS…), lema, descripción, color y **arma de rol** (`weapon`).

1. Añade el id a `RoleId` en `types.ts`, su entrada en `ROLES`, a `ROLE_IDS` y a `ROLE_BY_WEAPON`.
2. Crea su rama en `content/skills/<rol>.ts` y regístrala en `ROLE_SKILLS` e `SKILLS` (`content/skills/index.ts`).
3. Si el rol usa un arma nueva: añádela a `WeaponId`, a `WEAPONS` en `content/weapons.ts` (con `baseDamage`, `cooldownMs`, `range`, `pattern`), su icono `weapon_<id>.png` y su rama de ataque en `weaponTargetIds`.
4. Las **pruebas de rol** se generan solas en `content/quests.ts` a partir de `TRIAL_ROLES` (añade el rol a ese array): crean `prueba-<rol>` a nivel 3 con `trialRole` y `rewardRoleWeapon: true`, visibles sólo tras aceptarlas con la Maestra Eira (`visibleQuestsFor`).
5. El registro del cliente y el HUD leen `ROLES` para pintar tarjetas, barras y el modal `K`; no hay que tocar `ui.ts` si los efectos son existentes.

## Añadir una mazmorra

1. Crea `packages/shared/src/content/dungeons/<id>.ts` con un `DungeonDef` (ver `content/dungeons/types.ts`):
   - `arenaMapId`: mapa `instanceOnly` de la arena; `altar` con `{x, y, maxHp}` sobre una casilla transitable especial (`K` en `plaza-sitiada`).
   - `spawnPoints` para las oleadas (las puertas `G`/`g`), `waves[]` con `{speciesId, count}` por oleada, `boss` opcional `{speciesId, name, level}`.
   - `requiredLevel`, `minParty` (1–6), `maxParty` (5, o 6 sólo en `santuario-abisal`), `recommendedParty`, `startDelayMs`, `waveDelayMs`, `timeLimitMs`.
   - `challenges: [asedio|exploracion|sigilo|fuerza|traslacion|precision|salas, ...]` (uno por nivel). Las pruebas `sigilo/fuerza/traslacion/precision` exigen la capacidad de clase correspondiente al entrar (`ROLE_CAPABILITY` en `systems/dungeon.ts`); `salas` exige las cuatro. `exploracion` no tiene oleadas: se resuelve el sello/rocas/sendero y se abre el portal.
   - `rewards` (`xp`, `money`, `essences`, `animabolas`) y `firstClearBonus` (recompensa extra la primera vez, guardada en `player_dungeon_clears`).
2. Regístralo en `content/dungeons/index.ts` (`DUNGEONS`, `DUNGEON_BY_ID`, `getDungeon`).
3. Coloca un NPC `kind: 'dungeon'` en el mapa de entrada y asígnale `dungeonId` (Capitán Dorn en Villa Raíz abre `defensa-villa-raiz`).
4. `validateContent()` comprueba arena existente, altar y puntos de aparición transitables, especies de oleadas/jefe existentes y coherencia de la party (2–5, recomendada dentro del rango).
5. El escalado por tamaño de party y nivel medio está en `systems/dungeon.ts` (`dungeonScaling`, `scaledEnemyCount`, `canEnterDungeon`); las constantes de oleadas, amenaza y penalización de XP también viven ahí (`DEATH_XP_PENALTY_FRACTION = 0.1`).

## Añadir una misión

1. Añade un `QuestDef` a `QUESTS` en `packages/shared/src/content/quests.ts`: `kind` (`hunt`, `capture`, `gather`), `mapId`, `requiredLevel`, `targetCount` y recompensas. Las **pruebas de rol** no se escriben a mano: se generan en `ROLE_TRIAL_QUESTS` (7) y `ALL_QUESTS` = `QUESTS` + `ROLE_TRIAL_QUESTS`; `visibleQuestsFor` oculta las pruebas hasta que están aceptadas.
2. No hace falta tocar el servidor:
   - `systems/quests.ts` la ofrece en el diario/tablón (`available`/`locked` según nivel), la acepta y la entrega desde cualquier lugar; las pruebas de rol exigen estar junto a la Maestra Eira (`trainer`) al aceptar y al entregar.
   - `progressCombatQuests` avanza misiones de caza/captura del mapa al derrotar/capturar, y el servidor comparte ese progreso con la party en la misma sala (`shareCombatQuestProgress`).
   - `collectForGatherQuest` avanza la recolección activa del mapa al recoger bayas.
3. Las recompensas (monedas, animabolas, XP, puntos de habilidad por nivel y, en las pruebas, el arma del rol) y los avisos se aplican en `claimQuest`.
4. Nuevos tipos de objetivo: añade el valor a `QuestKind`, un helper de progreso en `systems/quests.ts` y una llamada desde el evento de juego correspondiente.

## Añadir o cambiar una habilidad

Todo vive en `packages/shared/src/content/skills/`:

- `universal.ts`: 1 habilidad para cualquier rol, **Paso Veloz**, ranura 0 (tecla `1`).
- `warrior.ts`, `cleric.ts`, `assassin.ts`, `sorcerer.ts`, `archer.ts`, `gunslinger.ts`, `summoner.ts`: una rama por rol con **8 habilidades**: 4 activas en barra (`hotbarSlot` 1–4), 1 insignia (`hotkey: '6'`), 1 **utilidad de mazmorra** (`utility: true`, `hotkey: '7'`, fuera de la barra) y 2 pasivas. La utilidad aporta la capacidad de clase: Guerrero `coloso` (fuerza), Asesino `sigilo` (sigilo), los tres magos traslación con ids propios `traslacion-*` (traslación) y Arquero/Pistolero `tiro-sellado`/`disparo-sellado` (precisión). Sus valores por rango son duración en ms (sigilo/coloso) o alcance en casillas (traslación/precisión).
- `helpers.ts`: `activeSkill()` y `passiveSkill()` con valores por defecto (rango máximo 3, etc.).
- `index.ts`: registros `SKILLS` (43), `SKILL_BY_ID`, `ROLE_SKILLS`, `getSkill`, `skillsForRole`, `skillBelongsToRole`.

Cada `SkillDef` declara:

| Campo | Notas |
|---|---|
| `id`, `name`, `short`, `color` | El `short` (2 letras) es el icono de la barra y del modal |
| `classId` | `'universal'` o el id del rol |
| `kind` | `'active'` (barra) o `'passive'` (siempre activa si está aprendida) |
| `unlockLevel`, `maxRank` | Activas en 1/2/3/5; pasivas en 4/7; rango máximo 3 |
| `cooldownMs` / `cooldownByRank` | Si existe `cooldownByRank`, manda (un valor por rango) |
| `hotbarSlot`, `target` | `self`, `direction` (obligatoria para patrones direccionales), `party` (afecta al grupo) o `ally_downed` (revivir) |
| `effects[]` | Cada efecto tiene `values[]` (uno por rango) y, si aplica, `durationMs`, `pattern`, `maxTargets` |

Tipos de efecto soportados:

- **Activos:** `haste` (multiplicador de velocidad), `heal_over_time` (HP por segundo), `damage_buff` (multiplicador de daño), `shield` (absorción), `damage_reduction` (reduce el daño recibido un %), `taunt` (radio de provocación; los enemigos te fijan como objetivo y tu amenaza sube), `summon` (crea un espíritu aliado temporal, p. ej. espíritu espinillo 15 s con poder ×1/1,35/1,7), `revive` (devuelve a un compañero caído con un % de su vida máxima; sólo Clérigo), `special_attack` (patrón: `around1`, `around2`, `front1`, `line1`, `line_pierce4`, `splash_line`, `cone4`).
- **Pasivos:** `max_hp`, `weapon_damage`, `cooldown_reduction`, `capture_bonus`, `healing_received`.

Los poderes de grupo (`target: 'party'`) se aplican al lanzador y a los miembros de su party vivos de la misma sala: cada uno recibe su propio buff/escudo/regeneración con la fuente del lanzador. La UI y los textos de efectos (`skillEffectsText`) se generan desde los datos.

- **UI y textos:** `skillsForRole` alimenta el modal `K`, la barra `1`–`5` y los textos de efectos. No hay que tocar `ui.ts` para añadir una habilidad con efectos existentes.
- **Servidor:** `learnSkill` valida y muta el perfil (puntos, rango y HP máximo si es `max_hp`). `handleAbilityCast` aplica efectos (incluidos `taunt`, `summon`, `revive` y los de grupo), resuelve `special_attack` y difunde `ability:cast` con el payload correspondiente; `tickPlayerEffects` avanza regeneración y caduca buffs; `tickWild`/`tickDungeonWild` usan la amenaza y el taunt.
- **Cliente:** `WorldScene.handleAbilityCast` reproduce los FX según `kind`/campos; un patrón nuevo necesita su rama visual en `playSpecialFx` (y su etiqueta en `PATTERN_LABEL` de `systems/skills.ts`). Las invocaciones se dibujan a partir de `summon:spawned/removed/attacked`.

Para una **clase/rol nuevo** (arma nueva) hacen falta además: `RoleId`/`WeaponId`, definición en `content/roles.ts` y `content/weapons.ts`, su archivo de rama en `content/skills/`, el icono `weapon_<id>.png` y su rama de ataque en `weaponTargetIds`.

## Añadir música

1. Copia el OGG a `apps/client/public/audio/` (o usa `npm run audio:import`; cada pista puede indicar su propio `source` en `MUSIC_TRACKS`, o forzar uno con `--source=…`).
2. Añade la pista a `MUSIC_TRACKS` en `content/music.ts` y amplía `MusicId`/`MapMusicId` en `types.ts`. Para mazmorras y zonas avanzadas el generador tiene el mood `dungeon` (`--mood dungeon`).
3. Asígnala a un mapa (`music`) o a una región.

## Añadir un NPC o una salida

- Los NPCs se declaran en `npcs` del mapa con `kind`: `board`, `healer`, `shop`, `forge`, `trainer`, `dungeon` o `chronicler` (el Cronista de Mazmorras de Villa Raíz abre la ficha de cualquier mazmorra con sus 3 pruebas, clases obligatorias y pistas). El servidor valida la cercanía para curar/comprar/forjar/aprender, aceptar o entregar pruebas de rol (junto a la Maestra Eira) o entrar en una mazmorra (junto al Capitán Dorn). El tablón sólo abre la vista de misiones; aceptar y entregar misiones normales es remoto.
- Las salidas se declaran en `exits` con `toMapId`, `toX`, `toY`, `toDir` y `requiredLevel`.
- Los nodos de bayas se declaran en `nodes`; el servidor los regenera con `nodeRespawnMs` (45 s por defecto).

## Dónde tocar el equilibrio

- Daño de armas, forja y patrones: `content/weapons.ts`, `systems/combat.ts`. El **Arma de aprendiz** (`basic`) es la común a todos los roles hasta superar su prueba; la forja la rechaza (`BASIC_WEAPON`) y las armas de rol se mejoran con las mismas recetas.
- Daño/XP/niveles: `systems/progression.ts`, `rules.ts`. El bono de XP de party (`partyXpMultiplier`: +10 % por miembro extra, máx. ×1,5 con 6) está en `systems/party.ts`.
- Amenaza y taunt: `addThreat`, `roleThreatMultiplier` (Guerrero ×1,6, Clérigo ×0,7), `TAUNT_MS` y `pickDungeonTarget` en `apps/server/src/game-server.ts`. Las curas generan amenaza ×0,5; el taunt fija objetivo 5 s; sin amenaza los enemigos de mazmorra marchan al altar.
- Mazmorra: `systems/dungeon.ts` (`dungeonScaling` con ×1,35 HP/×1,25 daño con 2 héroes y «Muy difícil»; ×1,0/×1,0 y «Equilibrada» con 4; `DEATH_XP_PENALTY_FRACTION = 0.1`), oleadas/altar/tiempos en `content/dungeons/defensa-villa-raiz.ts`.
- Salvajes: IA en `apps/server/src/game-server.ts` (radio de enfado, tiempos de ataque/paso, calma) y `systems/combat.ts` (`nextChaseStep`).
- Puntos de habilidad: `awardPlayerXp` suma +1 por nivel; los personajes nuevos empiezan con 1; la migración v3→v4 hace **respec total** (`skill_points = level`, borra `player_skills`).
- Acceso: la clave de acceso (4–32 caracteres sin espacios) se valida en el servidor (`isValidPin` en `rules.ts`) y se cifra con scrypt + sal en `apps/server/src/game-server.ts` (`hashPin`/`verifyPin`, usando `getPlayerPin`/`setPlayerPin` de `db.ts`). El cliente solo envía `pin` en `hello` (al crear o con `login: true`); nunca se devuelve al cliente.
- Música y arte: `content/music.ts`, `tools/generate-assets.ts`.

## Migraciones de base de datos

`apps/server/src/db.ts` inspecciona las columnas de `players` para decidir la migración:

- Sin tabla `players` → esquema v5 nuevo.
- Sin columna `weapon` → base v1: se reconstruye a v5 (equipo/mochila, género hombre, espada nivel 1, 1 punto de habilidad).
- Sin columna `skill_points` → base v2: `ALTER TABLE players ADD COLUMN skill_points`, `skill_points = level`, tabla `player_skills`.
- Sin columna `role` → base v3: `ALTER TABLE players ADD COLUMN role`, se **deriva del arma** (`sword`→warrior, `staff`→cleric, `knife`→assassin, `wand`→sorcerer, `bow`→archer, `gun`→gunslinger, `stars`→summoner; `basic`→warrior), se hace respec total (`skill_points = level`, `DELETE FROM player_skills`) y se crea `player_dungeon_clears`.
- Sin columna `pin_hash` → base v4: `ALTER TABLE players ADD COLUMN pin_hash` y `pin_salt` (clave de acceso cifrada con scrypt; los personajes antiguos la fijan al entrar por primera vez con «Ya tengo personaje»).

Para una v6: añade la migración correspondiente en `initialize()` y actualiza `SCHEMA_VERSION`.
