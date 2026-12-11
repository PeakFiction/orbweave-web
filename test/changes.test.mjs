import assert from 'node:assert/strict';
import { diffModel, applyOps, validateModel, cleanIncoming, sanitize, emptyModel, describe, buildView, statsOf } from '../netlify/lib/changes.mjs';

let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const base = () => ({ app: 'orbweave', v: 1, types: [{ id: 't1', name: 'Server' }], relations: [], lenses: [], choices: { owner: ['A'] }, ea: {},
  entries: [{ id: 'e1', name: 'One', desc: 'd1', links: [{ to: 'e2', rel: 'r' }], x: 1, y: 2 }, { id: 'e2', name: 'Two', desc: 'd2', links: [] }, { id: 'e3', name: 'Three', links: [] }] });
const clone = o => JSON.parse(JSON.stringify(o));

t('validate accepts a good model, rejects bad ones', () => {
  assert.equal(validateModel(base()), '');
  assert.match(validateModel({}), /Orbweave/);
  const dup = base(); dup.entries.push({ id: 'e1' }); assert.match(validateModel(dup), /share the id/);
  const noid = base(); noid.entries.push({}); assert.match(validateModel(noid), /no id/);
});
t('sanitize removes prototype-poisoning keys', () => {
  const s = sanitize(JSON.parse('{"a":{"__proto__":{"x":1},"constructor":2,"ok":3}}'));
  assert.deepEqual(Object.keys(s.a), ['ok']); assert.equal({}.x, undefined);
});
t('cleanIncoming strips images, unsafe urls and savedAt', () => {
  const m = base(); m.savedAt = 'x'; m.entries[0].image = 'data:...'; m.entries[0].urls = [{ url: 'javascript:alert(1)' }, { url: ' https://a.b/c ', label: 'ok' }];
  const c = cleanIncoming(m); assert.equal(c.savedAt, undefined); assert.equal(c.entries[0].image, undefined);
  assert.deepEqual(c.entries[0].urls, [{ url: 'https://a.b/c', label: 'ok' }]);
});
t('diff: no changes, position-only change is ignored', () => {
  const a = base(), b = clone(a); b.entries[0].x = 99; assert.equal(diffModel(a, b).length, 0);
});
t('diff: add, edit, delete, settings', () => {
  const a = base(), b = clone(a);
  b.entries.push({ id: 'e4', name: 'Four', links: [] }); b.entries[1].desc = 'new'; b.entries.splice(2, 1); b.choices.owner = ['A', 'B']; b.types[0].name = 'Srv';
  const ops = diffModel(a, b); const key = ops.map(o => `${o.k}:${o.op}:${o.id}`).sort();
  assert.deepEqual(key, ['choices:set:choices', 'entry:add:e4', 'entry:delete:e3', 'entry:edit:e2', 'type:edit:t1']);
  assert.deepEqual(ops.find(o => o.id === 'e2').fields, ['desc']);
  assert.match(describe(ops), /Entries: 1 added, 1 edited, 1 deleted/);
});
t('apply: clean apply onto the same base', () => {
  const a = base(), b = clone(a); b.entries[1].desc = 'new'; b.entries.push({ id: 'e4', name: 'Four', links: [] });
  const r = applyOps(a, diffModel(a, b)); assert.equal(r.conflicts.length, 0); assert.equal(r.applied.length, 2);
  assert.equal(r.model.entries.find(e => e.id === 'e2').desc, 'new'); assert.ok(r.model.entries.find(e => e.id === 'e4'));
});
t('apply: different fields of the same entry merge', () => {
  const a = base(), mine = clone(a); mine.entries[1].desc = 'mine';
  const cur = clone(a); cur.entries[1].name = 'Renamed';
  const r = applyOps(cur, diffModel(a, mine)); assert.equal(r.conflicts.length, 0);
  const e = r.model.entries.find(x => x.id === 'e2'); assert.equal(e.desc, 'mine'); assert.equal(e.name, 'Renamed');
});
t('apply: same field changed by someone else is a conflict and is not applied', () => {
  const a = base(), mine = clone(a); mine.entries[1].desc = 'mine';
  const cur = clone(a); cur.entries[1].desc = 'theirs';
  const r = applyOps(cur, diffModel(a, mine)); assert.equal(r.conflicts.length, 1); assert.equal(r.applied.length, 0);
  assert.equal(r.model.entries.find(x => x.id === 'e2').desc, 'theirs');
});
t('apply: edit of an entry someone deleted conflicts; double delete is already-done', () => {
  const a = base(), mine = clone(a); mine.entries[1].desc = 'mine';
  const cur = clone(a); cur.entries.splice(1, 1);
  assert.equal(applyOps(cur, diffModel(a, mine)).conflicts.length, 1);
  const del = clone(a); del.entries.splice(1, 1);
  const r = applyOps(cur, diffModel(a, del)); assert.equal(r.already.length, 1); assert.equal(r.conflicts.length, 0);
});
t('apply: deleting an entry changed by someone else is refused', () => {
  const a = base(), mine = clone(a); mine.entries.splice(2, 1);
  const cur = clone(a); cur.entries[2].name = 'Changed';
  const r = applyOps(cur, diffModel(a, mine)); assert.equal(r.conflicts.length, 1); assert.equal(r.model.entries.length, 3);
});
t('apply: delete removes dangling links', () => {
  const a = base(), mine = clone(a); mine.entries.splice(1, 1); mine.entries[0].links = [];
  const cur = clone(a); const r = applyOps(cur, diffModel(a, mine)); assert.deepEqual(r.model.entries[0].links, []);
  const solo = clone(a); solo.entries.splice(1, 1);
  const r2 = applyOps(a, diffModel(a, solo)); assert.deepEqual(r2.model.entries.find(e => e.id === 'e1').links, []);
});
t('apply: selection applies only chosen ops', () => {
  const a = base(), b = clone(a); b.entries[0].desc = 'x'; b.entries[1].desc = 'y';
  const ops = diffModel(a, b); const r = applyOps(a, ops, new Set([0]));
  assert.equal(r.applied.length, 1); assert.equal(r.unselected.length, 1);
});
t('apply: add of an existing id with different content conflicts', () => {
  const a = base(), b = clone(a); b.entries.push({ id: 'e9', name: 'N', links: [] });
  const cur = clone(a); cur.entries.push({ id: 'e9', name: 'Other', links: [] });
  assert.equal(applyOps(cur, diffModel(a, b)).conflicts.length, 1);
});
t('apply: does not mutate the model passed in', () => {
  const a = base(), b = clone(a); b.entries[1].desc = 'z'; const snap = JSON.stringify(a);
  applyOps(a, diffModel(a, b)); assert.equal(JSON.stringify(a), snap);
});
t('apply: ops cannot write prototype keys', () => {
  const a = base(); const ops = [{ k: 'entry', op: 'edit', id: 'e1', name: 'x', fields: ['__proto__', 'desc'], before: a.entries[0], after: { ...a.entries[0], desc: 'ok' } }];
  const r = applyOps(a, ops); assert.equal(r.model.entries[0].desc, 'ok'); assert.equal({}.polluted, undefined);
});
t('emptyModel is valid', () => assert.equal(validateModel(emptyModel()), ''));
const lm = () => ({ app: 'orbweave', v: 1, types: [{ id: 't1', name: 'Server', color: '#112233' }], relations: [{ id: 'r1', name: 'realizes', color: '#abcdef' }, { id: 'r2', name: 'serves' }], lenses: [], choices: {}, ea: {},
  entries: [{ id: 'a', name: 'Portal', domain: 'application', type: 't1', links: [{ id: 'L1', to: 'b', rel: 'r1' }, { id: 'L2', to: 'c', rel: 'r2' }] },
            { id: 'b', name: 'Lake', domain: '', links: [] }, { id: 'c', name: 'Ledger', domain: 'data', links: [] }, { id: 'd', name: 'Far away', links: [] }] });
t('view: a reversed connection is one edge marked rev, both ends flagged, ops grouped', () => {
  const a = lm(), b = clone(a); const l = b.entries[0].links.shift(); b.entries[1].links.push({ ...l, to: 'a' });
  const ops = diffModel(a, b); const v = buildView(a, applyOps(a, ops).model, ops);
  const e = v.edges.find(x => x.id === 'L1'); assert.equal(e.st, 'rev'); assert.deepEqual([e.b.from, e.b.to, e.a.from, e.a.to], ['a', 'b', 'b', 'a']); assert.equal(e.ops.length, 2);
  assert.equal(v.edges.find(x => x.id === 'L2').st, 'same');
  assert.ok(v.nodes.find(x => x.id === 'c').st === 'ctx' && v.nodes.find(x => x.id === 'a').st === 'edit'); assert.ok(!v.nodes.some(x => x.id === 'd'));
  assert.equal(v.rels.r1.name, 'realizes'); assert.equal(v.types.t1.color, '#112233');
  assert.deepEqual(statsOf(ops), { added: 0, edited: 2, deleted: 0, connAdded: 0, connRemoved: 0, connReversed: 1, connChanged: 0, other: 0 });
  assert.match(describe(ops), /Connections: 1 reversed/);
});
t('view: a new entry with a connection, a deleted entry takes its connections with it, a rename keeps the old name', () => {
  const a = lm(), b = clone(a); b.entries.push({ id: 'n', name: 'New thing', domain: 'business', links: [{ id: 'L9', to: 'c', rel: 'r2' }] }); b.entries[2].name = 'General Ledger'; b.entries.splice(1, 1);
  const ops = diffModel(a, b); const r = applyOps(a, ops); const v = buildView(a, r.model, ops);
  assert.equal(v.nodes.find(x => x.id === 'n').st, 'add'); assert.equal(v.nodes.find(x => x.id === 'b').st, 'del');
  const c = v.nodes.find(x => x.id === 'c'); assert.equal(c.st, 'edit'); assert.equal(c.was, 'Ledger'); assert.equal(c.name, 'General Ledger');
  assert.equal(v.edges.find(x => x.id === 'L9').st, 'add'); assert.equal(v.edges.find(x => x.id === 'L1').st, 'del');
});
t('view: connection type change and settings-only changes', () => {
  const a = lm(), b = clone(a); b.entries[0].links[0].rel = 'r2'; b.choices = { x: ['1'] };
  const ops = diffModel(a, b); const v = buildView(a, applyOps(a, ops).model, ops);
  assert.equal(v.edges.find(x => x.id === 'L1').st, 'edit'); assert.equal(v.edges.find(x => x.id === 'L1').b.rel, 'r1'); assert.equal(v.edges.find(x => x.id === 'L1').a.rel, 'r2');
  assert.equal(statsOf(ops).other, 1);
});
t('view: with no entry changes the picture is empty and never throws', () => {
  const a = lm(), b = clone(a); b.relations[0].name = 'realises'; const ops = diffModel(a, b); const v = buildView(a, applyOps(a, ops).model, ops);
  assert.equal(v.nodes.length, 0); assert.equal(v.rels.r1.name, 'realises'); buildView(null, null, []);
});
t('view: hostile input (odd links, missing names) does not throw', () => {
  const a = lm(), b = clone(a); b.entries[0].links.push(null, { id: 5 }, { to: 'zz' }, { id: 'Lx', to: 'nope', rel: 'r1' }); b.entries[1].name = undefined;
  const ops = diffModel(a, b); buildView(a, applyOps(a, ops).model, ops); statsOf(ops);
});

/* ---- viewpoints release: optional lists, new kinds, the Filters rename ---- */
const av = () => ({ ...base(), stakeholders: [{ id: 's1', name: 'CISO' }], concerns: [{ id: 'c1', name: 'Risk', stakeholders: ['s1'] }],
  viewpoints: [{ id: 'p1', name: 'Mine', stakeholders: ['s1'], concerns: ['c1'] }], views: [{ id: 'w1', name: 'V', viewpoint: 'p1', concerns: ['c1'] }] });
t('optional lists: old models without them validate, diff and apply', () => {
  assert.equal(validateModel(base()), '');
  const a = base(), b = clone(a); b.entries[0].name = 'Uno'; const ops = diffModel(a, b); assert.equal(ops.length, 1);
  const r = applyOps(a, ops); assert.equal(r.applied.length, 1); assert.equal(r.model.stakeholders, undefined);
});
t('optional lists: validated when present', () => {
  assert.equal(validateModel(av()), '');
  const bad = av(); bad.concerns = 'x'; assert.match(validateModel(bad), /concerns list is malformed/);
  const dup = av(); dup.views.push({ id: 'w1' }); assert.match(validateModel(dup), /share the id/);
  const noid = av(); noid.stakeholders.push({}); assert.match(validateModel(noid), /no id/);
});
t('new kinds: add / edit / delete are diffed with the right kind and applied', () => {
  const a = base(), b = av(); const ops = diffModel(a, b);
  assert.deepEqual(ops.map(o => o.k).sort(), ['archview', 'concern', 'stakeholder', 'viewpoint']);
  const r = applyOps(a, ops); assert.equal(r.applied.length, 4); assert.equal(r.model.views[0].viewpoint, 'p1');
  const c = clone(b); c.concerns[0].name = 'Security risk'; c.stakeholders = [];
  const ops2 = diffModel(b, c); assert.deepEqual(ops2.map(o => o.k + ':' + o.op).sort(), ['concern:edit', 'stakeholder:delete']);
  assert.equal(statsOf(ops2).other, 2); assert.match(describe(ops2), /filters, viewpoints, views/);
});
t('new kinds: three-way merge catches a clash and keeps non-clashing edits', () => {
  const b = av(), mine = clone(b); mine.viewpoints[0].name = 'Mine v2'; const ops = diffModel(b, mine);
  const cur = clone(b); cur.viewpoints[0].desc = 'someone else'; assert.equal(applyOps(cur, ops).model.viewpoints[0].desc, 'someone else');
  const cur2 = clone(b); cur2.viewpoints[0].name = 'Theirs'; assert.equal(applyOps(cur2, ops).conflicts.length, 1);
  const cur3 = clone(b); cur3.viewpoints = []; assert.equal(applyOps(cur3, ops).conflicts.length, 1);
});
t('removing a stakeholder or concern removes the references to it', () => {
  const b = av(), c = clone(b); c.stakeholders = []; c.concerns = [];
  const r = applyOps(b, diffModel(b, c)).model;
  assert.deepEqual(r.concerns, []); assert.deepEqual(r.viewpoints[0].stakeholders, []); assert.deepEqual(r.viewpoints[0].concerns, []); assert.deepEqual(r.views[0].concerns, []);
});
t('filters: kind is "filter", and a change saved with the old kind "view" still applies', () => {
  const a = base(), b = clone(a); b.lenses.push({ id: 'f1', name: 'Only people', hiddenTypes: [] });
  const ops = diffModel(a, b); assert.equal(ops[0].k, 'filter');
  const old = clone(ops); old[0].k = 'view';
  assert.equal(applyOps(a, old).model.lenses.length, 1);
  assert.equal(applyOps(a, ops).model.lenses.length, 1);
});
console.log(`changes: ${n} passed`);
