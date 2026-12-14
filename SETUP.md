# Setting up Orbweave web (macOS)

Time: about 20 minutes. Do the steps in order. Every command block is meant to be pasted into Terminal whole.

Nothing in this project touches the desktop app's folder.

## 1. Check your tools

```
node -v; git --version; openssl version; git config --global user.name; git config --global user.email
```

Check: a Node version of 20 or higher (Netlify builds with Node 22 because of `.node-version`; your own version only matters for the optional step 3), a git version, an openssl version, and your name and email. If the last two lines are empty, set them:

```
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```

## 2. Put the files in a new folder

Download `orbweave-web.zip` (it lands in `~/Downloads`; if Safari already unzipped it, that folder works too).

```
(
  DEST="/Users/muhammad.sakhran/Documents/orbweave-web"
  SRC="$(ls -d "$HOME"/Downloads/orbweave-web* 2>/dev/null | head -1)"
  [ -n "$SRC" ] || { echo "Nothing named orbweave-web* in ~/Downloads"; exit 1; }
  if [ -e "$DEST" ] && [ -n "$(ls -A "$DEST")" ]; then echo "$DEST already has files. Stop."; exit 1; fi
  mkdir -p "$DEST"
  case "$SRC" in
    *.zip) unzip -q "$SRC" -d "$DEST" ;;
    *) rsync -a "$SRC"/ "$DEST"/ ;;
  esac
  ls -A "$DEST"
)
```

Check: the list shows `.gitignore .node-version README.md SETUP.md netlify netlify.toml package-lock.json package.json public test`. There is no `node_modules` and there must not be one in this folder (Documents is synced by iCloud, which is slow and unreliable for `node_modules`).

## 3. Optional: run the tests in a temporary copy

```
(
  T="$(mktemp -d /tmp/orbweave-web-test.XXXXXX)" || exit 1
  rsync -a --exclude .git "/Users/muhammad.sakhran/Documents/orbweave-web/" "$T/" &&
  cd "$T" && npm ci --no-audit --no-fund && npm test
  cd /tmp && rm -rf "$T"
)
```

Check: the output ends with lines reading `5 passed` (viewpoints), `qr: 5 passed`, `changes: 27 passed`, `diffview: 5 passed`, `server: 46 passed` and `function: 1 passed`, and nothing reads FAIL or an error. The temporary folder is deleted afterwards.

## 4. Push to GitHub

```
cd /Users/muhammad.sakhran/Documents/orbweave-web && git init --object-format=sha1 -b main && git rev-parse --show-object-format && git add -A && git status --short
```

Check: the first line printed after init is `sha1` (GitHub only accepts repositories in that format; with `sha256` the push fails with "the receiving end does not support this repository's hash algorithm"). Also create the GitHub repository with its default SHA-1 format. The list has no `node_modules` and no `.env`. Then:

```
cd /Users/muhammad.sakhran/Documents/orbweave-web && git commit -m "Orbweave web edition" && git remote add origin https://github.com/PeakFiction/orbweave-web.git && git push -u origin main
```

Check: open https://github.com/PeakFiction/orbweave-web and see the files. The repository contains code only: no data and no secrets, so public or private both work; private is the better choice.

## 5. Connect Netlify (CI/CD)

1. Sign in at https://app.netlify.com with your personal account.
2. Team dashboard, **Add new project**, **Import a Git repository**, **GitHub**. Authorise Netlify for the `orbweave-web` repository only.
3. Choose `PeakFiction/orbweave-web`. Leave the build command empty. The publish directory reads `public` and the functions directory `netlify/functions` (both come from `netlify.toml`). Deploy.

The first deploy succeeds, but the app will say the server is not configured until step 6.

From now on every `git push` to `main` deploys by itself.

## 6. Set the two secrets, then redeploy

Each command below makes a **new random value every time it runs**. Run each one once only. If you run one again, the value you pasted earlier is no longer the value you hold.

```
openssl rand -hex 32 | tr -d '\n' | pbcopy
```
Netlify: **Project configuration**, **Environment variables**, add a variable named `SESSION_SECRET`, paste, make sure its scope includes **Functions** (all scopes is fine), all deploy contexts. Save. You never type this value anywhere, so there is nothing to keep.

```
openssl rand -hex 12
```
This prints the `SETUP_KEY` in the terminal. Select and copy it, **save it in a password manager first**, then add a second variable named `SETUP_KEY` in Netlify and paste it. You type it once in step 7. Then clear the clipboard:

```
printf '' | pbcopy
```

Variables only reach the app after a new deploy: **Deploys**, **Trigger deploy**, **Deploy project** (wording may differ slightly), and wait until it says Published. Variables written in `netlify.toml` would not reach the function; that is why they are set in the UI.

`REQUIRE_2FA` is not set, so sign-in is by password only. Add it with the value `on` only if you want two-step verification and a mandatory confirmed email for everyone.

Optional now or later, to send real email (otherwise messages go to the Outbox on the Owner page and you pass the codes and links on by hand): add `RESEND_API_KEY` (or `BREVO_API_KEY`), and `MAIL_FROM` if you have a verified sender. Without your own domain, Resend only delivers to the address of your own Resend account, so it is no use for inviting other people. See `README.md` for the table.

Do not change `SESSION_SECRET` later: it signs everyone out, and if two-step verification was ever on it also invalidates the saved authenticator secrets.

Check: open your site's address (`https://<name>.netlify.app`). You see **Set up Orbweave** with a setup key field. If you see "Server problem" with a message about `SESSION_SECRET`, the variable or the redeploy is missing.

## 7. Create the owner

On the Set up screen enter the setup key from step 6, a username (lower-case letters, digits, `.`, `-`, `_`), your name, **your email address** and a password of at least 12 characters. You are then signed in directly: no authenticator screen and no emailed code, because `REQUIRE_2FA` is not set. (With `REQUIRE_2FA=on` the next screen asks you to scan a QR code with an authenticator app and shows eight recovery codes to save.)

You are now signed in as **owner**. The owner account cannot be deleted.

- **Create a workspace…**: choose Classic or Enterprise and name it. Whoever creates a workspace is its **superadmin**.
- **Account** (round button, bottom-left) has the **Owner page** (accounts, every workspace, sign-up mode, Outbox, activity), the workspace's admin page (people, roles, activity, versions), and your own security settings.
- **Sign-up mode** (Owner page, Overview): **invite only** is the default. **Open** lets anyone with the address create an account and workspaces, up to the limit you set per person; there is no CAPTCHA.
- **Without a mail service**, sign-up codes, invitations and password resets are not emailed: they appear in **Owner page → Outbox** for you to copy and send by hand.

Optional hardening: delete the `SETUP_KEY` variable afterwards and redeploy. Setup is already refused once an owner exists. Keep a copy anyway if you want the owner recovery below.

## 8. Switch off preview deploys

Previews would run the same code against the **same data and secrets** as production. Branch deploys are off by default. Deploy Previews are on by default:

Netlify: **Project configuration**, **Developer settings**, **Continuous deployment**, **Branches and deploy contexts**, **Configure**, then disable Deploy Previews and save. Netlify's own documentation gives this path; menu names have moved before, so look for "Branches and deploy contexts" if yours differs.

## Changing the project later

You receive a new zip. Replace the files, keep `.git`, commit, push:

```
(
  DEST="/Users/muhammad.sakhran/Documents/orbweave-web"
  SRC="$(ls -dt "$HOME"/Downloads/orbweave-web* 2>/dev/null | head -1)"
  [ -n "$SRC" ] || { echo "no download found"; exit 1; }
  T="$(mktemp -d /tmp/orbweave-web-new.XXXXXX)" || exit 1
  case "$SRC" in *.zip) unzip -q "$SRC" -d "$T" ;; *) rsync -a "$SRC"/ "$T"/ ;; esac
  rsync -a --delete --exclude .git --exclude node_modules "$T"/ "$DEST"/
  rm -rf "$T"
  cd "$DEST" && git status --short
)
```

Then, from that folder:

```
cd /Users/muhammad.sakhran/Documents/orbweave-web && git add -A && git commit -m "Update" && git push
```

Netlify builds the push by itself. Check: **Deploys** shows a new deploy that reaches Published, and then reloading the site (Cmd+Shift+R) shows the new version. Data (users, workspaces) is kept: it lives in Netlify Blobs, not in the files.

## Upgrading a site that runs the first version (username and role only)

Push the new files as described above. Nothing is deleted; on the first request after the deploy the server converts the old data once:

- Your old owner account stays the owner. Each old admin, editor and viewer becomes a member of every existing workspace with the matching role; the owner is the superadmin of those workspaces.
- **Everyone signs in with the same username and password as before.** Nothing else is asked, because `REQUIRE_2FA` is off. People can add an email address later; invitations by email reach an account once it has a confirmed address.
- If you do set `REQUIRE_2FA=on`: everyone must set up two-step verification at next sign-in and then add and confirm an email address. With no mail service the owner confirms their own address with the setup key, and the codes for everyone else appear in **Owner page → Outbox**.
- Set `SESSION_SECRET` and `SETUP_KEY` as before and do not change `SESSION_SECRET` afterwards.
- This conversion was tested against fabricated old data in the test suite, not against your real site. If you have data you cannot lose, export CSV or ArchiMate XML of each workspace first (Settings → Workspace).

## If the owner is locked out

You forgot the owner password, or (with `REQUIRE_2FA=on`) lost the phone and the recovery codes. The setup key proves you control the site and resets the owner's password and two-step verification. Run this in Terminal (it asks for each value without showing or storing the key and password; replace the address with your site's):

```
(
  printf 'Site address, like https://yourname.netlify.app: '; read -r U
  printf 'Owner username: '; read -r N
  printf 'Setup key: '; read -rs K; echo
  printf 'New password (12+ characters): '; read -rs P; echo
  U="$U" N="$N" K="$K" P="$P" node -e 'fetch(process.env.U.replace(/\/$/,"")+"/api/recover",{method:"POST",headers:{"x-orbweave":"1","content-type":"application/json"},body:JSON.stringify({setupKey:process.env.K,username:process.env.N,password:process.env.P})}).then(async r=>console.log(r.status,await r.text()))'
  unset K P
)
```

Check: it prints `200 {"ok":true}`. Then sign in with the new password (with `REQUIRE_2FA=on`, set up the authenticator again). A wrong key prints 403; five wrong tries from one address lock that address for a while. Not tried against a hosted site: the same route is covered by the automated tests.

## If something goes wrong

- **"Netlify Blobs has generated an internal error (Failed to decode token: Token expired)"**: fixed in the update that builds the storage client for every request. If you still see it, the site is running an older deploy: check Deploys shows the newest push as Published.

- **A message ends with "(reference abc123: SomeError: ...)"**: the server hit an unexpected problem and signed-in people see the technical reason. Send that whole line. The same reference is in the function log: Netlify, **Logs & metrics** (or **Observability**), **Functions**, `api`; search for the reference. This guide could not verify those menu names on your account.

- **"Server problem" on the first screen**: `SESSION_SECRET` missing, shorter than 32 characters, or the redeploy did not happen.
- **"Set the SETUP_KEY environment variable"**: same for `SETUP_KEY` (16 characters or more).
- **A person is locked out**: wait 15 minutes. With `REQUIRE_2FA=on`, a person who lost their authenticator uses a recovery code at sign-in, or the owner resets their two-step verification (Owner page → Accounts). A forgotten password is reset from the sign-in screen by email code.
- **Lost owner password (or, with `REQUIRE_2FA=on`, the authenticator and recovery codes)**: use the owner recovery above. It needs `SETUP_KEY` to still be set in Netlify.
- **No email arrives**: either no mail service is set (read the messages in Owner page → Outbox), or the provider refused it. Owner page → Overview → Email shows which provider is in use and has a test button. Resend without your own verified domain only delivers to your own Resend account address.
- **Everyone suddenly fails two-step sign-in**: `SESSION_SECRET` was changed. Put the old value back and redeploy.
