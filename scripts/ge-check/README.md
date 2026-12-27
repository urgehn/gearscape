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
| Real client | What the app recorded against the game's own trade history, for a person playing | `docs/superpowers/specs/2026-12-27-real-client-test.md` |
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
