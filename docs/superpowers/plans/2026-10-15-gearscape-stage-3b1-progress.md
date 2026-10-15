# GearScape — Stage 3b part 1, progress: Implementation Plan

**For agentic workers: implement task by task; each task is done when its tests and the whole suite pass and it is committed.**

**Goal.** Two pieces of work, in this order. First, the Wilderness rule follows the project lead's rulings on the questions its plan left open: with nothing kept (skulled) the weapon too obeys the loss limit (Q4); the ammunition a weapon fires obeys the limit for a stack of 100 (Q5); a Slayer task is a Wilderness activity exactly when its master is Krystilia or its location names the Wilderness (Q1); the wordings (Q2) and the layout (Q3) stand as built. Then GearScape guides the account's progression, recomputed from every sync: a ranked "Next steps" list per account, on the Dashboard and in a view of its own, in which every goal (a quest, a diary tier, a Combat Achievement tier, an unlock milestone, a boss to learn, a boss to farm, the current Slayer task, and skill goals derived from what blocks the others) says what is met, what is missing and what it leads to, and opens "What do I need"; an Achievement Diaries view (per area and tier: done, what the tier needs, which tiers are closest with the exact gaps, the rewards that matter, and honest where the sync gives tiers only); a Combat Achievements view (points to the next tier, tasks by boss, the open tasks at bosses the account is ready for, most commonly completed first where the wiki says so, the setup one click away, and honest where the exporter's task list is off); a Quests view (status, missing requirements, the Optimal quest guide's order, the items a quest needs with found marks, and quest states set by hand where the sync has none); and the curated, source-cited table `milestones.json` of base §8. Unknown stays unknown everywhere: no number is shown for what the sync does not say, and "not known" comes with "I have this" where only the user can say.

**Architecture.** Task 1 changes the weapon walk and the ammunition walk of `src/shared/setup/select.js` under the rule, a few sentences of the catalogue, the risk invariants of `checkSetup`, the task facts of `src/main/engines.js`, Getting there's Wilderness fold and the dry run's Wilderness check. The progress work starts from data: a fetch script adds to the saved data what it lacks (the twelve diary pages, the Optimal quest guide and its notable unlocks, the Combat Achievements page, the quest bucket with its items, the wiki's quest list with quest points, the lead sections of the milestone pages), every request logged in `SAVED\stage-3b`, and fixtures are cut from it. Pure readers under `src/shared/progress/` turn those into a progress catalogue; the requirement-line grammar of `bossPage.js` moves to `src/shared/requirements/wikiReq.js`, so the Boss page and the diary pages are read alike. The registry gains three datasets (`quests`, `quest-list`, `progress-pages`) and `combat-achievements` gains the fields it lacked. `milestones.json` holds about seventy unlocks as requirement trees with quotes of saved pages. The evaluator answers `qp`, `ca` and `slayerUnlock` leaves and lets `manual` leaves be marked. `goals.js` builds the goals of an account, `rank.js` scores and groups them, `check.js` holds them to the rules of section 5.6. View models for quests, diaries and Combat Achievements sit beside them. The engines gain five calls with their IPC channels and preload calls, the account store a narrow `setQuest`. The renderer gains four views (Next steps, Quests, Achievement Diaries, Combat Achievements), a Dashboard card and a rail that holds sixteen entries. A progress pass of the dry run with a check of its own holds every view of the four synthetic banks in five account forms, and the seeded smoke run opens every new view.

**Tech stack.** As before: Electron 44, Electron Forge 7 with webpack, JavaScript ES modules, Vitest 5 under plain Node. No new dependency.

**Specs.**
- Base: `docs/superpowers/specs/2026-10-12-gearscape-account-helper-design.md` ("base §n"): §3 (`progress.next()`), §4 (`manual.quests`), §5.4 (quests, diaries and ca from the exporter, then manual entries), §6 (the quest, diary and quest-order datasets), §8 (`milestones.json`), §9.1 (requirements), §9.6 (progress), §11 (Dashboard, Quests & Diaries).
- Amendment: `docs/superpowers/specs/2026-10-13-gearscape-setup-advisor-design.md` ("§n"): §2 (the row of base §9.6), §9 (the reason catalogue), §13 (the boss list, the Combat Achievements per boss of §13.6), §15 (the "What do I need" panels), §16.7 (preload), §19 (stage 3b).
- Wilderness spec: `docs/superpowers/specs/2026-10-15-gearscape-wilderness-risk-design.md` ("W§n"), §5.6, §6, §7.9, §11 and Appendix F.
- Getting there: the amendment's §3.8, §9.9, §16.9 and the plan `docs/superpowers/plans/2026-10-15-gearscape-getting-there.md` ("travel plan").
- Look and motion: `docs/superpowers/specs/2026-10-13-gearscape-look-and-motion.md` ("L§n"), §4, §6, §9 and the frame paragraph of §9.
- Earlier plans: `2026-10-13-gearscape-stage-2a-boss-setups.md`, `2026-10-14-gearscape-stage-3a-slayer.md`, the travel plan and `2026-10-15-gearscape-wilderness-risk.md` ("Wilderness plan"). Their sections 5 with the "As built" notes are the contract of the code this plan builds on; the Wilderness plan's structure is the model of this one, and its section 10.2 "What stays open" is the list task 1 closes.
- The user's wishes: `user-feedback-2026-10-14.md` of the session scratch folder, above all its section "Progression (stage 3b emphasis)".

Do not read `docs/superpowers/plans/2026-10-13-gearscape-stage-1-foundation.md`. Read the code under `src/` and `test/`.

**Baseline.** Branch `rebuild/account-helper` at `6ade767`. 135 test files, 5,697 tests (counted for this plan). `npx vitest run`, `npm run smoke`, `npm run package` with the packaged `GearScape.exe --smoke`, and `node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge` pass before task 1 and after every task.

**Order.** After the Wilderness rule and the review of its built work. Before stage 3b part 2 (Skilling, Upgrades, `wear-requirements.json`, gear-upgrade goals; section 8) and the clipboard export for the RuneLite plugins the user has.

**Review.** Not reviewed yet. Findings of a review go into section 10, each with what became of it.

---

## 1. Global Constraints

These bind every task. A task that cannot keep one of them stops and reports; it does not work around it.

### 1.1 Data and network

1. Never read anything under the user's home `.runelite` directory. Never contact `sync.runescape.wiki`, also not where a wiki page's own script would (D16).
2. Never print, copy or commit real account data. Fixtures use invented account names ("Test Main", "Iron Tester") and the four synthetic banks of stage 2a (`early`, `mid`, `late`, `edge`); the diary tiers, Combat Achievement tiers and task lists of a synthetic account are invented in `test/fixtures/progress/sections.json` (task 2).
3. Requests to the wiki are sent by one script alone, `scripts/data/fetch-3b.mjs` of task 2, and only the requests of section 2.3: single and serial, User-Agent `GearScape/2.0 (OSRS account helper; dev)`, at most 50 titles a request, **at most 30 requests for the whole stage** over every run (a continuation of an answer the wiki cut off counts as one), each logged with the bytes of its answer in `SAVED\stage-3b\data\requests.json`. Without `--yes` the script prints what it would send and sends nothing. No other task sends a request; a task that believes it needs another stops and reports. At run time the app's own loaders ask for the new datasets (task 5); that is the app, not a task.
4. The saved data comes first. `SAVED` is `E:\Koding\gearscape-saved-2a`; `scripts/data/saved.mjs` stays the one module that knows its layout, the new folder `stage-3b` included (task 2).
5. Tests run under plain Node with no network, no Electron and no real files outside temp directories. Fixtures live in `test/fixtures`. No test reads the saved-data folder.

### 1.2 Code base rules (enforced by `test/shell.test.js`, `test/renderer/page.test.js`, `test/renderer/views/index.test.js`, `test/renderer/motion.test.js`, `test/renderer/theme.test.js`, `test/preload.test.js`, `test/main/ipc.test.js`)

6. ES modules. Node built-ins are imported with the `node:` prefix.
7. Only `src/main/index.js` and `src/preload.js` import `electron`.
8. `src/shared` imports nothing outside `src/shared`. JSON files under `src/shared/data` count as inside. Only `src/main/index.js` imports `src/shared/data/index.js`; pure functions take the tables as arguments; scripts and tests read the JSON files with `readFileSync`.
9. `src/main/ipc.js` and everything it imports stay free of Node built-ins and of electron.
10. All network and file access happens in the main process. The renderer talks only to `window.gearscape`, and only `src/renderer/index.js` touches it. No `fetch`, `localStorage`, `require(` or dynamic `import(` in the renderer.
11. No inline event handlers: `data-action`, `data-input`, `data-enter`, run by the delegated listeners. Every action a view defines is used by its markup, and every name its markup uses is defined.
12. Every interpolated value goes through the `html` tag; `raw()` only for constants of the source. Only `src/renderer/index.js` writes `innerHTML`. A quest's name, a diary reward, a Combat Achievement task and a milestone come from the wiki: they are data.
13. `render(data, state)` is pure. External links are `data-action="open-external"` buttons whose URL passes `isAllowedExternal`; no `<a href>`. Images load from `https://oldschool.runescape.wiki/images/` only.
14. The production Content Security Policy is unchanged, in `src/index.html` and in `forge.config.js`.
15. A stylesheet styles no class that neither the page nor the renderer uses, uses no token `app.css` or `theme.css` does not define, declares no animation outside `motion.css`, fades only colours, `opacity` and `transform`, and has no font size under 11 px (L§6). Enter motion only on navigation (L§4): opening a goal, changing a quest's state by hand, marking "I have this" or opening a fold never marks the view.
16. Unknown is never shown as zero, and never turned into yes or no. A count, a sum or a gap that hangs on an account section the sync does not hold is `null` with the reason why, never 0; a requirement the sync cannot answer is "not known", never "missing".
17. UI text is English.

### 1.3 Reason rules

18. Every sentence the app shows about the account, a goal, a requirement, a quest, a diary or a Combat Achievement comes from the reason catalogue (`src/shared/setup/reasons.js`) through `reasonSentence()`, built with `reason(code, params)`. No module composes a sentence. A new or changed sentence is made in one commit together with its catalogue test, the amendment's §9 (the new §9.11 for progress, W§6 for the Wilderness) and section 5.1 or 5.8 of this plan. Labels of controls, headings and the options of a select ("Do now", "Almost there", "Longer term", "What do I need", "I have this", "Not started", "Optimal quest guide order") are UI text.
19. Sentences say "found in your synced bank" and "not found in your synced bank". No string in `src/` contains "you own", "you do not own" or "you don't own".
20. One mechanism per question. Whether a requirement is met comes from `evaluateReq()` alone and its sentence from `reqReason()` alone; a goal's place in the list from `rankGoals()` alone; a Wilderness setup from the one slot walk of `select.js`. The one exception is the dry run's own checks (tasks 1 and 12), which work their answers out by themselves on purpose.
21. Pure logic takes plain data in and returns plain data out: no `Map` or `Set` crosses IPC, no function reads the clock, and building the same thing twice gives the same result.

### 1.4 Process

22. Test first: write the named tests of a task, see them fail, then write the code.
23. One commit per task on the current branch, with the message the task gives and a second `-m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. Small commits inside a task are welcome while the suite passes at each. Never push. Never rewrite history. Never `--no-verify`.
24. Dev scripts live under `scripts/`, are `.mjs`, run under plain Node 22.7 or newer and take the saved-data root as `--saved <dir>`.
25. A number a test pins that this plan does not state is worked out by hand from the fixture and written next to the assertion as a comment that shows the working.
26. A task that changes a name or a shape of section 5 changes that section in the same commit and says so in its report. A report is brief: contract deviations a later task must know, and problems that are really open.
27. Text files stay LF (`.gitattributes`). A tool that writes CRLF is followed by a conversion back; `git diff --check` is clean before every commit.
28. The user may run the packaged app from `E:\Koding\GearScape-app`. Never stop it, and never write into that folder.

---

## 2. Saved data and research

### 2.1 What `SAVED` holds for progress

Measured for this plan on `SAVED`, with throwaway scripts in the session scratch folder (not kept). Nothing in it is account data.

| Path | What it is | Measured |
| --- | --- | --- |
| `progress-research-7k2/quest_bucket.json` | The `quest` bucket, fetched 2026-10-12 with `select('page_name','official_difficulty','official_length','requirements','ironman_concerns','enemies_to_defeat').limit(500)`. | 232 rows. No `items_required`, `start_point`, `description` or `json`. Requirements are wikitext with rendered `<span class="scp" data-skill="…" data-level="…">` spans, `title` attributes "This requirement is (not) boostable" and "This quest cannot be started without this requirement", and nested bullets of quests (Dragon Slayer II: 200 Quest points, Magic 75, Smithing 70, Mining 68, Crafting 62, … "required to start"). `page_name` "Recipe for Disaster/Full guide" stands 11 times; the ten subquests are pages "Recipe for Disaster/…". |
| `progress-research-7k2/ca_0.json`, `ca_500.json` | The `combat_achievement` bucket, all fields of its schema: `page_name`, `id`, `name`, `tier`, `monster`, `type`, `task`. | 655 tasks, ids 0 to 654, 91 monsters. By tier: Easy 41, Medium 64, Hard 89, Elite 166, Master 173, Grandmaster 122. By type: Kill Count 169, Mechanical 153, Perfection 100, Restriction 111, Stamina 23, Speed 99. With 1 to 6 points by tier the cumulative sums are 41, 169, 436, 1,100, 1,965 and 2,697. No completion figure. |
| `progress-research-7k2/boss.wiki`, `bossing_ladder.wiki`, `mmg1.json`, `mmg2.json` | The Boss page, the Bossing Ladder, the money making guides (already read by the app's datasets). | — |
| `getting-there/data/unlockable.wiki` | "Unlockable content", saved 2026-10-12, without revision data. | 1,267 lines; sections Miscellaneous, Doors and passages, Achievement Diaries, Equipment, Agility, Farming, Fishing, Guilds, Emotes, Locations, Magics, Quests, Prayers, Runecraft, Respawn Point, Sailing, Transportation, Area Effects. |
| `getting-there/data/sources_0.json` | R2 of the travel plan: 50 pages with revision ids, among them the diary reward items Ardougne cloak, Morytania legs, Explorer's ring, Fremennik sea boots, Desert amulet, Karamja gloves, Kandarin headgear, Western banner, Wilderness sword, Rada's blessing and Achievement diary cape. | — |
| `getting-there/data/bucket_defs.json` | The bucket schemas as of 2025-08-15 to 2026-10-06. | `Bucket:Quest` has `description`, `enemies_to_defeat`, `ironman_concerns`, `items_required`, `official_difficulty`, `official_length`, `requirements`, `start_point`, `json`. `Bucket:Combat achievement` has `id`, `name`, `monster`, `task`, `tier`, `type`, `league_region`; no completion field. |
| `critic-9c41/ade/SCHEMA.md` | The Account Data Exporter's schema. | Quests: counts by state and `entries` `{ id, name, state }`; no quest points. Diaries: per region `easy` … `elite` `{ complete, value }`, no tasks. Combat Achievements: per tier `{ name, completed, total }` and `tasks` `{ id, name, completed }` only while the option "Combat achievement task list" is on. |

### 2.2 What it lacks

The stage brief says the saved folder holds the twelve diary pages, the Optimal quest guide and the Combat Achievement completion data. Measured, it does not: no diary page, no Optimal quest guide or its notable unlocks, no Combat Achievements page (tier thresholds, points per tier), no completion figure, no quest's `items_required`, and no quest points per quest. The session scratch folder holds copies from the research of 2026-10-12 (`progress-research-7k2` of the scratchpad: `diary_wd.wiki` (Western Provinces Diary), `diary_main.wiki` (Achievement Diary), `diary_all.wiki` (Achievement Diary/All achievements), `oqg.wiki`, `oqg_rec.wiki`, `leads1.json` with the lead sections of 50 milestone pages, and `r-progression.txt`, the research's notes). They have no revision ids, eleven diary pages are missing, and a temp folder is no stable copy (`savedRoot` warns of one); this plan does not build on them (D5). Their shapes guide the readers (2.4).

The repository's exporter fixture `test/fixtures/exporter-logged-in.json` carries `quests.questPoints: 3`; the saved schema does not list that field. D9 says what the app does with it.

### 2.3 The requests of this stage (task 2)

All to `https://oldschool.runescape.wiki/api.php`, in this order, by `scripts/data/fetch-3b.mjs` with `--yes`. Rough sizes are estimates made before any request; the log's bytes replace them in the amendment's §3.9 (task 2).

| # | Request | Titles or query | Rough size | Saved as (`stage-3b/data/`) |
| --- | --- | --- | --- | --- |
| R1 | Revisions with content (`prop=revisions&rvprop=content\|timestamp\|ids&rvslots=main&redirects=1`) | The twelve diary pages (Ardougne Diary, Desert Diary, Falador Diary, Fremennik Diary, Kandarin Diary, Karamja Diary, Kourend & Kebos Diary, Lumbridge & Draynor Diary, Morytania Diary, Varrock Diary, Western Provinces Diary, Wilderness Diary), Optimal quest guide, Template:Optimal quest guide/Recommended Quests, Combat Achievements, Combat Achievements/All tasks, Bucket:Quest, Bucket:Combat achievement: 18 titles | 1 to 2 MB | `pages_0.json` |
| R2 | The `quest` bucket, every field | `bucket('quest').select('page_name','official_difficulty','official_length','requirements','ironman_concerns','enemies_to_defeat','items_required','start_point','description','json').limit(500).run()` | 0.6 to 1.2 MB | `quests_0.json` |
| R3 | The rendered quest list | `action=parse&page=Quests/List&prop=text&formatversion=2` | 0.3 to 0.8 MB | `questlist_0.json` |
| R4 | The wiki's globals | `action=expandtemplates&prop=wikitext&text=` the keys `quests`, `quest points`, `ca easy points`, `ca medium points`, `ca hard points`, `ca elite points`, `ca master points`, `ca grandmaster points`, each between markers | under 5 kB | `globals_0.json` |
| R5, R6 | Lead sections (`rvsection=0`) | The titles of `scripts/data/milestone-pages.json` (task 2: the fifty pages of the research's milestone leads and the pages D17 names besides), 50 a request | 0.2 to 0.4 MB | `leads_0.json`, `leads_1.json` |
| R7 | Only where R1 shows it (D16) | The page or module that holds the wiki's completion figures of the Combat Achievement tasks, when it is a page of `oldschool.runescape.wiki`; or the `combat_achievement` bucket again when R1's schema gained a field | under 1 MB | `ca_completion_0.json` or `ca_0.json` |

In all 7 to 8 requests and 2.5 to 5 MB, leaving at least 22 of the 30 for continuations. An answer with an `error` field, an HTTP error, or an asked title with neither a revision nor `missing` ends the run without a retry, and its file is not written; a file that exists is never asked for again (as `fetch-getting-there.mjs` does).

### 2.4 Shapes seen in the research copies

To be confirmed on R1 by task 2's report; task 3 and 4 write their readers against the saved answers, not against this list.

- **A diary page.** `==Overview==` holds a `<tabber>` with `Easy=`, `Medium=`, `Hard=`, `Elite=`; each tab a `{{DiarySkillStats|Skill = N|SkillNotes = {{boostable|n}}|Combat = N|Total = N}}`, a table "Quest requirements" of rows `|- data-rowid="<quest>"`, and a table "Additional requirements" of lines ("Reach 30 [[chompy bird|chompy]] or [[jubbly bird]] kills"). Then `==Easy==` … `==Elite==`, each a task table `data-diary-name="Western Provinces" data-diary-tier="Easy"` (task, requirements as `*{{SCP|Hunter|9|link=y}}` bullets) followed by `===Rewards===` bullets. The research notes say the levels of DiarySkillStats include those the tier's quests need.
- **The Optimal quest guide.** Rows `|- data-rowid="<name>"` with the cells quest link, quick guide link, `{{Optimal quest|<skill>=<xp>|…}}`, `{{Optimal quest/qp|N}}`, notes, location; markers `{{Optimal quest/train|<skill>|<level>}}` between rows. The research counted 238 rows (235 quests and 3 "Unlock:" rows) and 108 markers; the quest points of the rows sum to 341 of the game's 343, so the guide is no source of quest points.
- **The notable quest unlocks** (`Template:Optimal quest guide/Recommended Quests`): `====<group>====` headings, then bullets `*[Starting |Progressing ][[Quest]] — <text>`; "Starting" and "Progressing" mean a partial completion suffices. About 100 bullets.
- **The Combat Achievements globals.** The research expanded `{{Globals|ca easy points}}` … `{{Globals|ca master points}}` to 41, 169, 436, 1,100 and 1,965; the grandmaster key gave a Lua error.

### 2.5 Requests of this planning session

None. Nothing was fetched; nothing was read from a `.runelite` folder. The measurements of 2.1 read saved files only.

---

## 3. Decisions this plan makes

Reviewers: these are deliberate. Each says why.

### 3.1 The Wilderness rulings (task 1)

| # | Decision | Why |
| --- | --- | --- |
| D1 | **The weapon with nothing kept** (ruling on Q4). At kept 0, and only there, the weapon walk under the rule (`weaponOfRule` of `select.js`) holds the weapon to the limit like any other slot: (a) the listed weapons found are walked as §8.3 walks them, every copy whose limit value is above `L` passed over with `SKIP_RISK_LIMIT`, and the first left is the pick, with its primary reason of today; (b) where every listed weapon found is over `L`, the pick is the one of them that costs least to lose (its loss; on a tie the higher wiki rank, then the order of the list), with `RISK_WEAPON_UNKEPT` of the new form `role: 'cheapest'`; (c) where no listed weapon is found at all, the fill of §8.5 among what is cheap (`fillFilter: 'cheap'`), else among what is wearable, as today, with `RISK_WEAPON_UNKEPT` without a role where that fill is over `L`. A weapon slot a row of required items locks follows D26 of the Wilderness plan (its cheap found entry first). With kept 1 or more nothing changes: the weapon takes the first place, is never swapped for its price, and step 8 may still leave it unkept (W§5.6 step 13, with `cheaperWeapon()` naming the cheaper one as built). `RISK_MODE` of kept 0 loses "The weapon is never swapped for a cheaper one." | The ruling: with 0 kept nothing is protected, so the weapon obeys the limit; "the best listed weapon found under the limit, else the cheapest listed found, with its sentence". It names listed weapons; (c) is the case it does not name (no listed weapon found), read as every other slot is read. Q1 of section 3.3 asks whether a cheap fill should come before an over-the-limit listed weapon in (b). |
| D2 | **The ammunition under the rule** (ruling on Q5). Wherever the rule runs (the switch on, prices and the death table there, any kept), the ammunition a weapon fires is walked as §8.3 step 7 walks it with one more veto: a copy of which `AMMO_STACK` (100) cost more than `L` at its price, or that has no price, is passed over with the new `SKIP_RISK_AMMO`. The first listed found of the kind the weapon fires that is left is the pick. Where every listed one found is passed over, the pick is the priced one whose 100 cost least (ties by wiki rank), with `RISK_AMMO` of the new form `over: true`; where none found has a price, the pick of today with the new `RISK_AMMO_NO_PRICE`. A fill of ammunition (no listed one found) is held to the same veto. The weapon is chosen first and decides the kind, so the ammunition never changes the weapon. Ammunition stays outside the figure and the kept items (Wilderness plan D20); a blessing in the slot is an item as before. | The ruling: "listed ammunition of which 100 pieces cost the limit or less is preferred; if none is found, the cheapest listed found, with RISK_AMMO saying the cost". 100 is the stack `RISK_AMMO` already prices (finding 6 of the Wilderness review). An unpriced copy cannot be known to be under the limit (rule 16). |
| D3 | **Which tasks are Wilderness tasks** (ruling on Q1). `taskFacts().wilderness` is true for a task with a tier whose master is Krystilia, or whose location names the Wilderness by the pattern Getting there already uses (`/(?:^\|[^a-z])wilderness(?![a-z])/i`), moved to `src/shared/slayer/taskName.js` as `namesWilderness(text)` and imported by `travel.js`. `WILDERNESS_TASK` gains a form with `location` for a task whose master is not named; Getting there's fold no longer writes "Krystilia" for a task without a master. No switch "I am doing this task in the Wilderness" is built. | The ruling: "Wilderness rules apply only when the task's master is Krystilia or its location names the Wilderness; otherwise not." The RuneLite config stores a task's location (`taskLocation`) and no master, so this is the case the exporter's absence leaves. One pattern keeps the two readings from drifting apart. |
| D4 | **Q2 and Q3 are closed as built.** The Wilderness plan's "What stays open" marks Q1 to Q5 as ruled; W§11 gains the rows 11 to 15 for them; W Appendix F gains F.11 (the weapon at kept 0), F.12 (the ammunition), F.13 (the tasks); the amendment's §20.2 row "Wilderness risk, the questions of its plan" says what was ruled. | The rulings are the project lead's; the documents must say what the code does. |

### 3.2 Progress

| # | Decision | Why |
| --- | --- | --- |
| D5 | **The data is fetched, not taken from the scratch folder.** Task 2 sends the requests of section 2.3 and saves the answers with revision ids under `SAVED\stage-3b\data`; the research copies of the scratch folder are not copied and not read. Every fixture is cut from the stable copy. | The saved folder lacks what the brief says it holds (2.2). The scratch copies cover one diary of twelve, have no revision ids and live in a temp folder; a fixture cut from them could not be cut again. Seven or eight requests are well inside the cap. |
| D6 | **Three new datasets and one with more fields.** `quests` (R2's query, 24 h), `quest-list` (R3, 7 d), `progress-pages` (the wikitext of the 16 page titles of R1 and the completion page of D16 where there is one, a revision check every 24 h and the text of the pages that changed, as `gear-tables` does), and `combat-achievements` selecting `task` and `type` beside `name`, `tier`, `monster`, `id` (its loader keeps them; the rows it gives today stay as they are). The bucket schemas of R1 are dev data only. | Base §6 lists the quest bucket, the diary pages and the quest order as datasets. One page dataset makes a quiet day one revision-check request. The task's own words (`task`) are what the Combat Achievements view lists. |
| D7 | **One grammar for requirement lines.** The line reader of `bossPage.js` (an `{{SCP|Skill|N}}` level, `{{SCP|Quest}}` with a quest link, "Completion of" / "Started", a `<monster> Slayer task`, a `{{plink}}` item, joints "or" and "and") moves to `src/shared/requirements/wikiReq.js` as `lineReq(pieces)`, and `bossPage.js` imports it; the diary pages' "Quest requirements" rows and "Additional requirements" lines and the milestones' evidence are read with it. A line it does not know is a `manual` requirement. The quest bucket's rendered spans have a reader of their own in `quests.js`. | One reading of one notation; the Boss page's tests pin that the move changes nothing there. |
| D8 | **The evaluator answers three more leaves.** `qp`: met when the quest points of the quests the account has finished reach the number, unmet when even the quests it has not finished or whose state is not known cannot make it up, else not known (5.6). `ca` `{ tier }`: met when the account's Combat Achievement points reach the tier's threshold, unmet when they are known and below it, else not known. `slayerUnlock` `{ key, text }` (new): the exporter's `slayer.unlocks[key]`; a key the map does not hold is not known. The context of `reqContext()` gains `questPoints` (the quest list's points by quest) and `caTiers` (points per tier and thresholds), both null where their dataset is missing. A `manual` leaf is read from `manual.unlocks['progress:manual:<slug of its text>']`, which only `true` answers (met); the old key `manual:<text>`, which nothing ever wrote, is dropped. | Quests, diaries and milestones need quest points; Combat Achievement tiers and some milestones need the tier; the slayer helmet and other milestones are Slayer unlocks the exporter names. "I have this" needs an id `setUnlock` takes. |
| D9 | **Quest points.** The account's quest points are the sum, over the quests it has finished (synced, else by hand), of the points the quest list gives them; a finished quest the list does not give is not counted and makes the sum a lower bound (5.6). Where the exporter's file carries `quests.questPoints` as a whole number, the adapter keeps it in a section `questPoints` (exporter only) and that number is the account's, whatever the sum says. | The saved schema names no such field, the repository's fixture does; reading it where it is costs nothing and is the game's own count. The sum of the wiki's list is exact where every finished quest is in it. |
| D10 | **Manual entries.** Quest states by hand (base §4 `manual.quests`) are set one at a time through a new narrow call `account.setQuest(name, state, accountId)` (`state` one of `NOT_STARTED`, `IN_PROGRESS`, `FINISHED`, or `null` to take it back; at most 400 entries; the name must be a quest of the `quests` dataset, which the engines check). A synced state always wins over one set by hand (`findQuestState` as it is); the Quests view offers the control only for a quest the sync gives no state for. "I have this" of progress goes through `account.setUnlock` with ids that begin `progress:` (a milestone's own mark `progress:milestone:<id>`, a manual leaf `progress:manual:<slug>`). No diary tier and no Combat Achievement is entered by hand (Q4 of 3.3). | Base §5.4: quests, diaries and ca come from the exporter, then manual entries; the brief asks for manual quest states. The narrow calls follow the travel plan's review, which made account writes one at a time. |
| D11 | **The goals** (base §9.6 with §2 and §15 of the amendment). One goal per: quest not finished (synced or by hand; a quest of the dataset), diary tier not done, the next Combat Achievement tier not reached (one goal), validated milestone the account is not known to have, boss of the catalogue (to learn while no kills are recorded, else to farm where the wiki guide has a rate; a boss with kills and no rate is no goal), the current Slayer task (pinned), and skill goals (D13). A goal carries its hard requirement (`requires`), its soft one (`soft`, the ladder's recommended levels of a boss), its leaves with their status, what it leads to and its rewards. No gear-upgrade goal (part 2). Ids: `quest:<slug>`, `diary:<area slug>:<tier>`, `ca:<tier>`, `unlock:<milestone id>`, `learn:<boss key>`, `farm:<boss key>`, `skill:<skill key>`, `slayer:current`. A goal the account has done is no entry of Next steps; its page still opens (the Quests view opens a finished quest). | The goal types of the brief. Boss goals come from the rows of the boss list, so the list and Next steps never disagree about a boss. |
| D12 | **Groups and order.** A goal's group: **Do now** when its hard requirement is met (every leaf met, none unknown); **Almost there** when it is not and its readiness (5.6) is at least `ALMOST_READINESS` (0.6) and every unmet leaf is a skill level, Combat Achievement points, or a quest whose own requirements are met; **Longer term** otherwise. A skill goal and the Combat Achievement goal require their own leaf (the level, the tier), so they are never "Do now": they stand where the gap puts them. A goal with an unmet or unknown hard leaf is never in "Do now"; a boss whose only shortfall is a recommended level (`caution`) is "Almost there". Inside a group goals are ordered by `score = value × readiness ÷ (1 + effort)` (5.6), ties by type order and title. The first ten across the groups (the Dashboard shows five) hold at most three goals of one type; a fourth stands after the tenth. The Slayer task is pinned above "Do now" and not scored. The constants live in `rank.js`, provenance ESTIMATE, and no score, readiness or effort is shown; `GOAL_ORDER` says how the list is ordered. | Base §9.6 as written, with the two hard rules the brief's dry run checks (a goal whose hard requirement is unmet or not known is never offered as one to do now). An unknown is no reason to promise. |
| D13 | **Skill goals are derived.** For each skill, the lowest level that is the last missing leaf of at least one goal (every other leaf of that goal met) makes one goal "Train <skill> to <level>", which leads to exactly those goals; its readiness is that of the experience still needed (where known), its value the sum of half the values of the goals it completes. A skill that is the last leaf of no goal gets none. Its panel lists the goals it completes, each with its other leaves, and the experience still needed where it is known; the kit check of §15 waits for the Skilling view (part 2). | Base §9.6: "Skill goals are never authored; they appear as the missing requirements of other goals." The "last missing leaf" rule names a level that changes something, and is checkable. |
| D14 | **"What do I need"** (§15) is the page of a goal in the Next steps view (and of a quest in the Quests view), its crumb "Next steps › <title>". For a boss goal: the readiness lists of its row, the setup of the boss in the mode of `settings.setupMode` (the setup panel of the Bosses view, the switches and the Wilderness switch included) and its Getting there card; for the Slayer task: the setup the Slayer view shows and its Getting there card; for a quest: its requirements with marks, the items it needs with found marks (§15), the enemies with a way to the boss where the catalogue has it, its start, its rewards and its place in the Optimal quest guide; for a diary tier: its requirements with marks, its rewards and the way to its wiki page; for the Combat Achievement tier: points held and needed and the bosses with open tasks of that tier; for a milestone: its requirement tree with marks, a boss in it with a way to its setup, an item with its price; for a skill goal: D13. Getting there of a quest's start and of a diary's area is not built (section 8). | §15's table, fitted to the views as they are: the setup panel and the Getting there card are reused, not drawn again. |
| D15 | **The Achievement Diaries view.** Per area (the twelve pages, in the game's order of the exporter's file) and tier: done (the exporter's `complete`, else not known), the tier's requirements from the page (skills with the wiki's boostable mark, quests, quest points, combat level, the additional lines as markable manual leaves), and the rewards: every bullet, those that matter first. A reward matters when one of its links names a validated milestone or a method of `transports.json` (an item Getting there can suggest), each said with `DIARY_REWARD_MILESTONE` or `DIARY_REWARD_TRAVEL`. **Closest tiers**: the tiers not done whose leaves are all known, by the fewest unmet quests, then the least experience still needed (where every skill's experience is known), then the fewest levels; at most five, each with its exact gaps. With diaries not known no tier is "closest" and nothing is called done. `DIARY_TIERS_ONLY` always stands: the sync gives tiers, never tasks. | The user: "what is done, what the tier needs, which tiers are closest for this account right now with the exact gaps, and what the tier's rewards unlock"; "honest states where the sync lacks detail". A reward is judged by what GearScape already follows, not by a taste of its own. |
| D16 | **The Combat Achievements view.** Points held are the exporter's tier counts times the points of each tier (the Combat Achievements page, R1), exact without the task list; the next tier's threshold from the same page, cross-checked in dev with R4's globals. Tasks are grouped by boss through `boss-keys.json`'s `caMonsters` (a monster no row names is a group of its own, without a setup). With the task list: the open tasks at bosses whose row is `ready`, then `caution`, each with a way to the boss's setup (the Bosses view with the boss open), ordered by the wiki's completion figure, most commonly completed first, where task 2 finds one on `oldschool.runescape.wiki`; else by tier, easiest first, then the wiki's id, with `CA_ORDER` of the form `tier`. Without the task list: the tiers' counts and points, every boss's tasks by tier with "not known" done marks, and `CA_TASKS_OFF`, which says how to turn the option on. A completion figure served only by `sync.runescape.wiki` is never read (rule 1; Q2 of 3.3). | The user's words; base §2 put per-task tracking out of scope for the base version, §13.6 of the amendment brought it back through the exporter's list. The thresholds and the points per tier are wiki facts read at run time, not typed. |
| D17 | **`milestones.json`** (base §8). About seventy rows: prayers (Protect from Melee, Piety, Rigour, Augury, Preserve), capes (Fire cape, Infernal cape, God capes, Quest point cape, Ava's devices), equipment milestones (Barrows gloves, Dragon defender, Fighter torso, Berserker ring (i), Imbued heart, Ferocious gloves, Slayer helmet (i) …), Slayer unlocks (Malevolent masquerade, Bigger and Badder, Ring bling, Herb sack …), spellbooks and spells (Ancient Magicks, Lunar spellbook, Vengeance, Ice Barrage, Thralls), transport (Fairy rings, Spirit trees, Ardougne cloak 1, Explorer's ring 2, Morytania legs 3, Kandarin headgear 1, Rada's blessing 4, Royal seed pod, Slayer ring (eternal)), access (God Wars Dungeon, Warriors' Guild, Myths' Guild …) and others (Bonecrusher, Rune pouch, Ornate rejuvenation pool, Book of the dead, Zenyte shard). A row is `{ id, name, kind, page, requires, have, weight, tags, evidence: [{ page, quote }], validated, source }` (5.5). Only `validated` rows are goals; the validator holds every quote to the plain text of a saved page (Unlockable content, the notable quest unlocks, the leads of R5 and R6, the travel plan's saved sources) and every leaf of `requires` and `have` to a quote, as `validateTransports` does; `weight` (1 to 5) is a judgement, ESTIMATE, and the only number of the row not backed by a quote. | Base §8 names the table; the travel plan's `transports.json` showed the form a person can check. The list is the research's fifty plus the unlocks the boss requirements and the quest unlocks name most. |
| D18 | **A milestone is "had"** by its `have`: an item found in the synced bank, a quest finished, a Slayer unlock the exporter names, or the user's mark `progress:milestone:<id>`; `have` null means the milestone is had once its `requires` is met (a gate, such as access to an area). A milestone whose `have` is not known is listed with "not known" and "I have this", never as missing. | The sync says nothing of a scroll read or a prayer unlocked; only the user can. |
| D19 | **Where the code lives.** Pure: `src/shared/progress/quests.js`, `questGuide.js`, `diaries.js`, `combat.js` (readers, tasks 3 and 4), `catalogue.js` (the progress catalogue from the datasets, task 5), `goals.js`, `rank.js`, `check.js` (task 7), `questsView.js`, `diariesView.js`, `combatView.js`, `panels.js` (task 8). Main: `src/main/wiki/progressSources.js` (loaders, task 5); `engines.js` gains `progress`, `goal`, `quests`, `diaries`, `combat` (task 9), reusing its own builds (the boss rows, the task facts, the item index). | The pure modules can be tested without the engines; the engines decide when to build. |
| D20 | **Recomputed on every sync, built once per change.** The progress build of an account is kept under a key of its own: the account's `accountDataKey` (which holds the sections the boss list reads, `ca` and `diaries` among them, and every manual entry), the experience of every skill (that key reads levels only, `levelsOf`), the section `questPoints`, and the fetch times of the list datasets and the four progress datasets. A new sync that changes nothing a goal reads gives the same object. The build yields between goal types. Budgets in 5.12. | The user: "Everything recomputed from the synced account each time ... suggestions change as the account changes." With RuneLite running an account is stored three times a minute; experience changes with every kill. |
| D21 | **The IPC surface.** `progress.next()`, `progress.goal(goalId)`, `progress.quests()`, `progress.diaries()`, `progress.combat()` answer for the active account; `account.setQuest(name, state, accountId)` and `account.setUnlock(id, have, accountId)` with `progress:` ids write for it. Each handler checks its argument's form and length; whether the data has such a goal or quest is the engines' to say (`null` where it has none). | The style of the existing calls (base §3, §16.7). |
| D22 | **The rail.** "Combat" holds Bosses, Slayer, Combat Achievements, then the room for Upgrades; "Progress" holds Next steps, Quests, Achievement Diaries, then the room for Skilling. That is twelve items today (labels count) and fourteen after part 2, so the slide of the active bar is written up to sixteen items (`theme.css`). New icons: a signpost (Next steps), the quest scroll the rail already has (Quests), an open book (Achievement Diaries), a shield with a star (Combat Achievements). The view ids are `next`, `quests`, `diaries`, `combat`. | The user asked for a grouped sidebar that scales; Combat Achievements are fought for, the others are progress. The reserved id `quests` (look and motion §9) keeps its icon. |
| D23 | **The Dashboard** shows a card "Next steps" between the task strip and the ready bosses: the first five of the ten of D12 (the Slayer task is the strip's), each as a goal row, and "All next steps". A goal row opens its page in the Next steps view. | Base §11: the Dashboard carries Next steps; the task strip already says the task. |
| D24 | **Sentences** (rule 18): a new §9.11 of the catalogue with the codes of 5.8; the requirement lines keep `REQ_MET`, `REQ_MISSING`, `REQ_NOT_FOUND` and `REQ_UNKNOWN` and gain `REQ_MARKED`, `REQ_BOOSTABLE` and `REQ_TO_START`. Every code carries the provenance of what it states: what the sync says ACCOUNT, what the wiki says WIKI, GearScape's own rules RULE, its order and weights ESTIMATE. | One catalogue; the boss list and the progress views say a requirement in the same words (travel plan D20). |
| D25 | **The fixtures.** `test/fixtures/progress`, cut by `scripts/fixtures/cut-progress-fixtures.mjs` from `SAVED\stage-3b` and `progress-research-7k2`: four diary pages whole (Western Provinces, Morytania, Lumbridge & Draynor, Kourend & Kebos), the Optimal quest guide and its template whole, the Combat Achievements page whole, the whole `combat_achievement` bucket, the quest rows of a chosen set of quests and the closure of their prerequisites (Dragon Slayer II, Recipe for Disaster with its subquests, Monkey Madness II, Desert Treasure II, Song of the Elves, Lunar Diplomacy, Animal Magnetism, Cook's Assistant, and every quest the four diary pages and the fixture milestones name), the quest list's rows of those quests in the page's own table markup, the leads of the milestones, and `sections.json` (the invented diary tiers, Combat Achievement tiers and task lists of the four banks, 5.2). The slices of `test/fixtures/setup` gain the items those quests need (`setup-extra-names.json`). | One set of slices serves every folder, as since stage 3a. The closure makes every quest a requirement tree names resolvable. |
| D26 | **The dry run's own check** (task 12) evaluates every leaf of every goal itself from the account's sections (levels, quest states synced then by hand, diary tiers, quest points from the dataset's list, Combat Achievement points from the tier counts and the page's points), without `evaluate.js`, `goals.js` or `rank.js`, and holds every view to it: no thrown call, no leaf both met and missing, no goal suggested in "Do now" with a leaf that is unmet or not known, no unmet leaf left out of a goal's missing list, no done goal listed, no number shown for an unknown section, at most three of one type in the first ten, the same view twice from the same input, the budgets of 5.12, no request. A golden table of six requirement trees worked out by hand from the saved pages (three quests, two diary tiers, one milestone) is held on the saved data. | As the Wilderness plan's D22: a check that asks the code for its own answers cannot see a wrong one. The brief names four of the faults. |
| D27 | **The smoke runs the new views.** The seeded profile holds the progress datasets cut from the fixtures and an account with diaries, Combat Achievements with the task list, and every fixture quest finished but two; the views' smoke steps open Next steps and the page of its first boss goal (setup and Getting there drawn), the Quests view and the page of an unfinished quest, the Achievement Diaries view with an area open, and the Combat Achievements view; `seededRunProblems` asks the engines for the same and runs `checkProgress`. | The brief asks for the smoke to open the new views with seeded data; the setups of a boss goal are the same calls the Bosses view's smoke already holds. |

### 3.3 Questions for the user

Each has a default that is safe without an answer; the task named builds the default and its report repeats the question.

| # | Question | Default built until answered | Task |
| --- | --- | --- | --- |
| Q1 | The ruling on the weapon with nothing kept names listed weapons: "the best listed weapon found under the limit, else the cheapest listed found". Where every listed weapon found costs more than the limit, should a weapon the wiki does not list for the setup but which costs the limit or less (a fill, such as a Dragon dagger) be worn before the cheapest listed one? | No: the ruling as written (D1 (b)); a fill only where no listed weapon is found. | 1 |
| Q2 | The wiki's figure of how often players complete a Combat Achievement task. If task 2 finds that the wiki's pages fill it only from WikiSync (`sync.runescape.wiki`, which GearScape never contacts), the order "most commonly completed first" cannot be built. Should GearScape then order by tier (easiest first), or leave the order to the user? | By tier, easiest first, then the wiki's order, with `CA_ORDER` saying why (D16). | 4, 11 |
| Q3 | The sentences of 5.1 and 5.8, the rail of D22 (Combat Achievements under "Combat", the three others under "Progress") and the cap of three goals of one type among the first ten (D12). | As written. | 1, 7, 10 |
| Q4 | Diary tiers and Combat Achievements set by hand, for an account without the Account Data Exporter (only quest states can be set by hand, as the brief asks). | Not built: "not known", and a line that says the exporter sends them (`DIARY_UNKNOWN`, `CA_UNKNOWN`). | 9 |

---

## 4. File Structure

`C` = create, `M` = modify. The number is the task.

### 4.1 `src/shared` — pure logic

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| M | `src/shared/setup/select.js` | The weapon walk at kept 0 (D1), the ammunition walk under the rule (D2), the summary's `weaponUnkept.role`. | 1 |
| M | `src/shared/setup/reasons.js` | The Wilderness forms of 5.1 (1); §9.11, the progress sentences of 5.8 (7, 8). | 1, 7, 8 |
| M | `src/shared/setup/buildSetup.js` | `checkSetup` risk invariants 3 and 8 (D1, D2); the zone line for `WILDERNESS_TASK` of the form `location` (D3). | 1 |
| M | `src/shared/slayer/taskName.js` | `namesWilderness(text)` (D3). | 1 |
| M | `src/shared/travel/travel.js` | The fold imports `namesWilderness`; no "Krystilia" for a task without a master. | 1 |
| C | `src/shared/requirements/wikiReq.js` | `lineReq(pieces)`, the requirement-line grammar moved out of `bossPage.js` (D7). | 3 |
| M | `src/shared/bosses/bossPage.js` | Imports `lineReq`; nothing else changes. | 3 |
| C | `src/shared/progress/quests.js` | The quest bucket's rows and the quest list's rows → `QuestEntry` (5.3). | 3 |
| C | `src/shared/progress/questGuide.js` | The Optimal quest guide and its notable unlocks (5.3). | 3 |
| C | `src/shared/progress/diaries.js` | A diary page → `DiaryArea` (5.3). | 4 |
| C | `src/shared/progress/combat.js` | The Combat Achievements page → `CaTiers`; the tasks with their monster, type, words and completion; the join with the account's tasks (5.3). | 4 |
| C | `src/shared/progress/catalogue.js` | `buildProgressCatalogue()`: the readers over the datasets and the milestones (5.4). | 5 |
| C | `src/shared/data/milestones.json` | The table (5.5). | 6 |
| M | `src/shared/data/validate.js` | `validateMilestones` (5.5). | 6 |
| M | `src/shared/data/index.js` | `tables.milestones`. | 6 |
| M | `src/shared/requirements/evaluate.js` | `qp`, `ca`, `slayerUnlock`; `manual` by its `progress:` id; `describeReq` of `slayerUnlock` (D8). | 7 |
| M | `src/shared/requirements/reqReason.js` | `REQ_MARKED` for a marked leaf; `REQ_BOOSTABLE`, `REQ_TO_START` as details (D24). | 7 |
| M | `src/shared/account.js` | `isUnlockId` takes `progress:` ids (D10); `manualMarkId(text)` (7); `SECTION_SOURCES.questPoints` (9). | 7, 9 |
| M | `src/shared/setup/context.js` | `reqContext()` passes `questPoints` and `caTiers` from the call's context (D8). | 7 |
| C | `src/shared/progress/goals.js` | `buildGoals()`: every goal of an account (5.6). | 7 |
| C | `src/shared/progress/rank.js` | `rankGoals()`: readiness, value, effort, groups, the cap of three (5.6). | 7 |
| C | `src/shared/progress/check.js` | `checkProgress()`: the invariants of 5.6. | 7 |
| C | `src/shared/progress/panels.js` | `goalPanel()`: "What do I need" by type (5.7). | 8 |
| C | `src/shared/progress/questsView.js`, `diariesView.js`, `combatView.js` | The view models of 5.7. | 8 |

### 4.2 `src/main`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| M | `src/main/engines.js` | `taskFacts().wilderness` by master or location (1); `progress`, `goal`, `quests`, `diaries`, `combat`, the progress build and its key (9). | 1, 9 |
| C | `src/main/wiki/progressSources.js` | `loadQuests`, `loadQuestList`, `loadProgressPages` (5.4). | 5 |
| M | `src/main/wiki/bossSources.js` | `loadCombatAchievements` selects and keeps `task` and `type`. | 5 |
| M | `src/main/wiki/index.js` | The three datasets in `DATASETS`. | 5 |
| M | `src/main/sync/exporter.js` | The section `questPoints` where the file has a whole number (D9). | 9 |
| M | `src/main/sync/accountStore.js` | `setQuest(id, name, state)` (D10). | 9 |
| M | `src/main/ipc.js` | Six channels (D21). | 9 |
| M | `src/preload.js` | `progress.*`, `account.setQuest`. | 9 |
| M | `src/main/smoke.js` | `seededRunProblems` asks for the progress views (D27). | 12 |

### 4.3 `src/renderer`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/renderer/views/next.js` | Next steps: the groups, the page of a goal (5.10). | 10 |
| C | `src/renderer/components/goalRow.js` | One goal as a row: title, type, the line, what it leads to, the way to its page. | 10 |
| C | `src/renderer/components/goalPanel.js` | "What do I need" by type; the setup panel and Getting there for a boss and the Slayer task. | 10 |
| C | `src/renderer/components/reqLines.js` | Requirement lines with their marks and "I have this" / "Undo". | 10 |
| M | `src/renderer/views/dashboard.js` | The card "Next steps" (D23). | 10 |
| M | `src/renderer/frame.js` | `NAV_GROUPS`, the four icons (D22). | 10 |
| M | `src/renderer/views/index.js` | The four views in `VIEWS`. | 10, 11 |
| C | `src/renderer/views/quests.js`, `diaries.js`, `combat.js` | The three views of 5.10. | 11 |
| M | `src/renderer/datasetLabels.js` | Labels of the three datasets. | 5 |
| C | `src/renderer/styles/progress.css` | Goal rows, requirement lines, the three views. | 10, 11 |
| M | `src/renderer/styles/theme.css` | The slide of the active bar up to sixteen items. | 10 |

### 4.4 `scripts`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `scripts/data/fetch-3b.mjs` | The requests of 2.3, the cap and the log. | 2 |
| C | `scripts/data/milestone-pages.json` | The titles of R5 and R6, the pages task 6 reads its rows on. | 2 |
| M | `scripts/data/saved.mjs` | The folder `stage-3b` (5.2). | 2 |
| C | `scripts/fixtures/cut-progress-fixtures.mjs` | Cuts `test/fixtures/progress` (D25). | 2 |
| M | `scripts/fixtures/cut-setup-fixtures.mjs`, `scripts/fixtures/setup-extra-names.json` | The items the fixture quests need. | 2 |
| M | `scripts/data/seed-cache.mjs` | The four datasets from the saved data and from the fixtures. | 5 |
| M | `scripts/data/check-parsers.mjs` | The progress readers over the saved data: counts and problems. | 5 |
| M | `scripts/data/validate-curated.mjs` | `milestones` held to the saved pages. | 6 |
| M | `scripts/smoke-profile.mjs` | The progress datasets (5); `testAccount`'s option `progress` (2); the seeded account's sections (12). | 2, 5, 12 |
| M | `scripts/dry-run-wilderness.mjs` | The check of the weapon at kept 0 and of the ammunition (5.1). | 1 |
| C | `scripts/dry-run-progress.mjs` | The progress pass and its own check (D26). | 12 |
| M | `scripts/dry-run.mjs` | Runs the pass; its report lines and verdict. | 12 |

### 4.5 `test`

| | File | Covers | Task |
| --- | --- | --- | --- |
| C | `test/fixtures/progress/*` | Pages, rows, sections, README (D25). | 2 |
| C | `test/shared/progress/data.js` | Readers of the fixtures: `diaryPage(title)`, `questRows()`, `questListHtml()`, `guidePage()`, `unlocksPage()`, `caPage()`, `caRows()`, `milestoneLeads()`, `progressSections(bank)`. | 2 |
| C | `test/scripts/fetch3b.test.js`, `test/shared/progress/fixtures.test.js` | The script without the network; the fixtures' shape. | 2 |
| C | `test/shared/requirements/wikiReq.test.js`, `test/shared/progress/quests.test.js`, `questGuide.test.js` | Task 3. | 3 |
| C | `test/shared/progress/diaries.test.js`, `combat.test.js` | Task 4. | 4 |
| C | `test/main/wiki/progressSources.test.js`, `test/shared/progress/catalogue.test.js` | Task 5. | 5 |
| C | `test/shared/data/milestones.test.js` | Task 6. | 6 |
| C | `test/shared/progress/goals.test.js`, `rank.test.js`, `check.test.js` | Task 7. | 7 |
| C | `test/shared/progress/panels.test.js`, `questsView.test.js`, `diariesView.test.js`, `combatView.test.js` | Task 8. | 8 |
| C | `test/renderer/views/next.test.js`, `quests.test.js`, `diaries.test.js`, `combat.test.js`, `test/renderer/components/goalRow.test.js`, `goalPanel.test.js`, `reqLines.test.js` | Tasks 10, 11. | 10, 11 |
| C | `test/scripts/dryRunProgress.test.js` | Task 12. | 12 |
| M | Existing tests of every modified file; `test/renderer/views/samples.js` (samples of the four views); `test/main/engines.test.js`; `test/main/ipc.test.js`; `test/preload.test.js`; `test/main/sync/accountStore.test.js`, `exporter.test.js`; `test/shared/requirements/evaluate.test.js`; `test/shared/setup/wilderness.test.js`, `wildernessSetup.test.js`, `reasons.test.js`; `test/scripts/dryRunWilderness.test.js`, `smokeProfile.test.js`, `dryRunReport.test.js`; `test/main/smoke.test.js`; `test/renderer/frame.test.js`, `theme.test.js`, `views/index.test.js`, `views/dashboard.test.js` | Updated contracts. | all |

---

## 5. Interface Contract

Only what is new or changed. Types are plain JSON unless a line says `Map`.

### 5.1 The Wilderness rulings (task 1)

**The weapon at kept 0** (D1), in `weaponOfRule(state, explain)` of `select.js`, where `rule.kept === 0` and `locks.has('weapon')` is false:

```
listed   the found entries of the weapon lists (weapon, twoHanded) of the variant, as pickWeapon walks them, each
         judged by today's conditions, label hint and ammunition rules, wearable ones only (isWearable)
pick     the first of listed whose limitValue ≤ L, with its primary reason of today; each copy before it whose
         limitValue > L carries SKIP_RISK_LIMIT behind every reason of today
else     where listed is not empty: its member of least loss (riskOf().loss), then the higher wiki rank, then list
         order; SelectionRisk.weaponUnkept = { ownedId, gp: loss, role: 'cheapest' }
empty    pickWeapon with fillFilter 'cheap'; nothing cheap: fillFilter 'wearable' as today, and weaponUnkept as
         today (no role) where that fill's limitValue > L
```

`cheaperWeapon()` is not asked at kept 0. With `kept ≥ 1` the walk is today's.

**The ammunition under the rule** (D2), in `pickAmmo(state, weapon, explain)` where the rule runs (`call.risk.on === true`, prices and the death table there) and the weapon takes ammunition (`weaponFacts(row).takes !== null`):

```
veto     a copy whose price is not a number    → SKIP_RISK_AMMO { item, stack: 100, limit }
         a copy of which 100 cost more than L  → SKIP_RISK_AMMO { item, gp: price × 100, stack: 100, limit }
pick     the first listed found entry of the kind the weapon fires that the veto lets through, walked as §8.3 step 7
over     none let through and some priced      → the priced one whose 100 cost least (wiki rank, then list order),
                                                 with RISK_AMMO { …, over: true }
noPrice  none priced                           → today's pick, with RISK_AMMO_NO_PRICE { item, stack: 100, limit }
fill     no listed found entry of the kind     → today's fill among what the veto lets through, else as above
```

`SelectionRisk` gains nothing else; ammunition stays outside `keptItems`, `total` and `notCounted`.

**The task facts** (D3): in `taskFacts()` of `engines.js`, `wilderness: hasTier && (isKrystilia(state.master) || namesWilderness(state.location))`. `namesWilderness(text) → boolean` of `src/shared/slayer/taskName.js` is the pattern of `travel.js` today, false for anything that is not text; `travel.js` imports it, and its fold passes the task's master or none to `WILDERNESS_TASK`.

**The sentences** (W§6, the catalogue's §9.10; rule 18):

| Code | Change | Provenance | Wording |
| --- | --- | --- | --- |
| `RISK_WEAPON_UNKEPT` | new role `cheapest` | RULE warn | "Nothing is kept with this setting, and no weapon of the wiki's list for this setup that was found in your synced bank costs {limit} gp or less to lose, so GearScape picks the one that costs least: {item}. About {gp} gp of the figure is the weapon." |
| `RISK_MODE` | the form of kept 0 | RULE info | "Picked for risk: nothing is kept with this setting, so everything you wear{, apart from {required}, which this setup needs,} costs {limit} gp or less to lose, the weapon too where one of the wiki's list for this setup is found that does. Ammunition is picked so that 100 of it cost {limit} gp or less where such is found." |
| `RISK_MODE` | the forms of kept 1, 3 and 4 | RULE info | Today's sentence, then " Ammunition is picked so that 100 of it cost {limit} gp or less where such is found." |
| `RISK_AMMO` | optional `over` | RULE info | Today's sentence, then " No ammunition of the wiki's list for this setup that was found in your synced bank costs {limit} gp or less for {stack}, so GearScape picks the one that costs least." `over` and `cheaper` may stand together. |
| `RISK_AMMO_NO_PRICE` | new | RULE info | "Not in the figure: GearScape has no price for {item}, so it could not hold this ammunition to your limit of {limit} gp for {stack}." |
| `SKIP_RISK_AMMO` | new | RULE info | with `gp`: "{item}: {stack} of them cost about {gp} gp, more than your limit of {limit} gp." without: "{item}: GearScape has no price for it, so it cannot tell whether {stack} of them cost {limit} gp or less." |
| `WILDERNESS_TASK` | `master` optional, new optional `location`, one of the two required | ACCOUNT warn | master: today's sentence. location without master: "This task is for {location}, so it must be done in the Wilderness." |
| `RISK_SETTING_HELP` | `kept` and `limit` | RULE info | kept: "Used for Wilderness bosses, and for Slayer tasks from Krystilia or for a place in the Wilderness." limit: "While Wilderness risk mode is on, a Wilderness setup wears nothing that costs more than this to lose and brings no ammunition of which 100 cost more, unless it is one of the items kept, the weapon while at least one item is kept, or something this setup needs that has nothing found under this limit to stand in for it. Lower it to risk less. GearScape then also leaves out what the wiki says is lost for good." |

`NUMBER_FORMATS`: `SKIP_RISK_AMMO` `{ gp: formatGp, stack: formatNumber, limit: formatNumber }`; `RISK_AMMO_NO_PRICE` `{ stack: formatNumber, limit: formatNumber }`.

**The invariants** (`checkSetup`, lines "risk 3" and "risk 8"; W§7.9 brought in line by task 1):
- 3: ammunition a weapon fires is held against the limit by the price of 100: within it; or `RISK_AMMO` with `over` names it and no listed found copy of the kind is within it; or `RISK_AMMO_NO_PRICE` names it and no listed found copy of the kind has a price.
- 8: at kept 0 the weapon is excused only where `RISK_WEAPON_UNKEPT` of the role `cheapest` names it and no listed found weapon is wearable and cheap, or where no listed weapon is found and no cheap fill exists and `RISK_WEAPON_UNKEPT` without a role names it; at kept 1 or more as today.

**The dry run's own check** (`dry-run-wilderness.mjs`) gains two faults, each by its own numbers and by its own reading of the variant's weapon and ammunition lists against the bank (the parsed page as data; nothing of `risk.js` or `select.js`): `weaponOverLimit` (kept 0: a weapon over the limit worn where a listed found weapon is within it, or a listed weapon worn where another listed one found costs less to lose and both are over) and `ammoOverLimit` (a stack of 100 over the limit worn where a listed found copy of the kind is within it). Their report lines are "wilderness weapons over the limit" and "wilderness ammunition over the limit", and either above 0 fails the verdict.

### 5.2 Saved data, fixtures and the account sections (task 2)

**`scripts/data/fetch-3b.mjs`**

```
node scripts/data/fetch-3b.mjs --saved <dir> --step pages|quests|list|globals|leads|completion [--titles <a|b|…>] [--yes]
```

Exports `USER_AGENT`, `CAP = 30`, `FOLDER = 'stage-3b/data'`, `LOG_FILE`, `FILES`, `R1_TITLES`, `QUEST_QUERY`, `GLOBALS_KEYS`. The steps are R1 to R4, `leads` (R5 and R6: the titles of `scripts/data/milestone-pages.json`, 50 a request) and `completion` (R7: the titles `--titles` gives, read from R1 by task 2, or the bucket query of `combat_achievement` with every field R1's schema names). The log is a list of `{ request, file, part, url, titles, status, bytes, at }`, as `fetch-getting-there.mjs` writes it, and holds the cap over every run. A run refuses a root without the folder `stage-3b/data` (made by hand, with its README, before the first run) and a `--saved` that names a `.runelite` folder.

**`scripts/data/saved.mjs`** returns besides what it returns now (each `null` until its file is saved):

```
progressPages:   Map<title, { title, revid, timestamp, content }>   R1, a page also under each title it was asked by
questRowsFull:   [raw quest bucket row]                              R2
questListHtml:   string                                              R3's parse.text
globals:         { [key]: number|null }                              R4; a key the wiki could not expand is null
milestoneLeads:  Map<title, page>                                    R5, R6, with hops as pagesWithHops reads them
caCompletion:    the raw answer of R7 | null
stage3bRequests: [log entry] | null
```

**`test/fixtures/progress`** (D25): `diaries/<title>.wiki.txt` (four pages, each with the first line `<!-- <title> rev <revid> <timestamp> -->`), `optimal-quest-guide.wiki.txt`, `recommended-quests.wiki.txt`, `combat-achievements.wiki.txt`, `ca-rows.json` (the whole bucket), `quest-rows.json`, `quest-list.html`, `milestone-leads.json`, `unlockable-content.wiki.txt` (the saved page of Getting there, for the milestones' quotes), `sections.json`, `README.md` (where each comes from, the closure rule, and that `sections.json` is invented).

**`sections.json`**, one entry per synthetic bank:

```
{ [bank]: {
    diaries:    { [area as the exporter names it]: { easy, medium, hard, elite: boolean } },   all twelve areas
    caDone:     { [tier]: [task id] },        the tasks done; the tiers' `completed` are their counts
    openQuests: [quest name]                  besides the profile's OPEN_QUEST
} }
```

`early`: no tier and no task done. `mid`: Easy and Medium of eight areas, Hard of Varrock and Lumbridge & Draynor, Combat Achievements Easy and Medium complete and 30 Hard tasks. `late`: every Hard, five Elites, Combat Achievements up to Master complete and 40 Grandmaster tasks. `edge`: as `mid`, with Monkey Madness II and Song of the Elves open. The task lists name the lowest ids of each tier of `ca-rows.json`.

`testAccount(bankName, at, { progress })` of `scripts/smoke-profile.mjs` gains the option `progress`: `'none'` (the default: today's account, unchanged), `'full'` (the diaries of `sections.json`, and `ca` with its tiers and `tasks`: every row of `ca-rows.json` as `{ id, name, completed }` under its tier, `completed` where `caDone` names its id, as the exporter writes a tier), `'tiersOnly'` (`ca` without `tasks`). The dry run's five forms (5.12) build on it; on the saved data the rows are those of the saved bucket, which have the same ids.

### 5.3 The readers (tasks 3 and 4)

**`src/shared/requirements/wikiReq.js`** (D7)

```
lineReq(pieces) → Req     one line of topLevel() pieces, read as bossPage.js reads a requirement line today
linesReq(text) → [Req]    every line of a cell or a list (cut at <br> and at bullets), each through lineReq
```

**`src/shared/progress/quests.js`**

```
QuestEntry {
  key,        questKey of its name (evaluate.js): the one identity
  page,       the wiki page ("Recipe for Disaster/Freeing Evil Dave")
  name,       as the game names it ("Recipe for Disaster - Freeing Evil Dave": a subquest's "/" read as " - ")
  members: boolean|null, qp: number|null,   from the quest list; null where it has no row
  difficulty, length: string|null,          official_difficulty, official_length as the wiki writes them
  requires: Req,   all of: the skills of the spans (boostable from the span's title), quest points, combat level,
                   the direct prerequisite quests (the bullets one level below "Completion of the following quests";
                   started where the line says so), and each other line as manual
  toStart: [leaf index]   the leaves the wiki marks "required to start"
  items: [{ text, links: [{ title, need }] }]   the bullets of items_required; need: the bullet's leading whole number,
                   else 1; a link that is no item page stays text
  enemies: [{ text, link: string|null }]
  start, ironman: string|null                   start_point and ironman_concerns as plain text
}
readQuestRows(rows) → { quests: [QuestEntry], problems: [string] }   one entry per page (the eleven rows of "Recipe for
                   Disaster/Full guide" are one page and no quest), in the bucket's order
readQuestList(html) → { rows: Map<questKey, { qp, members, number }>, problems }
```

**`src/shared/progress/questGuide.js`**

```
readGuide(wikitext) → { rows: [{ at, kind: 'quest'|'unlock', name, xp: { [skill key]: number }, train: [{ skill, level }] }], problems }
                      at: the place from 1; train: the markers that stand before the row
readUnlocks(wikitext) → { byQuest: Map<questKey, [{ group, partial: boolean, text, links: [title] }]>, problems }
```

**`src/shared/progress/diaries.js`**

```
DIARY_PAGES   the twelve titles of R1, in the exporter's order of regions
DiaryArea { area,   as the exporter names it ("Lumbridge & Draynor"), from the page title without " Diary"
            page,
            tiers: { easy|medium|hard|elite: DiaryTier } }
DiaryTier { requires: Req,   all of: the skills of DiarySkillStats (boostable false where its notes say so), Combat,
                             Quest (quest points), the quests of "Quest requirements", and each "Additional
                             requirements" line through lineReq (what it does not read: manual)
            tasks: number,   the rows of the tier's task table
            rewards: [{ text, links: [title] }] }
readDiaryPage(title, wikitext) → { area: DiaryArea|null, problems: [string] }
```

**`src/shared/progress/combat.js`**

```
CaTiers   { tiers: [{ name, points, threshold: number|null }] }   six tiers, Easy to Grandmaster: the points of a task
                                                                    of the tier and the points the tier needs
readCaPage(wikitext) → { tiers: CaTiers|null, problems }
CaTask    { id, name, tier, monster: string|null, type: string|null, task: string|null, completion: number|null }
readCaTasks(rows, completion = null) → [CaTask]                    completion: what R7's reader gives, or null
caPoints(caSection, caTiers) → number|null                         Σ completed × points; null without either
joinTasks(tasks, caSection) → { known: boolean, done: Map<id, boolean> }   by name and tier (amendment §13.6)
```

The markup each reader expects is written by its task from the saved answers (2.4 is a guide); the report says what the wiki's markup was where 2.4 was wrong.

### 5.4 Datasets and the progress catalogue (task 5)

| Dataset | Loader | Value | Refused when | TTL |
| --- | --- | --- | --- | --- |
| `quests` | `loadQuests` | `{ rows }`, the raw rows of R2's query | fewer than 220 rows, or a row without `page_name` or `requirements` | 24 h |
| `quest-list` | `loadQuestList` | `{ html }`, R3's text | `readQuestList` gives fewer than 170 quests, or their quest points sum to less than 330 | 7 d |
| `progress-pages` | `loadProgressPages` | `{ pages: { [title]: { revid, timestamp, content } }, order }` | a title not answered; a diary page without four tiers; a guide of fewer than 200 rows; a Combat Achievements page without six tiers | 24 h, with the revision check of `gear-tables` |
| `combat-achievements` | `loadCombatAchievements` | `{ tasks: [{ name, tier, monster, id, type, task }] }` | as today | 24 h |

`buildProgressCatalogue({ quests, questList, pages, caTasks, milestones, bossKeys, index })` → `ProgressCatalogue`:

```
{ quests: [QuestEntry], byKey: Map<questKey, QuestEntry>, questPoints: Map<questKey, number> | null,
  guide: [GuideRow] | null, unlocks: Map | null,
  diaries: [DiaryArea],                    those whose page arrived and read, in DIARY_PAGES order
  caTiers: CaTiers | null, caTasks: [CaTask] | null, caByGroup: Map<bossKey | 'monster:' + page, [CaTask]>,
  milestones: [Milestone],                 the validated rows whose items resolve through the index
  problems: [string],                      for the log, never the user
  missing: [datasetName] }
```

A dataset without a copy leaves its part null and its name in `missing`; nothing is guessed. The engines keep one catalogue per set of fetch times.

### 5.5 `milestones.json` (task 6)

```
{ generatedAt, rows: [Milestone] }
Milestone {
  id,          lower-case slug, unique
  name, page,  the wiki's name and page
  kind:        'prayer' | 'cape' | 'equipment' | 'slayer' | 'spell' | 'transport' | 'access' | 'other'
  requires:    Req            what getting it needs (base §9.1 leaves, slayerUnlock among them)
  have:        Req | null     what says the account has it (D18); null: had once requires is met
  weight:      1 … 5          ESTIMATE: the quality-of-life weight rank.js reads
  tags:        [string]       melee | ranged | magic | prayer | slayer | transport | money | qol
  evidence:    [{ page, quote }]   each quote on the plain text of a saved page
  validated:   boolean        every leaf of requires and have is named in a quote
  source:      the wiki URL of page
}
```

`validateMilestones(table, { questNames, index, pages, slayerUnlockNames, complete })` → problems: the shape; ids unique; every quest a quest of the saved bucket; every item name an item of the index; every `slayerUnlock` key one of the exporter's unlock names (saved with stage 3a); every quote found on its page's plain text; `validated: true` where a leaf is named in no quote; `validated: false` where every leaf is. `validate-curated.mjs` runs it over the saved data with `complete: true`; the app reads only validated rows. A leaf of the evidence that names a boss is a `kc` leaf of the boss table's key.

### 5.6 Requirements, goals and the order (task 7)

**The evaluator** (D8). `reqContext(ctx, call)` gains `questPoints` and `caTiers` from `ctx` (the catalogue's; null where missing):

```
qp {points}    lower  Σ qp of the quests known FINISHED (synced, else by hand) whose qp is known
               upper  lower + Σ qp of the other quests whose qp is known; +∞ where one of them, or a quest the
                      account names, has no qp, or where both the section and the manual states are missing
               the section questPoints, where it is there, is the account's exact count and stands for both
               met lower ≥ points; unmet upper < points; else unknown
ca {tier}      caPoints(section ca, caTiers) ≥ the tier's threshold → met; known and below → unmet; else unknown
slayerUnlock   section slayer .unlocks[key]: true → met, false → unmet, missing → unknown
manual {text}  manual.unlocks[manualMarkId(text)] === true → met, else unknown
```

`manualMarkId(text)` of `account.js` is `'progress:manual:' + slugOf(text)`, cut to 200 characters; `isUnlockId` takes ids `progress:` and the alphabet of today. `describeReq({ t: 'slayerUnlock', text })` is its `text`.

**A goal** (D11):

```
GoalRow {
  id, type: 'quest'|'diary'|'ca'|'unlock'|'bossLearn'|'bossFarm'|'skill'|'slayer',
  title, wikiPage: string|null,
  done: boolean,                        the account has it: never listed in Next steps
  group: 'now'|'almost'|'later'|null,   null for a done goal and for the pinned Slayer task
  status: 'met'|'unmet'|'unknown',      evaluateReq of requires
  leaves: [{ key, req, status, reason, mark: { id, have: boolean } | null }]
                                        every leaf of requires in tree order, with its reqReason and, for an
                                        unknown markable leaf (unlock, manual) "I have this", for a marked one "Undo"
  line: Reason,                         GOAL_MISSING where a leaf is unmet, else GOAL_UNKNOWN where one is unknown,
                                        else GOAL_MET
  leads: Reason|null,                   GOAL_LEADS_TO: the open goals whose requires name this one
  rewards: Reason|null,                 GOAL_REWARDS: quest experience (the guide), notable unlocks, the diary
                                        rewards that matter, a milestone's name
  extra: [Reason]                       bosses: EXPERIENCE (farm) or EXPERIENCE_NONE (learn), GP_GUIDE;
                                        skills: GOAL_SKILL, GOAL_XP; ca: GOAL_CA_POINTS; slayer: GOAL_SLAYER
}
buildGoals({ account, catalogue, rows, entries, task, reqCtx }) → [Goal]
    rows: the BossRows of the list; entries: the BossEntries (their hard requirements); task: the SlayerView
rankGoals(goals) → { pinned: GoalRow|null, groups: { now, almost, later }: [GoalRow], top: [goalId] }
```

A quest goal's `requires` is its `QuestEntry.requires`; a diary goal's its `DiaryTier.requires`; the Combat Achievement goal's `{ t: 'ca', tier }`; a milestone's its `requires`; a boss's its entry's `hard` (the `soft` levels decide `caution`); a skill goal's `{ t: 'skill', skill, level }`.

**The order** (D12). Constants of `rank.js`, provenance ESTIMATE:

```
readiness   1 where status is met; else the product over the unmet leaves of: skill max(0.2, 1 − xpGap ÷ 500,000)
            (0.5 where the xp is not known), ca max(0.2, 1 − points still needed ÷ 300), quest 0.6, combat 0.7,
            qp 0.6, item 0.8, other 0.5; and × 0.7 for each unknown leaf
value       BASE[type] (quest 3, diary 4, ca 3, unlock 2 × weight ÷ 3, bossLearn 3, bossFarm 2, skill 0)
            + 1 for each open goal that names it directly, + 0.5 for each two steps away (the two at most 6)
            + bossFarm: 1 per 1,000,000 gp of the guide's rate, at most 4
            + bossLearn: 1 where its ladder tier is the lowest tier with a boss the account is ready for
            + skill: half the values of the goals it completes (D13)
effort      quest LENGTH_HOURS (Very Short 0.25, Short 0.5, Medium 1, Long 2, Very Long 4, else 1)
            + the xp still needed ÷ 50,000 + the effort of each unmet quest leaf's own quest (one step deep)
score       value × readiness ÷ (1 + effort)
ALMOST_READINESS = 0.6; TOP = 10; TOP_PER_TYPE = 3; DASHBOARD_SHOWN = 5
```

Groups and the first ten as D12 says. Ties: the higher score, then the type order of `GoalRow.type` above, then the title by the rule of `sortName` of `views/bossSearch.js` (copied into `rank.js`, since `src/shared` imports nothing of the renderer).

**The invariants** (`checkProgress(model) → [string]`, each a line for a log or a test, never for the user):
1. No leaf key stands among the met leaves of a goal and also among its unmet or unknown ones; `status` is what the leaves give.
2. A goal in `now` has every leaf met. One with an unmet or unknown leaf stands in `almost` or `later`, and its `line` is `GOAL_MISSING` (with an unmet leaf) or `GOAL_UNKNOWN` (with unknown leaves only).
3. `GOAL_MISSING` names every unmet leaf and `GOAL_UNKNOWN` every unknown one, in leaf order.
4. No done goal is listed; the pinned goal is the Slayer task's, or none.
5. The first ten hold at most three goals of one type; `top` is the ids of the first ten.
6. No reason holds a number for something not known: `REQ_MISSING`'s `have` is a level the account has; `GOAL_XP` stands only where that skill's xp is known; `GOAL_CA_POINTS` only where the account's points are known; `GOAL_SKILL` names a level the account does not have.
7. Every reason passes `checkReason`.
8. Building twice from the same input gives equal models.

### 5.7 View models and panels (task 8)

```
NextStepsView { accountId, pinned: GoalRow|null, groups: [{ id: 'now'|'almost'|'later', goals: [GoalRow] }], top: [goalId],
                order: Reason (GOAL_ORDER), notes: [Reason], sources: { quests, diaries, ca: { source, at } | null },
                counts: { now, almost, later }, missing: [datasetName] }
GoalDetail    { accountId, goal: GoalRow, panel: Panel }
Panel, by the goal's type:
  quest      { kind, requirements: leaves, toStart: [leaf key],
               items: [{ text, status: 'found'|'partial'|'notFound'|'unknown'|'text', have: number|null, need: number|null, reason }],
               enemies: [{ reason, bossKey: string|null }], start: Reason|null, rewards: [Reason], guide: Reason|null,
               length: Reason|null, ironman: Reason|null, wikiPage }
  diary      { kind, area, tier, requirements: leaves, previous: Reason|null, rewards: [{ reason, matters: Reason|null }], wikiPage }
  ca         { kind, tier, points: number|null, need: number|null, tasksKnown: boolean, notes: [Reason],
               bosses: [{ key: string|null, name, state: string|null, activityId: string|null, open: number|null, points: number|null }] }
  unlock     { kind, requirements: leaves, have: Reason, bosses: [{ key, name, activityId }], items: [{ name, price: number|null }], wikiPage }
  bossLearn, bossFarm   { kind, row: BossRow, activityId }        the view asks setup.get and travel.get itself
  slayer     { kind, activityId, monster: string|null }            the activity the Slayer view shows (task.shown)
  skill      { kind, skill, level, have: number|null, xpGap: number|null, completes: [GoalRow] }
QuestsView    { accountId, source: { source, at } | null, manual: boolean, notes: [Reason],
                rows: [{ goalId, name, page, state: 'NOT_STARTED'|'IN_PROGRESS'|'FINISHED'|null, stateFrom: 'sync'|'manual'|null,
                         members, qp, difficulty, length, guideAt: number|null, unmet: number, unknown: number, line: Reason }],
                totals: { finished: number|null, total: number, qp: number|null }, missing: [datasetName] }
DiariesView   { accountId, source, notes: [Reason],
                areas: [{ area, page, tiers: [{ tier, goalId, done: boolean|null, requirements: leaves,
                          gap: { quests: number, levels: number, xp: number|null, unknown: number }, rewards: [{ reason, matters }] }] }],
                closest: [{ area, tier, goalId, gap }], missing }
CombatView    { accountId, source, notes: [Reason], points: number|null, next: { tier, need } | null,
                tiers: [{ name, points, threshold: number|null, reached: boolean|null, completed: number|null, total: number }],
                tasksKnown: boolean, order: 'completion'|'tier',
                ready: [{ task: CaTask, boss: { key, name, state, activityId } }],
                groups: [{ key: string|null, monster, name, state: string|null, activityId: string|null,
                           tasks: [CaTask & { done: boolean|null }] }],
                missing }
```

`goalPanel(goal, catalogue, ctx)`, `questsView(…)`, `diariesView(…)` and `combatView(…)` are pure. An item line's mark comes from `ownedCounts` (amendment §17.4): "found" or "partial" where some is found, "not found" only where the pool is complete, else "unknown", as `evaluateReq` judges an item. `DiariesView.areas[].tiers[].done` is the exporter's `complete`, null without the section; `closest` is empty without it (D15). `CombatView.points` and `tiers[].reached` and `completed` are null without the `ca` section; `ready` is empty and `tasks[].done` null without the task list.

### 5.8 The sentences of progress (tasks 7 and 8; the catalogue's §9.11)

Every code below is new. `{a, b}` in a wording is a part that stands only where its optional parameter has a value; a form "for 1" exists wherever a count can be 1 (`counted()` of `reasons.js`). Numbers go through `formatNumber` unless the row says otherwise. Task 7 adds the codes of goals and requirements, task 8 those of the panels and views; each in the commit of its task, with the amendment's §9.11.

| Code | Provenance, severity | Parameters (required; optional) | Wording |
| --- | --- | --- | --- |
| `GOAL_MET` | ACCOUNT info | — | "Every requirement is met." |
| `GOAL_MISSING` | ACCOUNT block | items; more | "Missing: {items}{, and {more} more}." |
| `GOAL_UNKNOWN` | ACCOUNT info | items; more | "Not known from your sync: {items}{, and {more} more}." |
| `GOAL_LEADS_TO` | RULE info | n items | n 1: "Needed for 1 other step: {items}." else "Needed for {n} other steps, among them {items}." |
| `GOAL_REWARDS` | WIKI info | items | "The wiki lists as rewards: {items}." |
| `GOAL_ORDER` | ESTIMATE info | — | "Ordered by GearScape's estimate of how much each step leads to, how close your account is to it and how long it takes. A step whose requirements are not all met never stands under Do now." |
| `GOAL_SLAYER` | ACCOUNT info | name; amount | "You are on {a/an} {name} task{, {amount} left}. It stands first while it lasts." (the article as `ON_TASK` writes it) |
| `GOAL_SKILL` | ACCOUNT info | skill level items | "With {skill} {level}, nothing would be missing any more for {items}." |
| `GOAL_XP` | ACCOUNT info | xp skill level | "{xp} {skill} experience to go to level {level}." |
| `GOAL_CA_POINTS` | ACCOUNT info | points need tier | "You have {points} Combat Achievement points, {need} short of the {tier} tier." |
| `GOAL_NONE` | ACCOUNT info | — | "There is nothing to suggest right now: every step GearScape follows is done, or its requirements are not known." |
| `REQ_MARKED` | ACCOUNT info | text | "{text}: you marked this as done." |
| `REQ_BOOSTABLE` | WIKI info | skill boostable | true: "The wiki says {skill} may be boosted for this." false: "The wiki says {skill} cannot be boosted for this." |
| `REQ_TO_START` | WIKI info | — | "The wiki says this is needed to start the quest." |
| `QUEST_STATES_UNKNOWN` | ACCOUNT warn | — | "The sync gives no quest states for this account. They come from the Account Data Exporter plugin in RuneLite; until then you can set a quest's state by hand in Quests." |
| `QUEST_STATE_MANUAL` | ACCOUNT info | — | "You set this state by hand: the sync gives none for this quest." |
| `QUEST_ITEM` | ACCOUNT info | text status; have need | found: "{text}: {have} found in your synced bank." partial: "{text}: {have} of {need} found in your synced bank." notFound: "{text}: not found in your synced bank." unknown: "{text}: whether it is in your synced bank is not known." |
| `QUEST_ITEM_TEXT` | WIKI info | text | "{text}" |
| `QUEST_ENEMY` | WIKI info | text | "{text}" |
| `QUEST_START` | WIKI info | text | "Start: {text}." |
| `QUEST_LENGTH` | WIKI info | difficulty length | "Difficulty {difficulty}, length {length}, as the wiki gives them." |
| `QUEST_GUIDE` | WIKI info | at total | "Number {at} of {total} in the wiki's Optimal quest guide." |
| `QUEST_NOT_IN_GUIDE` | WIKI info | — | "The wiki's Optimal quest guide does not list this quest." |
| `QUEST_IRONMAN` | WIKI info | text | "For ironmen the wiki notes: {text}" (shown for the ironman modes only) |
| `DIARY_UNKNOWN` | ACCOUNT warn | — | "Which diary tiers are done is not known: they come from the Account Data Exporter plugin in RuneLite." |
| `DIARY_TIERS_ONLY` | RULE info | — | "The Account Data Exporter sends which tiers are done, not which tasks, so GearScape shows what each tier needs and not the tasks you have done." |
| `DIARY_LEVELS_NOTE` | WIKI info | — | "The wiki's levels for a tier include those its quests need." |
| `DIARY_CLOSEST` | RULE info | — | "Closest for your account: the tiers not done with the fewest quests, then the least experience and the fewest levels still missing." |
| `DIARY_GAP` | ACCOUNT info | quests levels; xp | "Still missing: {quests} quests and {levels} levels{, {xp} experience in all}." (forms for 1 and 0 of each part; a part of 0 is left out) |
| `DIARY_PREVIOUS` | WIKI info | tiers | "The wiki says a tier's rewards can be claimed only once the tiers before it are done. Not done yet: {tiers}." |
| `DIARY_REWARD` | WIKI info | text | "{text}" |
| `DIARY_REWARD_MILESTONE` | RULE info | milestone | "This unlocks {milestone}, one of the milestones Next steps follows." |
| `DIARY_REWARD_TRAVEL` | RULE info | item | "{item} is one of the ways to travel that Getting there can suggest." |
| `CA_UNKNOWN` | ACCOUNT warn | — | "Combat Achievements are not known: they come from the Account Data Exporter plugin in RuneLite." |
| `CA_TASKS_OFF` | RULE warn | — | "The Account Data Exporter sends which Combat Achievement tasks are done only while its option “Combat achievement task list” is on. Turn it on in the plugin's settings in RuneLite, and GearScape shows which tasks are left." |
| `CA_POINTS` | ACCOUNT info | points | "You have {points} Combat Achievement points." |
| `CA_NEXT` | ACCOUNT info | need tier | "{need} more for the {tier} tier." |
| `CA_ALL` | ACCOUNT info | — | "Every tier is reached." |
| `CA_THRESHOLD_UNKNOWN` | RULE info | tier | "GearScape could not read from the wiki how many points the {tier} tier needs." |
| `CA_POINTS_RULE` | WIKI info | easy medium hard elite master grandmaster | "The wiki gives each task points by its tier: Easy {easy}, Medium {medium}, Hard {hard}, Elite {elite}, Master {master}, Grandmaster {grandmaster}." |
| `CA_GROUP_LEFT` | ACCOUNT info | n points | "{n} tasks left here, worth {points} points." |
| `CA_GROUP_UNKNOWN` | ACCOUNT info | n | "{n} tasks here; which of them are done is not known." |
| `CA_COMPLETION` | WIKI info | pct | "The wiki says {pct}% of the players it counts have done this task." (`pct` with one decimal) |
| `CA_ORDER` | RULE info | order | completion: "Most commonly completed first, by the wiki's figures." tier: "Easiest tier first, then in the wiki's order: GearScape has no figure of how often players complete these tasks." |
| `CA_NO_SETUP` | RULE info | monster | "GearScape has no setup for {monster}." |
| `MILESTONE_HAVE` | ACCOUNT info | how | found: "Found in your synced bank." quest: "Your account has done what gives it." slayer: "The Slayer reward shop shows it bought." marked: "You marked this as done." |
| `MILESTONE_NOT_KNOWN` | ACCOUNT info | — | "Whether your account has this is not known: the sync does not say. Mark it if you have it." |

The lists of `GOAL_MISSING` and `GOAL_UNKNOWN` hold `describeReq()` of each leaf, in leaf order; a row passes at most three and the count of the rest in `more`; the panel lists every leaf with its `reqReason()`. The existing `EXPERIENCE`, `EXPERIENCE_NONE` and `GP_GUIDE` stand on boss goals as on the boss list.

### 5.9 The main process (task 9)

**Engines** (`createEngines()` returns besides what it returns now):

```
progress(accountId)          → NextStepsView | null      null: no such account
goal(accountId, goalId)      → GoalDetail | null          null: no such account, or no such goal
quests(accountId)            → QuestsView | null
diaries(accountId)           → DiariesView | null
combat(accountId)            → CombatView | null
questKnown(name)             → boolean                    the quests dataset has a quest of that name (sameQuest)
```

They read `LIST_DATASETS`, `quests`, `quest-list` and `progress-pages` (and `prices` for a milestone panel's item prices). The progress catalogue is kept per set of fetch times; the progress build of an account under the key of D20, on its account build (`built.progress`), with the boss rows from `rowsOf(built)` and the task from `built.task`; a build yields between goal types. A goal panel of a boss or of the Slayer task carries the activity id; the view asks `setup.get` and `travel.get` as the Bosses and Slayer views do.

**The exporter** (D9): `quests.questPoints`, a whole number of at least 0, gives a section `questPoints: { value: { points } }` from the exporter; `SECTION_SOURCES.questPoints = ['exporter']`; `DATA_SECTIONS` of the engines gains it.

**The account store** (D10): `setQuest(id, name, state) → account | null`: `state` one of the three states stores `manual.quests[name]`, `null` removes it; a name of 1 to 120 characters without control characters; at most 400 entries (a TypeError past it, nothing stored); the same object where nothing changes.

**IPC** (D21):

| Channel | Argument | Answer |
| --- | --- | --- |
| `gs:progress:next` | none | `engines.progress(active)` or null |
| `gs:progress:goal` | `{ goalId }`: `^(?:quest\|diary\|ca\|unlock\|learn\|farm\|skill):[a-z0-9 :'(),.&/-]{1,160}$` or `slayer:current` | `engines.goal(active, goalId)` or null |
| `gs:progress:quests`, `gs:progress:diaries`, `gs:progress:combat` | none | the view or null |
| `gs:account:setQuest` | `{ accountId, name, state }` | `manual.quests` after the change; null and nothing stored where the account is not the active one or `engines.questKnown(name)` is false |

`gs:account:setUnlock` is unchanged; `isUnlockId` now takes `progress:` ids.

**Preload**: `progress: { next(), goal(goalId), quests(), diaries(), combat() }`; `account.setQuest(name, state, accountId)`.

### 5.10 The renderer (tasks 10 and 11)

Every view keeps the contract `test/renderer/views/index.test.js` holds (id, title, `reloadOn`, `load`, pure `render`, `actions`, `inputs`, `crumb`, `home`, `smoke`).

| View | id, title | `load(api)` | State | Draws |
| --- | --- | --- | --- | --- |
| Next steps | `next`, "Next steps" | `progress.next()`; with a goal open `progress.goal(id)`, and for a boss or the Slayer task `setup.get(activityId, null, options)` and `travel.get(...)`, each in its own try | `goal`, `shown` (per group, how many rows), the setup panel's state | The pinned task, "Do now", "Almost there", "Longer term" with ten rows each and "Show more", `GOAL_ORDER` quietly under the title, the notes; a goal's page (crumb "Next steps › <title>"): its line, leads and rewards, then "What do I need" (5.7) |
| Quests | `quests`, "Quests" | `progress.quests()`; with a quest open `progress.goal('quest:<slug>')` | `quest`, `order` ('guide', 'name', 'state'), `filter` ('open', 'all') | The totals (finished, quest points: "not known" where null), the notes, the rows; a state select (Not started, In progress, Finished, Not set) beside a quest the sync gives no state for, which calls `account.setQuest`; a quest's page as a goal's |
| Achievement Diaries | `diaries`, "Achievement Diaries" | `progress.diaries()`; with a tier open `progress.goal('diary:…')` | `tier`, the folds of the areas | `DIARY_TIERS_ONLY`, the notes, "Closest" (up to five tiers with their gaps), then the twelve areas, each a fold with its four tiers: done, the requirement lines with their marks, the rewards that matter and a fold of the rest |
| Combat Achievements | `combat`, "Combat Achievements" | `progress.combat()` | the folds of the groups | The points and the next tier (or "not known"), the six tiers, `CA_POINTS_RULE`, the notes (`CA_TASKS_OFF`), "Open tasks at bosses you are ready for" in `CA_ORDER`'s order, each with "Setup", which opens the boss in the Bosses view (`openBossPatch`), then every group with its tasks |
| Dashboard | — | adds `progress.next()` as a part of its own | — | The card "Next steps" (D23) |

Components: `goalRow(goal, now)` (the title opens the goal; a quiet type label; the line; leads quietly), `reqLines(leaves, now)` (each leaf's reason line, "I have this" or "Undo" beside a markable leaf: `data-action="progress-mark"` with the mark's id, which only an id of the leaves on screen passes), `goalPanel(detail, { setup, travel }, state)` (by panel kind; for a boss and the Slayer task the setup panel of `components/setupPanel.js` and the card of `components/gettingThere.js`, so every action of those components is defined by the Next steps view as the Bosses view defines them). `FOLDS` gains `goalGroup`, `diaryArea`, `diaryRewards`, `caGroup`. `NAV_GROUPS` and the icons as D22; the slide of the bar in `theme.css` up to the sixteenth item.

### 5.11 The smoke run (task 12)

`testAccount('mid', now, { slayer, progress: 'full' })` for the seeded account; the profile holds the four progress datasets made from the fixtures by `datasetValues()`. `seededRunProblems` adds `progressProblems(engines, accountId)`: a NextStepsView with goals in at least two groups and `checkProgress` empty; a GoalDetail for the first goal of each type present, whose panel's kind is the goal's type; a QuestsView with every fixture quest and the two left open as not finished; a DiariesView with the four fixture areas; a CombatView whose points equal those of `sections.json` worked out by hand and with `tasksKnown` true. Each view's `smoke(getContext)` opens what D27 names and logs one `console.error` line where the page does not show it (the setup panel and the Getting there card on a boss goal's page; the item lines on a quest's page; the tier lines of an open area; the list of open tasks), which fails the run.

### 5.12 Verification (task 12)

`scripts/dry-run-progress.mjs` exports `PROGRESS_FORMS`, `PROGRESS_BUDGETS_MS`, `PROGRESS_GOLDEN`, `progressRuns(bankName)`, `measureProgressPass(engines, store, input)`, `progressCheck(view, form, data)`, `progressReportLines(stats)`, `progressVerdict(stats)`.

| Form | The account |
| --- | --- |
| `full` | `testAccount(bank, at, { progress: 'full' })`: skills, bank, quests, diaries, Combat Achievements with the task list, no Slayer task |
| `tiersOnly` | as `full`, Combat Achievements without the task list |
| `noExporter` | skills from the hiscores (with xp), the bank from Quest Helper; no quests, diaries or Combat Achievements |
| `manual` | as `noExporter`, with twelve quests set by hand (`manual.quests`) and three marks `progress:` |
| `fresh` | skills from the hiscores alone: no bank, no quests, nothing else |

For each bank and form: `progress()`, `quests()`, `diaries()`, `combat()`, `goal()` for every goal of the first ten and the first twenty of each group and one goal of each type; then the account stored again with more experience in three skills, and `progress()` again.

Its own check (D26) reads the account's sections and the seeded datasets itself; it imports nothing of `src/shared/requirements/evaluate.js`, `src/shared/progress/goals.js` or `rank.js` (a test reads the script's imports as text). Faults:

- `threw`: an engines call that threw.
- `contradiction`: a leaf key among a goal's met leaves and also among its unmet or unknown ones; a goal's `status` that its leaves do not give.
- `statusDiffers`: a leaf of kind `skill`, `combat`, `quest`, `diary`, `qp` or `ca` whose status differs from the check's own evaluation of it.
- `unmetUnsaid`: a goal with a leaf unmet by the check's own evaluation whose `line` is not `GOAL_MISSING` naming it (by `describeReq`'s words, which the check builds itself for those six kinds).
- `nowWithGap`: a goal in `now` with a leaf the check finds unmet or not known.
- `doneListed`: a listed goal the check finds done (a quest finished, a tier done, the Combat Achievement tier reached).
- `numberForUnknown`: a number shown for a section the form leaves out: without `ca`, a `CA_POINTS`, `CA_NEXT`, `GOAL_CA_POINTS` or `CA_GROUP_LEFT`, a `points` or `completed` that is not null; without quests and manual states, `totals.finished` or `totals.qp` not null, or a `qp` leaf met or unmet that the check finds not known; without diaries, a `done` not null or a `closest` entry; a `GOAL_XP` whose `xp` is not the check's own; a `REQ_MISSING` whose `have` is not the account's level; any number 0 where the check's own value is not known.
- `typeCap`: more than three goals of one type in the first ten.
- `notDeterministic`: two calls with the same input that answer differently.
- `golden`: a goal of `PROGRESS_GOLDEN` whose leaves differ from the tree worked out by hand (three quests, two diary tiers, one milestone; the saved pages and the trees in the task's test, with the working).

Budgets (`PROGRESS_BUDGETS_MS`): the first `progress()` of a form 2,500 (it builds the boss rows), a `progress()` again with nothing changed 50, after the new sync 150, a `goal()` 50, `quests()` 100, `diaries()` 50, `combat()` 100.

Report lines, counts and times only, one `<label>: <number>` per line, never a name: runs, goals listed, goals by group and by type, panels built, leaves checked, each fault ("progress calls that threw", "progress contradictions", "progress leaves that differ", "progress unmet leaves unsaid", "progress goals in now with a gap", "progress done goals listed", "progress numbers for an unknown", "progress first ten over the cap", "progress answers that differ", "progress golden lines that differ"), golden lines checked, the slowest of each call, the pass. The verdict fails on any fault, a request attempted, a budget exceeded, and a pass with no golden line checked.

---

## 6. Review Focus

The failure modes a user of this work would meet. Each is pinned to the task that must test it.

| # | Failure | Task | Test that must exist |
| --- | --- | --- | --- |
| R1 | At kept 0 the weapon is still worn over the limit while a listed found weapon costs the limit or less, or a fill is worn though a listed weapon is found, or the dearer of two listed weapons over the limit is worn. | 1 | `wilderness: at kept 0 Vet'ion wears the best-ranked listed weapon found under the limit`; `… with every listed weapon over the limit the one that costs least is worn with RISK_WEAPON_UNKEPT of the role cheapest`; invariant 8; the dry run's `weaponOverLimit` |
| R2 | At kept 1 or more the weapon is swapped for its price after all, or the golden lines change. | 1 | `wilderness: at kept 1, 3 and 4 the weapon is today's`; the three golden lines unchanged |
| R3 | Ammunition of which 100 cost more than the limit is brought while a listed found one costs the limit or less; an unpriced copy is taken as cheap; a blessing is held to the stack rule. | 1 | `wilderness: dear bolts give way to found bolts within the limit`; `… an unpriced copy is passed over with SKIP_RISK_AMMO`; `… a blessing is judged as before`; invariant 3; `ammoOverLimit` |
| R4 | A task read from RuneLite's config whose location names the Wilderness gets no rule; a task elsewhere gets it; a sentence says Krystilia assigned a task whose master is not known. | 1 | `engines: a task with the location "Wilderness" and no master gets the profile of zone task …`; `buildSetup: WILDERNESS_TASK of the form location`; `travel: the fold of a task without a master names none` |
| R5 | The progress data is built on the scratch copies, a request goes past the cap or unlogged, a test reads `SAVED`, a fixture cannot be cut again. | 2 | `fetch-3b: …` (five tests); `fixtures: …`; the shell rule that no test reads the saved folder |
| R6 | A quest's requirements are wrong: a prerequisite two levels down read as direct (so the tree doubles), "not boostable" or "required to start" lost, the eleven "Full guide" rows read as quests, a subquest unmatched with the exporter's name. | 3 | `quests: Dragon Slayer II's tree as worked out by hand`; `… only the direct prerequisites`; `… Recipe for Disaster/Full guide is no quest`; `… a subquest's name`; the golden quests of the dry run |
| R7 | A diary tier's requirements are those of another tier, its boostable notes or its additional lines are lost, an area's name does not match the exporter's. | 4 | `diaries: the four tiers of each fixture page as worked out by hand`; `… Kourend & Kebos is the exporter's name`; the golden tiers of the dry run |
| R8 | Combat Achievement points come from the task list only, a threshold is typed or invented (the Grandmaster one above all), tasks are joined by id. | 4, 7 | `combat: the points of the exporter fixture`; `… a threshold the page does not give is null`; `… joined by name and tier`; `evaluate: ca without a threshold is not known` |
| R9 | A dataset that changed shape is taken, or a good one refused; a cached copy without the new fields is read as current. | 5 | `progressSources: …` refusals; `index: the three datasets are registered with their ttl` |
| R10 | A milestone is shown whose leaves no quote backs, or whose quote is not on its page; a milestone the user has is called missing because the sync cannot see it. | 6, 7 | `milestones: each kind of problem is found on a doctored row`; `goals: a milestone whose have is not known is not known, with its mark` |
| R11 | Unknown shown as unmet or as 0: quest points with a finished quest the list lacks, a `ca` leaf without the section, a manual leaf as "Missing". | 7 | `evaluate: qp bounds …` (four cases); `evaluate: ca …`; `evaluate: manual is met only by its mark` |
| R12 | A goal stands under "Do now" with a requirement unmet or not known; a goal's missing list contradicts its met list; an unmet requirement goes unsaid. | 7, 12 | `rank: a goal with an unknown leaf is never in now`; `check: invariants 1 to 3 fail on doctored models`; the dry run's `nowWithGap`, `contradiction`, `unmetUnsaid` |
| R13 | A done goal is listed; a quest set finished by hand is listed; a state set by hand outweighs the sync's. | 7, 9 | `goals: no finished quest is a listed goal`; `engines: a state set by hand does not change a quest the sync names`; `doneListed` |
| R14 | The first ten are ten quests; the Slayer task is scored or missing while a task is on. | 7 | `rank: the first ten hold at most three of one type`; `rank: the Slayer task is pinned and unscored` |
| R15 | A skill goal names a level that changes nothing, or a level the account has. | 7 | `goals: a skill goal is the last missing leaf of every goal it names`; invariant 6 |
| R16 | An item a quest needs is called "not found" while the bank alone is known; the need of "8 oak planks" is read as 1. | 8 | `panels: an item line is not known while the inventory is not`; `… the leading number is the need` |
| R17 | Diaries: tiers called done or closest while the sync gives no diaries; "tiers only" not said; a reward said to matter for a reason GearScape does not follow. | 8 | `diariesView: without diaries no tier is done and none is closest`; `… DIARY_TIERS_ONLY stands`; `… a reward matters by a milestone or a transport only` |
| R18 | Combat Achievements: open tasks listed without the task list; the order said to be by completion where no figure is read; the setup way opens another boss. | 8, 11 | `combatView: without the task list ready is empty and CA_TASKS_OFF stands`; `… order tier says why`; `combat view: Setup opens the boss of the row` |
| R19 | Progress is rebuilt on every sync whatever changed, or not rebuilt after the experience changed. | 9 | `engines: the same NextStepsView while nothing a goal reads changed; a new one after more experience` |
| R20 | IPC: an argument of another form reaches the engines; `setQuest` writes for an account that is not on screen, for a quest the dataset does not have, or for a quest the sync names. | 9 | `ipc: …` refusals; `ipc: setQuest answers null for another account and for an unknown quest`; `quests view: no state select beside a quest the sync names` |
| R21 | A sentence composed outside the catalogue (a gap, a count, a tier), a sentence that says "you own", a provenance that is not what the sentence states (the order as RULE, a reward as ACCOUNT). | 7, 8, 10, 11 | `reasons: the codes of 5.8 read as written, with their provenance`; `next view: every sentence is a reason line`; the shell check |
| R22 | A boss goal's page draws another setup than the Bosses view would (another mode, variant or task switch), or loses the Getting there card, or a fault in one hides the other. | 10 | `next view: a boss goal draws setupPanel and gettingThere from setup.get and travel.get, each in its own try` |
| R23 | The rail breaks past twelve items, or the bar stands at the wrong entry. | 10 | `frame: the groups of D22`; `theme: the slide is written up to sixteen items` |
| R24 | Marking "I have this", setting a quest's state or opening a fold animates the view or loses the keyboard focus. | 10, 11 | the motion and focus tests of `views/index.test.js` over the new samples |
| R25 | The progress pass checks the code against itself. | 12 | `dry run: the progress check fails on each of its faults` (doctored views); `… imports nothing of evaluate.js, goals.js or rank.js`; the golden table |
| R26 | A test, a smoke run, the dry run or a dev script but `fetch-3b.mjs` talks to the wiki. | 2, 12 | the seeded smoke reports zero outbound requests; the dry run prints "requests attempted: 0"; `fetch-3b: sends nothing without --yes` |

---

## 7. Tasks

Twelve tasks, in an order where each needs only earlier ones. The cuts follow the rule of the earlier plans: one sitting, at most about eight source files, no mix of data curation and logic. The Wilderness rulings come first; then the data (saved and cut), the readers, the datasets, the curated table, the goals, the panels and view models, the main process, the views, and the verification.

Every task ends with the same checks, not repeated below:

```
npx vitest run      → every test file passes; the count only rises
npm run smoke       → SMOKE OK
git diff --check    → clean
git status --short  → clean after the commit
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge   → OK (from task 12 with the progress pass)
```

`npm run package` with the packaged `GearScape.exe --smoke` is run in tasks 1, 5, 9, 10, 11 and 12, where the bundle or a dataset changes.

In the test lists **early**, **mid**, **late** and **edge** are the four banks of `test/fixtures/setup/banks.json`; "a page" is the fixture page of that title; the forms are those of 5.12.

---

### Task 1 — The Wilderness rulings

**Files**
- Modify: `src/shared/setup/select.js` (`weaponOfRule`, `pickAmmo`, `ammoRisk`, `finishRisk`), `src/shared/setup/reasons.js` (the rows of 5.1), `src/shared/setup/buildSetup.js` (`checkSetup` risk 3 and 8, the zone line), `src/shared/slayer/taskName.js` (`namesWilderness`), `src/shared/travel/travel.js`, `src/main/engines.js` (`taskFacts`), `scripts/dry-run-wilderness.mjs`; the Wilderness spec (§5.6 steps 3, 9 and 13, §6, §7.9, §11 rows 11 to 15, Appendix F.11 to F.13), the Wilderness plan (10.2 "What stays open": Q1 to Q5 ruled, with a pointer to this plan), the amendment (§20.2, the row of the Wilderness plan's questions)
- Test: `test/shared/setup/wilderness.test.js`, `test/shared/setup/wildernessSetup.test.js`, `test/shared/setup/reasons.test.js`, `test/shared/setup/invariants.test.js`, `test/shared/slayer/taskName.test.js`, `test/shared/travel/travel.test.js`, `test/main/engines.test.js`, `test/scripts/dryRunWilderness.test.js`

**Interfaces**
- Consumes: the walk of `select.js` as built (`planRisk`, `runRisk`, `pickWeapon`, `vetoOf`, `candidatesOf`, `cheaperWeapon`, `AMMO_STACK`), `riskOf`, `isWearable`, `isCheap`, `tradeOfId`.
- Produces: 5.1.

**Behaviour**
1. **The weapon at kept 0** (D1) as 5.1 writes it. `planRisk` makes no keeper at kept 0 as today; `runRisk` asks `weaponOfRule` with the kept setting; `finishRisk` does not ask `cheaperWeapon()` at kept 0.
2. **The ammunition** (D2) as 5.1 writes it, in `pickAmmo` where the rule runs. `ammoRisk()` gives `RISK_AMMO` with `over` where the pick's 100 cost more than the limit, `cheaper` as today.
3. **The sentences** of 5.1, each with its catalogue test and its row of W§6.
4. **The invariants** 3 and 8 of `checkSetup` as 5.1 writes them.
5. **The task facts** (D3): `namesWilderness` in `taskName.js`, `taskFacts().wilderness` by master or location, `travel.js` reading the same function and passing the master it has or none.
6. **The dry run's own check**: `weaponOverLimit` and `ammoOverLimit` (5.1), with its own reading of the variant's lists and the bank, and the pass's settings unchanged (kept 0 is among the 17 settings it runs).
7. **The documents** of the file list: what the rulings decided, as the code now does it.

**Tests to write first**
- `wilderness: at kept 0 Vet'ion (mid) wears the best-ranked listed weapon found under the limit, and every listed copy over it is passed over with SKIP_RISK_LIMIT` — the weapon and its loss worked out from the fixture page and the price slice beside the assertion.
- `wilderness: at kept 0 with every listed weapon found over the limit the one that costs least is worn, with RISK_WEAPON_UNKEPT of the role cheapest` — a bank made for the test with two listed weapons of the page, both over the limit.
- `wilderness: at kept 0 with no listed weapon found the fill is chosen among what is cheap`.
- `wilderness: at kept 1, 3 and 4 the weapon is today's` — S1, S9 and the kept-1 setup of the fixtures, picks equal to those before the task.
- `wilderness: at kept 0 a weapon slot a row of required items locks wears the row's cheap found entry` — a call made for the test with a weapon row.
- `wilderness: dear bolts give way to found bolts within the limit` — the King Black Dragon page with a bank made for the test holding a crossbow, Diamond dragon bolts (e) and Diamond bolts (e) (the stack prices worked out from the slice).
- `wilderness: with only dear ammunition found the one whose 100 cost least is picked, with RISK_AMMO over`.
- `wilderness: an unpriced ammunition is passed over with SKIP_RISK_AMMO without gp; with none priced RISK_AMMO_NO_PRICE stands on today's pick`.
- `wilderness: a blessing in the ammunition slot is judged as before`; `… the ammunition rule does not run with the switch off or without prices`.
- `reasons: the forms of 5.1 read as written`.
- `invariants: risk 3 fails on 100 bolts over the limit where cheap listed ones are found; risk 8 fails on a weapon over the limit at kept 0 where a cheap listed one is found, and passes the role cheapest where none is`.
- `taskName: namesWilderness finds the word Wilderness and nothing else` — "Wilderness", "the Wilderness", "Wilderness Slayer Cave" yes; "Wildernessy", null, a number no.
- `engines: a task from RuneLite's config with the location "Wilderness" and no master gets the profile of zone task; the location "Taverley Dungeon" none; a Krystilia task from the exporter as before` (replaces the test that pinned D18 of the Wilderness plan).
- `buildSetup: WILDERNESS_TASK of the form location on a task without a master`; `travel: the Wilderness fold of a task without a master names no master`.
- `dry run: weaponOverLimit and ammoOverLimit fail on a doctored view each`.

**Acceptance**
```
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge   → OK, every Wilderness fault 0, the three golden lines as before
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a              → 0 problems
```
The report says, per bank, how many setups at kept 0 wear another weapon than before the task and how many setups bring other ammunition, with one example of each (boss, variant, the two items). Seen to fail once, then put back: with the cheap walk of step 1 taken out, the mid bank's pass prints "wilderness weapons over the limit" above 0; with the veto of step 2 taken out, "wilderness ammunition over the limit" above 0.

**Commit.** `feat: hold the weapon to the limit when nothing is kept and the ammunition for 100 pieces, and treat a task for a place in the Wilderness as a Wilderness task`

---

### Task 2 — The saved progress data and the fixtures

**Files**
- Create: `scripts/data/fetch-3b.mjs`, `scripts/data/milestone-pages.json` (the titles of R5 and R6: the research's fifty and the pages D17 names), `scripts/fixtures/cut-progress-fixtures.mjs`, `test/fixtures/progress/*` (5.2, and `unlockable-content.wiki.txt`, the saved page, for task 6's tests), `test/shared/progress/data.js`; outside the repository `E:\Koding\gearscape-saved-2a\stage-3b\README.md` and the answers under `stage-3b\data`
- Modify: `scripts/data/saved.mjs`, `scripts/fixtures/setup-extra-names.json` and the setup slices it cuts again (the items of the fixture quests), `scripts/smoke-profile.mjs` (`testAccount`'s option `progress`), `test/fixtures/setup/README.md`; the amendment (a new §3.9 "Progress pages and buckets": the requests, then their measured bytes)
- Test: `test/scripts/fetch3b.test.js`, `test/shared/progress/fixtures.test.js`, `test/scripts/smokeProfile.test.js`, `test/shared/setup/fixtures.test.js`

**Interfaces**
- Consumes: `src/main/wiki/api.js` (`pagesUrl`, `bucketUrl`, `bucketSelect`, `WIKI_HOST`), the shape of `fetch-getting-there.mjs`.
- Produces: 5.2.

**Behaviour**
1. **The folder.** `SAVED\stage-3b\data` and a README saying what it is, made by hand before the first run.
2. **The script** as 5.2 writes it: steps, printing without `--yes`, the cap, the log, the refusals.
3. **The runs**, in the order of 2.3. After R1 the task reads the wikitext of "Combat Achievements/All tasks" and says in its report where the page's completion figures come from: a template or a module on `oldschool.runescape.wiki` (then `--step completion --titles` with those titles), a script that asks `sync.runescape.wiki` or nothing (then nothing is fetched: D16, Q2). Where R1's `Bucket:Combat achievement` names a field beyond the saved ones, `--step completion` asks for the bucket with every field.
4. **`saved.mjs`** reads the folder (5.2); nothing in it fetches.
5. **The cutter** writes `test/fixtures/progress` (D25); the setup slices are cut again with the items of the fixture quests (`setup-extra-names.json`), and every earlier fixture test still passes.
6. **`sections.json`** and `testAccount`'s option `progress` (5.2). With `progress: 'none'` the account is today's, so no earlier run changes.

**Tests to write first**
- `fetch-3b: prints what it would send and sends nothing without --yes`; `… refuses a .runelite folder and a root without stage-3b/data`; `… sends nothing while the log holds 30 requests`; `… writes no file for an answer with an error field, an HTTP error or a title without a revision`; `… asks no file again that exists`; `… sends the URLs api.js builds, with the dev User-Agent` (a fake fetch that records).
- `fixtures: four diary pages, each with its header line and four tabs`; `… the quest rows hold every quest the fixture quests and diary pages name as a prerequisite` (the links under "Completion of the following quests" and in the "Quest requirements" tables, read by a regex of the test); `… the Combat Achievement rows are 655`; `… sections.json has the four banks, twelve areas each, and task ids of the rows`.
- `smoke profile: testAccount with progress 'none' is today's account; 'full' adds diaries and ca with tasks; 'tiersOnly' ca without tasks`.

**Acceptance**
```
node scripts/data/fetch-3b.mjs --saved E:\Koding\gearscape-saved-2a --step pages        → prints R1 and sends nothing
node scripts/data/fetch-3b.mjs --saved E:\Koding\gearscape-saved-2a --step pages --yes  → … (each step in turn)
node scripts/fixtures/cut-progress-fixtures.mjs --saved E:\Koding\gearscape-saved-2a     → writes test/fixtures/progress
```
The report lists every request with its bytes (from the log), the count against the cap, the finding about the completion figures, and what of 2.4 the saved answers contradict; the amendment's §3.9 carries the same.

**Commit.** `data: save the diary pages, the quest guide, the quests with their items and the quest list, and cut the progress fixtures`

---

### Task 3 — The quests, the quest list and the Optimal quest guide

**Files**
- Create: `src/shared/requirements/wikiReq.js`, `src/shared/progress/quests.js`, `src/shared/progress/questGuide.js`
- Modify: `src/shared/bosses/bossPage.js` (imports the line grammar)
- Test: `test/shared/requirements/wikiReq.test.js`, `test/shared/progress/quests.test.js`, `test/shared/progress/questGuide.test.js`; `test/shared/bosses/bossPage.test.js` passes unchanged

**Interfaces**
- Consumes: `topLevel`, `plainText`, `stripInert` of `setup/wikitext.js`; `scpOf` of `bossPage.js` (moves with the grammar); `questKey` and `sameQuest` of `evaluate.js`; the fixtures of task 2.
- Produces: 5.3 (`wikiReq.js`, `quests.js`, `questGuide.js`).

**Behaviour**
1. **The grammar moves** (D7): `lineReq` and `linesReq` hold what `bossPage.js` reads a line with; the Boss page reads every row as before.
2. **The quest rows** as 5.3 writes them, against the saved answer of R2: the spans of the requirements (skills, quest points, combat level) with the two flags of their titles; the prerequisite quests one bullet level below "Completion of the following quests" and no deeper (the deeper levels repeat the closure); started quests where the line says so; every other line a manual leaf; the bullets of the items with their need; the enemies; the start and the ironman notes as plain text. One entry per page; "Full guide" pages are no quest.
3. **The quest list** (R3): the rows of the rendered tables (name, members, quest points, number), matched to the entries by `questKey`.
4. **The guide** and **the notable unlocks** as 5.3 writes them.

**Tests to write first**
- `wikiReq: every row of the fixture Boss page reads as before the move` (the parsed rows equal, a snapshot taken before the move).
- `wikiReq: {{SCP|Quest}} Completion of [[X]] is X completed, "Started [[X]]" X started, and a line it does not know is manual`.
- `quests: Dragon Slayer II's requirements as worked out by hand from the fixture row` — each level with its flags, the quest points, the direct quests; the working beside the assertion.
- `quests: only the direct prerequisites are read` (a quest whose bullets go three levels deep).
- `quests: the rows of Recipe for Disaster/Full guide are no quest, and a subquest is named "Recipe for Disaster - Freeing Evil Dave"`.
- `quests: "8 [[oak plank]]s" needs 8, "A [[pickaxe]]" needs 1, a bullet without a link is text`.
- `quests: a row without requirements, and one whose spans are malformed, give a problem and no throw`.
- `quests: the quest list gives the fixture quests' points and members as worked out by hand`.
- `questGuide: the rows in the guide's order, with their experience and the training markers before them`; `… an "Unlock:" row is of kind unlock`; `… a notable unlock written "Starting [[X]]" is partial`.

**Acceptance** — a throwaway count over `SAVED` in the session scratch folder, reported: quests read, problems, prerequisite names that match no entry, quests of the exporter's names in the repository's fixtures that match no entry.

**Commit.** `feat: read the quests, the quest list and the Optimal quest guide, with one grammar for requirement lines`

---

### Task 4 — The diary pages and the Combat Achievements

**Files**
- Create: `src/shared/progress/diaries.js`, `src/shared/progress/combat.js`
- Test: `test/shared/progress/diaries.test.js`, `test/shared/progress/combat.test.js`

**Interfaces**
- Consumes: `lineReq`, `linesReq` (task 3); `findTemplates`, `tabAt`, `headingPathAt` of `setup/wikitext.js`; `wikiTables` of `bosses/wikiTable.js`; the fixtures of task 2.
- Produces: 5.3 (`diaries.js`, `combat.js`).

**Behaviour**
1. **A diary page** as 5.3 writes it, against the saved answers of R1: the tier of each tab of the overview, its DiarySkillStats (skills, `Combat`, `Quest`; `Total` is no requirement), its quest table and its additional lines through `lineReq`; the task count and the rewards of each tier's section. An area's name is the page title without " Diary", which is how the exporter names it ("Kourend & Kebos").
2. **The Combat Achievements page**: the six tiers with the points of a task and the points the tier needs, as the page writes them; a tier whose threshold the page does not give has `threshold: null`, never one worked out from sums.
3. **The tasks** with their monster, type and words; completion from R7's reader where task 2 saved it, else null.
4. **`caPoints`** and **`joinTasks`** as 5.3 writes them.

**Tests to write first**
- `diaries: the four tiers of Western Provinces as worked out by hand from the fixture page` — levels, the not-boostable notes, the quests, the additional line as manual; then the same for one tier of each of the three other pages.
- `diaries: the area of "Kourend & Kebos Diary" is "Kourend & Kebos", as findDiary of the exporter fixture finds it`.
- `diaries: each tier's rewards are its own section's bullets`; `… a page without the overview gives a problem and no area`.
- `combat: the six tiers of the fixture page, their points and thresholds as the page writes them`; `… a threshold the page does not give is null`.
- `combat: 655 tasks with monster, type and words; completion null without R7`.
- `combat: the points of the exporter fixture are 33 × 1 + 12 × 2 + 3 × 3 = 66, with or without its task list`; `… null without the section or without the tiers`.
- `combat: tasks are joined by name and tier, a task of the same id and another name is not joined`.

**Acceptance** — a throwaway count over `SAVED`, reported: areas read, tiers read, levels and quests per tier, Combat Achievement tiers and their thresholds against R4's globals and against the bucket's sums by tier.

**Commit.** `feat: read the diary pages and the Combat Achievements tiers and tasks`

---

### Task 5 — The progress datasets and the catalogue

**Files**
- Create: `src/main/wiki/progressSources.js`, `src/shared/progress/catalogue.js`
- Modify: `src/main/wiki/bossSources.js` (`loadCombatAchievements`: `task`, `type`), `src/main/wiki/index.js` (`DATASETS`), `scripts/data/seed-cache.mjs`, `scripts/data/check-parsers.mjs`, `scripts/smoke-profile.mjs` (`fixtureRaw` with the progress fixtures), `src/renderer/datasetLabels.js`, `test/main/wiki/fakeWiki.js`
- Test: `test/main/wiki/progressSources.test.js`, `test/main/wiki/bossSources.test.js`, `test/main/wiki/index.test.js`, `test/shared/progress/catalogue.test.js`, `test/scripts/smokeProfile.test.js`, `test/scripts/checkParsers.test.js`, `test/renderer/datasetLabels.test.js`

**Interfaces**
- Consumes: `fetchPages`, `bucketAll`, `bucketSelect` of `api.js`; the revision check of `gearTables.js`; tasks 3 and 4.
- Produces: 5.4.

**Behaviour**
1. **The loaders** as 5.4 writes them, each refusing what 5.4 says (a `WikiError` of kind `invalid`, so the last good copy stays and the retry waits an hour).
2. **The registry** gains the three datasets; `combat-achievements` keeps its rows' old fields and adds `task` and `type`.
3. **The seed** of the dry run and of the smoke profile: `datasetValues()` makes the four datasets from the saved data, and from the fixtures with `slices: true`.
4. **`check-parsers.mjs`** runs the readers over the saved data and prints, as counts: quests, quests with a problem, prerequisites without an entry, quests with quest points, diary areas and tiers, guide rows, notable unlocks, Combat Achievement tiers with a threshold, tasks; it fails on a reader that throws or on fewer than the minimums of 5.4.
5. **`buildProgressCatalogue`** as 5.4 writes it.
6. **Labels**: "Quests", "Quest list", "Diaries, quest guide and Combat Achievements".

**Tests to write first**
- `progressSources: each loader asks the URLs of its request once` (the fake wiki); `… refuses 219 quest rows, a quest list of 169 quests, a diary page without four tiers, a guide of 199 rows, a Combat Achievements page without six tiers`; `… asks the text again only of a page whose revision changed`.
- `bossSources: the Combat Achievement rows keep name, tier, monster and id, and gain type and task`.
- `index: quests, quest-list and progress-pages are registered with 24 h, 7 d and 24 h`.
- `catalogue: built from the fixtures, it holds the fixture quests, four areas, the guide, six tiers and 655 tasks; a missing dataset leaves its part null and its name in missing`.
- `catalogue: a Combat Achievement task's monster joins its boss through caMonsters, a monster of no row is a group of its own`.
- `smoke profile: the profile's cache holds the four datasets made from the fixtures`.
- `check-parsers: the progress lines are counts and name nothing`.

**Acceptance**
```
node scripts/data/check-parsers.mjs --saved E:\Koding\gearscape-saved-2a   → OK, with the progress counts
npm run package                                                            → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
```
The four dry runs are as before the task (no pass reads the new datasets yet).

**Commit.** `feat: the quest, quest list and progress page datasets and the progress catalogue`

---

### Task 6 — `milestones.json`

**Files**
- Create: `src/shared/data/milestones.json`
- Modify: `src/shared/data/validate.js` (`validateMilestones`), `src/shared/data/index.js` (`tables.milestones`), `scripts/data/validate-curated.mjs`; base §8 (a note: as built, with the row's form of 5.5)
- Test: `test/shared/data/milestones.test.js`, `test/shared/data/curated.test.js`

**Interfaces**
- Consumes: the saved pages (Unlockable content, the notable quest unlocks, the leads of R5 and R6, `sources_0.json` of Getting there) through `saved.mjs`; `plainText`; the quest names of the saved bucket; the exporter's unlock names saved with stage 3a.
- Produces: 5.5.

**Behaviour**
1. **The rows** of D17, each read on its saved pages, its `requires` and `have` written as base §9.1 leaves, each leaf backed by a quote of a saved page (`evidence`), `validated` set by what the quotes back, `weight` and `tags` set by judgement (5.5 says what they mean). Rows whose pages R5 and R6 did not bring stay out of the table.
2. **The validator** as 5.5 writes it; `validate-curated.mjs` holds the table to the saved pages with `complete: true` and lists the rows that are not validated.

**Tests to write first**
- `milestones: the shipped table has the shape of 5.5, unique ids, and only kinds and tags of the list`.
- `milestones: validateMilestones finds each problem on a doctored row` — a quote not on its page, `validated: true` with a leaf named in no quote, `validated: false` with every leaf named, an unknown quest, an unknown Slayer unlock key, an unknown item, a duplicate id.
- `milestones: the rows whose pages are among the fixtures pass against them` (the fixture leads and Unlockable content).

**Acceptance**
```
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems; rows, validated rows and rows by kind printed
```

**Commit.** `data: add milestones.json, account unlocks as requirement trees held to saved wiki pages`

---

### Task 7 — Requirements, goals and their order

**Files**
- Modify: `src/shared/requirements/evaluate.js`, `src/shared/requirements/reqReason.js`, `src/shared/account.js` (`isUnlockId`, `manualMarkId`), `src/shared/setup/context.js` (`reqContext`), `src/shared/setup/reasons.js` (the codes of 5.8 from `GOAL_MET` to `REQ_TO_START`); the amendment (§2, the row of base §9.1: `slayerUnlock` and the answers of `qp` and `ca`; a new §9.11 with these codes)
- Create: `src/shared/progress/goals.js`, `src/shared/progress/rank.js`, `src/shared/progress/check.js`
- Test: `test/shared/requirements/evaluate.test.js`, `test/shared/requirements/reqReason.test.js`, `test/shared/account.test.js`, `test/shared/setup/reasons.test.js`, `test/shared/progress/goals.test.js`, `test/shared/progress/rank.test.js`, `test/shared/progress/check.test.js`

**Interfaces**
- Consumes: the catalogue of task 5, the milestones of task 6, `buildReadiness`'s rows and the BossEntries, the SlayerView, `sortName` of `views/bossSearch.js` (its rule copied into `rank.js` as a pure function, since `src/shared` imports nothing of the renderer).
- Produces: 5.6 and the first part of 5.8.

**Behaviour**
1. **The evaluator** (D8) as 5.6 writes it. `qp` and `ca` read the new context fields; a context without them answers as today (not known). The boss list's rows do not change, as the Boss page names no `qp` or `ca` leaf (the dry run's boss pass says so: same counts as before).
2. **Marks** (D10): `manualMarkId`, `isUnlockId` with `progress:`; `reqReason` gives `REQ_MARKED` for a met unlock or manual leaf whose mark is set.
3. **The goals** (D11, D13, D18) of `buildGoals`, each with its leaves, line, leads, rewards and extras (5.6, 5.8). The leads of a goal are the open goals whose `requires` names it: a quest by a `quest` leaf, a diary tier by a `diary` leaf, the Combat Achievement tier by a `ca` leaf, a milestone by an `unlock` leaf of its id or by its name in a quest's notable unlocks.
4. **The order** (D12) of `rankGoals` with the constants of 5.6; the first ten and their cap; the pinned Slayer task.
5. **The invariants** of `checkProgress` (5.6).

**Tests to write first**
- `evaluate: qp met by the finished quests' points; unmet where the rest cannot make it up; not known where a finished quest has no points and the known ones fall short; the section questPoints decides where it is there`.
- `evaluate: ca met at the threshold, unmet below it, not known without the section, without the tiers or with a threshold of null`.
- `evaluate: slayerUnlock true, false and a key the map lacks`; `evaluate: manual is met by its progress mark alone, and is never unmet`.
- `account: isUnlockId takes progress: ids of the alphabet and refuses others`; `reqReason: a marked leaf says REQ_MARKED`.
- `reasons: the codes of goals and requirements read as 5.8 writes them, with their provenance`.
- `goals: the mid bank in the form full on the fixtures gives the counts by type worked out by hand` (fixture quests not finished, diary tiers not done of the four fixture areas, one Combat Achievement goal, the milestones not had, the bosses by learn and farm).
- `goals: no finished quest, done tier or reached Combat Achievement tier is a goal; a quest set finished by hand is none either`.
- `goals: a milestone whose have is not known has its leaf not known, with the mark progress:milestone:<id>`.
- `goals: a skill goal is the last missing leaf of every goal it names, at the lowest such level` (a set of goals made for the test).
- `rank: a goal with an unmet or unknown leaf is never in now; a caution boss stands in almost`.
- `rank: the first ten hold at most three of one type, the fourth stands eleventh`; `rank: the Slayer task is pinned and unscored`; `rank: equal input gives equal order`.
- `check: each invariant fails on a doctored model and none on a built one`.

**Acceptance** — the four dry runs as before (the boss and Slayer passes unchanged: the same counts); a throwaway run over the saved data reports, per bank in the form `full`, the goals by type and by group and the first ten.

**Commit.** `feat: build, rank and check the goals of an account`

---

### Task 8 — What each goal needs, and the view models

**Files**
- Create: `src/shared/progress/panels.js`, `src/shared/progress/questsView.js`, `src/shared/progress/diariesView.js`, `src/shared/progress/combatView.js`
- Modify: `src/shared/setup/reasons.js` (the codes of 5.8 from `QUEST_STATES_UNKNOWN` on); the amendment (§9.11 complete; §15, the panels as this plan builds them)
- Test: `test/shared/progress/panels.test.js`, `test/shared/progress/questsView.test.js`, `test/shared/progress/diariesView.test.js`, `test/shared/progress/combatView.test.js`, `test/shared/setup/reasons.test.js`

**Interfaces**
- Consumes: task 7; `ownedCounts` and the item index (`resolveName`); `transports.json` (the methods of D15); the prices for a milestone's items.
- Produces: 5.7 and the rest of 5.8.

**Behaviour**
1. **The panels** of 5.7 by type (D14). A quest's item lines resolve each link through the item index; a link to a page that is no item (a group, a skill) leaves the line as text; the need is the bullet's; the mark follows `ownedCounts` and the pool's completeness. An enemy whose link is a boss of the catalogue carries its key. `QUEST_GUIDE` or `QUEST_NOT_IN_GUIDE`, `QUEST_LENGTH`, `QUEST_IRONMAN` for the ironman modes.
2. **The Quests view model**: every quest of the catalogue in the guide's order (quests the guide lacks after it, by name), its state and where it comes from, its counts of unmet and unknown leaves; `manual` true where the account has no quests section; the totals with `finished` and `qp` null where the states are not known (D9).
3. **The Diaries view model** (D15).
4. **The Combat Achievements view model** (D16).
5. **The notes** of each view: the source lines (`QUEST_STATES_UNKNOWN`, `DIARY_UNKNOWN`, `CA_UNKNOWN`, `CA_TASKS_OFF`), and `DIARY_TIERS_ONLY`, `DIARY_LEVELS_NOTE`, `CA_POINTS_RULE`, `CA_ORDER`.

**Tests to write first**
- `panels: Dragon Slayer II for the mid bank: each item line with its status, have and need as worked out by hand from the slices`; `… an item line is not known while the inventory is not known` (a bank without inventory and equipment); `… a link to a page that is no item is text`.
- `panels: an enemy that is a boss of the catalogue carries its key`; `… a diary tier lists DIARY_PREVIOUS where an earlier tier is not done`; `… the Combat Achievement panel lists the bosses with open tasks of its tier, with their states`.
- `panels: a boss goal's panel carries its row and activity id; the Slayer goal's the task's shown activity`.
- `questsView: in the guide's order; manual where the section is missing; finished and qp null without states; a state set by hand says stateFrom manual`.
- `diariesView: without diaries no tier is done and none is closest; with the mid bank's diaries the closest tiers and their gaps as worked out by hand`; `… DIARY_TIERS_ONLY stands`; `… a reward matters by a validated milestone or a transport method, and by nothing else`.
- `combatView: the points and the next tier of the mid bank as worked out by hand from sections.json`; `… without the task list ready is empty, done is null and CA_TASKS_OFF stands`; `… ready lists ready bosses before caution ones, each task once, in CA_ORDER's order`; `… without the ca section points, reached and completed are null and CA_UNKNOWN stands`.
- `reasons: the codes of panels and views read as 5.8 writes them, with their provenance`.

**Acceptance** — a throwaway run over the saved data reports, per bank in the form `full`, the quests not finished, the closest tiers and the open tasks at ready bosses (counts only).

**Commit.** `feat: what each goal needs, and the view models of quests, diaries and Combat Achievements`

---

### Task 9 — The main process

**Files**
- Modify: `src/main/engines.js` (5.9), `src/main/ipc.js`, `src/preload.js`, `src/main/sync/accountStore.js` (`setQuest`), `src/main/sync/exporter.js` (`questPoints`), `src/shared/account.js` (`SECTION_SOURCES.questPoints`); the amendment (§16.7: the calls of 5.9)
- Test: `test/main/engines.test.js`, `test/main/ipc.test.js`, `test/preload.test.js`, `test/main/sync/accountStore.test.js`, `test/main/sync/exporter.test.js`, `test/shared/account.test.js`

**Interfaces**
- Consumes: tasks 5, 7 and 8; the builds of the engines (`sharedFor`, `accountFor`, `rowsOf`, `taskFacts`, `slayer`).
- Produces: 5.9.

**Behaviour**
1. **The engine calls** of 5.9, the catalogue kept per set of fetch times, the progress build per account under the key of D20, and `questKnown`.
2. **The exporter's quest points** (D9).
3. **`setQuest`** of the store (D10).
4. **IPC and preload** (D21) with the checks of 5.9.

**Tests to write first**
- `engines: progress() of the fixture account gives the goals of task 7 and the same object while nothing a goal reads changed; another after more experience in a skill; another after a quest is set by hand`.
- `engines: goal() answers each type's panel, null for an id the data has not and for an account not in the store`.
- `engines: quests(), diaries() and combat() of the fixture account; a state set by hand does not change a quest the sync names`.
- `engines: a missing progress dataset is named in missing and leaves its part out, nothing throws`.
- `ipc: gs:progress:goal refuses an id of another form or length; gs:account:setQuest refuses a state of another form, answers null for another account and for a quest the data has not, and stores for the active one`.
- `preload: progress and account.setQuest forward one argument each`.
- `accountStore: setQuest stores, takes back, refuses the 401st entry and a name with a control character`.
- `exporter: a whole quests.questPoints gives the section questPoints; anything else gives none`.

**Acceptance**
```
npm run package   → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
```

**Commit.** `feat: progress calls of the engines, quest states set by hand, and progress marks`

---

### Task 10 — Next steps, on the Dashboard and in a view of its own

**Files**
- Create: `src/renderer/views/next.js`, `src/renderer/components/goalRow.js`, `src/renderer/components/goalPanel.js`, `src/renderer/components/reqLines.js`, `src/renderer/styles/progress.css`
- Modify: `src/renderer/views/index.js`, `src/renderer/views/dashboard.js`, `src/renderer/frame.js` (`NAV_GROUPS`, the icons), `src/renderer/components/fold.js` (`FOLDS`), `src/renderer/styles/theme.css` (the slide to sixteen), `test/renderer/views/samples.js`; look and motion (a new §13 "Progress": the rows, the page of a goal, the rail; the frame paragraph of §9 brought in line)
- Test: `test/renderer/views/next.test.js`, `test/renderer/components/goalRow.test.js`, `test/renderer/components/goalPanel.test.js`, `test/renderer/components/reqLines.test.js`, `test/renderer/views/dashboard.test.js`, `test/renderer/frame.test.js`, `test/renderer/theme.test.js`, `test/renderer/views/index.test.js`

**Interfaces**
- Consumes: 5.7, 5.9; `setupPanel`, its actions and `fullListOf`; `gettingThere` and `travelActions`; `reasonLine`, `quietReasonLine`; `openBossPatch`.
- Produces: 5.10 (Next steps, the Dashboard card, the components, the rail).

**Behaviour**
1. **The view** as 5.10 writes it: the pinned task, the three groups with ten rows each and "Show more", `GOAL_ORDER`, the notes; a goal's page with its crumb and `home()`.
2. **"What do I need"** by panel kind (D14). For a boss goal and the Slayer task the view asks `setup.get` and `travel.get` in a try of their own each, draws the setup panel with the actions the Bosses view defines (mode switch, variant tabs, the task switch, the Wilderness switch, the full list) and the Getting there card with its actions; one that fails leaves the other.
3. **Marks**: "I have this" and "Undo" call `account.setUnlock(id, true | null, accountId)` with an id of the leaves on screen and the view's account, then show the view again; a state change and a mark never mark the view for motion.
4. **The Dashboard card** (D23): the first five of `top`, "All next steps", a part of its own load that fails alone.
5. **The rail** (D22) and the slide of the bar to sixteen.

**Tests to write first**
- `next view: renders every sample; the groups, ten rows each and Show more; the pinned task above Do now`.
- `next view: a goal page per panel kind; a boss goal draws setupPanel and gettingThere from setup.get and travel.get, each in its own try`.
- `next view: I have this calls setUnlock with a mark of the leaves on screen and the view's account, and nothing for another id`.
- `next view: every sentence is a reason line; GOAL_ORDER stands quietly under the title`.
- `goalRow: the title opens the goal; the line, leads and rewards are reason lines`; `reqLines: a markable leaf has I have this, a marked one Undo, another neither`.
- `dashboard: the card holds the first five of top and All next steps; a failed progress part says so and leaves the rest`.
- `frame: the groups of D22, in that order`; `theme: the bar's slide is written up to the sixteenth item`.

**Acceptance** — `npm run package` and the packaged smoke; a look at the view on the seeded profile (screenshots of a static render in the session scratch folder, not committed), named in the report.

**Commit.** `feat: show Next steps in a view of its own and on the Dashboard, with what each step needs`

---

### Task 11 — Quests, Achievement Diaries and Combat Achievements

**Files**
- Create: `src/renderer/views/quests.js`, `src/renderer/views/diaries.js`, `src/renderer/views/combat.js`
- Modify: `src/renderer/views/index.js`, `src/renderer/styles/progress.css`, `src/renderer/components/fold.js`, `test/renderer/views/samples.js`; look and motion §13
- Test: `test/renderer/views/quests.test.js`, `test/renderer/views/diaries.test.js`, `test/renderer/views/combat.test.js`, `test/renderer/views/index.test.js`

**Interfaces**
- Consumes: 5.7, 5.9, 5.10's components; `openBossPatch`.
- Produces: 5.10 (the three views).

**Behaviour**
1. **Quests** as 5.10 writes it: the orders, the filter, the totals ("not known" where null), the state select only beside a quest the sync gives no state for, which calls `account.setQuest(name, state, accountId)` (the select's value is a string; "Not set" is `null`); a quest's page is the goal page of task 10.
2. **Achievement Diaries** as 5.10 writes it: "Closest" first, then the areas as folds; a tier's "What do I need" opens its goal page in this view.
3. **Combat Achievements** as 5.10 writes it: the points line, the tiers, the open tasks at ready bosses with "Setup", every group as a fold.

**Tests to write first**
- `quests view: renders every sample; the guide's order and A–Z; the select stands only where stateFrom is not sync, and saves the state it names (the handler given the strings 'FINISHED' and '', the second for Not set)`.
- `quests view: a quest's page shows its item lines and its requirements with their marks`.
- `diaries view: without diaries no tier says done and the closest list is absent; DIARY_TIERS_ONLY stands`; `… an area's fold opens its four tiers`.
- `combat view: the points and the next tier; "not known" without the section`; `… CA_TASKS_OFF without the task list, and no list of open tasks`; `… Setup opens the boss of its row in the Bosses view`.
- `views: the four new views are in VIEWS, in the order of the rail`.

**Acceptance** — `npm run package` and the packaged smoke; a look at the three views on the seeded profile, named in the report.

**Commit.** `feat: show quests, Achievement Diaries and Combat Achievements`

---

### Task 12 — Verification

**Files**
- Create: `scripts/dry-run-progress.mjs`, `test/scripts/dryRunProgress.test.js`
- Modify: `scripts/dry-run.mjs`, `scripts/smoke-profile.mjs` (the seeded account's progress sections), `src/main/smoke.js` (`progressProblems`), `src/renderer/views/next.js`, `quests.js`, `diaries.js`, `combat.js` (their smoke steps), `test/scripts/smokeProfile.test.js`, `test/main/smoke.test.js`, `test/scripts/dryRunReport.test.js`; this plan (section 5 and the "As built" of each task in section 7, section 8), the amendment (§19: stage 3b in two parts, the first as built; §20.1, the figures of this work; §20.2, what is open), look and motion §13 as built
- Test: `test/scripts/dryRunProgress.test.js`, `test/scripts/smokeProfile.test.js`, `test/main/smoke.test.js`

**Interfaces**
- Consumes: everything of tasks 1 to 11.
- Produces: 5.11, 5.12.

**Behaviour**
1. **The pass** (5.12) for the bank given: five forms, each call of 5.12, the new sync, the budgets. With `--account` the pass runs on the account as it is, in one form, and prints nothing of it.
2. **The check of its own** (D26) with the faults of 5.12, and `PROGRESS_GOLDEN`: Dragon Slayer II, Monkey Madness II, one subquest of Recipe for Disaster, Western Provinces Hard, Morytania Hard and Barrows gloves, each tree worked out by hand from the saved pages and written in the test with its working.
3. **The verdict** and the report lines of 5.12.
4. **The smoke** (D27, 5.11): the seeded account in the form `full`; `progressProblems`; the views' smoke steps.
5. Run everything below; write the results into section 7 under each task ("As built"), bring section 5 in line with the code, and write the figures into the documents named above.

**Tests to write first**
- `dry run: the progress check fails on each of its faults` — one doctored view each: a leaf among met and missing, a goal in now with an unmet leaf, an unmet leaf not named by GOAL_MISSING, a finished quest listed, `points` of 0 in the form without ca, a `GOAL_XP` of another number, four quests in the first ten, two calls that differ, a golden tree that differs, a call that throws.
- `dry run: the check's own evaluation` — levels, a quest state by hand, a diary tier, quest points with a finished quest the list lacks (not known), Combat Achievement points from tier counts.
- `dry run: the progress check imports nothing of evaluate.js, goals.js or rank.js` (the script's imports read as text).
- `dry run: the progress pass prints counts and no name`; `… fails on a budget exceeded`.
- `smoke profile: the seeded account has diaries, ca with tasks and two fixture quests open`; `seededRunProblems: finds nothing in a sound run`, and `… says each problem of 5.11` on a doctored view.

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
Each must be seen to fail once before it is trusted, then put back, and the report says so: with the rule "never in now with an unknown leaf" taken out of `rankGoals`, the form `noExporter` prints "progress goals in now with a gap" above 0; with `qp`'s upper bound taken as the lower one, "progress leaves that differ" above 0; with `points` answered as 0 without the section, "progress numbers for an unknown" above 0; with the Next steps view's smoke step drawing no setup on a boss goal's page, `npm run smoke` prints `SMOKE FAIL` for that step.

**Commit.** `test: verify progress end to end`

---

## 8. Deferred

What this work deliberately leaves out, so a review does not report it as missing.

**Stage 3b part 2**
- The Skilling view and the kit check (§12), the curated-source pages and the training guides (§3.4, §3.6), `skilling-sets.json`, `skilling-activities.json`; the kit check in a skill goal's panel (D13).
- Upgrades (§14), `wear-requirements.json` (§14.5) and gear-upgrade goals (base §9.6 "gear upgrade"; `rewards.rankGain`).

**Waiting for the user**
- Q1: a cheap fill before an over-the-limit listed weapon at kept 0.
- Q2: the order of Combat Achievement tasks where the wiki's completion figures come only from WikiSync.
- Q3: the wordings of 5.1 and 5.8, the rail, the cap of three.
- Q4: diary tiers and Combat Achievements set by hand.

**To later work**
- Getting there of a quest's start and of a diary's area: `travel.get` takes bosses and Slayer tasks only, and no place list names quest starts (D14).
- Which tasks of a diary tier are done: the exporter sends tiers only (D15); the diary's task tables are read for their count alone.
- A "reachable with a boost" state for a boostable level: a boostable leaf is unmet below its level, and its line says that the wiki allows a boost (`REQ_BOOSTABLE`).
- A quest's experience counted towards another goal's gap: the experience is shown among the rewards, never added to the account's experience.
- The Optimal quest guide's ironman and free-to-play orders.
- The collection log (base §2).
- What stays open of the Wilderness work and is not ruled here (the Wilderness plan's 10.2): the fills of a setup outside the Wilderness that lower the class's first bonuses, and an always-lost item that keeps a slot from a keeper's place.

---

## 9. Coverage

Where each line of the brief and of the user's wishes lands.

| The words | Tasks |
| --- | --- |
| Q4: with 0 kept the weapon obeys the loss limit, best listed under, else cheapest listed found, with its sentence; with 1 or more the weapon rule stays | 1 (D1; Q1 of 3.3 for the case the ruling leaves open) |
| Q5: ammunition obeys the limit; listed ammunition of which 100 cost the limit or less is preferred; else the cheapest listed found with `RISK_AMMO` saying the cost | 1 (D2) |
| Q1: Wilderness rules only for Krystilia or a location that names the Wilderness | 1 (D3) |
| Q2 wordings and Q3 layout accepted as built | 1 (D4, the documents) |
| "guide progression with the various diaries, progression on achievements and so on, going by what fits the account best right now" | 7 (goals, order), 10 (Next steps), 11 (the three views) |
| "scaling with level and what I have of unlocks" | 7 (readiness by the experience still needed, milestones and their marks), 9 (rebuilt as the account changes) |
| Next steps: ranked goals per account, recomputed on every sync, base §9.6 and amendment §15, the eight goal types | 7 (D11 to D13), 9 (D20), 10 |
| Each goal says what is met, what is missing, what it unlocks, and opens "What do I need" | 7 (leaves, line, leads, rewards), 8 (panels), 10 |
| "What do I need": the setup for bosses and Slayer; quest items with found marks; diary tier requirements; Getting there where a place is involved | 8 (D14), 10 (the setup panel and the Getting there card); places of quests and diaries in section 8 |
| Achievement Diaries: done, requirements, closest with exact gaps, rewards that matter, honest when the sync gives tiers only | 4 (the pages), 8 (D15), 11 |
| Combat Achievements: points to the next tier from the wiki, tasks by boss, unfinished tasks at bosses the account is ready for by completion percentage, the setup one click away, honest when the task list is off | 4 (the page and the tasks), 2 (where the completion figure lives), 8 (D16), 11 |
| Quests: status, missing requirements, the Optimal quest guide's order, items with found marks, manual states where the sync has none | 3, 8, 9 (`setQuest`), 11 |
| Milestones table, base §8, source-cited and validated | 2 (the leads), 6 |
| Dry run with the four banks that fails on a thrown error, a contradiction, an unmet requirement unsaid, a number for an unknown | 12 (D26, 5.12) |
| Smoke extended to open the new views with seeded data | 12 (D27, 5.11) |
| Wiki requests polite, batched, at most 30, logged with bytes into `SAVED\stage-3b` | 2 (rule 3, 2.3) |
| Never read `.runelite`, never contact `sync.runescape.wiki`, invented names in tests | rules 1 and 2; D16 |

---

## 10. Review notes

A review of this plan writes its findings here, each with what became of it and in what form.
