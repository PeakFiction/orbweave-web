import { boot, sleep, typeInto, ready } from './setup.mjs';
import { SHOTS } from './lib.mjs';
let fails = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
const L = await boot(); const o = L.owner;
const vis = p => p.evaluate(() => entries.filter(e => e.vis).length);
const saved = p => p.waitForFunction(() => /^Saved/.test(document.querySelector('#status').textContent), { timeout: 8000 });
try {
  /* three entries: give them ArchiMate elements directly (the setup made them without categories) */
  await o.evaluate(() => { const m = { 'Customer Portal': 'ApplicationComponent', 'Customer Data Lake': 'DataObject', 'Core Banking': 'ApplicationComponent' };
    for (const e of entries) e.eaEl = m[e.name] || ''; recomputeVis(); commit(); });
  ok(await o.$eval('#h-lens .hh span', e => e.textContent) === 'Filters', 'the sidebar section is called Filters');
  ok(await o.$$eval('#h-lens .lchip', b => b.some(x => x.textContent === 'Everything')) && await o.$('#h-lens [data-hud="arch"]') !== null, 'built-in filters are still there, with a link to viewpoints and views');

  /* ---- Settings -> Viewpoints ---- */
  await o.click('#b-set'); await ready(o, '#mbox [data-stab="arch"]');
  ok(await o.$$eval('#mbox [data-stab]', b => b.map(x => x.textContent).includes('Filters') && !b.map(x => x.textContent).includes('Views')), 'the settings tab for the old views is called Filters');
  await o.click('#mbox [data-stab="arch"]'); await ready(o, '#mbox [data-aradd="st"]');
  await o.click('#mbox [data-aradd="st"]'); await sleep(250);
  await o.keyboard.type('Security officer'); await sleep(100);
  await o.click('#mbox [data-aradd="co"]'); await sleep(250);
  await o.keyboard.type('Who can reach customer data'); await sleep(100);
  await o.click('#mbox [data-artog="co"]'); await sleep(200); /* the only stakeholder chip */
  ok(await o.evaluate(() => stakeholders.length === 1 && stakeholders[0].name === 'Security officer' && concerns.length === 1 && concerns[0].stakeholders.length === 1), 'a stakeholder and a concern were added and linked');
  await o.click('#mbox [data-aradd="co"]'); await sleep(250); await o.keyboard.type('Cost of change'); await sleep(100);

  await o.screenshot({ path: SHOTS + '/e2e-registry.png' });
  await o.click('#mbox [data-arsub="coverage"]'); await sleep(250);
  ok(await o.$eval('#mbox .eastats', e => /2\s*concerns/.test(e.textContent) && /2\s*have no view/.test(e.textContent)), 'coverage starts with both concerns uncovered');

  await o.click('#mbox [data-arsub="viewpoints"]'); await ready(o, '#mbox [data-arselvp]');
  const names = await o.$$eval('#mbox [data-arselvp]', b => b.map(x => x.textContent));
  ok(names.includes('Information structure') && names.includes('Enterprise security') && names.length === 33, 'all 33 built-in viewpoints are listed (' + names.length + ')');
  await o.click('#mbox [data-arselvp="bi:am-info"]'); await sleep(200);
  ok(await o.$eval('#mbox .scroll', e => /1 of your 3 entries fit/.test(e.textContent)), 'the Information structure viewpoint fits exactly the data entry');
  await o.screenshot({ path: SHOTS + '/e2e-viewpoints-library.png' });
  await o.click('#mbox [data-armkview="bi:am-info"]'); await ready(o, '#mbox [data-arf="vw.name"]');
  ok(await o.$eval('#mbox [data-arf="vw.name"]', e => e.value) === 'Information structure', 'making a view from a viewpoint opens it on the Views page');
  await o.$eval('#mbox [data-arf="vw.name"]', e => { e.select(); }); await o.keyboard.type('Data for security');
  await o.click('#mbox [data-artog="vw"][data-v="' + await o.evaluate(() => concerns[0].id) + '"]'); await sleep(200);
  await o.screenshot({ path: SHOTS + '/e2e-view-editor.png' });
  await o.click('#mbox [data-arsub="coverage"]'); await sleep(250);
  ok(await o.$eval('#mbox .eastats', e => /1\s*have a view/.test(e.textContent) && /1\s*have no view/.test(e.textContent)), 'coverage now shows one concern answered and one not');
  ok(await o.$eval('#mbox .scroll', e => /Cost of change/.test(e.textContent)), 'the unanswered concern is named');
  await o.screenshot({ path: SHOTS + '/e2e-settings-coverage.png' });

  /* ---- your own viewpoint, by category ---- */
  await o.click('#mbox [data-arsub="viewpoints"]'); await o.click('#mbox [data-arnewvp]'); await ready(o, '#mbox [data-arf="vp.name"]');
  await o.$eval('#mbox [data-arf="vp.name"]', e => e.select()); await o.keyboard.type('Applications only');
  await o.click('#mbox input[data-artog="vp"][data-f="elements"][data-v="ApplicationComponent"]'); await sleep(150);
  ok(await o.$eval('#mbox .scroll', e => /2 of your 3 entries fit/.test(e.textContent)) || await o.evaluate(() => viewpoints[0].elements.includes('ApplicationComponent')), 'a viewpoint of your own can pick ArchiMate elements');
  await o.click('#mbox [data-armkview]'); await ready(o, '#mbox [data-arf="vw.name"]');
  ok(await o.evaluate(() => views.length === 2 && views[1].viewpoint === viewpoints[0].id), 'a second view uses the new viewpoint');

  /* ---- apply the first view ---- */
  await o.click('#mbox [data-arselvw="' + await o.evaluate(() => views[0].id) + '"]'); await sleep(150);
  await o.click('#mbox [data-arshow]'); await o.waitForFunction(() => document.querySelector('#modal').hidden, { timeout: 6000 }); await sleep(400);
  ok(await vis(o) === 1, 'showing the view leaves one entry on the map');
  ok(await o.$eval('#archbar', e => !e.hidden && /1 of 3/.test(e.textContent) && /Information structure/.test(e.textContent)), 'the view bar says what is shown');
  await o.screenshot({ path: SHOTS + '/e2e-view-applied.png' });
  await o.click('#seg [data-v="index"]'); await sleep(500);
  ok(await o.$$eval('#ix-body tr.r', r => r.length) === 1, 'the Index lists only the entry in the view');
  ok(await o.$$eval('#index .tab', t => t.some(x => /^Coverage/.test(x.textContent))), 'the Index has a Coverage tab');
  await o.click('#index [data-tab="coverage"]'); await sleep(300);
  ok(await o.$eval('#ix-body', e => /Cost of change/.test(e.textContent)), 'the Index Coverage tab lists the concern with no view');
  await o.screenshot({ path: SHOTS + '/e2e-coverage.png' });
  await o.click('#index [data-tab="entries"]'); await o.select('#archbar #ab-sel', ''); await sleep(500);
  ok(await vis(o) === 3 && await o.$$eval('#ix-body tr.r', r => r.length) === 3, 'choosing None brings everything back');
  await o.click('#seg [data-v="map"]'); await o.select('#archbar #ab-sel', await o.evaluate(() => views[1].id)); await sleep(500);
  ok(await vis(o) === 2, 'the second view shows the two application entries');
  await o.click('#counts [data-hud="unfilter"]'); await sleep(400);
  ok(await vis(o) === 3 && await o.$eval('#ab-sel', e => e.value) === '', '"show all" clears the view too');

  /* ---- it saved to the server, and a reload brings it back ---- */
  await o.keyboard.down('Control'); await o.keyboard.press('s'); await o.keyboard.up('Control'); await saved(o);
  const srv = await o.evaluate(async () => { const r = await (await fetch('/api/workspaces/' + store.file, { headers: { 'x-orbweave': '1' } })).json(); const m = r.model || r.workspace && r.workspace.model || r; return { v: (m.views || []).length, p: (m.viewpoints || []).length, c: (m.concerns || []).length, s: (m.stakeholders || []).length }; });
  ok(srv.v === 2 && srv.p === 1 && srv.c === 2 && srv.s === 1, 'the server holds 1 stakeholder, 2 concerns, 1 viewpoint, 2 views: ' + JSON.stringify(srv));

  /* ---- hostile names are shown as text everywhere ---- */
  await o.evaluate(() => { const x = '<img src=x onerror="window.__xss=1">'; stakeholders.push(ARCH.normStakeholder({ name: x, role: x })); concerns.push(ARCH.normConcern({ name: x, stakeholders: [stakeholders[1].id] }));
    viewpoints.push(ARCH.normViewpoint({ name: x, desc: x, guidance: x })); views.push(ARCH.normView({ name: x, viewpoint: viewpoints[1].id, concerns: [concerns[2].id], note: x })); renderHud(); });
  for (const sub of ['registry', 'viewpoints', 'views', 'coverage']) { await o.evaluate(s => { AR.sub = s; AR.vp = viewpoints[1].id; AR.vw = views[2].id; openSettings('arch'); }, sub); await sleep(250); await o.evaluate(() => closeModal()); }
  await o.click('#seg [data-v="index"]'); await o.click('#index [data-tab="coverage"]'); await sleep(250); await o.click('#seg [data-v="map"]');
  ok(await o.evaluate(() => window.__xss === undefined && !document.querySelector('#archbar img, #mbox img, #ix-body img')), 'script in a stakeholder, concern, viewpoint or view name stays text');
  await o.evaluate(() => { stakeholders.pop(); concerns.pop(); viewpoints.pop(); views.pop(); renderHud(); });

  /* ---- a viewer can look through a view but not change the registry ---- */
  const v = await L.mkUser('Vera', 'vera@example.com', 'Viewer');
  await ready(v, '#archbar'); ok(await v.$eval('#archbar', e => !e.hidden && e.querySelectorAll('option').length === 3), 'a viewer sees the saved views in the bar');
  await v.select('#archbar #ab-sel', await v.evaluate(() => views[0].id)); await sleep(400);
  ok(await vis(v) === 1, 'and can look at the workspace through one');
  const before = await v.evaluate(() => stakeholders.length);
  await v.evaluate(() => { stakeholders.push(ARCH.normStakeholder({ name: 'Sneaky' })); commit(); }); await sleep(1500);
  const after = await o.evaluate(async () => { const r = await (await fetch('/api/workspaces/' + store.file, { headers: { 'x-orbweave': '1' } })).json(); const m = r.model || r; return (m.stakeholders || []).length; });
  ok(before === 1 && after === 1, 'a viewer’s attempt to add a stakeholder does not reach the workspace');
} catch (e) { console.log('EXCEPTION', e.stack || e.message); fails++; }
finally { console.log('errors:', L.errors); console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exitCode = fails ? 1 : 0; await L.close(); }
