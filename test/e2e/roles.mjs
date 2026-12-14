import { boot, sleep, typeInto, ready, enroll, PW, codeAt } from './setup.mjs';
import { SHOTS } from './lib.mjs';
let fails = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
const L = await boot(); const owner = L.owner;
if (process.env.TRACE) { const orig = L.page; L.page = async () => { const p = await orig(); p.on('response', async r => { if (r.url().includes('/api/') && r.status() >= 400) console.log('  http', r.status(), r.request().method(), r.url().replace(/.*api/, ''), (await r.text().catch(() => '')).slice(0, 100), r.request().postData()); }); return p; }; }
const menu = async (page, key) => { await page.click('#b-acct'); await ready(page, '#acctmenu'); await page.click(`#acctmenu [data-m="${key}"]`); };
const text = (page, sel) => page.$eval(sel, e => e.textContent);
try {
  ok(true, 'owner signed up through the real form, enrolled an authenticator, saved recovery codes, created a workspace');
  ok(await owner.evaluate(() => document.body.classList.contains('role-owner')), 'owner has the owner view of their own workspace');

  /* ---- Owner page ---- */
  await menu(owner, 'owner'); await ready(owner, '#wpanel .stats');
  ok(/Owner/.test(await text(owner, '#wpanel h3')), 'Owner page opens');
  await owner.screenshot({ path: SHOTS + '/e2e-owner-page.png' });
  for (const t of ['accounts', 'workspaces', 'outbox', 'activity']) { await owner.click(`#wpanel [data-w="otab"][data-t="${t}"]`); await sleep(400); ok(await owner.$eval('#wpanel .ptabs .on', e => e.dataset.t) === t && !(await owner.$('#wpanel .werr')), 'Owner tab loads: ' + t); }
  await owner.keyboard.press('Escape'); await owner.click('#wpanel [data-w="close"]').catch(() => {});

  /* ---- invite three people from the superadmin page, one through the form ---- */
  await menu(owner, 'admin'); await ready(owner, '#wpanel #iv-e');
  ok(/Owner view/.test(await text(owner, '#wpanel h3')), 'owner sees the workspace admin page, labelled as owner view');
  await typeInto(owner, '#iv-e', 'vivian@example.com'); await owner.select('#iv-r', (await owner.$$eval('#iv-r option', o => o.find(x => x.textContent === 'Viewer').value)));
  await owner.click('[data-w="invite"]'); await owner.waitForFunction(() => /Invitation sent|Added/.test(document.querySelector('#toast').textContent), { timeout: 8000 });
  ok(true, 'invitation sent from the page: ' + await text(owner, '#toast'));
  ok(await owner.$eval('#wpanel', e => /vivian@example\.com/.test(e.textContent)), 'pending invitation is listed');
  await owner.screenshot({ path: SHOTS + '/e2e-admin-people.png' });
  await owner.keyboard.press('Escape');
  const viewer = await (async () => {   // vivian follows her emailed link
    let tok; for (let i = 0; i < 40 && !(tok = L.mail.link('vivian@example.com', 'invite')); i++) await sleep(100);
    const pg = await L.page(); await pg.goto(L.base + '/#invite=' + tok); await ready(pg, '#l-d');
    ok(/Join Application landscape/.test(await text(pg, '#login h2')), 'invitation landing names the workspace');
    await typeInto(pg, '#l-d', 'Vivian'); await typeInto(pg, '#l-p', PW); await typeInto(pg, '#l-p2', PW); await pg.click('#l-go');
    await L.firstSignIn(pg, 'vivian@example.com', PW);
    await ready(pg, '#start .rrow'); await pg.click('#start .rrow');
    await pg.waitForFunction(() => !document.body.classList.contains('nofile') && entries.length === 3, { timeout: 8000 }); return pg;
  })();
  const editor = await L.mkUser('Edwin', 'edwin@example.com', 'Editor'); const admin = await L.mkUser('Adaline', 'adaline@example.com', 'Admin');
  ok(true, 'editor and admin joined through their invitation emails');

  /* ---- viewer ---- */
  await sleep(400); await viewer.screenshot({ path: SHOTS + '/e2e-viewer.png' });
  ok(await viewer.$eval('#rolebar', e => !e.hidden && /View only/.test(e.textContent)), 'viewer sees the view-only banner');
  await viewer.evaluate(() => { addEntry({ name: 'Sneaky', domain: 'data' }, { focus: false }); }); await sleep(1500);
  ok(await viewer.evaluate(() => entries.length === 3), 'viewer edit is reverted locally');
  const vr = await viewer.evaluate(async () => (await fetch('/api/workspaces/' + store.file, { method: 'PUT', headers: { 'x-orbweave': '1', 'content-type': 'application/json' }, body: JSON.stringify({ model: serialize(), baseRev: 1, force: true }) })).status);
  ok(vr === 403, 'server refuses a viewer write directly (' + vr + ')');
  await viewer.click('#b-acct'); ok(await viewer.$$eval('#acctmenu button', b => !b.some(x => /Superadmin|Admin|Review|Owner/.test(x.textContent))), 'viewer menu has no admin items');
  await viewer.keyboard.press('Escape');

  /* ---- editor proposes ---- */
  ok(await editor.$eval('#rolebar', e => /Editor/.test(e.textContent)), 'editor banner: ' + await text(editor, '#rolebar'));
  await editor.evaluate(() => { addEntry({ name: 'Billing Service', domain: 'application' }, { focus: false }); const e = entries.find(x => x.name === 'Customer Portal'); e.desc = 'Edited by the editor'; commit(); });
  await editor.waitForFunction(() => /Sent for review/.test(document.querySelector('#status').textContent), { timeout: 6000 });
  ok(true, 'editor save is reported as sent for review');
  await sleep(500); ok(await editor.$eval('#rolebar', e => /Waiting for review/.test(e.textContent)), 'editor banner shows waiting');
  const live = () => owner.evaluate(async () => (await (await fetch('/api/workspaces/' + store.file, { headers: { 'x-orbweave': '1' } })).json()).model.entries.length);
  ok(await live() === 3, 'nothing reached the workspace before approval');

  /* ---- admin reviews ---- */
  await admin.waitForFunction(() => /change request/.test(document.querySelector('#rolebar').textContent), { timeout: 12000 });
  await admin.click('#rolebar [data-b="review"]'); await ready(admin, '#wpanel .crow.open'); await admin.click('#wpanel .crow.open'); await ready(admin, '#wpanel .rc'); await sleep(200);
  await admin.screenshot({ path: SHOTS + '/e2e-review.png' });
  ok(await admin.$$eval('#wpanel input[data-op]', l => l.length) === 2, 'review lists 2 operations');
  await admin.click('[data-w="approve"]'); await admin.waitForFunction(() => /Approved/.test(document.querySelector('#toast').textContent), { timeout: 8000 });
  ok(await admin.evaluate(() => entries.some(e => e.name === 'Billing Service')), 'admin approved; the entry is in the workspace');
  await admin.keyboard.press('Escape');
  await editor.waitForFunction(() => /Editor\./.test(document.querySelector('#rolebar').textContent) && entries.length === 4, { timeout: 15000 });
  await viewer.waitForFunction(() => entries.length === 4, { timeout: 15000 });
  ok(true, 'editor and viewer converge on the approved version');

  /* ---- a custom role, made on the Roles tab, applied to a person ---- */
  await menu(owner, 'admin'); await ready(owner, '#wpanel .ptabs'); await owner.click('#wpanel [data-w="atab"][data-t="roles"]'); await ready(owner, '#newrole');
  await typeInto(owner, '#nr-n', 'Contributor');
  await owner.$$eval('#newrole [data-perm]', l => l.forEach(c => { c.checked = c.dataset.perm === 'create' || c.dataset.perm === 'update'; }));
  await owner.click('[data-w="rnew"]'); await owner.waitForFunction(() => /Role created/.test(document.querySelector('#toast').textContent), { timeout: 8000 });
  ok(await owner.$eval('#wpanel', e => /Contributor/.test(e.innerHTML)), 'custom role "Contributor" is created and listed');
  await owner.keyboard.press('Escape');
  const zoe = await L.mkUser('Zoe', 'zoe@example.com', 'Contributor');
  ok(await zoe.$eval('#rolebar', e => !/View only|Waiting/.test(e.textContent)), 'contributor joined');
  const before = await live();
  await zoe.evaluate(() => { addEntry({ name: 'Zoe Added This', domain: 'data' }, { focus: false }); }); await zoe.waitForFunction(() => /^Saved/.test(document.querySelector('#status').textContent), { timeout: 6000 });
  ok(await live() === before + 1, 'contributor (create allowed, no approval) saved straight to the workspace');
  await zoe.evaluate(() => { entries.splice(entries.findIndex(e => e.name === 'Zoe Added This'), 1); derive && derive(); commit(); });
  await zoe.waitForFunction(() => /not allowed|not kept|permission/i.test(document.querySelector('#toast').textContent), { timeout: 8000 }).catch(() => {});
  await sleep(1500);
  ok(await live() === before + 1, 'contributor delete is refused by the server (no delete permission)');
  ok(await zoe.evaluate(() => entries.some(e => e.name === 'Zoe Added This')), 'and the page restores the entry');

  /* ---- view-only link: no account at all ---- */
  await menu(owner, 'admin'); await ready(owner, '#wpanel #iv-e'); await typeInto(owner, '#iv-e', 'guest@example.com'); await owner.select('#iv-r', 'link');
  await owner.click('[data-w="invite"]'); await owner.waitForFunction(() => /Link sent/.test(document.querySelector('#toast').textContent), { timeout: 8000 });
  await owner.keyboard.press('Escape');
  let vt; for (let i = 0; i < 40 && !(vt = L.mail.link('guest@example.com', 'view')); i++) await sleep(100);
  ok(!!vt, 'view-only link was emailed');
  const guest = await L.page(); await guest.goto(L.base + '/#view=' + vt);
  await guest.waitForFunction(() => !document.body.classList.contains('nofile') || document.querySelector('#start [data-s="guest"]'), { timeout: 10000 });
  if (await guest.$('#start [data-s="guest"]')) await guest.click('#start [data-s="guest"]');
  await guest.waitForFunction(() => !document.body.classList.contains('nofile') && entries.length >= 4, { timeout: 10000 });
  ok(await guest.$eval('#rolebar', e => /View only/.test(e.textContent)), 'guest opens the workspace without signing in, view only');
  await guest.evaluate(() => { addEntry({ name: 'Guest Sneaks', domain: 'data' }, { focus: false }); }); await sleep(1200);
  ok(await guest.evaluate(() => !entries.some(e => e.name === 'Guest Sneaks')), 'guest edit is reverted');

  /* ---- the owner creates an account (no sign-up, no mailed code): temporary password, second step, own password ---- */
  const TMP = 'temporary pass 12345';
  const made = await owner.evaluate(async tmp => (await fetch('/api/owner/accounts', { method: 'POST', headers: { 'x-orbweave': '1', 'content-type': 'application/json' }, body: JSON.stringify({ email: 'sam@example.com', displayName: 'Sam', password: tmp }) })).status, TMP);
  ok(made === 200, 'owner created an account for Sam');
  ok(!L.mail.code('sam@example.com'), 'nothing was mailed to Sam: no code exists');
  const sam = await L.page(); await sam.goto(L.base + '/'); await ready(sam, '#l-form');
  ok(await sam.$eval('#l-form', () => !document.querySelector('[data-l="signup"]') && !document.querySelector('[data-l="forgot"]')), 'the sign-in page has no sign-up or forgot-password link');
  await L.firstSignIn(sam, 'sam@example.com', TMP);
  await ready(sam, '#l-n1'); await typeInto(sam, '#l-cur', TMP); await typeInto(sam, '#l-n1', PW); await typeInto(sam, '#l-n2', PW); await sam.click('#l-go');
  await ready(sam, '#start [data-s="new"]');
  ok(await sam.$eval('#start', e => /no workspaces yet/i.test(e.textContent)), 'new account starts with no workspaces');
  await sam.click('#start [data-s="new"]'); await ready(sam, '#modepick [data-mode="classic"]'); await sam.click('#modepick [data-mode="classic"]');
  await ready(sam, '#dlg #d-t'); await sam.type('#dlg #d-t', 'Sam map'); await sam.keyboard.press('Enter');
  await sam.waitForFunction(() => !document.body.classList.contains('nofile') && document.body.classList.contains('role-admin'), { timeout: 8000 });
  await sam.click('#b-acct'); await ready(sam, '#acctmenu');
  ok(await sam.$$eval('#acctmenu button', b => b.some(x => /^Superadmin page/.test(x.textContent))), 'creator of a workspace is its superadmin');
  ok(await sam.$$eval('#acctmenu button', b => !b.some(x => /Owner page/.test(x.textContent))), 'and gets no Owner page');
  await sam.keyboard.press('Escape');
  const samOwnerApi = await sam.evaluate(async () => (await fetch('/api/owner/accounts', { headers: { 'x-orbweave': '1' } })).status);
  ok(samOwnerApi === 403, 'owner routes refuse a superadmin (' + samOwnerApi + ')');
  const samSeesOthers = await sam.evaluate(async () => (await (await fetch('/api/workspaces', { headers: { 'x-orbweave': '1' } })).json()).workspaces.length);
  ok(samSeesOthers === 1, 'a superadmin sees only their own workspace');
  await menu(owner, 'owner'); await ready(owner, '#wpanel .stats'); await owner.click('#wpanel [data-w="otab"][data-t="workspaces"]'); await sleep(500);
  ok(await owner.$eval('#wpanel', e => /Sam map/.test(e.textContent) && /Application landscape/.test(e.textContent)), 'the owner sees every workspace, including Sam\u2019s');
  await owner.screenshot({ path: SHOTS + '/e2e-owner-workspaces.png' });
} catch (e) { console.log('EXCEPTION', e.stack || e.message); fails++; }
finally { console.log('errors:', L.errors); console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exitCode = fails ? 1 : 0; await L.close(); }
