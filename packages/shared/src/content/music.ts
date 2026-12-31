import type { MusicId, MusicTrackDef } from '../types';

/**
 * Pistas importadas del catálogo local `../music/out/v2/piano`.
 * Los OGG viven en `apps/client/public/audio/`; los WAV son opcionales.
 * Para cambiar una zona basta con editar este manifiesto y volver a importar.
 */
export const MUSIC_TRACKS: Record<MusicId, MusicTrackDef> = {
  menu: {
    id: 'menu',
    title: 'El Primer Paso',
    seed: 'piano-town-02',
    bpm: 82,
    key: 'Sol mayor',
    description: 'Tema del registro de personaje.',
    ogg: 'piano-town-02.ogg',
    wav: 'piano-town-02.wav',
    durationSec: 280.98,
  },
  town: {
    id: 'town',
    title: 'Brisa de Villa Raíz',
    seed: 'piano-town-01',
    bpm: 86,
    key: 'Do mayor',
    description: 'Tema cálido para el pueblo.',
    ogg: 'piano-town-01.ogg',
    wav: 'piano-town-01.wav',
    durationSec: 267.91,
  },
  route: {
    id: 'route',
    title: 'Sendero de la Noche',
    seed: 'piano-night-03',
    bpm: 78,
    key: 'Fa mayor',
    description: 'Tema sereno para la ruta.',
    ogg: 'piano-night-03.ogg',
    wav: 'piano-night-03.wav',
    durationSec: 295.38,
  },
  forest: {
    id: 'forest',
    title: 'Susurros del Musgo',
    seed: 'piano-night-01',
    bpm: 76,
    key: 'Re menor',
    description: 'Tema místico para el bosque.',
    ogg: 'piano-night-01.ogg',
    wav: 'piano-night-01.wav',
    durationSec: 303.16,
  },
  lake: {
    id: 'lake',
    title: 'Aguas de Cristal',
    seed: 'chill-town-04',
    bpm: 92,
    key: 'Re mayor',
    description: 'Tema luminoso para el lago.',
    ogg: 'chill-town-04.ogg',
    wav: 'chill-town-04.wav',
    durationSec: 250.43,
  },
};

/** Ruta por defecto del catálogo local, relativa a la raíz del repo del juego. */
export const MUSIC_SOURCE_RELATIVE = '../music/out/v2/piano';
