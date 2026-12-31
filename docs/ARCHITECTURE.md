# Arquitectura de Vínculo de Raíz

Este documento describe cómo está organizado el juego para crecer a nuevas regiones, ciudades, criaturas, roles, habilidades, mazmorras y partys sin tocar el motor. La regla general es:

> **El contenido son datos; el motor son sistemas genéricos.**

## Capas

```text
packages/shared/src/
├── types.ts                 # Tipos base (perfiles, roles, party, dungeon, efectos, habilidades, mapas…)
├── protocol.ts              # Mensajes cliente↔servidor, validación y parseo
├── rules.ts                 # Reglas base (niveles, nombres, stats de criaturas, PRNG)
├── content/                 # DATOS del juego (cada carpeta tiene su index.ts de registro)
│   ├── tiles.ts             # Leyenda de tiles y orden del tileset
│   ├── themes.ts            # Temas visuales (tileset + paleta) por región
│   ├── regions.ts           # Regiones: mapas, tema, música y rango de niveles
│   ├── roles.ts             # 7 roles de batalla (Guerrero, Clérigo, Asesino, Hechicero, Arquero, Pistolero, Invocador)
│   ├── weapons.ts           # Arma de aprendiz (basic) + 7 armas de rol, mejoras y packs de animabolas
│   ├── skills/              # Habilidades: universal (Paso Veloz) + una rama de 6 por rol (7×6 + 1 = 43)
│   ├── creatures/           # Una criatura por archivo + index.ts
│   ├── maps/                # Un mapa por archivo + helpers + index.ts (plaza-sitiada es instanceOnly)
│   ├── dungeons/            # types.ts + defensa-villa-raiz.ts + index.ts
│   ├── quests.ts            # 7 misiones + 7 pruebas de rol generadas (ROLE_TRIAL_QUESTS) + visibleQuestsFor
│   └── music.ts             # Manifiesto de pistas
├── systems/                 # LÓGICA pura y reutilizable (sin Node ni DOM)
│   ├── combat.ts            # Patrones de arma/ataque especial, daño, captura, BFS
│   ├── progression.ts       # XP, niveles, puntos de habilidad, recompensas
│   ├── skills.ts            # Aprender, costes, pasivas, enfriamientos, textos, hotbar por rol
│   ├── quests.ts            # Aceptar/entregar/progresar misiones, pruebas de rol, visibilidad
│   ├── party.ts             # Tamaños 2–5, bonus de XP (+10 % por miembro, máx. ×1,4)
│   └── dungeon.ts           # Escalado por party/nivel, entrada válida, penalización de muerte (−10 % XP)
├── validation.ts            # validateContent(): coherencia de todo el contenido
└── index.ts                 # API pública plana (`@game/shared`)

apps/server/src/
├── index.ts                 # Entrada: env, validación de contenido, cierre limpio
├── game-server.ts           # Orquestador: HTTP/WS, salas, sesiones, partys, mazmorras, combate, tick
├── db.ts                    # GameDatabase + migraciones versionadas (v1→v5)
└── static.ts

apps/client/src/
├── main.ts                  # App: red, estado de efectos/cooldowns, party/dungeon, GameBridge, música
├── ui.ts                    # Cabina DOM: registro por rol, HUD, diario, habilidades, party, trainer, mazmorra, resultado
├── bridge.ts                # Contrato escenas ↔ App y nombres de eventos
├── audio.ts / net.ts
├── scenes/
│   ├── BootScene.ts         # Precarga de assets y animaciones
│   └── WorldScene.ts        # Tilemap, jugadores, remotos, salvajes, invocaciones, combate, FX
└── style.css

tests/
├── rules.test.ts            # Contenido, sistemas y validación (33 tests, sin red)
└── server.test.ts           # Integración con servidor real + WebSocket + SQLite (24 tests)
```

## Contenido y registros

- **Roles** (`content/roles.ts`): `ROLES`, `ROLE_IDS`, `ROLE_BY_WEAPON`, `getRole`, `roleWeapon`. El rol se elige en el registro y no cambia; define el árbol de habilidades, el rol de combate (Tanque/Sanador/DPS/Invocador) y el arma que se obtiene al superar su prueba de nivel 3.
- **Armas** (`content/weapons.ts`): `basic` (Arma de aprendiz, 5 daño / 320 ms) para todos los personajes nuevos y las 7 armas de rol (`sword`, `staff`, `knife`, `wand`, `bow`, `gun`, `stars`). La forja rechaza `basic` (`BASIC_WEAPON`) y mejora las armas de rol con las recetas de siempre.
- **Mapas** (`content/maps/*.ts`): cada mapa es un `GameMapDef` puro (tiles, salidas, NPCs, nodos, encuentros, música, `region`, `theme`, nivel, `instanceOnly`). `content/maps/index.ts` los ensambla en `MAPS` y expone consultas genéricas (`getMap`, `isWalkable`, `exitAt`, `getWildSpawnPoints`, `getUnlockedMaps` que excluye `instanceOnly`…). El motor nunca ramifica por nombre de mapa.
- **Regiones y temas** (`content/regions.ts`, `content/themes.ts`): una región agrupa mapas de mundo, tema, música, rango de niveles y **dificultad de salvajes** (`difficulty: { wildHpMultiplier, wildDamageMultiplier }`; Valle de Raíz usa 1,75 y 1,15). `difficultyForMap(mapId)` la expone.
- **Criaturas** (`content/creatures/*.ts`): un archivo por criatura; el orden de `SPECIES_LIST` importa porque el compañero inicial se sortea con el RNG.
- **Habilidades** (`content/skills/*.ts`): `universal.ts` (Paso Veloz, ranura 0) y una rama de 6 por rol (`warrior`, `cleric`, `assassin`, `sorcerer`, `archer`, `gunslinger`, `summoner`) con 4 activas (niveles 1/2/3/5 → ranuras 1–4; al menos 2 con `target: 'party'`) y 2 pasivas (niveles 4/7). 43 habilidades en total. Los efectos son genéricos: `haste`, `heal_over_time`, `damage_buff`, `shield`, `damage_reduction`, `taunt`, `summon`, `revive`, `special_attack` y pasivas `max_hp`, `weapon_damage`, `cooldown_reduction`, `capture_bonus`, `healing_received`.
- **Misiones** (`content/quests.ts`): 7 misiones normales + 7 **pruebas de rol** generadas desde `TRIAL_ROLES` (`prueba-<rol>`, nivel 3, `trialRole`, `rewardRoleWeapon`, recompensa 80 monedas + 2 animabolas + 60 XP + 40 XP equipo). `ALL_QUESTS` y `QUEST_BY_ID` incluyen ambas; `visibleQuestsFor(profile)` oculta las pruebas hasta que están aceptadas. `systems/quests.ts` valida aceptar/entregar (las pruebas exigen proximidad a la Maestra Eira) y aplica recompensas incluido el arma del rol.
- **Mazmorras** (`content/dungeons/`): `DungeonDef` con arena (`plaza-sitiada`, 24×18, altar en (11,8) con 450 HP, puertas en (1,8)(22,8)(1,9)(22,9)), 4 oleadas + jefe `Musgolín Ancestral` Nv.6 (HP ×3), `startDelayMs` 5 s, `waveDelayMs` 4,5 s, `timeLimitMs` 300 s, `requiredLevel` 2, party 2–5 (recomendada 4), recompensas 150 XP / 90 monedas / 2 esencias / 3 animabolas y `firstClearBonus` (+120 monedas, +2 esencias, +3 animabolas).
- **Validación** (`validation.ts`): `validateContent()` detecta ids duplicados, referencias rotas (mapas, especies, música, temas, regiones, mazmorras), salidas no transitables, NPCs sobre tiles sólidos, misiones imposibles, roles sin rama completa, poderes de grupo insuficientes, mazmorras incoherentes o habilidades con valores/ranuras inválidas. Se ejecuta en `npm test`, en `npm run validate:content` y al arrancar el servidor. Salida actual: 5 mapas, 7 criaturas, 7 roles, 43 habilidades, 7 misiones + 7 pruebas de rol, 1 mazmorra, 10 pistas, 1 región, 1 tema.

## Sistemas compartidos (`packages/shared/src/systems`)

Son funciones puras (sin red ni fs) que usan tanto el servidor como el cliente:

| Módulo | Responsabilidad |
|---|---|
| `combat.ts` | `weaponTargetIds`, `specialAttackTargets` (área, línea, perforante, explosión, cono), `rollWeaponDamage`, daño de criaturas/salvajes (`wildAttackDamage` con multiplicador regional), `fieldCaptureChance` (+ bono de captura), `nextChaseStep` (BFS). En `rules.ts`, `wildMaxHp` aplica el multiplicador de vida a `statsFor` |
| `progression.ts` | `awardPlayerXp` (con bono de HP máximo y +1 punto por nivel), `awardXp`, `huntRewards`, `unlocksAtLevel`, `unlockNotices` |
| `skills.ts` | `canLearnSkill`/`learnSkill`, `skillCooldownMs`, `skillCooldownWithPassives`, `passiveTotals`, `maxHpWithSkills`, `activeHotbarSkills` (5 activas: Paso Veloz + 4 del rol), `skillEffectsText`, `canCastSkill`, `skillDamageMultiplier` |
| `quests.ts` | `questAvailability`, `questBoard`, `acceptQuest`, `claimQuest`, `progressCombatQuests`, `collectForGatherQuest`, `visibleQuestsFor` |
| `party.ts` | `MAX_PARTY_SIZE` 5, `MIN_PARTY_SIZE` 2, `partyXpMultiplier`, `partyXpBonusPercent` |
| `dungeon.ts` | `DEATH_XP_PENALTY_FRACTION` 0,1, `applyDeathXpPenalty` (nunca baja de nivel), `dungeonScaling` (tamaño 2→×1,35 HP/×1,25 daño «Muy difícil»; 4→×1,0/×1,0 «Equilibrada»; 5→«Cómoda»; ajuste por nivel medio ±0,7–1,5), `scaledEnemyCount`, `canEnterDungeon` (`PARTY_REQUIRED`, `PARTY_TOO_SMALL`, `PARTY_FULL`, `LEVEL_TOO_LOW`) |

Ventaja: las mismas fórmulas y reglas se usan en servidor (autoridad), cliente (tooltips, barra, diario, promesa de captura, modal de mazmorra) y tests unitarios.

## Servidor

`GameServer` es el orquestador de una única sala por `mapa:canal` (y de salas instanciadas `dungeon:<runId>` para cada incursión):

1. **Entrada/autenticación:** `hello` tiene tres caminos según el token y `login`: (a) si el token existe en SQLite, reconecta sin clave; (b) con `login: true` entra en un personaje existente por nombre (sin distinguir mayúsculas) + `pin`, comparando contra `pin_hash`/`pin_salt` (scrypt + sal, `timingSafeEqual`); si el personaje es anterior a las claves (columnas `NULL`), guarda la clave indicada y avisa con un `notice`; errores `PLAYER_NOT_FOUND`, `WRONG_PIN`, `BAD_PIN`, `ALREADY_ONLINE`; (c) si no, crea un personaje nuevo con `role` obligatorio, `pin` obligatorio (4–32 caracteres sin espacios, `BAD_PIN` si falta) y `weapon: 'basic'`. En todos los casos valida el canal, normaliza habilidades (sólo ids válidos de su rol y rango 1..3), recalcula HP máximo con pasivas y persiste.
2. **Mensajes:** `parseClientMessage` valida la forma; el `switch` despacha a handlers por dominio (`handleMove`, `handleAttack`, `handleAbilityLearn`, `handleAbilityCast`, `handleQuestAccept`, `handleQuestClaim`, `handlePartyInvite`, `handleDungeonEnter`, etc.).
3. **Combate:** el daño del arma se multiplica por pasivas (`weapon_damage`) y buffs activos (`damage_buff`). Los ataques especiales usan `specialAttackTargets` y el multiplicador de la habilidad. Los golpes nunca retrasan los relojes de un salvaje ya enfadado. Al crear salvajes (`createWild`) se usa `wildMaxHp` con la dificultad de la región, y sus golpes usan `wildAttackDamage(..., difficulty.wildDamageMultiplier)`.
4. **Efectos del héroe (por sesión, con fuente):**
   - `haste`: multiplica la recarga del cubo de movimiento del servidor (`MOVE_REFILL_PER_SECOND × haste`); el cliente reduce la duración del paso (`STEP_MS / haste`).
   - `heal_over_time`: ticks de 1 s hasta la duración; el servidor cura, persiste y emite `ability:cast` con `tick: true`.
   - `damage_buff`: multiplica el daño de arma y de ataques especiales.
   - `shield`: absorbe daño de salvajes antes que el HP (comparte ranura con el escudo de Charquito).
   - `damage_reduction`: reduce el daño recibido (Muro de Escudos, Cobertura).
   - `taunt` (instantáneo): fija `wild.tauntedBy` 5 s en los enemigos dentro del radio y les suma amenaza; `summon`: crea un espíritu aliado temporal (`summonId`, 15 s, escala con el rango) que ataca en el tick; `revive`: revive a un compañero caído de la party con un % de su vida máxima.
   - Los poderes `target: 'party'` se aplican al lanzador y a los miembros vivos de su party en la misma sala, cada uno con su propio efecto y fuente (`sourceId`). Los efectos del mismo tipo se reemplazan por fuente; se limpian al morir, cambiar de mapa o reconectar. Los enfriamientos y efectos se envían al dueño con `effects:updated`.
5. **Habilidades:** `ability:learn` (aprender/mejorar rango; valida rol, nivel, rango máximo y puntos), `ability:cast` (valida aprendizaje, tipo activo, dirección si aplica, objetivo si es `ally_downed` y enfriamiento con reducción pasiva). Los enemigos derrotados por habilidades reparten las mismas recompensas y progresan misiones.
6. **Amenaza, taunt y caídos:** el daño genera amenaza (`×1,6` Guerrero, `×0,7` Clérigo, `×1` resto) y la curación `×0,5`; `Provocar` fija objetivo 5 s. Sin amenaza, los enemigos de mazmorra marchan al altar y lo golpean; el jefe persigue al héroe vivo más cercano y pulsa cada 9 s. Al llegar a 0 HP en mazmorra el personaje queda **caído** (`downed`, no puede actuar), pierde un 10 % de la XP del nivel actual (aviso `Pierdes N XP…`, nunca baja de nivel) y sólo un Clérigo con `Resurrección` puede levantarlo; si todo el grupo cae (o el altar llega a 0 o se agota el tiempo) termina la incursión en derrota. En mundo abierto no hay penalización: reaparece curado en Villa Raíz.
7. **Partys:** `party:invite` (por nombre, errores `SELF_INVITE`, `PLAYER_NOT_FOUND`, `ALREADY_IN_PARTY`, `TARGET_IN_PARTY`, `PARTY_FULL`), caduca a los 30 s; `party:respond` acepta/rechaza; `party:leave` y `party:kick` (sólo líder). Las acciones de party se bloquean dentro de una mazmorra. El bonus de XP (`×1,1` por miembro, máx. ×1,4) se aplica a personaje y criaturas; el progreso de misiones de caza/captura se comparte con los miembros vivos de la party en la misma sala (`shareCombatQuestProgress`, avisando aunque el perfil no cambie). `party:updated` se difunde a todos los miembros.
8. **Mazmorra:** `dungeon:enter` valida proximidad al Capitán Dorn, `canEnterDungeon`, que nadie del grupo esté ya en una incursión y crea la sala `dungeon:<runId>` con el mapa `plaza-sitiada`; teletransporta a la party, restaura HP, anuncia `dungeon:state`. El tick (`tickDungeonRun`) lleva fases `starting` (5 s) → oleadas 1–4 con pausas de 4,5 s → jefe → `victory`/`defeat`; los enemigos se escalan con `dungeonScaling`; al terminar se reparten recompensas (XP con bonus de party, monedas, esencias, animabolas, `firstClearBonus` la primera vez con `recordDungeonClear`), se envía `dungeon:result` y todos vuelven a Villa Raíz. `onClose` limpia runs, partys, invocaciones y temporizadores.
9. **Misiones:** aceptar y entregar son remotos (diario); las pruebas de rol exigen estar junto a la Maestra Eira (13,8) al aceptar y entregar.
10. **Tick (250 ms):** regenera nodos, avanza efectos del héroe, actualiza salvajes (aggro, amenaza/taunt, BFS, ataque), invocaciones, avanza mazmorras, ejecuta habilidades automáticas del equipo y crea apariciones.

### Persistencia (`db.ts`)

- `SCHEMA_VERSION = 5`.
- Tablas: `players` (incluye `role`), `creatures`, `quests`, `player_skills` y `player_dungeon_clears(player_id, dungeon_id, clears, first_clear_at, last_clear_at)`.
- Migraciones por inspección de esquema: v1 (sin `weapon`) → reconstrucción v5; v2 (sin `skill_points`) → `ALTER TABLE` + `player_skills` + `skill_points = level`; v3 (sin `role`) → `ALTER TABLE players ADD COLUMN role`, rol derivado del arma, **respec total** (`skill_points = level`, borra `player_skills`) y creación de `player_dungeon_clears`; v4 (sin `pin_hash`) → `ALTER TABLE players ADD COLUMN pin_hash` y `pin_salt`. `PRAGMA user_version = 5`. La clave nunca sale de SQLite salvo como hash; `getPlayerPin()`/`setPlayerPin()` son los únicos accesos y `saveProfile()` no toca esas columnas.
- `saveProfile()` guarda en una transacción jugador (con rol), criaturas, misiones y habilidades. `recordDungeonClear()` actualiza `player_dungeon_clears` y devuelve si fue el primer claro. Los puntos y rangos sobreviven a recargas y reinicios; los buffs temporales no se guardan.

## Cliente

- **App (`main.ts`)** mantiene perfil, sala, **efectos activos y enfriamientos** con tiempos relativos desde el último `effects:updated`, estado de **party** y de **mazmorra**, invocaciones visibles y `downed`. Cada 100 ms empuja una vista a la UI para la barra de habilidades y los chips de efecto. Expone al mundo `getMoveSpeedMultiplier()`, `castAbility()` y el bloqueo `isWorldLocked` si el personaje está caído.
- **Registro por rol:** el paso 2 muestra las 7 tarjetas de rol (`data-role`) con su arma asociada; el personaje nuevo empieza con `basic` y obtiene su arma de rol al completar la prueba de la Maestra Eira.
- **UI DOM (`ui.ts`)**: cabina exterior a ancho completo (`#hud-top`, `#notice-bar`, `#stage`, `#hud-bottom`), **barra de party** con marcos de miembros (HP, rol, estado caído/desconectado), **resumen de mazmorra** (fase, oleada, HP del altar y cuenta atrás), **overlay de caído**, y modales: tablón, diario por secciones (las pruebas de rol no aparecen hasta aceptarlas), habilidades, mochila, bazar/forja, **trainer** (Maestra Eira: aceptar/entregar prueba y ver el arma), **party** (`P`: invitar por nombre con `#party-invite-form`, banner de invitación, expulsar, salir), **dungeon** (Capitán Dorn: dificultad estimada, requisitos y entrar) y **result** (résumen de la incursión). El formulario de invitación está enlazado en `bindEvents()` y envía `party:invite`.
- **WorldScene** dibuja el mundo y reproduce FX: ataques (incluidos `basic` y `staff`), habilidades de criaturas, embestidas de salvajes, `ability:cast` (aura de Furia, estelas de velocidad, burbuja de escudo, regeneración, torbellino, línea perforante, explosión, cono de estrellas, sombra, taunt) y **invocaciones** (`summon:spawned/removed/attacked`). Las teclas `1`–`5` lanzan la habilidad activa correspondiente en la dirección actual. El canvas usa `Phaser.Scale.RESIZE` dentro de `#game-root`; `cameraZoom()` fija zoom 3 hasta 1600 px de ancho y 4 en pantallas mayores (o más si el mapa lo exige) y se recalcula en `resize`.
- **Movimiento con prisa:** el paso local dura `STEP_MS / mult` y deja una estela; el servidor acepta el mismo ritmo porque su cubo se recarga con el mismo multiplicador.

## Protocolo (v6)

| Dirección | Mensaje | Uso |
|---|---|---|
| C→S | `hello {token,name,channel,gender,appearance,role,pin?,login?}` | Crear personaje (`pin` obligatorio), reconectar con el token de la pestaña o iniciar sesión (`login:true` + nombre + `pin`); `weapon` ya no se envía |
| C→S | `ability:learn {skillId}` / `ability:cast {skillId, dir?}` | Aprender o mejorar rango (1 punto) / lanzar habilidad activa |
| C→S | `party:invite {targetName}` / `party:respond {fromId, accept}` / `party:leave` / `party:kick {playerId}` | Gestión de party |
| C→S | `dungeon:enter {dungeonId}` | Entrar en una mazmorra con la party desde el NPC |
| S→C | `effects:updated {effects, cooldowns}` | Sólo al dueño: buffs/escudos con `remainingMs` y enfriamientos |
| S→C | `ability:cast {playerId, skillId, kind, hits?, heal?, shield?, haste?, damageBuff?, damageReduction?, taunted?, durationMs?, pattern?, color?, tick?, summoned?, revivedPlayerId?}` | Difusión a la sala para animaciones y daño |
| S→C | `party:updated {party \| null}` / `party:invited {fromId, fromName, fromRole}` | Estado de la party (miembros con rol, HP, mapa, `downed`, `online`) e invitación (caduca 30 s) |
| S→C | `dungeon:state {state}` / `dungeon:result {result}` | Fase, oleada, altar, enemigos y cuenta atrás / resumen final con recompensas y XP perdida |
| S→C | `summon:spawned {summon}` / `summon:removed {summonId, reason}` / `summon:attacked {summonId, ownerId, hits}` | Espíritus invocados (15 s) |
| S→C | `welcome {profile,room,serverTime,newCharacter,starter?}` | Perfil (incluye `role`, `downed`), instantánea de sala y compañero inicial si es nuevo |
| S→C | `profile {profile}` | Estado persistente actualizado (nivel, HP, XP, recursos, equipo, mochila, misiones) |
| S→C | `map:changed {room,serverTime}` | Cambio de mapa/sala |
| S→C | `player:joined/left/moved/faced/corrected`, `player:attacked`, `player:hurt` | Presencia, pasos, orientación, ataques y daño (el estado caído viaja en `profile`/`party:updated`; la reanimación en `ability:cast` con `revivedPlayerId`) |
| S→C | `wild:spawned/updated/moved/removed/attacked` | Apariciones, HP/aggro/taunt, persecución, retirada y embestida |
| S→C | `skill:triggered`, `capture:result`, `node:updated`, `notice`, `error` | Habilidad de criatura, captura, arbustos, avisos y errores de validación |

`PlayerProfile` incluye `role`, `skillPoints`, `skills: Record<skillId, rank>` y `downed`; `welcome` ya no entrega `weapon` para elegirla, sólo el perfil con su arma actual.

## Cómo seguir creciendo

1. **Añadir contenido:** seguir `docs/CONTENT_GUIDE.md` y ejecutar `npm run validate:content`.
2. **Añadir un tipo de efecto de habilidad:** ampliar `SkillEffectKind` en `types.ts`, el cálculo en `systems/skills.ts` (`passiveTotals`/`skillEffectsText`), el handler de servidor (`handleAbilityCast`) y, si necesita animación, `WorldScene.handleAbilityCast`. El resto (UI, validación) se adapta desde los datos.
3. **Añadir un rol:** `RoleId` + `ROLES` + `ROLE_IDS` + `ROLE_BY_WEAPON`, su rama en `content/skills/` (6 habilidades, ≥2 `party`), añadir el rol a `TRIAL_ROLES` y el icono del arma. Validación y tests comprueban la forma de cada rama.
4. **Extraer servicios del servidor:** los handlers de `GameServer` ya delegan la lógica de dominio en `systems/*`; el siguiente paso natural es mover salas/sesiones a `RoomManager`/`SessionRegistry`, partys a `PartyManager` y mazmorras a `DungeonManager`, sin cambiar el protocolo.
5. **Extraer componentes de UI:** las vistas del diario, habilidades, party y mazmorra ya se generan con métodos puros sobre `PlayerProfile`/`SkillDef`/`PartySnapshot`; se pueden mover a `ui/*-view.ts` sin cambiar el DOM ni los ids que usan los tests.
6. **Separar el generador de arte** (`tools/generate-assets.ts`) en módulos por tipo (tiles, jugadores, criaturas, NPCs, armas, FX) y compartir un manifiesto; hoy sigue siendo un único archivo.

## Pruebas

- `npm test`: 59 tests (33 de reglas/sistemas + 26 de integración con servidor real y SQLite en memoria).
  - Reglas: criaturas y compañeros, progresión y desbloqueos, armas (aprendiz + 7 de rol) y combate, BFS, captura, nombres y mapas (incluidos Maestra Eira y Capitán Dorn en el pueblo), 7 misiones + 7 pruebas de rol, música, validación (5 mapas, 7 roles, 43 habilidades, 1 mazmorra), forma de cada rama de rol (4 activas en 1/2/3/5, ≥2 de grupo, 2 pasivas, 5 en la barra), revive sólo en Clérigo / taunt sólo en Guerrero / summon sólo en Invocador, habilidades (aprender, pasivas, patrones), dificultad regional y escalado de mazmorra (2→Muy difícil ×1,35/×1,25; 4→Equilibrada), misiones remotas, prueba de rol y entrega del arma, bonus de XP de party y recolección.
  - Integración: registro con rol y clave (rechazo de clave ausente/corta y nombre duplicado), compañero aleatorio, **inicio de sesión con nombre + clave tras cerrar la sesión** (mismo héroe/equipo, `WRONG_PIN`, `PLAYER_NOT_FOUND`, `ALREADY_ONLINE`) y **personaje antiguo sin clave que la fija al entrar por primera vez**, presencia/canales, viaje y bloqueos de nivel, combate + captura + contraataque, equipo/mochila, habilidades de criaturas, derrota en mundo abierto (sin penalización), misiones, prueba de rol con Maestra Eira (aceptar junto a ella, 3 cazas en Bosque, reclamar `staff`), bazar/forja (rechazo de `basic`), **partys** (invitar/aceptar/expulsar/salir, errores `TARGET_IN_PARTY`/`NOT_LEADER`, bonus de XP ×1,1 y progreso compartido), **mazmorra** (requisitos y proximidad a Dorn, party de 2 nivel 2 que sufre oleadas y cae en derrota con −10 % XP y vuelta a Villa Raíz, taunt de Provocar arrastrando enemigos, resurrección del Clérigo) y migración/persistencia v5 (incluidas las claves).
- `npm run typecheck`, `npm run build`, `npm run validate:content`.
- E2E con Chromium y `GAME_RNG=zero` (guion temporal, no incluido en el repo; ver README).
