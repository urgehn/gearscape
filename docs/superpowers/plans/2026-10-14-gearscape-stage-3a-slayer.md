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
15. The production Content Security Policy is unchanged, in `src/index.html` and in `forge.config.js`. Task 13 adds one element to `src/index.html`; it adds no script, style or policy.
16. A stylesheet styles no class or id that neither the page nor the renderer uses, and uses no token that `app.css` does not define.
17. Unknown is never shown as zero, and never turned into yes or no. A missing Slayer section, a boss task whose boss is not named, a task name that matches nothing, a monster whose attributes are not known and an exemption whose diary is not synced are shown as such.
18. UI text is English.

### 1.3 Setup Advisor rules

19. Every sentence the Setup Advisor shows comes from the reason catalogue (§9) through `reasonSentence()`. No module composes a sentence. A new or changed sentence is made in one commit together with its catalogue test, the table of §9 in the amendment and section 5.3 of this plan. Labels of controls and headings ("Wiki's general Slayer setup", "Required for this task", "No current task") are UI text; the texts of §11.7 are written out in task 12.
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
| Wikitext of the 69 `Slayer task/` pages without a gear table | `data/stpages_0.json`, `data/stpages_1.json` | `stage-3a/data/` | 375,625 and 130,955 | MediaWiki answer, `query.pages[]: { title, revisions: [{ slots: { main: { content } } }] }`. No `revid`, no `timestamp`. |
| The list of the 85 `Slayer task/` pages | `data/slayertask_pages.json` | `stage-3a/data/` | 4,903 | `query.allpages[]: { pageid, ns, title }` |
| Template docs and the pages `Slayer equipment`, `Slayer task`, `Skilling equipment`, `Axe`, `Pickaxe` (15 pages) | `data/docs_0.json` | `stage-3a/data/` | 162,187 | As the first row, with `query.redirects`. `Slayer equipment` is 9,495 characters. |
| Lead sections of 50 pages: the monsters and items the required-items rows name | `data/leads_0.json` | `stage-3a/data/` | 132,156 | As the first row, with `query.redirects` (three: Crystal armour, Spitting wyvern, Warped terrorbird). Section 0 of each page only. |
| RuneLite's Slayer plugin | `data/rl_SlayerPlugin.java` | `stage-3a/data/` | 21,975 | Java source. `rl_Task.java` and `rl_task_names.json` (the 152 names) are in `SAVED\review-opus2-b41c\data` already. |
| The exporter's 131 task names | `data/ade_slayer_task_names.properties` | `stage-3a/data/` | 2,028 | `id=Name` lines, comment lines start with `#`. `ade_SlayerBuilder.java` is in `SAVED\review-opus2-b41c\data` already. |
| The method of the measurements | `scripts/an_slayer.mjs`, `an_stpages.mjs`, `an_attr.mjs`, `an_join.mjs` | `stage-3a/scripts/` | 2,980; 3,753; 2,767; 2,519 | Measurement code. Read it for the method. Do not copy it. |

Two more files exist only if the user says yes to Q1 (section 3.1). Task 3 writes them and nothing in the repository depends on them being there:

| What | Path under `SAVED` | Shape |
| --- | --- | --- |
| Item pages of the weapons whose strength depends on the monster, of the Wilderness weapons, and the pages `Artio` and `Calvar'ion` (28 titles, one request) | `stage-3a/data/bane_0.json` | MediaWiki answer with `content`, `timestamp` and `revid` |
| `infobox_monster` with the field `attribute` (one request, about 0.68 MB) | `stage-3a/data/mon_attr.json` | `{ bucket: [...] }`, the rows of `mon_all.json` with `attribute: [string]` on 943 of them |

What the saved data does not hold, and what the plan does about it:

- **Monster attributes.** `mon_all.json` was fetched without `attribute`. The dry run and the fixtures therefore take attributes from the calculator's `tools_monsters.json` (the fallback of 2a decision D15): 423 of the 3,275 rows then have no known attributes, and 48 categories have at least one such row. In the app the bucket carries the field (verified by the probe of stage 2a). A figure of this plan that hangs on attributes says which of the two it was counted on.
- **Item pages of weapons.** None of the saved leads is an item page of a dragonbane, demonbane or kalphite weapon. Rows about them ship unvalidated until Q1 is answered (D12).

---

## 3. Decisions this plan makes where the amendment leaves room

Reviewers: these are deliberate. Each names the section it refines. Figures are measured for this plan on the saved data.

| # | Decision | Why |
| --- | --- | --- |
| D1 | A Slayer activity has the id `slayer:<lower-case wiki category>` (§4), for example `slayer:blue dragons`; the 118 categories of the saved data hold letters, digits and spaces only and the longest has 21 characters. A task name that matches nothing (T4) is the one activity `slayer:unknown`. The strategy page of a special monster that is no boss of the boss table is an activity of its own, `monster:<slug>`, with the slug rule of `bossKey()` over the monster's page title (`monster:demonic-gorilla`). | The id is an IPC argument and a key of `manual.variantChoice`; it must have a form that can be checked. §4 knows no kind for a monster's strategy page, and D2 needs one. |
| D2 | A boss or special monster of a category is a choice between activities, not a variant among the task's variants. The Slayer view offers "Wiki's general Slayer setup" (or the task page's setup in T1) and one entry per boss or special monster; choosing one shows that activity with its own variant strip. `manual.slayerVariant[<task key>]` holds `'generic'` or the id of the chosen activity (§17.3 says "variantId"); the variant inside an activity is `manual.variantChoice[activityId]`, as for every boss. | §11.3 says "each such monster is offered as an explicit choice" and §11.4 "the Slayer view then shows exactly what the Bosses view shows for that boss". One strip that mixes five general tables with the tables and loose inventories of four spider bosses (17 buttons for "Spiders") is neither. One store for the variant of a boss means the Bosses view and the Slayer view cannot disagree. |
| D3 | Bosses and special monsters are offered in every tier where the category has one, not in T2 alone: 38 categories, 5 of them T1 (Abyssal Demons, Aquanite, Fossil Island Wyverns, Gargoyles, Skeletons). The default is never one of them. | On an Abyssal demons task the Abyssal Sire counts; hiding it because the task page has tables of its own would be arbitrary. The default rule of §11.3 is unchanged. |
| D4 | The tiers are worked out from the data at hand, never from a list: T1 = the category's task page has a gear table; T2 = it has none and D3 finds at least one boss or special monster; T3 = neither. Measured: 16 T1 categories, 34 T2, the rest T3 (2 of them, Cave Horrors and Warped Creatures, with example loadouts on the task page). §11.3 counted 30 T2 names. Counted by the three joins of D5 there are 34 categories; among them are Dagannoth (the kings' rows), Fire Giants and Ice Giants (the Royal Titans' rows), TzHaar (TzTok-Jad and TzKal-Zuk) and Revenants (the page `Revenants/Strategies`), which a count by `<monster page>/Strategies` alone does not find. Of RuneLite's 116 names that are no boss task, 16 are T1, 34 T2 and 66 T3. | A list would go stale with the next boss. The rule is the amendment's. |
| D5 | A boss or special monster of a category is found by three joins, each exact: a boss of the catalogue whose own monster rows carry the category and that has an activity; a gear-table page `<monster page>/Strategies` of a monster of the category that no row of the boss table names (18 pages); and a gear-table page `<category>/Strategies`, compared without regard to case, that neither of the first two found (3 pages: `Metal dragons/Strategies`, `Fossil Island Wyverns/Strategies`, `Revenants/Strategies`). The other 19 `/Strategies` pages that belong to no boss (`Krystilia/Strategies`, `Nightmare Zone/Strategies`, `Demonic Brutus/Strategies` and others) are not offered in 3a. | A join that needs a judgement needs a curated table; section 8 lists what is left out. |
| D6 | The loader of the new dataset fetches all 85 task pages, also the 16 that the gear-table dataset holds. | A loader sees no other dataset. It is two requests either way (85 titles at 50 per request); the answer grows from about 0.5 MB to about 0.75 MB. The engines read a T1 page's tables from `gear-tables`, where they are checked against the bucket. |
| D7 | The same task assigned twice in a row is a task change: the task key is equal and the amount left is higher than the last amount seen. (§11.8 compares the pair of names only.) | Within one assignment the amount only falls. Without the rule a second Abyssal demons task would bring nothing up when the state "no task" between the two was never seen, which is the normal case for the RuneLite config. |
| D8 | Nothing is compared before the first sync cycle of the session has read the files, and the first value seen after that, or after another account became active, is the baseline (§11.8 "the first value … is not a change"). `SyncState` gains `cycles`, the number of cycles of this session whose local part is done. | The account stored on disk can be a day old. Compared with what the first cycle reads, yesterday's task would raise a banner at every start. |
| D9 | The digest that keys the account cache of the engines (2a D31) reads of the Slayer section only `task`, `bossName`, `master`, `location` and `autoKill`. The setup context is built at once; the 71 rows of the boss list are built when the list is first asked for. | With the exporter read every five seconds, `amount` changes with every kill and the inventory with every pickup. Keyed as in stage 2a, every kill would rebuild the 71 rows and every setup (about 60 ms on the saved data) while the Slayer view is open. Now a kill rebuilds nothing; a pickup rebuilds the context and the one setup on screen, and the boss list only when the list is asked for. |
| D10 | The five-second check has a timer of its own next to the 20-second cycle. A tick does the exporter step alone, only while the last window detection found a RuneLite window and the exporter folder exists, and only while no cycle is in flight; a cycle that falls due while a tick runs starts when the tick has ended. An exporter file is read only when its size or modification time changed; a file that could not be read or parsed is not remembered as seen. | Base §5.3 asks for exactly this. A second timer leaves the cycle, its tests and the hiscores cadence as they are. A file the plugin is replacing at that moment must be tried again on the next tick. |
| D11 | On a variant with `source: 'wikiGeneric'` the wiki's listing does not answer a `targetAttribute` condition; the monsters of the task do. (§7.4 says "the item is listed by the wiki for this variant".) | The table of `Slayer training` is written for every task. Its "Magic (Barrage)" list names the Dragon hunter wand as an equal of the Ancient sceptre; on a Kalphite task that listing knows nothing. |
| D12 | The weapons whose strength hangs on the monster are rows of `item-conditions.json` (rows 9 and up, `targetAttribute`), each with `validated` and `evidence`. In a fill such a weapon competes only when every monster of the activity is known to have the attribute (as task headgear needs a known task); otherwise it is passed over, and listed under the slot with `SKIP_RULE` when its row is validated, in silence when it is not. An `EFFECT` sentence exists only on a validated row. The same holds for row 3 (Salve amulet) as a neck fill. | The user's ruling (task I.2), with §20.2: "no bane sentence ships until a row is validated against its item page". The condition table already carries rule, effect and source per row, and `fillCandidates` already reads it; a second table would repeat it. A fill is an estimate: where the monsters are not known (a raid has no monster rows) the weapon is not worn on a guess. |
| D13 | Rows of the required-items table that offer two ways (a shield or a potion against dragonfire) lock the shield only when nothing of the other way is found; with a potion found the row is met by its line and the shield slot is left to the normal walk. | The row is "recommended" and its category list is unchecked (§20.2). Locking the shield whenever an anti-dragon shield is in the bank would pass over every two-handed weapon on every dragon task. |
| D14 | The inventory requirements of a setup are one list, `SetupResult.required`, shown once above the inventories, for every row that applies, also where a wiki inventory packs the item. (§10.3 adds lines only for rows "the wiki inventory does not already contain".) | A variant can have several inventories behind tabs. A required line that disappears when another tab is opened, or an auto-finish statement that is lost because the wiki packs the hammer, would be worse than saying it twice. |
| D15 | The generic checklist (§10.5) is built for a variant that has no wiki inventory of its own while no other inventory of the page is shown below it (2a R4). Its lines use two new sentences, `INV_CLASS_FOUND` and `INV_CLASS_NONE`, not `INV_PLACEHOLDER` and `INV_PLACEHOLDER_NONE`. The boss list gets no supply caution from it. | The placeholder sentences begin "The wiki says", under a heading that reads "GearScape's default list. It is not from the wiki." Zulrah's variants have no inventory of their own and five wiki inventories below; a default list next to them would be noise. `SUPPLY_MISSING` speaks of "the wiki's inventory". Q2. |
| D16 | A row of the required-items table that cannot be judged yet (limited to named monsters while none is picked; limited to a place while the location is not known to be it) gives the note `REQUIRED_NOTE` in its conditional form and no blocker. In Recommended mode a row that applies and is found gives `REQUIRED_NOTE` in its plain form, because no slot there carries `REQUIRED`. | §11.5 asks for "a conditional line" and names no sentence. Recommended picks nothing, yet a player on a Banshees task must still read that Earmuffs are needed. Q2. |
| D17 | An exemption of a row (`exempt`, the elite Kourend & Kebos Diary) removes the row only when it is met. Unmet or not known, the row applies, and `MISSING_REQUIRED` then ends "Not needed with {unless}." | Unknown is not yes. The sentence tells an account whose diaries are not synced why the line may not concern it. Q2. |
| D18 | The monster the user picks from the list (§11.3) is view state: it is sent with `setup.get`, belongs to the account and the task it was picked for, and is gone when the app closes. | §17.3 gives it no field. It only decides which rows of the required-items table apply and which wiki link is shown. |
| D19 | Where the default variant leads because of §11.6 (a Wilderness table for Krystilia, a table named after the location) and not because it fits the bank best, the setup carries no `VARIANT_DEFAULT`. | "Shown first because it fits your synced bank best" would be false (2a D22). |
| D20 | A boss task whose name several rows of the boss table carry (Dagannoth Kings on three rows; Venenatis on Venenatis and Spindel) opens the row whose name is the task's, else the first row in table order, and offers the others as choices (D2). | The game counts each of them. Hiscores order would open Spindel for a Venenatis task. |
| D21 | A name that is no item is shown without its `#anchor` ("Warm clothing", not "Warm clothing#Cape slot"). §6.5 is changed with it. | The user's ruling (task I.3). The anchor is the wiki's link target, not a name. |
| D22 | The words that mark a table as special-purpose gain `totems`, `phase`, `ranged switches` and `stat draining`: the labels of the saved data that name one phase or one part of a fight. They mark 15 more of the 477 tables (11 whole tables on four pages: The Nightmare 1, Abyssal Sire 8, Grotesque Guardians 1, Corporeal Beast 1). `switches` alone is not a word of the list. | The user's ruling (task I.1). "Max Mage (0 switches)" of the Kalphite Queen is a whole setup. At the Abyssal Sire every table is for one phase, so nothing is reordered there; the badge is true of each. |
| D23 | The Dashboard asks the three calls that exist (`account.get`, `slayer.get`, `bosses.list`) and has no call of its own. A "Setup" button of a ready boss opens that boss in the Bosses view through `navigate('bosses', { open: key })`; `navigate` gains the second argument. | No new view model, no second path to the same rows. |
| D24 | The banner is never drawn while the Slayer view is on screen, and opening the Slayer view removes it. The Slayer view itself shows `SLAYER_LAG` whenever the task came from the RuneLite config. | §16.8. The view shows the new task itself; the sentence about the delay must not be lost with the banner. |
| D25 | `slayer-tasks` is one more list dataset of the engines (11 datasets in all). Without a copy of it a category's task page is looked for among the gear-table pages alone: T1 is still found, example loadouts and the task's own wiki link are not. | §3.2 "Failure": tiers fall back as if the task had no task page. |
| D26 | Line 5 of §10.5 (an antifire potion for every task whose monsters all carry the attribute `dragon`) is not built. Protection from dragonfire is asked for by row 28 of the required-items table alone, for the six categories §11.5 names. | Wyverns, wyrms, drakes and hydras carry the attribute too. The saved leads of Skeletal Wyvern and Spitting Wyvern name five shields against the icy breath and no potion (row 27 asks for one of them); a default list that told the player to bring an antifire potion there would state what no data backs. |
| D27 | A required-items line of a row that is not `required` carries `REQUIRED_NOTE` ("Recommended against …"), not `INV_REQUIRED`. | `INV_REQUIRED` reads "Needed for {against}." The rope of the Lumbridge Swamp Caves and a potion against dragonfire are recommended. |

### 3.1 Questions for the user

Each has a default that is safe without an answer; the task named builds the default and its report repeats the question.

| # | Question | Default built until answered | Task |
| --- | --- | --- | --- |
| Q1 | May task 3 send two requests to `oldschool.runescape.wiki`? (1) The page request of §3.1 with content (`action=query`, `prop=revisions`, `rvprop` content, timestamp and ids, `redirects=1`) for these 28 titles: Dragon hunter lance, Dragon hunter crossbow, Dragon hunter wand, Arclight, Emberlight, Darklight, Silverlight, Scorching bow, Purging staff, Keris, Keris partisan, Keris partisan of breaching, Keris partisan of corruption, Keris partisan of the sun, Keris partisan of amascut, Bone mace, Bone shortbow, Bone staff, Barronite mace, Gadderhammer, Craw's bow, Webweaver bow, Viggora's chainmace, Ursine chainmace, Thammaron's sceptre, Accursed sceptre, Artio, Calvar'ion. (2) The `infobox_monster` bucket request of §3.5 with `attribute` (verified in stage 2a, not saved then). | No request. Rows 8 to 14 of the condition table stay `validated: false`: such a weapon is passed over in fills without a sentence and has no effect sentence. Artio and Calvar'ion keep no boss-task name. The dry run counts attributes from the calculator's file. | 3, 4, 14 |
| Q2 | Six sentences are new or changed (section 5.3): `REQUIRED_NOTE` (new), `INV_CLASS_FOUND` and `INV_CLASS_NONE` (new), the ending "Not needed with {unless}." of `MISSING_REQUIRED`, the form of `SLAYER_TASK_CHANGED` without an amount, and the forms of `ON_TASK` and `ON_TASK_UNKNOWN` for Recommended mode. Are the wordings acceptable? | The wordings of 5.3. | 2, 8, 9, 11 |
| Q3 | In four categories the one monster page of the category has a strategy page of its own: Frost Dragons, Lava Dragons, Skeletal Wyverns and Venators. The task and the "special monster" are the same thing there. Should such a task open on that page instead of the general setup? | The amendment as written (§11.3, "never made automatically"): the general setup, with the page one click away. | 6 |

---

## 4. File Structure

`C` = create, `M` = modify. One line per file. The number is the task.

### 4.1 `src/shared` — pure logic

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/shared/slayer/taskName.js` | The task as the account holds it (`currentTask`), its key, and what it is: a boss task, a wiki category, a boss task without its boss, or an unknown name (`resolveTask`). | 4 |
| C | `src/shared/slayer/change.js` | What two moments of the task say about a change (`taskMoment`, `taskChange`). | 11 |
| C | `src/shared/slayer/catalogue.js` | Per wiki category: task page, tier, activity, the bosses and special monsters that can be chosen, monsters, the attribute all of them share (`createSlayerCatalogue`). | 6 |
| C | `src/shared/setup/required.js` | The required-items table as ids (`buildRequiredIndex`) and the rows that apply to one call, each with what was found (`requiredFor`). | 8 |
| M | `src/shared/setup/reasons.js` | `ON_TASK` forms (2); `REQUIRED_NOTE`, `MISSING_REQUIRED` ending (8); `INV_CLASS_FOUND`, `INV_CLASS_NONE` (9); `SLAYER_TASK_CHANGED` form (11). | 2, 8, 9, 11 |
| M | `src/shared/setup/conditions.js` | `targetAttribute` on a generic variant (D11); `validated` on the rows of the index. | 3 |
| M | `src/shared/setup/select.js` | Fills pass over a weapon whose attribute is not met (3). Step 3 of §8.3: locked slots, the set row, weapon rows, `SKIP_TWO_HANDED` (8). | 3, 8 |
| M | `src/shared/setup/activity.js` | `Activity.categories`; page role `taskPage`; kinds `slayerTask` and `monster`. | 6 |
| M | `src/shared/setup/context.js` | `SetupContext.requiredIndex`. | 8 |
| M | `src/shared/setup/coverage.js` | `orderVariants`: a generic Wilderness table off a Wilderness task, the forced and the preferred table (§11.6). | 9 |
| M | `src/shared/setup/inventory.js` | `requiredLines()`, `genericChecklist()`. | 9 |
| M | `src/shared/setup/buildSetup.js` | Recommended wording of the task note (2); blockers, `REQUIRED_NOTE`, `VariantSummary.missingRequired`, `checkSetup` rules 12 to 14 (8); the Slayer notes, `required`, `checklist`, `VariantSummary.source`, rules 15 and 16 (9). | 2, 8, 9 |
| M | `src/shared/items/wikiIndex.js` | A name that is no item loses its `#anchor` (D21). | 2 |
| M | `src/shared/bosses/bossPage.js` | A combat level is dropped only for the footnote that waives it. | 2 |
| M | `src/shared/bosses/onTask.js` | `bossOnTask` through the task model: aliases, shared boss-task names. | 4 |
| M | `src/shared/bosses/catalogue.js` | A boss activity carries `categories` and its boss-task name. | 6 |
| M | `src/shared/bosses/readiness.js` | `MISSING_REQUIRED` among the cautions. | 8 |
| C | `src/shared/data/slayer-task-aliases.json` | §11.2: task name to category, category to task page. | 4 |
| C | `src/shared/data/slayer-required-items.json` | §11.5. | 7 |
| M | `src/shared/data/item-conditions.json` | Rows 9 to 14, and `validated` and `evidence` on every row. | 3 |
| M | `src/shared/data/variant-rules.json` | Four more special-purpose words (D22). | 2 |
| M | `src/shared/data/boss-keys.json` | `slayerTaskName` of Spindel (and of Artio and Calvar'ion when Q1 confirms them). | 4 |
| M | `src/shared/data/index.js` | `tables.slayerTaskAliases`, `tables.slayerRequiredItems`. | 4, 7 |
| M | `src/shared/data/validate.js` | `validateItemConditions` (evidence), `validateSlayerAliases`, `validateSlayerRequired`; `validateBossKeys` accepts a boss-task name on a row whose page states it. | 3, 4, 7 |

### 4.2 `src/main`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/main/wiki/slayerTasks.js` | Loader of `slayer-tasks`. | 5 |
| M | `src/main/wiki/api.js` | `allPagesUrl`, `fetchAllPages`. | 5 |
| M | `src/main/wiki/index.js` | The definition `slayer-tasks`. | 5 |
| M | `src/main/engines.js` | `slayer()`, setups of Slayer and monster activities, `chooseSlayerSetup()`, the digest of D9, rows on demand, `BossRow.onTask`, `selfCheck` over the current task. | 10 |
| M | `src/main/ipc.js` | The account id in `accountSetManual` and `setupChoose` (2). Channels `slayerGet`, `slayerChoose`; the wider `setupGet` (10). The event `slayer-task-changed` (11). | 2, 10, 11 |
| M | `src/preload.js` | The same three steps. | 2, 10, 11 |
| C | `src/main/slayerWatch.js` | Change detection for the active account; sends `slayer-task-changed`. | 11 |
| M | `src/main/sync/index.js` | `SyncState.cycles`; the five-second exporter check (D10). | 11 |
| M | `src/main/sync/exporter.js` | Reads a file only when it changed. | 11 |
| M | `src/main/index.js` | Hands the two new tables to the engines (10); wires the watcher (11). | 10, 11 |
| M | `src/main/smoke.js` | `seededRunProblems` also asks for the Slayer view and its setup. | 14 |

### 4.3 `src/renderer`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/renderer/views/slayer.js` | The Slayer view. | 12 |
| C | `src/renderer/views/dashboard.js` | The Dashboard. | 13 |
| C | `src/renderer/components/taskCard.js` | The current task as a card, for both views. | 12 |
| M | `src/renderer/components/setupPanel.js` | Badge "wiki general"; the block "Required for this task"; the checklist as a list; the on-task switch for a boss only. | 12 |
| M | `src/renderer/views/bosses.js` | The account id with a stored choice (2); the badge "On task" and `navigate` with an open boss (13). | 2, 13 |
| M | `src/renderer/views/settings.js` | The account id with `clear-unusable` (2); the card "Slayer" (13). | 2, 13 |
| M | `src/renderer/views/index.js` | Dashboard first; Slayer after Bosses. | 12, 13 |
| M | `src/renderer/frame.js` | `taskBanner()`. | 13 |
| M | `src/renderer/index.js` | The banner element, the event, `navigate(id, patch)`, two global actions. | 13 |
| M | `src/renderer/datasetLabels.js` | The label of `slayer-tasks`. | 5 |
| M | `src/index.html` | `<div id="banner"></div>` between the top bar and the content. | 13 |
| C | `src/renderer/styles/slayer.css`, `src/renderer/styles/dashboard.css` | Styles of the two views and the task card. | 12, 13 |
| M | `src/renderer/styles/setup.css`, `src/renderer/styles/app.css` | The checklist and the required lines; the banner. | 12, 13 |

### 4.4 `scripts`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| M | `scripts/data/saved.mjs` | The files of `SAVED\stage-3a`. | 1 |
| M | `scripts/fixtures/cut-setup-fixtures.mjs`, `scripts/fixtures/setup-extra-names.json` | Five more gear pages, the monsters of 13 categories. | 1 |
| C | `scripts/fixtures/cut-slayer-fixtures.mjs` | Cuts `test/fixtures/slayer/`. | 1 |
| C | `scripts/data/fetch-3a.mjs` | The two requests of Q1. Sends nothing without `--yes`. | 3 |
| M | `scripts/data/validate-curated.mjs` | Evidence of the condition rows against the saved item pages. | 3 |
| C | `scripts/data/validate-slayer.mjs` | The alias table against the 152 and the 131 names; the required-items table against `Slayer equipment` and the saved leads. | 4, 7 |
| M | `scripts/data/seed-cache.mjs` | Answers the requests of `slayer-tasks` from the saved data. | 5 |
| M | `scripts/smoke-profile.mjs` | The seeded account is on a Trolls task. | 14 |
| M | `scripts/dry-run.mjs` | The Slayer pass over every task name. | 14 |

### 4.5 `test`

| | File | Covers | Task |
| --- | --- | --- | --- |
| C | `test/fixtures/slayer/*` | Task list, task pages, categories, task names, `Slayer equipment`, leads, calculator monsters, README. | 1 |
| M | `test/fixtures/setup/*` | Five more golden pages and what they name. | 1 |
| M | `test/shared/setup/data.js` | Loaders and memoised builders for the Slayer fixtures. | 1, 6 |
| C | `test/shared/slayer/taskName.test.js`, `change.test.js`, `catalogue.test.js`, `test/shared/setup/required.test.js`, `test/shared/setup/slayerSetup.test.js`, `test/shared/data/slayerTables.test.js` | One file per new shared module; `slayerSetup.test.js` holds the setups of whole tasks. | 4, 6, 7, 8, 9, 11 |
| C | `test/main/wiki/slayerTasks.test.js`, `test/main/slayerWatch.test.js` | The loader with the fake wiki; the watcher. | 5, 11 |
| C | `test/renderer/views/slayer.test.js`, `dashboard.test.js`, `test/renderer/components/taskCard.test.js` | The two views and the card. | 12, 13 |
| C | `test/scripts/validateSlayer.test.js`, `test/scripts/fetch3a.test.js` | The two scripts. | 3, 7 |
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
// settings.slayerAutoOpen   read from task 11 on; set from the Settings view from task 13 on.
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
// to case has no row: it would never be read.

// slayer-required-items.json   (§11.5)
// { generatedAt, rows: [ RequiredRow ] }
// RequiredRow {
//   id: int,
//   categories: [string],        wiki categories the row applies to, as the monster data spells them
//   monsters: [string]|null,     monster page titles the row is limited to; null = every monster
//   bossTasks: [string],         boss-task names (boss-keys.json slayerTaskName) it also applies to
//   place: string|null,          the row applies only there ('Karuulm Slayer Dungeon'); null = everywhere
//   against: string,             what REQUIRED, MISSING_REQUIRED, REQUIRED_NOTE and INV_REQUIRED name
//   strength: 'required' | 'strong' | 'recommended',
//   ways: [Way],                 one way, or two of which either meets the row (D13)
//   exempt: Req|null,            the row does not apply to an account that is known to meet it (D17)
//   autoKill: 'desertLizards' | 'gargoyles' | 'rockslugs' | 'zygomites' | null,
//   source,                      wiki URL or a list of them
//   checked: 'slayerEquipment' | 'lead' | 'unverified' }
// Way { kind: 'head'|'neck'|'shield'|'hands'|'feet', anyOf: [Entry] }      worn: the first found is worn
//     { kind: 'set', set: setId }                                           every piece of a set of item-conditions.json
//     { kind: 'weapon', anyOf: [Entry] }                                    for every combat class
//     { kind: 'weapon', byClass: { melee?: [Entry], magic?: [Entry],
//                                  ranged?: { categories: [string], ammo: [Entry] } } }
//     { kind: 'inventory', anyOf: [Entry] }
// Entry { item: string, version?: string, when?: Req }   an equipment.json name (with its version where
//                                                        one is meant) for a worn way and a weapon; an
//                                                        item name or item page for an inventory way.
//                                                        `when`: the entry counts only for an account
//                                                        that is known to meet it (Sourhogs).
//       { cls: classId }       inventory only: any member of a class of consumable-classes.json
//       { text: string }       inventory only: a reminder; the app makes no found claim for it
// `anyOf` is in the order the app prefers: the first found entry is the one worn or shown.

// item-conditions.json — every row gains
//   validated: boolean          false: the rule was not read on the item's page. Such a row still passes
//                               an item over; it gives no SKIP_RULE and no EFFECT.
//   evidence?: [{ page, quote }]   for a row with a targetAttribute or location condition: per item
//                               page a sentence of that page, as plain text, that states the rule
// effect gains the key `any`: the sentence for every combat class.
// Rows 1 to 7 are validated: true (read on 2026-10-13, §7.1). Row 8 and the new rows 9 to 14 are
// validated: false until task 3 holds their pages (Q1).
//   9  Dragon hunter lance, Dragon hunter crossbow, Dragon hunter wand          targetAttribute dragon
//   10 Arclight, Emberlight, Darklight, Silverlight, Scorching bow, Purging staff   targetAttribute demon
//   11 Keris, Keris partisan, Keris partisan of breaching, … of corruption, … of the sun, … of amascut   kalphite
//   12 Bone mace, Bone shortbow, Bone staff                                     targetAttribute rat
//   13 Barronite mace                                                           targetAttribute golem
//   14 Gadderhammer                                                             targetAttribute shade

// variant-rules.json — specialWords gains 'totems', 'phase', 'ranged switches', 'stat draining' (D22).
// boss-keys.json — slayerTaskName may stand on a row whose own name is not the task's (Spindel: 'Venenatis').
```

```js
// src/shared/data/index.js
export const tables   // gains slayerTaskAliases, slayerRequiredItems

// src/shared/data/validate.js — each returns [string] problems
export function validateSlayerAliases(table, { categories, taskPageTitles = null, taskNames = null, bossTaskNames = [], complete = false })
// categories: the cleaned categories of the monster data. taskPageTitles: the titles of the task pages.
// taskNames: every task name that must resolve (the 152 and the 131). Reports: a task that is not in
// taskKey() form or stands twice; a task that is a category already; a category or a page the data does
// not have (with complete; skipped for a list that is null); with taskNames, every name that is neither a
// boss-task name, nor "boss", nor a category, nor a row.
export function validateSlayerRequired(table, { categories, monsterPages = null, index, equipment, classIndex, setIds, bossTaskNames, questNames = null, complete = false })
// Reports: a row without a way or with more than two; an entry that resolves to no id (buildRequiredIndex);
// a worn entry whose item is worn in another slot than the way's kind; a set that is no set; a category, a
// monster page or a boss task the data does not have; a strength, an autoKill key or a `checked` that is
// none of the values; an `against` that is empty; an id used twice.
export function validateItemConditions(table, { equipment, aliases, pages = null })
// pages: Map<title, wikitext> of saved item pages, or null (then evidence is not checked). With pages: a
// row with validated true and a targetAttribute or location condition must have, for every item page it
// names in `evidence`, a quote that the page's plain text contains (case and spaces ignored), and evidence
// for every item of the row; a row with validated false must not be provable in full (the flag would be stale).
```

### 5.3 Reasons

Six sentences are new or changed (Q2). Everything else is 2a 5.3. The catalogue has 92 codes after task 9.

| Code | Required | Optional | Provenance, severity | Sentence |
| --- | --- | --- | --- | --- |
| `ON_TASK` | task | mode | ACCOUNT, info | As before. With `mode: 'recommended'`: "You are on a {task} task." Any other value of `mode` is refused. |
| `ON_TASK_UNKNOWN` | | mode | ACCOUNT, warn | As before. With `mode: 'recommended'`: "Your Slayer task is not known." |
| `REQUIRED_NOTE` (new) | against, anyOf[], strength, conditional | all | RULE, info | `conditional: false`: `required` → "Needed against {against}: one of {anyOf}." Otherwise "Recommended against {against}: one of {anyOf}." `conditional: true`: `required` → "If you fight {against}: one of {anyOf} is needed." Otherwise "If you fight {against}: one of {anyOf} is recommended." With `all: true` (a set): "all of {anyOf}" in place of "one of {anyOf}", and "are" in place of "is". |
| `MISSING_REQUIRED` | against, anyOf[], strength | unless, all | RULE; block for `required`, else warn | As before. With `unless`, append: " Not needed with {unless}." With `all: true`: "all of {anyOf}" in place of "one of {anyOf}", and "Not all of them were found in your synced bank." in place of "None was found in your synced bank." |
| `INV_CLASS_FOUND` (new) | chosen, clsText, have | | ACCOUNT, info | "{chosen} is the best {clsText} found in your synced bank ({have})." `clsText` is the class's noun, `have` a count shown with `formatNumber`. |
| `INV_CLASS_NONE` (new) | clsText | | ACCOUNT, warn | "No {clsText} was found in your synced bank." `clsText` is the class's noun. |
| `SLAYER_TASK_CHANGED` | task | amount | ACCOUNT, info | With an amount as before: "New Slayer task: {amount} {task}." Without: "New Slayer task: {task}." |

Used for the first time in this stage, unchanged: `REQUIRED`, `SKIP_TWO_HANDED`, `INV_REQUIRED`, `INV_AUTOFINISH`, `INV_GENERIC`, `VARIANT_GENERIC`, `TASK_ATTRIBUTE`, `WILDERNESS_TASK`, `SLAYER_UNKNOWN_TASK`, `SLAYER_TASK_DONE`, `SLAYER_LAG`.

- `REQUIRED` is a primary reason of a slot: `{ against, strength }` of the row. `anyOf` of `MISSING_REQUIRED` and `REQUIRED_NOTE` are the names of the row's entries in table order; a class entry is named by the class's `text` ("an antifire potion"), a reminder by its text.
- `TASK_ATTRIBUTE.attr` is one of "undead", "a demon", "a dragon", "a kalphite", "leafy" (`ATTRIBUTE_WORDS` of `slayer/catalogue.js`).
- `VARIANT_GENERIC.task` and `ON_TASK.task` are the task as shown: the wiki category of a category task, the boss's name for a boss task.

### 5.4 Slayer task model (tasks 4 and 11)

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
//   A task is active when `task` or `bossName` is text and `amount` is not 0.
//   name: the boss of a boss task (bossName), else the task, tidied. key: taskKey(name).
//   bossUnnamed: the task is "Boss" or "Bosses" and bossName is empty (§11.7); name is then the task.
//   master, location: tidied, null when empty.
export function buildTaskLookups({ bossKeys, categories, aliases }) // → TaskLookups (holds Maps; main process only)
// bossKeys: the table. categories: the cleaned categories of the monster data, or [] without it.
// aliases: the table of 5.2, or null.
export function resolveTask(taskState, lookups) // → ResolvedTask
// ResolvedTask { kind: 'none' }                                  no section, or no task
//              { kind: 'bossUnnamed' }
//              { kind: 'boss', taskName, taskKey, bossKeys: [key] }   taskName as the table spells it; the row whose
//                                                                      name is the task's first, then table order (D20)
//              { kind: 'category', category, taskKey: lower-case category, via: 'category' | 'alias' }
//              { kind: 'unknown', name }                         T4
// Order (§11.2): bossName set, or the key is a boss-task key, a boss's own name → boss; a boss name the
// table does not have → unknown with that name; "boss"/"bosses" without a boss → bossUnnamed; an alias row;
// a category without regard to case; else unknown. A boss-task key is compared without the leading "the".
// With categories [] (no monster data) a name that is no boss task is 'unknown'.

// src/shared/slayer/change.js
export function taskMoment(slayerSection) // → { known: boolean, key: string|null, name: string|null, amount: int|null, canLag: boolean }
// slayerSection: account.sections.slayer ({ value, at, source }) or undefined. known false: no section, or a
// boss task without its boss (it says nothing yet). key null with known true: no task. canLag: the source
// is not 'exporter'.
export function taskChange(previous, next) // → null | 'new' | 'done'
// null when either moment is not known. 'new': no task before and one now; another key; the same key with
// a higher amount (D7; both amounts numbers). 'done': a task before and none now.

// src/shared/bosses/onTask.js
export function bossOnTask(entry, slayerValue, lookups = null)
// As 2a 5.12, and with lookups: the task is resolved first. kind 'boss': true when bossKeys holds entry.key
// (taskName entry.name, category null). kind 'category': true when entry.categories holds the category
// without regard to case (taskName and category as the entry spells it). 'bossUnnamed' and no section:
// 'unknown'. Everything else: false, with the task's name. Without lookups it answers as in stage 2a.
```

### 5.5 Dataset `slayer-tasks` (task 5)

```js
// src/main/wiki/api.js
export function allPagesUrl(prefix, { limit = 500, continuation = null } = {})  // one list=allpages request, namespace 0, no redirects
export async function fetchAllPages(http, prefix, { maxRequests = 4 } = {})     // → [title], following `continue`; WikiError as fetchPages

// src/main/wiki/slayerTasks.js
export const TASK_PAGE_PREFIX = 'Slayer task/'
export const LIST_TTL_MS      // 7 days
export const DEFAULT_LIMITS   // { minTitles: 70, minInfobox: 60 }, frozen
export async function loadSlayerTasks(http, { previous = null, now = Date.now() } = {}, limits = DEFAULT_LIMITS)
// The list is asked for when there is no previous value or its listAt is LIST_TTL_MS old; else the
// previous titles are used. Content: without a previous value every title with content (2 requests for
// 85 titles); else the revision check without content, then content for the titles whose revid changed
// or that are new. A response without a revid counts as changed (§20.2).

// 'slayer-tasks'   ttl 24 h, client 'wiki'
// { titles: [string], listAt: ms,
//   pages: { [title]: { title, revid: int|null, timestamp: string|null, content: string|null, checkedAt: ms, stale: boolean } } }
//   stale: the wiki no longer has the page, or the new revision has no content; the last good text is kept.
//   The load fails (WikiError 'invalid') with fewer than minTitles titles or fewer than minInfobox pages
//   whose content holds "{{Infobox Slayer"; the registry then keeps the last good copy.
// Requests: 3 on a first run (list, two of content), 2 on a normal day, 3 once a week.
```

### 5.6 Slayer catalogue and activities (task 6)

```js
// Activity (2a 5.9) gains
//   kind: 'boss' | 'slayerTask' | 'monster'
//   categories: [string]     the wiki categories the activity counts for: of a boss its own rows' (without
//                            'Bosses'), of a task its one category, of a special monster its page's rows';
//                            [] for slayer:unknown and for a boss without monster rows
//   slayer: { category: string|null, taskNames: [string], tier: 'T1'|'T2'|'T3'|'T4'|null } | null
//                            a boss: { category: null, taskNames: [slayerTaskName], tier: null } when it has
//                            a boss-task name, else null
//   wikiPages[].role: 'strategy' | 'taskPage' | 'generic'
// buildActivity(spec, env): spec gains `categories` (copied) and accepts the role 'taskPage', whose variants
// have source 'wiki'.

// src/shared/slayer/catalogue.js
export const GENERIC_PAGE = 'Slayer training'
export const UNKNOWN_ACTIVITY = 'slayer:unknown'
export const ATTRIBUTE_WORDS  // { undead: 'undead', demon: 'a demon', dragon: 'a dragon', kalphite: 'a kalphite', leafy: 'leafy' }, frozen
export function infoboxName(wikitext)      // → the `name` of {{Infobox Slayer}}, plain text; null without the template
export function slayerActivityId(category) // → 'slayer:' + lower-case category
export function monsterActivityId(title)   // → 'monster:' + bossKey(title without '/Strategies')
export function createSlayerCatalogue({ monsters, categories, slayerTasks = null, gearTitles, pages, bosses, aliases = null, env })
// monsters: [MonsterRow]. categories: the cleaned categories. slayerTasks: the dataset value, or null (D25).
// gearTitles: the order of the gear-tables dataset. pages: (title) → ParsedPage|null over the gear tables
// AND, for a title that is none of them, over the slayer-tasks pages (parsed as a page without bucket rows).
// bosses: [BossEntry] of the boss catalogue. aliases: the table of 5.2. env: as buildActivity.
// → SlayerCatalogue (holds Maps; main process only; every entry is built on first use and kept)
// { entry(category) → SlayerEntry|null      null for a name that is no category of the data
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
//   specials: [{ activityId, kind: 'boss'|'monster', label, page }]   bosses in table order, then pages in gear order
//   monsters: [MonsterRow],                 the rows of the category, in the order of the data
//   monsterPages: [{ page, combatLevels: [int, int]|null, slayerLevel: int|null, attributes: [string]|null }]
//                                           one per monster page: lowest and highest combat level of its rows,
//                                           their highest Slayer level, and the attributes every row of the
//                                           page carries (null when a row's attributes are not known)
//   attribute: 'undead'|'demon'|'dragon'|'kalphite'|'leafy'|null }   the one every row carries; null when a
//                                           row lacks it or its attributes are not known, and for T4
// The activity of an entry: id slayerActivityId(category), kind 'slayerTask', title the category,
//   categories [category], slayer { category, taskNames: [], tier }, monsters of the rows (name, version, page).
//   T1: pages [task page, role 'taskPage']. T2, T3: [GENERIC_PAGE, role 'generic'], then the task page with
//   role 'taskPage' when it has an example loadout or an inventory. T4: [GENERIC_PAGE] alone, monsters [].
// A monster activity: id monsterActivityId(title), kind 'monster', title the page title without
//   '/Strategies', pages [that page, role 'strategy'], monsters the rows of that monster page (for a page
//   named after a category: of the category), categories those rows carry, slayer null.
// label: '<boss name> (boss): wiki setup' / '<page title without /Strategies>: wiki setup'.
```

### 5.7 Required items, selection, setup (tasks 3, 8 and 9)

```js
// src/shared/setup/required.js
export function buildRequiredIndex(table, { index, classIndex, conditionIndex }) // → RequiredIndex (main process only)
// Entries become ids: a worn entry and a weapon through index.equipmentIdsOfName (its version, where one
// is given) with index.aliasesOf of each; an inventory entry through index.idsOfName, else idsOfPage; a
// class through classIndex.members. A row with an entry that resolves to nothing is kept without that
// entry and named in `problems`; a row left with no entry in some way is dropped and named.
// RequiredIndex { rows: [ResolvedRow], problems: [string] }
export function requiredFor(ctx, call) // → Required
// Which rows apply to call.activity, and how each stands for the account of ctx. A row applies when one of
// its categories is one of activity.categories (case ignored) or one of its bossTasks is one of
// activity.slayer.taskNames; and its monsters are null, or (a slayerTask activity) call.monster is one of
// them, or (a boss or monster activity) activity.monsters names one of them; and its `exempt` is not 'met'.
// Required {
//   worn:   { [slot]: { row, found: Found|null, entry } },   plain worn rows, one per slot (the first row in
//                                                            table order wins a slot; a second is a problem
//                                                            of the validator). found: the first found entry.
//   set:    { row, setId, complete: boolean } | null,
//   weapon: { row, ids: Set<int>|null, categories: [string]|null, ammoIds: Set<int>|null } | null,
//                                                            for the combat class of call.variant; null when
//                                                            the row has nothing for that class
//   inventory: [{ row, way, found: { id, have: int }|null, conditional: boolean }],   inventory ways, in table
//                                                            order; found: the first found entry (a class by
//                                                            its first found member); null for a reminder too
//   missing: [Reason],                                       MISSING_REQUIRED, one per plain worn, set or weapon
//                                                            row with nothing found (inventory rows: task 9)
//   notes:  [Reason] }                                       REQUIRED_NOTE with conditional true (D16)
// A row limited to monsters of which none is picked, and a row limited to a place while call.task.location
// does not hold the place's name, are conditional: no lock, no line of `missing`. With an unknown bank
// nothing is found and nothing is missing: worn {}, set null, weapon null, missing [], and the plain worn,
// set and weapon rows are REQUIRED_NOTEs with conditional false.

// SetupContext gains   requiredIndex: RequiredIndex|null
// SetupCall gains
//   task: { name, tier: 'T1'|'T2'|'T3'|'T4'|'boss', master: string|null, location: string|null,
//           unknownName: string|null } | null      the account's current task, when the activity is shown for it
//   monster: string|null                           the monster page picked in the Slayer view (D18)
//   wilderness: true when task.master is Krystilia (lower case 'krystilia'); it was always false in 2a
```

```js
// src/shared/setup/select.js — Selection gains
//   blockers: [Reason]          MISSING_REQUIRED of the worn, set and weapon rows
//   notes: also REQUIRED_NOTE (conditional)
// A locked slot has the primary reason REQUIRED; its pick has wikiRow, wikiTier and rows when the item
// stands in the slot's wiki list, else null (it then counts as a fill in the coverage).
// A skipped entry of the weapon slot may now be a held weapon that is on no list of the table:
// { ref: RefView of the item, reason: SKIP_RULE } (D12).

// src/shared/setup/conditions.js
// ConditionIndex.rowsOf(id) entries gain `validated: boolean`. evaluateCondition: targetAttribute reads
// state.wikiListed only when call.variant.source is not 'wikiGeneric' (D11).

// src/shared/setup/coverage.js — orderVariants reads three more fields of a summary:
//   forced (first of all tables), avoid (after every table that is not, next to `special`), preferred
//   (moved to the front when it stands on the footing of the first table and its coverage is at most
//   PREFER_WITHIN = 0.10 below that table's).
export const PREFER_WITHIN = 0.1

// src/shared/setup/inventory.js
export function requiredLines(ctx, call) // → [RequiredLine]
// RequiredLine { rowId, against, ref: RefView|null, text: string|null, have: int|null,
//                status: 'owned'|'missing'|null, conditional: boolean, reasons: [Reason] }
//   ref: the first found entry of the way, else its first item entry; a class entry by the RefView of its
//   first found member, else null with text the class's `text`; a reminder: ref null, text the reminder.
//   have, status: null for a reminder, with an unknown bank and with a partial item index.
//   reasons: for a row of strength 'required' INV_REQUIRED { against }; for any other strength
//   REQUIRED_NOTE { against, anyOf, strength, conditional: false } ("Needed for" would overstate it); then
//   INV_AUTOFINISH { against } when the account's autoKill flag of the row's key is true; and for a line
//   that shows an antifire potion in place of dragonfire immunity, INV_NEEDS_SHIELD.
export function genericChecklist(ctx, call) // → Checklist   (§10.5 lines 2 to 4; line 1 is `required`; line 5: D26)
// Checklist { heading: Reason (INV_GENERIC), annotated: boolean,
//             lines: [{ cls, clsText, ref: RefView|null, have: int|null, reason: Reason|null }] }
//   In order: food, prayerRestore, the boost class of the variant's combat class (none for 'mixed' and
//   null). reason: INV_CLASS_FOUND or INV_CLASS_NONE. annotated false (unknown bank, partial index, no
//   class table): every line has ref, have and reason null and names its class only.

// src/shared/setup/buildSetup.js
// VariantSummary gains
//   source: 'wiki' | 'wikiGeneric'
//   missingRequired: [Reason]      MISSING_REQUIRED of the variant, the inventory rows included; [] with an unknown bank
//   forced, avoid, preferred: boolean   what orderVariants reads (task 9)
// SetupResult gains
//   required: [RequiredLine]       [] when no inventory row applies
//   checklist: Checklist|null      only for a variant without a wiki inventory while no other inventory of
//                                  the page is shown below it (D15)
// blockers: BANK_UNKNOWN (bank mode), then every MISSING_REQUIRED, in both modes.
// notes, in this order: VARIANT_GENERIC or SLAYER_UNKNOWN_TASK; WILDERNESS_TASK; TASK_ATTRIBUTE;
//   REQUIRED_NOTE…; then the order of stage 2a (VARIANT_REQUIRES…, ON_TASK or ON_TASK_UNKNOWN,
//   WEAR_NOT_CHECKED, MULTI_STYLE, LABEL_MISMATCH, DOES_NOT_STACK, BANK_AGE, BANK_UNKNOWN,
//   CROSSCHECK_MISMATCH, PAGE_STALE).
// checkSetup gains rules 12 to 16 (tasks 8 and 9).
```

### 5.8 Engines, IPC, preload (tasks 2, 10 and 11)

```js
// src/main/engines.js
// createEngines({ datasets, store, settings, tables, yieldImpl }) → { bank, bosses, setup, chooseVariant, warm,
//                                                                    selfCheck, slayer, chooseSlayerSetup }
// List datasets: the nine of stage 2a and 'slayer-tasks' (D25); setup datasets: those and prices.
// accountDataKey(account): of the slayer section only { task, bossName, master, location, autoKill } (D9).

// slayer(accountId) → SlayerView | null (no such account)
// SlayerView {
//   accountId,
//   state: 'noSection' | 'noTask' | 'bossUnnamed' | 'task',
//   source: string|null, at: ms|null,          of the slayer section; null without one
//   points: int|null, streak: int|null,
//   unlocks: [string]|null,                    the keys of slayer.unlocks that are true, sorted; null when not known
//   task: null | {
//     name, amount: int|null, initialAmount: int|null, master: string|null, location: string|null,
//     tier: 'T1'|'T2'|'T3'|'T4'|'boss',
//     category: string|null,                   null for a boss task and for T4
//     wikiPage: string|null,
//     activityId: string,                      the task's own activity: slayer:<category>, slayer:unknown or boss:<key>
//     choices: [{ id: 'generic'|activityId, activityId, label, kind: 'task'|'boss'|'monster' }],
//                                              [] when there is nothing to choose; else the task's own entry
//                                              first (id 'generic'), then the bosses and special monsters
//     shown: string,                           the activity the view asks the setup of: the stored choice
//                                              when it is one of `choices`, else activityId
//     monsters: [{ page, combatLevels: [int, int]|null, slayerLevel: int|null, attributes: [string]|null }],
//                                              the entry's monsterPages; [] for a boss task and T4
//     canLag: boolean },                       the task came from the RuneLite config
//   missing: [datasetName] }                   the list datasets with no copy
// Put together on every call from the account as it is: amount, points and streak are never cached.

// setup(accountId, { activityId, variantId, onTask, monster }) → SetupView | null
//   activityId: boss:<key>, slayer:<category>, slayer:unknown or monster:<slug>. null for an id of none.
//   The task context of a slayer: or monster: activity is the account's own: onTask true when the account's
//   resolved task is a category of activity.categories (taskName the category as shown, category set), false
//   for another task or none, 'unknown' without a Slayer section or for an unnamed boss task. The switch
//   `onTask` counts for a boss activity only.
//   call.task is set when the activity is the account's task's own, or one of its choices; else null.
//   monster counts only for a slayerTask activity, and only when it is a page of entry.monsterPages.
//   SetupView.activity.kind is 'boss' | 'slayerTask' | 'monster'; taskSwitch is false unless kind is 'boss'.
// chooseVariant(accountId, activityId, variantId): for every kind of activity.
// chooseSlayerSetup(accountId, choice) → Promise<boolean>
//   choice: 'generic' or an activity id. true when the account has a task, the choice is one of the
//   SlayerView's choices and manual.slayerVariant[<task key>] holds it afterwards.
// bosses(accountId): BossRow gains  onTask: true | false | 'unknown'  (bossOnTask with the lookups of 5.4).
// selfCheck(accountId, { scope = 'all' } = {}): as before, and then the account's current task: its own
//   activity and every choice that is no boss, every variant, both modes, with lines
//   "<activity id> <variant id> <mode>: …" as for a boss. scope 'task' leaves the bosses out.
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
//   account: { get(), setManual(patch, accountId) }
//   on('slayer-task-changed', cb)

// src/main/slayerWatch.js
export function createSlayerWatch({ settings, emit }) // → { observe(account, syncState) }
// observe: account is the active account or null; syncState is sync.state(). It emits
// 'slayer-task-changed' at most once per call, and nothing while syncState.cycles is 0, for the first
// account it sees and for the first call after another account became active (D8).
```

### 5.9 Renderer (tasks 12 and 13)

```js
// src/renderer/index.js
//   navigate(id, patch?)   patch: an object merged into the view's own state before it loads (D23)
//   The handler context gains nothing; ctx.navigate takes the same second argument.
//   Global actions gain 'open-slayer' (removes the banner, navigates to the Slayer view) and
//   'dismiss-banner'. The store gains `banner`: the payload of the last slayer-task-changed that was not
//   opened, or null.
// src/renderer/frame.js
export function bannerAfter(payload, { banner, viewId, accountId })   // → { banner, open: boolean }
//   What a slayer-task-changed payload does to the banner: nothing for another account than the one on
//   screen; { banner: null, open: true } when payload.open; no banner while the Slayer view is on screen;
//   else the payload is the banner (D24).
export function taskBanner(banner, now)   // → markup for the banner element; '' for none

// src/renderer/components/taskCard.js
export function taskCard(view, now, { setupButton = false } = {}) // → markup for a SlayerView; '' for none
// The four states of §11.7 and the task: name, "<amount> of <initialAmount> left", master, location, the
// tier in words, points, streak, the unlocks, the freshness chip of the section, SLAYER_LAG when
// task.canLag. setupButton: a button with data-action 'open-slayer'.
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
  load(api, state),      // → { account, slayer: SlayerView|null, list: BossListView|null }
  render(data, state), actions: { 'open-ready-boss' }, inputs: {} }
// src/renderer/views/index.js
export const VIEWS   // [dashboard, account, bank, bosses, slayer, settings]
// src/renderer/views/settings.js — gains the input 'slayer-auto-open' (a checkbox).
```

---

## 6. Review Focus

The failure modes a user of this stage would meet. Each is pinned to the task that must test it, by the name of the test.

| # | Failure | Task | Test that must exist |
| --- | --- | --- | --- |
| R1 | A boss task arrives as the name "Boss" with the boss in another field (the exporter), or as the boss's own name (RuneLite), and the app shows an unknown task, the wrong boss, or two different things for the two sources. | 4, 10, 12 | `resolveTask: "Boss" with the boss in bossName is that boss`; `resolveTask: RuneLite names the boss as the task`; `resolveTask: "Boss" without a boss name is bossUnnamed, not an unknown name`; `engines: a boss task of the exporter opens the boss on task`; `engines: the same boss task from the RuneLite config opens the same activity`; `slayer view: a boss task without its boss shows no setup` |
| R2 | A task name the alias table has never seen breaks the view, or is guessed at. | 4, 10, 12, 14 | `resolveTask: a name nothing matches is unknown and keeps its spelling`; `resolveTask: every name of RuneLite's list and of the exporter's list resolves`; `engines: an unknown task name shows slayer:unknown with its raw name and is logged once`; `slayer view: a T4 task shows the raw name and the general setup`; the dry run prints "slayer tasks T4: 0" |
| R3 | A T2 task silently shows a boss's table (a Blue dragons task opens on Vorkath, a Cows task on Brutus). | 6, 10, 12 | `catalogue: Blue Dragons is T2: the five general tables, and Vorkath as a choice`; `engines: a Blue dragons task shows the general setup and offers Vorkath`; `engines: a stored choice that is no choice of the task is ignored`; `slayer view: a T2 task offers the general setup and each boss, and marks the one shown` |
| R4 | A required item is missing while the setup looks complete: eleven filled slots and no word about the earmuffs. | 8, 9, 12, 14 | `slayer setup: on a Banshees task the edge bank has a blocker and still a head`; `requiredLines: the Grotesque Guardians list the rock hammer`; `setupPanel: a missing required item is a line among the blockers`; `readiness: a missing required item is a caution, not a lock`; the dry run's own check prints "slayer required rows not reported: 0" |
| R5 | A Slayer helmet is not picked although the account is on the task (the task reached its category through an alias, or came from the RuneLite config), or is picked for a task the account is not on. | 8, 10 | `slayer setup: on a Trolls task nothing is required and the mid bank wears the Slayer helmet (i) as the wiki's first choice`; `engines: on a Kalphites task from the RuneLite config the general setup wears the Slayer helmet (i)`; `engines: a Slayer setup asked for while the account is on another task is built off task`; invariant 7 of stage 2a over every Slayer fixture activity |
| R6 | The view switches by itself minutes after the task was given. | 11, 13 | `watch: a new task from the RuneLite config never asks for the view and carries the sentence about the delay`; `watch: with slayerAutoOpen off nothing asks for the view`; `bannerAfter: open asks for the Slayer view and leaves no banner` |
| R7 | The banner fires when the app starts, or when another account becomes active. | 11, 13 | `watch: nothing is sent before the first cycle of the session`; `watch: the first value after the first cycle is the baseline`; `watch: the first value after another account became active is the baseline`; `bannerAfter: a payload for another account changes nothing` |
| R8 | A task finishes: the old setup stays on screen, or the app jumps somewhere. | 4, 11, 12, 13 | `currentTask: … a task with amount 0 is none …`; `taskChange: none to a task is new; one task to another is new; a task to none is done`; `watch: a finished task sends SLAYER_TASK_DONE and never asks for the view`; `taskBanner: a finished task shows its sentence and no "Open setup"`; `slayer view: … no task` |
| R9 | No Slayer data was ever synced, and the app says "no task" or shows a zero. | 10, 11, 12, 13 | `engines: slayer() without a Slayer section says noSection`; `taskMoment: no section is not known; …`; `slayer view: … not synced`; `dashboard: the four Slayer states read as in the Slayer view`; `taskCard: an amount that is not known is a dash, never 0` |
| R10 | A Wilderness task from Krystilia opens on a setup for outside the Wilderness; or a task that is not hers opens on the Wilderness table. | 9, 10 | `orderVariants: Krystilia's task opens on "Ranged (Wilderness Slayer)" and the setup says why`; `orderVariants: the general Wilderness table is never first off a Wilderness task`; `engines: Krystilia's task opens on the Wilderness table; the same task without a master does not` |
| R11 | The same task is assigned twice in a row and nothing is brought up. | 11 | `taskChange: the same task with a lower amount is nothing, with a higher amount it is new`; `watch: the same task with a higher amount is a new task` |
| R12 | With the exporter read every five seconds, every kill rebuilds the boss list and every setup, and the window stutters. | 10, 14 | `accountDataKey: a new amount, new points and a new streak give the same key; …`; `engines: a kill rebuilds nothing`; `engines: slayer() and a Slayer setup build no row of the boss list`; the dry-run budget "a kill" |
| R13 | The five-second check reads a file the plugin is writing and then never reads it again, or runs into a sync cycle. | 11 | `exporter: a file that could not be parsed is tried again on the next call`; `sync: no five-second check without a RuneLite window, without the exporter folder, before start() and while a cycle is in flight`; `sync: a cycle that falls due during a check starts when the check has ended` |
| R14 | A view drawn for one account stores a choice, a mark or a picked monster for the next. | 2, 10, 12 | `ipc: setManual and setup:choose change nothing for an account that is not the active one`; `ipc: slayer:choose refuses another account and a malformed choice, …`; `slayer view: slayer-choose and a stored variant name the account`; `slayer view: a new task or another account drops the picked monster and what was expanded` |
| R15 | A task name, master or location from the exporter's file reaches the page unescaped, or is of any length. | 4, 11, 12, 13 | `tidyTaskName: caps a name at 80 characters`; `watch: the payload survives structuredClone, and a task name is at most 80 characters`; `taskCard: a hostile task name, master and location are escaped`; `taskBanner: nothing for no banner; a hostile task name is escaped`; `slayer view: hostile names are escaped` |
| R16 | A weapon that is strong against dragons, demons or kalphites is worn where the monsters are none of those, because the wiki ranks it high on other pages or lists it in the general table. | 3 | `select: a dragonbane weapon does not fill the weapon slot where no monster is a dragon`; `conditions: on a generic variant the wiki's listing does not answer for the monsters`; `invariants: no weapon with an attribute row is worn as a fill unless every monster of the activity has the attribute` |
| R17 | GearScape's default list passes for a wiki inventory, or tells the player to bring something no data backs. | 9, 12 | `setupPanel: the checklist is a list under its heading and never a grid`; `reasons: INV_CLASS_FOUND and INV_CLASS_NONE name the class by its noun`; `genericChecklist: it never adds an antifire potion of its own`; `buildSetup: a boss variant with a wiki inventory has no checklist; Zulrah, whose inventories stand below as examples, has none either` |
| R18 | Unknown is turned into yes or no: a diary that is not synced counts as not done, an unknown bank as empty, a light source as not found, an auto-finish unlock as not bought. | 8, 9 | `requiredFor: … a row is gone for an account with the elite Kourend & Kebos diary, and stays when the diaries are not synced`; `slayer setup: a Hydras task without the boots says that they are not needed with the elite diary`; `buildSetup: with an unknown bank nothing is called missing`; `requiredLines: a light source is a reminder: no count, no status, no blocker`; `requiredLines: the unlocks of an account without the exporter are not known, and nothing is said of them` |
| R19 | A required shield is locked in and a two-handed weapon is worn with it. | 8 | `slayer setup: a Basilisks task locks the Mirror shield and passes over two-handed weapons`; rule 14 of `checkSetup` in `invariants: rules 12 to 14 hold …` |
| R20 | The boss list and the setup behind it disagree about a missing required item. | 8 | `summariseVariants and buildSetup agree on what is missing`; `engines: the boss list names a missing required item among the cautions of its boss` |
| R21 | An id that came from the page reaches the engines unchecked: an activity of another kind, a monster of another task, a choice the task does not offer. | 10 | `ipc: setup:get takes the three kinds of activity id and refuses any other`; `engines: a picked monster counts only when it is a monster of the task`; `engines: chooseSlayerSetup refuses an activity the task does not offer, and any choice without a task` |
| R22 | A table for one phase or one part of a fight opens as the setup of a boss. | 2 | `variant rules: the words mark a table for one phase or one part of a fight`; `orderVariants: a table for one part of a fight is not first while a whole table for everyone exists` |
| R23 | On a first start without a connection the Slayer view or the Dashboard breaks, or shows an empty setup as if it were one. | 6, 10, 13 | `catalogue: without the general page a T3 entry has no activity and a T1 entry still has its own`; `engines: without slayer-tasks …`, `… without gear-tables …`, `… without monsters …`; the fresh smoke pass |
| R24 | A test, a smoke run, the dry run or a dev script talks to the wiki unasked. | 3, 14 | `fetch-3a: sends nothing without --yes`; the seeded smoke pass reports zero outbound requests; the dry run prints "requests attempted: 0" |
| R25 | One of the 118 categories gets no setup at all, or the general tables of one task carry what was worked out for another. | 6, 14 | `catalogue: the general tables of two categories are built apart`; the dry run prints "slayer categories without an activity: 0" |

---

## 7. Tasks

Fourteen tasks, in an order where each needs only earlier ones. The cuts follow the rule of the 2a plan: one sitting, at most about eight source files, no mix of data curation and logic. That is why the saved data (1) and the carry-over fixes (2) are two tasks, and the table of required items (7) stands apart from the selection that reads it (8). Tasks 8 and 9 build closely on each other, and so do 12 and 13.

Every task ends with the same checks, not repeated below:

```
npm test            → every test file passes; the count only rises
npm run smoke       → SMOKE OK
git status --short  → clean after the commit
```

`npm run package` is run in tasks 10, 13 and 14, where the bundle changes shape. From task 2 on, a task that changes a pick or a default also runs `node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge` and reports the rows that changed state.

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
2. `loadSaved(root)` gains: `taskTitles` (the 85 titles of `slayertask_pages.json`, in its order); `taskPages` (a `Map` title → `{ title, timestamp: null, content }` of the 69 pages of `stpages_0.json` and `stpages_1.json`); `sourcePages` (the 15 pages of `docs_0.json`, same shape, with the page `Slayer equipment`); `leadPages` (the 50 pages of `leads_0.json`) and `leadRedirects` (`[{ from, to }]`); `exporterTaskNames` (the 131 names of `ade_slayer_task_names.properties`, in file order, comment lines left out); `slayerPluginSource` (text). Two more are read only when their file exists, else `null`: `itemPages` (a `Map` of `bane_0.json`) and `monsterRowsWithAttributes` (the rows of `mon_attr.json`). A file of the first group that is missing is the error "saved data: … is missing", as for every other file.
3. The gear-table fixtures of stage 2a stay as they are: `GOLDEN` keeps its twelve pages, and no test of stage 2a changes its counts of pages, tables, bosses or variants. Five more gear pages are cut into `test/fixtures/slayer/pages/` with their bucket rows in `test/fixtures/slayer/bucket-rows.json`: `Slayer training`, `Slayer task/Kurasks`, `Basilisk Knight/Strategies`, `Alchemical Hydra/Strategies`, `Grotesque Guardians/Strategies` (`SLAYER_GOLDEN`). The cutters share one list of item names: the slices `item-rows.json`, `equipment.json`, `aliases.json`, `mapping.json` and `latest.json` of `test/fixtures/setup/` grow by what these five pages name, and by the names added to `setup-extra-names.json` in rule 5. Their pinned row counts in `fixtures.test.js` are updated, each with its working.
4. `monster-rows.json` gains every row of the saved monster data that carries one of these categories: Trolls, Kurask, Turoth, Banshees, Lizards, Cave Horrors, Basilisks, Hydras, Gargoyles, Blue Dragons, Rockslugs, Kalphite, Greater Demons, Lizardmen.
5. `setup-extra-names.json` gains the items the later tasks name and no page lists: the weapons of rows 8 to 14 of the condition table (section 5.2), and every item of the rows of task 7 (Earmuffs, Nose peg, Facemask, Spiny helmet, Reinforced goggles, Mirror shield, V's shield, Witchwood icon, Insulated boots, Slayer gloves, Boots of stone, Boots of brimstone, Granite boots, Bug lantern, the five Shayzien (5) pieces, Tortugan shield, the three leaf-bladed weapons, Broad arrows, Broad bolts, Amethyst broad bolts, the six Magic Dart staves, Ivandis flail, Blisterwood flail, Blisterwood sickle, Hallowed flail, Sunspear, Bag of salt, Ice cooler, Fungicide spray, Rock hammer, Rock thrownhammer, Granite hammer, Fishing explosive, Slayer bell, Crystal chime, Elemental shield, Mind shield, Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield, Rope). A name the saved data does not have stops the cutter, as it does today.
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

**Tests to write first**
- `fixtures: the twelve golden pages and their bucket rows are those of stage 2a` — the titles of `pages/` and the page names of `bucket-rows.json` are exactly `GOLDEN`.
- `fixtures: the folder stays under 3 MB` — kept. Measure the folder after the cut and write the figure into the README; if it is above 3,000,000 bytes, raise the pin to 3,500,000 and say so in the report with the size of each file.
- `fixtures: every name of setup-extra-names.json has an equipment row or an item row`.
- `slayer fixtures: five gear pages, each with as many bucket rows as tables` — `Slayer training` 5, `Slayer task/Kurasks` 3, `Basilisk Knight/Strategies` 3, `Alchemical Hydra/Strategies` 2, `Grotesque Guardians/Strategies` 2; each page aligns (`alignTables().ok`).
- `slayer fixtures: the task list has 85 titles, all under "Slayer task/"`.
- `slayer fixtures: the eight task pages have their text, and seven of them the Slayer infobox` — `Slayer task/Dragons` has none.
- `slayer fixtures: 118 categories, none of them "No", "None" or "Bosses" with a marker` — and `Blue Dragons`, `Kalphite`, `Flesh Crawlers`, `Metal Dragons` are among them.
- `slayer fixtures: 152 names of RuneLite and 131 of the exporter` — the exporter list holds `Boss` and `Undead Druids`; RuneLite's holds `The Abyssal Sire`.
- `slayer fixtures: the monster rows of the fourteen categories are there, with attributes for the calculator's monsters` — every row of the category Blue Dragons has the attribute `dragon`.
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
4. (2a D8) `parseBossPage()` drops a combat-level line only when its footnote is the one that waives it: the note named `ignore-combat`, or one whose text holds "can be ignored". A combat level with any other footnote, or with none, is a requirement `{ t: 'combat', level }`. On the fixture page six lines are dropped and the Alchemical Hydra keeps "Combat level 75".
5. (2a R20) `accountSetManual` takes `{ accountId, patch }` and `setupChoose` takes `{ accountId, activityId, variantId }`. A call whose `accountId` is not the active account changes nothing and answers `null` (`accountSetManual`) or `false`; a missing or malformed id is a `TypeError` naming the channel. The preload packs `account.setManual(patch, accountId)` and `setup.choose(activityId, variantId, accountId)`.
6. The Bosses view sends the `accountId` of the `SetupView` it drew with `setup-variant` and `setup-unusable`. The Settings view sends the id of the account its `load()` got with `clear-unusable`.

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
1. (§7.1, D12) Rows 9 to 14 as section 5.2 lists them, each with `withAliases: false`, a `rule` sentence in the form of rows 1 to 8 ("A dragon hunter weapon only gives its bonus against dragons."), `effect: null`, `validated: false`, `evidence: []` and the item pages as `source`. Rows 1 to 7 get `validated: true`, row 8 `validated: false`. The item names are `equipment.json` names; the validator already refuses one that is none.
2. `buildConditionIndex()` carries `validated` on every entry of `rowsOf()`; a row without the field reads as `false`.
3. (§7.4, D11) `targetAttribute`: the wiki's listing answers `met` only on a variant whose `source` is not `wikiGeneric`. On a generic variant, and for a fill, the monsters of the activity decide as before: every row has it → `met`; none has it → `unmet`; some have it, a row's attributes are not known, or the activity names no monster → `unknown`.
4. (§8.5, D12) `fillCandidates()`: an item with a row whose condition is `targetAttribute` is a candidate only when the answer is `met`, as an `onTask` row already asks. Every other condition keeps the rule "not `unmet`".
5. Where the weapon slot is filled or stays empty (step 5 of §8.3), every held weapon that rule 4 alone kept out is added to `skipped`, behind the listed weapons that were passed over and while fewer than three entries stand there: with the row's `rule` as `SKIP_RULE` (and the row's first source as `sourceUrl`) when the row is validated, and not at all when it is not.
6. (§8.8) `effectsOf()` reads `effect.any` for every combat class, and gives an `EFFECT` only for a validated row. Rows 1 and 2 are validated and behave as before.
7. A wiki-listed item on a generic variant whose attribute is `unmet` is passed over like any item with a failed condition of the table: `SKIP_RULE` when the row is validated, in silence when not (the decision table of 2a task 11 stands).
8. `validateItemConditions()` as in 5.2. `validate-curated.mjs` hands it `loadSaved().itemPages`; with `null` it prints "condition rows 8 to 14: not validated, the item pages are not saved" and that is no problem.
9. `fetch-3a.mjs --saved <dir> --yes` makes the two requests of Q1 with the User-Agent of rule 3 of section 1, one after the other, through `fetchPages()` and `bucketAll()`, writes `stage-3a/data/bane_0.json` and `stage-3a/data/mon_attr.json`, and prints per request the form, the number of titles or rows and the bytes. Without `--yes` it prints what it would ask and sends nothing. It never overwrites a file that exists. **It is run only after the user has said yes to Q1.**
10. With the pages saved: for every row whose item pages state the rule, write the quotes into `evidence`, the effect the page states into `effect.any` in the wording of rows 1 and 2 ("Against dragons this gives … accuracy and damage."), and set `validated: true`. A row whose page does not state it stays `false` and is named in the report. A figure that is not on the page is not written.

**Tests to write first**
- `item conditions: rows 9 to 14 name weapons of the equipment data, each with one attribute` — the validator reports nothing for the shipped table against the fixture equipment.
- `item conditions: no row is validated without evidence its page holds` — `validateItemConditions` with made-up pages: a validated row whose quote is on the page passes; a quote that is not there is reported; an item of the row without evidence is reported; a row marked `false` that every page proves is reported; with `pages: null` nothing of this is checked.
- `conditions: on a generic variant the wiki's listing does not answer for the monsters` — `Slayer training`, "Magic (Barrage)", the alternative "Dragon hunter wand", `wikiListed: true`: `unmet` for an activity whose monster rows are the fixture's Kalphite rows with attributes set by hand to `['kalphite']`, `met` for the Blue Dragons rows, `unknown` for an activity without monsters. On Vorkath's own table the Dragon hunter crossbow of row 1 is `met` as before.
- `fillCandidates: a weapon with an attribute row is a candidate only where every monster has the attribute` — late bank; Dragon hunter lance: no for monsters without attributes of that kind, no for an activity without monsters, yes for the Blue Dragons rows.
- `select: a dragonbane weapon does not fill the weapon slot where no monster is a dragon` — a synthetic table of which no listed weapon is in the bank; bank: Dragon hunter lance and Ghrazi rapier; monsters with attributes `[]`. The weapon is the Ghrazi rapier with `FILL_STAT`. With the row validated (a doctored table) `skipped` holds the lance with `SKIP_RULE` and the row's sentence; with the shipped row it holds no entry for it.
- `select: it fills the slot where every monster is a dragon` — the same table with the Blue Dragons rows: the lance, `basis: 'wikiOrder'`, `other: 'Ghrazi rapier'`; the count of lists is pinned from `weapon-lists.json` with its working (20 on the whole saved data).
- `select: a validated row gives its effect sentence where the attribute is met, and none where it is not validated` — doctored row with `effect.any`.
- `invariants: no weapon with an attribute row is worn as a fill unless every monster of the activity has the attribute` — every golden page, every bank.
- `fetch-3a: sends nothing without --yes`; `fetch-3a: sends two requests, one after the other, under the dev User-Agent`; `fetch-3a: the first asks for the 28 titles of the plan with content`; `fetch-3a: writes both answers and refuses to overwrite one` — with a fake `fetch` and a temp folder.

**Acceptance**
```
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems; names the rows that are not validated
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank late     → OK
```
The report lists every weapon fill that changed, per bank (with the late bank Lunar Chests no longer wears the Dragon hunter lance), every request that was made, and Q1 with what was built without it.

**Commit.** `feat: pass a weapon over in fills where the monsters lack what it is strong against`

---

### Task 4 — Task names

**Files**
- Create: `src/shared/data/slayer-task-aliases.json`, `src/shared/slayer/taskName.js`, `scripts/data/validate-slayer.mjs`
- Modify: `src/shared/data/index.js`, `src/shared/data/validate.js`, `src/shared/data/boss-keys.json`, `src/shared/bosses/onTask.js`, `src/main/engines.js` (the task lookups and their one use)
- Test: `test/shared/slayer/taskName.test.js` (new), `test/shared/data/slayerTables.test.js` (new), `test/shared/data/bossKeys.test.js`, `test/shared/bosses/onTask.test.js`, `test/main/engines.test.js`, `test/scripts/validateSlayer.test.js` (new)

**Interfaces**
- Consumes: `boss-keys.json` (`slayerTaskName`), the categories of the `monsters` dataset.
- Produces: 5.2 (`slayer-task-aliases.json`, `validateSlayerAliases`), 5.4 without `change.js`.

**Behaviour**
1. (§11.2) `slayer-task-aliases.json`: the 15 category rows and the 8 page rows of §11.2, each with its source page. Basis `spelling` for the first five, `monsterCategory` for the ten sub-task names.
2. (§11.2 step 1, §11.7) `tidyTaskName`, `taskKey`, `currentTask` as in 5.4. A task with `amount` 0 is no task: the RuneLite config keeps the name of a finished task until the next one.
3. (§11.2 steps 2 to 5) `resolveTask` as in 5.4. The boss-task keys come from the table: `taskKey(slayerTaskName)` and `taskKey(name)` of every row. A boss name that is in neither is `unknown` with that name: the app has no row for it, and it is not a category.
4. (D20) `bossKeys` of a boss task: the row whose `name` has the task's key first, then the other rows that carry the name, in table order.
5. (2a 11.1) `boss-keys.json`: Spindel gets `slayerTaskName: 'Venenatis'`; its own strategy page says "If on a Venenatis or spider Slayer task". Artio and Calvar'ion get "Callisto" and "Vet'ion" only when the pages `Artio` and `Calvar'ion` of `loadSaved().itemPages` say that the task counts for them (Q1); without those pages they stay `null` and the report says so. `validateBossKeys` accepts a boss-task name on more than one row and still asks that each of the 36 names stands on a row.
6. (§11.4) `bossOnTask(entry, slayerValue, lookups)` as in 5.4. The engines build the lookups with the dataset-only build and pass them: a Kalphites task counts for the Kalphite Queen, a Brutal black dragons task for the King Black Dragon, a Venenatis task for Spindel. Without monster data the lookups hold the boss tasks alone.
7. `validate-slayer.mjs --saved <dir>` (first half; task 7 adds the second): `validateSlayerAliases` with the whole saved data and both name lists, `complete: true`. It prints one line per name that needs a row and how it resolves, the counts "152 RuneLite names: 36 boss tasks, 111 categories, 5 aliases" and "131 exporter names: 3 boss tasks, 1 Boss, 112 categories, 15 aliases", and exits with 1 on a problem. If a count differs, the task stops and reports.

**Tests to write first**
- `taskKey: trims, lowers, closes up spaces and drops a leading "the"`; `tidyTaskName: caps a name at 80 characters`.
- `currentTask: no section; no task; a task; a task with amount 0 is none; the exporter's boss task; a boss task without its boss` — the last has `bossUnnamed: true` and `name: 'Boss'`.
- `resolveTask: "Boss" with the boss in bossName is that boss` — `{ task: 'Boss', bossName: 'Vorkath' }` → `{ kind: 'boss', bossKeys: ['vorkath'] }`.
- `resolveTask: RuneLite names the boss as the task` — `{ task: 'Vorkath' }` → the same.
- `resolveTask: "The Abyssal Sire" and "Abyssal Sire" are one boss`.
- `resolveTask: "Boss" without a boss name is bossUnnamed, not an unknown name`.
- `resolveTask: a boss the table does not have is unknown, with the boss's name` — `{ task: 'Boss', bossName: 'Some New Boss' }`.
- `resolveTask: a category matches without regard to case` — "Blue dragons" → "Blue Dragons".
- `resolveTask: the five spellings and the ten sub-task names go through the alias table` — "Kalphites" → Kalphite, "Fleshcrawlers" → Flesh Crawlers, "Rune dragons" → Metal Dragons, "Sand crabs" → Crabs.
- `resolveTask: a name nothing matches is unknown and keeps its spelling` — "Frost wyrms".
- `resolveTask: every name of RuneLite's list and of the exporter's list resolves` — with `categories.json` and the shipped tables: none is `unknown`; the exporter's "Boss" is `bossUnnamed`.
- `resolveTask: a Dagannoth Kings task names the three kings, a Venenatis task Venenatis before Spindel`.
- `resolveTask: without monster data a boss task still resolves and a category name is unknown`.
- `slayer aliases: the shipped table is sound`; `… a task that is a category already is reported`; `… a category the data does not have is reported`; `… a name that resolves to nothing is reported`.
- `boss-keys: Spindel carries the boss task of Venenatis, and each of the 36 names stands on a row`.
- `bossOnTask: a Kalphites task counts for a boss whose rows carry Kalphite`; `… a task that reaches the category through an alias counts`; `… a Venenatis task counts for Spindel and for Venenatis`; `… "Boss" without a boss is unknown for every boss`; `… without lookups it answers as in stage 2a`.
- `engines: the boss list judges a boss on task when the task reaches it through an alias` — a doctored alias row from "frost wyrms" to "Blue Dragons": the row of Vorkath is built with `onTask: true` (its gear line counts the Slayer helmet (i) with the mid bank).
- `validate-slayer: every task name of the two saved lists resolves` — the script's function over the fixtures.

**Acceptance**
```
node scripts/data/validate-slayer.mjs --saved E:\Koding\gearscape-saved-2a   → the two count lines above, 0 problems
node scripts/data/build-boss-keys.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems
```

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

**Commit.** `feat: download the wiki's Slayer task pages`

---

### Task 6 — The Slayer catalogue: tiers, activities, choices

**Files**
- Create: `src/shared/slayer/catalogue.js`
- Modify: `src/shared/setup/activity.js`, `src/shared/bosses/catalogue.js`, `src/shared/bosses/monsters.js` (`sharedAttribute`), `scripts/data/validate-slayer.mjs` (the tier listing), `test/shared/setup/data.js`
- Amendment: §4 (`Activity`), §11.3 (the choice between activities, D2 to D5), §17.3
- Test: `test/shared/slayer/catalogue.test.js` (new), `test/shared/setup/activity.test.js`, `test/shared/bosses/catalogue.test.js`, `test/shared/bosses/monsters.test.js`

**Interfaces**
- Consumes: `parsePage`, `buildActivity`, `BossEntry` (2a 5.12), the alias table (task 4), the value of `slayer-tasks` (task 5).
- Produces: 5.6; `sharedAttribute(rows)` of `bosses/monsters.js` → `'undead'|'demon'|'dragon'|'kalphite'|'leafy'|null`.

**Behaviour**
1. (§4) `buildActivity()` copies `spec.categories` into `Activity.categories` (`[]` without one), accepts the kinds `slayerTask` and `monster` and the page role `taskPage`. `buildCatalogue()` gives a boss activity `categories` (the entry's) and `slayer: { category: null, taskNames: [slayerTaskName], tier: null }` when the row has a boss-task name.
2. (§11.2 last paragraph) The task page of a category: among the titles under `Slayer task/` (those of the `slayer-tasks` dataset and those of the gear tables), the one whose `{{Infobox Slayer}}` `name` equals the category, or whose page key (the title after the slash) equals it, both without regard to case, or that a page row of the alias table names. A page without the infobox is ignored (`Slayer task/Dragons`, `Slayer task/Giants`). A page whose text is not at hand is joined by its key or its alias row alone.
3. (§11.3, D4) Tier: T1 when the task page has at least one variant of kind `table`; else T2 when rule 5 finds a choice; else T3. T4 is not a category.
4. (§11.3) The activity, as 5.6 writes it. In T2 and T3 the task page is one of the activity's pages only when it holds an example loadout or an inventory; its example loadouts are then variants of kind `example` and its loose inventories `extras`, shown by the panel as on any page.
5. (§11.3, D3, D5) `specials`: first the bosses of the boss catalogue that have an activity and whose `categories` hold the category, in table order; then the gear-table pages `<monster page>/Strategies` of the category's monster pages, in the order of the gear tables, that no row of the boss table names as `strategyPage` or among `morePages` and that have at least one variant; then the gear-table page `<category>/Strategies`, compared without regard to case, when neither found it.
6. A monster activity as 5.6 writes it. `activity(id)` answers for the id of an entry's own activity and for the id of a special of any entry; a `boss:` id is none of its business.
7. (§11.3) `monsterPages`: one line per monster page of the category, in the order of the data, with the attributes every row of the page carries (`null` when a row's attributes are not known, `[]` when they are known and it has none). `sharedAttribute(rows)`: the first of `undead`, `demon`, `dragon`, `kalphite`, `leafy` that every row carries; `null` when a row lacks it, when any row's attributes are `null`, and for no rows.
8. (§11.7, D1) `unknown()`: the entry of T4. `problems` names a category whose lower-case form is "unknown".
9. An entry is built when it is first asked for and kept; building all 118 on the saved data takes a noticeable part of a second, building one does not. Nothing here throws for a missing dataset: without gear tables, equipment data or (T2 to T4) the general page the entry has `activity: null`.
10. `validate-slayer.mjs` prints the tier of every category of the saved data and the three totals, and the list of Q3. Expected: T1 16, T2 34; if a total differs the task stops and reports.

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
node scripts/data/validate-slayer.mjs --saved E:\Koding\gearscape-saved-2a   → the tier totals "T1 16, T2 34", the four categories of Q3, 0 problems
```
The report repeats Q3.

**Commit.** `feat: build a Slayer activity for every wiki category`

---

### Task 7 — The table of required and protective items

**Files**
- Create: `src/shared/data/slayer-required-items.json`
- Modify: `src/shared/data/index.js`, `src/shared/data/validate.js`, `scripts/data/validate-slayer.mjs`
- Amendment: §11.5 (the rows as split below, the column "checked")
- Test: `test/shared/data/slayerTables.test.js`, `test/scripts/validateSlayer.test.js`

**Interfaces**
- Consumes: the saved page `Slayer equipment` and the saved leads (task 1); `wikiTables()` (2a 5.12).
- Produces: 5.2 (`slayer-required-items.json`, `validateSlayerRequired`).

**Behaviour**
1. (§11.5) Thirty rows. The table of §11.5 is the source; where one of its lines holds two things, it becomes two rows:

   | id | Categories (monsters) | Way | Strength | Notes |
   | --- | --- | --- | --- | --- |
   | 1 | Banshees | head: Slayer helmet (i), Slayer helmet, Earmuffs | required | |
   | 2 | Aberrant Spectres | head: …, Nose peg | required | |
   | 3 | Dust Devils | head: …, Facemask | required | |
   | 4 | Smoke Devils | head: …, Facemask | required | |
   | 5 | Wall Beasts | head: …, Spiny helmet | required | |
   | 6 | Sourhogs | head: Reinforced goggles; the two helmets with `when` quest A Porcine of Interest completed | required | |
   | 7 | Basilisks | shield: Mirror shield, V's shield | required | |
   | 8 | Cockatrice | shield: Mirror shield, V's shield | strong | |
   | 9 | Cave Horrors | neck: Witchwood icon | recommended | the page accepts Protect from Melee |
   | 10 | Cave Horrors | inventory: text "A light source" | required | reminder |
   | 11 | Killerwatts | feet: Insulated boots | recommended | |
   | 12 | Fever Spiders | hands: Slayer gloves | required | |
   | 13 | Drakes, Hydras | feet: Boots of brimstone, Granite boots, Boots of stone | required | `exempt` diary Kourend & Kebos elite |
   | 14 | Wyrms | feet: the same | required | the same `exempt`; `place` Karuulm Slayer Dungeon |
   | 15 | Harpie Bug Swarms | shield: Bug lantern, version Lit | required | |
   | 16 | Lizardmen (Lizardman shaman) | set: shayzien5 | recommended | |
   | 17 | Gryphons | shield: Tortugan shield | strong | |
   | 18 | Turoth, Kurask | weapon by class. melee: Leaf-bladed battleaxe, sword, spear. ranged: categories Bow and Crossbow with ammo Amethyst broad bolts, Broad bolts, Broad arrows. magic: Slayer's staff (e), Toxic staff of the dead, Staff of the dead, Staff of light, Staff of balance, Slayer's staff | required | |
   | 19 | Vampyres (Vyrewatch, Vyrewatch Sentinel) | weapon: Blisterwood flail, Blisterwood sickle, Ivandis flail, Hallowed flail, Sunspear | required | |
   | 20 | Rockslugs | inventory: Bag of salt | required | `autoKill` rockslugs |
   | 21 | Lizards (Desert Lizard) | inventory: Ice cooler | required | `autoKill` desertLizards |
   | 22 | Mutated Zygomites | inventory: Fungicide spray | required | `autoKill` zygomites |
   | 23 | Gargoyles | inventory: Rock hammer, Granite hammer, Rock thrownhammer | required | `autoKill` gargoyles; `bossTasks` The Grotesque Guardians |
   | 24 | Mogres | inventory: Fishing explosive | required | |
   | 25 | Molanisks | inventory: Slayer bell | required | |
   | 26 | Warped Creatures | inventory: Crystal chime | required | |
   | 27 | Skeletal Wyverns, Fossil Island Wyverns, Frost Dragons | shield: Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Elemental shield, Mind shield | strong | |
   | 28 | Black, Blue, Red, Green, Metal and Lava Dragons | two ways. shield: Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield. inventory: class superAntifire, class antifire | recommended | D13 |
   | 29 | Cave Bugs, Cave Slimes | inventory: text "A light source" | required | reminder |
   | 30 | Cave Bugs, Cave Slimes | inventory: Rope | recommended | the saved leads of Cave bug and Lumbridge Swamp Caves say the rope is used once |

   In a head row the helmets stand first: the account is on the task when a Slayer row applies, and the helmet protects and carries the task bonus. Where §11.5 gives the items in another order, the order of this table is the one the app prefers and the table says so in its `source` note.
2. `against` is what the sentences name: the category as shown for most rows ("Banshees"), and for rows 13 and 14 "the heat of the Karuulm Slayer Dungeon", for row 28 "dragonfire".
3. Every row is read again on the saved data before it is written: the row of the `Slayer equipment` table that holds the item, else the saved lead of the monster's page. Where the page limits the claim (row 9, row 30), the strength follows the page. A row that neither source holds gets `checked: 'unverified'` and is listed in the report; it keeps the strength of §11.5 unless that is `required`, which becomes `strong`.
4. `validateSlayerRequired()` as in 5.2. Two rows may not lock the same slot for the same category.
5. (§11.5 last bullet, §3.4) `validate-slayer.mjs`, second half. The saved page `Slayer equipment` is trusted only when it has one wikitable with at least 35 rows whose Earmuffs row links Banshee; otherwise the script stops with that as its one problem. It reads that table with `wikiTables()`: per table row the items its `plinkt` and `plinkp` templates name and the pages its last cell links. A curated row is checked as a whole, in this order: `slayerEquipment` when an item of one of its entries is a table row whose last cell links a monster page of the row or its category (case, spaces and a final "s" ignored: "Rock slug" is Rockslug, "Mutated Zygomite" is Mutated Zygomites); else `lead` when the saved lead of one of the row's monster pages holds the name of one of its items; else `unverified`. (§11.5 asks that the table row link the monster wherever the table holds the item. As written that cannot hold: the Facemask row links the Dust devil and not the Smoke devil, and the row of the helmets links no monster at all.) The script prints one line per row with what it found and the page it found it on, lists the unverified rows under "needs a person", and exits with 1 when a row's `checked` differs from what it finds.

**Tests to write first**
- `required items: the shipped table is sound against the fixture data` — `validateSlayerRequired` reports nothing.
- `required items: thirty rows; every category is a category of the data` — against `categories.json`.
- `required items: an entry that is no item is reported`; `… a worn entry in the wrong slot is reported` (Mirror shield in a head way); `… two rows that lock one slot for one category are reported`; `… a strength, an autoKill key and a checked value outside the lists are reported`; `… a row with three ways is reported`.
- `validate-slayer: the Earmuffs row is checked on Slayer equipment, which links Banshee` — over `slayer-equipment.json`.
- `validate-slayer: "Rock slug" in the table is the monster Rockslug, "Mutated Zygomite" the category Mutated Zygomites`.
- `validate-slayer: a row marked as checked on Slayer equipment, whose item the table lists for another monster, is refused` — a doctored row: Earmuffs for Trolls.
- `validate-slayer: a row whose item the table lists for another monster is checked on the lead of its own` — row 4: the Facemask row of the table links the Dust devil; the lead of Smoke devil names the facemask.
- `validate-slayer: a row neither source holds must be marked unverified`.
- `validate-slayer: a page Slayer equipment with fewer than 35 table rows, or whose Earmuffs row does not link Banshee, is not trusted`.

**Acceptance**
```
node scripts/data/validate-slayer.mjs --saved E:\Koding\gearscape-saved-2a   → one line per row, 0 problems; the unverified rows listed
```
The report lists the unverified rows and every strength that differs from §11.5, with the sentence of the page.

**Commit.** `data: add the table of required and protective Slayer items`

---

### Task 8 — Required items in the selection

**Files**
- Create: `src/shared/setup/required.js`
- Modify: `src/shared/setup/reasons.js`, `src/shared/setup/context.js`, `src/shared/setup/select.js`, `src/shared/setup/buildSetup.js`, `src/shared/bosses/readiness.js`, `src/main/engines.js` (the required index in the context)
- Amendment: §8.3 step 3, §9.1 (`REQUIRED`), §9.5 (`MISSING_REQUIRED`, `REQUIRED_NOTE`), §11.5 "How the rows are used"
- Test: `test/shared/setup/required.test.js` (new), `test/shared/setup/reasons.test.js`, `test/shared/setup/select.test.js`, `test/shared/setup/buildSetup.test.js`, `test/shared/setup/invariants.test.js`, `test/shared/bosses/readiness.test.js`, `test/main/engines.test.js`

**Interfaces**
- Consumes: the table of task 7, `Activity.categories` and `Activity.slayer.taskNames` (task 6), `ConditionIndex.sets`.
- Produces: 5.7 down to and including `Selection`; `REQUIRED_NOTE` and the ending of `MISSING_REQUIRED` (5.3), both with the optional parameter `all: true`, which words "one of {anyOf}" as "all of {anyOf}" and the last sentence of `MISSING_REQUIRED` as "Not all of them were found in your synced bank." (the set row).

**Behaviour**
1. `buildRequiredIndex()` and `requiredFor()` as in 5.7. `evaluateReq()` answers `exempt` and `when`; `exempt` removes the row only for `met` (D17), `when` admits its entry only for `met`.
2. (§8.3 step 3) **A worn row with something found locks its slot.** The slot's wiki list is walked in its order over every part of its cells; the first alternative that is an item of the row and that `judge()` accepts is worn, with its row and tier. Where the list holds none, the first found entry of the row is worn (whole, not marked), with `wikiRow: null`. The primary reason is `REQUIRED { against, strength }`; the details and warnings of any pick follow. One condition does not keep an item of the row out: the task condition of rows 1 and 2 of the condition table. A Slayer helmet protects on and off task, so a row that names it may lock it in for an account that is off task; it then carries no `EFFECT`, and invariant 7 of §18.3 reads "… is picked only when `onTask` is true or a required row locks it in".
3. **Nothing found:** `MISSING_REQUIRED` goes into `Selection.blockers`, with `unless` (from `describeReq`) when the row has an exemption that is not met, and the slot is left to the normal walk.
4. **The shield is settled before the weapon.** With the shield locked, a two-handed weapon of the weapon lists is passed over with `SKIP_TWO_HANDED { item, shield, against }` and no two-handed weapon is a fill candidate. A row with two ways locks the shield only when its inventory way has nothing found (D13).
5. **The set row.** Complete: the five slots are locked with the set's pieces, each with `REQUIRED`, and the set counts as worn for every condition that asks for it. Not complete: `MISSING_REQUIRED` with `all: true` and the names of the pieces.
6. **A weapon row** restricts step 4 to the row's items for the combat class of the variant (`labelClass()` where the class is mixed or null; no restriction where that names none): an alternative that is none of them is passed over without a sentence, a fill takes the first found entry of the row and is `REQUIRED`. For `ranged` a weapon counts only when it is of the row's categories and ammunition of the row, of the kind it takes, is found: the first such weapon of the lists is worn with its wiki reason, else the best such found weapon by `fillWeapon()` (`FILL_STAT`); a listed weapon that does not count is passed over without a sentence. The ammunition slot is then locked to the row's ammunition of that kind (`REQUIRED`, with `AMMO_TIER_UNVERIFIED` as for any ammunition the wiki's row does not pair with the weapon). Where no weapon counts: one `MISSING_REQUIRED` that names the row's ammunition, and both slots are left to the normal walk.
7. **Conditional rows** (D16) lock nothing and block nothing: one `REQUIRED_NOTE` with `conditional: true` each, in `Selection.notes`. `against` is then the monster ("Lizardman shaman") or the row's `against` with its place ("Wyrms in the Karuulm Slayer Dungeon").
8. **Recommended mode** picks nothing: `buildSetup()` reads `requiredFor()` itself. A plain row with something found gives `REQUIRED_NOTE` with `conditional: false` among the notes; with nothing found the same `MISSING_REQUIRED` as bank mode among the blockers.
9. **An unknown bank** finds nothing and misses nothing: no blocker besides `BANK_UNKNOWN`; the plain rows are `REQUIRED_NOTE`s in both modes.
10. `summariseVariants()` carries `missingRequired`: the `MISSING_REQUIRED` reasons of the variant, those of the inventory rows of task 9 added there. `buildReadiness()` puts those of the variant it judges gear by among the cautions, after `GEAR_GAP` (§13.3); the state of a boss is then `caution`, never `locked`, through them.
11. `checkSetup` gains, for bank mode with a known bank: **12** every plain worn row of `requiredFor()` has either its slot filled by an item of the row with the reason `REQUIRED`, or a `MISSING_REQUIRED` with its `against` among the blockers, never both and never neither; **13** a `REQUIRED` reason stands only on a slot a row locks, or on a weapon or ammunition a weapon row asks for; **14** with a shield locked by a row the weapon is not two-handed.
12. The engines build the required index with the dataset-only build and put it into the context. A table that is missing reads as a table without rows.

**Tests to write first** (`slayerSetup.test.js` holds the setups of whole tasks; activities come from the catalogue of task 6)
- `reasons: REQUIRED_NOTE has four sentences, and "all of" for a set`; `reasons: MISSING_REQUIRED ends with the exemption when one is given`.
- `requiredFor: the Banshees row applies to a Banshees task and to no other`; `… the Gargoyles row applies to the Grotesque Guardians through their category and their boss task`; `… the Hydras row applies to the Alchemical Hydra`; `… a row is gone for an account with the elite Kourend & Kebos diary, and stays when the diaries are not synced`.
- `requiredFor: the Desert Lizard row is conditional until that monster is picked` — a Lizards task: its entry of `inventory` has `conditional: true` and `missing` is empty; with `call.monster: 'Desert Lizard'` it is plain. A picked monster that is no page of the category counts as none.
- `requiredFor: the Wyrms row is conditional unless the location names the Karuulm Slayer Dungeon`.
- `requiredFor: with an unknown bank nothing is found and nothing is missing`.
- `slayer setup: on a Banshees task the mid bank wears the Slayer helmet (i) of row 1, as required` — general "Melee": head pick Slayer helmet (i), `wikiRow: 1`, reason `REQUIRED` "Required against Banshees."; no blocker.
- `slayer setup: on a Banshees task the early bank wears its Earmuffs` — the wiki's head list holds neither helmet of that bank: pick Earmuffs, `wikiRow: null`, `REQUIRED`.
- `slayer setup: on a Banshees task the edge bank has a blocker and still a head` — it holds a Black mask (i) and none of the row: `MISSING_REQUIRED` "Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs. None was found in your synced bank." among the blockers, and the head slot holds the Black mask (i) of the wiki's row 2.
- `slayer setup: on a Trolls task nothing is required and the mid bank wears the Slayer helmet (i) as the wiki's first choice` — `WIKI_TOP`, with the `EFFECT` line.
- `slayer setup: off task a Slayer helmet still protects` — the Banshees activity for an account on another task, mid bank: the head is the Slayer helmet (i) with `REQUIRED` and without the `EFFECT` line; on the Trolls activity for the same account the helmet is passed over with `SKIP_NOT_ON_TASK`.
- `slayer setup: a Basilisks task locks the Mirror shield and passes over two-handed weapons` — mid bank on the general "Ranged" table, whose two listed weapons that bank holds are both two-handed: shield Mirror shield `REQUIRED`; `skipped` holds the Toxic blowpipe with `SKIP_TWO_HANDED` "Toxic blowpipe: two-handed, and Mirror shield is needed against Basilisks."; the weapon is the Rune crossbow, a fill. Without the row (a Trolls task on the same table) the weapon is the Toxic blowpipe and the shield slot is empty.
- `slayer setup: a Hydras task wears the Boots of stone of the mid bank; with the elite diary nothing is locked`.
- `slayer setup: a Hydras task without the boots says that they are not needed with the elite diary` — early bank, no diaries section.
- `slayer setup: a Turoth task with the general melee table wears a leaf-bladed weapon or reports that none was found` — a bank with a Leaf-bladed sword: weapon that sword, `REQUIRED`; the mid bank: `MISSING_REQUIRED`, and the weapon is the Abyssal whip of the wiki's row 3.
- `slayer setup: a Turoth task with the general ranged table wears a weapon it has broad ammunition for` — mid bank: the Toxic blowpipe of row 2 is no bow or crossbow and the Magic shortbow (i) of row 3 has no broad arrows in that bank, so the weapon is the Rune crossbow as a fill and the ammunition Broad bolts with `REQUIRED`. A bank without any broad ammunition: one `MISSING_REQUIRED` naming Amethyst broad bolts, Broad bolts and Broad arrows, and the slots are filled as on any task.
- `slayer setup: Kurask's own melee table keeps its wiki reasons` — a Leaf-bladed battleaxe of row 1 is `WIKI_TOP`.
- `slayer setup: a Lizardmen task names the Shayzien set only as "if you fight"` — `REQUIRED_NOTE`, conditional, `all: true`; with the monster picked and the set complete the five slots are `REQUIRED`.
- `slayer setup: a dragon task with an antifire potion leaves the shield to the wiki's list; with a shield and no potion the shield is locked` (D13).
- `buildSetup: Recommended names what is needed where bank mode would lock a slot` — Banshees, early bank: the note `REQUIRED_NOTE` "Needed against Banshees: one of Slayer helmet (i), Slayer helmet, Earmuffs."; with the edge bank the blocker instead.
- `buildSetup: with an unknown bank nothing is called missing`.
- `boss setup: the Alchemical Hydra locks the feet` — `Alchemical Hydra/Strategies`, mid bank, on task: feet Boots of stone `REQUIRED`; early bank: the blocker.
- `summariseVariants and buildSetup agree on what is missing` — every fixture activity, every bank.
- `readiness: a missing required item is a caution, not a lock` — the Alchemical Hydra with the early bank.
- `invariants: rules 12 to 14 hold for every fixture activity, every variant and every bank`; `checkSetup: a required slot filled by another item is reported`; `… a REQUIRED reason on a slot no row locks is reported`.
- `engines: the boss list names a missing required item among the cautions of its boss`.

**Acceptance.** The checks, and the four dry runs. The report lists the bosses whose row gained a `MISSING_REQUIRED`, per bank.

**Commit.** `feat: lock required items into a setup and report the missing ones`

---

### Task 9 — What to bring, and what the task says about the setup

**Files**
- Modify: `src/shared/setup/reasons.js`, `src/shared/setup/inventory.js`, `src/shared/setup/coverage.js`, `src/shared/setup/buildSetup.js`
- Amendment: §9.6 (`INV_CLASS_FOUND`, `INV_CLASS_NONE`), §10.3 "Required items" (D14), §10.5 (D15), §11.6, §16.6
- Test: `test/shared/setup/reasons.test.js`, `test/shared/setup/inventory.test.js`, `test/shared/setup/coverage.test.js`, `test/shared/setup/buildSetup.test.js`, `test/shared/setup/slayerSetup.test.js`, `test/shared/setup/invariants.test.js`

**Interfaces**
- Consumes: `requiredFor()` (task 8), `sharedAttribute()` (task 6), the class index (2a 5.10).
- Produces: the rest of 5.7.

**Behaviour**
1. (§10.3, D14, D27) `requiredLines()` as in 5.7. `buildSetup()` puts them into `SetupResult.required` in both modes. An inventory row with real items of which none is found also gives `MISSING_REQUIRED` among the blockers (and in `VariantSummary.missingRequired`); a row of reminders never does. A conditional row is a line with `conditional: true` and gives no blocker. A two-way row (D13) is one line: of its inventory way when that has something found or its worn way has nothing found, and no line when the shield was locked.
2. (§10.5, D15, D26) `genericChecklist()` as in 5.7: food, a prayer restore, the boost of the class. `buildSetup()` sets `checklist` exactly when the variant has no inventory and `otherInventories()` would show none for it; else `null`. A dragonfire line is no part of it: row 28 asks for that where the wiki says it is needed. A line of that row that shows a member of `antifire` because no member of `superAntifire` was found carries `INV_NEEDS_SHIELD`.
3. (§11.3, §8.8) The notes of 5.7, first in the list: `VARIANT_GENERIC { task: activity.title }` on a generic variant of an activity that is not `slayer:unknown`; `SLAYER_UNKNOWN_TASK { name: call.task.unknownName }` on `slayer:unknown` when the call carries the name; `WILDERNESS_TASK { master }` when `call.wilderness` is true; `TASK_ATTRIBUTE { attr }` for an activity of kind `slayerTask` whose rows `sharedAttribute()` answers for; then the `REQUIRED_NOTE`s. Elemental weakness is never stated.
4. (§11.6, §11.3) `summariseVariants()` sets three flags from the labels (tab label and style, whole words, case ignored): `avoid` for a generic variant that names "wilderness" while `call.wilderness` is not true; `forced` for the same variant when it is true; `preferred` for any variant that names "wilderness" when it is true, and for any variant whose label holds a word of five or more letters of `call.task.location`.
5. `orderVariants()` (5.7): a `forced` table is the first of all tables; an `avoid` table comes after every table that is not, where `special` stands; a `preferred` table is moved to the front when it shares the footing of the first table (the same answers to partial, special, avoid, unmet and "a listed weapon was found") and its coverage is at most `PREFER_WITHIN` below that table's.
6. (D19) `variantReasonOf()` gives `VARIANT_DEFAULT` only when the variant would also be first without `forced` and `preferred`; `VARIANT_USER` is unchanged.
7. On a Wilderness task `location: wilderness` is met (2a 5.9 reads `call.wilderness`); the Wilderness weapons of row 8 may then fill and come first among magic weapons, as §8.5 says, whether or not row 8 is validated: the row then only admits them.
8. `checkSetup` gains: **15** a required line's `have` is what the bank holds of its item and `status` is `owned` only then; a reminder has neither; **16** a result has a checklist only when it has no inventory, the checklist's heading is `INV_GENERIC`, every line that is annotated has `INV_CLASS_FOUND` with a member that is held or `INV_CLASS_NONE` with none held, and no checklist line has a status of the wiki grid.

**Tests to write first**
- `reasons: INV_CLASS_FOUND and INV_CLASS_NONE name the class by its noun` — "Shark is the best food found in your synced bank (200)." and "No prayer restore was found in your synced bank."
- `requiredLines: Rockslugs lists the Bag of salt with what the bank holds` — early bank: `have 60`, `status 'owned'`, `INV_REQUIRED` "Needed for Rockslugs."
- `requiredLines: with the auto-finish unlock the line says so and the item stays` — `autoKill.rockslugs: true` → the second reason `INV_AUTOFINISH`.
- `requiredLines: the unlocks of an account without the exporter are not known, and nothing is said of them` — `autoKill: null`.
- `requiredLines: a light source is a reminder: no count, no status, no blocker` — Cave Horrors.
- `requiredLines: the Ice cooler is "if you kill Desert Lizards" until that monster is picked` — conditional, no blocker; picked and not found: `MISSING_REQUIRED`.
- `requiredLines: the Grotesque Guardians list the rock hammer` — boss activity; mid bank `owned`; early bank the blocker "Needed against Gargoyles: one of Rock hammer, Granite hammer, Rock thrownhammer. None was found in your synced bank."
- `requiredLines: with an unknown bank the lines name the items and claim nothing`.
- `genericChecklist: food, a prayer restore and the boost of the class, each with the first found member` — mid bank, general "Melee": Shark 200, Super restore, Super combat potion.
- `genericChecklist: a class with nothing found says so` — early bank and a ranged table: `INV_CLASS_NONE` for the Ranged boost.
- `requiredLines: a task of the six dragon categories asks for dragonfire protection, as recommended` — Blue Dragons, mid bank: one line with Extended antifire, the reason `REQUIRED_NOTE` "Recommended against dragonfire: one of …" and the warning reason `INV_NEEDS_SHIELD`; late bank: Extended super antifire and no warning; a bank with an Anti-dragon shield and no potion: no line, the shield is locked (task 8).
- `genericChecklist: it never adds an antifire potion of its own` — a Drakes task and a Skeletal Wyverns task (rows made by hand, every row a dragon): three lines, none of a class of antifire.
- `genericChecklist: with an unknown bank it names the classes and nothing else`.
- `buildSetup: a general Slayer table has the checklist and no inventory; "Ranged (Wilderness Slayer)" has its wiki inventory and no checklist`.
- `buildSetup: a boss variant with a wiki inventory has no checklist; Zulrah, whose inventories stand below as examples, has none either`.
- `buildSetup: a general table says that the wiki has no gear table for the task` — Banshees: the first note is `VARIANT_GENERIC` "The wiki has no gear table for Banshees. This is the wiki's general Slayer setup."; Trolls has no such note.
- `buildSetup: an unknown task says that GearScape has no data for it, by its raw name` — `SLAYER_UNKNOWN_TASK`, and no `VARIANT_GENERIC`.
- `buildSetup: Blue Dragons says that every monster on the task is a dragon; Lizards says nothing about its monsters`.
- `buildSetup: the notes stand in the order of the contract`.
- `orderVariants: the general Wilderness table is never first off a Wilderness task` — with a bank that fills it best.
- `orderVariants: Krystilia's task opens on "Ranged (Wilderness Slayer)" and the setup says why` — `forced`; the notes hold `WILDERNESS_TASK` "Krystilia assigned this task, so it must be done in the Wilderness."; no `VARIANT_DEFAULT`.
- `orderVariants: a table named after the location leads when it is within a tenth of the best` — synthetic summaries: "Melee (Catacombs)" 0.50 against "Melee" 0.58 with the location "Catacombs of Kourend"; at 0.47 it does not lead.
- `slayer setup: on Krystilia's task a Wilderness sceptre may fill the weapon slot` — a bank with Accursed sceptre and no listed weapon, a magic table.
- `invariants: rules 15 and 16 hold for every fixture activity, every variant, every bank and both modes`.

**Acceptance.** The checks, and the four dry runs.

**Commit.** `feat: list what a task needs in the inventory and say what the task means for the setup`

---

### Task 10 — Engines, IPC and preload

**Files**
- Modify: `src/main/engines.js`, `src/main/ipc.js`, `src/preload.js`, `src/main/index.js` (only if the two new tables do not reach the engines through `tables` already)
- Amendment: §16.7
- Test: `test/main/engines.test.js`, `test/main/ipc.test.js`, `test/preload.test.js`

**Interfaces**
- Consumes: every shared module of tasks 4, 6, 8 and 9; the dataset of task 5.
- Produces: 5.8 without the event and the watcher.

**Behaviour**
1. **Dataset-only build.** `slayer-tasks` joins the list datasets, so its fetch time is part of the dataset-only key. The build holds the task lookups (task 4), the required index (task 8) and one `createSlayerCatalogue()` whose `pages` answers a gear-table title from the parsed gear pages and any other title from the task pages of `slayer-tasks`, parsed once. No Slayer entry is built here: the catalogue builds one when it is asked.
2. **Account cache (D9).** `accountDataKey()` reads of the Slayer section `{ task, bossName, master, location, autoKill }` and nothing else of it. The account build makes the setup context at once and nothing more. The rows of the boss list are a second build with the same key, started by `bosses()`; `setup()` of a boss makes that boss's task context and summaries on demand and keeps them, so that neither a Slayer setup nor one boss's setup builds the 71 rows. A boss whose catalogue entry or whose summaries throw rejects `setup()` with the line stage 2a uses.
3. (§11.2, §11.7, §16.7) **`slayer(accountId)`** as in 5.8, from `currentTask()` and `resolveTask()`:
   - a boss task: tier `boss`, `activityId` `boss:<the first key>`, `choices` one entry per boss key when there are several (the first with id `generic`), else `[]`;
   - a category: the entry of the catalogue; `choices` is `[]` without specials, else the task's own activity first (id `generic`, label "Wiki setup for this task" in T1, "Wiki's general Slayer setup" otherwise, kind `task`) and then the specials;
   - an unknown name: tier `T4`, `activityId` `slayer:unknown`, no choice, no monster; the name is logged once per session with `console.warn('Slayer task without data:', name)`;
   - `shown`: `manual.slayerVariant[<task key>]` when it is `'generic'` or the `activityId` of a choice; anything else stored there is ignored, not deleted.
   The view is put together on every call; nothing of it is cached but the catalogue entry.
4. (§11.3, §11.4, §11.6) **`setup()`** for the three kinds of activity (5.8). The call of a Slayer or monster activity: the task context of 5.8; `task` and `wilderness` from the account's current task when the activity is that task's own or one of its choices; `monster` when it is a page of the entry; `kcOf` as for a boss. A boss activity that is a choice of the current task gets `task` and `wilderness` too, on top of what stage 2a gives it. The variant is the one asked for, else `manual.variantChoice[activityId]`, else the default. Results are kept per activity, variant, mode, switch, monster and prices fetch time.
5. `chooseVariant()` accepts every kind of activity. `chooseSlayerSetup()` as in 5.8: it reads the account's task, refuses a choice that `slayer()` would not offer, and writes one key of `manual.slayerVariant`.
6. (§11.4) `bosses()`: every row carries `onTask`, the answer of `bossOnTask()` with the lookups.
7. `selfCheck(accountId, { scope = 'all' } = {})`: after the bosses, the current task: the task's own activity and every choice that is no boss, every variant, both modes, through `checkSetup`. `scope: 'task'` leaves the bosses out (the dry run of task 14 asks it once per task name).
8. Degraded starts: without `slayer-tasks` the view names it in `missing` and tiers fall back (D25); without `gear-tables` or `equipment` the task card is whole and `setup()` answers with `result: null`; without `monsters` a category task is T4 and a boss task still opens its boss. None of these throws.
9. IPC and preload as in 5.8. `slayerGet` answers `null` without an active account, `slayerChoose` `false`.
10. Everything the engines return is plain JSON.

**Tests to write first — `engines.test.js`** (the registry of the tests holds the fixture values, the five Slayer gear pages included, and the `slayer-tasks` value built from the fixtures)
- `accountDataKey: a new amount, new points and a new streak give the same key; a new task, boss, master, location or auto-kill flag another`.
- `engines: a kill rebuilds nothing` — the account stored again with a lower amount: `slayer()` reports the new amount; `setup()` answers with the same `result` object; spies on `summariseVariants`, `buildSetup` and `buildReadiness` count no further call.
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
- `engines: on a Kalphites task from the RuneLite config the general setup wears the Slayer helmet (i)` — the alias leads to Kalphite; the note `ON_TASK` names "Kalphite".
- `engines: a Slayer setup asked for while the account is on another task is built off task` — `slayer:trolls` for an account on Banshees: `context.onTask` is false and the Slayer helmet (i) is passed over with `SKIP_NOT_ON_TASK`, naming the task the account has.
- `engines: Krystilia's task opens on the Wilderness table; the same task without a master does not`.
- `engines: a picked monster counts only when it is a monster of the task` — Lizards with "Desert Lizard": the Ice cooler line is plain; with "Vorkath" it stays conditional.
- `engines: chooseVariant stores a variant of a Slayer activity and of a monster activity`.
- `engines: without slayer-tasks the view names it and Trolls is still T1`; `… without gear-tables the view has its task and the setup no result`; `… without monsters a category task has no data and a boss task opens its boss`.
- `engines: the boss list marks the boss of the current task`.
- `engines: selfCheck checks the setups of the current task, and with scope 'task' nothing else`.
- `engines: what slayer() returns survives structuredClone unchanged`.

**Tests to write first — IPC and preload**
- `ipc: the channel names` (18 channels) and `… exactly one handler per channel`.
- `ipc: slayer:get gives the view of the active account and null without one`.
- `ipc: slayer:choose refuses another account and a malformed choice, and answers false without an active account`.
- `ipc: setup:get takes the three kinds of activity id and refuses any other` — `boss:vorkath`, `slayer:blue dragons`, `slayer:unknown`, `monster:basilisk-knight` pass; `slayer:Blue Dragons`, `quest:x`, `slayer:` with 81 characters, `monster:a b` are a `TypeError`.
- `ipc: setup:get passes a monster on and refuses one that is no text or longer than 120 characters`.
- `preload: the shape of window.gearscape` — adds `slayer: ['choose', 'get']`.
- `preload: slayer.choose packs the choice and the account id`; `preload: setup.get packs a monster`.

**Acceptance.** The checks, the four dry runs (their time lines stay inside the budgets of stage 2a), and `npm run package` exits 0.

**Commit.** `feat: serve the current Slayer task and its setups`

---

### Task 11 — Noticing a new task: change detection and the five-second check

**Files**
- Create: `src/shared/slayer/change.js`, `src/main/slayerWatch.js`
- Modify: `src/shared/setup/reasons.js`, `src/main/sync/index.js`, `src/main/sync/exporter.js`, `src/main/ipc.js`, `src/preload.js`, `src/main/index.js`
- Amendment: §9.8 (`SLAYER_TASK_CHANGED`), §11.8 (D7, D8)
- Test: `test/shared/slayer/change.test.js` (new), `test/main/slayerWatch.test.js` (new), `test/shared/setup/reasons.test.js`, `test/main/sync/index.test.js`, `test/main/sync/exporter.test.js`, `test/main/ipc.test.js`, `test/preload.test.js`

**Interfaces**
- Consumes: `taskKey`, `tidyTaskName`, `currentTask` (task 4); `settings.slayerAutoOpen`.
- Produces: `change.js` and the watcher (5.4, 5.8), the event of 5.8, `SyncState.cycles` (5.1), the form of `SLAYER_TASK_CHANGED` (5.3).

**Behaviour**
1. (§11.8, D7) `taskMoment()` and `taskChange()` as in 5.4. The key is `taskKey` of the boss name when there is one, else of the task: the exporter's "Boss" with the boss "Vorkath" and RuneLite's "Vorkath" are one task. No dataset is read.
2. (§11.8, D8) `createSlayerWatch()` keeps one account id and its last known moment. `observe(account, syncState)`: nothing while `syncState.cycles` is 0 or `account` is null (null also forgets the baseline); for another account than the one held, the moment is the baseline and nothing is sent; else `taskChange()` decides, and a moment that is known replaces the one held. The payload is that of 5.8, built with `reason()`; `open` is true only for `new`, from the exporter, with `slayerAutoOpen` on.
3. (D8) `sync`: `current.cycles` rises by one in every cycle, before its first `sync-status`. `select()` and `addByRsn()` do not count.
4. (§11.8) `src/main/index.js` calls `watch.observe(store.get(activeId), sync.state())` after every `sync-status` and `account-changed` the sync sends and after every store change of the active account. The watcher sends through `sendToWindow`. It never raises, focuses or flashes the window.
5. (§11.8, §16.7) `EVENTS.slayerTaskChanged`; the preload's `on()` accepts the name because `eventChannel()` knows it.
6. (base §5.3, D10) A second interval of 5,000 ms. A tick returns at once unless the sync is started, no cycle and no tick is in flight, the last window detection found a RuneLite window and the exporter folder exists. Else it runs the exporter step, then `whoIsOnline()` and `resolveActive()`, and sends `sync-status` only when a snapshot was applied or the active account changed. `cycle()` waits for a tick in flight before its first step. `stop()` clears both timers.
7. `readExporterSnapshots(dir, { cache })`: `cache` is a `Map` the caller keeps, file name → `{ mtimeMs, size, parsed }`. A file whose size and modification time are those of its entry is not read; its parsed snapshot is used. A file that cannot be stat-ed, read or parsed has no entry afterwards. An entry whose file is gone is removed. It returns `{ snapshots, schemaError, read }`, `read` being the number of files read in this call. Without `cache` it reads every file, as before. The sync keeps one cache per run.

**Tests to write first**
- `taskMoment: no section is not known; a boss task without its boss is not known; no task is known and has no key`.
- `taskChange: none to a task is new; one task to another is new; a task to none is done`.
- `taskChange: the same task with a lower amount is nothing, with a higher amount it is new`.
- `taskChange: the exporter's and RuneLite's way of naming a boss task are one task`.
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
- `watch: a task without a known amount has the sentence without one`.
- `watch: the payload survives structuredClone, and a task name is at most 80 characters`.
- `sync: state().cycles counts the cycles whose local part is done, and a select does not count`.
- `sync: the exporter is checked every five seconds while a RuneLite window is open` — the two intervals are 20,000 and 5,000 ms; a tick reads the exporter folder and asks neither the config, the windows nor the hiscores.
- `sync: no five-second check without a RuneLite window, without the exporter folder, before start() and while a cycle is in flight`.
- `sync: a cycle that falls due during a check starts when the check has ended`.
- `sync: a check that applies a snapshot announces it; one that finds nothing new sends no sync-status`.
- `sync: stop() clears both timers`.
- `exporter: a file is read again only when its size or modification time changed` — temp folder: `read` is 1, then 0, then 1 after the file was rewritten.
- `exporter: a file that could not be parsed is tried again on the next call`; `exporter: a file that is gone is forgotten`; `exporter: without a cache every file is read`.
- `ipc: eventChannel knows slayer-task-changed`; `preload: on() accepts slayer-task-changed`.

**Acceptance.** The checks.

**Commit.** `feat: notice a new Slayer task within seconds and announce it`

---

### Task 12 — The Slayer view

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
   - a task: its name; "{amount} of {initialAmount} left" (a dash for a number that is not known, and "{amount} left" without the initial amount); the master and the location where they are known; the tier in the words of `TIER_LABELS`; points and streak; the unlocks as a plain list of their keys in words ("redDragons" reads "Red dragons"); the freshness chip of the section; the reason `SLAYER_LAG` when `task.canLag`. With `setupButton` it ends with a button "Open setup" that names the action `open-slayer`; that action is a global one of task 13, and until then no view asks for the button.
2. (§16.2, §16.5, §16.6) The panel: the four additions of 5.9. A required line shows the item (icon and name, or the reminder's text), "{have}" where it is known, a found or not-found mark only where `status` says so, and its reasons as lines; a conditional line is drawn under the sub-heading "Only for some monsters of this task". The checklist is a `<ul>` under its heading reason; a line shows the class in words, the item where one was found, and its reason.
3. (§11.8) `load()`: `slayer.get()`; for `state: 'task'` the setup of `task.shown` with `{ monster: state.monster }`. The view state belongs to an account and a task: when `accountId` or the task's name differs from what the state holds, `monster`, `expanded` and `inventoryTab` are dropped before anything is asked. A setup that cannot be loaded leaves the card on screen and says so (`setupFailed`), as the Bosses view does.
4. (§11.3, §11.8) `render()`, from top to bottom: the notice for missing wiki data; the task card; for a task with `choices`, a row of buttons "Setup for this task" with one button per choice, the one shown pressed; the note that the wiki has no gear table for the task is the panel's (`VARIANT_GENERIC`, `SLAYER_UNKNOWN_TASK`), and under the card stands the wiki link that goes with it, a button "Open {page} on the wiki": the page of the picked monster when one is picked, else the task's `wikiPage`, and no button for a task without one; the table "Monsters of this task" (page, combat level or its span, Slayer level, attributes; a dash for what is not known and "none" for a monster that is known to have no attribute) with, where the category has more than one monster page, a button "I am killing this one" per row and "Any monster" to undo it; the setup panel. The panel is given the `SetupView` with `taskSwitch: false`: in this view the account's own task decides, and there is nothing to switch.
5. Actions: `setup-mode`, `setup-toggle`, `setup-inventory` as in the Bosses view; `setup-variant` stores the variant of `task.shown` with the view's account id; `setup-unusable` with the account id; `slayer-choose` (`data-choice`) calls `slayer.choose` and reloads; `slayer-monster` (`data-monster`, empty for "Any monster") sets or clears `state.monster` and reloads.
6. `smoke()`: when the view shows a task with a setup: bank mode, the weapon row expanded, Recommended, bank mode again.
7. `VIEWS` gains the view behind `bosses`.

**Tests to write first**
- `taskCard: the four states read as the plan writes them`.
- `taskCard: a task shows what is left of the initial amount, master, location, tier, points and streak`.
- `taskCard: an amount that is not known is a dash, never 0`.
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

### Task 13 — Dashboard, banner and the setting

**Files**
- Create: `src/renderer/views/dashboard.js`, `src/renderer/styles/dashboard.css`
- Modify: `src/index.html`, `src/renderer/index.js`, `src/renderer/frame.js`, `src/renderer/views/index.js`, `src/renderer/views/bosses.js`, `src/renderer/views/settings.js`, `src/renderer/styles/app.css`
- Amendment: §16.8
- Test: `test/renderer/views/dashboard.test.js` (new), `test/renderer/frame.test.js`, `test/renderer/views/bosses.test.js`, `test/renderer/views/settings.test.js`, `test/renderer/views/index.test.js`, `test/renderer/views/samples.js`, `test/renderer/page.test.js`

**Interfaces**
- Consumes: the event of task 11, `taskCard` (task 12), `BossRow.onTask` (task 10).
- Produces: the rest of 5.9.

**Behaviour**
1. (D23) `navigate(id, patch)`: `patch`, when it is an object, is merged into the view's own state before the view loads. The handler context passes it on.
2. (§11.8) The Dashboard, from top to bottom and nothing else: the account header (name, mode, combat level, total level, a dash for what is not known); the task card with `setupButton: true`; "Ready bosses": every row of the boss list whose state is `ready`, in the order of the list, each with its name, its ladder tier, the sentence of its `stateReason` and a button that reads "Setup" or "Details" as in the Bosses view. Without an account: the empty state of the other views. With no ready boss: "No boss is ready yet." With a boss list that names missing wiki data: the notice of the Bosses view.
3. `open-ready-boss` (`data-boss`): `navigate('bosses', { open: key, expanded: undefined, inventoryTab: undefined })`. The Bosses view opens a boss its state names, as it does today.
4. (§11.8, §16.8, D24) The banner. `src/index.html` gains `<div id="banner"></div>` between the top bar and the content. `frame.js` gains two pure functions:
   - `bannerAfter(payload, { banner, viewId, accountId })` → `{ banner, open: boolean }`: a payload for another account than the one on screen changes nothing; `payload.open` gives `{ banner: null, open: true }`; on the Slayer view the banner is `null`; else the payload is the banner (a finished task replaces the banner of a new one, and the other way round);
   - `taskBanner(banner, now)`: the reasons of the payload as lines; for a new task a button "Open setup" (`open-slayer`); always a button "Dismiss" (`dismiss-banner`).
   `renderer/index.js` subscribes to `slayer-task-changed`, keeps the banner in its store, draws it with the frame, navigates to the Slayer view when `open` says so (a reload when that view is on screen), and removes the banner when the Slayer view is opened by any means and when `account-changed` names another account.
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

**Commit.** `feat: add the Dashboard, the task banner and the Slayer setting`

---

### Task 14 — Stage verification

**Files**
- Modify: `scripts/smoke-profile.mjs`, `src/main/smoke.js`, `scripts/dry-run.mjs`, this plan (sections 5 and 7 as built, section 8), the amendment (§20.1 "Slayer": the figures of this stage; §20.2: what Q1 settled)
- Test: `test/scripts/smokeProfile.test.js`, `test/main/smoke.test.js`, `test/scripts/dryRunReport.test.js`

**Behaviour**
1. **Smoke.** `buildSmokeProfile()` seeds "Test Main" with the mid bank on a Trolls task (87 of 130, no master), from the exporter. `seededRunProblems()` also asks `engines.slayer()` and the setup of its `shown` activity in both modes and reports: no task, a tier other than T1, a setup without a result. The seeded pass then opens the Dashboard (the task card and the ready bosses), the Bosses view as before, and the Slayer view, whose smoke steps show the setup in both modes. Zero outbound requests, as before.
2. **Dry run, Slayer pass.** After the boss pass, for the bank of the run:
   - every one of RuneLite's 152 names as the RuneLite config writes it (`{ task: name }`, source `runelite`);
   - every one of the exporter's 131 names as the exporter writes it (`{ task: name }`, source `exporter`), and each of the 36 boss-task names once more in the exporter's boss form (`{ task: 'Boss', bossName: name }`);
   - every category that has a monster assigned by Krystilia once more with the master "Krystilia";
   - every category with a row of the required-items table that is limited to monsters, once per such monster picked.
   For each: `slayer()`; then, for the task's own activity and every choice, every variant in both modes through `setup()`; then `selfCheck(accountId, { scope: 'task' })`.
3. **The check of required items is the script's own**, apart from `requiredFor()`: for every setup of a task it reads the table and the bank directly. A plain worn row of the task: an item of the row is in the bank → the slot holds an item of the row with the reason `REQUIRED`; none is → the blockers hold a `MISSING_REQUIRED` with the row's `against`. An inventory row with items: found → a line with status `owned`; none → a `MISSING_REQUIRED`. A conditional row → no blocker. Anything else counts as "not reported".
4. **The run fails** (exit 1) on: a thrown error; a line of the self check; a required item not reported; a name whose tier is T4 or whose state is not `task` (the exporter's bare "Boss" must be `bossUnnamed`, and is the one exception); a category of the 118 whose entry has no activity; a request attempted; a budget exceeded. Budgets: the slowest Slayer view 50 ms, the slowest setup 100 ms (as stage 2a), and "a kill" (the account stored again with a lower amount, then `slayer()` and the setup again) 50 ms.
5. The report gains, as "<label>: <number>" lines and nothing else: tasks run; tasks by tier (boss, T1, T2, T3, T4); names without a state `task`; setups built; setups whose build threw; violations; required rows applied, reported missing, not reported; categories without an activity; the three times. It names no task, no item and no account.
6. Run everything (the commands below) and write the results into section 7 of this plan under each task ("As built"), bring section 5 in line with the code, and update §20.1 and §20.2 of the amendment with the figures of this stage.

**Tests to write first**
- `smoke profile: the seeded account is on a Trolls task`.
- `seededRunProblems: finds nothing in a run that shows the task and its setup`; `… says that the seeded run shows no Slayer task`; `… says that the Slayer setup has no result`.
- `dry run: the Slayer pass runs every name of both lists, the boss names in both forms` — over the fixtures, with the name lists of `task-names.json`: the count of tasks run is 152 + 131 + 36 plus the two kinds of extra runs the fixture data gives. (The fixtures hold the monsters of fourteen categories, so most names have no data there; the test pins the counts, not the verdict.)
- `dry run: the verdict fails on a name without data, on a required item that was not reported, on a category without an activity and on each new budget`.
- `dry run: the report of the Slayer pass has only labels and numbers`.
- `dry run: the required-items check does not call requiredFor` — a spy.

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
Each dry run prints "slayer tasks T4: 0", "slayer required rows not reported: 0", "slayer invariant violations: 0" and "requests attempted: 0". The report gives, per bank, the tasks by tier and the count of setups built, and lists what is still open with the word it needs.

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

**What section 11.1 of the 2a plan left open, each decided**

| Point | Decision |
| --- | --- |
| The Nightmare opens on "Totems" | Built, task 2 (D22). |
| A name that is no item is shown with its `#anchor` | Built, task 2 (D21). |
| `ON_TASK` and `ON_TASK_UNKNOWN` in Recommended | Built, task 2. |
| The Alchemical Hydra's combat level 75 | Built, task 2. |
| The account id is no part of the two IPC calls that store a mark or a choice | Built, task 2; the new call of task 10 carries it from the start. |
| Artio, Calvar'ion and Spindel have no boss-task name | Built for Spindel, task 4, from its own saved page. Artio and Calvar'ion follow when Q1 brings their pages; until then a Callisto or Vet'ion task opens Callisto or Vet'ion alone. A Bears or Skeletons task offers both of each pair through their category (D3). |
| The on-task state does not reach the boss list | The list judges every boss by the account's own task, from task 4 on also where the task reaches the boss through an alias or a shared boss-task name, and marks the row (task 13). The switch of a setup panel stays view state and does not reach the list: the list would otherwise hang on what one panel shows. |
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
| Master and location handling | 9 (the default variant, `WILDERNESS_TASK`), 10 (`call.task`, `call.wilderness`), 12 (shown on the card) |
| The generic checklist | 9 |
| Views: Slayer | 12 |
| Views: Dashboard with the account header, the current-task card and the ready bosses | 13 |
| The task-change banner, the setting and the event | 11 (detection, event), 13 (banner, setting) |
| Result: any task the game can assign shows a setup or an honest "no data" state, and a new task brings the Slayer view up | 14 |

| §11 | Tasks |
| --- | --- |
| 11.1 Wiki Slayer categories | built in stage 2a (`normaliseMonsterRows`); read by 4 and 6 |
| 11.2 Normalising the task name; the alias table; boss-task names; the join to `Slayer task/` pages | 4, 6 |
| 11.3 Tiers; the generic setup; `TASK_ATTRIBUTE`; the monster list and the pick | 6, 9, 10 (the pick reaches the call), 12 |
| 11.4 Boss tasks and `onTask` | 4, 10 |
| 11.5 Required and protective items: the table, worn rows, the set row, weapon rows, inventory rows, mixed categories, the validation script | 7, 8, 9 |
| 11.6 Master, location, unlocks, "preferred" | 9, 10, 12 |
| 11.7 No task, no Slayer section, T4, "Boss" without a boss name | 4, 10, 12, 13 |
| 11.8 Dashboard card, Slayer view, change detection, banner, setting, event | 10, 11, 12, 13 |

| Other sections this stage builds | Tasks |
| --- | --- |
| §8.3 step 3, `REQUIRED`, `MISSING_REQUIRED`, `SKIP_TWO_HANDED` (2a D6) | 8 |
| §10.3 "Required items", `INV_REQUIRED`, `INV_AUTOFINISH` | 9 |
| §10.5, `INV_GENERIC` (2a D7) | 9 |
| §13.3 `MISSING_REQUIRED` among the cautions of the boss list | 8 |
| §7.1 rows for weapons whose strength hangs on the monster; §20.2 "no bane sentence ships until a row is validated" | 3 |
| §8.2 special-purpose labels | 2 |
| §9.8 `SLAYER_TASK_CHANGED`, `SLAYER_TASK_DONE`, `SLAYER_LAG` | 11, 12, 13 |
| §16.7 `slayer.get()`, `setManual` with `slayerVariant`, `settings.set` with `slayerAutoOpen`, `on('slayer-task-changed')` | 10, 11, 13 |
| §16.8 | 13 |
| Base §5.3 "polled by stat every five seconds while RuneLite is detected" | 11 |
| §18: the synthetic banks and the invariants over the Slayer activities | 8, 9, 14 |

| Stage brief | Tasks |
| --- | --- |
| A. Slayer task model | 4, 6, 10 |
| B. Setups for every task through the same Setup Advisor (T1 to T4) | 6, 9, 10, 12 |
| C. Required and protective items, also for the Alchemical Hydra and the Grotesque Guardians | 7, 8, 9 |
| D. The generic checklist | 9, 12 |
| E. Slayer view | 12 |
| F. Dashboard, the first view | 13 |
| G. Bringing the setup up automatically | 11, 13 |
| H. Sync timing | 11 |
| I.1 A table for one phase or part of a fight is not the default | 2 |
| I.2 Weapons whose strength depends on the monster type | 3 |
| I.3 On-task state in the boss list; `ON_TASK` in Recommended; Artio, Calvar'ion, Spindel; the account id in two IPC calls; text names with an anchor; the Alchemical Hydra's combat level | 2, 4, 13 |
| Stage verification | 14 |
