import { boot, sleep, ready } from './setup.mjs';
import { SHOTS } from './lib.mjs';
let fails = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
const save = async p => { await p.keyboard.down('Control'); await p.keyboard.press('s'); await p.keyboard.up('Control'); await p.waitForFunction(() => /^Saved/.test(document.querySelector('#status').textContent), { timeout: 6000 }); };
const L = await boot();
try {
  const o = L.owner;
  await o.evaluate(() => {
    const by = n => entries.find(x => x.name === n);
    addEntry({ name: 'Order Management', domain: 'application' }, { focus: false }); addEntry({ name: 'Place order', domain: 'business' }, { focus: false }); addEntry({ name: 'Invoice', domain: 'data' }, { focus: false });
    addEntry({ name: 'Legacy Mainframe', domain: 'technology' }, { focus: false }); addEntry({ name: 'Unsorted note' }, { focus: false });
    const link = (a, b, rid) => { by(a).links.push({ id: 'l' + Math.random().toString(36).slice(2, 8), to: by(b).id, rel: rid, note: '', d: {} }); };
    link('Customer Portal', 'Order Management', 'r-ea-serving'); link('Order Management', 'Invoice', 'r-ea-access'); link('Customer Data Lake', 'Customer Portal', 'r-ea-realization'); link('Order Management', 'Legacy Mainframe', 'r-ea-serving');
    entries.forEach(touch); derive(); commit();
  });
  await save(o);
  const admin = await L.mkUser('Adaline', 'adaline@example.com', 'Admin'), editor = await L.mkUser('Edwin', 'edwin@example.com', 'Editor');
  /* the editor: reverse a not-allowed connection, put the unsorted note in a domain, rename one, add one with a connection, delete one */
  await editor.evaluate(() => {
    const by = n => entries.find(x => x.name === n);
    const lid = by('Customer Data Lake').links[0].id; reverseLink(lid);
    by('Unsorted note').domain = 'business'; touch(by('Unsorted note'));
    const cb = by('Core Banking'); cb.name = 'Core Banking Platform'; cb.desc = 'The system of record for accounts.'; touch(cb);
    const n = addEntry({ name: 'Fraud Scoring', domain: 'application' }, { focus: false }); n.links.push({ id: 'lnew1', to: by('Order Management').id, rel: 'r-ea-serving', note: '', d: {} });
    const doomed = by('Legacy Mainframe'); deleteEntry(doomed.id);
    derive(); commit();
  });
  await editor.waitForFunction(() => /Sent for review/.test(document.querySelector('#status').textContent), { timeout: 8000 });
  await sleep(500);
  /* the editor can read their own request, read-only */
  await editor.click('#rolebar [data-b="mine"]'); await ready(editor, '#wpanel .crow.open'); await editor.screenshot({ path: SHOTS + '/r2-editor-list.png' });
  await editor.click('#wpanel .crow.open'); await ready(editor, '#wpanel .rc'); await sleep(300);
  ok(await editor.$$eval('#wpanel input[data-op]', l => l.length === 0), 'editor view has no tick boxes');
  ok(await editor.$eval('#wpanel', e => /Direction reversed/.test(e.innerText)), 'editor sees the reversal in words');
  await editor.screenshot({ path: SHOTS + '/r2-editor-detail.png' });
  await editor.keyboard.press('Escape');
  /* the admin reviews */
  await admin.reload(); await ready(admin, '#rolebar [data-b="review"]'); await admin.click('#rolebar [data-b="review"]'); await ready(admin, '#wpanel .crow.open');
  await admin.screenshot({ path: SHOTS + '/r2-list.png' });
  await admin.click('#wpanel .crow.open'); await ready(admin, '#wpanel .oemap'); await sleep(400);
  await admin.screenshot({ path: SHOTS + '/r2-changes.png' });
  const info = await admin.evaluate(() => ({ cards: document.querySelectorAll('#wpanel .rc').length, nodes: document.querySelectorAll('#wpanel .oemap [data-node]').length, head: document.querySelector('#wpanel .rsent').textContent, appr: document.querySelector('#rapprove').textContent, text: document.querySelector('#wpanel .rlist').innerText }));
  console.log(JSON.stringify(info.head), info.appr, info.cards, info.nodes);
  ok(/reversed 1 connection/.test(info.head), 'headline mentions the reversed connection');
  ok(info.nodes >= 6, 'map shows the touched entries and their neighbours');
  ok(/Direction reversed/.test(info.text) && /Domain/.test(info.text) && /Core Banking Platform/.test(info.text), 'cards describe domain change, rename and reversal');
  await admin.click('[data-w="mapmode"][data-mode="before"]'); await sleep(200); await admin.screenshot({ path: SHOTS + '/r2-before.png' });
  await admin.click('[data-w="mapmode"][data-mode="after"]'); await sleep(200); await admin.screenshot({ path: SHOTS + '/r2-after.png' });
  await admin.click('[data-w="mapmode"][data-mode="changes"]');
  /* untick a card: the picture greys it, the button count follows, partners travel together */
  const firstCb = await admin.$('#wpanel input[data-op]'); await firstCb.click(); await sleep(200);
  ok(await admin.$eval('#rapprove', e => /Approve \d+ of \d+/.test(e.textContent)), 'unticking updates the approve button');
  await admin.screenshot({ path: SHOTS + '/r2-unticked.png' });
  await admin.click('[data-w="selall"]'); await sleep(100);
  const grouped = await admin.evaluate(() => { const g = [...document.querySelectorAll('#wpanel input[data-grp]')][0]; if (!g) return null; g.click(); return [...document.querySelectorAll('#wpanel input[data-grp="' + g.dataset.grp + '"]')].map(x => x.checked); });
  ok(grouped && grouped.length === 2 && grouped.every(v => v === false), 'both sides of a reversed connection untick together');
  await admin.click('[data-w="selall"]');
  await admin.click('#wpanel .oemap [data-node]'); await sleep(200); ok(await admin.$$eval('#wpanel .rc.hl', l => l.length === 1), 'clicking a map node highlights its card');
  await admin.click('[data-w="approve"]'); await sleep(1200);
  const res = await admin.evaluate(() => ({ names: entries.map(x => x.name), rev: (() => { const d = entries.find(x => x.name === 'Customer Data Lake'); const p = entries.find(x => x.name === 'Customer Portal'); return { dl: d.links.length, pl: p.links.map(l => l.rel + '>' + (entries.find(e => e.id === l.to) || {}).name) }; })() }));
  console.log(JSON.stringify(res));
  ok(res.names.includes('Core Banking Platform') && res.names.includes('Fraud Scoring') && !res.names.includes('Legacy Mainframe'), 'approval applied rename, addition and deletion');
  ok(res.rev.dl === 0 && res.rev.pl.some(x => x.startsWith('r-ea-realization>Customer Data Lake')), 'approval applied the reversal');
  console.log('page errors:', L.errors.slice(0, 5)); ok(L.errors.length === 0, 'no page errors');
} catch (e) { console.error('ERR', e); fails++; } finally { await L.close(); }
process.exit(fails ? 1 : 0);
