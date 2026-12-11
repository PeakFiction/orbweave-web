import vm from 'node:vm'; import fs from 'node:fs'; import assert from 'node:assert/strict';
const root = new URL('..', import.meta.url).pathname;
const c = {}; c.window = c; vm.createContext(c);
for (const f of ['ea-table.js', 'ea.js', 'archlib.js']) vm.runInContext(fs.readFileSync(root + 'public/' + f, 'utf8'), c, { filename: f });
const { ARCH, EA } = c;
const eq = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };
ok('library: 33 entries, unique ids, valid element keys', () => {
  assert.equal(ARCH.BUILTIN.length, 33);
  assert.equal(new Set(ARCH.BUILTIN.map(v => v.id)).size, 33);
  for (const v of ARCH.BUILTIN) { assert.ok(v.elements.length > 0 && v.stakeholders.length && v.concerns.length && v.desc, v.id); for (const e of v.elements) assert.ok(EA.ELEMENTS[e], v.id + ' ' + e); }
  assert.equal(ARCH.BUILTIN.filter(v => v.source.startsWith('TOGAF')).length, 8);
  assert.equal(ARCH.BUILTIN.filter(v => v.source.startsWith('ArchiMate')).length, 25);
});
ok('normalisers clean junk', () => {
  const v = ARCH.normViewpoint({ name: 5, technique: 'x', elements: ['A', 'A', 3, ''], concerns: 'no' });
  assert.equal(v.technique, 'diagram'); eq(v.elements, ['A']); eq(v.concerns, []); assert.ok(v.id);
  assert.equal(ARCH.normStakeholder({}).name, 'Stakeholder'); assert.equal(ARCH.normView({ name: 'x'.repeat(500) }).name.length, 80);
});
const types = [{ id: 't1', name: 'App', ea: { el: 'ApplicationComponent' } }, { id: 't2', name: 'Box', ea: { el: 'Node' } }, { id: 't3', name: 'Plain' }];
const tb = new Map(types.map(t => [t.id, t]));
const ents = [{ id: 'a', type: 't1', domain: 'application' }, { id: 'b', type: 't2', domain: 'technology' }, { id: 'c', type: 't3', domain: '' }, { id: 'd', type: '', eaEl: 'BusinessActor', domain: 'business' }];
ok('inScope: elements, categories, domains, empty', () => {
  const vp = ARCH.BUILTIN_BY_ID.get('bi:am-appstruct');
  eq(ents.filter(e => ARCH.inScope(vp, e, tb, EA)).map(e => e.id), ['a']);
  eq(ents.filter(e => ARCH.inScope(ARCH.normViewpoint({ types: ['t3'] }), e, tb, EA)).map(e => e.id), ['c']);
  eq(ents.filter(e => ARCH.inScope(ARCH.normViewpoint({ elements: ['Node'], types: ['t3'] }), e, tb, EA)).map(e => e.id), ['b', 'c']);
  eq(ents.filter(e => ARCH.inScope(ARCH.normViewpoint({ domains: ['business', '_none'] }), e, tb, EA)).map(e => e.id), ['c', 'd']);
  assert.equal(ents.filter(e => ARCH.inScope(ARCH.normViewpoint({}), e, tb, EA)).length, 4);
  assert.ok(ARCH.inScope(null, ents[0], tb, EA));
});
ok('coverage', () => {
  const m = { stakeholders: [{ id: 's1', name: 'CISO' }, { id: 's2', name: 'COO' }, { id: 's3', name: 'Idle' }],
    concerns: [{ id: 'c1', name: 'Risk', stakeholders: ['s1'] }, { id: 'c2', name: 'Cost', stakeholders: ['s2', 'gone'] }, { id: 'c3', name: 'Orphan', stakeholders: [] }],
    viewpoints: [{ id: 'p1', name: 'mine' }, { id: 'p2', name: 'unused' }],
    views: [{ id: 'w1', name: 'V1', viewpoint: 'p1', concerns: ['c1'] }, { id: 'w2', name: 'V2', viewpoint: 'nope', concerns: [] }, { id: 'w3', name: 'V3', viewpoint: 'bi:am-org', concerns: ['c1', 'zzz'] }] };
  const r = ARCH.coverage(m);
  eq(r.uncovered.map(x => x.id), ['c2', 'c3']); eq(r.covered.map(x => x.id), ['c1']);
  eq(r.concerns[1].stakeholders, ['s2']); eq(r.noStakeholder.map(x => x.id), ['c3']);
  eq(r.stakeholdersNoConcern.map(x => x.id), ['s3']); eq(r.stakeholdersUnserved.map(x => x.id), ['s2']);
  eq(r.viewsNoConcern.map(x => x.id), ['w2']); eq(r.viewsMissingViewpoint.map(x => x.id), ['w2']);
  eq(r.viewpointsUnused.map(x => x.id), ['p2']);
  const e = ARCH.coverage({}); assert.equal(e.concerns.length, 0);
});
ok('seed: adds once, dedupes by name, links stakeholders', () => {
  const st = [], co = []; let k = 0; const id = () => 'i' + (++k);
  const vp = ARCH.BUILTIN_BY_ID.get('bi:tg-security');
  const a = ARCH.seed(vp, st, co, id); assert.equal(st.length, 1); assert.equal(co.length, 2); assert.equal(a.length, 2); eq(co[0].stakeholders, [st[0].id]);
  const b = ARCH.seed(vp, st, co, id); assert.equal(st.length, 1); assert.equal(co.length, 2); eq(b, a);
  st[0].name = 'security ENGINEERS'; st.push(); const vp2 = { stakeholders: ['Security engineers', 'Auditors'], concerns: ['Only permitted parties get access'] };
  ARCH.seed(vp2, st, co, id); assert.equal(st.length, 2); assert.ok(co[0].stakeholders.length === 2);
});
console.log(n + ' passed');
