import {
  BALL_PACKS,
  DUNGEON_IDS,
  DUNGEONS,
  getDungeon,
  dungeonScaling,
  ROLES,
  ROLE_IDS,
  ROLE_SKILLS,
  roleWeapon,
  MAPS,
  MAX_TEAM_SIZE,
  MAX_WEAPON_LEVEL,
  QUESTS,
  ROLE_LABEL,
  SPECIES,
  SPECIES_LIST,
  TYPE_LABEL,
  UNIVERSAL_SKILLS,
  WEAPONS,
  WEAPON_IDS,
  WEAPON_UPGRADES,
  activeHotbarSkills,
  getRole,
  getRoleTrialQuest,
  getMap,
  getQuest,
  getSkill,
  nextUnlockHint,
  passiveTotals,
  questBoard,
  playerXpToNext,
  skillCooldownMs,
  skillEffectsText,
  spentSkillPoints,
  xpToNext,
  type CreatureInstance,
  type Gender,
  type PlayerEffectState,
  type PlayerProfile,
  type QuestDef,
  type RoleId,
  type DungeonResultSummary,
  type DungeonStateSnapshot,
  type PartySnapshot,
  type RoomSnapshot,
  type SkillDef,
  type SpeciesId,
  type WeaponId,
} from '@game/shared';
import type { MusicState } from './audio';
import type { InteractTarget } from './bridge';

export interface JoinData {
  name: string;
  channel: number;
  gender: Gender;
  appearance: number;
  role: RoleId;
  /** Clave de acceso (4–32 caracteres sin espacios). */
  pin: string;
  /** true = iniciar sesión con un héroe existente (nombre + clave). */
  login?: boolean;
}

export interface UIActions {
  onJoin: (data: JoinData) => void;
  onReconnect: () => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onQuestAccept: (questId: string) => void;
  onQuestClaim: (questId: string) => void;
  onTeamEquip: (creatureId: string) => void;
  onTeamUnequip: (creatureId: string) => void;
  onBuyBalls: (quantity: number) => void;
  onUpgradeWeapon: () => void;
  onSkillLearn: (skillId: string) => void;
  onAbilityCast: (skillId: string) => void;
  onPartyInvite: (targetName: string) => void;
  onPartyRespond: (fromId: string, accept: boolean) => void;
  onPartyLeave: () => void;
  onPartyKick: (playerId: string) => void;
  onDungeonEnter: (dungeonId: string) => void;
}

/** Estado que la app empuja a la cabina para pintar la barra de habilidades. */
export interface AbilityStateView {
  effects: PlayerEffectState[];
  cooldowns: Record<string, number>;
}

type ModalKind = 'none' | 'reveal' | 'board' | 'backpack' | 'shop' | 'diary' | 'skills' | 'party' | 'trainer' | 'dungeon' | 'result';

const LAST_NAME_KEY = 'raiz-name';
const LAST_CHANNEL_KEY = 'raiz-channel';
const SESSION_KEY = 'raiz-session';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function hpClass(current: number, max: number): string {
  const ratio = max > 0 ? current / max : 0;
  if (ratio > 0.5) return 'high';
  if (ratio > 0.2) return 'mid';
  return 'low';
}

function pct(current: number, max: number): number {
  return Math.max(0, Math.min(100, Math.round((current / Math.max(1, max)) * 100)));
}

function xpPct(creature: CreatureInstance): number {
  return Math.max(0, Math.min(100, Math.round((creature.xp / xpToNext(creature.level)) * 100)));
}

function readSetting(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSetting(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* sin almacenamiento */
  }
}

function readSession(): { token: string; name: string; channel: number } | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown; name?: unknown; channel?: unknown };
    if (typeof parsed.token !== 'string' || typeof parsed.name !== 'string' || typeof parsed.channel !== 'number') return null;
    return { token: parsed.token, name: parsed.name, channel: parsed.channel };
  } catch {
    return null;
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(ms % 1000 === 0 ? 0 : 1)} s`;
}

function weaponIcon(weapon: WeaponId): string {
  return `/assets/weapon_${weapon}.png`;
}

function creatureSprite(speciesId: SpeciesId): string {
  return `/assets/battle_${speciesId}.png`;
}

function portraitAsset(gender: Gender, appearance: number): string {
  return `/assets/portrait_${gender === 'male' ? 'm' : 'f'}_${appearance}.png`;
}

function roleClass(role: string): string {
  return role === 'heal' ? 'heal' : role === 'shield' ? 'shield' : 'attack';
}

const MUSIC_WIDGET = (prefix: string): string => `
  <section class="panel music-panel" aria-label="Música">
    <div class="music-head">
      <span class="music-note">♪</span>
      <span data-music-title class="music-title">—</span>
      <button type="button" data-music-mute class="mute-btn" title="Silenciar música (M)" aria-pressed="false">MUTE</button>
    </div>
    <div data-music-status class="music-status">Toca la pantalla o escribe para activar la música</div>
    <div class="music-volume">
      <span>VOL</span>
      <input data-music-volume type="range" min="0" max="100" step="1" value="55" aria-label="Volumen de música" />
    </div>
  </section>
`;

const TEMPLATE = `<div id="hud-top" class="hud-top hidden">
  <section class="top-chip location-chip">
    <div id="loc-name" class="loc-name">—</div>
    <div class="sub"><span id="loc-channel">Canal 1</span> · <span id="online-count">1 en línea</span></div>
  </section>
  <section class="top-chip character-chip">
    <div class="char-portrait"><img id="char-portrait" alt="" /></div>
    <div class="char-main">
      <div class="char-head">
        <span id="char-name">—</span><span id="char-level" class="lv">Nv. 1</span><span id="char-class" class="class-tag">—</span>
        <span class="weapon-inline" title="Arma fija · mejora en las forjas de los nuevos mundos">
          <img id="char-weapon-icon" alt="" /><span id="char-weapon-name">Espada</span><span id="char-weapon-level" class="lv">Nv. 1</span>
        </span>
      </div>
      <div class="stat-row"><span class="stat-label">HP</span><div class="bar hp"><span id="char-hp-fill"></span></div><span id="char-hp-text" class="stat-num">40/40</span></div>
      <div class="stat-row"><span class="stat-label xp">XP</span><div class="bar xp"><span id="char-xp-fill"></span></div><span id="char-xp-text" class="stat-num">0/100</span></div>
    </div>
    <div class="char-resources">
      <span class="wallet-item" title="Monedas"><span class="coin" aria-hidden="true"></span><span id="money-text">0</span></span>
      <span class="wallet-item" title="Animabolas"><span class="ball-icon" aria-hidden="true"></span><span id="balls-text">12</span></span>
      <span class="wallet-item" title="Esencias de caza"><span class="essence-icon" aria-hidden="true">✦</span><span id="essence-text">0</span></span>
    </div>
  </section>
  <div class="top-actions">
    <button type="button" id="open-skills-btn" class="btn diary-btn skills-btn" title="Abrir habilidades (K)"><span id="skills-label">Habilidades</span><span id="skills-badge" class="btn-badge hidden">1</span><kbd>K</kbd></button>
    <button type="button" id="open-diary-btn" class="btn diary-btn" title="Abrir diario de misiones (Q)"><span id="diary-label">Misiones (0)</span><kbd>Q</kbd></button>
    <section class="top-chip music-box" aria-label="Música">
      <div class="music-head">
        <span class="music-note">♪</span><span data-music-title class="music-title">—</span>
        <button type="button" data-music-mute class="mute-btn" title="Silenciar música (M)" aria-pressed="false">MUTE</button>
      </div>
      <div data-music-status class="music-status">Toca para activar la música</div>
      <div class="music-volume"><span>VOL</span><input data-music-volume type="range" min="0" max="100" step="1" value="55" aria-label="Volumen de música" /></div>
    </section>
  </div>
</div>

<div id="notice-bar" class="notice-bar idle hidden" role="status" aria-live="polite" data-tone="">
  <span id="notice-icon" class="notice-icon" aria-hidden="true">·</span>
  <span id="notice-text" class="notice-text"></span>
  <span class="notice-tag" aria-hidden="true">AVISOS</span>
</div>

<div id="party-bar" class="party-bar hidden">
  <div id="party-members" class="party-members"></div>
  <div id="dungeon-summary" class="dungeon-summary hidden"></div>
</div>

<div id="stage" aria-label="Juego Vínculo de Raíz">
  <div id="game-root"></div>
  <div id="overlay-root">
    <div id="downed-overlay" class="downed-overlay hidden">
      <p class="downed-title">ESTÁS CAÍDO</p>
      <p class="downed-text">Espera a que el Clérigo te resucite o al final de la incursión.</p>
    </div>
    <div id="prompt" class="prompt hidden" aria-live="polite"></div>
  </div>
</div>

<div id="hud-bottom" class="hud-bottom hidden">
  <div id="team-dock" class="team-dock" role="group" aria-label="Equipo activo"></div>
  <div class="ability-dock">
    <div id="effect-chips" class="effect-chips empty" aria-live="polite"></div>
    <div id="action-bar" class="action-bar" role="group" aria-label="Habilidades del héroe"></div>
  </div>
  <div id="controls-hint" class="controls-hint">
    <span><kbd>WASD</kbd>/<kbd>↑↓←→</kbd> moverse · <kbd>Espacio</kbd>/<kbd>J</kbd> atacar · <kbd>E</kbd> interactuar</span>
    <span><kbd>1</kbd>–<kbd>5</kbd> habilidades · <kbd>B</kbd> mochila · <kbd>Q</kbd> misiones</span>
    <span><kbd>K</kbd> habilidades · <kbd>M</kbd> música · <kbd>Esc</kbd> cerrar</span>
  </div>
</div>

<div id="screen-root">
<div id="join-screen" class="screen">
  <div class="join-sky">
    <div class="join-stars" aria-hidden="true"></div>
    ${MUSIC_WIDGET('reg')}
    <div class="join-mascots" aria-hidden="true">
      <img src="/assets/battle_hojaverde.png" alt="" class="mascot m1" />
      <img src="/assets/battle_brasita.png" alt="" class="mascot m2" />
      <img src="/assets/battle_burbujin.png" alt="" class="mascot m3" />
    </div>
    <form id="join-form" class="join-card panel reg-card" autocomplete="off" novalidate>
      <div class="reg-head">
        <div>
          <p class="eyebrow">REGISTRO DE PERSONAJE · MUNDO COMPARTIDO · SIN PVP</p>
          <h1 class="game-title">VÍNCULO <span>DE RAÍZ</span></h1>
        </div>
        <ol id="reg-steps" class="reg-steps" aria-label="Pasos del registro">
          <li id="reg-step-tab-1" class="active">1 · Personaje</li>
          <li id="reg-step-tab-2">2 · Rol</li>
        </ol>
      </div>
      <div class="join-mode" role="tablist" aria-label="Acceso al juego">
        <button type="button" class="join-mode-btn active" data-join-mode="create" role="tab" aria-selected="true">Crear personaje</button>
        <button type="button" class="join-mode-btn" data-join-mode="login" role="tab" aria-selected="false">Ya tengo personaje</button>
      </div>
      <p id="reg-session-hint" class="reg-session-hint hidden"></p>

      <div id="reg-step-1" class="reg-step">
        <div class="reg-step1-grid">
          <div class="reg-preview-col">
            <div class="reg-portrait-frame"><img id="reg-preview" alt="Vista previa del personaje" /></div>
            <div class="reg-preview-name" id="reg-preview-name">Tu personaje</div>
            <div class="reg-preview-sub" id="reg-preview-sub">Vista previa · 4 direcciones · 4 frames</div>
          </div>
          <div class="reg-fields">
            <label class="field-label" for="reg-name">Nombre de entrenador</label>
            <input id="reg-name" class="text-input" name="name" maxlength="16" minlength="2" placeholder="Ej. Ana" spellcheck="false" autocomplete="off" />
            <div class="reg-two-cols">
              <div>
                <span class="field-label">Género</span>
                <div class="gender-picker" role="group" aria-label="Género">
                  <button type="button" class="gender-option selected" data-gender="male">
                    <img src="/assets/portrait_m_0.png" alt="" /><span>Hombre</span>
                  </button>
                  <button type="button" class="gender-option" data-gender="female">
                    <img src="/assets/portrait_f_0.png" alt="" /><span>Mujer</span>
                  </button>
                </div>
              </div>
              <div>
                <span class="field-label">Paleta</span>
                <div class="palette-picker" role="group" aria-label="Paleta de color">
                  <button type="button" class="palette-swatch selected" data-appearance="0" title="Paleta clásica" aria-label="Paleta 1"></button>
                  <button type="button" class="palette-swatch p2" data-appearance="1" title="Paleta bosque" aria-label="Paleta 2"></button>
                  <button type="button" class="palette-swatch p3" data-appearance="2" title="Paleta maga" aria-label="Paleta 3"></button>
                </div>
              </div>
            </div>
            <label class="field-label" for="reg-channel">Canal</label>
            <select id="reg-channel" class="select-input reg-channel">
              <option value="1">Canal 1</option>
              <option value="2">Canal 2</option>
            </select>
            <label class="field-label" for="reg-pin">Clave de acceso</label>
            <input id="reg-pin" class="text-input" type="password" maxlength="32" placeholder="4–32 caracteres, sin espacios" autocomplete="new-password" spellcheck="false" />
            <p class="reg-note">Al crear tu personaje recibirás un <strong>compañero animal aleatorio</strong> entre 7 especies. Guarda tu clave: la necesitarás para volver a entrar si cierras la sesión.</p>
          </div>
        </div>
        <div class="reg-actions">
          <button type="button" id="reg-next" class="btn primary big">Siguiente: elegir rol →</button>
        </div>
      </div>

      <div id="reg-step-2" class="reg-step hidden">
        <p class="reg-step-lead">Elige tu <strong>rol de batalla</strong>. Queda fijo para siempre y define tus habilidades; empiezas con el Arma de aprendiz y, al nivel 3, la Maestra Eira te forja el arma de tu rol.</p>
        <div id="weapon-options" class="weapon-options" role="radiogroup" aria-label="Rol de batalla"></div>
        <div class="reg-companions">
          <div class="reg-companions-head">
            <span class="field-label">Compañeros posibles</span>
            <span class="reg-note">Uno al azar entrará en tu equipo (máx. 3) y luchará desde la mochila.</span>
          </div>
          <div class="companion-strip">
            ${SPECIES_LIST.map(
              (s) => `<div class="companion-mini"><img src="/assets/battle_${s.id}.png" alt="${escapeHtml(s.name)}" /><span>${escapeHtml(s.name)}</span></div>`,
            ).join('')}
          </div>
        </div>
        <div class="reg-actions reg-actions-split">
          <button type="button" id="reg-back" class="btn">← Volver</button>
          <button type="submit" id="reg-submit" class="btn primary big">Crear personaje y entrar</button>
        </div>
      </div>
      <div id="login-step" class="reg-step hidden">
        <p class="reg-step-lead">¿Ya tienes héroe? Escribe tu <strong>nombre</strong> y tu <strong>clave de acceso</strong> para continuar donde lo dejaste, en este o en otro navegador.</p>
        <div class="login-fields">
          <div>
            <label class="field-label" for="login-name">Nombre de entrenador</label>
            <input id="login-name" class="text-input" maxlength="16" placeholder="Ej. Ana" spellcheck="false" autocomplete="username" />
          </div>
          <div>
            <label class="field-label" for="login-pin">Clave de acceso</label>
            <input id="login-pin" class="text-input" type="password" maxlength="32" placeholder="Tu clave" autocomplete="current-password" spellcheck="false" />
          </div>
          <div>
            <label class="field-label" for="login-channel">Canal</label>
            <select id="login-channel" class="select-input reg-channel">
              <option value="1">Canal 1</option>
              <option value="2">Canal 2</option>
            </select>
          </div>
        </div>
        <p class="reg-note">¿Tu héroe es de antes de que existieran las claves? Escribe la clave que quieras: quedará guardada como suya.</p>
        <div class="reg-actions reg-actions-split">
          <span></span>
          <button type="submit" id="login-submit" class="btn primary big">Entrar con mi héroe</button>
        </div>
      </div>
      <p id="reg-error" class="form-error" role="alert"></p>
      <p class="join-hint">Para probar con dos jugadores abre otra pestaña o una ventana privada y entra en el <strong>mismo canal</strong>. Si cierras la pestaña, vuelve con <strong>«Ya tengo personaje»</strong> y tu clave.</p>
    </form>
    <p class="join-foot">Arte y música originales · Phaser 3 + WebSocket + SQLite</p>
  </div>
</div>
</div>

<div id="modal-root">
  <div id="reveal-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="reveal-title">
    <div class="modal-card panel reveal-card" id="reveal-card"></div>
  </div>

  <div id="board-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="board-title">
    <div class="modal-card panel board-card">
      <div class="modal-head">
        <div>
          <p class="eyebrow">TABLÓN DE VILLA RAÍZ</p>
          <h2 id="board-title">Misiones</h2>
        </div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <p class="modal-lead">Sube de nivel para desbloquear nuevas misiones y mapas. Las misiones bloqueadas aparecen con candado.</p>
      <div id="quest-board" class="quest-board"></div>
    </div>
  </div>

  <div id="backpack-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="backpack-title">
    <div class="modal-card panel backpack-card">
      <div class="modal-head">
        <div>
          <p class="eyebrow">MOCHILA Y EQUIPO</p>
          <h2 id="backpack-title">Tus compañeros</h2>
        </div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <p class="modal-lead">Sólo las <strong>3 criaturas del equipo</strong> activan su habilidad. Las de la mochila viajan contigo, pero descansan hasta que las equipes. No caminan por el mapa.</p>
      <div id="backpack-content"></div>
    </div>
  </div>

  <div id="diary-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="diary-title">
    <div class="modal-card panel diary-card">
      <div class="modal-head">
        <div>
          <p class="eyebrow">DIARIO DE MISIONES</p>
          <h2 id="diary-title">Misiones activas</h2>
        </div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <p id="diary-unlock" class="modal-lead"></p>
      <div id="diary-content"></div>
      <p class="board-note">Acepta y entrega misiones desde este diario en cualquier lugar del mundo. El tablón de Villa Raíz sigue disponible como recordatorio, incluidas las misiones bloqueadas por nivel.</p>
    </div>
  </div>

  <div id="skills-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="skills-title">
    <div class="modal-card panel skills-card">
      <div class="modal-head">
        <div>
          <p class="eyebrow">HABILIDADES DEL HÉROE</p>
          <h2 id="skills-title">Habilidades</h2>
        </div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <div id="skills-summary" class="skills-summary"></div>
      <div id="skills-content" class="skills-content"></div>
      <p class="board-note">Cada rango cuesta 1 punto de habilidad (ganas 1 por nivel). Las universales sirven a cualquier clase; las de clase dependen de tu arma, que es fija para siempre. Las pasivas actúan solas en cuanto las aprendes.</p>
    </div>
  </div>

  <div id="party-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="party-title">
    <div class="modal-card panel party-card">
      <div class="modal-head">
        <div>
          <p class="eyebrow">PARTY</p>
          <h2 id="party-title">Tu grupo</h2>
        </div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <p class="modal-lead">La party comparte progreso de misiones en la misma sala y da +10 % de XP por miembro extra. Podréis entrar juntos en las mazmorras del Capitán Dorn.</p>
      <div id="party-invite-banner" class="party-invite-banner hidden"></div>
      <div id="party-content"></div>
      <form id="party-invite-form" class="party-invite-form" autocomplete="off">
        <input id="party-invite-name" class="text-input" maxlength="16" placeholder="Nombre del héroe a invitar" spellcheck="false" />
        <button type="submit" class="btn primary small">Invitar</button>
      </form>
      <p class="board-note">Las invitaciones caducan a los 30 s. No puedes dejar la party dentro de una mazmorra.</p>
    </div>
  </div>

  <div id="trainer-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="trainer-title">
    <div class="modal-card panel trainer-card" id="trainer-card"></div>
  </div>

  <div id="dungeon-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="dungeon-title">
    <div class="modal-card panel dungeon-card" id="dungeon-card"></div>
  </div>

  <div id="result-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="result-title">
    <div class="modal-card panel result-card" id="result-card"></div>
  </div>

  <div id="shop-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="shop-title">
    <div class="modal-card panel shop-card" id="shop-card"></div>
  </div>

  <div id="disconnect-modal" class="modal hidden" role="alertdialog" aria-modal="true">
    <div class="modal-card panel disconnect-card">
      <p class="eyebrow">SIN CONEXIÓN</p>
      <h2>Conexión perdida</h2>
      <p id="disconnect-text" class="modal-lead">El servidor cerró la conexión.</p>
      <button id="reconnect-btn" type="button" class="btn primary">Reconectar</button>
    </div>
  </div>
</div>`;

/**
 * Capa DOM completa: registro en 2 pasos, HUD de personaje/equipo, tablón,
 * mochila, bazar/forja, revelación de compañero, avisos y música.
 */
export class GameUI {
  private readonly root: HTMLElement;
  private readonly actions: UIActions;

  private profile: PlayerProfile | null = null;
  private room: RoomSnapshot | null = null;
  private music: MusicState | null = null;
  private modal: ModalKind = 'none';
  private shopKind: 'shop' | 'forge' = 'shop';
  private disconnected = false;
  private modalBusy = false;
  private abilityView: AbilityStateView = { effects: [], cooldowns: {} };
  private chipSig = '';

  // Cola de avisos: uno visible a la vez en #notice-bar (nunca se apilan sobre el mapa).
  private noticeQueue: Array<{ message: string; tone: 'info' | 'good' | 'warn' }> = [];
  private noticeTimer: number | null = null;
  private currentNotice: { message: string; tone: 'info' | 'good' | 'warn' } | null = null;
  private party: PartySnapshot | null = null;
  private dungeon: DungeonStateSnapshot | null = null;
  private pendingInvite: { fromId: string; fromName: string; fromRole: string } | null = null;
  private lastResult: DungeonResultSummary | null = null;

  private joinBusy = false;
  private reconnectBusy = false;
  private started = false;

  // Estado del registro
  private joinMode: 'create' | 'login' = 'create';
  private regStep: 1 | 2 = 1;
  private regGender: Gender = 'male';
  private regAppearance = 0;
  private regRole: RoleId = 'warrior';

  constructor(root: HTMLElement, actions: UIActions) {
    this.root = root;
    this.actions = actions;
    this.root.innerHTML = TEMPLATE;
    this.renderRoleOptions();
    this.prefillRegistration();
    this.bindEvents();
    this.applyRegistrationPreview();
  }

  /* ---------------------------------- DOM helpers ---------------------------------- */

  private q<T extends HTMLElement>(selector: string): T {
    const el = this.root.querySelector<T>(selector);
    if (!el) throw new Error(`Elemento UI no encontrado: ${selector}`);
    return el;
  }

  private byId<T extends HTMLElement>(id: string): T {
    return this.q<T>(`#${id}`);
  }

  /* ---------------------------------- Registro ---------------------------------- */

  private prefillRegistration(): void {
    const nameInput = this.byId<HTMLInputElement>('reg-name');
    const channelSelect = this.byId<HTMLSelectElement>('reg-channel');
    const session = readSession();
    const lastChannel = readSetting(LAST_CHANNEL_KEY);
    const initialChannel = session?.channel ?? (lastChannel === '2' ? 2 : 1);
    channelSelect.value = String(initialChannel);
    this.byId<HTMLSelectElement>('login-channel').value = String(initialChannel);
    const initialName = session?.name ?? readSetting(LAST_NAME_KEY) ?? '';
    nameInput.value = initialName;
    this.byId<HTMLInputElement>('login-name').value = initialName;
    const hint = this.byId('reg-session-hint');
    if (session) {
      hint.textContent = `Sesión guardada en esta pestaña: "${session.name}". Puedes entrar con ese nombre sin clave; si cierras la pestaña, usa «Ya tengo personaje» con tu clave.`;
      hint.classList.remove('hidden');
    }
  }

  private setJoinMode(mode: 'create' | 'login'): void {
    this.joinMode = mode;
    const login = mode === 'login';
    this.root.querySelectorAll<HTMLElement>('[data-join-mode]').forEach((btn) => {
      const active = btn.dataset.joinMode === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    this.byId('reg-steps').classList.toggle('hidden', login);
    this.byId('reg-step-1').classList.toggle('hidden', login || this.regStep !== 1);
    this.byId('reg-step-2').classList.toggle('hidden', login || this.regStep !== 2);
    this.byId('login-step').classList.toggle('hidden', !login);
    this.byId('reg-error').textContent = '';
    if (login) this.byId<HTMLInputElement>('login-name').focus();
  }

  private renderRoleOptions(): void {
    const container = this.byId('weapon-options');
    container.innerHTML = ROLE_IDS.map((roleId) => {
      const role = ROLES[roleId];
      const weapon = WEAPONS[role.weapon];
      const selected = roleId === this.regRole;
      return `
        <button type="button" class="weapon-option${selected ? ' selected' : ''}" data-role="${roleId}" role="radio" aria-checked="${selected}">
          <span class="weapon-icon"><img src="${weaponIcon(role.weapon)}" alt="" /></span>
          <span class="weapon-info">
            <strong>${escapeHtml(role.name)}</strong>
            <em>${escapeHtml(role.combatRole)}</em>
            <small>${escapeHtml(role.tagline)}</small>
            <span class="weapon-stats">Empiezas con <b>Arma de aprendiz</b> · gana su ${escapeHtml(weapon.name)} al nivel 3</span>
          </span>
        </button>`;
    }).join('');
  }

  private applyRegistrationPreview(): void {
    const image = this.byId<HTMLImageElement>('reg-preview');
    image.src = portraitAsset(this.regGender, this.regAppearance);
    const name = this.byId<HTMLInputElement>('reg-name').value.trim() || 'Tu personaje';
    this.byId('reg-preview-name').textContent = name;
    const genderNote = this.regGender === 'male' ? 'Hombre' : 'Mujer';
    const role = ROLES[this.regRole];
    this.byId('reg-preview-sub').textContent = `${genderNote} · ${role.name} · ${role.combatRole}`;
    this.root.querySelectorAll<HTMLElement>('[data-gender]').forEach((el) => {
      el.classList.toggle('selected', el.dataset.gender === this.regGender);
      el.setAttribute('aria-pressed', String(el.dataset.gender === this.regGender));
    });
    this.root.querySelectorAll<HTMLElement>('[data-appearance]').forEach((el) => {
      el.classList.toggle('selected', Number(el.dataset.appearance) === this.regAppearance);
      el.setAttribute('aria-pressed', String(Number(el.dataset.appearance) === this.regAppearance));
    });
    this.root.querySelectorAll<HTMLElement>('[data-role]').forEach((el) => {
      const selected = el.dataset.role === this.regRole;
      el.classList.toggle('selected', selected);
      el.setAttribute('aria-checked', String(selected));
    });
  }

  private setRegStep(step: 1 | 2): void {
    this.regStep = step;
    this.byId('reg-step-1').classList.toggle('hidden', step !== 1);
    this.byId('reg-step-2').classList.toggle('hidden', step !== 2);
    this.byId('reg-step-tab-1').classList.toggle('active', step === 1);
    this.byId('reg-step-tab-2').classList.toggle('active', step === 2);
    this.byId('reg-error').textContent = '';
    if (step === 2) this.applyRegistrationPreview();
    else this.byId<HTMLInputElement>('reg-name').focus();
  }

  private nextRegStep(): void {
    const name = this.byId<HTMLInputElement>('reg-name').value.trim();
    if (name.length < 2) {
      this.byId('reg-error').textContent = 'Escribe un nombre de al menos 2 caracteres.';
      this.byId<HTMLInputElement>('reg-name').focus();
      return;
    }
    this.byId('reg-error').textContent = '';
    this.setRegStep(2);
  }

  private submitRegistration(): void {
    if (this.joinBusy) return;
    if (this.regStep === 1) {
      this.nextRegStep();
      return;
    }
    const nameInput = this.byId<HTMLInputElement>('reg-name');
    const name = nameInput.value.trim();
    const error = this.byId('reg-error');
    if (name.length < 2) {
      this.setRegStep(1);
      error.textContent = 'Escribe un nombre de al menos 2 caracteres.';
      nameInput.focus();
      return;
    }
    const pin = this.byId<HTMLInputElement>('reg-pin').value;
    if (pin.length < 4 || /\s/.test(pin)) {
      this.setRegStep(1);
      error.textContent = 'Elige una clave de acceso de 4 a 32 caracteres (sin espacios).';
      this.byId<HTMLInputElement>('reg-pin').focus();
      return;
    }
    const channel = Number(this.byId<HTMLSelectElement>('reg-channel').value) === 2 ? 2 : 1;
    error.textContent = '';
    this.joinBusy = true;
    this.setJoinButtonsDisabled(true);
    writeSetting(LAST_NAME_KEY, name);
    writeSetting(LAST_CHANNEL_KEY, String(channel));
    this.actions.onJoin({
      name,
      channel,
      gender: this.regGender,
      appearance: this.regAppearance,
      role: this.regRole,
      pin,
    });
  }

  private submitLogin(): void {
    if (this.joinBusy) return;
    const nameInput = this.byId<HTMLInputElement>('login-name');
    const pinInput = this.byId<HTMLInputElement>('login-pin');
    const name = nameInput.value.trim();
    const pin = pinInput.value;
    const error = this.byId('reg-error');
    if (name.length < 2) {
      error.textContent = 'Escribe tu nombre de entrenador.';
      nameInput.focus();
      return;
    }
    if (pin.length < 4 || /\s/.test(pin)) {
      error.textContent = 'Escribe tu clave de acceso (4 a 32 caracteres, sin espacios).';
      pinInput.focus();
      return;
    }
    const channel = Number(this.byId<HTMLSelectElement>('login-channel').value) === 2 ? 2 : 1;
    error.textContent = '';
    this.joinBusy = true;
    this.setJoinButtonsDisabled(true);
    writeSetting(LAST_NAME_KEY, name);
    writeSetting(LAST_CHANNEL_KEY, String(channel));
    this.actions.onJoin({
      name,
      channel,
      gender: this.regGender,
      appearance: this.regAppearance,
      role: this.regRole,
      pin,
      login: true,
    });
  }

  private setJoinButtonsDisabled(disabled: boolean): void {
    for (const id of ['reg-next', 'reg-back', 'reg-submit', 'login-submit']) {
      const button = this.byId<HTMLButtonElement>(id);
      button.disabled = disabled;
      if (id === 'reg-submit') button.textContent = disabled ? 'Creando personaje…' : 'Crear personaje y entrar';
      if (id === 'login-submit') button.textContent = disabled ? 'Entrando…' : 'Entrar con mi héroe';
    }
  }

  joinFailed(message: string): void {
    this.joinBusy = false;
    this.setJoinButtonsDisabled(false);
    if (this.joinMode === 'create' && this.regStep === 2 && /nombre/i.test(message)) {
      this.setRegStep(1);
      const nameError = this.byId('reg-error');
      nameError.textContent = message;
      return;
    }
    this.byId('reg-error').textContent = message;
  }

  /* ---------------------------------- Eventos ---------------------------------- */

  private bindEvents(): void {
    this.byId<HTMLFormElement>('join-form').addEventListener('submit', (event) => {
      event.preventDefault();
      if (this.joinBusy) return;
      if (this.joinMode === 'login') {
        this.submitLogin();
        return;
      }
      if (this.regStep === 1) this.nextRegStep();
      else this.submitRegistration();
    });
    this.byId<HTMLButtonElement>('reg-next').addEventListener('click', () => this.nextRegStep());
    this.byId<HTMLButtonElement>('reg-back').addEventListener('click', () => this.setRegStep(1));
    this.byId<HTMLInputElement>('reg-name').addEventListener('input', () => {
      this.byId('reg-error').textContent = '';
      this.applyRegistrationPreview();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-music-mute]').forEach((button) => {
      button.addEventListener('click', () => this.actions.onToggleMute());
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-music-volume]').forEach((input) => {
      input.addEventListener('input', () => this.actions.onVolumeChange(Number(input.value) / 100));
    });

    // Party: invitar por nombre desde el modal (P).
    this.byId<HTMLFormElement>('party-invite-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const input = this.byId<HTMLInputElement>('party-invite-name');
      const targetName = input.value.trim();
      if (!targetName) return;
      input.value = '';
      this.actions.onPartyInvite(targetName);
    });

    this.byId<HTMLButtonElement>('reconnect-btn').addEventListener('click', () => {
      if (this.reconnectBusy) return;
      this.reconnectBusy = true;
      const button = this.byId<HTMLButtonElement>('reconnect-btn');
      button.disabled = true;
      button.textContent = 'Reconectando…';
      this.actions.onReconnect();
    });

    this.byId('modal-root').addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      if (target.classList.contains('modal')) {
        // Clic en el fondo: sólo cierra tablón, mochila o tienda.
        const id = target.id;
        if (
          id === 'board-modal' ||
          id === 'backpack-modal' ||
          id === 'shop-modal' ||
          id === 'diary-modal' ||
          id === 'skills-modal' ||
          id === 'party-modal' ||
          id === 'trainer-modal' ||
          id === 'dungeon-modal' ||
          id === 'result-modal'
        ) {
          this.closeModal();
        }
      }
    });

    this.root.addEventListener('click', (event) => this.handleClick(event));
    window.addEventListener('keydown', (event) => this.handleGlobalKey(event));
  }

  private handleClick(event: Event): void {
    const target = event.target as HTMLElement;

    const modeBtn = target.closest<HTMLElement>('[data-join-mode]');
    if (modeBtn?.dataset.joinMode === 'create' || modeBtn?.dataset.joinMode === 'login') {
      if (modeBtn.dataset.joinMode !== this.joinMode) this.setJoinMode(modeBtn.dataset.joinMode);
      return;
    }

    if (target.closest('[data-close-modal]')) {
      this.closeModal();
      return;
    }
    const gender = target.closest<HTMLElement>('[data-gender]');
    if (gender) {
      this.regGender = gender.dataset.gender === 'female' ? 'female' : 'male';
      this.applyRegistrationPreview();
      return;
    }
    const swatch = target.closest<HTMLElement>('[data-appearance]');
    if (swatch) {
      this.regAppearance = Math.max(0, Math.min(2, Number(swatch.dataset.appearance) || 0));
      this.applyRegistrationPreview();
      return;
    }
    const roleBtn = target.closest<HTMLElement>('[data-role]');
    if (roleBtn?.dataset.role) {
      this.regRole = roleBtn.dataset.role as RoleId;
      this.applyRegistrationPreview();
      return;
    }
    if (target.closest('#open-backpack-btn')) {
      this.openBackpack();
      return;
    }
    if (target.closest('#open-diary-btn')) {
      if (this.modal === 'diary') this.closeModal();
      else if (this.modal === 'none') this.openDiary();
      return;
    }
    if (target.closest('[data-party-respond]')) {
      const btn = target.closest<HTMLElement>('[data-party-respond]')!;
      this.actions.onPartyRespond(btn.dataset.partyRespond!, btn.dataset.accept === '1');
      return;
    }
    if (target.closest('#party-leave-btn')) {
      this.actions.onPartyLeave();
      return;
    }
    const kick = target.closest<HTMLElement>('[data-party-kick]');
    if (kick?.dataset.partyKick) {
      this.actions.onPartyKick(kick.dataset.partyKick);
      return;
    }
    if (target.closest('[data-dungeon-enter]')) {
      const btn = target.closest<HTMLElement>('[data-dungeon-enter]')!;
      // Cierra el modal para entrar en la arena (el resultado abrirá el suyo).
      this.modalBusy = true;
      this.closeModal();
      this.actions.onDungeonEnter(btn.dataset.dungeonEnter!);
      return;
    }
    if (target.closest('#open-skills-btn')) {
      if (this.modal === 'skills') this.closeModal();
      else if (this.modal === 'none') this.openSkills();
      return;
    }
    const abilityBtn = target.closest<HTMLElement>('[data-ability-cast]');
    if (abilityBtn?.dataset.abilityCast) {
      this.actions.onAbilityCast(abilityBtn.dataset.abilityCast);
      return;
    }
    if (this.modalBusy) return;

    const skillBtn = target.closest<HTMLElement>('[data-skill-learn]');
    if (skillBtn?.dataset.skillLearn) {
      const skillId = skillBtn.dataset.skillLearn;
      this.modalBusy = true;
      this.renderOpenModal();
      this.actions.onSkillLearn(skillId);
      return;
    }

    const questBtn = target.closest<HTMLElement>('[data-quest-action]');
    if (questBtn) {
      const action = questBtn.dataset.questAction;
      const questId = questBtn.dataset.questId;
      if (!questId) return;
      this.modalBusy = true;
      this.renderOpenModal();
      if (action === 'accept') this.actions.onQuestAccept(questId);
      else if (action === 'claim') this.actions.onQuestClaim(questId);
      return;
    }
    const equipBtn = target.closest<HTMLElement>('[data-team-equip]');
    if (equipBtn) {
      const id = equipBtn.dataset.teamEquip;
      if (!id) return;
      this.modalBusy = true;
      this.renderOpenModal();
      this.actions.onTeamEquip(id);
      return;
    }
    const unequipBtn = target.closest<HTMLElement>('[data-team-unequip]');
    if (unequipBtn) {
      const id = unequipBtn.dataset.teamUnequip;
      if (!id) return;
      this.modalBusy = true;
      this.renderOpenModal();
      this.actions.onTeamUnequip(id);
      return;
    }
    const buyBtn = target.closest<HTMLElement>('[data-buy-balls]');
    if (buyBtn) {
      const quantity = Number(buyBtn.dataset.buyBalls);
      if (quantity !== 1 && quantity !== 5) return;
      this.modalBusy = true;
      this.renderOpenModal();
      this.actions.onBuyBalls(quantity);
      return;
    }
    if (target.closest('#upgrade-weapon-btn')) {
      this.modalBusy = true;
      this.renderOpenModal();
      this.actions.onUpgradeWeapon();
    }
  }

  private handleGlobalKey(event: KeyboardEvent): void {
    if (isTypingTarget(event.target)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if ((event.key === 'm' || event.key === 'M') && !this.disconnected) {
      this.actions.onToggleMute();
      return;
    }
    if (event.key === 'Escape') {
      if (
        this.modal === 'board' ||
        this.modal === 'backpack' ||
        this.modal === 'shop' ||
        this.modal === 'diary' ||
        this.modal === 'skills' ||
        this.modal === 'party' ||
        this.modal === 'trainer' ||
        this.modal === 'dungeon' ||
        this.modal === 'result'
      ) {
        event.preventDefault();
        this.closeModal();
      }
      return;
    }
    if (!this.started || !this.profile || this.disconnected) return;
    if (event.key === 'b' || event.key === 'B') {
      event.preventDefault();
      if (this.modal === 'backpack') this.closeModal();
      else if (this.modal === 'none') this.openBackpack();
      return;
    }
    if (event.key === 'q' || event.key === 'Q') {
      event.preventDefault();
      if (this.modal === 'diary') this.closeModal();
      else if (this.modal === 'none') this.openDiary();
      return;
    }
    if (event.key === 'k' || event.key === 'K') {
      event.preventDefault();
      if (this.modal === 'skills') this.closeModal();
      else if (this.modal === 'none') this.openSkills();
      return;
    }
    if (event.key === 'p' || event.key === 'P') {
      event.preventDefault();
      if (this.modal === 'party') this.closeModal();
      else if (this.modal === 'none') this.openParty();
    }
  }

  /* ---------------------------------- Conexión / mundo ---------------------------------- */

  hasBlockingModal(): boolean {
    return this.modal !== 'none' || this.disconnected;
  }

  private applyModalVisibility(): void {
    this.byId('reveal-modal').classList.toggle('hidden', this.modal !== 'reveal');
    this.byId('board-modal').classList.toggle('hidden', this.modal !== 'board');
    this.byId('backpack-modal').classList.toggle('hidden', this.modal !== 'backpack');
    this.byId('shop-modal').classList.toggle('hidden', this.modal !== 'shop');
    this.byId('diary-modal').classList.toggle('hidden', this.modal !== 'diary');
    this.byId('skills-modal').classList.toggle('hidden', this.modal !== 'skills');
    this.byId('party-modal').classList.toggle('hidden', this.modal !== 'party');
    this.byId('trainer-modal').classList.toggle('hidden', this.modal !== 'trainer');
    this.byId('dungeon-modal').classList.toggle('hidden', this.modal !== 'dungeon');
    this.byId('result-modal').classList.toggle('hidden', this.modal !== 'result');
    this.byId('disconnect-modal').classList.toggle('hidden', !this.disconnected);
    if (this.modal === 'none' && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private renderOpenModal(): void {
    switch (this.modal) {
      case 'board':
        this.renderBoard();
        break;
      case 'backpack':
        this.renderBackpack();
        break;
      case 'shop':
        this.renderShop();
        break;
      case 'diary':
        this.renderDiary();
        break;
      case 'skills':
        this.renderSkills();
        break;
      case 'party':
        this.renderPartyModal();
        break;
      case 'trainer':
        this.renderTrainerModal();
        break;
      case 'dungeon':
        this.renderDungeonModal();
        break;
      case 'result':
        this.renderResultModal();
        break;
      default:
        break;
    }
  }

  openBoard(): void {
    if (!this.profile) return;
    this.modal = 'board';
    this.modalBusy = false;
    this.renderBoard();
    this.applyModalVisibility();
  }

  openBackpack(): void {
    if (!this.profile) return;
    this.modal = 'backpack';
    this.modalBusy = false;
    this.renderBackpack();
    this.applyModalVisibility();
  }

  openShop(kind: 'shop' | 'forge'): void {
    if (!this.profile) return;
    this.shopKind = kind;
    this.modal = 'shop';
    this.modalBusy = false;
    this.renderShop();
    this.applyModalVisibility();
  }

  openDiary(): void {
    if (!this.profile) return;
    this.modal = 'diary';
    this.modalBusy = false;
    this.renderDiary();
    this.applyModalVisibility();
  }

  openSkills(): void {
    if (!this.profile) return;
    this.modal = 'skills';
    this.modalBusy = false;
    this.renderSkills();
    this.applyModalVisibility();
  }

  openParty(): void {
    if (!this.profile) return;
    this.modal = 'party';
    this.modalBusy = false;
    this.renderPartyModal();
    this.applyModalVisibility();
  }

  openTrainer(): void {
    if (!this.profile) return;
    this.modal = 'trainer';
    this.modalBusy = false;
    this.renderTrainerModal();
    this.applyModalVisibility();
  }

  openDungeon(): void {
    if (!this.profile) return;
    this.modal = 'dungeon';
    this.modalBusy = false;
    this.renderDungeonModal();
    this.applyModalVisibility();
  }

  closeModal(): void {
    if (this.modal === 'none') return;
    this.modal = 'none';
    this.modalBusy = false;
    this.applyModalVisibility();
  }

  /** Cierra cualquier modal abierto al cambiar de mapa (p. ej. al entrar en una mazmorra). */
  closeModalOnMapChange(): void {
    if (this.modal === 'none' || this.modal === 'result') return;
    this.modal = 'none';
    this.modalBusy = false;
    this.applyModalVisibility();
  }

  /** La llama App cuando llega un error para desbloquear botones del modal abierto. */
  ackModal(): void {
    this.modalBusy = false;
    this.renderOpenModal();
  }

  private openReveal(starter: CreatureInstance): void {
    const species = SPECIES[starter.speciesId];
    const card = this.byId('reveal-card');
    card.innerHTML = `
      <p class="eyebrow">PRIMER COMPAÑERO · ALEATORIO ENTRE 7</p>
      <h2 id="reveal-title">¡Has recibido a ${escapeHtml(species.name)}!</h2>
      <div class="reveal-body">
        <div class="reveal-art"><img src="${creatureSprite(species.id)}" alt="${escapeHtml(species.name)}" /></div>
        <div class="reveal-info">
          <div class="reveal-chips">
            <span class="type-chip type-${species.type}">${TYPE_LABEL[species.type]}</span>
            <span class="role-chip role-${roleClass(species.role)}">${ROLE_LABEL[species.role]}</span>
            <span class="lv">Nv. ${starter.level}</span>
          </div>
          <p class="reveal-desc">${escapeHtml(species.description)}</p>
          <div class="skill-box">
            <span class="skill-kicker">Habilidad automática · ${ROLE_LABEL[species.role]}</span>
            <strong>${escapeHtml(species.skill.name)}</strong>
            <p>${escapeHtml(species.skill.description)}</p>
          </div>
          <p class="reg-note">Está en tu <strong>equipo (1/3)</strong>. Aunque no camina por el mapa, actuará solo desde la mochila: pulsa <kbd>B</kbd> para gestionar tu equipo y tu mochila.</p>
        </div>
      </div>
      <div class="reg-actions"><button type="button" class="btn primary big" data-close-modal>¡Vamos!</button></div>`;
    this.modal = 'reveal';
    this.applyModalVisibility();
  }

  enterWorld(profile: PlayerProfile, room: RoomSnapshot, newCharacter: boolean, starter?: CreatureInstance): void {
    this.started = true;
    this.joinBusy = false;
    this.profile = profile;
    this.room = room;
    this.disconnected = false;
    this.reconnectBusy = false;
    this.modal = 'none';
    this.modalBusy = false;
    this.abilityView = { effects: [], cooldowns: {} };
    this.chipSig = '';
    this.setJoinButtonsDisabled(false);
    this.byId('reg-error').textContent = '';
    this.byId('join-screen').classList.add('hidden');
    this.byId('hud-top').classList.remove('hidden');
    this.byId('hud-bottom').classList.remove('hidden');
    this.byId('notice-bar').classList.remove('hidden');
    this.byId('downed-overlay').classList.add('hidden');
    this.resetNotices();
    this.showNextNotice();
    const reconnectButton = this.byId<HTMLButtonElement>('reconnect-btn');
    reconnectButton.disabled = false;
    reconnectButton.textContent = 'Reconectar';
    this.applyModalVisibility();
    this.renderHud();
    if (newCharacter && starter) this.openReveal(starter);
  }

  joinScreenVisible(): boolean {
    return !this.byId('join-screen').classList.contains('hidden');
  }

  showDisconnected(message: string): void {
    this.disconnected = true;
    this.reconnectBusy = false;
    this.byId('disconnect-text').textContent = message;
    const button = this.byId<HTMLButtonElement>('reconnect-btn');
    button.disabled = false;
    button.textContent = 'Reconectar';
    this.applyModalVisibility();
  }

  hideDisconnect(): void {
    this.disconnected = false;
    this.applyModalVisibility();
  }

  /* ---------------------------------- Estado ---------------------------------- */

  updateProfile(profile: PlayerProfile): void {
    this.profile = profile;
    this.modalBusy = false;
    if (this.started) {
      this.renderHud();
      this.renderOpenModal();
      this.renderPartyBar();
      const overlay = this.byId('downed-overlay');
      overlay.classList.toggle('hidden', !profile.downed);
    }
  }

  updateRoom(room: RoomSnapshot): void {
    this.room = room;
    if (this.started) this.renderHud();
  }

  updateMusic(state: MusicState): void {
    this.music = state;
    this.renderMusic();
  }

  setPrompt(target: InteractTarget | null): void {
    const prompt = this.byId('prompt');
    if (!target) {
      prompt.classList.add('hidden');
      return;
    }
    if (target.kind === 'info') {
      prompt.innerHTML = `<span class="prompt-info">${escapeHtml(target.label)}</span>`;
      prompt.classList.add('info');
    } else {
      prompt.innerHTML = `<kbd>E</kbd><span>${escapeHtml(target.label)}</span>`;
      prompt.classList.remove('info');
    }
    prompt.classList.remove('hidden');
  }

  /** Encola un aviso en la franja única #notice-bar (nunca se apilan sobre el mapa). */
  toast(message: string, tone: 'info' | 'good' | 'warn' = 'info'): void {
    const text = message.trim();
    if (!text) return;
    // Los niveles de una misma criatura se fusionan en un solo aviso con el nivel mayor.
    const levelUp = /^¡(.+?) sube al nivel (\d+)!$/.exec(text);
    if (levelUp) {
      const pending = [...(this.currentNotice ? [this.currentNotice] : []), ...this.noticeQueue];
      const existing = pending.find((notice) => {
        const match = /^¡(.+?) sube al nivel (\d+)!$/.exec(notice.message);
        return Boolean(match && match[1] === levelUp[1]);
      });
      if (existing) {
        const previousLevel = Number((/^¡(.+?) sube al nivel (\d+)!$/.exec(existing.message) ?? [])[2] ?? 0);
        if (Number(levelUp[2]) > previousLevel) {
          existing.message = text;
          if (existing === this.currentNotice) this.renderCurrentNotice();
        }
        return;
      }
    }
    if (this.currentNotice?.message === text) return;
    if (this.noticeQueue.some((notice) => notice.message === text)) return;
    this.noticeQueue.push({ message: text, tone });
    this.showNextNotice();
  }

  private resetNotices(): void {
    if (this.noticeTimer !== null) {
      window.clearTimeout(this.noticeTimer);
      this.noticeTimer = null;
    }
    this.noticeQueue = [];
    this.currentNotice = null;
  }

  private renderCurrentNotice(): void {
    const current = this.currentNotice;
    if (!current) return;
    const bar = this.byId('notice-bar');
    bar.classList.remove('idle');
    bar.dataset.tone = current.tone;
    this.byId('notice-icon').textContent = current.tone === 'warn' ? '⚠' : current.tone === 'good' ? '★' : 'ℹ';
    const text = this.byId('notice-text');
    text.textContent = current.message;
    text.title = current.message;
  }

  private showNextNotice(): void {
    if (this.noticeTimer !== null) return;
    const next = this.noticeQueue.shift();
    const bar = this.byId('notice-bar');
    if (!next) {
      this.currentNotice = null;
      bar.classList.add('idle');
      bar.dataset.tone = '';
      this.byId('notice-icon').textContent = '·';
      const text = this.byId('notice-text');
      text.textContent = 'Los avisos aparecerán aquí, de uno en uno.';
      text.title = '';
      return;
    }
    this.currentNotice = next;
    this.renderCurrentNotice();
    this.noticeTimer = window.setTimeout(
      () => {
        this.noticeTimer = null;
        this.showNextNotice();
      },
      next.tone === 'warn' ? 3200 : 2600,
    );
  }

  /* ---------------------------------- Música ---------------------------------- */

  private renderMusic(): void {
    const music = this.music;
    if (!music) return;
    this.root.querySelectorAll<HTMLElement>('[data-music-title]').forEach((el) => {
      el.textContent = music.title;
      el.title = music.title;
    });
    let status: string;
    if (music.error) status = music.error;
    else if (!music.unlocked) status = 'Toca la pantalla o escribe para activar la música';
    else if (music.loading) status = 'Cargando pista…';
    else if (music.playing) status = music.muted ? 'En pausa (silenciada)' : 'Sonando en loop · crossfade';
    else status = 'Preparando música…';
    this.root.querySelectorAll<HTMLElement>('[data-music-status]').forEach((el) => {
      el.textContent = status;
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-music-mute]').forEach((button) => {
      button.classList.toggle('active', music.muted);
      button.setAttribute('aria-pressed', String(music.muted));
      button.textContent = music.muted ? 'MUDO' : 'MUTE';
    });
    const value = String(Math.round(music.volume * 100));
    this.root.querySelectorAll<HTMLInputElement>('[data-music-volume]').forEach((input) => {
      if (input.value !== value) input.value = value;
    });
  }

  /* ---------------------------------- HUD ---------------------------------- */

  private renderHud(): void {
    const profile = this.profile;
    if (!profile) return;
    const map = MAPS[profile.mapId];
    this.byId('loc-name').textContent = map ? map.name : profile.mapId;
    this.byId('loc-channel').textContent = `Canal ${this.room?.channel ?? profile.channel}`;
    const online = (this.room?.players.length ?? 0) + 1;
    this.byId('online-count').textContent = online === 1 ? '1 en línea' : `${online} en línea`;
    this.renderCharacter(profile);
    this.renderTeam(profile);
    this.renderAbilities(profile);
    this.renderDiaryButton(profile);
    this.renderSkillsButton(profile);
    this.renderMusic();
  }

  private renderCharacter(profile: PlayerProfile): void {
    const portrait = this.byId<HTMLImageElement>('char-portrait');
    portrait.src = portraitAsset(profile.gender, profile.appearance);
    portrait.alt = profile.name;
    this.byId('char-name').textContent = profile.name;
    this.byId('char-level').textContent = `Nv. ${profile.level}`;
    this.byId('char-class').textContent = ROLES[profile.role].name;
    const next = nextUnlockHint(profile.level);
    this.byId('char-level').title = next ? `Próximo desbloqueo: ${next}` : 'Todos los mapas desbloqueados';
    const hpFill = this.byId('char-hp-fill');
    hpFill.style.width = `${pct(profile.hp, profile.maxHp)}%`;
    hpFill.className = hpClass(profile.hp, profile.maxHp);
    this.byId('char-hp-text').textContent = `${profile.hp}/${profile.maxHp}`;
    const xpNeed = playerXpToNext(profile.level);
    this.byId('char-xp-fill').style.width = `${Math.min(100, Math.round((profile.xp / xpNeed) * 100))}%`;
    this.byId('char-xp-text').textContent = `${profile.xp}/${xpNeed}`;

    const weapon = WEAPONS[profile.weapon];
    const icon = this.byId<HTMLImageElement>('char-weapon-icon');
    icon.src = weaponIcon(profile.weapon);
    icon.alt = weapon.name;
    this.byId('char-weapon-name').textContent = weapon.name;
    this.byId('char-weapon-level').textContent = `Nv. ${profile.weaponLevel}`;
    this.byId('money-text').textContent = String(profile.money);
    this.byId('balls-text').textContent = String(profile.animabolas);
    this.byId('essence-text').textContent = String(profile.essences);
  }

  private renderTeam(profile: PlayerProfile): void {
    const dock = this.byId('team-dock');
    const slots: string[] = [];
    for (let i = 0; i < MAX_TEAM_SIZE; i++) {
      const creature = profile.team[i];
      if (!creature) {
        slots.push(`<div class="team-slot empty"><span class="slot-key">${i + 1}</span><span class="team-empty-text">Ranura libre</span></div>`);
        continue;
      }
      const species = SPECIES[creature.speciesId];
      slots.push(`
        <div class="team-slot role-${roleClass(species.role)}">
          <span class="slot-key">${i + 1}</span>
          <img src="${creatureSprite(species.id)}" alt="" />
          <div class="team-slot-info">
            <strong title="${escapeHtml(creature.name)}">${escapeHtml(creature.name)}</strong>
            <span class="team-skill" title="${ROLE_LABEL[species.role]}: ${escapeHtml(species.skill.description)}"><em>Nv.${creature.level}</em> <b>${escapeHtml(species.skill.name)}</b></span>
          </div>
        </div>`);
    }
    dock.innerHTML = `${slots.join('')}
      <button type="button" id="open-backpack-btn" class="btn backpack-btn" title="Abrir mochila (B)">
        <span class="bag-icon" aria-hidden="true"></span>
        <span>Mochila <em>(${profile.box.length})</em></span>
        <kbd>B</kbd>
      </button>`;
  }

  private renderDiaryButton(profile: PlayerProfile): void {
    const entries = questBoard(profile);
    const active = entries.filter((entry) => entry.status !== 'claimed');
    const ready = active.some((entry) => entry.status === 'ready');
    const available = active.filter((entry) => entry.status === 'available').length;
    const button = this.byId<HTMLButtonElement>('open-diary-btn');
    this.byId('diary-label').textContent = `Misiones (${active.length})`;
    button.classList.toggle('has-ready', ready || available > 0);
    button.title = ready
      ? '¡Tienes misiones listas para entregar! (Q)'
      : available > 0
        ? `Tienes ${available} misión${available === 1 ? '' : 'es'} disponible${available === 1 ? '' : 's'} para aceptar (Q)`
        : 'Abrir diario de misiones (Q)';
  }

  private renderSkillsButton(profile: PlayerProfile): void {
    const button = this.byId<HTMLButtonElement>('open-skills-btn');
    this.byId('skills-label').textContent = 'Habilidades';
    const badge = this.byId('skills-badge');
    badge.textContent = String(profile.skillPoints);
    badge.classList.toggle('hidden', profile.skillPoints < 1);
    button.classList.toggle('has-ready', profile.skillPoints > 0);
    const cls = ROLES[profile.role];
    button.title =
      profile.skillPoints > 0
        ? `Tienes ${profile.skillPoints} punto${profile.skillPoints === 1 ? '' : 's'} de habilidad disponible${profile.skillPoints === 1 ? '' : 's'} (K) · Rol: ${cls.name}`
        : `Abrir habilidades (K) · Rol: ${cls.name}`;
  }

  /* ---------------------------------- Habilidades: barra, efectos y modal ---------------------------------- */

  private renderAbilities(profile: PlayerProfile): void {
    const bar = this.byId('action-bar');
    const hotbar = activeHotbarSkills(profile.role);
    bar.innerHTML = hotbar
      .map((def, slot) => {
        if (!def) return '';
        return `<button type="button" class="ability-slot locked" data-ability-cast="${def.id}" data-slot="${slot}" style="--skill-color:${def.color}">
          <span class="ability-key">${slot + 1}</span>
          <span class="ability-icon">${escapeHtml(def.short)}</span>
          <span class="ability-name">${escapeHtml(def.name)}</span>
          <span class="ability-meta" data-ability-meta></span>
          <span class="ability-cd" data-ability-cd aria-hidden="true"></span>
        </button>`;
      })
      .join('');
    this.updateAbilityState(this.abilityView);
  }

  /** Actualiza la barra de habilidades y los chips de efectos (la app lo llama 10 veces/s). */
  updateAbilityState(view: AbilityStateView): void {
    this.abilityView = view;
    const profile = this.profile;
    if (!profile || !this.started) return;
    this.root.querySelectorAll<HTMLElement>('[data-ability-cast]').forEach((slot) => {
      const skillId = slot.dataset.abilityCast;
      const def = skillId ? getSkill(skillId) : undefined;
      if (!def) return;
      const rank = profile.skills[def.id] ?? 0;
      const learned = rank > 0;
      const remaining = view.cooldowns[def.id] ?? 0;
      const totalCd = Math.max(1, skillCooldownMs(def, rank));
      const effect = view.effects.find((e) => e.skillId === def.id);
      slot.classList.toggle('locked', !learned);
      slot.classList.toggle('on-cooldown', learned && remaining > 0);
      slot.classList.toggle('active-effect', Boolean(effect));
      const meta = slot.querySelector<HTMLElement>('[data-ability-meta]');
      if (meta) {
        if (!learned) meta.textContent = `Nv. ${def.unlockLevel}`;
        else if (remaining > 0) meta.textContent = `${(remaining / 1000).toFixed(1)} s`;
        else if (effect) meta.textContent = `${Math.ceil(effect.remainingMs / 1000)} s`;
        else meta.textContent = `Rango ${rank}`;
      }
      const mask = slot.querySelector<HTMLElement>('[data-ability-cd]');
      if (mask) {
        mask.style.setProperty(
          '--cd-fill',
          learned && remaining > 0 ? `${Math.min(100, Math.round((remaining / totalCd) * 100))}%` : '0%',
        );
      }
      const key = (def.hotbarSlot ?? 0) + 1;
      const activeNote = effect
        ? ` · Activo ${Math.ceil(effect.remainingMs / 1000)} s`
        : '';
      slot.title = learned
        ? `${def.name} (tecla ${key}) · ${skillEffectsText(def, rank)}${remaining > 0 ? ` · Recargando ${(remaining / 1000).toFixed(1)} s` : ''}${activeNote}`
        : `${def.name} · Se aprende en el nivel ${def.unlockLevel} (Habilidades: K)`;
      slot.setAttribute('aria-disabled', String(!learned));
    });
    this.renderEffectChips(view);
  }

  private renderEffectChips(view: AbilityStateView): void {
    const container = this.byId('effect-chips');
    const chips: string[] = [];
    for (const effect of view.effects) {
      const def = getSkill(effect.skillId);
      const fallbackName = effect.skillId.startsWith('companion-') ? 'Escudo' : effect.kind;
      const name = def?.name ?? fallbackName;
      const icon =
        effect.kind === 'haste' ? '»' : effect.kind === 'heal_over_time' ? '✚' : effect.kind === 'damage_buff' ? '✦' : '◈';
      const seconds = Math.ceil(effect.remainingMs / 1000);
      const value = effect.value.toFixed(2).replace('.', ',');
      let detail = `${seconds} s`;
      if (effect.kind === 'shield') detail = `${Math.round(effect.value)} · ${seconds} s`;
      else if (effect.kind === 'haste' || effect.kind === 'damage_buff') detail = `×${value} · ${seconds} s`;
      else if (effect.kind === 'heal_over_time') detail = `+${effect.value}/s · ${seconds} s`;
      chips.push(
        `<span class="effect-chip kind-${effect.kind}"><b>${icon}</b> ${escapeHtml(name)} <em>${detail}</em></span>`,
      );
    }
    const sig = chips.join('|');
    if (sig === this.chipSig) return;
    this.chipSig = sig;
    container.innerHTML = chips.join('');
    container.classList.toggle('empty', chips.length === 0);
  }

  private skillCard(profile: PlayerProfile, def: SkillDef): string {
    const rank = profile.skills[def.id] ?? 0;
    const lockedLevel = profile.level < def.unlockLevel;
    const maxed = rank >= def.maxRank;
    const nextRank = maxed ? def.maxRank : Math.max(1, rank + 1);
    const key = def.hotbarSlot !== null ? `<kbd>${def.hotbarSlot + 1}</kbd>` : '';
    const targetTag = def.target === 'party' ? ' · <span class="party-tag">GRUPO</span>' : def.target === 'ally_downed' ? ' · <span class="party-tag revive-tag">ALIADO</span>' : '';
    const kindLabel = def.kind === 'active' ? `Activa · tecla ${key}${targetTag}` : 'Pasiva';
    const pips = Array.from(
      { length: def.maxRank },
      (_, index) => `<span class="rank-pip${index < rank ? ' filled' : ''}"></span>`,
    ).join('');
    let action: string;
    if (lockedLevel) {
      action = `<button type="button" class="btn small" disabled>Requiere nivel ${def.unlockLevel}</button>`;
    } else if (maxed) {
      action = '<button type="button" class="btn small done" disabled>Rango máximo</button>';
    } else if (profile.skillPoints < 1) {
      action = '<button type="button" class="btn small" disabled>Sin puntos</button>';
    } else {
      action = `<button type="button" class="btn primary small" data-skill-learn="${def.id}" ${this.modalBusy ? 'disabled' : ''}>${rank === 0 ? 'Aprender' : `Mejorar a rango ${nextRank}`} · 1 punto</button>`;
    }
    const nowLine =
      rank > 0
        ? `<p class="skill-effect now"><b>Rango ${rank}:</b> ${escapeHtml(skillEffectsText(def, rank))}</p>`
        : '';
    const nextLine = maxed
      ? ''
      : `<p class="skill-effect next"><b>${rank === 0 ? 'Rango 1' : `Rango ${nextRank}`}:</b> ${escapeHtml(skillEffectsText(def, nextRank))}</p>`;
    const cdLine =
      def.kind === 'active'
        ? `Enfriamiento base: ${formatSeconds(skillCooldownMs(def, maxed ? def.maxRank : nextRank))}${def.cooldownByRank ? ' (mejora con el rango)' : ''}`
        : 'Actúa siempre que esté aprendida';
    return `<article class="skill-card ${def.kind}${rank > 0 ? ' learned' : ''}${lockedLevel ? ' locked' : ''}" data-skill-id="${def.id}" style="--skill-color:${def.color}">
      <div class="skill-card-head">
        <span class="skill-icon">${escapeHtml(def.short)}</span>
        <div class="skill-title">
          <h3>${escapeHtml(def.name)}</h3>
          <span class="skill-kind">${kindLabel} · Nivel ${def.unlockLevel}</span>
        </div>
        <div class="skill-ranks" title="Rango ${rank}/${def.maxRank}">${pips}</div>
      </div>
      <p class="skill-desc">${escapeHtml(def.description)}</p>
      ${nowLine}${nextLine}
      <div class="skill-card-foot">
        <span class="skill-cd">${cdLine}</span>
        ${action}
      </div>
    </article>`;
  }

  private renderSkills(): void {
    const profile = this.profile;
    if (!profile) return;
    const cls = ROLES[profile.role];
    const totals = passiveTotals(profile);
    const spent = spentSkillPoints(profile.skills);
    const passives: string[] = [];
    if (totals.maxHp > 0) passives.push(`+${totals.maxHp} HP máximo`);
    if (totals.weaponDamage > 0) passives.push(`+${Math.round(totals.weaponDamage * 100)} % daño de arma`);
    if (totals.cooldownReduction > 0) passives.push(`−${Math.round(totals.cooldownReduction * 100)} % enfriamientos`);
    if (totals.captureBonus > 0) passives.push(`+${Math.round(totals.captureBonus * 100)} % captura`);
    if (totals.healingReceived > 0) passives.push(`+${Math.round(totals.healingReceived * 100)} % curación recibida`);
    this.byId('skills-summary').innerHTML = `
      <div class="skills-summary-main">
        <span class="class-badge">
          <img src="${weaponIcon(profile.weapon)}" alt="" />
          <span><strong>${escapeHtml(cls.name)}</strong><small>${escapeHtml(cls.tagline)}</small></span>
        </span>
        <span class="skill-points${profile.skillPoints > 0 ? ' has-points' : ''}">Puntos disponibles: <strong>${profile.skillPoints}</strong></span>
        <span class="skills-spent">Rangos aprendidos: <strong>${spent}</strong></span>
      </div>
      <p class="skills-passives">Pasivas activas: ${passives.length > 0 ? passives.join(' · ') : 'ninguna todavía'}.</p>`;
    const sections: Array<{ title: string; sub: string; list: readonly SkillDef[] }> = [
      { title: 'Universales', sub: 'Cualquier rol · tecla 1', list: UNIVERSAL_SKILLS },
      {
        title: `Rama de ${cls.name}`,
        sub: `Arma: ${WEAPONS[roleWeapon(profile.role)].name} · teclas 2–5`, // arma de rol obtenida al nivel 3
        list: ROLE_SKILLS[profile.role],
      },
    ];
    this.byId('skills-content').innerHTML = sections
      .map(
        (section) => `
        <section class="skills-section">
          <h3 class="section-title">${escapeHtml(section.title)} <span>${escapeHtml(section.sub)}</span></h3>
          <div class="skills-grid">${section.list.map((def) => this.skillCard(profile, def)).join('')}</div>
        </section>`,
      )
      .join('');
  }

  private renderDiary(): void {
    const profile = this.profile;
    if (!profile) return;
    const next = nextUnlockHint(profile.level);
    this.byId('diary-unlock').textContent = next
      ? `Próximo desbloqueo: ${next}. Acepta y entrega misiones desde aquí en cualquier lugar.`
      : 'Todos los mapas están desbloqueados. Acepta y entrega misiones desde aquí en cualquier lugar.';
    const container = this.byId('diary-content');
    const kindLabel: Record<string, string> = { hunt: 'CAZA', capture: 'CAPTURA', gather: 'RECOLECCIÓN' };
    const stateOf = (questId: string) => profile.quests.find((q) => q.questId === questId);
    const ready = QUESTS.filter((quest) => stateOf(quest.id)?.status === 'ready');
    const active = QUESTS.filter((quest) => stateOf(quest.id)?.status === 'active');
    const available = QUESTS.filter((quest) => !stateOf(quest.id) && profile.level >= quest.requiredLevel);
    const locked = QUESTS.filter((quest) => !stateOf(quest.id) && profile.level < quest.requiredLevel);
    const claimed = profile.quests.filter((q) => q.status === 'claimed').length;
    const disabled = this.modalBusy ? 'disabled' : '';
    const rewards = (def: QuestDef): string =>
      `Recompensa: <strong>${def.rewardMoney} monedas</strong> · <strong>${def.rewardBalls} animabolas</strong> · <strong>${def.rewardPlayerXp} XP</strong> · <strong>${def.rewardXp} XP equipo</strong>`;

    const readyHtml = ready
      .map((def) => {
        const state = stateOf(def.id)!;
        return `
          <article class="diary-item ready">
            <div class="diary-head">
              <div>
                <span class="quest-kind">${kindLabel[def.kind] ?? ''} · ${escapeHtml(getMap(def.mapId).name)}</span>
                <h3>${escapeHtml(def.title)}</h3>
              </div>
              <span class="status-badge">Lista para entregar</span>
            </div>
            <p class="quest-desc">${escapeHtml(def.description)}</p>
            <div class="quest-progress-row">
              <div class="bar quest"><span style="width:100%"></span></div>
              <span class="quest-progress-text">${state.progress}/${def.targetCount}</span>
            </div>
            <div class="diary-foot">
              <span class="reward">${rewards(def)}</span>
              <button type="button" class="btn gold small" data-quest-action="claim" data-quest-id="${def.id}" ${disabled}>Entregar misión</button>
            </div>
          </article>`;
      })
      .join('');

    const activeHtml = active
      .map((def) => {
        const state = stateOf(def.id)!;
        const progress = Math.round((state.progress / def.targetCount) * 100);
        return `
          <article class="diary-item active">
            <div class="diary-head">
              <div>
                <span class="quest-kind">${kindLabel[def.kind] ?? ''} · ${escapeHtml(getMap(def.mapId).name)}</span>
                <h3>${escapeHtml(def.title)}</h3>
              </div>
              <span class="status-badge">En curso</span>
            </div>
            <p class="quest-desc">${escapeHtml(def.description)}</p>
            <div class="quest-progress-row">
              <div class="bar quest"><span style="width:${progress}%"></span></div>
              <span class="quest-progress-text">${state.progress}/${def.targetCount}</span>
            </div>
            <div class="diary-foot">
              <span class="reward">${rewards(def)}</span>
              <span class="diary-ready-note">Sigue avanzando</span>
            </div>
          </article>`;
      })
      .join('');

    const availableHtml = available
      .map(
        (def) => `
          <article class="diary-item available">
            <div class="diary-head">
              <div>
                <span class="quest-kind">${kindLabel[def.kind] ?? ''} · ${escapeHtml(getMap(def.mapId).name)}</span>
                <h3>${escapeHtml(def.title)}</h3>
              </div>
              <div class="quest-badges">
                <span class="level-badge">Nv. ${def.requiredLevel}</span>
                <span class="status-badge">Disponible</span>
              </div>
            </div>
            <p class="quest-desc">${escapeHtml(def.description)}</p>
            <div class="diary-foot">
              <span class="reward">${rewards(def)}</span>
              <button type="button" class="btn primary small" data-quest-action="accept" data-quest-id="${def.id}" ${disabled}>Aceptar misión</button>
            </div>
          </article>`,
      )
      .join('');

    const lockedHtml = locked
      .map(
        (def) => `
          <article class="diary-item locked">
            <div class="diary-head">
              <div>
                <span class="quest-kind">${kindLabel[def.kind] ?? ''} · ${escapeHtml(getMap(def.mapId).name)}</span>
                <h3>${escapeHtml(def.title)}</h3>
              </div>
              <div class="quest-badges">
                <span class="level-badge">Nv. ${def.requiredLevel}</span>
                <span class="status-badge">Bloqueada</span>
              </div>
            </div>
            <p class="quest-desc">${escapeHtml(def.description)}</p>
            <div class="diary-foot">
              <span class="reward">${rewards(def)}</span>
              <span class="diary-ready-note">Requiere nivel ${def.requiredLevel}</span>
            </div>
          </article>`,
      )
      .join('');

    const sections: string[] = [];
    if (ready.length > 0) {
      sections.push(`<section class="diary-section"><h3 class="section-title">Listas para entregar <span>${ready.length}</span></h3><div class="diary-list">${readyHtml}</div></section>`);
    }
    if (active.length > 0) {
      sections.push(`<section class="diary-section"><h3 class="section-title">En curso <span>${active.length}</span></h3><div class="diary-list">${activeHtml}</div></section>`);
    }
    if (available.length > 0) {
      sections.push(`<section class="diary-section"><h3 class="section-title">Disponibles para aceptar <span>${available.length}</span></h3><div class="diary-list">${availableHtml}</div></section>`);
    }
    if (sections.length === 0) {
      sections.push('<p class="empty-note">No tienes misiones pendientes. Sigue subiendo de nivel para desbloquear nuevas.</p>');
    }
    if (locked.length > 0) {
      sections.push(`<section class="diary-section locked-section"><h3 class="section-title">Se desbloquean al subir de nivel <span>${locked.length}</span></h3><div class="diary-list">${lockedHtml}</div></section>`);
    }
    const completedLine = claimed > 0 ? `<p class="diary-completed">Misiones entregadas: <strong>${claimed}</strong>.</p>` : '';
    container.innerHTML = `${sections.join('')}${completedLine}`;
  }

  /* ---------------------------------- Party, mazmorra y trainer ---------------------------------- */

  updateParty(party: PartySnapshot | null): void {
    this.party = party;
    if (!party && this.modal === 'party') this.closeModal();
    this.renderPartyBar();
    if (this.started) {
      if (this.modal === 'party') this.renderPartyModal();
      if (this.modal === 'dungeon') this.renderDungeonModal();
    }
  }

  showPartyInvite(fromId: string, fromName: string, fromRole: string): void {
    this.pendingInvite = { fromId, fromName, fromRole };
    this.toast(`${fromName} te invita a su party. Pulsa P para responder.`, 'info');
    if (this.started && this.modal === 'none') this.openParty();
    else this.renderPartyModal();
  }

  updateDungeonState(state: DungeonStateSnapshot | null): void {
    this.dungeon = state;
    this.renderPartyBar();
    if (this.started && this.modal === 'dungeon') this.renderDungeonModal();
  }

  showDungeonResult(result: DungeonResultSummary): void {
    this.lastResult = result;
    this.modal = 'result';
    this.modalBusy = false;
    this.renderResultModal();
    this.applyModalVisibility();
  }

  private partyRoleBadge(role: string): string {
    const def = ROLES[role as RoleId];
    return def ? escapeHtml(def.name) : escapeHtml(role);
  }

  private renderPartyBar(): void {
    const bar = this.byId('party-bar');
    const hasParty = Boolean(this.party);
    bar.classList.toggle('hidden', !hasParty);
    if (!hasParty) return;
    const members = this.party!.members;
    const cards = members
      .map((member) => {
        const role = ROLES[member.role];
        const hpPct = Math.max(0, Math.min(100, Math.round((member.hp / Math.max(1, member.maxHp)) * 100)));
        const chips = member.effects
          .map((effect) => {
            const icon = effect.kind === 'haste' ? '»' : effect.kind === 'heal_over_time' ? '✚' : effect.kind === 'damage_buff' ? '✦' : effect.kind === 'shield' ? '◈' : '▾';
            return `<span class="effect-chip mini kind-${effect.kind}"><b>${icon}</b>${Math.ceil(effect.remainingMs / 1000)}</span>`;
          })
          .join('');
        return `
          <div class="party-member${member.downed ? ' downed' : ''}${member.online ? '' : ' offline'}" data-member-id="${escapeHtml(member.id)}">
            <div class="party-member-head">
              <strong>${escapeHtml(member.name)}${member.id === this.party!.leaderId ? ' <span class="crown">♛</span>' : ''}</strong>
              <span class="lv">${escapeHtml(role.name)} · Nv. ${member.level}</span>
            </div>
            <div class="bar hp"><span class="${hpClass(member.hp, member.maxHp)}" style="width:${hpPct}%"></span></div>
            <div class="party-member-foot"><span>${member.hp}/${member.maxHp}${member.downed ? ' · CAÍDO' : ''}</span><span class="party-chips">${chips}</span></div>
          </div>`;
      })
      .join('');
    this.byId('party-members').innerHTML = cards;

    const summary = this.byId('dungeon-summary');
    const dungeon = this.dungeon;
    if (!dungeon || dungeon.phase !== 'active') {
      summary.classList.add('hidden');
      summary.innerHTML = '';
      return;
    }
    const altarPct = dungeon.altar ? Math.round((dungeon.altar.hp / Math.max(1, dungeon.altar.maxHp)) * 100) : 0;
    const boss = dungeon.bossSpawnId ? `<span class="boss-tag">JEFE: ${escapeHtml(dungeon.bossName ?? '')}</span>` : '';
    summary.classList.remove('hidden');
    summary.innerHTML = `
      <div class="dungeon-info"><strong>${escapeHtml(dungeon.name)}</strong>${boss}</div>
      <div class="dungeon-line">Oleada <strong>${dungeon.wave}/${dungeon.totalWaves}</strong>${dungeon.nextWaveInMs !== null ? ` · próxima en ${(dungeon.nextWaveInMs / 1000).toFixed(0)} s` : ''} · enemigos <strong>${dungeon.enemiesLeft}</strong></div>
      ${dungeon.altar ? `<div class="stat-row"><span class="stat-label">ALTAR</span><div class="bar altar"><span style="width:${altarPct}%"></span></div><span class="stat-num">${dungeon.altar.hp}/${dungeon.altar.maxHp}</span></div>` : ''}`;
  }

  private renderPartyModal(): void {
    const profile = this.profile;
    if (!profile) return;
    const content = this.byId('party-content');
    const banner = this.byId('party-invite-banner');
    const invite = this.pendingInvite;
    if (invite) {
      banner.classList.remove('hidden');
      banner.innerHTML = `
        <p><strong>${escapeHtml(invite.fromName)}</strong> (${this.partyRoleBadge(invite.fromRole)}) te ha invitado a su party.</p>
        <div class="party-invite-actions">
          <button type="button" class="btn primary small" data-party-respond="${escapeHtml(invite.fromId)}" data-accept="1">Aceptar</button>
          <button type="button" class="btn small" data-party-respond="${escapeHtml(invite.fromId)}" data-accept="0">Rechazar</button>
        </div>`;
    } else {
      banner.classList.add('hidden');
      banner.innerHTML = '';
    }
    const party = this.party;
    if (!party) {
      content.innerHTML = `
        <p class="empty-note">No tienes party. Invita a otros héroes con su nombre para compartir XP, misiones y mazmorras.</p>`;
      return;
    }
    const isLeader = party.leaderId === profile.id;
    const rows = party.members
      .map((member) => {
        const role = ROLES[member.role];
        const kick = isLeader && member.id !== profile.id && !this.modalBusy
          ? `<button type="button" class="btn small" data-party-kick="${escapeHtml(member.id)}">Expulsar</button>`
          : '';
        return `
          <div class="party-row${member.downed ? ' downed' : ''}">
            <div class="party-row-main">
              <strong>${escapeHtml(member.name)}${member.id === party.leaderId ? ' ♛' : ''}</strong>
              <span class="lv">${escapeHtml(role.name)} · Nv. ${member.level} · ${escapeHtml(getMap(member.mapId).name)}</span>
              ${member.downed ? '<span class="status-badge">Caído</span>' : ''}
              ${member.online ? '' : '<span class="status-badge">Desconectado</span>'}
            </div>
            <div class="party-row-actions">${member.id !== profile.id ? kick : '<span class="lv">Tú</span>'}</div>
          </div>`;
      })
      .join('');
    content.innerHTML = `<div class="party-list">${rows}</div>
      <div class="party-leave-row"><button type="button" id="party-leave-btn" class="btn small">Salir de la party</button></div>`;
  }

  private renderTrainerModal(): void {
    const profile = this.profile;
    if (!profile) return;
    const card = this.byId('trainer-card');
    const role = ROLES[profile.role];
    const quest = getRoleTrialQuest(profile.role);
    const weapon = WEAPONS[role.weapon];
    const state = profile.quests.find((q) => q.questId === quest.id);
    const locked = profile.level < quest.requiredLevel;
    let status: string;
    let action: string;
    if (state?.status === 'claimed') {
      status = 'Prueba completada: tu arma de rol ya es tuya.';
      action = `<button type="button" class="btn small done" disabled>Arma obtenida</button>`;
    } else if (state?.status === 'ready') {
      status = `¡Prueba completada! Reclama tu ${escapeHtml(weapon.name)}.`;
      action = `<button type="button" class="btn gold small" data-quest-action="claim" data-quest-id="${quest.id}" ${this.modalBusy ? 'disabled' : ''}>Reclamar arma</button>`;
    } else if (state?.status === 'active') {
      status = `Prueba en curso: ${state.progress}/${quest.targetCount} cazas en Bosque de Musgo. Sigue con el diario (Q).`;
      action = '<button type="button" class="btn small" disabled>En progreso</button>';
    } else if (locked) {
      status = `Vuelve cuando seas nivel ${quest.requiredLevel} para iniciar la prueba del ${escapeHtml(role.name)}.`;
      action = `<button type="button" class="btn small" disabled>Requiere nivel ${quest.requiredLevel}</button>`;
    } else {
      status = `Supera mi prueba (caza 3 criaturas en Bosque de Musgo) y te forjaré tu ${escapeHtml(weapon.name)}.`;
      action = `<button type="button" class="btn primary small" data-quest-action="accept" data-quest-id="${quest.id}" ${this.modalBusy ? 'disabled' : ''}>Aceptar prueba</button>`;
    }
    card.innerHTML = `
      <div class="modal-head">
        <div>
          <p class="eyebrow">MAESTRA DE ARMAS · VILLA RAÍZ</p>
          <h2 id="trainer-title">Maestra Eira</h2>
        </div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <div class="shop-grid">
        <div class="shop-art trainer-art"><img src="${weaponIcon(role.weapon)}" alt="${escapeHtml(weapon.name)}" /></div>
        <div class="shop-info">
          <div class="trainer-stats">
            <span class="lv">Rol: <strong>${escapeHtml(role.name)}</strong> · ${escapeHtml(role.combatRole)}</span>
            <span>Arma del rol: <strong>${escapeHtml(weapon.name)}</strong>${profile.weapon === role.weapon ? ' (ya la tienes)' : ''}</span>
            <span>${escapeHtml(role.tagline)}</span>
          </div>
          <p class="modal-lead">«${status}»</p>
          <div class="shop-actions">${action}</div>
          <p class="reg-note">Al superar la prueba tu arma de aprendiz se sustituye por el arma del rol. Podrás mejorarla en las forjas de los nuevos mundos.</p>
        </div>
      </div>`;
  }

  private renderDungeonModal(): void {
    const profile = this.profile;
    if (!profile) return;
    const card = this.byId('dungeon-card');
    const dungeonId = DUNGEON_IDS[0];
    const def = getDungeon(dungeonId)!;
    const party = this.party;
    const levels = party ? party.members.filter((m) => m.online).map((m) => m.level) : [profile.level];
    const average = levels.length > 0 ? levels.reduce((a, b) => a + b, 0) / levels.length : profile.level;
    const scaling = dungeonScaling(def, Math.max(1, party?.members.filter((m) => m.online).length ?? 1), average);
    const inDungeon = Boolean(this.dungeon);
    const memberList = party
      ? party.members
          .map((member) => {
            const role = ROLES[member.role];
            return `<div class="party-row"><div class="party-row-main"><strong>${escapeHtml(member.name)}${member.id === party.leaderId ? ' ♛' : ''}</strong><span class="lv">${escapeHtml(role.name)} · Nv. ${member.level}</span></div><div class="party-row-actions">${member.online ? '' : '<span class="status-badge">Desconectado</span>'}</div></div>`;
          })
          .join('')
      : '<p class="empty-note">No tienes party. Crea una con P e invita a otros héroes.</p>';
    const onlineMembers = party ? party.members.filter((m) => m.online) : [];
    const lowMember = onlineMembers.some((m) => m.level < def.requiredLevel);
    const canStart = Boolean(party) && onlineMembers.length >= def.minParty && !inDungeon && profile.level >= def.requiredLevel;
    const blockedReason = inDungeon
      ? 'Ya estás en la incursión'
      : !party || onlineMembers.length < def.minParty
        ? `Necesitas una party de ${def.minParty} o más`
        : profile.level < def.requiredLevel
          ? `Necesitas nivel ${def.requiredLevel}`
          : lowMember
            ? `Todo el grupo necesita nivel ${def.requiredLevel}`
            : 'No se puede entrar ahora';
    card.innerHTML = `
      <div class="modal-head">
        <div>
          <p class="eyebrow">CAPITÁN DORN · DEFENSA DE VILLA RAÍZ</p>
          <h2 id="dungeon-title">${escapeHtml(def.name)}</h2>
        </div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <p class="modal-lead">${escapeHtml(def.description)}</p>
      <div class="dungeon-facts">
        <span class="lv">Nivel mínimo: <strong>${def.requiredLevel}</strong></span>
        <span class="lv">Party: <strong>${def.minParty}–${def.maxParty}</strong> (recomendado ${def.recommendedParty})</span>
        <span class="lv">Dificultad estimada: <strong>${scaling.label}</strong></span>
        <span class="lv">Enemigos: <strong>Nv. ${scaling.enemyLevel}</strong> · vida ×${scaling.enemyHpMultiplier.toFixed(2).replace('.', ',')} · daño ×${scaling.enemyDamageMultiplier.toFixed(2).replace('.', ',')}</span>
      </div>
      <div class="party-list">${memberList}</div>
      <div class="shop-actions">
        <button type="button" class="btn primary big" data-dungeon-enter="${def.id}" ${canStart && !this.modalBusy ? '' : 'disabled'} ${inDungeon ? 'title="Ya estás dentro de la incursión"' : ''}>
          ${canStart ? 'Entrar en la Defensa' : blockedReason}
        </button>
      </div>
      <p class="reg-note">Al entrar, todo el grupo se teletransporta a la arena con la vida al máximo. Si caes, pierdes un 10 % de la XP del nivel actual y esperas a que el Clérigo te resucite o al final de la incursión.</p>`;
  }

  private renderResultModal(): void {
    const card = this.byId('result-card');
    const result = this.lastResult;
    if (!result) {
      card.innerHTML = '<p class="empty-note">Sin resultados todavía.</p>';
      return;
    }
    const win = result.outcome === 'victory';
    card.innerHTML = `
      <p class="eyebrow">${win ? 'INCURSIÓN COMPLETADA' : 'INCURSIÓN FALLIDA'}</p>
      <h2 id="result-title">${win ? '¡Villa Raíz sigue en pie!' : 'La defensa ha caído…'}</h2>
      <div class="result-stats">
        <span class="lv">Oleadas: <strong>${result.wavesCleared}/${result.totalWaves}</strong></span>
        <span class="lv">Bajas enemigas: <strong>${result.kills}</strong></span>
        ${result.altarRatio !== null ? `<span class="lv">Altar: <strong>${Math.round(result.altarRatio * 100)} %</strong></span>` : ''}
        <span class="lv">Duración: <strong>${formatSeconds(result.durationMs)}</strong></span>
      </div>
      ${win ? `<div class="result-rewards">
        <span class="reward">+${result.xpGained} XP</span>
        <span class="reward">+${result.money} monedas</span>
        <span class="reward">+${result.essences} esencias</span>
        <span class="reward">+${result.animabolas} animabolas</span>
        ${result.firstClear ? '<span class="status-badge">¡Primer claro!</span>' : ''}
      </div>` : result.xpLost > 0 ? `<p class="modal-lead">Perdiste ${result.xpLost} XP por caer en combate.</p>` : ''}
      <div class="reg-actions"><button type="button" class="btn primary big" data-close-modal>Continuar</button></div>`;
  }

  /* ---------------------------------- Tablón ---------------------------------- */

  private questStatusLabel(status: string): string {
    switch (status) {
      case 'locked':
        return 'Bloqueada';
      case 'active':
        return 'En curso';
      case 'ready':
        return 'Lista para entregar';
      case 'claimed':
        return 'Entregada';
      default:
        return 'Disponible';
    }
  }

  private renderBoard(): void {
    const profile = this.profile;
    if (!profile) return;
    const container = this.byId('quest-board');
    const kindLabel: Record<string, string> = { hunt: 'CAZA', capture: 'CAPTURA', gather: 'RECOLECCIÓN' };
    container.innerHTML = questBoard(profile)
      .map(({ quest, status, progress }) => {
      const locked = status === 'locked';
      const bar = status === 'claimed' ? 100 : Math.round((progress / quest.targetCount) * 100);
      let button: string;
      const disabled = this.modalBusy ? 'disabled' : '';
      if (status === 'locked') {
        button = `<button type="button" class="btn small" disabled>Requiere nivel ${quest.requiredLevel}</button>`;
      } else if (status === 'available') {
        button = `<button type="button" class="btn primary small" data-quest-action="accept" data-quest-id="${quest.id}" ${disabled}>Aceptar misión</button>`;
      } else if (status === 'ready') {
        button = `<button type="button" class="btn gold small" data-quest-action="claim" data-quest-id="${quest.id}" ${disabled}>Entregar misión</button>`;
      } else if (status === 'active') {
        button = '<button type="button" class="btn small" disabled>En progreso</button>';
      } else {
        button = '<button type="button" class="btn small done" disabled>Completada</button>';
      }
      return `
        <article class="quest-card status-${status}">
          <div class="quest-card-head">
            <div>
              <span class="quest-kind">${kindLabel[quest.kind] ?? ''} · ${escapeHtml(getMap(quest.mapId).name)}</span>
              <h3>${escapeHtml(quest.title)}</h3>
            </div>
            <div class="quest-badges">
              <span class="level-badge">Nv. ${quest.requiredLevel}</span>
              <span class="status-badge">${this.questStatusLabel(status)}</span>
            </div>
          </div>
          <p class="quest-desc">${escapeHtml(quest.description)}</p>
          <div class="quest-progress-row">
            <div class="bar quest"><span style="width:${bar}%"></span></div>
            <span class="quest-progress-text">${progress}/${quest.targetCount}</span>
          </div>
          <div class="quest-card-foot">
            <span class="reward">Recompensa: <strong>${quest.rewardMoney} monedas</strong> · <strong>${quest.rewardBalls} animabolas</strong> · <strong>${quest.rewardPlayerXp} XP</strong> · <strong>${quest.rewardXp} XP equipo</strong></span>
            ${button}
          </div>
        </article>`;
    }).join('');
  }

  /* ---------------------------------- Mochila y equipo ---------------------------------- */

  private creatureRow(creature: CreatureInstance, inTeam: boolean): string {
    const species = SPECIES[creature.speciesId];
    const need = xpToNext(creature.level);
    const disabled = this.modalBusy || (!inTeam && (this.profile?.team.length ?? 0) >= MAX_TEAM_SIZE);
    const title = !inTeam && (this.profile?.team.length ?? 0) >= MAX_TEAM_SIZE ? 'Equipo lleno (3/3): guarda una criatura antes' : '';
    const action = inTeam
      ? `<button type="button" class="btn small" data-team-unequip="${escapeHtml(creature.id)}" ${this.modalBusy ? 'disabled' : ''}>Guardar en mochila</button>`
      : `<button type="button" class="btn primary small" data-team-equip="${escapeHtml(creature.id)}" ${disabled ? 'disabled' : ''} title="${escapeHtml(title)}">Equipar</button>`;
    return `
      <article class="creature-row ${inTeam ? 'in-team' : ''}">
        <div class="creature-art"><img src="${creatureSprite(species.id)}" alt="" /></div>
        <div class="creature-main">
          <div class="creature-head">
            <strong>${escapeHtml(creature.name)}</strong>
            <span class="lv">Nv. ${creature.level}</span>
            <span class="type-chip type-${species.type}">${TYPE_LABEL[species.type]}</span>
            <span class="role-chip role-${roleClass(species.role)}">${ROLE_LABEL[species.role]}</span>
          </div>
          <p class="creature-skill"><b>${escapeHtml(species.skill.name)}:</b> ${escapeHtml(species.skill.description)}</p>
          <div class="bar xp thin"><span style="width:${Math.round((creature.xp / need) * 100)}%"></span></div>
          <div class="tiny-line"><span>XP</span><span>${creature.xp}/${need}</span></div>
        </div>
        <div class="creature-action">${action}</div>
      </article>`;
  }

  private renderBackpack(): void {
    const profile = this.profile;
    if (!profile) return;
    const container = this.byId('backpack-content');
    const team = [...profile.team].sort((a, b) => (a.teamSlot ?? 0) - (b.teamSlot ?? 0));
    const teamHtml =
      team.length > 0
        ? team.map((c) => this.creatureRow(c, true)).join('')
        : '<p class="empty-note">Tu equipo está vacío. Equipa criaturas de la mochila para activar sus habilidades.</p>';
    const boxHtml =
      profile.box.length > 0
        ? profile.box.map((c) => this.creatureRow(c, false)).join('')
        : '<p class="empty-note">La mochila está vacía. Debilita criaturas salvajes y captúralas con animabolas.</p>';
    container.innerHTML = `
      <section class="backpack-section">
        <h3 class="section-title">Equipo activo <span>${team.length}/${MAX_TEAM_SIZE} · sus habilidades actúan solas</span></h3>
        <div class="creature-list">${teamHtml}</div>
      </section>
      <section class="backpack-section">
        <h3 class="section-title">Mochila <span>${profile.box.length} criatura${profile.box.length === 1 ? '' : 's'} · sin habilidad activa</span></h3>
        <div class="creature-list box-list">${boxHtml}</div>
      </section>`;
  }

  /* ---------------------------------- Bazar y forja ---------------------------------- */

  private renderShop(): void {
    const profile = this.profile;
    if (!profile) return;
    const card = this.byId('shop-card');
    if (this.shopKind === 'shop') {
      const packs = BALL_PACKS.map((pack) => {
        const canAfford = profile.money >= pack.cost;
        return `<button type="button" class="btn ${pack.quantity === 1 ? 'primary' : 'gold'} shop-buy" data-buy-balls="${pack.quantity}" ${this.modalBusy || !canAfford ? 'disabled' : ''}>
          Comprar ${pack.quantity} animabola${pack.quantity === 1 ? '' : 's'} · ${pack.cost} monedas
        </button>`;
      }).join('');
      card.innerHTML = `
        <div class="modal-head">
          <div><p class="eyebrow">BAZAR DE VILLA RAÍZ</p><h2 id="shop-title">Tendero Tilo</h2></div>
          <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
        </div>
        <p class="modal-lead">«Las animabolas no hacen magia solas: primero debilita al animalito con tu arma y luego lánzale una. Cuantas más tenga tu mochila, mejor.»</p>
        <div class="shop-grid">
          <div class="shop-art"><img src="/assets/npc_merchant.png" alt="Tendero Tilo" /></div>
          <div class="shop-info">
            <div class="shop-balance"><span class="coin" aria-hidden="true"></span> <strong>${profile.money}</strong> monedas · <span class="ball-icon" aria-hidden="true"></span> <strong>${profile.animabolas}</strong> animabolas</div>
            <div class="shop-actions">${packs}</div>
            <p class="reg-note">Las animabolas se consumen en cada intento de captura, acierte o falle. Consigue monedas cazando y entregando misiones.</p>
          </div>
        </div>`;
      return;
    }

    const weapon = WEAPONS[profile.weapon];
    const isBasic = profile.weapon === 'basic';
    const atMax = profile.weaponLevel >= MAX_WEAPON_LEVEL;
    const cost = WEAPON_UPGRADES[profile.weaponLevel];
    const currentDamage = Math.round(weapon.baseDamage * (1 + 0.12 * (profile.weaponLevel - 1)));
    const nextDamage = atMax ? currentDamage : Math.round(weapon.baseDamage * (1 + 0.12 * profile.weaponLevel));
    const canUpgrade = !atMax && cost && profile.money >= cost.coins && profile.essences >= cost.essences;
    card.innerHTML = `
      <div class="modal-head">
        <div><p class="eyebrow">FORJA DEL NUEVO MUNDO</p><h2 id="shop-title">Mejora tu ${escapeHtml(weapon.name)}</h2></div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <p class="modal-lead">«Forjo armas con monedas y esencias de caza. Tu arma no cambia de tipo, pero golpea más fuerte.»</p>
      <div class="shop-grid">
        <div class="shop-art forge-art"><img src="${weaponIcon(profile.weapon)}" alt="${escapeHtml(weapon.name)}" /></div>
        <div class="shop-info">
          <div class="forge-stats">
            <span class="lv">Nivel ${profile.weaponLevel} / ${MAX_WEAPON_LEVEL}</span>
            <span>Daño base: <strong>${currentDamage}</strong>${atMax ? '' : ` → <strong>${nextDamage}</strong>`}</span>
            <span>Enfoque: <strong>${escapeHtml(weapon.focus)}</strong></span>
          </div>
          <div class="shop-balance">
            <span class="coin" aria-hidden="true"></span> <strong>${profile.money}</strong> / ${cost ? cost.coins : '—'} monedas ·
            <span class="essence-icon" aria-hidden="true">✦</span> <strong>${profile.essences}</strong> / ${cost ? cost.essences : '—'} esencias
          </div>
          <div class="shop-actions">
            ${isBasic
              ? '<button type="button" class="btn primary shop-buy" disabled>Consigue tu arma de rol (nivel 3 · Maestra Eira)</button>'
              : `<button type="button" id="upgrade-weapon-btn" class="btn primary shop-buy" ${this.modalBusy || !canUpgrade ? 'disabled' : ''}>
              ${atMax ? 'Arma al nivel máximo' : cost ? `Mejorar arma · ${cost.coins} monedas + ${cost.essences} esencias` : 'Arma al nivel máximo'}
            </button>`}
          </div>
          <p class="reg-note">Las esencias ✦ se obtienen al derrotar o capturar animales en cualquier mapa. Las mejoras sólo están disponibles en las forjas de Bosque de Musgo y Lago Espejo.</p>
        </div>
      </div>`;
  }
}
