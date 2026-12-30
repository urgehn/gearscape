# Data from outside, its terms, and accepted risks

GearScape uses a few sources of data that are not its own. This file says for each one what is taken, where it comes from, what its terms say as far as we have read them, and where the owner of the project has knowingly accepted a risk that is not legally settled.

Nothing in this file says that a use has been cleared, approved or agreed with anybody. "Accepted" means that the owner decided to go on in knowledge of the risk. It is not legal advice.

A new source, a further field from a source named here, or a new way of collecting needs the owner's decision first, and an entry here.

## Accepted risks

### The list of worlds

| | |
|---|---|
| Status | **Knowingly accepted by the owner, legally unsettled.** Accepted on 27 December 2026. Not approved by Jagex and not cleared with Jagex. |
| In the app from | Release 2 of the Grand Exchange work, "the right market". |
| What is shipped | For each world whose kind could be told: its number, its kind, and the dates from and until which that kind holds. The kinds are GearScape's own two: ordinary and Hardcore Worlds. A world that proves nothing, or whose kind could not be told, has no row. |
| What is not | No description or activity text of a world, no picture, no logo, no player count, no address, and no other material of Jagex. |
| What it is for | Telling a character on Hardcore Worlds from one in the main game, so that a Hardcore account never gets prices and trade advice from the wrong market, and so that not every player has to be asked. |
| How it is collected | Read by hand and written down as facts. The app downloads no list of worlds, and no program collects one on a schedule. |

**Sources and dates.** Every reading is entered here with its date.

| What | Source | Read |
|---|---|---|
| Which numbers exist, and the flags of each | Jagex' public list of worlds for the game client | 26 December 2026, 21:15 UTC, 27 December 2026, 02:04 UTC, and 27 December 2026, 23:00 UTC. The three readings agree in every number and flag. |
| The worlds that opened as Hardcore Worlds, and when | Jagex' news post of 4 November 2026 on the launch of Hardcore Worlds | 27 December 2026, and again on the same day at 23:00 UTC, unchanged |
| The nine worlds that stopped being Hardcore Worlds, and when | Jagex' news post of 16 December 2026 | 27 December 2026, and again on the same day at 23:00 UTC, unchanged |
| That world 628 is a Hardcore world, and from when it counts as one | Jagex' public list of worlds for the game client, where it carries the flag of a Hardcore world | All three readings. Its start is our own first reading, 26 December 2026, 21:15 UTC. |
| Which numbers exist, as a second reading beside the list for the game client | Jagex' public web page that lists the worlds. Nothing of its text is in the app. | 27 December 2026, 02:01 UTC and 23:00 UTC. Both show the same numbers as the list for the game client. |
| What each flag is called | RuneLite, `WorldType.java` at commit `188cf9ea` (BSD 2-Clause) | 27 December 2026 |

A world counts as ordinary where its flags name nothing but membership or a skill total, and no post of Jagex names it as a Hardcore world. 19 worlds carry another flag, such as Deadman, speedrunning, PvP, high risk or Last Man Standing. What save those are of was read only in RuneLite's `RuneScapeProfileType.java`, which the owner has not approved as a source. So nothing of that file is in the list, and the 19 worlds have no row.

An ordinary world counts as ordinary from 4 November 2026, 11:00 UTC, because the launch post names every Hardcore world. That start is inferred from the post. It was not read from the list of worlds.

No source of Jagex that was read says when world 628 became a Hardcore world, and only the wiki gives a day. So it counts as one from our own first reading and proves nothing before that. The nine worlds that stopped being Hardcore Worlds count as such until 16 December 2026, 00:00 UTC, the start of the day the post names, since it gives only the day.

No entry rests on the Old School RuneScape Wiki. A world whose kind only the wiki could tell is left out, and a world that is not in the list proves nothing. That goes for a few PvP worlds too, which are open in every other week only and were not open at any of the readings.

**How the list is made.** `scripts/data/build-world-list.mjs` makes the list the app ships, `src/shared/market/worldList.js`, from the facts in `scripts/data/worlds.json`, and refuses a row with any field beyond number, kind, from and until. A test holds each row of both files to those four fields. A world whose kind proves nothing has no row.

**Keeping it current.** The list ages: 60 days after it was read it places no world any more, and the app holds to that. How old it is, the app judges by the time a server gave in an answer it asked for anyway, never by the computer's clock alone, which can be set back. Where no server has answered yet, or the two differ by more than ten minutes, the list counts as too old. So the list is read again by hand before later releases. The owner confirmed on 27 December 2026 that the acceptance covers such updates without a new decision for each, as long as all of this holds:

- the same sources as above are used;
- the list still holds only number, kind and date;
- each update is entered in the table above with its source and the date it was read;
- the 60 days are enforced;
- an unknown or contradicted market never gives prices or trade advice;
- an update never changes earlier trades by itself.

A new source, a new field, collecting by a program, or a use that differs in substance needs a new decision by the owner.

**The terms.** Jagex' Terms & Conditions, dated March 2026 and read on 27 December 2026, license Jagex' products, which by their own definition include its websites, for personal and non-commercial purposes (section 6). They allow the materials on them, data among them, for personal and non-commercial use only (section 7). GearScape has a paid part. Jagex has not been asked and has given no permission. Whether writing down which world number is of which kind needs permission has not been settled by anybody.

**The bounds of the acceptance**

- It covers this list only: number, kind and date.
- No copied descriptions, pictures, logos or other material of Jagex.
- The source and the date of the entries are documented, here.
- The player can always choose the market by hand and overrule what GearScape concluded.
- An unknown or contradicted market is shown as unknown, without prices and without trade advice. The main market is never used as a fallback.
- It is no general acceptance of commercial use of Jagex' data, and none of sources to come.
- What is collected, and the licence risk, are not widened without a new decision by the owner.

### Grand Exchange prices

| | |
|---|---|
| Status | **Knowingly accepted by the owner, legally unsettled.** Accepted for GE Trading in December 2026 and for Investment Research on 26 December 2026. Not cleared with those who run the service. |
| What is fetched | Current prices and the list of items, averages over five minutes and over one hour, and the price history of single items, from the real-time price service of the Old School RuneScape Wiki, which Weird Gloop runs. |
| How it is kept | Current prices and the list of items: one copy on disk each, overwritten. The averages, those of an hour of the day before and of 30 days before among them: in memory only. Price histories: in memory, for at most 50 items. Nothing is recorded over time, and nothing is passed on. |
| When it is fetched | When a page needs it, and for the trade alerts, which are on unless the player turns them off: every 15 minutes, or as the player sets, while GearScape runs, for an account of the main market with premium. A look fetches what the GE Trading page fetches, with the hours of the day before, the histories of at most eight items that fell and of the items checked for a flip (at most 36 at a time), and the picture of an item an alert is about, which is held in memory. What a look found is gone when GearScape closes. |
| The terms | Commercial use is not confirmed by those who run the service. |
| The bounds | Recording market data over time is not accepted and is not built. The acceptance covers this price service only. It does not cover Jagex' own price feed or any other source. |

### What the check of GE Trading rests on

GE Trading recommends an item only if the same trade would have worked in most tries over the item's last week. How strict that check is (`src/shared/trading/rules.js` and `confidence.js`) was set by walking it forward over the real prices of the week to 30 December 2026: at ten moments it was given only what was known by then, and its trades were followed for the next twelve hours. Of 849 checks 210 led to a trade. They were expected to bring 4.40M gp and brought 4.24M. 158 of them bought something, and nine in ten of those made a profit. The worst lost 50K.

What that does not show: it is one week of one market, mostly of the same cheap items, and the limits were chosen with that week in view. The averages of an hour are no order book, so nobody knows whether an offer at that price would have been met. The figures are no promise, and the app makes none.

Trades that are held for a day or longer did worse in the same test and are not recommended.

## Rules that are not risks

- **Text of the Old School RuneScape Wiki** (CC BY-NC-SA 3.0) is not shipped and is not in this repository. Facts are described in our own words. See `scripts/data/EVIDENCE.md`.
- The other hosts GearScape talks to, and what it reads from the player's own computer, are listed in the README under "What it reads, and what it doesn't".
