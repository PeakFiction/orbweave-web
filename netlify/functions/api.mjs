import { createApp } from '../lib/app.mjs';
import { createBlobStore } from '../lib/store.mjs';

let app;
export default async (req, context) => {
  app ??= createApp({ store: await createBlobStore('orbweave') });
  return app.handle(req, { ip: (context && context.ip) || req.headers.get('x-nf-client-connection-ip') || '' });
};
export const config = { path: '/api/*' };
