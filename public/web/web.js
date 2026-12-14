'use strict';
/* Orbweave web edition: sign-up and sign-in, two-step verification, workspaces, roles, review of changes, the admin pages and the Owner page.
   Loaded after the renderer scripts and before boot.js. Everything here only changes what is shown;
   the server decides what is allowed. */
(function () {
  const W = window.OrbWeb;
  const fmtTime = iso => { try { return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (_) { return iso || ''; } };
  const ago = iso => { const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000); if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; return fmtTime(iso); };
  /* what the signed-in person may do in the open workspace (the server decides; this only shapes the screens) */
  const acc = () => (W.ws && W.ws.access) || null;
  const isAdmin = () => !!(acc() && acc().admin);
  const canApprove = () => !!(acc() && acc().approve);
  const mode = () => W.guest ? 'read' : (W.ws ? W.mode() : 'read');
  const levelName = a => a ? (a.level === 'owner' ? 'Owner' : a.level === 'superadmin' ? 'Superadmin' : a.roleName) : '';
  const never = () => new Promise(() => {});
  const copyText = async t => { try { await navigator.clipboard.writeText(t); return true; } catch (_) { return false; } };
  const download = (name, text) => { const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' })), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 3000); };
  const spaced = s => String(s).replace(/(.{4})/g, '$1 ').trim();
  const clearHash = () => { try { history.replaceState(null, '', location.pathname); } catch (_) {} };

  /* ---------------------------------------------------------------- the front door */
  let loginEl = null;
  function loginShell() {
    if (!loginEl) { loginEl = document.createElement('div'); loginEl.id = 'login'; document.body.appendChild(loginEl); }
    loginEl.hidden = false; document.body.classList.add('locked'); return loginEl;
  }
  function hideLogin() { if (loginEl) loginEl.hidden = true; document.body.classList.remove('locked'); }
  /* One card on the sign-in backdrop. Resolves with what onSubmit returned on success, or { link: id } when a link below the form is pressed. */
  function showForm({ title, intro, fields = [], submit, note, links = [], onSubmit, wide }) {
    const el = loginShell();
    el.innerHTML = `<div class="lbox glass${wide ? ' wide' : ''}"><div class="logo"><b>ORBWEAVE</b><span>Enterprise</span></div><h2>${esc(title)}</h2>${intro ? `<div class="lintro">${intro}</div>` : ''}
      <form id="l-form" autocomplete="on" novalidate>${fields.map(f => `<label class="l" for="l-${f.id}">${esc(f.label)}</label><input class="f" id="l-${f.id}" name="${f.name || f.id}" type="${f.type || 'text'}" autocomplete="${f.ac || 'off'}" spellcheck="false" ${f.max ? `maxlength="${f.max}"` : ''} ${f.inputmode ? `inputmode="${f.inputmode}"` : ''} ${f.readonly ? 'readonly' : ''} value="${esc(f.value || '')}">`).join('')}
      <div class="lerr" id="l-err" role="alert"></div>${submit ? `<button class="btn primary lgo" type="submit" id="l-go">${esc(submit)}</button>` : ''}</form>
      ${links.length ? `<div class="llinks">${links.map(l => `<button type="button" class="lnk2" data-l="${l.id}">${esc(l.label)}</button>`).join('')}</div>` : ''}${note ? `<p class="lnote">${note}</p>` : ''}</div>`;
    const form = $('#l-form', el), err = $('#l-err', el), go = $('#l-go', el);
    setTimeout(() => { const f = $('input:not([readonly])', el); if (f) f.focus(); }, 30);
    return new Promise(res => {
      $$('[data-l]', el).forEach(b => b.addEventListener('click', () => res({ link: b.dataset.l })));
      form.addEventListener('submit', async ev => {
        ev.preventDefault(); err.textContent = ''; if (!go) return; go.disabled = true; const label = go.textContent; go.textContent = 'One moment…';
        const vals = Object.fromEntries(fields.map(f => [f.id, $('#l-' + f.id, el).value]));
        const out = await onSubmit(vals);
        go.disabled = false; go.textContent = label;
        if (out && out.error) { err.textContent = out.error; const pw = $('input[type=password]', el); if (pw && out.clear !== false) { pw.value = ''; pw.focus(); } return; }
        res(out || {});
      });
    });
  }
  const msgCard = (title, html, links) => showForm({ title, intro: html, links });

  async function getSession() {
    for (;;) {
      const s = await W.api('GET', '/session');
      if (s.status === 0) { await msgCard('Cannot reach the server', esc(s.body.error), [{ id: 'retry', label: 'Try again' }]); continue; }
      if (!s.ok) { await msgCard('Server problem', esc(s.body.error || 'The server returned an error.'), [{ id: 'retry', label: 'Try again' }]); continue; }
      W.minPw = s.body.minPassword || 12; W.twofa = !!s.body.twofa; return s.body;
    }
  }
  const signOutNow = async () => { await W.api('POST', '/logout', {}); };

  async function forcedChange(reason) {
    const r = await showForm({ title: 'Choose a new password', intro: esc(reason || 'The owner set your password. Choose your own before you continue.'),
      fields: [{ id: 'cur', label: 'Current password', type: 'password', ac: 'current-password' }, { id: 'n1', label: `New password (at least ${W.minPw || 12} characters)`, type: 'password', ac: 'new-password' }, { id: 'n2', label: 'Repeat the new password', type: 'password', ac: 'new-password' }],
      submit: 'Change password', links: [{ id: 'out', label: 'Sign out' }], onSubmit: async v => {
        if (v.n1 !== v.n2) return { error: 'The two new passwords do not match.' };
        const r = await W.api('POST', '/password', { current: v.cur, next: v.n1 });
        return r.ok ? { ok: true, user: r.body.user } : { error: r.body.error || 'Could not change the password.' };
      } });
    if (r.link === 'out') { await signOutNow(); location.reload(); await never(); }
    W.user = r.user;
  }

  /* passkeys (WebAuthn): the browser does the work, the server checks the result */
  const pkBuf = s => { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - s.length % 4) % 4); const bin = atob(s), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a.buffer; };
  const pkStr = b => { const a = new Uint8Array(b); let t = ''; for (const x of a) t += String.fromCharCode(x); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const pkSupported = () => !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);
  const pkError = e => e && e.name === 'NotAllowedError' ? 'The passkey was cancelled or timed out. Try again.' : e && e.name === 'InvalidStateError' ? 'That passkey is already registered on this device.' : e && e.name === 'SecurityError' ? 'This browser refused the passkey for this address.' : 'The passkey did not work: ' + ((e && e.message) || 'unknown error');
  async function pkCreate(o) {
    const c = await navigator.credentials.create({ publicKey: { ...o, challenge: pkBuf(o.challenge), user: { ...o.user, id: pkBuf(o.user.id) }, excludeCredentials: (o.excludeCredentials || []).map(x => ({ ...x, id: pkBuf(x.id) })) } });
    return { id: c.id, response: { clientDataJSON: pkStr(c.response.clientDataJSON), attestationObject: pkStr(c.response.attestationObject) }, transports: c.response.getTransports ? c.response.getTransports() : [] };
  }
  async function pkGet(o) {
    const c = await navigator.credentials.get({ publicKey: { ...o, challenge: pkBuf(o.challenge), allowCredentials: (o.allowCredentials || []).map(x => ({ ...x, id: pkBuf(x.id) })) } });
    return { id: c.id, response: { clientDataJSON: pkStr(c.response.clientDataJSON), authenticatorData: pkStr(c.response.authenticatorData), signature: pkStr(c.response.signature) } };
  }
  const deviceName = () => { const u = navigator.userAgent || ''; const b = /Firefox/.test(u) ? 'Firefox' : /Edg\//.test(u) ? 'Edge' : /Chrome/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'Browser'; const o = /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iPhone' : /Linux/.test(u) ? 'Linux' : ''; return (b + (o ? ' on ' + o : '')).slice(0, 40); };
  /* register a passkey: begin -> browser -> finish. Returns { ok, body } or { error } */
  async function registerPasskey(extra) {
    const b = await W.api('POST', '/passkey/register/begin', extra || {}); if (!b.ok) return { error: b.body.error || 'Could not start.', restart: !!b.body.restart };
    let cred; try { cred = await pkCreate(b.body.options); } catch (e) { return { error: pkError(e) }; }
    const f = await W.api('POST', '/passkey/register/finish', { credential: cred, name: deviceName() }); return f.ok ? { ok: true, body: f.body } : { error: f.body.error || 'The passkey was not accepted.', restart: !!f.body.restart };
  }
  async function loginPasskey() {
    const b = await W.api('POST', '/passkey/login/begin'); if (!b.ok) return { error: b.body.error || 'Could not start.', restart: !!b.body.restart };
    let cred; try { cred = await pkGet(b.body.options); } catch (e) { return { error: pkError(e) }; }
    const f = await W.api('POST', '/passkey/login/finish', { credential: cred }); return f.ok ? { ok: true } : { error: f.body.error || 'The passkey was not accepted.', restart: !!f.body.restart };
  }

  /* second step: the authenticator app, a passkey, or a recovery code */
  async function totpScreen(pre) {
    const methods = (pre && pre.methods) || ['totp'], hasT = methods.includes('totp'), hasP = methods.includes('passkey') && pkSupported(); let useRec = false, note = '';
    if (methods.includes('passkey') && !pkSupported() && !hasT) note = 'This browser cannot use passkeys. Use a recovery code, or open Orbweave in a browser that supports them.';
    for (;;) {
      const who = pre && pre.email ? ' (' + esc(pre.email) + ')' : '';
      const showCode = useRec || hasT;
      const intro = (note ? `<p class="wwarn">${esc(note)}</p>` : '') + (useRec ? '<p>Enter one of the recovery codes you saved when you set up. Each works once.</p>' : hasT && hasP ? `<p>Enter the 6-digit code from your authenticator app${who}, or use a passkey.</p>` : hasT ? `<p>Open your authenticator app and enter the 6-digit code for Orbweave${who}.</p>` : `<p>Confirm it is you with your passkey${who}: fingerprint, face, screen lock or security key.</p>`);
      const links = [];
      if (!useRec && hasP && hasT) links.push({ id: 'pk', label: 'Use a passkey instead' });
      if (!useRec) links.push({ id: 'toggle', label: 'I lost my device: use a recovery code' }); else links.push({ id: 'toggle', label: hasT ? 'Use the authenticator app' : 'Use my passkey' });
      links.push({ id: 'back', label: 'Back to sign in' });
      const r = await showForm({ title: 'Second step', intro,
        fields: showCode ? [useRec ? { id: 'c', label: 'Recovery code', max: 12 } : { id: 'c', label: '6-digit code', ac: 'one-time-code', inputmode: 'numeric', max: 7 }] : [], submit: showCode ? 'Continue' : (hasP ? 'Use my passkey' : ''), links,
        onSubmit: async v => {
          if (!showCode) { const k = await loginPasskey(); if (k.ok) return { ok: true }; if (k.restart) return { ok: true, restart: true }; return { error: k.error }; }
          const r = await W.api('POST', '/login/2fa', useRec ? { recovery: v.c } : { code: v.c }); if (r.ok) return { ok: true, left: r.body.recoveryLeft }; if (r.body.restart) return { ok: true, restart: true }; return { error: r.body.error || 'That did not work.' }; } });
      if (r.link === 'toggle') { useRec = !useRec; note = ''; continue; }
      if (r.link === 'pk') { const k = await loginPasskey(); if (k.ok || k.restart) return; note = k.error; continue; }
      if (r.link === 'back') { await signOutNow(); return; }
      if (r.left !== undefined && r.left <= 2) setTimeout(() => toast(r.left ? `Only ${r.left} recovery code${r.left === 1 ? '' : 's'} left. Make new ones under Account.` : 'That was your last recovery code. Make new ones under Account.', { warn: true, ms: 10000 }), 1500);
      return;
    }
  }
  const codesHTML = codes => `<div class="rcodes">${codes.map(c => `<code>${esc(c)}</code>`).join('')}</div>`;
  async function enrollScreen() {
    let note = '';
    for (;;) {
      const el = loginShell(), canPk = pkSupported();
      el.innerHTML = `<div class="lbox glass wide"><div class="logo"><b>ORBWEAVE</b><span>Enterprise</span></div><h2>Choose your second step</h2>
        <div class="lintro"><p>Every sign-in needs a second step after the password, so a stolen password alone is not enough. Pick one now. You can add the other later under Account.</p>${note ? `<p class="wwarn">${esc(note)}</p>` : ''}</div>
        <div class="choice"><button class="btn primary lgo" data-c="pk" ${canPk ? '' : 'disabled'}>Use a passkey</button><p class="muted sm">Fingerprint, face, screen lock or a security key. Nothing to type. ${canPk ? '' : 'This browser does not support passkeys.'}</p>
        <button class="btn lgo" data-c="app">Use an authenticator app</button><p class="muted sm">Google Authenticator, Microsoft Authenticator, 1Password, Authy and similar: a 6-digit code every time you sign in.</p></div>
        <div class="llinks"><button type="button" class="lnk2" data-c="out">Cancel and sign out</button></div></div>`;
      const pick = await new Promise(res => $$('[data-c]', el).forEach(b => b.addEventListener('click', () => res(b.dataset.c))));
      if (pick === 'out') { await signOutNow(); return; }
      if (pick === 'pk') {
        const r = await registerPasskey(); if (r.ok) { await recoveryScreen(r.body.recovery); return; }
        if (r.restart) { await signOutNow(); await msgCard('Sign in again', esc(r.error || 'Your sign-in expired.'), [{ id: 'ok', label: 'Back to sign in' }]); return; }
        note = r.error; continue;
      }
      const done = await enrollApp(); if (done !== 'choice') return;
    }
  }
  async function enrollApp() {
    const b = await W.api('POST', '/2fa/begin');
    if (!b.ok) { await signOutNow(); await msgCard('Sign in again', esc(b.body.error || 'Your sign-in expired.'), [{ id: 'ok', label: 'Back to sign in' }]); return; }
    const qr = window.OrbQR ? (() => { try { return OrbQR.svg(b.body.uri, { label: 'Authenticator set-up code' }); } catch (_) { return ''; } })() : '';
    const r = await showForm({ title: 'Set up two-step verification', wide: true,
      intro: `<p>Every sign-in needs a code from an app on your phone, so a stolen password alone is not enough.</p><ol class="steps"><li>Install an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy…).</li><li>Add an account in it: scan the picture, or type the key by hand.</li><li>Enter the 6-digit code it shows below.</li></ol>
        <div class="qrbox">${qr ? `<div class="qr">${qr}</div>` : ''}<div><div class="muted sm">Key for typing by hand</div><code class="skey" id="l-skey">${esc(spaced(b.body.secret))}</code></div></div>`,
      fields: [{ id: 'c', label: '6-digit code from the app', ac: 'one-time-code', inputmode: 'numeric', max: 7 }], submit: 'Turn on two-step verification', links: [{ id: 'back', label: 'Choose a different second step' }],
      onSubmit: async v => { const r = await W.api('POST', '/2fa/confirm', { code: v.c }); if (r.ok) return { ok: true, recovery: r.body.recovery }; if (r.body.restart || r.body.restart2fa) return { ok: true, restart: true }; return { error: r.body.error || 'That code did not work.', clear: false }; } });
    if (r.link === 'back') return 'choice';
    if (r.recovery) await recoveryScreen(r.recovery);
  }
  async function recoveryScreen(codes) {
    const el = loginShell(); const text = 'Orbweave recovery codes\nEach code works once. Keep them somewhere safe.\n\n' + codes.join('\n') + '\n';
    el.innerHTML = `<div class="lbox glass wide"><div class="logo"><b>ORBWEAVE</b><span>Enterprise</span></div><h2>Save your recovery codes</h2>
      <div class="lintro"><p>If you lose your phone, each of these lets you in once. They are shown <b>only now</b>.</p>${codesHTML(codes)}</div>
      <div class="llinks"><button type="button" class="lnk2" data-l="copy">Copy</button><button type="button" class="lnk2" data-l="dl">Download as a text file</button></div>
      <label class="chk ack"><input type="checkbox" id="l-ack"> I have stored these codes somewhere safe</label><button class="btn primary lgo" id="l-go" disabled>Continue</button></div>`;
    await new Promise(res => {
      $('#l-ack', el).onchange = e => { $('#l-go', el).disabled = !e.target.checked; };
      $('#l-go', el).onclick = () => res();
      $('[data-l="copy"]', el).onclick = async e => { e.target.textContent = (await copyText(codes.join('\n'))) ? 'Copied' : 'Copy failed: select and copy by hand'; };
      $('[data-l="dl"]', el).onclick = () => download('orbweave-recovery-codes.txt', text);
    });
  }

  /* the screens for someone who is not signed in: sign in, create an account, confirm the address, reset a password, answer an invitation */
  async function publicScreen(v, s) {
    const goLogin = (msg, id) => ({ name: 'login', msg, id });
    if (v.name === 'login') {
      const r = await showForm({ title: 'Sign in', intro: esc(v.msg || ''), fields: [{ id: 'id', label: 'Email', ac: 'username', max: 254, value: v.id || '' }, { id: 'p', label: 'Password', type: 'password', ac: 'current-password' }], submit: 'Continue',
        links: [],
        note: s.signup === 'closed' ? 'New accounts are switched off on this site.' : 'Accounts are by invitation: open the invitation link you were sent, or ask the site owner for an account. Forgot your password? The site owner can reset it for you.',
        onSubmit: async x => { const r = await W.api('POST', '/login', { id: x.id, password: x.p }); return r.ok ? { ok: true } : { error: r.body.error || 'Could not sign in.' }; } });
      return v;
    }
    if (v.name === 'invite') {
      const tok = v.token, pv = await W.api('GET', '/invite/' + encodeURIComponent(tok));
      if (!pv.ok) { await msgCard('This invitation is not valid any more', 'It may have expired (invitations last 14 days) or been withdrawn. Ask the person who invited you to send a new one.', [{ id: 'go', label: 'Go to sign in' }]); clearHash(); return goLogin(); }
      const r = await showForm({ title: `Join ${pv.body.workspace}`, intro: `<b>${esc(pv.body.by)}</b> invited you to <b>${esc(pv.body.workspace)}</b> as <b>${esc(pv.body.role)}</b>. Create your account to accept: the invitation link is what lets you in, so no code is sent anywhere.`,
        fields: [{ id: 'e', label: 'Email address', value: pv.body.email, readonly: true }, { id: 'd', label: 'Your name', ac: 'name', max: 60 }, { id: 'p', label: `Choose a password (at least ${W.minPw || 12} characters)`, type: 'password', ac: 'new-password' }, { id: 'p2', label: 'Repeat the password', type: 'password', ac: 'new-password' }], submit: 'Create my account', links: [{ id: 'have', label: 'I already have an account' }],
        onSubmit: async x => { if (x.p !== x.p2) return { error: 'The two passwords do not match.' }; const a = await W.api('POST', '/signup', { email: pv.body.email, displayName: x.d, invite: tok }); if (!a.ok) return { error: a.body.error || 'Could not create the account.', clear: false };
          const j = await W.api('POST', '/join', { email: pv.body.email, invite: tok, password: x.p }); return j.ok ? { ok: true } : { error: j.body.error || 'Could not create the account.', clear: false }; } });
      clearHash(); if (r.link === 'have') return goLogin('Sign in with your existing account: you are added to the workspace automatically.'); return goLogin('Your account is ready. Sign in to finish setting it up.', pv.body.email);
    }
    return goLogin();
  }
  async function setupScreen() {
    await showForm({ title: 'Set up Orbweave', intro: 'This is the first start. Create the owner account: it sees and controls everything on this site. You need the setup key you stored in Netlify as <b>SETUP_KEY</b>.',
      fields: [{ id: 'key', label: 'Setup key', type: 'password' }, { id: 'u', label: 'Username (lower-case letters, digits, . - _)', ac: 'username', max: 32 }, { id: 'd', label: 'Your name', ac: 'name', max: 60 }, { id: 'e', label: 'Your email address', type: 'email', ac: 'email', max: 254 },
        { id: 'p', label: `Password (at least ${W.minPw || 12} characters)`, type: 'password', ac: 'new-password' }, { id: 'p2', label: 'Repeat the password', type: 'password', ac: 'new-password' }],
      submit: 'Create the owner account', onSubmit: async v => {
        if (v.p !== v.p2) return { error: 'The two passwords do not match.' };
        const r = await W.api('POST', '/setup', { setupKey: v.key, username: v.u, displayName: v.d, email: v.e, password: v.p });
        return r.ok ? { ok: true } : { error: r.body.error || 'Setup failed.', clear: false };
      } });
  }
  /* view-only link: no sign-in at all */
  async function guestGate(token) {
    const r = await W.api('GET', '/shared/' + encodeURIComponent(token));
    if (!r.ok) { await msgCard('This link is not valid any more', esc(r.body.error || 'Ask the person who shared it for a new link.'), [{ id: 'go', label: 'Go to sign in' }]); clearHash(); location.reload(); await never(); }
    W.guest = token; W.guestWs = r.body.id; W.user = { username: 'guest', displayName: 'Guest', email: '', isGuest: true }; hideLogin();
  }
  const hm = /^#invite=(.+)$/.exec(location.hash); let hashInvite = hm ? hm[1] : '';   // used once: a later sign-in (expired session) must not show the invitation again
  async function gateLoop(message) {
    let s = await getSession(), v = hashInvite ? { name: 'invite', token: hashInvite } : { name: 'login', msg: message || '' }; hashInvite = '';
    for (let guard = 0; guard < 200; guard++) {
      if (s.user) {
        W.user = s.user;
        if (s.user.mustChange) { await forcedChange(); s = await getSession(); continue; }
        hideLogin(); return;
      }
      if (s.pre) { if (s.pre.stage === 'enroll') await enrollScreen(); else await totpScreen(s.pre); s = await getSession(); if (!s.user && !s.pre) v = { name: 'login', msg: '' }; continue; }
      if (s.setupNeeded) { await setupScreen(); s = await getSession(); continue; }
      v = await publicScreen(v, s); s = await getSession();
    }
  }
  async function authGate() {
    const g = /^#view=(.+)$/.exec(location.hash); if (g) return guestGate(g[1]);
    return gateLoop('');
  }
  W.authGate = authGate;

  let relogging = false;
  W.on('authlost', async () => {
    if (relogging || !W.user || W.guest) return; relogging = true;
    const who = W.user.username;
    await gateLoop('Your session ended. Sign in again; anything you had not saved is kept on this page.');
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
      <div class="cs">${esc(D.headline(c.stats || {}, canApprove() ? (c.authorName || c.author) : 'You'))}</div><div class="chips">${chips(c.stats)}</div><div class="cg">${canApprove() ? 'Review' : 'See'} ›</div></div>`;
    const drow = c => `<div class="crow"><div class="cm"><b>${esc(c.authorName || c.author)}</b> <span class="muted">@${esc(c.author)}</span></div><div class="cs">${esc(c.summary)}</div><div class="cd muted">${esc(c.status)}${c.decidedBy ? ' by @' + esc(c.decidedBy) : ''}${c.decidedAt ? ' · ' + esc(ago(c.decidedAt)) : ''}${c.comment ? ' · “' + esc(c.comment) + '”' : ''}</div></div>`;
    setBody(`<div class="wsc"><h4>${canApprove() ? 'Waiting for a decision' : 'Waiting for review'}</h4>${open.length ? open.map(orow).join('') : '<p class="muted">Nothing is waiting.</p>'}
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
    review = { id, c, view, confl, already, selected: new Set(c.ops.map(o => o.i).filter(i => !confl.has(i))), grp: D.groups(view), mode: 'changes', focus: '', readonly: !canApprove() };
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
          ${ents.length ? `<h4>Entries and connections</h4>${ents.map(x => x.html).join('')}` : ''}${others.length ? `<h4>Categories, connection types, filters, viewpoints and settings</h4>${others.map(x => x.html).join('')}` : ''}</div></div>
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
  const ACT = { signup: 'created an account', '2fa-enrolled': 'turned on two-step verification', '2fa-failed': 'failed a two-step check', 'password-reset': 'reset their password', 'passkey-added': 'added a passkey', 'passkey-removed': 'removed a passkey', 'totp-added': 'set up an authenticator app', 'totp-replaced': 'replaced the authenticator app', 'totp-removed': 'removed the authenticator app', 'owner-recover': 'recovered the owner account', 'role-create': 'created a role', 'role-update': 'changed a role', 'role-delete': 'deleted a role', 'member-role': 'changed someone\u2019s role', 'member-remove': 'removed someone', 'member-leave': 'left the workspace', 'member-add': 'added someone', 'ws-transfer': 'handed the workspace over', invite: 'invited someone', 'invite-link': 'sent a view-only link', 'invite-revoke': 'withdrew an invitation', 'link-revoke': 'withdrew a view-only link', 'invite-accepted': 'accepted an invitation', settings: 'changed the site settings', 'user-create': 'created an account', 'user-update': 'changed an account', 'user-delete': 'deleted an account', login: 'signed in', 'login-failed': 'failed sign-in', setup: 'created the owner account', save: 'saved changes', 'ws-create': 'created a workspace', 'ws-rename': 'renamed a workspace', 'ws-delete': 'deleted a workspace', 'ws-restore': 'restored an earlier version', 'change-submit': 'sent changes for review', 'change-approve': 'approved changes', 'change-reject': 'rejected changes', 'change-withdraw': 'withdrew changes', 'user-create': 'created a user', 'user-update': 'changed a user', 'user-delete': 'deleted a user', 'password-change': 'changed their password' };
  function activityHTML(events, intro) {
    const rows = events.map(e => {
      let more = '';
      if (e.summary) more += esc(e.summary);
      if (e.target) more += (more ? ' \u00b7 ' : '') + esc(e.target) + (e.role ? ' as ' + esc(e.role) : '') + (e.changes ? ' (' + esc(e.changes.join(', ')) + ')' : '');
      else if (e.role) more += (more ? ' \u00b7 ' : '') + esc(e.role);
      if (e.detail) more += (more ? ' \u00b7 ' : '') + esc(e.detail);
      if (e.author && !e.summary) more += 'by @' + esc(e.author);
      if (e.author && e.summary) more += ' \u00b7 from @' + esc(e.author);
      if (e.comment) more += ' \u00b7 \u201c' + esc(e.comment) + '\u201d';
      if (e.skipped) more += ' \u00b7 ' + e.skipped + ' not applicable';
      return `<tr><td class="nw">${esc(fmtTime(e.t))}</td><td class="nw"><b>${esc(e.by || '?')}</b>${e.owner ? ' <span class="rb">owner</span>' : ''}</td><td>${esc(ACT[e.action] || e.action)}${e.wsName ? ` <span class="muted">\u00b7 ${esc(e.wsName)}</span>` : ''}${more ? `<div class="muted sm">${more}</div>` : ''}</td></tr>`;
    }).join('');
    return `<p class="muted">${intro}</p><table class="wt"><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody>${rows || '<tr><td colspan="3" class="muted">Nothing yet.</td></tr>'}</tbody></table>`;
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

  /* ---------------------------------------------------------------- the workspace admin page (Superadmin / Admin) */
  const PERM_ROWS = [['create', 'Add entries'], ['update', 'Edit entries and their connections'], ['delete', 'Delete entries'], ['structure', 'Change categories, connection types, filters, viewpoints and settings'], ['approve', 'Approve or reject other people’s changes']];
  let adm = { tab: 'people', data: null };
  const admTitle = () => { const a = acc(); return (a.level === 'owner' ? 'Owner view' : a.level === 'superadmin' ? 'Superadmin' : 'Admin') + ' · ' + (store.name || ''); };
  async function openAdmin(tab) {
    if (!store.file || !isAdmin()) { toast('Open a workspace you manage first.', { warn: true }); return; }
    adm.tab = tab || adm.tab || 'people'; openPanel(admTitle(), { wide: true }); await renderAdmin();
  }
  const permBoxes = (p, idp) => `<div class="pgrid">${PERM_ROWS.map(([k, l]) => `<label class="chk"><input type="checkbox" data-perm="${k}" ${p[k] ? 'checked' : ''}> ${esc(l)}</label>`).join('')}
    <label class="chk need"><input type="checkbox" data-perm="needsApproval" ${p.needsApproval ? 'checked' : ''}> <b>Their changes wait for approval</b> <span class="muted sm">Otherwise what they are allowed to do is saved straight away.</span></label></div>`;
  const readPerms = root => Object.fromEntries($$('[data-perm]', root).map(x => [x.dataset.perm, x.checked]));
  async function renderAdmin() {
    const r = await W.api('GET', wsPath('/access')); if (!r.ok) return setBody(errBox(r.body.error || 'Could not load the people of this workspace.'));
    const d = adm.data = r.body, me = W.user.username, a = acc();
    const tabs = [['people', 'People'], ['roles', 'Roles'], ['activity', 'Activity'], ['versions', 'Versions'], ['workspace', 'Workspace']];
    let body = '';
    if (adm.tab === 'people') {
      const roleOpts = (cur, forInvite) => [...(a.canAppoint ? [['admin', 'Admin']] : []), ...d.roles.map(x => [x.id, x.name])].map(([v, n]) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(n)}</option>`).join('') + (forInvite ? '<option value="link">View-only link (no account needed)</option>' : '');
      const rows = d.members.map(m => {
        const self = m.username === me, sup = m.role === 'superadmin', locked = sup || self || (a.level === 'admin' && m.role === 'admin');
        return `<tr class="${m.disabled ? 'dis' : ''}"><td><b>${esc(m.displayName)}</b>${self ? ' <span class="muted sm">you</span>' : ''}<div class="muted sm">${esc(m.email || '@' + m.username)}</div></td>
          <td>${locked ? `<span class="rb ${sup ? 'sup' : ''}">${esc(m.roleName)}</span>` : `<select class="f sm" data-w="mrole" data-u="${esc(m.username)}">${roleOpts(m.role)}</select>`}</td>
          <td class="ra">${a.canAppoint && !sup && !m.disabled ? `<button class="btn sm" data-w="mkSuper" data-u="${esc(m.username)}" data-n="${esc(m.displayName)}">Make superadmin…</button> ` : ''}${locked ? '' : `<button class="btn sm ghost" data-w="mdrop" data-u="${esc(m.username)}" data-n="${esc(m.displayName)}">Remove…</button>`}</td></tr>`;
      }).join('');
      const inv = d.invites.map(i => `<tr><td>${esc(i.email)}</td><td>${esc(i.roleName)}</td><td class="muted sm nw">expires ${esc(fmtTime(i.exp))}</td><td class="ra"><button class="btn sm ghost" data-w="irevoke" data-i="${esc(i.id)}">Withdraw</button></td></tr>`).join('');
      const lnk = d.links.map(i => `<tr><td>${esc(i.email)}</td><td>View only, no account</td><td class="muted sm nw">expires ${esc(fmtTime(i.exp))}</td><td class="ra"><button class="btn sm ghost" data-w="irevoke" data-i="${esc(i.id)}">Switch off</button></td></tr>`).join('');
      body = `<h4>Invite someone</h4><div class="uform inv"><div><label class="l" for="iv-e">Email address</label><input class="f" id="iv-e" type="email" maxlength="254" autocomplete="off" spellcheck="false"></div>
          <div><label class="l" for="iv-r">They can</label><select class="f" id="iv-r">${roleOpts(d.roles.find(x => x.name === 'Editor') ? d.roles.find(x => x.name === 'Editor').id : '', true)}</select></div>
          <div class="go"><button class="btn primary" data-w="invite">Send invitation</button></div></div>
        <p class="muted sm" id="iv-help"></p>
        <h4>People with access (${d.members.length})</h4><table class="wt"><thead><tr><th>Person</th><th>Role</th><th></th></tr></thead><tbody>${rows}</tbody></table>
        ${d.invites.length ? `<h4>Waiting to join</h4><table class="wt"><tbody>${inv}</tbody></table>` : ''}${d.links.length ? `<h4>View-only links</h4><table class="wt"><tbody>${lnk}</tbody></table>` : ''}`;
    } else if (adm.tab === 'roles') {
      body = `<p class="muted">A role says what the people who hold it can do in <b>this</b> workspace. Everyone with a role can look at the workspace. Admins and the superadmin can always do everything.</p>
        ${d.roles.map(x => `<div class="rolecard" data-role="${esc(x.id)}"><div class="rl1"><input class="f" data-f="rname" maxlength="40" value="${esc(x.name)}" aria-label="Role name"><span class="muted sm">${x.members} ${x.members === 1 ? 'person' : 'people'}</span></div>${permBoxes(x.perms)}
          <div class="rl2"><button class="btn sm primary" data-w="rsave" data-r="${esc(x.id)}">Save this role</button><button class="btn sm ghost" data-w="rdel" data-r="${esc(x.id)}" data-n="${esc(x.name)}">Delete…</button></div></div>`).join('')}
        <h4>New role</h4><div class="rolecard" id="newrole"><div class="rl1"><input class="f" id="nr-n" maxlength="40" placeholder="For example: Reviewer, Contributor, Auditor" aria-label="New role name"></div>${permBoxes({ needsApproval: true, update: true, create: true })}<div class="rl2"><button class="btn sm primary" data-w="rnew">Create the role</button></div></div>`;
    } else if (adm.tab === 'activity') {
      const e = await W.api('GET', wsPath('/audit?limit=200')); body = e.ok ? activityHTML(e.body.events, 'The most recent 200 events in this workspace.') : errBox(e.body.error || 'Could not load the activity.');
    } else if (adm.tab === 'versions') { return openHistory(); }
    else {
      body = `<h4>Name</h4><div class="uform"><div><label class="l" for="wn">Workspace name</label><input class="f" id="wn" maxlength="80" value="${esc(store.name || '')}"></div><div class="go"><button class="btn" data-w="wsrename">Rename</button></div></div>
        ${a.canAppoint ? `<h4>Hand the workspace over</h4><p class="muted sm">The new superadmin must already have access. You become an admin.</p><div class="uform"><div><label class="l" for="ho">New superadmin</label><select class="f" id="ho">${d.members.filter(m => m.role !== 'superadmin' && !m.disabled).map(m => `<option value="${esc(m.username)}">${esc(m.displayName)} (${esc(m.email || m.username)})</option>`).join('')}</select></div><div class="go"><button class="btn" data-w="handover">Hand over…</button></div></div>` : ''}
        ${a.canDelete ? `<h4>Danger</h4><button class="btn ghost" data-w="wsdelete2">Delete this workspace…</button>` : ''}`;
    }
    setBody(`<div class="wsc"><div class="ptabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" data-w="atab" data-t="${k}" class="${adm.tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>${body}</div>`);
    const h = $('#iv-help'); if (h) ivHelp();
  }
  function ivHelp() {
    const sel = $('#iv-r'), h = $('#iv-help'); if (!sel || !h) return; const v = sel.value;
    h.textContent = v === 'link' ? 'They get a private link by email. They can look at the workspace but not change anything, and need no account. Anyone who gets the link can view it, so you can switch it off here at any time.' : v === 'admin' ? 'They need an account (we help them make one). Admins can do everything here except delete the workspace or appoint admins.'
      : 'They need an account: if they have none, the email leads them through making one, and they join this workspace straight away.';
  }
  async function adminAct(k, a) {
    const reload = () => renderAdmin();
    if (k === 'atab') { adm.tab = a.dataset.t; return renderAdmin(); }
    if (k === 'invite') {
      const email = $('#iv-e').value.trim(), role = $('#iv-r').value; if (!email) { toast('Enter an email address.', { warn: true }); return; }
      const r = await W.api('POST', wsPath('/invites'), { email, role }); if (!r.ok) { toast(r.body.error || 'Could not invite.', { warn: true, ms: 6000 }); return; }
      if (r.body.manual) { await showDlg({ title: 'No email was sent', msg: 'No mail service is connected (or it failed), so nothing left the server. Send this link to them yourself. It is also in the Owner page, under Outbox.', fields: [{ id: 'l', label: 'Link', value: r.body.link || '(the person already has an account and has been added)' }], buttons: [{ id: 'ok', label: 'Done', primary: true }] }); }
      else toast(r.body.status === 'added' ? 'Added. They were told by email.' : r.body.status === 'link' ? 'Link sent.' : 'Invitation sent.');
      return reload();
    }
    if (k === 'irevoke') { const r = await W.api('DELETE', wsPath('/invites/' + encodeURIComponent(a.dataset.i))); toast(r.ok ? 'Withdrawn.' : (r.body.error || 'Could not withdraw.'), { warn: !r.ok }); return reload(); }
    if (k === 'mdrop') { const d = await showDlg({ title: 'Remove ' + a.dataset.n, msg: 'They lose access to this workspace at once, and any changes of theirs that were waiting for review are dropped.', buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Remove', primary: true }] }); if (!d) return; const r = await W.api('DELETE', wsPath('/members/' + encodeURIComponent(a.dataset.u))); toast(r.ok ? 'Removed.' : (r.body.error || 'Could not remove.'), { warn: !r.ok }); return reload(); }
    if (k === 'mkSuper' || k === 'handover') {
      const u = k === 'handover' ? $('#ho').value : a.dataset.u, n = k === 'handover' ? $('#ho').selectedOptions[0].textContent : a.dataset.n; if (!u) return;
      const d = await showDlg({ title: 'Make ' + n + ' the superadmin', msg: 'They get full control of this workspace, including deleting it and appointing admins. You become an admin. Only they can undo this.', buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Hand over', primary: true }] }); if (!d) return;
      const r = await W.api('POST', wsPath('/transfer'), { to: u }); if (!r.ok) { toast(r.body.error || 'Could not hand over.', { warn: true }); return; }
      toast('Done.'); await reloadFromDisk(true); updateAll(); if (!isAdmin()) return closePanel(); setTitle(admTitle()); return reload();
    }
    if (k === 'rsave') {
      const card = a.closest('.rolecard'); const r = await W.api('PATCH', wsPath('/roles/' + encodeURIComponent(a.dataset.r)), { name: $('[data-f="rname"]', card).value, perms: readPerms(card) });
      toast(r.ok ? 'Role saved. It applies to everyone who holds it, straight away.' : (r.body.error || 'Could not save.'), { warn: !r.ok, ms: 6000 }); return reload();
    }
    if (k === 'rdel') { const d = await showDlg({ title: 'Delete the role ' + a.dataset.n, msg: 'Nobody holds it right now. This cannot be undone.', buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Delete', primary: true }] }); if (!d) return; const r = await W.api('DELETE', wsPath('/roles/' + encodeURIComponent(a.dataset.r))); toast(r.ok ? 'Deleted.' : (r.body.error || 'Could not delete.'), { warn: !r.ok, ms: 6000 }); return reload(); }
    if (k === 'rnew') { const card = $('#newrole'); const r = await W.api('POST', wsPath('/roles'), { name: $('#nr-n').value, perms: readPerms(card) }); if (!r.ok) { toast(r.body.error || 'Could not create the role.', { warn: true, ms: 6000 }); return; } toast('Role created.'); return reload(); }
    if (k === 'wsrename') { const n = $('#wn').value.trim(); if (!n) return; const r = await W.api('PATCH', wsPath(), { name: n }); if (!r.ok) { toast(r.body.error || 'Could not rename.', { warn: true }); return; } store.name = n; if (W.ws) W.ws.name = n; document.title = n + ' · Orbweave'; setTitle(admTitle()); toast('Renamed.'); return; }
    if (k === 'wsdelete2') { closePanel(); return dataAction('wsdelete'); }
  }

  /* ---------------------------------------------------------------- the Owner page */
  let own = { tab: 'overview' };
  const genPw = () => { const c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', a = new Uint32Array(16); crypto.getRandomValues(a); return [...a].map(n => c[n % c.length]).join(''); };
  async function openOwner(tab) { if (!W.user || !W.user.isOwner) return; own.tab = tab || own.tab || 'overview'; openPanel('Owner', { wide: true }); await renderOwner(); }
  async function renderOwner() {
    const tabs = [['overview', 'Overview'], ['accounts', 'Accounts'], ['workspaces', 'Workspaces'], ['outbox', 'Outbox'], ['activity', 'Activity']]; let body = '';
    if (own.tab === 'overview') {
      const r = await W.api('GET', '/owner/overview'); if (!r.ok) return setBody(errBox(r.body.error || 'Could not load.'));
      const o = r.body, st = o.settings;
      body = `<div class="stats"><div><b>${o.accounts}</b><span>accounts</span></div><div><b>${o.workspaces}</b><span>workspaces</span></div><div><b>${o.pending}</b><span>invitations not accepted</span></div><div><b>${o.outbox}</b><span>unsent messages</span></div></div>
        <h4>Email</h4>${o.mail ? `<p>Sending through <b>${esc(o.mail.kind)}</b> from <b>${esc(o.mail.from || '(no sender set)')}</b>.</p><div class="uform"><div><label class="l" for="tm">Send a test message to</label><input class="f" id="tm" type="email" value="${esc(W.user.email)}"></div><div class="go"><button class="btn" data-w="otest">Send a test</button></div></div><p class="muted sm" id="tmr"></p>`
          : `<div class="wwarn">No mail service is connected, which is fine: no sign-in step needs email. Invitations are not emailed; they wait in the <button class="lnk" data-w="otab" data-t="outbox">Outbox</button>, where you copy the link and pass it on by hand. Connecting Resend or Brevo (see SETUP.md) only makes invitations arrive by email.</div>`}
        <h4>Who can create an account</h4><div class="uform"><div><label class="l" for="os">Sign-up</label><select class="f" id="os"><option value="invite" ${st.signup === 'invite' ? 'selected' : ''}>By invitation only</option><option value="closed" ${st.signup === 'closed' ? 'selected' : ''}>Nobody (only you add accounts; invitation links stop working)</option></select></div>
          <div><label class="l" for="om">Workspaces per person</label><input class="f" id="om" type="number" min="1" max="100" value="${st.maxWorkspaces}"></div><div class="go"><button class="btn primary" data-w="osave">Save</button></div></div>
        <p class="muted sm">${W.twofa ? 'Every account needs two-step verification. ' : ''}Each workspace is stored on this site (Netlify Blobs); there is no per-person storage limit besides about 4.5 MB per workspace and the number above.</p>`;
    } else if (own.tab === 'accounts') {
      const r = await W.api('GET', '/owner/accounts'); if (!r.ok) return setBody(errBox(r.body.error || 'Could not load.'));
      const rows = r.body.accounts.map(u => { const self = u.username === W.user.username;
        return `<tr class="${u.disabled ? 'dis' : ''}"><td><b>${esc(u.displayName)}</b> ${u.isOwner ? '<span class="rb sup">owner</span>' : ''}${self ? ' <span class="muted sm">you</span>' : ''}<div class="muted sm">${esc(u.email || 'no email yet')} · @${esc(u.username)}${u.legacyRole ? ' · was ' + esc(u.legacyRole) : ''}</div></td>
          <td class="sm">${u.pending ? '<span class="tagw">invitation not accepted</span>' : u.disabled ? '<span class="tagw">disabled</span>' : 'active'}<div class="muted">${u.pending || !W.twofa ? '' : (u.twofa ? (u.methods || []).map(m => m === 'totp' ? 'authenticator app' : 'passkey').join(' + ') : '2FA not set up')}${u.workspaces ? ' · ' + u.workspaces + ' workspace' + (u.workspaces === 1 ? '' : 's') : ''}</div></td>
          <td class="ra">${self ? '' : `${W.twofa && u.twofa ? `<button class="btn sm" data-w="ou" data-do="2fa" data-u="${esc(u.username)}">Reset 2FA…</button> ` : ''}<button class="btn sm" data-w="ou" data-do="pw" data-u="${esc(u.username)}">Reset password…</button> <button class="btn sm" data-w="ou" data-do="own" data-u="${esc(u.username)}" data-v="${u.isOwner ? 0 : 1}">${u.isOwner ? 'Remove owner' : 'Make owner'}</button> <button class="btn sm" data-w="ou" data-do="dis" data-u="${esc(u.username)}" data-v="${u.disabled ? 0 : 1}">${u.disabled ? 'Enable' : 'Disable'}</button> <button class="btn sm ghost" data-w="ou" data-do="del" data-u="${esc(u.username)}">Delete…</button>`}</td></tr>`; }).join('');
      body = `<h4>Add an account</h4><div class="uform"><div><label class="l" for="na-e">Email</label><input class="f" id="na-e" type="email" maxlength="254" autocomplete="off"></div><div><label class="l" for="na-d">Name</label><input class="f" id="na-d" maxlength="60" autocomplete="off"></div><div class="go"><button class="btn primary" data-w="onew">Create</button></div></div>
        <p class="muted sm">They get a temporary password from you, choose their own at first sign-in${W.twofa ? ', and set up two-step verification' : ''}.</p><h4>Accounts (${r.body.accounts.length})</h4><table class="wt"><tbody>${rows}</tbody></table>`;
    } else if (own.tab === 'workspaces') {
      const r = await W.api('GET', '/owner/workspaces'); if (!r.ok) return setBody(errBox(r.body.error || 'Could not load.'));
      body = `<p class="muted">You can open, change and delete every workspace.</p><table class="wt"><thead><tr><th>Workspace</th><th>Superadmin</th><th>Updated</th><th></th></tr></thead><tbody>${r.body.workspaces.map(w => `<tr><td><b>${esc(w.name)}</b><div class="muted sm">${w.entries} entr${w.entries === 1 ? 'y' : 'ies'} · ${w.members} other${w.members === 1 ? '' : 's'} · ${w.openRequests} waiting</div></td><td>@${esc(w.superadmin)}</td><td class="muted sm nw">${esc(ago(w.updatedAt))}</td><td class="ra"><button class="btn sm" data-w="oopen" data-i="${esc(w.id)}">Open</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">None yet.</td></tr>'}</tbody></table>`;
    } else if (own.tab === 'outbox') {
      const r = await W.api('GET', '/owner/outbox'); if (!r.ok) return setBody(errBox(r.body.error || 'Could not load.'));
      body = `<p class="muted">Messages that could not be sent by email (no mail service, or it failed). Pass them on by hand: they contain the codes and links.</p>${r.body.messages.length ? '<button class="btn sm ghost" data-w="oclear">Clear all</button>' : ''}
        ${r.body.messages.map(m => `<div class="crow"><div class="cm"><b>${esc(m.subject)}</b> <span class="muted">to ${esc(m.to)} · ${esc(ago(m.at))}</span></div><pre class="mtext">${esc(m.text)}</pre><div class="cd muted">${esc(m.error || '')}</div><div class="cg2"><button class="btn sm" data-w="ocopy" data-i="${esc(m.id)}">Copy the message</button> <button class="btn sm ghost" data-w="odrop" data-i="${esc(m.id)}">Dismiss</button></div></div>`).join('') || '<p class="muted">Nothing waiting.</p>'}`;
      own.box = r.body.messages;
    } else {
      const e = await W.api('GET', '/owner/audit?limit=250'); body = e.ok ? activityHTML(e.body.events, 'The most recent 250 events across the whole site.') : errBox(e.body.error || 'Could not load.');
    }
    setBody(`<div class="wsc"><div class="ptabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" data-w="otab" data-t="${k}" class="${own.tab === k ? 'on' : ''}">${n}</button>`).join('')}</div>${body}</div>`);
  }
  async function ownerAct(k, a) {
    if (k === 'otab') { own.tab = a.dataset.t; return renderOwner(); }
    if (k === 'osave') { const r = await W.api('PUT', '/owner/settings', { signup: $('#os').value, maxWorkspaces: +$('#om').value }); toast(r.ok ? 'Saved.' : (r.body.error || 'Could not save.'), { warn: !r.ok }); return renderOwner(); }
    if (k === 'otest') { const r = await W.api('POST', '/owner/testmail', { to: $('#tm').value }); $('#tmr').textContent = r.body.ok ? 'Sent. Check the inbox.' : ('Failed: ' + (r.body.error || r.body.error || 'unknown')); return; }
    if (k === 'oopen') { closePanel(); return openFlow(a.dataset.i); }
    if (k === 'ocopy') { const m = (own.box || []).find(x => x.id === a.dataset.i); if (m) toast((await copyText(m.text)) ? 'Copied.' : 'Select the text and copy it by hand.'); return; }
    if (k === 'odrop') { await W.api('DELETE', '/owner/outbox/' + encodeURIComponent(a.dataset.i)); return renderOwner(); }
    if (k === 'oclear') { await W.api('DELETE', '/owner/outbox'); return renderOwner(); }
    if (k === 'onew') {
      const email = $('#na-e').value.trim(), name = $('#na-d').value.trim(), pw = genPw(); if (!email) { toast('Enter an email address.', { warn: true }); return; }
      const r = await W.api('POST', '/owner/accounts', { email, displayName: name, password: pw }); if (!r.ok) { toast(r.body.error || 'Could not create the account.', { warn: true, ms: 6000 }); return; }
      await showDlg({ title: 'Account created', msg: `Give this to <b>${esc(email)}</b> through a channel you trust. They choose their own password at first sign-in${W.twofa ? ' and set up two-step verification' : ''}. It is shown only now.`, fields: [{ id: 'u', label: 'Sign in with', value: email }, { id: 'p', label: 'Temporary password', value: pw }], buttons: [{ id: 'ok', label: 'Done', primary: true }] }); return renderOwner();
    }
    if (k === 'ou') {
      const u = a.dataset.u, act = a.dataset.do, patch = async (b, m) => { const r = await W.api('PATCH', '/owner/accounts/' + encodeURIComponent(u), b); toast(r.ok ? m : (r.body.error || 'Could not change the account.'), { warn: !r.ok, ms: 6000 }); renderOwner(); return r.ok; };
      if (act === 'dis') return patch({ disabled: a.dataset.v === '1' }, a.dataset.v === '1' ? 'Disabled and signed out.' : 'Enabled.');
      if (act === 'own') { const d = await showDlg({ title: a.dataset.v === '1' ? 'Make ' + u + ' an owner' : 'Remove ' + u + ' as owner', msg: a.dataset.v === '1' ? 'An owner sees and controls everything on the site, like you.' : 'They keep their own workspaces but lose the Owner page and access to other people’s workspaces.', buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Confirm', primary: true }] }); if (!d) return; return patch({ isOwner: a.dataset.v === '1' }, 'Done.'); }
      if (act === '2fa') { const d = await showDlg({ title: 'Reset two-step verification for ' + u, msg: 'They are signed out everywhere, their authenticator app and passkeys are removed, and they must choose a second step again at the next sign-in. Do this only when you are sure who is asking.', buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Reset', primary: true }] }); if (!d) return; return patch({ reset2fa: true }, 'Reset. They set it up again at the next sign-in.'); }
      if (act === 'pw') { const pw = genPw(); const d = await showDlg({ title: 'Reset the password for ' + u, msg: 'A temporary password is created and they are signed out everywhere.', buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Reset', primary: true }] }); if (!d) return; if (await patch({ password: pw }, 'Password reset.')) await showDlg({ title: 'New temporary password', msg: `For <b>${esc(u)}</b>. They must choose their own at the next sign-in. It is shown only now.`, fields: [{ id: 'p', label: 'Temporary password', value: pw }], buttons: [{ id: 'ok', label: 'Done', primary: true }] }); return; }
      if (act === 'del') { const d = await showDlg({ title: 'Delete ' + u, msg: 'The account is removed for good. Workspaces they were superadmin of become yours. Their past activity stays in the log.', buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Delete', primary: true }] }); if (!d) return; const r = await W.api('DELETE', '/owner/accounts/' + encodeURIComponent(u)); toast(r.ok ? 'Deleted.' + (r.body.workspacesTakenOver ? ` ${r.body.workspacesTakenOver} workspace(s) are now yours.` : '') : (r.body.error || 'Could not delete.'), { warn: !r.ok, ms: 6000 }); return renderOwner(); }
    }
  }

  /* ---------------------------------------------------------------- account and security */
  let myCodes = [];
  async function openAccount() {
    openPanel('Account and security'); const r = await W.api('GET', '/me'); if (!r.ok) return setBody(errBox(r.body.error || 'Could not load.'));
    const u = r.body.user;
    const who = [u.email, '@' + u.username, u.isOwner ? 'owner' : ''].filter(Boolean).join(' · ');
    const pks = r.body.passkeys || [];
    const mrow = (name, hint, right) => `<div class="mrow"><div class="mi"><b>${name}</b><span class="muted sm">${hint}</span></div><div class="ma">${right}</div></div>`;
    setBody(`<div class="wsc"><h4>You</h4><div class="who2"><b>${esc(u.displayName)}</b><span class="muted">${esc(who)}</span></div>
      ${W.twofa ? `<h4>Second step</h4><p class="muted sm s2">Every new sign-in needs one of these after the password. ${r.body.recoveryLeft} recovery code${r.body.recoveryLeft === 1 ? '' : 's'} left.</p>
      ${mrow('Authenticator app', r.body.totp ? 'Codes from an app such as Google Authenticator. Lost it, or never connected it? Remove it (needs a passkey) or replace it with a new one.' : 'Codes from an app such as Google Authenticator, 1Password or Authy.', r.body.totp ? '<span class="pill on">On</span><button class="btn sm" data-w="atotprep">Replace…</button><button class="btn sm" data-w="atotpdel">Remove…</button>' : '<span class="pill">Not set up</span><button class="btn sm" data-w="atotp">Set up…</button>')}
      ${pks.length ? pks.map(k => mrow('Passkey · ' + esc(k.name), 'Added ' + esc((k.createdAt || '').slice(0, 10)) + (k.lastUsed ? ', last used ' + esc(k.lastUsed.slice(0, 10)) : ', not used yet'), `<span class="pill on">On</span><button class="btn sm" data-w="apkdel" data-k="${esc(k.id)}">Remove…</button>`)).join('') : mrow('Passkeys', pkSupported() ? 'Fingerprint, face, screen lock or a security key. None added yet.' : 'This browser cannot add one.', '<span class="pill">None</span>')}
      <div class="btnrow">${pkSupported() ? '<button class="btn" data-w="apk">Add a passkey…</button>' : ''}<button class="btn" data-w="acodes">Make new recovery codes…</button></div><div id="mycodes"></div>` : ''}
      <h4>Sign-in</h4><div class="btnrow"><button class="btn" data-w="apw">Change password…</button></div>
      <p class="muted sm">This browser stays signed in for 30 days. Changing your password, or removing a second step, signs you out of every other device. Forgot your password? The site owner can reset it for you.</p></div>`);
  }
  async function newCodes() {
    const me = await W.api('GET', '/me'); const needCode = me.ok && me.body.totp;
    const d = await showDlg({ title: 'Make new recovery codes', msg: needCode ? 'The old codes stop working. Enter your password and the current code from your authenticator app.' : 'The old codes stop working. Enter your password.', fields: [{ id: 'p', label: 'Password', type: 'password' }, ...(needCode ? [{ id: 'c', label: '6-digit code', type: 'text' }] : [])], buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Make codes', primary: true }] }); if (!d) return;
    const r = await W.api('POST', '/2fa/recovery', { password: d.values.p, code: d.values.c }); if (!r.ok) { toast(r.body.error || 'Could not make codes.', { warn: true, ms: 6000 }); return; }
    myCodes = r.body.recovery; const h = $('#mycodes', panelEl); if (h) h.innerHTML = `<p class="wwarn">Save these now. They are shown only once.</p>${codesHTML(myCodes)}<div class="btnrow"><button class="btn sm" data-w="acopy">Copy</button><button class="btn sm" data-w="adl">Download as a text file</button></div>`;
  }
  async function addPasskey() {
    const d = await showDlg({ title: 'Add a passkey', msg: 'Enter your password, then your browser asks you to confirm with your fingerprint, face, screen lock or security key.', fields: [{ id: 'p', label: 'Password', type: 'password' }], buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Continue', primary: true }] }); if (!d) return;
    const r = await registerPasskey({ password: d.values.p }); if (!r.ok) { toast(r.error, { warn: true, ms: 7000 }); return; } toast('Passkey added.'); openAccount();
  }
  async function removePasskey(id) {
    const d = await showDlg({ title: 'Remove this passkey', msg: 'You are signed out on your other devices. Enter your password.', fields: [{ id: 'p', label: 'Password', type: 'password' }], buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Remove', primary: true }] }); if (!d) return;
    const r = await W.api('POST', '/passkey/remove', { id, password: d.values.p }); toast(r.ok ? 'Passkey removed.' : (r.body.error || 'Could not remove it.'), { warn: !r.ok, ms: 6000 }); openAccount();
  }
  async function addTotp(replace) {
    const d = await showDlg({ title: replace ? 'Replace the authenticator app' : 'Set up an authenticator app', msg: replace ? 'Use this if the old app is lost or was never connected. The old app stops working and you get new recovery codes. Enter your password to start.' : 'Enter your password to start.', fields: [{ id: 'p', label: 'Password', type: 'password' }], buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Continue', primary: true }] }); if (!d) return;
    const b = await W.api('POST', '/totp/begin', { password: d.values.p }); if (!b.ok) { toast(b.body.error || 'Could not start.', { warn: true, ms: 6000 }); return; }
    const qr = window.OrbQR ? (() => { try { return OrbQR.svg(b.body.uri, { label: 'Authenticator set-up code' }); } catch (_) { return ''; } })() : '';
    const c = await showDlg({ title: 'Scan, then enter the code', msg: `${qr ? `<div class="qr">${qr}</div>` : ''}<div class="muted sm">Key for typing by hand</div><code class="skey">${esc(spaced(b.body.secret))}</code>`, fields: [{ id: 'c', label: '6-digit code from the app', type: 'text' }], buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Turn on', primary: true }] }); if (!c) return;
    const r = await W.api('POST', '/totp/confirm', { code: c.values.c }); toast(r.ok ? (replace ? 'Authenticator app replaced.' : 'Authenticator app set up.') : (r.body.error || 'That code did not work.'), { warn: !r.ok, ms: 6000 }); await openAccount();
    if (r.ok && r.body.recovery) { myCodes = r.body.recovery; const h = $('#mycodes', panelEl); if (h) h.innerHTML = `<p class="wwarn">Save these now. They are shown only once, and the old codes no longer work.</p>${codesHTML(myCodes)}<div class="btnrow"><button class="btn sm" data-w="acopy">Copy</button><button class="btn sm" data-w="adl">Download as a text file</button></div>`; }
  }
  async function removeTotp() {
    const d = await showDlg({ title: 'Remove the authenticator app', msg: 'You are signed out on your other devices. Enter your password.', fields: [{ id: 'p', label: 'Password', type: 'password' }], buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Remove', primary: true }] }); if (!d) return;
    const r = await W.api('POST', '/totp/remove', { password: d.values.p }); toast(r.ok ? 'Authenticator app removed.' : (r.body.error || 'Could not remove it.'), { warn: !r.ok, ms: 6000 }); openAccount();
  }
  /* ---------------------------------------------------------------- account menu and banner */
  function mountChrome() {
    const set = $('#b-set'); if ($('#b-acct')) return;
    const b = document.createElement('button'); b.className = 'ib'; b.id = 'b-acct'; b.title = 'Account'; b.setAttribute('aria-label', 'Account'); set.after(b);
    const m = document.createElement('div'); m.id = 'acctmenu'; m.className = 'glass'; m.hidden = true; document.body.appendChild(m);
    const bar = document.createElement('div'); bar.id = 'rolebar'; bar.className = 'glass'; bar.hidden = true; document.body.appendChild(bar);
    b.onclick = ev => { ev.stopPropagation(); m.hidden ? openMenu() : (m.hidden = true); };
    document.addEventListener('mousedown', ev => { if (!m.hidden && !m.contains(ev.target) && ev.target !== b) m.hidden = true; });
    m.addEventListener('click', ev => { const a = ev.target.closest('[data-m]'); if (!a) return; m.hidden = true; menuClick(a.dataset.m); });
    bar.addEventListener('click', ev => { const a = ev.target.closest('[data-b]'); if (!a) return; if (a.dataset.b === 'review') openReview(); else if (a.dataset.b === 'mine') openMine(); else if (a.dataset.b === 'signin') { clearHash(); location.reload(); } });
    $('#wpanel') || panelShell();
    panelEl.addEventListener('click', panelClick);
    panelEl.addEventListener('keydown', ev => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('.oemap [data-node]') && review) { ev.preventDefault(); reviewFocus(ev.target.dataset.node); } });
    panelEl.addEventListener('change', ev => {
      const cb = ev.target.closest('input[data-op]'); if (cb && review) { reviewToggle(+cb.dataset.op, cb.checked); return; }
      const s = ev.target.closest('select[data-w="mrole"]'); if (s) { W.api('PATCH', wsPath('/members/' + encodeURIComponent(s.dataset.u)), { role: s.value }).then(r => { toast(r.ok ? 'Role changed.' : (r.body.error || 'Could not change the role.'), { warn: !r.ok, ms: 6000 }); renderAdmin(); }); return; }
      if (ev.target.id === 'iv-r') ivHelp();
    });
    updateAll();
  }
  function openMenu() {
    const m = $('#acctmenu'), u = W.user, a = acc(), n = (W.ws && W.ws.openCount) || 0;
    if (W.guest) { m.innerHTML = `<div class="who"><b>Guest</b><span>View-only link</span></div><button data-m="signin">Sign in or create an account</button>`; m.hidden = false; return; }
    const memberLeave = a && a.level !== 'owner' && a.level !== 'superadmin';
    m.innerHTML = `<div class="who"><b>${esc(u.displayName)}</b><span>${esc(u.email || '@' + u.username)}${u.isOwner ? ' · owner' : ''}</span></div>
      <button data-m="ws">Workspaces…</button>
      ${a && W.ws ? `<div class="msep">This workspace: <b>${esc(levelName(a))}</b></div>${canApprove() ? `<button data-m="review">Review changes${n ? ` <span class="cnt">${n}</span>` : ''}</button>` : ''}${a.propose ? '<button data-m="mine">My changes…</button>' : ''}${a.admin ? `<button data-m="admin">${a.level === 'admin' ? 'Admin' : a.level === 'owner' ? 'Owner view of this workspace' : 'Superadmin'} page…</button>` : ''}${memberLeave ? '<button data-m="leave">Leave this workspace…</button>' : ''}` : ''}
      ${u.isOwner ? '<div class="msep">Site</div><button data-m="owner">Owner page…</button>' : ''}
      <div class="msep"></div><button data-m="acct">Account and security…</button><button data-m="out">Sign out</button>`;
    m.hidden = false;
  }
  async function menuClick(k) {
    if (k === 'signin') { clearHash(); location.reload(); return; }
    if (k === 'ws') return menuAction('open');
    if (k === 'review') return openReview();
    if (k === 'mine') return openMine();
    if (k === 'admin') return openAdmin('people');
    if (k === 'owner') return openOwner('overview');
    if (k === 'acct') return openAccount();
    if (k === 'leave') return leaveWs();
    if (k === 'out') return signOut();
  }
  async function openMine() { if (!store.file) return; openPanel('My changes'); await reviewList(); }
  async function leaveWs() {
    const d = await showDlg({ title: 'Leave ' + (store.name || 'this workspace'), msg: 'You lose access. Anyone with admin rights there can invite you back.', buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Leave', primary: true }] }); if (!d) return;
    const r = await W.api('POST', wsPath('/leave'), {}); if (!r.ok) { toast(r.body.error || 'Could not leave.', { warn: true }); return; }
    store.pending = false; store.file = ''; W.leave(); W.rememberLast(''); showStart('You left the workspace.');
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
    store.pending = false; await W.api('POST', '/logout', {}); try { localStorage.removeItem('orb.last.' + W.user.username); } catch (_) {} clearHash(); location.reload();
  }

  function updateAll() {
    const b = $('#b-acct'), bar = $('#rolebar'); if (!b) return;
    const u = W.user; if (!u) return;
    b.textContent = (u.displayName || u.username).trim().slice(0, 1).toUpperCase(); b.title = u.displayName + (acc() ? ' · ' + levelName(acc()) : '');
    const md = mode(), a = acc();
    const cmd = $('#cmd'); if (cmd) cmd.placeholder = md === 'read' ? 'Search…' : (md === 'propose' ? 'Search, or type a new name to propose it…' : 'Search, or type a new name to add it…');
    document.body.classList.remove('role-viewer', 'role-editor', 'role-admin', 'role-owner'); document.body.classList.add(md === 'read' ? 'role-viewer' : md === 'propose' ? 'role-editor' : (a && a.level === 'owner' ? 'role-owner' : 'role-admin'));
    const ws = W.ws; let html = '';
    if (!ws || !store.file) { bar.hidden = true; return; }
    if (W.guest) html = '<b>View only.</b> You opened this through a private link: you can explore it but not change it. <button class="btn sm" data-b="signin">Sign in</button>';
    else if (md === 'read') html = canApprove() && ws.openCount ? `<b>${ws.openCount} change request${ws.openCount === 1 ? '' : 's'} waiting.</b> <button class="btn sm primary" data-b="review">Review</button>` : '<b>View only.</b> You can explore this workspace but not change it.';
    else if (md === 'propose') {
      const m = ws.mine || { state: 'none' };
      if (m.state === 'pending') html = `<b>Waiting for review.</b> ${esc(m.summary || 'Your changes')} <button class="btn sm" data-b="mine">Details</button>`;
      else if (m.state === 'rejected') html = `<b>Rejected</b> by @${esc(m.by || '')}${m.comment ? ': “' + esc(m.comment) + '”.' : '.'} Change it and it is sent again.`;
      else html = `<b>${esc(a.roleName)}.</b> Your changes go to an approver before anyone else sees them.`;
    } else if (canApprove() && ws.openCount) html = `<b>${ws.openCount} change request${ws.openCount === 1 ? '' : 's'} waiting.</b> <button class="btn sm primary" data-b="review">Review</button>`;
    bar.innerHTML = html; bar.hidden = !html; bar.className = 'glass ' + (md === 'propose' && ws.mine && ws.mine.state === 'rejected' ? 'warn' : '');
  }
  W.on('ws', c => { if (c) { document.title = c.name + ' · Orbweave'; } else document.title = 'Orbweave'; updateAll(); });
  W.on('meta', m => { if (W.ws) { if (m.openCount !== undefined) W.ws.openCount = m.openCount; if (m.mine) W.ws.mine = m.mine; else if (mode() === 'propose') W.ws.mine = { state: 'none' }; } updateAll(); });
  W.on('notice', n => toast(n.text, { warn: !!n.warn, ms: 9000 }));
  W.on('permdenied', async msg => { toast(msg + ' Your last edit was not kept.', { warn: true, ms: 9000 }); store.pending = false; await reloadFromDisk(true); });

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
    if (['atab', 'invite', 'irevoke', 'mdrop', 'mkSuper', 'handover', 'rsave', 'rdel', 'rnew', 'wsrename', 'wsdelete2'].includes(k)) return adminAct(k, a);
    if (['otab', 'osave', 'otest', 'oopen', 'ocopy', 'odrop', 'oclear', 'onew', 'ou'].includes(k)) return ownerAct(k, a);
    if (k === 'acodes') return newCodes(); if (k === 'apw') return changePassword(); if (k === 'apk') return addPasskey(); if (k === 'apkdel') return removePasskey(a.dataset.k); if (k === 'atotp') return addTotp(); if (k === 'atotprep') return addTotp(true); if (k === 'atotpdel') return removeTotp();
    if (k === 'acopy') return copyText(myCodes.join('\n')).then(ok => toast(ok ? 'Copied.' : 'Select the codes and copy them by hand.'));
    if (k === 'adl') return download('orbweave-recovery-codes.txt', 'Orbweave recovery codes\nEach code works once. Keep them somewhere safe.\n\n' + myCodes.join('\n') + '\n');
  }

  /* ---------------------------------------------------------------- workspaces: start screen, create, rename, delete */
  showStart = async function (message = '') {
    document.body.classList.add('nofile');
    const w = $('#start'); w.hidden = false; $('#rolebar') && ($('#rolebar').hidden = true);
    const u = W.user;
    if (W.guest) { w.innerHTML = `<div class="sbox glass"><div class="logo"><b>ORBWEAVE</b><span>Enterprise</span></div><p class="tag2">This link opens one workspace, view only.</p>${message ? `<div class="smsg">${esc(message)}</div>` : ''}<div class="sbtns"><button class="btn primary" data-s="guest">Open it</button></div><div class="sfoot"><button class="btn ghost sm" data-sx="out">Sign in instead</button></div></div>`; return; }
    const r = await W.api('GET', '/workspaces'); const list = r.ok ? r.body.workspaces : [];
    w.innerHTML = `<div class="sbox glass"><div class="logo"><b>ORBWEAVE</b><span>Enterprise</span></div>
      <p class="tag2">Signed in as <b>${esc(u.displayName)}</b> <span class="muted">· ${esc(u.email || '@' + u.username)}${u.isOwner ? ' · owner' : ''}</span></p>
      ${message ? `<div class="smsg">${esc(message)}</div>` : ''}${!r.ok ? `<div class="smsg">${esc(r.body.error || 'Could not load the workspaces.')}</div>` : ''}
      <div class="sbtns"><button class="btn primary" data-s="new">Create a workspace…</button><button class="btn" data-sx="orbimp">Import a .orbweave file…</button>${u.isOwner ? '<button class="btn sm" data-sx="owner">Owner page</button>' : ''}<button class="btn ghost sm" data-s="tour-classic">Classic tutorial</button><button class="btn ghost sm" data-s="tour-enterprise">Enterprise tutorial</button><button class="btn ghost sm" data-s="docs">Documentation</button></div>
      <h4>${u.isOwner ? 'Every workspace on this site' : 'Your workspaces'}</h4>
      ${list.length ? `<div class="recent">${list.map(x => `<div class="rrow" data-p="${esc(x.id)}"><span class="rn">${esc(x.name)} <span class="rb ${x.access && x.access.level === 'superadmin' ? 'sup' : ''}">${esc(x.access ? x.access.roleName : '')}</span></span><span class="rp">${x.entries} entr${x.entries === 1 ? 'y' : 'ies'} · version ${x.rev} · last saved by @${esc(x.updatedBy)}${x.superadmin && u.isOwner ? ' · superadmin @' + esc(x.superadmin) : ''}</span><span class="rd">${esc(ago(x.updatedAt))}</span></div>`).join('')}</div>` : '<p class="muted">You have no workspaces yet. Create your own, or ask someone to invite you to theirs: invitations to an email address you have an account for appear here at once.</p>'}
      <div class="sfoot"><button class="btn ghost sm" data-sx="acct">Account…</button><button class="btn ghost sm" data-sx="out">Sign out</button></div></div>`;
  };
  $('#start').addEventListener('click', ev => {   // the handler in files.js covers new / open / docs / tutorials
    const g = ev.target.closest('[data-s="guest"]'); if (g) { openFlow(W.guestWs); return; }
    const b = ev.target.closest('[data-sx]'); if (!b) return;
    if (b.dataset.sx === 'orbimp') importOrbFile(); else if (b.dataset.sx === 'acct') openAccount(); else if (b.dataset.sx === 'out') signOut(); else if (b.dataset.sx === 'owner') openOwner('overview');
  });

  newFlow = async function () {
    if (W.guest) { toast('Sign in to create a workspace.', { warn: true }); return; }
    if (!await leaveCurrent()) return;
    const mode = await askMode(); if (!mode) { if (!store.file) showStart(); return; }
    const name = await askText('Name the workspace', 'For example: Application landscape 2027', '');
    if (name == null || !name.trim()) { if (!store.file) showStart(); return; }
    const r = await W.createWorkspace(name.trim(), emptyModel(mode));
    if (r.error) { const m = r.error.message || r.error; if (!store.file) showStart(m); else toast(m, { warn: true, ms: 7000 }); return; }
    store.file = ''; await openFlow(r.id);
  };
  /* Import: a .orbweave file (the desktop app's file) becomes a NEW workspace owned by the person importing it; nothing existing is changed. */
  window.importOrbFile = async function () {
    if (W.guest) { toast('Sign in to import a workspace.', { warn: true }); return; }
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.orbweave,application/octet-stream';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      if (f.size > 40 * 1024 * 1024) { toast('That file is too large to import (over 40 MB).', { warn: true, ms: 7000 }); return; }
      let got; try { got = await OrbFile.decode(new Uint8Array(await f.arrayBuffer())); } catch (e) { toast((e && e.message) || 'Could not read that file.', { warn: true, ms: 9000 }); return; }
      const m = got.model, ne = Array.isArray(m.entries) ? m.entries.length : 0, nl = (Array.isArray(m.entries) ? m.entries : []).reduce((a, e) => a + (e && Array.isArray(e.links) ? e.links.length : 0), 0);
      const lines = [`<b>${ne}</b> entr${ne === 1 ? 'y' : 'ies'} and <b>${nl}</b> connection${nl === 1 ? '' : 's'} found. They become a <b>new workspace</b> that you own. Nothing that exists now is changed.`];
      if (got.imageCount) lines.push(`${got.imageCount} picture${got.imageCount === 1 ? '' : 's'} in the file will not be imported: the web edition has no pictures on entries.`);
      const base = f.name.replace(/\.orbweave$/i, '').replace(/[-_ ]\d{4}-\d{2}-\d{2}$/, '').trim() || 'Imported workspace';
      const d = await showDlg({ title: 'Import an Orbweave file', msg: lines.join('<br><br>'), fields: [{ id: 'n', label: 'Name the new workspace', type: 'text', value: base }], buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Import', primary: true, check: v => (v.n || '').trim() ? '' : 'Give the workspace a name.' }] });
      if (!d) return;
      if (!await leaveCurrent()) return;
      const r = await W.createWorkspace(d.values.n.trim(), m);
      if (r.error) { const msg = r.error.message || r.error; if (!store.file) showStart(msg); else toast(msg, { warn: true, ms: 8000 }); return; }
      store.file = ''; await openFlow(r.id); toast('Imported into a new workspace.');
    };
    inp.click();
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
    if (W.user && /^Saved/.test(t)) { const md = mode(); if (md === 'propose') t = 'Sent for review' + t.slice(5); else if (md === 'read') t = 'View only'; }
    _setStatus(t, warn);
  };
  const _commit = commit;
  let roToast = 0;
  commit = function () {
    if (W.user && mode() === 'read' && !practice && store.file) {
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
    const c = W.ws || {}, a = acc() || {}, md = mode();
    cards[0].innerHTML = `<h4>Workspace</h4><p><b>${esc(store.name || '')}</b><br><span class="muted">Version ${esc(c.rev ?? '')} · stored on the server · you are: ${esc(levelName(a))}</span></p>
      <p class="muted" style="font-size:13px">${md === 'propose' ? 'Your edits are sent for approval and appear for everyone once approved.' : md === 'read' ? 'You have view-only access.' : 'Changes save automatically and are visible to everyone right away. Earlier versions are kept under the admin page, Versions.'}</p>
      <div class="btnrow"><button class="btn" data-d="open">Switch workspace…</button>${a.admin ? '<button class="btn" data-d="wsadmin">People and roles…</button><button class="btn" data-d="wsrename">Rename…</button>' : ''}<button class="btn" data-d="newfile">New workspace…</button>${a.canDelete ? '<button class="btn" data-d="wsdelete">Delete this workspace…</button>' : ''}</div>`;
    cards[1].remove();
  };
  const _dataAction = dataAction;
  dataAction = async function (a) {
    if (a === 'wsadmin') { closeModal(); return openAdmin('people'); }
    if (a === 'wsrename') {
      const n = await askText('Rename the workspace', '', store.name || ''); if (!n || !n.trim()) return;
      const r = await W.api('PATCH', wsPath(), { name: n.trim() }); if (!r.ok) { toast(r.body.error || 'Could not rename.', { warn: true }); return; }
      store.name = n.trim(); if (W.ws) W.ws.name = store.name; document.title = store.name + ' · Orbweave'; renderSettings(); toast('Renamed.'); return;
    }
    if (a === 'wsdelete') {
      const d = await showDlg({ title: 'Delete this workspace', msg: `<b>${esc(store.name)}</b> and its history, invitations and pending change requests are removed for everyone. This cannot be undone.`, fields: [{ id: 'n', label: 'Type the workspace name to confirm' }], buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: 'Delete workspace', primary: true, check: v => v.n.trim() === store.name ? '' : 'The name does not match.' }] });
      if (!d) return;
      const r = await W.api('DELETE', wsPath()); if (!r.ok) { toast(r.body.error || 'Could not delete.', { warn: true }); return; }
      store.pending = false; store.file = ''; closeModal(); closePanel(); W.leave(); W.rememberLast(''); showStart(); return;
    }
    if (a === 'saveas' || a === 'reveal' || a === 'password') return;
    return _dataAction(a);
  };

  addEventListener('keydown', ev => {
    if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && !ev.altKey && ev.key.toLowerCase() === 's') { ev.preventDefault(); if (store.file) menuAction('save'); }
  });
  /* Escape closes the panel even after a re-render took the focus away from it */
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && panelOpen() && $('#dlg').hidden) { ev.preventDefault(); closePanel(); } });
  addEventListener('beforeunload', ev => { if (store.pending || store.conflict) { ev.preventDefault(); ev.returnValue = ''; } });

  W.mountChrome = mountChrome; W.updateAll = updateAll;
})();
