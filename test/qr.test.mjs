/* The set-up screen draws the authenticator QR code itself (nothing is loaded from the internet).
   This checks the structure of what it draws. That real scanners decode it was checked once with OpenCV's decoder on versions 1 to 10; it is not part of this test. */
import assert from 'node:assert/strict';
await import('../public/web/qr.js'); const Q = globalThis.OrbQR;
assert.ok(Q && Q.build && Q.svg, 'OrbQR is exported');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const uri = 'otpauth://totp/Orbweave:muhammad%40example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Orbweave';

t('the set-up address fits a small code and is deterministic', () => {
  const a = Q.build(uri), b = Q.build(uri);
  assert.ok(a.version >= 3 && a.version <= 7, 'version ' + a.version); assert.equal(a.size, 17 + 4 * a.version);
  assert.deepEqual(a.modules, b.modules);
});
t('three finder patterns, timing lines and the dark module are where the standard puts them', () => {
  const { size, modules: M, version } = Q.build(uri);
  const finder = (x0, y0) => { for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) { const edge = x === 0 || x === 6 || y === 0 || y === 6, core = x >= 2 && x <= 4 && y >= 2 && y <= 4; assert.equal(M[y0 + y][x0 + x], edge || core, `finder ${x0},${y0} at ${x},${y}`); } };
  finder(0, 0); finder(size - 7, 0); finder(0, size - 7);
  for (let i = 8; i < size - 8; i++) { assert.equal(M[6][i], i % 2 === 0); assert.equal(M[i][6], i % 2 === 0); }
  assert.equal(M[size - 8][8], true, 'dark module');
});
t('format information is a valid BCH codeword in both places and the two copies agree', () => {
  const { size, modules: M } = Q.build(uri);
  const pos1 = [...Array(6).keys()].map(i => [8, i]).concat([[8, 7], [8, 8], [7, 8]], [9, 10, 11, 12, 13, 14].map(i => [14 - i, 8]));
  const pos2 = [...Array(8).keys()].map(i => [size - 1 - i, 8]).concat([8, 9, 10, 11, 12, 13, 14].map(i => [8, size - 15 + i]));
  const rd = pos => pos.reduce((v, [x, y], i) => v | ((M[y][x] ? 1 : 0) << i), 0);
  const a = rd(pos1), b = rd(pos2);
  const valid = bits => { const d = (bits ^ 0x5412) >>> 10; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); return (((d << 10) | r) ^ 0x5412) === bits; };
  assert.equal(a, b, 'both copies agree'); assert.ok(valid(a), 'a valid codeword');
  assert.equal(((a ^ 0x5412) >>> 13), 0, 'error-correction level M');
});
t('versions grow with the text, up to 213 bytes, then it refuses', () => {
  const v = k => Q.build('x'.repeat(k)).version;
  assert.equal(v(5), 1); assert.ok(v(60) > v(10)); assert.ok(v(213) === 10);
  assert.throws(() => Q.build('x'.repeat(214)), /too long/i);
});
t('the SVG is a closed, script-free picture with a label', () => {
  const s = Q.svg(uri, { label: 'Authenticator set-up code' });
  assert.match(s, /^<svg [^>]*role="img"[^>]*aria-label="Authenticator set-up code"/); assert.ok(!/<script|onload|href/i.test(s)); assert.ok(s.endsWith('</svg>'));
});
console.log('qr: ' + n + ' passed');
