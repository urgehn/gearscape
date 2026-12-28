# Test with a real RuneLite client

Everything GearScape says of recorded trades rests on made-up courses so far. This is the plan for holding it against a real evening of play. It runs when releases 1 and 2 are out, and before the rules of release 3 are final, since it answers questions those rules hang on.

## Bounds

- A person plays, on their own account, with the public version of GearScape and their own RuneLite. No program logs in, clicks or types in the game.
- Nobody but GearScape reads the RuneLite folder. Nothing is sent anywhere by the app.
- What leaves the app is one **check file**, saved by a button in Settings, where the player wants it. It holds two things of the time between two moments the player picks, at most seven days apart. The readings: what stood in the slots of the Grand Exchange at each look GearScape noted, with slot, side, item, price, total, done, gp, state, minutes since the first moment, the kind of world (ordinary, Hardcore, another save, or not known), whether the reading began a login or a run of GearScape, whether GearScape took it for the account's own save, and the times GearScape was closed. What stood in the slots at the first moment is the first reading. And the records: the offers Bank wrote down in that time, each with how sure Bank is of it (confirmed, may be there twice, may be short, corrected by hand). With the readings alone the test would try a replay of the looks and not the app. Accounts are 1, 2 and so on. Of an account the player hid or removed there is only the number of readings that were left out, and the file says how many lines of the notes could not be read. It holds no name, no account number, no experience, no world number, no date, no folder and no id of a record.
- The player keeps a list beside it: what the game itself showed. `scripts/ge-check/compare.mjs` holds the two against each other on the player's computer and prints counts and the kinds of difference, no items and no sums. Those counts are what goes into a report.

### How the list is written

A text file with a line for each offer: side, item, how many, and the gp in all, with a semicolon between them.

```
# step 1
buy;Shark;100;70000
# step 5, the coins in the collection box
sell;Shark;100;68600
```

- The side is `buy` or `sell`. The item has the name the game gives it. The numbers are whole and written with digits alone: `70000`, not `70 000` or `70k`.
- How many is what was bought or sold, not what was asked for. An offer that was cancelled with nothing done has no line.
- The gp of a purchase is what was paid. The gp of a sale is the coins that came into the collection box, so after the tax.
- Every offer has a line of its own, also when the same order was given again, and also when GearScape was closed or the offer was given on mobile. The list says what was done, not what GearScape could have seen.
- Two lines can be exactly alike, and both stay. The script says how many there are: where one of two such offers is there twice and the other was missed, it cannot see it.
- With two accounts a fifth field says which, as in `buy;Shark;100;70000;2`. The number is the one the check file gives the account, so it is looked up there when the file is saved: open it in a text editor, search for an item only one of the two traded, and take the number at the nearest `"account"` above it. It need not be 1 for the one that was played first, since an account GearScape had looked at before the first moment can come before it. A line without the field is of account 1.
- A line that begins with `#`, and an empty one, is passed over.
- An offer that already stood in a slot at the first moment, with something done, has a line too, with all that was done of it. The second moment is picked after every offer is over and collected, and the check file is saved then: what is still running goes on in Bank's records and not on the list.

The script names a line it cannot read by its number. Such a line is in no figure, so it is put right first.

## The truth it is held against

The history of the Grand Exchange in the game, and the coins in the collection box for each sale. Not RuneLite's own history: that is a source to be tested too.

## The steps

Cheap goods, small sums. Each step says what it settles.

| # | What the player does | What it settles |
|---|---|---|
| 1 | Buys at a high price, collects at once | an offer that is done between two readings |
| 2 | Gives a large order at a low price, cancels it when a part is bought | partial fill, cancelling, the gp paid |
| 3 | Changes the price of a running offer ("Modify offer") after a part is bought | what it does to the running totals |
| 4 | Buys, collects, and gives the very same order again in the same slot at once | the rule that may count too few |
| 5 | Sells goods worth 50 gp and more each | whether the gp of a sale is before or after tax |
| 6 | Changes world with an offer running | slots that look empty for a moment: the rule that may count twice |
| 7 | Logs out with an offer running and comes back when it is done | what a login shows of an offer that ended meanwhile, and whether RuneLite's history has it |
| 8 | Closes GearScape during an offer and opens it again | the hole, and that it is shown |
| 9 | Gives, completes and collects an offer on mobile | that it is missing, and that the page says so |
| 10 | Logs in to another account and back | that no trade changes account |
| 11 | Restarts the computer or both programs, then step 1 again | that the account is known again |
| 12 | Stands in Death's Office and walks from wall to wall, then leaves it | that GearScape settles no market from the office, wherever it lies on the map, and keeps what it had |
| 13 | Only when a League or another temporary mode is open, and only if the player wants to: logs in to it with the same character, plays ten minutes, buys something cheap, and logs in to the main game again | that nothing of it is counted; how soon RuneLite's settings name a profile of the other mode, which GearScape takes as its sign and which is an assumption until then |

Beside the steps: an evening of ordinary trading, with the same list kept.

A character on Hardcore Worlds is needed to test steps 1, 6 and 10 there. Without one, the market is tested on made-up files only, and reports say so. A transfer or a reset is not asked of anyone.

## What is reported

Two measures, never set off against each other: offers GearScape counted **twice**, and offers it **missed**. Beside them: quantity or gp that differs, offers under a wrong account or market, records called confirmed that were wrong, and holes that were not shown.

A result always says: real client, version, date, number of offers, which steps were done. It stands beside the simulated figures in a table of its own and is never added to them.

## When it has passed

- Steps 1, 2, 4, 5, 6, 10 and 11: every offer once, on the right account, with the quantity and gp of the game.
- Steps 3 and 7: what happens is known, and the rule in the app follows it.
- Steps 8 and 9: what GearScape could not see is shown as a hole.
- Step 12: the market shown on the Account page is the same before, in and after the office.
- Step 13, where it was done: no purchase, no bank and no experience of the other mode is in the account. Where it was not done, the report says that no other mode was tested with a real client.
- The ordinary evening: nothing twice, nothing missing outside a shown hole.

One evening shows that the ordinary cases work. It cannot show how often a rare one goes wrong, and the report says that. Until it has passed, no page and no release note calls the trades complete, and My Trades says that they have not been checked against the game.

Whatever differs becomes a course in the simulator before the rule is changed, with other numbers than the player's.
