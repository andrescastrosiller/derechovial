// Un solo servidor para todo:
//   /          la web app (archivos estáticos de STATIC_DIR)
//   /api/chat  chat con Claude y el Reglamento completo
//   /mcp       conector MCP para Claude, OpenAI, Meta Muse y otros (Streamable HTTP, sin estado)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { crearServidor } from './server.js';
import { manejarChat } from './chat.js';

const PORT = Number(process.env.PORT ?? 3000);
// La app Android (Capacitor) carga desde https://localhost (http://localhost en pruebas locales):
// el chat le permite esos orígenes. ORIGENES_EXTRA="https://a.com,https://b.com" agrega otros.
const ORIGENES_APP = new Set(['https://localhost', 'http://localhost', 'capacitor://localhost',
  ...(process.env.ORIGENES_EXTRA ?? '').split(',').map(s => s.trim()).filter(Boolean)]);
const STATIC_DIR = resolve(process.env.STATIC_DIR ?? 'public');
const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon',
};

async function estatico(pathname: string) {
  const ruta = normalize(join(STATIC_DIR, decodeURIComponent(pathname)));
  if (!ruta.startsWith(STATIC_DIR)) return null;
  for (const intento of [ruta, join(ruta, 'index.html'), join(STATIC_DIR, 'index.html')]) {
    try { return { cuerpo: await readFile(intento), tipo: TIPOS[extname(intento)] ?? 'application/octet-stream', archivo: intento }; } catch { /* siguiente */ }
  }
  return null;
}

export const servidor = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');

  if (url.pathname === '/salud') { res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}'); return; }

  if (url.pathname === '/api/chat') {
    const origen = req.headers.origin;
    if (origen && ORIGENES_APP.has(origen)) {
      res.setHeader('access-control-allow-origin', origen);
      res.setHeader('vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' }).end();
      return;
    }
    if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }).end(); return; }
    await manejarChat(req, res); return;
  }

  if (url.pathname === '/mcp') {
    if (req.method !== 'POST') {
      res.writeHead(405, { allow: 'POST' }).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Usa POST' }, id: null }));
      return;
    }
    const server = crearServidor();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    try { await server.connect(transport); await transport.handleRequest(req, res); }
    catch (err) {
      console.error(err);
      if (!res.headersSent) res.writeHead(500).end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'Error interno' }, id: null }));
    }
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  const f = await estatico(url.pathname);
  if (!f) { res.writeHead(404).end('No encontrado'); return; }
  const cache = f.archivo.includes(`${'/'}assets${'/'}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
  res.writeHead(200, { 'content-type': f.tipo, 'cache-control': cache }).end(req.method === 'HEAD' ? undefined : f.cuerpo);
});

if (process.env.NO_LISTEN !== '1') {
  servidor.listen(PORT, () => console.log(`Servidor en http://localhost:${PORT} (app en /, chat en /api/chat, MCP en /mcp)`));
}
