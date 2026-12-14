# GearScape Paywall Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a freemium paywall: free progression/skilling plus a taste of the boss helper, with the boss helper, Upgrades, Getting-there, live-gear glow and premium themes unlocked by a Gumroad license key, enforced in the main process.

**Architecture:** A new main-process `licensing` service holds the single source of truth for "unlocked" (a verified Gumroad license OR an owner override). The engines withhold paid data (`setup`, `travel`, the Slayer route hint, premium-theme persistence, `liveIds`) when locked, so gating cannot be bypassed from the renderer console. The renderer reads `api.license.get()` and renders an unlock nudge in place of locked content. Verification is a client-side Gumroad POST; after activation the unlock record is cached in settings so the app works offline. The check is deliberately soft (an unpacked asar can be edited), matching a modest-income goal.

**Tech Stack:** Electron 44 (vanilla JS ES modules), Electron Forge + webpack, Vitest (node environment — no DOM; the `html` tagged template renders to strings via `toString`/`render`→`escapeHtml`). Payment/licensing via Gumroad (merchant of record), license verify `POST https://api.gumroad.com/v2/licenses/verify`.

**Spec:** docs/superpowers/specs/2026-12-14-gearscape-paywall-design.md

## Global Constraints

- Verify endpoint: `POST https://api.gumroad.com/v2/licenses/verify`, form body `product_id` + `license_key`; success requires `success === true` and the purchase not `refunded`, `disputed` or `chargebacked`. (Confirm current field names against Gumroad docs at build time.)
- The license key is sent in the POST body, never in a URL (HttpError stores the url).
- Unlock state is main-authoritative. The renderer may read it but must not be able to set it: `unlock` and `ownerUnlock` go in `OWN_SETTINGS` (src/main/ipc.js) so the `settingsSet` handler strips them from renderer writes.
- Offline after activation: no forced re-verification in v1.
- Free tier: Slayer/quests/diaries/Combat-Achievements progression, all skilling setups, Dashboard + favourites + completion sound, the default theme, and a small allow-list of "taste" bosses (full boss page). Paid: the full boss helper, Upgrades, Getting-there routes, live-gear glow, premium themes (Ember, Frost).
- Readiness stays free for every boss (the Dashboard "Ready"/"Favorites" cards keep showing readiness, gear-fill and state); the detailed from-bank setup, routes and upgrades are paid wherever they appear.
- Smoke runs must stay fully functional and reach no network: the licensing service is not built in a smoke run (like `updateCheck`), and the engines receive `isUnlocked: () => true` in that case, so the packaged `--smoke` run still renders every setup and keeps `outbound 0`.
- Required hygiene for release: a visible "This content is not endorsed by or affiliated with Jagex." disclaimer; no Jagex or RuneScape logos.
- Jagex Fan Content Policy risk is accepted by the owner (see spec); not a code concern beyond the disclaimer.

## Review Focus

- **Refunded/disputed purchase that still returns `success: true`.** A key for a refunded sale must NOT unlock. Pinned in Task 4 (activate rejects refunded/disputed/chargebacked).
- **Offline or Gumroad down at activation.** No crash; a clear "could not reach Gumroad" result; the app stays locked. Pinned in Task 4 (network-error path).
- **Locked user with a premium theme already stored.** The app must render the default theme, not a paid one, and must not get stuck. Pinned in Task 12.
- **A Slayer task that is a paid boss (the bypass).** A free user must not reach that boss's setup or route via the Slayer view or the Dashboard task strip. Pinned in Task 5 (engines) and Task 10 (task strip + Slayer render).
- **Smoke run.** Full app renders with no network and `outbound 0`. Pinned in Task 6 (smoke-unlocked wiring) and verified by `npm run smoke`.

---

### Task 1: `postJson` on the HTTP client

**Files:**
- Modify: `src/main/http.js` (exchange ~:80, request ~:100, return ~:156)
- Test: `test/main/http.test.js`

**Interfaces:**
- Consumes: `createHttp({ fetchImpl, userAgent, timeoutMs, maxConcurrent })`.
- Produces: `http.postJson(url, body)` where `body` is a plain object sent as `application/x-www-form-urlencoded`; resolves to the parsed JSON response; throws `HttpError` on non-2xx or non-JSON, same as `getJson`.

- [ ] **Step 1: Write failing tests** in `test/main/http.test.js`:
  - `postJson sends a POST with a urlencoded body and parses the JSON reply` — a fake `fetchImpl` captures `init.method === 'POST'`, `init.headers['Content-Type'] === 'application/x-www-form-urlencoded'`, and `init.body` equals `new URLSearchParams({ product_id: 'p', license_key: 'k' }).toString()`; returns `{ success: true }`; assert the resolved value.
  - `postJson throws HttpError on a non-2xx reply, with the host but not the body` — assert `error.name === 'HttpError'`, `error.url` has no `license_key`.
  - `postJson throws HttpError on a non-JSON reply`.
- [ ] **Step 2: Run tests, verify they fail** — `npx vitest run test/main/http.test.js`
- [ ] **Step 3: Implement.** Thread `method` and `body` through `exchange` and `request` (both currently GET-only); add `postJson(url, body)` that builds the `URLSearchParams`, sets the content-type, reuses the JSON-parse path, and returns it in the `{ getJson, getText, postJson }` object.
- [ ] **Step 4: Run tests, verify pass**
- [ ] **Step 5: Commit** — `feat: a postJson method on the HTTP client`

---

### Task 2: Shared free-tier constants

**Files:**
- Create: `src/shared/licensing/freeTier.js`
- Test: `test/shared/licensing/freeTier.test.js`

**Interfaces:**
- Produces: `TASTE_BOSSES` (frozen array of boss keys), `isTasteBoss(key)`, `PREMIUM_THEMES` (`['ember', 'frost']`), `isPremiumTheme(id)`. Imported by both main (gating) and renderer (nudge routing, theme picker).

- [ ] **Step 1: Write failing tests** — `isTasteBoss` true for a key in the list and false otherwise (including `null`/non-string); `isPremiumTheme('ember')` and `('frost')` true, `('default')` false; every `TASTE_BOSSES` entry is a lowercase-kebab string.
- [ ] **Step 2: Run, verify fail**
- [ ] **Step 3: Implement** the constants and predicates. Seed `TASTE_BOSSES` with ~4–5 popular low-barrier boss keys **verified to exist in `src/shared/data/boss-keys.json`** (owner may adjust the set later; this is the "free-boss allow-list" the spec leaves to the builder).
- [ ] **Step 4: Run, verify pass**
- [ ] **Step 5: Commit** — `feat: shared free-tier constants (taste bosses, premium themes)`

---

### Task 3: Settings — `unlock` and `ownerUnlock`

**Files:**
- Modify: `src/main/settings.js` (DEFAULT_SETTINGS ~:11, KEEP ~:98, validators ~:157, JSDoc ~:137)
- Test: `test/main/settings.test.js`

**Interfaces:**
- Produces: two new settings. `unlock`: `null` or `{ key: string, verifiedAt: number }` (frozen on the way in via `KEEP`, validated by a new `isUnlock`). `ownerUnlock`: boolean (default `false`, `isBoolean`).

- [ ] **Step 1: Write failing tests** — defaults include `unlock: null` and `ownerUnlock: false`; `set({ unlock: { key: 'k', verifiedAt: 123 } })` round-trips and is frozen; a malformed unlock (missing field, wrong type) is rejected (dropped); `ownerUnlock` accepts booleans and rejects non-booleans. Update the existing defaults-shape assertions to include the two keys.
- [ ] **Step 2: Run, verify fail**
- [ ] **Step 3: Implement** — add the two defaults, an `isUnlock(value)` helper (modelled on `isInstalled` at ~:87), a `KEEP.unlock` freeze entry, validators (`unlock: isUnlock`, `ownerUnlock: isBoolean`), and JSDoc lines.
- [ ] **Step 4: Run, verify pass** (and the wider `test/main/settings.test.js`)
- [ ] **Step 5: Commit** — `feat: store the unlock record and owner override in settings`

---

### Task 4: Licensing service (main)

**Files:**
- Create: `src/main/licensing.js`
- Test: `test/main/licensing.test.js`

**Interfaces:**
- Consumes: `http.postJson` (Task 1), the `settings` store (Task 3).
- Produces: `createLicensing({ http, productId, settings, ownerHash, now })` → `{ status(), activate(key), setOwnerOverride(passphrase), isUnlocked() }`.
  - `isUnlocked()` → boolean: a valid stored `unlock` OR `settings.get().ownerUnlock`.
  - `status()` → `{ unlocked: boolean, owner: boolean, hasLicense: boolean }`.
  - `activate(key)` → `{ ok: boolean, reason?: 'invalid'|'refunded'|'network', unlocked: boolean }`; on success writes `settings.set({ unlock: { key, verifiedAt: now() } })`.
  - `setOwnerOverride(passphrase)` → `status()`; if `sha256(passphrase) === ownerHash`, toggles `ownerUnlock`; otherwise no-op.

- [ ] **Step 1: Write failing tests** (fake `http` + fake `settings`):
  - `activate stores the unlock and reports unlocked when Gumroad returns success and a clean purchase` — fake `postJson` resolves `{ success: true, purchase: { refunded: false, disputed: false, chargebacked: false } }`; assert `settings.set` got the record and `isUnlocked()` is true.
  - `activate refuses a refunded, disputed or chargebacked purchase` — each returns `{ ok: false, reason: 'refunded' }` (etc.), stores nothing, stays locked.
  - `activate refuses success:false` → `reason: 'invalid'`.
  - `activate on a network error reports reason network and stays locked` — `postJson` rejects; no throw to the caller; nothing stored.
  - `isUnlocked is true with a stored unlock and false without`.
  - `setOwnerOverride toggles only with the right passphrase` — right hash flips `ownerUnlock`; wrong passphrase leaves it unchanged.
- [ ] **Step 2: Run, verify fail**
- [ ] **Step 3: Implement** `createLicensing`. Use `node:crypto` `createHash('sha256')` for the passphrase check. `activate` posts `{ product_id: productId, license_key: key }`.
- [ ] **Step 4: Run, verify pass**
- [ ] **Step 5: Commit** — `feat: a licensing service backed by Gumroad license keys`

---

### Task 5: Engine gating

**Files:**
- Modify: `src/main/engines.js` — `createEngines` factory (accept `isUnlocked`), `setup` (~:1067), `travel` (~:1430), `slayer`/`hintOf` (~:1458/:1548), `chooseSlayerSetup` (~:1176); strip `liveIds` from any setup output when locked.
- Test: `test/main/engines.test.js`

**Interfaces:**
- Consumes: `isUnlocked()` (from licensing; `() => true` in smoke) and `isTasteBoss` (Task 2).
- Produces: when `!isUnlocked()` and the activity is a paid boss (`boss:<key>` with `!isTasteBoss(key)`): `setup(...)` resolves to `{ locked: true }`, `travel(...)` resolves to `{ locked: true }`, `slayer(...)` returns the task with `travelHint: null` and `chooseSlayerSetup` refuses a paid-boss `choice`. Taste bosses and all non-boss activities are unaffected. `liveIds` is omitted from every setup result while locked.

- [ ] **Step 1: Write failing tests** (world/account fixtures as elsewhere in this file; build engines with `isUnlocked: () => false`):
  - `setup for a non-taste boss is locked when the account is not unlocked` → `{ locked: true }`.
  - `setup for a taste boss is full even when locked` → normal setup view (no `locked`).
  - `setup for a boss is full when unlocked` (engines built with `() => true`).
  - `travel for a non-taste boss is locked when not unlocked`.
  - `slayer drops the route hint for a paid boss task when locked` → `task.travelHint === null`; `and keeps it when unlocked`.
  - `chooseSlayerSetup refuses a paid boss choice when locked`.
  - `a setup carries no liveIds when locked` (boss taste setup and a skilling setup both omit `liveIds`).
- [ ] **Step 2: Run, verify fail**
- [ ] **Step 3: Implement** the guards using `bossKeyOf` (engines.js:139) + `isTasteBoss`. Add `isUnlocked` to the `createEngines` options and default it to `() => true` when absent so existing tests/smoke keep passing.
- [ ] **Step 4: Run, verify pass** (and the wider `test/main/engines.test.js`)
- [ ] **Step 5: Commit** — `feat: withhold paid boss setups, routes and glow when locked`

---

### Task 6: IPC, preload and main wiring

**Files:**
- Modify: `src/main/ipc.js` (CHANNELS ~:16, EVENTS ~:53, EXTERNAL_HOSTS ~:78, OWN_SETTINGS ~:177, registerIpc params ~:199, handlers ~:205)
- Modify: `src/preload.js` (namespaces ~:16)
- Modify: `src/main/index.js` (createServices ~:206, registerIpc call ~:265, services return ~:288, module `services` comment ~:78, onReady ~:360, will-quit ~:401)
- Test: `test/main/ipc.test.js`, `test/preload.test.js`

**Interfaces:**
- Consumes: the `licensing` service (Task 4), `isUnlocked` for engines (Task 5).
- Produces:
  - `CHANNELS.licenseGet = 'gs:license:get'`, `CHANNELS.licenseActivate = 'gs:license:activate'`, `CHANNELS.licenseOverride = 'gs:license:override'`.
  - `EXTERNAL_HOSTS` gains the Gumroad checkout host (confirm the exact host for the Buy link at build time, e.g. `gumroad.com`).
  - `OWN_SETTINGS` gains `'unlock'` and `'ownerUnlock'`.
  - `api.license = { get(), activate(key), override(passphrase) }` in the preload.
  - `licensing` built in `createServices` behind `smokeCheck ? null : ...`; engines built with `isUnlocked: licensing?.isUnlocked ?? (() => true)`; `licensing` added to the returned services and the module comment.

- [ ] **Step 1: Write failing tests:**
  - `test/main/ipc.test.js`: `EXTERNAL_HOSTS` `toEqual` the four existing + the Gumroad host; `EVENTS`/`CHANNELS` counts updated; `eventChannel` knows any new event; the three license channels dispatch to their handlers via the fake `ipcMain`; a renderer `settingsSet` of `{ unlock }` or `{ ownerUnlock }` is stripped (OWN_SETTINGS).
  - `test/preload.test.js`: `api.license.get/activate/override` map to the right channels.
- [ ] **Step 2: Run, verify fail**
- [ ] **Step 3: Implement** the channels, hosts, OWN_SETTINGS entries, the three handlers (each `isTrustedSender`-wrapped and `check`-validated, tolerating a null `licensing` in smoke by reporting locked), the preload namespace, and the index wiring (build `licensing` with its own `createHttp({ ..., maxConcurrent: 1 })`, pass `isUnlocked` to engines, add to the return + comment; no timers to stop, so will-quit needs no change unless added).
- [ ] **Step 4: Run, verify pass**
- [ ] **Step 5: Commit** — `feat: expose licensing over IPC and wire it into the app`

---

### Task 7: Unlock nudge component

**Files:**
- Create: `src/renderer/components/unlockNudge.js`
- Test: `test/renderer/components/unlockNudge.test.js`

**Interfaces:**
- Produces: `unlockNudge(what)` → markup (modelled on `emptyState`, `src/renderer/components/emptyState.js`) with a title/description naming `what`, a Buy button (`data-action="open-external"` + `data-url="<gumroad product url>"`) and a line pointing to Settings to enter a license key.

- [ ] **Step 1: Write failing test** — `toString(unlockNudge('the boss helper'))` contains the feature name, `data-action="open-external"`, the Gumroad url, and escapes its interpolations.
- [ ] **Step 2: Run, verify fail**
- [ ] **Step 3: Implement** using the `html` tagged template and the `empty-state`/`note-box` classes.
- [ ] **Step 4: Run, verify pass**
- [ ] **Step 5: Commit** — `feat: an unlock nudge component`

---

### Task 8: Gate the whole-view paid surfaces (Upgrades, Getting-there)

**Files:**
- Modify: `src/renderer/views/upgrades.js` (load ~:281, render ~:297); the Getting-there view if it is a standalone view.
- Test: `test/renderer/views/upgrades.test.js`

**Interfaces:**
- Consumes: `api.license.get()` (Task 6), `unlockNudge` (Task 7).
- Produces: `load` also reads `api.license.get()` and returns `unlocked`; `render` returns `unlockNudge('Upgrades')` when `!unlocked` instead of the normal content.

- [ ] **Step 1: Write failing tests** — render returns the nudge markup when `unlocked` is false; returns normal content when true (fake `api.license.get`).
- [ ] **Step 2: Run, verify fail**
- [ ] **Step 3: Implement** the load read and the render guard (guard before the existing no-account/no-bank branches only where appropriate — a locked user still sees the nudge).
- [ ] **Step 4: Run, verify pass**
- [ ] **Step 5: Commit** — `feat: gate the Upgrades and Getting-there views behind the unlock`

---

### Task 9: Gate the boss helper

**Files:**
- Modify: `src/renderer/views/bosses.js` (load ~:634 skip paid asks when locked+non-taste; detail ~:509 render nudge), `src/renderer/views/next.js` (boss setup/travel panels ~:241)
- Test: `test/renderer/views/bosses.test.js`

**Interfaces:**
- Consumes: `api.license.get()`, `isTasteBoss` (Task 2), `unlockNudge`, and the `{ locked: true }` shape from `engines.setup`/`engines.travel` (Task 5).
- Produces: opening a non-taste boss while locked renders the nudge in place of the setup/travel cards; the list stays free; taste bosses open fully.

- [ ] **Step 1: Write failing tests** — `detail` for a locked non-taste boss renders the nudge (and no setup card); a taste boss renders its setup; an unlocked boss renders its setup. Cover `next.js` boss panels the same way (locked non-taste → nudge).
- [ ] **Step 2: Run, verify fail**
- [ ] **Step 3: Implement** — in `load`, skip `setupFor`/`travelFor` for a locked non-taste boss (or treat the `{ locked: true }` result); in `detail`/`setupOf`/`travelOf`, render the nudge when locked+non-taste.
- [ ] **Step 4: Run, verify pass**
- [ ] **Step 5: Commit** — `feat: gate the boss helper, with a free taste of popular bosses`

---

### Task 10: Gate the Slayer boss task and the task strip

**Files:**
- Modify: `src/renderer/views/slayer.js` (`setupCard` ~:161, `travelCard` ~:186, `load` ~:233), `src/renderer/components/taskCard.js` (`taskStrip` ~:163, `withSetupOf` ~:174, route hint ~:153)
- Test: `test/renderer/views/slayer.test.js`, `test/renderer/components/taskCard.test.js`, `test/renderer/views/dashboard.test.js`

**Interfaces:**
- Consumes: `api.license.get()`, `unlockNudge`, and the `{ locked: true }` setup / `travelHint: null` shapes the engines already produce for a locked paid boss task (Task 5).
- Produces: the Slayer view keeps task tracking free (name, count, where) but renders the nudge for a locked paid boss task's setup and route; the Dashboard task strip hides the "Open setup" button and the route hint for a locked paid boss task.

Note: the Dashboard readiness/favourites cards and the `show-ready` action need no gating here — they are free, and their click-throughs navigate to the boss detail, which renders the nudge via Task 9. Task 5 already nulls `travelHint` for a locked paid boss task, so the strip's route hint is absent from the data; this task only hides the now-dangling "Open setup" button.

- [ ] **Step 1: Write failing tests** —
  - slayer: `setupCard`/`travelCard` render the nudge when the loaded setup is `{ locked: true }`; task tracking (name/count) still renders; a taste boss task or a non-boss task renders its setup normally.
  - taskCard: `taskStrip` for a locked paid boss task has no "Open setup" button and no route hint; keeps both when unlocked, or when the task is a taste boss or a non-boss task.
  - dashboard: a readiness/favourites card still renders for every boss while locked (no regression), confirming readiness stays free.
- [ ] **Step 2: Run, verify fail**
- [ ] **Step 3: Implement** — `slayer.js:load` reads `api.license.get()`; `setupCard`/`travelCard` render the nudge on the locked shape; `taskStrip` takes an `unlocked` argument (and the boss-task/taste knowledge) from its caller and hides "Open setup" accordingly.
- [ ] **Step 4: Run, verify pass**
- [ ] **Step 5: Commit** — `feat: keep readiness free but gate the Slayer boss task and task strip`

---

### Task 11: License and owner-override UI (Settings)

**Files:**
- Modify: `src/renderer/views/settings.js` (new section near `slayerSection` ~:118, added to the render stack ~:396, `actions` ~:407, `inputs`/draft-in-state like `dirDraft`)
- Test: `test/renderer/views/settings.test.js`

**Interfaces:**
- Consumes: `api.license.get/activate/override` (Task 6).
- Produces: a licence section showing the unlock status, a key field (draft in `state`, not persisted) with an Activate action that calls `api.license.activate` and reports the result; a hidden owner-override passphrase entry whose draft lives only in `state` and is cleared after use, calling `api.license.override`.

- [ ] **Step 1: Write failing tests** — the section renders a status line and a key field; the `actions` map has an `activate-license` handler and an owner-override handler; the key/passphrase drafts are read from `state`, not from `settings`; Activate calls `api.license.activate` with the typed key (fake api).
- [ ] **Step 2: Run, verify fail**
- [ ] **Step 3: Implement** the section and handlers, following the `folderForm`/`dirDraft` pattern (save on button/`data-enter`, never on keystroke). Clear the passphrase draft after submit.
- [ ] **Step 4: Run, verify pass**
- [ ] **Step 5: Commit** — `feat: a licence section and owner override in Settings`

---

### Task 12: Premium-theme gating and the Jagex disclaimer

**Files:**
- Modify: `src/renderer/views/settings.js` (`appearanceSection` ~:136, theme picker ~:140, theme input ~:508; `aboutSection` ~:352 for the disclaimer), `src/renderer/theme.js`/`src/renderer/index.js` startup (~:684) for the locked fallback, `src/main/ipc.js` `settingsSet` handler for the main-side guard.
- Test: `test/renderer/views/settings.test.js`, `test/main/ipc.test.js`

**Interfaces:**
- Consumes: `isPremiumTheme` (Task 2), lock state (`api.license.get()` in the renderer; `licensing.isUnlocked()` in the `settingsSet` handler).
- Produces: the theme picker offers premium themes only when unlocked; a stored premium theme renders as the default while locked (startup and the Settings view); the `settingsSet` handler strips a premium `theme` when locked so a locked renderer cannot persist one.

- [ ] **Step 1: Write failing tests** — picker lists premium options only when unlocked; `applyTheme`/startup resolves a stored premium theme to default while locked (a small pure helper `shownTheme(theme, unlocked)` is the cleanest unit to test); the `settingsSet` handler drops `theme: 'ember'` when locked and keeps it when unlocked; the About section contains the exact string `This content is not endorsed by or affiliated with Jagex.`
- [ ] **Step 2: Run, verify fail**
- [ ] **Step 3: Implement** `shownTheme`, the picker filter, the startup/apply fallback, the `settingsSet` guard, and the disclaimer line. Confirm no Jagex/RuneScape logo asset is referenced.
- [ ] **Step 4: Run, verify pass**
- [ ] **Step 5: Commit** — `feat: gate premium themes and add the Jagex disclaimer`

---

### Task 13: Full suite, smoke, and the distribution note

**Files:**
- Modify: none required for code; this task is verification + an ops note appended to the spec or a short `docs/` note.

- [ ] **Step 1** Run the full suite: `npx vitest run` (heavy integration files are flaky under full-suite concurrency; re-run any timeout failures isolated with `--testTimeout=60000` to confirm they are not regressions).
- [ ] **Step 2** Run `npm run smoke`; confirm `SMOKE OK (... outbound 0)` — the licensing service must stay inert and the app fully rendered in the smoke run.
- [ ] **Step 3** Write a short ops note (not code): the source repo is private; a separate public repo holds only the release binaries; point `UPDATE_REPO` in `src/main/index.js` at that public releases repo; the Gumroad product sells the license key and the installer is downloaded from the public releases. (The two-repo setup and the Gumroad product are owner actions, outside this plan.)
- [ ] **Step 4: Commit** any note — `docs: record the private-source / public-releases distribution`

---

## Notes for the executor

- Node-environment Vitest: no DOM. Render tests assert on `toString(markup)`; input/checkbox values are booleans. Follow the existing view test files for the `world`/`account`/`holding` fixtures.
- Several existing fixture tests assert exact shapes (settings defaults, `EVENTS`/`EXTERNAL_HOSTS`, view `inputs`/`actions` key lists). When a task adds a key, update those assertions in the same task.
- Gating is main-authoritative; the renderer nudges are UX, so a missed renderer path leaks no paid data (main already withheld it). Prefer failing safe (locked) on any ambiguous state, except in a smoke run where the default is unlocked.
