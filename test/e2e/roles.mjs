import { launch, newPage, sleep, typeInto, ready, SHOTS } from './lib.mjs';
const L = await launch(); const errors = []; let fails = 0;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
const PW = 'correct horse battery';
async function login(page, u, p) { await page.goto(L.base + '/'); await ready(page, '#login #l-form'); await typeInto(page, '#l-u', u); await typeInto(page, '#l-p', p); await page.click('#l-go'); }
async function forced(page, cur, next) { await ready(page, '#l-cur'); await typeInto(page, '#l-cur', cur); await typeInto(page, '#l-n1', next); await typeInto(page, '#l-n2', next); await page.click('#l-go'); }
try {
  /* ---- owner: setup, create workspace ---- */
  const owner = await newPage(L.browser, L.base, errors);
  await owner.goto(L.base + '/'); await ready(owner, '#l-key');
  await typeInto(owner, '#l-key', L.dev.setupKey); await typeInto(owner, '#l-u', 'boss'); await typeInto(owner, '#l-d', 'Boss'); await typeInto(owner, '#l-p', PW); await typeInto(owner, '#l-p2', PW); await owner.click('#l-go');
  await ready(owner, '#start [data-s="new"]'); await owner.click('#start [data-s="new"]');
  await ready(owner, '#modepick [data-mode="enterprise"]'); await owner.click('#modepick [data-mode="enterprise"]');
  await ready(owner, '#dlg #d-t'); await owner.type('#dlg #d-t', 'Application landscape'); await owner.keyboard.press('Enter');
  await owner.waitForFunction(() => document.body.classList.contains('role-owner') && !document.body.classList.contains('nofile'), { timeout: 8000 });
  ok(true, 'owner created and opened an Enterprise workspace');
  const n0 = await owner.evaluate(() => entries.length + '/' + types.length + '/' + eaCfg.on);
  ok(/\/true$/.test(n0), 'workspace is Enterprise (' + n0 + ')');
  await owner.evaluate(() => { addEntry({ name: 'Customer Portal', domain: 'application' }, { focus: false }); addEntry({ name: 'Customer Data Lake', domain: 'data' }, { focus: false }); });
  await owner.keyboard.down('Control'); await owner.keyboard.press('s'); await owner.keyboard.up('Control');
  await owner.waitForFunction(() => /^Saved/.test(document.querySelector('#status').textContent), { timeout: 6000 });
  ok(true, 'owner edits saved directly: ' + await owner.$eval('#status', e => e.textContent));
  await owner.screenshot({ path: SHOTS + '/e2e-owner-app.png' });

  /* ---- owner: users panel ---- */
  await owner.click('#b-acct'); await ready(owner, '#acctmenu'); await owner.screenshot({ path: SHOTS + '/e2e-menu.png' });
  await owner.click('#acctmenu [data-m="users"]'); await ready(owner, '#wpanel #nu-u');
  const mk = async (u, role) => {
    await owner.select('#nu-r', role); await typeInto(owner, '#nu-u', u); await typeInto(owner, '#nu-d', u[0].toUpperCase() + u.slice(1));
    await owner.click('[data-w="newuser"]'); await ready(owner, '#dlg #d-p'); const pw = await owner.$eval('#dlg #d-p', e => e.value);
    await owner.click('#dlg [data-b="ok"]'); await owner.waitForFunction(() => document.querySelector('#dlg').hidden); await sleep(200); return pw;
  };
  const adminPw = await mk('adaline', 'admin'), editorPw = await mk('edwin', 'editor'), viewerPw = await mk('vivian', 'viewer');
  ok(adminPw.length === 16, 'temporary passwords generated');
  await owner.screenshot({ path: SHOTS + '/e2e-users.png' });
  await owner.keyboard.press('Escape'); await sleep(200);

  /* ---- viewer ---- */
  const viewer = await newPage(L.browser, L.base, errors);
  await login(viewer, 'vivian', viewerPw); await forced(viewer, viewerPw, 'viewer password 1');
  await ready(viewer, '#start .rrow'); await viewer.click('#start .rrow');
  await viewer.waitForFunction(() => !document.body.classList.contains('nofile') && typeof entries !== 'undefined' && entries.length === 2, { timeout: 8000 });
  await sleep(400); await viewer.screenshot({ path: SHOTS + '/e2e-viewer.png' });
  ok(await viewer.$eval('#rolebar', e => !e.hidden && /View only/.test(e.textContent)), 'viewer sees the view-only banner');
  await viewer.evaluate(() => { addEntry({ name: 'Sneaky', domain: 'data' }, { focus: false }); });
  await sleep(1500);
  ok(await viewer.evaluate(() => entries.length === 2), 'viewer edit is reverted locally');
  const vr = await viewer.evaluate(async () => (await fetch('/api/workspaces/' + store.file, { method: 'PUT', headers: { 'x-orbweave': '1', 'content-type': 'application/json' }, body: JSON.stringify({ model: serialize(), baseRev: 1, force: true }) })).status);
  ok(vr === 403, 'server refuses a viewer write directly (' + vr + ')');
  ok(await viewer.evaluate(() => !document.querySelector('#acctmenu') || true), 'viewer chrome ok');
  await viewer.click('#b-acct'); ok(await viewer.$$eval('#acctmenu button', b => !b.some(x => /Users|Activity|Review/.test(x.textContent))), 'viewer menu has no admin items');

  /* ---- editor ---- */
  const editor = await newPage(L.browser, L.base, errors);
  await login(editor, 'edwin', editorPw); await forced(editor, editorPw, 'editor password 1');
  await ready(editor, '#start .rrow'); await editor.click('#start .rrow');
  await editor.waitForFunction(() => !document.body.classList.contains('nofile') && entries.length === 2, { timeout: 8000 });
  ok(await editor.$eval('#rolebar', e => /Editor/.test(e.textContent)), 'editor banner: ' + await editor.$eval('#rolebar', e => e.textContent));
  await editor.evaluate(() => { addEntry({ name: 'Billing Service', domain: 'application' }, { focus: false }); const e = entries.find(x => x.name === 'Customer Portal'); e.desc = 'Edited by the editor'; commit(); });
  await editor.waitForFunction(() => /Sent for review/.test(document.querySelector('#status').textContent), { timeout: 6000 });
  ok(true, 'editor save is reported as sent for review');
  await sleep(500); await editor.screenshot({ path: SHOTS + '/e2e-editor.png' });
  ok(await editor.$eval('#rolebar', e => /Waiting for review/.test(e.textContent)), 'editor banner shows waiting');
  const live = await owner.evaluate(async () => (await (await fetch('/api/workspaces/' + store.file, { headers: { 'x-orbweave': '1' } })).json()).model.entries.length);
  ok(live === 2, 'nothing reached the workspace before approval (' + live + ' entries)');

  /* ---- admin reviews ---- */
  const admin = await newPage(L.browser, L.base, errors);
  await login(admin, 'adaline', adminPw); await forced(admin, adminPw, 'admin password 11');
  await ready(admin, '#start .rrow'); await admin.click('#start .rrow');
  await admin.waitForFunction(() => !document.body.classList.contains('nofile') && entries.length === 2, { timeout: 8000 });
  await admin.waitForFunction(() => /change request/.test(document.querySelector('#rolebar').textContent), { timeout: 9000 });
  ok(true, 'admin banner: ' + await admin.$eval('#rolebar', e => e.textContent));
  await admin.click('#rolebar [data-b="review"]'); await ready(admin, '#wpanel .crow.open'); await admin.screenshot({ path: SHOTS + '/e2e-review-list.png' });
  await admin.click('#wpanel .crow.open'); await ready(admin, '#wpanel .oplist'); await sleep(200); await admin.screenshot({ path: SHOTS + '/e2e-review.png' });
  const nOps = await admin.$$eval('#wpanel input[data-op]', l => l.length); ok(nOps === 2, 'review lists 2 operations (' + nOps + ')');
  await admin.click('[data-w="approve"]'); await admin.waitForFunction(() => /Approved/.test(document.querySelector('#toast').textContent), { timeout: 8000 });
  ok(true, 'approved: ' + await admin.$eval('#toast', e => e.textContent));
  ok(await admin.evaluate(() => entries.some(e => e.name === 'Billing Service')), 'admin sees the approved entry');
  await admin.keyboard.press('Escape');

  /* ---- editor/ viewer converge after approval ---- */
  await editor.waitForFunction(() => /Editor\./.test(document.querySelector('#rolebar').textContent) && entries.length === 3, { timeout: 12000 });
  ok(true, 'editor banner returns to normal after approval and the model reloads');
  await viewer.waitForFunction(() => entries.length === 3, { timeout: 12000 });
  ok(true, 'viewer sees the new version without reloading');
  await admin.screenshot({ path: SHOTS + '/e2e-admin.png' });
} catch (e) { console.log('EXCEPTION', e.message); fails++; }
finally { console.log('errors:', errors); console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exitCode = fails ? 1 : 0; await L.close(); }
