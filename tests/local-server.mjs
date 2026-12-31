// For trying the site on this Mac: serves a folder, and runs the real /observe
// code with the inbox kept as files in <folder>/.local-inbox (and the hourly
// counts in <folder>/.local-limits). Use it on a copy of the site, never on
// this repo:  node tests/local-server.mjs <copy of the site> [port]
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { handle } from '../netlify/edge-functions/observe.mjs';
import { handle as show, config } from '../netlify/edge-functions/arrivals.mjs';
import { arrivals } from '../netlify/lib/arrivals.mjs';

const root = path.resolve(process.argv[2] || '.');
const port = Number(process.argv[3]) || 8802;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.xml': 'application/xml' };

function fileStore(dir) {
  const at = key => path.join(dir, ...key.split('/').map(p => p.replace(/[^A-Za-z0-9._-]/g, '_')));
  return () => ({
    async list({ prefix = '' } = {}) {
      const found = [];
      async function walk(d, rel) {
        for (const e of await fs.readdir(d, { withFileTypes: true }).catch(() => [])) {
          const k = rel ? rel + '/' + e.name : e.name;
          if (e.isDirectory()) await walk(path.join(d, e.name), k); else if (k.startsWith(prefix)) found.push({ key: k });
        }
      }
      await walk(dir, ''); return { blobs: found };
    },
    async get(key) { try { return JSON.parse(await fs.readFile(at(key), 'utf8')); } catch { return null; } },
    async setJSON(key, value) { await fs.mkdir(path.dirname(at(key)), { recursive: true }); await fs.writeFile(at(key), JSON.stringify(value, null, 2)); },
  });
}
const inbox = fileStore(path.join(root, '.local-inbox')), limits = fileStore(path.join(root, '.local-limits'));

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/observe' && req.method === 'POST') {
    const chunks = []; for await (const c of req) chunks.push(c);
    const r = await handle(new Request('http://localhost/observe', { method: 'POST', headers: req.headers, body: Buffer.concat(chunks) }), inbox, limits, req.socket.remoteAddress);
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
  }
  let file = path.join(root, decodeURIComponent(url.pathname));
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  try { if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html'); const body = await fs.readFile(file);
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    if (config.path.includes(url.pathname) || /^\/stories\/.*\.md$/.test(url.pathname)) {   // new replies written in, as on the live site
      const r = await show(new Request(url), async () => new Response(body, { headers: { 'content-type': type } }), inbox, open => arrivals(open()));
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(Buffer.from(await r.arrayBuffer())); return;
    }
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body);
  } catch { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found'); }
}).listen(port, () => console.log('AI Record copy at http://localhost:' + port + '/ from ' + root));
