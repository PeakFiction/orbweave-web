import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import zlib from 'node:zlib';
const require = createRequire(import.meta.url);
await import('../public/web/orbfile.js');
const OrbFile = globalThis.OrbFile;
const desk = require('./fixtures/desktop-orbfile.cjs');
let n = 0; const ok = (name) => { n++; console.log('ok', name); };
const norm = v => JSON.parse(JSON.stringify(v));

const model = {
  app: 'orbweave', v: 1, savedAt: new Date().toISOString(),
  types: [{ id: 't1', name: 'Person', color: '#aabbcc', shape: 'circle', fields: [] }],
  relations: [{ id: 'r1', name: 'works with', sym: true, flow: false }],
  lenses: [], choices: {}, ea: { on: true, map: { t1: 'BusinessActor' } },
  entries: [
    { id: 'e1', name: 'Maya — “quoted” 日本語 😀', x: -12.5, y: 300, imp: 0, links: [{ to: 'e2', rel: 'r1', note: 'a\nb' }], tags: ['x', 'y'], flag: true, nothing: null, big: 9007199254740991, neg: -9007199254740991, tiny: 1e-9, huge: 1.5e300 },
    { id: 'e2', name: 'Lee', x: 0, y: 0, imp: 3, links: [], tags: [], skipped: undefined },
  ],
  stakeholders: [{ id: 's1', name: 'CIO' }], views: [],
};

const bytes = await OrbFile.encode(model);
assert.ok(bytes instanceof Uint8Array); ok('encode returns bytes');

const info = desk.peek(Buffer.from(bytes));
assert.equal(info.version, 1); assert.equal(info.encrypted, false); ok('desktop reader accepts the header, length and checksum');

const back = desk.decode(Buffer.from(bytes));
assert.deepEqual(norm(back.model), norm(model)); assert.deepEqual(back.images, []); assert.ok(back.savedAt > 0); ok('desktop reader gets the same model back (unicode, floats, negatives, nested, null)');

const sig = Buffer.from(bytes.subarray(0, 8)); assert.deepEqual([...sig], [0x89, 0x4f, 0x52, 0x42, 0x57, 0x0d, 0x0a, 0x1a]); ok('signature');

const bad = Uint8Array.from(bytes); bad[30] ^= 0xff;
assert.throws(() => desk.peek(Buffer.from(bad)), /checksum|damaged/); ok('a damaged copy is refused by the checksum');

// the desktop writer and this writer produce the same decoded content for the same model
const viaDesk = desk.decode(desk.encode({ model: norm(model), images: [] }));
assert.deepEqual(norm(viaDesk.model), norm(back.model)); ok('same content as the desktop writer');

// large workspace near the 4.5 MB limit
const many = { app: 'orbweave', v: 1, types: [], relations: [], lenses: [], entries: Array.from({ length: 12000 }, (_, i) => ({ id: 'id' + i, name: 'Entry ' + i, desc: 'x'.repeat(250) + i, x: i % 900, y: Math.floor(i / 9), links: [], tags: ['t' + (i % 7)] })) };
const t0 = Date.now(); const big = await OrbFile.encode(many); const ms = Date.now() - t0;
assert.equal(desk.decode(Buffer.from(big)).model.entries.length, 12000); assert.ok(ms < 5000, 'took ' + ms + ' ms'); ok('12,000 entries encode in ' + ms + ' ms and open in the desktop reader');

assert.equal(zlib.inflateSync(Buffer.from(bytes.subarray(16, bytes.length - 4))).length > 50, true); ok('body is zlib data');

/* ---- reading ---- */
const rt = await OrbFile.decode(bytes);
assert.deepEqual(norm(rt.model), norm(model)); assert.equal(rt.imageCount, 0); ok('decode reads back what encode wrote');

const fromDesk = desk.encode({ model: norm(model), images: [{ name: 'a.png', mime: 'image/png', data: new Uint8Array([1, 2, 3]) }] });
const d1 = await OrbFile.decode(new Uint8Array(fromDesk)); assert.deepEqual(norm(d1.model), norm(model)); assert.equal(d1.imageCount, 1); ok('reads a file written by the desktop app (and counts its pictures)');

const prot = desk.encode({ model: norm(model), images: [] }, { protection: desk.makeProtection('secret pw') });
await assert.rejects(() => OrbFile.decode(new Uint8Array(prot)), e => e.code === 'password' && /desktop app/.test(e.message)); ok('a password-protected file is refused with a clear message');

await assert.rejects(() => OrbFile.decode(new TextEncoder().encode('hello, this is plain text and not a file')), e => e.code === 'notorb'); ok('not an Orbweave file');
await assert.rejects(() => OrbFile.decode(bytes.subarray(0, bytes.length - 9)), e => e.code === 'corrupt'); ok('a truncated file is refused');
const flip = Uint8Array.from(bytes); flip[40] ^= 1; await assert.rejects(() => OrbFile.decode(flip), e => e.code === 'corrupt' && /checksum/.test(e.message)); ok('a changed byte is caught by the checksum');
const newer = Uint8Array.from(bytes); newer[8] = 2; await assert.rejects(() => OrbFile.decode(newer), e => e.code === 'newer'); ok('a newer format version is refused');
// valid container, wrong content
const bogus = await OrbFile.encode({}); const asObj = await OrbFile.decode(bogus); assert.deepEqual(asObj.model, {}); ok('an empty model reads as an empty model');
// hostile keys never reach Object.prototype
const evil = await OrbFile.encode(JSON.parse('{"__proto__":{"polluted":1},"entries":[]}')); await OrbFile.decode(evil); assert.equal({}.polluted, undefined); ok('prototype keys are dropped');
// deep nesting is refused, not crashed on
let deep = {}; let cur = deep; for (let i = 0; i < 80; i++) { cur.a = {}; cur = cur.a; }
await assert.rejects(() => OrbFile.encode(deep), /nested too deeply/); ok('over-deep data is refused when writing');
// the big one both ways
const bigBack = await OrbFile.decode(big); assert.equal(bigBack.model.entries.length, 12000); assert.equal(bigBack.model.entries[11999].name, 'Entry 11999'); ok('12,000 entries decode');
console.log('orbfile: ' + n + ' passed');
