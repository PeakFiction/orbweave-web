import { launch, newPage, sleep, typeInto, ready, codeAt } from './lib.mjs';
export const PW = 'correct horse battery';
const OWNER_EMAIL = 'boss@example.com';
const step = ms => Math.floor(ms / 30000);
const usedStep = {};   // an authenticator code works once: remember the last step each secret was used at
export async function nextCode(secret) {
  let st = Math.max(step(Date.now()), (usedStep[secret] ?? -1) + 1);
  while (st > step(Date.now()) + 1) await sleep(500);   // the server accepts the current step and one ahead
  usedStep[secret] = st; return codeAt(secret, st * 30000);
}
const secretOf = async page => (await page.$eval('#l-skey', e => e.textContent)).replace(/\s+/g, '');
/* Finish the two-step set-up screen the way a person does: read the key, compute the code, tick the box for the recovery codes. */
export async function enroll(page) {
  await ready(page, '[data-c="app"]'); await page.click('[data-c="app"]');          // the chooser: authenticator app or passkey
  await ready(page, '#l-skey'); const secret = await secretOf(page);
  usedStep[secret] = step(Date.now()); await typeInto(page, '#l-c', codeAt(secret, Date.now())); await page.click('#l-go');
  await ready(page, '#l-ack'); await page.click('#l-ack'); await page.click('#l-go');
  return secret;
}
export async function boot() {
  const L = await launch(); const errors = []; L.errors = errors; L.secrets = {};
  L.page = () => newPage(L.browser, L.base, errors);
  /* sign in with email + password, then the 6-digit code from the person's "authenticator" */
  L.login = async (page, email, pw, secret = L.secrets[email]) => {
    await page.goto(L.base + '/'); await ready(page, '#l-form');
    await typeInto(page, '#l-id', email); await typeInto(page, '#l-p', pw); await page.click('#l-go');
    await ready(page, '#l-c');
    await typeInto(page, '#l-c', await nextCode(secret)); await page.click('#l-go');
  };
  /* a brand-new account signs in once with its password, is taken to the authenticator set-up, and arrives at the start screen */
  L.firstSignIn = async (page, email, pw) => {
    await ready(page, '#l-id'); if (await page.$eval('#l-id', e => e.value) !== email) await typeInto(page, '#l-id', email); await typeInto(page, '#l-p', pw); await page.click('#l-go');
    L.secrets[email] = await enroll(page);
  };
  L.confirmEmail = async (page, email) => {
    await ready(page, '#l-c'); let code; for (let i = 0; i < 40 && !(code = L.mail.code(email)); i++) await sleep(100);
    if (!code) throw new Error('no code mailed to ' + email);
    await typeInto(page, '#l-c', code); await page.click('#l-go');
  };
  L.owner = await L.page(); const o = L.owner;
  await o.goto(L.base + '/'); await ready(o, '#l-key');
  await typeInto(o, '#l-key', L.dev.setupKey); await typeInto(o, '#l-u', 'boss'); await typeInto(o, '#l-d', 'Boss'); await typeInto(o, '#l-e', OWNER_EMAIL);
  await typeInto(o, '#l-p', PW); await typeInto(o, '#l-p2', PW); await o.click('#l-go');
  L.secrets[OWNER_EMAIL] = await enroll(o);
  await ready(o, '#start [data-s="new"]');
  /* the owner's first workspace */
  await o.click('#start [data-s="new"]');
  await ready(o, '#modepick [data-mode="enterprise"]'); await o.click('#modepick [data-mode="enterprise"]');
  await ready(o, '#dlg #d-t'); await o.type('#dlg #d-t', 'Application landscape'); await o.keyboard.press('Enter');
  await o.waitForFunction(() => !document.body.classList.contains('nofile') && document.body.classList.contains('role-owner'), { timeout: 8000 });
  await o.evaluate(() => { addEntry({ name: 'Customer Portal', domain: 'application' }, { focus: false }); addEntry({ name: 'Customer Data Lake', domain: 'data' }, { focus: false }); addEntry({ name: 'Core Banking', domain: 'application' }, { focus: false }); });
  await o.keyboard.down('Control'); await o.keyboard.press('s'); await o.keyboard.up('Control');
  await o.waitForFunction(() => /^Saved/.test(document.querySelector('#status').textContent), { timeout: 6000 });
  L.wsId = await o.evaluate(() => store.file);
  /* an extra person: invite by email as <role>, they make an account from the email link, confirm 2FA, and land in the workspace */
  L.invite = async (email, roleName) => {
    await o.evaluate(async (email, roleName) => {
      const a = await (await fetch('/api/workspaces/' + store.file + '/access', { headers: { 'x-orbweave': '1' } })).json();
      const role = roleName === 'Admin' ? 'admin' : (a.roles.find(r => r.name === roleName) || {}).id;
      const r = await fetch('/api/workspaces/' + store.file + '/invites', { method: 'POST', headers: { 'x-orbweave': '1', 'content-type': 'application/json' }, body: JSON.stringify({ email, role }) });
      if (!r.ok) throw new Error('invite failed ' + (await r.text()));
    }, email, roleName);
  };
  L.mkUser = async (name, email, roleName, pw = PW) => {
    await L.invite(email, roleName);
    let tok; for (let i = 0; i < 40 && !(tok = L.mail.link(email, 'invite')); i++) await sleep(100);
    if (!tok) throw new Error('no invitation link mailed to ' + email);
    const pg = await L.page(); await pg.goto(L.base + '/#invite=' + tok);
    await ready(pg, '#l-d'); await typeInto(pg, '#l-d', name); await typeInto(pg, '#l-p', pw); await typeInto(pg, '#l-p2', pw); await pg.click('#l-go');
    await L.firstSignIn(pg, email, pw);
    await ready(pg, '#start .rrow'); await pg.click('#start .rrow');
    await pg.waitForFunction(() => !document.body.classList.contains('nofile') && typeof entries !== 'undefined' && entries.length >= 3, { timeout: 8000 });
    return pg;
  };
  return L;
}
export { sleep, typeInto, ready, codeAt };
