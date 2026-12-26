# Gear Portfolio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Turn the Bank view into a portfolio: value, cost, price movement, use, and an assessment of what may be worth selling.

**Architecture:** Pure modules in `src/shared/portfolio/` do the arithmetic and the judging. The main process keeps two small files per account, watches the exporter snapshots it already reads, and puts the view together behind the same refusals as GE Trading. The renderer lays it out inside the existing Bank view.

**Tech Stack:** Electron, plain ES modules, vitest, webpack. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-26-gear-portfolio-design.md`

## Global Constraints

- `src/shared/**` imports only relative paths inside `src/shared/`. No clock, no randomness, no I/O: `now`, days and ids are arguments.
- `src/main/ipc.js` and what it imports: no Node built-ins, no electron. Only `src/main/index.js` imports electron.
- No market price is written to disk. `/1h?timestamp=` and `/timeseries` are asked with `noStore: true` and held in memory.
- The main process decides what is premium and what an ironman sees, before anything is worked out and again after each wait.
- Unknown is `null`, never 0.
- Errors and logs name no path and no account.
- The words "you do not own" / "you don't own" may stand in no file under `src/`.
- LF line ends. Comments and copy in the voice of the neighbouring files: short, plain, saying why.
- No test may call the readers of the licensed evidence (`test/build/ci-licensed-split.test.js`).
- Test first: each new test is seen to fail for the right reason before the code is written.

## Review Focus

1. A purchase recorded in My Trades and seen as an offer a few days later counts once.
2. An account RuneLite first gives by name only and later by hash keeps its purchases and its use.
3. A first run after the update, with no use recorded: nothing says "not used", nothing is offered for sale.
4. The licence lapses while the page is open: no premium field is sent any more, typed purchases stay.
5. The exporter's `grandExchange`, `combat` or `inventorySetups` is switched off or malformed: the rest works.

---

## Interfaces

### `src/shared/portfolio/days.js`
```js
isDay(value) → boolean                       // 'YYYY-MM-DD', a day that exists
dayOf(ms) → 'YYYY-MM-DD'                     // on the clock of this computer
timeOfDay(day, 'start'|'noon'|'end') → ms
addDays(day, n) → day
daysBetween(from, to) → whole days, negative when `to` is earlier
```

### `src/shared/portfolio/book.js`: what was bought and sold
```js
BOOK_VERSION = 1
BOOK_ERRORS = ['no-entry','bad-quantity','bad-price','bad-day','full']     class BookError { code }
Book  { entries: [Entry], offers: [Offer] }
Entry { id, side: 'buy'|'sell', itemId, quantity, price, day: 'YYYY-MM-DD'|null, tax: whole-sale tax (0 for a buy), recordedAt: ms }
Offer { id, slot, side, itemId, listed, total, done, spent, tax, at: ms first seen, lastAt: ms last grown, open: boolean, counted: 'auto'|'yes'|'no' }
emptyBook()
addEntry(book, { side, itemId, quantity, price, day }, { now, id }) → { book, entry }   // day after today or before 2013-02-22 → 'bad-day'
removeEntry(book, entryId) → { book }
countOffer(book, offerId, counted) → { book }
seeOffers(book, sighting, { gone, isGear, newId }) → { book, gone }
  // sighting { at, loggedIn, offers: [{ slot, side, itemId, listed, total, done, spent }] }; gone: Map(offer id → ms first seen missing)
  // the same book object when nothing changed
cleanBook(raw) → { book, dropped }           mergeBooks(own, other) → own itself when nothing is added
```

### `src/shared/portfolio/cost.js`
```js
positionOf({ entries, offers, trades, owned }) → {
  known, cost, average: number|null, missing,        // of what is owned now
  realized: gp|null, soldUnknown,                     // null when nothing was sold at a known cost
  firstBought: 'YYYY-MM-DD'|null, lastBought: day|null, undated: boolean,
  sources: ['typed'|'trade'|'offer'],                 // those that count
  history: [{ kind: 'typed'|'trade'|'offer', id, tradeId, side, itemId, quantity, price, total, tax, day: day|null, at: ms|null,
              counts: quantity that counts as its own, same: 'typed'|'trade'|null, counted: 'auto'|'yes'|'no'|null }] }   // newest first, undated last
// every argument holds the records of one family alone; trades: ledger trades, [] where they may not be used
```

### `src/shared/portfolio/use.js`
```js
USE_VERSION = 1     KEPT_DAYS = 400
Use { days: [day], bankDays: [day], items: { [id]: { first: day, worn: [day], fight: [day], carried: [day] } }, told: { [key]: day } }
emptyUse()
observe(use, { day, loggedIn, worn: [id]|null, carried: [id]|null, fighting, stored: [id]|null, bankDay: day|null }, { isGear }) → use   // same object when nothing is new
useOf(use, ids, { today, idleDays, wornNow }) → { state: 'worn'|'often'|'recent'|'idle'|'unknown', lastWorn: day|null, lastFight: day|null,
  wornDays, fightDays, watchedDays, windowWatched, first: day|null, sinceStart: boolean, bankReads }
watchOf(use, { today, idleDays }) → { since: day|null, days, windowWatched, enough: boolean }
cleanUse(raw) → { use, dropped }     mergeUse(own, other)     markTold(use, keys, day) → use
```

### `src/shared/portfolio/trend.js`
```js
FLAT = 0.01
changeOf(before, after) → { gp, share, tone: 'up'|'down'|'flat' } | null
combineHours([{ [id]: averaged }]) → { [id]: { high, low } }        // volume-weighted
priceNear(points, day, { within = 2 }) → gp|null                    // from a /timeseries answer
lookbackFor(day|null, today) → '30d'|'6m'|'1y'
```

### `src/shared/portfolio/settings.js`
```js
PORTFOLIO_DEFAULTS, IDLE_DAYS = [14,30,60,90], isPortfolioSettings, keepPortfolioSettings, readPortfolioSettings(settings)
```

### `src/shared/portfolio/advice.js`
```js
adviseOn({ value, price, qty, stack, use, boughtDaysAgo, inTrade, needs: [{ name, wanted: 'focus'|'doing'|'planned'|'favourite'|null }]|null,
           saved: [setup name], sale: { net, buyBack, loss }|null, sellAgeMs, bankAgeMs, change, monthChange }, settings)
  → null | { state: 'trade'|'keep'|'review'|'sell'|'unknown', line, reasons: [{ good: true|false|null, text }], missing: [text] }
```

### `src/shared/portfolio/alerts.js`
```js
worthTelling(items, settings, told, today) → [{ key, name, kind: 'fall'|'rise'|'idle', gp, share, value }]
alertText(found) → { title, body }           toldKey({ kind, key })
```

### `src/shared/portfolio/needs.js`
```js
wornAt(ctx, places, yieldImpl) → Promise<Map(owned id → [{ activityId, name }])>
```

### `src/main/accountFiles.js`
```js
class AccountFileError { code }
createAccountFiles({ dir, what, version, empty, clean, merge, pack, isWhole, now, newId }) → { get(account), change(account, fn) }
// change: fn(value, { now, newId }) → { value, ...rest }
```
`createTrades` keeps its present signature, answers and tests.

### `src/main/portfolio/`
```js
files.js  createPortfolioFiles({ dir: userData, now, newId }) → { book: { get, change }, use: { get, change } }
watch.js  createGearWatch({ files, isGear: async () => ((id) => boolean) | null, isOn: () => boolean }) → { seen(account, snapshot) → Promise, setupsOf(accountId) → [{ name, ids }] }
past.js   createPastPrices({ http, now, days = 30 }) → { get() → Promise<{ at, prices }>, held() }
desk.js   createPortfolioDesk({...}) → { view, item, record, remove, count, notable, told }
alerts.js createPortfolioAlerts({ settings, activeId, look, told, notify, now, … }) → { start, stop }
```

### Exporter snapshot
`parseExporterSnapshot` adds `live: { offers: [...]|null, fighting: boolean|null, setups: [{ name, ids }]|null }`, each null where the block is absent, not loaded or malformed. `createSync` takes `onSnapshot(account, snapshot)`, called after the store took the snapshot; what it throws or rejects with never reaches the cycle.

### Channels
`portfolio.get()`, `portfolio.item({ key })`, `portfolio.record({ accountId, side, itemId, quantity, price, day })`, `portfolio.remove({ accountId, entryId })`, `portfolio.count({ accountId, offerId, counted })`. Events `portfolio-checked` `{ accountId }`, `portfolio-open` `{}`.

### PortfolioView
```js
null | { accountId, today, bank: BankView, ironman, premium, watching, settings,
  items: { [family key]: { itemId, value, high: boolean, cost: { known, missing, total, average, sources }|null, bought: change|null, month: change|null,
                           shown: { basis: 'bought'|'month', ...change }|null, use, advice: { state, line }|null } },
  totals: { cost, costItems, boughtGp, boughtShare, realized, worn, idle: number|null, unpricedCost, high },
  look: [key], watch: watchOf(), month: 'ready'|'waiting'|'failed'|'off', bankAgeMs, unread: ['book'|'use'|'trades'] }
```
`item` answers `{ accountId, key, …the item above, name, qty, image, locations, pricedAs, sale, history, advice with reasons, needs, saved, chart: { itemId, lookback, bought: [{ price, day }], average } }`.

---

## Tasks

Wave 1 holds tasks with no file in common. Each ends with its own tests green.

### Task 1: Money
**Files:** create `src/shared/portfolio/{days,book,cost}.js`, tests under `test/shared/portfolio/`; modify `src/shared/trading/ledger.js` (export `shareOf`).
**Must be tested:** hand-worked averages over several buys; partial sale; sale beyond the pool; last item takes the rounding; undated first; same-day buy and sale; known 1 of 2; owned fewer than bought; ammunition; a trade with `kept`, one still open, one with a partial sale; every matching rule at both edges of its window; two offers against one fill and one offer against two fills; `counted` yes and no; offer growing, relisted, replaced, emptied for a moment, emptied for good, logged out, not gear; damaged and foreign records; merging twice.

### Task 2: Use
**Files:** create `src/shared/portfolio/use.js`; test. Consumes `days.js` (written first by this wave's Task 1; agree on the signatures above).
**Must be tested:** each state at both sides of each limit; few watched days give `unknown`; watching began yesterday; a snapshot of yesterday read today; family of ids; 400 days; union on merge; same object when nothing is new.

### Task 3: Judging
**Files:** create `src/shared/portfolio/{trend,settings,advice,alerts}.js`; tests.
**Must be tested:** one case for each row of the spec's table and each clause in it; a fall alone never gives `sell`, over a sweep of falls; no answer without a price or under `minValue`; texts name what was not checked; alerts off, thresholds both needed, not repeated within 30 days, one text for several.

### Task 4: Files
**Files:** create `src/main/accountFiles.js`, `src/main/portfolio/files.js`; modify `src/main/trades.js`; tests.
**Must be tested:** `test/main/trades.test.js` unchanged and green; the same safeguards for both new files; the folders do not share a name with a trades or accounts file.

### Task 5: Snapshots
**Files:** modify `src/main/sync/exporter.js`, `src/main/sync/index.js`; create `src/main/portfolio/watch.js`; tests.
**Must be tested:** each block present, absent, switched off, malformed; hidden account; a listener that throws; an account absorbed into another; recording turned off; equipment data not there yet.

### Task 6: Past prices
**Files:** create `src/main/portfolio/past.js`; modify `src/main/smoke.js` (`smokeAnswerFile`); tests.
**Must be tested:** three aligned hours, `noStore`, one failed hour, all failed, kept 12 hours, two callers share one fetch, nothing asked by `held()`.

### Task 7: Needs
**Files:** create `src/shared/portfolio/needs.js`; modify `src/shared/upgrades/upgrades.js` (export `tablesOf`), `src/shared/items/owned.js` (families gain `priceId` and `counts`); tests.

### Task 8: Chart
**Files:** modify `src/renderer/components/priceChart.js`, `src/renderer/styles/ge-trading.css`; tests. `priceChart(series, now, { average, bought } = {})`; without the third argument the output is byte for byte what it was.

### Task 9: Desk (after wave 1)
**Files:** create `src/main/portfolio/desk.js`; modify `src/main/engines.js`, `src/main/settings.js`; tests in the style of `test/main/trading/desk.test.js`.
**Must be tested:** free, premium, ironman, unknown mode; refused before and after a wait; no premium field sent while locked; account switched during a wait; unreadable file said and the rest shown; totals by hand.

### Task 10: Wiring (after 9)
**Files:** `src/main/ipc.js`, `src/preload.js`, `src/main/index.js`, `src/main/portfolio/alerts.js`, `src/renderer/index.js`; tests and pins.

### Task 11: Page (after 10)
**Files:** `src/renderer/views/bank.js`, `src/renderer/components/portfolio/*`, `src/renderer/styles/portfolio.css`; tests, samples and states.

### Task 12: Whole app (after 11)
**Files:** `scripts/smoke-profile.mjs`, `src/main/smoke.js`, `scripts/update-check.mjs`, `scripts/update-check/profile.mjs`, `test/main/data-preservation.test.js`, README, help, `releases.json`, version.
