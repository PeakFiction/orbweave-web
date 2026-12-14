/* Passkeys and security keys (WebAuthn), verified on the server with nothing but node:crypto.
   What it checks, following the WebAuthn Level 2 steps for "none" attestation:
     registration:   clientData type, challenge, origin; authenticator data: RP ID hash, user-present flag, attested credential data;
                     the credential's public key is kept (ES256, RS256 or EdDSA)
     authentication: clientData type, challenge, origin; RP ID hash, user-present flag; the signature over authData + hash(clientData);
                     the signature counter must not go backwards
   Attestation statements are not checked (we ask for "none"): a passkey here is a second factor, not a hardware certificate. */
import { createHash, createPublicKey, verify as cryptoVerify, randomBytes, timingSafeEqual } from 'node:crypto';

export const b64u = b => Buffer.from(b).toString('base64url');
export const unb64u = s => Buffer.from(String(s ?? ''), 'base64url');
const sha256 = b => createHash('sha256').update(b).digest();
const same = (a, b) => a.length === b.length && timingSafeEqual(a, b);

export class WebAuthnError extends Error {}
const bad = m => { throw new WebAuthnError(m); };

/* ---- a small CBOR reader: what authenticators send (maps, arrays, byte and text strings, integers, booleans, null) ---- */
export function cborDecode(buf, start = 0) {
  let i = start;
  const need = n => { if (i + n > buf.length) bad('The passkey data was cut short.'); };
  const uint = (info) => {
    if (info < 24) return info;
    if (info === 24) { need(1); return buf[i++]; }
    if (info === 25) { need(2); const v = buf.readUInt16BE(i); i += 2; return v; }
    if (info === 26) { need(4); const v = buf.readUInt32BE(i); i += 4; return v; }
    if (info === 27) { need(8); const v = Number(buf.readBigUInt64BE(i)); i += 8; return v; }
    return bad('The passkey data uses a form that is not supported.');
  };
  const item = (depth) => {
    if (depth > 8) bad('The passkey data is nested too deeply.');
    need(1); const ib = buf[i++], major = ib >> 5, info = ib & 31;
    if (major === 0) return uint(info);
    if (major === 1) return -1 - uint(info);
    if (major === 2 || major === 3) { const n = uint(info); need(n); const s = buf.subarray(i, i + n); i += n; return major === 2 ? Buffer.from(s) : s.toString('utf8'); }
    if (major === 4) { const n = uint(info); if (n > 64) bad('The passkey data is too large.'); const a = []; for (let k = 0; k < n; k++) a.push(item(depth + 1)); return a; }
    if (major === 5) { const n = uint(info); if (n > 64) bad('The passkey data is too large.'); const m = new Map(); for (let k = 0; k < n; k++) { const key = item(depth + 1); m.set(key, item(depth + 1)); } return m; }
    if (major === 6) { uint(info); return item(depth + 1); }
    if (major === 7) { if (info === 20) return false; if (info === 21) return true; if (info === 22 || info === 23) return null; }
    return bad('The passkey data uses a form that is not supported.');
  };
  const value = item(0);
  return { value, end: i };
}

/* ---- authenticator data ---- */
export function parseAuthData(buf) {
  if (buf.length < 37) bad('The authenticator data is too short.');
  const out = { rpIdHash: buf.subarray(0, 32), flags: buf[32], signCount: buf.readUInt32BE(33), up: !!(buf[32] & 1), uv: !!(buf[32] & 4) };
  if (buf[32] & 0x40) {
    if (buf.length < 55) bad('The authenticator data is too short.');
    const idLen = buf.readUInt16BE(53); if (idLen < 1 || idLen > 1023 || buf.length < 55 + idLen) bad('The credential id is not valid.');
    out.credId = Buffer.from(buf.subarray(55, 55 + idLen));
    const { value, end } = cborDecode(buf, 55 + idLen); out.cose = value; out.coseEnd = end;
  }
  return out;
}

/* ---- COSE public key to a node:crypto key ---- */
export function coseToKey(cose) {
  if (!(cose instanceof Map)) bad('The public key is not valid.');
  const kty = cose.get(1), alg = cose.get(3);
  try {
    if (kty === 2 && alg === -7 && cose.get(-1) === 1) {
      const x = cose.get(-2), y = cose.get(-3); if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y) || x.length !== 32 || y.length !== 32) bad('The public key is not valid.');
      return { alg: -7, jwk: { kty: 'EC', crv: 'P-256', x: b64u(x), y: b64u(y) } };
    }
    if (kty === 3 && alg === -257) {
      const n = cose.get(-1), e = cose.get(-2); if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e) || n.length < 256) bad('The public key is not valid.');
      return { alg: -257, jwk: { kty: 'RSA', n: b64u(n), e: b64u(e) } };
    }
    if (kty === 1 && alg === -8 && cose.get(-1) === 6) {
      const x = cose.get(-2); if (!Buffer.isBuffer(x) || x.length !== 32) bad('The public key is not valid.');
      return { alg: -8, jwk: { kty: 'OKP', crv: 'Ed25519', x: b64u(x) } };
    }
  } catch (e) { if (e instanceof WebAuthnError) throw e; }
  return bad('This passkey uses a signature type that is not supported.');
}

function parseClientData(json, type, expectedChallenge, origins) {
  let cd; try { cd = JSON.parse(Buffer.from(json).toString('utf8')); } catch (_) { bad('The browser data is not valid.'); }
  if (!cd || cd.type !== type) bad('That response was not meant for this step.');
  if (cd.crossOrigin === true) bad('The passkey was used from another site.');
  if (typeof cd.challenge !== 'string' || !same(Buffer.from(cd.challenge), Buffer.from(String(expectedChallenge)))) bad('That response is for a different request. Try again.');
  if (!origins.includes(cd.origin)) bad('The passkey was made for a different address (' + String(cd.origin).slice(0, 80) + ').');
  return cd;
}

export const newChallenge = () => b64u(randomBytes(32));

/* registration: credential is { id, response: { clientDataJSON, attestationObject } }, all base64url strings */
export function verifyRegistration({ credential, challenge, origins, rpId }) {
  const r = credential && credential.response; if (!r || !r.clientDataJSON || !r.attestationObject) bad('The passkey response is incomplete.');
  const clientJSON = unb64u(r.clientDataJSON);
  parseClientData(clientJSON, 'webauthn.create', challenge, origins);
  const att = cborDecode(unb64u(r.attestationObject)).value; if (!(att instanceof Map)) bad('The attestation is not valid.');
  const authData = att.get('authData'); if (!Buffer.isBuffer(authData)) bad('The attestation is not valid.');
  const ad = parseAuthData(authData);
  if (!same(ad.rpIdHash, sha256(Buffer.from(rpId)))) bad('The passkey was made for a different site.');
  if (!ad.up) bad('The passkey was not confirmed by touch or by your device.');
  if (!ad.credId || !ad.cose) bad('The passkey did not include a credential.');
  const id = b64u(ad.credId); if (credential.id && credential.id !== id) bad('The credential id does not match.');
  const key = coseToKey(ad.cose);
  return { id, alg: key.alg, jwk: key.jwk, signCount: ad.signCount, uv: ad.uv, transports: Array.isArray(credential.transports) ? credential.transports.filter(t => typeof t === 'string').slice(0, 6) : [] };
}

/* authentication: credential is { id, response: { clientDataJSON, authenticatorData, signature } }; stored = { jwk, alg, signCount } */
export function verifyAssertion({ credential, challenge, origins, rpId, stored }) {
  const r = credential && credential.response; if (!r || !r.clientDataJSON || !r.authenticatorData || !r.signature) bad('The passkey response is incomplete.');
  const clientJSON = unb64u(r.clientDataJSON);
  parseClientData(clientJSON, 'webauthn.get', challenge, origins);
  const authData = unb64u(r.authenticatorData); const ad = parseAuthData(authData);
  if (!same(ad.rpIdHash, sha256(Buffer.from(rpId)))) bad('The passkey was made for a different site.');
  if (!ad.up) bad('The passkey was not confirmed by touch or by your device.');
  const data = Buffer.concat([authData, sha256(clientJSON)]);
  const key = createPublicKey({ key: stored.jwk, format: 'jwk' }); const sig = unb64u(r.signature); let ok = false;
  try {
    if (stored.alg === -7) ok = cryptoVerify('sha256', data, { key, dsaEncoding: 'der' }, sig);
    else if (stored.alg === -257) ok = cryptoVerify('sha256', data, key, sig);
    else if (stored.alg === -8) ok = cryptoVerify(null, data, key, sig);
  } catch (_) { ok = false; }
  if (!ok) bad('The passkey signature is not valid.');
  if ((ad.signCount || stored.signCount) && ad.signCount <= (stored.signCount || 0)) bad('This passkey looks copied (its counter went backwards). It was refused.');
  return { signCount: ad.signCount, uv: ad.uv };
}
