import { createApp } from '../lib/app.mjs';
import { createBlobStore } from '../lib/store.mjs';

let app;
export default async (req, context) => {
  try {
    app ??= createApp({ store: await createBlobStore('orbweave') });
    return await app.handle(req, { ip: (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || '' });
  } catch (e) {
    /* anything that escapes the app (for example the storage client failing to start) still answers with JSON and lands in the function log */
    console.error('api startup/escape error', e && e.stack || e);
    return new Response(JSON.stringify({ error: 'Something went wrong on the server.', ref: 'startup' }), { status: 500, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  }
};
export const config = { path: '/api/*' };
