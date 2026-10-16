# GearScape — Stage 3b part 1, progress: Implementation Plan

**For agentic workers: implement task by task; each task is done when its tests and the whole suite pass and it is committed.**

**Goal.** Two pieces of work, in this order. First, the Wilderness rule follows the project lead's rulings on the questions its plan left open: with nothing kept (skulled) the weapon too obeys the loss limit (Q4); the ammunition a weapon fires obeys the limit for a stack of 100 (Q5); a Slayer task is a Wilderness activity exactly when its master is Krystilia or its location names the Wilderness (Q1); the wordings (Q2) and the layout (Q3) stand as built. Then GearScape guides the account's progression, recomputed from every sync: a ranked "Next steps" list per account, on the Dashboard and in a view of its own, in which every goal (a quest, a diary tier, a Combat Achievement tier, an unlock milestone, a boss to learn, a boss to farm, the current Slayer task, and skill goals derived from what blocks the others) says what is met, what is missing, what it leads to and why it stands where it does, and opens "What do I need"; one "Quests & Diaries" view with three tabs: Achievement Diaries (per area and tier: done, what the tier needs, which tiers are closest with the exact gaps, the rewards that matter, and honest where the sync gives tiers only), Combat Achievements (points to the next tier, tasks by boss, the open tasks at bosses the account is ready for, most commonly completed first where the wiki says so, the setup one click away, and honest where the exporter's task list is off) and Quests (status, missing requirements, the Optimal quest guide's order, the items a quest needs with found marks, and quest states set by hand where the sync has none); and the curated, source-cited table `milestones.json` of base §8. Unknown stays unknown everywhere: no number is shown for what the sync does not say, a goal whose done state is not known is never offered as one to do now, and "not known" comes with "I have this" (or a quest's state select) wherever only the user can say.

**Architecture.** Task 1 changes the weapon walk and the ammunition walk of `src/shared/setup/select.js` under the rule, a few sentences of the catalogue, the risk invariants of `checkSetup`, the task facts of `src/main/engines.js`, Getting there's Wilderness fold and the dry run's Wilderness check. The progress work starts from data: a fetch script adds to the saved data what it lacks (the twelve diary pages, the Optimal quest guide and its notable unlocks, the Combat Achievements page, the quest bucket with its items, the wiki's quest list with quest points, the lead sections of the milestone pages, and RuneLite's `Quest` enum, by which the exporter names quests), every request logged in the one log of the stage, `SAVED\stage-3b\data\requests.json`, and fixtures are cut from it. Pure readers under `src/shared/progress/` turn those into a progress catalogue; the requirement-line grammar of `bossPage.js` moves to `src/shared/requirements/wikiReq.js` and learns the forms the diary pages and the quest bucket write (D7), so the Boss page and the diary pages are read alike. The registry gains three datasets (`quests`, `quest-list`, `progress-pages`) and `combat-achievements` gains the fields it lacked. `quest-names.json` gives the game's name of each wiki page whose name differs (the subquests of Recipe for Disaster above all, D28). `milestones.json` holds about seventy unlocks as requirement trees with quotes of saved pages. The evaluator answers `qp`, `ca` and `slayerUnlock` leaves and lets `manual` leaves be marked. `goals.js` builds the goals of an account, `rank.js` scores and groups them, `check.js` holds them to the rules of section 5.6. View models for quests, diaries and Combat Achievements sit beside them. The engines gain five calls with their IPC channels and preload calls, the account store a narrow `setQuest`. The renderer gains two views (Next steps; Quests & Diaries with its three tabs), a Dashboard card and two rail entries, so the rail holds ten items now and twelve after part 2. A progress pass of the dry run with a check of its own holds every view of the four synthetic banks in five account forms, and the seeded smoke run opens every new view.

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

**Review.** Reviewed once (15 findings, 2026-10-15) and revised; the built work reviewed once more (14 findings, 2026-10-16) and fixed; section 10 says what became of each, and 10.3 what stays open.

---

## 1. Global Constraints

These bind every task. A task that cannot keep one of them stops and reports; it does not work around it.

### 1.1 Data and network

1. Never read anything under the user's home `.runelite` directory. Never contact `sync.runescape.wiki`, also not where a wiki page's own script would (D16).
2. Never print, copy or commit real account data. Fixtures use invented account names ("Test Main", "Iron Tester") and the four synthetic banks of stage 2a (`early`, `mid`, `late`, `edge`); the diary tiers, Combat Achievement tiers and task lists of a synthetic account are invented in `test/fixtures/progress/sections.json` (task 2).
3. Requests to the wiki are sent by one script alone in this part, `scripts/data/fetch-3b.mjs` of task 2, and only the requests of section 2.3: single and serial, User-Agent `GearScape/2.0 (OSRS account helper; dev)`, at most 50 titles a request, each logged with the bytes of its answer in the one log of the stage, `SAVED\stage-3b\data\requests.json`, which every stage-3b fetch script (this part's and part 2's) appends to and reads its counts from. **At most 30 requests to the wiki for the whole stage** over every run and every script (a continuation of an answer the wiki cut off counts as one); of them **part 1 spends at most 14** (its six to eight requests of 2.3 and the continuations), and **16 stay for part 2** (about eleven lead sections for `wear-requirements.json`, amendment §14.5, and the curated-source pages and training guides, at least thirteen in all). The script refuses to send once the log holds 14 wiki requests of part 1 or 30 in all. The two requests of R8 go to GitHub, not to the wiki (as `fetch-boss-icons.mjs` reads RuneLite's source); they are logged in the same file with their host and count against neither figure. Without `--yes` the script prints what it would send and sends nothing. No other task sends a request; a task that believes it needs another stops and reports. At run time the app's own loaders ask for the new datasets (task 5); that is the app, not a task.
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
15. A stylesheet styles no class that neither the page nor the renderer uses, uses no token `app.css` or `theme.css` does not define, declares no animation outside `motion.css`, fades only colours, `opacity` and `transform`, and has no font size under 11 px (L§6). Enter motion only on navigation (L§4): opening a goal, changing a tab of Quests & Diaries, changing a quest's state by hand, marking "I have this" or opening a fold never marks the view.
16. Unknown is never shown as zero, and never turned into yes or no. A count, a sum or a gap that hangs on an account section the sync does not hold is `null` with the reason why, never 0; a requirement the sync cannot answer is "not known", never "missing".
17. UI text is English.

### 1.3 Reason rules

18. Every sentence the app shows about the account, a goal, a requirement, a quest, a diary or a Combat Achievement comes from the reason catalogue (`src/shared/setup/reasons.js`) through `reasonSentence()`, built with `reason(code, params)`. No module composes a sentence. A new or changed sentence is made in one commit together with its catalogue test, the amendment's §9 (the new §9.11 for progress, W§6 for the Wilderness) and section 5.1 or 5.8 of this plan. Labels of controls, headings, tabs and the options of a select ("Do now", "Almost there", "Longer term", "State not known", "What do I need", "I have this", "Not started", "Optimal quest guide order", "Quests", "Achievement Diaries", "Combat Achievements") are UI text.
19. Sentences say "found in your synced bank" and "not found in your synced bank". No string in `src/` contains "you own", "you do not own" or "you don't own".
20. One mechanism per question. Whether a requirement is met comes from `evaluateReq()` alone and its sentence from `reqReason()` alone; a goal's place in the list, and which diary tiers are closest, from `rank.js` alone (`rankGoals()` and `closest()`, which reads the readiness and effort `rankGoals()` gave); a quest's state, a subquest's parent's included, from `findQuestState()` alone; a Wilderness setup from the one slot walk of `select.js`. The one exception is the dry run's own checks (tasks 1 and 12), which work their answers out by themselves on purpose.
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

Nor does `SAVED` hold RuneLite's `Quest` enum. The exporter names each quest by it (`SCHEMA.md`: `id` is the enum's constant, `name` its display name), the repository's fixture names five quests, and no saved file says how the game names a subquest of Recipe for Disaster or a miniquest. Stage 3a saved RuneLite's Slayer source the same way (`stage-3a/data/rl_SlayerPlugin.java`, `review-opus2-b41c/data/rl_Task.java`); R8 saves the enum (D28).

### 2.3 The requests of this stage (task 2)

All to `https://oldschool.runescape.wiki/api.php`, in this order, by `scripts/data/fetch-3b.mjs` with `--yes`. Rough sizes are estimates made before any request; the log's bytes replace them in the amendment's §3.9 (task 2).

| # | Request | Titles or query | Rough size | Saved as (`stage-3b/data/`) |
| --- | --- | --- | --- | --- |
| R1 | Revisions with content (`prop=revisions&rvprop=content\|timestamp\|ids&rvslots=main&redirects=1`) | The twelve diary pages (Ardougne Diary, Desert Diary, Falador Diary, Fremennik Diary, Kandarin Diary, Karamja Diary, Kourend & Kebos Diary, Lumbridge & Draynor Diary, Morytania Diary, Varrock Diary, Western Provinces Diary, Wilderness Diary), Optimal quest guide, Template:Optimal quest guide/Recommended Quests, Combat Achievements, Combat Achievements/All tasks, Bucket:Quest, Bucket:Combat achievement: 18 titles | 1 to 2 MB | `pages_0.json` |
| R2 | The `quest` bucket, every field | `bucket('quest').select('page_name','official_difficulty','official_length','requirements','ironman_concerns','enemies_to_defeat','items_required','start_point','description','json').limit(500).run()` | 0.6 to 1.2 MB | `quests_0.json` |
| R3 | The rendered quest list | `action=parse&page=Quests/List&prop=text&formatversion=2` | 0.3 to 0.8 MB | `questlist_0.json` |
| R4 | The wiki's globals | `action=expandtemplates&prop=wikitext&text=` the keys `quests`, `quest points`, `ca total tasks` and per tier `ca <tier> tasks`, `ca <tier> task points`, `ca <tier> points` for `easy`, `medium`, `hard`, `elite`, `master`, `gm`, each between markers (as built: the keys the pages of R1 use; the planned `ca grandmaster points` does not exist, the page writes `gm`) | under 5 kB | `globals_0.json` |
| R5, R6 | Lead sections (`rvsection=0`) | The titles of `scripts/data/milestone-pages.json` (task 2: the fifty pages of the research's milestone leads and the pages D17 names besides), 50 a request | 0.2 to 0.4 MB | `leads_0.json`, `leads_1.json` |
| R7 | Only where R1 shows it (D16) | The page or module that holds the wiki's completion figures of the Combat Achievement tasks, when it is a page of `oldschool.runescape.wiki`; or the `combat_achievement` bucket again when R1's schema gained a field | under 1 MB | `ca_completion_0.json` or `ca_0.json` |
| R8 | GitHub, not the wiki (rule 3): the commit at the head of `runelite/runelite`'s `master` (`api.github.com/repos/runelite/runelite/commits/master`), then RuneLite's `Quest` enum at that commit (`raw.githubusercontent.com/runelite/runelite/<commit>/runelite-api/src/main/java/net/runelite/api/Quest.java`) | 2 requests | under 60 kB | `rl_quest_commit.json`, `rl_Quest.java` |

As sent (task 2, 2026-10-15; the amendment's §3.9 has every figure): R1 to R7 were 7 requests to the wiki, 1,920,465 bytes, no continuation, no error (7 of part 1's 14 and of the stage's 30; part 2 keeps at least 16), and R8 2 to GitHub, 13,836 bytes. R7 asked for `Module:Combat Achievements/completion.json`, `Template:Combat Achievements list` and `Template:Sync` (D16).

In all 6 to 8 requests to the wiki (R5 and R6 are two while `milestone-pages.json` holds at most 100 titles; a third is needed only past that) and 2.5 to 5 MB, and two to GitHub. Part 1's budget is 14 wiki requests (rule 3), so at least six continuations fit; part 2 keeps 16 of the 30. An answer with an `error` field, an HTTP error, a file at R8 that holds no `enum Quest`, or an asked title with neither a revision nor `missing` ends the run without a retry, and its file is not written; a file that exists is never asked for again (as `fetch-getting-there.mjs` does). Where R8's path answers 404 (the enum moved), the run ends and task 2 stops and reports; nothing searches for it.

### 2.4 Shapes seen in the research copies

To be confirmed on R1 by task 2's report; task 3 and 4 write their readers against the saved answers, not against this list.

- **A diary page.** `==Overview==` holds a `<tabber>` with `Easy=`, `Medium=`, `Hard=`, `Elite=`; each tab a `{{DiarySkillStats|Skill = N|SkillNotes = {{boostable|n}}|Combat = N|Total = N}}`, a table "Quest requirements" of rows `|- data-rowid="<quest>"`, and a table "Additional requirements" of lines ("Reach 30 [[chompy bird|chompy]] or [[jubbly bird]] kills"). Then `==Easy==` … `==Elite==`, each a task table `data-diary-name="Western Provinces" data-diary-tier="Easy"` (task, requirements as `*{{SCP|Hunter|9|link=y}}` bullets) followed by `===Rewards===` bullets. The research notes say the levels of DiarySkillStats include those the tier's quests need.
- **The Optimal quest guide.** Rows `|- data-rowid="<name>"` with the cells quest link, quick guide link, `{{Optimal quest|<skill>=<xp>|…}}`, `{{Optimal quest/qp|N}}`, notes, location; markers `{{Optimal quest/train|<skill>|<level>}}` between rows. The research copy has 238 rows, of which 8 are "Unlock:" rows (Stronghold of Security, Varrock Museum, Crafting Guild Balloon, Varrock Balloon, Museum Camp, Castle Wars Balloon, Varrock Museum 2, Grand Tree Balloon), so 230 quests, and 220 quest-point markers; the quest points sum to 341 of the game's 343, so the guide is no source of quest points. Counts of rows by kind stay out of the reader's tests until task 2 has read R1; the refusal of a guide under 200 rows (5.4) holds either way.
- **The notable quest unlocks** (`Template:Optimal quest guide/Recommended Quests`): `====<group>====` headings, then bullets `*[Starting |Progressing ][[Quest]] — <text>`; "Starting" and "Progressing" mean a partial completion suffices. About 100 bullets.
- **The Combat Achievements globals.** The research expanded `{{Globals|ca easy points}}` … `{{Globals|ca master points}}` to 41, 169, 436, 1,100 and 1,965; the grandmaster key gave a Lua error. These are exactly the cumulative sums of every task's points in the bucket (2.1), so they are taken as the points available, not the points a tier needs, unless R1 shows otherwise (D16).
- **The quest list** (`Quests/List`, rendered). Two quest tables (free-to-play and members) with a quest-point column whose heading is an icon: 194 rows carry a number, summing to 353, which is the game's 343 with Recipe for Disaster counted twice (the parent's 10 and 1 for each of its ten subquest rows "Recipe for Disaster/…"). A third table holds the 19 miniquests and has no quest-point column (D9).
- **Requirement lines the readers must handle** (counted on the research copies with throwaway scripts; task 3 and 4 count them again on R1 and R2 and report):

  | Form | Where, and how often in the research copies | Read as (D7) |
  | --- | --- | --- |
  | `{{SCP\|Quest}} [[Q]]`, optionally "(partially)" | the Boss page | Q completed, or started (today's `questOf`) |
  | a bare `[[Q]]` in a diary's "Quest requirements" row | every quest row of the diary tables (`\|- data-rowid="Big Chompy Bird Hunting"` then `\|[[Big Chompy Bird Hunting]]`) | Q completed |
  | `[[Recipe for Disaster/Freeing King Awowogei]] subquest`, whose `data-rowid` is "Recipe for Disaster/King Awowogei" | Western Provinces Hard and Elite | the subquest of the link completed (the row id is not read) |
  | `Partial completion of [[Q]]`; `Completion of [[A]] and partial completion of [[B]]` | Western Provinces Medium (Monkey Madness I, One Small Favour), and task bullets | `{ t: 'quest', state: 'partial' }`; the second all of A completed and B partial |
  | `Started [[Q]]` | Western Provinces Hard and Elite (Mourning's End Part I), task bullets (Regicide) | Q started |
  | `Defeat [[Boss]]` | Western Provinces Hard and Elite (Zulrah) | `kc` 1 of the boss where `boss-keys.json` knows it, else manual |
  | `Reach N [[chompy bird\|chompy]] or [[jubbly bird]] kills` and other lines | every Western Provinces tier | manual (markable) |
  | top-level `* Completion of [[Q]]` / `* Completed [[Q]]` (optionally "quest" behind) outside "Completion of the following quests" | the quest bucket: 20 and 5 lines outside the "Full guide" rows (Jungle Potion, Nature Spirit ×2, Creature of Fenkenstrain, Ghosts Ahoy ×2, Recipe for Disaster → Cook's Assistant, The Eyes of Glouphrie, Elemental Workshop II, The Fremennik Isles, Rag and Bone Man II ×2, …) | Q completed |
  | `Starting [[Q]]` / `Progressing [[Q]]` | the notable quest unlocks | partial |
  | lines that say "ability to …" (defeat, evade, kill, survive …) | the quest bucket: 67 lines in 61 rows mention "ability to", 50 of them "ability to defeat/evade/kill/survive" | soft manual (D11, D12) |

**What the saved answers of task 2 say against this list** (2026-10-15; the amendment's §3.9):

- **The Combat Achievement thresholds are the cumulative sums.** The Combat Achievements page writes its table of tiers with the columns "# of tasks" (`{{Globals|ca <tier> tasks}}`), "Points per task" (the literal 1 to 6), "Points in tier" (`{{Globals|ca <tier> task points}}`) and "Points required for rewards" (`{{Globals|ca <tier> points}}`), and its table of rewards' "Required points" with the same `ca <tier> points`; the Grandmaster tier is `gm` (the research's Lua error was the key `ca grandmaster points`, which does not exist). R4 expands `ca <tier> points` to 41, 169, 436, 1,100, 1,965, 2,697, the cumulative sums of `ca <tier> task points` (41, 128, 267, 664, 865, 732). So on the wiki the points a tier requires **are** the sum of the points of every task of it and the tiers below: the bullet of the globals above holds the numbers but not their reading, and D16's stop rule must not fire on them (D16 as amended). The page's wikitext holds the templates, not the numbers: `readCaPage(wikitext)` alone gives no threshold (task 4, task 5; D16).
- **The Lumbridge & Draynor Elite tier** writes `Quest = {{Globals|quest points}}` (343 by R4) in its DiarySkillStats: the diary reader needs that global too, else that leaf is not known (task 4).
- **The quest list** has 24 free-to-play rows, 170 members' rows and 19 miniquests (213), its quest tables with a column of quest points whose heading is an icon (`data-skill="Quest points"`), the miniquest table without one. `prop=text` gives no revision id, so `quest-list` has none to check (task 5).
- **RuneLite's enum** (R8, commit `e98399f9…`, 213 entries) has an entry of the parent, `RECIPE_FOR_DISASTER` ("Recipe for Disaster"), beside its ten parts "Recipe for Disaster - Another Cook's Quest" … "Recipe for Disaster - Culinaromancer" (D28).
- **The completion figures** of the Combat Achievement tasks are a page of oldschool.runescape.wiki, `Module:Combat Achievements/completion.json` (655 percentages keyed by task id), which the list of every task reads through `{{#invoke:Combat Achievements|list}}`; Combat Achievements/All tasks holds no figure itself (D16, Q2).
- **The quest bucket** has 232 rows on 222 pages; ten pages are no row of the quest list ("Recipe for Disaster/Full guide", "Vale Totems (miniquest)" whose row is "Vale Totems", and eight pages of quests the list does not hold).
- The diary pages read as the first bullet says (one page, Morytania, begins with `{{External|…}}` before its infobox).

### 2.5 Requests of this planning session

None. Nothing was fetched; nothing was read from a `.runelite` folder. The measurements of 2.1 read saved files only; the counts of 2.4 that the revision after the review added read the research copies of the scratch folder (the quest bucket, the Western Provinces page, the guide, the quest list) with throwaway scripts, which are not kept.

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
| D5 | **The data is fetched, not taken from the scratch folder.** Task 2 sends the requests of section 2.3 and saves the answers with revision ids under `SAVED\stage-3b\data`; the research copies of the scratch folder are not copied and not read. Every fixture is cut from the stable copy. | The saved folder lacks what the brief says it holds (2.2). The scratch copies cover one diary of twelve, have no revision ids and live in a temp folder; a fixture cut from them could not be cut again. Six to eight wiki requests are well inside part 1's budget of 14 (rule 3). |
| D6 | **Three new datasets and one with more fields.** `quests` (R2's query, 24 h), `quest-list` (R3, 7 d), `progress-pages` (the wikitext of the 16 page titles of R1 and the completion page of D16 where there is one, a revision check every 24 h and the text of the pages that changed, as `gear-tables` does), and `combat-achievements` selecting `task` and `type` beside `name`, `tier`, `monster`, `id` (its loader keeps them; the rows it gives today stay as they are). The bucket schemas of R1 are dev data only. | Base §6 lists the quest bucket, the diary pages and the quest order as datasets. One page dataset makes a quiet day one revision-check request. The task's own words (`task`) are what the Combat Achievements tab lists. |
| D7 | **One grammar for requirement lines.** The line reader of `bossPage.js` (an `{{SCP|Skill|N}}` level; `{{SCP|Quest}} [[Q]]` with an optional "(partially)", read as started, which is all `questOf` reads today; an `{{SCP|diary}}` tier; a `<monster> Slayer task`; a `{{plink}}` item; joints "or" and "and") moves to `src/shared/requirements/wikiReq.js` as `lineReq(pieces, { bossKeys })`, and `bossPage.js` imports it. It learns the forms of the table "Requirement lines the readers must handle" of 2.4, none of which it reads today: a bare quest link of a quest table and the subquest row by its link (completed); "Completion of [[Q]]" and "Completed [[Q]]" (completed); "Partial completion of [[Q]]", also behind "and", and "Starting/Progressing [[Q]]" (`{ t: 'quest', state: 'partial' }`, which the evaluator answers already, with the mark `travel:partial:<slug>` of Getting there); "Started [[Q]]" (started); "Defeat [[Boss]]" (`{ t: 'kc', boss, n: 1 }` where `boss-keys.json` knows the boss, else manual). `isSoftLine(text)` says a line of "ability to …" is soft (D12). The diary pages' "Quest requirements" rows and "Additional requirements" lines, the quest bucket's lines that are no span and the milestones' evidence are read with it. A line it does not know is a `manual` requirement, and `check-parsers.mjs` counts the quest and diary lines left manual. The quest bucket's rendered spans have a reader of their own in `quests.js`. | One reading of one notation; the Boss page's tests pin that the move changes nothing there. Each form is pinned in `wikiReq.test.js`, `quests.test.js` and `diaries.test.js`; without them key quests (Nature Spirit, Ghosts Ahoy, Recipe for Disaster) would lose real prerequisites and become "not known". |
| D8 | **The evaluator answers three more leaves, and marks where the sync is silent.** `qp`: met when the quest points of the quests the account has finished reach the number, unmet when even counting every quest whose state is not known as finished it falls short (a quest known not started or in progress adds nothing), else not known (5.6). `ca` `{ tier }`: met when the account's Combat Achievement points reach the tier's threshold, unmet when they are known and below it, else not known. `slayerUnlock` `{ key, text }` (new): the exporter's `slayer.unlocks[key]`; a key the map does not hold is not known. The context of `reqContext()` gains `questPoints` (the points by quest of D9), `caTiers` (points per tier and thresholds) and `questParts` (D28), each null where its dataset is missing. A `manual` leaf is read from `manual.unlocks['progress:manual:<slug of its text>']`, which only `true` answers (met); the old key `manual:<text>`, which nothing ever wrote, is dropped. Where the sync has no `diaries` section, a `diary` leaf is met by the mark `progress:diary:<area slug>:<tier>` and not known without it; where it has no `ca` section, a `ca` leaf is met by the mark `progress:ca:<tier slug>` (the tier or a higher one marked) and not known without it. A synced section always outranks a mark, as a synced quest state outranks one set by hand; a mark never answers "unmet". | Quests, diaries and milestones need quest points; Combat Achievement tiers and some milestones need the tier; the slayer helmet and other milestones are Slayer unlocks the exporter names. "I have this" needs an id `setUnlock` takes. Without the marks a diary or Combat Achievement leaf of a boss, quest or milestone would stay "not known" for ever on an account without the exporter, against the brief's "not known" with a remembered "I have this". |
| D9 | **Quest points.** The points of a quest come from the quest list (R3): a quest of its tables its number; a miniquest of its miniquest table 0; a quest with parts (D28: Recipe for Disaster) is not counted itself, its parts are (1 each), so the parent's 10 is never added beside them. The catalogue's `questPoints` map holds these, keyed by the `questKey` of the game's name; summed over every quest it is about 343 (the research copy: 353 − 10). The account's quest points are the sum over the quests it has finished (synced, else by hand; a part by its own state); a finished quest or one of unknown state that the map lacks makes the upper bound open (5.6). Where the exporter's file carries `quests.questPoints` as a whole number, the adapter keeps it in a section `questPoints` (exporter only) and that number is the account's, whatever the sum says. A count shown to the user carries whether it is exact (`{ value, exact }`, 5.7): "at least {n}" where it is a lower bound. | The saved schema names no such field, the repository's fixture does; reading it where it is costs nothing and is the game's own count. The exporter names every quest of RuneLite's list, miniquests included, so a miniquest without points would leave every exporter account's upper bound open and a `qp` leaf never unmet (Dragon Slayer II's 200 shown as "not known" for a 50-point account). Twelve quests set by hand say "at least 12", never "12". |
| D10 | **Manual entries.** Quest states by hand (base §4 `manual.quests`) are set one at a time through a new narrow call `account.setQuest(name, state, accountId)` (`state` one of `NOT_STARTED`, `IN_PROGRESS`, `FINISHED`, or `null` to take it back; at most 400 entries; the name must be a quest of the `quests` dataset, which the engines check). A synced state always wins over one set by hand (`findQuestState` as it is); the Quests tab offers the control only for a quest the sync gives no state for, and never for a quest with parts (its state is its parts', D28). "I have this" of progress goes through `account.setUnlock` with ids that begin `progress:` (a milestone's own mark `progress:milestone:<id>`, a manual leaf `progress:manual:<slug>`, a diary tier `progress:diary:<area slug>:<tier>` and a Combat Achievement tier `progress:ca:<tier slug>`, the last two offered only where the sync has no such section, D8). No Combat Achievement task is entered by hand (Q4 of 3.3). | Base §5.4: quests, diaries and ca come from the exporter, then manual entries; the brief asks for manual quest states, and "not known" with a remembered "I have this" wherever the sync cannot know. The narrow calls follow the travel plan's review, which made account writes one at a time. |
| D11 | **The goals** (base §9.6 with §2 and §15 of the amendment). One goal per: quest of the dataset not known finished, diary tier not known done, the next Combat Achievement tier not reached (one goal), validated milestone the account is not known to have, boss of the catalogue (to learn while no kills are recorded, else to farm where the wiki guide has a rate; a boss with kills and no rate is no goal), the current Slayer task (pinned), and skill goals (D13). A goal carries its hard requirement (`requires`), its soft one (`soft`: the ladder's recommended levels of a boss, and a quest's or tier's lines of "ability to …"), its leaves with their status, what it leads to and its rewards. **Whether a goal is done is `true`, `false` or `null`** (not known), and a goal whose done state is `null` is never in "Do now" (D12). By type, and where its section is missing: a quest is done by its state (synced, else by hand; a quest with parts by its parts, D28): `FINISHED` true, another state false, no state `null` (without the quests section and without a state set by hand, every quest is `null`); a diary tier by the exporter's `complete`, and without the `diaries` section by its mark (`true`) or `null`; the Combat Achievement goal exists only with the `ca` section (without it the next tier is not known: no goal, and `CA_UNKNOWN` among the notes); a milestone by its `have` (D18): met true, unmet false, not known `null`, and with `have` null by its `requires` (met true, unmet false, not known `null`); a boss, a skill goal and the Slayer task are never done (`false`). No gear-upgrade goal (part 2). Ids: `quest:<slug>`, `diary:<area slug>:<tier>`, `ca:<tier>`, `unlock:<milestone id>`, `learn:<boss key>`, `farm:<boss key>`, `skill:<skill key>`, `slayer:current`. A goal the account has done is no entry of Next steps; its page still opens (the Quests tab opens a finished quest). What a goal leads to, a skill goal's source and the value a goal draws from others count only goals whose done is `false`. | The goal types of the brief. Boss goals come from the rows of the boss list, so the list and Next steps never disagree about a boss. A plain yes/no would turn an unknown done state into "not done" (rule 16): Cook's Assistant has no requirements, so a maxed account without the exporter would be told to do it now; Piety with its requirements met and its `have` unknown likewise. |
| D12 | **Groups and order.** A goal's group: **State not known** (`unknown`) when its done state is `null`, whatever its requirements: shown after the others, folded, quiet, each row with the state select (a quest) or "I have this" (a diary tier, a milestone) and `GOAL_STATE_UNKNOWN`, never among the first ten; **Do now** when its done state is `false`, its hard requirement is met (every leaf met, none unknown) and its soft one is met; **Almost there** when it is not and its readiness (5.6) is at least `ALMOST_READINESS` (0.6) and every unmet hard leaf is a skill level, Combat Achievement points, or a quest whose own requirements are met, and also when the hard requirement is met and only the soft one is unmet or not known (`caution`, as a boss whose only shortfall is a recommended level); **Longer term** otherwise. A skill goal and the Combat Achievement goal require their own leaf (the level, the tier), so they are never "Do now": they stand where the gap puts them. A goal with an unmet or unknown hard leaf, or whose done state is not known, is never in "Do now". An unknown `manual` leaf (one only the user can answer, with "I have this") weighs less in readiness than another unknown (0.9 against 0.7), so the chompy lines of every Western Provinces tier do not push a tier whose every known leaf is met out of "Almost there". Inside a group goals are ordered by `score = value × readiness ÷ (1 + effort)` (5.6), ties by type order and title. Every type has an effort: a quest its length, a diary tier its task count, the Combat Achievement goal the points still needed, a boss and a milestone a stated constant, each plus the experience still needed. The first ten across "Do now", "Almost there" and "Longer term" (the Dashboard shows five) hold at most three goals of one type, and keep a seat for the best diary tier and for the Combat Achievement goal where either stands in "Do now" or "Almost there"; a goal the cap or a seat moved past the tenth says so. The Slayer task is pinned above "Do now" and not scored. The constants live in `rank.js`, provenance ESTIMATE. No score is shown as a number; each row carries `GOAL_WHY`, built from the largest terms of its score ("every requirement is met", "needed for 3 other steps", "a short quest", "45 points to the next tier"), and `GOAL_ORDER` says how the list is ordered. | Base §9.6 as written, with the hard rules the brief's dry run checks (a goal whose hard requirement is unmet or not known, or whose done state is not known, is never offered as one to do now). An unknown is no reason to promise. The constants of 5.6 are set so that a met short quest that three other steps need outranks a boss to farm, and diaries and Combat Achievements reach the first ten: the user asked to "guide progression with the various diaries … achievements". A row that says why it stands where it does can be argued with. |
| D13 | **Skill goals are derived.** For each skill, the lowest level that is the last missing leaf of at least one goal whose done state is `false` (every other hard leaf of that goal met, or an unknown `manual` leaf; soft leaves do not count) makes one goal "Train <skill> to <level>", which leads to exactly those goals; where an unknown manual leaf stays, `GOAL_SKILL` names it as one only the user can confirm. Its readiness is that of the experience still needed (where known), its value the sum of half the values of the goals it completes. A skill that is the last leaf of no goal gets none. Its panel lists the goals it completes, each with its other leaves, and the experience still needed where it is known; the kit check of §15 waits for the Skilling view (part 2). | Base §9.6: "Skill goals are never authored; they appear as the missing requirements of other goals." The "last missing leaf" rule names a level that changes something, and is checkable. Without the exception for manual leaves no skill goal would come from a Western Provinces tier, each of which has a chompy line; the "ability to" lines are soft and do not count at all. |
| D14 | **"What do I need"** (§15) is the page of a goal in the Next steps view (and of a quest or a tier in Quests & Diaries), its crumb "Next steps › <title>". For a boss goal: the readiness lists of its row, the setup of the boss in the mode of `settings.setupMode` (the setup panel of the Bosses view, the switches and the Wilderness switch included) and its Getting there card; for the Slayer task: the setup the Slayer view shows and its Getting there card; for a quest: its requirements with marks, the items it needs with found marks (§15), the enemies with a way to the boss where the catalogue has it, its start, its rewards and its place in the Optimal quest guide; for a diary tier: its requirements with marks (`DIARY_LEVELS_NOTE` beside a level no task of the tier names), the earlier tiers of the area not done, its rewards and the way to its wiki page; for the Combat Achievement tier: points held and needed and the bosses with open tasks of that tier; for a milestone: its requirement tree with marks, a boss in it with a way to its setup, an item with its price; for a skill goal: D13. Getting there of a quest's start and of a diary's area is not built (section 8). | §15's table, fitted to the views as they are: the setup panel and the Getting there card are reused, not drawn again. |
| D15 | **The Achievement Diaries tab.** Per area (the twelve pages, in the game's order of the exporter's file) and tier: done (the exporter's `complete`; without the section the tier's mark, else not known), the tier's requirements from the page (skills with the wiki's boostable mark, quests, quest points, combat level, the additional lines through `lineReq`, what it does not read as markable manual leaves), and the rewards: every bullet, those that matter first. A level of DiarySkillStats above every level the tier's own task table names for that skill is one the wiki adds for a quest or another requirement of the tier: it stays a hard leaf, and `DIARY_LEVELS_NOTE` stands beside it. A reward matters when one of its links names a validated milestone or a method of `transports.json` (an item Getting there can suggest), each said with `DIARY_REWARD_MILESTONE` or `DIARY_REWARD_TRAVEL`. **Closest tiers**: `closest()` of `rank.js` over the diary goals whose done state is `false`, by the group `rankGoals()` gave them, then their readiness (higher first), then their effort (lower first), then the area order; unknown leaves do not keep a tier out, they are counted in its `gap.unknown` and shown as "not known" with their mark; at most five, each with its exact gaps (`DIARY_GAP`: quests, the sum of the levels short and the number of skills they are in, the experience where every short skill's is known, the leaves not known). With diaries not known (no section and no mark) no tier is "closest" and nothing is called done. `DIARY_TIERS_ONLY` always stands: the sync gives tiers, never tasks. | The user: "what is done, what the tier needs, which tiers are closest for this account right now with the exact gaps, and what the tier's rewards unlock"; "honest states where the sync lacks detail". A reward is judged by what GearScape already follows, not by a taste of its own. Every Western Provinces tier has a chompy line only the user can answer, so "every leaf known" would never let one be closest; and a second order beside `rankGoals()` (fewest quests first) would put a tier with millions of experience to go ahead of one a short quest away (rule 20). |
| D16 | **The Combat Achievements tab.** Points held are the exporter's tier counts times the points of each tier (the Combat Achievements page, R1), exact without the task list; the next tier's threshold from the same page: the points the tier **requires** (the page's column or line of points required for its rewards), never a column of the total points its tasks are worth. R4's globals are the cumulative sums of every task's points (2.4), so they are taken as the points available and serve as the dev check of the points per tier, not of the thresholds; where every threshold read equals the bucket's cumulative sum, task 4 stops and reports, since the reader has most likely read the totals. Tasks are grouped by boss through `boss-keys.json`'s `caMonsters` (a monster no row names is a group of its own, without a setup). With the task list: the open tasks at bosses whose row is `ready`, then `caution`, each with a way to the boss's setup (the Bosses view with the boss open), ordered by the wiki's completion figure, most commonly completed first, where task 2 finds one on `oldschool.runescape.wiki`; else by tier, easiest first, then the wiki's id, with `CA_ORDER` of the form `tier`. Without the task list: the tiers' counts and points, every boss's tasks by tier with "not known" done marks, and `CA_TASKS_OFF`, which says how to turn the option on. **Amended by the review of the built work (10.2, finding 11):** with or without the task list the tasks of a group and of the list of the bosses ready stand by the wiki's completion figure first, then tier and id; without the task list the list of the bosses ready (then in caution) holds every task there with its done state not known; the groups stand ready, caution, then the others. A completion figure served only by `sync.runescape.wiki` is never read (rule 1; Q2 of 3.3). **As measured by task 2** (2.4, the amendment's §3.9): the page's column "Points required for rewards" and its rewards' "Required points" are `{{Globals|ca <tier> points}}`, which the wiki expands to the cumulative sums of every task's points (41, 169, 436, 1,100, 1,965, 2,697); by the wiki's own table the threshold **is** that sum, so the stop rule above does not hold for a threshold read from that column (it still holds for one read from "Points in tier", `ca <tier> task points`). The wikitext holds the templates, not the numbers, so the thresholds and the tasks per tier come from the expanded globals (the keys of R4), which the datasets must load beside the page; task 4 and task 5 decide how (an `expandtemplates` request with those keys beside `progress-pages`, or the page rendered) and write it into 5.3 and 5.4. The completion figure is found on `oldschool.runescape.wiki`: `Module:Combat Achievements/completion.json`, a JSON page of a percentage per task id; it joins `progress-pages` (D6), and the order "most commonly completed first" is built. | The user's words; base §2 put per-task tracking out of scope for the base version, §13.6 of the amendment brought it back through the exporter's list. The thresholds and the points per tier are wiki facts read at run time, not typed. A total read as a threshold would tell the user they need every task of a tier, a wrong answer to the user's first ask ("points to the next tier threshold"). |
| D17 | **`milestones.json`** (base §8). About seventy rows: prayers (Protect from Melee, Piety, Rigour, Augury, Preserve), capes (Fire cape, Infernal cape, God capes, Quest point cape, Ava's devices), equipment milestones (Barrows gloves, Dragon defender, Fighter torso, Berserker ring (i), Imbued heart, Ferocious gloves, Slayer helmet (i) …), Slayer unlocks (Malevolent masquerade, Bigger and Badder, Ring bling, Herb sack …), spellbooks and spells (Ancient Magicks, Lunar spellbook, Vengeance, Ice Barrage, Thralls), transport (Fairy rings, Spirit trees, Ardougne cloak 1, Explorer's ring 2, Morytania legs 3, Kandarin headgear 1, Rada's blessing 4, Royal seed pod, Slayer ring (eternal)), access (God Wars Dungeon, Warriors' Guild, Myths' Guild …) and others (Bonecrusher, Rune pouch, Ornate rejuvenation pool, Book of the dead, Zenyte shard). A row is `{ id, name, kind, page, requires, have, weight, tags, evidence: [{ page, quote }], validated, source }` (5.5). Only `validated` rows are goals; the validator holds every quote to the plain text of a saved page (Unlockable content, the notable quest unlocks, the leads of R5 and R6, the travel plan's saved sources) and every leaf of `requires` and `have` to a quote, as `validateTransports` does; `weight` (1 to 5) is a judgement, ESTIMATE, and the only number of the row not backed by a quote. | Base §8 names the table; the travel plan's `transports.json` showed the form a person can check. The list is the research's fifty plus the unlocks the boss requirements and the quest unlocks name most. |
| D18 | **A milestone is "had"** by its `have`: an item found in the synced bank, a quest finished, a Slayer unlock the exporter names, or the user's mark `progress:milestone:<id>`; `have` null means the milestone is had once its `requires` is met (a gate, such as access to an area). A milestone whose `have` is not known has the done state `null` (D11): it stands under "State not known" with `GOAL_STATE_UNKNOWN` and "I have this", never as missing and never under "Do now", even where its requirements are met (its row says so with `GOAL_MET`). | The sync says nothing of a scroll read or a prayer unlocked; only the user can. |
| D19 | **Where the code lives.** Pure: `src/shared/progress/quests.js`, `questGuide.js`, `diaries.js`, `combat.js` (readers, tasks 3 and 4), `catalogue.js` (the progress catalogue from the datasets, task 5), `goals.js`, `rank.js`, `check.js` (task 7), `questsView.js`, `diariesView.js`, `combatView.js`, `panels.js` (task 8). Main: `src/main/wiki/progressSources.js` (loaders, task 5); `engines.js` gains `progress`, `goal`, `quests`, `diaries`, `combat` (task 9), reusing its own builds (the boss rows, the task facts, the item index). | The pure modules can be tested without the engines; the engines decide when to build. |
| D20 | **Recomputed on every sync, built once per change.** The progress build of an account is kept under a key of its own: the account's `accountDataKey` (which holds the sections the boss list reads, `ca` and `diaries` among them, and every manual entry), the experience of every skill (that key reads levels only, `levelsOf`), the section `questPoints`, the Slayer section's `unlocks` and the current task's `amount` (that key reads the task through `taskOf`, which keeps neither), and the fetch times of the list datasets and the four progress datasets. A new sync that changes nothing a goal reads gives the same object. The build yields between goal types. Budgets in 5.12. | The user: "Everything recomputed from the synced account each time ... suggestions change as the account changes." With RuneLite running an account is stored three times a minute; experience changes with every kill, so the amount left of the task, which falls with the same kills, adds no rebuild. Without the unlocks a Slayer reward bought would leave the `slayerUnlock` leaves and the milestones' `have` with their old answer, and the pinned task's "{amount} left" would stand still while the user kills. |
| D21 | **The IPC surface.** `progress.next()`, `progress.goal(goalId)`, `progress.quests()`, `progress.diaries()`, `progress.combat()` answer for the active account; `account.setQuest(name, state, accountId)` and `account.setUnlock(id, have, accountId)` with `progress:` ids write for it. Each handler checks its argument's form and length; whether the data has such a goal or quest is the engines' to say (`null` where it has none). | The style of the existing calls (base §3, §16.7). |
| D22 | **The rail, kept simple** (Q3). "Combat" stays Bosses, Slayer, then the room for Upgrades; "Progress" holds Next steps, then **Quests & Diaries** (the reserved id `quests`, one view with three tabs: Quests, Achievement Diaries, Combat Achievements; `state.tab` `'quests'`, `'diaries'`, `'combat'`), then the room for Skilling. That is ten items today (labels count) and twelve after part 2; the slide of the active bar, written to twelve today, is written up to sixteen items (`theme.css`) as headroom. One new icon: a signpost (Next steps); Quests & Diaries keeps the quest scroll the rail already has. The view ids are `next` and `quests`. Next steps is also the Dashboard's card (D23). | The user asked for a tidier, simpler app with a grouped sidebar that scales; amendment §19 and the reserved slot name one "Quests & Diaries" view. Combat Achievements are progress on achievements, as the user put it, and sit beside the diaries; their tasks still open the boss's setup in the Bosses view. |
| D23 | **The Dashboard** shows a card "Next steps" between the task strip and the ready bosses: the first five of the ten of D12 (the Slayer task is the strip's), each as a goal row, and "All next steps". A goal row opens its page in the Next steps view. | Base §11: the Dashboard carries Next steps; the task strip already says the task. |
| D24 | **Sentences** (rule 18): a new §9.11 of the catalogue with the codes of 5.8; the requirement lines keep `REQ_MET`, `REQ_MISSING`, `REQ_NOT_FOUND` and `REQ_UNKNOWN` and gain `REQ_MARKED`, `REQ_BOOSTABLE` and `REQ_TO_START`. Every code carries the provenance of what it states: what the sync says ACCOUNT, what the wiki says WIKI, GearScape's own rules RULE, its order and weights ESTIMATE. | One catalogue; the boss list and the progress views say a requirement in the same words (travel plan D20). |
| D25 | **The fixtures.** `test/fixtures/progress`, cut by `scripts/fixtures/cut-progress-fixtures.mjs` from `SAVED\stage-3b` and `progress-research-7k2`: four diary pages whole (Western Provinces, Morytania, Lumbridge & Draynor, Kourend & Kebos), the Optimal quest guide and its template whole, the Combat Achievements page whole, the whole `combat_achievement` bucket, the quest rows of a chosen set of quests and the closure of their prerequisites (Dragon Slayer II, Recipe for Disaster with its subquests, Monkey Madness II, Desert Treasure II, Song of the Elves, Lunar Diplomacy, Animal Magnetism, Nature Spirit, Ghosts Ahoy, Cook's Assistant, and every quest the four diary pages name; task 6 adds the quests its fixture milestones name and cuts again), the quest list's rows of those quests and every miniquest row in the page's own table markup, the names of RuneLite's `Quest` enum (`quest-enum.json`: the display names in the enum's order with the commit, cut from R8), the leads of the milestones, and `sections.json` (the invented diary tiers, Combat Achievement tiers and task lists of the four banks, 5.2). The slices of `test/fixtures/setup` gain the items those quests need (`setup-extra-names.json`). | One set of slices serves every folder, as since stage 3a. The closure makes every quest a requirement tree names resolvable. The milestones are written in task 6, after task 2's cut, so the cutter learns their quests there. |
| D26 | **The dry run's own check** (task 12) evaluates every leaf of every goal itself from the account's sections (levels, quest states synced then by hand, diary tiers, quest points from the dataset's list, Combat Achievement points from the tier counts and the page's points), without `evaluate.js`, `goals.js` or `rank.js`, and holds every view to it: no thrown call, no leaf both met and missing, no goal suggested in "Do now" with a leaf that is unmet or not known, no goal among "Do now", "Almost there" and "Longer term" whose done state the check cannot know (a quest without a state, a tier without the section or a mark, a milestone whose `have` it cannot answer), no unmet leaf left out of a goal's missing list, no done goal listed, no number shown for an unknown section, at most three of one type in the first ten, the same view twice from the same input, the budgets of 5.12, no request. A golden table of six requirement trees worked out by hand from the saved pages (three quests, two diary tiers, one milestone) is held on the saved data. | As the Wilderness plan's D22: a check that asks the code for its own answers cannot see a wrong one. The brief names four of the faults. |
| D27 | **The smoke runs the new views.** The seeded profile holds the progress datasets cut from the fixtures and an account with diaries, Combat Achievements with the task list, and every fixture quest finished but two; the views' smoke steps open Next steps and the page of its first boss goal (setup and Getting there drawn), then Quests & Diaries on each tab: Quests and the page of an unfinished quest, Achievement Diaries with an area open, and Combat Achievements; `seededRunProblems` asks the engines for the same and runs `checkProgress`. | The brief asks for the smoke to open the new views with seeded data; the setups of a boss goal are the same calls the Bosses view's smoke already holds. |
| D28 | **The game's names of quests.** The exporter names quests as RuneLite's `Quest` enum does (2.2), and the wiki's pages do not always match: no rule turns "Recipe for Disaster/Freeing Evil Dave" into the game's name, and the exporter has, as far as is known, no entry for the parent "Recipe for Disaster". R8 saves the enum's source; `src/shared/data/quest-names.json` (task 3) lists every wiki page (quest, subquest or miniquest) whose game name `sameQuest` does not find, as `{ page, game, parent: string|null }`, and `validate-curated.mjs` holds it to the saved enum: every `game` a display name of the enum, every `page` a page of the saved bucket or a row of the quest list, and (with `complete`) every name of the enum matched by a page through `sameQuest` or by a row of the table. `QuestEntry.name` is the game's name (the table's, else the page's), and the readers, which take the table's rows as an argument, write every quest leaf's `quest` by it (a diary's Awowogei row included). A quest with parts (the rows whose `parent` names it) takes its state from them in `findQuestState(account, name, parts)`: `FINISHED` when all are, `NOT_STARTED` when all are, `IN_PROGRESS` otherwise; not known when any part's state is not known (each part synced, else by hand); a synced state of the parent itself, where the exporter gives one, comes first. The parts reach the evaluator as `questParts` of the context (D8). As measured by task 2: the enum has an entry of the parent, `RECIPE_FOR_DISASTER` ("Recipe for Disaster", id 117), beside its ten parts (`test/fixtures/progress/quest-enum.json`); a state the exporter gives it comes first, as written. | Without the enum the subquests would be named by a guess, Recipe for Disaster would never be known for a synced account (`questStateIn` returns null where ten names begin with it), so Barrows gloves, a golden tree, would never be met, and the Western Provinces leaf of the Awowogei subquest would stay unknown. A table checked against the game's own list cannot drift silently. |

### 3.3 Questions for the user

Each has a default that is safe without an answer; the task named builds the default and its report repeats the question.

| # | Question | Default built until answered | Task |
| --- | --- | --- | --- |
| Q1 | The ruling on the weapon with nothing kept names listed weapons: "the best listed weapon found under the limit, else the cheapest listed found". Where every listed weapon found costs more than the limit, should a weapon the wiki does not list for the setup but which costs the limit or less (a fill, such as a Dragon dagger) be worn before the cheapest listed one? | No: the ruling as written (D1 (b)); a fill only where no listed weapon is found. | 1 |
| Q2 | The wiki's figure of how often players complete a Combat Achievement task. If task 2 finds that the wiki's pages fill it only from WikiSync (`sync.runescape.wiki`, which GearScape never contacts), the order "most commonly completed first" cannot be built. Should GearScape then order by tier (easiest first), or leave the order to the user? **Settled by task 2's data:** the figures are a page of `oldschool.runescape.wiki` (`Module:Combat Achievements/completion.json`), so the order by completion is built; the order by tier stays for a task the page has no figure of. | By tier, easiest first, then the wiki's order, with `CA_ORDER` saying why (D16). | 4, 11 |
| Q3 | The sentences of 5.1 and 5.8; the layout of D22 (Next steps as one rail entry and the Dashboard's card, and one "Quests & Diaries" view whose third tab is Combat Achievements; or Combat Achievements as an entry of its own under "Combat"); the cap of three goals of one type among the first ten and the seats of a diary tier and the Combat Achievement goal (D12). | As written: the simpler layout, one view with three tabs. | 1, 7, 10, 11 |
| Q5 | (The review of the built work, finding 1.) With nothing kept, no weapon of the wiki's list found and no fill under the limit, which weapon should be worn? | The fill of least loss of those the walk would compete (not the strongest), with `RISK_WEAPON_UNKEPT` of the role `cheapestFill`; an empty weapon slot is the other way the finding offered. Asked of the project lead beside Q1. | review |
| Q4 | For an account without the Account Data Exporter, a diary tier and a Combat Achievement tier can be marked "I have this" (D8, D10), which answers their leaves and a tier's done state, and a synced section always outranks a mark. Should GearScape also take Combat Achievement tasks by hand, so that the open tasks can be listed without the exporter's task list? | No: the tier marks are built; tasks are listed only from the exporter's list, and `CA_TASKS_OFF` or `CA_UNKNOWN` says how to get it. | 7, 9 |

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
| C | `src/shared/requirements/wikiReq.js` | `lineReq(pieces, options)`, `linesReq`, `isSoftLine`: the requirement-line grammar moved out of `bossPage.js`, with the forms of D7. | 3 |
| M | `src/shared/bosses/bossPage.js` | Imports `lineReq`; nothing else changes. | 3 |
| C | `src/shared/data/quest-names.json` | The game's names of the wiki pages whose name differs, with their parent (D28). | 3 |
| C | `src/shared/progress/quests.js` | The quest bucket's rows and the quest list's rows → `QuestEntry` (5.3). | 3 |
| C | `src/shared/progress/questGuide.js` | The Optimal quest guide and its notable unlocks (5.3). | 3 |
| C | `src/shared/progress/diaries.js` | A diary page → `DiaryArea` (5.3). | 4 |
| C | `src/shared/progress/combat.js` | The Combat Achievements page → `CaTiers`; the tasks with their monster, type, words and completion; the join with the account's tasks (5.3). | 4 |
| C | `src/shared/progress/catalogue.js` | `buildProgressCatalogue()`: the readers over the datasets and the milestones (5.4). | 5 |
| C | `src/shared/data/milestones.json` | The table (5.5). | 6 |
| M | `src/shared/data/validate.js` | `validateQuestNames` (3, D28); `validateMilestones` (6, 5.5). | 3, 6 |
| M | `src/shared/data/index.js` | `tables.questNames` (3); `tables.milestones` (6). | 3, 6 |
| M | `src/shared/requirements/evaluate.js` | `questKey` exported (3); `qp`, `ca`, `slayerUnlock`; `manual` by its `progress:` id; the diary and Combat Achievement tier marks; a quest's state from its parts (D28); `describeReq` of `slayerUnlock` (D8). | 3, 7 |
| M | `src/shared/requirements/reqReason.js` | `REQ_MARKED` for a marked leaf; `REQ_BOOSTABLE`, `REQ_TO_START` as details (D24). | 7 |
| M | `src/shared/account.js` | `isUnlockId` takes `progress:` ids (D10); `manualMarkId(text)` (7); `SECTION_SOURCES.questPoints` (9). | 7, 9 |
| M | `src/shared/setup/context.js` | `reqContext()` passes `questPoints`, `caTiers` and `questParts` from the call's context (D8). | 7 |
| C | `src/shared/progress/goals.js` | `buildGoals()`: every goal of an account, with its done state (5.6). | 7 |
| C | `src/shared/progress/rank.js` | `rankGoals()`: readiness, value, effort, groups, the cap of three and the seats, `GOAL_WHY`; `closest()` (5.6). | 7 |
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
| C | `src/renderer/components/goalRow.js` | One goal as a row: title, type, the line, why it stands there, what it leads to, the way to its page; the state select or "I have this" of a goal whose state is not known. | 10 |
| C | `src/renderer/components/goalPanel.js` | "What do I need" by type; the setup panel and Getting there for a boss and the Slayer task. | 10 |
| C | `src/renderer/components/reqLines.js` | Requirement lines with their marks and "I have this" / "Undo". | 10 |
| M | `src/renderer/views/dashboard.js` | The card "Next steps" (D23). | 10 |
| M | `src/renderer/frame.js` | `NAV_GROUPS` with `next` and `quests`, the signpost icon (D22). | 10 |
| M | `src/renderer/views/index.js` | The two views in `VIEWS`. | 10, 11 |
| C | `src/renderer/views/quests.js` | Quests & Diaries: the tabs, their state, a quest's or a tier's page (5.10). | 11 |
| C | `src/renderer/components/questList.js`, `diaryList.js`, `caList.js` | The bodies of the three tabs. | 11 |
| M | `src/renderer/datasetLabels.js` | Labels of the three datasets. | 5 |
| C | `src/renderer/styles/progress.css` | Goal rows, requirement lines, the tabs. | 10, 11 |
| M | `src/renderer/styles/theme.css` | The slide of the active bar up to sixteen items (headroom). | 10 |

### 4.4 `scripts`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `scripts/data/fetch-3b.mjs` | The requests of 2.3, the cap and part 1's budget read from the one log of the stage. | 2 |
| C | `scripts/data/milestone-pages.json` | The titles of R5 and R6, the pages task 6 reads its rows on. | 2 |
| M | `scripts/data/saved.mjs` | The folder `stage-3b` (5.2). | 2 |
| C | `scripts/fixtures/cut-progress-fixtures.mjs` | Cuts `test/fixtures/progress` (D25); task 6 adds the quests of its fixture milestones and cuts again. | 2, 6 |
| M | `scripts/fixtures/cut-setup-fixtures.mjs`, `scripts/fixtures/setup-extra-names.json` | The items the fixture quests need. | 2 |
| M | `scripts/data/seed-cache.mjs` | The four datasets from the saved data and from the fixtures. | 5 |
| M | `scripts/data/check-parsers.mjs` | The progress readers over the saved data: counts and problems. | 5 |
| M | `scripts/data/validate-curated.mjs` | `quest-names` held to the saved enum (3); `milestones` held to the saved pages (6). | 3, 6 |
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
| C | `test/shared/requirements/wikiReq.test.js`, `test/shared/progress/quests.test.js`, `questGuide.test.js`, `test/shared/data/questNames.test.js` | Task 3. | 3 |
| C | `test/shared/progress/diaries.test.js`, `combat.test.js` | Task 4. | 4 |
| C | `test/main/wiki/progressSources.test.js`, `test/shared/progress/catalogue.test.js` | Task 5. | 5 |
| C | `test/shared/data/milestones.test.js` | Task 6. | 6 |
| C | `test/shared/progress/goals.test.js`, `rank.test.js`, `check.test.js` | Task 7. | 7 |
| C | `test/shared/progress/panels.test.js`, `questsView.test.js`, `diariesView.test.js`, `combatView.test.js` | Task 8. | 8 |
| C | `test/renderer/views/next.test.js`, `quests.test.js`, `test/renderer/components/goalRow.test.js`, `goalPanel.test.js`, `reqLines.test.js`, `questList.test.js`, `diaryList.test.js`, `caList.test.js` | Tasks 10, 11. | 10, 11 |
| C | `test/scripts/dryRunProgress.test.js` | Task 12. | 12 |
| M | Existing tests of every modified file; `test/renderer/views/samples.js` (samples of the two views, each tab of Quests & Diaries); `test/main/engines.test.js`; `test/main/ipc.test.js`; `test/preload.test.js`; `test/main/sync/accountStore.test.js`, `exporter.test.js`; `test/shared/requirements/evaluate.test.js`; `test/shared/setup/wilderness.test.js`, `wildernessSetup.test.js`, `reasons.test.js`; `test/scripts/dryRunWilderness.test.js`, `smokeProfile.test.js`, `dryRunReport.test.js`; `test/main/smoke.test.js`; `test/renderer/frame.test.js`, `theme.test.js`, `views/index.test.js`, `views/dashboard.test.js` | Updated contracts. | all |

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
         order; SelectionRisk.weaponUnkept = { name, gp: loss, role: 'cheapest' }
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

**The task facts** (D3): in `taskFacts()` of `engines.js`, `wilderness: hasTier && isWildernessTask(state.master, state.location)`. `src/shared/slayer/taskName.js` holds the one reading: `namesWilderness(text) → boolean` (the pattern of `travel.js` before, false for anything that is not text), `isWildernessMaster(name) → boolean` (Krystilia, as `taskKey()` compares a name) and `isWildernessTask(master, location)` (either). `travel.js` imports the first two: its fold keeps the places whose label or page names the Wilderness and says `WILDERNESS_TASK` only of the master form, for Krystilia; a task with a location takes Konar's way of D17 of the travel plan before the fold, so the fold of a task without a master says no `WILDERNESS_TASK` at all. `buildSetup` says `WILDERNESS_TASK` of the form `master` for Krystilia and of the form `location` for a location that names the Wilderness and a master that is not hers or not known.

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
- 3: ammunition a weapon fires is held against the limit by the price of 100: within it; or `RISK_AMMO` with `over` names it, no candidate of the kind found is within it and none with a price costs less; or `RISK_AMMO_NO_PRICE` names it and no candidate of the kind found has a price. The candidates are the walk's (`slotCandidates(ctx, call, 'ammo')`): the row's ammunition where a weapon row asks for it, else the listed copies of the kind, else the fills of the kind (as built: a fill is held to the same veto, so the invariant holds fills too).
- 8: at kept 0 the weapon is excused only where `RISK_WEAPON_UNKEPT` of the role `cheapest` names it, no listed found weapon is wearable and cheap and none costs less to lose, or where no listed weapon is found and no cheap fill exists and `RISK_WEAPON_UNKEPT` without a role names it; the role `cheapest` stands at kept 0 alone; at kept 1 or more as today.

`slotCandidates(ctx, call, slot)` answers for the weapon and the ammunition too (as built): `{ ownedId, name, cheap, listed }` for the weapon (the listed weapons found that today's walk accepts, of every part, else the fill among what is cheap), and `{ ownedId, name, cheap, priced, listed }` for what the weapon fires, `cheap` there of a stack of `AMMO_STACK`, which `select.js` exports. The 9c check of a fill (`checkSetup`) reads the fills of what a weapon fires under the rule by the same veto (those of which 100 cost the limit or less; where none, the priced ones whose 100 cost least; where none has a price, all).

**The dry run's own check** (`dry-run-wilderness.mjs`) gains two faults, each by its own numbers and by its own reading of the variant's weapon and ammunition lists against the bank (the parsed page as data; nothing of `risk.js` or `select.js`): `weaponOverLimit` (kept 0: a weapon over the limit worn where a listed found weapon is within it, or a listed weapon worn where another listed one found costs less to lose and both are over) and `ammoOverLimit` (a stack of 100 over the limit worn where a listed found copy of the kind is within it). Their report lines are "wilderness weapons over the limit" and "wilderness ammunition over the limit", and either above 0 fails the verdict.

As built (task 1): the check parses the gear page of the variant from the seeded `gear-tables` with `parsePage` of `src/shared/setup/page.js` (its one new import besides `sectionValue`), reads the names of the cells (the first parts, else the switches, for "costs less"; every part for "within"), matches them to the account's sections by its own lookups (item page and equipment name, a broken copy left out), leaves out a weapon that takes both hands where a row of required items locks the shield, and reads the labels' words for a kind of weapon (`labelAsks()`: crossbow, blowpipe, bow, atlatl, chinchompa, scythe), since the app's label hint passes the other weapons over (Vorkath's "Ranged (crossbow)" and the late bank's Toxic blowpipe); where no listed weapon found is of the kind the labels ask for it says nothing of the weapon. It knows nothing of the conditions of a cell (the antler bolts of the King Black Dragon's table are for the Hunters' sunlight crossbow alone); no synthetic bank holds such a copy.

### 5.2 Saved data, fixtures and the account sections (task 2)

**`scripts/data/fetch-3b.mjs`**

```
node scripts/data/fetch-3b.mjs --saved <dir> --step pages|quests|list|globals|leads|completion|runelite [--titles <a|b|…>] [--yes]
```

Exports `USER_AGENT`, `CAP = 30`, `PART1_BUDGET = 14`, `PART = '3b1'`, `FOLDER = 'stage-3b/data'`, `LOG_FILE` (`stage-3b/data/requests.json`, the one log of the stage), `FILES`, `R1_TITLES`, `QUEST_QUERY`, `GLOBALS_KEYS`, `RUNELITE_QUEST` (`{ repository, file }`), `wikiCounts(log) → { all, byPart: { [part]: n } }`. The steps are R1 to R4, `leads` (R5 and R6: the titles of `scripts/data/milestone-pages.json`, 50 a request), `completion` (R7: the titles `--titles` gives, read from R1 by task 2, or the bucket query of `combat_achievement` with every field R1's schema names) and `runelite` (R8: the head commit of `master`, then `Quest.java` at that commit, the commit written into `rl_quest_commit.json`). The log is a list of `{ request, file, part, url, titles, status, bytes, at, host, by }`, as `fetch-getting-there.mjs` writes it with two more fields: `host` (the wiki's, or GitHub's for R8) and `by` (the stage part whose script sent it, `'3b1'` here; part 2's scripts write `'3b2'` and append to the same file). Before each wiki request the script reads the log afresh and refuses to send where `wikiCounts(log).all` is 30 or `byPart['3b1']` is 14. A run refuses a root without the folder `stage-3b/data` (made by hand, with its README, before the first run) and a `--saved` that names a `.runelite` folder.

As built (task 2): the script also exports `DIARY_TITLES` (the twelve diary pages in the exporter's order of regions), `QUEST_FIELDS`, `QUEST_LIST_PAGE`, `leadsFile(n)`, `leadBatches(pages) → [[title]]` (50 a request, each title once), `wikiRefusal(log, part) → string|null` (the cap for every part, part 1's budget for `'3b1'` alone; part 2's scripts can ask it for `'3b2'`) and `fetchArgs(argv) → { saved, step, titles, yes }`. `FILES` is `{ pages, quests, list, globals, completion, caBucket, commit, questEnum }`. `GLOBALS_KEYS` are the 21 keys the pages of R1 use (2.3). `fetch3b({ root, step, yes, titles, pages, caFields, fetchImpl, log, now }) → { requests, github, written, kept, failed, counts }` (`counts` is `wikiCounts` of the log after the run); an entry without `host` counts as one to the wiki, one without `by` under `unknown`. The two GitHub files are one job: both are written once both answers are good, and one without the other stops the run. `rl_quest_commit.json` is `{ repository, ref, commit, date, url, file }`, not GitHub's whole answer. `joined` and `notAnswered` are exported by `fetch-getting-there.mjs` and reused. `scripts/data/milestone-pages.json` is `{ about, titles, elsewhere }`: 74 titles (the research's fifty under the titles the wiki answered them with, then 24 that D17 and the notable quest unlocks name), and under `elsewhere` the pages of D17 whose whole text `getting-there/data/sources_0.json` already holds (Ancient Magicks, Lunar spellbook, Spirit tree, Royal seed pod, the diary items), which are not asked for again.

**`scripts/data/saved.mjs`** returns besides what it returns now (each `null` until its file is saved):

```
progressPages:   Map<title, { title, revid, timestamp, content }>   R1, a page also under each title it was asked by
questRowsFull:   [raw quest bucket row]                              R2
questListHtml:   string                                              R3's parse.text
globals:         { [key]: number|null }                              R4; a key the wiki could not expand is null
milestoneLeads:  Map<title, page>                                    R5, R6, with hops as pagesWithHops reads them
caCompletion:    the raw answer of R7 | null
questEnum:       { commit, source: string } | null                   R8
stage3bRequests: [log entry] | null
```

As built: `caCompletion` is the raw answer of `ca_completion_0.json` (R7 as sent: the page `Module:Combat Achievements/completion.json` and the two templates), else of `ca_0.json`. `saved.mjs` also exports `globalsText(keys)` (the text R4 asks the wiki to expand, `@@GS <key>@@{{Globals|<key>}}@@/GS@@` a line) and `readGlobals(wikitext) → { [key]: number|null }`, so the markers live in the module that reads them; `fetch-3b.mjs` imports the first.

**`test/fixtures/progress`** (D25): `diaries/<title>.wiki.txt` (four pages, each with the first line `<!-- <title> rev <revid> <timestamp> -->`), `optimal-quest-guide.wiki.txt`, `recommended-quests.wiki.txt`, `combat-achievements.wiki.txt`, `ca-rows.json` (the whole bucket), `quest-rows.json`, `quest-list.html` (the rows of the fixture quests and every miniquest row), `quest-enum.json` (`{ commit, names }`: the display names of R8's enum in its order, read by the cutter with a regex of its own), `milestone-leads.json`, `unlockable-content.wiki.txt` (the saved page of Getting there, for the milestones' quotes), `sections.json`, `README.md` (where each comes from, the closure rule, and that `sections.json` is invented).

As built (task 2, 1.50 MB): a diary file is named by the slug of its title (`diaries/western-provinces-diary.wiki.txt`, `pageSlug` of the setup cutter), and the guide, its unlocks and the Combat Achievements page carry the same first line. `ca-completion.json` is added: R7's page `Module:Combat Achievements/completion.json` as `{ title, revid, timestamp, content }`, its content the JSON text `{ "<task id>": percent }` (655 figures). `quest-enum.json` is `{ commit, file, names }` (213 names). `milestone-leads.json` is `{ pages: [{ title, revid, timestamp, content }], redirects: [{ from, to }] }` (71 pages, 5 redirects). `quest-rows.json` holds 145 rows on 135 pages (151 on 141 since task 6, 5.5): the closure follows every link of a row's `requirements` (and of the four diary pages) that names a page of the bucket, read case-insensitively, until no row adds one. `quest-list.html` holds the three tables of quests, each behind its `<h2>` heading, with the table's tag and header row and 146 rows (14 free-to-play, 113 members', 19 miniquests; 151 with 118 members' since task 6). `unlockable-content.wiki.txt` has no first line (saved without revision data). The cutter exports `DIARY_FIXTURES`, `CHOSEN_QUESTS`, `DIARY_AREAS`, `BANK_PROGRESS`, `questClosure`, `questItemNames`, `questListSlice`, `enumNames` and `bankSections`. `test/shared/progress/data.js` also hands out `caCompletion()`, `questEnum()` and `unlockableContent()`, and `DIARY_FIXTURES`, `PROGRESS_BANKS`. Task 4 added `globals.json`, R4's globals as `readGlobals` reads them (`{ [key]: number }`, 21 keys), which the cutter writes from `saved.globals` (it refuses to cut without them) and `globals()` hands out; the cut is otherwise byte for byte the same.

The items of the fixture quests (the item links of their `items_required` that the saved item rows carry, 501 names; 522 since task 6) are the list `questItems` of `scripts/fixtures/setup-extra-names.json`, which the setup cutter reads beside `names`; the progress cutter refuses to cut while that list differs from its quests and prints the list it should be. The setup slices grew from 2.72 to 2.98 MB (item rows 2,191 to 2,894; 2.99 MB and 2,925 since task 6), so `test/shared/setup/fixtures.test.js` holds the folder under 3.5 MB now (3 MB before).

**`sections.json`**, one entry per synthetic bank:

```
{ [bank]: {
    diaries:    { [area as the exporter names it]: { easy, medium, hard, elite: boolean } },   all twelve areas
    caDone:     { [tier]: [task id] },        the tasks done; the tiers' `completed` are their counts
    openQuests: [quest name]                  besides the profile's OPEN_QUEST
} }
```

`early`: no tier and no task done. `mid`: Easy and Medium of eight areas, Hard of Varrock and Lumbridge & Draynor, Combat Achievements Easy and Medium complete and 30 Hard tasks. `late`: every Hard, five Elites, Combat Achievements up to Master complete and 40 Grandmaster tasks. `edge`: as `mid`, with Monkey Madness II and Song of the Elves open. The task lists name the lowest ids of each tier of `ca-rows.json`.

As built: the eight areas of `mid` are Ardougne, Desert, Falador, Fremennik, Kandarin, Lumbridge & Draynor, Morytania and Varrock (so Karamja, Kourend & Kebos, Western Provinces and Wilderness have no tier done, and Western Provinces Easy stays open for R17's test); the five Elites of `late` are Ardougne, Desert, Falador, Lumbridge & Draynor and Varrock. `caDone` holds all six tiers, empty where nothing is done; `openQuests` is empty but for `edge`.

`testAccount(bankName, at, { progress })` of `scripts/smoke-profile.mjs` gains the option `progress`: `'none'` (the default: today's account, unchanged), `'full'` (the diaries of `sections.json`, and `ca` with its tiers and `tasks`: every row of `ca-rows.json` as `{ id, name, completed }` under its tier, `completed` where `caDone` names its id, as the exporter writes a tier), `'tiersOnly'` (`ca` without `tasks`). The dry run's five forms (5.12) build on it; on the saved data the rows are those of the saved bucket, which have the same ids.

As built: `scripts/smoke-profile.mjs` exports `PROGRESS_FORMS` (`['none', 'full', 'tiersOnly']`) and refuses another form. With `'full'` or `'tiersOnly'` the bank's `openQuests` are left open besides those the option `openQuests` names, and a `diaries` value given by the option outranks the one of `sections.json`. A tier is `{ name, completed, total }` (with `tasks` under `'full'`), `total` the rows of that tier in `ca-rows.json`.

### 5.3 The readers (tasks 3 and 4)

**`src/shared/requirements/wikiReq.js`** (D7)

```
lineReq(pieces, { bossKeys } = {}) → Req   one line of topLevel() pieces: what bossPage.js reads today, and the forms
                          of D7 (2.4's table): a bare quest link and the subquest row by its link → completed;
                          "Completion of [[Q]]", "Completed [[Q]]" (an optional "quest" behind) → completed;
                          "Partial completion of [[Q]]", also behind "and", "Starting [[Q]]", "Progressing [[Q]]"
                          → { t: 'quest', quest, state: 'partial' }; "Started [[Q]]" → started;
                          "Defeat [[Boss]]" → { t: 'kc', boss: <key>, n: 1 } where bossKeys names the page, else
                          manual; anything else → { t: 'manual', text }
linesReq(text, options) → [Req]   every line of a cell or a list (cut at <br> and at bullets), each through lineReq
isSoftLine(text) → boolean        a line that speaks of the "ability to …" (defeat, evade, kill, survive, …): soft
```

Each form is pinned by a test of `wikiReq.test.js` with a line quoted from the fixtures; `bossPage.js` passes no `bossKeys` and reads every row as before.

As built (task 3): the options are `{ bossKeys, questName }`. `questName(page) → string|null` gives the game's name of a page that is a quest and null for one that is not (`quests.js` builds it from the rows and `quest-names.json`; task 4 builds the diaries' from the same). Without it (the Boss page) a quest is read only with its words in front ("Completion of", "Completed", "Finished", "Must have completed", "Partial completion of", "Starting", "Progressing", "Started", each with an optional "the") or in the icon form of today, so a bare link is no quest and `{{SCP|Quest}} [[Desert Treasure II]] (demonic)` stays manual; with it every quest link must name a quest page, so "Completion of the [[Gnome Restaurant tutorial]]" stays manual. Behind the last quest of a line may stand "subquest", "miniquest", "quest", "(partially)" (started, as today), "started" or "(started, …)" (started), "partial…" (partial), "up until …" (partial: "Started [[Legends' Quest]] up until gaining access to the [[Kharazi Jungle]]"), ", for …", "of …", or a bracket that is no "(or …)"; anything else makes the line manual. Quests joined by "and", a comma or ", and" each take the words in front of them or those of the quest before ("Started [[A]] and [[B]]": both started). "Defeat [the] [[Boss]]" finds the boss by `wikiPage`, `name` or `bossPageNames` of `boss-keys.json`. `isSoftLine` also takes "able to …" ("Must be able to defeat"), "capable of killing …" and the wiki's advice ("It is beneficial to have", "is recommended"). The module also exports what `bossPage.js` reads a cell with: `scpOf` (re-exported by `bossPage.js`), `withNotes`, `isNote`, `noteOf`, `cellLines(cell)` (cut at `<br>` and at bulleted lines, the bullet marks dropped), `readLines(cell, { waivers, …options })` and `combineLines(lines)`; `linesReq(text, options)` is `combineLines(readLines(text, options))`. The Boss page's rows before the move are kept as `test/fixtures/requirements/boss-rows.json`, and `wikiReq.test.js` holds the page to them.

**`src/shared/progress/quests.js`**

```
QuestEntry {
  key,        questKey of its name (evaluate.js): the one identity
  page,       the wiki page ("Recipe for Disaster/Freeing Evil Dave")
  name,       as the game names it: the row of quest-names.json for its page, else the page (D28); never a guess
  parent: string|null,                      the game's name of the quest it is a part of (quest-names.json)
  members: boolean|null, qp: number|null,   from the quest list (a miniquest 0); null where it has no row; the qp of a
                                            quest with parts is the wiki's (10 for Recipe for Disaster), shown, never summed
  difficulty, length: string|null,          official_difficulty, official_length as the wiki writes them
  requires: Req,   all of: the skills of the spans (boostable from the span's title), quest points, combat level,
                   the direct prerequisite quests (the bullets one level below "Completion of the following quests";
                   started where the line says so), the top-level "Completion of [[X]]" and "Completed [[X]]" lines,
                   and each other line through lineReq (what it does not read: manual)
  soft: Req|null,  all of: the lines isSoftLine finds ("ability to defeat …"), each a manual leaf
  toStart: [leaf index]   the leaves the wiki marks "required to start"
  items: [{ text, links: [{ title, need }] }]   the bullets of items_required; need: the bullet's leading whole number,
                   else 1; a link that is no item page stays text
  enemies: [{ text, link: string|null }]
  start, ironman: string|null                   start_point and ironman_concerns as plain text
}
readQuestRows(rows, { names, bossKeys }) → { quests: [QuestEntry], problems: [string] }   one entry per page (the eleven
                   rows of "Recipe for Disaster/Full guide" are one page and no quest), in the bucket's order; names:
                   quest-names.json's rows
readQuestList(html, { names }) → { rows: Map<questKey of the game's name, { qp, members, number, mini: boolean }>,
                   problems }   the quest tables and the miniquest table (qp 0, mini true)
questPointsOf(list, quests) → Map<questKey, number>   D9: every row's points, a quest with parts left out
```

As built (task 3):
- `readQuestRows(rows, { names, bossKeys, list })`: `list`, `readQuestList()`'s answer (or its Map), gives `members` and `qp`; without it both are null. `questKey` is exported by `evaluate.js`.
- A skill leaf is `{ t: 'skill', skill, level, boostable }`, `boostable` there only where the wiki's note says "boostable" or "not boostable". `toStart` holds places in `requires.of`, in line order; a list of quests marked "required to start" marks each of its quests.
- The lines are read where they stand. A line of quests below "… following quests:" (any line ending so, "Must have completed the following quests:" and "Completion (or partial completion where stated) of …" among them) is a prerequisite; a list within such a list ("The above quests all require the following quests to be completed:") and every line below a quest, a level or a soft line is not read. The lines below a line read as manual say how it is met: `{ t: 'any', of: [that manual leaf, what the lines below ask] }` ("Access to [[Keldagrim]]" over "[[The Giant Dwarf]] started"). A level with "or", "unless" or "bypass…" behind it is `{ t: 'any', of: [the level, the line as manual] }` ("Slayer 10 '''or''' the gas mask from Plague City"). A note ("Note: …", "You do not need …"), a heading in bold ending in a colon and "None" ask nothing; the lines below them are read as at the top. A level-less quest-point icon in a line is no word of it. Footnote markers (`'"`UNIQ--ref-…-QINU`"'`) and the American count of a floor are dropped.
- `items` entries are `{ text, links: [{ title, need }], depth }`: `depth` the bullet level (0 for a line without), `need` the whole number right in front of the link ("At least 12 [[nail]]s" is 12; "3 [[Fire Wave]] spells '''or''' 3 [[Fire Surge]] spells" 3 and 3), titles with a capital first letter. `enemies` and `items` leave out "None". `ironman` is the lines' words one after the other.
- `readQuestList` rows are `{ page, qp, members, number, mini }`: `page` the row's page, `number` the "#" cell as written (a string: "100.10" for the Culinaromancer, which a number would read as 100.1, Another Cook's Quest's), `members` null for a miniquest (its table does not say). A section's table is the first one with a column "Name" (and one of quest points): the saved page sets a small table of counts before each.

**`src/shared/data/quest-names.json`** (D28)

```
{ source: { file: 'rl_Quest.java', commit }, rows: [{ page, game, parent: string|null }] }
validateQuestNames(table, { enumNames, pages, listNames, complete }) → [problem]
```

As built (task 3): the table is `{ generatedAt, source: { file: 'rl_Quest.java', commit }, rows }`, as every curated table carries `generatedAt`; 11 rows, the ten parts of Recipe for Disaster with their parent ("Recipe for Disaster/Freeing the Goblin generals" is "Recipe for Disaster - Wartface & Bentnoze") and "Vale Totems (miniquest)" → "Vale Totems". `validateQuestNames(table, { enumNames, commit, pages, listNames, complete })`: `commit`, where given, must be the table's; a row whose page `sameQuest` already finds (and no parent) is a problem; with `complete` every row's page must be a page of the bucket or the list, and every name of the enum be met by a game name equal to it, or by a page that is the short form of it and of no other name (the page "Recipe for Disaster" is the short form of eleven). `validate-curated.mjs` holds the table as its ninth (`savedData` gains `questEnum: { commit, names }`, `questPages`, `questListPages`; it exports `questPagesOf`, `questListPagesOf` and `questNamesLine`, the line printed where stage-3b is not saved). `enumNames(source)` moved to `saved.mjs`; the cutter re-exports it.

**`src/shared/progress/questGuide.js`**

```
readGuide(wikitext) → { rows: [{ at, kind: 'quest'|'unlock', name, xp: { [skill key]: number }, train: [{ skill, level }] }], problems }
                      at: the place from 1; train: the markers that stand before the row
readUnlocks(wikitext) → { byQuest: Map<questKey, [{ group, partial: boolean, text, links: [title] }]>, problems }
```

As built (task 3): both take `{ names }` (quest-names.json). A guide row is `{ at, kind: 'quest'|'unlock'|'diary', name, page, xp, train, tier? }`: the guide also lists 24 diary tiers ("Easy [[Ardougne Diary]]", `tier` 'easy', `name` and `page` the diary's page); `name` of a quest is the game's, of an unlock its words ("Balloon transport system to Varrock"), `page` the first page the row links. Experience written as a product ("(7500*10)") is its value; another value that is no number is a problem and left out. `byQuest` is keyed by `questKey` of the game's name; a quest named in several groups has an entry in each.

**`src/shared/progress/diaries.js`**

```
DIARY_PAGES   the twelve titles of R1, in the exporter's order of regions
DiaryArea { area,   as the exporter names it ("Lumbridge & Draynor"), from the page title without " Diary"
            page,
            tiers: { easy|medium|hard|elite: DiaryTier } }
DiaryTier { requires: Req,   all of: the skills of DiarySkillStats (boostable false where its notes say so), Combat,
                             Quest (quest points), the quests of "Quest requirements" (a bare link, the subquest row
                             by its link: lineReq), and each "Additional requirements" line through lineReq (what it
                             does not read: manual)
            soft: Req|null,  the additional lines isSoftLine finds
            forQuest: [skill key],   the DiarySkillStats skills whose level is above every level the tier's own task
                             table names for that skill: levels the wiki adds for a quest or another requirement
                             (DIARY_LEVELS_NOTE beside their leaf; they stay hard leaves)
            tasks: number|null,   the rows of the tier's task table (the effort of 5.6); null without the table
            rewards: [{ text, links: [title], depth }] }
readDiaryPage(title, wikitext, { quests, bossKeys, globals }) → { area: DiaryArea|null, problems: [string] }
```

**`src/shared/progress/combat.js`**

```
CaTiers   { tiers: [{ name, points, threshold: number|null }] }   six tiers, Easy to Grandmaster: the points of a task
                                                                    of the tier and the points the tier requires
                                                                    (never the total its tasks are worth, D16)
readCaPage(wikitext, { globals }) → { tiers: CaTiers|null, problems }   the column "Points required for rewards"
readCaCompletion(content) → { figures: { [id]: number } | null, problems }   R7's page text
CaTask    { id, name, tier, monster: string|null, type: string|null, task: string|null, completion: number|null }
readCaTasks(rows, completion = null) → [CaTask]                    completion: what R7's reader gives, or null
caPoints(caSection, caTiers) → number|null                         Σ completed × points; null without either
joinTasks(tasks, caSection) → { known: boolean, done: Map<id, boolean> }   by name and tier (amendment §13.6)
```

The markup each reader expects is written by its task from the saved answers (2.4 is a guide); the report says what the wiki's markup was where 2.4 was wrong.

As built (task 4):
- **The globals.** A number a page writes as `{{Globals|<key>}}` comes from the globals given, `{ [key]: number|null }` as `readGlobals` of `saved.mjs` reads R4's answer; `src/shared/progress/globals.js` exports `globalKeys(wikitext) → [key]` (each key a page writes, once, in order: what a loader asks the wiki to expand) and `cellNumber(cell, globals) → { value: number|null, key: string|null }` (a plain number such as "1,100", else the first global of the cell; a global not given, or one the wiki could not expand, is `null`, never a number worked out). Both readers take `globals`; the datasets of task 5 must load the expanded globals beside `progress-pages` (the keys of `globalKeys` over the pages, one `expandtemplates` request as R4 was) and pass them. The fixture `test/fixtures/progress/globals.json` is R4's answer as read (21 keys), `globals()` of `test/shared/progress/data.js`.
- **`readDiaryPage(title, wikitext, { quests, bossKeys, globals })`**: `quests` is the `QuestEntry` list of `readQuestRows()`, whose `questNamer(entries)` (exported by `quests.js`, the same reading the quest rows use) names every quest link by the game's name; `names` is not taken, the entries carry it. Without `quests` no link is a quest (each such line manual) and a problem says so. The overview is the section `==Overview==`; its first `<tabber>` is cut at the lines `|-|`, each tab named by its label (`Easy=`); a page without the overview, without one of the four tabs, or with a tab without `DiarySkillStats` gives no area. A tier's `requires` is `all` of, in page order: the parameters of `DiarySkillStats` (each skill, `Combat` as `combat`, `Quest` as `qp`; `Total`, the `…Notes` and the drawing parameters are none; `boostable` is `false` for `{{boostable|n}}`, `true` for `{{boostable|y}}`, absent for a footnote or no notes), then the first cell of each row of the small table headed "Quest requirements" through `linesReq` (a bare link, the subquest by its link, "[[Recipe for Disaster]] fully completed"; the row `[[Quests/List|All quests]]` is `{ t: 'qp', points: <global "quest points"> }`, manual without it), then each row of "Additional requirements" through `linesReq`; a leaf equal to one before it is held once (Lumbridge & Draynor Elite's "All quests" and its `Quest = {{Globals|quest points}}`). `Quest = {{Globals|…}}` without its global is `{ t: 'qp', points: null }` with a problem: task 7's evaluator answers such a leaf `unknown`, and `describeReq` must name it without the null. `soft`: `all` of the additional lines `isSoftLine` finds (none on the twelve saved pages). `forQuest`: the skills of the stats whose level is above the highest level any `{{SCP|<Skill>|N}}` of the tier's task table names (a range "29-42" names 42), in the order of the stats; the task table is the table under `==<Tier>==` whose first line holds `data-diary-tier="<Tier>"`. `tasks`: that table's rows with a cell, **`null` without the table** (with a problem, and `forQuest` then `[]`). `rewards`: `[{ text, links: [title], depth }]`, every bullet of `===Rewards===` under `==<Tier>==` with `depth` its count of bullet marks (1 for `*`), `links` the page links and `{{plink}}` targets, each once; `[]` with a problem without the section. `DIARY_TIERS` (`['easy', 'medium', 'hard', 'elite']`) is exported beside `DIARY_PAGES`.
- **`readCaPage(wikitext, { globals })`**: the table of tiers is the first table with a heading "Points per task"; the threshold is read from its column "Points required for rewards" and nowhere else ("Points in tier" is never read), the points from "Points per task", the tier from the cell `{{plinkt|…|txt=<Tier>}}`, which the wiki draws as two columns and the reader counts so. The table of rewards (heading "Required points") must say the same: where both give a number and they differ, that tier's threshold is `null` with a problem. A table without the column gives every threshold `null` with a problem; a page without the table or without one of the six tiers gives `tiers: null`. On the saved page with R4's globals the thresholds are 41, 169, 436, 1,100, 1,965, 2,697: the cumulative sums of the bucket's points, which is what the wiki's own column states (D16 as amended; the page's footnote on Master and Grandmaster, that a group ironman needs fewer points because the tasks of larger teams are not his, says the same). The points per tier agree with R4's `ca <tier> task points`.
- **`readCaCompletion(content) → { figures: { [id]: number } | null, problems }`** reads R7's page text (a figure outside 0 to 100, or a key that is no id, is left out with a problem); `readCaTasks(rows, figures)` takes that record or a Map. A task's `task` is its plain words without the wiki's `<sup>` notes; a row without an integer id, a name or one of the six tiers is left out. `CA_TIERS` is exported.
- **`caPoints`** is `null` also where a tier of the page has no count in the section, or a tier with tasks done has no points; 0 where no task is done. **`joinTasks`**: `done` holds each task found by name (case not counted) in its own tier's list; `known` is true when every tier the tasks are of has a list (the exporter writes `tasks` only while its option is on).

### 5.4 Datasets and the progress catalogue (task 5)

| Dataset | Loader | Value | Refused when | TTL |
| --- | --- | --- | --- | --- |
| `quests` | `loadQuests` | `{ rows }`, the raw rows of R2's query | fewer than 220 rows, or a row without `page_name` or `requirements` | 24 h |
| `quest-list` | `loadQuestList` | `{ html }`, R3's text | `readQuestList` gives fewer than 170 quests or no miniquest table, or the points of `questPointsOf` (Recipe for Disaster counted once, about 343) sum to less than 330 | 7 d |
| `progress-pages` | `loadProgressPages` | `{ pages: { [title]: { revid, timestamp, content } }, order }` | a title not answered; a diary page without four tiers; a guide of fewer than 200 rows; a Combat Achievements page without six tiers | 24 h, with the revision check of `gear-tables` |
| `combat-achievements` | `loadCombatAchievements` | `{ tasks: [{ name, tier, monster, id, type, task }] }` | as today | 24 h |

`buildProgressCatalogue({ quests, questList, pages, caTasks, milestones, questNames, bossKeys, index })` → `ProgressCatalogue`:

```
{ quests: [QuestEntry], byKey: Map<questKey, QuestEntry>, questPoints: Map<questKey, number> | null,
  questParts: { [questKey of a parent]: [game name of a part] },   D28; plain data, it reaches reqContext
  guide: [GuideRow] | null, unlocks: Map | null,
  diaries: [DiaryArea],                    those whose page arrived and read, in DIARY_PAGES order
  caTiers: CaTiers | null, caTasks: [CaTask] | null, caByGroup: Map<bossKey | 'monster:' + page, [CaTask]>,
  milestones: [Milestone],                 the validated rows whose items resolve through the index
  problems: [string],                      for the log, never the user
  missing: [datasetName] }
```

A dataset without a copy leaves its part null and its name in `missing`; nothing is guessed. The engines keep one catalogue per set of fetch times.

Task 4 left to this task: the readers take the wiki's globals (`{ [key]: number|null }`, 5.3 "As built (task 4)"), without which every Combat Achievement threshold and Lumbridge & Draynor Elite's quest points are `null`. `progress-pages` (or a dataset beside it) must hold them: the keys `globalKeys()` finds on the pages, expanded by one `action=expandtemplates` request as R4 was, read by `readGlobals` (to be moved from `saved.mjs` into `src/shared` for the app), refused where a key a page writes has no number. The catalogue passes them to `readDiaryPage` and `readCaPage`, and the quest entries to `readDiaryPage`.

As built (task 5):
- **Loaders** (`src/main/wiki/progressSources.js`): `DEFAULT_LIMITS = { pageSize: 5000, minQuestRows: 220, minQuests: 170, minQuestPoints: 330, minPages: 16, minGuideRows: 200 }`, `QUEST_FIELDS`, `QUEST_LIST_PAGE`, `parseUrl(page)`, `expandUrl(text)`, `loadQuests`, `loadQuestList(http, { names })`, `loadProgressPages(http, { previous })`. Each refusal is a `WikiError` of kind `invalid`; an error field of the wiki is kind `refused`. A message names counts and the app's own titles, never a text the wiki sent.
- **`quests`** selects only the eight fields the readers read (`page_name`, `official_difficulty`, `official_length`, `requirements`, `ironman_concerns`, `enemies_to_defeat`, `items_required`, `start_point`), not R2's `description` and `json` (`json` is a copy of the other fields: 0.6 of R2's 1.19 MB), and keeps no other field of a row.
- **`quest-list`** is not in `DATASETS`: its loader reads `quest-names.json` (the parents, so that the parent's 10 points are left out of the sum, `questPointsOf(list, names.rows)`), so it is defined by `datasetDefinitions({ travelTitles, questNames, pauseMs, sleep })`, between `DATASETS` and `travel-pages`, with `QUEST_LIST_TTL_MS` (7 d). `datasetDefinitions` throws a `TypeError` without `questNames.rows`; `src/main/index.js`, the dry run and the seed pass `tables.questNames` / `readQuestNames()`. A rendered page can change without a revision of its own (its tables come from templates), so the list has no revision check: it is asked for whole once a week (the open point of task 2).
- **`progress-pages`** is `{ pages: { [asked title]: { revid, timestamp, content } }, order, globals: { [key]: number } }`. The titles are `PROGRESS_PAGE_TITLES` (the sixteen of R1 without the two bucket schemas, `catalogue.js`) and then `PROGRESS_PAGES.completion`; the completion page is optional (missing, or no JSON object `readCaCompletion` reads: left out, and the tasks are ordered by tier). "A title not answered" is `minPages` (16 of 16; a page held whose revision is unchanged counts). The globals are the keys `globalKeys()` finds on the pages held (20 on the saved pages), expanded by one `expandtemplates` request on **every** load, since they change without an edit of the pages that write them; a quiet day is therefore two requests (the revision check and the globals), not one. `readGlobals`, `globalsText` and `globalKey` moved into `src/shared/progress/globals.js`; `saved.mjs` re-exports the first two.
- **`combat-achievements`** keeps `{ name, tier, monster, id, type, task }` (`task` the bucket's wikitext, trimmed; `id` a whole number or null) and has `current: isCurrentCombatAchievements` (`bossSources.js`), so a copy cached before stage 3b is answered once and fetched again.
- **`buildProgressCatalogue`** takes each dataset's value as stored (`caTasks` is the value `{ tasks }` of `combat-achievements`). With the quest list, `quests` holds only the entries the list names (the eight pages of the saved bucket that are no quest of the game are left out, with one problem); without it, every entry. `questPoints` is `questPointsOf(list, questNames.rows)`, null without the list. `diaries` is empty without the `quests` dataset. Item leaves of quests, diary tiers and milestones are given the ids of the item index (`idsOfName`, else `idsOfPage`, as the boss catalogue); an item of a quest or a tier that the index does not know becomes `manual`, a milestone with one is left out. `caTasks` is null without the dataset and where `readCaTasks` keeps no row (a copy without ids), never `[]`. `caByGroup` keys a task by the first row of `boss-keys.json` whose `caMonsters` names its monster, else `'monster:' + monster`. `problems` carry the reader's part in front (`quest bucket: "<page>": …`); `missing` lists the four datasets in the registry's order.
- **Seed and checks**: `scripts/data/seed-cache.mjs` answers the quest bucket, the rendered list, the pages (R1, R7 as saved or among the pages) and the globals (R4) from the saved shape, and exports `readQuestNames()` and `progressValues(raw, { slices, now, questNames })` (the four datasets alone); `fixtureRaw()` of the smoke profile gains `questRowsFull`, `questListHtml`, `globals`, `progressPages`, and its `combatAchievements` are the progress fixture's whole bucket (the same 655 rows with their type and words). `check-parsers.mjs` exports `progressCounts(catalogue, { names })` and `progressLines(counts)`; on `SAVED`: 213 quests, 0 with a problem, 0 prerequisites without an entry, 213 with quest points, 343 points, 23 quest lines left manual, 12 areas, 48 tiers, 52 diary lines left manual, 238 guide rows, 98 notable unlocks, 6 tiers with a threshold, 655 tasks (655 with a figure), 0 enum names without an entry, 1 problem (the eight pages left out).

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

As built (task 6):
- **The table** is `{ generatedAt, about, estimate: ['weight', 'tags'], rows }`: `estimate` names the two fields that are GearScape's judgement (provenance ESTIMATE), and the validator refuses a table without it. 68 rows (prayer 6, cape 7, equipment 19, slayer 4, spell 5, transport 13, access 9, other 5), 67 validated: Thralls is not, since the Magic level of its resurrection spells (38) stands in a column of the Arceuus spellbook's table without the word "Magic" and the page Thrall's lead names none. Rows of D17 and of the research's list left out because no saved page states how they are got or had: Rune pouch (its lead says what it does, not where it comes from), Salve amulet(ei), Ghommal's hilt (no tier named), Graceful (its pieces named only by links the plain text drops), Dwarf multicannon (no item to find); the tradeable gear of the research's list (Abyssal whip, Amulet of fury, Toxic blowpipe, Trident of the seas, …) is part 2's Upgrades.
- **Leaf forms** (base §9.1 with these): an item is `{ t: 'item', names }` without ids (the catalogue gives them, 5.4); a Slayer unlock `{ t: 'slayerUnlock', key, text }` (`superiorMonsters` "Bigger and Badder", `slayerHelmet` "Malevolent masquerade"); what only the user can confirm (the Knight Waves Training Grounds, a prayer scroll read, the Ring bling unlock, the pool built) is the mark of a row, `{ t: 'unlock', id: 'progress:milestone:<id of a row of the table>', text, quoted }`, as transports.json writes its marks; Piety and Chivalry name the mark of the row `knight-waves-training-ground`, the eternal slayer ring that of `ring-bling` (the leads of task 7); a line no field answers is `{ t: 'manual', text }` (Slayer points, honour points, "combined Attack and Strength level of at least 130"). `kc` names a key of `boss-keys.json` (TzTok-Jad, TzKal-Zuk).
- **The validator** is `validateMilestones(table, { questNames, index, pages, slayerUnlockNames, bossKeys, complete })`: `bossKeys` (the boss table, whose keys a kill names and whose names name it in a quote) is added. `questNames` are the quests a leaf may name: the pages of the bucket and of the quest list's rows and the game's names of `quest-names.json` (`milestoneQuestsOf` of `validate-curated.mjs`); quests and Slayer unlock names are held wherever given, items only with `complete` (the fixture index is a slice). With `pages` the row's own page must be saved too. A leaf is named when all its words stand in one quote, case and white space not counted: a quest by its name, a skill by its name and level (a Magic level also by "level N" and "spell", as "Vengeance is a level 94 Lunar spell" writes it), a diary by area and tier, a Combat Achievement tier by its name and "Combat Achievements", a kill by a name of its boss, an item by one of its names, coins by the amount ("130,000"), a mark by its `quoted`, a Slayer unlock and a manual line by their `text`. `MILESTONE_KINDS` and `MILESTONE_TAGS` are exported.
- **Saved data**: the exporter's unlock names are read off `review-opus2-b41c/data/ade_SlayerBuilder.java` (saved with the review of stage 3a): `loadSaved` gains `exporterSlayerSource` (null where not saved) and `saved.mjs` exports `exporterUnlockNames(source)` (the keys of `u.put("…")` in `buildUnlocks()`). The pages a quote may stand on are `milestonePagesOf(saved)` of `validate-curated.mjs`: the leads of R5 and R6 (under every title that led to them), the notable quest unlocks of R1, "Unlockable content" and `getting-there/data/sources_0.json`. `validate-curated.mjs` holds `milestones.json` as its tenth table and prints `milestoneLines(table, pages)`: rows, validated rows, rows by kind, the rows not validated, and "milestones: the pages are not saved" where they are not. On `SAVED`: 0 problems.
- **The fixtures cut again**: `cut-progress-fixtures.mjs` exports `milestoneQuests(table)` (every quest of every row's trees, 29) and `questClosure(rows, diaryPages, extraQuests)`; the cut reads `src/shared/data/milestones.json`. Six pages joined `quest-rows.json` (Mountain Daughter, The Fremennik Isles, Mage Arena I, A Taste of Hope, The Fremennik Exiles, A Kingdom Divided: 151 rows on 141 pages) and five rows `quest-list.html` (151: 14 free-to-play, 118 members', 19 miniquests); nothing else of `test/fixtures/progress` changed but the README. The cutter's rule on `questItems` then asked for 21 more items (522), so `setup-extra-names.json` and the setup slices changed too (item rows 2,894 to 2,925, 2,861 with an id and a value; equipment 1,722 rows; prices 1,285), and the counts pinned on them were worked out again (`itemIndex`, `index`, `setup/fixtures`, `catalogue`, `quests`, `fixtures`, `curated`, `checkParsers`, `smokeProfile`, `dryRunReport`, `progressSources`).

### 5.6 Requirements, goals and the order (task 7)

**The evaluator** (D8). `reqContext(ctx, call)` gains `questPoints`, `caTiers` and `questParts` from `ctx` (the catalogue's; null where missing):

```
quest          the state is findQuestState(account, name, ctx.questParts) (D28): a quest with parts by its parts,
               FINISHED when all are, NOT_STARTED when all are, IN_PROGRESS otherwise, null when one is not known;
               then as today (started, completed, partial with its travel:partial mark)
qp {points}    the points of a quest: ctx.questPoints (D9: a miniquest 0; a quest with parts not counted, its
               parts 1 each)
               lower  Σ points of the quests known FINISHED (synced, else by hand; a part by its own state)
               upper  lower + Σ points of the quests whose state is not known (a quest known NOT_STARTED or
                      IN_PROGRESS adds nothing); +∞ where a quest known FINISHED or of unknown state has no
                      points in the map, or where both the section and the manual states are missing
               the section questPoints, where it is there, is the account's exact count and stands for both
               met lower ≥ points; unmet upper < points; else unknown
ca {tier}      caPoints(section ca, caTiers) ≥ the tier's threshold → met; known and below → unmet; without the
               section: the mark progress:ca:<tier slug> of the tier or a higher one → met, else unknown
diary          with the section as today; without it the mark progress:diary:<area slug>:<tier> → met, else unknown
slayerUnlock   section slayer .unlocks[key]: true → met, false → unmet, missing → unknown
manual {text}  manual.unlocks[manualMarkId(text)] === true → met, else unknown
```

`manualMarkId(text)` of `account.js` is `'progress:manual:' + slugOf(text)`, cut to 200 characters; `diaryMarkId(area, tier)` is `'progress:diary:' + slugOf(area) + ':' + tier`, `caMarkId(tier)` is `'progress:ca:' + slugOf(tier)`; `isUnlockId` takes ids `progress:` and the alphabet of today. A mark is offered (`mark` of the leaf) only where its section is missing. `describeReq({ t: 'slayerUnlock', text })` is its `text`. `findQuestState(account, name)` without `parts` answers as today, so the Getting there and boss callers do not change.

**A goal** (D11):

```
GoalRow {
  id, type: 'quest'|'diary'|'ca'|'unlock'|'bossLearn'|'bossFarm'|'skill'|'slayer',
  title, wikiPage: string|null,
  done: true|false|null,                true: the account has it, never listed in Next steps; null: not known (D11),
                                        listed only in the group unknown
  group: 'now'|'almost'|'later'|'unknown'|null,   null for a done goal and for the pinned Slayer task
  status: 'met'|'unmet'|'unknown',      evaluateReq of requires
  soft: 'met'|'unmet'|'unknown'|null,   evaluateReq of soft; null where the goal has none
  leaves: [{ key, req, status, reason, soft: boolean, note: Reason|null, mark: { id, have: boolean } | null }]
                                        every leaf of requires, then of soft, in tree order, with its reqReason,
                                        DIARY_LEVELS_NOTE as note for a level of forQuest and, for an unknown
                                        markable leaf (unlock, manual, a partial quest, a diary or ca leaf without
                                        its section) "I have this", for a marked one "Undo"
  state: Reason|null,                   GOAL_STATE_UNKNOWN where done is null, else null
  control: { kind: 'questState', name } | { kind: 'mark', id, have: boolean } | null
                                        where done is null: a quest's state select (none for a quest with parts,
                                        whose parts carry it), a diary tier's or a milestone's own mark
  line: Reason,                         GOAL_MISSING where a hard leaf is unmet, else GOAL_UNKNOWN where one is
                                        unknown, else GOAL_MET; a soft leaf is named by GOAL_SOFT in extra
  why: Reason|null,                     GOAL_WHY (rankGoals): the largest terms of the score, the cap or the seat;
                                        null for the pinned task and for the group unknown
  readiness: number, effort: number,    rankGoals' figures, read by closest() and the dry run, never shown
  leads: Reason|null,                   GOAL_LEADS_TO: the goals of done false whose requires name this one
  rewards: Reason|null,                 GOAL_REWARDS: quest experience (the guide), notable unlocks, the diary
                                        rewards that matter, a milestone's name
  extra: [Reason]                       quests: QUEST_LENGTH; bosses: EXPERIENCE (farm) or EXPERIENCE_NONE (learn),
                                        GP_GUIDE; skills: GOAL_SKILL, GOAL_XP; ca: GOAL_CA_POINTS; slayer:
                                        GOAL_SLAYER; any goal with an unmet or unknown soft leaf: GOAL_SOFT
}
buildGoals({ account, catalogue, rows, entries, task, reqCtx }) → [Goal]
    rows: the BossRows of the list; entries: the BossEntries (their hard requirements); task: the SlayerView
rankGoals(goals) → { pinned: GoalRow|null, groups: { now, almost, later, unknown }: [GoalRow], top: [goalId] }
closest(ranked, type, n) → [GoalRow]   the goals of that type and done false, by group (now, almost, later), then
    readiness (higher first), then effort (lower first), then the order of the catalogue; the Diaries tab's Closest
```

A quest goal's `requires` is its `QuestEntry.requires` and its `soft` its `soft`; a diary goal's its `DiaryTier.requires` and `soft`; the Combat Achievement goal's `{ t: 'ca', tier }`; a milestone's its `requires`; a boss's its entry's `hard` and `soft` (the ladder's recommended levels, which decide `caution`); a skill goal's `{ t: 'skill', skill, level }`.

**The order** (D12). Constants of `rank.js`, provenance ESTIMATE:

```
readiness   1 where status is met; else the product over the unmet hard leaves of: skill max(0.2, 1 − xpGap ÷ 500,000)
            (0.5 where the xp is not known), ca max(0.2, 1 − points still needed ÷ 300), quest 0.6, combat 0.7,
            qp 0.6, item 0.8, other 0.5; × UNKNOWN_MANUAL 0.9 for each unknown manual leaf (one only the user can
            answer, with "I have this"), × UNKNOWN_OTHER 0.7 for each other unknown hard leaf; soft leaves do not
            count (they decide caution only)
value       BASE[type] (quest 3, diary 5, ca 4, unlock 2 × weight ÷ 3, bossLearn 3, bossFarm 1, skill 0)
            + 1 for each goal of done false that names it directly, + 0.5 for each two steps away (the two at most 6)
            + bossFarm: 1 per 2,000,000 gp an hour of the guide's rate, at most 2
            + bossLearn: 1 where its ladder tier is the lowest tier with a boss the account is ready for
            + skill: half the values of the goals it completes (D13)
effort      quest LENGTH_HOURS (Very Short 0.25, Short 0.5, Medium 1, Long 2, Very Long 4, else 1);
            diary DIARY_TASK_EFFORT 0.1 × its tasks; ca the points still needed ÷ CA_POINTS_PER_EFFORT 40;
            bossLearn BOSS_LEARN_EFFORT 1; bossFarm BOSS_FARM_EFFORT 0.5; unlock MILESTONE_EFFORT 1; skill 0
            + for every type: the xp still needed ÷ 50,000 + the effort of each unmet quest leaf's own quest
            (one step deep)
score       value × readiness ÷ (1 + effort)
ALMOST_READINESS = 0.6; TOP = 10; TOP_PER_TYPE = 3; TOP_SEATS = ['diary', 'ca']; DASHBOARD_SHOWN = 5; CLOSEST = 5
```

Worked from the constants, as `rank.test.js` pins them with the working beside the assertions: a met Short quest that three goals name scores (3 + 3) × 1 ÷ (1 + 0.5) = 4; a boss to farm with every requirement met and a guide of 4,000,000 gp an hour (1 + 2) × 1 ÷ (1 + 0.5) = 2; a boss to learn on the lowest ladder tier (3 + 1) ÷ (1 + 1) = 2; Western Provinces Easy of 11 tasks with every known leaf met and its chompy line not known 5 × 0.9 ÷ (1 + 1.1) ≈ 2.14; a met Medium quest that nothing names 3 ÷ 2 = 1.5.

Groups and the first ten as D12 says. The first ten are taken in group order (`now`, `almost`, `later`; never `unknown`) and by score, skipping a fourth goal of one type; then, for each type of `TOP_SEATS` with a goal in `now` or `almost` and none among the ten, its best such goal takes the place of the lowest goal of the ten whose type has two or more there. A goal skipped by the cap, or put out by a seat, carries `GOAL_WHY` of the form `capped`; a seated one the form `seat`. `GOAL_WHY` of every other row names, of the terms of its score, at most: `met` (readiness 1), the largest term of value above its BASE (`leads` with n, `rate` with gp, `learn`, `weight`), and `quick` (an effort of 0.5 or less, with the quest's length where it is a quest) or `points` (the Combat Achievement goal, with the points still needed where they are known). Ties: the higher score, then the type order of `GoalRow.type` above, then the title by the rule of `sortName` of `views/bossSearch.js` (copied into `rank.js`, since `src/shared` imports nothing of the renderer). The group `unknown` is ordered by score as well.

**The invariants** (`checkProgress(model) → [string]`, each a line for a log or a test, never for the user):
1. No leaf key stands among the met leaves of a goal and also among its unmet or unknown ones; `status` and `soft` are what the leaves give.
2. A goal in `now` has done `false`, every hard leaf met and every soft leaf met. One with an unmet or unknown hard leaf stands in `almost`, `later` or `unknown`, and its `line` is `GOAL_MISSING` (with an unmet leaf) or `GOAL_UNKNOWN` (with unknown leaves only).
3. `GOAL_MISSING` names every unmet hard leaf and `GOAL_UNKNOWN` every unknown one, in leaf order.
4. No done goal is listed; a goal whose done is `null` stands in `unknown`, carries `GOAL_STATE_UNKNOWN`, and no other goal stands there; the pinned goal is the Slayer task's, or none.
5. The first ten hold at most three goals of one type and none of `unknown`; a seat type with a goal in `now` or `almost` has one among them; `top` is the ids of the first ten; a goal the cap or a seat moved past the tenth carries `GOAL_WHY` `capped`.
6. No reason holds a number for something not known: `REQ_MISSING`'s `have` is a level the account has; `GOAL_XP` stands only where that skill's xp is known; `GOAL_CA_POINTS` and `GOAL_WHY`'s `points` only where the account's points are known; `GOAL_SKILL` names a level the account does not have.
7. Every reason passes `checkReason`.
8. Building twice from the same input gives equal models.

As built (task 7):
- **The evaluator.** `findQuestState(account, name, parts)`: with parts, the parent's own synced state counts only under its exact name (not the short-form rule, under which a single part "Recipe for Disaster - …" would answer for the whole), then the parts; the parent's state set by hand is not read (no control is offered for it). `questPointBounds(account, ctx) → { lower, upper } | null` is exported (the totals of 5.7 read it); it takes `ctx.questPoints` as a `Map` or a record, holds a quest the account names under the short or long form of one the table holds, and leaves the parents of `questParts` out. `markOf(req, ctx) → { id, have } | null` is exported: the mark that answers a leaf where the sync cannot (an `unlock` of a `progress:` id, a `manual` leaf, a partial quest by Getting there's `travel:partial:` mark while the quest is neither finished nor known not started, a `diary` leaf without the section, a `ca` leaf without the section, there the highest marked tier at or above it). `describeReq` names a `qp` leaf without a number "quest points" and a `slayerUnlock` by its `text` (else its key).
- **The marks** (`account.js`): `isUnlockId` takes `progress:(milestone|manual|diary|ca):…` of the alphabet and no other `progress:` id. `diaryAreaSlug(area)` slugs an area with "&" read as "and" and without " Diary", so `diaryMarkId('Kourend & Kebos', 'hard')` is `progress:diary:kourend-and-kebos:hard` however a page writes the area; `manualMarkId` is null for words without a letter or a digit, its slug at most 184 characters (200 in all).
- **`reqReason`** says `REQ_MARKED` only for a leaf met by a mark of progress (`progress:` ids); the marks of Getting there keep `REQ_MET` (and Getting there its `ROUTE_MARKED`), so its lines do not change. Its result is unchanged; `reqDetails(req, { toStart }) → [Reason]` gives `REQ_BOOSTABLE` (a level with the wiki's boolean `boostable`) and `REQ_TO_START`.
- **`createSetupContext`** takes and keeps `questPoints`, `caTiers` and `questParts` (null by default); `reqContext` hands them on.
- **`GoalRow`** carries besides 5.6: `requires` and `softReq` (the trees), `caution` (a boss whose row of the boss list is `caution`: a recommended level short, a gear gap, a required item or a supply not found; never in `now`, so the list and Next steps agree), `score` (never shown, like readiness and effort; null for the pinned task, as are readiness and effort) and `basis` (`{ order, length, tasks, weight, gpPerHour, tier, lowestReady, need, xpGap, direct, twoSteps, completes, quests }`, what `rank.js` scores by). A leaf is `{ key, req, status, reason, soft, notes: [Reason], mark, gap, goal }`: `notes` in place of `note` (`DIARY_LEVELS_NOTE`, `REQ_BOOSTABLE`, `REQ_TO_START`), `gap` the xp still needed of a level or the points still needed of a tier, `goal` the goal a hard leaf names. The leaves of a choice (`any`) that is met are those of its first met alternative; a key is the leaf's JSON (with `soft:` before a soft one), and a leaf twice in one tree is held once.
- **`buildGoals`** builds every goal, the done ones too (`rankGoals` lists none of them). A boss is a goal only where its entry's `hard` is a list (the Boss page and the ladder at hand), each evaluated with the row's own answer to whether the account is on a task for it. What names a goal: a quest leaf, a diary leaf, a `ca` leaf of the goal's tier or a higher one, the unlock leaf of a milestone's mark, a quest whose notable unlocks link a milestone, and a `kc` leaf a boss goal (beyond the list of task 7's behaviour 3: the Fire cape needs TzTok-Jad). A skill goal's other leaves may be met or only the user's to confirm, as every leaf `markOf` answers (not `manual` leaves alone); its title is the level's own words ("Agility 71"), not "Train Agility to 71", which would be a sentence composed outside the catalogue. Rewards: a quest's experience by the guide as "<n> <Skill> experience" and its notable unlocks' words, a tier's reward bullets that link a milestone (task 8 holds this to `rewardJudge()`: a milestone whose own requirement names the tier, or an item method of `transports.json`, which `buildGoals({ …, transports })` takes), a milestone's name. `GOAL_TYPES`, `LIST_SHOWN` (3), `milestoneMarkId`, `questGoalId` and `diaryGoalId` are exported.
- **`rankGoals`.** A goal is `capped` where it would stand among the first ten without the cap and does not, or where a seat put it out (not every goal the walk passes over: on an account without the exporter that would be most bosses). In each group the goals of the first ten come first, then the others by score. An unlock's value is its base 2 and the term `weight` 2 × (weight − 3) ÷ 3, the same 2 × weight ÷ 3; a skill goal's term is `leads` with `n` the goals it completes. The effort of a tier without a task count, and of an unmet quest leaf's quest without a goal, is 1. `stepOrder(goals)` (the order of the first ten without the cap) and `GROUPS` are exported.
- **`checkProgress(model, { account, caTiers, again })`**: rule 6 is checked where `account` (and for points `caTiers`) is given, rule 8 where `again` is; a model's groups may be the record of `rankGoals` or the list `{ id, goals }` of a NextStepsView. Rule 5 holds the cap as built: every goal of the first ten without the cap that is not among them says `capped`, no more goals say it than the cap and the seats moved, and each group lists the ten first, then the rest by score.
- **Test data**: `test/shared/progress/goalData.js` (the catalogue of the fixtures with the shipped milestones, the forms `full`, `tiersOnly`, `noExporter` and `manual` of an account, the boss rows built as the engines build them, the goals).

### 5.7 View models and panels (task 8)

```
NextStepsView { accountId, pinned: GoalRow|null, groups: [{ id: 'now'|'almost'|'later'|'unknown', goals: [GoalRow] }], top: [goalId],
                order: Reason (GOAL_ORDER), notes: [Reason], sources: { quests, diaries, ca: { source, at } | null },
                counts: { now, almost, later, unknown }, missing: [datasetName] }
GoalDetail    { accountId, goal: GoalRow, panel: Panel }
Panel, by the goal's type:
  quest      { kind, requirements: leaves, toStart: [leaf key],
               items: [{ text, status: 'found'|'partial'|'notFound'|'unknown'|'text', have: number|null, need: number|null, reason }],
               enemies: [{ reason, bossKey: string|null }], start: Reason|null, rewards: [Reason], guide: Reason|null,
               length: Reason|null, ironman: Reason|null, wikiPage }
  diary      { kind, area, tier, requirements: leaves (each forQuest level with its DIARY_LEVELS_NOTE), previous: Reason|null,
               rewards: [{ reason, matters: Reason|null }], wikiPage }
  ca         { kind, tier, points: number|null, need: number|null, tasksKnown: boolean, notes: [Reason],
               bosses: [{ key: string|null, name, state: string|null, activityId: string|null, open: number|null, points: number|null }] }
  unlock     { kind, requirements: leaves, have: Reason (MILESTONE_HAVE, or GOAL_STATE_UNKNOWN of the kind unlock),
               bosses: [{ key, name, activityId }], items: [{ name, price: number|null }], wikiPage }
  bossLearn, bossFarm   { kind, row: BossRow, activityId }        the view asks setup.get and travel.get itself
  slayer     { kind, activityId, travelId, monster: string|null }  activityId: the activity the Slayer view shows (task.shown), whose
                                                                    setup the page draws; travelId: the task's own (task.activityId),
                                                                    whose Getting there the Slayer view draws (task 10)
  skill      { kind, skill, level, have: number|null, xpGap: number|null, completes: [GoalRow] }
QuestsView    { accountId, source: { source, at } | null, manual: boolean, notes: [Reason],
                rows: [{ goalId, name, page, parent: string|null, state: 'NOT_STARTED'|'IN_PROGRESS'|'FINISHED'|null,
                         stateFrom: 'sync'|'manual'|null, settable: boolean,
                         members, qp, difficulty, length, guideAt: number|null, unmet: number, unknown: number, line: Reason }],
                totals: { finished: Count|null, total: number, qp: Count|null, lines: [Reason] }, missing: [datasetName] }
Count         { value: number, exact: boolean }   exact false: a lower bound, said "at least {n}" (QUEST_FINISHED, QUEST_POINTS_HELD)
DiariesView   { accountId, source, notes: [Reason],
                areas: [{ area, page, tiers: [{ tier, goalId, done: boolean|null, doneFrom: 'sync'|'mark'|null, mark: { id, have } | null,
                          requirements: leaves,
                          gap: { quests: number, levels: number, skills: number, xp: number|null, unknown: number, line: Reason },
                          rewards: [{ reason, matters }] }] }],
                closest: [{ area, tier, goalId, gap }], missing }
CombatView    { accountId, source, notes: [Reason], points: number|null, next: { tier, need } | null,
                tiers: [{ name, points, threshold: number|null, reached: boolean|null, completed: number|null, total: number }],
                tasksKnown: boolean, order: 'completion'|'tier',
                ready: [{ task: CaTask, line: Reason (CA_TASK), boss: { key, name, state, activityId } }],
                groups: [{ key: string|null, monster, name, state: string|null, activityId: string|null,
                           tasks: [CaTask & { done: boolean|null, line: Reason (CA_TASK), doneLine: Reason (CA_TASK_DONE) }] }],
                missing }
```

`goalPanel(goal, catalogue, ctx)`, `questsView(…)`, `diariesView(…)` and `combatView(…)` are pure. An item line's mark comes from `ownedCounts` (amendment §17.4): "found" or "partial" where some is found, "not found" only where the pool is complete, else "unknown", as `evaluateReq` judges an item. `QuestsView.rows[].settable` is true only where the sync gives the quest no state and it has no parts; a quest with parts shows the state its parts give (D28). `totals.finished` counts the finished quests of the catalogue (a quest with parts once, by its derived state) and is exact only where every quest's state is known; `totals.qp` is the section `questPoints` where there is one (exact), else the lower bound of 5.6, exact only where its upper bound equals it; both are null where no quest has a state, and the view says "not known" then. `DiariesView.areas[].tiers[].done` is the exporter's `complete`, without the section the tier's mark (`true`) or null; `closest` is `closest()` of `rank.js` (D15) and empty where no tier's done state is `false`. `gap.levels` is the sum of the levels short, `gap.skills` the number of skills they are in, `gap.xp` null unless every short skill's experience is known, `gap.unknown` the leaves not known; `gap.line` is `DIARY_GAP`. `CombatView.points` and `tiers[].reached` and `completed` are null without the `ca` section; `ready` is empty and `tasks[].done` null without the task list.

As built (task 8):
- **Calls.** `goalPanel(goal, catalogue, ctx)` with `ctx { account, reqCtx, index, prices, rows, goals, task, transports }` (`reqCtx` the context of `evaluateReq`: its `counts` and `complete` mark the items; `rows` the BossRows; `goals` every goal of `buildGoals()`, which a diary panel's earlier tiers and a skill panel's `completes` read; `task` the SlayerView); null for a goal of no known type and for a diary goal whose tier the catalogue lacks. `questsView({ account, catalogue, goals })`, `diariesView({ account, catalogue, goals, ranked, reqCtx, transports })` (`ranked` is `rankGoals(goals)`, worked out where it is not given) and `combatView({ account, catalogue, rows })`. NextStepsView and GoalDetail are task 9's (the engines put them together from `rankGoals()` and `goalPanel()`). Each view's `missing` names the datasets it reads of the catalogue's `missing` (quests: `quests`, `quest-list`, `progress-pages`; diaries: `quests`, `progress-pages`; combat: `progress-pages`, `combat-achievements`); `source` is `{ source, at }` of the section it reads, null without it.
- **Exports besides.** `panels.js`: `questItemLines(items, { index, reqCtx })`, `bossRowNamed(rows, name)`, `diaryTierOf(catalogue, goalId)`, `diaryRewards(rewards, judge, { area, tier })`, `previousTiers(area, tier, goals)`, `caGroupBoss(key, tasks, rows)`. `diariesView.js`: `diaryGap(leaves, reqCtx)`. `combatView.js`: `caTaskOrder(a, b)`. `goals.js`: `rewardJudge({ milestones, transports }) → (reward, { area, tier }) → Reason|null`, the one rule of which reward matters, read by the diary goals' `GOAL_REWARDS`, the diary panel and the Diaries view. `rank.js`: `sortName` and `byName`, by which the views order names.
- **The quest panel.** `items[]` is `{ text, depth, status, have, need, reason, links }`: a line is marked by the first item it links (the item it names); `links` holds every item link of the line with its own mark `{ title, name, status, have, need, reason }` (amendment §15 gives each item link a tick; the others are alternatives, the means to make it or what the wiki says does not work, which only the line's words say). A link resolves through `resolveName(index, null, title, null)`, without the group table, so a page of many items ("Pickaxe", "Axe", "Nail"), a spell or a diary is no item. `have` is the count found, 0 only for `notFound`, null for `unknown` and text; `need` the bullet's number, else 1, null for text. `QUEST_ITEM`'s `text` is the item's name, the line's own words stand in `text`. `enemies[].bossKey` is the key of the boss list's row whose key, wiki page or name the link names. `start` drops the wiki's own stop. `guide` is null without the guide and for a quest with parts (the guide lists its parts). `rewards` is `[goal.rewards]` or `[]`.
- **The diary panel and tab.** A reward matters (`DIARY_REWARD_MILESTONE`) where a link names a milestone whose own requirement tree names this area and tier (so "Morytania legs 3:" and the Bonecrusher of Hard Morytania, the fairy rings of Elite Lumbridge & Draynor, but not the Elite Bonecrusher bullet, which improves what Hard gave, nor Hard Kourend & Kebos's "Any slayer helmet can be used in place of a Shayzien helm", which only names one): the earlier rule of task 7 (any link naming a milestone) would have said "This unlocks" of rewards that do not; else (`DIARY_REWARD_TRAVEL`) where a link is a validated item method of `transports.json` (`buildGoals` takes `transports`, and the goals' `GOAL_REWARDS` follow the same rule). `rewards[]` is `{ reason, matters, depth }`, those that matter first, each part in the page's order. `previous` names only the earlier tiers whose goal's done state is `false`. `tiers[].gap` is null for a tier done; `gap` gains `other`, the unmet requirements that are neither a quest nor a level (a combat level, quest points, a kill, an item), which `DIARY_GAP` names (without it a tier short of a combat level would say "Nothing is missing"); levels are counted per skill at the highest level asked of it. `doneFrom` is `'sync'` with the section, `'mark'` for a tier done by its mark, else null; `mark` only without the section.
- **The quests tab.** `rows[].stateFrom` is `'sync'`, `'manual'`, or `'parts'` for a quest with parts whose state comes from its parts (`'sync'` where the exporter gives the quest itself a state, D28), else null. `rows[].notes` holds `QUEST_PARTS` (a quest with parts) and `QUEST_STATE_MANUAL` (a state set by hand); `rows[].line` is the goal's line. `settable` reads the sync alone (`findQuestState` of the account without its states set by hand), so a quest set by hand can still be changed. A part counts through its parent where the catalogue holds the parent: the fixtures give `total` 130 of 140 quests. `totals.lines` holds `QUEST_FINISHED` and `QUEST_POINTS_HELD` where their count is not null.
- **The Combat Achievements tab.** `lines` (`CA_POINTS`, then `CA_NEXT` or `CA_ALL`; empty without the section) and `tiers[].mark` (`{ id, have }`, "I have this" of a tier, only without the section) are added; `tiers[].total` is the wiki's count of the tier's tasks, else the exporter's, else null. `next` is the first tier not reached, null where a threshold before it is not known (then `CA_THRESHOLD_UNKNOWN` among the notes). `groups[]` is `{ key, monster, name, state, activityId, tasks, lines }` by name: `key` null for a monster no row of `boss-keys.json` names, `lines` `CA_GROUP_LEFT` (open tasks at least 1, with their points) or `CA_GROUP_UNKNOWN`, and `CA_NO_SETUP` where the group has no activity. Each task is `CaTask & { done, line, doneLine, completionLine }` (`CA_COMPLETION` where the wiki gives a figure). `order` is `'completion'` where any task has a figure: the tasks by figure, those without one after, then by tier and id (`caTaskOrder`). `notes`: `CA_UNKNOWN` or `CA_TASKS_OFF`, `CA_THRESHOLD_UNKNOWN` per tier, `CA_POINTS_RULE` where the six tiers' points are read, `CA_ORDER` where tasks are listed.
- **The milestone panel.** `have` is null where the account is known not to have it (its line says what is missing). `MILESTONE_HAVE`'s `how`: `marked` for the row's own mark, else by the first met leaf of its `have` (an item or coins `found`, a Slayer reward `slayer`, a mark `marked`), else `quest` (what gives it done; also a milestone without an item of its own, had once its requirements are met). `bosses` are the kill leaves of its trees whose boss is a row of the boss list; `items` every item leaf of `requires` and `have`, each name once, with the least price of its ids (`tradeOfId`).
- **Other panels.** A boss's `{ kind, row, activityId }` (the row null where the list has none); the Slayer task's `activityId` is the SlayerView's `task.shown`, else its `activityId`, its `travelId` (added by task 10) the task's own `activityId` (null for none), and `monster` null (the monster picked is the Slayer view's state); a skill's `xpGap` is its leaf's gap and `completes` the GoalRows of `basis.completes`.

### 5.8 The sentences of progress (tasks 7 and 8; the catalogue's §9.11)

Every code below is new. `{a, b}` in a wording is a part that stands only where its optional parameter has a value; a form "for 1" exists wherever a count can be 1 (`counted()` of `reasons.js`). Numbers go through `formatNumber` unless the row says otherwise. Task 7 adds the codes of goals and requirements, task 8 those of the panels and views; each in the commit of its task, with the amendment's §9.11. As built (task 7): task 7 also added `DIARY_LEVELS_NOTE` and `QUEST_LENGTH`, which its goals carry (the note of a leaf, a quest's extra), so task 8 adds the rest without them; `GOAL_WHY` gained the parts `close` and `far`, `GOAL_SKILL` the parameter `more` (rows below). As built (task 8): the other 35 codes, 54 in all; `QUEST_ITEM`'s `text` is the item's name and its counts are refused where nothing was found; `DIARY_GAP` gained the required count `other`; `CA_TASK_DONE`'s `done` is optional (a parameter of null is no value), its absence the "not known" form; `DIARY_REWARD_MILESTONE` stands only where the milestone's own requirement names the tier; `CA_GROUP_LEFT` is refused for 0 open tasks (the group then has no such line); the four warnings are `QUEST_STATES_UNKNOWN`, `DIARY_UNKNOWN`, `CA_UNKNOWN` and `CA_TASKS_OFF` (rows below).

| Code | Provenance, severity | Parameters (required; optional) | Wording |
| --- | --- | --- | --- |
| `GOAL_MET` | ACCOUNT info | — | "Every requirement is met." |
| `GOAL_MISSING` | ACCOUNT block | items; more | "Missing: {items}{, and {more} more}." |
| `GOAL_UNKNOWN` | ACCOUNT info | items; more | "Not known from your sync: {items}{, and {more} more}." |
| `GOAL_LEADS_TO` | RULE info | n items | n 1: "Needed for 1 other step: {items}." else "Needed for {n} other steps, among them {items}." |
| `GOAL_REWARDS` | WIKI info | items | "The wiki lists as rewards: {items}." |
| `GOAL_ORDER` | ESTIMATE info | — | "Ordered by GearScape's estimate of how much each step leads to, how close your account is to it and how long it takes; the first ten hold at most three steps of one kind. A step whose requirements are not all met, or that the sync cannot say whether you have done, never stands under Do now." |
| `GOAL_STATE_UNKNOWN` | ACCOUNT info | kind | quest: "Whether you have done this quest is not known: the sync gives no state for it. Set its state if you know it." diary: "Whether this tier is done is not known: the sync gives no diary tiers for this account. Mark it if it is done." unlock: "Whether your account has this is not known: the sync does not say. Mark it if you have it." |
| `GOAL_WHY` | ESTIMATE info | form; terms n gp length need seat | terms: "Stands here because {parts}." with the parts, in this order and joined by commas and "and": met "every requirement is met"; close "most of what it needs is met"; far "much of what it needs is not met yet or not known" (as built: exactly one of met, close and far stands, by a readiness of 1, of at least 0.6, or below, so that every row has a part; terms out of order, twice, or `quick` with `points` are refused); leads "it is needed for {n} other steps" (n 1: "for 1 other step"); rate "the wiki's guide gives about {gp} gp an hour"; learn "it is on the lowest tier of the Bossing Ladder with a boss you are ready for"; weight "GearScape counts it among the most useful milestones"; quick with length "it is a {length} quest", without "it takes little time"; points "{need} points take you to the next tier". capped: "It would stand higher, but the first ten hold at most three steps of one kind." seat diary: "Kept among the first ten so that a diary tier is shown." seat ca: "Kept among the first ten so that the next Combat Achievement tier is shown." (`gp` through `formatGp`) |
| `GOAL_SOFT` | RULE info | items; more | "GearScape counts these as advice, not as requirements: {items}{, and {more} more}." |
| `GOAL_SLAYER` | ACCOUNT info | name; amount | "You are on {a/an} {name} task{, {amount} left}. It stands first while it lasts." (the article as `ON_TASK` writes it) |
| `GOAL_SKILL` | ACCOUNT info | skill level items; more confirm | "With {skill} {level}, nothing would be missing any more for {items}{, and {more} more}{, apart from what only you can confirm: {confirm}}." (as built: `items` at most three goals, the rest counted in `more`, as the other lists of a row) |
| `GOAL_XP` | ACCOUNT info | xp skill level | "{xp} {skill} experience to go to level {level}." |
| `GOAL_CA_POINTS` | ACCOUNT info | points need tier | "You have {points} Combat Achievement points, {need} short of the {tier} tier." |
| `GOAL_NONE` | ACCOUNT info | — | "There is nothing to suggest right now: every step GearScape follows is done, or its requirements are not known." |
| `REQ_MARKED` | ACCOUNT info | text | "{text}: you marked this as done." |
| `REQ_BOOSTABLE` | WIKI info | skill boostable | true: "The wiki says {skill} may be boosted for this." false: "The wiki says {skill} cannot be boosted for this." |
| `REQ_TO_START` | WIKI info | — | "The wiki says this is needed to start the quest." |
| `QUEST_STATES_UNKNOWN` | ACCOUNT warn | — | "The sync gives no quest states for this account. They come from the Account Data Exporter plugin in RuneLite; until then you can set a quest's state by hand in Quests & Diaries." |
| `QUEST_STATE_MANUAL` | ACCOUNT info | — | "You set this state by hand: the sync gives none for this quest." |
| `QUEST_FINISHED` | ACCOUNT info | n total exact | exact: "You have finished {n} of {total} quests." else: "You have finished at least {n} of {total} quests: the sync gives no state for the others." |
| `QUEST_POINTS_HELD` | ACCOUNT info | points exact | exact: "You have {points} quest points." else: "You have at least {points} quest points: the sync gives no state for some quests." |
| `QUEST_PARTS` | ACCOUNT info | n | "Its state is that of its {n} parts, which the sync names one by one." |
| `QUEST_ITEM` | ACCOUNT info | text status; have need | found: "{text}: {have} found in your synced bank." partial: "{text}: {have} of {need} found in your synced bank." notFound: "{text}: not found in your synced bank." unknown: "{text}: whether it is in your synced bank is not known." (as built: `text` the item's name; `have` only with found and partial, at least 1; with partial `need` above `have`) |
| `QUEST_ITEM_TEXT` | WIKI info | text | "{text}" |
| `QUEST_ENEMY` | WIKI info | text | "{text}" |
| `QUEST_START` | WIKI info | text | "Start: {text}." |
| `QUEST_LENGTH` | WIKI info | difficulty length | "Difficulty {difficulty}, length {length}, as the wiki gives them." |
| `QUEST_GUIDE` | WIKI info | at total | "Number {at} of {total} in the wiki's Optimal quest guide." |
| `QUEST_NOT_IN_GUIDE` | WIKI info | — | "The wiki's Optimal quest guide does not list this quest." |
| `QUEST_IRONMAN` | WIKI info | text | "For ironmen the wiki notes: {text}" (shown for the ironman modes only) |
| `DIARY_UNKNOWN` | ACCOUNT warn | — | "Which diary tiers are done is not known: they come from the Account Data Exporter plugin in RuneLite. Until then you can mark a tier you have done." |
| `DIARY_TIERS_ONLY` | RULE info | — | "The Account Data Exporter sends which tiers are done, not which tasks, so GearScape shows what each tier needs and not the tasks you have done." |
| `DIARY_LEVELS_NOTE` | WIKI info | — | "No task of this tier names this level: the wiki lists it for one of the tier's quests or other requirements." |
| `DIARY_CLOSEST` | ESTIMATE info | — | "Closest for your account by GearScape's estimate, as in Next steps: the tiers not done that are most nearly met and take least time. A requirement only you can confirm does not keep a tier out; it is shown as not known." |
| `DIARY_GAP` | ACCOUNT info | quests levels skills other unknown; xp | "Still missing: {quests} quests, {other} other requirements, {levels} levels across {skills} skills{, {xp} experience in all}." then, where `unknown` is above 0, " {unknown} requirements are not known." Forms for 1 of each part ("1 quest", "1 other requirement", "1 level in 1 skill", "5 levels in 1 skill", "1 requirement is not known"); a part of 0 is left out; with quests, other and levels all 0: "Nothing known is missing." and the unknown part, or "Nothing is missing." where that is 0 too. `levels` is the sum of the levels short, `skills` the number of skills they are in; `other` (as built, task 8) the unmet requirements that are neither a quest nor a level. Levels without skills, more skills than levels, and `xp` without levels are refused. |
| `DIARY_PREVIOUS` | ACCOUNT info | tiers | "Earlier tiers of this area not done yet: {tiers}." |
| `DIARY_REWARD` | WIKI info | text | "{text}" |
| `DIARY_REWARD_MILESTONE` | RULE info | milestone | "This unlocks {milestone}, one of the milestones Next steps follows." (as built: where a link of the reward names a milestone whose own requirement names the tier) |
| `DIARY_REWARD_TRAVEL` | RULE info | item | "{item} is one of the ways to travel that Getting there can suggest." |
| `CA_UNKNOWN` | ACCOUNT warn | — | "Combat Achievements are not known: they come from the Account Data Exporter plugin in RuneLite. Until then you can mark the highest tier you have reached." |
| `CA_TASK` | WIKI info | name tier; task | "{name} ({tier}){: {task}}" |
| `CA_TASK_DONE` | ACCOUNT info | ; done | true: "Done." false: "Not done yet." without `done` (null): "Whether you have done it is not known." |
| `CA_TASKS_OFF` | RULE warn | — | "The Account Data Exporter sends which Combat Achievement tasks are done only while its option “Combat achievement task list” is on. Turn it on in the plugin's settings in RuneLite, and GearScape shows which tasks are left." |
| `CA_POINTS` | ACCOUNT info | points | "You have {points} Combat Achievement points." |
| `CA_NEXT` | ACCOUNT info | need tier | "{need} more for the {tier} tier." |
| `CA_ALL` | ACCOUNT info | — | "Every tier is reached." |
| `CA_THRESHOLD_UNKNOWN` | RULE info | tier | "GearScape could not read from the wiki how many points the {tier} tier needs." |
| `CA_POINTS_RULE` | WIKI info | easy medium hard elite master grandmaster | "The wiki gives each task points by its tier: Easy {easy}, Medium {medium}, Hard {hard}, Elite {elite}, Master {master}, Grandmaster {grandmaster}." |
| `CA_GROUP_LEFT` | ACCOUNT info | n points | "{n} tasks left here, worth {points} points." (1: "1 task", "1 point"; `n` at least 1) |
| `CA_GROUP_UNKNOWN` | ACCOUNT info | n | "{n} tasks here; which of them are done is not known." (1: "1 task here; whether it is done is not known.") |
| `CA_COMPLETION` | WIKI info | pct | "The wiki says {pct}% of the players it counts have done this task." (`pct` with one decimal) |
| `CA_ORDER` | RULE info | order | completion: "Most commonly completed first, by the wiki's figures." tier: "Easiest tier first, then in the wiki's order: GearScape has no figure of how often players complete these tasks." |
| `CA_NO_SETUP` | RULE info | monster | "GearScape has no setup for {monster}." |
| `MILESTONE_HAVE` | ACCOUNT info | how | found: "Found in your synced bank." quest: "Your account has done what gives it." slayer: "The Slayer reward shop shows it bought." marked: "You marked this as done." |

A milestone whose `have` is not known says so with `GOAL_STATE_UNKNOWN` of the kind `unlock`, on its row and in its panel; the earlier draft's `MILESTONE_NOT_KNOWN`, the same sentence under a second code, is dropped.

The lists of `GOAL_MISSING`, `GOAL_UNKNOWN`, `GOAL_SOFT` and `GOAL_SKILL`'s `confirm` hold `describeReq()` of each leaf, in leaf order; a row passes at most three and the count of the rest in `more`; the panel lists every leaf with its `reqReason()`. `GOAL_WHY`'s parts are fixed phrases of the catalogue chosen by `rank.js` through `terms`; no module but `reasons.js` joins them. The existing `EXPERIENCE`, `EXPERIENCE_NONE` and `GP_GUIDE` stand on boss goals as on the boss list.

### 5.9 The main process (task 9)

**Engines** (`createEngines()` returns besides what it returns now):

```
progress(accountId)          → NextStepsView | null      null: no such account
goal(accountId, goalId)      → GoalDetail | null          null: no such account, or no such goal
quests(accountId)            → QuestsView | null
diaries(accountId)           → DiariesView | null
combat(accountId)            → CombatView | null
questKnown(name)             → Promise<boolean>           the quests dataset has a quest of that name (questKey, by the
                                                          game's name of D28; as built not sameQuest's short form) and
                                                          it has no parts
```

They read `LIST_DATASETS`, `quests`, `quest-list` and `progress-pages` (and `prices` for a milestone panel's item prices), and `tables.questNames`. The progress catalogue is kept per set of fetch times; the progress build of an account under the key of D20 (`progressKey(account)`: `accountDataKey`, the experience of every skill, the section `questPoints`, the Slayer section's `unlocks` and the task's `amount`), on its account build (`built.progress`), with the boss rows from `rowsOf(built)` and the task from `built.task`; a build yields between goal types. A goal panel of a boss or of the Slayer task carries the activity id; the view asks `setup.get` and `travel.get` as the Bosses and Slayer views do.

**The exporter** (D9): `quests.questPoints`, a whole number of at least 0, gives a section `questPoints: { value: { points } }` from the exporter; `SECTION_SOURCES.questPoints = ['exporter']`; `DATA_SECTIONS` of the engines gains it.

**The account store** (D10): `setQuest(id, name, state) → account | null`: `state` one of the three states stores `manual.quests[name]`, `null` removes it; a name of 1 to 120 characters without control characters; at most 400 entries (a TypeError past it, nothing stored); the same object where nothing changes.

**IPC** (D21):

| Channel | Argument | Answer |
| --- | --- | --- |
| `gs:progress:next` | none | `engines.progress(active)` or null |
| `gs:progress:goal` | `{ goalId }`: `^(?:quest\|diary\|ca\|unlock\|learn\|farm\|skill):[a-z0-9 :'(),.&/-]{1,160}$` or `slayer:current` | `engines.goal(active, goalId)` or null |
| `gs:progress:quests`, `gs:progress:diaries`, `gs:progress:combat` | none | the view or null |
| `gs:account:setQuest` | `{ accountId, name, state }` | `manual.quests` after the change; null and nothing stored where the account is not the active one or `engines.questKnown(name)` is false (a quest the dataset lacks, or one with parts) |

`gs:account:setUnlock` is unchanged; `isUnlockId` now takes `progress:` ids (milestone, manual, diary and ca marks).

**Preload**: `progress: { next(), goal(goalId), quests(), diaries(), combat() }`; `account.setQuest(name, state, accountId)`.

As built (task 9):
- **The engines** (`src/main/engines.js`) export `progressKey(account)` beside `accountDataKey`: D20's parts and the account's `mode`, which a quest's page reads (`QUEST_IRONMAN`). `DATA_SECTIONS` holds `questPoints`, so `accountDataKey` holds it too (the boss list's `qp` leaves read the section). The catalogue (`catalogueFor`) is one, kept under the fetch times of the list datasets and of `quests`, `quest-list` and `progress-pages`; the progress build (`progressOf`) is kept on the account build as `built.progress = { key, promise }` under `progressKey` and that key, and yields between the boss rows, the goals and the ranking. Its context of `evaluateReq` is `reqContext` of the build's context with the catalogue's `questPoints`, `caTiers` and `questParts`, and the account as it is now (the build's account holds the experience and the Slayer section of the first sync of its key). The task of `buildGoals` is the SlayerView without `travelHint` (`slayerViewOf`, which `slayer()` now builds on) of the build's task facts with `currentTask()` of the account as it is now, so the pinned goal's amount follows the sync.
- **NextStepsView**: `notes` hold `QUEST_STATES_UNKNOWN`, `DIARY_UNKNOWN` and `CA_UNKNOWN` where the section is missing, then `GOAL_NONE` where no step stands in the three groups and no task is pinned; `missing` is the datasets read (the list datasets, then `quests`, `quest-list`, `progress-pages`) without a copy or named in the catalogue's `missing`; the `at` of `sources` (and of the three views' `source`) is that of the account the build was made for, since D20 keys no time of a section: the renderer takes the age of a section from the account (`account.get`), not from these.
- **GoalDetail**: `goal` is the row as Next steps lists it (the pinned task's included), else the goal as built for one the account has done (its page still opens); null for an id no goal has. A page is kept with the build until the prices have a new copy. The three views are made when first asked for and kept with the build: the same object while nothing a goal reads changes.
- **`questKnown(name)`** reads the catalogue (it waits for the progress datasets) and takes a name by `questKey` alone: a short form ("Desert Treasure II") is no quest here, since a state stored under it would not reach the quest (`questStateIn` reads a stored long name for a short one, not the reverse).
- **The exporter** gives `questPoints` whatever the quest states: a file whose entries have no known state still gives the count.
- **The store**: `setQuest` refuses a name with a control character by `\p{Cc}` (C0, C1 and DEL), and checks the name and the state before it looks the account up.
- **IPC**: `gs:account:setQuest` checks the form of the whole argument first, then the active account, then asks `engines.questKnown(name)`, and answers `{ ...manual.quests }`. Beyond the table, `gs:account:setManual` now refuses a patch that holds `quests` ("a patch without quests, which account:setQuest stores"), as it refuses `unlocks`: without it the page could store a state for Recipe for Disaster or a quest no dataset has around the checks of `setQuest`. The store's `setManual` still takes `quests` (no caller in the app sends them).
- **Tests**: `test/shared/progress/goalData.js` exports `progressDatasetValues()` (the four datasets as the registry holds them), which `progressCatalogue()` reads; the engines tests' `registry()` knows every dataset of its values.

### 5.10 The renderer (tasks 10 and 11)

Every view keeps the contract `test/renderer/views/index.test.js` holds (id, title, `reloadOn`, `load`, pure `render`, `actions`, `inputs`, `crumb`, `home`, `smoke`).

| View | id, title | `load(api)` | State | Draws |
| --- | --- | --- | --- | --- |
| Next steps | `next`, "Next steps" | `progress.next()`; with a goal open `progress.goal(id)`, and for a boss or the Slayer task `setup.get(activityId, null, options)` and `travel.get(...)`, each in its own try | `goal`, `shown` (per group, how many rows), the setup panel's state | The pinned task, "Do now", "Almost there", "Longer term" with ten rows each and "Show more", then "State not known" as a quiet fold (closed at first) whose rows carry the state select or "I have this"; `GOAL_ORDER` quietly under the title, the notes; a goal's page (crumb "Next steps › <title>"): its line, why it stands where it does, leads and rewards, then "What do I need" (5.7) |
| Quests & Diaries | `quests`, "Quests & Diaries" | the call of the open tab: `progress.quests()`, `progress.diaries()` or `progress.combat()`; with a quest or a tier open `progress.goal('quest:<slug>' \| 'diary:…')` | `tab` ('quests', 'diaries', 'combat'), `quest`, `tier`, `order` ('guide', 'name', 'state'), `filter` ('open', 'all'), the folds | Three tabs (D22). **Quests**: the totals (`QUEST_FINISHED`, `QUEST_POINTS_HELD`, "at least" where a lower bound, "not known" where null), the notes, the rows; a state select (Not started, In progress, Finished, Not set) beside a quest whose `settable` is true, which calls `account.setQuest`; a quest's page as a goal's. **Achievement Diaries**: `DIARY_TIERS_ONLY`, the notes, "Closest" (up to five tiers with their gaps and their unknown leaves), then the twelve areas, each a fold with its four tiers: done (or "not known" with "I have this" where the sync has no diaries), the requirement lines with their marks and notes, the rewards that matter and a fold of the rest. **Combat Achievements**: the points and the next tier (or "not known", with "I have this" per tier where the sync has no `ca`), the six tiers, `CA_POINTS_RULE`, the notes (`CA_TASKS_OFF`), "Open tasks at bosses you are ready for" in `CA_ORDER`'s order, each with "Setup", which opens the boss in the Bosses view (`openBossPatch`), then every group with its tasks (`CA_TASK`, `CA_TASK_DONE`) |
| Dashboard | — | adds `progress.next()` as a part of its own | — | The card "Next steps" (D23) |

Components: `goalRow(goal, now)` (the title opens the goal; a quiet type label; the line; `GOAL_WHY` and the leads quietly; `QUEST_LENGTH` on a quest; for a goal of the group `unknown` its `GOAL_STATE_UNKNOWN` and its control), `reqLines(leaves, now)` (each leaf's reason line and note, "I have this" or "Undo" beside a markable leaf: `data-action="progress-mark"` with the mark's id, which only an id of the leaves or controls on screen passes), `goalPanel(detail, { setup, travel }, state)` (by panel kind; for a boss and the Slayer task the setup panel of `components/setupPanel.js` and the card of `components/gettingThere.js`, so every action of those components is defined by the Next steps view as the Bosses view defines them), `questList`, `diaryList`, `caList` (the bodies of the three tabs). `FOLDS` gains `goalGroup`, `diaryArea`, `diaryRewards`, `caGroup`. `NAV_GROUPS` and the icon as D22; the slide of the bar in `theme.css` up to the sixteenth item, as headroom.

As built (task 10):
- **Next steps** (`views/next.js`): `load(api, state)` asks `progress.next()` and `account.get()` side by side (the second for the freshness chips of the sections the steps are judged by, older than a day; it may fail alone), then, with a step open (`state.goal`, an id of the form of 5.9), `progress.goal(id)` and, for a boss's or the Slayer task's page, `setup.get` and `travel.get` each in its own try. A boss's setup is asked with the step's own on-task switch (`state.onTask` by boss key, as the Bosses view keeps it), the Slayer task's with `{ monster: null }` for `panel.activityId`; Getting there of a boss for its activity, of the task for `panel.travelId` (5.7). The state is tied to the account (`goal`, `shown`, `expanded`, `inventoryTab`, `onTask`, `travelOpen`); a step the account no longer has (`goal` answers null) drops `state.goal`; a page that throws leaves the list with a notice (`detailFailed`). The page is drawn only while `state.goal` names the detail held, for the account of the steps. Actions: `open-goal`, `close-goal` (the crumb), `next-more` (`state.shown[group]`, ten more), `progress-mark` (an id `isUnlockId` takes and that is a mark on screen: the controls of the rows shown, the fold of "State not known" open, and on a page the step's control and the marks of its leaves and of the steps a skill completes), `goal-boss` (`openBossPatch` for a boss the page names), the eight setup actions of the Bosses view and `travelActions`; the input `goal-quest-state` (`account.setQuest(name, value || null, accountId)` for a quest whose select is on screen). Opening a step and the way back are no navigation (rule 15): the view is shown again and the focus put on `#goal-page` or the step's title. `GROUP_SHOWN` (10), `nextGoalPatch`, `nextListPatch` and `isGoalId` are exported. The view has no smoke steps yet (task 12).
- **Components.** `goalRow(goal, now, { ids })` draws the line, `GOAL_STATE_UNKNOWN` and `extra` (the Slayer task's `GOAL_SLAYER` in the place of its line), then `.goal-why` (why, leads, rewards), then the control (`goalControl`: the select `questStateSelect` or `markButton`); `GOAL_TYPE_LABELS`, `QUEST_STATE_OPTIONS` and `QUEST_STATE_INPUT` are exported, and `goalLines(goal)`, the order of the page's summary. `reqLines(leaves, now, { prefix })` puts the soft leaves under "Advice, not required"; `leafMarks`, `markButton`, `markOf`. `goalPanel(detail, { setup, setupFailed, travel, travelFailed, missing }, { now, folds, setup, travel }, said)`: `said` the reasons the page's summary says already, which the panel does not repeat (a quest's `QUEST_LENGTH`, its rewards); a boss's page draws the four readiness lists of its row, then `gettingThere` and the setup card ("The wiki has no gear table for this boss." where the row has no setup and neither `gear-tables` nor `equipment` is missing); `panelMarks`, `panelGoals`, `panelBosses` are what the view's actions check against. The wiki button of a page is in its head (the goal's `wikiPage`), not in the panel.
- **The Dashboard**: `firstSteps(next)` (the first `DASHBOARD_SHOWN` of `top`), the card between the task strip and the ready bosses, `open-goal` and `show-next`; where no step stands to do, the view's `notes` quietly. `FOLDS` gains `goalGroup` and `diaryRewards` (task 11 adds `diaryArea` and `caGroup`).
- **Tests**: the samples of `test/renderer/views/samples.js` (`nextStepsView`, `goalDetail`, `nextSample`, `NEXT_GOALS`, `NEXT_KINDS`) are built from `goalData.js` as the engines build them, under the id of the other samples' account; `trim` keeps a sample small. The fold test of `views/index.test.js` renders each sample once per base before turning its folds over.

As built (task 11):
- **Quests & Diaries** (`views/quests.js`, `QUESTS_TABS`): `load(api, state)` asks the call of `state.tab` (default `'quests'`) and `account.get()` side by side (the second for the freshness chips of the sections the tab is judged by, older than a day: skills, bank and quests; skills, quests and diaries; ca; it may fail alone), then, with a page open on that tab (`state.quest` on Quests, `state.tier` on Achievement Diaries, an id of the form of 5.9), `progress.goal(id)`. It resolves to `{ tab, view, account, detail, detailFailed }`; `render` draws the tab the data was loaded for. The state tied to the account is `quest`, `tier` and `caShown`; `tab`, `order` and `filter` stay with another account. Actions: `quests-tab`, `quests-order`, `quests-filter`, `quests-open` (a quest's title or a tier's "What do I need" or closest title, only on screen), `quests-close` (the crumb, `{ label, back: 'quests-close' }`), `ca-more` (ten more open tasks, `state.caShown`), `ca-setup` (`openBossPatch` for a boss whose Setup is on screen: the open tasks shown and the groups open), `goal-boss` (a quest page's enemy), `progress-mark` (a mark on screen: the closest tiers' unknown leaves, the tiers and leaves of the areas open, the tiers of the Combat Achievements, a page's leaves and control); the input `goal-quest-state` (`account.setQuest(name, value || null, accountId)` for a quest whose select is on screen; the focus back on the select's id, else the tab). None of them navigates; the Combat Achievements tab opens no page of its own. A page is the page of a step: `goalPageHead` and `goalSummary` of `goalPanel.js` (moved there from `next.js`, which now draws its page with them) and `goalPanel`; its control is the quest's select where the row is `settable` (set to the state set by hand), else the tier's mark where the sync has no diaries ("Undo" for a marked tier), else the step's own.
- **Components.** `questList(view, { now, order, filter })` with `QUEST_ORDERS` (`guide`, `name` by `byName`, `state`: in progress, not started, not known, finished, the guide's order inside), `QUEST_FILTERS` (`open`, the first: the quests not known finished; `all`), `shownQuests`, `settableShown`, and the parts the tabs share: `unknownCount(label)` ("not known" for a total that is null), `datasetNotice(missing)`, `cardCount`. A row is a `.goal-row` with its title, its state as a badge, `QUEST_LENGTH` built from the row's difficulty and length, the row's line (not for a quest finished), its notes and the select. `diaryList(view, { now, folds })`, `areaKey`, `DIARY_TIER_LABELS`, `diaryMarksOnScreen`, `diaryGoalsOnScreen`: `DIARY_CLOSEST` stands in the "Closest" card, the other notes above; a closest row lists the tier's hard leaves of status `unknown`. `caList(view, { now, folds, shown })`, `CA_SHOWN` (10), `caGroupKeys`, `caMarksOnScreen`, `caBossesOnScreen`, `caReadyCounts`: the tiers as a table (points a task, points required, done, tasks, reached: "Yes", "No", "Not known", "Marked" for a tier marked without the section, with its mark), `CA_POINTS_RULE` and `CA_THRESHOLD_UNKNOWN` under it, `CA_ORDER` with the open tasks (with the groups where the task list is off), `CA_UNKNOWN` and `CA_TASKS_OFF` above. `reqLines` and `rewardsPart` (now exported from `goalPanel.js`, with a key for its fold) take a quiet form for these lists: the source a mark, the tag in full on a page (the user's ruling on lists). `questStateSelect` takes the state set as its value. `stateBadge` is exported from `goalPanel.js`.
- **Keyed folds.** `FOLDS` gains `diaryArea` and `caGroup`, both in `KEYED_FOLDS` of `fold.js`: each key opens on its own (`shared.folds[name]` is `{ [key]: true }`, a key `^[a-z0-9-]{1,80}$`); `foldOpen(state, name, key)`, `setFold(state, name, open, key)`, and `openFolds` gives the record of the keys open. The global action `fold` passes `data-key`; a fold of one key for all (`notFound`, and `diaryRewards`, keyed `<area>-<tier>` on the Diaries tab) ignores it. The key of an area is the slug of its goal ids; of a group, the slug of its boss's key, else of its monster.
- **Tests**: `questsTabView`, `diariesTabView`, `combatTabView` (trimmed to 12 groups and 25 open tasks), `questsSample`, `QUESTS_KINDS`, `QUEST_PAGES` and the form `hand` (twelve quests finished by hand, the marks of Kourend & Kebos Easy and of the Easy Combat Achievement tier) in `samples.js`; `views/index.test.js` turns a keyed fold over by its key and holds that the others stay closed.

### 5.11 The smoke run (task 12)

`testAccount('mid', now, { slayer, progress: 'full' })` for the seeded account; the profile holds the four progress datasets made from the fixtures by `datasetValues()`. `seededRunProblems` adds `progressProblems(engines, accountId)`: a NextStepsView with goals in at least two groups and `checkProgress` empty; a GoalDetail for the first goal of each type present, whose panel's kind is the goal's type; a QuestsView with every fixture quest and the two left open as not finished; a DiariesView with the four fixture areas; a CombatView whose points equal those of `sections.json` worked out by hand and with `tasksKnown` true. Each view's `smoke(getContext)` opens what D27 names (Quests & Diaries each of its three tabs in turn) and logs one `console.error` line where the page does not show it (the setup panel and the Getting there card on a boss goal's page; the item lines on a quest's page; the tier lines of an open area; the list of open tasks), which fails the run.

As built (task 12):
- **The seeded account** is `testAccount('mid', now, { slayer, progress: 'full', openQuests, questNames })`. The new option `questNames` (quest-names.json) names the quests as the exporter does, by the game's names (a part of Recipe for Disaster by its name in RuneLite's list, no page "…/Full guide"); without it the profile's quests are the wiki's pages of the fixtures, whose ten parts no catalogue quest is named by, so they would stand "not known" on the Quests tab. `openQuests` is the second of `SMOKE_OPEN_QUESTS` of `src/main/smoke.js` (`['Desert Treasure II - The Fallen Empire', "Cook's Assistant"]`: the first is the profile's `OPEN_QUEST`, which locks a boss; Cook's Assistant has items and requires nothing a boss of the list reads), so every quest of the fixtures is finished but those two.
- **`seededRunProblems({ sync, engines, settings, checkProgress })`**: `smoke.js` imports nothing (the preload bundles it), so the rules of Next steps come from `src/main/index.js`, which imports `checkProgress` of `src/shared/progress/check.js` and hands it in (left out, they are not checked: a test of the module passes a stand-in). `progressProblems` asks for the page of the first step of each type in the order of the list (the pinned task first) and holds its panel to the type; the Quests tab to `SMOKE_OPEN_QUESTS` not started and every other row finished; the Diaries tab to `SMOKE_DIARY_AREAS` (4) areas of four tiers each; the Combat tab to `SMOKE_CA_POINTS` (259: 41 × 1 + 64 × 2 + 30 × 3) and `tasksKnown`. The three constants are exported. In `src/main/index.js` the smoke steps are now registered before the hold, so that the block keeps the form `test/shell.test.js` reads it by (no brace before `registerSmokeSteps`).
- **The views' smoke steps.** `views/next.js`: the first boss step listed (the first ten of each group, the fold "State not known" closed) whose page's row has a setup, each step before it opened and closed again; its page must draw `SMOKE_PAGE_SIGHTS` (`.setup-panel`, `.travel-card`), the line is "The smoke steps of Next steps failed: …", and "no step of a boss with a setup is listed" where none is. On the seeded profile that is Zulrah, the first step. `views/quests.js` (`SMOKE_TAB_SIGHTS`): on Quests the first quest listed that the sync says is not started or in progress (`.goal-items .goal-item` on its page; on the profile Cook's Assistant, the first of the guide's order), on Achievement Diaries the first area opened (`.diary-tier`) and closed again, on Combat Achievements `.ca-ready .ca-task`, then Quests again. `seenIn` of `test/renderer/views/samples.js` reads the five selectors off a markup.
- **Tests**: `smokeProfile.test.js` gives the engines the curated tables as the app does (`readTables()` with quest-names.json and milestones.json, which the earlier `appTables()` lacked) and holds the seeded account's progress and `seededRunProblems` with `checkProgress` to `[]`; `smoke.test.js`'s stand-in engines answer the five progress calls.

### 5.12 Verification (task 12)

`scripts/dry-run-progress.mjs` exports `PROGRESS_FORMS`, `PROGRESS_BUDGETS_MS`, `PROGRESS_GOLDEN`, `progressRuns(bankName)`, `measureProgressPass(engines, store, input)`, `progressCheck(view, form, data)`, `progressReportLines(stats)`, `progressVerdict(stats)`.

| Form | The account |
| --- | --- |
| `full` | `testAccount(bank, at, { progress: 'full' })`: skills, bank, quests, diaries, Combat Achievements with the task list, no Slayer task |
| `tiersOnly` | as `full`, Combat Achievements without the task list |
| `noExporter` | skills from the hiscores (with xp), the bank from Quest Helper; no quests, diaries or Combat Achievements |
| `manual` | as `noExporter`, with twelve quests set by hand (`manual.quests`) and three marks `progress:` (a milestone, a manual leaf, a diary tier) |
| `fresh` | skills from the hiscores alone: no bank, no quests, nothing else |

For each bank and form: `progress()`, `quests()`, `diaries()`, `combat()`, `goal()` for every goal of the first ten and the first twenty of each group and one goal of each type; then the account stored again with more experience in three skills, and `progress()` again.

Its own check (D26) reads the account's sections and the seeded datasets itself, and `quest-names.json` and the quest list's miniquest table as data (a quest with parts by its parts, a miniquest 0 points, Recipe for Disaster counted once); it imports nothing of `src/shared/requirements/evaluate.js`, `src/shared/progress/goals.js` or `rank.js` (a test reads the script's imports as text). Faults:

- `threw`: an engines call that threw.
- `contradiction`: a leaf key among a goal's met leaves and also among its unmet or unknown ones; a goal's `status` that its leaves do not give.
- `statusDiffers`: a leaf of kind `skill`, `combat`, `quest`, `diary`, `qp` or `ca` whose status differs from the check's own evaluation of it.
- `unmetUnsaid`: a goal with a leaf unmet by the check's own evaluation whose `line` is not `GOAL_MISSING` naming it (by `describeReq`'s words, which the check builds itself for those six kinds).
- `nowWithGap`: a goal in `now` with a leaf the check finds unmet or not known.
- `nowStateUnknown`: a goal in `now`, `almost` or `later`, or among the first ten, whose done state the check cannot know (a quest without a synced or hand-set state, its parts included; a diary tier without the section and without its mark; a milestone whose `have` the check cannot answer). The forms `noExporter` and `fresh` are where it bites: Cook's Assistant, which has no requirements, must stand in `unknown` there.
- `doneListed`: a listed goal the check finds done (a quest finished, a tier done or marked, the Combat Achievement tier reached).
- `numberForUnknown`: a number shown for a section the form leaves out: without `ca`, a `CA_POINTS`, `CA_NEXT`, `GOAL_CA_POINTS` or `CA_GROUP_LEFT`, a `points` or `completed` that is not null; without quests and manual states, `totals.finished` or `totals.qp` not null, or a `qp` leaf met or unmet that the check finds not known; a `totals` count with `exact: true` that the check finds a lower bound; without diaries, a `done` other than null or the mark's `true`; a `GOAL_XP` whose `xp` is not the check's own; a `REQ_MISSING` whose `have` is not the account's level; any number 0 where the check's own value is not known.
- `typeCap`: more than three goals of one type in the first ten, or a seat type with a goal in `now` or `almost` and none in the first ten.
- `notDeterministic`: two calls with the same input that answer differently.
- `golden`: a goal of `PROGRESS_GOLDEN` whose leaves differ from the tree worked out by hand (three quests, two diary tiers, one milestone; the saved pages and the trees in the task's test, with the working), or, for Barrows gloves in the form `full`, a status other than the one worked out by hand from the account's quest states (the parent's state derived from its parts by the game's names, D28; a pass where it is "not known" while every part has a state fails).

Budgets (`PROGRESS_BUDGETS_MS`): the first `progress()` of a form 2,500 (it builds the boss rows), a `progress()` again with nothing changed 50, after the new sync 150, a `goal()` 50, `quests()` 100, `diaries()` 50, `combat()` 100.

Report lines, counts and times only, one `<label>: <number>` per line, never a name: runs, goals listed, goals by group and by type, panels built, leaves checked, each fault ("progress calls that threw", "progress contradictions", "progress leaves that differ", "progress unmet leaves unsaid", "progress goals in now with a gap", "progress goals of unknown state among the steps to do", "progress done goals listed", "progress numbers for an unknown", "progress first ten over the cap", "progress answers that differ", "progress golden lines that differ"), golden lines checked, the slowest of each call, the pass. The verdict fails on any fault, a request attempted, a budget exceeded, and a pass with no golden line checked.

As built (task 12):
- **Exports** besides those named: `OWN_FORM`, `PROGRESS_FAULTS`, `PROGRESS_RULES` (`{ top, perType, seats, listShown }`, copies of `rank.js` and `goals.js` that a test holds equal), `HAND_QUESTS`, `HAND_MARKS`, `ownRun(account)`, `progressAccount(bank, form, at, { questNames, enumNames })`, `exporterQuests(quests, { questNames, enumNames })`, `withMoreExperience(account)`, `progressCheckData(tables, values, { enumNames })`, `readQuestTables(html)`, the check's own evaluation (`ownStatus`, `ownTree`, `ownQuestState`, `ownQuestPoints`, `ownCaPoints`, `ownDiaryDone`, `ownCombatLevel`, `xpOfLevel`, `ownWords`, `questKeyOf`), `treeLines(req)`, `goldenGoalId(line, { quests, diaries })` and `goldenProblems(line, detail, { account, form, data })`. `progressRuns(bankName)` gives `[{ form, bank, label }]`. `progressCheck(views, form, data)`: the plan's `view` is everything one run answered, `{ account, next, quests, diaries, combat, details, golden: [{ line, detail }], again: [{ what, first, second }] }`, the account among it, and the result `{ faults, problems, counts: { goals, leaves, golden } }`. `measureProgressPass(engines, store, { runs, data, at, requests, golden })`. `scripts/dry-run.mjs` exports `measureProgress({ cache, tables, bankName, account, names })` (`names`: the enum's names, `enumNames` of `saved.mjs` over the saved R8) and re-exports the pass's names; the pass runs last, after the Wilderness pass, also with `--account` (one run of the form `own`, whose problems are not printed).
- **The forms.** `full` and `tiersOnly` name every quest of RuneLite's enum as the exporter does, `NOT_STARTED` where the bank leaves it open (the profile's `OPEN_QUEST` and the bank's `openQuests`), `FINISHED` else, and leave out the parent "Recipe for Disaster", so that its state is the one its parts give (D28; the exporter's file names the parent too, and the state it gives comes first, which the tests of `evaluate.js` pin); without the enum, the profile's quests by the game's names. Every miniquest of the enum is then finished and every quest known, so the bounds of the quest points are equal and a leaf above them (Lumbridge & Draynor Elite's 343) is unmet. `manual`: `HAND_QUESTS` (ten finished, Monkey Madness I in progress, Desert Treasure I not started) and `HAND_MARKS` (the milestone `fairy-rings`, the manual leaf "Reach 300 chompy or jubbly bird kills", Kourend & Kebos Easy). The new sync adds 500 experience to Attack, Strength and Hitpoints and changes no level, as a kill does.
- **The pass, per run**: `progress()`, `progress()` again, the three tabs, `goal()` of the first ten, the first twenty of each group and the first of each type, and of the golden lines' goals (found through the Quests and Diaries tabs: a quest by its name, a tier by area and tier); then the account with more experience and `progress()`, held to the check with that account; then the account as first stored, as a new object, and the four calls once more, each held equal to its first answer (a real second build: the one of the new sync stands between). The golden table runs in every form (its trees are the account's own in none); the derived state of Recipe for Disaster is held in the form `full` alone.
- **What the check reads**: the quest list by its own reader of the rendered tables (under each heading whose id ends in `_quests`, the first table with a column "Name" and the Quest points icon, a row by its `data-rowid` and that column; under "Miniquests" every row 0 points), the pages turned into the game's names by quest-names.json and the parent of parts left out; the Combat Achievements by the wiki's globals of `progress-pages` (a task's points a tier's `ca <tier> task points` over its `ca <tier> tasks`, the points required `ca <tier> points`); the item rows by name and page (a milestone's `have`); milestones.json. Its experience table and combat level are its own; a test holds them to `skills.js` and `combat.js`, and its words of a leaf to `describeReq`.
- **The faults as built.** `statusDiffers` also holds a quest's state on the Quests tab, a tier's done on the Diaries tab where the sync has diaries, and a tier's `reached` on the Combat tab; a `qp` leaf met or unmet that the check finds not known is this fault, not `numberForUnknown`. `unmetUnsaid` holds every hard leaf the check finds unmet to its place in `GOAL_MISSING` (one of the first three by the check's words, else counted in `more`). `nowWithGap` reads the check's answer for the six kinds and the goal's own for the others. `nowStateUnknown` also holds a closest diary tier not known to be not done; a milestone by the check's own reading of its `have` (else its `requires`), skipped where a leaf of it is one the check does not evaluate (a kill, a Slayer task). `doneListed` calls a milestone done by its mark alone (the check's lookup of item names may be wider than the catalogue's). `numberForUnknown` also holds the totals and the Combat tab's points and counts to the check's own figures where they are known, and `CA_GROUP_LEFT` to the task list. `typeCap` also faults a goal of the first ten that is no step to do.
- **Imports**: of the app, `account.js` (whose mark ids are the app's contract), `format.js` (`slugOf`, for Getting there's mark of a partial quest) and `skills.js` (the skills' names); a test pins the list.

---

## 6. Review Focus

The failure modes a user of this work would meet. Each is pinned to the task that must test it.

| # | Failure | Task | Test that must exist |
| --- | --- | --- | --- |
| R1 | At kept 0 the weapon is still worn over the limit while a listed found weapon costs the limit or less, or a fill is worn though a listed weapon is found, or the dearer of two listed weapons over the limit is worn. | 1 | `wilderness: at kept 0 Vet'ion wears the best-ranked listed weapon found under the limit`; `… with every listed weapon over the limit the one that costs least is worn with RISK_WEAPON_UNKEPT of the role cheapest`; invariant 8; the dry run's `weaponOverLimit` |
| R2 | At kept 1 or more the weapon is swapped for its price after all, or the golden lines change. | 1 | `wilderness: at kept 1, 3 and 4 the weapon is today's`; the three golden lines unchanged |
| R3 | Ammunition of which 100 cost more than the limit is brought while a listed found one costs the limit or less; an unpriced copy is taken as cheap; a blessing is held to the stack rule. | 1 | `wilderness: dear bolts give way to found bolts within the limit`; `… an unpriced copy is passed over with SKIP_RISK_AMMO`; `… a blessing is judged as before`; invariant 3; `ammoOverLimit` |
| R4 | A task read from RuneLite's config whose location names the Wilderness gets no rule; a task elsewhere gets it; a sentence says Krystilia assigned a task whose master is not known. | 1 | `engines: a task with the location "Wilderness" and no master gets the profile of zone task …`; `buildSetup: WILDERNESS_TASK of the form location`; `travel: the fold of a task without a master names none` |
| R5 | The progress data is built on the scratch copies, a request goes past the cap or part 1's budget or unlogged, part 1's script counts another log than part 2's, a test reads `SAVED`, a fixture cannot be cut again. | 2 | `fetch-3b: …` (six tests, the budget among them); `fixtures: …`; the shell rule that no test reads the saved folder |
| R6 | A quest's requirements are wrong: a prerequisite two levels down read as direct (so the tree doubles), "not boostable" or "required to start" lost, the eleven "Full guide" rows read as quests, a top-level "Completion of [[X]]" or "Completed [[X]]" left manual, an "ability to" line made hard, a subquest unmatched with the exporter's name. | 3 | `quests: Dragon Slayer II's tree as worked out by hand`; `… only the direct prerequisites`; `… Recipe for Disaster/Full guide is no quest`; `… the top-level completion lines`; `… an ability line is soft`; `… a subquest takes the fixture enum's name`; the golden quests of the dry run |
| R7 | A diary tier's requirements are those of another tier, its boostable notes or its additional lines are lost, a bare quest link, a partial completion, a "Started" or a "Defeat" line read as manual, the Awowogei row read by its row id, an area's name does not match the exporter's. | 4 | `diaries: the four tiers of each fixture page as worked out by hand`; `… each line form of Western Provinces`; `… Kourend & Kebos is the exporter's name`; the golden tiers of the dry run |
| R8 | Combat Achievement points come from the task list only, a threshold is typed or invented (the Grandmaster one above all), a tier's total points are read as its threshold, tasks are joined by id. | 4, 7 | `combat: the points of the exporter fixture`; `… a threshold the page does not give is null`; `… the threshold is the points required, not the total`; `… joined by name and tier`; `evaluate: ca without a threshold is not known` |
| R9 | A dataset that changed shape is taken, or a good one refused; a cached copy without the new fields is read as current. | 5 | `progressSources: …` refusals; `index: the three datasets are registered with their ttl` |
| R10 | A milestone is shown whose leaves no quote backs, or whose quote is not on its page; a milestone the user has is called missing because the sync cannot see it. | 6, 7 | `milestones: each kind of problem is found on a doctored row`; `goals: a milestone whose have is not known is not known, with its mark` |
| R11 | Unknown shown as unmet or as 0, or a lower bound as exact: quest points with a finished quest the list lacks, a miniquest without points leaving every upper bound open, Recipe for Disaster counted twice, a `ca` leaf without the section, a manual leaf as "Missing", "Finished: 12" for twelve quests set by hand. | 7, 8 | `evaluate: qp bounds …` (five cases, among them an exporter account with miniquests and an unmet 200-point leaf); `catalogue: Recipe for Disaster is counted once`; `evaluate: ca …`; `evaluate: manual is met only by its mark`; `questsView: twelve states by hand say at least 12` |
| R12 | A goal stands under "Do now" with a requirement unmet or not known, or while the sync cannot say whether the account has done it; a goal's missing list contradicts its met list; an unmet requirement goes unsaid. | 7, 12 | `rank: a goal with an unknown leaf is never in now`; `rank: a goal whose done is null stands in unknown, never in now` (Cook's Assistant without the exporter); `check: invariants 1 to 4 fail on doctored models`; the dry run's `nowWithGap`, `nowStateUnknown`, `contradiction`, `unmetUnsaid` |
| R13 | A done goal is listed; a quest set finished by hand is listed; a state set by hand outweighs the sync's. | 7, 9 | `goals: no finished quest is a listed goal`; `engines: a state set by hand does not change a quest the sync names`; `doneListed` |
| R14 | The first ten are ten quests, or hold no diary tier and no Combat Achievement goal while one is in reach; quests always rank below boss farming; a row cannot say why it stands where it does; the Slayer task is scored or missing while a task is on. | 7 | `rank: the first ten hold at most three of one type`; `rank: a met short quest three steps need outranks a boss to farm`; `rank: the first ten seat a diary tier and the Combat Achievement goal`; `rank: GOAL_WHY names the largest terms, and capped where the cap moved a goal`; `rank: the Slayer task is pinned and unscored` |
| R15 | A skill goal names a level that changes nothing, or a level the account has; a requirement only the user can confirm keeps every skill goal away. | 7 | `goals: a skill goal is the last missing leaf of every goal it names`; `goals: an unknown manual leaf does not block a skill goal and is named in it`; invariant 6 |
| R16 | An item a quest needs is called "not found" while the bank alone is known; the need of "8 oak planks" is read as 1. | 8 | `panels: an item line is not known while the inventory is not`; `… the leading number is the need` |
| R17 | Diaries: tiers called done or closest while the sync gives no diaries and no mark; "tiers only" not said; a reward said to matter for a reason GearScape does not follow; no Western Provinces tier ever closest because of its chompy line; the closest ordered by a rule of its own. | 8 | `diariesView: without diaries no tier is done and none is closest`; `… a marked tier is done`; `… Western Provinces Easy for the mid bank is among the closest, its manual line not known`; `… closest is closest() of rank.js`; `… DIARY_TIERS_ONLY stands`; `… a reward matters by a milestone or a transport only` |
| R18 | Combat Achievements: open tasks listed without the task list; the order said to be by completion where no figure is read; the setup way opens another boss. | 8, 11 | `combatView: without the task list ready is empty and CA_TASKS_OFF stands`; `… order tier says why`; `combat view: Setup opens the boss of the row` |
| R19 | Progress is rebuilt on every sync whatever changed, or not rebuilt after the experience, a Slayer unlock or the task's amount changed. | 9 | `engines: the same NextStepsView while nothing a goal reads changed; a new one after more experience`; `engines: a new Slayer unlock gives a new NextStepsView`; `engines: the pinned goal's amount follows the sync` |
| R20 | IPC: an argument of another form reaches the engines; `setQuest` writes for an account that is not on screen, for a quest the dataset does not have, for a quest with parts, or for a quest the sync names. | 9 | `ipc: …` refusals; `ipc: setQuest answers null for another account, for an unknown quest and for Recipe for Disaster`; `quests view: no state select beside a quest the sync names` |
| R21 | A sentence composed outside the catalogue (a gap, a count, a tier), a sentence that says "you own", a provenance that is not what the sentence states (the order as RULE, a reward as ACCOUNT). | 7, 8, 10, 11 | `reasons: the codes of 5.8 read as written, with their provenance`; `next view: every sentence is a reason line`; the shell check |
| R22 | A boss goal's page draws another setup than the Bosses view would (another mode, variant or task switch), or loses the Getting there card, or a fault in one hides the other. | 10 | `next view: a boss goal draws setupPanel and gettingThere from setup.get and travel.get, each in its own try` |
| R23 | The rail grows by four entries where the user asked for a simpler app, breaks past twelve items, or the bar stands at the wrong entry; a tab of Quests & Diaries loses its state or its keyboard focus. | 10, 11 | `frame: the groups of D22` (two new entries); `theme: the slide is written up to sixteen items`; `quests view: each tab draws its own body and keeps the others' state` |
| R24 | Marking "I have this", setting a quest's state or opening a fold animates the view or loses the keyboard focus. | 10, 11 | the motion and focus tests of `views/index.test.js` over the new samples |
| R25 | The progress pass checks the code against itself. | 12 | `dry run: the progress check fails on each of its faults` (doctored views); `… imports nothing of evaluate.js, goals.js or rank.js`; the golden table |
| R26 | A test, a smoke run, the dry run or a dev script but `fetch-3b.mjs` talks to the wiki. | 2, 12 | the seeded smoke reports zero outbound requests; the dry run prints "requests attempted: 0"; `fetch-3b: sends nothing without --yes` |
| R27 | Recipe for Disaster is never known for a synced account (no parent entry, ten names that begin with it), so Barrows gloves are never met; a subquest is named by a guess; the table of game names drifts from RuneLite's list. | 3, 7, 12 | `questNames: the table passes against the fixture enum, and a game name the enum lacks is a problem`; `evaluate: Recipe for Disaster is FINISHED when its ten parts are, IN_PROGRESS when one is started, not known when one has no state`; the golden Barrows gloves |
| R28 | A diary or Combat Achievement leaf stays "not known" for ever on an account without the exporter; a mark outranks a synced tier. | 7 | `evaluate: a diary leaf without the section is met by its mark and not known without; a synced tier outranks the mark`; the same for `ca` |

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
- `wilderness: at kept 0 Vet'ion (mid) wears the best-ranked listed weapon found under the limit, and every listed copy over it is passed over with SKIP_RISK_LIMIT` — the weapon and its loss worked out from the fixture page and the price slice beside the assertion. (As built: the mid bank holds no weapon of Vet'ion's list, and none of the list costs 25,000 or less, so the test adds both chainmaces of row 1 and the Dragon mace of row 5 to the mid bank, at a limit of 50,000.)
- `wilderness: at kept 0 with every listed weapon found over the limit the one that costs least is worn, with RISK_WEAPON_UNKEPT of the role cheapest` — a bank made for the test with two listed weapons of the page, both over the limit.
- `wilderness: at kept 0 with no listed weapon found the fill is chosen among what is cheap`.
- `wilderness: at kept 1, 3 and 4 the weapon is today's` — S1, S9 and the kept-1 setup of the fixtures, picks equal to those before the task.
- `wilderness: at kept 0 a weapon slot a row of required items locks wears the row's cheap found entry` — a call made for the test with a weapon row.
- `wilderness: dear bolts give way to found bolts within the limit` — the King Black Dragon page with a bank made for the test holding a crossbow, Diamond dragon bolts (e) and Diamond bolts (e) (the stack prices worked out from the slice). (As built: the "only dear" test of the next line holds both at a limit of 10,000; the antler bolts of row 3 are for the Hunters' sunlight crossbow alone.)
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

**As built** (2026-10-15). 5.1 "As built" holds the contract as it came out: `weaponUnkept` is `{ name, gp, role: 'cheapest' }` (the existing shape), its role set whether or not explanations are built; `isWildernessMaster(name)` and `isWildernessTask(master, location)` beside `namesWilderness` in `src/shared/slayer/taskName.js` are the one reading the engines, `buildSetup`, `travel.js` and the test helper `taskCall` use; `slotCandidates()` answers for the weapon and the ammunition with `listed` and `priced`, and `AMMO_STACK` is exported from `select.js`; invariant 3 also holds ammunition fills to the stack rule, and invariant 8 at kept 0 also fails where a listed weapon that costs less to lose is found (the role `cheapest` only at kept 0). With nothing kept a weapon row of the required items wears its cheap found entry (`pickWeapon`'s cheap fill takes only cheap row weapons; `cheaperWeapon()` under such a row, at kept 1 or more, names only a weapon under the limit). Getting there's Wilderness fold says `WILDERNESS_TASK` only where the master is Krystilia: a task with a location goes the Konar area's way. The dry run's check also reads the gear page as data (`parsePage`, `sectionValue`) and the label's words for a kind of weapon (`labelAsks()`, so Vorkath's "Ranged (crossbow)" with the late bank does not flag the Toxic blowpipe). Tests adjusted: Vet'ion's best-ranked test adds both chainmaces and the Dragon mace to the mid bank at a 50,000 gp limit; the King Black Dragon's dear-ammunition test runs at 10,000 gp with Diamond dragon bolts (e) and Diamond bolts (e); the hasta's `SKIP_RISK_LIMIT` is not among the three passed-over items shown; a setup-panel assertion moved to Callisto "Magic" at kept 0. Documents: W§3.3, §5.6 steps 3, 9 and 13, §6, §7.9, §11 rows 11 to 15, W Appendix F.11 to F.13, the Wilderness plan's "What stays open", the amendment's §20.2 row. Open: Q1 (section 3.3), the dry run's check reads no cell's conditions (the antler bolts of the King Black Dragon's table are for the Hunters' sunlight crossbow alone), and `RISK_AMMO`'s cheaper ammunition may name one the weapon cannot fire (section 8).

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
2. **The script** as 5.2 writes it: steps, printing without `--yes`, the cap of 30 and part 1's budget of 14, both read afresh from the one log of the stage before every wiki request, the log with `host` and `by`, the refusals.
3. **The runs**, in the order of 2.3. After R1 the task reads the wikitext of "Combat Achievements/All tasks" and says in its report where the page's completion figures come from: a template or a module on `oldschool.runescape.wiki` (then `--step completion --titles` with those titles), a script that asks `sync.runescape.wiki` or nothing (then nothing is fetched: D16, Q2). Where R1's `Bucket:Combat achievement` names a field beyond the saved ones, `--step completion` asks for the bucket with every field. R8 (`--step runelite`) saves the enum and its commit.
4. **`saved.mjs`** reads the folder (5.2); nothing in it fetches.
5. **The cutter** writes `test/fixtures/progress` (D25); the setup slices are cut again with the items of the fixture quests (`setup-extra-names.json`), and every earlier fixture test still passes.
6. **`sections.json`** and `testAccount`'s option `progress` (5.2). With `progress: 'none'` the account is today's, so no earlier run changes.

**Tests to write first**
- `fetch-3b: prints what it would send and sends nothing without --yes`; `… refuses a .runelite folder and a root without stage-3b/data`; `… sends nothing while the log holds 30 wiki requests, of any part`; `… sends nothing once the log holds 14 wiki requests of part 1, while it would still send for part 2` (a log made for the test with 14 entries `by: '3b1'` and 3 of `'3b2'`); `… counts the GitHub requests of R8 against neither figure, and logs them with their host`; `… writes no file for an answer with an error field, an HTTP error, a title without a revision or an R8 file without enum Quest`; `… asks no file again that exists`; `… sends the URLs api.js builds, with the dev User-Agent` (a fake fetch that records).
- `fixtures: four diary pages, each with its header line and four tabs`; `… the quest rows hold every quest the fixture quests and diary pages name as a prerequisite` (the links under "Completion of the following quests", the top-level completion lines and the "Quest requirements" tables, read by a regex of the test); `… the quest list holds every miniquest row`; `… quest-enum.json names the commit and holds the names in the enum's order`; `… the Combat Achievement rows are 655`; `… sections.json has the four banks, twelve areas each, and task ids of the rows`.
- `smoke profile: testAccount with progress 'none' is today's account; 'full' adds diaries and ca with tasks; 'tiersOnly' ca without tasks`.

**Acceptance**
```
node scripts/data/fetch-3b.mjs --saved E:\Koding\gearscape-saved-2a --step pages        → prints R1 and sends nothing
node scripts/data/fetch-3b.mjs --saved E:\Koding\gearscape-saved-2a --step pages --yes  → … (each step in turn)
node scripts/fixtures/cut-progress-fixtures.mjs --saved E:\Koding\gearscape-saved-2a     → writes test/fixtures/progress
```
The report lists every request with its bytes (from the log), the count against part 1's budget and the cap and what stays for part 2, the finding about the completion figures, the commit of R8, and what of 2.4 the saved answers contradict; the amendment's §3.9 carries the same.

**As built** (2026-10-15). Sent: R1 to R7, 7 wiki requests, 1,920,465 bytes (7 of part 1's 14, 7 of the stage's 30; part 2 keeps at least 16), and R8, 2 GitHub requests, 13,836 bytes; every answer HTTP 200, no continuation. R4's keys were corrected before it was sent (2.3). The completion figures are `Module:Combat Achievements/completion.json` on oldschool.runescape.wiki, which R7 saved (D16, Q2); no bucket was asked for again, since R1's schema of `combat_achievement` has no new field. R8 read RuneLite at `e98399f931c60bfa8e42f924da850f508ec8e00d`. What the answers say against 2.4 stands at its end; for task 4 above all, the thresholds of the Combat Achievement tiers are the cumulative sums and the page's wikitext holds them as `{{Globals}}` templates (D16 as amended). Task 6, cutting again with its milestones' quests, gets from the cutter the new list `questItems` to write into `setup-extra-names.json` (it refuses to cut until the list agrees), then runs the setup cutter.

**Commit.** `data: save the diary pages, the quest guide, the quests with their items, the quest list and RuneLite's quest names, and cut the progress fixtures`

---

### Task 3 — The quests, the quest list and the Optimal quest guide

**Files**
- Create: `src/shared/requirements/wikiReq.js`, `src/shared/progress/quests.js`, `src/shared/progress/questGuide.js`, `src/shared/data/quest-names.json`
- Modify: `src/shared/bosses/bossPage.js` (imports the line grammar), `src/shared/data/validate.js` (`validateQuestNames`), `src/shared/data/index.js` (`tables.questNames`), `scripts/data/validate-curated.mjs` (the table held to the saved enum)
- Test: `test/shared/requirements/wikiReq.test.js`, `test/shared/progress/quests.test.js`, `test/shared/progress/questGuide.test.js`, `test/shared/data/questNames.test.js`, `test/shared/data/curated.test.js`; `test/shared/bosses/bossPage.test.js` passes unchanged

**Interfaces**
- Consumes: `topLevel`, `plainText`, `stripInert` of `setup/wikitext.js`; `scpOf` of `bossPage.js` (moves with the grammar); `questKey` and `sameQuest` of `evaluate.js`; `boss-keys.json` (the "Defeat" lines); the fixtures of task 2 (`quest-enum.json` among them); `questEnum` of `saved.mjs`.
- Produces: 5.3 (`wikiReq.js`, `quests.js`, `questGuide.js`, `quest-names.json`), D28's table.

**Behaviour**
1. **The grammar moves** (D7): `lineReq` and `linesReq` hold what `bossPage.js` reads a line with; the Boss page reads every row as before. Then it learns the forms of D7 and `isSoftLine`, each with its test.
2. **The game's names** (D28): `quest-names.json` written from the saved enum and the saved bucket and list (a row for each page whose game name `sameQuest` does not find: the ten subquests of Recipe for Disaster with their parent, and each quest or miniquest the count below finds); `validateQuestNames` as 5.3 and D28 write it; `validate-curated.mjs` runs it with `complete: true`. The table is a few dozen rows read off a saved source, so it is written here beside its reader rather than in task 6.
3. **The quest rows** as 5.3 writes them, against the saved answer of R2: the spans of the requirements (skills, quest points, combat level) with the two flags of their titles; the prerequisite quests one bullet level below "Completion of the following quests" and no deeper (the deeper levels repeat the closure); the top-level "Completion of [[X]]" and "Completed [[X]]" lines as completed quests; started quests where the line says so; the "ability to" lines as `soft`; every other line through `lineReq` (manual where it reads nothing); the bullets of the items with their need; the enemies; the start and the ironman notes as plain text. One entry per page; "Full guide" pages are no quest. Names and quest leaves by the game's names.
4. **The quest list** (R3): the rows of the rendered quest tables (name, members, quest points, number) and of the miniquest table (0 points), matched to the entries by the `questKey` of the game's name; `questPointsOf` as D9 writes it.
5. **The guide** and **the notable unlocks** as 5.3 writes them.

**Tests to write first**
- `wikiReq: every row of the fixture Boss page reads as before the move` (the parsed rows equal, a snapshot taken before the move).
- `wikiReq: each form of D7, on a line quoted from the fixtures` — `{{SCP|Quest}} [[X]]` and "(partially)"; a bare `[[X]]` completed; `[[Recipe for Disaster/Freeing King Awowogei]] subquest` the subquest by its link; "Completion of [[X]]" and "Completed [[X]] quest" completed; "Partial completion of [[Monkey Madness I]]" partial; "Completion of [[The Grand Tree]] and partial completion of [[One Small Favour]]" all of completed and partial; "Started [[Mourning's End Part I]]" started; "Defeat [[Zulrah]]" a kc of 1 with the boss's key, and a "Defeat" of a page `boss-keys.json` lacks manual; the chompy line manual; a line it does not know manual.
- `wikiReq: isSoftLine finds the ability lines and nothing else`.
- `quests: Dragon Slayer II's requirements as worked out by hand from the fixture row` — each level with its flags, the quest points, the direct quests; the working beside the assertion.
- `quests: only the direct prerequisites are read` (a quest whose bullets go three levels deep).
- `quests: the top-level completion lines are prerequisites` — Nature Spirit (Priest in Peril, The Restless Ghost), Ghosts Ahoy ("Completed [[X]]"), Recipe for Disaster (Cook's Assistant), each from its fixture row.
- `quests: an ability line is soft, and the quest's requires does not hold it`.
- `quests: the rows of Recipe for Disaster/Full guide are no quest, and a subquest takes the name the fixture enum gives its page, with Recipe for Disaster as its parent`.
- `quests: "8 [[oak plank]]s" needs 8, "A [[pickaxe]]" needs 1, a bullet without a link is text`.
- `quests: a row without requirements, and one whose spans are malformed, give a problem and no throw`.
- `quests: the quest list gives the fixture quests' points and members as worked out by hand; a miniquest has 0 points; questPointsOf leaves Recipe for Disaster out and gives each of its parts 1` (the fixture list's Recipe for Disaster rows: 10 and ten times 1, of which 10 are counted).
- `questNames: the shipped table passes against the fixture enum; a game name the enum lacks, a page the bucket lacks, a duplicate page and (complete) an enum name matched by nothing are each a problem`.
- `questGuide: the rows in the guide's order, with their experience and the training markers before them`; `… an "Unlock:" row is of kind unlock`; `… a notable unlock written "Starting [[X]]" is partial`. No test pins the count of rows by kind (2.4).

**Acceptance**
```
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems, quest-names among the tables
```
A throwaway count over `SAVED` in the session scratch folder, reported: quests read, problems, prerequisite names that match no entry, quest lines by form (each form of D7) and the lines left manual, the names of the saved enum that match no entry or no row of the list (each of them leaves the `qp` upper bound open, D9), and the sum of `questPointsOf`.

**As built** (2026-10-15). `validate-curated.mjs` on `SAVED`: 0 problems, the quest names held to the enum's 213 names, the bucket's 222 pages and the list's 213 rows. The count over `SAVED` (throwaway scripts in the session scratch folder, not kept): 232 rows, 221 quests (the full guide's 11 rows are none), 0 problems; the list 213 rows, 0 problems. Leaves of `requires`: 396 skill, 14 quest points, 1 combat level, 287 quests completed, 6 started, 3 partial, 0 kills (the bucket writes no "Defeat" line), 24 manual; 75 soft lines; 6 lines are `any` (a level with another way, or a manual line with the lines that explain it). Prerequisite names that match no entry: none. Names of the enum without an entry or without a row of the list: none. `questPointsOf`: 212 quests, 343 points. The 24 manual lines are what only the user can answer ("A partner", "Access to Mort'ton", "Must be on the standard spellbook", "100 Kudos", "Access to the Kharazi Jungle", "All prerequisite quest requirements" of Recipe for Disaster, …) and three forms read as manual on purpose: "The [[Haunted Mine]] quest is required to access [[Tarn's Lair]]." (Lair of Tarn Razorlor), "Started the [[…|pyre ship]] portion of the [[Barbarian Training]] [[miniquest]] …" (Dragon Slayer II) and "Ability to enter the [[Warriors' Guild]] (… OR Attack 99, OR Strength 99)" (While Guthix Sleeps). Against 2.4: the "ability to" lines are 75 with "able to", "capable of" and the wiki's advice ("It is beneficial to have a high Combat and Agility level"), and the guide holds 206 quests, 8 unlocks and 24 diary tiers (238 rows; two of its quest rows, Natural history quiz and Knight Waves Training Grounds, are no page of the bucket). Eight pages of the bucket are no quest of the game: neither the enum nor the list names them (Rogue Trader, Architectural Alliance, The Chosen Commander, Spirit of Adventure, Lost Lover, The Graveyard, Fairytale III - Nexus of Power, Fool's Gold); they are entries with `qp` and `members` null, and the catalogue (task 5) or the goals (task 7) must leave them out, since no sync ever names them (a goal whose state is never known, and an open `qp` bound where the bound runs over the entries rather than over `questPoints`).

**Commit.** `feat: read the quests, the quest list and the Optimal quest guide by the game's quest names, with one grammar for requirement lines`

---

### Task 4 — The diary pages and the Combat Achievements

**Files**
- Create: `src/shared/progress/diaries.js`, `src/shared/progress/combat.js`
- Test: `test/shared/progress/diaries.test.js`, `test/shared/progress/combat.test.js`

**Interfaces**
- Consumes: `lineReq`, `linesReq`, `isSoftLine` and `quest-names.json` (task 3); `boss-keys.json`; `findTemplates`, `tabAt`, `headingPathAt` of `setup/wikitext.js`; `wikiTables` of `bosses/wikiTable.js`; the fixtures of task 2.
- Produces: 5.3 (`diaries.js`, `combat.js`).

**Behaviour**
1. **A diary page** as 5.3 writes it, against the saved answers of R1: the tier of each tab of the overview, its DiarySkillStats (skills, `Combat`, `Quest`; `Total` is no requirement), its quest table (a bare link completed, the Awowogei row by its link, never by its `data-rowid`) and its additional lines through `lineReq` (the forms of D7; the "ability to" lines as `soft`); `forQuest` from the levels of the tier's own task table; the task count and the rewards of each tier's section. An area's name is the page title without " Diary", which is how the exporter names it ("Kourend & Kebos"). Quest leaves by the game's names (D28).
2. **The Combat Achievements page**: the six tiers with the points of a task and the points the tier **requires**, as the page writes them; the report names the column or line the threshold is read from, and it is never a column of the total points a tier's tasks are worth. A tier whose threshold the page does not give has `threshold: null`, never one worked out from sums. Where the threshold read equals the bucket's cumulative sum (41, 169, 436, 1,100, 1,965, 2,697 in the research copy) for every tier, the task stops and reports: the reader has most likely read the totals (D16).
3. **The tasks** with their monster, type and words; completion from R7's reader where task 2 saved it, else null.
4. **`caPoints`** and **`joinTasks`** as 5.3 writes them.

**Tests to write first**
- `diaries: the four tiers of Western Provinces as worked out by hand from the fixture page` — levels, the not-boostable notes, the quests, the additional line as manual; then the same for one tier of each of the three other pages.
- `diaries: each line form of Western Provinces` — the bare quest rows completed; Medium's two partial completions (Monkey Madness I, One Small Favour) partial; Hard's and Elite's Awowogei row the subquest by the fixture enum's name, not "Recipe for Disaster/King Awowogei"; "Started [[Mourning's End Part I]]" started; "Defeat [[Zulrah]]" a kc of 1 of Zulrah's key; each chompy line manual.
- `diaries: forQuest holds the levels no task of the tier names` — Western Provinces Elite's Attack, Strength, Defence, Hitpoints and Prayer where its task table names none of them at that level (as worked out by hand from the fixture page). (As built: Elite's task 5, the void set, names Attack, Strength, Defence, Hitpoints, Ranged and Magic 42 and Prayer 22, so those five are named at their level and are no `forQuest`; the test pins the twelve the table does not name at their level, Ranged 70 and Magic 66 above its 42 among them, and the forQuest of each other Western Provinces tier, of Morytania Hard and of Lumbridge & Draynor Elite.)
- `diaries: the area of "Kourend & Kebos Diary" is "Kourend & Kebos", as findDiary of the exporter fixture finds it`.
- `diaries: each tier's rewards are its own section's bullets`; `… a page without the overview gives a problem and no area`.
- `combat: the six tiers of the fixture page, their points and thresholds as the page writes them`; `… a threshold the page does not give is null`.
- `combat: the threshold is the points required, not the total` — an excerpt of the fixture page (or, where the page writes no total beside it, an excerpt made for the test in the page's own markup) in which a tier's points required and its total points differ, read as the points required.
- `combat: 655 tasks with monster, type and words; completion null without R7`.
- `combat: the points of the exporter fixture are 33 × 1 + 12 × 2 + 3 × 3 = 66, with or without its task list`; `… null without the section or without the tiers`.
- `combat: tasks are joined by name and tier, a task of the same id and another name is not joined`.

**Acceptance** — a throwaway count over `SAVED`, reported: areas read, tiers read, levels and quests per tier, additional lines by form and those left manual, the `forQuest` levels, Combat Achievement tiers and their thresholds beside R4's globals and the bucket's sums by tier (taken as totals: the points per tier must agree with them, the thresholds must not all equal them), and the column the thresholds come from.

**As built** (2026-10-15). Files beyond the list: `src/shared/progress/globals.js` (the `{{Globals}}` numbers both readers read), `questNamer` exported by `quests.js`, the remark "fully completed" in `wikiReq.js` (Lumbridge & Draynor Hard: "[[Recipe for Disaster]] fully completed"), and the fixture `globals.json` (R4, through the cutter; 5.2). The count over `SAVED` (throwaway scripts in the session scratch folder, not kept): 12 areas, 48 tiers, 0 problems. The quest tables give 148 rows: 147 quests completed and the one row "All quests" (Lumbridge & Draynor Elite, read as 343 quest points). The additional lines give 117 leaves: 33 quests started, 23 partial, 9 kills of a boss, 52 manual, 0 soft. The 52 manual lines are those only the user can answer (kudos, favour, chompy kills, "Access to …", Nightmare Zone points, the Knight Waves Training Grounds and the TzHaar Fight Cave, which are no quest of the bucket or the enum) and the "Defeat" lines that name several bosses ("Defeat the [[Crazy archaeologist]], [[Chaos fanatic]], and [[Scorpia]]" twice, "Defeat [[Callisto]]/[[Artio]], …", both Wilderness), a monster `boss-keys.json` does not hold ("each of the [[Dagannoth Kings]]", "a [[Hydra]]", "a [[Lizardman shaman|Lizardman Shaman]]", "a [[Ket-Zek]]") or more than the kill ("the [[Kalphite Queen]] and obtain her … head", "the [[Penance Queen]] and complete …"): the grammar reads "Defeat" of one boss alone. Levels per tier run from 1 (Ardougne Easy) to 24 (Lumbridge & Draynor Elite); every Easy tier but Kandarin's and Western Provinces' has an empty `forQuest`; Lumbridge & Draynor Elite has 17. The Combat Achievement thresholds come from the column "Points required for rewards" (`{{Globals|ca <tier> points}}`, cross-checked with the rewards' "Required points"): 41, 169, 436, 1,100, 1,965, 2,697. They do equal the bucket's cumulative sums for every tier, which is the condition the stop rule of behaviour 2 names; it does not apply here, by D16 as amended in task 2: the page itself states the threshold as that sum (its footnote that a group ironman needs fewer points, since the tasks of larger teams are not his, says the same), and the reader never reads the totals ("Points in tier", 41, 128, 267, 664, 865, 732, which agree with the bucket's 41, 64, 89, 166, 173, 122 tasks times 1 to 6). The 655 tasks all carry a completion figure from R7 and a monster.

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
4. **`check-parsers.mjs`** runs the readers over the saved data and prints, as counts: quests, quests with a problem, prerequisites without an entry, quests with quest points, the sum of `questPointsOf`, quest lines left as manual, diary areas and tiers, diary lines left as manual, guide rows, notable unlocks, Combat Achievement tiers with a threshold, tasks, names of the saved enum without an entry; it fails on a reader that throws or on fewer than the minimums of 5.4.
5. **`buildProgressCatalogue`** as 5.4 writes it, with `questParts` from `quest-names.json`.
6. **Labels**: "Quests", "Quest list", "Diaries, quest guide and Combat Achievements".

**Tests to write first**
- `progressSources: each loader asks the URLs of its request once` (the fake wiki); `… refuses 219 quest rows, a quest list of 169 quests, a quest list without its miniquest table, a quest list whose points counted once sum to 329 though counted twice they would pass, a diary page without four tiers, a guide of 199 rows, a Combat Achievements page without six tiers`; `… asks the text again only of a page whose revision changed`.
- `bossSources: the Combat Achievement rows keep name, tier, monster and id, and gain type and task`.
- `index: quests, quest-list and progress-pages are registered with 24 h, 7 d and 24 h`.
- `catalogue: built from the fixtures, it holds the fixture quests, four areas, the guide, six tiers and 655 tasks; a missing dataset leaves its part null and its name in missing`.
- `catalogue: Recipe for Disaster is counted once` — `questPoints` holds its ten parts at 1 and not the parent; `questParts` names the ten parts by the fixture enum's names.
- `catalogue: a Combat Achievement task's monster joins its boss through caMonsters, a monster of no row is a group of its own`.
- `smoke profile: the profile's cache holds the four datasets made from the fixtures`.
- `check-parsers: the progress lines are counts and name nothing`.

**Acceptance**
```
node scripts/data/check-parsers.mjs --saved E:\Koding\gearscape-saved-2a   → OK, with the progress counts
npm run package                                                            → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
```
The four dry runs are as before the task (no pass reads the new datasets yet).

**As built** (2026-10-15). 5.4 "As built (task 5)" holds the contract as it came out. Files beyond the list: `src/shared/progress/globals.js` (`readGlobals`, `globalsText`, `globalKey`, moved from `saved.mjs`), `scripts/data/saved.mjs` (re-exports them), `src/main/index.js` and `scripts/dry-run.mjs` (`datasetDefinitions` with `questNames`; the dry run's dataset sizes of the three), `test/shared/progress/data.js` (`questListMarkup`), `test/shared/progress/globals.test.js`, `test/main/wiki/travelPages.test.js` and `test/scripts/dryRunReport.test.js` (the registry of fifteen). `check-parsers.mjs` over `SAVED`: OK, with the counts of 5.4. The dry runs: early, mid and edge OK; late OK on a second run, its first failed on the Slayer pass's slowest view, 51.5 ms against the budget of 50, which HEAD before the task misses as well (50.4 ms on the same machine): a budget at its edge, not a change of this task.

**Commit.** `feat: the quest, quest list and progress page datasets and the progress catalogue`

---

### Task 6 — `milestones.json`

**Files**
- Create: `src/shared/data/milestones.json`
- Modify: `src/shared/data/validate.js` (`validateMilestones`), `src/shared/data/index.js` (`tables.milestones`), `scripts/data/validate-curated.mjs`, `scripts/fixtures/cut-progress-fixtures.mjs` (the quests the fixture milestones name join the closure), `test/fixtures/progress/*` (cut again); base §8 (a note: as built, with the row's form of 5.5)
- Test: `test/shared/data/milestones.test.js`, `test/shared/data/curated.test.js`, `test/shared/progress/fixtures.test.js`

**Interfaces**
- Consumes: the saved pages (Unlockable content, the notable quest unlocks, the leads of R5 and R6, `sources_0.json` of Getting there) through `saved.mjs`; `plainText`; the quest names of the saved bucket; the exporter's unlock names saved with stage 3a.
- Produces: 5.5.

**Behaviour**
1. **The rows** of D17, each read on its saved pages, its `requires` and `have` written as base §9.1 leaves, each leaf backed by a quote of a saved page (`evidence`), `validated` set by what the quotes back, `weight` and `tags` set by judgement (5.5 says what they mean). Rows whose pages R5 and R6 did not bring stay out of the table.
2. **The validator** as 5.5 writes it; `validate-curated.mjs` holds the table to the saved pages with `complete: true` and lists the rows that are not validated.
3. **The fixtures cut again** (D25): the cutter adds to its closure every quest a milestone of the fixtures names (its `requires` and `have`, with their prerequisites), and is run again; every earlier fixture test still passes, and `git diff --stat test/fixtures/progress` shows only quest rows and list rows added.

**Tests to write first**
- `milestones: the shipped table has the shape of 5.5, unique ids, and only kinds and tags of the list`.
- `fixtures: the quest rows hold every quest the fixture milestones name, with its prerequisites`.
- `milestones: validateMilestones finds each problem on a doctored row` — a quote not on its page, `validated: true` with a leaf named in no quote, `validated: false` with every leaf named, an unknown quest, an unknown Slayer unlock key, an unknown item, a duplicate id.
- `milestones: the rows whose pages are among the fixtures pass against them` (the fixture leads and Unlockable content).

**Acceptance**
```
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems; rows, validated rows and rows by kind printed
```

**As built** (2026-10-15). 5.5 "As built (task 6)" holds the contract as it came out. Files beyond the list: `scripts/data/saved.mjs` (`exporterUnlockNames`, `exporterSlayerSource`), `scripts/fixtures/setup-extra-names.json` and `test/fixtures/setup/*` (cut again: the cutter's rule on `questItems`), and the tests whose counts the re-cut moved (5.5). `validate-curated.mjs` over `SAVED`: 0 problems; "milestones: 68 rows, 67 validated; by kind prayer 6, cape 7, equipment 19, slayer 4, spell 5, transport 13, access 9, other 5", "milestones not validated: thralls". Under the load of this session the dry runs' time budgets (the longest stretch between yields, the Slayer and the travel pass) and a few slow tests near the 5 s timeout (the dry run report, the travel pass, the Slayer setup, the focus after a fold) failed by time, on HEAD as well, and each passes alone; no invariant, count or request failed.

**Commit.** `data: add milestones.json, account unlocks as requirement trees held to saved wiki pages`

---

### Task 7 — Requirements, goals and their order

**Files**
- Modify: `src/shared/requirements/evaluate.js`, `src/shared/requirements/reqReason.js`, `src/shared/account.js` (`isUnlockId`, `manualMarkId`, `diaryMarkId`, `caMarkId`), `src/shared/setup/context.js` (`reqContext`), `src/shared/setup/reasons.js` (the codes of 5.8 from `GOAL_MET` to `REQ_TO_START`); the amendment (§2, the row of base §9.1: `slayerUnlock`, the answers of `qp` and `ca`, the tier marks and a quest's state from its parts; a new §9.11 with these codes)
- Create: `src/shared/progress/goals.js`, `src/shared/progress/rank.js`, `src/shared/progress/check.js`
- Test: `test/shared/requirements/evaluate.test.js`, `test/shared/requirements/reqReason.test.js`, `test/shared/account.test.js`, `test/shared/setup/reasons.test.js`, `test/shared/progress/goals.test.js`, `test/shared/progress/rank.test.js`, `test/shared/progress/check.test.js`

**Interfaces**
- Consumes: the catalogue of task 5, the milestones of task 6, `buildReadiness`'s rows and the BossEntries, the SlayerView, `sortName` of `views/bossSearch.js` (its rule copied into `rank.js` as a pure function, since `src/shared` imports nothing of the renderer).
- Produces: 5.6 and the first part of 5.8.

**Behaviour**
1. **The evaluator** (D8) as 5.6 writes it. `qp` and `ca` read the new context fields; a context without them answers as today (not known). A quest with parts takes its state from them (D28) where `questParts` is passed; without it `findQuestState` answers as today. The boss list's rows do not change, as the Boss page names no `qp` or `ca` leaf (the dry run's boss pass says so: same counts as before).
2. **Marks** (D8, D10): `manualMarkId`, `diaryMarkId`, `caMarkId`, `isUnlockId` with `progress:`; the diary and ca marks answer only where their section is missing; `reqReason` gives `REQ_MARKED` for a met unlock, manual, diary or ca leaf whose mark is set.
3. **The goals** (D11, D13, D18) of `buildGoals`, each with its done state (`true`, `false`, `null` by type, D11), leaves (hard, then soft), state line and control, line, leads, rewards and extras (5.6, 5.8). The leads of a goal are the goals of done `false` whose `requires` names it: a quest by a `quest` leaf, a diary tier by a `diary` leaf, the Combat Achievement tier by a `ca` leaf, a milestone by an `unlock` leaf of its id or by its name in a quest's notable unlocks.
4. **The order** (D12) of `rankGoals` with the constants of 5.6: the group `unknown` first sorted out, then the groups, the scores, the first ten with their cap and seats, `GOAL_WHY`, the pinned Slayer task; `closest()`.
5. **The invariants** of `checkProgress` (5.6).

**Tests to write first**
- `evaluate: qp met by the finished quests' points; unmet where even the quests of unknown state cannot make it up; not known where a finished quest has no points and the known ones fall short; the section questPoints decides where it is there`.
- `evaluate: qp for an exporter account with miniquests` — the fixture enum's names, every state known, the miniquests among them (0 points), 50 points finished: a 200-point leaf is unmet and a 40-point leaf met (the working beside the assertion); a quest of unknown state with no points leaves the 200-point leaf not known.
- `evaluate: qp counts Recipe for Disaster once` — its ten parts finished add 10, never 20.
- `evaluate: Recipe for Disaster is FINISHED when its ten parts are, IN_PROGRESS when one is started or some are finished, NOT_STARTED when all are, not known when one has no state` (the parts by the fixture enum's names); `… without questParts findQuestState answers as today`.
- `evaluate: ca met at the threshold, unmet below it, not known without the section, without the tiers or with a threshold of null`.
- `evaluate: a diary leaf without the section is met by its mark and not known without; a synced tier outranks the mark`; `evaluate: a ca leaf without the section is met by the mark of its tier or a higher one; a synced section outranks it`.
- `evaluate: slayerUnlock true, false and a key the map lacks`; `evaluate: manual is met by its progress mark alone, and is never unmet`.
- `account: isUnlockId takes progress: ids of the alphabet and refuses others`; `reqReason: a marked leaf says REQ_MARKED`.
- `reasons: the codes of goals and requirements read as 5.8 writes them, with their provenance` (`GOAL_WHY` each part, `capped` and both seats; `GOAL_STATE_UNKNOWN` each kind; `GOAL_SKILL` with and without `confirm`).
- `goals: the mid bank in the form full on the fixtures gives the counts by type worked out by hand` (fixture quests not finished, diary tiers not done of the four fixture areas, one Combat Achievement goal, the milestones not had, the bosses by learn and farm).
- `goals: no finished quest, done tier or reached Combat Achievement tier is a goal; a quest set finished by hand is none either`.
- `goals: done is null for a quest without a state, a tier without the section and without its mark, and a milestone whose have is not known; without the ca section there is no Combat Achievement goal` (the forms noExporter and manual of the mid bank).
- `goals: a milestone whose have is not known has its leaf not known, with the mark progress:milestone:<id>`.
- `goals: a skill goal is the last missing leaf of every goal it names, at the lowest such level` (a set of goals made for the test); `goals: an unknown manual leaf does not block a skill goal, and GOAL_SKILL names it in confirm`; `goals: no skill goal comes from a goal whose done is null`.
- `rank: a goal with an unmet or unknown leaf is never in now; a caution boss stands in almost; a quest whose ability line is not known stands in almost`.
- `rank: a goal whose done is null stands in unknown, never in now, and is not among the first ten` — Cook's Assistant, which has no requirements, for the mid bank in the form noExporter; Piety with its requirements met and its have not known.
- `rank: a met short quest three steps need outranks a boss to farm` — on the goals of the mid bank in the form full (a met Short or Very Short quest that three goals of done false name, from the fixtures, else one added to the test's goals), against every boss to farm there; the scores worked out beside the assertion as 5.6 does.
- `rank: the first ten seat a diary tier and the Combat Achievement goal where they stand in now or almost` — the mid bank in the form full; and a model made for the test where neither would reach the ten by score, the seated goals with `GOAL_WHY` seat and the goal they put out with `capped`.
- `rank: Western Provinces Easy with every known leaf met and its chompy line not known stands in almost, readiness 0.9`.
- `rank: GOAL_WHY names the largest terms of the score` (a met short quest: met, leads, quick; a boss to farm: met, rate; the Combat Achievement goal: points).
- `rank: the first ten hold at most three of one type, the fourth stands eleventh with GOAL_WHY capped`; `rank: the Slayer task is pinned and unscored`; `rank: equal input gives equal order`.
- `rank: closest gives the diary goals of done false by group, readiness and effort, at most five`.
- `check: each invariant fails on a doctored model and none on a built one`.

**Acceptance** — the four dry runs as before (the boss and Slayer passes unchanged: the same counts); a throwaway run over the saved data reports, per bank in the forms `full` and `noExporter`, the goals by type and by group, the first ten with their `GOAL_WHY` terms, and how many goals stand in `unknown`.

**As built** (2026-10-15). 5.6 "As built (task 7)" and the rows of 5.8 hold the contract as it came out. Files beyond the list: `test/shared/progress/goalData.js` and `test/shared/setup/context.test.js`; `DIARY_LEVELS_NOTE` and `QUEST_LENGTH` of 5.8 came with this task. The dry runs give the same counts as before the task on all four banks (the boss, Slayer, travel and Wilderness passes); their time budgets at the edge (the Slayer pass's slowest view, 60 to 79 ms against 50, and the longest stretch between two yields, 42 to 54 ms against 50) fail by time on HEAD before the task as well under the load of this session. The throwaway run over the saved data (213 quests, 12 areas, 67 milestones; no request): `checkProgress` finds nothing on any bank and form; for the form `full` the first ten hold diary tiers, bosses to learn, skill goals, milestones and on the early bank the Combat Achievement goal (mid: 27 goals in now, 37 almost, 53 later, 42 unknown), while without the exporter 313 to 323 goals stand in `unknown` (every quest and tier) and the first ten hold 3 to 9 goals, the cap leaving three bosses to learn. Under the full parallel suite a few slow tests time out on HEAD as well (the dry run report, the travel pass, the Slayer setups); with `--maxWorkers=4` every file passes.

**Commit.** `feat: build, rank and check the goals of an account, with their done state and why each stands where it does`

---

### Task 8 — What each goal needs, and the view models

**Files**
- Create: `src/shared/progress/panels.js`, `src/shared/progress/questsView.js`, `src/shared/progress/diariesView.js`, `src/shared/progress/combatView.js`
- Modify: `src/shared/setup/reasons.js` (the codes of 5.8 from `QUEST_STATES_UNKNOWN` on); the amendment (§9.11 complete; §15, the panels as this plan builds them: §15.1)
- Test: `test/shared/progress/panels.test.js`, `test/shared/progress/questsView.test.js`, `test/shared/progress/diariesView.test.js`, `test/shared/progress/combatView.test.js`, `test/shared/setup/reasons.test.js`

**Interfaces**
- Consumes: task 7; `ownedCounts` and the item index (`resolveName`); `transports.json` (the methods of D15); the prices for a milestone's items.
- Produces: 5.7 and the rest of 5.8.

**Behaviour**
1. **The panels** of 5.7 by type (D14). A quest's item lines resolve each link through the item index; a link to a page that is no item (a group, a skill) leaves the line as text; the need is the bullet's; the mark follows `ownedCounts` and the pool's completeness. An enemy whose link is a boss of the catalogue carries its key. `QUEST_GUIDE` or `QUEST_NOT_IN_GUIDE`, `QUEST_LENGTH`, `QUEST_IRONMAN` for the ironman modes.
2. **The Quests view model**: every quest of the catalogue in the guide's order (quests the guide lacks after it, by name), its state and where it comes from (a quest with parts by its parts, with `QUEST_PARTS`), whether its state can be set (`settable`), its counts of unmet and unknown leaves; `manual` true where the account has no quests section; the totals as `Count`s with their lines (`QUEST_FINISHED`, `QUEST_POINTS_HELD`), null where no state is known (D9).
3. **The Diaries view model** (D15): done by the section, else by the mark; the gaps with their `DIARY_GAP`; `closest` from `closest()` of `rank.js`; `DIARY_LEVELS_NOTE` beside each `forQuest` level; `DIARY_PREVIOUS` where an earlier tier is not done.
4. **The Combat Achievements view model** (D16), each task with `CA_TASK` and `CA_TASK_DONE`.
5. **The notes** of each view: the source lines (`QUEST_STATES_UNKNOWN`, `DIARY_UNKNOWN`, `CA_UNKNOWN`, `CA_TASKS_OFF`), and `DIARY_TIERS_ONLY`, `DIARY_CLOSEST`, `CA_POINTS_RULE`, `CA_ORDER`.

**Tests to write first**
- `panels: Dragon Slayer II for the mid bank: each item line with its status, have and need as worked out by hand from the slices`; `… an item line is not known while the inventory is not known` (a bank without inventory and equipment); `… a link to a page that is no item is text`.
- `panels: an enemy that is a boss of the catalogue carries its key`; `… a diary tier lists DIARY_PREVIOUS where an earlier tier is not done, and DIARY_LEVELS_NOTE beside a forQuest level`; `… the Combat Achievement panel lists the bosses with open tasks of its tier, with their states`; `… a milestone whose have is not known says GOAL_STATE_UNKNOWN of the kind unlock`.
- `panels: a boss goal's panel carries its row and activity id; the Slayer goal's the task's shown activity`.
- `questsView: in the guide's order; manual where the section is missing; finished and qp null without states; a state set by hand says stateFrom manual`; `… twelve states set by hand give finished { value: 12, exact: false } and QUEST_FINISHED says at least 12` (the form manual); `… with the exporter's every state and the section questPoints, both totals are exact`; `… Recipe for Disaster is not settable and takes its parts' state; each part is settable where the sync gives it no state`.
- `diariesView: without diaries and without marks no tier is done and none is closest; a marked tier is done, doneFrom mark`; `… with the mid bank's diaries the closest tiers and their gaps as worked out by hand`; `… Western Provinces Easy for the mid bank is among the closest, its manual line in gap.unknown and shown as not known with its mark` (the working: its other leaves met by the mid bank's levels and quests); `… closest equals closest() of rank.js over the same goals`; `… DIARY_GAP sums the levels short and counts the skills` (a tier short of Agility by 5 and Thieving by 3: "8 levels across 2 skills"); `… DIARY_TIERS_ONLY stands`; `… a reward matters by a validated milestone or a transport method, and by nothing else`.
- `combatView: the points and the next tier of the mid bank as worked out by hand from sections.json`; `… without the task list ready is empty, done is null, CA_TASK_DONE says not known and CA_TASKS_OFF stands`; `… ready lists ready bosses before caution ones, each task once, in CA_ORDER's order, each with CA_TASK`; `… without the ca section points, reached and completed are null and CA_UNKNOWN stands`.
- `reasons: the codes of panels and views read as 5.8 writes them, with their provenance`.

**Acceptance** — a throwaway run over the saved data reports, per bank in the form `full`, the quests not finished, the closest tiers and the open tasks at ready bosses (counts only).

**As built** (2026-10-15). 5.7 "As built (task 8)" and the rows of 5.8 hold the contract as it came out. Files beyond the list: `src/shared/progress/goals.js` (`rewardJudge`, `buildGoals` takes `transports`), `src/shared/progress/rank.js` (`sortName` and `byName` exported), `test/shared/progress/goalData.js` (`transports`, `panelCtx`, `withSections`; `goalsFor` passes the shipped transports). The throwaway run over the saved data (213 quests, 12 areas, 655 tasks, 67 milestones; the boss rows of the engines over the seeded cache, no boss entries, so no boss goals; no request): per bank in the form `full`, quests not finished 12, 12, 12 and 14 (early, mid, late, edge; 11 of each not known, the ten parts of Recipe for Disaster among them, since the profile names them by their pages), finished 201, 201, 201 and 199 and quest points 328, 328, 328 and 320, each "at least"; 5 closest tiers on every bank (early and mid nothing known missing, mid's fifth one requirement not known; late 2 to 4 not known each); 29 rewards that matter; Combat Achievement points 0, 259, 2,205 and 259, the next tier 41, 177, 492 and 177 away; open tasks at ready bosses 30, 84, 54 and 28 (at caution 363, 267, 0 and 286), 91 groups; a panel for every goal (334, 336, 329 and 336); every reason of the three views passes `checkReason`. The four dry runs: no request; edge OK; early, mid and late fail only on the time budget of the Slayer pass's slowest view (52.3, 50.1 and 50.5 ms against 50), the fault task 7 found on HEAD before it under the load of the session (nothing of this task runs in that pass). The suite passes with `--maxWorkers=4`; in full parallel the travel pass's report test timed out once and passes alone, as task 7 saw.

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
1. **The engine calls** of 5.9, the catalogue kept per set of fetch times, the progress build per account under the key of D20 (`progressKey`, with the Slayer section's `unlocks` and the task's `amount`), and `questKnown`.
2. **The exporter's quest points** (D9).
3. **`setQuest`** of the store (D10).
4. **IPC and preload** (D21) with the checks of 5.9.

**Tests to write first**
- `engines: progress() of the fixture account gives the goals of task 7 and the same object while nothing a goal reads changed; another after more experience in a skill; another after a quest is set by hand; another after a diary tier is marked`.
- `engines: a new Slayer unlock gives a new NextStepsView` — the account stored again with one more key of `slayer.unlocks` true; its `slayerUnlock` leaf and the milestone it gives answer anew.
- `engines: the pinned goal's amount follows the sync` — the account stored again with the task's amount lowered by 5; the pinned goal's `GOAL_SLAYER` says the new amount.
- `engines: goal() answers each type's panel, null for an id the data has not and for an account not in the store`.
- `engines: quests(), diaries() and combat() of the fixture account; a state set by hand does not change a quest the sync names`.
- `engines: a missing progress dataset is named in missing and leaves its part out, nothing throws`.
- `ipc: gs:progress:goal refuses an id of another form or length; gs:account:setQuest refuses a state of another form, answers null for another account, for a quest the data has not and for Recipe for Disaster (a quest with parts), and stores for the active one`; `ipc: gs:account:setUnlock takes the diary and ca marks`.
- `preload: progress and account.setQuest forward one argument each`.
- `accountStore: setQuest stores, takes back, refuses the 401st entry and a name with a control character`.
- `exporter: a whole quests.questPoints gives the section questPoints; anything else gives none`.

**Acceptance**
```
npm run package   → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
```

**As built** (2026-10-15). 5.9 "As built (task 9)" holds the contract as it came out. Beyond the list of files: `test/shared/progress/goalData.js` (`progressDatasetValues`). The engines tests add `engines: the progress catalogue is built once per set of fetch times, a page of a goal once per fetch of the prices` and `engines: questKnown() is true for a quest of the quests dataset without parts`; the IPC tests `ipc: account:setManual refuses a patch with quests and stores nothing` (the earlier test of a patch with quests now sends one without).

**Commit.** `feat: progress calls of the engines, quest states set by hand, and progress marks`

---

### Task 10 — Next steps, on the Dashboard and in a view of its own

**Files**
- Create: `src/renderer/views/next.js`, `src/renderer/components/goalRow.js`, `src/renderer/components/goalPanel.js`, `src/renderer/components/reqLines.js`, `src/renderer/styles/progress.css`
- Modify: `src/renderer/views/index.js`, `src/renderer/views/dashboard.js`, `src/renderer/frame.js` (`NAV_GROUPS` with `next` and `quests`, the signpost icon), `src/renderer/components/fold.js` (`FOLDS`), `src/renderer/styles/theme.css` (the slide to sixteen, as headroom), `test/renderer/views/samples.js`; look and motion (a new §13 "Progress": the rows, the page of a goal, the rail; the frame paragraph of §9 brought in line)
- Test: `test/renderer/views/next.test.js`, `test/renderer/components/goalRow.test.js`, `test/renderer/components/goalPanel.test.js`, `test/renderer/components/reqLines.test.js`, `test/renderer/views/dashboard.test.js`, `test/renderer/frame.test.js`, `test/renderer/theme.test.js`, `test/renderer/views/index.test.js`

**Interfaces**
- Consumes: 5.7, 5.9; `setupPanel`, its actions and `fullListOf`; `gettingThere` and `travelActions`; `reasonLine`, `quietReasonLine`; `openBossPatch`.
- Produces: 5.10 (Next steps, the Dashboard card, the components, the rail).

**Behaviour**
1. **The view** as 5.10 writes it: the pinned task, the three groups with ten rows each and "Show more", the quiet fold "State not known" with each row's state select or "I have this", `GOAL_ORDER`, `GOAL_WHY` on each row, the notes; a goal's page with its crumb and `home()`.
2. **"What do I need"** by panel kind (D14). For a boss goal and the Slayer task the view asks `setup.get` and `travel.get` in a try of their own each, draws the setup panel with the actions the Bosses view defines (mode switch, variant tabs, the task switch, the Wilderness switch, the full list) and the Getting there card with its actions; one that fails leaves the other.
3. **Marks**: "I have this" and "Undo" call `account.setUnlock(id, true | null, accountId)` with an id of the leaves or controls on screen and the view's account, then show the view again; the state select of a quest in "State not known" calls `account.setQuest` as the Quests tab does; a state change and a mark never mark the view for motion.
4. **The Dashboard card** (D23): the first five of `top`, "All next steps", a part of its own load that fails alone.
5. **The rail** (D22): `next` and `quests` in "Progress", the signpost icon, and the slide of the bar to sixteen as headroom.

**Tests to write first**
- `next view: renders every sample; the groups, ten rows each and Show more; the pinned task above Do now; State not known as a closed fold after Longer term, its rows with their control`.
- `next view: a goal page per panel kind; a boss goal draws setupPanel and gettingThere from setup.get and travel.get, each in its own try`.
- `next view: I have this calls setUnlock with a mark of the leaves on screen and the view's account, and nothing for another id`.
- `next view: every sentence is a reason line; GOAL_ORDER stands quietly under the title`.
- `goalRow: the title opens the goal; the line, GOAL_WHY, leads and rewards are reason lines; a quest row shows QUEST_LENGTH; a row of unknown state shows GOAL_STATE_UNKNOWN and its control`; `reqLines: a markable leaf has I have this, a marked one Undo, another neither; a forQuest level shows its note`.
- `dashboard: the card holds the first five of top and All next steps; a failed progress part says so and leaves the rest`.
- `frame: the groups of D22, in that order: two new entries, Next steps and Quests & Diaries, ten items today`; `theme: the bar's slide is written up to the sixteenth item`.

**Acceptance** — `npm run package` and the packaged smoke; a look at the view on the seeded profile (screenshots of a static render in the session scratch folder, not committed), named in the report.

**As built** (2026-10-15). 5.10 "As built (task 10)" holds the contract as it came out. Beyond the list of files: `src/shared/progress/panels.js` (the Slayer task's panel gains `travelId`, 5.7; `test/shared/progress/panels.test.js` and `test/main/engines.test.js` say so) and `src/renderer/styles/motion.css` (the rows of a group ripple in with their card). The view loads `account.get()` besides the calls of 5.10, for the freshness chips. Opening a step is no navigation (rule 15), unlike opening a boss in the Bosses view. The tests add `next view: the state select of a quest … calls setQuest …`, `… opens a step without a navigation …`, `… the setup of a boss page and of the Slayer task …`, `… a boss of a page opens in the Bosses view …`, `dashboard: a step opens its page in Next steps …`, and a test of `goalPanel` for each kind of panel.

**Commit.** `feat: show Next steps in a view of its own and on the Dashboard, with what each step needs`

---

### Task 11 — Quests & Diaries: quests, Achievement Diaries and Combat Achievements

**Files**
- Create: `src/renderer/views/quests.js`, `src/renderer/components/questList.js`, `src/renderer/components/diaryList.js`, `src/renderer/components/caList.js`
- Modify: `src/renderer/views/index.js`, `src/renderer/styles/progress.css`, `src/renderer/components/fold.js`, `test/renderer/views/samples.js`; look and motion §13
- Test: `test/renderer/views/quests.test.js`, `test/renderer/components/questList.test.js`, `test/renderer/components/diaryList.test.js`, `test/renderer/components/caList.test.js`, `test/renderer/views/index.test.js`

**Interfaces**
- Consumes: 5.7, 5.9, 5.10's components; `openBossPatch`.
- Produces: 5.10 (Quests & Diaries and its three tabs).

**Behaviour**
1. **The view** (D22): the reserved id `quests`, title "Quests & Diaries", three tabs (Quests, Achievement Diaries, Combat Achievements); `load` asks the call of the open tab; the state of each tab (order, filter, folds, the quest or tier open) is kept while another is shown; the tabs are a track of positions in the list "SWITCHES AND TABS" of `theme.css`, with its inset focus ring and ids so the keyboard focus stays on them; changing tab, opening a fold or setting a state never marks the view for motion (rule 15).
2. **Quests** as 5.10 writes it: the orders, the filter, the totals (`QUEST_FINISHED`, `QUEST_POINTS_HELD`, "not known" where null), the state select only beside a quest whose `settable` is true, which calls `account.setQuest(name, state, accountId)` (the select's value is a string; "Not set" is `null`); a quest with parts shows `QUEST_PARTS`; a quest's page is the goal page of task 10.
3. **Achievement Diaries** as 5.10 writes it: "Closest" first, then the areas as folds; a tier without the section with "I have this"; a tier's "What do I need" opens its goal page in this view.
4. **Combat Achievements** as 5.10 writes it: the points line, the tiers (with "I have this" per tier without the section), the open tasks at ready bosses with "Setup", every group as a fold.

**Tests to write first**
- `quests view: renders every sample of each tab; each tab draws its own body and keeps the others' state; changing tab, a fold or a state never marks the view, and the focus stays on the tab`.
- `questList: the guide's order and A–Z; the select stands only where settable is true, and saves the state it names (the handler given the strings 'FINISHED' and '', the second for Not set); a lower bound says at least`.
- `quests view: a quest's page shows its item lines and its requirements with their marks`.
- `diaryList: without diaries no tier says done and the closest list is absent; DIARY_TIERS_ONLY stands; a tier without the section has I have this`; `… an area's fold opens its four tiers`; `… a closest tier lists its unknown leaves as not known`.
- `caList: the points and the next tier; "not known" without the section`; `… CA_TASKS_OFF without the task list, and no list of open tasks`; `… Setup opens the boss of its row in the Bosses view`.
- `views: next and quests are in VIEWS, in the order of the rail`.

**Acceptance** — `npm run package` and the packaged smoke; a look at the three tabs on the seeded profile, named in the report.

**As built** (2026-10-16). 5.10 "As built (task 11)" holds the contract as it came out. Beyond the list of files: `src/renderer/index.js` (the action `fold` passes the key of a keyed fold), `src/renderer/components/goalPanel.js` (`goalPageHead`, `goalSummary`, `rewardsPart`, `stateBadge` exported; `views/next.js` draws its page with the first two), `goalRow.js` (`questStateSelect` takes a value), `reqLines.js` (the quiet form), `src/renderer/styles/theme.css` (the track `.progress-tabs` under "SWITCHES AND TABS") and `motion.css` (what a tab or the switches of the quests changed fades in below them; the areas and the bosses ripple in with their card). The view loads `account.get()` besides the calls of 5.10, for the freshness chips, as Next steps does. The open tasks show ten at a time with "Show more" (351 for the bank mid). Tests beyond the list: `test/renderer/components.test.js` (keyed folds), `reqLines.test.js` (the quiet form), `motion.test.js` (the new track) and `frame.test.js` (the app's views hold Quests & Diaries). A look: static renders of each tab and page of the samples, drawn by Electron (`scratchpad/t11/*.png`, not committed).

**Commit.** `feat: show quests, Achievement Diaries and Combat Achievements in one Quests & Diaries view`

---

### Task 12 — Verification

**Files**
- Create: `scripts/dry-run-progress.mjs`, `test/scripts/dryRunProgress.test.js`
- Modify: `scripts/dry-run.mjs`, `scripts/smoke-profile.mjs` (the seeded account's progress sections), `src/main/smoke.js` (`progressProblems`), `src/renderer/views/next.js` and `quests.js` (their smoke steps), `test/scripts/smokeProfile.test.js`, `test/main/smoke.test.js`, `test/scripts/dryRunReport.test.js`; this plan (section 5 and the "As built" of each task in section 7, section 8), the amendment (§19: stage 3b in two parts, the first as built; §20.1, the figures of this work; §20.2, what is open), look and motion §13 as built
- Test: `test/scripts/dryRunProgress.test.js`, `test/scripts/smokeProfile.test.js`, `test/main/smoke.test.js`

**Interfaces**
- Consumes: everything of tasks 1 to 11.
- Produces: 5.11, 5.12.

**Behaviour**
1. **The pass** (5.12) for the bank given: five forms, each call of 5.12, the new sync, the budgets. With `--account` the pass runs on the account as it is, in one form, and prints nothing of it.
2. **The check of its own** (D26) with the faults of 5.12, and `PROGRESS_GOLDEN`: Dragon Slayer II, Monkey Madness II, one subquest of Recipe for Disaster (by the saved enum's name), Western Provinces Hard (its Awowogei row, its "Started" and "Defeat" lines), Morytania Hard and Barrows gloves (with Recipe for Disaster's state from its parts), each tree worked out by hand from the saved pages and written in the test with its working.
3. **The verdict** and the report lines of 5.12.
4. **The smoke** (D27, 5.11): the seeded account in the form `full`; `progressProblems`; the views' smoke steps.
5. Run everything below; write the results into section 7 under each task ("As built"), bring section 5 in line with the code, and write the figures into the documents named above.

**Tests to write first**
- `dry run: the progress check fails on each of its faults` — one doctored view each: a leaf among met and missing, a goal in now with an unmet leaf, Cook's Assistant in now for the form noExporter (`nowStateUnknown`), an unmet leaf not named by GOAL_MISSING, a finished quest listed, `points` of 0 in the form without ca, a `totals.finished` of `exact: true` in the form manual, a `GOAL_XP` of another number, four quests in the first ten, a first ten without the diary tier that stands in almost, two calls that differ, a golden tree that differs, a call that throws.
- `dry run: the check's own evaluation` — levels, a quest state by hand, a diary tier and a diary mark, quest points with a finished quest the list lacks (not known), quest points of an exporter account with miniquests (an unmet 200-point leaf), Recipe for Disaster from its parts and counted once, Combat Achievement points from tier counts.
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
Each must be seen to fail once before it is trusted, then put back, and the report says so: with the rule "never in now with an unknown leaf" taken out of `rankGoals`, the form `noExporter` prints "progress goals in now with a gap" above 0; with the group `unknown` taken out (a done state of `null` read as `false`), the forms `noExporter` and `fresh` print "progress goals of unknown state among the steps to do" above 0; with miniquests given no points, the form `full` prints "progress leaves that differ" above 0; with `qp`'s upper bound taken as the lower one, "progress leaves that differ" above 0; with `points` answered as 0 without the section, "progress numbers for an unknown" above 0; with the Next steps view's smoke step drawing no setup on a boss goal's page, `npm run smoke` prints `SMOKE FAIL` for that step.

**As built** (2026-10-16). 5.11 and 5.12 "As built (task 12)" hold the contract as it came out. Beyond the list of files: `src/shared/requirements/evaluate.js` (`questKey` keeps the key of a name once worked out, and `questStateIn` walks the record once without building arrays: the progress build after a new sync took 130 to 150 ms with the exporter's 212 quests, the mid bank's 150.2 ms over the budget of 150, and takes 34 to 37 ms now; the order of the answers is as before, which `evaluate: a name keys the same however often it is asked, and the first quest of a name in the record answers` pins), `src/main/index.js` (it hands `checkProgress` to `seededRunProblems`), `scripts/smoke-profile.mjs` (`testAccount`'s option `questNames`), `test/renderer/views/samples.js` (`seenIn` of the five selectors), `test/renderer/views/next.test.js` and `quests.test.js` (the smoke steps), `test/shared/requirements/evaluate.test.js`. The report and verdict tests of the pass are in `dryRunProgress.test.js`; `dryRunReport.test.js` did not change. The check's tests were written beside the script against the contract rather than strictly before it; each fault is shown failing on a view doctored in one place (`dry run: the progress check fails on each of its faults`), and each check was seen to fail on the saved data as below.
- **Acceptance.** `npx vitest run`: 163 files, 6,188 tests. `npm run smoke`: `[fresh] SMOKE OK (images 0, outbound 0)`, `[seeded] SMOKE OK (images 179, outbound 0)`, `SMOKE OK`. The four dry runs: OK. `build-boss-keys.mjs` 71 rows, 0 problems; `validate-curated.mjs` 0 problems (milestones 68 rows, 67 validated); `validate-slayer.mjs` 0; `validate-transports.mjs` 0; `check-parsers.mjs` OK. `npm run package` exit 0, the packaged `GearScape.exe --smoke` `SMOKE OK (images 0, outbound 0)`. No request: the stage's log holds the 7 wiki requests and 2 GitHub requests of task 2, part 2 keeps 16 of the 30.
- **The progress pass on the saved data**, early, mid, late, edge (five forms each): goals listed 1,549, 1,460, 1,378 and 1,508; in now 47, 100, 164, 51; almost 260, 192, 148, 245; later 225, 173, 67, 177; unknown 1,017, 995, 999, 1,035; panels built 379, 416, 391, 383; leaves checked 23,279, 22,177, 19,984, 22,292; golden lines checked 30 each; every fault 0; no request. The slowest first `progress()` of a form 167 to 184 ms, again 0.1 to 0.2, after a new sync 34 to 37, a `goal()` 1.1 to 1.8, `quests()` 4.3 to 5.3, `diaries()` 2.2 to 2.5, `combat()` 5.1 to 7.0; the pass 1.2 s. The other passes as before: 638 setups of the boss pass, 485 Slayer runs and 6,262 setups, 4,070 travel views, the Wilderness pass's 48 runs; every fault 0, no budget exceeded (the Slayer pass's slowest view 43 to 47 ms, the longest stretch 36 to 39 ms).
- **Seen to fail, then put back** (the mid bank, the pass per form; the code restored from a copy and `git diff` checked after each): the rule "never in now with an unknown leaf" taken out (`hardMet` with an unknown hard requirement) gives "goals in now with a gap" 110 in `noExporter` (85 `full`, 119 `manual`, 107 `fresh`); the group `unknown` taken out gives "goals of unknown state among the steps to do" 626 in `noExporter` and 646 in `fresh` (62 `full`, 594 `manual`); miniquests given no points (left out of `questPointsOf`) give "leaves that differ" 3 in `full` and `tiersOnly` (Lumbridge & Draynor Elite's 343 quest points not known where they are unmet; and 2 unmet leaves unsaid); the upper bound of `qp` taken as the lower one gives "leaves that differ" 94 in `noExporter` and `fresh`, 70 in `manual`; the Combat tab's points answered 0 without the section gives "numbers for an unknown" 3 in each form without it (`caPoints` itself answering 0 reached nothing: every caller holds the section first); the page of a step drawing no setup gives `[seeded] SMOKE FAIL: console error: The smoke steps of Next steps failed: the page of the step "Zulrah" shows no setup`. Besides the list: the finished count always exact gives "numbers for an unknown" 1 in `manual` ("exactly 10 finished"); the cap of three taken out gives "first ten over the cap" 4 in `full`, 2 in the forms without the exporter; the seats taken out give no fault on any bank, since no run needs one (section 8).

**Commit.** `test: verify progress end to end`

---

## 8. Deferred

What this work deliberately leaves out, so a review does not report it as missing.

**Stage 3b part 2**
- The Skilling view and the kit check (§12), the curated-source pages and the training guides (§3.4, §3.6), `skilling-sets.json`, `skilling-activities.json`; the kit check in a skill goal's panel (D13).
- Upgrades (§14), `wear-requirements.json` (§14.5) and gear-upgrade goals (base §9.6 "gear upgrade"; `rewards.rankGain`).
- Their wiki requests: 16 of the stage's 30, appended to the same log (rule 3).

**Waiting for the user**
- Q1: a cheap fill before an over-the-limit listed weapon at kept 0.
- Q5 (the review of the built work, finding 1): with nothing kept, no listed weapon found and no fill under the limit, the fill of least loss (built) or an empty weapon slot.
- Q2: the order of Combat Achievement tasks where the wiki's completion figures come only from WikiSync (settled by task 2's data: they are a page of oldschool.runescape.wiki).
- Q3: the wordings of 5.1 and 5.8, the layout (one Quests & Diaries view with three tabs, or Combat Achievements under "Combat"), the cap of three and the seats.
- Q4: Combat Achievement tasks set by hand (the tier marks are built).

**To later work**
- Getting there of a quest's start and of a diary's area: `travel.get` takes bosses and Slayer tasks only, and no place list names quest starts (D14).
- Which tasks of a diary tier are done: the exporter sends tiers only (D15); the diary's task tables are read for their count alone.
- A "reachable with a boost" state for a boostable level: a boostable leaf is unmet below its level, and its line says that the wiki allows a boost (`REQ_BOOSTABLE`).
- A quest's experience counted towards another goal's gap: the experience is shown among the rewards, never added to the account's experience.
- The Optimal quest guide's ironman and free-to-play orders.
- The collection log (base §2).
- What stays open of the Wilderness work and is not ruled here (the Wilderness plan's 10.2): the fills of a setup outside the Wilderness that lower the class's first bonuses, and an always-lost item that keeps a slot from a keeper's place.
- Of the Wilderness rule as built (task 1): the dry run's check reads the names of a gear list and a few words of its label, none of a cell's conditions (the antler bolts of the King Black Dragon's table are for the Hunters' sunlight crossbow alone; no synthetic bank holds such an item); and the cheaper ammunition `RISK_AMMO` names may be one the weapon cannot fire (the antler bolts beside a Rune crossbow).
- Of the progress pass (task 12): on the saved data no run needs a seat of the first ten (a diary tier stands among them by its score, the Combat Achievement goal stands in "Longer term"), so the seat rule is held by the check's test on a doctored view only; the check calls a milestone done by its mark alone and does not judge a requirement of a kill or a Slayer task; its forms name no Slayer task, whose pinned step the engines' tests and the seeded smoke run hold.

---

## 9. Coverage

Where each line of the brief and of the user's wishes lands.

| The words | Tasks |
| --- | --- |
| Q4: with 0 kept the weapon obeys the loss limit, best listed under, else cheapest listed found, with its sentence; with 1 or more the weapon rule stays | 1 (D1; Q1 of 3.3 for the case the ruling leaves open) |
| Q5: ammunition obeys the limit; listed ammunition of which 100 cost the limit or less is preferred; else the cheapest listed found with `RISK_AMMO` saying the cost | 1 (D2) |
| Q1: Wilderness rules only for Krystilia or a location that names the Wilderness | 1 (D3) |
| Q2 wordings and Q3 layout accepted as built | 1 (D4, the documents) |
| "guide progression with the various diaries, progression on achievements and so on, going by what fits the account best right now" | 7 (goals, order, the seats of a diary tier and the Combat Achievement goal, `GOAL_WHY`), 10 (Next steps), 11 (the three tabs) |
| "make the app tidier and simpler to use" | 10, 11 (D22: two rail entries, one view with three tabs) |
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
| Wiki requests polite, batched, at most 30, logged with bytes into `SAVED\stage-3b` | 2 (rule 3, 2.3: 14 for part 1, 16 for part 2, one log) |
| Unknown never shown as zero or as a fact; "not known" with a remembered "I have this" where the sync cannot know | rule 16; D8 (the tier marks), D9 (`{ value, exact }`), D11 and D12 (the done state `null`, the group "State not known"), D18 |
| Never read `.runelite`, never contact `sync.runescape.wiki`, invented names in tests | rules 1 and 2; D16 |

---

## 10. Review notes

A review of this plan writes its findings here, each with what became of it and in what form.

### 10.1 First review (2026-10-15, 15 findings)

Every finding was checked against the code (`questOf` of `bossPage.js`, `questStateIn` of `evaluate.js`, `taskOf` of `engines.js`, `NAV_GROUPS` of `frame.js`) and, where it counted something, against the research copies with throwaway scripts (2.4, 2.5); each held. None is rejected. Where the revision took one of the ways a finding offered, or went past it, the line says so.

| # | Finding | What became of it |
| --- | --- | --- |
| 1 | blocker: a goal's done state is a plain yes/no, so an unknown one reads as "not done" and Cook's Assistant or Piety land in "Do now" for an account without the exporter | Applied. `done: true\|false\|null` (5.6); D11 says by type what a goal is where its section is missing (no Combat Achievement goal without the `ca` section); D12 gives a done state of `null` a quiet group of its own, "State not known" (the finding's second way, not "Longer term": for an account without the exporter every quest would otherwise crowd "Longer term"), never in "Do now" and never among the first ten, each row with `GOAL_STATE_UNKNOWN` and its state select or "I have this"; invariant 4; the dry run's `nowStateUnknown`; `rank: a goal whose done is null stands in unknown …`. Leads, skill goals and values count only goals of done `false`. |
| 2 | major: D7 claimed a grammar `bossPage.js` does not have; diary and bucket forms fall to manual | Applied. D7 corrected; the forms with their counts in 2.4; `lineReq` reads each (5.3), the RFD row by its link; "Defeat" as a kc of 1 where `boss-keys.json` knows the boss; each form pinned in `wikiReq.test`, `quests.test` and `diaries.test`; `check-parsers` counts the lines left manual. The counts differ a little from the finding's (20 and 5 top-level completion lines agree; "ability to" lines counted as 67 in 61 rows), so task 3 and 4 count again on R1 and R2. |
| 3 | major: the subquests' game names were a guess and Recipe for Disaster is never known for a synced account | Applied as D28 and R8: RuneLite's `Quest` enum saved from GitHub (two requests, outside the wiki's cap, logged), `quest-names.json` validated against it in `validate-curated.mjs`, the parent's state derived from its parts in `findQuestState` through `questParts`; the test of a guessed name replaced by one against the fixture enum; Barrows gloves' golden line checks the derived state. The table is written in task 3 beside its reader, a few dozen rows. |
| 4 | major: miniquests without points leave every upper bound open; RFD counted twice; totals shown as exact | Applied. D9 and 5.6: miniquests 0, RFD by its parts only (`questPointsOf`), the upper bound adds only quests of unknown state (the earlier wording also added quests known not finished, which would have kept a 200-point leaf "not known" even with every state known); totals as `{ value, exact }` with `QUEST_FINISHED` and `QUEST_POINTS_HELD` ("at least"); the quest-list refusal on the de-duplicated sum; the tests the finding asks for. |
| 5 | major: requirements only the user can confirm crowd out guidance; Closest has a ranking of its own | Applied. "ability to …" lines are soft (`isSoftLine`), deciding caution only; an unknown manual leaf weighs 0.9 in readiness; Closest is `closest()` of `rank.js` over `rankGoals()`' readiness and effort, with unknown leaves in `gap.unknown`; D13 lets an unknown manual leaf stand beside a skill goal's level, named by `GOAL_SKILL`'s `confirm`; the Western Provinces Easy test. |
| 6 | major: the order cannot be explained per goal, quests always rank below bosses to farm, diary task counts unused | Applied. `GOAL_WHY` from the largest terms, `capped` and `seat`; `QUEST_LENGTH` on quest rows; an effort for every type (diary tasks, the points still needed, stated constants for bosses and milestones); the constants of 5.6 rebalanced with worked scores; seats for a diary tier and the Combat Achievement goal among the first ten (the revision's answer to "the first ten include a diary tier and the CA goal"); the rank tests the finding names. |
| 7 | major: the progress key misses the Slayer unlocks and the task's amount | Applied by the first way: D20's key gains `slayer.unlocks` and the task's `amount` (experience already rebuilds with every kill); the two engines tests. |
| 8 | major: the request cap is the whole stage's, part 2 needs some, and the script counts its own log | Applied. Rule 3: part 1 at most 14, part 2 keeps 16, one shared log with `by` and `host`, read afresh before each request; the budget test of `fetch3b.test.js`. |
| 9 | major: the globals may be totals, not thresholds | Applied. D16 and task 4 name the points required, stop where every threshold read equals the cumulative sum, and treat the globals as totals; `combat: the threshold is the points required, not the total`. |
| 10 | minor: `DIARY_GAP`'s "levels" unclear; quest-only levels overstate the gap | Applied: "{levels} levels across {skills} skills" pinned; `forQuest` levels marked with `DIARY_LEVELS_NOTE` beside their leaf. They stay hard leaves, as the wiki lists them for the tier. |
| 11 | minor: the guide has 8 "Unlock:" rows, not 3 | Applied in 2.4 (230 quests, 220 markers); no test pins counts of rows by kind before R1. |
| 12 | minor: the fixture closure names milestones written after the cut | Applied by the second way: task 6 adds the cutter and `test/fixtures/progress` to its files and cuts again with its milestones' quests. |
| 13 | minor: no code for a Combat Achievement task's line and done mark; `DIARY_PREVIOUS` cites no saved source | Applied: `CA_TASK`, `CA_TASK_DONE`; `DIARY_PREVIOUS` is now ACCOUNT wording that names the earlier tiers not done and claims no rule of the wiki, since none of the saved or fetched pages is known to state it. |
| 14 | minor: without the exporter a diary or CA leaf stays unknown for ever | Applied by the first way: the marks `progress:diary:<area>:<tier>` and `progress:ca:<tier>`, outranked by a synced section (D8, D10); Q4 recast to the question that is left (Combat Achievement tasks by hand). |
| 15 | minor: four new rail entries against §19's one "Quests & Diaries" and the user's simpler app | Applied: D22 now builds two entries, Next steps and Quests & Diaries with three tabs (ten items today, twelve after part 2), the 16-item slide kept as headroom; Q3 asks whether Combat Achievements should rather have an entry under "Combat". |

### 10.2 Review of the built work (2026-10-16, 14 findings)

The review read the built code against the saved data (the four synthetic banks in their five forms) and the user's wishes. Each finding was checked against the code before it was fixed; the line says what became of it. Section 5 keeps the contract as it was built before the review; where a finding changed a name or a shape, its line here says so, and it holds over section 5.

| # | Finding | What became of it |
| --- | --- | --- |
| 1 | major: with nothing kept and no listed weapon found, the weapon falls back to the strongest the account can wear (Venenatis melee, late bank: the Scythe of Vitur at 1.22B beside a whip and a Dragon pickaxe); `RISK_AMMO`'s `over` says "of the wiki's list" of a fill; the dry run cannot see the case | Applied by the first way, and put to the project lead as Q5 beside Q1 (3.3). Case (c) of `keptNothingWeapon`: where no fill is cheap, `pickWeapon` with `fillPick: 'least'` wears the fill of least loss of those `rankWeapons` competes (on a tie the better ranked), with `FILL_STAT` of the new basis `leastLoss` and the role `cheapestFill` (`summary.weaponUnkept.role`, `RISK_WEAPON_UNKEPT`'s new form); `weaponCandidates` then gives those fills, and `checkSetup`'s invariant 8 holds the worn one to them (none costs less; a fill over the limit without the role is a fault). `cheaperWeapon()` now runs at kept 0 too where the weapon has neither role (it names nothing where none is under the limit). `RISK_AMMO` gains `fill` (with `over`): "None of the wiki's ammunition for this setup was found in your synced bank, and no ammunition found that the weapon fires costs {limit} gp or less for {stack}, …", set where the ammunition slot's pick is a fill. The dry run's Wilderness check (`weaponOverLimit`) adds case (c): where no weapon of the lists is held, a weapon over the limit is a fault where one the account holds for the same kind of fighting (`fightOf()`, its own reading of the equipment row) may be worn and costs less, or where no `RISK_WEAPON_UNKEPT` of the role `cheapestFill` names it. Tests: `wilderness` (the mid bank without its cheap weapons: the Dragon scimitar, not the whip), `wildernessSetup` (the full setup, its sentences and invariants), the reasons table, `dryRunWilderness` (a doctored whip, a note left out). W§5.6 step 13 and W§6 say so. |
| 2 | major: a choice (`any`) that is not met is flattened: every alternative is "Missing" or "Not known" with nothing saying they are alternatives, readiness multiplies them, and "Needed for" counts an optional alternative (Fairy rings "Missing: …, Elite Lumbridge & Draynor Diary") | Applied. A leaf carries `choice: { key, alt, status, text, reason }` (null outside a choice): the outermost `any` of two or more alternatives above it that is not met (`leavesOf`, `choiceOf` of `goals.js`). `leafUnits()` (exported) makes a choice one requirement of the line (`GOAL_MISSING`, `GOAL_UNKNOWN`, `GOAL_SOFT`, the `confirm` of `GOAL_SKILL`) by `describeChoice()` of `evaluate.js` ("A or B", "one of A, B or C") and its own status; `readinessOf` takes a choice as its best alternative (`alternativesOf()`), `nearlyThere` as near where one alternative is; leads and the effort of quests come from leaves outside every choice; `diaryGap` and the rows of the Quests tab count a choice once; `check.js` rule 3 reads units and holds a choice's status to its leaves; `reqLines` draws the alternatives of a choice under its heading, the new `REQ_CHOICE_MISSING` and `REQ_CHOICE_UNKNOWN` (`.goal-req-choice`, `.goal-req-alts` in `progress.css`); the dry run's `unmetUnsaid` reads units by its own statuses (a choice unmet where every alternative is). Pinned in `goals.test` with the Fairy rings tree (early bank, both Fairytales open: "Missing: Fairytale I - Growing Pains, Fairytale II - Cure a Queen (partial completion)", readiness 0.6 × 0.6 × 0.7 = 0.252, the Elite Lumbridge & Draynor tier not needed for it), `reqLines.test`, `questsView.test` and the dry run's fault test (a doctored choice). Leaf gains `choice`: 5.6's Leaf. |
| 3 | major: a kill-count leaf reads "1 kill" with no boss name, in ten goals ("Not known from your sync: 1 kill, 1 kill, …") | Applied. `describeReq(req, { bossName, self })` names the boss ("1 Zulrah kill") where the requirement stands outside that boss's own row; `reqReason` passes the context's `bossName` and `self`; `buildGoals` gives its context `bossName` from the boss entries and rows (a context that brings one keeps it) and each boss goal `self`; the lines of a goal (`leafWords`, exported from `goals.js`) and `check.js` use the words of each leaf's sentence. The Bosses view keeps "1 kill" (no `bossName` in its context). `describeReq: a kill count names its boss …`, `goals: a kill count names its boss outside that boss own row …`; the dry run's golden lines hold each kill count's sentence to the boss's name of `boss-keys.json` (`progressCheckData().bossNames`), with a test of a doctored "1 kill". |
| 4 | major: the Warriors' Guild's "combined Attack and Strength level of at least 130" is a manual leaf, so a known fact reads "not known" and a 60/60 account is told "Missing: Attack 99, Strength 99" | Applied. A leaf `{ t: 'skillSum', skills: [key], level }` of `evaluate.js` (met where the levels add up to it, `have` the sum, not known while one level is), `describeReq` ("Attack and Strength 130 combined"), `check.js` (its `have`), the validator (`reqProblem` and the namings of a quote: the skills, "combined" and the level), the dry run's own check (`ownStatus`, `ownWords`, the golden form `skillSum attack+strength 130`) and `nearlyThere` of `rank.js` (a level). `warriors-guild` and `dragon-defender` re-authored as any(Attack 99, Strength 99, the sum); `validate-curated.mjs` over `SAVED`: 0 problems, 67 rows validated. The mid bank now has the Warriors' Guild (`goals.test`). |
| 5 | minor: lines the sync can answer are read as manual ("The Haunted Mine quest is required to access Tarn's Lair", the Quest point cape, Elite Falador's "level 99 in any skill") | Applied. `lineReq` reads "The [[Q]] quest is required …" as Q completed, and the phrases "Completion of all quests" and "level N in any skill", alone or as ways of a line joined by commas and "or" (each other way manual); two leaves `{ t: 'allQuests' }` and `{ t: 'anySkill', level }` in `evaluate.js`, the validator (their namings: "all quests"; "any skill" and the level) and the dry run's own check; the Quest point cape re-authored as every quest (re-validated, 0 problems). `check-parsers.mjs` counts "requirement lines left manual that name a quest" and holds it to at most 2 (the gas mask of Plague City, Barbarian Training's pyre ships): a new one fails the check. Left open: "Access to the [[Warriors' Guild]]" (Falador Hard and Elite) and While Guthix Sleeps' "Ability to enter the Warriors' Guild (…)", which the sync could answer through the milestone's tree; no form of the grammar reads a line as a milestone yet. |
| 6 | minor: a step held in Almost there only by caution says "Stands here because every requirement is met…", which does not explain why it is not under Do now; a quest with an "ability to defeat…" line never reaches Do now unless its advice is marked | Applied in part. `GOAL_WHY` gains the terms `advice` and `caution` (`nearness()` of `rank.js`, in the place of `met` for a met step of Almost there); `GoalRow.advice` (`goals.js`) is the mark of the first line of advice not known, and `goalRow(…, { advice: true })` draws its "I have this" on the rows of Next steps (`marksOnScreen` of `next.js` lets it through); the Dashboard draws no mark. Tests: the reasons table, `rank: a step every requirement of which is met says what holds it …`, `goalRow: a step held by advice not known carries …`, the Next steps view. Not done: weighing advice not known for a quest less than a boss's level shortfall. Do now holds no leaf that is not met (5.6 rule 2, the dry run's `nowWithGap`), so a quest with advice not known stays in Almost there; the mark on its row is the way into Do now. The first ten are taken from Do now first, so such a quest reaches them only where Do now holds fewer than ten steps. |
| 7 | minor: about 39 sentences of the early account end in ".." where the wiki text already ends in a full stop | Applied for every code, in `fill()` of `reasons.js`: a value that ends a sentence of its own (".", "!" or "?") takes the place of the full stop right behind its placeholder; the "..." of "Between a Rock..." stays. `reasons: a value that ends a sentence of its own takes the place of the full stop behind it`; the amendment's §9.11. |
| 8 | minor: the Combat Achievement goal seldom reaches the first ten: its readiness is 1 − need ÷ 300 while a tier spans 267 to 865 points, and its seat takes it only from Do now and Almost there | Applied by both ways. A leaf carries `span`, the points its Combat Achievement tier spans (its threshold less that of the tier below, `caSpanOf()` of `goals.js`; null for every other leaf), and `readinessOf` measures the gap against it (300 only where the leaf gives none): the mid bank, 177 short of Hard, 1 − 177 ÷ 267 ≈ 0.337. `SEAT_GROUPS` of `rank.js` (exported): a diary tier is seated from Do now and Almost there, the Combat Achievement goal from any group of steps (D12 amended), so the next tier stands among the first ten wherever it stands; `check.js` and the dry run's `typeCap` (`PROGRESS_RULES.seatGroups`) hold the same. The worked scores of 5.6 for the Combat Achievement goal are those of the old span; `rank.test` pins the new one. Section 8's note that no run needs a seat no longer holds: every bank with the `ca` section seats its goal. |
| 9 | minor: a boss whose kill count is not known is treated as one with no kills, and the learn bonus goes to the lowest ladder tier the account is ready for (the late form gets Barrows Chests, Brutus and Chaos Elemental first) | Applied. `learnTierOf()` of `goals.js`: the bonus (`basis.lowestReady`, the name kept) goes to a ready boss whose kill count is known to be 0, on the lowest tier at or above the one just over the highest tier with kills (the lowest tier where none is known); a boss of a count not known stays a boss to learn, without the bonus. `GOAL_WHY`'s `learn` now reads "it is on the next tier of the Bossing Ladder with a boss you are ready for and have not killed". `goals: the bonus of the ladder goes to a ready boss known to have no kills …`; the smoke-step test of Next steps passes over the bosses the samples hold no setup of, since the order of the boss steps changed. Note: the hiscores and RuneLite rarely give a count of 0, so the bonus seldom applies. |
| 10 | minor: a milestone whose `have` is not known is done null even where its requirements are known unmet (Barrows gloves without Recipe for Disaster under "State not known") | Applied. `milestoneGoals`: a `have` not known gives done false where what of the requirement holds for good is unmet (`lastingOf()`, exported: items, coins and a Slayer task taken as met, since they may have been spent on it or held when it was got), else null as before. The dry run's own check reads the same (`lastingTree`; `ownMilestoneDone` false), and a goal it finds not done under State not known is `statusDiffers`. On the mid bank Elite Void (Hard Western Provinces) and the ornate rejuvenation pool (Construction 90) are now not had, and Construction 90 a skill goal (`goals.test`'s counts). Pinned with Barrows gloves on the early bank without the exporter, the parts of Recipe for Disaster set by hand (`goals: a milestone whose have is not known is not had …`), and the dry run's fault test. |
| 11 | minor: without the exporter's task list (off by default) the Combat Achievements tab lists no task at the bosses the account is ready for; the 91 groups are sorted by name alone; inside a group the order is by completion while D16 says by tier | Applied, and D16 amended. `combatView`: without the task list (or without the section) `ready` lists every task at the bosses ready, then in caution, by `caTaskOrder` (the wiki's completion figure first), each with its done state not known (`CA_TASK_DONE` without `done`) beside `CA_TASKS_OFF` or `CA_UNKNOWN`; the groups stand ready, caution, then the others, each part by name. `caList` draws that list under "Tasks at bosses you are ready for" (with the task list: "Open tasks at bosses you are ready for"), each row with its "not known" line and "Setup"; `caBossesOnScreen` and `caReadyCounts` read it whether the list is known or not. D16 as amended: inside a group, and in the list of the bosses ready, by the wiki's completion figure, most commonly completed first, then by tier and id (`CA_ORDER`), with or without the task list; the user's "most commonly completed first" is the order everywhere a figure is given. The samples keep eight groups of bosses ready or in caution and four others. Tests: `combatView` (the list without the task list and without the section, the order of the groups), `caList`, the quests view's labels. |
| 12 | minor: diary rewards show garbled wiki text (a footnote glued in, "worth a total of coins on the Grand Exchange", "Explorer's ring 1:" alone), and `DIARY_REWARD_MILESTONE` says "This unlocks Fairy rings" of Lumbridge & Draynor Elite | Applied. `rewardsOf` of `diaries.js`: footnotes (`<ref>`) stripped; a clause with a price template (`NoCoins`, `Coins`, `GEP`, `GEPT`, `GEPrice`, `GETotal`, `#expr`, `#var`, `#vardefine`) dropped from the comma before it to the comma after, with its links; a bullet that ends in a colon takes the deeper bullets below it into its text (joined by semicolons, their links merged) and keeps its own words as `head`, which `GOAL_REWARDS` of a diary goal names. `namesTier` of `goals.js` reads the tree and its `all`s only, never an alternative of a choice, so the Fairy rings reward no longer "unlocks" the milestone. DiaryTier's rewards gain `head` (5.3). The four fixture pages give 95 rewards for their 134 bullets. Tests: `diaries` (the Western Provinces and Morytania rewards, a footnote), `diariesView`, `panels`, `goalPanel`. |
| 13 | minor: without the `ca` section, marking a tier leaves the lower tiers offering "I have this" and every tier `reached: null`, against D8 | Applied. A tier without the section is `reached: true` with `reachedFrom: 'mark'` where it or a higher tier is marked (D8, as the evaluator reads it); `reachedFrom` is `'sync'` by the points with the section, else null; a tier answered by a higher mark has `mark.implied: true`. `caList` writes "Marked" for a tier reached by a mark and draws no control on an implied one; `caMarksOnScreen` leaves implied marks out. CombatView's tier gains `reachedFrom` and `mark.implied` (5.7). Tests: `combatView: without the ca section …` (Elite marked), `caList`. |
| 14 | minor: Recipe for Disaster, not in the guide, sorts to the end of the Quests tab among the miniquests; "You have finished 21 of 203 quests" counts miniquests | Applied. QuestEntry gains `mini` (the quest list's section "Miniquests"; null without the list; `catalogue.js`), the rows of the Quests tab carry it, and the totals count no miniquest; a quest with parts stands at the place of its first part in the guide's order, before it (`questsView.js`; its `guideAt` stays null, since the guide does not list it). The dry run's own count leaves out the miniquests of its own reading of the list (`progressCheckData().miniKeys`). The fixtures: 122 quests counted of the 140 rows (eight miniquests). Tests: `questsView`, `questList`. |

Every finding was checked against the code first; none is rejected. Finding 6 is applied in part (its optional weighting is not done, for the reason its line gives).

**Acceptance after the review** (2026-10-16): `npx vitest run` 163 files, 6,211 tests; `npm run smoke` `[fresh] SMOKE OK (images 0, outbound 0)`, `[seeded] SMOKE OK (images 179, outbound 0)`, `SMOKE OK`; `npm run package` exit 0 and the packaged `GearScape.exe --smoke` `SMOKE OK (images 0, outbound 0)`; the four dry runs OK (progress goals listed 1,559, 1,460, 1,378 and 1,508 on early, mid, late and edge; in now 47, 100, 164, 51; "in now with a gap", "leaves that differ", "weapons over the limit" and every other fault 0; the Slayer pass's slowest view 43.8 to 45.8 ms; a run of the late bank beside the data validators failed once on that budget at 64.3 ms and passed alone); `build-boss-keys.mjs` 71 rows, 0 problems; `validate-curated.mjs` 0 problems (67 milestones validated); `validate-slayer.mjs` and `validate-transports.mjs` 0 problems; `check-parsers.mjs` OK (lines left manual that name a quest: 2). No request to the wiki: the stage's log is as task 2 left it.

### 10.3 What stays open

After the review of the built work. Each is known, harmless to the rules of section 1 (no unknown is shown as a fact), and left for a decision or for later work.

**For the project lead (3.3)**
- Q1: with nothing kept, a cheap fill before an over-the-limit listed weapon (the ruling as written is built: on the Dust Devils task of the mid bank the whip, 786,126.5 gp, is worn with the role `cheapest` while the bank holds a Dragon dagger(p++) at 17,069 gp). The same question stands for ammunition: a listed stack over the limit is preferred to a fill under it.
- Q5 (finding 1): with nothing kept, no listed weapon found and no fill under the limit, the fill of least loss is built; an empty weapon slot is the other way.
- The Combat Achievement thresholds: the wiki's column "Points required for rewards" equals the cumulative sums of every task's points (41, 169, 436, 1,100, 1,965, 2,697), which task 4's stop rule names; built as the wiki writes it (D16 as amended by task 2). If the game's thresholds are lower, every gap shown is too large; the user may want to confirm.
- Q2 to Q4 as section 8 has them.

**The Wilderness rule**
- The dry run's Wilderness check reads the names of a gear list and a few words of its label, none of a cell's conditions (the antler bolts of the King Black Dragon's table are for the Hunters' sunlight crossbow alone; no synthetic bank holds such an item). Its new case (c) reads the kind of fighting from the equipment row (`fightOf()`) and not the cuts of the app's fill pool (a piece of a set, a row about the monsters, the class a label names), so it could flag a cheaper weapon the app may not wear; none on the four banks.
- `RISK_AMMO`'s list of cheaper ammunition may name one the weapon cannot fire (the antler bolts beside a Rune crossbow).

**Requirements the sync could answer and the grammar does not read** (finding 5)
- "Access to the [[Warriors' Guild]]" (Falador Hard and Elite) and While Guthix Sleeps' "Ability to enter the Warriors' Guild (…)": the milestone's tree (now a sum of levels) answers them, but no form reads a line as a milestone.
- "Completion of the TzHaar Fight Cave" (Karamja Elite) and "Completion of the Chambers of Xeric" (Kourend & Kebos Elite), which a kill count would answer; "Defeat" lines that name several bosses, and monsters `boss-keys.json` does not hold (Dagannoth Kings, Hydra, Lizardman Shaman, Ket-Zek), as task 4 left them.
- `check-parsers.mjs` holds the lines left manual that name a quest to at most 2 (the gas mask of Plague City, Barbarian Training's pyre ships).

**Order and guidance**
- Finding 6: a quest with advice not known (an "ability to …" line) stays in Almost there until its advice is marked; Do now holds no leaf that is not met (5.6 rule 2). The first ten are taken from Do now first, so a short quest many steps need (Troll Stronghold on the early bank) reaches them only where Do now holds fewer than ten; its row now carries "I have this" of the advice.
- Finding 9: the ladder's learn bonus goes only to a boss known to have no kills; the hiscores and RuneLite seldom give a count of 0, so the bonus seldom applies, and bosses of a count not known stand by their score alone.
- Finding 11: without the exporter's task list "Tasks at bosses you are ready for" lists every task there, the done ones among them, each saying its done state is not known; only the task list can say which are left (Q4).
- The worked scores of 5.6 for the Combat Achievement goal are those of the span of 300; `rank.test` pins the span of the tier (finding 8).

**Data**
- R3 (the quest list, `action=parse`) carries no revision id, so the quest-list dataset has none to check (task 2).
- Two quest rows of the Optimal quest guide, "Natural history quiz" and "Knight Waves Training Grounds", match no entry of the quest bucket (task 3).
- On the saved data the dry run's Slayer pass ran at the edge of its 50 ms budget for its slowest view before this review (task 5: 51.5 ms, then 48.7 ms); a verdict can fail on timing noise until that budget or the view changes.

**Documents**
- Section 5 keeps the contract as built before the review; the shapes 10.2 names hold over it: `Leaf.choice` and `Leaf.span`, `GoalRow.advice`, `leafUnits`, `alternativesOf`, `leafWords` and `lastingOf` of `goals.js`, `SEAT_GROUPS` of `rank.js`, `describeReq(req, { bossName, self })` and `describeChoice` of `evaluate.js`, the leaves `skillSum`, `allQuests` and `anySkill`, CombatView's tier `reachedFrom` and `mark.implied`, a diary reward's `head`, QuestEntry's and the Quests tab rows' `mini`, the codes `REQ_CHOICE_MISSING` and `REQ_CHOICE_UNKNOWN`, `GOAL_WHY`'s terms `advice` and `caution`, `FILL_STAT`'s basis `leastLoss`, `RISK_WEAPON_UNKEPT`'s role `cheapestFill`, `RISK_AMMO`'s `fill`.
