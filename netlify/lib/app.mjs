/* The Orbweave web API. One function: handle(Request, {ip}) -> Response.
   Everything that matters is enforced here, on the server. The browser only shows or hides buttons.

   People      accounts come from invitations or from the owner. Password, then a second step on every new sign-in: an authenticator app (TOTP) or a passkey (WebAuthn).
               A browser that has signed in stays signed in for 30 days. No code is ever sent by email or SMS.
   Workspaces  each belongs to the person who made it (superadmin). Access is per workspace:
                 superadmin  everything, including deleting it, appointing admins and handing it over
                 admin       everything except deleting it and appointing/removing admins
                 custom role created by an admin, with switches: add / edit / delete entries, change structure, approve, and "changes wait for approval"
   Owner       the site owner sees and can do everything, in every workspace and on every account.
   Viewers     can also come in through a private link sent to their email, with no account. */
import { env } from './env.mjs';
import { hashPassword, verifyPassword, dummyVerify, randomId, safeEqual, signToken, verifyToken, sha256hex, emailKey, normEmail, validEmail,
  seal, open, newTotpSecret, checkTotp, totpUri, newRecoveryCode, normRecovery } from './crypto.mjs';
import { validateModel, cleanIncoming, byteSize, MAX_MODEL_BYTES, diffModel, applyOps, summarize, describe, emptyModel, buildView, statsOf } from './changes.mjs';
import { accessOf, defaultRoles, cleanPerms, cleanRoleName, MAX_ROLES, isAdminLevel, canApprove, canWriteDirect, canPropose, canDeleteWs, canAppoint, publicAccess, checkOps, roleChangeProblem, LINK_ACCESS, anyWrite } from './access.mjs';
import { createMailer, templates } from './mail.mjs';
import { b64u, newChallenge, verifyRegistration, verifyAssertion, WebAuthnError } from './webauthn.mjs';

const SESSION_COOKIE = 'orb_session', PRE_COOKIE = 'orb_pre';
const SESSION_SECONDS = 30 * 24 * 3600, PRE_SECONDS = 10 * 60, CHALLENGE_MS = 5 * 60 * 1000, MAX_PASSKEYS = 10;
const MIN_PW = 12;
const SNAP_EVERY_MS = 10 * 60 * 1000, BURST_MS = 5 * 60 * 1000, KEEP_HISTORY = 30;
const WIN_MS = 15 * 60 * 1000, USER_LIMIT = 5, IP_LIMIT = 40;
const INVITE_MS = 14 * 24 * 3600 * 1000, LINK_MS = 90 * 24 * 3600 * 1000;
const DEFAULT_SETTINGS = { signup: 'invite', maxWorkspaces: 5 };
const pad = n => String(n).padStart(8, '0');
const clone = v => JSON.parse(JSON.stringify(v));

class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const fail = (status, msg, extra) => { throw new HttpError(status, msg, extra); };

export function createApp({ store, now = () => Date.now(), secret, setupKey, mailer: mailerIn, twofa } = {}) {
  const S = () => secret ?? env('SESSION_SECRET');
  const SETUP = () => setupKey ?? env('SETUP_KEY');
  const mailer = mailerIn === undefined ? createMailer() : mailerIn;
  /* Two-step verification (authenticator app or passkey) is required of everyone, on by default.
     Set the environment variable REQUIRE_2FA=off to go back to password-only sign-in. */
  const STRICT = () => twofa !== undefined ? !!twofa : !['off', '0', 'false', 'no'].includes(String(env('REQUIRE_2FA') || '').trim().toLowerCase());
  const iso = t => new Date(t).toISOString();

  /* ---------- helpers ---------- */
  const json = (status, body, headers = {}) => {
    const h = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    for (const [k, v] of Object.entries(headers)) { if (Array.isArray(v)) v.forEach(x => h.append(k, x)); else h.set(k, v); }
    return new Response(JSON.stringify(body), { status, headers: h });
  };
  const readJson = async (req, max = MAX_MODEL_BYTES + 200_000) => {
    const txt = await req.text();
    if (txt.length > max) fail(413, 'That is too large to save. The limit is about 4.5 MB per workspace.');
    if (!txt) return {};
    try { const v = JSON.parse(txt); return v && typeof v === 'object' ? v : fail(400, 'Bad request.'); } catch (e) { if (e instanceof HttpError) throw e; fail(400, 'Bad request.'); }
  };
  const normUser = u => { u = String(u || '').trim().toLowerCase(); return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(u) ? u : ''; };
  const cleanName = (s, max = 80) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const pubUser = u => ({ username: u.username, displayName: u.displayName, email: u.email || '', isOwner: !!u.isOwner, mustChange: !!u.mustChange, createdAt: u.createdAt });
  const pwProblem = (pw, ...avoid) => {
    pw = String(pw ?? '');
    if (pw.length < MIN_PW) return `Use at least ${MIN_PW} characters.`;
    if (pw.length > 200) return 'That password is too long.';
    for (const a of avoid) if (a && a.length >= 3 && pw.toLowerCase().includes(a)) return 'The password must not contain your username or email name.';
    if (/^(.)\1+$/.test(pw)) return 'Pick a less repetitive password.';
    return '';
  };
  const cookieHeader = (req, name, value, maxAge) => {
    const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
    return `${name}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure}`;
  };
  const parseCookies = req => Object.fromEntries((req.headers.get('cookie') || '').split(';').map(s => s.trim()).filter(Boolean).map(s => { const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; }));
  const originsOf = req => { const o = [new URL(req.url).origin]; try { const s = env('SITE_URL'); if (s) o.push(new URL(s).origin); } catch (_) { /* ignore a bad SITE_URL */ } return o; };
  const siteUrl = req => (env('SITE_URL') || new URL(req.url).origin).replace(/\/$/, '');

  /* count an attempt and say how many minutes remain if the limit is passed (0 = fine) */
  async function hit(key, limit, win = WIN_MS) {
    const t = now(), r = await store.get(key); const f = ((r && r.value.f) || []).filter(x => t - x < win);
    if (f.length >= limit) return Math.max(1, Math.ceil((win - (t - f[0])) / 60000));
    f.push(t); await store.put(key, { f }); return 0;
  }
  /* failure counters: peek first, record only failures */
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

  /* ---------- settings ---------- */
  const getSettings = async () => { const st = { ...DEFAULT_SETTINGS, ...((await store.get('meta/settings'))?.value || {}) }; if (st.signup !== 'closed') st.signup = 'invite'; return st; };

  /* ---------- audit ---------- */
  const monthOf = t => iso(t).slice(0, 7);
  /* replaceKey: an earlier audit line of the same editing burst is superseded by the cumulative one */
  async function audit(actor, action, detail = {}) {
    const { replaceKey, ...rest } = detail;
    const t = now(), tail = `${iso(t)}-${randomId(4)}`, key = `audit/${monthOf(t)}/${tail}`;
    await store.put(key, { t: iso(t), by: actor ? actor.username : (rest.by || null), owner: !!(actor && actor.isOwner), action, ...rest });
    if (rest.ws) await store.put(`wsaudit/${rest.ws}/${tail}`, { t: iso(t), by: actor ? actor.username : (rest.by || null), owner: !!(actor && actor.isOwner), action, ...rest });
    if (replaceKey) { await store.del(replaceKey); if (rest.ws) await store.del(`wsaudit/${rest.ws}/${replaceKey.split('/').slice(2).join('/')}`); }
    return key;
  }

  /* ---------- mail ---------- */
  async function deliver(to, kind, data) {
    const m = templates[kind](data);
    let res = { sent: false, error: 'No mail service is configured.' };
    if (mailer) res = await mailer.send({ to, ...m });
    if (!res.sent) {
      await store.put(`outbox/${iso(now())}-${randomId(3)}`, { to, kind, subject: m.subject, text: m.text, at: iso(now()), error: res.error });
      const keys = await store.list('outbox/');
      for (const k of keys.slice(0, Math.max(0, keys.length - 200))) await store.del(k);
    }
    return res;
  }

  /* ---------- accounts ---------- */
  const userKey = n => 'users/' + n;
  async function getUser(name) { const r = await store.get(userKey(name)); return r ? { ...r.value, _etag: r.etag } : null; }
  async function saveUser(u, ifMatch) { const v = { ...u }; delete v._etag; return store.put(userKey(u.username), v, ifMatch === undefined ? {} : { ifMatch }); }
  async function putUser(u) {           // read-modify-write with the etag we hold; the caller reloads on conflict
    const w = await saveUser(u, u._etag); if (!w.ok) fail(409, 'That account changed while you were working. Try again.'); return w;
  }
  async function userByEmail(email) {
    const r = await store.get('emailidx/' + emailKey(email)); if (!r) return null;
    return getUser(r.value.u);
  }
  async function allUsers() { const out = []; for (const k of await store.list('users/')) { const r = await store.get(k); if (r) out.push({ ...r.value, _etag: r.etag }); } return out; }
  function usernameFromEmail(email) {
    let b = email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '').replace(/^[^a-z0-9]+/, '').slice(0, 24);
    while (b.length < 3) b += Math.floor(Math.random() * 10);
    return b;
  }
  async function createAccount({ email, displayName, createdBy, extra = {} }) {
    const base = usernameFromEmail(email);
    for (let i = 0; i < 8; i++) {
      const name = i === 0 ? base : (i < 6 ? base.slice(0, 26) + (i + 1) : base.slice(0, 22) + '-' + randomId(3).toLowerCase().replace(/[^a-z0-9]/g, 'x'));
      const u = { username: name, displayName: cleanName(displayName, 60) || base, email, emailVerified: false, pw: null, createdAt: iso(now()), createdBy: createdBy || name, tv: 0, mustChange: false, ...extra };
      const w = await store.put(userKey(name), u, { ifNew: true });
      if (w.ok) return { ...u, _etag: w.etag };
    }
    fail(500, 'Could not create the account. Try again.');
  }
  async function claimEmail(u, email) {
    const c = await store.put('emailidx/' + emailKey(email), { u: u.username }, { ifNew: true });
    if (!c.ok) { const cur = (await store.get('emailidx/' + emailKey(email)))?.value; if (!cur || cur.u !== u.username) return false; }
    return true;
  }
  const issueSession = (req, u) => cookieHeader(req, SESSION_COOKIE, signToken({ u: u.username, tv: u.tv || 0, m: 1, exp: Math.floor(now() / 1000) + SESSION_SECONDS }, S()), SESSION_SECONDS);
  const issuePre = (req, u, st) => cookieHeader(req, PRE_COOKIE, signToken({ u: u.username, tv: u.tv || 0, st, exp: Math.floor(now() / 1000) + PRE_SECONDS }, S()), PRE_SECONDS);
  const clearCookie = (req, name) => cookieHeader(req, name, '', 0);
  const secOk = () => { const sec = S(); if (!sec || sec.length < 32) fail(500, 'The server is not configured: set SESSION_SECRET to a random value of at least 32 characters.'); return sec; };

  async function authenticate(req) {
    const sec = secOk();
    const tok = verifyToken(parseCookies(req)[SESSION_COOKIE], sec);
    if (!tok || !tok.u || tok.m !== 1 || tok.exp * 1000 < now()) return null;
    const u = await getUser(tok.u);
    if (!u || u.disabled || !u.pw || (u.tv || 0) !== tok.tv) return null;
    return u;
  }
  async function preAuth(req) {
    const sec = secOk();
    const tok = verifyToken(parseCookies(req)[PRE_COOKIE], sec);
    if (!tok || !tok.u || tok.exp * 1000 < now()) return null;
    const u = await getUser(tok.u);
    if (!u || u.disabled || !u.pw || (u.tv || 0) !== tok.tv) return null;
    return { u, st: tok.st };
  }
  const need = u => { if (!u) fail(401, 'Sign in first.'); };
  const needOwner = u => { need(u); if (!u.isOwner) fail(403, 'Only the owner can do that.'); };
  const sealKey = () => S();

  /* second factor: an authenticator app (u.totp) and/or passkeys (u.pk) */
  const hasTotp = u => !!(u.totp && u.totp.on && u.totp.sec);
  const hasPasskey = u => Array.isArray(u.pk) && u.pk.length > 0;
  const methodsOf = u => [...(hasTotp(u) ? ['totp'] : []), ...(hasPasskey(u) ? ['passkey'] : [])];
  const pubPasskeys = u => (u.pk || []).map(k => ({ id: k.id, name: k.name, createdAt: k.createdAt, lastUsed: k.lastUsed || null }));
  const rpOf = req => { const url = new URL(req.url); return { id: url.hostname, origin: url.origin, name: 'Orbweave' }; };
  const newRecovery = () => { const recovery = Array.from({ length: 8 }, newRecoveryCode); return { recovery, hashes: recovery.map(c => sha256hex(normRecovery(c))) }; };
  async function putChallenge(username, purpose) { const ch = newChallenge(); await store.put('wach/' + username, { ch, purpose, exp: now() + CHALLENGE_MS }); return ch; }
  async function takeChallenge(username, purpose) {      // single use: the challenge is gone whether or not the answer is right
    const r = await store.get('wach/' + username); if (!r) return null; await store.del('wach/' + username);
    return r.value.purpose === purpose && r.value.exp > now() ? r.value.ch : null;
  }
  const maskEmail = e => { const [a, d] = String(e).split('@'); return (a.length > 2 ? a.slice(0, 2) : a.slice(0, 1)) + '…@' + d; };

  /* ---------- workspaces: storage ---------- */
  const wsKey = id => 'ws/' + id, metaKey = id => 'wsmeta/' + id, histKey = (id, rev) => `hist/${id}/${pad(rev)}`, aclKey = id => 'acl/' + id;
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
  /* revisions that proposing members started from: kept so their changes can be compared against the right version */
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

  /* ---------- workspaces: access ---------- */
  const memKey = (u, id) => `mem/${u}/${id}`;
  async function aclOf(id) { if (!validId(id)) return null; const r = await store.get(aclKey(id)); return r ? { ...r.value, _etag: r.etag } : null; }
  async function accessFor(me, id) {
    if (!validId(id)) return null;
    const acl = await aclOf(id); if (!acl) return null;
    const a = accessOf(me, acl); return a ? { ...a, acl } : null;
  }
  async function needAccess(me, id) { need(me); const a = await accessFor(me, id); if (!a) fail(404, 'No such workspace.'); await readWs(id); return a; }
  const needAdmin = a => { if (!isAdminLevel(a)) fail(403, 'Only an admin or the superadmin can do that.'); };
  async function mutateAcl(id, f) {
    for (let i = 0; i < 6; i++) {
      const r = await store.get(aclKey(id)); if (!r) fail(404, 'No such workspace.');
      const acl = clone(r.value); const out = await f(acl); if (out === false) return acl;
      const w = await store.put(aclKey(id), acl, { ifMatch: r.etag }); if (w.ok) return acl;
    }
    fail(409, 'The workspace access list is being changed by someone else. Try again.');
  }
  const roleLabel = (acl, rid) => rid === 'admin' ? 'Admin' : rid === 'superadmin' ? 'Superadmin' : (acl.roles[rid] && acl.roles[rid].name) || 'Unknown role';
  async function addMember(id, username, rid) {
    await mutateAcl(id, acl => { if (acl.superadmin === username) return false; acl.members[username] = rid; });
    await store.put(memKey(username, id), { role: rid, at: iso(now()) });
  }
  async function dropMember(id, username) {
    await mutateAcl(id, acl => { delete acl.members[username]; });
    await store.del(memKey(username, id)); await store.del(openKey(id, username)); await store.del(`chgmeta/${id}/${username}`); await store.del(ebKey(id, username));
  }
  async function attachInvites(u) {      // an account with a verified email picks up everything it was invited to
    if (!u.email || !u.emailVerified) return 0; let n = 0;
    for (const k of await store.list(`invem/${emailKey(u.email)}/`)) {
      const ref = await store.get(k); if (!ref) continue;
      const inv = (await store.get('inv/' + ref.value.id))?.value; await store.del(k);
      if (!inv || inv.exp < now()) { if (inv) { await store.del('inv/' + inv.id); await store.del(`invws/${inv.ws}/${inv.id}`); } continue; }
      const acl = await aclOf(inv.ws); if (!acl) { await store.del('inv/' + inv.id); continue; }
      const valid = inv.role === 'admin' || acl.roles[inv.role];
      if (valid && acl.superadmin !== u.username && !acl.members[u.username]) { await addMember(inv.ws, u.username, inv.role); n++; await audit(u, 'invite-accepted', { ws: inv.ws, wsName: (await store.get(metaKey(inv.ws)))?.value?.name, role: roleLabel(acl, inv.role), invitedBy: inv.by }); }
      await store.del('inv/' + inv.id); await store.del(`invws/${inv.ws}/${inv.id}`);
    }
    return n;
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
  const cleanOps = ops => ops.filter(o => !(o.k === 'entry' && o.op === 'edit' && o.fields.length === 0));

  /* ---------- migration from the first (single-site, username-only) version ---------- */
  async function migrate() {
    if (await store.get('meta/migrated2')) return;
    const users = await allUsers(); let ownerName = (await store.get('meta/owner'))?.value?.username || '';
    for (const u of users) {
      if (u.role === undefined) continue;
      const nu = { ...u }; if (u.role === 'owner') nu.isOwner = true; nu.legacyRole = u.role; delete nu.role; if (!ownerName && nu.isOwner) ownerName = nu.username;
      await store.put(userKey(u.username), (() => { const v = { ...nu }; delete v._etag; return v; })());
    }
    const legacy = users.filter(u => u.role !== undefined && u.role !== 'owner');
    for (const k of await store.list('ws/')) {
      const id = k.slice(3); if (await store.get(aclKey(id))) continue;
      const ws = (await store.get(k))?.value; if (!ws) continue;
      const sup = ownerName || ws.createdBy;
      const members = {}; for (const u of legacy) members[u.username] = u.role === 'admin' ? 'admin' : u.role === 'editor' ? 'editor' : 'viewer';
      await store.put(aclKey(id), { superadmin: sup, members, roles: defaultRoles(), createdAt: ws.createdAt || iso(now()) }, { ifNew: true });
      await store.put(memKey(sup, id), { role: 'superadmin', at: iso(now()) });
      for (const [u, r] of Object.entries(members)) await store.put(memKey(u, id), { role: r, at: iso(now()) });
    }
    await store.put('meta/migrated2', { at: iso(now()) });
  }

  const accessSummary = a => ({ level: a.level, role: a.roleId, roleName: a.roleName });

  /* ---------- the route table ---------- */
  async function route(req, ctx) {
    const url = new URL(req.url), method = req.method;
    const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const seg = parts[0] || '';
    const ip = ctx.ip || 'x';

    if (method !== 'GET' && method !== 'HEAD') {
      if (req.headers.get('x-orbweave') !== '1') fail(403, 'Bad request origin.');
      const o = req.headers.get('origin'); if (o && new URL(o).host !== url.host) fail(403, 'Bad request origin.');
    }
    secOk();
    await migrate();

    /* ================= public ================= */
    if (seg === 'session' && method === 'GET') {
      const u = await authenticate(req), owner = await store.get('meta/owner'), st = await getSettings();
      let pre = null; if (!u) { const p = await preAuth(req); if (p) pre = { stage: p.st, methods: methodsOf(p.u), email: p.u.email ? maskEmail(p.u.email) : '' }; }
      return json(200, { user: u ? pubUser(u) : null, pre, setupNeeded: !owner, minPassword: MIN_PW, signup: st.signup, mail: !!mailer, twofa: STRICT() });
    }
    if (seg === 'setup' && method === 'POST') {
      const b = await readJson(req); const key = SETUP();
      if (await store.get('meta/owner')) fail(409, 'Setup was already done.');
      if (!key || key.length < 16) fail(503, 'Set the SETUP_KEY environment variable (at least 16 characters) and redeploy, then try again.');
      const ipKey = [[`rl/setup/${ip}`, 8]];
      const wait = await limited(ipKey); if (wait) fail(429, `Too many attempts. Try again in ${wait} minutes.`);
      if (!safeEqual(b.setupKey || '', key)) { await noteFail(ipKey); fail(403, 'That setup key is wrong.'); }
      const name = normUser(b.username); if (!name) fail(400, 'The username needs 3 to 32 characters: lower-case letters, digits, dot, dash or underscore.');
      const email = normEmail(b.email); if (!validEmail(email)) fail(400, 'Enter your email address. It is how you sign in and receive invitations.');
      const p = pwProblem(b.password, name); if (p) fail(400, p);
      const claim = await store.put('meta/owner', { username: name, at: iso(now()) }, { ifNew: true }); if (!claim.ok) fail(409, 'Setup was already done.');
      const u = { username: name, displayName: cleanName(b.displayName, 60) || name, email, emailVerified: true, isOwner: true, pw: await hashPassword(b.password), createdAt: iso(now()), createdBy: name, tv: 0, mustChange: false };
      await store.put(userKey(name), u, { ifNew: true }); await store.put('emailidx/' + emailKey(email), { u: name }, { ifNew: true });
      await store.put('meta/migrated2', { at: iso(now()) });
      await audit(u, 'setup', { detail: 'First owner created' });
      if (!STRICT()) { await audit(u, 'login', { via: 'setup' }); return json(200, { ok: true, stage: 'done', user: pubUser(u) }, { 'set-cookie': issueSession(req, u) }); }
      return json(200, { ok: true, stage: 'enroll' }, { 'set-cookie': issuePre(req, u, 'enroll') });
    }
    if (seg === 'recover' && method === 'POST') {          // the owner lost every second factor, or the password: the setup key proves control of the site
      const b = await readJson(req, 10_000), key = SETUP(); const keys = [[`rl/recover/${ip}`, 5]];
      const wait = await limited(keys); if (wait) fail(429, `Too many attempts. Try again in ${wait} minutes.`);
      if (!key || key.length < 16 || !safeEqual(b.setupKey || '', key)) { await noteFail(keys); fail(403, 'That setup key is wrong.'); }
      const u = await getUser(normUser(b.username)); if (!u || !u.isOwner) { await noteFail(keys); fail(404, 'There is no owner with that username.'); }
      const p = pwProblem(b.password, u.username); if (p) fail(400, p);
      const nu = { ...u, pw: await hashPassword(b.password), tv: (u.tv || 0) + 1, mustChange: false, disabled: false }; delete nu.totp; delete nu.rc; delete nu.pk;
      await putUser(nu); await audit(nu, 'owner-recover', {});
      return json(200, { ok: true });
    }

    if (seg === 'signup' && method === 'POST') {            // only through an invitation link: the link, not a mailed code, is what lets someone in
      const b = await readJson(req, 10_000), st = await getSettings();
      const wait = await hit(`rl/su/${ip}`, 12, 3600_000); if (wait) fail(429, `Too many attempts from here. Try again in ${wait} minutes.`);
      if (st.signup === 'closed') fail(403, 'New accounts are switched off on this site.');
      const email = normEmail(b.email); if (!validEmail(email)) fail(400, 'Enter a valid email address.');
      const name = cleanName(b.displayName, 60); if (!name) fail(400, 'Enter your name.');
      if (!b.invite) fail(403, 'This site is invitation-only. Ask the person who shares a workspace with you for an invitation link, or ask the owner for an account.');
      const inv = await invitePeek(b.invite); if (!inv || inv.email !== email) fail(400, 'This invitation is not valid for that email address, or it has expired.');
      const existing = await userByEmail(email); if (existing && existing.pw) fail(409, 'This address already has an account. Sign in instead.');
      if (!existing) {
        const acct = await createAccount({ email, displayName: name, extra: { pending: true } });
        if (!(await claimEmail(acct, email))) { await store.del(userKey(acct.username)); fail(409, 'This address already has an account. Sign in instead.'); }
      }
      return json(200, { ok: true, next: 'password', email, invite: true });
    }
    if (seg === 'join' && method === 'POST') {              // invitation link: choose a password
      const b = await readJson(req, 10_000); const email = normEmail(b.email), st = await getSettings();
      const wait = await hit(`rl/join/${ip}`, 12, 3600_000); if (wait) fail(429, `Too many attempts. Try again in ${wait} minutes.`);
      if (st.signup === 'closed') fail(403, 'New accounts are switched off on this site.');
      const inv = await invitePeek(b.invite); if (!inv || inv.email !== email) fail(400, 'This invitation is not valid for that email address, or it has expired.');
      const acct = await userByEmail(email); if (!acct || acct.pw) fail(409, 'This address already has an account. Sign in instead.');
      const p = pwProblem(b.password, acct.username, email.split('@')[0]); if (p) fail(400, p);
      return json(200, await activate(acct, b.password, email));
    }
    async function activate(acct, password, email) {
      const nu = { ...acct, pw: await hashPassword(password), email, emailVerified: true }; delete nu.pending; await putUser(nu);
      const n = await attachInvites(nu); await audit(nu, 'signup', { invitesAccepted: n });
      return { ok: true, next: 'login' };
    }
    if (seg === 'login' && method === 'POST' && !parts[1]) {
      const b = await readJson(req, 10_000); const idf = String(b.id ?? b.username ?? '').trim().toLowerCase();
      const keys = [[`rl/u/${sha256hex(idf).slice(0, 16)}`, USER_LIMIT], [`rl/ip/${ip}`, IP_LIMIT]];
      const wait = await limited(keys); if (wait) fail(429, `Too many sign-in attempts. Try again in ${wait} minute${wait === 1 ? '' : 's'}.`);
      const u = idf.includes('@') ? (validEmail(idf) ? await userByEmail(idf) : null) : (normUser(idf) ? await getUser(normUser(idf)) : null);
      const ok = u && u.pw && !u.disabled ? await verifyPassword(b.password, u.pw) : await dummyVerify(b.password);
      if (!ok) { await noteFail(keys); await audit(null, 'login-failed', { by: idf.slice(0, 60) || '?' }); fail(401, 'Wrong email or password.'); }
      await clearFails([keys[0]]);
      if (!STRICT()) { const fresh = await getUser(u.username); await attachInvites(fresh); await audit(fresh, 'login', { via: 'password' }); return json(200, { ok: true, stage: 'done', user: pubUser(fresh) }, { 'set-cookie': [issueSession(req, fresh), clearCookie(req, PRE_COOKIE)] }); }
      const methods = methodsOf(u), stage = methods.length ? 'second' : 'enroll';
      return json(200, { ok: true, stage, methods, email: u.email ? maskEmail(u.email) : '' }, { 'set-cookie': issuePre(req, u, stage) });
    }
    if (!STRICT() && ['2fa', 'passkey', 'totp'].includes(seg) || (!STRICT() && seg === 'login' && parts[1] === '2fa')) fail(404, 'Two-step verification is switched off on this site.');

    /* second step with the authenticator app or a recovery code */
    if (seg === 'login' && parts[1] === '2fa' && method === 'POST') {
      const b = await readJson(req, 5000); const pre = await preAuth(req);
      if (!pre || pre.st !== 'second') fail(401, 'Sign in again.', { restart: true });
      const u = pre.u, keys = [[`rl/2fa/${u.username}`, 6], [`rl/ip/${ip}`, IP_LIMIT]];
      const wait = await limited(keys); if (wait) fail(429, `Too many attempts. Try again in ${wait} minute${wait === 1 ? '' : 's'}.`);
      let used = '';
      if (b.recovery) {
        const h = sha256hex(normRecovery(b.recovery)); const rc = u.rc || [];
        if (normRecovery(b.recovery).length === 10 && rc.includes(h)) { const nu = { ...u, rc: rc.filter(x => x !== h) }; if ((await saveUser(nu, u._etag)).ok) used = 'recovery'; }
      } else if (hasTotp(u)) {
        const secretB32 = open(u.totp.sec, sealKey()); const step = secretB32 ? checkTotp(secretB32, b.code, now(), u.totp.last ?? -1) : null;
        if (step !== null) { const nu = { ...u, totp: { ...u.totp, last: step } }; await saveUser(nu, u._etag); used = 'totp'; }
      } else fail(400, 'This account uses a passkey. Use it, or enter a recovery code.');
      if (!used) { await noteFail(keys); await audit(null, '2fa-failed', { by: u.username }); fail(401, b.recovery ? 'That recovery code is not valid.' : 'That code is wrong. Codes change every 30 seconds.'); }
      await clearFails([keys[0]]);
      const fresh = await getUser(u.username); await attachInvites(fresh); await audit(fresh, 'login', { via: used });
      const left = (fresh.rc || []).length;
      return json(200, { ok: true, user: pubUser(fresh), recoveryLeft: used === 'recovery' ? left : undefined }, { 'set-cookie': [issueSession(req, fresh), clearCookie(req, PRE_COOKIE)] });
    }
    /* first-time set-up of the authenticator app (before the person has any second factor) */
    if (seg === '2fa' && parts[1] === 'begin' && method === 'POST') {
      const pre = await preAuth(req); if (!pre || pre.st !== 'enroll') fail(401, 'Sign in again.', { restart: true });
      const u = pre.u, sec = newTotpSecret();
      await putUser({ ...u, totp: { pend: seal(sec, sealKey()) } });
      return json(200, { ok: true, secret: sec, uri: totpUri(sec, u.email || u.username) });
    }
    if (seg === '2fa' && parts[1] === 'confirm' && method === 'POST') {
      const b = await readJson(req, 5000); const pre = await preAuth(req); if (!pre || pre.st !== 'enroll') fail(401, 'Sign in again.', { restart: true });
      const u = pre.u, keys = [[`rl/2fa/${u.username}`, 8]]; const wait = await limited(keys); if (wait) fail(429, `Too many attempts. Try again in ${wait} minutes.`);
      const sec = u.totp && u.totp.pend ? open(u.totp.pend, sealKey()) : null; if (!sec) fail(400, 'Start again: scan the code first.', { restart2fa: true });
      const step = checkTotp(sec, b.code, now(), -1); if (step === null) { await noteFail(keys); fail(400, 'That code is wrong. Check that your phone shows this account, and try the newest code.'); }
      const { recovery, hashes } = newRecovery();
      const nu = { ...u, totp: { sec: seal(sec, sealKey()), on: true, last: step }, rc: hashes }; await putUser(nu);
      const fresh = await getUser(u.username); await attachInvites(fresh); await audit(fresh, '2fa-enrolled', { method: 'totp' }); await audit(fresh, 'login', { via: 'enroll' });
      return json(200, { ok: true, user: pubUser(fresh), recovery }, { 'set-cookie': [issueSession(req, fresh), clearCookie(req, PRE_COOKIE)] });
    }

    /* passkeys (WebAuthn): sign in with one, or add one while enrolling or from the account panel */
    if (seg === 'passkey' && parts[1] === 'login' && method === 'POST') {
      const pre = await preAuth(req); if (!pre || pre.st !== 'second') fail(401, 'Sign in again.', { restart: true });
      const u = pre.u, rp = rpOf(req); if (!hasPasskey(u)) fail(400, 'This account has no passkey.');
      const keys = [[`rl/2fa/${u.username}`, 6], [`rl/ip/${ip}`, IP_LIMIT]]; const wait = await limited(keys); if (wait) fail(429, `Too many attempts. Try again in ${wait} minute${wait === 1 ? '' : 's'}.`);
      if (parts[2] === 'begin') {
        const ch = await putChallenge(u.username, 'login');
        return json(200, { ok: true, options: { challenge: ch, rpId: rp.id, timeout: 60000, userVerification: 'preferred', allowCredentials: u.pk.map(k => ({ type: 'public-key', id: k.id, transports: k.transports && k.transports.length ? k.transports : undefined })) } });
      }
      if (parts[2] === 'finish') {
        const b = await readJson(req, 20_000); const ch = await takeChallenge(u.username, 'login'); if (!ch) fail(400, 'That request expired. Press the passkey button again.');
        const cred = b.credential || {}; const k = u.pk.find(x => x.id === cred.id);
        const refuse = async m => { await noteFail(keys); await audit(null, '2fa-failed', { by: u.username, via: 'passkey' }); fail(401, m); };
        if (!k) await refuse('That passkey is not registered for this account.');
        let res; try { res = verifyAssertion({ credential: cred, challenge: ch, origins: originsOf(req), rpId: rp.id, stored: k }); } catch (e) { if (e instanceof WebAuthnError) await refuse(e.message); throw e; }
        await clearFails([keys[0]]);
        const nu = { ...u, pk: u.pk.map(x => x.id === k.id ? { ...x, signCount: res.signCount, lastUsed: iso(now()) } : x) }; await saveUser(nu, u._etag);
        const fresh = await getUser(u.username); await attachInvites(fresh); await audit(fresh, 'login', { via: 'passkey' });
        return json(200, { ok: true, user: pubUser(fresh) }, { 'set-cookie': [issueSession(req, fresh), clearCookie(req, PRE_COOKIE)] });
      }
    }
    if (seg === 'passkey' && parts[1] === 'register' && method === 'POST') {
      const b = await readJson(req, 20_000); const rp = rpOf(req); let u, enrolling = false;
      const pre = await preAuth(req);
      if (pre && pre.st === 'enroll') { u = pre.u; enrolling = true; }
      else { u = await authenticate(req); need(u); if (parts[2] === 'begin' && !(await verifyPassword(b.password, u.pw))) fail(403, 'The password is wrong.'); }
      if (parts[2] === 'begin') {
        if ((u.pk || []).length >= MAX_PASSKEYS) fail(409, `You can keep up to ${MAX_PASSKEYS} passkeys. Remove one first.`);
        const ch = await putChallenge(u.username, 'register');
        return json(200, { ok: true, options: { challenge: ch, rp: { id: rp.id, name: rp.name }, user: { id: b64u(Buffer.from(sha256hex('orbweave:' + u.username), 'hex')), name: u.email || u.username, displayName: u.displayName || u.username },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }, { type: 'public-key', alg: -8 }], timeout: 60000, attestation: 'none',
          authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' }, excludeCredentials: (u.pk || []).map(k => ({ type: 'public-key', id: k.id })) } });
      }
      if (parts[2] === 'finish') {
        const keys = [[`rl/2fa/${u.username}`, 8]]; const wait = await limited(keys); if (wait) fail(429, `Too many attempts. Try again in ${wait} minutes.`);
        const ch = await takeChallenge(u.username, 'register'); if (!ch) fail(400, 'That request expired. Start again.');
        let r; try { r = verifyRegistration({ credential: b.credential, challenge: ch, origins: originsOf(req), rpId: rp.id }); } catch (e) { if (e instanceof WebAuthnError) { await noteFail(keys); fail(400, e.message); } throw e; }
        if ((u.pk || []).some(k => k.id === r.id)) fail(409, 'That passkey is already registered.');
        const entry = { id: r.id, jwk: r.jwk, alg: r.alg, signCount: r.signCount, name: cleanName(b.name, 40) || 'Passkey', createdAt: iso(now()), transports: r.transports };
        const nu = { ...u, pk: [...(u.pk || []), entry] }; let recovery;
        if (enrolling) { const rc = newRecovery(); recovery = rc.recovery; nu.rc = rc.hashes; }
        await putUser(nu); await audit(nu, enrolling ? '2fa-enrolled' : 'passkey-added', { method: 'passkey' });
        if (!enrolling) return json(200, { ok: true, passkeys: pubPasskeys(nu) });
        const fresh = await getUser(u.username); await attachInvites(fresh); await audit(fresh, 'login', { via: 'enroll' });
        return json(200, { ok: true, user: pubUser(fresh), recovery }, { 'set-cookie': [issueSession(req, fresh), clearCookie(req, PRE_COOKIE)] });
      }
    }
    if (seg === 'logout' && method === 'POST') return json(200, { ok: true }, { 'set-cookie': [clearCookie(req, SESSION_COOKIE), clearCookie(req, PRE_COOKIE)] });

    if (seg === 'invite' && method === 'GET' && parts[1]) {   // what an invitation link is for, before the person has an account
      const wait = await hit(`rl/invp/${ip}`, 30, 3600_000); if (wait) fail(429, 'Too many attempts.');
      const inv = await invitePeek(parts[1]); if (!inv) fail(404, 'This invitation is not valid any more.');
      const acl = await aclOf(inv.ws); const meta = (await store.get(metaKey(inv.ws)))?.value;
      return json(200, { ok: true, email: inv.email, workspace: meta ? meta.name : '', role: acl ? roleLabel(acl, inv.role) : '', by: inv.byName || inv.by });
    }
    if (seg === 'shared' && parts[1] && method === 'GET') {  // view-only link: no account
      const wait = await hit(`rl/sh/${ip}`, 120, 600_000); if (wait) fail(429, 'Too many requests. Wait a few minutes.');
      const link = await linkPeek(parts[1]); if (!link) fail(404, 'This link is not valid any more. Ask for a new one.');
      const ws = (await readWs(link.ws)).value;
      if (parts[2] === 'meta') return json(200, { rev: ws.rev, updatedAt: ws.updatedAt, updatedBy: ws.updatedBy, mine: null });
      return json(200, { ok: true, id: ws.id, name: ws.name, rev: ws.rev, model: ws.model, access: publicAccess(LINK_ACCESS), updatedAt: ws.updatedAt, updatedBy: ws.updatedBy, mine: null, guest: true });
    }

    /* ================= everything below needs a signed-in user ================= */
    const me = await authenticate(req); need(me); ctx.me = me;

    if (seg === 'me' && method === 'GET') return json(200, { user: pubUser(me), twofa: methodsOf(me).length > 0, totp: hasTotp(me), passkeys: pubPasskeys(me), recoveryLeft: (me.rc || []).length });
    if (seg === 'password' && method === 'POST') {
      const b = await readJson(req, 10_000);
      if (!(await verifyPassword(b.current, me.pw))) fail(403, 'The current password is wrong.');
      const p = pwProblem(b.next, me.username, (me.email || '').split('@')[0]); if (p) fail(400, p);
      if (b.next === b.current) fail(400, 'Choose a different password from the current one.');
      const nu = { ...me, pw: await hashPassword(b.next), tv: (me.tv || 0) + 1, mustChange: false }; await putUser(nu);
      await audit(me, 'password-change', {});
      return json(200, { ok: true, user: pubUser(nu) }, { 'set-cookie': issueSession(req, nu) });
    }
    if (seg === '2fa' && parts[1] === 'recovery' && method === 'POST') {
      const b = await readJson(req, 5000);
      if (!(await verifyPassword(b.password, me.pw))) fail(403, 'The password is wrong.');
      if (!methodsOf(me).length) fail(400, 'Set up an authenticator app or a passkey first.');
      let nu = me;
      if (hasTotp(me)) { const sec = open(me.totp.sec, sealKey()); const step = sec ? checkTotp(sec, b.code, now(), me.totp.last ?? -1) : null; if (step === null) fail(403, 'That authenticator code is wrong.'); nu = { ...me, totp: { ...me.totp, last: step } }; }
      const { recovery, hashes } = newRecovery(); await putUser({ ...nu, rc: hashes }); await audit(me, '2fa-recovery-regenerated', {});
      return json(200, { ok: true, recovery });
    }
    if (seg === 'passkey' && parts[1] === 'remove' && method === 'POST') {
      const b = await readJson(req, 5000); if (!(await verifyPassword(b.password, me.pw))) fail(403, 'The password is wrong.');
      if (!(me.pk || []).some(k => k.id === b.id)) fail(404, 'No such passkey.');
      if (STRICT() && !hasTotp(me) && me.pk.length === 1) fail(409, 'This is your only second step. Add an authenticator app or another passkey first.');
      const nu = { ...me, pk: me.pk.filter(k => k.id !== b.id), tv: (me.tv || 0) + 1 }; if (!nu.pk.length) delete nu.pk;
      await putUser(nu); await audit(me, 'passkey-removed', {}); return json(200, { ok: true, passkeys: pubPasskeys(nu) }, { 'set-cookie': issueSession(req, nu) });
    }
    /* add or remove the authenticator app from the account panel */
    if (seg === 'totp' && parts[1] === 'begin' && method === 'POST') {
      const b = await readJson(req, 5000); if (!(await verifyPassword(b.password, me.pw))) fail(403, 'The password is wrong.');
      /* with an app already set up this is a replacement (the old app is lost): the old secret stays valid until the new one is confirmed */
      const sec = newTotpSecret(); await putUser({ ...me, totp: hasTotp(me) ? { ...me.totp, pend: seal(sec, sealKey()) } : { pend: seal(sec, sealKey()) } });
      return json(200, { ok: true, secret: sec, uri: totpUri(sec, me.email || me.username) });
    }
    if (seg === 'totp' && parts[1] === 'confirm' && method === 'POST') {
      const b = await readJson(req, 5000); const keys = [[`rl/2fa/${me.username}`, 8]]; const wait = await limited(keys); if (wait) fail(429, `Too many attempts. Try again in ${wait} minutes.`);
      const sec = me.totp && me.totp.pend ? open(me.totp.pend, sealKey()) : null; if (!sec) fail(400, 'Start again: scan the code first.');
      const step = checkTotp(sec, b.code, now(), -1); if (step === null) { await noteFail(keys); fail(400, 'That code is wrong. Try the newest code.'); }
      if (hasTotp(me)) {                                    // replacing: the old app is gone, so the old recovery codes and other sessions go with it
        const { recovery, hashes } = newRecovery(); const nu = { ...me, totp: { sec: seal(sec, sealKey()), on: true, last: step }, rc: hashes, tv: (me.tv || 0) + 1 };
        await putUser(nu); await audit(me, 'totp-replaced', {});
        return json(200, { ok: true, totp: true, recovery }, { 'set-cookie': issueSession(req, nu) });
      }
      const nu = { ...me, totp: { sec: seal(sec, sealKey()), on: true, last: step } }; await putUser(nu); await audit(me, 'totp-added', {});
      return json(200, { ok: true, totp: true });
    }
    if (seg === 'totp' && parts[1] === 'remove' && method === 'POST') {
      const b = await readJson(req, 5000); if (!(await verifyPassword(b.password, me.pw))) fail(403, 'The password is wrong.');
      if (!hasTotp(me)) fail(404, 'No authenticator app is set up.');
      if (STRICT() && !hasPasskey(me)) fail(409, 'This is your only second step. Add a passkey first.');
      const nu = { ...me, tv: (me.tv || 0) + 1 }; delete nu.totp; await putUser(nu); await audit(me, 'totp-removed', {});
      return json(200, { ok: true, totp: false }, { 'set-cookie': issueSession(req, nu) });
    }
    if (me.mustChange) fail(403, 'Choose a new password first.', { mustChange: true });

    /* ================= owner ================= */
    if (seg === 'owner') return ownerRoutes(req, me, parts, method);

    /* ================= workspaces ================= */
    if (seg === 'workspaces') {
      if (!parts[1]) {
        if (method === 'GET') {
          const out = [];
          if (me.isOwner) {
            for (const k of await store.list('wsmeta/')) { const r = await store.get(k); if (!r) continue; const acl = (await store.get(aclKey(r.value.id)))?.value; const { history, burst, lastSnapAt, ...m } = r.value; out.push({ ...m, access: { level: 'owner', roleName: 'Owner' }, superadmin: acl ? acl.superadmin : '' }); }
          } else {
            for (const k of await store.list(`mem/${me.username}/`)) {
              const id = k.split('/')[2]; const a = await accessFor(me, id);
              if (!a) { await store.del(k); continue; }
              const r = await store.get(metaKey(id)); if (!r) continue; const { history, burst, lastSnapAt, ...m } = r.value; out.push({ ...m, access: accessSummary(a) });
            }
          }
          return json(200, { workspaces: out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) });
        }
        if (method === 'POST') {
          const b = await readJson(req); const name = cleanName(b.name); if (!name) fail(400, 'Give the workspace a name.');
          if (!me.isOwner) { const st = await getSettings(); const mine = (await Promise.all((await store.list(`mem/${me.username}/`)).map(async k => (await store.get(k))?.value?.role))).filter(r => r === 'superadmin').length; if (mine >= st.maxWorkspaces) fail(403, `You can have up to ${st.maxWorkspaces} workspaces of your own. Delete one first, or ask the owner for more.`); }
          let model = emptyModel(); if (b.model) { model = cleanIncoming(b.model); const e = validateModel(model); if (e) fail(400, e); if (byteSize(model) > MAX_MODEL_BYTES) fail(413, 'That is too large.'); }
          const id = randomId(5).toLowerCase().replace(/[^a-z0-9]/g, 'x').padEnd(8, 'x').slice(0, 8);
          const ws = { id, name, rev: 1, createdAt: iso(now()), createdBy: me.username, updatedAt: iso(now()), updatedBy: me.username, model };
          const w = await store.put(wsKey(id), ws, { ifNew: true }); if (!w.ok) fail(409, 'Try again.');
          await store.put(aclKey(id), { superadmin: me.username, members: {}, roles: defaultRoles(), createdAt: iso(now()) }, { ifNew: true });
          await store.put(memKey(me.username, id), { role: 'superadmin', at: iso(now()) });
          await writeMeta(ws, { history: [] }); await audit(me, 'ws-create', { ws: id, wsName: name });
          return json(200, { ok: true, id, rev: 1, name });
        }
        fail(405, 'Not allowed.');
      }
      const id = parts[1], sub = parts[2] || '';
      const acc = await needAccess(me, id);
      const proposer = canPropose(acc);

      if (!sub && method === 'GET') {
        const ws = (await readWs(id)).value;
        if (proposer) await noteBase(id, me.username, ws.rev);
        return json(200, { ok: true, id, name: ws.name, rev: ws.rev, model: ws.model, access: publicAccess(acc), updatedAt: ws.updatedAt, updatedBy: ws.updatedBy, mine: proposer ? await myState(id, me) : null,
          openCount: canApprove(acc) ? (await store.list(`chg/${id}/open-`)).length : undefined });
      }
      if (!sub && method === 'PATCH') {
        needAdmin(acc); const b = await readJson(req, 5000), name = cleanName(b.name); if (!name) fail(400, 'Give the workspace a name.');
        const r = await updateWs(id, me, async ws => ({ noop: ws.name === name, model: ws.model, name, kind: 'rename', forceSnap: false }));
        await audit(me, 'ws-rename', { ws: id, wsName: name }); return json(200, { ok: true, rev: r.ws.rev });
      }
      if (!sub && method === 'DELETE') {
        if (!canDeleteWs(acc)) fail(403, 'Only the superadmin or the owner can delete a workspace.');
        const ws = (await readWs(id)).value;
        for (const p of [`chg/${id}/`, `chgmeta/${id}/`, `hist/${id}/`, `eb/${id}/`, `vli/${id}/`, `wsaudit/${id}/`, `invws/${id}/`]) for (const k of await store.list(p)) {
          if (p === `vli/${id}/`) { const l = (await store.get(k))?.value; if (l) await store.del('vl/' + l.hash); }
          if (p === `invws/${id}/`) { const l = (await store.get(k))?.value; if (l) { await store.del('inv/' + l.id); await store.del(`invem/${l.ek}/${l.id}`); } }
          await store.del(k);
        }
        const acl = acc.acl; for (const u of [acc.acl.superadmin, ...Object.keys(acl.members)]) await store.del(memKey(u, id));
        await store.del(wsKey(id)); await store.del(metaKey(id)); await store.del(aclKey(id)); await audit(me, 'ws-delete', { ws: id, wsName: ws.name });
        return json(200, { ok: true });
      }
      if (sub === 'meta' && method === 'GET') {
        const ws = (await readWs(id)).value;
        /* the poll must not fail because of a side detail: if reading the review state breaks, report the workspace version anyway */
        const soft = async f => { try { return await f(); } catch (e) { console.error('meta side read failed', e && e.stack || e); return undefined; } };
        return json(200, { rev: ws.rev, updatedAt: ws.updatedAt, updatedBy: ws.updatedBy, access: publicAccess(acc), mine: proposer ? ((await soft(() => myState(id, me))) ?? { state: 'none' }) : null,
          openCount: canApprove(acc) ? await soft(async () => (await store.list(`chg/${id}/open-`)).length) : undefined });
      }

      /* direct save: admins, and members whose role does not need approval */
      if (!sub && method === 'PUT') {
        if (!canWriteDirect(acc)) fail(403, proposer ? 'Your changes are sent for approval, not saved directly.' : 'Your role does not allow changing this workspace.');
        const b = await readJson(req);
        const model = cleanIncoming(b.model || {}); const e = validateModel(model); if (e) fail(400, e); if (byteSize(model) > MAX_MODEL_BYTES) fail(413, 'That is too large to save. The limit is about 4.5 MB per workspace.');
        let conflict = null;
        const r = await updateWs(id, me, async ws => {
          if (!b.force && b.baseRev !== ws.rev) { conflict = ws.rev; return { noop: true }; }
          if (JSON.stringify(ws.model) === JSON.stringify(model)) return { noop: true };
          if (!isAdminLevel(acc)) { const bad = checkOps(cleanOps(diffModel(ws.model, model)), acc.perms); if (bad) fail(403, bad, { perm: true }); }
          return { model, kind: 'direct' };
        });
        if (conflict !== null) return json(200, { conflict: true, rev: conflict });
        return json(200, { ok: true, rev: r.ws.rev });
      }

      /* propose: members whose role needs approval */
      if (sub === 'proposal' && method === 'PUT') {
        if (!proposer) fail(canWriteDirect(acc) ? 400 : 403, canWriteDirect(acc) ? 'You can save directly.' : 'Your role does not allow changing this workspace.');
        const b = await readJson(req); const model = cleanIncoming(b.model || {}); const e = validateModel(model); if (e) fail(400, e); if (byteSize(model) > MAX_MODEL_BYTES) fail(413, 'That is too large.');
        const ws = (await readWs(id)).value; const base = await modelAtRev(ws, b.baseRev);
        if (!base) return json(200, { stale: true, rev: ws.rev, error: 'The version you started from is no longer available. Reload to continue from the current version.' });
        const ops = cleanOps(diffModel(base, model));
        const bad = checkOps(ops, acc.perms); if (bad) fail(403, bad, { perm: true });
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
        if (!proposer) fail(400, 'You do not need this.');
        const b = await readJson(req); const ws = (await readWs(id)).value;
        if (b.discard) { await store.del(openKey(id, me.username)); await store.del(`chgmeta/${id}/${me.username}`); return json(200, { ok: true, rev: ws.rev, model: ws.model, conflicts: [], mine: { state: 'none' } }); }
        const model = cleanIncoming(b.model || {}); const e = validateModel(model); if (e) fail(400, e);
        const base = await modelAtRev(ws, b.baseRev);
        if (!base) return json(200, { ok: true, rev: ws.rev, model: ws.model, conflicts: [{ i: -1, reason: 'Your earlier starting point was no longer available, so your unsaved changes could not be carried over.' }], mine: { state: 'none' } });
        const mineOps = cleanOps(diffModel(base, model));
        const r = applyOps(ws.model, mineOps);
        const ops2 = cleanOps(diffModel(ws.model, r.model));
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
        if (canApprove(acc)) { const open = await openRequests(id); return json(200, { open: open.map(crSummary), decided: (await listDecided(id)).map(crSummary) }); }
        const mine = (await store.get(openKey(id, me.username)))?.value;
        return json(200, { open: mine ? [crSummary(mine)] : [], decided: (await listDecided(id, 100)).filter(c => c.author === me.username).slice(0, 10).map(crSummary) });
      }
      if (sub === 'changes' && parts[3] && !parts[4] && method === 'GET') {
        const cid = parts[3];
        for (const c of await openRequests(id)) if (c.id === cid) {
          if (!canApprove(acc) && c.author !== me.username) fail(403, 'Your role does not allow that.');
          const ws = (await readWs(id)).value; const dry = applyOps(ws.model, c.ops);
          return json(200, { change: crFull(c), preview: { applied: dry.applied, already: dry.already, conflicts: dry.conflicts }, view: buildView(ws.model, dry.model, c.ops), headRev: ws.rev });
        }
        if (!canApprove(acc)) fail(404, 'No such change request.');
        const dec = (await listDecided(id, 200)).find(c => c.id === cid); if (dec) return json(200, { change: crFull(dec) });
        fail(404, 'No such change request.');
      }
      if (sub === 'changes' && parts[3] && parts[4] && method === 'POST') {
        const cid = parts[3], act = parts[4]; const b = await readJson(req, 10_000);
        if (act !== 'withdraw' && !canApprove(acc)) fail(403, 'Your role does not allow approving or rejecting changes.');
        const open = (await openRequests(id)).find(c => c.id === cid); if (!open) fail(404, 'That change request is no longer open.');
        const decided = async (status, extra = {}) => {
          const rec = { ...open, status, decidedBy: me.username, decidedAt: iso(now()), comment: cleanName(b.comment, 500), ...extra };
          await store.put(`chg/${id}/done-${iso(now())}-${randomId(3)}`, rec); await store.del(openKey(id, open.author));
          const keys = await store.list(`chg/${id}/done-`); for (const k of keys.slice(0, Math.max(0, keys.length - 100))) await store.del(k);
          return rec;
        };
        if (act === 'withdraw') {
          if (open.author !== me.username && !canApprove(acc)) fail(403, 'Only the author can withdraw this.');
          await decided('withdrawn'); await audit(me, 'change-withdraw', { ws: id, wsName: open.wsName, author: open.author }); return json(200, { ok: true });
        }
        if (!canApprove(acc)) fail(403, 'Your role does not allow approving or rejecting changes.');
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
        needAdmin(acc); const meta = (await store.get(metaKey(id)))?.value || {}; const ws = (await readWs(id)).value;
        return json(200, { current: { rev: ws.rev, at: ws.updatedAt, by: ws.updatedBy }, history: [...(meta.history || [])].sort((a, b) => b.rev - a.rev) });
      }
      if (sub === 'restore' && method === 'POST') {
        needAdmin(acc); const b = await readJson(req, 5000); const rev = +b.rev; const snap = await store.get(histKey(id, rev)); if (!snap) fail(404, 'That version is no longer available.');
        const r = await updateWs(id, me, async () => ({ model: snap.value.model, kind: 'restore', forceSnap: true }));
        await audit(me, 'ws-restore', { ws: id, restoredRev: rev, rev: r.ws.rev }); return json(200, { ok: true, rev: r.ws.rev });
      }
      if (sub === 'audit' && method === 'GET') {
        needAdmin(acc); const limit = Math.min(300, Math.max(10, +url.searchParams.get('limit') || 120));
        const keys = (await store.list(`wsaudit/${id}/`)).slice(-limit).reverse(); const out = [];
        for (const k of keys) { const r = await store.get(k); if (r) out.push(r.value); }
        return json(200, { events: out });
      }

      /* ---- people, roles, invitations ---- */
      if (sub === 'access' && method === 'GET') {          // everything the admin page needs in one call
        needAdmin(acc); const acl = acc.acl; const members = [];
        const sup = await getUser(acl.superadmin); members.push({ username: acl.superadmin, displayName: sup ? sup.displayName : acl.superadmin, email: sup ? sup.email : '', role: 'superadmin', roleName: 'Superadmin' });
        for (const [u, rid] of Object.entries(acl.members)) { const x = await getUser(u); members.push({ username: u, displayName: x ? x.displayName : u, email: x ? x.email : '', role: rid, roleName: roleLabel(acl, rid), disabled: !!(x && x.disabled) }); }
        const roles = Object.entries(acl.roles).map(([rid, r]) => ({ id: rid, name: r.name, perms: cleanPerms(r.perms), members: Object.values(acl.members).filter(x => x === rid).length }));
        const invites = [], links = [];
        for (const k of await store.list(`invws/${id}/`)) { const x = (await store.get(k))?.value; if (!x) continue; const inv = (await store.get('inv/' + x.id))?.value; if (inv && inv.exp > now()) invites.push({ id: inv.id, email: inv.email, role: inv.role, roleName: roleLabel(acl, inv.role), by: inv.by, at: inv.at, exp: iso(inv.exp) }); }
        for (const k of await store.list(`vli/${id}/`)) { const l = (await store.get(k))?.value; if (l && l.exp > now()) links.push({ id: l.id, email: l.email, by: l.by, at: l.at, exp: iso(l.exp) }); }
        return json(200, { ok: true, me: publicAccess(acc), superadmin: acl.superadmin, members, roles, invites, links });
      }
      if (sub === 'roles') {
        needAdmin(acc);
        if (!parts[3] && method === 'POST') {
          const b = await readJson(req, 5000); const name = cleanRoleName(b.name); if (!name) fail(400, 'Give the role a name.');
          let rid = ''; await mutateAcl(id, acl => {
            if (Object.keys(acl.roles).length >= MAX_ROLES) fail(400, `A workspace can have up to ${MAX_ROLES} roles.`);
            if (Object.values(acl.roles).some(r => r.name.toLowerCase() === name.toLowerCase()) || name.toLowerCase() === 'admin' || name.toLowerCase() === 'superadmin') fail(409, 'A role with that name already exists.');
            rid = 'r' + randomId(4).toLowerCase().replace(/[^a-z0-9]/g, 'x'); acl.roles[rid] = { name, perms: cleanPerms(b.perms) };
          });
          await audit(me, 'role-create', { ws: id, wsName: (await readWs(id)).value.name, role: name }); return json(200, { ok: true, id: rid });
        }
        const rid = parts[3];
        if (rid && method === 'PATCH') {
          const b = await readJson(req, 5000);
          await mutateAcl(id, acl => {
            const r = acl.roles[rid]; if (!r) fail(404, 'No such role.');
            if (b.name !== undefined) { const name = cleanRoleName(b.name); if (!name) fail(400, 'Give the role a name.'); if (Object.entries(acl.roles).some(([k, x]) => k !== rid && x.name.toLowerCase() === name.toLowerCase()) || ['admin', 'superadmin'].includes(name.toLowerCase())) fail(409, 'A role with that name already exists.'); r.name = name; }
            if (b.perms !== undefined) r.perms = cleanPerms(b.perms);
          });
          await audit(me, 'role-update', { ws: id, wsName: (await readWs(id)).value.name, role: roleLabel((await aclOf(id)), rid) }); return json(200, { ok: true });
        }
        if (rid && method === 'DELETE') {
          let name = ''; await mutateAcl(id, acl => {
            const r = acl.roles[rid]; if (!r) fail(404, 'No such role.');
            const n = Object.values(acl.members).filter(x => x === rid).length; if (n) fail(409, `${n} ${n === 1 ? 'person has' : 'people have'} this role. Give them another role first.`);
            name = r.name; delete acl.roles[rid];
          });
          await audit(me, 'role-delete', { ws: id, wsName: (await readWs(id)).value.name, role: name }); return json(200, { ok: true });
        }
        fail(405, 'Not allowed.');
      }
      if (sub === 'members') {
        const target = normUser(parts[3]);
        if (target && method === 'PATCH') {
          needAdmin(acc); const b = await readJson(req, 5000); const acl = acc.acl; const cur = acl.superadmin === target ? 'superadmin' : acl.members[target];
          if (!cur) fail(404, 'That person is not in this workspace.');
          if (target === me.username && !me.isOwner) fail(403, 'You cannot change your own role.');
          const next = String(b.role || ''); if (next !== 'admin' && !acl.roles[next]) fail(400, 'Choose a role.');
          const why = roleChangeProblem(acc, cur, next); if (why) fail(403, why);
          if (cur === next) return json(200, { ok: true });
          await addMember(id, target, next); await store.del(openKey(id, target)); await store.del(`chgmeta/${id}/${target}`);
          await audit(me, 'member-role', { ws: id, wsName: (await readWs(id)).value.name, target, role: roleLabel(acl, next) }); return json(200, { ok: true });
        }
        if (target && method === 'DELETE') {
          needAdmin(acc); const acl = acc.acl; const cur = acl.superadmin === target ? 'superadmin' : acl.members[target];
          if (!cur) fail(404, 'That person is not in this workspace.');
          if (cur === 'superadmin') fail(403, 'The superadmin cannot be removed. Hand the workspace over first.');
          if (target === me.username) fail(403, 'Use "Leave this workspace" instead.');
          if (cur === 'admin' && acc.level === 'admin') fail(403, 'Only the superadmin can remove an admin.');
          await dropMember(id, target); await audit(me, 'member-remove', { ws: id, wsName: (await readWs(id)).value.name, target }); return json(200, { ok: true });
        }
        fail(405, 'Not allowed.');
      }
      if (sub === 'leave' && method === 'POST') {
        if (acc.level === 'owner' || acc.level === 'superadmin') fail(400, acc.level === 'owner' ? 'The owner does not belong to workspaces; nothing to leave.' : 'Hand the workspace to someone else first, or delete it.');
        await dropMember(id, me.username); await audit(me, 'member-leave', { ws: id, wsName: (await readWs(id)).value.name }); return json(200, { ok: true });
      }
      if (sub === 'transfer' && method === 'POST') {
        if (!canAppoint(acc)) fail(403, 'Only the superadmin or the owner can hand the workspace over.');
        const b = await readJson(req, 5000); const to = normUser(b.to); const acl = acc.acl;
        if (!to || !acl.members[to]) fail(400, 'Choose someone who already has access to this workspace.');
        const old = acl.superadmin; const dest = await getUser(to); if (!dest || dest.disabled) fail(400, 'That account cannot take over.');
        await mutateAcl(id, a => { delete a.members[to]; a.members[old] = 'admin'; a.superadmin = to; });
        await store.put(memKey(to, id), { role: 'superadmin', at: iso(now()) }); await store.put(memKey(old, id), { role: 'admin', at: iso(now()) });
        await audit(me, 'ws-transfer', { ws: id, wsName: (await readWs(id)).value.name, target: to, from: old }); return json(200, { ok: true });
      }
      if (sub === 'invites') {
        needAdmin(acc);
        if (!parts[3] && method === 'POST') {
          const b = await readJson(req, 5000); const email = normEmail(b.email); if (!validEmail(email)) fail(400, 'Enter a valid email address.');
          const acl = acc.acl; const wsName = (await readWs(id)).value.name; const kind = String(b.role || '');
          const isLink = kind === 'link';
          if (!isLink && kind !== 'admin' && !acl.roles[kind]) fail(400, 'Choose a role.');
          if (kind === 'admin' && !canAppoint(acc)) fail(403, 'Only the superadmin can invite someone as an admin.');
          if (!me.isOwner) { const w = await hit(`rl/inv/${me.username}`, 40, 24 * 3600_000); if (w) fail(429, 'You have sent many invitations today. Try again later.'); }
          const link = base => `${siteUrl(req)}/${base}`;
          if (isLink) {
            const token = randomId(24), lid = randomId(5).toLowerCase().replace(/[^a-z0-9]/g, 'x');
            const rec = { id: lid, ws: id, email, by: me.username, at: iso(now()), exp: now() + LINK_MS, hash: sha256hex(token) };
            await store.put('vl/' + rec.hash, rec); await store.put(`vli/${id}/${lid}`, rec);
            const sent = await deliver(email, 'viewlink', { by: me.displayName, ws: wsName, link: link('#view=' + token) });
            await audit(me, 'invite-link', { ws: id, wsName, target: email }); return json(200, { ok: true, status: 'link', manual: !sent.sent, link: sent.sent ? undefined : link('#view=' + token) });
          }
          const existing = await userByEmail(email);
          if (existing && existing.pw && existing.emailVerified) {
            if (existing.username === acl.superadmin || acl.members[existing.username]) fail(409, 'That person already has access to this workspace.');
            await addMember(id, existing.username, kind);
            const sent = await deliver(email, 'added', { by: me.displayName, ws: wsName, role: roleLabel(acl, kind), link: siteUrl(req) });
            await audit(me, 'member-add', { ws: id, wsName, target: existing.username, role: roleLabel(acl, kind) }); return json(200, { ok: true, status: 'added', manual: !sent.sent });
          }
          for (const k of await store.list(`invem/${emailKey(email)}/`)) { const ref = (await store.get(k))?.value; const old = ref && (await store.get('inv/' + ref.id))?.value; if (old && old.ws === id) { await store.del('inv/' + old.id); await store.del(k); await store.del(`invws/${id}/${old.id}`); } }
          const token = randomId(24), iid = randomId(5).toLowerCase().replace(/[^a-z0-9]/g, 'x');
          const rec = { id: iid, ws: id, email, role: kind, by: me.username, byName: me.displayName, at: iso(now()), exp: now() + INVITE_MS, hash: sha256hex(token) };
          await store.put('inv/' + iid, rec); await store.put(`invem/${emailKey(email)}/${iid}`, { id: iid }); await store.put(`invws/${id}/${iid}`, { id: iid, ek: emailKey(email) });
          const full = `${iid}.${token}`; const lk = link('#invite=' + full);
          const sent = await deliver(email, 'invite', { by: me.displayName, ws: wsName, role: roleLabel(acl, kind), link: lk });
          await audit(me, 'invite', { ws: id, wsName, target: email, role: roleLabel(acl, kind) }); return json(200, { ok: true, status: 'invited', manual: !sent.sent, link: sent.sent ? undefined : lk });
        }
        if (parts[3] && method === 'DELETE') {
          const iid = parts[3]; const inv = (await store.get('inv/' + iid))?.value;
          if (inv && inv.ws === id) { await store.del('inv/' + iid); await store.del(`invem/${emailKey(inv.email)}/${iid}`); await store.del(`invws/${id}/${iid}`); await audit(me, 'invite-revoke', { ws: id, target: inv.email }); return json(200, { ok: true }); }
          const l = (await store.get(`vli/${id}/${iid}`))?.value;
          if (l) { await store.del('vl/' + l.hash); await store.del(`vli/${id}/${iid}`); await audit(me, 'link-revoke', { ws: id, target: l.email }); return json(200, { ok: true }); }
          fail(404, 'No such invitation.');
        }
        fail(405, 'Not allowed.');
      }
    }
    fail(404, 'Not found.');
  }

  /* invitation / link tokens: "<id>.<secret>" and "<secret>"; only a hash of the secret is stored */
  async function invitePeek(token) {
    const s = String(token || ''); const i = s.indexOf('.'); if (i < 1) return null;
    const rec = (await store.get('inv/' + s.slice(0, i)))?.value; if (!rec || rec.exp < now() || !safeEqual(rec.hash, sha256hex(s.slice(i + 1)))) return null;
    return rec;
  }
  async function linkPeek(token) {
    const s = String(token || ''); if (s.length < 20 || s.length > 80) return null;
    const rec = (await store.get('vl/' + sha256hex(s)))?.value; if (!rec || rec.exp < now()) return null;
    return (await store.get(aclKey(rec.ws))) ? rec : null;
  }

  /* ---------------- the owner's pages ---------------- */
  async function ownerRoutes(req, me, parts, method) {
    needOwner(me); const sub = parts[1] || '', url = new URL(req.url);
    const ownersLeft = async (except) => (await allUsers()).filter(u => u.isOwner && !u.disabled && u.username !== except).length;
    if (sub === 'overview' && method === 'GET') {
      const users = await allUsers(); const st = await getSettings();
      return json(200, { ok: true, accounts: users.filter(u => u.pw).length, pending: users.filter(u => !u.pw).length, workspaces: (await store.list('wsmeta/')).length, outbox: (await store.list('outbox/')).length,
        mail: mailer ? { kind: mailer.kind, from: mailer.from } : null, settings: st, siteUrl: siteUrl(req) });
    }
    if (sub === 'settings' && method === 'PUT') {
      const b = await readJson(req, 2000); const cur = await getSettings();
      const next = { signup: ['invite', 'closed'].includes(b.signup) ? b.signup : cur.signup, maxWorkspaces: Number.isInteger(b.maxWorkspaces) && b.maxWorkspaces >= 1 && b.maxWorkspaces <= 100 ? b.maxWorkspaces : cur.maxWorkspaces };
      await store.put('meta/settings', next); await audit(me, 'settings', { detail: `sign-up ${next.signup}, ${next.maxWorkspaces} workspaces each` }); return json(200, { ok: true, settings: next });
    }
    if (sub === 'accounts') {
      if (!parts[2] && method === 'GET') {
        const users = await allUsers(); const out = [];
        for (const u of users) {
          if (!u.pw && now() - new Date(u.createdAt).getTime() > 7 * 24 * 3600_000) { await store.del(userKey(u.username)); if (u.email) await store.del('emailidx/' + emailKey(u.email)); continue; }
          const mem = (await store.list(`mem/${u.username}/`)).length;
          out.push({ ...pubUser(u), pending: !u.pw, disabled: !!u.disabled, twofa: methodsOf(u).length > 0, methods: methodsOf(u), workspaces: mem, legacyRole: u.legacyRole || '' });
        }
        return json(200, { accounts: out.sort((a, b) => (b.isOwner - a.isOwner) || a.username.localeCompare(b.username)) });
      }
      if (!parts[2] && method === 'POST') {
        const b = await readJson(req, 5000); const email = normEmail(b.email); if (!validEmail(email)) fail(400, 'Enter a valid email address.');
        if (await userByEmail(email)) fail(409, 'That address already has an account.');
        const p = pwProblem(b.password, email.split('@')[0]); if (p) fail(400, p);
        const acct = await createAccount({ email, displayName: b.displayName || email.split('@')[0], createdBy: me.username, extra: { isOwner: b.isOwner === true } });
        if (!(await claimEmail(acct, email))) { await store.del(userKey(acct.username)); fail(409, 'That address already has an account.'); }
        const nu = { ...acct, pw: await hashPassword(b.password), emailVerified: true, mustChange: true }; await putUser(nu); await attachInvites(nu);
        await audit(me, 'user-create', { target: nu.username }); return json(200, { ok: true, user: pubUser(nu) });
      }
      const name = normUser(parts[2]); const t = name ? await getUser(name) : null; if (!t) fail(404, 'No such account.');
      if (method === 'PATCH') {
        const b = await readJson(req, 5000); const nu = { ...t }; const did = []; const self = t.username === me.username;
        if (b.disabled !== undefined && !!b.disabled !== !!t.disabled) { if (self) fail(403, 'You cannot disable yourself.'); if (b.disabled && t.isOwner && await ownersLeft(t.username) < 1) fail(409, 'There must always be one active owner.'); nu.disabled = !!b.disabled; nu.tv = (nu.tv || 0) + 1; did.push(b.disabled ? 'disabled' : 'enabled'); }
        if (b.isOwner !== undefined && !!b.isOwner !== !!t.isOwner) { if (self) fail(403, 'You cannot change your own owner status.'); if (!b.isOwner && await ownersLeft(t.username) < 1) fail(409, 'There must always be one active owner.'); nu.isOwner = !!b.isOwner; did.push(b.isOwner ? 'made owner' : 'owner removed'); }
        if (b.displayName !== undefined) { nu.displayName = cleanName(b.displayName, 60) || nu.username; did.push('name'); }
        if (b.password !== undefined) { const p = pwProblem(b.password, nu.username); if (p) fail(400, p); nu.pw = await hashPassword(b.password); nu.mustChange = true; nu.tv = (nu.tv || 0) + 1; did.push('password reset'); }
        if (b.reset2fa) { delete nu.totp; delete nu.rc; delete nu.pk; nu.tv = (nu.tv || 0) + 1; did.push('2FA reset'); }
        await putUser(nu); await audit(me, 'user-update', { target: name, changes: did }); return json(200, { ok: true, user: pubUser(nu) });
      }
      if (method === 'DELETE') {
        if (t.username === me.username) fail(403, 'You cannot delete yourself.');
        if (t.isOwner && !t.disabled && await ownersLeft(t.username) < 1) fail(409, 'There must always be one active owner.');
        let moved = 0;
        for (const k of await store.list(`mem/${t.username}/`)) {
          const wid = k.split('/')[2]; const acl = await aclOf(wid);
          if (acl && acl.superadmin === t.username) { await mutateAcl(wid, a => { a.superadmin = me.username; delete a.members[me.username]; }); await store.put(memKey(me.username, wid), { role: 'superadmin', at: iso(now()) }); moved++; }
          else if (acl) await mutateAcl(wid, a => { delete a.members[t.username]; });
          await store.del(k); await store.del(openKey(wid, t.username)); await store.del(`chgmeta/${wid}/${t.username}`); await store.del(ebKey(wid, t.username));
        }
        await store.del(userKey(t.username)); if (t.email) await store.del('emailidx/' + emailKey(t.email));
        await audit(me, 'user-delete', { target: name, workspacesTakenOver: moved }); return json(200, { ok: true, workspacesTakenOver: moved });
      }
      fail(405, 'Not allowed.');
    }
    if (sub === 'workspaces' && method === 'GET') {
      const out = [];
      for (const k of await store.list('wsmeta/')) { const r = await store.get(k); if (!r) continue; const acl = (await store.get(aclKey(r.value.id)))?.value; const { history, burst, lastSnapAt, ...m } = r.value; out.push({ ...m, superadmin: acl ? acl.superadmin : '', members: acl ? Object.keys(acl.members).length : 0, openRequests: (await store.list(`chg/${r.value.id}/open-`)).length }); }
      return json(200, { workspaces: out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) });
    }
    if (sub === 'outbox') {
      if (!parts[2] && method === 'GET') { const out = []; for (const k of (await store.list('outbox/')).reverse()) { const r = await store.get(k); if (r) out.push({ id: k.slice(7), ...r.value }); } return json(200, { messages: out }); }
      if (parts[2] && method === 'DELETE') { await store.del('outbox/' + parts[2]); return json(200, { ok: true }); }
      if (!parts[2] && method === 'DELETE') { for (const k of await store.list('outbox/')) await store.del(k); return json(200, { ok: true }); }
    }
    if (sub === 'testmail' && method === 'POST') {
      const b = await readJson(req, 2000); const to = normEmail(b.to || me.email); if (!validEmail(to)) fail(400, 'Enter a valid email address.');
      if (!mailer) return json(200, { ok: false, error: 'No mail service is configured. Set RESEND_API_KEY (or BREVO_API_KEY) in Netlify and redeploy.' });
      const r = await mailer.send({ to, subject: 'Orbweave test message', text: 'If you can read this, Orbweave can send email.' });
      return json(200, { ok: r.sent, error: r.error });
    }
    if (sub === 'audit' && method === 'GET') {
      const limit = Math.min(300, Math.max(10, +url.searchParams.get('limit') || 150));
      const months = [monthOf(now())]; const d = new Date(now()); d.setUTCMonth(d.getUTCMonth() - 1); months.push(d.toISOString().slice(0, 7));
      let keys = []; for (const m of months) keys = keys.concat(await store.list(`audit/${m}/`));
      keys = keys.sort().slice(-limit).reverse(); const out = [];
      for (const k of keys) { const r = await store.get(k); if (r) out.push(r.value); }
      return json(200, { events: out });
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
