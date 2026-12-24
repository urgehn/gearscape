# GE Trading Assistant — Architecture Proposal

**Status:** Proposal for review (owner + ChatGPT). Not approved. No code written.
**Date:** 2026-12-24
**Feature:** A premium Grand Exchange market-analysis tool inside GearScape that surfaces
*potential* flipping/trading opportunities honestly — with GE tax, liquidity, price-movement
and order-fill uncertainty — and explains why each item was flagged and what could invalidate it.
**Target branch:** builds on `work/live-gear` (current beta baseline).
**Companion file:** `2026-12-24-weirdgloop-licensing-enquiry.md` (the drafted licensing enquiry).
**Authored with:** Claude Opus 4.8.

This document is the spec. It records the owner's decisions (three messages on 2026-12-24), the
existing architecture it extends (grounded in a code recon, with `file:line` citations), the
independent review it has already passed, the licensing dependency that gates the build, and a
phased plan a builder can execute from. It deliberately stops at design — implementation waits for
the gates in section 14.

---

## 0. Independent review incorporated (2026-12-24)

A fresh reviewer read the full spec cold and confirmed the load-bearing `src` citations are
accurate (the dataset registry, the `manual`/`playstyle` store pattern incl. the absorb merge, the
`dataManual` cache-key exclusion, the Upgrades premium gate, the global-settings bundle, and
`parseMapping` already carrying the GE `limit`). It raised five genuine gaps, all resolved below and
threaded into the sections noted:

1. **Freshness must track data trade-age, not fetch time (§5.1, §5.2, §5.3, R4).** The `/latest`
   parser today drops the per-side trade timestamps (`highTime`/`lowTime`) the API returns, and
   `/5m`/`/1h` are past-window aggregates. So a `low` last traded days ago would look as "fresh" as
   one traded seconds ago — the exact failure the honesty bar forbids. **Resolution:** Phase 1
   extends the shared price shape to carry per-side last-trade timestamps (and aggregate window
   times); a row's freshness, liquidity and caveats derive from the **data's trade age**, not when
   GearScape fetched it. This makes the price parsers a real Phase-1 change, not a pure drop-in.
2. **Ranking is realizable risk-adjusted profit, not per-unit margin (§5.3).** A per-unit-margin
   sort over ~4,600 items is the "list of big spreads" the owner rejected. **Resolution:** budget,
   max-per-item and the 4 h GE limit feed the opportunity **score** (realizable profit per cycle),
   not merely a filter.
3. **Ironman hiding needs account-aware nav (§5.4, §5.6).** "Suppress the nav entry" is not what
   Upgrades does (it keeps its entry and locks the content); nav is built from a static list today.
   **Resolution:** honor the owner's "no nav entry on ironman" choice by making the nav builder see
   the active account's mode (minor account-reactive nav), **plus** a server-side hidden marker from
   the engine as a backstop.
4. **Watchlist and paper-trades share one namespace from day one (§5.5).** They are different
   shapes; a single `manual.trades` field risks a Phase-5 rewrite. **Resolution:** a `manual.trading`
   namespace holding `watchlist` (V1) and `trades` (later), one pure model handling both, both
   merge-preserved on absorb.
5. **A clearance criterion for Phase 3 (§8, §14).** "Licensing clarified" had no defined trigger.
   **Resolution:** recording unblocks only on an explicit affirmative from Weird Gloop; silence or
   ambiguity is not clearance; only the owner flips it.

Two owner directives from the 2026-12-24 follow-up are also applied: the proposal no longer claims
Phase 1 is free of additional licensing exposure (commercial *display* is itself an open question,
§8), and the development boundary now gates the whole build — Phase 1 included — on the licensing
answer (§14).

## 1. Intent and the why

GearScape already helps a player see their account and gear honestly. The owner wants a premium
feature that helps them **make GP by trading on the Grand Exchange** — not a raw price list, but a
research tool that scans the market and points at where profit *may* be, with the reasoning and the
risks attached. It must feel native to GearScape and justify being part of the paid tier.

The hard requirement, stated repeatedly by the owner and reinforced by the data itself: **never
present a guaranteed profit.** The feed is near-real-time *last-traded* prices and averaged windows,
not a live order book. Every opportunity must carry why-it-was-flagged, what-could-invalidate-it, a
freshness stamp (of the data's trade age), and a confidence/risk read grounded in liquidity and
data quality.

## 2. Goals / Non-goals / Anti-goals

**Goals**
- A premium "GE Trading" dashboard: ranked opportunities with current estimated buy/sell, spread,
  GE tax, net profit, ROI, volume/liquidity, buy/sell difficulty, data freshness, confidence/risk.
- Ranking by **realizable, risk-adjusted profit for this player** — budget, max-per-item and the
  4 h GE buy limit shape the score — with sort/filter by profitability, ROI, volume, risk and
  investment size, driven by the player's own preferences.
- Honest market analysis: net-margin, short-horizon momentum, volume/liquidity, and a per-item
  history chart — all from reused price infrastructure.
- A historical data model and recorder **designed into the architecture from day one**, shipped
  inert, so volume-surge / recovery / multi-day-trend signals and (later) paper-trading can switch
  on progressively once there is enough recorded history.

**Non-goals (now)**
- Persistent background recording of price/volume data — **designed but not enabled** until the
  licensing question (section 8) is resolved.
- Advanced signals that need days of local history, and paper-trading — later phases, gated on
  recorded data.
- Any central price-data server. Storage is local to the user's device (section 6).
- Auto-trading or anything that acts on the GE. Research only; the player trades by hand.

**Anti-goals (these make it a failure even if it "works")**
- A dashboard that is "a list of items with large price spreads" — explicitly rejected. Ranking
  reflects realistic, budget- and limit-constrained, risk-adjusted opportunity, not raw spread.
- Showing `high − low` (or any spread) as achievable profit. Profit is always net of GE tax and
  framed as an estimate subject to fill.
- Letting stale data look live — including a stale *trade* behind a fresh *fetch*.
- Treating last-traded prices as executable order prices.
- Ingesting or redistributing licensed OSRS Wiki prose/assets/datasets, or enabling data recording
  before the licensing question is cleared.

## 3. Constraints

- **Reuse the existing price pipeline.** All market data flows through the one dataset registry
  (`src/main/wiki/index.js`); no parallel fetcher, no second HTTP client.
- **API courtesy.** Descriptive User-Agent (already sent); don't hammer. One whole-list request per
  endpoint per interval; per-item history strictly on-demand and rate-limited.
- **Honesty is a data reality, not just copy** (sections 5, 7).
- **Premium-gated in the main process** (§5.4) — the data source is public, so renderer-only gating
  would leak.
- **Ironman accounts: feature hidden** (owner decision) — they cannot use the GE.
- **Global trading preferences for V1** (owner decision) — stored like the Wilderness-risk bundle.
- **Local storage only; no central server** (owner decision).
- **Licensing-cautious:** the build is gated on the owner's enquiry to Weird Gloop; local storage is
  not assumed to sidestep the data licence, and commercial display is itself an open question.
- **Project fences hold:** `src/shared/*` must not import `src/renderer/*`; the licensed `evidence/`
  sidecar is never read (the feature has no reason to touch it); new files use LF.
- **No new data without provenance.** Only numeric price/volume/mapping fields from the prices API;
  no wiki prose or item descriptions.

## 4. Approaches considered

**A — Live-only.** Ship only what the wiki serves live (spread, current volume, short-horizon
momentum, on-demand per-item chart). No local history. *Rejected as the whole feature:* it cannot
do market-wide "volume surged vs normal" or "dropped then recovering," the owner's core ask.

**B — Full history engine first.** Build the recorder + multi-day baseline store, gate the whole
dashboard on it. *Rejected:* slow to ship, nothing useful until days of data accumulate, front-loads
the unresolved licensing risk.

**C — Hybrid: live dashboard first, history designed from day one, recording gated (CHOSEN).** Ship
the honest live-margin dashboard on existing infrastructure. Design the recorder and schema up front
so nothing needs restructuring later, but ship it inert. Resolve licensing, then enable recording;
advanced signals and paper-trading light up progressively as history accumulates. The owner's
explicit decision. Gives A's speed without B's licensing exposure, and the schema-first design makes
the later phases additive, not a rewrite.

## 5. Architecture

### 5.1 Price data layer (extends the dataset registry)

Today two datasets hit `https://prices.runescape.wiki/api/v2/osrs` (`PRICES_BASE`,
`src/main/wiki/prices.js:6`): `mapping` (`/mapping`, TTL 1 day) and `prices` (`/latest`, TTL 5 min),
parsed in `prices.js:21-68`, fetched and cached by `createDatasets` (`src/main/wiki/index.js:124-296`)
through the shared HTTP client (`src/main/http.js`, UA `GearScape/<version> (OSRS account helper)`,
20 s timeout, max 2 concurrent). The registry already gives each dataset in-memory "last good" state,
atomic disk cache, failure back-off, and a `data-status` event. Refresh is demand-driven — no
periodic timer — so prices re-fetch ~every 5 min while the app is open and a price view is active.

**Add two fixed datasets** (`DATASETS` at `src/main/wiki/index.js:60-94`, parsers beside
`parseLatest`, reusing `priceOrNull` and the thin-answer guard):
- `prices-5m` — `GET /5m` — 5-minute average high/low **with volume**, carrying the window
  timestamp. TTL ~5 min.
- `prices-1h` — `GET /1h` — hourly average high/low **with volume**, carrying the window timestamp.
  TTL ~1 h.

Each is a single whole-list request and inherits caching/back-off/freshness for free — **zero extra
request duplication**, because every consumer calls `datasets.get()`, which de-dupes. Add both to
`src/renderer/datasetLabels.js:4-20`.

**Trade-age is first-class (review finding 1).** `parseLatest` must be extended to retain the
per-side trade timestamps the API returns (`highTime`/`lowTime`) — an **additive** change to the
shared `{high, low}` shape (`src/shared/prices.js`), so existing consumers (gear, Upgrades) ignore
the new fields. `/5m`/`/1h` records carry their window time. Downstream, a value's freshness is the
age of the **trade/window the number came from**, never when GearScape fetched it. This is in Phase 1.

**Per-item history is an on-demand layer, NOT a fixed dataset.** `/timeseries?id=&timestep=` is
per-item; the registry keys everything by one static name and fetches whole lists, so timeseries
cannot be a normal entry. It gets a small sibling module: a bounded LRU keyed by `${id}:${timestep}`
(lookbacks `24h`/`7d`/`30d`), wrapping the same HTTP client and routed through the existing
`maxConcurrent=2` limiter, fetched **only for the one item the user is inspecting**, cached with a
short TTL. Eager or per-row timeseries fetching is forbidden (section 10, R2).

### 5.2 Price semantics and GE tax (the honesty core)

Three price kinds must stay distinct in the model and the UI (owner requirement):
- **Last-traded** (`/latest` `high` = most recent insta-buy, `low` = most recent insta-sell), each
  with its own trade timestamp.
- **Aggregated** (`/5m`, `/1h` average high/low + volume over a past window).
- **Executable order prices** — **not available.** The API exposes traded prices, not the live order
  book. Fill is uncertain and must be labelled as such.

For a flip the model estimates **buy ≈ recent insta-sell (`low`)** and **sell ≈ recent insta-buy
(`high`)**, both labelled estimates from last-traded data, never guaranteed fills. **A side's age
matters as much as its value:** if `low` last traded days ago, the "buy" estimate is unreliable and
the opportunity's confidence drops and a caveat is raised. Freshness, liquidity and confidence all
read the per-side trade age from §5.1.

**GE tax** does not exist in the codebase and is built fresh as a pure, tested helper
(`src/shared/ge.js`). Verified rules (OSRS Wiki, Grand Exchange article, read 2026-12-24):
- Tax is **2%** of the **sale** price (a "convenience fee"), raised from 1% on 2025-05-29.
- **Capped at 5,000,000 gp per item.**
- **Rounded down** to the whole coin, per item.
- **No tax when the item price is below 50 gp.**
- Tax is on the **sell** side only; the seller's proceeds are reduced.
- **Exempt items** (as of 2025-05-29): Old school bond, Energy potion; bronze/iron/steel arrows &
  darts, Mind rune; common low-level food (Shrimps, Bread, Herring, Mackerel, Lobster, Tuna, Salmon,
  Bass, Pike, Cake, Cooked chicken/meat, Meat pie); teleport tablets (Varrock, Lumbridge, Falador,
  Camelot, Ardougne, Kourend, Civitas illa fortis, house), Games necklace(8), Ring of dueling(8);
  basic tools (Chisel, Gardening trowel, Glassblowing pipe, Hammer, Needle, Pestle and mortar, Rake,
  Saw, Secateurs, Seed dibber, Shears, Spade, Watering can); plus unlisted "additional low-value /
  early-game items."

Helper surface (all pure):
```
sellTax(price)             // 0 if price < 50; else min(floor(price * 0.02), 5_000_000)
netSell(price, { exempt }) // exempt ? price : price - sellTax(price)
netProfit(buy, sell, opts) // netSell(sell, opts) - buy      — NEVER sell - buy
roi(buy, sell, opts)       // netProfit / buy
```
The exempt set is matched by item id, maintained by name → id in `src/shared/ge.js` with a dated
source comment; the "additional early-game items" gap is a stated assumption (§10, R5). Constants
carry a dated comment so a future rate change is a one-line edit with a failing test.

### 5.3 Signal engine (pure, testable)

A pure builder (`src/shared/trading/signals.js`, no Node/DOM imports) takes
`{ latest, avg5m, avg1h, mapping, prefs, history? }` and returns ranked opportunities. Each carries:

- `id`, `name`, `icon`
- `buy`, `sell` (estimated, last-traded-derived), `spread`
- `tax`, `netMargin` (per-unit net profit), `roi`
- `volume5m`, `volume1h`, `liquidity` (0–1, from volume + both-sides-present + trade recency)
- `geLimit` (from mapping — units per 4 h), `unitsPerCycle` (min of GE limit and what budget /
  max-per-item allows), `realizableProfit` (`unitsPerCycle × netMargin`)
- `buyDifficulty`, `sellDifficulty` (from volume, spread width, trade recency)
- `momentum` (latest vs 5m vs 1h deltas — a short-horizon read, **not** a forecast)
- `freshness` (source + **trade age** of the data the numbers came from)
- `confidence` / `risk` (from liquidity, trade recency, data completeness, spread sanity)
- `reasons[]` (why flagged) and `caveats[]` (what could invalidate it)

**Ranking (review finding 2):** opportunities are ranked by **realizable, risk-adjusted profit for
this player** — `realizableProfit` penalised by low liquidity / stale trade age / one-sided or
absurd spreads, then filtered by the player's prefs (min profit, min ROI, min volume, risk
tolerance, budget, max-per-item). Budget, max-per-item and the GE limit feed the **score**, not just
a filter — so a thin item with a huge per-unit spread but a tiny 4 h limit ranks below a liquid item
that actually returns GP at the player's budget. Explicitly **not** a raw-spread sort.

**Live-phase signals (Phase 1):** net margin after tax, ROI, realizable profit, volume/liquidity,
short-horizon momentum, per-item on-demand chart. **History-phase signals (Phases 4–5, gated on
recorded data):** volume surge vs the item's own baseline, price recovery after a drop, multi-day
trend, paper-trade validation — enabled by the optional `history` argument, so they are additive.

Every opportunity must populate `reasons[]`, `caveats[]` and `freshness`. A standing caveat always
notes that prices are last-traded estimates, that fill is not guaranteed, and that the 4 h buy limit
and a closing spread can erase the margin.

### 5.4 Premium gating and ironman handling

Premium is a single binary unlock, authoritative in the main process (`src/main/licensing.js`;
`isUnlocked()`). Enforcement mirrors Upgrades: the engine returns `{ locked: true }` **before
building any market data** when `!isUnlocked()` (`src/main/engines.js:1402-1407` pattern), and the
view renders `unlockNudge('GE Trading Assistant')` (`src/renderer/components/unlockNudge.js:10`,
reusing the Gumroad `BUY_URL`). Null licensing on smoke/dev runs defaults to unlocked, per the
existing convention.

**Ironman (review finding 3):** the owner chose "no nav entry on ironman accounts." Today nav is
built from a static `VIEWS`/`NAV_GROUPS` list (`src/renderer/frame.js:134-141,187-200`) with no
per-account conditioning, so hiding the entry means the nav builder must see the **active account's
mode** and drop `ge-trading` for ironman, recomputing on account switch — minor new account-reactive
nav plumbing. As a backstop, `engines.geTrading` also returns a hidden/locked marker for ironman, so
no market data flows even if the entry were shown.

### 5.5 Preferences and per-account state

- **Global trading preferences** (budget, min profit, min ROI, min volume, max per item, style, risk
  tolerance) go in `src/main/settings.js` (`DEFAULT_SETTINGS` 11-43, `validators` 197-220, `KEEP`
  129-137 for any list/map), mirroring the Wilderness-risk bundle, with allowed buckets/enums in a
  new `src/shared/trading/prefs.js` (modelled on `src/shared/setup/risk.js`). The generic
  `settings.set` bridge means no new IPC/preload is needed.
- **Per-account trading state (review finding 4):** a single `manual.trading` namespace on the
  account (`src/shared/account.js:105-122`) holding two collections from day one:
  - `watchlist` (V1): entries `{ id, addedAt, note?, targetBuy?, targetSell? }`.
  - `trades` (Phase 5, empty in V1): paper-trade records `{ id, buy, sell, qty, openedAt, closedAt?, … }`.
  One pure, capped model (`src/shared/trading/model.js`: `emptyTrading`/`cleanTrading`/`mergeTrading`,
  caps per collection) mirrors `src/shared/playstyle/model.js:32-180`. Dedicated atomic setters in
  `src/main/sync/accountStore.js` (mirror `storePlaystyle` + per-slice setters, `307-390`, exported
  `471-474`); a `cleanManual` entry (`71-98`); a `delete clean.trading` in `setManual` (`287-305`);
  an **absorb merge rule** (`135-157`) that idempotently unions both collections (watchlist by `id`,
  trades by a stable key) so neither is lost on an rsn→hash fold; guarded IPC handlers
  (`src/main/ipc.js`); a preload `trading{}` block. **Critical:** add `trading` to the `dataManual()`
  cache-key exclusion (`src/main/engines.js:263`, beside `playstyle`) so writing a watchlist/trade
  never busts the boss/setup build caches. Designing both collections now is what makes Phase 5
  additive rather than a store-slice rewrite.

### 5.6 UI

New view module `src/renderer/views/geTrading.js` (`id: 'ge-trading'`, `title: 'GE Trading'`,
`reloadOn: ['data-status']`), registered in `src/renderer/views/index.js:3-16`, added to a nav group
with an SVG icon in `src/renderer/frame.js` (`NAV_GROUPS` ~137, `ICON_PATHS` 150-170; update the nav
slider rules/comment in `theme.css:217-262` for the extra entry; the nav builder also learns account
mode to drop the entry for ironman, §5.4). Built from existing primitives: `.stack`/`.card`,
`.stats-grid`/`.stat-box` KPI header, `.data-table` with `.num` tabular-nums GP columns, `.badge-*`
signal labels, the sort-select + checkbox-filter pattern from Upgrades
(`upgrades.js:116-156,277-284,421-432`), `freshnessChip`/`staleChip`
(`src/renderer/components/freshnessChip.js:18-61`) showing **data trade age** at the top, and
`formatGp`/`formatNumber` (`src/shared/format.js:29-52`). The per-item detail shows the on-demand
`/timeseries` chart as a pre-shaped series in the view model (keeps the "no raw prices over IPC"
invariant). A new IPC channel + handler (`activeId()` → `engines.geTrading(id)`) + preload method
feeds the view; raw prices never cross the bridge.

## 6. Local historical data model (designed; shipped inert until section 8 clears)

- **Where:** local only, under Electron `userData` in its own cache dir (e.g. `ge-history/`),
  main-process only, reusing the atomic-write helpers (`src/main/cache.js`, `src/main/jsonFile.js`).
  It is **market-wide, not per-account**, so it does not live in `manual` or settings. A central
  server is explicitly rejected (owner preference; also redistribution licensing + infra cost).
- **What:** hourly snapshots of a **curated set** of liquid/relevant items (e.g. top-N by volume
  plus the player's watchlist), **not** all ~4,600 items. One `/1h` request already returns every
  item, so recording costs **one request per hour** regardless; the curated set bounds only what is
  *persisted*.
- **Schema (shape):** append-only time-ordered records `{ t, source: '1h', items: { [id]:
  { avgHigh, avgLow, volHigh, volLow } } }`, designed so both historical analysis and future
  paper-trading read the same series without restructuring.
- **Retention / freshness (explicit):** a rolling window with downsampling to bound size — e.g. keep
  1 h granularity for 7 days, 6 h to 30 days, 24 h beyond, dropping past a cap (e.g. 90 days). Exact
  windows are a builder detail within these bounds.
- **Collection frequency:** one `/1h` fetch per hour while the app runs; no backfill of all items;
  optional bounded on-demand backfill of a newly watched item via `/timeseries`.
- **Feature flag:** `recordingEnabled = false` by default. With it off, the module writes nothing —
  the code ships in Phase 2 but is inert until Phase 3 (see §8 for the flip criterion).

## 7. Trading accuracy requirements (owner, mandatory)

- Distinguish last-traded vs aggregated vs executable-order prices everywhere (§5.2).
- Never treat `high − low` as achievable profit — always net of tax and framed as an estimate.
- Every opportunity includes GE tax, liquidity, recent price movement, order-fill uncertainty, and a
  realistic risk warning, and reflects the player's budget and the 4 h GE limit.
- Every opportunity explains why it was flagged and what could invalidate the signal.
- Historical observations stay separate from prediction; no claim a strategy "is profitable" without
  recorded evidence, and even then framed as past behaviour, not a forecast.

## 8. Licensing dependency and open questions

**This gates the build.** Researched 2026-12-24 from three authoritative sources: the prices API
documentation (`RuneScape:Real-time_Prices`), the Weird Gloop Licensing page, and the Weird Gloop
Terms of Use (updated 2025-01-31). The drafted enquiry is in
`2026-12-24-weirdgloop-licensing-enquiry.md`.

**API usage (well-supported).** The API is openly offered for "interesting projects and
community-facing tools." It asks only for a **descriptive User-Agent** (GearScape already sends one;
default `curl`/`python-requests` UAs are blocked) and states *"We do not explicitly ratelimit any of
the endpoints,"* reserving the right to throttle usage that "threatens the stability of the entire
API." For `/latest`, fetch the whole list, never per-id.

**Open questions (unresolved — the subject of the enquiry).**
- **Commercial display.** This feature lives in a **paid** tier. Whether displaying the live GE data
  in a commercial application is clear under the data licence is **not established** — so, per the
  owner's directive, this proposal does **not** claim Phase 1 is free of additional licensing
  exposure. GearScape already displays live prices elsewhere, but that practice's standing for a
  dedicated commercial trading feature is part of what the enquiry asks.
- **Data vs prose.** The prices API page does not state a licence for the price data. The Weird Gloop
  Licensing page licenses **wiki text and media only** (CC BY-NC-SA 3.0) and is **silent on the
  prices API, GE data, and databases.** The Terms of Use never name the API or data; they prohibit
  *"using our Sites in an automated fashion without prior consent"* and stressing infrastructure. So
  whether the **NonCommercial** clause reaches the price *data*, and whether **storing** historical
  observations locally in a **paid** app is permitted, are undocumented. Facts may not be
  copyrightable, but EU/Norway sui-generis database rights could attach to systematic local storage
  of a substantial part — not a question to answer by assumption. **Local storage is not assumed to
  sidestep the licence.**

**Phase-3 clearance criterion (review finding 5).** `recordingEnabled` is flipped to `true` only
when **all** hold: (a) an **explicit affirmative** from Weird Gloop (a reply, or a published term)
that local storage of historical observations and derived analytics in a commercial app is
permitted; (b) any **attribution / retention / redistribution** terms they state are captured and
implemented; (c) the **owner** makes the final call to flip it. **Silence, ambiguity, or no response
is not clearance** — the recorder stays inert indefinitely in that case. Claude does not flip it
autonomously.

Regardless of the answer, GE Trading will carry a visible "prices from the OSRS Wiki real-time API
(partnered with Jagex)" credit as good practice.

## 9. Performance and API usage

- **No new fetcher.** `/5m` and `/1h` are whole-list datasets in the existing registry; consumers
  call `datasets.get()`, which de-dupes. `/timeseries` is on-demand per inspected item through the
  shared `maxConcurrent=2` limiter, LRU-cached.
- **Cadence:** `/latest` ~5 min (unchanged), `/5m` ~5 min, `/1h` ~1 h, demand-driven while a price
  view is active. Recording (when enabled) is **one `/1h` request per hour**.
- **Freshness honesty:** every view surfaces the data's **trade age** (not fetch age) via
  `freshnessChip`; signals recompute on `data-status`; a stale trade is shown as stale.
- **Courtesy:** keep the descriptive UA; consider adding a project contact (Discord/handle, not the
  owner's personal email). Stay well under any plausible throttle.

## 10. Technical risks

| # | Risk | Severity | Mitigation |
|---|------|----------|------------|
| R1 | Licensing of commercial display + stored data unresolved | High | Build gated on the §8 enquiry; recording inert until the §8 clearance criterion is met; Phase 1 not asserted exposure-free. |
| R2 | `/timeseries` request explosion | High | Strictly on-demand per inspected item, LRU-cached, shared `maxConcurrent=2` limiter; never eager/bulk/per-row. |
| R3 | Over-promising / dishonest signals | High | Mandatory `reasons[]`+`caveats[]`+`freshness`+price-type labels; realizable risk-adjusted ranking; never `high−low` as profit. |
| R4 | Stale **trade** behind a fresh fetch looks live | High | Price shape carries per-side trade timestamps + window times; freshness/liquidity/confidence read trade age, not fetch time; stale trades flagged. |
| R5 | GE tax rules drift / incomplete exempt list | Medium | Single `src/shared/ge.js` with dated-source constants + boundary tests; "additional early-game items" a stated assumption to confirm. |
| R6 | Local history storage growth | Medium | Curated item set + retention/downsampling + model caps; bounded on disk. |
| R7 | Nav active-indicator slider headroom + account-reactive nav | Low | Update `theme.css:217-262`; keep the ironman-hide path simple and covered by a smoke test. |
| R8 | API throttling / UA courtesy | Low | Keep descriptive UA; ≤1 `/1h` fetch/hour for recording; whole-list only. |
| R9 | Executable-order vs traded-price confusion | Low | Explicit labels + standing caveat; state that no order-book data exists. |

## 11. Phased plan (each phase independently shippable + testable; all gated by §14)

- **Phase 1 — Live-margin dashboard (the product).** Add `prices-5m`/`prices-1h` datasets + parsers;
  extend the price shape with per-side trade timestamps; `src/shared/ge.js` tax;
  `src/shared/trading/signals.js` live signals with realizable risk-adjusted ranking;
  `engines.geTrading` (premium-gated, ironman-hidden); new view + account-aware nav + icon + styles;
  on-demand `/timeseries` per-item chart; global prefs bundle; per-account watchlist
  (`manual.trading.watchlist`); trade-age freshness + honesty copy. No recording.
- **Phase 2 — History architecture shipped inert + licensing enquiry.** The recorder module, schema,
  retention, and curated-set selection, all behind `recordingEnabled=false` (writes nothing). Send
  the §8 enquiry. Deliverable: code present and dormant; enquiry sent.
- **Phase 3 — Enable recording (only after the §8 clearance criterion is met).** Flip the flag;
  begin hourly curated snapshots; optional bounded on-demand backfill of watched items.
- **Phase 4 — Advanced signals (as data accumulates).** Volume surge vs baseline, price recovery,
  multi-day trend ranking — each gated on sufficient recorded history and honest about data span.
- **Phase 5 — Paper-trading / opportunity tracking.** `manual.trading.trades` logged, later compared
  against recorded market movement; "estimated vs actual," never a profitability claim.

## 12. Testing and validation strategy

- **Unit (pure modules):** GE tax boundaries (<50, exactly 50, cap at a high price, exempt items,
  round-down); parsers for `/5m`/`/1h`/`/timeseries` incl. thin-answer guard **and retained
  timestamps**; the signal builder against fixtures → expected opportunities, asserting every one has
  `reasons`/`caveats`/`freshness`, that profit is net-of-tax (never `high−low`), and that ranking
  reflects budget/limit (a huge-spread, tiny-limit item ranks below a liquid realizable one); a
  stale-trade fixture is flagged stale despite a fresh fetch; prefs validation; the `manual.trading`
  model (watchlist + trades: clean/cap, `mergeTrading` idempotence for absorb); recorder (curated
  selection, retention downsample, and **flag-off writes nothing**).
- **Integration:** `engines.geTrading` returns `{locked:true}` when locked and a hidden marker for
  ironman; the nav entry is absent on an ironman account and present otherwise; renderer renders
  `unlockNudge` / connect / empty states; sort/filter reorders correctly.
- **Fences:** arch test (`src/shared/*` no renderer import); no-wiki-prose / no-`evidence/`-read
  stays green; LF on new files.
- **Performance assertions:** recorder does ≤1 request/hour; no eager/per-row `/timeseries`.
- Full suite must stay green (currently 8,697 tests) before each phase lands.

## 13. What's left to the builder

Within the decisions above, the builder settles: exact dashboard layout and copy wording (within the
honesty rules); the curated-item selection heuristic and N; the precise retention windows; the nav
icon path art and nav group placement; the exact preference buckets/enums; and the per-item chart
rendering (shaped series in the view model). None change the architecture.

## 14. Development boundary (approval gates)

**No implementation of any phase, Phase 1 included, begins until all of:**
1. This specification has passed independent review — **done** (§0).
2. ChatGPT has independently reviewed the specification (via the documentation-only PR).
3. The genuine product and **licensing** questions are resolved — including the **commercial-use /
   display** question in §8, not only the storage question.

The architecture decision is fixed: live dashboard first; historical recorder designed but inactive
until the §8 clearance criterion is met. Phases 3–5 additionally require that criterion.

---

### Appendix: decisions already made (owner, 2026-12-24)

1. Hybrid approach C: live dashboard first; history architecture designed from day one; persistent
   recording enabled only after the §8 licensing clearance criterion is met; advanced signals and
   paper-trading progressive as data accumulates.
2. Global trading preferences for V1 (not per-account).
3. GE Trading hidden (no nav entry) on ironman accounts.
4. Prefer local on-device storage over any central server.
5. Investigate the data-licensing/commercial-use question and prepare a specific enquiry (done, §8 +
   companion file); do not assume local storage avoids licensing; do not claim Phase 1 is free of
   additional licensing exposure until commercial use is clarified.
6. No coding until the §14 gates are met: independent review (done), ChatGPT review, and resolution
   of the product + licensing questions.
