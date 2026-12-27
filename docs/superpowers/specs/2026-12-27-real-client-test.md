# Test with a real RuneLite client

Everything GearScape says of recorded trades rests on made-up courses so far. This is the plan for holding it against a real evening of play. It runs when releases 1 and 2 are out, and before the rules of release 3 are final, since it answers questions those rules hang on.

## Bounds

- A person plays, on their own account, with the public version of GearScape and their own RuneLite. No program logs in, clicks or types in the game.
- Nobody but GearScape reads the RuneLite folder. Nothing is sent anywhere by the app.
- What leaves the app is one **check file**, saved by a button in Settings, where the player wants it. It holds the readings of the Grand Exchange between two times the player picks: slot, side, item, price, total, done, gp, state, minutes since the start, whether the world was an ordinary or a Hardcore one, logins, and the times GearScape was closed. It holds no name, no account number, no experience, no world number, no date and no folder.
- The player keeps a list beside it: what the game itself showed. `scripts/ge-check/compare.mjs` holds the two against each other on the player's computer and prints counts and the kinds of difference, no items and no sums. Those counts are what goes into a report.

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
- The ordinary evening: nothing twice, nothing missing outside a shown hole.

One evening shows that the ordinary cases work. It cannot show how often a rare one goes wrong, and the report says that. Until it has passed, no page and no release note calls the trades complete, and My Trades says that they have not been checked against the game.

Whatever differs becomes a course in the simulator before the rule is changed, with other numbers than the player's.
