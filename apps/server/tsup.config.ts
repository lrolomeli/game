import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // Conserva el prefijo `node:` (tsup lo quita por defecto y `sqlite` dejaría de ser builtin).
  removeNodeProtocol: false,
  noExternal: ['@game/shared'],
});
