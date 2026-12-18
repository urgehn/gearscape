# R1 — Installed Beta Distribution & Automatic Updates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Commit cadence override:** the R1 work order mandates *one isolated commit* on `work/live-gear` after an independent whole-branch review. Implement and review task-by-task as usual, but do **not** commit per task — stage nothing until the whole branch is built, green, and reviewed, then make a single commit (see "Commit & Review Protocol"). This plan was adversarially reviewed by three Opus lenses on 2026-12-18; their blocking findings are folded into the tasks below.

**Goal:** Replace GearScape's Electron Forge / Squirrel.Windows packaging and updater with electron-builder / NSIS / electron-updater, delivering installable Windows beta builds with beta+stable channels, background download with progress, clear notifications, user-controlled install, and preserved user data across updates.

**Architecture:** electron-builder packages a standalone webpack build (`dist/`) into an NSIS installer and publishes to GitHub Releases with per-version channel manifests (`beta.yml` for `-beta` builds, `latest.yml` for stable builds). A new main-process `createUpdater()` wraps electron-updater's `autoUpdater` (dependency-injected for tests) as an 8-state machine that the renderer renders as an update banner. The Electron Forge webpack plugin — which injected `MAIN_WINDOW_WEBPACK_ENTRY` / `MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY` and built `.webpack/` — is replaced by a hand-run webpack build plus a `__dirname`-relative entry resolver in `src/main/index.js`.

**Tech Stack:** Electron 44, webpack 5 (standalone + html-webpack-plugin), electron-builder (NSIS target, GitHub publish), electron-updater (prod dependency, webpack-external), Vitest. Vanilla-JS ESM. Windows is the only shipped installer target; deb/rpm/zip makers are dropped.

**Spec:** The R1 work order pasted on 2026-12-18 (reproduced in substance in the "R1 Spec" appendix at the foot of this plan — executors read both the tasks and that appendix). Supersedes the Squirrel-based `docs/superpowers/specs/2026-12-15-gearscape-auto-update-design.md`.

## Global Constraints

- **Branch & commit:** work on `work/live-gear` only. **One isolated commit** after independent review. No push, no tag, no merge, no publish, no actual GitHub release, no changes to `main`.
- **Updater stack:** electron-builder + NSIS + electron-updater (product-owner decision 2026-12-18). No Squirrel, no `update.electronjs.org`.
- **Version:** `2.4.2-beta.1` for the first beta — a semver non-downgrade from `2.4.1` (core `2.4.2 > 2.4.1`). Never reset to `0.1.0`. `package.json.version` must equal `src/shared/releases.json[0].version` (pinned by `test/shell.test.js`). Every version *consumer* must accept a prerelease suffix — not only the `settings.js` regex but `src/renderer/components/appVersion.js`'s numeric `compareVersions` (see Task 6).
- **Channels:** `beta` and `stable`. The app sets, after assigning `autoUpdater.channel` (which has a side effect — it turns `allowDowngrade` on): `autoUpdater.allowDowngrade = false` **and** `autoUpdater.allowPrerelease = (channel === 'beta')` — electron-updater auto-defaults `allowPrerelease` to true when the running version has a prerelease component (our beta build), so it MUST be reset explicitly or a Stable user is offered prereleases. A `-beta` build emits `beta.yml`; a stable build emits `latest.yml`. **Do NOT set `generateUpdatesFilesForAllChannels`** — it would make a beta build also write `latest.yml` and offer the beta to Stable users. Channel selection in Settings must take effect in-session (re-apply on `checkNow()`), not only after restart. A beta install must never silently downgrade or jump channels.
- **Updater states (exact vocabulary):** `idle`, `checking`, `up-to-date`, `update-available`, `downloading`, `downloaded`, `installing`, `error`.
- **User control:** never force a restart during active use; install only on explicit user action or on app quit. Never block startup because GitHub is unreachable. Offline / timeout / rate-limit / failed download / bad checksum / bad metadata must degrade gracefully (error state + fallback to the releases page), never crash.
- **Data preservation:** persistent state stays under `app.getPath('userData')` = `%AppData%\GearScape` (Roaming), unchanged by the migration. The userData folder name is derived at runtime from `app.getName()` → the **bundled `package.json` `name`/`productName`** (`gearscape`/`GearScape`), NOT from `electron-builder.yml` (which only names the exe/shortcuts). Keep both unchanged; `test/shell.test.js`'s `pkg.name`/`pkg.productName` assertions are the real guard and must be preserved. An update or uninstall must never delete userData (`nsis.deleteAppDataOnUninstall: false`). The real `~/.runelite` source stays read-only. Verify account/settings/Focus/Advisor survive.
- **Install hygiene:** NSIS install must not create duplicate installations or conflicting startup entries; set `app.setAppUserModelId`. Document+QA the one-time Squirrel→NSIS manual transition (product owner is the only v2.4.1 user → clean cut, no migration bridge).
- **Security (unchanged):** sandbox, contextIsolation, nodeIntegration:false, single-instance lock, CSP (meta tag in `src/index.html`, untouched), window-open deny, will-navigate guard, permission deny. Preserve Electron fuses (RunAsNode off, cookie encryption on, Node CLI/inspect off, embedded asar integrity on, OnlyLoadAppFromAsar on) via `electron-builder`'s `electronFuses`. ASAR + asar integrity on. No unsafe updater op exposed over unrestricted renderer IPC — go through the existing `contextBridge` + trusted-sender gate. No telemetry, no cloud account service, no secret embedded in the app.
- **CI:** least-privilege (`permissions: contents: write`), GitHub-token only in CI env (never in the app), never auto-publish on ordinary commits (trigger = `workflow_dispatch` or a `v*` tag), a failed test or build blocks publish. **Authored but not triggered in this batch.**
- **Splash fence:** do **not** edit `src/index.html` or `src/renderer/loader.js`; do **not** read `docs/superpowers/plans/2026-10-13-gearscape-stage-1-foundation.md`. **`src/renderer/index.js` is also under the standing splash fence** — editing it (required by Task 7) needs an explicit product-owner waiver; see "Open Decision".
- **Files:** LF line endings.

### Open Decision (blocks Task 7 only)

R1's richer update UI (progress %, the `downloaded`→"Restart to update" state, `checking`, the manual-check wiring) can only be implemented in `src/renderer/index.js` (event subscriptions at `:687-694`, banner state at `:89/:188`, actions at `:393-402`). That file is under the splash fence. **The waiver to edit the update-banner wiring in `src/renderer/index.js` (not the splash wiring) is REQUIRED for R1 Part 4 compliance** — specifically Part 4 item (4) download progress and item (6) completed-download notification, which the *current* `index.js` wiring (forwards only `error`/`downloading`) cannot surface. Tasks 1–6 and 8–11 do not touch `index.js`. **If the waiver is declined, R1 Part 4 is recorded as partially unmet (progress + completed-download not shippable) and escalated to the product owner — not silently shipped as a "product limitation."** The reduced-UI fallback (Settings-card manual check + `frame.js` banner limited to the states the current wiring forwards) is a non-R1 contingency only.

## Review Focus

- **Prerelease version strings** (`2.4.2-beta.1`) through every consumer: the `X.Y.Z`-only regex in `settings.js` (`VERSION`, `isInstalled`) **and** the numeric `compareVersions` in `src/renderer/components/appVersion.js` (`.split('.').map(Number)` → `NaN`), which breaks `appVersion.test.js` ordering and silently kills the "what's new" news card. (Task 6)
- **Offline / GitHub unreachable at startup** → window opens normally, updater lands in `error` or stays `idle`, nothing blocks. (Task 3)
- **Channel isolation & switch** — `allowPrerelease` must be off on Stable (not left at its auto-true default on a beta build), no `latest.yml` emitted for a beta build, and a beta→stable switch must not auto-downgrade or surface prereleases; the switch must take effect in-session. (Tasks 2, 3, 8)
- **userData path identity pre/post migration** — a wrong bundled `package.json` `name`/`productName` silently relocates `%AppData%\GearScape` and strands all account/settings/Focus/Advisor data. (Tasks 10, 11)
- **Interrupted / failed download, 404 on `beta.yml`, corrupt manifest, checksum mismatch** → `error` state + releases-page fallback, no crash, app still usable. (Task 3)
- **Dev run and smoke run after Forge removal** — `npm start` and `node scripts/smoke.mjs` must still launch the app via `electron` directly (ESM `createRequire('electron')`, `dist/` built first). (Tasks 1, 9)

---

## File Structure

**Build / packaging**
- `package.json` — version; scripts (`build`, `dev`/`start`, `package`/`make`/`publish` all chaining `npm run build` first); `main` → `dist/main/index.js`; deps (add `electron-builder`+`html-webpack-plugin` as devDeps, `electron-updater` as a **production** dependency; drop `@electron-forge/*`, `electron-squirrel-startup`).
- `electron-builder.yml` (new) — appId, productName, NSIS (`artifactName: GearScape-Setup.${ext}`, `deleteAppDataOnUninstall:false`), GitHub publish, fuses, asar. No `generateUpdatesFilesForAllChannels`.
- `webpack.config.js` (new) — exports `[mainConfig, preloadConfig, rendererConfig]`; `externals` for `electron` + `electron-updater`; renderer `output.publicPath: './'` + `HtmlWebpackPlugin({ minify: false })`. Reuses existing module rules + `webpack.build.js` DefinePlugin.
- `forge.config.js` — **deleted**. `.gitignore` — `.webpack/`→`dist/`, add `out/`.

**Main process**
- `src/main/index.js` — entry resolver (single `__dirname`-relative, `pathToFileURL`); swap Squirrel `createAutoUpdate`+`createUpdateCheck` for `createUpdater`; remove `squirrelStartup` import + rewrite the single-instance gate; remove `autoUpdater` from the `electron` import, import it from `electron-updater`; `app.setAppUserModelId`.
- `src/main/updater.js` (new) — `createUpdater(...)`, the 8-state electron-updater wrapper. Replaces `src/main/autoUpdate.js` **and** the notifier role of `src/main/update.js`.
- `src/main/autoUpdate.js`, `src/main/update.js` — **deleted**.
- `src/main/ipc.js` — add `updateCheck` channel + handler; richer `update-status` payload doc; keep `updateInstall`.
- `src/main/settings.js` — add `updateChannel`; prerelease-aware version validators.

**Preload / renderer**
- `src/preload.js` — expose `update.check`.
- `src/renderer/frame.js` — extend `updateBanner` for all 8 states incl. progress %.
- `src/renderer/index.js` — (fence-waiver) richer `update-status` subscription, `check-update`/`restart-update` actions.
- `src/renderer/views/settings.js` — "Updates" card: channel select + "Check for updates" button + state line.
- `src/renderer/components/appVersion.js` — prerelease-aware `compareVersions`.

**Shared**
- `src/shared/releases.json` — prepend the `2.4.2-beta.1` entry. `src/shared/build.js` — unchanged (reads `releases[0].version`).

**CI** — `.github/workflows/release.yml` (new).

**Scripts** — `scripts/smoke.mjs` + `scripts/dev-profile.mjs` launch `electron` directly (not `electron-forge`).

**Tests** — `test/main/updater.test.js` (new), `test/main/builder-config.test.js` (new), `test/main/data-preservation.test.js` (new), `test/shell.test.js` (rewrite), `test/assets.test.js` (update), `test/main/settings.test.js` (prerelease + `updateChannel`), `test/renderer/components/appVersion.test.js` (prerelease), the `frame` banner test, `test/main/ipc.test.js` (new channel), `test/preload.test.js` (new call). Delete `test/main/autoUpdate.test.js`, `test/main/update.test.js`.
- `docs/superpowers/qa/2026-12-18-r1-windows-manual-qa.md` (new) — manual Windows QA + Squirrel→NSIS transition + A→B scenario + **Part 6 recovery route** + **Part 2 beta-eligibility rule**.
- `README.md` — reconcile the three `GearScape-Setup.exe` download links with the NSIS `artifactName`.

---

## Commit & Review Protocol

1. Implement tasks in order; run that task's tests + the full suite after each, but **do not `git add`/`git commit`**.
2. After the last task: full suite green + architecture/import fence green + (on Windows, where feasible) a local `npm run package` (`electron-builder --dir`) that produces an unpacked app without publishing, and a smoke of that unpacked build.
3. Dispatch the whole-branch independent adversarial review (most-capable model). Resolve every Critical/Important.
4. Stage **only** the intended files (never `.superpowers/`, `.vitest/`, `out/`, `dist/`) and make **one** commit on `work/live-gear`.
5. Report. No push/tag/publish.

---

## Task 1: Build-system migration — replace Electron Forge with a standalone webpack build

**Files:** Create `webpack.config.js`; Modify `package.json`, `.gitignore`, `src/main/index.js`; Delete `forge.config.js`; Test `test/shell.test.js` (final assertions in Task 10).

**Interfaces:**
- Produces: a build emitting `dist/main/index.js`, `dist/preload/index.js`, `dist/renderer/index.html` (+ hashed renderer JS/assets). `src/main/index.js` resolves the renderer URL as `pathToFileURL(path.join(__dirname,'../renderer/index.html')).href` and the preload as `path.join(__dirname,'../preload/index.js')` — identical in dev-unpacked and inside `app.asar`. `package.json.main` → `dist/main/index.js`. electron-updater is a prod dependency, webpack-external.

- [ ] **Step 1: Pin versions.** Run: `npm info electron-builder version && npm info electron-updater version`. Pick latest stable majors listing Electron ≥44 support; record in the ledger, **and** record whether this electron-updater uses `autoInstallOnAppQuit` (v6) or `autoInstallEvent` (v8+) — Task 3 depends on which.
- [ ] **Step 2: Write `webpack.config.js`** exporting three configs: main (`target: electron-main` → `dist/main`), preload (`target: electron-preload` → `dist/preload`), renderer (`target: web` → `dist/renderer`, `HtmlWebpackPlugin({ template: './src/index.html', minify: false })`, `output.publicPath: './'`). Reuse the module rules from `webpack.main.config.js`/`webpack.renderer.config.js` and the `webpack.build.js` DefinePlugin. `output.clean: true`. Add `externals: { electron: 'commonjs2 electron', 'electron-updater': 'commonjs2 electron-updater' }` to the main config so electron-updater loads at runtime from the packaged prod `node_modules` (electron-builder always copies prod deps into the asar; bundling electron-updater's tree is fragile).
- [ ] **Step 3: Add the `html-webpack-plugin` devDependency.**
- [ ] **Step 4: Rewrite `src/main/index.js` build coupling** (scope: more than the resolver): (a) add `import { pathToFileURL } from 'node:url'`; (b) replace the three Forge magic-global use-sites (`:136`, `:350`, `:373`) with the `__dirname`-relative resolver; (c) **remove `import squirrelStartup from 'electron-squirrel-startup'` (`:12`) and rewrite the gate (`:461`)** to `if (!app.requestSingleInstanceLock()) { app.quit(); } else { startTheApp(); }` (NSIS passes no Squirrel args; keep the `!app.requestSingleInstanceLock()` pattern that `shell.test.js:149` asserts). Leave the electron `autoUpdater` import change to Task 4.
- [ ] **Step 5: Rewrite `package.json` scripts & deps.** Scripts: `build` = `webpack --mode production`; `dev`/`start` = watch build + `electron dist/main/index.js` (via `scripts/dev.mjs` or `concurrently`); `package` = `npm run build && electron-builder --dir`; `make` = `npm run build && electron-builder`; `publish` = `npm run build && electron-builder --publish always`. `main` → `dist/main/index.js`. Remove all `@electron-forge/*` + `electron-squirrel-startup`; add `electron-builder`+`html-webpack-plugin` (devDeps), **`electron-updater` (dependencies)**, (`concurrently` if used).
- [ ] **Step 6: Delete `forge.config.js`; update `.gitignore`** (`.webpack/`→`dist/`, add `out/`).
- [ ] **Step 7: Build.** Run: `npm run build`. Expected: the three `dist/` entries exist; no webpack errors (notably no `Module not found: electron-squirrel-startup`).
- [ ] **Step 8: Full suite.** Run: `npx vitest run`. Expected: only the Forge-coupled tests (`shell.test.js`, `assets.test.js`) fail — rewritten in Task 10. Record the failing set.

## Task 2: electron-builder configuration (NSIS, GitHub publish, channels, fuses, data preservation, installer name)

**Files:** Create `electron-builder.yml`; Modify `src/main/index.js` (`app.setAppUserModelId`), `README.md`; Test `test/main/builder-config.test.js` (new).

**Interfaces:** Produces an electron-builder config that keeps userData at `%AppData%\GearScape`, NSIS per-user single install with the fixed installer name, GitHub provider, fuses mirroring the current `FusesPlugin`, `asar: true`, and **no** `generateUpdatesFilesForAllChannels`.

- [ ] **Step 1: Write the failing config test** `test/main/builder-config.test.js` (load `electron-builder.yml` via js-yaml): assert `productName === 'GearScape'`; `appId` a fixed reverse-DNS string; `win.target` includes `'nsis'`; `win.icon === 'assets/icon.ico'`; `nsis.artifactName === 'GearScape-Setup.${ext}'`; `nsis.deleteAppDataOnUninstall === false`; `nsis.perMachine === false`; `publish.provider === 'github'` with `owner: 'urgehn'`/`repo: 'gearscape'`; `asar === true`; `electronFuses` sets `runAsNode:false, onlyLoadAppFromAsar:true, enableEmbeddedAsarIntegrityValidation:true, enableCookieEncryption:true, enableNodeOptionsEnvironmentVariable:false, enableNodeCliInspectArguments:false`; and `generateUpdatesFilesForAllChannels` is **absent/false**.
- [ ] **Step 2: Run to fail.** Run: `npx vitest run test/main/builder-config.test.js`. Expected: FAIL.
- [ ] **Step 3: Write `electron-builder.yml`** with those values. `appId: com.gearscape.app` (fixed; record). `directories.output: out`. `files: [dist/**/*, package.json]`. `nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: false, deleteAppDataOnUninstall: false, createDesktopShortcut: true, shortcutName: GearScape, runAfterFinish: true, artifactName: GearScape-Setup.${ext} }`. `publish: { provider: github, owner: urgehn, repo: gearscape }`. `electronFuses` block. (GitHub prerelease-flag/`releaseType` for betas is a deferred-publish decision — recorded in "Remaining prerequisites".)
- [ ] **Step 4: `app.setAppUserModelId('com.gearscape.app')`** in `src/main/index.js` before the window is created (one Start-menu/taskbar identity; a presence test lives in Task 10's shell rewrite).
- [ ] **Step 5: Reconcile `README.md`.** The permanent link `…/releases/latest/download/GearScape-Setup.exe` (README `:8`, `:29`, `:113`) keeps working because `artifactName` pins `GearScape-Setup.exe`; verify the three links resolve against the NSIS output and note that `releases/latest` points at the newest **non-prerelease**, so beta prereleases don't move the stable download button. Change links only if the filename differs.
- [ ] **Step 6: Run to pass.** Run: `npx vitest run test/main/builder-config.test.js`. Expected: PASS.
- [ ] **Step 7 (Windows, where feasible): local packaged build + asar image check.** Run: `npm run package`. Expected: `out/win-unpacked/GearScape.exe` launches and reads/writes `%AppData%\GearScape`; the logo + boss icons load from the asar (catches a `publicPath` regression that a loose-`dist/` run would miss). Document in the QA doc if the runner can't build.

## Task 3: The updater state machine (`src/main/updater.js`)

**Files:** Create `src/main/updater.js`; Delete `src/main/autoUpdate.js`+`src/main/update.js`; Test `test/main/updater.test.js` (new); delete `test/main/autoUpdate.test.js`+`test/main/update.test.js`.

**Interfaces:**
- Produces: `createUpdater({ autoUpdater, settings, currentVersion, repo, emit, logger = console, autoDownload = true, watchdogMs = 2*60*1000, setTimeoutImpl = setTimeout, clearTimeoutImpl = clearTimeout }) → { start(), checkNow(), install(), state() }`.
  - Emits `update-status` `{ state, version?, percent?, url? }` (state ∈ the 8-state vocabulary) and `update-available` `{ version, url }`.
  - `applyChannel()` (internal, called by `start()` and `checkNow()`): reads `settings.get().updateChannel`, sets `autoUpdater.channel = channel==='beta' ? 'beta' : 'latest'`, **then** `autoUpdater.allowDowngrade = false` and `autoUpdater.allowPrerelease = (channel === 'beta')` — order matters because assigning `channel` turns `allowDowngrade` on.
  - `start()`: `applyChannel()`, `autoDownload`, `autoInstallOnAppQuit=true` (or `autoInstallEvent='onQuit'` per Task 1 Step 1), wire events, schedule first check (`firstDelayMs=10_000`) + periodic (`everyMs=6h`); never throws; offline is a quiet `error`/`idle`.
  - `checkNow()`: `applyChannel()` (so an in-session channel change takes effect), emit `checking`, `checkForUpdates()` with a watchdog.
  - `install()`: emit `installing`, `quitAndInstall()`.
- Consumes: `settings` (`updateChannel` from Task 5).

- [ ] **Step 1: Write the failing tests** `test/main/updater.test.js`. Model the fake `autoUpdater` on `autoUpdate.test.js`'s injection pattern **but make `channel` a setter with the real side effect**: assigning `channel` sets `this.allowDowngrade = true` (so a test fails unless the impl forces `allowDowngrade=false` *after* `channel`). Assert, each its own test:
  - `start()`/`checkNow()` set `channel` from `settings` (`'beta'`→`'beta'`, `'stable'`→`'latest'`), then `allowDowngrade === false` and `allowPrerelease === (channel==='beta')` (true for beta, false for stable) — ordering proven via the setter side effect.
  - `checking-for-update` → `{state:'checking'}`; `update-available` → `{state:'update-available', version}` + an `update-available` event `{version,url}`; `download-progress {percent:42.7}` → `{state:'downloading', percent:42}` (pin the rounding rule); `update-downloaded` → `{state:'downloaded', version}`; `update-not-available` → `{state:'up-to-date'}`; `error` → `{state:'error', url}` (releases page); `install()` → `{state:'installing'}` then one `quitAndInstall()`.
  - watchdog: `checkNow()` with no resolving event within `watchdogMs` → `{state:'error'}`.
  - `start()` never throws when `checkForUpdates` throws (offline).
  - changing `settings.updateChannel` then `checkNow()` uses the NEW channel with flags re-forced.
- [ ] **Step 2: Run to fail.** Run: `npx vitest run test/main/updater.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `createUpdater`** per the Interfaces. Releases-page fallback = `https://github.com/${repo}/releases`.
- [ ] **Step 4: Run to pass.** Run: `npx vitest run test/main/updater.test.js`. Expected: PASS.
- [ ] **Step 5: Delete `src/main/autoUpdate.js`, `src/main/update.js`, their tests.** NOTE: `src/main/index.js` still imports `createAutoUpdate`/`createUpdateCheck` until **Task 4** rewires it — no build is run between Task 3 and Task 4 (the single-commit protocol builds only at the end). Run: `npx vitest run`. Expected: no test imports the deleted modules at runtime; record any dangling reference for Task 4.

## Task 4: Wire the updater into the app + IPC

**Files:** Modify `src/main/index.js`, `src/main/ipc.js`, `src/preload.js`; Test `test/main/ipc.test.js`, `test/preload.test.js`.

**Interfaces:** Consumes `createUpdater` (Task 3). Produces IPC channel `updateCheck: 'gs:update:check'`; preload `window.gearscape.update.check()`; `registerIpc` gains `checkUpdate` (from `updater.checkNow`) alongside `installUpdate`.

- [ ] **Step 1: Write failing tests.** `test/main/ipc.test.js`: `gs:update:check` invokes the injected `checkUpdate`. `test/preload.test.js`: `window.gearscape.update.check` → `CHANNELS.updateCheck`.
- [ ] **Step 2: Run to fail.** Run: `npx vitest run test/main/ipc.test.js test/preload.test.js`. Expected: FAIL.
- [ ] **Step 3: Add `updateCheck` to `CHANNELS`**, register `[CHANNELS.updateCheck]() { checkUpdate?.(); }`, add `checkUpdate` to `registerIpc` params; expose `update.check` in `src/preload.js`.
- [ ] **Step 4: Wire `src/main/index.js`:** **remove `autoUpdater` from the `electron` import (`:11`)** and add `import { autoUpdater } from 'electron-updater'` (keep `net` etc.); build `const updater = app.isPackaged && !smokeCheck ? createUpdater({ autoUpdater, settings, currentVersion: app.getVersion(), repo: UPDATE_REPO, emit: sendToWindow }) : null;`; pass `installUpdate: updater?.install`, `checkUpdate: updater?.checkNow` to `registerIpc`; call `updater?.start()` in the packaged `onReady` path; remove the old `createAutoUpdate`/`createUpdateCheck` imports + usage.
- [ ] **Step 5: Run to pass + full suite.** Run: `npx vitest run`. Expected: targeted files PASS; `shell.test.js`/`assets.test.js` still pending Task 10.

## Task 5: Settings — `updateChannel` + prerelease-aware version validation

**Files:** Modify `src/main/settings.js`; Test `test/main/settings.test.js`.

**Interfaces:** `DEFAULT_SETTINGS.updateChannel = 'beta'`; validator accepts only `'beta'|'stable'`; `VERSION` accepts `X.Y.Z` and `X.Y.Z-<prerelease>`; `isInstalled`/`isVersionOrNull` accept prerelease. Consumed by Task 3 and Task 8.

- [ ] **Step 1: Write failing tests.** `updateChannel` defaults `'beta'`; `set({updateChannel:'stable'})` persists; `set({updateChannel:'nightly'})` rejected (stays `'beta'`); `installed` with `version:'2.4.2-beta.1'` accepted+stored; `newsSeen:'2.4.2-beta.1'` accepted.
- [ ] **Step 2: Run to fail.** Run: `npx vitest run test/main/settings.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement:** add `updateChannel: 'beta'` + validator `(v)=>v==='beta'||v==='stable'`; `VERSION = /^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-[0-9A-Za-z][0-9A-Za-z.-]*)?$/`; confirm `isInstalled`/`isVersionOrNull` use it.
- [ ] **Step 4: Run to pass.** Run: `npx vitest run test/main/settings.test.js`. Expected: PASS.

## Task 6: Version bump to `2.4.2-beta.1` + prerelease-aware `compareVersions`

**Files:** Modify `package.json`, `src/shared/releases.json`, `src/renderer/components/appVersion.js`; Test `test/renderer/components/appVersion.test.js`, `test/shell.test.js` (metadata).

**Interfaces:** Consumes Task 5's prerelease-aware settings validators. Produces `app.getVersion()`/`BUILD.version` = `2.4.2-beta.1` and a `compareVersions` that orders prereleases correctly.

- [ ] **Step 1: Write failing `appVersion` tests.** In `test/renderer/components/appVersion.test.js`: `compareVersions('2.4.2-beta.1','2.4.1') > 0` (core `2.4.2 > 2.4.1`); `compareVersions('2.4.2-beta.1','2.4.2') < 0` (prerelease below its release); `compareVersions('2.4.2-beta.2','2.4.2-beta.1') > 0`; and a `newsOf()` case asserting the `2.4.2-beta.1` "what's new" entry surfaces when `installed.previous === '2.4.1'`. Also keep the existing descending-order assertion (`:76`) green with the beta prepended.
- [ ] **Step 2: Run to fail.** Run: `npx vitest run test/renderer/components/appVersion.test.js`. Expected: FAIL (current `.split('.').map(Number)` yields `NaN` → `compareVersions('2.4.2-beta.1','2.4.1')===0`).
- [ ] **Step 3: Make `compareVersions` prerelease-aware** in `src/renderer/components/appVersion.js`: parse the core `[major,minor,patch]` from the part before `-`, compare numerically; on an equal core, a version **with** a prerelease ranks below one **without**, and two prereleases compare by their suffix. So `2.4.2-beta.1 > 2.4.1`, `2.4.2-beta.1 < 2.4.2`, `2.4.2-beta.2 > 2.4.2-beta.1`.
- [ ] **Step 4: Prepend to `src/shared/releases.json`** `{ "version": "2.4.2-beta.1", "date": "2026-12-18", "changes": [<one short, plain, human line: first installable beta on the new auto-updater>] }` (newest-first). Set `package.json.version` to `2.4.2-beta.1`.
- [ ] **Step 5: Run to pass + full suite.** Run: `npx vitest run test/renderer/components/appVersion.test.js test/shell.test.js -t "package metadata"` then `npx vitest run`. Expected: PASS; `pkg.version === releases[0].version`; no new failures. If a separate test asserts an `X.Y.Z`-only release format, update it for the prerelease suffix.

## Task 7: Renderer update banner — all 8 states (**requires fence waiver**)

**Files:** Modify `src/renderer/frame.js` (`updateBanner`), `src/renderer/index.js` (**fence waiver**); Test the `frame` banner test (+ `test/renderer/` index wiring if a harness exists).

**Interfaces:** Consumes `update-status` `{state,version?,percent?,url?}` + `update-available` `{version,url}` (Task 3) and `window.gearscape.update.check()` (Task 4). Renderer store holds `update`, `updateState`, `updatePercent`.

- [ ] **Step 1: Confirm the waiver is granted** (recorded in the ledger). If declined → reduced-UI fallback (Open Decision), record R1 Part 4 items 4+6 as unmet, escalate, skip the `index.js` steps.
- [ ] **Step 2: Write failing `updateBanner` tests** (one per state): `update-available`→`data-action="install-update"`; `downloading`→shows `${percent}%`; `downloaded`→`data-action="restart-update"` + "Restart to update"; `error`→`data-action="open-external"` with the releases url; `checking`→subtle "Checking…"; `up-to-date`/`idle`→`''`.
- [ ] **Step 3: Run to fail.** Expected: FAIL.
- [ ] **Step 4: Extend `updateBanner(update, updateState, percent)`** in `frame.js` for the 8 states (keep the `isRecord` guard-returns-`''` contract).
- [ ] **Step 5 (waiver): extend `src/renderer/index.js`** — store defaults (`update:null, updateState:'idle', updatePercent:0`); the `update-status` subscription sets `updateState` for every state and `updatePercent` from `payload.percent`; the render call passes `state.updatePercent`; add actions `'check-update'` (→ `api.update.check()`, set `updateState:'checking'`) and `'restart-update'` (→ `api.update.install()`, set `updateState:'installing'`). Keep `install-update`/`dismiss-update`.
- [ ] **Step 6: Run to pass + full suite.** Expected: PASS.

## Task 8: Settings "Updates" card — channel + manual check

**Files:** Modify `src/renderer/views/settings.js`; Test the settings-view test if one exists.

**Interfaces:** Consumes `settings.get()/set()`, `window.gearscape.update.check()`, `updateChannel`. Produces an "Updates" `<section class="card">`: channel `<select>` (`data-input="update-channel"`, Beta/Stable) via `saveSettings(ctx, {updateChannel})`, a "Check for updates" button (`data-action="check-updates"` → `ctx.api.update.check()`), and a one-line channel/state hint.

- [ ] **Step 1: Write the failing view test** (if a harness exists): the channel select reflects `settings.updateChannel`; the "Check for updates" button renders.
- [ ] **Step 2: Run to fail.** Expected: FAIL.
- [ ] **Step 3: Implement** the card (mirror `soundSection`/`appearanceSection`): select render + `inputs['update-channel'](ctx, value)` → `saveSettings(ctx, { updateChannel: value === 'stable' ? 'stable' : 'beta' })`; `actions['check-updates'](ctx)` → `ctx.api.update.check()`.
- [ ] **Step 4: Run to pass.** Expected: PASS.

## Task 9: Smoke + dev launch migration (off Electron Forge)

**Files:** Modify `scripts/smoke.mjs`, `scripts/dev-profile.mjs`, `src/main/smoke.js` (comment only); Test `test/main/smoke.test.js` (keep green), `test/scripts/` if present.

**Interfaces:** Consumes the `dist/` build (Task 1) + the `--smoke` argv. Produces smoke/dev launched via the `electron` binary directly.

- [ ] **Step 1: Read `test/main/smoke.test.js` + any `test/scripts/` test** first; they test `src/main/smoke.js` argv/env logic (unchanged). Record anything coupled to the forge spawn (per recon, `test/scripts/smokeProfile.test.js` imports only `passVerdict`/`smokeSummary`).
- [ ] **Step 2: Rewrite `scripts/smoke.mjs` `runPass`** to `spawn(electronPath, ['dist/main/index.js','--smoke'], {...})` where `const electronPath = createRequire(import.meta.url)('electron')` (the file is ESM — a bare `require` throws). **Build `dist/` once before both passes** (not "if absent", so a stale tree can't false-green); keep the verdict-parse + kill logic; re-check the `OVERALL_TIMEOUT_MS` budget now that the launch no longer runs webpack.
- [ ] **Step 3: Rewrite `scripts/dev-profile.mjs`** to launch `electron dist/main/index.js` with a custom `--user-data-dir`, dropping `npx electron-forge start`.
- [ ] **Step 4: Update the forge-dev-server comment** in `src/main/smoke.js:33`.
- [ ] **Step 5: Run smoke + its test.** Run: `node scripts/smoke.mjs && npx vitest run test/main/smoke.test.js`. Expected: smoke PASS (seeded + unseeded), test green. (Headless runner → document that smoke needs a display; defer to manual QA.)

## Task 10: Rewrite the Forge-coupled architecture tests

**Files:** Modify `test/shell.test.js`, `test/assets.test.js`.

**Interfaces:** Consumes the new build shell (Tasks 1–2). Produces architecture pins for the electron-builder/webpack shell.

- [ ] **Step 1: Rewrite `test/shell.test.js`:** **PRESERVE** `pkg.name === 'gearscape'` and `pkg.productName === 'GearScape'` (the real userData determinant via `app.getName()`) and `pkg.version === releases[0].version`; change `pkg.main` to `'dist/main/index.js'`; drop the `forge.config.js` require and the `plugin-webpack`/`.webpack/main` assertions; assert the new `webpack.config.js` entries resolve to existing files (`src/main/index.js`, `src/index.html`, `src/renderer/index.js`, `src/preload.js`); keep the CSP-in-`index.html` source test; **remove the dev-CSP (`devContentSecurityPolicy`) test** — there is no Forge dev server now; CSP comes only from the `index.html` meta (note this in the test); update the window-security `preload:` pattern from the `MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY` literal to the new resolver expression; keep every other window-security assertion (incl. `!app.requestSingleInstanceLock()`).
- [ ] **Step 2: Add an emitted-output assertion** (here or Task 1): build, then read `dist/renderer/index.html` and assert exactly one `<script>`, the CSP `<meta>` present and unaltered, no inline/remote script, and the two srcless splash `<img>`s intact. (The source-file CSP test does not cover the emitted output.)
- [ ] **Step 3: Update `test/assets.test.js`:** replace the `plugin-webpack` entry lookup (`:28`) and the Squirrel `setupIcon` assertion (`:37-40`) with electron-builder equivalents (`win.icon`/`nsis` from `electron-builder.yml`, or drop the Squirrel-specific one); keep the `import.meta.webpackContext` assertions.
- [ ] **Step 4: Run both + full suite + fence.** Run: `npx vitest run`. Expected: all green (244+ files), exit 0.

## Task 11: CI workflow + data-preservation verification + manual QA / recovery / eligibility docs

**Files:** Create `.github/workflows/release.yml`, `docs/superpowers/qa/2026-12-18-r1-windows-manual-qa.md`; Test `test/main/data-preservation.test.js` (new).

**Interfaces:** Produces a gated least-privilege release workflow (authored, not triggered); an automated test that a pre-seeded `userData` loads intact; a manual QA checklist + the Part 6 recovery route + the Part 2 beta-eligibility rule.

- [ ] **Step 1: Write `.github/workflows/release.yml`:** `on: { workflow_dispatch: {}, push: { tags: ['v*'] } }`; `permissions: { contents: write }`; one `windows-latest` job: checkout, setup-node, `npm ci`, `npm test`, **`npm run build`**, then `npx electron-builder --publish always` with `env: { GH_TOKEN: ${{ secrets.GITHUB_TOKEN }} }`. A failed `npm test` or build blocks publish (step ordering). Comment: never on ordinary pushes; token CI-only.
- [ ] **Step 2: Write the failing data-preservation test** `test/main/data-preservation.test.js`: build a temp `userData` with `settings.json` (incl. `theme`, `selectedAccountId`, `updateChannel`) and an `accounts/` fixture that **must** include at least one account record carrying playstyle **decisions + favourites + a focus target** (Advisor/Focus live in account records — `src/main/sync/accountStore.js`). Point `createSettings`/`createAccountStore` at it, load, and assert every value — settings **and** the Advisor/Focus account fields — round-trips unchanged.
- [ ] **Step 2b: Run — expect PASS** against current code (it pins the on-disk contract the migration must not break). Run: `npx vitest run test/main/data-preservation.test.js`. If it fails, the migration already broke the contract — fix before proceeding.
- [ ] **Step 3: Write `docs/superpowers/qa/2026-12-18-r1-windows-manual-qa.md`** covering: (a) the one-time Squirrel→NSIS transition — uninstall v2.4.1 (Squirrel) from Apps & Features, confirm `%AppData%\GearScape` retained, install `2.4.2-beta.1` NSIS, confirm accounts/settings/Focus/Advisor intact, confirm a single Start-menu entry and no duplicate/ghost install; (b) the A→B acceptance scenario (R1 Part 7 steps 1–11); (c) the "also test" matrix (no-update, offline, GitHub-unavailable, failed check, interrupted download, bad checksum, bad metadata, beta↔stable, repeated checks, launch-after-update, close-before-download-completes), each marked **automated** (cite the test) or **manual (Windows)**; (d) **Part 6 recovery route** — how to reissue a previous known-good release as a *higher* semver (since `allowDowngrade=false` forbids re-publishing an older version), why userData survives (`%AppData%\GearScape` unchanged + `deleteAppDataOnUninstall:false`), and the manual-reinstall fallback if the updater wedges; no automatic-rollback is claimed; (e) **Part 2 beta-eligibility rule** — a beta-channel install (`channel='beta'`, `allowPrerelease=true`) is offered beta releases from `beta.yml`; switching to Stable (`channel='latest'`, `allowPrerelease=false`) reads `latest.yml` and, with `allowDowngrade=false`, the user is **not** pulled back to an older stable — they stay on their current version until a stable release reaches ≥ it.
- [ ] **Step 4: Full suite final.** Run: `npx vitest run`. Expected: all green, exit 0.

---

## R1 Spec (authoritative requirements — condensed from the 2026-12-18 work order)

**Objective:** installable Windows beta builds; GitHub Releases as update source; automated release builds via GitHub Actions; background checks + downloads; clear notifications; user-controlled install on restart; persistent app + account data across updates; UX of a mature desktop auto-updater.

**Part 1 Architecture audit:** smallest reliable implementation; evaluate electron-updater + GitHub + NSIS; document selection + migration risks before coding. *(Done; electron-builder/NSIS/electron-updater chosen.)*

**Part 2 Channels:** beta (`x.y.z-beta.n`) + stable (`x.y.z`); explicit channel selection in app + release config; document stable-eligibility for a beta install; no unexpected downgrade/channel-jump.

**Part 3 GitHub Actions:** build the Windows installer; run tests before publishing; generate update metadata; publish installer + metadata together; GitHub Releases; beta prereleases + future stable; least-privilege; no token in the app; never auto-publish per commit; explicit trigger/approved tag; failed build/test blocks publish. *(Not triggered this batch.)*

**Part 4 Updater (main process), states idle/checking/up-to-date/update-available/downloading/downloaded/installing/error:** (1) startup check w/ delay+rate-limit; (2) manual check from settings; (3) background download; (4) progress; (5) notify when available; (6) show completed download; (7) keep app usable; (8) install only on user restart/exit; (9) never force restart mid-use; (10) never block startup when GitHub is down; (11) graceful offline/timeout/rate-limit/failed-download. No unsafe updater op over unrestricted renderer IPC; keep the existing secure architecture.

**Part 5 Data preservation (critical):** never overwrite/delete account selections, imported RuneLite data, preferences, Focus settings, Advisor history, personal preference records, local DBs. State outside the install dir. Versioned/recoverable migrations if needed. Updater failure must not corrupt data. RuneLite source read-only.

**Part 6 Security & recovery:** update metadata + checksum validation (electron-updater sha512 in the channel manifest); HTTPS-only (GitHub provider); code signing + publisher verification — deferred prerequisite (no cert today); installer identity consistency; partial/interrupted downloads; corrupt metadata; missing assets; failed install + recovery. No automatic-rollback claim unless implemented+tested (it is not). Documented recovery route that preserves data and reissues a previous known-good release as a higher version. No external/cloud dependencies.

**Part 7 Integration tests (packaged app):** A→B acceptance scenario + the "also test" matrix. Document automated vs manual Windows cases.

**Scope restrictions:** no `main` changes; no push/tags; no actual release; no merge; no change to Advisor/Focus functionality or B6/B7 mechanics/familiarity; remove no existing functionality; no telemetry/cloud; no secrets in the installed app.

**Final deliverable:** architecture audit; chosen tech + rationale; files changed; workflow design; channel config; updater event/UI flow; data-preservation assessment; test results; Windows manual QA checklist; remaining prerequisites for the first real beta release; independent adversarial review findings. One isolated commit after review. Stop and report.

### Product-owner additions (2026-12-18, binding)

Version continuity from 2.4.1 (use `2.4.2-beta.1`, never `0.1.0`); preserve the exact userData location and verify account/settings/Focus/Advisor survive; document **and test** the one-time Squirrel→NSIS transition; no duplicate installs or conflicting startup entries; preserve fuses + ASAR integrity + CSP.

### Remaining prerequisites for the first real beta release (out of scope this batch)

- Windows code-signing certificate (removes SmartScreen warning; enables publisher verification).
- A manual Windows run of the A→B acceptance scenario on real hardware.
- **GitHub release flagging decision:** betas must be marked GitHub *prereleases* so `releases/latest` (README stable link + the stable channel's release resolution) keeps pointing at the newest stable, not the beta. Pin `publish.releaseType` (e.g. `draft` to mirror the old draft-then-publish review flow, with betas flagged prerelease) before the first publish.
- The first `v2.4.2-beta.1` tag/dispatch to actually publish (explicitly deferred — no publish this batch).
