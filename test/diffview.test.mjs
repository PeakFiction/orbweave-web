import assert from 'node:assert/strict';
import '../public/web/diffview.js';
import { diffModel, applyOps, buildView, statsOf } from '../netlify/lib/changes.mjs';
const { OrbDiff } = globalThis;
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const clone = o => JSON.parse(JSON.stringify(o));
const model = () => ({ app: 'orbweave', v: 1, types: [{ id: 't1', name: 'Server', color: '#112233' }], relations: [{ id: 'r1', name: 'realizes', color: '#abcdef' }, { id: 'r2', name: 'serves' }], lenses: [], choices: {}, ea: {},
  entries: [{ id: 'a', name: 'Portal <b>', domain: 'application', type: 't1', links: [{ id: 'L1', to: 'b', rel: 'r1' }, { id: 'L2', to: 'c', rel: 'r2' }] },
            { id: 'b', name: 'Lake', domain: '', links: [] }, { id: 'c', name: 'Ledger', domain: 'data', links: [] }] });
const run = mut => { const a = model(), b = clone(a); mut(b); const ops = diffModel(a, b); const r = applyOps(a, ops); return { ops, view: buildView(a, r.model, ops), r }; };

t('reversal: one picture, cards say what happened, the two sides are grouped', () => {
  const { ops, view } = run(m => { const l = m.entries[0].links.shift(); m.entries[1].links.push({ ...l, to: 'a' }); });
  const cs = OrbDiff.cards(ops, view, { selected: new Set([0, 1]) });
  const text = cs.map(c => c.html).join(' ');
  assert.match(text, /Direction reversed/); assert.match(text, /goes together with/); assert.ok(OrbDiff.groups(view).get(0).length === 2);
  assert.ok(!text.includes('<b>Portal <b>')); assert.ok(text.includes('Portal &lt;b&gt;'));
  for (const mode of ['changes', 'before', 'after']) { const svg = OrbDiff.mapSVG(view, { mode, active: () => true }); assert.match(svg, /^<svg/); assert.ok(!svg.includes('<b>Portal')); }
  const svg = OrbDiff.mapSVG(view, { mode: 'changes', active: () => true }); assert.match(svg, /realizes ⇄/); assert.match(svg, /stroke-dasharray/);
});
t('left-out operations are drawn as skipped; before/after modes honour them', () => {
  const { ops, view } = run(m => { m.entries[2].name = 'General Ledger'; });
  const on = OrbDiff.mapSVG(view, { mode: 'changes', active: () => true }), off = OrbDiff.mapSVG(view, { mode: 'changes', active: () => false });
  assert.match(on, /oe-n edit/); assert.match(off, /oe-n skip/); assert.match(off, /left out/);
  assert.match(OrbDiff.mapSVG(view, { mode: 'before' }), /Ledger/); assert.ok(!/General Ledger/.test(OrbDiff.mapSVG(view, { mode: 'before' })));
});
t('added and removed entries, domain change and a conflict render', () => {
  const { ops, view } = run(m => { m.entries.push({ id: 'n', name: 'New one', domain: 'business', links: [{ id: 'L9', to: 'c', rel: 'r2' }] }); m.entries.splice(1, 1); m.entries[0].domain = 'data'; });
  const cs = OrbDiff.cards(ops, view, { selected: new Set(ops.map((_, i) => i)), conflicts: new Map([[0, 'because "x" <i>']]) });
  const text = cs.map(c => c.html).join(' '); assert.match(text, /New<\/span> <span class="rk">Entry/); assert.match(text, /Removed/); assert.match(text, /Domain/); assert.match(text, /Cannot be applied: because &quot;x&quot; &lt;i&gt;/);
  assert.match(OrbDiff.mapSVG(view, { mode: 'changes', active: () => true }), /oe-n add/);
});
t('settings-only change has cards but no map; headline reads as a sentence', () => {
  const { ops, view } = run(m => { m.relations[0].name = 'realises'; });
  assert.equal(OrbDiff.mapSVG(view, {}), ''); assert.match(OrbDiff.cards(ops, view)[0].html, /Connection type/);
  assert.equal(OrbDiff.headline(statsOf(ops), 'Edwin'), 'Edwin changed 1 setting, category, connection type or view.');
  assert.equal(OrbDiff.headline({ added: 1, edited: 2, deleted: 0, connReversed: 1, other: 0 }, 'Ana'), 'Ana added 1 entry, changed 2 entries and reversed 1 connection.');
});
t('many entries: layout stays inside a sane box and is deterministic', () => {
  const a = model(); for (let i = 0; i < 40; i++) a.entries.push({ id: 'x' + i, name: 'Entry number ' + i, domain: ['business', 'application', 'data', 'technology'][i % 4], links: [] });
  const b = clone(a); b.entries.forEach((e, i) => { if (i % 3 === 0) e.desc = 'changed'; });
  const ops = diffModel(a, b); const v1 = buildView(a, applyOps(a, ops).model, ops), v2 = buildView(a, applyOps(a, ops).model, ops);
  assert.equal(OrbDiff.mapSVG(v1, { mode: 'changes', active: () => true }), OrbDiff.mapSVG(v2, { mode: 'changes', active: () => true }));
  const box = OrbDiff.layout(v1).box; assert.ok(box[2] > 200 && box[2] < 3000 && box[3] > 100 && box[3] < 3000, JSON.stringify(box));
});
console.log(`diffview: ${n} passed`);
