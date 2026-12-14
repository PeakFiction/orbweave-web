# Orbweave web

The web edition of Orbweave: the same Classic and Enterprise (ArchiMate 3.2 / TOGAF) maps as the desktop app, for people who sign up, share workspaces and review each other's changes. It is a separate project. The desktop app is not touched by it.

It ships **empty**: no maps, no accounts. The first person to open it creates the **owner** account with a setup key that only you know.

## What is in it

- Everything in the desktop app's Enterprise and Classic modes, including domains (Enterprise only) and one-click reverse of a connection's direction.
- **Stakeholders, concerns, viewpoints and views** (web only), described below.
- **Accounts by invitation link or created by the owner**, each with its own password. Sign-in is the password plus a **second step**: a **passkey** (WebAuthn: fingerprint, face, screen lock, security key) or an **authenticator app** (TOTP), with eight recovery codes. **No code is ever sent by email or SMS**, and no domain or mail service is needed. A browser that has signed in stays signed in for 30 days.
- **Many workspaces per person.** Whoever creates a workspace is its **superadmin**.
- **Sharing by email**: invite someone as editor, viewer or admin. A **view-only link** needs no account; every other role does.
- **Roles per workspace**, enforced on the server:

| Level | Can |
|---|---|
| Owner (the site owner) | everything, on every workspace, plus the **Owner page**: accounts, all workspaces, sign-up settings, mail outbox, activity. The owner account is never deleted. |
| Superadmin (creator of the workspace) | everything in that workspace: roles, members, admins, rename, delete, hand the superadmin role to someone it is shared with, restore versions. |
| Admin | the same, except deleting the workspace, appointing or removing admins, and handing over. |
| Custom role | made by a superadmin or admin, with any name. Each role says whether its holder may add entries, edit entries and connections, delete entries, change categories, connection types, filters, viewpoints and settings, and approve others' changes; and whether their changes **need approval**. |
| Default roles | **Editor** (changes wait for approval) and **Viewer** (read only). |

- **Review screen**: every added, edited or deleted thing with old and new values, and a picture of the map before and after. Changes that clash with someone else's later edit are flagged; the rest can still be approved.
- **Version history** with restore and an **activity log**.
- Security: scrypt password hashes, optional time-based one-time codes (TOTP) whose secrets are stored encrypted, `HttpOnly; SameSite=Strict; Secure` session cookies, rate limits and lockouts, a CSRF header check, strict content-security policy, no third-party requests.

## Stakeholders, viewpoints and views

Follows the way TOGAF and ArchiMate describe architecture work (ISO/IEC/IEEE 42010): **stakeholder → concerns → viewpoint → view**.

- A **stakeholder** and their **concerns** are written down in a registry (Settings → Viewpoints).
- A **viewpoint** says what to show for a kind of stakeholder. 33 are built in (the 8 recommended views of TOGAF 9.1 and the 25 example viewpoints of ArchiMate 3.2, described in Orbweave's own words) and you can write your own or copy a built-in one.
- A **view** applies a viewpoint to this workspace for chosen concerns. It narrows the map (Diagram and Free) and the Index; connections show when both ends do.
- **Coverage** (Settings and an Index tab) lists the concerns that no view answers.
- The old "Views" are now called **Filters**. Saved filters are unchanged (they are still stored under `lenses`).

Not in this release: matrices, a metamodel of your own, a view's saved layout. The built-in viewpoints' element lists are Orbweave's reading of which ArchiMate elements each is about; ArchiMate calls its example viewpoints informative and TOGAF does not name ArchiMate elements for its views.

A workspace that never uses these saves exactly as before. A desktop copy of Orbweave ignores these four lists and would drop them if it saved the file.

## How it is built

```
public/                 the web page (the desktop renderer, plus archlib.js and arch.js for viewpoints, and web/*)
netlify/functions/api.mjs   the one serverless function, served at /api/*
netlify/lib/            app.mjs (API and rules), access.mjs (levels, roles), changes.mjs (diff and three-way merge),
                        store.mjs (Netlify Blobs), crypto.mjs, mail.mjs (Resend or Brevo), env.mjs
test/                   unit and API tests (in-memory store), dev-server.mjs, e2e/ (real browser, optional)
netlify.toml            publish directory, security headers
```

- No build step and no framework. Netlify serves `public/` and runs `netlify/functions/api.mjs`.
- Storage is **Netlify Blobs** (`@netlify/blobs`, pinned to 10.7.13): conditional writes make two people saving at once safe (one wins, the other is told).
- The browser never decides anything. `public/web/host.js` replaces the desktop "file on disk" with the server; `public/web/web.js` adds sign-in, roles, the admin and Owner pages and the review screens.

## Settings (environment variables)

| Name | Required | What |
|---|---|---|
| `SESSION_SECRET` | yes | 32+ random characters. Changing it signs everyone out and breaks every saved authenticator-app secret (passkeys are not affected). Leave it alone. |
| `REQUIRE_2FA` | no | Unset: a second step (passkey or authenticator app) is required of everyone. `off` goes back to password-only sign-in. |
| `SETUP_KEY` | yes | 16+ characters. Creates the owner once, and recovers a locked-out owner (new password, second steps cleared). |
| `RESEND_API_KEY` or `BREVO_API_KEY` | no | only makes invitations arrive by email. Without one, invitations go to the **Outbox** on the Owner page and the owner passes the links on by hand. Nothing about signing in needs email. |
| `MAIL_PROVIDER` | no | `resend` or `brevo`; guessed from whichever key is present. |
| `MAIL_FROM` | no | `Orbweave <address>`. Resend without your own domain sends only from `onboarding@resend.dev`, which reaches **only your own Resend account address**. Brevo needs a sender you verified in Brevo. |
| `SITE_URL` | no | the public address, used in email links. Defaults to the address the request came to. |

Whether invitation links can create accounts is set on the Owner page: **invite only** (default) or **closed**. The owner can also create accounts directly.

## Commands

```
npm test              unit tests: viewpoint library, QR code, merge logic, change pictures, passkey verifier, the whole API
npm run test:e2e      real-Chrome tests (needs: npm install --no-save puppeteer-core, and Chrome)
npm run local         the app on http://localhost:8888 with throw-away in-memory data (setup key printed)
npm run dev           the Netlify CLI's local server (needs the Netlify CLI and a linked site)
```

`SETUP.md` is the step-by-step for GitHub and Netlify, and for upgrading an existing deployment.

## Limits and things to know

- **Mail has only been tested against a mock.** Resend and Brevo were not called for real. Test with Owner page → Overview → Email → "Send a test message to".
- **Passkeys are bound to the site address.** They work on the address they were made on (for example `yourname.netlify.app`); if you later move the site to another address, people sign in with the authenticator app or a recovery code and add the passkey again.
- **Passkeys were tested with Chrome's virtual authenticator and a software authenticator, not with real devices.** Firefox and Safari on macOS were not tested.
- **Pictures on entries are not supported.** They are ignored.
- **A workspace is limited to about 4.5 MB** of data. Every save sends the whole workspace.
- **No offline use.** **No built-in backup**: export a `.orbweave` file (opens in the desktop app), CSV or ArchiMate XML from Settings → Workspace. A `.orbweave` file can be imported as a new workspace (not if it is password protected).
- **Data lives in your Netlify account.** Do not put regulated or employer-confidential data in it without your organisation's approval of the hosting.
- **The login page and code are public.** They cannot read any data without signing in.
- **Deploy previews and branch deploys share the same data and secrets as production.** Turn them off (see `SETUP.md`).
- There is no "forgot password" by email. The owner resets someone's password or second steps on Owner page → Accounts. If the owner loses everything, the setup key resets the owner's password and second steps.
- Tested in headless Chrome on Linux. Firefox, Safari and macOS were not tested. The storage code ran against the in-memory store and, with `ORB_BLOBS=1`, against the real `@netlify/blobs` client and its local test server; that server does not lock between a condition check and a write, so the "two saves at once" test only runs on the memory store. Netlify's hosted service enforces the condition itself (per its documentation, not verified here).

## Example workspace

`examples/Bean and Byte - views and viewpoints.orbweave` is a small made-up company that shows stakeholders, concerns, viewpoints, views, filters and the Coverage report at work. Import it with "Import a .orbweave file…" on the start screen, then open the entry "START HERE: views and viewpoints".
