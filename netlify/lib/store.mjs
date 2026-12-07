/* One tiny storage interface, two backends.
   get(key)                 -> { value, etag } | null
   put(key, value, {ifMatch, ifNew}) -> { ok, etag }      (ok is false when a condition failed)
   del(key)
   list(prefix)             -> [key, ...]  (sorted)
   The Netlify backend uses Blobs with strong consistency and conditional writes (onlyIfMatch / onlyIfNew),
   which is what makes concurrent saves safe. The memory backend is for tests and `node` runs. */

export function createMemoryStore() {
  const m = new Map(); let n = 0;
  const clone = v => JSON.parse(JSON.stringify(v));
  return {
    kind: 'memory',
    async get(key) { const r = m.get(key); return r ? { value: clone(r.value), etag: r.etag } : null; },
    async put(key, value, o = {}) {
      const cur = m.get(key);
      if (o.ifNew && cur) return { ok: false };
      if (o.ifMatch !== undefined && (!cur || cur.etag !== o.ifMatch)) return { ok: false };
      const etag = 'e' + (++n);
      m.set(key, { value: clone(value), etag });
      return { ok: true, etag };
    },
    async del(key) { m.delete(key); },
    async list(prefix) { return [...m.keys()].filter(k => k.startsWith(prefix)).sort(); },
    _dump() { return new Map([...m].map(([k, v]) => [k, v.value])); },
  };
}

export async function createBlobStore(name = 'orbweave', opts = {}) {
  const { getStore } = await import('@netlify/blobs');
  const s = getStore({ name, consistency: 'strong', ...opts });
  return {
    kind: 'netlify-blobs',
    async get(key) {
      const r = await s.getWithMetadata(key, { type: 'json', consistency: 'strong' });
      return r ? { value: r.data, etag: r.etag } : null;
    },
    async put(key, value, o = {}) {
      const cond = o.ifNew ? { onlyIfNew: true } : o.ifMatch !== undefined ? { onlyIfMatch: o.ifMatch } : {};
      const r = await s.setJSON(key, value, cond);
      return { ok: r.modified !== false, etag: r.etag };
    },
    async del(key) { await s.delete(key); },
    async list(prefix) {
      const out = [];
      const { blobs } = await s.list({ prefix });
      for (const b of blobs) out.push(b.key);
      return out.sort();
    },
  };
}
