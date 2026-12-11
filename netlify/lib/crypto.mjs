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

/* ---------------- hashing, sealing, one-time codes, TOTP ---------------- */
import { createHash, createCipheriv, createDecipheriv, hkdfSync, randomInt, createHmac as _hmac } from 'node:crypto';
export const sha256hex = s => createHash('sha256').update(String(s)).digest('hex');
export const normEmail = e => String(e ?? '').trim().toLowerCase();
export const validEmail = e => e.length <= 254 && /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e) && !e.includes('..');
export const emailKey = e => sha256hex('email:' + normEmail(e));
export const randomDigits = (n = 6) => Array.from({ length: n }, () => randomInt(0, 10)).join('');

/* AES-256-GCM with a key derived from SESSION_SECRET: used so that stored 2FA secrets are useless without the server secret */
const dataKey = (secret, label) => Buffer.from(hkdfSync('sha256', Buffer.from(String(secret)), Buffer.from('orbweave'), Buffer.from(label), 32));
export function seal(plain, secret, label = 'totp') {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', dataKey(secret, label), iv);
  const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return b64u(Buffer.concat([iv, c.getAuthTag(), ct]));
}
export function open(sealed, secret, label = 'totp') {
  try {
    const b = unb64u(sealed), d = createDecipheriv('aes-256-gcm', dataKey(secret, label), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch (_) { return null; }
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(buf) {
  let bits = 0, val = 0, out = '';
  for (const byte of buf) { val = (val << 8) | byte; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
export function unbase32(s) {
  let bits = 0, val = 0; const out = [];
  for (const ch of String(s).toUpperCase().replace(/[\s=-]/g, '')) { const i = B32.indexOf(ch); if (i < 0) return null; val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
export const newTotpSecret = () => base32(randomBytes(20));
/* RFC 6238 / RFC 4226: HMAC-SHA1, 30 s steps, 6 digits */
export function hotp(secretB32, counter, digits = 6) {
  const key = unbase32(secretB32); const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = _hmac('sha1', key).update(msg).digest(); const o = h[h.length - 1] & 15;
  const bin = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}
/* returns the matching time step (so a code can be refused the second time) or null. Accepts one step either side for clock drift. */
export function checkTotp(secretB32, code, nowMs, lastStep = -1) {
  code = String(code ?? '').replace(/\s/g, ''); if (!/^\d{6}$/.test(code) || !secretB32) return null;
  const step = Math.floor(nowMs / 30000);
  for (const d of [0, -1, 1]) { const s = step + d; if (s > lastStep && safeEqual(hotp(secretB32, s), code)) return s; }
  return null;
}
export const totpUri = (secretB32, account, issuer = 'Orbweave') => `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secretB32}&issuer=${encodeURIComponent(issuer)}`;
const RC = 'abcdefghjkmnpqrstuvwxyz23456789';
export const newRecoveryCode = () => { const a = Array.from({ length: 10 }, () => RC[randomInt(0, RC.length)]).join(''); return a.slice(0, 5) + '-' + a.slice(5); };
export const normRecovery = c => String(c ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
