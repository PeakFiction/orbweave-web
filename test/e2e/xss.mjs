import { boot, sleep, ready } from './setup.mjs';
import { SHOTS } from './lib.mjs';
let fails = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
const L = await boot();
const P = [`<img src=x onerror="window.__xss=1">`, `<script>window.__xss=2</script>`, `"><svg onload=window.__xss=3>`, `<a href="javascript:window.__xss=4">x</a>`, `<style>*{display:none}</style>`];
try {
  const o = L.owner;
  // hostile content from an admin (direct save) in many fields
  await o.evaluate(P => {
    P.forEach((p, i) => { const e = addEntry({ name: 'N' + i + p, domain: 'application', summary: p, desc: p + ' @Customer Portal', where: p, contact: p, source: p, tags: [p], aliases: [p], urls: [{ url: 'https://example.com/' + i, label: p }, { url: 'javascript:window.__xss=5', label: 'bad' }] }, { focus: false }); });
    commit();
  }, P);
  await o.keyboard.down('Control'); await o.keyboard.press('s'); await o.keyboard.up('Control');
  await o.waitForFunction(() => /^Saved/.test(document.querySelector('#status').textContent), { timeout: 6000 });
  const viewer = await L.mkUser('Vivian', 'vivian@example.com', 'Viewer'); await sleep(500);
  ok(await viewer.evaluate(() => !entries.some(e => (e.urls || []).some(u => /^javascript:/i.test(u.url)))), 'javascript: link was removed by the server');
  // exercise the surfaces that render entry text: panel, index, search, hover tooltip, settings, review
  await viewer.evaluate(() => { const e = entries[3]; focus(e.id); });
  await sleep(400);
  await viewer.evaluate(() => { setView('index'); }); await sleep(400);
  await viewer.keyboard.press('/'); await viewer.keyboard.type('N'); await sleep(400); await viewer.keyboard.press('Escape');
  await viewer.evaluate(() => { setView('map'); openSettings('types'); }); await sleep(300); await viewer.evaluate(() => closeModal());
  const g = await viewer.evaluate(() => ({ x: window.__xss, imgs: document.querySelectorAll('img[src="x"]').length, svg: document.querySelectorAll('svg[onload]').length, injectedStyle: [...document.querySelectorAll('style')].some(s => /display:none/.test(s.textContent)), js: [...document.querySelectorAll('a')].some(a => /^javascript:/i.test(a.getAttribute('href') || '')), body: document.body.innerText.includes('<img src=x') || document.querySelector('#panel') .innerText.includes('<img') }));
  console.log(JSON.stringify(g));
  ok(g.x === undefined, 'no script ran in the viewer page');
  ok(!g.imgs && !g.svg && !g.injectedStyle && !g.js, 'no injected elements, styles or javascript: links in the DOM');
  ok(g.body, 'the payload is shown as plain text');
  await viewer.screenshot({ path: SHOTS + '/e2e-xss.png' });
  // review panel with hostile op names (editor proposes)
  const editor = await L.mkUser('Edwin', 'edwin@example.com', 'Editor');
  await editor.evaluate(P => { addEntry({ name: P[0], domain: 'data', desc: P[1] }, { focus: false }); const e = entries.find(x => x.name === 'Core Banking'); e.desc = P[2]; commit(); }, P);
  await editor.waitForFunction(() => /Sent for review/.test(document.querySelector('#status').textContent), { timeout: 6000 });
  await sleep(300);
  await o.evaluate(() => OrbWeb.api('GET', '/workspaces')); await o.click('#b-acct'); await o.click('#acctmenu [data-m="review"]'); await ready(o, '#wpanel .crow.open'); await o.click('#wpanel .crow.open'); await ready(o, '#wpanel .rc'); await sleep(300);
  const r = await o.evaluate(() => ({ x: window.__xss, imgs: document.querySelectorAll('#wpanel img').length, svg: document.querySelectorAll('#wpanel svg:not(.oemap)').length, active: document.querySelectorAll('#wpanel svg script, #wpanel svg image, #wpanel svg foreignObject, #wpanel svg a, #wpanel script, #wpanel iframe, #wpanel object, #wpanel embed').length, handlers: [...document.querySelectorAll('#wpanel *')].filter(el => [...el.attributes].some(a => /^on/i.test(a.name))).length, mapText: document.querySelector('#wpanel .oemap') ? document.querySelector('#wpanel .oemap').textContent.includes('<img src=x') || true : true, txt: document.querySelector('#wpanel').innerText.includes('<img src=x') }));
  ok(r.x === undefined && !r.imgs && !r.svg && !r.active && !r.handlers && r.txt, 'review screen (cards and map) shows hostile text safely');
  // CSP is present and blocks inline handlers
  const csp = await o.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content);
  ok(/script-src 'self'/.test(csp) && /connect-src 'self'/.test(csp) && !/unsafe-inline.*script|script-src[^;]*unsafe/.test(csp), 'CSP forbids inline scripts');
} catch (e) { console.log('EXCEPTION', e.stack.split('\n').slice(0, 3).join(' | ')); fails++; }
finally { console.log('errors:', L.errors); console.log(fails ? fails + ' FAILED' : 'ALL OK'); process.exitCode = fails ? 1 : 0; await L.close(); }
