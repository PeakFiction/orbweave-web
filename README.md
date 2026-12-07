# Orbweave web

The web edition of Orbweave: the same Classic and Enterprise (ArchiMate 3.2 / TOGAF) maps as the desktop app, for a team that signs in, with roles and an approval step. It is a separate project. The desktop app is not touched by it.

It ships **empty**: no maps, no accounts. The first person to open it creates the owner account with a setup key that only you know.

## What is in it

- Everything in the desktop app's Enterprise and Classic modes, including **domains** (business, application, data, technology; above category; Enterprise only) and **one-click reverse** of a connection's direction.
- **Accounts** with four roles, enforced on the server:

| Role | Can |
|---|---|
| Viewer | open and explore workspaces, export. Nothing else. |
| Editor | edit, but edits are stored as a **change request**. Nothing reaches the workspace until an admin approves it. |
| Admin | edit directly, approve or reject (or approve part of) editors' changes, manage viewers and editors, create and rename workspaces, restore earlier versions, read the activity log. |
| Owner | no limits: also manages admins and owners, deletes workspaces. There is always at least one active owner. |

- **Review screen**: every added, edited or deleted entry with old and new values. If someone changed the same field since the editor started, that part is flagged and left unticked; the rest can still be approved.
- **Editors keep working**: if the workspace changes under a waiting request, it is rebased onto the newest version automatically; only real clashes are dropped, and the editor is told.
- **Version history** with restore, and an **activity log** (sign-ins, saves, approvals, account changes).
- Sign-in security: scrypt password hashes, HMAC-signed `HttpOnly; SameSite=Strict; Secure` session cookie (12 hours; ended by a password/role change or disabling), lockout after repeated wrong passwords (per user and per address), forced password change on first sign-in, 12-character minimum, CSRF header check, strict content-security policy, no third-party requests.

## How it is built

```
public/                 the web page (the desktop renderer + web/host.js, web/web.js, web/web.css)
netlify/functions/api.mjs   the one serverless function, served at /api/*
netlify/lib/            app.mjs (API and rules), changes.mjs (diff and three-way merge), store.mjs (Netlify Blobs),
                        crypto.mjs, env.mjs
test/                   unit and API tests (in-memory store), dev-server.mjs, e2e/ (real browser, optional)
netlify.toml            publish directory, security headers
```

- No build step and no framework. Netlify serves `public/` and runs `netlify/functions/api.mjs`.
- Storage is **Netlify Blobs** (`@netlify/blobs`, pinned to 10.7.13): strongly consistent reads and conditional writes, which is what makes two people saving at once safe (one wins, the other is told).
- The browser never decides anything. `public/web/host.js` replaces the desktop "file on disk" with the server; `public/web/web.js` adds sign-in, roles, review screens.

## Commands

```
npm test              unit tests: merge logic, change pictures, and the whole API (no network, in-memory store)
npm run test:e2e      real-Chrome tests for every role (needs: npm install --no-save puppeteer-core, and Chrome)
npm run local         the app on http://localhost:8888 with throw-away in-memory data (setup key printed)
npm run dev           the Netlify CLI's local server (needs the Netlify CLI and a linked site)
```

`SETUP.md` is the step-by-step for putting it on GitHub and Netlify.

## Limits and things to know

- **Pictures on entries are not supported** in v1. They are ignored.
- **A workspace is limited to about 4.5 MB** of data (Netlify buffers function payloads up to 6 MB). That is many thousands of entries. Every save sends the whole workspace.
- **No offline use.** It needs the server.
- **Everything is on Netlify's infrastructure.** Netlify Blobs data lives in your Netlify account. There is no built-in backup: export CSV or ArchiMate XML from Settings → Workspace to keep copies. Do not put regulated or confidential employer data in it without your organisation's approval of the hosting.
- **The login page and the page's code are public.** Anyone with the address can load them. They cannot read any data without signing in.
- **Deploy previews and branch deploys share the same data and secrets as production.** Turn them off (see `SETUP.md`).
- Passwords cannot be recovered. An admin or owner resets them, and the person chooses a new one at next sign-in.
- The storage code is tested against an in-memory store and, with `ORB_BLOBS=1 node test/server.test.mjs` (also honoured by the e2e tests), against the real `@netlify/blobs` client talking to its local test server. That local server does not lock between a condition check and a write, so the "two saves at once" test only runs on the memory store; Netlify's hosted service enforces the condition itself (per its documentation, not verified here).
