'use strict';
/* =====================================================================
   Architecture views: the screens for stakeholders, concerns, viewpoints and views, and the coverage report.
   The logic is in archlib.js (ARCH). State lives in core.js: stakeholders, concerns, viewpoints, views, activeArch, archScope.
   A "filter" (the old "view") hides things by hand. An architecture "view" applies a viewpoint: it keeps only what that viewpoint is about.
   ===================================================================== */
const AR = { sub: 'registry', vp: null, vw: null };
const arModel = () => ({ stakeholders, concerns, viewpoints, views });
const arVp = id => ARCH.viewpointById(arModel(), id);
const arName = (list, id) => { const x = list.find(y => y.id === id); return x ? x.name : ''; };
const arSubs = [['registry', 'Stakeholders & concerns'], ['viewpoints', 'Viewpoints'], ['views', 'Views'], ['coverage', 'Coverage']];

function arFix() {
  if (AR.vp && !arVp(AR.vp)) AR.vp = null;
  if (!AR.vp) AR.vp = viewpoints[0] ? viewpoints[0].id : (eaCfg.on ? ARCH.BUILTIN[0].id : null);
  if (AR.vw && !views.some(v => v.id === AR.vw)) AR.vw = null;
  if (!AR.vw && views[0]) AR.vw = views[0].id;
}

/* ---------------- showing a view ---------------- */
function applyArch(id, { fit = true } = {}) {
  const v = views.find(x => x.id === id); if (!v) return;
  const vp = arVp(v.viewpoint);
  archScope = vp ? (e => ARCH.inScope(vp, e, typeById, EA)) : null;
  activeArch = v.id;
  const f = v.filter && allViews().find(x => x.id === v.filter);
  applyLens(f || BUILTIN_LENSES[0], { fit: false }); /* recomputes what is visible; the view's scope is applied on top */
  if (fit) fitAll();
  if (viewMode === 'index') renderIndex();
  renderArchBar();
}
function clearArch({ fit = true } = {}) {
  activeArch = null; archScope = null;
  clearOverlay(); recomputeVis(); renderHud(); reheat(.3); if (fit) fitAll();
  if (viewMode === 'index') renderIndex();
}
const arReapply = () => { if (activeArch) { if (views.some(v => v.id === activeArch)) applyArch(activeArch, { fit: false }); else clearArch({ fit: false }); } };

function renderArchBar() {
  const b = $('#archbar'); if (!b) return;
  if (!views.length && !activeArch) { b.hidden = true; return; }
  b.hidden = false;
  const n = archScope ? entries.filter(e => archScope(e)).length : entries.length;
  const v = views.find(x => x.id === activeArch), vp = v && arVp(v.viewpoint);
  b.innerHTML = `<span class="abl">View</span><select id="ab-sel" aria-label="Architecture view"><option value="">None (everything)</option>${views.map(x => `<option value="${esc(x.id)}" ${x.id === activeArch ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`
    + (v ? `<span class="abn" title="${esc(vp ? 'Viewpoint: ' + vp.name : 'This view has no viewpoint, so it shows everything')}">${vp ? esc(vp.name) + ' · ' : ''}${n} of ${entries.length}</span>` : '')
    + `<button class="lnkb" data-arman="1">Manage</button>`;
}

/* ---------------- Settings tab ---------------- */
const arChip = (attrs, on, text, color) => `<button type="button" class="pillf ${on ? 'on' : ''}" ${attrs} ${color && on ? `style="border-color:${color}"` : ''}>${esc(text)}</button>`;
const arTog = (k, id, f, v) => `data-artog="${k}" data-id="${esc(id)}" data-f="${f}" data-v="${esc(v)}"`;
const arInp = (k, id, f, val, ph, cls = 'f') => `<input class="${cls}" data-arf="${k}.${f}" data-id="${esc(id)}" value="${esc(val)}" placeholder="${esc(ph || '')}" autocomplete="off" aria-label="${esc(ph || f)}">`;

function arStakeChips(k, id, f, sel) {
  return stakeholders.length ? stakeholders.map(s => arChip(arTog(k, id, f, s.id), sel.includes(s.id), s.name)).join('') : '<span class="muted small">No stakeholders yet. Add them under “Stakeholders & concerns”.</span>';
}
function arConcernChips(k, id, f, sel, usual) {
  return concerns.length ? concerns.map(c => arChip(arTog(k, id, f, c.id), sel.includes(c.id), c.name + (usual && usual.includes(c.id) ? ' ·' : ''))).join('') : '<span class="muted small">No concerns yet. Add them under “Stakeholders & concerns”.</span>';
}

function arRegistryHTML() {
  return `<p class="muted small ar-intro">A <b>stakeholder</b> is someone who needs something from the architecture. A <b>concern</b> is something a stakeholder cares about, such as cost, security or the risk of a change. Write them down here, then make views that answer them.</p>
  <h4 class="arh">Stakeholders <span class="muted small">${stakeholders.length}</span></h4>
  ${stakeholders.map(s => `<div class="arrow">${arInp('st', s.id, 'name', s.name, 'Name')}${arInp('st', s.id, 'role', s.role, 'Role or team (optional)')}<button class="ib" data-ardel="st" data-id="${esc(s.id)}" title="Delete" aria-label="Delete ${esc(s.name)}">✕</button></div>`).join('') || '<div class="muted small">None yet.</div>'}
  <div class="btnrow"><button class="btn sm" data-aradd="st">＋ Add stakeholder</button></div>
  <h4 class="arh" style="margin-top:18px">Concerns <span class="muted small">${concerns.length}</span></h4>
  ${concerns.map(c => `<div class="arcard"><div class="arrow">${arInp('co', c.id, 'name', c.name, 'What they care about')}<button class="ib" data-ardel="co" data-id="${esc(c.id)}" title="Delete" aria-label="Delete ${esc(c.name)}">✕</button></div>
    <div class="archips"><span class="muted small">Who cares:</span>${arStakeChips('co', c.id, 'stakeholders', c.stakeholders)}</div></div>`).join('') || '<div class="muted small">None yet.</div>'}
  <div class="btnrow"><button class="btn sm" data-aradd="co">＋ Add concern</button></div>`;
}

function arElementGrid(vp) {
  return EA.LAYERS.map(L => {
    const els = EA.EL_LIST.filter(x => x[2] === L.id); if (!els.length) return '';
    return `<div class="arlayer"><div class="arlt" style="color:${L.color}">${esc(L.name)}</div><div class="argrid">${els.map(([k, n]) => `<label class="chk"><input type="checkbox" ${arTog('vp', vp.id, 'elements', k)} ${vp.elements.includes(k) ? 'checked' : ''}> ${esc(n)}</label>`).join('')}</div></div>`;
  }).join('');
}
function arFitCount(vp) { return entries.filter(e => ARCH.inScope(vp, e, typeById, EA)).length; }

function arViewpointsHTML() {
  const sideItem = v => `<button class="lchip ${AR.vp === v.id ? 'on' : ''}" data-arselvp="${esc(v.id)}">${esc(v.name)}</button>`;
  const grp = (t, src) => `<div class="muted small arg">${t}</div>${ARCH.BUILTIN.filter(v => v.source === src).map(sideItem).join('')}`;
  const side = `<div class="side" id="set-side"><div class="muted small arg">Your viewpoints</div>${viewpoints.map(sideItem).join('') || '<div class="muted small" style="margin:0 8px 6px">None yet.</div>'}
    <button class="btn sm" style="margin:8px" data-arnewvp="1">＋ New viewpoint</button>
    ${eaCfg.on ? grp('TOGAF 9.1 recommended views', 'TOGAF 9.1 recommended views') + grp('ArchiMate 3.2 examples', 'ArchiMate 3.2 example viewpoints')
      : '<div class="muted small" style="margin:12px 8px">The built-in viewpoints are about ArchiMate elements. Turn on Enterprise mode to see them.</div>'}</div>`;
  const vp = AR.vp && arVp(AR.vp);
  let main;
  if (!vp || (vp.builtin && !eaCfg.on)) main = `<div class="empty">No viewpoint selected.<br><br>A viewpoint says how to look at the architecture for a kind of stakeholder: which things to show, and what to leave out. Make your own with “New viewpoint”.</div>`;
  else if (vp.builtin) {
    main = `<h4 class="arh">${esc(vp.name)} <span class="tagmini">${esc(vp.source)}</span></h4>
      <p>${esc(vp.desc)}</p>
      <label class="l">Usually for</label><div class="arplain">${vp.stakeholders.map(esc).join(', ')}</div>
      <label class="l">Usually answers</label><div class="arplain">${vp.concerns.map(esc).join(', ')}</div>
      <label class="l">Shows these ArchiMate elements</label><div class="arels">${vp.elements.map(k => { const d = EA.ELEMENTS[k]; return `<span class="pillf dpill"><i class="dot" style="--c:${d.color}"></i>${esc(d.label)}</span>`; }).join('')}</div>
      <div class="muted small" style="margin-top:10px">${arFitCount(vp)} of your ${entries.length} entries fit this viewpoint. Connections are shown when both ends fit. This is a built-in viewpoint, written in Orbweave’s own words; copy it to change it.</div>
      <div class="btnrow" style="margin-top:12px"><button class="btn" data-armkview="${esc(vp.id)}">Make a view from this</button><button class="btn ghost" data-arcopy="${esc(vp.id)}">Copy as my own viewpoint</button></div>`;
  } else {
    main = `<label class="l" style="margin-top:6px">Name</label>${arInp('vp', vp.id, 'name', vp.name, 'Viewpoint name')}
      <label class="l">What it is for</label><textarea class="f" rows="2" data-arf="vp.desc" data-id="${esc(vp.id)}" placeholder="In a sentence or two: who looks at this and why">${esc(vp.desc)}</textarea>
      <label class="l">Stakeholders it is for</label><div class="archips">${arStakeChips('vp', vp.id, 'stakeholders', vp.stakeholders)}</div>
      <label class="l">Concerns it answers</label><div class="archips">${arConcernChips('vp', vp.id, 'concerns', vp.concerns)}</div>
      <label class="l">How it is shown</label><select class="f" data-arf="vp.technique" data-id="${esc(vp.id)}" style="max-width:300px"><option value="diagram" ${vp.technique === 'diagram' ? 'selected' : ''}>Diagram (the map)</option><option value="catalog" ${vp.technique === 'catalog' ? 'selected' : ''}>Catalog (the Index list)</option></select>
      <div class="muted small" style="margin:12px 0 2px"><b>What it shows.</b> Pick the categories and, in Enterprise mode, the ArchiMate elements it is about. An entry is shown if it matches any pick. Pick nothing to show everything.</div>
      <label class="l">Categories</label><div class="opts vlist">${types.length ? types.map(t => `<label class="chk"><input type="checkbox" ${arTog('vp', vp.id, 'types', t.id)} ${vp.types.includes(t.id) ? 'checked' : ''}> <i class="dot" style="--c:${t.color}"></i>${esc(t.name)}</label>`).join('') : '<span class="muted small">No categories yet.</span>'}</div>
      ${eaCfg.on ? `<label class="l">ArchiMate elements</label>${arElementGrid(vp)}
      <label class="l">Only these domains (optional)</label><div class="argrid">${EA.DOMAINS.map(([k, n, c]) => `<label class="chk"><input type="checkbox" ${arTog('vp', vp.id, 'domains', k)} ${vp.domains.includes(k) ? 'checked' : ''}> <i class="dot" style="--c:${c}"></i>${esc(n)}</label>`).join('')}<label class="chk"><input type="checkbox" ${arTog('vp', vp.id, 'domains', '_none')} ${vp.domains.includes('_none') ? 'checked' : ''}> No domain</label></div>` : ''}
      <label class="l">Guidance for whoever builds the view (optional)</label><textarea class="f" rows="2" data-arf="vp.guidance" data-id="${esc(vp.id)}" placeholder="Notes on how to read or build this view">${esc(vp.guidance)}</textarea>
      <div class="muted small" style="margin-top:10px">${arFitCount(vp)} of your ${entries.length} entries fit this viewpoint.</div>
      <div class="btnrow" style="margin-top:12px"><button class="btn" data-armkview="${esc(vp.id)}">Make a view from this</button><button class="btn ghost" data-ardel="vp" data-id="${esc(vp.id)}">Delete this viewpoint…</button></div>`;
  }
  return `<div class="mb">${side}<div class="scroll">${arSubBar()}${main}</div></div>`;
}

function arViewsHTML() {
  const v = views.find(x => x.id === AR.vw);
  const side = `<div class="side" id="set-side">${views.map(x => `<button class="lchip ${v && x.id === v.id ? 'on' : ''}" data-arselvw="${esc(x.id)}">${esc(x.name)}${activeArch === x.id ? '<span class="tagmini">showing</span>' : ''}</button>`).join('') || '<div class="muted small" style="margin:6px 8px">None yet.</div>'}
    <button class="btn sm" style="margin:10px 8px" data-arnewvw="1">＋ New view</button></div>`;
  let main;
  if (!v) main = `<div class="empty">No views yet.<br><br>A view applies a viewpoint to your architecture, for one group of stakeholders and their concerns. Make one with “New view”, or pick a viewpoint and press “Make a view from this”.</div>`;
  else {
    const vp = arVp(v.viewpoint), usual = vp ? (vp.builtin ? [] : vp.concerns) : [];
    const opt = (id, n, sel) => `<option value="${esc(id)}" ${sel ? 'selected' : ''}>${esc(n)}</option>`;
    const builtinOpts = (src, t) => `<optgroup label="${t}">${ARCH.BUILTIN.filter(b => b.source === src).map(b => opt(b.id, b.name, v.viewpoint === b.id)).join('')}</optgroup>`;
    const sel = `<select class="f" data-arf="vw.viewpoint" data-id="${esc(v.id)}" style="max-width:380px"><option value="">No viewpoint (shows everything)</option>
      ${viewpoints.length ? `<optgroup label="Your viewpoints">${viewpoints.map(x => opt(x.id, x.name, v.viewpoint === x.id)).join('')}</optgroup>` : ''}
      ${eaCfg.on || (vp && vp.builtin) ? builtinOpts('TOGAF 9.1 recommended views', 'TOGAF 9.1 recommended views') + builtinOpts('ArchiMate 3.2 example viewpoints', 'ArchiMate 3.2 examples') : ''}</select>`;
    const flt = `<select class="f" data-arf="vw.filter" data-id="${esc(v.id)}" style="max-width:380px"><option value="">No filter (start from everything)</option>${allViews().map(l => opt(l.id, l.name, v.filter === l.id)).join('')}</select>`;
    main = `<label class="l" style="margin-top:6px">View name</label>${arInp('vw', v.id, 'name', v.name, 'View name')}
      <label class="l">Viewpoint</label>${sel}
      ${vp ? `<div class="muted small" style="margin-top:4px">${esc(vp.desc)}${vp.technique === 'catalog' ? ' Best read in the Index.' : ''}${vp.builtin && !eaCfg.on ? ' <b>Enterprise mode is off, so nothing matches this viewpoint.</b>' : ''}</div>` : (v.viewpoint ? '<div class="muted small bad" style="margin-top:4px">The viewpoint this view used was deleted. Pick another.</div>' : '')}
      <label class="l">Concerns this view answers</label><div class="archips">${arConcernChips('vw', v.id, 'concerns', v.concerns, usual)}</div>
      ${vp && vp.builtin && vp.concerns.length ? `<div class="muted small" style="margin-top:6px">This viewpoint usually answers: ${vp.concerns.map(esc).join('; ')}. <button class="lnk" data-arseed="${esc(v.id)}">Add these to my concerns and to this view</button></div>` : ''}
      <label class="l">Also apply this filter</label>${flt}
      <label class="l">Note (optional)</label><textarea class="f" rows="2" data-arf="vw.note" data-id="${esc(v.id)}" placeholder="Anything a reader of this view should know">${esc(v.note)}</textarea>
      <div class="btnrow" style="margin-top:12px"><button class="btn" data-arshow="${esc(v.id)}">Show this view</button><button class="btn ghost" data-ardel="vw" data-id="${esc(v.id)}">Delete this view…</button></div>`;
  }
  return `<div class="mb">${side}<div class="scroll">${arSubBar()}${main}</div></div>`;
}

/* ---------------- coverage (Settings and Index) ---------------- */
function archCoverageHTML() {
  const c = ARCH.coverage(arModel());
  if (!stakeholders.length && !concerns.length && !views.length)
    return `<div class="empty">Nothing to check yet.<br><br>Add stakeholders and their concerns, make views, and this page shows which concerns still have no view.<br><br><button class="btn" data-arman="1">Open Viewpoints</button></div>`;
  const stat = (n, t, cls = '') => `<div class="eastat ${cls}"><b>${n}</b><span>${esc(t)}</span></div>`;
  const names = ids => ids.map(i => esc(arName(stakeholders, i))).filter(Boolean).join(', ') || '<span class="muted">nobody</span>';
  const vnames = ids => ids.map(i => esc(arName(views, i))).join(', ');
  const tbl = (head, rows) => `<table class="eatbl"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  let h = `<div class="eastats">${stat(c.concerns.length, 'concerns')}${stat(c.covered.length, 'have a view', c.covered.length ? 'good' : '')}${stat(c.uncovered.length, 'have no view', c.uncovered.length ? 'bad' : 'good')}${stat(views.length, 'views')}</div>`;
  h += `<h4 class="arh" style="margin-top:16px">Concerns with no view</h4>`;
  h += c.uncovered.length ? tbl(['Concern', 'Who cares', ''], c.uncovered.map(x => `<tr><td>${esc(x.name)}</td><td>${names(x.stakeholders)}</td><td><button class="btn sm" data-arcov="${esc(x.id)}">Make a view</button></td></tr>`))
    : '<div class="muted small">Every concern is answered by at least one view.</div>';
  if (c.covered.length) h += `<h4 class="arh" style="margin-top:16px">Concerns that have a view</h4>` + tbl(['Concern', 'Who cares', 'Views'], c.covered.map(x => `<tr><td>${esc(x.name)}</td><td>${names(x.stakeholders)}</td><td>${vnames(x.views)}</td></tr>`));
  const more = [];
  if (c.noStakeholder.length) more.push(['Concerns nobody has claimed', c.noStakeholder.map(x => esc(x.name))]);
  if (c.stakeholdersNoConcern.length) more.push(['Stakeholders with no concern recorded', c.stakeholdersNoConcern.map(x => esc(x.name))]);
  if (c.stakeholdersUnserved.length) more.push(['Stakeholders none of whose concerns has a view', c.stakeholdersUnserved.map(x => esc(x.name))]);
  if (c.viewsNoConcern.length) more.push(['Views that answer no concern', c.viewsNoConcern.map(x => esc(x.name))]);
  if (c.viewsMissingViewpoint.length) more.push(['Views whose viewpoint is missing', c.viewsMissingViewpoint.map(x => esc(x.name))]);
  if (c.viewpointsUnused.length) more.push(['Your viewpoints no view uses', c.viewpointsUnused.map(x => esc(x.name))]);
  for (const [t, l] of more) h += `<h4 class="arh" style="margin-top:16px">${t}</h4><div class="arplain">${l.join(', ')}</div>`;
  return h;
}
function arCoverageTabHTML() { return `<div class="mb"><div class="scroll">${arSubBar()}${archCoverageHTML()}</div></div>`; }

function arSubBar() {
  const un = arUncCount();
  return `<div class="arsub">${arSubs.map(([k, n]) => `<button class="pillf ${AR.sub === k ? 'on' : ''}" data-arsub="${k}">${n}${k === 'coverage' && un ? ` <span class="tagmini">${un}</span>` : ''}</button>`).join('')}</div>`;
}
const arUncCount = () => ARCH.coverage(arModel()).uncovered.length;

function archSettingsHTML() {
  arFix();
  if (AR.sub === 'viewpoints') return arViewpointsHTML();
  if (AR.sub === 'views') return arViewsHTML();
  if (AR.sub === 'coverage') return arCoverageTabHTML();
  return `<div class="mb"><div class="scroll">${arSubBar()}${arRegistryHTML()}</div></div>`;
}
const archIndexTab = () => (stakeholders.length || concerns.length || views.length || ix.tab === 'coverage')
  ? `<button class="tab ${ix.tab === 'coverage' ? 'on' : ''}" data-tab="coverage">Coverage${arUncCount() ? ` (${arUncCount()})` : ''}</button>` : '';

/* ---------------- actions ---------------- */
function arChanged(scope) { commit(); if (scope) arReapply(); renderHud(); }
function arRender() { if (typeof rerenderKeepingFocus === 'function') rerenderKeepingFocus(); else renderSettings(); }
function arOpen(sub) { AR.sub = sub; if ($('#modal').hidden) openSettings('arch'); else { SET.tab = 'arch'; renderSettings(); } }
function arNewView(vpId, cIds, name) {
  const vp = arVp(vpId);
  const v = ARCH.normView({ id: uid('w'), name: name || (vp ? vp.name : 'New view'), viewpoint: vpId || '', concerns: cIds || (vp && !vp.builtin ? vp.concerns : []) });
  views.push(v); AR.vw = v.id; AR.sub = 'views'; return v;
}
function arDelete(kind, id) {
  if (kind === 'st') {
    const s = stakeholders.find(x => x.id === id); if (!s) return;
    if (!confirm(`Delete the stakeholder “${s.name}”? Their concerns stay.`)) return;
    stakeholders = stakeholders.filter(x => x.id !== id);
    for (const c of concerns) c.stakeholders = c.stakeholders.filter(x => x !== id);
    for (const v of viewpoints) v.stakeholders = v.stakeholders.filter(x => x !== id);
  } else if (kind === 'co') {
    const c = concerns.find(x => x.id === id); if (!c) return;
    const n = views.filter(v => v.concerns.includes(id)).length;
    if (!confirm(n ? `Delete the concern “${c.name}”? ${n} view${n === 1 ? '' : 's'} will no longer list it.` : `Delete the concern “${c.name}”?`)) return;
    concerns = concerns.filter(x => x.id !== id);
    for (const v of viewpoints) v.concerns = v.concerns.filter(x => x !== id);
    for (const v of views) v.concerns = v.concerns.filter(x => x !== id);
  } else if (kind === 'vp') {
    const vp = viewpoints.find(x => x.id === id); if (!vp) return;
    const n = views.filter(v => v.viewpoint === id).length;
    if (!confirm(n ? `Delete the viewpoint “${vp.name}”? ${n} view${n === 1 ? '' : 's'} made from it will show everything until you pick another.` : `Delete the viewpoint “${vp.name}”?`)) return;
    viewpoints = viewpoints.filter(x => x.id !== id);
    for (const v of views) if (v.viewpoint === id) v.viewpoint = '';
    AR.vp = null;
  } else if (kind === 'vw') {
    const v = views.find(x => x.id === id); if (!v) return;
    if (!confirm(`Delete the view “${v.name}”? Your entries are not affected.`)) return;
    views = views.filter(x => x.id !== id); AR.vw = null;
  }
  arChanged(true); arRender();
}

document.addEventListener('click', ev => {
  const t = ev.target, q = s => t.closest && t.closest(s);
  let b;
  if ((b = q('[data-arman]'))) { arOpen(AR.sub); return; }
  if ((b = q('[data-arcov]'))) { arNewView(viewpoints[0] ? viewpoints[0].id : (eaCfg.on ? 'bi:am-layered' : ''), [b.dataset.arcov], arName(concerns, b.dataset.arcov)); arChanged(false); arOpen('views'); return; }
  if ($('#modal').hidden || SET.tab !== 'arch') return;
  if ((b = q('[data-arsub]'))) { AR.sub = b.dataset.arsub; renderSettings(); return; }
  if ((b = q('[data-aradd]'))) {
    const k = b.dataset.aradd;
    if (k === 'st') { const s = ARCH.normStakeholder({ id: uid('s'), name: 'New stakeholder' }); stakeholders.push(s); arChanged(false); arRender(); focusArRow('st.name', s.id); }
    else { const c = ARCH.normConcern({ id: uid('c'), name: 'New concern' }); concerns.push(c); arChanged(false); arRender(); focusArRow('co.name', c.id); }
    return;
  }
  if ((b = q('[data-ardel]'))) { arDelete(b.dataset.ardel, b.dataset.id); return; }
  if ((b = q('[data-artog]'))) {
    const arr = { co: concerns, vp: viewpoints, vw: views }[b.dataset.artog], o = arr && arr.find(x => x.id === b.dataset.id); if (!o) return;
    const a = o[b.dataset.f] || (o[b.dataset.f] = []), i = a.indexOf(b.dataset.v); i >= 0 ? a.splice(i, 1) : a.push(b.dataset.v);
    arChanged(b.dataset.artog === 'vp' && ['elements', 'types', 'domains'].includes(b.dataset.f));
    if (b.tagName === 'BUTTON') arRender();
    return;
  }
  if ((b = q('[data-arselvp]'))) { AR.vp = b.dataset.arselvp; renderSettings(); return; }
  if ((b = q('[data-arselvw]'))) { AR.vw = b.dataset.arselvw; renderSettings(); return; }
  if ((b = q('[data-arnewvp]'))) { const v = ARCH.normViewpoint({ id: uid('p'), name: 'New viewpoint' }); viewpoints.push(v); AR.vp = v.id; arChanged(false); renderSettings(); focusArRow('vp.name', v.id); return; }
  if ((b = q('[data-arnewvw]'))) { const vp = viewpoints[0] ? viewpoints[0].id : (eaCfg.on ? 'bi:am-layered' : ''); arNewView(vp, null, 'New view'); arChanged(false); renderSettings(); focusArRow('vw.name', AR.vw); return; }
  if ((b = q('[data-armkview]'))) { arNewView(b.dataset.armkview); arChanged(false); renderSettings(); focusArRow('vw.name', AR.vw); return; }
  if ((b = q('[data-arcopy]'))) {
    const src = arVp(b.dataset.arcopy); if (!src) return;
    const seeded = ARCH.seed(src, stakeholders, concerns, () => uid('s'));
    const sIds = stakeholders.filter(s => src.stakeholders.some(n => n.toLowerCase() === s.name.toLowerCase())).map(s => s.id);
    const v = ARCH.normViewpoint({ id: uid('p'), name: src.name + ' (mine)', desc: src.desc, stakeholders: sIds, concerns: seeded, elements: src.elements, technique: src.technique });
    viewpoints.push(v); AR.vp = v.id; arChanged(false); renderSettings(); toast('Copied. The stakeholders and concerns were added to your registry.'); return;
  }
  if ((b = q('[data-arseed]'))) {
    const v = views.find(x => x.id === b.dataset.arseed), vp = v && arVp(v.viewpoint); if (!v || !vp) return;
    const ids = ARCH.seed(vp, stakeholders, concerns, () => uid('s'));
    for (const id of ids) if (!v.concerns.includes(id)) v.concerns.push(id);
    arChanged(false); arRender(); return;
  }
  if ((b = q('[data-arshow]'))) { const id = b.dataset.arshow; closeModal(); applyArch(id); return; }
});
function focusArRow(f, id) { setTimeout(() => { const n = document.querySelector(`#mbox [data-arf="${f}"][data-id="${id}"]`); if (n) { n.focus(); if (n.select) n.select(); } }, 40); }

document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'ab-sel') { return; }
  const f = t.dataset && t.dataset.arf; if (!f) return;
  const [k, field] = f.split('.'), arr = { st: stakeholders, co: concerns, vp: viewpoints, vw: views }[k], o = arr && arr.find(x => x.id === t.dataset.id); if (!o) return;
  const lim = { name: 120, role: 120, desc: 2000, guidance: 2000, note: 1000 }[field];
  o[field] = lim ? t.value.slice(0, lim) : t.value;
  if (field === 'name' && !o.name.trim()) o.name = k === 'vw' ? 'View' : k === 'vp' ? 'Viewpoint' : k === 'co' ? 'Concern' : 'Stakeholder';
  const reapply = (k === 'vw' && (field === 'viewpoint' || field === 'filter'));
  arChanged(reapply);
  if (k === 'vw' && field === 'viewpoint') {
    const vp = arVp(o.viewpoint); if (vp && !vp.builtin && !o.concerns.length) o.concerns = vp.concerns.slice();
    arRender();
  }
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'ab-sel') { t.value ? applyArch(t.value) : clearArch(); }
});
