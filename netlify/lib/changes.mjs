/* The model: validation, diff, three-way merge.
   A model is { app:'orbweave', v:1, types[], relations[], lenses[] (called Filters on screen), choices{}, ea{}, entries[],
   and optionally stakeholders[], concerns[], viewpoints[], views[] }.
   An editor never writes the model. The server diffs what they sent against the version they started from and stores the
   difference as a list of operations. An admin approves operations; applying them onto the CURRENT model is a three-way merge:
   a change is applied when the thing it touches has not been changed by someone else in the meantime (field by field). */

export const MAX_MODEL_BYTES = 4_500_000;               // Netlify buffers up to 6 MB per request/response; stay well below
const DANGEROUS = new Set(['__proto__', 'constructor', 'prototype']);
const ARRAYS = [['types', 'type'], ['relations', 'relation'], ['lenses', 'filter'], ['entries', 'entry']];
/* Added with the viewpoints release. Older models do not have them, so they are optional and read as empty lists. */
const OPTIONAL = [['stakeholders', 'stakeholder'], ['concerns', 'concern'], ['viewpoints', 'viewpoint'], ['views', 'archview']];
const ALL = [...ARRAYS, ...OPTIONAL];
/* kind -> list. 'view' is the old name of a filter; changes saved before the rename still say 'view'. */
const KIND_LIST = { entry: 'entries', type: 'types', relation: 'relations', filter: 'lenses', view: 'lenses', stakeholder: 'stakeholders', concern: 'concerns', viewpoint: 'viewpoints', archview: 'views' };
const VOLATILE = { entry: new Set(['x', 'y', 'updated']), type: new Set(), relation: new Set(), filter: new Set(), view: new Set(), stakeholder: new Set(), concern: new Set(), viewpoint: new Set(), archview: new Set() };
const listOf = (m, k) => Array.isArray(m && m[k]) ? m[k] : [];
const URLISH = /^(https?:\/\/|mailto:)/i;

/* deep clone through JSON, dropping keys that could poison an object's prototype */
export function sanitize(v) {
  return JSON.parse(JSON.stringify(v), (k, x) => DANGEROUS.has(k) ? undefined : x);
}

export function validateModel(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return 'The model is not an object.';
  if (m.app !== 'orbweave') return 'This is not an Orbweave model.';
  for (const [k] of ARRAYS) if (!Array.isArray(m[k])) return `The model has no ${k} list.`;
  for (const [k] of OPTIONAL) if (m[k] != null && !Array.isArray(m[k])) return `The ${k} list is malformed.`;
  for (const [k] of ALL) {
    const seen = new Set();
    for (const it of listOf(m, k)) {
      if (!it || typeof it !== 'object' || typeof it.id !== 'string' || !it.id) return `An item in ${k} has no id.`;
      if (seen.has(it.id)) return `Two items in ${k} share the id ${it.id}.`;
      seen.add(it.id);
    }
  }
  if (m.choices != null && (typeof m.choices !== 'object' || Array.isArray(m.choices))) return 'The choice lists are malformed.';
  if (m.ea != null && (typeof m.ea !== 'object' || Array.isArray(m.ea))) return 'The Enterprise settings are malformed.';
  return '';
}
export const byteSize = v => Buffer.byteLength(JSON.stringify(v));

/* clean what comes in from a browser: strip pictures (not supported on the web yet), unsafe link schemes, and the save timestamp */
export function cleanIncoming(m) {
  const c = sanitize(m ?? {});
  if (!c || typeof c !== 'object' || Array.isArray(c)) return {};
  delete c.savedAt;
  for (const e of Array.isArray(c.entries) ? c.entries : []) {
    if (!e || typeof e !== 'object') continue;
    if (Array.isArray(e.urls)) e.urls = e.urls.filter(u => u && typeof u.url === 'string' && URLISH.test(u.url.trim())).map(u => ({ ...u, url: u.url.trim() }));
    if (e.image) delete e.image;
  }
  return c;
}

/* ---------------- comparing ---------------- */
function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
const strip = (it, kind) => { const o = {}; const vol = VOLATILE[kind] || new Set(); for (const k of Object.keys(it)) if (!vol.has(k) && it[k] !== undefined) o[k] = it[k]; return o; };
const same = (a, b, kind) => stable(strip(a, kind)) === stable(strip(b, kind));
const changedFields = (a, b, kind) => {
  const A = strip(a, kind), B = strip(b, kind), out = [];
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) if (stable(A[k]) !== stable(B[k])) out.push(k);
  return out.sort();
};
const labelOf = (it, kind) => String((kind === 'entry' ? (it.name || it.full) : it.name) || it.id);

/* ---------------- diff ---------------- */
export function diffModel(base, next) {
  const ops = [];
  for (const [arr, kind] of ALL) {
    const B = new Map(listOf(base, arr).map(x => [x.id, x])), N = new Map(listOf(next, arr).map(x => [x.id, x]));
    for (const [id, n] of N) {
      const b = B.get(id);
      if (!b) ops.push({ k: kind, op: 'add', id, name: labelOf(n, kind), fields: [], before: null, after: n });
      else if (!same(b, n, kind)) ops.push({ k: kind, op: 'edit', id, name: labelOf(n, kind), fields: changedFields(b, n, kind), before: b, after: n });
    }
    for (const [id, b] of B) if (!N.has(id)) ops.push({ k: kind, op: 'delete', id, name: labelOf(b, kind), fields: [], before: b, after: null });
  }
  for (const [key, kind] of [['choices', 'choices'], ['ea', 'settings']]) {
    const b = base[key] || {}, n = next[key] || {};
    if (stable(b) !== stable(n)) ops.push({ k: kind, op: 'set', id: key, name: kind === 'choices' ? 'Shared choice lists' : 'Enterprise settings',
      fields: changedFields(b, n, kind), before: b, after: n });
  }
  return ops;
}

export function summarize(ops) {
  const s = { entries: { add: 0, edit: 0, delete: 0 }, other: 0, total: ops.length };
  for (const o of ops) { if (o.k === 'entry') s.entries[o.op]++; else s.other++; }
  return s;
}
export function describe(ops) {
  const s = statsOf(ops), p = [];
  const n = (k, one, many) => k ? `${k} ${k === 1 ? one : many}` : '';
  const ent = [s.added && `${s.added} added`, s.edited && `${s.edited} edited`, s.deleted && `${s.deleted} deleted`].filter(Boolean);
  if (ent.length) p.push(`Entries: ${ent.join(', ')}`);
  const con = [s.connAdded && `${s.connAdded} added`, s.connRemoved && `${s.connRemoved} removed`, s.connReversed && `${s.connReversed} reversed`, s.connChanged && `${s.connChanged} changed`].filter(Boolean);
  if (con.length) p.push(`Connections: ${con.join(', ')}`);
  if (s.other) p.push(n(s.other, 'change', 'changes') + ' to categories, connection types, filters, viewpoints, views or settings');
  return p.join('. ') || 'No changes';
}

/* ---------------- apply (three-way) ---------------- */
function pick(obj, fields) { const o = {}; for (const f of fields) if (obj[f] !== undefined) o[f] = obj[f]; return o; }
function setFields(target, src, fields) { for (const f of fields) { if (DANGEROUS.has(f)) continue; if (src[f] === undefined) delete target[f]; else target[f] = src[f]; } }

/* ops: list from diffModel. select: a Set of op indexes to apply, or null for all.
   Returns { model, applied:[i], already:[i], conflicts:[{i, reason}], unselected:[i] }. Does not touch `current`. */
export function applyOps(current, ops, select = null) {
  const model = sanitize(current);
  const res = { model, applied: [], already: [], conflicts: [], unselected: [] };
  ops.forEach((op, i) => {
    if (select && !select.has(i)) { res.unselected.push(i); return; }
    if (op.k === 'choices' || op.k === 'settings') {
      const key = op.id, cur = model[key] || {}, before = op.before || {}, after = op.after || {};
      const mine = changedFields(before, after, op.k), theirs = changedFields(before, cur, op.k);
      if (mine.every(f => stable(cur[f]) === stable(after[f]))) { res.already.push(i); return; }
      const clash = mine.filter(f => theirs.includes(f) && stable(cur[f]) !== stable(after[f]));
      if (clash.length) { res.conflicts.push({ i, reason: `${op.name} were also changed by someone else (${clash.join(', ')}).` }); return; }
      const next = { ...cur }; setFields(next, after, mine); model[key] = next; res.applied.push(i); return;
    }
    const arr = KIND_LIST[op.k];
    if (!arr) { res.conflicts.push({ i, reason: 'Unknown kind of change.' }); return; }
    if (!Array.isArray(model[arr])) model[arr] = [];
    const list = model[arr], idx = list.findIndex(x => x.id === op.id), cur = idx >= 0 ? list[idx] : null;
    if (op.op === 'add') {
      if (!cur) { list.push(sanitize(op.after)); res.applied.push(i); }
      else if (same(cur, op.after, op.k)) res.already.push(i);
      else res.conflicts.push({ i, reason: `“${op.name}” already exists with different content.` });
    } else if (op.op === 'delete') {
      if (!cur) res.already.push(i);
      else if (same(cur, op.before, op.k)) { list.splice(idx, 1); res.applied.push(i); }
      else res.conflicts.push({ i, reason: `“${op.name}” was changed by someone else, so it was not deleted.` });
    } else if (op.op === 'edit') {
      if (!cur) { res.conflicts.push({ i, reason: `“${op.name}” was deleted by someone else.` }); return; }
      if (same(cur, op.after, op.k)) { res.already.push(i); return; }
      const theirs = changedFields(op.before, cur, op.k);
      const clash = op.fields.filter(f => theirs.includes(f) && stable(cur[f]) !== stable(op.after[f]));
      if (clash.length) { res.conflicts.push({ i, reason: `“${op.name}” was also changed by someone else (${clash.join(', ')}).` }); return; }
      const next = { ...cur }; setFields(next, op.after, op.fields);
      if (op.k === 'entry' && op.after.updated) next.updated = op.after.updated;
      list[idx] = next; res.applied.push(i);
    }
  });
  dropDangling(model);
  return res;
}

/* links point at entry ids; a deleted entry must not leave links behind */
export function dropDangling(model) {
  const ids = new Set(model.entries.map(e => e.id));
  for (const e of model.entries) if (Array.isArray(e.links)) e.links = e.links.filter(l => l && ids.has(l.to));
  /* a removed stakeholder or concern must not stay referenced by the things that pointed at it */
  const keep = (list, field, valid) => { for (const it of listOf(model, list)) if (it && Array.isArray(it[field])) it[field] = it[field].filter(x => valid.has(x)); };
  const sh = new Set(listOf(model, 'stakeholders').map(x => x.id)), co = new Set(listOf(model, 'concerns').map(x => x.id));
  keep('concerns', 'stakeholders', sh); keep('viewpoints', 'stakeholders', sh); keep('viewpoints', 'concerns', co); keep('views', 'concerns', co);
}

export const emptyModel = () => ({ app: 'orbweave', v: 1, types: [], relations: [], lenses: [], choices: {}, entries: [] });

/* ---------------- a picture of a change: what the map looks like before and after ----------------
   buildView(before, after, ops) returns the part of the map a reviewer needs: the entries the change touches, the entries next to them
   (for context), and every connection between those, each marked added / removed / reversed / changed / unchanged. All names and
   colours are included so the screen needs nothing else. before/after are whole models (after = the result of applying the change). */
const NODE_CAP = 60;
const linkList = e => Array.isArray(e && e.links) ? e.links.filter(l => l && typeof l.id === 'string' && typeof l.to === 'string') : [];
export function buildView(before, after, ops) {
  before = before || { entries: [], relations: [], types: [] }; after = after || before;
  const entryOps = new Map(); ops.forEach((o, i) => { if (o.k === 'entry') entryOps.set(o.id, { op: o, i }); });
  const bE = new Map((before.entries || []).map(e => [e.id, e])), aE = new Map((after.entries || []).map(e => [e.id, e]));
  const touched = new Set(entryOps.keys());
  /* every connection that starts or ends at a touched entry, in either version */
  const edges = new Map();
  const collect = (model, side) => {
    for (const e of model.entries || []) for (const l of linkList(e)) {
      if (!touched.has(e.id) && !touched.has(l.to)) continue;
      const rec = edges.get(l.id) || { id: l.id, b: null, a: null };
      rec[side] = { from: e.id, to: l.to, rel: l.rel || '', note: l.note || '' }; edges.set(l.id, rec);
    }
  };
  collect(before, 'b'); collect(after, 'a');
  const out = [];
  for (const r of edges.values()) {
    const b = r.b, a = r.a; let st = 'same';
    if (b && !a) st = 'del'; else if (!b && a) st = 'add';
    else if (b.from === a.from && b.to === a.to) st = (b.rel !== a.rel || b.note !== a.note) ? 'edit' : 'same';
    else if (b.from === a.to && b.to === a.from) st = 'rev'; else st = 'edit';
    const opsIdx = new Set();
    if (st !== 'same') for (const id of [b && b.from, a && a.from]) { const eo = id && entryOps.get(id); if (eo) opsIdx.add(eo.i); }
    out.push({ id: r.id, st, b, a, ops: [...opsIdx].sort((x, y) => x - y) });
  }
  /* which entries to draw: touched ones first, then neighbours that share a connection with them */
  const order = [...touched]; const seen = new Set(order); let truncated = false;
  for (const e of out) for (const id of [e.b && e.b.from, e.b && e.b.to, e.a && e.a.from, e.a && e.a.to]) if (id && !seen.has(id)) {
    if (order.length >= NODE_CAP) { truncated = true; continue; } seen.add(id); order.push(id);
  }
  const keep = new Set(order.slice(0, NODE_CAP));
  const nodes = [...keep].map(id => {
    const eo = entryOps.get(id), cur = aE.get(id) || bE.get(id) || (eo && (eo.op.after || eo.op.before)) || { id, name: id };
    const was = bE.get(id);
    return { id, name: String(cur.name || cur.full || id), was: was && cur.name !== was.name ? String(was.name || '') : undefined, domain: cur.domain || '', type: cur.type || '',
      st: eo ? (eo.op.op === 'add' ? 'add' : eo.op.op === 'delete' ? 'del' : 'edit') : 'ctx', ops: eo ? [eo.i] : [], fields: eo ? eo.op.fields : [] };
  });
  const edgesOut = out.filter(e => [e.b && e.b.from, e.b && e.b.to, e.a && e.a.from, e.a && e.a.to].filter(Boolean).every(id => keep.has(id)));
  const rels = {}, types = {};
  for (const m of [before, after]) {
    for (const r of m.relations || []) rels[r.id] = { name: String(r.name || r.id), sym: !!r.sym, color: r.color || '#a8b3cf' };
    for (const t of m.types || []) types[t.id] = { name: String(t.name || t.id), color: t.color || '#a8b3cf' };
  }
  /* connection types and categories that the change itself adds are not in `before` */
  for (const o of ops) { if (o.k === 'relation' && o.after) rels[o.id] = { name: String(o.after.name || o.id), sym: !!o.after.sym, color: o.after.color || '#a8b3cf' };
    if (o.k === 'type' && o.after) types[o.id] = { name: String(o.after.name || o.id), color: o.after.color || '#a8b3cf' }; }
  return { nodes, edges: edgesOut, rels, types, truncated };
}

/* counts for a list row, without needing the whole model: entries by kind, connections by kind, everything else */
export function statsOf(ops) {
  const s = { added: 0, edited: 0, deleted: 0, connAdded: 0, connRemoved: 0, connReversed: 0, connChanged: 0, other: 0 };
  const B = new Map(), A = new Map();
  for (const o of ops) {
    if (o.k !== 'entry') { s.other++; continue; }
    if (o.op === 'add') s.added++; else if (o.op === 'delete') s.deleted++; else s.edited++;
    if (o.before) for (const l of linkList(o.before)) B.set(l.id, { from: o.id, to: l.to, rel: l.rel || '', note: l.note || '' });
    if (o.after) for (const l of linkList(o.after)) A.set(l.id, { from: o.id, to: l.to, rel: l.rel || '', note: l.note || '' });
  }
  for (const id of new Set([...B.keys(), ...A.keys()])) {
    const b = B.get(id), a = A.get(id);
    if (b && !a) s.connRemoved++; else if (!b && a) s.connAdded++;
    else if (b.from === a.from && b.to === a.to) { if (b.rel !== a.rel || b.note !== a.note) s.connChanged++; }
    else if (b.from === a.to && b.to === a.from) s.connReversed++; else s.connChanged++;
  }
  return s;
}
