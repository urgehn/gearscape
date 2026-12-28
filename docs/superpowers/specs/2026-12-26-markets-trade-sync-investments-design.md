# Markets, automatic trades and Investment Research: one design

Date: 26 December 2026, second version. Base: `work/live-gear` at 2.4.2-beta.14.

The first version was argued by three reviewers before anything was built. What they found is worked in; section 16 says what changed. Section 15 holds what the owner added on 27 December 2026.

This is the joint design for three features that share one foundation:

1. **Market identity**: which Grand Exchange economy an account, a price and a trade belong to.
2. **GE Trade Sync**: Grand Exchange trades register themselves from what RuneLite leaves on disk.
3. **Investment Research**: outlook for 30, 60 and 90 days, watchlist, My Investments, coming updates, alerts, documented accuracy.

## 1. Intent

The player plays and trades as usual. GearScape keeps the books. It says what it knows, how it knows it, and what it does not know. A clear "not settled" is always better than a conclusion that ruins the accounts.

**Goals**
- Every trade GearScape can see is registered once, with real quantities and gp, without typing or confirming.
- No figure ever mixes two economies.
- Investment Research shows only what passed a test on data it was not made from.

**Not goals**
- A ranked best-buy list. It stays out until section 9.5 is met.
- Prices, advice or outlook for Leagues, Deadman, beta or other separate economies.
- A RuneLite plugin of our own, or any scheduled job. The foundation must not depend on either.
- Recording market prices over time. That is still not authorised.

**What would make it a failure even if it works**
- A trade counted twice, a loss or a gain that never happened, a main-game price shown to a character of another market.
- A history that looks complete and is not.

**Where this differs from what was asked**, for the owner to see before the parts are built:
- No chance of profit is stated. The tested numbers were too kind.
- About one traded item in five gets a price range. The others get a reason.
- An item that a known update touches gets scenarios in words, not figures.
- New entries about coming updates reach the app with a release, not between releases.
- A reset or a transfer on Hardcore Worlds is always confirmed by the player. No file says that it happened.

## 2. Constraints

- Read only. No input to the game, no memory reading, no packet reading, no automatic trading.
- Personal trades stay on the computer. No cloud.
- Premium is enforced in the main process. Ironman limits stay. Account ids from the renderer are not trusted.
- `/5m` and `/1h` in memory only. `/timeseries` in a memory cache of at most 50. `/latest` and `/mapping` keep one overwritten copy on disk, later one per market.
- The files in `trades/` and `portfolio/` stay at version 1 and readable by the version before.
- Commercial use of the price data is not confirmed by those who run the service. No text may say that it is cleared.
- The list of worlds is the only data of Jagex that ships with the app: number, kind and dates, and nothing else. The owner accepted that risk on 27 December 2026 as legally unsettled, for this list only. No text may say that it is cleared or agreed with Jagex. `docs/DATA-SOURCES.md` holds the sources, the terms and the bounds. No further source, field or way of collecting without the owner's word.

## 3. What was found

The research was done on 26 December 2026 from public sources, the code and made-up data. No real player file was used.

**Hardcore Worlds**
- A separate, lasting economy since 4 November 2026 with its own prices in the same price service (`/api/v2/osrs-hc`). 3,249 items have a price there. Two thirds are more than 50% away from the main-game price, in both directions, so nothing can be converted.
- The market is thin. The median item last traded about 4 hours ago, one in eight more than a week ago. Prices go back to 9 November, so no outlook can be tested.
- A Hardcore character is a new character of its own, on the same RuneLite profile type as the main game. Account Data Exporter writes only the world number and the position. Nothing in the files says "Hardcore".
- After a death the player chooses. **Transfer**: the character goes to the main game for good with bank, other storages and 3 or 4 protected items; the rest carried is lost. **Reset**: everything is wiped, and the character starts again on Hardcore Worlds.
- Jagex has not said what a transfer or a reset does to Grand Exchange offers. A Jagex status notice of 13 November 2026 is reported to say that characters with active offers are kept off ordinary worlds; we have only seen it quoted. Nothing may be built on offers surviving, being cancelled or being refunded.
- The sales tax on Hardcore Worlds is not stated by Jagex.

**RuneLite and trades**
- Account Data Exporter gives the present Grand Exchange slots with exact running totals (quantity and gp), about every 3 seconds while logged in. It keeps no history.
- RuneLite's own Grand Exchange plugin keeps up to 1,024 ended offers for 365 days per account, in the settings file GearScape already reads: side, item, quantity, price per item rounded down, and the time RuneLite noticed it. No market, no slot, no single fills.
- Not visible in either: offers placed and collected on mobile or with RuneLite closed, sales to the game's item sink, single fills between two readings.

**The app today**
- One price source, main game. A Hardcore character gets main-game values, advice and alerts, and its purchases are stored for good beside main-game ones.
- Two faults in the offer book: a finished offer whose slot looks empty for a moment is counted twice, and an offer for the same item in the same slot on the other market is taken for the same offer.
- A League's bank replaces the account's own.
- RuneLite asks plugins to move their files to `.runelite/plugin-data/<name>/`. GearScape knows only the old folder of the exporter, so sync would stop the day the plugin follows.

**Investment method**
- None of seven ways to pick purchases was in profit more than half the time.
- A price range from an item's own swings held in 80, 79 and 79% of cases at 30, 60 and 90 days on 2024 to 2026, with constants fitted on 2021 to 2023. For items of 1m gp and up it held in 74%, and 18% ended below.
- That range fails around known updates (about 52% inside, a third below) and for a last day far off its week (67 to 73%).
- After a rise of half or more in 91 days, 57 in 100 had lost over 10% three months later, against 33 in 100 of the others.
- News: a program can tell which items a post names (about 9 in 10 right), but not which way a price will move. The stated direction was right 50, 46 and 55% of the time after 30, 60 and 90 days.

## 4. Approaches

**A. Notes, rules, figures (chosen).** What GearScape sees of the Grand Exchange is noted as it is seen and never changed. What it means (which readings are one offer, which market, which life) is worked out from the notes by rules that can be improved later. Positions, My Trades, Bank and My Investments are figures on top.
*Good:* one source for every figure; a wrong rule can be corrected for the past too; recording can start before the rules are finished. *Cost:* touches the cost code of two finished features.

**B. Keep each feature's own store and add a market field to each.** *Good:* smaller steps. *Cost:* My Trades refuses real fills by its own rules (whole prices, known purchases, 200 fills), matching three stores by price and time already fails after 8 days, and the version before drops the new field at its first write.

**C. A RuneLite plugin of our own that writes an exact log.** *Good:* exact fills, market and reset count from the game. *Cost:* the Plugin Hub refuses plugins that need a companion app and, since 14 October 2026, ones with significant functions behind a paid service. Upkeep in the owner's name. Kept as a possible later source; the notes can take one in without change.

## 5. Market identity

### 5.1 Values

`main`, `hardcore`, `other` (Leagues, Deadman, beta, speedrun and so on) and `unknown`. There is no default. Code that has no answer has `unknown`, and code that does not ask throws.

### 5.2 What can prove a market

**Outside for certain** means that the character was seen in two different regions of the surface map (`regionId % 256 < 64`) during one stay in a world, neither of them on Tutorial Island: a new Hardcore character stands there too, on an ordinary world. One region alone is not enough.

The reason is Death's Office, which main and Hardcore characters share. Where it lies was worked out from a published map (row 89, far from the surface), and **that has not been checked in the game**. It is an assumption, and nothing is built on it: whoever walks from one region of the surface into another is not standing in one room, wherever that room is. What is left is that the office does not reach across two regions of the surface, which is unconfirmed too and stands in section 13. The regions of a stay are held in memory and never written down.

| Sign | What it proves |
|---|---|
| Listed Hardcore world, outside for certain, on an account without a market | `hardcore` |
| Listed ordinary world, outside for certain, on an account that was never `hardcore`, with a list at most 60 days older than the snapshot | `main` |
| A snapshot of an account known by its number, or an entry of RuneLite's own trade history of it, from before 4 November 2026, 11:00 UTC | `main`: a Hardcore character has to be a new one. Settled once and kept, since both sources forget |
| World listed with another mode's flag | the snapshot is of another save |
| The player's own answer | that market, marked "chosen by you" |

These prove nothing: a sight in Death's Office or without a position, a world missing from the list, the account type `normal`, a RuneLite profile of type STANDARD, a container the exporter marks as an old copy, main-game prices in the file.

**A sight that proves nothing changes nothing.** It ends no period, starts none and breaks no offer.

**An account settled as `main` never becomes `hardcore` by itself.** Hardcore proof on it means another character under the same name: nothing of that snapshot is applied until settings that RuneLite saved after it give the name to exactly one account number. The one exception is an account without a trade and with the experience of a new character.

The world list ships with the app and says for each world what it is, from when and until when. A snapshot from outside that time is unlisted. Ordinary worlds count from 4 November 2026, 11:00 UTC: Jagex' launch list names every Hardcore world. Numbers do change: nine were Hardcore until 16 December only. Only flags checked by hand give `main`; every other flag, a new one too, does not. The app fetches no list by itself. The shipped list holds a number, a kind and dates for each world and nothing else of the source: no description, no activity text, no picture, no logo. No entry rests on the wiki; a world that only the wiki could place is left out and so proves nothing.

**A newer list judges new sights only.** What was settled with the list of its time stays as it is: a later list changes no period, no trade and no earlier result by itself. Where it would have judged an old sight otherwise, nothing happens until a new sight or the player says so.

The item prices that the exporter writes are a further one-way sign of a Hardcore world. They need the Hardcore price set and come with it (release 5).

**Jagex' hiscores support, and never prove** (looked into on 27 December 2026). The app already asks the address Jagex documents, `index_lite.json`, and Hardcore Worlds has a table of its own there. But a character that leaves keeps its entry with the values it had, and an answer carries no time of its last update. The only time in it is that of a death.

| Seen | Used for |
|---|---|
| No entry | nothing: a low or new character is not listed |
| Entry without a death, its experience fits the local snapshot in every skill, and the main table lacks the character or shows starting values | a reason shown beside the question: "you are listed on the Hardcore Worlds hiscores" |
| Entry with a death, and the main table is at least as high in every skill | a reason beside the question about a move |
| Entry with a death, main not as high | "died, choice not known" is asked about |
| An entry alone | nothing |

Whether an entry is current is judged by the local snapshot, skill by skill: equal or a little behind is current, far behind is old or of another life. A small sample agrees with this (10 characters); what a reset does to an entry is not known. Without the hiscores everything works as before: the market comes from the world and the player.

With release 2 the request also names the public repository in its User-Agent, heeds `Retry-After`, waits longer after repeated failures, and asks the table that fits the account's market. For `unknown` that is the main table, as today, but its answer replaces no skills that came from the exporter. For `other` nothing is asked. The documentation asks for a cache and for respect of limits, and names no numbers.

### 5.3 The market file

`market/<account>.json`, version 1. It alone holds what is concluded and answered:

```
{ periods: [{ id, market, life, from: { after, by }, to: { after, by } | null, basis: 'seen' | 'history' | 'player' }],
  events:  [{ id, kind: 'death' | 'transfer' | 'reset' | 'left-hardcore' | 'correction', span: { after, by }, undone,
              period, before, after }],      // of a correction: the period, its market before and after
  records: { [record id]: { period } },     // only what the player said of one record; null: not known
  strangeAt, asked }
```

- A time is a span: after the last sight of the old, by the first sight of the new. It is never a point.
- `life` counts the lives of a Hardcore character.
- **No fact stands in two files.** The notes (6.1) hold what was seen, this file what follows from it. Period and life are worked out on reading and never stored with an offer. A crash between two files therefore loses at most the newest sight, which the next snapshot gives again.
- The market of records in `portfolio/` and `trades/` is kept here by their id, because the version before drops fields it does not know. A record that is not listed belongs to the only period its time can touch, else its market is not known. A typed record cannot be from after it was typed. The first period is open to the past, but not when a market file was lost: then what is older than the new one is not known.
- At the first settling the notes of the version before are read once, so that an earlier time on Hardcore Worlds becomes a period of its own.
- An answer of the player that strong signs later contradict makes the market `unknown` and asks again. It is never overruled in silence.
- A Hardcore world seen after a recorded transfer, by the rule of 5.2, puts the transfer in doubt and asks. It withdraws nothing.
- Two files of one account (a name first, a hash later) are joined only where their markets do not contradict each other. An account known by name only is asked nothing until RuneLite's settings were looked for after it appeared; where there are none, that is an answer too.
- Removing an account leaves its file, as with trades.

### 5.4 What follows from it

- One gate, `marketOf(accountId)`, answers from memory. All price sets, the desks and the price histories are reached only through it. `other` and `unknown` have no prices, and the page says why in its own words, not "check your connection".
- Gp per hour is a main-game figure too and goes with the prices. So do values, plans, alerts, outlook and what ranks by them.
- The Wilderness rule needs prices to protect the player. With the rule on and no price set, whatever the reason, GearScape gives no Wilderness setup and says so. A place where the player turned the rule off is as today.
- Before a snapshot is applied to the account, one judge in the main process asks whose it is, in this order: the name (exactly one account number, by settings saved after the snapshot), another mode's world, a Hardcore world on a settled `main`, the experience. If one fails, nothing is applied, by anybody. The market is read from the world before the experience is judged. The hiscores are asked by name and can be another player's: they never refuse a snapshot from a listed ordinary world, and their answer passes the same judge before it is stored.
- "Cannot tell" is not "another save". For an account GearScape knows, what it remembers of it decides then.
- Once another save is known for an account, or RuneLite's settings show a profile of another mode for its number, an old copy of a container never replaces what is stored. Only one read live does.
- For an account last seen as Hardcore, lower experience is not taken for another save. It is a sign to ask about (6.5).
- **A name is not an account.** Two files are joined, and a trade is moved, only where the number, the experience and the market all allow it. One check decides that for the account, its trades, its purchases, its notes and its market. Where it cannot tell, both stay as they are and the page says so. An account known by its name only keeps what is noted under that name, and nothing of it reaches another account by itself.
- **The question** comes in the same release as the withholding. An account whose market is unknown is asked once: at once when the file gives no world or position, else after ten minutes of play without proof. Until then the page says that GearScape is still finding out and lets the player choose at once. The question is asked at once too when nobody is playing. Answers: main game, Hardcore Worlds, not sure.
- **The Account page says where each account plays**, and whether GearScape saw it or the player chose it. It can be changed there, also where GearScape settled it by itself. A changed answer says which of two things it is: "it was always so", which corrects the period, or "from now on", which begins a new one.

### 5.5 History

A trade keeps the market it was made in. The market is worked out from the times of the record and the periods, so no stored trade is touched. A record that may lie in two periods has no known market and is in no sum. A running offer is cut where a period ends: the readings before and after are never one record. Changing the account's market changes no cost, no trade and no earlier result. Correcting a wrong answer changes only what rested on that answer, and is itself an event that can be undone.

## 6. GE Trade Sync

### 6.1 Notes

New folder `ge-notes`, one file per account and month, `<account>.<yyyy-mm>.jsonl`. Lines are only ever added:

- a whole line at the first sight of a session, of a world or of a file, and every hour: every filled slot, the account's number, the world, whether the player was on the surface of the map, the total experience;
- a change: the slots that changed and those that became empty, with the time of the snapshot before, so that a fill lies between two known times;
- every ten minutes without a change, and at the end of a session: that GearScape was still watching;
- once after each login or change of world: that the player was seen on the surface of the map, when they first are;
- whose save it was taken for, once that is settled, and by whom: the hiscores, a guess, or the player.

Each line holds only what a later reading needs. The account's number: whose offers they are, since one player's lines can lie under two names and a file's name does not tell every account apart. The world and the surface: which market an offer was in, since Death's Office is shared by both. The total experience: another save, or a character that began again, on the same world. The name (but for an account that has no number yet), the experience in each skill and the position itself are not needed for that and are left out.

All items are noted, not gear alone. Nothing is matched, summed or concluded here. A torn line at the end costs that line. A snapshot that says nothing new writes nothing.

RuneLite's history entries are noted the same way once they are read (release 4), since RuneLite drops them after a year or 1,024 offers.

### 6.2 The rules

Notes become offers with running totals, and a fill is the difference between two readings. The rules for "same offer or a new one", for joining two accounts' notes and for RuneLite's history are proven in a simulator against a true exchange before they are written into the app, and that simulator becomes a test. Fixed already:

1. An offer is never followed from one market period or life into another. One whose readings lie on both sides is cut there.
2. What was filled when last seen counts, in the period it was seen in. The rest is "outcome not seen", neither traded nor cancelled.
3. More filled after a crossing than before it: the extra is unsettled until the player says which market it was.
4. A finished or cancelled offer that comes back with the same numbers within 30 seconds is the same offer when something says that the exchange only looked empty: a login just before, or an offer that was running with something done, vanished with it and is back at the same price and total with as much done. Without such a sign it is a new one, since collecting an offer and giving the same order again looks the same and happens more often. Where GearScape was closed in between, it is counted once and marked.
5. A changed price or total in a running offer is marked as doubtful until it is known what "Modify offer" does to the running totals.
6. An entry of RuneLite's history is first held against every offer of the same side and item that was not seen to end, across a crossing too. If it can contain what was counted, it is that offer, and only the difference is new. If it may be one of several, nothing is added and the player is asked.
7. An entry from before 4 November 2026 is main. A later one is main when the account is. For the rest there is one question for all of them together.
8. In doubt less is counted, and it is marked.

**What a record is.** Every record, in Bank and in My Trades, is one of four, and the page says which:

| State | When | In the sums |
|---|---|---|
| confirmed | the readings leave one explanation | yes |
| may be there twice | a rule chose "a new one" where "the same" fits the readings as well | yes, with a mark and what it would be without |
| one may be missing | a rule chose "the same" where "a new one" fits as well, or the time was not watched | what was seen, with a mark |
| corrected by you | the player typed it, left it out, counted it separately, or answered a question about it | as the player said |

**What the player says stands.** No reading, restart, update, joining of two files or change of market changes a record that the player corrected, or brings back one that they left out under a new id. The correction is stored with what it is about (side, item, price, total, time), not with an id alone. Undoing it is the player's act too.

### 6.3 One trade, one place

- An offer belongs to a trade started in the app when item, market and life are the same, it was first seen after the start, and it fits what the trade still plans to buy or holds to sell. The trade then moves on by itself.
- The seen gp counts. A typed record for the same offer gives its place and stays visible as "typed by you". If the player typed first, the offer takes over when it is seen.
- If two offers or two trades fit, it counts once, is marked, and the player is asked. Time alone never makes it count twice.

### 6.4 Cost and profit

- **Moving average**, as both views use today. Times are often only spans, so first-in-first-out would pretend to know an order it does not.
- **One pool per item, market, life and place.** A place is one trade started in the app, the other flips, or the holdings. A sale takes its cost from its own place. So a flip never moves the cost of a holding, and results already shown in My Trades stay as they are.
- Held from two markets, a sale takes those bought in the market of the sale first. The player can turn that round for an item.
- Tax: 2% rounded down per item, at most 5,000,000 per item, none under 50 gp, the exempt list and bonds as today. For an old date the rate of that date. Tax of a step that may hold several prices is marked "about". Results on Hardcore Worlds are headed "before any tax", and where 2% would turn the sign the page says so.
- Sold without a known purchase: the money is known, the cost is not. Shown as "cost not known" and left out of profit.
- Used runes, food and potions are not a sale and not a loss.

### 6.5 Holdings, reset, transfer and doubt

| State | Counts in | Gets there by | Leaves by |
|---|---|---|---|
| confirmed | everything | a trade that was seen or typed | a sale, or one of the rows below |
| Holdings unconfirmed | nothing; own line with its cost | a sign of a reset, on an account that is or was Hardcore, and by nothing else | "No, I did not reset": confirmed. "Yes": lost in reset. "Not sure": stays |
| not found after the transfer | nothing; own line | a recorded transfer | a live reading or a sell offer shows it: confirmed. The player: lost at death, or used or gone |
| lost in reset, lost at death | own line, with cost, market, purchases and times kept | the player's word | undo, which gives back the state before |

What each event does. The confusion tests check every row and every pair of rows:

| Event | Holdings | Market | Question |
|---|---|---|---|
| Export missing, broken, old or switched off | as last read, with the time | unchanged | none; the status line says it |
| Restart | unchanged | unchanged | none |
| Another account | this one unchanged | unchanged | none |
| League or other mode under the same name | snapshot not used | unchanged | none; one line says so |
| Sign of a reset on a Hardcore world | unconfirmed | hardcore | about a reset |
| Seen outside for certain on an ordinary world after Hardcore | not judged yet | unknown since the last Hardcore sight | moved after a death, left without a death, reset and moved, or none |

- **A reset is never concluded by GearScape.** Lower experience on a Hardcore world, quests that are unfinished again, or a live bank without anything the books say is held raise the question. An answered sign is kept and not asked again. Rising experience confirms nothing, since a new life passes the old level too.
- **From the first sign on, what follows is a stretch of its own.** Its trades never meet the pool from before, and its results are in no sum. "Yes" makes it the next life. "No" joins it to the life before, and the results are worked out again. "Another character" keeps it apart. So an unanswered question can show no gain and no loss.
- The player can always record a death, a reset or a move without being asked. GearScape then lists the trades around that time and asks which was the first one afterwards. "I do not know" leaves those between unsettled.
- **A reset is an accounting event of its own**, never a sale, not even at 0 gp. Realised profit from before does not change. The sum lost stands on its own line.
- **A transfer** moves holdings to a new period with their cost and the market they were bought in. That is no gain and no loss. When such an item is sold in the main game, both amounts are shown, each with its market, on the line "moved from Hardcore Worlds". The sale is in no realised profit, win rate or average.
- **The death and the choice are two things.** What was carried is lost at the death, the market changes at the choice. "Died, choice not known" is a state of its own. Where the hiscores give a time of the death, the question names it, and the answer is still the player's.
- After a recorded crossing, and from the first sign of a reset, nothing read before it counts as owned. Only a container that was read live afterwards does. The bank of Quest Helper does not count until the exporter has read the bank live after it.
- **Unsettled values.** An offer that stood in its slot at the last sight before a crossing is unsettled as a whole: its trade stays in the history, its goods and coins stand only on the unsettled line, as "up to". They count neither as capital, holdings nor profit. No unit stands on two lines.

### 6.6 What the player sees

- A quiet line: "GE Trade Sync: connected to RuneLite. Last sync 12 seconds ago. 214 trades. 3 active offers. 2 not settled." With a problem it says which: RuneLite not found, no new trades, import delayed, source not available, offers switched off in the plugin, account not matched.
- "Recently registered": item, side, quantity, average price, time or span, market, source, and "about" where it is.
- **Holes are shown where they are**: "Not watched from Monday 22:00 to Wednesday 19:00. Trades from then may be missing." A total over such a time says "from the trades GearScape knows".
- What can never be seen, in plain words. Never "all trades".
- Recording runs without Premium, as gear recording does today. The pages are Premium.

### 6.7 How good it is, and how that is known

Two measures, never one: how often something is **counted twice**, and how often something is **missing**. Neither is offset by the other, and neither may get worse from one release to the next without a word in the release notes. A script in the repository works both out over fixed random courses, and a test holds the numbers. How it measures, what each figure means and the figures of 2.4.2-beta.15 stand in `scripts/ge-check/` (`README.md`, `baseline.json`), so that a later version is held against the same courses by the same method. A third figure counts what was written down of another save.

Green tests are needed. They are not proof that there are no faults, and they clear nothing legally.

There are three kinds of result, always named and never put together in one figure:

- **simulated:** made-up courses, by rules we wrote ourselves. They show that the code does what we meant, and where it guesses. They are no proof that a real evening is recorded without fault, and are not presented as one.
- **real client:** what GearScape noted of an evening somebody played, held against the game's own list of trades. There is none yet.
- **real update:** the published version installed over the one before on a fresh Windows machine, by the app's own update. It shows that the release arrives and starts with its data kept, and nothing about whether trades are recorded rightly.

Until a real-client result exists for what a page shows, no text calls the books complete, and My Trades says that they are not checked against the game yet. The test is planned in `2026-12-27-real-client-test.md`.

## 7. My Investments and Watchlist

- A purchase comes into My Investments when the player puts the item or the offer there once. Later purchases of that item follow by themselves. What was bought, not sold within 7 days and not placed stands under "Bought, not sorted", without a result.
- The quantity shown is the smaller of what the records hold and what was last read on the account. The rest stands as "used, gone, or where GearScape cannot look" with its cost, and is neither a loss nor a sale.
- "Move to" corrects a wrong place, for the offer or for the item. It changes no quantity and no gp paid. The averages of both places are worked out again and shown before the player confirms.
- Gear in use belongs to Bank. Holdings do not hide an item from flip suggestions and do not count in the win rate.
- Shown per holding: quantity, average cost, market, value now, unrealised result after tax, break-even price, realised result, time held, outlook where there is one.
- Only the player's choices and notes are stored, no quantities or prices.
- Watchlist: items the player follows, per market.

## 8. Coming updates

- A checked list ships with each release, written during the release from Jagex's own pages and checked by a second model against the source. No work for the owner.
- An entry says what Jagex states, in our own words, with date and link, and apart from that GearScape's own view: which items, why, what could push the price up and what could push it down. Confidence follows the link: **named** as an ingredient or change, **follows** from what is named, or **weak**. No arrow, no score.
- Status: confirmed, proposed, polled, speculation, rumour. With official sources only, "rumour" stays empty and is not shown.
- An entry is marked after 45 days without a check and gone after 120, or 14 days after its window. The app works that out by itself.
- The app may read Jagex's posts on Steam to say "an official post of 20 October names Twisted bow, which you follow". Title, date and link only, and that GearScape does not judge the effect.
- No scheduled job, no model in operation, no reading of Jagex's own site by the app.

## 9. Outlook

### 9.1 What is shown

- **Three scenarios** for 30, 60 and 90 days: the low end, unchanged, and the high end of the range that prices moving like this one mostly stayed within. Each with the result after tax at the player's own cost.
- **How often it held**: the share of the item's own group (under 1m gp, or 1m and up) for that horizon, with the newest calendar year beside it and the date it was measured. Where fewer than 78 in 100 stayed inside, the same line gives the share that ended below.
- **Break-even** after tax, and where it lies in the range.
- **Warning** after a rise of half or more, with its comparison: 57 in 100 had lost over 10% three months later, against 33 in 100 of the others.
- **No chance of profit.**

### 9.2 An item with a linked update

Scenarios in words take the place of the figures: it comes as Jagex states; it is delayed, changed or voted down; the price has moved already. Each says what would push the price up and down, with "in our test about half of such items stayed inside the usual range, and a third ended below it". Break-even and the warning stay.

### 9.3 When there is none

Another market than `main`; no price on the last 3 full days; under 50 gp; too few days; under 20M gp traded a day; the bond; a last day 10% or more off the week's median ("price is not settled today"); steps in the data other than one day. Each has its own words. With a list of updates last checked more than 45 days ago the range has no share beside it; more than 120 days ago there is no range.

### 9.4 Accuracy page

Per calendar year and group: inside, below, above, the number of separate periods, the worst start dates, and the width beside a plain baseline (one fixed percentage for all items that holds as often). GearScape also notes that an outlook was shown: day, item, market, version of the method, no price. When it falls due the result is worked out and kept. Old constants stay in the code under their version.

### 9.5 Before any ranked list

All of these, on data the method was not developed on, after tax, with real spreads:
1. more than half of the picks in profit in every full calendar year tested, at least three years;
2. better than the median of all items that pass the same limits, and better than simply holding, in every year;
3. at least 12 separate periods, and the lower end of the 95% range above both baselines, periods drawn as blocks;
4. at least 20 different items among the picks and no more than a quarter of the profit from one item or one month;
5. filled at prices and volumes that were there;
6. the whole test repeated by someone who did not make it, with a check for look-ahead.

No method tested so far is near this.

## 10. Alerts

Off until the player turns them on. Only for a settled market. At most one notification a day, and the same thing at most once in 30 days.

Told: a followed item reaches the price the player set; a holding reaches its break-even price after tax; the price was below the low end of the range that was shown for three full days in a row; a new or changed entry about a followed or held item. Never told: a changed range, a warning that switches on or off, a refusal, or anything resting on an unsettled market or an unconfirmed holding.

## 11. Order

| Release | Holds | Needs |
|---|---|---|
| 1. Safe recording | Both exporter folders; the finished offer counted twice; notes of all Grand Exchange offers in the background | nothing |
| 2. Right market | Section 5: market file, gate, question, other saves kept out, account by number, records and sums by market, corrections that stay (6.2), Wilderness, gp per hour, the check file for the real-client test (6.7) | nothing |
| 3. Trades register themselves | Rules, positions, Bank and My Trades from them, Start Trade that follows by itself, status line, recently registered, holes | 1, 2 |
| 4. Older trades | RuneLite's own history, for accounts that are main | 3 |
| 5. Hardcore accounts | Reset, transfer, unsettled values, Hardcore prices for value with the age of the last trade | 3 |
| 6. Investment Research | My Investments, watchlist, outlook, accuracy page, the checked list of updates | 3 |
| 7. Coming updates and alerts | The page, Steam notes, alerts | 6 |

Recording comes first, because what is not noted now can never be made up later. Each release is public, goes through the `release` workflow and its real update test, and is useful alone. Until release 5, trades of a Hardcore character are kept and left out of every sum.

## 12. Risks

| Risk | What is done |
|---|---|
| Ordinary players lose prices because the market is thought unknown | Players with the exporter are settled at the first sync, since every file is read again at each start. The others are asked once, on the page where the price is missing. A test counts who is asked. |
| A world list that has aged | Ordinary worlds prove `main` for 60 days only; settled accounts keep their market |
| A trade counted twice | Simulator with random runs as a test, against the true exchange; less rather than more in doubt |
| "Modify offer" behaves unlike what we think | Marked as doubt until somebody has looked at it in the game |
| RuneLite or the exporter changes format | Both folders, schema check as today, a status line that says so, the notes keep what they have |
| A false reset or transfer | Never concluded, always the player's word, can be undone |
| Figures in Bank change when positions take over | Old and new worked out side by side in tests on made-up books; differences explained in the release text |
| The notes grow | About 150 bytes a change and 1,100 for a whole line, at most one line a snapshot, files by month. Heavy flipping makes about 60 KB an hour, 400 KB at the very most. |
| Where the world numbers come from | Read by hand from Jagex' public world list and two news posts, written down as facts: number, kind and dates only. Jagex' terms speak of personal, non-commercial use, so use in a paid app is not cleared. Accepted by the owner on 27 December 2026 as legally unsettled, for this list only; sources, dates and bounds are in `docs/DATA-SOURCES.md` |
| The price service's terms | Not confirmed for commercial use; the sources and their terms are written down |

## 13. Not tested, and said so

- No real Hardcore file, transfer or reset has been seen by us.
- Mobile and offline trades have not been tracked in a test with the real game.
- What "Modify offer" does to the running totals, how long slots look empty after a login, whether an offer that ended while logged out reaches RuneLite's history, and whether the gp of a sale is before tax.
- A logged-in client is never automated. These can only be settled by a person who plays, by the plan in `2026-12-27-real-client-test.md`.
- What a transfer does to offers. A character that GearScape first sees in the main game counts as a main from the start, with everything that is on record or stands in its slots. Did it come from Hardcore Worlds before that, those purchases stand in the wrong market until the player says that it moved. Where GearScape knew the character on Hardcore Worlds, an offer that could be of either market is unknown.
- A League played wholly while GearScape was closed, on another computer or under a name without a number, is not noticed.
- Where Death's Office lies on the map, and that it lies within one region. Its place was worked out from a published map and not checked in the game. No rule hangs on it (5.2), and the test with a real client has a step for it.

## 14. Acceptance criteria

**Recording (release 1)**
1. With the plugin's files in the old folder, in the new one, or in both with either newer, the newest snapshot of each player is used, and an unchanged file is not read again.
2. A finished offer that stands there again after a login that showed the whole Grand Exchange empty for up to 30 seconds is one purchase. The same order given again after the first was collected is two.
3. From the notes alone the state of every slot at every snapshot can be worked out again, exactly: with restarts, changes of world, gaps, a full disk and a torn last line.
4. A snapshot without news writes nothing. A failed write loses no quantity and no gp.

**Market (release 2)**
5. For an account whose market is not `main` there is no main-game price, value, gp per hour, plan, alert or stored sum anywhere. One test for each function that shows a price; the source is checked for paths around the gate; services without `marketOf` throw.
6. A main character that visits a Hardcore world, hops to an unlisted world or stands in Death's Office keeps every record, every running offer and its prices.
7. The market of a trade survives a restart, an update, a rename, the joining of two files, and a day spent in the version before.
8. Two accounts of different markets side by side, also with names swapped between them: neither price, trade, bank, holding nor alert of one is ever seen in the other.
9. A world with an unknown flag, a missing world and an unlisted world never settle an account as `main`.
10. Changing or correcting a market leaves cost, trades and earlier results as they were, except what rested on the corrected answer.
11. With the rule on, no Wilderness setup is given without a price check.
12. An ordinary main account on an ordinary world, with prices loaded, sees no question and no change. Without a position, at one spot, or without the exporter it is asked once and has its prices back at once.
13. A League played between two sessions, with a restart in between, changes nothing of the account, its bank included.

32. An account with a number is known by it after a restart, a rename and a change of account. A snapshot without a certain number is given to no account but the one of that name, and to none at all where two could be meant. Names swapped before and after RuneLite saved its settings mix nothing.
33. Every rule about the market is tested twice: settled by GearScape, and chosen by the player. A wrong choice, and its correction, each give the figures that the right answer would have given from the start; "from now on" changes no earlier result.
34. A reading from before a change of market and one from after it are never in the same offer, the same sum, the same average, the same buy limit or the same price history, whichever of the two is read first.
35. What the player corrected (left out, counted separately, typed, not for sale, price forgotten) is the same after 1,000 further readings, a login with empty slots, a restart, an update, the joining of two files, a change of market and a day in the version before.
36. The script of 6.7 gives both measures, and neither is worse than in the release before.
40. Replacing the list of worlds by a newer one changes no period, no trade and no earlier result. A snapshot more than 60 days newer than the list proves no main game.
39. The shipped list of worlds holds for each world its number, its kind and dates, and no other field; a test holds that. A market that is unknown or contradicted gives no price and no advice on any page, and the player can choose and overrule it by hand in every state.

**Trades (releases 3 and 4)**
14. 1,000 at 500, filled 300 at 500, 400 at 498 and 300 at 497, gives three fills, 498,300 gp and the right average.
15. In the simulator no run ends above the truth in quantity or gp. While GearScape is open throughout, 100% of quantity and gp for every offer that shows in at least one reading. Every offer that is short or missing lies in a time marked as not watched, or carries a mark. The share found when closed now and then is reported with each release and may not fall. Runs hold restarts, broken files, renamed accounts, going back a version, both sources, two history entries for one cancelled offer, modified offers, repeated identical orders and two clients.
16. One purchase typed 0, 6, 8 and 30 days before and after it is seen, in one fill or three, with a rounded price, counts once with the true gp.
17. The result of every trade finished before the update is the same to the gp after it, and the same in My Trades, Bank and My Investments.
18. After any time not watched, the list and every sum over it say so, also after a restart.
19. An import of 600 history entries into a new main installation counts all of them.

37. Every record is in exactly one of the four states of 6.2. In the simulator, of the records that are wrong, none is called confirmed without that being counted and reported as a measure of its own.
38. No page, notification or release note calls the books complete before the real-client test has passed for what it shows.

**Reset, transfer and doubt (release 5)**
20. Every row of the event table in 6.5 and every pair of rows gives what the table says, for holdings, market and question. A question that the table does not name is a failure.
21. Until a question about a reset is answered: no gain, no loss, nothing from before counted as owned.
22. After a reset: cost, market, purchases and times of the old life unchanged, realised profit unchanged, the loss on its own line, no part of it in the new life's average. Undone, everything is as before.
23. After a transfer, and after every later sale of a moved item, realised profit in both markets is what it was before.
24. Unsettled coins, goods and offers are in none of: capital, holdings, profit. No unit stands on two lines.

**Investment Research (releases 6 and 7)**
25. The range in the app is that of the tested module to the last gp. Every refusal in 9.3 has a test, also with the clock moved 46 and 121 days ahead.
26. No page shows a chance of profit, a ranked list, a direction taken from news, or a share better than that of the item's own group.
27. Every entry about an update has a date and a link that opens.
28. On made-up prices that swing around a limit for 60 days, each alert comes once.
29. 5,000 bought and 2,000 left in the bank: value and result for 2,000, realised profit unchanged.

**All**
30. The files of the version before still open, and going back a version loses nothing that version wrote.
31. The public update test passes for the release, read and not assumed.

## 15. What the owner added on 27 December 2026

- Simulated courses are no proof of faultless recording, and both ways of being wrong are measured (6.7).
- Four states of a record, and corrections by the player that nothing overwrites (6.2).
- The account number wherever there is one, and no guessing where there is none (5.4, criterion 32).
- Automatic and chosen market, wrong choice and correction tested alike; no mixing over a change of market (criteria 33 and 34).
- A controlled test with a real client after releases 1 and 2, and no claim of complete books before it (6.7, 13, criterion 38).
- The list of worlds may ship, as a bounded risk that is knowingly accepted and legally unsettled: number, kind and date only, sources documented, the player's own choice kept, unknown never the main market (2, 5.2, 12, criterion 39, `docs/DATA-SOURCES.md`). Later updates of it are covered while the sources and the three fields stay the same, each update is documented, the 60 days are enforced and no earlier trade changes by itself (criterion 40). No entry rests on the wiki.
- Simulated tests, tests with a real client and the real update test stay three kinds of result. Green tests are needed, and are neither proof of no faults nor legal clearance (6.7).
- The figures of the version before are locked with the method written down, so that later figures can be compared with them (6.7, `scripts/ge-check/README.md`).
- Whose save it is, which market, and the player's corrections are tested thoroughly on controlled data before a release. That a real client can only be tried on a public version exempts none of it.
- Death's Office stays an unconfirmed assumption until it is checked in the game, and nothing is built on it as a fact (5.2, 13).

## 16. What the reviews changed

- Notes of what is seen come first and are never changed. The first version stamped offers with a period kept in another file; a crash, an undo or the version before could leave them pointing nowhere.
- Pools have a place. One pool per item turned a losing flip into a gain of 45,000 gp in a run.
- A question about a reset opens a stretch of its own. Without that, a run showed a gain of 727,273 gp that never happened.
- The market question ships with the withholding, "known before 4 November" is read from RuneLite's history, since GearScape itself keeps no such date, and Death's Office is told by the map, not by one number.
- A finished offer that comes back is the same for 30 seconds after a login, not for ever.
- Scenarios, alerts, results per year and holes in the history were missing or only named.
- Recording and the folder fix moved to the front, older trades no longer wait for Hardcore accounts, and the checked list of updates comes with the outlook.
