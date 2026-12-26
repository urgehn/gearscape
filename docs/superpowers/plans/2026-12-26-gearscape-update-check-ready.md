# Offer an update only once it is complete: implementation plan

**Goal:** GearScape offers a new version only when its files are all there and fit each other, says that a version is being prepared while they are not, and tries again by itself.

**Architecture:** `releases.js` finds the newest complete version on GitHub, `updateProvider.js` hands exactly that one to electron-updater, `updater.js` runs the checks, retries and states around the two. The page takes every status through one pure function.

**Spec:** [2026-12-26-gearscape-update-check-ready-design.md](../specs/2026-12-26-gearscape-update-check-ready-design.md)

## Global constraints

- Beta channel, order of versions, no downgrades, sha512 check, silent install, install on quit: unchanged.
- `src/main/ipc.js` and what it imports stay free of Node built-ins and electron. `src/main/index.js` is the only main module that imports electron. `src/shared/*` imports only inside `src/shared/`.
- Modules that `scripts/update-check.mjs` imports must run without `node_modules`.
- Texts for the user word for word as in the table of the spec.
- Tests first. No time limit in a test that a machine six times slower would miss.

## Review focus

1. A network that lets no request for one byte of an `.exe` through: the update is still installed, one check later.
2. Progress that still arrives from a failed download: the state stays `error`.
3. The player changes the channel while a check runs: the answer is for the new channel.
4. Pressing the button many times while a version is being published: one check at a time, the automatic retries are not used up.
5. A message left by an earlier check after a background retry had another answer: gone.

## Tasks

### 1. The order of versions in `src/shared/`

`compareVersions(a, b)` moves from `src/renderer/components/appVersion.js` to `src/shared/versionOrder.js`; `appVersion.js` exports it on.

### 2. `src/main/http.js`: a request that reads more than a body

`ask(url, { headers = {}, noStore = false }, read)` → what `read(response)` gives. Same User-Agent, limit, time limit and `HttpError` as the others.

### 3. `src/main/releases.js`

- `createReleases({ http, repo, now = Date.now, logger = console })` → `{ newest({ current, channel }) }` as in the spec.
- `readUpdateFile(text, version)` → `{ info, installers: [{ name, size }] }` or `null`.
- `blockMapFits(bytes, size)` → boolean.
- Tests: `test/main/releases.test.js`, against an invented GitHub (a map of addresses to answers).

### 4. `src/main/updateProvider.js`

`updateProviderFor(Provider, { info, repo })` → a class for `setFeedURL({ provider: 'custom', updateProvider })`. Tests with the real `Provider` of electron-updater.

### 5. `src/main/settings.js`, `src/main/ipc.js`

`updateInstalling`: null or a version. Written by the main process only (`OWN_SETTINGS`).

### 6. `src/main/updater.js`

- `createUpdater({ autoUpdater, Provider, releases, settings, currentVersion, repo, emit, logger, isThere, … })` → `{ start, checkNow, install, state }`.
- Logs `Update check: <version> is complete and is handed to the updater.` (the build run of update-check looks for it).
- Statuses: `{ state: 'preparing', version }`, `{ state: 'error', reason, url }`, `{ state: 'downloaded', version, failedBefore?: true }`.
- `src/main/index.js`: a client of its own (15 s, one at a time), `Provider` from electron-updater.
- Tests: `test/main/updater.test.js` with fakes; `test/main/updateFlow.test.js` with the real `NsisUpdater` against a local server, for the nine situations of the request.

### 7. The page

- `frame.js`: `updateBanner(shown)` texts, `checkFeedback(state, requested)` texts, `afterUpdateStatus(shown, payload)` → patch of the store.
- `index.js`: `update-status` goes through it; `check-update` removes the notice of an earlier check.

### 8. `update-check`, build mode

Branches `update-check/build-<anything>`: build this commit under an old number, package, install that, let it update itself to the newest public version. Checks: the installed app is that build, the finder handed the version over, no fallback to a full download. The path the release calls keeps every step it has and gets no condition that could skip it.

### 9. Release side

`scripts/check-release-files.mjs <folder> <channel>` holds `out/` against the rules of the finder; a step of `release.yml` before publishing. `docs/RELEASING.md` and the comment in `release.yml` put right.

### 10. Verification

Independent review, `npm test`, `npm run test:ci`, build, smoke, `check:profile`, a built app on a throwaway profile, the build mode on GitHub's Windows machine on the commit that is to be released, PR, release, the finder against github.com during the release, `update-check`.
