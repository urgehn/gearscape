# Safe recording: implementation plan (release 1, 2.4.2-beta.15)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** GearScape writes down every Grand Exchange offer it sees, for all items, in notes that are never changed, and stops losing or doubling what it already records.

**Architecture:** A pure module turns one look at the Grand Exchange after another into short lines and reads them back. A main-process module adds the lines to one file per account and month. A small watch of its own reads the exporter's files every two seconds and hands each new snapshot over. It is apart from the sync, so neither the pace of the pages nor the hiscores hold it up. Whose save it was is added when the gear watch has settled it. Nothing is matched, summed or shown yet.

Two critics argued the first version of this plan. What they found is worked in; the last section lists it.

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
3. An account that is known by name first and by RuneLite's id five minutes later, with lines still waiting for the disk: its notes are one history that reads without a broken line. Task 4.
4. A plugin that gives no world and no position must not make a full line every few seconds. Task 3.
5. The clock of the computer is set back an hour while the game runs: notes go on, and nothing waits an hour. Task 3.

---

### Task 1: The exporter's folder in both places

**Files:** Modify `src/main/sync/runeliteDir.js`, `src/main/sync/exporter.js`, `scripts/smoke-gear.mjs`, `scripts/update-check/gear.mjs`. Test: `test/main/sync/runeliteDir.test.js`, `test/main/sync/exporter.test.js`, `test/main/sync/index.test.js`.

**Interfaces:**
- Produces: `exporterDirs(runeliteDir) → [string, string]` in `runeliteDir.js`: `<dir>/account-data-exporter`, then `<dir>/plugin-data/account-data-exporter`. `exporterDir` in `exporter.js` goes; the two scripts take the first of `exporterDirs`.
- `readExporterSnapshots(runeliteDir, { cache })` keeps its shape. The cache key is the full path of the file.

- [x] **Step 1: failing tests**
  - `exporterDirs` gives the two paths in that order.
  - `runeliteStatus`: `hasExporter` is true with only the old folder, only the new one, and both; false for a file of that name in either place.
  - `readExporterSnapshots`: reads a file that is only in the new folder; with both, the newest snapshot per player wins, whichever folder it is in (two tests, one each way); an account that is only in the old folder is still returned beside one of the new.
  - with a cache: two files of one name in the two folders keep an entry each, and neither is read again while unchanged (`read: 0`); a file moved from the old folder to the new is read once and the old entry is gone; with both folders gone the cache is empty.
  - `index.test.js`: a five-second check picks up a snapshot the plugin writes to the new folder after a move, without a restart.
- [x] **Step 2: run them, see them fail** `npx vitest run test/main/sync`
- [x] **Step 3: implement.** Files of both folders in one list `{ file }`, sorted by path; a folder that cannot be listed gives none; when neither can be listed, the cache is cleared and the empty answer given, as today.
- [x] **Step 4: tests pass, commit** `fix(sync): read the exporter's files from RuneLite's new plugin folder too`

### Task 2: A finished offer is not counted twice after a login

**Files:** Create `src/shared/portfolio/blank.js`. Modify `src/shared/portfolio/book.js`, `src/main/portfolio/watch.js`. Test: `test/shared/portfolio/blank.test.js`, `test/shared/portfolio/book.test.js`, `test/main/portfolio/watch.test.js`.

**The trouble.** After a login the whole exchange can look empty for a moment. When that shows in two snapshots, a finished offer is closed, comes back and is counted again. But a player who collects the only offer and gives the same order again makes the very same picture, and does so far more often. So the offer is the same one only where something else says that the exchange was not really empty.

**Interfaces:** (as mended after the review)
- `blank.js`: `NO_LOOK_YET`, `afterLook(blank, { at, offers, before }) → blank`, `onlyLookedEmpty(blank, { slot, closedAt }, { offers, before }) → boolean`. It keeps the newest while in which every slot was empty: from when to when, which slots were filled since, whether a login fell into it or came after it, and which running offers went with it.
- `seeOffers(book, { at, offers }, { before, loginBefore, mayStillStand = () => false, isGear, newId })`. `mayStillStand(offer)`: whether a closed offer may have been in its slot all the time. The watch answers with `onlyLookedEmpty`.

**Rule.** A finished or cancelled offer that was closed is the same one when it stands in its slot again with the same item, side, price, total and numbers at most `BLANK_MS = 30_000` after it was closed, and all of this holds:
- it was closed while the whole exchange looked empty, or before this run began;
- its slot was not seen filled since;
- something says that the slots only looked empty: a login, a change of world or another save in between, or an offer that was still running before and stands there again now.

In every other case it is a new one, as before. The rule for running offers stays.

**Known limits, kept on purpose.** Nothing in the book tells these courses from the other reading, and the notes keep every look, so release 3 can do better.
- Counted twice still: a login to the same world within 150 seconds, with finished offers alone and an exchange that stays empty for two snapshots; a slot that comes back later than the others without a wholly empty snapshot.
- Counted one too few: an offer that was collected out of sight (on mobile, say), and after the next login the very same order given again and filled at the same gp within 30 seconds.

- [x] **Step 1: failing tests** (times in seconds)
  - book: finished, closed, the same again 3 s later where it may still stand there: one offer, `inSlot: true`, `closedAt: null`. The same for a cancelled one with 4 of 10. Without that answer: two.
  - book: back 30,000 ms after it was closed: one; 30,001 ms: two; the clock set back by a day: two.
  - blank: a login before, during and after the empty while; slots that come back one by one; a running offer that is back, one that stays away, and another order in its slot; closed beside a filled slot; the slot seen filled since.
  - watch: collected beside a running offer that ended too, or seen ordered again before a change of world: two.
  - watch: finished, another world, `[]`, `[]`, the same again: one. With a running offer beside it in the same world: both once. After a restart between the empty snapshots and the return: one. After a look into a League in between: one.
  - watch: the test at lines 256 to 264 (the only offer collected and ordered again) stays as it is and green.
- [x] **Step 2: see them fail. Step 3: implement. Step 4: `npx vitest run test/shared/portfolio test/main/portfolio`, commit** `fix(bank): count a finished offer once when the slots look empty after a login`

### Task 3: What a note says

**Files:** Create `src/shared/exchange/notes.js`, `test/shared/exchange/notes.test.js`. Modify `src/main/sync/exporter.js` (`live.region`), `test/main/sync/exporter.test.js`.

**Interfaces:**
- `live.region`: `location.regionId` of the snapshot when it is a whole number above 0, else null.
- `NOTES_VERSION = 1`, `FOLLOWS_MS = 150_000` (as in `portfolio/watch.js`), `STILL_MS = 600_000`, `WHOLE_MS = 3_600_000`.
- `monthOf(at) → 'yyyy-mm'` in UTC.
- `note(held, sight) → { held, line }`. `sight`: `{ at, app, id, rsn, world, region, xp, skills, offers }`, `offers` and `skills` as in `live`. `held`: null at the start of a run, else what this module gave last. `line`: the object to write, or null.
- `again(held) → { held, line }`: the newest look as a line that stands by itself, for a file that is gone.
- `answer(held, { at, own, by }) → { held, line }`: whose save the stay is, told by `by`: `'hiscores'`, `'guess'` or `'player'`.
- `lastLook(held) → { held, line }`: the line that says until when GearScape looked, null where the last line says it already.
- `readNotes(text) → { sights, broken }`. `text`: of one file, or of several in their order. `sights`: `[{ at, last, app, id, rsn, world, region, xp, skills, own, by, offers }]`, `offers` always the whole state, by slot, `skills` null where the line has none. `broken`: how many lines could not be used.

**Lines.** An offer is `[slot, side, itemId, listed, total, done, spent, state]`, null where the snapshot was not readable.

```
{"v":1,"n":0,"at":…,"last":…|null,"from":…,"app":"2.4.2-beta.15","id":"…","rsn":"…","world":302,"region":12598,"xp":123,"skills":{…}|null,"own":true|false|null,"by":"hiscores"|null,"offers":[[…],…]}
{"n":1,"at":…,"last":…,"region":12598,"xp":123,"slots":[[…]],"gone":[3]}
{"n":2,"from":…,"own":true,"by":"player"}
```

- **A whole line** stands by itself. It comes at the start of a run, whenever the id, the name, the world or the month changes, after a gap of more than 150 s, when the clock went back, when the experience is less than it was, when it comes for the first time in a stay, when the file is gone, and when the last one is `WHOLE_MS` old. So a line that is lost costs an hour at most.
- **A change** goes on with it: `n` counts up by one. `slots`: every slot that is new or changed. `gone`: the slots that are empty now. Either is left out when empty. A line with neither says that GearScape was still looking; it comes when the last line with a time is `STILL_MS` old, and at the end of a run.
- **An answer** says whose save it was. It holds for the whole stay: from when the player came to that world, over whole lines that only repeat, until they leave it or the experience falls. It names its stay by `from`: after a write that failed half way the same lines are there twice, and it then stands behind the next stay. It is written when `own` changes, or when the hiscores or the player confirm a guess. The next whole line of the same stay carries it. `from` in a whole line says when the stay began, so that the reader knows how far back an answer reaches. An answer about a time before the stay is passed over, and so is `own: null`.
- `last`: the time of the look before in this run, also when it does not follow. So what filled lies between `last` and `at`.
- Two unknown worlds count as the same one. More experience, or another region, is no news by itself. `skills` is null where `xp` is: the plugin writes zeros before the client has the stats.
- A time that is no whole number, or is outside 2013 to 9999, gives no line and changes nothing.
- Reading: empty lines are nothing. A line seen before, letter for letter, gives no second sight; where its `n` is the next one, or it is a whole line, the reader goes on from it. A line that is no JSON, or lacks what it needs, or a whole line of a newer version, counts as broken. A line whose `n` is not the next one counts as broken, and so does every one after it until a whole line.

- [x] **Step 1: failing tests**
  - The exact lines for: a first sight, a fill, an offer placed and one taken out in one step, no change (null), ten minutes without a change, an hour, a gap of 150,000 and of 150,001 ms, another world, world null twice, another name, a new month in UTC, the clock an hour back, `again`, each kind of answer and each that says nothing new.
  - Frozen lines of each kind, read back to the exact sights: the format may not change under files that exist.
  - Reading: torn last line; torn line in the middle followed by the same lines again; a line missing in the middle, whole again after the next whole line; a whole line repeated with others in between; a newer version; garbage; Windows line ends; an answer that comes after an hour's whole line reaches back to the start of the stay and no further.
  - **The proof of criterion 3**: 300 random runs from a fixed seed. Eight slots; steps place, fill, finish, cancel, collect, change price; looks 3 to 8 s apart; restarts, changes of world, gaps up to 5 minutes, unreadable slots, month ends. For every look, the state read from the notes at that time equals what was looked at.
- [x] **Step 2: see them fail. Step 3: implement. Step 4: `npx vitest run test/shared/exchange test/main/sync`, commit** `feat(exchange): notes of every look at the Grand Exchange`

### Task 4: The files of the notes

**Files:** Create `src/main/exchange/notes.js`, `test/main/exchange/notes.test.js`. Modify `src/main/accountFiles.js` (export `fileNameOf(id)`, used by `fileFor`).

**Interfaces:** `NOTES_FOLDER = 'ge-notes'`. `createExchangeNotes({ dir, app, isKnown, retryMs = 5_000 }) → { seen, answered, close }`. `dir`: the userData folder. `app`: the version of GearScape. `isKnown(id)`: whether the account store has that id.
- `seen(account, snapshot) → Promise<void>`: works the line out at once, and settles when what could be written is on disk. Never rejects for a file error. Nothing is noted when `live.offers` is null.
- `answered(accountId, { at, own, by }) → Promise<void>`. The gear watch may answer before the look itself was handed over: the answer then waits for it.
- `close()`: writes what waits and the last look of each account, at once and in one go, for the end of the app.

**Files on disk.** `ge-notes/<fileNameOf(id)>.<yyyy-mm>.jsonl`. Lines are added with `appendFile(…, { flush: true })`. The first write to a file in a run, and the first after a failed one, starts with a line end, so that a torn line stays by itself. When a file this run has written to is gone, each look that still waits gets a whole line, and the next one goes on from the last of them.

**When a write fails**, the lines wait in memory by file, in their order, and nothing newer goes before them. The write is tried again every 5 seconds until it works, also when no snapshot comes. The code of the error is logged once until a write works again. Lines that still wait when the app is killed are lost; at a normal end, and when Windows shuts down (`session-end`), `close()` writes them. A flush that fails counts as a failed write once, so the lines are written a second time and no oftener. A drive that says it has no flush is left at that.

**An account known by name first.** At the first snapshot of an account with an id of RuneLite's, and after a change of its name, the files `rsn_<name>.<month>[.k].jsonl` are to be renamed to `<id>.<month>.<k>.jsonl`, k being the next free number. The lines that wait for a file of the name are written to it first. The id's own lines go to its own file meanwhile, which starts with a whole line. Nothing is rewritten, and each line still says under which id it was written. It is left alone while the account store still has an account of that name's id. What fails is tried again with the writes, also after another change of name.

- [x] **Step 1: failing tests**, in a temp folder with the real file system
  - One snapshot makes one file with one line; the same again writes nothing (same bytes and same modification time); a fill adds one line and leaves the bytes before it.
  - All items are noted, not gear alone; a League; an ironman. `offers: null`: no folder.
  - Two accounts, two files. A month end: two files, each readable by itself.
  - After a restart the file goes on, and a torn last line costs that line alone.
  - The folder's place is taken by a file for three snapshots (an offer fills, is collected, another is placed); then it is free: every one of them is read back, in order, without a further snapshot. One line in the log, with the code and no path or name.
  - The folder is deleted in the middle of a run: what is noted after it reads with `broken: 0`.
  - By name first, by id later: with a line that waits, with a month of each already there, with the name still in the store (nothing moves). `broken: 0` in every file.
  - `answered`: reaches the file; for an account without notes nothing.
  - `close()`: the last look and the lines that wait are on disk when it returns, and nothing is written afterwards.
  - **Criterion 3 through the files**: 60 random runs from a fixed seed with failed writes (before, in the middle and after the bytes), kills with a torn tail, month ends and changes of id. Every look that reached the disk is read back as it was; without a kill, every look.
- [x] **Step 2: see them fail. Step 3: implement. Step 4: `npx vitest run test/main`, commit** `feat(exchange): keep the notes in a file per account and month`

### Task 5: Who hands the snapshots over

**Files:** Create `src/main/exchange/watch.js`, `test/main/exchange/watch.test.js`. Modify `src/main/portfolio/watch.js`, `src/main/index.js`, `test/shell.test.js`, `test/main/portfolio/watch.test.js`.

**Why not the sync.** It looks every five seconds, not at all while the hiscores are asked, and tells of an account only once they were. In a run of ten minutes it saw 121 of 201 files. The plugin writes at most every three seconds, so a look every two sees each one.

**Interfaces:**
- `createExchangeWatch({ dir, accountOf, notes, setIntervalImpl, clearIntervalImpl }) → { start, stop, look }`. `dir()`: the RuneLite folder. `accountOf(rsn)`: the account of that name that is shown, or null. `look()` reads the exporter's files with a memory of its own (`readExporterSnapshots`) and hands each logged-in snapshot over once, by its time. Of an account that is not there yet it is handed over once the account is. One look at a time; it never rejects. `LOOK_MS = 2_000`.
- `createGearWatch({ …, onSettled = () => {} })`: `onSettled(accountId, { at, own, by })` for each snapshot that says its experience, as soon as whose save it is was worked out, also when the item data is not there. `by`: `'hiscores'` where they told, `'player'` after `claim()`, else `'guess'`.
- `createSnapshotOrder() → { isNext(name, at), took(name, at), forget(name) }` in `src/main/sync/snapshotOrder.js`, shared with the sync: an older file is passed over while the newest cannot be read, unless older ones go on because the clock was set back.
- In `index.js`: `onSettled: exchangeNotes.answered`; the watch starts with the sync; on `will-quit`, and on `session-end` of the window, it stops, then `exchangeNotes.close()`.

- [x] **Step 1: failing tests**
  - Each new snapshot once; the same file twice hands over once; the newest of both folders; not logged in: nothing; an unknown name waits for its account; a hidden account: nothing; no folder: nothing and no error.
  - A look that takes long is not started twice; `stop()` ends it.
  - Gear watch: `onSettled` for the hiscores, a guess, a claim, a League, a snapshot without experience (not called), and without item data (called).
  - `shell.test.js`: the wiring, the order at the end of the app.
- [x] **Step 2: see them fail. Step 3: implement. Step 4: `npx vitest run test/main test/shell.test.js`, commit** `feat(exchange): note every snapshot of the exporter`

### Task 6: What the player is told

**Files:** Modify `README.md`, `src/renderer/views/help.js`, `src/renderer/components/accountMenu.js`. Test: `test/renderer/views/help.test.js`, `test/renderer/components/accountMenu.test.js`, `test/renderer/frame.test.js`, `test/renderer/views/account.test.js`.

Both README and Help say, in the same words:
- read: "For its notes of your Grand Exchange offers, GearScape also reads which part of the map you're in.";
- a fourth folder, `ge-notes`: every offer it saw in the Grand Exchange slots with the times, the world, the part of the map, the experience in total and in each skill, the name and the number RuneLite gives the account;
- it writes the same down without an offer: at the start and the end of GearScape, at a change of world and about every ten minutes, in a League too, and with the days turned off;
- "Nothing in GearScape uses these notes yet. A later version may use them for your trades.";
- an account has one or more files there for each month, without a .bak file.

`REMOVE_NOTE` names the Grand Exchange offers GearScape saw among what stays on the computer.

- [x] Tests first, then the texts, then commit `docs: say what the Grand Exchange notes hold`

### Task 7: The real update test looks at the notes

**Files:** Modify `scripts/update-check/gear.mjs`, `scripts/update-check.mjs`, `docs/RELEASING.md`. Test: `test/scripts/updateCheck.test.js`.

- `gearFiles()` holds the files of `NOTES_FOLDER` too; `GEAR_FOLDERS` stays the two that are read as JSON. `keepsNotes(version)`, `lastNoted(profile, accountId) → { world, offers, broken } | null`.
- `plantGear()` also writes two lines of notes for the second account through `createExchangeNotes`.
- `playedOn()`: the snapshot gets `location: { regionId: 12598 }` and one running offer that is no gear (Shark, 385: 100 at 700, 40 bought for 27,600).
- New check `offers-noted`, after `gear-made`: "The new version notes the Grand Exchange offers it sees". It waits until the notes of the first account, read with `readNotes`, hold that offer with 40 of 100 in the world of the game. Left out, with the reason, when the new version is older than 2.4.2-beta.15. It runs for the first time after the release.
- `gear-made` counts the notes of the first account among the files it expects.
- `gear-kept` covers the planted notes byte for byte and says so in its words.

- [x] Tests first: planted names, `changedFiles` with the notes gone, the snapshot of `playedOn` read by the app's own reader and noted. Then the scripts, then commit `test(update-check): the notes of Grand Exchange offers come through an update`

### Task 8: Whole suite, the app itself, release

- [ ] `npm test` (with the evidence file named, else `npm run test:ci` and say so), `npm run build`, `npm run smoke`.
- [ ] A packaged build on a throwaway profile with a made-up RuneLite folder: a script plays 1,000 at 500 filled 300, 700, 1,000, collects and places again, with the plugin's folder moved to `plugin-data` in the middle. `ge-notes` is read with `readNotes` and compared step by step. The app is ended by its window, started again and goes on in the same file.
- [x] Review of the whole branch by fresh reviewers, findings checked and mended (the last section).
- [ ] Before the pull request the commit goes to `update-check-build/safe-recording`, and its result is read. That is the one real run in which 2.4.2-beta.14 takes over a profile with the new notes (half of criterion 30).
- [ ] `releases.json`, version 2.4.2-beta.15, pull request into `work/live-gear`, CI green, merge, annotated tag, workflow `release`, then the result of `update-check` read in full.

Release notes:
- "GearScape now keeps notes of every offer it sees in your Grand Exchange slots, not just gear. Nothing uses them yet: a later version may use them for your trades. They stay on your computer."
- "Fixed a finished offer that could be counted twice in Bank after you logged in."
- "GearScape also finds the Account Data Exporter's files in RuneLite's new plugin folder."

## What the review of the branch changed

Four reviewers and four who tried to refute them. Eleven findings held and were mended, tests first; one was no fault.

- An answer about whose save it was could be read as one about the next stay, where a failed write left the same lines twice. It now names its stay. That had to be settled before the first file is on a player's computer.
- Looks that waited for the disk were dropped but for the newest when the file was deleted meanwhile.
- A drive that lost lines and said so only at the flush was not heard.
- Less experience on the same world did not end the stay, so the life before a reset could be told off as another save.
- The skills were not noted for up to an hour when the first file after a login lacked them.
- A shutdown of Windows ended the app without the last lines.
- The rule for a finished offer that comes back took some real second purchases for the first one.
- The sync could take a months-old file in the plugin's old folder for news while the new one was being replaced.
- The update check could pass without having planted any notes.
- README and Help said too little of when a line is written, and "a file for each month".
- Not a fault: the update check would not notice a version that wipes the played account's notes. The tests of the notes do.

## What the critics changed

- The notes were to follow the sync. It holds back accounts that are not on screen and sees 6 in 10 files, so they have a watch of their own.
- Whose save it was came as a bare yes or no. Now the lines keep the experience in each skill, who gave the answer, and the player's own correction.
- Lines that waited for the disk went to the wrong file when an account got its id, and were lost when no further snapshot came.
- One lost line made the rest of a day unreadable. Now a whole line comes every hour.
- The time of the last look was not kept at the end of a run, which made every restart look like a hole of up to ten minutes.
- The first rule for a finished offer that comes back would have lost every equal order given within 30 seconds, which happens far more often than the fault it mends.
- Kept as they are: a snapshot from the file that was already noted before a restart makes a line again (about 1 KB per account and start, and the reader passes over it).
