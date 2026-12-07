import { launch, newPage, sleep, typeInto, ready } from './lib.mjs';
export const PW = 'correct horse battery';
export async function boot() {
  const L = await launch(); const errors = []; L.errors = errors;
  L.login = async (page, u, p) => { await page.goto(L.base + '/'); await ready(page, '#login #l-form'); await typeInto(page, '#l-u', u); await typeInto(page, '#l-p', p); await page.click('#l-go'); };
  L.forced = async (page, cur, next) => { await ready(page, '#l-cur'); await typeInto(page, '#l-cur', cur); await typeInto(page, '#l-n1', next); await typeInto(page, '#l-n2', next); await page.click('#l-go'); };
  L.page = () => newPage(L.browser, L.base, errors);
  L.owner = await L.page();
  const o = L.owner;
  await o.goto(L.base + '/'); await ready(o, '#l-key');
  await typeInto(o, '#l-key', L.dev.setupKey); await typeInto(o, '#l-u', 'boss'); await typeInto(o, '#l-d', 'Boss'); await typeInto(o, '#l-p', PW); await typeInto(o, '#l-p2', PW); await o.click('#l-go');
  await ready(o, '#start [data-s="new"]'); await o.click('#start [data-s="new"]');
  await ready(o, '#modepick [data-mode="enterprise"]'); await o.click('#modepick [data-mode="enterprise"]');
  await ready(o, '#dlg #d-t'); await o.type('#dlg #d-t', 'Application landscape'); await o.keyboard.press('Enter');
  await o.waitForFunction(() => !document.body.classList.contains('nofile') && document.body.classList.contains('role-owner'), { timeout: 8000 });
  await o.evaluate(() => { addEntry({ name: 'Customer Portal', domain: 'application' }, { focus: false }); addEntry({ name: 'Customer Data Lake', domain: 'data' }, { focus: false }); addEntry({ name: 'Core Banking', domain: 'application' }, { focus: false }); });
  await o.keyboard.down('Control'); await o.keyboard.press('s'); await o.keyboard.up('Control');
  await o.waitForFunction(() => /^Saved/.test(document.querySelector('#status').textContent), { timeout: 6000 });
  L.mkUser = async (u, role, np) => {
    const tmp = await o.evaluate(async (u, role) => { const pw = 'tmp-' + Math.random().toString(36).slice(2, 12) + 'Zq'; const r = await fetch('/api/users', { method: 'POST', headers: { 'x-orbweave': '1', 'content-type': 'application/json' }, body: JSON.stringify({ username: u, displayName: u[0].toUpperCase() + u.slice(1), role, password: pw }) }); return r.ok ? pw : 'ERR ' + (await r.text()); }, u, role);
    if (tmp.startsWith('ERR')) throw new Error(tmp);
    const pg = await L.page(); await L.login(pg, u, tmp); await L.forced(pg, tmp, np);
    await ready(pg, '#start .rrow'); await pg.click('#start .rrow');
    await pg.waitForFunction(() => !document.body.classList.contains('nofile') && typeof entries !== 'undefined' && entries.length >= 3, { timeout: 8000 }); return pg;
  };
  return L;
}
export { sleep, typeInto, ready };
