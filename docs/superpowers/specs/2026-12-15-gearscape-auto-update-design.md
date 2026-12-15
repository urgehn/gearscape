# GearScape Auto-Update — Design

**Date:** 2026-12-15
**Status:** approved (owner delegated the choice: "du velger det beste … gir mest mening")
**Branch:** work/live-gear

## Intent & why

Today GearScape notices a newer GitHub release and shows a banner whose button opens the release page in the browser; the player downloads and installs by hand (`src/main/update.js`, `frame.js` `updateBanner`). The owner wants a real one-click update: "Update now" should download, install and relaunch, so players stay current without leaving the app — and an update should reach everyone within minutes of being published. The owner left the approach to me.

## Chosen approach — hybrid (notifier + Squirrel engine)

Keep the existing GitHub-release check as the **notifier** (it already works, is tested, and gives a version + a release-page URL for the fallback). Add Electron's **Squirrel autoUpdater**, fed by the free official **`update.electronjs.org`** service, as the **engine** that actually downloads and installs on demand. "Update now" triggers the engine; if the engine can't run (not installed that way, feed unreachable, no release yet), the banner falls back to the download-page link — today's behavior. So the feature can only improve on what exists; it never strands the player.

Rejected: `update-electron-app` (its own dialog UI; we want our clean banner). Rejected: a fully automatic silent install (the owner wants the player to choose "now or later").

## What exists (built on, not over)

- `src/main/update.js` `createUpdateCheck({ http, currentVersion, repo, emit, … })` → `{ start, stop, check }`. Polls `api.github.com/repos/<repo>/releases/latest`, and on a newer tag emits `update-available { version, url }`. Timers/http injected; quiet on failure.
- `src/main/index.js`: builds the check with `UPDATE_REPO = 'urgehn/gearscape'`, starts it **only when `app.isPackaged`** (line ~380), `emit` sends to the window.
- Renderer: `index.js` subscribes `api.on('update-available', …)` → `store.set({ update })`; `frame.js` `updateBanner(update)` renders "GearScape X is out." + a **Download** button (`data-action="open-external" data-url=…`) + **Dismiss** (`data-action="dismiss-update"`). `open-external` → IPC `gs:openExternal` → `shell.openExternal`, gated to an allowlist (GitHub included).
- IPC (`src/main/ipc.js`): `CHANNELS` (invoke) + `EVENTS` (one-way to renderer) + `eventChannel(name)` (whitelist). `registerIpc({ …, openExternal, … })`. Preload (`src/preload.js`) exposes `window.gearscape` namespaces + `on(event, cb)`.
- Build: electron-forge **Squirrel.Windows** maker (produces `RELEASES` + `.nupkg` + `Setup.exe`), which `update.electronjs.org` serves.

## The design

### Engine — `src/main/autoUpdate.js` (new)

`createAutoUpdate({ autoUpdater, currentVersion, repo, platform, arch, emit, logger })` → `{ arm, install }`. All Electron surface is injected (the real `autoUpdater` from `electron`), so tests drive a fake and dev/smoke never touch it.

- **Feed:** `https://update.electronjs.org/<repo>/<platform>-<arch>/<currentVersion>` (the update.electronjs.org contract). `arm()` sets the feed URL and wires the autoUpdater events **once**:
  - `error` → `emit('update-status', { state: 'error' })` (and log).
  - `update-not-available` → `emit('update-status', { state: 'none' })`.
  - `update-downloaded` → if an install was requested, `autoUpdater.quitAndInstall()`; otherwise `emit('update-status', { state: 'ready', version })`.
- **install():** the "Update now" action. Marks install-requested, `emit('update-status', { state: 'downloading' })`, then `autoUpdater.checkForUpdates()` (Squirrel auto-downloads an available update, then fires `update-downloaded` → `quitAndInstall` relaunches). Any throw → `emit('update-status', { state: 'error' })`. If already downloaded, `quitAndInstall` at once.
- Never throws to the caller; every failure becomes an `error` status so the renderer can show the fallback.

### Wiring — `src/main/index.js`

Only when `app.isPackaged`: build the auto-update engine with the real `autoUpdater`, `app.getVersion()`, `UPDATE_REPO`, `process.platform`, `process.arch`, and the same `emit`; call `arm()` at startup (alongside `updateCheck.start()`). Pass its `install` into `registerIpc` as `installUpdate`. In dev/smoke the engine is never created, so nothing changes there.

### IPC — `src/main/ipc.js` + `src/preload.js`

- `CHANNELS.updateInstall = 'gs:update:install'`; handler `[CHANNELS.updateInstall]()` → `installUpdate?.()` (no-op when absent, e.g. unpackaged).
- `EVENTS.updateStatus = 'gs:event:update-status'` (added to the whitelist so `api.on('update-status', …)` is allowed).
- `registerIpc` gains an optional `installUpdate` parameter (default a no-op), so existing callers/tests are unaffected.
- Preload: add `update: { install: call(CHANNELS.updateInstall) }`.

### Renderer — `frame.js` banner + `index.js`

- Store gains `updateState: 'idle' | 'downloading' | 'error'` (default idle).
- `updateBanner(update, updateState)`:
  - idle: "GearScape X is out." + **Update now** (`data-action="install-update"`) + **Dismiss** (`data-action="dismiss-update"`).
  - downloading: "Updating to GearScape X… the app will restart." (no actions; the relaunch ends it).
  - error: "Couldn't update automatically." + **Download** (`data-action="open-external" data-url=…`, the fallback) + **Dismiss**.
- `index.js`: the `install-update` action calls `api.update.install()` and sets `updateState: 'downloading'`. Subscribe `api.on('update-status', …)`: `error` → `updateState: 'error'`; `downloading` → `'downloading'`; `ready`/`none` leave the banner (the next `checkForUpdates`/relaunch handles it). `dismiss-update` clears `update` and resets `updateState` to idle.

## Constraints / non-goals

- **Packaged-only.** The engine is created only under `app.isPackaged`; dev, tests and `npm run smoke` never construct it or reach the network for it.
- **Never silent, never forced:** the player clicks "Update now"; "Later"/Dismiss keeps working.
- **Always a fallback:** any engine failure surfaces the download-page link, so the feature is strictly additive to today's behavior.
- **CSP/allowlist unchanged** (the fallback still opens the GitHub release page, already allowed).
- No new runtime dependency (Electron's built-in `autoUpdater`; update.electronjs.org needs no client library).

## Hard dependency (for it to actually run)

`update.electronjs.org` serves updates only for a **public GitHub repo with published releases** carrying the Squirrel artifacts. Until the owner creates `urgehn/gearscape` (or the chosen org), makes it public, and publishes a release built by `npm run make`, the engine has nothing to fetch: `checkForUpdates` yields `update-not-available` or `error`, and the banner falls back to the download link. The code ships ready; it goes live the moment releases exist. (I never create or push the repo.)

## Verification

- Unit tests (engine logic with a fake autoUpdater): feed URL built correctly; `arm` wires events; `update-downloaded` installs only after `install()` was requested, else emits `ready`; `error`/`update-not-available` emit the right status; `install` emits `downloading` then checks; a throw becomes `error`; nothing throws to the caller.
- IPC test: `updateInstall` channel calls the injected `installUpdate`; `registerIpc` without it is a no-op.
- Renderer test: `updateBanner` renders the three states with the right actions; the `install-update` action calls `api.update.install()` and sets `downloading`.
- Full `npx vitest run` green (targeted, given the parallel-run flakiness); `npm run smoke` → `SMOKE OK`, outbound 0 (engine never constructed in smoke).
- Live download/install/relaunch: **cannot be verified in this session** (no releases, and autoUpdater only runs in the installed packaged app). Verified by the owner once releases exist.
