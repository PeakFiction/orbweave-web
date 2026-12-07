import { createApp } from '../lib/app.mjs';
import { createBlobStore } from '../lib/store.mjs';

/* The storage client takes its access token from the environment of the CURRENT invocation, and that token expires after a while.
   So the store (and the app around it, which keeps no state) is built for every request. Keeping it between requests worked at first and
   then failed with "Token expired" once a warm function instance outlived the token. */
export default async (req, context) => {
  try {
    const app = createApp({ store: await createBlobStore('orbweave') });
    return await app.handle(req, { ip: (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || '' });
  } catch (e) {
    /* anything that escapes the app (for example the storage client failing to start) still answers with JSON and lands in the function log */
    console.error('api startup/escape error', e && e.stack || e);
    return new Response(JSON.stringify({ error: 'Something went wrong on the server.', ref: 'startup' }), { status: 500, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  }
};
export const config = { path: '/api/*' };
