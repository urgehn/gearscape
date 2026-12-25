# GE Trading Assistant — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a premium, honest, live Grand Exchange flipping-research dashboard inside GearScape: it reads the OSRS Wiki real-time price endpoints, ranks items by a conservative, liquidity- and freshness-adjusted opportunity score (never raw spread), and explains every pick — with premium and Ironman enforcement in the main process and no persistent price recording.

**Architecture:** A new pure scenario/tax layer in `src/shared` (GE tax + opportunity scoring), fed by main-process datasets that extend the existing wiki price registry (`/latest` enriched with trade timestamps, plus new whole-list `/5m` and `/1h` datasets and an on-demand `/timeseries` LRU). A new `geTrading` engine computes and shapes ranked rows in main — gated on premium (`isUnlocked()`) and Ironman (`account.mode`) before any build — and hands the renderer a pre-shaped view model over a new IPC channel. A new renderer view renders the dashboard with the existing design-system primitives. Global trading preferences live in the settings store; per-account watchlist lives in the `manual.trading` namespace. No price history is persisted: history is fetched on demand and held in memory only, at most the 50 answers used last.

**Tech Stack:** Electron (main/preload/renderer), vanilla JS ES modules, Vitest (node env, no DOM), webpack, the OSRS Wiki real-time prices API v2 (`https://prices.runescape.wiki/api/v2/osrs`). Node 22 language floor (local dev is Node 24).

**Spec:** `docs/superpowers/specs/2026-12-24-ge-trading-assistant-design.md` — the approved architecture proposal. It lives on the `docs/ge-trading-assistant-proposal` branch (PR #2), not on this feature branch; this plan is self-contained and carries every spec decision it needs in Global Constraints below, so implementers do not need that branch.

## Global Constraints

- **Data-retention boundary (hard):** No persistent price recording, no `recordingEnabled` preference, no hourly/periodic snapshot collector, no rolling retention, no redistribution. The new GE market datasets `prices-5m` and `prices-1h` are MEMORY-ONLY: never read from or written to the on-disk dataset cache, and any pre-existing on-disk copy is removed once at startup (per-dataset `persist:false` policy in `createDatasets`; PR-review correction). Their requests and those of `/timeseries` are sent with `cache: 'no-store'`, because Chromium otherwise keeps the answers in its own cache on disk (final-QA correction). `/latest` and `/mapping` keep the registry's in-memory last-good plus its single overwritten disk copy as before, and may also stand in Chromium's cache as before; the `/latest` copy now holds the time of each item's last trade as well. `/timeseries` is an on-demand in-memory LRU of at most 50 answers, asked for only when a chart is opened. The per-account `manual.trading` namespace stores only the user's own watchlist (item ids the user starred, with optional target prices/note) — not captured market data. This is Phase 1; C2 functionality is NOT authorized.
- **Licensing:** Do not add, copy, or restate OSRS Wiki prose. Do not add the licensed evidence sidecar to anything. New data introduced must have clear provenance; facts may be described in our own words. Commercial API-use permission is unconfirmed — no code comment, doc, or UI string may claim licensing clearance.
- **Premium gate lives in MAIN:** `isUnlocked()` is only callable in main. The `geTrading` engine returns `{ locked: true }` before building when locked. The renderer gate is cosmetic; the engine is the real boundary (a renderer calling the IPC channel directly must still be refused).
- **Ironman:** derived live via `IRON_MODES.includes(account.mode)` from `src/shared/account.js` — never a stored boolean. `mode === 'unknown'` is treated as trade-capable (matches existing upgrades/skilling behaviour). The engine returns a distinct `{ ironman: true }` marker (NOT `{ locked: true }`).
- **Ranking rule:** Rank by a bounded, deterministic, scenario-adjusted opportunity score built from conservative realizable profit per cycle × liquidity × freshness. NEVER rank primarily by displayed spread. A fat theoretical margin must not outrank a liquid, executable opportunity unless it is itself liquid and executable. Profit is ALWAYS net of GE tax on the sell side; never `high − low`.
- **GE tax:** 2% of the SALE price, rounded DOWN per item, capped at 5,000,000 gp/item, no tax when price < 50 gp. (Verified OSRS Wiki, rate raised 1%→2% on 2025-05-29.)
- **Prices can exceed signed 32-bit.** Use `Number` arithmetic and `Math.floor`; never bitwise operators on prices or tax.
- **Purity fence (enforced by `test/shell.test.js`):** `src/shared/*` may import ONLY via relative paths resolving inside `src/shared/`. No node built-ins, no `electron`, no npm packages, no reach into `src/main` or `src/renderer`. All new `src/shared/trading/*` and `src/shared/ge.js` modules are pure.
- **Renderer purity:** `render()` must be pure and must read `state.now`, never `Date.now()`. Never string-concatenate two `SafeHtml` values (compose with arrays/nested `html\`\``). Clear per-account view state when `accountId` changes.
- **Line endings:** new files are LF (`.gitattributes` `* text=auto eol=lf` already covers them). No `.gitattributes` edit needed.
- **Tests:** Vitest, node env (NO DOM — render to HTML strings and assert on them; fake any element you must touch). New test files end in `.test.js`. New GE/trading tests MUST be sidecar-free (no `fullTables`/`withEvidence`/`readSidecar`/`readSlayerTables`/`readFullTables` calls) so they run in both `npm test` and `npm run test:ci`; do NOT touch `vitest.ci.config.mjs` or the `LICENSED_TESTS` length-13 invariant. Baseline suite on this branch: 6515 full / 6238 CI test cases — both must rise by the number of new cases.
- **Commands run plainly** (the host `rtk` hook can abort `&&` chains): `npm test`, `npm run test:ci`, `npm run build`, `npm run smoke`, `npx vitest run <file>` from the worktree root.
- **Worktree test environment** (established 2026-12-25): this worktree needed `npm ci` to install a declared-but-missing `js-yaml`; it is now installed and `package-lock.json` is unchanged. The licensed wiki-evidence sidecar exists only in the MAIN repo, so a full `npm test` in this worktree needs `GEARSCAPE_WIKI_EVIDENCE=E:/Koding/gearscape-electron/evidence/wiki-evidence.json` set at run time (the harness reads the sidecar; never open it yourself). For routine per-task checks use `npm run test:ci`, which excludes the 13 licensed suites and needs no sidecar. The recon's "6515" was a `vitest list` undercount; the real full suite is ~8670+ cases — treat the count printed by a clean `npm test` run as the live baseline, and require it to rise by exactly the new cases a task adds.
- **Commit trailer:** every commit ends with `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.

## Review Focus

Input classes the spec implies that a reasonable user will hit; each has its test pinned to the owning task:
- **GE tax boundaries** (< 50 gp, the 5M cap, round-down, exempt flag) — Task 1.
- **Missing trade timestamps** (`highTime`/`lowTime` null; one price side null) — Task 2 (parser keeps/omits safely) and Task 6 (freshness treats absent timestamp as unknown/stale, not fresh).
- **Stale prices** (old trade timestamps; dataset itself stale) — Task 6 (freshness discount in score) and Task 8 (visible freshness chip).
- **Low / one-sided volume** (thin sell side despite fat margin) — Task 6 (liquidity = the bottleneck of both-side volume; margin discounted; caveat emitted).
- **Buy limits** (limit 0, missing, or larger than budget allows) — Task 6 (`unitsPerCycle` = min(limit-or-∞, budget/buy, maxPerItem) ≥ 1 to qualify).
- **Adverse price movement** (latest price an outlier vs the recent average) — Task 6 (conservative anchors take the less favourable of latest vs recent average per side).
- **Premium bypass via direct IPC** — Task 7 (engine returns `{ locked: true }` regardless of renderer state).
- **Ironman via restored router state / direct navigate** — Task 7 (engine refuses with `{ ironman: true }`) and Task 8 (view renders the not-applicable notice, nav entry hidden).
- **Prices exceeding 32-bit** — Task 1 and Task 2 (no bitwise; `Number`/`Math.floor` only).

---

## File Structure

**New (pure, `src/shared`):**
- `src/shared/ge.js` — GE tax + per-unit scenario profit/ROI. Pure arithmetic.
- `src/shared/trading/prefs.js` — trading-preference enums, defaults, and `isTradingPrefs` validator. Pure.
- `src/shared/trading/model.js` — `manual.trading` watchlist model: `emptyTrading`/`cleanTrading`/`mergeTrading` + caps. Pure (clone of `src/shared/playstyle/model.js` structure).
- `src/shared/trading/signals.js` — the opportunity engine: conservative scenario model, liquidity, freshness, bounded scoring, reasons/caveats. Pure.

**New (main):**
- (parsers and datasets are edits to existing files — see below)

**New (renderer):**
- `src/renderer/views/geTrading.js` — the dashboard view.
- `src/renderer/styles/ge-trading.css` — view-specific styles (imported the same way other view stylesheets are).

**New (tests):** one `*.test.js` mirroring each new module under `test/shared/…`, `test/main/…`, `test/renderer/views/…`, plus a co-located non-`.test.js` sample/fixture helper where a view test needs shaped data.

**Modified (main):**
- `src/main/wiki/prices.js` — extend `parseLatest` to keep `highTime`/`lowTime`; add `parse5m`, `parse1h`, `parseTimeseries`.
- `src/main/wiki/index.js` — register `prices-5m` and `prices-1h` datasets (default http, no `client:'wiki'`); add the on-demand timeseries LRU helper fed the default http.
- `src/main/index.js` — pass the default http instance to the timeseries LRU and the LRU into `createEngines` (only if the engine needs it beyond datasets).
- `src/main/engines.js` — add the `geTrading` closure + return-map entry; add `trading` to the `dataManual()` exclusion destructure (line ~263).
- `src/main/ipc.js` — add `CHANNELS.tradingGet` and `CHANNELS.tradingSeries`; add their handlers (handler reads `activeId()`, ignores any renderer id).
- `src/preload.js` — add the `geTrading` namespace (`get`, `series(id, lookback)`).
- `src/main/settings.js` — import `TRADING_DEFAULTS`/`isTradingPrefs`; add `tradingPrefs` to `DEFAULT_SETTINGS`, `validators`, and `KEEP`.
- `src/main/sync/accountStore.js` — `cleanManual` trading branch; `setManual` `delete clean.trading`; `absorb` trading merge; `storeTrading` atomic setters + API export.

**Modified (renderer):**
- `src/renderer/views/index.js` — import + register `geTrading` in `VIEWS`.
- `src/renderer/frame.js` — add `ge-trading` to the Combat `NAV_GROUPS` entry; add an `ICON_PATHS['ge-trading']`; add an optional ironman filter to `navList`/`navFoot` (or filter the `VIEWS` passed in).
- `src/renderer/index.js` — `loadChip` stores `account.mode`; `renderFrame` passes the ironman-filtered view list to the nav.
- `src/renderer/datasetLabels.js` — labels for `prices-5m`, `prices-1h`.

**Modified (tests):**
- `test/main/settings.test.js` — add `tradingPrefs` to the local `DEFAULTS` mirror (keyset assertion at ~line 254).

---

## Task 1: GE tax + scenario profit module (`src/shared/ge.js`)

**Files:**
- Create: `src/shared/ge.js`
- Test: `test/shared/ge.test.js`

**Interfaces:**
- Produces:
  - `sellTax(price, opts?: { exempt?: boolean }) -> number` — GE sell tax in gp. `0` when `!Number.isFinite(price)`, `price < 50`, or `opts.exempt`; else `Math.min(Math.floor(price * 0.02), 5_000_000)`.
  - `netSell(price, opts?) -> number` — `price - sellTax(price, opts)` for finite `price ≥ 0`, else `0`.
  - `scenarioProfit(buy, sell, opts?) -> number | null` — `netSell(sell, opts) - buy` when both finite and `≥ 0`, else `null`. (Conservative per-unit net; NEVER `sell - buy`.)
  - `roi(buy, sell, opts?) -> number | null` — `scenarioProfit(buy, sell, opts) / buy` when `buy > 0` and profit non-null, else `null`.

- [ ] **Step 1: Write the failing test** `test/shared/ge.test.js` asserting, at minimum:
  - `sellTax(49) === 0`, `sellTax(50) === 1`, `sellTax(2499) === 49`, `sellTax(2500) === 50`.
  - cap: `sellTax(250_000_000) === 5_000_000`, `sellTax(300_000_000) === 5_000_000`, `sellTax(250_000_050) === 5_000_000`, `sellTax(249_999_999) === 4_999_999`.
  - round-down: `sellTax(99) === 1` (floor(1.98)), `sellTax(149) === 2`.
  - exempt: `sellTax(1000, { exempt: true }) === 0`.
  - non-finite / negative: `sellTax(NaN) === 0`, `sellTax(Infinity) === 0`.
  - large (over 32-bit) price handled without overflow: `sellTax(3_000_000_000) === 5_000_000`.
  - `netSell(1000) === 980`; `scenarioProfit(500, 1000) === 480`; `scenarioProfit(1000, 500) === -510` (= `netSell(500) − 1000` = `490 − 1000`); `roi(500, 1000)` ≈ `0.96`; `roi(1000, 500) === -0.51`; `scenarioProfit(null, 1000) === null`; `roi(0, 1000) === null`.
- [ ] **Step 2: Run the test to verify it fails** — `npx vitest run test/shared/ge.test.js`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement `src/shared/ge.js`** with the four functions above. Pure; no imports needed. No bitwise operators.
- [ ] **Step 4: Run the test to verify it passes.**
- [ ] **Step 5: Commit** (`feat(trading): GE sell-tax and conservative scenario-profit helpers`).

---

## Task 2: Price endpoint parsers (`src/main/wiki/prices.js`)

**Files:**
- Modify: `src/main/wiki/prices.js` (extend `parseLatest` ~lines 48-68; add three parsers)
- Test: `test/main/wiki/prices.test.js` (extend existing if present; else create)

**Interfaces:**
- Consumes: `priceOrNull` (`src/shared/prices.js`), local `numberOrNull` (`prices.js:17`), `PRICES_BASE` (`prices.js:6`).
- Produces (all follow `parseLatest`'s template: validate `json?.data` is a non-array object, iterate, coerce, skip empty, apply a thin-answer guard, `throw` on a broken answer so `createDatasets` keeps last-good):
  - `parseLatest(json)` — now returns `{ [id]: { high, low, highTime, lowTime } }`. `high`/`low` via `priceOrNull` (positive only); `highTime`/`lowTime` via `numberOrNull` (may be `null`). Keep the existing `MIN_PRICED_ITEMS` guard. ADDITIVE — existing consumers read only `.high`/`.low` through `midPrice` and never enumerate keys, so the two new fields are invisible to them.
  - `parse5m(json)` — `{ [id]: { avgHighPrice, avgLowPrice, highPriceVolume, lowPriceVolume } }`. Prices via `priceOrNull` (may be null), volumes via `numberOrNull` (0 is valid). Thin-answer guard: throw if fewer than a small floor of priced rows.
  - `parse1h(json)` — identical shape and rules to `parse5m` (share a private helper).
  - `parseTimeseries(json)` — `{ timestep: number|null, points: Array<{ timestamp, avgHighPrice, avgLowPrice, highPriceVolume, lowPriceVolume }> }`. `json.data` is an ARRAY here (not a map). Coerce each point; drop malformed points; `timestep` from the response is kept but treated as not-guaranteed-constant (the API warns the returned timestep may change without notice). No thin-answer throw (a sparsely-traded item legitimately has few points) — return an empty `points` array rather than throwing. NOTE: the public v2 doc does not publish the exact per-point field names or the response's timestep field name — confirm them against one live response during implementation, and keep the parser tolerant (drop any point missing a field) so a shape surprise degrades to fewer points, never a crash.

- [ ] **Step 1: Write failing tests** covering:
  - `parseLatest` keeps `highTime`/`lowTime` when present and sets them `null` when absent, while still returning `{high, low}` for existing rows; a row with both prices null is skipped; the `MIN_PRICED_ITEMS` guard still throws on a thin body.
  - `parse5m`/`parse1h` map prices and volumes, allow `volume: 0`, set a null avg when the field is absent, and throw on a broken (`data` not an object) body.
  - `parseTimeseries` returns ordered points, drops a malformed point, carries `timestep`, and returns `{ timestep: null, points: [] }` for an empty `data: []`.
  - a price above 2^31 round-trips unchanged (no bitwise truncation).
- [ ] **Step 2: Run to verify fail** — `npx vitest run test/main/wiki/prices.test.js`.
- [ ] **Step 3: Implement** the `parseLatest` extension and the three new parsers. Model each on the existing `parseLatest`. Export the three new functions.
- [ ] **Step 4: Run to verify pass.** Also run the full file to confirm no existing `prices.test.js` assertion regressed.
- [ ] **Step 5: Commit** (`feat(wiki): parse /5m, /1h, /timeseries and keep latest trade timestamps`).

---

## Task 3: Price dataset registration + timeseries LRU (`src/main/wiki/index.js`, `src/main/index.js`, `datasetLabels.js`)

**Files:**
- Modify: `src/main/wiki/index.js` (DATASETS registry ~line 60; add LRU helper)
- Modify: `src/main/index.js` (wire the default http into the LRU; ~line 234)
- Modify: `src/renderer/datasetLabels.js` (~line 4)
- Test: `test/main/wiki/index.test.js` (extend/create) and `test/renderer/datasetLabels.test.js` (extend if present)

**Interfaces:**
- Consumes: `parse5m`, `parse1h`, `parseTimeseries`, `PRICES_BASE` (Task 2); `createDatasets` registry contract (`{ ttlMs, load(http) }`, keyed by name); the default `http` client constructed at `src/main/index.js:234`.
- Produces:
  - Registry entries `'prices-5m': { ttlMs: 5*MINUTE_MS, load: (http) => parse5m(await http.getJson(`${PRICES_BASE}/5m`)) }` and `'prices-1h': { ttlMs: HOUR-ish, load: … /1h }`. NO `client:'wiki'` (these are REST paths on `prices.runescape.wiki`, the default http client).
  - `createTimeseriesCache({ http, max = N, now })` — an on-demand LRU keyed `${id}:${lookback}` that calls `http.getJson(`${PRICES_BASE}/timeseries?id=${id}&lookback=${lookback}`)`. **Both `id` and `lookback` are required** (verified against the live v2 doc 2026-12-25; v2 renamed the old v1 `timestep` param to `lookback`). Accepted `lookback` values: `6h`, `24h`, `7d`, `30d`, `6m`, `1y`. Parses with `parseTimeseries`, caches the parsed result with a short TTL, and evicts LRU past `max`. It is NOT a registry dataset; it is handed the same default `http` object so it shares that limiter (`maxConcurrent=2`). Returns `{ get(id, lookback) }`.
  - `datasetLabel('prices-5m')` → e.g. `'GE prices (5-min avg)'`; `prices-1h` → `'GE prices (1-hour avg)'`.

- [ ] **Step 1: Write failing tests** — a fake http returning canned bodies: `get('prices-5m')` and `get('prices-1h')` return parsed maps and surface in `status()`; a thrown load keeps the last-good copy; the timeseries LRU caches a hit (second `get` with the same key does not re-fetch) and evicts past `max`; `datasetLabel` returns the new labels.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement** the two registry entries, the LRU helper, the `index.js` wiring (construct the LRU with the default http and expose it where the engine can reach it — pass into `createEngines` only if the engine needs the LRU directly; otherwise the engine reaches timeseries via the IPC handler layer — decide in Task 7 and keep the wiring minimal), and the two labels.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** (`feat(wiki): register 5m/1h datasets and on-demand timeseries cache`).

---

## Task 4: Trading preferences (`src/shared/trading/prefs.js` + settings store)

**Files:**
- Create: `src/shared/trading/prefs.js`
- Modify: `src/main/settings.js` (import ~line 7; `DEFAULT_SETTINGS` ~11-43; `validators` ~197-220; `KEEP` ~129-137)
- Modify: `test/main/settings.test.js` (local `DEFAULTS` mirror ~12-35; keyset assertion ~254)
- Test: `test/shared/trading/prefs.test.js`

**Interfaces:**
- Produces (pure, mirrors `src/shared/setup/risk.js`):
  - Frozen enum arrays: `TRADING_STYLES = Object.freeze(['balanced','high-volume','high-margin'])` and `RISK_TOLERANCES = Object.freeze(['low','medium','high'])` (names are the implementer's to finalize; keep them stable and used verbatim by the engine + view).
  - `TRADING_DEFAULTS = Object.freeze({ budget, minProfit, minRoi, minVolume, maxPerItem, style, riskTolerance })` — seven fields; numeric defaults sensible (e.g. budget 10_000_000, minProfit 0, minRoi 0, minVolume 0, maxPerItem 0 meaning "no cap"), `style:'balanced'`, `riskTolerance:'medium'`.
  - `isTradingPrefs(value) -> boolean` — object validator built like `isInstalled`/`isUnlock`: `value` is a non-array object, each enum field `∈` its frozen array, each numeric field `Number.isFinite && ≥ 0`. A complete bundle only (shallow-merge store does not deep-merge).
  - `readTradingPrefs(settings) -> TRADING_DEFAULTS-shaped` — re-validate each stored field against its allowed bucket/range at point of use, falling back to the default (mirror `riskProfile`), so a stale/invalid stored value never propagates.
- Consumes (settings.js): `TRADING_DEFAULTS`, `isTradingPrefs`.

- [ ] **Step 1: Write failing tests** — `prefs.test.js`: `isTradingPrefs(TRADING_DEFAULTS) === true`; rejects a bad enum, a negative number, a non-object, and a bundle missing a field; `readTradingPrefs` falls back per-field on garbage. `settings.test.js`: add `tradingPrefs: TRADING_DEFAULTS` to the local `DEFAULTS` mirror; assert `settings.get().tradingPrefs` equals defaults on a fresh store, a valid `set({tradingPrefs})` round-trips, an invalid bundle is rejected (store unchanged), and the full-keyset assertion still passes.
- [ ] **Step 2: Run to verify fail** — `npx vitest run test/shared/trading/prefs.test.js test/main/settings.test.js`.
- [ ] **Step 3: Implement** `prefs.js`, then the four `settings.js` edits (import, `DEFAULT_SETTINGS` entry `tradingPrefs: TRADING_DEFAULTS`, `validators` entry `tradingPrefs: isTradingPrefs`, `KEEP` entry rebuilding the explicit seven fields frozen — modelled on the `installed` KEEP entry). Do NOT add `tradingPrefs` to any IPC filter list or `SYNC_SETTINGS`.
- [ ] **Step 4: Run to verify pass** (both files).
- [ ] **Step 5: Commit** (`feat(trading): global trading-preference bundle in the settings store`).

---

## Task 5: Per-account watchlist model (`src/shared/trading/model.js` + account store)

**Files:**
- Create: `src/shared/trading/model.js`
- Modify: `src/shared/account.js` (`manual` literal ~line 118; import ~line 6)
- Modify: `src/main/sync/accountStore.js` (`cleanManual` ~96; `setManual` delete ~302; `absorb` merge ~154; `storeTrading` setters ~313-390 region; API export ~471-474; imports ~8-17)
- Test: `test/shared/trading/model.test.js`, `test/main/sync/accountStore.test.js` (extend)

**Interfaces:**
- Produces (pure, structural clone of `src/shared/playstyle/model.js`):
  - `MAX_WATCHLIST` (e.g. 100) cap.
  - `emptyTrading() -> { watchlist: [] }`.
  - `cleanTrading(value) -> { watchlist: [...] }` — re-derive from empty; each watchlist entry `{ id, addedAt, note?, targetBuy?, targetSell? }` validated: `id` a positive safe integer (mirror `idList`'s predicate), `addedAt` a finite `≥ 0` timestamp (mirror `isTs`), `note` an optional string, `targetBuy`/`targetSell` optional finite numbers; drop malformed entries; dedup by `id` (keep first-seen); cap from the front.
  - `mergeTrading(target, shadow) -> {...}` — idempotent dedup-by-`id` union of watchlists, target preferred, capped. (Runs again on crash-replay — must be set-union, never append.)
- Consumes (account.js): `emptyTrading` (added to the `manual` literal). (accountStore.js): `cleanTrading`, `mergeTrading`.
- Produces (accountStore.js, mirrors the playstyle setters): `setTradeWatch(id, { note?, targetBuy?, targetSell? })` and `removeTradeWatch(id)` (or a single `setTradeWatch(id, entry|null)`) — each `accounts.get(id)` → null-guard → read current via `tradingOf(account)=cleanTrading(account.manual.trading)` → compute next → `storeTrading(existing, next)` (JSON-compare cleaned values for a no-op; else `storeManual(existing, { ...existing.manual, trading: next })`). Export the setter names in the store's returned API.

- [ ] **Step 1: Write failing tests** — `model.test.js`: `emptyTrading`, `cleanTrading` drops a bad `id`/`addedAt`, keeps optional fields, dedups by id, caps at `MAX_WATCHLIST`; `mergeTrading` is idempotent (`merge(merge(a,b)) === merge(a,b)` by value) and unions without duplicates. `accountStore.test.js`: a fresh account has `manual.trading = emptyTrading()`; a legacy revive with no `trading` key revives to empty; `setTradeWatch` adds and bumps revision, a no-op does not; `removeTradeWatch` removes; `setManual({ trading: … })` does NOT write trading (delete guard); `absorb` merges two watchlists without duplication.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement** `model.js`, the `account.js` literal + import, and the five `accountStore.js` touch-points (clean branch guarded by `'trading' in patch`, `delete clean.trading`, absorb merge, setters, API export).
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** (`feat(trading): per-account watchlist in the manual.trading namespace`).

---

## Task 6: Opportunity engine (`src/shared/trading/signals.js`) — the core

**Files:**
- Create: `src/shared/trading/signals.js`
- Test: `test/shared/trading/signals.test.js` (+ a co-located `test/shared/trading/data.js` sample builder)

**Interfaces:**
- Consumes: `scenarioProfit`, `netSell`, `roi` (`src/shared/ge.js`); `readTradingPrefs` (`src/shared/trading/prefs.js`); `priceOrNull` (`src/shared/prices.js`).
- Produces:
  - `rankOpportunities({ latest, avg5m, avg1h, mapping, prefs, now, watchlist? }) -> { rows: Opportunity[], asOf }` — pure, deterministic. Iterates mapping ids; for each with usable prices, builds an `Opportunity` and keeps those passing the pref gates; returns rows sorted DESC by `score` (stable tiebreak by id).
  - `Opportunity` shape (all gp integers unless noted): `{ id, name, icon, buy, sell, spread, tax, netPerUnit, roi, scenarios: { conservative, base }, volumeHigh, volumeLow, liquidity (0..1), geLimit, unitsPerCycle, scenarioProfitPerCycle, freshness: { highAgeMs, lowAgeMs, score (0..1) }, momentum, confidence: 'high'|'medium'|'low', score, reasons: string[], caveats: string[], watched: boolean }`.

**Model (owner item 5 — implement exactly this, it is the ranking contract):**
- **Side semantics:** you BUY near `low` and SELL near `high`. Gross spread = `high − low`. Net per unit = `netSell(sell) − buy`.
- **Conservative anchors (adverse-movement aware):** `buy = max(latest.low, avg5m.avgLowPrice ?? latest.low)` (you may have to bid up); `sell = min(latest.high, avg5m.avgHighPrice ?? latest.high)` (you may receive less). `base` scenario uses the raw `latest.low`/`latest.high`. `conservative.netPerUnit = scenarioProfit(buyConservative, sellConservative)`; `base.netPerUnit = scenarioProfit(latest.low, latest.high)`. `riskTolerance` widens the conservative anchors by a small bounded spread-fraction haircut (low tolerance → larger haircut). Report `netPerUnit`/`roi` from the **conservative** scenario.
- **Liquidity (never volume alone):** `volumeLow`/`volumeHigh` = 1h both-side volumes; `liquidity = clamp01( f(min(volumeHigh, volumeLow)) ) × recencyFactor` where `recencyFactor` falls off as the latest trade timestamps age. The bottleneck side (the `min`) is what gates execution.
- **Units per cycle:** `unitsPerCycle = max(0, min(geLimit || Infinity, floor(budget / buy), maxPerItem || Infinity))`; an item needs `unitsPerCycle ≥ 1` to qualify.
- **Realizable:** `scenarioProfitPerCycle = conservative.netPerUnit × unitsPerCycle`.
- **Freshness:** `freshness.score` from the newer/older of `highAgeMs`/`lowAgeMs` vs `now`; absent timestamp → treated as unknown→low (NOT fresh). A dataset-level staleness is surfaced by the view; the engine scores per-item trade age.
- **Score (the ranking key — bounded, deterministic):** `score = scenarioProfitPerCycle × liquidity × freshness.score`, then a bounded transform (e.g. `Math.log1p` on the gp term so one whale item cannot dominate), all finite. This is the **scenario-adjusted opportunity score**, NOT displayed as realizable profit. It guarantees a liquid/executable item outranks a fat-but-illiquid one: an illiquid item has `liquidity → 0`, crushing its score regardless of spread.
- **Gates (pre-score):** drop items with no usable both-side price, `conservative.netPerUnit < prefs.minProfit`, `roi < prefs.minRoi`, `min(volumeHigh,volumeLow) < prefs.minVolume`, or `unitsPerCycle < 1`.
- **reasons/caveats:** reasons name the drivers ("~X bought / Y sold per hour", "last traded Ns ago", "conservative net Z gp after 2% tax"); caveats name the risks ("thin sell side — only N/hr", "prices N old", "near buy limit", "wide spread may not fill"). `watched:true` if `watchlist` contains the id.
- **confidence:** derived label from `liquidity` + `freshness.score` + the gap between conservative and base (a wide gap = fragile).

- [ ] **Step 1: Write failing tests** against sample data covering the Review Focus:
  - a liquid, modest-margin item scores ABOVE a fat-margin item with near-zero bottleneck volume (the ranking rule).
  - stale timestamps drop the score and emit a "prices N old" caveat; missing `highTime` is treated as not-fresh.
  - one-sided volume (thin sell) → low liquidity + a thin-side caveat.
  - buy limit 0/missing → `unitsPerCycle` bounded by budget only; a tiny budget yields `unitsPerCycle < 1` → dropped.
  - adverse movement (latest.high an outlier above avg5m) → conservative `sell` uses the lower average, so conservative net < base net.
  - tax: net is `netSell(sell) − buy`, never `sell − buy`; an item whose spread is positive but vanishes after tax is dropped by `minProfit`.
  - deterministic order (stable across runs); a price > 2^31 does not overflow.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement** `signals.js` per the model. Pure; bounded; deterministic. No `Date.now()` (take `now`).
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** (`feat(trading): conservative, liquidity-and-freshness-adjusted opportunity engine`).

---

## Task 7: `geTrading` engine + premium/ironman gates + IPC + preload

**Files:**
- Modify: `src/main/engines.js` (`geTrading` closure; return-map entry ~2035; `dataManual` exclusion ~263)
- Modify: `src/main/ipc.js` (`CHANNELS` ~18; handlers ~446-region)
- Modify: `src/preload.js` (`geTrading` namespace ~85)
- Modify: `src/main/index.js` (pass the timeseries LRU to the engine if the engine serves series; else the series handler uses the LRU directly)
- Test: `test/main/engines.test.js` (extend), `test/main/ipc.test.js` (extend), `test/preload.test.js` (extend if present)

**Interfaces:**
- Consumes: `rankOpportunities` (Task 6), `readTradingPrefs` (Task 4), `IRON_MODES` (`src/shared/account.js`), `isUnlocked` (injected into `createEngines`), the datasets `mapping`/`prices`/`prices-5m`/`prices-1h` via `read([...])`, the timeseries LRU (Task 3), `settings.get()`.
- Produces:
  - `geTrading(accountId) -> null | { locked:true } | { ironman:true } | { asOf, prices:{fetchedAt,stale}, rows, prefs, counts }` — `const account = store.get(accountId); if (!account) return null;` then **gate order: ironman first** (`if (IRON_MODES.includes(account.mode)) return { ironman: true };`) **then premium** (`if (!isUnlocked()) return { locked: true };`), then `read` datasets, `rankOpportunities(...)`, shape rows (pre-shaped — never ship the raw prices map across the bridge), bake a `watched` flag from `account.manual.trading.watchlist`. Cache keyed by prices `fetchedAt` + account digest, mirroring other engines; re-ask tolerance handled renderer-side.
  - `geTradingSeries(accountId, id, lookback) -> null | { locked:true } | { ironman:true } | { id, lookback, timestep, points }` — same gates, then the timeseries LRU; shape points for the chart only; held in the in-memory LRU (no persistence).
  - IPC: `CHANNELS.tradingGet = 'gs:trading:get'`, `CHANNELS.tradingSeries = 'gs:trading:series'`. Handler `[tradingGet]()` = `const id = activeId(); return id === null ? null : engines.geTrading(id);` (ignores any renderer id). Handler `[tradingSeries](arg)` = reads `activeId()`, validates `arg.id`/`arg.lookback`, calls `engines.geTradingSeries(id, arg.id, arg.lookback)`.
  - preload: `geTrading: { get: call(CHANNELS.tradingGet), series: (payload) => invoke(CHANNELS.tradingSeries, payload) }`.
  - `dataManual`: `const { playstyle, trading, ...rest } = manual;` so editing the watchlist does not bust the boss/setup cache.

- [ ] **Step 1: Write failing tests:**
  - engine: locked licensing stub (`isUnlocked:()=>false`) → `geTrading` returns `{locked:true}` BEFORE reading datasets; an ironman account → `{ironman:true}` even when unlocked; ironman check precedes premium; a main (or `unknown`) unlocked account → shaped rows; `dataManual` excludes `trading` (editing the watchlist does not change `accountDataKey`).
  - ipc: `tradingGet` passes `activeId()` and ignores a renderer-supplied id; `tradingSeries` validates its payload; a new channel is sender-trust gated automatically.
  - preload: the `geTrading` namespace exposes `get` and `series`.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement** the engine closure + return-map entry, the `dataManual` exclusion, the two channels + handlers, the preload namespace, and any minimal `index.js` wiring for the LRU.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** (`feat(trading): geTrading engine with premium+ironman gates, IPC and preload`).

---

## Task 8: Dashboard view + nav registration + ironman hiding (`src/renderer/views/geTrading.js`)

**Files:**
- Create: `src/renderer/views/geTrading.js`, `src/renderer/styles/ge-trading.css`
- Modify: `src/renderer/views/index.js` (VIEWS ~3-16), `src/renderer/frame.js` (NAV_GROUPS ~134; ICON_PATHS ~150; `navList`/`navFoot` optional ironman filter ~187-214), `src/renderer/index.js` (`loadChip` store `mode` ~283-291; `renderFrame` pass filtered views ~168-172)
- Test: `test/renderer/views/geTrading.test.js` (+ `test/renderer/views/geTradingSamples.js`)

**Interfaces:**
- Consumes: `window.gearscape.geTrading.get` (Task 7); `unlockNudge` (premium); `IRON_MODES` (nav filter + view guard); design-system primitives (`.stack`, `.card`, `.stats-grid`/`.stat-box`, `.data-table`/`.num`, `.badge-*`, `.input-full`/`.input-inline`, `.chip-row`); `formatGp`/`formatNumber` (`src/shared/format.js`); `freshnessChip`/`staleChip`/`ageText` (`src/renderer/components/freshnessChip.js`); `emptyState`, `connectPointer`.
- Produces: a default-exported view object `{ id:'ge-trading', title:'GE Trading' (or similar), reloadOn:['data-status'], async load(api,state), render(data,state), actions:{...}, inputs:{...}, async smoke(getContext), SMOKE_* }`.

**View behaviour:**
- `load` calls `api.geTrading.get()`; stores `accountId` for the account-switch re-ask discipline (up to `ASKS=3`, mirror upgrades); clears per-account UI state (expanded rows, watch-only filter) on account change (`ACCOUNT_FIELDS`).
- `render`: `data === null` → `connectPointer` (no account). `data.ironman === true` → a plain not-applicable notice ("GE Trading isn't for Ironman accounts"), its own message, NOT the Buy nudge. `data.locked === true` → `unlockNudge('GE Trading')`. Else the dashboard:
  - **KPI header** via `.stats-grid`/`.stat-box`: top conservative net/cycle, count of opportunities, a prominent **freshness stat** (how old the prices are, from `data.prices.fetchedAt` + `state.now`) so freshness is immediately visible.
  - **Opportunities table** (`.data-table`, `.num` right-aligned tabular-nums): columns — item (icon+name+watch star), buy, sell, conservative net/unit, ROI, net/cycle, volume (both-side), freshness chip, confidence badge. Rows pre-sorted by the engine `score`; the table does NOT re-sort by spread.
  - **Sort control** (copy `upgrades.sortBar` + `inputs['upgrade-sort']`; session pref) offering engine-provided sort keys (score default, net/cycle, ROI, freshness) — all honest, none "raw spread".
  - **Filters**: a style/risk selector writing `tradingPrefs` via the read-merge-write-whole idiom (`api.settings.get().tradingPrefs` → spread change → `api.settings.set({tradingPrefs})` → reload); a "watched only" checkbox (account-tied, cleared on account change); a free-text item search (copy `bank.js`/`bosses.js` search: `input type=search` + `ctx.patch('#opps-list', rows(...), true)` so typing re-renders only the table body and keeps focus).
  - **Per-row why**: each opportunity shows its top `reasons` and any `caveats` (so the pick is self-explanatory without the engine). The best picks are visually obvious (top of a score-sorted table + a confidence badge).
  - `render` is pure, reads `state.now`, never concatenates `SafeHtml`.
- **Nav**: add `ge-trading` to the Combat `NAV_GROUPS` entry; add an `ICON_PATHS['ge-trading']` (a GE/trend glyph). `loadChip` stores `account.mode`; `renderFrame` computes `ironman = IRON_MODES.includes(mode)` and passes `navList`/`navFoot` a view list with `ge-trading` filtered out for ironman (or the new optional filter arg). Nav list 13→14 entries is within the 16-step slider headroom — NO theme.css change.

- [ ] **Step 1: Write failing tests** (render to string, assert on it): no-account → connect pointer; ironman data → not-applicable notice (and NOT the unlock nudge); locked data → unlock nudge; unlocked data → table with a known opportunity's name, its conservative net and freshness; the table order follows `data.rows` order (not re-sorted by spread); a stale `data.prices` shows a staleness chip; the search input handler filters rows; the nav entry is present in `navList` for a main account and absent for an ironman account.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement** the view, styles, nav registration, ironman nav filter, and `loadChip` mode change.
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** (`feat(trading): GE Trading dashboard view, nav entry and ironman hiding`).

---

## Task 9: On-demand price chart + watchlist controls (expanded row)

**Files:**
- Modify: `src/renderer/views/geTrading.js` (expand-row action; chart render; watch-star action), `src/renderer/styles/ge-trading.css`
- Test: `test/renderer/views/geTrading.test.js` (extend)

**Interfaces:**
- Consumes: `api.geTrading.series({ id, lookback })` (Task 7); the account watchlist setters reached via a new preload/account method OR the existing account bridge (reuse the established per-account setter path — if the store setters from Task 5 are not yet exposed over IPC, add a minimal `trading.watch`/`trading.unwatch` channel+preload mirroring the playstyle setter channels; keep it a dedicated setter, never `setManual`).
- Produces: an expand action that fetches the series on demand, renders an inline SVG sparkline/area chart (no charting lib is bundled — inline SVG, axis labels via `format.js`), held only while the row is open; a watch-star toggle that calls the watchlist setter then re-renders the row/table via `ctx.patch`.

**Chart:** inline SVG built in `render`/a patch helper; conservative (low) and sell (high) series over the chosen `lookback`; a "last updated / N points" label from the series `timestep`/timestamps; empty series → a small "no recent trades" note. No persistence — the series is dropped when the row collapses.

- [ ] **Step 1: Write failing tests**: expanding a row calls `api.geTrading.series` once and renders an SVG with the expected point count; an empty series renders the "no recent trades" note; toggling the watch star calls the watch setter and flips the row's `watched` state; a price > 2^31 in the series does not break axis scaling.
- [ ] **Step 2: Run to verify fail.**
- [ ] **Step 3: Implement** the expand/chart/watch behaviour (and the minimal watch IPC channel if needed).
- [ ] **Step 4: Run to verify pass.**
- [ ] **Step 5: Commit** (`feat(trading): on-demand price chart and watchlist controls`).

---

## Finalization (after Task 9)

- [ ] Run the full suite plainly: `npm test` — expect 6515 + (new cases) green. Then `npm run test:ci` — expect 6238 + (same new cases) green (confirms GE/trading tests are sidecar-free).
- [ ] `npm run build` — webpack production build clean.
- [ ] `npm run smoke` — both `[fresh]` and `[seeded]` passes `SMOKE OK` (exercises the packaged main with the new engine/IPC wired; the smoke run is unlocked, so the dashboard builds).
- [ ] Whole-branch review (subagent-driven-development final review) on the most capable model, then open a focused PR against `work/live-gear` with: summary, screenshots (dashboard: locked, unlocked with opportunities, an expanded chart), test instructions, and a list of anything intentionally left for a later phase (e.g. no exempt-item list — tax is assumed to apply, which under-states profit conservatively; no persistent history/recording; `trades` collection deferred).
- [ ] Confirm in the PR body: no persistent recording / `recordingEnabled`, no C2 functionality, no change to PR #2, no merge/publish/branch-protection change, no licensing claim.
