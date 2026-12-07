import { boot, sleep } from './setup.mjs';
let fails = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails++; };
const L = await boot();
try {
  const editor = await L.mkUser('edwin', 'editor', 'editor password 1');
  const statuses = []; editor.on('response', r => { if (r.url().includes('/api/') && r.status() >= 400) statuses.push(r.status() + ' ' + r.request().method() + ' ' + r.url().split('/api')[1]); });
  const steps = {
    'relation ea.rev': () => { const r = relations.find(x => x.ea); if (r) r.ea.rev = !r.ea.rev; return !!r; },
    'relation ea element map': () => { const r = relations.find(x => x.ea); if (r) r.ea.rel = 'Serving'; return !!r; },
    'type ea mapping': () => { const t = types[0]; t.ea = Object.assign({}, t.ea, { el: 'ApplicationComponent' }); return true; },
    'fill domains': () => { const n = EA.fillDomains(eaModelNow()); return 'filled ' + n; },
    'strict toggle': () => { eaCfg.strict = !eaCfg.strict; return true; },
    'suggest mappings': () => { try { const b = document.querySelector('[data-eaact="suggest"]'); return !!b; } catch (e) { return String(e); } },
    'choices': () => { choices.status = (choices.status || []).concat(['x']); return true; },
  };
  for (const [name, fn] of Object.entries(steps)) {
    const r = await editor.evaluate(f => { const out = eval('(' + f + ')')(); try { commit(); } catch (e) { return 'commit threw ' + e.message; } return out; }, fn.toString());
    await sleep(1800);
    const st = await editor.$eval('#status', e => e.textContent);
    const metas = await editor.evaluate(async () => { const w = await (await fetch('/api/workspaces')).json(); const r = await fetch('/api/workspaces/' + w.workspaces[0].id + '/meta'); return r.status; });
    console.log(name.padEnd(26), JSON.stringify(r), '|', st, '| meta', metas);
    if (metas !== 200) fails++;
  }
  console.log('http errors:', statuses); ok(statuses.length === 0, 'no 4xx/5xx during editing');
  console.log('page errors:', L.errors.slice(0, 5));
} catch (e) { console.error('ERR', e); fails++; } finally { await L.close(); }
process.exit(fails ? 1 : 0);
