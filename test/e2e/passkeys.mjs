/* Passkeys in a real browser, using Chrome's virtual authenticator (no hardware needed). WebAuthn works on "localhost", not on a bare IP address. */
import { launch, newPage, sleep, SHOTS } from './lib.mjs';
import { typeInto, ready, enroll, nextCode, PW } from './setup.mjs';
let fails = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
const L = await launch({ twofa: true }); const errors = []; const base = L.base.replace('127.0.0.1', 'localhost');
try {
  const o = await newPage(L.browser, base, errors); const cdp = await o.createCDPSession();
  await cdp.send('WebAuthn.enable');
  const VA = { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true };
  let { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  const enter = async () => { await ready(o, '#start .rrow'); await o.click('#start .rrow'); await ready(o, '#b-acct'); };
  const creds = async () => (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials;

  await o.goto(base + '/'); await ready(o, '#l-key');
  await typeInto(o, '#l-key', L.dev.setupKey); await typeInto(o, '#l-u', 'boss'); await typeInto(o, '#l-d', 'Boss'); await typeInto(o, '#l-e', 'boss@example.com');
  await typeInto(o, '#l-p', PW); await typeInto(o, '#l-p2', PW); await o.click('#l-go');
  await ready(o, '[data-c="pk"]');
  ok(await o.$eval('#login', e => /Choose your second step/.test(e.textContent) && !!e.querySelector('[data-c="app"]')), 'first sign-in offers a passkey or an authenticator app');
  await o.screenshot({ path: SHOTS + '/e2e-choose-second-step.png' });
  await o.click('[data-c="pk"]');
  await ready(o, '#l-ack');
  const codes = await o.$$eval('.rcodes code', c => c.map(x => x.textContent.trim()));
  ok(codes.length === 8, 'a passkey enrolment also shows 8 recovery codes');
  ok((await creds()).length === 1, 'the (virtual) authenticator now holds one credential');
  await o.click('#l-ack'); await o.click('#l-go'); await ready(o, '#start [data-s="new"]');
  ok(true, 'signed in after enrolling with a passkey');
  await o.click('#start [data-s="new"]'); await ready(o, '#modepick [data-mode="classic"]'); await o.click('#modepick [data-mode="classic"]');
  await ready(o, '#dlg #d-t'); await o.type('#dlg #d-t', 'Passkey map'); await o.keyboard.press('Enter');
  await o.waitForFunction(() => !document.body.classList.contains('nofile'), { timeout: 8000 });

  /* the session is remembered: 30-day cookie, and a reload does not ask again */
  const ck = (await o.cookies()).find(c => c.name === 'orb_session');
  ok(ck && ck.expires > Date.now() / 1000 + 25 * 86400, 'the session cookie is persistent, about 30 days');
  await o.reload(); await ready(o, '#b-acct');
  ok(await o.evaluate(() => !document.querySelector('#l-form') || document.querySelector('#login').hidden), 'a reload stays signed in: no password, no second step');

  /* account panel lists the passkey */
  await o.click('#b-acct'); await ready(o, '#acctmenu'); await o.click('#acctmenu [data-m="acct"]'); await ready(o, '#wpanel [data-w="apk"]');
  ok(await o.$eval('#wpanel', e => /Second step/.test(e.textContent) && /Authenticator app/.test(e.textContent) && e.querySelectorAll('[data-w="apkdel"]').length === 1), 'Account shows the passkey and the authenticator-app status');
  await o.screenshot({ path: SHOTS + '/e2e-account-passkeys.png' });
  /* the same device cannot enrol the same passkey twice: the browser says so */
  await o.click('[data-w="apk"]'); await ready(o, '#dlg #d-p'); await o.type('#dlg #d-p', PW); await o.click('#dlg [data-b="ok"]');
  await o.waitForFunction(() => /already registered/.test(document.body.textContent), { timeout: 8000 });
  ok(true, 'adding a passkey the device already holds is refused with a clear message');
  /* a second device: a new virtual authenticator takes the place of the first */
  await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId }); ({ authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: VA }));
  await o.click('[data-w="apk"]'); await ready(o, '#dlg #d-p'); await o.type('#dlg #d-p', PW); await o.click('#dlg [data-b="ok"]');
  await o.waitForFunction(() => document.querySelectorAll('#wpanel [data-w="apkdel"]').length === 2, { timeout: 8000 });
  ok((await creds()).length === 1, 'a second passkey was added from the Account page, on the second device');
  /* set up the authenticator app from the panel too */
  await o.click('[data-w="atotp"]'); await ready(o, '#dlg #d-p'); await o.type('#dlg #d-p', PW); await o.click('#dlg [data-b="ok"]');
  await ready(o, '#dlg .skey'); const secret = (await o.$eval('#dlg .skey', e => e.textContent)).replace(/\s+/g, '');
  await o.type('#dlg #d-c', await nextCode(secret)); await o.click('#dlg [data-b="ok"]');
  await o.waitForFunction(() => /Remove…/.test(document.querySelector('#wpanel').textContent) && !!document.querySelector('[data-w="atotpdel"]'), { timeout: 8000 });
  ok(true, 'authenticator app added from the Account page');
  await o.keyboard.press('Escape');

  /* sign out, sign in again: password, then the second step offers both */
  await o.click('#b-acct'); await ready(o, '#acctmenu'); await o.click('#acctmenu [data-m="out"]'); await ready(o, '#l-id');
  ok(await o.$eval('#login', e => !e.querySelector('[data-l="signup"]') && !e.querySelector('[data-l="forgot"]')), 'the sign-in page has no sign-up or forgot-password link');
  await typeInto(o, '#l-id', 'boss'); await typeInto(o, '#l-p', PW); await o.click('#l-go');
  await ready(o, '#l-c'); ok(await o.$eval('#login', e => !!e.querySelector('[data-l="pk"]')), 'second step offers the 6-digit code and "Use a passkey instead"');
  await o.screenshot({ path: SHOTS + '/e2e-second-step.png' });
  await o.click('[data-l="pk"]'); await enter();
  ok(true, 'signed in with the passkey (no code typed)');

  /* remove the authenticator app, sign out, passkey-only sign-in uses a single button */
  await o.click('#b-acct'); await ready(o, '#acctmenu'); await o.click('#acctmenu [data-m="acct"]'); await ready(o, '[data-w="atotpdel"]');
  await o.click('[data-w="atotpdel"]'); await ready(o, '#dlg #d-p'); await o.type('#dlg #d-p', PW); await o.click('#dlg [data-b="ok"]');
  await o.waitForFunction(() => !!document.querySelector('[data-w="atotp"]'), { timeout: 8000 });
  await o.keyboard.press('Escape'); await o.click('#b-acct'); await ready(o, '#acctmenu'); await o.click('#acctmenu [data-m="out"]'); await ready(o, '#l-id');
  await typeInto(o, '#l-id', 'boss'); await typeInto(o, '#l-p', PW); await o.click('#l-go');
  await ready(o, '#l-go'); await sleep(200);
  ok(await o.$eval('#login', e => !e.querySelector('#l-c') && /Use my passkey/.test(e.querySelector('#l-go').textContent)), 'passkey-only accounts get one button, no code box');
  await o.click('#l-go'); await enter();
  ok(true, 'passkey-only sign-in works');

  /* losing the device: remove the virtual credentials, the recovery code still gets in */
  await o.click('#b-acct'); await ready(o, '#acctmenu'); await o.click('#acctmenu [data-m="out"]'); await ready(o, '#l-id');
  for (const c of await creds()) await cdp.send('WebAuthn.removeCredential', { authenticatorId, credentialId: c.credentialId });
  await typeInto(o, '#l-id', 'boss'); await typeInto(o, '#l-p', PW); await o.click('#l-go');
  await o.waitForFunction(() => /Second step/.test((document.querySelector('#login h2') || {}).textContent || ''), { timeout: 8000 });
  await o.click('#l-go'); await o.waitForFunction(() => /cancelled|timed out|did not work|not registered/i.test(document.querySelector('#l-err').textContent), { timeout: 10000 });
  ok(true, 'with no matching credential the passkey button reports an error, not a crash');
  await o.click('[data-l="toggle"]'); await ready(o, '#l-c'); await typeInto(o, '#l-c', codes[0]); await o.click('#l-go'); await enter();
  ok(true, 'a recovery code still gets in when the device is gone');
} catch (e) { console.log('EXCEPTION', e.stack || e.message); fails++; }
finally { console.log('errors:', errors); console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exitCode = fails ? 1 : 0; await L.close(); }
