/* Local server for testing: serves public/ and runs the same API code with an in-memory store.
   Not used in production (Netlify serves public/ and runs netlify/functions/api.mjs).
   node test/dev-server.mjs [port]   then open http://localhost:<port>   Data is lost when it stops. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../netlify/lib/app.mjs';
import { createMemoryStore } from '../netlify/lib/store.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
export function startDev({ port = 0, secret = 's'.repeat(40), setupKey = 'local-setup-key-123456', store = createMemoryStore(), mailer, twofa = true } = {}) {
  const app = createApp({ store, secret, setupKey, mailer, twofa });   // tests run in strict mode unless told otherwise; `npm run local` follows REQUIRE_2FA   // mailer undefined: from the environment; null: manual mode (Owner outbox); or an object with send()
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const r = await app.handle(new Request('http://' + req.headers.host + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), { ip: req.socket.remoteAddress });
      const h = {}; r.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; }); const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : []; if (sc.length) h['set-cookie'] = sc; res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer())); return;
    }
    let p = path.normalize(path.join(root, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r({ server, port: server.address().port, setupKey, secret, close: () => new Promise(c => server.close(c)) })));
}
if (process.argv[1] && process.argv[1].endsWith('dev-server.mjs')) {
  const s = await startDev({ port: +process.argv[2] || 8888, twofa: !['off', '0', 'false', 'no'].includes(String(process.env.REQUIRE_2FA || '').toLowerCase()) });
  console.log(`http://localhost:${s.port}   setup key: ${s.setupKey}`);
}
