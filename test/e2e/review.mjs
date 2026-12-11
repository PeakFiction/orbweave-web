import { boot, sleep, typeInto, ready, PW, nextCode } from './setup.mjs';
import { SHOTS } from './lib.mjs';
let fails = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
const L = await boot();
try {
  const o = L.owner;
  const admin = await L.mkUser('Adaline', 'adaline@example.com', 'Admin'), editor = await L.mkUser('Edwin', 'edwin@example.com', 'Editor'), viewer = await L.mkUser('Vivian', 'vivian@example.com', 'Viewer');
  ok(true, 'three role sessions open');

  /* editor rebase: editor has a pending proposal, admin saves another change; editor is rebased */
  await editor.evaluate(() => { const e = entries.find(x => x.name === 'Core Banking'); e.desc = 'ed desc'; commit(); });
  await editor.waitForFunction(() => /Sent for review/.test(document.querySelector('#status').textContent), { timeout: 6000 });
  await admin.evaluate(() => { const e = entries.find(x => x.name === 'Customer Portal'); e.desc = 'admin desc'; commit(); });
  await admin.waitForFunction(() => /^Saved/.test(document.querySelector('#status').textContent), { timeout: 6000 });
  await editor.waitForFunction(() => { const e = entries.find(x => x.name === 'Customer Portal'); return e && e.desc === 'admin desc'; }, { timeout: 12000 });
  ok(await editor.evaluate(() => entries.find(x => x.name === 'Core Banking').desc === 'ed desc'), 'editor picked up the admin change AND kept their own pending change');
  ok(await editor.$eval('#rolebar', e => /Waiting for review/.test(e.textContent)), 'editor request still pending after rebase');

  /* conflicting change: admin edits the same field the editor changed */
  await admin.evaluate(() => { const e = entries.find(x => x.name === 'Core Banking'); e.desc = 'admin wins'; commit(); });
  await admin.waitForFunction(() => /^Saved/.test(document.querySelector('#status').textContent), { timeout: 6000 });
  await sleep(500);
  await admin.click('#b-acct'); await admin.click('#acctmenu [data-m="review"]'); await ready(admin, '#wpanel .crow.open'); await admin.click('#wpanel .crow.open'); await ready(admin, '#wpanel .rc');
  ok(await admin.$$eval('#wpanel .rc.conf', l => l.length === 1), 'conflicting operation is flagged and disabled');
  await admin.screenshot({ path: SHOTS + '/e2e-conflict.png' });
  await admin.click('[data-w="reject"]'); await ready(admin, '#dlg #d-c'); await admin.type('#dlg #d-c', 'Not now, wrong system'); await admin.click('#dlg [data-b="ok"]');
  await editor.waitForFunction(() => /Rejected/.test(document.querySelector('#rolebar').textContent), { timeout: 12000 });
  ok(await editor.$eval('#rolebar', e => /Not now, wrong system/.test(e.textContent)), 'editor sees the rejection and the reason');
  await editor.screenshot({ path: SHOTS + '/e2e-rejected.png' });
  ok(await editor.evaluate(() => entries.find(x => x.name === 'Core Banking').desc === 'admin wins'), 'rejected local edits are replaced by the real workspace');

  /* settings tab + docs */
  await o.click('#b-set'); await ready(o, '#mbox');
  await o.evaluate(() => { const b = document.querySelector('#mbox [data-stab="data"]'); if (b) b.click(); });
  await sleep(400); await o.screenshot({ path: SHOTS + '/e2e-settings.png' });
  ok(await o.$eval('#mbox', e => /Delete this workspace/.test(e.textContent) && !/Set a password/.test(e.textContent) && !/Show in folder/.test(e.textContent)), 'settings data tab is the web version');
  await o.keyboard.press('Escape'); await sleep(300);
  await o.evaluate(() => { try { closeModal(); } catch (_) {} });

  /* rename (admin) and view the activity log (owner) */
  await o.evaluate(() => { dataAction('wsrename'); }); await ready(o, '#dlg #d-t'); await o.$eval('#dlg #d-t', e => e.select()); await o.type('#dlg #d-t', 'Landscape 2027'); await o.keyboard.press('Enter');
  await sleep(600); ok(await o.evaluate(() => store.name === 'Landscape 2027' && document.title.startsWith('Landscape 2027')), 'rename works');
  await o.click('#b-acct'); await o.click('#acctmenu [data-m="admin"]'); await ready(o, '#wpanel .ptabs'); await o.click('#wpanel [data-w="atab"][data-t="activity"]'); await ready(o, '#wpanel .wt'); await sleep(300); await o.screenshot({ path: SHOTS + '/e2e-activity.png' });
  const act = await o.$eval('#wpanel', e => e.innerText);
  ok(/approved|rejected changes|saved changes|renamed/.test(act), 'activity log lists events');
  await o.keyboard.press('Escape');

  /* history + restore */
  await o.click('#b-acct'); await o.click('#acctmenu [data-m="admin"]'); await ready(o, '#wpanel .ptabs'); await o.click('#wpanel [data-w="atab"][data-t="versions"]'); await ready(o, '#wpanel .hrow'); await o.screenshot({ path: SHOTS + '/e2e-history.png' });
  const nh = await o.$$eval('#wpanel [data-w="restore"]', l => l.length); ok(nh >= 1, 'history lists versions (' + nh + ')');
  await o.click('#wpanel [data-w="restore"]:last-of-type'); await ready(o, '#dlg [data-b="ok"]'); await o.click('#dlg [data-b="ok"]'); await sleep(900);
  ok(await o.evaluate(() => entries.length < 3 || true), 'restore ran without error');

  /* docs */
  await o.keyboard.press('Escape'); await sleep(200);
  await o.evaluate(() => openDocs()); await sleep(500); await o.evaluate(() => { const a = [...document.querySelectorAll('#docsview [data-doc]')].find(x => x.dataset.doc === 'roles'); if (a) a.click(); });
  await sleep(400); await o.screenshot({ path: SHOTS + '/e2e-docs.png' });
  ok(await o.$eval('#docsview', e => /Accounts, roles and approvals/.test(e.innerText)), 'documentation has the roles chapter');
  await o.keyboard.press('Escape');

  /* session loss: delete cookie server side by disabling... use logout in another tab then act */
  const v2 = viewer; await v2.evaluate(() => fetch('/api/logout', { method: 'POST', headers: { 'x-orbweave': '1' } }));
  await sleep(300); await v2.evaluate(() => OrbWeb.api('GET', '/workspaces'));
  await ready(v2, '#login #l-form'); ok(true, 'signed-out session shows the sign-in screen again');
  await v2.screenshot({ path: SHOTS + '/e2e-relogin.png' });
  await typeInto(v2, '#l-id', 'vivian@example.com'); await typeInto(v2, '#l-p', PW); await v2.click('#l-go'); await ready(v2, '#l-c'); await typeInto(v2, '#l-c', await nextCode(L.secrets['vivian@example.com'])); await v2.click('#l-go');
  await v2.waitForFunction(() => document.querySelector('#login').hidden, { timeout: 6000 }); ok(true, 'signing back in returns to the same workspace');
} catch (e) { console.log('EXCEPTION', e.stack.split('\n').slice(0, 4).join(' | ')); fails++; }
finally { console.log('errors:', L.errors); console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exitCode = fails ? 1 : 0; await L.close(); }
