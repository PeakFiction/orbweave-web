import assert from 'node:assert/strict';
import { createApp } from '../netlify/lib/app.mjs';
import { createMemoryStore, createBlobStore } from '../netlify/lib/store.mjs';
import { Mailbox, Client, codeAt } from './helpers.mjs';
import { Authenticator } from './authenticator.mjs';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

const SECRET = 'x'.repeat(40), SETUP = 'setup-key-0123456789';
let clock = Date.UTC(2026, 11, 7, 3, 0, 0);
const tick = ms => { clock += ms; };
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
const mail = new Mailbox();
const app = createApp({ store, now: () => clock, secret: SECRET, setupKey: SETUP, mailer: mail.mailer, twofa: true });
const mk = (ip) => new Client(app, ip);
let n = 0; const t = async (name, f) => { await f(); n++; console.log('ok', name); };
const PW = 'correct horse battery';
const model0 = () => ({ app: 'orbweave', v: 1, types: [{ id: 't1', name: 'Server' }], relations: [], lenses: [], choices: {}, ea: {},
  entries: [{ id: 'e1', name: 'One', desc: 'd', links: [] }, { id: 'e2', name: 'Two', desc: 'd', links: [] }] });
const clone = o => JSON.parse(JSON.stringify(o));

/* helpers that walk a person through the whole front door */
const secrets = new Map();
async function enroll(c, who) {
  const b = await c.post('/api/2fa/begin'); assert.equal(b.status, 200, JSON.stringify(b.body)); secrets.set(who, b.body.secret);
  assert.equal((await c.post('/api/2fa/confirm', { code: '000000' })).status, 400);
  tick(31000);
  const r = await c.post('/api/2fa/confirm', { code: codeAt(b.body.secret, clock) }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.recovery.length, 8);
  return r.body;
}
async function signIn(c, who, id, pw) {
  const l = await c.post('/api/login', { id, password: pw }); assert.equal(l.status, 200, JSON.stringify(l.body));
  if (l.body.stage === 'enroll') return enroll(c, who);
  tick(31000);
  const r = await c.post('/api/login/2fa', { code: codeAt(secrets.get(who), clock) }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body;
}
async function register(c, who, email, name, pw) {          // the owner creates the account with a temporary password; the person enrols a second step and chooses their own password
  const tmp = 'temporary ' + Math.random().toString(36).slice(2, 12) + 'Qz9';
  const cr = await owner.post('/api/owner/accounts', { email, displayName: name, password: tmp }); assert.equal(cr.status, 200, JSON.stringify(cr.body));
  const l = await c.post('/api/login', { id: email, password: tmp }); assert.equal(l.body.stage, 'enroll'); await enroll(c, who);
  assert.equal((await c.get('/api/workspaces')).body.mustChange, true);
  const p = await c.post('/api/password', { current: tmp, next: pw }); assert.equal(p.status, 200, JSON.stringify(p.body));
  return p.body;
}

const owner = mk('2.2.2.2'), anon = mk('5.5.5.5');

await t('closed doors: no API access without signing in; CSRF header and origin are required', async () => {
  assert.equal((await anon.get('/api/workspaces')).status, 401);
  const s = await anon.get('/api/session'); assert.equal(s.body.setupNeeded, true); assert.equal(s.body.user, null); assert.equal(s.body.mail, true);
  const r = await app.handle(new Request('https://t.example/api/login', { method: 'POST', body: '{}' }), {}); assert.equal(r.status, 403);
  const r2 = await app.handle(new Request('https://t.example/api/login', { method: 'POST', headers: { 'x-orbweave': '1', origin: 'https://evil.example' }, body: '{}' }), {}); assert.equal(r2.status, 403);
});
await t('setup: wrong key, bad email, weak password are refused; the owner gets no session until 2FA is set up', async () => {
  assert.equal((await owner.post('/api/setup', { setupKey: 'nope', username: 'boss', email: 'boss@example.com', password: PW })).status, 403);
  assert.equal((await owner.post('/api/setup', { setupKey: SETUP, username: 'boss', email: 'not-an-email', password: PW })).status, 400);
  assert.equal((await owner.post('/api/setup', { setupKey: SETUP, username: 'boss', email: 'boss@example.com', password: 'short' })).status, 400);
  const r = await owner.post('/api/setup', { setupKey: SETUP, username: 'boss', email: 'Boss@Example.com', password: PW, displayName: 'The Boss' });
  assert.equal(r.status, 200); assert.equal(r.body.stage, 'enroll');
  assert.equal((await owner.get('/api/workspaces')).status, 401);                       // only the half-signed-in cookie so far
  assert.equal((await owner.get('/api/session')).body.pre.stage, 'enroll');
  assert.equal((await anon.post('/api/setup', { setupKey: SETUP, username: 'x2x', email: 'x@example.com', password: PW })).status, 409);
});
await t('2FA enrolment: wrong code refused, right code opens the session, 8 recovery codes, cookies are HttpOnly/Strict/Secure', async () => {
  const b = await owner.post('/api/2fa/begin'); secrets.set('boss', b.body.secret); assert.match(b.body.uri, /^otpauth:\/\/totp\//);
  assert.equal((await owner.post('/api/2fa/confirm', { code: '123456' })).status, 400);
  tick(31000);
  const r = await owner.post('/api/2fa/confirm', { code: codeAt(b.body.secret, clock) }); assert.equal(r.status, 200); assert.equal(r.body.user.isOwner, true); assert.equal(r.body.recovery.length, 8);
  const sc = r.headers.getSetCookie().find(x => x.startsWith('orb_session=')); assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/); assert.match(sc, /Secure/);
  assert.equal((await owner.get('/api/workspaces')).status, 200);
  owner.recovery = r.body.recovery;
});
await t('stored secrets: the authenticator secret is encrypted, passwords hashed, recovery codes hashed', async () => {
  const u = store._dump ? store._dump().get('users/boss') : (await store.get('users/boss')).value;
  const txt = JSON.stringify(u); assert.ok(!txt.includes(secrets.get('boss'))); assert.ok(!txt.includes(owner.recovery[0])); assert.ok(u.pw.h && u.pw.s && !/correct horse/.test(txt));
});

let ownerWs;
await t('the owner creates a workspace and is its superadmin; owner sees every workspace', async () => {
  const r = await owner.post('/api/workspaces', { name: 'Main', model: model0() }); assert.equal(r.status, 200); ownerWs = r.body.id;
  const g = await owner.get('/api/workspaces/' + ownerWs); assert.equal(g.body.access.level, 'owner'); assert.equal(g.body.access.admin, true);
});

await t('sign-up policy: invitation-only by default, closed on request; "open" no longer exists', async () => {
  const c = mk('9.1.1.1');
  assert.match((await c.post('/api/signup', { email: 'ann@example.com', displayName: 'Ann' })).body.error, /invitation-only/);
  assert.equal((await c.post('/api/signup', { email: 'ann@example.com', displayName: 'Ann' })).status, 403);
  assert.equal((await owner.put('/api/owner/settings', { signup: 'closed' })).body.settings.signup, 'closed');
  assert.match((await c.post('/api/signup', { email: 'ann@example.com', displayName: 'Ann' })).body.error, /switched off/);
  assert.equal((await owner.put('/api/owner/settings', { signup: 'open' })).body.settings.signup, 'closed');          // not a valid value: unchanged
  assert.equal((await owner.put('/api/owner/settings', { signup: 'invite' })).body.settings.signup, 'invite');
  assert.equal((await mk('7.7.7.7').get('/api/owner/overview')).status, 401);
});

let ann, bob, annWs;
await t('no email or SMS code anywhere: those routes are gone and nothing is mailed', async () => {
  ann = mk('10.0.0.1'); const before = mail.sent.length;
  const r = await register(ann, 'ann', 'Ann@Example.com'.toLowerCase(), 'Ann', PW); assert.equal(r.user.email, 'ann@example.com'); assert.equal(r.user.displayName, 'Ann');
  const w = await ann.get('/api/workspaces'); assert.equal(w.status, 200); assert.deepEqual(w.body.workspaces, []);
  for (const [path, body] of [['/api/verify', { email: 'ann@example.com', code: '123456', password: PW }], ['/api/verify/resend', { email: 'ann@example.com' }], ['/api/reset', { email: 'ann@example.com' }], ['/api/reset/confirm', { email: 'ann@example.com', code: '1', password: PW }], ['/api/email', { email: 'x@example.com', password: PW }], ['/api/email/verify', { code: '1' }]])
    assert.equal((await ann.post(path, body)).status, 404, path);
  assert.equal(mail.sent.length, before); assert.equal(mail.sent.filter(m => /code is/.test(m.text)).length, 0);
  assert.equal(JSON.stringify((await ann.get('/api/session')).body).includes('needEmail'), false);
  await register(mk('10.0.0.3'), 'zed', 'zed@example.com', 'Zed', PW);
});

await t('every sign-in needs the authenticator code; replayed codes, wrong codes and the half-signed-in cookie get nowhere', async () => {
  const c = mk('10.0.0.4'); const l = await c.post('/api/login', { id: 'ann@example.com', password: PW }); assert.equal(l.body.stage, 'second'); assert.deepEqual(l.body.methods, ['totp']);
  assert.equal((await c.get('/api/workspaces')).status, 401);
  assert.equal((await c.post('/api/login/2fa', { code: '000000' })).status, 401);
  tick(31000); const code = codeAt(secrets.get('ann'), clock);
  assert.equal((await c.post('/api/login/2fa', { code })).status, 200); assert.equal((await c.get('/api/workspaces')).status, 200);
  const c2 = mk('10.0.0.5'); await c2.post('/api/login', { id: 'ann', password: PW });          // the username works too
  assert.equal((await c2.post('/api/login/2fa', { code })).status, 401);                          // the same code cannot be used twice
});
await t('recovery codes sign you in once each; regenerating needs password and a live code', async () => {
  const c = mk('10.0.0.6'); await c.post('/api/login', { id: 'boss', password: PW });
  assert.equal((await c.post('/api/login/2fa', { recovery: 'aaaaa-bbbbb' })).status, 401);
  const rc = owner.recovery[0]; const ok = await c.post('/api/login/2fa', { recovery: rc.toUpperCase() }); assert.equal(ok.status, 200); assert.equal(ok.body.recoveryLeft, 7);
  const c2 = mk('10.0.0.7'); await c2.post('/api/login', { id: 'boss', password: PW }); assert.equal((await c2.post('/api/login/2fa', { recovery: rc })).status, 401);
  tick(31000); assert.equal((await c.post('/api/2fa/recovery', { password: 'wrong', code: codeAt(secrets.get('boss'), clock) })).status, 403);
  const n2 = await c.post('/api/2fa/recovery', { password: PW, code: codeAt(secrets.get('boss'), clock) }); assert.equal(n2.status, 200); assert.equal(n2.body.recovery.length, 8); owner.recovery = n2.body.recovery;
});
await t('guessing authenticator codes is rate limited', async () => {
  await signIn(mk('10.0.0.3'), 'zed', 'zed@example.com', PW);
  const c = mk('10.0.0.8'); await c.post('/api/login', { id: 'zed@example.com', password: PW });
  for (let i = 0; i < 6; i++) await c.post('/api/login/2fa', { code: '00000' + i });
  assert.equal((await c.post('/api/login/2fa', { code: '123456' })).status, 429);
  tick(16 * 60 * 1000);
});

await t('every person can make workspaces of their own; they are superadmin there and invisible to everyone else', async () => {
  const r = await ann.post('/api/workspaces', { name: 'Ann landscape', model: model0() }); assert.equal(r.status, 200); annWs = r.body.id;
  const g = await ann.get('/api/workspaces/' + annWs); assert.equal(g.body.access.level, 'superadmin'); assert.equal(g.body.access.canDelete, true);
  const z = mk('10.0.0.3'); await signIn(z, 'zed', 'zed@example.com', PW);
  assert.equal((await z.get('/api/workspaces/' + annWs)).status, 404);
  assert.equal((await z.get('/api/workspaces/' + ownerWs)).status, 404);
  assert.deepEqual((await z.get('/api/workspaces')).body.workspaces, []);
  assert.equal((await ann.get('/api/workspaces/' + ownerWs)).status, 404);
  const ol = (await owner.get('/api/workspaces')).body.workspaces; assert.equal(ol.length, 2); assert.ok(ol.find(w => w.id === annWs && w.superadmin === 'ann'));
  assert.equal((await owner.get('/api/workspaces/' + annWs)).body.access.level, 'owner');
});
await t('workspace allowance per person is enforced and the owner can change it', async () => {
  const c = mk('10.0.0.9'); await register(c, 'cap', 'cap@example.com', 'Cap', PW);
  await owner.put('/api/owner/settings', { maxWorkspaces: 2 });
  assert.equal((await c.post('/api/workspaces', { name: 'a' })).status, 200); assert.equal((await c.post('/api/workspaces', { name: 'b' })).status, 200);
  assert.equal((await c.post('/api/workspaces', { name: 'c' })).status, 403);
  await owner.put('/api/owner/settings', { maxWorkspaces: 5 });
});

let cara;
await t('invitations: an account holder is added at once; someone without an account gets a link, signs up with it and lands in the workspace', async () => {
  const inv = await ann.post(`/api/workspaces/${annWs}/invites`, { email: 'Bob@Example.com', role: 'editor' }); assert.equal(inv.status, 200); assert.equal(inv.body.status, 'invited');
  const tok = mail.link('bob@example.com', 'invite'); assert.ok(tok);
  const peek = await mk('1.2.3.4').get('/api/invite/' + encodeURIComponent(tok)); assert.equal(peek.body.email, 'bob@example.com'); assert.equal(peek.body.workspace, 'Ann landscape'); assert.equal(peek.body.role, 'Editor');
  assert.equal((await mk('1.2.3.4').get('/api/invite/abc.def')).status, 404);
  bob = mk('10.0.1.1');
  assert.equal((await bob.post('/api/signup', { email: 'mallory@example.com', displayName: 'M', invite: tok })).status, 400);   // different address
  assert.equal((await bob.post('/api/signup', { email: 'bob@example.com', displayName: 'Bob', invite: tok })).body.next, 'password');
  assert.equal((await bob.post('/api/join', { email: 'bob@example.com', invite: tok + 'x', password: PW })).status, 400);
  assert.equal((await bob.post('/api/join', { email: 'bob@example.com', invite: tok, password: PW })).status, 200);
  await signIn(bob, 'bob', 'bob@example.com', PW);
  const list = (await bob.get('/api/workspaces')).body.workspaces; assert.equal(list.length, 1); assert.equal(list[0].access.roleName, 'Editor');
  assert.equal((await ann.get(`/api/workspaces/${annWs}/access`)).body.invites.length, 0);
  cara = mk('10.0.1.2'); await register(cara, 'cara', 'cara@example.com', 'Cara', PW);
  const add = await ann.post(`/api/workspaces/${annWs}/invites`, { email: 'cara@example.com', role: 'viewer' }); assert.equal(add.body.status, 'added');
  assert.equal((await ann.post(`/api/workspaces/${annWs}/invites`, { email: 'cara@example.com', role: 'viewer' })).status, 409);
  assert.equal((await cara.get('/api/workspaces')).body.workspaces[0].access.roleName, 'Viewer');
});
await t('an invitation can be revoked, expires after 14 days, and works only with the address it was sent to', async () => {
  await ann.post(`/api/workspaces/${annWs}/invites`, { email: 'late@example.com', role: 'editor' }); const tok = mail.link('late@example.com', 'invite');
  const id = (await ann.get(`/api/workspaces/${annWs}/access`)).body.invites.find(i => i.email === 'late@example.com').id;
  assert.equal((await ann.del(`/api/workspaces/${annWs}/invites/${id}`)).status, 200); assert.equal((await mk('1.2.3.4').get('/api/invite/' + tok)).status, 404);
  await ann.post(`/api/workspaces/${annWs}/invites`, { email: 'late@example.com', role: 'editor' }); const tok2 = mail.link('late@example.com', 'invite');
  tick(15 * 24 * 3600 * 1000); assert.equal((await mk('1.2.3.4').get('/api/invite/' + tok2)).status, 404); await ann.post('/api/login', { id: 'ann', password: PW }); tick(31000);
  await ann.post('/api/login/2fa', { code: codeAt(secrets.get('ann'), clock) });
});
const relog = async (c, who, id) => { await c.post('/api/login', { id, password: PW }); tick(31000); const r = await c.post('/api/login/2fa', { code: codeAt(secrets.get(who), clock) }); assert.equal(r.status, 200); };
await t('sessions last 30 days: a browser that signed in stays signed in; after that a new sign-in is needed', async () => {
  for (const c of [bob, cara, owner]) assert.equal((await c.get('/api/workspaces')).status, 200);          // 15 days later, still in, no second step asked
  tick(16 * 24 * 3600 * 1000);
  for (const c of [bob, cara, owner]) assert.equal((await c.get('/api/workspaces')).status, 401);
  await relog(bob, 'bob', 'bob@example.com'); await relog(cara, 'cara', 'cara@example.com'); await relog(owner, 'boss', 'boss@example.com');
  assert.equal((await bob.get('/api/workspaces')).status, 200);
  assert.equal((await ann.get('/api/workspaces')).status, 200);
});

await t('Editor role (default): edits wait for approval; nothing changes until a superadmin or admin approves', async () => {
  const g = (await bob.get(`/api/workspaces/${annWs}`)).body; assert.equal(g.access.propose, true); assert.equal(g.access.direct, false);
  const m = clone(g.model); m.entries[0].desc = 'bob edit'; m.entries.push({ id: 'e3', name: 'Three', links: [] });
  assert.equal((await bob.put(`/api/workspaces/${annWs}`, { model: m, baseRev: g.rev })).status, 403);
  const p = await bob.put(`/api/workspaces/${annWs}/proposal`, { model: m, baseRev: g.rev }); assert.equal(p.status, 200); assert.equal(p.body.count, 2);
  const head = (await ann.get(`/api/workspaces/${annWs}`)).body; assert.equal(head.rev, g.rev); assert.equal(head.model.entries.length, 2); assert.equal(head.openCount, 1);
  assert.equal((await cara.get(`/api/workspaces/${annWs}/changes`)).body.open.length, 0);
  const id = (await ann.get(`/api/workspaces/${annWs}/changes`)).body.open[0].id;
  assert.equal((await bob.post(`/api/workspaces/${annWs}/changes/${id}/approve`)).status, 403);
  assert.equal((await cara.post(`/api/workspaces/${annWs}/changes/${id}/approve`)).status, 403);
  assert.equal((await ann.post(`/api/workspaces/${annWs}/changes/${id}/approve`)).body.applied, 2);
  assert.equal((await ann.get(`/api/workspaces/${annWs}`)).body.model.entries.length, 3);
});
await t('Viewer role (default) reads but cannot write or propose', async () => {
  const g = (await cara.get(`/api/workspaces/${annWs}`)).body; assert.equal(g.model.entries.length, 3);
  assert.equal((await cara.put(`/api/workspaces/${annWs}`, { model: model0(), baseRev: g.rev })).status, 403);
  assert.equal((await cara.put(`/api/workspaces/${annWs}/proposal`, { model: model0(), baseRev: g.rev })).status, 403);
  assert.equal((await cara.get(`/api/workspaces/${annWs}/access`)).status, 403);
  assert.equal((await cara.get(`/api/workspaces/${annWs}/history`)).status, 403);
  assert.equal((await cara.patch(`/api/workspaces/${annWs}`, { name: 'x' })).status, 403);
  assert.equal((await cara.del(`/api/workspaces/${annWs}`)).status, 403);
});

let roleId;
await t('custom roles: name them, set the switches; a role that needs no approval writes directly but only what it is allowed to', async () => {
  const bad = await bob.post(`/api/workspaces/${annWs}/roles`, { name: 'X' }); assert.equal(bad.status, 403);
  const r = await ann.post(`/api/workspaces/${annWs}/roles`, { name: '  Data steward ', perms: { update: true, create: true, needsApproval: false } }); assert.equal(r.status, 200); roleId = r.body.id;
  assert.equal((await ann.post(`/api/workspaces/${annWs}/roles`, { name: 'data steward' })).status, 409);
  assert.equal((await ann.post(`/api/workspaces/${annWs}/roles`, { name: 'Admin' })).status, 409);
  assert.equal((await ann.patch(`/api/workspaces/${annWs}/members/bob`, { role: roleId })).status, 200);
  const g = (await bob.get(`/api/workspaces/${annWs}`)).body; assert.equal(g.access.roleName, 'Data steward'); assert.equal(g.access.direct, true);
  const m = clone(g.model); m.entries[0].desc = 'steward edit'; m.entries.push({ id: 'e4', name: 'Four', links: [] });
  assert.equal((await bob.put(`/api/workspaces/${annWs}`, { model: m, baseRev: g.rev })).body.ok, true);                               // update + create allowed
  const g2 = (await bob.get(`/api/workspaces/${annWs}`)).body; const m2 = clone(g2.model); m2.entries = m2.entries.filter(e => e.id !== 'e4');
  const del = await bob.put(`/api/workspaces/${annWs}`, { model: m2, baseRev: g2.rev }); assert.equal(del.status, 403); assert.match(del.body.error, /delete/);
  const m3 = clone(g2.model); m3.types.push({ id: 't2', name: 'New category' }); const st = await bob.put(`/api/workspaces/${annWs}`, { model: m3, baseRev: g2.rev }); assert.equal(st.status, 403); assert.match(st.body.error, /categories/);
  assert.equal((await bob.put(`/api/workspaces/${annWs}/proposal`, { model: m2, baseRev: g2.rev })).status, 400);                         // nothing to propose: can save directly
  assert.equal((await bob.post(`/api/workspaces/${annWs}/changes/zzz/approve`)).status, 403);
  assert.equal((await ann.get(`/api/workspaces/${annWs}`)).body.model.entries.find(e => e.id === 'e1').desc, 'steward edit');
});
await t('a role that needs approval is checked too: proposals outside its switches are refused; the approve switch lets it review', async () => {
  await ann.patch(`/api/workspaces/${annWs}/roles/${roleId}`, { perms: { update: true, needsApproval: true } });
  const g = (await bob.get(`/api/workspaces/${annWs}`)).body; assert.equal(g.access.propose, true);
  const m = clone(g.model); m.entries.push({ id: 'e5', name: 'Five', links: [] });
  const r = await bob.put(`/api/workspaces/${annWs}/proposal`, { model: m, baseRev: g.rev }); assert.equal(r.status, 403); assert.match(r.body.error, /add entries/);
  const m2 = clone(g.model); m2.entries[1].desc = 'only an edit'; assert.equal((await bob.put(`/api/workspaces/${annWs}/proposal`, { model: m2, baseRev: g.rev })).status, 200);
  await ann.post(`/api/workspaces/${annWs}/roles`, { name: 'Reviewer', perms: { approve: true } }); const rv = (await ann.get(`/api/workspaces/${annWs}/access`)).body.roles.find(x => x.name === 'Reviewer').id;
  await ann.post(`/api/workspaces/${annWs}/invites`, { email: 'cara@example.com', role: rv }).catch(() => {});
  assert.equal((await ann.patch(`/api/workspaces/${annWs}/members/cara`, { role: rv })).status, 200);
  const cid = (await cara.get(`/api/workspaces/${annWs}/changes`)).body.open[0].id; assert.equal((await cara.post(`/api/workspaces/${annWs}/changes/${cid}/approve`)).status, 200);
  assert.equal((await cara.get(`/api/workspaces/${annWs}/access`)).status, 403);                                                         // approving does not open the admin page
  await ann.patch(`/api/workspaces/${annWs}/members/cara`, { role: 'viewer' });
});
await t('roles cannot be deleted while someone holds them; deleting an unused role works; the list is capped', async () => {
  const r = await ann.del(`/api/workspaces/${annWs}/roles/${roleId}`); assert.equal(r.status, 409); assert.match(r.body.error, /1 person/);
  await ann.patch(`/api/workspaces/${annWs}/members/bob`, { role: 'editor' });
  assert.equal((await ann.del(`/api/workspaces/${annWs}/roles/${roleId}`)).status, 200);
  const roles = (await ann.get(`/api/workspaces/${annWs}/access`)).body.roles; assert.ok(!roles.find(x => x.id === roleId));
  for (let i = 0; i < 12; i++) await ann.post(`/api/workspaces/${annWs}/roles`, { name: 'Extra ' + i });
  assert.equal((await ann.post(`/api/workspaces/${annWs}/roles`, { name: 'One too many' })).status, 400);
  for (const x of (await ann.get(`/api/workspaces/${annWs}/access`)).body.roles.filter(x => /^Extra|Reviewer/.test(x.name))) await ann.del(`/api/workspaces/${annWs}/roles/${x.id}`);
});

await t('admins and the superadmin: only the superadmin appoints or removes admins; admins manage everyone else; nobody edits themselves', async () => {
  assert.equal((await bob.patch(`/api/workspaces/${annWs}/members/cara`, { role: 'editor' })).status, 403);              // an editor cannot
  assert.equal((await ann.patch(`/api/workspaces/${annWs}/members/bob`, { role: 'admin' })).status, 200);
  const dave = mk('10.0.2.1'); await register(dave, 'dave', 'dave@example.com', 'Dave', PW); await ann.post(`/api/workspaces/${annWs}/invites`, { email: 'dave@example.com', role: 'viewer' });
  assert.equal((await bob.patch(`/api/workspaces/${annWs}/members/dave`, { role: 'editor' })).status, 200);              // admin changes a non-admin
  assert.equal((await bob.patch(`/api/workspaces/${annWs}/members/dave`, { role: 'admin' })).status, 403);               // but cannot create admins
  assert.equal((await bob.post(`/api/workspaces/${annWs}/invites`, { email: 'x@example.com', role: 'admin' })).status, 403);
  assert.equal((await bob.patch(`/api/workspaces/${annWs}/members/ann`, { role: 'viewer' })).status, 403);              // cannot touch the superadmin
  assert.equal((await bob.patch(`/api/workspaces/${annWs}/members/bob`, { role: 'viewer' })).status, 403);              // or themselves
  assert.equal((await bob.del(`/api/workspaces/${annWs}/members/ann`)).status, 403);
  assert.equal((await bob.del(`/api/workspaces/${annWs}`)).status, 403);                                                  // admin cannot delete
  assert.equal((await bob.post(`/api/workspaces/${annWs}/transfer`, { to: 'dave' })).status, 403);
  assert.equal((await ann.patch(`/api/workspaces/${annWs}/members/dave`, { role: 'admin' })).status, 200);
  assert.equal((await bob.patch(`/api/workspaces/${annWs}/members/dave`, { role: 'viewer' })).status, 403);              // an admin cannot demote another admin
  assert.equal((await bob.del(`/api/workspaces/${annWs}/members/dave`)).status, 403);
  assert.equal((await ann.patch(`/api/workspaces/${annWs}/members/dave`, { role: 'viewer' })).status, 200);              // the superadmin can revoke admin
  assert.equal((await ann.patch(`/api/workspaces/${annWs}/members/ann`, { role: 'viewer' })).status, 403);
  assert.equal((await bob.get(`/api/workspaces/${annWs}/access`)).body.members.length, 4);
});
await t('admin actions reach the activity log of the workspace, readable by admins only', async () => {
  const a = await bob.get(`/api/workspaces/${annWs}/audit`); assert.equal(a.status, 200); const txt = JSON.stringify(a.body);
  for (const act of ['ws-create', 'invite', 'role-create', 'member-role']) assert.ok(txt.includes(`"${act}"`), act);
  assert.equal((await cara.get(`/api/workspaces/${annWs}/audit`)).status, 403);
  assert.ok(!/scrypt|"pw"|totp|secret/.test(txt));
});

await t('view-only links: no account needed, read only, one link per person, revocable, expire after 90 days', async () => {
  const r = await ann.post(`/api/workspaces/${annWs}/invites`, { email: 'guest@example.com', role: 'link' }); assert.equal(r.body.status, 'link');
  const tok = mail.link('guest@example.com', 'view'); assert.ok(tok && tok.length > 20);
  const g = mk('3.3.3.3'); const w = await g.get('/api/shared/' + tok); assert.equal(w.status, 200); assert.equal(w.body.guest, true); assert.equal(w.body.model.entries.length, 4); assert.equal(w.body.access.direct, false);
  assert.equal((await g.get('/api/shared/' + tok + '/meta')).body.rev, w.body.rev);
  assert.equal((await g.get('/api/shared/not-a-real-token-at-all-0000')).status, 404);
  assert.equal((await g.put(`/api/workspaces/${annWs}`, { model: model0(), baseRev: 1 })).status, 401);                   // the link is not a session
  assert.equal((await g.get('/api/workspaces')).status, 401);
  assert.equal((await g.get('/api/shared/' + tok.slice(0, -1) + 'x')).status, 404);
  const id = (await ann.get(`/api/workspaces/${annWs}/access`)).body.links.find(l => l.email === 'guest@example.com').id;
  assert.equal((await bob.del(`/api/workspaces/${annWs}/invites/${id}`)).status, 200);                                     // an admin may revoke
  assert.equal((await g.get('/api/shared/' + tok)).status, 404);
  await ann.post(`/api/workspaces/${annWs}/invites`, { email: 'guest@example.com', role: 'link' }); const tok2 = mail.link('guest@example.com', 'view');
  tick(91 * 24 * 3600 * 1000); assert.equal((await g.get('/api/shared/' + tok2)).status, 404);
  for (const [c, who, id2] of [[ann, 'ann', 'ann@example.com'], [bob, 'bob', 'bob@example.com'], [owner, 'boss', 'boss@example.com'], [cara, 'cara', 'cara@example.com']]) await relog(c, who, id2);
});
await t('a deleted workspace takes its links and pending invitations with it', async () => {
  const r = (await ann.post('/api/workspaces', { name: 'Temp' })).body.id;
  await ann.post(`/api/workspaces/${r}/invites`, { email: 'tmp@example.com', role: 'editor' }); const it = mail.link('tmp@example.com', 'invite');
  await ann.post(`/api/workspaces/${r}/invites`, { email: 'tmp2@example.com', role: 'link' }); const lt = mail.link('tmp2@example.com', 'view');
  assert.equal((await ann.del(`/api/workspaces/${r}`)).status, 200);
  assert.equal((await mk('1.1.1.9').get('/api/invite/' + it)).status, 404); assert.equal((await mk('1.1.1.9').get('/api/shared/' + lt)).status, 404); assert.equal((await ann.get('/api/workspaces/' + r)).status, 404);
});

await t('handing a workspace over: only to someone who already has access; the old superadmin becomes an admin; the owner can do it too', async () => {
  assert.equal((await ann.post(`/api/workspaces/${annWs}/transfer`, { to: 'zed' })).status, 400);
  assert.equal((await ann.post(`/api/workspaces/${annWs}/transfer`, { to: 'bob' })).status, 200);
  assert.equal((await ann.get(`/api/workspaces/${annWs}`)).body.access.level, 'admin'); assert.equal((await bob.get(`/api/workspaces/${annWs}`)).body.access.level, 'superadmin');
  assert.equal((await ann.del(`/api/workspaces/${annWs}`)).status, 403);
  assert.equal((await ann.post(`/api/workspaces/${annWs}/transfer`, { to: 'bob' })).status, 403);
  assert.equal((await owner.post(`/api/workspaces/${annWs}/transfer`, { to: 'ann' })).status, 200);
  assert.equal((await ann.get(`/api/workspaces/${annWs}`)).body.access.level, 'superadmin');
  assert.equal((await bob.post(`/api/workspaces/${annWs}/leave`)).status, 200); assert.equal((await bob.get(`/api/workspaces/${annWs}`)).status, 404);
  assert.equal((await ann.post(`/api/workspaces/${annWs}/leave`)).status, 400);
});
await t('removing someone ends their access at once and drops their waiting change request', async () => {
  const ed = mk('10.0.3.1'); await register(ed, 'ed', 'ed@example.com', 'Ed', PW); await ann.post(`/api/workspaces/${annWs}/invites`, { email: 'ed@example.com', role: 'editor' });
  const g = (await ed.get(`/api/workspaces/${annWs}`)).body; const m = clone(g.model); m.entries[0].desc = 'ed'; await ed.put(`/api/workspaces/${annWs}/proposal`, { model: m, baseRev: g.rev });
  assert.equal((await ann.get(`/api/workspaces/${annWs}/changes`)).body.open.length, 1);
  const edName = (await ed.get('/api/me')).body.user.username; assert.match(edName, /^ed\d$/);
  assert.equal((await ann.del(`/api/workspaces/${annWs}/members/${edName}`)).status, 200); assert.equal((await ed.get(`/api/workspaces/${annWs}`)).status, 404);
  assert.equal((await ann.get(`/api/workspaces/${annWs}/changes`)).body.open.length, 0);
});

await t('rejection records a reason, blocks an identical resubmission, allows a changed one', async () => {
  const ed = mk('10.0.3.2'); await register(ed, 'ed2', 'ed2@example.com', 'Ed Two', PW); await ann.post(`/api/workspaces/${annWs}/invites`, { email: 'ed2@example.com', role: 'editor' });
  const g = (await ed.get(`/api/workspaces/${annWs}`)).body; const m = clone(g.model); m.entries[1].desc = 'bad idea';
  await ed.put(`/api/workspaces/${annWs}/proposal`, { model: m, baseRev: g.rev });
  const id = (await ann.get(`/api/workspaces/${annWs}/changes`)).body.open[0].id;
  assert.equal((await ann.post(`/api/workspaces/${annWs}/changes/${id}/reject`, { comment: 'not now' })).status, 200);
  const g2 = (await ed.get(`/api/workspaces/${annWs}`)).body; assert.equal(g2.mine.state, 'rejected'); assert.equal(g2.mine.comment, 'not now');
  assert.equal((await ed.put(`/api/workspaces/${annWs}/proposal`, { model: m, baseRev: g2.rev })).body.blocked, true);
  m.entries[1].desc = 'better idea'; const ok = await ed.put(`/api/workspaces/${annWs}/proposal`, { model: m, baseRev: g2.rev }); assert.equal(ok.body.mine.state, 'pending');
  await ed.post(`/api/workspaces/${annWs}/changes/${ok.body.mine.id}/withdraw`); assert.equal((await ed.get(`/api/workspaces/${annWs}`)).body.mine.state, 'none');
});
await t('conflicts, partial approval and rebase still work as before', async () => {
  const ed = mk('10.0.3.2'); await relog(ed, 'ed2', 'ed2@example.com');
  const start = (await ed.get(`/api/workspaces/${annWs}`)).body; const m = clone(start.model); m.entries[0].desc = 'editor version'; m.entries[1].name = 'Two (ed)';
  await ed.put(`/api/workspaces/${annWs}/proposal`, { model: m, baseRev: start.rev });
  const am = clone(start.model); am.entries[0].desc = 'admin version'; const sv = await ann.put(`/api/workspaces/${annWs}`, { model: am, baseRev: start.rev }); assert.equal(sv.status, 200);
  const id = (await ann.get(`/api/workspaces/${annWs}/changes`)).body.open[0].id;
  const d = (await ann.get(`/api/workspaces/${annWs}/changes/${id}`)).body; assert.equal(d.preview.conflicts.length, 1); assert.equal(d.preview.applied.length, 1); assert.ok(d.view.nodes.length > 0);
  const pick = d.change.ops.find(o => o.id === m.entries[1].id).i; const a = await ann.post(`/api/workspaces/${annWs}/changes/${id}/approve`, { select: [pick] }); assert.equal(a.body.applied, 1);
  const g = (await ann.get(`/api/workspaces/${annWs}`)).body; assert.equal(g.model.entries[0].desc, 'admin version'); assert.equal(g.model.entries[1].name, 'Two (ed)');
  const s2 = (await ed.get(`/api/workspaces/${annWs}`)).body; const mine = clone(s2.model); mine.entries[0].desc = 'mine'; mine.entries[2].desc = 'mine too';
  const am2 = clone(s2.model); am2.entries[0].desc = 'theirs'; await ann.put(`/api/workspaces/${annWs}`, { model: am2, baseRev: s2.rev });
  const r = await ed.post(`/api/workspaces/${annWs}/rebase`, { model: mine, baseRev: s2.rev }); assert.equal(r.body.conflicts.length, 1); assert.equal(r.body.model.entries[0].desc, 'theirs'); assert.equal(r.body.model.entries[2].desc, 'mine too');
  await ed.post(`/api/workspaces/${annWs}/rebase`, { discard: true });
});
await t('direct save: stale base reports a conflict, force overwrites, history and restore work, size limit and sanitising hold', async () => {
  const g = (await ann.get(`/api/workspaces/${annWs}`)).body; const m = clone(g.model); m.entries[1].desc = 'direct';
  assert.equal((await ann.put(`/api/workspaces/${annWs}`, { model: m, baseRev: g.rev - 1 })).body.conflict, true);
  assert.equal((await ann.put(`/api/workspaces/${annWs}`, { model: g.model, baseRev: g.rev })).body.rev, g.rev);
  assert.equal((await ann.put(`/api/workspaces/${annWs}`, { model: m, baseRev: g.rev })).body.ok, true);
  assert.equal((await ann.put(`/api/workspaces/${annWs}`, { model: m, baseRev: 1, force: true })).status, 200);
  const h = (await ann.get(`/api/workspaces/${annWs}/history`)).body; assert.ok(h.history.length >= 1);
  const before = (await ann.get(`/api/workspaces/${annWs}/meta`)).body.rev; const r = await ann.post(`/api/workspaces/${annWs}/restore`, { rev: h.history[h.history.length - 1].rev }); assert.equal(r.body.rev, before + 1);
  assert.equal((await ann.post(`/api/workspaces/${annWs}/restore`, { rev: 9999 })).status, 404);
  const big = clone(model0()); big.entries[0].desc = 'x'.repeat(4_800_000); assert.equal((await ann.put(`/api/workspaces/${annWs}`, { model: big, baseRev: 1, force: true })).status, 413);
  const g2 = (await ann.get(`/api/workspaces/${annWs}`)).body; const m2 = clone(g2.model); m2.entries[0].urls = [{ url: 'javascript:alert(1)', label: 'x' }]; m2.entries[0].image = 'data:image/png;base64,AAAA';
  await ann.put(`/api/workspaces/${annWs}`, { model: m2, baseRev: g2.rev }); const e0 = (await ann.get(`/api/workspaces/${annWs}`)).body.model.entries[0]; assert.deepEqual(e0.urls, []); assert.equal(e0.image, undefined);
  assert.equal((await ann.get('/api/workspaces/..%2F..%2Fusers')).status, 404);
});
await t('concurrent direct saves: exactly one wins per base revision', async () => {
  if (blobsServer) return;   // the local Blobs emulator checks conditions without locking, so this race is only meaningful on the memory store
  const g = (await ann.get(`/api/workspaces/${annWs}`)).body, a = clone(g.model), b = clone(g.model); a.entries[0].name = 'A'; b.entries[0].name = 'B';
  const [ra, rb] = await Promise.all([ann.put(`/api/workspaces/${annWs}`, { model: a, baseRev: g.rev }), owner.put(`/api/workspaces/${annWs}`, { model: b, baseRev: g.rev })]);
  assert.equal([ra, rb].filter(r => r.body.conflict).length, 1); assert.equal([ra, rb].filter(r => r.body.ok).length, 1);
});

await t('password change signs everything else out; wrong current password refused; a forgotten password is reset by the owner and keeps the second step', async () => {
  const c = mk('10.0.4.1'); await relog(c, 'ann', 'ann@example.com'); const old = c.cookie;
  assert.equal((await c.post('/api/password', { current: 'wrong', next: 'a brand new password 1' })).status, 403);
  assert.equal((await c.post('/api/password', { current: PW, next: 'a brand new password 1' })).status, 200);
  const stale = mk('10.0.4.2'); stale.jar = { ...c.jar }; stale.jar.orb_session = old.split('orb_session=')[1].split(';')[0]; assert.equal((await stale.get('/api/workspaces')).status, 401);
  assert.equal((await c.get('/api/workspaces')).status, 200);
  assert.equal((await mk('10.0.4.3').patch('/api/owner/accounts/ann', { password: 'reset password 1234' })).status, 401);      // only a signed-in owner
  assert.equal((await owner.patch('/api/owner/accounts/ann', { password: 'reset password 1234' })).status, 200);
  assert.equal((await c.get('/api/workspaces')).status, 401);
  const f = mk('10.0.4.4');
  assert.equal((await f.post('/api/login', { id: 'ann@example.com', password: 'a brand new password 1' })).status, 401);
  const l = await f.post('/api/login', { id: 'ann@example.com', password: 'reset password 1234' }); assert.equal(l.body.stage, 'second');   // still needs the authenticator
  tick(31000); await f.post('/api/login/2fa', { code: codeAt(secrets.get('ann'), clock) }); assert.equal((await f.get('/api/workspaces')).body.mustChange, true);
  assert.equal((await f.post('/api/password', { current: 'reset password 1234', next: 'chosen again password 7' })).status, 200); assert.equal((await f.get('/api/workspaces')).status, 200);
  ann = f;
});
await t('sign-in: wrong password and unknown account look the same; lock-out after repeated failures', async () => {
  const c = mk('9.9.9.9');
  const a = await c.post('/api/login', { id: 'bob@example.com', password: 'nope-nope-nope' }), b = await c.post('/api/login', { id: 'ghost@example.com', password: 'nope-nope-nope' });
  assert.equal(a.status, 401); assert.equal(a.body.error, b.body.error);
  for (let i = 0; i < 4; i++) await c.post('/api/login', { id: 'bob@example.com', password: 'bad-bad-bad-bad' });
  assert.equal((await c.post('/api/login', { id: 'bob@example.com', password: PW })).status, 429);
  tick(16 * 60 * 1000); assert.equal((await c.post('/api/login', { id: 'bob@example.com', password: PW })).status, 200);
});

await t('owner page: overview, all accounts, all workspaces, everyone else is refused', async () => {
  const o = (await owner.get('/api/owner/overview')).body; assert.ok(o.accounts >= 5); assert.equal(o.mail.kind, 'test'); assert.equal(o.settings.signup, 'invite');
  const accts = (await owner.get('/api/owner/accounts')).body.accounts; assert.ok(accts.find(a => a.email === 'ann@example.com' && a.twofa)); assert.equal(accts[0].isOwner, true);
  assert.equal((await owner.get('/api/owner/workspaces')).body.workspaces.length, 4);
  for (const p of ['/api/owner/overview', '/api/owner/accounts', '/api/owner/workspaces', '/api/owner/outbox', '/api/owner/audit']) assert.equal((await ann.get(p)).status, 403, p);
  assert.equal((await ann.put('/api/owner/settings', { signup: 'closed' })).status, 403);
  const au = (await owner.get('/api/owner/audit?limit=300')).body.events; assert.ok(JSON.stringify(au).includes('"user-update"'));
});
await t('owner powers: reset someone’s 2FA, reset password, disable (kills sessions at once), enable, delete (workspaces move to the owner)', async () => {
  const z = mk('10.0.5.1'); await relog(z, 'zed', 'zed@example.com');
  assert.equal((await owner.patch('/api/owner/accounts/zed', { reset2fa: true })).status, 200); assert.equal((await z.get('/api/workspaces')).status, 401);
  const l = await z.post('/api/login', { id: 'zed@example.com', password: PW }); assert.equal(l.body.stage, 'enroll'); await enroll(z, 'zed');
  assert.equal((await owner.patch('/api/owner/accounts/zed', { disabled: true })).status, 200); assert.equal((await z.get('/api/workspaces')).status, 401);
  assert.equal((await mk('10.0.5.2').post('/api/login', { id: 'zed@example.com', password: PW })).status, 401);
  assert.equal((await owner.patch('/api/owner/accounts/zed', { disabled: false })).status, 200);
  const pw = await owner.patch('/api/owner/accounts/zed', { password: 'owner chosen temp 1' }); assert.equal(pw.status, 200);
  const z2 = mk('10.0.5.3'); await signIn(z2, 'zed', 'zed@example.com', 'owner chosen temp 1'); assert.equal((await z2.get('/api/workspaces')).status, 403); assert.equal((await z2.get('/api/workspaces')).body.mustChange, true);
  assert.equal((await z2.post('/api/password', { current: 'owner chosen temp 1', next: 'picked another phrase 9' })).status, 200); assert.equal((await z2.get('/api/workspaces')).status, 200);
  const zw = (await z2.post('/api/workspaces', { name: 'Zed ws' })).body.id;
  const del = await owner.del('/api/owner/accounts/zed'); assert.equal(del.body.workspacesTakenOver, 1);
  assert.equal((await owner.get('/api/workspaces/' + zw)).body.access.level, 'owner'); assert.equal((await owner.get('/api/owner/workspaces')).body.workspaces.find(w => w.id === zw).superadmin, 'boss');
  assert.equal((await mk('10.0.5.4').post('/api/login', { id: 'zed@example.com', password: 'picked another phrase 9' })).status, 401);
});
await t('owner can create accounts directly; the owner count never reaches zero; owners cannot demote or delete themselves', async () => {
  const cr = await owner.post('/api/owner/accounts', { email: 'made@example.com', displayName: 'Made', password: 'temporary pass 12345' }); assert.equal(cr.status, 200);
  assert.equal((await owner.post('/api/owner/accounts', { email: 'made@example.com', password: 'temporary pass 12345' })).status, 409);
  assert.equal((await owner.patch('/api/owner/accounts/boss', { disabled: true })).status, 403);
  assert.equal((await owner.patch('/api/owner/accounts/boss', { isOwner: false })).status, 403);
  assert.equal((await owner.del('/api/owner/accounts/boss')).status, 403);
  assert.equal((await owner.patch('/api/owner/accounts/made', { isOwner: true })).status, 200);
  assert.equal((await owner.patch('/api/owner/accounts/made', { isOwner: false })).status, 200);
});
await t('second owner: can manage the first; the last active owner cannot be removed', async () => {
  const o2 = mk('10.0.6.1'); await owner.patch('/api/owner/accounts/made', { isOwner: true });
  const l = await o2.post('/api/login', { id: 'made@example.com', password: 'temporary pass 12345' }); await enroll(o2, 'made');
  assert.equal((await o2.get('/api/owner/accounts')).status, 403);                                  // must change password first
  assert.equal((await o2.post('/api/password', { current: 'temporary pass 12345', next: 'second owner secret 1' })).status, 200);
  assert.equal((await o2.patch('/api/owner/accounts/boss', { disabled: true })).status, 200); assert.equal((await owner.get('/api/owner/overview')).status, 401);
  assert.equal((await o2.patch('/api/owner/accounts/boss', { disabled: false })).status, 200);
  await relog(owner, 'boss', 'boss@example.com');
  assert.equal((await owner.patch('/api/owner/accounts/made', { disabled: true })).status, 200);
  assert.equal((await owner.del('/api/owner/accounts/made')).status, 200);
});
await t('lost authenticator and recovery codes: the owner can recover with the setup key (nobody else can)', async () => {
  const c = mk('10.0.7.1');
  assert.equal((await c.post('/api/recover', { setupKey: 'wrong-wrong-wrong-1', username: 'boss', password: 'brand new owner pass 1' })).status, 403);
  assert.equal((await c.post('/api/recover', { setupKey: SETUP, username: 'ann', password: 'brand new owner pass 1' })).status, 404);
  assert.equal((await c.post('/api/recover', { setupKey: SETUP, username: 'boss', password: 'brand new owner pass 1' })).status, 200);
  assert.equal((await owner.get('/api/workspaces')).status, 401);
  const l = await c.post('/api/login', { id: 'boss', password: 'brand new owner pass 1' }); assert.equal(l.body.stage, 'enroll'); await enroll(c, 'boss'); assert.equal((await c.get('/api/owner/overview')).status, 200);
});
await t('without a mail service: invitations land in the owner’s outbox instead; a failing service falls back the same way', async () => {
  const manual = createApp({ store, now: () => clock, secret: SECRET, setupKey: SETUP, mailer: null, twofa: true });
  const o = new Client(manual, '2.2.2.2'); await o.post('/api/login', { id: 'boss', password: 'brand new owner pass 1' }); tick(31000); await o.post('/api/login/2fa', { code: codeAt(secrets.get('boss'), clock) });
  await o.del('/api/owner/outbox');
  assert.equal((await o.get('/api/session')).body.mail, false);
  const w = await o.post('/api/workspaces', { name: 'Manual map', model: model0() }); assert.equal(w.status, 200);
  const r = await o.post(`/api/workspaces/${w.body.id}/invites`, { email: 'manual@example.com', role: 'editor' }); assert.equal(r.body.manual, true);
  const box = (await o.get('/api/owner/outbox')).body.messages; assert.equal(box.length, 1); assert.equal(box[0].to, 'manual@example.com'); assert.match(box[0].text, /#invite=/);
  assert.equal((await o.post('/api/owner/testmail', {})).body.ok, false);
  mail.fail = true; const f = await ann.post(`/api/workspaces/${annWs}/invites`, { email: 'fallback@example.com', role: 'viewer' }); assert.equal(f.body.manual, true); mail.fail = false;
  assert.ok([401, 403].includes((await owner.get('/api/owner/outbox')).status));
  await o.del('/api/owner/outbox'); assert.equal((await o.get('/api/owner/outbox')).body.messages.length, 0);
});
await t('mail providers: Resend and Brevo requests are shaped right and failures are reported, not thrown', async () => {
  const { createMailer } = await import('../netlify/lib/mail.mjs'); const calls = [];
  const fetchImpl = async (url, o) => { calls.push({ url, o }); return { ok: !/fail/.test(o.body), status: /fail/.test(o.body) ? 403 : 200, text: async () => 'domain not verified' }; };
  const r = createMailer({ fetchImpl, getEnv: k => ({ RESEND_API_KEY: 're_x' })[k] }); assert.equal(r.kind, 'resend'); assert.match(r.from, /onboarding@resend\.dev/);
  assert.equal((await r.send({ to: 'a@b.co', subject: 's', text: 't' })).sent, true); assert.equal(calls[0].url, 'https://api.resend.com/emails'); assert.equal(calls[0].o.headers.authorization, 'Bearer re_x'); assert.deepEqual(JSON.parse(calls[0].o.body).to, ['a@b.co']);
  const f = await r.send({ to: 'a@b.co', subject: 'fail', text: 't' }); assert.equal(f.sent, false); assert.match(f.error, /403/);
  const b = createMailer({ fetchImpl, getEnv: k => ({ BREVO_API_KEY: 'xk', MAIL_FROM: 'Orbweave <hi@mine.example>' })[k] }); assert.equal(b.kind, 'brevo');
  await b.send({ to: 'a@b.co', subject: 's', text: 't' }); assert.equal(calls[2].url, 'https://api.brevo.com/v3/smtp/email'); assert.equal(calls[2].o.headers['api-key'], 'xk'); assert.equal(JSON.parse(calls[2].o.body).sender.email, 'hi@mine.example');
  assert.equal(createMailer({ getEnv: () => undefined }), null);
  const boom = createMailer({ fetchImpl: async () => { throw new Error('offline'); }, getEnv: k => ({ RESEND_API_KEY: 're_x' })[k] }); assert.match((await boom.send({ to: 'a@b.co', subject: 's', text: 't' })).error, /offline/);
});

await t('responses are never cached; unexpected failures answer 500 with a reference, detail only for signed-in people; the meta poll survives a broken side read', async () => {
  assert.equal((await ann.get('/api/workspaces')).headers.get('cache-control'), 'no-store');
  const orig = store.get.bind(store), logErr = console.error; console.error = () => {};
  store.get = async k => { if (String(k).startsWith('chgmeta/')) throw new Error('boom ' + k); return orig(k); };
  const ed = mk('10.0.3.2'); await relog(ed, 'ed2', 'ed2@example.com');
  try {
    const m = await ed.get(`/api/workspaces/${annWs}/meta`); assert.equal(m.status, 200); assert.equal(m.body.mine.state, 'none');
    store.get = async k => { if (String(k).startsWith('ws/')) throw new TypeError('kaput'); return orig(k); };
    const r = await ed.get(`/api/workspaces/${annWs}/meta`); assert.equal(r.status, 500); assert.ok(r.body.ref); assert.match(r.body.detail, /TypeError: kaput/);
    const a = await anon.get(`/api/workspaces/${annWs}/meta`); assert.equal(a.status, 401); assert.equal(a.body.detail, undefined);
  } finally { store.get = orig; console.error = logErr; }
  assert.equal((await ed.get(`/api/workspaces/${annWs}/meta`)).status, 200);
});

/* ------------- upgrading a site that already runs the first version ------------- */
await t('migration: the old single-site data (owner, admin, editor, viewer, workspaces) becomes accounts, memberships and a superadmin; each sets up a second step at first sign-in', async () => {
  const { hashPassword } = await import('../netlify/lib/crypto.mjs'); const { createMemoryStore } = await import('../netlify/lib/store.mjs');
  const s2 = createMemoryStore(); const T = new Date(clock).toISOString();
  const user = async (username, role) => s2.put('users/' + username, { username, displayName: username, role, pw: await hashPassword('legacy password 1'), createdAt: T, createdBy: 'boss', tv: 0, mustChange: false });
  await s2.put('meta/owner', { username: 'boss', at: T }); for (const [u, r] of [['boss', 'owner'], ['ada', 'admin'], ['eddy', 'editor'], ['vick', 'viewer']]) await user(u, r);
  await s2.put('ws/oldwork1', { id: 'oldwork1', name: 'Old work', rev: 3, createdAt: T, createdBy: 'boss', updatedAt: T, updatedBy: 'ada', model: model0() }); await s2.put('wsmeta/oldwork1', { id: 'oldwork1', name: 'Old work', rev: 3, updatedAt: T, updatedBy: 'ada', entries: 2, bytes: 100, history: [] });
  const a2 = createApp({ store: s2, now: () => clock, secret: SECRET, setupKey: SETUP, mailer: null, twofa: true }); const c = n => new Client(a2, n);
  const o = c('12.0.0.1'); const l = await o.post('/api/login', { id: 'boss', password: 'legacy password 1' }); assert.equal(l.body.stage, 'enroll');
  await enroll(o, 'legacy-boss');                                                                  // no email is asked for: straight in
  const list = (await o.get('/api/workspaces')).body.workspaces; assert.equal(list.length, 1); assert.equal(list[0].superadmin, 'boss'); assert.equal((await o.get('/api/owner/overview')).status, 200);
  const acl = (await s2.get('acl/oldwork1')).value; assert.equal(acl.superadmin, 'boss'); assert.deepEqual(acl.members, { ada: 'admin', eddy: 'editor', vick: 'viewer' });
  const ada = c('12.0.0.2'); const al = await ada.post('/api/login', { id: 'ada', password: 'legacy password 1' }); assert.equal(al.body.stage, 'enroll'); await enroll(ada, 'legacy-ada');
  const aw = (await ada.get('/api/workspaces')).body.workspaces; assert.equal(aw.length, 1); assert.equal(aw[0].access.roleName, 'Admin');
  const e = c('12.0.0.3'); await e.post('/api/login', { id: 'eddy', password: 'legacy password 1' }); await enroll(e, 'legacy-eddy'); assert.equal((await e.get('/api/workspaces')).status, 200);
  assert.equal((await o.get('/api/workspaces/oldwork1')).body.model.entries.length, 2);
});

/* ---- the default: no two-step verification, no mandatory email code ---- */
await t('password-only mode: setup and sign-in give a session straight away; 2FA routes are off; an old account with no email works at once', async () => {
  const { hashPassword } = await import('../netlify/lib/crypto.mjs'); const { createMemoryStore } = await import('../netlify/lib/store.mjs');
  const s3 = createMemoryStore(); const T = new Date(clock).toISOString();
  const a3 = createApp({ store: s3, now: () => clock, secret: SECRET, setupKey: SETUP, mailer: null, twofa: false }); const c = n => new Client(a3, n);
  const o = c('13.0.0.1');
  assert.equal((await o.get('/api/session')).body.twofa, false);
  const st = await o.post('/api/setup', { setupKey: SETUP, username: 'boss', displayName: 'Boss', email: 'boss@pw.example', password: 'owner password 123' });
  assert.equal(st.status, 200); assert.equal(st.body.stage, 'done');
  assert.equal((await o.get('/api/session')).body.user.username, 'boss');                     // signed in, nothing else asked
  assert.equal((await o.get('/api/workspaces')).status, 200);
  assert.equal((await o.post('/api/2fa/begin')).status, 404); assert.equal((await o.post('/api/login/2fa', { code: '123456' })).status, 404);
  await o.post('/api/logout', {});
  assert.equal((await o.get('/api/workspaces')).status, 401);
  const l = await o.post('/api/login', { id: 'boss', password: 'owner password 123' }); assert.equal(l.status, 200); assert.equal(l.body.stage, 'done');
  assert.equal((await o.get('/api/workspaces')).status, 200);
  assert.equal((await o.post('/api/login', { id: 'boss', password: 'wrong password 1234' })).status, 401);
  /* an account from the first version: no email, never enrolled */
  await s3.put('users/ada', { username: 'ada', displayName: 'ada', role: 'admin', pw: await hashPassword('legacy password 1'), createdAt: T, createdBy: 'boss', tv: 0, mustChange: false });
  const ada = c('13.0.0.2'); const al = await ada.post('/api/login', { id: 'ada', password: 'legacy password 1' });
  assert.equal(al.status, 200); assert.equal(al.body.stage, 'done');
  assert.equal((await ada.get('/api/workspaces')).status, 200);
  const ws = await o.post('/api/workspaces', { name: 'No 2FA map', model: model0() }); assert.equal(ws.status, 200);
  assert.equal((await o.get('/api/workspaces/' + ws.body.id)).status, 200);
});
await t('two-step verification is on by default and switched off only with REQUIRE_2FA=off', async () => {
  const prev = process.env.REQUIRE_2FA;
  try {
    const { createMemoryStore } = await import('../netlify/lib/store.mjs');
    for (const [val, want] of [[undefined, true], ['on', true], ['', true], ['off', false], ['OFF', false], ['false', false]]) {
      if (val === undefined) delete process.env.REQUIRE_2FA; else process.env.REQUIRE_2FA = val;
      const a4 = createApp({ store: createMemoryStore(), now: () => clock, secret: SECRET, setupKey: SETUP, mailer: null }); const o = new Client(a4, '13.0.0.3');
      assert.equal((await o.get('/api/session')).body.twofa, want, String(val));
      const st = await o.post('/api/setup', { setupKey: SETUP, username: 'boss', displayName: 'Boss', email: 'b@strict.example', password: 'owner password 123' });
      assert.equal(st.body.stage, want ? 'enroll' : 'done'); assert.equal((await o.get('/api/workspaces')).status, want ? 401 : 200);
    }
  } finally { if (prev === undefined) delete process.env.REQUIRE_2FA; else process.env.REQUIRE_2FA = prev; }
});

/* ---- passkeys (WebAuthn) ---- */
await t('passkeys: enrol with one, sign in with it, recovery code as a way back, challenges are single use', async () => {
  const { createMemoryStore } = await import('../netlify/lib/store.mjs');
  const a5 = createApp({ store: createMemoryStore(), now: () => clock, secret: SECRET, setupKey: SETUP, mailer: null, twofa: true }); const c = ip => new Client(a5, ip);
  const o = c('14.0.0.1'); const st = await o.post('/api/setup', { setupKey: SETUP, username: 'boss', displayName: 'Boss', email: 'b@pk.example', password: 'owner password 123' }); assert.equal(st.body.stage, 'enroll');
  assert.equal((await c('14.0.0.9').post('/api/passkey/register/begin', {})).status, 401);                  // not in the middle of signing in
  const pk = new Authenticator();
  const b = await o.post('/api/passkey/register/begin', {}); assert.equal(b.status, 200, JSON.stringify(b.body));
  const op = b.body.options; assert.equal(op.rp.id, 't.example'); assert.equal(op.attestation, 'none'); assert.ok(op.pubKeyCredParams.some(x => x.alg === -7)); assert.ok(op.challenge.length >= 40); assert.deepEqual(op.excludeCredentials, []);
  assert.equal((await o.post('/api/passkey/register/finish', { credential: pk.create(op, { origin: 'https://evil.example' }) })).status, 400);
  assert.equal((await o.post('/api/passkey/register/finish', { credential: pk.create(op) })).body.error.includes('expired'), true);   // the challenge was used up by the failed try
  const b2 = await o.post('/api/passkey/register/begin', {});
  assert.equal((await o.post('/api/passkey/register/finish', { credential: pk.create(b2.body.options, { challenge: op.challenge }) })).status, 400);   // the old challenge does not fit
  const b3 = await o.post('/api/passkey/register/begin', {});
  const fin = await o.post('/api/passkey/register/finish', { credential: pk.create(b3.body.options), name: 'My laptop' }); assert.equal(fin.status, 200, JSON.stringify(fin.body)); assert.equal(fin.body.recovery.length, 8);
  assert.equal((await o.get('/api/workspaces')).status, 200);
  const me = (await o.get('/api/me')).body; assert.equal(me.totp, false); assert.equal(me.twofa, true); assert.equal(me.passkeys.length, 1); assert.equal(me.passkeys[0].name, 'My laptop'); assert.equal(JSON.stringify(me).includes('jwk'), false);

  const s1 = c('14.0.0.2'); const l = await s1.post('/api/login', { id: 'boss', password: 'owner password 123' });
  assert.equal(l.body.stage, 'second'); assert.deepEqual(l.body.methods, ['passkey']);
  assert.equal((await s1.post('/api/login/2fa', { code: '123456' })).status, 400);                         // no authenticator app on this account
  assert.equal((await s1.post('/api/passkey/login/finish', { credential: pk.get({ challenge: 'zzz' }) })).status, 400);   // no challenge issued yet
  const lb = await s1.post('/api/passkey/login/begin'); assert.equal(lb.status, 200); assert.equal(lb.body.options.rpId, 't.example'); assert.equal(lb.body.options.allowCredentials[0].id, pk.id);
  assert.equal((await s1.post('/api/passkey/login/finish', { credential: pk.get(lb.body.options, { badSig: true }) })).status, 401);
  assert.equal((await s1.get('/api/workspaces')).status, 401);
  const lb2 = await s1.post('/api/passkey/login/begin'); const asr = pk.get(lb2.body.options);
  assert.equal((await s1.post('/api/passkey/login/finish', { credential: asr })).status, 200); assert.equal((await s1.get('/api/workspaces')).status, 200);
  const replay = c('14.0.0.3'); await replay.post('/api/login', { id: 'boss', password: 'owner password 123' }); await replay.post('/api/passkey/login/begin');
  assert.equal((await replay.post('/api/passkey/login/finish', { credential: asr })).status, 401);        // a captured answer cannot be replayed on a new challenge
  const other = new Authenticator(); const lb3 = await replay.post('/api/passkey/login/begin');
  assert.equal((await replay.post('/api/passkey/login/finish', { credential: other.get(lb3.body.options) })).status, 401);   // someone else's passkey
  const s2 = c('14.0.0.4'); await s2.post('/api/login', { id: 'boss', password: 'owner password 123' });
  const rc = await s2.post('/api/login/2fa', { recovery: fin.body.recovery[0] }); assert.equal(rc.status, 200); assert.equal(rc.body.recoveryLeft, 7);
  o.pk = pk; o.rc = fin.body.recovery; o.app = a5; globalThis.__pk = { o, pk, a5, c };
});
await t('passkeys: add and remove from the account panel (password needed), keep one second step, add an authenticator app, sessions drop on removal', async () => {
  const { o, pk, a5, c } = globalThis.__pk; const s = c('14.0.1.1'); const l = await s.post('/api/login', { id: 'boss', password: 'owner password 123' }); assert.equal(l.body.stage, 'second');
  const lb = await s.post('/api/passkey/login/begin'); assert.equal((await s.post('/api/passkey/login/finish', { credential: pk.get(lb.body.options) })).status, 200);
  const pk2 = new Authenticator({ alg: 'rs256' });
  assert.equal((await s.post('/api/passkey/register/begin', { password: 'wrong password 1' })).status, 403);
  const b = await s.post('/api/passkey/register/begin', { password: 'owner password 123' }); assert.equal(b.body.options.excludeCredentials[0].id, pk.id);
  const f = await s.post('/api/passkey/register/finish', { credential: pk2.create(b.body.options), name: 'Phone' }); assert.equal(f.status, 200); assert.equal(f.body.passkeys.length, 2);
  assert.equal((await s.post('/api/passkey/register/begin', { password: 'owner password 123' })).status, 200);     // (a begin with nothing finished is harmless)
  const lb2 = await c('14.0.1.2').post('/api/passkey/login/begin'); assert.equal(lb2.status, 401);
  const other = c('14.0.1.3'); await other.post('/api/login', { id: 'boss', password: 'owner password 123' }); const olb = await other.post('/api/passkey/login/begin');
  assert.equal((await other.post('/api/passkey/login/finish', { credential: pk2.get(olb.body.options) })).status, 200);         // the RSA passkey signs in too
  assert.equal((await s.post('/api/passkey/remove', { id: pk2.id, password: 'wrong password 1' })).status, 403);
  assert.equal((await s.post('/api/passkey/remove', { id: 'nope', password: 'owner password 123' })).status, 404);
  const rm = await s.post('/api/passkey/remove', { id: pk2.id, password: 'owner password 123' }); assert.equal(rm.status, 200); assert.equal(rm.body.passkeys.length, 1);
  assert.equal((await other.get('/api/workspaces')).status, 401);                                                  // removal signs out other devices
  assert.equal((await s.get('/api/workspaces')).status, 200);                                                      // this one stays
  assert.equal((await s.post('/api/passkey/remove', { id: pk.id, password: 'owner password 123' })).status, 409);   // the only second step
  const tb = await s.post('/api/totp/begin', { password: 'owner password 123' }); assert.equal(tb.status, 200); assert.match(tb.body.uri, /^otpauth:/);
  tick(31000); assert.equal((await s.post('/api/totp/confirm', { code: '000000' })).status, 400);
  assert.equal((await s.post('/api/totp/confirm', { code: codeAt(tb.body.secret, clock) })).status, 200); secrets.set('pkboss', tb.body.secret);
  /* replacing an app that is set up (lost, or never connected): the old one stays valid until the new code is confirmed, then old recovery codes and other sessions end */
  const oldSec = tb.body.secret; assert.equal((await s.post('/api/totp/begin', { password: 'wrong password 1' })).status, 403);
  const rb = await s.post('/api/totp/begin', { password: 'owner password 123' }); assert.equal(rb.status, 200); assert.notEqual(rb.body.secret, oldSec);
  assert.equal((await s.get('/api/me')).body.totp, true);
  const keep = c('14.0.1.8'); await keep.post('/api/login', { id: 'boss', password: 'owner password 123' }); tick(31000); assert.equal((await keep.post('/api/login/2fa', { code: codeAt(oldSec, clock) })).status, 200);   // old app still signs in meanwhile
  tick(31000); assert.equal((await s.post('/api/totp/confirm', { code: '000000' })).status, 400);
  assert.equal((await s.post('/api/totp/confirm', { code: codeAt(rb.body.secret, clock) })).status, 200);
  const rp = await s.post('/api/totp/begin', { password: 'owner password 123' }); tick(31000);
  const rc2 = await s.post('/api/totp/confirm', { code: codeAt(rp.body.secret, clock) }); assert.equal(rc2.status, 200); assert.equal(rc2.body.recovery.length, 8); assert.match(rc2.body.recovery[0], /^[A-Z0-9-]+$/i);
  tb.body.secret = rp.body.secret; secrets.set('pkboss', rp.body.secret);
  assert.equal((await keep.get('/api/workspaces')).status, 401);                                                    // the replacement signs out other devices
  assert.equal((await s.get('/api/workspaces')).status, 200);                                                       // this one stays
  assert.equal((await s.get('/api/me')).body.recoveryLeft, 8);
  const s3 = c('14.0.1.4'); const l3 = await s3.post('/api/login', { id: 'boss', password: 'owner password 123' }); assert.deepEqual(l3.body.methods, ['totp', 'passkey']);
  tick(31000); assert.equal((await s3.post('/api/login/2fa', { code: codeAt(oldSec, clock) })).status, 401);        // the replaced app no longer works
  assert.equal((await s3.post('/api/login/2fa', { recovery: 'AAAAA-AAAAA' })).status, 401);
  tick(31000); assert.equal((await s3.post('/api/login/2fa', { code: codeAt(tb.body.secret, clock) })).status, 200);
  assert.equal((await s.post('/api/2fa/recovery', { password: 'owner password 123', code: '000000' })).status, 403);   // authenticator code needed once the app exists
  tick(31000); const nr = await s.post('/api/2fa/recovery', { password: 'owner password 123', code: codeAt(tb.body.secret, clock) }); assert.equal(nr.status, 200); assert.equal(nr.body.recovery.length, 8);
  assert.equal((await s.post('/api/passkey/remove', { id: pk.id, password: 'owner password 123' })).status, 200);       // fine now: the app remains
  assert.equal((await s.post('/api/totp/remove', { password: 'owner password 123' })).status, 409);                 // but it is now the only one
  const me = (await s.get('/api/me')).body; assert.equal(me.passkeys.length, 0); assert.equal(me.totp, true);
  const lb4 = await c('14.0.1.5'); await lb4.post('/api/login', { id: 'boss', password: 'owner password 123' }); assert.equal((await lb4.post('/api/passkey/login/begin')).status, 400);   // no passkey left
  /* the account-owner tools: reset 2FA wipes passkeys too; the setup key recovery does as well */
  const pk3 = new Authenticator(); const b3 = await s.post('/api/passkey/register/begin', { password: 'owner password 123' }); await s.post('/api/passkey/register/finish', { credential: pk3.create(b3.body.options) });
  assert.equal((await s.get('/api/me')).body.passkeys.length, 1);
  assert.equal((await c('14.0.1.6').post('/api/recover', { setupKey: SETUP, username: 'boss', password: 'owner recovered 456' })).status, 200);
  assert.equal((await s.get('/api/workspaces')).status, 401);
  const rl = await c('14.0.1.7').post('/api/login', { id: 'boss', password: 'owner recovered 456' }); assert.equal(rl.body.stage, 'enroll');
  globalThis.__pk = null;
});
await t('passkey and authenticator guards: no second step is lost silently by the owner tools, TOTP codes cannot be reused with a passkey-only login, and 2FA-off mode has no such routes', async () => {
  const { createMemoryStore } = await import('../netlify/lib/store.mjs');
  const a6 = createApp({ store: createMemoryStore(), now: () => clock, secret: SECRET, setupKey: SETUP, mailer: null, twofa: true }); const c = ip => new Client(a6, ip);
  const o = c('14.1.0.1'); await o.post('/api/setup', { setupKey: SETUP, username: 'boss', displayName: 'Boss', email: 'b@g.example', password: 'owner password 123' });
  const pk = new Authenticator({ alg: 'ed25519' }); const b = await o.post('/api/passkey/register/begin', {}); assert.equal((await o.post('/api/passkey/register/finish', { credential: pk.create(b.body.options) })).status, 200);
  const un = await o.post('/api/owner/accounts', { email: 'u@g.example', displayName: 'U', password: 'temporary pass 12345' }); assert.equal(un.status, 200);
  const u = c('14.1.0.2'); await u.post('/api/login', { id: 'u@g.example', password: 'temporary pass 12345' }); const ub = await u.post('/api/passkey/register/begin', {}); const upk = new Authenticator();
  assert.equal((await u.post('/api/passkey/register/finish', { credential: upk.create(ub.body.options) })).status, 200);
  assert.equal((await o.patch('/api/owner/accounts/' + un.body.user.username, { reset2fa: true })).status, 200); assert.equal((await u.get('/api/workspaces')).status, 401);
  const l = await u.post('/api/login', { id: 'u@g.example', password: 'temporary pass 12345' }); assert.equal(l.body.stage, 'enroll'); assert.deepEqual(l.body.methods, []);
  const accts = (await o.get('/api/owner/accounts')).body.accounts; assert.deepEqual(accts.find(x => x.username === 'boss').methods, ['passkey']); assert.equal(accts.find(x => x.username === un.body.user.username).twofa, false);
  const off = createApp({ store: createMemoryStore(), now: () => clock, secret: SECRET, setupKey: SETUP, mailer: null, twofa: false }); const f = new Client(off, '14.1.0.3');
  assert.equal((await f.post('/api/passkey/login/begin')).status, 404); assert.equal((await f.post('/api/totp/begin', { password: 'x' })).status, 404);
});

if (blobsServer) { await blobsServer.stop(); fs.rmSync(blobsDir, { recursive: true, force: true }); }
console.log(`server: ${n} passed`);
