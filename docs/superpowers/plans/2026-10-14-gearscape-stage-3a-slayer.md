# GearScape Stage 3a — Slayer: Implementation Plan

**For agentic workers: implement task by task; each task is done when its tests and the whole suite pass and it is committed.**

**Goal.** When the account has a Slayer task, GearScape shows what to wear and what to bring for it, by the same Setup Advisor that serves the bosses: picked from the synced bank with one stated reason per choice, or as the wiki recommends it. Every task the game can assign gets a setup or an honest "no data" state, required and protective items are locked in or reported as missing, and a new task brings the setup up by itself. A Dashboard becomes the first view.

**Architecture.** A new dataset holds the wiki's `Slayer task/` pages. Pure modules under `src/shared/slayer` turn a task name into a boss task, a wiki Slayer category or an unknown name, and build per category a Slayer entry: its tier, its activity (the task page's own gear tables, or the five tables of `Slayer training`), the bosses and special monsters that can be chosen instead, and its monsters. A curated table of required items is applied in the slot walk of `src/shared/setup/select.js` before any other pick. `src/main/engines.js` serves a Slayer view model and the setups of Slayer activities through the calls the boss setups use. A watcher in the main process compares the task after every account change and sends one event; the renderer answers it with a banner or, when the change came from the exporter, with a switch to the Slayer view. While a RuneLite window is open the exporter files are checked every five seconds.

**Tech stack.** As stage 2a: Electron 44, Electron Forge 7 with webpack, JavaScript ES modules, Vitest 5 under plain Node. No new dependency.

**Specs.**
- Base: `docs/superpowers/specs/2026-10-12-gearscape-account-helper-design.md` ("base §n")
- Amendment: `docs/superpowers/specs/2026-10-13-gearscape-setup-advisor-design.md` ("§n"). Where the two disagree the amendment wins. It was changed during stage 2a; read it as it stands.
- Stage 2a plan: `docs/superpowers/plans/2026-10-13-gearscape-stage-2a-boss-setups.md` ("2a plan"). Its section 5 is the contract of everything built so far, its section 11 with 11.1 says what was changed after it was built. This plan gives only what is new or changed and names the 2a section it changes.

Do not read `docs/superpowers/plans/2026-10-13-gearscape-stage-1-foundation.md`. Read the code under `src/` and `test/`.

**Baseline.** Branch `rebuild/account-helper` at `4e60583`. 84 test files, 3657 tests. `npm test`, `npm run smoke`, `npm run package` and `node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge` pass before task 1 and after every task.

**Revised** after an independent review of this plan (17 findings). What changed is written into the sections it concerns: decisions D28 to D37, the contract of section 5, the tasks, and a new task 11 (the tasks behind it moved up by one). Section 10 lists the findings and what became of each.

---

## 1. Global Constraints

These bind every task. A task that cannot keep one of them stops and reports; it does not work around it.

### 1.1 Data and network

1. Never read anything under the user's home `.runelite` directory. Never contact `sync.runescape.wiki`.
2. Never print, copy or commit real account data. Fixtures use invented account names ("Test Main", "Iron Tester") and the four synthetic banks of stage 2a (`early`, `mid`, `late`, `edge`). A Slayer task in a fixture is a task name of the game's own table with invented amounts.
3. No task of this plan makes a request to the wiki by itself. Everything uses the saved data of section 2. The one exception is the fetch of task 3: at most two requests, in the forms question Q1 of section 3.1 writes out, and only after the user has agreed in the chat. It uses the User-Agent `GearScape/2.0 (OSRS account helper; dev)`, sends single serial requests, never loops over items or pages, never crawls, and the task report names every request made. If a task believes it needs any other request, it stops and reports.
4. Tests run under plain Node with no network, no Electron and no real files outside temp directories. Fixtures live in `test/fixtures`. No test reads the saved-data folder.

### 1.2 Code base rules (enforced by `test/shell.test.js`, `test/renderer/page.test.js`, `test/renderer/views/index.test.js`, `test/preload.test.js`, `test/main/ipc.test.js`)

5. ES modules. Node built-ins are imported with the `node:` prefix.
6. Only `src/main/index.js` and `src/preload.js` import `electron`. Every other module gets what it needs as an argument.
7. `src/shared` imports nothing outside `src/shared`. JSON files under `src/shared/data` count as inside.
8. `src/main/ipc.js` is bundled into the sandboxed preload: it and everything it imports stay free of Node built-ins and of electron.
9. All network and file access happens in the main process. The renderer talks only to `window.gearscape`, and only `src/renderer/index.js` touches it.
10. Renderer modules import only renderer code, shared code, styles and `package.json`. No `fetch`, `localStorage`, `require(` or dynamic `import(`.
11. No inline event handlers. Markup names a handler in `data-action`, `data-input` or `data-enter`; the delegated listeners in `src/renderer/index.js` run it. Every action and input a view defines is used by its markup, and every name its markup uses is defined.
12. Every interpolated value goes through the `html` tag. `raw()` is for constants written in the source, never for data. Only `src/renderer/index.js` writes `innerHTML`. A task name, a master, a location and a boss name come from a file on the user's disk: they are data.
13. `render(data, state)` is pure: no clock, no global, no change to its arguments. Ages are measured against `state.now`.
14. Images load from `https://oldschool.runescape.wiki/images/` only. External links are `data-action="open-external"` buttons whose URL passes `isAllowedExternal`; no `<a href>`.
15. The production Content Security Policy is unchanged, in `src/index.html` and in `forge.config.js`. Task 14 adds one element to `src/index.html`; it adds no script, style or policy.
16. A stylesheet styles no class or id that neither the page nor the renderer uses, and uses no token that `app.css` does not define.
17. Unknown is never shown as zero, and never turned into yes or no. A missing Slayer section, a boss task whose boss is not named, a task name that matches nothing, a monster whose attributes are not known and an exemption whose diary is not synced are shown as such.
18. UI text is English.

### 1.3 Setup Advisor rules

19. Every sentence the Setup Advisor shows comes from the reason catalogue (§9) through `reasonSentence()`. No module composes a sentence. A new or changed sentence is made in one commit together with its catalogue test, the table of §9 in the amendment and section 5.3 of this plan. Labels of controls and headings ("Wiki's general Slayer setup", "Required for this task", "No current task") are UI text; the texts of §11.7 are written out in task 13.
20. Sentences say "not found in your synced bank". No string in `src/` contains "you do not own" or "you don't own".
21. Every `Reason` carries a provenance and is created with `reason(code, params)`.
22. Pure logic takes plain data in and returns plain data out: no `Map` or `Set` crosses IPC, no function reads the clock, and building the same thing twice gives the same result.
23. Curated tables are passed to pure functions as arguments. Only `src/main/index.js` imports `src/shared/data/index.js`; scripts read the JSON files with `readFileSync`.
24. One mechanism. A Slayer setup is a `SetupResult` built by `buildSetup()` from an `Activity` and a `SetupCall`, shown by `setupPanel()`. No second selection, no second panel, no Slayer-only reason where a catalogue reason of stage 2a says the same.

### 1.4 Process

25. Test first: write the named tests of a task, see them fail, then write the code.
26. One commit per task on the current branch. Message as given in the task, with a second `-m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. Never push. Never rewrite history. Never `--no-verify`.
27. Dev scripts live under `scripts/`, are `.mjs`, run under plain Node 22.7 or newer and take the saved-data root as `--saved <dir>`. The root is `E:\Koding\gearscape-saved-2a`, never the session scratch folder.
28. A number a test pins that is not stated in the amendment is worked out by hand from the fixture and written next to the assertion as a comment that shows the working. Figures this plan gives as "measured for this plan" were counted once on the saved data with the app's own parsers; a task that cannot reproduce one within the tolerance its test gives stops and reports, and does not bend the rule to the figure.
29. A task that changes a name or a shape of section 5 changes that section in the same commit and says so in its report. A report is brief: contract deviations a later task must know, and problems that are really open.

---

## 2. Saved data

`SAVED` is `E:\Koding\gearscape-saved-2a`, the stable copy stage 2a made and reads (2a plan section 2 lists what it holds). Stage 3a needs more, and that still lies in the scratch folder of the planning session, which is temporary:

`%LOCALAPPDATA%\Temp\claude\E--Koding-gearscape-electron--claude\eacf9e63-b97d-4a8b-8a86-6c6419c89d4a\scratchpad\review-opus2-b41c`

**Task 1 copies the files of the first table into the new folder `SAVED\stage-3a`** and extends `scripts/data/saved.mjs`, which stays the one module that knows the layout. Nothing else is copied: the scratch folder also holds work that this plan does not use.

| What | From (under the scratch folder) | To (under `SAVED`) | Bytes | Shape |
| --- | --- | --- | --- | --- |
| Wikitext of the 69 `Slayer task/` pages without a gear table | `data/stpages_0.json`, `data/stpages_1.json` | `stage-3a/data/` | 375,625 and 130,955 | MediaWiki answer, `query.pages[]: { pageid, ns, title, revisions: [{ timestamp, slots: { main: { content } } }] }`. No `revid`. |
| The list of the 85 `Slayer task/` pages | `data/slayertask_pages.json` | `stage-3a/data/` | 4,903 | `query.allpages[]: { pageid, ns, title }` |
| Template docs and the pages `Slayer equipment`, `Slayer task`, `Skilling equipment`, `Axe`, `Pickaxe` (15 pages) | `data/docs_0.json` | `stage-3a/data/` | 162,187 | As the first row, with `query.redirects`. `Slayer equipment` is 9,495 characters. |
| Lead sections of 50 pages: the monsters and items the required-items rows name | `data/leads_0.json` | `stage-3a/data/` | 132,156 | As the first row, with `query.redirects` (three: Crystal armour, Spitting wyvern, Warped terrorbird). Section 0 of each page only. No `timestamp`: these are the only pages saved without one. |
| RuneLite's Slayer plugin | `data/rl_SlayerPlugin.java` | `stage-3a/data/` | 21,975 | Java source. `rl_Task.java` and `rl_task_names.json` (the 152 names) are in `SAVED\review-opus2-b41c\data` already. |
| The exporter's 131 task names | `data/ade_slayer_task_names.properties` | `stage-3a/data/` | 2,028 | `id=Name` lines, comment lines start with `#`. `ade_SlayerBuilder.java` is in `SAVED\review-opus2-b41c\data` already. |
| The method of the measurements | `scripts/an_slayer.mjs`, `an_stpages.mjs`, `an_attr.mjs`, `an_join.mjs` | `stage-3a/scripts/` | 2,980; 3,753; 2,767; 2,519 | Measurement code. Read it for the method. Do not copy it. |

Two more files exist only if the user says yes to Q1 (section 3.1). Task 3 writes them and nothing in the repository depends on them being there:

| What | Path under `SAVED` | Shape |
| --- | --- | --- |
| Item pages of the weapons whose strength depends on the monster, of the Wilderness weapons and of the four Salve amulets, and the pages `Artio` and `Calvar'ion` (32 titles, one request) | `stage-3a/data/bane_0.json` | MediaWiki answer with `content`, `timestamp` and `revid` |
| `infobox_monster` with the field `attribute` (one request, about 0.68 MB) | `stage-3a/data/mon_attr.json` | `{ bucket: [...] }`, the rows of `mon_all.json` with `attribute: [string]` on 943 of them |

What the saved data does not hold, and what the plan does about it:

- **Monster attributes.** `mon_all.json` was fetched without `attribute`. The dry run and the fixtures therefore take attributes from the calculator's `tools_monsters.json` (the fallback of 2a decision D15): 423 of the 3,275 rows then have no known attributes, and 49 of the 118 categories have at least one such row (the category Bosses among them). By the rule of task 6 (every row of the category is known to carry the attribute) 14 categories then share one attribute: Ankou, Blue Dragons, Fossil Island Wyverns, Frost Dragons, Greater Demons, Icefiends, Lava Dragons, Lesser Demons, Metal Dragons, Red Dragons, Revenants, Skeletal Wyverns, Undead Druids and Waterfiends. §11.3 counted 34, over the rows the calculator knows; none of its six examples (Abyssal Demons, Bloodveld, Black Dragons, Kalphite, Kurask, Turoth) qualifies on the calculator's data, each for one or two rows without attributes (a "Bloodthirsty" or "(Echo)" version). In the app the bucket carries the field (verified by the probe of stage 2a), and a row without it is a monster without attributes. A figure of this plan that hangs on attributes says which of the two it was counted on, and the dry run prints which it used (task 11).
- **The leads of the dragons.** The saved leads hold no page of a chromatic, metal, lava or frost dragon. What this plan says about dragonfire was read on the saved task pages of Black, Blue, Red and Metal dragons and on the saved strategy pages of Frost, Green, Lava and Metal dragons (task 7, row 28).
- **Item pages of weapons.** None of the saved leads is an item page of a dragonbane, demonbane or kalphite weapon. Rows about them ship unvalidated until Q1 is answered (D12).

---

## 3. Decisions this plan makes where the amendment leaves room

Reviewers: these are deliberate. Each names the section it refines. Figures are measured for this plan on the saved data.

| # | Decision | Why |
| --- | --- | --- |
| D1 | A Slayer activity has the id `slayer:<lower-case wiki category>` (§4), for example `slayer:blue dragons`; the 118 categories of the saved data hold letters, digits and spaces only and the longest has 21 characters. A task name that matches nothing (T4) is the one activity `slayer:unknown`. The strategy page of a special monster that is no boss of the boss table is an activity of its own, `monster:<slug>`, with the slug rule of `bossKey()` over the monster's page title (`monster:demonic-gorilla`). | The id is an IPC argument and a key of `manual.variantChoice`; it must have a form that can be checked. §4 knows no kind for a monster's strategy page, and D2 needs one. |
| D2 | A boss or special monster of a category is a choice between activities, not a variant among the task's variants. The Slayer view offers "Wiki's general Slayer setup" (or the task page's setup in T1) and one entry per boss or special monster; choosing one shows that activity with its own variant strip. `manual.slayerVariant[<task key>]` holds `'generic'` or the id of the chosen activity (§17.3 says "variantId"); the variant inside an activity is `manual.variantChoice[activityId]`, as for every boss. | §11.3 says "each such monster is offered as an explicit choice" and §11.4 "the Slayer view then shows exactly what the Bosses view shows for that boss". One strip that mixes five general tables with the tables and loose inventories of four spider bosses (17 buttons for "Spiders") is neither. One store for the variant of a boss means the Bosses view and the Slayer view cannot disagree. |
| D3 | Bosses and special monsters are offered in every tier where the category has one, not in T2 alone: 39 categories, the 34 of T2 and 5 of T1 (Abyssal Demons, Aquanite, Fossil Island Wyverns, Gargoyles, Skeletons). The default is never one of them. | On an Abyssal demons task the Abyssal Sire counts; hiding it because the task page has tables of its own would be arbitrary. The default rule of §11.3 is unchanged. |
| D4 | The tiers are worked out from the data at hand, never from a list: T1 = the category's task page has a gear table; T2 = it has none and D3 finds at least one boss or special monster; T3 = neither. Measured over the 117 categories that are Slayer entries (D32): 16 T1, 34 T2 and 67 T3 (2 of them, Cave Horrors and Warped Creatures, with example loadouts on the task page). §11.3 counted 30 T2 names. Counted by the three joins of D5 there are 34 categories; among them are Dagannoth (the kings' rows), Fire Giants and Ice Giants (the Royal Titans' rows), TzHaar (TzTok-Jad and TzKal-Zuk) and Revenants (the page `Revenants/Strategies`), which a count by `<monster page>/Strategies` alone does not find. Of RuneLite's 116 names that are no boss task, 16 are T1, 34 T2 and 66 T3. | A list would go stale with the next boss. The rule is the amendment's. |
| D5 | A boss or special monster of a category is found by three joins, each exact: a boss of the catalogue whose own monster rows carry the category and that has an activity; a gear-table page `<monster page>/Strategies` of a monster of the category that no row of the boss table names (18 pages); and a gear-table page `<category>/Strategies`, compared without regard to case, that neither of the first two found (3 pages: `Metal dragons/Strategies`, `Fossil Island Wyverns/Strategies`, `Revenants/Strategies`). The other 19 `/Strategies` pages that belong to no boss (`Krystilia/Strategies`, `Nightmare Zone/Strategies`, `Demonic Brutus/Strategies` and others) are not offered in 3a. A special whose page is the wiki's own table for the task itself is marked `own`: the page `<category>/Strategies` that the third join finds, and the strategy page of a category's only monster page (D34). A monster page named like its category that is one of several (`Aviansie/Strategies`) is found by the second join and was not marked (task 6, "As built"); since the ruling on Q3 it is marked, with or without the final "s" of the category (section 12). | A join that needs a judgement needs a curated table; section 8 lists what is left out. |
| D6 | The loader of the new dataset fetches all 85 task pages, also the 16 that the gear-table dataset holds. | A loader sees no other dataset. It is two requests either way (85 titles at 50 per request); the answer grows from about 0.5 MB to about 0.75 MB. The engines read a T1 page's tables from `gear-tables`, where they are checked against the bucket. |
| D7 | The same task assigned twice in a row is a task change: the task key is equal and the amount left is higher than the last amount seen. (§11.8 compares the pair of names only.) | Within one assignment the amount only falls. Without the rule a second Abyssal demons task would bring nothing up when the state "no task" between the two was never seen, which is the normal case for the RuneLite config. |
| D8 | Nothing is compared before the first sync cycle of the session has read the files, and the first value seen after that, or after another account became active, is the baseline (§11.8 "the first value … is not a change"). `SyncState` gains `cycles`, the number of cycles of this session whose local part is done. | The account stored on disk can be a day old. Compared with what the first cycle reads, yesterday's task would raise a banner at every start. |
| D9 | The digest that keys the account cache of the engines (2a D31) reads of the skills the level of each skill and not its experience, and of the Slayer section what decides a setup: the state and the key of `currentTask()` (no section, no task, a boss task without its boss, or the key of the task), `master`, `location` and `autoKill`. `amount`, `initialAmount`, `points` and `streak` are no part of it. The setup context is built at once; the 71 rows of the boss list are built when the list is first asked for. | With the exporter read every five seconds, a kill changes the experience of several skills, the amount left and usually a stack of the inventory. Keyed as in stage 2a (the whole value of `skills`, which holds `xp`), every kill rebuilds the 71 rows and every setup (about 70 ms on the saved data) while the Slayer view is open. Now new experience and a new amount rebuild nothing; a changed inventory rebuilds the context and the one setup on screen (the owned pool reads the inventory), and the boss list only when the list is next asked for. Nothing the engines cache shows experience: the `xpGap` of `evaluateReq` is read by no row and no setup of stages 2a and 3a. Keyed on what `currentTask()` answers, a name left beside an amount of 0 is no task for the cache, as it is for the view. |
| D10 | The five-second check has a timer of its own next to the 20-second cycle. A tick does the exporter step alone, only while the last window detection found a RuneLite window and the exporter folder exists, and only while no cycle is in flight; a cycle that falls due while a tick runs starts when the tick has ended. An exporter file is read only when its size or modification time changed; a file that could not be read or parsed is not remembered as seen. | Base §5.3 asks for exactly this. A second timer leaves the cycle, its tests and the hiscores cadence as they are. A file the plugin is replacing at that moment must be tried again on the next tick. |
| D11 | On a variant with `source: 'wikiGeneric'` the wiki's listing does not answer a `targetAttribute` condition; the monsters of the task do. (§7.4 says "the item is listed by the wiki for this variant".) | The table of `Slayer training` is written for every task. Its "Magic (Barrage)" list names the Dragon hunter wand as an equal of the Ancient sceptre; on a Kalphite task that listing knows nothing. |
| D12 | The weapons whose strength hangs on the monster are rows of `item-conditions.json` (rows 9 and up, `targetAttribute`), each with `validated` and `evidence`. In a fill such a weapon competes only when every monster of the activity is known to have the attribute (as task headgear needs a known task); otherwise it is passed over, and listed under the slot with `SKIP_RULE` when its row is validated, in silence when it is not. An `EFFECT` sentence exists only on a validated row. The same holds for row 3 (Salve amulet) as a neck fill. | The user's ruling (task I.2), with §20.2: "no bane sentence ships until a row is validated against its item page". The condition table already carries rule, effect and source per row, and `fillCandidates` already reads it; a second table would repeat it. A fill is an estimate: where the monsters are not known (a raid has no monster rows) the weapon is not worn on a guess. |
| D13 | A row of the required-items table that offers two ways (row 28: a shield or a potion against dragonfire) is met without a shield only by a found member of `superAntifire`; the shield slot is then left to the normal walk. Otherwise a found shield of the row is locked like the item of a worn row, on every table (the exception D28 makes for other rows that are not `required` does not hold here), and a found member of `antifire` is listed with it, without a warning. A member of `antifire` with no shield of the row found is listed with `INV_NEEDS_SHIELD`. With nothing found the row gives one `MISSING_REQUIRED` that names both ways. | A member of `antifire` protects in full only together with a shield (§10.4), which is what `INV_NEEDS_SHIELD` says. As first written the row counted as met by any potion: the mid bank on a Blue dragons task then wore a Dragon defender under the line "Extended antifire gives full dragonfire protection only together with an anti-dragon shield or dragonfire shield", with its Anti-dragon shield left in the bank. A locked shield passes over two-handed weapons; that is what the game asks of an account without a super antifire, and an account that holds one keeps every weapon. The wiki's own tables rank a defender above the dragonfire shields on the footing of a super antifire (`Metal dragons/Strategies` writes "Requires (extended) super antifire potions" under its two defenders), so the lock holds on them too: with the mid bank Vorkath's "Melee" table now wears the Anti-dragon shield where stage 2a wore the Dragon defender. |
| D14 | The inventory requirements of a setup are one list, `SetupResult.required`, shown once above the inventories, for every row that applies, also where a wiki inventory packs the item. (§10.3 adds lines only for rows "the wiki inventory does not already contain".) | A variant can have several inventories behind tabs. A required line that disappears when another tab is opened, or an auto-finish statement that is lost because the wiki packs the hammer, would be worse than saying it twice. |
| D15 | The generic checklist (§10.5) is built for a variant that has no wiki inventory of its own while no other inventory of the page is shown below it (2a R4). Its lines use two new sentences, `INV_CLASS_FOUND` and `INV_CLASS_NONE`, not `INV_PLACEHOLDER` and `INV_PLACEHOLDER_NONE`. The boss list gets no supply caution from it. | The placeholder sentences begin "The wiki says", under a heading that reads "GearScape's default list. It is not from the wiki." Zulrah's variants have no inventory of their own and five wiki inventories below; a default list next to them would be noise. `SUPPLY_MISSING` speaks of "the wiki's inventory". Q2. |
| D16 | A row of the required-items table that cannot be judged yet (limited to named monsters while none is picked; limited to a place while the location is not known to be it) gives the note `REQUIRED_NOTE` in its conditional form and no blocker. In Recommended mode a row that applies and is found gives `REQUIRED_NOTE` in its plain form, because no slot there carries `REQUIRED`; so does, in bank mode, a row that leaves its slot to the wiki's order (D28) when the wiki's pick is no item of the row. An inventory row gives no note of its own: its line carries the sentence. | §11.5 asks for "a conditional line" and names no sentence. Recommended picks nothing, yet a player on a Banshees task must still read that Earmuffs are needed. Q2. |
| D17 | An exemption of a row (`exempt`, the elite Kourend & Kebos Diary) removes the row only when it is met. Unmet or not known, the row applies, and `MISSING_REQUIRED` then ends "Not needed with {unless}." | Unknown is not yes. The sentence tells an account whose diaries are not synced why the line may not concern it. Q2. |
| D18 | The monster the user picks from the list (§11.3) is view state: it is sent with `setup.get`, belongs to the account and the task it was picked for, and is gone when the app closes. | §17.3 gives it no field. It only decides which rows of the required-items table apply and which wiki link is shown. |
| D19 | Where the default variant leads because of §11.6 (a Wilderness table for Krystilia, a table named after the location) and not because it fits the bank best, the setup carries no `VARIANT_DEFAULT`. | "Shown first because it fits your synced bank best" would be false (2a D22). |
| D20 | A boss task whose name several rows of the boss table carry (Dagannoth Kings on three rows; Venenatis on Venenatis and Spindel) opens the row whose name is the task's, else the first row in table order, and offers the others as choices (D2). Bosses that share one strategy page are one choice, here and among the specials of a category: the first of them in table order stands for the page, under the boss-task name they share ("Dagannoth Kings (boss): wiki setup"). | The game counts each of them. Hiscores order would open Spindel for a Venenatis task. Dagannoth Prime, Rex and Supreme all open `Dagannoth Kings/Strategies`: three buttons for one page would be a choice between nothing. |
| D21 | A name that is no item is shown without its `#anchor` ("Warm clothing", not "Warm clothing#Cape slot"). §6.5 is changed with it. | The user's ruling (task I.3). The anchor is the wiki's link target, not a name. |
| D22 | The words that mark a table as special-purpose gain `totems`, `phase`, `ranged switches` and `stat draining`: the labels of the saved data that name one phase or one part of a fight. They mark 15 more of the 477 tables (11 whole tables on four pages: The Nightmare 1, Abyssal Sire 8, Grotesque Guardians 1, Corporeal Beast 1). `switches` alone is not a word of the list. | The user's ruling (task I.1). "Max Mage (0 switches)" of the Kalphite Queen is a whole setup. At the Abyssal Sire every table is for one phase, so nothing is reordered there; the badge is true of each. |
| D23 | The Dashboard asks the three calls that exist (`account.get`, `slayer.get`, `bosses.list`) and has no call of its own. A "Setup" button of a ready boss opens that boss in the Bosses view through `navigate('bosses', { open: key })` (as built with the account of the list as well: `openBossPatch(accountId, key)`, 5.9); `navigate` gains the second argument. | No new view model, no second path to the same rows. |
| D24 | The banner is never drawn while the Slayer view is on screen, and opening the Slayer view removes it. The Slayer view itself shows `SLAYER_LAG` whenever the task came from the RuneLite config. | §16.8. The view shows the new task itself; the sentence about the delay must not be lost with the banner. |
| D25 | `slayer-tasks` is one more list dataset of the engines (11 datasets in all). Without a copy of it a category's task page is looked for among the gear-table pages alone: T1 is still found (for 14 of the 16; the pages of Kurask and Dark Beasts are joined by their infobox, whose text only this dataset holds), example loadouts and the task's own wiki link are not. | §3.2 "Failure": tiers fall back as if the task had no task page. |
| D26 | Line 5 of §10.5 (an antifire potion for every task whose monsters all carry the attribute `dragon`) is not built. Protection from dragonfire is asked for by row 28 of the required-items table alone, for the six categories §11.5 names and for Frost Dragons (D33). | Wyverns, wyrms, drakes and hydras carry the attribute too. The saved leads of Skeletal Wyvern and Spitting Wyvern name five shields against the icy breath and no potion (row 27 asks for one of them); a default list that told the player to bring an antifire potion there would state what no data backs. |
| D27 | A required-items line of a row that is not `required` carries `REQUIRED_NOTE` ("Recommended against …"), not `INV_REQUIRED`. | `INV_REQUIRED` reads "Needed for {against}." The rope of the Lumbridge Swamp Caves and a potion against dragonfire are recommended. |
| D28 | Where a row locks. A `required` row locks its slot on every table. A row of another strength locks on a general table (`source: 'wikiGeneric'`), and on a table of the wiki's own (`source: 'wiki'`) whose list for the slot names no item of the row. Where the wiki's own list names an item of the row, the wiki's order decides the slot: the normal walk runs, and when its pick is no item of the row while one is found, the setup carries the plain `REQUIRED_NOTE`. The set row follows the same rule over all worn lists of the table. (§8.3 step 3 locks every row with something found.) | `Lizardman shaman/Strategies` lists the Slayer helmet (i) above the Shayzien helm (5), and `Shellbane gryphon/Strategies` the Infernal cape above the Tortugan shield, with a note on when to swap. A table written for the monster has ranked the protection itself, and a row the app calls "recommended" must not overrule it. A general table is written for every task and knows nothing of this one (as D11): there the row decides. The row with two ways is the one exception and locks on every table (D13). |
| D29 | "Found", for an entry of the required-items table: a copy that is held whole, is not marked "I can't use this" and is of the version the entry names (a Bug lantern counts only lit); for an entry with `when`, only for an account that is known to meet it. An uncharged or degraded copy counts and carries its warning, as on any pick. An item a row locks in is worn whatever condition the wiki's list or the condition table puts on it (the task rule of a Slayer helmet, the set rule of one Shayzien piece); it gives an `EFFECT` only where that condition is met. Where something of the row is held and nothing of it can be used, `MISSING_REQUIRED` ends "None that can be used was found in your synced bank." | Step 3 of §8.3 says "found" and no more. Without a rule one engineer locks a broken copy and another reports it missing with "None was found", which is false of a copy the bank holds. A condition on a locked item would let `requiredFor()` call an item found that the walk then refuses. Marking a locked item "I can't use this" moves the lock to the next found entry of the row, or reports the row as missing. Q2. |
| D30 | One reporting point. `requiredFor()` is the only place a `MISSING_REQUIRED` or a `REQUIRED_NOTE` is made: one reason per row, whatever its ways are. The selection, `buildSetup()`, `summariseVariants()`, the required lines, the readiness and `checkSetup` read them from there; none makes one of its own. `buildSetup()` only decides, by the table of task 8, whether a row's note is shown. | A row with two ways was reported once by the slot walk and once by the inventory lines, and its `anyOf` was written nowhere. |
| D31 | `bossName` is read only when the task is "Boss" or "Bosses", or is empty. Beside any other task it is ignored: in `currentTask()`, in `bossOnTask()` and in the task key of the watcher. (§11.2 step 2 routed to the boss whenever `bossName` was set.) | The exporter writes the boss whenever the varbit `SLAYER_TARGET_BOSSID` is above 0, whatever the task id is (`ade_SlayerBuilder.java`, `buildCurrentTask`). RuneLite's own plugin reads that varbit only for the task id 98, which the exporter's table names "Boss". Whether the game clears the varbit after a boss task is verified nowhere in the saved data. If it does not, every later task would open the old boss, which is the automatic choice §11.3 forbids, and the watcher's key would stay the boss, so that no new task were seen. The rule loses nothing for either source: the exporter's boss task is "Boss" with the boss beside it, RuneLite's is the boss's own name. |
| D32 | The category "Bosses" is no Slayer entry: `entry('Bosses')` is `null`, and the catalogue has 117 entries. | It is one of the 118 values of the monster data (174 rows on 83 pages), but no task leads to it: the task "Boss" is a boss task, or a boss task without its boss. As an entry it would be a T3 setup that nothing can reach. |
| D33 | Frost Dragons belong to the dragonfire row (28) of the required-items table, not to the wyvern row (27). (§11.5 lists them with the wyverns.) | The saved page `Frost dragon/Strategies` says "Unlike wyverns, their icy dragonbreath is fully negated by normal means of dragonfire protection", and each of its three shield lists names the Anti-dragon shield, beside the Dragonfire shield, the Dragonfire ward and the Ancient wyvern shield. No lead of the Frost dragon is saved; in row 27 the Anti-dragon shield the wiki lists would not count, and an Elemental shield would. |
| D34 | A general table carries no `VARIANT_GENERIC` on a task whose entry has a special marked `own` (D5): Frost Dragons, Lava Dragons, Skeletal Wyverns and Venators (one monster page, with a strategy page of its own), Metal Dragons and Revenants (a page named after the category). The general setup opened first until the ruling on Q3; since then the task opens on that table, and Aviansie, Green Dragons and Smoke Devils carry the mark too (section 12). | "The wiki has no gear table for {task}." is false there, directly above the button that opens that table (2a D34: no sentence where none is true). |
| D35 | `slayer:unknown`, shown for the account's current task, is built on task: the account is on that task, whatever it is called. A task that is no boss task, read while the `monsters` dataset has no copy, is not T4: the view shows the task with the notice for missing wiki data, no tier and no setup, and logs nothing. | The Slayer helmet would otherwise be passed over on a T4 task's own setup with "only works on a matching Slayer task. Your task is X". Without the monster data the app cannot tell a category from an unknown name; "GearScape has no data for the task" and a log line for the alias table would blame the name for a download that is missing. |
| D36 | The dry run over every task name is a task of its own, straight after the engines (task 11) and before the watcher and the views. The last task keeps the smoke run and the documents. | In stage 2a the dry run was built in the last task and produced ten findings after the stage was built. Built inside task 10 it would make that task by far the largest of the plan. |
| D37 | A seeded smoke run drives two task changes through the real wiring. The renderer asks the main process, over a channel that is registered only in a seeded smoke run, to store a new task as the exporter would hand it over; the run fails unless the Slayer view comes up, and for the second change, with `slayerAutoOpen` off, unless the banner does while the view stays. | The watcher, `bannerAfter()` and the event name each have unit tests. Nothing else proves that `src/main/index.js` observes a store change and that `src/renderer/index.js` subscribes, draws and navigates: both import what no unit test can load. |

### 3.1 Questions for the user

Each has a default that is safe without an answer; the task named builds the default and its report repeats the question.

| # | Question | Default built until answered | Task |
| --- | --- | --- | --- |
| Q1 | May task 3 send two requests to `oldschool.runescape.wiki`? (1) The page request of §3.1 with content (`action=query`, `prop=revisions`, `rvprop` content, timestamp and ids, `redirects=1`) for these 32 titles: Dragon hunter lance, Dragon hunter crossbow, Dragon hunter wand, Arclight, Emberlight, Darklight, Silverlight, Scorching bow, Purging staff, Keris, Keris partisan, Keris partisan of breaching, Keris partisan of corruption, Keris partisan of the sun, Keris partisan of amascut, Bone mace, Bone shortbow, Bone staff, Barronite mace, Gadderhammer, Craw's bow, Webweaver bow, Viggora's chainmace, Ursine chainmace, Thammaron's sceptre, Accursed sceptre, Salve amulet, Salve amulet (e), Salve amulet(i), Salve amulet(ei), Artio, Calvar'ion. (2) The `infobox_monster` bucket request of §3.5 with `attribute` (verified in stage 2a, not saved then). | No request. Rows 8 to 14 of the condition table stay `validated: false`: such a weapon is passed over in fills without a sentence and has no effect sentence. Row 3 (Salve amulet) keeps what was read on 2026-10-13 (§7.1) and is checked against no saved page. Artio and Calvar'ion keep no boss-task name. The dry run counts attributes from the calculator's file and says so. | 3, 4, 11 |
| Q2 | These sentences are new or changed (section 5.3): `REQUIRED_NOTE` (new, with a form for one item and one for several); `INV_CLASS_FOUND` and `INV_CLASS_NONE` (new); three additions to `MISSING_REQUIRED` (the form for one item, the ending "Not needed with {unless}.", and the ending "None that can be used was found in your synced bank."); the form of `SLAYER_TASK_CHANGED` without an amount; and the forms of `ON_TASK` and `ON_TASK_UNKNOWN` for Recommended mode. Are the wordings acceptable? | The wordings of 5.3. | 2, 8, 9, 12 |
| Q3 | In six categories the special on offer is the wiki's own gear table for the task. In Frost Dragons, Lava Dragons, Skeletal Wyverns and Venators the one monster page of the category has a strategy page of its own; Metal Dragons and Revenants have a page named after the category. Should such a task open on that page instead of the general setup? | The amendment as written (§11.3, "never made automatically"): the general setup opens, with the page one click away, and without the sentence that the wiki has no gear table for the task (D34). **Ruled on 2026-10-14 (section 12):** such a task opens on the wiki's own table; Aviansie, Green Dragons and Smoke Devils are such categories too. | 6, 9 |

---

## 4. File Structure

`C` = create, `M` = modify. One line per file. The number is the task.

### 4.1 `src/shared` — pure logic

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/shared/slayer/taskName.js` | The task as the account holds it (`currentTask`), its key, and what it is: a boss task, a wiki category, a boss task without its boss, an unknown name, or a name that cannot be judged without the monster data (`resolveTask`). | 4 |
| C | `src/shared/slayer/change.js` | What two moments of the task say about a change (`taskMoment`, `taskChange`). | 12 |
| C | `src/shared/slayer/catalogue.js` | Per wiki category: task page, tier, activity, the bosses and special monsters that can be chosen (and which of them is the task's own table), monsters, the attribute all of them share (`createSlayerCatalogue`). | 6 |
| C | `src/shared/setup/required.js` | The required-items table as ids (`buildRequiredIndex`, `entryIds`; created in task 7, whose validator and tests read a row through them) and the rows that apply to one call, each with what was found and the one reason it gives (`requiredFor`, `againstOf`). | 7, 8 |
| M | `src/shared/setup/reasons.js` | `ON_TASK` forms (2); `REQUIRED_NOTE`, the forms and endings of `MISSING_REQUIRED` (8); `INV_CLASS_FOUND`, `INV_CLASS_NONE` (9); `SLAYER_TASK_CHANGED` form (12). | 2, 8, 9, 12 |
| M | `src/shared/setup/conditions.js` | `targetAttribute` on a generic variant (D11); `validated` on the rows of the index. | 3 |
| M | `src/shared/setup/select.js` | Fills pass over a weapon whose attribute is not met (3). Step 3 of §8.3: locked slots (worn rows, the set row, the shield of the row with two ways), weapon rows, `SKIP_TWO_HANDED` (8). One held copy is carried once where the special-attack list names its item twice (10). | 3, 8, 10 |
| M | `src/shared/setup/activity.js` | `Activity.categories`; page role `taskPage`; kinds `slayerTask` and `monster` (6). `hasWord()` is exported: `buildSetup.js` reads the labels of a variant with it (9). | 6, 9 |
| M | `src/shared/setup/context.js` | `SetupContext.requiredIndex`. | 8 |
| M | `src/shared/setup/coverage.js` | `orderVariants`: a generic Wilderness table off a Wilderness task, the forced and the preferred table (§11.6). | 9 |
| M | `src/shared/setup/inventory.js` | `requiredLines()`, `genericChecklist()`, and the checks of both (`checkRequiredLines()`, `checkChecklist()`). | 9 |
| M | `src/shared/setup/buildSetup.js` | Recommended wording of the task note (2); blockers, `REQUIRED_NOTE`, `VariantSummary.missingRequired`, `checkSetup` rules 12 to 14, 17 and 18 (8); the Slayer notes, `required`, `checklist`, `VariantSummary.source`, rules 15, 16 and 19 (9). | 2, 8, 9 |
| M | `src/shared/items/wikiIndex.js` | A name that is no item loses its `#anchor` (D21). | 2 |
| M | `src/shared/bosses/bossPage.js` | A combat level is dropped only for the footnote that waives it. | 2 |
| M | `src/shared/bosses/onTask.js` | `bossOnTask` through the task model: aliases, shared boss-task names; a boss name counts only beside the task "Boss" (D31). | 4 |
| M | `src/shared/bosses/catalogue.js` | A boss activity carries `categories` and its boss-task name. | 6 |
| M | `src/shared/bosses/readiness.js` | `MISSING_REQUIRED` among the cautions. | 8 |
| C | `src/shared/data/slayer-task-aliases.json` | §11.2: task name to category, category to task page. | 4 |
| C | `src/shared/data/slayer-required-items.json` | §11.5. | 7 |
| M | `src/shared/data/item-conditions.json` | Rows 9 to 14, and `validated` and `evidence` on every row. | 3 |
| M | `src/shared/data/variant-rules.json` | Four more special-purpose words (D22). | 2 |
| M | `src/shared/data/boss-keys.json` | `slayerTaskName` of Spindel (and of Artio and Calvar'ion when Q1 confirms them). | 4 |
| M | `src/shared/data/index.js` | `tables.slayerTaskAliases`, `tables.slayerRequiredItems`. | 4, 7 |
| M | `src/shared/data/validate.js` | `validateItemConditions` (evidence), `validateSlayerAliases`, `validateSlayerRequired`; `validateBossKeys` accepts a boss-task name on a row whose page states it. | 3, 4, 7, 8 |

### 4.2 `src/main`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/main/wiki/slayerTasks.js` | Loader of `slayer-tasks`. | 5 |
| M | `src/main/wiki/api.js` | `allPagesUrl`, `fetchAllPages`. | 5 |
| M | `src/main/wiki/index.js` | The definition `slayer-tasks`. | 5 |
| M | `src/main/engines.js` | `slayer()`, setups of Slayer and monster activities, `chooseSlayerSetup()`, the digest of D9, rows on demand, one call per boss for its row and its setup, `BossRow.onTask`, `selfCheck` over the current task. | 10 |
| M | `src/main/ipc.js` | The account id in `accountSetManual` and `setupChoose` (2). Channels `slayerGet`, `slayerChoose`; the wider `setupGet` (10). The event `slayer-task-changed` (12). | 2, 10, 12 |
| M | `src/preload.js` | The same three steps; `smokeStep` (15). | 2, 10, 12, 15 |
| C | `src/main/slayerWatch.js` | Change detection for the active account; sends `slayer-task-changed`. | 12 |
| M | `src/main/sync/index.js` | `SyncState.cycles`; the five-second exporter check (D10). | 12 |
| M | `src/main/sync/exporter.js` | Reads a file only when it changed. | 12 |
| M | `src/main/index.js` | Hands the two new tables to the engines (10); wires the watcher (12); answers the two smoke steps of a seeded run (15). | 10, 12, 15 |
| M | `src/main/smoke.js` | `seededRunProblems` also asks for the Slayer view and its setup; the step channel and the task each step stores (D37). | 15 |

### 4.3 `src/renderer`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/renderer/views/slayer.js` | The Slayer view. | 13 |
| C | `src/renderer/views/dashboard.js` | The Dashboard. | 14 |
| C | `src/renderer/components/taskCard.js` | The current task as a card, for both views. | 13 |
| M | `src/renderer/components/setupPanel.js` | Badge "wiki general"; the block "Required for this task"; the checklist as a list; the on-task switch for a boss only. | 13 |
| M | `src/renderer/views/bosses.js` | The account id with a stored choice (2); the badge "On task" and `navigate` with an open boss (14). | 2, 14 |
| M | `src/renderer/views/settings.js` | The account id with `clear-unusable` (2); the card "Slayer" (14). | 2, 14 |
| M | `src/renderer/views/index.js` | Dashboard first; Slayer after Bosses. | 13, 14 |
| M | `src/renderer/frame.js` | `taskBanner()`. | 14 |
| M | `src/renderer/index.js` | The banner element, the event, `navigate(id, patch)`, two global actions (14); the two task changes of a seeded smoke run (15). | 14, 15 |
| M | `src/renderer/datasetLabels.js` | The label of `slayer-tasks`. | 5 |
| M | `src/index.html` | `<div id="banner"></div>` between the top bar and the content. | 14 |
| C | `src/renderer/styles/slayer.css`, `src/renderer/styles/dashboard.css` | Styles of the two views and the task card. | 13, 14 |
| M | `src/renderer/styles/setup.css`, `src/renderer/styles/app.css` | The checklist and the required lines; the banner. | 13, 14 |

### 4.4 `scripts`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| M | `scripts/data/saved.mjs` | The files of `SAVED\stage-3a`. | 1 |
| M | `scripts/fixtures/cut-setup-fixtures.mjs`, `scripts/fixtures/setup-extra-names.json` | Five more gear pages, the monsters of 21 categories, the equipment names the curated rows are written in. | 1 |
| C | `scripts/fixtures/cut-slayer-fixtures.mjs` | Cuts `test/fixtures/slayer/`. | 1 |
| C | `scripts/data/fetch-3a.mjs` | The two requests of Q1. Sends nothing without `--yes`. | 3 |
| M | `scripts/data/validate-curated.mjs` | Evidence of the condition rows against the saved item pages. | 3 |
| C | `scripts/data/validate-slayer.mjs` | The alias table against the 152 and the 131 names; the tiers and the six categories of Q3; the required-items table against `Slayer equipment` and the saved leads. | 4, 6, 7 |
| M | `scripts/data/seed-cache.mjs` | Answers the requests of `slayer-tasks` from the saved data. | 5 |
| M | `scripts/smoke-profile.mjs` | The seeded account is on a Blue dragons task; the five Slayer gear pages are part of the profile. | 15 |
| M | `scripts/dry-run.mjs` | The size of the new dataset (5); the Slayer pass over every task name (11). | 5, 11 |
| C | `scripts/dry-run-required.mjs` | The dry run's own check of the required items, for both passes. As built it is a module of its own, whose three functions `scripts/dry-run.mjs` exports as well. | 11 |

### 4.5 `test`

| | File | Covers | Task |
| --- | --- | --- | --- |
| C | `test/fixtures/slayer/*` | Task list, task pages, categories, task names, `Slayer equipment`, leads, calculator monsters, README. | 1 |
| M | `test/fixtures/setup/*` | Five more golden pages and what they name. | 1 |
| M | `test/shared/setup/data.js` | Loaders and memoised builders for the Slayer fixtures (`slayerPageEntry`, `slayerParsedPage` from task 3); `tables()` holds `slayerTaskAliases` from task 4 and `slayerRequiredItems` from task 7. | 1, 3, 4, 6, 7 |
| C | `test/shared/slayer/taskName.test.js`, `change.test.js`, `catalogue.test.js`, `test/shared/setup/required.test.js`, `test/shared/setup/slayerSetup.test.js`, `test/shared/data/slayerTables.test.js` | One file per new shared module (`required.test.js` exists from task 7 on, with the tests of `buildRequiredIndex` and `entryIds`); `slayerSetup.test.js` holds the setups of whole tasks. | 4, 6, 7, 8, 9, 12 |
| C | `test/main/wiki/slayerTasks.test.js`, `test/main/slayerWatch.test.js` | The loader with the fake wiki; the watcher. | 5, 12 |
| C | `test/renderer/views/slayer.test.js`, `dashboard.test.js`, `test/renderer/components/taskCard.test.js` | The two views and the card. | 13, 14 |
| C | `test/scripts/validateSlayer.test.js`, `test/scripts/fetch3a.test.js` | The two scripts. | 3, 4, 7 |
| M | Existing tests of every modified file; `test/renderer/views/samples.js`, `test/renderer/views/index.test.js`, `test/preload.test.js`, `test/main/ipc.test.js`, `test/main/engines.test.js`, `test/main/sync/index.test.js`, `test/scripts/dryRunReport.test.js`, `test/scripts/smokeProfile.test.js`, `test/main/smoke.test.js` | Updated contracts. | all |

---

## 5. Interface Contract

Only what is new or changed. Everything else is section 5 of the 2a plan as its section 11 left it. Types are plain JSON unless a line says `Map`; `int` is a whole number, `ms` epoch milliseconds.

### 5.1 Account, settings, view state

```js
// manual.slayerVariant  { [taskKey]: 'generic' | activityId }      (D2; 2a 5.1 said "variantId")
//   taskKey: the lower-case wiki category of a category task ('blue dragons'; an alias leads to the
//   category, so 'bronze dragons' is stored under 'metal dragons'), the key of the boss-task name
//   for a boss task ('venenatis'). 'generic' is the task's own activity. The limits of 2a 5.1 hold.
// settings.slayerAutoOpen   read from task 12 on; set from the Settings view from task 14 on.
// SyncState (what sync.state() and 'sync-status' carry) gains
//   cycles: int     cycles of this session whose local part (steps 1 to 5) is done; 0 until the first
```

### 5.2 Curated tables

```js
// slayer-task-aliases.json   (§11.2)
// { generatedAt,
//   categories: [{ task: string,        lower case, single spaces, as taskKey() gives it
//                  category: string,    the wiki category as the monster data spells it
//                  basis: 'spelling' | 'monsterCategory', source }],
//   pages: [{ category: string, page: string ('Slayer task/Suqah'), source }] }
// 15 category rows and 8 page rows, as §11.2 lists them. A task that equals a category without regard
// to case has no row: it needs none, and a row is read before the categories, so it would overrule one.

// slayer-required-items.json   (§11.5)
// { generatedAt, rows: [ RequiredRow ] }
// RequiredRow {
//   id: int,
//   categories: [string],        wiki categories the row applies to, as the monster data spells them
//   monsters: [string]|null,     monster page titles the row is limited to; null = every monster
//   bossTasks: [string],         boss-task names (boss-keys.json slayerTaskName) it also applies to
//   place: string|null,          the row applies only there ('Karuulm Slayer Dungeon'); null = everywhere
//   against: string|null,        what the sentences name, where the row has a wording of its own (rows 13, 14
//                                and 28); null: the monster or the category the row was matched by
//                                (againstOf, 5.7)
//   strength: 'required' | 'strong' | 'recommended',
//   ways: [Way],                 one way; or two, a shield way and an inventory way, of which either can
//                                meet the row (D13)
//   exempt: Req|null,            the row does not apply to an account that is known to meet it (D17)
//   autoKill: 'desertLizards' | 'gargoyles' | 'rockslugs' | 'zygomites' | null,
//   source,                      wiki URL or a list of them
//   checked: 'slayerEquipment' | 'lead' | 'unverified' }
// Way { kind: 'head'|'neck'|'cape'|'shield'|'hands'|'feet', anyOf: [Entry] }   worn
//     { kind: 'set', set: setId }                                           every piece of a set of item-conditions.json
//     { kind: 'weapon', anyOf: [Entry] }                                    for every combat class
//     { kind: 'weapon', byClass: { melee?: [Entry], magic?: [Entry],
//                                  ranged?: { categories: [string], ammo: [Entry] } } }
//     { kind: 'inventory', anyOf: [Entry] }
// Entry { item: string, version?: string, when?: Req, except?: [string] }
//         item: for a worn way and a weapon the name of an equipment.json row, spelled as that file spells
//           it ('Boots of Brimstone', 'Staff of the Dead'); for an inventory way an item name, else an
//           item page.
//         version: worn and weapon only: the one version of that name that counts ('Bug lantern', 'Lit').
//         when: the entry counts only for an account that is known to meet it (Sourhogs).
//         except: inventory only, on an item page: item names of that page that do not count
//           ('Fungicide spray' without 'Fungicide spray 0', the empty sprayer).
//       { cls: classId }                 inventory only: any member of a class of consumable-classes.json
//       { text: string, find: string }   inventory only: a reminder ('a light source'). The app makes no
//                                        found claim for it. find: the words the validation script looks
//                                        for on the wiki ('light source').
// A reminder stands alone: one way, one entry, strength 'required', no monsters, no place. It is never a
// parameter of a sentence (5.3).
// `anyOf` is in the order the app prefers. An entry is named in a sentence by its `item` as the table
// writes it, with its version in brackets where it has one ('Bug lantern (Lit)'); a class by its `text`.

// item-conditions.json — every row gains
//   validated: boolean          false: the rule was not read on the item's page. Such a row still passes
//                               an item over; it gives no SKIP_RULE and no EFFECT.
//   evidence?: [{ page, quote }]   for a row with a targetAttribute or location condition: per item
//                               page a sentence of that page, as plain text, that states the rule.
//                               `page` is the item's name. As built the eight rows of that kind (3, 8
//                               and 9 to 14) carry the field, each with [] until the pages are saved.
// effect gains the key `any`: the sentence for every combat class. It stands alone: a row has `any`,
// or one or both of `melee` and `rangedMagicImbued`.
// Rows 1 to 7 are validated: true (read on 2026-10-13, §7.1). Row 8 and the new rows 9 to 14 are
// validated: false until task 3 holds their pages (Q1). Row 3 (Salve amulet) is validated and has a
// targetAttribute condition: once item pages are saved the validator asks it for evidence like any such
// row, which is why the four Salve pages are part of the request of Q1.
// As built after Q1 (section 11): every row is validated; rows 3 and 8 to 14 quote each item page;
// rows 8 to 14 carry effect.any; row 10 lost the Purging staff; row 12's rule is "A rat bone weapon can
// only be used against rats."
// Rows 9 to 14 are withAliases: false, but row 9: the alias file sends the two ornamented Dragon hunter
// crossbows (25916, 25918) to the crossbow, and the validator insists on withAliases there.
//   9  Dragon hunter lance, Dragon hunter crossbow, Dragon hunter wand          targetAttribute dragon
//   10 Arclight, Emberlight, Darklight, Silverlight, Scorching bow                  targetAttribute demon
//   11 Keris, Keris partisan, Keris partisan of breaching, … of corruption, … of the sun, … of amascut   kalphite
//   12 Bone mace, Bone shortbow, Bone staff                                     targetAttribute rat
//   13 Barronite mace                                                           targetAttribute golem
//   14 Gadderhammer                                                             targetAttribute shade

// slayer-combat-classes.json (section 11, finding 1)
// { generatedAt, rows: [{ category, classes: ['melee'|'ranged'|'magic'] (one or two, each once),
//                         except: string|null, page: 'Slayer task/…', quote: string, source }] }
// Aviansie and Cave Kraken, each ranged and magic. validateSlayerCombatClasses(table, { categories,
// complete }) of validate.js checks the shape and the category (messages 'row N: …');
// combatClassProblems(table, pages) of validate-slayer.mjs holds each quote against its page.
// tables (data/index.js) gains slayerCombatClasses; readSlayerTables() reads it too.

// variant-rules.json — specialWords gains 'totems', 'phase', 'ranged switches', 'stat draining' (D22).
// boss-keys.json — slayerTaskName may stand on a row whose own name is not the task's (Spindel: 'Venenatis').
```

```js
// src/shared/data/index.js
export const tables   // gains slayerTaskAliases, slayerRequiredItems

// src/shared/data/validate.js — each returns [string] problems
export function validateSlayerAliases(table, { categories = null, taskPageTitles = null, taskNames = null, bossTaskNames = [], complete = false } = {})
// categories: the cleaned categories of the monster data. taskPageTitles: the titles of the task pages.
// taskNames: every task name that must resolve (the 152 and the 131). Reports: a task that is not in
// taskKey() form or stands twice; a task that is a category already; a category or a page the data does
// not have (with complete; skipped for a list that is null); with taskNames, every name that is neither a
// boss-task name, nor "boss", nor a category, nor a row.
// As built it also reports, whatever `complete` is: a task that is a boss task ("boss", "bosses" or one of
// bossTaskNames; the resolver would never read the row); the category "Bosses" on either kind of row
// (D32); a category the data has under another spelling; a page that is not under "Slayer task/" or is
// named like its category (found without a row); a category with two page rows; a basis that is neither
// 'spelling' nor 'monsterCategory'; a source that is no wiki page; a row that lacks its two names; a
// missing date or list. A task name is reported once, under its first spelling, and none is judged while
// `categories` is null. Messages begin `task "<task>": `, `page of "<category>": `, `category row at
// position N: `, `page row at position N: ` or `the task name "<name>" `.

// scripts/data/validate-slayer.mjs (task 4; tasks 6 and 7 add to it)
export function readSlayerTables(dir)   // → { slayerTaskAliases, bossKeys, slayerRequiredItems } (the last from task 7), read from their files
export function slayerData(saved)       // loadSaved() → { categories, taskPageTitles, taskNames: { runelite, exporter } }
export function nameReport(tables, { categories, taskNames })
// → { lines: [string], counts: [string] }, through resolveTask() with the tables. lines: one per name that
// is reached through a row or resolves to nothing, in the order the lists first hold it:
// 'Kalphites → Kalphite   (spelling; RuneLite, exporter)' / 'Frost wyrms → nothing: it needs a row   (RuneLite)'.
// counts: '152 RuneLite names: 36 boss tasks, 111 categories, 5 aliases' and '131 exporter names: 3 boss
// tasks, 1 Boss, 112 categories, 15 aliases'; "N Boss" and "N unknown" stand only where N is above 0.
export function slayerProblems(tables, { categories, taskPageTitles, taskNames }, { complete = true } = {})
// → [string], each problem of the alias table with its file ('slayer-task-aliases.json: …'). main() prints
// the lines, the counts, the problems and "N problems", and exits with 1 on a problem.
// The second half (task 7): the table of required items against the saved wiki pages.
export function slayerEquipmentRows(wikitext)
// → [{ items: [string], pics: [string], links: [string] }], one per row of the table of the page "Slayer
// equipment": the items its plinkt and plinkp templates name, the items they picture them by (pic=), the
// pages its last cell links. null when the page is not trusted: anything but one table of at least 35
// rows whose Earmuffs row links Banshee.
export function checkedOn(row, { tableRows, leads, monsterRows, sets })
// row: a RequiredRow. tableRows: from slayerEquipmentRows(). leads: Map<title, wikitext>. monsterRows:
// [MonsterRow]. sets: the `sets` of item-conditions.json. → the first that holds:
//   { checked: 'slayerEquipment', page: 'Slayer equipment', item, link }   item: what the table calls the row
//   { checked: 'lead', page, item, quote }     item: the name or the words found, quote: their sentence
//   { checked: 'unverified', page: null, item: null }
// A lead is read as plain text: the infobox and what a comment hides do not count.
export function requiredData(saved, tables, items = savedData(saved))
// → { categories, monsterRows, index, equipment, questNames, classIndex, equipmentPage, leads }: what the
// table is checked against, from loadSaved(). equipmentPage: the wikitext of "Slayer equipment" or null;
// leads: Map<title, wikitext>, a redirected title under both names.
export function requiredProblems(tables, data, { complete = true } = {})
// → [string]: what validateSlayerRequired() reports, each as 'slayer-required-items.json: …'. tables holds
// slayerRequiredItems, itemConditions (its sets and their slots) and bossKeys; data is requiredData().
export function requiredReport(tables, { equipmentPage, leads, monsterRows })
// → { lines: [string], total: string|null, needsPerson: [string], problems: [string] }. lines: one per row,
// 'row 1: Slayer equipment: the row of Earmuffs links Banshee' / 'row 4: the lead of Smoke devil: "…"' /
// 'row 28: neither the page Slayer equipment nor a saved lead'. total: '21 on Slayer equipment, 8 on a
// lead, 1 unverified'. needsPerson: the rows found on neither, with strength, categories and sources.
// problems: 'slayer-required-items.json: row N: checked says lead, the wiki pages say unverified', and
// for a required row found on neither '… row N: is required, and neither Slayer equipment nor a saved
// lead states it'. A page that is not trusted is the one problem ('Slayer equipment: the saved page is
// not trusted: …'), with no lines and total null. main() prints the lines, the total and the rows under
// "needs a person:" behind the tiers, and both lists of problems with the others.
// scripts/dry-run.mjs builds its tables from readTables() and readBossKeys(); since task 11 also from
// readSlayerTables(), so the alias table and the table of required items reach the engines of both passes.
// src/shared/data/validate.js (task 7; task 8 adds the last check)
export function validateSlayerRequired(table, { categories = null, monsterRows = null, index, equipment, classIndex, setIds = [], setSlots = null, bossTaskNames = [], questNames = null, complete = false } = {})
// monsterRows: [MonsterRow], or null (then monster pages are not checked). Reports: a row without a way or
// with more than two; two ways that are not one shield way and one inventory way; an entry that resolves
// to no id (buildRequiredIndex); a worn or weapon entry whose `item` is not the name of an equipment row,
// compared exactly, or whose `version` no row of that name has; a worn entry whose item is worn in another
// slot than the way's kind; an `except` name that is no item of the entry's page, or that leaves the entry
// without an id; a reminder beside another entry, in a row that is not 'required', or in a row with
// monsters or a place; a set that is no set; a category, a monster page or a boss task the data does not
// have; the category "Bosses" (D32); a monster page none of whose rows carries a category of the row; a
// strength, an autoKill key or a `checked` that is none of the values; a row that is 'required' and
// 'unverified'; an `against` that is an empty string; an id used twice; two rows that lock the same slot
// for the same category, unless both are limited to monsters and share none; a category that has both a
// weapon row and a row that can lock the shield (task 8 rule 6).
// As built (task 7; the last check of the list above is left to task 8):
// - An entry resolves through entryIds() of setup/required.js (5.7), the function buildRequiredIndex() reads
//   an entry with, so the check cannot drift from the app. A worn item and a weapon are first held against
//   `equipment` (name, version, slot); a weapon is worn in the weapon slot and the ammunition of `ranged`
//   in the ammo slot; a category of `ranged` must be the category of a weapon of the equipment data.
// - setSlots: { [setId]: [slot] }, the slots of the pieces of each set, or null. With it a set row decides
//   those slots as well, so a worn row for one of them in the same category is reported; without it a set
//   row meets only another set row. A row with two ways decides the shield. One row decides the weapon.
//   Rows that share a boss task are held against each other like rows that share a category. Messages:
//   'rows 1 and 31: both lock the head slot for the category "Banshees"', '… both lock a set for …',
//   '… for the boss task "The Shellbane Gryphon"'.
// - Two ways must stand as [shield way, inventory way]: the sentences name the shields first.
// - A category is checked as validateSlayerAliases() checks one: another spelling than the data's is
//   reported either way, a category or a monster page the data lacks only with `complete`, and nothing
//   while `categories` (or `monsterRows`) is null. A category named twice in one row is reported.
// - Every field of a row must be written out (null where it does not apply). `exempt` and `when` are
//   requirements of base 9.1 (a quest with its state), and a quest must be one of `questNames` when
//   those are given. `version` belongs to a worn item or a weapon, `except` to an inventory item, a class
//   and a reminder to an inventory way; a reminder needs `text` and `find`.
// - Messages begin 'row N: ' ('row at position K: ' for a row without a usable id), an entry's with
//   'row N: the <kind> way: '; a problem of two rows begins 'rows N and M: '.
export function validateItemConditions(table, { equipment, aliases, pages = null })
// pages: Map<title, wikitext> of saved item pages, or null (then evidence is not checked). With pages: a
// row with validated true and a targetAttribute or location condition must have, for every item page it
// names in `evidence`, a quote that the page's plain text contains (case and spaces ignored), and evidence
// for every item of the row; a row with validated false must not be provable in full (the flag would be stale).
// Whatever `pages` is, it also reports: row ids that are not 1 to 14, each once; a `validated` that is no
// boolean; an effect on a row that is not validated (§20.2); an `evidence` that is no list of
// { page, quote }; an effect that is neither null, nor `any` alone, nor the sentences by class.

// scripts/data/validate-curated.mjs (task 3)
export function pageTexts(itemPages)   // loadSaved().itemPages → Map<title, wikitext>; null for null
export function notValidatedLine(itemConditions, itemPages)
// → 'condition rows 8 to 14: not validated, the item pages are not saved' (the last part only with
// itemPages null), or null when every row is validated. main() prints it above "N problems".
// savedData(saved) gains itemPages (pageTexts of saved.itemPages); curatedProblems(tables, data, options)
// reads data.itemPages (null where it is left out) and hands it to validateItemConditions as `pages`.

// scripts/data/fetch-3a.mjs (task 3)
export const USER_AGENT   // 'GearScape/2.0 (OSRS account helper; dev)'
export const TITLES       // the 32 titles of Q1, in its order
export const FILES        // { pages: 'stage-3a/data/bane_0.json', monsters: 'stage-3a/data/mon_attr.json' }
export function fetchArgs(argv)   // → { saved, yes }; throws on an argument it does not know
export async function fetch3a({ root, yes, fetchImpl = fetch, log = console.log })
// → { requests: int, written: [file], kept: [file], failed: string|null }. Prints both forms first. Sends
// only with yes === true: the pages, then the bucket, one request each; a file that exists is kept and its
// request is not sent; a request that fails, an answer the wiki cut off (it would need a second request)
// and an answer that is not what was asked for (no page text at all; fewer than 3,000 rows; no row with
// `attribute`) end the run with `failed` and write nothing. An answer is written as the wiki sent it.
// Throws before anything is sent when <root>/stage-3a/data does not exist.
```

### 5.3 Reasons

The sentences below are new or changed (Q2). Everything else is 2a 5.3. The catalogue has 90 codes after task 8 and 92 after task 9; 94 after the fixes of section 11 (`CLASS_CANNOT_HARM`, `WEAPON_CANNOT_HARM`).

| Code | Required | Optional | Provenance, severity | Sentence |
| --- | --- | --- | --- | --- |
| `ON_TASK` | task | mode | ACCOUNT, info | As before. With `mode: 'recommended'`: "You are on a {task} task." Any other value of `mode` is refused. Section 11 (m2): "an" before a vowel sound ("You are on an Aviansie task."), none before a name that begins with "The". |
| `ON_TASK_UNKNOWN` | | mode | ACCOUNT, warn | As before. With `mode: 'recommended'`: "Your Slayer task is not known." |
| `REQUIRED_NOTE` (new) | against, anyOf[], strength, conditional | all, immunity[], withShield[] | RULE, info | With one name in `anyOf`. `conditional: false`: `required` → "Needed against {against}: {anyOf}." Otherwise "Recommended against {against}: {anyOf}." `conditional: true`: `required` → "If you fight {against}: {anyOf} is needed." Otherwise "If you fight {against}: {anyOf} is recommended." With several names: "one of {anyOf}" in place of "{anyOf}" in all four. With `all: true` (a set): "all of {anyOf}", and "are" in place of "is". |
| `MISSING_REQUIRED` | against, anyOf[], strength | unless, all, held, immunity[], withShield[] | RULE; block for `required`, else warn | Two sentences. The first, with several names as before: `required` → "Needed against {against}: one of {anyOf}." Otherwise "Recommended against {against}: one of {anyOf}." With one name "{anyOf}" stands without "one of"; with `all: true` "all of {anyOf}". The second: several names → "None was found in your synced bank." (as before); one name → "It was not found in your synced bank."; `all: true` → "Not all of them were found in your synced bank."; `held: true` → "None that can be used was found in your synced bank.", for one name as for several. With `unless`, append: " Not needed with {unless}." `held` is not given together with `all`. |
| `INV_CLASS_FOUND` (new) | chosen, clsText, have | | ACCOUNT, info | "{chosen} is the best {clsText} found in your synced bank ({have})." `clsText` is the class's noun, `have` a count shown with `formatNumber`. |
| `INV_CLASS_NONE` (new) | clsText | | ACCOUNT, warn | "No {clsText} was found in your synced bank." `clsText` is the class's noun. |
| `SLAYER_TASK_CHANGED` | task | amount | ACCOUNT, info | With an amount as before: "New Slayer task: {amount} {task}." Without: "New Slayer task: {task}." |
| `WEAPON_CANNOT_HARM` (new, section 11) | item, against | | RULE, warn | "{item} does not harm {against}." A warning of the weapon slot (m1). |
| `CLASS_CANNOT_HARM` (new, section 11) | cls | except | WIKI, warn | `melee`: "The monsters of this task cannot be harmed with melee." `ranged`: "… with ranged attacks." `magic`: "… with magic." With `except`: ", except with {except}" before the full stop. |

Read as they will stand on screen:

- "Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs. None was found in your synced bank."
- "Needed against Rockslugs: Bag of salt. It was not found in your synced bank."
- "Needed against the heat of the Karuulm Slayer Dungeon: one of Boots of Brimstone, Granite boots, Boots of stone. None was found in your synced bank. Not needed with Elite Kourend & Kebos Diary."
- "Needed against Turoth: one of Amethyst broad bolts, Broad bolts, Broad arrows. None that can be used was found in your synced bank."
- "If you fight Desert Lizard: Ice cooler is needed." and "If you fight Lizardman shaman: all of Shayzien helm (5), Shayzien body (5), Shayzien greaves (5), Shayzien boots (5), Shayzien gloves (5) are recommended."

Used for the first time in this stage, unchanged: `REQUIRED`, `SKIP_TWO_HANDED`, `INV_REQUIRED`, `INV_AUTOFINISH`, `INV_NEEDS_SHIELD` outside a wiki cell, `INV_GENERIC`, `VARIANT_GENERIC`, `TASK_ATTRIBUTE`, `WILDERNESS_TASK`, `SLAYER_UNKNOWN_TASK`, `SLAYER_TASK_DONE`, `SLAYER_LAG`.

- `REQUIRED` is a primary reason of a slot: `{ against, strength }` of the row.
- `anyOf` of `MISSING_REQUIRED` and `REQUIRED_NOTE` holds the names of the row's entries in table order, each once (5.2 says how an entry is named). A row with two ways names the entries of both, the shields first.
- Section 11 (findings 3 and m3): the row with two ways names only its shields in `anyOf`; its potion of class `superAntifire` goes to `immunity`, any other potion to `withShield` (both lists of names): "Recommended against dragonfire: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield, or dragonfire immunity (an antifire potion only together with one of these shields)." A row without a member of `superAntifire` would name every entry in `anyOf` as before. `withShield` without `immunity`, and `immunity` with `all`, are refused (RangeError naming the parameter). Every row of strength `strong` reads "Strongly recommended against …" in both sentences, and "… is strongly recommended." when conditional, as `REQUIRED` does on its slot. A weapon row names what it asks of the combat class of the variant: the weapons of that class, and for `ranged` the row's ammunition.
- `held` (D29): something of the row is in the bank and nothing of it can be used. Every held copy is broken or marked "I can't use this"; or it is a copy of an entry whose `when` the account is not known to meet (a Slayer helmet against Sourhogs); or, for the `ranged` part of a weapon row, ammunition of the row is held and no bow or crossbow that fires it.
- As built (task 8): a sentence that is refused for some parameters names the parameter at fault: `reason('MISSING_REQUIRED', { …, all: true, held: true })` throws the RangeError "MISSING_REQUIRED: no sentence for held true"; a `conditional` of `REQUIRED_NOTE` that is no boolean throws "REQUIRED_NOTE: no sentence for conditional …", and one that is left out a TypeError. `all: false` and `held: false` read like the parameter left out, but stay in `params`: build a reason for `toEqual` without them.
- A reminder is never named in a sentence. Its line carries `INV_REQUIRED { against }` and nothing else, and it gives neither a `MISSING_REQUIRED` nor a `REQUIRED_NOTE`.
- `against` is what `againstOf()` answers (5.7).
- `TASK_ATTRIBUTE.attr` is one of "undead", "a demon", "a dragon", "a kalphite", "leafy" (`ATTRIBUTE_WORDS` of `slayer/catalogue.js`).
- `VARIANT_GENERIC.task` and `ON_TASK.task` are the task as shown: the wiki category of a category task, the boss's name for a boss task, the raw name of a task without data (D35). `VARIANT_GENERIC` is not given where D34 says.

### 5.4 Slayer task model (tasks 4 and 12)

```js
// src/shared/slayer/taskName.js
export const MAX_TASK_NAME = 80
export function tidyTaskName(text)   // → trimmed, single spaces, at most MAX_TASK_NAME characters; '' for no text
export function taskKey(text)        // → tidyTaskName, lower case, without a leading "the "; '' for no text
export function currentTask(slayerValue) // → TaskState
// slayerValue: the value of the account's slayer section, null without one.
// TaskState { state: 'noSection' }
//           { state: 'noTask', points: int|null, streak: int|null }
//           { state: 'task', name, key, task, bossName, bossUnnamed: boolean,
//             amount: int|null, initialAmount: int|null, master: string|null, location: string|null,
//             points: int|null, streak: int|null }
//   bossName (D31): the section's bossName, tidied, only when taskKey(task) is 'boss' or 'bosses' or the
//   section has no task name; null in every other case, whatever the section holds.
//   A task is active when `task` or that bossName is text and `amount` is not 0.
//   name: the bossName where there is one, else the task, tidied. key: taskKey(name).
//   bossUnnamed: the task is "Boss" or "Bosses" and there is no bossName (§11.7); name is then the task.
//   master, location: tidied, null when empty.
//   As built: `task` is the section's task name, tidied, and null when the section has none (a boss name
//   alone). amount, initialAmount, points and streak are whole numbers from 0, else null. A value that is
//   no object is 'noSection'. The keys of a 'task' state stand in the order given above.
export function buildTaskLookups({ bossKeys = null, categories = [], aliases = null } = {}) // → TaskLookups (holds Maps; main process only)
// bossKeys: the table. categories: the cleaned categories of the monster data, or [] without it.
// aliases: the table of 5.2, or null.
// TaskLookups { bosses: Map<taskKey, { taskName, bossKeys: [key] }>,   by taskKey(slayerTaskName) and by
//                                                                      taskKey(name) of every row
//               aliases: Map<taskKey, category>,      only rows whose category the data has, in its spelling
//               categories: Map<taskKey, category>,   without "Bosses"
//               hasCategories: boolean }
export function resolveTask(taskState, lookups) // → ResolvedTask
// ResolvedTask { kind: 'none' }                                  no section, or no task
//              { kind: 'bossUnnamed' }
//              { kind: 'boss', taskName, taskKey, bossKeys: [key] }   taskName as the table spells it; the row whose
//                                                                      name is the task's first, then table order (D20)
//              { kind: 'category', category, taskKey: lower-case category, via: 'category' | 'alias' }
//              { kind: 'unknown', name }                         T4: the monster data is at hand and has no such category
//              { kind: 'noData', name }                          no monster data: the name is no boss task, and what
//                                                                else it is cannot be told (D35)
// Order (§11.2): "boss"/"bosses" without a boss name → bossUnnamed; a boss name (as TaskState carries it)
// that is a boss-task key or a boss's own name, or a task whose key is one → boss; a boss name the table
// does not have → unknown with that name; an alias row; a category without regard to case, "Bosses"
// left out (D32); else unknown. A boss-task key is compared without the leading "the".
// With categories [] (no monster data) a name that is no boss task is 'noData', also where an alias row
// names it.
// As built: a boss's own name where it is no boss-task name ("Kraken", "Dagannoth Rex", "Spindel") is the
// boss task of its row, with that row first in bossKeys; for a row without a boss-task name ("Zalcano")
// taskName is the boss's name and bossKeys the row alone. A boss name the table does not have is
// 'unknown' with and without monster data (it is a boss, so no category could be it). An alias row whose
// category the monster data lacks is not followed. bossKeys is a new array on every call.

// src/shared/slayer/change.js
export function taskMoment(slayerSection) // → { known: boolean, key: string|null, name: string|null, amount: int|null, canLag: boolean }
// slayerSection: account.sections.slayer ({ value, at, source }) or undefined. Read through currentTask():
// key and name are its key and name, so the exporter's "Boss" with the boss "Vorkath" and RuneLite's
// "Vorkath" are one task, and a boss name beside another task is not seen (D31). known false: no section,
// or a boss task without its boss (it says nothing yet). key null with known true: no task. canLag: the
// source is not 'exporter'.
// As built: a moment that is not known has key, name and amount null, as a moment without a task has;
// the two differ in `known` alone. canLag is true without a section. name is at most 80 characters.
export function taskChange(previous, next) // → null | 'new' | 'done'
// null when either moment is not known. 'new': no task before and one now; another key; the same key with
// a higher amount (D7; both amounts numbers). 'done': a task before and none now.
// As built: whatever is no object with `known: true` reads as a moment that is not known.

// src/shared/bosses/onTask.js
export function bossOnTask(entry, slayerValue, lookups = null)
// As 2a 5.12, with one change that holds with and without lookups (D31): the boss name of the section
// counts only beside the task "Boss" or "Bosses", or beside no task name; { task: 'Blue Dragons',
// bossName: 'Vorkath' } is a Blue dragons task. With lookups the task is resolved first. kind 'boss': true
// when bossKeys holds entry.key (taskName entry.name, category null). kind 'category': true when
// entry.categories holds the category without regard to case (taskName and category as the entry spells
// it). 'bossUnnamed', 'noData' and no section: 'unknown' (a task that cannot be judged is not "another
// task"). Everything else: false, with the task's name. Without lookups it answers as in stage 2a but for
// the change of D31.
// As built the section is read by currentTask() on both paths, so a second thing holds with and without
// lookups: a name beside an amount of 0 is no task ({ onTask: false, taskName: null }). "The task's name"
// of a false answer is TaskState.name, the task as the account holds it ("venenatis" for a boss name
// written so), not the table's spelling. With lookups a final "s" is no longer bridged ("Blue dragon" is
// an unknown name); the alias table covers the names of the game. entry.key is read: an entry without
// one is on no boss task when lookups are given.
```

### 5.5 Dataset `slayer-tasks` (task 5)

```js
// src/main/wiki/api.js
export function allPagesUrl(prefix, { limit = 500, continuation = null } = {})  // one list=allpages request, namespace 0, no redirects
// As built: a TypeError for a prefix that is no text or is empty (the request would list the whole
// wiki), a RangeError for a limit that is no whole number of 1 to 500.
export async function fetchAllPages(http, prefix, { maxRequests = 4 } = {})     // → [title], following `continue`; WikiError as fetchPages
// As built: each title once, in the order of the list. WikiError 'refused' for an error field; 'invalid'
// for an answer without query.allpages, for a `continue` that is no object, and when maxRequests
// requests have not reached the end of the list: a list is never returned cut short.

// src/main/wiki/slayerTasks.js
export const TASK_PAGE_PREFIX = 'Slayer task/'
export const LIST_TTL_MS      // 7 days
export const DEFAULT_LIMITS   // { minTitles: 70, minInfobox: 60 }, frozen
export function buildSlayerTasks(titles, listAt, fetched, previous, now)   // the pure half → the dataset value
// fetched: Map<title, page of fetchPages()> of the pages asked for with content. A title that is not in
// it keeps the text `previous` holds for it (checkedAt: now, stale: false).
export async function loadSlayerTasks(http, { previous = null, now = Date.now() } = {}, limits = DEFAULT_LIMITS)
// The list is asked for when there is no previous value or its listAt is LIST_TTL_MS old; else the
// previous titles are used. Content: without a previous value every title with content (2 requests for
// 85 titles); else the revision check without content, then content for the titles whose revid changed
// or that are new. A response without a revid counts as changed (§20.2).
// As built: of a list only the titles under the prefix count (not the bare prefix), each once. The
// previous list is used while 0 <= now - listAt < LIST_TTL_MS and it names a task page; a listAt in the
// future or no number is asked for again, and the texts under it are kept. The revision check names
// only the titles whose text is held with a whole-number revid; a text held without one is asked for
// with content straight away, so a wiki that never sends a revid costs 2 requests a day, not 4.

// 'slayer-tasks'   ttl 24 h, client 'wiki', the last dataset of the registry (eleven in all)
// { titles: [string], listAt: ms,
//   pages: { [title]: { title, revid: int|null, timestamp: string|null, content: string|null, checkedAt: ms, stale: boolean } } }
//   stale: the wiki no longer has the page, or the new revision has no content; the last good text is kept.
//   As built: a stale entry is the last good one as it was, checkedAt included; it is asked for again
//   on every load. A page that never had a text is { content: null, stale: false } and is asked for
//   again on every load too. `pages` has a key for every title and no other, in the order of `titles`.
//   The load fails (WikiError 'invalid') with fewer than minTitles titles or fewer than minInfobox pages
//   whose content holds "{{Infobox Slayer"; the registry then keeps the last good copy. A stale text counts.
// Requests: 3 on a first run (list, two of content), 2 on a normal day, 3 once a week.

// scripts/data/seed-cache.mjs: datasetValues(raw) reads raw.taskTitles ([title]) and raw.taskPages
// (Map<title, page>, may be missing); a raw without taskTitles fails with "the saved data has no list
// of the pages asked for". test/main/wiki/fakeWiki.js: options `listed` ([title] a list names, default
// the titles of `pages`) and `listCap`; listRequests() → [{ prefix, from }]; pageRequests() counts
// revision requests only.
```

### 5.6 Slayer catalogue and activities (task 6)

```js
// Activity (2a 5.9) gains
//   kind: 'boss' | 'slayerTask' | 'monster'
//   categories: [string]     the wiki categories the activity counts for: of a boss its own rows' (without
//                            'Bosses'), of a task its one category, of a special monster its page's rows';
//                            [] for slayer:unknown and for a boss without monster rows
//   slayer: { category: string|null, taskNames: [string], tier: 'T1'|'T2'|'T3'|'T4'|null, ownTable: boolean } | null
//                            a boss: { category: null, taskNames: [slayerTaskName], tier: null, ownTable: false }
//                            when it has a boss-task name, else null. ownTable: the entry's (below)
//   wikiPages[].role: 'strategy' | 'taskPage' | 'generic'
// buildActivity(spec, env): spec gains `categories` (copied) and accepts the role 'taskPage', whose variants
// have source 'wiki'.
// As built: an Activity has the keys id, kind, title, skilling, wikiPages, categories, slayer, monsters,
// variants, extras, unresolved. `categories` holds the names of the spec's list and is [] for a spec
// without one. `slayer` is null for a spec without the section and has its four fields otherwise, whatever
// the spec gave: category (null unless a name), taskNames (copied), tier (null unless a name), ownTable
// (true only for the word true). A test that compares a `slayer` with toEqual must name all four.

// src/shared/bosses/monsters.js
export function sharedAttribute(rows) // → 'undead'|'demon'|'dragon'|'kalphite'|'leafy'|null: the first of the five, in
// that order, that every row carries; null when a row lacks it, when any row's attributes are null, for
// no rows and for what is no list of rows.

// src/shared/slayer/catalogue.js
export const GENERIC_PAGE = 'Slayer training'
export const UNKNOWN_ACTIVITY = 'slayer:unknown'
export const ATTRIBUTE_WORDS  // { undead: 'undead', demon: 'a demon', dragon: 'a dragon', kalphite: 'a kalphite', leafy: 'leafy' }, frozen
export function infoboxName(wikitext)      // → the `name` of {{Infobox Slayer}}, plain text; null without the template
                                           // As built: '' for a template without a name (the page is a task page still)
export function slayerActivityId(category) // → 'slayer:' + lower-case category
export function monsterActivityId(title)   // → 'monster:' + bossKey(title without '/Strategies')
                                           // As built: the slug rule is written out in the module (the app does not load
                                           // data/validate.js); a test holds it against bossKey()
export function createSlayerCatalogue({ monsters, categories, slayerTasks = null, gearTitles, pages, bosses, aliases = null, env })
// monsters: [MonsterRow]. categories: the cleaned categories. slayerTasks: the dataset value, or null (D25).
// gearTitles: the order of the gear-tables dataset. pages: (title) → ParsedPage|null over the gear tables
// AND, for a title that is none of them, over the slayer-tasks pages (parsed as a page without bucket rows).
// bosses: [BossEntry] of the boss catalogue. aliases: the table of 5.2. env: as buildActivity.
// → SlayerCatalogue (holds Maps; main process only; every entry is built on first use and kept)
// { categories: [string]                    the categories that have an entry, in the order of the data: all
//                                           but "Bosses" (D32); 117 on the saved data
//   entry(category) → SlayerEntry|null      null for a name that is none of `categories`
//   unknown()       → SlayerEntry           T4: category null, tier 'T4', activity slayer:unknown
//   activity(id)    → { activity: Activity, entry: SlayerEntry|null } | null    for a slayer: or a monster: id
//   problems: [string] }                    for a log: an alias to a page the data lacks, a category named "unknown"
// SlayerEntry {
//   category: string|null, taskKey: string|null,
//   tier: 'T1'|'T2'|'T3'|'T4',
//   taskPage: string|null,                  its Slayer task/ page (§11.2 last paragraph), null without one
//   wikiPage: string|null,                  the page a wiki link opens: taskPage; else the monster page named
//                                           like the category without its final "s"; else the first monster
//                                           page of the category; null for T4
//   activity: Activity|null,                null while gear tables, equipment or (T2 to T4) the generic page is missing
//   specials: [{ activityId, kind: 'boss'|'monster', label, page, own: boolean }]
//                                           bosses in table order, those that share one strategy page once (the
//                                           first of them, D20); then pages in gear order. own: the page is
//                                           '<category>/Strategies', or the strategy page of the category's only
//                                           monster page (D5), or (section 12) that of a monster page named
//                                           like the category, with or without its final "s"
//   ownTable: boolean,                      a special has own: true (D34, Q3); false for T1 and T4
//   opens: string,                          (section 12) the activity a task opens on while the account has
//                                           chosen none: the own special's where ownTable, else the entry's own
//   monsters: [MonsterRow],                 the rows of the category, in the order of the data
//   monsterPages: [{ page, combatLevels: [int, int]|null, slayerLevel: int|null, attributes: [string]|null }]
//                                           one per monster page: lowest and highest combat level of its rows,
//                                           their highest Slayer level, and the attributes every row of the
//                                           page carries (null when a row's attributes are not known)
//   attribute: 'undead'|'demon'|'dragon'|'kalphite'|'leafy'|null }   the one every row carries; null when a
//                                           row lacks it or its attributes are not known, and for T4
// The activity of an entry: id slayerActivityId(category), kind 'slayerTask', title the category,
//   categories [category], slayer { category, taskNames: [], tier, ownTable }, monsters of the rows (name,
//   version, page).
//   T1: pages [task page, role 'taskPage']. T2, T3: [GENERIC_PAGE, role 'generic'], then the task page with
//   role 'taskPage' when it has an example loadout or an inventory. T4: [GENERIC_PAGE] alone, monsters [].
// A monster activity: id monsterActivityId(title), kind 'monster', title the page title without
//   '/Strategies', pages [that page, role 'strategy'], monsters the rows of that monster page (for a page
//   named after a category: of the category), categories those rows carry, slayer null.
// label: '<boss name> (boss): wiki setup' / '<page title without /Strategies>: wiki setup'. Bosses that
//   share a page stand under the boss-task name they share, without a leading "The " ('Dagannoth Kings
//   (boss): wiki setup'); where they share none, under their names joined with ", ".
//
// As built (task 6):
// - The catalogue has the keys categories, entry, unknown, activity, problems. Nothing is read when it is
//   made: no page is parsed and no infobox read before the first entry is asked for. Every argument may
//   be missing (null, or left out), also `monsters`, `gearTitles`, `pages`, `bosses` and `env`.
// - entry(category) finds a category without regard to case and answers in the data's spelling.
// - activity(id): UNKNOWN_ACTIVITY answers with unknown() as its entry; a 'slayer:' id with its entry; a
//   'monster:' id with entry null (the page can be a choice of several categories). null where the
//   activity is null, and for a 'monster:' id whose page is a boss's, has no setup, or belongs to no
//   category. A monster activity is built on first use and kept, like an entry.
// - An entry has activity null without env.index, and where the pages it would be built from are missing
//   or hold no setup. The activity of unknown() has the title 'Unknown task'; what is shown is the
//   task's raw name.
// - taskPage: of the pages under 'Slayer task/' (the titles of the dataset, then those among the gear
//   titles) the one a page row of the alias table names, else the one whose infobox name is the
//   category, else the one whose title behind the slash is. A page whose text was read and holds no
//   infobox is passed over by the last two. Without the slayer-tasks dataset no text is at hand: of the
//   16 gear task pages 14 are still found by title or alias row; Kurask ('Slayer task/Kurasks') and
//   Dark Beasts ('Slayer task/Dark beast') are found by their infobox alone and are then T3.
// - wikiPage: the monster page named like the category with or without its final "s" ('Kurask').
//   Section 11 (m6): else the page of a special marked own ('Revenants/Strategies'), else the one
//   monster page of a category that has one; else null. The first of several monster pages is no link.
// - Section 11 (m5): monsters, monsterPages, attribute and the activity's monsters leave out a version
//   no task is done on: isTaskMonster(row) is false for a page whose bracket, or a version whose name,
//   holds the word deadman, echo or unused ('Greater abyssal demon (Deadman)', 'Cerberus (Echo)',
//   'Crawling Hand#Level 11 (unused)'). The joins of the specials still read every monster page.
//   export function isTaskMonster(row) // → boolean
// - specials[].page of a boss is its strategyPage. A page is a boss's when a row of the boss table names
//   it as strategyPage or the boss's activity lists it among its wikiPages (BossEntry carries no
//   morePages); such a page is never a 'monster:' activity.
// - own: true for the page found by the third join (named after the category and no monster page of it),
//   and for the strategy page of a monster page that is the only one of the category. A monster page
//   that is named like its category and is one of several is not marked: 'Aviansie/Strategies' on the
//   saved data (the category Aviansie has eight monster pages, Kree'arra's among them), which is why
//   the count is six and not seven. See the note under task 6.
// - A monster activity counts for the categories of its rows that have an entry (so never "Bosses"), in
//   the data's spelling; a page named after a category for that category first.
// - problems, when the slayer-tasks dataset is at hand: 'page of "<category>": the wiki has no page
//   "<page>"' for a page row of a category the data has; always: 'the category "<category>" has the
//   activity id of an unknown task'.

// scripts/data/validate-slayer.mjs (task 6)
export function savedCatalogue(saved, tables, items = savedData(saved))
// saved: loadSaved(). tables: readTables() and readSlayerTables() together. items: { equipment, index }.
// → { catalogue: SlayerCatalogue, attributes: 'bucket' | 'calculator' | 'not known' }: the catalogue over
// what the app's datasets would hold, the monster attributes as the monsters loader leaves them (the
// rows of mon_attr.json when it is saved, else mergeAttributes() over the calculator's file).
export function tierReport(catalogue, attributes)
// → { lines, totals, problems }. lines: one per entry: 'T2  Blue Dragons [dragon]  →  Vorkath (boss): wiki
// setup', a special with own marked "(the task's own table)". totals: 'entries 117: T1 16, T2 34, T3 67',
// "the wiki's own table is a choice (Q3): <categories with ownTable, or none>", 'with a special: 39',
// 'with a shared attribute: 14 (calculator)'. problems: the catalogue's, and 'the category "<c>" has no
// activity', each behind 'slayer catalogue: '.

// test/shared/setup/data.js (task 6): gearTitles() → the 17 gear titles; slayerTasksValue() → the dataset
// value (85 titles, text for ten: the eight of taskPages(), Trolls and Kurasks; content null for the
// rest); slayerPages(title) → ParsedPage|null over both; pageAs(title, parsed) → a parsed fixture page
// under another title; slayerEnv() → activityEnv() with all 118 categories; slayerBosses() → the boss
// catalogue over the 17 pages and monsterRows({ attributes: true }) (13 bosses with a setup);
// slayerCatalogueInput(); slayerCatalogue() → the shared catalogue, whose answers are frozen;
// slayerEntry(category) → its entry, or an error for a name that is no category.
```

### 5.7 Required items, selection, setup (tasks 3, 8 and 9)

```js
// src/shared/setup/required.js
export function buildRequiredIndex(table, { index, classIndex, conditionIndex }) // → RequiredIndex (main process only)
// Entries become ids. A worn entry and a weapon: index.equipmentIdsOfName of its `item`, which compares
// exactly; with a `version` the one id of that version, without one every id of the name and
// index.aliasesOf of each (the recoloured Slayer helmets). An inventory entry: index.idsOfName, else
// idsOfPage, without the ids of its `except` names. A class: classIndex.members. A set: the pieces of
// conditionIndex.sets. A row with an entry that resolves to nothing is kept without that entry and named
// in `problems`; a row left with no entry in some way is dropped and named.
// RequiredIndex { rows: [ResolvedRow], problems: [string] }
// As built in task 7 (the validator and the tests of the table read a row through it):
// export function buildRequiredIndex(table, { index, classIndex = null, conditionIndex = null })
// ResolvedRow { id, categories, monsters: [string]|null, bossTasks, place, against, strength,
//               exempt: Req|null, autoKill: string|null, ways: [ResolvedWay] }    no `source`, no `checked`
// ResolvedWay { kind: 'head'|'neck'|'cape'|'shield'|'hands'|'feet'|'inventory', anyOf: [ResolvedEntry] }
//             { kind: 'set', set, pieces: [{ slot, name, ids }] }      the pieces of the set, in its order
//             { kind: 'weapon', anyOf: [ResolvedEntry] }
//             { kind: 'weapon', byClass: { melee?: [ResolvedEntry], magic?: [ResolvedEntry],
//                                          ranged?: { categories: [string], ammo: [ResolvedEntry] } } }
// ResolvedEntry { name, ids: [int], version: string|null, when: Req|null, cls: classId|null, reminder: boolean }
//   name: what a sentence calls the entry (5.2): 'Bug lantern (Lit)', a class by its `text`, a reminder by
//   its text. A reminder has ids [] and is kept; `find` is not carried. Entries stand in table order.
// problems: 'row N: "<name>" resolves to no item'; 'row N: dropped, its <kind> way has no entry left';
//   'row N: dropped, the condition table has no set "<id>"'. One class of a weapon row left without a
//   weapon or without ammunition drops the row. A table that is missing answers { rows: [], problems: [] }.
//   The answer is frozen and shares nothing with the table.
export function entryIds(entry, kind, { index, classIndex = null }) // → [int]
// The ids of one entry of the table, by the rules above. kind: the kind of the way it stands in; anything
// but 'inventory' reads `item` as an equipment name. [] for a reminder and for what is no entry.

export function requiredFor(ctx, call) // → Required
// Which rows apply to call.activity, how each stands for the account of ctx, and the one reason each
// gives (D30). Pure: the same context and call give the same answer, in both modes.
// A row applies when one of its categories is one of activity.categories (case ignored) or one of its
// bossTasks is one of activity.slayer.taskNames, and its `exempt` is not 'met' (D17).
// conditional: a row limited to monsters, unless (a slayerTask activity) call.monster is one of them or
// (a boss or monster activity) activity.monsters names one of them; and a row limited to a place, unless
// call.task.location holds the place's name (case ignored).
// Found (D29): an entry is found when the account holds a copy of one of its ids that is whole, is not
// marked "I can't use this" and is of the entry's version; an entry with `when` only when that is 'met'.
// An uncharged or a degraded copy is found.
// Required {
//   rows: [RowState],              every row that applies, in table order; a row whose exemption is met is absent
//   worn: { [slot]: RowState },    the plain worn rows by slot (the first row in table order has the slot;
//                                  a second for the same slot is left out of the answer and is a problem the
//                                  validator reports)
//   set: RowState|null, weapon: RowState|null, twoWay: RowState|null,
//   inventory: [RowState],         the rows with one inventory way
//   missing: [Reason] }            the `missing` of `rows`, in table order: the blockers of the setup
// RowState {
//   row,
//   kind: 'worn' | 'set' | 'weapon' | 'twoWay' | 'inventory',
//   slot: string|null,             worn: the way's kind; twoWay: 'shield'; else null
//   against: string,               againstOf(row, …)
//   conditional: boolean,
//   lock: boolean,                 the row decides its slot or slots. worn and set: D28. twoWay: its state is
//                                  'shield' (D13). false for a conditional row, for a weapon and an inventory
//                                  row, and with an unknown bank
//   found: [Found],                ownership's Found (2a 5.5), with ownedId. worn: every found entry, in the
//                                  row's order. set: the found pieces, in the set's order. twoWay: the found
//                                  shields, in the row's order. weapon: the found weapons the row admits for the
//                                  class (ranged: those with found ammunition of the row of the kind they take).
//                                  inventory: []
//   complete: boolean|null,        set: every piece is found; null for every other kind
//   weapon: { ids: [int]|null, categories: [string]|null, ammoIds: [int]|null } | null
//                                  weapon rows: what step 4 is restricted to for the combat class of
//                                  call.variant (labelClass() where the class is mixed or null; every part of
//                                  the row where that names none). ids for an `anyOf` row and for melee and
//                                  magic; categories and ammoIds for ranged
//   potion: { id, have: int, cls: 'superAntifire' | 'antifire' } | null
//                                  twoWay: the first found member of superAntifire, else of antifire
//   state: 'immune' | 'shield' | 'potionOnly' | 'none' | null
//                                  twoWay, the first that holds: a superAntifire member is found; a shield of
//                                  the row is found; an antifire member is found; nothing is. null for every
//                                  other kind and with an unknown bank
//   item: { id, have: int } | null     inventory: the first found entry (a class by its first found member)
//   reminder: boolean,
//   held: boolean,                 something of the row is in the bank and nothing of it can be used (5.3)
//   missing: Reason|null,          MISSING_REQUIRED: the row is not conditional, is no reminder, the bank is
//                                  known, and nothing of it is found (twoWay: state 'none'; weapon: found is
//                                  empty; set: not complete, with all: true). With `held` and `unless` where
//                                  they hold
//   note: Reason|null }            REQUIRED_NOTE: the conditional form for a conditional row; else the plain
//                                  form. null for a reminder and where `missing` is set
// With an unknown bank nothing is found and nothing is missing: every RowState has lock false, found [],
// complete null (a set), potion and item null, state null, held false, missing null, and its note.
export function againstOf(row, { activity, monster = null, conditional = false }) // → string
// A row that is conditional by its monsters: those monsters, joined with " or " ("Dire gryphon or
// Shellbane gryphon"). Conditional by its place: the first of the row's categories the activity carries,
// " in the ", the place ("Wyrms in the Karuulm Slayer Dungeon"). Else the row's own `against` where it has
// one; else, for a row limited to monsters, the monster picked, or the first of them the activity names;
// else the first of the row's categories the activity carries; else (matched by its boss task alone) the
// row's first category.
// As built (task 8):
// export function againstOf(row, { activity = null, monster = null, conditional = false } = {})
// RowState has one field more, and RowState.weapon one:
//   ids: [int]      the items that are the row for this account: worn, the entries whose `when` is met
//                   or absent; set, every piece; twoWay, the shields; weapon, the weapons named for the
//                   class ([] for the ranged part); inventory, every entry. buildSetup() and checkSetup()
//                   ask "is the pick an item of the row" of it.
//   weapon.ammo: [Found]|null   the found ammunition of the row, in the row's order; null where the
//                   class asks for none. The walk admits a bow or crossbow by it and wears the first of
//                   the kind the weapon takes.
// The keys of a RowState, in order: row, kind, slot, against, conditional, lock, found, ids, complete,
// weapon, potion, state, item, reminder, held, missing, note.
// - One row decides a slot. A second row that is not conditional and decides what an earlier one
//   decides (a slot; a set or one of its slots; the weapon) is left out of the whole answer, `rows`
//   included. A conditional row decides nothing and is always kept. `worn[slot]`, `set`, `weapon`
//   and `twoWay` hold the row that is not conditional where there is one, else the first conditional.
// - conditional by monsters, on a slayerTask activity: call.monster must be a monster of the row and
//   a page the activity names among its monsters.
// - A weapon row: where the variant's class is one the row has no part for, every part of the row is
//   asked for, as where the class is not known. A row whose strength is none of the three is passed
//   over; it could not be worded.
// - The set row is judged with setStatus() over the set of ctx.conditionIndex, as the walk judges it.
// - The reasons of a row are plain objects; summaries, blockers and notes hold the same objects.

// SetupContext gains   requiredIndex: RequiredIndex|null
//                      combatClasses: slayer-combat-classes.json|null   (section 11; null without it)
// SetupCall gains
//   task: { name, tier: 'T1'|'T2'|'T3'|'T4'|'boss', master: string|null, location: string|null,
//           unknownName: string|null } | null      the account's current task, when the activity is shown for it
//   monster: string|null                           the monster page picked in the Slayer view (D18)
//   wilderness: true when task.master is Krystilia (lower case 'krystilia'); it was always false in 2a
```

```js
// src/shared/setup/select.js
export function selectSlots(ctx, call, { explain = true, required = null } = {})
// required: what requiredFor(ctx, call) answered; asked for here when it is not handed over. The walk
// takes its locks and its weapon restriction from it and makes two reasons of its own, REQUIRED and
// SKIP_TWO_HANDED; a MISSING_REQUIRED and a REQUIRED_NOTE are never made here (D30). Selection is as in
// stage 2a.
// A locked slot has the primary reason REQUIRED { against, strength }; its pick has wikiRow, wikiTier and
// rows when the item stands in the slot's wiki list, else null (it then counts as a fill in the coverage).
// As built (task 8):
// - A skipped entry of the weapon slot may also be a held weapon on no list of the table with
//   SKIP_TWO_HANDED { item, shield, against }: under a weapon that is a fill, or an empty weapon slot, a
//   two-handed weapon that would have competed there while a row locks the shield; the best first (by
//   rankWeapons()), before the SKIP_RULE entries of D12, within the slot's three entries, of which one
//   is kept for the best of them (the listed weapons then take two).
// - SKIP_TWO_HANDED is judged before the label hint (§8.3 step 4.3): a two-handed weapon the label
//   does not ask for is passed over for the shield and is no "not what this setup is written for"
//   alternative. `item` of a listed weapon is its wiki name, `shield` the name of the locked copy.
// - A REQUIRED weapon or ammunition of a weapon row has its wiki row and tier when a list names it
//   (Kurask's "Range" table lists Broad bolts: wikiRow 2). A bow or crossbow that is a fill under a
//   weapon row is one no list names (rule 9a); one a list names and passed over is worn with REQUIRED.
// - Selection.weaponFill is false for a REQUIRED weapon; Selection.usedSets holds the set a row locks.
// - Section 11 (m1): where required.weapon is not conditional and has its `missing`, the weapon slot
//   (with explain) ends its warnings with WEAPON_CANNOT_HARM { item: the pick's name, against }. The
//   pick and its reason are those of any table.
// - A set whose weapon piece takes both hands is not worn next to a locked shield (the trial is not valid).
// A skipped entry of the weapon slot may now be a held weapon that is on no list of the table:
// { ref: RefView of the item, reason: SKIP_RULE } (D12). As built (task 3): only under a weapon that is
// a fill or an empty weapon slot; only a weapon that would compete there but for its targetAttribute
// row (of the table's class, whole, not marked); only for a validated row; behind the listed weapons,
// within the slot's three entries. ref.wikiName and the reason's `item` are the name of the held item.
// fillCandidates(ctx, call, slot, weapon?, known?) keeps its signature: an item with a targetAttribute
// row is a candidate only where the answer is 'met' (rows 9 to 14, and row 3 in the neck slot).
// An EFFECT is given only for a validated row, from effect.any whatever the class of the table, and
// only where the condition is met with wikiListed false: the monsters must be known to have the attribute.

// src/shared/setup/conditions.js
// ConditionIndex.rowsOf(id) entries gain `validated: boolean`. evaluateCondition: targetAttribute reads
// state.wikiListed only when call.variant.source is not 'wikiGeneric' (D11).

// src/shared/setup/coverage.js — orderVariants reads three more fields of a summary:
//   forced (first of all tables), avoid (after every table that is not, next to `special`), preferred
//   (moved to the front when it stands on the footing of the first table and its coverage is at most
//   PREFER_WITHIN = 0.10 below that table's).
export const PREFER_WITHIN = 0.1
// As built (task 9):
// - `avoid` and `special` are one place of the order: a table that is either stands behind every
//   whole table that is neither, and an avoided table and a special-purpose one are compared by the
//   rest of the order (unmet, a listed weapon found, coverage).
// - The footing a preferred table must share with the first table: the same answers to partial,
//   special, avoid, unmet and "a listed weapon was found". Of several preferred tables the best is
//   moved. Nothing is moved when the first table is forced, or is preferred itself. A difference
//   of exactly a tenth is within (a float makes 0.4 - 0.3 a little more than 0.1).
// - Examples are not ordered by the flags: they follow every table in wiki order, as before.
//   Section 11 (finding 2): an example whose tab label or style names "wilderness" is forced with
//   call.wilderness true (taskFlags), and orderVariants() puts the forced examples after the forced
//   tables and before every other table: on Krystilia's Abyssal demons task "Wilderness slayer cave"
//   opens, with no VARIANT_DEFAULT (an example has none).

// src/shared/setup/inventory.js
export function requiredLines(ctx, call, { required = null } = {}) // → [RequiredLine]
// One line per inventory row of `required`, and at most one for its two-way row, in table order.
// required: what requiredFor(ctx, call) answered; asked for here when it is not handed over.
// RequiredLine { rowId, against, ref: RefView|null, text: string|null, have: int|null,
//                status: 'owned'|'missing'|null, conditional: boolean, reasons: [Reason] }
//   ref: the found entry (RowState.item), else the row's first item entry; a class entry by the RefView of
//   its first found member, else null with text the class's `text`; a reminder: ref null, text the reminder.
//   have, status: null for a reminder, with an unknown bank and with a partial item index.
//   reasons: a reminder and a row of strength 'required': INV_REQUIRED { against }. Any other strength: the
//   row's `note` ("Needed for" would overstate it, D27). Then INV_AUTOFINISH { against } when the account's
//   autoKill flag of the row's key is true.
//   The two-way row (D13) gives a line only when a potion is found: the potion, with the row's plain
//   REQUIRED_NOTE as its reason, and INV_NEEDS_SHIELD { chosen } exactly in the state 'potionOnly' (in the
//   state 'shield' the shield is locked in, in the state 'immune' the potion needs none).
// As built (task 9):
// - A row of another strength than 'required' of which nothing is found has no note: its line carries
//   the row's `missing`, the reason that also stands among the blockers ("Recommended against Cave
//   Bugs: Rope. It was not found in your synced bank."). No line is without a reason.
// - ref of an item entry: { wikiName: the entry's name as the table writes it, kind: 'item', id: the
//   display id of the item's page, image }. A potion and any other member of a class: the member's
//   page ("Extended antifire") with its first id. `text` is null where `ref` is set.
// - While nothing may be said of the bank (it is unknown, or the item index is partial) a line names
//   the first entry of its row, found or not, and has have and status null.
// - have of a `missing` line is what the bank holds of the row's ids: 0, unless copies are held that
//   cannot be used (RowState.held).
// - A two-way row that is conditional has no line: its note stands among the notes. The potion is
//   the one classIndex.firstFound() answers for RowState.potion.cls; `chosen` is its name.
// - INV_AUTOFINISH needs the word true under the row's key in sectionValue(account, 'slayer').autoKill.
// - The lines do not read the mode.
export function checkRequiredLines(lines, ctx, call, { required = null } = {}) // → [string]
// Rules 15 and 19 about the lines themselves (what a row's line must hold, by its RowState). Each
// problem begins 'rule 15, the row against <against>: ' or 'rule 19, the row against <against>: ';
// a line no row gives is 'a line of row N, which asks for nothing to carry here'. The blockers and
// the slots are checkSetup's.
export function genericChecklist(ctx, call) // → Checklist   (§10.5 lines 2 to 4; line 1 is `required`; line 5: D26)
// Checklist { heading: Reason (INV_GENERIC), annotated: boolean,
//             lines: [{ cls, clsText, ref: RefView|null, have: int|null, reason: Reason|null }] }
//   In order: food, prayerRestore, the boost class of the variant's combat class (none for 'mixed' and
//   null). reason: INV_CLASS_FOUND or INV_CLASS_NONE. annotated false (unknown bank, partial index, no
//   class table): every line has ref, have and reason null and names its class only.
// As built (task 9): clsText is the class's noun ('food', 'prayer restore', 'melee boost', 'Ranged
// boost', 'Magic boost'), as the two sentences take it; null for a class the table has no words for
// (such a line is never annotated). A line with nothing found: ref null, have 0, INV_CLASS_NONE. ref
// of a found member: its page with its first id ('Super attack' for "Super attack with Super
// strength", which the sentence names in full). The list reads neither the mode, nor the task, nor
// the monsters.
export function checkChecklist(checklist, ctx, call) // → [string]
// Rule 16 about the list itself: 'heading: it is not INV_GENERIC', 'annotated is X, and should be Y',
// 'lines: the classes are …, and should be …', 'line N: …' (a status or a need, which only a cell of
// the wiki's grid has; a member that is not the first found; INV_CLASS_NONE while one is held; a count
// or a reason while nothing may be said of the bank).

// src/shared/setup/buildSetup.js
// VariantSummary gains
//   source: 'wiki' | 'wikiGeneric'
//   missingRequired: [Reason]      requiredFor(ctx, { ...call, variant }).missing; [] with an unknown bank
//   forced, avoid, preferred: boolean   what orderVariants reads (task 9)
// SetupResult gains
//   required: [RequiredLine]       [] when no inventory row and no potion of the two-way row is to be shown
//   checklist: Checklist|null      only for a variant without a wiki inventory while no other inventory of
//                                  the page is shown below it (D15)
// buildSetup() asks requiredFor() once and hands the answer to selectSlots() and requiredLines().
// blockers: BANK_UNKNOWN (bank mode), then Required.missing, in both modes.
// As built (task 8): VariantSummary.missingRequired stands on every summary, example loadouts too.
// A REQUIRED_NOTE is among the notes by the table of task 8; where nothing is picked (Recommended,
// an unknown bank, an example loadout in bank mode) it is shown for every worn, set and weapon row
// that has one, and for the two-way row only while RowState.potion is null (task 9 puts it on the
// potion's line). Until task 9 the note of an inventory row and of a two-way row with a potion is
// shown nowhere. checkSetup lines of the new rules read "<place>: rule N, the row against X: …"
// (place: a slot, "blockers" or "notes"); the blocker of an inventory row and of the two-way row is
// held there already, under the rule numbers 15 and 19. buildReadiness() reads
// VariantSummary.missingRequired of the variant it judges gear by.
// notes, in this order: VARIANT_GENERIC or SLAYER_UNKNOWN_TASK; WILDERNESS_TASK; CLASS_CANNOT_HARM; TASK_ATTRIBUTE; the
//   REQUIRED_NOTEs the table of task 8 shows, in table order; then the order of stage 2a
//   (VARIANT_REQUIRES…, ON_TASK or ON_TASK_UNKNOWN, WEAR_NOT_CHECKED, MULTI_STYLE, LABEL_MISMATCH,
//   DOES_NOT_STACK, BANK_AGE, BANK_UNKNOWN, CROSSCHECK_MISMATCH, PAGE_STALE).
// checkSetup gains rules 12 to 19 (tasks 8 and 9).
// As built (task 9):
// - Key order. VariantSummary: id, page, kind, label, tabLabel, style, source, special, partial, forced,
//   avoid, preferred, requires, missingRequired, coverage, filled, listed, weapon, isDefault.
//   SetupResult: …, inventories, required, checklist, blockers, notes.
// - forced and avoid stand only on a variant with source 'wikiGeneric' whose tab label or style names
//   "wilderness" (whole word, any case): forced with call.wilderness true, avoid without.
//   Section 11: avoid also stands on a variant with source 'wikiGeneric' whose combatClass is one the
//   row of ctx.combatClasses for a category of call.activity does not name (melee on an Aviansies
//   task); that setup's notes hold CLASS_CANNOT_HARM { cls, except? } after WILDERNESS_TASK.
// - preferred: a variant that names the Wilderness is preferred for the Wilderness alone, with
//   call.wilderness true or a call.task.location that names it. Any other variant is preferred when
//   its tab label or style holds a word of five or more letters of call.task.location. (Rule 4 of
//   task 9 preferred every variant with such a word. On the saved data the "Slayer" of "Slayer Tower"
//   would then prefer the table "Wilderness slayer cave" of `Slayer task/Abyssal demons`.)
// - checklist: also null for a skilling activity (Activity.skilling: Tempoross, Wintertodt, Zalcano).
//   Otherwise it is set for every kind of activity, a boss's included, in both modes, exactly when
//   the variant has no inventory and otherInventories() would show none for it.
// - VARIANT_GENERIC and SLAYER_UNKNOWN_TASK stand only on a variant with source 'wikiGeneric'.
//   WILDERNESS_TASK needs call.wilderness true and a name in call.task.master. TASK_ATTRIBUTE reads
//   sharedAttribute(ctx.monstersOf(activity)) and stands on every variant of a slayerTask activity,
//   the own tables of a T1 task and its example loadouts included; never on a boss or a monster activity.
// - VARIANT_DEFAULT (D19) is not given when orderVariants() over the summaries without `forced` and
//   `preferred` puts another table first. A table the task avoids stays avoided there: the first of
//   the others still reads "fits your synced bank best", as it does beside a special-purpose table.
// - checkSetup lines of the new rules: 'required lines: rule 15, the row against X: …', 'required
//   lines: rule 19: a potion is said to need a shield, and the shield slot holds <item>', 'checklist:
//   rule 16: …' (next to a wiki inventory; above inventories of the wiki page; for a skilling boss; no
//   wiki inventory and no default list), 'checklist, rule 16, line N: …', and 'variant reason: said
//   to be shown first for what the bank holds, and it is first for the task alone'. The reasons of
//   the lines and of the checklist are checked like every other reason of a result.
// - Rule 7 of task 9 needed no code: `location: wilderness` has read call.wilderness since stage 2a.
// src/shared/setup/activity.js exports hasWord(wordList, texts): whether one of the words is a whole
// word of one of the texts, in any case.
// test/shared/setup/data.js: callFor() takes `wilderness`; taskCall() takes `master` (a task of
// Krystilia's is a call with wilderness true) and `unknownName` (the task is then shown under it).
```

### 5.8 Engines, IPC, preload, smoke and dry run (tasks 2, 10, 11, 12 and 15)

```js
// src/main/engines.js
// createEngines({ datasets, store, settings, tables, yieldImpl }) → { bank, bosses, setup, chooseVariant, warm,
//                                                                    selfCheck, slayer, chooseSlayerSetup }
// List datasets: the nine of stage 2a and 'slayer-tasks' (D25); setup datasets: those and prices.
// accountDataKey(account) (D9): as in 2a, but of `skills` the level of each skill alone (no xp, no rank),
// and of the slayer section { state, key, bossUnnamed } of currentTask() with master, location and
// autoKill, and nothing else of it.
// As built the digest of a task holds one field more, `named`: whether the name is the boss the section
// names beside "Boss". resolveTask() looks such a name up in the boss table alone, so { task: 'Boss',
// bossName: X } and { task: X } have one key and can resolve to two things; without the field the cache
// would serve the one for the other. The exporter's "Boss" with "Vorkath" beside it and RuneLite's
// "Vorkath" are therefore two digests (and one task for the watcher, 5.4). A section without a task
// is { state: 'noTask', autoKill }, whatever name, master or location stands beside the amount 0.
// One function makes the call of a boss (its task context by bossOnTask with the lookups, call.task and
// call.wilderness when the boss is the account's task or a choice of it, kcOf): the row of the boss list,
// setup() and selfCheck() all go through it, so a row and the setup behind it are built from one call.
// As built that function makes the call of every activity (callOf), by one rule: call.task and
// call.wilderness are set exactly when the task context is on task by the account's own task. For a
// boss that is the task's boss, a boss among its choices, and a boss that shares a strategy page with
// one (Dagannoth Rex and Supreme on a Dagannoth task); the switch "I am on a Slayer task for this boss"
// sets neither. call.task is one object per account: { name, tier, master, location, unknownName },
// name the category of a category task, the name of the boss that opens for a boss task, the raw name
// of a task without data; tier that of the task: 'boss' for a boss task, the tier of its category for
// a category task, also on a boss that task counts for (Vorkath on a Blue dragons task: 'T2').

// slayer(accountId) → SlayerView | null (no such account)
// SlayerView {
//   accountId,
//   state: 'noSection' | 'noTask' | 'bossUnnamed' | 'task',
//   source: string|null, at: ms|null,          of the slayer section; null without one
//   points: int|null, streak: int|null,
//   unlocks: [string]|null,                    the keys of slayer.unlocks that are true, sorted; null when not known
//   task: null | {
//     name, amount: int|null, initialAmount: int|null, master: string|null, location: string|null,
//     tier: 'T1'|'T2'|'T3'|'T4'|'boss'|null,   null: the task is no boss task and the monsters dataset has
//                                              no copy (D35); `missing` then names 'monsters'
//     category: string|null,                   null for a boss task, for T4 and without a tier
//     wikiPage: string|null,
//     activityId: string|null,                 the task's own activity: slayer:<category>, slayer:unknown or
//                                              boss:<key>; null without a tier
//     choices: [{ id: 'generic'|activityId, activityId, label, kind: 'task'|'boss'|'monster' }],
//                                              [] when there is nothing to choose; else the task's own entry
//                                              first (id 'generic'), then the bosses and special monsters
//     opens: string|null,                      (section 12) the activity the task opens on: the wiki's own
//                                              table for it where that is a choice, else activityId
//     shown: string|null,                      the activity the view asks the setup of: the stored choice
//                                              when it is one of `choices`, else opens
//     monsters: [{ page, combatLevels: [int, int]|null, slayerLevel: int|null, attributes: [string]|null }],
//                                              the entry's monsterPages; [] for a boss task and T4
//     canLag: boolean },                       the task came from the RuneLite config
//   missing: [datasetName] }                   the list datasets with no copy
// Put together on every call from the account as it is: amount, points and streak are never cached.
// As built (task 10):
// - task is null in the states 'noSection' and 'noTask'. In the state 'bossUnnamed' it is the task as
//   the account holds it (name "Boss", the amounts, master, location, canLag) with tier, category,
//   wikiPage, activityId and shown null, no choice and no monster: `missing` does not name 'monsters'
//   there. A reader tells the two tasks without a tier apart by `state`.
// - name is TaskState.name: the task as the account holds it, tidied; for the exporter's boss task the boss.
// - A boss task: wikiPage is the wiki page of the boss that opens; the choices are made from the boss
//   table alone (one per strategy page, labelled '<boss name> (boss): wiki setup', kind 'boss'), also
//   where the gear tables hold none of the pages; the setup of such a choice then has result null.
//   Section 11 (m4): a task several rows carry is told to its setups (SetupCall.task.name) under the
//   task's own name, resolved.taskName ("Dagannoth Kings"), and where those rows share one strategy
//   page wikiPage is that page ('Dagannoth Kings/Strategies'). bossOnTask() names such a task the same
//   way (taskName "Dagannoth Kings" for each king, "Venenatis" for Spindel), so ON_TASK says it.
// - canLag is true for every source but 'exporter', as taskMoment() has it (5.4).
// - monsters is the entry's own list (shared with the catalogue; read-only).
// - A task whose entry of the Slayer catalogue cannot be built rejects slayer() and the setup of the
//   task with the fault. The boss list is not held up: for its calls such a task is one without a tier,
//   said in the log as 'Could not read the Slayer task: <message>' (once per build of the account).

// setup(accountId, { activityId, variantId, onTask, monster }) → SetupView | null
//   activityId: boss:<key>, slayer:<category>, slayer:unknown or monster:<slug>. null for an id of none.
//   The task context of a slayer: or monster: activity is the account's own: onTask true when the account's
//   resolved task is a category of activity.categories (taskName the category as shown, category set), and
//   for slayer:unknown when the account's resolved task is of kind 'unknown' (taskName its raw name,
//   category null; D35); false for another task or none; 'unknown' without a Slayer section, for an
//   unnamed boss task and for a task of kind 'noData'. The switch `onTask` counts for a boss activity only.
//   call.task is set when the activity is the account's task's own, or one of its choices; else null.
//   monster counts only for a slayerTask activity, and only when it is a page of entry.monsterPages.
//   SetupView.activity.kind is 'boss' | 'slayerTask' | 'monster'; taskSwitch is false unless kind is 'boss'.
//   As built: an id is taken as the catalogue writes it ('slayer:Blue Dragons' is no activity). A task
//   whose setup cannot be built (no gear tables, no equipment data, no general page) is still an
//   activity: the view has activity { id, kind: 'slayerTask', title: the category, pages: [] } ('Unknown
//   task' for slayer:unknown) and result null, as for a boss without a setup; a monster: id whose page
//   cannot be built is null. A false task context names the account's task as it holds it
//   (TaskState.name), null without a task. Summaries and results are kept per picked monster; a monster
//   that does not count reads as none. A boss's setup builds the call and the summaries of that boss
//   alone (kept for its row); a boss whose call or summaries threw rejects with '<key>: the row could
//   not be built: <message>', while one whose readiness alone threw still has its setup.
// chooseVariant(accountId, activityId, variantId): for every kind of activity.
// chooseSlayerSetup(accountId, choice) → Promise<boolean>
//   choice: 'generic' or an activity id. true when the account has a task, the choice is one of the
//   SlayerView's choices and manual.slayerVariant[<task key>] holds it afterwards.
//   As built: a choice is compared with the `id` of a choice, so the task's own activity is chosen as
//   'generic' and never by its activity id; a task without choices refuses 'generic' too.
// bosses(accountId): BossRow gains  onTask: true | false | 'unknown'  (bossOnTask with the lookups of 5.4).
//   As built: onTask is the last key of a row. `missing` and `dataAt` of the list name 'slayer-tasks'
//   with the other list datasets (ten in all).
// selfCheck(accountId, { scope = 'all' } = {}): as before, and then the account's current task: its own
//   activity and every choice, the bosses among them, each built by the call setup() makes for it (on task,
//   with call.task and call.wilderness), every variant, both modes, with lines
//   "<activity id> <variant id> <mode>: …" as for a boss. scope 'task' checks the current task alone and
//   leaves the pass over all bosses out.
//   As built: with scope 'all' an activity of the task that the pass over the bosses has checked is not
//   checked again (it was checked with the same call). An activity of the task whose summaries throw is
//   the line '<activity id>: the setups could not be built: <message>'; for a boss it is the line of its
//   row, said once. scope 'task' builds no row of the boss list. Any other scope reads as 'all'.
```

```js
// src/main/ipc.js — CHANNELS gains
//   slayerGet:    'gs:slayer:get'       no argument                  → SlayerView | null (no active account)
//   slayerChoose: 'gs:slayer:choose'    { accountId, choice }        → true | false
// and three arguments change:
//   accountSetManual: { accountId, patch }                           (was the patch itself)
//   setupChoose:      { accountId, activityId, variantId }
//   setupGet:         { activityId, variantId: string|null, onTask: boolean, monster: string|null }
// Checks: accountId a string of 1..200 characters. activityId matches
//   /^(?:boss|monster):[a-z0-9-]{1,80}$|^slayer:[a-z0-9 ]{1,80}$/ ; choice is 'generic' or such an id;
//   monster is null or a string of 1..120 characters. A call whose accountId is not the active account
//   changes nothing and answers null (accountSetManual) or false.
//   As built: `monster` must be written out; an argument without it (as stage 2a sent it) is a TypeError,
//   like one without variantId or onTask. setupChoose takes the same three kinds of activity id.
// EVENTS gains  slayerTaskChanged: 'gs:event:slayer-task-changed'
// Payload { accountId, kind: 'new'|'done',
//           task: { name, amount: int|null } | null,     null for 'done'
//           previous: { name } | null,
//           canLag: boolean,
//           open: boolean,                                kind 'new', not canLag, settings.slayerAutoOpen
//           reasons: [Reason] }                           'new': SLAYER_TASK_CHANGED, then SLAYER_LAG when canLag; 'done': SLAYER_TASK_DONE

// src/preload.js — window.gearscape
//   slayer:  { get(), choose(choice, accountId) }
//   setup:   { get(activityId, variantId, options), choose(activityId, variantId, accountId) }
//            options: { onTask?: true, monster?: string }
//            As built: get() always sends `monster`: the text of options.monster, else null.
//   account: { get(), setManual(patch, accountId) }
//   on('slayer-task-changed', cb)

// src/main/slayerWatch.js
export function createSlayerWatch({ settings, emit }) // → { observe(account, syncState) }
// observe: account is the active account or null; syncState is sync.state(). It emits
// 'slayer-task-changed' at most once per call, and nothing while syncState.cycles is 0, for the first
// account it sees and for the first call after another account became active (D8). For every event it
// writes one line to the console that names the kind, the source and whether the view is asked for, and
// neither the task nor the account.
// As built (task 12):
// - settings is the app settings ({ get() }); slayerAutoOpen is read when the task changes, and only the
//   stored `true` asks for the view. A TypeError without settings.get or without emit.
// - The line: 'slayer task change: <new|done>, <exporter|runelite|another source>, <opens|does not open>
//   the view'. The source is text from an account file: any but the two is written as 'another source'.
// - 'done': task null, previous { name }, canLag that of the section as it stands now, open false, and
//   never SLAYER_LAG. 'new' after no task: previous null. task.amount null where it is not known; the
//   reason then has no amount (5.3).
// - The baseline moves before the event is sent. A sink that throws is caught and written to the
//   console as 'Slayer task change was not delivered: <message>'; the line of the event is then not
//   written, and the event is not sent again.
// - A syncState whose `cycles` is no whole number above 0 is one before the first cycle.

// src/main/sync/exporter.js (task 12)
export async function readExporterSnapshots(runeliteDir, { cache = null } = {}) // → { snapshots, schemaError, read }
// cache: a Map the caller keeps, file name → { mtimeMs, size, parsed }; anything else is no cache.
// read: the files whose text was read in this call. As built an entry is kept only for a file that gave
// a snapshot, or the answer that its schema is not supported (so that message needs no second read). A
// file that is empty, is no JSON or is no snapshot has no entry and is read on every call. The stamp of
// an entry is taken before the file is read. Without the folder the cache is emptied.

// src/main/sync/index.js (task 12)
// createSync(…).start() sets two intervals: the cycle (20,000 ms) and then the exporter check (5,000 ms);
// stop() clears both. The callback of the check answers the check it started, a promise that never
// rejects, or null when it started none.
// As built, beyond D10: a check also does not start while select() or addByRsn() is settling the active
// account. Both wait for a check in flight (addByRsn() after it has asked the hiscores) and hold the next
// one off until they have answered. Waiting alone left a gap: a check could start between the stored
// choice and the switch. A select() of an id the store does not know waits for nothing.
// A check that fails outside a provider is written to the console as 'Exporter check failed: <message>'.
// A check sets providers.exporter as a cycle does, also when it sends no sync-status.

// src/main/smoke.js (task 15, D37)
export const SMOKE_STEP_CHANNEL = 'gs:smoke:step'
export const SMOKE_STEPS   // ['new-task', 'new-task-quiet'], frozen
export function smokeTaskSection(step, at) // → { value, at, source: 'exporter' }: the Slayer section the step
//   stores. 'new-task': Banshees, 140 of 140. 'new-task-quiet': Trolls, 87 of 130. RangeError for another step.
// The channel is no part of CHANNELS. src/main/index.js handles it only in a seeded smoke run, for the
// app's own window: it waits for one finished sync cycle, then ('new-task-quiet' only) stores
// slayerAutoOpen false, then hands the section to the account store as a sync does. → true.
// src/preload.js — window.gearscape.smokeStep(step) invokes it. Outside a seeded smoke run nothing
// answers, and nothing calls it.
// As built (task 15):
// - The value of a step's section has the fields and the order parseExporterSnapshot() gives a task
//   that is on: { task, amount, initialAmount, location: null, points: 0, streak: 0, bossName: null,
//   master: null, unlocks: {}, autoKill: {} }; a new object on every call.
// - The handler is two functions of smoke.js, so that it is tested without Electron:
export async function runSmokeStep({ sync, store, settings }, step, now = Date.now) // → true
//   RangeError for a step that is none of SMOKE_STEPS, before anything is done; after the cycle,
//   Error 'smoke step <step>: the run has no active account' without one, and nothing stored. The
//   partial is { rsn, sections: { slayer } } for an `rsn:` id, else { accountHash, rsn, sections }.
export function registerSmokeSteps({ ipcMain, isTrustedSender, sync, store, settings })
//   ipcMain.handle(SMOKE_STEP_CHANNEL, …): Error 'untrusted sender' for another window, then runSmokeStep.
//   src/main/index.js calls it once, in the seeded block of onReady, and names the channel nowhere
//   (test/shell.test.js holds it to that). createServices() answers store and settings besides.
// - window.gearscape.smokeStep is callWith(SMOKE_STEP_CHANNEL): exactly one argument is sent.
export async function seededRunProblems({ sync, engines, settings }) // → [string]
//   Gains `settings`. Right after the cycle, before the boss list (and before the page has opened a
//   view whose smoke steps change the mode), it asks engines.slayer() and engines.setup(id, { activityId:
//   task.shown, variantId: null, onTask: false, monster: null }) once per mode, storing setupMode for each
//   and putting back the mode it found, also when a setup throws. Its lines, before those of the list:
//   'the seeded run shows no Slayer task' (alone: no state 'task', or no text `shown`); 'the seeded Slayer
//   task is <tier>, not T2'; 'the seeded Slayer task offers no choice' (no choice but 'generic'); per mode
//   'the Slayer setup has no result in <mode> mode' (alone for that mode), 'the Slayer setup was asked
//   for in <mode> mode and came in <other> mode' (alone), 'the Slayer setup does not open on a general
//   table in <mode> mode' (the summary with isDefault is not 'wikiGeneric'), 'the Slayer setup has no
//   checklist in <mode> mode'; in bank mode 'the Slayer setup has no required line in bank mode' and
//   'the Slayer setup wears no required shield in bank mode' (slots.shield.reason is not REQUIRED).
// - The page's side (src/renderer/index.js, smokeTaskChanges(), after the views' own steps and only
//   while the store holds an account): each check is polled every 50 ms for up to 5,000 ms. Step 1 is
//   met when the router and the loader both show 'slayer', its SlayerView and its .task-name both name
//   Banshees, and #banner holds no element. Step 2: #banner holds [data-action="open-slayer"] and the
//   Dashboard is still on screen; then a click() on that button (the page's own listener and the global
//   action), and the Slayer view with Trolls of tier T1 and an empty #banner. The renderer may not import
//   src/main, so the two names and the tier are written there as well.
// scripts/smoke-profile.mjs (task 15)
export const SMOKE_SLAYER_TASK   // frozen: the value of the seeded Slayer section, from the exporter:
//   { task: 'Blue Dragons', amount: 87, initialAmount: 130, location: null, points: 0, streak: 0,
//     bossName: null, master: null, unlocks: {}, autoKill: {} }  ("Blue Dragons" is the exporter's name)
// fixtureRaw(): pages are the 12 golden and the 5 Slayer gear pages, bucketRows those of both. The two
//   tests of the boss pass in test/scripts/dryRunReport.test.js that pin counts of the 12 golden pages
//   seed their cache from goldenRaw(); slayerRaw() is fixtureRaw().

// scripts/dry-run.mjs (task 11), as built
export const SLAYER_BUDGETS_MS   // { slowestView: 50, slowestSetup: 100, kill: 50 }, frozen
export function slayerRuns({ runeliteNames, exporterNames, bossTaskNames, krystiliaCategories, monsterRows, table })
// table: slayer-required-items.json; the runs (f) to (i) are read from its rows. monsterRows: [MonsterRow];
// the categories of (d) are the ones its rows carry, as the monsters dataset lists them, without "Bosses".
// → [{ label, section: { value, source }, monster: string|null, diaries, openQuests: [string], expect }] :
//   every run of the Slayer pass, in a fixed order. label: the kind of run, in the order (a) to (j):
//   'runelite' | 'exporter' | 'bossForm' | 'category' | 'krystilia' | 'monster' | 'place' | 'exempt' |
//   'openQuest' | 'leftOverBoss'. section.value: a whole Slayer section as the source writes one (the
//   RuneLite config knows no boss, master or unlocks). diaries: the value of the diaries section, over
//   the areas the table's exemptions name: no diary done but in an 'exempt' run. expect: { name, state:
//   'task' | 'bossUnnamed' }; the name is the task's, and the boss beside it only where the task is "Boss".
export function slayerRunInput(saved, tables, monsterRows)
// → the argument of slayerRuns() over the saved data: saved.rlTaskNames, saved.exporterTaskNames, the
//   boss-task names of tables.bossKeys (each once), the categories with a row Krystilia assigns, the rows
//   and tables.slayerRequiredItems.
export function syntheticAccount(bankName, at, more = undefined)
// more: what testAccount() takes as its third argument. A new account on every call, built from an empty one.
export async function measureSlayerPass({ cache, tables, bankName, runs })
// → { stats, problems }. problems: one line per fault, for a log (a line names the run). stats:
//   { runs, tiers: { boss, T1, T2, T3, T4, none }, wrongName, wrongShown, setups: { built, offTask, threw },
//     bossFormsDiffer, violations, required: { applied, missing, notReported, notJudged }, noActivity,
//     sharedAttribute, attributesFromBucket: 1|0|null, requests, ms: { slowestView, slowestSetup, kill } }
//   tiers.boss also counts the bare "Boss" that came out as bossUnnamed, as the run expects; tiers.none
//   is a task that should have a tier and has none. setups.threw counts every call into the engines
//   that threw (a view, a setup, a self check). ms.kill is null when the kill did not reach the view
//   (one less to kill) and the setup (built anew), or no setup was on screen.
//   One instance of the engines serves the whole pass; every run has an account of its own under one id.
// The three functions below live in scripts/dry-run-required.mjs, which imports nothing of the app but
// sectionValue(); scripts/dry-run.mjs exports them as well.
export function requiredCheckData(tables, values)
// → data: { table, classes, sets, bossKeys, equipment, aliases, itemRows, monsterRows }: the tables
//   slayerRequiredItems and consumableClasses, the sets of itemConditions and the boss table, and of the
//   dataset values the equipment rows, the alias file, the rows of the item index and the monster rows.
export function requiredCheck({ view, run = null, account, data })
// → { applied, missing, notJudged, notReported, problems: [string] }: the script's own check of the
//   required items of one setup (task 11 rule 5). run: of the Slayer pass, for the monster it picked;
//   null in the boss pass. A line of problems begins "row <id>: ". It reads the bank (every item
//   section, without the ids marked unusable), the quests, the diaries and the location of the task
//   from the account's sections, works out from the id and title of view.activity, the boss table and
//   the monster rows which rows apply, and never calls requiredFor(), buildRequiredIndex() or an item
//   index. Besides rule 5: a setup that picks nothing (Recommended, an example loadout) is checked for
//   its blockers, its lines and the REQUIRED_NOTE of every worn, set and weapon row that counts; a
//   setup without a result or built for an unknown bank has no row to judge.
export function requiredProblems({ view, run = null, account, data }) // → requiredCheck(…).problems
// measureDryRun() runs the check over every setup of the boss pass: stats.required has the four counts,
// and its lines stand among `problems`. dryRunReport(stats) prints them ("required rows applied",
// "… reported missing", "… not reported", "weapon rows not judged") and, when stats.slayer holds the
// stats of measureSlayerPass(), the lines of the Slayer pass, each beginning "slayer". dryRunVerdict(stats)
// fails on stats.required.notReported and on every condition of task 11 rule 6 over stats.slayer.
// With --account the Slayer pass is left out: it feeds accounts of its own with a synthetic bank.
```

### 5.9 Renderer (tasks 13 and 14)

```js
// src/renderer/index.js
//   navigate(id, patch?)   patch: an object merged into the view's own state before it loads (D23)
//   The handler context gains nothing; ctx.navigate takes the same second argument.
//   Global actions gain 'open-slayer' (removes the banner, navigates to the Slayer view) and
//   'dismiss-banner'. The store gains `banner`: the payload of the last slayer-task-changed that was not
//   opened, or null.
//   In a smoke run with an active account, after the views' own steps: the two task changes of D37.
// src/renderer/frame.js
export function bannerAfter(payload, { banner, viewId, accountId })   // → { banner, open: boolean }
//   What a slayer-task-changed payload does to the banner: nothing for another account than the one on
//   screen; { banner: null, open: true } when payload.open; no banner while the Slayer view is on screen;
//   else the payload is the banner (D24).
export function taskBanner(banner, now)   // → markup for the banner element; '' for none

// src/renderer/components/taskCard.js
export function taskCard(view, now, { setupButton = false } = {}) // → markup for a SlayerView; '' for none
// The four states of §11.7 and the task: name, "<amount> of <initialAmount> left", master, location, the
// tier in words (no line for a task without a tier), points, streak, the unlocks, the freshness chip of
// the section, SLAYER_LAG when task.canLag. setupButton: a button with data-action 'open-slayer', drawn
// only for a task that has an activity.
export const TIER_LABELS   // { T1: 'Task setup from the wiki', T2: 'General setup; boss or monster setups can be chosen',
                           //   T3: 'General setup', T4: 'No data for this task', boss: 'Boss task' }, frozen

// src/renderer/components/setupPanel.js
//   A summary with source 'wikiGeneric' carries the badge "wiki general". The on-task switch is drawn for
//   view.activity.kind 'boss' only. New blocks, in this place: after the slots and "Carry", the block
//   "Required for this task" (view.result.required, one line per entry with its reasons); the inventories;
//   where result.checklist is set, in the place of the inventory, the checklist as a list under its
//   heading reason. No grid is ever drawn for a checklist.

// src/renderer/views/slayer.js
export default { id: 'slayer', title: 'Slayer', reloadOn: ['data-status'],
  load(api, state),      // → { slayer: SlayerView|null, setup: SetupView|null, setupFailed: boolean }
  render(data, state),   // state: { now, accountId?, taskName?, monster?, expanded?, inventoryTab? }
  actions: { 'setup-mode', 'setup-variant', 'setup-toggle', 'setup-unusable', 'setup-inventory',
             'slayer-choose', 'slayer-monster' },
  inputs: {},
  smoke(getContext) }
// src/renderer/views/dashboard.js
export default { id: 'dashboard', title: 'Dashboard', reloadOn: ['data-status', 'sync-status'],
  load(api, state),      // → { account, slayer: SlayerView|null, list: BossListView|null,
                         //     slayerFailed: boolean, listFailed: boolean }
  render(data, state), actions: { 'open-ready-boss' }, inputs: {} }
// As built (task 14):
// - load() asks the three calls in parallel. A slayer.get or bosses.list that throws is logged
//   and answered with null and its flag set, so that one part cannot take the first view of the
//   app with it (the boss list is not held up by a Slayer fault, as in the engines); an
//   account.get that throws fails the load as a whole.
// - render(): no account → the empty state "No account" with "Go to Account". Else a .stack of
//   the header (.profile-header-card.dash-header: avatar, name with the mode badge of the Account
//   view, "Combat level: …", the total level; a dash for a level that is not known), the task
//   card (taskCard(view, now, { setupButton: true }); a note when slayerFailed), and the card
//   "Ready bosses" (.card.dash-ready): listNotices(list) of the Bosses view, then the ready rows
//   (.ready-bosses of .boss-row: name, ladder tier badge, the reason line of stateReason, the
//   button "Setup"/"Details" with data-action 'open-ready-boss' and data-boss), or
//   <div class="ready-none">No boss is ready yet.</div>; a note when listFailed. Section 11: the
//   line of ready-none says that it is not known where rows are (finding 4), and a task without a
//   tier for want of wiki data has slayerNotice(view) of views/slayer.js above its card (m9),
//   exported for that. A SlayerView or
//   a list whose accountId is not the header's account is not drawn (an answer of the moment
//   another account became active; the next load brings the right one).
// - 'open-ready-boss' opens only a ready row of the list on screen, with
//   ctx.navigate('bosses', openBossPatch(list.accountId, key)).
// src/renderer/views/index.js
export const VIEWS   // [dashboard, account, bank, bosses, slayer, settings]
// As built (task 13):
// - taskCard: <section class="card task-card"> with the title "Slayer task" and the freshness chip of
//   the section (none for 'noSection'); .task-name, .task-left ("87 of 140 left"), .task-tier, stat
//   boxes Master and Location (only where known), Points and Task streak (a dash where not known), and
//   .task-unlocks ("not known" for unlocks null, "none" for []). The states 'noTask' and 'bossUnnamed'
//   show points, streak and unlocks too. "Open setup" is a .btn-primary with data-action 'open-slayer'
//   in .task-actions, for state 'task' with a text activityId. '' for a state that is none of the four,
//   and for 'task' or 'bossUnnamed' without a task.
// - Section 11 (m7): taskCard(view, now, { setupButton = false, wiki = null }); wiki { label, url } adds
//   the button "Open <label> on the wiki" (.btn.btn-sm, data-action 'open-external') to .task-actions,
//   for the same tasks. The Slayer view passes the page of the monster picked, else task.wikiPage,
//   labelled without "Slayer task/" and with "/Strategies" as " strategies"; the lone .slayer-wiki is
//   gone. The row of choices .slayer-choices is a track of theme.css like .setup-modes. A monster row's
//   picker reads "Pick", with the aria-label "I am killing <page>".
// - setupPanel: the block "Required for this task" stands after "Carry" and before the example
//   loadouts; its lines are <li class="req-line"> in <ul class="req-lines">, the conditional ones after
//   the plain ones under "Only for some monsters of this task". The checklist is drawn only where the
//   variant has no inventory, as the block "Inventory": the heading reason, then <ul class="checklist">.
//   The block is drawn for every kind of activity that has lines, so the Bosses view shows it too
//   (Vorkath: the line against dragonfire).
// - Slayer view: load() sends { monster } with the picked monster only when it is a page of
//   task.monsters, else null. 'slayer-choose' sends only an `id` of task.choices and drops `expanded`
//   and `inventoryTab`; 'slayer-monster' takes '' or a page of task.monsters. The setup is drawn only
//   while setup.accountId is the SlayerView's and setup.activity.id is task.shown.
// - test/renderer/views/samples.js: slayerViewFor(category, options), slayerSetupViewFor(category,
//   options), slayerSample(kind) over SLAYER_KINDS, and FRESH_INSTALL().slayer.
// src/renderer/views/settings.js — gains the input 'slayer-auto-open' (a checkbox). Since task 2 its
//   load() answers one field more, `accountId: string|null`: the id of the account account.get()
//   answered with, null for none. 'clear-unusable' sends it, and sends nothing without one.
// src/renderer/views/bosses.js — since task 2 'setup-variant' and 'setup-unusable' send the accountId of
//   the SetupView in ctx.data.setup, and do nothing while that holds no setup with an account id.
//   Since task 14 a row whose onTask is true carries <span class="badge badge-gold">On task</span> in
//   its head, after the state and the tier badge; and two named exports:
export function openBossPatch(accountId, key)
//   → { accountId, open: key, onTask: undefined, expanded: undefined, inventoryTab: undefined }: what
//   a navigation merges into the view state to open one boss of an account's list. load() drops
//   `open` whenever the state's accountId is not the list's, and a state the view never loaded has
//   none, so a patch of `open` alone (as task 14 rule 3 first had it) was dropped on the first visit.
//   The patch names the account and clears every field load() ties to an account.
export function listNotices(list)   // the notices above the list (missing datasets, rows that failed)
// src/renderer/index.js, as built (task 14): the store's `account` carries `id` beside rsn and
// combatLevel (the account on screen for bannerAfter). The banner is written into #banner by the
// frame's render on every store change, outside #content. 'account-changed' removes a banner whose
// accountId is not the payload's activeId. A payload that asks for the view navigates to 'slayer', or
// reloads it when it is on screen.
// src/renderer/frame.js, as built: taskBanner() is '' also for a banner whose reasons give no
// sentence. Markup: <div class="note-box task-banner" role="status">, the reason list, then
// <div class="task-banner-actions"> with "Open setup" (btn btn-sm btn-primary, kind 'new' only) and
// "Dismiss" (btn btn-sm).
```

---

## 6. Review Focus

The failure modes a user of this stage would meet. Each is pinned to the task that must test it, by the name of the test. Rows R26 to R34 came out of the review of this plan.

| # | Failure | Task | Test that must exist |
| --- | --- | --- | --- |
| R1 | A boss task arrives as the name "Boss" with the boss in another field (the exporter), or as the boss's own name (RuneLite), and the app shows an unknown task, the wrong boss, or two different things for the two sources. | 4, 10, 11, 13 | `resolveTask: "Boss" with the boss in bossName is that boss`; `resolveTask: RuneLite names the boss as the task`; `resolveTask: "Boss" without a boss name is bossUnnamed, not an unknown name`; `engines: a boss task of the exporter opens the boss on task`; `engines: the same boss task from the RuneLite config opens the same activity`; `slayer view: a boss task without its boss shows no setup`; the dry run prints "slayer boss tasks that differ between the two forms: 0" |
| R2 | A task name the alias table has never seen breaks the view, or is guessed at. | 4, 10, 11, 13 | `resolveTask: a name nothing matches is unknown and keeps its spelling`; `resolveTask: every name of RuneLite's list and of the exporter's list resolves`; `engines: an unknown task name shows slayer:unknown with its raw name and is logged once`; `slayer view: a T4 task shows the raw name and the general setup`; the dry run prints "slayer runs by tier T4: 0" |
| R3 | A T2 task silently shows a boss's table (a Blue dragons task opens on Vorkath, a Cows task on Brutus). | 6, 10, 11, 13 | `catalogue: Blue Dragons is T2: the five general tables, and Vorkath as a choice`; `engines: a Blue dragons task shows the general setup and offers Vorkath`; `engines: a stored choice that is no choice of the task is ignored`; `slayer view: a T2 task offers the general setup and each boss, and marks the one shown`; the dry run prints "slayer runs that show another activity than their own: 0" |
| R4 | A required item is missing while the setup looks complete: eleven filled slots and no word about the earmuffs. | 8, 9, 11, 13 | `slayer setup: on a Banshees task the edge bank has a blocker and still a head`; `requiredLines: the Grotesque Guardians list the rock hammer`; `setupPanel: a missing required item is a line among the blockers`; `readiness: a missing required item is a caution, not a lock`; `checkSetup: each new rule fails on a doctored result`; the dry run's own check prints "slayer required rows not reported: 0" |
| R5 | A Slayer helmet is not picked although the account is on the task (the task reached its category through an alias, came from the RuneLite config, or has a name the app does not know), or is picked for a task the account is not on. | 8, 10, 11 | `slayer setup: on a Trolls task nothing is required and the mid bank wears the Slayer helmet (i) as the wiki's first choice`; `engines: on a Kalphites task from the RuneLite config the general setup wears the Slayer helmet (i)`; `engines: a Slayer setup asked for while the account is on another task is built off task`; `engines: the setup of an unknown task is built on task`; invariant 7, as task 8 words it, over every Slayer fixture activity; the dry run prints "slayer setups built off task: 0" |
| R6 | The view switches by itself minutes after the task was given. | 12, 14, 15 | `watch: a new task from the RuneLite config never asks for the view and carries the sentence about the delay`; `watch: with slayerAutoOpen off nothing asks for the view`; `bannerAfter: open asks for the Slayer view and leaves no banner`; the second task change of the seeded smoke run |
| R7 | The banner fires when the app starts, or when another account becomes active. | 12, 14 | `watch: nothing is sent before the first cycle of the session`; `watch: the first value after the first cycle is the baseline`; `watch: the first value after another account became active is the baseline`; `bannerAfter: a payload for another account changes nothing` |
| R8 | A task finishes: the old setup stays on screen, or the app jumps somewhere. | 4, 12, 13, 14 | `currentTask: … a task with amount 0 is none …`; `taskChange: none to a task is new; one task to another is new; a task to none is done`; `watch: a finished task sends SLAYER_TASK_DONE and never asks for the view`; `taskBanner: a finished task shows its sentence and no "Open setup"`; `slayer view: … no task` |
| R9 | No Slayer data was ever synced, and the app says "no task" or shows a zero. | 10, 12, 13, 14 | `engines: slayer() without a Slayer section says noSection`; `taskMoment: no section is not known; …`; `slayer view: … not synced`; `dashboard: the four Slayer states read as in the Slayer view`; `taskCard: an amount that is not known is a dash, never 0` |
| R10 | A Wilderness task from Krystilia opens on a setup for outside the Wilderness; or a task that is not hers opens on the Wilderness table. | 9, 10, 11 | `orderVariants: Krystilia's task opens on "Ranged (Wilderness Slayer)" and the setup says why`; `orderVariants: the general Wilderness table is never first off a Wilderness task`; `engines: Krystilia's task opens on the Wilderness table; the same task without a master does not`; the runs (e) of the dry run |
| R11 | The same task is assigned twice in a row and nothing is brought up. | 12 | `taskChange: the same task with a lower amount is nothing, with a higher amount it is new`; `watch: the same task with a higher amount is a new task` |
| R12 | With the exporter read every five seconds, every kill rebuilds the boss list and every setup, and the window stutters. | 10, 11 | `accountDataKey: new experience, a new amount, new points and a new streak give the same key; …`; `engines: new experience and a lower amount rebuild nothing`; `engines: a kill that also changes an inventory stack rebuilds the one setup on screen and no boss row`; `engines: experience alone changes no row and no setup`; `engines: slayer() and a Slayer setup build no row of the boss list`; the dry-run budget "a kill", which stores new experience, a lower amount and a changed inventory stack |
| R13 | The five-second check reads a file the plugin is writing and then never reads it again, or runs into a sync cycle. | 12 | `exporter: a file that could not be parsed is tried again on the next call`; `sync: no five-second check without a RuneLite window, without the exporter folder, before start() and while a cycle is in flight`; `sync: a cycle that falls due during a check starts when the check has ended`; `sync: select() during a five-second check waits for it and changes no baseline` |
| R14 | A view drawn for one account stores a choice, a mark or a picked monster for the next. | 2, 10, 13 | `ipc: setManual and setup:choose change nothing for an account that is not the active one`; `ipc: slayer:choose refuses another account and a malformed choice, …`; `slayer view: slayer-choose and a stored variant name the account`; `slayer view: a new task or another account drops the picked monster and what was expanded` |
| R15 | A task name, master or location from the exporter's file reaches the page or a log unescaped, or is of any length. | 4, 12, 13, 14 | `tidyTaskName: caps a name at 80 characters`; `watch: the payload survives structuredClone, and a task name is at most 80 characters`; `watch: every event is logged in one line that names neither the task nor the account`; `taskCard: a hostile task name, master and location are escaped`; `taskBanner: nothing for no banner; a hostile task name is escaped`; `slayer view: hostile names are escaped` |
| R16 | A weapon that is strong against dragons, demons or kalphites is worn where the monsters are none of those, because the wiki ranks it high on other pages or lists it in the general table. | 3 | `select: a dragonbane weapon does not fill the weapon slot where no monster is a dragon`; `conditions: on a generic variant the wiki's listing does not answer for the monsters`; `invariants: no weapon with an attribute row is worn as a fill unless every monster of the activity has the attribute` |
| R17 | GearScape's default list passes for a wiki inventory, or tells the player to bring something no data backs. | 9, 13 | `setupPanel: the checklist is a list under its heading and never a grid`; `reasons: INV_CLASS_FOUND and INV_CLASS_NONE name the class by its noun`; `genericChecklist: it never adds an antifire potion of its own`; `buildSetup: a boss variant with a wiki inventory has no checklist; Zulrah, whose inventories stand below as examples, has none either` |
| R18 | Unknown is turned into yes or no: a diary that is not synced counts as not done, a quest that is not known as finished, an unknown bank as empty, a light source as not found, an auto-finish unlock as not bought. | 8, 9, 11 | `requiredFor: … a row is gone for an account with the elite Kourend & Kebos diary, and stays when the diaries are not synced`; `requiredFor: the Sourhogs row counts a Slayer helmet only for an account that has finished the quest`; `slayer setup: a Hydras task without the boots says that they are not needed with the elite diary`; `buildSetup: with an unknown bank nothing is called missing`; `requiredLines: a light source is a reminder: no count, no status, no blocker`; `requiredLines: the unlocks of an account without the exporter are not known, and nothing is said of them`; the runs (h) and (i) of the dry run |
| R19 | A required shield is locked in and a two-handed weapon is worn with it; or a locked slot that is no shield takes the two-handed weapon away. | 8 | `slayer setup: a Basilisks task locks the Mirror shield and passes over two-handed weapons`; `slayer setup: a locked cape leaves the weapon walk alone`; rule 14 in `checkSetup: each new rule fails on a doctored result` |
| R20 | The boss list and the setup behind it disagree: about a missing required item, about the weapon, about the task. | 8, 10 | `summariseVariants and buildSetup pick the same items for every Slayer fixture activity`; `summariseVariants and buildSetup agree on what is missing`; `engines: the boss list names a missing required item among the cautions of its boss`; `engines: the row of a boss and its setup agree when the boss is a choice of Krystilia's task` |
| R21 | An id that came from the page reaches the engines unchecked: an activity of another kind, a monster of another task, a choice the task does not offer. | 10 | `ipc: setup:get takes the three kinds of activity id and refuses any other`; `engines: a picked monster counts only when it is a monster of the task`; `engines: chooseSlayerSetup refuses an activity the task does not offer, and any choice without a task` |
| R22 | A table for one phase or one part of a fight opens as the setup of a boss. | 2 | `variant rules: the words mark a table for one phase or one part of a fight`; `orderVariants: a table for one part of a fight is not first while a whole table for everyone exists` |
| R23 | On a first start without a connection the Slayer view or the Dashboard breaks, shows an empty setup as if it were one, or blames the task's name for data that was never downloaded. | 6, 10, 13, 14 | `catalogue: without the general page a T3 entry has no activity and a T1 entry still has its own`; `engines: without slayer-tasks …`, `… without gear-tables …`; `engines: without monsters a task is shown without a tier, is not called unknown and is not logged; a boss task still opens its boss`; `slayer view: a task read without monster data shows the card and the notice for the missing data, …`; the fresh smoke pass |
| R24 | A test, a smoke run, the dry run or a dev script talks to the wiki unasked. | 3, 11, 15 | `fetch-3a: sends nothing without --yes`; the seeded smoke pass reports zero outbound requests; the dry run prints "requests attempted: 0" |
| R25 | One of the 117 entries gets no setup at all, or the general tables of one task carry what was worked out for another. | 6, 11 | `catalogue: the general tables of two categories are built apart`; the runs (d) of the dry run, which prints "slayer categories without an activity: 0" |
| R26 | A boss name the exporter left in its file after a boss task opens the old boss on every later task, and the new task is never announced. | 4, 10, 11, 12 | `currentTask: a boss name beside another task is dropped`; `resolveTask: a boss name left over beside another task does not open the boss`; `bossOnTask: a boss name beside another task does not count, with lookups and without`; `engines: a boss name left over beside another task opens the task, not the boss`; `taskChange: a normal task after a boss task is a new task although the boss name stays in the section`; run (j) of the dry run |
| R27 | The setup warns that an antifire potion needs a shield while a dragonfire shield lies in the bank; or a dragon task is reported twice. | 8, 9, 11 | `requiredFor: the row with two ways has four states`; `slayer setup: on a Blue dragons task the mid bank wears its Anti-dragon shield`; `requiredLines: a dragon task lists the potion that goes with what is worn`; `buildSetup: the setup of a dragon task never warns of a shield it left in the bank`; `requiredFor: one reason per row, and a row with two ways is reported once`; rule 19 in `checkSetup: rules 15, 16 and 19 each fail on a doctored result` |
| R28 | An item is locked into a slot it is not worn in, or a row the app calls recommended overrules the table the wiki wrote for the monster. | 7, 8 | `required items: every worn item and weapon is an equipment row of exactly that name, in the slot of its way`; `requiredFor: a row that is not required locks on a general table and leaves the wiki's own list its order`; `buildSetup: a row that leaves its slot to the wiki's list says what it recommends when the wiki's pick is another item` |
| R29 | A sentence is false of what stands next to it: "The wiki has no gear table" above the button that opens it; "one of Bag of salt"; "None was found" of a copy the bank holds. | 6, 8, 9 | `catalogue: the six categories whose special is the wiki's own table for the task are marked, and no other`; `buildSetup: where the wiki's own table for the task is one click away, the general table does not say that the wiki has none`; `reasons: REQUIRED_NOTE reads for one item and for several, plain and conditional, and with "all of" for a set`; `reasons: MISSING_REQUIRED reads for one item, for copies that cannot be used, and ends with the exemption` |
| R30 | A marked, unlit or not yet usable copy counts as the required item; or a name that is spelled as the wiki spells it, and not as the equipment data does, resolves to nothing and the row is dropped in silence. | 1, 7, 8, 11 | `fixtures: every name of setup-extra-names.json has an item row, and every equipment name an equipment row of exactly that spelling`; `required items: the Bug lantern counts only lit, and the Fungicide spray not empty`; `requiredFor: found means whole, not marked and of the named version`; `requiredFor: marking the locked item moves the lock to the next entry of the row, and then to a blocker`; `dry run: the check of required items judges each kind of row` |
| R31 | The weapon of a Turoth, Kurask or Vyrewatch task cannot harm the monster, and nothing says so. | 8, 11 | `slayer setup: a Turoth task with the general melee table wears a leaf-bladed weapon or reports that none was found`; `slayer setup: a Turoth task with the general ranged table wears a weapon it has broad ammunition for`; rule 17 in `checkSetup: each new rule fails on a doctored result`; the weapon rows in the dry run's own check |
| R32 | The dry run is green for a task it never showed: the store kept the section of the run before, or the view showed another activity. | 11 | `dry run: every run has an account of its own`; `dry run: the verdict fails on each of its conditions`; the dry run prints "slayer runs shown under another name or state: 0" |
| R33 | Every part works and the whole does not: a new task is stored and the app does nothing, because the main process never calls the watcher or the page never listens. | 12, 14, 15 | the two task changes of the seeded smoke run (task 15 rule 4), each seen to fail once with its wire cut; `watch: a swap of the source within one task sends nothing`; `watch: "Boss" without its boss, then the boss named, is one new task` |
| R34 | A task offers the same page several times: Dagannoth Prime, Rex and Supreme. | 6, 10 | `catalogue: bosses that share a strategy page are one choice`; `engines: a Dagannoth Kings task opens one setup and offers no choice; a Venenatis task offers Venenatis and Spindel` |

---

## 7. Tasks

Fifteen tasks, in an order where each needs only earlier ones. The cuts follow the rule of the 2a plan: one sitting, at most about eight source files, no mix of data curation and logic. That is why the saved data (1) and the carry-over fixes (2) are two tasks, the table of required items (7) stands apart from the selection that reads it (8), and the dry run over every task name (11) is a task of its own straight behind the engines (10), so that the watcher and the views are built against it (D36). Tasks 8 and 9 build closely on each other, and so do 13 and 14.

Every task ends with the same checks, not repeated below:

```
npm test            → every test file passes; the count only rises
npm run smoke       → SMOKE OK
git status --short  → clean after the commit
```

`npm run package` is run in tasks 10, 14 and 15, where the bundle changes shape. From task 2 on, a task that changes a pick or a default also runs `node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge` and reports the rows that changed state. From task 11 on the four dry runs hold the Slayer pass and are part of the checks of every task.

In the test lists **early**, **mid**, **late** and **edge** are the four banks of `test/fixtures/setup/banks.json`. A page name is the fixture page of that title. Which saved file a fixture is cut from is written once, in task 1; a later test names the fixture it reads and never the saved data. "On a Trolls task" means an account whose Slayer section holds that task with an amount above 0; unless a test says otherwise the section comes from the exporter.

---

### Task 1 — Saved data and fixtures

**Files**
- Outside the repository: `SAVED\stage-3a\data\`, `SAVED\stage-3a\scripts\`
- Modify: `scripts/data/saved.mjs`, `scripts/fixtures/cut-setup-fixtures.mjs`, `scripts/fixtures/setup-extra-names.json`, `test/shared/setup/data.js`, `test/fixtures/setup/*` (cut again), `test/fixtures/setup/README.md`
- Create: `scripts/fixtures/cut-slayer-fixtures.mjs`, `test/fixtures/slayer/*`
- Test: `test/shared/setup/fixtures.test.js`, `test/shared/slayer/fixtures.test.js` (new)

**Interfaces**
- Consumes: the saved data of section 2.
- Produces: `loadSaved()` with the fields below; the fixture loaders of `test/shared/setup/data.js` named below.

**Behaviour**
1. Copy the eleven files of the first table of section 2 into `SAVED\stage-3a`, keeping `data\` and `scripts\`. Check that every copy has the byte size the table gives. Copy nothing else. Nothing under the user's home `.runelite` directory is read and no request is made. **If the scratch folder or one of the files is gone, stop and report which; do not fetch it again.**
2. `loadSaved(root)` gains: `taskTitles` (the 85 titles of `slayertask_pages.json`, in its order); `taskPages` (a `Map` title → `{ title, timestamp, content }` of the 69 pages of `stpages_0.json` and `stpages_1.json`, the shape of `pages`; `timestamp` is the one the answer was saved with); `sourcePages` (the 15 pages of `docs_0.json`, same shape, with the page `Slayer equipment`); `leadPages` (the 50 pages of `leads_0.json`, same shape with `timestamp: null`, each under the title the wiki answered with) and `leadRedirects` (`[{ from, to }]`); `fetched` (`{ taskList, taskPages: [answer, answer], sourcePages, leadPages }`: the four answers whole, as they were fetched, for the cutter that writes fixtures in that shape); `exporterTaskNames` (the 131 names of `ade_slayer_task_names.properties`, in file order, comment lines left out); `slayerPluginSource` (text). Two more are read only when their file exists, else `null`: `itemPages` (a `Map` title → `{ title, revid, timestamp, content }` of `bane_0.json`) and `monsterRowsWithAttributes` (the rows of `mon_attr.json`). A file of the first group that is missing is the error "saved data: … is missing", as for every other file; a list answer without `query.allpages` and a line of the properties file that is no `id=Name` line are errors that name the file too.
3. The gear-table fixtures of stage 2a stay as they are: `GOLDEN` keeps its twelve pages, and no test of stage 2a changes its counts of pages, tables, bosses or variants. Five more gear pages are cut into `test/fixtures/slayer/pages/` with their bucket rows in `test/fixtures/slayer/bucket-rows.json`: `Slayer training`, `Slayer task/Kurasks`, `Basilisk Knight/Strategies`, `Alchemical Hydra/Strategies`, `Grotesque Guardians/Strategies` (`SLAYER_GOLDEN`). The cutters share one list of item names: the slices `item-rows.json`, `equipment.json`, `aliases.json`, `mapping.json` and `latest.json` of `test/fixtures/setup/` grow by what these five pages name, and by the names added to `setup-extra-names.json` in rule 5. The row counts of the slices are pinned by the tests of the loaders and of the monster rows, not by `fixtures.test.js`: `test/main/wiki/itemIndex.test.js`, `test/main/wiki/monsters.test.js`, `test/main/wiki/index.test.js`, `test/shared/bosses/monsters.test.js` and `test/shared/data/bossKeys.test.js` are updated, each with its working. As cut: 1,964 raw item rows (1,915 rows with 1,914 ids), 1,392 equipment rows, 711 aliases (unchanged), 897 mapping rows, 895 prices, 281 monster rows of 150 pages with 32 categories; every row of stage 2a is kept, in its place.
4. `monster-rows.json` gains every row of the saved monster data that carries one of these 21 categories: Trolls, Kurask, Turoth, Banshees, Lizards, Cave Horrors, Basilisks, Hydras, Gargoyles, Blue Dragons, Rockslugs, Kalphite, Greater Demons, Lizardmen, Gryphons, and the six of Q3: Frost Dragons, Lava Dragons, Skeletal Wyverns, Venators, Metal Dragons, Revenants. It is the file of `test/fixtures/setup/`, so the boss catalogue of the 2a tests now also holds the monster rows of four more bosses (Alchemical Hydra, Kalphite Queen, Shellbane gryphon, Skotizo), and `slayerCategories()` 32 categories where it held 11; no test of stage 2a changed its result for it.
5. `setup-extra-names.json` gains the items the later tasks name and no page lists, in two lists.
   - `equipment` (new): names of `equipment.json` rows, written exactly as that file spells them, because the curated tables resolve worn items and weapons through `equipmentIdsOfName`, which compares exactly. The weapons of rows 8 to 14 of the condition table (section 5.2), and the worn items and weapons of the rows of task 7: Earmuffs, Nose peg, Facemask, Spiny helmet, Reinforced goggles, Mirror shield, V's shield, Witchwood icon, Insulated boots, Slayer gloves, Boots of stone, Boots of Brimstone, Granite boots, Bug lantern, the five Shayzien (5) pieces, Tortugan shield, Leaf-bladed battleaxe, Leaf-bladed sword, Leaf-bladed spear, Broad arrows, Broad bolts, Amethyst broad bolts, Slayer's staff (e), Toxic staff of the dead, Staff of the Dead, Staff of Light, Staff of Balance, Slayer's staff, Ivandis flail, Blisterwood flail, Blisterwood sickle, Hallowed flail, Sunspear, Elemental shield, Mind shield, Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield. The cutter stops on a name that is not the `name` of an equipment row, compared exactly: "Boots of brimstone" and "Staff of the dead" are none ("Boots of Brimstone", "Staff of the Dead"), although the item rows, which the cutter compares in lower case, would let them through. The check is `extraProblems(extra, { itemRows, equipment })` of `cut-setup-fixtures.mjs`, which the fixture test also runs over the slices. An equipment name keeps the item pages of its rows' ids as well as those of its name.
   - `names` (as today, by item row): Bag of salt, Ice cooler, Fungicide spray (the page, with its eleven item rows "Fungicide spray 0" to "Fungicide spray 10"), Rock hammer, Rock thrownhammer, Granite hammer, Fishing explosive, Slayer bell, Crystal chime, Rope. A name the saved data does not have stops the cutter, as it does today.
6. `cut-slayer-fixtures.mjs --saved <dir> [--out <dir>]` writes `test/fixtures/slayer/`, deterministic, a second run changes no byte:
   - `pages/*.json` and `bucket-rows.json` (rule 3), from `recpages_*.json` and `critic-9c41/receq.json`;
   - `task-list.json`: the list answer of `slayertask_pages.json` as fetched (85 titles);
   - `task-pages.json`: from `stpages_*.json`, a MediaWiki answer in the fetched shape with the pages `Slayer task/Banshees`, `Slayer task/Turoth`, `Slayer task/Cave horrors`, `Slayer task/Lizards`, `Slayer task/Blue dragons`, `Slayer task/Basilisks`, `Slayer task/Hydras` and `Slayer task/Dragons`, each whole;
   - `categories.json`: the 118 categories `normaliseMonsterRows()` gives for the whole of `mon_all.json` (derived; the README says how);
   - `task-names.json`: `{ runelite: [152 names], exporter: [131 names] }`, from `rl_task_names.json` and `ade_slayer_task_names.properties`;
   - `slayer-equipment.json`: the page `Slayer equipment` of `docs_0.json` as fetched;
   - `lead-pages.json`: from `leads_0.json`, the fetched shape with the leads of Banshee, Smoke devil, Kurask, Turoth, Gargoyle, Hydra, Wyrm, Cave horror, Cave bug, Desert Lizard, Basilisk, Rockslug, Sourhog and Lizardman shaman;
   - `calc-monsters.json`: of the calculator's monsters (`tools_monsters.json`) those whose name a fixture monster row has, cut to `{ name, version, attributes }`;
   - `README.md`: what each file is, from which saved file, and that nothing in it is account data.
7. `test/shared/setup/data.js` gains: `SLAYER_GOLDEN`, `slayerRawPage(title)`, `slayerBucketRows()`, `taskList()`, `taskPages()`, `categories()`, `taskNames()`, `slayerEquipmentPage()`, `leadPages()`, `calcMonsters()`, and `monsterRows({ attributes: true })`, which merges the calculator's attributes into the fixture rows with `mergeAttributes()`.
   - The files stay in the fetched shape; the loaders unwrap them into what the tests and the fake wiki take. `slayerRawPage(title)` → `{ title, revid, timestamp, content }` and `slayerBucketRows(title?)` → raw bucket rows, as `rawPage()` and `rawBucketRows()` for `GOLDEN`; a title that is not of `SLAYER_GOLDEN` throws. `taskList()` → `[title]` (85). `taskPages()` and `leadPages()` → `[{ title, revid, timestamp, content }]` (8 and 14; `revid` is `null`, and so is `timestamp` of a lead). `slayerEquipmentPage()` → one such page. `categories()` → `[string]` (118, the whole monster data; `slayerCategories()` is the 32 that the fixture rows carry). `taskNames()` → `{ runelite: [string], exporter: [string] }`. `calcMonsters()` → `[{ name, version, attributes }]` (217). Every value is frozen.
   - `monsterRows()` without an option is unchanged: the rows of `monster-rows.json`, in which the cutter wrote `attribute` for every monster the calculator lists, read as a bucket answer that carries the field, so a row the calculator does not have is a monster without attributes (`[]`). `monsterRows({ attributes: true })` is the same rows as the app holds them when the bucket came without the field and `mergeAttributes()` filled it from `calcMonsters()`: equal for every monster the calculator lists, and `attributes: null` for the 41 rows it does not (a "Bloodthirsty" or "(Echo)" version, for example). A test that needs "not known" reads this form.

**Tests to write first**
- `fixtures: the twelve golden pages and their bucket rows are those of stage 2a` — the titles of `pages/` and the page names of `bucket-rows.json` are exactly `GOLDEN`.
- `fixtures: the folder stays under 3 MB` — kept. Measure the folder after the cut and write the figure into the README; if it is above 3,000,000 bytes, raise the pin to 3,500,000 and say so in the report with the size of each file.
- `fixtures: every name of setup-extra-names.json has an item row, and every equipment name an equipment row of exactly that spelling` — "Boots of Brimstone" has one and "Boots of brimstone" none.
- `slayer fixtures: five gear pages, each with as many bucket rows as tables` — `Slayer training` 5, `Slayer task/Kurasks` 3, `Basilisk Knight/Strategies` 3, `Alchemical Hydra/Strategies` 2, `Grotesque Guardians/Strategies` 2; each page aligns (`alignTables().ok`).
- `slayer fixtures: the task list has 85 titles, all under "Slayer task/"`.
- `slayer fixtures: the eight task pages have their text, and seven of them the Slayer infobox` — `Slayer task/Dragons` has none.
- `slayer fixtures: 118 categories, none of them "No", "None" or "Bosses" with a marker` — and `Blue Dragons`, `Kalphite`, `Flesh Crawlers`, `Metal Dragons` are among them.
- `slayer fixtures: 152 names of RuneLite and 131 of the exporter` — the exporter list holds `Boss` and `Undead Druids`; RuneLite's holds `The Abyssal Sire`.
- `slayer fixtures: the monster rows of the 21 categories are there, with attributes for the calculator's monsters` — every row of the category Blue Dragons has the attribute `dragon`; Frost Dragons, Lava Dragons, Skeletal Wyverns and Venators have one monster page each; the four pages of Gryphons hold Dire gryphon and Shellbane gryphon.
- `slayer fixtures: the folder stays under 600 kB` — measured after the cut, with the figure in the README.
- `slayer fixtures: no file holds account data` — no JSON file of the folder has a key `rsn`, `accountHash`, `displayName`, `bank` or `inventory` at any depth.

**Acceptance**
```
node scripts/fixtures/cut-setup-fixtures.mjs --saved E:\Koding\gearscape-saved-2a     → a second run leaves `git status` unchanged
node scripts/fixtures/cut-slayer-fixtures.mjs --saved E:\Koding\gearscape-saved-2a    → the same
node scripts/data/check-parsers.mjs --saved E:\Koding\gearscape-saved-2a              → OK, as before
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a           → 0 problems
```
The report states the byte sizes of the eleven copies and of the two fixture folders.

**Commit.** `data: keep the stage 3a wiki data and cut the Slayer fixtures`

---

### Task 2 — Carry-over fixes of stage 2a

Five small defects stage 2a left open (its plan section 11.1), none of which needs the Slayer model.

**Files**
- Modify: `src/shared/data/variant-rules.json`, `src/shared/setup/reasons.js`, `src/shared/setup/buildSetup.js`, `src/shared/items/wikiIndex.js`, `src/shared/bosses/bossPage.js`, `src/main/ipc.js`, `src/preload.js`, `src/renderer/views/bosses.js`, `src/renderer/views/settings.js`
- Amendment: §6.5, §8.2 (the word list), §9.5 (`ON_TASK`, `ON_TASK_UNKNOWN`), §16.7
- Test: `test/shared/data/curated.test.js`, `test/shared/setup/reasons.test.js`, `test/shared/setup/buildSetup.test.js`, `test/shared/setup/coverage.test.js`, `test/shared/items/wikiIndex.test.js`, `test/shared/bosses/bossPage.test.js`, `test/shared/bosses/catalogue.test.js`, `test/main/ipc.test.js`, `test/preload.test.js`, `test/renderer/views/bosses.test.js`, `test/renderer/views/settings.test.js`, `test/renderer/views/samples.js`

**Interfaces**
- Produces: the four words of 5.2; the two reason forms of 5.3; the account id in the two IPC arguments and the two preload calls of 5.8.

**Behaviour**
1. (§8.2, D22) `specialWords` gains `totems`, `phase`, `ranged switches`, `stat draining`. `hasWord()` already matches a phrase as whole words. Nothing else in the order of the variants changes: such a table is special-purpose, sorted and badged as one.
2. (§8.8, §9.5) `notesOf()` gives `ON_TASK` and `ON_TASK_UNKNOWN` the parameter `mode: 'recommended'` in Recommended mode. In bank mode the reasons are those of stage 2a, without the parameter.
3. (§6.5, D21) `resolveName()` gives a ref of kind `text` a `wikiName` without its `#anchor`; where that leaves nothing, the name as given. A name that resolves keeps its anchor as before (it narrows the match), and a group linked with an anchor keeps its group name. `Activity.unresolved` then lists the names without anchors.
4. (2a D8) `parseBossPage()` drops a combat-level line only when its footnote is the one that waives it: the note named `ignore-combat`, or one whose text holds "can be ignored". A combat level with any other footnote, or with none, is a requirement `{ t: 'combat', level }`. On the fixture page six lines are dropped and the Alchemical Hydra keeps "Combat level 75". As built, a note that is repeated by its name alone waives as well when the note of that name, written out anywhere on the page, holds those words: the page writes the footnote out once and five rows repeat it, so a new name for it on the wiki drops the same six lines. A footnote written as a `<ref>` tag is read like `{{efn}}`, with its name and its text.
5. (2a R20) `accountSetManual` takes `{ accountId, patch }` and `setupChoose` takes `{ accountId, activityId, variantId }`. A call whose `accountId` is not the active account changes nothing and answers `null` (`accountSetManual`) or `false`; a missing or malformed id is a `TypeError` naming the channel. The preload packs `account.setManual(patch, accountId)` and `setup.choose(activityId, variantId, accountId)`.
6. The Bosses view sends the `accountId` of the `SetupView` it drew with `setup-variant` and `setup-unusable`. The Settings view sends the id of the account its `load()` got with `clear-unusable`; `load()` hands it on as `accountId` beside `unusableCount` (5.9).

**Tests to write first**
- `variant rules: the words mark a table for one phase or one part of a fight` — over `weapon-lists.json`: marked are the table "Totems" of The Nightmare, the eight tables of the Abyssal Sire whose style begins "Phase", "Ranged switches" of the Grotesque Guardians and "Stat Draining" of the Corporeal Beast; not marked are "Max Mage (0 switches)", "Minimal gear switching", "Fewer stat drains" and the three Tombs of Amascut tables with the style "… switch". The count of marked tables is pinned by hand from the fixture (on the whole saved data: 23 of 477, 8 by the old words and 15 by the new).
- `orderVariants: a table for one part of a fight is not first while a whole table for everyone exists` — two summaries, the special one with the higher coverage and a found listed weapon.
- `reasons: ON_TASK and ON_TASK_UNKNOWN have a form for Recommended` — "You are on a Zulrah task." and "Your Slayer task is not known."; `mode: 'bank'` is refused with a `RangeError`.
- `buildSetup: Recommended says that the account is on task and nothing about items being included` — Zulrah, on a Zulrah task, Recommended: the note's sentence is "You are on a Zulrah task."; bank mode keeps "…, so task-only items are included."
- `buildSetup: Recommended with an unknown task says only that it is not known`.
- `resolveName: a name that is no item is shown without its anchor` — "Warm clothing#Cape slot" → `wikiName` "Warm clothing", kind `text`; "#Cape slot" alone stays as given.
- `resolveName: an anchor on an item page still narrows the match` — unchanged from stage 2a.
- `parseBossPage: the Alchemical Hydra keeps its combat level and the waived ones are dropped` — `hard` holds `{ t: 'combat', level: 75 }`; no other row of the fixture page has a combat requirement.
- `catalogue: the Alchemical Hydra asks for combat level 75` — through `buildCatalogue` with the fixture page.
- `ipc: setManual and setup:choose change nothing for an account that is not the active one` — the store spy is not called; answers `null` and `false`.
- `ipc: setManual and setup:choose reject an argument without an account id` — `TypeError` naming the channel.
- `preload: account.setManual and setup.choose pack the account id`.
- `bosses view: a stored variant and an "I can't use this" mark name the account the setup was shown for`.
- `settings view: clear-unusable names the account`.

**Acceptance.** The checks, and the four dry runs. The report lists every boss whose default variant changed, per bank (with the mid bank The Nightmare returns to "Melee"), and the rows whose state changed.

**Commit.** `fix: close five points stage 2a left open`

---

### Task 3 — Weapons whose strength hangs on the monster

**Files**
- Modify: `src/shared/data/item-conditions.json`, `src/shared/data/validate.js`, `scripts/data/validate-curated.mjs`, `src/shared/setup/conditions.js`, `src/shared/setup/select.js`
- Create: `scripts/data/fetch-3a.mjs`
- Amendment: §7.1 (rows 9 to 14 and the column "validated"), §7.4 (`targetAttribute` on a generic variant), §8.5, §20.2
- Test: `test/shared/data/curated.test.js`, `test/shared/setup/conditions.test.js`, `test/shared/setup/select.test.js`, `test/shared/setup/invariants.test.js`, `test/scripts/fetch3a.test.js` (new)

**Interfaces**
- Consumes: `loadSaved().itemPages` (task 1), which is `null` without the answer to Q1.
- Produces: 5.2 (`item-conditions.json`, `validateItemConditions`), the two lines of 5.7 about `conditions.js` and the skipped entry.

**Behaviour**
1. (§7.1, D12) Rows 9 to 14 as section 5.2 lists them, each with `withAliases: false`, a `rule` sentence in the form of rows 1 to 8 ("A dragon hunter weapon only gives its bonus against dragons."), `effect: null`, `validated: false`, `evidence: []` and the item pages as `source`. Rows 1 to 7 get `validated: true`, row 8 `validated: false`. The item names are `equipment.json` names; the validator already refuses one that is none. As built: row 9 is `withAliases: true`, because the alias file sends the two ornamented Dragon hunter crossbows to the crossbow and the validator refuses the row without it; and rows 3 and 8 carry `evidence: []` like rows 9 to 14.
2. `buildConditionIndex()` carries `validated` on every entry of `rowsOf()`; a row without the field reads as `false`.
3. (§7.4, D11) `targetAttribute`: the wiki's listing answers `met` only on a variant whose `source` is not `wikiGeneric`. On a generic variant, and for a fill, the monsters of the activity decide as before: every row has it → `met`; none has it → `unmet`; some have it, a row's attributes are not known, or the activity names no monster → `unknown`.
4. (§8.5, D12) `fillCandidates()`: an item with a row whose condition is `targetAttribute` is a candidate only when the answer is `met`, as an `onTask` row already asks. Every other condition keeps the rule "not `unmet`".
5. Where the weapon slot is filled or stays empty (step 5 of §8.3), every held weapon that rule 4 alone kept out is added to `skipped`, behind the listed weapons that were passed over and while fewer than three entries stand there: with the row's `rule` as `SKIP_RULE` (and the row's first source as `sourceUrl`) when the row is validated, and not at all when it is not.
6. (§8.8) `effectsOf()` reads `effect.any` for every combat class, and gives an `EFFECT` only for a validated row. Rows 1 and 2 are validated and behave as before.
7. A wiki-listed item on a generic variant whose attribute is `unmet` is passed over like any item with a failed condition of the table: `SKIP_RULE` when the row is validated, in silence when not (the decision table of 2a task 11 stands).
8. `validateItemConditions()` as in 5.2. `validate-curated.mjs` hands it `loadSaved().itemPages`; with `null` it prints "condition rows 8 to 14: not validated, the item pages are not saved" and that is no problem. With the pages it also asks row 3 (Salve amulet) for evidence: the row is validated and its condition is `targetAttribute`. That is why the request of Q1 holds the four Salve pages; the saved lead of `Salve amulet` lies among the lead pages, which the validator does not read.
9. `fetch-3a.mjs --saved <dir> --yes` makes the two requests of Q1 with the User-Agent of rule 3 of section 1, one after the other, through `fetchPages()` and `bucketAll()`, writes `stage-3a/data/bane_0.json` and `stage-3a/data/mon_attr.json`, and prints per request the form, the number of titles or rows and the bytes. Without `--yes` it prints what it would ask and sends nothing. It never overwrites a file that exists. **It is run only after the user has said yes to Q1.** As built: a file that exists is kept and its request is not sent at all, so a second run asks only for what is missing; a request that fails ends the run; and an answer the wiki cut off is not completed with a second request for the pages (5.2 lists what ends a run).
10. With the pages saved: for every row whose item pages state the rule, write the quotes into `evidence`, the effect the page states into `effect.any` in the wording of rows 1 and 2 ("Against dragons this gives … accuracy and damage."), and set `validated: true`. Row 3 gets a quote from each of its four pages and keeps its `effect` as it is (§20.2: no percentage). If a Salve page does not state the rule, row 3 becomes `validated: false` and the report says so; the acceptance below must hold either way. A row whose page does not state it stays `false` and is named in the report. A figure that is not on the page is not written.

**Tests to write first**
- `item conditions: rows 9 to 14 name weapons of the equipment data, each with one attribute` — the validator reports nothing for the shipped table against the fixture equipment.
- `item conditions: the Salve row needs evidence once item pages are at hand` — the shipped table with made-up pages for every item of rows 3 and 8 to 14: row 3 without `evidence` is reported; with a quote each of the four Salve pages holds it passes; with `pages: null` the shipped table has no problem.
- `item conditions: no row is validated without evidence its page holds` — `validateItemConditions` with made-up pages: a validated row whose quote is on the page passes; a quote that is not there is reported; an item of the row without evidence is reported; a row marked `false` that every page proves is reported; with `pages: null` nothing of this is checked.
- `conditions: on a generic variant the wiki's listing does not answer for the monsters` — `Slayer training`, "Magic (Barrage)", the alternative "Dragon hunter wand", `wikiListed: true`: `unmet` for an activity whose monster rows are the fixture's Kalphite rows with attributes set by hand to `['kalphite']`, `met` for the Blue Dragons rows, `unknown` for an activity without monsters. On Vorkath's own table the Dragon hunter crossbow of row 1 is `met` as before.
- `fillCandidates: a weapon with an attribute row is a candidate only where every monster has the attribute` — late bank; Dragon hunter lance: no for monsters without attributes of that kind, no for an activity without monsters, yes for the Blue Dragons rows.
- `select: a dragonbane weapon does not fill the weapon slot where no monster is a dragon` — a synthetic table of which no listed weapon is in the bank; bank: Dragon hunter lance and Ghrazi rapier; monsters with attributes `[]`. The weapon is the Ghrazi rapier with `FILL_STAT`. With the row validated (a doctored table) `skipped` holds the lance with `SKIP_RULE` and the row's sentence; with the shipped row it holds no entry for it.
- `select: it fills the slot where every monster is a dragon` — the same table with the Blue Dragons rows: the lance, `basis: 'wikiOrder'`, `other: 'Ghrazi rapier'`; the count of lists is pinned from `weapon-lists.json` with its working (20 on the whole saved data).
- `select: a validated row gives its effect sentence where the attribute is met, and none where it is not validated` — doctored row with `effect.any`.
- `invariants: no weapon with an attribute row is worn as a fill unless every monster of the activity has the attribute` — every golden page, every bank.
- `fetch-3a: sends nothing without --yes`; `fetch-3a: sends two requests, one after the other, under the dev User-Agent`; `fetch-3a: the first asks for the 32 titles of the plan with content`; `fetch-3a: writes both answers and refuses to overwrite one` — with a fake `fetch` and a temp folder.

**Acceptance**
```
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems; names the rows that are not validated
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank late     → OK
```
The report lists every weapon fill that changed, per bank (with the late bank Lunar Chests no longer wears the Dragon hunter lance), every request that was made, and Q1 with what was built without it.

**As built (2026-10-14), without an answer to Q1.** No request was made; rule 10 is not done and waits for the two files. Measured over the saved data, on the 319 variants of the boss list for each of the four banks, the code before the task against the code after it: no weapon and no neck pick changed, no default variant and no state of a boss row. With the early, mid and edge banks nothing changed at all. With the late bank 22 tables wore the Scythe of Vitur as a fill under the sentence "… the wiki places it above Dragon hunter lance", Lunar Chests among them (the lance itself was not worn there before the task either). They still wear the Scythe; the weapon the sentence names is now Osmumten's fang (20 tables) or the Ghrazi rapier (2), because the lance no longer competes. In Recommended mode a listed weapon of rows 9 to 14 now carries the line of its condition ("against dragon monsters", with the answer the monster data gives or none), as the Salve amulets and the Wilderness weapons of row 8 have since stage 2a: `recommended.js` reads every row of the table and is unchanged, and whether a row that is not validated should show that line is open (report of task 3). `test/shared/setup/data.js` gained `slayerPageEntry(title)` and `slayerParsedPage(title)`, the two of `pageEntry()` and `parsedPage()` for the pages of `SLAYER_GOLDEN`.

**Commit.** `feat: pass a weapon over in fills where the monsters lack what it is strong against`

---

### Task 4 — Task names

**Files**
- Create: `src/shared/data/slayer-task-aliases.json`, `src/shared/slayer/taskName.js`, `scripts/data/validate-slayer.mjs`
- Modify: `src/shared/data/index.js`, `src/shared/data/validate.js`, `src/shared/data/boss-keys.json`, `src/shared/bosses/onTask.js`, `src/main/engines.js` (the task lookups and their one use)
- Amendment: §11.2 step 2 and §11.4 (a boss name counts only beside the task "Boss", D31), §11.7 (a task read without monster data, D35), §20.2 (one more open point: whether the game clears the boss varbit when a boss task ends)
- Test: `test/shared/slayer/taskName.test.js` (new), `test/shared/data/slayerTables.test.js` (new), `test/shared/data/bossKeys.test.js`, `test/shared/bosses/onTask.test.js`, `test/main/engines.test.js`, `test/scripts/validateSlayer.test.js` (new)

**Interfaces**
- Consumes: `boss-keys.json` (`slayerTaskName`), the categories of the `monsters` dataset.
- Produces: 5.2 (`slayer-task-aliases.json`, `validateSlayerAliases`), 5.4 without `change.js`.

**Behaviour**
1. (§11.2) `slayer-task-aliases.json`: the 15 category rows and the 8 page rows of §11.2, each with its source page. Basis `spelling` for the first five, `monsterCategory` for the ten sub-task names.
2. (§11.2 step 1, §11.7) `tidyTaskName`, `taskKey`, `currentTask` as in 5.4. A task with `amount` 0 is no task. Both sources already say so themselves: the exporter adapter reads `hasTask`, and RuneLite's plugin clears the name when a task ends (`setTask("", 0, 0)` in the saved `rl_SlayerPlugin.java`). The rule only guards against a name left beside an amount of 0.
2a. (D31) `currentTask` drops a boss name that stands beside a task other than "Boss" or "Bosses": `{ task: 'Blue Dragons', bossName: 'Vorkath' }` is a Blue dragons task whose `bossName` is `null`. The exporter fills the field from a varbit of its own whenever that is above 0, without looking at the task id, and nothing in the saved data says that the game clears it when a boss task ends. Everything behind `currentTask` (the resolver, the watcher's key, the card) then sees one task.
3. (§11.2 steps 2 to 5) `resolveTask` as in 5.4. The boss-task keys come from the table: `taskKey(slayerTaskName)` and `taskKey(name)` of every row. A boss name that is in neither is `unknown` with that name: the app has no row for it, and it is not a category. The category "Bosses" is never matched (D32): the task "Bosses" is a boss task. With `categories: []` a name that is no boss task is `noData` (D35), also where an alias row names it.
4. (D20) `bossKeys` of a boss task: the row whose `name` has the task's key first, then the other rows that carry the name, in table order.
5. (2a 11.1) `boss-keys.json`: Spindel gets `slayerTaskName: 'Venenatis'`; its own strategy page says "If on a Venenatis or spider Slayer task". Artio and Calvar'ion get "Callisto" and "Vet'ion" only when the pages `Artio` and `Calvar'ion` of `loadSaved().itemPages` say that the task counts for them (Q1); without those pages they stay `null` and the report says so. `validateBossKeys` accepts a boss-task name on more than one row and still asks that each of the 36 names stands on a row.
6. (§11.4) `bossOnTask(entry, slayerValue, lookups)` as in 5.4. The engines build the lookups with the dataset-only build and pass them: a Kalphites task counts for the Kalphite Queen, a Brutal black dragons task for the King Black Dragon, a Venenatis task for Spindel. Without monster data the lookups hold the boss tasks alone. The rule of 2a holds on both paths, with and without lookups; the tests of stage 2a that feed a boss name beside another task are rewritten to what D31 says.
7. `validate-slayer.mjs --saved <dir>` (first half; task 7 adds the second): `validateSlayerAliases` with the whole saved data and both name lists, `complete: true`. It prints one line per name that needs a row and how it resolves, the counts "152 RuneLite names: 36 boss tasks, 111 categories, 5 aliases" and "131 exporter names: 3 boss tasks, 1 Boss, 112 categories, 15 aliases", and exits with 1 on a problem. If a count differs, the task stops and reports.

**Tests to write first**
- `taskKey: trims, lowers, closes up spaces and drops a leading "the"`; `tidyTaskName: caps a name at 80 characters`.
- `currentTask: no section; no task; a task; a task with amount 0 is none; the exporter's boss task; a boss task without its boss` — the last has `bossUnnamed: true` and `name: 'Boss'`.
- `currentTask: a boss name beside another task is dropped` — `{ task: 'Blue Dragons', bossName: 'Vorkath', amount: 120 }`: `name` "Blue Dragons", `key` "blue dragons", `bossName` null. Beside `task: 'Bosses'` and beside no task name the boss name is kept.
- `resolveTask: "Boss" with the boss in bossName is that boss` — `{ task: 'Boss', bossName: 'Vorkath' }` → `{ kind: 'boss', bossKeys: ['vorkath'] }`.
- `resolveTask: RuneLite names the boss as the task` — `{ task: 'Vorkath' }` → the same.
- `resolveTask: "The Abyssal Sire" and "Abyssal Sire" are one boss`.
- `resolveTask: "Boss" without a boss name is bossUnnamed, not an unknown name`.
- `resolveTask: a boss the table does not have is unknown, with the boss's name` — `{ task: 'Boss', bossName: 'Some New Boss' }`.
- `resolveTask: a boss name left over beside another task does not open the boss` — `{ task: 'Blue Dragons', bossName: 'Vorkath' }` → `{ kind: 'category', category: 'Blue Dragons' }`; `{ task: 'Trolls', bossName: 'Zulrah' }` → the category Trolls.
- `resolveTask: the task "Bosses" is a boss task and never the category of that name`.
- `resolveTask: a category matches without regard to case` — "Blue dragons" → "Blue Dragons".
- `resolveTask: the five spellings and the ten sub-task names go through the alias table` — "Kalphites" → Kalphite, "Fleshcrawlers" → Flesh Crawlers, "Rune dragons" → Metal Dragons, "Sand crabs" → Crabs.
- `resolveTask: a name nothing matches is unknown and keeps its spelling` — "Frost wyrms".
- `resolveTask: every name of RuneLite's list and of the exporter's list resolves` — with `categories.json` and the shipped tables: none is `unknown`; the exporter's "Boss" is `bossUnnamed`.
- `resolveTask: a Dagannoth Kings task names the three kings, a Venenatis task Venenatis before Spindel`.
- `resolveTask: without monster data a boss task still resolves, and any other name is noData, not unknown` — "Blue dragons", "Kalphites" (an alias row) and "Frost wyrms" alike.
- `slayer aliases: the shipped table is sound`; `… a task that is a category already is reported`; `… a category the data does not have is reported`; `… a name that resolves to nothing is reported`.
- `boss-keys: Spindel carries the boss task of Venenatis, and each of the 36 names stands on a row`.
- `bossOnTask: a Kalphites task counts for a boss whose rows carry Kalphite`; `… a task that reaches the category through an alias counts`; `… a Venenatis task counts for Spindel and for Venenatis`; `… "Boss" without a boss is unknown for every boss`; `… without lookups it answers as in stage 2a`.
- `bossOnTask: a boss name beside another task does not count, with lookups and without` — `{ task: 'Trolls', bossName: 'Zulrah' }`: Zulrah is off task and `taskName` is "Trolls"; `{ task: 'Blue Dragons', bossName: 'Zulrah' }`: Vorkath is on task through its category and Zulrah is not.
- `engines: the boss list judges a boss on task when the task reaches it through an alias` — a doctored alias row from "frost wyrms" to "Blue Dragons": the row of Vorkath is built with `onTask: true` (its gear line counts the Slayer helmet (i) with the mid bank).
- `validate-slayer: every task name of the two saved lists resolves` — the script's function over the fixtures.

**Acceptance**
```
node scripts/data/validate-slayer.mjs --saved E:\Koding\gearscape-saved-2a   → the two count lines above, 0 problems
node scripts/data/build-boss-keys.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems
```

**As built (2026-10-14).** Both count lines came out as written. Q1 is unanswered: the pages `Artio` and `Calvar'ion` are not saved, so the two rows keep `slayerTaskName: null` (a Callisto or a Vet'ion task opens Callisto or Vet'ion alone; §20.2 names it as open). Spindel's row names its strategy page as a second source. `validateBossKeys` needed no change: it already took a name on several rows and asked for each of the 36. The engines hand `shared.taskLookups` to `bossOnTask()`; `src/main/index.js` passes the whole `tables` object, so the alias table reaches them without a change there, and `tables()` of `test/shared/setup/data.js` holds it too. What section 5 says "as built" under 5.2 and 5.4 are the points where the code goes beyond the contract. Of the engines test: with the mid bank the row of Vorkath is judged by "Ranged" on task and off, and that table does not list the Slayer helmet (i), so the row's own gear line is the same either way; the test reads the task context the row was built with, the head pick of the "Melee" setup (the helmet, row 1) and the coverage of "Melee" in the strip of variants, which is higher on task. Not touched, and inconsistent with D31 until someone decides: the Slayer card of the Account view (stage 1, `src/renderer/views/account.js`) still shows the section's boss name as the task beside any task name.

**Commit.** `feat: read a Slayer task as a boss task, a wiki category or an unknown name`

---

### Task 5 — The dataset of Slayer task pages

**Files**
- Create: `src/main/wiki/slayerTasks.js`
- Modify: `src/main/wiki/api.js`, `src/main/wiki/index.js`, `src/renderer/datasetLabels.js`, `scripts/data/seed-cache.mjs`, `scripts/smoke-profile.mjs` (`fixtureRaw`), `scripts/dry-run.mjs` (the size of the new dataset in the report: its titles), `test/main/wiki/fakeWiki.js`
- Test: `test/main/wiki/slayerTasks.test.js` (new), `test/main/wiki/api.test.js`, `test/main/wiki/index.test.js`, `test/renderer/datasetLabels.test.js`, `test/scripts/smokeProfile.test.js`, `test/scripts/dryRunReport.test.js`

**Interfaces**
- Consumes: `fetchPages`, the registry's `load(http, { previous })`.
- Produces: 5.5.

**Behaviour**
1. (§3.2) `allPagesUrl()` builds `action=query&list=allpages&apnamespace=0&apprefix=Slayer%20task%2F&aplimit=500&apfilterredir=nonredirects&format=json&formatversion=2`; `fetchAllPages()` follows a `continue` key, one request after another, and throws the `WikiError`s of `fetchPages` for an `error` field and for an answer without `query.allpages`.
2. (§3.2, D6) `loadSlayerTasks()` as in 5.5. The pure half is exported for the tests and the seed: `buildSlayerTasks(titles, listAt, fetched, previous, now)`.
3. A title that left the list is dropped from `pages`. A page the wiki no longer returns keeps its last good text with `stale: true`.
4. `DATASETS['slayer-tasks'] = { ttlMs: DAY_MS, client: 'wiki', load: loadSlayerTasks }`. The label in `datasetLabels.js` is "Slayer task pages".
5. `seed-cache.mjs`: the client that answers from saved data also answers the list request (from `taskTitles`) and page requests for task pages (from `taskPages`, and from `pages` for the 16 that are gear pages); `datasetValues()` returns eleven values. `fixtureRaw()` hands it `taskList()` and `taskPages()` of the fixtures; with `slices: true` the limits of the loader are not applied, as for every other loader.
6. Nothing reads the dataset yet. The engines take it in task 10.

**Tests to write first**
- `api: allPagesUrl asks for the pages under a prefix, without redirects`; `api: fetchAllPages follows a continue key and stops at maxRequests`; `… refuses an answer with an error field`.
- `slayer-tasks: a first load asks for the list and for every page with content` — fake wiki with the 85 titles: 3 requests; 85 pages, each with `content`, `revid` and `checkedAt`.
- `slayer-tasks: a load a day later checks revisions and fetches only what changed` — one page with a new `revid`: 2 requests without content and 1 with content for that page; the other pages keep their object's text.
- `slayer-tasks: the list is asked for again after seven days, not before`.
- `slayer-tasks: a response without a revision id counts as changed`.
- `slayer-tasks: a page the wiki no longer has keeps its text and is stale`; `… a title that left the list is dropped`.
- `slayer-tasks: fewer than 70 titles, or fewer than 60 pages with the Slayer infobox, fail the load` — `WikiError` of kind `invalid`.
- `slayer-tasks: never writes into the previous value` — frozen `previous`.
- `registry: slayer-tasks is a wiki dataset with a ttl of a day`.
- `datasetLabel: names the Slayer task pages`.
- `seed cache: builds the eleven dataset values from the fixtures` (was ten); `smoke profile: writes the eleven datasets, one account and the settings`.

**Acceptance.** The checks, and the four dry runs (the report gains the line `dataset slayer-tasks: 85`).

**As built (2026-10-14).** Over the saved data the loader runs with its own limits: 85 titles, 85 pages with text (69 from `taskPages`, 16 from the gear pages), 83 with the infobox (`Slayer task/Dragons` and `Slayer task/Giants` have none), no revision id on any of them, 0.78 MB in the cache file. The value of the fixtures (`fixtureRaw()`, and so the smoke profile) lists the 85 titles and holds the text of nine: the eight of `task-pages.json` and the golden page `Slayer task/Trolls`; the other 76 are entries with `content: null`, which is what task 6 reads for a task page the dataset has no text of. `Slayer task/Kurasks` joins them when task 15 adds the five Slayer gear pages to the profile. The loader test lists the 85 titles and gives the 75 pages the fixtures do not hold a stand-in text of two lines with the infobox. Where the code goes beyond the contract, section 5.5 says "as built". Three tests used `slayer-tasks` as their example of a dataset without a label (`datasetLabels.test.js`, `settings.test.js`, `setupPanel.test.js`); they now use `training-guides`, and the sample `datasets()` of the view tests has eleven rows.

**Commit.** `feat: download the wiki's Slayer task pages`

---

### Task 6 — The Slayer catalogue: tiers, activities, choices

**Files**
- Create: `src/shared/slayer/catalogue.js`
- Modify: `src/shared/setup/activity.js`, `src/shared/bosses/catalogue.js`, `src/shared/bosses/monsters.js` (`sharedAttribute`), `scripts/data/validate-slayer.mjs` (the tier listing), `test/shared/setup/data.js`
- Amendment: §4 (`Activity`), §11.1 ("Bosses" is no Slayer entry, D32), §11.3 (the choice between activities, D2 to D5; the count of 39 categories with a special; `TASK_ATTRIBUTE` by the strict rule and what was counted on which data), §17.3, §20.1 "Slayer" (the same figures)
- Test: `test/shared/slayer/catalogue.test.js` (new), `test/shared/setup/activity.test.js`, `test/shared/bosses/catalogue.test.js`, `test/shared/bosses/monsters.test.js`

**Interfaces**
- Consumes: `parsePage`, `buildActivity`, `BossEntry` (2a 5.12), the alias table (task 4), the value of `slayer-tasks` (task 5).
- Produces: 5.6; `sharedAttribute(rows)` of `bosses/monsters.js` → `'undead'|'demon'|'dragon'|'kalphite'|'leafy'|null`.

**Behaviour**
1. (§4) `buildActivity()` copies `spec.categories` into `Activity.categories` (`[]` without one), accepts the kinds `slayerTask` and `monster` and the page role `taskPage`. `buildCatalogue()` gives a boss activity `categories` (the entry's) and `slayer: { category: null, taskNames: [slayerTaskName], tier: null }` when the row has a boss-task name.
2. (§11.2 last paragraph) The task page of a category: among the titles under `Slayer task/` (those of the `slayer-tasks` dataset and those of the gear tables), the one whose `{{Infobox Slayer}}` `name` equals the category, or whose page key (the title after the slash) equals it, both without regard to case, or that a page row of the alias table names. A page without the infobox is ignored (`Slayer task/Dragons`, `Slayer task/Giants`). A page whose text is not at hand is joined by its key or its alias row alone.
3. (§11.3, D4) Tier: T1 when the task page has at least one variant of kind `table`; else T2 when rule 5 finds a choice; else T3. T4 is not a category. "Bosses" is no entry (D32): `categories` of the catalogue leaves it out and `entry('Bosses')` is `null`.
4. (§11.3) The activity, as 5.6 writes it. In T2 and T3 the task page is one of the activity's pages only when it holds an example loadout or an inventory; its example loadouts are then variants of kind `example` and its loose inventories `extras`, shown by the panel as on any page.
5. (§11.3, D3, D5) `specials`: first the bosses of the boss catalogue that have an activity and whose `categories` hold the category, in table order; then the gear-table pages `<monster page>/Strategies` of the category's monster pages, in the order of the gear tables, that no row of the boss table names as `strategyPage` or among `morePages` and that have at least one variant; then the gear-table page `<category>/Strategies`, compared without regard to case, when neither found it.
5a. (D20) Bosses that share one `strategyPage` are one special: the first of them in table order, with the label of 5.6. On the saved data that joins Dagannoth Prime, Rex and Supreme (`Dagannoth Kings/Strategies`) and nothing else a category offers.
5b. (D5, D34, Q3) `own` of a special: `true` for the page `<category>/Strategies` that the third join of rule 5 finds, and for the page `<monster page>/Strategies` of a category whose rows all stand on that one monster page. `ownTable` of the entry and of its activity's `slayer`: a special is `own` and the tier is not T1. On the saved data exactly six entries have it: Frost Dragons, Lava Dragons, Skeletal Wyverns, Venators, Metal Dragons, Revenants. (Fossil Island Wyverns has a page named after it and is T1: its own task page has the tables.)
6. A monster activity as 5.6 writes it. `activity(id)` answers for the id of an entry's own activity and for the id of a special of any entry; a `boss:` id is none of its business.
7. (§11.3) `monsterPages`: one line per monster page of the category, in the order of the data, with the attributes every row of the page carries (`null` when a row's attributes are not known, `[]` when they are known and it has none). `sharedAttribute(rows)`: the first of `undead`, `demon`, `dragon`, `kalphite`, `leafy` that every row carries; `null` when a row lacks it, when any row's attributes are `null`, and for no rows.
8. (§11.7, D1) `unknown()`: the entry of T4. `problems` names a category whose lower-case form is "unknown".
9. An entry is built when it is first asked for and kept; building all 118 on the saved data takes a noticeable part of a second, building one does not. Nothing here throws for a missing dataset: without gear tables, equipment data or (T2 to T4) the general page the entry has `activity: null`.
10. `validate-slayer.mjs` prints the tier of every entry of the saved data and the three totals, the entries with `ownTable` (Q3), the number of entries that offer a special, and the number of entries `sharedAttribute()` answers for, with the source of the attributes it read ("calculator" for the saved data as it is, "bucket" once `mon_attr.json` is saved). Expected on the saved data: 117 entries, T1 16, T2 34, T3 67; six entries with `ownTable`, the six of rule 5b by name; 39 entries with a special; 14 entries with a shared attribute on the calculator's data. If one of these differs the task stops and reports; the figure for the bucket is reported when Q1 has brought the file, and is pinned nowhere.

**Tests to write first** (the catalogue of the tests is built from the fixtures of task 1: the monster rows with attributes, the twelve and the five gear pages, the task list and task pages, the boss catalogue of the fixtures)
- `infoboxName: reads the name; null without the template`.
- `catalogue: Trolls is T1 with the five tables of its task page and no general table` — variants: the five of `Slayer task/Trolls`, all `source: 'wiki'`; `wikiPage` is the task page.
- `catalogue: Kurask is T1; the page Slayer task/Kurasks is found although its key is not the category`.
- `catalogue: Blue Dragons is T2: the five general tables, and Vorkath as a choice` — `specials` is `[{ activityId: 'boss:vorkath', kind: 'boss', label: 'Vorkath (boss): wiki setup', … }]`; no variant of the activity stands on a page of Vorkath.
- `catalogue: Basilisks is T2 through the page of the Basilisk Knight` — `monster:basilisk-knight`, label "Basilisk Knight: wiki setup"; `activity('monster:basilisk-knight')` has the three tables of that page, kind `monster`, categories `['Basilisks']`.
- `catalogue: Hydras offers the Alchemical Hydra, Gargoyles the Grotesque Guardians` — the two bosses that have a gear page in the fixtures.
- `catalogue: Banshees is T3: the general tables; its task page adds no variant`.
- `catalogue: Cave Horrors is T3 and carries the five example loadouts of its task page` — ten variants: five tables with `source: 'wikiGeneric'`, five of kind `example` with `source: 'wiki'`.
- `catalogue: Rockslugs has no task page; its wiki link is the page Rockslug`.
- `catalogue: Slayer task/Dragons has no infobox and belongs to no category`.
- `catalogue: the eight page aliases lead to their pages` — from the titles alone: Suqahs → `Slayer task/Suqah`, Cave Kraken → `Slayer task/Cave krakens`, Mutated Zygomites → `Slayer task/Zygomites` and the five others.
- `catalogue: a name that is no category has no entry; unknown() is slayer:unknown with the general tables and no monster`.
- `catalogue: "Bosses" is a category of the data and no entry` — `categories` does not hold it; `entry('Bosses')` is `null`.
- `catalogue: bosses that share a strategy page are one choice` — the entry of Dagannoth, built from the fixture rows of the three kings: one special, `boss:dagannoth-prime`, label "Dagannoth Kings (boss): wiki setup".
- `catalogue: the six categories whose special is the wiki's own table for the task are marked, and no other` — the fixture rows of the 21 categories, the gear titles extended by `Frost dragon/Strategies`, `Lava dragon/Strategies`, `Skeletal Wyvern/Strategies`, `Venator/Strategies`, `Metal dragons/Strategies` and `Revenants/Strategies`, each answered by the parsed page of a fixture: `ownTable` is true for Frost Dragons, Lava Dragons, Skeletal Wyverns, Venators, Metal Dragons and Revenants and false for the fifteen others; Blue Dragons, whose special is Vorkath, and Basilisks, whose special is one monster page of twelve, are among those.
- `catalogue: a category with a page named after it that has a task page of its own is T1 and not marked` — a made-up gear title `Trolls/Strategies`: Trolls stays T1, offers the page, `ownTable` false.
- `catalogue: without the general page a T3 entry has no activity and a T1 entry still has its own`; `catalogue: without the slayer-tasks dataset Trolls is still T1 and Banshees has no task page`.
- `catalogue: the general tables of two categories are built apart` — the activities of Banshees and Turoth share no object; each names its own monsters.
- `catalogue: an entry is built once` — the same object on a second call.
- `sharedAttribute: every Blue Dragons row is a dragon; a row without the attribute, or with unknown attributes, gives none` — the Vorkath rows carry `dragon` and `undead`; the answer is `dragon`.
- `catalogue: a monster page shows the span of its rows' combat levels, their highest Slayer level and the attributes all of them carry` — and `attributes: null` for a page with a row whose attributes are not known.
- `catalogue: a page named after the category is offered when no boss and no monster page is` — the catalogue is given one more gear title, "Banshees/Strategies", that answers with the parsed page of a fixture: Banshees is then T2 with the choice `monster:banshees`, label "Banshees: wiki setup".
- `activity: a task carries its category, a boss the categories of its own rows and its boss task` — Vorkath: `categories` holds "Blue Dragons", `slayer.taskNames` is `['Vorkath']`.
- `catalogue: what an entry holds survives structuredClone` — except the catalogue object itself.

**Acceptance**
```
node scripts/data/validate-slayer.mjs --saved E:\Koding\gearscape-saved-2a   → "entries 117: T1 16, T2 34, T3 67", the six categories of Q3, "with a special: 39", "with a shared attribute: 14 (calculator)", 0 problems
```
The report repeats Q3.

**As built.** The figures of rule 10 were reproduced on the saved data with the app's own modules: 117 entries, T1 16, T2 34, T3 67; `ownTable` on Frost Dragons, Lava Dragons, Metal Dragons, Revenants, Skeletal Wyverns and Venators; 39 entries with a special (the 34 of T2, and Abyssal Demons, Aquanite, Fossil Island Wyverns, Gargoyles and Skeletons of T1); 14 entries with a shared attribute on the calculator's data, the fourteen section 2 names; 21 monster activities (18 monster pages and the three pages named after a category); two T3 entries with example loadouts (Cave Horrors, Warped Creatures) and two T2 entries with them (Araxytes, Gryphons); no entry without an activity. Building all 117 entries takes about a quarter of a second there. What the code does beyond the rules is written under 5.6 ("As built").

Rule 5b was read as its count demands. Taken by its words alone, "the page `<category>/Strategies`" also names `Aviansie/Strategies`: the category is "Aviansie", and so is one of its eight monster pages. That would be a seventh entry with `ownTable`, where rule 10 names six. The page is found by the second join, as the strategy page of one monster page of several, and is marked like the Basilisk Knight's: not. A test pins the case (`a monster page named like its category is one monster page of several …`). The cost is one sentence of task 9: on an Aviansies task the general table says "The wiki has no gear table for Aviansie." above the choice "Aviansie: wiki setup". Whether that task belongs with the six is a question for the user, with Q3; marking it is one condition in `specialsOf()` (a monster page whose name is the category's), and makes the count seven.

Without the `slayer-tasks` dataset (D25) 14 of the 16 T1 entries are still found. `Slayer task/Kurasks` and `Slayer task/Dark beast` are joined to Kurask and Dark Beasts by their infobox name alone, and the text of a gear page reaches the catalogue only through that dataset; the two are then T3 with the general tables.

**Commit.** `feat: build a Slayer activity for every wiki category`

---

### Task 7 — The table of required and protective items

**Files**
- Create: `src/shared/data/slayer-required-items.json`, `src/shared/setup/required.js` (`buildRequiredIndex` and `entryIds` alone; task 8 adds the rest)
- Modify: `src/shared/data/index.js`, `src/shared/data/validate.js`, `scripts/data/validate-slayer.mjs`
- Amendment: §11.5 (the rows as split below; the column "checked"; the Tortugan shield as a cape for the Dire gryphon and the Shellbane gryphon; Frost Dragons in the dragonfire row, D33; the names as `equipment.json` spells them; Fungicide spray without its empty version), §20.2 (the row "The Tortugan shield's strength, the dragonfire category list, and the list of light sources")
- Test: `test/shared/data/slayerTables.test.js`, `test/scripts/validateSlayer.test.js`, `test/shared/setup/required.test.js` (new: `buildRequiredIndex`, `entryIds`)

**Interfaces**
- Consumes: the saved page `Slayer equipment` and the saved leads (task 1); `wikiTables()` (2a 5.12).
- Produces: 5.2 (`slayer-required-items.json`, `validateSlayerRequired`, the second half of `validate-slayer.mjs`); of 5.7 `buildRequiredIndex` and `entryIds`.

**Behaviour**
1. (§11.5) Thirty rows. The table of §11.5 is the source; where one of its lines holds two things, it becomes two rows. The strength and the `checked` value of every row are final here: each was read for this plan on the saved page the last column names, by the method of rule 5. The script of rule 5 must find the same; a row for which it finds something else stops the task.

   | id | Categories (monsters) | Way | Strength | `checked` | Read on |
   | --- | --- | --- | --- | --- | --- |
   | 1 | Banshees | head: Slayer helmet (i), Slayer helmet, Earmuffs | required | slayerEquipment | the Earmuffs row links Banshee |
   | 2 | Aberrant Spectres | head: the two helmets, Nose peg | required | slayerEquipment | the Nose peg row links Aberrant spectre |
   | 3 | Dust Devils | head: the two helmets, Facemask | required | slayerEquipment | the Facemask row links Dust devil |
   | 4 | Smoke Devils | head: the two helmets, Facemask | required | lead | Smoke devil: "A slayer helmet, slayer helmet (i), or a facemask is required to kill these" (the Facemask row of the table links no smoke devil) |
   | 5 | Wall Beasts | head: the two helmets, Spiny helmet | required | slayerEquipment | the Spiny helmet row links Wall beast |
   | 6 | Sourhogs | head: the two helmets, each with `when` quest A Porcine of Interest; Reinforced goggles | required | slayerEquipment | the Reinforced goggles row links Sourhog |
   | 7 | Basilisks | shield: Mirror shield, V's shield | required | slayerEquipment | the Mirror shield row links Basilisk |
   | 8 | Cockatrice | shield: Mirror shield, V's shield | strong | slayerEquipment | the Mirror shield row links Cockatrice; the lead says "highly recommended" |
   | 9 | Cave Horrors | neck: Witchwood icon | recommended | slayerEquipment | the Witchwood icon row links Cave horror; the lead accepts Protect from Melee in its place |
   | 10 | Cave Horrors | inventory: the reminder "a light source", `find` "light source" | required | lead | Cave horror: "and a light source (unless a fire of eternal light is lit)" |
   | 11 | Killerwatts | feet: Insulated boots | recommended | slayerEquipment | the Insulated boots row links Killerwatt |
   | 12 | Fever Spiders | hands: Slayer gloves | required | slayerEquipment | the Slayer gloves row links Fever spider |
   | 13 | Drakes, Hydras | feet: Boots of Brimstone, Granite boots, Boots of stone | required | lead | Drake and Hydra: "must wear boots of stone, boots of brimstone, or granite boots" (the three table rows link the dungeon, not the monsters). `exempt` diary Kourend & Kebos, elite. `against` "the heat of the Karuulm Slayer Dungeon" |
   | 14 | Wyrms | feet: the same three | required | lead | Wyrm: the same sentence, for the wyrms in the Karuulm Slayer Dungeon. The same `exempt` and `against`; `place` Karuulm Slayer Dungeon |
   | 15 | Harpie Bug Swarms | shield: Bug lantern, version Lit | required | slayerEquipment | the row "Lit bug lantern" links Harpie Bug Swarm |
   | 16 | Lizardmen (Lizardman shaman) | set: shayzien5 | recommended | slayerEquipment | the row "Shayzien armour", pictured by Shayzien body (5), links lizardman shaman |
   | 17 | Gryphons (Dire gryphon, Shellbane gryphon); `bossTasks` The Shellbane Gryphon | cape: Tortugan shield | strong | slayerEquipment | the Tortugan shield row links Dire gryphon and Shellbane gryphon. `Slayer task/Gryphons`: "not necessary for normal gryphons" |
   | 18 | Turoth, Kurask | weapon by class. melee: Leaf-bladed battleaxe, Leaf-bladed sword, Leaf-bladed spear. ranged: the categories Bow and Crossbow with the ammunition Amethyst broad bolts, Broad bolts, Broad arrows. magic: Slayer's staff (e), Toxic staff of the dead, Staff of the Dead, Staff of Light, Staff of Balance, Slayer's staff | required | slayerEquipment | the Leaf-bladed spear row links Turoth and Kurask |
   | 19 | Vampyres (Vyrewatch, Vyrewatch Sentinel) | weapon, every class: Blisterwood flail, Blisterwood sickle, Ivandis flail, Hallowed flail, Sunspear | required | lead | Vyrewatch Sentinel: "can only be harmed with the Sunspear, Hallowed flail, Blisterwood sickle, Ivandis flail, Blisterwood flail" |
   | 20 | Rockslugs | inventory: Bag of salt | required | slayerEquipment | the Bag of salt row links "Rock slug". `autoKill` rockslugs |
   | 21 | Lizards (Desert Lizard) | inventory: Ice cooler | required | slayerEquipment | the Ice cooler row links "Desert lizard". `autoKill` desertLizards |
   | 22 | Mutated Zygomites | inventory: the page Fungicide spray, `except` Fungicide spray 0 | required | slayerEquipment | the Fungicide spray row links "Mutated Zygomite". `autoKill` zygomites |
   | 23 | Gargoyles; `bossTasks` The Grotesque Guardians | inventory: Rock hammer, Granite hammer, Rock thrownhammer | required | slayerEquipment | the Rock hammer row links Gargoyle. `autoKill` gargoyles |
   | 24 | Mogres | inventory: Fishing explosive | required | slayerEquipment | the Fishing explosive row links Mogre |
   | 25 | Molanisks | inventory: Slayer bell | required | slayerEquipment | the Slayer bell row links Molanisk |
   | 26 | Warped Creatures | inventory: Crystal chime | required | slayerEquipment | the Crystal chime row links Warped Terrorbird and Warped Tortoise |
   | 27 | Skeletal Wyverns, Fossil Island Wyverns | shield: Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Elemental shield, Mind shield | strong | lead | Skeletal Wyvern and Spitting Wyvern name the five shields against the icy breath |
   | 28 | Black Dragons, Blue Dragons, Red Dragons, Green Dragons, Metal Dragons, Lava Dragons, Frost Dragons | two ways. shield: Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield. inventory: class `superAntifire`, class `antifire` | recommended | unverified | No lead of one of these dragons is saved. `against` "dragonfire". See the note below |
   | 29 | Cave Bugs, Cave Slimes | inventory: the reminder "a light source", `find` "light source" | required | lead | Cave bug: "requiring a light source and a rope to enter" |
   | 30 | Cave Bugs, Cave Slimes | inventory: Rope | recommended | lead | Cave bug names the rope; Lumbridge Swamp Caves: "After one rope has been used, further ropes are not required" |

   In a head row the helmets stand first: the account is on the task when a Slayer row applies, and the helmet protects and carries the task bonus. Where §11.5 gives the items in another order, the order of this table is the one the app prefers, and the table says so in its `source` note.

   Row 28 is the one row the script cannot check, and it stays `recommended` (§20.2). Its seven categories were read by hand for this plan on other saved pages: the task pages of Black dragons ("basic dragonfire protection (such as an anti-dragon shield and extended antifire potion)"), Blue dragons ("some form of dragonfire protection should be considered"), Red dragons ("sufficient dragonfire protection is needed") and Metal dragons ("an anti-dragon shield mandatory if not using a super antifire potion"), and the shield lists and texts of `Green dragon/Strategies`, `Lava dragon/Strategies` and `Frost dragon/Strategies` (D33). The row's `source` names those pages.
2. Every item name is written as the saved data spells it: a worn item and a weapon as its `equipment.json` row ("Boots of Brimstone", "Staff of the Dead", "Staff of Light", "Staff of Balance"), an inventory item as its item row. `against` is `null` but in rows 13, 14 and 28, which have the wordings of the table; what a sentence names for the other rows is worked out by `againstOf()` (5.7).
3. A row whose `checked` is `unverified` may not be `required`: the validator refuses it. A later edit that adds such a row writes it as `strong`.
4. `validateSlayerRequired()` as in 5.2.
5. (§11.5 last bullet, §3.4) `validate-slayer.mjs`, second half. The saved page `Slayer equipment` is trusted only when it has one wikitable with at least 35 rows whose Earmuffs row links Banshee; otherwise the script stops with that as its one problem. It reads that table with `wikiTables()`: per table row the items its `plinkt` and `plinkp` templates name, the picture such a template names (`pic=`), and the pages its last cell links. A curated row is checked as a whole, in this order:
   - `slayerEquipment` when a table row names one of the curated row's items and its last cell links a monster page of the curated row, or its category. A table item is an item of the curated row when it equals the `item` of an entry, or that `item` behind its version ("Lit bug lantern" for Bug lantern, version Lit), without regard to case; for a set way, when the table row's picture is a piece of the set. A link is a monster of the row when it equals one of the row's `monsters`, or (a row without `monsters`) a monster page or a category of the row, with case, spaces and a final "s" ignored: "Rock slug" is Rockslug, "Mutated Zygomite" the category Mutated Zygomites, "lizardman shaman" the page Lizardman shaman.
   - else `lead` when the saved lead of one of the row's monster pages (its `monsters`, else the monster pages of its categories) holds the name of one of its items, or, for a reminder, its `find` words; case ignored.
   - else `unverified`.

   (§11.5 asks that the table row link the monster wherever the table holds the item. As written that cannot hold: the Facemask row links the Dust devil and not the Smoke devil, and the row of the helmets links no monster at all.) The script prints one line per row with what it found and the page it found it on, lists the unverified rows under "needs a person", and exits with 1 when a row's `checked` differs from what it finds or a `required` row is `unverified`.

**Tests to write first**
- `required items: the shipped table is sound against the fixture data` — `validateSlayerRequired` reports nothing.
- `required items: thirty rows; every category is a category of the data, and none is "Bosses"` — against `categories.json`.
- `required items: every worn item and weapon is an equipment row of exactly that name, in the slot of its way` — the Tortugan shield is worn in the cape slot; "Boots of brimstone" in place of "Boots of Brimstone" is reported.
- `required items: the Bug lantern counts only lit, and the Fungicide spray not empty` — through `buildRequiredIndex` with the fixture index: the entry of row 15 resolves to the one id of the version Lit; the entry of row 22 to the ten ids of "Fungicide spray 1" to "Fungicide spray 10" and not to that of "Fungicide spray 0".
- `required items: an entry that is no item is reported`; `… a worn entry in the wrong slot is reported` (Mirror shield in a head way; Tortugan shield in a shield way); `… two rows that lock one slot for one category are reported`; `… a strength, an autoKill key and a checked value outside the lists are reported`; `… a row with three ways, and two ways that are not a shield and an inventory way, are reported`; `… a reminder beside an item, or in a row that is not required, is reported`; `… a required row that is unverified is reported`.
- `required items: Frost Dragons stand in the dragonfire row and not in the wyvern row`.
- `validate-slayer: the Earmuffs row is checked on Slayer equipment, which links Banshee` — over `slayer-equipment.json`.
- `validate-slayer: "Rock slug" in the table is the monster Rockslug, "Mutated Zygomite" the category Mutated Zygomites`.
- `validate-slayer: the Bug lantern is found under the name of its lit version, the Shayzien set by the picture of its table row`.
- `validate-slayer: the Tortugan shield row links the Dire gryphon and the Shellbane gryphon, the two monsters of its row`.
- `validate-slayer: a reminder is checked by its words in the lead` — row 10 on the lead of Cave horror; a doctored `find` the lead does not hold makes the row `unverified`, which is refused for a `required` row.
- `validate-slayer: a row marked as checked on Slayer equipment, whose item the table lists for another monster, is refused` — a doctored row: Earmuffs for Trolls.
- `validate-slayer: a row whose item the table lists for another monster is checked on the lead of its own` — row 4: the Facemask row of the table links the Dust devil; the lead of Smoke devil names the facemask.
- `validate-slayer: a row neither source holds must be marked unverified`.
- `validate-slayer: a page Slayer equipment with fewer than 35 table rows, or whose Earmuffs row does not link Banshee, is not trusted`.

**Acceptance**
```
node scripts/data/validate-slayer.mjs --saved E:\Koding\gearscape-saved-2a   → one line per row; "21 on Slayer equipment, 8 on a lead, 1 unverified" (row 28); 0 problems
```
The report lists the unverified row and every row whose strength or `checked` value the script found different from the table of rule 1, with the sentence of the page.

**As built.**
- The script found every row where the table of rule 1 says: 21 on `Slayer equipment`, 8 on a lead, 1 unverified (row 28), 0 problems. Row 19 is found on the lead of Vyrewatch, the first of its two monsters ("such as the Ivandis flail, blisterwood weaponry, hallowed flail and sunspear"); the lead of the Vyrewatch Sentinel, which rule 1 quotes, names all five.
- `buildRequiredIndex()` and `entryIds()` were built here and not in task 8: the validator must resolve an entry as the app does, and the test of the Bug lantern and the Fungicide spray reads the index. `src/shared/setup/required.js` and `test/shared/setup/required.test.js` therefore exist; task 8 adds `requiredFor()` and `againstOf()` to them. `ResolvedRow` is written out in 5.7.
- `validateSlayerRequired()` takes one option more than first planned, `setSlots`, and does not yet hold the check of task 8 rule 6. What it reports beyond the list of 5.2 stands there under "As built".
- A lead is searched as plain text (`plainText()` over `stripInert()`), so an item named in the infobox alone does not count, and a class entry (the potions of row 28) is not looked for in a lead.
- "The table says so in its `source` note" (rule 1) is said in §11.5 of the amendment, above its table: a row's `source` is a list of wiki pages and can hold no note.
- `test/shared/setup/data.js`: `tables()` holds `slayerRequiredItems`.

**Commit.** `data: add the table of required and protective Slayer items`

---

### Task 8 — Required items in the selection

**Files**
- Modify: `src/shared/setup/required.js` (created in task 7 with `buildRequiredIndex` and `entryIds`; this task adds `requiredFor` and `againstOf`), `src/shared/setup/reasons.js`, `src/shared/setup/context.js`, `src/shared/setup/select.js`, `src/shared/setup/buildSetup.js`, `src/shared/bosses/readiness.js`, `src/shared/data/validate.js` (one more check, rule 6), `src/main/engines.js` (the required index in the context)
- Amendment: §8.3 step 3 (it runs before step 2; D28, D29, D13), §9.1 (`REQUIRED`), §9.5 (`MISSING_REQUIRED`, `REQUIRED_NOTE`), §11.5 "How the rows are used", §18.3 (invariant 7 as rule 5 below words it; the new rules 12 to 14, 17 and 18)
- Test: `test/shared/setup/required.test.js` (from task 7), `test/shared/setup/reasons.test.js`, `test/shared/setup/select.test.js`, `test/shared/setup/buildSetup.test.js`, `test/shared/setup/slayerSetup.test.js` (new), `test/shared/setup/invariants.test.js`, `test/shared/bosses/readiness.test.js`, `test/shared/data/slayerTables.test.js`, `test/main/engines.test.js`

**Interfaces**
- Consumes: the table of task 7, `Activity.categories` and `Activity.slayer.taskNames` (task 6), `ConditionIndex.sets`.
- Produces: 5.7 down to and including `selectSlots`; `REQUIRED_NOTE` and the forms and endings of `MISSING_REQUIRED` (5.3).
- This task changes the order of the slot walk of `select.js`, where today the weapon is picked first and the sets are decided by coverage. The decision table below is its contract, as the table of 2a task 11 was for the walk itself; where the two meet, this one says which line of the other holds.

**Behaviour**

1. `buildRequiredIndex()`, `requiredFor()` and `againstOf()` as in 5.7. `evaluateReq()` answers `exempt` and `when`: `exempt` removes the row only for `met` (D17), `when` admits its entry only for `met`. `requiredFor()` is the one place where a `MISSING_REQUIRED` or a `REQUIRED_NOTE` is made (D30); `selectSlots()`, `buildSetup()` and `summariseVariants()` take them from its answer.
2. *Found* (D29). An entry is found when the account holds a copy of one of its ids that is whole (not `broken`), is not marked "I can't use this" and is of the entry's version. An uncharged or degraded copy is found and carries `VARIANT_UNCHARGED` or `VARIANT_DEGRADED` as on any pick. `held`: a copy of an id of the row is in the bank, and nothing of the row is found; for the `ranged` part of a weapon row also: ammunition of the row is held, and no bow or crossbow that fires it.
3. *Where a row locks* (D28, D13). `lock` of a row that is not conditional, with a known bank:
   - a worn row with an entry found: when its strength is `required`; or the variant's `source` is `wikiGeneric`; or the slot's list of the variant (every part of every cell) names no item of the row;
   - the set row when it is complete: by the same three, the last read over the lists of all slots of the set;
   - the two-way row: when its state is `shield`, on every table;
   - never a weapon row (it restricts step 4) and never an inventory row.
4. *The order of the walk.* Step 3 of §8.3 now comes first. One walk (`run()`) does, in this order: the slots the rows lock; the sets of step 2; the weapon (steps 4 and 5) under the weapon row and the locked shield; the ammunition; the other slots. A set of step 2 one of whose slots a row has locked is not tried: it is off, and its pieces are passed over as the table of 2a task 11 says for a set that cannot be worn from the variant's lists. The set of a locked set row is on without a trial. The label hint of §8.4 works as in stage 2a, on the weapons a weapon row admits.
5. *Conditions on a locked item* (D29). An item a row locks in is worn whatever `onTask` condition it carries, from rows 1 and 2 of the condition table or from the wiki's own "(if on a Slayer task)" beside it, and whatever set rule a Shayzien piece carries. It gives an `EFFECT` only where its condition is met: a Slayer helmet (i) locked in for an account that is off task protects and carries no `EFFECT`. Invariant 7 of §18.3 then reads "A Slayer helmet or Black mask is picked only when `onTask` is true, or a row of the required-items table locks it in."

*Decision table: what a row does and what is said* (bank mode, a known bank). `requiredFor()` answers the state and makes the reason; the walk acts on `lock`, `found` and `weapon`; `buildSetup()` shows the reason as the last column says. Where no line fits a case, nothing is locked and nothing is said.

| Row and state | Slots | Reason of the row | Shown |
| --- | --- | --- | --- |
| Any row whose exemption is `met` | Untouched. | None: the row is not in the answer. | Nothing. |
| Any conditional row | Untouched. | `note`, conditional form. | Among the notes for a worn, set, weapon or two-way row; for an inventory row on its line (task 9). |
| Worn row, an entry found, `lock` | The slot's wiki list is walked over every part of its cells, rows ascending, tiers in order. The first alternative that stands for the id of a found entry is worn, with its row and tier. Where the list names none: the first found entry in the row's order, `wikiRow: null`. Primary reason `REQUIRED { against, strength }`; details and warnings as on any pick. The alternatives passed on the way are not recorded. | `note`, plain. | Not shown: the slot says it. |
| Worn row, an entry found, no `lock` | The normal walk. | `note`, plain. | Among the notes when the slot's pick is no item of the row. Not when it is: the pick keeps its wiki reason. |
| Worn row, nothing found | The normal walk. | `missing`, with `held` and `unless` where they hold. | Among the blockers. |
| Set row, complete, `lock` | Each slot of the set wears its found piece with `REQUIRED`, with row and tier where the slot's list names the piece. The set is on for every condition that asks for it. | `note`, plain, `all: true`. | Not shown. |
| Set row, complete, no `lock` | Step 2 decides the set as on any table. | `note`, plain, `all: true`. | Among the notes when a slot of the set holds no piece of it. |
| Set row, not complete | The normal walk; the set is incomplete as on any table. | `missing`, `all: true`. | Among the blockers. |
| Weapon row, `found` not empty | Step 4 walks the weapon lists. An alternative that is no weapon of the row for the class is passed over without a sentence; for `ranged` that is a weapon outside the row's categories, or one without found ammunition of the row of the kind it takes. A listed weapon that passes keeps its wiki reason. Where none passes: melee, magic and an `anyOf` row wear the first of `found` with the primary reason `REQUIRED`; `ranged` wears the best of `found` by `fillWeapon()` with `FILL_STAT`. For `ranged` the ammunition slot is then locked to the row's ammunition of the kind the weapon takes, the first found in the row's order, with `REQUIRED` and with `AMMO_TIER_UNVERIFIED` as for any ammunition the wiki's row does not pair with the weapon. | `note`, plain. | Not shown. |
| Weapon row, `found` empty | The normal walk for the weapon and the ammunition. | `missing`: it names the weapons of the class, for `ranged` the row's ammunition; with `held` where that holds. | Among the blockers. |
| Two-way row, state `immune` | The normal walk. | `note`, plain. | On the line of the potion (task 9). |
| Two-way row, state `shield` | The shield is locked as by a worn row: the first found shield of the row in the order of the slot's list where that names one, else in the row's order. `REQUIRED { against, strength }`. | `note`, plain. | On the line of a found potion (task 9); without one, not shown. |
| Two-way row, state `potionOnly` | The normal walk. | `note`, plain. | On the line of the potion, which carries `INV_NEEDS_SHIELD` (task 9). |
| Two-way row, state `none` | The normal walk. | `missing`, naming the entries of both ways. | Among the blockers. |
| Inventory row | Untouched. | `missing` when nothing is found and it is no reminder; else `note`. | Task 9: the line, and `missing` among the blockers. |

6. *What goes with a lock.*
   - With the shield locked, by a worn shield row or by the two-way row, step 4 passes over every two-handed weapon of the weapon lists with `SKIP_TWO_HANDED { item, shield, against }` (`shield`: the name of the locked copy), and no two-handed weapon is a fill candidate. The tie between the lists of step 4.5 then does not arise.
   - A locked head, neck, cape, hands or feet slot leaves the weapon walk exactly as it is without the row.
   - A category with a weapon row and a row that can lock the shield would ask for a weapon the shield rules out. The table has none (rows 18 and 19 share no category with rows 7, 8, 15, 27 and 28), and `validateSlayerRequired` reports a table that has.
   - Marking a locked item "I can't use this" makes it not found: the next found entry of the row is locked, or the row is reported with the ending for copies that cannot be used.
7. **Recommended mode** picks nothing. `buildSetup()` shows every `missing` among the blockers, and among the notes the `note` of every worn, set and weapon row that has one, and of the two-way row unless a potion's line carries it (task 9).
8. **An unknown bank** finds nothing and misses nothing: no blocker besides `BANK_UNKNOWN`, and the notes of rule 7, in both modes.
9. `summariseVariants()` carries `missingRequired`, the `missing` of `requiredFor()` for that variant, and walks with the same answer as `buildSetup()`: a summary and the setup of its variant hold the same picks. `buildReadiness()` puts the `missingRequired` of the variant it judges gear by among the cautions, after `GEAR_GAP` (§13.3); the state of a boss is then `caution`, never `locked`, through them.
10. `checkSetup` gains five rules, for bank mode with a known bank; in Recommended mode and with an unknown bank they check the blockers and the notes alone.
    - **12** For every plain worn row of `requiredFor()` that is not conditional, exactly one of these holds: the row locks, and its slot holds an item of the row with the reason `REQUIRED`; or an entry is found and the row does not lock, the slot carries no `REQUIRED`, and the row's plain note stands among the notes exactly when the pick is no item of the row; or nothing is found, a `MISSING_REQUIRED` with the row's `against` stands among the blockers and the slot carries no `REQUIRED`.
    - **13** A `REQUIRED` reason stands only on a slot a row locks, or on a weapon or ammunition a weapon row asks for. No slot carries one for a conditional row.
    - **14** With the shield locked by a row the weapon is not two-handed.
    - **17** For a weapon row that is not conditional: the weapon is a weapon of the row for the class, and for `ranged` the ammunition is an item of the row's ammunition of the kind the weapon takes; or a `MISSING_REQUIRED` with the row's `against` stands among the blockers. Never both, never neither.
    - **18** For a set row that is not conditional: it locks, and every slot of the set holds its piece with `REQUIRED`; or it is complete and does not lock, and its note stands exactly when a slot of the set holds no piece of it; or it is not complete, a `MISSING_REQUIRED` with `all: true` stands and no slot carries a `REQUIRED` of the row.
11. The engines build the required index with the dataset-only build and put it into the context. A table that is missing reads as a table without rows.

**Tests to write first** (`slayerSetup.test.js` holds the setups of whole tasks; activities come from the catalogue of task 6. "Every Slayer fixture activity" is: the entries of the 21 fixture categories, `monster:basilisk-knight`, and the fixture bosses a row applies to: Vorkath, the Alchemical Hydra, the Grotesque Guardians.)
- `reasons: REQUIRED_NOTE reads for one item and for several, plain and conditional, and with "all of" for a set` — "Recommended against Cave Horrors: Witchwood icon."; "Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs."; "If you fight Desert Lizard: Ice cooler is needed."; the set sentence of 5.3.
- `reasons: MISSING_REQUIRED reads for one item, for copies that cannot be used, and ends with the exemption` — "Needed against Rockslugs: Bag of salt. It was not found in your synced bank."; "… None that can be used was found in your synced bank."; "… Not needed with Elite Kourend & Kebos Diary."; `held` together with `all` is refused.
- `requiredFor: the Banshees row applies to a Banshees task and to no other`; `… the Gargoyles row applies to the Grotesque Guardians through their category and their boss task`; `… the Hydras row applies to the Alchemical Hydra`; `… a row is gone for an account with the elite Kourend & Kebos diary, and stays when the diaries are not synced`.
- `requiredFor: the Desert Lizard row is conditional until that monster is picked` — a Lizards task: its row has `conditional: true`, a note "If you fight Desert Lizard: Ice cooler is needed." and no `missing`; with `call.monster: 'Desert Lizard'` it is plain. A picked monster that is no page of the category counts as none.
- `requiredFor: the Wyrms row is conditional unless the location names the Karuulm Slayer Dungeon` — `against` is then "Wyrms in the Karuulm Slayer Dungeon", else "the heat of the Karuulm Slayer Dungeon".
- `requiredFor: the Sourhogs row counts a Slayer helmet only for an account that has finished the quest` — a hand-made activity with the category Sourhogs, mid bank, which holds a Slayer helmet (i) and no goggles: the helmet is found with the quest finished; with the quest open, and with no quests section, nothing is found and the row is `missing` with `held`: "Needed against Sourhogs: one of Slayer helmet (i), Slayer helmet, Reinforced goggles. None that can be used was found in your synced bank."
- `requiredFor: found means whole, not marked and of the named version` — a bank with an unlit Bug lantern alone: row 15 is `missing`, "Needed against Harpie Bug Swarms: Bug lantern (Lit). It was not found in your synced bank."; Earmuffs that are marked: `held`, "None that can be used was found in your synced bank."; an uncharged Dragonfire shield is found for row 27.
- `requiredFor: marking the locked item moves the lock to the next entry of the row, and then to a blocker`.
- `requiredFor: a row that is not required locks on a general table and leaves the wiki's own list its order` (D28) — the Tortugan shield row for a made-up activity that names the Shellbane gryphon, a bank with an Infernal cape and a Tortugan shield, three made-up tables: `wikiGeneric` → `lock`; `wiki` with a cape list that does not name the shield → `lock`; `wiki` with the cape list "Infernal cape, Fire cape, Tortugan shield" → no `lock`.
- `requiredFor: the row with two ways has four states` (D13) — Blue Dragons: the late bank is `immune` and does not lock; the mid bank and the early bank are `shield` and lock; a bank with Extended antifire and no shield of the row is `potionOnly`; the edge bank is `none`, with one `MISSING_REQUIRED` that names the four shields and the two classes.
- `requiredFor: one reason per row, and a row with two ways is reported once` — every Slayer fixture activity, every variant, every bank: no row has both `missing` and `note`, and `missing` of the answer holds each row at most once.
- `requiredFor: with an unknown bank nothing is found and nothing is missing`.
- `slayer setup: on a Banshees task the mid bank wears the Slayer helmet (i) of row 1, as required` — general "Melee": head pick Slayer helmet (i), `wikiRow: 1`, reason `REQUIRED` "Required against Banshees."; no blocker.
- `slayer setup: on a Banshees task the early bank wears its Earmuffs` — the wiki's head list holds neither helmet of that bank: pick Earmuffs, `wikiRow: null`, `REQUIRED`.
- `slayer setup: on a Banshees task the edge bank has a blocker and still a head` — it holds a Black mask (i) and none of the row: `MISSING_REQUIRED` "Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs. None was found in your synced bank." among the blockers, and the head slot holds the Black mask (i) of the wiki's row 2.
- `slayer setup: on a Trolls task nothing is required and the mid bank wears the Slayer helmet (i) as the wiki's first choice` — `WIKI_TOP`, with the `EFFECT` line.
- `slayer setup: off task a Slayer helmet still protects` — the Banshees activity for an account on another task, mid bank: the head is the Slayer helmet (i) with `REQUIRED` and without the `EFFECT` line; on the Trolls activity for the same account the helmet is passed over with `SKIP_NOT_ON_TASK`.
- `slayer setup: a helmet the wiki lists with "(if on a Slayer task)" is locked in all the same` — a made-up `wiki` table for a Banshees activity whose head cell reads "Slayer helmet (i) (if on a Slayer task)", as the Basilisk Knight's "Melee" table writes it: the helmet is locked in for an account that is off task, with `REQUIRED` and without `EFFECT`.
- `slayer setup: a Basilisks task locks the Mirror shield and passes over two-handed weapons` — mid bank on the general "Ranged" table, whose two listed weapons that bank holds are both two-handed: shield Mirror shield `REQUIRED`, `wikiRow: null` (the table has no shield list); `skipped` holds the Toxic blowpipe with `SKIP_TWO_HANDED` "Toxic blowpipe: two-handed, and Mirror shield is needed against Basilisks."; the weapon is the Rune crossbow, a fill. Without the row (a Rockslugs task on the same table: T3, the general tables, no worn row) the weapon is the Toxic blowpipe and the shield slot is empty.
- `slayer setup: the Basilisk Knight's own table wears the Mirror shield of its second row, as required` — `monster:basilisk-knight`, "Melee", mid bank: `REQUIRED`, `wikiRow: 2`.
- `slayer setup: a locked cape leaves the weapon walk alone` — a Gryphons task with the Dire gryphon picked, the general "Melee" table, the late bank with a Tortugan shield added: the cape is the Tortugan shield, `REQUIRED` "Strongly recommended against Dire gryphon."; weapon, shield and the `skipped` of both are those of the same table on a Rockslugs task, and no `SKIP_TWO_HANDED` stands anywhere. With no monster picked the cape is the walk's and the notes hold "If you fight Dire gryphon or Shellbane gryphon: Tortugan shield is recommended."
- `slayer setup: a Hydras task wears the Boots of stone of the mid bank; with the elite diary nothing is locked`.
- `slayer setup: a Hydras task without the boots says that they are not needed with the elite diary` — early bank, no diaries section.
- `slayer setup: a Turoth task with the general melee table wears a leaf-bladed weapon or reports that none was found` — a bank with a Leaf-bladed sword: weapon that sword, `REQUIRED`; the mid bank: `MISSING_REQUIRED` naming the three leaf-bladed weapons, and the weapon is the Abyssal whip of the wiki's row 3.
- `slayer setup: a Turoth task with the general ranged table wears a weapon it has broad ammunition for` — mid bank: the Toxic blowpipe of row 2 is no bow or crossbow and the Magic shortbow (i) of row 3 has no broad arrows in that bank, so the weapon is the Rune crossbow as a fill and the ammunition Broad bolts with `REQUIRED`. A bank without any broad ammunition: one `MISSING_REQUIRED` naming Amethyst broad bolts, Broad bolts and Broad arrows, "None was found …", and the slots are filled as on any task. A bank with Broad arrows and a crossbow alone: the same blocker with "None that can be used was found in your synced bank."
- `slayer setup: Kurask's own melee table keeps its wiki reasons` — a Leaf-bladed battleaxe of row 1 is `WIKI_TOP`.
- `slayer setup: a Lizardmen task names the Shayzien set only as "if you fight"` — `REQUIRED_NOTE`, conditional, `all: true`; with the monster picked and the set complete the five slots are `REQUIRED` on the general table, whose lists name no piece; the edge bank, which holds three of the five, has the warning "Recommended against Lizardman shaman: all of … Not all of them were found in your synced bank." and no piece locked.
- `slayer setup: on a Blue dragons task the mid bank wears its Anti-dragon shield` (D13) — general "Melee": shield Anti-dragon shield, `REQUIRED` "Recommended against dragonfire.", `wikiRow: null` (the Dragonfire shield of the list's third row is not in that bank); no blocker; the Dragon defender of row 2 is not worn.
- `slayer setup: with dragonfire immunity in the bank a dragon task keeps the wiki's shield` — late bank, the same table: the Avernic defender of row 1, with its wiki reason; no `REQUIRED` on the shield.
- `slayer setup: an antifire potion without a shield blocks nothing, and nothing of either way is one warning` — a bank with Extended antifire and no shield of the row: no blocker, the shield slot is the walk's; the edge bank: "Recommended against dragonfire: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield, dragonfire immunity, an antifire potion. None was found in your synced bank.", severity warn, once.
- `boss setup: Vorkath's "Melee" table locks the Anti-dragon shield of the mid bank and keeps the Avernic defender of the late bank`.
- `buildSetup: Recommended names what is needed where bank mode would lock a slot` — Banshees, early bank: the note `REQUIRED_NOTE` "Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs."; with the edge bank the blocker instead.
- `buildSetup: a row that leaves its slot to the wiki's list says what it recommends when the wiki's pick is another item` — the made-up table of the D28 test, a bank with an Infernal cape and a Tortugan shield: cape Infernal cape `WIKI_TOP`, and the note "Recommended against Shellbane gryphon: Tortugan shield."; a bank with the Tortugan shield alone: the shield is worn as "Wiki choice 3 of 3" and there is no note.
- `buildSetup: with an unknown bank nothing is called missing`.
- `boss setup: the Alchemical Hydra locks the feet` — `Alchemical Hydra/Strategies`, mid bank, on task: feet Boots of stone `REQUIRED`, `wikiRow: null`; early bank: the blocker.
- `summariseVariants and buildSetup pick the same items for every Slayer fixture activity` — every variant, every bank: the picked id of each of the eleven slots is the same in the summary's walk and in the setup.
- `summariseVariants and buildSetup agree on what is missing` — every fixture activity, every bank.
- `readiness: a missing required item is a caution, not a lock` — the Alchemical Hydra with the early bank.
- `invariants: rules 12 to 14, 17 and 18 hold for every Slayer fixture activity, every variant and every bank`.
- `checkSetup: each new rule fails on a doctored result` — one case per rule, each a sound result changed in one place: (12) the locked head replaced by another helm; (12) a blocker added for a row whose slot is locked; (13) `REQUIRED` put on a slot no row locks; (14) a two-handed weapon set beside a locked shield; (17) the Abyssal whip set as the weapon of a Turoth task that has a Leaf-bladed sword, without a blocker; (17) the Broad bolts replaced by Ruby bolts (e); (18) one of the five Shayzien slots replaced while the row locks.
- `required items: a category with a weapon row and a row that can lock the shield is reported` — a doctored table.
- `engines: the boss list names a missing required item among the cautions of its boss`.

**Acceptance.** The checks, and the four dry runs. The report lists, per bank, the bosses whose row gained a `MISSING_REQUIRED` and every boss whose pick changed through a row (the shield of the dragons' bosses through row 28 above all).

**As built.**
- What the contract gained is written into 5.3 and 5.7 under "As built (task 8)": `RowState.ids`, `RowState.weapon.ammo`, which row has a slot when two decide it, `SKIP_TWO_HANDED` on a held weapon no list names, and where a `REQUIRED_NOTE` is shown while nothing is picked.
- `scripts/dry-run.mjs` hands the engines `readTables()` and the boss table, and `slayer-required-items.json` is not among them until task 11 reads it: the four dry runs therefore pass unchanged, with no row applied. The engines were measured once over the saved data with the table handed in: self check 0 lines for the four banks, the longest stretch between two yields 25 to 40 ms over two runs (the budget is 50), and the dry run's own verdict OK.
- Measured that way, per bank (71 bosses, off task, every variant). Rows with a `MISSING_REQUIRED` among their cautions: early 4 (Shellbane Gryphon, Thermonuclear Smoke Devil, Alchemical Hydra, Grotesque Guardians), mid 1 (Shellbane Gryphon), late 2 (Shellbane Gryphon, Alchemical Hydra), edge 6 (those four, King Black Dragon and Vorkath). No boss changed state. Variants with a changed pick: early 7, mid 13, late 4, edge 0:
  - row 28 (dragonfire): the Anti-dragon shield is worn for the row on all five tables of the King Black Dragon and both of Vorkath, for the early and the mid bank. Where it replaced another pick: mid, the Dragon defender of KBD "Melee", "Melee Gravestone method" and of Vorkath "Melee"; early, the Rune kiteshield of Vorkath "Melee". Where the weapon was a two-handed fill it changed with the shield: early, Magic shortbow to Iron knife on three KBD tables and on Vorkath "Ranged"; mid, Magic shortbow (i) to Rune crossbow on KBD "Twisted Bow / Bowfa". Early, Vorkath opens on "Ranged" instead of "Melee" (its shield now counts from the wiki's list there).
  - row 4 (Smoke Devils): the Thermonuclear Smoke Devil's four tables wear the Slayer helmet (i) of the mid and the late bank off task, for what it protects from.
  - row 13 (Karuulm): the Alchemical Hydra's two tables wear the Boots of stone of the mid bank.
- With the shield locked and the weapon a fill, the sentence of the fill ("Estimated as the strongest ranged weapon found in your synced bank") is said of the one-handed weapons alone. The two-handed weapons that would have competed are named under the slot with `SKIP_TWO_HANDED`, and one of the slot's three places is kept for the best of them (early bank at Vorkath "Ranged": the Iron knife, and under it "Magic shortbow: two-handed, and Anti-dragon shield is needed against dragonfire."). The sentence of the fill itself is unchanged; whether it should say "that this setup can use", as the sentence of the other slots does, is a question of wording for the user (Q2).
- Tests: the fixtures give every row of the table an activity (`slayerFixtureActivities()` of `test/shared/setup/data.js`: the 117 tasks, the Basilisk Knight's page, three bosses), so "every Slayer fixture activity" is 121 activities and not the 25 this plan counted. The rules 12 to 14, 17 and 18 run over the 56 of them that a row names or that have monsters in the fixture rows, with a fifth bank that holds what the rows ask for. `contextFor()` carries `requiredIndex`, `callFor()` takes `task` and `monster`, and `taskCall(activity, variant, { onTask, monster, location })` builds the call of the Slayer view.
- Three tests of stage 2a changed with row 28 at Vorkath: the early bank's gear is judged by "Ranged" (`readiness.test.js`), and in `setupPanel.test.js` the mid bank's blowpipe is passed over as two-handed instead of by the label (no alternative line), and "Ranged" is shown first because it fits the bank best.

**Commit.** `feat: lock required items into a setup and report the missing ones`

---

### Task 9 — What to bring, and what the task says about the setup

**Files**
- Modify: `src/shared/setup/reasons.js`, `src/shared/setup/inventory.js`, `src/shared/setup/coverage.js`, `src/shared/setup/buildSetup.js`
- Amendment: §8.8 (`VARIANT_GENERIC` and D34), §9.6 (`INV_CLASS_FOUND`, `INV_CLASS_NONE`), §10.3 "Required items" (D14), §10.4 (the first rule under the table, as D13 reads it for row 28), §10.5 (D15), §11.3 (T2: no `VARIANT_GENERIC` on the six), §11.6, §16.6, §18.3 (rules 15, 16 and 19)
- Test: `test/shared/setup/reasons.test.js`, `test/shared/setup/inventory.test.js`, `test/shared/setup/coverage.test.js`, `test/shared/setup/buildSetup.test.js`, `test/shared/setup/slayerSetup.test.js`, `test/shared/setup/invariants.test.js`

**Interfaces**
- Consumes: `requiredFor()` (task 8), `sharedAttribute()` (task 6), the class index (2a 5.10).
- Produces: the rest of 5.7.

**Behaviour**
1. (§10.3, D14, D27) `requiredLines()` as in 5.7. `buildSetup()` puts them into `SetupResult.required` in both modes, from the answer of `requiredFor()` it already holds. This task makes no blocker: the `MISSING_REQUIRED` of an inventory row with items of which none is found is the one `requiredFor()` made (D30), and it stands among the blockers and in `VariantSummary.missingRequired` since task 8. A reminder gives a line and never a blocker. A conditional row is a line with `conditional: true`, whose reason names what it is for ("Needed for Desert Lizard."), and no blocker.
1a. (D13) The two-way row gives a line only when a potion is found, by its state: `immune` → the found member of `superAntifire`; `shield` → a found member of `antifire`, without a warning, because the shield is locked in (task 8), and no line when no potion is found; `potionOnly` → the found member of `antifire` with `INV_NEEDS_SHIELD { chosen }`; `none` → no line, the blocker names both ways. The warning stands in the state `potionOnly` and in no other, in both modes. The line's first reason is the row's plain `REQUIRED_NOTE`.
2. (§10.5, D15, D26) `genericChecklist()` as in 5.7: food, a prayer restore, the boost of the class. `buildSetup()` sets `checklist` exactly when the variant has no inventory and `otherInventories()` would show none for it; else `null`. A dragonfire line is no part of it: row 28 asks for that where the wiki says it is needed, as a required line (rule 1a).
3. (§11.3, §8.8, D34) The notes of 5.7, first in the list: `VARIANT_GENERIC { task: activity.title }` on a generic variant of an activity that is not `slayer:unknown` and whose `slayer.ownTable` is not true: on the six categories of D34 the sentence would be false, and no other is given in its place. `SLAYER_UNKNOWN_TASK { name: call.task.unknownName }` on `slayer:unknown` when the call carries the name; `WILDERNESS_TASK { master }` when `call.wilderness` is true; `TASK_ATTRIBUTE { attr }` for an activity of kind `slayerTask` whose rows `sharedAttribute()` answers for; then the `REQUIRED_NOTE`s the table of task 8 shows. Elemental weakness is never stated.
4. (§11.6, §11.3) `summariseVariants()` sets three flags from the labels (tab label and style, whole words, case ignored): `avoid` for a generic variant that names "wilderness" while `call.wilderness` is not true; `forced` for the same variant when it is true; `preferred` for any variant that names "wilderness" when it is true, and for any variant whose label holds a word of five or more letters of `call.task.location`.
5. `orderVariants()` (5.7): a `forced` table is the first of all tables; an `avoid` table comes after every table that is not, where `special` stands; a `preferred` table is moved to the front when it shares the footing of the first table (the same answers to partial, special, avoid, unmet and "a listed weapon was found") and its coverage is at most `PREFER_WITHIN` below that table's.
6. (D19) `variantReasonOf()` gives `VARIANT_DEFAULT` only when the variant would also be first without `forced` and `preferred`; `VARIANT_USER` is unchanged.
7. On a Wilderness task `location: wilderness` is met (2a 5.9 reads `call.wilderness`); the Wilderness weapons of row 8 may then fill and come first among magic weapons, as §8.5 says, whether or not row 8 is validated: the row then only admits them.
8. `checkSetup` gains three rules.
   - **15** Every inventory row of `requiredFor()` has exactly one line. A row with a found item: `status` is `owned`, `have` is what the bank holds of it, and no blocker of the row stands. A row with items of which none is found: `status` is `missing` and a `MISSING_REQUIRED` with the row's `against` stands among the blockers. A reminder: neither `have` nor `status`, and no blocker. A conditional row: `conditional: true` and no blocker.
   - **16** A result has a checklist only when it has no inventory, the checklist's heading is `INV_GENERIC`, every line that is annotated has `INV_CLASS_FOUND` with a member that is held or `INV_CLASS_NONE` with none held, and no checklist line has a status of the wiki grid.
   - **19** For the two-way row, when it is not conditional and the bank is known, by its state. `immune`: a line with a member of `superAntifire`, no `INV_NEEDS_SHIELD`, no blocker of the row. `shield`: in bank mode the shield slot holds a shield of the row with `REQUIRED`; a line exactly when a member of `antifire` is found, and without the warning. `potionOnly`: a line with `INV_NEEDS_SHIELD` and no blocker. `none`: a `MISSING_REQUIRED` with the row's `against`, and no line. No result holds `INV_NEEDS_SHIELD` on a required line while its shield slot holds a shield of the row.

**Tests to write first**
- `reasons: INV_CLASS_FOUND and INV_CLASS_NONE name the class by its noun` — "Shark is the best food found in your synced bank (200)." and "No prayer restore was found in your synced bank."
- `requiredLines: Rockslugs lists the Bag of salt with what the bank holds` — early bank: `have 60`, `status 'owned'`, `INV_REQUIRED` "Needed for Rockslugs."
- `requiredLines: with the auto-finish unlock the line says so and the item stays` — `autoKill.rockslugs: true` → the second reason `INV_AUTOFINISH`.
- `requiredLines: the unlocks of an account without the exporter are not known, and nothing is said of them` — `autoKill: null`.
- `requiredLines: a light source is a reminder: no count, no status, no blocker` — Cave Horrors.
- `requiredLines: the Ice cooler is only for the Desert Lizard until that monster is picked` — a Lizards task: one line with `conditional: true` and the reason "Needed for Desert Lizard.", no blocker; picked and not found: the line is `missing` and the blocker reads "Needed against Desert Lizard: Ice cooler. It was not found in your synced bank."
- `requiredLines: the Grotesque Guardians list the rock hammer` — boss activity; mid bank `owned`; early bank the blocker "Needed against Gargoyles: one of Rock hammer, Granite hammer, Rock thrownhammer. None was found in your synced bank."
- `requiredLines: with an unknown bank the lines name the items and claim nothing`.
- `genericChecklist: food, a prayer restore and the boost of the class, each with the first found member` — mid bank, general "Melee": Shark 200, Super restore, Super combat potion.
- `genericChecklist: a class with nothing found says so` — early bank and a ranged table: `INV_CLASS_NONE` for the Ranged boost.
- `requiredLines: a dragon task lists the potion that goes with what is worn` (D13) — Blue Dragons. Mid bank: one line with Extended antifire, `owned`, the reason `REQUIRED_NOTE` "Recommended against dragonfire: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield, dragonfire immunity, an antifire potion." and no `INV_NEEDS_SHIELD`: the Anti-dragon shield is locked in. Late bank: Extended super antifire, no warning, and the shield slot is the wiki's. A bank with Extended antifire and no shield of the row: the line with "Extended antifire gives full dragonfire protection only together with an anti-dragon shield or dragonfire shield." Early bank (a shield, no potion): no line. Edge bank: no line, and the one blocker.
- `buildSetup: the setup of a dragon task never warns of a shield it left in the bank` — every bank, every general table of Blue Dragons, and Vorkath's two tables: a result whose required lines hold `INV_NEEDS_SHIELD` has no shield of row 28 in its bank.
- `requiredLines: Frost Dragons ask for dragonfire protection like the other dragons, and an Elemental shield does not count` (D33).
- `genericChecklist: it never adds an antifire potion of its own` — a Drakes task and a Skeletal Wyverns task (rows made by hand, every row a dragon): three lines, none of a class of antifire.
- `genericChecklist: with an unknown bank it names the classes and nothing else`.
- `buildSetup: a general Slayer table has the checklist and no inventory; "Ranged (Wilderness Slayer)" has its wiki inventory and no checklist`.
- `buildSetup: a boss variant with a wiki inventory has no checklist; Zulrah, whose inventories stand below as examples, has none either`.
- `buildSetup: a general table says that the wiki has no gear table for the task` — Banshees: the first note is `VARIANT_GENERIC` "The wiki has no gear table for Banshees. This is the wiki's general Slayer setup."; Trolls has no such note.
- `buildSetup: where the wiki's own table for the task is one click away, the general table does not say that the wiki has none` (D34) — the catalogue of the task 6 test with the six gear titles: no general table of Frost Dragons, Lava Dragons, Skeletal Wyverns, Venators, Metal Dragons or Revenants carries `VARIANT_GENERIC`, in either mode; Blue Dragons, whose special is a boss, carries it.
- `buildSetup: an unknown task says that GearScape has no data for it, by its raw name` — `SLAYER_UNKNOWN_TASK`, and no `VARIANT_GENERIC`.
- `buildSetup: Blue Dragons says that every monster on the task is a dragon; Lizards says nothing about its monsters`.
- `buildSetup: the notes stand in the order of the contract`.
- `orderVariants: the general Wilderness table is never first off a Wilderness task` — with a bank that fills it best.
- `orderVariants: Krystilia's task opens on "Ranged (Wilderness Slayer)" and the setup says why` — `forced`; the notes hold `WILDERNESS_TASK` "Krystilia assigned this task, so it must be done in the Wilderness."; no `VARIANT_DEFAULT`.
- `orderVariants: a table named after the location leads when it is within a tenth of the best` — synthetic summaries: "Melee (Catacombs)" 0.50 against "Melee" 0.58 with the location "Catacombs of Kourend"; at 0.47 it does not lead.
- `slayer setup: on Krystilia's task a Wilderness sceptre may fill the weapon slot` — a bank with Accursed sceptre and no listed weapon, a magic table.
- `invariants: rules 15, 16 and 19 hold for every fixture activity, every variant, every bank and both modes`.
- `checkSetup: rules 15, 16 and 19 each fail on a doctored result` — (15) a line `owned` whose `have` is 0; (15) the blocker of a row removed while its line is `missing`; (16) a checklist next to an inventory; (19) `INV_NEEDS_SHIELD` put on the line while the shield slot holds the Anti-dragon shield; (19) a blocker of the two-way row next to its line.

**Acceptance.** The checks, and the four dry runs.

**As built.**
- What the contract gained is written into 5.7 under "As built (task 9)": the two checks of `inventory.js`, what a line carries where the contract was silent, the key orders, where each note stands, and `hasWord()`.
- Two things differ from the rules above. A skilling boss gets no default list (rule 2): food, a prayer restore and a combat boost say nothing of Tempoross. And a table that names the Wilderness is preferred for the Wilderness alone (rule 4): by the rule as written, the word "Slayer" of a location such as "Slayer Tower" would prefer the wiki's own "Wilderness slayer cave" table of `Slayer task/Abyssal demons`. (The labels are in the saved data; the game's names for Konar's locations are not, so no other collision could be looked for.) §10.5 and §11.6 of the amendment say both.
- The four dry runs pass unchanged, and no boss changed a pick, a default or a state: no boss has a general table, and a boss call carries no location and no master, so the three flags are false for every boss variant.
- Measured once over the saved data, outside the dry run (task 11 builds the Slayer pass): the 117 entries of the catalogue, every variant, the four banks, both modes, on task: 4,472 setups, 0 lines of `checkSetup`. 3,296 of them show the default list, 1,040 a wiki inventory of their own, and the other 136 stand above the inventories of their page's examples. No entry opens on the general Wilderness table without Krystilia, and every entry with general tables opens on it with her. `VARIANT_GENERIC` stands on the general tables of 95 entries (117 less the 16 of T1 and the six of D34), and `TASK_ATTRIBUTE` on the 14 categories section 2 names (attributes from the calculator's file).
- Tests: the lines and the list are unit-tested in `inventory.test.js`, the notes, the flags and the default variant in `buildSetup.test.js`, the order in `coverage.test.js`. Rules 15, 16 and 19 run over the same setups as rules 12 to 18 (`ruledRun()` of `invariants.test.js`), over the golden pages in both modes, and over a sixth bank that holds an antifire potion and no shield against dragonfire, the one state of row 28 no fixture bank has. `callFor()` takes `wilderness`, and `taskCall()` takes `master` and `unknownName`.
- Three assertions of task 8 changed with the order of the notes: on a general table `VARIANT_GENERIC` now stands before the `REQUIRED_NOTE` they looked for in the first place.

**Commit.** `feat: list what a task needs in the inventory and say what the task means for the setup`

---

### Task 10 — Engines, IPC and preload

**Files**
- Modify: `src/main/engines.js`, `src/main/ipc.js`, `src/preload.js`, `src/main/index.js` (only if the two new tables do not reach the engines through `tables` already); as built also `src/shared/setup/select.js` (one copy is carried once, see "As built")
- Amendment: §11.7 (T4 on task; a task read without monster data, D35), §16.7
- Test: `test/main/engines.test.js`, `test/main/ipc.test.js`, `test/preload.test.js`; as built also `test/shared/setup/select.test.js`

**Interfaces**
- Consumes: every shared module of tasks 4, 6, 8 and 9; the dataset of task 5.
- Produces: 5.8 without the event, the watcher, the smoke channel and the dry run.
- This task splits the caches of the engines (D9) while it adds two kinds of activity and the task context. Task 11 runs every task name through what it builds; the tests of rules 2, 4 and 6 must hold before that.

**Behaviour**
1. **Dataset-only build.** `slayer-tasks` joins the list datasets, so its fetch time is part of the dataset-only key. The build holds the task lookups (task 4), the required index (task 8) and one `createSlayerCatalogue()` whose `pages` answers a gear-table title from the parsed gear pages and any other title from the task pages of `slayer-tasks`, parsed once. No Slayer entry is built here: the catalogue builds one when it is asked.
2. **Account cache (D9).** `accountDataKey()` reads of `skills` the level of every skill and nothing else (no `xp`, no `rank`), and of the Slayer section the answer of `currentTask()` as `{ state, key, bossUnnamed }` with `master`, `location` and `autoKill`; every other section as in stage 2a. A real kill changes experience, the amount left and usually a stack of the inventory: the first two change no key, the third changes it, as it must (the owned pool reads the inventory). A test pins that no boss row and no setup of the fixtures differs when only experience differs. The account build makes the setup context at once and nothing more. The rows of the boss list are a second build with the same key, started by `bosses()`; `setup()` of a boss makes that boss's task context and summaries on demand and keeps them, so that neither a Slayer setup nor one boss's setup builds the 71 rows. A boss whose catalogue entry or whose summaries throw rejects `setup()` with the line stage 2a uses.
3. (§11.2, §11.7, §16.7) **`slayer(accountId)`** as in 5.8, from `currentTask()` and `resolveTask()`:
   - a boss task: tier `boss`, `activityId` `boss:<the first key>`, `choices` one entry per strategy page when the boss keys open several (the first with id `generic`), else `[]`: bosses that share one page are one choice (D20), so a Dagannoth Kings task has none and a Venenatis task has two;
   - a category: the entry of the catalogue; `choices` is `[]` without specials, else the task's own activity first (id `generic`, label "Wiki setup for this task" in T1, "Wiki's general Slayer setup" otherwise, kind `task`) and then the specials;
   - an unknown name (`kind: 'unknown'`): tier `T4`, `activityId` `slayer:unknown`, no choice, no monster; the name is logged once per session with `console.warn('Slayer task without data:', name)`;
   - a name that cannot be judged (`kind: 'noData'`, D35): the task with its name, amounts, master and location, `tier: null`, `category: null`, `activityId: null`, `shown: null`, no choice, no monster; `missing` names `monsters`. Nothing is logged: the name is not at fault;
   - `shown`: `manual.slayerVariant[<task key>]` when it is `'generic'` or the `activityId` of a choice; anything else stored there is ignored, not deleted.
   The view is put together on every call; nothing of it is cached but the catalogue entry.
4. (§11.3, §11.4, §11.6) **`setup()`** for the three kinds of activity (5.8). The call of a Slayer or monster activity: the task context of 5.8; `task` and `wilderness` from the account's current task when the activity is that task's own or one of its choices; `monster` when it is a page of the entry; `kcOf` as for a boss. `slayer:unknown` asked for while the account's task is an unknown name is that task's own activity: on task, with the raw name as `taskName` and as `call.task.unknownName` (D35); asked for in any other state it is off task and carries no name. The call of a boss is made by one function for the row of the list, for `setup()` and for `selfCheck()` (5.8): a boss that is the current task or a choice of it gets `task` and `wilderness` there, on top of what stage 2a gives it, so the row and the setup of one boss cannot be built from two calls. The variant is the one asked for, else `manual.variantChoice[activityId]`, else the default. Results are kept per activity, variant, mode, switch, monster and prices fetch time.
5. `chooseVariant()` accepts every kind of activity. `chooseSlayerSetup()` as in 5.8: it reads the account's task, refuses a choice that `slayer()` would not offer, and writes one key of `manual.slayerVariant`.
6. (§11.4) `bosses()`: every row is built from the call of rule 4 and carries `onTask`, the answer of `bossOnTask()` with the lookups.
7. `selfCheck(accountId, { scope = 'all' } = {})`: after the bosses, the current task: the task's own activity and every choice, the bosses among them, each through the call `setup()` makes for it, every variant, both modes, through `checkSetup`. `scope: 'task'` checks the current task alone and leaves the pass over all bosses out (the dry run of task 11 asks it once per run).
8. Degraded starts: without `slayer-tasks` the view names it in `missing` and tiers fall back (D25); without `gear-tables` or `equipment` the task card is whole and `setup()` answers with `result: null`; without `monsters` a boss task still opens its boss and any other task is shown without a tier and without a setup (rule 3, D35). None of these throws.
9. IPC and preload as in 5.8. `slayerGet` answers `null` without an active account, `slayerChoose` `false`.
10. Everything the engines return is plain JSON.

**Tests to write first — `engines.test.js`** (the registry of the tests holds the fixture values, the five Slayer gear pages included, and the `slayer-tasks` value built from the fixtures)
- `accountDataKey: new experience, a new amount, new points and a new streak give the same key; a new level, task, master, location or auto-kill flag another` — and: a task at amount 0 has the key of no task; a boss name beside another task changes nothing (D31); a changed inventory stack gives another key.
- `engines: new experience and a lower amount rebuild nothing` — the account stored again with more experience in three skills (no level changed) and a lower amount: `slayer()` reports the new amount; `setup()` answers with the same `result` object; spies on `summariseVariants`, `buildSetup` and `buildReadiness` count no further call.
- `engines: a kill that also changes an inventory stack rebuilds the one setup on screen and no boss row` — the same, with one stack of the inventory changed: `buildSetup` is called once more for the Slayer setup asked for, `buildReadiness` not at all until `bosses()` is asked.
- `engines: experience alone changes no row and no setup` — the fixtures' account with every skill's `xp` raised inside its level: the boss list and the setup of every fixture boss are equal to those built before, value for value.
- `engines: slayer() and a Slayer setup build no row of the boss list` — `buildReadiness` is never called.
- `engines: slayer() without a Slayer section says noSection`; `… without a task says noTask, with points and streak`; `… for "Boss" without a boss says bossUnnamed and names no activity`.
- `engines: a Trolls task is T1 and shows the tables of its task page`.
- `engines: a Blue dragons task shows the general setup and offers Vorkath` — tier `T2`; `choices` holds `generic` and `boss:vorkath`; `shown` is `slayer:blue dragons`; the setup's variant stands on `Slayer training`.
- `engines: choosing Vorkath is stored for the task and shown from then on` — `manual.slayerVariant['blue dragons']` is `'boss:vorkath'`; the setup of `boss:vorkath` has `context.onTask` true and, with the mid bank, the Slayer helmet (i).
- `engines: a stored choice that is no choice of the task is ignored` — `{ 'blue dragons': 'boss:zulrah' }`.
- `engines: chooseSlayerSetup refuses an activity the task does not offer, and any choice without a task`.
- `engines: a boss task of the exporter opens the boss on task` — `{ task: 'Boss', bossName: 'Zulrah' }`: tier `boss`, `boss:zulrah`, head Slayer helmet (i) with the mid bank.
- `engines: the same boss task from the RuneLite config opens the same activity` — `{ task: 'Zulrah' }`, source `runelite`; `canLag` true.
- `engines: an unknown task name shows slayer:unknown with its raw name and is logged once` — two calls, one `console.warn`.
- `engines: the setup of an unknown task is built on task` — "Frost wyrms", mid bank: `context.onTask` is true, the general "Melee" table wears the Slayer helmet (i) with its `EFFECT` line, the first note is `SLAYER_UNKNOWN_TASK` with the raw name, and no slot holds `SKIP_NOT_ON_TASK`. `slayer:unknown` asked for by an account on a Banshees task is off task and has no such note.
- `engines: a boss name left over beside another task opens the task, not the boss` — `{ task: 'Blue Dragons', bossName: 'Zulrah' }`: tier `T2`, `slayer:blue dragons`; the row of Zulrah in the boss list is off task.
- `engines: a Dagannoth Kings task opens one setup and offers no choice; a Venenatis task offers Venenatis and Spindel`.
- `engines: on a Kalphites task from the RuneLite config the general setup wears the Slayer helmet (i)` — the alias leads to Kalphite; the note `ON_TASK` names "Kalphite".
- `engines: a Slayer setup asked for while the account is on another task is built off task` — `slayer:trolls` for an account on Banshees: `context.onTask` is false and the Slayer helmet (i) is passed over with `SKIP_NOT_ON_TASK`, naming the task the account has.
- `engines: Krystilia's task opens on the Wilderness table; the same task without a master does not`.
- `engines: a picked monster counts only when it is a monster of the task` — Lizards with "Desert Lizard": the Ice cooler line is plain; with "Vorkath" it stays conditional.
- `engines: chooseVariant stores a variant of a Slayer activity and of a monster activity`.
- `engines: without slayer-tasks the view names it and Trolls is still T1`; `… without gear-tables the view has its task and the setup no result`.
- `engines: without monsters a task is shown without a tier, is not called unknown and is not logged; a boss task still opens its boss` — a Blue dragons task: `state: 'task'`, the name and the amount, `tier: null`, `activityId: null`, `missing` holds `monsters`, no `console.warn`; `setup()` of `slayer:unknown` for that account is off task and carries no `SLAYER_UNKNOWN_TASK`.
- `engines: the boss list marks the boss of the current task`.
- `engines: the row of a boss and its setup agree when the boss is a choice of Krystilia's task` — a Greater demons task from Krystilia, with K'ril Tsutsaroth among its choices: the row of K'ril Tsutsaroth in `bosses()` and `setup('boss:kril-tsutsaroth')` name the same default variant, the same weapon and the same `missingRequired`, and both were built with `wilderness` true and the same `task` (a spy on `summariseVariants` sees one call shape for both).
- `engines: selfCheck checks the setups of the current task, the bosses among its choices on task, and with scope 'task' nothing else` — a Blue dragons task: lines for a doctored `slayer:blue dragons` and for a doctored `boss:vorkath`; the call of the Vorkath check has `taskCtx.onTask` true.
- `engines: what slayer() returns survives structuredClone unchanged`.

**Tests to write first — IPC and preload**
- `ipc: the channel names` (18 channels) and `… exactly one handler per channel`.
- `ipc: slayer:get gives the view of the active account and null without one`.
- `ipc: slayer:choose refuses another account and a malformed choice, and answers false without an active account`.
- `ipc: setup:get takes the three kinds of activity id and refuses any other` — `boss:vorkath`, `slayer:blue dragons`, `slayer:unknown`, `monster:basilisk-knight` pass; `slayer:Blue Dragons`, `quest:x`, `slayer:` with 81 characters, `monster:a b` are a `TypeError`.
- `ipc: setup:get passes a monster on and refuses one that is no text or longer than 120 characters`.
- `preload: the shape of window.gearscape` — adds `slayer: ['choose', 'get']`.
- `preload: slayer.choose packs the choice and the account id`; `preload: setup.get packs a monster`.

**Acceptance.** The checks, the four dry runs (their time lines stay inside the budgets of stage 2a; the budget "new revision, same data" now also holds when the experience of every skill has risen), and `npm run package` exits 0. The report lists the rows and setups of the boss pass that changed, per bank; the task context of a boss does not change for an account without a task.

**As built.**
- `src/main/index.js` is unchanged: it hands the engines every curated table already. Section 5.8 says, under "As built", where the engines differ from what was planned; the points a later task meets first: the digest has the field `named`; in the state `bossUnnamed` the view carries the task, with a tier of null; `call.task` and `call.wilderness` are set whenever the account's own task is a task for the activity; `setup:get` wants `monster` written out.
- The account build reads what the task is, which builds the task's entry of the Slayer catalogue once per copy of the datasets: for an account on a category task the boss list parses two pages more than stage 2a's (the task page and `Slayer training`). The build yields once between the setup context and that reading.
- The test registry of `engines.test.js` holds the seventeen gear pages, so thirteen bosses have a setup there (the eleven of stage 2a, the Alchemical Hydra and the Grotesque Guardians) with 96 variants on 11 pages; the pins of the stage 2a tests moved with it, each with its working.
- A defect of stage 2a that the monster activities brought to light, fixed here with its test in `select.test.js`: where the special-attack list of a table names one item twice ("Dragon dagger(p++)" and "Dragon dagger" on `Skeletal Wyvern/Strategies`), one held copy was carried under both names, which rule 4 of `checkSetup` reports. A held copy now stands for the first name alone. No setup of the boss pass changed: no boss page has such a list.
- Measured once over the saved data, outside the dry run (task 11 builds the Slayer pass): the 117 categories, each once more with the master Krystilia, the 36 boss-task names in both forms, one unknown name and the bare "Boss", for each of the four banks: 308 views (T1 32, T2 68, T3 134, boss 72, T4 1, none 1), 842 setups of the task's own activity and its choices in both modes, none built off task, 0 lines of `selfCheck(…, { scope: 'task' })`, 0 requests. The slowest view took 15 ms and the slowest setup 12 ms. All 101 categories without tables of their own open on "Ranged (Wilderness Slayer)" with Krystilia. The boss pass of the four dry runs is unchanged, line for line but the times.

**Commit.** `feat: serve the current Slayer task and its setups`

---

### Task 11 — The dry run over every task name

The gate of this stage, built straight behind the engines (D36). Tasks 12 to 15 run it as one of their checks. A defect it finds in what tasks 4 to 10 built is fixed in this task, with a test in the test file of the module that had it, and named in the report.

**Files**
- Modify: `scripts/dry-run.mjs`, `scripts/smoke-profile.mjs` (`testAccount`); as built also create `scripts/dry-run-required.mjs` (the check of rule 5)
- Test: `test/scripts/dryRunReport.test.js`, `test/scripts/smokeProfile.test.js`

**Interfaces**
- Consumes: `slayer()`, `setup()` and `selfCheck(accountId, { scope: 'task' })` of the engines (task 10); the saved name lists and tables through `loadSaved()` (task 1); `src/shared/data/slayer-required-items.json` and `consumable-classes.json`, read with `readFileSync`.
- Produces: `slayerRuns`, `measureSlayerPass`, `requiredProblems` (5.8); `testAccount(bankName, at, { slayer = null, slayerSource = 'exporter', diaries = undefined, openQuests = [] } = {})`. As built also `slayerRunInput`, `requiredCheck`, `requiredCheckData` and `SLAYER_BUDGETS_MS` (5.8); `testAccount()` refuses a `slayerSource` the account model does not store for the section.

**Behaviour**
1. `testAccount()` takes what a run varies: the value and the source of the Slayer section (`null`: the section without a task, as today), a diaries section (left out when `undefined`, as today), and quests to leave open besides the one of stage 2a. Without the third argument it answers as before, so the smoke profile and the boss pass do not change.
2. **The runs** (`slayerRuns()`), in this order, each with the name the view must show and the state it must have:
   - (a) every one of RuneLite's 152 names as the RuneLite config writes it: `{ task: name }` with invented amounts, source `runelite`;
   - (b) every one of the exporter's 131 names as the exporter writes it, source `exporter`; the bare "Boss" must come out as `bossUnnamed`, every other name as a task;
   - (c) each of the 36 boss-task names once more in the exporter's boss form, `{ task: 'Boss', bossName: name }`;
   - (d) every category of the monster data but "Bosses" under its own name: 117 runs, so that no entry is left out because no list names it;
   - (e) every category that has a monster Krystilia assigns, once more with the master "Krystilia" (37 on the saved data);
   - (f) for every row of the required-items table that is limited to monsters, each of its categories once per such monster picked (six runs: Lizardman shaman; Dire gryphon and Shellbane gryphon; Vyrewatch and Vyrewatch Sentinel; Desert Lizard);
   - (g) for every row with a `place`, its categories once with a location that holds the place (Wyrms);
   - (h) for every row with an `exempt`, its categories once with a diaries section that meets it (Drakes, Hydras, Wyrms);
   - (i) for every entry with a `when`, its categories once with that quest left open (Sourhogs);
   - (j) one task with a boss name left over beside it, `{ task: 'Blue Dragons', bossName: 'Vorkath' }`, which must be shown as Blue Dragons (D31).

   485 runs on the saved data (152 + 131 + 36 + 117 + 37 + 6 + 1 + 3 + 1 + 1). Every run but those of (h) has a diaries section in which no diary is done, so that an exemption is known to be unmet and not merely unknown.
3. **Every run has an account of its own.** It is made by `applyPartial()` on an empty account from `testAccount()` with the run's sections, and handed to engines that have never seen another. A second Slayer section is never stored over a first: a section from `runelite` does not replace a fresh one from `exporter` (`sectionWins`), and the 152 runs of (a) would then test the task of the run before.
4. **Per run:** `slayer()`; then, for the task's own activity and every choice, every variant in both modes through `setup()` (a run of (f) passes its monster); then `selfCheck(accountId, { scope: 'task' })`; then `requiredProblems()` over every setup. The check of required items also runs over every setup of the boss pass of stage 2a.
5. **The check of required items is the script's own** (`requiredProblems()`), apart from `requiredFor()`, `buildRequiredIndex()` and the item index. It reads the table, turns names into ids by its own lookup (a worn item and a weapon: the equipment rows of exactly that name, of the named version alone where one is named, else with the ids the alias file maps to them; an inventory item: the item rows of that name, else of that page, without the `except` names; a class: the members of `consumable-classes.json` by item page), and reads the bank, the quests and the diaries of the run's account as they were fed. A reason is "of a row" when its `anyOf` holds the name of an entry of the row; a `REQUIRED` is of a row when it stands on the row's slot. Per row that applies to the activity by its categories or its boss task, for a setup of bank mode:
   - its `exempt` is met by the diaries fed → no reason of the row anywhere, and no line;
   - it is limited to monsters of which the run picked none and the activity names none, or to a place the run's location does not hold → no `REQUIRED` and no `MISSING_REQUIRED` of the row;
   - a worn row: an entry is counted when one of its ids is in the bank and its `when` is met by the quests fed. None counted → a `MISSING_REQUIRED` of the row among the blockers and no `REQUIRED` on the slot. One counted → the slot's pick is an id of a counted entry, with the reason `REQUIRED`; or, only for a row that is not `required` on a variant whose `source` is `wiki`, the slot carries no `REQUIRED` and, when its pick is no id of the row, a `REQUIRED_NOTE` of the row stands among the notes;
   - the set row: every piece in the bank → the five slots hold them with `REQUIRED`, or, on a `wiki` variant, the note rule of the worn row; else a `MISSING_REQUIRED` of the row;
   - a weapon row, by the combat class the view states for the variant (a variant without one is counted under "weapon rows not judged" and passed): melee, magic and an `anyOf` row: an id of the class's entries in the bank → the weapon is one of them; ranged: a bank weapon of the row's categories and bank ammunition of the row that it takes (§8.6) → the weapon's category is one of the row's and the ammunition is of the row's; else a `MISSING_REQUIRED` of the row;
   - the two-way row: a member of `superAntifire` in the bank → a required line that shows one, no `INV_NEEDS_SHIELD`, no blocker; else a shield of the row in the bank → the shield slot holds a shield of the row with `REQUIRED`, and no line carries `INV_NEEDS_SHIELD`; else a member of `antifire` in the bank → a line with `INV_NEEDS_SHIELD` and no blocker; else a `MISSING_REQUIRED` of the row;
   - an inventory row with items: one in the bank → a line of the row with the status `owned`; none → a line with the status `missing` and a `MISSING_REQUIRED` of the row; a reminder → a line without a status.

   Whatever a row shows that is none of this counts as "not reported". The four banks hold no marked and no broken copy of a row's item; those cases are the unit tests of task 8.
6. **The run fails** (exit 1) on:
   - a thrown error, or a line of the self check;
   - (a) a run whose view shows another name than the one it was fed, or another state than the one expected;
   - (b) a run whose `shown` is not its `activityId` (no run stores a choice);
   - (c) a setup of the task's own activity or of a choice whose `context.onTask` is not `true`;
   - (d) a boss-task name whose RuneLite form (a) and exporter form (c) do not give the same `activityId` and the same `choices`;
   - a run whose tier is `T4` or `null`, or a run of (d) without an activity or with a setup without a result ("categories without an activity");
   - a required row not reported;
   - a request attempted, or a budget exceeded.
7. **Budgets:** the slowest Slayer view 50 ms; the slowest setup 100 ms (as stage 2a); and "a kill" 50 ms: the account of a Blue dragons run, given an inventory section of two stacks, is stored again with more experience in three skills, a lower amount and one of the two stacks changed; then `slayer()` and the setup on screen are asked for again.
8. **The report** gains, as "<label>: <number>" lines and nothing else: runs; runs by tier (boss, T1, T2, T3, T4, none); runs shown under another name or state; runs that show another activity than their own; setups built; setups built off task; boss tasks that differ between the two forms; setups whose build threw; invariant violations; required rows applied, reported missing, not reported; weapon rows not judged; categories without an activity; categories with one shared attribute; whether the attributes came from the bucket (1) or from the calculator (0); the three times. It names no task, no item and no account.

**Tests to write first** (over the fixtures, with the name lists of `task-names.json`; the fixtures hold the monsters of 21 categories, so most names have no data there and the tests pin counts and the verdict's rules, not a green run)
- `smoke profile: testAccount takes a Slayer section, its source, a diaries section and quests to leave open; without them it answers as before`.
- `dry run: slayerRuns lists every name of both lists, the boss names in both forms, every category, and the extra runs the table asks for` — the count is pinned by hand from the fixtures with its working; a run of (f) carries its monster, a run of (g) its location, a run of (h) its diaries, a run of (i) its open quest.
- `dry run: every run has an account of its own` — two runs in a row, the first from the exporter and the second from the RuneLite config: the view of the second shows the second task.
- `dry run: the verdict fails on each of its conditions` — one made-up result per line of rule 6: a name shown that was not fed; a `shown` that is not the own activity; a setup built off task; the two forms of a boss task with different activities; a tier `T4`; a tier `null`; a category without an activity; a required row not reported; each budget; a request.
- `dry run: the check of required items judges each kind of row` — made-up views against the shipped table and a made-up bank, each sound and then wrong in one place: a worn row with another helm in the slot; a row whose exemption is met with a `REQUIRED` left on the feet; a conditional row with a blocker; a Slayer helmet locked for Sourhogs with the quest open; an unlit Bug lantern locked; a Turoth melee setup with the Abyssal whip and no blocker; a ranged one with Ruby bolts (e); a dragon setup with `INV_NEEDS_SHIELD` and an Anti-dragon shield in the bank; an inventory row with a `missing` line and no blocker.
- `dry run: the check of required items does not call requiredFor, buildRequiredIndex or the item index` — spies.
- `dry run: the report of the Slayer pass has only labels and numbers`.

**Acceptance**
```
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early    → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank mid      → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank late     → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank edge     → OK
```
Each prints "slayer runs: 485", "slayer runs by tier T4: 0", "slayer runs by tier none: 0", "slayer runs shown under another name or state: 0", "slayer runs that show another activity than their own: 0", "slayer setups built off task: 0", "slayer boss tasks that differ between the two forms: 0", "slayer categories without an activity: 0", "slayer required rows not reported: 0", "slayer invariant violations: 0", "slayer categories with one shared attribute: 14" (on the calculator's data) and "requests attempted: 0". If the count of runs or of shared attributes differs, the task stops and reports. The report gives, per bank, the runs by tier, the setups built and the required rows applied and reported missing, and every defect of tasks 4 to 10 that the pass found and this task fixed.

**As built.**
- What the contract gained is written into 5.8 under "as built". The check of required items is a module of its own, `scripts/dry-run-required.mjs` (554 lines that would have made the dry run a file of 1,600): of the app it imports the reader of an account's sections and nothing else, which a test holds it to. `slayerRuns()` takes the table of required items besides what was planned, and a run carries `diaries` and `openQuests`; `slayerRunInput()` gathers its argument from the saved data; `measureSlayerPass()` answers `{ stats, problems }`; `requiredCheck()` gives the counts of the report next to the lines of `requiredProblems()`; `requiredCheckData()` builds `data`, which also holds the sets of the condition table, the boss table and the monster rows. A `SetupView` carries neither the categories nor the boss-task names of its activity, so the check works out itself which rows apply: from the id and the title of the activity, the boss table and the monster rows.
- **One instance of the engines serves the whole pass** (rule 3 asks for engines "that have never seen another" account). What hangs on the datasets alone takes about 0.4 s to build over the saved data, so engines of its own for each of the 485 runs would cost over three minutes per bank; the whole dry run of a bank now takes under ten seconds. Every run still has an account of its own, built from an empty one, and all of them under the one id `rsn:test main`: what the engines keep from one account to the next (the digest of D9) is thereby part of what the pass tests, as in a session of the app in which the task changes. A run that showed the task or the setups of the run before fails by rule 6 (a) or (c).
- The bare "Boss" has no tier in the view, by design. It is counted under `boss` when it comes out as `bossUnnamed`, as its run expects; "by tier none" is a task that should have a tier and has none, and stays a failure.
- The check of required items also judges the setups that pick nothing (Recommended, an example loadout in bank mode), where rule 5 speaks of bank mode alone: the blockers and the lines as in bank mode, and for a worn, set or weapon row that counts its `REQUIRED_NOTE` among the notes (task 8 rule 7). An item marked "I can't use this" is not in the bank for the check.
- The report has five lines more than rule 8 lists: the four counts of the check over the boss pass ("required rows applied", "required rows reported missing", "required rows not reported", "weapon rows not judged", without a prefix), and "slayer requests attempted" (the Slayer pass has a dataset registry of its own). With `--account` the Slayer pass is left out and no line begins "slayer": the pass feeds accounts of its own with a synthetic bank.
- "A kill" is measured on an account of its own (a Blue dragons task, the bank, an inventory of two stacks). Its time counts only when the kill arrived: the second view shows one less to kill and the setup was built anew.
- Measured over the saved data (attributes from the calculator's file), the same for each of the four banks but for what the bank holds: 485 runs (boss 76, T1 56, T2 131, T3 222, T4 0, none 0); 6,238 setups, none off task; 0 lines of the self check; 2,244 required rows applied, of which reported missing early 924, mid 690, late 758, edge 1,954; 0 not reported; 0 weapon rows not judged; 14 categories with one shared attribute; 0 requests. The slowest view took 13 to 19 ms, the slowest setup 5 to 17 ms, a kill 1.4 to 3 ms. Every row of the table applies to at least one setup of the pass, on a task, on a boss and on a monster's own page. The boss pass: 52 required rows applied, reported missing early 34, mid 10, late 14, edge 52, none not reported. With the table of required items now handed to the engines of the boss pass, its reason counts moved as task 8 measured them (`REQUIRED`, `MISSING_REQUIRED`, `REQUIRED_NOTE`, `INV_REQUIRED` and `SKIP_TWO_HANDED` appear); no row of the boss list changed its state for any bank.
- **The pass found no defect** in what tasks 4 to 10 built. That it can find one was tried by hand with eight planted faults, each of which made the run fail on the right line: the quest of an entry ignored, an exemption ignored, a place ignored, a worn row that never locks, a potion warned of behind a locked shield, a weapon row that is never missing, a category task read as another task, a boss name read beside any task. An account that is stacked on the account of the run before makes `dry run: every run has an account of its own` fail with the name of the first task.
- Tests: `fixtureRaw()` does not hold the five gear pages of the Slayer fixtures yet (task 15 adds them to the profile), so the tests of the pass seed their cache from `slayerRaw()` and `goldenRaw()` of `dryRunReport.test.js`, which name their pages themselves. (Since task 15 `slayerRaw()` is `fixtureRaw()`.) `is offline unless --probe is given` now reads the script with CRLF line ends too.

**Commit.** `test: run every Slayer task name through the engines`

---

### Task 12 — Noticing a new task: change detection and the five-second check

**Files**
- Create: `src/shared/slayer/change.js`, `src/main/slayerWatch.js`
- Modify: `src/shared/setup/reasons.js`, `src/main/sync/index.js`, `src/main/sync/exporter.js`, `src/main/ipc.js`, `src/preload.js`, `src/main/index.js`
- Amendment: §9.8 (`SLAYER_TASK_CHANGED`), §11.8 (D7, D8; the pair that is compared is the task as `currentTask()` reads it, D31)
- Test: `test/shared/slayer/change.test.js` (new), `test/main/slayerWatch.test.js` (new), `test/shared/setup/reasons.test.js`, `test/main/sync/index.test.js`, `test/main/sync/exporter.test.js`, `test/main/ipc.test.js`, `test/preload.test.js`

**Interfaces**
- Consumes: `taskKey`, `tidyTaskName`, `currentTask` (task 4); `settings.slayerAutoOpen`.
- Produces: `change.js` and the watcher (5.4, 5.8), the event of 5.8, `SyncState.cycles` (5.1), the form of `SLAYER_TASK_CHANGED` (5.3).
- This task adds a second timer to the sync and the baseline of the watcher, the two places where a wrong order sends a banner nobody asked for or swallows one. The tests of a swap of the source, of "Boss" without its boss and of `select()` during a check are its guard, and the log line of rule 2 is what a later report of "it did not open" is read against.

**Behaviour**
1. (§11.8, D7, D31) `taskMoment()` and `taskChange()` as in 5.4. The moment is read through `currentTask()`: its key is the boss's for the exporter's "Boss" task and the task's in every other case, so the exporter's "Boss" with the boss "Vorkath" and RuneLite's "Vorkath" are one task, and a boss name left beside another task is not the key. No dataset is read.
2. (§11.8, D8) `createSlayerWatch()` keeps one account id and its last known moment. `observe(account, syncState)`: nothing while `syncState.cycles` is 0 or `account` is null (null also forgets the baseline); for another account than the one held, the moment is the baseline and nothing is sent; else `taskChange()` decides, and a moment that is known replaces the one held. The payload is that of 5.8, built with `reason()`; `open` is true only for `new`, from the exporter, with `slayerAutoOpen` on. For every event it sends, the watcher writes one line with `console.info` that holds the kind, the source of the section and whether the view is asked for ("slayer task change: new, exporter, opens the view"), and neither the task nor the account. A moment that is not known (no section; "Boss" without its boss) never replaces the baseline: the task before it stays the one the next known moment is compared with.
3. (D8) `sync`: `current.cycles` rises by one in every cycle, before its first `sync-status`. `select()` and `addByRsn()` do not count.
4. (§11.8) `src/main/index.js` calls `watch.observe(store.get(activeId), sync.state())` after every `sync-status` and `account-changed` the sync sends and after every store change of the active account. The watcher sends through `sendToWindow`. It never raises, focuses or flashes the window.
5. (§11.8, §16.7) `EVENTS.slayerTaskChanged`; the preload's `on()` accepts the name because `eventChannel()` knows it.
6. (base §5.3, D10) A second interval of 5,000 ms. A tick returns at once unless the sync is started, no cycle and no tick is in flight, the last window detection found a RuneLite window and the exporter folder exists. Else it runs the exporter step, then `whoIsOnline()` and `resolveActive()`, and sends `sync-status` only when a snapshot was applied or the active account changed. `cycle()` waits for a tick in flight before its first step, and so do `select()` and `addByRsn()`: an account is never made active in the middle of a check. `stop()` clears both timers.
7. `readExporterSnapshots(dir, { cache })`: `cache` is a `Map` the caller keeps, file name → `{ mtimeMs, size, parsed }`. A file whose size and modification time are those of its entry is not read; its parsed snapshot is used. A file that cannot be stat-ed, read or parsed has no entry afterwards. An entry whose file is gone is removed. It returns `{ snapshots, schemaError, read }`, `read` being the number of files read in this call. Without `cache` it reads every file, as before. The sync keeps one cache per run.

**Tests to write first**
- `taskMoment: no section is not known; a boss task without its boss is not known; no task is known and has no key`.
- `taskChange: none to a task is new; one task to another is new; a task to none is done`.
- `taskChange: the same task with a lower amount is nothing, with a higher amount it is new`.
- `taskChange: the exporter's and RuneLite's way of naming a boss task are one task`.
- `taskMoment: a boss name beside another task is not the key` — `{ task: 'Blue Dragons', bossName: 'Vorkath' }` has the key "blue dragons" and the name "Blue Dragons".
- `taskChange: a normal task after a boss task is a new task although the boss name stays in the section` — `{ task: 'Boss', bossName: 'Vorkath', amount: 3 }`, then `{ task: 'Blue Dragons', bossName: 'Vorkath', amount: 120 }`: `new`.
- `taskChange: from or to a moment that is not known is nothing`.
- `reasons: SLAYER_TASK_CHANGED reads with and without an amount`.
- `watch: nothing is sent before the first cycle of the session` — two different tasks observed with `cycles: 0`.
- `watch: the first value after the first cycle is the baseline` — task A at `cycles: 0`, task B at `cycles: 1`: nothing; then task C: `new`.
- `watch: the first value after another account became active is the baseline`.
- `watch: a new task from the exporter asks for the Slayer view` — `open: true`, reasons `[SLAYER_TASK_CHANGED]`, `canLag: false`.
- `watch: a new task from the RuneLite config never asks for the view and carries the sentence about the delay` — `open: false`, `canLag: true`, reasons `[SLAYER_TASK_CHANGED, SLAYER_LAG]`.
- `watch: with slayerAutoOpen off nothing asks for the view`.
- `watch: a finished task sends SLAYER_TASK_DONE and never asks for the view`.
- `watch: a new amount on the same task sends nothing`; `watch: the same task with a higher amount is a new task`.
- `watch: a swap of the source within one task sends nothing` — `{ task: 'Vorkath', amount: 40 }` from `runelite`, then `{ task: 'Boss', bossName: 'Vorkath', amount: 38 }` from `exporter`: nothing; the same for a Blue dragons task read from the config and then from the exporter.
- `watch: "Boss" without its boss, then the boss named, is one new task` — a Trolls task; then `{ task: 'Boss' }`: nothing, and the baseline stays Trolls; then `{ task: 'Boss', bossName: 'Zulrah' }`: one `new` whose `previous` is Trolls.
- `watch: every event is logged in one line that names neither the task nor the account` — a spy on `console.info`; a hostile task name does not reach the line.
- `watch: a task without a known amount has the sentence without one`.
- `watch: the payload survives structuredClone, and a task name is at most 80 characters`.
- `sync: state().cycles counts the cycles whose local part is done, and a select does not count`.
- `sync: the exporter is checked every five seconds while a RuneLite window is open` — the two intervals are 20,000 and 5,000 ms; a tick reads the exporter folder and asks neither the config, the windows nor the hiscores.
- `sync: no five-second check without a RuneLite window, without the exporter folder, before start() and while a cycle is in flight`.
- `sync: a cycle that falls due during a check starts when the check has ended`.
- `sync: a check that applies a snapshot announces it; one that finds nothing new sends no sync-status`.
- `sync: stop() clears both timers`.
- `sync: select() during a five-second check waits for it and changes no baseline` — a check in flight that applies a snapshot with a new task for the active account, and `select()` of a second account called before it ends; the watcher is a real one, fed as `src/main/index.js` feeds it: the new task of the first account is announced once, for that account; the second account's first value is its baseline and nothing is sent for it; a later task of the second account is one `new`.
- `exporter: a file is read again only when its size or modification time changed` — temp folder: `read` is 1, then 0, then 1 after the file was rewritten.
- `exporter: a file that could not be parsed is tried again on the next call`; `exporter: a file that is gone is forgotten`; `exporter: without a cache every file is read`.
- `ipc: eventChannel knows slayer-task-changed`; `preload: on() accepts slayer-task-changed`.

**Acceptance.** The checks.

**As built.**
- Sections 5.4 and 5.8 say, under "As built", where the watcher, the reader of the exporter files and the sync differ from the rules above. The points a later task meets first: the payload of a finished task has `task: null` and `canLag` as the section stands; a check answers `null` when it starts none; `readExporterSnapshots()` answers one field more, `read`, with and without a cache.
- Rule 6 is wider than written: a check also does not start while `select()` or `addByRsn()` settles the active account (`sync: no check starts while select() or addByRsn() is making an account active`). With the wait alone a check could begin after the choice was stored and before the account was switched, and hand over the snapshot of the old account after the switch, which is the order the wait is there to prevent.
- `src/main/index.js` wraps the `emit` of the sync: the window is sent the event first, then the watcher is shown the active account. The listener of the store does the same for a change of the active account. No test loads that file; the two task changes of the seeded smoke run (task 15) are what proves the wiring.
- In a smoke run no check ever runs: its stand-in for the window detection finds no RuneLite window. Task 15 hands its sections to the store, which the listener of the store sees.
- The modification time of an exporter file is the system's, and two writes within one tick of that clock under one size look like one file. The plugin writes seconds apart. The tests of the sync and of the reader set the modification time by hand for every write.
- A check that reads a file while the plugin writes it gets no snapshot of that account for five seconds. The account then counts as logged in by its window title alone, as in a cycle that meets such a file; with `latest.json` and the account's own file both half written at one moment and no title naming the account, the app could show another account until the next check. Not changed here: the cycle of stage 1 has the same gap.

**Commit.** `feat: notice a new Slayer task within seconds and announce it`

---

### Task 13 — The Slayer view

**Look and motion (added after the plan was written).** Since commit `bbed8ac` the renderer has a theme and motion layer: `src/renderer/styles/theme.css`, `src/renderer/styles/motion.css`, `src/renderer/motion.js`, and the boss list's search and sort. Tasks 13 and 14 build their views to fit it: read `docs/superpowers/specs/2026-10-13-gearscape-look-and-motion.md` sections 2, 4 and 6 first, use its tokens instead of new colours, join new lists, grids and cards to the look and the enter motion the way section 6 describes, and declare no animation or transition of a layout property (`test/renderer/motion.test.js` checks this). The Dashboard's ready bosses follow the order the main process sends, as section 7 records.

**Files**
- Create: `src/renderer/views/slayer.js`, `src/renderer/components/taskCard.js`, `src/renderer/styles/slayer.css`
- Modify: `src/renderer/components/setupPanel.js`, `src/renderer/views/index.js`, `src/renderer/styles/setup.css`
- Amendment: §16.2, §16.5 (the required lines and the checklist)
- Test: `test/renderer/views/slayer.test.js` (new), `test/renderer/components/taskCard.test.js` (new), `test/renderer/components/setupPanel.test.js`, `test/renderer/views/index.test.js`, `test/renderer/views/samples.js`

**Interfaces**
- Consumes: `slayer.get`, `slayer.choose`, `setup.get`, `setup.choose`, `account.setManual`, `settings.set` (preload, tasks 2 and 10).
- Produces: `taskCard`, `TIER_LABELS`, the panel additions and the Slayer view of 5.9. After this task `VIEWS` is `[account, bank, bosses, slayer, settings]`.

**Behaviour**
1. (§11.7, §11.8) `taskCard()`. The texts, word for word:
   - no Slayer section: the heading "Slayer data not synced" and "The task appears here after RuneLite has saved its settings, which can take up to five minutes, or within seconds with the Account Data Exporter plugin.";
   - no task: "No current task", with points and streak;
   - a boss task without its boss: "Boss task; the boss is not known yet";
   - a task: its name; "{amount} of {initialAmount} left" (a dash for a number that is not known, and "{amount} left" without the initial amount); the master and the location where they are known; the tier in the words of `TIER_LABELS`; points and streak; the unlocks as a plain list of their keys in words ("redDragons" reads "Red dragons"); the freshness chip of the section; the reason `SLAYER_LAG` when `task.canLag`. A task without a tier (the monster data is missing, D35) has no line for the tier. With `setupButton` it ends with a button "Open setup" that names the action `open-slayer`, for a task that has an activity only; that action is a global one of task 14, and until then no view asks for the button.
2. (§16.2, §16.5, §16.6) The panel: the four additions of 5.9. A required line shows the item (icon and name, or the reminder's text), "{have}" where it is known, a found or not-found mark only where `status` says so, and its reasons as lines; a conditional line is drawn under the sub-heading "Only for some monsters of this task". The checklist is a `<ul>` under its heading reason; a line shows the class in words, the item where one was found, and its reason.
3. (§11.8) `load()`: `slayer.get()`; for `state: 'task'` with a `task.shown` the setup of `task.shown` with `{ monster: state.monster }`; for a task without one (D35) no setup is asked for. The view state belongs to an account and a task: when `accountId` or the task's name differs from what the state holds, `monster`, `expanded` and `inventoryTab` are dropped before anything is asked. A setup that cannot be loaded leaves the card on screen and says so (`setupFailed`), as the Bosses view does.
4. (§11.3, §11.8) `render()`, from top to bottom: the notice for missing wiki data, which names the datasets of `missing`; the task card; for a task without an activity nothing more (the notice says why there is no setup, and no sentence about the task's name is shown); for a task with `choices`, a row of buttons "Setup for this task" with one button per choice, the one shown pressed; the note that the wiki has no gear table for the task is the panel's (`VARIANT_GENERIC`, `SLAYER_UNKNOWN_TASK`), and under the card stands the wiki link that goes with it, a button "Open {page} on the wiki": the page of the picked monster when one is picked, else the task's `wikiPage`, and no button for a task without one; the table "Monsters of this task" (page, combat level or its span, Slayer level, attributes; a dash for what is not known and "none" for a monster that is known to have no attribute) with, where the category has more than one monster page, a button "I am killing this one" per row and "Any monster" to undo it; the setup panel. The panel is given the `SetupView` with `taskSwitch: false`: in this view the account's own task decides, and there is nothing to switch.
5. Actions: `setup-mode`, `setup-toggle`, `setup-inventory` as in the Bosses view; `setup-variant` stores the variant of `task.shown` with the view's account id; `setup-unusable` with the account id; `slayer-choose` (`data-choice`) calls `slayer.choose` and reloads; `slayer-monster` (`data-monster`, empty for "Any monster") sets or clears `state.monster` and reloads.
6. `smoke()`: when the view shows a task with a setup: bank mode, the weapon row expanded, Recommended, bank mode again; and for a task with choices: the second choice (`slayer-choose`), then the first again. In the seeded run of task 15 that draws a general table with its badge, the block "Required for this task", the checklist, the row of choices and a boss chosen for the task.
7. `VIEWS` gains the view behind `bosses`.

**Tests to write first**
- `taskCard: the four states read as the plan writes them`.
- `taskCard: a task shows what is left of the initial amount, master, location, tier, points and streak`.
- `taskCard: an amount that is not known is a dash, never 0`.
- `taskCard: a task without a tier has no line for it and no "Open setup"`.
- `taskCard: a task from the RuneLite config carries the sentence about the delay; one from the exporter does not`.
- `taskCard: a hostile task name, master and location are escaped`.
- `setupPanel: a general Slayer table carries the badge "wiki general"`.
- `setupPanel: the required lines stand above the inventory, each with its sentences; a reminder has no mark`.
- `setupPanel: the checklist is a list under its heading and never a grid` — the block holds no element of class `inv-cell`.
- `setupPanel: a missing required item is a line among the blockers`.
- `setupPanel: a Slayer activity has no on-task switch`.
- `slayer view: no account`; `… not synced`; `… no task`; `… a boss task without its boss shows no setup`.
- `slayer view: a T3 task shows the note that the wiki has no gear table, and a wiki link`.
- `slayer view: a T2 task offers the general setup and each boss, and marks the one shown`.
- `slayer view: a T4 task shows the raw name and the general setup`.
- `slayer view: a task read without monster data shows the card and the notice for the missing data, asks for no setup and says nothing about the task's name` — the markup holds neither "no data for the task" nor a setup panel.
- `slayer view: the smoke steps choose the second choice and return to the first`.
- `slayer view: lists the monsters with combat level, Slayer level and attributes, and a picker only for more than one page` — attributes that are not known are a dash, a monster known to have none reads "none".
- `slayer view: the wiki link follows the picked monster`.
- `slayer view: the panel of a boss chosen for the task has no on-task switch`.
- `slayer view: load asks for the setup of task.shown with the picked monster`.
- `slayer view: a new task or another account drops the picked monster and what was expanded`.
- `slayer view: a setup that cannot be loaded leaves the task card on screen`.
- `slayer view: slayer-choose and a stored variant name the account`.
- `slayer view: hostile names are escaped`.
- `view registry: lists Account, Bank, Bosses, Slayer and Settings`.

**Acceptance.** The checks.

**Commit.** `feat: show the current Slayer task with its setup`

---

### Task 14 — Dashboard, banner and the setting

**Files**
- Create: `src/renderer/views/dashboard.js`, `src/renderer/styles/dashboard.css`
- Modify: `src/index.html`, `src/renderer/index.js`, `src/renderer/frame.js`, `src/renderer/views/index.js`, `src/renderer/views/bosses.js`, `src/renderer/views/settings.js`, `src/renderer/styles/app.css`
- Amendment: §16.8
- Test: `test/renderer/views/dashboard.test.js` (new), `test/renderer/frame.test.js`, `test/renderer/views/bosses.test.js`, `test/renderer/views/settings.test.js`, `test/renderer/views/index.test.js`, `test/renderer/views/samples.js`, `test/renderer/page.test.js`

**Interfaces**
- Consumes: the event of task 12, `taskCard` (task 13), `BossRow.onTask` (task 10).
- Produces: the rest of 5.9.

**Behaviour**
1. (D23) `navigate(id, patch)`: `patch`, when it is an object, is merged into the view's own state before the view loads. The handler context passes it on.
2. (§11.8) The Dashboard, from top to bottom and nothing else: the account header (name, mode, combat level, total level, a dash for what is not known); the task card with `setupButton: true`; "Ready bosses": every row of the boss list whose state is `ready`, in the order of the list, each with its name, its ladder tier, the sentence of its `stateReason` and a button that reads "Setup" or "Details" as in the Bosses view. Without an account: the empty state of the other views. With no ready boss: "No boss is ready yet." With a boss list that names missing wiki data: the notice of the Bosses view.
3. `open-ready-boss` (`data-boss`): `navigate('bosses', openBossPatch(accountId, key))`, which is `{ accountId, open: key, onTask: undefined, expanded: undefined, inventoryTab: undefined }` with the account of the list on screen. The Bosses view opens a boss its state names, as it does today. (First written as `{ open: key, expanded: undefined, inventoryTab: undefined }`: the Bosses view's `load()` drops `open` while its state is not tied to the list's account, which is the case on its first visit, so that patch opened nothing from a fresh start; see 5.9.)
4. (§11.8, §16.8, D24) The banner. `src/index.html` gains `<div id="banner"></div>` between the top bar and the content. `frame.js` gains two pure functions:
   - `bannerAfter(payload, { banner, viewId, accountId })` → `{ banner, open: boolean }`: a payload for another account than the one on screen changes nothing; `payload.open` gives `{ banner: null, open: true }`; on the Slayer view the banner is `null`; else the payload is the banner (a finished task replaces the banner of a new one, and the other way round);
   - `taskBanner(banner, now)`: the reasons of the payload as lines; for a new task a button "Open setup" (`open-slayer`); always a button "Dismiss" (`dismiss-banner`).
   `renderer/index.js` subscribes to `slayer-task-changed`, keeps the banner in its store, draws it with the frame, navigates to the Slayer view when `open` says so (a reload when that view is on screen), and removes the banner when the Slayer view is opened by any means and when `account-changed` names another account. This wiring has no unit test, because `renderer/index.js` cannot be loaded under plain Node; the two task changes of the seeded smoke run prove it in the real app (task 15, D37).
5. (§11.8, §16.8) The Settings view gains the card "Slayer" with one checkbox, "Open the Slayer view when my task changes", and under it: "With the Account Data Exporter plugin a new task is seen within seconds and the view opens by itself. A task read from RuneLite's own settings can be up to five minutes old, so GearScape then shows a banner and leaves the view alone." The input `slayer-auto-open` stores `slayerAutoOpen`.
6. (§11.4) The Bosses view shows the badge "On task" on a row whose `onTask` is `true`.
7. `VIEWS` is `[dashboard, account, bank, bosses, slayer, settings]`.

**Tests to write first**
- `bannerAfter: a payload for another account changes nothing`.
- `bannerAfter: open asks for the Slayer view and leaves no banner`.
- `bannerAfter: on the Slayer view no banner is kept`.
- `bannerAfter: a finished task replaces the banner of a new one`.
- `taskBanner: a new task shows its sentence, "Open setup" and "Dismiss"`.
- `taskBanner: a task from the RuneLite config shows the sentence about the delay as well`.
- `taskBanner: a finished task shows its sentence and no "Open setup"`.
- `taskBanner: nothing for no banner; a hostile task name is escaped`.
- `page: index.html has the banner element renderer/index.js looks up` (the existing id test covers it once `index.js` asks for it).
- `dashboard: no account`.
- `dashboard: shows the account header, the task card with its button and the ready bosses`.
- `dashboard: lists only the bosses whose state is ready, in the order of the list`.
- `dashboard: says so when no boss is ready, and when wiki data is missing`.
- `dashboard: the four Slayer states read as in the Slayer view`.
- `dashboard: open-ready-boss opens that boss in the Bosses view`.
- `dashboard: a level that is not known is a dash; hostile names are escaped`.
- `bosses view: a row of the current task carries "On task"`; `bosses view: opens the boss a navigation named`.
- `settings view: the Slayer card shows the setting and says what happens for each source`; `settings view: slayer-auto-open stores the checkbox`.
- `view registry: lists Dashboard, Account, Bank, Bosses, Slayer and Settings, the Dashboard first`.

**Acceptance.** The checks, and `npm run package` exits 0. The fresh smoke pass opens the Dashboard first, without an account, and passes.

**As built.** The patch of rule 3 names the account (`openBossPatch`, 5.9): with `open` alone the Bosses view dropped the boss on its first visit. The Dashboard's `load()` answers two more fields, `slayerFailed` and `listFailed`: a Slayer task or a boss list that cannot be loaded leaves the rest of the first view on screen with a note. The ready bosses join the tile ripple of `motion.css` (`.ready-bosses`), and the banner is a `.note-box` styled in `app.css`, outside `#content`. `test/renderer/views/index.test.js` reads the global actions of `renderer/index.js` from its source and pins them (`open-slayer` and `dismiss-banner` are among them). The renderer wiring (subscription, banner, navigation) has no unit test; the two task changes of the seeded smoke run prove it (task 15).

**Commit.** `feat: add the Dashboard, the task banner and the Slayer setting`

---

### Task 15 — Stage verification

The dry run over every task name is task 11's. This task proves the stage in the real app, where the watcher, the event, the banner and the two views meet for the first time, and brings the documents in line.

**Files**
- Modify: `scripts/smoke-profile.mjs`, `src/main/smoke.js`, `src/main/index.js`, `src/preload.js`, `src/renderer/index.js`, this plan (sections 5 and 7 as built, section 8), the amendment (§20.1 "Slayer": the figures of this stage; §20.2: what Q1 settled, and the open point of D31)
- Test: `test/scripts/smokeProfile.test.js`, `test/main/smoke.test.js`, `test/preload.test.js`, `test/shell.test.js` (only if a rule of it names the preload's surface)

**Interfaces**
- Consumes: everything of tasks 10 to 14.
- Produces: `SMOKE_STEP_CHANNEL`, `SMOKE_STEPS`, `smokeTaskSection` and `window.gearscape.smokeStep` (5.8, D37).

**Behaviour**
1. **The seeded profile.** `fixtureRaw()` hands over the twelve golden pages and the five Slayer gear pages (`Slayer training` among them) with their bucket rows. `buildSmokeProfile()` seeds "Test Main" with the mid bank on a Blue dragons task (87 of 130, no master), from the exporter. That is a T2 task with a row of the required-items table: the general tables, a choice (Vorkath), a locked shield and a required line. (A Trolls task, as first planned, is T1: the real app would never have drawn a general table, the badge "wiki general", the block "Required for this task", the checklist or the row of choices, which are the paths of 101 of the 117 entries.)
2. **`seededRunProblems()`** also asks `engines.slayer()` and the setup of its `shown` activity in both modes, and reports: no task; a tier other than T2; no choice; a setup without a result; a default variant whose `source` is not `wikiGeneric`; a bank-mode result without a required line; a result without a checklist; a shield slot without the reason `REQUIRED`.
3. **The seeded pass in the renderer.** The Dashboard first (the task card and the ready bosses), the Bosses view as before, and the Slayer view, whose smoke steps (task 13 rule 6) show the setup in both modes, choose the boss and return to the general setup.
4. **Two task changes through the real wiring** (D37), in a smoke run that has an active account, after the views' own steps. The renderer drives them and reports with `console.error`, which fails the run:
   - it navigates to the Dashboard and awaits `smokeStep('new-task')`. The main process stores a Banshees task from the exporter; the store's change reaches the watcher, the watcher sends the event, and the renderer must navigate by itself. The step fails unless the Slayer view is on screen within five seconds, shows the new task's name, and the banner element is empty. Banshees is T3 with a worn row: the view then draws a locked head slot and a task without choices;
   - it navigates to the Dashboard again and awaits `smokeStep('new-task-quiet')`. The main process stores `slayerAutoOpen: false` and then a Trolls task. The step fails unless, within five seconds, the banner element holds a button that names `open-slayer`, and the view on screen is still the Dashboard. It then runs that button's action and fails unless the Slayer view shows the Trolls task (T1) and the banner is gone.

   On the fresh pass there is no account and the steps are not run.
5. **The main side of the two steps.** `SMOKE_STEP_CHANNEL` is handled only when the run is a smoke run with a seed, and only for the app's own window; in every other run no handler exists. The handler waits for one finished sync cycle (`sync.refresh()`), so that the watcher holds its baseline (D8); for `new-task-quiet` it stores the setting first; then it hands `smokeTaskSection(step, Date.now())` to the account store as the sync does for an exporter snapshot. It touches no file outside the smoke profile, and the profile holds no `.runelite` folder.
6. Zero outbound requests in both passes, as before.
7. Run everything (the commands below) and write the results into section 7 of this plan under each task ("As built"), bring section 5 in line with the code, and update §20.1 and §20.2 of the amendment with the figures of this stage: the 117 entries and their tiers, the 39 with a special, the six of Q3, the 485 runs of the dry run, the count of entries with a shared attribute and the data it was counted on.

**Tests to write first**
- `smoke profile: the seeded account is on a Blue dragons task, and the profile holds the general Slayer page`.
- `seededRunProblems: finds nothing in a run that shows the task and its setup`; `… says that the seeded run shows no Slayer task`; `… says that the Slayer setup has no result`; `… says that the task offers no choice, has no required line, has no checklist, or wears no required shield` — one doctored view each.
- `smoke: smokeTaskSection gives a Banshees task and a Trolls task from the exporter, and refuses any other step`.
- `smoke: the step channel is no channel of the app` — `CHANNELS` does not hold it, and `eventChannel()` does not know it.
- `preload: smokeStep invokes the step channel with the step's name`; `preload: the shape of window.gearscape` gains `smokeStep`.

**Acceptance**
```
npm test
npm run smoke                                                                  → [fresh] SMOKE OK, [seeded] SMOKE OK (outbound 0), SMOKE OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early    → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank mid      → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank late     → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank edge     → OK
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems
node scripts/data/validate-slayer.mjs --saved E:\Koding\gearscape-saved-2a    → 0 problems
node scripts/data/check-parsers.mjs --saved E:\Koding\gearscape-saved-2a      → OK
npm run package                                                                → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
```
The seeded pass must be seen to fail once before it is trusted: with the line that calls the watcher taken out of `src/main/index.js`, `npm run smoke` prints `SMOKE FAIL` for the first of the two steps; with the subscription taken out of `src/renderer/index.js` likewise. Both lines are put back, and the report says that both were tried. The report gives the verdict lines of the smoke run, the figures of the four dry runs as task 11 prints them, and lists what is still open with the word it needs.

**As built.**
- What the contract gained is written into 5.8 under "As built (task 15)": the handler is `runSmokeStep()` and `registerSmokeSteps()` of `smoke.js`, so that it is tested without Electron, and `src/main/index.js` calls the second once, in the seeded block of `onReady`, without naming the channel (`test/shell.test.js` holds it to that; the rule of that file that counts `.handle(` in `index.js` is why the `ipcMain.handle` lives in `smoke.js`). `seededRunProblems()` takes `settings` besides: the mode is a setting the engines read, so the Slayer setup is asked for with `setupMode` stored for each mode and the mode found put back. It does so right after the cycle and before the boss list, while the page has not reached a view whose smoke steps change the mode, and it reports a setup that came in another mode than the one asked for rather than judging it. `scripts/smoke-profile.mjs` exports `SMOKE_SLAYER_TASK`.
- `fixtureRaw()` now holds the five gear pages of the Slayer fixtures, so the profile has 17 gear pages and 10 task pages with text (Trolls and Kurasks besides the eight). In `test/scripts/dryRunReport.test.js` `slayerRaw()` is `fixtureRaw()`, and the two tests of the boss pass that pin counts of the twelve golden pages (`measures a seeded cache without a request`, `counts a request the datasets try`) seed from `goldenRaw()`; no pinned figure changed.
- The renderer knows the two task names and the tier of the second (rule 10 keeps `src/main` out of its imports). Each condition is polled every 50 ms for up to 5 s, and the check of a step reads the router, what the loader last drew (its data and the `.task-name` of the card on screen) and `#banner` itself; a step that fails logs one line with `console.error` and the second step still runs. "Runs that button's action" is a `click()` on the banner's own button, which goes through the page's click listener and the global action.
- The two wire cuts, each tried once and put back. Without `lookAtTask()` in the store's listener: `SMOKE FAIL` with both steps ("the Slayer view did not come up with the new task within 5000 ms …", "no banner with "Open setup" came within 5000 ms"); the watcher then logged one change, Banshees, late, when the second step's cycle showed it the account, and not Trolls. Without `api.on('slayer-task-changed', …)`: the watcher logged both changes and the run failed with both steps. With both lines in place both steps pass, in `npm run smoke` and in the packaged `GearScape.exe --smoke` on a seeded profile (`SMOKE OK (images 133, outbound 0)`).
- Verdicts: `[fresh] SMOKE OK (images 0, outbound 0)`, `[seeded] SMOKE OK (images 132, outbound 0)` (132 to 144 over three runs: how many icons are asked for depends on what the page has drawn when a step moves on), `SMOKE OK`; the packaged `GearScape.exe --smoke` prints `SMOKE OK (images 0, outbound 0)`. The four dry runs print `OK` with the Slayer figures of task 11 unchanged: 485 runs (boss 76, T1 56, T2 131, T3 222, T4 0, none 0), 6,238 setups, none off task, none that threw, no invariant broken, 2,244 required rows applied, reported missing early 924, mid 690, late 758, edge 1,954, none not reported, 14 categories with one shared attribute (calculator), 0 requests; the boss pass 52 required rows applied, reported missing 34, 10, 14 and 52. The slowest Slayer view took 13.9 to 18.7 ms, the slowest Slayer setup 6.9 to 19.2 ms, a kill 1.4 to 2.3 ms, the longest stretch between two yields 35.8 to 37.0 ms (budget 50). `validate-curated.mjs`: 0 problems (rows 8 to 14 named as not validated); `validate-slayer.mjs`: 0 problems, 117 entries (T1 16, T2 34, T3 67), 39 with a special, the six of Q3, 14 shared attributes (calculator), one row that needs a person (28); `check-parsers.mjs`: OK. §20.1 and §20.2 of the amendment carry these figures, what Q1 settled (nothing yet) and the open point of D31.

**Commit.** `test: verify stage 3a end to end`

---

## 8. Deferred

What stage 3a deliberately leaves out, so a review does not report it as missing.

**To stage 3b (Skilling, progress, upgrades)**
- Skilling kit and guide setups, the Skilling view, `skilling-sets.json`, `skilling-activities.json` and the `KIT_*` and `GUIDE_*` reasons (§12). The pages `Skilling equipment`, `Axe` and `Pickaxe` are saved (`docs_0.json`) and not read yet.
- The progress engine, "Next steps" on the Dashboard, the Quests & Diaries view, the "What do I need" panels (§15). The Dashboard of 3a holds the header, the task card and the ready bosses and nothing else.
- Upgrades (§14) and wear-requirement rows (§14.5): every bank setup still carries `WEAR_NOT_CHECKED`, and a required item is not checked against the level it needs.
- `ca` and `qp` requirements (2a D16).
- The curated-source pages as a dataset of the app (§3.4). In 3a the page `Slayer equipment` is read by a dev script from the saved copy; the app's Slayer rules do not depend on it at run time.

**To stage 2b (DPS, conditional)**
- Everything of base §9.2. A weapon whose strength hangs on the monster competes in a fill by the wiki's order or the index, as any weapon; no figure says how much stronger it is.

**To stage 4 (Hardening), or until the user asks**
- The 19 `/Strategies` pages no join of D5 finds (`Krystilia/Strategies` with its four tables is the one a Wilderness task would use), and a table that joins a Slayer master or a place to a page.
- Weapons that harm only some vampyres (Ivandis flail, Blisterwood weapons): the monster data has three vampyre tiers and a row would need all three. Row 19 of the required-items table covers the Vyrewatch.
- The list of light sources (§20.2): rows 10 and 29 stay reminders.
- The picked monster is view state and is gone when the app closes (D18).
- A log file for task names without data (2a D32): 3a logs the name to the console once per session.
- Elemental weakness (§11.3), superior monsters, task extensions and block lists (the exporter writes them; nothing reads them).
- A requirement for a table by its label "On-Task" (the Inferno has one): it is a whole table and can be the default for an account that is off task; the Slayer helmet is then passed over with its sentence.
- Raising, focusing or flashing the window on a new task: §11.8 rules it out.
- ~~Opening a task on the wiki's own table (Q3).~~ Done after the ruling (section 12): the nine categories marked `ownTable` open on that table.
- The evidence of row 28 of the required-items table per category. It was read by hand on saved task and strategy pages (task 7); a check by script needs the leads of the dragons, which are not saved.
- Whether the game clears the boss varbit when a boss task ends (D31). Nothing in the saved data says so; the rule of D31 is right either way.
- Superior monsters. The Dire gryphon is one, and its row is a conditional line until the user picks it; whether the account has unlocked superiors is not read.
- A boss that is a choice of Krystilia's task and does not live in the Wilderness (K'ril Tsutsaroth for a Greater demons task). It is offered like every boss of the category, and its setup carries `WILDERNESS_TASK`; no table says which bosses count for a Wilderness task.
- The experience a requirement still lacks (`xpGap`). Nothing of stage 3a shows it, and the account cache no longer keys on experience (D9); the progress engine of stage 3b must key on it itself.

**Open when the stage was verified (task 15), each waiting for the user's word**

| Point | Built until then | Raised by |
| --- | --- | --- |
| Q1: may the two requests be sent? | **Settled** (section 11): approved, sent once, rule 10 done. | 3 |
| Q2: the wordings of 5.3 (`REQUIRED_NOTE`, `INV_CLASS_FOUND`, `INV_CLASS_NONE`, the forms of `MISSING_REQUIRED`, `SLAYER_TASK_CHANGED` without an amount, `ON_TASK` and `ON_TASK_UNKNOWN` in Recommended) | **Settled** (section 11): approved as written. | 2, 8, 9, 12 |
| Q3: open a task on the wiki's own table where it is a choice | **Settled** (section 12): it opens on that table, in nine categories (Aviansie, Green Dragons and Smoke Devils among them). | 6, 9 |
| Recommended mode shows the condition line of rows 9 to 14 ("against dragon monsters", with yes or no from the monster data) beside a listed weapon, as it has shown row 8 since stage 2a, although the rows are not validated and §20.2 says no bane sentence ships before that. | **Settled** (section 11): the line of a `targetAttribute` row is shown only once the row is validated. | 3 |
| Under D12 a bank whose only weapon of the table's class is a bane weapon gets an empty weapon slot with "nothing found in your synced bank would help in this slot" wherever not every monster is known to carry the attribute (a raid): stronger than what is known. | **Settled** (section 11): `KEEP_EMPTY` `notKnown` where the attribute cannot be judged. | 3 |
| Once the item pages are saved: `loadSaved().itemPages` keys a page by the title the wiki answered with and keeps no redirect, while `evidence.page` must be the item's name, so a row whose page redirects would read as "not saved". | **Settled** (section 11): a page stands also under every title the wiki normalised or redirected to it. | 3 |
| The dry run's budget for the longest stretch between two yields (50 ms) is tight on this machine: once 67.6 ms on the early bank (task 2), else 35.8 to 48.2 ms. | The budget is unchanged. | 2 |

**What section 11.1 of the 2a plan left open, each decided**

| Point | Decision |
| --- | --- |
| The Nightmare opens on "Totems" | Built, task 2 (D22). |
| A name that is no item is shown with its `#anchor` | Built, task 2 (D21). |
| `ON_TASK` and `ON_TASK_UNKNOWN` in Recommended | Built, task 2. |
| The Alchemical Hydra's combat level 75 | Built, task 2. |
| The account id is no part of the two IPC calls that store a mark or a choice | Built, task 2; the new call of task 10 carries it from the start. |
| Artio, Calvar'ion and Spindel have no boss-task name | Built for Spindel, task 4, from its own saved page; for Artio ("Callisto") and Calvar'ion ("Vet'ion") after Q1 from theirs (section 11). A Bears or Skeletons task offers both of each pair through their category (D3). |
| The on-task state does not reach the boss list | The list judges every boss by the account's own task, from task 4 on also where the task reaches the boss through an alias or a shared boss-task name, and marks the row (task 14). The switch of a setup panel stays view state and does not reach the list: the list would otherwise hang on what one panel shows. |
| A weapon is filled by the wiki's order on pages about other monsters (the Dragon hunter lance at Lunar Chests) | Built, task 3 (D12). |
| `VARIANT_DEFAULT`, the form that names the weapon | Not this plan's: it awaits the user's word and stays as built. Task 9 only adds when no `VARIANT_DEFAULT` is given (D19). |
| Labels told apart by a number alone | Not built: the pages give nothing else. |
| The word "using" as a separator (8 cells) | Not built: read as "+", three cells of one table would make it a multi-style setup; it needs a rule for both readings. |
| A heading inside a tab (Theatre of Blood) | Not built. |
| A Dharok's piece under a group name; the Bow of Faerdhinen without crystal armour | Not built: the sentences are true, the advice is poor; both need a change to the set rule of §8.3 step 2. |
| The ladder rows of the Tombs of Amascut | Not built: the saved data does not say where Expert Mode begins. |
| The forms of the Doom of Mokhaiotl have no attributes in the calculator | Not built. In the app the bucket carries the attributes; in the dry run a weapon of rows 9 to 14 is not filled there (not known is not yes). |
| Section 7 of the 2a plan describes its tasks as built before the rulings | Unchanged. Sections 5 and 11 of that plan and the amendment are what is in force. |

---

## 9. Coverage

Where each line of §19 "Stage 3a", each part of §11 and each point of the stage brief lands.

| §19 "Stage 3a" | Tasks |
| --- | --- |
| Datasets: Slayer task list and pages (§3.2) | 5 (loader), 1 (saved data and fixtures), 10 (the engines read it) |
| `slayer-task-aliases.json` | 4 |
| `slayer-required-items.json` and its validation script | 7 |
| Task normalisation | 4 |
| Tiers | 6 |
| The generic setup | 6 (the activity), 9 (its notes and its default), 3 (what its listing may answer) |
| Boss-task routing | 4 (the model), 10 (the view and the on-task setup) |
| Master and location handling | 9 (the default variant, `WILDERNESS_TASK`), 10 (`call.task`, `call.wilderness`), 13 (shown on the card) |
| The generic checklist | 9 |
| Views: Slayer | 13 |
| Views: Dashboard with the account header, the current-task card and the ready bosses | 14 |
| The task-change banner, the setting and the event | 12 (detection, event), 14 (banner, setting) |
| Result: any task the game can assign shows a setup or an honest "no data" state, and a new task brings the Slayer view up | 11 (every task name, through the engines), 15 (two task changes in the real app) |

| §11 | Tasks |
| --- | --- |
| 11.1 Wiki Slayer categories | built in stage 2a (`normaliseMonsterRows`); read by 4 and 6 |
| 11.2 Normalising the task name; the alias table; boss-task names; the join to `Slayer task/` pages | 4, 6 |
| 11.3 Tiers; the generic setup; `TASK_ATTRIBUTE`; the monster list and the pick | 6, 9, 10 (the pick reaches the call), 13 |
| 11.4 Boss tasks and `onTask` | 4, 10 |
| 11.5 Required and protective items: the table, worn rows, the set row, weapon rows, inventory rows, mixed categories, the validation script | 7, 8, 9, 11 (the dry run's own check) |
| 11.6 Master, location, unlocks, "preferred" | 9, 10, 13 |
| 11.7 No task, no Slayer section, T4, "Boss" without a boss name | 4, 10, 13, 14 |
| 11.8 Dashboard card, Slayer view, change detection, banner, setting, event | 10, 12, 13, 14 |

| Other sections this stage builds | Tasks |
| --- | --- |
| §8.3 step 3, `REQUIRED`, `MISSING_REQUIRED`, `SKIP_TWO_HANDED` (2a D6) | 8 |
| §10.3 "Required items", `INV_REQUIRED`, `INV_AUTOFINISH` | 9 |
| §10.5, `INV_GENERIC` (2a D7) | 9 |
| §13.3 `MISSING_REQUIRED` among the cautions of the boss list | 8 |
| §7.1 rows for weapons whose strength hangs on the monster; §20.2 "no bane sentence ships until a row is validated" | 3 |
| §8.2 special-purpose labels | 2 |
| §9.8 `SLAYER_TASK_CHANGED`, `SLAYER_TASK_DONE`, `SLAYER_LAG` | 12, 13, 14 |
| §16.7 `slayer.get()`, `setManual` with `slayerVariant`, `settings.set` with `slayerAutoOpen`, `on('slayer-task-changed')` | 10, 12, 14 |
| §16.8 | 14 |
| Base §5.3 "polled by stat every five seconds while RuneLite is detected" | 12 |
| §18: the synthetic banks and the invariants over the Slayer activities | 8, 9, 11 |

| Stage brief | Tasks |
| --- | --- |
| A. Slayer task model | 4, 6, 10 |
| B. Setups for every task through the same Setup Advisor (T1 to T4) | 6, 9, 10, 13 |
| C. Required and protective items, also for the Alchemical Hydra and the Grotesque Guardians | 7, 8, 9 |
| D. The generic checklist | 9, 13 |
| E. Slayer view | 13 |
| F. Dashboard, the first view | 14 |
| G. Bringing the setup up automatically | 12, 14 |
| H. Sync timing | 12 |
| I.1 A table for one phase or part of a fight is not the default | 2 |
| I.2 Weapons whose strength depends on the monster type | 3 |
| I.3 On-task state in the boss list; `ON_TASK` in Recommended; Artio, Calvar'ion, Spindel; the account id in two IPC calls; text names with an anchor; the Alchemical Hydra's combat level | 2, 4, 14 |
| Stage verification | 11 (the dry run over every task name), 15 (the smoke run, the documents) |

---

## 10. Review notes

This plan was reviewed independently before any of it was built: 17 findings. Each was checked against the amendment, the code and the saved data. All 17 were right in what they found, and none was rejected outright. The table says where each landed. The lines under it name every point where a statement of a finding did not hold, or where the fix that was built is not the fix that was proposed, each with its reason.

| # | Finding | What was checked | Where it landed |
| --- | --- | --- | --- |
| 1 | The Tortugan shield is a cape, and only the Dire gryphon and the Shellbane gryphon need it | `tools_equipment.json` id 31398 has the slot `cape`; the `Slayer equipment` row links those two monsters; `Slayer task/Gryphons` says "not necessary for normal gryphons" | 5.2 (`Way.kind` gains `cape`); task 7 row 17; task 8 "a locked cape leaves the weapon walk alone"; D28 |
| 2 | A potion of class `antifire` counted as full protection, with the shield left in the bank | The mid bank holds Extended antifire and an Anti-dragon shield; the general "Melee" table lists the Dragon defender second | D13; `state` of the two-way row (5.7); task 8 table; task 9 rules 1a and 8 (rule 19) |
| 3 | "The wiki has no gear table for {task}" above the button that opens it | Six entries: four with one monster page and its strategy page, two with a page named after the category | D5 (`own`), D34, Q3; task 6 rule 5b; task 9 rule 3 |
| 4 | Tasks 8 and 9 would not be built the same way twice | `select.js`: the weapon is picked first, sets are worn only from the lists (`listsHold`, `forcedPiece`) | D28, D29, D30; 5.7 (`Required`, `RowState`, `againstOf`); the decision table and rules 2 to 6 of task 8 |
| 5 | The gates miss weapon rows, the set row and the two-way row | Rules 12 to 16 as first written; `testAccount()` has no diaries section | `checkSetup` rules 12 to 14 and 17 to 19, each with a doctored test; task 11 rule 5, runs (f) to (i) |
| 6 | `bossName` trusted whenever it is set | `ade_SlayerBuilder.java` fills it whenever the varbit is above 0; `rl_SlayerPlugin.java` reads the varbit only for task id 98 | D31; 5.4; task 4 rule 2a; task 12 rule 1; run (j) of task 11 |
| 7 | The dry run comes last and is no full gate | `sectionWins`: a `runelite` section does not replace a fresh `exporter` one | D36; task 11 (rules 3, 4 and 6); `selfCheck` in 5.8 |
| 8 | The headline result is proved only in pieces | `seededRunProblems()` and the smoke steps of the renderer as they are | D37; task 15 rules 1 to 5; task 13 rule 6 |
| 9 | Tasks 8, 10 and 11 carry the most risk | — | The decision table of task 8 and `summariseVariants and buildSetup pick the same items …`; task 10 "the row of a boss and its setup agree …" and task 11 behind it; the four new tests and the log line of task 12 |
| 10 | "A kill rebuilds nothing" does not hold | `accountDataKey` digests the whole `skills` value, which holds `xp`; `xpGap` is read by nothing the engines cache; RuneLite's plugin clears the name with `setTask("", 0, 0)` | D9; 5.8; task 10 rules 2, 4 and 6; task 4 rule 2; the budget "a kill" of task 11 |
| 11 | `slayer:unknown` is off task on its own page; a missing download is blamed on the name | 5.8 as first written; task 10 rule 8 | D35; `kind: 'noData'` (5.4); 5.8; task 10 rules 3, 4 and 8; task 13 rules 1, 3 and 4 |
| 12 | Four names are not `equipment.json` names; Fungicide spray includes the empty sprayer | "Boots of Brimstone", "Staff of the Dead", "Staff of Light", "Staff of Balance"; the page `Fungicide spray` has eleven item rows | Task 1 rule 5 (`equipment` list); 5.2 (`Entry`, the validator); task 7 rows 13, 14, 18 and 22 |
| 13 | Task 7 contradicts itself and leaves strengths open | Every row was read again by the method of task 7 rule 5: 21 on `Slayer equipment`, 8 on a lead, 1 unverified | Task 7 rule 1 (strength and `checked` of all thirty rows), rules 3 and 5; `against` per match (`againstOf`, 5.7); D33 |
| 14 | With the pages of Q1 the Salve row fails the validator | Row 3 is validated and has a `targetAttribute` condition; the 28 titles held no Salve page | Q1 (32 titles); section 2; 5.2; task 3 rules 8 and 10 |
| 15 | No form for one item: "one of Bag of salt" | Fourteen of the thirty rows name one thing | 5.3 (`REQUIRED_NOTE`, `MISSING_REQUIRED`); Q2; a reminder is never a parameter of a sentence (5.2) |
| 16 | Four figures do not hold | Recounted with the app's own parsers: 39 entries with a special (34 T2 and 5 T1); 49 categories with a row of unknown attributes; 21 fixture categories now; 14 entries with a shared attribute on the calculator's data | Section 2; D3, D4, D32; 4.4; task 6 rule 10; the report lines of task 11 |
| 17 | Three small inconsistencies | Trolls is T1; `Basilisk Knight/Strategies` writes "(if on a Slayer task)" beside the helmet; three bosses share `Dagannoth Kings/Strategies` | Task 8 (the Rockslugs counter-case; rule 5; §18.3 among its amendment edits); D20, task 6 rule 5a, task 10 rule 3 |

**Not taken as proposed, and why**

- **1.** The fix asked only for the cape. D28 goes further: on the Shellbane Gryphon's own tables, whose cape lists name the shield, the row no longer overrules the wiki's order. The same finding that finding 4(d) makes for the Shayzien helm holds for the Infernal cape there.
- **2.** The lock holds on the wiki's own tables too, not only on the general ones: with the mid bank Vorkath's "Melee" table changes from the Dragon defender to the Anti-dragon shield. Leaving it would keep the contradiction the finding names, one page further on.
- **3.** Of the two fixes the first was taken (no sentence). The second, opening such a task on the wiki's own table, is Q3 and the user's to answer.
- **4(d).** Decided as D28, not as a rule about `recommended` alone: a `strong` row meets the same case on `Shellbane gryphon/Strategies`.
- **5.** The example does not hold as stated: the fixture quests hold "A Porcine of Interest" and `testAccount()` finishes it, so the Slayer helmet is the right answer for the dry-run account. The gap is real all the same; run (i) leaves that quest open, and run (h) meets the exemption the account otherwise does not have.
- **7.** The Slayer pass was not moved into task 10 but made task 11, straight behind it (D36), so that the watcher and the views are still built against it. Inside task 10 it would have made the task finding 9 calls the riskiest also the largest. The tasks behind it moved up by one.
- **8.** The seeded account is on a Blue dragons task, not on Banshees. Banshees is T3 and has no inventory row: neither the row of choices nor the block "Required for this task" would be drawn. Banshees is the task the first smoke step stores, and Trolls the second, so one run draws T2, T3 and T1.
- **10.** "A kill rebuilds nothing" was not repaired but replaced by two statements. A kill that changes an inventory stack must rebuild the context and the setup on screen, because the owned pool reads the inventory; it builds no boss row.
- **11.** Without monster data no setup is shown at all, rather than the general setup with a notice: neither `VARIANT_GENERIC` nor `SLAYER_UNKNOWN_TASK` is known to be true of such a task.
- **13.** Frost Dragons were not marked "not evidenced" in row 27 but moved to row 28 (D33): the saved page `Frost dragon/Strategies` says the opposite of row 27.
- **14.** Of the two fixes the first was taken (the four Salve pages in the one request of Q1). The validator does not read the lead pages.
- **15.** A third ending was added beside the form for one item ("None that can be used was found in your synced bank."), which finding 4(c) made necessary: "None was found" is false of a copy that is held and marked.
- **16.** The figures of findings 8 and 16 that count "Bosses" as a category are given here without it: 101 of 117 entries are T2 or T3, where finding 8 wrote 102 of 118.

---

## 11. Fixes after the review of the built stage

The built stage was reviewed (4 blockers and majors, 10 minors), and the user ruled on the open questions. Each point below was fixed test first in a commit of its own, or is answered with why it was not. Sections 5 and 7 above and the amendment were changed with each fix; where they disagree with this section, this section says what was built.

**Rulings.**
- **Q1, approved.** `node scripts/data/fetch-3a.mjs --saved E:\Koding\gearscape-saved-2a --yes` was run once and sent exactly its two requests: the 32 titles (227,765 bytes, every title with a page, none normalised or redirected) and the `infobox_monster` bucket with `attribute` (3,275 rows, 943 with attributes, 675,416 bytes). Rule 10 of task 3 is done: rows 3 and 8 to 14 quote each item page and are `validated: true` (`validate-curated.mjs`: 0 problems); rows 8 to 14 carry `effect.any` with only figures every page of the row gives. The Purging staff left row 10: its page states no bonus that only demons feel (the highest magic attack of any weapon, and a bonus to demonbane spells), so the row would have passed it over on every other task. Row 12's rule now says what its pages say ("A rat bone weapon can only be used against rats."). Artio carries the boss-task name "Callisto" and Calvar'ion "Vet'ion", read on their own pages ("Killing Artio counts as a Callisto alternative for a slayer Boss task"). `loadSaved().itemPages` keys a page also under every title the wiki normalised or redirected to it. The dataset seed of the dry run and the smoke profile reads the bucket rows with attributes once they are saved: on them 29 categories share an attribute (14 on the calculator's file; amendment §11.3, §20.1).
- **Q2, approved.** The wordings of 5.3 stay. Until a monster-type row of the condition table is validated, Recommended mode shows no line of its `targetAttribute` condition (`recommended.js`; today every such row is validated, a doctored table proves the rule).

**Blockers and majors.**
- **1. Aviansies and Cave krakens opened on the general "Melee" table** (with the mid bank: "Melee", 10 of 11 slots, an Abyssal whip). Fixed: the curated table `slayer-combat-classes.json` names the classes the monsters can be harmed with, each row with a quote of its saved task page (Aviansie: ranged and magic, a halberd or a salamander excepted; Cave Kraken: ranged and magic). A general table of another class is avoided like the Wilderness table off a Wilderness task, and says why with the new sentence `CLASS_CANNOT_HARM`. *Not as proposed:* the finding gave Cave Kraken "magic" alone, but its page says the monsters "take reduced damage from ranged attacks", which is damage; "cannot be harmed with ranged attacks" would be false, so ranged tables are not avoided there (see "What stage 3a leaves open"). With the mid bank both tasks now open on "Ranged".
- **2. Krystilia's Abyssal demons task opened on "Catacombs magic"** while the page's example loadout "Wilderness slayer cave", which §11.6 called preferred, never moved (examples follow every table). Fixed by way (a) of the finding: on a Wilderness task an example whose label names the Wilderness is forced and opens first (after a forced general table, before every other table), with no `VARIANT_DEFAULT`; `WILDERNESS_TASK` says why. §11.6 and 5.7 say so. Krystilia's other T1 tasks (Dust Devils, Jellies, Nechryael, Skeletons) have no table or example written for the Wilderness on their task pages; nothing on them can point to one (see "What stage 3a leaves open").
- **3. The dragonfire row read as if an antifire potion alone were enough** ("one of …, dragonfire immunity, an antifire potion"). Fixed: `REQUIRED_NOTE` and `MISSING_REQUIRED` take the potions apart from the shields (`immunity`, `withShield`): "Recommended against dragonfire: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield, or dragonfire immunity (an antifire potion only together with one of these shields)." Together with **m3**: a row of strength `strong` now reads "Strongly recommended against …" in the note and the blocker, as on the slot it locks.
- **4. The Dashboard said "No boss is ready yet." over a list whose rows were all unknown** (a first start, data still downloading). Fixed in `views/dashboard.js`: with wiki data missing it reads "Which bosses are ready is not known yet: the wiki data has not arrived."; with every row unknown for another reason (no bank synced) "Which bosses are ready is not known yet."; with some rows unknown "No boss is known to be ready yet. For N bosses it is not known."; "No boss is ready yet." stands only where every row is known. These are lines of the view about its own list, like the notices of the Bosses view, not sentences of the Setup Advisor; they are not in the reason catalogue.

**Minors.**
- **m2. "You are on a Abyssal Demons task".** The user's ruling on Q2 keeps the sentence "You are on a {task} task.", so it was not reworded as the finding proposed ("Your Slayer task is {task}."); the catalogue now chooses the article by the name: "an" before a vowel sound, "a" before a u or an e said like "you", none before a name beginning with "The". Both forms of `ON_TASK`.
- **m4. A Dagannoth Kings task spoke of "a Dagannoth Prime task" and linked Prime's page.** Fixed: a boss task that several rows carry is named by the task's own name in the setup (`SetupCall.task.name` and the `taskName` of `bossOnTask()`, so `ON_TASK` reads "You are on a Dagannoth Kings task"; Spindel's on a Venenatis task likewise), and its wiki link opens the strategy page the rows share. The boss's own name stays the activity's title. That the setup opens on "Ranged (Prime only)" is left open.
- **m5. Deadman, Echo and unused versions stood among the monsters of a task.** Fixed in the catalogue (`isTaskMonster()`): a page whose bracket, or a version whose name, says Deadman, Echo or unused is left out of the monster list, the picker, the task's activity and the shared attribute; the joins that find the specials still read every page. On the bucket's attributes Greater Demons now shares "demon" (30 categories with a shared attribute, was 29).
- **m6. A Revenants task linked "Revenant dragon".** Fixed: the wiki link falls back to the special page that is the wiki's own table for the task ("Revenants/Strategies"), then to the one monster page of a category that has one, and else is no link. Over the saved data no category lost its link.
- **m9. The Dashboard showed a task without a tier and gave no reason.** Fixed: for a task read while the monster data was missing, the Dashboard shows the Slayer view's notice (`slayerNotice()`, now exported) above the card, in the same words.
- **m10. The default list's class column read "food", "prayer restore", "melee boost" next to "Ranged boost".** Fixed in `setupPanel.js`: the column is a label and starts with a capital ("Food", "Prayer restore", "Melee boost"); the sentences keep the class's noun as `INV_CLASS_FOUND` takes it. That the line names the found item twice (label and sentence) is left as it is.
- **m1. Under a weapon row with nothing found the weapon read as a good choice** ("Abyssal whip … Chosen because the wiki places it above …" on a Kurask task). Fixed by the second way the finding names: the weapon is picked as on any table and carries the new warning `WEAPON_CANNOT_HARM` ("Abyssal whip does not harm Kurask."); the row stays the blocker. An empty slot was not chosen: it would change the coverage and the default table of every Turoth and Kurask task for a weapon the player may still want to see.
- **m7. The Slayer view's controls did not follow the look.** Fixed: `.slayer-choices` joins the track, position and focus rules of theme.css (a sunken track like the mode switch); the wiki link moved into the task card's actions and reads "Open Banshees on the wiki" ("Open Revenants strategies on the wiki" for a strategy page); a monster row's picker reads "Pick", with "I am killing <monster>" as its accessible name. "Any monster" stays in the card header.

**Open problems of the task reports, fixed.**
- **Task 4: the Account view's Slayer card showed a left-over boss name as the task** beside any task (against D31). Fixed: the card reads the section through `currentTask()`, as the Slayer view does: a boss counts only beside "Boss", "Bosses" or no task name, and a name beside an amount of 0 is no task.
- **Task 3: an empty weapon slot said "nothing found in your synced bank would help"** where a bane weapon was kept out only because the monsters' attributes cannot be judged (a raid). Fixed: `KEEP_EMPTY` gains `notKnown`, "Empty: nothing found in your synced bank is known to help in this slot."; where the monsters are known to lack the attribute the sentence stays.
- **Task 5: the amendment counted 69 task pages and about 0.5 MB** for the content request, where D6 fetches all 85 (about 0.75 MB) in the same two requests. §3.2 and the budget of §3.7 now say so.
- **Task 8: a weapon fill was called "the strongest ranged weapon found in your synced bank"** where stronger weapons were kept out by the task (two-handed ones next to a locked shield, listed weapons a weapon row passes over). Fixed: the `index` form of `FILL_STAT` says "… found in your synced bank that this setup can use", as the other fills do.

**Verified after the fixes** (2026-10-14): `npm test` 102 files and 4,555 tests pass; `npm run smoke` reads `[fresh] SMOKE OK (images 0, outbound 0)` and `[seeded] SMOKE OK (images 144, outbound 0)` with both task changes; `npm run package` builds, and `out\GearScape-win32-x64\GearScape.exe --smoke` prints `SMOKE OK`. The dry run (`node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge`), whose Slayer pass runs every task name: OK for all four banks, 485 runs and 6,262 setups each, no invariant broken, no required row unreported, the attributes from the bucket (30 categories share one), the longest stretch between two yields 36 to 41 ms. `validate-curated.mjs`, `validate-slayer.mjs` and `build-boss-keys.mjs` over the saved data: 0 problems.

### What stage 3a leaves open

- ~~Q3~~: settled (section 12). A task whose choice is the wiki's own table for it opens on that table, in nine categories; `Aviansie/Strategies` is marked own, and no Aviansies task says "The wiki has no gear table for Aviansie." any more.
- m8, the five-second check: `latest.json` is read and parsed beside `<RSN>.json` on every change; `profiles2` is read twice per cycle; every applied snapshot rewrites the account file (every 5 s while playing); the boss list is keyed on the inventory's quantities, so eating food rebuilds its 71 rows (about 80 ms). No file is held or locked; not changed.
- Cave krakens: the page advises Magic and ranged deals reduced damage; ranged tables are not moved behind the magic table.
- Krystilia's T1 tasks without a table or example for the Wilderness (Dust Devils, Jellies, Nechryael, Skeletons) open on tables written for elsewhere; the general "Ranged (Wilderness Slayer)" table is not offered there.
- A Dagannoth Kings task opens on "Ranged (Prime only)", a table for one of the three kings.
- "PvM Arena" and "Nightmare Zone" versions of monsters still stand among a task's monsters; whether a task counts them is not verified, so they are not in the word list of `isTaskMonster()`.
- GearScape's default list names the found item twice: in its label column and in its sentence.
- The heading "Required for this task" also stands on a boss's setup while the account is on no task (Vorkath's line against dragonfire).
- Row 28 (dragonfire) stays `unverified`: no lead of a dragon is saved.
- Without the slayer-tasks dataset Kurask and Dark Beasts fall to T3 (two page rows of the alias table would keep them T1).
- The entry "Rope" of row 30 resolves to five ids, quest and minigame copies among them.
- Location words are matched generically; only the Wilderness is guarded against a word shared with another place.
- With a partial item index a required line shows no count while the row can still be reported missing.
- The default list stands on a T1 table without an inventory of its own although other tables of the page have one (Slayer task/Trolls).
- `checkSetup` does not check where `VARIANT_GENERIC`, `WILDERNESS_TASK`, `CLASS_CANNOT_HARM` and `TASK_ATTRIBUTE` stand, nor `WEAPON_CANNOT_HARM`; the tests do.
- Cached setups keep the task's spelling from when they were built until something else changes.
- The revision check of the slayer-tasks loader is proven against the fake wiki only: the saved task pages have no revision ids.
- The dry run's `NO_ROW_AMMO` repeats `OWN_AMMO_BOWS` of `weapons.js`; a bow added there must be added to both.
- The dry run's budget for the longest stretch (50 ms) is tight on this machine: once 67.6 ms (task 2), since then 35 to 48 ms.
- `core.autocrlf` is true while the files are LF: a stash or checkout rewrites them with CRLF and tests that match a literal `\n` fail; no `.gitattributes` was added.
- The watcher's baseline (D8): a task changed on another client before login is announced as new; a half-written exporter file met by the first cycle can announce the task the app started with; a file read while being written gives no snapshot that round.
- The renderer's wiring (subscription, banner, navigation) has no unit test; the two task changes of the seeded smoke run prove it.
- Whether the game clears the boss varbit when a boss task ends (D31) is not verified; the rule is right either way.
- Under D12 a Barronite mace or a keris partisan is passed over in fills off its monsters, although their base stats are good.

## 12. The ruling on Q3

**Ruling** (the project lead, 2026-10-14). Where a task's category has a gear table written for its own monster, not for a boss and not for a special variant of it, the task opens on that table, and "The wiki has no gear table for {category}." does not stand above it. The tables of a boss or a special monster keep their rule: never chosen without the user. The ruling counts Aviansies among these categories, and asks for a test in which an Aviansies task with a melee-heavy bank opens on the Aviansie table.

**What was built.**
- `catalogue.js`: `own` of a special also holds for the strategy page of a monster page named like its category, with or without the category's final "s", where that page is one of several (`specialsOf`). Every entry gains `opens`: the activity of its `own` special where `ownTable` is set, else its own activity (`slayer:<category>`, and `slayer:unknown` for T4). A boss, and any other monster page of several (the Basilisk Knight of the Basilisks), is never what a task opens on.
- `engines.js`: the task facts and the SlayerView carry `opens` (a boss task opens its boss, as before); `shown` is the stored choice where the task offers it, else `opens`. The row of choices is unchanged: the general setup is its first position, and choosing it stores `generic`, as on every task.
- `VARIANT_GENERIC` follows `ownTable` as D34 has it, so the general tables of the new categories carry no such sentence either. No sentence of the reason catalogue was added or changed.
- `taskCard.js`: a T2 task that opens on another activity than its own names its tier "Opens on the wiki's setup for this task; other setups can be chosen" (`OWN_TABLE_LABEL`), since "General setup; boss or monster setups can be chosen" would be false above the wiki's own table. It is a label of the card, as the other tier words are, and not a sentence about the account. Like those it describes the tier and the setup the task opens on, and is worded so that it stays true above the general setup once the user chose that (the review of the UI merge; it first read "Wiki setup for this task; …", which was false there).
- `dry-run.mjs`: a run counts among those that show another activity where the view shows another one than its task opens on, or where the task opens on anything but its own activity or a monster's table.

**The count.** On the saved data the mark holds for nine categories: the six of D34, and Aviansie, Green Dragons and Smoke Devils, whose pages `Aviansie/Strategies`, `Green dragon/Strategies` and `Smoke devil/Strategies` were written for the monster the category is named after, as the ruling describes. Green Dragons and Smoke Devils are the case of Aviansie with a plural category name; a rule on the exact name would give seven and leave those two on the general setup under the sentence the ruling takes away. Should the ruling mean Aviansie alone, that is the one condition `likeCategory` of `specialsOf()`. The review of the UI merge asks the project lead to confirm the nine: Green Dragons and Smoke Devils are common tasks, and their default setup changed by this reading of the ruling's principle and not by its words. Fossil Island Wyverns and Aquanite also have such a page and stay T1: they open on the tables of their own task page, as before.

**Tests.**
- `engines: an Aviansies task with a melee-heavy bank opens on the Aviansie table, the wiki's own table for the task`: the mid bank's melee (no bow, crossbow or staff) with its food and potions; the view opens on `monster:aviansie`, on task, without `VARIANT_GENERIC`; the general tables carry none either; a choice of `generic` is stored and shown from then on; Blue Dragons and Basilisks still open on their general setup.
- `a monster page named like its category is the wiki's own table for the task, also as one monster page of several`, with the category in the plural and another case, and a monster page of several named otherwise, which stays a special.
- `catalogue: the nine categories whose special is the wiki's own table for the task are marked, and no other` holds `opens` of every entry, over the 21 categories of the fixtures and rows of Aviansie, Green Dragons and Smoke Devils as the saved data names their monster pages (the review of the UI merge: the test was still named for six and held six); `taskCard: a task that opens on the wiki's own table for it says so in place of the general setup`.

**Verified** (2026-10-14): `npx vitest run --no-cache`: 111 files and 4,767 tests pass. The four dry runs (`node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge`) print OK: 485 runs and 6,262 setups each, no run that shows another activity than the one its task opens on, none off task, none that threw, no invariant broken, 2,244 required rows applied and none not reported (reported missing: early 924, mid 690, late 758, edge 1,954), the longest stretch between two yields 36.8 to 37.6 ms. `validate-slayer.mjs` and `validate-curated.mjs`: 0 problems; the line of Q3 names the nine. The amendment says the same in §11.3 and §20.1. The smoke profile holds none of the nine strategy pages, so the seeded smoke run cannot show a task opening on one; the engines test does. Since the review of the UI merge the profile holds a stand-in for `Frost dragon/Strategies` (`OWN_TABLE_STAND_IN` of `scripts/smoke-profile.mjs`: the Basilisk Knight's page of the fixtures under that title), on which a Frost Dragons task opens; the screenshots of the UI show it in the Slayer view and on the Dashboard, and no step of the smoke run goes there.
