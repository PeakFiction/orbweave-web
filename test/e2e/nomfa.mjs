/* the default mode: password only. No authenticator screen, no email-code gate, 2FA parts of the Account page are gone. */
import { launch, newPage, sleep, SHOTS } from './lib.mjs';
import { typeInto, ready } from './setup.mjs';
let fails = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
const L = await launch({ twofa: false }); const errors = [];
const PW = 'correct horse battery';
try {
  const o = await newPage(L.browser, L.base, errors);
  await o.goto(L.base + '/'); await ready(o, '#l-key');
  await typeInto(o, '#l-key', L.dev.setupKey); await typeInto(o, '#l-u', 'boss'); await typeInto(o, '#l-d', 'Boss'); await typeInto(o, '#l-e', 'boss@example.com');
  await typeInto(o, '#l-p', PW); await typeInto(o, '#l-p2', PW); await o.click('#l-go');
  await ready(o, '#start [data-s="new"]');
  ok(true, 'owner set-up goes straight to the start screen: no authenticator, no recovery codes');
  await o.click('#start [data-s="new"]'); await ready(o, '#modepick [data-mode="enterprise"]'); await o.click('#modepick [data-mode="enterprise"]');
  await ready(o, '#dlg #d-t'); await o.type('#dlg #d-t', 'No MFA map'); await o.keyboard.press('Enter');
  await o.waitForFunction(() => !document.body.classList.contains('nofile') && document.body.classList.contains('role-owner'), { timeout: 8000 });
  ok(true, 'workspace created');
  await o.click('#b-acct'); await ready(o, '#acctmenu'); await o.click('#acctmenu [data-m="acct"]'); await ready(o, '#wpanel .wsc');
  const acct = await o.$eval('#wpanel', e => e.textContent);
  ok(!/Two-step|recovery code/i.test(acct) && /Change password/.test(acct), 'the Account page has no two-step section');
  await o.screenshot({ path: SHOTS + '/e2e-nomfa-account.png' });
  await o.keyboard.press('Escape');
  await o.click('#b-acct'); await ready(o, '#acctmenu'); await o.click('#acctmenu [data-m="out"]');
  await ready(o, '#l-id');
  await typeInto(o, '#l-id', 'boss'); await typeInto(o, '#l-p', PW); await o.click('#l-go');
  await ready(o, '#start .rrow');
  ok(await o.evaluate(() => !document.querySelector('#l-c')), 'signing in again with only the password gets in');
  await o.click('#b-acct').catch(() => {});
} catch (e) { console.log('EXCEPTION', e.stack || e.message); fails++; }
finally { console.log('errors:', errors); console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exitCode = fails ? 1 : 0; await L.browser.close(); await L.dev.close(); }
