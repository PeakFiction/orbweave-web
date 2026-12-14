/* Writes an Orbweave file (.orbweave, format version 1, not password protected), the same container the desktop app saves.
   Layout: 8-byte signature, version, flags, 2 reserved, 4-byte body length, body = zlib(payload), CRC-32 of everything before it.
   The payload is a map { app, schema, savedAt, model, images } in the desktop app's typed-value encoding.
   Pictures are not part of the web edition, so images is always empty.
   It also reads such files (decode). Files protected with a password are recognised and refused with a clear message: they have to be opened in the desktop app and saved without a password first.
   Runs in the browser (CompressionStream, DecompressionStream) and in Node 18+ (the tests check it against the desktop app's own reader and writer). */
(function (root) {
  'use strict';
  const SIG = [0x89, 0x4f, 0x52, 0x42, 0x57, 0x0d, 0x0a, 0x1a];
  const MAX_DEPTH = 64;
  const te = new TextEncoder();

  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

  /* growable byte buffer */
  function Out() { this.b = new Uint8Array(1 << 16); this.n = 0; }
  Out.prototype.room = function (k) { if (this.n + k <= this.b.length) return; let m = this.b.length * 2; while (m < this.n + k) m *= 2; const nb = new Uint8Array(m); nb.set(this.b.subarray(0, this.n)); this.b = nb; };
  Out.prototype.byte = function (x) { this.room(1); this.b[this.n++] = x; };
  Out.prototype.raw = function (u8) { this.room(u8.length); this.b.set(u8, this.n); this.n += u8.length; };
  Out.prototype.varint = function (v) { let x = BigInt(v); do { let b = Number(x & 0x7fn); x >>= 7n; if (x > 0n) b |= 0x80; this.byte(b); } while (x > 0n); };
  Out.prototype.done = function () { return this.b.subarray(0, this.n); };

  function put(w, v, depth) {
    if (depth > MAX_DEPTH) throw new Error('The workspace is nested too deeply to export.');
    if (v === null || v === undefined) { w.byte(0); return; }
    switch (typeof v) {
      case 'boolean': w.byte(v ? 2 : 1); return;
      case 'number':
        if (Number.isInteger(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER) { const b = BigInt(v); w.byte(3); w.varint(b >= 0n ? b << 1n : ((-b) << 1n) - 1n); return; }
        if (!Number.isFinite(v)) { w.byte(0); return; }
        { const f = new Uint8Array(8); new DataView(f.buffer).setFloat64(0, v, true); w.byte(4); w.raw(f); } return;
      case 'string': { const b = te.encode(v); w.byte(5); w.varint(b.length); w.raw(b); return; }
      case 'object':
        if (v instanceof Uint8Array) { w.byte(8); w.varint(v.length); w.raw(v); return; }
        if (Array.isArray(v)) { w.byte(6); w.varint(v.length); for (const x of v) put(w, x, depth + 1); return; }
        { const keys = Object.keys(v).filter(k => v[k] !== undefined && typeof v[k] !== 'function'); w.byte(7); w.varint(keys.length); for (const k of keys) { const kb = te.encode(k); w.varint(kb.length); w.raw(kb); put(w, v[k], depth + 1); } }
        return;
      default: w.byte(0);
    }
  }

  async function deflate(u8) {
    const cs = new CompressionStream('deflate');          // "deflate" is the zlib wrapper, which is what the desktop app reads
    const wr = cs.writable.getWriter(); wr.write(u8); wr.close();
    return new Uint8Array(await new Response(cs.readable).arrayBuffer());
  }

  /** model: the object Orbweave saves (serialize()). Returns the bytes of the file. */
  async function encode(model, opts) {
    const w = new Out();
    put(w, { app: 'orbweave', schema: 2, savedAt: (opts && opts.savedAt) || Date.now(), model, images: [] }, 0);
    const body = await deflate(w.done());
    const out = new Uint8Array(16 + body.length + 4), dv = new DataView(out.buffer);
    out.set(SIG, 0); out[8] = 1; out[9] = 0; dv.setUint32(12, body.length, true); out.set(body, 16);
    dv.setUint32(16 + body.length, crc32(out.subarray(0, 16 + body.length)), true);
    return out;
  }


  /* ---------------- reading ---------------- */
  class OrbFileError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const MAX_INFLATED = 128 * 1024 * 1024;

  async function inflate(u8) {
    const ds = new DecompressionStream('deflate'); const wr = ds.writable.getWriter(); wr.write(u8).catch(() => {}); wr.close().catch(() => {});
    const rd = ds.readable.getReader(), parts = []; let total = 0;
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      total += value.length; if (total > MAX_INFLATED) { try { await rd.cancel(); } catch (_) {} throw new OrbFileError('big', 'The file is too large to open here.'); }
      parts.push(value);
    }
    const out = new Uint8Array(total); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
  }

  function Rd(b) { this.b = b; this.p = 0; this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength); }
  Rd.prototype.need = function (k) { if (k < 0 || this.p + k > this.b.length) throw new OrbFileError('corrupt', 'The file is damaged (unexpected end).'); };
  Rd.prototype.byte = function () { this.need(1); return this.b[this.p++]; };
  Rd.prototype.varint = function () { let r = 0n, sh = 0n; for (let i = 0; i < 10; i++) { const x = this.byte(); r |= BigInt(x & 0x7f) << sh; if (!(x & 0x80)) return r; sh += 7n; } throw new OrbFileError('corrupt', 'The file is damaged (bad number).'); };
  Rd.prototype.len = function () { const v = this.varint(); if (v > BigInt(this.b.length)) throw new OrbFileError('corrupt', 'The file is damaged (bad length).'); return Number(v); };
  Rd.prototype.take = function (k) { this.need(k); const x = this.b.subarray(this.p, this.p + k); this.p += k; return x; };
  const td = new TextDecoder('utf-8');
  function get(r, depth) {
    if (depth > MAX_DEPTH) throw new OrbFileError('corrupt', 'The file is damaged (too deep).');
    const t = r.byte();
    switch (t) {
      case 0: return null; case 1: return false; case 2: return true;
      case 3: { const z = r.varint(); return Number((z & 1n) ? -((z + 1n) >> 1n) : (z >> 1n)); }
      case 4: { const x = r.take(8); return new DataView(x.buffer, x.byteOffset, 8).getFloat64(0, true); }
      case 5: { const n = r.len(); return td.decode(r.take(n)); }
      case 6: { const n = r.len(), a = new Array(n); for (let i = 0; i < n; i++) a[i] = get(r, depth + 1); return a; }
      case 7: {
        const n = r.len(), o = {};
        for (let i = 0; i < n; i++) { const kl = r.len(), k = td.decode(r.take(kl)); if (k === '__proto__' || k === 'constructor' || k === 'prototype') { get(r, depth + 1); continue; } o[k] = get(r, depth + 1); }
        return o;
      }
      case 8: { const n = r.len(); return r.take(n).slice(); }
      default: throw new OrbFileError('corrupt', 'The file is damaged (unknown data type).');
    }
  }

  /** Reads the bytes of an .orbweave file. Returns { model, imageCount, savedAt }. Throws OrbFileError (code: notorb, newer, corrupt, password, big). */
  async function decode(u8) {
    if (!(u8 instanceof Uint8Array)) u8 = new Uint8Array(u8);
    if (u8.length < 20 || SIG.some((x, i) => u8[i] !== x)) throw new OrbFileError('notorb', 'This is not an Orbweave file.');
    if (u8[8] > 1) throw new OrbFileError('newer', 'This file was made by a newer version of Orbweave. Update Orbweave to open it.');
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), len = dv.getUint32(12, true);
    if (16 + len + 4 !== u8.length) throw new OrbFileError('corrupt', 'The file is damaged or incomplete (length mismatch).');
    if (crc32(u8.subarray(0, u8.length - 4)) !== dv.getUint32(u8.length - 4, true)) throw new OrbFileError('corrupt', 'The file is damaged (checksum mismatch). Try a backup copy.');
    if (u8[9] & 1) throw new OrbFileError('password', 'This file is password protected. Open it in the Orbweave desktop app, remove the password (Settings → Workspace), save, and import that copy.');
    let raw; try { raw = await inflate(u8.subarray(16, 16 + len)); } catch (e) { if (e instanceof OrbFileError) throw e; throw new OrbFileError('corrupt', 'The file is damaged (cannot decompress).'); }
    const root = get(new Rd(raw), 0);
    if (!root || root.app !== 'orbweave' || typeof root.model !== 'object' || root.model === null || Array.isArray(root.model)) throw new OrbFileError('notorb', 'This file does not contain Orbweave data.');
    return { model: root.model, imageCount: Array.isArray(root.images) ? root.images.length : 0, savedAt: Number(root.savedAt) || 0 };
  }

  const api = { encode, decode, crc32, OrbFileError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OrbFile = api;
})(typeof window !== 'undefined' ? window : globalThis);
