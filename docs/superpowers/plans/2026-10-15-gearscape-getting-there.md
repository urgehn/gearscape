# GearScape — Getting there: Implementation Plan

**For agentic workers: implement task by task; each task is done when its tests and the whole suite pass and it is committed.**

**Goal.** For every boss, every Slayer task and a monster the user picks in the Slayer view, GearScape says where it is and how to get there with what the account has unlocked now. The places come from the wiki (the Boss page, the task page's location table, the monster's own page, Konar's assigned area); the ways come from the wiki's own "Transportation" sections, in the wiki's order. Each way is checked against the account: quests, skills, diary tiers, spellbooks, and items found in the synced bank. The suggested way is the first one on the wiki's list that the account can use; ways the account cannot use yet are folded away with what each one misses; what the sync cannot know (a house portal, a one-time unlock) is "not known", with an "I have this" the app remembers per account. No travel time, distance or ranking of GearScape's own is ever shown.

**Architecture.** Pure readers under `src/shared/travel` turn wikitext into places (`places.js`) and ways (`sections.js`). A curated, source-cited table of transport methods (`src/shared/data/transports.json`) says what each method needs, in the requirement model the app already evaluates (`src/shared/requirements/evaluate.js`); `transports.js` resolves the wiki's links to those methods. `route.js` and `travel.js` hold one subject's places and ways against one account and produce a `TravelView`. A new wiki dataset `travel-pages` holds the travel sections of the place pages and the location lists of the monster pages the app shows; the strategy pages, the task pages and the Boss page are already in the datasets of stages 2a and 3a. `src/main/engines.js` serves `travel.get` and a one-line hint inside the Slayer view model; the renderer draws one "Getting there" card on the page of a boss and in the Slayer view, and the hint on the Dashboard's task strip. "I have this" is stored in `account.manual.unlocks` through a new, narrow call.

**Tech stack.** As stage 3a: Electron 44, Electron Forge 7 with webpack, JavaScript ES modules, Vitest 5 under plain Node. No new dependency.

**Specs.**
- Base: `docs/superpowers/specs/2026-10-12-gearscape-account-helper-design.md` ("base §n"), §9.1 for the requirement model.
- Amendment: `docs/superpowers/specs/2026-10-13-gearscape-setup-advisor-design.md` ("§n"): §3 (data sources), §4 (data model), §6 (item resolution), §9 (reason catalogue), §11 (Slayer), §16 (UI). Where the two disagree the amendment wins.
- Look and motion: `docs/superpowers/specs/2026-10-13-gearscape-look-and-motion.md` ("L§n"). Every change to a view follows it, §6 above all.
- Stage 3a plan: `docs/superpowers/plans/2026-10-14-gearscape-stage-3a-slayer.md` ("3a plan"); its section 5 with its "As built" notes is the contract of the Slayer code this plan builds on. Its structure is the model of this plan.
- The user's feedback of 2026-10-14 (the session scratch folder, `user-feedback-2026-10-14.md`): "Getting there", its follow-up the same day, and the Slayer paragraph. Section 9 maps every line of them to a task.

Do not read `docs/superpowers/plans/2026-10-13-gearscape-stage-1-foundation.md`. Read the code under `src/` and `test/`.

**Baseline.** Branch `rebuild/account-helper` at `a61a6cc` (after the bank-mode fix and the Dashboard's six most useful ready bosses). 114 test files, 4,789 tests. `npx vitest run`, `npm run smoke`, `npm run package` with the packaged `GearScape.exe --smoke`, and `node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge` pass before task 1 and after every task.

**Order.** The project lead put this work right after the bank-mode fix, before the Wilderness rule and stage 3b.

---

## 1. Global Constraints

These bind every task. A task that cannot keep one of them stops and reports; it does not work around it.

### 1.1 Data and network

1. Never read anything under the user's home `.runelite` directory. Never contact `sync.runescape.wiki`.
2. Never print, copy or commit real account data. Fixtures use invented account names ("Test Main", "Iron Tester") and the four synthetic banks of stage 2a (`early`, `mid`, `late`, `edge`). A Konar area in a fixture is a place name of the wiki; an "I have this" mark in a fixture is invented.
3. No task makes a request to the wiki by itself, except task 2, and task 2 only after the user has agreed to question Q1 in the chat. Its requests are the ones Q1 writes out, sent one after another with the User-Agent `GearScape/2.0 (OSRS account helper; dev)`, never in a loop over items or pages beyond the batches Q1 names, never crawling; the script sends nothing without `--yes`, and the task report names every request made. If a task believes it needs any other request, it stops and reports.
4. The saved data comes first. `SAVED` is `E:\Koding\gearscape-saved-2a`; `scripts/data/saved.mjs` stays the one module that knows its layout.
5. Tests run under plain Node with no network, no Electron and no real files outside temp directories. Fixtures live in `test/fixtures`. No test reads the saved-data folder.

### 1.2 Code base rules (enforced by `test/shell.test.js`, `test/renderer/page.test.js`, `test/renderer/views/index.test.js`, `test/renderer/motion.test.js`, `test/renderer/theme.test.js`, `test/preload.test.js`, `test/main/ipc.test.js`)

6. ES modules. Node built-ins are imported with the `node:` prefix.
7. Only `src/main/index.js` and `src/preload.js` import `electron`.
8. `src/shared` imports nothing outside `src/shared`. JSON files under `src/shared/data` count as inside. Only `src/main/index.js` imports `src/shared/data/index.js`; pure functions take the tables as arguments, scripts read the JSON files with `readFileSync`.
9. `src/main/ipc.js` and everything it imports stay free of Node built-ins and of electron.
10. All network and file access happens in the main process. The renderer talks only to `window.gearscape`, and only `src/renderer/index.js` touches it. No `fetch`, `localStorage`, `require(` or dynamic `import(` in the renderer.
11. No inline event handlers: `data-action`, `data-input`, `data-enter`, run by the delegated listeners. Every action a view defines is used by its markup, and every name its markup uses is defined.
12. Every interpolated value goes through the `html` tag; `raw()` only for constants of the source. Only `src/renderer/index.js` writes `innerHTML`. A way's text, a place's name, an area name and a method's name come from the wiki or from a file on the user's disk: they are data.
13. `render(data, state)` is pure. External links are `data-action="open-external"` buttons whose URL passes `isAllowedExternal`; no `<a href>`. Images load from `https://oldschool.runescape.wiki/images/` only.
14. The production Content Security Policy is unchanged, in `src/index.html` and in `forge.config.js`.
15. A stylesheet styles no class that neither the page nor the renderer uses, uses no token `app.css` or `theme.css` does not define, declares no animation outside `motion.css`, fades only colours, `opacity` and `transform`, and has no font size under 11 px (L§6). Enter motion only on navigation (L§4): a reload after "I have this", a fold or a picked monster never marks the view.
16. Unknown is never shown as zero, and never turned into yes or no. A quest that is not synced, a bank that is not known, a house the sync cannot see, a place whose access the notes do not say are shown as such.
17. UI text is English.

### 1.3 Reason rules

18. Every sentence the app shows about a setup or a route comes from the reason catalogue (`src/shared/setup/reasons.js`) through `reasonSentence()`, built with `reason(code, params)`. No module composes a sentence. A new sentence is made in one commit together with its catalogue test, the table of the amendment (new §9.9) and section 5.3 of this plan. Headings and labels of controls ("Getting there", "Other ways (3)", "I have this", "Undo") are UI text, and so are the notices about the app's own data.
19. Sentences say "found in your synced bank" and "not found in your synced bank". No string in `src/` contains "you own", "you do not own" or "you don't own".
20. One mechanism. A requirement is evaluated by `evaluateReq()` and said by the same function the boss list uses (`reqReason()`, task 1); an item is resolved to ids by the same `entryIds()` the required-items table uses; a fold is a fold of `components/fold.js`.

### 1.4 Process

21. Test first: write the named tests of a task, see them fail, then write the code.
22. One commit per task on the current branch, with the message the task gives and a second `-m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. Never push. Never rewrite history. Never `--no-verify`.
23. Dev scripts live under `scripts/`, are `.mjs`, run under plain Node 22.7 or newer and take the saved-data root as `--saved <dir>`.
24. A number a test pins that the plan does not state is worked out by hand from the fixture and written next to the assertion as a comment that shows the working. Figures this plan gives as "measured for this plan" were counted once on the saved data (section 2); those marked "rough" were counted with a draft list and are pinned only after the task that owns them has measured them again.
25. A task that changes a name or a shape of section 5 changes that section in the same commit and says so in its report.
26. Text files stay LF (`.gitattributes`). A tool that writes CRLF is followed by a conversion back; `git diff --check` is clean before every commit.
27. The user may run the packaged app from `E:\Koding\GearScape-app`. Never stop it, and never write into that folder.

---

## 2. Saved data and research

Everything below was measured for this plan on `SAVED` and on the session scratch folder, with the app's own parsers where they exist (`wikiTables`, `topLevel`, `plainText`, `stripInert`). The method is in the scratch folder `…\scratchpad\getting-there\` (`lib.mjs`, `links.mjs`, `loctab.mjs`, `bosscov.mjs`, `cats.mjs`, `lead.mjs`, `draft.mjs`, `mapids.mjs`); task 2 copies it into `SAVED\getting-there\scripts\` for the record. Read it for the method; do not copy it into the repository.

### 2.1 Where places live

| Source | What the saved data holds | Measured |
| --- | --- | --- |
| The Boss page (`progress-research-7k2/boss.wiki`, dataset `boss-pages`) | A "Location" column in 7 of its 12 tables (world, Wilderness, instanced, the Forgotten Four, sporadic, Slayer and skilling bosses) and a "Minigame" column in one (5 rows). The raids and event tables have neither. `parseBossPage()` does **not** read either column today (the brief assumed it did): task 1 adds it. | 97 rows, 53 distinct location cells. A cell is a link ("[[Barrows]]"), a link with a remark ("[[Varrock Sewers]]<br/>(Optionally instanced)"), words around a link ("West of the [[Lava Maze]]", "The [[Catacombs of Kourend]]"), or two lines for two bosses of one row ("[[Skeletal Tomb]] (Calvar'ion, with {{SCP\|diary}} [[Wilderness Hard Diary]])<br/>[[Vet'ion's Rest]] (Vet'ion, …)"). Of the 71 bosses of `boss-keys.json`: 42 have a strategy page with a "Transportation" section (40 of them a location as well), 25 a location only (5 of those through the Minigame column: Fortis Colosseum, The Gauntlet twice, Inferno, TzHaar Fight Cave), and 4 neither (Chambers of Xeric: Challenge Mode, Theatre of Blood: Hard Mode, Tombs of Amascut and its Expert Mode). 59 distinct places. |
| The Slayer task pages (`stage-3a/data/stpages_*.json` and the 16 gear-table pages among `recpages_*.json`; datasets `slayer-tasks` and `gear-tables`) | A location table under the heading "Location comparison" (50), "Location comparisons" (7), "Location" (2), "Locations" (1) or "Location variants" (1). | 74 of the 85 task pages have one; 566 rows; 255 distinct places (the first link of the location cell); 13 rows have no link there ("Wilderness (Level 31-35), near [[Vet'ion]]" has one, a row with only a picture has none). Header shapes: 64 × "Location, Maplink, Amount, Multicombat, Cannonable, Safespottable, Notes", 13 × the same with "Map", 2 without "Notes", 1 with "Spawns", 1 with "Combat level, Slayer xp, Spawns". 42 rows link one of the category's monster pages in a cell other than the location; 38 rows carry pin titles in the map template; some tables stand under a heading named after one monster (Lizardmen: "Lizardman", "Lizardman brute", "Lizardman shaman"). Notes that state access in a form task 1 reads (roughly): 26 lines of a quest's completion ("Only accessible after completion of [[The Fremennik Exiles]].", "Requires completion of [[Song of the Elves]].") and 8 of a skill level ("Requires 76 [[Sailing]] to access the Island."). |
| The monster data (`review-opus2-b41c/data/mon_all.json`, dataset `monsters`) | `infobox_monster` has **no location field**: its schema saved on 2026-10-06 (`wiki-research-7f3a/bucket_defs.json` in the scratch folder) lists none. The wiki's `locline` bucket (schema of 2025-11-15) holds `members`, `mapid`, `plane`, `coordinates`, `leagueregion` and no place name; a request of this planning session confirmed it: the Cockatrice has one row, `page_name_sub` "Cockatrice", `mapid` 17. Map ids do not name places: 9 of the 22 map ids of the task tables stand beside two or more places (0 is the whole surface). | 663 monster pages carry a Slayer category. The place names of a monster are only in its page's "Locations" section, as `{{LocLine\|name=…\|location=[[Fremennik Slayer Dungeon]]\|levels=…\|members=Yes\|mapID=…\|plane=…\|x:…,y:…}}` (seen on the saved pages `Slayer task/Dark beast` and `Zalcano/Strategies`). About 45 of the 117 Slayer entries have no task-page location table, with about 130 monster pages among them (the Cockatrice task of the user's screenshot is one: there is no page `Slayer task/Cockatrice`). Task 2 counts both exactly with the Slayer catalogue's own join. |
| Konar's area | The exporter writes `slayer.currentTask.areaName`, the name of the in-game Slayer helper (its schema gives "Taverley Dungeon" as the example); RuneLite's Slayer plugin stores the same DB field under `TASK_LOC_KEY`. Both reach `currentTask().location` (3a). | 39 saved task pages mention Konar (the infobox's `konar` amounts and remarks). Her own page, with her task locations, is not saved: request R2 of Q1 brings it. |

### 2.2 How the wiki writes the way there

- **The 155 gear-table pages**: 64 have a level-2 section "Transportation"; none is titled "Getting there". Two pages have "Getting to Ynysdail" (Aquanite), one a level-3 "Travel to Sophanem" (Scabarites). Of the 64: 217 bullet lines (13 of them "**" sub-bullets; King Black Dragon writes numbered steps "*#" under its bullets), 17 sections without any bullet (paragraphs only: Corporeal Beast, Abyssal Sire, Cerberus, Kalphite Queen, Giant Mole …), one section that is a table (Zalcano). Templates in them: `Fairycode` 25 times (the code of a fairy ring, `{{Fairycode|BIP}}`), `Map` 13, `SCP` 9, `NoCoins` 6, `GEP` 4. 467 distinct link targets: places, NPCs, skills, quests and the transports themselves ("[[Barrows teleport (tablet)|tab]]", "[[Minigame Teleport|Mort'ton minigame teleport]]", "[[Fairy rings|fairy ring]]").
- **The place pages** are not saved. A request of this planning session read 8 of them (Fremennik Slayer Dungeon, Taverley Dungeon, Catacombs of Kourend, Slayer Tower, God Wars Dungeon, Stronghold Slayer Cave, Kalphite Lair, Karuulm Slayer Dungeon): all 8 have a level-2 "Transportation" section in the same shapes: an opening paragraph that says where the entrance is ("The entrance to the Fremennik Slayer Dungeon is east of [[Rellekka]] …"), then bullets with links and `Fairycode`, a "**" sub-bullet with the means of reaching the bullet's start ("The [[Rellekka teleport|Rellekka home teleport]], [[Enchanted lyre]], or [[Fremennik sea boots]] can be used to quickly reach Rellekka"), bullets that open with the method's link ("*[[Fairy ring]] - A quick way …"), and "(Fastest method)" written into the first bullet. Nothing of that answer was kept; task 2 fetches the pages to keep.
- **The Slayer task pages** have no "Transportation" section, except `Slayer task/Drakes` (a gear-table page).
- **Order.** The wiki orders the ways itself: "The best options, ordered from fast to slow, are:" (Barrows), "(Fastest method)" (Fremennik Slayer Dungeon), "This is the fastest way to reach Callisto." The app keeps that order and invents none.
- **Resolution (rough).** With a draft list of about 170 transport link names, 192 of the 252 ways of the 64 sections (76 %) name at least one method, 63 of the 64 sections hold at least one such way, 59 ways name two or more methods, and 7 chain two methods with "then" ("[[Kharyrll Teleport]] … to [[Canifis]], … the [[Swamp Boaty|swamp boaty]], then …"). Of the 60 that name none: walking ("Run east from Canifis …"), places only ("Teleport to [[Carrallanger]] with 84 magic or a teletab"), numbered steps whose method stands in the bullet above, notes and galleries. Task 3 measures it again with the real table.
- **Conditions in the text.** 11 of the 217 bullets begin with a condition ("With 90 [[Magic]], players on the [[Ancient spellbook]] can use [[Annakarl Teleport]]", "Players who have completed the Hard or Elite [[Wilderness Diary]] can use the [[Wilderness Sword 4|Wilderness Sword]]", "At 50 [[Agility]], players can use the fairy ring code {{Fairycode|bip}}"). Ten of them repeat what the method itself needs.

### 2.3 What each kind of transport needs, and what the sync can tell

| Kind | Needs | Read from | Known from the sync |
| --- | --- | --- | --- |
| Teleport spell | Its spellbook, its Magic level, and for some a quest (Ape Atoll Teleport: Recipe for Disaster/Freeing King Awowogei; Ardougne Teleport: Plague City; Kourend Castle Teleport: Client of Kourend; Trollheim Teleport: Eadgar's Ruse; Watchtower Teleport: Watchtower; West Ardougne Teleport: Biohazard; Harmony Island Teleport: The Great Brain Robbery). The books: Ancient Magicks need Desert Treasure I, Lunar spells Lunar Diplomacy, the Arceuus spellbook "None", the standard one nothing. Runes. | The quests: the saved "Unlockable content" page, table "Magics" (scratch folder, `progress-research-7k2/unlockable.wiki`, 54,284 bytes, read 2026-10-12). Book and level: the `infobox_spell` bucket (fields `spellbook`, `json`), request R1. | Levels and quest states: yes (hiscores, the exporter's `quests`). The active spellbook: no (the exporter does not send it; a book is changed at its altar, so it is no requirement). Runes: not checked. |
| Teleport tablet, scroll, jewellery, diary or quest item | The item, charged. A diary reward (Ardougne cloak, Morytania legs 3, Explorer's ring, Fremennik sea boots, Desert amulet, Rada's blessing, Wilderness sword …) carries its tier in its name. | The item index (`items_*.json`, dataset `item-index`); the item's page for what it does (R2). | Found in the bank, the inventory or worn: yes; "not found" only when all three are known (`poolComplete`). Charges are in the item id for most (Games necklace(1)…(8)); an uncharged copy is a copy that cannot teleport. |
| Fairy ring | Partial completion of Fairytale II - Cure a Queen, and a Dramen or Lunar staff unless the elite Lumbridge & Draynor Diary is done; a few codes need more. | "Unlockable content", table "Transportation" (base); the page "Fairy rings" (codes, R2). | The quest's state: yes, but "partial completion" is known only for a finished quest (an IN_PROGRESS quest may be short of the point). The diary tier: yes (the exporter). The staff: as an item. |
| Spirit tree, gnome glider, charter ship, quetzal, minecart, canoe, balloon, eagle, swamp boaty, mycelium | Spirit tree: Tree Gnome Village; gnome glider: The Grand Tree; quetzal: partial Twilight's Promise; Lovakengj minecart: none; canoes: 12 Woodcutting, 57 for the Wilderness station; balloons: Enlightened Journey; eagles: Eagles' Peak; and per destination more (spirit tree to Prifddinas: Song of the Elves). | "Unlockable content", "Transportation" (28 rows); the system's own page for its destinations (R2). | Quests and levels: yes. Spirit trees the player planted, quetzal landing sites built, balloon and eagle routes unlocked one by one: no. |
| Minigame teleport | Per destination (Shades of Mort'ton: the quest Shades of Mort'ton; Tears of Guthix: the quest). A wait of 20 minutes between uses. | The page "Minigame Teleport" (R2). | The quest: yes. The wait: no (not a requirement). |
| Quest-locked and one-time unlocks | Xeric's Honour (an Ancient tablet used on Xeric's talisman), Slepe on Drakan's medallion (Slepey tablet), the teleports of the Ring of shadows (the four Desert Treasure II tablets), the Colosseum on the Ring of dueling (Hero rank), Aldarin on the Pendant of Ates (an icon). | "Unlockable content", "Transportation". | No: only the item is seen, not what was used on it. |
| Player-owned house | A portal or the portal nexus attuned to a teleport, the jewellery box, mounted items, a fairy ring or spirit tree in the garden, the house's location, the obelisk. | — | No. "Not known", with "I have this" (D12). |
| Wilderness obelisks, levers, boats of NPCs | Mostly nothing; redirecting an obelisk from the house needs the hard Wilderness Diary. | The method's page (R2). | As above. |

What the sync gives: skills (hiscores and the exporter), quests (the exporter, or Quest Helper's config), diary tiers (the exporter), the bank, the inventory and worn items (the exporter, RuneLite's bank cache), the Slayer task with its master and Konar's area. What it cannot give: anything about the player-owned house, planted spirit trees, built landing sites, items used on other items, how far a started quest has come, cooldowns, runes in sufficient number, and the active spellbook.

### 2.4 Requests of this planning session

Four requests to `oldschool.runescape.wiki`, single and serial, with the User-Agent of rule 3: two copies of one malformed `locline` query (curl's URL globbing split the braces of `Bucket.Or({…},{…})` into two requests; both were answered with the error "attempt to index global 'Bucket'" and no data), one `locline` query for the page Cockatrice (one row, see 2.1), and one page request with the wikitext of the 8 place pages of 2.2 (headings and the travel sections were printed; nothing was saved). Task 9 writes them into §20.1 of the amendment.

---

## 3. Decisions this plan makes

Reviewers: these are deliberate. Each says why.

| # | Decision | Why |
| --- | --- | --- |
| D1 | **Where a way comes from.** A route is the wiki's "Transportation" section (level 2 or 3; also a heading "Getting there", "Travel", "Transport", or one that begins with "Getting to ") of one page: the subject's own page where it has one (the strategy page of a boss; the task page; the strategy page of a Slayer category's special marked `own` in 3a D5), else the page of the place. The subject's own section is the route of its first place (or of the subject alone, when it has no place); every other place keeps its own page's section. The Boss page, the task pages and the strategy pages are read from the datasets that hold them already; the place pages come from the new dataset `travel-pages` (D18). | The user asked for "the strategy page's own Getting there / transportation list as written", personalised, with "no invented routes". A strategy page's section is written for the fight and ordered by the wiki; a place page's section is the wiki's own advice for the place. 42 of the 71 bosses have the first; 25 more have a place and need the second; every Slayer location needs the second (2.1, 2.2). |
| D2 | **What a way is.** A top-level bullet ("*" or "#") with what hangs under it: its sub-bullets ("**"), its numbered steps ("*#") and a line that is no bullet directly below it. The paragraphs before the first bullet (all paragraphs of a section without bullets) are ways too from the first one that names a method on; those before it are the section's opening words ("intro"), shown as the wiki writes them under the place's name. A picture with its caption and a table inside a section are not read (Barrows' map, Zalcano). | The shapes of 2.2. The opening paragraph says where the entrance is: that answers "where is it" in the wiki's own words. |
| D3 | **Alternatives and chains.** A way is cut into legs: at the word "then" between two parts that each name a method, and at every numbered step. In a leg, every method named is an alternative of the others; a sub-bullet's methods are alternatives of the way's first leg. A way is open when every leg that names a method has an open method; a leg that names none (running) asks nothing. | 7 of the 252 ways chain two methods (2.2). Read as alternatives, "Kharyrll Teleport to Canifis, … then the swamp boaty" would be open with the boaty alone; read as a chain, "Barrows Teleport … or a Barrows teleport tablet" would ask for both. A sub-bullet adds a way to do the same thing ("**Alternatively, a portal can be built …") or the means of reaching the way's start (Fremennik Slayer Dungeon); in both an open method is enough. |
| D4 | **Requirements come from the table only.** What a way needs is what its methods need, by the rows of `transports.json`. The wiki's words about conditions ("At 50 Agility …", "which requires 83 Magic") are shown in the way's text and are not parsed into requirements. | 10 of the 11 bullets that begin with a condition repeat what the method needs (2.2). A parse that took "which requires 83 Magic" of "Casting Barrows Teleport …, which requires 83 Magic, or using a Barrows teleport tablet" for the whole way would hide the tablet from an account that holds one. The words stay on screen, so nothing the wiki says is lost. |
| D5 | **The suggested way** is the first way in the wiki's order whose status is `met` and which names at least one method. Nothing is ranked by GearScape: no time, no distance, no count of steps. Every list keeps the wiki's order. | The user's words: "The suggested route is the first usable method in the wiki's own order, with the reason said plainly; no invented travel times." A way that names no method cannot be known to be open (D6). |
| D6 | **Four statuses, and where each stands.** `met`: every leg has an open method → the suggestion, or "Other ways". `unknown`: some requirement cannot be answered (a quest not synced, a bank not known, a house) and none is unmet → "Other ways", with "Not known: …" and, where the open part is an `unlock`, "I have this". `notChecked`: the way names no method the table knows → "Other ways", with the wiki's words and `ROUTE_NOT_CHECKED`. `unmet`: in some leg that names methods every one of them is unmet → folded under "N more ways need unlocks", each with what it misses. Unknown is never folded with the locked ways and never suggested. | "Methods the account cannot use are left out of the main list (one quiet 'N more need unlocks' line opens them with what each is missing). Methods whose requirement cannot be known from the sync … are shown as 'not known' with a one-click 'I have this'." Rule 16. |
| D7 | **The table of transport methods** (`src/shared/data/transports.json`) has one row per method the saved ways name, of six kinds: `spell`, `item`, `system` (fairy rings, spirit trees, gliders, charter ships, quetzals, minecarts, canoes, balloons, eagles, boats), `minigame` (the grouping teleport, by destination), `poh` and `other` (obelisks, levers). A row names the link targets the wiki uses for it, its requirement in the model of base §9.1, and its source; a row of kind `system` may list destinations with a requirement of their own (D11). It is kept as small as the destinations need: every row and every destination is named by at least one way of a saved section (a strategy page, a task page or a fetched place page); the validator refuses one that is not, and lists every transport-like link that no row resolves. A teleport tablet needs no row: a link to a page that ends in "(tablet)" and that the item index knows is an item method of that page. | The brief asks for the methods of the Getting there sections and the main teleports to the task locations, and nothing else; the fetched place pages are those locations' own sections. A tablet needs nothing but the item, and the item index already knows every tablet's page. |
| D8 | **Spells.** A spell needs its book (Ancient Magicks: Desert Treasure I finished; Lunar: Lunar Diplomacy finished; standard and Arceuus: nothing), its Magic level, and its own quest where it has one. Runes are not checked; an open spell says so (`ROUTE_RUNES`). The active spellbook is not needed: the method's name says the book ("Annakarl Teleport (Ancient)"). | 2.3. A spell is not out of reach for want of runes in the bank, and the app does not count runes, pouches and staves. |
| D9 | **Items.** An item method is met when a charged copy is found in the bank, the inventory or worn (`ownedCounts`, the same counts the requirement evaluator reads); a copy of one of the row's `uncharged` names alone makes it unmet with `VARIANT_UNCHARGED`; nothing found makes it unmet with `REQ_NOT_FOUND` when the pool is complete, and unknown when it is not. A diary or quest reward is checked as its item and never as its diary: "Morytania legs 3" is found or it is not. Items are resolved with `entryIds(entry, 'inventory', …)` of `src/shared/setup/required.js`. | A tier of a diary reward is in the item's name and id; an account that has done the diary and banked the legs elsewhere has nothing to teleport with. One resolver for names (rule 20). |
| D10 | **Fairy rings and partial quests.** The base row is `all` of the quest Fairytale II - Cure a Queen with the new state `partial`, and `any` of the elite Lumbridge & Draynor Diary and a Dramen or Lunar staff found. A code (`{{Fairycode\|BIP}}`) may add a requirement of its own (from the page "Fairy rings"). `partial` is a new state of a quest requirement: finished is met, not started is unmet, in progress is **unknown**. | "Partial completion" cannot be read from a quest state that only says "in progress" (2.3). The existing `started` state counts in progress as met, which is right for "Started X" and wrong here. |
| D11 | **Systems with destinations.** A spirit tree, a glider, a charter ship, a quetzal and the minigame teleport take a destination; a destination named in the same leg (a link target or a word of the leg's text, compared without case) adds the destination's requirement and its name to the method ("Spirit tree to Prifddinas"). A leg that names no destination of the row is checked against the row's base requirement alone. | The wiki writes "Use the [[spirit tree]] to the [[Tree Gnome Stronghold\|Gnome stronghold]]" and "Use the [[Gnome glider]] to ''Ta Quir Priw''". The base requirement is the one every destination has; the validator lists every leg of such a system that names no destination, for the curator to look at. |
| D12 | **What the sync cannot see** is an `unlock` requirement with an id that begins with `travel:` and the words to show (`text`). A house thing is kept per place: its id is `travel:<what>@<place key>` ("travel:poh:portal@barrows"), so "I have a portal for Barrows" says nothing of Slayer Tower. A one-time unlock is kept once (`travel:xerics-honour`). "I have this" stores `true` in `account.manual.unlocks` of the account on screen through `account.setUnlock` (5.1); "Undo" removes the key. Nothing stores `false`. | The user: "shown as 'not known' with a one-click 'I have this' that is remembered", per account. `manual.unlocks` is what `evaluateReq` reads for `unlock` since stage 2a; the prefix keeps these ids apart from the `manual:` ids of the Boss page. A removed mark is "not known" again, which is the truth; a stored `false` would claim the player said "no". |
| D13 | **The places of a boss** are the lines of its row's Location or Minigame cell on the Boss page: the first link of a line is the place's page, the line's plain text its label. A line whose parenthesis names one of the row's bosses belongs to that boss alone; the other lines to every boss of the row. A boss with neither gets `PLACE_NONE` and its strategy route alone where it has one. | 2.1. The raids have their strategy page's section (Chambers of Xeric, Theatre of Blood) and no location column; the four bosses with neither are said to have none. |
| D14 | **The places of a Slayer task.** The rows of the task page's location tables (under a heading of 2.1, first header "Location"): the first link of the location cell is the page, its plain text the label (at most 120 characters); "Amount" (or "Spawns") is kept as words; "Multicombat", "Cannonable" and "Safespottable" are `true` or `false` for `{{Yes}}` and `{{No}}` and `null` otherwise; the "Notes" cell gives an access requirement in two forms only (a quest's completion or partial completion, a skill level, D15). A task without such a table takes the places of its monster pages (their `LocLine` templates, dataset `travel-pages`), merged by place. A task with neither gets `PLACE_NONE`. | The task page's table is the wiki's own comparison of where to do the task. A monster's own list is the fallback the user asked for ("its infobox locations"): in the data it is the monster page's location list (2.1). |
| D15 | **Access to a place** from its notes: "Requires (the) (partial) completion of [[Q]]", "Only accessible/available after (the) (partial) completion of [[Q]]", "Requires (level) N [[Skill]]" and the same with `{{SCP\|Skill\|N}}`. Any other note is not read. A place whose access is unmet is folded under "N more places need unlocks" with what it misses; unknown access stays in the list with "Not known: …". | The user wants what the account cannot use left out; a place behind The Fremennik Exiles is that. The two forms are the ones the notes use for access (2.1); the rest of the notes are advice, and a wrong parse would hide a place. |
| D16 | **Grouping and the picked monster.** A row of a task table is for a monster when the table stands under a heading that names one of the task's monster pages, when a cell other than the location links one (a final "s" is ignored), or when the map template's pin titles name one; otherwise it is for the whole task. Without a picked monster the places are grouped by monster where any row is for one (the rows for the whole task under "The whole task"), else one list. With a picked monster: its rows; else the task's rows with `PLACE_TASK_WIDE`; else (no task table) its own page's places; else `PLACE_NONE` for it. | The user's Slayer paragraph: picking a monster "shows that monster's locations"; with none picked, "the task's locations grouped by monster". Saying when the list is the task's and not the monster's keeps it honest. |
| D17 | **Konar.** When the account's current task is the subject and `location` holds an area, the area decides: the place among the task's places whose page or label equals it (without case, a leading "the" and repeated spaces) is shown alone with `PLACE_ASSIGNED`; when none equals it, the area is shown as a place of its own, with the route of its page where `travel-pages` holds one. The other places are not shown. | On a Konar task kills elsewhere do not count. A list of other places would send the player where the task does not progress. |
| D18 | **The dataset `travel-pages`.** The list of its titles is a generated table, `src/shared/data/travel-pages.json`, written by `scripts/data/build-travel-pages.mjs` from the saved data: every place page of the Boss page and of the task tables, Konar's areas from her page, and the monster pages of the Slayer entries without a task table. The loader fetches those titles, 50 per request, with their text, and keeps of each page only its travel section and its `LocLine` templates, with `revid` and `timestamp`. It is fresh for 7 days. A place that the list does not hold has no route (`ROUTE_NO_PAGE`). | A loader sees no other dataset (3a D6), so it cannot read the task pages to learn the places; a generated list is how `boss-keys.json` was made. About 430 titles are about 9 requests a week; the strategy and task pages cost nothing new. Keeping sections alone keeps the cache small. |
| D19 | **Where it shows.** One card "Getting there": on the page of a boss below the card of its kill count and lists and above the setup; in the Slayer view below the task card and above the setup, following the monster picked in the row "Killing". A place is one row: its name (a button that opens its wiki page), its facts as quiet words, the suggested way with its reason, and two quiet controls: "Other ways (N)", which opens the other ways of that place (view state, per place), and the fold "N more ways need unlocks" (a fold of `fold.js`, one choice for every place, as `notFound`). The places the account cannot enter are one fold "N more places need unlocks" at the foot. The Dashboard's task strip gets one quiet line, `ROUTE_HINT`. | The simplified look (L§9): one block, what the view is opened for first, reference material behind one click. You travel before you fight, and the card is three lines when folded. |
| D20 | **One sentence per requirement.** `reqReason(req, reqCtx)` (new, `src/shared/requirements/reqReason.js`) is the part of `hardOf` in `readiness.js` that turns a requirement into `REQ_MET`, `REQ_MISSING`, `REQ_NOT_FOUND` or `REQ_UNKNOWN`; readiness and travel both call it. An open item says `KIT_ITEM` (found), an open spell `ROUTE_RUNES`, a marked unlock `ROUTE_MARKED`; an open level or quest says nothing. | Rule 20; the boss list's sentences stay word for word. A met level beside every open way would be noise. |
| D21 | **No cache per account.** The parsed places and routes of the datasets are built once per change of the datasets, on the first call that needs them (`shared.travel`); a `TravelView` is evaluated on every call. | Evaluating ten places of a dozen ways is fast (task 8 holds a budget); the Slayer view and the Dashboard ask on every account event, and a cache keyed by the account would only add a way to be stale. |
| D22 | **No map link.** A place opens its wiki page. A link into the wiki's map is deferred. | `maps.runescape.wiki` is no host of `EXTERNAL_HOSTS`, and the form of a deep link was not verified. Adding a host is a change to a security list that this work does not need. |
| D23 | **The Slayer view follows the task, not the setup choice.** Getting there in the Slayer view is about the task's monsters (and the monster picked); a boss task (tier `boss`) shows the boss's route. Choosing a boss or a special monster's setup in the row "Setup" changes nothing in the card. | The user's words are about the monster being hunted. The boss's own route is one click away on its page. |
| D24 | **The way's words.** A way's text is the plain text of its wikitext (`plainText`), with `{{Fairycode\|X}}` written as X and `{{SCP\|Skill\|N}}` as "N Skill", files, maps, footnotes and prices dropped, at most 800 characters (cut at a word, with "…"). | The user reads the wiki's way as it is written; the code of a fairy ring must survive, and `plainText` drops every template. |
| D25 | **Ready for 3b.** Every method of a way carries `missing`, the requirements of `evaluateReq` that are not met; method ids are stable. 3b's "What do I need" panels and the progress engine can then say what an unlock opens ("Fairy rings: 9 ways to bosses you are ready for"). Nothing of that is built here. | §15 and the user's progression paragraph; the data for it falls out of this work. |
| D26 | **A failure stays in its card.** When `travel.get` throws, the boss page and the Slayer view draw the rest and one notice in the card; a dataset that has not arrived is named in the card's notice (as `slayerNotice` does) and never said as "no way" or "no place". | As `setupFailed` of 3a; rule 16. |

### 3.1 Questions for the user

Each has a default that is safe without an answer; the task named builds the default and its report repeats the question.

| # | Question | Default built until answered | Task |
| --- | --- | --- | --- |
| Q1 | May task 2 send these requests to `oldschool.runescape.wiki`, once, one after another? **R1** the `infobox_spell` bucket (`bucket('infobox_spell').select('page_name','page_name_sub','spellbook','json').limit(500).run()`), one request. **R2** the text of at most 50 pages that say what the transports need (`action=query`, `prop=revisions`, `rvprop=content\|timestamp\|ids`, `rvslots=main`, `redirects=1`): Konar quo Maten, Teleportation, Unlockable content, Fairy rings, Spirit tree, Gnome glider, Charter ship, Quetzal Transport System, Minigame Teleport, Lovakengj Minecart Network, Canoe, Balloon transport system, Eagle transport system, Mycelium Transportation System, Wilderness Obelisk, Teleport to House, Portal chamber, Portal nexus, Jewellery box, Slayer ring, Games necklace, Ring of dueling, Skills necklace, Amulet of glory, Combat bracelet, Necklace of passage, Digsite pendant, Burning amulet, Xeric's talisman, Drakan's medallion, Ring of shadows, Pendant of Ates, Ardougne cloak, Morytania legs, Explorer's ring, Fremennik sea boots, Desert amulet, Karamja gloves, Kandarin headgear, Western banner, Wilderness sword, Rada's blessing, Royal seed pod, Ectophial, Enchanted lyre, Achievement diary cape, Ancient Magicks, Lunar spellbook, Arceuus spellbook, Standard spellbook — one request. **R3 … R11** the pages of `travel-pages.json` (built after R2), 50 per request, the same form: about 300 places and about 130 monster pages, so about 9 requests. About 11 requests in all, each answer written to `SAVED\getting-there\data\` as it arrives. | No request. The table's rows that only a page of R1 or R2 can confirm ship with `validated: false`, and such a method is `notChecked` in the app (never suggested, never folded as locked); the rows "Unlockable content" confirms (2.3) are validated from the copy of it that task 2 saves from the scratch folder. `travel-pages.json` is built without Konar's page. The fixtures of place and monster pages are small pages written for the tests in the shapes of 2.2, under invented titles ("Test Dungeon"). The app's own loader still fetches `travel-pages` at run time; the dry run then has no place pages and says so. | 2, 3, 8 |
| Q2 | These sentences are new (5.3): `ROUTE_SUGGESTED`, `ROUTE_NONE_OPEN`, `ROUTE_LOCKED`, `ROUTE_NOT_CHECKED`, `ROUTE_RUNES`, `ROUTE_MARKED`, `ROUTE_WIKI`, `ROUTE_NO_SECTION`, `ROUTE_NO_PAGE`, `ROUTE_HINT`, `PLACE_ASSIGNED`, `PLACE_LOCKED`, `PLACE_TASK_WIDE`, `PLACE_NONE`; and the requirement text of a partial quest, "{quest} (partial completion)". Are the wordings acceptable? | The wordings of 5.3. | 1, 5 |
| Q3 | The card stands below the boss's own card and above the setup, and in the Slayer view below the task card. The places of a task are shown open ones first (a place with a suggested way, then the others the account can enter, each band in the wiki's table order), not strictly in the table's order. Is that right? | As written (D19, 5.6). | 5, 7 |

---

## 4. File Structure

`C` = create, `M` = modify. The number is the task.

### 4.1 `src/shared` — pure logic

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/shared/travel/sections.js` | The travel section of a page (`transportSection`), its ways and legs as the wiki writes them (`parseWays`), the text of a way (`wayText`). | 1 |
| C | `src/shared/travel/places.js` | The places of a task page's location tables (`parseLocationTables`), of a monster page (`parseLocLines`), access from a note (`accessOf`), the key of a place (`placeKey`). | 1 |
| M | `src/shared/bosses/bossPage.js` | Rows gain `locations` from the Location and Minigame columns. | 1 |
| M | `src/shared/requirements/evaluate.js` | Quest state `partial`; `unlock` with `text`. | 1 |
| C | `src/shared/requirements/reqReason.js` | One requirement as its status and its sentence (D20). | 1 |
| M | `src/shared/bosses/readiness.js` | `hardOf` through `reqReason`. | 1 |
| M | `src/shared/bosses/catalogue.js` | A boss entry carries its `places` (D13). | 5 |
| C | `src/shared/data/transports.json` | The table of transport methods (5.2). | 3 |
| C | `src/shared/data/travel-pages.json` | The titles of the dataset `travel-pages` (generated, 5.2). | 2 |
| M | `src/shared/data/index.js` | `tables.transports`, `tables.travelPages`. | 2, 3 |
| M | `src/shared/data/validate.js` | `reqProblem` knows `partial` and an `unlock` with `text` (1); `validateTravelPages` (2); `validateTransports` (3). | 1, 2, 3 |
| C | `src/shared/travel/transports.js` | The table as ids (`buildTransportIndex`), a link or a code to a method (`resolveRef`), unlock ids (`unlockId`). | 3 |
| C | `src/shared/travel/route.js` | A parsed section with its methods (`resolveRoute`), held against an account (`evaluateRoute`). | 5 |
| C | `src/shared/travel/travel.js` | The places of a subject for an account, grouped, banded and with Konar (`buildTravel`), the hint (`travelHint`), the shared parse of the datasets (`buildTravelShared`). | 5 |
| M | `src/shared/setup/reasons.js` | The sentences of 5.3. | 5 |

### 4.2 `src/main`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/main/wiki/travelPages.js` | Loader of `travel-pages`. | 4 |
| M | `src/main/wiki/index.js` | `datasetDefinitions({ travelTitles })`: `DATASETS` and the definition of `travel-pages`. | 4 |
| M | `src/main/engines.js` | `shared.travel`, `travel()`, `SlayerView.travelHint`, boss places. | 6 |
| M | `src/main/ipc.js` | Channels `travelGet` and `accountSetUnlock` and their checks. | 6 |
| M | `src/preload.js` | `travel.get`, `account.setUnlock`. | 6 |
| M | `src/main/sync/accountStore.js` | `setUnlock(accountId, id, have)`. | 6 |
| M | `src/main/index.js` | The dataset definitions with the titles (4); the new calls (6). | 4, 6 |
| M | `src/main/smoke.js` | `seededRunProblems` asks for a route of a boss and of the task with a monster picked. | 9 |

### 4.3 `src/renderer`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/renderer/components/gettingThere.js` | The card: places, ways, folds, "I have this". | 7 |
| C | `src/renderer/styles/travel.css` | Its styles. | 7 |
| M | `src/renderer/views/bosses.js` | Loads and draws the card on the page of a boss; actions `travel-place`, `travel-have`. | 7 |
| M | `src/renderer/views/slayer.js` | The same for the task and the monster picked. | 7 |
| M | `src/renderer/components/taskCard.js` | `taskStrip` draws the hint. | 7 |
| M | `src/renderer/components/fold.js` | `FOLDS` gains `routeLocked`, `placesLocked`. | 7 |
| M | `src/renderer/datasetLabels.js` | The label of `travel-pages`. | 4 |
| M | `src/renderer/styles/theme.css`, `src/renderer/styles/motion.css` | The place row among the raised surfaces; the opened place row under the acted mark. | 7 |

### 4.4 `scripts`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `scripts/fixtures/cut-travel-fixtures.mjs` | Cuts `test/fixtures/travel/` from the saved data. | 1, 2 |
| C | `scripts/data/fetch-getting-there.mjs` | The requests of Q1. Sends nothing without `--yes`. | 2 |
| C | `scripts/data/build-travel-pages.mjs` | Writes `src/shared/data/travel-pages.json`. | 2 |
| M | `scripts/data/saved.mjs` | The files of `SAVED\getting-there`. | 2 |
| C | `scripts/data/validate-transports.mjs` | The table against the saved pages; coverage. | 3 |
| M | `scripts/data/seed-cache.mjs` | Answers the requests of `travel-pages` from the saved data. | 4 |
| C | `scripts/dry-run-travel.mjs` | The route pass and its own check. | 8 |
| M | `scripts/dry-run.mjs` | The size of `travel-pages` (4); the route pass (8). | 4, 8 |
| M | `scripts/smoke-profile.mjs` | The profile holds travel pages for the seeded task and boss. | 9 |

### 4.5 `test`

| | File | Covers | Task |
| --- | --- | --- | --- |
| C | `test/fixtures/travel/*`, `test/shared/travel/data.js` | Strategy sections, task pages, monster and place pages, spells, sources, README; their loaders. | 1, 2 |
| C | `test/shared/travel/sections.test.js`, `places.test.js`, `fixtures.test.js`, `transports.test.js`, `route.test.js`, `travel.test.js`, `test/shared/requirements/reqReason.test.js`, `test/shared/data/transports.test.js` | One file per new shared module. | 1, 3, 5 |
| C | `test/main/wiki/travelPages.test.js` | The loader with the fake wiki. | 4 |
| C | `test/renderer/components/gettingThere.test.js` | The card. | 7 |
| C | `test/scripts/fetchGettingThere.test.js`, `buildTravelPages.test.js`, `validateTransports.test.js`, `dryRunTravel.test.js` | The scripts. | 2, 3, 8 |
| M | Existing tests of every modified file, `test/renderer/views/samples.js`, `test/preload.test.js`, `test/main/ipc.test.js`, `test/main/engines.test.js`, `test/main/wiki/index.test.js`, `test/scripts/smokeProfile.test.js`, `test/main/smoke.test.js`, `test/shared/bosses/bossPage.test.js`, `test/shared/requirements/evaluate.test.js` | Updated contracts. | all |

---

## 5. Interface Contract

Only what is new or changed. Types are plain JSON unless a line says `Map`.

### 5.1 Account, IPC, preload

```js
// manual.unlocks  { [id]: boolean }   read by evaluateReq's 'unlock' since stage 2a (§17.3).
//   Getting there writes ids of the form
//     UNLOCK_ID = 'travel:' + what [+ '@' + placeKey]
//   lower-case letters, digits, space and : ' ( ) , . & - only, one '@' at most, at most 200 characters.
//   It writes true, or removes the key. Nothing of this work stores false.
// accountStore.setUnlock(accountId, id, have)        have: true | null
//   → the account after the change; null for an account it does not hold. Merges one key; null deletes it.
//   Refuses (throws a TypeError) an id that is no UNLOCK_ID, and a 501st key.
// IPC  'gs:account:setUnlock'  { accountId, id, have }  → manual.unlocks of the account after the change,
//   or null and no change when accountId is not the active account. Checks: a plain object, an account id,
//   an UNLOCK_ID, have true or null.
// IPC  'gs:travel:get'  { activityId, options }  → TravelView | null (no active account)
//   activityId: /^boss:[a-z0-9-]{1,80}$/ or /^slayer:[a-z0-9 ]{1,80}$/; 'slayer:unknown' and 'monster:…' are refused.
//   options: a plain object; options.monster a string of at most 200 characters or absent.
// preload  window.gearscape.travel.get(activityId, options?)
//          window.gearscape.account.setUnlock(id, have, accountId)
// SlayerView (3a 5.8) gains  travelHint: Reason | null   (ROUTE_HINT of the task's first place with a suggestion)
```

### 5.2 Curated tables

```js
// transports.json
// { generatedAt,
//   fairyCodes: [{ code: 'BIP', req: Req|null, source }],          extra requirement of a code (D10); a code not listed has none
//   methods: [Method] }
// Method {
//   id: string,             '<kind>:<lower-case name>', unique: 'spell:barrows teleport', 'item:games necklace',
//                           'system:fairy ring', 'system:spirit tree', 'minigame:minigame teleport', 'poh:portal', 'other:wilderness obelisk'
//   kind: 'spell'|'item'|'system'|'minigame'|'poh'|'other',
//   name: string,           as the card shows it ("Barrows Teleport", "Games necklace", "Fairy ring")
//   links: [string],        the link targets the wiki names it by, as the pages write them; compared with the first
//                           letter in any case, '_' as a space, the '#' part dropped. No two rows share one.
//   spellbook: 'Standard'|'Ancient'|'Lunar'|'Arceuus'|null,   a spell's book (D8), else null
//   req: Req,               what it needs, base §9.1 with the forms below; { t: 'all', of: [] } for nothing.
//                           An item leaf is written { t: 'item', entries: [Entry], names: [string] } and is given its
//                           ids by buildTransportIndex. Entry is the inventory entry of slayer-required-items.json:
//                           { item, except? }.
//   uncharged: [Entry]|null,   found copies that cannot teleport yet (D9)
//   destinations: [{ name, words: [string], req: Req|null, source }]|null,   D11; kind 'system' and 'minigame' only
//   perPlace: boolean,      its unlock leaves are kept per place (D12)
//   validated: boolean, evidence: { page, says } | null,   says: the words of the page that back the row
//   source: string }        the URL of the page the row was read from
// New requirement forms (base §9.1, evaluate.js):
//   { t: 'quest', quest, state: 'partial' }   FINISHED met, IN_PROGRESS unknown, NOT_STARTED unmet; text "{quest} (partial completion)"
//   { t: 'unlock', id, text }                  text: the words a sentence names it by (describeReq); id as before
//
// travel-pages.json   (generated by scripts/data/build-travel-pages.mjs; never edited by hand)
// { generatedAt, places: [title], monsterPages: [title], konarAreas: [title] }
//   places: every first link of a Boss page Location or Minigame line and of a task table's location cell, and Konar's
//   areas; monsterPages: the monster pages of the Slayer entries that have no task table; each list sorted, without repeats.
```

### 5.3 Reasons

New codes of `CATALOGUE` (amendment new §9.9 "Getting there"). Parameters in `{}` are escaped by the renderer.

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `ROUTE_SUGGESTED` | before | RULE | info | `before` 0: "The wiki lists this way first, and your account can use it." 1: "The first way on the wiki's list that your account can use. The way listed before it is not known to be open to your account." 2 or more: "The first way on the wiki's list that your account can use. The {before} ways listed before it are not known to be open to your account." |
| `ROUTE_NONE_OPEN` | — | ACCOUNT | warn | "No way the wiki lists is known to be open to your account." |
| `ROUTE_LOCKED` | n | ACCOUNT | info | 1: "1 more way needs an unlock." 2 or more: "{n} more ways need unlocks." The label of the fold `routeLocked`. |
| `ROUTE_NOT_CHECKED` | — | RULE | info | "GearScape does not know what this way uses, so it is not checked." |
| `ROUTE_RUNES` | — | RULE | info | "Runes are not checked." |
| `ROUTE_MARKED` | text | ACCOUNT | info | "{text}: you said you have this." |
| `ROUTE_WIKI` | text | WIKI | info | "{text}" — a way, or the section's opening words, as the wiki writes them (D24). |
| `ROUTE_NO_SECTION` | page | WIKI | info | "The wiki page {page} says nothing about getting there." |
| `ROUTE_NO_PAGE` | place | RULE | info | "GearScape reads no wiki page about getting to {place}." |
| `ROUTE_HINT` | way, place | ACCOUNT | info | "Suggested way to {place}: {way}." |
| `PLACE_ASSIGNED` | area, master? | ACCOUNT | info | "{master} assigned this task to {area}. Kills elsewhere do not count." Without a master: "This task was assigned to {area}. Kills elsewhere do not count." |
| `PLACE_LOCKED` | n | ACCOUNT | info | 1: "1 more place needs an unlock." 2 or more: "{n} more places need unlocks." The label of the fold `placesLocked`. |
| `PLACE_TASK_WIDE` | monster | WIKI | info | "The wiki lists these places for the whole task, not for {monster} alone." |
| `PLACE_NONE` | subject | WIKI | info | "The wiki pages GearScape reads name no place for {subject}." |

Reused as they stand: `REQ_MISSING`, `REQ_NOT_FOUND`, `REQ_UNKNOWN` (through `reqReason`), `KIT_ITEM` with `found: true` ("{item}: found in your synced bank."), `VARIANT_UNCHARGED`.

### 5.4 Parsed wikitext (task 1)

```js
// transportSection(wikitext) → { heading: string, body: string } | null
//   The first heading of level 2 or 3 whose plain text is one of TRAVEL_HEADINGS (without case) or begins with
//   'Getting to '; body runs to the next heading of the same or a higher level. On stripInert(wikitext).
// parseWays(body) → { lead: [ParsedWay], ways: [ParsedWay] }
//   lead: the paragraphs before the first bullet, and every paragraph of a section without bullets, each read as a way;
//   ways: the bullets with their sub-bullets and steps. resolveRoute (5.5) makes the intro and the final list of the two.
// ParsedWay { index: int,               place in the wiki's order, from 0 (lead and ways each counted on their own)
//             heading: string|null,     the plain text of a level-3 or 4 heading inside the section above it
//             text: string,             wayText of the whole way (D24)
//             legs: [{ refs: [Ref], words: string }] }   D3; words: the leg's plain text, lower case, for destinations
// Ref { kind: 'link', target, label } | { kind: 'code', code }   code: the fairy ring code in capitals
//   Links to File:, Image:, Category: and other namespaces are not refs.
// wayText(wikitext) → string
//
// parseLocationTables(wikitext, { monsterPages: [title] }) → [PlaceRow], in page order
// PlaceRow { page: string|null, label: string, heading: string|null, monsters: [title]|null,
//            facts: { amount: string|null, multicombat: boolean|null, cannon: boolean|null, safespot: boolean|null },
//            access: Req|null }                         D14, D15, D16
// parseLocLines(wikitext) → [{ page: string|null, label: string, levels: string|null, members: boolean|null }]
// accessOf(cellWikitext) → Req|null
// placeKey({ page, label }) → string       the page in lower case; 'label:' and the label in lower case without a page
//
// parseBossPage() rows (2a) gain  locations: [{ page: string|null, label: string, for: [string]|null }]
//   from the column headed "Location" or "Minigame"; [] in a table with neither. for: the names of the row's bosses the
//   line's parenthesis names, null for a line of every boss of the row.
//
// reqReason(req, reqCtx) → { status: 'met'|'unmet'|'unknown', have, missing: [Req], reason: Reason }
//   REQ_MET / REQ_NOT_FOUND (an item or coins, isLookedFor) / REQ_MISSING (with have) / REQ_UNKNOWN, as hardOf did.
```

### 5.5 The travel model (tasks 3 and 5)

```js
// buildTransportIndex(table, { index }) → TransportIndex { methods: Map<id, ResolvedMethod>, byLink: Map<key, id>,
//   fairyCodes: Map<code, Req|null>, problems: [string] }      index: the wiki item index
// ResolvedMethod: Method with every item leaf as { t: 'item', anyOf: [itemId], names } and uncharged as [itemId].
//   An entry that resolves to nothing is named in problems; a leaf left without ids makes the row unusable and is named.
// resolveRef(tindex, ref, { words }) → MethodRef | null
//   MethodRef { id, name, kind, req: Req, code: string|null, dest: string|null, runes: boolean, uncharged: [itemId] }
//   A code ref → the fairy ring row with that code's extra requirement. A link to '<…> (tablet)' that the item index knows
//   → a made item method 'item:<lower-case target>'. A system row with destinations: the first destination named by a
//   link target of the leg or by one of its words adds its req and its name (D11). A row with validated: false resolves
//   to nothing (Q1's default), so a way that names only such rows is notChecked.
// unlockId(leaf, method, placeKey) → string     leaf.id, with '@' + placeKey for a perPlace method
// Place: { key, page, label } and the fields of where it was read: a Boss page line (for), a PlaceRow (heading, monsters,
//   facts, access) or a LocLine (levels, members; monsters: the monster pages that list it).
//
// resolveRoute(parsed, tindex, source) → Route
// Route { source: { page, section, checkedAt: ms|null } | null, intro: string|null,
//         ways: [{ index, heading, text, legs: [{ methods: [MethodRef] }] }] }
// evaluateRoute(route, reqCtx, { placeKey }) → RouteView (5.6)
//   reqCtx: reqContext() of setup/context.js (account, owned counts, pool complete).
//
// buildTravelShared({ bossPage, catalogue, slayer, gearTables, slayerTasks, travelPages, tables, index })
//   → TravelShared { tindex, routesByPage: Map<title, Route>, bossPlaces: Map<bossKey, [Place]>,
//                    taskPlaces: Map<category, [PlaceRow]>, monsterPlaces: Map<title, [Place]>,
//                    ownRoute: Map<activityId, Route>, missing: [datasetName] }
// buildTravel(shared, { subject, monster, account, reqCtx, task }) → TravelView (5.6)
//   subject: { kind: 'boss', key } | { kind: 'task', category }; task: TaskFacts of 3a (for Konar), or null
// travelHint(view) → Reason | null
```

### 5.6 TravelView (what `travel.get` answers)

```js
// TravelView {
//   accountId, subject: { kind: 'boss'|'task', id: activityId, name: string, monster: title|null },
//   notes: [Reason],                 PLACE_ASSIGNED, PLACE_TASK_WIDE, PLACE_NONE, in that order
//   groups: [{ monster: title|null, label: string|null, places: [PlaceView] }],
//                                    D16; one group with monster null where nothing is grouped. Inside a group the
//                                    places stand in bands (Q3): with a suggestion, then the other enterable ones, each
//                                    band in the wiki's order.
//   lockedPlaces: [PlaceView],       access unmet (D15), wiki order; drawn under the fold placesLocked
//   lockedReason: Reason|null,       PLACE_LOCKED
//   missing: [datasetName] }         datasets that have not arrived (D26)
// PlaceView { key, page: string|null, label: string, wikiUrl: string|null,
//             facts: { amount, multicombat, cannon, safespot },
//             access: [Reason],      lines of an access that is unmet or not known
//             route: RouteView|null } null while travel-pages has not arrived
// RouteView { source: { page, section, checkedAt } | null,
//             intro: Reason|null,             ROUTE_WIKI
//             suggested: WayView|null, suggestReason: Reason|null,   ROUTE_SUGGESTED, or ROUTE_NONE_OPEN without a suggestion
//             others: [WayView],              met (not suggested), unknown, notChecked, wiki order
//             locked: [WayView], lockedReason: Reason|null,          unmet; ROUTE_LOCKED
//             empty: Reason|null }            ROUTE_NO_SECTION or ROUTE_NO_PAGE; then all lists are empty
// WayView { index, heading: string|null, status: 'met'|'unmet'|'unknown'|'notChecked', text: Reason (ROUTE_WIKI),
//           reasons: [Reason],               ROUTE_NOT_CHECKED for notChecked
//           legs: [{ methods: [MethodView] }] }
// MethodView { id, name, kind, status: 'met'|'unmet'|'unknown', lines: [Reason], missing: [Req],
//              unlocks: [{ id, text, have: boolean|null }] }   the unlock leaves an "I have this" can answer
```

### 5.7 Engines (task 6)

```js
// engines.travel(accountId, { activityId, monster = null }) → TravelView | null
//   null for an account that is not held. A boss activity: its places and routes. A Slayer activity: its places,
//   with the account's task applied (Konar) only when that task is this category. A monster that is no monster page of
//   the task is ignored. Throws only on a fault of the code; the IPC handler logs and rethrows, as setup.get does.
// engines.slayer(accountId) → SlayerView with travelHint (5.1)
// shared.travel is built by buildTravelShared on the first call that needs it after the datasets changed (D21).
```

### 5.8 Renderer (task 7)

```js
// gettingThere(view: TravelView|null, state, { failed: boolean }) → markup ('' for no view and no failure)
//   state: { open: { [placeKey]: true }, folds: openFolds(...) , now }
// Actions of the Bosses view and the Slayer view (both):
//   'travel-place'  dataset.place (index of the place among the drawn ones) → toggles state.travelOpen[placeKey]
//   'travel-have'   dataset.unlock (an id of a MethodView.unlocks of the view on screen), dataset.have ('yes' | 'undo')
//                   → api.account.setUnlock(id, true | null, view.accountId), then reload
//   'fold'          (global) with name 'routeLocked' or 'placesLocked'
// Ids: 'travel-place-<i>', 'travel-have-<i>-<j>', 'fold-routeLocked-<i>', 'fold-placesLocked', so the focus is found again.
// taskStrip(view, now) draws view.travelHint quietly after the facts (.task-strip-hint).
```

---

## 6. Review Focus

The failure modes a user of this work would meet. Each is pinned to the task that must test it.

| # | Failure | Task | Test that must exist |
| --- | --- | --- | --- |
| R1 | A way the account cannot use is suggested: a spell without its book's quest or level, a fairy ring without the staff and the diary, a tablet that is not in the bank, a spirit tree to Prifddinas without Song of the Elves. | 3, 5, 8 | `route: an Ancient spell without Desert Treasure I is unmet and never suggested`; `route: a fairy ring needs the staff unless the elite Lumbridge & Draynor Diary is done`; `transports: a spirit tree to Prifddinas asks for Song of the Elves`; the dry run prints "travel suggested ways not open: 0" |
| R2 | A way is suggested on a guess: a house portal, a quest that is not synced, a bank that is not known, a quest in progress for a partial completion. | 1, 5 | `evaluate: a partial quest in progress is unknown`; `route: an unknown way is never suggested and never folded as locked`; `route: with the bank not known an item way is unknown, not "not found"` |
| R3 | Unknown turned into no: an account without the exporter sees every quest way as "needs unlocks". | 5 | `route: without a quests section a spell with a quest is unknown and stays in Other ways` |
| R4 | The order is GearScape's: a way the wiki lists later is suggested while an earlier one is open, or a time or distance appears. | 5, 7 | `route: the suggestion is the first open way in the wiki's order`; `route: every list keeps the wiki's order`; `gettingThere: no figure but the counts of the folds` |
| R5 | The wiki's words are lost: the fairy ring code disappears, a link shows its target and not its label, a footnote or a map template shows as text. | 1 | `wayText: a fairy ring code survives`; `wayText: a link reads as its label, files, maps, footnotes and prices are dropped`; `wayText: caps at 800 characters at a word` |
| R6 | A chain read as alternatives, or alternatives read as a chain. | 1, 5 | `parseWays: "then" between two methods cuts a leg`; `parseWays: numbered steps are legs`; `parseWays: a sub-bullet adds alternatives to the first leg`; `route: Kharyrll Teleport then the swamp boaty needs both` |
| R7 | A place the account cannot enter is shown as open. | 1, 5 | `accessOf: reads the completion of a quest and a skill level, and nothing else`; `travel: Jormungand's Prison without The Fremennik Exiles is folded with what it misses` |
| R8 | Konar's area is ignored, or the other places stay on screen. | 5, 6 | `travel: a Konar task shows its area alone with PLACE_ASSIGNED`; `travel: an area no row names is a place of its own`; `engines: Konar's area counts only on that task` |
| R9 | A picked monster shows another monster's places, or the task's places without saying so. | 1, 5 | `parseLocationTables: rows under a monster's heading are that monster's`; `travel: a picked monster without rows of its own shows the task's places with PLACE_TASK_WIDE`; `travel: a task without a table shows the monster pages' places` |
| R10 | "I have this" reaches another account, takes an id the page made up, stores false, or grows without bound. | 6, 7 | `ipc: account:setUnlock refuses another account, an id that is no UNLOCK_ID and a have that is not true or null`; `accountStore: setUnlock merges one key, null removes it, a 501st key is refused`; `gettingThere: I have this sends an id of the view on screen and its account` |
| R11 | A sentence says "you own", or a sentence is composed outside the catalogue. | 5, 7 | `reasons: the new sentences read as 5.3`; the existing `shell` check for "you own"; `gettingThere: every sentence is a reason line` |
| R12 | Data that has not arrived is said as "no way" or "no place". | 5, 6, 7 | `travel: without travel-pages a place has no route and the view names the dataset`; `gettingThere: a missing dataset is a notice, not ROUTE_NO_PAGE` |
| R13 | A wiki text or an area name reaches the page unescaped, or is of any length. | 1, 5, 7 | `gettingThere: hostile names and texts are escaped`; `places: a label is at most 120 characters`; `travel: an area is tidied like a task name` |
| R14 | The page of a boss or the Slayer view breaks when Getting there fails. | 7 | `bosses view: a travel call that throws leaves the setup and shows the notice`; the same for the Slayer view |
| R15 | Uncharged jewellery counts as a way to teleport. | 3, 5 | `route: an uncharged glory alone is unmet with VARIANT_UNCHARGED` |
| R16 | The table drifts from the wiki: a row no saved way names, a link no row resolves without anyone noticing, a requirement its page does not back. | 3 | `validate-transports: a row no way names is a problem`; `… a destination no way names is a problem`; `… lists the transport-like links no row resolves`; `… a spell's level and book differ from the bucket` |
| R17 | A place or a boss with a location in the data shows none. | 5, 8 | `travel: every Boss page line of a boss is a place`; the dry run prints "travel subjects without a place the data has: 0" |
| R18 | A test, a smoke run, the dry run or a dev script talks to the wiki unasked. | 2, 8, 9 | `fetch-getting-there: sends nothing without --yes`; the seeded smoke pass reports zero outbound requests; the dry run prints "requests attempted: 0" |
| R19 | The view animates on a reload after "I have this" or a fold, or loses the keyboard focus. | 7 | `gettingThere: every control has an id`; `motion: the place row opens under the acted mark only`; the existing motion tests |
| R20 | The boss list's sentences change because `hardOf` moved. | 1 | the existing `readiness` tests, unchanged; `reqReason: gives what hardOf gave` |

---

## 7. Tasks

Nine tasks, in an order where each needs only earlier ones. The cuts follow the rule of the 2a and 3a plans: one sitting, at most about eight source files, no mix of data curation and logic. The readers come first because the list of travel pages (task 2) is built with them; the data of Q1 (task 2) comes before the table (task 3) because the table is checked against it; the route dry run (task 8) is a task of its own before the verification, as 3a D36 did.

Every task ends with the same checks, not repeated below:

```
npx vitest run      → every test file passes; the count only rises
npm run smoke       → SMOKE OK
git diff --check    → clean
git status --short  → clean after the commit
```

`npm run package` with the packaged `GearScape.exe --smoke` is run in tasks 4, 6, 7 and 9, where the bundle changes. From task 6 on, the four dry runs (`node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge`) are part of the checks; from task 8 on they hold the route pass.

In the test lists **early**, **mid**, **late** and **edge** are the four banks of `test/fixtures/setup/banks.json`. "A page" is the fixture page of that title.

---

### Task 1 — Reading the wiki's ways and places

**Files**
- Create: `src/shared/travel/sections.js`, `src/shared/travel/places.js`, `src/shared/requirements/reqReason.js`, `scripts/fixtures/cut-travel-fixtures.mjs`, `test/fixtures/travel/*`, `test/shared/travel/data.js`
- Modify: `src/shared/bosses/bossPage.js`, `src/shared/requirements/evaluate.js`, `src/shared/bosses/readiness.js`, `src/shared/data/validate.js` (`reqProblem`: `partial`, `unlock.text`)
- Test: `test/shared/travel/sections.test.js`, `test/shared/travel/places.test.js`, `test/shared/travel/fixtures.test.js`, `test/shared/requirements/reqReason.test.js`, `test/shared/requirements/evaluate.test.js`, `test/shared/bosses/bossPage.test.js`, `test/shared/bosses/readiness.test.js`, `test/shared/data/curated.test.js`

**Interfaces**
- Consumes: `wikiTables` (bosses/wikiTable.js), `topLevel`, `findTemplates`, `plainText`, `stripInert`, `headingPathAt` (setup/wikitext.js), `evaluateReq`, `describeReq`.
- Produces: 5.4.

**Behaviour**
1. **The fixtures.** `cut-travel-fixtures.mjs --saved <dir> [--out <dir>]` writes `test/fixtures/travel/` deterministically (a second run changes no byte): `strategy-pages.json`, a MediaWiki answer in the fetched shape with these pages whole: Barrows/Strategies (14 bullets, "**"), King Black Dragon/Strategies (numbered steps), Callisto/Strategies, Corporeal Beast/Strategies (prose), Abyssal Sire/Strategies (prose with a code), Cerberus/Strategies (prose, no method in the first paragraph), Chaos Elemental/Strategies, Demonic gorilla/Strategies, Kalphite Queen/Strategies, Zalcano/Strategies (a table and a `LocLine`), Slayer task/Drakes, Slayer task/Dark beast (`LocLine`s); `task-pages.json`, the same shape, with Slayer task/Hellhounds (rows without a link, notes with "Requires 76 [[Sailing]]"), Slayer task/Basilisks (access by quest, pin titles), Slayer task/Elves (`rowspan`), Slayer task/Lizardmen (headings per monster), Slayer task/Kalphites; and `README.md` (what each file is, from which saved file, that nothing in it is account data). The task pages of `test/fixtures/slayer/task-pages.json`, the six golden pages with a section and `test/fixtures/setup/boss.wiki.txt` are used as they are. `test/shared/travel/data.js` loads them as `{ title, revid, timestamp, content }`, frozen.
2. **`transportSection` and `parseWays`** as 5.4 and D1 to D3, D24. First every `[[File:…]]` and `[[Image:…]]` is taken out whole, also one whose caption runs over several lines and holds bullets of its own (Barrows writes four bullets into the caption of its map), and every table (`{|` … `|}`). Then: a way is a line that begins with `*` or `#`; a line that begins with `**` (and not `*#`) is a sub-bullet of the way above; `*#` and `##` lines are steps of the way above, each a leg; a line that is no bullet and follows a bullet without a blank line between belongs to the way above (Barrows' "'''Note:''' …"). The paragraphs before the first bullet, and every paragraph of a section without bullets, are the section's `lead`, each read as a way; which of them is the intro is decided in task 5 with the table (`resolveRoute`, 5.5), since only the table knows whether a paragraph names a method. A leg is cut at the word "then" (whole word, any case) where the parts on both sides hold a ref; refs keep the link's label for the text and its target for resolution.
3. **`wayText`** as D24: `{{Fairycode|X}}` → X in capitals, `{{SCP|Skill|N…}}` → "N Skill", every other template, `[[File:…]]`, `<ref>…</ref>` and `<gallery>…</gallery>` dropped; then `plainText`; at most 800 characters, cut at the last space before the limit, with "…".
4. **The Boss page.** `parseBossPage` rows gain `locations` (5.4, D13): the column whose header's plain text is "Location" or "Minigame"; the cell is cut at `<br>` into lines; a line's page is its first link that is no file, its label `plainText` without footnotes and the `{{SCP|…}}` icon; `for` lists the row's names (as `names` holds them) that the line's text names in parentheses. No other field changes; tests that compare whole rows are brought in line.
5. **Task tables** (`parseLocationTables`, D14 to D16): a table counts when its heading path ends in a heading of 2.1 or its first header is "Location". Columns are found by header ("Location", "Amount" or "Spawns", "Multicombat", "Cannonable", "Safespottable", "Notes"), so a missing column is `null`. A row without a link in its location cell keeps `page: null` and its label. `monsters`: as D16, the names compared with the task's monster pages after lower-casing and dropping a final "s" of both. The label is at most 120 characters.
6. **`parseLocLines`**: every `{{LocLine …}}` of the page (named parameters `name`, `location`, `levels`, `members`); `location` is read like a location cell.
7. **`accessOf`** (D15): the note's lines (cut at `<br>` and at list items); a line of the first form gives `{ t: 'quest', quest, state: 'completed' | 'partial' }`, of the second a skill requirement; several lines → `all`; none → `null`. "Only available after starting [[X]] and until …" is not read.
8. **The requirement forms** of 5.2 in `evaluate.js` and `reqProblem`; `describeReq` of an `unlock` with `text` is that text.
9. **`reqReason`** is `hardOf`'s mapping, moved; `readiness.js` calls it. The boss list says the same sentences as before.

**Tests to write first**
- `travel fixtures: the pages are whole and hold no account data` — every page of the two answers has text; no JSON key `rsn`, `accountHash`, `bank` or `inventory` at any depth; the folder stays under 400 kB (measured after the cut, the figure in the README).
- `transportSection: finds "Transportation" on every strategy page of the fixtures and nothing on K'ril Tsutsaroth's` (a golden page without one); `… stops at the next heading of its level`; `… reads "Getting to Ynysdail" and a level-3 "Travel to Sophanem"` (small strings).
- `parseWays: Barrows' ways are its nine bullets in order, and the bullets of its map's caption are none`; `… a sub-bullet joins the way above, and so does a line that is no bullet`; `… King Black Dragon's numbered steps are legs of one way`; `… "then" between two methods cuts a leg, "then run north" does not`; `… the paragraphs before the first bullet are the lead, and every paragraph of a section without bullets`; `… ways keep the wiki's order and index`; `… a link to a file or a category is no ref`; `… a code ref is in capitals`; `… a table in the section is not read` (Zalcano).
- `wayText: a fairy ring code survives`; `wayText: a link reads as its label, files, maps, footnotes and prices are dropped`; `wayText: caps at 800 characters at a word`.
- `parseBossPage: Barrows is the place of the six brothers`; `… "Varrock Sewers (Optionally instanced)" is the label, Varrock Sewers the page`; `… Skeletal Tomb is Calvar'ion's and Vet'ion's Rest Vet'ion's`; `… a minigame boss takes its Minigame cell`; `… a raid has no location`; `… every other field is as before`.
- `parseLocationTables: Hellhounds has 11 rows, and "Wilderness (Level 49-55), near the Resource Area" is the label of the page Resource Area`; `… a location cell without a link keeps its label and has no page` (a small string); `… the Basilisks' prison rows need The Fremennik Exiles`; `… rows under a monster's heading are that monster's` (Lizardmen); `… a row whose amount links a monster page is that monster's`; `… Yes and No are true and false, anything else null`; `… a label is at most 120 characters`.
- `parseLocLines: Dark beasts are in Iorwerth Dungeon and the Mourner Tunnels`; `… Zalcano's label is "Volcanic caverns beneath Prifddinas" with the page Prifddinas`.
- `accessOf: reads the completion of a quest and a skill level, and nothing else`; `… partial completion is the state partial`; `… two lines are both asked for`.
- `evaluate: a partial quest is met when finished, unmet when not started, unknown in progress and unknown when not known`; `… an unlock with text is named by its text`.
- `reqReason: gives what hardOf gave` — for each kind of requirement and each status, the same reason as the readiness test fixtures expect.
- `validate: a partial quest and an unlock with text are well formed`.

**Acceptance**
```
node scripts/fixtures/cut-travel-fixtures.mjs --saved E:\Koding\gearscape-saved-2a   → a second run leaves `git status` unchanged
node scripts/data/check-parsers.mjs --saved E:\Koding\gearscape-saved-2a             → OK
```
The report gives the counts `parseWays` and `parseLocationTables` find over the whole saved data (sections, ways, legs, refs; tables, rows, rows with a page, rows with access, rows for a monster), beside the figures of section 2.

**Commit.** `feat: read the wiki's ways of getting there and the places of a boss, a Slayer task and a monster`

---

### Task 2 — The wiki data of Getting there

Asks Q1 first. Without a yes in the chat, it builds the default of Q1 and says so.

**Files**
- Outside the repository: `SAVED\getting-there\data\`, `SAVED\getting-there\scripts\`
- Create: `scripts/data/fetch-getting-there.mjs`, `scripts/data/build-travel-pages.mjs`, `src/shared/data/travel-pages.json`
- Modify: `scripts/data/saved.mjs`, `scripts/fixtures/cut-travel-fixtures.mjs`, `src/shared/data/index.js`, `src/shared/data/validate.js` (`validateTravelPages`), `test/fixtures/travel/*`, `test/fixtures/travel/README.md`
- Test: `test/scripts/fetchGettingThere.test.js`, `test/scripts/buildTravelPages.test.js`, `test/shared/travel/fixtures.test.js`, `test/shared/data/curated.test.js`

**Interfaces**
- Consumes: task 1's readers; `createSlayerCatalogue` (3a) for which entries have a task table.
- Produces: `loadSaved()` fields `unlockable` (text), `bucketDefs` (the saved schemas), and, each `null` until saved, `spellRows`, `sourcePages` (`Map<title, page>`, a page also under every title the wiki normalised or redirected to it, as `itemPages` of 3a), `travelPages` (the same shape); `tables.travelPages`.

**Behaviour**
1. **Copies.** Copy into `SAVED\getting-there\data\` the scratch files `progress-research-7k2\unlockable.wiki` (54,284 bytes) and `wiki-research-7f3a\bucket_defs.json` (16,909 bytes), and into `SAVED\getting-there\scripts\` the measurement scripts of section 2 (`…\scratchpad\getting-there\*.mjs`). Check every size. If the scratch folder or a file is gone, stop and report which; do not fetch it again.
2. **`fetch-getting-there.mjs --saved <dir> --step sources|pages [--yes]`.** Without `--yes` it prints the requests it would send (URL, number of titles) and sends nothing. `--step sources` sends R1 and R2 of Q1 and writes `spells_0.json` and `sources_0.json`; `--step pages` reads `src/shared/data/travel-pages.json` and sends R3 onwards, 50 titles per request in the order of the list (places, then monster pages), writing `pages_0.json`, `pages_1.json`, …. Requests are serial; an answer with an `error` field or an HTTP error stops the run without a retry and with the file of that answer not written; a file that exists is not asked for again. The User-Agent is the one of rule 3; curl is not used (no URL globbing): the script uses Node's `fetch` with the URL built by `pagesUrl` and `bucketUrl` of `src/main/wiki/api.js`.
3. **`build-travel-pages.mjs --saved <dir>`** writes `src/shared/data/travel-pages.json` (5.2) from: the Boss page (`locations` of every row), every task page (saved task pages and the task pages among the gear-table pages, `parseLocationTables`), Konar's page when `sourcePages` holds it (the links of the column of her locations; its report says how many it found, and none when the page is not saved), and the monster pages of every Slayer entry whose task page has no location table (the catalogue of 3a over the saved monster rows). Sorted, without repeats, `generatedAt` the day of the run. It prints the counts. A second run on the same data changes no byte but `generatedAt`; with `--check` it compares and exits 1 on a difference without writing.
4. **`validateTravelPages(list)`**: three lists of unique non-empty titles, at most 600 in all; the curated test runs it.
5. **Fixtures.** Once the pages are saved, the cutter adds to `test/fixtures/travel/`: `place-pages.json` (a MediaWiki answer of these places: Taverley Dungeon, Fremennik Slayer Dungeon, Slayer Tower, Catacombs of Kourend, Kalphite Lair, Karuulm Slayer Dungeon, God Wars Dungeon, Stronghold Slayer Cave, Jormungand's Prison, Waterbirth Island Dungeon, Ungael, and every place of the Blue dragons task of `test/fixtures/slayer/task-pages.json`), `monster-pages.json` (Cockatrice and the other monster pages of its category, Rockslug, Killerwatt), `spells.json` (the bucket rows of the spells the strategy fixtures name), `sources.json` (Unlockable content, Fairy rings, Spirit tree, Gnome glider, Minigame Teleport, Konar quo Maten). Without Q1: the same files with pages written for the tests under invented titles ("Test Dungeon", "Test Cave", "Testmonster"), in the shapes of 2.2, and the README says so.

**Tests to write first**
- `fetch-getting-there: sends nothing without --yes, and prints the requests`; `… sends R1 and R2 for --step sources, in that order, one at a time`; `… asks for 50 titles per request in the list's order for --step pages`; `… stops at an answer with an error and writes nothing of it`; `… asks for no file that exists`; `… uses the User-Agent of the plan` — with a fake fetch that records requests.
- `build-travel-pages: lists the places of the Boss page and of the task tables, and the monster pages of entries without a table` — on the fixtures; `… sorted and without repeats`; `… --check exits 1 on a difference`.
- `validate: travel-pages holds three lists of unique titles`.
- `travel fixtures: place pages and monster pages have their sections` — every place page has a section `transportSection` finds; every monster page at least one `LocLine`.

**Acceptance**
```
node scripts/data/fetch-getting-there.mjs --saved E:\Koding\gearscape-saved-2a --step sources         → prints, sends nothing
node scripts/data/fetch-getting-there.mjs --saved E:\Koding\gearscape-saved-2a --step sources --yes   → only after the user's yes
node scripts/data/build-travel-pages.mjs --saved E:\Koding\gearscape-saved-2a
node scripts/data/fetch-getting-there.mjs --saved E:\Koding\gearscape-saved-2a --step pages --yes     → only after the user's yes
node scripts/data/build-travel-pages.mjs --saved E:\Koding\gearscape-saved-2a --check                  → 0
node scripts/fixtures/cut-travel-fixtures.mjs --saved E:\Koding\gearscape-saved-2a                     → a second run changes nothing
```
The report names every request sent (URL form, titles, bytes of the answer), the sizes of the copies and of the fixture folder, the counts of `travel-pages.json`, and how many of the fetched place pages have a travel section and how many monster pages have `LocLine`s.

**Commit.** `data: keep the wiki pages of Getting there and list the travel pages the app reads`

---

### Task 3 — The table of transport methods

**Files**
- Create: `src/shared/data/transports.json`, `src/shared/travel/transports.js`, `scripts/data/validate-transports.mjs`
- Modify: `src/shared/data/validate.js` (`validateTransports`), `src/shared/data/index.js`
- Test: `test/shared/travel/transports.test.js`, `test/shared/data/transports.test.js`, `test/scripts/validateTransports.test.js`

**Interfaces**
- Consumes: `entryIds` (setup/required.js), the wiki item index of the fixtures (`test/shared/setup/data.js`), task 1's readers, task 2's saved pages.
- Produces: 5.2 `transports.json`; 5.5 `buildTransportIndex`, `resolveRef`, `unlockId`.

**Behaviour**
1. **The rows.** One row per method the saved ways name (D7), with `source` the URL of the page it was read from and `evidence.says` the words of that page that back its requirement. Where the requirement is the one of 2.3, `evidence.page` is "Unlockable content" (the "Magics" or "Transportation" row); a spell's book and level come from the `infobox_spell` row of its page (R1); a system's destinations and a code's extra requirement from the system's page (R2); an item needs no evidence beyond resolving to ids (its requirement is the item). A row whose evidence page is not saved has `validated: false` (Q1's default).
2. **The kinds**, as D7 to D12: a spell's `req` is `all` of its book's quest (none for the standard and Arceuus books), `{ t: 'skill', skill: 'magic', level }` and its own quest; `Teleport to House` and every `poh` row carry `{ t: 'unlock', id: 'travel:poh:<what>', text }` with `perPlace: true`; one-time unlocks carry a fixed `travel:` id; the fairy ring row is D10; `fairyCodes` lists the codes the page "Fairy rings" gives a requirement for. `uncharged` names the forms that cannot teleport (an Amulet of glory without charges, an empty Slayer ring).
3. **`buildTransportIndex`** as 5.5; `resolveRef` as 5.5 and D11; a tablet link as D7.
4. **`validateTransports(table, { questNames })`**: the shape of 5.2; unique ids and links; every quest asked for is a quest of the saved quest list (as `validateVariantRules`); `perPlace` only on rows with an `unlock` leaf; every `unlock` id an UNLOCK_ID that begins with `travel:` and has no '@' (the place is added at run time).
5. **`validate-transports.mjs --saved <dir>`** builds the index on the saved item index and reports, with exit 1 on any problem: an entry that resolves to no item; a row or a destination that no way of the saved sections (strategy pages, task pages, saved place pages) names; a spell whose book or level differs from its bucket row; a row whose quest is not the quest the evidence page names; a validated row whose evidence page is not saved. It prints, without failing: the ways of the saved sections and how many name a method (all, by source: strategy, task, place page); the transport-like links no row resolves, with counts (links whose target contains "teleport", "ring", "necklace", "amulet", "tablet", "fairy", "spirit tree", "glider", "charter", "minecart", "canoe", "boat", "portal", "cape", "obelisk", "lever", "scroll", "medallion", "talisman", "pendant", "whistle", "boots", "legs", "cloak" and are no row); the legs of a system with destinations that name none; the rows by kind and by `validated`.
6. **The floor.** The share of ways that name a method is measured on the saved strategy sections and, when saved, on the place pages; the measured figures go into the test of the dry run (task 8) as its floor, rounded down to whole percent.

**Tests to write first**
- `transports: every row is well formed` — `validateTransports` on the table gives no problem.
- `transports: no two rows share an id or a link`.
- `transports: an Ancient spell asks for Desert Treasure I and its level`; `… an Arceuus spell asks for no quest`; `… the fairy ring asks for partial Fairytale II and the staff or the elite Lumbridge & Draynor Diary`; `… a spirit tree to Prifddinas asks for Song of the Elves`; `… a house portal is kept per place`.
- `buildTransportIndex: item names resolve to ids, and an entry that resolves to nothing is a problem`; `… an uncharged glory is listed apart`.
- `resolveRef: a link by its label's target, with the first letter in any case and '_' as space`; `… a fairy ring code`; `… a tablet that has no row`; `… a link to a place is no method`; `… a destination named by a word of the leg`.
- `unlockId: a perPlace method adds the place key, another does not`.
- `validate-transports: a row no way names is a problem`; `… a destination no way names is a problem`; `… lists the transport-like links no row resolves`; `… a spell's level and book differ from the bucket` — on doctored copies of the fixtures.

**Acceptance**
```
node scripts/data/validate-transports.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems; prints the coverage
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a      → 0 problems, as before
```
The report gives the rows by kind and by `validated`, the coverage figures, and the ten transport-like links no row resolves that occur most often, each with a word on why it has no row.

**Commit.** `data: add the table of transport methods and check it against the saved wiki pages`

---

### Task 4 — The dataset of travel pages

**Files**
- Create: `src/main/wiki/travelPages.js`
- Modify: `src/main/wiki/index.js`, `src/main/index.js`, `src/renderer/datasetLabels.js`, `scripts/data/seed-cache.mjs`, `scripts/dry-run.mjs` (the size line)
- Test: `test/main/wiki/travelPages.test.js`, `test/main/wiki/index.test.js`, `test/scripts/dryRunReport.test.js` (the size line)

**Interfaces**
- Consumes: `fetchPages` (wiki/api.js), task 1's `transportSection` and `parseLocLines`, `tables.travelPages`.
- Produces: `datasetDefinitions({ travelTitles })` → `{ ...DATASETS, 'travel-pages': { ttlMs: 7 days, client: 'wiki', load } }`; the dataset value `{ pages: { [title]: { title, asked: [title], revid, timestamp, section: { heading, body } | null, locLines: [string] } }, order: [title] }` (`locLines`: the wikitext of each `LocLine` template, for `parseLocLines` in the engines); `datasetLabel('travel-pages')` = "Places and monster pages".

**Behaviour**
1. The loader asks `fetchPages(http, titles, { content: true })` for the titles of `places`, `konarAreas` and `monsterPages`, keeps a page under the title the wiki answered with and lists in `asked` the titles that led to it, and stores of each page only its section and its `LocLine` templates. A title the wiki does not have is left out.
2. Limits (`DEFAULT_LIMITS`): at least 60 % of the titles answered with text, else `WikiError` `invalid` and the last good copy stays. No revision check: the dataset is fresh for 7 days and is fetched whole.
3. `src/main/index.js` builds the registry with `datasetDefinitions({ travelTitles: tables.travelPages })` and asks for every dataset of that object at start, as it does for `DATASETS` today.
4. `seed-cache.mjs` answers the requests of `travel-pages` from `loadSaved().travelPages` (Q1) and seeds nothing for it where they are not saved; it then says "travel-pages: not saved". The dry run prints the dataset's size.

**Tests to write first**
- `travelPages: asks for the titles 50 at a time, with their text`; `… keeps only the section and the LocLines of a page`; `… a redirect keeps the asked title in asked`; `… too few pages keeps the last good copy`; `… a page the wiki does not have is left out`.
- `wiki index: datasetDefinitions holds every dataset of DATASETS and travel-pages, fresh for seven days`.
- `datasetLabels: travel-pages has its label`.
- `seed-cache: answers travel-pages from the saved pages, and says when they are not saved`.

**Acceptance**
```
npm run package   → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank mid   → OK, with the size of travel-pages
```

**Commit.** `feat: download the travel sections of the places and monster pages GearScape shows`

---

### Task 5 — Places and ways for an account

**Files**
- Create: `src/shared/travel/route.js`, `src/shared/travel/travel.js`
- Modify: `src/shared/setup/reasons.js`, `src/shared/bosses/catalogue.js`, the amendment (new §9.9, §4 "Getting there"), section 5.3 of this plan
- Test: `test/shared/travel/route.test.js`, `test/shared/travel/travel.test.js`, `test/shared/setup/reasons.test.js`, `test/shared/bosses/catalogue.test.js`

**Interfaces**
- Consumes: tasks 1 and 3; `reqContext` (setup/context.js); `currentTask` facts of 3a (for Konar); the reasons of 5.3.
- Produces: 5.5 and 5.6.

**Behaviour**
1. **`resolveRoute`**: every ref of a leg through `resolveRef` (with the leg's words); a leg keeps the methods it resolves, in order and once each. Of the section's `lead`, the paragraphs before the first one that resolves a method are the intro (their texts joined, D2); that paragraph and every lead paragraph after it are ways, before the bullets; the ways are then numbered again in that order. Cerberus' opening paragraph ("Cerberus' Lair can be found in Taverley Dungeon …") is its intro; the paragraph of the Corporeal Beast that names the games necklace is its one way.
2. **`evaluateRoute`** (D3 to D6, D8, D9, D20): a method's status is `evaluateReq` of its `req` (an item method with only uncharged copies found is unmet with `VARIANT_UNCHARGED`); its `lines`: for met, `KIT_ITEM` (found) for an item leaf, `ROUTE_RUNES` for a spell, `ROUTE_MARKED` for a marked unlock; for unmet and unknown, `reqReason` of each top-level part of `req` that is not met; `missing` the leaves `evaluateReq` gives; `unlocks` the `unlock` leaves with their run-time id (`unlockId` with the place key) and `have` (`manual.unlocks[id]`: `true`, else `null`). A leg is met when one method is, unmet when all are, else unknown; a way is the `all` of its legs that hold methods; a way without methods is `notChecked`. The suggestion and the four lists as D5, D6 and 5.6, with `before` the number of ways listed before the suggestion.
3. **`buildTravelShared`** parses once: the routes of every page that has a section (gear-table pages, task pages, travel pages, by title, also under each `asked` title), the boss places (`locations` of the Boss page rows, by the catalogue's `bossPageNames`, `for` applied), the task places (`parseLocationTables` of the task page of each Slayer entry, with the entry's monster pages), the monster places (`parseLocLines` of every monster page of `travel-pages`), and the own routes of D1 (boss: its strategy page; task: its task page, else the strategy page of its special marked `own`).
4. **`buildTravel`**:
   - **Boss.** The places of D13; the route of the first is the boss's own route where it has one, else its page's; every other place its page's. No place: one place with the boss's name as label and the own route, with `PLACE_NONE` in `notes` when there is no own route either.
   - **Task.** The places of D14 (task rows, else monster places merged by place key, each row's `monsters` the pages that list it), with the own route as D1; the picked monster and the groups as D16; Konar as D17 (the area tidied as `tidyTaskName` tidies a name). Grouped places carry the monster's page title as the group label.
   - **Each place**: `access` from the row (D15) through `reqReason`: unmet → `lockedPlaces`; unknown → stays, with its lines; `route` from `routesByPage` by the place's page; a page in no list of `travel-pages` → a route with `empty: ROUTE_NO_PAGE`; a page the dataset holds without a section → `empty: ROUTE_NO_SECTION`; `travel-pages` not arrived → `route: null` and the dataset in `missing`. The bands of Q3 inside each group.
   - `travelHint`: the first place of the first group that has a suggestion (Konar's when assigned) → `ROUTE_HINT` with `way` the names of the suggestion's first met method of each leg, joined by ", then ", and `place` its label; else `null`.
5. **The catalogue**: a boss entry carries `places` (its lines of D13).
6. **Reasons**: the codes of 5.3, the amendment's new §9.9 with the same table, and §4 gains the types of 5.5 and 5.6 in its words.

**Tests to write first**
- `reasons: the new sentences read as 5.3` — every code, every form (`before` 0, 1 and 2; `n` 1 and 2; `PLACE_ASSIGNED` with and without a master), and each refuses a missing required parameter.
- `route: Cerberus' opening paragraph is the intro, and the Corporeal Beast's one paragraph is its one way`; `route: a lead paragraph that names a method comes before the bullets`.
- `route: the suggestion is the first open way in the wiki's order`; `route: every list keeps the wiki's order`; `route: an Ancient spell without Desert Treasure I is unmet and never suggested`; `route: a fairy ring needs the staff unless the elite Lumbridge & Draynor Diary is done`; `route: a partial quest in progress makes the fairy ring unknown`; `route: an unknown way is never suggested and never folded as locked`; `route: with the bank not known an item way is unknown, not "not found"`; `route: without a quests section a spell with a quest is unknown and stays in Other ways`; `route: an uncharged glory alone is unmet with VARIANT_UNCHARGED`; `route: Kharyrll Teleport then the swamp boaty needs both`; `route: a way that names no method is notChecked with ROUTE_NOT_CHECKED`; `route: a marked house portal is met with ROUTE_MARKED, and only for its place`; `route: an open spell says that runes are not checked`; `route: no way open gives ROUTE_NONE_OPEN`; `route: Barrows with the mid bank` — the whole RouteView of the fixture page for one account, worked out by hand in a comment.
- `travel: every Boss page line of a boss is a place`; `travel: Calvar'ion has the Skeletal Tomb and not Vet'ion's Rest`; `travel: a boss with a strategy section takes it for its first place`; `travel: a raid without a location shows its own route alone`; `travel: a boss with neither says PLACE_NONE`.
- `travel: Basilisks with the mid bank: the prison rows are folded with what they miss` (`Jormungand's Prison without The Fremennik Exiles is folded with what it misses`); `travel: a picked monster without rows of its own shows the task's places with PLACE_TASK_WIDE`; `travel: Lizardmen are grouped by monster, the shaman picked shows its rows alone`; `travel: a task without a table shows the monster pages' places` (Cockatrice, or Q1's stand-in); `travel: a Konar task shows its area alone with PLACE_ASSIGNED`; `travel: an area no row names is a place of its own`; `travel: places with a suggestion come first in each group`; `travel: without travel-pages a place has no route and the view names the dataset`; `travel: a place the list does not hold says ROUTE_NO_PAGE`; `travel: an area is tidied like a task name`.
- `travelHint: the first suggested place, Konar's when assigned, null without a suggestion`.
- `catalogue: a boss entry carries its places`.

**Acceptance.** The suite. The report gives, for the four banks and the fixture pages, how many ways are met, unknown, not checked and unmet.

**Commit.** `feat: work out where a boss or a Slayer task is and the first way there the account can use`

---

### Task 6 — Engines, IPC and preload

**Files**
- Modify: `src/main/engines.js`, `src/main/ipc.js`, `src/preload.js`, `src/main/sync/accountStore.js`, `src/main/index.js`, the amendment (§16.7, §17.3)
- Test: `test/main/engines.test.js`, `test/main/ipc.test.js`, `test/preload.test.js`, `test/main/sync/accountStore.test.js`

**Interfaces**
- Consumes: task 5; `taskFacts` of engines.js (3a).
- Produces: 5.1, 5.7.

**Behaviour**
1. `buildShared` gains nothing at once: `shared.travel` is built by `buildTravelShared` on the first `travel()` or `slayer()` after the datasets changed (D21), from `boss-pages`, `gear-tables`, `slayer-tasks`, `travel-pages`, `monsters`, `item-index` and the tables `transports` and `travelPages`.
2. `travel(accountId, { activityId, monster })` as 5.7: the account's `reqContext` (owned counts, pool complete), the subject from the activity id (a boss key of the catalogue; a Slayer entry by category), the task facts for Konar only when the account's task resolves to that category, and `buildTravel`.
3. `slayer()` adds `travelHint`: `travelHint(travel(…))` for the task's activity (the boss's for a boss task) without a monster, `null` without a task or without a tier.
4. IPC and preload as 5.1. `account:setUnlock` writes through `store.setUnlock` for the active account only. A failure in `travel.get` is logged once per subject and rethrown.
5. `accountStore.setUnlock` as 5.1: one atomic write; the account's revision rises; `onChange` is told, so the views reload.

**Tests to write first**
- `engines: travel of a boss gives its places and routes for the active account`; `engines: travel of a Slayer category applies Konar only on that task`; `engines: Konar's area counts only on that task`; `engines: a monster that is no monster of the task is ignored`; `engines: travel builds the shared parse once per change of the datasets`; `engines: travel without travel-pages names the dataset in missing`; `engines: slayer carries the hint of the task's first suggested place, and none without a task`.
- `ipc: travel:get takes a boss or a Slayer activity id and refuses slayer:unknown, monster: ids and a malformed option`; `ipc: account:setUnlock refuses another account, an id that is no UNLOCK_ID and a have that is not true or null`.
- `preload: travel.get and account.setUnlock invoke their channels`; `preload: the shape of window.gearscape` gains both.
- `accountStore: setUnlock merges one key, null removes it, a 501st key is refused`; `accountStore: setUnlock raises the revision and tells the listeners`.

**Acceptance**
```
npm run package   → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
the four dry runs → OK, as before
```

**Commit.** `feat: serve the way to a boss and a Slayer task, and remember what the player says they have`

---

### Task 7 — The views

**Files**
- Create: `src/renderer/components/gettingThere.js`, `src/renderer/styles/travel.css`
- Modify: `src/renderer/views/bosses.js`, `src/renderer/views/slayer.js`, `src/renderer/components/taskCard.js`, `src/renderer/components/fold.js`, `src/renderer/styles/theme.css`, `src/renderer/styles/motion.css`, `docs/superpowers/specs/2026-10-13-gearscape-look-and-motion.md` (new §11), the amendment (§16.9)
- Test: `test/renderer/components/gettingThere.test.js`, `test/renderer/views/bosses.test.js`, `test/renderer/views/slayer.test.js`, `test/renderer/views/dashboard.test.js`, `test/renderer/components/taskCard.test.js`, `test/renderer/views/samples.js`, `test/renderer/motion.test.js`, `test/renderer/theme.test.js`

**Interfaces**
- Consumes: 5.6, 5.8.
- Produces: the card, the two actions, two folds.

**Behaviour**
1. **The card** (`gettingThere`), a `.card` with the title "Getting there": the notice of missing datasets (UI text, as `slayerNotice`) and the notes of the view (`notes`, quiet reason lines); per group a `.slot-title` heading with the monster's name where the view is grouped ("The whole task" for the rows of the whole task); per place a row `.travel-place`: its name as a button that opens `wikiUrl` (`open-external`), its facts as quiet words ("8 Basilisks", "Multicombat", "Cannon", "Safespot", each only when true or given), its `access` lines, then the route: `empty` as a quiet line; else the suggestion as one line with a dot and the word "Suggested", the names of its methods ("Barrows teleport (tablet)", a fairy ring with its code, a system with its destination), the method lines and `suggestReason`; without a suggestion `ROUTE_NONE_OPEN`. Then the control "Other ways (N)" (`travel-place`, nothing when N is 0) and, opened, the intro (`ROUTE_WIKI`), and each other way with its status word ("open", "not known", "not checked"), its methods and their lines, an "I have this" button beside each unlock that is not marked and an "Undo" beside a marked one, and its words (`ROUTE_WIKI`, quiet). Then the fold `routeLocked` labelled with `lockedReason`, which lists each locked way with its methods and their lines. At the foot the fold `placesLocked` labelled with `PLACE_LOCKED`, listing those places with their access lines. The source line of a route is UI text: "From the wiki page {page}, section {section}, read {day}", a button to the page, as `sourceLine` of `setupPanel.js`. State is said by a dot and a word, never colour alone (L§1).
2. **The Bosses view**: `load` asks `api.travel.get('boss:<key>')` beside the setup, each in its own try (D26: `travelFailed`); `detail` draws the card below `readinessCard` and above the setup card. `travelOpen` is view state of the open boss, dropped with `ACCOUNT_FIELDS` and when another boss opens.
3. **The Slayer view**: `load` asks `api.travel.get(task.activityId, { monster: picked })` for a task with an activity (the boss's for a boss task, D23); the card stands below the task card. `TASK_FIELDS` gains `travelOpen`.
4. **The Dashboard**: `taskStrip` draws `view.travelHint` quietly (`.task-strip-hint`) after the facts; nothing without one.
5. **Actions** as 5.8; `travel-have` sends only an id of a `MethodView.unlocks` of the view on screen, with the view's `accountId`, then reloads. `FOLDS` gains `routeLocked` and `placesLocked` (the controls keyed by place).
6. **Look and motion** (L§6): `.travel-place` joins "RAISED SURFACES" in `theme.css` (it cannot be clicked: it does not change under the pointer); the opened ways of a place fade in under the acted mark (`motion.css`, under `[data-acted]`, as a slot row's details); nothing animates on a reload. Every control has an id (5.8). L§11 describes the card as built, and §16.9 of the amendment its behaviour.
7. **Smoke steps**: the boss view's steps open the first place's other ways and the fold `routeLocked` once the boss is open; the Slayer view's steps pick the first monster of the row "Killing", open the first place's other ways, and take the pick back.

**Tests to write first**
- `gettingThere: a boss with one place shows the suggestion, its reason and the two controls`; `… other ways keep the wiki's order and their status words`; `… the locked ways are behind the fold with what each misses`; `… I have this sends an id of the view on screen and its account`; `… a marked unlock shows Undo`; `… a missing dataset is a notice, not ROUTE_NO_PAGE`; `… grouped places stand under their monster's name`; `… locked places are behind their fold`; `… hostile names and texts are escaped`; `… every control has an id`; `… every sentence is a reason line`; `… no figure but the counts of the folds`.
- `bosses view: the card stands between the boss's card and the setup`; `bosses view: a travel call that throws leaves the setup and shows the notice`; `bosses view: travelOpen is dropped when another boss opens`.
- `slayer view: the card follows the picked monster`; `slayer view: a travel call that throws leaves the setup and shows the notice`; `slayer view: a new task or another account drops travelOpen`.
- `taskStrip: draws the hint quietly, and nothing without one`.
- `motion: the place row opens under the acted mark only`; `theme: the place row is a raised surface`; the stylesheet checks of L§6 over `travel.css`.

**Acceptance**
```
npm run package   → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
```
Screenshots of the seeded profile (invented account) at 1,400 by 900 and 1,000 by 700: a boss page, the Slayer view without and with a picked monster, the Dashboard. They stay in the session scratch folder and are named in the report.

**Commit.** `feat: show Getting there on the page of a boss, for a Slayer task and its picked monster, and on the Dashboard`

---

### Task 8 — The route dry run

**Files**
- Create: `scripts/dry-run-travel.mjs`
- Modify: `scripts/dry-run.mjs`
- Test: `test/scripts/dryRunTravel.test.js`, `test/scripts/dryRunReport.test.js`

**Interfaces**
- Consumes: the engines (task 6) over the seeded cache of the dry run; `transports.json` and `evaluateReq` read by the check itself.
- Produces: `measureTravelPass(engines, store, options)` and `travelCheck(view, data)` (exported by `dry-run.mjs` as well).

**Behaviour**
1. **The pass.** For the bank given, and for each of five account forms (`testAccount` as it stands; without a quests section; without diaries; with Desert Treasure I and Fairytale II - Cure a Queen not started; with Konar's area set to the first place of the task's table), every boss of the catalogue (71), every Slayer entry (117) without a monster, and every Slayer entry once with each of its monster pages picked: `engines.travel()`. A run is one view.
2. **The check of its own** (`travelCheck`), which reads `transports.json` and the account and asks the route code for nothing but the view: for each suggested way, every method the view names as met is held against its row's requirement with `evaluateReq` (item leaves resolved by the dry run's own lookup of the saved item index) and must be met; no way in `locked` is met; no unknown way is in `locked`; every place of the view is a place of the data (the Boss page lines, the task rows, the monster pages' `LocLine`s) and every subject whose data has a place shows one; a Konar run shows one place.
3. **The verdict** fails on: a run that threw, a suggested way not open, a subject without a place the data has, a locked way that is met, an unknown way folded as locked, a Konar run with more than one place, a share of ways naming a method under the floor of task 3, a request attempted, the slowest view over 20 ms or the pass over 30 s. It prints counts and times only, one `<label>: <number>` per line, never a name of the account or an item it holds: views, places, routes, suggestions, views with no open way, ways by status, methods by kind, the coverage, unlock leaves, the slowest view, the total.
4. With `--account <file>` the pass runs for that account with its own task only.

**Tests to write first**
- `dry run: the travel check fails on each of its conditions` — one doctored view each.
- `dry run: every run has an account of its own`.
- `dry run: the travel pass prints counts and no name`.

**Acceptance**
```
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early   → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank mid     → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank late    → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank edge    → OK
```
Each must be seen to fail once before it is trusted: with the condition of `evaluateRoute` that keeps an unknown way from the suggestion taken out, the pass prints "travel suggested ways not open" above 0 and exits 1; the line is put back and the report says so.

**Commit.** `test: run every boss and every Slayer task through Getting there with the four banks`

---

### Task 9 — Verification

**Files**
- Modify: `scripts/smoke-profile.mjs`, `src/main/smoke.js`, `src/renderer/index.js` (only where a smoke step needs it), this plan (sections 5 and 7 "As built", section 8), the amendment (§3.8 "Travel pages", §19 a stage "Getting there" after 3a, §20.1 the requests and figures of this work, §20.2 what is open), the look-and-motion spec (L§11 as built)
- Test: `test/scripts/smokeProfile.test.js`, `test/main/smoke.test.js`

**Interfaces**
- Consumes: everything of tasks 1 to 8.

**Behaviour**
1. **The seeded profile** holds the travel pages of the places of the seeded Blue dragons task and of the boss the Bosses view's smoke steps open (the first row with a setup; where its strategy page has no travel section, the travel page of its place), and the profile's copy of `travel-pages.json` names them. The report names that boss.
2. **`seededRunProblems`** also asks `engines.travel` for that boss and for the task with its first monster picked, and reports: a boss view without a route that has a way; a task view without a place; a place without a route where the profile holds its page; a suggested way whose methods are not met (the check of task 8).
3. **The renderer's seeded pass** (task 7's steps) must see the card on the page of the boss with at least one way (`.travel-place` with a suggestion or another way), and in the Slayer view with the monster picked; a step that does not see it logs one line with `console.error`, which fails the run.
4. Zero outbound requests in both passes, as before.
5. Run everything below; write the results into section 7 under each task ("As built"), bring section 5 in line with the code, and update the documents named above with the figures of this work: the rows of the table by kind and `validated`, the coverage, the counts of the dry runs, and the requests of section 2.4 and of task 2.

**Tests to write first**
- `smoke profile: the profile holds the travel pages of the seeded task's places and of the first boss`.
- `seededRunProblems: finds nothing in a run that shows both routes`; `… says that the boss has no way`; `… says that the task with a picked monster has no place` — one doctored view each.

**Acceptance**
```
npx vitest run
npm run smoke                                                                  → [fresh] SMOKE OK, [seeded] SMOKE OK (outbound 0), SMOKE OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early    → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank mid      → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank late     → OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank edge     → OK
node scripts/data/validate-transports.mjs --saved E:\Koding\gearscape-saved-2a → 0 problems
node scripts/data/build-travel-pages.mjs --saved E:\Koding\gearscape-saved-2a --check → 0
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems
node scripts/data/validate-slayer.mjs --saved E:\Koding\gearscape-saved-2a    → 0 problems
node scripts/data/check-parsers.mjs --saved E:\Koding\gearscape-saved-2a      → OK
npm run package                                                                → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
```
The seeded pass must be seen to fail once before it is trusted: with the card left out of the boss page, `npm run smoke` prints `SMOKE FAIL` for that step; it is put back, and the report says so.

**Commit.** `test: verify Getting there end to end`

---

## 8. Deferred

What this work deliberately leaves out, so a review does not report it as missing.

**To stage 3b (progress and "What do I need")**
- What an unlock opens: "Fairy rings would open 9 ways to bosses you are ready for", built from `MethodView.missing` over the views of the bosses and tasks (D25). The method ids of `transports.json` are stable for it.
- A transport method as a goal of the progress engine, and the Quests & Diaries view saying which diary reward is a teleport the account would use.
- The ready bosses of the Dashboard, each with its hint.

**To the Wilderness rule (next)**
- Krystilia's tasks: only the Wilderness rows of a task table count. Until then every row is shown.
- Risk on the way there (a teleport into deep Wilderness): the rule's own sentences.

**To stage 4 (Hardening), or until the user asks**
- A link into the wiki's map (D22).
- Following the setup chosen in the Slayer view's row "Setup" (D23), and routes of the special monsters (`monster:` activities) on a page of their own.
- The conditions the wiki writes into a way (agility shortcuts, "At 50 Agility …") as requirements (D4).
- Runes, charges left, cooldowns, coins for a charter ship or a canoe.
- A table inside a travel section (Zalcano), and the steps of a way that name their method only in the bullet above (King Black Dragon's "*#" steps resolve; a step that only says "Right-click the Wilderness Obelisk" without a link does not).
- Places the boss table names in words only ("West of the Rogues' Castle" resolves to the Rogues' Castle page; "Volcanic caverns beneath Prifddinas" to Prifddinas): the label says the rest.
- The boss requirements the Boss page marks "(partially)" are still read as `started` (2a); reading them as `partial` changes readiness rows and is not part of this work.
- Whatever a later version of the Account Data Exporter may export of the player-owned house: the `unlock` leaves would then be answered by the sync and "I have this" would fall away for them.

**Open when the work was planned, each waiting for the user's word**

| Point | Built until then | Raised by |
| --- | --- | --- |
| Q1: may the requests be sent? | No request; unvalidated rows are `notChecked`; test pages written in the measured shapes. | 2, 3, 8 |
| Q2: the wordings of 5.3 | As written. | 1, 5 |
| Q3: where the card stands, and places in bands | As written. | 5, 7 |

---

## 9. Coverage

Where each line of the user's feedback lands.

| The user's words (feedback of 2026-10-14) | Tasks |
| --- | --- |
| "Can you also add the location of where to go to reach the boss / Slayer monster for the task?" | 1 (places), 5, 7 |
| The location(s): Boss page location column, monster locations, the Slayer task page's location list, Konar's assigned area | 1 (D13, D14), 2 (the monster pages), 5 (D16, D17) |
| The strategy page's own "Getting there" / transportation list as written | 1 (D1 to D3, D24), 5, 7 |
| Items in it marked found in the synced bank (teleport tablets, jewellery, royal seed pod, fairy ring staff) | 3 (D7, D9, D10), 5 |
| A link to the place on the wiki map | Deferred (D22); the place opens its wiki page |
| "Getting quickly to the boss based on what you have unlocked now … per account … leave out the means it cannot use yet" | 3, 5 (D5, D6), 6 |
| Each method checked against quests, skills, diary tiers, spellbook unlocks, items found | 3 (D8 to D11), 5 |
| Methods the account cannot use left out, one quiet "N more need unlocks" line with what each is missing | 5, 7 (D6, D19) |
| Not known from the sync (POH portals, jewellery box): "not known" with a remembered "I have this" | 3, 5, 6, 7 (D12) |
| The suggested route is the first usable method in the wiki's own order, with the reason said plainly; no invented travel times | 5 (D5, `ROUTE_SUGGESTED`) |
| Requirements from a curated, source-cited table validated against the wiki pages | 2, 3 |
| Slayer view: picking a monster shows where to find it, with the personal routes per location | 5 (D16), 7 |
| With no monster picked, the task's locations grouped by monster | 5 (D16), 7 |
| Comes right after the bank-mode fix, before the Wilderness rule and stage 3b | Header, §19 of the amendment (task 9) |
| "Make the app tidier and simpler" | 7: one card, folded detail, L§11 |
