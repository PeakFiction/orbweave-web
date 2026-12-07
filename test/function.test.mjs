/* The Netlify function re-reads its storage credentials on every request (they expire). Tested with the real @netlify/blobs client against its local server:
   the server accepts one token; the environment's token is swapped between requests. */
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
process.env.SESSION_SECRET = 'y'.repeat(40); process.env.SETUP_KEY = 'setup-key-0123456789';
const { BlobsServer } = await import('@netlify/blobs/server');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orb-fn-'));
const server = new BlobsServer({ directory: dir, token: 'good-token' }); const { port } = await server.start();
const ctx = token => Buffer.from(JSON.stringify({ siteID: 'site', token, edgeURL: 'http://localhost:' + port, uncachedEdgeURL: 'http://localhost:' + port })).toString('base64');
const { default: handler } = await import('../netlify/functions/api.mjs');
const call = () => handler(new Request('https://t.example/api/session'), { ip: '1.1.1.1' });
const quiet = console.error; console.error = () => {};
try {
  globalThis.netlifyBlobsContext = ctx('good-token'); assert.equal((await call()).status, 200);
  globalThis.netlifyBlobsContext = ctx('expired-token'); const bad = await call(); assert.equal(bad.status, 500);   // a cached store would still have the good token and answer 200
  globalThis.netlifyBlobsContext = ctx('good-token'); assert.equal((await call()).status, 200);
  console.log('ok function: storage credentials are re-read on every request'); console.log('function: 1 passed');
} finally { console.error = quiet; await server.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
