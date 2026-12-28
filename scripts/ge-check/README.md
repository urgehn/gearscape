# What Bank counts twice and what it misses: the measure

GearScape writes down Grand Exchange offers from the snapshots the exporter plugin leaves on disk. A snapshot shows the eight
slots as they are at one moment, so the app has to work out which offers are new and which it has seen before. Sometimes it
is wrong in one of two ways: it counts one order twice, or it takes two orders for one and misses the second.

This folder measures how often each happens, on made-up evenings, so that one version of the rules can be held against
another.

## What it is, and what it is not

It is a **simulation**. Every course is invented, and so is how often each thing happens in it. The figures say how a version
of the rules does on these courses. They are comparable between versions measured on the same courses, and for nothing else.

It is not a statement of how often Bank is right for a player, and it is not proof that the records are without fault.
GearScape keeps three kinds of result apart and never passes one off as another:

| Kind | What it shows | Where |
|---|---|---|
| Simulated | How the rules do on invented courses | this folder |
| Real client | What the app recorded against the game's own trade history, for a person playing | `compare.mjs`, at the end of this file, and `docs/superpowers/specs/2026-12-27-real-client-test.md` |
| Real update | That an installed version updates itself to the new one | the `update-check` job of a release |

## A course

`courses.mjs` makes them. A course is the truth of an evening (every order given, and how much of it was bought or sold in
the end) and what the plugin's file showed of it, look by look. `randomCourse(seed)` gives the same course for the same seed.

In one course there are eight slots and 60 looks. The player:

- gives orders out of a short list, so that the same order often comes again in the same slot, which is what is hard to tell;
- has them fill at once, in part, later, or never; cancels some; collects them one by one or all at once;
- changes world and logs in again. No file comes for a while, and then the slots look empty for up to three looks,
  sometimes one of them longer than the rest;
- stands still, so that a look comes only every 75 to 125 seconds instead of every 3 to 8;
- goes away for ten minutes to eight hours, trading elsewhere meanwhile or not;
- closes GearScape and opens it again;
- looks into another save of the same name (as a League is), which has less experience and offers of its own.

Items that are no gear are traded too. Bank does not write them down, and they are not counted.

A **calm** course (`--calm`) has none of the rough parts: every change is seen. An order leaves its slot only after a look
showed how it ended, and a slot is filled again only after two looks in a row showed it empty. On calm courses the measure
has to find nothing, and a test holds it to that.

What the courses assume about the client was read from the plugin's and RuneLite's source and from the app's own tests. It
was not measured on a running client: how often a file is written, how long the slots look empty after a login, what a
phone leaves behind. The real client test is there to check these.

## How a course is played

`measure.mjs` hands every look to the watch the app itself runs (`createGearWatch` in `src/main/portfolio/watch.js`), with
the book kept in memory. A restart starts a new watch over the same book. The player's experience never moves and the
hiscores answer nothing, so only the experience tells the account from its other save.

Up to 2.4.2-beta.15 the watch told the two apart itself. Later versions have a judge for that, which also knows the number of
the account and the kind of the world. It is not measured here. The measure tells them apart by the rule of beta.15 for every
version, so that all of them are held against the same looks, and `foreign` says nothing of how well the judge does.

## What is counted

Only orders of gear with something bought or sold count, and only the records Bank counts: one the player left out is as
good as not there.

A record and an order belong together when the record stood in its slot at a look that showed the order with something
done. A record is the record of the first order it showed.

| Figure | Meaning |
|---|---|
| `offers` | The orders with something done |
| `twice` | The records of an order beyond its first |
| `missing` | The orders that have no record of their own: no look showed them, or they were taken for the order before |
| `missingWatched` | Those of the missing that a look did show with something done |
| `foreign` | The records that showed no order of the account at all, as one of another save is |
| `coursesWith…` | In how many courses the fault was found at all |

Since 2.4.2-beta.16 Bank says how sure it is of a record. `marks` holds that against the truth, and is null for a version that
says nothing of the kind:

| Figure | Meaning |
|---|---|
| `confirmedTwice` | The records of an order beyond its first that are called confirmed |
| `confirmedMissing` | The orders a look showed that were taken for another one, where that record is called confirmed |
| `twice`, `missing` | The records marked as possibly twice, and as possibly short |
| `twiceBesideRight`, `missingBesideRight` | Those of them that are right after all. The player is asked for nothing there |

With `--corrects` the player looks into Bank after one look in twelve, and leaves out what is there twice at that moment. They
know what they traded and press on nothing else. A record that looks like one they left out may be left out with it
(`src/shared/portfolio/repeats.js`), and `corrections` says what comes of that:

| Figure | Meaning |
|---|---|
| `presses` | The records the player left out |
| `leftOutByRule` | The records that were left out with those |
| `leftOutWrongly` | The orders without any record that counts because of that rule |

The quantities and the gp are taken over each knot of records and orders that belong together, because nothing says which
part of a record is of which order:

| Figure | Meaning |
|---|---|
| `quantityTwice`, `gpTwice` | What the records of a knot hold beyond all that the looks showed of its orders |
| `quantityMissingWatched`, `gpMissingWatched` | What the looks showed beyond what the records hold |
| `quantityMissing`, `gpMissing` | That, and what was done while no look showed it |
| `quantityForeign`, `gpForeign` | What the foreign records hold |

**The measures are never added together or set off against each other.** One order counted twice and another one missed
are two faults, also where the sums come out right by chance. No figure holds a total of faults.

### Reading them

- `twice`, `missingWatched` and `foreign` are what the rules decide. A later version is held against these.
- The rest of `missing` is what no snapshot showed: an order given, filled and collected between two looks, or while the
  player was on a phone. No rule over snapshots can find it. It says how much the snapshots leave out on these courses,
  and only a source other than the snapshots can bring it down.
- A double and a miss that meet in one record show in the counts and not in the quantities. That is why both are kept.

## Running it

```
node --no-warnings scripts/ge-check/measure.mjs --seed 1 --courses 2000
node --no-warnings scripts/ge-check/measure.mjs --seed 1 --courses 200 --calm
node --no-warnings scripts/ge-check/measure.mjs --seed 1 --courses 2000 --corrects
node --no-warnings scripts/ge-check/measure.mjs --seed 1 --courses 2000 --json
```

The first line of what it prints says that it is a simulation. Keep that line wherever the figures go.

## The baseline

`baseline.json` holds the figures of the version before, with the version, the commit they were taken on, and a digest of
the courses. It was written by the measure itself, on the unchanged code of that version:

```
node --no-warnings scripts/ge-check/measure.mjs --write-baseline --version 2.4.2-beta.15 --commit 52daba2
```

It holds three runs: seed 1 over 2,000 courses, which the tests play again, and seeds 1 and 2 over 20,000 courses each,
which are the figures to go by. Two seeds, so that it can be seen how much a figure moves by chance alone.

`test/scripts/geMeasure.test.js` holds the measure to account: that it counts what it says on courses written by hand,
that it finds nothing on calm courses, that the courses are still the ones the baseline was taken on, and that the figures
stand.

## Holding a later version against it

1. Measure the new code with the same seeds and the same number of courses.
2. Compare `twice`, `missingWatched` and `foreign`, and their quantities and gp, each by itself. None may be worse than the
   baseline. A gain in one does not pay for a loss in another.
3. Say that the figures are simulated, wherever they are given.

When a version changes what the watch is handed, the measure has to go on driving every version it has a baseline of.
Otherwise the baseline cannot be taken again.

## When the courses change

The courses are the yardstick. If one number in `courses.mjs` changes, the test of the digest fails, and every figure
measured before is void. Take the baseline again on the code it is of, with the courses as they are now:

```
git worktree add ../gearscape-beta15 v2.4.2-beta.15
node --no-warnings scripts/ge-check/measure.mjs --src ../gearscape-beta15/src --write-baseline --version 2.4.2-beta.15 --commit 52daba2
```

Never type a figure into `baseline.json` by hand.

## Holding the app against a real client

`compare.mjs` is the other kind of result: a real client, and no simulation. It holds the check file GearScape saves in
Settings against the list a player kept of what the game itself showed. How the test is run and how the list is written
stands in `docs/superpowers/specs/2026-12-27-real-client-test.md`.

```
node --no-warnings scripts/ge-check/compare.mjs gearscape-check.json list.txt --gear "Twisted bow"
```

It gives two results, on lines of their own and never added:

- **The notes**: the readings of the file, played through the same watch as the courses, with every item counted. It says
  what GearScape saw and what the rules make of it.
- **Bank**: the records of the file against the gear on the list. It says what the app itself wrote down. The file holds
  names alone, so an item is gear where Bank has a record of it, or where `--gear` names it. Name the gear you traded, or
  gear that Bank missed altogether is not counted.

| Figure | Meaning |
|---|---|
| counted twice | A record that is the exact same as one that has its line on the list already |
| missed | A line of the list no record was left for |
| recorded and not on the list | A record no line was left for. An offer that was written down a second time with less done is one too: it is not the exact same |
| another quantity | A record that has fewer than its line, for much the same price each: at most a tenth or one gp more or less |
| another gp, a purchase for a sale, under the wrong account | A record and a line that are the same but for this. Under the wrong account a sale may have the gp before the tax as well |
| by the sell tax alone | Those of the sales with another gp that hold what was paid before the tax |
| called confirmed | The records GearScape was sure of that are there twice, or that stand for an offer that was missed as well, as one of two that were given alike |

Each line of the list is put with one record at most. Those that agree in everything come first. What is then left of
records that are the exact same as one with a line is a double, and is not tried any further. Only the others go on to
lines that differ, first in the account, then in the gp, the quantity and the side, and there a double is told in the same
way. Were it the other way about, a double would be put with an offer that was missed, and both faults would be gone. For the
same reason a record with more than a line, or at quite another price, is not taken for that offer in another quantity: the one
shows as recorded and not on the list, the other as missed.

A reading that was refused is played with the notes all the same, since a wrong refusal is a fault the test has to find.
Only one on a world of another save, as a League, is left out. How many of the refused ones were of that kind stands on a line
of its own. The rest are the ones to look into.

What it cannot tell:

- That an offer is there twice and another one was missed, where the two are the exact same on the list: the same order given
  again, with as much done for the same gp. Then everything agrees and no figure shows a fault. It says how many lines of the
  list have another one that is exactly alike.
- Whether a record with fewer than a line is some of that offer, or some of another one of the same item at the same price. It
  takes it for the first.
- Whether an offer that was missed was given while GearScape saw nothing: the list has no times. It says so where there
  are both.
- When a picture that stood for a while was seen the second time: the notes do not hold it. The rules close an offer at
  that look, so in about one evening of a hundred and fifty of the made-up ones the notes give another book than the app
  had. What Bank wrote down is not touched by it.
- That another gp is the tax, where a sale filled at several prices. The tax is taken from each item, and a record has the gp of
  all of them, so it is worked out from the average and can be a little off. Such a sale then stands under another gp without a
  reason, and under the wrong account it shows as one missed and one not on the list. A few items are free of the tax. The
  script does not know which, so for those a gp that is off by as much is called the tax and may be a fault.
- That a taxed sale was noted as a purchase. The record then differs in the gp as well, so it shows as one missed and one not on
  the list.
- Whether a record counts in Bank. One the player left out is in the file as corrected, like one that was only put right. One
  GearScape left out by itself is in it as missing, like one that is short of some. So what is counted twice under Bank can be
  one that is left out there already.
- What was seen where the clock of the computer was set back by minutes. The readings then lie across each other, and the notes
  show offers nobody made. So the clock is left alone during the test.
- The market. The list does not have it.
- What an item is that GearScape had no name for. The file has its number, as `item 4151`, and that meets no line of the list
  unless the player writes it so.

Every line with a figure says that it is of a real client. Keep that wherever the figures go, and put them in a table of
their own beside the simulated ones, never in one sum with them.

`test/scripts/geCompare.test.js` holds the comparison to account, on files and lists that are made up.
