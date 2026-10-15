# GearScape — Wilderness risk: Implementation Plan

**For agentic workers: implement task by task; each task is done when its tests and the whole suite pass and it is committed.**

**Goal.** For a Wilderness boss, the King Black Dragon and a Slayer task from Krystilia, "From my bank" picks a setup that is cheap to lose. The weapon is never swapped for a cheaper one; at most K items that cost more than a limit to lose are worn, K being the number the game keeps on a death (3 by default); they are the picks that add the most damage bonus over what the slot would hold under the limit; every other slot holds the wiki's best-ranked found item that costs the limit or less to lose (25,000 gp by default), or stays empty and names what to buy. A slot a Slayer task needs wears the cheap copy of what it needs where no kept place is left for the dear one, and names the item when only a dear one is found. Nothing the wiki says is lost for good is worn. The setup states what a kill by another player would cost at GearScape's prices, what the figure leaves out, and the wiki's rules it rests on. A switch "Wilderness risk mode", on by default and remembered per activity, shows the setup GearScape picks anywhere else, with its own figure. "Recommended (wiki)" shows what every row of a Wilderness table would cost to lose. Settings choose the items kept (3, 4, 1 or 0) and the limit (10,000, 25,000, 50,000 or 100,000 gp).

**Architecture.** The boss table `boss-keys.json` gains a curated column `wilderness` (zone `in` or `approach`, the levels), checked against the saved Boss page, the strategy pages' category and the Slayer masters of the monster rows; the call of a setup carries the zone. The item index gains the wiki's `value` of every item. A new curated table `death-items.json` says what a player kill does to an item that cannot be traded (repair, lost for good above level 20, converted, bought again, Perdu's price, always kept), held to the saved pages "(broken)", "(l)" and "Perdu" by the curated validator. A new pure module `src/shared/setup/risk.js` gives an item its two numbers (what it costs to lose, what the game compares it by), the risk profile of a call, the game's kept items and the figure. The slot walk of `src/shared/setup/select.js` runs the rule of the Wilderness spec's section 5.6 when the call carries a profile with the switch on; `buildSetup.js` puts the risk notes in their order and holds every setup to the invariants of section 7.9; `recommended.js` and `inventory.js` add their figures. `src/main/engines.js` gives a setup its profile from the settings and works out the summaries of a Wilderness activity with prices; the boss list stays without prices and without the rule. The renderer draws a mark on the boss list, the switch, the figure and the kept items on the setup, the loss on the rows of Recommended, and a Settings section. A Wilderness pass of the dry run, with a check of its own, holds every setup of every Wilderness boss and every Krystilia task to the rule for the four synthetic banks.

**Tech stack.** As before: Electron 44, Electron Forge 7 with webpack, JavaScript ES modules, Vitest 5 under plain Node. No new dependency.

**Specs.**
- Base: `docs/superpowers/specs/2026-10-12-gearscape-account-helper-design.md` ("base §n").
- Amendment: `docs/superpowers/specs/2026-10-13-gearscape-setup-advisor-design.md` ("§n"): §7 (conditions), §8 (selection), §9 (reason catalogue), §10 (inventory), §16 (UI), §18.3 (invariants).
- Wilderness spec: `docs/superpowers/specs/2026-10-15-gearscape-wilderness-risk-design.md` ("W§n"). It amends the amendment for Wilderness activities and holds the project lead's rulings of 2026-10-15 (W§11, from `E:\Koding\gearscape-saved-2a\wilderness\RULINGS.md`). Where the Wilderness spec and the rulings seem to differ, the rulings win; this plan builds to both and names in section 3 every place where it decides more than they do.
- Look and motion: `docs/superpowers/specs/2026-10-13-gearscape-look-and-motion.md` ("L§n"), §9 and §10 above all.
- Earlier plans: `docs/superpowers/plans/2026-10-13-gearscape-stage-2a-boss-setups.md`, `2026-10-14-gearscape-stage-3a-slayer.md` ("3a plan") and `2026-10-15-gearscape-getting-there.md` ("travel plan"). Their sections 5 with the "As built" notes are the contract of the code this plan builds on; the travel plan's structure is the model of this one.

Do not read `docs/superpowers/plans/2026-10-13-gearscape-stage-1-foundation.md`. Read the code under `src/` and `test/`.

**Baseline.** Branch `rebuild/account-helper` at the commit that adds this plan and the Wilderness spec (after `e3f2cf5`). 130 test files, 5,329 tests (counted for this plan). `npx vitest run`, `npm run smoke`, `npm run package` with the packaged `GearScape.exe --smoke`, and `node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge` pass before task 1 and after every task.

**Order.** After Getting there and its reviews, before stage 3b. The rulings: "Built after stage 3a, because it changes the same selection code."

**Review.** Reviewed once before task 1 (2026-10-15, twelve findings, all applied; D7 was turned back to W§5.2 and D25 to D29 were added). Section 10 says what became of each. Findings of a later review go there too.

---

## 1. Global Constraints

These bind every task. A task that cannot keep one of them stops and reports; it does not work around it.

### 1.1 Data and network

1. Never read anything under the user's home `.runelite` directory. Never contact `sync.runescape.wiki`.
2. Never print, copy or commit real account data. Fixtures use invented account names ("Test Main", "Iron Tester") and the four synthetic banks of stage 2a (`early`, `mid`, `late`, `edge`). A Slayer task in a fixture is a task name of the game's own table with invented amounts.
3. No task of this plan sends a request to the wiki. Everything it needs is saved (section 2): the data of stages 2a and 3a and of Getting there under `SAVED`, and the answers the Wilderness spec was written from under `SAVED\wilderness`. A task that believes it needs a request stops and reports; it does not send one. (Were one ever agreed to in the chat, it would be single and serial, with the User-Agent `GearScape/2.0 (OSRS account helper; dev)`, logged, and named in the report.) At run time the app's own loader of the item index asks for one more field of the same requests (task 2); that is the app, not a task.
4. The saved data comes first. `SAVED` is `E:\Koding\gearscape-saved-2a`; `scripts/data/saved.mjs` stays the one module that knows its layout, the folder `wilderness` included (task 2).
5. Tests run under plain Node with no network, no Electron and no real files outside temp directories. Fixtures live in `test/fixtures`. No test reads the saved-data folder.

### 1.2 Code base rules (enforced by `test/shell.test.js`, `test/renderer/page.test.js`, `test/renderer/views/index.test.js`, `test/renderer/motion.test.js`, `test/renderer/theme.test.js`, `test/preload.test.js`, `test/main/ipc.test.js`)

6. ES modules. Node built-ins are imported with the `node:` prefix.
7. Only `src/main/index.js` and `src/preload.js` import `electron`.
8. `src/shared` imports nothing outside `src/shared`. JSON files under `src/shared/data` count as inside. Only `src/main/index.js` imports `src/shared/data/index.js`; pure functions take the tables as arguments; scripts and tests read the JSON files with `readFileSync`.
9. `src/main/ipc.js` and everything it imports stay free of Node built-ins and of electron.
10. All network and file access happens in the main process. The renderer talks only to `window.gearscape`, and only `src/renderer/index.js` touches it. No `fetch`, `localStorage`, `require(` or dynamic `import(` in the renderer.
11. No inline event handlers: `data-action`, `data-input`, `data-enter`, run by the delegated listeners. Every action a view defines is used by its markup, and every name its markup uses is defined.
12. Every interpolated value goes through the `html` tag; `raw()` only for constants of the source. Only `src/renderer/index.js` writes `innerHTML`. An item name, a task name and a master come from the wiki or from a file on the user's disk: they are data.
13. `render(data, state)` is pure. External links are `data-action="open-external"` buttons whose URL passes `isAllowedExternal`; no `<a href>`. Images load from `https://oldschool.runescape.wiki/images/` only.
14. The production Content Security Policy is unchanged, in `src/index.html` and in `forge.config.js`.
15. A stylesheet styles no class that neither the page nor the renderer uses, uses no token `app.css` or `theme.css` does not define, declares no animation outside `motion.css`, fades only colours, `opacity` and `transform`, and has no font size under 11 px (L§6). Enter motion only on navigation (L§4): flipping the switch, changing a setting or opening a fold never marks the view.
16. Unknown is never shown as zero, and never turned into yes or no. An item without a price and without a row of the death table has a loss that is not known and is named as such; a figure that cannot be worked out is `null` with the reason why (no prices, bank not known), never 0.
17. UI text is English.

### 1.3 Reason rules

18. Every sentence the app shows about a setup comes from the reason catalogue (`src/shared/setup/reasons.js`) through `reasonSentence()`, built with `reason(code, params)`. No module composes a sentence, the help texts of the Settings section and the loss of a Recommended row included. A new or changed sentence is made in one commit together with its catalogue test, W§6 (the Wilderness spec's catalogue table) and section 5.4 of this plan. Labels of controls, headings and the options of a select ("Wilderness risk mode", "Wilderness", "Through the Wilderness", "3 — not skulled", "25,000 gp") are UI text.
19. Sentences say "found in your synced bank" and "not found in your synced bank". No string in `src/` contains "you own", "you do not own" or "you don't own".
20. One mechanism. A Wilderness setup is a `SetupResult` built by `buildSetup()` from the one slot walk of `select.js`, shown by `setupPanel()`. What an item costs to lose and what the game compares it by come from `riskOf()` alone; which items the game keeps, from `keptOf()` alone. The one exception is the dry run's own check (task 9), which works the numbers out by itself on purpose.
21. Pure logic takes plain data in and returns plain data out: no `Map` or `Set` crosses IPC, no function reads the clock, and building the same thing twice gives the same result.

### 1.4 Process

22. Test first: write the named tests of a task, see them fail, then write the code.
23. One commit per task on the current branch, with the message the task gives and a second `-m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. Small commits inside a task are welcome while the suite passes at each. Never push. Never rewrite history. Never `--no-verify`.
24. Dev scripts live under `scripts/`, are `.mjs`, run under plain Node 22.7 or newer and take the saved-data root as `--saved <dir>`.
25. A number a test pins that the Wilderness spec or this plan does not state is worked out by hand from the fixture and written next to the assertion as a comment that shows the working (prices and values of the fixture slices, never a figure copied from the simulation of W§5).
26. A task that changes a name or a shape of section 5 changes that section in the same commit and says so in its report. A report is brief: contract deviations a later task must know, and problems that are really open.
27. Text files stay LF (`.gitattributes`). A tool that writes CRLF is followed by a conversion back; `git diff --check` is clean before every commit.
28. The user may run the packaged app from `E:\Koding\GearScape-app`. Never stop it, and never write into that folder.

---

## 2. Saved data and research

### 2.1 What `SAVED\wilderness` holds

The folder the Wilderness spec was written in (W, Appendix E). Nothing in it is account data.

| Path | What it is | Measured for this plan |
| --- | --- | --- |
| `wiki/*.wiki.txt` | The wikitext of 83 pages fetched on 2026-10-13, each with a first line `<!-- <title> rev <revid> <timestamp> -->`. Among them the three pages the death table is held to: "(broken)" (rev 15368866, 8,689 bytes, 70 `plink` cells), "(l)" (rev 15350283, 4,887 bytes) and "Perdu" (rev 15367239, 13,469 bytes, 58 `StoreLine` entries). | 83 files, 5.7 MB with the answers below |
| `wiki/req3-bucket.json`, `req-bucket-5000.json`, `-10000.json`, `-15000.json` | The four answers of the `infobox_item` bucket with the fields `page_name`, `item_name`, `item_id`, `value`, `high_alchemy_value`, `tradeable` (16,900 rows). They lack `page_name_sub`, `version_anchor` and `default_version`, so they do not replace the item rows of stage 2a. | — |
| `wiki/item-values.json` | Item id → `{ name, page, value, highAlch, tradeable }`, made from those four answers. | 16,043 ids, 16,042 with a `value`, 10,445 untradeable. Fire cape (6570) 65,007; Fighter torso (10551) 65,006; Dragon defender (12954) 68,007; Barrows gloves (7462) 100,000 (the wiki's figure for keeping is 74,400, K6); Avernic defender (22322) 2,500,000 (600,000 for keeping, K10); Ferocious gloves (22981) 100,000; Elidinis' ward (f) (27251) 5,750,000. |
| `wiki/req1.json` … `req8.json` | The raw answers of the page requests. | — |
| `scripts/` | The simulation: `harness.mjs`, `death-table.mjs` (parses "(broken)" and "Perdu"), `sim-lib.mjs`, `rules.mjs`, `d-sim.mjs` and the rest. Read for the method; do not copy them into the repository. | — |
| `out/` | Their outputs (`sim-k3.md` and the others of W Appendices B and C); `out/pages/` copies of strategy pages. | — |
| `RULINGS.md` | The project lead's rulings, folded into W§11. | — |

### 2.2 Measured for this plan

On `SAVED`, with the app's own parsers (a throwaway script in the session scratch folder, not kept):

- **The three signals of W§3.2.** `parseBossPage` gives 9 rows under the section "List of bosses > World bosses > Wilderness bosses" (Chaos Fanatic, Crazy archaeologist, Scorpia, King Black Dragon, Chaos Elemental, Revenant maledictus, Calvar'ion & Vet'ion, Spindel & Venenatis, Artio & Callisto), which name 11 rows of `boss-keys.json` (Revenant maledictus has none). The strategy pages of the same 11 carry `[[Category:Wilderness]]`. `normaliseMonsterRows` has `krystilia` (lower-case) in `assignedBy` of a monster row of 10 of them, all but the King Black Dragon.
- **Krystilia's categories.** 37 Slayer categories have a monster row Krystilia assigns: abyssal demons, ankou, aviansie, bandits, bears, black demons, black dragons, black knights, bloodveld, chaos druids, dark warriors, dust devils, earth warriors, ents, fire giants, ghosts, greater demons, green dragons, hellhounds, hill giants, ice giants, ice warriors, jellies, lava dragons, lesser demons, magic axes, mammoths, moss giants, nechryael, pirates, revenants, rogues, scorpions, skeletons, spiders, spiritual creatures, zombies. The dry run's Slayer pass already makes one run of each with Krystilia as the master (`slayerRunInput`, `krystiliaCategories`).
- **The strategy pages** of the 11 are among the saved gear pages: Artio 15,220 characters, Callisto 16,199, Calvar'ion 19,542, Chaos Elemental 21,654, Chaos Fanatic 5,927, Crazy archaeologist 6,177, King Black Dragon 37,442, Scorpia 8,154, Spindel 15,782, Venenatis 21,925, Vet'ion 18,266. None is among the test fixtures yet.
- **Item rows** of stage 2a (`review-opus2-b41c/data/items_*.json`): no `value`. Locked copies are versions of the item's page with an anchor that begins "Locked" (Fighter torso (l) 24175, "Locked"; Fire cape (l) 24223; Fighter torso (l)(or) 28069 on the page "Fighter torso (or)"); broken Barrows pieces are the version "0" (Dharok's greataxe 0, 4890, anchor "0", tradeable); a charged weapon may be traded (Trident of the Seas (full), 11905) or not (Toxic blowpipe, 12926; its empty version 12924 is). The copies of Last Man Standing and of other minigames are pages of their own ("Dharok's greataxe (Last Man Standing)"), so the cheapest traded version of an item's own page (`tradeOf`) never prices an item by such a copy.

In the code as it stands (read for this plan):

- `engines.callOf` sets `wilderness: forTask && built.task.wilderness`: true only for an activity the account's Krystilia task counts for. The location condition of §7.4 (`conditions.js`, `location`) is also met for any setup whose own weapon lists hold a Wilderness weapon; nine bosses far from the Wilderness list an Ursine chainmace or a Webweaver bow among others (W§3.2, fourth signal).
- `taskFlags` of `buildSetup.js` (the general Wilderness table forced on a Krystilia task) and the note `WILDERNESS_TASK` read `call.wilderness`.
- The summaries of the boss list and of every setup are built in `stageOfBoss` and `stageOfTask` with a context that holds no prices (`buildAccount`), on purpose: the list must not be rebuilt every five minutes.
- The dataset registry (`src/main/wiki/index.js`) judges a cached copy by its age alone.
- Settings are app-wide and checked in `src/main/settings.js`; `gs:settings:set` passes every key to `settings.set`, which keeps only valid ones.
- Bank mode draws only what was found (L§10); a slot's sentences may still name what was not found.

Measured for the review (section 10), with throwaway scripts in the session scratch folder on `SAVED\wilderness\wiki\item-values.json`, the saved alias map (`wiki-research-7f3a\dl\tools_equipment_aliases.json`), the saved prices (`wiki-research-7f3a\v2\latest.json`) and `SAVED\wilderness\scripts\death-table.mjs`:

- **Alias families of the death table's names** (D25). The map sends 28067 Fighter torso (or) and 28069 Fighter torso (l)(or) to 10551 Fighter torso, 19722 Dragon defender (t) and 27008 Dragon defender (l)(t) to 12954 Dragon defender, 42 recoloured Slayer helmet (i) ids (19641 and 25179 Black slayer helmet (i) among them) to 11865 Slayer helmet (i), and the Masori assembler to Ava's assembler. Over the names of the simulation's table, 136 ids are reached through a family only (ornamented, locked and ornamented, recoloured and Deadman copies), and none through the families of two entries. Values: Fighter torso (or) 65,006, Dragon defender (t) 68,007, Black slayer helmet (i) 90,000.
- **The list of "(l)"** (30 entries) maps as 5.3 says: 27 to `lost` rows of "(broken)" (the nine "(l)(or)" are versions of pages "… (or)" that the map sends to the base item), Rune pouch (l) and Divine rune pouch (l) to their own pages, Ancient sceptre (l) (27626) to the page "Ancient sceptre", which "(broken)" does not list (its four coloured forms it does). The page's line 12 says a locked item not on the list behaves like its unlocked form (D7).
- **"(broken)" and Perdu** share four items: Ava's assembler (Perdu 7,000, repair 240,000) and the imbued Guthix, Saradomin and Zamorak capes (Perdu 250,000, repair 96,000).
- **Prices** (the mid of high and low, rounded): Magic shortbow 750, Magic shortbow scroll 49,853, Black mask 854,553, Facemask 659, Anti-dragon shield 129, Dragonfire shield 3,440,797.

### 2.3 Requests of this planning session

None. Nothing was fetched; nothing was read from a `.runelite` folder. The review's measurements read saved files only.

---

## 3. Decisions this plan makes

Reviewers: these are deliberate. Each says why. The rulings themselves are W§11; they are not repeated here, only what this plan decides beyond them or how it fits them to the code.

| # | Decision | Why |
| --- | --- | --- |
| D1 | **The zone travels on the call.** `SetupCall` gains `zone: 'in' \| 'approach' \| 'task' \| null` and `wildernessTask: boolean`. `wildernessTask` is today's test (the account's task is from Krystilia and is shown for this activity: `taskCtx.onTask === true && built.task.wilderness`). `zone` is the activity's own (`activity.wilderness?.zone`, a boss's) where it has one, else `'task'` where `wildernessTask` is true, else null. `wilderness` becomes `zone === 'in' \|\| zone === 'task'` (W§3.4). One helper, `callZone(activity, wildernessTask)` of `context.js`, works it out; `callOf` of the engines is its one caller. | The King Black Dragon is in a zone of its own (ruling 4: the rule on, Wilderness weapons off). A boss's own column decides for the boss; a task from Krystilia decides for its activities, as today. |
| D2 | **What speaks of the task reads the task.** `taskFlags` (the general Wilderness table forced or avoided, amendment 11.6) and the note `WILDERNESS_TASK` read `call.wildernessTask`, not `call.wilderness`. `WILDERNESS_BOSS` stands where `call.zone` is `in` or `approach` and `WILDERNESS_TASK` does not. | Those rules are about a task. With `wilderness` true at Callisto, a Duradel task for Callisto would read "Duradel assigned this task, so it must be done in the Wilderness". |
| D3 | **At a boss the location condition reads the zone alone.** For an activity of kind `boss`, `location` answers `met` when `call.wilderness` is true and `unmet` otherwise; the heuristic "a setup whose own weapon lists hold a Wilderness weapon is written for the Wilderness" is not asked there. It stays for Slayer and monster activities, which have no curated zone. An item the wiki lists keeps `wikiListed` and is judged as before. | The column is curated and checked against the wiki (W§3.2); the heuristic marks nine bosses far from the Wilderness, where a held Viggora's chainmace could otherwise be worn as a fill. Task 1 counts how many picks of the four banks change. |
| D4 | **The risk profile.** `call.risk = { zone, kept, limit, on }` is added by the engines to a call with a zone, from the settings, in `setup()` and `selfCheck()` only: never to the calls of the boss list and never to its summaries (W§7.6). `riskProfile(call, settings)` of `risk.js` is the one place that makes it. Every pure module reads `call.risk`; a call without it is exactly today's. | The rule needs prices, which only a setup has. A list judged by the rule would be rebuilt with every price fetch. |
| D5 | **Settings, and where the switch is remembered.** `wildernessKept` (3, 4, 1, 0; default 3), `wildernessLimit` (10,000, 25,000, 50,000, 100,000; default 25,000) and `wildernessRiskOff`, a list of the activity ids whose switch is off (at most 300, each `boss:…`, `slayer:…` or `monster:…`, default empty), all three in `src/main/settings.js`. No setting without a limit. | Ruling 1 lists four limits; the switch of ruling 4 is what shows the setup without the rule, so "no limit" would add a second way to do less. The rulings call kept and limit "a setting", and "remembered per activity" is a way of reading the app's setups, like `setupMode`, not a fact about an account; app-wide settings need no new account call (the travel plan's review made account writes narrow). Storing only the activities that are off means a new activity starts on. |
| D6 | **With the switch off the setup still states its figure**, where prices and the death table are there (D28). The picks are today's; `summariseRisk` still works out the game's kept items and the figure on them, nothing is designated, and an item the wiki says is lost for good is named in `RISK_GONE_WORN` instead of being counted (W§5.6 "Risk mode off", W§6.1). | The user sees what the normal setup costs (568,000 gp and a Fighter torso at Vet'ion with the mid bank) beside the cheap one. A figure that left the torso out in silence would break rule 16. |
| D7 | **A locked copy follows its item's row, as W§5.2 orders it** (turned back in review, finding 1). A `broken` row whose `aboveLevel20` is `breaks` costs its repair (plus the price of `plusPriceOf`), locked or not. Basis `mangled` at `mangledRepair` (500,000) is only for a locked copy (its version anchor begins "Locked", or its name holds "(l)") of a `broken` row whose `aboveLevel20` is `lost`, and of an item of `lockedMangled` (D25). An unlocked copy of a `lost` row is `gone`. | The saved page "(l)" (`SAVED\wilderness\wiki\_l_.wiki.txt:12`, rev 15350283) says that a locked item not on its list (the Fire cape (l) is its own example) was locked before the rework of 17 June 2026, is discontinued, and behaves like its unlocked counterpart, that is, it breaks. Its list names exactly the items whose row is `lost` (and the rune pouches and the Ancient sceptre, D25). So a Fire cape (l) costs 150,000, a Dragon defender (l) 240,000 and an Avernic defender (l) 600,000 (I5) to repair; a Fighter torso (l) or an Infernal cape (l) is mangled at 500,000. The plan's first version priced every locked copy as mangled, which the page contradicts and which lowered the Avernic defender (l) by 100,000. |
| D8 | **Barrows pieces are named in the table.** W§5.2's keep value of "a Barrows piece" (the price of its broken version, K9) needs to know which items those are. `death-items.json` gains `keepByBroken: [{ items, source, evidence }]` with the 24 pieces of the six brothers; the keep value is the price of the version of the item's page whose `versionClass` is `broken`. | No field of the data says which items are Barrows equipment; the condition table's Barrows sets name pieces for a set rule, not for this. A list the validator checks (every page has a broken version) is the honest form. |
| D9 | **A cached item index without values is not current.** A dataset definition may give `current(value) → boolean`; the registry treats a copy that fails it as past its time: answered at once and fetched again in the background, like any expired copy. The item index's test is "some row has a numeric `value`". | W§7.3: "A cache written before the change has no values; the item index is then fetched again on the next start." The registry judged a copy by its age alone, so a user's cache would hold no values for up to seven days. |
| D10 | **The death table is held to saved pages, not to a dataset of the app.** `validateDeathItems` reads the three pages from `SAVED\wilderness\wiki` through `saved.mjs` when the dev script runs, and from the fixtures in the tests. The app ships the table and reads no "(broken)" page at run time. | W§7.3 extends the request of §3.4; in the code §3.4's pages are saved data that dev scripts read, and no runtime dataset of curated-source pages exists. The app needs the table, not the pages. |
| D11 | **Where the code lives.** `risk.js`: `buildDeathIndex`, `riskOf`, `isWearable`, `isCheap`, `riskProfile`, `keptOf` (task 4), `summariseRisk` (task 5). `select.js`: the walk with the rule (task 5). `buildSetup.js`: the notes in their order, `SetupResult.risk`, the invariants (task 6). `recommended.js`, `inventory.js`: their figures (task 6). `fill.js`: `rankSlot`, `comparedMetrics` (task 5). `context.js`: `callZone`, `tradeOfId`, `deathIndex` on the context (tasks 1, 4). | W§7.8, fitted to the modules as they are. `notesOf` stays the one place the order of the notes is written. |
| D12 | **Candidate lists come from one walk of the slot.** W§5.1's simulation listed a slot's candidates by marking each pick unusable and walking again. The implementation adds `candidatesOf(slot, state, weapon)` to the walk: it judges every entry of the slot's list as `walkList` would (the same `judge`, the same part of a multi-style cell, stopping at a "None" row) and keeps every accepted entry with its found copy, then appends the fill candidates in the order `fillSlot` ranks them (`rankSlot`, rows with a positive value in a compared bonus only). A slot a row of required items locks has instead the row's found entries, in `lockedPick`'s order (D26). The rule then runs as W§5.6: a first run without explanations learns the weapon, the candidates, `best`, `cheap` and the keepers; the second walks with the vetoes; the order check of step 8 repeats the second without explanations until it holds, and the last pass explains once. | One walk per slot instead of dozens, and every candidate has passed the same conditions, label hint and ammunition rules as a pick. The dry run holds the time (task 9). |
| D13 | **The gain is in the bonuses `FILL_STAT` compares.** The first and second bonus of `COMPARED` of `fill.js` for the class the open slots are filled for (`fillClass` of the walk), exported as `comparedMetrics(cls)`. `{metric}` of `RISK_KEPT` is the name `fill.js` gives the bonus ("strength bonus", "ranged strength", "magic damage"), `{gain}` the difference as the game shows it. | W§5.6 step 5.3 names "the first bonus §8.5 compares"; one list of bonuses keeps the fill and the gain from drifting apart. |
| D14 | **Sentences.** W§6 as the rulings leave it, with the additions this plan makes, which the Wilderness spec carries since this plan was written (W§6.1, 6.2, 6.7): `RISK_MODE_OFF` and `RISK_GONE_WORN` (D6), `RISK_SETTING_HELP` (the help texts of the Settings section, rule 18), the form `gone` of `RISK_LOSS` (a Recommended row of an item lost for good, and a pick with the switch off), the form of `RISK_LOSS_UNKNOWN` without a value (a Recommended row), and a form for 1 of every sentence with `{kept}`. A limit and a game value are written in full ("25,000 gp", `formatNumber`); a price or a loss through `formatGp` ("about 7.4K gp"). `RISK_LAIR_FEE` is not built (ruling 8). The review added, marked "(review)" in 5.4: `RISK_LOSS_PRICE` (the form `price` of `RISK_LOSS` as a code of its own, ESTIMATE, finding 10); `RISK_BUY` as ESTIMATE; `RISK_SETTING_HELP` `kept` as a RULE sentence followed by `RISK_KEPT_RULE` (finding 10); the forms `required` of `RISK_WEAPON_UNKEPT` and the optional `required` of `RISK_MODE` (D26); the optional `plus` of `RISK_LOSS` converted and of `RISK_ASSUMED_VALUE` (D27); the forms of `RISK_SPECIAL_LEFT` by `cause` and of `RISK_INV_ITEM` by what is known (finding 11); `RISK_PVM_DEATH` `approach` narrowed to the instance and with the warning of G16 (finding 12). Task 4 writes each into W§6, and G16 into W Appendix D, in its commit (rule 18). | Rule 18; ruling 4 needs the two sentences of the switch; "one of the 1 most valuable items" is no English. A limit is an exact setting that reads as its option reads. A code has one provenance (`reasons.js`), so a sentence that states a wiki rule and one that gives GearScape's price cannot share a code. |
| D15 | **Where the panel draws it** (L§9 fitted). The switch stands in the line of controls, as the on-task switch does, with `RISK_MODE` or `RISK_MODE_OFF`, and `RISK_NO_PRICES` where it stands, beside it. Above the panel, quiet, the notes that say or qualify the figure: `WILDERNESS_BOSS` or `WILDERNESS_TASK`, `RISK_TOTAL`, `RISK_EXCLUDES`, `RISK_NOT_COUNTED`, `RISK_GONE_WORN`, `RISK_WEAPON_UNKEPT`, `RISK_CHECK_GAME`, `RISK_SKULL`, `RISK_PROTECT_ITEM`. The wiki's background rules fold under "Wilderness rules (N)" (fold `risk`): `RISK_KEPT_RULE`, `RISK_PVM_DEATH`, `RISK_SPECIAL_LEFT`. The doll marks a slot whose pick the game keeps (`kept`, a new mark in the key); its card and the opened slot show `RISK_KEPT`, `RISK_KEPT_FREE` and its loss line (`RISK_LOSS`, `RISK_LOSS_PRICE` or `RISK_LOSS_UNKNOWN`) among the details. A carried special-attack weapon shows its risk line, quiet. A Recommended alternative shows its loss line quietly after its price, in the list and in the card of the doll. An inventory's risk notes stand under its grid. | L§9: what changes how a setup is read stands above, quiet, and reference material folds; the review of that pass found notes that change the reading folded away, so every note that qualifies the figure stays with it. Q3 asks the user. |
| D16 | **The boss list draws a mark and no figure** (W§7.6): a badge "Wilderness" (zone `in`) or "Through the Wilderness" (`approach`) beside the tier, on the row and on the page of the boss. A Wilderness boss's state is what it is without the mark. | The list is built without prices; a figure without its notes would mislead. |
| D17 | **Summaries with the rule belong to the setup.** For a call with a profile whose switch is on, `setup()` builds the summaries with the priced context and the profile, kept with the setups of that price fetch under a key of the activity, the on-task switch, the monster and the profile; the strip, the default variant, `chosen.by` and `VARIANT_DEFAULT` read them. With the switch off the setup reads the list's summaries. | W§7.6; the strip, the default and the setup then agree (W§5.6 "Default variant"). |
| D18 | **A Krystilia task needs the exporter.** A task whose master the sync does not name (RuneLite's config alone) is no Wilderness activity, and no switch of W§3.3 is drawn, until the user answers Q1. | The rulings do not speak of that switch; building it means a new narrow account call and a change of the task facts that Getting there's Wilderness fold reads as well (travel plan, section 11, finding 5). It is the user's to decide. |
| D19 | **The special-attack weapons and the inventory** follow W§5.6 step 10 and W§7.5: a special weapon is carried only when it is wearable and cheap and its keep value times 1.25 is at most the floor, or takes a free place as a keeper; the others are named in `RISK_SPECIAL_LEFT`, one note per cause (`limit`: over the limit with no place free; `order`: cheap, but within the margin of the floor; `gone`; `unknown`: not wearable for want of a rule), and are not added as `INV_SWITCH` lines. The inventory decides nothing new: it gains a total and notes (`RISK_INV_TOTAL`, built by ruling 8; `RISK_INV_ITEM`; the looting bag; the rune pouch). | As written; one place for each rule. |
| D20 | **What a figure counts.** Everything worn and every carried special-attack weapon, but ammunition a weapon fires (arrows, bolts, darts, javelins: a stack of unknown size), which is named in `RISK_AMMO` with the price of one piece and is in no kept set and no figure. A blessing in the ammunition slot is one item like any other: it has `pick.risk`, competes for the kept places and is counted (W§5.1). Wherever this plan writes "without the ammunition" it means ammunition a weapon fires. The inventory is a line of its own and is not in the figure (W§7.5, ruling 8). | W§5.6 steps 9, 11 and 12 leave "the ammunition" out because its cost hangs on how many pieces are brought, which is true of a stack and not of a blessing. |
| D21 | **The fixtures.** A new folder `test/fixtures/wilderness`, cut by a new `scripts/fixtures/cut-wilderness-fixtures.mjs` from the saved data: the strategy pages of Vet'ion, Calvar'ion, Callisto, Chaos Elemental, Crazy archaeologist and the King Black Dragon whole, their bucket rows, and the three pages of the death table. The slices of `test/fixtures/setup` (items, equipment, prices, monsters) name those pages too, as they name the Slayer gear pages, and their item rows gain `value`. The tests' synthetic banks are the four of stage 2a. | W§8 asks for these pages; one set of slices serves every folder, as since stage 3a. Calvar'ion is added to W§8's five for S5. |
| D22 | **The dry run's own check** (task 9) reads `death-items.json`, the seeded item index (with its values), the seeded alias map and the seeded prices, resolves names by its own lookup of the item rows and follows the alias map to a name's family as D25 says, works out each item's loss, keep value and limit value by W§5.2 (with D7, D8, D25 and D27) without `risk.js`, and holds every bank setup of a Wilderness activity to them. Its own numbers are those of D7: a Fire cape (l) 150,000, an Avernic defender (l) 600,000, a Fighter torso (l) 500,000 mangled, a Fighter torso (or) gone. A golden table of three lines of W Appendix B (Vet'ion, mid bank, "Melee"; Callisto, mid bank, "Magic"; Calvar'ion, late bank, "Melee"), the picks and the designated keepers worked out by the simulation and checked by hand against W§5.4, is held on the saved data. | As the travel plan's D28: a check that asks the code for its own numbers cannot see a wrong number. |
| D23 | **The smoke runs a Wilderness boss.** The seeded profile holds the six Wilderness pages of the fixtures; the Bosses view's smoke steps also open the first row of the list that has a setup and a zone, in "From my bank" and in "Recommended (wiki)", and flip the switch off and on; `seededRunProblems` asks for that setup in both modes. | The task asks it; the profile's mid bank holds what the rule needs at Vet'ion (S1). |
| D24 | **Getting there is unchanged.** Risk on the way to a place (a teleport into deep Wilderness, an obelisk, the lever) is not stated; only the King Black Dragon's `WILDERNESS_BOSS` of the form `approach` speaks of the way. | The Wilderness spec does not cover routes; the travel plan deferred it to "the rule's own sentences", and the figure of the setup is what is carried on the way. Section 8. |
| D25 | **A name of the death table stands for its alias family** (review, findings 2 and 3). `familyIdsOfName(index, name)` of `wikiIndex.js` gives the ids of the name's page (`idsOfPage`) and the equipment ids of the name (`equipmentIdsOfName`), each with `index.family(id)`: the ornamented, recoloured and locked copies the alias map sends there. Every lookup of the death index answers for those ids (`rowOf`, `keepValueOf`, `brokenOf`, `alwaysLostOf`, `lockedMangledOf`). An id that a name of the table names directly belongs to that name's entry; an id reached only through a family belongs to the entry whose family reaches it; an id that two entries reach only through their families is a problem of the validator. So 28067 Fighter torso (or) and 28069 Fighter torso (l)(or) answer the Fighter torso's row (`gone`; the locked one `mangled`), 19722 Dragon defender (t) and 27008 Dragon defender (l)(t) the Dragon defender's (repair 240,000), the recoloured Slayer helmet (i) ids (19641, 25179 and the others the map sends to 11865) the converted row of the Slayer helmet (i); the Masori assembler, which the map sends to Ava's assembler, keeps its own row of "(broken)". The table gains `lockedMangled: [{ items: ['Ancient sceptre'], source, evidence: ['I32'] }]`: the one item of the list of "(l)" that is neither a `lost` broken row nor a rune pouch; its own page says a locked copy is mangled and costs 500,000 to repair (I32). The unlocked Ancient sceptre gets no row (section 8). | The walk finds held copies through the family (`resolveName`), while the table answered for a name's page and equipment name alone: a Fighter torso (or), lost for good, was `unknown` with a value of 65,006 and worn at a limit of 100,000 (against ruling 7); a Dragon defender (t) and a Black slayer helmet (i) were worn unprotected as "not counted"; at lower limits `SKIP_RISK_UNKNOWN` said "no wiki rule", untrue. The alias map is the wiki's own, and the page "(l)" itself lists the Fighter torso (l)(or), so this does not grow the table by analogy (W§7.2). No synthetic bank held such a copy, so the edge bank gains one (task 3). |
| D26 | **A slot a row of required items locks, under the rule** (review, finding 4). Its candidates are the row's found entries in the order `lockedPick` places them; `best` is `lockedPick`'s answer (today's pick), `cheap` the first of them that is wearable and cheap. Step 5: after the weapon, each locked slot whose `best` has a limit value above the limit takes the next free place, in the order of `WORN_SLOTS`, before the wanted slots by gain (W§5.6 step 2: "treated like the weapon in step 5"); it then wears `best` and is designated. A locked slot that is not a keeper (no place free, kept 0, dropped by step 8) wears `cheap`, with the `SKIP_RISK_*` reasons on the found entries ahead of it. Where its row has no wearable cheap found entry it wears `best` all the same, as the weapon is worn: its loss is in the figure, `SelectionRisk.requiredUnkept` holds it, the setup carries `RISK_WEAPON_UNKEPT` of the form `required` and `RISK_MODE` names it in `required`; a `gone` best is named in `RISK_GONE_WORN` (W§7.9 invariant 1). Invariants 3 and 8 of `checkSetup` and the dry run's `keptBeyondSetting` excuse an item of a locked slot over the limit and outside the kept items exactly when `RISK_WEAPON_UNKEPT` names it and no found entry of its row is wearable and cheap. | Read as the weapon, the lock wore a Dragonfire shield on a Krystilia green dragons task, or a Slayer helmet (i) on dust devils, over the limit and unkept at kept 0 or 1, though the same row's Anti-dragon shield or Facemask was found and meets the row; only the weapon had a sentence for that, `RISK_MODE` became false, and invariant 8 and the dry run disagreed. The row decides what the slot must do, not which copy; the place after the weapon keeps the better copy (a Slayer helmet's bonus on task) wherever the setting allows. |
| D27 | **A converted item's loss includes what cannot be got back** (review, finding 5). A `converted` row may give `plusPriceOf: name \| null` (default null): a tradeable item the player loses with it that the killer does not get. The Magic shortbow (i) converts to a Magic shortbow with `plusPriceOf` "Magic shortbow scroll" (I15: the bow cannot be reverted, the scroll not reclaimed). Its price is added to the loss and to the assumed keep value; `RISK_LOSS` (converted), `RISK_ASSUMED_VALUE` and `SKIP_RISK_LIMIT` carry the sum, the first two name the scroll (`plus`). At the saved prices the bow is about 750 gp and the scroll about 49,900 gp: a Magic shortbow (i) costs about 50,600 gp to lose, a keeper at limits under it. | The row counted the plain bow alone, so each Magic shortbow (i) left about twice the default limit out of the figure without saying so (`RISK_EXCLUDES` does not name it) and was classed as cheap. It is the mid bank's weapon at Artio and the Chaos Fanatic. The evidence is the row's own (I15); no row is added. |
| D28 | **Without prices, or without the death table, there is no figure, whatever the switch says** (review, finding 6). The walk is today's; `selection.risk` has `total` null, `kept`, `lost`, `notCounted`, `gone`, `leftOut`, `keepers` and `requiredUnkept` empty, `weaponUnkept` null, and no pick carries `risk`. `why` is `'noTable'` before `'noPrices'` before `'off'`; the switch's state stays in `risk.on`. Notes: `RISK_MODE_OFF` where the switch is off and `RISK_NO_PRICES` where prices are missing, both where both hold; with the switch on and no prices `RISK_NO_PRICES` stands in `RISK_MODE`'s place. Beyond those, the notes of Recommended mode (W§7.4: `WILDERNESS_BOSS` or `WILDERNESS_TASK`, `RISK_KEPT_RULE`, `RISK_CHECK_GAME`) and `RISK_PVM_DEATH`; no `RISK_TOTAL`, `RISK_EXCLUDES`, `RISK_NOT_COUNTED`, `RISK_GONE_WORN`, `RISK_WEAPON_UNKEPT`, `RISK_SPECIAL_LEFT`, `RISK_SKULL` or `RISK_PROTECT_ITEM`. A missing death table has no sentence of its own: the app ships the table (`tables.deathItems`), so its absence is a fault, a line "risk table: …" of `checkSetup`, and an engines test pins that the shared build has a death index. | Without prices `riskOf` leaves every tradeable item `unknown` with the wiki's value as its keep value: a switched-off setup would print `RISK_TOTAL` "at GearScape's prices" made of repair costs alone, list every tradeable item in `RISK_NOT_COUNTED` and rank the kept items by item values, a figure where W§5.6 "Missing prices" says there is none. `RISK_NO_PRICES` says prices are not downloaded, which is untrue of a missing table. |
| D29 | **Recommended: groups and words** (review, finding 8). An alternative of kind `group` gets the risk of its found member (`riskOf` of its `ownedId`), else of the item it is shown by (`namedId`, as `tradeOf` answers for a group's price), with its loss line, `RISK_LOSS_UNKNOWN` where no loss is known. An alternative of kind `text` (a name that is no item, "Warm clothing") has `risk` null: it names nothing to lose. Ruling 9's "every row" is read as every alternative that names an item or a group; a row of words alone ("None") has no alternative. | The saved Wilderness tables are full of groups (God blessing, God capes, Imbued god capes, Ardougne cloak, Explorer's ring, the blessed d'hide pieces, God book; Vet'ion has God blessing and Ardougne cloak), and "risk on every alternative that is an item" left them null against ruling 9 and T3. |

### 3.1 Questions for the user

Each has a default that is safe without an answer; the task named builds the default and its report repeats the question.

| # | Question | Default built until answered | Task |
| --- | --- | --- | --- |
| Q1 | W§3.3 proposes a switch "I am doing this task in the Wilderness" in the Slayer view for a task whose master the sync does not name (RuneLite's config without the Account Data Exporter), stored per task, which would turn the rule on by hand. The rulings do not speak of it. Should it be built? It would add a narrow account call (as "I have this" of Getting there), `account.manual.wildernessTask`, and make such a task a Krystilia task everywhere, Getting there's Wilderness fold included. | Not built (D18). A task is a Wilderness activity only when the exporter names Krystilia. | 7 |
| Q2 | The sentences of section 5.4: those of W§6 as the rulings leave them, the four this plan adds (`RISK_MODE_OFF`, `RISK_GONE_WORN`, `RISK_SETTING_HELP`, the form `gone` of `RISK_LOSS`) with the forms for 1 kept item, and those the review added (marked "(review)": `RISK_LOSS_PRICE`, the forms `required` of `RISK_MODE` and `RISK_WEAPON_UNKEPT`, the scroll in `RISK_LOSS` and `RISK_ASSUMED_VALUE`, `RISK_SPECIAL_LEFT` and `RISK_INV_ITEM` by cause, `RISK_PVM_DEATH` `approach`). Are the wordings acceptable? | As written. | 4 |
| Q3 | The panel (D15): the figure and what qualifies it above the slots, the wiki's background rules folded under "Wilderness rules (N)", the switch with its line in the row of controls, a mark on the kept items. Is that right? | As D15. | 8 |

---

## 4. File Structure

`C` = create, `M` = modify. The number is the task.

### 4.1 `src/shared` — pure logic

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| M | `src/shared/data/boss-keys.json` | The column `wilderness` on all 71 rows (5.1). | 1 |
| M | `src/shared/data/validate.js` | `validateBossKeys`: the shape of `wilderness` (1). `validateDeathItems` and the readers of the three pages (3). | 1, 3 |
| M | `src/shared/bosses/catalogue.js` | `BossEntry.wilderness`; the activity gets it. | 1 |
| M | `src/shared/setup/activity.js` | `Activity.wilderness`. | 1 |
| M | `src/shared/setup/conditions.js` | `location` at a boss reads the zone alone (D3). | 1 |
| M | `src/shared/setup/context.js` | `callZone` (1); `tradeOfId`, `deathIndex` on the context (4); the comments of `SetupContext` and `SetupCall`. | 1, 4 |
| M | `src/shared/setup/buildSetup.js` | `taskFlags` and `WILDERNESS_TASK` read `wildernessTask` (1); the risk notes, `SetupResult.risk`, the reasons of carried items, the invariants (6). | 1, 6 |
| M | `src/shared/items/wikiIndex.js` | `ItemRow.value`, `valueOf` (2); `familyIdsOfName` (3, D25). | 2, 3 |
| C | `src/shared/data/death-items.json` | The death table (5.3). | 3 |
| M | `src/shared/data/index.js` | `tables.deathItems`. | 3 |
| C | `src/shared/setup/risk.js` | Values, profile, kept items (4); the summary of a selection (5). | 4, 5 |
| M | `src/shared/setup/reasons.js` | The sentences of 5.4. | 4 |
| M | `src/shared/setup/fill.js` | `rankSlot`, `comparedMetrics`. | 5 |
| M | `src/shared/setup/select.js` | The rule in the walk (W§5.6). | 5 |
| M | `src/shared/setup/recommended.js` | `alt.risk` on every alternative of a Wilderness activity (ruling 9). | 6 |
| M | `src/shared/setup/inventory.js` | `InventoryResult.risk`; a special weapon left out is no `INV_SWITCH` line; `checkInventory` holds both. | 6 |

### 4.2 `src/main`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| M | `src/main/engines.js` | `callOf` through `callZone`; `BossRow.wilderness` (1). The death index on the context, the profile, the summaries with prices, the keys of the setups, `selfCheck` (7). | 1, 7 |
| M | `src/main/wiki/itemIndex.js` | `value` in the select; `minValues`; `current`. | 2 |
| M | `src/main/wiki/index.js` | `current(value)` of a definition. | 2 |
| M | `src/main/settings.js` | `wildernessKept`, `wildernessLimit`, `wildernessRiskOff`. | 7 |
| M | `src/main/smoke.js` | `seededRunProblems` asks for the first Wilderness boss's setup in both modes. | 9 |

### 4.3 `src/renderer`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| M | `src/renderer/views/settings.js` | The section "Wilderness". | 7 |
| M | `src/renderer/components/setupPanel.js` | The switch, the risk notes in their places, the fold `risk`, the carried items' lines, the loss of a Recommended alternative, `toggleRiskMode`. | 8 |
| M | `src/renderer/components/setupDoll.js` | The mark `kept`, its entry in the key, the loss in the Recommended card. | 8 |
| M | `src/renderer/components/fold.js` | `FOLDS` gains `risk`. | 8 |
| M | `src/renderer/views/bosses.js` | The badge (D16); the action `setup-risk` (8); the smoke steps of a Wilderness boss (9). | 8, 9 |
| M | `src/renderer/views/slayer.js` | The action `setup-risk`. | 8 |
| M | `src/renderer/styles/setup.css`, `src/renderer/styles/doll.css`, `src/renderer/styles/settings.css` | Their styles. | 7, 8 |

### 4.4 `scripts`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| M | `scripts/data/build-boss-keys.mjs` | `checkTable` gains the three checks of W§3.2; `wikiData` the gear pages' texts. | 1 |
| M | `scripts/data/saved.mjs` | The folder `wilderness`: `wildernessPages`, `itemValues`; item rows with `value`. | 2 |
| M | `scripts/fixtures/cut-setup-fixtures.mjs`, `scripts/fixtures/setup-extra-names.json` | `value` in the item rows (2); the Wilderness pages' names and monster pages in the slices, the extra items of the selection tests, and `bankItems`, the items the cutter adds to a bank (the edge bank's Fighter torso (or), D25) (3). | 2, 3 |
| C | `scripts/fixtures/cut-wilderness-fixtures.mjs` | Cuts `test/fixtures/wilderness`. | 3 |
| M | `scripts/data/validate-curated.mjs` | `deathItems` among the tables, held to the saved pages. | 3 |
| C | `scripts/dry-run-wilderness.mjs` | The Wilderness pass and its own check. | 9 |
| M | `scripts/dry-run.mjs` | Runs the pass; its report lines and verdict. | 9 |
| M | `scripts/dry-run-required.mjs` | `requiredSlotItems`: what the account holds of a locked slot's row, for the D26 exemption of the pass (as built). | 9 |
| M | `scripts/smoke-profile.mjs` | The profile holds the Wilderness pages. | 9 |

### 4.5 `test`

| | File | Covers | Task |
| --- | --- | --- | --- |
| C | `test/fixtures/wilderness/*` | Six strategy pages, their bucket rows, the three death pages, README. | 3 |
| M | `test/fixtures/setup/*` | Item rows with `value`; the slices of the six pages; `banks.json` with the edge bank's Fighter torso (or). | 2, 3 |
| M | `test/shared/setup/data.js` | `WILDERNESS_GOLDEN`, `wildernessRawPage`, `wildernessParsedPage`, `wildernessBucketRows`, `deathPages`, `deathItems` (the table read from `src/shared/data`). | 3 |
| C | `test/shared/data/deathItems.test.js`, `test/shared/setup/risk.test.js`, `test/shared/setup/wilderness.test.js`, `test/shared/setup/wildernessSetup.test.js`, `test/scripts/dryRunWilderness.test.js` | One file per new piece: the table, the values, the selection, the setup, the dry run. | 3, 4, 5, 6, 9 |
| M | Existing tests of every modified file; `test/renderer/views/samples.js` (a Wilderness SetupView); `test/main/engines.test.js`; `test/main/settings.test.js`; `test/scripts/smokeProfile.test.js`; `test/main/smoke.test.js`; `test/scripts/dryRunReport.test.js` | Updated contracts. | all |

---

## 5. Interface Contract

Only what is new or changed. Types are plain JSON unless a line says `Map`.

### 5.1 The boss table, the catalogue and the call (task 1)

```js
// boss-keys.json, every row gains
//   wilderness: null | { zone: 'in' | 'approach', minLevel: int, maxLevel: int | null, source: string }
//   source: 'https://oldschool.runescape.wiki/w/Wilderness#Bosses'. No other key (lairFee left with ruling 8).
//   in        artio 21–29, callisto 35–40, calvarion 21–29, chaos-elemental 50–null ("and deeper"),
//             chaos-fanatic 42–42, crazy-archaeologist 23–23, scorpia 53–55, spindel 21–29,
//             venenatis 35–40, vetion 35–40                                      (W§3.1, L2–L4)
//   approach  king-black-dragon 42–42 (the lever, L6)
//   null      the other 60 rows
// validateBossKeys: a value is null or that shape: zone one of the two, minLevel a whole number of at least 1,
//   maxLevel null or a whole number not below minLevel, source a wiki URL; BOSS_ROW_FIELDS gains 'wilderness'.
// checkTable(table, data) of scripts/data/build-boss-keys.mjs: data gains gearPageTexts: Map<title, wikitext>
//   (the saved gear pages). Problems gain, per row (W§3.2):
//     'row "<key>": wilderness: the page Boss lists it under "Wilderness bosses", and it has no zone'
//     'row "<key>": wilderness: it has a zone, and the page Boss does not list it under "Wilderness bosses"'   (check 1)
//     'row "<key>": wilderness: no page of the row is in the category Wilderness'                              (check 2)
//     'row "<key>": wilderness: zone "in", and Krystilia assigns none of its monster rows'
//     'row "<key>": wilderness: Krystilia assigns one of its monster rows, and its zone is not "in"'          (check 3)
//   "the page Boss lists it": one of its bossPageNames stands in a row whose section ends in "Wilderness bosses".
//   "a page of the row": its strategyPage and morePages. Krystilia: 'krystilia' in a monster row's assignedBy.
//   As built: check 2 is not run for a row with a page whose text gearPageTexts lacks (and no page that has one in
//   the category), check 3 not for a row that names a monster page the monster rows do not hold (and none of
//   Krystilia's among those they do); summary then ends in
//   '; not checked for want of data: the category Wilderness for <n> rows, Krystilia\'s monster rows for <n> rows'
//   (each part only when its count is above 0; "1 row"). On the saved data nothing lacks and the line is as before.
//   The Corporeal Beast typed as "in" is checks 1, 2 and 3 (Krystilia assigns none of its rows); typed as
//   "approach", checks 1 and 2 alone (W§8 C3 named only the first two).
// BossEntry gains wilderness: a copy of the row's value, or null.
// Activity gains wilderness: the boss's value for a boss's activity; null for every other activity.
//   (buildActivity's spec gains wilderness; a copy is kept only for kind 'boss'.)
// BossRow (engines.bosses) gains wilderness: { zone, minLevel, maxLevel } | null (before onTask, which stays last).

// src/shared/setup/context.js
// callZone(activity, wildernessTask) → { zone: 'in'|'approach'|'task'|null, wilderness: boolean }
//   zone: activity?.wilderness?.zone where it is 'in' or 'approach'; else 'task' when wildernessTask; else null.
//   wilderness: zone === 'in' || zone === 'task'.
// SetupCall gains zone, wildernessTask: boolean (the account's Krystilia task is shown for this activity);
//   wilderness keeps its meaning of §7.4 and is set from callZone (D1). risk is task 7's (5.8).
// conditions.js location(cond, ctx, call, state): unchanged for wikiListed and for any activity that is no boss;
//   for call.activity.kind === 'boss': 'met' when call.wilderness === true, else 'unmet' (D3).
// buildSetup.js: taskFlags reads call.wildernessTask where it read call.wilderness; WILDERNESS_TASK needs
//   call.wildernessTask === true and a master (D2).
```

### 5.2 Item values and the dataset registry (task 2)

```js
// infobox_item select gains 'value'. ItemRow (normaliseItemRows) gains value: number | null, a finite number
//   of at least 0 from the row, else null.
// index (buildWikiItemIndex) gains valueOf(id) → number | null: the value of the row that owns the id; null for an
//   id it does not know, a row without a value, and every row of a stand-in index (partial).
// loadItemIndex: DEFAULT_LIMITS gains minValues: 15000. An answer with fewer rows that carry a value is refused
//   (WikiError, kind 'invalid'): the last good copy stays.
// A dataset definition may give current(value) → boolean. createDatasets: isFresh(name) is false for a copy whose
//   value current() refuses; get() answers it at once and downloads in the background, as for an expired copy;
//   status().stale is true for it. 'item-index': current = (value) => listOf(value?.rows).some((row) => Number.isFinite(row?.value)).
//   As built: the item index's test is isCurrentItemIndex of src/main/wiki/itemIndex.js (DATASETS['item-index'].current);
//   a current() that throws refuses the copy. A download whose value current() refuses is refused as well
//   (WikiError, kind 'invalid', "the downloaded copy of <name> lacks what this version of GearScape reads"): the
//   copy at hand stays and the next try waits an hour, so a loader that answers in the old form starts no download
//   per view. The item index's loader never gives such a value (minValues).
//   loadItemIndex's refusal reads "<host> sent <n> item rows with a value, expected at least <min>"; the check
//   stands after those of rows and ids, before the anchors.
// loadSaved(root) (scripts/data/saved.mjs) gains
//   wildernessPages: Map<title, { title, revid, timestamp, content }> | null   the 83 pages of wilderness/wiki,
//     title, revid and timestamp from the first line "<!-- <title> rev <revid> <timestamp> -->", content the rest;
//     null when the folder is not there
//   itemValues: Map<itemId, number> | null      from wilderness/wiki/item-values.json
//   itemRows: each raw row as before with value: the itemValues of its first item_id that has one, else null
//     (the same rows; the seeded cache of the dry run and the fixtures read them).
//   As built: a row without such an id gets no field value (not null), as the bucket leaves the field out of a row
//   without a value; the field stands behind the row's own. In order of file names (default sort). A page file whose
//   first line is no header, or an item-values.json that is no map of digit keys to { value: null | number >= 0 },
//   is an error that names the file. On SAVED: 83 pages; 16,042 values; 15,662 of the 16,900 raw rows carry one,
//   which are 15,662 of the 15,663 rows of the item index.
// The dry run's stats gain itemValues (the item index's rows with a value, null without the dataset) and its report
//   the line "item-index rows with a value: <n>" right behind the dataset lines.
// The setup cutter stops when saved.itemValues is missing; the README counts the rows with a value (1915 of 1964,
//   every row with a numeric id; 2140 of 2191 since the cut of task 3).
```

### 5.3 The death table (task 3)

```js
// src/shared/data/death-items.json  (W§7.2 with D7, D8, D25, D27; ruling 10: citations, no wiki sentence)
// { generatedAt: 'YYYY-MM-DD',
//   rows: [
//     { kind: 'broken',    items: [name], repair: int, plusPriceOf: name | null, aboveLevel20: 'breaks' | 'lost', source, evidence },
//     { kind: 'converted', items: [name], to: [name], plusPriceOf: name | null, source, evidence },   D27
//     { kind: 'rebuy',     items: [name], price: int, source, evidence },
//     { kind: 'perdu',     items: [name], price: int, source, evidence },
//     { kind: 'kept',      items: [name], source, evidence } ],
//   keepValues:   [{ items: [name], value: int, source, evidence }],     Avernic defender 600,000; Barrows gloves 74,400
//   keepByBroken: [{ items: [name], source, evidence }],                 the 24 Barrows pieces (D8)
//   lockedMangled: [{ items: [name], source, evidence }],                Ancient sceptre, I32 (D25)
//   mangledRepair: 500000,
//   alwaysLost:   [{ items: [name], note: 'lootingBag' | 'runePouch' | 'ether', source, evidence }] }
// name: an equipment.json name or an item page; it stands for familyIdsOfName(index, name) (D25): every version
//   of its page, its locked versions among them, every equipment id of the name, and the alias family of each
//   (ornamented and recoloured copies on pages of their own). An id a name of the table names directly belongs to
//   that name's entry; an id reached only through a family, to the entry whose family reaches it.
//   source: the URL of the page. evidence: the ids of W Appendix D the row rests on (['U1', 'I1']).
// The broken rows are the table "PvP breakable items" of "(broken)" (59 rows: one per plink of the table that has
//   a cost and a level column); they are written once from the saved page by a script of the session scratch
//   folder (the method of SAVED\wilderness\scripts\death-table.mjs), and the validator holds them to the page.
//   Ava's assembler and the three imbued god capes stand in "(broken)" and in Perdu's list: they are broken rows
//   only (W§5.2 asks the broken row first), and the perdu check accepts their StoreLines.
// The converted row of the Magic shortbow (i): to ['Magic shortbow'], plusPriceOf 'Magic shortbow scroll',
//   evidence ['I15'] (D27). Every other converted row has plusPriceOf null.
// src/shared/items/wikiIndex.js
// familyIdsOfName(index, name) → [itemId]: index.idsOfPage(name) and index.equipmentIdsOfName(name), each with
//   index.family(id), each id once, ascending. [] for a name that resolves to nothing.
// validateDeathItems(table, { index, pages = null, complete = false }) → [string]   (src/shared/data/validate.js)
//   Shape; every name resolves (familyIdsOfName is not empty; with complete false a name the slice lacks is
//   skipped, as validateItemSets does); no name stands in two entries of rows[], or in rows[] and lockedMangled, and
//   no id that no name names directly is reached through the families of two such entries (D25); every `to` item and
//   every plusPriceOf can be traded; every keepByBroken item's page has a version whose versionClass is 'broken';
//   mangledRepair is a whole number. With pages (Map<title, wikitext> of '(broken)', '(l)', 'Perdu'):
//     the broken rows equal brokenTable(pages.get('(broken)')) in names, repair, plusPriceOf and aboveLevel20;
//     every StoreLine of perduLines(pages.get('Perdu')) is a perdu item, the family of perdu items (its name
//       followed by a space and a tier number: "Ardougne cloak" → "Ardougne cloak 1" … "4"), or the item of a
//       broken row; no perdu row names a family itself;
//     every entry of lockableItems(pages.get('(l)')) maps to one of three: a broken row whose aboveLevel20 is
//       'lost', an alwaysLost row of note 'runePouch', or an item of lockedMangled. An entry maps through its ids:
//       index.idsOfName(entry), else familyIdsOfName(index, the entry without "(l)") ("Void knight top (l)(or)"
//       → its id 27000 on the page "Void knight top (or)", which the alias map sends to the Void knight top); the
//       entry maps to the entry of the table that one of those ids belongs to (D25). An entry that maps to
//       nothing, or to a row that breaks above level 20, is a problem. On the saved data all 30 entries map
//       (section 2.2): 27 to lost rows (the nine "(l)(or)" through the family), the two rune pouches, the
//       Ancient sceptre. A table that needs a row added by analogy to pass is not the answer (W§7.2): the task
//       stops and reports.
// brokenTable(text) → [{ name, repair, plusPriceOf, aboveLevel20 }]; perduLines(text) → [{ name, price }];
//   lockableItems(text) → [name], each as the page writes it ("Fighter torso (l)(or)"): exported beside the
//   validator.
// scripts/data/validate-curated.mjs: FILES gains deathItems; it runs validateDeathItems with complete true and the
//   three pages of loadSaved().wildernessPages, and says "death items: the pages are not saved" without them.
//
// As built (task 3):
// - A broken row of a set of pieces has listedAs: name. Three rows of "(broken)" name a set that is no item
//   ("Decorative armour", "Decorative magic armour", "Decorative ranged armour"; familyIdsOfName gives [] for each).
//   Such a row lists the item pages of the pieces (8 gold Castle Wars pieces; magic hat, top, legs; ranged top,
//   legs, quiver), and listedAs holds the page's name, which the comparison with brokenTable uses; the validator
//   asks each piece for a version whose versionClass is 'broken'. A broken row without listedAs holds one item.
//   Every other row label is its first item. (Contract change: the plan's broken row had no such field.)
// - The converted row of the Ring of suffering (i) lists that page alone: "Ring of suffering (ri)" is an item name
//   on the page "Ring of suffering (i)" (20657), no page and no equipment name, so it resolves to nothing as a
//   name of the table while the page covers it.
// - Rows by kind: broken 59, converted 6, rebuy 3, perdu 54 (one per line of Perdu's list but the four of
//   "(broken)"; twelve lines are families of four tiers, 90 items in all), kept 1. keepValues 2, keepByBroken 6
//   entries (one per brother, 24 pieces), lockedMangled 1, alwaysLost 4 (looting bag, the two rune pouches, the six
//   ether weapons, the Bracelet of ethereum). evidence: ids of W Appendix D (/^[A-Z]\d+$/), at least one.
// - On SAVED: 0 problems with complete true and the three pages; the families add 136 ids to the 424 the names of
//   rows[], lockedMangled and alwaysLost name directly; no id is reached through two entries.
// - wikiIndex.js also exports directIdsOfName(index, name) → [itemId] (idsOfPage and equipmentIdsOfName, each
//   once, ascending; familyIdsOfName is it with index.family) and familyOwners(index, entries) →
//   { owner: Map<itemId, key>, clashes: [{ id, keys, through: 'name' | 'family' }] } for entries [{ key, names }]:
//   the rule of D25 in one place, for the validator and for buildDeathIndex of task 4.
// - validate.js also exports mapLockable(table, { index, text }) → [{ entry, ids, to, entries: [label] }], to one
//   of 'lost' | 'breaks' | 'runePouch' | 'lockedMangled' | another kind | null, labels as 'row "Fighter torso"',
//   'alwaysLost "Rune pouch"', 'lockedMangled "Ancient sceptre"'. On SAVED: 27 lost, 2 runePouch, 1 lockedMangled.
// - The checks the validator adds to the contract's: a page that holds fewer than 50 rows of "PvP breakable items"
//   or 50 lines of Perdu's list, or no lockable item, is one problem and is not compared; every tier "<line> k"
//   (k 1 to 9) the index knows stands in the family's row; every perdu item stands on Perdu's list (a line, or
//   a tier of one); the price of a perdu row is its line's; a name twice in keepValues or keepByBroken is a problem;
//   alwaysLost counts among the entries of the two checks of names and families, and an id two entries name
//   directly is a problem as well. A pages Map without one of the three titles is the
//   problem 'the page "<title>" is not among the pages'.
// - validate-curated.mjs exports deathPageTexts(wildernessPages) → Map<title, wikitext> of the three pages (those
//   the folder has) or null, and deathPagesLine(deathPages) → the line above or null; savedData() gains
//   deathPages and curatedProblems() takes it.
// - test/shared/setup/data.js: WILDERNESS_GOLDEN, wildernessRawPage, wildernessBucketRows, wildernessPageEntry,
//   wildernessParsedPage, rawDeathPages() ([{ title, revid, timestamp, content }] in the order "(broken)", "(l)",
//   "Perdu"), deathPages() (a new Map<title, wikitext> on every call), deathItems() (tables().deathItems).
// - scripts/fixtures/setup-extra-names.json gains every name of the table, the pages of the nine "(or)" copies of
//   the list of "(l)", the copies of the selection tests, and bankItems; extraProblems() checks that an item row
//   gives each bank item its name. The edge bank ends with { id: 28067, qty: 1, name: 'Fighter torso (or)' }.
// - Fixture sizes: test/fixtures/setup 2.72 MB (the 3 MB limit stands), 2191 raw item rows of which 2140 carry a
//   value, 289 monster rows in 35 categories (Bears, Black Dragons, Skeletons came with the six bosses, so Krystilia's
//   fixture categories are 7); test/fixtures/wilderness 0.24 MB, limit 0.30 MB (WILDERNESS_FIXTURE_LIMIT of
//   cut-wilderness-fixtures.mjs). The Slayer fixtures' calc-monsters.json was cut again (225 monsters).
```

### 5.4 Reasons (task 4)

Every row is a code of `reasons.js`: provenance, severity, required and optional parameters, the sentence by form. W§6 is the table these come from; the forms marked "(plan)" are D14's. `gp` is shown through `formatGp`, `limit` and `value` through `formatNumber`. A list parameter is joined with ", ". Each is made with `reason(code, params)`.

| Code | Prov. | Sev. | Required | Optional | Sentence |
| --- | --- | --- | --- | --- | --- |
| `WILDERNESS_BOSS` | WIKI | warn | zone minLevel | maxLevel | As W§6.1, four forms: `in` with a higher `maxLevel`, `in` with `maxLevel` equal to `minLevel`, `in` without `maxLevel` ("or deeper"), `approach`. |
| `RISK_MODE` | RULE | info | kept limit | required | As W§6.1, by `kept`: 3 or 4, 1, 0. No form without a limit. With `required` (review, D26: the items of locked slots worn over the limit and not kept) each form begins "Picked for risk: apart from {required}, which this setup needs, …", and the form for 0 reads "Picked for risk: everything you wear but the weapon and {required}, which this setup needs, costs {limit} gp or less to lose. The weapon is never swapped for a cheaper one." |
| `RISK_MODE_OFF` (plan) | RULE | info | | | "Wilderness risk mode is off, so this setup is picked as GearScape picks it anywhere else." |
| `RISK_KEPT_RULE` | WIKI | info | setting | | As W§6.1, by `setting`: 3, 4, 1, 0. |
| `RISK_TOTAL` | ESTIMATE | warn | gp kept | | As W§6.1, by `kept`: above 1, 1, 0. |
| `RISK_EXCLUDES` | RULE | info | | | As W§6.1. |
| `RISK_NOT_COUNTED` | RULE | info | items | | As W§6.1. |
| `RISK_GONE_WORN` (plan) | WIKI | warn | items | | "Not in that figure: {items}. The wiki says they are lost for good when a player kills you above level 20 Wilderness and they are not among the items kept, unless they are locked with a Trouver parchment." |
| `RISK_CHECK_GAME` | WIKI | warn | | | As W§6.1. |
| `RISK_SKULL` | WIKI | warn | | | As W§6.1. With kept 3 or 4. |
| `RISK_PROTECT_ITEM` | WIKI | warn | | | As W§6.1. With kept 4 or 1. |
| `RISK_PVM_DEATH` | WIKI | info | zone | | `in` as W§6.1. `approach` (review, finding 12; G13 and G16 of the King Black Dragon's strategy page, lines 96 and 99): "If the boss kills you in an instance: the wiki says the instance collapses and what you do not keep goes to a gravestone outside the lever, which stands in the Wilderness. The wiki also warns that a player killer can use a bug to take the items in your gravestone." G16 is new: task 4 adds it to W Appendix D (`out/pages/King_Black_Dragon_Strategies.wiki.txt:99`). |
| `RISK_SPECIAL_LEFT` | RULE | info | items cause | limit | By `cause` (review, finding 11; one note per cause that has items, in this order): `limit` as W§6.1 ("… each costs more than {limit} gp to lose."); `order`: "Left in the bank: {items}. In your inventory they would count among your most valuable items, and each is worth nearly as much as an item meant to be kept, so the game might keep it instead."; `gone`: "Left in the bank: {items}. GearScape never brings what the wiki says is lost for good when a player kills you above level 20 Wilderness."; `unknown`: "Left in the bank: {items}. They cannot be traded, and GearScape has no wiki rule for what a player kill does to them and no value for them of {limit} gp or less." `limit` is required by `limit` and `unknown`. |
| `RISK_WEAPON_UNKEPT` | RULE | warn | item gp | role limit | `role` absent: the weapon, as W§6.1 with `{item}` for `{weapon}`. `role: 'required'` (review, D26): "{item} is not among the items kept with this setting. It is worn because this setup needs it, and nothing found for its slot that does the same costs {limit} gp or less to lose. About {gp} gp of the figure is {item}." One note per such item. |
| `RISK_NO_PRICES` | RULE | warn | | | As W§6.1. Also with the switch off, after `RISK_MODE_OFF` (D28). |
| `RISK_KEPT` | ESTIMATE | info | kept | gain metric over | As W§6.2: with a gain and `over`, with a gain alone, without; each with a form for kept 1 (plan); a percent sign after a magic damage gain. |
| `RISK_KEPT_FREE` | ESTIMATE | info | kept | | As W§6.2, with a form for kept 1 (plan). |
| `RISK_ASSUMED_VALUE` | RULE | warn | item as gp | plus | As W§6.2. With `plus` (review, D27): "GearScape takes the game to rank {item} by the price of {as} and {plus}, about {gp} gp. …" |
| `RISK_LOSS` | WIKI | info | basis | gp to plus | As W§6.2, by `basis`: repair, mangled, converted, rebuy, perdu, kept, and gone (plan). The form `price` is `RISK_LOSS_PRICE` (review, finding 10). `gp` for every form but kept and gone; `to` for converted. With `plus` the converted form reads (review, D27): "If it is not kept: the wiki says the killer gets {to} for it and the {plus} cannot be got back, about {gp} gp in all." |
| `RISK_LOSS_PRICE` (review) | ESTIMATE | info | gp | | The form `price` of W§6.2: "If it is not kept: about {gp} gp." A loss at GearScape's prices is no wiki fact. |
| `RISK_LOSS_UNKNOWN` | RULE | info | | value | With `value` as W§6.2; without (plan): "Not counted: it cannot be traded, and GearScape has neither a wiki rule nor a value for it." |
| `RISK_BUY` | ESTIMATE (review) | info | items prices limit | | As W§6.2. `items` and `prices` are two lists of one length; the sentence writes each item as "Black d'hide body (about 7.4K gp)": `show()` of `reasons.js` pairs them, the one place a list is joined (rule 18). The prices are GearScape's, so the code is ESTIMATE, not WIKI (finding 10). |
| `SKIP_RISK_LIMIT` | RULE | info | item gp limit basis | | As W§6.3, by `basis`: price; repair and mangled; converted, rebuy and perdu. |
| `SKIP_RISK_GONE` | WIKI | info | item | | As W§6.3. |
| `SKIP_RISK_UNKNOWN` | RULE | info | item | value | As W§6.3, with and without `value`. |
| `SKIP_RISK_ORDER` | RULE | info | item keeper | | As W§6.3. |
| `SKIP_RISK_SET` | RULE | info | item set | | As W§6.3. |
| `RISK_ETHER` | WIKI | warn | weapon | | As W§6.5. |
| `RISK_AMMO` | RULE | info | item gp | | As W§6.5. |
| `RISK_INV_ITEM` | RULE | warn | item limit | gp value gone | By what is known (review, finding 11). With `gp`, a known loss: as W§6.6. With `value`, a loss not known and the game's value above the limit: "{item} cannot be traded, GearScape has no wiki rule for what a player kill does to it, and the game values it at {value} gp, more than your limit of {limit} gp. In your inventory it counts among your most valuable items and can take the place of one that is meant to be kept." With neither: "{item} cannot be traded, and GearScape has neither a wiki rule nor a value for it. In your inventory it may count among your most valuable items and take the place of one that is meant to be kept." With `gone: true`: "{item}: GearScape never brings what the wiki says is lost for good when a player kills you above level 20 Wilderness. In your inventory it counts among your most valuable items." `gp` never holds a keep value. |
| `RISK_INV_LOOTING_BAG` | WIKI | warn | | | As W§6.6. |
| `RISK_INV_RUNE_POUCH` | WIKI | warn | | | As W§6.6. |
| `RISK_INV_TOTAL` | ESTIMATE | info | gp | | As W§6.6 (ruling 8). |
| `RISK_SETTING_HELP` (plan) | RULE | info | setting | | By `setting`: `limit` the help text of W§6.7; `kept` (review, finding 10) only its first sentence, "Used for Wilderness bosses and for Slayer tasks from Krystilia.", since the rest states the wiki's rules. Under the kept select it is followed by `RISK_KEPT_RULE` with the chosen setting (WIKI), which says that rule. |
| `KEEP_EMPTY` | RULE | info | why | weapon limit | Gains `why: 'riskLimit'` with `limit`, as W§6.4. |
| `FILL_STAT` | ESTIMATE | info | basis | … limit | Of `basis: 'slotStat'`, with `limit` the sentence ends as W§6.4. |
| `RISK_LAIR_FEE` | — | — | — | — | Not built (ruling 8). |

`WILDERNESS_TASK` is unchanged. The forms marked "(plan)" stand in W§6 since this plan; those marked "(review)" stand there since task 4, which also added G16 to W Appendix D. A wording changed while building is changed there, in this table and in the catalogue test in one commit (rule 18). "The loss line" of an item is the one of `RISK_LOSS`, `RISK_LOSS_PRICE` and `RISK_LOSS_UNKNOWN` its basis asks for.

As built (task 4): every wording above is built word for word; the codes stand in a section "9.10 Wilderness risk" of the catalogue, in W§6's order (157 codes in all, 34 of them new). What a form refuses, beyond a missing placeholder:
- `kept` is one of 3, 4, 1, 0 for `RISK_MODE` and `RISK_TOTAL`, and one of 3, 4, 1 for `RISK_KEPT` and `RISK_KEPT_FREE` (with nothing kept no item is meant to be kept); `setting` of `RISK_KEPT_RULE` one of the four. Any other value is a RangeError.
- `WILDERNESS_BOSS`: zone `in` or `approach`, and a `maxLevel` below `minLevel` is refused; the form `approach` does not show `maxLevel` (the King Black Dragon's row holds 42 to 42).
- `RISK_KEPT`: `gain` and `metric` come together, and `over` only with a gain. `RISK_WEAPON_UNKEPT`: `role` absent or `required`. `RISK_INV_ITEM`: at most one of `gp`, `value` and `gone`, and `gone` only as true. `KEEP_EMPTY` `riskLimit` needs `limit`.
- `RISK_BUY`: `items` and `prices` must be lists of one length and every price a number, else a TypeError ("RISK_BUY: items and prices must be lists of one length, each price a number"), which `checkReason` reports too; `reasonSentence` throws on such a pair rather than show a dash. `PRICED_LISTS` of `reasons.js` names the pair; `show()` writes the items.
- Number formats (`NUMBER_FORMATS`, so a value that is no number is a TypeError): `formatNumber` for every `limit` and `value`, for `minLevel`, `maxLevel`, `kept` and `setting`; `formatGp` for every `gp`; `gain` is shown as it is ("0.5"), with a percent sign after a magic damage gain.

### 5.5 Values, the profile and the kept items (task 4)

```js
// src/shared/setup/risk.js
export const KEPT_SETTINGS   // [3, 4, 1, 0]                      ruling 5
export const LIMIT_SETTINGS  // [10000, 25000, 50000, 100000]     ruling 1
export const RISK_DEFAULTS   // { kept: 3, limit: 25000 }
export const ORDER_MARGIN    // 1.25                              W§5.7
export const BUY_NAMED       // 3                                 W§5.7

// table: death-items.json or null. index: the wiki item index. → DeathIndex | null (null for a null table)
// DeathIndex {
//   rowOf(id) → { kind, repair?, plusPriceOf?: itemId | null, plusName?: name | null, aboveLevel20?, to?: [itemId],
//                 toNames?: [name], price?, source } | null,
//   keepValueOf(id) → number | null,       of keepValues
//   brokenOf(id) → itemId | null,          of keepByBroken: the broken version of the id's page
//   alwaysLostOf(id) → 'lootingBag' | 'runePouch' | 'ether' | null,
//   lockedMangledOf(id) → boolean,         of lockedMangled (D25)
//   mangledRepair: number }
// A name stands for familyIdsOfName(index, name) (D25): every id of its page, every equipment id of the name, and
//   the alias family of each. An id a name names directly answers for that name's entry, before any family.
buildDeathIndex(table, index)

// ctx: a SetupContext with prices and deathIndex. id: a held item id, or, in Recommended mode, the id an
//   alternative is shown by (D29). → ItemRisk (W§5.2 with D7, D8, D25, D27)
// ItemRisk {
//   loss: number | null, basis: 'price' | 'kept' | 'repair' | 'mangled' | 'gone' | 'converted' | 'rebuy' | 'perdu' | 'unknown',
//   to: [name] | null,                 the items the killer gets (basis converted)
//   plus: name | null,                 what is lost with it besides (basis converted with plusPriceOf, D27)
//   keepValue: number | null,          what the game compares it by
//   limitValue: number | null,         the loss, else the keep value (W§5.2)
//   locked: boolean,                   the copy is locked (D7)
//   assumed: boolean }                 the keep value is the price of what it turns into (basis converted)
// Loss, first match (W§5.2 as written, D7): 1 its own mid price; 2 the cheapest traded version of its page
//   (tradeOfId, the rule of tradeOf); 3 a kept row → 0; 4 a broken row whose aboveLevel20 is 'breaks' → repair
//   (plus the price of plusPriceOf), locked or not; 5 a locked copy of a broken row whose aboveLevel20 is 'lost',
//   or of an item of lockedMangled → mangledRepair, 'mangled'; 6 an unlocked copy of a 'lost' row → null 'gone';
//   7 converted → the sum of the prices of `to` and of plusPriceOf, null where one has no price; 8 rebuy → its
//   price; 9 perdu → its price; 10 null 'unknown'. Keep value: basis price → the same price, or the price of
//   brokenOf(id) where it has one (D8); converted → the same sum; keepValueOf(id) where the table gives one; any
//   other item → index.valueOf(id); no value → for an item with a row its loss, else null.
// Locked: the copy's version anchor (index.row(id).anchor) begins "Locked", or its name holds "(l)".
// Without prices riskOf is not asked (D28).
riskOf(ctx, id)
isWearable(risk, limit)   // false for basis 'gone', and for a loss not known with a keep value above the limit or not known
isCheap(risk, limit)      // isWearable and limitValue !== null and limitValue <= limit

// call: a SetupCall. settings: what settings.get() answers. → RiskProfile | null
// RiskProfile { zone, kept, limit, on }: null for a call whose zone is null; kept and limit from the settings (a value
//   not among KEPT_SETTINGS or LIMIT_SETTINGS reads as RISK_DEFAULTS); on unless the activity's id is in
//   settings.wildernessRiskOff. A Krystilia task gets zone 'task' only through callZone (wildernessTask, D1, D18):
//   the same task from another master, or with no master, has a call of zone null and so no profile.
riskProfile(call, settings)

// entries: [{ keepValue, loss, … }] in the order worn then carried (W§5.6 step 11). kept: K.
// → the K entries the game keeps: by keep value, highest first, a keep value not known below every known one;
//   between equal keep values the one that costs less to lose counts as kept (the figure is never too low),
//   then the order given. A new array; the entries are not changed.
keptOf(entries, kept)

// src/shared/setup/context.js
// tradeOfId(ctx, id) → { price: number | null, tradeable: boolean | null }: tradeOf's rule for one item id;
//   tradeOf(ctx, ref) asks it for namedId(ref).
// createSetupContext(input): input and context gain deathIndex (DeathIndex | null, default null).
//
// As built (task 4):
// - rowOf's to holds, per name of `to`, the item the name itself names (index.idsOfName(name)[0], else the version
//   its page is shown by, else its equipment id), null for a name the index does not know (its price is then not
//   known, and so is the sum); plusPriceOf the same for its name. Each is priced by tradeOfId: "Black mask" is the
//   uncharged 8921 (854,552.5 at the fixture prices), "Magic shortbow" 861, "Magic shortbow scroll" 12786.
// - The rows, lockedMangled and alwaysLost are one table's entries for the owner rule (familyOwners, as the
//   validator reads them): rowOf answers only for an id a row owns, lockedMangledOf and alwaysLostOf for theirs.
//   lockedMangledOf is true for every id of the Ancient sceptre's entry; riskOf asks the copy's lock besides.
//   keepValues are owned per entry, keepByBroken per piece name.
// - brokenOf(id): the broken version (versionClass 'broken') of the id's own page, else of the page of the piece
//   name that reaches it. The keep value of basis price is that version's own mid price (not tradeOf's fallback to
//   other versions), else the item's own price.
// - A broken row that breaks with a plusPriceOf whose price is missing, and a converted row with a price missing,
//   have loss null. A converted item without a known sum is compared by keepValues, its own value or its loss, in
//   that order, and is not `assumed` (a Magic shortbow (i) without the bow's price: its value of 1,600).
// - Without a death index (ctx.deathIndex null) no rule of the table applies: an item has its price or is unknown.
// - keptOf: between equal keep values a loss not known counts as less than any known one (the figure leaves it out
//   either way, so keeping it keeps the figure from being too low); entries without a keep value tie the same way.
// - isWearable(null) is false; riskProfile reads settings that are missing as the defaults.
// - test/shared/setup/data.js gains deathIndex() (the shipped table over the slices, built once), and contextFor
//   puts it on every context it makes; a test passes { deathIndex: null } for a context without the table.
```

### 5.6 The selection (task 5)

```js
// selectSlots(ctx, call, { explain, required }) → Selection, with
//   risk: SelectionRisk | null      null for a call without call.risk
// The rule of W§5.6 runs when call.risk.on is true, ctx.prices is not null and ctx.deathIndex is not null; else
//   the walk is today's. A call with call.risk gets selection.risk from summariseRisk where prices and the death
//   table are there (the switch on or off), and the empty form of D28 where one is missing, whatever the switch.
// SelectionRisk {
//   active: boolean,                the rule ran
//   why: null | 'off' | 'noPrices' | 'noTable',   why it did not, first match: no death table (D28), no prices,
//                                   the switch is off
//   keepers: [place],               the designated keepers, in the order step 5 took them
//   kept: [RiskEntry],              the K items the game keeps (keptOf over everything worn, without ammunition a
//                                   weapon fires, and carried; D20)
//   lost: [RiskEntry],              everything else worn (without ammunition a weapon fires) and carried
//   notCounted: [name],             of lost: a loss not known
//   gone: [name],                   of lost: basis 'gone' (with the switch off, or a slot a row of required items locks)
//   leftOut: [{ ref: RefView, ownedId, loss, basis, cause }],   special-attack weapons not carried (step 10);
//                                   cause 'limit' | 'order' | 'gone' | 'unknown' (D19)
//   total: number | null,           the sum of the known losses of `lost`; null with why 'noPrices' or 'noTable'
//   weaponUnkept: { name, gp } | null,                   step 13
//   requiredUnkept: [{ slot, name, gp }] }               the items of locked slots worn over the limit and not
//                                   kept, whose row has no wearable cheap found entry (D26)
// With why 'noPrices' or 'noTable': total null, every list [], weaponUnkept null, and no pick carries risk (D28).
// RiskEntry { place: wornSlot | 'special', ownedId, name, loss, basis, to, keepValue, designated }
// SlotBank.pick gains risk: { loss, basis, to, plus, keepValue, limitValue, kept, designated, assumed } | null
//   (null without call.risk, without prices or a death table, and for ammunition a weapon fires; a blessing has
//   one, D20)
// Selection.special entries gain risk (as a pick's) and reasons: [Reason] (RISK_KEPT, RISK_KEPT_FREE, the loss line).
// A slot a row of required items locks (D26): candidates the row's found entries in lockedPick's order; best is
//   lockedPick's answer, cheap the first wearable cheap one; a keeper right after the weapon while a place is free
//   when best is over the limit; else cheap; with no cheap entry best, in requiredUnkept.
// Slot reasons the rule adds (W§6.2 to 6.5), only with explain:
//   details:  RISK_KEPT (a designated pick), RISK_KEPT_FREE (a cheap pick the game keeps), the loss line
//             (every pick), RISK_ASSUMED_VALUE (a designated pick of basis converted, with plus where the row has
//             plusPriceOf), RISK_BUY (a slot empty with why riskLimit, where the list names any)
//   skipped:  SKIP_RISK_LIMIT, SKIP_RISK_GONE, SKIP_RISK_UNKNOWN, SKIP_RISK_ORDER, SKIP_RISK_SET, behind every
//             reason of today (W§5.6, "Items the conditions pass over")
//   warnings: RISK_ETHER (a picked weapon with the alwaysLost note 'ether'), RISK_AMMO (the ammunition of a
//             weapon that takes some)
//   primary:  KEEP_EMPTY with why 'riskLimit' and limit; FILL_STAT with limit for a fill chosen under the limit
// With the switch off (why 'off') the picks are today's, and the details RISK_KEPT_FREE and the loss line are
//   added on them (nothing is designated, so no RISK_KEPT). Without prices or a death table nothing is added.

// src/shared/setup/risk.js
// summariseRisk(selection, ctx, call, { keepers = [] } = {}) → SelectionRisk   steps 11 to 13 over a selection
//   whose picks carry pick.risk; the one place the figure and the kept items are worked out.

// src/shared/setup/fill.js
// rankSlot(slot, rows, env) → [row]: the rows fillSlot ranks, best first, those with a value above 0 in at least
//   one compared bonus only; fillSlot(slot, rows, env) is unchanged and takes the first of the same order.
// comparedMetrics(cls) → [metric name]: the bonuses COMPARED holds for the class, in order (D13).
// fillCandidates(ctx, call, slot, weapon, known): known gains riskFilter: 'wearable' | 'cheap' | null (default null),
//   which leaves out the held items riskOf calls not wearable, or not cheap, at call.risk.limit.
//
// As built (task 5):
// - Contract change: a call WITHOUT call.risk gives today's Selection without the keys (no selection.risk, no
//   pick.risk, no special risk or reasons), so that every existing shape test holds byte for byte. A call with
//   call.risk has them all: selection.risk, pick.risk on every worn pick (null for ammunition a weapon fires, and
//   on every pick with why 'noPrices' or 'noTable'), and risk and reasons on every special weapon carried.
//   Readers take `selection.risk ?? null`.
// - summariseRisk(selection, ctx, call, { keepers = [], leftOut = [] }) → SelectionRisk, null for a call without
//   call.risk: leftOut comes from the walk (it alone knows what was not carried). designated is read from
//   pick.risk.designated (and special.risk.designated); keepers is copied for the output. RiskEntry.name is the
//   held copy's name. lost is in the order worn (WORN_SLOTS), then carried; kept in keptOf's order. why is
//   'noTable', then 'noPrices', then 'off'. weaponUnkept: the weapon not kept with a known loss above the limit;
//   requiredUnkept: the items of a slot whose primary reason is REQUIRED, not kept, with a known loss above the
//   limit (a gone one is in `gone`). Both only where the rule ran; with the switch off they are null and [].
// - risk.js also exports lossReason(risk) → Reason | null: the loss line (RISK_LOSS by basis, RISK_LOSS_PRICE,
//   RISK_LOSS_UNKNOWN with value where one is known); null where no sentence is true (a repair, a conversion, a
//   rebuy or Perdu's price whose loss is not known). Task 6 reads it for the Recommended alternatives.
// - select.js also exports slotCandidates(ctx, call, slot, { required }) → [{ ownedId, name, cheap }]: the
//   wearable candidates of a worn slot (D12, D26) with the weapon the rule wears; [] for the weapon, the
//   ammunition, and a call without a profile, prices or the death table. Invariant 10 of checkSetup (task 6)
//   holds an empty slot of why riskLimit against it.
// - Keepers in the order of W§5.6 step 5 as built: the weapon; the locked slots (D26) in WORN_SLOTS order; the
//   wanted slots by gain; then, while places are free, the wearable special weapons over the limit by keep value
//   (step 10). The floor (step 6) is the lowest keep value among ALL keepers, the special ones included, so that
//   nothing worn unkept can outrank a keeper (invariant 5 holds by construction outside the weapon and the
//   required slots). Step 8 drops the keeper of the lowest keep value (on a tie the one taken last), the weapon
//   among them (it stays worn: weaponUnkept); it can then bind only for the weapon, a required item worn unkept,
//   or a tie. The plan's step-8 test is the reachable case (dust devils at kept 1, the helmet outranks the whip).
// - RISK_KEPT carries gain and metric of the first of the two bonuses where the gain is above 0, else none, and
//   over the cheap choice's wiki name (the held item's name for a fill). Gains are rounded to 1/1000.
// - A SKIP_RISK_* reason names the held copy (index.nameOf: "Fighter torso (or)"), under the wiki alternative's
//   ref; a copy two names of the list reach is passed over once. Fills refused before the pick are named as held
//   items behind the list's skips, one of the three places kept for them (as the weapon's keptOut skips are).
// - KEEP_EMPTY riskLimit only where an item was passed over with SKIP_RISK_GONE, _UNKNOWN, _LIMIT or _ORDER;
//   otherwise the slot is empty with today's why (SKIP_RISK_SET does not count). RISK_BUY: alternatives of kind
//   'item' with slotOk, before a "None" row, tradeable, priced at the limit or less, each name once.
// - FILL_STAT carries limit on every fill that is not a keeper's, a blessing fill included; a keeper's fill (its
//   best) has none. A locked slot that is not a keeper wears its first entry the full veto lets through, else
//   its first cheap entry (the order check is waived for what the row needs), else best (requiredUnkept).
// - RISK_ETHER and RISK_AMMO only where the rule ran; RISK_AMMO only where the price of one piece is known.
// - Each variant of the six fixture pages takes 1 to 9 ms with the rule (two passes, step 8 included).
```

### 5.7 The setup result, Recommended and the inventory (task 6)

```js
// SetupResult gains
//   risk: null | {
//     zone, kept, limit, on,
//     active: boolean,
//     why: null | 'off' | 'noPrices' | 'noTable' | 'bankUnknown' | 'recommended',
//     total: number | null,                    null for 'noPrices', 'noTable', 'bankUnknown', 'recommended'
//     keptItems: [RiskEntry], lost: [RiskEntry], notCounted: [name], gone: [name],
//     leftOut: [{ ref, ownedId, loss, basis, cause }], requiredUnkept: [{ slot, name, gp }] }
//   present exactly when the call has a profile (W§7.9); in Recommended mode, while the bank is not known, and with
//   why 'noPrices' or 'noTable' (whatever `on` says, D28) keptItems, lost, notCounted, gone, leftOut and
//   requiredUnkept are [].
// notes: the risk notes in the order of W§6.1, after the task's first notes (VARIANT_GENERIC or
//   SLAYER_UNKNOWN_TASK) and before CLASS_CANNOT_HARM:
//   WILDERNESS_BOSS | WILDERNESS_TASK, RISK_MODE | RISK_MODE_OFF, RISK_NO_PRICES, RISK_KEPT_RULE, RISK_TOTAL,
//   RISK_EXCLUDES, RISK_NOT_COUNTED, RISK_GONE_WORN, RISK_WEAPON_UNKEPT (the weapon, then each required item),
//   RISK_SPECIAL_LEFT (one per cause), RISK_CHECK_GAME, RISK_SKULL, RISK_PROTECT_ITEM, RISK_PVM_DEATH (zone 'in'
//   or 'approach' only).
//   RISK_MODE where the rule ran (with `required` from requiredUnkept); RISK_MODE_OFF where on is false;
//   RISK_NO_PRICES where why is 'noPrices'. Without prices or the death table (D28): WILDERNESS_BOSS |
//   WILDERNESS_TASK, RISK_MODE_OFF where on is false, RISK_NO_PRICES (not for 'noTable'), RISK_KEPT_RULE,
//   RISK_CHECK_GAME, RISK_PVM_DEATH, and no figure.
//   Recommended: WILDERNESS_BOSS | WILDERNESS_TASK, RISK_KEPT_RULE, RISK_CHECK_GAME (W§7.4). Bank not known: the
//   first of the two, no figure.
// SlotRecommended Alt gains risk: { loss, basis, to, plus, keepValue, reason: Reason } | null
//   of a call with a profile (ruling 9, D29): on every alternative of kind 'item', found or not, from riskOf of
//   its found copy, else of namedId(ref); on every alternative of kind 'group', from riskOf of its found member,
//   else of the item it is shown by (namedId(ref), as tradeOf answers for a group); null on an alternative of
//   kind 'text', and on every alternative without a profile. reason: the loss line (RISK_LOSS, RISK_LOSS_PRICE or
//   RISK_LOSS_UNKNOWN). Without prices or the death table it is null too (D28). price keeps its meaning (an item
//   not found).
// InventoryResult gains risk: { total: number, notes: [Reason] } | null
//   in bank mode for a call with an active profile: notes RISK_INV_TOTAL, one RISK_INV_ITEM per found line over the
//   limit (its form by the line's ItemRisk: gp for a known loss, value for a loss not known, gone for basis gone;
//   never a keep value as gp), RISK_INV_LOOTING_BAG, RISK_INV_RUNE_POUCH (W§7.5); null otherwise. A special-attack
//   weapon of selection.risk.leftOut is no INV_SWITCH line.
// summariseVariants(ctx, call): unchanged in shape; for a call with an active profile its coverage, filled, listed
//   and weapon are those of the picks under the rule (it walks through selectSlots with the call).
// checkSetup(result, ctx, call): the invariants of W§7.9 and the lines of D6 for the switch off, each a line
//   beginning "risk <n>:" (n the number of W§7.9; "risk off" for the lines of the switch, "risk zone" for the
//   global ones, "risk table" for a call with a profile and no death table, D28). Invariants 3 and 8 excuse an
//   item of a locked slot over the limit and outside the kept items exactly when RISK_WEAPON_UNKEPT of the form
//   required names it and the slot's candidates hold no wearable cheap found entry of its row (D26); invariant 8
//   reads "the weapon and each such item may be more, each named by RISK_WEAPON_UNKEPT". With why 'noPrices' or
//   'noTable' a line holds that no RISK_TOTAL stands and keptItems is [] (D28).
//
// As built (task 6):
// - Contract change: SetupResult.risk is always a key of the result, null for a call without call.risk (the key
//   order ends ..., 'blockers', 'notes', 'risk'). Its shape: { zone, kept, limit, on, active, why, total, keptItems,
//   lost, notCounted, gone, leftOut, requiredUnkept }; keptItems and lost are RiskEntry of 5.6, copied from
//   selection.risk (kept and lost); gone is new beside notCounted. weaponUnkept and keepers are not copied: the
//   notes say the first, RiskEntry.designated the second.
// - Contract change: why gains 'example', for an example loadout in bank mode with a known bank (nothing is picked;
//   the notes are those of Recommended mode). why is worked out in this order: 'recommended' (the mode, whatever
//   the prices: Recommended has no RISK_NO_PRICES, its alternatives then have risk null), 'bankUnknown',
//   'example', then selection.risk.why ('noTable', 'noPrices', 'off', null).
// - Bank not known: the notes are the zone note alone (WILDERNESS_BOSS or WILDERNESS_TASK); the setup is blocked
//   (BANK_UNKNOWN). "The first of the two" of the line above is read so.
// - WILDERNESS_BOSS carries the boss's levels from Activity.wilderness and its source URL (W§7.1's `source`) as
//   sourceUrl. It needs a profile: a call with a zone and no profile (the engines until task 7) says none, as it
//   says no other risk note. WILDERNESS_TASK is emitted as before, by call.wildernessTask alone.
// - Recommended: recommended.js exports showsRisk(ctx, call) (a profile, whatever the switch, with prices and the
//   death table) and altRisk(ctx, id) → { loss, basis, to, plus, keepValue, reason } | null. The id is the
//   alternative's ownedId (found and wearable), else namedId(ref). reason is lossReason(), null where no sentence
//   is true (a repair or a conversion whose price is missing): the alternative still has its risk.
// - The inventory: risk only in bank mode for a call whose profile has the switch ON, with prices and the death
//   table (carriesRisk; "active profile" read so): with the switch off the inventory is that of anywhere else. An
//   example loadout's inventory and the inventories of otherInventories() get it on the same terms. A found line is
//   one with have > 0 and an item (heldAs.id, else ref.id; a placeholder or a substitute line has none, and a
//   substitute has have 0); the line of a special-attack weapon the setup carries (in `special`, by id or by name)
//   is left out of the total and of RISK_INV_ITEM, since the figure counts it. The price is tradeOfId's.
//   RISK_INV_ITEM stands in risk.notes, not on the cell's warning (the cell keeps INV_SWITCH; W§7.5 now says so);
//   its forms: gone for basis gone, gp for a known loss, value or neither only for basis unknown; a line over the
//   limit whose loss is not known for another basis has none. RISK_INV_RUNE_POUCH also where the grid packs a
//   {{Rune pouch}}. checkInventory(result, grid, ctx, call, mode, { special = [] } = {}) takes the carried weapons;
//   checkSetup hands them over. Its lines read "inventory <n>, risk: …".
// - checkSetup gains a label "risk rows" (the alternatives of Recommended, D29) besides those above; the lines of the
//   switch off also hold RISK_MODE_OFF (it stands exactly where the switch is off and something was picked);
//   "risk 6" also holds every pick's risk against riskOf() and RISK_NO_PRICES; "risk 8" also that RISK_MODE stands
//   exactly where the rule ran. The rule 9c check reads fillCandidates with riskFilter 'wearable' for the weapon and
//   a keeper, 'cheap' for a fill with `limit`, null for ammunition a weapon fires, and leaves out of a 'cheap' pool
//   what the order check refuses (keep value × ORDER_MARGIN above the floor).
// - Invariant 10 as built: an empty slot of why riskLimit has no candidate that is cheap and that the order check
//   lets through (keep value × ORDER_MARGIN at most the floor, the lowest keep value of the designated kept items).
//   W§7.9 as written failed at the saved Abyssal Sire on a Krystilia Abyssal Demons task at kept 4 and 100,000,
//   whose hands are emptied for the order (Ferocious gloves, 100,000 × 1.25 above the floor), as S15 empties a
//   slot. Invariant 5 excuses the weapon and an item of a locked slot, as step 8 and D26 leave those unkept.
// - The "risk zone" line holds risk against the call's profile, not against its zone: checkSetup cannot tell a call
//   that should have had a profile; a call with a zone and no profile is the engines' to avoid (task 7) and the dry
//   run's riskMissing to catch (task 9).
// - The reasons of a carried special-attack weapon (special[].reasons), of an alternative (alt.risk.reason) and of an
//   inventory (inventory.risk.notes) are among those checkSetup holds to the catalogue.
```

### 5.8 Settings and engines (task 7)

```js
// src/main/settings.js
// DEFAULT_SETTINGS gains wildernessKept: 3, wildernessLimit: 25000, wildernessRiskOff: [] (frozen).
// validators: wildernessKept one of KEPT_SETTINGS; wildernessLimit one of LIMIT_SETTINGS;
//   wildernessRiskOff a list of at most 300 activity ids, each a string of 1 to 120 characters that begins
//   'boss:', 'slayer:' or 'monster:' and holds no control character; kept as a frozen copy without repeats
//   (KEEP, as hiddenAccountIds). The constants are imported from src/shared/setup/risk.js.
// gs:settings:set is unchanged: it hands the patch to settings.set, which keeps the valid keys.

// src/main/engines.js
// buildShared: deathIndex = buildDeathIndex(tables.deathItems ?? null, index); buildAccount hands it to
//   createSetupContext.
// callOf(built, activity, taskCtx): zone, wildernessTask and wilderness through callZone (D1).
// setup(accountId, asked): profile = riskProfile(call, settings.get()). With a profile the call carries it
//   (riskCall). Summaries: for a profile whose switch is on, summariseVariants(ctx with prices, riskCall), kept in
//   built.setups under JSON.stringify(['summaries', activity.id, switched, monster, kept, limit, on]); else the
//   stage's summaries (D17). defaultVariantId, chosen.by and the variants of the view read those. The keys of the
//   result and of the extras gain [kept, limit, on]; a profile of null keeps today's keys.
// selfCheck(accountId, options): every activity it checks is built as setup() builds it, the profile of the
//   settings and its summaries included.
// bosses(): BossRow.wilderness (task 1); the rows are built from the stage's call, without a profile.

// src/renderer/views/settings.js
// A section "Wilderness" after "Slayer": two selects, #settings-wilderness-kept (data-input "wilderness-kept",
//   options KEPT_SETTINGS with the labels of W§6.7) and #settings-wilderness-limit (data-input
//   "wilderness-limit", options LIMIT_SETTINGS, "10,000 gp" … "100,000 gp"), each followed by its help lines
//   (reasonLine): RISK_SETTING_HELP 'kept' and RISK_KEPT_RULE of the chosen setting under the first,
//   RISK_SETTING_HELP 'limit' under the second (finding 10). The delegated listener hands a select's value as a
//   string (src/renderer/index.js, the 'input' listener), and settings.set drops a key it refuses without a word,
//   so each handler turns the string into the option number it names (KEPT_SETTINGS.find((n) => String(n) ===
//   value)); a string that names no option saves nothing. A number saves { wildernessKept } or { wildernessLimit }
//   through saveSettings, as the Slayer option does, and the view is shown again in either case.
//
// As built (task 7):
// - wildernessRiskOff: an id must hold something after its prefix ('boss:' alone is refused), and "control
//   character" is \p{Cc} (C0, DEL and C1). A stored list that is not valid is dropped as a whole, as the hidden ids are.
// - engines: setupsOf(built, prices) is the one map of the setups of a price fetch; withProfile(stage, ctx, kept,
//   settings) of engines.js makes { call, summaries, profile } for setup() and selfCheck() alike, so both read the
//   same summaries object of a fetch. With the switch off the call carries the profile (on false) and the stage's
//   summaries; the extras are built from the call with the profile (their inventories get risk only with the switch
//   on, 5.7). settings.get() is read once per setup() and once per selfCheck().
// - Consequence of D17, pinned by the engines test "the row of a boss and its setup are built from one call when the
//   boss is a choice of Krystilia's task" (renamed from "… agree when …"): at an activity with a profile the list's
//   gear line and the setup's default may name two tables. At K'ril Tsutsaroth on a Krystilia Greater Demons task
//   with the mid bank the list judges "#g3" and the setup opens on "#g1", the table that fits the bank best under the
//   rule. The weapon, the blockers and MISSING_REQUIRED agree with the summary each one reads.
// - The Settings card: each setting is <div class="option-row settings-select"> with <label
//   class="settings-select-label" for="…"> and the select, then <div class="settings-help"> with reasonList() of its
//   help lines. A setting the settings cannot hold, or none, is shown as the default (as riskProfile() reads it).
```

### 5.9 Renderer (task 8)

```js
// src/renderer/components/setupPanel.js
// RISK_SWITCH = 'Wilderness risk mode'. The switch: <button type="button" class="setup-seg" id="setup-risk-switch"
//   data-action="setup-risk" aria-pressed="true|false">, in the line of controls after the mode (and the on-task
//   switch), drawn when result.mode is 'bank' and result.risk is not null; aria-pressed is result.risk.on. Beside it
//   the notes of RISK_SWITCH_NOTES = ['RISK_MODE', 'RISK_MODE_OFF', 'RISK_NO_PRICES'] that stand (D28: with the
//   switch off and no prices both of the last two), as TASK_NOTES stand beside the on-task switch.
// RISK_FOLDED_NOTES = ['RISK_KEPT_RULE', 'RISK_PVM_DEATH', 'RISK_SPECIAL_LEFT']: under the fold 'risk', labelled
//   "Wilderness rules (N)", quiet, right below the notes above the panel. Every other risk note stands above, quiet
//   (D15). FOLDED_NOTES is unchanged.
// The block "Carry" draws under each carried item its reasons, quiet.
// A Recommended alternative with risk draws its risk.reason quietly after the price (.rec-risk); one of kind
//   'text' has none (D29).
// An inventory's risk notes stand under its grid, in the list and in the doll (.inv-risk).
// toggleRiskMode(ctx): the action of both views: reads the settings, adds or removes the activity id of the setup
//   on screen in wildernessRiskOff, saves, and shows the view again (even when saving failed, as 'setup-mode').
// src/renderer/components/setupDoll.js
// MARKS gains kept: ['doll-mark-kept', <a glyph of the source>]; LEGEND gains 'kept' after 'required'; a slot whose
//   pick.risk.kept is true carries it; the card of a Recommended slot shows each alternative's risk.reason.
// src/renderer/components/fold.js: FOLDS gains 'risk'.
// src/renderer/views/bosses.js: wildernessBadge(row): "Wilderness" (zone in) or "Through the Wilderness"
//   (approach) as a quiet badge in .boss-tags, on the row and the page of the boss; actions gain 'setup-risk'.
// src/renderer/views/slayer.js: actions gain 'setup-risk'.
//
// As built (task 8):
// - Contract change: toggleRiskMode(ctx, setup) takes the SetupView on screen as its second argument, as each
//   view checks it is the one of what it shows (bosses.js: shownSetup(ctx), the open boss's setup for the list's
//   account; slayer.js: shownSetup(ctx.data)), so a setup that came late for another activity is never switched.
//   It toggles by the switch on screen (result.risk.on): on → the id is added, off → it is taken out; every other
//   id of the list stays. A setup without result.risk (or none) saves nothing and does not reload. In bosses.js
//   'setup-risk' stands right after 'setup-on-task', in slayer.js after 'setup-inventory'.
// - setupPanel.js exports RISK_SWITCH, RISK_SWITCH_NOTES and RISK_FOLDED_NOTES. The switch stands in
//   <span class="setup-risk"> with its lines; the fold is fold('risk', 'Wilderness rules (N)', …, 'setup-risk-rules')
//   with its lines in a .setup-notes, written right after the notes above (also in Recommended, where it holds
//   RISK_KEPT_RULE). Notes beside the switch stay above where no switch is drawn.
// - The doll: MARKS.kept is ['doll-mark-kept', '◆'], drawn at the lower left of a slot (the lower right holds
//   the found mark of a carried weapon); TIP_STATES (tipCard.js) gains kept: 'kept on death'. The card of a slot
//   adds, after its reason and warnings, the details RISK_KEPT, RISK_KEPT_FREE, RISK_LOSS, RISK_LOSS_PRICE and
//   RISK_LOSS_UNKNOWN. A carried special weapon is marked kept where special[].risk.kept and its card holds its
//   reasons. The card's alternatives carry .rec-risk as the list's do.
// - riskNotes(inventory, now, line) of foundOnly.js draws an inventory's risk.notes as <div class="inv-risk">, in
//   bank mode only: in the list after the folded line of what was not found, in the panel as the last part of the
//   inventory panel (its `after`, at the width of the grid).
// - The badge is <span class="badge badge-muted">; boss-rows.css lets a tag wrap inside the column of the tags
//   (112 px), which "Through the Wilderness" is wider than.
// - test/renderer/views/samples.js: viewOf applies riskProfile() with the settings as withProfile() does;
//   wildernessSetupViewFor(bossKey, { bank, mode, variant, on, kept, limit, prices }) over the six Wilderness pages,
//   wildernessCarryView() (a synthetic page with a carried Dragon dagger(p)), wildernessBossList() (the six bosses
//   built from their pages), slayerSample('krystilia') (Dust Devils from Krystilia); every row of bossList() carries
//   wilderness as the engines' rows do.
```

### 5.10 Verification (task 9)

```js
// scripts/dry-run-wilderness.mjs
// wildernessRuns({ bosses, krystiliaCategories }) → [WildernessRun]
//   one run per boss row with a zone, and one per category Krystilia assigns (a task of that category from
//   Krystilia, from the exporter), each for the bank given: 48 on the saved data (11 + 37). Each run names the
//   zone its setups must carry: the boss's ('in' or 'approach'), 'task' for a Krystilia task.
// WILDERNESS_SETTINGS: the default (3, 25,000, on), the default with the switch off, and the 16 pairs of
//   KEPT_SETTINGS × LIMIT_SETTINGS with the switch on.
// measureWildernessPass(engines, store, settings, { runs, data, bankName, at, requests }) → { stats, problems }
//   every variant of each activity (a task's own and every choice it offers) at the default, on and off, in
//   "From my bank", and in "Recommended (wiki)"; the default variant at every one of WILDERNESS_SETTINGS.
// wildernessCheckData(tables, values) → data: the death table, the item rows with values, the alias map, the
//   prices, the rows of required Slayer items, and its own name lookup, which follows the alias map to a name's
//   family as D25 says.
// wildernessCheck(view, settings, data, { zone = null } = {}) → { faults: { [fault]: count }, problems: [string] }
//   (D22). zone: the zone the run expects; a setup of such a run whose risk is null, or has another zone, is the
//   fault riskMissing (finding 7).
// WILDERNESS_FAULTS, WILDERNESS_GOLDEN, wildernessVerdict(stats), wildernessReportLines(stats, line).
// scripts/dry-run.mjs: runs the pass after the route pass (measureWilderness), prints its lines (each
//   "wilderness …"), and its verdict joins dryRunVerdict.
// src/main/smoke.js: seededRunProblems also asks engines.setup for the first row of the list with a setup and a
//   zone, in both modes (lines "the Wilderness boss "<name>" …").
// src/renderer/views/bosses.js: the smoke steps open that boss (5.9's actions) and log one console.error line
//   where the page shows no #setup-risk-switch or no risk note in bank mode, or no .rec-risk in Recommended.
//
// As built (task 9):
// - Contract change: wildernessCheck(view, settings, data, { zone = null, account = null, run = null }) → { faults,
//   problems, counts: { underRule, switchOff, designated, emptyForLimit, leftOut } }. account (and run, for a
//   monster picked) are what the D26 exemption reads the table of required items against: requiredSlotItems() of
//   scripts/dry-run-required.mjs (new export; requiredCheck() and it share one reading, readingOf()), → the held
//   ids of the counted entries of the rows that decide a slot (worn, two ways, a set piece), null where none does.
//   zone null holds a setup to riskWhereNone (risk not null, or a code RISK_, SKIP_RISK_, WILDERNESS_BOSS).
// - riskMissing also counts a setup whose risk is of other settings (kept, limit, on) than settings.get() answered
//   when it was asked for: a stale cache key would show so.
// - withinMargin excuses the weapon and an item of a slot a row of required items locks (invariant 5's exemption;
//   at kept 1 on dust devils the whip, 786,126.5, stands within the margin of the Slayer helmet (i)); unprotectedAbove
//   excuses nothing, and also counts a designated item outside the kept items.
// - figureLeavesOut also holds RISK_TOTAL's gp to the check's own sum, and with the rule the gp of RISK_INV_TOTAL to
//   the worth of the found lines by the check's own prices. A line of a carried special-attack weapon is left out of
//   that worth in the variant's own inventories only: otherInventories() annotates the inventories below a setup as
//   of no variant (special []), so there the line counts (the first run of the pass on the mid bank found six
//   such lines: the Royal Titans' "Budget" and the Tormented Demon's two budget inventories, each holding the
//   carried Dragon dagger(p++), on Krystilia tasks that offer them).
// - Ammunition a weapon fires is, by the check's own reading, an ammo pick whose name holds arrow, bolt, dart or
//   javelin; the check reads no weaponFacts(). On the saved data it agrees with the app on every setup.
// - wildernessCheckData(tables, values) → { table, prices, required, bossZone(activityId), nameOf(id), priceOf(id),
//   riskOf(id) → { loss, basis, keepValue, limitValue } }, its own reading of the item rows (owner, page, name
//   order as the item index orders them), the equipment rows, the alias map (8 hops), the prices (its own mid
//   price) and the death table; it imports nothing of src/shared but the account model.
// - WILDERNESS_SETTINGS has 17 entries: the default, the default with the switch off, and the 15 other pairs (the
//   default pair stands once). WILDERNESS_KEPT, WILDERNESS_LIMITS, WILDERNESS_DEFAULTS, WILDERNESS_ORDER_MARGIN and
//   WILDERNESS_BUDGETS_MS ({ slowestSetup: 100 }, the boss pass's) are the check's own copies; a test holds them to
//   risk.js and dry-run.mjs.
// - measureWildernessPass(engines, store, settings, { runs, outside, data, bankName, at, requests, pairs, golden }):
//   settings is { get(), set(patch) }; the dry run's offline settings gained set(patch) (setupMode and any other
//   key over DEFAULT_SETTINGS). outside: the activity ids of the 60 bosses without a zone, each default variant at
//   the default settings in both modes, held to riskWhereNone (112 setups on the saved data: four bosses have none).
//   A run whose own activity has no setup is counted (noSetup) and fails the verdict. stats: { runs, noSetup,
//   setups, outside, underRule, switchOff, designated, emptyForLimit, leftOut, faults, golden: { checked }, requests,
//   ms: { slowestSetup, pass } }.
// - wildernessAccount(bankName, at, run): "Test Main" with the bank, a task from Krystilia through the exporter for a
//   task run, no task for a boss run; WILDERNESS_MASTER 'Krystilia'. krystiliaCategoriesOf(monsterRows) of
//   dry-run.mjs (37 on SAVED, 7 in the fixtures) is what slayerRunInput() reads too. measureWilderness({ cache,
//   tables, bankName }) runs the pass; with --account it is left out, as the Slayer pass is.
// - WILDERNESS_GOLDEN: { name, activityId, bank, variant (the label), picks: { [wornSlot]: held name | null },
//   keepers: [wornSlot] }; goldenProblems(line, view) → [string]. Each line is built for an account of its own bank
//   whatever the pass's bank, so every pass checks 3. The three hold on the fixture slices too.
// - The report lines (each "wilderness …"): runs, runs without a setup, setups checked, setups under the rule,
//   setups with the switch off, setups outside the Wilderness checked, designated keepers, slots empty for the
//   limit, special weapons left out, one per fault, golden lines checked, requests attempted, ms slowest setup, ms
//   the pass. The verdict: a run without a setup, any fault, no golden line checked, a request, the slowest setup
//   over 100 ms or not measured.
// - seededRunProblems: the first row with a setup and a zone (problems "the seeded run shows no Wilderness boss with
//   a setup"; 'the Wilderness boss "<name>" has no setup | has a setup without its risk | is not picked for risk |
//   has no figure in bank mode | has <n> alternatives without risk | has no alternative in recommended mode'). Getting
//   there and the Bosses view's first steps now open the first row with a setup and NO zone (bosses.js smokeBoss):
//   with the six pages the Crazy Archaeologist sorts before Vorkath, and its place (Dareeyak ruins) is on no travel
//   list, so it has no route. "the seeded run shows no boss with a setup outside the Wilderness" where only those are.
// - setupPanel.js exports SMOKE_RISK_SIGHTS ([mode, what, selector]: bank '#setup-risk-switch' and
//   '.setup-risk .reason', recommended '.rec-risk') and smokeSeesRisk(ctx, mode, where), one line per sight not seen:
//   'The smoke steps of the Wilderness failed: <where> shows no <what> in <mode> mode'. bosses.js wildernessSmoke():
//   open, bank (look), the switch off (look), on (look), Recommended (look), bank, close; between view.smoke() and
//   the search. scripts/smoke-profile.mjs exports withWildernessPages(raw), which profileRaw() applies.
```

---

## 6. Review Focus

The failure modes a user of this work would meet. Each is pinned to the task that must test it.

| # | Failure | Task | Test that must exist |
| --- | --- | --- | --- |
| R1 | An item the wiki says is lost for good is worn with the rule on, even as a keeper (an unlocked Fighter torso, an Infernal cape, a Void piece, or an ornamented copy of one on a page of its own, a Fighter torso (or)), or is counted in a figure as if it were money. | 3, 4, 5, 6, 9 | `risk: the Fighter torso is gone and not wearable` (V2); `risk: a Fighter torso (or) answers the Fighter torso's row` (D25); `wilderness: at a limit of 100,000 a Fighter torso (or) is never worn` (D25); `wilderness: Vet'ion passes the Fighter torso over with SKIP_RISK_GONE` (S1); `wilderness: the late bank's Infernal cape is passed over at Calvar'ion` (S5); `invariants: a gone pick with the rule on is a fault`; the dry run's "never-worn items worn: 0" with the edge bank's Fighter torso (or) |
| R2 | An untradeable item without a wiki rule and over the limit is worn (Ferocious gloves, Elidinis' ward (f)), or one with a known small value is worn and not named as not counted. | 4, 5, 6 | `risk: Elidinis' ward (f) and the Ferocious gloves are unknown` (V11); `wilderness: the Elidinis' ward (f) is passed over with SKIP_RISK_UNKNOWN at the Crazy Archaeologist` (S6); `wildernessSetup: a worn item of unknown loss stands in RISK_NOT_COUNTED` |
| R3 | The figure is too low or too high: an untradeable item counted as 0 (its repair, its price to buy again, Perdu's price or what it turns into missing), a locked copy of a lost-for-good item priced at its unlocked repair, a locked copy of an item that breaks priced as mangled, a copy of another page of the item's family not covered by its row, the Magic shortbow scroll left out, a carried special weapon or a blessing left out, a loss not known counted as 0. | 4, 5, 6, 9 | V1, V3, V5, V7, V10; `risk: a Fire cape (l) is repaired at 150,000, an Avernic defender (l) at 600,000, and a Fighter torso (l) is mangled at 500,000` (D7); `risk: a Dragon defender (t) is repaired at 240,000 and a Black slayer helmet (i) converts to a Black mask` (D25); `risk: a Magic shortbow (i) adds the price of the Magic shortbow scroll` (D27); `wilderness: the figure of Vet'ion is the losses of sallet, cloak, body, chaps, boots, ring and blessing` (S1); `invariants: a figure that leaves out a lost item is a fault`; the dry run's "figures that leave something out: 0" |
| R4 | The kept set is wrong: a designated keeper is not among the game's K by keep value, an untradeable item of high value takes a place unseen (Elidinis' ward), a special weapon or the inventory pushes a keeper out, a tie makes the figure too low. | 4, 5, 6, 9 | `keptOf: a tie keeps the cheaper to lose`; `wilderness: the Sanguinesti staff is designated though three Ancestral pieces are worth more` (S6); `wilderness: step 8 drops the cheapest keeper the order does not keep`; `invariants: kept items that are not the K highest are a fault` (invariant 4); the dry run's "unprotected items worth more than a protected one: 0" |
| R5 | An item worth nearly as much as a keeper is worn unprotected (the order margin). | 5, 6 | `wilderness: two candidates near the keeper's value are passed over with SKIP_RISK_ORDER, or the keeper is dropped` (S15); invariant 5 |
| R6 | More than K items over the limit are worn; the weapon is swapped for its price; a weapon that is not kept goes unsaid; a row of required items wears its dear copy unkept where its cheap one is found, or wears an item over the limit unkept without a sentence. | 5, 6, 9 | `wilderness: kept 0 at Vet'ion wears the whip with RISK_WEAPON_UNKEPT` (S10); `wilderness: kept 4 designates one more` (S9); the three tests of D26 in task 5 (dust devils at kept 3 and 0, green dragons at kept 1) and the one with only the Slayer helmet (i) found; invariant 8 with its exemption; the dry run's "kept items beyond the setting: 0" |
| R7 | A cheap pick is the literally cheapest instead of the best-ranked under the limit (ruling 2), or a slot is emptied that the bank can fill under the limit. | 5 | `wilderness: Vet'ion's head is the Proselyte sallet, the best-ranked found under the limit`; `wilderness: an empty slot of riskLimit has no wearable cheap candidate` (invariant 10) |
| R8 | Keepers chosen by price instead of gain (ruling 3): at Vet'ion with the mid bank the Berserker ring and the Dragon boots kept instead of the Dragon defender and the Barrows gloves. | 5 | `wilderness: Vet'ion keeps the defender and the gloves, each with its gain` (S1) |
| R9 | "The weapon first" empties the setup: a weapon takes a place and forces everything else under it; or a cheap weapon takes a place. | 5 | `wilderness: a Magic shortbow (i) is designated by the bow and the scroll at 25,000 and empties nothing; at 100,000 it is under the limit and not designated` (S4 re-derived, D27) |
| R10 | A set is worn in a Wilderness setup (ruling 6). | 5, 6 | `wilderness: no crystal piece is picked at Callisto with the late bank` (S8); invariant 7 |
| R11 | The King Black Dragon: a Wilderness weapon as a fill, the rule off, or a sentence that places the fight in the Wilderness. | 1, 5, 6 | `context: the King Black Dragon's zone is approach and wilderness false` (C4); `wilderness: a Viggora's chainmace is no fill at the King Black Dragon` (S17); `wildernessSetup: WILDERNESS_BOSS of the form approach and RISK_PVM_DEATH of the form approach` |
| R12 | A boss or task outside the Wilderness gains a risk sentence, or a Wilderness weapon is worn as a fill at a boss far from it (the heuristic of §7.4). | 1, 6 | `conditions: at a boss the location condition is met exactly in the Wilderness`; `wildernessSetup: a boss outside the Wilderness has no risk and no new code in either mode` (T4); the zone line of the invariants |
| R13 | The rule runs without prices, or a figure (of 0, or of repair costs alone) stands where prices are missing, with the switch on or off; a missing death table is called missing prices. | 5, 6, 7 | `wilderness: without prices the picks are today's and why is noPrices` (S14); `wilderness: the switch off without prices gives no figure and no kept items` (D28); `wildernessSetup: the switch off without prices says RISK_MODE_OFF and RISK_NO_PRICES and no RISK_TOTAL`; `wildernessSetup: a profile without a death table has no figure, no RISK_NO_PRICES, and a risk table line`; `engines: a setup without the prices dataset says RISK_NO_PRICES and no figure` |
| R14 | The boss list is built with prices or with the rule, shows a figure, or demotes a Wilderness boss for being one. | 1, 7 | `engines: the list's rows carry wilderness and no figure, and their gear line is the walk without the rule` (T6); `bosses view: the badge reads Wilderness or Through the Wilderness` |
| R15 | The strip, the default variant or `VARIANT_DEFAULT` disagree with the risk-aware setup; a change of a setting or of the switch shows a stale setup. | 6, 7 | `wildernessSetup: summaries of a call with a profile come from the picks under the rule`; `engines: the strip and the default of a Wilderness boss come from the risk-aware picks, and a change of the limit gives a new result` (T7) |
| R16 | The switch: turning it off for one activity changes another; it is not on by default; it is forgotten; off, it shows a figure without `RISK_GONE_WORN`. | 6, 7, 8 | `riskProfile: on unless the activity is in wildernessRiskOff`; `wildernessSetup: with the switch off Vet'ion names the Fighter torso in RISK_GONE_WORN and designates nothing` (T9); `engines: the switch off for Vet'ion leaves Callisto picked for risk`; `setupPanel: the switch toggles the id of the setup on screen alone` |
| R17 | Settings take a value outside the rulings (a limit of 0 or none, kept 2), or a list that grows without bound; a choice in the select saves nothing because the listener hands a string. | 7 | `settings: accepts kept 0, 1, 3, 4 and limit 10,000 to 100,000 of the four, refuses the rest` (T5); `settings: wildernessRiskOff refuses a 301st id and an id of another form`; `settings view: choosing a limit saves it` (the handler called with the string '50000') |
| R18 | A sentence is composed outside the catalogue (the loss of a Recommended row, a settings help text, the buy list), a sentence says "you own", a sentence's provenance is not what it states (a wiki rule under RULE, GearScape's price under WIKI), or a sentence says more than the wiki's page (the gravestone of the King Black Dragon) or is false for some of what it names (`RISK_SPECIAL_LEFT`, `RISK_INV_ITEM`). | 4, 6, 7, 8 | `reasons: the new sentences read as 5.4` (T1); `reasons: RISK_BUY pairs each item with its price`; `reasons: RISK_LOSS_PRICE and RISK_BUY are ESTIMATE, RISK_SETTING_HELP states no wiki rule`; `wildernessSetup: RISK_SPECIAL_LEFT stands once per cause`; `wildernessSetup: RISK_INV_ITEM gives a gp only for a known loss`; `setupPanel: every risk sentence is a reason line`; `settings view: the help texts are reason lines`; the existing shell check |
| R19 | The death table drifts from the wiki: a repair cost typed wrong, Perdu's family names, an entry of "(l)" that maps to no lost row, rune pouch or evidenced exception, an item in two rows or two families. | 3 | `death items: the broken rows equal the table of "(broken)"`; `… a repair cost changed by hand is a problem`; `… a perdu row with the family name is a problem`; `lockableItems and the check: every entry of the fixture page "(l)" maps, and one that maps to a row that breaks is a problem` (T8, D25) |
| R20 | A cached item index without values is used for days; values are taken for zero. | 2 | `datasets: a copy that is not current is answered and fetched again`; `item index: a cached copy without values is not current`; `wiki index: valueOf is null without a value, never 0` |
| R21 | Recommended: a row of a Wilderness table without its loss (a group's above all), a price on a found item, rows that are not the parsed table. | 6 | `wildernessSetup: every item and group alternative of Vet'ion in Recommended has risk, the God blessing and Ardougne cloak rows theirs, the Fighter torso basis gone, a found item no price` (T3, D29) |
| R22 | The inventory: an item over the limit in the inventory goes unsaid; the inventory is counted in the worn figure; a special weapon left out is still listed. | 6 | `wildernessSetup: the Voidwaker's cell carries RISK_INV_ITEM and the weapon is left out` (S7); `wildernessSetup: RISK_INV_TOTAL is the found lines' worth and not part of RISK_TOTAL` |
| R23 | The rule is checked only against itself. | 9 | `dry run: the Wilderness check fails on each of its faults` (doctored views); `dry run: the golden lines fail when a pick differs`; the check reads no function of `risk.js` (a test greps the script's imports) |
| R24 | A test, a smoke run, the dry run or a dev script talks to the wiki. | 9 | the seeded smoke pass reports zero outbound requests; the dry run prints "requests attempted: 0" |
| R25 | A note that qualifies the figure is folded away; the switch loses the keyboard focus; the view animates when the switch is flipped. | 8 | `setupPanel: the figure, what it leaves out and the skull warning stand above the panel`; `setupPanel: the switch has its id`; the existing motion tests |
| R26 | A Krystilia task never gets the rule (no profile for zone `task`), or a task from another master, or with no master, gets it; and no check would see it. | 7, 9 | `engines: a Krystilia task from the exporter gets the profile of zone task; the same task from another master, or with no master, gets none`; the dry run's fault `riskMissing` over the 48 runs, and its doctored-view test |

---

## 7. Tasks

Nine tasks, in an order where each needs only earlier ones. The cuts follow the rule of the earlier plans: one sitting, at most about eight source files, no mix of data curation and logic. The data come first (the zone, the values, the death table with its fixtures), then the values of an item and the sentences, the walk, the setup around it, the main process, the views, and the verification with the Wilderness pass of the dry run.

Every task ends with the same checks, not repeated below:

```
npx vitest run      → every test file passes; the count only rises
npm run smoke       → SMOKE OK
git diff --check    → clean
git status --short  → clean after the commit
```

From task 1 on, the four dry runs (`node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge`) are part of the checks; from task 9 on they hold the Wilderness pass. `npm run package` with the packaged `GearScape.exe --smoke` is run in tasks 2, 7, 8 and 9, where the bundle or a dataset changes.

In the test lists **early**, **mid**, **late** and **edge** are the four banks of `test/fixtures/setup/banks.json`; "a page" is the fixture page of that title; S, V, C and T name the tests of W§8 by their numbers.

---

### Task 1 — Which bosses are fought in the Wilderness

**Files**
- Modify: `src/shared/data/boss-keys.json`, `src/shared/data/validate.js` (`validateBossKeys`, `BOSS_ROW_FIELDS`), `scripts/data/build-boss-keys.mjs` (`checkTable`, `wikiData`), `src/shared/bosses/catalogue.js`, `src/shared/setup/activity.js`, `src/shared/setup/context.js` (`callZone`), `src/shared/setup/conditions.js` (`location`), `src/shared/setup/buildSetup.js` (`taskFlags`, `taskNotes`), `src/main/engines.js` (`callOf`, the rows of `buildRows`)
- Test: `test/shared/data/bossKeys.test.js`, `test/shared/bosses/catalogue.test.js`, `test/shared/setup/context.test.js`, `test/shared/setup/conditions.test.js`, `test/shared/setup/buildSetup.test.js`, `test/main/engines.test.js`

**Interfaces**
- Consumes: `parseBossPage` (its `section`), `normaliseMonsterRows` (`assignedBy`), the saved gear pages (`loadSaved().pages`).
- Produces: 5.1.

**Behaviour**
1. **The column.** Every row of `boss-keys.json` gains `wilderness` with the values of 5.1 (W§3.1, the levels of L2 to L4 and L6); the other 60 rows hold `null`. The table's `generatedAt` is the day of the change.
2. **The validator** checks the shape of 5.1; a row without the field is a problem ("wilderness must be null or …"), as every field of a row is required.
3. **`checkTable`** gains the three checks of W§3.2 as problem lines (5.1). `wikiData` hands it `gearPageTexts` from `loadSaved().pages`. A check that lacks its data (no page text, no monster rows) is skipped and says so in the summary, as the checks of `complete: false` do.
4. **The catalogue** copies the value into `BossEntry.wilderness` and into the boss's activity (`buildActivity`'s spec gains `wilderness`; `Activity.wilderness` is null for every activity that is no boss's).
5. **The call** (D1): `callZone(activity, wildernessTask)` of 5.1; `callOf` of the engines sets `zone`, `wildernessTask` and `wilderness` through it. A boss's call is unchanged but for those fields.
6. **What speaks of the task** (D2): `taskFlags` and the note `WILDERNESS_TASK` read `call.wildernessTask`.
7. **The location condition at a boss** (D3): `location` answers by `call.wilderness` alone for an activity of kind `boss`, after the `wikiListed` answer, which stays.
8. **The boss list.** `BossRow` gains `wilderness: { zone, minLevel, maxLevel } | null` from the entry.

**Tests to write first**
- `boss keys: ten rows are fought in the Wilderness, one is reached through it, sixty are neither` (C1, the shipped table) and `… a value of the wrong shape is a problem` (a zone 'deep', a maxLevel below the minLevel, a key lairFee, no source).
- `checkTable: the King Black Dragon typed as in is check 3` (C2) and `… the Corporeal Beast typed as in is checks 1 and 2` (C3; as built it is check 3 as well, see 5.1), each on a small data object built for the test (a boss row with its section, page texts, monster rows).
- `catalogue: Vet'ion's entry and activity carry its zone, Zulrah's carry null`.
- `callZone: Vet'ion in and wilderness; the King Black Dragon approach and not wilderness; Zulrah null; a Slayer activity of a Krystilia task task and wilderness; a boss with a zone keeps its zone on a Krystilia task` (C4).
- `conditions: at a boss the location condition is met exactly in the Wilderness, whatever its weapon lists hold` — a synthetic boss variant that lists an Ursine chainmace: a held Viggora's chainmace is no fill outside the Wilderness and may be one in it; a Slayer activity keeps the heuristic.
- `buildSetup: WILDERNESS_TASK and the Wilderness table's flags follow the task, not the boss's zone` — a boss call with zone 'in' and a task from another master: no WILDERNESS_TASK, no forced table.
- `engines: the rows of Vet'ion and the King Black Dragon carry their zones and levels, Zulrah's null`.

**Acceptance**
```
node scripts/data/build-boss-keys.mjs --saved E:\Koding\gearscape-saved-2a   → 71 rows, 0 problems, 0 rows need a decision
```
The report says how many setups of the four banks pick another item than before the task (the dry run's boss pass before and after, compared by a throwaway script in the session scratch folder), with the boss, the slot and the two items of each, and checks each against D3 (a Wilderness weapon that is no longer a fill, or one that now is at a Wilderness boss).

**Commit.** `feat: say which bosses are fought in the Wilderness and which one is reached through it`

**As built.** 5.1 "As built". Held again at task 9: `build-boss-keys.mjs` 71 rows, 0 problems, 0 rows need a decision; the dry run's Wilderness pass finds every setup of the eleven bosses in its zone and none of the sixty others with a code of the Wilderness (`riskMissing` and `riskWhereNone` 0 on the four banks).

---

### Task 2 — The wiki's value of every item

**Files**
- Modify: `src/main/wiki/itemIndex.js`, `src/main/wiki/index.js` (`createDatasets`: `current`), `src/shared/items/wikiIndex.js` (`normaliseItemRows`, `valueOf`), `scripts/data/saved.mjs`, `scripts/fixtures/cut-setup-fixtures.mjs`, `test/fixtures/setup/item-rows.json` (cut again), `test/fixtures/setup/README.md`, the amendment (§3.3: the field and the validation)
- Test: `test/main/wiki/itemIndex.test.js`, `test/main/wiki/index.test.js`, `test/main/wiki/fakeWiki.js`, `test/shared/items/wikiIndex.test.js`, `test/shared/setup/fixtures.test.js`

**Interfaces**
- Produces: 5.2.

**Behaviour**
1. **The request** gains `'value'` (W§7.3, §3.3 of the amendment updated); `normaliseItemRows` keeps it; `valueOf(id)` answers it.
2. **The loader** refuses an answer with fewer than 15,000 rows that carry a value.
3. **The registry** (D9): `current(value)` of a definition, read by `isFresh`; the item index's.
4. **The saved data** (5.2): `loadSaved` reads the folder `wilderness` (pages and values) and gives each raw item row its `value`. The seeded cache of the dry run answers the item bucket from those rows, so its item index carries values without another change; the dry run's report gains `item-index rows with a value: <n>` beside the dataset sizes.
5. **The fixtures.** The setup cutter writes `value` into every raw row of `item-rows.json` from `loadSaved().itemValues` (the cutter stops when the map is missing); the README says how many rows carry one. A second run changes no byte. Every fixture, seeded cache and fake wiki that serves the item bucket serves `value`, so no test's registry meets a copy that is not current; a test that counts requests and meets one is brought in line, and the report names it.
6. **What the user's app does.** A copy of the item index cached by an earlier build has no values: the first start after this build answers with it and fetches the item index again in the background (four requests, as every week). The report says so, for the notes of the next build the user copies over.

**Tests to write first**
- `item index loader: asks for value` and `… refuses an answer with fewer than 15,000 rows that carry a value` (the fake wiki's bucket rows gain `value`).
- `normaliseItemRows: keeps value, and null for a row without one or with one that is no number`.
- `wiki index: valueOf gives the row's value; null for an id it does not know, for a row without a value and for a stand-in index`.
- `datasets: a copy that is not current is answered at once and fetched again`; `… a current copy within its time is not fetched`; `… status calls a copy that is not current stale`.
- `item index: a cached copy without values is not current, one with values is`.
- `fixtures: the item rows carry the wiki's values` — Fire cape 65,007, Fighter torso 65,006, Dragon defender 68,007, Barrows gloves 100,000 (section 2.1), each where the slice holds the item.

**Acceptance**
```
node scripts/fixtures/cut-setup-fixtures.mjs --saved E:\Koding\gearscape-saved-2a   → a second run leaves git status unchanged
node scripts/data/check-parsers.mjs --saved E:\Koding\gearscape-saved-2a           → OK
```
The dry runs print `item-index rows with a value` (about 16,000; the figure in the report).

**Commit.** `data: keep the wiki's value of every item, and fetch an item index without values again`

**As built.** 5.2 "As built". At task 9 the four dry runs print `item-index rows with a value: 15662`, and `check-parsers.mjs` prints OK.

---

### Task 3 — What a player kill does to an item, and the Wilderness fixtures

**Files**
- Create: `src/shared/data/death-items.json`, `scripts/fixtures/cut-wilderness-fixtures.mjs`, `test/fixtures/wilderness/pages/*.json`, `test/fixtures/wilderness/bucket-rows.json`, `test/fixtures/wilderness/death-pages.json`, `test/fixtures/wilderness/README.md`, `test/shared/data/deathItems.test.js`
- Modify: `src/shared/data/validate.js` (`validateDeathItems`, `brokenTable`, `perduLines`, `lockableItems`), `src/shared/items/wikiIndex.js` (`familyIdsOfName`, D25), `src/shared/data/index.js`, `scripts/data/validate-curated.mjs`, `scripts/fixtures/cut-setup-fixtures.mjs` (`WILDERNESS_GOLDEN`, `MONSTER_PAGES`, `bankItems`), `scripts/fixtures/setup-extra-names.json`, `test/fixtures/setup/*` (cut again, `banks.json` among them), `test/shared/setup/data.js`, the Wilderness spec (W§7.2: `plusPriceOf` of converted rows, `lockedMangled`, the families of D25, the four items of both "(broken)" and Perdu, and the mapping of the "(l)" check)
- Test: `test/shared/data/deathItems.test.js`, `test/shared/data/curated.test.js`, `test/shared/items/wikiIndex.test.js`, `test/shared/setup/fixtures.test.js`

**Interfaces**
- Consumes: `loadSaved().wildernessPages`, the item index.
- Produces: 5.3; the fixture loaders of 4.5.

**Behaviour**
1. **The table** (5.3, W§7.2, D7, D8, D25, D27). The broken rows are written once from the saved "(broken)" by a script of the session scratch folder and then held to the page; the converted, rebuy, kept, keepValues, alwaysLost rows are typed from W§2.3 and W§7.2 with their evidence ids, the Magic shortbow (i)'s converted row with `plusPriceOf` "Magic shortbow scroll" (I15); `lockedMangled` holds the Ancient sceptre (I32); the perdu rows from Perdu's `StoreLine`s, a family name written out into its members (Ardougne cloak 1 to 4, Explorer's ring 1 to 4, Rada's blessing 1 to 4, and the others the page names), but for the four items "(broken)" also lists (Ava's assembler and the three imbued god capes), which stay broken rows (section 2.2); keepByBroken the 24 pieces of Ahrim, Dharok, Guthan, Karil, Torag and Verac. The other imbued rings are not added (W§7.2: "the table must not grow by analogy"); the alias families of D25 are the wiki's own map, not rows.
2. **`familyIdsOfName`** of 5.3 in `wikiIndex.js`; **the validator** of 5.3 and its three readers, `lockableItems` with the mapping of 5.3 (a name without "(l)", then its ids, then the entry of the table they belong to).
3. **The curated script** runs it with the saved pages (5.3).
4. **The fixtures** (D21). `cut-wilderness-fixtures.mjs --saved <dir> [--out <dir>]` writes `test/fixtures/wilderness/`: the six strategy pages whole as `{ title, revid: null, timestamp, content }` (the gear pages were saved without revision ids), their raw `recommended_equipment` rows, the three death pages from `wildernessPages` with their revision ids, and a README (what each file is, from which saved file, that nothing in it is account data, the size). Deterministic. The setup cutter names the six pages (`WILDERNESS_GOLDEN`, exported as `SLAYER_GOLDEN` is) and the monster pages of the six bosses, so the slices hold their items, prices and monster rows; `setup-extra-names.json` gains the items the selection tests of task 5 need that no page names (a Fighter torso (l), a Fire cape (l), an Avernic defender (l), a Fighter torso (or), a Dragon defender (t), a Black slayer helmet (i), a charged and an uncharged Viggora's chainmace, a Toxic blowpipe and its empty version, a Slayer helmet (i) and a Black mask, a Facemask, an Anti-dragon shield and a Dragonfire shield (D26), a Magic shortbow (i), a Magic shortbow and a Magic shortbow scroll (D27), Dharok's greataxe and its version 0, an Ardougne cloak 2, a Rada's blessing 4, the items of S12's edge bank), and the alias rows of the copies among them; each added name is listed in the report. It also gains `bankItems: { edge: [{ id: 28067, qty: 1, name: "Fighter torso (or)" }] }`, which the cutter appends to that bank of `banks.json` (its `describe` gains "an ornamented copy on a page of its own"), so that the tests and the dry run hold an item the death table reaches only through a family (D25). The report names every existing test whose expectation moves with the edge bank's new item (outside the Wilderness the walk may now wear the torso), each checked by hand against the rule it pins. Where the setup folder grows past the 3 MB of `fixtures.test.js`, the limit becomes the measured size rounded up to the next quarter megabyte, with the figure in its README.
5. **The loaders** of `test/shared/setup/data.js` (4.5), frozen as the others.

**Tests to write first**
- `death items: the table is well formed and every name resolves in the slices`.
- `death items: the broken rows equal the table of "(broken)"`; `… a repair cost changed by hand is a problem`; `… a perdu row with the family name instead of its members is a problem` (T8); `… the StoreLines of Ava's assembler and the imbued god capes are their broken rows, and no problem`; `… an item in two rows is a problem`; `… an id two entries reach only through their families is a problem` (a doctored alias map); `… a to item or a plusPriceOf that cannot be traded is a problem`; `… a keepByBroken item whose page has no broken version is a problem`.
- `death items: every entry of the fixture page "(l)" maps` — against `test/fixtures/wilderness/death-pages.json` and the slices: Fighter torso (l) and Infernal cape (l) to their lost rows, Fighter torso (l)(or) and a Void "(l)(or)" piece to theirs through the family, Rune pouch (l) to the rune pouch row, Ancient sceptre (l) to `lockedMangled`; `… an entry whose row breaks above level 20 is a problem` (the Fire cape added to a doctored page's list); `… an entry that maps to nothing is a problem` (Ancient sceptre taken out of `lockedMangled`).
- `familyIdsOfName: the Fighter torso stands for 28067 and 28069 too, the Dragon defender for 19722, the Slayer helmet (i) for its recoloured ids; a name that is nothing gives []` (the slices' alias rows).
- `brokenTable: reads the Fire cape at 150,000, breaking above level 20, and the Fighter torso lost above level 20`; `perduLines: reads the Unholy book at 12,000`; `lockableItems: names the Fighter torso (l) and the Fighter torso (l)(or) as the page writes them`.
- `wilderness fixtures: the six pages are whole, parse into variants, and hold no account data` (no key `rsn`, `accountHash`, `bank` or `inventory` at any depth); `… the folder stays under its limit` (the figure measured after the cut).
- `fixtures: the slices hold every item the six pages name`; `fixtures: the edge bank holds the Fighter torso (or)`.

**Acceptance**
```
node scripts/fixtures/cut-wilderness-fixtures.mjs --saved E:\Koding\gearscape-saved-2a   → a second run leaves git status unchanged
node scripts/fixtures/cut-setup-fixtures.mjs --saved E:\Koding\gearscape-saved-2a        → a second run leaves git status unchanged
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a              → 0 problems (death items against the three saved pages)
node scripts/data/check-parsers.mjs --saved E:\Koding\gearscape-saved-2a                 → OK
```
The report gives the rows of the table by kind, how the 30 entries of "(l)" mapped (by the three kinds of 5.3), how many ids the families add beyond the names, the sizes of both fixture folders, and every extra name added.

**Commit.** `data: say what a player kill does to an item that cannot be traded, and cut the Wilderness fixtures`

**As built.** 5.3 "As built". At task 9 `validate-curated.mjs` holds the death table to the three saved pages with 0 problems, and the dry run's own reading of the table (D22) agrees with the app's on every setup of the four banks, the edge bank's Fighter torso (or) never worn.

---

### Task 4 — What an item is worth, and the sentences

**Files**
- Create: `src/shared/setup/risk.js`
- Modify: `src/shared/setup/context.js` (`tradeOfId`, `deathIndex`), `src/shared/setup/reasons.js`, the Wilderness spec (W§6: the forms marked "(review)" in 5.4, and any wording changed while building; W§5.2: rule 5 with `lockedMangled`, rule 7 with `plusPriceOf`, the families of D25; W§8: S4 as task 5 re-derives it, V3 with the Fire cape (l) and the Avernic defender (l) beside it; W Appendix D: G16)
- Test: `test/shared/setup/risk.test.js`, `test/shared/setup/reasons.test.js`, `test/shared/setup/context.test.js`

**Interfaces**
- Consumes: the death table, the item index with values, prices.
- Produces: 5.4, 5.5.

**Behaviour**
1. **`buildDeathIndex`, `riskOf`, `isWearable`, `isCheap`** as 5.5 (W§5.2 in its own order, D7, D8, D25, D27). A locked copy is one whose version anchor (`index.row(id).anchor`) begins with "Locked", or whose name holds "(l)"; it changes the loss only of a `lost` row and of an item of `lockedMangled`. Every lookup answers for the family of a name (`familyIdsOfName`), a name's own ids first.
2. **`riskProfile`** as 5.5; **`keptOf`** as 5.5 (W§5.6 step 11).
3. **`tradeOfId`**: `tradeOf`'s rule for one id; `tradeOf` keeps its answers.
4. **The sentences** of 5.4, with their number formats and the pairing of `RISK_BUY`, word for word as W§6 writes them (rule 18); the forms marked "(review)" are written into W§6 in this task's commit, and the evidence G16 (`out/pages/King_Black_Dragon_Strategies.wiki.txt:99`, the bug a player killer can use on a gravestone) into W Appendix D.

**Tests to write first**
- V1 to V12 of W§8 on the fixture slices and the shipped table (V10: Ardougne cloak 2, Explorer's ring 2 and Rada's blessing 4 are perdu at 200, the family-name trap; V12: an index built from rows without values makes an untradeable item's keep value unknown and the item not wearable).
- `riskOf: a Fire cape (l) is repaired at 150,000, an Avernic defender (l) at 600,000, and a Fighter torso (l) is mangled at 500,000` (D7; `_l_.wiki.txt:12`: a locked item not on the page's list behaves like its unlocked form); `… an Ancient sceptre (l) is mangled at 500,000` (I32); `… an item with no price and no row and a value of 300 is unknown and wearable at 25,000` (W§10 row 7: a Salve amulet that is not (ei)); `… a converted item's keep value is assumed`.
- `riskOf: the family of a name` (D25): a Fighter torso (or) is gone and a Fighter torso (l)(or) mangled; a Dragon defender (t) costs 240,000 to repair and is compared by its value of 68,007; a Black slayer helmet (i) converts to a Black mask, priced as the Black mask; none of them is `unknown`.
- `riskOf: a Magic shortbow (i) converts to a Magic shortbow, and its loss and its assumed keep value add the price of the Magic shortbow scroll` (D27; worked out from the fixture prices of the bow and the scroll in a comment, rule 25); `… plus names the scroll`.
- `isCheap: the limit value at the limit is cheap, one gp above is not`.
- `riskProfile: null without a zone; the settings' kept and limit; a value the settings cannot hold reads as the default; on unless the activity is in wildernessRiskOff`.
- `keptOf: the K highest keep values; a tie keeps the cheaper to lose; a keep value not known comes last; K 0 keeps nothing`.
- `tradeOfId: as tradeOf for the named id of a ref` (the existing tradeOf tests hold).
- `reasons: every new code and form reads as 5.4` (T1), with a sentence per form written out, the forms "(review)" among them (`RISK_MODE` with `required`, `RISK_WEAPON_UNKEPT` of the form `required`, `RISK_LOSS` and `RISK_ASSUMED_VALUE` with `plus`, `RISK_SPECIAL_LEFT` by each `cause`, `RISK_INV_ITEM` with `gp`, with `value`, with neither and with `gone`, `RISK_PVM_DEATH` `approach`); `… no placeholder is left open`; `… no sentence says what the user owns`; `… RISK_BUY writes each item with its price, and refuses lists of two lengths`; `… a limit is written in full and a price as about`; `… RISK_LAIR_FEE is no code`.
- `reasons: the provenance follows what a sentence states` (finding 10): `RISK_LOSS_PRICE` and `RISK_BUY` are ESTIMATE, `RISK_LOSS` WIKI and without a form `price`, `RISK_SETTING_HELP` (RULE) states no wiki rule (no sentence of it begins "The wiki says"); `… RISK_PVM_DEATH approach speaks of an instance and of the gravestone bug`.

**Commit.** `feat: work out what an item costs to lose in the Wilderness and which items the game keeps`

**As built.** 5.4 and 5.5 "As built". At task 9 the dry run works every loss, keep value and limit value out by itself, and its figures, kept items and limits agree with those of `riskOf` and `keptOf` on every setup of "From my bank" of the four passes.

---

### Task 5 — The selection rule

**Files**
- Modify: `src/shared/setup/select.js`, `src/shared/setup/fill.js` (`rankSlot`, `comparedMetrics`), `src/shared/setup/risk.js` (`summariseRisk`), the Wilderness spec (W§5.6: step 2 as D26, step 10 with the causes of D19, "Missing prices" and "Risk mode off" as D28)
- Test: `test/shared/setup/wilderness.test.js` (create), `test/shared/setup/select.test.js`, `test/shared/setup/fill.test.js`

**Interfaces**
- Consumes: 5.5; `requiredFor`; the walk of `select.js` as it is.
- Produces: 5.6.

**Behaviour** (W§5.6, steps numbered as there; D12, D13)
1. **When it runs.** With `call.risk.on` true, prices and a death table: the rule. With `call.risk` and the switch off, with prices and a death table: today's walk, then `summariseRisk` and the details of 5.6 on its picks (D6). Without prices or a death table, whatever the switch says: today's walk, `selection.risk` the empty form of D28 (`why` 'noTable' or 'noPrices', `total` null, no kept items, no `pick.risk`).
2. **No set** (step 1): `decideSets` leaves every set off with a mode `risk`; a piece is passed over with `SKIP_RISK_SET` naming its set; a set a row of required items locks stays on (it is required).
3. **Required items** (step 2, D26): a slot a row locks keeps the row's found entries as its only candidates, in `lockedPick`'s order; `best` is `lockedPick`'s answer, `cheap` the first wearable cheap one. In step 5 it takes the place right after the weapon while one is free, when `best` is over the limit, and wears `best`; else it wears `cheap`, with the `SKIP_RISK_*` reasons on the entries ahead of it; with no cheap entry it wears `best` and stands in `requiredUnkept` (`RISK_WEAPON_UNKEPT` of the form `required`, `RISK_MODE` with `required`). Step 8 may drop it as any keeper; the slot then walks again from step 6 with `cheap`.
4. **The weapon** (step 3): as today, with a last veto in `judge` and the fill pool limited to wearable items (`SKIP_RISK_GONE`, `SKIP_RISK_UNKNOWN`); `call.wilderness` from task 1.
5. **Candidates** (step 4): `candidatesOf` of D12 for head, neck, cape, body, legs, hands, feet, ring and shield; `best` and `cheap`.
6. **Keepers** (step 5) by the gain of D13; ties and the last places as W§5.6 5.3 and 5.4.
7. **The floor and the other slots** (steps 6, 7): the vetoes `SKIP_RISK_GONE`, `SKIP_RISK_UNKNOWN`, `SKIP_RISK_LIMIT` (with the loss basis), `SKIP_RISK_ORDER` (keep value times `ORDER_MARGIN` above the floor), each after every reason of today; the fill pool limited to cheap items (`fillCandidates`' `riskFilter`, `FILL_STAT` with `limit`); nothing left: `KEEP_EMPTY` `riskLimit` with `RISK_BUY` (up to `BUY_NAMED` items of the slot's list, found or not, tradeable, priced at the limit or less, in wiki order).
8. **The order check** (step 8): `keptOf` over the worn picks (without ammunition a weapon fires, D20) and the carried items; a designated keeper outside the K drops the cheapest keeper (by keep value) and the walk runs again from step 6.
9. **Ammunition** (step 9): as today, a blessing walked under the vetoes of step 7; `RISK_AMMO` on the ammunition of a weapon that takes some.
10. **Special-attack weapons** (step 10): `carried` keeps a found special weapon only when it is wearable, cheap and within the margin of the floor, or takes a free place as a keeper (the most valuable wearable one over the limit); the rest are `leftOut`, each with its `cause` (D19): `gone` or `unknown` for one that is not wearable, `limit` for one over the limit with no place free, `order` for a cheap one whose keep value times 1.25 is above the floor.
11. **Kept items, the figure, the weapon and the required items unkept** (steps 11 to 13, D26): `summariseRisk`; `pick.risk` on every worn pick but ammunition a weapon fires, and on every carried item; the details and warnings of 5.6 in the explained run.
12. **Summaries** (`explain: false`) run the same rule and give the same picks without the reasons.

**Tests to write first** (mid bank, kept 3, limit 25,000, the switch on, unless said; each figure worked out from the fixture prices by hand in a comment, rule 25)
- S1: `wilderness: Vet'ion "Melee" keeps the whip, the Dragon defender and the Barrows gloves, and wears what costs 25,000 gp or less elsewhere` — every pick and skip of W§8 S1; `RISK_KEPT` on the shield with gain 6, "strength bonus", over "Unholy book", and on the gloves with gain 6 over "Combat bracelet"; the figure is the losses of the sallet, the cloak, the body, the chaps, the boots, the ring and the blessing.
- S2: `wilderness: without a profile Vet'ion wears the Fighter torso, the Fire cape, the Dragon boots and the Berserker ring` (the rule changes exactly these).
- S3 (Callisto "Magic"), S5 (late bank, Calvar'ion "Melee"), S6 (late bank, Crazy Archaeologist "Magic"), S7 (late bank, Chaos Elemental "Melee": the special weapons left out), S8 (late bank, Callisto "Ranged"), S9 (kept 4), S10 (kept 0), S11 (early bank), S12 (edge bank), S13 (limits 50,000 and 100,000), S14 (no prices), S15, S16 (synthetic tables), S17 (the King Black Dragon with a Viggora's chainmace), S18 (a charged Viggora's chainmace at Vet'ion): each as W§8 says.
- S4, re-derived (D27): `wilderness: a Magic shortbow (i) is designated by the price of the bow and the scroll, and empties no slot` — a synthetic page of Artio's shape with a row-5 Magic shortbow (i). At 25,000 its limit value (the bow and the scroll, about 50,600 gp at the saved prices; the test adds the fixture prices) is over the limit: it takes the first place with `RISK_KEPT` and `RISK_ASSUMED_VALUE` naming the scroll; the floor is its keep value, and every cheap pick (at most 25,000, times 1.25 at most 31,250) stays below it, so no slot is emptied and no `SKIP_RISK_ORDER` stands; the other places go by gain (step 5), as the synthetic page's wanted slots give them (worked out in a comment). At 100,000 it is under the limit, not designated, and empties nothing either (the intent of W§8 S4, where the bow was priced alone).
- `wilderness: with the switch off the picks are those without a profile, nothing is designated, and the Fighter torso is gone in the summary` (T9 at the selection).
- `wilderness: the switch off without prices gives no figure and no kept items` (D28): `why` 'noPrices', `on` false, `total` null, `kept` and `lost` empty, no `pick.risk`; and the same without a death table with `why` 'noTable'.
- D26, each a task from Krystilia through the exporter, a synthetic bank of the mid bank's items plus those named, the figures worked out in a comment: `wilderness: dust devils at kept 3 wear the Slayer helmet (i) as a keeper right after the weapon, with RISK_ASSUMED_VALUE` (the Facemask is found too); `… at kept 0 wear the Facemask and pass the Slayer helmet (i) over with SKIP_RISK_LIMIT (converted)`; `… at kept 0 with only the Slayer helmet (i) found wear it, with requiredUnkept and RISK_WEAPON_UNKEPT of the form required, and RISK_MODE names it`; `wilderness: green dragons at kept 1 keep the weapon, wear the Anti-dragon shield and pass the Dragonfire shield over with SKIP_RISK_LIMIT` (a bank without a potion of dragonfire immunity, so that the row locks the shield).
- D25, at a limit of 100,000 (where an unknown item with a value of 65,006 to 90,000 would be wearable), each on the mid bank with one item swapped for its copy: `wilderness: at Vet'ion "Melee" a Fighter torso (or) in the torso's place is passed over with SKIP_RISK_GONE, and the body is what it is at 100,000 with the plain torso (S13)`; `… a Dragon defender (t) in the defender's place is priced by its repair of 240,000 and designated, as the defender is in S1`; `… on the dust devils task of the D26 tests a Black slayer helmet (i) in the Slayer helmet (i)'s place is priced as a Black mask (converted) and takes the place after the weapon`; none of the three stands in `notCounted` or has `SKIP_RISK_UNKNOWN`.
- `wilderness: each special weapon left out has its cause` — a synthetic bank with one over the limit and no place free (`limit`), one cheap within the margin (`order`) and one untradeable without a row and over the limit (`unknown`).
- `wilderness: step 8 drops the cheapest keeper that the game's order does not keep, and walks again` — a synthetic bank where an unpicked high-value untradeable item is carried as a special weapon.
- `wilderness: the summaries' picks equal the explained picks` (explain false and true, for S1 and S5).
- `wilderness: a slot empty with riskLimit has no wearable cheap candidate` (invariant 10, by `candidatesOf` again).
- `fill: rankSlot ranks as fillSlot and leaves out rows without a positive compared bonus`; `fill: comparedMetrics names the bonuses of each class in order`.
- `select: without call.risk every existing select and golden test holds` (no test of today changes).

**Acceptance**
```
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank mid   → OK
```
The report gives, for the mid and late banks, the picks under the rule at Vet'ion, Callisto and Calvar'ion beside W Appendix B's column R, and explains every difference (the blessing counted, a candidate the simulation's re-walk did not see); and the picks at Artio and the Chaos Fanatic with the mid bank beside column R, where the Magic shortbow (i) is now a keeper by the bow and the scroll (D27).

**Commit.** `feat: pick a Wilderness setup that is cheap to lose and keeps what the game keeps`

**As built.** 5.6 "As built". At task 9 the three golden lines of W Appendix B (Vet'ion and Callisto with the mid bank, Calvar'ion with the late bank) hold on the saved data and on the fixtures, picks and designated keepers alike.

---

### Task 6 — What a Wilderness setup says

**Files**
- Modify: `src/shared/setup/buildSetup.js` (`notesOf`, the result, the reasons of carried items in `reasonsOf`, `checkSetup`), `src/shared/setup/recommended.js` (`altView`), `src/shared/setup/inventory.js` (`annotateInventory`, `checkInventory`), the amendment (§8.7 by ruling 9; §9 a line that names W§6 as the table of the risk sentences; §18.3 a line that names W§7.9), the Wilderness spec (W§7.4 as D28 and D29; W§7.9 invariants 3 and 8 with the exemption of D26, and the line "risk table")
- Test: `test/shared/setup/wildernessSetup.test.js` (create), `test/shared/setup/invariants.test.js`, `test/shared/setup/recommended.test.js`, `test/shared/setup/inventory.test.js`, `test/shared/setup/buildSetup.test.js`

**Interfaces**
- Consumes: 5.6.
- Produces: 5.7.

**Behaviour**
1. **`SetupResult.risk`** (5.7) from `selection.risk` and the profile; in Recommended mode and while the bank is not known, the empty form with its `why`.
2. **The notes** in the order of 5.7 (W§6.1 with D14, D26, D28): `WILDERNESS_BOSS` from the activity's zone and levels (`approach` for the King Black Dragon) where `WILDERNESS_TASK` is not said; `RISK_MODE` (with `required` where `requiredUnkept` holds an item) or `RISK_MODE_OFF`; `RISK_NO_PRICES` where prices are missing, the switch on or off; `RISK_KEPT_RULE`; `RISK_TOTAL` (form by kept); `RISK_EXCLUDES` with every `RISK_TOTAL`; `RISK_NOT_COUNTED` where `notCounted` holds a name; `RISK_GONE_WORN` where `gone` does; `RISK_WEAPON_UNKEPT` for the weapon and for each item of `requiredUnkept` (form `required`); `RISK_SPECIAL_LEFT`, one per cause that `leftOut` holds; `RISK_CHECK_GAME`; `RISK_SKULL` with kept 3 or 4; `RISK_PROTECT_ITEM` with kept 4 or 1; `RISK_PVM_DEATH` for zone `in` and `approach`. Without prices or the death table, only the notes D28 lists.
3. **Recommended** (ruling 9, D29): `altView` gives every alternative of kind `item` or `group` its `risk` with its loss line (a group by its found member, else by the item it is shown by), and one of kind `text` none; `price` keeps its meaning; the rows stay the parsed table.
4. **The inventory** (W§7.5, D19): `risk` of 5.7 in bank mode with an active profile; the left-out special weapons are no `INV_SWITCH` line; `checkInventory` holds the total (the sum of price times `min(need, have)` of found lines with a price) and one `RISK_INV_ITEM` per found line over the limit and no other, each in the form its ItemRisk asks for (a `gp` only for a known loss).
5. **The invariants** of W§7.9, the lines of the switch off, the line "risk table" and the global ones, each a line of `checkSetup` (5.7); invariants 3 and 8 with the exemption of D26. The rule 9a/9c checks of today read `fillCandidates` with the `riskFilter` of the slot's keeper or not.
6. **The summaries** of a call with a profile come from the picks under the rule (`summariseVariants` walks through `selectSlots` with the call; the test pins it).
7. **§8.7 of the amendment** gains, by ruling 9: for a Wilderness table every alternative that names an item or a group shows what it costs to lose, found or not, as W§7.4 says (a group by its found member, else by the item it is shown by; a name that is no item shows nothing, D29).

**Tests to write first**
- T2: `wildernessSetup: RISK_TOTAL never stands without RISK_EXCLUDES and RISK_CHECK_GAME`.
- T3 (with D29): `wildernessSetup: Recommended at Vet'ion: the rows are the parsed table, every alternative of kind item or group has risk and every one of kind text has none, the Fighter torso is gone, a found item has no price`; `… the God blessing row's group has the risk of the found Holy blessing (RISK_LOSS_PRICE) and the Ardougne cloak row's that of the found Ardougne cloak 2 (perdu, 200)`; `… a group with no found member has the risk of the item it is shown by`.
- T4: `wildernessSetup: a boss outside the Wilderness has risk null and no new code in either mode` (Zulrah, Vorkath).
- T9: `wildernessSetup: with the switch off Vet'ion shows RISK_MODE_OFF, the figure of today's picks, the Fighter torso in RISK_GONE_WORN and nothing designated`.
- `wildernessSetup: the notes of Vet'ion stand in the order of W§6.1`; `… the King Black Dragon says approach in WILDERNESS_BOSS and RISK_PVM_DEATH`; `… a Krystilia task says WILDERNESS_TASK and no WILDERNESS_BOSS or RISK_PVM_DEATH`; `… kept 1 says RISK_PROTECT_ITEM and no RISK_SKULL`; `… without prices RISK_NO_PRICES and no figure`; `… the switch off without prices says RISK_MODE_OFF and RISK_NO_PRICES, and has no RISK_TOTAL, no kept items and no RISK_GONE_WORN` (D28); `… a profile without a death table has why noTable, no figure, no RISK_NO_PRICES, and checkSetup reports a risk table line`; `… with the bank not known no figure and no RISK_TOTAL`.
- D26 in the result: `wildernessSetup: dust devils at kept 0 with only the Slayer helmet (i) found: RISK_WEAPON_UNKEPT of the form required names it, RISK_MODE names it in required, and checkSetup finds nothing`; `invariants: an item of a locked slot over the limit and unkept is a fault of invariant 8 when its row has a wearable cheap found entry, or when RISK_WEAPON_UNKEPT does not name it`.
- `wildernessSetup: RISK_SPECIAL_LEFT stands once per cause, naming only that cause's weapons`; `… RISK_INV_ITEM of an inventory line whose loss is not known gives the game's value, not a gp to lose`.
- `wildernessSetup: the summaries of a call with a profile come from the picks under the rule` (Vet'ion's "Melee" coverage under the rule, worked out by hand).
- S7 (the inventory part): `wildernessSetup: the Voidwaker's cell carries RISK_INV_ITEM, the Voidwaker is no INV_SWITCH line, RISK_SPECIAL_LEFT names it`; `… RISK_INV_TOTAL is the worth of the found lines and RISK_TOTAL does not hold it`; `… a looting bag's cell gives RISK_INV_LOOTING_BAG`.
- `invariants: each invariant of W§7.9 fails once on a doctored result` (one test per invariant, 1 to 10, the lines of the switch off, the line "risk table" and the global ones); `invariants: every Wilderness setup of the fixtures is sound in both modes for the four banks` (the edge bank's Fighter torso (or) among them).

**Commit.** `feat: say what a Wilderness setup risks, what the figure leaves out and which rules of the wiki it rests on`

**As built.** 5.7 "As built". At task 9 the self check of the four dry runs finds no line, and the dry run's own check no fault, at every one of the 17 settings of the pass.

---

### Task 7 — Settings and engines

**Files**
- Modify: `src/main/settings.js`, `src/main/engines.js`, `src/renderer/views/settings.js`, `src/renderer/styles/settings.css`
- Test: `test/main/settings.test.js`, `test/main/engines.test.js`, `test/main/ipc.test.js`, `test/renderer/views/settings.test.js`

**Interfaces**
- Consumes: 5.5 to 5.7.
- Produces: 5.8.

**Behaviour**
1. **The settings** of 5.8 (rulings 1, 4 and 5; D5). The IPC is unchanged.
2. **The death index** on the context (5.8).
3. **`setup()`** (D4, D17): the profile, its summaries with prices, the keys; with the switch off the list's summaries.
4. **`selfCheck()`** builds as `setup()` does.
5. **The list** stays without prices and without the rule (W§7.6).
6. **The Settings view**: the section "Wilderness" of 5.8 with its two selects and help lines; the labels of W§6.7; each handler turns the listener's string into the option number, and saves nothing for a string that names no option.
7. Q1 stays unasked by the code: its report repeats it.

**Tests to write first**
- T5: `settings: accepts kept 0, 1, 3 and 4 and refuses 2 and 5; accepts the limits 10,000, 25,000, 50,000 and 100,000 and refuses 0, null, 30,000, −1 and 1.5`; `settings: wildernessRiskOff keeps ids of the three forms without repeats, and refuses a 301st id and an id of another form`; `settings: the defaults are 3, 25,000 and none off`.
- `ipc: settings.set passes the Wilderness settings to the store`.
- T6: `engines: the rows of the list carry wilderness and no figure, and their gear line is the walk without the rule`.
- T7: `engines: the strip, the default variant and VARIANT_DEFAULT of Vet'ion come from the picks under the rule`; `engines: a change of the limit gives a new result, and a change of the kept setting another`.
- `engines: the switch off for Vet'ion gives today's picks with RISK_MODE_OFF, and leaves Callisto picked for risk`.
- `engines: a setup without the prices dataset says RISK_NO_PRICES and has no figure`; `… with the switch off as well` (D28).
- `engines: the shared build holds a death index` (D28: without it a profile's setup would be a fault).
- `engines: a Krystilia task from the exporter gets the profile of zone task; the same task from another master, or with no master (D18), gets none` (finding 7): a Slayer activity of the task's category shown for the task, the switch on, in bank mode; `risk.zone` 'task' for Krystilia, `risk` null for Duradel and for a task without a master.
- `engines: the self check builds Vet'ion with the settings' profile and finds nothing`.
- `settings view: the section Wilderness draws both selects with the settings chosen and their help lines as reason lines` (RISK_SETTING_HELP 'kept', RISK_KEPT_RULE of the chosen setting, RISK_SETTING_HELP 'limit'); `… choosing a limit saves it` — `inputs['wilderness-limit'](ctx, '50000')`, the string the delegated listener hands over, saves a patch that holds the number 50000; `… choosing a kept setting saves it` (`'0'` → 0); `… a string that names no option saves nothing` (`'30000'`).

**Acceptance**
```
npm run package   → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
```
The four dry runs: OK, with the boss pass's setups of the eleven Wilderness bosses built under the rule (the report gives the count of designated keepers and of slots empty with `riskLimit` per bank from the reasons tally).

**Commit.** `feat: settings of the Wilderness rule, and setups built with them`

**As built.** 5.8 "As built". At task 9 every setup the pass asks for is built for the settings it asked with (`riskMissing` 0), the Krystilia tasks with the profile of zone `task`.

---

### Task 8 — The views

**Files**
- Modify: `src/renderer/components/setupPanel.js`, `src/renderer/components/setupDoll.js`, `src/renderer/components/fold.js`, `src/renderer/views/bosses.js`, `src/renderer/views/slayer.js`, `src/renderer/styles/setup.css`, `src/renderer/styles/doll.css`, the look-and-motion spec (L§12 "Wilderness risk": what this task draws and where)
- Test: `test/renderer/components/setupPanel.test.js`, `test/renderer/components/setupDoll.test.js`, `test/renderer/views/bosses.test.js`, `test/renderer/views/slayer.test.js`, `test/renderer/views/samples.js`, `test/renderer/components.test.js`

**Interfaces**
- Consumes: 5.7, 5.8.
- Produces: 5.9.

**Behaviour**
1. **The badge** of D16 on the row and the page of a boss.
2. **The switch** with its line, in the controls (5.9); `toggleRiskMode` as the action `setup-risk` of both views; the focus stays on the switch (its id).
3. **The notes** (D15): the risk notes above the panel, quiet; the fold `risk`; `FOLDS` gains it.
4. **The doll**: the mark `kept`, its entry in the key; the card and the opened slot show the risk details as every detail is shown.
5. **Carry**: each carried item's reasons, quiet.
6. **Recommended**: the loss of every alternative (`.rec-risk`), in the list and in the doll's card.
7. **The inventory**: its risk notes under the grid, found-only as everything of bank mode (L§10).
8. Nothing new moves: no animation, no enter motion on a flip of the switch (rule 15).

**Tests to write first**
- `setupPanel: a Wilderness setup in bank mode draws the switch with its line, pressed while on`; `… the figure, what it leaves out, the skull and Protect Item warnings stand above the panel, quiet`; `… the wiki's rules fold under "Wilderness rules (N)"`; `… no switch in Recommended and none for a setup without risk`; `… the switch toggles the id of the setup on screen alone` (`toggleRiskMode` with a fake context); `… every risk sentence is a reason line`; `… hostile item names are escaped`.
- `setupPanel: the switch off without prices has RISK_MODE_OFF and RISK_NO_PRICES beside it and no figure above the panel` (D28).
- `setupPanel: the Carry block draws a carried item's risk line`; `… a Recommended alternative draws its loss after its price, a group's too, and one of kind text none` (D29); `… an inventory's risk notes stand under its grid`.
- `setupDoll: a kept pick carries the mark kept, and the key names it`; `… the card of a Recommended slot shows each alternative's loss`.
- `bosses view: the badge reads Wilderness for Vet'ion and Through the Wilderness for the King Black Dragon, on the row and the page`; `… setup-risk saves the list with the boss's id and reloads`.
- `slayer view: setup-risk saves the list with the task's activity id and reloads`.
- `fold: risk is a fold`.

**Acceptance**
```
npm run package   → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
```
The report names the screenshots it took of the seeded profile (Vet'ion in both modes, the switch off, the Settings section), kept in the session scratch folder, and what each shows.

**Commit.** `feat: show the Wilderness risk of a setup, its switch and the items the game keeps`

**As built.** 5.9 "As built". At task 9 the seeded smoke run opens the first Wilderness boss of its list in both modes, flips the switch off and on, and sees the switch, the line beside it and the losses of Recommended on the page.

---

### Task 9 — Verification

**Files**
- Create: `scripts/dry-run-wilderness.mjs`, `test/scripts/dryRunWilderness.test.js`
- Modify: `scripts/dry-run.mjs`, `scripts/smoke-profile.mjs`, `src/main/smoke.js`, `src/renderer/views/bosses.js` (smoke steps), `src/renderer/components/setupPanel.js` (what a smoke step must see), `test/scripts/smokeProfile.test.js`, `test/main/smoke.test.js`, `test/scripts/dryRunReport.test.js`; this plan (sections 5 and 7 "As built", section 8), the amendment (§19 a stage "Wilderness risk" after Getting there; §20.1 the figures of this work; §20.2 what is open), the Wilderness spec (an "As built" note where the build differs), L§12 as built
- Test: `test/scripts/dryRunWilderness.test.js`, `test/scripts/smokeProfile.test.js`, `test/main/smoke.test.js`

**Interfaces**
- Consumes: everything of tasks 1 to 8.
- Produces: 5.10.

**Behaviour**
1. **The pass.** For the bank given: every boss with a zone (11) and every category Krystilia assigns (37, section 2.2) as a task from Krystilia through the exporter, with its own activity and every choice it offers: 48 runs, each with the zone it expects. Every variant at the default settings with the switch on and off in "From my bank", and in "Recommended (wiki)"; the default variant at every pair of `WILDERNESS_SETTINGS` (5.10). The settings of the pass are the engines' `settings.get()` with the pair set; the engines' cache key (5.8) makes each a new setup.
2. **The check of its own** (D22), on every bank setup with a profile, by its own numbers. The faults:
   - `threw`: an engines call that threw.
   - `riskMissing` (finding 7): a setup of one of the 48 runs, in either mode, whose `risk` is null or has another zone than the run expects (`in` or `approach`, the boss's; `task`, a Krystilia task). A Krystilia task that never got the rule fails here, though it would pass every other fault.
   - `unprotectedAbove`: an item worn or carried outside the setup's kept items whose keep value is above the lowest keep value of the designated keepers; `withinMargin`: one above 80% of it (W§7.9 invariant 5).
   - `keptBeyondSetting`: more designated keepers or kept items than the setting keeps; more than that many worn or carried items with a limit value above the limit, excepting the weapon and an item of a locked slot only where `RISK_WEAPON_UNKEPT` names it, and an item of a locked slot only where, by the check's own reading of the row of required items (`slayer-required-items.json`) against the bank, no found entry of the row for that slot is wearable and cheap by the check's own numbers (D26). The same exemption as invariant 8, so the two cannot disagree.
   - `keptNotByOrder`: kept items that are not the K highest by the check's own keep values, with the tie rule of W§5.6 step 11.
   - `figureLeavesOut`: a `total` that is not the sum of the check's own known losses of everything worn (without ammunition a weapon fires, D20) and carried outside the kept items (a Magic shortbow (i) with the scroll, D27); an item of such a loss not known that `RISK_NOT_COUNTED` does not name; a worn item of basis gone that `RISK_GONE_WORN` does not name; a `RISK_TOTAL` without `RISK_EXCLUDES` or `RISK_CHECK_GAME`; a `total` or a `RISK_TOTAL` without prices (D28); ammunition with a price and no `RISK_AMMO`; an inventory with a found line that has a price and no `RISK_INV_TOTAL`.
   - `neverWornWorn`: with the switch on, a worn or carried item of basis gone (but in a slot a required row locks), or untradeable without a row with a keep value above the limit or not known.
   - `riskWhereNone`: a setup of an activity without a zone that holds a code beginning `RISK_`, `SKIP_RISK_` or `WILDERNESS_BOSS`.
   - `golden`: a line of `WILDERNESS_GOLDEN` (D22) whose picks or designated keepers differ.
3. **The verdict** fails on any fault, a request attempted, the slowest setup over the budget of the boss pass, and a pass with no golden line checked. It prints counts and times only, one `<label>: <number>` per line, never a name: runs, setups, setups under the rule, designated keepers, slots empty with `riskLimit`, special weapons left out, setups with the switch off, each fault, golden lines checked, the slowest setup, the pass.
4. **The smoke** (D23): the seeded profile holds the six Wilderness pages of the fixtures (as it holds the golden pages), so the list has Wilderness bosses with a setup; `seededRunProblems` asks for the first of them in both modes and reports a setup without `risk`, one in bank mode whose risk is not active or has no figure, one in Recommended whose alternatives lack `risk`; the Bosses view's smoke steps open it, show it in both modes, flip the switch off and on, and log one `console.error` line where the page shows no `#setup-risk-switch` or no risk note in bank mode, or no `.rec-risk` in Recommended (5.10).
5. Run everything below; write the results into section 7 under each task ("As built"), bring section 5 in line with the code, and write the figures into the documents named above.

**Tests to write first**
- `dry run: the Wilderness check fails on each of its faults` — one doctored view each: a designated keeper's keep value under an unkept item's, a fourth item over the limit at kept 3, a Dragonfire shield over the limit and unkept at kept 1 where the bank holds an Anti-dragon shield, a total that leaves out the Barrows gloves' 130,000, a Fighter torso worn with the switch on, a Fighter torso (or) worn with the switch on (the family, D25), an unknown item not named, a gone item not named with the switch off, a risk code at Zulrah, a Krystilia task's setup with `risk` null (`riskMissing`).
- `dry run: the check's own numbers` (D22): a Fire cape (l) 150,000, an Avernic defender (l) 600,000, a Fighter torso (l) 500,000 mangled, a Fighter torso (or) gone, a Dragon defender (t) 240,000, a Magic shortbow (i) the bow and the scroll.
- `dry run: the golden lines fail when a pick or a keeper differs`.
- `dry run: the Wilderness check imports nothing of src/shared/setup/risk.js or select.js` (the script's imports read as text).
- `dry run: the Wilderness pass prints counts and no name`.
- `dry run: the settings of the pass reach the engines` (a fake settings store, two pairs, two different results).
- `smoke profile: the profile holds the six Wilderness pages`; `seededRunProblems: finds nothing in a run with a sound Wilderness boss`; `… says that the Wilderness boss's setup has no risk`, `… no figure in bank mode`, `… an alternative without risk in Recommended` — one doctored view each.

**Acceptance**
```
npx vitest run
npm run smoke                                                                  → [fresh] SMOKE OK, [seeded] SMOKE OK (outbound 0), SMOKE OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early    → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank mid      → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank late     → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank edge     → OK
node scripts/data/build-boss-keys.mjs --saved E:\Koding\gearscape-saved-2a    → 0 problems
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems
node scripts/data/validate-slayer.mjs --saved E:\Koding\gearscape-saved-2a    → 0 problems
node scripts/data/validate-transports.mjs --saved E:\Koding\gearscape-saved-2a → 0 problems
node scripts/data/check-parsers.mjs --saved E:\Koding\gearscape-saved-2a      → OK
npm run package                                                                → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
```
Each must be seen to fail once before it is trusted: with the veto of an item of basis gone taken out of `judge`, the mid bank's pass prints "wilderness never-worn items worn" above 0 and exits 1; with `RISK_TOTAL`'s figure left without the carried items, "wilderness figures that leave something out" above 0; with the profile left off the calls of zone `task` in `setup()`, "wilderness setups without their risk" above 0; with the alias family left out of `buildDeathIndex`, "wilderness never-worn items worn" above 0 for the edge bank (its Fighter torso (or) at a limit of 100,000); with the Wilderness steps of the Bosses view left out, `npm run smoke` prints `SMOKE FAIL` for that step. Each is put back, and the report says so.

**As built** (2026-10-15). The contract as built is 5.10 "As built". Results of the acceptance, each run on the code of this commit:
- `npx vitest run`: 135 files, 5,658 tests, all passing (5,329 when this plan was written). `npm run smoke`: `[fresh] SMOKE OK (images 0, outbound 0)`, `[seeded] SMOKE OK (images 161, outbound 0)`, `SMOKE OK`; the seeded profile holds the six Wilderness pages, its first Wilderness boss is the Crazy Archaeologist (mid bank: picked for risk with a figure, every alternative of Recommended with its loss), and Getting there's boss is still Vorkath, now as the first row with a setup outside the Wilderness. `npm run package`: exit 0; `out/GearScape-win32-x64/GearScape.exe --smoke`: `SMOKE OK (images 0, outbound 0)`.
- The four dry runs: OK. The Wilderness pass of each: 48 runs (11 bosses, 37 Krystilia categories), none without a setup; 2,256 setups checked, 1,516 under the rule, 348 with the switch off; 112 setups of the bosses without a zone; every fault 0; 3 golden lines checked, none differing; 0 requests. By bank (early, mid, late, edge): designated keepers 322, 3,304, 3,380, 2,117; slots empty for the limit 0, 116, 9,476, 2,132; special weapons left out 15, 48, 522, 0; the slowest setup 19.3, 52.4, 90.4, 10.3 ms; the pass 4.8, 7.3, 9.6, 3.9 s. The slowest setups are the first ones at a new setting of a Krystilia task shown on the wiki's general Slayer tables: they build the summaries of every variant under the rule (D17), 63 to 95 ms on the late bank against the budget of 100 (section 8).
- The boss pass and the Slayer pass are as after task 8: 638 setups and 6,262 setups, no invariant broken, no request; `item-index rows with a value: 15662`.
- `build-boss-keys.mjs`: 71 rows, 0 problems, 0 rows need a decision. `validate-curated.mjs`, `validate-slayer.mjs`, `validate-transports.mjs`: 0 problems. `check-parsers.mjs`: OK.
- Failed once, each put back and the run then OK: the veto of an item lost for good taken out of the walk (`riskSkip` of `select.js` answering nothing for basis gone; taking out only its `isWearable` branch makes `SKIP_RISK_LIMIT` throw for the basis gone instead) gave "wilderness never-worn items worn: 224" on the mid bank, exit 1; the figure without the carried items (`summariseRisk`'s total over the worn items alone) gave "wilderness figures that leave something out: 264" (and the self check found it too); the profile left off the calls of zone `task` in `withProfile()` gave "wilderness setups without their risk: 1770", which no other line of the run saw; the alias family left out of `buildDeathIndex` gave "wilderness never-worn items worn: 292" on the edge bank (its Fighter torso (or) at 100,000), which the self check, reading the same death index, did not see. Leaving the Wilderness steps of the Bosses view out cannot fail a run by itself, so the page was made to draw no switch "Wilderness risk mode" instead: `npm run smoke` printed `[seeded] SMOKE FAIL: console error: The smoke steps of the Wilderness failed: the page of the Wilderness boss "Crazy Archaeologist" shows no switch in bank mode …`.
- No request was sent to the wiki; nothing was read from a `.runelite` folder.

**Commit.** `test: verify the Wilderness rule end to end`

---

## 8. Deferred

What this work deliberately leaves out, so a review does not report it as missing.

**By the rulings**
- **Sets** in a Wilderness setup (ruling 6). The first candidate for later: crystal armour with the Bow of Faerdhinen, a four-item setup at K = 4 that the wiki lists at Artio; a set would be allowed where all its pieces fit into the K kept places.
- **The lair entry fee** (ruling 8): no line, no field.
- **"No limit"** (ruling 1, D5): the switch shows the setup without the rule.

**Waiting for the user**
- The switch "I am doing this task in the Wilderness" for a task without a known master (Q1, D18).
- The wordings of 5.4 (Q2) and the layout of D15 (Q3).

**To later work, or until the user asks**
- Risk on the way to a place (D24): Getting there's ways through the Wilderness (an obelisk, a lever, a teleport to deep Wilderness) are not marked.
- The Wilderness level of a Krystilia task (her page's column "Wilderness Level"): every task gets the rules of above level 20 (W§3.3, W§10 row 11), which can only err towards wearing less.
- ~~A death to a revenant in the Revenant Caves counts as a player kill (the evidence D8 of W Appendix D, W§2.4): no sentence says so on the Revenants task; `RISK_PVM_DEATH` is not said for a task at all (W§3.4).~~ Built by the review of the built work (10.2, finding 4): `RISK_REVENANT_DEATH` on a Krystilia task of revenants.
- What a stack is worth among the kept items, and how much ammunition is carried (W§10 row 1): ammunition and runes are in no figure; `RISK_AMMO` gives the price of one piece and, since the review of the built work (10.2, finding 6), of 100, with the listed ammunition of which 100 cost the limit or less. The pick of the ammunition is not held to the limit.
- The other imbued rings, the Ferocious gloves, the Elidinis' ward (f), the Iban's staff (u) (W§10 row 12): no row until their pages are read; with the default limit they are passed over.
- The unlocked Ancient sceptre (D25): its page says the killer gets an Ancient staff and the icon is lost (I32), and the icon has no price, so no converted row is written; the item stays `unknown` (with its value of 211,000 it is passed over at every limit). Only its locked copy has a row (`lockedMangled`).
- The game's guide prices against the app's live prices (W§10 row 4): the margin of 1.25 and the word "about" stand for it.
- The inventory is not chosen (W§10.1 of the amendment): it is priced and warned about.
- A first look at the rule with the user's own bank (W§10 row 15): the synthetic banks hold no Wilderness weapon and no cheap gear in the late bank.
- DPS (stage 2b): the gain is a bonus difference, labelled an estimate.
- ~~**The first setup at a new setting** (found by task 9).~~ Settled by the review of the built work (10.2, finding 12): the time went to the monster rows of an activity, worked out again for every held fill; the slowest Wilderness setup is now 8 to 14 ms. A Krystilia task shown on the wiki's general Slayer tables builds the summaries of all its variants under the rule when a setting or the switch changes (D17): 63 to 95 ms with the late bank on the saved data, inside the budget of 100 ms of a setup but not far. Nothing is cached across settings on purpose (a change of a setting must give a new setup); the late bank's figure is the one to watch.
- ~~**An inventory below a setup counts a carried weapon** (found by task 9).~~ Fixed by the review of the built work (10.2): the inventories below a setup are annotated with what it carries (`carried`). `otherInventories()` annotates the inventories of the page that belong to no variant as of no variant, so a special-attack weapon the setup carries, which its figure counts, is counted again in such an inventory's `RISK_INV_TOTAL` (the Royal Titans' "Budget" and the Tormented Demon's two budget inventories, which name the Dragon dagger(p++)). Each sentence is true of what it describes (the figure excludes every inventory, `RISK_EXCLUDES`); the dry run's check follows the code.
- **Getting there of a Wilderness boss in the smoke run.** The seeded profile holds no travel page of a Wilderness boss's place (the Crazy Archaeologist's Dareeyak ruins is on no travel list), so the Bosses view's steps and `seededRunProblems` open Getting there of the first boss with a setup outside the Wilderness (Vorkath), as before the six pages were added.

**Open when the work was planned, each waiting for the user's word**

| Point | Built until then | Raised by |
| --- | --- | --- |
| Q1: the Krystilia switch without a known master | Not built; such a task is no Wilderness activity. | 7 |
| Q2: the wordings of 5.4 | As written. | 4 |
| Q3: the panel's layout | As D15. | 8 |

---

## 9. Coverage

Where each line of the user's request and each ruling lands.

| The user's words, or the ruling | Tasks |
| --- | --- |
| "Wilderness bosses should be handled" | 1 (which bosses, D1 to D3), 5, 6, 7, 8 |
| "it can get expensive to risk as much gear as you picked" | 5 (the rule), 6 (the figure, what it leaves out), 8 (shown above the panel) |
| "It should be as cheap as possible" | 5 (the limit, W§5.6 step 7), 7 (the limit setting), ruling 2 (best-ranked under the limit) |
| "only 3 items, because if you die you still keep the 3 best items" | 4 (`keptOf`, the game's order), 5 (at most K over the limit, keepers by gain), 6 (`RISK_KEPT_RULE`, `RISK_SKULL`: only while not skulled) |
| Ruling 1: 25,000 gp by default, 10k/25k/50k/100k | 4 (`LIMIT_SETTINGS`), 7 (the setting and the select) |
| Ruling 2: the best wiki-ranked item under the limit | 5 (step 7) |
| Ruling 3: keepers by damage bonus, labelled an estimate | 4 (`RISK_KEPT` ESTIMATE), 5 (step 5, D13) |
| Ruling 4: the King Black Dragon with the rule and without Wilderness weapons; the switch on every Wilderness setup, on by default, remembered per activity | 1 (zone `approach`), 5, 6 (`WILDERNESS_BOSS` approach, D6), 7 (D5), 8 (the switch) |
| Ruling 5: skulled settings 0 and 1 offered, default 3 | 4 (`KEPT_SETTINGS`), 6 (forms), 7 |
| Ruling 6: no sets; crystal with the Bow of Faerdhinen later | 5 (step 1), section 8 |
| Ruling 7: never-worn items passed over even as keepers, each with its sentence | 3 (the families of D25, so an ornamented copy is no exception), 4 (`isWearable`), 5 (`SKIP_RISK_GONE`, `SKIP_RISK_UNKNOWN`), 9 (`neverWornWorn`) |
| Ruling 8: the inventory total as its own line; no lair fee | 6 (`RISK_INV_TOTAL`), 1 and 4 (no `lairFee`, no `RISK_LAIR_FEE`) |
| Ruling 9: the loss on every row of Recommended; §8.7 updated | 6 (`alt.risk` on items and groups, D29; the amendment), 8 (drawn) |
| Ruling 10: quotes stay citations | 3 (`evidence` ids, no sentence in the table), 4 (G16 added to W Appendix D as a citation), the Wilderness spec |
| Scope: Wilderness bosses, the King Black Dragon, Krystilia's tasks | 1, 6 (WILDERNESS_TASK), 7 (a Krystilia task gets the profile of zone `task`), 9 (every boss with a zone and every Krystilia category; `riskMissing`) |

---

## 10. Review notes

A review of this plan writes its findings here, each with what became of it and in what form.

### 10.1 First review (2026-10-15, before task 1)

Twelve findings; each was checked against the saved pages, the saved alias map, the saved prices and the code before it was applied (the measurements are in section 2.2). None was rejected.

| # | Finding | What became of it |
| --- | --- | --- |
| 1 | [blocker] D7 priced every locked copy of an item with a broken row as mangled; the saved "(l)" (`_l_.wiki.txt:12`) says a locked item not on its list behaves like its unlocked form and breaks (the Fire cape (l) its example), and D7 lowered the Avernic defender (l) by 100,000. | Applied. D7 now restores W§5.2's order and cites line 12: `breaks` costs its repair locked or not; `mangled` only for a locked copy of a `lost` row (and of `lockedMangled`, finding 3). 5.5's loss rules are renumbered to W§5.2's; the task 4 test is Fire cape (l) 150,000, Avernic defender (l) 600,000, Fighter torso (l) mangled 500,000; R3 and D22 carry the same numbers. |
| 2 | [blocker] The death table answered for a name's page and equipment name only, while the walk finds held copies through the alias family: a Fighter torso (or) was worn at 100,000, a Dragon defender (t) and a recoloured Slayer helmet (i) unprotected and "not counted". | Applied as D25, extended from `rowOf`, `keepValueOf` and `brokenOf` to every lookup of the index (`alwaysLostOf`, `lockedMangledOf`), with a precedence (a name's own ids before a family; two families on one id are a problem; the Masori assembler keeps its own row). `familyIdsOfName` in `wikiIndex.js` (task 3) is the one reading, used by the validator and `buildDeathIndex`; the dry run's own lookup follows the alias map itself (D22). Tests at 100,000 with the three copies (task 5), `riskOf` tests (task 4), and the edge bank gains a Fighter torso (or) through `bankItems` of the cutter (task 3), so the tests and the dry run hold one. |
| 3 | [major] The check "every item of "(l)" has a broken row" could not pass on the saved page (the rune pouches, the Ancient sceptre, the nine "(l)(or)" entries). | Applied in 5.3: an entry maps through its ids (its own name, else the name without "(l)" and its family) to a `lost` broken row, a rune-pouch row or an item of `lockedMangled`, the evidenced exception (Ancient sceptre, I32). All 30 entries of the saved page map (section 2.2). Tests against the fixture page, and a doctored page for each kind of failure (task 3). Found while applying it: "(broken)" and Perdu share four items (Ava's assembler, the imbued god capes), which "no item in two rows" would also have failed; they stay broken rows and the perdu check accepts them (5.3, task 3). |
| 4 | [major] Under the rule a required row's lock wore its dearest found entry like the weapon; only the weapon had a sentence when unkept, `RISK_MODE` became false, invariant 8 and the dry run disagreed, and no test covered it. | Applied as D26. The recommendation is followed, read with W§5.6 step 2: the locked slot takes the place right after the weapon while one is free when its best copy is over the limit (so a Slayer helmet (i) on task is kept where the setting allows), and else wears the row's best wearable cheap found entry; only a row with no cheap entry is worn unkept, with `RISK_WEAPON_UNKEPT` of the form `required` and `RISK_MODE` naming it. Invariants 3 and 8 and `keptBeyondSetting` share one exemption. Tests: dust devils at kept 3 and 0, the Slayer helmet (i) alone at kept 0, green dragons at kept 1 (task 5), the setup and invariant tests (task 6), a doctored view (task 9). |
| 5 | [major] The converted row of the Magic shortbow (i) counted the plain bow (about 750 gp) and not the scroll the wiki says cannot be got back (about 49,900 gp). | Applied as D27: converted rows may carry `plusPriceOf`, counted in the loss and in the assumed keep value, named in `RISK_LOSS` and `RISK_ASSUMED_VALUE`. S4 is re-derived: the bow is a keeper at about 50,600 gp and empties nothing; at 100,000 it is under the limit and not designated (task 5). R9 and the report of task 5 follow. |
| 6 | [major] With the switch off and no prices the plan would print a figure of repair costs; a missing death table read as "no prices". | Applied as D28: no figure, no kept items and no `pick.risk` without prices or the death table, whatever the switch says; `RISK_MODE_OFF` and `RISK_NO_PRICES` both stand where both hold; a missing table is `why: 'noTable'` and a `checkSetup` line (the app ships the table), never `RISK_NO_PRICES`. Tests in tasks 5, 6, 7 and 8. |
| 7 | [major] Nothing would fail if Krystilia's tasks never got the rule. | Applied: the fault `riskMissing` over the 48 runs of the pass, each with the zone it expects (5.10, task 9, with a doctored view and a fail-once step), and the engines test of a Krystilia task against another master and none (task 7, R26). |
| 8 | [major] `Alt.risk` only on an alternative "that is an item" left the groups of the Wilderness tables without a loss, against ruling 9 and T3. | Applied as D29: a group by its found member, else by the item it is shown by; a name that is no item has none. T3 pins the God blessing and Ardougne cloak rows (task 6); §8.7 of the amendment says so (task 6). |
| 9 | [minor] The delegated listener hands a select's value as a string; the validators take numbers only, so a pass-through handler saves nothing. | Applied in 5.8 and task 7: the handlers turn the string into the option number and save nothing for a string that names no option; the view tests call the handler with '50000' and '0'. |
| 10 | [minor] Provenance did not match content: the kept help text stated wiki rules under RULE; `RISK_LOSS` `price` and `RISK_BUY` gave GearScape's prices under WIKI. | Applied (5.4, D14): `RISK_SETTING_HELP` `kept` keeps only its RULE sentence and is followed by `RISK_KEPT_RULE` of the chosen setting; the form `price` is the new code `RISK_LOSS_PRICE` (ESTIMATE); `RISK_BUY` is ESTIMATE. A test holds the provenance (task 4). |
| 11 | [minor] `RISK_SPECIAL_LEFT` said "costs more than the limit" of weapons left out for other causes; `RISK_INV_ITEM` gave a keep value as a loss. | Applied (5.4, D19): `RISK_SPECIAL_LEFT` by `cause` (`limit`, `order`, `gone`, `unknown`), one note per cause; `RISK_INV_ITEM` gives `gp` only for a known loss, with forms for a loss not known (with and without the game's value) and for an item lost for good. Tests in tasks 4, 5 and 6. |
| 12 | [minor] `RISK_PVM_DEATH` `approach` generalised G13 (an instance collapsing) and left out the page's warning that a player killer can use a bug to take a gravestone's items. | Applied (5.4): the form speaks of an instance, as G13 does, and adds the warning, cited as G16 (`out/pages/King_Black_Dragon_Strategies.wiki.txt:99`), which task 4 adds to W Appendix D. |

What these change for a later task: the death table gains `lockedMangled` and `plusPriceOf` on converted rows (task 3), `familyIdsOfName` is a new export of `wikiIndex.js` (task 3), `SelectionRisk` gains `requiredUnkept`, `leftOut[].cause` and `why: 'noTable'` (task 5), and `RISK_LOSS_PRICE` is a new code (task 4). The Wilderness spec is brought in line where these touch it by the task that builds them (W§7.2 by task 3; W§5.2, W§6, W§8 and Appendix D by task 4; W§5.6 by task 5; W§7.4 and W§7.9 by task 6).

### 10.2 Review of the built work (2026-10-15, after task 9)

Thirteen findings of a review of the code after task 9, and the problems the reports of tasks 2 to 9 left open. Each was checked against the code, the saved data and the fixtures before it was fixed. None was rejected. Finding 5 asked for a ruling and finding 6 offered a lighter way: both are built as information only, and their questions wait below (Q4, Q5). The Wilderness spec records the changes in its Appendix F, which wins over its sections 5 to 7.

| # | Finding | What became of it | Commit |
| --- | --- | --- | --- |
| 1 | [major] `RISK_INV_TOTAL` and `RISK_INV_ITEM` counted only the lines of the wiki's own item; a cell filled by a stand-in was drawn as found and added 0 ("worth about 0 gp" under five potions at Vet'ion, mid bank), and `checkInventory` held the total to the same rule. | Applied. An inventory's `risk` is about what the found-only grid draws: every cell the bank fills, as the item it is drawn as (`chosen` of a substitute or a placeholder, else `heldAs`, else the wiki's item), price × `held` (`drawnItems()`, `drawnWorth()` of `inventory.js`). A carried special-attack weapon is left out by its id or its name, also where it stands in for a cell. `checkInventory` and the dry run's own check (`wildernessCheck`, by its own reading of the cells) follow it. On the fixtures Vet'ion's first inventory is now 54,427 (the Super combat potion and four Super restore(4)). With it the double count of task 9: `otherInventories(ctx, call, mode, { carried })` leaves out what the setup carries, and the engines key the inventories below a setup by its variant where the call has a profile. | `b9180a4` |
| 2 | [minor] The switch was drawn for an example loadout and a bank not known, changed nothing there, and flipping it took the rule from the boss's tables. | Applied: `hasRiskSwitch` asks `why` null, `'off'` or `'noPrices'`; `toggleRiskMode` does nothing where no switch is drawn. Test: Calvar'ion's "Low-Risk". | `762a19b` |
| 3 | [minor] `RISK_BUY` left out groups and the cheap rows of the death table that cannot be traded; a required slot worn over the limit had no hint. | Applied: a group is priced by the item it is shown by (Blessed vambraces at the King Black Dragon, late bank); new `RISK_BUY_UNLOCKED` (WIKI) names the choices the death table prices at the limit or less from Perdu or as a new one (Ava's accumulator and attractor, Explorer's ring 4); new `RISK_REQUIRED_BUY` (ESTIMATE) names, on a slot a row locks that is worn over the limit and not kept, the row's entries that can be bought for the limit or less (the Facemask at dust devils, kept 0). | `42ddd98` |
| 4 | [minor] Nothing said on a Revenants task that a death to a revenant counts as a player kill (D8). | Applied: new `RISK_REVENANT_DEATH` (WIKI) on a Krystilia task whose activity carries the category Revenants, where a boss has `RISK_PVM_DEATH`, folded with the wiki's rules; `checkSetup` holds it ("risk zone"). | `1a8ba95` |
| 5 | [minor] With 0 kept the weapon is worn whatever it costs (1.22B gp of Scythe of Vitur at Venenatis, late bank). | Needs a ruling (Q4). Built as information only, the weapon as W§5.6 step 13 says: `RISK_WEAPON_UNKEPT` of the weapon also names the weapon GearScape would pick under the limit (`cheaperWeapon()`: the weapon walk with every copy over the limit passed over and a fill only among what is cheap), e.g. the mid bank's Dragon dagger(p++) beside the whip at Vet'ion, kept 0. | `aa03f53` |
| 6 | [minor] Ammunition the weapon fires is outside the rule (Diamond dragon bolts (e) at 2.73K each at the King Black Dragon). | The lighter way of the finding: `RISK_AMMO` prices 100 pieces and, where 100 cost more than the limit, names the listed ammunition of the kind the weapon fires of which 100 cost the limit or less (Diamond bolts (e), Sunlight antler bolts, Runite bolts). The pick stays as D20 has it; holding it to the limit waits for the user (Q5). | `12a582b` |
| 7 | [minor] The Bracelet of ethereum is always lost itself, but could have been marked kept and counted 0 (latent). | Applied: `riskOf().alwaysLost` for an `alwaysLost` entry that is no weapon and no rune pouch; `keptOf()` never keeps such an entry and gives it no place; `planRisk` makes it no keeper; new `RISK_ALWAYS_LOST` (WIKI warn) on its pick; invariant 4 and the dry run's `keptBy` read the same. Tests on a page written for them (the fixtures hold the bracelet). | `4df639d` |
| 8 | [minor] Plural sentences of one item. | Applied: `RISK_GONE_WORN` and `RISK_SPECIAL_LEFT` have forms for one item. | `f2f09a8` |
| 9 | [minor] The help text of the limit was false with 0 kept, for an item a task requires, and with the switch off. | Applied: reworded (W Appendix F.10). | `f2f09a8` |
| 10 | [minor] Without prices the Fighter torso worn at Vet'ion was not named, though the death table alone says it is lost for good. | Applied: `RISK_GONE_WORN` with `figure: false` after `RISK_KEPT_RULE` (`goneWithoutPrices()`); `checkRisk` holds it. | `0146873` |
| 11 | [minor] The rule's cheap fills often lower the class's bonuses ("Highest magic attack … (-10)" of d'hide chaps at Scorpia). | Applied, the first way of the finding: `lowersCompared()` of `fill.js`; a slot that is no keeper's is filled under the limit only with an item below zero in neither of the first two bonuses the class compares; such an item is named with new `SKIP_RISK_LOWERS` behind what costs too much; `FILL_STAT` with `limit` carries `cls`, by which `checkSetup` 9c and invariant 10 (`slotCandidates`) read the same. The golden line of Callisto "Magic" (mid bank) now has the head and the legs empty, in the dry run and on the fixtures; S4 keeps the Amulet of fury where the Helm of Neitiznot was. The fill of a setup outside the Wilderness is unchanged (see below). | `b24a914` |
| 12 | [minor] The late bank's slowest Wilderness setup took 96.5 ms against 100. | Applied, by what the profile showed rather than the caches the finding proposed: the time went to `monstersOf()`, which filtered every monster row for each condition about the monsters asked of each held fill, and the rule walks the fills many times (the Zombies task: 84 ms). It is now worked out once per activity and context, frozen. Slowest Wilderness setup now 8.0 / 10.0 / 8.5 / 13.8 ms (early, mid, late, edge); the budget stays 100. | `a2ea4fe` |
| 13 | [minor] Odd sentences: "about 0 gp is lost", "worth about 0 gp", "also" with nothing meant to be kept, "Not counted" on a row of Recommended. | Applied: a form of `RISK_TOTAL` for 0 gp; `RISK_INV_TOTAL` only where something drawn has a price (finding 1); `RISK_KEPT_FREE` says "also" (`also: true`) only beside an item meant to be kept; `RISK_LOSS_UNKNOWN` has a form for Recommended (`mode`). | `f2f09a8`, `b9180a4` |

**The problems the tasks left open.**
- Task 2 (an item index cached by an earlier build has no values; the first start shows that copy and fetches again): a note for the user, nothing to fix; it stays below.
- Task 5: 9c with `riskFilter 'cheap'` and the order floor, and the exemption of a required slot from invariant 5, were built by task 6 (`fillsOf` and invariant 5 of `checkRisk`). The wording "it cannot be traded" of an item that can be traded and has no price is fixed: `riskOf().traded`, and the forms with `traded` of `RISK_LOSS_UNKNOWN`, `SKIP_RISK_UNKNOWN` and `RISK_INV_ITEM`; `RISK_SPECIAL_LEFT` of the cause `unknown` no longer says it.
- Task 6: whether a call with a zone had its profile is the dry run's `riskMissing` (task 9), as planned. The Slayer pass's slowest view with the late bank: 46.2 ms against 50 now (task 6 measured 50.2 in an exploration run with its profile patch, at kept 0). The switch on `bankUnknown` and `example`: finding 2.
- Task 7: Q1 stays open (below).
- Task 8: Q3 stays open; its screenshots were static renders of fixture views, and this review took none.
- Task 9: the timing (finding 12) and the double count (finding 1) are fixed.

**Checks after the review.** `npx vitest run`: 135 files, 5,697 tests, green. `npm run smoke`: `[fresh]` and `[seeded]` SMOKE OK (images 161, outbound 0). `npm run package` exit 0, and `out\GearScape-win32-x64\GearScape.exe --smoke`: SMOKE OK. The four dry runs: OK, 0 invariant violations, 0 Slayer violations, 0 requests, every Wilderness fault 0, the three golden lines checked; 2,256 Wilderness setups checked each; slots empty for the limit 0 / 682 / 9,476 / 2,474 and designated keepers 322 / 3,303 / 3,380 / 2,117 (early, mid, late, edge). No request was sent to the wiki; nothing was read from a `.runelite` folder; the user's packaged app (`E:\Koding\GearScape-app`) was left running.

Five codes are new (`RISK_REVENANT_DEATH`, `RISK_BUY_UNLOCKED`, `RISK_REQUIRED_BUY`, `RISK_ALWAYS_LOST`, `SKIP_RISK_LOWERS`: 162 in the catalogue, 39 of the Wilderness), and `RISK_GONE_WORN`, `RISK_KEPT_FREE`, `RISK_LOSS_UNKNOWN`, `SKIP_RISK_UNKNOWN`, `RISK_INV_ITEM`, `RISK_AMMO` and `RISK_WEAPON_UNKEPT` gained optional parameters.

### What stays open

Q1 to Q5 were ruled by the project lead on 2026-10-15 and are built by task 1 of the stage 3b part 1 plan (`2026-10-15-gearscape-stage-3b1-progress.md`, its D1 to D4); W§11 rows 11 to 15 and W Appendix F.11 to F.13 say what the code does now. They stay in the table below as ruled.

| Point | Built until then | Raised by |
| --- | --- | --- |
| Q1: the switch "I am doing this task in the Wilderness" for a task whose master the sync does not name | **Ruled**: no switch; a task is a Wilderness activity when its master is Krystilia or its location names the Wilderness, otherwise not (stage 3b part 1, D3). The test that pinned D18 is replaced. | task 7 |
| Q2: the wordings of 5.4, with the forms of 10.2 and W Appendix F | **Ruled**: as written; the forms of stage 3b part 1, 5.1, besides. | task 4, this review |
| Q3: the panel's layout (D15); `RISK_REVENANT_DEATH` folds with the wiki's rules | **Ruled**: as built. | task 8 |
| Q4: the weapon worn over the limit and not kept (0 kept, or step 8 dropped it): hold it to the limit, offer the cheaper one as an alternative, or let the default variant prefer the table with the lower figure | **Ruled**: with 0 kept the weapon obeys the limit, the best listed weapon found under it, else the cheapest listed found with `RISK_WEAPON_UNKEPT` of the role `cheapest` (stage 3b part 1, D1). With something kept as before: worn, and `RISK_WEAPON_UNKEPT` names the cheaper one. | finding 5 |
| Q5: the ammunition a weapon fires under the rule: prefer listed ammunition whose stack stays under a share of the limit | **Ruled**: listed ammunition of which 100 cost the limit or less is preferred, else the cheapest listed found with `RISK_AMMO` of the form `over` (stage 3b part 1, D2). | finding 6 |
| The fills of a setup outside the Wilderness still admit an item that lowers the class's first bonuses (finding 11 calls that logic older) | Only the rule's fills under the limit are held to `lowersCompared()`. | finding 11 |
| An always-lost item that is the best of its slot keeps the slot from a keeper's place even where the next item would be one (latent: no gear table lists such an item) | The slot is walked as no keeper's; the item, over the limit, is passed over. | finding 7 |
| Appendix B and C of the Wilderness spec are the simulation's figures and were not worked out again; F.8 says where the rule now differs (Callisto "Magic", S4) | The golden line of Callisto follows the code. | finding 11 |
| For the next build the user copies over: an item index cached by an earlier build has no values; the first start shows that copy, fetches the index again in the background (the usual four requests), and Settings shows the copy as stale until it is in | Nothing to build. | task 2 |
| The deferred points of section 8 that this review did not settle | As section 8 says. | — |
