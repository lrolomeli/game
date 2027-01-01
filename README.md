# Vínculo de Raíz

MMORPG 2D casero en el navegador con estética GBA, mundo compartido y **sin PvP directo**. Ahora es un **MMORPG de acción con roles y partys**: eliges uno de los **7 roles de batalla** al registrarte, empiezas con el **Arma de aprendiz** y, al superar la **prueba de tu rol** con la Maestra Eira (nivel 3), obtienes el arma definitiva de tu rol (Espada, Báculo, Cuchillo, Varita, Arco, Pistola o Estrellas). Formas **partys de 2 a 6 héroes** para compartir XP y misiones, y entras en las **13 mazmorras instanciadas**: cada una combina oleadas, exploración y pruebas de clase (fuerza, sigilo, traslación o precisión) que exigen usar habilidades de utilidad concretas. Solo la más difícil, **Santuario Abisal**, exige 6 héroes.

El movimiento es **por casillas**, en 4 direcciones. Todo el HUD (localización, personaje, música, equipo, barra del héroe, party y mazmorra) vive en una **cabina exterior** para no tapar el mapa. El **diario (`Q`)** permite aceptar y entregar misiones desde cualquier lugar, las **habilidades del rol (`K`, teclas `1`–`5`)** se aprenden con puntos que se ganan en cada nivel, y la **party (`P`)** se gestiona con invitaciones por nombre.

| Villa Raíz con la cabina completa | Registro: elección de rol (7 roles) |
|---|---|
| ![Villa Raíz](docs/screenshots/pueblo.png) | ![Registro por rol](docs/screenshots/roles.png) |

| Caza y captura en Ruta 1 | Ruta 1 con Aliento Vital activo |
|---|---|
| ![Caza y captura](docs/screenshots/caza.png) | ![Ruta 1](docs/screenshots/ruta.png) |

| Equipo y mochila | Tablón de misiones |
|---|---|
| ![Mochila](docs/screenshots/mochila.png) | ![Tablón](docs/screenshots/tablon.png) |

| Bosque de Musgo | Forja de los nuevos mundos |
|---|---|
| ![Bosque de Musgo](docs/screenshots/bosque.png) | ![Forja](docs/screenshots/forja.png) |

| Diario de misiones (Q) | La misma cabina a 1024×768 |
|---|---|
| ![Diario de misiones](docs/screenshots/diario.png) | ![Cabina a 1024×768](docs/screenshots/cabina-1024.png) |

## Qué incluye

**Cliente (Phaser 3 + TypeScript + UI DOM)**
- Tilemap de 16 px con colisiones, movimiento por casillas en 4 direcciones y sprites de jugador con 4 frames por dirección.
- **Registro en 2 pasos**: personaje (nombre, Hombre/Mujer, 3 paletas, canal y **clave de acceso** de 4–32 caracteres) y **rol de batalla** (7 tarjetas con su arma asociada). Todos empiezan con el **Arma de aprendiz** (5 daño / 320 ms) y su rol es permanente. La pestaña **«Ya tengo personaje»** permite volver a entrar con nombre + clave tras cerrar sesión o desde otro navegador.
- **7 roles**: Guerrero (Tanque, Espada), Clérigo (Sanador, Báculo), Asesino (DPS cuerpo a cuerpo, Cuchillo), Hechicero (DPS mágico, Varita mágica), Arquero (DPS a distancia, Arco), Pistolero (DPS a distancia, Pistola) e Invocador (Estrellas, sustituye al antiguo Danzante).
- **7 criaturas** con sprites propios, nivel, XP y habilidad automática.
- **Combate de acción en el campo**: ataque con `Espacio`/`J`, efectos por arma (tajo, puñalada, orbe, flecha, bala, estrellas, rayo de báculo, golpe de aprendiz), barras de vida sobre los salvajes, números de daño, salvajes que se enfadan, persiguen y **contraatacan mientras siguen recibiendo golpes** (sin bloqueo por aturdimiento).
- **Captura con animabolas** al debilitar al salvaje (≤ 50 % de HP) y acercarse; probabilidad visible en el prompt.
- **Equipo de 3 + mochila**: gestión con `B` (equipar / guardar) validada por el servidor. Las criaturas del equipo no caminan por el mapa; sus habilidades se activan solas.
- **Personaje con nivel, XP, HP, rol, arma actual mejorable, monedas, animabolas y esencias**, además de **puntos de habilidad** (1 al crear el personaje y +1 por cada nivel). El nivel desbloquea mapas, misiones, forjas, habilidades y la prueba de rol (nivel 3).
- **Habilidades del rol (`K`)**: 1 universal (Paso Veloz, ranura 0) + 4 activas propias (niveles 1/2/3/5 → ranuras 1–4) + 2 pasivas (niveles 4 y 7), **43 habilidades** en total. Cada rol tiene **al menos 2 poderes de grupo** (`target: 'party'`). Efectos nuevos: reducción de daño, provocar (taunt), invocación de espíritu y resurrección (sólo Clérigo). Barra de 5 ranuras con teclas `1`–`5`, enfriamientos, chips de efectos activos y pasivas de daño/HP/captura/curación/enfriamiento.
- **Diario de misiones (`Q`)** con secciones de **listas para entregar**, **en curso**, **disponibles para aceptar** y bloqueadas por nivel; aceptar y entregar funcionan desde cualquier lugar. Las **pruebas de rol** no aparecen en el diario ni en el tablón hasta aceptarlas hablando con la **Maestra Eira** en Villa Raíz, y se entregan junto a ella.
- **Party (`P`)**: invitar por nombre (`#party-invite-form`), banner de invitación con Aceptar/Rechazar (caduca a los 30 s), lista de miembros con rol, nivel, mapa, HP y estados (caído/desconectado), expulsar (sólo líder) y salir. Barra de party en la cabina con marcos de los miembros.
- **Mazmorra "Defensa de Villa Raíz"**: se entra con el **Capitán Dorn** en Villa Raíz con una party de 2 a 5 héroes de nivel 2+ (es la mazmorra de asedio por oleadas). Sala instanciada `plaza-sitiada`, resumen de oleada/altar/tiempo, oleadas con enemigos escalados, jefe **Musgolín Ancestral**, altar con 450 HP que los enemigos atacan si no los provocas, **personajes caídos** (no pueden actuar) y **resurrección** del Clérigo, modal de resultado con recompensas y penalización de XP, y vuelta automática a Villa Raíz.
- **13 mazmorras con arquitectura propia:** cada mazmorra declara 3 pruebas (`asedio`, `exploracion`, `sigilo`, `fuerza`, `traslacion`, `precision` o `salas`). Las de capacidad exigen una clase concreta para poder entrar (`MISSING_CAPABILITY` si falta): el **Guerrero** aprende **Coloso** (absorbe el daño del grupo), el **Asesino** aprende **Sigilo** (invisible ante monstruos y pulsos letales), **Clérigo/Hechicero/Invocador** aprenden **Traslación** (saltan muros y bloqueos, hasta 3/4/5 casillas) y **Arquero/Pistolero** aprenden **Tiro/Disparo sellado** (activan sellos lejanos). Todas son habilidades aprendidas con la tecla `7` y escalan con su rango. Las **salas de clase** reparten a cada héroe en la zona de su capacidad; **Santuario Abisal** es la única que pide 6 héroes y las cuatro capacidades.
- **Multijugador** por canales: presencia, pasos, orientación, ataques, efectos de habilidades (incluidas las del héroe con `ability:cast`), invocaciones, partys y mazmorras compartidas en la sala. El servidor interpola los pasos remotos en cliente.
- **HUD en cabina exterior a ancho completo, fuera del canvas**: cabecera con localización/canal/online, personaje legible (retrato, nombre completo, rol, nivel, barras de HP/XP con números, arma y recursos), botones Habilidades/Misiones y música; **franja única de avisos** entre cabecera y mapa; pie con las 3 ranuras del equipo, chips de efectos, barra de 5 habilidades, mochila y controles. El mapa ocupa todo el ancho disponible y sólo muestra prompt contextual, etiquetas de salvajes y números de daño; la cámara adapta su zoom para enseñar más casillas.
- Interfaz adaptable: la cabina cabe sin solaparse ni desbordar a 1280×800, 1024×768 y 1920×1080.
- Modal de desconexión y reconexión con la misma sesión.

**Servidor (Node.js + WebSockets + SQLite)**
- Salas `mapa:canal` (2 canales por mapa) y salas instanciadas `dungeon:<runId>` para cada incursión: presencia, broadcast de movimiento/ataques/habilidades/invocaciones, apariciones periódicas y salas que se limpian al quedar vacías.
- Combate autoritativo: patrones de impacto por arma, enfriamientos, daño con RNG del servidor, IA de salvajes (aggro, persecución con BFS rodeando obstáculos, ataque adyacente a intervalo fijo, calma), derrota y reaparición.
- **Los golpes no aturden ni ralentizan a los salvajes**: sólo el primer golpe fija su primer ataque (0,75 s) y su primer paso; los siguientes no retrasan sus temporizadores. Un salvaje adyacente ataca cada 1,2 s aunque el jugador mantenga pulsado atacar. Se emite `wild:attacked` para animar la embestida.
- **Dificultad regional de los salvajes** en datos (`content/regions.ts`): vida ×1,75 y daño ×1,15 (Hojaverde Nv.2 pasa de 24 a 42 HP y pega 5 en vez de 4; Musgolín Nv.5 de 43 a 75; Burbujín Nv.8 de 52 a 91).
- **Amenaza, taunt y caídos:** el daño genera amenaza (Guerrero ×1,6, Clérigo ×0,7, resto ×1) y las curas ×0,5; `Provocar` fija objetivo 5 s; sin amenaza los enemigos de mazmorra marchan al altar y lo golpean; el jefe persigue al héroe vivo más cercano y pulsa cada 9 s. Al caer en mazmorra se queda **caído** y pierde un **10 % de la XP del nivel actual** (nunca baja de nivel); sólo `Resurrección` del Clérigo lo levanta. En mundo abierto no hay penalización: reaparece curado en Villa Raíz.
- **Partys:** invitación por nombre (caduca 30 s, errores `SELF_INVITE`, `PLAYER_NOT_FOUND`, `ALREADY_IN_PARTY`, `TARGET_IN_PARTY`, `PARTY_FULL`), aceptar/rechazar, salir, expulsar (sólo líder), bloqueo de acciones de party dentro de una mazmorra, bonus de XP **×1,1 por miembro** (máx. ×1,5 con 6) para personaje y criaturas, progreso de misiones de caza/captura **compartido** entre miembros vivos en la misma sala, y `party:updated` a todos los miembros.
- **Mazmorra:** entrada desde el Capitán Dorn (proximidad + `canEnterDungeon`), sala instanciada con mapa `plaza-sitiada` (24×18, altar en (11,8) con 450 HP, 4 puertas de aparición), fase de inicio de 5 s, 4 oleadas con pausas de 4,5 s, jefe Musgolín Ancestral Nv.6 (HP ×3), límite de 300 s, escalado por tamaño de party y nivel medio, recompensas (150 XP, 90 monedas, 2 esencias, 3 animabolas) y **bonus de primer claro** (+120 monedas, +2 esencias, +3 animabolas) persistido por personaje y mazmorra. Si cae todo el grupo, el altar llega a 0 o se agota el tiempo, termina en derrota; en ambos casos se envía `dungeon:result` y el grupo vuelve a Villa Raíz.
- Captura, economía (monedas, animabolas, esencias), tienda, forja (rechaza el Arma de aprendiz con `BASIC_WEAPON`), misiones, curación, equipo/mochila y progresión validados en el servidor.
- **Habilidades del héroe autoritativas:** aprender/mejorar rangos, gasto de puntos, enfriamientos con reducción pasiva, buffs temporales individuales y de grupo (`haste`, `heal_over_time`, `damage_buff`, `shield`, `damage_reduction`) con fuente, `taunt`, `summon`, `revive`, ataques especiales con recompensas y misiones, y `effects:updated` con tiempos restantes. Los golpes de habilidad tampoco aturden a los salvajes.
- **Misiones remotas:** `acceptQuest`/`claimQuest` viven en el dominio compartido; las pruebas de rol exigen estar junto a la Maestra Eira (13,8).
- Persistencia SQLite con `node:sqlite` (sin dependencias nativas) y **migraciones automáticas v1 → v4** (añade `role`, respec total de habilidades y tabla `player_dungeon_clears`).
- **Contenido modular validado:** mapas, criaturas, roles, habilidades, misiones, mazmorras, música, temas y regiones en archivos de datos con `validateContent()`.
- Latido `ping/pong` para liberar sesiones muertas.

**Datos de ejemplo**
- 5 mapas: Villa Raíz, Ruta 1, Bosque de Musgo (nivel 2), Lago Espejo (nivel 3) y la arena instanciada Plaza Sitiada (`instanceOnly`), agrupados en la región Valle de Raíz (tema `valle-verde`).
- 7 criaturas, **7 roles**, **8 armas** (Arma de aprendiz + 7 de rol), **59 habilidades** (1 universal + 7 ramas × 8, incluida 1 utilidad de mazmorra por rol), **7 misiones + 7 pruebas de rol**, **13 mazmorras**, 10 pistas de música.

## Inicio rápido

### Requisitos

- **Node.js ≥ 22.13** (probado con Node 26.15). Se usa `node:sqlite`; no hay módulos nativos que compilar.
- npm 10+.

### Desarrollo

```bash
npm install
npm run dev
```

- Cliente (Vite): <http://localhost:5173>
- Servidor WebSocket/API: `ws://localhost:8787/ws` (Vite hace proxy de `/ws` y `/api`).
- SQLite: `data/game.sqlite`.

Los assets (arte y OGG) están incluidos; no hace falta generarlos para jugar.

### Producción (un solo proceso)

```bash
npm run build
npm start
```

Abre <http://localhost:3000>. El servidor sirve `apps/client/dist`, el WebSocket en `/ws` y la API en `/api/health` y `/api/maps`.

| Variable | Por defecto | Uso |
|---|---|---|
| `PORT` | `3000` | Puerto HTTP/WebSocket (`8787` en `npm run dev`) |
| `HOST` | `0.0.0.0` | Interfaz de escucha |
| `DB_PATH` | `./data/game.sqlite` | Archivo SQLite (o `:memory:`) |
| `ADMIN_NAMES` | `Pelon` | Nombres de personajes administradores, separados por comas (se leen de `.env` en la raíz o del entorno) |
| `GAME_RNG` | aleatorio | `zero` o una semilla numérica para tiradas reproducibles (pruebas manuales) |

El servidor carga automáticamente `.env` de la raíz del repo (sin sobrescribir variables ya definidas en el entorno real). Hay una plantilla en `.env.example`; las variables del entorno tienen prioridad sobre el archivo. En Docker Compose el servicio lee `.env` mediante `env_file`.

Para empezar de cero: para el servidor y borra `data/game.sqlite*`.

### Docker Compose

Con Docker y Docker Compose instalados, todo el juego (cliente compilado + servidor WebSocket + SQLite) se levanta con un solo servicio:

```bash
docker compose up -d --build     # construye la imagen y arranca en http://localhost:3000
docker compose logs -f game      # logs del servidor
docker compose ps                # estado y healthcheck (/api/health)
docker compose down              # parar (el volumen raiz-data conserva la partida)
```

- La base SQLite vive en el volumen `raiz-data` (`/data/game.sqlite`), no en `data/` del repo. Para empezar de cero: `docker compose down -v` (borra el volumen) y `docker compose up -d --build`.
- Actualizar: `git pull && docker compose up -d --build`.
- Copia de seguridad: `docker compose cp game:/data/game.sqlite ./backup.sqlite`.
- La imagen es multi-stage (`Dockerfile`): compila cliente y servidor con las dependencias de desarrollo y en runtime solo lleva Node 22, `ws` y los `dist`, corre como usuario `node` y expone el puerto `3000` (mapeado como `3000:3000` en `docker-compose.yml`).
- Si lo despliegas en un servidor con dominio, pon un proxy inverso delante (Caddy/Nginx) que reenvíe `/` y `/ws` (WebSocket) al puerto `3000`.

Si tenías una base de datos anterior se **migra automáticamente** al arrancar: de v1 (combate por turnos) a v4 conservando jugadores, criaturas (las 3 primeras al equipo, el resto a la mochila) y misiones; de v2 a v4 añadiendo `skill_points` y `player_skills`; de v3 a v4 añadiendo la columna `role` **derivada del arma** (`sword`→Guerrero, `staff`→Clérigo, `knife`→Asesino, `wand`→Hechicero, `bow`→Arquero, `gun`→Pistolero, `stars`→Invocador), haciendo **respec total** (`skill_points = level`, se borran las habilidades aprendidas) y creando `player_dungeon_clears` para el bonus de primer claro. Los personajes existentes conservan todo y ya pueden gastar sus puntos en el modal `K`.

## Cómo se juega

### Controles

| Acción | Teclas |
|---|---|
| Moverse | `WASD` o flechas |
| Atacar con el arma (mantener repite) | `Espacio` o `J` |
| Lanzar habilidad activa de la ranura 1–5 | `1` … `5` o clic en la barra |
| Interactuar: tablón, curanderos, bazar, forja, arbustos, NPCs (Maestra Eira, Capitán Dorn) y **capturar** | `E` |
| Abrir / cerrar mochila y equipo | `B` |
| Abrir / cerrar diario de misiones | `Q` o botón «Misiones» de la cabecera |
| Abrir / cerrar habilidades del héroe | `K` o botón «Habilidades» de la cabecera |
| Abrir / cerrar party | `P` |
| Silenciar / reactivar música | `M` o botón `MUTE` |
| Abrir chat de la sala (efímero, no se guarda) | `Enter` |
| Cerrar tablón, diario, habilidades, party, mochila, trainer, mazmorra, resultado o tienda | `Esc` |

No hay PvP, intercambios entre jugadores ni chat. Los jugadores no se bloquean entre sí; las criaturas salvajes, arbustos y NPCs sí ocupan casilla.

### HUD fuera del mapa

La pantalla de juego es una cabina a **ancho completo** (`min(98vw, 1880px)`) que llena la ventana: sin franjas vacías a los lados, con el mapa ocupando todo el espacio central disponible.

- **Cabecera:** localización, canal y jugadores en línea; personaje con retrato grande, nombre completo, nivel, rol, barras de **HP y XP amplias con números** (`40/40`, `0/100`), arma actual con su nivel y recursos; botón `Habilidades` con burbuja de puntos disponibles; botón `Misiones (N)` con indicador; música con título, estado, `MUTE` y volumen.
- **Franja de avisos (`#notice-bar`):** una sola línea entre la cabecera y el mapa. Los avisos del servidor se muestran **de uno en uno** (~2,6 s cada uno; 3,2 s los de aviso), en cola y fusionando los niveles repetidos de una misma criatura. Nunca se apilan ni tapan el mapa; cuando no hay avisos queda en reposo.
- **Mapa:** ocupa todo el ancho y alto restantes; el canvas Phaser usa `RESIZE` (sin letterboxing) y la cámara adapta su zoom: **3** hasta 1600 px de ancho y **4** en pantallas mayores (nunca menor de lo que exige el tamaño del mapa). Sólo se superponen el prompt contextual (`E · Capturar…`), las etiquetas/HP de los salvajes y los números de daño flotantes.
- **Party y mazmorra:** con party activa aparece una **barra de miembros** con su rol, HP y estado (caído/desconectado). Dentro de una mazmorra se muestra un **resumen** con fase, oleada, HP del altar y tiempo restante; si tu personaje cae, un overlay te indica que esperas resurrección del Clérigo.
- **Pie:** las 3 ranuras del equipo activo, **chips de efectos activos** (velocidad, regeneración, furia, escudo, reducción, taunt con su tiempo), **barra de 5 habilidades** (icono, tecla, nombre, enfriamiento y estado bloqueado), botón de mochila y resumen de controles.
- **Encaje y campo de visión** (comprobado por geometría y cámara en la prueba E2E; antes se veían 15×10 casillas):

| Ventana | Mapa (ancho × alto) | Zoom | Casillas visibles |
|---|---|---:|---|
| 1024×768 | 1004 × 524 | 3 | ~20,7 × 10,8 |
| 1280×800 | 1254 × 536 | 3 | ~26 × 11 |
| 1366×768 | 1339 × 504 | 3 | ~27,7 × 10,3 |
| 1920×1080 | 1880 × 816 | 4 | ~29,3 × 12,6 |

La cabecera, la franja de avisos, el mapa y el pie nunca se solapan ni desbordan; el nombre, HP y XP se ven completos en todas esas resoluciones.

### Registro, rol y compañero aleatorio

1. Escribe tu nombre (se admiten letras, números, espacios, guion y guion bajo; 2–16 caracteres). La música del registro arranca con el primer clic o tecla, por la política de autoplay del navegador.
2. Elige **Hombre o Mujer**, una de las **3 paletas**, el canal y una **clave de acceso** (4–32 caracteres, sin espacios). La clave se guarda cifrada (scrypt + sal) y es lo que usarás para volver a entrar en tu héroe.
3. Elige tu **rol de batalla** (7 opciones; cada tarjeta muestra su arma: Espada, Báculo, Cuchillo, Varita mágica, Arco, Pistola o Estrellas). El rol queda fijo para siempre y todos empiezan con el **Arma de aprendiz**. Al llegar a nivel 3 podrás reclamar el arma de tu rol con la Maestra Eira.
4. Al entrar, el servidor sortea tu **compañero inicial entre las 7 criaturas** (nivel 5) y lo revela. Entra directamente en la ranura 1 del equipo. Al reconectar no se vuelve a sortear.
5. Mientras la pestaña siga abierta (o al recargarla), la sesión se guarda en `sessionStorage` y entras con solo pulsar «Crear personaje» usando el mismo nombre. Con otro nombre creas uno nuevo.

### Volver a entrar (cerrar sesión y recuperar tu héroe)

- En la pantalla de acceso pulsa la pestaña **«Ya tengo personaje»** y escribe tu **nombre** (no distingue mayúsculas), tu **clave de acceso** y el canal: entrarás en el mismo héroe con su nivel, rol, arma, equipo, misiones, monedas y posición. Funciona aunque hayas cerrado el navegador o estés en otro dispositivo.
- Errores posibles: `PLAYER_NOT_FOUND` («No existe ningún héroe con ese nombre»), `WRONG_PIN` («Clave incorrecta»), `BAD_PIN` (clave ausente o fuera de 4–32 caracteres) y `ALREADY_ONLINE` (ese héroe ya está conectado en otra pestaña o navegador).
- **Personajes anteriores a las claves**: la primera vez que entren con «Ya tengo personaje» la clave que escriban queda guardada como suya (y se les avisa con un mensaje).
- En la misma pestaña, la sesión activa (token en `sessionStorage`) sigue permitiendo reconectar sin clave.

### Bucle de juego

1. **Villa Raíz**: acepta misiones desde el diario (`Q`) o el tablón (3 disponibles en nivel 1; las de nivel 2 y 3 aparecen bloqueadas), gasta tu primer punto de habilidad en el modal `K`, cura en la Curandera Lía, compra animabolas en el Tendero Tilo, saluda a la **Maestra Eira** (prueba de rol, nivel 3) y al **Capitán Dorn** (mazmorra, nivel 2 + party).
2. **Ruta 1**: aparecen salvajes de nivel 2–4. Acércate y ataca con tu arma para bajarlos del 50 % de HP; aparecerá `E · Capturar (probabilidad)`. Pulsa `E` para lanzar una animabola. El **Explorador Rulo** (junto al camino, hacia el este) cura gratis. Las misiones se aceptan y se entregan desde el diario (`Q`) sin volver al pueblo.
3. Cada captura consume una animabola acierte o falle. Si acierta, la criatura entra al equipo si hay una ranura libre; si el equipo ya tiene 3, va a la mochila. No hay límite de capturas mientras tengas animabolas.
4. Al capturar o derrotar salvajes ganas **XP de personaje**, **XP para las criaturas del equipo**, monedas y **esencias**; también progresan las misiones de caza/captura de ese mapa. Los arbustos dan bayas para las misiones de recolección y se regeneran a los 45 s. Cada nivel subido da **+1 punto de habilidad**.
5. Con nivel 2 se abre **Bosque de Musgo** (salida este de Ruta 1), con criaturas nuevas de nivel 5–7, más vida, curandero y **Forjadora Mirta**. Con nivel 3 se abre **Lago Espejo** (salida este del bosque), con criaturas de nivel 8–11, curandero y **Forjador Bruno**.
6. **Prueba de rol (nivel 3)**: habla con la **Maestra Eira** en Villa Raíz para aceptar `Prueba del <tu rol>` (caza 3 criaturas en Bosque de Musgo), complétala y entrégala junto a ella para recibir tu **arma de rol** (además de 80 monedas, 2 animabolas, 60 XP y 40 XP de equipo). La forja no mejora el Arma de aprendiz: sólo las armas de rol.
7. Gestiona tu equipo con `B`: sólo las 3 criaturas equipadas activan su habilidad; las de la mochila no luchan ni ganan XP.
8. **Partys (`P`)**: invita a otro héroe por su nombre; la invitación caduca a los 30 s. Con 2–6 miembros ganáis **+10 % de XP por miembro extra** (hasta ×1,5) y el progreso de las misiones de caza/captura del mapa se comparte entre los miembros vivos que estén en la misma sala. No se puede salir, expulsar ni invitar dentro de una mazmorra. La party se guarda en SQLite: sobrevive a desconexiones y reinicios del servidor; quien se desconecta aparece como desconectado y puede ser expulsado por el líder.
9. **Mazmorra (nivel 2 + party de 2 a 5)**: con el Capitán Dorn abre el modal de **Defensa de Villa Raíz**, que muestra la dificultad estimada según el tamaño y nivel de la party y el botón de entrar. Dentro, protege el altar de 4 oleadas y del jefe Musgolín Ancestral. Si un personaje llega a 0 HP queda **caído** (no puede actuar) y **pierde el 10 % de la XP de su nivel actual** (sin bajar de nivel); el Clérigo puede reanimarlo con **Resurrección**. Si caen todos, el altar se destruye o se agota el tiempo, la incursión termina en derrota; si sobrevivís, llegan las recompensas (con bonus extra la primera vez). En ambos casos volvéis a Villa Raíz.
10. Si tu personaje llega a 0 HP en el **mundo abierto**, despierta curado en Villa Raíz (sin penalización ni perder objetos). Los curanderos de cada mapa también curan gratis.
11. Recarga la página o reconecta tras una caída: se restauran posición, nivel, rol, arma y mejora, equipo, mochila, misiones, monedas, animabolas, esencias, puntos de habilidad, habilidades aprendidas y claros de mazmorra. Los buffs temporales y el estado caído no se guardan.

### Combate, armas y captura

- Cada ataque se resuelve en el servidor con el **patrón del arma**, su alcance y su enfriamiento; los árboles, agua, paredes y NPCs bloquean los proyectiles.
- Los salvajes **se enfadan** al ser golpeados o si el personaje queda **adyacente** (1 casilla): persiguen por casillas, atacan cuando quedan adyacentes y se calman si el personaje se aleja más de 10 casillas o cambia de mapa. Los salvajes tranquilos caducan a los 90 s; los enfadados no.
- **Sin aturdimiento por golpes:** cada salvaje tiene su propio reloj. Al enfadarse por primera vez fija su primer ataque a los 0,75 s y su primer paso a los 0,35 s; a partir de ahí, recibir tajos (del jugador o de las compañeras) **no retrasa** su siguiente ataque ni su siguiente paso. Mientras esté adyacente ataca cada 1,2 s aunque el jugador no deje de pulsar atacar. El golpe sólo produce un destello visual. La embestida se anuncia con `wild:attacked` antes de aplicar el daño.
- **Persecución con BFS:** si no está adyacente, el salvaje calcula cada paso con búsqueda en anchura, rodeando estanques, árboles, rocas, NPCs, otros salvajes y jugadores. Si no hay ruta, espera y reintenta.
- **Fallo de captura:** la animabola se consume y el salvaje contraataca pronto (su siguiente ataque se adelanta a ~0,35 s), pero sin reiniciar su movimiento ni retrasar nada.
- **Captura:** sólo posible si el salvaje está al **≤ 50 % de HP** y el personaje está adyacente. Probabilidad: `35 %` justo al 50 % de HP, subiendo con el daño hasta ~92 % cerca de 0; `±2 %` por diferencia de nivel; acotada a `15–95 %`. Si falla, se consume la animabola y el salvaje contraataca.
- **Compañeras atacantes** sólo golpean a salvajes enfadados que sigan por encima del 50 % de HP y su daño nunca deja a un salvaje a 0: ayudan a debilitar, pero no le roban la captura al jugador.
- **Compañeras sanadoras** curan automáticamente cuando el personaje baja del umbral de su habilidad. La de **escudo** crea una burbuja que absorbe daño mientras haya salvajes enfadados cerca. Todas escalan con su nivel y tienen enfriamiento.
- **Derrota:** si un salvaje deja al personaje a 0 HP en el mundo abierto, despierta curado en Villa Raíz (sin perder objetos ni XP). En una mazmorra, en cambio, queda caído y pierde un 10 % de la XP de su nivel actual.

### Dificultad de los salvajes

- La dificultad se define **por región** en `packages/shared/src/content/regions.ts` (`difficulty: { wildHpMultiplier, wildDamageMultiplier }`). La región actual, Valle de Raíz, usa **HP ×1,75** y **daño ×1,15**.
- La vida resultante se aplica al crear cada salvaje (`wildMaxHp`) y el daño al golpear al personaje (`wildAttackDamage` con el multiplicador regional). Las estadísticas base de `statsFor` (criaturas capturadas y reglas) no cambian.
- Ejemplos: **Hojaverde Nv.2** pasa de 24 a **42 HP** y golpea **5** (antes 4); **Musgolín Nv.5** de 43 a **75 HP**; **Burbujín Nv.8** de 52 a **91 HP**. Debilitar hasta el 50 % requiere más golpes, así que los salvajes tienen más oportunidades de contraatacar; los curanderos y Aliento Vital ganan importancia.
- La captura sigue exigiendo ≤ 50 % de HP y las recompensas no cambian. Para ajustar la dificultad de toda una región basta editar esos dos multiplicadores y ejecutar `npm test` / `npm run validate:content`.

### Roles y armas

Cada personaje empieza con el **Arma de aprendiz** (`basic`: 5 daño, 320 ms, 1 casilla en arco). Al superar la prueba de su rol obtiene el **arma de su rol**; a partir de ahí puede mejorarla en las forjas hasta nivel 5.

| Rol | Rol de combate | Arma del rol | Daño | Enfriamiento | Alcance | Patrón |
|---|---|---|---:|---:|---:|---|
| Guerrero | Tanque | Espada | 12 | 430 ms | 2 | Arco de 3 casillas a 1 paso + casilla central a 2 pasos |
| Clérigo | Sanador | Báculo | 8 | 560 ms | 5 | Rayo de luz recto (línea) |
| Asesino | DPS cuerpo a cuerpo | Cuchillo | 6 | 250 ms | 1 | Arco frontal de 3 casillas; DPS sostenido |
| Hechicero | DPS mágico | Varita mágica | 9 | 520 ms | 4 | Orbe que estalla al impactar y daña a los salvajes adyacentes |
| Arquero | DPS a distancia | Arco | 15 | 650 ms | 7 | Flecha recta al primer salvaje de la línea |
| Pistolero | DPS a distancia | Pistola | 9 | 380 ms | 5 | Disparo recto al primer salvaje |
| Invocador | Invocador | Estrellas | 5 × 3 | 320 ms | 4 | Abanico de hasta 3 salvajes a la vez |

| Arma común | Daño | Enfriamiento | Alcance | Patrón |
|---|---:|---:|---:|---|
| Arma de aprendiz (`basic`) | 5 | 320 ms | 1 | Golpe en arco frontal |

- **Arma fija por rol, mejorable:** el arma de rol no se cambia por otra. En las forjas de Bosque de Musgo y Lago Espejo se sube de nivel 1 a 5 con monedas + esencias de caza: `60 + 2`, `140 + 4`, `260 + 7`, `420 + 10`. Cada nivel da **+12 % daño base**. La forja rechaza el Arma de aprendiz (`BASIC_WEAPON`).
- Fórmula de daño: `base × (1 + 0,12 × (nivelArma − 1)) × (1 + 0,06 × (nivelPersonaje − 1)) × (0,9–1,1)`.
- En el pueblo sólo está el **Bazar** (animabolas: 1 por 18 monedas, 5 por 80). Las forjas sólo existen en los mapas nuevos.

### Habilidades del héroe y puntos de habilidad

- Cada personaje empieza en **nivel 1 con 1 punto de habilidad** y gana **+1 punto por cada subida de nivel** (10 puntos al llegar al nivel 10). Cada rango cuesta **1 punto**; máximo **rango 3** por habilidad. No hay respec (la migración v3→v4 lo hizo una única vez).
- **Barra de acción (teclas `1`–`5`):** la ranura 0 (tecla `1`) es siempre la universal **Paso Veloz**; las ranuras 1–4 (teclas `2`–`5`) son las 4 activas del rol (niveles 1, 2, 3 y 5). Las 2 pasivas del rol se desbloquean en los niveles 4 y 7. Cada rol tiene **al menos 2 poderes de grupo** (`target: 'party'`). También se pueden pulsar con el ratón; la cabina muestra enfriamiento, bloqueo por nivel y duración de los buffs activos.
- Los buffs del mismo tipo se renuevan o reemplazan por fuente (no se apilan); los de distinto tipo se combinan. Los poderes de grupo afectan al lanzador y a los miembros vivos de su party en la misma sala. Se limpian al morir, cambiar de mapa o reconectar; las habilidades aprendidas y los puntos sí se guardan.
- **Paso Veloz** reduce de verdad la duración del paso en el cliente y el servidor escala su cubo de movimiento con el mismo multiplicador (sin correcciones ni saltos). Las regeneraciones (`heal_over_time`) curan en ticks de 1 s desde el servidor. Los buffs de daño multiplican el daño del arma y de los ataques especiales.

| Universal (cualquier rol) | Ranura | Efecto por rango (1/2/3) | Enfriamiento |
|---|---:|---|---|
| Paso Veloz | 0 (tecla 1) | Velocidad ×1,30 / 1,40 / 1,50 durante 8 s | 24 / 21 / 18 s |

**Guerrero — Tanque (Espada)**

| Nivel | Habilidad | Tipo | Efecto (rango 1/2/3) | Enfriamiento |
|---:|---|---|---|---|
| 1 | Torbellino | Activa | Daña a todos los enemigos adyacentes ×1,3 / 1,5 / 1,7 | 8 / 7 / 6 s |
| 2 | Provocar | Activa | Obliga a los enemigos en radio 3 / 4 / 5 a atacarte 5 s | 14 / 12 / 10 s |
| 3 | Grito de Guerra | **Grupo** | Daño ×1,15 / 1,20 / 1,25 durante 8 s | 22 / 20 / 18 s |
| 5 | Muro de Escudos | **Grupo** | Daño recibido −20 / 30 / 40 % durante 6 s | 24 / 22 / 20 s |
| 4 | Veterano | Pasiva | +12 / 20 / 28 HP máximo | — |
| 7 | Empuje | Pasiva | +8 / 14 / 20 % daño de arma | — |

**Clérigo — Sanador (Báculo)**

| Nivel | Habilidad | Tipo | Efecto (rango 1/2/3) | Enfriamiento |
|---:|---|---|---|---|
| 1 | Castigo Radiante | Activa | Rayo en línea ×1,4 / 1,7 / 2,0 | 6 / 5,5 / 5 s |
| 2 | Bendición | **Grupo** | Regenera 3 / 4 / 5 HP/s durante 5 s a la party | 22 / 20 / 18 s |
| 3 | Égida | **Grupo** | Escudo de 20 / 35 / 50 para la party durante 8 s | 24 / 22 / 20 s |
| 5 | Resurrección | Activa | Revive a un compañero caído con el 40 / 55 / 70 % de su vida máxima | 60 / 45 / 30 s |
| 4 | Devoción | Pasiva | +15 / 25 / 35 % curación recibida | — |
| 7 | Concentración | Pasiva | −10 / 18 / 25 % enfriamiento | — |

**Asesino — DPS cuerpo a cuerpo (Cuchillo)**

| Nivel | Habilidad | Tipo | Efecto (rango 1/2/3) | Enfriamiento |
|---:|---|---|---|---|
| 1 | Sombra | Activa | Golpe instantáneo ×1,8 / 2,2 / 2,6 al enemigo de delante | 7 / 6 / 5 s |
| 2 | Danza de Sombras | **Grupo** | Velocidad ×1,25 / 1,32 / 1,40 durante 6 s | 24 / 21 / 18 s |
| 3 | Marca del Cazador | **Grupo** | Daño ×1,15 / 1,20 / 1,25 durante 8 s | 22 / 20 / 18 s |
| 5 | Ejecución | Activa | Atraviesa hasta 4 enemigos en línea ×1,6 / 1,9 / 2,2 | 10 / 9 / 8 s |
| 4 | Filo Preciso | Pasiva | +8 / 14 / 20 % daño de arma | — |
| 7 | Reflejos | Pasiva | −10 / 18 / 25 % enfriamiento | — |

**Hechicero — DPS mágico (Varita mágica)**

| Nivel | Habilidad | Tipo | Efecto (rango 1/2/3) | Enfriamiento |
|---:|---|---|---|---|
| 1 | Onda Arcana | Activa | Área de radio 2 casillas ×1,2 / 1,5 / 1,8 | 9 / 8 / 7 s |
| 2 | Barrera Arcana | **Grupo** | Escudo de 20 / 35 / 50 para la party durante 8 s | 24 / 22 / 20 s |
| 3 | Amplificar | **Grupo** | Daño ×1,15 / 1,22 / 1,30 durante 8 s | 24 / 22 / 20 s |
| 5 | Descarga Arcana | Activa | Línea ×1,6 / 1,9 / 2,2 | 8 / 7 / 6 s |
| 4 | Intelecto | Pasiva | +10 / 18 / 26 % daño de arma | — |
| 7 | Concentración | Pasiva | −12 / 20 / 30 % enfriamiento | — |

**Arquero — DPS a distancia (Arco)**

| Nivel | Habilidad | Tipo | Efecto (rango 1/2/3) | Enfriamiento |
|---:|---|---|---|---|
| 1 | Flecha Perforante | Activa | Atraviesa hasta 4 enemigos ×1,5 / 1,8 / 2,1 | 9 / 8 / 7 s |
| 2 | Viento de Colmena | **Grupo** | Velocidad ×1,20 / 1,28 / 1,35 durante 7 s | 24 / 21 / 18 s |
| 3 | Marca del Halcón | **Grupo** | Daño ×1,12 / 1,18 / 1,25 durante 8 s | 22 / 20 / 18 s |
| 5 | Disparo Rasante | Activa | Línea ×1,7 / 2,0 / 2,3 | 8 / 7 / 6 s |
| 4 | Puntería | Pasiva | +12 / 20 / 28 % daño de arma | — |
| 7 | Ojo de Halcón | Pasiva | +5 / 8 / 12 % probabilidad de captura | — |

**Pistolero — DPS a distancia (Pistola)**

| Nivel | Habilidad | Tipo | Efecto (rango 1/2/3) | Enfriamiento |
|---:|---|---|---|---|
| 1 | Disparo Certero | Activa | Línea ×1,6 / 1,9 / 2,2 | 6 / 5,5 / 5 s |
| 2 | Cobertura | **Grupo** | Daño recibido −15 / 22 / 30 % durante 6 s | 24 / 22 / 20 s |
| 3 | Munición Bendita | **Grupo** | Daño ×1,15 / 1,22 / 1,30 durante 8 s | 22 / 20 / 18 s |
| 5 | Bala Explosiva | Activa | Impacto y adyacentes ×1,3 / 1,6 / 1,9 | 9 / 8 / 7 s |
| 4 | Sangre Fría | Pasiva | +10 / 18 / 26 % daño de arma | — |
| 7 | Vendas de Campo | Pasiva | +15 / 25 / 35 % curación recibida | — |

**Invocador — Invocador (Estrellas)**

| Nivel | Habilidad | Tipo | Efecto (rango 1/2/3) | Enfriamiento |
|---:|---|---|---|---|
| 1 | Lluvia de Estrellas | Activa | Cono hasta 4 enemigos ×1,2 / 1,5 / 1,8 | 7 / 6,5 / 6 s |
| 2 | Llamado de la Manada | Activa | Invoca un espíritu animal 15 s (poder ×1 / 1,35 / 1,7) | 22 / 20 / 18 s |
| 3 | Vínculo Salvaje | **Grupo** | Regenera 3 / 4 / 5 HP/s durante 5 s a la party | 22 / 20 / 18 s |
| 5 | Espíritu Guardián | **Grupo** | Escudo de 18 / 28 / 40 para la party durante 8 s | 24 / 22 / 20 s |
| 4 | Mano Firme | Pasiva | +8 / 14 / 20 % daño de arma | — |
| 7 | Vínculo Fuerte | Pasiva | +10 / 16 / 24 HP máximo | — |

- Los ataques especiales no gastan el enfriamiento del arma básica; su daño parte del daño de arma (nivel de arma, nivel de personaje, pasivas y buffs) multiplicado por el valor de la habilidad. Los patrones direccionales usan la orientación actual del personaje.
- Los ataques especiales enfadan a los salvajes y reparten las mismas recompensas y progreso de misiones que un golpe normal; tampoco aturden a un salvaje ya enfadado.
- Los enfriamientos de habilidad se reducen con las pasivas correspondientes (mínimo 0,5 s). El daño de arma pasivo se suma entre pasivas y se multiplica por los buffs temporales.
- **Taunt, invocación y resurrección:** `Provocar` fija el objetivo de los enemigos en el Guerrero 5 s y multiplica su amenaza; los espíritus invocados atacan solos en el tick del servidor y desaparecen al expirar o al terminar la incursión; `Resurrección` sólo funciona con un compañero de party caído en la misma sala.

### Party

- Tamaño de **2 a 6 héroes** (`P` abre el modal). Invitar por nombre (`party:invite`), la invitación caduca a los **30 s**; el invitado la acepta o rechaza desde el banner.
- Sólo el líder puede expulsar (`party:kick`); cualquiera puede salir (`party:leave`). Si sale el líder, la party sigue con el siguiente miembro al mando.
- **Bonus de XP:** `×1,1` por cada miembro extra (`×1,1` con 2, `×1,2` con 3, `×1,3` con 4, `×1,4` con 5) para el personaje y sus criaturas en capturas, derrotas, misiones y mazmorras.
- **Progreso compartido:** al derrotar o capturar un salvaje, los demás miembros vivos de la party que estén en la misma sala avanzan también sus misiones de caza/captura de ese mapa.
- Dentro de una mazmorra no se puede invitar, aceptar, expulsar ni salir.

### Mazmorra: Defensa de Villa Raíz

| Dato | Valor |
|---|---|
| Entrada | **Capitán Dorn** en Villa Raíz (17,8), nivel 2+, party de 2 a 5 |
| Arena | `plaza-sitiada` (24×18), instanciada por incursión |
| Altar | (11,8), **450 HP**; si llega a 0, derrota |
| Oleadas | 4: Hojaverdes → Hojaverdes + Charquitos → Espinillos + Charquitos → Espinillos + Musgolines |
| Jefe | **Musgolín Ancestral** Nv.6 (vida ×3), pulso de área cada 9 s |
| Tiempos | 5 s de inicio, 4,5 s entre oleadas, límite 300 s |
| Escalado | 2 héroes: vida ×1,35 y daño ×1,25 («Muy difícil»); 3: «Difícil»; 4: «Equilibrada»; 5: «Cómoda»; ajuste por nivel medio ±(0,7–1,5) |
| Recompensas | 150 XP, 90 monedas, 2 esencias, 3 animabolas (XP con bonus de party) |
| Primer claro | +120 monedas, +2 esencias, +3 animabolas |
| Muerte | Caído: no puede actuar ni ser atacado; **−10 % de la XP del nivel actual** (no baja de nivel); `Resurrección` del Clérigo lo levanta con 40/55/70 % de vida |

- **Amenaza y taunt:** el daño genera amenaza según el rol (Guerrero ×1,6, Clérigo ×0,7); las curas ×0,5; `Provocar` fija objetivo 5 s. Sin amenaza, los enemigos de mazmorra marchan hacia el altar y lo golpean; el jefe persigue al héroe vivo más cercano.
- La sala se limpia al terminar: todos vuelven a Villa Raíz con `dungeon:result` (recompensas, primer claro y XP perdida si la hubo). Los personajes caídos al final se levantan al volver.

### Progresión del personaje

- XP necesaria: `100 + 120 × (nivel − 1)` (nivel 1→2 = 100; 2→3 = 220; 3→4 = 340…). Nivel máximo 10.
- Cada nivel: **+10 HP máximo**, curación de ese aumento, **+6 % daño de arma** y **+1 punto de habilidad** (1 al nivel 1). Las pasivas de HP máximo se suman a este cálculo.
- XP de personaje: capturar `20 + 6 × nivel`; derrotar `12 + 4 × nivel`; misiones `20–130 XP`; mazmorra 150 XP.
- Recompensas de caza: monedas `5 + 2 × nivel`; esencias `1 + ⌊nivel / 5⌋`; XP de equipo (compañeras equipadas): capturar `12 + 5 × nivel`, derrotar `10 + 4 × nivel`.
- Los avisos de subida de nivel indican el punto de habilidad ganado, los mapas, las habilidades y las misiones desbloqueadas. El diario (`Q`) muestra el próximo desbloqueo, el botón `Habilidades` avisa con una burbuja cuando hay puntos sin gastar y el nivel del personaje lo lleva como tooltip.

### Dos clientes a la vez

1. Arranca `npm run dev` y abre <http://localhost:5173>.
2. Registra un personaje (por ejemplo `Ana`, rol Guerrero) en el **Canal 1**.
3. Abre una **ventana de incógnito** u otro navegador y registra otro (por ejemplo `Beto`, rol Clérigo) en el **mismo Canal 1**.
4. Camina, ataca y usa habilidades: ambos se ven en la misma sala, con nombre, rol, sprite, pasos interpolados, ataques, daño y efectos de equipo. El contador «2 en línea» lo confirma.
5. Pulsa `P` en Beto, invita a `Ana` por nombre y acepta en el banner de Ana: ya tenéis party y barra de miembros. Probad el bonus de XP y el progreso compartido de misiones en Ruta 1.
6. Con nivel 2, id al Capitán Dorn (17,8) de Villa Raíz y entrad juntos en **Defensa de Villa Raíz**.
7. Prueba el **Canal 2**: las salas están aisladas. Los portales conservan el canal.
8. Evita «Duplicar pestaña» (el navegador copia la sesión): el servidor responderá «Esta partida ya está abierta en otra pestaña o navegador». Usa una pestaña nueva escribiendo la URL o una ventana privada.

## Datos de ejemplo

### Mapas

| Mapa | Nivel | Tamaño | Salvajes | NPCs | Música |
|---|---:|---|---|---|---|
| Villa Raíz | 1 | 30 × 20 | — | Tablón, Curandera Lía, Tendero Tilo (bazar), **Maestra Eira** (pruebas de rol), **Capitán Dorn** (mazmorra) | `town` |
| Ruta 1 | 1 | 40 × 24 | Hojaverde, Charquito, Brasita · Nv. 2–4 | Explorador Rulo (curandero); 5 arbustos | `route` |
| Bosque de Musgo | 2 | 38 × 24 | **Musgolín, Espinillo**, Hojaverde, Charquito · Nv. 5–7 | Guardabosques Nima (curandero), **Forjadora Mirta** (forja); 5 arbustos | `forest` |
| Lago Espejo | 3 | 40 × 24 | **Burbujín, Chispín**, Brasita, Charquito · Nv. 8–11 | Ermitaño Mateo (curandero), **Forjador Bruno** (forja); 5 arbustos | `lake` |
| Plaza Sitiada | 2 | 24 × 18 | Oleadas de la mazmorra | Altar del cristal (11,8) | `town` |

- Conexiones: Villa Raíz ↔ Ruta 1 ↔ Bosque de Musgo (nivel 2) ↔ Lago Espejo (nivel 3). Las salidas hacia mapas superiores muestran «Nivel X requerido» y el servidor rechaza el paso si no se cumple. Plaza Sitiada es `instanceOnly`: sólo se visita dentro de la mazmorra.
- Cada mapa de mundo tiene 2 canales. Hasta 6–7 salvajes por sala, con aparición cada 4–5 s y 90 s de vida mientras están tranquilos.
- Tiles nuevos: musgo, seta gigante, puente de madera, cristal y juncos; tiles especiales de arena (altar `K`, puertas `G`/`g`).

### Criaturas (7)

| Criatura | Tipo | Rol | Habilidad automática | Dónde aparece |
|---|---|---|---|---|
| Brasita | Fuego | Ataque | **Ascua** · Nv. 5: ~11 daño · cd 2,2 s · rango 3 | Ruta 1 / Lago Espejo |
| Chispín | Fuego | Ataque rápido | **Doble Chispa** · dos golpes · cd 1,6 s · rango 2 | Lago Espejo |
| Espinillo | Planta | Ataque cuerpo a cuerpo | **Púas** · golpe fuerte · cd 2,8 s · rango 2 | Bosque de Musgo |
| Burbujín | Agua | Ataque a distancia | **Chorro** · cd 2,4 s · rango 4 | Lago Espejo |
| Hojaverde | Planta | Curación | **Rocío Verde** · cura cuando el personaje baja del 65 % · cd 8 s | Ruta 1 / Bosque de Musgo |
| Musgolín | Planta | Curación fuerte | **Regeneración** · cura más cuando el personaje baja del 70 % · cd 12 s | Bosque de Musgo |
| Charquito | Agua | Escudo | **Burbuja Protectora** · absorbe daño si hay salvajes enfadados a ≤ 4 casillas · 6 s · cd 12 s | Ruta 1 / Lago Espejo |

Cualquiera de las 7 puede ser el compañero inicial aleatorio (nivel 5). El equipo activo admite 3 criaturas; la mochila guarda todas las demás. Las criaturas del equipo ganan XP y nivel (1–30); las de la mochila no. Las habilidades escalan con el nivel (`poder + escala × nivel`).

### Misiones (7 + 7 pruebas de rol)

| Misión | Nivel | Tipo | Objetivo | Recompensas |
|---|---:|---|---|---|
| Primer vínculo | 1 | Captura | Capturar 1 criatura en Ruta 1 | 60 monedas · 2 animabolas · 20 XP · 25 XP equipo |
| Cazador novato | 1 | Caza | Derrotar o capturar 3 en Ruta 1 | 120 monedas · 3 animabolas · 60 XP · 45 XP equipo |
| Cosecha del camino | 1 | Recolección | 5 bayas en Ruta 1 | 80 monedas · 2 animabolas · 40 XP · 35 XP equipo |
| Guardián del bosque | 2 | Captura | Capturar 3 en Bosque de Musgo | 180 monedas · 4 animabolas · 90 XP · 60 XP equipo |
| Sendero de musgo | 2 | Caza | Derrotar o capturar 4 en Bosque de Musgo | 160 monedas · 3 animabolas · 80 XP · 55 XP equipo |
| Elegido del lago | 3 | Captura | Capturar 2 en Lago Espejo | 260 monedas · 5 animabolas · 130 XP · 80 XP equipo |
| Espuma y cristal | 3 | Recolección | 5 bayas en Lago Espejo | 220 monedas · 4 animabolas · 110 XP · 70 XP equipo |
| **Prueba del \<rol\>** (×7) | 3 | Caza | Aceptar y entregar con la **Maestra Eira**; cazar 3 criaturas en Bosque de Musgo | **Arma del rol** · 80 monedas · 2 animabolas · 60 XP · 40 XP equipo |

Las misiones bloqueadas se muestran en el tablón con candado y en el diario como próximas; el servidor valida nivel, mapa, progreso y entrega única. **Aceptar y entregar se puede hacer desde el diario (`Q`) en cualquier lugar**, salvo las pruebas de rol, que exigen estar junto a la Maestra Eira en Villa Raíz y no aparecen en el diario hasta aceptarlas con ella. El tablón de Villa Raíz sigue disponible como vista completa.

### Música (10 pistas)

| Pantalla / mapa | Tema | Seed | BPM / tonalidad | Duración |
|---|---|---|---|---|
| Registro | El Primer Paso | `piano-town-02` | 82 · Sol mayor | 4:41 |
| Villa Raíz / Ciudad Ámbar | Brisa de Villa Raíz | `piano-town-01` | 86 · Do mayor | 4:28 |
| Ruta 1 / Pantano de Ámbar | Sendero de la Noche | `piano-night-03` | 78 · Fa mayor | 4:55 |
| Bosque de Musgo / Claro Tranquilo | Susurros del Musgo | `piano-night-01` | 76 · Re menor | 5:03 |
| Lago Espejo | Aguas de Cristal | `chill-town-04` | 92 · Re mayor | 4:10 |
| Mazmorras / arenas iniciales / Plaza Sitiada | Ecos de la Cripta | `dungeon-cripta-01` | 88 · Re menor | 2:55 |
| Cavernas de Musgo y Cristal / arenas | Caverna de Ecos | `dungeon-caverna-01` | 72 · La menor | 3:33 |
| Abismo de Raíz, Corazón del Abismo, Galería de Obsidiana, Foso de los Antiguos y arenas | Abismo Profundo | `dungeon-abismo-01` | 68 · Do menor | 3:46 |
| Trono de las Sombras, Santuario del Vacío y arenas finales | Trono de las Sombras | `dungeon-santuario-01` | 112 · Fa menor | 2:17 |
| Ruinas de Ámbar / santuarios olvidados / arenas | Ruinas de Ámbar | `dungeon-ruinas-01` | 74 · Sol menor | 3:28 |

Las 5 primeras provienen de `../music/out/v2/piano`; las 5 de mazmorra/zonas avanzadas son del lote `dungeon` en `../music/out/v3/dungeon` (catálogo local `rpg-loop`, todas `loop-check PASS`). Cada mapa declara su pista en `music` (las arenas la eligen en su `ArenaConfig`).

## Arquitectura

```text
game/
├── apps/
│   ├── client/
│   │   ├── public/
│   │   │   ├── assets/            # tileset, sprites (7 criaturas), retratos, armas (8), FX, NPCs
│   │   │   └── audio/             # 10 OGG + manifest.json
│   │   ├── src/
│   │   │   ├── main.ts            # App: red, estado de efectos/cooldowns, party/dungeon, UI, Phaser, música, GameBridge
│   │   │   ├── audio.ts           # MusicManager (Web Audio, loop, crossfade)
│   │   │   ├── net.ts             # WebSocket tipado
│   │   │   ├── ui.ts              # Registro por rol, cabina HUD, diario, habilidades, party, trainer, mazmorra, resultado, mochila, bazar/forja, avisos
│   │   │   ├── bridge.ts          # Contrato escenas ↔ App y eventos
│   │   │   ├── style.css
│   │   │   └── scenes/
│   │   │       ├── BootScene.ts   # Carga de assets y animaciones
│   │   │       └── WorldScene.ts  # Tilemap, jugador, remotos, salvajes, invocaciones, combate, FX
│   │   └── vite.config.ts
│   └── server/
│       ├── src/
│       │   ├── index.ts           # Entrada: env, validación de contenido, cierre limpio
│       │   ├── game-server.ts     # Orquestador: salas, sesiones, partys, mazmorras, handlers, amenaza, combate, IA, tick
│       │   ├── db.ts              # GameDatabase + migraciones v1→v4
│       │   └── static.ts
│       └── tsup.config.ts
├── packages/shared/src/
│   ├── types.ts / protocol.ts / rules.ts / validation.ts
│   ├── content/                   # DATOS: cada mapa, criatura, rol, rama de habilidades y mazmorra en su archivo
│   │   ├── maps/                  # villa-raiz, ruta-1, bosque-de-musgo, lago-espejo, plaza-sitiada + helpers + index
│   │   ├── creatures/             # una criatura por archivo + index
│   │   ├── roles.ts / weapons.ts  # 7 roles + Arma de aprendiz y 7 armas de rol
│   │   ├── skills/                # universal + una rama por rol + helpers + index
│   │   ├── dungeons/              # types + defensa-villa-raiz + index
│   │   ├── quests.ts              # 7 misiones + 7 pruebas de rol + visibleQuestsFor
│   │   ├── music.ts / tiles.ts / themes.ts / regions.ts
│   ├── systems/
│   │   ├── combat.ts              # Patrones de arma/ataque especial, daño, captura, BFS
│   │   ├── progression.ts         # XP/nivel del personaje, puntos de habilidad, recompensas, desbloqueos
│   │   ├── skills.ts              # Aprender, pasivas, enfriamientos, textos, hotbar por rol
│   │   ├── quests.ts              # Aceptar/entregar/progresar misiones (remoto) y pruebas de rol
│   │   ├── party.ts               # Tamaños y bonus de XP de party
│   │   └── dungeon.ts             # Escalado de mazmorra, requisitos y penalización de muerte
├── tools/
│   ├── generate-assets.ts         # Genera todo el pixel art original
│   ├── import-music.ts
│   └── validate-content.ts        # npm run validate:content
├── tests/                         # Vitest (33 reglas/sistemas + 24 integración WebSocket/SQLite/migración)
├── docs/
│   ├── ARCHITECTURE.md            # Capas, sistemas, protocolo y cómo escalar
│   ├── CONTENT_GUIDE.md           # Recetas: criatura, mapa, rol, habilidad, mazmorra, misión, música…
│   └── screenshots/
├── data/                          # SQLite en runtime (ignorado por git)
├── .env / .env.example            # Configuración local (ADMIN_NAMES, puerto, SQLite…)
├── Dockerfile                     # Imagen multi-stage (build + runtime con Node 22 y solo `ws`)
├── docker-compose.yml             # Servicio `game` + volumen `raiz-data`
└── README.md
```

Detalle completo en [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md); recetas de contenido en [`docs/CONTENT_GUIDE.md`](docs/CONTENT_GUIDE.md).

### Cliente y servidor

- **Phaser** dibuja tilemap, sprites, cámara (pixelado, canvas `RESIZE` que llena `#stage` y zoom adaptativo 3/4 según el ancho), invocaciones y todos los efectos de combate dentro de `#stage`. La **UI DOM** aporta registro, la cabina exterior a ancho completo (`#hud-top`, `#notice-bar`, `#hud-bottom`), la barra de party y el resumen de mazmorra, el prompt contextual dentro del mapa (`#overlay-root`), modales y accesibilidad. Los avisos se encolan en `GameUI.toast()` y se muestran de uno en uno en `#notice-bar`.
- `WorldScene` registra las teclas con `enableCapture: false` para no bloquear la escritura en los inputs; la predicción local de pasos se corrige con `player:corrected` si el servidor rechaza un movimiento; si el personaje está caído, `isWorldLocked` bloquea el mundo.
- **Contenido como datos + sistemas puros:** mapas, criaturas, roles, armas, habilidades, misiones, mazmorras, música, temas y regiones viven en `packages/shared/src/content/`; las reglas (combate, progresión, habilidades, misiones, party, mazmorra) viven en `systems/` y las comparten servidor, cliente y tests. `validateContent()` detecta referencias rotas en tests, al arrancar el servidor y con `npm run validate:content`.
- **Servidor autoritativo**: `GameServer` mantiene salas, salvajes con HP/aggro/objetivo/amenaza/taunt, enfriamientos de ataque, efectos activos del héroe (con fuente), enfriamientos de habilidad, invocaciones, partys, runs de mazmorra, nodos y sesiones. `tick()` (cada 250 ms) regenera arbustos, avanza efectos, caduca salvajes e invocaciones, mueve (BFS) y ataca a los enfadados con relojes propios que los golpes no alteran, avanza mazmorras (oleadas, jefe, altar, tiempos), activa habilidades del equipo y crea apariciones.
- **Habilidades del héroe:** `ability:learn` gasta puntos y actualiza el perfil; `ability:cast` aplica buffs/escudos/regeneración/reducción a uno mismo o a la party, taunt, invocación o resurrección, o resuelve ataques especiales con los patrones de `systems/combat.ts`. Los efectos del mismo tipo se reemplazan por fuente y el dueño recibe `effects:updated` con tiempos restantes; la sala recibe `ability:cast` para las animaciones.
- Las habilidades de equipo se ejecutan en el servidor: atacantes sólo contra salvajes enfadados por encima del 50 % de HP y con daño limitado para no matarlos; sanadoras según umbral de vida; escudo cuando hay peligro cerca. Las pasivas de curación recibida también se aplican a estos heals y a los ticks de regeneración.
- El cliente sólo envía intenciones (`move`, `face`, `attack`, `ability:learn`, `ability:cast`, `wild:capture`, `quest:accept`, `quest:claim`, `team:equip`, `shop:buyBalls`, `weapon:upgrade`, `party:*`, `dungeon:enter`…) y dibuja el estado que confirma el servidor.

### Protocolo WebSocket (JSON)

| Cliente → Servidor | Uso |
|---|---|
| `hello {token,name,channel,gender,appearance,role,pin?,login?}` | Crear personaje (`pin` obligatorio, 4–32 caracteres), reconectar con el token de la pestaña o **iniciar sesión** con `login:true` + nombre + `pin` |
| `face {dir}` / `move {seq,x,y,dir}` | Orientación y paso a una casilla adyacente |
| `attack {dir}` | Atacar con el arma actual en la dirección indicada |
| `wild:capture {spawnId}` | Lanzar una animabola a un salvaje adyacente debilitado |
| `team:equip {creatureId}` / `team:unequip {creatureId}` | Mover criaturas entre mochila y equipo (máx. 3) |
| `node:collect {nodeId}` / `heal:request` | Arbustos de bayas / curanderos |
| `quest:accept {questId}` / `quest:claim {questId}` | Aceptar / entregar misión desde cualquier lugar (diario o tablón); pruebas de rol junto a la Maestra Eira |
| `ability:learn {skillId}` | Aprender o mejorar rango de una habilidad (1 punto) |
| `ability:cast {skillId, dir?}` | Lanzar habilidad activa (dirección obligatoria si la habilidad la usa) |
| `party:invite {targetName}` / `party:respond {fromId, accept}` / `party:leave` / `party:kick {playerId}` | Gestionar party |
| `dungeon:enter {dungeonId}` | Entrar con la party en una mazmorra desde su NPC |
| `shop:buyBalls {quantity}` | Comprar 1 o 5 animabolas en el bazar |
| `weapon:upgrade` | Mejorar el arma de rol en una forja (monedas + esencias) |

| Servidor → Cliente | Uso |
|---|---|
| `welcome {profile,room,serverTime,newCharacter,starter?}` | Perfil (con `role`, arma actual y `downed`), instantánea de sala y compañero inicial si es nuevo |
| `profile {profile}` | Estado persistente actualizado (nivel, HP, XP, recursos, equipo, mochila, misiones, caído) |
| `map:changed {room,serverTime}` | Cambio de mapa/sala |
| `player:joined/left/moved/faced/corrected` | Presencia, pasos, orientación y corrección de movimiento |
| `player:attacked {playerId,weapon,dir,hits}` | Resultado de un ataque con arma (incluye `basic` y `staff`) |
| `wild:spawned/updated/moved/removed` | Apariciones, HP/aggro/taunt, persecución y retirada (`fainted`, `captured`, `expired`) |
| `wild:attacked {spawnId,targetId}` | El salvaje lanza su ataque (embestida visual) o golpea al altar (`targetId: 'altar'`); después llega `player:hurt` o `dungeon:state` |
| `skill:triggered {playerId,creatureId,speciesId,kind,hits?,heal?,shield?,durationMs?}` | Habilidad automática de una criatura del equipo |
| `ability:cast {playerId,skillId,kind,hits?,heal?,shield?,haste?,damageBuff?,damageReduction?,taunted?,durationMs?,pattern?,color?,tick?,summoned?,revivedPlayerId?}` | Habilidad del héroe lanzada (FX y daño); `tick:true` en cada tick de regeneración |
| `effects:updated {effects,cooldowns}` | Sólo al dueño: buffs/escudos con `remainingMs` y enfriamientos restantes |
| `party:updated {party \| null}` / `party:invited {fromId, fromName, fromRole}` | Estado de la party (miembros con rol, nivel, HP, mapa, caído/online) e invitación |
| `dungeon:state {state}` / `dungeon:result {result}` | Fase, oleada, altar, enemigos y tiempos / resumen final con recompensas, primer claro y XP perdida |
| `summon:spawned {summon}` / `summon:removed {summonId, reason}` / `summon:attacked {summonId, ownerId, hits}` | Espíritus invocados |
| `capture:result {playerId,spawnId,success,chance}` | Resultado del lanzamiento de una animabola |
| `player:hurt {playerId,damage,absorbed,hp}` | Golpe de un salvaje (con parte absorbida por escudo/reducción) |
| `node:updated`, `notice`, `error` | Arbustos, avisos y errores de validación |

### Persistencia SQLite (v5)

```sql
players(id PK, name UNIQUE COLLATE NOCASE, gender, appearance, role, weapon, weapon_level,
        level, xp, hp, max_hp, animabolas, money, essences, skill_points, map_id,
        channel, x, y, dir, created_at, last_seen, pin_hash, pin_salt)
creatures(id PK, player_id FK, species_id, name, level, xp,
          team_slot INTEGER NULL CHECK (team_slot BETWEEN 0 AND 2), caught_at)
  -- índice único parcial (player_id, team_slot) WHERE team_slot IS NOT NULL
quests(player_id FK, quest_id, status, progress, accepted_at, claimed_at,
       PRIMARY KEY(player_id, quest_id))
player_skills(player_id FK, skill_id, rank CHECK (rank BETWEEN 1 AND 3),
              PRIMARY KEY(player_id, skill_id))
player_dungeon_clears(player_id FK, dungeon_id, clears, first_clear_at, last_clear_at,
                      PRIMARY KEY(player_id, dungeon_id))
```

- `role` guarda el rol elegido en el registro; `weapon` es el arma actual (`basic` hasta superar la prueba del rol).
- `pin_hash` y `pin_salt` guardan la clave de acceso cifrada con scrypt (32 bytes) y su sal aleatoria; nunca se guarda la clave en claro ni se envía al cliente. Los personajes anteriores a la v5 las tienen a `NULL` y las fijan al entrar por primera vez con «Ya tengo personaje».
- `skill_points` guarda los puntos disponibles; `player_skills` los rangos aprendidos por id de habilidad (el servidor descarta ids de otro rol o rangos inválidos al cargar).
- `team_slot IS NULL` significa mochila; el servidor limita el equipo a 3.
- `player_dungeon_clears` registra cuántas veces cada personaje ha completado cada mazmorra y permite entregar el bonus de primer claro una sola vez.
- `saveProfile()` guarda jugador + criaturas + misiones + habilidades en una transacción; `recordDungeonClear()` actualiza los claros. Se llama al crear/reconectar, en cada captura, derrota, recompensa de mazmorra, cambio de equipo, compra/forja, curación, recolección, misión, aprendizaje de habilidad, cambio de mapa, caída/resurrección, desconexión y al terminar una incursión.
- `PRAGMA user_version = 5`. Migraciones automáticas al arrancar:
  - **v1 → v5:** reconstruye las tablas conservando jugadores, criaturas (3 primeras al equipo, resto a la mochila) y misiones; asigna 1 punto de habilidad.
  - **v2 → v5:** `ALTER TABLE players ADD COLUMN skill_points` + `UPDATE players SET skill_points = level`, crea `player_skills`. Las habilidades aprendidas y los puntos sobreviven a recargas y reinicios; los buffs temporales no se guardan.
  - **v3 → v4:** `ALTER TABLE players ADD COLUMN role`, deriva el rol del arma, **respec total** (`skill_points = level`, borra `player_skills`) y crea `player_dungeon_clears`.
  - **v4 → v5:** `ALTER TABLE players ADD COLUMN pin_hash` y `pin_salt` (clave de acceso; los héroes existentes la fijan al entrar por primera vez).

## Música y assets

### Música

`apps/client/src/audio.ts` (`MusicManager`) usa Web Audio:

- Descarga y decodifica cada pista bajo demanda y mantiene una caché acotada de buffers; intenta primero `/audio/<archivo>.ogg` y luego `/audio/<archivo>.wav`.
- Loop sin huecos con `AudioBufferSourceNode.loop = true`; crossfade de 700 ms al cambiar de zona.
- Zonas: `menu` (registro), `town`, `route`, `forest`, `lake`. El registro arranca en `menu`; al entrar el tema hace crossfade al mapa. Al recargar vuelve a `menu`.
- Volumen y mute con un `GainNode` maestro; se guardan en `localStorage`. La música del registro empieza con el primer clic o tecla (los navegadores bloquean el autoplay antes de un gesto).
- Cambiar una pista: editar `MUSIC_TRACKS` en `packages/shared/src/content/music.ts` y ejecutar `npm run audio:import`.

```bash
npm run audio:import                               # OGG según el `source` de cada pista
npm run audio:import -- --source=/ruta/al/catalogo  # fuerza un único catálogo para todas
npm run audio:import -- --wav                      # copia también WAV (respaldo pesado)
```

Los 10 OGG incluidos ocupan ~46 MB. El manifiesto está en `apps/client/public/audio/manifest.json`.

### Arte original

Todo el arte es original y se genera con código en `tools/generate-assets.ts` (PNG con `pngjs`):

- Tileset de 20 tiles (incluye musgo, seta, puente, cristal y juncos) más los tiles de arena (altar y puertas).
- 6 hojas de jugador (`player_m_0..2`, `player_f_0..2`, 4 direcciones × 4 frames) y 6 retratos 2×.
- 7 criaturas (`battle_<id>.png` 32×32 y `ow_<id>.png` de 2 frames), NPCs (incluidos Maestra Eira y Capitán Dorn), bayas, **iconos de las 8 armas** (`weapon_basic`, `weapon_sword`, `weapon_staff`, `weapon_knife`, `weapon_wand`, `weapon_bow`, `weapon_gun`, `weapon_stars`) y 4 efectos (`fx_orb`, `fx_arrow`, `fx_bullet`, `fx_star`).

```bash
npm run assets   # regenera apps/client/public/assets/*.png y manifest.json
```

No se usa ningún recurso, nombre ni personaje de Nintendo o Pokémon.

## Pruebas

```bash
npm test                  # 59 tests (Vitest): 33 reglas/sistemas + 26 integración WebSocket + SQLite/migración
npm run typecheck         # TypeScript estricto en todo el monorepo
npm run build             # cliente Vite + servidor tsup
npm run validate:content  # coherencia de mapas, criaturas, roles, habilidades, misiones, mazmorras…
```

Cobertura de `npm test` (**33 de reglas/sistemas + 26 de integración**):

- **Reglas y sistemas (33):** 7 criaturas y roles; estadísticas crecientes; XP/nivel de criaturas; habilidades que escalan; XP/nivel del personaje con +1 punto de habilidad por nivel; desbloqueos de mapas y misiones; recompensas de caza; **Arma de aprendiz + 7 armas de rol** con rango/enfoque distintos; patrones de espada, cuchillo, arco, pistola, varita, estrellas y báculo; bloqueo por obstáculos; fórmula de daño; captura ≤50 % y probabilidad; nombres; **persecución BFS que rodea el estanque**; mapas coherentes (tablón, curandera, bazar, **Maestra Eira**, **Capitán Dorn**); **7 misiones normales + 7 pruebas de rol** y 5 pistas; **contenido modular**: 5 mapas (Plaza Sitiada `instanceOnly`), 7 criaturas, 7 roles, 43 habilidades, 14 misiones, 1 mazmorra; **forma de cada rama de rol** (4 activas en niveles 1/2/3/5, ≥2 poderes `party`, 2 pasivas en 4/7, 5 activas en la barra con Paso Veloz primero, textos por rango); **revive sólo en Clérigo, taunt sólo en Guerrero y summon sólo en Invocador**; aprender habilidades (rol/nivel/rango/puntos), pasivas (HP, daño, enfriamiento, captura, curación), patrones especiales; **dificultad regional** (×1,75 HP / ×1,15 daño) y **escalado de mazmorra** (2→«Muy difícil» ×1,35 HP / ×1,25 daño; 4→«Equilibrada»); misiones remotas, **prueba de rol que entrega el arma**, **bonus de XP de party** y recolección.
- **Integración (26, servidor real + SQLite en memoria):** creación con rol y clave, compañero aleatorio según RNG y reconexión sin reentrega; rechazo de nombres/roles/canales inválidos, claves ausentes/cortas y sesiones duplicadas; **inicio de sesión con nombre + clave** tras cerrar la sesión (mismo héroe, mismo equipo, nombre sin distinguir mayúsculas, `WRONG_PIN`, `PLAYER_NOT_FOUND`, `ALREADY_ONLINE`) y **personaje antiguo sin clave que la fija al entrar por primera vez**; presencia, `face`, ataque con enfriamiento y aislamiento de canales; viaje caminando, bloqueos de nivel 2 y 3, especies nuevas con más vida; ataque + compañera que debilita sin matar + captura con animabola; **ataques continuos que no impiden que el salvaje contraataque**; fallo de captura que enfada al salvaje; equipo 3/mochila; habilidades de curación y escudo de criaturas; derrota en mundo abierto y reaparición; misiones por nivel, captura, recolección, entrega única y subida a nivel 2; misiones de nivel 2/3; **prueba de rol aceptada junto a la Maestra Eira, 3 cazas en Bosque y entrega del arma del rol**; bazar, **forja que rechaza el Arma de aprendiz (`BASIC_WEAPON`) y mejora las de rol** hasta nivel 5; curación con el Guardabosques Nima; **partys**: crear, invitar, aceptar, errores `TARGET_IN_PARTY`/`NOT_LEADER`, expulsar, salir, **bonus de XP ×1,1 (32→35)** y **progreso de misiones compartido**; **mazmorra**: entrada bloqueada sin party/junto a Dorn/nivel bajo, party de 2 de nivel 2 que entra, sufre oleadas, cae en **derrota** con **−10 % XP** y vuelta a Villa Raíz; **taunt de Provocar** arrastrando enemigos; **resurrección del Clérigo** de un compañero caído; persistencia y **migración v4** (rol derivado del arma, respec, `player_dungeon_clears`).

También se verificó puntualmente con Chromium y `GAME_RNG=zero` (guiones temporales, no incluidos en el repo; el desarrollo continúa con pruebas manuales del usuario y la suite de integración): registro por rol, party por invitación, modal de mazmorra, subida de nivel, prueba de rol con la Maestra Eira, entrada en la mazmorra y **registro con clave → cerrar sesión → «Ya tengo personaje»** recuperando el mismo héroe (mismo id, equipo y posición) y rechazando una clave incorrecta.

## Scripts

| Script | Descripción |
|---|---|
| `npm run dev` | Servidor (`tsx watch`, puerto 8787) + cliente Vite (5173) con proxy |
| `npm run build` | Compila cliente a `apps/client/dist` y servidor a `apps/server/dist` |
| `npm start` | Servidor de producción en `PORT` (3000) sirviendo el cliente |
| `npm test` | Vitest una vez |
| `npm run test:watch` | Vitest en modo watch |
| `npm run typecheck` | `tsc --noEmit` sobre apps, paquetes, tools y tests |
| `npm run validate:content` | Valida todo el contenido (mapas, criaturas, roles, habilidades, misiones, mazmorras, música, regiones) |
| `npm run assets` | Regenera el pixel art original |
| `npm run audio:import` | Importa la música (`--wav`, `--source=`) |

## Limitaciones y siguientes pasos

- **Autenticación:** token de sesión en `sessionStorage` por pestaña y clave de acceso por personaje (scrypt + sal en SQLite) con pestaña «Ya tengo personaje». No hay correo de recuperación ni cuentas de usuario: si olvidas la clave, el personaje no se puede recuperar; no es seguridad de producción.
- **Escalabilidad:** salas, salvajes, partys, invocaciones y mazmorras viven en memoria de un único proceso Node; SQLite es un archivo local. Para varios nodos harían falta tienda compartida y salas distribuidas.
- **Sin PvP, chat, intercambios entre jugadores ni tienda de objetos**; las monedas se gastan en animabolas y mejoras de arma. Las criaturas no se comercian entre jugadores (el «intercambio» es equipo ↔ mochila).
- **Movimiento por casillas**, sin saltos ni movimiento libre 8 direcciones.
- **Un rol fijo por personaje** (elegido en el registro); no se cambia de rol, sólo se mejora el arma de rol. No hay respec de habilidades: los puntos gastados son definitivos.
- **Buffs temporales:** no se guardan al desconectar ni sobreviven a un cambio de mapa o a la derrota (las habilidades aprendidas y los puntos sí). Los enfriamientos se reinician al reconectar.
- **Compañeras:** no caminan por el mapa; sus habilidades son automáticas (no se activan a mano) y sólo las 3 equipadas actúan y ganan XP.
- **Dificultad:** el equilibrio de daño, enfriamientos, XP, habilidades, partys y mazmorras está pensado para una demo; la dificultad de los salvajes por región se ajusta en `content/regions.ts` (`difficulty.wildHpMultiplier` / `wildDamageMultiplier`), el escalado de mazmorra en `systems/dungeon.ts` y el resto en `packages/shared/src/content/*` y `packages/shared/src/systems/*`.
- **Sin controles táctiles**; pensado para teclado en escritorio. Si te desconectas, el estado guardado se restaura al reconectar; los salvajes concretos de la sala no se conservan.
- **Contenido:** 5 mapas (4 de mundo + 1 arena instanciada), 7 criaturas, 7 roles, 8 armas, 43 habilidades, 7 misiones + 7 pruebas, 1 mazmorra y 10 pistas; el formato de datos está preparado para añadir más zonas, criaturas, roles, habilidades y mazmorras.
- **Deuda técnica consciente:** `game-server.ts` sigue siendo un orquestador grande (la lógica de dominio ya está en `systems/*`); `ui.ts` concentra las vistas DOM y `tools/generate-assets.ts` sigue siendo un único archivo. `docs/ARCHITECTURE.md` deja el plan de extracción por componentes/servicios sin cambiar el protocolo.

## Créditos

- Código, diseño y arte procedural: este proyecto.
- Música: pistas del catálogo local `home-apps/music/out/v2/piano` (`piano-town-02`, `piano-town-01`, `piano-night-03`, `piano-night-01`, `chill-town-04`), generado con `rpg-loop`.
- [Phaser 3](https://phaser.io/) (MIT), [ws](https://github.com/websockets/ws) (MIT), [Vite](https://vite.dev/) (MIT), [Vitest](https://vitest.dev/) (MIT).
- Fuentes [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) y [VT323](https://fonts.google.com/specimen/VT323) vía `@fontsource` (SIL Open Font License 1.1).
- Sin recursos, nombres ni personajes de Nintendo o Pokémon.
