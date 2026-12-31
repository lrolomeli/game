import { createReadStream, existsSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.map': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Sirve el cliente compilado (Vite dist) en producción. En desarrollo el cliente
 * se sirve con Vite y este handler devuelve 404 para rutas que no sean /api.
 */
export function createStaticHandler(rootDir: string | null) {
  const root = rootDir && existsSync(rootDir) ? resolve(rootDir) : null;
  const indexFile = root ? join(root, 'index.html') : null;
  const hasBuild = Boolean(root && indexFile && existsSync(indexFile));

  return (req: IncomingMessage, res: ServerResponse): boolean => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    if (!hasBuild || !root || !indexFile) return false;

    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    } catch {
      res.writeHead(400).end('Bad request');
      return true;
    }

    let relative = normalize(pathname).replace(/^([/\\])+/, '');
    if (relative === '' || relative === '.') relative = 'index.html';
    let filePath = resolve(root, relative);

    // Bloquea path traversal fuera del directorio del cliente.
    if (filePath !== root && !filePath.startsWith(root + sep)) {
      res.writeHead(403).end('Forbidden');
      return true;
    }

    if (!existsSync(filePath) || !statSync(filePath).isFile()) {
      // Fallback SPA para rutas sin extensión.
      if (extname(pathname) === '') filePath = indexFile;
      else return false;
    }

    const stat = statSync(filePath);
    const ext = extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] ?? 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    createReadStream(filePath).pipe(res);
    return true;
  };
}
