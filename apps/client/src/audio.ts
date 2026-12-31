import { MUSIC_TRACKS, type MusicId } from '@game/shared';

export interface MusicState {
  unlocked: boolean;
  playing: boolean;
  trackId: MusicId;
  title: string;
  volume: number;
  muted: boolean;
  loading: boolean;
  error: string | null;
}

interface ActiveTrack {
  id: MusicId;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const VOLUME_KEY = 'raiz-music-volume';
const MUTED_KEY = 'raiz-music-muted';
const CROSSFADE_ZONE_MS = 700;

function readNumber(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function readBoolean(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === '1';
  } catch {
    return fallback;
  }
}

function writeSetting(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* almacenamiento no disponible */
  }
}

/**
 * Música por zona con Web Audio:
 * - Un único AudioContext y un GainNode maestro para volumen/mute.
 * - Cada pista es un AudioBufferSourceNode en loop (loop sin huecos).
 * - setZone() y setBattle() hacen crossfade entre pistas.
 * - Soporta .ogg y, como respaldo, .wav (se intenta primero el .ogg).
 * - Carga bajo demanda y mantiene una caché acotada para no decodificar decenas
 *   de minutos de audio en memoria al arrancar.
 * - El volumen y el mute se guardan en localStorage.
 */
export class MusicManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private readonly buffers = new Map<MusicId, AudioBuffer>();
  private readonly pending = new Map<MusicId, Promise<AudioBuffer>>();
  private current: ActiveTrack | null = null;
  private zoneTrack: MusicId = 'menu';
  private started = false;
  private syncToken = 0;
  private volume: number;
  private muted: boolean;
  private loading = false;
  private error: string | null = null;

  onStateChange?: (state: MusicState) => void;

  constructor() {
    this.volume = Math.max(0, Math.min(1, readNumber(VOLUME_KEY, 0.55)));
    this.muted = readBoolean(MUTED_KEY, false);
  }

  getState(): MusicState {
    const trackId = this.desiredTrack();
    return {
      unlocked: this.started,
      playing: this.started && this.current?.id === trackId,
      trackId,
      title: MUSIC_TRACKS[trackId].title,
      volume: this.volume,
      muted: this.muted,
      loading: this.loading,
      error: this.error,
    };
  }

  /**
   * Debe llamarse tras un gesto del usuario (click/tecla). Crea o reanuda el
   * AudioContext y arranca la pista deseada. Es idempotente.
   */
  async unlock(): Promise<void> {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        this.error = 'Este navegador no soporta Web Audio.';
        this.emit();
        return;
      }
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.applyMasterGain();
    }
    if (this.ctx.state !== 'running') {
      try {
        await this.ctx.resume();
      } catch {
        /* el navegador aún bloquea el audio; se reintentará en el próximo gesto */
      }
    }
    if (!this.started) {
      this.started = true;
      // Las pistas se cargan bajo demanda; precargar todas consumiría cientos de MB.
      void this.sync(CROSSFADE_ZONE_MS);
    } else if (this.ctx.state === 'running' && !this.current) {
      void this.sync(CROSSFADE_ZONE_MS);
    }
    this.emit();
  }

  setZone(zone: MusicId): void {
    this.zoneTrack = zone;
    void this.sync(CROSSFADE_ZONE_MS);
    this.emit();
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    writeSetting(VOLUME_KEY, String(this.volume));
    this.applyMasterGain();
    this.emit();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    writeSetting(MUTED_KEY, muted ? '1' : '0');
    this.applyMasterGain();
    this.emit();
  }

  toggleMute(): void {
    this.setMuted(!this.muted);
  }

  private desiredTrack(): MusicId {
    return this.zoneTrack;
  }

  private emit(): void {
    this.onStateChange?.(this.getState());
  }

  private applyMasterGain(): void {
    if (!this.ctx || !this.master) return;
    // Curva suave para que el deslizador se sienta más natural.
    const target = this.muted ? 0 : Math.pow(this.volume, 1.35);
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.025);
  }

  private async sync(fadeMs: number): Promise<void> {
    const target = this.desiredTrack();
    const token = ++this.syncToken;
    if (!this.ctx || !this.master || !this.started) {
      this.emit();
      return;
    }
    if (this.current?.id === target) {
      this.loading = false;
      this.emit();
      return;
    }
    this.loading = true;
    this.error = null;
    this.emit();

    let buffer: AudioBuffer;
    try {
      buffer = await this.loadBuffer(target);
    } catch {
      if (token === this.syncToken) {
        this.loading = false;
        this.error = 'No se pudo cargar la música. Revisa los archivos en /audio.';
        this.emit();
      }
      return;
    }
    if (token !== this.syncToken) return;

    this.loading = false;
    this.error = null;
    if (this.ctx.state === 'closed') return;
    this.startTrack(target, buffer, fadeMs);
    this.emit();
  }

  private async loadBuffer(id: MusicId): Promise<AudioBuffer> {
    const cached = this.buffers.get(id);
    if (cached) return cached;
    const inFlight = this.pending.get(id);
    if (inFlight) return inFlight;
    if (!this.ctx) throw new Error('AudioContext no disponible');

    const def = MUSIC_TRACKS[id];
    const sources = [`/audio/${def.ogg}`, `/audio/${def.wav}`];
    const ctx = this.ctx;
    const promise = (async () => {
      let lastError: unknown = new Error('audio no disponible');
      for (const url of sources) {
        try {
          const response = await fetch(url);
          if (!response.ok) throw new Error(`HTTP ${response.status} en ${url}`);
          const data = await response.arrayBuffer();
          const buffer = await ctx.decodeAudioData(data);
          this.cacheBuffer(id, buffer);
          return buffer;
        } catch (error) {
          lastError = error;
        }
      }
      throw lastError instanceof Error ? lastError : new Error('audio no disponible');
    })();

    this.pending.set(id, promise);
    try {
      return await promise;
    } finally {
      this.pending.delete(id);
    }
  }

  /** Guarda la pista y descarta las más antiguas para acotar la memoria decodificada. */
  private cacheBuffer(id: MusicId, buffer: AudioBuffer): void {
    this.buffers.delete(id);
    this.buffers.set(id, buffer);
    const keep = new Set<MusicId>([id, this.zoneTrack, this.current?.id].filter((x): x is MusicId => Boolean(x)));
    for (const cachedId of [...this.buffers.keys()]) {
      if (this.buffers.size <= 3) break;
      if (keep.has(cachedId)) continue;
      this.buffers.delete(cachedId);
    }
  }

  private startTrack(id: MusicId, buffer: AudioBuffer, fadeMs: number): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    const fade = Math.max(0.03, fadeMs / 1000);

    if (this.current) {
      const old = this.current;
      this.current = null;
      try {
        old.gain.gain.cancelScheduledValues(now);
        old.gain.gain.setValueAtTime(old.gain.gain.value, now);
        old.gain.gain.linearRampToValueAtTime(0.0001, now + fade);
        old.source.stop(now + fade + 0.08);
        old.source.onended = () => {
          old.source.disconnect();
          old.gain.disconnect();
        };
      } catch {
        /* la fuente ya podía estar detenida */
      }
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + fade);
    source.connect(gain);
    gain.connect(master);
    source.start(now);
    this.current = { id, source, gain };
  }
}
