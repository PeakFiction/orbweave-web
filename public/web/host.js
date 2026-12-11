'use strict';
/* The web edition's stand-in for the desktop "host". The renderer was written to talk to files on a computer;
   here the same calls talk to the server instead. A "file" is a workspace, and its path is the workspace id.
   Loaded BEFORE core.js, which reads window.orbHost once.
   What a person may do in the open workspace is in ctx.access (sent by the server, and re-sent with every poll):
     access.direct   saves go straight in          access.propose  saves become a change request
     access.admin    admin, superadmin or owner    access.approve  may approve or reject change requests */
(function () {
  const WEB = window.OrbWeb = { user: null, ws: null, listeners: {}, guest: '' };
  const emit = (n, d) => (WEB.listeners[n] || []).forEach(f => { try { f(d); } catch (_) {} });
  WEB.on = (n, f) => { (WEB.listeners[n] = WEB.listeners[n] || []).push(f); };

  async function api(method, path, body) {
    let r;
    try {
      r = await fetch('/api' + path, { method, credentials: 'same-origin', cache: 'no-store',
        headers: Object.assign({ 'x-orbweave': '1' }, body !== undefined ? { 'content-type': 'application/json' } : {}),
        body: body !== undefined ? JSON.stringify(body) : undefined });
    } catch (e) { return { status: 0, ok: false, body: { error: 'Cannot reach the server. Check the connection.' } }; }
    let j = {}; try { j = await r.json(); } catch (_) {}
    if (r.status >= 500 && j && j.error && (j.ref || j.detail)) j.error += ' (reference ' + (j.ref || '?') + (j.detail ? ': ' + j.detail : '') + ')';   // lets a problem be reported precisely
    if (r.status === 401 && !/^\/(login|setup|session|signup|verify|join|reset|recover|2fa|shared|invite)/.test(path) && !WEB.guest) emit('authlost');
    if (r.status === 403 && j && j.mustChange) emit('mustchange');
    if (r.status === 403 && j && j.needEmail) emit('needemail');
    return { status: r.status, ok: r.ok, body: j };
  }
  WEB.api = api;

  const lsGet = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const who = () => WEB.user ? WEB.user.username : '';
  const tutKey = () => 'orb.tut.' + who();
  const lastKey = () => 'orb.last.' + who();
  WEB.rememberLast = id => lsSet(lastKey(), id || '');

  const acc = () => (ctx && ctx.access) || { direct: false, propose: false, admin: false, approve: false };
  const tokenOf = c => c.rev + '.' + (c.mine ? c.mine.state : 'x') + '.' + ((c.access && c.access.role) || '');
  const err = (message, code) => ({ error: { message, code } });
  /* the renderer thinks in "read only / sends for review / saves directly" */
  WEB.mode = () => { const a = acc(); return a.direct ? 'direct' : a.propose ? 'propose' : 'read'; };

  /* what we know about the workspace that is open */
  let ctx = null;
  const setCtx = (j, model) => {
    ctx = { id: j.id, name: j.name, rev: j.rev, access: j.access, mine: j.mine || null, openCount: j.openCount, lastSent: null, model };
    WEB.ws = ctx; emit('ws', ctx);
  };
  const base = () => WEB.guest ? '/shared/' + encodeURIComponent(WEB.guest) : '/workspaces/' + encodeURIComponent(ctx.id);

  const host = {
    async status() {
      let tutorials = {}; try { tutorials = JSON.parse(lsGet(tutKey()) || '{}'); } catch (_) {}
      return { recent: [], last: WEB.guest ? (WEB.guestWs || '') : (WEB.user ? (lsGet(lastKey()) || '') : ''), pendingOpen: '', tutorials, web: true };
    },
    async open(opts) {
      const id = opts && opts.path; if (!id) return { canceled: true };
      const reopen = ctx && ctx.id === id;
      // someone whose proposal is still waiting: carry their unreviewed changes onto the newest version
      if (reopen && acc().propose && ctx.mine && ctx.mine.state === 'pending' && ctx.lastSent) {
        const rb = await api('POST', `/workspaces/${id}/rebase`, { model: ctx.lastSent, baseRev: ctx.rev });
        if (rb.ok && rb.body.model) {
          const g = await api('GET', `/workspaces/${id}`);
          if (g.ok) {
            setCtx(g.body, rb.body.model); ctx.mine = rb.body.mine; ctx.rev = rb.body.rev; ctx.lastSent = rb.body.model;
            if (rb.body.conflicts && rb.body.conflicts.length) emit('notice', { warn: true, text: `${rb.body.conflicts.length} of your changes could not be carried over because someone else changed the same thing. The rest are still waiting for review.`, conflicts: rb.body.conflicts });
            return { ok: true, file: id, name: ctx.name, model: rb.body.model, images: [], rev: tokenOf(ctx), encrypted: false };
          }
        }
      }
      const g = WEB.guest ? await api('GET', '/shared/' + encodeURIComponent(WEB.guest)) : await api('GET', `/workspaces/${id}`);
      if (!g.ok) return err(g.body.error || 'Could not open the workspace.', g.status === 404 ? 'missing' : 'failed');
      setCtx(g.body, g.body.model);
      if (acc().propose && ctx.mine && ctx.mine.state === 'rejected') emit('notice', { warn: true, text: 'Your last proposed changes were rejected' + (ctx.mine.comment ? ': ' + ctx.mine.comment : '.') });
      if (!WEB.guest) lsSet(lastKey(), id);
      return { ok: true, file: id, name: ctx.name, model: g.body.model, images: [], rev: tokenOf(ctx), encrypted: false };
    },
    async newFile() { return { canceled: true }; },          // the web edition creates workspaces through createWorkspace()
    async save(payload) {
      if (!ctx) return err('Nothing is open.');
      if (!WEB.user) return err('You are signed out.');
      const mode = WEB.mode();
      if (mode === 'read') return err('You have view-only access.');
      const denied = r => { if (r.body && r.body.perm) emit('permdenied', r.body.error); return err(r.body.error || 'Could not save.'); };
      if (mode === 'direct') {
        const r = await api('PUT', `/workspaces/${ctx.id}`, { model: payload.model, baseRev: ctx.rev, force: !!payload.force });
        if (!r.ok) return denied(r);
        if (r.body.conflict) return { conflict: true };
        ctx.rev = r.body.rev; ctx.model = payload.model; return { ok: true, rev: tokenOf(ctx) };
      }
      const r = await api('PUT', `/workspaces/${ctx.id}/proposal`, { model: payload.model, baseRev: ctx.rev });
      if (!r.ok) return denied(r);
      if (r.body.stale) return err(r.body.error);
      ctx.lastSent = payload.model; ctx.mine = r.body.mine; emit('ws', ctx);
      return { ok: true, rev: tokenOf(ctx), proposed: r.body.count };
    },
    async saveAs() { return { canceled: true }; },
    async meta() {
      if (!ctx) return {};
      const m = await api('GET', WEB.guest ? base() + '/meta' : `/workspaces/${ctx.id}/meta`);
      if (m.status === 404) return { missing: true };
      if (!m.ok) return {};
      const next = { rev: m.body.rev, mine: m.body.mine || null };
      const was = ctx.access && ctx.access.role;
      if (m.body.access) { ctx.access = m.body.access; if (was !== m.body.access.role) emit('ws', ctx); }
      emit('meta', { openCount: m.body.openCount, mine: next.mine, rev: m.body.rev, by: m.body.updatedBy, at: m.body.updatedAt });
      if (m.body.openCount !== undefined) { ctx.openCount = m.body.openCount; }
      return { rev: next.rev + '.' + (next.mine ? next.mine.state : 'x') + '.' + ((ctx.access && ctx.access.role) || '') };
    },
    async setPassword() { return err('Passwords are handled by your account here.'); },
    async saveExport(name, bytes) {
      try {
        const url = URL.createObjectURL(new Blob([bytes])), a = document.createElement('a');
        a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
        return { ok: true, file: name + ' (in your Downloads)' };
      } catch (e) { return err('Could not download the file.'); }
    },
    async reveal() {}, async forgetRecent() {},
    async tutorialDone(mode) { let t = {}; try { t = JSON.parse(lsGet(tutKey()) || '{}'); } catch (_) {} t[mode] = true; lsSet(tutKey(), JSON.stringify(t)); return { tutorials: t }; },
    closeNow() {}, pathForFile() { return ''; },
    on(name, cb) { WEB.listeners['host:' + name] = [cb]; },
    test: undefined,
  };
  window.orbHost = host;

  /* extras the web screens use */
  WEB.createWorkspace = async (name, model) => {
    const r = await api('POST', '/workspaces', { name, model });
    return r.ok ? { ok: true, id: r.body.id } : err(r.body.error || 'Could not create the workspace.');
  };
  WEB.currentCtx = () => ctx;
  WEB.leave = () => { ctx = null; WEB.ws = null; emit('ws', null); };
})();
