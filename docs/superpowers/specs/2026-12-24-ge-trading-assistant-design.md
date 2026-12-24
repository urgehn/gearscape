# GE Trading Assistant — Architecture Proposal

**Status:** Proposal for review (owner + ChatGPT). Not approved. No code written.
**Date:** 2026-12-24
**Feature:** A premium Grand Exchange market-analysis tool inside GearScape that surfaces
*potential* flipping/trading opportunities honestly — with GE tax, liquidity, price-movement
and order-fill uncertainty — and explains why each item was flagged and what could invalidate it.
**Target branch:** builds on `work/live-gear` (current beta baseline).
**Companion file:** `2026-12-24-weirdgloop-licensing-enquiry.md` (the drafted licensing enquiry).
**Authored with:** Claude Opus 4.8.

This document is the spec. It records the owner's decisions (2026-12-24), the existing architecture
it extends (grounded in a code recon, with `file:line` citations), the two independent review passes
it has incorporated, the licensing dependency that gates the build, and a phased plan a builder can
execute from. It deliberately stops at design — implementation waits for the gates in section 14.

---

## 0. Independent reviews incorporated

### 0.1 Builder-check (2026-12-24)

A fresh reviewer confirmed the load-bearing `src` citations are accurate and raised five gaps, all
resolved and threaded into the sections noted: (1) freshness from **data trade-age**, not fetch time
(§5.1, §5.2, §5.3, R4); (2) ranking by realizable, risk-adjusted profit rather than per-unit margin
(§5.3) — later refined by review 0.2 to a **scenario-adjusted opportunity score**; (3) ironman
hiding needs account-aware nav plus a server-side backstop (§5.4, §5.6); (4) one `manual.trading`
namespace for watchlist + future paper-trades (§5.5); (5) a Phase-3 licensing clearance criterion
(§8, §14).

### 0.2 ChatGPT independent review `6501643966` (2026-12-24)

A second, independent review (advisory COMMENT) endorsed the hybrid direction and the gates, and
raised eleven points. Disposition (reasoning in the PR response):

- **Accepted and incorporated:** #1 enquiry precision (§8, companion file); #2 conservative
  **scenario** profit model, not a single "realizable" number (§5.2, §5.3); #3 field-level API
  semantics + fixtures (§5.7); #4 GE-tax source/version + per-exemption tests + uncertainty fallback
  (§5.2, R5); #5 ironman/premium enforced in the engine and tested at every boundary (§5.4, §12);
  #6 explicit history lifecycle — versioning/migration, corrupt-file recovery, atomic writes, quota,
  clock changes, gaps, deletion/export (§6); #7 recorder scheduling as a per-installation ceiling
  with safeguards + opt-in (§6, §9); #8 watchlist/prefs caps, validation, privacy, local-only (§5.5);
  #9 deterministic, bounded, fixture-covered scoring with adversarial cases, and "scenario-adjusted
  opportunity score" wording (§5.3, §12); #11 enquiry asks for retainable written evidence + verify
  the Gumroad URL (companion file).
- **Accepted — owner decided (2026-12-25):** #10 the commercial-**display** and persistent-
  **storage** licensing questions are genuinely separable. The owner has directed that a **positive
  (C1) commercial-display answer is sufficient to begin Phase 1**, without waiting for (C2); historical
  recording stays disabled until (C2) is explicitly cleared, the user opts in, and the owner authorizes
  activation. The two gates are now explicit and independent (§8, §14). This is the owner's own
  authorization of the split, not a relaxation taken on this document's authority.
- **Rejected:** none.

No change weakens any safety, licensing or approval requirement. The owner's product decisions
(appendix) are preserved unchanged.

### 0.3 ChatGPT second independent review `6502087895` (2026-12-25) — architecture approved

The second review **approved the architecture** from a technical-review perspective, subject to two
documentation corrections, both applied and verified against the current official API docs
(`RuneScape:Real-time_Prices`, read 2026-12-25): (1) the `/timeseries` request parameter is
**`lookback`** (not `timestep`), so the URL and the on-demand cache key are `?id=&lookback=` /
`${id}:${lookback}`, and `timestep` is only a response field, not guaranteed constant (§5.1); (2) the
tradeable-item count is **~3,700, subject to change** (not ~4,600) (§6). No new architectural change
was made. **Architecture review is complete; licensing clearance (§8) is the remaining external
dependency** before Phase 1 (Gate P1, §14).

## 1. Intent and the why

GearScape already helps a player see their account and gear honestly. The owner wants a premium
feature that helps them **make GP by trading on the Grand Exchange** — not a raw price list, but a
research tool that scans the market and points at where profit *may* be, with the reasoning and the
risks attached. It must feel native to GearScape and justify being part of the paid tier.

The hard requirement, stated repeatedly by the owner and reinforced by the data itself: **never
present a guaranteed or expected profit.** The feed is near-real-time *last-traded* prices and
averaged windows, not a live order book. Every opportunity must carry why-it-was-flagged,
what-could-invalidate-it, a freshness stamp (of the data's trade age), and a confidence/risk read
grounded in liquidity and data quality — and every GP figure is an estimate under a stated scenario.

## 2. Goals / Non-goals / Anti-goals

**Goals**
- A premium "GE Trading" dashboard: ranked opportunities with current estimated buy/sell, spread,
  GE tax, scenario net profit, ROI, volume/liquidity, buy/sell difficulty, data freshness,
  confidence/risk.
- Ranking by a **scenario-adjusted opportunity score** for this player — budget, max-per-item and
  the 4 h GE buy limit shape the score, under conservative fill assumptions — with sort/filter by
  profitability, ROI, volume, risk and investment size, driven by the player's own preferences.
- Honest market analysis: scenario net-margin, short-horizon momentum, volume/liquidity, and a
  per-item history chart — all from reused price infrastructure.
- A historical data model and recorder **designed into the architecture from day one**, shipped
  inert, so volume-surge / recovery / multi-day-trend signals and (later) paper-trading can switch
  on progressively once there is enough recorded history.

**Non-goals (now)**
- Persistent background recording of price/volume data — **designed but not enabled** until the
  **(C2) storage/retention** question (§8) is cleared, the user opts in, and the owner activates it.
- Advanced signals that need days of local history, and paper-trading — later phases, gated on
  recorded data.
- Any central price-data server. Storage is local to the user's device (§6).
- Auto-trading or anything that acts on the GE. Research only; the player trades by hand.

**Anti-goals (these make it a failure even if it "works")**
- A dashboard that is "a list of items with large price spreads" — explicitly rejected. Ranking
  reflects a conservative, budget- and limit-constrained, risk-adjusted scenario, not raw spread.
- Presenting any single number as expected or realizable profit. Spread alone does not prove the
  player can buy at `low` and sell at `high`; every figure is a labelled estimate under a scenario.
- Showing `high − low` (or any spread) as achievable profit. Profit is always net of GE tax.
- Letting stale data look live — including a stale *trade* behind a fresh *fetch*.
- Treating last-traded prices as executable order prices.
- Ingesting or redistributing licensed OSRS Wiki prose/assets/datasets, or enabling data recording
  before the storage/retention licensing question is cleared and the owner activates it.

## 3. Constraints

- **Reuse the existing price pipeline.** All market data flows through the one dataset registry
  (`src/main/wiki/index.js`); no parallel fetcher, no second HTTP client.
- **API courtesy.** Descriptive User-Agent (already sent); don't hammer. One whole-list request per
  endpoint per interval; per-item history strictly on-demand and rate-limited.
- **Honesty is a data reality, not just copy** (§5, §7).
- **Premium-gated in the main process** (§5.4) — the data source is public, so renderer-only gating
  would leak.
- **Ironman accounts: feature hidden and engine-enforced** (owner decision) — they cannot use the GE.
- **Global trading preferences for V1** (owner decision) — stored like the Wilderness-risk bundle.
- **Local storage only; no central server** (owner decision). Nothing (history, watchlist, account
  data) is transmitted off the device.
- **Licensing-cautious:** the build is gated on the owner's enquiry to Weird Gloop; local storage is
  not assumed to sidestep the data licence; commercial display and persistent storage are treated as
  two separate questions (§8).
- **Project fences hold:** `src/shared/*` must not import `src/renderer/*`; the licensed `evidence/`
  sidecar is never read; new files use LF.
- **No new data without provenance.** Only numeric price/volume/mapping fields from the prices API;
  no wiki prose or item descriptions.

## 4. Approaches considered

**A — Live-only.** Ship only what the wiki serves live. No local history. *Rejected as the whole
feature:* cannot do market-wide "volume surged vs normal" or "dropped then recovering."

**B — Full history engine first.** Gate the whole dashboard on the recorder. *Rejected:* slow, front-
loads the unresolved licensing risk, nothing useful until days of data accumulate.

**C — Hybrid: live dashboard first, history designed from day one, recording gated (CHOSEN).** Ship
the honest live-margin dashboard on existing infrastructure; design the recorder and schema up front
so the later phases are additive, but ship it inert; resolve licensing, then (on owner activation)
enable recording; advanced signals and paper-trading light up progressively. The owner's decision.

## 5. Architecture

### 5.1 Price data layer (extends the dataset registry)

Today two datasets hit `https://prices.runescape.wiki/api/v2/osrs` (`PRICES_BASE`,
`src/main/wiki/prices.js:6`): `mapping` (`/mapping`, TTL 1 day) and `prices` (`/latest`, TTL 5 min),
parsed in `prices.js:21-68`, fetched and cached by `createDatasets` (`src/main/wiki/index.js:124-296`)
through the shared HTTP client (`src/main/http.js`, UA `GearScape/<version> (OSRS account helper)`,
20 s timeout, max 2 concurrent). The registry already gives each dataset in-memory "last good" state,
atomic disk cache, failure back-off, and a `data-status` event. Refresh is demand-driven — no
periodic timer.

**Add two fixed datasets** (`DATASETS` at `src/main/wiki/index.js:60-94`, parsers beside
`parseLatest`, reusing `priceOrNull` and the thin-answer guard):
- `prices-5m` — `GET /5m` — 5-minute average high/low **with per-side volume**, carrying the window
  timestamp. TTL ~5 min.
- `prices-1h` — `GET /1h` — hourly average high/low **with per-side volume**, carrying the window
  timestamp. TTL ~1 h.

Each is a single whole-list request and inherits caching/back-off/freshness for free — **zero extra
request duplication**, because every consumer calls `datasets.get()`, which de-dupes. Add both to
`src/renderer/datasetLabels.js:4-20`.

**Trade-age is first-class.** `parseLatest` is extended to retain the per-side trade timestamps the
API returns (`highTime`/`lowTime`) — an **additive** change to the shared `{high, low}` shape
(`src/shared/prices.js`), so existing consumers (gear, Upgrades) ignore the new fields. `/5m`/`/1h`
records carry their window time. Downstream, a value's freshness is the age of the **trade/window
the number came from**, never when GearScape fetched it. In Phase 1.

**Per-item history is an on-demand layer, NOT a fixed dataset.** `/timeseries?id=&lookback=` is
per-item (v2 request param is **`lookback`** — one of `6h/24h/7d/30d/6m/1y`; the response's `timestep`
is returned by the API and **not guaranteed** to stay constant, so it is read from the response, never
sent or assumed). The registry keys everything by one static name and fetches whole lists; this gets a
small sibling module: a bounded LRU keyed by `${id}:${lookback}`, wrapping the same HTTP client,
routed through the existing `maxConcurrent=2` limiter, fetched **only for the one item the user is
inspecting**, cached with a short TTL. Eager or per-row timeseries fetching is forbidden (§10, R2).

### 5.2 Price semantics, conservative scenario model, and GE tax (the honesty core)

Three price kinds must stay distinct in the model and the UI:
- **Last-traded** (`/latest` `high` = most recent insta-buy, `low` = most recent insta-sell), each
  with its own trade timestamp.
- **Aggregated** (`/5m`, `/1h` average high/low + per-side volume over a past window).
- **Executable order prices** — **not available.** The API exposes traded prices, not the live order
  book. Fill is uncertain and must be labelled as such.

**Conservative scenario model (review 0.2 #2/#9).** `buy ≈ low` / `sell ≈ high` is a *heuristic*,
not a conservative executable flip: the two last trades may be old or widely separated, so the raw
`high − low` can overstate attainable margin. The model therefore does **not** present one number as
expected profit. Instead it computes, per item, a configurable **haircut/slippage** and a small set
of scenarios:
- `low` (pessimistic): wider haircut toward the aggregate, worse fill;
- `base`: moderate haircut;
- `high` (optimistic): the raw last-traded estimate.
The haircut widens with **trade-age separation** (how old/apart the two sides' last trades are) and
with low liquidity. Every output is labelled an estimate under its scenario; the headline figure is
the **conservative (`base`→`low`) scenario net profit**, never the optimistic one. The "opportunity
score" (§5.3) ranks on a scenario-adjusted basis, not on raw spread and not on a single realizable
figure.

**GE tax** does not exist in the codebase and is built fresh as a pure, tested helper
(`src/shared/ge.js`). Verified rules (**source: OSRS Wiki, Grand Exchange article, read 2026-12-24;
tax raised 1%→2% on 2025-05-29**):
- Tax is **2%** of the **sale** price (a "convenience fee"); **capped at 5,000,000 gp per item**;
  **rounded down** to the whole coin, per item; **no tax when the item price is below 50 gp**; on the
  **sell** side only (seller's proceeds reduced).
- **Exempt items** (as of the 2025-05-29 update): Old school bond, Energy potion; bronze/iron/steel
  arrows & darts, Mind rune; common low-level food (Shrimps, Bread, Herring, Mackerel, Lobster, Tuna,
  Salmon, Bass, Pike, Cake, Cooked chicken/meat, Meat pie); teleport tablets (Varrock, Lumbridge,
  Falador, Camelot, Ardougne, Kourend, Civitas illa fortis, house), Games necklace(8), Ring of
  dueling(8); basic tools (Chisel, Gardening trowel, Glassblowing pipe, Hammer, Needle, Pestle and
  mortar, Rake, Saw, Secateurs, Seed dibber, Shears, Spade, Watering can).

**The exempt list is explicitly incomplete and versioned (review 0.2 #4).** The 2025-05-29 update
also exempted an open-ended set of "additional low-value / early-game items" that the Wiki does not
enumerate. So the helper carries a **source + version date**, a test per known exemption, and an
**uncertainty path**: an item whose exemption status is not known with confidence (notably cheap
early-game items near the 50 gp floor) is **not** presented with a certain net figure — the tax is
marked "assumed to apply" and the opportunity carries a caveat, rather than silently calculating tax
as certain. Constants carry a dated comment; a future rate change is a one-line edit with a failing
test. Revalidate when Jagex/GE rules change.

Helper surface (all pure):
```
sellTax(price)             // 0 if price < 50; else min(floor(price * 0.02), 5_000_000)
netSell(price, { exempt }) // exempt ? price : price - sellTax(price)
scenarioProfit(buy, sell, { exempt, haircut }) // conservative net per unit — NEVER sell - buy
roi(...)                   // scenarioProfit / buy
```

### 5.3 Signal engine (pure, testable, deterministic)

A pure builder (`src/shared/trading/signals.js`, no Node/DOM imports) takes
`{ latest, avg5m, avg1h, mapping, prefs, history? }` and returns ranked opportunities. Each carries:

- `id`, `name`, `icon`
- `buy`, `sell` (estimated, last-traded-derived), `spread`
- `tax`, `scenarioNet` (conservative net per unit, §5.2), `roi`, and the `low`/`base`/`high` scenario
  figures behind it
- `volumeHigh`, `volumeLow` (per-side), `liquidity` (0–1, from **both-side** volume **and** trade
  recency — never volume alone)
- `geLimit` (from mapping — units per 4 h), `unitsPerCycle` (min of GE limit and what budget /
  max-per-item allows), `scenarioProfitPerCycle` (`unitsPerCycle × scenarioNet`)
- `buyDifficulty`, `sellDifficulty` (from volume, spread width, trade recency)
- `momentum` (latest vs 5m vs 1h deltas — a short-horizon read, **not** a forecast)
- `freshness` (source + **trade age** of the data the numbers came from)
- `confidence` / `risk` with an **explicit rationale** (the inputs that drove it)
- `reasons[]` (why flagged) and `caveats[]` (what could invalidate it)

**Scoring (review 0.2 #9).** The opportunity score is a **deterministic, bounded** function of the
scenario profit-per-cycle, penalised by low liquidity, stale/one-sided trade age, absurd spreads, and
budget-can't-buy-one-unit, then filtered by the player's prefs (min profit, min ROI, min volume, risk
tolerance, budget, max-per-item). Budget, max-per-item and the GE limit feed the **score**, not just
a filter. It is called a **scenario-adjusted opportunity score** — **not** "realizable profit" —
because order-fill is uncertain. The scoring inputs are exposed in the opportunity object so the
"why" is reproducible. Explicitly **not** a raw-spread sort.

**Live-phase signals (Phase 1):** scenario net margin after tax, ROI, score, volume/liquidity,
short-horizon momentum, per-item on-demand chart. **History-phase signals (Phases 4–5, gated):**
volume surge vs the item's own baseline, price recovery, multi-day trend, paper-trade validation —
enabled by the optional `history` argument, so they are additive. The engine also tracks **estimated
vs observed** outcomes separately once history exists (never conflating a past estimate with what the
market actually did).

Every opportunity must populate `reasons[]`, `caveats[]` and `freshness`. A standing caveat always
notes that prices are last-traded estimates, that fill is not guaranteed, and that the 4 h buy limit
and a closing spread can erase the margin.

### 5.4 Premium gating and ironman handling (security boundaries, not UI)

Premium is a single binary unlock, authoritative in the main process (`src/main/licensing.js`;
`isUnlocked()`). Enforcement mirrors Upgrades: the engine returns `{ locked: true }` **before
building any market data** when `!isUnlocked()` (`src/main/engines.js:1402-1407` pattern), and the
view renders `unlockNudge('GE Trading Assistant')`. Null licensing on smoke/dev runs defaults to
unlocked.

**Ironman + enforcement (review 0.2 #5).** Hiding the nav entry is presentation only. The real gate
is the engine: `engines.geTrading` returns a hidden/locked marker for an ironman account **before
building data**, so the restriction cannot be bypassed by calling the IPC channel directly or with a
stale account id. The nav builder additionally learns the **active account's mode** and drops the
`ge-trading` entry for ironman (minor account-reactive nav, since nav is static today). Tests cover:
direct-IPC call on an ironman/locked account, account switching normal↔ironman, locked-premium, and
per-account data-cache isolation.

### 5.5 Preferences and per-account state (caps, validation, privacy)

- **Global trading preferences** (budget, min profit, min ROI, min volume, max per item, style, risk
  tolerance) go in `src/main/settings.js` (`DEFAULT_SETTINGS` 11-43, `validators` 197-220, `KEEP`
  129-137), mirroring the Wilderness-risk bundle, with allowed buckets/enums in a new
  `src/shared/trading/prefs.js` (modelled on `src/shared/setup/risk.js`). The generic `settings.set`
  bridge means no new IPC/preload is needed.
- **Per-account trading state:** a single `manual.trading` namespace on the account
  (`src/shared/account.js:105-122`) holding two collections from day one — `watchlist` (V1, entries
  `{ id, addedAt, note?, targetBuy?, targetSell? }`) and `trades` (Phase 5, empty in V1). One pure,
  capped model (`src/shared/trading/model.js`: `emptyTrading`/`cleanTrading`/`mergeTrading`, caps per
  collection) mirrors `src/shared/playstyle/model.js:32-180`, with dedicated atomic setters in
  `accountStore.js` (mirror `storePlaystyle`, `307-390`, exported `471-474`), a `cleanManual` entry
  (`71-98`), `delete clean.trading` in `setManual` (`287-305`), an idempotent **absorb merge rule**
  (`135-157`, both collections preserved), guarded IPC handlers, and a preload `trading{}` block.
  **Critical:** add `trading` to the `dataManual()` cache-key exclusion (`src/main/engines.js:263`).
- **Privacy (review 0.2 #8):** `cleanTrading` enforces caps + field validation + malformed-data
  recovery (a bad entry is dropped, never overwrites good data). Watchlist entries are item ids (not
  personal); a paper-trade `note` is free text the user may type, so it is treated as **local-only**
  and, like all history/account data, is **never transmitted off the device** (there is no server).

### 5.6 UI

New view module `src/renderer/views/geTrading.js` (`id: 'ge-trading'`, `title: 'GE Trading'`,
`reloadOn: ['data-status']`), registered in `src/renderer/views/index.js:3-16`, added to a nav group
with an SVG icon in `src/renderer/frame.js` (`NAV_GROUPS` ~137, `ICON_PATHS` 150-170; update the nav
slider rules/comment in `theme.css:217-262`; the nav builder also learns account mode to drop the
entry for ironman, §5.4). Built from existing primitives: `.stack`/`.card`, `.stats-grid`/`.stat-box`
KPI header, `.data-table` with `.num` tabular-nums GP columns, `.badge-*` signal labels, the
sort-select + checkbox-filter pattern from Upgrades (`upgrades.js:116-156,277-284,421-432`),
`freshnessChip`/`staleChip` (`freshnessChip.js:18-61`) showing **data trade age** at the top, and
`formatGp`/`formatNumber` (`src/shared/format.js:29-52`). The per-item detail shows the on-demand
`/timeseries` chart as a pre-shaped series in the view model (keeps the "no raw prices over IPC"
invariant). A new IPC channel + handler (`activeId()` → `engines.geTrading(id)`) + preload method
feeds the view; raw prices never cross the bridge.

### 5.7 API field-semantics mapping (review 0.2 #3)

The implementation pins exact units and semantics from **actual documented payloads via test
fixtures** — the table below is the documented starting point, not a substitute for fixtures:

| Endpoint | Documented fields | App model | To pin via fixtures |
|----------|-------------------|-----------|---------------------|
| `/latest` | `high`, `highTime`, `low`, `lowTime` per id | last insta-buy / insta-sell + each side's trade time | timestamp unit (Unix s); confirm `highTime`/`lowTime` = most-recent trade of that side |
| `/mapping` | `id,name,examine,members,lowalch,highalch,limit,value,icon` | item metadata + 4 h `limit` | already consumed (`limit` parsed) |
| `/5m` | `avgHighPrice,highPriceVolume,avgLowPrice,lowPriceVolume` per id (+ block timestamp) | 5-min aggregate + per-side volume | confirm volume = traded units on that side over the window; window-timestamp meaning |
| `/1h` | as `/5m` over 1 h | 1-h aggregate + per-side volume | same |
| `/timeseries` | array of `{timestamp,avgHighPrice,avgLowPrice,highPriceVolume,lowPriceVolume}`; v2 lookbacks `6h/24h/7d/30d/6m/1y`; `timestep` in seconds, "not guaranteed" and may change | per-item chart series | treat `timestep` as returned, never assumed; coarse history only |

Liquidity is derived from **both** per-side volumes **and** trade recency, with the inputs exposed in
the opportunity object — never inferred from a single volume number. Prices can exceed signed 32-bit;
aggregates may carry up to two decimals (v2) — the model uses numbers, not 32-bit ints.

## 6. Local historical data model (designed; shipped inert until §8 (C2) clears, the user opts in, and the owner activates)

- **Where:** local only, under Electron `userData` in its own cache dir (e.g. `ge-history/`),
  main-process only, reusing the atomic-write helpers (`src/main/cache.js`, `src/main/jsonFile.js`).
  **Market-wide, not per-account**, so not in `manual`/settings. No central server (owner decision).
- **What:** hourly snapshots of a **curated set** of liquid/relevant items (top-N by volume + the
  player's watchlist), **not** all ~3,700 tradeable items (count per the official API docs, subject to
  change). One `/1h` request already returns every item, so
  recording costs **one request per hour** regardless; the curated set bounds only what is persisted.
- **Schema + versioning (review 0.2 #6):** append-only, time-ordered records
  `{ schemaVersion, t, source: '1h', items: { [id]: { avgHigh, avgLow, volHigh, volLow } } }`, with a
  `schemaVersion` field and a forward migration path. Shaped so historical analysis and future
  paper-trading read the same series without restructuring.
- **Lifecycle (review 0.2 #6):** atomic writes; a corrupt/foreign file reads as "not there" (as the
  existing cache does) and recording continues; a **disk quota / max-size cap** with oldest-first
  pruning; retention via downsampling (1 h for 7 days, 6 h to 30 days, 24 h beyond; cap ~90 days —
  within these bounds a builder detail); **clock-change tolerance** (bucket by wall-clock hour,
  ignore backward jumps, never double-write a bucket); **duplicate/missed intervals** are idempotent
  by hour bucket; **app-not-running gaps** are simply gaps (no catch-up storm); on **uninstall** the
  data goes with `userData`, and a user-facing **"clear history"** (and export) control is provided;
  history is **not portable across machines in V1** (local `userData`).
- **Feature flag + opt-in (review 0.2 #7):** `recordingEnabled = false` by default. Recording runs
  only when the **(C2) storage/retention** question is cleared and the owner activates it (§8, §14
  Gate P3) **and** the user has opted in via a disclosed toggle. With it off, the module writes
  nothing — the code ships in Phase 2 but is inert until Phase 3. (C1) never unlocks recording.

## 7. Trading accuracy requirements (owner, mandatory)

- Distinguish last-traded vs aggregated vs executable-order prices everywhere (§5.2).
- Never treat `high − low` as achievable profit, and never present any single number as expected or
  realizable — figures are estimates under a stated scenario, net of tax.
- Every opportunity includes GE tax, liquidity, recent price movement, order-fill uncertainty, and a
  realistic risk warning, and reflects the player's budget and the 4 h GE limit.
- Every opportunity explains why it was flagged and what could invalidate it.
- Historical observations stay separate from prediction, and estimated vs observed outcomes are
  tracked separately; no claim a strategy "is profitable" without recorded evidence, and even then
  framed as past behaviour, not a forecast.

## 8. Licensing dependency and open questions

**This gates the build.** Researched 2026-12-24 from three authoritative sources: the prices API
documentation (`RuneScape:Real-time_Prices`), the Weird Gloop Licensing page, and the Weird Gloop
Terms of Use (updated 2025-01-31). The drafted enquiry is in
`2026-12-24-weirdgloop-licensing-enquiry.md`. This is engineering caution, **not a legal
determination**; the owner assesses the reply.

**API usage (well-supported).** The API is openly offered for "interesting projects and
community-facing tools," asks only for a **descriptive User-Agent** (already sent), and states *"We
do not explicitly ratelimit any of the endpoints,"* reserving the right to throttle usage that
"threatens the stability of the entire API." For `/latest`, fetch the whole list, never per-id.

**Two separate, independent open questions (review 0.2 #1/#10; owner decision 2026-12-25).**
- **(C1) Commercial display.** Whether displaying the live GE data in a **paid** application is clear
  under whatever terms govern the numeric data. This proposal does **not** claim Phase 1 is free of
  additional licensing exposure. **A positive (C1) answer is, by owner decision, sufficient to begin
  Phase 1** — it does not wait on (C2).
- **(C2) Persistent local storage + derived analytics + retention.** Whether a commercial app may
  cache the data locally, transform it into derived analytics, and retain it for the proposed rolling
  window. **(C2) gates Phase 3 only, independently of (C1).** A negative or missing (C2) answer does
  not block Phase 1; it keeps the recorder inert.

The enquiry does **not assume** CC BY-NC-SA governs the price data: it asks Weird Gloop to **identify
which terms/licence they consider to govern the numeric API data**, whether their answer covers the
**paid premium tier specifically**, and whether the data may be **cached locally, transformed, and
retained** for the rolling window — and asks for a **written response retainable as compliance
evidence**. Facts may not be copyrightable, but EU/Norway sui-generis database rights could attach to
systematic local storage of a substantial part — not a question to answer by assumption. **Local
storage is not assumed to sidestep the licence.**

**Phase-3 storage clearance criterion.** `recordingEnabled` is flipped to `true` only when **all**
hold: (a) an **explicit affirmative** from Weird Gloop on (C2); (b) any **attribution / retention /
redistribution** terms they state are captured and implemented; (c) the user has opted in (§6); and
(d) the **owner** makes the final call to activate. **Silence, ambiguity, or no response is not
clearance** — the recorder stays inert. Claude does not flip it autonomously.

Regardless of the answer, GE Trading carries a visible "prices from the OSRS Wiki real-time API
(partnered with Jagex)" credit as good practice.

## 9. Performance and API usage

- **No new fetcher.** `/5m` and `/1h` are whole-list datasets in the existing registry; consumers
  call `datasets.get()`, which de-dupes. `/timeseries` is on-demand per inspected item through the
  shared `maxConcurrent=2` limiter, LRU-cached.
- **Cadence:** `/latest` ~5 min (unchanged), `/5m` ~5 min, `/1h` ~1 h, demand-driven while a price
  view is active.
- **Recorder scheduling (review 0.2 #7):** when enabled, **one `/1h` request per hour as a
  per-installation ceiling**, with scheduler safeguards — a single owning recorder in the main
  process (no duplicate recorder across windows), an in-flight guard (no overlapping runs), **no
  catch-up storm** after sleep/resume (a missed hour is skipped, not backfilled in a burst), and it
  respects the shared concurrency limiter and failure back-off. Lifecycle and opt-in semantics are
  testable.
- **Freshness honesty:** every view surfaces the data's **trade age** (not fetch age); signals
  recompute on `data-status`; a stale trade is shown as stale.
- **Courtesy:** keep the descriptive UA; consider adding a project contact (Discord/handle, not the
  owner's personal email).

## 10. Technical risks

| # | Risk | Severity | Mitigation |
|---|------|----------|------------|
| R1 | Commercial display + stored-data licensing unresolved | High | Build gated on §8; two separate questions; recording inert until (C2) affirmative + owner activation; Phase 1 not asserted exposure-free. |
| R2 | `/timeseries` request explosion | High | On-demand per inspected item, LRU-cached, shared `maxConcurrent=2` limiter; never eager/bulk/per-row. |
| R3 | Over-promising / dishonest signals | High | Conservative scenario model; mandatory `reasons`/`caveats`/`freshness`/price-type labels; "scenario-adjusted opportunity score," never `high−low` or a single "realizable" figure. |
| R4 | Stale **trade** behind a fresh fetch looks live | High | Price shape carries per-side trade timestamps + window times; freshness/liquidity/confidence read trade age; stale trades flagged. |
| R5 | GE tax exempt-list incomplete / rules drift | Medium | `src/shared/ge.js` with dated-source constants + per-exemption tests + an uncertainty path (no certain net for unknown early-game items); revalidate on rule change. |
| R6 | Local history lifecycle faults (corruption, clock, quota, gaps) | Medium | Schema version + migration, atomic writes, corrupt→"not there", quota cap + pruning, clock-tolerant hour buckets, idempotent intervals, deletion/export controls. |
| R7 | Recorder scheduling misbehaviour (overlap, catch-up storm, duplicate) | Medium | Per-installation 1/h ceiling, single owning recorder, in-flight guard, no backfill burst, respect limiter/back-off; opt-in + licensing gate. |
| R8 | Ironman/premium bypass via direct IPC or stale state | Medium | Engine-enforced gate before building data; boundary tests (direct IPC, account switch, locked premium, cache isolation). |
| R9 | Nav slider headroom + account-reactive nav | Low | Update `theme.css:217-262`; smoke-test the ironman-hide path. |
| R10 | Executable-order vs traded-price confusion | Low | Explicit labels + standing caveat; state no order-book data exists. |

## 11. Phased plan (each phase independently shippable + testable; all gated by §14)

- **Phase 1 — Live-margin dashboard (the product).** Add `prices-5m`/`prices-1h` datasets + parsers;
  extend the price shape with per-side trade timestamps; `src/shared/ge.js` tax (with the uncertainty
  path); `src/shared/trading/signals.js` with the conservative scenario model + deterministic
  scenario-adjusted opportunity score; `engines.geTrading` (premium-gated, ironman engine-enforced);
  new view + account-aware nav + icon + styles; on-demand `/timeseries` per-item chart; global prefs
  bundle; per-account watchlist (`manual.trading.watchlist`); trade-age freshness + honesty copy.
  No recording.
- **Phase 2 — History architecture shipped inert.** The recorder module, schema (versioned),
  lifecycle, retention, curated-set selection, and the disclosed opt-in toggle — all behind
  `recordingEnabled=false` (writes nothing). This is **code**, and it rides with Phase 1 once Gate P1
  is met (§14). The §8 licensing enquiry is **not** a Phase-2 task: it is a **pre-gate owner action**,
  sent before Gate P1 can be met, because its (C1) reply is what resolves Gate P1 condition 3 (§8,
  §14).
- **Phase 3 — Enable recording (only after the §8 (C2) clearance + user opt-in + owner activation).**
  Begin hourly curated snapshots; optional bounded on-demand backfill of watched items.
- **Phase 4 — Advanced signals (as data accumulates).** Volume surge vs baseline, price recovery,
  multi-day trend — each gated on sufficient recorded history; estimated vs observed tracked.
- **Phase 5 — Paper-trading / opportunity tracking.** `manual.trading.trades` logged, later compared
  against recorded market movement; "estimated vs actual," never a profitability claim.

## 12. Testing and validation strategy

- **Unit (pure modules):** GE tax boundaries (<50, exactly 50, cap at a high price, **each known
  exempt item**, round-down, **uncertainty path for unknown items**); parsers for `/5m`/`/1h`/
  `/timeseries` from **documented-payload fixtures** incl. thin-answer guard and retained timestamps;
  the signal builder against fixtures → expected opportunities, asserting `reasons`/`caveats`/
  `freshness`, net-of-tax (never `high−low`), **scenario** figures present, and that scoring is
  deterministic and bounded; **adversarial scoring fixtures** — stale one-sided prices, tiny GE
  limit, low volume, wide spread, budget too small for one unit, exempt item, price change between
  data windows — each producing the expected rank/penalty/caveat; a stale-trade fixture flagged stale
  despite a fresh fetch; prefs validation; the `manual.trading` model (watchlist + trades: clean/cap,
  malformed-data recovery, `mergeTrading` idempotence for absorb); recorder (curated selection,
  retention downsample, schema migration, corrupt-file recovery, clock-change buckets, **flag-off
  writes nothing**, no overlapping/duplicate runs, no catch-up burst).
- **Integration:** `engines.geTrading` returns `{locked:true}` when locked and a hidden marker for
  ironman, and the ironman gate holds against a **direct IPC call** and a **stale account id**; the
  nav entry is absent on ironman and present otherwise; account switching normal↔ironman; data-cache
  isolation; renderer renders `unlockNudge`/connect/empty states; sort/filter reorders correctly.
- **Fences:** arch test (`src/shared/*` no renderer import); no-wiki-prose / no-`evidence/`-read
  stays green; LF on new files.
- **Performance assertions:** recorder does ≤1 request/hour per installation; no eager/per-row
  `/timeseries`.
- Full suite must stay green (currently 8,697 tests) before each phase lands.

## 13. What's left to the builder

Within the decisions above, the builder settles: exact dashboard layout and copy wording (within the
honesty rules); the curated-item selection heuristic and N; the exact haircut/slippage parameters and
scenario thresholds (deterministic + fixture-covered); the precise retention windows within the §6
bounds; the nav icon path art and nav group placement; the preference buckets/enums; and the per-item
chart rendering. None change the architecture.

## 14. Development boundary (approval gates)

The two gates are **separate and independent** (owner decision 2026-12-25). Each lists every
condition that must hold before that phase's implementation begins.

**Gate P1 — Phase 1 (live-margin dashboard) begins only when ALL hold:**
1. Spec has passed independent review — **done** (builder-check §0.1 and ChatGPT review §0.2).
2. ChatGPT's **second** independent review of this revision is complete and its findings dispositioned.
3. **(C1) commercial display** is resolved **positively** (§8) — a positive (C1) answer is, by owner
   decision, sufficient on its own; it does **not** wait on (C2).
4. The **owner** gives the Phase-1 go-ahead.

**Gate P3 — Phase 3 (persistent local recording) begins only when ALL hold, independently of P1:**
1. **(C2) storage / retention** receives an **explicit affirmative** from Weird Gloop (§8) — silence,
   ambiguity, or no response is **not** clearance.
2. Any attribution / retention / redistribution terms Weird Gloop states are captured and implemented.
3. The **user opts in** via the disclosed toggle (§6).
4. The **owner** makes the final call to activate (`recordingEnabled` flips only then; Claude never
   flips it autonomously).

Phases 2, 4 and 5 (§11): the Phase 2 **code** (recorder shipped **inert**) rides with Phase 1 once
Gate P1 is met, since it changes no live behaviour and writes nothing. The §8 licensing **enquiry** is
not part of that ride — it is a **pre-gate owner action**, sent before Gate P1 can be met, because its
(C1) reply is what resolves Gate P1 condition 3. Phases 4–5 depend on recorded history and sit behind
Gate P3. A negative or missing (C2) answer blocks only P3 — it never blocks P1.

This revision starts **no** implementation. The architecture decision is fixed: live dashboard first;
historical recorder designed but inactive until Gate P3 is fully met.

---

### Appendix: decisions already made (owner, 2026-12-24) — preserved

1. Hybrid approach C: live dashboard first; history architecture designed from day one; persistent
   recording enabled only after the §8 (C2) clearance + user opt-in + owner activation.
2. Global trading preferences for V1 (not per-account).
3. GE Trading hidden (no nav entry) on ironman accounts, engine-enforced.
4. Prefer local on-device storage over any central server.
5. No automated trading.
6. Investigate the data-licensing/commercial-use question and prepare a specific enquiry (done, §8 +
   companion file); do not assume local storage avoids licensing; do not claim Phase 1 is free of
   additional licensing exposure until commercial display is clarified.
7. No coding until the §14 gates are met: independent review (done), ChatGPT review (second pass
   requested), and resolution of the relevant licensing question with owner authorization.
8. **(2026-12-25)** The (C1) commercial-display and (C2) storage/retention licensing questions are
   independent gates: a **positive (C1) answer alone clears Phase 1** (Gate P1, §14); historical
   recording (Phase 3) stays disabled until (C2) is explicitly cleared, the user opts in, and the
   owner authorizes activation (Gate P3). Phase 1 is not to be delayed because (C2) is still pending.
