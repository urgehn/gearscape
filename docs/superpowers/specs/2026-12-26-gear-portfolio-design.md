# Gear Portfolio: design

The Bank view becomes a portfolio of the gear an account owns: what it is worth, what it cost, how the
price moved, whether the gear is used, and what may be worth selling. Decision support only: GearScape
never buys or sells.

## Why

A player collects gear over years and cannot tell which of it earns its place. The Bank view lists value
and nothing else. The player asks: what did this cost me, has it gone up or down, do I use it, and would I
miss it.

## Rules that decide everything else

1. **Nothing is invented.** An unknown purchase price is unknown, never 0 and never a market price. An
   unknown use is "Usage unknown", never "not used".
2. **Three kinds of money stay apart:** what the market says it is worth, what it cost, and what was
   earned by a sale that took place.
3. **In the bank, worn, and used are three different statements.** Only being seen in a fight counts as use.
4. **A fall in price alone never leads to "consider selling".**
5. **No market prices on disk** beyond the one overwritten copy of `/latest` and `/mapping` that exists
   today. No recorder, no snapshots, no history of value.
6. **Everything is per account and local.** Another account's data never shows.
7. **What is free in Bank today stays free.**

## What exists, and what does not

- The account store holds the last reading of bank, inventory, worn gear and storage. No earlier reading.
- My Trades holds dated buys and sales with tax. What is left of a finished trade is `kept` at `keptCost`.
- The Account Data Exporter snapshot also carries, unread today: `grandExchange.offers` (with `spent`, the
  gp that really changed hands), `combat.inCombat`, and `inventorySetups`.
- Not to be had anywhere: purchases GearScape never saw, and use before the feature shipped.

## Approaches considered

- **Where purchases live.** (a) `account.manual`, (b) inside the trades ledger, (c) a file of their own.
  (a) rebuilds every boss row on an edit and is folded by rules written for marks. (b) turns "I bought this
  long ago" into a trade, which would change the statistics of My Trades. **(c)**, with the safeguards of
  the trades file.
- **How use is recorded.** (a) every reading, (b) days, (c) counters. (a) is a log of activity nobody needs.
  (c) cannot be merged twice safely. **(b)**: sets of days, so merging is a union and can be repeated.
- **How the 30-day change is found.** (a) save prices daily, (b) one price history per item, (c) the hourly
  averages of a past hour, all items in one answer. (a) is a recorder. (b) is hundreds of requests, which
  the API asks clients not to make. **(c)**, held in memory.

## Money

Purchases come from three sources, always named on the page: typed by the player, My Trades (premium), and
Grand Exchange offers seen in the exporter's snapshots.

**Family.** An item is a family of ids (the charged and uncharged version of one name), as in Bank today.
All records of a family form one pool.

**Method: weighted average cost.** Records count in the order of their time. A buy adds quantity and cost. A
sale takes its share out at the average of that moment (`shareOf` of the ledger, exact in whole gp), and
realizes proceeds after tax less that cost. A sale of more than the pool holds has an unknown cost for the
rest, and that part realizes nothing.

- A typed record knows only its day. A typed buy counts from the start of its day and a typed sale at the
  end of it. A typed buy without a date counts first of all.
- A trade contributes what it still holds (`held` + `kept`) at its cost, at the time of its first buy. Its
  own `realized` is added to the item's.
- **Known quantity** = min(pool, owned). Its cost is its share of the pool. "Cost known for 1 of 2" is said
  where owned is more. Where owned is less, the difference is neither profit nor loss.
- Change since bought = market price x known quantity - cost. It is before tax, and said to be an estimate.

**The same purchase counts once.** A seen offer is matched with recorded fills (typed or My Trades) of the
same family and side:

- a dated fill matches from 3 days before the offer was first seen until 7 days after it last grew;
- an undated typed one matches when it was typed within 7 days after the offer was seen and its price is
  within 1% of the offer's average;
- the nearest price is taken first, then the nearest time, and each item is matched once;
- the recorded fill counts; only what is left of the offer counts beside it.

The page shows a matched offer as the same purchase, and the player can say "count separately" or "leave
out" for any seen offer.

**Seeing offers.** An offer is recorded once something of it was bought or sold, for gear only. It is the
same offer while slot, side, item, asked price and total quantity are the same and neither the finished
quantity nor the gp spent has fallen. An empty slot closes it after 60 seconds of snapshots: at login the
slots are empty for a moment. A snapshot of a logged-out client may add but never closes. Known limit: an
offer made and collected while GearScape was closed is not seen.

**If sold now.** Net = the last instant-sell price, less tax (2%, at most 5M per item, none on exempt
items). Buying back = the last instant-buy price. The difference is the cost of changing one's mind. Never
called a guaranteed price; the age of the last trade is shown.

## Use

Stored per account as local calendar days, never times or places:

- `days`: days on which a snapshot of the logged-in account held worn gear data
- `bankDays`: days on which the bank was read
- per item: `first` (first day seen anywhere), `worn` (days seen worn), `fight` (days worn while in
  combat), `carried` (days in the inventory while in combat: switches and special weapons)

Each list keeps its newest 400 days. An item's days are read over its whole family.

| State | Rule |
|---|---|
| `worn` | worn at the last reading |
| `often` | in a fight (worn or carried) on at least 5 days, and on at least a third of the watched days, of the last 30 |
| `recent` | worn, or in a fight, within `idleDays` |
| `idle` | none of that, though watching began at least `idleDays` ago and at least 5 days in that time were watched |
| `unknown` | anything else |

"Not seen worn on any of the 9 days GearScape watched" is what the page says; it does not say "not used".
Quick switches between two readings (5 seconds apart) can be missed, and nothing is seen while GearScape is
closed. The player can turn the recording off.

## Price movement

- **Since bought**, free: needs a known cost.
- **30 days**, premium: today's middle price against that of 30 days ago, from three hourly answers (8 hours
  apart) of `/1h?timestamp=`, weighted by volume. Fetched when Bank is opened by an account that may see
  it, or by the alerts, and at most every 12 hours. `noStore`, memory only, gone when the app closes.
- An item that did not trade in those hours has no 30-day figure: "unknown", not "stable".
- Up and down from 1% either way; in between is stable. Each has a sign, a word and a colour.
- **Chart**, premium: `/timeseries`, at most a year back. A dashed line at the average price paid and a mark at
  each purchase inside the period; an earlier purchase is said in words.
- Where the cost is unknown the item page may show the change since the day GearScape first saw the item.
  Only that day is stored; its price is read from the chart's own data. It is named a market change.

## Assessment (premium)

Asked only of gear with a price, worth at least `minValue`.

| State | When |
|---|---|
| `trade` | an open trade in My Trades holds it; My Trades follows it |
| `keep` | worn now, seen used within `idleDays`, bought within 14 days, best at a boss the player has as focus, does, plans or marked as favourite, or best at 3 places or more |
| `review` | not seen used but best at 1-2 places or in a saved RuneLite setup; more copies than can be worn, the rest worth `minValue`; use unknown while the price moved past the thresholds; or everything points to a sale but selling and buying back would cost more than 10%, the last sale is over 7 days old, or the bank was read over 7 days ago |
| `sell` | `idle`, and nothing GearScape knows of uses it |
| `unknown` | use unknown and nothing else to go by |

Every answer has its reasons for and against, and what is missing. "Best at" is asked of the engine's own
picks from the bank, one table for each combat style of a boss. It covers bosses and general Slayer, not
the Wilderness, skilling, clues or quests, and says so.

## Free, premium, ironman

| | Free | Premium | Ironman |
|---|---|---|---|
| Everything Bank shows today | yes | yes | yes |
| Use | yes | yes | yes |
| Typed purchases, offers seen, change since bought | yes | yes | no |
| Purchases from My Trades | no | yes | no |
| 30-day change, chart, assessment, alerts | no | yes | no |

The main process decides, before anything is worked out, and again after each wait. An account whose mode
is unknown can trade, as in GE Trading. Without premium the page shows one quiet nudge on the item page.

## Alerts

Off until turned on. Every 30 minutes while the app runs, for the account in use. Told of: a fall or a rise
of at least `moveShare` and `moveGp` over 30 days, and valuable gear that turned `idle`. One notification a
day at most, all in one; the same thing again after 30 days at the earliest. What was told is kept with the
use file, so a restart does not repeat it. A click opens Bank.

Settings `portfolio` (whole bundle, like the trade alerts): `watch: true`, `minValue: 1000000`,
`idleDays: 30` (14, 30, 60, 90), `moveShare: 0.15`, `moveGp: 1000000`, `alerts: false`, `alertRise: true`,
`alertDrop: true`, `alertUnused: true`.

## Files on disk

`portfolio/<account>.json` `{ version: 1, accountId, entries, offers }` and
`gear-use/<account>.json` `{ version: 1, accountId, days, bankDays, items, told }`.

Two files, so that the often-written one never touches the purchases. Both have the safeguards of the
trades file, which move into one module that all three use: a backup before each write, damaged files set
aside, a newer version never written over, records made while an account was known by name only folded into
it, errors that carry no path.

## The page

List: figures (total value, known cost, change since bought, worn now, not used, no purchase price), a
warning where the bank was read over 3 days ago, "Worth a look", filters, search, order, then the cards.
"High value", "not used" and "no purchase price" count gear worth `minValue` or more, and say so.

Item page: the assessment with its reasons, figures, chart, use, purchases and sales with their source, and
a form to add one. The assessment comes first: it is what the page is opened for.

A change of a figure is always sign, amount and percent. Red and green never stand alone.

## Not in this work

Buying or selling; a price database; advice for untradeable gear; components of assembled items (a purchase
of the parts can be typed on the finished item); changes to GE Trading.
