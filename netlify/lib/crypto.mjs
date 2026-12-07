import { scrypt as _scrypt, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt = promisify(_scrypt);

const PARAMS = { N: 16384, r: 8, p: 1, len: 64 };   // scrypt, ~16 MB, a few tens of ms
const b64u = b => Buffer.from(b).toString('base64url');
const unb64u = s => Buffer.from(String(s), 'base64url');

export async function hashPassword(pw, params = PARAMS) {
  const salt = randomBytes(16);
  const h = await scrypt(pw, salt, params.len, { N: params.N, r: params.r, p: params.p, maxmem: 128 * 1024 * 1024 });
  return { s: b64u(salt), h: b64u(h), n: params.N, r: params.r, p: params.p, l: params.len };
}
export async function verifyPassword(pw, rec) {
  if (!rec || !rec.s || !rec.h) return false;
  try {
    const h = await scrypt(String(pw), unb64u(rec.s), rec.l || PARAMS.len, { N: rec.n, r: rec.r, p: rec.p, maxmem: 128 * 1024 * 1024 });
    const want = unb64u(rec.h);
    return h.length === want.length && timingSafeEqual(h, want);
  } catch (_) { return false; }
}
let _dummy; export async function dummyVerify(pw) { _dummy = _dummy || await hashPassword('x-dummy-password'); await verifyPassword(pw, _dummy); return false; }

export const randomId = (bytes = 9) => randomBytes(bytes).toString('base64url');
export function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
/* signed token: base64url(json).base64url(hmac) */
export function signToken(payload, secret) {
  const body = b64u(JSON.stringify(payload));
  return body + '.' + b64u(createHmac('sha256', secret).update(body).digest());
}
export function verifyToken(token, secret) {
  if (typeof token !== 'string') return null;
  const i = token.indexOf('.'); if (i < 1) return null;
  const body = token.slice(0, i), sig = token.slice(i + 1);
  const want = b64u(createHmac('sha256', secret).update(body).digest());
  if (!safeEqual(sig, want)) return null;
  try { return JSON.parse(unb64u(body).toString('utf8')); } catch (_) { return null; }
}
