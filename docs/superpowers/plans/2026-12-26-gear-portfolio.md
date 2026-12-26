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
3. A first run after the update, with no use recorded: nothing says "not used", nothing is offered for sale, nothing is up for review because of use.
4. The licence lapses while the page is open: no premium field is sent any more, typed purchases stay.
5. The exporter's `grandExchange`, `combat` or `inventorySetups` is switched off or malformed: the rest works.

---

## Interfaces

### `src/shared/portfolio/days.js` (done)
```js
isDay(value) → boolean     dayOf(ms) → day|null     timeOfDay(day, 'start'|'noon'|'end') → ms|null
addDays(day, n) → day      daysBetween(from, to) → whole days, negative when `to` is earlier
// Days sort as text. In loops over many days compare text with one cutoff day; daysBetween is for single answers.
```

### `src/shared/portfolio/book.js`: what was bought and sold
```js
BOOK_VERSION = 1     BOOK_LIMITS     BOOK_ERRORS = ['no-entry','no-item','bad-quantity','bad-price','bad-day','full']     class BookError { code }
Book  { entries: [Entry], offers: [Offer], marks: { [itemId]: { keep: boolean, cost: 'drop'|'forgotten'|null } } }
Entry { id, side: 'buy'|'sell', itemId, quantity, price, day: day|null, tax: of the whole sale (0 for a buy), recordedAt: ms, counted }
Offer { id, slot, side, itemId, listed, total, done, spent, tax, state: 'running'|'finished'|'cancelled',
        at: ms first seen, lastAt: ms last grown, begun: boolean, inSlot: boolean, counted }        // counted: 'auto'|'yes'|'no'
emptyBook()
addEntry(book, { side, itemId, quantity, price, day }, { now, id }) → { book, entry }   // a day after today or before 2013-02-22 is 'bad-day'; null is allowed
removeEntry(book, id) → { book }
setCounted(book, id, counted) → { book }         // of an entry or an offer; unknown id: 'no-entry'
setMark(book, itemId, { keep, cost }) → { book } // only the fields given change; a mark with nothing in it goes
seeOffers(book, { at, offers }, { settled, isGear, newId }) → book     // the same object when nothing changed
  // offers: [{ slot, side, itemId, listed, total, done, spent, state }], all filled slots of one snapshot
cleanBook(raw) → { book, dropped }     mergeBooks(own, other) → own itself when nothing is added; safe to do twice
```

### `src/shared/portfolio/save.js`: whose save a snapshot shows
```js
sameSave(known, { xp, world, day }, last) → { own: boolean, known }
// known: { xp, day, other: xp|null, otherDay }|null, kept in the use file; the same object when nothing changed.
// last: { world, own }|null, the answer for the snapshot before in this run.
```
Superseded by "Changed after the first review" below.

### `src/shared/portfolio/cost.js`
```js
positionOf({ entries, offers, trades, owned }) → {
  known, cost: gp|null, average: number|null, missing, unaccounted,   // known + missing = owned; unaccounted = pool - owned, at least 0
  realized: gp|null, soldUnknown,                                      // null when nothing was sold at a known cost; units sold at an unknown one
  firstBought: day|null, lastBought: day|null, undated: boolean,       // of the buys that count
  sources: ['typed'|'trade'|'offer'],
  history: [{ kind: 'typed'|'trade'|'offer', id, tradeId: id|null, side, itemId, quantity, price: number, total, tax,
              day: day|null, at: ms|null, counts: how many of it count as its own, same: 'typed'|'trade'|null,
              near: boolean, counted: 'auto'|'yes'|'no'|null }] }      // newest first, undated last
// Every argument holds the records of one family alone. trades: ledger trades (shared/trading/ledger.js), [] where they may not be used.
```

### `src/shared/portfolio/use.js`
```js
USE_VERSION = 1     KEPT_DAYS = 400
Use { days: [day], fights: [day], bankDays: [day], items: { [id]: { first: day, worn: [day], fight: [day], carried: [day] } },
      told: { [key]: day }, save: known of save.js|null }
emptyUse()
observe(use, { day, worn: [id]|null, carried: [id]|null, fighting: boolean|null, held: [id], bankDay: day|null }, { isGear }) → use
  // worn and carried: null unless read live. Complete with all three. held: every id in any container, for `first`.
  // The same object when nothing is new: it is called every few seconds.
useOf(use, ids, { today, idleDays, watching, wornOn: day|null }) → { state: 'worn'|'often'|'recent'|'idle'|'unknown', first: day|null,
  lastWorn: day|null, lastFight: day|null, wornDays, fightDays, watchedDays, foughtDays, windowWatched, thin: boolean, seenBefore: boolean, bankReads }
  // wornOn: the day of the last worn reading where it holds one of the ids. fightDays, lastFight: worn or carried in a fight.
  // watchedDays, foughtDays, bankReads: of the account since the item's `first`. windowWatched: within idleDays.
  // thin: windowWatched under half of idleDays. seenBefore: some day worn or in a fight is recorded.
watchOf(use, { today, idleDays, watching }) → { state: 'off'|'never'|'started'|'stopped'|'ready', since: day|null, last: day|null, days, fights, readyOn: day|null }
  // stopped: nothing for over 7 days. started: under idleDays since `since`.
cleanUse(raw) → { use, dropped }     mergeUse(own, other) → own itself when nothing is added
markTold(use, keys, day) → use       setSave(use, known) → use, the same object when nothing changed
```

### `src/shared/portfolio/trend.js`
```js
FLAT = 0.01
changeOf(before, after) → { gp, share, tone: 'up'|'down'|'flat' }|null        // null unless both are known and before > 0
combineHours([{ [id]: averaged }]) → { [id]: { high, low } }                  // volume-weighted per side; averaged as parse1h gives it
priceNear(points, day, { within = 2 } = {}) → gp|null                         // the middle price of the points nearest that day
lookbackFor(day|null, today) → '30d'|'6m'|'1y'                                // names of shared/trading/series.js or its like: read them there
saleOf(price, { itemId, now }) → { net, tax, sell, buyBack, loss: share, ageMs }|null    // of ONE item; price: { high, low, highTime, lowTime } of /latest
```

### `src/shared/portfolio/settings.js`
```js
PORTFOLIO_DEFAULTS, IDLE_DAYS = [14,30,60,90], isPortfolioSettings(value), keepPortfolioSettings(value), readPortfolioSettings(settings)   // like shared/trading/alerts.js
```

### `src/shared/portfolio/scope.js`
```js
isSpent(row) → boolean                                   // ammunition, thrown weapons, chinchompas; not a blowpipe
blindTo(row, { wilderness: Set(lower-case name), skilling: Set }) → 'wilderness'|'skilling'|'collectible'|'plain'|null
```

### `src/shared/portfolio/advice.js`
```js
adviseOn({ name, price, qty, spent: boolean, blind, mark: { keep, cost }|null, use: of useOf, boughtDaysAgo: number|null, inTrade: boolean|null,
           needs: [{ name, how: 'worn'|'brought', wanted: 'focus'|'doing'|'planned'|'favourite'|null }]|null, unchecked: [boss name],
           saved: [setup name]|null, sale: of saleOf|null, bankAgeMs: number|null, bought: change|null, month: change|null, today }, settings)
  → null | { state: 'trade'|'keep'|'review'|'sell'|'unknown', about: how many copies it speaks of, line, reasons: [{ good: true|false|null, text }], missing: [text] }
```

### `src/shared/portfolio/alerts.js`
```js
worthTelling([{ key, name, value, use, month: change|null, monthGp: of all copies|null, blind, spent, keep }], settings, told, today)
  → [{ key, name, kind: 'fall'|'rise'|'idle', gp, share, value }]             toldKey({ kind, key })
alertText(found) → { title, body }
```

### `src/shared/portfolio/needs.js`
```js
neededAt(ctx, places, yieldImpl) → Promise<Map(owned id → [{ activityId, name, members: [activityId], slayer: boolean, how: 'worn'|'brought' }])>
// The tables of a place are those of buildUpgrades (tablesOf); worn slots' pick.ownedId and special[].ownedId; each place once per id.
```
`buildOwnedPool` families gain `priceId: id|null` (the id whose price stands) and `counts: { [location]: quantity }`.

### `src/main/accountFiles.js` (done), `src/main/portfolio/files.js`
```js
createPortfolioFiles({ dir: userData, now, newId }) → { book: { get, change }, use: { get, change } }
// book.change(account, fn): fn(book, { now, newId }) → { book, ...rest }. use.change: fn(use, …) → { use, ...rest }.
// A fn that gives no content back is a TypeError and nothing is written.
```

### `src/main/portfolio/`
```js
watch.js  createGearWatch({ files, isGear: async () => ((id) => boolean)|null, isOn: () => boolean, now }) → { seen(account, snapshot, sections) → Promise, setupsOf(accountId) → [{ name, ids }]|null }
past.js   createPastPrices({ http, now, days = 30 }) → { ask() → Promise, held() → { at, prices }|null, state() → 'ready'|'waiting'|'failed' }
          // ask(): fetches unless held for under 12 hours or in the pause after a failure (10 minutes, doubling up to 2 hours). One fetch for all callers.
desk.js   createPortfolioDesk({...}) → { view, item, record, remove, count, mark, notable(accountId) → [item of worthTelling]|null, told(accountId, keys) → Promise }
alerts.js createPortfolioAlerts({ settings, activeId, desk, notify, now, setIntervalImpl, clearIntervalImpl }) → { start, stop }
```
Engines export `isGear()` for the watch. Past hours in a smoke run are answered from `answers/1h-past.json`.

### Exporter snapshot
`parseExporterSnapshot` adds `live: { xp: total or null, world: number|null, offers: [...]|null, fighting: boolean|null, worn: [id]|null,
carried: [id]|null, setups: [{ name, ids }]|null }`. Each is null where the block is absent, not loaded or malformed; `worn` and `carried` also where the container is
the plugin's older copy (its own time over a minute before the snapshot's). `fighting`: in combat with a target that is a player or has `healthPresent`.
`createSync` takes `onSnapshot(account, snapshot)`, called after the store took a logged-in snapshot; what it throws or rejects with never reaches the cycle.

### Channels
`portfolio.get()`, `item({ key })`, `record({ accountId, side, itemId, quantity, price, day })`, `remove({ accountId, id })`,
`count({ accountId, id, counted })`, `mark({ accountId, itemId, keep, cost })`. A change answers `null` (another account is open), `{ ironman: true }`,
`{ error: code }` or `{ ok: true }`. Events: `portfolio-checked` `{ accountId }` when past prices or needs arrived or failed, once a try;
`portfolio-open` `{}`.

### PortfolioView
```js
null | { accountId, today, bank: BankView, ironman, premium, settings, watch: of watchOf, hasWorn: boolean,
  items: { [family key]: { itemId, value: gp|null, high: boolean|null, spent, use, mark,
                           cost: { known, missing, unaccounted, total, average, sources, inTrades: boolean }|null, bought: change|null,
                           month: change|null, advice: { state, about, line }|null } },
  totals: { value, paid: gp|null, paidItems, worth: today's value of what has a known cost, change|null, realized: gp|null,
            worn: number|null, idle: number|null, missing: number|null, high: number|null },
  look: [{ key, why }], past: [{ key, itemId, name, image, realized, soldUnknown }],
  month: 'ready'|'waiting'|'failed'|'off', needs: 'ready'|'waiting'|'failed'|'off', bankAgeMs, unread: ['book'|'use'|'trades'] }
```
`item` answers `{ accountId, key, name, slot, image, qty, locations, counts, price, …the fields above, advice with reasons and missing, needs, saved, sale, history,
chart: { itemId, lookback }|null }`, also for the keys of `past` with `qty: 0`.

---

## Changed after the first review (these win over the interfaces above)

**`save.js`** `sameSave(known, { xp, world, day, least }, last)`; `known` is `{ xp, day, other, otherDay }`; `least`: the total of the hiscores, null when not
known. In order:
1. `xp` null → own, nothing learned.
2. `xp` under `least` → another save.
3. No `known`, or `known.day` 60 days ago or more → own.
4. Same world as `last` → as `last`, unless `last` was own and `xp` is under `known.xp` and `least` is null.
5. The own line: of `known.xp` and `least` those at most `xp`, the nearer one. None → another save.
6. `other` seen within 60 days, at most `xp` and nearer than the own line → another save.
7. A rise over 50M x (days since `known.day` + 1) from the own line → another save. Else own.

Own sets `xp` and `day` (also downwards: a wrong answer heals as soon as the hiscores tell), another save sets `other` and `otherDay`.
`createSync` calls `onSnapshot(account, snapshot, { leastXp })`, the total of the last hiscores answer of this run for that account, else null.
The watch is `seen(account, snapshot, { leastXp })` and reads `account.sections`. It also has `leftOut(accountId) → ['inventory'|'equipment'|'combat']|null`, from the new
`live.leftOut`: the blocks the newest snapshot has no key for.

**`book.js`** `seeOffers(book, { at, offers }, { before, isGear, newId })`. `before`: the offers of the snapshot before in the same session (same world, at most 150 s
apart), null where there is none. An offer is `begun` when `before` shows its slot empty, or with the same offer and nothing done. A slot is emptied when it is
missing from `offers` and `before`, or when it is missing now while another slot is filled in both. Tax of a sale grows by each step seen.

**`cost.js`** `positionOf({ entries, offers, trades, owned, bankAt })`, with `onTheWay` in the answer: units of buy offers that stand in their slot or grew after `bankAt`
(null: not known, then only the first). Of a pool larger than `owned` they are left out first. Not begun: 14 days back. `counted: 'yes'` on a typed record ends its match with
My Trades alone. Fills of one trade that add up to a typed record match it.

**`use.js`** items gain `gone: day|null`: set by a complete reading on a day the bank was read, when the item is in no container; seen again → `first` anew. `carried` only
where `first` is an earlier day. `useOf` gains `lacks: null|'off'|'new'|'stopped'|'fights'|'spread'` (why it is `unknown`, the first that applies) and `windowFights`.

**`trend.js`** `moveOf(then, now) → change|null` compares two `{ high, low }` by the sides known in both; `priceNear` answers `{ high, low }|null`.

**`scope.js`** `blindTo(row, { skilling })`: the few Wilderness weapons are named in the module itself.

**`advice.js`** spare copies come up whenever the whole is worth `minValue`; `sell` never speaks of more than one copy.

## Changed after the second review (these win over all of the above)

**Whose save.** `known` gains `worlds`: at most 10 worlds where the other save was seen, forgotten 14 days after `otherDay`.
- `leastXp` is `undefined` while the hiscores are still to be asked in this run for the account in use, `null` when they gave nothing (not listed,
  failed) or are not asked for this account. While it is `undefined` and `known` is null the watch writes nothing at all.
- With `least` known, a total more than 20M above the higher of `least` and `known.xp` is another save, also for the first snapshot.
- A snapshot from one of `worlds` with at least the experience of `other` is of the other save, whatever is nearer.

**Offers.** `begun` needs a snapshot before that had a filled slot or itself followed another of the same session. A closed offer is opened again
only within 5 minutes of the moment it was closed.

**Cost.** `positionOf({ ..., heldSince })`: the first day the family was seen in a container, null when not known. Units on their way of an offer that began on
a later day are not among the known ones, also when the pool is not larger than `owned`.

**Use.** `gone` only by a bank the plugin gives as live.

**Needs.** The key counts every item the conditions of the setups ask about. While others are worked out the last ones are handed on with
`state: 'renewing'`: shown, but a gap in the assessment ("which bosses need it is being checked again"), nothing under "Worth a look" from the assessment, and
`portfolio-checked` once when it is over. After a failure they are `failed`.

**Desk.** Unread records (`book` null) are a gap in the assessment, and keep gear not seen in use out of "Worth a look" and the alerts. The alerts
do not ask for needs. `told`: the newer day of file and memory. `inTrades` only for trades that still hold something. `record` answers `no-data` while the
list of traded items is not there; a mark needs only gear that is known.

## Changed after the third review (these win over all of the above)

**Whose save.** `onSnapshot(account, snapshot, { hiscores })` and `seen(account, snapshot, { hiscores })` instead of `leastXp`: `{ xp, at }`, `at` the
time the answer came; `null` when they were asked and gave nothing (not listed, failed); `undefined` while this run has not asked them for that account.
- The lower limit (`least`) holds only for a snapshot with `timestamp >= at`. An older one may be the account just before its logout.
- The upper limit (20M above) holds only while the answer is at most 20 minutes older than the snapshot.
- With nothing known of the save yet: while `hiscores` is `undefined`, or the snapshot is from before `at` and below `xp`, nothing is remembered or written.
- The worlds rule is skipped when the total is at least 50 times nearer to the own line than to `other`. A refusal by the worlds rule alone
  changes nothing of `known`, so it can neither renew the 14 days nor move `other`.
- `worlds` is noted only where the hiscores rule the account out (as built; the plan's "every world" locked 6% of players out).
- The first answer comes at once: when the save of an account is not known in this run, stored hiscores that are under 15 minutes old do not hold the
  question back. Accounts that play right now (a live snapshot) and are not the one shown are asked too, once, until they answered.
- `createGearWatch` also has `isOther(accountId) → boolean`: the newest snapshot of this run was taken for another save.

**Cost.** A typed buy is stored with `ofOwned`: how many owned copies without a known price there were when it was typed, at most its quantity (the desk
works it out; `cleanBook` heals a record without it to 0). While `owned + onTheWay + sold > bought` over the records that count, the `ofOwned` units enter
the pool at `recordedAt`, else like the rest of the record. Which purchases are the newest still goes by their own day.

**Use.** `idle` needs `watchOf()` to be `ready`; until then the item is `unknown`, `lacks: 'new'`.

**Desk.** While the needs are being renewed, `get` and `item` wait for them up to 2 seconds before they answer `renewing`, and `portfolio-checked` follows only where
an answer lacked something. The view gains `watch.otherSave`, and for every item with a cost: `cost.onTheWay`, `cost.realized`, `cost.soldUnknown`. `sale` gains `gain`:
`{ gp, share }` of its `net` against the average paid, null where no price is known.

**Removing an account** keeps its purchases, trades and days of use on disk, and says so.

## Changed after the fourth review (these win over all of the above)

**Whose save.** `hiscores` is `{ xp, skills, at }` or `null`, never `undefined`: the sync holds the newest snapshot of an account back until the hiscores
were asked for it in this run, and hands it on then. `sameSave(known, { xp, skills, day, at, hiscores }, before)`: where the hiscores and the skills of the
snapshot are both there they decide alone; only without them it goes by `known`. The worlds (`worlds`) and the rise of 50M a day are gone.

**Since when.** What is said of gear not seen in use counts from `watchedFrom(use)`: the item was there and GearScape watched.

## Changed after the fifth review (these win over all of the above)

**Cost.** What was earned by selling never depends on how many are owned now. A typed buy is stored with `ownedThen` beside `ofOwned`: how many of the
family were there when it was typed, those on their way included (the desk works it out; `cleanBook` heals a record without it to 0). Its `ofOwned` units enter
the pool at `recordedAt` only where the records were short at that moment: `ownedThen` + what was sold until then > what was bought until then, over every
row that counts (typed, seen and the fills of My Trades, by their own time, as the records stand now). Else they enter by the day of the record. The present
`isShort`, which reads `owned`, goes. For fixed records `realized` and `soldUnknown` are the same whatever `owned` is.
- A sale goes on taking its share at the average of all that was bought until then, the ones that are gone included. Where `unaccounted > 0` and something
  was sold, the page says that beside "Earned by selling".

**Whose save.** `known` also holds `skills`: `{ [skill]: experience }` of the account's newest own snapshot, null where that had none. Without an answer of the
hiscores, a snapshot that has less in any skill than `known.skills` is of another save, before any other remembered rule. The file of the days of use holds
it with the rest of `save`.
- `createGearWatch` gains `claim(accountId) → Promise<boolean>`: the newest snapshot of this run is of the account's own save, because the player says so. What
  is known is set from it (what was thought before becomes `other`), `strangeAt` starts again, and the snapshot is gone through once more. It does nothing where the hiscores decided
  against the snapshot. `isOther(accountId) → false | 'told' | 'guessed'`: `told` where the hiscores decided, else `guessed`.
- The view: `watch.otherSave: false | 'told' | 'guessed'`. For `guessed` the notice has a button "This is my main save". Channel `gs:portfolio:own-save`, `{ accountId }`,
  through `forActive`; `portfolio.ownSave(payload)` in the preload; `desk.ownSave(accountId) → { ok: true } | { error: 'not-now' }`.

**Which accounts are asked for.** Beside the one on screen: every account with a live snapshot under 150 seconds old (`exporterFresh`), whether or not a window title
names it. Who is shown as logged in does not change.

**Use.** Each item gains `banked`: the first day of the unbroken run of bank readings that had it in the bank, null while the newest did not. `useOf` answers `bankedSince` and
`bankReads` (on how many days the bank was read since then) for the family: the earliest day of the versions that are in the bank now. The item page says "In your bank: on all 12
days it was read since 16 Nov".

**Alerts.** Valuable gear that is `idle` is told of whether or not it was ever seen in use. The rest stays: one notification a day with all of it, and the same thing
again after 30 days at the earliest. Where the same item fell and is idle, one line says both.

**Page.**
- The age of the prices stands wherever a figure comes from them: "Prices from 5 min ago" beside the age of the bank, and under "Worth now" on the item page, at all three levels.
  Over a day old it is marked as old, in the way of the bank. Nothing says "today's price".
- Figures worked out from market prices are called estimates where they stand: the worth, the change since bought, and "Since bought" on the item page.
- The notice on an old bank also stands on the item page, at all three levels.
- "Worth a look" has no number and gives the reason where nothing is found and it is not known what is used. "Price down/up since bought" has none without prices.
- "Since bought" says why it is empty: "You didn't buy it", "Needs a market price" or "Needs a purchase price".
- When an open item closes by itself (another account, or it left), the list starts at its top.

**As built, where it is not as written above.**
- Whose save: 60 days without a sign of the account come before the rule of the skills. Otherwise an account that was once taken for a League it never passes in
  one skill would be kept out for good. A snapshot with as much or more in every remembered skill is the account's, before the totals are asked.
- Alerts: `worthTelling` gives one entry for each item, with `kinds` (`'fall'` or `'rise'`, and `'idle'`). `toldKeys` makes of it what is written down, one for each kind.
- `useOf` answers no `seenBefore` any more: nothing asks for it. `bankedSince` is null while the noting is off, as later readings of the bank are not noted then.

---

## Tasks

Agents work side by side in one folder: touch only the files of your task, commit nothing.

### Task 1: Money
**Files:** create `src/shared/portfolio/{book,cost,save}.js`, tests under `test/shared/portfolio/`; modify `src/shared/trading/ledger.js` (export `shareOf`).
**Must be tested:** hand-worked averages over several buys; partial sale; sale beyond the pool; last item takes the rounding; undated first; same-day buy and
sale; known 1 of 2; more bought than owned (the darts: 1,000 at 3,000, then 1,000 at 1,500, 1,000 owned → cost 1.5M); a trade with `kept`, one open, one bought in
steps, and the January/June case of a trade beside a typed buy and sale (realized 7.4M); every matching rule at both edges of its window and price; typed beside
My Trades; two offers against one fill and one offer against two fills; `counted` yes and no; `near`; tax of a seen sale with the 5M cap and an exempt item; an offer
growing, modified, relisted, repeated, emptied unsettled, emptied settled, standing there again after it was closed; not gear; a rename folded twice; damaged
records; each rule of `sameSave`, and a League that grows past the account and back.

### Task 2: Use
**Files:** create `src/shared/portfolio/{use,settings}.js`; tests.
**Must be tested:** each clause of each state at both sides of its limit; an item that came yesterday; days without fights; fight days all in one week; watching stopped; recording off; a
family of ids; 400 days; union on merge; the same object when nothing is new; 800 items with full lists in under 50 ms.

### Task 3: Judging
**Files:** create `src/shared/portfolio/{trend,scope,advice,alerts}.js`; tests.
**Must be tested:** one case for each row of the spec's table and each clause in it, in its order; no fall and no loss changes a state; `null` for needs, trades and setups;
no answer without a price or under `minValue`; day one with 40 items gives no review from use; alerts off, both thresholds needed, not repeated within 30 days, `idle` only with an earlier use, one text for several.

### Task 4: Files and snapshots (after 1 and 2)
**Files:** create `src/main/portfolio/{files,watch}.js`; modify `src/main/accountFiles.js` (the TypeError), `src/main/sync/{exporter,index}.js`; tests.
**Must be tested:** `test/main/trades.test.js` unchanged and green; the safeguards for both files; each block present, absent, malformed, an older copy; a hidden account; a listener that
throws; an account absorbed into another; recording off (offers still seen); equipment data not there yet; another save; settling.

### Task 5: Past prices
**Files:** create `src/main/portfolio/past.js`; modify `src/main/smoke.js` (`smokeAnswerFile`); tests.
**Must be tested:** three aligned hours, `noStore`, one failed hour, all failed, failed and asked again at once (no request), the growing pause, kept 12 hours, callers sharing one fetch.

### Task 6: Needs
**Files:** create `src/shared/portfolio/needs.js`; modify `src/shared/upgrades/upgrades.js` (export `tablesOf`), `src/shared/items/owned.js`, the exact pins in
`test/main/engines.test.js` and the owned tests; tests. **Must be tested:** a warhammer only a special list names; three Kings, one place with three members.

### Task 7: Chart
**Files:** modify `src/renderer/components/priceChart.js`, `src/renderer/styles/ge-trading.css`; tests. `priceChart(series, now, { average, bought: [{ price, day }] } = {})`;
without the third argument the output is byte for byte what it was.

### Task 8: Desk (after 1 to 6)
**Files:** create `src/shared/portfolio/view.js` (pure: puts items, totals, look and past together), `src/main/portfolio/desk.js`; modify `src/main/engines.js`, `src/main/settings.js`; tests in
the style of `test/main/trading/desk.test.js`.
**Must be tested:** the full list of keys and what is empty for free, ironman and an unknown mode; refused before and after a wait; account switched during a wait;
unreadable file said and the rest shown; totals by hand; needs worked out in the background and kept by the owned ids and levels, the page never waiting for them.

### Task 9: Wiring (after 8)
**Files:** `src/main/ipc.js`, `src/preload.js`, `src/main/index.js`, `src/main/portfolio/alerts.js`, `src/renderer/index.js`; tests and pins.

### Task 10: Page (after 9)
**Files:** `src/renderer/views/bank.js`, `src/renderer/components/portfolio/*`, `src/renderer/styles/portfolio.css`; tests, samples and states.

### Task 11: Whole app (after 10)
**Files:** `scripts/smoke-profile.mjs`, `src/main/smoke.js`, `scripts/update-check.mjs`, `scripts/update-check/profile.mjs`, `test/main/data-preservation.test.js`, README, help, `releases.json`, version.
