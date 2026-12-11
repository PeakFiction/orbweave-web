/* Orbweave web edition: shows a change request in plain words and as a picture of the map.
   Pure functions (no page access) so they can be tested in Node. Everything that came from a person is escaped here.
   OrbDiff.cards(ops, view, opt)    -> [{ i, group, html }]  one card per operation
   OrbDiff.mapSVG(view, opt)        -> SVG markup of the touched part of the map (mode: 'changes' | 'before' | 'after')
   OrbDiff.groups(view)             -> operations that must be approved together (for example both ends of a reversed connection)
   OrbDiff.headline(stats, who)     -> one sentence
   view comes from the server (buildView in netlify/lib/changes.mjs). */
(function (G) {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DOMAINS = { business: ['Business', '#ffd166'], application: ['Application', '#4cc9f0'], data: ['Data', '#b79cff'], technology: ['Technology', '#9ad06b'] };
  const FIELD = { name: 'Name', full: 'Full name', type: 'Category', domain: 'Domain', desc: 'Description', summary: 'Summary', aliases: 'Also called', tags: 'Tags', status: 'Status', conf: 'Confidence', importance: 'Importance', classification: 'Privacy', where: 'Where', contact: 'Contact', source: 'Source', reviewed: 'Last reviewed', urls: 'Web links', links: 'Connections', star: 'Starred', color: 'Colour', shape: 'Shape', glyph: 'Symbol', inverse: 'Reads backwards as', sym: 'Reads the same both ways', flow: 'Shows flow', ea: 'ArchiMate settings', layer: 'Layer', owner: 'Owner', state: 'TOGAF state', phase: 'ADM phase', version: 'ArchiMate version', strict: 'Strict mode', on: 'Enterprise mode', stakeholders: 'Stakeholders', concerns: 'Concerns', viewpoint: 'Viewpoint', technique: 'Technique', elements: 'ArchiMate elements', domains: 'Domains', types: 'Categories', guidance: 'Guidance', note: 'Note', filter: 'Filter' };
  const KIND = { entry: 'Entry', type: 'Category', relation: 'Connection type', filter: 'Filter', view: 'Filter', stakeholder: 'Stakeholder', concern: 'Concern', viewpoint: 'Viewpoint', archview: 'View', choices: 'Choice lists', settings: 'Enterprise settings' };
  const COL = { add: '#4ade80', edit: '#ffb86b', del: '#ff6b6b', ctx: '#8b97b8', rev: '#ffb86b' };
  const clip = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

  /* ----- plain values ----- */
  function nodeOf(view, id) { return (view.nodes || []).find(n => n.id === id); }
  function entryName(view, id) { const n = nodeOf(view, id); return n ? n.name : 'another entry'; }
  const relName = (view, id) => (view.rels && view.rels[id] && view.rels[id].name) || 'is connected to';
  const domainName = d => (DOMAINS[d] ? DOMAINS[d][0] : '');
  function val(view, f, v) {
    if (v === undefined || v === null || v === '') return '<i class="none">empty</i>';
    if (f === 'domain') return `<span class="dd" style="--c:${DOMAINS[v] ? DOMAINS[v][1] : '#8b97b8'}"></span>${esc(domainName(v) || v)}`;
    if (f === 'type') return esc((view.types && view.types[v] && view.types[v].name) || v);
    if (typeof v === 'boolean') return v ? 'yes' : 'no';
    if (typeof v === 'string') return esc(clip(v, 140));
    if (typeof v === 'number') return esc(v);
    if (Array.isArray(v)) return v.length ? esc(clip(v.map(x => x && typeof x === 'object' ? (x.label || x.url || x.name || x.id || '…') : String(x)).join(', '), 160)) : '<i class="none">none</i>';
    return esc(clip(JSON.stringify(v), 120));
  }
  const beforeAfter = (view, f, b, a) => `<span class="vb">${val(view, f, b)}</span><span class="ar">→</span><span class="va">${val(view, f, a)}</span>`;
  const conn = (view, e) => `<b>${esc(entryName(view, e.from))}</b> <span class="rl">${esc(relName(view, e.rel))}</span> <b>${esc(entryName(view, e.to))}</b>`;

  /* ----- operations that belong together: both sides of a reversed connection ----- */
  function groups(view) {
    const parent = new Map(); const find = x => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    const add = x => { if (!parent.has(x)) parent.set(x, x); };
    for (const e of (view && view.edges) || []) { if (e.st === 'same') continue; for (const i of e.ops) add(i); for (let k = 1; k < e.ops.length; k++) parent.set(find(e.ops[k]), find(e.ops[0])); }
    const out = new Map(); for (const i of parent.keys()) { const r = find(i); (out.get(r) || out.set(r, []).get(r)).push(i); }
    const byOp = new Map(); for (const g of out.values()) if (g.length > 1) for (const i of g) byOp.set(i, g.slice().sort((a, b) => a - b));
    return byOp;   // op index -> all op indexes it must travel with (only where there are two or more)
  }

  /* ----- the sentences about connections that touch an entry operation ----- */
  function connLines(view, i) {
    const out = [];
    for (const e of view.edges || []) {
      if (e.st === 'same' || !e.ops.includes(i)) continue;
      const together = e.ops.filter(x => x !== i).map(x => { const n = (view.nodes || []).find(nn => nn.ops.includes(x)); return n ? n.name : ''; }).filter(Boolean);
      const tag = together.length ? ` <span class="rtag">goes together with ${together.map(esc).join(', ')}</span>` : '';
      if (e.st === 'add') out.push(`<span class="lt add">New connection</span> ${conn(view, e.a)}${tag}`);
      else if (e.st === 'del') out.push(`<span class="lt del">Connection removed</span> ${conn(view, e.b)}${tag}`);
      else if (e.st === 'rev') out.push(`<span class="lt edit">Direction reversed</span>${tag}<div class="rw"><span class="wl">was</span> ${conn(view, e.b)}</div><div class="rw"><span class="wl now">now</span> ${conn(view, e.a)}</div>`);
      else {
        const parts = [];
        if (e.b.from !== e.a.from || e.b.to !== e.a.to) parts.push(`moved from ${conn(view, e.b)} to ${conn(view, e.a)}`);
        if (e.b.rel !== e.a.rel) parts.push(`type changed: ${beforeAfterPlain(relName(view, e.b.rel), relName(view, e.a.rel))} between <b>${esc(entryName(view, e.a.from))}</b> and <b>${esc(entryName(view, e.a.to))}</b>`);
        if (e.b.note !== e.a.note) parts.push(`note changed on ${conn(view, e.a)}`);
        out.push(`<span class="lt edit">Connection changed</span> ${parts.join('; ')}${tag}`);
      }
    }
    return out;
  }
  const beforeAfterPlain = (b, a) => `<span class="vb">${esc(b)}</span><span class="ar">→</span><span class="va">${esc(a)}</span>`;

  /* ----- one card per operation ----- */
  function cards(ops, view, opt = {}) {
    view = view || { nodes: [], edges: [], rels: {}, types: {} };
    const grp = groups(view), res = [];
    const conflicts = opt.conflicts || new Map(), already = opt.already || new Set(), selected = opt.selected || new Set(), readonly = !!opt.readonly;
    const order = { add: 0, edit: 1, delete: 2, set: 1 };
    const list = ops.map((o, i) => ({ o, i: o.i != null ? o.i : i })).sort((x, y) => (x.o.k === 'entry' ? 0 : 1) - (y.o.k === 'entry' ? 0 : 1) || (order[x.o.op] - order[y.o.op]) || String(x.o.name).localeCompare(String(y.o.name)));
    for (const { o, i } of list) {
      const st = o.op === 'add' ? 'add' : o.op === 'delete' ? 'del' : 'edit';
      const verb = o.op === 'add' ? 'New' : o.op === 'delete' ? 'Removed' : 'Changed';
      const lines = [];
      if (o.k === 'entry') {
        const a = o.after || {}, b = o.before || {};
        if (o.op === 'add') {
          if (a.domain) lines.push(`<span class="lt">Domain</span> ${val(view, 'domain', a.domain)}`);
          if (a.type) lines.push(`<span class="lt">Category</span> ${val(view, 'type', a.type)}`);
          if (a.summary) lines.push(`<span class="lt">Summary</span> ${esc(clip(a.summary, 160))}`);
        } else if (o.op === 'delete') {
          const n = (view.edges || []).filter(e => e.st === 'del' && e.ops.includes(i)).length;
          if (n) lines.push(`<span class="lt">Also removed</span> ${n} connection${n === 1 ? '' : 's'} of this entry`);
        } else {
          for (const f of (o.fields || []).filter(f => f !== 'links').slice(0, 12)) lines.push(`<span class="lt">${esc(FIELD[f] || f)}</span> ${beforeAfter(view, f, b[f], a[f])}`);
          if ((o.fields || []).filter(f => f !== 'links').length > 12) lines.push(`<span class="muted">and ${(o.fields.filter(f => f !== 'links').length - 12)} more fields</span>`);
        }
        const cl = connLines(view, i); lines.push(...cl);
        if (o.op === 'edit' && (o.fields || []).includes('links') && !cl.length) lines.push('<span class="lt edit">Connection details changed</span> notes or details on a connection');
      } else {
        const b = o.before || {}, a = o.after || {};
        if (o.op === 'add') lines.push(`<span class="lt">New</span> ${esc(clip(a.name || o.id, 80))}`);
        else if (o.op === 'delete') lines.push(`<span class="lt">Removed</span> ${esc(clip(b.name || o.id, 80))}`);
        else for (const f of (o.fields || []).slice(0, 12)) lines.push(`<span class="lt">${esc(FIELD[f] || f)}</span> ${beforeAfter(view, f, b[f], a[f])}`);
      }
      const nodeId = o.k === 'entry' ? o.id : '';
      const conf = conflicts.get(i), dis = !!conf;
      const meta = o.k === 'entry' ? [domainName((o.after || o.before || {}).domain), (view.types && (o.after || o.before || {}).type && view.types[(o.after || o.before).type] ? view.types[(o.after || o.before).type].name : '')].filter(Boolean).join(' · ') : '';
      const g = grp.get(i);
      res.push({ i, entry: o.k === 'entry', html: `<div class="rc ${st}${dis ? ' conf' : ''}" data-card="${i}" ${nodeId ? `data-node="${esc(nodeId)}"` : ''}>
        ${readonly ? '' : `<label class="rck" title="Include this change"><input type="checkbox" data-op="${i}" ${selected.has(i) && !dis ? 'checked' : ''} ${dis ? 'disabled' : ''} ${g ? `data-grp="${g.join(',')}"` : ''}></label>`}
        <div class="rcb"><div class="rct"><span class="rv ${st}">${verb}</span> <span class="rk">${esc(KIND[o.k] || o.k)}</span> <b>${esc(clip(o.name || o.id, 80))}</b>${meta ? ` <span class="rtag">${esc(meta)}</span>` : ''}${already.has(i) ? ' <span class="rtag">already in the workspace</span>' : ''}</div>
        ${lines.length ? `<ul class="rcl">${lines.map(l => `<li>${l}</li>`).join('')}</ul>` : ''}
        ${dis ? `<div class="rcx">Cannot be applied: ${esc(conf)}</div>` : ''}</div></div>` });
    }
    return res;
  }

  function headline(s, who) {
    const n = (k, one, many) => `${k} ${k === 1 ? one : many}`, bits = [];
    if (s.added) bits.push(`added ${n(s.added, 'entry', 'entries')}`);
    if (s.edited) bits.push(`changed ${n(s.edited, 'entry', 'entries')}`);
    if (s.deleted) bits.push(`removed ${n(s.deleted, 'entry', 'entries')}`);
    if (s.connAdded) bits.push(`added ${n(s.connAdded, 'connection', 'connections')}`);
    if (s.connRemoved) bits.push(`removed ${n(s.connRemoved, 'connection', 'connections')}`);
    if (s.connReversed) bits.push(`reversed ${n(s.connReversed, 'connection', 'connections')}`);
    if (s.connChanged) bits.push(`changed ${n(s.connChanged, 'connection', 'connections')}`);
    if (s.other) bits.push(`changed ${n(s.other, 'setting, category, connection type or view', 'settings, categories, connection types or views')}`);
    if (!bits.length) return `${who} sent no changes.`;
    const last = bits.pop(); return `${who} ${bits.length ? bits.join(', ') + ' and ' + last : last}.`;
  }

  /* ----- layout: columns by domain when entries have domains, otherwise a relaxed cloud. Deterministic. ----- */
  const BH = 32;
  const bw = n => Math.max(92, Math.min(190, Math.round(clip(n.name, 26).length * 6.8 + 34)));
  function layout(view) {
    if (view._lay) return view._lay;
    const nodes = view.nodes || [], W = 720, H = Math.max(300, Math.min(560, 100 + nodes.length * 24));
    const idx = new Map(nodes.map((n, i) => [n.id, i]));
    const doms = ['business', 'application', 'data', 'technology', ''].filter(d => nodes.some(n => (n.domain || '') === d));
    const useCols = doms.some(d => d !== '') && nodes.length > 1;
    const colX = d => W * ((doms.indexOf(d) + .5) / doms.length);
    const P = nodes.map((n, i) => {
      if (useCols) { const same = nodes.filter(m => (m.domain || '') === (n.domain || '')), k = same.indexOf(n); return { x: colX(n.domain || ''), y: H * (k + 1) / (same.length + 1) }; }
      const a = (i / Math.max(1, nodes.length)) * Math.PI * 2; return { x: W / 2 + Math.cos(a) * W * .3, y: H / 2 + Math.sin(a) * H * .3 };
    });
    const pairs = []; for (const e of view.edges || []) for (const s of [e.b, e.a]) if (s && idx.has(s.from) && idx.has(s.to)) pairs.push([idx.get(s.from), idx.get(s.to)]);
    const sizes = nodes.map(bw);
    for (let it = 0; it < 260; it++) {
      const cool = 1 - it / 260, F = P.map(() => ({ x: 0, y: 0 }));
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        let dx = P[i].x - P[j].x, dy = P[i].y - P[j].y; const d2 = dx * dx + dy * dy + 0.01, d = Math.sqrt(d2);
        const f = 7000 / d2; F[i].x += dx / d * f; F[i].y += dy / d * f; F[j].x -= dx / d * f; F[j].y -= dy / d * f;
        const ox = (sizes[i] + sizes[j]) / 2 + 14 - Math.abs(dx), oy = BH + 12 - Math.abs(dy);   // keep boxes apart
        if (ox > 0 && oy > 0) { if (oy < ox) { const s = (dy >= 0 ? 1 : -1) * oy / 2; F[i].y += s; F[j].y -= s; } else { const s = (dx >= 0 ? 1 : -1) * ox / 2; F[i].x += s; F[j].x -= s; } }
      }
      for (const [a, b] of pairs) { const dx = P[b].x - P[a].x, dy = P[b].y - P[a].y, d = Math.sqrt(dx * dx + dy * dy) || 1, f = (d - 200) * 0.02; F[a].x += dx / d * f; F[a].y += dy / d * f; F[b].x -= dx / d * f; F[b].y -= dy / d * f; }
      P.forEach((p, i) => {
        if (useCols) F[i].x += (colX(nodes[i].domain || '') - p.x) * 0.12; else { F[i].x += (W / 2 - p.x) * 0.012; }
        F[i].y += (H / 2 - p.y) * 0.012;
        p.x += Math.max(-12, Math.min(12, F[i].x)) * cool; p.y += Math.max(-12, Math.min(12, F[i].y)) * cool;
      });
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    P.forEach((p, i) => { x0 = Math.min(x0, p.x - sizes[i] / 2); x1 = Math.max(x1, p.x + sizes[i] / 2); y0 = Math.min(y0, p.y - BH); y1 = Math.max(y1, p.y + BH); });
    if (!P.length) { x0 = 0; y0 = 0; x1 = W; y1 = 200; }
    const pad = 30; view._lay = { P, sizes, idx, box: [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad] };
    return view._lay;
  }

  /* where a line from the centre of one box towards another leaves the box */
  function edgePoint(c, w, other) {
    const dx = other.x - c.x, dy = other.y - c.y; if (!dx && !dy) return { x: c.x, y: c.y };
    const sx = (w / 2 + 3) / Math.abs(dx || 1e-9), sy = (BH / 2 + 3) / Math.abs(dy || 1e-9), s = Math.min(sx, sy);
    return { x: c.x + dx * s, y: c.y + dy * s };
  }

  /* ----- the picture ----- */
  function mapSVG(view, opt = {}) {
    const mode = opt.mode || 'changes', active = opt.active || (() => true), focus = opt.focus || '';
    if (!view || !view.nodes || !view.nodes.length) return '';
    const L = layout(view), nodes = view.nodes;
    const nActive = n => n.st === 'ctx' || n.ops.every(active);
    const eActive = e => e.st === 'same' || e.ops.every(active);
    /* what each thing looks like in this mode */
    const nodeState = n => {
      if (mode === 'before') return n.st === 'add' ? null : 'plain';
      if (mode === 'after') { if (n.st === 'del') return nActive(n) ? null : 'plain'; if (n.st === 'add') return nActive(n) ? 'plain' : null; return 'plain'; }
      return nActive(n) ? n.st : 'skip';
    };
    const defs = ['add', 'del', 'edit', 'ctx', 'skip'].map(k => `<marker id="oa-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${k === 'skip' ? '#5d6a8c' : COL[k] || COL.ctx}"/></marker>`).join('');
    let edgesSVG = '', labels = '';
    const parallel = new Map();
    const drawEdge = (s, kind, dashed, ghost, label, skip, id) => {
      if (!s || !L.idx.has(s.from) || !L.idx.has(s.to)) return;
      const ia = L.idx.get(s.from), ib = L.idx.get(s.to), pa = L.P[ia], pb = L.P[ib];
      const key = [Math.min(ia, ib), Math.max(ia, ib)].join('-'), n = parallel.get(key) || 0; parallel.set(key, n + 1);
      const A = edgePoint(pa, L.sizes[ia], pb), B = edgePoint(pb, L.sizes[ib], pa);
      const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, dx = B.x - A.x, dy = B.y - A.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
      const bend = (14 + n * 16) * (ghost ? 1.3 : 1);
      const cx = mx - dy / len * bend, cy = my + dx / len * bend;
      const c = skip ? '#5d6a8c' : (COL[kind] || COL.ctx), sym = view.rels && view.rels[s.rel] && view.rels[s.rel].sym;
      edgesSVG += `<path d="M${A.x.toFixed(1)} ${A.y.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${B.x.toFixed(1)} ${B.y.toFixed(1)}" fill="none" stroke="${c}" stroke-width="${ghost ? 1.2 : kind === 'ctx' ? 1.3 : 2.2}" ${dashed ? 'stroke-dasharray="5 4"' : ''} opacity="${ghost ? .55 : kind === 'ctx' ? .5 : .95}" ${sym ? '' : `marker-end="url(#oa-${skip ? 'skip' : kind})"`} data-edge="${esc(id)}"/>`;
      if (label) { const lx = (mx + cx) / 2, ly = (my + cy) / 2; labels += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" class="oe-l" fill="${skip ? '#8b97b8' : c}" text-anchor="middle">${esc(clip(label, 30))}</text>`; }
    };
    for (const e of view.edges || []) {
      const act = eActive(e), rn = s => relName(view, s && s.rel);
      if (mode === 'before') { if (e.b) drawEdge(e.b, 'ctx', false, false, rn(e.b), false, e.id); continue; }
      if (mode === 'after') { const s = act ? e.a : (e.b || e.a); if (s) drawEdge(s, 'ctx', false, false, rn(s), false, e.id); continue; }
      /* changes */
      if (e.st === 'same') drawEdge(e.a || e.b, 'ctx', false, false, rn(e.a || e.b), false, e.id);
      else if (!act) drawEdge(e.b || e.a, 'ctx', true, false, rn(e.b || e.a) + ' (left out)', true, e.id);
      else if (e.st === 'add') drawEdge(e.a, 'add', false, false, rn(e.a), false, e.id);
      else if (e.st === 'del') drawEdge(e.b, 'del', true, false, rn(e.b), false, e.id);
      else if (e.st === 'rev') { drawEdge(e.b, 'del', true, true, '', false, e.id); drawEdge(e.a, 'edit', false, false, rn(e.a) + ' ⇄', false, e.id); }
      else { drawEdge(e.b, 'del', true, true, '', false, e.id); drawEdge(e.a, 'edit', false, false, e.b.rel !== e.a.rel ? `${rn(e.b)} → ${rn(e.a)}` : rn(e.a), false, e.id); }
    }
    let nodesSVG = '';
    nodes.forEach((n, i) => {
      const s = nodeState(n); if (!s) return;
      const p = L.P[i], w = L.sizes[i], x = p.x - w / 2, y = p.y - BH / 2;
      const col = s === 'plain' ? '#8b97b8' : s === 'skip' ? '#5d6a8c' : COL[s];
      const dom = DOMAINS[n.domain] ? DOMAINS[n.domain][1] : ((view.types && view.types[n.type] && view.types[n.type].color) || '#5d6a8c');
      const badge = s === 'add' ? '+' : s === 'del' ? '−' : s === 'edit' ? '✎' : '';
      const name = mode === 'before' && n.was ? n.was : n.name;
      nodesSVG += `<g class="oe-n ${s}${focus === n.id ? ' focus' : ''}" data-node="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(name)}${s === 'skip' ? ' (left out)' : ''}">
        <title>${esc(name)}${n.was && mode === 'changes' ? ' (was “' + esc(n.was) + '”)' : ''}${n.fields && n.fields.length && mode === 'changes' ? ' · changed: ' + esc(n.fields.map(f => FIELD[f] || f).join(', ')) : ''}</title>
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w}" height="${BH}" rx="8" fill="#101730" stroke="${col}" stroke-width="${s === 'ctx' || s === 'plain' ? 1.2 : 2.2}" ${s === 'del' || s === 'skip' ? 'stroke-dasharray="5 4"' : ''}/>
        <rect x="${(x + 1).toFixed(1)}" y="${(y + 5).toFixed(1)}" width="4" height="${BH - 10}" rx="2" fill="${dom}"/>
        <text x="${(x + 14).toFixed(1)}" y="${(y + BH / 2 + 4).toFixed(1)}" class="oe-t${s === 'del' ? ' strike' : ''}" fill="${s === 'ctx' || s === 'skip' ? '#9aa6c6' : '#e8ecf8'}">${esc(clip(name, 26))}</text>
        ${badge && mode === 'changes' ? `<circle cx="${(x + w - 2).toFixed(1)}" cy="${(y + 2).toFixed(1)}" r="9" fill="${col}"/><text x="${(x + w - 2).toFixed(1)}" y="${(y + 6).toFixed(1)}" text-anchor="middle" class="oe-b">${badge}</text>` : ''}</g>`;
    });
    const [bx, by, bwid, bh] = L.box;
    return `<svg class="oemap" style="max-width:${Math.round(bwid * 1.3)}px" viewBox="${bx.toFixed(0)} ${by.toFixed(0)} ${bwid.toFixed(0)} ${bh.toFixed(0)}" role="img" aria-label="Map of the entries this change touches" xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs>${edgesSVG}${labels}${nodesSVG}</svg>`;
  }

  G.OrbDiff = { cards, mapSVG, groups, headline, esc, layout };
})(typeof window !== 'undefined' ? window : globalThis);
