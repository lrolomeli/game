import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mulberry32, validateContent } from '@game/shared';
import { createGameServer } from './game-server';

const here = dirname(fileURLToPath(import.meta.url));
// Carga `.env` de la raíz del repo sin pisar variables ya definidas en el entorno.
const envPath = [resolve(here, '../../../.env'), resolve(process.cwd(), '.env')].find((candidate) => existsSync(candidate));
if (envPath) process.loadEnvFile(envPath);
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';
const dbPath = process.env.DB_PATH ?? resolve(process.cwd(), 'data/game.sqlite');
const builtClient = resolve(here, '../../client/dist');
const clientDist = existsSync(resolve(builtClient, 'index.html')) ? builtClient : null;

// GAME_RNG=zero o GAME_RNG=<semilla> permiten tiradas reproducibles en pruebas manuales/E2E.
let rng: (() => number) | undefined;
if (process.env.GAME_RNG === 'zero') rng = () => 0;
else if (process.env.GAME_RNG && Number.isFinite(Number(process.env.GAME_RNG))) rng = mulberry32(Number(process.env.GAME_RNG));

// Falla rápido si el contenido (mapas, especies, habilidades, misiones…) es incoherente.
const contentErrors = validateContent();
if (contentErrors.length > 0) {
  console.error('[server] El contenido del juego no es válido:');
  for (const error of contentErrors) console.error(`  - ${error}`);
  process.exit(1);
}

const handle = await createGameServer({
  port,
  host,
  dbPath,
  clientDist,
  ...(rng ? { rng } : {}),
  log: (line) => console.log(`[server] ${line}`),
});

console.log(`[server] Vínculo de Raíz escuchando en http://localhost:${handle.port}`);
console.log(`[server] WebSocket: ws://localhost:${handle.port}/ws`);
console.log(`[server] SQLite: ${dbPath}`);
if (clientDist) {
  console.log(`[server] Cliente compilado servido desde ${clientDist}`);
} else {
  console.log('[server] Cliente no compilado: en desarrollo abre Vite (npm run dev) o ejecuta npm run build.');
}

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[server] ${signal} recibido, cerrando...`);
  await handle.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
