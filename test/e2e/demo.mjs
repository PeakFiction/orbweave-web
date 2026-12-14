/* The example file examples/Bean and Byte - views and viewpoints.orbweave imports, and each view shows what its note says. */
import path from 'node:path';
import { sleep, ready, boot } from './setup.mjs';
let fails = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
const L = await boot(); const o = L.owner;
const file = path.resolve('examples/Bean and Byte - views and viewpoints.orbweave');
try {
  await o.evaluate(() => openFlow('')); await ready(o, '#start [data-sx="orbimp"]');
  const [ch] = await Promise.all([o.waitForFileChooser(), o.click('#start [data-sx="orbimp"]')]); await ch.accept([file]);
  await ready(o, '#dlg #d-n'); await o.click('#dlg [data-b="ok"]');
  await o.waitForFunction(() => typeof entries !== 'undefined' && entries.length === 25 && !document.body.classList.contains('nofile'), { timeout: 10000 });
  ok(await o.evaluate(() => eaCfg.on && stakeholders.length === 5 && concerns.length === 6 && viewpoints.length === 1 && views.length === 6), 'imports as an Enterprise workspace with 5 stakeholders, 6 concerns, 1 own viewpoint, 6 views');
  ok(await o.evaluate(() => entries.every(e => e.type === 't-note' || e.eaEl || (typeById.get(e.type) && typeById.get(e.type).ea && typeById.get(e.type).ea.el))), 'every entry has an ArchiMate element');
  ok(await o.evaluate(() => entries.reduce((n, e) => n + e.links.length, 0)) === 31, 'all 31 connections came across (none blocked by the ArchiMate rules)');
  const expect = { 'Who does what': 8, 'How the software fits together': 11, 'Where it runs': 8, 'Card data exposure': 4, 'Where customer data goes': 12, 'What supports ordering': 9 };
  await ready(o, '#archbar #ab-sel');
  for (const [name, n] of Object.entries(expect)) {
    const id = await o.evaluate(nm => views.find(v => v.name === nm).id, name);
    await o.select('#archbar #ab-sel', id); await sleep(450);
    const got = await o.evaluate(() => entries.filter(e => e.vis).length);
    ok(got === n, `view "${name}" shows ${got} of 25 (expected ${n})`);
  }
  await o.select('#archbar #ab-sel', ''); await sleep(400);
  ok(await o.evaluate(() => entries.filter(e => e.vis).length) === 25, 'None shows everything');
  await o.screenshot({ path: '/tmp/demo-all.png' });
  await o.evaluate(() => arOpen('coverage')); await sleep(400);
  ok(await o.$eval('#mbox', e => /Is loyalty data deleted on time\?/.test(e.textContent) && /5\s*of\s*6|1\s*have no view/.test(e.textContent)), 'Coverage flags the one concern with no view');
  await o.screenshot({ path: '/tmp/demo-coverage.png' });
  const bad = L.errors.filter(e => !/status of 401/.test(e)); ok(bad.length === 0, 'no page or network errors' + (bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''));
} catch (e) { console.log('FAIL', e && e.stack || e); fails++; }
finally { await L.close(); }
console.log(fails ? 'FAILURES: ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
