import {
  BALL_PACKS,
  DUNGEON_IDS,
  DUNGEONS,
  getDungeon,
  dungeonScaling,
  CAPABILITY_INFO,
  dungeonRequiredCapabilities,
  missingDungeonCapabilities,
  ROLES,
  ROLE_IDS,
  ROLE_SKILLS,
  roleMaxMana,
  roleWeapon,
  MAPS,
  MAX_TEAM_SIZE,
  MAX_WEAPON_LEVEL,
  POTION_PACKS,
  MANA_POTION_PACKS,
  RETURN_MAP_PACKS,
  REVIVE_ITEM_PACKS,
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
  getTheme,
  nextUnlockHint,
  passiveTotals,
  questBoard,
  playerXpToNext,
  manaPotionRestoreAmount,
  skillCooldownMs,
  skillDescription,
  skillDisplayName,
  skillEffectsText,
  skillManaCost,
  spentSkillPoints,
  xpToNext,
  type AdminPlayerLocation,
  type CreatureInstance,
  type FriendInfo,
  type Gender,
  type PlayerEffectState,
  type PlayerInspectProfile,
  type PlayerProfile,
  type QuestDef,
  type RoleId,
  type DungeonResultSummary,
  type DungeonStateSnapshot,
  type PartySnapshot,
  type RoomSnapshot,
  type ServerMessage,
  type SkillDef,
  type SpeciesId,
  type WeaponId,
} from '@game/shared';
import type { MusicState } from './audio';
import type { InteractTarget } from './bridge';
import { loadKeybinds, normalizeKeybindKey, saveKeybinds } from './keybinds';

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
  onQuickLogin: (account: { token: string; name: string; channel: number }) => void;
  onLogout: () => void;
  onReconnect: () => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onQuestAccept: (questId: string) => void;
  onQuestClaim: (questId: string) => void;
  onTeamEquip: (creatureId: string) => void;
  onTeamUnequip: (creatureId: string) => void;
  onReviveCreature: (creatureId: string) => void;
  onBuyBalls: (quantity: number) => void;
  onBuyPotions: (quantity: number) => void;
  onBuyManaPotions: (quantity: number) => void;
  onBuyMaps: (quantity: number) => void;
  onBuyRevives: (quantity: number) => void;
  onUsePotion: () => void;
  onUseManaPotion: () => void;
  onUseReturnMap: () => void;
  onUpgradeWeapon: () => void;
  onSkillLearn: (skillId: string) => void;
  onAbilityCast: (skillId: string) => void;
  onPartyInvite: (targetName: string) => void;
  onPartyRespond: (fromId: string, accept: boolean) => void;
  onPartyLeave: () => void;
  onPartyKick: (playerId: string) => void;
  onFriendAdd: (targetName: string) => void;
  onFriendRemove: (friendId: string) => void;
  onInspectPlayer: (playerId: string) => void;
  onAdminSetLevel: (level: number) => void;
  onAdminSetRole: (role: RoleId) => void;
  onAdminGod: (enabled: boolean) => void;
  onAdminKillAll: () => void;
  onAdminTeleport: (mapId: string) => void;
  onAdminHeal: () => void;
  onAdminMana: () => void;
  onAdminResources: () => void;
  onAdminRequestPlayers: () => void;
  onAdminMaxSkills: () => void;
  onAdminTeleportToPlayer: (playerId: string) => void;
  onAdminTeleportPlayerToMe: (playerId: string) => void;
  onDungeonEnter: (dungeonId: string) => void;
  onDungeonLeave: () => void;
  onChatSend: (text: string) => void;
  onKeybindsChanged: (binds: Record<string, string>) => void;
}

/** Estado que la app empuja a la cabina para pintar la barra de habilidades. */
export interface AbilityStateView {
  effects: PlayerEffectState[];
  cooldowns: Record<string, number>;
}

type ModalKind =
  | 'none'
  | 'reveal'
  | 'board'
  | 'backpack'
  | 'shop'
  | 'diary'
  | 'skills'
  | 'party'
  | 'trainer'
  | 'dungeon'
  | 'leave-dungeon'
  | 'result'
  | 'worldmap'
  | 'friends'
  | 'profile'
  | 'admin';

/** Despliegue gradual de sistemas: evita abrumar al inicio y da metas nuevas. */
const FEATURE_UNLOCK = {
  skills: 2,
  backpack: 3,
  map: 4,
  friends: 5,
  party: 6,
} as const;
type FeatureKey = keyof typeof FEATURE_UNLOCK;
const FEATURE_LABEL: Record<FeatureKey, string> = {
  skills: 'Habilidades (K)',
  backpack: 'Mochila y equipo (B)',
  map: 'Mapa del mundo (G)',
  friends: 'Amigos (F)',
  party: 'Party (P)',
};

const LAST_NAME_KEY = 'raiz-name';
const LAST_CHANNEL_KEY = 'raiz-channel';
const SESSION_KEY = 'raiz-session';
const KNOWN_ACCOUNT_KEY = 'raiz-known-account';
const TEAM_COLLAPSED_KEY = 'raiz-team-collapsed';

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

function portraitAsset(gender: Gender, appearance: number, role?: RoleId): string {
  const base = `/assets/portrait_${gender === 'male' ? 'm' : 'f'}_${appearance}`;
  return role ? `${base}_${role}.png` : `${base}.png`;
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
  <section class="top-chip location-chip" title="Ubicación y canal">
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
      <div class="char-bars">
        <div class="stat-row"><span class="stat-label">HP</span><div class="bar hp"><span id="char-hp-fill"></span></div><span id="char-hp-text" class="stat-num">40/40</span></div>
        <div class="stat-row"><span class="stat-label mp">MP</span><div class="bar mana"><span id="char-mana-fill"></span></div><span id="char-mana-text" class="stat-num">50/50</span></div>
        <div class="stat-row"><span class="stat-label xp">XP</span><div class="bar xp"><span id="char-xp-fill"></span></div><span id="char-xp-text" class="stat-num">0/100</span></div>
      </div>
    </div>
    <div class="char-resources">
      <span class="wallet-item" title="Monedas"><span class="coin" aria-hidden="true"></span><span id="money-text">0</span></span>
      <span class="wallet-item" title="Animabolas"><span class="ball-icon" aria-hidden="true"></span><span id="balls-text">12</span></span>
      <button type="button" class="wallet-item potion-item" id="use-potion-btn" title="Usar poción (H)"><span class="potion-icon" aria-hidden="true">+</span><span id="potion-text">0</span></button>
      <button type="button" class="wallet-item potion-item mana-potion-item" id="use-mana-potion-btn" title="Usar poción de maná (V)"><span class="mana-potion-icon" aria-hidden="true">M</span><span id="mana-potion-text">0</span></button>
      <span class="wallet-item" title="Esencias de caza"><span class="essence-icon" aria-hidden="true">✦</span><span id="essence-text">0</span></span>
      <span class="wallet-item" title="Maná (poción: V)"><span class="mana-icon" aria-hidden="true">M</span><span id="mana-text">50/50</span></span>
    </div>
  </section>
  <div class="top-actions">
    <div class="top-buttons">
      <button type="button" id="open-friends-btn" class="btn diary-btn" title="Abrir lista de amigos (F)"><span id="friends-label">Amigos</span><kbd>F</kbd></button>
      <button type="button" id="open-worldmap-btn" class="btn diary-btn" title="Abrir mapa del mundo (G)"><span>Mapa</span><kbd>G</kbd></button>
      <button type="button" id="open-skills-btn" class="btn diary-btn skills-btn" title="Abrir habilidades (K)"><span id="skills-label">Habilidades</span><span id="skills-badge" class="btn-badge hidden">1</span><kbd>K</kbd></button>
      <button type="button" id="open-diary-btn" class="btn diary-btn" title="Abrir diario de misiones (Q)"><span id="diary-label">Misiones (0)</span><kbd>Q</kbd></button>
    </div>
    <div class="hud-popover-anchor">
      <button type="button" class="hud-icon-btn" data-toggle-popover="music-popover" title="Música y volumen" aria-label="Música y volumen" aria-expanded="false">♪</button>
      <section id="music-popover" class="top-chip music-box hud-popover hidden" aria-label="Música">
        <div class="music-head">
          <span class="music-note">♪</span><span data-music-title class="music-title">—</span>
          <button type="button" data-music-mute class="mute-btn" title="Silenciar música (M)" aria-pressed="false">MUTE</button>
        </div>
        <div data-music-status class="music-status">Toca para activar la música</div>
        <div class="music-volume"><span>VOL</span><input data-music-volume type="range" min="0" max="100" step="1" value="55" aria-label="Volumen de música" /></div>
      </section>
    </div>
    <div class="hud-popover-anchor">
      <button type="button" class="hud-icon-btn" data-toggle-popover="hud-menu-popover" title="Más opciones" aria-label="Más opciones" aria-expanded="false">⋯</button>
      <div id="hud-menu-popover" class="hud-popover hud-menu hidden">
        <button type="button" id="open-admin-btn" class="btn small admin-btn hidden" title="Panel de administrador">Admin</button>
        <button type="button" id="logout-btn" class="btn small logout-btn" title="Cerrar sesión y volver al inicio">Salir</button>
      </div>
    </div>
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
  <div id="minimap" class="minimap hidden" aria-label="Mini mapa">
    <canvas id="minimap-canvas" width="180" height="120"></canvas>
    <div id="minimap-name" class="minimap-name">—</div>
  </div>
  <div id="overlay-root">
    <div id="downed-overlay" class="downed-overlay hidden">
      <p class="downed-title">ESTÁS CAÍDO</p>
      <p class="downed-text">Espera a que el Clérigo te resucite o al final de la incursión.</p>
    </div>
    <div id="prompt" class="prompt hidden" aria-live="polite"></div>
  </div>
  <div id="chat-panel" class="chat-panel hidden">
    <div id="chat-log" class="chat-log" aria-live="polite"></div>
    <form id="chat-form" class="chat-form hidden" autocomplete="off">
      <input id="chat-input" class="chat-input" type="text" maxlength="160" placeholder="Mensaje para esta sala…" aria-label="Mensaje para esta sala" />
      <span class="chat-hint">Enter envía · Esc cierra</span>
    </form>
  </div>
</div>

<div id="hud-bottom" class="hud-bottom hidden">
  <div class="team-dock-wrap">
    <button type="button" class="hud-mini-btn team-toggle" data-toggle-team title="Mostrar u ocultar equipo" aria-label="Mostrar u ocultar equipo" aria-expanded="true">Equipo</button>
    <div id="team-dock" class="team-dock" role="group" aria-label="Equipo activo"></div>
  </div>
  <div class="ability-dock">
    <div id="effect-chips" class="effect-chips empty" aria-live="polite"></div>
    <div id="action-bar" class="action-bar" role="group" aria-label="Habilidades del héroe"></div>
  </div>
  <div class="hud-bottom-tools">
    <button type="button" class="hud-mini-btn" data-toggle-popover="controls-hint" title="Mostrar controles" aria-label="Mostrar controles" aria-expanded="false">?</button>
  </div>
  <div id="controls-hint" class="controls-hint hud-popover hidden">
    <span><kbd>WASD</kbd>/<kbd>↑↓←→</kbd> moverse · <kbd>Espacio</kbd>/<kbd>J</kbd> atacar · <kbd>R</kbd> <span data-controls-secondary>Ataque Múltiple</span> (Nv. 30) · <kbd>E</kbd> interactuar</span>
    <span><kbd>1</kbd>–<kbd>5</kbd> habilidades · <kbd>H</kbd> poción · <kbd>V</kbd> poción de maná · <kbd>B</kbd> mochila · <kbd>Q</kbd> misiones</span>
    <span><kbd>R</kbd>/<kbd>6</kbd>–<kbd>0</kbd>/<kbd>Z</kbd><kbd>X</kbd> ataques por nivel · <kbd>K</kbd> habilidades · <kbd>G</kbd> mapa · <kbd>Enter</kbd> chat de sala · <kbd>Esc</kbd> cerrar</span>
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
      <div id="quick-login" class="quick-login hidden">
        <button type="button" id="quick-login-btn" class="btn primary big">Entrar</button>
        <p class="reg-note">Este navegador ya conoce tu cuenta: puedes entrar directamente sin escribir la clave.</p>
      </div>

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
        <p class="reg-step-lead">Empiezas como <strong>Aspirante</strong> con el Arma de aprendiz. Al nivel 3, supera la prueba de la <strong>Maestra Eira</strong> en Villa Raíz: ella te entregará la <strong>vestimenta y el arma</strong> de la clase que elijas.</p>
        <div id="weapon-options" class="weapon-options" aria-label="Clases disponibles con la Maestra Eira"></div>
        <div class="reg-companions">
          <div class="reg-companions-head">
            <span class="field-label">Compañeros posibles</span>
            <span class="reg-note">Uno al azar entrará en tu equipo (máx. 5) y luchará desde la mochila.</span>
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
      <p class="modal-lead">Sólo las <strong>5 criaturas del equipo</strong> activan su habilidad y pueden invocarse. Las de la mochila viajan contigo, pero descansan hasta que las equipes. No caminan por el mapa.</p>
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

  <div id="friends-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="friends-title">
    <div class="modal-card panel friends-card">
      <div class="modal-head">
        <div>
          <p class="eyebrow">LISTA DE AMIGOS</p>
          <h2 id="friends-title">Amigos</h2>
        </div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <p class="modal-lead">Agrega amigos por su nombre de héroe, mira quién está conectado y quién no, e invítalos a tu party con un clic.</p>
      <form id="friend-add-form" class="friend-add-form" autocomplete="off">
        <input id="friend-add-name" class="text-input" maxlength="16" placeholder="Nombre del héroe a agregar" spellcheck="false" />
        <button type="submit" class="btn primary small">Agregar amigo</button>
      </form>
      <div id="friends-list" class="friends-list"></div>
      <p class="board-note">Los amigos se guardan en tu cuenta y se sincronizan cuando cualquiera de los dos se conecta o cambia de mapa.</p>
    </div>
  </div>

  <div id="profile-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="profile-title">
    <div class="modal-card panel profile-card" id="profile-card"></div>
  </div>

  <div id="admin-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="admin-title">
    <div class="modal-card panel admin-card" id="admin-card"></div>
  </div>

  <div id="worldmap-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="worldmap-title">
    <div class="modal-card panel worldmap-card" id="worldmap-card"></div>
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
      <p class="board-note">Cada rango cuesta 1 punto de habilidad (ganas 1 por nivel). Las pestañas agrupan por tramos de 30 niveles (Nv. 1–29, 30–59, 60–89…), con un máximo de 10 habilidades por tramo. Las universales sirven a cualquier clase; las de clase dependen de tu arma. Las pasivas actúan solas en cuanto las aprendes.</p>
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
  <div id="leave-dungeon-modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="leave-dungeon-title">
    <div class="modal-card panel" id="leave-dungeon-card"></div>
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
  private backpackTab: 'items' | 'companions' = 'items';
  private skillsTierStart = 1;
  private keybinds: Record<string, string> = {};
  private capturingKeybind: string | null = null;
  private friends: FriendInfo[] = [];
  private inspectedProfile: PlayerInspectProfile | null = null;
  private knownAccount: { token: string; name: string; channel: number } | null = null;
  private selectedDungeonId: string = DUNGEON_IDS[0];
  private adminPlayers: AdminPlayerLocation[] = [];
  private adminPollTimer: number | null = null;
  private chatOpen = false;
  private chatTimers = new Set<number>();
  private chatRoomKey = '';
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
    this.applyHudPrefs();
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
    container.innerHTML = `
      <div class="reg-class-preview">
        <p class="reg-note"><strong>Aspirante · sin clase.</strong> La Maestra Eira te dará la ropa y el arma de tu clase al completar su prueba.</p>
        <p class="reg-note">${ROLE_IDS.map((roleId) => {
          const role = ROLES[roleId];
          return `${escapeHtml(role.name)} (${escapeHtml(WEAPONS[role.weapon].name)})`;
        }).join(' · ')}</p>
      </div>`;
  }

  private applyRegistrationPreview(): void {
    const image = this.byId<HTMLImageElement>('reg-preview');
    image.src = portraitAsset(this.regGender, this.regAppearance);
    const name = this.byId<HTMLInputElement>('reg-name').value.trim() || 'Tu personaje';
    this.byId('reg-preview-name').textContent = name;
    const genderNote = this.regGender === 'male' ? 'Hombre' : 'Mujer';
    this.byId('reg-preview-sub').textContent = `${genderNote} · Aspirante · sin clase todavía`;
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

    this.byId<HTMLFormElement>('friend-add-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const input = this.byId<HTMLInputElement>('friend-add-name');
      const targetName = input.value.trim();
      if (!targetName) return;
      input.value = '';
      this.actions.onFriendAdd(targetName);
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
          id === 'worldmap-modal' ||
          id === 'friends-modal' ||
          id === 'profile-modal' ||
          id === 'admin-modal' ||
          id === 'skills-modal' ||
          id === 'party-modal' ||
          id === 'trainer-modal' ||
          id === 'dungeon-modal' ||
          id === 'leave-dungeon-modal' ||
          id === 'result-modal'
        ) {
          this.closeModal();
        }
      }
    });

    this.byId<HTMLFormElement>('chat-form').addEventListener('submit', (event) => {
      event.preventDefault();
      this.sendChat();
    });
    this.byId<HTMLInputElement>('chat-input').addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.closeChat();
      }
    });
    this.root.addEventListener('click', (event) => this.handleClick(event));
    this.root.addEventListener('dblclick', (event) => this.handleDoubleClick(event));
    window.addEventListener('keydown', (event) => this.handleGlobalKey(event));
    this.refreshQuickLogin();
  }

  private refreshQuickLogin(): void {
    const container = this.byId('quick-login');
    const button = this.byId<HTMLButtonElement>('quick-login-btn');
    let account: { token: string; name: string; channel: number } | null = null;
    try {
      const raw = window.localStorage.getItem(KNOWN_ACCOUNT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{ token: string; name: string; channel: number }>;
        if (
          typeof parsed.token === 'string' &&
          parsed.token.length >= 16 &&
          typeof parsed.name === 'string' &&
          parsed.name.length > 0 &&
          typeof parsed.channel === 'number'
        ) {
          account = { token: parsed.token, name: parsed.name, channel: parsed.channel };
        }
      }
    } catch {
      account = null;
    }
    this.knownAccount = account;
    if (!account) {
      container.classList.add('hidden');
      return;
    }
    container.classList.remove('hidden');
    button.textContent = `Entrar como ${account.name} (Canal ${account.channel})`;
  }

  /** Vuelve a la pantalla de inicio tras cerrar sesión, conservando la cuenta conocida. */
  logoutToJoin(): void {
    this.started = false;
    this.profile = null;
    this.room = null;
    this.party = null;
    this.dungeon = null;
    this.friends = [];
    this.inspectedProfile = null;
    this.disconnected = false;
    this.modal = 'none';
    this.modalBusy = false;
    this.closeHudPopovers();
    this.byId('hud-top').classList.add('hidden');
    this.byId('hud-bottom').classList.add('hidden');
    this.byId('notice-bar').classList.add('hidden');
    this.byId('party-bar').classList.add('hidden');
    this.byId('minimap').classList.add('hidden');
    this.byId('prompt').classList.add('hidden');
    this.byId('downed-overlay').classList.add('hidden');
    this.stopAdminPoll();
    this.adminPlayers = [];
    this.closeChat();
    this.clearChatLog();
    this.byId('chat-panel').classList.add('hidden');
    this.byId('join-screen').classList.remove('hidden');
    this.resetNotices();
    this.applyModalVisibility();
    this.refreshQuickLogin();
  }

  private handleClick(event: Event): void {
    const target = event.target as HTMLElement;

    const popoverTrigger = target.closest<HTMLElement>('[data-toggle-popover]');
    if (popoverTrigger?.dataset.togglePopover) {
      this.toggleHudPopover(popoverTrigger.dataset.togglePopover);
      return;
    }
    if (target.closest('[data-toggle-team]')) {
      this.toggleTeamDock();
      return;
    }
    if (!target.closest('.hud-popover')) this.closeHudPopovers();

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
    if (target.closest('#quick-login-btn')) {
      if (this.knownAccount && !this.joinBusy) this.actions.onQuickLogin(this.knownAccount);
      return;
    }
    if (target.closest('#logout-btn')) {
      this.actions.onLogout();
      return;
    }
    if (target.closest('#open-backpack-btn')) {
      this.openBackpack();
      return;
    }
    const backpackTab = target.closest<HTMLElement>('[data-backpack-tab]');
    if (backpackTab) {
      const tab = backpackTab.dataset.backpackTab === 'companions' ? 'companions' : 'items';
      this.backpackTab = tab;
      this.renderBackpack();
      return;
    }
    if (target.closest('[data-use-potion]')) {
      this.actions.onUsePotion();
      return;
    }
    if (target.closest('[data-use-mana-potion]')) {
      this.actions.onUseManaPotion();
      return;
    }
    if (target.closest('[data-use-return-map]')) {
      this.actions.onUseReturnMap();
      return;
    }
    if (target.closest('#use-potion-btn')) {
      this.actions.onUsePotion();
      return;
    }
    if (target.closest('#use-mana-potion-btn')) {
      this.actions.onUseManaPotion();
      return;
    }
    if (target.closest('#open-diary-btn')) {
      if (this.modal === 'diary') this.closeModal();
      else if (this.modal === 'none') this.openDiary();
      return;
    }
    if (target.closest('#open-worldmap-btn')) {
      if (this.modal === 'worldmap') this.closeModal();
      else if (this.modal === 'none') this.openWorldMap();
      return;
    }
    if (target.closest('#open-friends-btn')) {
      if (this.modal === 'friends') this.closeModal();
      else if (this.modal === 'none') this.openFriends();
      return;
    }
    if (target.closest('#open-admin-btn')) {
      if (this.modal === 'admin') this.closeModal();
      else if (this.modal === 'none') this.openAdmin();
      return;
    }
    const adminGotoBtn = target.closest<HTMLElement>('[data-admin-goto]');
    if (adminGotoBtn?.dataset.adminGoto) {
      this.actions.onAdminTeleportToPlayer(adminGotoBtn.dataset.adminGoto);
      return;
    }
    const adminBringBtn = target.closest<HTMLElement>('[data-admin-bring]');
    if (adminBringBtn?.dataset.adminBring) {
      this.actions.onAdminTeleportPlayerToMe(adminBringBtn.dataset.adminBring);
      return;
    }
    const adminLevelBtn = target.closest<HTMLElement>('[data-admin-level]');
    if (adminLevelBtn?.dataset.adminLevel) {
     this.actions.onAdminSetLevel(Number(adminLevelBtn.dataset.adminLevel));
      return;
    }
    if (target.closest('#admin-apply-level-btn')) {
      const input = this.byId<HTMLInputElement>('admin-level-input');
      const level = Math.max(1, Math.min(255, Math.floor(Number(input.value) || 1)));
      this.actions.onAdminSetLevel(level);
      return;
    }
    const adminRoleBtn = target.closest<HTMLElement>('[data-admin-role]');
    if (adminRoleBtn?.dataset.adminRole) {
      this.modalBusy = true;
      this.actions.onAdminSetRole(adminRoleBtn.dataset.adminRole as RoleId);
      return;
    }
    if (target.closest('#admin-god-btn')) {
      this.actions.onAdminGod(!(this.profile?.adminGodMode ?? false));
      return;
    }
    if (target.closest('[data-admin-maxskills]')) {
      this.actions.onAdminMaxSkills();
      return;
    }
    if (target.closest('[data-admin-kill]')) {
      this.actions.onAdminKillAll();
      return;
    }
    if (target.closest('[data-admin-heal]')) {
      this.actions.onAdminHeal();
      return;
    }
    if (target.closest('[data-admin-mana]')) {
      this.actions.onAdminMana();
      return;
    }
    if (target.closest('[data-admin-resources]')) {
      this.actions.onAdminResources();
      return;
    }
    const friendRemove = target.closest<HTMLElement>('[data-friend-remove]');
    if (friendRemove?.dataset.friendRemove) {
      this.actions.onFriendRemove(friendRemove.dataset.friendRemove);
      return;
    }
    const friendInvite = target.closest<HTMLElement>('[data-friend-invite]');
    if (friendInvite?.dataset.friendInvite) {
      const friend = this.friends.find((f) => f.id === friendInvite.dataset.friendInvite);
      if (friend && friend.online) this.actions.onPartyInvite(friend.name);
      return;
    }
    const friendInspect = target.closest<HTMLElement>('[data-friend-inspect]');
    if (friendInspect?.dataset.friendInspect) {
      this.actions.onInspectPlayer(friendInspect.dataset.friendInspect);
      return;
    }
    const profileInvite = target.closest<HTMLElement>('[data-profile-invite]');
    if (profileInvite && this.inspectedProfile) {
      if (this.inspectedProfile.online) this.actions.onPartyInvite(this.inspectedProfile.name);
      return;
    }
    if (target.closest('[data-profile-addfriend]')) {
      if (this.inspectedProfile && !this.inspectedProfile.isFriend) {
        this.actions.onFriendAdd(this.inspectedProfile.name);
      }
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
    if (target.closest('[data-leave-dungeon-confirm]')) {
      this.closeModal();
      this.actions.onDungeonLeave();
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
    const skillsTier = target.closest<HTMLElement>('[data-skills-tier]');
    if (skillsTier) {
      const start = Number(skillsTier.dataset.skillsTier);
      if (Number.isFinite(start) && start >= 1) {
        this.skillsTierStart = start;
        this.renderSkills();
      }
      return;
    }
    const keybindBtn = target.closest<HTMLElement>('[data-keybind-skill]');
    if (keybindBtn?.dataset.keybindSkill) {
      this.capturingKeybind = keybindBtn.dataset.keybindSkill;
      this.renderSkills();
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
    const reviveBtn = target.closest<HTMLElement>('[data-revive-creature]');
    if (reviveBtn) {
      const id = reviveBtn.dataset.reviveCreature;
      if (!id) return;
      this.modalBusy = true;
      this.renderOpenModal();
      this.actions.onReviveCreature(id);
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
    const buyPotionBtn = target.closest<HTMLElement>('[data-buy-potions]');
    if (buyPotionBtn) {
      const quantity = Number(buyPotionBtn.dataset.buyPotions);
      if (quantity !== 1 && quantity !== 5) return;
      this.modalBusy = true;
      this.renderOpenModal();
      this.actions.onBuyPotions(quantity);
      return;
    }
    const buyManaPotionBtn = target.closest<HTMLElement>('[data-buy-mana-potions]');
    if (buyManaPotionBtn) {
      const quantity = Number(buyManaPotionBtn.dataset.buyManaPotions);
      if (quantity !== 1 && quantity !== 5) return;
      this.modalBusy = true;
      this.renderOpenModal();
      this.actions.onBuyManaPotions(quantity);
      return;
    }
    const buyMapBtn = target.closest<HTMLElement>('[data-buy-maps]');
    if (buyMapBtn) {
      const quantity = Number(buyMapBtn.dataset.buyMaps);
      if (quantity !== 1 && quantity !== 5) return;
      this.modalBusy = true;
      this.renderOpenModal();
      this.actions.onBuyMaps(quantity);
      return;
    }
    const buyReviveBtn = target.closest<HTMLElement>('[data-buy-revives]');
    if (buyReviveBtn) {
      const quantity = Number(buyReviveBtn.dataset.buyRevives);
      if (quantity !== 1 && quantity !== 5) return;
      this.modalBusy = true;
      this.renderOpenModal();
      this.actions.onBuyRevives(quantity);
      return;
    }
    if (target.closest('#upgrade-weapon-btn')) {
      this.modalBusy = true;
      this.renderOpenModal();
      this.actions.onUpgradeWeapon();
    }
  }

  /** Admin: doble clic en un nodo del mapa del mundo para viajar (incluidas las mazmorras). */
  private handleDoubleClick(event: MouseEvent): void {
    if (!this.profile?.admin || this.modal !== 'worldmap') return;
    const target = event.target as Element | null;
    const node = target?.closest('[data-world-node]');
    if (!node) return;
    const mapId = node.getAttribute('data-world-node');
    if (!mapId) return;
    event.preventDefault();
    this.modalBusy = true;
    this.actions.onAdminTeleport(mapId);
    this.closeModal();
  }

  private handleGlobalKey(event: KeyboardEvent): void {
    if (this.capturingKeybind && this.profile) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        this.capturingKeybind = null;
        this.renderSkills();
        return;
      }
      if (event.repeat) return;
      const key = normalizeKeybindKey(event.key);
      const skillId = this.capturingKeybind;
      const binds = { ...this.keybinds };
      const oldKey = binds[skillId];
      const conflict = Object.entries(binds).find(([id, bound]) => id !== skillId && bound === key);
      if (conflict) {
        if (oldKey) binds[conflict[0]] = oldKey;
        else delete binds[conflict[0]];
      }
      binds[skillId] = key;
      this.keybinds = binds;
      saveKeybinds(this.profile.role, binds);
      this.actions.onKeybindsChanged(binds);
      this.capturingKeybind = null;
      this.renderSkills();
      return;
    }
    if (isTypingTarget(event.target)) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (
      event.key === 'Enter' &&
      !this.chatOpen &&
      this.started &&
      this.profile &&
      !this.disconnected &&
      this.modal === 'none'
    ) {
      event.preventDefault();
      this.openChat();
      return;
    }

    if ((event.key === 'm' || event.key === 'M') && !this.disconnected) {
      this.actions.onToggleMute();
      return;
    }
    if (event.key === 'Escape') {
      const openPopover = this.root.querySelector<HTMLElement>('.hud-popover:not(.hidden)');
      if (openPopover) {
        event.preventDefault();
        this.closeHudPopovers();
        return;
      }
      if (
        this.modal === 'board' ||
        this.modal === 'backpack' ||
        this.modal === 'shop' ||
        this.modal === 'diary' ||
        this.modal === 'worldmap' ||
        this.modal === 'friends' ||
        this.modal === 'profile' ||
        this.modal === 'admin' ||
        this.modal === 'skills' ||
        this.modal === 'party' ||
        this.modal === 'trainer' ||
        this.modal === 'dungeon' ||
        this.modal === 'leave-dungeon' ||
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
    if (event.key === 'g' || event.key === 'G') {
      event.preventDefault();
      if (this.modal === 'worldmap') this.closeModal();
      else if (this.modal === 'none') this.openWorldMap();
      return;
    }
    if (event.key === 'f' || event.key === 'F') {
      event.preventDefault();
      if (this.modal === 'friends') this.closeModal();
      else if (this.modal === 'none') this.openFriends();
      return;
    }
    if (event.key === 'h' || event.key === 'H') {
      event.preventDefault();
      if (this.modal === 'none') this.actions.onUsePotion();
      return;
    }
    if (event.key === 'v' || event.key === 'V') {
      event.preventDefault();
      if (this.modal === 'none') this.actions.onUseManaPotion();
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

  isChatOpen(): boolean {
    return this.chatOpen;
  }

  private openChat(): void {
    if (!this.started || !this.profile || this.disconnected || this.modal !== 'none') return;
    this.closeHudPopovers();
    this.chatOpen = true;
    this.byId('chat-panel').classList.remove('hidden');
    this.byId('chat-form').classList.remove('hidden');
    const input = this.byId<HTMLInputElement>('chat-input');
    input.value = '';
    input.focus();
  }

  private closeChat(): void {
    this.chatOpen = false;
    this.byId('chat-form').classList.add('hidden');
    const input = this.byId<HTMLInputElement>('chat-input');
    input.blur();
    input.value = '';
    if (this.byId('chat-log').children.length === 0) {
      this.byId('chat-panel').classList.add('hidden');
    }
  }

  private sendChat(): void {
    const input = this.byId<HTMLInputElement>('chat-input');
    const text = input.value.trim();
    if (text) this.actions.onChatSend(text);
    this.closeChat();
  }

  private clearChatLog(): void {
    for (const timer of this.chatTimers) window.clearTimeout(timer);
    this.chatTimers.clear();
    const log = this.byId('chat-log');
    if (log) log.innerHTML = '';
  }

  /** Muestra un mensaje efímero de la sala: desaparece solo y nunca se guarda. */
  pushChatMessage(message: Extract<ServerMessage, { type: 'chat:message' }>): void {
    if (!this.started) return;
    const log = this.byId('chat-log');
    const line = document.createElement('div');
    line.className = `chat-line${message.playerId === this.profile?.id ? ' me' : ''}`;
    const name = document.createElement('b');
    name.textContent = message.playerName;
    name.style.color = ROLES[message.role]?.color ?? '#ffe38a';
    line.append(name, document.createTextNode(`: ${message.text}`));
    log.appendChild(line);
    while (log.children.length > 5) log.firstElementChild?.remove();
    this.byId('chat-panel').classList.remove('hidden');
    const timer = window.setTimeout(() => {
      this.chatTimers.delete(timer);
      line.classList.add('leaving');
      window.setTimeout(() => {
        line.remove();
        if (!this.chatOpen && log.children.length === 0) {
          this.byId('chat-panel').classList.add('hidden');
        }
      }, 650);
    }, 14_000);
    this.chatTimers.add(timer);
  }

  private applyModalVisibility(): void {
    if (this.modal !== 'none') this.closeHudPopovers();
    this.byId('reveal-modal').classList.toggle('hidden', this.modal !== 'reveal');
    this.byId('board-modal').classList.toggle('hidden', this.modal !== 'board');
    this.byId('backpack-modal').classList.toggle('hidden', this.modal !== 'backpack');
    this.byId('shop-modal').classList.toggle('hidden', this.modal !== 'shop');
    this.byId('diary-modal').classList.toggle('hidden', this.modal !== 'diary');
    this.byId('worldmap-modal').classList.toggle('hidden', this.modal !== 'worldmap');
    this.byId('friends-modal').classList.toggle('hidden', this.modal !== 'friends');
    this.byId('profile-modal').classList.toggle('hidden', this.modal !== 'profile');
    this.byId('admin-modal').classList.toggle('hidden', this.modal !== 'admin');
    this.byId('skills-modal').classList.toggle('hidden', this.modal !== 'skills');
    this.byId('party-modal').classList.toggle('hidden', this.modal !== 'party');
    this.byId('trainer-modal').classList.toggle('hidden', this.modal !== 'trainer');
    this.byId('dungeon-modal').classList.toggle('hidden', this.modal !== 'dungeon');
    this.byId('leave-dungeon-modal').classList.toggle('hidden', this.modal !== 'leave-dungeon');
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
      case 'worldmap':
        this.renderWorldMap();
        break;
      case 'friends':
        this.renderFriends();
        break;
      case 'profile':
        this.renderProfileModal();
        break;
      case 'admin':
        this.renderAdmin();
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
      case 'leave-dungeon':
        this.renderLeaveDungeonModal();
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
    if (!this.requireFeature('backpack')) return;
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

  openWorldMap(): void {
    if (!this.profile) return;
    if (!this.requireFeature('map')) return;
    this.modal = 'worldmap';
    this.modalBusy = false;
    this.renderWorldMap();
    this.applyModalVisibility();
  }

  openFriends(): void {
    if (!this.profile) return;
    if (!this.requireFeature('friends')) return;
    this.modal = 'friends';
    this.modalBusy = false;
    this.renderFriends();
    this.applyModalVisibility();
  }

  openAdmin(): void {
    if (!this.profile?.admin) return;
    this.modal = 'admin';
    this.modalBusy = false;
    this.renderAdmin();
    this.applyModalVisibility();
    this.actions.onAdminRequestPlayers();
    this.startAdminPoll();
  }

  private startAdminPoll(): void {
    this.stopAdminPoll();
    this.adminPollTimer = window.setInterval(() => {
      if (this.modal === 'admin' && this.profile?.admin) this.actions.onAdminRequestPlayers();
    }, 1500);
  }

  private stopAdminPoll(): void {
    if (this.adminPollTimer !== null) {
      window.clearInterval(this.adminPollTimer);
      this.adminPollTimer = null;
    }
  }

  private adminPlayersHtml(): string {
    if (this.adminPlayers.length === 0) {
      return '<p class="empty-note">No hay otros héroes en línea ahora mismo.</p>';
    }
    return this.adminPlayers
      .map((p) => {
        const location = p.dungeonName
          ? `Mazmorra: ${escapeHtml(p.dungeonName)} · Planta ${p.floor ?? 1}`
          : `${escapeHtml(p.mapName)} · Canal ${p.channel}`;
        const coords = `(${p.x},${p.y})`;
        const self = p.id === this.profile?.id;
        return `<div class="party-row">
          <div class="party-row-main">
            <strong>${escapeHtml(p.name)}${self ? ' ♛' : ''}</strong>
            <span class="lv">${escapeHtml(ROLES[p.role]?.name ?? p.role)} · Nv. ${p.level}${p.downed ? ' · CAÍDO' : ''}</span>
            <span class="lv">${location} · ${coords}</span>
          </div>
          <div class="party-row-actions">
            ${self ? '<span class="lv">Tú</span>' : `<button type="button" class="btn small" data-admin-goto="${escapeHtml(p.id)}">Ir</button> <button type="button" class="btn small" data-admin-bring="${escapeHtml(p.id)}">Traer</button>`}
          </div>
        </div>`;
      })
      .join('');
  }

  updateAdminPlayers(players: AdminPlayerLocation[]): void {
    this.adminPlayers = [...players];
    if (this.modal === 'admin') {
      const container = this.byId('admin-players-list');
      if (container) container.innerHTML = this.adminPlayersHtml();
    }
  }

  private renderAdmin(): void {
    const profile = this.profile;
    if (!profile?.admin) return;
    const card = this.byId('admin-card');
    const quickLevels = [1, 10, 20, 30, 50, 75, 100, 130, 180, 255];
    card.innerHTML = `
      <div class="modal-head">
        <div>
          <p class="eyebrow">PODERES DE ADMINISTRADOR</p>
          <h2 id="admin-title">Panel de ${escapeHtml(profile.name)}</h2>
        </div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <p class="modal-lead">Control total de pruebas: cambia tu nivel, activa la invulnerabilidad, limpia la sala o recibe recursos. Para viajar abre el mapa (<kbd>G</kbd>) y haz doble clic en cualquier nodo, o usa la lista de héroes en línea para ver dónde están y viajar junto a ellos.</p>
      <section class="admin-section">
        <h3 class="section-title">Nivel del personaje</h3>
        <div class="admin-row">
          <input id="admin-level-input" class="text-input admin-level-input" type="number" min="1" max="255" value="${profile.level}" />
          <button type="button" id="admin-apply-level-btn" class="btn primary small">Aplicar nivel</button>
          <span class="lv">Nivel actual: <strong>${profile.level}</strong></span>
        </div>
        <div class="admin-quick-levels">
          ${quickLevels.map((lv) => `<button type="button" class="btn small" data-admin-level="${lv}">Nv. ${lv}</button>`).join('')}
        </div>
      </section>
      <section class="admin-section">
        <h3 class="section-title">Clase del personaje</h3>
        <div class="admin-quick-levels">
          ${ROLE_IDS.map(
            (roleId) =>
              `<button type="button" class="btn ${profile.role === roleId ? 'primary' : ''} small" data-admin-role="${roleId}">${escapeHtml(ROLES[roleId].name)}</button>`,
          ).join('')}
        </div>
        <p class="reg-note">Cambiar de clase te da el arma de ese rol y reinicia tus habilidades para probar su rama.</p>
      </section>
      <section class="admin-section">
        <h3 class="section-title">Poderes</h3>
        <div class="admin-actions">
          <button type="button" id="admin-god-btn" class="btn ${profile.adminGodMode ? 'primary' : ''} small">Modo Dios: ${profile.adminGodMode ? 'ACTIVADO' : 'desactivado'}</button>
          <button type="button" class="btn small" data-admin-kill>Matar todos los monstruos</button>
          <button type="button" class="btn small" data-admin-heal>Curar al máximo</button>
          <button type="button" class="btn small" data-admin-mana>Restaurar maná</button>
          <button type="button" class="btn gold small" data-admin-resources>Dar recursos</button>
          <button type="button" class="btn gold small" data-admin-maxskills>Maxear todas las habilidades</button>
        </div>
      </section>
      <section class="admin-section">
        <h3 class="section-title">Héroes en línea · «Ir» viaja junto a ellos, «Traer» los traslada a tu lado</h3>
        <div id="admin-players-list" class="party-list">${this.adminPlayersHtml()}</div>
      </section>`;
  }

  updateFriends(friends: FriendInfo[]): void {
    this.friends = [...friends];
    if (this.inspectedProfile) {
      const entry = friends.find((friend) => friend.id === this.inspectedProfile!.id);
      if (entry) {
        this.inspectedProfile.isFriend = true;
        this.inspectedProfile.online = entry.online;
        this.inspectedProfile.level = entry.level;
        this.inspectedProfile.role = entry.role;
      }
    }
    if (this.started) {
      const online = this.friends.filter((friend) => friend.online).length;
      const label = this.byId('friends-label');
      if (label) label.textContent = this.friends.length > 0 ? `Amigos (${online}/${this.friends.length})` : 'Amigos';
      if (this.modal === 'friends') this.renderFriends();
      if (this.modal === 'profile') this.renderProfileModal();
    }
  }

  showPlayerProfile(profile: PlayerInspectProfile): void {
    this.inspectedProfile = profile;
    this.modal = 'profile';
    this.modalBusy = false;
    this.renderProfileModal();
    this.applyModalVisibility();
  }

  private renderFriends(): void {
    const container = this.byId('friends-list');
    const partyIds = new Set((this.party?.members ?? []).map((member) => member.id));
    if (this.friends.length === 0) {
      container.innerHTML = '<p class="empty-note">Todavía no tienes amigos. Escribe el nombre de un héroe arriba para agregarlo.</p>';
      return;
    }
    const rows = [...this.friends]
      .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))
      .map((friend) => {
        const role = ROLES[friend.role];
        const status = friend.online ? 'En línea' : 'Desconectado';
        const canInvite = friend.online && !partyIds.has(friend.id);
        const inParty = partyIds.has(friend.id);
        return `
          <article class="friend-row ${friend.online ? 'online' : 'offline'}">
            <div class="friend-main">
              <div class="friend-head">
                <strong>${escapeHtml(friend.name)}</strong>
                <span class="status-badge ${friend.online ? 'friend-online' : 'friend-offline'}">${status}</span>
                <span class="lv">${escapeHtml(role?.name ?? friend.role)} · Nv. ${friend.level}</span>
              </div>
              <div class="friend-meta">${escapeHtml(getMap(friend.mapId)?.name ?? friend.mapId)} · Canal ${friend.channel}</div>
            </div>
            <div class="friend-actions">
              <button type="button" class="btn small" data-friend-inspect="${escapeHtml(friend.id)}">Ver reseña</button>
              <button type="button" class="btn primary small" data-friend-invite="${escapeHtml(friend.id)}" ${canInvite ? '' : 'disabled'} title="${inParty ? 'Ya está en tu party' : friend.online ? 'Invitar a tu party' : 'Está desconectado'}">${inParty ? 'En tu party' : 'Invitar a party'}</button>
              <button type="button" class="btn ghost small" data-friend-remove="${escapeHtml(friend.id)}">Eliminar</button>
            </div>
          </article>`;
      })
      .join('');
    container.innerHTML = rows;
  }

  private renderProfileModal(): void {
    const profile = this.inspectedProfile;
    const card = this.byId('profile-card');
    if (!profile) {
      card.innerHTML = '<p class="empty-note">Sin reseña.</p>';
      return;
    }
    const local = this.profile;
    const role = ROLES[profile.role];
    const weapon = WEAPONS[profile.weapon];
    const isSelf = local?.id === profile.id;
    const inParty = Boolean(this.party?.members.some((member) => member.id === profile.id));
    const hpPct = pct(profile.hp, profile.maxHp);
    const teamHtml =
      profile.team.length > 0
        ? profile.team
            .map(
              (creature) =>
                `<span class="profile-team-chip"><img src="${creatureSprite(creature.speciesId)}" alt="" /><span>${escapeHtml(creature.name)} Nv.${creature.level}</span></span>`,
            )
            .join('')
        : '<span class="empty-note">Sin criaturas en el equipo.</span>';
    card.innerHTML = `
      <div class="modal-head">
        <div>
          <p class="eyebrow">RESEÑA DE HÉROE</p>
          <h2 id="profile-title">${escapeHtml(profile.name)}</h2>
        </div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <div class="profile-header">
        <span class="status-badge ${profile.online ? 'friend-online' : 'friend-offline'}">${profile.online ? 'En línea' : 'Desconectado'}</span>
        <span class="lv">${escapeHtml(role?.name ?? profile.role)} · Nv. ${profile.level}</span>
        <span class="lv">${escapeHtml(getMap(profile.mapId)?.name ?? profile.mapId)} · Canal ${profile.channel}</span>
      </div>
      <div class="profile-grid">
        <div class="profile-box">
          <span class="stat-label">Vida</span>
          <div class="stat-row"><div class="bar hp"><span class="${hpClass(profile.hp, profile.maxHp)}" style="width:${hpPct}%"></span></div><span class="stat-num">${profile.hp}/${profile.maxHp}</span></div>
        </div>
        <div class="profile-box">
          <span class="stat-label">Arma</span>
          <div class="profile-weapon"><img src="${weaponIcon(profile.weapon)}" alt="" /><strong>${escapeHtml(weapon.name)}</strong><span class="lv">Nv. ${profile.weaponLevel}</span></div>
        </div>
      </div>
      <div class="profile-box">
        <span class="stat-label">Equipo activo</span>
        <div class="profile-team">${teamHtml}</div>
      </div>
      <div class="shop-actions profile-actions">
        ${isSelf ? '<span class="lv">Eres tú.</span>' : ''}
        ${!isSelf && !profile.isFriend ? '<button type="button" class="btn small" data-profile-addfriend>Agregar amigo</button>' : ''}
        ${!isSelf ? `<button type="button" class="btn primary small" data-profile-invite ${profile.online && !inParty ? '' : 'disabled'}>${inParty ? 'Ya está en tu party' : profile.online ? 'Invitar a mi party' : 'Desconectado'}</button>` : ''}
      </div>`;
  }

  openSkills(): void {
    if (!this.profile) return;
    if (!this.requireFeature('skills')) return;
    this.skillsTierStart = this.skillsTierForLevel(this.profile.level);
    this.modal = 'skills';
    this.modalBusy = false;
    this.renderSkills();
    this.applyModalVisibility();
  }

  private requireFeature(feature: FeatureKey): boolean {
    const profile = this.profile;
    if (!profile) return false;
    const need = FEATURE_UNLOCK[feature];
    if (profile.admin || profile.level >= need) return true;
    this.toast(`${FEATURE_LABEL[feature]} se desbloquea en el nivel ${need}.`, 'info');
    return false;
  }

  private applyProgressiveUi(profile: PlayerProfile): void {
    const show = (id: string, feature: FeatureKey): void => {
      const element = this.root.querySelector<HTMLElement>(`#${id}`);
      if (!element) return;
      const locked = !profile.admin && profile.level < FEATURE_UNLOCK[feature];
      element.classList.toggle('hidden', locked);
    };
    show('open-skills-btn', 'skills');
    show('open-worldmap-btn', 'map');
    show('open-friends-btn', 'friends');
  }

  private skillsTierForLevel(level: number): number {
    if (level < 30) return 1;
    return 30 + Math.floor((level - 30) / 30) * 30;
  }

  openParty(): void {
    if (!this.profile) return;
    if (!this.requireFeature('party')) return;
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

  openDungeon(dungeonId?: string): void {
    if (!this.profile) return;
    if (dungeonId && DUNGEONS[dungeonId]) this.selectedDungeonId = dungeonId;
    this.modal = 'dungeon';
    this.modalBusy = false;
    this.renderDungeonModal();
    this.applyModalVisibility();
  }

  openLeaveDungeon(): void {
    if (!this.profile) return;
    this.modal = 'leave-dungeon';
    this.modalBusy = false;
    this.renderLeaveDungeonModal();
    this.applyModalVisibility();
  }

  private renderLeaveDungeonModal(): void {
    const card = this.byId('leave-dungeon-card');
    const dungeonName = this.dungeon?.name;
    card.innerHTML = `
      <div class="modal-head">
        <div>
          <p class="eyebrow">GUÍA DE SALIDA</p>
          <h2 id="leave-dungeon-title">¿Quieres salir de la mazmorra?</h2>
        </div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <p class="modal-lead">${
        dungeonName
          ? `Volverás al lugar desde el que entraste en <strong>${escapeHtml(dungeonName)}</strong>.`
          : 'Volverás al lugar desde el que entraste en la mazmorra.'
      } Si estás en party, la incursión seguirá para el resto de héroes.</p>
      <div class="shop-actions">
        <button type="button" class="btn primary big" data-leave-dungeon-confirm>Sí, salir</button>
        <button type="button" class="btn small" data-close-modal>No, quedarme</button>
      </div>`;
  }

  closeModal(): void {
    if (this.modal === 'none') return;
    this.stopAdminPoll();
    this.modal = 'none';
    this.modalBusy = false;
    this.applyModalVisibility();
  }

  /** Cierra cualquier modal abierto al cambiar de mapa (p. ej. al entrar en una mazmorra). */
  closeModalOnMapChange(): void {
    if (this.modal === 'none' || this.modal === 'result') return;
    this.stopAdminPoll();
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
          <p class="reg-note">Está en tu <strong>equipo (1/${MAX_TEAM_SIZE})</strong>. Aunque no camina por el mapa, actuará solo desde la mochila: pulsa <kbd>B</kbd> para gestionar tu equipo y tu mochila.</p>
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
    this.keybinds = loadKeybinds(profile.role);
    this.capturingKeybind = null;
    this.room = room;
    this.disconnected = false;
    this.reconnectBusy = false;
    this.modal = 'none';
    this.modalBusy = false;
    this.abilityView = { effects: [], cooldowns: {} };
    this.chipSig = '';
    this.setJoinButtonsDisabled(false);
    this.byId('reg-error').textContent = '';
    this.closeHudPopovers();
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
    const previousLevel = this.profile?.level ?? 0;
    if (this.profile && this.profile.role !== profile.role) {
      this.keybinds = loadKeybinds(profile.role);
      this.capturingKeybind = null;
    }
    this.profile = profile;
    if (previousLevel > 0 && profile.level > previousLevel) {
      const unlocked = (Object.keys(FEATURE_UNLOCK) as FeatureKey[]).filter(
        (feature) => FEATURE_UNLOCK[feature] > previousLevel && FEATURE_UNLOCK[feature] <= profile.level,
      );
      if (unlocked.length > 0) {
        this.toast(`Nuevo sistema desbloqueado: ${unlocked.map((feature) => FEATURE_LABEL[feature]).join(', ')}.`, 'good');
      }
    }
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
    const nextKey = `${room.mapId}:${room.channel}`;
    if (this.chatRoomKey && this.chatRoomKey !== nextKey) {
      this.closeChat();
      this.clearChatLog();
      this.byId('chat-panel').classList.add('hidden');
    }
    this.chatRoomKey = nextKey;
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

  private applyHudPrefs(): void {
    const collapsed = readSetting(TEAM_COLLAPSED_KEY) === '1';
    const dock = this.byId('team-dock');
    dock.classList.toggle('team-collapsed', collapsed);
    const button = this.root.querySelector<HTMLElement>('[data-toggle-team]');
    button?.setAttribute('aria-expanded', String(!collapsed));
    button?.classList.toggle('active', !collapsed);
  }

  private toggleTeamDock(): void {
    const dock = this.byId('team-dock');
    const collapsed = !dock.classList.contains('team-collapsed');
    dock.classList.toggle('team-collapsed', collapsed);
    writeSetting(TEAM_COLLAPSED_KEY, collapsed ? '1' : '0');
    const button = this.root.querySelector<HTMLElement>('[data-toggle-team]');
    button?.setAttribute('aria-expanded', String(!collapsed));
    button?.classList.toggle('active', !collapsed);
  }

  private closeHudPopovers(): void {
    this.root.querySelectorAll<HTMLElement>('.hud-popover').forEach((popover) => popover.classList.add('hidden'));
    this.root.querySelectorAll<HTMLElement>('[data-toggle-popover]').forEach((trigger) => {
      trigger.setAttribute('aria-expanded', 'false');
      trigger.classList.remove('active');
    });
  }

  private toggleHudPopover(id: string): void {
    const popover = this.root.querySelector<HTMLElement>(`#${id}`);
    if (!popover) return;
    const willOpen = popover.classList.contains('hidden');
    this.closeHudPopovers();
    if (!willOpen) return;
    popover.classList.remove('hidden');
    this.root.querySelectorAll<HTMLElement>('[data-toggle-popover]').forEach((trigger) => {
      const on = trigger.dataset.togglePopover === id;
      trigger.setAttribute('aria-expanded', String(on));
      trigger.classList.toggle('active', on);
    });
  }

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
    const friendsLabel = this.byId('friends-label');
    if (friendsLabel) {
      const online = this.friends.filter((friend) => friend.online).length;
      friendsLabel.textContent = this.friends.length > 0 ? `Amigos (${online}/${this.friends.length})` : 'Amigos';
    }
    this.byId('open-admin-btn').classList.toggle('hidden', !profile.admin);
    this.applyProgressiveUi(profile);
    this.renderMusic();
    this.updateMinimap();
  }

  /** Mini mapa del mapa actual: terreno, salidas, NPCs, jugadores y animales. */
  updateMinimap(): void {
    const wrap = this.root.querySelector<HTMLElement>('#minimap');
    const canvas = this.root.querySelector<HTMLCanvasElement>('#minimap-canvas');
    const profile = this.profile;
    const room = this.room;
    if (!wrap || !canvas || !profile || !room) {
      wrap?.classList.add('hidden');
      return;
    }
    const map = MAPS[room.mapId];
    if (!map) {
      wrap.classList.add('hidden');
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    wrap.classList.remove('hidden');
    const nameEl = this.root.querySelector<HTMLElement>('#minimap-name');
    if (nameEl) nameEl.textContent = map.name;

    const cell = Math.max(2, Math.min(5, Math.floor(180 / Math.max(1, map.width)), Math.floor(120 / Math.max(1, map.height))));
    const width = map.width * cell;
    const height = map.height * cell;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.clearRect(0, 0, width, height);

    const region = map.region;
    const isDeep = region === 'abismo-profundo';
    const isCave = region === 'cavernas-de-raiz' || map.kind === 'dungeon';
    const theme = map.kind === 'dungeon' ? getTheme(map.theme) : undefined;
    const pal = theme
      ? {
          floor: theme.palette.ground,
          grass: theme.palette.ground,
          path: theme.palette.path,
          rock: theme.palette.background,
          water: theme.palette.accent,
          sand: theme.palette.path,
        }
      : isDeep
        ? { floor: '#2a1630', grass: '#45204a', path: '#9a6ab0', rock: '#0c0712', water: '#ff5a1a', sand: '#6a4a70' }
        : isCave
          ? { floor: '#1a2420', grass: '#2f4a38', path: '#8a9a70', rock: '#080c0a', water: '#3c7ca8', sand: '#8a8060' }
          : { floor: '#3f7a3f', grass: '#2d6b2d', path: '#d8c188', rock: '#1e2e22', water: '#3c8cc8', sand: '#d8c890' };

    ctx.fillStyle = pal.rock;
    ctx.fillRect(0, 0, width, height);
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const ch = map.tiles[y][x];
        let color: string;
        switch (ch) {
          case '.':
            color = pal.floor;
            break;
          case ',':
            color = pal.grass;
            break;
          case 'p':
            color = pal.path;
            break;
          case 'c':
            color = isDeep ? '#3a2244' : isCave ? '#26362e' : '#b8a888';
            break;
          case 'f':
            color = '#e8a0b0';
            break;
          case 's':
            color = pal.sand;
            break;
          case 'w':
            color = pal.water;
            break;
          case 'K':
            color = isCave ? '#ffb347' : '#5ad8ff';
            break;
          case 'T':
          case 'H':
          case 'W':
          case 'D':
          case 'R':
          case 'F':
          case 'r':
          case 'b':
          case 'M':
          case 'j':
            color = pal.rock;
            break;
          default:
            color = pal.floor;
        }
        ctx.fillStyle = color;
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }

    // Salidas del mapa en amarillo brillante.
    ctx.fillStyle = '#ffe066';
    for (const exit of map.exits) {
      ctx.fillRect(exit.x * cell, exit.y * cell, cell, cell);
    }

    // NPCs en cian.
    ctx.fillStyle = '#62d8ff';
    for (const npc of map.npcs) {
      ctx.fillRect(npc.x * cell, npc.y * cell, Math.max(2, cell), Math.max(2, cell));
    }
    // Arbustos de bayas en verde claro.
    ctx.fillStyle = '#9be27a';
    for (const node of room.nodes) {
      ctx.fillRect(node.x * cell, node.y * cell, Math.max(1, cell - 1), Math.max(1, cell - 1));
    }
    // Runas del sello en magenta brillante.
    ctx.fillStyle = '#ff6ae0';
    for (const rune of this.dungeon?.puzzle.runes ?? []) {
      if (rune.collected) continue;
      ctx.fillRect(rune.x * cell - 1, rune.y * cell - 1, Math.max(3, cell + 1), Math.max(3, cell + 1));
    }
    // Portal mundial con el color de su nivel de peligro.
    if (room.portal) {
      ctx.fillStyle = room.portal.color;
      ctx.fillRect(room.portal.x * cell - 1, room.portal.y * cell - 1, Math.max(4, cell + 2), Math.max(4, cell + 2));
    }
    // Animales salvajes en rojo.
    ctx.fillStyle = '#ff4a4a';
    for (const wild of room.wilds) {
      const size = wild.boss ? Math.max(3, cell + 1) : Math.max(2, cell - 1);
      ctx.fillRect(wild.x * cell, wild.y * cell, size, size);
    }
    // Compañeros de party en verde brillante y otros jugadores en azul claro.
    const partyIds = new Set((this.party?.members ?? []).map((member) => member.id));
    for (const player of room.players) {
      ctx.fillStyle = partyIds.has(player.id) ? '#7dffb0' : '#8fd0ff';
      ctx.fillRect(player.x * cell, player.y * cell, Math.max(2, cell), Math.max(2, cell));
    }
    // Jugador local en blanco con borde dorado.
    const px = Math.max(0, Math.min(map.width - 1, profile.x));
    const py = Math.max(0, Math.min(map.height - 1, profile.y));
    ctx.fillStyle = '#fff6c8';
    ctx.fillRect(px * cell - 1, py * cell - 1, cell + 2, cell + 2);
    ctx.fillStyle = '#ffe066';
    ctx.fillRect(px * cell, py * cell, cell, cell);
  }

  private renderCharacter(profile: PlayerProfile): void {
    const portrait = this.byId<HTMLImageElement>('char-portrait');
    portrait.src = portraitAsset(
      profile.gender,
      profile.appearance,
      profile.weapon === 'basic' ? undefined : profile.role,
    );
    portrait.alt = profile.name;
    this.byId('char-name').textContent = profile.name;
    this.byId('char-level').textContent = `Nv. ${profile.level}`;
    this.byId('char-class').textContent = profile.weapon === 'basic' ? 'Aspirante' : ROLES[profile.role].name;
    const next = nextUnlockHint(profile.level);
    this.byId('char-level').title = next ? `Próximo desbloqueo: ${next}` : 'Todos los mapas desbloqueados';
    const hpFill = this.byId('char-hp-fill');
    hpFill.style.width = `${pct(profile.hp, profile.maxHp)}%`;
    hpFill.className = hpClass(profile.hp, profile.maxHp);
    this.byId('char-hp-text').textContent = `${profile.hp}/${profile.maxHp}`;
    const maxMana = profile.maxMana ?? roleMaxMana(profile.role, profile.level);
    const mana = Math.max(0, Math.min(maxMana, profile.mana ?? maxMana));
    const manaFill = this.byId('char-mana-fill');
    manaFill.style.width = `${pct(mana, maxMana)}%`;
    this.byId('char-mana-text').textContent = `${mana}/${maxMana}`;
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
    this.byId('potion-text').textContent = String(profile.potions ?? 0);
    const potionButton = this.byId<HTMLButtonElement>('use-potion-btn');
    potionButton.classList.toggle('empty', (profile.potions ?? 0) < 1 || profile.hp >= profile.maxHp);
    const manaPotions = profile.manaPotions ?? 0;
    this.byId('mana-potion-text').textContent = String(manaPotions);
    const manaPotionButton = this.byId<HTMLButtonElement>('use-mana-potion-btn');
    manaPotionButton.classList.toggle('empty', manaPotions < 1 || mana >= maxMana);
    manaPotionButton.title = `Usar poción de maná (V) · restaura ${manaPotionRestoreAmount(maxMana)}`;
    this.byId('essence-text').textContent = String(profile.essences);
    this.byId('mana-text').textContent = `${mana}/${maxMana}`;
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
      const fallen = Boolean(creature.fallen);
      slots.push(`
        <div class="team-slot role-${roleClass(species.role)}${fallen ? ' fallen' : ''}">
          <span class="slot-key">${i + 1}</span>
          <img src="${creatureSprite(species.id)}" alt="" />
          <div class="team-slot-info">
            <strong title="${escapeHtml(creature.name)}">${escapeHtml(creature.name)}</strong>
            <span class="team-skill" title="${fallen ? 'Criatura caída: revívela para que pueda actuar o ser invocada' : `${ROLE_LABEL[species.role]}: ${escapeHtml(species.skill.description)}`}">${fallen ? '<b style="color:#ff9b8a">Caído</b>' : `<em>Nv.${creature.level}</em> <b>${escapeHtml(species.skill.name)}</b>`}</span>
          </div>
        </div>`);
    }
    const backpackLocked = !profile.admin && profile.level < FEATURE_UNLOCK.backpack;
    dock.innerHTML = `${slots.join('')}
      <button type="button" id="open-backpack-btn" class="btn backpack-btn${backpackLocked ? ' hidden' : ''}" title="Abrir mochila (B)">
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
    const secondaryDef = getSkill('ataque-multiple');
    const secondaryName = secondaryDef ? skillDisplayName(secondaryDef, profile.role) : 'Ataque Múltiple';
    this.root.querySelectorAll<HTMLElement>('[data-controls-secondary]').forEach((el) => {
      el.textContent = secondaryName;
    });
    const bar = this.byId('action-bar');
    if (profile.weapon === 'basic') {
      bar.innerHTML = '<span class="empty-note">Aspirante: visita a la Maestra Eira (Nv. 3) para elegir clase y recibir tu vestimenta y arma.</span>';
      return;
    }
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
      const displayName = skillDisplayName(def, profile.role);
      slot.title = learned
        ? `${displayName} (tecla ${key}) · ${skillEffectsText(def, rank, profile.role)}${remaining > 0 ? ` · Recargando ${(remaining / 1000).toFixed(1)} s` : ''}${activeNote}`
        : `${displayName} · Se aprende en el nivel ${def.unlockLevel} (Habilidades: K)`;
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
      const name = def ? skillDisplayName(def, this.profile?.role) : fallbackName;
      const iconByKind: Partial<Record<PlayerEffectState['kind'], string>> = {
        haste: '»',
        heal_over_time: '✚',
        mana_regen: 'M',
        xp_bonus: 'XP',
        damage_buff: '✦',
        shield: '◈',
        damage_reduction: '⛨',
        attack_speed: '⚡',
        evasion: '≈',
        crit_chance: '✧',
        crit_damage: '✸',
        spell_power: '✹',
        spell_crit: '✧',
        thorns: '✺',
        lifesteal: '♥',
        healing_received: '✚',
        stealth: '◌',
        colossus: '♦',
      };
      const icon = iconByKind[effect.kind] ?? '◈';
      const seconds = Math.ceil(effect.remainingMs / 1000);
      const value = effect.value.toFixed(2).replace('.', ',');
      const pct = `${Math.round(effect.value * 100)}%`;
      let detail = `${seconds} s`;
      if (effect.kind === 'shield') detail = `${Math.round(effect.value)} · ${seconds} s`;
      else if (effect.kind === 'haste' || effect.kind === 'damage_buff' || effect.kind === 'spell_power') {
        detail = `×${value} · ${seconds} s`;
      } else if (effect.kind === 'heal_over_time' || effect.kind === 'mana_regen') {
        detail = `+${effect.value}/s · ${seconds} s`;
      } else if (effect.kind === 'xp_bonus') detail = `+${pct} · ${seconds} s`;
      else if (effect.kind === 'damage_reduction') detail = `-${pct} · ${seconds} s`;
      else if (effect.kind === 'stealth' || effect.kind === 'colossus') detail = `${seconds} s`;
      else detail = `+${pct} · ${seconds} s`;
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
    const keyLabel = def.hotbarSlot !== null ? String(def.hotbarSlot + 1) : def.hotkey ?? '';
    const key = keyLabel ? `<kbd>${escapeHtml(keyLabel)}</kbd>` : '';
    const targetTag = def.target === 'party' ? ' · <span class="party-tag">GRUPO</span>' : def.target === 'ally_downed' ? ' · <span class="party-tag revive-tag">ALIADO</span>' : '';
    const kindLabel = def.kind === 'active' ? `Activa · tecla ${key || keyLabel}${targetTag}` : 'Pasiva';
    const pips =
      def.maxRank > 5
        ? `<span class="rank-count" title="Rango ${rank}/${def.maxRank}">${rank}/${def.maxRank}</span>`
        : Array.from(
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
        ? `<p class="skill-effect now"><b>Rango ${rank}:</b> ${escapeHtml(skillEffectsText(def, rank, profile.role))}</p>`
        : '';
    const nextLine = maxed
      ? ''
      : `<p class="skill-effect next"><b>${rank === 0 ? 'Rango 1' : `Rango ${nextRank}`}:</b> ${escapeHtml(skillEffectsText(def, nextRank, profile.role))}</p>`;
    const rankForCost = maxed ? def.maxRank : Math.max(1, rank + 1);
    const manaCostText = skillManaCost(def, rankForCost);
    const effectiveCooldown = def.kind === 'active' ? skillCooldownMs(def, rankForCost) : 0;
    const cdLine =
      def.kind === 'active'
        ? effectiveCooldown > 0
          ? `Enfriamiento base: ${formatSeconds(effectiveCooldown)}${def.cooldownByRank ? ' (mejora con el rango)' : ''}${manaCostText ? ` · ${manaCostText} maná` : ''}`
          : `Sin enfriamiento: úsala en cualquier momento${manaCostText ? ` · ${manaCostText} maná` : ''}`
        : 'Actúa siempre que esté aprendida';
    return `<article class="skill-card ${def.kind}${rank > 0 ? ' learned' : ''}${lockedLevel ? ' locked' : ''}" data-skill-id="${def.id}" style="--skill-color:${def.color}">
      <div class="skill-card-head">
        <span class="skill-icon">${escapeHtml(def.short)}</span>
        <div class="skill-title">
          <h3>${escapeHtml(skillDisplayName(def, profile.role))}</h3>
          <span class="skill-kind">${kindLabel} · Nivel ${def.unlockLevel}</span>
        </div>
        <div class="skill-ranks" title="Rango ${rank}/${def.maxRank}">${pips}</div>
      </div>
      <p class="skill-desc">${escapeHtml(skillDescription(def, profile.role))}</p>
      ${nowLine}${nextLine}
      <div class="skill-card-foot">
        <span class="skill-cd">${cdLine}</span>
        ${
          def.kind === 'active'
            ? `<button type="button" class="btn small keybind-btn ${this.capturingKeybind === def.id ? 'capturing' : ''}" data-keybind-skill="${def.id}">${this.capturingKeybind === def.id ? 'Pulsa una tecla…' : `Tecla: ${escapeHtml(this.keybinds[def.id] ?? '—')}`}</button>`
            : ''
        }
        ${action}
      </div>
    </article>`;
  }

  private renderSkills(): void {
    const profile = this.profile;
    if (!profile) return;
    if (profile.weapon === 'basic') {
      this.byId('skills-summary').innerHTML = `
        <div class="skills-summary-main">
          <span class="class-badge"><img src="${weaponIcon(profile.weapon)}" alt="" /><span><strong>Aspirante</strong><small>Sin clase</small></span></span>
          <span class="skill-points">Puntos disponibles: <strong>${profile.skillPoints}</strong></span>
        </div>`;
      this.byId('skills-content').innerHTML = `
        <p class="empty-note">Todavía no tienes clase. Ve a Villa Raíz y habla con la <strong>Maestra Eira</strong> al nivel 3: acepta la prueba de la clase que quieras, complétala y al entregarla te dará su <strong>vestimenta y arma</strong>. Entonces se desbloqueará su rama de habilidades.</p>`;
      return;
    }
    const cls = ROLES[profile.role];
    const totals = passiveTotals(profile);
    const spent = spentSkillPoints(profile.skills);
    const passives: string[] = [];
    if (totals.maxHp > 0) passives.push(`+${totals.maxHp} HP máximo`);
    if (totals.weaponDamage > 0) passives.push(`+${Math.round(totals.weaponDamage * 100)} % daño de arma`);
    if (totals.cooldownReduction > 0) passives.push(`−${Math.round(totals.cooldownReduction * 100)} % enfriamientos`);
    if (totals.captureBonus > 0) passives.push(`+${Math.round(totals.captureBonus * 100)} % captura`);
    if (totals.healingReceived > 0) passives.push(`+${Math.round(totals.healingReceived * 100)} % curación recibida`);
    if (totals.damageReduction > 0) passives.push(`−${Math.round(totals.damageReduction * 100)} % daño recibido`);
    if (totals.healPower > 0) passives.push(`+${Math.round(totals.healPower * 100)} % curación realizada`);
    if (totals.attackSpeed > 0) passives.push(`+${Math.round(totals.attackSpeed * 100)} % velocidad de ataque`);
    if (totals.critDamage > 0) passives.push(`+${Math.round(totals.critDamage * 100)} % daño crítico`);
    if (totals.skillPower > 0) passives.push(`+${Math.round(totals.skillPower * 100)} % poder de habilidad`);
    if (totals.thornsPower > 0) passives.push(`+${Math.round(totals.thornsPower * 100)} % daño reflejado`);
    if (totals.evasion > 0) passives.push(`+${Math.round(totals.evasion * 100)} % esquiva`);
    if (totals.summonPower > 0) passives.push(`+${Math.round(totals.summonPower * 100)} % poder de invocación`);
    if (totals.lifesteal > 0) passives.push(`+${Math.round(totals.lifesteal * 100)} % robo de vida`);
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
    const allSkills: SkillDef[] = [...UNIVERSAL_SKILLS, ...ROLE_SKILLS[profile.role]];
    const maxLevel = Math.max(...allSkills.map((def) => def.unlockLevel), 29);
    const tierStarts: number[] = [1];
    for (let start = 30; start <= maxLevel; start += 30) tierStarts.push(start);
    let tierStart = tierStarts.includes(this.skillsTierStart) ? this.skillsTierStart : 1;
    if (!tierStarts.includes(this.skillsTierStart)) {
      const currentTier = this.skillsTierForLevel(profile.level);
      tierStart = tierStarts.includes(currentTier) ? currentTier : tierStarts[tierStarts.length - 1] ?? 1;
    }
    this.skillsTierStart = tierStart;
    const tierEnd = tierStart === 1 ? 29 : tierStart + 29;
    const inTier = (def: SkillDef): boolean => def.unlockLevel >= tierStart && def.unlockLevel <= tierEnd;
    const tiersHtml = tierStarts
      .map(
        (start) => {
          const end = start === 1 ? 29 : start + 29;
          return `<button type="button" class="backpack-tab ${start === tierStart ? 'active' : ''}" data-skills-tier="${start}" role="tab" aria-selected="${start === tierStart}">Nv. ${start}–${end}</button>`;
        },
      )
      .join('');
    const sections: Array<{ title: string; sub: string; list: readonly SkillDef[] }> = [
      {
        title: 'Universales y maestrías',
        sub: `Cualquier rol · nivel ${tierStart}–${tierEnd}`,
        list: UNIVERSAL_SKILLS.filter(inTier),
      },
      {
        title: `Rama de ${cls.name}`,
        sub: `Arma: ${WEAPONS[roleWeapon(profile.role)].name} · nivel ${tierStart}–${tierEnd}`,
        list: ROLE_SKILLS[profile.role].filter(inTier),
      },
    ];
    this.byId('skills-content').innerHTML = `
      <div class="backpack-tabs skills-tabs" role="tablist" aria-label="Habilidades por nivel">${tiersHtml}</div>
      ${sections
        .map(
          (section) => `
          <section class="skills-section">
            <h3 class="section-title">${escapeHtml(section.title)} <span>${escapeHtml(section.sub)}</span></h3>
            ${
              section.list.length > 0
                ? `<div class="skills-grid">${section.list.map((def) => this.skillCard(profile, def)).join('')}</div>`
                : '<p class="empty-note">No hay habilidades nuevas en este tramo de niveles para esta categoría.</p>'
            }
          </section>`,
        )
        .join('')}`;
  }

  private renderWorldMap(): void {
    const profile = this.profile;
    if (!profile) return;
    const card = this.byId('worldmap-card');
    const kindLabel: Record<string, string> = {
      town: 'Ciudad',
      route: 'Ruta',
      forest: 'Bosque',
      lake: 'Lago',
      cave: 'Cueva',
      dungeon: 'Mazmorra',
    };
    const kindShort: Record<string, string> = {
      town: 'CIU',
      route: 'RUT',
      forest: 'BOS',
      lake: 'LAG',
      cave: 'CUE',
      dungeon: 'MAZ',
    };
    const kindColor: Record<string, string> = {
      town: '#f0c24f',
      route: '#9be27a',
      forest: '#4faa55',
      lake: '#4fc3e8',
      cave: '#b08cff',
      dungeon: '#ff7a5a',
    };
    const positions: Record<string, [number, number]> = {
      'villa-raiz': [80, 205],
      'ruta-1': [210, 205],
      'claro-tranquilo': [145, 85],
      'bosque-de-musgo': [345, 205],
      'lago-espejo': [480, 205],
      'caverna-de-musgo': [610, 205],
      'caverna-de-cristal': [740, 205],
      'abismo-de-raiz': [870, 205],
      'corazon-del-abismo': [1005, 205],
      'galeria-de-obsidiana': [1005, 335],
      'trono-de-las-sombras': [865, 425],
      'foso-de-los-antiguos': [705, 425],
      'santuario-del-vacio': [555, 425],
      'ciudad-ambar': [230, 340],
      'pantano-ambar': [110, 425],
      'ruinas-ambar': [360, 425],
    };
    const maps = Object.values(MAPS).filter((map) => !map.instanceOnly);
    const edges = new Map<string, { a: string; b: string }>();
    for (const map of maps) {
      for (const exit of map.exits) {
        const dest = MAPS[exit.toMapId];
        if (!dest || dest.instanceOnly || dest.id === map.id) continue;
        const key = [map.id, dest.id].sort().join('|');
        if (!edges.has(key)) edges.set(key, { a: map.id, b: dest.id });
      }
    }
    const edgeSvg = [...edges.values()]
      .map(({ a, b }) => {
        const pa = positions[a];
        const pb = positions[b];
        if (!pa || !pb) return '';
        return `<line x1="${pa[0]}" y1="${pa[1]}" x2="${pb[0]}" y2="${pb[1]}" class="worldmap-edge" />`;
      })
      .join('');
    const partyByMap = new Map<string, string[]>();
    for (const member of this.party?.members ?? []) {
      if (member.id === profile.id) continue;
      const list = partyByMap.get(member.mapId) ?? [];
      list.push(member.online ? member.name : `${member.name} (off)`);
      partyByMap.set(member.mapId, list);
    }
    const isAdmin = Boolean(profile.admin);
    const nodeSvg = maps
      .map((map) => {
        const [x, y] = positions[map.id] ?? [80, 80];
        const current = map.id === profile.mapId;
        const color = kindColor[map.kind] ?? '#d8c188';
        const partyHere = partyByMap.get(map.id) ?? [];
        return `<g class="worldmap-node${current ? ' current' : ''}" data-world-node="${escapeHtml(map.id)}">
          ${current ? `<circle cx="${x}" cy="${y}" r="32" class="worldmap-pulse" />` : ''}
          <circle cx="${x}" cy="${y}" r="${current ? 23 : 19}" fill="${color}" stroke="#231820" stroke-width="3" />
          <text x="${x}" y="${y + 4}" text-anchor="middle" class="worldmap-node-code">${kindShort[map.kind] ?? 'ZON'}</text>
          <text x="${x}" y="${y + 40}" text-anchor="middle" class="worldmap-node-name">${escapeHtml(map.name)}</text>
          <text x="${x}" y="${y + 53}" text-anchor="middle" class="worldmap-node-kind">${kindLabel[map.kind] ?? map.kind}</text>
          ${partyHere.length > 0 ? `<text x="${x}" y="${y + 68}" text-anchor="middle" class="worldmap-party">Party: ${escapeHtml(partyHere.join(', '))}</text>` : ''}
        </g>`;
      })
      .join('');
    const adminDungeons = isAdmin ? DUNGEON_IDS.map((id) => DUNGEONS[id]!) : [];
    const adminDungeonSvg = isAdmin
      ? `<text x="30" y="548" class="worldmap-node-name" style="font-size:17px;fill:#ffd166">MAZMORRAS · doble clic para entrar a inspeccionar</text>
        ${adminDungeons
          .map((def, index) => {
            const x = 110 + (index % 5) * 210;
            const y = 585 + Math.floor(index / 5) * 88;
            const current = profile.mapId === def.arenaMapId;
            const mode = def.minParty <= 1 ? 'Solo' : `Party ${def.minParty}`;
            return `<g class="worldmap-node${current ? ' current' : ''}" data-world-node="${escapeHtml(def.arenaMapId)}">
              <circle cx="${x}" cy="${y}" r="${current ? 22 : 18}" fill="#ff7a5a" stroke="#231820" stroke-width="3" />
              <text x="${x}" y="${y + 4}" text-anchor="middle" class="worldmap-node-code">MAZ</text>
              <text x="${x}" y="${y + 37}" text-anchor="middle" class="worldmap-node-name">${escapeHtml(def.name)}</text>
              <text x="${x}" y="${y + 50}" text-anchor="middle" class="worldmap-node-kind">${mode} · ${def.enemyLevel > 160 ? 'rojo' : def.enemyLevel > 90 ? 'naranja' : def.enemyLevel > 40 ? 'amarillo' : def.enemyLevel > 10 ? 'azul' : 'verde'}</text>
            </g>`;
          })
          .join('')}`
      : '';
    const svgHeight = isAdmin ? 850 : 520;
    const currentMap = MAPS[profile.mapId];
    const currentKind = currentMap ? kindLabel[currentMap.kind] ?? currentMap.kind : '';
    card.innerHTML = `
      <div class="modal-head">
        <div>
          <p class="eyebrow">MAPA DEL MUNDO</p>
          <h2 id="worldmap-title">Dónde estás</h2>
        </div>
        <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
      </div>
      <p class="modal-lead">Estás en: <strong>${escapeHtml(currentKind)} · ${escapeHtml(currentMap?.name ?? profile.mapId)}</strong>. Pulsa <kbd>G</kbd> para abrir o cerrar este mapa.${isAdmin ? ' <strong>Admin: doble clic en cualquier nodo para viajar.</strong>' : ''}</p>
      <div class="worldmap-wrap">
        <svg class="worldmap-svg" viewBox="0 0 1085 ${svgHeight}" role="img" aria-label="Mapa del mundo con todas las zonas">
          <rect x="0" y="0" width="1085" height="${svgHeight}" rx="16" class="worldmap-bg" />
          ${edgeSvg}
          ${nodeSvg}
          ${adminDungeonSvg}
        </svg>
      </div>
      <div class="worldmap-legend">
        <span><i style="background:#f0c24f"></i>Ciudad</span>
        <span><i style="background:#9be27a"></i>Ruta</span>
        <span><i style="background:#4faa55"></i>Bosque</span>
        <span><i style="background:#4fc3e8"></i>Lago</span>
        <span><i style="background:#b08cff"></i>Cueva</span>
        <span class="worldmap-legend-current">Tu zona actual</span>
      </div>`;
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
    this.dungeon = null;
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
            <div class="party-map-line">${escapeHtml(getMap(member.mapId)?.name ?? member.mapId)}</div>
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
    const rocksPlaced = dungeon.rocks.filter((rock) => rock.onPlate).length;
    const rocksText = dungeon.rocks.length > 0 ? ` · rocas <strong>${rocksPlaced}/${dungeon.rocks.length}</strong>` : '';
    const pathText = dungeon.pathPuzzle
      ? ` · sendero <strong>${dungeon.pathPuzzle.solved ? 'conectado' : 'sin conectar'}</strong>`
      : '';
    const portal = dungeon.portal
      ? dungeon.portal.open
        ? ` · <strong>portal abierto: ${dungeon.portal.waiting}/${dungeon.portal.required} en runas</strong>`
        : !dungeon.rocksSolved && dungeon.rocks.length > 0
          ? ' · portal bloqueado por rocas (empújalas hasta las placas)'
          : dungeon.pathPuzzle && !dungeon.pathPuzzle.solved
            ? ' · portal bloqueado por el sendero (pisa las piezas para girarlas)'
            : ' · portal sellado'
      : '';
    const activeEvents = dungeon.events.filter((event) => !event.done);
    const doneEvents = dungeon.events.filter((event) => event.done).length;
    const eventLine =
      activeEvents.length > 0
        ? activeEvents.map((event) => `<strong>${escapeHtml(event.title)}</strong>: ${escapeHtml(event.description)}`).join(' · ')
        : 'Todos los eventos de este nivel completados';
    summary.classList.remove('hidden');
    const challenge = dungeon.challenge;
    const challengeSeals = challenge?.seals ?? [];
    const sealsDone = challengeSeals.filter((seal) => seal.done).length;
    const challengeLine = challenge
      ? `<div class="dungeon-line"><strong>${escapeHtml(challenge.title)}</strong>${challenge.done ? ' · <strong>completada</strong>' : ''}: ${escapeHtml(challenge.hint)}${
          challengeSeals.length > 0 ? ` · sellos <strong>${sealsDone}/${challengeSeals.length}</strong>` : ''
        }${challenge.pulseInMs !== null ? ` · próximo pulso en ${(challenge.pulseInMs / 1000).toFixed(0)} s` : ''}</div>`
      : '';
    const waveLine =
      challenge && challenge.kind !== 'asedio'
        ? `Nivel <strong>${dungeon.floor}/${dungeon.totalFloors}</strong> · enemigos <strong>${dungeon.enemiesLeft}</strong>${portal} · tiempo <strong>${Math.max(0, Math.floor((dungeon.timeLeftMs ?? 0) / 60000))}:${String(Math.floor(((dungeon.timeLeftMs ?? 0) % 60000) / 1000)).padStart(2, '0')}</strong>`
        : `Nivel <strong>${dungeon.floor}/${dungeon.totalFloors}</strong> · Oleada <strong>${dungeon.wave}/${dungeon.totalWaves}</strong>${dungeon.nextWaveInMs !== null ? ` · próxima en ${(dungeon.nextWaveInMs / 1000).toFixed(0)} s` : ''} · enemigos <strong>${dungeon.enemiesLeft}</strong> · runas <strong>${dungeon.puzzle.collected}/${dungeon.puzzle.total}</strong>${rocksText}${pathText}${portal} · tiempo <strong>${Math.max(0, Math.floor((dungeon.timeLeftMs ?? 0) / 60000))}:${String(Math.floor(((dungeon.timeLeftMs ?? 0) % 60000) / 1000)).padStart(2, '0')}</strong>`;
    summary.innerHTML = `
      <div class="dungeon-info"><strong>${escapeHtml(dungeon.name)}</strong> · <span>${escapeHtml(dungeon.floorName)}</span>${boss}</div>
      <div class="dungeon-line">${waveLine}</div>
      ${challengeLine}
      <div class="dungeon-line"><strong>${escapeHtml(dungeon.puzzle.title)}</strong>: ${escapeHtml(dungeon.puzzle.hint)}</div>
      <div class="dungeon-line"><em>${escapeHtml(dungeon.story)}</em></div>
      <div class="dungeon-line"><strong>Eventos (${doneEvents}/${dungeon.events.length}):</strong> ${eventLine}</div>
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
    const classless = profile.weapon === 'basic';
    const trialQuests = ROLE_IDS.map((roleId) => getRoleTrialQuest(roleId));
    const activeTrialQuest = classless
      ? trialQuests.find((item) =>
          profile.quests.some((state) => state.questId === item.id && state.status !== 'claimed'),
        )
      : undefined;
    if (classless && !activeTrialQuest) {
      const locked = profile.level < 3;
      const classCards = ROLE_IDS.map((roleId) => {
        const roleOption = ROLES[roleId];
        const questOption = getRoleTrialQuest(roleId);
        const weaponOption = WEAPONS[roleOption.weapon];
        return `
          <article class="party-row">
            <div class="party-row-main">
              <strong><img src="${weaponIcon(roleOption.weapon)}" alt="" style="width:18px;height:18px;vertical-align:middle" /> ${escapeHtml(roleOption.name)}</strong>
              <span class="lv">${escapeHtml(roleOption.combatRole)} · ${escapeHtml(weaponOption.name)} · Maná ${roleOption.maxMana} (+${roleOption.manaGrowth}/nivel)</span>
              <span class="lv">${escapeHtml(roleOption.tagline)}</span>
            </div>
            <div class="party-row-actions">
              <button type="button" class="btn ${locked ? 'small' : 'primary small'}" ${locked || this.modalBusy ? 'disabled' : ''} data-quest-action="accept" data-quest-id="${questOption.id}">
                ${locked ? `Nv. ${questOption.requiredLevel}` : 'Elegir y aceptar prueba'}
              </button>
            </div>
          </article>`;
      }).join('');
      card.innerHTML = `
        <div class="modal-head">
          <div>
            <p class="eyebrow">MAESTRA DE ARMAS · VILLA RAIZ</p>
            <h2 id="trainer-title">Maestra Eira</h2>
          </div>
          <button type="button" class="btn ghost small" data-close-modal>Cerrar (Esc)</button>
        </div>
        <p class="modal-lead">Eres <strong>Aspirante</strong>: todavía no tienes clase. Elige la clase que quieras probar y supera su prueba (caza 3 criaturas en Bosque de Musgo). Al entregarla aquí, te daré su <strong>vestimenta y arma</strong>.</p>
        <div class="party-list">${classCards}</div>`;
      return;
    }
    const roleId = activeTrialQuest?.trialRole ?? profile.role;
    const role = ROLES[roleId];
    const quest = activeTrialQuest ?? getRoleTrialQuest(roleId);
    const weapon = WEAPONS[role.weapon];
    const state = profile.quests.find((q) => q.questId === quest.id);
    const locked = profile.level < quest.requiredLevel;
    let status: string;
    let action: string;
    if (state?.status === 'claimed') {
      status = 'Prueba completada: ya llevas la vestimenta y el arma de tu clase.';
      action = `<button type="button" class="btn small done" disabled>Vestimenta y arma obtenidas</button>`;
    } else if (state?.status === 'ready') {
      status = `¡Prueba completada! Reclama tu ${escapeHtml(weapon.name)}.`;
      action = `<button type="button" class="btn gold small" data-quest-action="claim" data-quest-id="${quest.id}" ${this.modalBusy ? 'disabled' : ''}>Recibir vestimenta y arma</button>`;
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
    const dungeonId = DUNGEONS[this.selectedDungeonId] ? this.selectedDungeonId : DUNGEON_IDS[0];
    const def = getDungeon(dungeonId)!;
    const party = this.party;
    const levels = party ? party.members.filter((m) => m.online).map((m) => m.level) : [profile.level];
    const average = levels.length > 0 ? levels.reduce((a, b) => a + b, 0) / levels.length : profile.level;
    const scaling = dungeonScaling(def, Math.max(1, party?.members.filter((m) => m.online).length ?? 1), average);
    const inDungeon = Boolean(this.dungeon);
    const isAdmin = Boolean(profile.admin);
    const memberList = party
      ? party.members
          .map((member) => {
            const role = ROLES[member.role];
            return `<div class="party-row"><div class="party-row-main"><strong>${escapeHtml(member.name)}${member.id === party.leaderId ? ' ?' : ''}</strong><span class="lv">${escapeHtml(role.name)} · Nv. ${member.level}</span></div><div class="party-row-actions">${member.online ? '' : '<span class="status-badge">Desconectado</span>'}</div></div>`;
          })
          .join('')
      : isAdmin
        ? '<p class="empty-note">Modo administrador: puedes entrar solo, sin party y sin requisitos de nivel.</p>'
        : '<p class="empty-note">No tienes party. Crea una con P e invita a otros héroes.</p>';
    const onlineMembers = party ? party.members.filter((m) => m.online) : [];
    const soloAllowed = def.minParty <= 1;
    const memberLevels = party ? onlineMembers.map((m) => m.level) : [profile.level];
    const memberRoles = party ? onlineMembers.map((m) => m.role) : [profile.role];
    const missingCaps = missingDungeonCapabilities(def, memberRoles);
    const requiredCaps = dungeonRequiredCapabilities(def);
    const lowMember = memberLevels.some((level) => level < def.requiredLevel);
    const partyReady = soloAllowed ? (party ? onlineMembers.length >= 1 : true) : Boolean(party) && onlineMembers.length >= def.minParty;
    const canStart =
      !inDungeon &&
      (isAdmin || (partyReady && profile.level >= def.requiredLevel && !lowMember && missingCaps.length === 0));
    const blockedReason = inDungeon
      ? 'Ya estás en la incursión'
      : isAdmin
        ? 'No se puede entrar ahora'
        : profile.level < def.requiredLevel
          ? `Necesitas nivel ${def.requiredLevel}`
          : !partyReady
            ? `Necesitas una party de ${def.minParty} o más`
            : lowMember
              ? `Todo el grupo necesita nivel ${def.requiredLevel}`
              : missingCaps.length > 0
                ? `Faltan clases: ${missingCaps.map((cap) => CAPABILITY_INFO[cap].rolesLabel).join(' / ')}`
                : 'No se puede entrar ahora';
    card.innerHTML = `
      <div class="modal-head">
        <div>
          <p class="eyebrow">MAZMORRA DE LA ZONA · ${escapeHtml(def.name)}</p>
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
        <span class="lv">Oleadas: <strong>${def.waves.length}</strong> · Jefe final: <strong>${escapeHtml(def.boss.name)} Nv. ${def.boss.level}</strong></span>
        ${
          requiredCaps.length > 0
            ? `<span class="lv">Clases obligatorias: ${requiredCaps
                .map((cap) => `<strong>${escapeHtml(CAPABILITY_INFO[cap].label)}</strong> (${escapeHtml(CAPABILITY_INFO[cap].rolesLabel)})`)
                .join(' · ')}${missingCaps.length > 0 ? ` · <span class="status-badge">Falta: ${missingCaps.map((cap) => escapeHtml(CAPABILITY_INFO[cap].rolesLabel)).join(', ')}</span>` : ''}</span>`
            : '<span class="lv">Clases obligatorias: <strong>ninguna</strong> (cualquier composición)</span>'
        }
      </div>
      <div class="party-list">${memberList}</div>
      <div class="shop-actions">
        <button type="button" class="btn primary big" data-dungeon-enter="${def.id}" ${canStart && !this.modalBusy ? '' : 'disabled'} ${inDungeon ? 'title="Ya estás dentro de la incursión"' : ''}>
          ${canStart ? (isAdmin && !party ? 'Entrar solo (admin)' : 'Entrar en la Defensa') : blockedReason}
        </button>
      </div>
      <p class="reg-note">Al entrar, todo el grupo se teletransporta a la arena con la vida al máximo. Cada nivel tiene su propia prueba (oleadas, exploración o una prueba de clase con sello). Si caes, pierdes un 10 % de la XP del nivel actual y esperas a que el Clérigo te resucite o al final de la incursión.</p>`;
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
        ${result.floorsCleared !== undefined ? `<span class="lv">Niveles superados: <strong>${result.floorsCleared}</strong></span>` : ''}
        ${result.discoveries !== undefined ? `<span class="lv">Descubrimientos: <strong>${result.discoveries}</strong></span>` : ''}
        ${result.synergyBonus ? `<span class="lv">Sinergia de clases: <strong>+${Math.round(result.synergyBonus * 100)} %</strong></span>` : ''}
        <span class="lv">Bajas enemigas: <strong>${result.kills}</strong></span>
        ${result.altarRatio !== null ? `<span class="lv">Altar: <strong>${Math.round(result.altarRatio * 100)} %</strong></span>` : ''}
        <span class="lv">Sello de runas: <strong>${result.puzzleSolved ? 'Completado' : 'Incompleto'}</strong></span>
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
    const fallen = Boolean(creature.fallen);
    const reviveItems = this.profile?.reviveItems ?? 0;
    const teamFull = !inTeam && (this.profile?.team.length ?? 0) >= MAX_TEAM_SIZE;
    const disabled = this.modalBusy || teamFull;
    const title = teamFull ? `Equipo lleno (${MAX_TEAM_SIZE}/${MAX_TEAM_SIZE}): guarda una criatura antes` : '';
    const reviveAction = fallen
      ? `<button type="button" class="btn gold small" data-revive-creature="${escapeHtml(creature.id)}" ${this.modalBusy || reviveItems < 1 ? 'disabled' : ''} title="${reviveItems < 1 ? 'Necesitas un objeto de revivir. Cómpralos en el Bazar o visita a un curandero de ciudad.' : 'Revivir usando 1 objeto de revivir'}">Revivir (${reviveItems})</button>`
      : '';
    const moveAction = inTeam
      ? `<button type="button" class="btn small" data-team-unequip="${escapeHtml(creature.id)}" ${this.modalBusy ? 'disabled' : ''}>Guardar en mochila</button>`
      : `<button type="button" class="btn primary small" data-team-equip="${escapeHtml(creature.id)}" ${disabled ? 'disabled' : ''} title="${escapeHtml(title)}">Equipar</button>`;
    return `
      <article class="creature-row ${inTeam ? 'in-team' : ''} ${fallen ? 'fallen' : ''}">
        <div class="creature-art"><img src="${creatureSprite(species.id)}" alt="" /></div>
        <div class="creature-main">
          <div class="creature-head">
            <strong>${escapeHtml(creature.name)}</strong>
            <span class="lv">Nv. ${creature.level}</span>
            ${fallen ? '<span class="role-chip fallen-chip">Caído</span>' : `<span class="type-chip type-${species.type}">${TYPE_LABEL[species.type]}</span><span class="role-chip role-${roleClass(species.role)}">${ROLE_LABEL[species.role]}</span>`}
          </div>
          <p class="creature-skill">${fallen ? '<b>Caída:</b> no puede actuar ni ser invocada hasta revivirla.' : `<b>${escapeHtml(species.skill.name)}:</b> ${escapeHtml(species.skill.description)}`}</p>
          <div class="bar xp thin"><span style="width:${Math.round((creature.xp / need) * 100)}%"></span></div>
          <div class="tiny-line"><span>XP</span><span>${creature.xp}/${need}</span></div>
        </div>
        <div class="creature-action">${reviveAction}${moveAction}</div>
      </article>`;
  }

  private renderBackpack(): void {
    const profile = this.profile;
    if (!profile) return;
    const container = this.byId('backpack-content');
    const tabs = `
      <div class="backpack-tabs" role="tablist" aria-label="Contenido de la mochila">
        <button type="button" class="backpack-tab ${this.backpackTab === 'items' ? 'active' : ''}" data-backpack-tab="items" role="tab" aria-selected="${this.backpackTab === 'items'}">Objetos</button>
        <button type="button" class="backpack-tab ${this.backpackTab === 'companions' ? 'active' : ''}" data-backpack-tab="companions" role="tab" aria-selected="${this.backpackTab === 'companions'}">Compañeros</button>
      </div>`;

    if (this.backpackTab === 'items') {
      const potions = profile.potions ?? 0;
      const manaPotions = profile.manaPotions ?? 0;
      const maxMana = profile.maxMana ?? roleMaxMana(profile.role, profile.level);
      const maps = profile.returnMaps ?? 0;
      const reviveItems = profile.reviveItems ?? 0;
      const currentMap = getMap(profile.mapId);
      const inDungeon = currentMap?.kind === 'dungeon';
      const inTown = profile.mapId === 'villa-raiz';
      const canUsePotion = potions > 0 && profile.hp < profile.maxHp;
      const currentMana = profile.mana ?? maxMana;
      const canUseManaPotion = manaPotions > 0 && currentMana < maxMana;
      const canUseMap = maps > 0 && !inDungeon && !inTown;
      const fallenCreatures = [...profile.team, ...profile.box].filter((c) => c.fallen);
      const fallenHtml = fallenCreatures
        .map(
          (creature) => `
            <article class="creature-row fallen">
              <div class="creature-art"><img src="${creatureSprite(creature.speciesId)}" alt="" /></div>
              <div class="creature-main">
                <div class="creature-head">
                  <strong>${escapeHtml(creature.name)}</strong>
                  <span class="lv">Nv. ${creature.level}</span>
                  <span class="role-chip fallen-chip">Caído</span>
                </div>
                <p class="creature-skill">${profile.team.some((c) => c.id === creature.id) ? 'Está en tu equipo activo.' : 'Está guardado en la mochila.'}</p>
              </div>
              <div class="creature-action">
                <button type="button" class="btn gold small" data-revive-creature="${escapeHtml(creature.id)}" ${this.modalBusy || reviveItems < 1 ? 'disabled' : ''}>Revivir (${reviveItems})</button>
              </div>
            </article>`,
        )
        .join('');
      container.innerHTML = `
        ${tabs}
        <section class="backpack-section">
          <h3 class="section-title">Objetos <span>Consumibles, recursos y mapas</span></h3>
          <div class="item-grid">
            <article class="item-card">
              <div class="item-icon"><span class="potion-icon" aria-hidden="true">+</span></div>
              <div class="item-main">
                <strong>Pociones</strong>
                <span class="item-count">${potions}</span>
                <p>Curan un 25 % de tu vida máxima (mínimo 20). Tecla H.</p>
              </div>
              <div class="item-action"><button type="button" class="btn primary small" data-use-potion ${canUsePotion ? '' : 'disabled'}>${potions < 1 ? 'Sin pociones' : profile.hp >= profile.maxHp ? 'Vida completa' : 'Usar poción'}</button></div>
            </article>
            <article class="item-card">
              <div class="item-icon"><span class="mana-potion-icon" aria-hidden="true">M</span></div>
              <div class="item-main">
                <strong>Pociones de maná</strong>
                <span class="item-count">${manaPotions}</span>
                <p>Restauran ${manaPotionRestoreAmount(maxMana)} de maná (35 % de tu maná máximo, mínimo 15). Tecla V.</p>
              </div>
              <div class="item-action"><button type="button" class="btn primary small" data-use-mana-potion ${canUseManaPotion ? '' : 'disabled'}>${manaPotions < 1 ? 'Sin pociones' : currentMana >= maxMana ? 'Maná completo' : 'Usar poción'}</button></div>
            </article>
            <article class="item-card">
              <div class="item-icon"><span class="map-icon" aria-hidden="true">M</span></div>
              <div class="item-main">
                <strong>Mapas de regreso</strong>
                <span class="item-count">${maps}</span>
                <p>Teletransporta al instante a Villa Raíz. No funciona dentro de una mazmorra.</p>
              </div>
              <div class="item-action"><button type="button" class="btn primary small" data-use-return-map ${canUseMap ? '' : 'disabled'}>${maps < 1 ? 'Sin mapas' : inDungeon ? 'En mazmorra' : inTown ? 'Ya estás en Villa' : 'Volver a Villa'}</button></div>
            </article>
            <article class="item-card">
              <div class="item-icon"><span class="potion-icon" aria-hidden="true">R</span></div>
              <div class="item-main">
                <strong>Revivir</strong>
                <span class="item-count">${reviveItems}</span>
                <p>Revive a un animal caído. Úsalo desde la pestaña Compañeros; en el curandero de cualquier ciudad reviven todos gratis. Se compran en el Bazar.</p>
              </div>
              <div class="item-action"><button type="button" class="btn primary small" data-backpack-tab="companions">${reviveItems < 1 ? 'Ver compañeros' : 'Elegir animal'}</button></div>
            </article>
            <article class="item-card">
              <div class="item-icon"><span class="ball-icon" aria-hidden="true"></span></div>
              <div class="item-main">
                <strong>Animabolas</strong>
                <span class="item-count">${profile.animabolas}</span>
                <p>Se lanzan a animales debilitados (≤50 % de vida) para capturarlos.</p>
              </div>
              <div class="item-action"><span class="item-hint">Se compran en el Bazar</span></div>
            </article>
            <article class="item-card">
              <div class="item-icon"><span class="essence-icon" aria-hidden="true">✦</span></div>
              <div class="item-main">
                <strong>Esencias de caza</strong>
                <span class="item-count">${profile.essences}</span>
                <p>Se usan junto a monedas para mejorar tu arma en las forjas.</p>
              </div>
              <div class="item-action"><span class="item-hint">Material de forja</span></div>
            </article>
          </div>
        </section>
        <section class="backpack-section">
          <h3 class="section-title">Revivir animal <span>Tienes ${reviveItems} objeto${reviveItems === 1 ? '' : 's'} · elige a cuál revivir</span></h3>
          ${fallenCreatures.length > 0 ? `<div class="creature-list">${fallenHtml}</div>` : '<p class="empty-note">No hay animales caídos. Si una criatura invocada muere, aparecerá aquí para que puedas revivirla.</p>'}
        </section>`;
      return;
    }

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
      ${tabs}
      <section class="backpack-section">
        <h3 class="section-title">Equipo activo <span>${team.length}/${MAX_TEAM_SIZE} · sus habilidades actúan solas</span></h3>
        <div class="creature-list">${teamHtml}</div>
      </section>
      <section class="backpack-section">
        <h3 class="section-title">Compañeros guardados <span>${profile.box.length} criatura${profile.box.length === 1 ? '' : 's'} · sin habilidad activa</span></h3>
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
      const potionPacks = POTION_PACKS.map((pack) => {
        const canAfford = profile.money >= pack.cost;
        return `<button type="button" class="btn ${pack.quantity === 1 ? 'primary' : 'gold'} shop-buy" data-buy-potions="${pack.quantity}" ${this.modalBusy || !canAfford ? 'disabled' : ''}>
          Comprar ${pack.quantity} poción${pack.quantity === 1 ? '' : 'es'} · ${pack.cost} monedas
        </button>`;
      }).join('');
      const manaPotionPacks = MANA_POTION_PACKS.map((pack) => {
        const canAfford = profile.money >= pack.cost;
        return `<button type="button" class="btn ${pack.quantity === 1 ? 'primary' : 'gold'} shop-buy" data-buy-mana-potions="${pack.quantity}" ${this.modalBusy || !canAfford ? 'disabled' : ''}>
          Comprar ${pack.quantity} poción${pack.quantity === 1 ? '' : 'es'} de maná · ${pack.cost} monedas
        </button>`;
      }).join('');
      const mapPacks = RETURN_MAP_PACKS.map((pack) => {
        const canAfford = profile.money >= pack.cost;
        return `<button type="button" class="btn ${pack.quantity === 1 ? 'primary' : 'gold'} shop-buy" data-buy-maps="${pack.quantity}" ${this.modalBusy || !canAfford ? 'disabled' : ''}>
          Comprar ${pack.quantity} mapa${pack.quantity === 1 ? '' : 's'} de regreso — ${pack.cost} monedas
        </button>`;
      }).join('');
      const revivePacks = REVIVE_ITEM_PACKS.map((pack) => {
        const canAfford = profile.money >= pack.cost;
        return `<button type="button" class="btn ${pack.quantity === 1 ? 'primary' : 'gold'} shop-buy" data-buy-revives="${pack.quantity}" ${this.modalBusy || !canAfford ? 'disabled' : ''}>
          Comprar ${pack.quantity} revivir${pack.quantity === 1 ? '' : 'es'} — ${pack.cost} monedas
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
            <div class="shop-balance"><span class="coin" aria-hidden="true"></span> <strong>${profile.money}</strong> monedas · <span class="ball-icon" aria-hidden="true"></span> <strong>${profile.animabolas}</strong> animabolas · <span class="potion-icon" aria-hidden="true">+</span> <strong>${profile.potions ?? 0}</strong> pociones · <span class="mana-potion-icon" aria-hidden="true">M</span> <strong>${profile.manaPotions ?? 0}</strong> maná · <span class="map-icon" aria-hidden="true">M</span> <strong>${profile.returnMaps ?? 0}</strong> mapas · <span class="potion-icon" aria-hidden="true">R</span> <strong>${profile.reviveItems ?? 0}</strong> revivir</div>
            <div class="shop-actions">${packs}${potionPacks}${manaPotionPacks}${mapPacks}${revivePacks}</div>
            <p class="reg-note">Las animabolas se consumen en cada intento de captura, acierte o falle. Las pociones curan un 25 % de tu vida máxima (tecla H); las pociones de maná restauran un 35 % del maná máximo de tu clase (mínimo 15, tecla V). Ambas pueden caer como botín. Los mapas de regreso te llevan al instante a Villa Raíz desde cualquier mapa del mundo. Los objetos de revivir devuelven a la vida a un animal caído; en el curandero de cualquier ciudad puedes revivirlos a todos gratis.</p>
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
            <span>Bono de forja: <strong>+${Math.round((profile.weaponLevel - 1) * 12)} %</strong> a todos tus ataques (básico, habilidades e invocaciones).</span>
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
            <p class="reg-note">Las esencias ✦ se obtienen al derrotar o capturar animales en cualquier mapa. Las mejoras sólo están disponibles en las forjas de Bosque de Musgo y Lago Espejo. Lleva pociones (tecla H): curan un 25 % de tu vida.</p>
        </div>
      </div>`;
  }
}
