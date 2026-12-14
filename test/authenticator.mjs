/* A software passkey for the tests: makes real WebAuthn registration and assertion responses (ES256, RS256 or Ed25519, "none" attestation). */
import { generateKeyPairSync, createHash, createSign, sign as cryptoSign, randomBytes } from 'node:crypto';

const b64u = b => Buffer.from(b).toString('base64url'), unb64u = s => Buffer.from(s, 'base64url');
const sha256 = b => createHash('sha256').update(b).digest();

/* tiny CBOR writer for the shapes WebAuthn needs */
function head(major, n) {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 256) return Buffer.from([(major << 5) | 24, n]);
  if (n < 65536) return Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
  const b = Buffer.alloc(5); b[0] = (major << 5) | 26; b.writeUInt32BE(n, 1); return b;
}
function cbor(v) {
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error('cbor: unsupported');
}

export class Authenticator {
  constructor({ alg = 'es256', rpId = 't.example', origin = 'https://t.example', uv = true } = {}) {
    this.alg = alg; this.rpId = rpId; this.origin = origin; this.uv = uv; this.credId = randomBytes(32); this.count = 0;
    if (alg === 'es256') ({ publicKey: this.pub, privateKey: this.priv } = generateKeyPairSync('ec', { namedCurve: 'P-256' }));
    else if (alg === 'rs256') ({ publicKey: this.pub, privateKey: this.priv } = generateKeyPairSync('rsa', { modulusLength: 2048 }));
    else ({ publicKey: this.pub, privateKey: this.priv } = generateKeyPairSync('ed25519'));
  }
  get id() { return b64u(this.credId); }
  cose() {
    const j = this.pub.export({ format: 'jwk' });
    if (this.alg === 'es256') return cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, unb64u(j.x)], [-3, unb64u(j.y)]]));
    if (this.alg === 'rs256') return cbor(new Map([[1, 3], [3, -257], [-1, unb64u(j.n)], [-2, unb64u(j.e)]]));
    return cbor(new Map([[1, 1], [3, -8], [-1, 6], [-2, unb64u(j.x)]]));
  }
  authData({ attested, flags = 0x01 | (this.uv ? 4 : 0), rpId = this.rpId }) {
    const cnt = Buffer.alloc(4); cnt.writeUInt32BE(this.count);
    const f = flags | (attested ? 0x40 : 0);
    const head37 = Buffer.concat([sha256(Buffer.from(rpId)), Buffer.from([f]), cnt]);
    if (!attested) return head37;
    const len = Buffer.alloc(2); len.writeUInt16BE(this.credId.length);
    return Buffer.concat([head37, Buffer.alloc(16), len, this.credId, this.cose()]);
  }
  /* options: what /passkey/register/begin returned. tweak: { origin, rpId, type, challenge, flags } to build bad responses */
  create(options, tweak = {}) {
    const cd = Buffer.from(JSON.stringify({ type: tweak.type || 'webauthn.create', challenge: tweak.challenge || options.challenge, origin: tweak.origin || this.origin, crossOrigin: false }));
    const ad = this.authData({ attested: true, rpId: tweak.rpId, flags: tweak.flags });
    const att = cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]));
    return { id: this.id, response: { clientDataJSON: b64u(cd), attestationObject: b64u(att) }, transports: ['internal'] };
  }
  get(options, tweak = {}) {
    if (tweak.bump !== false) this.count++;
    const cd = Buffer.from(JSON.stringify({ type: tweak.type || 'webauthn.get', challenge: tweak.challenge || options.challenge, origin: tweak.origin || this.origin, crossOrigin: false }));
    const ad = this.authData({ attested: false, rpId: tweak.rpId, flags: tweak.flags });
    const data = Buffer.concat([ad, sha256(cd)]);
    let sig;
    if (this.alg === 'es256') sig = cryptoSign('sha256', data, { key: this.priv, dsaEncoding: 'der' });
    else if (this.alg === 'rs256') sig = cryptoSign('sha256', data, this.priv);
    else sig = cryptoSign(null, data, this.priv);
    return { id: this.id, response: { clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(tweak.badSig ? Buffer.from(sig).reverse() : sig) } };
  }
}
