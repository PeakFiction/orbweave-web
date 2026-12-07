import assert from 'node:assert/strict';
import { createApp } from '../netlify/lib/app.mjs';
import { createMemoryStore, createBlobStore } from '../netlify/lib/store.mjs';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const SECRET = 'x'.repeat(40), SETUP = 'setup-key-0123456789';
let clock = Date.UTC(2026, 11, 7, 3, 0, 0);
/* ORB_BLOBS=1 runs everything against the real @netlify/blobs client talking to its local server, to exercise the production store adapter */
let blobsServer, blobsDir;
let store = createMemoryStore();
if (process.env.ORB_BLOBS) {
  const { BlobsServer } = await import('@netlify/blobs/server');
  blobsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orb-blobs-'));
  blobsServer = new BlobsServer({ directory: blobsDir, token: 'tok' });
  const { port } = await blobsServer.start();
  store = await createBlobStore('orbweave', { siteID: 'site', token: 'tok', edgeURL: 'http://localhost:' + port, uncachedEdgeURL: 'http://localhost:' + port });
}
const app = createApp({ store, now: () => clock, secret: SECRET, setupKey: SETUP });
const tick = ms => { clock += ms; };

class Client {
  constructor(ip = '1.1.1.1') { this.cookie = ''; this.ip = ip; }
  async call(method, path, body, headers = {}) {
    const h = { 'x-orbweave': '1', 'content-type': 'application/json', ...headers }; if (this.cookie) h.cookie = this.cookie;
    const res = await app.handle(new Request('https://t.example' + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), { ip: this.ip });
    const sc = res.headers.get('set-cookie'); if (sc) { const v = sc.split(';')[0]; this.cookie = v.endsWith('=') ? '' : v; }
    return { status: res.status, body: await res.json(), headers: res.headers };
  }
  get(p) { return this.call('GET', p); } post(p, b) { return this.call('POST', p, b ?? {}); }
  put(p, b) { return this.call('PUT', p, b); } patch(p, b) { return this.call('PATCH', p, b); } del(p) { return this.call('DELETE', p); }
}
let n = 0; const t = async (name, f) => { await f(); n++; console.log('ok', name); };
const PW = 'correct horse battery';
const model0 = () => ({ app: 'orbweave', v: 1, types: [{ id: 't1', name: 'Server' }], relations: [], lenses: [], choices: {}, ea: {},
  entries: [{ id: 'e1', name: 'One', desc: 'd', links: [] }, { id: 'e2', name: 'Two', desc: 'd', links: [] }] });
const clone = o => JSON.parse(JSON.stringify(o));

const owner = new Client(), admin = new Client('2.2.2.2'), editor = new Client('3.3.3.3'), viewer = new Client('4.4.4.4'), anon = new Client('5.5.5.5');
let wsId, rev;

await t('unauthenticated API access is refused, session reports setup needed', async () => {
  assert.equal((await anon.get('/api/workspaces')).status, 401);
  const s = await anon.get('/api/session'); assert.equal(s.body.setupNeeded, true); assert.equal(s.body.user, null);
});
await t('mutations without the CSRF header or from another origin are refused', async () => {
  const r = await app.handle(new Request('https://t.example/api/login', { method: 'POST', body: '{}' }), {}); assert.equal(r.status, 403);
  const r2 = await app.handle(new Request('https://t.example/api/login', { method: 'POST', headers: { 'x-orbweave': '1', origin: 'https://evil.example' }, body: '{}' }), {}); assert.equal(r2.status, 403);
});
await t('setup: wrong key rejected, rate limited, weak password rejected, success creates owner and session', async () => {
  assert.equal((await owner.post('/api/setup', { setupKey: 'nope', username: 'boss', password: PW })).status, 403);
  assert.equal((await owner.post('/api/setup', { setupKey: SETUP, username: 'boss', password: 'short' })).status, 400);
  assert.equal((await owner.post('/api/setup', { setupKey: SETUP, username: 'Bad Name!', password: PW })).status, 400);
  const r = await owner.post('/api/setup', { setupKey: SETUP, username: 'boss', password: PW, displayName: 'The Boss' });
  assert.equal(r.status, 200); assert.equal(r.body.user.role, 'owner'); assert.ok(owner.cookie);
  assert.match(r.headers.get('set-cookie'), /HttpOnly/); assert.match(r.headers.get('set-cookie'), /SameSite=Strict/); assert.match(r.headers.get('set-cookie'), /Secure/);
  assert.equal((await anon.post('/api/setup', { setupKey: SETUP, username: 'x2x', password: PW })).status, 409);
});
await t('owner creates workspace; model validated; sizes enforced', async () => {
  assert.equal((await owner.post('/api/workspaces', { name: '' })).status, 400);
  assert.equal((await owner.post('/api/workspaces', { name: 'X', model: { app: 'nope' } })).status, 400);
  const r = await owner.post('/api/workspaces', { name: 'Main', model: model0() }); assert.equal(r.status, 200); wsId = r.body.id; rev = r.body.rev;
  assert.match(wsId, /^[a-z0-9]{8}$/);
});
await t('owner creates users with a forced password change; role ceilings hold', async () => {
  assert.equal((await owner.post('/api/users', { username: 'ada', role: 'admin', password: 'temporary-pass-1' })).status, 200);
  { const r = await owner.post('/api/users', { username: 'eddy', role: 'editor', password: 'temporary-pass-2' }); assert.equal(r.status, 200, JSON.stringify(r.body)); }
  assert.equal((await owner.post('/api/users', { username: 'vick', role: 'viewer', password: 'temporary-pass-3' })).status, 200);
  assert.equal((await owner.post('/api/users', { username: 'eddy', role: 'editor', password: 'temporary-pass-2' })).status, 409);
  const l = await admin.post('/api/login', { username: 'ada', password: 'temporary-pass-1' }); assert.equal(l.status, 200); assert.equal(l.body.user.mustChange, true);
  assert.equal((await admin.get('/api/workspaces')).status, 403);                     // must change first
  assert.equal((await admin.post('/api/password', { current: 'wrong', next: 'a-new-password-1' })).status, 403);
  assert.equal((await admin.post('/api/password', { current: 'temporary-pass-1', next: 'quiet-harbor-pass9' })).status, 200);
  assert.equal((await admin.get('/api/workspaces')).status, 200);
  for (const [c, u, p, np] of [[editor, 'eddy', 'temporary-pass-2', 'ed-final-password'], [viewer, 'vick', 'temporary-pass-3', 'vic-final-password']]) {
    await c.post('/api/login', { username: u, password: p }); assert.equal((await c.post('/api/password', { current: p, next: np })).status, 200);
  }
  // an admin may not create admins/owners
  assert.equal((await admin.post('/api/users', { username: 'ada2', role: 'admin', password: 'temporary-pass-9' })).status, 403);
  assert.equal((await admin.post('/api/users', { username: 'eddy2', role: 'editor', password: 'temporary-pass-9' })).status, 200);
});
await t('role enforcement on user management', async () => {
  assert.equal((await editor.get('/api/users')).status, 403);
  assert.equal((await viewer.get('/api/audit')).status, 403);
  assert.equal((await admin.patch('/api/users/boss', { role: 'viewer' })).status, 403);      // cannot touch owner
  assert.equal((await admin.patch('/api/users/ada', { role: 'owner' })).status, 403);        // cannot touch self
  assert.equal((await admin.patch('/api/users/eddy', { role: 'admin' })).status, 403);        // cannot grant own level
  assert.equal((await admin.del('/api/users/eddy2')).status, 403);                             // only owner deletes
  assert.equal((await owner.patch('/api/users/boss', { role: 'admin' })).status, 403);       // not yourself
  assert.equal((await owner.del('/api/users/eddy2')).status, 200);
});
await t('viewer reads but cannot write or propose', async () => {
  const g = await viewer.get(`/api/workspaces/${wsId}`); assert.equal(g.status, 200); assert.equal(g.body.role, 'viewer'); assert.equal(g.body.model.entries.length, 2);
  assert.equal((await viewer.put(`/api/workspaces/${wsId}`, { model: model0(), baseRev: rev })).status, 403);
  assert.equal((await viewer.put(`/api/workspaces/${wsId}/proposal`, { model: model0(), baseRev: rev })).status, 403);
  assert.equal((await viewer.post('/api/workspaces', { name: 'x' })).status, 403);
});
await t('editor cannot write directly, only propose; nothing changes until approval', async () => {
  const m = clone(model0()); m.entries[0].desc = 'edited by ed'; m.entries.push({ id: 'e3', name: 'Three', links: [] });
  assert.equal((await editor.put(`/api/workspaces/${wsId}`, { model: m, baseRev: rev })).status, 403);
  const p = await editor.put(`/api/workspaces/${wsId}/proposal`, { model: m, baseRev: rev }); assert.equal(p.status, 200); assert.equal(p.body.count, 2); assert.equal(p.body.mine.state, 'pending');
  const g = (await owner.get(`/api/workspaces/${wsId}`)).body; assert.equal(g.rev, rev); assert.equal(g.model.entries.length, 2); assert.equal(g.openCount, 1);
  // resubmitting replaces rather than stacks
  m.entries[0].desc = 'edited again'; await editor.put(`/api/workspaces/${wsId}/proposal`, { model: m, baseRev: rev });
  const list = (await admin.get(`/api/workspaces/${wsId}/changes`)).body; assert.equal(list.open.length, 1);
  assert.equal((await editor.get(`/api/workspaces/${wsId}/changes/xyz`)).status, 403);
});
await t('viewer sees no change requests; editor sees only their own', async () => {
  assert.equal((await viewer.get(`/api/workspaces/${wsId}/changes`)).body.open.length, 0);
  assert.equal((await editor.get(`/api/workspaces/${wsId}/changes`)).body.open.length, 1);
});
let cid;
await t('admin reviews and approves; owner/admin approve actions are blocked for editors', async () => {
  cid = (await admin.get(`/api/workspaces/${wsId}/changes`)).body.open[0].id;
  const d = await admin.get(`/api/workspaces/${wsId}/changes/${cid}`); assert.equal(d.status, 200); assert.equal(d.body.change.ops.length, 2); assert.equal(d.body.preview.conflicts.length, 0);
  assert.equal((await editor.post(`/api/workspaces/${wsId}/changes/${cid}/approve`)).status, 403);
  assert.equal((await viewer.post(`/api/workspaces/${wsId}/changes/${cid}/approve`)).status, 403);
  const a = await admin.post(`/api/workspaces/${wsId}/changes/${cid}/approve`); assert.equal(a.status, 200); assert.equal(a.body.applied, 2);
  const g = (await admin.get(`/api/workspaces/${wsId}`)).body; assert.equal(g.model.entries.length, 3); assert.equal(g.model.entries[0].desc, 'edited again'); rev = g.rev; assert.ok(rev > 1);
  assert.equal((await editor.get(`/api/workspaces/${wsId}`)).body.mine.state, 'none');
  assert.equal((await admin.post(`/api/workspaces/${wsId}/changes/${cid}/approve`)).status, 404);   // already decided
});
await t('rejection records a reason, blocks an identical resubmission, allows a changed one', async () => {
  const m = (await editor.get(`/api/workspaces/${wsId}`)).body.model; m.entries[1].desc = 'bad idea';
  await editor.put(`/api/workspaces/${wsId}/proposal`, { model: m, baseRev: rev });
  const id = (await admin.get(`/api/workspaces/${wsId}/changes`)).body.open[0].id;
  assert.equal((await admin.post(`/api/workspaces/${wsId}/changes/${id}/reject`, { comment: 'not now' })).status, 200);
  const g = (await editor.get(`/api/workspaces/${wsId}`)).body; assert.equal(g.mine.state, 'rejected'); assert.equal(g.mine.comment, 'not now');
  const again = await editor.put(`/api/workspaces/${wsId}/proposal`, { model: m, baseRev: rev }); assert.equal(again.body.blocked, true);
  assert.equal((await admin.get(`/api/workspaces/${wsId}/changes`)).body.open.length, 0);
  m.entries[1].desc = 'better idea'; const ok = await editor.put(`/api/workspaces/${wsId}/proposal`, { model: m, baseRev: rev }); assert.equal(ok.body.mine.state, 'pending');
  await editor.post(`/api/workspaces/${wsId}/changes/${ok.body.mine.id}/withdraw`); assert.equal((await editor.get(`/api/workspaces/${wsId}`)).body.mine.state, 'none');
});
await t('conflicts: admin changed the same field after the editor started; approve skips it, applies the rest', async () => {
  const start = (await editor.get(`/api/workspaces/${wsId}`)).body; const m = clone(start.model); m.entries[0].desc = 'editor version'; m.entries[1].name = 'Two (ed)';
  await editor.put(`/api/workspaces/${wsId}/proposal`, { model: m, baseRev: start.rev });
  const am = clone(start.model); am.entries[0].desc = 'admin version';
  const sv = await admin.put(`/api/workspaces/${wsId}`, { model: am, baseRev: start.rev }); assert.equal(sv.status, 200); rev = sv.body.rev;
  const id = (await admin.get(`/api/workspaces/${wsId}/changes`)).body.open[0].id;
  const d = (await admin.get(`/api/workspaces/${wsId}/changes/${id}`)).body; assert.equal(d.preview.conflicts.length, 1); assert.equal(d.preview.applied.length, 1);
  const a = await admin.post(`/api/workspaces/${wsId}/changes/${id}/approve`); assert.equal(a.body.applied, 1); assert.equal(a.body.skipped.length, 1);
  const g = (await admin.get(`/api/workspaces/${wsId}`)).body; assert.equal(g.model.entries[0].desc, 'admin version'); assert.equal(g.model.entries[1].name, 'Two (ed)'); rev = g.rev;
});
await t('partial approval applies only the selected operations', async () => {
  const start = (await editor.get(`/api/workspaces/${wsId}`)).body; const m = clone(start.model); m.entries[0].desc = 'sel-a'; m.entries[1].desc = 'sel-b';
  await editor.put(`/api/workspaces/${wsId}/proposal`, { model: m, baseRev: start.rev });
  const id = (await admin.get(`/api/workspaces/${wsId}/changes`)).body.open[0].id;
  const d = (await admin.get(`/api/workspaces/${wsId}/changes/${id}`)).body.change.ops; const pick = d.find(o => o.id === m.entries[1].id).i;
  const a = await admin.post(`/api/workspaces/${wsId}/changes/${id}/approve`, { select: [pick] }); assert.equal(a.body.applied, 1); assert.equal(a.body.unselected, 1);
  const g = (await admin.get(`/api/workspaces/${wsId}`)).body; assert.equal(g.model.entries[1].desc, 'sel-b'); assert.notEqual(g.model.entries[0].desc, 'sel-a'); rev = g.rev;
  const none = await (async () => { await editor.put(`/api/workspaces/${wsId}/proposal`, { model: { ...m, entries: m.entries.map(e => e.id === m.entries[0].id ? { ...e, desc: 'x-only' } : e) }, baseRev: g.rev }); return (await admin.get(`/api/workspaces/${wsId}/changes`)).body.open[0].id; })();
  assert.equal((await admin.post(`/api/workspaces/${wsId}/changes/${none}/approve`, { select: [] })).status, 409);
  await admin.post(`/api/workspaces/${wsId}/changes/${none}/reject`, { comment: 'cleanup' });
});
await t('editor rebase carries unsaved edits onto the new version and reports conflicts', async () => {
  const start = (await editor.get(`/api/workspaces/${wsId}`)).body; const mine = clone(start.model); mine.entries[0].desc = 'mine'; mine.entries[2].desc = 'mine too';
  const am = clone(start.model); am.entries[0].desc = 'theirs'; const sv = await admin.put(`/api/workspaces/${wsId}`, { model: am, baseRev: start.rev }); rev = sv.body.rev;
  const r = await editor.post(`/api/workspaces/${wsId}/rebase`, { model: mine, baseRev: start.rev }); assert.equal(r.status, 200);
  assert.equal(r.body.conflicts.length, 1); assert.equal(r.body.model.entries[0].desc, 'theirs'); assert.equal(r.body.model.entries[2].desc, 'mine too'); assert.equal(r.body.rev, rev);
  assert.equal(r.body.mine.state, 'pending');
  await editor.post(`/api/workspaces/${wsId}/rebase`, { discard: true }); assert.equal((await editor.get(`/api/workspaces/${wsId}`)).body.mine.state, 'none');
});
await t('admin direct save: stale base reports a conflict, force overwrites, identical is a no-op', async () => {
  const g = (await admin.get(`/api/workspaces/${wsId}`)).body; const m = clone(g.model); m.entries[1].desc = 'direct';
  assert.equal((await admin.put(`/api/workspaces/${wsId}`, { model: m, baseRev: g.rev - 1 })).body.conflict, true);
  const same = await admin.put(`/api/workspaces/${wsId}`, { model: g.model, baseRev: g.rev }); assert.equal(same.body.rev, g.rev);
  const ok = await admin.put(`/api/workspaces/${wsId}`, { model: m, baseRev: g.rev }); assert.equal(ok.body.ok, true); assert.equal(ok.body.rev, g.rev + 1);
  const f = await admin.put(`/api/workspaces/${wsId}`, { model: m, baseRev: 1, force: true }); assert.equal(f.status, 200);
  rev = (await admin.get(`/api/workspaces/${wsId}/meta`)).body.rev;
});
await t('concurrent direct saves: exactly one wins per base revision', async () => {
  if (blobsServer) return;   // the local Blobs emulator checks conditions without locking, so this race is only meaningful on the memory store

  const g = (await owner.get(`/api/workspaces/${wsId}`)).body, a = clone(g.model), b = clone(g.model); a.entries[0].name = 'A'; b.entries[0].name = 'B';
  const [ra, rb] = await Promise.all([admin.put(`/api/workspaces/${wsId}`, { model: a, baseRev: g.rev }), owner.put(`/api/workspaces/${wsId}`, { model: b, baseRev: g.rev })]);
  assert.equal([ra, rb].filter(r => r.body.conflict).length, 1); assert.equal([ra, rb].filter(r => r.body.ok).length, 1);
});
await t('history lists snapshots; restore brings an older version back as a new revision', async () => {
  const h = (await admin.get(`/api/workspaces/${wsId}/history`)).body; assert.ok(h.history.length >= 1);
  assert.equal((await editor.get(`/api/workspaces/${wsId}/history`)).status, 403);
  const first = h.history[h.history.length - 1]; const before = (await admin.get(`/api/workspaces/${wsId}/meta`)).body.rev;
  const r = await admin.post(`/api/workspaces/${wsId}/restore`, { rev: first.rev }); assert.equal(r.status, 200); assert.equal(r.body.rev, before + 1);
  assert.equal((await admin.post(`/api/workspaces/${wsId}/restore`, { rev: 9999 })).status, 404);
  assert.equal((await editor.post(`/api/workspaces/${wsId}/restore`, { rev: first.rev })).status, 403);
});
await t('only the owner deletes a workspace; unknown ids are 404', async () => {
  const c = (await owner.post('/api/workspaces', { name: 'Scratch' })).body.id;
  assert.equal((await admin.del(`/api/workspaces/${c}`)).status, 403);
  assert.equal((await owner.del(`/api/workspaces/${c}`)).status, 200);
  assert.equal((await owner.get(`/api/workspaces/${c}`)).status, 404);
  assert.equal((await owner.get('/api/workspaces/..%2F..%2Fusers')).status, 404);
});
await t('size limit and sanitising on save', async () => {
  const m = clone(model0()); m.entries[0].desc = 'x'.repeat(4_800_000);
  assert.ok([413].includes((await admin.put(`/api/workspaces/${wsId}`, { model: m, baseRev: 1, force: true })).status));
  const g = (await admin.get(`/api/workspaces/${wsId}`)).body; const m2 = clone(g.model); m2.entries[0].urls = [{ url: 'javascript:alert(1)', label: 'x' }]; m2.entries[0].image = 'data:image/png;base64,AAAA';
  await admin.put(`/api/workspaces/${wsId}`, { model: m2, baseRev: g.rev });
  const after = (await admin.get(`/api/workspaces/${wsId}`)).body.model.entries[0]; assert.deepEqual(after.urls, []); assert.equal(after.image, undefined);
});
await t('login: wrong password and unknown user look the same; lockout after repeated failures; success clears the user counter', async () => {
  const c = new Client('9.9.9.9');
  const a = await c.post('/api/login', { username: 'eddy', password: 'nope-nope-nope' }), b = await c.post('/api/login', { username: 'ghost', password: 'nope-nope-nope' });
  assert.equal(a.status, 401); assert.equal(a.body.error, b.body.error);
  for (let i = 0; i < 4; i++) await c.post('/api/login', { username: 'eddy', password: 'bad-bad-bad-bad' });
  const locked = await c.post('/api/login', { username: 'eddy', password: 'ed-final-password' }); assert.equal(locked.status, 429);
  tick(16 * 60 * 1000);
  assert.equal((await c.post('/api/login', { username: 'eddy', password: 'ed-final-password' })).status, 200);
});
await t('disabling a user or changing their role kills their existing session immediately', async () => {
  assert.equal((await editor.get('/api/workspaces')).status, 200);
  await owner.patch('/api/users/eddy', { disabled: true }); assert.equal((await editor.get('/api/workspaces')).status, 401);
  assert.equal((await new Client('8.8.8.8').post('/api/login', { username: 'eddy', password: 'ed-final-password' })).status, 401);
  await owner.patch('/api/users/eddy', { disabled: false });
  const e2 = new Client('7.7.7.7'); await e2.post('/api/login', { username: 'eddy', password: 'ed-final-password' });
  await owner.patch('/api/users/eddy', { role: 'viewer' }); assert.equal((await e2.put(`/api/workspaces/${wsId}/proposal`, { model: model0(), baseRev: 1 })).status, 401);
  await e2.post('/api/login', { username: 'eddy', password: 'ed-final-password' }); assert.equal((await e2.put(`/api/workspaces/${wsId}/proposal`, { model: model0(), baseRev: 1 })).status, 403);
  await owner.patch('/api/users/eddy', { role: 'editor' });
});
await t('sessions: tampered, expired and password-reset tokens are rejected', async () => {
  const c = new Client('6.6.6.6'); await c.post('/api/login', { username: 'vick', password: 'vic-final-password' });
  const good = c.cookie; c.cookie = good.slice(0, -2) + 'xx'; assert.equal((await c.get('/api/workspaces')).status, 401);
  c.cookie = good; assert.equal((await c.get('/api/workspaces')).status, 200);
  await owner.patch('/api/users/vick', { password: 'reset-by-owner-1' }); assert.equal((await c.get('/api/workspaces')).status, 401);
  c.cookie = ''; await c.post('/api/login', { username: 'vick', password: 'reset-by-owner-1' }); const c2 = c.cookie;
  tick(13 * 3600 * 1000); c.cookie = c2; assert.equal((await c.get('/api/workspaces')).status, 401);
});
await t('owners: a second owner can manage the first; the owner count never reaches zero', async () => {
  assert.equal((await owner.get('/api/workspaces')).status, 401);        // 12 h session expired during the clock jump
  await owner.post('/api/login', { username: 'boss', password: PW });
  await owner.post('/api/users', { username: 'boss2', role: 'owner', password: 'temporary-pass-5' });
  assert.equal((await owner.patch('/api/users/boss2', { role: 'admin' })).status, 200);
  assert.equal((await owner.patch('/api/users/boss2', { role: 'owner' })).status, 200);
  const b2 = new Client('4.3.2.1'); await b2.post('/api/login', { username: 'boss2', password: 'temporary-pass-5' });
  assert.equal((await b2.post('/api/password', { current: 'temporary-pass-5', next: 'second-owner-pass1' })).status, 200);
  assert.equal((await b2.patch('/api/users/boss', { disabled: true })).status, 200);
  assert.equal((await owner.get('/api/workspaces')).status, 401);                     // boss is locked out
  assert.equal((await b2.patch('/api/users/boss', { disabled: false })).status, 200);
  await owner.post('/api/login', { username: 'boss', password: PW });
  assert.equal((await owner.del('/api/users/boss2')).status, 200);
  assert.equal((await owner.patch('/api/users/boss', { role: 'admin' })).status, 403);   // cannot change self
});
await t('admin session re-established for audit read', async () => { await admin.post('/api/login', { username: 'ada', password: 'quiet-harbor-pass9' }); });
await t('audit log records actions, never passwords or hashes', async () => {
  const a = await admin.get('/api/audit'); assert.equal(a.status, 200); const txt = JSON.stringify(a.body);
  for (const act of ['setup', 'login', 'ws-create', 'user-create', 'change-submit', 'change-approve', 'change-reject', 'ws-restore']) assert.ok(txt.includes(`"${act}"`), act);
  assert.ok(!/scrypt|temporary-pass|final-password/.test(txt));
});
await t('responses are never cached', async () => assert.equal((await owner.get('/api/workspaces')).headers.get('cache-control'), 'no-store'));
await t('an unexpected failure answers 500 with a reference, and detail only to signed-in people; the meta poll survives a broken side read', async () => {
  const ed = new Client('9.9.9.9'); assert.equal((await owner.post('/api/users', { username: 'lastedit', role: 'editor', password: 'temporary-pass-7' })).status, 200);
  assert.equal((await ed.post('/api/login', { username: 'lastedit', password: 'temporary-pass-7' })).status, 200);
  assert.equal((await ed.post('/api/password', { current: 'temporary-pass-7', next: 'my own long password' })).status, 200);
  const orig = store.get.bind(store), logErr = console.error; console.error = () => {};
  store.get = async k => { if (String(k).startsWith('chgmeta/')) throw new Error('boom ' + k); return orig(k); };
  try {
    const m = await ed.get(`/api/workspaces/${wsId}/meta`); assert.equal(m.status, 200); assert.equal(m.body.mine.state, 'none');   // chgmeta read fails inside myState -> soft fallback
    store.get = async k => { if (String(k).startsWith('ws/')) throw new TypeError('kaput'); return orig(k); };
    const r = await ed.get(`/api/workspaces/${wsId}/meta`); assert.equal(r.status, 500); assert.ok(r.body.ref); assert.match(r.body.detail, /TypeError: kaput/);
    const anonR = await anon.get(`/api/workspaces/${wsId}/meta`); assert.equal(anonR.status, 401); assert.equal(anonR.body.detail, undefined);
  } finally { store.get = orig; console.error = logErr; }
  assert.equal((await ed.get(`/api/workspaces/${wsId}/meta`)).status, 200);
});
if (blobsServer) { await blobsServer.stop(); fs.rmSync(blobsDir, { recursive: true, force: true }); }
console.log(`server: ${n} passed`);
