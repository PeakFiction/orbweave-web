import assert from 'node:assert/strict';
import { diffModel, applyOps, validateModel, cleanIncoming, sanitize, emptyModel, describe } from '../netlify/lib/changes.mjs';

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
  assert.match(describe(ops), /1 added, 1 edited, 1 deleted/);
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
console.log(`changes: ${n} passed`);
