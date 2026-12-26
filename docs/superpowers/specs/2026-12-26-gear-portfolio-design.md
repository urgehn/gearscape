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
3. **In the bank, worn, and seen in a fight are three different statements,** and the page keeps them apart.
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
  end of it. A typed buy without a date counts first of all. A seen buy counts when it was first seen, a
  seen sale when it last grew.
- A price typed for the copies the player holds is theirs. Where the records held fewer than were owned and sold when it was
  typed, a sale from before that does not use it up: what that sale cost is unknown, and is not made up. What was earned by
  selling follows from the records alone: a copy that is lost, or lies in a sell offer, changes nothing of it.
- A trade contributes what it still holds (`held` + `kept`) at its cost, placed at the times of its newest
  buys that add up to that quantity. Its own `realized` is added to the item's.
- Pool and owned the same, or fewer in the pool: the pool's cost is the known cost, and "cost known for 1 of
  2" is said where more is owned.
- More in the pool than owned: something left without a record (ammunition fired, a sale on mobile). What
  left is taken to be the oldest, so the known cost is that of the newest buys that add up to what is owned.
  The page says "records show 2,000 bought, you have 1,000". What is missing is not taken for a sale. It
  does stay in the average that a later sale is measured against, as nobody knows which copy left, and the page says so. A
  purchase that still stands in its slot, or was seen after the bank was last read, is on its way: it is left out
  first and is not counted as missing. Where the player had the item before that purchase began, it is never
  taken for the price of the copy they hold.
- Change since bought = market price x known quantity - cost. It is before tax, and said to be an estimate.
- Earned by selling covers every family in the records, also those no longer owned.

**The same purchase counts once.** Every match needs the same family and side, and prices within 2% of each
other or the offer's asked price. Each unit is matched once; the nearest price goes first, then the nearest
time.

1. A typed record is matched with a fill of My Trades of the same quantity, or with the fills of one trade that add
   up to it, at most 3 days apart; an undated one with any. My Trades counts.
2. A seen offer is matched with what is recorded (typed or My Trades), from 3 days before it was first seen to
   7 days after it last grew. Where GearScape did not see the offer begin, from 14 days before: it may have stood
   there for a while. An undated typed record matches when typed within that time. The record counts, and
   what is left of the offer counts beside it.

A matched record is shown as the same purchase. The player can say "count separately" or "leave out" for any
typed record and any seen offer; for a typed record that parts it from My Trades alone. A record in the right time at a price up to 25% away is not matched but
asked about: "Is this the one you added?".

**A licence that lapsed.** Purchases in My Trades are not used without premium. An item whose trades still hold some
says "You recorded this in My Trades. It counts here with premium.", not "no purchase price".

**Marks.** The player can say of an item "I didn't buy this" or "I don't remember", which takes it out of the
count of missing prices, and "Keep this", which ends all advice to sell it and its alerts.

**Seeing offers.** For gear only, once something of it was bought or sold. With the state the plugin gives:

- An offer that is still running and shows up again in its slot, same side and item, with neither the finished
  quantity nor the gp fallen, is the same one, also when its price or total was modified.
- A finished or cancelled one is the same as long as it shows the same numbers. Anything running in its slot
  after it is a new offer.
- An empty slot closes an offer when two snapshots in a row show it empty, or when another slot that was filled
  before still is. At login all slots can be empty for a moment. In a row means the same world and at most 150
  seconds apart: a player who stands still gets a new file only every 2 minutes.
- A running offer that was closed and stands in its slot again within 5 minutes is opened again and not counted a
  second time. Later than that it is another order: the first may have been cancelled on mobile.
- An offer is taken to have begun when the snapshot before shows its slot without it. A first snapshot with every
  slot empty proves nothing.
- `spent` of a sale is before tax. The tax is worked out per item, as the game does, for each step seen.
- When a renamed account is folded together, two offers with the same slot, side, item, price and total whose
  times touch are one.

Known limits, said in Help: an offer made and collected while GearScape was closed is not seen, and an
identical order placed again within 5 minutes or over a restart is taken for the first one. "This is my main save" (see
Use) settles whose the next offers are. What was noted from the other save before that stays, and an open offer of the account
that was closed meanwhile is noted once more: the player leaves out what is wrong on the page of the item.

A book holds 5,000 typed records and 5,000 offers. One more typed record is refused. For one more offer, the oldest gear that was
bought and sold again goes, purchase and sale together, also of an item of which a copy is kept, and what the player left out. How
many are owned with a known price stays as it was, and what the sale earned goes with it. Where that is not enough, it is the oldest
offer of the item there are most of, which is something like arrows and not the one Scythe. Two small limits: where a copy is kept or
its price was typed, the average moves a little towards the price of that copy; and once a flip that also stands in My Trades has
gone, its record there can be taken for the purchase of a copy kept within days of it at the same price. The purchase is still there
then, and "Count separately" on the page of the item brings the price back.

**If sold now.** Net = the last instant-sell price, less tax (2%, at most 5M per item, none on exempt
items). Buying back = the last instant-buy price. The difference is the cost of changing one's mind. Never
called a guaranteed price; the age of the last trade is shown.

## Use

Stored per account as local calendar days, never times or places:

- `days`: days with a complete reading: worn gear, inventory and combat all in the snapshot, both containers
  read live (not the plugin's older copy)
- `fights`: days on which the account was seen fighting: in combat, against a monster with a health bar or
  a player. A cold wave at Wintertodt or a failed pickpocket is no fight.
- `bankDays`: days on which the bank was read
- per item: `first` (first day seen anywhere), `gone` (the first day it was missed), `banked` (the first day of the unbroken run of
  bank readings that had it in the bank, none while the newest did not), `worn`, `fight` (worn in a fight), `carried` (in the
  inventory in a fight: switches and special weapons)

Each list keeps its newest 400 days. An item's days are read over its whole family. The item page says of `banked` "In your
bank: on all 12 days it was read since 16 Nov", and nothing while the noting is off, as later readings are not known then.

**Another save under the same name** (Leagues, Deadman, a beta world) is written to the same file. Experience
never falls within a save, neither in all nor in any skill, and the hiscores GearScape already fetches are those of the
main game. So a snapshot that lacks experience they gave is another save, and neither its offers nor its gear is
recorded. So is one far above them. Where the hiscores and the skills are both there they decide alone, so a wrong answer
heals by itself: no refusal is the reason for the next one. A snapshot waits until the hiscores were asked for its account in
this run, and they are asked for every account with a live snapshot, whether or not a window title names it. They bind only as
far as they reach: a snapshot from before they were asked may be below them, and an answer older than 20 minutes says
nothing of how much more the account may have by now.

Only without them it goes by what is remembered: the account's experience in all and in each skill, and the total of the other
save. After 60 days without a sign of the account whatever comes is taken for it, so that a wrong answer cannot keep it out for
good. Before that, a snapshot with less in any skill is another save, one with as much or more in each is the account, and where
the skills are not known the totals decide. That is a guess: the first save GearScape ever sees is taken for the account.

While the newest snapshot is taken for another save, Bank says so. Where that is only a guess the notice has a button, "This is my
main save". It has the account known by what the snapshot shows, makes what was thought before the other save, and goes through
the snapshot once more, as what it shows was left out. Where the hiscores decided there is no button. The rule is a pure
function, `sameSave` in `src/shared/portfolio/save.js`.

An item that is gone over a live bank reading and comes back later is judged from the day it came back. What first
shows up in the inventory during a fight is loot, and is not noted as carried until the next day.

| State | Rule |
|---|---|
| `worn` | worn at the last reading, and that reading is within `idleDays` |
| `often` | in a fight (worn or carried) on at least 5 days, and on at least a third of the account's fight days, of the last 30 |
| `recent` | worn or in a fight within `idleDays` |
| `idle` | none of that, and all of: recording is on; the item itself was first seen, and the account first watched, at least `idleDays` ago; the account was seen fighting on at least 5 days in that time, the first and last of them at least half of `idleDays` apart; the newest watched day is at most 7 days old |
| `unknown` | anything else |

Every count in a sentence is the item's own: "Not seen in use on any of the 19 days GearScape watched since 12
Dec". The page never says "not used". Quick switches between two readings (a few seconds apart) can be missed,
and nothing is seen on mobile or while GearScape is closed. The player can turn the recording off.

**What cannot be judged.** Ammunition and thrown weapons are never `idle`: darts in a blowpipe and arrows in a
quiver are in no container. Wilderness weapons, skilling tools, gear without combat stats and collectors'
items (3rd Age, Gilded) are used where GearScape does not look; they get no hint to sell and no alert.

## Price movement

- **Since bought**, free: needs a known cost.
- **30 days**, premium: today's middle price against that of 30 days ago, from three hourly answers (8 hours
  apart) of `/1h?timestamp=`, weighted by volume. Fetched when Bank is opened by an account that may see
  it, or by the alerts, and at most every 12 hours; after a failure not again for 10 minutes, then longer.
  `noStore`, memory only, gone when the app closes.
- An item that did not trade in those hours has no 30-day figure: "unknown", not "stable". Where only one side
  (buying or selling) is known then, that side is compared with the same side today.
- Up and down from 1% either way; in between is stable. Each has a sign, a word and a colour.
- **Chart**, premium: `/timeseries`, at most a year back. A dashed line at the average price paid and a mark at
  each purchase inside the period; an earlier purchase is said in words.
- Where the cost is unknown the item page may show the change since the day GearScape first saw the item.
  Only that day is stored; its price is read from the chart's own data. It is named a market change.

## Assessment (premium)

Asked only of gear with a price, worth at least `minValue`. The first rule that fits decides:

| State | When |
|---|---|
| `trade` | an open trade in My Trades holds it; My Trades follows it |
| `keep` | the player marked it "Keep this" |
| `review` | more copies than can be worn: "You can wear one. The other is worth 22.5M." It speaks of the spare alone. Not for ammunition and thrown weapons |
| `keep` | `worn`, `often` or `recent`; bought within 14 days; worn or brought at a boss the player has as focus, does, plans or marked as favourite; or at 3 places or more |
| `unknown` | use is not `idle`: "Too early to say", with what is missing. A price that moved is named, and changes nothing |
| `unknown` | gear that cannot be judged, with the reason |
| `review` | `idle`, but worn or brought at 1-2 places, in a saved RuneLite setup, or seen in a fight within 90 days |
| `review` | `idle`, and one of: fewer than half of the days of `idleDays` were watched; the needs, My Trades, the purchases and marks, or a boss the player wants could not be checked, or are being checked again; selling and buying back would cost more than 10%; the last sale is over 7 days old; the bank was read over 7 days ago |
| `sell` | `idle`, and none of the above |

A fall in price changes no state: a test sweeps over falls. Every answer has its reasons for and against, and
what is missing; RuneLite setups that were not read are always named there. Needs are asked of the engine's
own picks from the bank, worn slots and special weapons, one table for each combat style of a boss. They
cover bosses and general Slayer, not the Wilderness, skilling, clues or quests, and the page says so.

## Free, premium, ironman

| Field | Free | Premium | Ironman |
|---|---|---|---|
| Everything Bank shows today | yes | yes | yes |
| Use, "Not seen in use", worn, high value | yes | yes | yes |
| Typed purchases, offers seen, marks, cost, change since bought, earned by selling, past gear | yes | yes | no |
| "Worth a look" | gear not seen in use | from the assessment | no |
| Purchases from My Trades | only that there are some | yes | no |
| 30-day change, chart, assessment, needs, saved setups, "if sold now" | no | yes | no |
| Alerts and their settings | no | yes | no |
| Limits (`minValue`, `idleDays`) and recording on or off | yes | yes | yes |

The main process decides, before anything is worked out, and again after each wait. The answer starts with every
field of this table empty and is filled with what the account may see. An account whose mode is unknown can
trade, as in GE Trading.

## Alerts

Off until turned on. Every 30 minutes while the app runs, for the account in use. Told of: a fall or a rise
of at least `moveShare` and `moveGp` over 30 days, and valuable gear that is `idle`, also what was never seen in use:
that is the gear that lies in the bank the whole time. One notification a day at most, all in one; the same thing again after
30 days at the earliest, so a bank full of idle gear is one notification and not many.
What was told is kept with the use file, and in memory where that cannot be written. A click opens Bank.
While the prices of 30 days ago are not there it is asked again every minute, and nothing else is read or fetched for that.

Settings `portfolio` (whole bundle, like the trade alerts): `watch: true`, `minValue: 1000000`,
`idleDays: 30` (14, 30, 60, 90), `moveShare: 0.15`, `moveGp: 1000000`, `alerts: false`, `alertRise: true`,
`alertDrop: true`, `alertUnused: true`. `watch` governs use alone; offers are recorded either way.

## Files on disk

`portfolio/<account>.json` `{ version: 1, accountId, entries, offers, marks }` and
`gear-use/<account>.json` `{ version: 1, accountId, days, fights, bankDays, items, told, save }`.

- `entries`: what the player typed, a purchase with how many of the gear were there then (`ownedThen`) and for how many of these no
  price was known (`ofOwned`).
- `items`: by id, `{ first, gone, banked, worn, fight, carried }`, as in "Use".
- `told`: what an alert told of, and the day.
- `save`: `{ xp, day, skills, other, otherDay }`: the account's experience in all, the day it was last seen and its experience in each
  skill, and the total and the day of the other save.

With `watch` off, `told` and `save` are still written, and nothing else of that file. What stands there stays. Help and README say so.

Two files, so that the often-written one never touches the purchases. Both have the safeguards of the
trades file, which move into one module that all three use: a backup before each write, damaged files set
aside, a newer version never written over, records made while an account was known by name only folded into
it, errors that carry no path.

Removing an account from GearScape leaves both files and the trades file where they are, and the question before it
says so: nobody could enter them again after a wrong click, and shown again the account has them. Help and README say
where they are and how to delete them by hand.

## The page

**Top.** Total value today (coins included, as now). The three figures that belong together stand together, so
that nobody subtracts the wrong ones: "You paid 50M for 3 items. They are worth about 62M now. +12M (+24%), an estimate before tax."
Then: earned by selling (once there is a sale), worn at last sync, not seen in use, no purchase price. The last
two count gear worth `minValue` or more and say so. A count that is not known reads "Unknown" with the reason,
never 0. A figure that has a filter is a button to it. The age of the bank and that of the prices stand beside; a bank over 3
days old is a warning, on the page of an item too, and prices over a day old are marked as old.

**One line on the recording**, by its state: started ("GearScape started noting which days you use your gear
today. From 25 Jan it can say what you don't seem to use. It stays on this computer."), no plugin, a block that is
switched off in the plugin ("Turn on Inventory in Account Data Exporter"), turned off, nothing seen since a day, or another save on
screen, with its button where that is a guess. None when all is well.

**Worth a look:** at most 5, each with its reason in one line. Left out when empty.

**Filters:** All, Worth a look, High value, Not seen in use, Price down, Price up, No purchase price. The price
filters go by 30 days with premium and by the price paid without, and are named so. An empty filter says for
how many items the figure is known. **Order:** value, name, change, price fall, price rise. The sections by slot stand
in the plain view; with a filter or another order it is one flat list.

**A card:** picture, name, quantity; the value of all and "each" under it for more than one; what was paid ("Paid 1.2M
each", "Paid known for 1 of 2", "No purchase price", "Not bought"); two fixed lines, "Since bought" and with
premium "30 days", each with arrow, sign, amount and percent; one line on use. A badge only for review and
consider selling.

**Add purchase prices:** a list of the gear without a price paid, the dearest first, one line at a time with "Paid
each", Enter for the next, "I didn't buy this" and "I don't remember".

**Item page:** name with badge, one line and "Keep this"; figures, with what was earned by selling where some were sold;
chart, and beside it what a sale would bring, also against what was paid; "In short": the assessment with its reasons and
what is missing; use; purchases and sales with their source and a form to add one. Without premium the assessment is one
line on what premium adds.

**No longer in your bank:** a closed fold with gear that has records and no copy now, each with its page.

**Limits and alerts:** a closed fold at the foot. A field that cannot be read stays as typed and says why.

A change is always sign, amount and percent. Red and green never stand alone. The way back from an item returns to
the same filter and place.

## Not in this work

Buying or selling; a price database; advice for untradeable gear; components of assembled items (a purchase
of the parts can be typed on the finished item); changes to GE Trading.

## Argued and settled

Four critics argued this design on 2026-12-26 before it was built. Taken in: nearly all of their 40 points,
above all that an item is judged by its own days, that days without fights prove nothing, that missing data is
never evidence, and that a typed purchase and My Trades can be the same one. Not taken: colour on the list only from
5% (the owner asked for green and red on each item).
