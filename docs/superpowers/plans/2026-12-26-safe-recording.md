# Safe recording: implementation plan (release 1, 2.4.2-beta.15)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** GearScape writes down every Grand Exchange offer it sees, for all items, in notes that are never changed, and stops losing or doubling what it already records.

**Architecture:** A pure module turns one look at the Grand Exchange after another into short lines and reads them back. A main-process module adds the lines to one file per account and month. It is told of each snapshot after the gear watch, which says whose save it is. Nothing is matched, summed or shown yet.

**Tech stack:** Electron 44 (Node 24), plain ES modules, vitest.

**Spec:** `docs/superpowers/specs/2026-12-26-markets-trade-sync-investments-design.md`, sections 6.1, 6.2 (rule 4), 11 (release 1), 14 (criteria 1 to 4, 30, 31).

## Global constraints

- Read only towards RuneLite: nothing is written, moved or locked in its folder.
- The files in `portfolio/`, `gear-use/` and `trades/` keep version 1 and every field; 2.4.2-beta.14 must still read them.
- `src/shared/**` imports only from `src/shared/`. `electron` only in `src/main/index.js` and `src/preload.js`.
- Notes hold no price of the market, only what the player's own offers say.
- Nothing about a player goes to a log: an error is logged by its code alone.
- Nothing in this release shows, sums or concludes anything from the notes, and no text says it does.
- User-facing text: short, plain, no promise of "all trades".
- LF line ends, comments in the style of the files around.

## Review focus

1. GearScape is killed while it writes: the next start must lose at most the line that was torn. Task 3 and 4.
2. The disk is full or a virus scanner holds the file for some minutes while an offer fills, is collected and another is placed: nothing of it may be lost once writing works again. Task 4.
3. An account that is known by name first and by RuneLite's id five minutes later: its notes are one history, and those of another player who takes the name later are not in it. Task 4.
4. A plugin with "Character meta" off gives no world and no position: that must not write a full line every few seconds. Task 3.
5. The clock of the computer is set back an hour while the game runs: notes go on, and nothing waits an hour. Task 3.

---

### Task 1: The exporter's folder in both places

**Files:** Modify `src/main/sync/runeliteDir.js`, `src/main/sync/exporter.js`, `scripts/smoke-gear.mjs`, `scripts/update-check/gear.mjs`. Test: `test/main/sync/runeliteDir.test.js`, `test/main/sync/exporter.test.js`, `test/main/sync/index.test.js`.

**Interfaces:**
- Produces: `exporterDirs(runeliteDir) → [string, string]` in `runeliteDir.js`: `<dir>/account-data-exporter`, then `<dir>/plugin-data/account-data-exporter`. `exporterDir` in `exporter.js` goes; the two scripts take the first of `exporterDirs`.
- `readExporterSnapshots(runeliteDir, { cache })` keeps its shape. The cache key is the full path of the file.

- [ ] **Step 1: failing tests**
  - `exporterDirs` gives the two paths in that order.
  - `runeliteStatus`: `hasExporter` is true with only the old folder, only the new one, and both; false for a file of that name in either place.
  - `readExporterSnapshots`: reads a file that is only in the new folder; with both, the newest snapshot per player wins, whichever folder it is in (two tests, one each way); an account that is only in the old folder is still returned beside one of the new.
  - with a cache: two files of one name in the two folders keep an entry each, and neither is read again while unchanged (`read: 0`); a file moved from the old folder to the new is read once and the old entry is gone; with both folders gone the cache is empty.
  - `index.test.js`: a five-second check picks up a snapshot the plugin writes to the new folder after a move, without a restart.
- [ ] **Step 2: run them, see them fail** `npx vitest run test/main/sync`
- [ ] **Step 3: implement.** Files of both folders in one list `{ file }`, sorted by path; a folder that cannot be listed gives none; when neither can be listed, the cache is cleared and the empty answer given, as today.
- [ ] **Step 4: tests pass, commit** `fix(sync): read the exporter's files from RuneLite's new plugin folder too`

### Task 2: A finished offer is not counted twice

**Files:** Modify `src/shared/portfolio/book.js`, `src/main/portfolio/watch.js`. Test: `test/shared/portfolio/book.test.js`, `test/main/portfolio/watch.test.js`.

**Interfaces:** `seeOffers(book, { at, offers }, { before, loginBefore, blankAt = null, isGear, newId })`. `blankAt`: when a snapshot last showed no offer at all, null where none did. The watch keeps it with the exchange: `offers.length === 0 ? at : last?.blankAt ?? null`.

**Rule.** After a login the whole exchange looks empty for a moment. A finished or cancelled offer that was closed is the same one when it stands in its slot again with the same item, side, price, total and numbers, at most `BLANK_MS = 30_000` after it was closed, and the exchange was seen wholly empty at most that long ago. In every other case it is a new one, as today. The rule for running offers stays.

- [ ] **Step 1: failing tests** (times in seconds, not minutes)
  - finished, `[]`, `[]`, the same again 3 s later: one offer, `inSlot: true`, `closedAt: null`, `done` once. The same for a cancelled one with 4 of 10.
  - finished beside a running offer, `[]`, `[]`, first the other one alone, then both: still one of each.
  - finished beside another that stays in its slot, gone for two snapshots, the same again 6 s later: two.
  - closed, and back 30,000 ms later: one; 30,001 ms: two; clock set back by a day: two.
  - closed, a running one with 0 done in the slot, then finished with the same numbers: two (stays as today).
  - the existing test of a repeated order a minute later stays as it is and stays green.
  - `watch.test.js`: a login to the same world with two empty snapshots 3 s apart leaves one purchase; after a change of world too.
- [ ] **Step 2: see them fail. Step 3: implement. Step 4: `npx vitest run test/shared/portfolio test/main/portfolio`, commit** `fix(bank): count a finished offer once when the slots look empty after a login`

### Task 3: What a note says

**Files:** Create `src/shared/exchange/notes.js`, `test/shared/exchange/notes.test.js`. Modify `src/main/sync/exporter.js` (`live.region`), `test/main/sync/exporter.test.js`.

**Interfaces:**
- `live.region`: `location.regionId` of the snapshot when it is a whole number above 0, else null.
- `NOTES_VERSION = 1`, `FOLLOWS_MS = 150_000`, `STILL_MS = 600_000`.
- `monthOf(at) → 'yyyy-mm'` in UTC.
- `note(held, sight) → { held, line }`. `sight`: `{ at, id, rsn, world, region, xp, own, offers }`, `offers` as in `live.offers`. `held`: null at the start of a run, else what this function gave last. `line`: the object to write, or null.
- `readNotes(text) → { sights, broken }`. `sights`: `[{ at, last, follows, id, rsn, world, region, xp, own, offers }]`, one per line, `offers` always the whole state, by slot. `broken`: how many lines could not be used.

**Lines.** An offer is `[slot, side, itemId, listed, total, done, spent, state]`, null where the snapshot was not readable.

```
{"v":1,"n":0,"at":…,"last":…|null,"follows":true|false,"id":"…","rsn":"…","world":302,"region":12598,"xp":123,"own":true,"offers":[[…],…]}
{"n":1,"at":…,"last":…,"region":12598,"xp":123,"slots":[[…]],"gone":[3]}
```

- The first form opens a stretch: at the start of a run, and whenever the id, the name, the world, whose save it is or the month changes, when the sight does not follow on the last one, or when the clock went back. `follows`: same world, not earlier, at most 150 s later. `last`: the time of the sight before it in this run, also when it does not follow.
- The second form goes on with it: `n` counts up by one. `slots`: every slot that is new or changed. `gone`: the slots that are empty now. Either is left out when empty. A line with neither says that GearScape was still looking; it comes when the last line is `STILL_MS` old.
- Two unknown worlds count as the same one.
- A time that is no whole number, or is outside 2013 to 9999, gives no line and changes nothing.
- Reading: empty lines are nothing. A line seen before, letter for letter, is skipped (it was written twice after a failure). A line that is no JSON, or lacks what it needs, or an opening line of a newer version, counts as broken. A second-form line whose `n` is not the next one counts as broken, and so does every one after it until a stretch opens.

- [ ] **Step 1: failing tests**
  - The exact lines for: a first sight, a fill, an offer placed and one taken out in one step, no change (null), ten minutes without a change, a gap of 150,000 ms (follows) and 150,001 ms (does not, `last` kept), another world, world null twice (no new stretch), another name, `own` from null to true, a new month in UTC, the clock an hour back.
  - Two frozen lines from this plan's format, read back to the exact sight: the format may not change under files that exist.
  - Reading: torn last line; torn line in the middle followed by the same lines again; a line missing in the middle; a newer version; garbage; Windows line ends.
  - **The proof of criterion 3**: 300 random runs from a fixed seed. Eight slots; steps place, fill, finish, cancel, collect, change price; looks 3 to 8 s apart; restarts, changes of world, gaps up to 5 minutes, unreadable slots, month ends. For every look, the state read from the notes at that time equals what was looked at.
  - `live.region`: from `location: { regionId: 12598 }`; null for a missing block, a list, 0, text.
- [ ] **Step 2: see them fail. Step 3: implement. Step 4: `npx vitest run test/shared/exchange test/main/sync`, commit** `feat(exchange): notes of every look at the Grand Exchange`

### Task 4: The files of the notes, and who writes them

**Files:** Create `src/main/exchange/notes.js`, `test/main/exchange/notes.test.js`. Modify `src/main/accountFiles.js` (export `fileNameOf(id)`, used by `fileFor`), `src/main/portfolio/watch.js` (`seen()` resolves to whose save it was), `src/main/index.js`, `test/shell.test.js`, `test/main/portfolio/watch.test.js`.

**Interfaces:**
- `createGearWatch().seen(…) → Promise<true|false|null>`: `own` of `sameSave()`; null where it could not be told, also when its file or the time could not be used.
- `createExchangeNotes({ dir, isKnown }) → { seen, after }`. `dir`: the userData folder.
- `seen(account, snapshot, { own }) → Promise<void>`, settled once what could be written is on disk. Never rejects for a file error.
- `after(judge) → (account, snapshot, heard) => Promise<void>`: calls `judge` (the gear watch's `seen`), then `seen` with its answer. When `judge` fails the notes are written with `own: null`, and the error is passed on afterwards.
- In `index.js`: `onSnapshot: exchangeNotes.after(gearWatch.seen)`.

**Files on disk.** `ge-notes/<fileNameOf(id)>.<yyyy-mm>.jsonl`. Lines are added with `appendFile(…, { flush: true })`. The first write to a file in a run, and the first after a failed one, starts with a line end, so that a torn line stays by itself.

**When a write fails**, the lines stay in memory in their order and go out with the next snapshot, before anything newer. The code of the error is logged once until a write works again.

**An account known by name first.** At the first snapshot of an account with an id of RuneLite's, and after a change of its name, the files `rsn_<name>.<month>[.k].jsonl` are renamed to `<id>.<month>.<k>.jsonl`, k being the next free number. Nothing is rewritten, and each line still says under which id it was written. What memory holds of the name goes over with them, unwritten lines first. It is left alone while the account store still has an account of that id. When a rename fails it is tried again at the next snapshot, and noting goes on.

**Nothing is noted** when `live.offers` is null, or when `isKnown(account.id)` is false.

- [ ] **Step 1: failing tests**, in a temp folder with the real file system
  - One snapshot makes one file with one line; the same again writes nothing (same bytes and same modification time); a fill adds one line and leaves the bytes before it.
  - All items are noted, not gear alone; a League's snapshot with `own: false`; an ironman.
  - `offers: null` and an account the store does not have: no folder.
  - Two accounts, two files. A month end: two files, each readable by itself.
  - After a restart the file goes on, and a torn last line costs that line alone.
  - The folder's place is taken by a file for three snapshots (an offer fills, is collected, another is placed); then it is free: `readNotes` gives every one of them, in order. One line in the log, with the code and no path or name.
  - By name first, by id later, on the way with an unwritten line; with a month of each already there (`.1`, `.2`); with the name still in the store (nothing moves); another player under the same name afterwards (a new file, not moved into the first account's until it has an id).
  - `after`: `own` is passed on; a judge that rejects still gives a note with `own: null` and the rejection comes through; the order of the snapshots is kept when the judge is slow.
  - `watch.test.js`: `seen` resolves to true, false and null in the cases above.
  - `shell.test.js`: the wiring, with `isKnown` from the store.
- [ ] **Step 2: see them fail. Step 3: implement. Step 4: `npx vitest run test/main test/shell.test.js`, commit** `feat(exchange): keep the notes in a file per account and month`

### Task 5: What the player is told

**Files:** Modify `README.md`, `src/renderer/views/help.js`, `src/renderer/components/accountMenu.js`. Test: `test/renderer/views/help.test.js`, `test/renderer/components/accountMenu.test.js`, `test/renderer/frame.test.js`, `test/renderer/views/account.test.js`.

Both README and Help say, in the same words:
- read: "your world and which part of the map you're in" in place of "your world";
- a fourth folder, `ge-notes`: "every offer it saw in your Grand Exchange slots, with the times, your world, which part of the map you were in, your total experience and your name. Nothing in GearScape uses it yet. It's there so that a later version can work out your trades by itself." Without a limit on size, "a file for each month";
- the way to delete it is that of the other three.

`REMOVE_NOTE`: "What you entered in Bank and My Trades, the days you used your gear and the Grand Exchange offers GearScape saw stay on this computer and come back with it."

- [ ] Tests first (the README and Help tests get the new folder, the words above and the four folders), then the texts, then commit `docs: say what the Grand Exchange notes hold`

### Task 6: The real update test looks at the notes

**Files:** Modify `scripts/update-check/gear.mjs`, `scripts/update-check.mjs`. Test: `test/scripts/updateCheck.test.js`.

- `NOTES_FOLDER = 'ge-notes'`. `gearFiles()` holds its files too; `GEAR_FOLDERS` stays the two that are read as JSON.
- `plantGear()` also writes two lines of notes for the second account through `createExchangeNotes`.
- `playedOn()`: the snapshot gets `location: { regionId: 12598 }` and one running offer that is no gear (Shark, 385: 100 at 700, 40 bought for 27,600).
- New check `offers-noted`, after `gear-made`: "The new version notes the Grand Exchange offers it sees". It waits until the notes of the first account, read with `readNotes`, hold that offer with 40 of 100 in the world of the game. Left out, with the reason, when the new version is older than 2.4.2-beta.15.
- `gear-made` counts the notes of the first account among the files it expects.
- `gear-kept` covers the planted notes byte for byte and says so in its words.

- [ ] Tests first: planted names, `changedFiles` with the notes gone, the snapshot of `playedOn` read by the app's own reader and noted by `createExchangeNotes`. Then the scripts, then commit `test(update-check): the notes of Grand Exchange offers come through an update`

### Task 7: Whole suite, the app itself, release

- [ ] `npm test` (with the evidence file named, else `npm run test:ci` and say so), `npm run build`, `npm run smoke`.
- [ ] A packaged build on a throwaway profile with a made-up RuneLite folder: a script plays 1,000 at 500 filled 300, 700, 1,000, collects and places again, with the plugin's folder moved to `plugin-data` in the middle. `ge-notes` is read with `readNotes` and compared step by step. The app is ended by its window, started again and goes on in the same file.
- [ ] Review of the whole branch by fresh reviewers, findings checked and mended.
- [ ] `releases.json`, version 2.4.2-beta.15, pull request into `work/live-gear`, CI green, merge, annotated tag, workflow `release`, then the result of `update-check` read in full.

Release notes:
- "GearScape now keeps notes of every offer it sees in your Grand Exchange slots, not just gear. You won't see them yet: they're there so a later version can fill in your trades by itself. They stay on your computer."
- "Fixed a finished offer that could be counted twice in Bank after you logged in."
- "GearScape also finds the Account Data Exporter's files in RuneLite's new plugin folder."
