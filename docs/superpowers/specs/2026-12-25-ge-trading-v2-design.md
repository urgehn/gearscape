# GE Trading Assistant 2.0: design

Status: approved for implementation by the owner's request of 2026-12-25 (plan first, then build, then one
public release through the existing auto-update).

## 1. Why

Version 1 lists flips and explains each of them, but the player has to understand the numbers to choose
one. It also ranks by profit per full buy limit, which few players reach. Version 2 answers three
questions in plain words: what should I trade now, how do I carry it out, and what did I earn.

The app never places an order. The player trades in the game and tells GearScape what happened.

## 2. What exists today and stays

- Bulk prices for every item: `/latest` and `/mapping` (one overwritten copy on disk), `/5m` and `/1h`
  (memory only). The list pauses without current 5-minute averages.
- Cautious buy and sell prices, tax, buy limit, budget, filters, risk level, watchlist, search, sorting,
  the price chart, the notices about old or missing data.
- The main process refuses an ironman account and a locked app; the page cannot name another account.

All of it is kept. The table moves below the recommendation.

## 3. What the measurements say

One set of live answers was held in memory for calibration (260 items, one day, never written to disk).
The rule was tried at past moments of the day, using only what was known before each moment, and compared
with what the market did afterwards. An order was counted as filled from 10% of the trades at our price
or better, up to 2 hours to buy and 4 hours in all; what was left was sold at once at the low price.

| Rule | Trades that ended in profit |
|---|---|
| Any item with a margin after tax (as listed today) | about 42% |
| Passed the 24-hour check (60% of the tries won, 35% of the plan kept) | all of about 20, but only 3 or 4 different items |
| First pick at 9 moments, with the check, budget 10M | 9 of 9, mean 115,000 gp where the estimate said 111,000 gp |
| The same with lower demands (40% won, 15% kept) | 68%, and the estimate was three times too high |
| "Patient" offers further from the market | 30 to 47%, and the estimate was 3 to 5 times too high |

Conclusions: a margin on paper is mostly not a good trade; an item's own last 24 hours tell far more than
its volume or its spread; often only two or three items pass, so "No good trades right now" has to be a
normal answer. This is one day, few items and moments whose hours overlap, so the first picks are mostly
the same item: the figures guide the rule, they are no proof and no promise, and the app must not present
them as one.

## 4. The estimate

### 4.1 First pass: every item, from the bulk answers (`src/shared/trading/signals.js`)

Prices, tax and filters as today, plus for each row:

- `quantity`: what can realistically be bought and sold, the least of the buy limit that is left, the
  budget, the player's own maximum, and what a 10% share of both sides' hourly volume fills in 3 hours
  (`share / (1/low + 1/high)` per hour). `null` while the volumes are unknown. With a profit of 1 gp nobody
  can offer more than the others and still earn something, so every offer waits its turn at one price: the
  share counted on is then 5%.
- `capital` = buy price x quantity. `hours` = `{ buy, sell }` at that share.
- `potentialProfit` = net x quantity: if everything fills at these prices.
- `score`: net per item with the prices also held to the hourly averages, less 0.1% of the buy price for
  tying up money, times the quantity, times a freshness factor (half-life 30 minutes). Items without both
  5-minute averages still come last. An item that trades too rarely for one unit has score 0.
- Old school bonds are left out: they have a use and a price of their own and cannot be sold on freely.

### 4.2 Second pass: a short list, against its own last 24 hours (`src/shared/trading/check.js`)

The 12 best rows are checked with the existing in-memory `/timeseries` cache (24h, five-minute steps).

- Prices are also held to the volume-weighted middle price of the last two hours on each side.
- Volumes per hour are the lower of the last 3 hours and the whole day.
- The same rule is replayed from every half hour of the day. Results: how many of the tries ended in
  profit (`wins`/`tries`), what they made on average as a share of the profit planned now (`kept`, each try
  held to 1 at the most: a loss counts in full), how much of the quantity was bought (`filled`), how often everything was sold (`soldOut`).
  `kept` is measured against the plan of now and not against each try's own: a margin that has only just
  appeared, or one bulk sale, is then worth what the day made without it.
- `trend`: how far the price has gone from its level over the day: the lower of the last two hours and the
  last half hour counts. A price that came down in the morning and has stood still since (it was no more
  than 1% higher in any of the last six hours) is not falling. Less than 1 gp is no change.
- `expectedProfit` = net x quantity x `kept`. `atRisk` = the loss if everything bought had to be sold at
  once at the low price after tax.

### 4.3 Recommendation (`src/shared/trading/best.js`)

An item can be recommended only if all of this holds: a margin after tax at the held prices; at least 20
tries, 60% of them won, 35% of the plan of now kept; both sides traded within 30 minutes and have
a current 5-minute average; a price that is not falling by 3% or more; the price of the plan within
the budget; profit and fill confidence at least medium; the expected profit after the 0.1% is worth at least
`max(1,000, min(10,000, 0.5% of the budget))` gp; it is not in an open trade already; the buy limit is
not used up. The short list leaves out what can never pass (an open trade, a used-up limit, no 5-minute
average). The one with the highest expected profit after the 0.1% is the best trade, the next three
are alternatives. Otherwise the answer is "No good trades right now", with what was checked and the most
common reason for refusing.

### 4.4 Confidence (`src/shared/trading/confidence.js`)

Two separate labels, each `{ level: 'high'|'medium'|'low', factors: [{ good: boolean, text }] }`.

- Profit confidence: how well the data supports a positive margin. High: 80% won, half of the plan kept,
  trades at most 10 minutes old. Medium: 60%, 35%, 30 minutes. One step down when the 5-minute averages
  leave less than half of the margin the latest prices show (measured without the safety margin that is taken off for the risk level).
- Fill confidence: how likely the recommended quantity is both bought and sold. High: 80% of the quantity
  bought and everything sold in 70% of the tries. Medium: 50% and 50%. One step down when one side trades
  more than five times as much as the other. Never high without a known buy
  limit, or with a profit of 1 gp.
- An item outside the short list has no replay. Its labels come from the bulk figures, never reach high
  and say that the last 24 hours were not checked.

Labels are never called a guarantee. The page says estimates come from past trades.

### 4.5 What this costs the Wiki

At most 12 extra `/timeseries` requests when a new short list is made. A new one is made with a new set of
5-minute averages, when the player changes the budget, the filters or the open trades, and once more where
the first one had to be made from latest prices or hourly figures that were out of date; an item that was on the last list is
not asked for again within 10 minutes. There is no short list until the hourly volumes are in. The history of
an item that was picked and could not be fetched is asked for again after 2 minutes at the earliest; meanwhile the page of the item goes by the one the list
goes by, where there is one. The hourly volumes, which are never on the disk, are tried again after 1, 2 and
4 minutes and then every 5 when they cannot be fetched or used, as the other two kinds of prices are. Nothing is asked for while the page is closed
unless the player turned alerts on; then prices are asked for as often as the player chose. The answers stay in the bounded memory cache (at most
50 series, no-store); nothing is written to disk. No new endpoint is used.

### 4.6 Tax

`src/shared/trading/exempt.js` lists the items the game takes no tax for, by id, with the source and date.
Ranking, plans and recorded sales use it.

## 5. Recorded trades

### 5.1 Storage

One file per account, `trades/<account>.json` in the app's data folder, written atomically and with the
previous version kept as `.bak`. It is not part of the account file, because older versions drop fields
they do not know. A damaged file is set aside, never overwritten; the backup is then read. The file says
which account it belongs to. When an account known by name only (`rsn:<name>`) has become a known account,
the trades recorded under the name are folded into it the next time they are read, by trade id, so doing it
twice changes nothing. Removing an account from GearScape keeps its trades file: it is the player's own
record, and it is there again when the account is shown again.

### 5.2 Shape (`src/shared/trading/ledger.js`, pure)

```
{ version: 1, trades: [{
  id, itemId, name, icon, exempt, status: 'open'|'done'|'cancelled', createdAt, closedAt,
  plan: { buy, sell, quantity } | null,
  buys:  [{ id, seq, at, quantity, price }],       // seq: the order in which they were written down
  sells: [{ id, seq, at, quantity, price, tax }]   // tax: of the whole sale, fixed when recorded
}]}
```

- Cost basis: moving weighted average. Every buy adds to a pool, every sale takes its share of the pool
  out at the average cost at that moment, in time order. Selling the last item takes out what is left, so
  no gp is lost to rounding.
- Realized profit of a sale = price x quantity - tax - the cost taken out. It belongs to the day of the sale.
- Unrealized = what the items still held would bring at the cautious sell price after tax, less their
  cost. Unknown without a current price, never 0.
- Break-even: the lowest price per item whose amount after tax covers the average cost.
- A quantity or price above what the game allows is refused, and so is a record past the room there is.
- More cannot be sold than was bought. A buy that a later sale depends on cannot be removed.
- A trade is done when the player finishes it, or by itself when the planned quantity has been bought and
  everything is sold. A finished trade can be opened again. A trade without a buy can be cancelled and is counted nowhere. A trade that is
  given up with items left can be closed with "I kept the rest": they leave at cost and are said so.
- Statistics: realized profit today (local day), 7 days, 30 days, all; completed trades, open trades, win
  rate (completed trades with a profit), average profit per completed trade, money used in all, money in
  open trades, unrealized result, history per item.
- Only what the player records is in here. Market data never makes or changes a trade.

### 5.3 RuneLite

RuneLite keeps the state of the eight offer slots in its own profile file. A later version could use it
to suggest a trade to the player; it cannot be trusted as a history. Not part of this version.

## 6. Alerts

Off by default. A timer in the main process, only while GearScape runs (also minimised), only for an
unlocked account that can trade, every 15, 30 or 60 minutes. Settings in a key of their own,
`tradingAlerts`: enabled, minutes, minProfit, minRoi, minConfidence, minVolume. An alert is sent for a
trade that passes the same rules as the recommendation and the player's own limits. The same item is told
again only after 4 hours, or when the expected profit is at least 25% better than what was told. What was told
is kept in memory, so this holds while GearScape runs and not across a restart; the page says so. While there
are no current prices nothing is judged and no history is asked for. It looks again every minute then, and the
pauses of the data registry decide how often the Wiki is asked: after 1, 2 and 4 minutes, then every 5. The text
names the item, expected profit, prices, both confidence labels, the volume, how old the data is and the
main risk. A click opens the page of the item. A button sends a test alert, whose click leads
back to the Alerts tab. The page says that nothing is checked
while GearScape is closed.

## 7. The page

Tabs: Find trades, My trades, Alerts.

- Find trades: the best trade card, up to three alternatives, then the budget and filters and the full
  table as today. The card leads with the action ("Buy 1,200 Nature rune at 101 or less, sell at 118"),
  then expected profit, "if everything fills", money needed, time, both confidence labels with their
  reasons, why, and what can go wrong. Every row and the search can start a trade.
- Start trade: three steps (buy, sell, result) with the next action always on top. Fields for the actual
  quantity and price, several times if needed, undo for each, the player's own break-even and the
  suggested sell price from the actual cost.
- My trades: totals for today, 7 days, 30 days and all, open trades, completed trades, per item.
- First visit: a short card in seven points that can be closed and opened again; short hints at the
  fields. Stored as `tradingIntroSeen`.

## 8. Boundaries

- Every write names the account the page was drawn for. The main process refuses it unless that is the
  active account, the app is unlocked and the account can trade, and checks every argument again.
- No automatic trading, no recording of market data, no server, no new dependency.
- New settings are separate keys. The stored bundle `tradingPrefs` keeps its fields.
- An older version leaves the files with the trades alone. The two new settings, `tradingAlerts` and
  `tradingIntroSeen`, are dropped by 2.4.2-beta.10 when it starts: after going back and forth the alerts are
  off and the introduction shows again. No trade is lost by it.

## 9. Acceptance

1. With data and a good trade the card names item, action, prices, quantity, money, expected profit, both
   confidence labels, age of the data, reasons and risks. Without one it says "No good trades right now".
2. An item with a wide spread and little trade, an old price or a failed 24-hour check is never the best trade.
3. A trade with several buys and sells at different prices gives the same profit as the same sums by hand.
4. Trades survive a restart, an update from 2.4.2-beta.10 and a switch between accounts, and never show
   under another account.
5. Locked app and ironman account: no recommendation, no trades, no alerts, also when the page asks.
6. No price history on disk after a session with the page open and alerts on.
7. The full test suite, the build, the packaged smoke run and the update check pass.
