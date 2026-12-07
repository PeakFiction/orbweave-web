'use strict';
/* Orbweave web edition: sign-in, roles, review of changes, users, activity, history.
   Loaded after the renderer scripts and before boot.js. Everything here only changes what is shown;
   the server decides what is allowed. */
(function () {
  const W = window.OrbWeb;
  const ROLE_NAME = { viewer: 'Viewer', editor: 'Editor', admin: 'Admin', owner: 'Owner' };
  const ROLE_HELP = { viewer: 'Can look at maps. Cannot change anything.', editor: 'Can edit. Changes wait for an admin to approve them.', admin: 'Can edit directly, approve changes, manage viewers and editors.', owner: 'No limits. Manages admins, deletes workspaces.' };
  const RANK = { viewer: 1, editor: 2, admin: 3, owner: 4 };
  const isAdmin = () => W.user && RANK[W.user.role] >= 3;
  const fmtTime = iso => { try { return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (_) { return iso || ''; } };
  const ago = iso => { const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000); if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return fmtTime(iso); };

  /* ---------------------------------------------------------------- sign-in / setup / forced password change */
  let loginEl = null;
  function loginShell() {
    if (!loginEl) { loginEl = document.createElement('div'); loginEl.id = 'login'; document.body.appendChild(loginEl); }
    loginEl.hidden = false; document.body.classList.add('locked'); return loginEl;
  }
  function hideLogin() { if (loginEl) loginEl.hidden = true; document.body.classList.remove('locked'); }
  function showForm({ title, intro, fields, submit, note, onSubmit }) {
    const el = loginShell();
    el.innerHTML = `<div class="lbox glass"><div class="logo"><b>ORBWEAVE</b><span>Enterprise</span></div><h2>${esc(title)}</h2>${intro ? `<p class="lintro">${intro}</p>` : ''}
      <form id="l-form" autocomplete="on" novalidate>${fields.map(f => `<label class="l" for="l-${f.id}">${esc(f.label)}</label><input class="f" id="l-${f.id}" name="${f.name || f.id}" type="${f.type || 'text'}" autocomplete="${f.ac || 'off'}" spellcheck="false" ${f.max ? `maxlength="${f.max}"` : ''}>`).join('')}
      <div class="lerr" id="l-err" role="alert"></div><button class="btn primary lgo" type="submit" id="l-go">${esc(submit)}</button></form>${note ? `<p class="lnote">${note}</p>` : ''}</div>`;
    const form = $('#l-form', el), err = $('#l-err', el), go = $('#l-go', el);
    setTimeout(() => { const f = $('input', el); if (f) f.focus(); }, 30);
    return new Promise(res => {
      form.addEventListener('submit', async ev => {
        ev.preventDefault(); err.textContent = ''; go.disabled = true; const label = go.textContent; go.textContent = 'One moment…';
        const vals = Object.fromEntries(fields.map(f => [f.id, $('#l-' + f.id, el).value]));
        const out = await onSubmit(vals);
        go.disabled = false; go.textContent = label;
        if (out && out.error) { err.textContent = out.error; const pw = $('input[type=password]', el); if (pw && out.clear !== false) { pw.value = ''; pw.focus(); } return; }
        res(out);
      });
    });
  }
  async function forcedChange(reason) {
    const r = await showForm({ title: 'Choose a new password', intro: reason || 'An administrator set your password. Choose your own before you continue.',
      fields: [{ id: 'cur', label: 'Current password', type: 'password', ac: 'current-password' }, { id: 'n1', label: `New password (at least ${W.minPw || 12} characters)`, type: 'password', ac: 'new-password' }, { id: 'n2', label: 'Repeat the new password', type: 'password', ac: 'new-password' }],
      submit: 'Change password', onSubmit: async v => {
        if (v.n1 !== v.n2) return { error: 'The two new passwords do not match.' };
        const r = await W.api('POST', '/password', { current: v.cur, next: v.n1 });
        return r.ok ? { ok: true, user: r.body.user } : { error: r.body.error || 'Could not change the password.' };
      } });
    W.user = r.user; hideLogin();
  }
  async function loginFlow(setupNeeded, message) {
    let r;
    if (setupNeeded) {
      r = await showForm({ title: 'Set up Orbweave', intro: 'This is the first start. Create the owner account: it has no limits and creates every other account. You need the setup key you stored in Netlify as <b>SETUP_KEY</b>.',
        fields: [{ id: 'key', label: 'Setup key', type: 'password' }, { id: 'u', label: 'Username (lower-case letters, digits, . - _)', ac: 'username', max: 32 }, { id: 'd', label: 'Your name', ac: 'name', max: 60 },
          { id: 'p', label: `Password (at least ${W.minPw || 12} characters)`, type: 'password', ac: 'new-password' }, { id: 'p2', label: 'Repeat the password', type: 'password', ac: 'new-password' }],
        submit: 'Create the owner account', onSubmit: async v => {
          if (v.p !== v.p2) return { error: 'The two passwords do not match.' };
          const r = await W.api('POST', '/setup', { setupKey: v.key, username: v.u, displayName: v.d, password: v.p });
          return r.ok ? { ok: true, user: r.body.user } : { error: r.body.error || 'Setup failed.', clear: false };
        } });
    } else {
      r = await showForm({ title: 'Sign in', intro: message || '', fields: [{ id: 'u', label: 'Username', ac: 'username', max: 32 }, { id: 'p', label: 'Password', type: 'password', ac: 'current-password' }],
        submit: 'Sign in', note: 'Accounts are created by an administrator. There is no self-service sign-up.',
        onSubmit: async v => { const r = await W.api('POST', '/login', { username: v.u, password: v.p }); return r.ok ? { ok: true, user: r.body.user } : { error: r.body.error || 'Could not sign in.' }; } });
    }
    W.user = r.user;
    if (W.user.mustChange) await forcedChange();
    hideLogin();
  }
  async function authGate() {
    const s = await W.api('GET', '/session');
    if (s.status === 0) { loginShell().innerHTML = `<div class="lbox glass"><div class="logo"><b>ORBWEAVE</b></div><h2>Cannot reach the server</h2><p class="lintro">${esc(s.body.error)}</p><button class="btn primary" id="l-retry">Try again</button></div>`; await new Promise(r => $('#l-retry').onclick = r); return authGate(); }
    if (!s.ok) { loginShell().innerHTML = `<div class="lbox glass"><div class="logo"><b>ORBWEAVE</b></div><h2>Server problem</h2><p class="lintro">${esc(s.body.error || 'The server returned an error.')}</p></div>`; await new Promise(() => {}); }
    W.minPw = s.body.minPassword || 12;
    if (s.body.user) { W.user = s.body.user; if (W.user.mustChange) await forcedChange(); else hideLogin(); return; }
    await loginFlow(s.body.setupNeeded);
  }
  W.authGate = authGate;

  let relogging = false;
  W.on('authlost', async () => {
    if (relogging || !W.user) return; relogging = true;
    const who = W.user.username;
    await loginFlow(false, 'Your session ended. Sign in again; anything you had not saved is kept on this page.');
    relogging = false;
    if (W.user.username !== who) { location.reload(); return; }
    updateAll(); if (store.pending && typeof persist === 'function') persist();
  });
  W.on('mustchange', () => { if (!relogging) forcedChange('Choose a new password to continue.'); });

  /* ---------------------------------------------------------------- panels */
  let panelEl = null, panelState = { title: '', back: null };
  function panelShell() {
    if (!panelEl) {
      panelEl = document.createElement('div'); panelEl.id = 'wpanel'; panelEl.hidden = true; document.body.appendChild(panelEl);
      panelEl.addEventListener('mousedown', ev => { if (ev.target === panelEl) closePanel(); });
      panelEl.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.stopPropagation(); closePanel(); } });
    }
    return panelEl;
  }
  function openPanel(title, { wide = false } = {}) {
    const el = panelShell(); el.hidden = false; el.className = wide ? 'wide' : '';
    el.innerHTML = `<div class="wbox glass" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1"><div class="wh"><h3></h3><button class="x" data-w="close" title="Close" aria-label="Close">✕</button></div><div class="wb"><p class="muted" style="padding:20px">Loading…</p></div></div>`;
    $('h3', el).textContent = title; setTimeout(() => $('.wbox', el).focus(), 20); return el;
  }
  const setBody = html => { if (panelEl && !panelEl.hidden) $('.wb', panelEl).innerHTML = html; };
  const setTitle = t => { if (panelEl) $('.wh h3', panelEl).textContent = t; };
  function closePanel() { if (panelEl) { panelEl.hidden = true; $('.wb', panelEl).innerHTML = ''; } }
  const panelOpen = () => panelEl && !panelEl.hidden;
  const errBox = m => `<div class="werr">${esc(m)}</div>`;
  const wsPath = sub => '/workspaces/' + encodeURIComponent(store.file) + (sub || '');

  /* --- review changes: a plain-language card per change, and a picture of the map before / after --- */
  const D = window.OrbDiff;
  const CHIPS = [['added', 'add', 'new entr', 'y', 'ies'], ['edited', 'edit', 'changed entr', 'y', 'ies'], ['deleted', 'del', 'removed entr', 'y', 'ies'],
    ['connAdded', 'add', 'new connection', '', 's'], ['connRemoved', 'del', 'removed connection', '', 's'], ['connReversed', 'edit', 'reversed connection', '', 's'], ['connChanged', 'edit', 'changed connection', '', 's'], ['other', 'edit', 'other change', '', 's']];
  const chips = st => st ? CHIPS.filter(c => st[c[0]]).map(c => `<span class="chip ${c[1]}">${st[c[0]]} ${c[2]}${st[c[0]] === 1 ? c[3] : c[4]}</span>`).join('') : '';
  async function openReview(preId) {
    if (!store.file) { toast('Open a workspace first.', { warn: true }); return; }
    openPanel('Review changes', { wide: true }); await reviewList(preId);
  }
  async function reviewList(preId) {
    if (preId) return reviewDetail(preId);
    if (panelEl) panelEl.classList.remove('xl');
    const r = await W.api('GET', wsPath('/changes'));
    if (!r.ok) return setBody(errBox(r.body.error || 'Could not load the changes.'));
    const open = r.body.open, done = r.body.decided;
    const orow = c => `<div class="crow open" data-w="detail" data-id="${esc(c.id)}" tabindex="0"><div class="cm"><b>${esc(c.authorName || c.author)}</b> <span class="muted">@${esc(c.author)} · sent ${esc(ago(c.updatedAt))}</span></div>
      <div class="cs">${esc(D.headline(c.stats || {}, isAdmin() ? (c.authorName || c.author) : 'You'))}</div><div class="chips">${chips(c.stats)}</div><div class="cg">${isAdmin() ? 'Review' : 'See'} ›</div></div>`;
    const drow = c => `<div class="crow"><div class="cm"><b>${esc(c.authorName || c.author)}</b> <span class="muted">@${esc(c.author)}</span></div><div class="cs">${esc(c.summary)}</div><div class="cd muted">${esc(c.status)}${c.decidedBy ? ' by @' + esc(c.decidedBy) : ''}${c.decidedAt ? ' · ' + esc(ago(c.decidedAt)) : ''}${c.comment ? ' · “' + esc(c.comment) + '”' : ''}</div></div>`;
    setBody(`<div class="wsc"><h4>${isAdmin() ? 'Waiting for a decision' : 'Waiting for review'}</h4>${open.length ? open.map(orow).join('') : '<p class="muted">Nothing is waiting.</p>'}
      <h4>Recently decided</h4>${done.length ? done.map(drow).join('') : '<p class="muted">Nothing yet.</p>'}</div>`);
  }
  let review = null;
  async function reviewDetail(id) {
    setBody('<p class="muted" style="padding:20px">Loading…</p>');
    const r = await W.api('GET', wsPath('/changes/' + encodeURIComponent(id)));
    if (!r.ok) return setBody(errBox(r.body.error || 'Could not load this change.') + '<div class="wsc"><button class="btn" data-w="back">Back</button></div>');
    const c = r.body.change, pv = r.body.preview || { conflicts: [], already: [] }, view = r.body.view || { nodes: [], edges: [], rels: {}, types: {} };
    const confl = new Map(pv.conflicts.map(x => [x.i, x.reason])), already = new Set(pv.already);
    for (const [i, g] of D.groups(view)) if (!confl.has(i)) { const bad = g.find(x => confl.has(x)); if (bad !== undefined) confl.set(i, 'it belongs together with another change that cannot be applied (' + confl.get(bad) + ')'); }
    review = { id, c, view, confl, already, selected: new Set(c.ops.map(o => o.i).filter(i => !confl.has(i))), grp: D.groups(view), mode: 'changes', focus: '', readonly: !isAdmin() };
    setTitle((review.readonly ? 'Your changes' : 'Review: ' + (c.authorName || c.author))); panelEl.classList.add('xl');
    renderReview(pv);
  }
  const rvActive = i => review.selected.has(i) && !review.confl.has(i);
  function renderReview(pv) {
    const R = review, c = R.c, st = c.stats || {}, nconf = R.confl.size, hasMap = R.view.nodes && R.view.nodes.length > 0;
    const cardHTML = D.cards(c.ops, R.view, { conflicts: R.confl, already: R.already, selected: R.selected, readonly: R.readonly });
    const ents = cardHTML.filter(x => x.entry), others = cardHTML.filter(x => !x.entry);
    setBody(`<div class="wsc rvw"><div class="rhead2"><div class="rsent">${esc(D.headline(st, R.readonly ? 'You' : (c.authorName || c.author)))}</div>
        <div class="muted sm">${R.readonly ? 'Waiting for an admin to decide. Nothing changes for anyone else until then.' : `@${esc(c.author)} · started from version ${c.baseRev} · sent ${esc(ago(c.updatedAt))}`}</div><div class="chips">${chips(st)}</div></div>
      ${nconf ? `<div class="wwarn">${nconf} change${nconf === 1 ? '' : 's'} cannot be applied because the workspace changed since. ${R.readonly ? 'An admin can still approve the rest.' : 'Those are unticked. You can still approve the rest.'}</div>` : ''}
      <div class="rcols ${hasMap ? '' : 'nomap'}">
        ${hasMap ? `<div class="rmap"><div class="rtabs" role="tablist"><button data-w="mapmode" data-mode="changes" class="on">Changes</button><button data-w="mapmode" data-mode="before">Before</button><button data-w="mapmode" data-mode="after">After</button></div>
          <div class="rlegend"><span class="chip add">new</span><span class="chip edit">changed</span><span class="chip del">removed</span><span class="chip ctx">unchanged</span></div>
          <div class="rsvg" id="rsvg"></div>
          <div class="muted sm" id="rcap"></div></div>` : ''}
        <div class="rlist">${R.readonly ? '' : `<div class="rtools"><button class="lnk" data-w="selall">Select all</button> · <button class="lnk" data-w="selnone">Select none</button></div>`}
          ${ents.length ? `<h4>Entries and connections</h4>${ents.map(x => x.html).join('')}` : ''}${others.length ? `<h4>Categories, connection types, views and settings</h4>${others.map(x => x.html).join('')}` : ''}</div></div>
      <div class="rfoot"><button class="btn" data-w="back">Back</button><span class="grow"></span>${R.readonly ? '' : '<button class="btn" data-w="reject">Reject…</button><button class="btn primary" data-w="approve" id="rapprove">Approve</button>'}</div></div>`);
    refreshReview();
  }
  const CAPTION = { changes: 'What the change does to the map. Green is new, amber is changed, red is removed. Unticked changes are grey.', before: 'The map as it is now.', after: 'The map if the ticked changes are approved.' };
  function refreshReview() {
    const R = review; if (!R) return;
    const holder = $('#rsvg', panelEl); if (holder) holder.innerHTML = D.mapSVG(R.view, { mode: R.mode, active: rvActive, focus: R.focus });
    const cap = $('#rcap', panelEl); if (cap) cap.textContent = CAPTION[R.mode] + (R.view.truncated ? ' Only part of a large change is drawn here; every change is in the list.' : '');
    $$('.rtabs button', panelEl).forEach(b => b.classList.toggle('on', b.dataset.mode === R.mode));
    $$('input[data-op]', panelEl).forEach(x => { x.checked = rvActive(+x.dataset.op); });
    $$('.rc', panelEl).forEach(x => { x.classList.toggle('off', !R.readonly && !rvActive(+x.dataset.card)); x.classList.toggle('hl', !!R.focus && x.dataset.node === R.focus); });
    const b = $('#rapprove', panelEl); if (b) { const n = [...R.selected].filter(i => !R.confl.has(i)).length, t = R.c.ops.length; b.textContent = n === t ? `Approve all ${t}` : `Approve ${n} of ${t}`; b.disabled = !n; }
  }
  function reviewToggle(i, on) {
    const R = review; const g = R.grp.get(i) || [i];
    for (const x of g) { if (R.confl.has(x)) continue; if (on) R.selected.add(x); else R.selected.delete(x); }
    refreshReview();
  }
  function reviewFocus(nodeId) {
    const R = review; R.focus = R.focus === nodeId ? '' : nodeId; refreshReview();
    if (R.focus) { const card = $(`.rc[data-node="${CSS.escape(R.focus)}"]`, panelEl); if (card) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
  async function doApprove() {
    if (!review) return;
    const sel = [...review.selected].filter(i => !review.confl.has(i)).sort((x, y) => x - y);
    if (!sel.length) { toast('Tick at least one change to approve.', { warn: true }); return; }
    const btn = $('[data-w="approve"]', panelEl); btn.disabled = true;
    await flushNowAsync();
    const r = await W.api('POST', wsPath('/changes/' + encodeURIComponent(review.id) + '/approve'), { select: sel });
    if (!r.ok) { btn.disabled = false; toast(r.body.error || 'Could not approve.', { warn: true, ms: 6000 }); return; }
    const sk = (r.body.skipped || []).length, un = r.body.unselected || 0;
    review = null; await reloadFromDisk(true); updateAll(); await reviewList();
    toast(`Approved: ${r.body.applied} change${r.body.applied === 1 ? '' : 's'} applied${sk ? `, ${sk} could not be applied` : ''}${un ? `, ${un} left out` : ''}.`, { ms: 6000 });
  }
  async function doReject() {
    if (!review) return;
    const d = await showDlg({ title: 'Reject these changes', msg: 'The editor sees your reason and can send a different version.', fields: [{ id: 'c', label: 'Reason (optional)', placeholder: 'For example: please attach the source' }], buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Reject', primary: true }] });
    if (!d) return;
    const r = await W.api('POST', wsPath('/changes/' + encodeURIComponent(review.id) + '/reject'), { comment: d.values.c });
    if (!r.ok) { toast(r.body.error || 'Could not reject.', { warn: true }); return; }
    toast('Rejected.'); review = null; setTitle('Review changes'); updateAll(); await reviewList();
  }

  /* --- activity --- */
  const ACT = { login: 'signed in', 'login-failed': 'failed sign-in', setup: 'created the owner account', save: 'saved changes', 'ws-create': 'created a workspace', 'ws-rename': 'renamed a workspace', 'ws-delete': 'deleted a workspace', 'ws-restore': 'restored an earlier version', 'change-submit': 'sent changes for review', 'change-approve': 'approved changes', 'change-reject': 'rejected changes', 'change-withdraw': 'withdrew changes', 'user-create': 'created a user', 'user-update': 'changed a user', 'user-delete': 'deleted a user', 'password-change': 'changed their password' };
  async function openActivity() {
    openPanel('Activity', { wide: true });
    const r = await W.api('GET', '/audit?limit=200'); if (!r.ok) return setBody(errBox(r.body.error || 'Could not load the activity.'));
    const rows = r.body.events.map(e => {
      let more = '';
      if (e.summary) more += esc(e.summary);
      if (e.target) more += (more ? ' · ' : '') + 'user @' + esc(e.target) + (e.role ? ' as ' + esc(e.role) : '') + (e.changes ? ' (' + esc(e.changes.join(', ')) + ')' : '');
      if (e.author && !e.summary) more += 'by @' + esc(e.author);
      if (e.author && e.summary) more += ' · from @' + esc(e.author);
      if (e.comment) more += ' · “' + esc(e.comment) + '”';
      if (e.skipped) more += ' · ' + e.skipped + ' not applicable';
      return `<tr><td class="nw">${esc(fmtTime(e.t))}</td><td class="nw"><b>${esc(e.by || '?')}</b></td><td>${esc(ACT[e.action] || e.action)}${e.wsName ? ` <span class="muted">· ${esc(e.wsName)}</span>` : ''}${more ? `<div class="muted sm">${more}</div>` : ''}</td></tr>`;
    }).join('');
    setBody(`<div class="wsc"><p class="muted">The most recent 200 events. Saves by the same person within a few minutes are shown as one line.</p><table class="wt"><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody>${rows || '<tr><td colspan="3" class="muted">Nothing yet.</td></tr>'}</tbody></table></div>`);
  }

  /* --- history --- */
  async function openHistory() {
    if (!store.file) { toast('Open a workspace first.', { warn: true }); return; }
    openPanel('Version history'); const r = await W.api('GET', wsPath('/history')); if (!r.ok) return setBody(errBox(r.body.error || 'Could not load the history.'));
    const cur = r.body.current;
    setBody(`<div class="wsc"><p class="muted">Orbweave keeps recent versions of this workspace. Restoring one does not delete anything: it becomes a new version on top, and the one you replace stays in this list for a while.</p>
      <div class="hrow now"><div><b>Current version</b> <span class="muted">by @${esc(cur.by)} · ${esc(fmtTime(cur.at))}</span></div></div>
      ${r.body.history.map(h => `<div class="hrow"><div><b>Version ${h.rev}</b> <span class="muted">by @${esc(h.by)} · ${esc(fmtTime(h.at))}</span></div><button class="btn sm" data-w="restore" data-rev="${h.rev}">Restore…</button></div>`).join('') || '<p class="muted">No earlier versions yet.</p>'}</div>`);
  }
  async function doRestore(rev) {
    const d = await showDlg({ title: 'Restore version ' + rev, msg: 'The workspace goes back to how it was then. Everyone sees it immediately. Waiting change requests keep their place and are compared against the restored version.', buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Restore', primary: true }] });
    if (!d) return;
    await flushNowAsync();
    const r = await W.api('POST', wsPath('/restore'), { rev: +rev }); if (!r.ok) { toast(r.body.error || 'Could not restore.', { warn: true }); return; }
    toast('Restored.'); closePanel(); await reloadFromDisk(true);
  }

  /* --- users --- */
  let usersCache = null;
  const genPw = () => { const c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', a = new Uint32Array(16); crypto.getRandomValues(a); return [...a].map(n => c[n % c.length]).join(''); };
  async function openUsers() {
    openPanel('Users', { wide: true }); await renderUsers();
  }
  async function renderUsers() {
    const r = await W.api('GET', '/users'); if (!r.ok) return setBody(errBox(r.body.error || 'Could not load the users.'));
    usersCache = r.body; const me = W.user, grant = r.body.canGrant;
    const rows = r.body.users.map(u => {
      const self = u.username === me.username, locked = self || (me.role !== 'owner' && RANK[u.role] >= RANK[me.role]);
      return `<tr class="${u.disabled ? 'dis' : ''}"><td><b>${esc(u.displayName)}</b><div class="muted sm">@${esc(u.username)}${self ? ' · you' : ''}${u.mustChange ? ' · must set a password' : ''}</div></td>
        <td>${locked ? esc(ROLE_NAME[u.role]) : `<select class="f sm" data-w="role" data-u="${esc(u.username)}">${grant.map(g => `<option value="${g}" ${g === u.role ? 'selected' : ''}>${ROLE_NAME[g]}</option>`).join('')}</select>`}</td>
        <td>${u.disabled ? '<span class="tagw">disabled</span>' : 'active'}</td>
        <td class="ra">${locked ? '' : `<button class="btn sm" data-w="resetpw" data-u="${esc(u.username)}">Reset password…</button> <button class="btn sm" data-w="toggle" data-u="${esc(u.username)}" data-dis="${u.disabled ? 1 : 0}">${u.disabled ? 'Enable' : 'Disable'}</button>${me.role === 'owner' ? ` <button class="btn sm ghost" data-w="deluser" data-u="${esc(u.username)}">Delete…</button>` : ''}`}</td></tr>`;
    }).join('');
    setBody(`<div class="wsc"><h4>Add a user</h4><div class="uform"><div><label class="l" for="nu-u">Username</label><input class="f" id="nu-u" maxlength="32" autocomplete="off" spellcheck="false"></div>
      <div><label class="l" for="nu-d">Name</label><input class="f" id="nu-d" maxlength="60" autocomplete="off"></div>
      <div><label class="l" for="nu-r">Role</label><select class="f" id="nu-r">${grant.map(g => `<option value="${g}" ${g === 'editor' ? 'selected' : ''}>${ROLE_NAME[g]}</option>`).join('')}</select></div>
      <div class="go"><button class="btn primary" data-w="newuser">Create user</button></div></div><p class="muted sm" id="nu-help">${esc(ROLE_HELP.editor)}</p>
      <h4>People</h4><table class="wt"><thead><tr><th>User</th><th>Role</th><th>State</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`);
  }
  async function showCreds(u, pw, title) {
    await showDlg({ title, msg: `Give this to <b>${esc(u)}</b> through a channel you trust. They must choose their own password when they first sign in. It is shown only now.`,
      fields: [{ id: 'u', label: 'Username', value: u }, { id: 'p', label: 'Temporary password', value: pw }], buttons: [{ id: 'ok', label: 'Done', primary: true }] });
  }
  async function newUser() {
    const u = $('#nu-u').value.trim().toLowerCase(), d = $('#nu-d').value.trim(), role = $('#nu-r').value, pw = genPw();
    const r = await W.api('POST', '/users', { username: u, displayName: d, role, password: pw });
    if (!r.ok) { toast(r.body.error || 'Could not create the user.', { warn: true, ms: 6000 }); return; }
    await showCreds(u, pw, 'User created'); renderUsers();
  }
  async function patchUser(u, body, okMsg) {
    const r = await W.api('PATCH', '/users/' + encodeURIComponent(u), body);
    if (!r.ok) { toast(r.body.error || 'Could not change the user.', { warn: true, ms: 6000 }); renderUsers(); return false; }
    if (okMsg) toast(okMsg); renderUsers(); return true;
  }

  /* ---------------------------------------------------------------- account menu and banner */
  function mountChrome() {
    const dock = $('#dock'), set = $('#b-set'); if ($('#b-acct')) return;
    const b = document.createElement('button'); b.className = 'ib'; b.id = 'b-acct'; b.title = 'Account'; b.setAttribute('aria-label', 'Account'); set.after(b);
    const m = document.createElement('div'); m.id = 'acctmenu'; m.className = 'glass'; m.hidden = true; document.body.appendChild(m);
    const bar = document.createElement('div'); bar.id = 'rolebar'; bar.className = 'glass'; bar.hidden = true; document.body.appendChild(bar);
    b.onclick = ev => { ev.stopPropagation(); m.hidden ? openMenu() : (m.hidden = true); };
    document.addEventListener('mousedown', ev => { if (!m.hidden && !m.contains(ev.target) && ev.target !== b) m.hidden = true; });
    m.addEventListener('click', ev => { const a = ev.target.closest('[data-m]'); if (!a) return; m.hidden = true; menuClick(a.dataset.m); });
    bar.addEventListener('click', ev => { const a = ev.target.closest('[data-b]'); if (!a) return; if (a.dataset.b === 'review') openReview(); else if (a.dataset.b === 'mine') openMine(); });
    $('#wpanel') || panelShell();
    panelEl.addEventListener('click', panelClick);
    panelEl.addEventListener('keydown', ev => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('.oemap [data-node]') && review) { ev.preventDefault(); reviewFocus(ev.target.dataset.node); } });
    panelEl.addEventListener('change', ev => { const cb = ev.target.closest('input[data-op]'); if (cb && review) { reviewToggle(+cb.dataset.op, cb.checked); return; } const s = ev.target.closest('select[data-w="role"]'); if (s) patchUser(s.dataset.u, { role: s.value }, 'Role changed.'); if (ev.target.id === 'nu-r') { const h = $('#nu-help'); if (h) h.textContent = ROLE_HELP[ev.target.value] || ''; } });
    updateAll();
  }
  function openMenu() {
    const m = $('#acctmenu'), u = W.user, n = (W.ws && W.ws.openCount) || 0;
    m.innerHTML = `<div class="who"><b>${esc(u.displayName)}</b><span>@${esc(u.username)} · ${esc(ROLE_NAME[u.role])}</span></div>
      <button data-m="ws">Switch workspace…</button>
      ${isAdmin() ? `<button data-m="review">Review changes${n ? ` <span class="cnt">${n}</span>` : ''}</button><button data-m="history">Version history…</button><button data-m="users">Users…</button><button data-m="activity">Activity…</button>` : ''}
      ${u.role === 'editor' ? '<button data-m="mine">My changes…</button>' : ''}
      <button data-m="pw">Change password…</button><button data-m="out">Sign out</button>`;
    m.hidden = false;
  }
  async function menuClick(k) {
    if (k === 'ws') return menuAction('open');
    if (k === 'review') return openReview();
    if (k === 'history') return openHistory();
    if (k === 'users') return openUsers();
    if (k === 'activity') return openActivity();
    if (k === 'mine') return openMine();
    if (k === 'pw') return changePassword();
    if (k === 'out') return signOut();
  }
  async function openMine() {
    if (!store.file) return; openPanel('My changes'); await reviewList();
  }
  async function changePassword() {
    const d = await showDlg({ title: 'Change your password', fields: [{ id: 'c', label: 'Current password', type: 'password' }, { id: 'a', label: `New password (at least ${W.minPw || 12} characters)`, type: 'password' }, { id: 'b', label: 'Repeat the new password', type: 'password' }],
      buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Change', primary: true, check: v => v.a !== v.b ? 'The two new passwords do not match.' : (v.a.length < (W.minPw || 12) ? `Use at least ${W.minPw || 12} characters.` : '') }] });
    if (!d) return;
    const r = await W.api('POST', '/password', { current: d.values.c, next: d.values.a });
    toast(r.ok ? 'Password changed. Other devices are signed out.' : (r.body.error || 'Could not change the password.'), { warn: !r.ok, ms: 6000 });
  }
  async function signOut() {
    try { await flushNowAsync(); } catch (_) {}
    if (store.pending && !confirm('Some edits could not be saved. Sign out and lose them?')) return;
    store.pending = false; await W.api('POST', '/logout', {}); try { localStorage.removeItem('orb.last.' + W.user.username); } catch (_) {} location.reload();
  }

  function updateAll() {
    const b = $('#b-acct'), bar = $('#rolebar'); if (!b) return;
    const u = W.user; if (!u) return;
    b.textContent = (u.displayName || u.username).trim().slice(0, 1).toUpperCase(); b.title = `${u.displayName} · ${ROLE_NAME[u.role]}`;
    const cmd = $('#cmd'); if (cmd) cmd.placeholder = u.role === 'viewer' ? 'Search…' : (u.role === 'editor' ? 'Search, or type a new name to propose it…' : 'Search, or type a new name to add it…');
    document.body.classList.remove('role-viewer', 'role-editor', 'role-admin', 'role-owner'); document.body.classList.add('role-' + u.role);
    const ws = W.ws; let html = '';
    if (!ws || !store.file) { bar.hidden = true; return; }
    if (u.role === 'viewer') html = '<b>View only.</b> You can explore this workspace but not change it.';
    else if (u.role === 'editor') {
      const m = ws.mine || { state: 'none' };
      if (m.state === 'pending') html = `<b>Waiting for review.</b> ${esc(m.summary || 'Your changes')} <button class="btn sm" data-b="mine">Details</button>`;
      else if (m.state === 'rejected') html = `<b>Rejected</b> by @${esc(m.by || '')}${m.comment ? ': “' + esc(m.comment) + '”.' : '.'} Change it and it is sent again.`;
      else html = '<b>Editor.</b> Your changes go to an admin for approval before anyone else sees them.';
    } else if (ws.openCount) html = `<b>${ws.openCount} change request${ws.openCount === 1 ? '' : 's'} waiting.</b> <button class="btn sm primary" data-b="review">Review</button>`;
    bar.innerHTML = html; bar.hidden = !html; bar.className = 'glass ' + (u.role === 'editor' && ws.mine && ws.mine.state === 'rejected' ? 'warn' : '');
  }
  W.on('ws', c => { if (c) { document.title = c.name + ' · Orbweave'; } else document.title = 'Orbweave'; updateAll(); });
  W.on('meta', m => { if (W.ws) { if (m.openCount !== undefined) W.ws.openCount = m.openCount; if (m.mine) W.ws.mine = m.mine; else if (W.user && W.user.role === 'editor') W.ws.mine = { state: 'none' }; } updateAll(); });
  W.on('notice', n => toast(n.text, { warn: !!n.warn, ms: 9000 }));

  function panelClick(ev) {
    const nd = ev.target.closest('.oemap [data-node]'); if (nd && review) { reviewFocus(nd.dataset.node); return; }
    const cardEl = ev.target.closest('.rc[data-node]'); if (cardEl && review && !ev.target.closest('label,input,a,button')) { reviewFocus(cardEl.dataset.node); return; }
    const a = ev.target.closest('[data-w]'); if (!a) return; const k = a.dataset.w;
    if (k === 'close') return closePanel();
    if (k === 'detail') return reviewDetail(a.dataset.id);
    if (k === 'mapmode') { if (review) { review.mode = a.dataset.mode; refreshReview(); } return; }
    if (k === 'selall') { if (review) { review.c.ops.forEach(o => { if (!review.confl.has(o.i)) review.selected.add(o.i); }); refreshReview(); } return; }
    if (k === 'selnone') { if (review) { review.selected.clear(); refreshReview(); } return; }
    if (k === 'back') { setTitle(panelState.title || 'Review changes'); review = null; return reviewList(); }
    if (k === 'approve') return doApprove();
    if (k === 'reject') return doReject();
    if (k === 'restore') return doRestore(a.dataset.rev);
    if (k === 'newuser') return newUser();
    if (k === 'toggle') return patchUser(a.dataset.u, { disabled: a.dataset.dis !== '1' }, a.dataset.dis === '1' ? 'User enabled.' : 'User disabled and signed out.');
    if (k === 'resetpw') return (async () => { const pw = genPw(); const d = await showDlg({ title: 'Reset password for ' + a.dataset.u, msg: 'A new temporary password is created and the user is signed out everywhere.', buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Reset', primary: true }] }); if (!d) return; if (await patchUser(a.dataset.u, { password: pw })) showCreds(a.dataset.u, pw, 'Password reset'); })();
    if (k === 'deluser') return (async () => { const d = await showDlg({ title: 'Delete ' + a.dataset.u, msg: 'The account is removed for good. Their past activity stays in the log.', buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Delete user', primary: true }] }); if (!d) return; const r = await W.api('DELETE', '/users/' + encodeURIComponent(a.dataset.u)); toast(r.ok ? 'User deleted.' : (r.body.error || 'Could not delete.'), { warn: !r.ok }); renderUsers(); })();
  }

  /* ---------------------------------------------------------------- workspaces: start screen, create, rename, delete */
  showStart = async function (message = '') {
    document.body.classList.add('nofile');
    const w = $('#start'); w.hidden = false; $('#rolebar') && ($('#rolebar').hidden = true);
    const r = await W.api('GET', '/workspaces'); const list = r.ok ? r.body.workspaces : [];
    const u = W.user;
    w.innerHTML = `<div class="sbox glass"><div class="logo"><b>ORBWEAVE</b><span>Enterprise</span></div>
      <p class="tag2">Signed in as <b>${esc(u.displayName)}</b> <span class="muted">· ${esc(ROLE_NAME[u.role])}</span>. ${esc(ROLE_HELP[u.role])}</p>
      ${message ? `<div class="smsg">${esc(message)}</div>` : ''}${!r.ok ? `<div class="smsg">${esc(r.body.error || 'Could not load the workspaces.')}</div>` : ''}
      <div class="sbtns">${isAdmin() ? '<button class="btn primary" data-s="new">Create a workspace…</button>' : ''}<button class="btn ghost sm" data-s="tour-classic">Classic tutorial</button><button class="btn ghost sm" data-s="tour-enterprise">Enterprise tutorial</button><button class="btn ghost sm" data-s="docs">Documentation</button></div>
      <h4>Workspaces</h4>
      ${list.length ? `<div class="recent">${list.map(x => `<div class="rrow" data-p="${esc(x.id)}"><span class="rn">${esc(x.name)}</span><span class="rp">${x.entries} entr${x.entries === 1 ? 'y' : 'ies'} · version ${x.rev} · last saved by @${esc(x.updatedBy)}</span><span class="rd">${esc(ago(x.updatedAt))}</span></div>`).join('')}</div>` : `<p class="muted">${isAdmin() ? 'No workspaces yet. Create the first one.' : 'There are no workspaces yet. Ask an administrator to create one.'}</p>`}
      <div class="sfoot"><button class="btn ghost sm" data-sx="acct">Account…</button><button class="btn ghost sm" data-sx="out">Sign out</button></div></div>`;
  };
  $('#start').addEventListener('click', ev => {   // the handler in files.js covers new / open / docs / tutorials
    const b = ev.target.closest('[data-sx]'); if (!b) return;
    if (b.dataset.sx === 'acct') changePassword(); else if (b.dataset.sx === 'out') signOut();
  });

  newFlow = async function () {
    if (!isAdmin()) { toast('Only admins can create workspaces.', { warn: true }); return; }
    if (!await leaveCurrent()) return;
    const mode = await askMode(); if (!mode) { if (!store.file) showStart(); return; }
    const name = await askText('Name the workspace', 'For example: Application landscape 2027', '');
    if (name == null || !name.trim()) { if (!store.file) showStart(); return; }
    const r = await W.createWorkspace(name.trim(), emptyModel(mode));
    if (r.error) { const m = r.error.message || r.error; if (!store.file) showStart(m); else toast(m, { warn: true }); return; }
    store.file = ''; await openFlow(r.id);
  };
  const _openFlow = openFlow;
  openFlow = async function (path, o) {
    if (!path) { if (!await leaveCurrent()) return false; store.file = ''; W.leave(); await showStart(); return false; }
    return _openFlow(path, o);
  };
  const _enterFile = enterFile;
  enterFile = function (r) {
    _enterFile(r); store.name = r.name || r.file; setStatus('Opened ' + store.name);
    updateAll(); mountChrome();
  };

  /* ---------------------------------------------------------------- behaviour by role */
  /* the renderer's messages talk about "the file on disk"; here it is the saved workspace */
  const WORDS = { 'The file changed on disk — reloaded.': 'Someone saved a newer version. It is loaded now.', 'Loaded the version on disk.': 'Loaded the newest saved version.',
    'The data file changed somewhere else while you had unsaved edits.': 'Someone saved a newer version while you had unsaved edits.', 'Load file version': 'Load the newest version', 'Keep mine and overwrite': 'Keep mine' };
  const _toast = toast;
  toast = function (msg, o = {}) { _toast(WORDS[msg] || msg, Object.assign({}, o, o.actions ? { actions: o.actions.map(x => Object.assign({}, x, { label: WORDS[x.label] || x.label })) } : {})); };
  const _setStatus = setStatus;
  setStatus = function (t, warn) {
    if (/^File changed elsewhere/.test(t)) t = 'A newer version exists — choose a version';
    if (W.user && W.user.role === 'editor' && /^Saved/.test(t)) t = 'Sent for review' + t.slice(5);
    if (W.user && W.user.role === 'viewer' && /^Saved/.test(t)) t = 'View only';
    _setStatus(t, warn);
  };
  const _commit = commit;
  let roToast = 0;
  commit = function () {
    if (W.user && W.user.role === 'viewer' && !practice && store.file) {
      if (lastSnap) { loadData(JSON.parse(lastSnap)); derive(); afterRestore(); }
      if (Date.now() - roToast > 4000) { roToast = Date.now(); toast('View only: you cannot change this workspace.', { warn: true }); }
      return;
    }
    _commit();
  };
  setNodeImage = async function () { toast('Pictures are not available in the web edition yet.', { warn: true }); };

  /* Settings: replace the desktop "file" and "password" cards with workspace information */
  const _renderSettings = renderSettings;
  renderSettings = function () {
    _renderSettings();
    if (SET.tab !== 'data') return;
    const cards = $$('.dtab .card'); if (cards.length < 2) return;
    const c = W.ws || {}, role = W.user.role;
    cards[0].innerHTML = `<h4>Workspace</h4><p><b>${esc(store.name || '')}</b><br><span class="muted">Version ${esc(c.rev ?? '')} · stored on the server</span></p>
      <p class="muted" style="font-size:13px">${role === 'editor' ? 'Your edits are sent to an admin for review and appear for everyone once approved.' : role === 'viewer' ? 'You have view-only access.' : 'Changes save automatically and are visible to everyone right away. Earlier versions are kept under Account, Version history.'}</p>
      <div class="btnrow"><button class="btn" data-d="open">Switch workspace…</button>${isAdmin() ? '<button class="btn" data-d="wsrename">Rename…</button><button class="btn" data-d="newfile">New workspace…</button>' : ''}${role === 'owner' ? '<button class="btn" data-d="wsdelete">Delete this workspace…</button>' : ''}</div>`;
    cards[1].remove();
  };
  const _dataAction = dataAction;
  dataAction = async function (a) {
    if (a === 'wsrename') {
      const n = await askText('Rename the workspace', '', store.name || ''); if (!n || !n.trim()) return;
      const r = await W.api('PATCH', wsPath(), { name: n.trim() }); if (!r.ok) { toast(r.body.error || 'Could not rename.', { warn: true }); return; }
      store.name = n.trim(); if (W.ws) W.ws.name = store.name; document.title = store.name + ' · Orbweave'; renderSettings(); toast('Renamed.'); return;
    }
    if (a === 'wsdelete') {
      const d = await showDlg({ title: 'Delete this workspace', msg: `<b>${esc(store.name)}</b> and its history and pending change requests are removed for everyone. This cannot be undone.`, fields: [{ id: 'n', label: 'Type the workspace name to confirm' }], buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Delete workspace', primary: true, check: v => v.n.trim() === store.name ? '' : 'The name does not match.' }] });
      if (!d) return; const id = store.file;
      const r = await W.api('DELETE', wsPath()); if (!r.ok) { toast(r.body.error || 'Could not delete.', { warn: true }); return; }
      store.pending = false; store.file = ''; closeModal(); W.leave(); W.rememberLast(''); showStart(); return;
    }
    if (a === 'saveas' || a === 'reveal' || a === 'password') return;
    return _dataAction(a);
  };

  addEventListener('keydown', ev => {
    if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && !ev.altKey && ev.key.toLowerCase() === 's') { ev.preventDefault(); if (store.file) menuAction('save'); }
  });
  addEventListener('beforeunload', ev => { if (store.pending || store.conflict) { ev.preventDefault(); ev.returnValue = ''; } });

  W.mountChrome = mountChrome; W.updateAll = updateAll;
})();
