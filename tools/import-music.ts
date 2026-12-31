import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MUSIC_SOURCE_RELATIVE, MUSIC_TRACKS, type MusicId } from '@game/shared';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..');
const OUT_DIR = resolve(repoRoot, 'apps/client/public/audio');

const args = process.argv.slice(2);
const withWav = args.includes('--wav');
const sourceArg = args.find((arg) => arg.startsWith('--source='));
const sourceDir = sourceArg
  ? resolve(process.cwd(), sourceArg.slice('--source='.length))
  : resolve(repoRoot, MUSIC_SOURCE_RELATIVE);

if (!existsSync(sourceDir)) {
  console.error(`No existe el directorio de música: ${sourceDir}`);
  console.error(
    'Usa --source=/ruta/a/music/out/v2/piano o edita MUSIC_SOURCE_RELATIVE en packages/shared/src/content/music.ts',
  );
  process.exit(1);
}

const displaySource = relative(repoRoot, sourceDir) || '.';

mkdirSync(OUT_DIR, { recursive: true });

const manifest: {
  sourceDir: string;
  importedAt: string;
  withWav: boolean;
  tracks: Array<{
    id: MusicId;
    title: string;
    seed: string;
    bpm: number;
    key: string;
    durationSec: number;
    ogg: string;
    wav: string | null;
  }>;
} = {
  sourceDir: displaySource,
  importedAt: new Date().toISOString(),
  withWav,
  tracks: [],
};

for (const track of Object.values(MUSIC_TRACKS)) {
  const trackDir = resolve(sourceDir, track.seed);
  const oggSource = resolve(trackDir, track.ogg);
  if (!existsSync(oggSource)) {
    console.error(`Falta ${oggSource}; no se importa "${track.title}".`);
    process.exitCode = 1;
    continue;
  }
  copyFileSync(oggSource, resolve(OUT_DIR, track.ogg));
  const oggKb = (statSync(oggSource).size / 1024).toFixed(0);

  let wavName: string | null = null;
  const wavSource = resolve(trackDir, track.wav);
  if (withWav) {
    if (existsSync(wavSource)) {
      copyFileSync(wavSource, resolve(OUT_DIR, track.wav));
      wavName = track.wav;
      console.log(`  ✓ ${track.wav} (${(statSync(wavSource).size / 1024 / 1024).toFixed(1)} MB) [respaldo WAV]`);
    } else {
      console.warn(`  ! No se encontró ${wavSource}`);
    }
  }

  manifest.tracks.push({
    id: track.id,
    title: track.title,
    seed: track.seed,
    bpm: track.bpm,
    key: track.key,
    durationSec: track.durationSec,
    ogg: track.ogg,
    wav: wavName,
  });
  console.log(`  ✓ ${track.ogg} (${oggKb} KB) → ${track.title}`);
}

writeFileSync(resolve(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Audio importado en ${OUT_DIR}${withWav ? ' (con respaldo WAV)' : ' (sólo OGG)'}.`);
