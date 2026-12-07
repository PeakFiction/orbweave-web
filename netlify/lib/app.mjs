/* The Orbweave web API. One function: handle(Request, {ip}) -> Response.
   Everything that matters is enforced here, on the server. The browser only shows or hides buttons.
     viewer  read workspaces
     editor  read, and propose changes (they are stored as a change request; nothing is written until an admin approves)
     admin   everything an editor can, write directly, approve or reject changes, manage editors and viewers
     owner   no limits: also manages admins and owners, deletes workspaces */
import { env } from './env.mjs';
import { hashPassword, verifyPassword, dummyVerify, randomId, safeEqual, signToken, verifyToken } from './crypto.mjs';
import { validateModel, cleanIncoming, byteSize, MAX_MODEL_BYTES, diffModel, applyOps, summarize, describe, emptyModel, buildView, statsOf } from './changes.mjs';

export const ROLES = ['viewer', 'editor', 'admin', 'owner'];
const RANK = { viewer: 1, editor: 2, admin: 3, owner: 4 };
const COOKIE = 'orb_session';
const SESSION_SECONDS = 12 * 3600;
const MIN_PW = 12;
const SNAP_EVERY_MS = 10 * 60 * 1000, BURST_MS = 5 * 60 * 1000, KEEP_HISTORY = 30;
const WIN_MS = 15 * 60 * 1000, USER_LIMIT = 5, IP_LIMIT = 40;
const pad = n => String(n).padStart(8, '0');

class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const fail = (status, msg, extra) => { throw new HttpError(status, msg, extra); };

export function createApp({ store, now = () => Date.now(), secret, setupKey } = {}) {
  const S = () => secret ?? env('SESSION_SECRET');
  const SETUP = () => setupKey ?? env('SETUP_KEY');
  const iso = t => new Date(t).toISOString();

  /* ---------- helpers ---------- */
  const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
  const readJson = async (req, max = MAX_MODEL_BYTES + 200_000) => {
    const txt = await req.text();
    if (txt.length > max) fail(413, 'That is too large to save. The limit is about 4.5 MB per workspace.');
    if (!txt) return {};
    try { const v = JSON.parse(txt); return v && typeof v === 'object' ? v : fail(400, 'Bad request.'); } catch (e) { if (e instanceof HttpError) throw e; fail(400, 'Bad request.'); }
  };
  const normUser = u => { u = String(u || '').trim().toLowerCase(); return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(u) ? u : ''; };
  const cleanName = (s, max = 80) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  const pubUser = u => ({ username: u.username, displayName: u.displayName, role: u.role, disabled: !!u.disabled, mustChange: !!u.mustChange, createdAt: u.createdAt });
  const pwProblem = (pw, username) => {
    pw = String(pw ?? '');
    if (pw.length < MIN_PW) return `Use at least ${MIN_PW} characters.`;
    if (pw.length > 200) return 'That password is too long.';
    if (username && pw.toLowerCase().includes(username)) return 'The password must not contain the username.';
    if (/^(.)\1+$/.test(pw)) return 'Pick a less repetitive password.';
    return '';
  };
  const cookieHeader = (req, value, maxAge) => {
    const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
    return `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
  };
  const parseCookies = req => Object.fromEntries((req.headers.get('cookie') || '').split(';').map(s => s.trim()).filter(Boolean).map(s => { const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; }));

  /* ---------- audit ---------- */
  const monthOf = t => iso(t).slice(0, 7);
  /* replaceKey: an earlier audit line of the same editing burst is superseded by the cumulative one */
  async function audit(actor, action, detail = {}) {
    const { replaceKey, ...rest } = detail;
    const t = now(), key = `audit/${monthOf(t)}/${iso(t)}-${randomId(4)}`;
    await store.put(key, { t: iso(t), by: actor ? actor.username : (rest.by || null), role: actor ? actor.role : null, action, ...rest });
    if (replaceKey) await store.del(replaceKey);
    return key;
  }

  /* ---------- auth ---------- */
  async function getUser(name) { const r = await store.get('users/' + name); return r ? { ...r.value, _etag: r.etag } : null; }
  async function authenticate(req) {
    const sec = S(); if (!sec || sec.length < 32) fail(500, 'The server is not configured: set SESSION_SECRET to a random value of at least 32 characters.');
    const tok = verifyToken(parseCookies(req)[COOKIE], sec);
    if (!tok || !tok.u || tok.exp * 1000 < now()) return null;
    const u = await getUser(tok.u);
    if (!u || u.disabled || (u.tv || 0) !== tok.tv) return null;
    return u;
  }
  const issue = (req, u) => cookieHeader(req, signToken({ u: u.username, tv: u.tv || 0, exp: Math.floor(now() / 1000) + SESSION_SECONDS }, S()), SESSION_SECONDS);
  const need = (u, role) => { if (!u) fail(401, 'Sign in first.'); if (RANK[u.role] < RANK[role]) fail(403, 'Your role does not allow that.'); };

  async function limited(keys) {
    const t = now();
    for (const [key, limit] of keys) {
      const r = await store.get(key); const fails = ((r && r.value.f) || []).filter(x => t - x < WIN_MS);
      if (fails.length >= limit) return Math.ceil((WIN_MS - (t - fails[0])) / 60000);
    }
    return 0;
  }
  async function noteFail(keys) {
    const t = now();
    for (const [key] of keys) { const r = await store.get(key); const f = ((r && r.value.f) || []).filter(x => t - x < WIN_MS); f.push(t); await store.put(key, { f }); }
  }
  const clearFails = async keys => { for (const [key] of keys) await store.del(key); };

  /* ---------- workspaces ---------- */
  const wsKey = id => 'ws/' + id, metaKey = id => 'wsmeta/' + id, histKey = (id, rev) => `hist/${id}/${pad(rev)}`;
  const validId = id => /^[a-z0-9]{4,24}$/.test(String(id || ''));
  async function readWs(id) { if (!validId(id)) fail(404, 'No such workspace.'); const r = await store.get(wsKey(id)); if (!r) fail(404, 'No such workspace.'); return r; }
  const wsMetaOf = (ws, extra = {}) => ({ id: ws.id, name: ws.name, rev: ws.rev, updatedAt: ws.updatedAt, updatedBy: ws.updatedBy, entries: ws.model.entries.length, bytes: byteSize(ws.model), ...extra });
  async function writeMeta(ws, patch = {}) {
    const old = (await store.get(metaKey(ws.id)))?.value || {};
    const m = { ...old, ...wsMetaOf(ws), ...patch, history: patch.history || old.history || [] };
    await store.put(metaKey(ws.id), m); return m;
  }
  async function openRequests(id) {
    const keys = await store.list(`chg/${id}/open-`); const out = [];
    for (const k of keys) { const r = await store.get(k); if (r) out.push(r.value); }
    return out;
  }
  /* revisions that signed-in editors started from: kept so their changes can be compared against the right version */
  const EB_MS = (SESSION_SECONDS + 3600) * 1000;
  const ebKey = (id, user) => `eb/${id}/${user}`;
  const noteBase = (id, user, rev) => store.put(ebKey(id, user), { rev, at: now() });
  async function editorBases(id) {
    const out = [];
    for (const k of await store.list(`eb/${id}/`)) { const r = await store.get(k); if (!r) continue; if (now() - r.value.at > EB_MS) await store.del(k); else out.push(r.value.rev); }
    return out;
  }
  async function snapshot(old, meta) {
    await store.put(histKey(old.id, old.rev), { rev: old.rev, at: old.updatedAt, by: old.updatedBy, model: old.model });
    const h = (meta.history || []).filter(x => x.rev !== old.rev); h.push({ rev: old.rev, at: old.updatedAt, by: old.updatedBy });
    return h;
  }
  async function pruneHistory(id, history, protectedRevs) {
    history.sort((a, b) => a.rev - b.rev);
    while (history.length > KEEP_HISTORY) {
      const i = history.findIndex(x => !protectedRevs.has(x.rev)); if (i < 0) break;
      const [gone] = history.splice(i, 1); await store.del(histKey(id, gone.rev));
    }
    return history;
  }
  async function modelAtRev(ws, rev) {
    if (rev === ws.rev) return ws.model;
    const r = await store.get(histKey(ws.id, rev)); return r ? r.value.model : null;
  }

  /* One safe way to change a workspace: read, decide, write only if nobody else wrote in between (retry a few times). */
  async function updateWs(id, actor, decide) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const cur = await readWs(id), ws = cur.value;
      const r = await decide(ws); if (r.noop) return { ok: true, ws, noop: true };
      const t = now(), meta = (await store.get(metaKey(id)))?.value || { history: [] };
      const open = await openRequests(id), bases = await editorBases(id);
      const burst = meta.burst || null;
      const newBurst = r.kind === 'direct' && !(burst && burst.by === actor.username && t - burst.at < BURST_MS);
      const needSnap = r.forceSnap || newBurst || open.some(o => o.baseRev === ws.rev) || bases.includes(ws.rev) || !meta.lastSnapAt || t - meta.lastSnapAt > SNAP_EVERY_MS || ws.updatedBy !== actor.username;
      const next = { ...ws, name: r.name ?? ws.name, model: r.model, rev: ws.rev + 1, updatedAt: iso(t), updatedBy: actor.username };
      let history = meta.history || [];
      if (needSnap) history = await snapshot(ws, meta);
      const w = await store.put(wsKey(id), next, { ifMatch: cur.etag });
      if (!w.ok) continue;
      const protect = new Set([...open.map(o => o.baseRev), ...bases, next.rev]);
      history = await pruneHistory(id, history, protect);
      const patch = { history, lastSnapAt: needSnap ? t : meta.lastSnapAt };
      if (r.kind === 'direct') {
        const b = newBurst ? { by: actor.username, at: t, baseRev: ws.rev, key: null } : { ...burst, at: t };
        const base = await modelAtRev(next, b.baseRev);
        const ops = base ? diffModel(base, next.model).filter(o => !(o.k === 'entry' && o.op === 'edit' && o.fields.length === 0)) : [];
        if (ops.length) b.key = await audit(actor, 'save', { ws: id, wsName: next.name, rev: next.rev, summary: describe(ops), counts: summarize(ops), replaceKey: b.key });
        patch.burst = b;
      } else patch.burst = null;
      await writeMeta(next, patch);
      return { ok: true, ws: next };
    }
    fail(409, 'The workspace is being changed by someone else right now. Try again.', { conflict: true });
  }
  /* ---------- change requests ---------- */
  const openKey = (id, user) => `chg/${id}/open-${user}`;
  const opsHash = ops => { let h = 5381; const s = JSON.stringify(ops.map(o => [o.k, o.op, o.id, o.fields, o.after])); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h); };
  async function listDecided(id, limit = 40) {
    const keys = (await store.list(`chg/${id}/done-`)).slice(-limit).reverse(); const out = [];
    for (const k of keys) { const r = await store.get(k); if (r) out.push(r.value); }
    return out;
  }
  const crSummary = c => ({ id: c.id, author: c.author, authorName: c.authorName, baseRev: c.baseRev, createdAt: c.createdAt, updatedAt: c.updatedAt, status: c.status,
    summary: c.summary, stats: statsOf(c.ops), count: c.ops.length, decidedBy: c.decidedBy, decidedAt: c.decidedAt, comment: c.comment, result: c.result });
  const crFull = c => ({ ...crSummary(c), ops: c.ops.map((o, i) => ({ i, k: o.k, op: o.op, id: o.id, name: o.name, fields: o.fields, before: o.before, after: o.after })) });

  async function myState(id, user) {
    const open = await store.get(openKey(id, user.username));
    const rej = (await store.get(`chgmeta/${id}/${user.username}`))?.value;
    if (open) return { state: 'pending', id: open.value.id, count: open.value.ops.length, since: open.value.createdAt, summary: open.value.summary };
    if (rej && rej.rejected) return { state: 'rejected', comment: rej.comment || '', by: rej.by, at: rej.at, count: rej.count };
    return { state: 'none' };
  }

  /* ---------- the route table ---------- */
  async function route(req, ctx) {
    const url = new URL(req.url), method = req.method;
    const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const seg = parts[0] || '';

    if (method !== 'GET' && method !== 'HEAD') {
      if (req.headers.get('x-orbweave') !== '1') fail(403, 'Bad request origin.');
      const o = req.headers.get('origin'); if (o && new URL(o).host !== url.host) fail(403, 'Bad request origin.');
    }

    /* --- public --- */
    if (seg === 'session' && method === 'GET') {
      const u = await authenticate(req);
      const owner = await store.get('meta/owner');
      return json(200, { user: u ? pubUser(u) : null, setupNeeded: !owner, minPassword: MIN_PW });
    }
    if (seg === 'setup' && method === 'POST') {
      const b = await readJson(req); const key = SETUP();
      if (await store.get('meta/owner')) fail(409, 'Setup was already done.');
      if (!key || key.length < 16) fail(503, 'Set the SETUP_KEY environment variable (at least 16 characters) and redeploy, then try again.');
      const ipKey = [[`rl/setup/${ctx.ip || 'x'}`, 8]];
      const wait = await limited(ipKey); if (wait) fail(429, `Too many attempts. Try again in ${wait} minutes.`);
      if (!safeEqual(b.setupKey || '', key)) { await noteFail(ipKey); fail(403, 'That setup key is wrong.'); }
      const name = normUser(b.username); if (!name) fail(400, 'The username needs 3 to 32 characters: lower-case letters, digits, dot, dash or underscore.');
      const p = pwProblem(b.password, name); if (p) fail(400, p);
      const claim = await store.put('meta/owner', { username: name, at: iso(now()) }, { ifNew: true }); if (!claim.ok) fail(409, 'Setup was already done.');
      const u = { username: name, displayName: cleanName(b.displayName, 60) || name, role: 'owner', pw: await hashPassword(b.password), createdAt: iso(now()), createdBy: name, tv: 0, mustChange: false };
      await store.put('users/' + name, u, { ifNew: true });
      await audit(u, 'setup', { detail: 'First owner created' });
      return json(200, { ok: true, user: pubUser(u) }, { 'set-cookie': issue(req, u) });
    }
    if (seg === 'login' && method === 'POST') {
      const b = await readJson(req, 10_000); const name = normUser(b.username);
      const keys = [[`rl/u/${name || '_'}`, USER_LIMIT], [`rl/ip/${ctx.ip || 'x'}`, IP_LIMIT]];
      const wait = await limited(keys); if (wait) fail(429, `Too many sign-in attempts. Try again in ${wait} minute${wait === 1 ? '' : 's'}.`);
      const u = name ? await getUser(name) : null;
      const ok = u && !u.disabled ? await verifyPassword(b.password, u.pw) : await dummyVerify(b.password);
      if (!ok) { await noteFail(keys); await audit(null, 'login-failed', { by: name || '?' }); fail(401, 'Wrong username or password.'); }
      await clearFails([keys[0]]);
      await audit(u, 'login', {});
      return json(200, { ok: true, user: pubUser(u) }, { 'set-cookie': issue(req, u) });
    }
    if (seg === 'logout' && method === 'POST') return json(200, { ok: true }, { 'set-cookie': cookieHeader(req, '', 0) });

    /* --- everything below needs a signed-in user --- */
    const me = await authenticate(req); need(me, 'viewer'); ctx.me = me;

    if (seg === 'password' && method === 'POST') {
      const b = await readJson(req, 10_000);
      if (!(await verifyPassword(b.current, me.pw))) fail(403, 'The current password is wrong.');
      const p = pwProblem(b.next, me.username); if (p) fail(400, p);
      if (b.next === b.current) fail(400, 'Choose a different password from the current one.');
      const nu = { ...me, pw: await hashPassword(b.next), tv: (me.tv || 0) + 1, mustChange: false }; delete nu._etag;
      const w = await store.put('users/' + me.username, nu, { ifMatch: me._etag }); if (!w.ok) fail(409, 'Try again.');
      await audit(me, 'password-change', {});
      return json(200, { ok: true, user: pubUser(nu) }, { 'set-cookie': issue(req, nu) });
    }
    if (me.mustChange) fail(403, 'Choose a new password first.', { mustChange: true });

    /* --- users --- */
    if (seg === 'users') {
      need(me, 'admin');
      if (!parts[1] && method === 'GET') {
        const out = []; for (const k of await store.list('users/')) { const r = await store.get(k); if (r) out.push(pubUser(r.value)); }
        return json(200, { users: out.sort((a, b) => RANK[b.role] - RANK[a.role] || a.username.localeCompare(b.username)), canGrant: ROLES.filter(r => RANK[r] < RANK[me.role] || me.role === 'owner') });
      }
      if (!parts[1] && method === 'POST') {
        const b = await readJson(req, 10_000), name = normUser(b.username); if (!name) fail(400, 'The username needs 3 to 32 characters: lower-case letters, digits, dot, dash or underscore.');
        const role = ROLES.includes(b.role) ? b.role : fail(400, 'Choose a role.');
        if (me.role !== 'owner' && RANK[role] >= RANK[me.role]) fail(403, 'You can only create users below your own role.');
        const p = pwProblem(b.password, name); if (p) fail(400, p);
        const u = { username: name, displayName: cleanName(b.displayName, 60) || name, role, pw: await hashPassword(b.password), createdAt: iso(now()), createdBy: me.username, tv: 0, mustChange: true };
        const w = await store.put('users/' + name, u, { ifNew: true }); if (!w.ok) fail(409, 'That username is taken.');
        await audit(me, 'user-create', { target: name, role });
        return json(200, { ok: true, user: pubUser(u) });
      }
      const name = normUser(parts[1]); if (!name) fail(404, 'No such user.');
      const t = await getUser(name); if (!t) fail(404, 'No such user.');
      const owners = async () => { let n = 0; for (const k of await store.list('users/')) { const r = await store.get(k); if (r && r.value.role === 'owner' && !r.value.disabled) n++; } return n; };
      const canTouch = () => { if (t.username === me.username) fail(403, 'Use the account menu to change your own password. You cannot change your own role or access.'); if (me.role !== 'owner' && RANK[t.role] >= RANK[me.role]) fail(403, 'You cannot change a user at or above your own role.'); };
      if (method === 'PATCH') {
        canTouch(); const b = await readJson(req, 10_000); const nu = { ...t }; delete nu._etag; const did = [];
        if (b.role !== undefined) {
          if (!ROLES.includes(b.role)) fail(400, 'Unknown role.');
          if (me.role !== 'owner' && RANK[b.role] >= RANK[me.role]) fail(403, 'You can only grant roles below your own.');
          if (t.role === 'owner' && !t.disabled && b.role !== 'owner' && await owners() < 2) fail(409, 'There must always be one active owner.');
          if (b.role !== t.role) { nu.role = b.role; nu.tv = (nu.tv || 0) + 1; did.push('role→' + b.role); }
        }
        if (b.disabled !== undefined) {
          if (b.disabled && t.role === 'owner' && !t.disabled && await owners() < 2) fail(409, 'There must always be one active owner.');
          if (!!b.disabled !== !!t.disabled) { nu.disabled = !!b.disabled; nu.tv = (nu.tv || 0) + 1; did.push(b.disabled ? 'disabled' : 'enabled'); }
        }
        if (b.displayName !== undefined) { nu.displayName = cleanName(b.displayName, 60) || nu.username; did.push('name'); }
        if (b.password !== undefined) { const p = pwProblem(b.password, nu.username); if (p) fail(400, p); nu.pw = await hashPassword(b.password); nu.mustChange = true; nu.tv = (nu.tv || 0) + 1; did.push('password reset'); }
        const w = await store.put('users/' + name, nu, { ifMatch: t._etag }); if (!w.ok) fail(409, 'That user changed while you were editing. Reload and try again.');
        await audit(me, 'user-update', { target: name, changes: did });
        return json(200, { ok: true, user: pubUser(nu) });
      }
      if (method === 'DELETE') {
        need(me, 'owner'); canTouch();
        if (t.role === 'owner' && !t.disabled && await owners() < 2) fail(409, 'There must always be one active owner.');
        await store.del('users/' + name); await audit(me, 'user-delete', { target: name });
        return json(200, { ok: true });
      }
      fail(405, 'Not allowed.');
    }

    /* --- audit log --- */
    if (seg === 'audit' && method === 'GET') {
      need(me, 'admin');
      const limit = Math.min(300, Math.max(10, +url.searchParams.get('limit') || 120));
      const months = [monthOf(now())]; const d = new Date(now()); d.setUTCMonth(d.getUTCMonth() - 1); months.push(d.toISOString().slice(0, 7));
      let keys = []; for (const m of months) keys = keys.concat(await store.list(`audit/${m}/`));
      keys = keys.sort().slice(-limit).reverse(); const out = [];
      for (const k of keys) { const r = await store.get(k); if (r) out.push(r.value); }
      return json(200, { events: out });
    }

    /* --- workspaces --- */
    if (seg === 'workspaces') {
      if (!parts[1]) {
        if (method === 'GET') {
          const out = []; for (const k of await store.list('wsmeta/')) { const r = await store.get(k); if (r) { const { history, burst, lastSnapAt, ...m } = r.value; out.push(m); } }
          return json(200, { workspaces: out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) });
        }
        if (method === 'POST') {
          need(me, 'admin'); const b = await readJson(req); const name = cleanName(b.name); if (!name) fail(400, 'Give the workspace a name.');
          let model = emptyModel(); if (b.model) { model = cleanIncoming(b.model); const e = validateModel(model); if (e) fail(400, e); if (byteSize(model) > MAX_MODEL_BYTES) fail(413, 'That is too large.'); }
          const id = randomId(5).toLowerCase().replace(/[^a-z0-9]/g, 'x').padEnd(8, 'x').slice(0, 8);
          const ws = { id, name, rev: 1, createdAt: iso(now()), createdBy: me.username, updatedAt: iso(now()), updatedBy: me.username, model };
          const w = await store.put(wsKey(id), ws, { ifNew: true }); if (!w.ok) fail(409, 'Try again.');
          await writeMeta(ws, { history: [] }); await audit(me, 'ws-create', { ws: id, wsName: name });
          return json(200, { ok: true, id, rev: 1, name });
        }
        fail(405, 'Not allowed.');
      }
      const id = parts[1], sub = parts[2] || '';
      const roleOut = me.role;

      if (!sub && method === 'GET') {
        const ws = (await readWs(id)).value;
        if (me.role === 'editor') await noteBase(id, me.username, ws.rev);
        return json(200, { ok: true, id, name: ws.name, rev: ws.rev, model: ws.model, role: roleOut, updatedAt: ws.updatedAt, updatedBy: ws.updatedBy, mine: me.role === 'editor' ? await myState(id, me) : null,
          openCount: RANK[me.role] >= RANK.admin ? (await store.list(`chg/${id}/open-`)).length : undefined });
      }
      if (!sub && method === 'PATCH') {
        need(me, 'admin'); const b = await readJson(req, 5000), name = cleanName(b.name); if (!name) fail(400, 'Give the workspace a name.');
        const r = await updateWs(id, me, async ws => ({ noop: ws.name === name, model: ws.model, name, kind: 'rename', forceSnap: false }));
        await audit(me, 'ws-rename', { ws: id, wsName: name }); return json(200, { ok: true, rev: r.ws.rev });
      }
      if (!sub && method === 'DELETE') {
        need(me, 'owner'); const ws = (await readWs(id)).value;
        for (const p of [`chg/${id}/`, `chgmeta/${id}/`, `hist/${id}/`]) for (const k of await store.list(p)) await store.del(k);
        await store.del(wsKey(id)); await store.del(metaKey(id)); await audit(me, 'ws-delete', { ws: id, wsName: ws.name });
        return json(200, { ok: true });
      }
      if (sub === 'meta' && method === 'GET') {
        const ws = (await readWs(id)).value;
        /* the poll must not fail because of a side detail: if reading the review state breaks, report the workspace version anyway */
        const soft = async f => { try { return await f(); } catch (e) { console.error('meta side read failed', e && e.stack || e); return undefined; } };
        return json(200, { rev: ws.rev, updatedAt: ws.updatedAt, updatedBy: ws.updatedBy, mine: me.role === 'editor' ? ((await soft(() => myState(id, me))) ?? { state: 'none' }) : null,
          openCount: RANK[me.role] >= RANK.admin ? await soft(async () => (await store.list(`chg/${id}/open-`)).length) : undefined });
      }

      /* direct save: admins and owners only */
      if (!sub && method === 'PUT') {
        need(me, 'admin'); const b = await readJson(req);
        const model = cleanIncoming(b.model || {}); const e = validateModel(model); if (e) fail(400, e); if (byteSize(model) > MAX_MODEL_BYTES) fail(413, 'That is too large to save. The limit is about 4.5 MB per workspace.');
        let conflict = null;
        const r = await updateWs(id, me, async ws => {
          if (!b.force && b.baseRev !== ws.rev) { conflict = ws.rev; return { noop: true }; }
          if (JSON.stringify(ws.model) === JSON.stringify(model)) return { noop: true };
          return { model, kind: 'direct' };
        });
        if (conflict !== null) return json(200, { conflict: true, rev: conflict });
        return json(200, { ok: true, rev: r.ws.rev });
      }

      /* editors: propose */
      if (sub === 'proposal' && method === 'PUT') {
        need(me, 'editor'); if (me.role !== 'editor') fail(400, 'Admins save directly.');
        const b = await readJson(req); const model = cleanIncoming(b.model || {}); const e = validateModel(model); if (e) fail(400, e); if (byteSize(model) > MAX_MODEL_BYTES) fail(413, 'That is too large.');
        const ws = (await readWs(id)).value; const base = await modelAtRev(ws, b.baseRev);
        if (!base) return json(200, { stale: true, rev: ws.rev, error: 'The version you started from is no longer available. Reload to continue from the current version.' });
        const ops = diffModel(base, model).filter(o => !(o.k === 'entry' && o.op === 'edit' && o.fields.length === 0));
        const h = opsHash(ops), cm = (await store.get(`chgmeta/${id}/${me.username}`))?.value;
        if (!ops.length) { await store.del(openKey(id, me.username)); await store.del(`chgmeta/${id}/${me.username}`); return json(200, { ok: true, rev: ws.rev, count: 0, mine: { state: 'none' } }); }
        if (cm && cm.rejected && cm.hash === h) return json(200, { ok: true, rev: ws.rev, count: ops.length, mine: await myState(id, me), blocked: true });
        const prev = (await store.get(openKey(id, me.username)))?.value, t = iso(now());
        const rec = { id: prev ? prev.id : randomId(6), wsId: id, wsName: ws.name, author: me.username, authorName: me.displayName, baseRev: b.baseRev, createdAt: prev ? prev.createdAt : t, updatedAt: t, status: 'open', ops, summary: describe(ops), hash: h };
        if (!prev) { await audit(me, 'change-submit', { ws: id, wsName: ws.name, summary: rec.summary }); }
        await store.put(openKey(id, me.username), rec); await store.del(`chgmeta/${id}/${me.username}`);
        return json(200, { ok: true, rev: ws.rev, count: ops.length, mine: await myState(id, me) });
      }
      if (sub === 'rebase' && method === 'POST') {
        need(me, 'editor'); if (me.role !== 'editor') fail(400, 'Admins do not need this.');
        const b = await readJson(req); const ws = (await readWs(id)).value;
        if (b.discard) { await store.del(openKey(id, me.username)); await store.del(`chgmeta/${id}/${me.username}`); return json(200, { ok: true, rev: ws.rev, model: ws.model, conflicts: [], mine: { state: 'none' } }); }
        const model = cleanIncoming(b.model || {}); const e = validateModel(model); if (e) fail(400, e);
        const base = await modelAtRev(ws, b.baseRev);
        if (!base) return json(200, { ok: true, rev: ws.rev, model: ws.model, conflicts: [{ i: -1, reason: 'Your earlier starting point was no longer available, so your unsaved changes could not be carried over.' }], mine: { state: 'none' } });
        const mineOps = diffModel(base, model).filter(o => !(o.k === 'entry' && o.op === 'edit' && o.fields.length === 0));
        const r = applyOps(ws.model, mineOps);
        const ops2 = diffModel(ws.model, r.model).filter(o => !(o.k === 'entry' && o.op === 'edit' && o.fields.length === 0));
        await noteBase(id, me.username, ws.rev);
        const t = iso(now());
        if (ops2.length) {
          const prev = (await store.get(openKey(id, me.username)))?.value;
          await store.put(openKey(id, me.username), { id: prev ? prev.id : randomId(6), wsId: id, wsName: ws.name, author: me.username, authorName: me.displayName, baseRev: ws.rev, createdAt: prev ? prev.createdAt : t, updatedAt: t, status: 'open', ops: ops2, summary: describe(ops2), hash: opsHash(ops2) });
        } else await store.del(openKey(id, me.username));
        await store.del(`chgmeta/${id}/${me.username}`);
        return json(200, { ok: true, rev: ws.rev, model: r.model, conflicts: r.conflicts, mine: await myState(id, me) });
      }

      /* review */
      if (sub === 'changes' && !parts[3] && method === 'GET') {
        if (RANK[me.role] >= RANK.admin) { const open = await openRequests(id); return json(200, { open: open.map(crSummary), decided: (await listDecided(id)).map(crSummary) }); }
        const mine = (await store.get(openKey(id, me.username)))?.value;
        return json(200, { open: mine ? [crSummary(mine)] : [], decided: (await listDecided(id, 100)).filter(c => c.author === me.username).slice(0, 10).map(crSummary) });
      }
      if (sub === 'changes' && parts[3] && !parts[4] && method === 'GET') {
        need(me, 'editor'); const cid = parts[3];
        for (const c of await openRequests(id)) if (c.id === cid) {
          if (RANK[me.role] < RANK.admin && c.author !== me.username) fail(403, 'Your role does not allow that.');
          const ws = (await readWs(id)).value; const dry = applyOps(ws.model, c.ops);
          return json(200, { change: crFull(c), preview: { applied: dry.applied, already: dry.already, conflicts: dry.conflicts }, view: buildView(ws.model, dry.model, c.ops), headRev: ws.rev });
        }
        need(me, 'admin');
        const dec = (await listDecided(id, 200)).find(c => c.id === cid); if (dec) return json(200, { change: crFull(dec) });
        fail(404, 'No such change request.');
      }
      if (sub === 'changes' && parts[3] && parts[4] && method === 'POST') {
        const cid = parts[3], act = parts[4]; const b = await readJson(req, 10_000);
        const open = (await openRequests(id)).find(c => c.id === cid); if (!open) fail(404, 'That change request is no longer open.');
        const decided = async (status, extra = {}) => {
          const rec = { ...open, status, decidedBy: me.username, decidedAt: iso(now()), comment: cleanName(b.comment, 500), ...extra };
          await store.put(`chg/${id}/done-${iso(now())}-${randomId(3)}`, rec); await store.del(openKey(id, open.author));
          const keys = await store.list(`chg/${id}/done-`); for (const k of keys.slice(0, Math.max(0, keys.length - 100))) await store.del(k);
          return rec;
        };
        if (act === 'withdraw') {
          if (open.author !== me.username && RANK[me.role] < RANK.admin) fail(403, 'Only the author can withdraw this.');
          await decided('withdrawn'); await audit(me, 'change-withdraw', { ws: id, wsName: open.wsName, author: open.author }); return json(200, { ok: true });
        }
        need(me, 'admin');
        if (act === 'reject') {
          await decided('rejected'); await store.put(`chgmeta/${id}/${open.author}`, { rejected: true, hash: open.hash, comment: cleanName(b.comment, 500), by: me.username, at: iso(now()), count: open.ops.length });
          await audit(me, 'change-reject', { ws: id, wsName: open.wsName, author: open.author, summary: open.summary, comment: cleanName(b.comment, 500) });
          return json(200, { ok: true });
        }
        if (act === 'approve') {
          let result = null;
          const sel = Array.isArray(b.select) ? new Set(b.select.map(Number).filter(Number.isInteger)) : null;
          const r = await updateWs(id, me, async ws => {
            const ap = applyOps(ws.model, open.ops, sel); result = ap;
            if (!ap.applied.length) return { noop: true };
            const e = validateModel(ap.model); if (e) fail(400, e);
            if (byteSize(ap.model) > MAX_MODEL_BYTES) fail(413, 'Approving this would make the workspace too large.');
            return { model: ap.model, kind: 'approval', forceSnap: true };
          });
          if (!result.applied.length && !result.already.length) return json(409, { error: 'Nothing in this request can be applied to the current version.', conflicts: result.conflicts });
          const rec = await decided('approved', { result: { applied: result.applied.length, already: result.already.length, skipped: result.conflicts, unselected: result.unselected.length }, approvedRev: r.ws.rev });
          await audit(me, 'change-approve', { ws: id, wsName: open.wsName, author: open.author, summary: open.summary, rev: r.ws.rev, skipped: result.conflicts.length });
          return json(200, { ok: true, rev: r.ws.rev, applied: result.applied.length, skipped: result.conflicts, unselected: result.unselected.length });
        }
        fail(404, 'Unknown action.');
      }

      /* history */
      if (sub === 'history' && method === 'GET') {
        need(me, 'admin'); const meta = (await store.get(metaKey(id)))?.value || {}; const ws = (await readWs(id)).value;
        return json(200, { current: { rev: ws.rev, at: ws.updatedAt, by: ws.updatedBy }, history: [...(meta.history || [])].sort((a, b) => b.rev - a.rev) });
      }
      if (sub === 'restore' && method === 'POST') {
        need(me, 'admin'); const b = await readJson(req, 5000); const rev = +b.rev; const snap = await store.get(histKey(id, rev)); if (!snap) fail(404, 'That version is no longer available.');
        const r = await updateWs(id, me, async () => ({ model: snap.value.model, kind: 'restore', forceSnap: true }));
        await audit(me, 'ws-restore', { ws: id, restoredRev: rev, rev: r.ws.rev }); return json(200, { ok: true, rev: r.ws.rev });
      }
    }
    fail(404, 'Not found.');
  }

  async function handle(req, ctx = {}) {
    try { return await route(req, ctx); }
    catch (e) {
      if (e instanceof HttpError) return json(e.status, { error: e.message, ...(e.extra || {}) });
      const ref = randomId(6);
      console.error(`api error [${ref}] ${req.method} ${new URL(req.url).pathname}`, e && e.stack || e);
      /* signed-in people get the technical reason too, so a problem can be reported precisely; anonymous callers get nothing */
      const detail = ctx.me ? String(e && (e.name ? e.name + ': ' : '') + (e && e.message || e)).slice(0, 300) : undefined;
      return json(500, { error: 'Something went wrong on the server.', ref, ...(detail ? { detail } : {}) });
    }
  }
  return { handle };
}
