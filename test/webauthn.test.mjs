import test from 'node:test';
import assert from 'node:assert/strict';
import { Authenticator } from './authenticator.mjs';
import { verifyRegistration, verifyAssertion, cborDecode, newChallenge, WebAuthnError } from '../netlify/lib/webauthn.mjs';

const RP = 't.example', ORIGINS = ['https://t.example'];
const reg = (a, ch, tweak, rpId = RP) => verifyRegistration({ credential: a.create({ challenge: ch }, tweak), challenge: ch, origins: ORIGINS, rpId });
const asrt = (a, ch, stored, tweak, rpId = RP) => verifyAssertion({ credential: a.get({ challenge: ch }, tweak), challenge: ch, origins: ORIGINS, rpId, stored });
const throwsWA = (fn, re) => assert.throws(fn, e => e instanceof WebAuthnError && (!re || re.test(e.message)));

for (const alg of ['es256', 'rs256', 'ed25519']) {
  test(`register and sign in with ${alg}`, () => {
    const a = new Authenticator({ alg }); const ch = newChallenge();
    const r = reg(a, ch); assert.equal(r.id, a.id); assert.equal(r.signCount, 0);
    const stored = { jwk: r.jwk, alg: r.alg, signCount: 0 };
    const s1 = asrt(a, newChallenge(), stored); assert.equal(s1.signCount, 1);
    const s2 = asrt(a, newChallenge(), { ...stored, signCount: 1 }); assert.equal(s2.signCount, 2);
  });
}

test('registration refuses a wrong challenge, origin, type, RP and a missing user-present flag', () => {
  const ch = newChallenge();
  throwsWA(() => reg(new Authenticator(), ch, { challenge: newChallenge() }), /different request/);
  throwsWA(() => reg(new Authenticator(), ch, { origin: 'https://evil.example' }), /different address/);
  throwsWA(() => reg(new Authenticator(), ch, { type: 'webauthn.get' }), /not meant for this step/);
  throwsWA(() => reg(new Authenticator(), ch, { rpId: 'evil.example' }), /different site/);
  throwsWA(() => reg(new Authenticator(), ch, { flags: 0 }), /touch|confirmed/);
  throwsWA(() => verifyRegistration({ credential: { id: 'x', response: {} }, challenge: ch, origins: ORIGINS, rpId: RP }), /incomplete/);
});

test('assertion refuses a bad signature, wrong key, wrong challenge, origin, RP and a counter that goes back', () => {
  const a = new Authenticator(); const r = reg(a, newChallenge()); const stored = { jwk: r.jwk, alg: r.alg, signCount: 0 };
  throwsWA(() => asrt(a, newChallenge(), stored, { badSig: true }), /signature/);
  throwsWA(() => asrt(new Authenticator(), newChallenge(), stored), /signature/);
  const ch = newChallenge();
  throwsWA(() => verifyAssertion({ credential: a.get({ challenge: ch }, { challenge: newChallenge() }), challenge: ch, origins: ORIGINS, rpId: RP, stored }), /different request/);
  throwsWA(() => asrt(a, newChallenge(), stored, { origin: 'https://evil.example' }), /different address/);
  throwsWA(() => asrt(a, newChallenge(), stored, { rpId: 'evil.example' }), /different site/);
  throwsWA(() => asrt(a, newChallenge(), stored, { type: 'webauthn.create' }), /not meant/);
  throwsWA(() => asrt(a, newChallenge(), stored, { flags: 0 }), /touch|confirmed/);
  asrt(a, newChallenge(), stored);                                    // count 3 after the failures above: fine against stored 0
  throwsWA(() => asrt(a, newChallenge(), { ...stored, signCount: 50 }), /copied/);
});

test('an authenticator that never counts (always 0) is accepted', () => {
  const a = new Authenticator(); const r = reg(a, newChallenge()); const stored = { jwk: r.jwk, alg: r.alg, signCount: 0 };
  assert.equal(asrt(a, newChallenge(), stored, { bump: false }).signCount, 0);
});

test('cbor reader: integers, strings, bytes, maps, and rejects junk', () => {
  assert.equal(cborDecode(Buffer.from([0x18, 0x64])).value, 100);
  assert.equal(cborDecode(Buffer.from([0x38, 0x63])).value, -100);
  assert.equal(cborDecode(Buffer.from([0x63, 0x61, 0x62, 0x63])).value, 'abc');
  assert.deepEqual([...cborDecode(Buffer.from([0xa1, 0x01, 0x02])).value], [[1, 2]]);
  assert.throws(() => cborDecode(Buffer.from([0x58, 0xff, 0x01])), WebAuthnError);       // byte string longer than the data
  assert.throws(() => cborDecode(Buffer.from([0xfb, 0, 0, 0, 0, 0, 0, 0, 0])), WebAuthnError);   // float: not used by WebAuthn
  assert.throws(() => cborDecode(Buffer.from([0x81, 0x81, 0x81, 0x81, 0x81, 0x81, 0x81, 0x81, 0x81, 0x81, 0x00])), WebAuthnError);  // nested too deep
});
