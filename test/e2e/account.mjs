/* The owner replaces an authenticator app that was set up earlier, and exports the workspace as an .orbweave file. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { sleep, ready, typeInto, boot, nextCode, PW } from './setup.mjs';
import { SHOTS } from './lib.mjs';
const require = createRequire(import.meta.url);
const desk = require('../fixtures/desktop-orbfile.cjs');
let fails = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
const L = await boot(); const o = L.owner;
const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'orb-dl-'));
try {
  /* replace the authenticator app */
  const oldSecret = L.secrets['boss@example.com'];
  await o.click('#b-acct'); await ready(o, '#acctmenu'); await o.click('#acctmenu [data-m="acct"]'); await ready(o, '#wpanel [data-w="atotprep"]');
  ok(await o.$eval('#wpanel', e => /Authenticator app/.test(e.textContent) && !!e.querySelector('[data-w="atotpdel"]')), 'Account shows the authenticator app with Replace and Remove');
  await o.click('[data-w="atotprep"]'); await ready(o, '#dlg #d-p'); await o.type('#dlg #d-p', PW); await o.click('#dlg [data-b="ok"]');
  await ready(o, '#dlg .skey'); const fresh = (await o.$eval('#dlg .skey', e => e.textContent)).replace(/\s+/g, '');
  ok(fresh.length >= 16 && fresh !== oldSecret, 'a new key is offered, different from the old one');
  await o.type('#dlg #d-c', await nextCode(fresh)); await o.click('#dlg [data-b="ok"]');
  await ready(o, '#mycodes .rcodes');
  ok((await o.$$eval('#mycodes .rcodes code', c => c.length)) === 8, 'eight new recovery codes are shown after replacing');
  await o.screenshot({ path: SHOTS + '/e2e-account-replaced.png' });
  L.secrets['boss@example.com'] = fresh;
  /* a second browser: the old app no longer signs in, the new one does */
  const p2 = await L.page(); await p2.goto(L.base + '/'); await ready(p2, '#l-form');
  await typeInto(p2, '#l-id', 'boss@example.com'); await typeInto(p2, '#l-p', PW); await p2.click('#l-go'); await ready(p2, '#l-c');
  await typeInto(p2, '#l-c', await nextCode(oldSecret)); await p2.click('#l-go'); await sleep(600);
  ok(await p2.evaluate(() => !!document.querySelector('#l-c')), 'a code from the replaced app is refused');
  await p2.$eval('#l-c', e => { e.value = ''; }); await typeInto(p2, '#l-c', await nextCode(fresh)); await p2.click('#l-go');
  await ready(p2, '#start .rrow'); ok(true, 'the new app signs in');
  await p2.close();

  /* export as .orbweave */
  const cdp = await L.browser.target().createCDPSession(); await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl, browserContextId: o.browserContext().id });
  await o.keyboard.press('Escape'); await o.evaluate(() => { try { closeModal(); } catch (_) {} document.querySelector('#wpanel') && (document.querySelector('#wpanel').hidden = true); });
  await o.click('#b-set'); await ready(o, '#mbox'); await o.evaluate(() => document.querySelector('#mbox [data-stab="data"]').click());
  await ready(o, '#mbox [data-d="orb"]');
  ok(await o.$eval('#mbox [data-d="orb"]', e => /\.orbweave/.test(e.textContent)), 'Settings → Workspace has a Workspace file (.orbweave) button');
  await o.screenshot({ path: SHOTS + '/e2e-export-orb.png' });
  const names0 = await o.evaluate(() => entries.map(e => e.name).sort());
  await o.click('#mbox [data-d="orb"]');
  let f; for (let i = 0; i < 60 && !(f = fs.readdirSync(dl).find(x => x.endsWith('.orbweave'))); i++) await sleep(200);
  ok(!!f, 'the browser downloaded a .orbweave file' + (f ? ' (' + f + ')' : ''));
  const buf = fs.readFileSync(path.join(dl, f));
  const got = desk.decode(buf);
  ok(JSON.stringify(got.model.entries.map(e => e.name).sort()) === JSON.stringify(names0) && names0.length >= 3, 'the desktop app\'s reader opens it and finds every entry (' + names0.length + ')');
  ok(got.model.app === 'orbweave' && Array.isArray(got.model.types) && !!got.model.ea, 'the model carries categories, connection types and the Enterprise setup');

  /* import: the file just exported becomes a new workspace; a password-protected one is refused */
  await o.evaluate(() => { try { closeModal(); } catch (_) {} });
  const filePath = path.join(dl, f), wsBefore = await o.evaluate(() => store.file);
  await o.evaluate(() => openFlow('')); await ready(o, '#start [data-sx="orbimp"]');
  ok(await o.$eval('#start', e => /Import a \.orbweave file/.test(e.textContent)), 'the start screen offers Import a .orbweave file');
  const pick = async fp => { const [ch] = await Promise.all([o.waitForFileChooser(), o.click('#start [data-sx="orbimp"]')]); await ch.accept([fp]); };
  const prot = path.join(dl, 'locked.orbweave'); fs.writeFileSync(prot, desk.encode({ model: got.model, images: [] }, { protection: desk.makeProtection('pw 1234') }));
  await pick(prot); await sleep(800);
  ok(await o.evaluate(() => /password protected/i.test(document.querySelector('#toast') ? document.querySelector('#toast').textContent : '')), 'a password-protected file is refused with a message');
  await pick(filePath); await ready(o, '#dlg #d-n');
  ok(await o.$eval('#dlg', e => /<b>3<\/b>|3 entries/.test(e.innerHTML) && /new workspace/.test(e.textContent)), 'the import dialog counts the entries and says it makes a new workspace');
  await o.screenshot({ path: SHOTS + '/e2e-import-dialog.png' });
  await o.$eval('#dlg #d-n', e => { e.value = ''; }); await o.type('#dlg #d-n', 'Imported copy'); await o.click('#dlg [data-b="ok"]');
  await o.waitForFunction(old => !document.body.classList.contains('nofile') && store.file && store.file !== old && typeof entries !== 'undefined' && entries.length >= 3, { timeout: 10000 }, wsBefore);
  const names1 = await o.evaluate(() => entries.map(e => e.name).sort());
  ok(JSON.stringify(names1) === JSON.stringify(names0), 'the new workspace holds the same entries');
  ok(await o.evaluate(() => store.name === 'Imported copy' && store.file), 'it is a separate workspace with the name given');
  ok(await o.evaluate(() => eaCfg && eaCfg.on === true), 'Enterprise mode came across');
  const list = await o.evaluate(async () => (await (await fetch('/api/workspaces', { headers: { 'x-orbweave': '1' } })).json()).workspaces.map(w => w.name).sort());
  ok(list.includes('Application landscape') && list.includes('Imported copy'), 'the original workspace is untouched: both are listed');
  const bad = L.errors.filter(e => !/status of 401/.test(e));   // the one refused sign-in above answers 401 on purpose
  ok(bad.length === 0, 'no page or network errors' + (bad.length ? ': ' + bad.slice(0, 3).join(' | ') : ''));
} catch (e) { console.log('FAIL', e && e.stack || e); fails++; }
finally { fs.rmSync(dl, { recursive: true, force: true }); await L.close(); }
console.log(fails ? 'FAILURES: ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
