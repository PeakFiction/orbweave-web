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

Check: the end of the output reads `changes: 16 passed` and `server: 26 passed`. The temporary folder is deleted afterwards.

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

Check: open your site's address (`https://<name>.netlify.app`). You see **Set up Orbweave** with a setup key field. If you see "Server problem" with a message about `SESSION_SECRET`, the variable or the redeploy is missing.

## 7. Create the owner

On the Set up screen enter the setup key from step 6, a username (lower-case letters, digits, `.`, `-`, `_`), your name and a password of at least 12 characters. You are signed in as **owner**.

Then: **Create a workspace…**, choose Classic or Enterprise, name it. **Account** (the round button bottom-left) **Users…** creates the others: a random temporary password is shown once, to give to that person; they choose their own at first sign-in.

Optional hardening: delete the `SETUP_KEY` variable afterwards and redeploy. Setup is already refused once an owner exists.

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

## If something goes wrong

- **"Netlify Blobs has generated an internal error (Failed to decode token: Token expired)"**: fixed in the update that builds the storage client for every request. If you still see it, the site is running an older deploy: check Deploys shows the newest push as Published.

- **A message ends with "(reference abc123: SomeError: ...)"**: the server hit an unexpected problem and signed-in people see the technical reason. Send that whole line. The same reference is in the function log: Netlify, **Logs & metrics** (or **Observability**), **Functions**, `api`; search for the reference. This guide could not verify those menu names on your account.

- **"Server problem" on the first screen**: `SESSION_SECRET` missing, shorter than 32 characters, or the redeploy did not happen.
- **"Set the SETUP_KEY environment variable"**: same for `SETUP_KEY` (16 characters or more).
- **A person is locked out**: wait 15 minutes, or an admin resets their password in Users.
- **Lost owner password**: create a second owner (Users) right after setup so that one lost password never locks you out. Another owner resets the first one's password. If there is only one owner and the password is lost, the last resort is to remove the stored records `users/<yourname>` and `meta/owner` from the site's Netlify Blobs store (name: `orbweave`); the Set up screen then returns and the setup key creates a new owner, and workspaces are kept. This guide could not verify where the Netlify UI exposes Blobs data for editing; the Netlify CLI or support can do it if the UI does not.
