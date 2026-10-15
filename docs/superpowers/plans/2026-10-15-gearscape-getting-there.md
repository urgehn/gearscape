# GearScape — Getting there: Implementation Plan

**For agentic workers: implement task by task; each task is done when its tests and the whole suite pass and it is committed.**

**Goal.** For every boss, every Slayer task and a monster the user picks in the Slayer view, GearScape says where it is and how to get there with what the account has unlocked now. The places come from the wiki (the Boss page, the task page's location table, the monster's own page, Konar's assigned area); the ways come from the wiki's own "Transportation" sections, in the wiki's order. Each way is checked against the account: quests, skills, diary tiers, spellbooks, and items found in the synced bank. The suggested way is the first one on the wiki's list that the account can use; ways the account cannot use yet are folded away with what each one misses; what the sync cannot know (a house portal, a one-time unlock) is "not known", with an "I have this" the app remembers per account. No travel time, distance or ranking of GearScape's own is ever shown.

**Architecture.** Pure readers under `src/shared/travel` turn wikitext into places (`places.js`) and ways (`sections.js`). A curated, source-cited table of transport methods (`src/shared/data/transports.json`) says what each method and each of its destinations needs, in the requirement model the app already evaluates (`src/shared/requirements/evaluate.js`), with a quote of a saved wiki page behind every requirement; `transports.js` resolves the wiki's links to those methods. `route.js` decides how the methods of a way join (a choice or a chain, D3) and, with `travel.js`, holds one subject's places and ways against one account and produces a `TravelView`. A new wiki dataset `travel-pages` holds the travel sections of the place pages and the location lists of every monster page the Slayer view can offer; the strategy pages, the task pages and the Boss page are already in the datasets of stages 2a and 3a. `src/main/engines.js` serves `travel.get` and a one-line hint inside the Slayer view model; the renderer draws one "Getting there" card on the page of a boss and in the Slayer view, and the hint on the Dashboard's task strip. "I have this" is stored in `account.manual.unlocks` through a new, narrow call, and the old `account:setManual` call no longer takes `unlocks`.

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

**Review.** Revised after a review of 2026-10-14; section 10 says what was applied and in what form.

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

**Access notes in other forms** (found in review). "Must have started [[Desert Treasure I]]" (the Smoke Dungeon, on `Slayer task/Pyrefiends`), "Entry to the dungeon requires completion of the [[Death to the Dorgeshuun]] quest" (Dorgesh-Kaan), "Can be accessed after completing [[The Heart of Darkness]]" (Ruins of Tapoyauik), "58 [[Sailing]] required to access the island" (Laguna Aurorae), "Level 66 [[Magic]] is required" (Magic Guild), "Requires either 60 Strength or 60 Agility" (God Wars Dungeon), "[[Priest in Peril]] for access" (Sisterhood Sanctuary), the brittle key of the Gargoyles' roof and Mourner HQ's "until …". One note matches a form of task 1 and still offers a choice: "Requires level 70 [[Agility]] for a shortcut or a [[dusty key]]" (`Slayer task/Blue dragons`, the upper level of Taverley Dungeon; Blue dragons is the seeded smoke task). D15 reads a form only as a whole line without a choice, and shows every other access-like line as the wiki's words.

**Monsters inside a task table.** Of the 566 rows only about 80 are tied to one monster (42 by a link in another cell, 38 by pin titles). For most picks of the row "Killing" on a task with a table, only the monster's own page says where that monster is (D16), so `travel-pages` holds every monster page the row can offer (D18); 663 monster pages carry a Slayer category, and task 2 counts the ones the catalogue offers.

### 2.2 How the wiki writes the way there

- **The 155 gear-table pages**: 64 have a level-2 section "Transportation"; none is titled "Getting there". Two pages have "Getting to Ynysdail" (Aquanite), one a level-3 "Travel to Sophanem" (Scabarites). Of the 64: 217 bullet lines (13 of them "**" sub-bullets; King Black Dragon writes numbered steps "*#" under its bullets), 17 sections without any bullet (paragraphs only: Corporeal Beast, Abyssal Sire, Cerberus, Kalphite Queen, Giant Mole …), one section that is a table (Zalcano). Templates in them: `Fairycode` 25 times (the code of a fairy ring, `{{Fairycode|BIP}}`), `Map` 13, `SCP` 9, `NoCoins` 6, `GEP` 4. 467 distinct link targets: places, NPCs, skills, quests and the transports themselves ("[[Barrows teleport (tablet)|tab]]", "[[Minigame Teleport|Mort'ton minigame teleport]]", "[[Fairy rings|fairy ring]]").
- **The place pages** are not saved. A request of this planning session read 8 of them (Fremennik Slayer Dungeon, Taverley Dungeon, Catacombs of Kourend, Slayer Tower, God Wars Dungeon, Stronghold Slayer Cave, Kalphite Lair, Karuulm Slayer Dungeon): all 8 have a level-2 "Transportation" section in the same shapes: an opening paragraph that says where the entrance is ("The entrance to the Fremennik Slayer Dungeon is east of [[Rellekka]] …"), then bullets with links and `Fairycode`, a "**" sub-bullet with the means of reaching the bullet's start ("The [[Rellekka teleport|Rellekka home teleport]], [[Enchanted lyre]], or [[Fremennik sea boots]] can be used to quickly reach Rellekka"), bullets that open with the method's link ("*[[Fairy ring]] - A quick way …"), and "(Fastest method)" written into the first bullet. Nothing of that answer was kept; task 2 fetches the pages to keep.
- **The Slayer task pages** have no "Transportation" section, except `Slayer task/Drakes` (a gear-table page).
- **Order.** The wiki orders the ways itself: "The best options, ordered from fast to slow, are:" (Barrows), "(Fastest method)" (Fremennik Slayer Dungeon), "This is the fastest way to reach Callisto." The app keeps that order and invents none.
- **Resolution (rough).** With a draft list of about 170 transport link names, 192 of the 252 ways of the 64 sections (76 %) name at least one method, 63 of the 64 sections hold at least one such way, 59 ways name two or more methods, and 7 chain two methods with "then" between two links (Krystilia, Phosani's Nightmare, Skeletal Wyvern, Volcanic Mine twice, Theatre of Blood, The Nightmare). Of the 60 that name none: walking ("Run east from Canifis …"), places only ("Teleport to [[Carrallanger]] with 84 magic or a teletab"), numbered steps whose method stands in the bullet above, notes and galleries. Task 3 measures it again with the real table.
- **Chains the draft did not count** (found in review). Barrows' "[[Kharyrll Teleport]] … to [[Canifis]], … the [[Swamp Boaty|swamp boaty]], then use the travel option to travel to [[Mort'ton]]" has its "then" after the boaty; its way by the code BKR ("… until reaching the [[Swamp Boaty|swamp boaty]], then using the travel option …") has no link after "then" at all. Other words chain too: Vardorvis' "[[Rada's blessing]] to teleport to the [[Kourend Woodland]]. From there, … ride the [[Lovakengj Minecart Network]]" and "[[Xeric's talisman]] to teleport to Xeric's Honour, running east to the [[Mountain Guide]]", King Black Dragon's "[[Games necklace]] and [[Wilderness Obelisk]]", and an Aviansie way of the same kind. Methods the wiki offers as a choice are joined by "or", "/" or a list comma: "[[Morytania legs 3]] or [[Morytania legs 4|4]]", "[[Kharedst's memoirs]]/[[Book of the Dead]]", "The [[Rellekka teleport|Rellekka home teleport]], [[Enchanted lyre]], or [[Fremennik sea boots]]", and "Casting [[Barrows Teleport]] …, which requires 83 [[Magic]], or using a [[barrows teleport (tablet)|Barrows teleport tablet]]". Several chained methods need nothing (the Lovakengj Minecart Network: "None" in Unlockable content; charter ships, the boats of NPCs, a Wilderness obelisk): read as a choice, they would open their way for every account (D3).
- **Conditions in the text.** 11 of the 217 bullets begin with a condition ("With 90 [[Magic]], players on the [[Ancient spellbook]] can use [[Annakarl Teleport]]", "Players who have completed the Hard or Elite [[Wilderness Diary]] can use the [[Wilderness Sword 4|Wilderness Sword]]", "At 50 [[Agility]], players can use the fairy ring code {{Fairycode|bip}}"). Some repeat what the method needs; at least three state a need no method carries: Chaos Elemental's first bullet ("If you have completed the hard [[Wilderness Diary]], you can redirect a [[Wilderness Obelisk]] …", where the obelisk needs nothing), Barrows' "At 50 [[Agility]] … {{Fairycode|bip}}", and "After the completion of Monkey Madness II, players can use any [[Gnome glider|gnome gliders]] to Ape Atoll". Conditions also stand inside a sentence ("…, which requires 83 [[Magic]], or using a … tablet"), where they may belong to one alternative only (D4).
- **Teleports of an item with an unlock of their own** (found in review). "Unlockable content" lists one-time unlocks per destination of an item: the Slepe teleport (the Slepey tablet on Drakan's medallion), the teleports of the Ring of shadows ("Used all 4 tablets", one tablet per destination), Xeric's Honour (an Ancient tablet on Xeric's talisman), the Pendant of Ates' Aldarin and the Ring of dueling's Colosseum teleport; the Mountain Guide needs to have been talked to at the summit of Mount Quidamortem. The saved ways lean on them: the first bullet of Duke Sucellus, The Leviathan, The Whisperer, Vardorvis and Phantom Muspah ("[[ring of shadows]] … requires having used the [[strangled tablet]]"), the first bullet of Phosani's Nightmare and The Nightmare ("directly to Slepe via [[Drakan's medallion]] after unlocking … [[Slepey tablet]]"), Darkmeyer by the medallion (Sins of the Father), Sarachnis' teleport of Kharedst's memoirs and the Deranged archaeologist's House on the Hill teleport of the digsite pendant. Zalcano writes "a [[scroll of redirection]] on a [[teleport to house (tablet)|tablet]]": a house tablet leads to the house, not to a place (D7).
- **Words after the bullets.** Some sections close with paragraphs after the last bullet: Vardorvis' paragraph on the shortcut and its "'''Note:''' All routes will require player to traverse the Stranglewood …". They speak of every way of the section (D2).

### 2.3 What each kind of transport needs, and what the sync can tell

| Kind | Needs | Read from | Known from the sync |
| --- | --- | --- | --- |
| Teleport spell | Its spellbook, its Magic level, and for some a quest (Ape Atoll Teleport: Recipe for Disaster/Freeing King Awowogei; Ardougne Teleport: Plague City; Kourend Castle Teleport: Client of Kourend; Trollheim Teleport: Eadgar's Ruse; Watchtower Teleport: Watchtower; West Ardougne Teleport: Biohazard; Harmony Island Teleport: The Great Brain Robbery). The books: Ancient Magicks need Desert Treasure I, Lunar spells Lunar Diplomacy, the Arceuus spellbook "None", the standard one nothing. Runes. | The quests: the saved "Unlockable content" page, table "Magics" (scratch folder, `progress-research-7k2/unlockable.wiki`, 54,284 bytes, read 2026-10-12). Book and level: the `infobox_spell` bucket (fields `spellbook`, `json`), request R1. | Levels and quest states: yes (hiscores, the exporter's `quests`). The active spellbook: no (the exporter does not send it; a book is changed at its altar, so it is no requirement). Runes: not checked. |
| Teleport tablet, scroll, jewellery, diary or quest item | The item, charged. A diary reward (Ardougne cloak, Morytania legs 3, Explorer's ring, Fremennik sea boots, Desert amulet, Rada's blessing, Wilderness sword …) carries its tier in its name. | The item index (`items_*.json`, dataset `item-index`); the item's page for what it does (R2). | Found in the bank, the inventory or worn: yes; "not found" only when all three are known (`poolComplete`). Charges are in the item id for most (Games necklace(1)…(8)); an uncharged copy is a copy that cannot teleport. |
| Fairy ring | Partial completion of Fairytale II - Cure a Queen, and a Dramen or Lunar staff unless the elite Lumbridge & Draynor Diary is done; a few codes need more. | "Unlockable content", table "Transportation", names the quest alone ("Certain fairy rings have additional requirements to unlock, see the page for full details"); the staff, the diary and the codes stand on the page "Fairy rings" (R2). | The quest's state: yes, but "partial completion" is known only for a finished quest (an IN_PROGRESS quest may be short of the point); the player answers it with "I have this" (D10). The diary tier: yes (the exporter). The staff: as an item. |
| Spirit tree, gnome glider, charter ship, quetzal, minecart, canoe, balloon, eagle, swamp boaty, mycelium | Spirit tree: Tree Gnome Village; a tree the player grew: 83 Farming ("Ability to plant Spirit trees", Unlockable content) and the tree planted at that patch; gnome glider: The Grand Tree; quetzal: partial Twilight's Promise; Lovakengj minecart: none; canoes: 12 Woodcutting, 57 for the Wilderness station; balloons: Enlightened Journey; eagles: Eagles' Peak; and per destination more (spirit tree to Prifddinas: Song of the Elves; gliders to Ape Atoll: Monkey Madness II). A system that needs nothing is a connector (D3). | "Unlockable content", "Transportation" (28 rows); the system's own page for its destinations (R2). | Quests and levels: yes. Spirit trees the player planted, quetzal landing sites built, balloon and eagle routes unlocked one by one: no. |
| Minigame teleport | Per destination (Shades of Mort'ton: the quest Shades of Mort'ton; Tears of Guthix: the quest). A wait of 20 minutes between uses. | The page "Minigame Teleport" (R2). | The quest: yes. The wait: no (not a requirement). |
| Quest-locked and one-time unlocks | Xeric's Honour (an Ancient tablet used on Xeric's talisman), Slepe on Drakan's medallion (Slepey tablet), each teleport of the Ring of shadows (its own Desert Treasure II tablet), the Colosseum on the Ring of dueling (Hero rank), Aldarin on the Pendant of Ates (an icon), the Mountain Guide (talked to once); Darkmeyer on Drakan's medallion needs Sins of the Father. Each belongs to one destination of its item (D11). | "Unlockable content", "Transportation"; the item's own page for its destinations (R2). | No: only the item is seen, not what was used on it. |
| Player-owned house | A portal or the portal nexus attuned to a teleport, the jewellery box, mounted items, a fairy ring or spirit tree in the garden, the house's location, the obelisk. | — | No. "Not known", with "I have this" (D12). |
| Wilderness obelisks, levers, boats of NPCs | Mostly nothing (connectors, D3); redirecting an obelisk from the house needs the hard Wilderness Diary. | The method's page (R2). | As above. |

What the sync gives: skills (hiscores and the exporter), quests (the exporter, or Quest Helper's config), diary tiers (the exporter), the bank, the inventory and worn items (the exporter, RuneLite's bank cache), the Slayer task with its master and Konar's area. What it cannot give: anything about the player-owned house, planted spirit trees, built landing sites, items used on other items, how far a started quest has come, cooldowns, runes in sufficient number, and the active spellbook.

### 2.4 Requests of this planning session

Four requests to `oldschool.runescape.wiki`, single and serial, with the User-Agent of rule 3: two copies of one malformed `locline` query (curl's URL globbing split the braces of `Bucket.Or({…},{…})` into two requests; both were answered with the error "attempt to index global 'Bucket'" and no data), one `locline` query for the page Cockatrice (one row, see 2.1), and one page request with the wikitext of the 8 place pages of 2.2 (headings and the travel sections were printed; nothing was saved). Task 9 writes them into §20.1 of the amendment.

---

## 3. Decisions this plan makes

Reviewers: these are deliberate. Each says why.

| # | Decision | Why |
| --- | --- | --- |
| D1 | **Where a way comes from.** A route is the wiki's "Transportation" section (level 2 or 3; also a heading "Getting there", "Travel", "Transport", or one that begins with "Getting to ") of one page: the subject's own page where it has one (the strategy page of a boss; the task page; the strategy page of a Slayer category's special marked `own` in 3a D5), else the page of the place. The subject's own section is the route of its first place (or of the subject alone, when it has no place); every other place keeps its own page's section. A mode of a raid with no section and no place of its own (a catalogue name `<base>: <…> Mode`: Chambers of Xeric: Challenge Mode, Theatre of Blood: Hard Mode, Tombs of Amascut: Expert Mode) takes its base raid's places and route. A page whose text GearScape does not hold (a gear-table page stored with `content: null` because it never lined up) gives no own route: the place's page gives the route, and with none the card says which page it lacks (`ROUTE_PAGE_NOT_HELD`), never `ROUTE_NO_SECTION`. The Boss page, the task pages and the strategy pages are read from the datasets that hold them already; the place pages come from the new dataset `travel-pages` (D18). | The user asked for "the strategy page's own Getting there / transportation list as written", personalised, with "no invented routes". A strategy page's section is written for the fight and ordered by the wiki; a place page's section is the wiki's own advice for the place. 42 of the 71 bosses have the first; 25 more have a place and need the second; every Slayer location needs the second (2.1, 2.2). A mode is fought where its base raid is. A page GearScape does not hold says nothing about what the page holds. |
| D2 | **What a way is.** A top-level bullet ("*" or "#") with what hangs under it: its sub-bullets ("**"), its numbered steps ("*#") and a line that is no bullet directly below it. The paragraphs before the first bullet (all paragraphs of a section without bullets) are ways too from the first one that names a method on; those before it are the section's opening words ("intro"), shown as the wiki writes them under the place's name. The paragraphs after the last bullet are the section's closing notes, shown with the intro. A picture with its caption and a table inside a section are not read (Barrows' map, Zalcano). | The shapes of 2.2. The opening paragraph says where the entrance is: that answers "where is it" in the wiki's own words. A closing note speaks of every way (Vardorvis: "All routes will require player to traverse the Stranglewood …"), so dropping it would lose words of the wiki (R5). |
| D3 | **A choice or a chain, decided on methods.** Task 1 keeps a way's links and codes in order with the words between each two (`joins`) and cuts nothing. `resolveRoute` (task 5) resolves them and makes the way's steps from the methods: two methods next to each other are a choice (one step) only when the words between them hold "or" or "/" as a word, or are a bare list comma (a comma with at most an article after it), and hold none of the chaining words "then", "from there", "and ride", "and take", "and use", "to reach", "via". Any other words between two methods make them two steps of a chain. A link and a fairy ring code of the same row next to each other are one method (the code's). Each numbered step ("*#") starts a step; a sub-bullet's methods are a choice beside the way's first step. A method whose requirement asks for nothing (the minecart, charter ships, the boats of NPCs, a Wilderness obelisk: a connector) never makes a step open on its own: a step of connectors only asks nothing, like running, and a way whose methods are all connectors and that has no read condition (D4) is `notChecked` (`ROUTE_ONLY_CONNECTORS`). A way is open when every step that holds a method that is no connector has an open one. Where the words leave it unclear, a chain is read. | 2.2: the Barrows ways by BKR and by Kharyrll and Vardorvis' ways 3 and 4 are chains whose later step needs nothing; read as a choice, each would be open for every account. "Barrows Teleport …, which requires 83 Magic, or using a … tablet" is one choice by its "or". A chain read where the wiki means a choice asks for more, which can hide an open way but never suggests a closed one. Only the resolved methods show where a cut falls, so the steps are made in task 5, not on links in task 1. |
| D4 | **Requirements come from the table, and from a condition that opens a way.** What a way needs is what its methods need, by the rows of `transports.json`, and the condition its first part begins with, in four forms: `If you have completed (the) <tier> [[<area> Diary]]`, `Players who have completed (the) …` (a quest, or a tier of a diary; "Hard or Elite" of one diary is the lower tier), `After (the) completion of [[Q]]` (a link, or the plain name of a saved quest) and `At/With N [[Skill]]`. The condition is the opening clause up to its first comma. It is read when it names exactly one requirement (or tiers of one diary), and it is then one more requirement of the way. An opening clause in one of these forms that names anything else (two quests joined by "or", a name that is no saved quest) makes the way `notChecked` (`ROUTE_CONDITION_NOT_READ`). Conditions inside a sentence ("…, which requires 83 Magic, or …") are not read. The suggested way's own words are drawn under the suggestion (D19), so a condition the app does not read stands on screen where the user acts on it. | 2.2: Chaos Elemental's hard Wilderness Diary, Barrows' 50 Agility for BIP and Monkey Madness II for the gliders to Ape Atoll are needs no method row carries; Chaos Elemental's way would otherwise be suggested to every account. A condition that opens a bullet speaks of the whole bullet; one inside a sentence may belong to one alternative ("which requires 83 Magic" is the spell's, not the tablet's), so it is left to the table. |
| D5 | **The suggested way** is the first way in the wiki's order whose status is `met` and which names at least one method. Nothing is ranked by GearScape: no time, no distance, no count of steps. Every list keeps the wiki's order. | The user's words: "The suggested route is the first usable method in the wiki's own order, with the reason said plainly; no invented travel times." A way that names no method cannot be known to be open (D6). |
| D6 | **Four statuses, and where each stands.** A method is `met`, `unmet`, `unknown` (a requirement cannot be answered: a quest not synced, a quest in progress for a partial completion, a bank not known, a house, a one-time unlock) or `notChecked` (its row or its destination is not validated, or the way does not say which destination of the row it uses, D11). A step is met when one of its methods is, unmet when all are, else unknown when one is unknown, else notChecked. A way is unmet when a step or its condition is, else notChecked when a step is or when D3 or D4 make it so, else unknown when a step or its condition is, else met. `met` → the suggestion, or "Other ways". `unknown` → "Other ways", with "Not known: …" and, where the open part is an `unlock` (the mark of a partial quest included, D10), "I have this". `notChecked` → "Other ways", with the wiki's words and the sentence that says why (`ROUTE_CONDITION_NOT_READ`, `ROUTE_NOT_VALIDATED`, `ROUTE_NO_DESTINATION`, `ROUTE_ONLY_CONNECTORS`, `ROUTE_NOT_CHECKED`, the first that applies in that order). `unmet` → folded under "N more ways need unlocks", each with what it misses. Unknown and not checked are never folded with the locked ways and never suggested. | "Methods the account cannot use are left out of the main list (one quiet 'N more need unlocks' line opens them with what each is missing). Methods whose requirement cannot be known from the sync … are shown as 'not known' with a one-click 'I have this'." Rule 16. In a chain a step that is not checked outweighs one that is not known: "I have this" cannot make that way known to be open. |
| D7 | **The table of transport methods** (`src/shared/data/transports.json`) has one row per method the saved ways name, of six kinds: `spell`, `item`, `system` (fairy rings, spirit trees, gliders, charter ships, quetzals, minecarts, canoes, balloons, eagles, boats), `minigame` (the grouping teleport, by destination), `poh` and `other` (obelisks, levers, the Mountain Guide). A row names the link targets the wiki uses for it, its requirement in the model of base §9.1, its evidence (D27) and its source; a row of any kind but `spell` and `poh` may list destinations with a requirement, evidence and `validated` of their own (D11). It is kept as small as the destinations need: every row and every destination is named by at least one way of a saved section (a strategy page, a task page or a fetched place page); the validator refuses one that is not, and lists every transport-like link that no row resolves. A teleport tablet needs no row: a link to a page that ends in "(tablet)" and that the item index knows is an item method of that page, except the house tablet ("Teleport to house (tablet)"), which is a link of the house row `poh:house`; the validator lists every link the rule takes. A scroll of redirection is a row with `validated: false`: what a redirected tablet needs is that tablet's. A row that is not validated still resolves: its method is `notChecked`, so its step is never read by its other methods alone. | The brief asks for the methods of the Getting there sections and the main teleports to the task locations, and nothing else; the fetched place pages are those locations' own sections. A tablet needs nothing but the item, and the item index already knows every tablet's page; a house tablet leads to the house (Zalcano, 2.2). A row dropped for want of validation would leave its step to a connector (D3). |
| D8 | **Spells.** A spell needs its book (Ancient Magicks: Desert Treasure I finished; Lunar: Lunar Diplomacy finished; standard and Arceuus: nothing), its Magic level, and its own quest where it has one. Runes are not checked; an open spell says so (`ROUTE_RUNES`). The active spellbook is not needed: the method's name says the book ("Annakarl Teleport (Ancient)"). | 2.3. A spell is not out of reach for want of runes in the bank, and the app does not count runes, pouches and staves. |
| D9 | **Items.** An item method is met when a charged copy is found in the bank, the inventory or worn (`ownedCounts`, the same counts the requirement evaluator reads) and what the way's destination of the item needs is met (D11: an unlock, a quest or a tier of the item); a copy of one of the row's `uncharged` names alone makes it unmet with `VARIANT_UNCHARGED`; nothing found makes it unmet with `REQ_NOT_FOUND` when the pool is complete, and unknown when it is not. A diary or quest reward is checked as its item and never as its diary: "Morytania legs 3" is found or it is not. Items are resolved with `entryIds(entry, 'inventory', …)` of `src/shared/setup/required.js`. | A tier of a diary reward is in the item's name and id; an account that has done the diary and banked the legs elsewhere has nothing to teleport with. A Ring of shadows found says nothing of the tablets used on it (2.2). One resolver for names (rule 20). |
| D10 | **Fairy rings and partial quests.** The base row is `all` of the quest Fairytale II - Cure a Queen with the new state `partial`, and `any` of the elite Lumbridge & Draynor Diary and a Dramen or Lunar staff found; its evidence is the page "Fairy rings" (R2), since "Unlockable content" names the quest alone. A code (`{{Fairycode\|BIP}}`) may add a requirement of its own from that page; each code has its own `validated` and evidence, and while the page is not saved (`fairyCodesFrom: null`) every code is not checked. `partial` is a new state of a quest requirement: finished is met, not started is unmet; in progress, or a quest the sync does not hold, is met when the account carries the mark `travel:partial:<slug of the quest>` (the "I have this" of "{quest} (partial completion)") and unknown without it. | "Partial completion" cannot be read from a quest state that only says "in progress" (2.3). Many accounts leave Fairytale II in progress once the rings work, and the fairy ring code stands in 25 saved ways; without the mark those ways would stay "Not known" for good. The existing `started` state counts in progress as met, which is right for "Started X" and wrong here. A mark does not outweigh a quest the sync says is not started. |
| D11 | **Destinations.** A system (spirit tree, glider, charter ship, quetzal), the minigame teleport, an item (Ring of shadows, Drakan's medallion, Xeric's talisman, Kharedst's memoirs, Digsite pendant, Rada's blessing …) or a row of kind `other` may list destinations: `{ name, words, req, validated, evidence, source }`. A destination named in the same part (a link target or a word of the part's text, compared without case; the first named wins) adds its requirement and its name to the method ("Spirit tree to Prifddinas", "Ring of shadows to the Stranglewood"). A destination's `req` holds what it alone needs: an `unlock` leaf (one per destination: "Used all 4 tablets" is four marks), a quest, a skill, or the tiers of the item that reach it. A part that names no destination of a row is checked on the row's base requirement only when the row says `sharedBase: true` (every destination needs only the base); else the method is `notChecked` (`ROUTE_NO_DESTINATION`). | The wiki writes "Use the [[spirit tree]] to the [[Tree Gnome Stronghold\|Gnome stronghold]]" and "Using the [[ring of shadows]] to teleport to the Stranglewood Temple entrance". Sarachnis' "[[Spirit tree]] (player-grown) just south of the dungeon entrance" names no destination: on the base requirement alone it would pass on Tree Gnome Village, where a grown tree needs 83 Farming and a planting the sync cannot see. The validator lists every part of a row with destinations that names none, for the curator to look at. |
| D12 | **What the sync cannot see** is an `unlock` requirement with an id that begins with `travel:` and the words to show (`text`). Only the house's portals and its location are kept per place: `travel:poh:portal@<place key>` ("I have a portal near Barrows" says nothing of Slayer Tower) and `travel:poh:house@<place key>` (a house teleport that lands near the place). A place key is a slug (5.4): the page or label in lower case, every run of characters that are no letter or digit one "-", at most 80 characters ("barrows", "label-wilderness-level-31-35-near-vet-ion"). What serves the whole account is kept once: the house's jewellery box, mounted items, garden fairy ring, garden spirit tree and pool (`travel:poh:jewellery-box`), a one-time unlock of a destination (`travel:ring-of-shadows:stranglewood`, `travel:drakans-medallion:slepe`, `travel:mountain-guide`), a planted spirit tree (`travel:spirit-tree:port-sarim`) and the mark of a partial quest (`travel:partial:fairytale-ii-cure-a-queen`). "I have this" stores `true` in `account.manual.unlocks` of the account on screen through `account.setUnlock` (5.1); "Undo" removes the key. Nothing stores `false`, and `account:setManual` no longer accepts `unlocks` (it took any key, `false` and an object of any size, and replaced the whole object). | The user: "shown as 'not known' with a one-click 'I have this' that is remembered", per account. `manual.unlocks` is what `evaluateReq` reads for `unlock` since stage 2a; the prefix keeps these ids apart from the `manual:` ids of the Boss page. A portal is attuned to one teleport, so it is said for the place it leads to; a jewellery box asked about again at every place would be noise. A slug keeps every place key inside UNLOCK_ID (labels hold "/", "–" and "#"). A removed mark is "not known" again, which is the truth; a stored `false` would claim the player said "no". |
| D13 | **The places of a boss** are the lines of its row's Location or Minigame cell on the Boss page: the first link of a line is the place's page, the line's plain text its label. A line whose parenthesis names one of the row's bosses belongs to that boss alone; the other lines to every boss of the row. A mode of a raid takes its base raid's (D1). A boss with neither gets `PLACE_NONE` and its strategy route alone where it has one. | 2.1. The raids have their strategy page's section (Chambers of Xeric, Theatre of Blood) and no location column; Tombs of Amascut and its Expert Mode have neither and are said to have none. |
| D14 | **The places of a Slayer task.** The rows of the task page's location tables (under a heading of 2.1, first header "Location"): the first link of the location cell is the page, its plain text the label (at most 120 characters); "Amount" (or "Spawns") is kept as words; "Multicombat", "Cannonable" and "Safespottable" are `true` or `false` for `{{Yes}}` and `{{No}}` and `null` otherwise; the "Notes" cell gives an access requirement and the access-like lines that are not read (D15). A task without such a table takes the places of its monster pages (their `LocLine` templates, dataset `travel-pages`), merged by place. A task with neither gets `PLACE_NONE`. | The task page's table is the wiki's own comparison of where to do the task. A monster's own list is the fallback the user asked for ("its infobox locations"): in the data it is the monster page's location list (2.1). |
| D15 | **Access to a place** from its notes, a line at a time (cut at `<br>` and at list items). A line is read only when the whole line, without a final full stop, is one of the forms "Requires (the) (partial) completion of [[Q]]", "Only accessible/available after (the) (partial) completion of [[Q]]", "Requires (level) N [[Skill]] (to access …)" and the same with `{{SCP\|Skill\|N}}`, and holds neither "or" nor "either" as a word. A line that is not read and is access-like (it holds a word that begins with "requir", "access", "must", "entr" or "enter", or "only accessible", "only available", "until", "key", "after complet", or a link to a saved quest) is kept as the wiki's words and shown quietly under the place (`PLACE_NOTE`); the place stays in the list. A place whose access is unmet is folded under "N more places need unlocks" with what it misses; unknown access stays in the list with "Not known: …". | The user wants what the account cannot use left out; a place behind The Fremennik Exiles is that. A whole-line match without a choice keeps "Requires level 70 Agility for a shortcut or a dusty key" (Blue dragons, Taverley Dungeon) from folding a place an account with a dusty key enters. The notes in other forms (2.1: the Smoke Dungeon, Dorgesh-Kaan, the Magic Guild, the God Wars Dungeon …) are not parsed, but what they say is still on screen. |
| D16 | **Grouping and the picked monster.** A row of a task table is for a monster when the table stands under a heading that names one of the task's monster pages, when a cell other than the location links one (a final "s" is ignored), or when the map template's pin titles name one; otherwise it is for the whole task. Without a picked monster the places are grouped by monster where any row is for one (the rows for the whole task under "The whole task"), else one list. With a picked monster: its own rows of the task table; else the places of its own page's `LocLine`s, each matched to the task's rows by place key, so a matched place keeps the row's facts, access and notes and an unmatched one stands with its page alone; else the task's rows with `PLACE_TASK_WIDE`; else `PLACE_NONE` for it. | The user's Slayer paragraph: picking a monster "shows that monster's locations (its infobox locations, the task page's location table …)"; with none picked, "the task's locations grouped by monster". Only about 80 of the 566 rows are tied to a monster (2.1), so for most picks the monster's own page is what says where it is; matching by place key keeps the table's facts. Saying when the list is the task's and not the monster's keeps it honest. |
| D17 | **Konar.** When the account's current task is the subject and `location` holds an area, the area decides: the place among the task's places whose page or label equals it (without case, a leading "the" and repeated spaces) is shown alone with `PLACE_ASSIGNED`; when none equals it, the area is shown as a place of its own, with the route of its page where `travel-pages` holds one. The task's other places stand behind one quiet fold `placesElsewhere`, labelled with `PLACE_ELSEWHERE` ("… Only kills in {area} count."). | On a Konar task kills elsewhere do not count, so the other places do not stand in the list. An area can be wide and hold places of the task's table that the names do not match; behind the fold they are one click away, said not to count unless they lie in the area. |
| D18 | **The dataset `travel-pages`.** The list of its titles is a generated table, `src/shared/data/travel-pages.json`, written by `scripts/data/build-travel-pages.mjs` from the saved data: every place page of the Boss page and of the task tables, Konar's areas from her page, and every monster page the row "Killing" of the Slayer view can offer (the catalogue's monster pages of every Slayer entry). The loader keeps of each page only its travel section and its `LocLine` templates, with `revid` and `timestamp`. It refreshes as the gear pages of §3.1 do: a revision check of every title every 7 days, 50 per request, and the text of the pages that changed; the first load asks for every text. A place that the list does not hold has no route (`ROUTE_NO_PAGE`). | A loader sees no other dataset (3a D6), so it cannot read the task pages to learn the places; a generated list is how `boss-keys.json` was made. Rough: about 300 places and about 660 monster pages, so about 20 requests and about 12 to 25 MB for the first load (from the sizes of the saved strategy and task pages), then about 20 small requests a week; task 2 writes this into §3.8 before Q1 is asked and the measured bytes after. Keeping sections alone keeps the cache small. |
| D19 | **Where it shows.** One card "Getting there": on the page of a boss below the card of its kill count and lists and above the setup; in the Slayer view below the task card and above the setup, following the monster picked in the row "Killing". A place is one row: its name (a button that opens its wiki page), its facts as quiet words, its notes (`PLACE_NOTE`), the suggested way with its reason and, quietly under it, the way's own words (`ROUTE_WIKI`), and two quiet controls: "Other ways (N)", which opens the intro, the closing notes and the other ways of that place (view state, per place), and the fold "N more ways need unlocks" (a fold of `fold.js`, one choice for every place, as `notFound`). The places the account cannot enter are one fold "N more places need unlocks" at the foot; on a Konar task the other places of the task are the fold `placesElsewhere` (D17). The Dashboard's task strip gets one quiet line, `ROUTE_HINT`. | The simplified look (L§9): one block, what the view is opened for first, reference material behind one click. You travel before you fight, and the card is a few lines when folded. The wiki's words under the suggestion carry what the app does not read (D4). |
| D20 | **One sentence per requirement.** `reqReason(req, reqCtx)` (new, `src/shared/requirements/reqReason.js`) is the part of `hardOf` in `readiness.js` that turns a requirement into `REQ_MET`, `REQ_MISSING`, `REQ_NOT_FOUND` or `REQ_UNKNOWN`; readiness and travel both call it. An open item says `KIT_ITEM` (found), an open spell `ROUTE_RUNES`, a marked unlock `ROUTE_MARKED`; an open level or quest says nothing. | Rule 20; the boss list's sentences stay word for word. A met level beside every open way would be noise. |
| D21 | **No cache per account.** The parsed places and routes of the datasets are built once per change of the datasets, on the first call that needs them (`shared.travel`); a `TravelView` is evaluated on every call. | Evaluating ten places of a dozen ways is fast (task 8 holds a budget); the Slayer view and the Dashboard ask on every account event, and a cache keyed by the account would only add a way to be stale. |
| D22 | **No map link until Q4 is answered.** A place opens its wiki page, which embeds the wiki's map. | `maps.runescape.wiki` is no host of `EXTERNAL_HOSTS`, and the form of a deep link was not verified. The user asked for "a link to the place on the wiki map", but adding a host is a change to a security list, so it is the user's choice (Q4). |
| D23 | **The Slayer view follows the task, not the setup choice.** Getting there in the Slayer view is about the task's monsters (and the monster picked); a boss task (tier `boss`) shows the boss's route. Choosing a boss or a special monster's setup in the row "Setup" changes nothing in the card. | The user's words are about the monster being hunted. The boss's own route is one click away on its page. |
| D24 | **The way's words.** A way's text is the plain text of its wikitext (`plainText`), with `{{Fairycode\|X}}` written as X and `{{SCP\|Skill\|N}}` as "N Skill", files, maps, footnotes and prices dropped, at most 800 characters (cut at a word, with "…"). | The user reads the wiki's way as it is written; the code of a fairy ring must survive, and `plainText` drops every template. |
| D25 | **Ready for 3b.** Every method of a way carries `missing`, the requirements of `evaluateReq` that are not met; method ids are stable. 3b's "What do I need" panels and the progress engine can then say what an unlock opens ("Fairy rings: 9 ways to bosses you are ready for"). Nothing of that is built here. | §15 and the user's progression paragraph; the data for it falls out of this work. |
| D26 | **A failure stays in its card.** When `travel.get` throws, the boss page and the Slayer view draw the rest and one notice in the card; a dataset that has not arrived is named in the card's notice (as `slayerNotice` does) and never said as "no way" or "no place". | As `setupFailed` of 3a; rule 16. |
| D27 | **Evidence is checked as in the other curated tables.** Every row, every destination and every fairy code carries `evidence: [{ page, quote }]`. `validated: true` is allowed only when `evidenceProblems` of `validate.js` (the check of the tables of 3a) finds every quote in the plain text of its saved page, and every leaf of its `req` is named in one of its quotes: a quest by its name, a skill by its name and level, a diary by its area and tier, an item by one of its names, a spellbook by its name, an `unlock` by its `quoted` words. A spell's book and level are checked against its `infobox_spell` row (R1). An item row without destinations needs no quote (its requirement is the item); an item's destinations take their quotes from the item's own page (R2) or from "Unlockable content". | Without it a curator could write any requirement beside `validated: true`; the tables of 3a refuse a quote their page does not hold, and this table can mislead no less. |
| D28 | **A table checked by hand.** A golden table of saved ways and invented accounts gives the status each way must have, worked out by hand from the wiki's words and not from the code: Vardorvis' ways 1, 3 and 4, Sarachnis' way 3, Chaos Elemental's way 1, Barrows by BKR and by Kharyrll, and Phosani's Nightmare by Slepe (task 5). The route tests run it on the fixture pages, and the dry run on the saved pages. | The dry run's own check re-evaluates the methods a view names, so it cannot see a method the route code dropped or a chain it read as a choice; only statuses fixed by hand can. |

### 3.1 Questions for the user

Each has a default that is safe without an answer; the task named builds the default and its report repeats the question.

| # | Question | Default built until answered | Task |
| --- | --- | --- | --- |
| Q1 | May task 2 send these requests to `oldschool.runescape.wiki`, one after another, at most 30 in all (the continuation of an answer the wiki cut off counts as one)? **R1** the `infobox_spell` bucket (`bucket('infobox_spell').select('page_name','page_name_sub','spellbook','json').limit(500).run()`), one request. **R2** the text of 50 pages that say what the transports need (`action=query`, `prop=revisions`, `rvprop=content\|timestamp\|ids`, `rvslots=main`, `redirects=1`): Konar quo Maten, Teleportation, Fairy rings, Spirit tree, Gnome glider, Charter ship, Quetzal Transport System, Minigame Teleport, Lovakengj Minecart Network, Canoe, Balloon transport system, Eagle transport system, Mycelium Transportation System, Wilderness Obelisk, Teleport to House, Portal chamber, Portal nexus, Jewellery box, Slayer ring, Games necklace, Ring of dueling, Skills necklace, Amulet of glory, Combat bracelet, Necklace of passage, Digsite pendant, Burning amulet, Xeric's talisman, Drakan's medallion, Ring of shadows, Pendant of Ates, Kharedst's memoirs, Ardougne cloak, Morytania legs, Explorer's ring, Fremennik sea boots, Desert amulet, Karamja gloves, Kandarin headgear, Western banner, Wilderness sword, Rada's blessing, Royal seed pod, Ectophial, Enchanted lyre, Achievement diary cape, Ancient Magicks, Lunar spellbook, Arceuus spellbook, Standard spellbook — one request (Unlockable content is saved already, task 2). **R3 …** the pages of `travel-pages.json` (built after R2), 50 per request, the same form: about 300 places, Konar's areas and about 660 monster pages, so about 20 requests. Rough size (§3.8, written before this question is asked): R2 about 1.5 MB, R3 on about 12 to 25 MB. Each answer is written to `SAVED\getting-there\data\` as it arrives and logged with its bytes; a batch the cap cuts off is not written. At run time the app's loader then keeps `travel-pages` fresh with a weekly revision check (about 20 small requests) and the text of the pages that changed (D18). | No request. The table's rows, destinations and codes that only a page of R1 or R2 can back ship with `validated: false`, and such a method is `notChecked` in the app (never suggested, never folded as locked): every spell (its book and level come from R1), the fairy ring and every code (the page "Fairy rings"), and every destination "Unlockable content" does not back. The rows and destinations "Unlockable content" backs with a quote (D27) are validated from the copy of it that task 2 saves from the scratch folder. `travel-pages.json` is built without Konar's page. The fixtures of place and monster pages are small pages written for the tests in the shapes of 2.2, under invented titles ("Test Dungeon"). The app's own loader still fetches `travel-pages` at run time; the dry run then has no place pages and says so. | 2, 3, 8 |
| Q2 | These sentences are new (5.3): `ROUTE_SUGGESTED`, `ROUTE_NONE_OPEN`, `ROUTE_LOCKED`, `ROUTE_NOT_CHECKED`, `ROUTE_NOT_VALIDATED`, `ROUTE_NO_DESTINATION`, `ROUTE_ONLY_CONNECTORS`, `ROUTE_CONDITION_NOT_READ`, `ROUTE_RUNES`, `ROUTE_MARKED`, `ROUTE_WIKI`, `ROUTE_NO_SECTION`, `ROUTE_PAGE_NOT_HELD`, `ROUTE_NO_PAGE`, `ROUTE_HINT`, `PLACE_ASSIGNED`, `PLACE_ELSEWHERE`, `PLACE_LOCKED`, `PLACE_NOTE`, `PLACE_TASK_WIDE`, `PLACE_NONE`; and the requirement text of a partial quest, "{quest} (partial completion)", which is also the words of its "I have this". Are the wordings acceptable? | The wordings of 5.3. | 1, 5 |
| Q3 | The card stands below the boss's own card and above the setup, and in the Slayer view below the task card. The places of a task are shown open ones first (a place with a suggested way, then the others the account can enter, each band in the wiki's table order), not strictly in the table's order. Is that right? | As written (D19, 5.6). | 5, 7 |
| Q4 | The brief names "a link to the place on the wiki map". Should a place link into the wiki's map (`maps.runescape.wiki`: the host is added to `EXTERNAL_HOSTS` of `src/main/ipc.js`, and the form of a deep link is checked once), or is the place's wiki page enough (it embeds the map)? | The place's wiki page; no new host (D22). | 7 |

**Answers (the project lead's rulings, final, 2026-10-15).**
- **Q1: approved exactly as the table words it.** R1 (the `infobox_spell` bucket, 1 request), R2 (the 50 named pages, 1 request), R3 (the pages of `travel-pages.json`, 50 per request, about 20 requests); at most 30 requests in all; each answer written to `SAVED\getting-there\data\` as it arrives. The runs of task 2 follow in its order (section 11, "After Q1").
- **Q2: accepted.** Every wording of 5.3, the requirement text "{quest} (partial completion)" (also the words of its "I have this"), and the four sentences the review's fixes added (`ROUTE_NONE_CHECKED`, `ROUTE_NOT_READ`, `PLACE_FROM_OTHER_MONSTERS`, `PLACE_OUTSIDE_WILDERNESS`).
- **Q3: accepted as written** (D19, 5.6).
- **Q4: the place's wiki page is enough; no new host** (D22 stands).

---

## 4. File Structure

`C` = create, `M` = modify. The number is the task.

### 4.1 `src/shared` — pure logic

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/shared/travel/sections.js` | The travel section of a page (`transportSection`), its ways as the wiki writes them: parts, refs and the words between them, the opening condition, the section's closing notes (`parseWays`), the text of a way (`wayText`). | 1 |
| C | `src/shared/travel/places.js` | The places of a task page's location tables (`parseLocationTables`), of a monster page (`parseLocLines`), access from a note (`accessOf`), the key of a place (`placeKey`). | 1 |
| M | `src/shared/bosses/bossPage.js` | Rows gain `locations` from the Location and Minigame columns. | 1 |
| M | `src/shared/requirements/evaluate.js` | Quest state `partial`; `unlock` with `text`. | 1 |
| M | `src/shared/format.js` | `slugOf` (D12): the slug of a place key and of the mark of a partial quest. | 1 |
| C | `src/shared/requirements/reqReason.js` | One requirement as its status and its sentence (D20). | 1 |
| M | `src/shared/bosses/readiness.js` | `hardOf` through `reqReason`. | 1 |
| M | `src/shared/bosses/catalogue.js` | A boss entry carries its `places` (D13). | 5 |
| C | `src/shared/data/transports.json` | The table of transport methods (5.2). | 3 |
| C | `src/shared/data/travel-pages.json` | The titles of the dataset `travel-pages` (generated, 5.2). | 2 |
| M | `src/shared/data/index.js` | `tables.transports`, `tables.travelPages`. | 2, 3 |
| M | `src/shared/data/validate.js` | `reqProblem` knows `partial` and an `unlock` with `text` (1); `validateTravelPages` (2); `validateTransports` (3). | 1, 2, 3 |
| C | `src/shared/travel/transports.js` | The table as ids (`buildTransportIndex`), a link or a code to a method (`resolveRef`), unlock ids (`unlockId`). | 3 |
| C | `src/shared/travel/route.js` | A parsed section with its methods and the steps of D3 (`resolveRoute`), held against an account (`evaluateRoute`). | 5 |
| C | `src/shared/travel/travel.js` | The places of a subject for an account, grouped, banded and with Konar (`buildTravel`), the hint (`travelHint`), the shared parse of the datasets (`buildTravelShared`). | 5 |
| M | `src/shared/setup/reasons.js` | The sentences of 5.3. | 5 |

### 4.2 `src/main`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/main/wiki/travelPages.js` | Loader of `travel-pages`. | 4 |
| M | `src/main/wiki/index.js` | `datasetDefinitions({ travelTitles })`: `DATASETS` and the definition of `travel-pages`. | 4 |
| M | `src/main/engines.js` | `shared.travel`, `travel()`, `SlayerView.travelHint`, boss places. | 6 |
| M | `src/main/ipc.js` | Channels `travelGet` and `accountSetUnlock` and their checks; `accountSetManual` refuses `unlocks`. | 6 |
| M | `src/preload.js` | `travel.get`, `account.setUnlock`. | 6 |
| M | `src/main/sync/accountStore.js` | `setUnlock(accountId, id, have)`; `setManual` leaves `unlocks` alone. | 6 |
| M | `src/main/index.js` | The dataset definitions with the titles (4); the new calls (6). | 4, 6 |
| M | `src/main/smoke.js` | `seededRunProblems` asks for a route of a boss and of the task with a monster picked. | 9 |

### 4.3 `src/renderer`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/renderer/components/gettingThere.js` | The card: places, ways, folds, "I have this"; what a smoke step must see of it (9, as built). | 7, 9 |
| C | `src/renderer/styles/travel.css` | Its styles. | 7 |
| M | `src/renderer/views/bosses.js` | Loads and draws the card on the page of a boss; actions `travel-place`, `travel-have`; its smoke steps look for a way (9). | 7, 9 |
| M | `src/renderer/views/slayer.js` | The same for the task and the monster picked. | 7, 9 |
| M | `src/renderer/index.js` | As built: the handler context's `seen(selector)`, for the smoke steps. | 9 |
| M | `src/renderer/components/taskCard.js` | `taskStrip` draws the hint. | 7 |
| M | `src/renderer/components/fold.js` | `FOLDS` gains `routeLocked`, `placesLocked`, `placesElsewhere`. | 7 |
| M | `src/renderer/datasetLabels.js` | The label of `travel-pages`. | 4 |
| M | `src/renderer/styles/theme.css`, `src/renderer/styles/motion.css` | The place row among the raised surfaces; the opened place row under the acted mark. | 7 |

### 4.4 `scripts`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `scripts/fixtures/cut-travel-fixtures.mjs` | Cuts `test/fixtures/travel/` from the saved data. | 1, 2 |
| C | `scripts/fixtures/travel-stand-ins.mjs` | As built: the pages written for the tests under invented titles that the cutter writes while the answers of Q1 are not saved. | 2 |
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
| C | `test/shared/travel/sections.test.js`, `places.test.js`, `fixtures.test.js`, `transports.test.js`, `route.test.js`, `golden.test.js`, `travel.test.js`, `test/shared/requirements/reqReason.test.js`, `test/shared/data/transports.test.js` | One file per new shared module; `golden.test.js` holds the table of D28. | 1, 3, 5 |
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
//   placeKey (5.4) is a slug of a-z, 0-9 and '-', at most 80 characters, so every place key fits (D12); a test holds
//   every place key of the fixtures against UNLOCK_ID, and the dry run every place key of the saved data.
//   It writes true, or removes the key. Nothing of this work stores false.
// accountStore.setUnlock(accountId, id, have)        have: true | null
//   → the account after the change; null for an account it does not hold. Merges one key; null deletes it.
//   Refuses (throws a TypeError) an id that is no UNLOCK_ID, and a 501st key.
//   As built (task 6): it also refuses a have that is neither true nor null, checks its arguments before it looks
//   the account up, and answers with the same account object, writing and telling nothing, when the mark is
//   already as asked (true and held, or null and not held). A false a file of stage 2a holds is replaced by true.
//   isUnlockId(value) and MAX_UNLOCKS (500) are exported by src/shared/account.js, which the store and the IPC
//   check share.
// accountStore.setManual(accountId, patch)   (stage 2a) leaves manual.unlocks as it is: a patch's `unlocks` is
//   dropped, so only setUnlock writes them. cleanManual still reads them from an account file (revive).
// IPC  'gs:account:setUnlock'  { accountId, id, have }  → manual.unlocks of the account after the change,
//   or null and no change when accountId is not the active account. Checks: a plain object, an account id,
//   an UNLOCK_ID, have true or null.
// IPC  'gs:account:setManual'  refuses a patch that holds `unlocks` (the check fails, nothing is stored). No view
//   sends one; until now it took any key, false and an object of any size, and replaced the whole object.
// IPC  'gs:travel:get'  { activityId, options }  → TravelView | null (no active account)
//   activityId: /^boss:[a-z0-9-]{1,80}$/ or /^slayer:[a-z0-9 ]{1,80}$/; 'slayer:unknown' and 'monster:…' are refused.
//   options: a plain object; options.monster a string of at most 200 characters or absent.
//   As built (task 6): options hold no other key (one is refused), and a monster has at least one character. A
//   failure of engines.travel is logged once per activity id ("Could not work out the way to <id>:") and rethrown.
// preload  window.gearscape.travel.get(activityId, options?)
//          window.gearscape.account.setUnlock(id, have, accountId)
//   As built: travel.get sends { activityId, options: { monster } } with a monster that is a string, else
//   { activityId, options: {} }; setUnlock sends { accountId, id, have } as the page gave them.
// SlayerView (3a 5.8) gains  travelHint: Reason | null   (ROUTE_HINT of the task's first place with a suggestion)
//   As built: the field stands after `task` and before `missing`, null in every state but a task with an activity.
```

### 5.2 Curated tables

```js
// transports.json
// { generatedAt,
//   fairyCodesFrom: { page: 'Fairy rings', revid } | null,   the saved page the codes were read from; null: every code
//                           is notChecked (D10)
//   fairyCodes: [{ code: 'BIP', req: Req|null, validated, evidence, source }],   a code's extra requirement; once
//                           fairyCodesFrom is set, a code not listed has none
//   methods: [Method] }
// Method {
//   id: string,             '<kind>:<lower-case name>', unique: 'spell:barrows teleport', 'item:games necklace',
//                           'system:fairy ring', 'system:spirit tree', 'minigame:minigame teleport', 'poh:portal',
//                           'poh:house', 'other:wilderness obelisk', 'other:mountain guide'
//   kind: 'spell'|'item'|'system'|'minigame'|'poh'|'other',
//   name: string,           as the card shows it ("Barrows Teleport", "Games necklace", "Fairy ring")
//   links: [string],        the link targets the wiki names it by, as the pages write them; compared with the first
//                           letter in any case, '_' as a space, the '#' part dropped. No two rows share one.
//   spellbook: 'Standard'|'Ancient'|'Lunar'|'Arceuus'|null,   a spell's book (D8), else null
//   req: Req,               what it needs, base §9.1 with the forms below; { t: 'all', of: [] } for nothing (a
//                           connector, D3). An item leaf is written { t: 'item', entries: [Entry], names: [string] }
//                           and is given its ids by buildTransportIndex. Entry is the inventory entry of
//                           slayer-required-items.json: { item, except? }.
//   uncharged: [Entry]|null,   found copies that cannot teleport yet (D9)
//   destinations: [Destination]|null,   D11; any kind but 'spell' and 'poh'
//   sharedBase: boolean,    with destinations: every destination needs only req, so a part that names none is
//                           checked on req (D11); false: such a part makes the method notChecked
//   perPlace: boolean,      its unlock leaves are kept per place (D12): 'poh:portal' and 'poh:house' only
//   validated: boolean,     D27: true only when the evidence backs every leaf of req
//   evidence: [{ page, quote }],   the quotes of saved pages that back req (D27); [] for an item row without destinations
//   source: string }        the URL of the page the row was read from
// Destination { name, words: [string], req: Req|null, validated: boolean, evidence: [{ page, quote }], source }
//   req: what this destination needs beyond the row's req: an unlock leaf ('travel:ring-of-shadows:stranglewood'),
//   a quest, a skill, or an item leaf of the tiers of the item that reach it.
// An unlock leaf in transports.json is { t: 'unlock', id, text, quoted }: quoted, the words of its evidence that
//   name it ("used slepey tablet on drakan's medallion"); buildTransportIndex drops quoted.
// As built (task 3): validateTransports holds an unlock id to /^travel:[a-z0-9 :'(),.&-]+$/ (UNLOCK_ID without '@'),
//   at most 200 characters; { t: 'all', of: [] } only as the whole requirement of a row, a destination or a code; a
//   method id as '<kind>:' and lower-case words without '@' (the house rows are 'poh:portal' and 'poh:house'). D27 with
//   pages: the item leaf of an item row needs no quote (its requirement is the item); every other leaf is named when
//   every word of one way of naming it stands in one quote (a quest's name; a skill's name and level; a diary's area and
//   tier; one of an item's names; an unlock's quoted words), compared as evidenceProblems compares, without case and
//   white space. A row, destination or code that says false is named only when it has evidence and all of it holds.
//   Section 13, finding 8: validated: true needs at least one quote, also where the owner needs nothing (a connector,
//   a destination of nothing more) or only what the bucket backs (a spell of no quest); an item row whose requirement
//   is its item alone is the one exception (D27).
// New requirement forms (base §9.1, evaluate.js):
//   { t: 'quest', quest, state: 'partial' }   FINISHED met; NOT_STARTED unmet; IN_PROGRESS or not known: met when
//        manual.unlocks[partialMarkId(quest)] is true ('travel:partial:' + slugOf(quest)), else unknown;
//        text "{quest} (partial completion)". evaluateRoute offers the mark for "I have this" with that text (D10).
//   { t: 'unlock', id, text }                  text: the words a sentence names it by (describeReq); id as before
//
// After Q1 (section 12): fairyCodesFrom is { page: 'Fairy ring', revid: 15366244 } (R2 asked for "Fairy rings",
//   which redirects there) and fairyCodes holds the 18 codes that page gives a requirement of their own;
//   validateTransports(table, { questNames, pages, spells }) takes spells, Map<lower-case spell name,
//   { spellbook, level }> of the infobox_spell bucket (R1): a spell's Magic leaf is named by its bucket row when
//   that row gives its book and that level (bucketSpellbook() reads the bucket's "normal" as Standard); a combat
//   leaf is named by the word "combat" and its level.
//
// travel-pages.json   (generated by scripts/data/build-travel-pages.mjs; never edited by hand)
// { generatedAt, places: [title], monsterPages: [title], konarAreas: [title], goneMonsterPages: [title] }
//   goneMonsterPages (after Q1, section 12): the monster pages the catalogue offers whose saved text (R3) carries
//   the banner Gone in its lead (goneOf, 5.4), and (section 13, finding 5) every other page notInGameOf (5.4) leaves
//   out: {{Deadman permanent}} in the lead, a title that ends "(PvM Arena)" or "(Nightmare Zone)", an infobox id that
//   begins with "override" (a League's copy); NOT_IN_GAME of the script holds each of these but the banners to words
//   of the page's lead ("used for the 2014 and 2015 Clan Cups", "the Nightmare Zone", "accessible during the Raging
//   Echoes League and Demonic Pacts League"), and a page whose lead lacks them stops the build; they stand in no other list, are not asked for, and
//   createSlayerCatalogue({ …, gonePages }) leaves their rows out of every entry (engines.js, dry-run.mjs and
//   validate-slayer.mjs pass the list; build-travel-pages.mjs reads the catalogue without it, as it makes it).
//   The 1,500 counts the three lists asked for. konarAreas is read from the column "Possible locations" of
//   Konar's page, without its row of totals.
//   places: every first link of a Boss page Location or Minigame line and of a task table's location cell;
//   konarAreas: Konar's areas, the links of the column of her locations on her page ([] while it is not saved; as
//   built they stand in this list alone, not in places as well); monsterPages: every monster page of every Slayer
//   entry of the catalogue (what the row "Killing" offers, D18); each list sorted (code-unit order), without
//   repeats, a title written as the wiki keeps it ('_' as a space, the first letter in capitals); at most 1,500
//   titles in all, the three lists together. A title in two lists is asked for once (fetch-getting-there).
```

### 5.3 Reasons

New codes of `CATALOGUE` (amendment new §9.9 "Getting there"). Parameters in `{}` are escaped by the renderer. A list parameter is joined by the catalogue, never by its caller.

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `ROUTE_SUGGESTED` | before, unread? | RULE | info | `before` 0: "The wiki lists this way first, and your account can use it." 1: "The first way on the wiki's list that your account can use. The way listed before it is not known to be open to your account." 2 or more: "The first way on the wiki's list that your account can use. The {before} ways listed before it are not known to be open to your account." With `unread` (section 13, finding 3: the way's words hold a requirement GearScape does not read), "your account can use it" reads "your account can use it as far as GearScape checks it", and the sentence ends "The wiki's words below name a requirement GearScape does not check." |
| `ROUTE_NONE_OPEN` | — | ACCOUNT | warn | "No way the wiki lists is known to be open to your account." |
| `ROUTE_NONE_CHECKED` | — | RULE | info | "GearScape has not yet checked what the ways the wiki lists here need, so it suggests none." In place of `ROUTE_NONE_OPEN` where every way of the route is not checked: the gap is GearScape's own, not the account's (review of 2026-10-15, finding 1). |
| `ROUTE_LOCKED` | n | ACCOUNT | info | 1: "1 more way needs an unlock." 2 or more: "{n} more ways need unlocks." The label of the fold `routeLocked`. |
| `ROUTE_NOT_CHECKED` | — | RULE | info | "GearScape does not know what this way uses, so it is not checked." |
| `ROUTE_NOT_VALIDATED` | method | RULE | info | "GearScape has not checked what {method} needs against the wiki." |
| `ROUTE_OTHER_SPELLING` | method, link | RULE | info | "The wiki links {link} here; GearScape has not checked that it is the page of {method}, so this way is not checked." A link that names a validated row only in another case of a later letter (section 13, finding 4). |
| `ROUTE_UNKNOWN_DESTINATION` | method, place | RULE | info | "GearScape does not know {place} as a destination of {method}, so this way is not checked." The place a way names right after a method with destinations, none of them (section 13, finding 4). |
| `ROUTE_NO_DESTINATION` | method | RULE | info | "GearScape cannot tell which destination of {method} this way uses, so it is not checked." (Section 13, finding 4: it read "The wiki does not say which destination of {method} this way uses, so it is not checked.", false where the wiki names one the table lacks.) |
| `ROUTE_ONLY_CONNECTORS` | methods (list) | RULE | info | "This way names only {methods}, which need nothing; GearScape cannot tell what the rest of the way needs, so it is not checked." |
| `ROUTE_CONDITION_NOT_READ` | — | RULE | info | "GearScape cannot read the condition this way begins with, so it is not checked." |
| `ROUTE_RUNES` | — | RULE | info | "Runes are not checked." |
| `ROUTE_MARKED` | text | ACCOUNT | info | "{text}: you said you have this." |
| `ROUTE_WIKI` | text | WIKI | info | "{text}" — a way, the section's opening words or one of its closing notes, as the wiki writes them (D24). |
| `ROUTE_NO_SECTION` | page | WIKI | info | "The wiki page {page} has no section about getting there." |
| `ROUTE_PAGE_NOT_HELD` | page | RULE | info | "GearScape does not hold the text of the wiki page {page}." |
| `ROUTE_NO_PAGE` | place | RULE | info | "GearScape reads no wiki page about getting to {place}." |
| `ROUTE_NOT_READ` | page | RULE | info | "GearScape cannot read the ways on the wiki page {page}." In place of `ROUTE_NONE_OPEN` where a section about getting there holds no way GearScape reads (the Wilderness page's is a table); the source line stands under it (finding 9). |
| `ROUTE_HINT` | methods (list), place | ACCOUNT | info | "Suggested way to {place}: {methods}." The catalogue joins `methods` (the first open method of each step that is no connector) with ", then ". |
| `PLACE_ASSIGNED` | area, master? | ACCOUNT | info | "{master} assigned this task to {area}. Kills elsewhere do not count." Without a master: "This task was assigned to {area}. Kills elsewhere do not count." |
| `PLACE_ELSEWHERE` | n, area | ACCOUNT | info | 1: "1 more place the wiki lists for this task. Only kills in {area} count." 2 or more: "{n} more places the wiki lists for this task. Only kills in {area} count." The label of the fold `placesElsewhere`. |
| `PLACE_LOCKED` | n | ACCOUNT | info | 1: "1 more place needs an unlock." 2 or more: "{n} more places need unlocks." The label of the fold `placesLocked`. |
| `PLACE_NOTE` | text | WIKI | info | "{text}" — an access-like line of a place's notes that GearScape does not read, as the wiki writes it (D15). |
| `PLACE_TASK_WIDE` | monster | WIKI | info | "The wiki lists these places for the whole task, not for {monster} alone." |
| `PLACE_FROM_OTHER_MONSTERS` | monster | WIKI | info | "The wiki names no place for {monster}. These are the places of the task's other monsters." In place of `PLACE_TASK_WIDE` for a task without a location table, whose places come from its monsters' pages, where the picked monster's own page names none (finding 8). |
| `PLACE_OUTSIDE_WILDERNESS` | n | ACCOUNT | info | 1: "1 more place the wiki lists for this task does not name the Wilderness. Only kills in the Wilderness count for this task." 2 or more: "{n} more places the wiki lists for this task do not name the Wilderness. Only kills in the Wilderness count for this task." The label of the fold `placesElsewhere` on a task from Krystilia (finding 5). |
| `PLACE_NONE` | subject | WIKI | info | "The wiki pages GearScape reads name no place for {subject}." |

Reused as they stand: `REQ_MISSING`, `REQ_NOT_FOUND`, `REQ_UNKNOWN` (through `reqReason`), `KIT_ITEM` with `found: true` ("{item}: found in your synced bank."), `VARIANT_UNCHARGED`.

### 5.4 Parsed wikitext (task 1)

```js
// transportSection(wikitext) → { heading: string, body: string } | null
//   The first heading of level 2 or 3 whose plain text is one of TRAVEL_HEADINGS (without case) or begins with
//   'Getting to ' or 'Travel to ' (as built: Scabarites' level-3 "Travel to Sophanem" begins with neither of the
//   first); body runs to the next heading of the same or a higher level. On stripInert(wikitext).
// parseWays(body, { quests }) → { lead: [ParsedWay], ways: [ParsedWay], notes: [string], access }
//   lead: the paragraphs before the first bullet, and every paragraph of a section without bullets, each read as a way;
//   ways: the bullets with their sub-bullets and steps; notes: the wayText of each paragraph after the last bullet (D2),
//   and (as built) of a paragraph that stands between two lists (Krystilia, Aviansie): it speaks of the ways, and is
//   none of them. A paragraph or a bullet that shows no words (a map template alone) is none.
//   resolveRoute (5.5) makes the intro and the final list of lead and ways. quests: the saved quest names, for a
//   condition that names a quest without a link (D4); without them only links are read.
//   Nothing is cut here: the steps of D3 are made by resolveRoute from the resolved methods.
//   access (section 13, finding 3): { req: Req|'unread', text } | null, the first sentence of the opening paragraphs that
//   says what entering the place takes ("Accessing it requires …", "Access to / Entry to / Entering … requires …"), read
//   by requirementOf; 'unread' where any of it is not read; text its words.
// ParsedWay { index: int,               place in the wiki's order, from 0 (lead and ways each counted on their own)
//             heading: string|null,     the plain text of a level-3 or 4 heading inside the section above it
//             text: string,             wayText of the whole way (D24)
//             condition: Req|'unread'|null,   D4: the opening clause as a requirement; 'unread' when it is in a form
//                                       of D4 that names anything but one requirement; null when there is none
//             parts: [Part],            the bullet (or the lead paragraph), then each sub-bullet and step, in order
//             requires: [{ leaves: [{ req, bare }]|null, choice }] }   (section 13, finding 3) requiresOf of each part:
//                                       every word that begins with "requir", with the levels, quests, diary tiers and
//                                       Combat Achievement tiers its verb names, joined by "and" up to a mark or a word
//                                       of purpose (null: not read); choice: its sentence offers one ("or", "either")
// Part { kind: 'way'|'alt'|'step',      the bullet or paragraph / a sub-bullet ("**") / a numbered step ("*#", "##";
//                                       as built also ":#", which Aviansie writes)
//        refs: [Ref],                   every link and fairy ring code of the part, in order
//        joins: [string],               joins[i]: the plain text between refs[i] and refs[i + 1], lower case (D3)
//        words: string,                 the part's plain text, lower case, for destinations (D11)
//        text: string }                 (section 13, finding 4) the same plain text as the wiki writes it, for the place a
//                                       way names after a method that names none of its destinations
// Ref { kind: 'link', target, label } | { kind: 'code', code }   code: the fairy ring code in capitals
//   Links to File:, Image:, Category: and other namespaces are not refs.
// wayText(wikitext, max = 800) → string   (as built: notes and labels take a smaller max)
//
// parseLocationTables(wikitext, { monsterPages: [title], quests: [string] }) → [PlaceRow], in page order
//   A table counts when a heading of 2.1 stands anywhere in its heading path and its first header is "Location" (as
//   built: "or" would take the three "Location | Safespot" tables under "Safespots"). quests: as accessOf's.
// PlaceRow { page: string|null, label: string, heading: string|null, monsters: [title]|null,
//            facts: { amount: string|null, multicombat: boolean|null, cannon: boolean|null, safespot: boolean|null },
//            access: Req|null, notes: [string] }    D14 to D16; notes: the access-like lines accessOf does not read
//   heading: the innermost heading the table stands under, null when that is a heading of 2.1. A row whose location
//   cell shows nothing is none.
// parseLocLines(wikitext) → [{ name: string|null, page: string|null, label: string, levels: string|null, members: boolean|null }]
//   name (as built): the LocLine's own name parameter, the monster it lists.
// goneOf(wikitext) → boolean   (after Q1, section 12) the page's lead, the words before its first heading, holds the
//   template Gone (any case of its first letter, with or without parameters): the monster is no longer in the game.
// notInGameOf({ title, content }) → 'gone'|'deadman'|'pvm-arena'|'nightmare-zone'|'league'|null   (section 13,
//   finding 5) why a monster page is none a task is done on in the main game: goneOf; {{Deadman permanent}} in its
//   lead; its title ends "(PvM Arena)" or "(Nightmare Zone)"; an id of its infobox begins with "override".
// accessOf(cellWikitext, { quests } = {}) → { req: Req|null, notes: [string] }    D15; each note as wayText, at most 300
//   characters. Section 13, finding 3: a whole line "Requires either N Skill or N Skill (to …)" is any of the levels. quests (as built): the saved quest names; with them a quest of a form must be one of them, and a line
//   that links one is access-like (D15); without them a link is taken as written and that test is not made.
// placeKey({ page, label }) → string       a slug (D12, slugOf of format.js): the page in lower case, every run of
//                                          characters that are no letter or digit one '-', no '-' at either end, at
//                                          most 80 characters; without a page, 'label-' and the label's slug
//
// parseBossPage() rows (2a) gain  locations: [{ page: string|null, label: string, for: [string]|null }]
//   from the column headed "Location" or "Minigame"; [] in a table with neither. for: the names of the row's bosses the
//   line's parenthesis names, null for a line of every boss of the row. A line without a link is a remark of the line
//   above it ("[[Varrock Sewers]]<br/>(Optionally instanced)" is one place); label at most 120 characters.
//
// requiresOf(wikitext, { quests }) → [{ leaves, choice }]; requirementOf(wikitext, { quests }) → Req|null (section 13,
//   finding 3, sections.js): the second reads a clause whole, brackets left out: leaves joined by "or" (an "either"
//   allowed) are one any, such choices joined by "and" one all, a word of purpose may end it.
// reqReason(req, reqCtx) → { status: 'met'|'unmet'|'unknown', have, missing: [Req], reason: Reason }
//   REQ_MET / REQ_NOT_FOUND (an item or coins, isLookedFor) / REQ_MISSING (with have) / REQ_UNKNOWN, as hardOf did.
```

### 5.5 The travel model (tasks 3 and 5)

```js
// buildTransportIndex(table, { index }) → TransportIndex { methods: Map<id, ResolvedMethod>, byLink: Map<key, id>,
//   fairyCodes: Map<code, { req: Req|null, validated: boolean }>, fairyCodesRead: boolean, problems: [string],
//   tabletOf(target) → ResolvedMethod|null }
//   index: the wiki item index; fairyCodesRead: table.fairyCodesFrom is set. key: linkKey(target) (as built, exported):
//   '_' as a space, the '#' part dropped, the first letter in lower case. caseOf(target) (review of 2026-10-15): the one row a link
//   names only in another case of a later letter ("Kharyrll teleport" for "Kharyrll Teleport"); resolveRef reads it as that
//   row with check 'notValidated', and none where two rows differ only in case (a spell and its tablet). tabletOf (as built): the item method D7 makes of
//   a '<…> (tablet)' link without a row, null for the house tablet and a page the item index does not know.
// ResolvedMethod: Method with every item leaf as { t: 'item', anyOf: [itemId], names }, uncharged as [itemId], the
//   quoted words of its unlock leaves dropped, its destinations as { name, words, req, validated } (as built: without
//   their evidence and source, and the row without its evidence), and connector: true when its req asks for nothing (D3).
//   An entry that resolves to nothing is named in problems; a leaf left without ids makes the row unusable and is named:
//   as built the row (or the destination) then resolves as validated: false, so its method is notChecked and never
//   read as an item that was not found.
// resolveRef(tindex, ref, { words, links }) → MethodRef | null       words, links: of the part the ref stands in
//   MethodRef { id, name, kind, req: Req, code: string|null, dest: string|null, runes: boolean, uncharged: [itemId],
//               connector: boolean, perPlace: boolean, check: 'ok'|'notValidated'|'noDestination'|'otherSpelling', link? }
//   (section 13, finding 4) otherSpelling: a validated row a link names only in another case of a later letter (caseOf),
//   with link, the link's title as the wiki writes it; a row caseOf finds that is not validated stays notValidated.
//   route.js gives a noDestination method the place its part names after it (ROUTE_UNKNOWN_DESTINATION), or none.
//   perPlace (as built): the row's unlocks are kept per place, for unlockId. name: the row's, with " to " and the
//   destination's name where one is named ("Ring of shadows to the Stranglewood"); a code keeps the row's name and
//   carries the code in `code`. A destination is named by one of its `words` as a whole word of the part ("scar" is no
//   part of "scarred"), or by a link target of the part; "the first named" (D11) is, as built, the one the part's
//   words name first, a destination named by a link alone after those.
//   A code ref → the fairy ring row with that code's extra requirement; check 'notValidated' while fairyCodesRead is
//   false, or when the code or the row is not validated (D10). A link to '<…> (tablet)' that the item index knows,
//   other than the house tablet, → a made item method 'item:<lower-case target>' (D7). A row with destinations: the
//   first destination named by a link target of the part or one of its words adds its req and its name (D11); with
//   none named, the base req when sharedBase, else check 'noDestination'. A row or a destination with
//   validated: false → check 'notValidated'. Such a method is kept, never dropped: it makes its step notChecked
//   (D6, D7). connector: the method's req, its destination's included, asks for nothing.
// unlockId(leaf, method, placeKey) → string     leaf.id, with '@' + placeKey for a perPlace method
// Place: { key, page, label } and the fields of where it was read: a Boss page line (for), a PlaceRow (heading, monsters,
//   facts, access, notes) or a LocLine (levels, members; monsters: the monster pages that list it).
//
// resolveRoute(parsed, tindex, source) → Route
//   Every ref through resolveRef; then, part by part, the steps of D3 from the methods in order and the joins between
//   them (a fairy ring link next to a code of the same row is the code's one method; a 'step' part starts a step; an
//   'alt' part's methods join the way's first step); then the intro (the lead before the first paragraph that resolves
//   a method), the ways (that paragraph and the rest of the lead, then the bullets, numbered again) and the notes.
//   As built (task 5): the words between two methods are the joins and the labels of the refs that are no method
//   between them; isChoice(words) (exported) is D3's test. A sub-bullet whose own methods make one step joins the way's
//   first step; one that is a chain itself adds its steps after the way's (where the words leave it unclear, a chain
//   is read). A method that an earlier way of the section linked and a later way names again without a link, by its
//   link target as whole words, is a method of that part, placed by its words (the wiki links a page once per
//   section: Vardorvis' fourth way says "the Mountain Guide" that the third linked; D28's line for it needs this); a
//   way's own methods named again inside it are not ("a portal … connected to the Barrows teleport").
// Route { source: { page, section, checkedAt: ms|null } | null, intro: string|null, notes: [string],
//         access: { req: Req|'unread', text } | null,   (section 13, finding 3) parseWays' access
//         ways: [{ index, heading, text, condition: Req|'unread'|null, steps: [{ methods: [MethodRef] }], applied: [Req], unread }] }
//   applied, unread (section 13, finding 3): of the way's requires, a requirement its methods, its condition or the
//   route's access already ask for says nothing; of a way that names one method (no connector, no method GearScape does
//   not know), a level, a quest or a diary tier outside a sentence of a choice is applied, a condition of the way
//   beside its opening one (WayView.condition says the parts not met); anything else makes unread true, and a
//   suggested way that is unread gets ROUTE_SUGGESTED with unread: true.
// evaluateRoute(route, reqCtx, { placeKey }) → RouteView (5.6)
//   reqCtx: reqContext() of setup/context.js (account, owned counts, pool complete). As built: an unlock leaf of a
//   perPlace method is evaluated under unlockId(leaf, method, placeKey). A method that is notChecked carries no lines,
//   no missing and no unlocks (an "I have this" cannot make it known). Of a checked method, `unlocks` holds the marked
//   ones always and the others only while the method is unknown; the mark of a partial quest is offered only while the
//   sync says neither finished nor not started. With only uncharged copies found, the item's line is VARIANT_UNCHARGED
//   (version "uncharged"); the status stays evaluateReq's: unmet with the pool complete, unknown without it.
// emptyRoute(code, params) → RouteView   (as built) the route of a place that says only why there is none.
//
// buildTravelShared({ bossPage, catalogue, slayer, gearTables, slayerTasks, travelPages, tables, index, quests })
//   → TravelShared   (as built: functions in place of the Maps of the draft, so a page or a task is read when first
//                     asked for, and kept; D21 still holds: one per change of the datasets)
//     { tindex, missing: [datasetName],
//       bosses: Map<bossKey, { key, name, strategyPage, places: [Place]|null }>,   the catalogue's places (D13)
//       monsterPlaces: Map<title, [Place]>,             the LocLines of every page travel-pages holds, by title and asked
//       ownRoute(title) → { route } | { notHeld: title } | { noSection: title } | null,   a gear-table or task page;
//                                                       notHeld: held with content null (D1); null: not held at all
//       placeRoute(page) → { route } | { empty: [code, params] } | { missing: true } | { noPage: true },
//       placeAccess(page) → { req, text } | null,       (section 13, finding 3) the access of the page's route; a place
//                                                       is held to it beside its row's access, whichever route it shows,
//                                                       and an 'unread' one is a PLACE_NOTE of the place
//                                                       noPage: a page no list of travel-pages names (ROUTE_NO_PAGE);
//                                                       missing: travel-pages has not arrived
//       listed(title) → boolean,                        the list of travel-pages names the title
//       task(category) → { category, rows: [Place], held, monsterPages: [title], own, specials } | null }
//                                                       rows: parseLocationTables of its task page, each with its key;
//                                                       held: the task page's text is held, or it has none; own: the
//                                                       task page's ownRoute, else that of its special marked own;
//                                                       specials (section 13, finding 7): [{ kind, page }] of the entry
//   buildTravel, section 13, finding 7: in a task's view the first place of a monster's list (picked, or a group of
//   D16) whose monster is a boss of the catalogue, or a special whose page is the monster's ("Vorkath/Strategies"),
//   takes that page's route (the place its words name, else the first), as D1 gives it on the boss's own page.
//   bossPage: only whether boss-pages has arrived (the places are the catalogue's); quests: the saved quest names for
//   parseWays and parseLocationTables, or null (only links are read). A raid mode without a route or a place of its
//   own takes its base raid's (D1, D13).
// buildTravel(shared, { subject, monster, account, reqCtx, task }) → TravelView (5.6)
//   subject: { kind: 'boss', key } | { kind: 'task', category }; task: TaskFacts of 3a (for Konar), or null; Konar's
//   area is read from task.call.location (and its master from task.call.master).
// travelHint(view) → Reason | null     ROUTE_HINT; methods: the first met method of each step that is no connector
//   (as built: a fairy ring named with its code, "Fairy ring BKR"); null when that leaves none
// wikiTitle(text), wikiUrl(page)        (as built) a title as the wiki keeps it; the URL of its page
```

### 5.6 TravelView (what `travel.get` answers)

```js
// TravelView {
//   accountId, subject: { kind: 'boss'|'task', id: activityId, name: string, monster: title|null },
//   notes: [Reason],                 PLACE_ASSIGNED, PLACE_TASK_WIDE, PLACE_NONE, in that order
//                                    (review of 2026-10-15: WILDERNESS_TASK first on a task from Krystilia;
//                                    PLACE_FROM_OTHER_MONSTERS in place of PLACE_TASK_WIDE for a task without a
//                                    table; neither while travel-pages has not arrived)
//   groups: [{ monster: title|null, label: string|null, places: [PlaceView] }],
//                                    D16; one group with monster null where nothing is grouped. Inside a group the
//                                    places stand in bands (Q3): with a suggestion, then the other enterable ones, each
//                                    band in the wiki's order.
//   elsewhere: { places: [PlaceView], reason: Reason } | null,
//                                    D17: on a Konar task the task's other places, wiki order, drawn under the fold
//                                    placesElsewhere labelled with PLACE_ELSEWHERE; null otherwise
//                                    (review of 2026-10-15: every row whose label or page is the area stays
//                                    outside the fold; on a task from Krystilia the places that do not name the
//                                    Wilderness, labelled PLACE_OUTSIDE_WILDERNESS; a task's own section is the
//                                    route of the place its words name by a phrase no other place shares, else
//                                    of the first)
//   lockedPlaces: [PlaceView],       access unmet (D15), wiki order; drawn under the fold placesLocked
//   lockedReason: Reason|null,       PLACE_LOCKED
//   missing: [datasetName],          datasets that have not arrived (D26)
//   loading: [datasetName] }         (after Q1, section 12; set by engines.travel) of `missing`, those whose download
//                                    runs now (the registry's loading(name)): the card says they are still downloading,
//                                    and asks to check the connection only for the others
// PlaceView { key, page: string|null, label: string, wikiUrl: string|null,
//             facts: { amount, multicombat, cannon, safespot },
//             access: [Reason],      lines of an access that is unmet or not known
//             notes: [Reason],       PLACE_NOTE: the access-like note lines that are not read (D15)
//             route: RouteView|null } null while travel-pages has not arrived
// RouteView { source: { page, section, checkedAt } | null,
//             intro: Reason|null,             ROUTE_WIKI
//             notes: [Reason],                ROUTE_WIKI: the section's closing paragraphs (D2)
//             suggested: WayView|null, suggestReason: Reason|null,   ROUTE_SUGGESTED, or ROUTE_NONE_OPEN without a suggestion
//                                             (review of 2026-10-15: ROUTE_NONE_CHECKED where every way is not
//                                             checked, ROUTE_NOT_READ where the section holds no way GearScape reads;
//                                             a route with nothing to open draws its source line under it)
//             others: [WayView],              met (not suggested), unknown, notChecked, wiki order
//             locked: [WayView], lockedReason: Reason|null,          unmet; ROUTE_LOCKED
//             empty: Reason|null }            ROUTE_NO_SECTION, ROUTE_PAGE_NOT_HELD or ROUTE_NO_PAGE; then all lists are empty
// WayView { index, heading: string|null, status: 'met'|'unmet'|'unknown'|'notChecked', text: Reason (ROUTE_WIKI),
//           condition: Reason|null,          reqReason of a read condition (D4) that is not met; null otherwise
//           reasons: [Reason],               for notChecked one of ROUTE_CONDITION_NOT_READ, ROUTE_NOT_VALIDATED,
//                                            ROUTE_OTHER_SPELLING, ROUTE_UNKNOWN_DESTINATION, ROUTE_NO_DESTINATION,
//                                            ROUTE_ONLY_CONNECTORS, ROUTE_NOT_CHECKED (D6; the second and third since section 13)
//           steps: [{ methods: [MethodView] }] }
// MethodView { id, name, kind, code: string|null, status: 'met'|'unmet'|'unknown'|'notChecked', connector: boolean,
//              lines: [Reason], missing: [Req], unlocks: [{ id, text, have: true|null }] }   the unlock leaves an "I have
//              this" can answer, the mark of a partial quest among them (D10); code (as built): a fairy ring's code,
//              which the card shows beside the ring's name
// As built (task 5):
//   - A boss without a place: one place with its name as label and its own route; with a strategy page held without
//     text that place has empty ROUTE_PAGE_NOT_HELD, and notes PLACE_NONE; with neither, no place and PLACE_NONE. A task
//     without a place is drawn the same way. PLACE_NONE (and nothing else) is left out while a dataset the places
//     would be read from has not arrived.
//   - Groups: the rows of the whole task first (monster null, label null; the card calls them "The whole task"), then
//     one group per monster page a row names, in the order of the task's monster pages; a row of several monsters
//     stands in each of their groups, and a group left empty by the fold placesLocked is none.
//   - A picked monster's LocLines are matched to the task's rows by place key, the first row of that key giving facts,
//     access and notes; the place keeps the LocLine's page and label.
//   - Konar: the place whose label, else whose page, equals the area (as areaKey compares them) is the one place; an
//     area no place names is a place of its own, with the area as its page only where the list of travel-pages names
//     it. elsewhere holds the other places of the list in view, in the wiki's order, null when there are none.
//   - PlaceView.key is placeKey (5.4): rows of one page share it ("Taverley Dungeon" and its upper level), as their
//     route and their house portal are one. Task 7 keys the open state by it, so such rows open together.
```

### 5.7 Engines (task 6)

```js
// engines.travel(accountId, { activityId, monster = null }) → TravelView | null
//   null for an account that is not held. A boss activity: its places and routes. A Slayer activity: its places,
//   with the account's task applied (Konar) only when that task is this category. A monster that is no monster page of
//   the task is ignored. Throws only on a fault of the code; the IPC handler logs and rethrows, as setup.get does.
// engines.slayer(accountId) → SlayerView with travelHint (5.1)
// shared.travel is built by buildTravelShared on the first call that needs it after the datasets changed (D21).
//
// As built (task 6):
//   - travel() answers null also for an id that names no subject: a boss the boss table does not have, a category
//     the data does not have or spells otherwise, 'slayer:unknown' and 'monster:…'; nothing is parsed for it. A boss
//     whose row of the table could not be built rejects with the line of its row, as setup() does.
//   - No call waits for the first copy of travel-pages, the largest download and the last one asked for at start:
//     the registry's get(name, { wait: false }) (src/main/wiki/index.js) answers with what it holds now and lets
//     the download run on. Until the copy is held, `missing` names it (D26); the data-status event of its arrival
//     makes the views ask again. The list datasets are waited for as by every view.
//   - The parse is kept under the fetch times of the list datasets and of travel-pages, beside the build of the
//     list datasets it reads (buildShared, which now hands on `bossPage`, the rows of the page Boss). Its input:
//     bossPage, catalogue (the boss entries, with their places), slayer (the catalogue), gearTables, slayerTasks,
//     travelPages (each value, or null), tables { transports, travelPages }, index, and quests: null, because the
//     app holds no list of the wiki's quests: a condition or a note names a quest by its link alone.
//   - reqCtx is reqContext(ctx, { kcOf }) of the account's build: its owned counts, whether its pool is complete,
//     and its marks; no requirement of the table asks whether the account is on task.
//   - slayer()'s hint is travel() for task.activityId without a monster. A failure there costs the view its hint
//     alone: travelHint is null and the fault is logged once per activity id.
//
// After Q1 (section 12):
//   - The registry of src/main/wiki/index.js gains loading(name) → boolean, whether a download of the dataset runs
//     now; travel() answers the view with loading (5.6).
//   - datasetDefinitions({ travelTitles, pauseMs = 0, sleep }) hands loadTravelPages(http, { …, pauseMs, sleep }) a
//     rest between two of its requests (none before the first); src/main/index.js passes TRAVEL_PAGES_PAUSE_MS,
//     1,500 ms. Scripts and tests pass none.
```

### 5.8 Renderer (task 7)

```js
// gettingThere(view: TravelView|null, state, { failed: boolean }) → markup ('' for no view and no failure)
//   state: { open: { [placeKey]: true }, folds: openFolds(...) , now }
// Actions of the Bosses view and the Slayer view (both):
//   'travel-place'  dataset.place (index of the place among the drawn ones) → toggles state.travelOpen[placeKey]
//   'travel-have'   dataset.unlock (an id of a MethodView.unlocks of the view on screen), dataset.have ('yes' | 'undo')
//                   → api.account.setUnlock(id, true | null, view.accountId), then reload
//   'fold'          (global) with name 'routeLocked', 'placesLocked' or 'placesElsewhere'
// Ids: 'travel-place-<i>', 'travel-have-<i>-<j>', 'fold-routeLocked-<i>', 'fold-placesLocked', 'fold-placesElsewhere',
//   so the focus is found again.
// taskStrip(view, now) draws view.travelHint quietly after the facts (.task-strip-hint).
// As built (task 7):
//   - gettingThere(view, { now, open, folds }, { failed }) → markup: open is the view state travelOpen
//     ({ [placeKey]: true }), folds openFolds(state); a view with nothing to say (no note, no place, no fold, nothing
//     missing) draws no card either. The component also exports drawnPlaces(view) (the places of the groups, then a
//     Konar task's other places: the order of <i>; a place that stands in two groups is two rows, one key; the
//     places that need an unlock are drawn without their route and have no index), placeKeyAt(view, index),
//     unlockIds(view) and travelActions(shownOf), the two actions both views spread into theirs, given the function
//     that finds the TravelView on screen (built for the account on screen, of the boss open or of the task's
//     activity).
//   - <j> counts the unlock buttons of a place in one order whatever is open: the suggestion, the other ways, the
//     locked ways, every method's unlocks counted. "I have this" and "Undo" stand beside the unlocks of a method
//     wherever it is drawn, the suggestion included (a mark that opened the suggested way can be taken back there).
//   - The suggestion names, of each step, the methods whose status is met (all of the step where none is), with their
//     lines alone; the wiki's words under it still name the rest.
//   - "Other ways (N)" reads "Wiki notes" where N is 0 and the route has opening words or closing notes; the source
//     line stands at the end of what it opens.
//   - Load: the Bosses view resolves { list, setup, setupFailed } and, while a boss is open, travel and travelFailed;
//     the Slayer view adds them for a task travel.get answers for (an activity 'boss:…' or 'slayer:…' that is not
//     'slayer:unknown'). A travel call that throws is logged ("Getting there for the boss "<key>" could not be
//     loaded:", "… for the Slayer task "<id>" …").
```

### 5.9 Verification (task 9, as built)

```js
// scripts/smoke-profile.mjs
// TRAVEL_STAND_INS { boss: 'vorkath', pages: [[title, fixturePage]] }
//   The travel pages of the seeded profile: the page of every place the seeded run opens, Ungael (the one place of
//   Vorkath, the first row of the list with a setup, whose strategy page has no travel section of D1) and the eight
//   other places of the Blue dragons task's table. Each title takes one of the three place pages of
//   test/fixtures/travel (Test Dungeon, Test Cave, Test Tower, in turn) under its own title, while Q1 is not answered.
// profileRaw() gains travelPageTexts: Map<title, { title, revid, timestamp, content }> of those pages, so the
//   profile's wiki-cache holds travel-pages too (twelve datasets): the app's loader over the list the app ships with,
//   a title without a stand-in being a page the wiki does not have.
//
// src/main/smoke.js
// seededRunProblems({ sync, engines, settings }) → [string]   engines gains travel(id, asked)
//   Also asks engines.travel(id, { activityId: 'boss:<key>' }) for the first row of the list with a setup (the boss
//   the Bosses view's smoke steps open) and engines.travel(id, { activityId, monster }) for the task with the first
//   monster of its row "Killing" that has a page. For each view: "<what> was not answered", "<what> misses <datasets>",
//   "<what> shows no place" (no place drawn and none locked), "<what> shows no way" (no place drawn with a way),
//   "<what>: the place "<label>" has no route, though the seeded profile holds its page" (a place drawn with a route
//   null or empty: the profile holds the page of every place of these two views), "<what>: the suggested way at
//   "<label>" is not open" (the way is not met, or a step of it that holds a method that is no connector holds no met
//   one); and "the seeded Slayer task has no monster to pick". <what>: 'Getting there of the boss "<name>"', 'Getting
//   there of the Slayer task "<name>" with "<monster>" picked'.
//   The check of task 8 (travelCheck, which reads the table and the item rows from files) cannot run in the app:
//   smoke.js imports nothing. test/scripts/smokeProfile.test.js runs it on the same two views of the profile.
//
// src/renderer/components/gettingThere.js
// SMOKE_WAY_SELECTOR = '.travel-card .travel-place .travel-suggested, .travel-card .travel-place .travel-others .travel-way'
// smokeNoWay(where)        console.error('The smoke steps of Getting there failed: <where> shows no way')
// smokeSeesWay(ctx, where) smokeNoWay(where) unless ctx.seen(SMOKE_WAY_SELECTOR) is true
//
// src/renderer/index.js: the handler context gains seen(selector) → boolean, whether the view on screen holds such an
//   element (it only reads). The Bosses view's smoke steps (travelSmoke) log smokeNoWay where the open boss draws no
//   place with its route, and smokeSeesWay once the first place is opened; the Slayer view's the same once the first
//   monster is picked. where: 'the page of the boss "<name>"', 'the Slayer view with "<monster>" picked'.
```

---

## 6. Review Focus

The failure modes a user of this work would meet. Each is pinned to the task that must test it.

| # | Failure | Task | Test that must exist |
| --- | --- | --- | --- |
| R1 | A way the account cannot use is suggested: a spell without its book's quest or level, a fairy ring without the staff and the diary, a tablet that is not in the bank, a spirit tree the player may not have grown, a chain whose later step needs nothing. | 3, 5, 8 | `route: an Ancient spell without Desert Treasure I is unmet and never suggested`; `route: a fairy ring needs the staff unless the elite Lumbridge & Draynor Diary is done`; `route: Sarachnis' player-grown spirit tree names no destination and is not checked`; `transports: the spirit tree at Port Sarim asks for 83 Farming and a planted tree, and is not validated while the page Spirit tree is not saved`; `golden: the ways of D28 for two accounts`; the dry run prints "travel suggested ways not open: 0" |
| R2 | A way is suggested on a guess: a house portal, a quest that is not synced, a bank that is not known, a quest in progress for a partial completion, a one-time unlock of an item that is found. | 1, 3, 5 | `evaluate: a partial quest is met when finished and unmet when not started; in progress or not known it is unknown, and met with its mark`; `route: an unknown way is never suggested and never folded as locked`; `route: with the bank not known an item way is unknown, not "not found"`; `route: the ring of shadows to the Stranglewood, found and not marked, is unknown with I have this and never suggested`; `route: Drakan's medallion to Slepe, found and not marked, is unknown with I have this and never suggested` |
| R3 | Unknown turned into no: an account without the exporter sees every quest way as "needs unlocks". | 5 | `route: without a quests section a spell with a quest is unknown and stays in Other ways` |
| R4 | The order is GearScape's: a way the wiki lists later is suggested while an earlier one is open, or a time or distance appears. | 5, 7 | `route: the suggestion is the first open way in the wiki's order`; `route: every list keeps the wiki's order`; `gettingThere: shows no time, distance or rank that GearScape computed` |
| R5 | The wiki's words are lost: the fairy ring code disappears, a link shows its target and not its label, a footnote or a map template shows as text, a section's closing paragraph is dropped. | 1, 5 | `wayText: a fairy ring code survives`; `wayText: a link reads as its label, files, maps, footnotes and prices are dropped`; `wayText: caps at 800 characters at a word`; `parseWays: the paragraphs after the last bullet are the notes`; `route: the closing paragraphs of a section are its notes` |
| R6 | A chain read as a choice, or a choice read as a chain. | 1, 5 | `parseWays: keeps every ref of a part in order with the words between each two`; `route: Barrows' Kharyrll way needs Kharyrll Teleport, and the swamp boaty alone does not open it`; `route: Barrows' BKR way needs the fairy ring`; `route: Vardorvis' ways 3 and 4 need the talisman and the blessing, and the minecart opens neither`; `route: methods joined by or, a slash or a list comma are one step`; `route: a join with "then" or "from there" makes two steps even with an "or" in it`; `route: numbered steps are steps, and a sub-bullet adds a choice to the first step`; `route: a way of connectors only is not checked with ROUTE_ONLY_CONNECTORS` |
| R7 | A place the account cannot enter is shown as open, or one it can enter is folded. | 1, 5 | `accessOf: reads a whole line in the forms of D15, and nothing else`; `accessOf: a line with "or" or "either" is not read and is a note`; `accessOf: "Must have started [[Desert Treasure I]]" is a note, not a requirement`; `travel: Jormungand's Prison without The Fremennik Exiles is folded with what it misses`; `travel: Taverley Dungeon's upper level stays in the list with its dusty key note`; `travel: an unread access note is a PLACE_NOTE` |
| R8 | Konar's area is ignored, or the other places stand in the list. | 5, 6 | `travel: a Konar task shows its area alone with PLACE_ASSIGNED, and the other places behind PLACE_ELSEWHERE`; `travel: an area no row names is a place of its own`; `engines: Konar's area counts only on that task` |
| R9 | A picked monster shows another monster's places, the task's places without saying so, or the task's places where its own page names its own. | 1, 5 | `parseLocationTables: rows under a monster's heading are that monster's`; `travel: a picked monster without rows of its own shows its own page's places, with the facts of the matching rows`; `travel: a picked monster with neither rows nor LocLines shows the task's places with PLACE_TASK_WIDE`; `travel: a task without a table shows the monster pages' places` |
| R10 | "I have this" reaches another account, takes an id the page made up, stores false, or grows without bound; or another call writes `manual.unlocks`. | 1, 6, 7 | `ipc: account:setUnlock refuses another account, an id that is no UNLOCK_ID and a have that is not true or null`; `ipc: account:setManual refuses a patch with unlocks and stores nothing`; `accountStore: setUnlock merges one key, null removes it, a 501st key is refused`; `accountStore: setManual leaves manual.unlocks as it is`; `placeKey: a slug inside UNLOCK_ID for every place of the fixtures`; `gettingThere: I have this sends an id of the view on screen and its account` |
| R11 | A sentence says "you own", or a sentence is composed outside the catalogue. | 5, 7 | `reasons: the new sentences read as 5.3` (ROUTE_HINT joins its list itself); the existing `shell` check for "you own"; `gettingThere: every sentence is a reason line` |
| R12 | Data that has not arrived, or a page GearScape does not hold, is said as "no way" or "no place". | 5, 6, 7 | `travel: without travel-pages a place has no route and the view names the dataset`; `travel: a strategy page held without text gives the place's route, or ROUTE_PAGE_NOT_HELD, never ROUTE_NO_SECTION`; `gettingThere: a missing dataset is a notice, not ROUTE_NO_PAGE` |
| R13 | A wiki text or an area name reaches the page unescaped, or is of any length. | 1, 5, 7 | `gettingThere: hostile names and texts are escaped`; `places: a label is at most 120 characters`; `travel: an area is tidied like a task name` |
| R14 | The page of a boss or the Slayer view breaks when Getting there fails. | 7 | `bosses view: a travel call that throws leaves the setup and shows the notice`; the same for the Slayer view |
| R15 | Uncharged jewellery counts as a way to teleport. | 3, 5 | `route: an uncharged glory alone is unmet with VARIANT_UNCHARGED` |
| R16 | The table drifts from the wiki: a row no saved way names, a link no row resolves without anyone noticing, a requirement its page does not back. | 3 | `validate-transports: a row no way names is a problem`; `… a destination no way names is a problem`; `… lists the transport-like links no row resolves`; `… a spell's level and book differ from the bucket`; `… a quote that is not on its page is a problem`; `… a validated row whose quotes do not name a leaf of its req is a problem`; `… validated true with a problem is refused` |
| R17 | A place or a boss with a location in the data shows none. | 5, 8 | `travel: every Boss page line of a boss is a place`; `travel: a raid mode without a route of its own takes its base raid's places and route`; the dry run prints "travel subjects without a place the data has: 0" |
| R18 | A test, a smoke run, the dry run or a dev script talks to the wiki unasked, or beyond what the user agreed to. | 2, 8, 9 | `fetch-getting-there: sends nothing without --yes`; `… sends no 31st request over two runs, and writes nothing of a batch the cap cuts off`; `… refuses an answer in which an asked title has no revision and is not missing`; the seeded smoke pass reports zero outbound requests; the dry run prints "requests attempted: 0" |
| R19 | The view animates on a reload after "I have this" or a fold, or loses the keyboard focus. | 7 | `gettingThere: every control has an id`; `motion: the place row opens under the acted mark only`; the existing motion tests |
| R20 | The boss list's sentences change because `hardOf` moved. | 1 | the existing `readiness` tests, unchanged; `reqReason: gives what hardOf gave` |
| R21 | A condition the wiki writes at the start of a way is lost, or the suggested way's words are not on screen where the user acts. | 1, 5, 7 | `parseWays: reads the opening conditions of D4`; `route: Chaos Elemental without the hard Wilderness Diary is not suggested, and with it the way is met`; `route: an opening condition it cannot read makes the way not checked`; `gettingThere: a boss with one place shows the suggestion, its reason, the way's own words under it and the two controls` |
| R22 | A method drops out of a step, so the rest of the step decides: a row that is not validated, a fairy ring code without its page. | 3, 5, 8 | `resolveRef: a row that is not validated resolves with check notValidated`; `route: a row not validated keeps its step not checked with ROUTE_NOT_VALIDATED`; `route: a code without the page Fairy rings is not checked`; the dry run's check of a dropped method |
| R23 | The route code is checked only against itself: the tests and the dry run re-evaluate what the view says. | 5, 8 | `golden: the ways of D28 for two accounts`; `dry run: the golden table fails when a status differs`; `dry run: the travel check fails on each of its conditions` (a dropped Kharyrll Teleport among them) |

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
- Modify: `src/shared/bosses/bossPage.js`, `src/shared/requirements/evaluate.js`, `src/shared/bosses/readiness.js`, `src/shared/data/validate.js` (`reqProblem`: `partial`, `unlock.text`), `src/shared/format.js` (`slugOf`)
- Test: `test/shared/travel/sections.test.js`, `test/shared/travel/places.test.js`, `test/shared/travel/fixtures.test.js`, `test/shared/requirements/reqReason.test.js`, `test/shared/requirements/evaluate.test.js`, `test/shared/bosses/bossPage.test.js`, `test/shared/bosses/readiness.test.js`, `test/shared/data/curated.test.js`
- As built: `scripts/data/saved.mjs` hands on the four answers of the gear pages whole (`fetched.gearPages`), for the cutter, and `test/shared/setup/fixtures.test.js` says so; the test of `reqProblem` stands beside the other `hardOverride` checks in `test/shared/data/bossKeys.test.js` (no validator of `curated.test.js` reads a requirement through `reqProblem`), and its new wording is brought into `slayerTables.test.js`; `slugOf` is tested in `test/shared/format.test.js`. `readiness.test.js` is unchanged (R20).

**Interfaces**
- Consumes: `wikiTables` (bosses/wikiTable.js), `topLevel`, `findTemplates`, `plainText`, `stripInert`, `headingPathAt` (setup/wikitext.js), `evaluateReq`, `describeReq`.
- Produces: 5.4.

**Behaviour**
1. **The fixtures.** `cut-travel-fixtures.mjs --saved <dir> [--out <dir>]` writes `test/fixtures/travel/` deterministically (a second run changes no byte): `strategy-pages.json`, a MediaWiki answer in the fetched shape with these pages whole: Barrows/Strategies (14 bullets, "**", the ways by BKR and by Kharyrll), King Black Dragon/Strategies (numbered steps, "Games necklace and Wilderness Obelisk"), Callisto/Strategies, Corporeal Beast/Strategies (prose), Abyssal Sire/Strategies (prose with a code), Cerberus/Strategies (prose, no method in the first paragraph), Chaos Elemental/Strategies (an opening condition), Demonic gorilla/Strategies, Kalphite Queen/Strategies, Zalcano/Strategies (a table, a `LocLine`, a house tablet with a scroll of redirection), Vardorvis/Strategies (the ring of shadows, chains by "From there", closing paragraphs), Sarachnis/Strategies (a slash, a player-grown spirit tree), Phosani's Nightmare/Strategies (Slepe), Royal Titans/Strategies (the spirit tree at Port Sarim), Slayer task/Drakes, Slayer task/Dark beast (`LocLine`s); `task-pages.json`, the same shape, with Slayer task/Hellhounds (rows whose location cell begins with words, notes with "Requires 76 [[Sailing]]"), Slayer task/Elves (`rowspan`), Slayer task/Lizardmen (headings per monster), Slayer task/Kalphites, Slayer task/Pyrefiends (the Smoke Dungeon's "Must have started [[Desert Treasure I]]"); and `README.md` (what each file is, from which saved file, that nothing in it is account data). The task pages of `test/fixtures/slayer/task-pages.json` (Blue dragons among them, with its dusty key note, and Basilisks, with its access by quest and pin titles: as built it is read there and not copied), the six golden pages with a section and `test/fixtures/setup/boss.wiki.txt` are used as they are. `test/shared/travel/data.js` loads them as `{ title, revid, timestamp, content }`, frozen.
2. **`transportSection` and `parseWays`** as 5.4 and D1, D2, D4, D24. First every `[[File:…]]` and `[[Image:…]]` is taken out whole, also one whose caption runs over several lines and holds bullets of its own (Barrows writes four bullets into the caption of its map), and every table (`{|` … `|}`). Then: a way is a line that begins with `*` or `#`; a line that begins with `**` (and not `*#`) is a sub-bullet of the way above (a part `alt`); `*#` and `##` lines are numbered steps of the way above (parts `step`); a line that is no bullet and follows a bullet without a blank line between belongs to the part above (Barrows' "'''Note:''' …"). The paragraphs before the first bullet, and every paragraph of a section without bullets, are the section's `lead`, each read as a way; which of them is the intro is decided in task 5 with the table (`resolveRoute`, 5.5), since only the table knows whether a paragraph names a method. The paragraphs after the last bullet, after a blank line, are the section's `notes`. Each part keeps its refs in order (a link's label for the text and its target for resolution), the plain text between each two (`joins`) and its own plain text (`words`); nothing is cut here (D3 is task 5's). The opening condition (D4) is read from the first part: its clause up to the first comma, in the four forms of D4, a quest by its link or by a name of `options.quests`, a diary as its area and tier, a skill as its level; in a form of D4 but not one requirement, it is `'unread'`.
3. **`wayText`** as D24: `{{Fairycode|X}}` → X in capitals, `{{SCP|Skill|N…}}` → "N Skill", every other template, `[[File:…]]`, `<ref>…</ref>` and `<gallery>…</gallery>` dropped; then `plainText`; at most 800 characters, cut at the last space before the limit, with "…".
4. **The Boss page.** `parseBossPage` rows gain `locations` (5.4, D13): the column whose header's plain text is "Location" or "Minigame"; the cell is cut at `<br>` into lines; a line's page is its first link that is no file, its label `plainText` without footnotes and the `{{SCP|…}}` icon; `for` lists the row's names (as `names` holds them) that the line's text names in parentheses. No other field changes; tests that compare whole rows are brought in line.
5. **Task tables** (`parseLocationTables`, D14 to D16): a table counts when a heading of 2.1 stands in its heading path and its first header is "Location" (as built; "ends in … or" took the three "Location | Safespot" tables under "Safespots" and left none out). A map template over several lines whose lines begin with a bar is made one line first, so it stays one cell. Columns are found by header ("Location", "Amount" or "Spawns", "Multicombat", "Cannonable", "Safespottable", "Notes"), so a missing column is `null`. A row without a link in its location cell keeps `page: null` and its label. `monsters`: as D16, the names compared with the task's monster pages after lower-casing and dropping a final "s" of both. The label is at most 120 characters. `access` and `notes` are `accessOf` of the Notes cell.
6. **`parseLocLines`**: every `{{LocLine …}}` of the page (named parameters `name`, `location`, `levels`, `members`); `location` is read like a location cell.
7. **`accessOf`** (D15): the note's lines (cut at `<br>` and at list items). A line is read only when the whole line, without a final full stop, is one of the forms of D15 and holds neither "or" nor "either" as a word: the first form gives `{ t: 'quest', quest, state: 'completed' | 'partial' }`, the second a skill requirement; several read lines → `all`; none → `null`. A line that is not read and holds an access word of D15 is kept in `notes` as its `wayText`; other lines (advice: "Safespot by the two stalagmites …") are left out. "Only available after starting [[X]] and until …" is not read; it is a note. `placeKey` makes its slug with `slugOf` of `format.js`.
8. **The requirement forms** of 5.2 in `evaluate.js` and `reqProblem`; `describeReq` of an `unlock` with `text` is that text; a `partial` quest reads its mark `partialMarkId(quest)` (exported by `evaluate.js`) from `manual.unlocks` as D10 says, and is described "{quest} (partial completion)".
9. **`reqReason`** is `hardOf`'s mapping, moved; `readiness.js` calls it. The boss list says the same sentences as before.

**Tests to write first**
- `travel fixtures: the pages are whole and hold no account data` — every page of the two answers has text; no JSON key `rsn`, `accountHash`, `bank` or `inventory` at any depth; the folder stays under 700 kB (measured after the cut, the figure in the README).
- `transportSection: finds "Transportation" on every strategy page of the fixtures and nothing on K'ril Tsutsaroth's` (a golden page without one); `… stops at the next heading of its level`; `… reads "Getting to Ynysdail" and a level-3 "Travel to Sophanem"` (small strings).
- `parseWays: Barrows' ways are its nine bullets in order, and the bullets of its map's caption are none`; `… a sub-bullet joins the way above as an alt part, and so does a line that is no bullet`; `… King Black Dragon's numbered steps are step parts of one way`; `… keeps every ref of a part in order with the words between each two` (Barrows' Kharyrll way: Kharyrll Teleport, Desert Treasure I, Canifis, Myreque Hideout, Swamp Boaty, Mort'ton, with their joins); `… cuts nothing at "then"`; `… the paragraphs before the first bullet are the lead, and every paragraph of a section without bullets`; `… the paragraphs after the last bullet are the notes` (Vardorvis); `… reads the opening conditions of D4` (Chaos Elemental's hard Wilderness Diary, Barrows' 50 Agility, "After the completion of Monkey Madness II" by the quest's plain name, "With 90 [[Magic]]"); `… an opening clause naming two quests with "or" is unread, and a condition inside a sentence is none` (Barrows' "which requires 83 Magic"); `… ways keep the wiki's order and index`; `… a link to a file or a category is no ref`; `… a code ref is in capitals`; `… a table in the section is not read` (Zalcano).
- `wayText: a fairy ring code survives`; `wayText: a link reads as its label, files, maps, footnotes and prices are dropped`; `wayText: caps at 800 characters at a word`.
- `parseBossPage: Barrows is the place of the six brothers`; `… "Varrock Sewers (Optionally instanced)" is the label, Varrock Sewers the page`; `… Skeletal Tomb is Calvar'ion's and Vet'ion's Rest Vet'ion's`; `… a minigame boss takes its Minigame cell`; `… a raid has no location`; `… every other field is as before`.
- `parseLocationTables: Hellhounds has 11 rows, and "Wilderness (Level 49-55), near the Resource Area" is the label of the page Resource Area`; `… a location cell without a link keeps its label and has no page` (a small string); `… the Basilisks' prison rows need The Fremennik Exiles`; `… rows under a monster's heading are that monster's` (Lizardmen); `… a row whose amount links a monster page is that monster's`; `… Yes and No are true and false, anything else null`; `… a label is at most 120 characters`; `… the access-like lines of a note that are not read are the row's notes` (Blue dragons).
- `parseLocLines: Dark beasts are in Iorwerth Dungeon and the Mourner Tunnels`; `… Zalcano's label is "Volcanic caverns beneath Prifddinas" with the page Prifddinas`.
- `accessOf: reads a whole line in the forms of D15, and nothing else`; `… partial completion is the state partial`; `… two lines are both asked for`; `… a line with "or" or "either" is not read and is a note` (Blue dragons' "Requires level 70 [[Agility]] for a shortcut or a [[dusty key]]"); `… "Must have started [[Desert Treasure I]]" is a note, not a requirement` (Pyrefiends); `… advice is no note`.
- `placeKey: a slug inside UNLOCK_ID for every place of the fixtures`; `… a label without a page is 'label-' and its slug`.
- `evaluate: a partial quest is met when finished and unmet when not started; in progress or not known it is unknown, and met with its mark`; `… a mark does not make a quest that is not started met`; `… an unlock with text is named by its text`.
- `reqReason: gives what hardOf gave` — for each kind of requirement and each status, the same reason as the readiness test fixtures expect.
- `validate: a partial quest and an unlock with text are well formed`.

**Acceptance**
```
node scripts/fixtures/cut-travel-fixtures.mjs --saved E:\Koding\gearscape-saved-2a   → a second run leaves `git status` unchanged
node scripts/data/check-parsers.mjs --saved E:\Koding\gearscape-saved-2a             → OK
```
The report gives the counts `parseWays` and `parseLocationTables` find over the whole saved data (sections, ways, parts, refs, ways with an opening condition read and unread, sections with closing notes; tables, rows, rows with a page, rows with access read, rows with access-like notes that are not read, rows for a monster), beside the figures of section 2.

**Commit.** `feat: read the wiki's ways of getting there and the places of a boss, a Slayer task and a monster`

---

### Task 2 — The wiki data of Getting there

Asks Q1 first, once the budget of D18 is written into §3.8 of the amendment (behaviour 0). Without a yes in the chat, it builds the default of Q1 and says so.

**Files**
- Outside the repository: `SAVED\getting-there\data\`, `SAVED\getting-there\scripts\`
- Create: `scripts/data/fetch-getting-there.mjs`, `scripts/data/build-travel-pages.mjs`, `src/shared/data/travel-pages.json`
- Modify: `scripts/data/saved.mjs`, `scripts/fixtures/cut-travel-fixtures.mjs`, `src/shared/data/index.js`, `src/shared/data/validate.js` (`validateTravelPages`), `test/fixtures/travel/*`, `test/fixtures/travel/README.md`, the amendment (§3.8 "Travel pages": the budget before Q1, the measured bytes after)
- Test: `test/scripts/fetchGettingThere.test.js`, `test/scripts/buildTravelPages.test.js`, `test/shared/travel/fixtures.test.js`, `test/shared/data/curated.test.js`, `test/shared/setup/fixtures.test.js` (the fields of `loadSaved`)
- As built: `scripts/fixtures/travel-stand-ins.mjs` (the pages of Q1's default, which the cutter writes) and `test/shared/travel/data.js` (`placePages`, `travelMonsterPages`, `sourcePages`, `spellRows` and their title lists).

**Interfaces**
- Consumes: task 1's readers; `createSlayerCatalogue` (3a) for which entries have a task table and which monster pages each entry offers.
- Produces: `loadSaved()` fields `unlockable` (text), `bucketDefs` (the saved schemas; as built a `Map<bucket, { title, timestamp, fields }>` keyed by the name a query gives the bucket, "Bucket:Infobox spell" as `infobox_spell`), and, each `null` until saved, `spellRows`, `travelSources` (`Map<title, page>` of the pages of R2, a page also under every title the wiki normalised or redirected to it, as `itemPages` of 3a), `travelPageTexts` (the same shape, of R3 on) and `travelRequests` (the log of behaviour 2); as built also `fetched.travelSources` and `fetched.travelPages`, the answers as fetched, for the cutter; `tables.travelPages`. `sourcePages` (the docs pages of 3a, "Slayer equipment" among them, which `validate-slayer.mjs` reads) stays as it is.

**Behaviour**
0. **The budget first.** Before Q1 is asked, §3.8 of the amendment gets the requests of Q1 and their rough size beside §3.7's 9.1 MB: R1 small; R2 about 1.5 MB (50 pages at the 26 kB mean of the 155 saved strategy pages); R3 on about 12 to 25 MB for the first load (about 300 place pages at that mean, the large ones above it, and about 660 monster pages at 7 to 20 kB, from the 7 kB mean of the saved task pages up); at most 30 requests in all; then at run time the loader's weekly revision check (about 20 small requests) and the text of the pages that changed (D18). The figures are marked rough; behaviour 6 puts the measured ones in their place.
1. **Copies.** Copy into `SAVED\getting-there\data\` the scratch files `progress-research-7k2\unlockable.wiki` (54,284 bytes) and `wiki-research-7f3a\bucket_defs.json` (16,909 bytes), and into `SAVED\getting-there\scripts\` the measurement scripts of section 2 (`…\scratchpad\getting-there\*.mjs`). Check every size. If the scratch folder or a file is gone, stop and report which; do not fetch it again.
2. **`fetch-getting-there.mjs --saved <dir> --step sources|pages [--yes]`.** Without `--yes` it prints the requests it would send (URL, number of titles) and sends nothing. `--step sources` sends R1 and R2 of Q1 and writes `spells_0.json` and `sources_0.json`; `--step pages` reads `src/shared/data/travel-pages.json` and sends R3 onwards, 50 titles per request in the order of the list (places, then Konar's areas, then monster pages), writing `pages_0.json`, `pages_1.json`, …. Requests are serial. Every request sent is logged in `requests.json` of the data folder (URL form, titles, bytes of the answer, time), and its bytes are printed. The cap of Q1 holds over every run: the script sends no request while the log holds 30, and stops before the 31st. An answer with a `continue` key is followed by its continuation, which counts in the cap, and the batch is written as one file only once it is whole; a batch the cap cuts off is not written, and the run says so. An answer with an `error` field or an HTTP error stops the run without a retry and with the file of that answer not written, and so does an answer in which an asked title has neither revisions nor `missing` (a cut-off answer). A file that exists is not asked for again. The User-Agent is the one of rule 3; curl is not used (no URL globbing): the script uses Node's `fetch` with the URL built by `pagesUrl` and `bucketUrl` of `src/main/wiki/api.js`.
3. **`build-travel-pages.mjs --saved <dir>`** writes `src/shared/data/travel-pages.json` (5.2) from: the Boss page (`locations` of every row), every task page (saved task pages and the task pages among the gear-table pages, `parseLocationTables`), Konar's page when `travelSources` holds it (the links of the column of her locations; its report says how many it found, and none when the page is not saved), and every monster page the catalogue of 3a gives a Slayer entry (the pages of the row "Killing", D18). Sorted, without repeats, `generatedAt` the day of the run. It prints the counts, and how many monster pages belong to entries with and without a task table. A second run on the same data changes no byte but `generatedAt`; with `--check` it compares and exits 1 on a difference without writing.
4. **`validateTravelPages(list)`**: three lists of unique non-empty titles, at most 1,500 in all; the curated test runs it.
5. **Fixtures.** Once the pages are saved, the cutter adds to `test/fixtures/travel/`: `place-pages.json` (a MediaWiki answer of these places: Taverley Dungeon, Fremennik Slayer Dungeon, Slayer Tower, Catacombs of Kourend, Kalphite Lair, Karuulm Slayer Dungeon, God Wars Dungeon, Stronghold Slayer Cave, Jormungand's Prison, Waterbirth Island Dungeon, Ungael, and every place of the Blue dragons task of `test/fixtures/slayer/task-pages.json`), `monster-pages.json` (Cockatrice and the other monster pages of its category, Rockslug, Killerwatt, and Baby blue dragon and Brutal blue dragon of the Blue dragons task, which has a table), `spells.json` (the bucket rows of the spells the strategy fixtures name), `sources.json` (Unlockable content, Fairy rings, Spirit tree, Gnome glider, Minigame Teleport, Konar quo Maten, Ring of shadows, Drakan's medallion, Xeric's talisman, Rada's blessing). Without Q1: the same files with pages written for the tests under invented titles ("Test Dungeon", "Test Cave", "Testmonster", "Test ring"), in the shapes of 2.2, and the README says so; `sources.json` then holds the saved Unlockable content and invented pages for the rest.
6. **The measured budget.** After the requests, §3.8 gets the bytes of every answer from the log in place of the rough figures.

**Tests to write first**
- `fetch-getting-there: sends nothing without --yes, and prints the requests`; `… sends R1 and R2 for --step sources, in that order, one at a time`; `… asks for 50 titles per request in the list's order for --step pages`; `… stops at an answer with an error and writes nothing of it`; `… follows a continuation, counts it, and writes the batch once it is whole`; `… sends no 31st request over two runs, and writes nothing of a batch the cap cuts off`; `… refuses an answer in which an asked title has no revision and is not missing`; `… logs and prints the bytes of every answer`; `… asks for no file that exists`; `… uses the User-Agent of the plan` — with a fake fetch that records requests.
- `build-travel-pages: lists the places of the Boss page and of the task tables, and every monster page of the catalogue's entries` — on the fixtures; `… sorted and without repeats`; `… --check exits 1 on a difference`.
- `validate: travel-pages holds three lists of unique titles, at most 1,500`.
- `travel fixtures: place pages and monster pages have their sections` — every place page has a section `transportSection` finds; every monster page at least one `LocLine`.
- `saved: sourcePages stays the docs pages of 3a, and travelSources and travelPageTexts are null until saved`.

**Acceptance**
```
node scripts/data/fetch-getting-there.mjs --saved E:\Koding\gearscape-saved-2a --step sources         → prints, sends nothing
node scripts/data/fetch-getting-there.mjs --saved E:\Koding\gearscape-saved-2a --step sources --yes   → only after the user's yes
node scripts/data/build-travel-pages.mjs --saved E:\Koding\gearscape-saved-2a
node scripts/data/fetch-getting-there.mjs --saved E:\Koding\gearscape-saved-2a --step pages --yes     → only after the user's yes
node scripts/data/build-travel-pages.mjs --saved E:\Koding\gearscape-saved-2a --check                  → 0
node scripts/fixtures/cut-travel-fixtures.mjs --saved E:\Koding\gearscape-saved-2a                     → a second run changes nothing
```
The report names every request sent (URL form, titles, bytes of the answer, continuations), the total against the cap and against the rough budget of §3.8, the sizes of the copies and of the fixture folder, the counts of `travel-pages.json`, and how many of the fetched place pages have a travel section and how many monster pages have `LocLine`s.

**As built (2026-10-14).** Q1 has not been asked yet: §3.8 holds the rough budget, and no request was sent (the log of the saved data does not exist). Behaviours 2, 6 and the fetching half of 5 wait for the user's yes; everything else is built on Q1's default.
- Copies: `unlockable.wiki` (54,284 bytes) and `bucket_defs.json` (16,909 bytes) in `SAVED\getting-there\data\`, the fifteen `.mjs` files of the scratch folder's `getting-there\` in `SAVED\getting-there\scripts\`; every size and byte checked against the source.
- `fetch-getting-there.mjs`: besides behaviour 2, a request that got no answer at all is logged (status and bytes `null`) and counted; R1 is refused at 500 rows (the bucket may hold more, and no continuation is asked for a bucket); a page that comes with a revision but without its text counts as cut off; a file of a batch that exists is kept only while the log says it holds the titles the list now gives that batch, else the run stops (the list changed between runs). The log entry: `{ request, file, part, url, titles, status, bytes, at }`.
- `build-travel-pages.mjs` measured on the saved data: 288 places (58 of the Boss page, 255 of the task tables of 74 of the 85 task pages), 637 monster pages of the 117 entries that offer one (532 of the 74 entries with a task table, 121 of the 43 without; 16 pages are offered by both kinds), Konar's areas none; 925 titles in the three lists, 923 distinct (Araxxor and Vet'ion are a place and a monster page), so R3 is 19 requests. A title is written as the wiki keeps it. `--check` compares the lists and ignores the date. `konarAreasOf` reads every column whose header begins with "Location"; the shape of her page is not saved, so a small page in that shape tests it.
- `validateTravelPages` also says a list that is not sorted.
- Fixtures under Q1's default: `place-pages.json` (Test Dungeon, Test Cave, Test Tower: "Transportation", "Getting there" and "Travel" sections), `monster-pages.json` (Testmonster, Baby testmonster), `spells.json` (two invented rows; the shape of `json` is a guess), `sources.json` (the saved Unlockable content whole, then Test ring, Test transport system, Test slayer master). The cutter writes the saved pages instead once they are there (each file on its own); that path was run once against made-up answers over the saved data. The folder holds 0.57 MB.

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
1. **The rows.** One row per method the saved ways name (D7), with `source` the URL of the page it was read from and `evidence` the quotes of D27: where the requirement is the one of 2.3, a quote of "Unlockable content" (its "Magics" or "Transportation" row); a spell's book and level from the `infobox_spell` row of its page (R1); the fairy ring's staff and diary, its codes and a system's destinations from the system's page (R2); an item's destinations from the item's own page (R2), and the one-time unlocks of 2.2 from "Unlockable content", one `unlock` leaf per destination (four for the Ring of shadows, one each for Slepe, Xeric's Honour, Aldarin and the Colosseum), each with `quoted` its words there. An item row without destinations needs no quote. A row, destination or code whose evidence page is not saved, or whose quotes do not back every leaf, has `validated: false` (Q1's default for every spell, the fairy ring and its codes).
2. **The kinds**, as D7 to D12: a spell's `req` is `all` of its book's quest (none for the standard and Arceuus books), `{ t: 'skill', skill: 'magic', level }` and its own quest; `poh:portal` (the portal chamber, the portal nexus) and `poh:house` (Teleport to House, its tablet, the construction cape) carry `{ t: 'unlock', id: 'travel:poh:portal' | 'travel:poh:house', text }` with `perPlace: true`; the house's jewellery box, mounted items, garden fairy ring, garden spirit tree and pool carry a fixed id kept once per account; the fairy ring row is D10, `fairyCodes` lists the codes the page "Fairy rings" gives a requirement for, and `fairyCodesFrom` names that page once it is saved; the Mountain Guide is a row of kind `other` with the unlock "Talked to the Mountain Guide at the summit of Mount Quidamortem"; the scroll of redirection is a row with `validated: false`; a row that asks for nothing is a connector (D3). `uncharged` names the forms that cannot teleport (an Amulet of glory without charges, an empty Slayer ring).
3. **`buildTransportIndex`** as 5.5; `resolveRef` as 5.5 and D11; a tablet link as D7.
4. **`validateTransports(table, { questNames, pages })`**: the shape of 5.2; unique ids and links; every quest asked for is a quest of the saved quest list (as `validateVariantRules`); `perPlace` only on `poh:portal` and `poh:house`; `destinations` only on kinds other than `spell` and `poh`, and `sharedBase` only with destinations; every `unlock` id an UNLOCK_ID that begins with `travel:` and has no '@' (the place is added at run time). With `pages` (the saved pages by title: the script gives them, the curated test does not), D27 for every row, destination and code: `evidenceProblems` of `validate.js` for its quotes, every leaf of its `req` named in one of them, `validated: true` refused with any problem, and, as in the tables of 3a, a row whose quotes all hold but that says `false` named.
5. **`validate-transports.mjs --saved <dir>`** builds the index on the saved item index, runs `validateTransports` with the saved pages and reports, with exit 1 on any problem: an entry that resolves to no item; a row or a destination that no way of the saved sections (strategy pages, task pages, saved place pages) names; a spell whose book or level differs from its bucket row; a problem of D27. It prints, without failing: the ways of the saved sections and how many name a method (all, by source: strategy, task, place page); the transport-like links no row resolves, with counts (links whose target contains "teleport", "ring", "necklace", "amulet", "tablet", "fairy", "spirit tree", "glider", "charter", "minecart", "canoe", "boat", "portal", "cape", "obelisk", "lever", "scroll", "medallion", "talisman", "pendant", "whistle", "boots", "legs", "cloak" and are no row); every link the tablet rule of D7 takes; the parts of a row with destinations that name none; the connectors; the rows, destinations and codes by kind and by `validated`.
6. **The floor.** The share of ways that name a method is measured on the saved strategy sections and, when saved, on the place pages; the measured figures go into the test of the dry run (task 8) as its floor, rounded down to whole percent.

**Tests to write first**
- `transports: every row is well formed` — `validateTransports` on the table gives no problem.
- `transports: no two rows share an id or a link`.
- `transports: an Ancient spell asks for Desert Treasure I and its level`; `… an Arceuus spell asks for no quest`; `… the fairy ring asks for partial Fairytale II and the staff or the elite Lumbridge & Draynor Diary`; `… the ring of shadows has a destination per tablet, each with its own unlock`; `… Drakan's medallion asks for the Slepey tablet's unlock to Slepe and for Sins of the Father to Darkmeyer`; `… the spirit tree at Port Sarim asks for 83 Farming and a planted tree, and is not validated while the page Spirit tree is not saved` (Royal Titans' way); `… the house tablet is a link of the house row`; `… only the portal and house rows are kept per place`; `… a row that asks for nothing is a connector`.
- `buildTransportIndex: item names resolve to ids, and an entry that resolves to nothing is a problem`; `… an uncharged glory is listed apart`; `… quoted words do not reach the index`.
- `resolveRef: a link by its label's target, with the first letter in any case and '_' as space`; `… a fairy ring code, not validated while the page Fairy rings is not read`; `… a tablet that has no row`; `… the house tablet is no tablet to a place`; `… a link to a place is no method`; `… a destination named by a word of the part takes its requirement` (the ring of shadows with "Stranglewood"); `… a row with destinations and no sharedBase, with no destination named, is noDestination` (Sarachnis' spirit tree); `… a row that is not validated resolves with check notValidated`.
- `unlockId: a perPlace method adds the place key, another does not`.
- `validate-transports: a row no way names is a problem`; `… a destination no way names is a problem`; `… lists the transport-like links no row resolves`; `… a spell's level and book differ from the bucket`; `… a quote that is not on its page is a problem`; `… a validated row whose quotes do not name a leaf of its req is a problem`; `… validated true with a problem is refused` — on doctored copies of the fixtures.

**Acceptance**
```
node scripts/data/validate-transports.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems; prints the coverage
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a      → 0 problems, as before
```
The report gives the rows, destinations and codes by kind and by `validated`, the coverage figures, the links the tablet rule takes, and the ten transport-like links no row resolves that occur most often, each with a word on why it has no row.

**As built (2026-10-15).** Q1 is still not answered, so the table is built on its default: no spell, no fairy ring and no destination only a page of R1 or R2 can back is validated, `fairyCodesFrom` is null and `fairyCodes` is empty.
- 103 rows: 16 spells (none validated), 64 items (59 validated; 21 destinations, 16 validated), 12 systems (11; 13 destinations, 8), the minigame teleport (7 destinations, 3), 6 house rows (5) and 4 others (4). 7 connectors: the Lovakengj Minecart Network, charter ships, the swamp boaty, the Wilderness obelisk and lever, and the magic carpet and the minigame teleport where no destination is named. Every entry resolves on the saved item index; `validate-transports.mjs` gives 0 problems, `validate-curated.mjs` 0 as before.
- Coverage on the saved sections (67 sections: 66 gear-table pages, Slayer task/Drakes and Slayer task/Aquanites among them, and the task page Slayer task/Scabarites; no place page is saved): 276 ways (the lead paragraphs and the bullets of `parseWays`, intros included), 193 name a method (69 %); the gear-table pages 189 of 272 (69 %), the task page 4 of 4. **The floor for task 8 is 69 %.** The rule of tablets takes 3 links (Barrows, Mind altar and Trollheim teleport tablets). Three parts of a row with destinations name none: Sarachnis' player-grown spirit tree, Krystilia's canoes and Doom of Mokhaiotl's quetzal.
- Rows beside the rule of tablets: the five Ancient tablets the ways name (Annakarl, Dareeyak, Ghorrock, Carrallanger, Lassar) have rows that ask for Desert Treasure I as their spells do, since three saved ways say so ("Using an Annakarl Teleport or tablet (requires completion of Desert Treasure I)"); the three with such a quote are validated, Carrallanger's and Lassar's not. "Annakarl teleport" (the tablet's item name, Lava dragon) is a link of the Annakarl tablet's row.
- "Fairy ring (Construction)" (Zulrah) is the house's garden ring, a row `poh:fairy ring` with its own unlock (D12), not a link of the fairy ring row; it is not validated, as the fairy ring is not. "Player-owned house" is no row: it stands in opening paragraphs (Cerberus, King Black Dragon), which would then read as ways; the house's portals, location, jewellery box, mounted glory and obelisk are rows by their own links.
- The ring of dueling, games necklace and other jewellery are plain items: no saved way names a destination of theirs that needs more (the Colosseum's Hero rank is not named). Rada's blessing is three rows by link (the blessing, 3 and 4: "Rada's blessing 3 or Rada's blessing 4" to Mount Karuulm), and the Wilderness sword one row of the hard and elite swords ("the Hard or Elite Wilderness Diary can use the Wilderness Sword").
- Destinations whose need is said only on a page of R2 are rows of their own words and `validated: false`, and so not checked: Drakan's medallion to Darkmeyer (Sins of the Father) and Castle Drakan, the Lithkren teleport, the memoirs' teleport, four quetzal sites whose landing site is not stated, four minigame teleports, and Port Sarim's grown spirit tree (83 Farming quoted, the planting not). A destination that needs nothing more and is the item's or system's ordinary one (Ver Sinhaza, Xeric's Glade and Heart, the Digsite, the Gnome Stronghold tree, Ta Quir Priw, Kar-Hewo, Last Man Standing) is `req: null`, validated, without a quote.
- The ten transport-like links no row resolves that occur most often, each with why: Frozen, Slepey, Scarred, Sirenic and Strangled tablet (used on the ring or the medallion: the unlock of a destination, no method), "Carralanger teleport" (Vet'ion: "Teleport to Carralanger with a tablet or your PoH portal", a place's name before the tablet; a row would chain it before the tablet), "Castle drakan teleport" (Venator: names the medallion's destination, which the medallion's row reads), "Charge dragonstone jewellery scroll" (recharges glories), "Climbing boots" (worn on the way), "Fairytale II - Cure a Queen" (a quest). Also: "Greater teleport focus (facility)" (Sailing), "Lever (King Black Dragon Lair)" (the lair's way out, in the opening words), "Ring of Charos" (a cheaper charter), "Rings of returning" (the respawn point), "Teleport" (a word of the opening).
- A minigame teleport to Last Man Standing asks for nothing, so by D3 it is a connector and a way of it alone is not checked (`ROUTE_ONLY_CONNECTORS`); the wiki's Wilderness obelisk ways are the same.
- Files beyond the list: `test/shared/data/curated.test.js` (its test of the tables names `transports` beside the generated list). The script exports `transportSections`, `checkTransports`, `reportLines` and `savedTransportData` for its test.

**Commit.** `data: add the table of transport methods and check it against the saved wiki pages`

---

### Task 4 — The dataset of travel pages

**Files**
- Create: `src/main/wiki/travelPages.js`
- Modify: `src/main/wiki/index.js`, `src/main/index.js`, `src/renderer/datasetLabels.js`, `scripts/data/seed-cache.mjs`, `scripts/dry-run.mjs` (the size line)
- Test: `test/main/wiki/travelPages.test.js`, `test/main/wiki/index.test.js`, `test/scripts/dryRunReport.test.js` (the size line)

**Interfaces**
- Consumes: `fetchPages` (wiki/api.js), task 1's `transportSection` and `parseLocLines`, `tables.travelPages`.
- Produces: `datasetDefinitions({ travelTitles })` → `{ ...DATASETS, 'travel-pages': { ttlMs: 7 days, client: 'wiki', load } }`; the dataset value `{ pages: { [title]: { title, asked: [title], revid, timestamp, section: { heading, body } | null, locLines: [string] } }, order: [title], checkedAt }` (`locLines`: the wikitext of each `LocLine` template, for `parseLocLines` in the engines); `datasetLabel('travel-pages')` = "Places and monster pages".

**Behaviour**
1. The loader asks for the titles of `places`, `konarAreas` and `monsterPages`, keeps a page under the title the wiki answered with and lists in `asked` the titles that led to it, and stores of each page only its section and its `LocLine` templates, with its `revid`. A title the wiki does not have is left out.
2. **Refresh** as the gear pages of §3.1 (`gearTables.js`): the first load asks every text (`fetchPages(http, titles, { content: true })`, 50 per request); after that, every 7 days, a revision check of every title (`content: false`) and the text of the pages whose `revid` changed or that are not held; a page whose revision is unchanged keeps what is held.
3. Limits (`DEFAULT_LIMITS`): at least 60 % of the titles answered with text or held unchanged, else `WikiError` `invalid` and the last good copy stays.
4. `src/main/index.js` builds the registry with `datasetDefinitions({ travelTitles: tables.travelPages })` and asks for every dataset of that object at start, as it does for `DATASETS` today.
5. `seed-cache.mjs` answers the requests of `travel-pages` (revision checks and texts) from `loadSaved().travelPageTexts` (Q1) and seeds nothing for it where they are not saved; it then says "travel-pages: not saved". The dry run prints the dataset's size.

**Tests to write first**
- `travelPages: asks for the titles 50 at a time, with their text, on the first load`; `… keeps only the section and the LocLines of a page`; `… a redirect keeps the asked title in asked`; `… the weekly refresh is a revision check, with text only for the pages that changed`; `… too few pages keeps the last good copy`; `… a page the wiki does not have is left out`.
- `wiki index: datasetDefinitions holds every dataset of DATASETS and travel-pages, fresh for seven days`.
- `datasetLabels: travel-pages has its label`.
- `seed-cache: answers travel-pages from the saved pages, and says when they are not saved`.

**Acceptance**
```
npm run package   → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank mid   → OK, with the size of travel-pages
```

**As built (2026-10-15).** Q1 is still not answered, so no travel page is saved: the seeding writes the eleven datasets of `DATASETS` and prints "travel-pages: not saved", and the four dry runs print `dataset travel-pages: -1` and pass with 0 requests attempted.
- `src/main/wiki/travelPages.js` exports, besides `loadTravelPages(http, { previous, now, titles }, limits)`: `travelPageTitles(list)` (places, then Konar's areas, then monster pages, each once: the order of `fetch-getting-there.mjs`), `travelEntry(page, asked)` (what is kept of a page: the fields of the value above, `locLines` the `source` of every `findTemplates(stripInert(text), 'LocLine')`), `TRAVEL_PAGES_TTL_MS` (7 days) and `DEFAULT_LIMITS` `{ minShare: 0.6 }`. The value is the one above; a page entry has exactly its six fields, and a page with neither section nor LocLine is kept (it says the page has no section).
- The refresh, beyond behaviour 2: a load with nothing held (no previous value, or one whose entries cannot be read) is a first load; after it the revision check of every title also asks the text of a title whose redirect now leads to another page (the held page's title differs from the live one); a title the check finds missing is left out and its text is not asked for; a page that comes without its text keeps what is held for it and does not count toward the 60 %; when a page fetched now and one held are reached by two titles, the fetched one is kept. The minimum is refused with `WikiError` kind `invalid` ("oldschool.runescape.wiki sent 38 of the 65 travel pages asked for, expected at least 39"); a list without a title is refused before any request.
- `datasetDefinitions({ travelTitles })` throws a `TypeError` for a table that names no title. `src/main/index.js` builds `DATASET_DEFS` once from `tables.travelPages`, hands it to `createDatasets` as `defs`, and asks for each of its datasets at start; `engines.warm()` waits for all of them as before.
- `seed-cache.mjs`: `datasetValues(raw, { slices, now, travelTitles })` adds `travel-pages` after the eleven when `raw.travelPageTexts` is a Map (the list defaults to `readTravelList()`, the shipped `travel-pages.json`); `travelWiki(texts)` answers the revision checks and texts from those pages, a page under its own title with the hop from the title asked for; `seedLines(names, out)` gives the lines the run prints.
- `dry-run.mjs`: the registry of the dry run is `datasetDefinitions` with the shipped list; while the seeded cache holds no `travel-pages`, its load is replaced by one that fails at once without a request ("travel-pages: not saved"), so the dataset is absent as for an app that has not downloaded it and no request is counted. `sizeOf` counts the pages of `order`.
- Files beyond the list: the seed-cache test stands with the other tests of `datasetValues` in `test/scripts/smokeProfile.test.js`; `test/renderer/views/samples.js` lists the twelfth dataset, so `test/renderer/views/settings.test.js`, `test/renderer/components/getConnected.test.js` and `test/renderer/views/dashboard.test.js` count 12 datasets; `test/main/wiki/index.test.js` names `travelPages.js` among the loaders. The amendment's §3.8 says the as-built refresh and limit.

**Commit.** `feat: download the travel sections of the places and monster pages GearScape shows`

---

### Task 5 — Places and ways for an account

**Files**
- Create: `src/shared/travel/route.js`, `src/shared/travel/travel.js`
- Modify: `src/shared/setup/reasons.js`, `src/shared/bosses/catalogue.js`, the amendment (new §9.9, §4 "Getting there"), section 5.3 of this plan
- Test: `test/shared/travel/route.test.js`, `test/shared/travel/golden.test.js`, `test/shared/travel/travel.test.js`, `test/shared/setup/reasons.test.js`, `test/shared/bosses/catalogue.test.js`

**Interfaces**
- Consumes: tasks 1 and 3; `reqContext` (setup/context.js); `currentTask` facts of 3a (for Konar); the reasons of 5.3.
- Produces: 5.5 and 5.6.

**Behaviour**
1. **`resolveRoute`**: every ref of a part through `resolveRef` (with the part's words and links); then the steps of D3: in each part the methods in order, two next to each other in one step when the words between them are a choice of D3, else in two; a fairy ring link next to a code of the same row is one method; a `step` part starts a step; an `alt` part's methods join the way's first step (or are its first step when it has none). A method stands once in a step. Of the section's `lead`, the paragraphs before the first one that resolves a method are the intro (their texts joined, D2); that paragraph and every lead paragraph after it are ways, before the bullets; the ways are then numbered again in that order. The section's `notes` are kept. Cerberus' opening paragraph ("Cerberus' Lair can be found in Taverley Dungeon …") is its intro; the paragraph of the Corporeal Beast that names the games necklace is its one way.
2. **`evaluateRoute`** (D3 to D6, D8 to D11, D20): a method with a `check` other than `'ok'` is `notChecked`; else its status is `evaluateReq` of its `req` (an item method with only uncharged copies found is unmet with `VARIANT_UNCHARGED`). Its `lines`: for met, `KIT_ITEM` (found) for an item leaf, `ROUTE_RUNES` for a spell, `ROUTE_MARKED` for a marked unlock or partial quest; for unmet and unknown, `reqReason` of each top-level part of `req` that is not met; for notChecked none (the way says why). `missing`: the leaves `evaluateReq` gives. `unlocks`: the `unlock` leaves and the marks of partial quests with their run-time id (`unlockId` with the place key; `partialMarkId`) and `have` (`manual.unlocks[id]`: `true`, else `null`). Steps and ways as D6, the read condition of D4 counting as one more requirement of the way (its `reqReason` in `condition` when it is not met; `'unread'` → notChecked with `ROUTE_CONDITION_NOT_READ`). A step of connectors only asks nothing; a way with no step that holds a method that is no connector is notChecked with `ROUTE_ONLY_CONNECTORS` when it names connectors and has no read condition (with one it is checked on the condition), and with `ROUTE_NOT_CHECKED` when it names no method. A notChecked way says the first cause in the order of D6. The suggestion and the four lists as D5, D6 and 5.6, with `before` the number of ways listed before the suggestion; the route's `notes` as `ROUTE_WIKI`.
3. **`buildTravelShared`** parses once: the routes of every page that has a section (gear-table pages held with text, task pages, travel pages, by title, also under each `asked` title; the gear-table pages held with `content: null` in `heldWithoutText`), the boss places (`locations` of the Boss page rows, by the catalogue's `bossPageNames`, `for` applied), the task places (`parseLocationTables` of the task page of each Slayer entry, with the entry's monster pages), the monster places (`parseLocLines` of every monster page of `travel-pages`), and the own routes of D1 (boss: its strategy page; task: its task page, else the strategy page of its special marked `own`; a raid mode without its own: its base raid's).
4. **`buildTravel`**:
   - **Boss.** The places of D13 (a raid mode's from its base raid); the route of the first is the boss's own route where it has one, else its page's; every other place its page's. No place: one place with the boss's name as label and the own route, with `PLACE_NONE` in `notes` when there is no own route either. An own page held without text gives no own route: the first place takes its page's route, and a boss with no place gets `empty: ROUTE_PAGE_NOT_HELD`.
   - **Task.** The places of D14 (task rows, else monster places merged by place key, each row's `monsters` the pages that list it), with the own route as D1; the picked monster in the order of D16 (its rows; else its own page's places matched to the task's rows by place key, a matched row giving its facts, access and notes; else the task's rows with `PLACE_TASK_WIDE`; else `PLACE_NONE`); the groups as D16; Konar as D17 (the area tidied as `tidyTaskName` tidies a name; the other places in `elsewhere` with `PLACE_ELSEWHERE`). Grouped places carry the monster's page title as the group label.
   - **Each place**: `access` from the row (D15) through `reqReason`: unmet → `lockedPlaces`; unknown → stays, with its lines; its `notes` as `PLACE_NOTE`; `route` from `routesByPage` by the place's page; a page in no list of `travel-pages` → a route with `empty: ROUTE_NO_PAGE`; a page the dataset holds without a section → `empty: ROUTE_NO_SECTION`; a page held without text → `empty: ROUTE_PAGE_NOT_HELD`; `travel-pages` not arrived → `route: null` and the dataset in `missing`. The bands of Q3 inside each group.
   - `travelHint`: the first place of the first group that has a suggestion (Konar's when assigned) → `ROUTE_HINT` with `methods` the names of the suggestion's first met method of each step that is no connector, as a list, and `place` its label; else `null`.
5. **The catalogue**: a boss entry carries `places` (its lines of D13).
6. **Reasons**: the codes of 5.3, the amendment's new §9.9 with the same table, and §4 gains the types of 5.5 and 5.6 in its words.

**Tests to write first**
- `reasons: the new sentences read as 5.3` — every code, every form (`before` 0, 1 and 2; `n` 1 and 2; `PLACE_ASSIGNED` with and without a master; `ROUTE_HINT` with one and with three methods, joined by the catalogue), and each refuses a missing required parameter.
- `route: Cerberus' opening paragraph is the intro, and the Corporeal Beast's one paragraph is its one way`; `route: a lead paragraph that names a method comes before the bullets`; `route: the closing paragraphs of a section are its notes` (Vardorvis).
- `route: the suggestion is the first open way in the wiki's order`; `route: every list keeps the wiki's order`; `route: an Ancient spell without Desert Treasure I is unmet and never suggested`; `route: a fairy ring needs the staff unless the elite Lumbridge & Draynor Diary is done`; `route: a partial quest in progress makes the fairy ring unknown with I have this, and its mark makes it met`; `route: an unknown way is never suggested and never folded as locked`; `route: with the bank not known an item way is unknown, not "not found"`; `route: without a quests section a spell with a quest is unknown and stays in Other ways`; `route: an uncharged glory alone is unmet with VARIANT_UNCHARGED`.
- Chains (D3): `route: Barrows' Kharyrll way needs Kharyrll Teleport, and the swamp boaty alone does not open it`; `route: Barrows' BKR way needs the fairy ring`; `route: Vardorvis' ways 3 and 4 need the talisman and the blessing, and the minecart opens neither`; `route: methods joined by or, a slash or a list comma are one step` (Barrows' spell or tablet, Sarachnis' memoirs or Book of the Dead); `route: a join with "then" or "from there" makes two steps even with an "or" in it`; `route: numbered steps are steps, and a sub-bullet adds a choice to the first step`; `route: a way of connectors only is not checked with ROUTE_ONLY_CONNECTORS`.
- Destinations and validation (D7, D10, D11): `route: the ring of shadows to the Stranglewood, found and not marked, is unknown with I have this and never suggested`; `route: Drakan's medallion to Slepe, found and not marked, is unknown with I have this and never suggested`; `route: one mark of the ring of shadows opens one destination only`; `route: Sarachnis' player-grown spirit tree names no destination and is not checked`; `route: a row not validated keeps its step not checked with ROUTE_NOT_VALIDATED`; `route: a code without the page Fairy rings is not checked`.
- Conditions (D4): `route: Chaos Elemental without the hard Wilderness Diary is not suggested, and with it the way is met`; `route: an opening condition it cannot read makes the way not checked`; `route: "which requires 83 Magic" inside the sentence does not hide the tablet`.
- `route: a way that names no method is notChecked with ROUTE_NOT_CHECKED`; `route: a marked house portal is met with ROUTE_MARKED, and only for its place`; `route: a marked jewellery box is met at every place`; `route: an open spell says that runes are not checked`; `route: no way open gives ROUTE_NONE_OPEN`; `route: Barrows with the mid bank` — the whole RouteView of the fixture page for one account, worked out by hand in a comment.
- `golden: the ways of D28 for two accounts` — the table below, worked out by hand from the wiki's words and not from the code, run on the fixture pages with the real `transports.json`. Account A ("Test Main"): quests synced, with Fairytale II - Cure a Queen, Desert Treasure I and Sins of the Father not started; no tier of the Wilderness Diary; a complete bank with no item of the table. Account B ("Iron Tester"): those quests finished, 70 Magic, the hard Wilderness Diary, and found in the bank a Dramen staff, the Ring of shadows, Drakan's medallion, Xeric's talisman and Rada's blessing 2, with no mark. "B marked": B with every mark its ways offer.

  | Way (fixture page) | A | B | B marked |
  | --- | --- | --- | --- |
  | Vardorvis 1: the ring of shadows to the Stranglewood | unmet | unknown | met |
  | Vardorvis 3: Xeric's talisman to Xeric's Honour, then the Mountain Guide | unmet | unknown | met |
  | Vardorvis 4: Rada's blessing, then the minecart, then the Mountain Guide | unmet | unknown | met |
  | Sarachnis 3: a player-grown spirit tree | notChecked | notChecked | notChecked |
  | Chaos Elemental 1: the hard Wilderness Diary, then an obelisk | unmet | met | met |
  | Barrows: code BKR, then the swamp boaty | unmet | met | met |
  | Barrows: Kharyrll Teleport, then the swamp boaty | unmet | met | met |
  | Phosani's Nightmare 1: Drakan's medallion to Slepe | unmet | unknown | met |

  Where a row of a way ships `validated: false` (Q1's default), the test works that line out again with the row's step not checked (D6) and names the row. No way of the table is ever suggested for A.
- `travel: every Boss page line of a boss is a place`; `travel: Calvar'ion has the Skeletal Tomb and not Vet'ion's Rest`; `travel: a boss with a strategy section takes it for its first place`; `travel: a raid without a location shows its own route alone`; `travel: a raid mode without a route of its own takes its base raid's places and route`; `travel: a boss with neither says PLACE_NONE`; `travel: a strategy page held without text gives the place's route, or ROUTE_PAGE_NOT_HELD, never ROUTE_NO_SECTION`.
- `travel: Basilisks with the mid bank: the prison rows are folded with what they miss` (`Jormungand's Prison without The Fremennik Exiles is folded with what it misses`); `travel: Taverley Dungeon's upper level stays in the list with its dusty key note` (Blue dragons); `travel: an unread access note is a PLACE_NOTE`; `travel: a picked monster without rows of its own shows its own page's places, with the facts of the matching rows`; `travel: a picked monster with neither rows nor LocLines shows the task's places with PLACE_TASK_WIDE`; `travel: Lizardmen are grouped by monster, the shaman picked shows its rows alone`; `travel: a task without a table shows the monster pages' places` (Cockatrice, or Q1's stand-in); `travel: a Konar task shows its area alone with PLACE_ASSIGNED, and the other places behind PLACE_ELSEWHERE`; `travel: an area no row names is a place of its own`; `travel: places with a suggestion come first in each group`; `travel: without travel-pages a place has no route and the view names the dataset`; `travel: a place the list does not hold says ROUTE_NO_PAGE`; `travel: an area is tidied like a task name`.
- `travelHint: the first suggested place, Konar's when assigned, null without a suggestion; its methods are a list without connectors`.
- `catalogue: a boss entry carries its places`.

**Acceptance.** The suite. The report gives, for the four banks and the fixture pages, how many ways are met, unknown, not checked (by cause) and unmet.

**As built (2026-10-15).** Q1 is still not answered, so the shipped table validates no spell and no fairy ring; the tests that need one validate a copy and say so, and the golden table works its two Barrows lines out again with their steps not checked (`waitsFor`, `withDefault`), and checks every by-hand line once more on a copy with those rows validated.
- Sections 5.5 and 5.6 say what changed: `TravelShared` is functions read when first asked for; a method an earlier way linked is found again by its name in a later way (D28's Vardorvis 4 needs it: the Mountain Guide is linked only in way 3); a sub-bullet that is a chain adds steps after the way's; `MethodView` carries `code`; `unlocks` and the lines of a not-checked method; Konar, groups and place keys.
- The catalogue's `places` is `null` without the page "Boss" ([] for a boss whose rows have neither column, the raids).
- On the 67 saved sections (`validate-transports.mjs`'s, over the saved item index): 230 ways after the intros, 234 steps, 29 ways that are chains, 30 with a choice in a step. The rule of a method named again adds 3 methods: Vardorvis' Mountain Guide and Vyrewatch Sentinel's Drakan's medallion ("Teleporting to Ver Sinhaza via Drakan's medallion", linked in the way above), both right, and the Abyss's "the need to worry about amulet of glory charges", which makes that way of the Achievement diary cape ask for a glory as well. That one asks for more and hides the way from an account without a glory; it never opens a way, and is left so.
- Counts on the fixture pages (the fifteen strategy sections with one, and the three invented place pages: 66 ways), each bank with bank, inventory and worn items known, 70 in every skill, no quests and no diaries section, the shipped table over the item slice of the tests (which knows few transport items, so many item rows resolve to nothing and are not validated): early 1 met (1 suggestion), 9 unknown, 16 unmet, 40 not checked; mid 0, 9, 17, 40; late 2 (2 suggestions), 10, 14, 40; edge 0, 9, 17, 40. The 40 not checked, the same for every bank: 27 `ROUTE_NOT_VALIDATED`, 12 `ROUTE_NOT_CHECKED`, 1 `ROUTE_NO_DESTINATION`. The dry run of task 8 counts them on the saved data.
- Files beyond the list: `test/shared/travel/data.js` (`transportTable`, `travelIndex`: the fixture slice with seven transport items it lacks, in fourteen bucket rows of the tests' own making, `TRAVEL_IDS`, `travelTransports`).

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
4. IPC and preload as 5.1. `account:setUnlock` writes through `store.setUnlock` for the active account only. `account:setManual` refuses a patch that holds `unlocks`, and `store.setManual` drops them, so `manual.unlocks` changes only through `setUnlock`. A failure in `travel.get` is logged once per subject and rethrown.
5. `accountStore.setUnlock` as 5.1: one atomic write; the account's revision rises; `onChange` is told, so the views reload.

**Tests to write first**
- `engines: travel of a boss gives its places and routes for the active account`; `engines: travel of a Slayer category applies Konar only on that task`; `engines: Konar's area counts only on that task`; `engines: a monster that is no monster of the task is ignored`; `engines: travel builds the shared parse once per change of the datasets`; `engines: travel without travel-pages names the dataset in missing`; `engines: slayer carries the hint of the task's first suggested place, and none without a task`.
- `engines: a picked monster of a task with a table, without rows of its own, gets its own page's places`.
- `ipc: travel:get takes a boss or a Slayer activity id and refuses slayer:unknown, monster: ids and a malformed option`; `ipc: account:setUnlock refuses another account, an id that is no UNLOCK_ID and a have that is not true or null`; `ipc: account:setManual refuses a patch with unlocks and stores nothing`.
- `preload: travel.get and account.setUnlock invoke their channels`; `preload: the shape of window.gearscape` gains both.
- `accountStore: setUnlock merges one key, null removes it, a 501st key is refused`; `accountStore: setUnlock raises the revision and tells the listeners`; `accountStore: setManual leaves manual.unlocks as it is`.

**Acceptance**
```
npm run package   → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
the four dry runs → OK, as before
```

**As built (2026-10-15).** Sections 5.1 and 5.7 say what changed.
- No call waits for the first copy of `travel-pages`: the registry gains `get(name, { wait: false })` (`src/main/wiki/index.js`, beyond the file list). Without it the Slayer view and the Dashboard, which waits for `slayer.get`, would stay on "Loading" for the whole first download of `travel-pages` (about 20 requests after an update of the app) only for the hint.
- `src/main/index.js` needed no change: `registerIpc` is already handed the store and the engines, and the engines the tables.
- `UNLOCK_ID` is `isUnlockId()` of `src/shared/account.js`; `test/shared/travel/places.test.js` now holds every place key of the fixtures against it as well.
- Files beyond the list: `test/main/wiki/index.test.js` (the get that does not wait), `test/scripts/smokeProfile.test.js` (its registry is the app's, with `travel-pages` failing at once as in the dry run, since the profile holds no travel pages until task 9). The account store's tests that wrote `unlocks` through `setManual` write them through `setUnlock`, and the merge of an `rsn:` account is shown with marks that are true on both sides.

**Commit.** `feat: serve the way to a boss and a Slayer task, and remember what the player says they have`

---

### Task 7 — The views

**Files**
- Create: `src/renderer/components/gettingThere.js`, `src/renderer/styles/travel.css`
- Modify: `src/renderer/views/bosses.js`, `src/renderer/views/slayer.js`, `src/renderer/components/taskCard.js`, `src/renderer/components/fold.js`, `src/renderer/styles/theme.css`, `src/renderer/styles/motion.css`, `docs/superpowers/specs/2026-10-13-gearscape-look-and-motion.md` (new §11), the amendment (§16.9)
- Test: `test/renderer/components/gettingThere.test.js`, `test/renderer/views/bosses.test.js`, `test/renderer/views/slayer.test.js`, `test/renderer/views/dashboard.test.js`, `test/renderer/components/taskCard.test.js`, `test/renderer/views/samples.js`, `test/renderer/motion.test.js`, `test/renderer/theme.test.js`

**Interfaces**
- Consumes: 5.6, 5.8.
- Produces: the card, the two actions, three folds.

**Behaviour**
1. **The card** (`gettingThere`), a `.card` with the title "Getting there": the notice of missing datasets (UI text, as `slayerNotice`) and the notes of the view (`notes`, quiet reason lines); per group a `.slot-title` heading with the monster's name where the view is grouped ("The whole task" for the rows of the whole task); per place a row `.travel-place`: its name as a button that opens `wikiUrl` (`open-external`), its facts as quiet words ("8 Basilisks", "Multicombat", "Cannon", "Safespot", each only when true or given), its `access` lines and its `notes` (`PLACE_NOTE`, quiet), then the route: `empty` as a quiet line; else the suggestion as one line with a dot and the word "Suggested", the names of its methods step by step ("Barrows teleport (tablet)", a fairy ring with its code, a system or an item with its destination; the methods of one step side by side, the steps in the wiki's order), the method lines and `suggestReason`, and under it, quietly, the way's own words (`ROUTE_WIKI`, D4, D19); without a suggestion `ROUTE_NONE_OPEN`. Then the control "Other ways (N)" (`travel-place`; nothing when N is 0 and the route has neither intro nor notes) and, opened, the intro and the closing notes (`ROUTE_WIKI`), and each other way with its status word ("open", "not known", "not checked"), its `reasons`, its methods and their lines, an "I have this" button beside each unlock that is not marked and an "Undo" beside a marked one, and its words (`ROUTE_WIKI`, quiet). Then the fold `routeLocked` labelled with `lockedReason`, which lists each locked way with its condition line, its methods and their lines. At the foot the fold `placesLocked` labelled with `PLACE_LOCKED`, listing those places with their access lines, and on a Konar task the fold `placesElsewhere` labelled with `PLACE_ELSEWHERE`, listing the task's other places as rows of their own. The source line of a route is UI text: "From the wiki page {page}, section {section}, read {day}", a button to the page, as `sourceLine` of `setupPanel.js`. State is said by a dot and a word, never colour alone (L§1).
2. **The Bosses view**: `load` asks `api.travel.get('boss:<key>')` beside the setup, each in its own try (D26: `travelFailed`); `detail` draws the card below `readinessCard` and above the setup card. `travelOpen` is view state of the open boss, dropped with `ACCOUNT_FIELDS` and when another boss opens.
3. **The Slayer view**: `load` asks `api.travel.get(task.activityId, { monster: picked })` for a task with an activity (the boss's for a boss task, D23); the card stands below the task card. `TASK_FIELDS` gains `travelOpen`.
4. **The Dashboard**: `taskStrip` draws `view.travelHint` quietly (`.task-strip-hint`) after the facts; nothing without one.
5. **Actions** as 5.8; `travel-have` sends only an id of a `MethodView.unlocks` of the view on screen, with the view's `accountId`, then reloads. `FOLDS` gains `routeLocked`, `placesLocked` and `placesElsewhere` (the controls of `routeLocked` keyed by place).
6. **Look and motion** (L§6): `.travel-place` joins "RAISED SURFACES" in `theme.css` (it cannot be clicked: it does not change under the pointer); the opened ways of a place fade in under the acted mark (`motion.css`, under `[data-acted]`, as a slot row's details); nothing animates on a reload. Every control has an id (5.8). L§11 describes the card as built, and §16.9 of the amendment its behaviour.
7. **Smoke steps**: the boss view's steps open the first place's other ways and the fold `routeLocked` once the boss is open; the Slayer view's steps pick the first monster of the row "Killing", open the first place's other ways, and take the pick back.

**Tests to write first**
- `gettingThere: a boss with one place shows the suggestion, its reason, the way's own words under it and the two controls`; `… other ways keep the wiki's order, their status words and why a way is not checked`; `… the methods of a chain stand step by step`; `… the locked ways are behind the fold with what each misses`; `… I have this sends an id of the view on screen and its account`; `… a marked unlock shows Undo`; `… a place's unread notes are quiet lines`; `… the intro and the closing notes open with Other ways`; `… a missing dataset is a notice, not ROUTE_NO_PAGE`; `… grouped places stand under their monster's name`; `… locked places are behind their fold`; `… a Konar task's other places are behind the fold placesElsewhere`; `… hostile names and texts are escaped`; `… every control has an id`; `… every sentence is a reason line`; `… shows no time, distance or rank that GearScape computed` (the facts, the counts of the folds and the wiki's own words are allowed).
- `bosses view: the card stands between the boss's card and the setup`; `bosses view: a travel call that throws leaves the setup and shows the notice`; `bosses view: travelOpen is dropped when another boss opens`.
- `slayer view: the card follows the picked monster`; `slayer view: a travel call that throws leaves the setup and shows the notice`; `slayer view: a new task or another account drops travelOpen`.
- `taskStrip: draws the hint quietly, and nothing without one`.
- `motion: the place row opens under the acted mark only`; `theme: the place row is a raised surface`; the stylesheet checks of L§6 over `travel.css`.

**Acceptance**
```
npm run package   → exit 0; the packaged GearScape.exe --smoke prints SMOKE OK
```
Screenshots of the seeded profile (invented account) at 1,400 by 900 and 1,000 by 700: a boss page, the Slayer view without and with a picked monster, the Dashboard. They stay in the session scratch folder and are named in the report.

**As built (2026-10-15).** Section 5.8 says what was added to the contract.
- Files beyond the list: `src/renderer/styles/slayer.css` (`.task-strip-hint`, the stylesheet of the task card), `test/renderer/views/index.test.js` (samples of Getting there for the Bosses and the Slayer view and the Dashboard's hint, a state with places open, every fold of the card open, and `travel-place` and `travel-have` among the actions that show the view again). `src/renderer/styles/theme.css` needed only the raised surface; `motion.css` one rule and its reduced-motion twin.
- The samples of a TravelView (`travelSample` in `test/renderer/views/samples.js`) are written by hand in the shapes of 5.6, with every sentence a reason of the catalogue: no one place of the fixtures has ways of every status. `gettingThere.test.js` also draws a view built from the fixtures by `buildTravel` (Barrows from its strategy page). `slayerBase` of the samples carries `travelHint: null`, as `slayer()` sends it.
- The smoke steps: the Bosses view opens the first place's other ways and turns the fold `routeLocked` over twice once the boss is open, then closes the place again; the Slayer view picks the first monster of the row "Killing", opens and closes the first place's other ways, and takes the pick back. Each step only where the card draws a place, so a profile without travel pages runs the steps of before. (Task 9 changed this: where the card draws no place, or the opened place shows no way on the page, the step logs one line, which fails the run; the seeded profile now holds the travel pages.)
- The screenshots were drawn from the samples (the invented account "Test Main") by the views' own `render` in the app's stylesheets, offscreen and with every request refused: the seeded profile holds no travel pages until task 9.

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
- As built: `store` is `{ set(account) }` (the account the engines' store hands out, and no other); `options` is `{ runs, data, bankName, account, at, requests, golden }` (`runs` from `travelRuns({ bosses, entries, forms })`, `data` from `travelCheckData(tables, values, { entries })`, `account` the snapshot of `--account`, run as it is in the form `own`, `requests()` the requests the datasets attempted, `golden` false leaves the golden table out); it answers `{ stats, problems }`, `stats` being `stats.travel` of `dryRunReport`. The account of a run and the area its run assigns stand beside the data of the check: `travelCheck(view, { ...data, account, area })` → `{ faults: { [fault]: count }, problems: [string], pages }`. Also exported: `travelAccount(bankName, at, run)`, `goldenCheck(statusOf, table)`, `goldenWaiting(line, table)`, `goldenAccounts(at, itemIds)`, `travelVerdict(travel)`, `travelReportLines(travel, line)`, `readTravelTables()`, the table `GOLDEN_WAYS` and the constants `TRAVEL_FORMS`, `TRAVEL_FAULTS`, `TRAVEL_BUDGETS_MS`, `COVERAGE_FLOOR`; `dry-run.mjs` adds `measureTravel({ cache, tables, bankName | account })` (its engines, its runs and its data over a seeded cache) and `slayerEntriesOf(values, tables)` (the Slayer catalogue's entries over the datasets, apart from the engines).

**Behaviour**
1. **The pass.** For the bank given, and for each of five account forms (`testAccount` as it stands; without a quests section; without diaries; with Desert Treasure I and Fairytale II - Cure a Queen not started; with Konar's area set to the first place of the task's table), every boss of the catalogue (71), every Slayer entry (117) without a monster, and every Slayer entry once with each of its monster pages picked: `engines.travel()`. A run is one view.
2. **The check of its own** (`travelCheck`), which reads `transports.json`, the saved sections and the account, and asks the route code for nothing but the view: (a) for each suggested way, every method the view names as met is held against its row's and its destination's requirement with `evaluateReq` (item leaves resolved by the dry run's own lookup of the saved item index) and must be met; (b) the check finds the rows the way's links and codes name by a plain lookup of `links` (not `resolveRef`), and every such row that is no connector must stand among the view's methods of that way: a method the route code dropped fails; (c) an item or system method of a row with destinations whose way's words name a destination must carry that destination, and a suggested way must carry one for every such row without `sharedBase`; (d) a suggested way holds a method that is no connector, or a read condition; (e) no way in `locked` is met, and no unknown or notChecked way is in `locked`; (f) every place of the view is a place of the data (the Boss page lines, the task rows, the monster pages' `LocLine`s), every subject whose data has a place shows one, and a Konar run shows one place outside the fold `placesElsewhere`; (g) `travel:poh:portal@` with each place key of the view, and every unlock id of the view, is an UNLOCK_ID; (h) the golden table of D28, on the saved pages for its accounts, gives the statuses written in it.
3. **The verdict** fails on: a run that threw, a suggested way not open, a method dropped from a suggested way, a destination missing from one, a suggestion of connectors only, a subject without a place the data has, a locked way that is met, an unknown or notChecked way folded as locked, a Konar run with more than one place outside its fold, a key that is no UNLOCK_ID, a golden line that differs, a share of ways naming a method under the floor of task 3, a request attempted, the slowest view over 20 ms or the pass over 30 s. It prints counts and times only, one `<label>: <number>` per line, never a name of the account or an item it holds: views, places, routes, suggestions, views with no open way, ways by status, notChecked ways by cause, methods by kind, connectors, the coverage, unlock leaves, the golden lines checked, the slowest view, the total.
4. With `--account <file>` the pass runs for that account with its own task only.

**Tests to write first**
- `dry run: the travel check fails on each of its conditions` — one doctored view each, among them a suggested way with its Kharyrll Teleport dropped (only the swamp boaty left), a ring of shadows without its destination, and a Konar run with two places outside the fold.
- `dry run: the golden table fails when a status differs`.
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

**As built (2026-10-15).** Q1 is still not answered: no travel page is saved, so every place but a boss's first (which takes the strategy page's section) and a task's own has no route, and the dataset `travel-pages` is missing in every view.
- The runs: 71 bosses, 117 Slayer entries and 685 monster picks (a monster page that two entries offer is picked once for each; 637 distinct pages) per form, 873 runs, 4,365 in all. "Without diaries" is a diaries section in which no tier of any diary is done: the account as it stands has no diaries section at all, so its diaries are not known, and a form without one would be the first form again. The form `konar` gives a Slayer run the task of its category from Konar, with her area set to the first row of the task's table by its page (else its label, else the first LocLine of its monster pages); 74 of the 117 entries have one, and the area is set only where the category's own name is a task of the category (`resolveTask`), so that her area counts. A boss run of that form carries a boss task from Konar, which a boss's view ignores. With `--account` the pass runs every boss and the account's own task (the entry whose activity its Slayer view shows), as the account is.
- Before anything is timed, each subject is asked for once: the app parses a page or a task when a view first needs it and keeps it until the datasets change (D21), so the budget of 20 ms is held by the views on that parse, and the slowest first view, the parse included, is printed beside it without a budget (13.8 to 21.1 ms over the four banks; the slowest views 1.7 to 6.9 ms; the pass 1.7 to 2.0 s).
- The check reads the ways of a route's page itself (`transportSection` and `parseWays` with `quests: null`, as the engines read them), matches them to the view's ways by their words in the wiki's order, finds the rows of their links and codes by a plain lookup of `links` (a '(tablet)' link the item index knows, other than the house tablet, as the item of its page), resolves an item by its own lookup of the saved item rows (by name, else by page, without `except`) and counts what the account holds itself. Beyond the plan's list it also fails on: a method shown as met anywhere that the check does not find open (validated, and its requirement met); a way of the page that names a row that is no connector and that the view does not show at all; a way whose words are not on its page; a place that is no place of the data (the Boss page lines of the boss, its base raid's for a raid mode; the task's rows, else its monster pages' LocLines, and a picked monster's LocLines; the subject alone where the data has none; the area of `PLACE_ASSIGNED`); a run whose area counts and whose view does not say it; a run without a view; and a pass in which no golden line was checked. A suggestion is "not open" when a step that holds a method that is no connector has no open method, or its condition (read, from the page) is not met or not read; "connectors only" when it holds neither such a method nor a read condition.
- The golden table moved into the script (`GOLDEN_WAYS` of `scripts/dry-run-travel.mjs`, with how each line was worked out); `test/shared/travel/golden.test.js` imports it, so the test on the fixture pages and the dry run on the saved pages hold one table. The dry run's accounts A, B and B marked are built as the test's, B's bank by item name through the check's own lookup; the lines are read through the engines from the view of the boss whose strategy page the line names. With Q1's default the two Barrows lines expect `withDefault`.
- The coverage is the ways the views show that name a method, of every way and opening paragraph of the pages their routes come from (`parseWays`' lead and bullets): 155 of 216 ways on 53 pages, 71.8 %, over the floor of 69 % (task 3 measured 193 of 276 on all 67 saved sections: 42 strategy pages of bosses, 3 task pages and 22 other gear-table pages; the views read the 45 and 8 of the 22, the strategy pages of a Slayer category's special marked `own` (D1); the other 14, the strategy pages of special monsters not marked so and pages of skilling such as Sorceress's Garden and Volcanic Mine, are no route of a view).
- Measured on the saved data, the same for the four banks but where an account's items count: 4,365 views, 28,568 places, 389 routes; ways met 4 (early, mid, edge) and 39 (late), each a suggestion; unknown 759 to 789; not checked 550 (552 late): 311 (313) `ROUTE_NOT_VALIDATED`, 189 `ROUTE_NOT_CHECKED`, 40 `ROUTE_ONLY_CONNECTORS`, 10 `ROUTE_NO_DESTINATION`; unmet 8 to 48; methods 155 spells, 858 items, 407 systems, 75 minigame, 143 house, 135 other, 205 connectors, 234 unlock leaves; every fault 0; golden 24 lines, 0 differ; 0 requests. With `--account` (an invented account on a Konar task of Blue Dragons in Taverley Dungeon): 76 runs, OK.
- Seen to fail: with `way.status === 'met' &&` taken out of the suggestion of `evaluateRoute`, the mid bank printed "travel suggested ways not open: 369", "travel suggestions of connectors only: 10" and "travel ways not found on their page: 6" (a way both suggested and locked) and exited 1; the line was put back. The tests were seen to fail on three changes of the check (a dropped method not named, one account for every run, the golden lines read by hand whatever the table validates).
- The tables of the dry run now include `transports` and `travelPages` (`readTravelTables()`): before this task its engines had no table of transport methods, so the hint of the Slayer pass's views was worked out without methods.
- Files beyond the list: `test/shared/travel/golden.test.js` (the table imported), `test/shared/travel/data.js` (`travelItemRows()`, the item rows of the travel tests, for the check's own lookup).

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

**As built (2026-10-15).** Section 5.9 is the contract of this task. Q1 is still not answered: no request was sent, and the seeded profile's travel pages are stand-ins.
- The boss the Bosses view's smoke steps open is **Vorkath** (the first row with a setup in the order the main process sends the list). `Vorkath/Strategies` has no travel section of D1 (its "Banking and transportation" is none), so its route is that of its one place, Ungael. The profile holds 9 travel pages (`TRAVEL_STAND_INS` of `scripts/smoke-profile.mjs`): Ungael and the 8 other places of the Blue dragons task's table (Catacombs of Kourend, Corsair Cove Dungeon, Dragon Nest, Heroes' Guild, Isle of Souls Dungeon, Ogre Enclave, Ruins of Tapoyauik, Taverley Dungeon); the list the app ships with names all 9. The fixtures hold no page of these places, so each is one of the three place pages written for the tests under its own title, as `OWN_TABLE_STAND_IN` lets a gear page stand in; their opening words still name the invented place. "The profile's copy of `travel-pages.json`" is read as the profile's cached dataset `travel-pages`, whose `order` names the 9: the app reads its list of titles from the shipped table, so the profile needs no list of its own. The cache now holds twelve datasets.
- On the profile (mid bank): Vorkath's Ungael has no suggestion and 4 other ways, all not checked; with "Blue dragon" picked the task shows 8 places, 2 with a suggestion (the spirit tree to the Tree Gnome Stronghold, met), the others with other ways and 4 with a locked one. The Dashboard's hint names the spirit tree at Heroes' Guild (basement).
- `seededRunProblems` holds both views to the view's own statuses (5.9). The check of task 8 cannot run in the app, since `src/main/smoke.js` imports nothing and that check reads the table and the item rows from files; `test/scripts/smokeProfile.test.js` runs `travelCheck` on the same two views of the profile instead, with every fault 0. This is a narrowing of behaviour 2 ("the check of task 8").
- The renderer's check reads the page itself: the handler context gained `seen(selector)` (`src/renderer/index.js`), and `smokeSeesWay` of `gettingThere.js` looks for `SMOKE_WAY_SELECTOR` once the first place is opened. The Slayer view is held to a way as well, not only to a place, as the boss is. In the fresh pass no boss with a setup and no task are shown, so neither step runs.
- Files beyond the list: `src/renderer/components/gettingThere.js`, `src/renderer/views/bosses.js`, `src/renderer/views/slayer.js` (the steps), `test/renderer/components/gettingThere.test.js`, `test/renderer/views/bosses.test.js`, `test/renderer/views/slayer.test.js` and `test/renderer/views/samples.js` (`seen` in `fakeContext`, `seenIn(markup, selector)` for tests without a DOM).
- Results: `npx vitest run` 129 files, 5,262 tests. `npm run smoke`: `[fresh] SMOKE OK (images 0, outbound 0)`, `[seeded] SMOKE OK (images 134, outbound 0)`, `SMOKE OK`. Seen to fail: with `${travelCard(row, data, state)}` taken out of the boss page, the seeded pass printed `SMOKE FAIL: console error: The smoke steps of Getting there failed: the page of the boss "Vorkath" shows no way`; it was put back. The four dry runs: OK, with the figures of task 8 unchanged (4,365 views, 28,568 places, 389 routes; ways met 4 for early, mid and edge and 39 for late, each a suggestion; unknown 759 (early), 789 (mid, edge), 762 (late); not checked 550 (552 late); unmet 48, 18, 8, 18; every fault 0; 24 golden lines, 0 differ; coverage 71.8 %; 0 requests; the slowest view 1.6 to 2.1 ms, the slowest first view with its parse 13.3 to 20.1 ms, the pass 1.7 to 2.0 s; the boss and Slayer passes without an invariant broken, the rules of "From my bank" among them). `validate-transports.mjs`: 103 rows, 0 problems; `build-travel-pages.mjs --check`: the file holds the lists of the data (288 places, 637 monster pages, 925 titles); `validate-curated.mjs` and `validate-slayer.mjs`: 0 problems; `check-parsers.mjs`: OK. `npm run package`: exit 0, and the packaged `GearScape.exe --smoke` printed `SMOKE OK (images 0, outbound 0)`.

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
- A link into the wiki's map, unless the user's answer to Q4 asks for it now (D22).
- Following the setup chosen in the Slayer view's row "Setup" (D23), and routes of the special monsters (`monster:` activities) on a page of their own.
- The conditions the wiki writes inside a sentence of a way ("…, which requires 83 Magic, or …", the shortcut at 72 Agility in Barrows' note) as requirements; the conditions that open a way are read (D4).
- Runes, charges left, cooldowns, coins for a charter ship or a canoe.
- A table inside a travel section (Zalcano), and the steps of a way that name their method only in the bullet above (King Black Dragon's "*#" steps resolve; a step that only says "Right-click the Wilderness Obelisk" without a link does not).
- Places the boss table names in words only ("West of the Rogues' Castle" resolves to the Rogues' Castle page; "Volcanic caverns beneath Prifddinas" to Prifddinas): the label says the rest.
- The boss requirements the Boss page marks "(partially)" are still read as `started` (2a); reading them as `partial` changes readiness rows and is not part of this work.
- A redirected house tablet (the scroll of redirection ships not validated, D7), and the destinations of a system or an item that no saved way names (D7 keeps the table to the ways).
- Whatever a later version of the Account Data Exporter may export of the player-owned house: the `unlock` leaves would then be answered by the sync and "I have this" would fall away for them.

**Open when the work was planned, each waiting for the user's word**

| Point | Built until then | Raised by |
| --- | --- | --- |
| Q1: may the requests be sent? | No request; rows, destinations and codes that are not validated are `notChecked` (every spell, the fairy ring and its codes among them); test pages written in the measured shapes. Answered yes on 2026-10-15 (section 3.1); what it unlocked is section 12. | 2, 3, 8 |
| Q2: the wordings of 5.3 | As written. Accepted (3.1). | 1, 5 |
| Q3: where the card stands, and places in bands | As written. Accepted (3.1). | 5, 7 |
| Q4: a link into the wiki's map | No new host; the place opens its wiki page, which embeds the map. The page is enough (3.1). | 7 |

**Open at the end of the work (2026-10-15, task 9)**

- Q1 to Q4 are still waiting: no answer was given in the chat of this work, so each default above is what is built. After a yes to Q1, the runs of task 2 (behaviours 2, 5 and 6) in that order, then the measured bytes into §3.8 of the amendment, a new cut of the travel fixtures, and the stand-ins of the seeded profile (`TRAVEL_STAND_INS`) may give way to the cut pages of those places.
- The check of task 8 runs on the seeded profile's views in `test/scripts/smokeProfile.test.js`, not in the app's smoke run (5.9): `src/main/smoke.js` imports nothing.
- The packaged app in `E:\Koding\GearScape-app` gets this work, and the bank-mode fix of `1860206` ("From my bank" draws only as many cells of an item as the synced bank holds), only when the user copies the new build of `out/GearScape-win32-x64` over it.

---

## 9. Coverage

Where each line of the user's feedback lands.

| The user's words (feedback of 2026-10-14) | Tasks |
| --- | --- |
| "Can you also add the location of where to go to reach the boss / Slayer monster for the task?" | 1 (places), 5, 7 |
| The location(s): Boss page location column, monster locations, the Slayer task page's location list, Konar's assigned area | 1 (D13, D14), 2 (every monster page the Slayer view offers), 5 (D16, D17) |
| The strategy page's own "Getting there" / transportation list as written | 1 (D1, D2, D24), 5 (D3, D4), 7 (the suggested way's own words under it) |
| Items in it marked found in the synced bank (teleport tablets, jewellery, royal seed pod, fairy ring staff) | 3 (D7, D9, D10), 5 |
| A link to the place on the wiki map | Q4 (D22): until the user answers, the place opens its wiki page, which embeds the map |
| "Getting quickly to the boss based on what you have unlocked now … per account … leave out the means it cannot use yet" | 3, 5 (D5, D6), 6 |
| Each method checked against quests, skills, diary tiers, spellbook unlocks, items found | 3 (D8 to D11), 5 |
| Methods the account cannot use left out, one quiet "N more need unlocks" line with what each is missing | 5, 7 (D6, D19) |
| Not known from the sync (POH portals, jewellery box): "not known" with a remembered "I have this" | 3, 5, 6, 7 (D10 for partial quests, D11 for the one-time unlocks of an item, D12) |
| The suggested route is the first usable method in the wiki's own order, with the reason said plainly; no invented travel times | 5 (D5, `ROUTE_SUGGESTED`) |
| Requirements from a curated, source-cited table validated against the wiki pages | 2, 3 (D27: every quote on its saved page), 5 and 8 (D28: a table checked by hand) |
| Slayer view: picking a monster shows where to find it, with the personal routes per location | 2 (the monster pages), 5 (D16), 7 |
| With no monster picked, the task's locations grouped by monster | 5 (D16), 7 |
| Comes right after the bank-mode fix, before the Wilderness rule and stage 3b | Header, §19 of the amendment (task 9) |
| "Make the app tidier and simpler" | 7: one card, folded detail, L§11 |

---

## 10. Review notes

A review of this plan on 2026-10-14 raised fifteen findings. All fifteen were found right and applied; none was rejected. Where a fix went in another form than the review proposed, the line says how and why.

- 1 (chains, D3): generalised. The review asked that methods named together without a choice need the way's first-named method; the plan makes every method outside a choice a step of its own, so a later step that needs something (Vardorvis' Mountain Guide, an unlock) is asked for as well. Where the words are unclear a chain is read: it asks for more, and never suggests a closed way.
- 5 (conditions, D4): an opening clause in a form of D4 that cannot be read as one requirement makes its way not checked (`ROUTE_CONDITION_NOT_READ`), so a condition is never dropped in silence.
- 7 (monster pages, D18): the budget differs. The dataset refreshes by a revision check, as the gear pages of §3.1 do, so the weekly cost is about 20 small requests and the text of the pages that changed, not about 14 requests of whole pages; the list may hold 1,500 titles.
- 8 (partial quests, D10): a quest the sync says is not started stays unmet even with a mark, so a stale mark cannot outweigh the sync; in progress or not known, the mark decides.
- 9 (continuations, Q1): the hard cap was chosen over stopping at the first `continue`: at most 30 requests in all, continuations counted and logged over runs, and a batch the cap cuts off is not written.
- 12 (place keys, D12): "portals per destination" is kept as portals per place the way leads to, since the sync cannot tell which teleport a portal is attuned to and the way names the place.
- 2, 3, 4, 6, 10, 11, 13, 14 and 15: applied as proposed. Of 11, the new sentence for a page GearScape does not hold is `ROUTE_PAGE_NOT_HELD`; of 14, the sentence for a row not validated is `ROUTE_NOT_VALIDATED`.

## 11. Review of the finished work (2026-10-15) and what stays open

A review of the built work raised fifteen findings; the user's relayed request of the same day ("it also shows inventory of things I don't have, it should show only what I have from the bank") came first. Commits `f1f20d5` to `80db4ad` on `rebuild/account-helper`, each with its tests.

**The user's bug, "From my bank" (findings 13 and 14).**
- 13, applied: a cell of the wiki's own item is filled from the item under the wiki's very name first, then from its other versions; where it took none of the wiki's own, it carries `heldAs` (shared/setup/inventory.js), and `foundOnly()` draws the cell, and its line, as that item: the Rune pouch held in the cell of the wiki's Divine rune pouch, Prayer potion(3) in the cells of the wiki's Prayer potion(4). Recommended draws the wiki's item. `checkInventory` fails a filled cell drawn as an item the bank does not hold, or as one that is no version of the cell's. The dry run counts such cells (both passes of a bank): early 334, mid 472, late 232, edge 10; each of them showed the wiki's item before.
- 14, applied: in bank mode a required line of an item that was not found is words alone, `KIT_ITEM` with `found: false` before what it is needed for, with no picture, cross or count (amendment §16.5, L§10). Recommended keeps its icon and mark. The line stays: it is a requirement.

**Applied.**
- 1 (blocker), the part that needs no request: where every way of a route is not checked the card says `ROUTE_NONE_CHECKED` (RULE) instead of `ROUTE_NONE_OPEN` (ACCOUNT). The rest of the fix (validating the spells, R1; the fairy ring and its codes, R2; the standard teleports and the destinations the place pages name, R3) waits for Q1 and is open below.
- 2: a condition after the method and a dash ("<method> - Requires …") is read (King Black Dragon's ways 2, 3 and 4); Zulrah's two bullets about restoring between kills are `notWays` of `transports.json` (validated against the saved section by validate-transports), so the Ring of dueling is no way to Zul-Andra. Golden lines added: King Black Dragon 4 and Zulrah 5 ('none': not a way); account A now holds a Games necklace and a Ring of dueling, so both lines can fail. 30 golden lines.
- 3: brackets alone between two methods, a list of commas or semicolons that ends in "or", and "can also" are one choice; a transport-like link without a row inside a choice is a method that is not checked (`unknown:…`, `ROUTE_NOT_VALIDATED`), never dropped; inside a choice a connector that is not checked counts as not checked; a minigame teleport is no connector (a free one opens its step); a sub-bullet that says its method makes the way "more effective" adds no step (`optional`). The dry-run check reads minigame rows and optional parts the same way.
- 4: links in the Notes cell tie no row to a monster.
- 5: a task from Krystilia shows the places that name the Wilderness; the others stand behind `placesElsewhere` labelled `PLACE_OUTSIDE_WILDERNESS`, with `WILDERNESS_TASK` at the head. `engines` already passed `task.wilderness` inside the TaskFacts; only the view did not read it.
- 6: every row whose label or page is Konar's area stays outside the fold; the dry run's Konar check holds the places outside the fold to the area.
- 7: a level-2 or 3 heading holding "transportation" among other words is read up to its first bullet (Vorkath's "Banking and transportation"; Ungael now takes Vorkath/Strategies' route).
- 8: `PLACE_FROM_OTHER_MONSTERS` for a task without a table; neither sentence while travel-pages has not arrived.
- 9: `ROUTE_NOT_READ` where a section holds no way GearScape reads, with the source line under it.
- 10, in part: the page's categories are stripped; a way that ends in ":" and names no method is a note. Not done: entrance descriptions such as "Level 18 Wilderness — west of Larran's small chest" stay ways that are not checked; they stand on place pages that are not saved, so a rule or a curated entry could not be checked (open below).
- 11: a link that names one row only in another case of a later letter is read as that row with the check `notValidated` (the redirect is not checked); where two rows differ only in case (a spell and its tablet: "Annakarl Teleport", "Annakarl teleport") the spelling still decides. validate-transports lists such links (0 on the saved sections). Making all links case-insensitive was rejected: it would merge those spell and tablet rows.
- 12: a task's own section is the route of the place that a phrase of its own, shared by no other place, names in the route's words; else of the first place, as before.

**Rejected or deferred, and why.**
- 15 (gone monsters): deferred. No saved page carries `{{gone}}` or a removal date (the monster bucket has no such field), so the catalogue cannot leave the Bloodthirsty monsters out on evidence; a name rule would be a guess. Fix after Q1: keep `gone` from the monster pages travel-pages fetches and leave those monsters out of the row "Killing" and of `travel-pages.json`.

**Measured after the fixes** (saved data, Q1's default, no request): 4,365 views and 29,105 places per bank (28,568 before: a picked monster tied to rows only through Notes now shows the task's rows); suggestions 22 for early, mid and edge (4 before) and 52 for late (39 before); every fault 0; 30 golden lines, 0 differ; coverage 71.8 %; 0 requests. With `--account` (the invented "Test Main" on a Konar task): 76 runs, OK. `npx vitest run`: 130 files, 5,293 tests. `npm run smoke`: `[fresh] SMOKE OK (images 0, outbound 0)`, `[seeded] SMOKE OK (images 134, outbound 0)`. `npm run package` and the packaged `GearScape.exe --smoke`: `SMOKE OK (images 0, outbound 0)`. validate-transports, validate-curated, validate-slayer: 0 problems; build-travel-pages --check and check-parsers: OK.

**Open at the end (2026-10-15, after the review).** (Section 12 says what of this the answer to Q1 settled, and what is still open after it.)
- Q1 is still not answered, so no wiki request was sent. Until it is, every spell, the fairy ring and its codes and most destinations are not validated: most places say "GearScape has not yet checked what the ways the wiki lists here need" and suggest nothing. After a yes: the runs of task 2 (R1, R2, R3), then validate the spells and the fairy ring rows, add the standard teleports (Falador, Varrock, Camelot, Ardougne, Fenkenstrain's Castle …), the balloons and the lyre to Rellekka and the destinations the place pages name, run validate-transports over the place pages, cut the fixtures again, and write the measured bytes into §3.8 of the amendment.
- Q2 (the wordings of 5.3 and of "{quest} (partial completion)"), Q3 and Q4 are still waiting; the four new sentences of this review (`ROUTE_NONE_CHECKED`, `ROUTE_NOT_READ`, `PLACE_FROM_OTHER_MONSTERS`, `PLACE_OUTSIDE_WILDERNESS`) join Q2.
- Finding 15 (gone monsters) and the rest of finding 10 (entrance descriptions on place pages), as above.
- A Wilderness place whose label and page do not name the Wilderness (the Revenant Caves, the Lava Maze) is folded on a Krystilia task; the fold's words say only that it does not name the Wilderness.
- The packaged app in `E:\Koding\GearScape-app` gets these fixes, the bank-mode ones among them, only when the user copies the new build of `out\GearScape-win32-x64` over it; this work did not write there or stop the app.

## 12. After Q1 (2026-10-15): the requests, the validation, and what stays open

The project lead answered Q1 to Q4 (section 3.1). What Q1 unlocked was done in the order task 2's report gave: `fetch-getting-there.mjs --step sources --yes`, `build-travel-pages.mjs`, `fetch-getting-there.mjs --step pages --yes`, `build-travel-pages.mjs --check`, the cutter, the measured bytes into §3.8 of the amendment; then the table, the removed monsters, the dry runs and the loader. Commits `6cffdb7` to the commit of this section on `rebuild/account-helper`, each with its tests.

**The requests.** 21 of the cap of 30, one after another with the User-Agent of rule 3, each answer written to `SAVED\getting-there\data\` as it arrived and logged with its bytes in `requests.json`; every one HTTP 200, no continuation, no error. R1 (request 1): 88,122 bytes, 201 rows of `infobox_spell`. R2 (request 2): 533,864 bytes, all 50 pages with text ("Fairy rings" redirects to "Fairy ring", "Teleportation" to "Transportation", "Jewellery box" to "Achievement gallery"). R3 (requests 3 to 21): 6,264,322 bytes, 202,935 to 475,348 a request. In all 6,886,308 bytes, against the rough 14 to 27 MB of §3.8 (the median place or monster page holds 5 kB of wikitext, not the 26 kB of a strategy page).
- Between R2 and R3, Konar's page showed its shape: the column of her areas is headed "Possible locations", and her table ends in a row of totals that spans the columns. `konarAreasOf` read neither; it now reads a header that ends in the word "location(s)" and leaves out a row whose one cell spans the monster's column and the areas' (its link "Task weight" is no area). 61 areas, 56 of them places already: 928 distinct titles, 19 requests, as R3 then sent them. `build-travel-pages.mjs --check`: the file holds the lists of the data.
- The fixtures were cut again from the saved answers: 17 place pages (each page once: Corsair Cove Dungeon came in two batches, under its own title and as the redirect of "Myths' Guild Dungeon"), 8 monster pages (the Cockatrice category, the Bloodthirsty Cockathrice among it, Rockslug, Killerwatt, Baby blue dragon and Brutal blue dragon), 6 spell rows, 10 source pages. The pages written for the tests stay, apart, in `stand-in-pages.json` and `stand-in-spells.json` (`standInPlacePages()` and the others of `test/shared/travel/data.js`): they hold shapes the saved pages do not (a "Getting there" and a "Travel" heading, a LocLine without a link), and the tests of those shapes read them. The folder holds 0.91 MB; its test's limit is 1.00 MB (0.70 before, measured on the stand-ins). A second cut changes no byte.

**The table of transport methods (D27).** Before: 103 rows, 80 validated (no spell, not the fairy ring), 41 destinations, 27 validated, no fairy code read. After: **124 rows, 121 validated; 47 destinations, 46 validated; 18 fairy codes, all validated**, read from "Fairy ring" at revision 15366244. `validate-transports.mjs`: 0 problems. Every quote was cut from the plain text of its page; nothing was guessed.
- **Spells**, 35, all validated. Book and Magic level are the spell's row of the bucket (R1; the bucket's book "normal" is the table's Standard, `bucketSpellbook`), and `validateTransports` takes that row as what names the Magic leaf (D27's "A spell's book and level are checked against its infobox_spell row"). Quests are quoted from Unlockable content (Magics) and from the spellbook pages of R2. The pages corrected the table: Barrows, Salve Graveyard and Fenkenstrain's Castle Teleport "Requires completion of Priest in Peril", Ape Atoll Teleport (Arceuus) "Requires completion of Monkey Madness I", and Civitas illa Fortis Teleport "Requires completion of Twilight's Promise" (the row had Children of the Sun). New rows for the spells the place pages name: Varrock, Lumbridge, Falador, Camelot, Ardougne (Plague City) and Watchtower (Watchtower) Teleport of the standard book; Lunar Home, Moonclan, Ourania (Lunar, 71 Magic, and "Talk to Baba Yaga", an unlock), Waterbirth, Barbarian, Fishing Guild and Ice Plateau Teleport; Arceuus Home, Arceuus Library, Fenkenstrain's Castle, West Ardougne (Biohazard) and Cemetery Teleport; Paddewwa Teleport.
- **The fairy ring** and the house's ring: "Partially completed Fairytale II - Cure a Queen", "while wielding either a dramen staff or lunar staff", "If the elite Lumbridge & Draynor Diary is completed, no staff of either kind is needed". **The codes** with a requirement of their own, by their rows of the page: AIS, AJP and CKQ (Children of the Sun, and "having travelled to Civitas illa Fortis via Regulus Cento", an unlock kept once), AJQ (Death to the Dorgeshuun), AKP (partial Beneath Cursed Sands), AKR, CIR, CIS and DJR ("visited Great Kourend at least once", an unlock), BJR (partial Holy Grail), BJS (Regicide), BLQ (partial Land of the Goblins), CIP (The Fremennik Trials), CJQ (visited The Great Conch), CLR (Monkey Madness I), DIQ (a fairy ring in the house), DLP (Grimstone visited) and DLS (In Search of the Myreque). (Section 13, finding 1: every way through BIP, BJS and CLR has to leave the ring's island, so what that takes is the code's: BIP 50 Agility, BJS 76 Agility beside Regicide, CLR 48 Agility and a ninja or kruk monkey greegree beside Monkey Madness I; 19 codes.)
- **Destinations** the pages of R2 back: Drakan's medallion to Darkmeyer (Sins of the Father) and to Castle Drakan (partial The Blood Moon Rises); the digsite pendant to Lithkren (Dragon Slayer II, and the pendant used on the machinery once: an unlock); the memoirs to Lunch by the Lancalliums (its torn page used on them: an unlock); the quetzal's Teomat, Tal Teklan, Hunter Guild and Quetzacalli Gorge ("Built" by default); the minigame teleport to the Fishing Trawler (15 Fishing), the Burthorpe Games Room (nothing), Pest Control (a combat level of 40: a quote now names a combat leaf by the word "combat" and its level) and the Guardians of the Rift (Temple of the Eye); the grown spirit tree at Port Sarim ("Self-grown spirit tree locations … Easternmost part of Port Sarim", 83 Farming).
- **The open points of task 3.** The Enchanted lyre has four destinations, not two: Rellekka by its base, Waterbirth Island at the hard Fremennik Diary (as before), Jatizso and Neitiznot at the elite one. The page Transportation (R2's "Teleportation") gives the tiers: the Explorer's ring 2, 3 and 4 and the Fremennik sea boots 1 to 4 teleport, and both rows are validated. The quetzal sites: above. The Ancient tablets: Carrallanger's and Lassar's stay not validated, since no saved page ties those two tablets to Desert Treasure I (their item pages were not asked for).
- New item rows the place pages name: the Ardougne cloak (the Monastery for every tier, the Farm from the second) and the Desert amulet (Nardah, tiers 2 to 4).
- Not validated, three rows and one destination: the Carrallanger and Lassar tablets, the scroll of redirection (D7) and the Book of the Dead's teleport to Hosidius (its page is not saved).
- Coverage of the saved sections (validate-transports): 1,330 ways, 752 name a method (56 %): strategy pages 190 of 272 (69 %), task pages 4 of 4, place pages 558 of 1,054 (52 %). 77 transport-like links no row resolves remain, most often Sailing's facilities and boats ("Greater teleport focus (facility)", "Mooring point", "Teleport to Boat"), tablets used on an item ("Slepey tablet"), skill capes, the quetzal whistle and the house tablets of a town.

**Removed monsters (review finding 15).** `goneOf` reads the wiki's banner Gone in the lead of a monster page. Of the 637 monster pages the catalogue offers, 33 carry it: 29 Bloodthirsty monsters of Leagues IV (removed on 10 January 2024), the Demons of Balance, Darkness and Light (removed 2018) and the River troll random event. `travel-pages.json` lists them in `goneMonsterPages` and no longer asks for them (604 monster pages, 895 titles, 18 requests), and the Slayer catalogue leaves their rows out (`gonePages`), so the row "Killing", Getting there and the dry run's runs offer them no more. A monster of an event that is still in the game carries no banner and stays: the infobox's `update` names the update post, not an event, and is not read. A side effect: the gone rows' attributes were not known, so four categories now share theirs (Banshees undead, Hydras dragon, Kurask and Turoth leafy).

**The dry runs and the golden lines.** The real pages found two faults of the check of task 8, not of the route code: a picked monster of a task without a table and without places of its own shows its fellows' places (finding 8), which the check did not count as places of the data (746 views before the fix); and a method without its destination that stands beside the open method of a suggested way's step (Outpost: "Ardougne Teleport. Spirit tree to the Battlefield of Khazard.") is no destination missing, only one shown as met is. The floor of ways that name a method was measured again with the place pages, as task 3's behaviour 6 says: 696 of the 1,222 ways on the 235 pages the views read, 56.96 %, so 56 (69 on the strategy sections alone). The golden table: 30 lines, 0 differ. No line changed by the place pages (every line stands on a strategy page); the two Barrows lines (BKR, Kharyrll) now expect their by-hand statuses (A unmet, B met, B marked met) in place of `withDefault` (not checked for all three), because the shipped table validates the fairy ring and Kharyrll Teleport. With the invented account on a Konar task (`--account`): 76 runs, 40 suggestions, OK.

| Four banks, saved data | Before (Q1's default) | After |
| --- | --- | --- |
| Views (runs) | 4,365 | 4,200 (33 gone monsters, 5 forms) |
| Places | 29,105 | 19,854 (a picked monster shows its own page's places, not every row of the task) |
| Routes (places with a route) | 394 | 13,889 (travel-pages held: 885 pages) |
| Suggestions: early, mid, late, edge | 22, 22, 52, 22 | 3,373, 4,887, 5,129, 4,092 |
| Share of routes with a suggestion | 5.6, 5.6, 13.2, 5.6 % | 24.3, 35.2, 36.9, 29.5 % |
| Views with a suggested way | 22, 22, 52, 22 (0.5 to 1.2 %) | 1,581, 1,817, 1,999, 1,749 (37.6 to 47.6 %) |
| Ways not checked (mid), by cause | 517: 313 not validated, 164 no method, 30 connectors only, 10 no destination | 33,327: 24,198 no method, 3,913 no destination, 2,258 connectors only, 2,134 not validated, 824 condition not read |
| Faults, requests | 0, 0 | 0, 0 |

With the pages saved and the table as it was (before the validation): suggestions 821, 1,736, 1,729, 821 of 14,444 routes (5.7 to 12.0 %). Times: the slowest view 8.8 to 9.5 ms, the slowest first view with its parse 26.9 to 43.4 ms, the pass 5.6 to 6.0 s.

**The loader of travel-pages, checked.** The first load asks for the text of every title of the list: 18 requests (895 titles), about 6.3 MB as R3 measured them. The copy is kept in the app's cache (`wiki-cache/travel-pages.json`) and is fresh for seven days; after that, each refresh is a revision check of every title, 18 small requests of ids and times, and the text of the pages whose revision changed or that are not held (one more request per 50 changed pages; a quiet week costs the 18 alone). No view waits for the first copy (`get(name, { wait: false })`, task 6); the app now rests 1,500 ms between two of its requests (`TRAVEL_PAGES_PAUSE_MS`, `datasetDefinitions({ pauseMs })`), so the first load runs in the background in about half a minute, the wiki gets no burst, and a view's own request to the wiki's one lane goes between two of them. While the download runs the card says "Some wiki data is still downloading: Places and monster pages. The places and ways below are shown without it until it arrives." (the registry's `loading(name)`, the view's `loading`); only a dataset that is not there and not downloading is said to want the connection checked. A copy cached before this work still reads: the titles the list no longer names drop out at its next check.

**Still open.**
- The seeded smoke profile still gives its nine places (Ungael and the Blue dragons task's) the stand-in pages under their titles (`TRAVEL_STAND_INS`). The fixtures now hold the saved pages of all nine; taking them needs `seededRunProblems` to accept a held page without a section (Dragon Nest's, Ungael's own) as a place without a route.
- The rows and the destination that stay not validated (above), and the links without a row: Sailing, skill capes, the quetzal whistle, the ring of the elements, the crystal teleport seed, the house tablets of a town. 94 parts of a row with destinations name none of its destinations (Sarachnis' grown tree; Outpost's spirit tree to the Battlefield of Khazard, no destination of the row).
- The entrance descriptions of the place pages (the rest of finding 10) stay ways that are not checked: 24,198 of the mid bank's.
- The packaged app in `E:\Koding\GearScape-app` gets this work only when the user copies the new build of `out\GearScape-win32-x64` over it; `npm run package` and the packaged `GearScape.exe --smoke` passed (`SMOKE OK (images 0, outbound 0)`). This work did not write there or stop the app.

(Section 13 says what of this a review of the validated work changed, and what is open after it.)

## 13. Review of the validated work (2026-10-15) and what stays open

A review of the work of section 12 raised eight findings (four major, four minor). All eight were applied; none was rejected. Where a fix went in another form than the review proposed, the line says how and why. The project lead's rulings on Q1 to Q4 stand in section 3.1 as given. No request was sent to the wiki in this round; nothing was read from a `.runelite` folder. Commits `eec9898` to the commit of this section on `rebuild/account-helper`, each with its tests; two of them left a test of another file failing until the next commit fixed it (`1c1ee90` until `7060155`, `48ebe50` until `e75d6ee`; history is not rewritten).

**Applied.**
- 1 (major, fairy codes): every way through BIP, BJS and CLR has to leave the ring's island, so what that takes is the code's: BIP 50 Agility ("Empty island with a shortcut to enter Mort Myre, requiring level 50 Agility."), BJS Regicide and 76 Agility ("76 Agility is needed to jump off the island."), CLR Monkey Madness I, 48 Agility and a ninja or kruk monkey greegree ("In addition, 48 Agility and a Ninja monkey greegree or Kruk monkey greegree are required to exit the agility course …"); 19 codes, all validated. The sentence of section 12 that ruled these needs out is replaced. Two golden lines (36 checks): Zulrah 2 by BJS at 70 Agility and Marim 1 by CLR without a greegree, unmet for A, B and B marked (B: Regicide and Monkey Madness I finished; the house's fairy ring is a mark of B marked). Marim is read in the view of the Monkeys task (`activity` of a golden line); the fixtures gained the saved pages Marim and Slayer task/Monkeys (0.94 MB).
- 2 (major, nested requirements): the lines of a method and of a place's access are said for the parts of a requirement opened down to what is no `all`, so a code's or the house ring's line names what the account lacks of the ring, never a finished Fairytale II. Done in `methodView` and `linesOf`, not in `allOf`: a MethodRef keeps its shape.
- 3 (major, what the words require): (a) a whole access line "Requires either N Skill or N Skill (to …)" is any of the levels (D15; the Pyrefiends' God Wars Dungeon row is now all of [Troll Stronghold partial, either level]); (b) the section's opening words "Accessing it requires …" (`parseWays(…).access`, read by `requirementOf`: choices by "or", all of them by "and", brackets left out) are the place's access whichever route the place shows, the boss's strategy page's included; a sentence of that form GearScape cannot read all of is a `PLACE_NOTE`. The review placed the sentence in the page's lead; on God Wars Dungeon it stands in the opening words of its "Transportation" section, which travel-pages holds, so no change of the loader was needed (it keeps no lead). (c) Every "requir…" of a way's words is read (`requiresOf`): levels, quests, diary tiers and Combat Achievement tiers joined by "and" up to a mark or a word of purpose; what the way's methods, its condition or the place's access already ask says nothing; of a way that names one method, such a requirement outside a sentence of a choice is a condition of the way (Scabarites' AKP at 62 Agility, Jatizso's DKS at 57); any other makes the way `unread`, and a suggested way that is unread says `ROUTE_SUGGESTED` with `unread: true` ("… your account can use it as far as GearScape checks it. … The wiki's words below name a requirement GearScape does not check."), an optional parameter of the code rather than a new one. At 40 Strength and Agility the God Wars Dungeon of its four bosses is folded ("Missing: Strength 60 or Agility 60."); with Troll Stronghold not started the Aviansie view says "Not known: Troll Stronghold (partial completion) or Easy Combat Achievements." (the Combat Achievements no sync says).
- 4 (major, causes of "not checked"): three causes, three sentences. `ROUTE_OTHER_SPELLING` (method, link) for a link that names a validated row only in another case ("Kharyrll teleport"); `ROUTE_UNKNOWN_DESTINATION` (method, place) for a place a way names right after a method with destinations, none of them (the name after "to", its words in capitals, at most six: "Barbarian Assault", "Tithe Farm"); `ROUTE_NO_DESTINATION` reworded "GearScape cannot tell which destination of {method} this way uses, so it is not checked.", true also where the wiki names one in words GearScape does not read. New destinations, quoted: the minigame teleport to Soul Wars, the gnome glider to Lemantolly Undri (partial One Small Favour), the spirit tree to the Feldip Hills. A Part keeps its words as the wiki writes them (`text`, 5.4).
- 5 (minor, monsters of no main-game place): `notInGameOf` leaves out, beside the banner Gone, a page whose lead holds `{{Deadman permanent}}` (Giant goblin, TzTok-Jad-Rek), whose title ends "(PvM Arena)" (10) or "(Nightmare Zone)" (13), or whose infobox id begins with "override" (Definitely Not Dusk). The review's curated list is `NOT_IN_GAME` of `build-travel-pages.mjs`: each rule but the two banners holds its words of the lead ("used for the 2014 and 2015 Clan Cups", "the Nightmare Zone", "accessible during the Raging Echoes League and Demonic Pacts League"), and a page whose lead lacks them stops the build; the titles themselves stand, generated, in `goneMonsterPages` (59). travel-pages asks for 869 titles in 18 requests (17 of 50 and one of 19); a cached copy drops the 26 at its next check.
- 6 (minor, long lists): a list of clauses joined by commas or semicolons whose last two methods are joined by "or" is one choice however long its clauses, within a sentence and without an "and" or a dash between them (a list of things all needed, a description of the method); on the saved sections this changes two ways, the Catacombs of Kourend's and Kourend Castle's (Xeric's talisman, Kourend Castle Teleport or the ring of returning).
- 7 (minor, a boss as a task's monster): the first place of a monster's list in a task's view (picked, or a group of D16) takes the route of the monster's own strategy page where it is a boss of the catalogue or a special of the entry ("Vorkath/Strategies" for Ungael on the Blue dragons task), the place its words name, else the first.
- 8 (minor, evidence): `validated: true` needs at least one quote also where the owner needs nothing or only what the bucket backs; an item row whose requirement is its item is the one exception (D27). Quoted now: the four standard spells (their row of "Standard spellbook" names no quest), the minigame teleport ("a free teleport every twenty minutes"), Last Man Standing, the Wilderness obelisk, the magic carpet ("Players may quickly travel to certain locations by using magic carpet rides …"), Ver Sinhaza, Xeric's Glade and Heart ("All teleports are available by default except for Xeric's Honour."), the Digsite, the Tree Gnome Stronghold's spirit tree and the gliders Ta Quir Priw and Kar-Hewo. No saved page says the charter ship, the swamp boaty or the Wilderness lever need nothing (the charter ship's page lists destinations with requirements of their own): the three are not validated. 124 rows, 118 validated; 50 destinations, 49 validated.

**Measured after the fixes** (saved data, no request; before: section 12).

| Four banks, saved data | Before (section 12) | After |
| --- | --- | --- |
| Views (runs) | 4,200 | 4,070 (26 monster pages of no main-game place, 5 forms) |
| Places, routes | 19,854, 13,889 | 18,944, 13,324 |
| Suggestions: early, mid, late, edge | 3,373, 4,887, 5,129, 4,092 | 4,054, 5,516, 5,232, 4,740 |
| Of them, words that hold a requirement not checked | — | 345, 630, 687, 630 |
| Views with a suggested way | 1,581, 1,817, 1,999, 1,749 | 1,672, 1,883, 1,950, 1,820 |
| Ways not checked (mid), by cause | 33,327: 24,198 no method, 3,913 no destination, 2,258 connectors only, 2,134 not validated, 824 condition not read | 31,225: 23,038 no method, 2,347 no destination, 984 a destination not known, 951 another spelling, 2,123 connectors only, 1,028 not validated, 754 condition not read |
| Faults, golden lines, requests | 0, 30 (0 differ), 0 | 0, 36 (0 differ), 0 |

Coverage: 710 of 1,246 ways on the 243 pages the views read (57.0 %; the floor 56). validate-transports: 1,330 ways, 752 name a method; 90 parts of a row with destinations name none of them (94 before); 0 problems. Times: the slowest view 8.0 to 10.6 ms, the slowest first view with its parse 27.5 to 37.0 ms, the pass 5.7 to 6.1 s. With `--account` (an invented "Test Main", mid bank, on a Konar task of Blue Dragons in Taverley Dungeon): 76 runs, 41 suggestions, OK. `npx vitest run`: 130 files, 5,329 tests. `npm run smoke`: `[fresh] SMOKE OK (images 0, outbound 0)`, `[seeded] SMOKE OK (images 133, outbound 0)`. `npm run package` and the packaged `GearScape.exe --smoke`: `SMOKE OK (images 0, outbound 0)`. validate-curated, validate-slayer, validate-transports: 0 problems; build-travel-pages --check and check-parsers: OK.

**Still open.**
- The wordings this round added or changed wait for the user's yes, as Q2's did: `ROUTE_OTHER_SPELLING`, `ROUTE_UNKNOWN_DESTINATION`, the reworded `ROUTE_NO_DESTINATION`, and the `unread` form of `ROUTE_SUGGESTED` (5.3, amendment §9.9).
- The charter ship, the swamp boaty and the Wilderness lever are not validated, and the charter ship's destinations, each with a requirement of its own on its page (Mos Le'Harmless: Cabin Fever; Port Tyras: Regicide; Prifddinas: Song of the Elves …), are not in the table; a connector in a chain still asks nothing. The magic carpet keeps `sharedBase: true` although the quote that validates it says "some destinations are unavailable until certain quests have been completed": its destinations other than Sophanem are not in the table either.
- The minigame teleport's destinations the place pages name and the table lacks (Barbarian Assault, Castle Wars, the Nightmare Zone, Tithe Farm, Giants' Foundry, the Rat Pits, Trouble Brewing, the TzHaar Fight Pit …): their requirements stand on the saved page "Minigame Teleport", and `ROUTE_UNKNOWN_DESTINATION` names them until they are curated.
- The digsite pendant's page says it "requires completion of The Dig Site quest and the spell learnt from one of the archaeologists in Varrock Museum to make or use"; the row asks for the item alone.
- 12 links name a row only in another case and stay not checked (`ROUTE_OTHER_SPELLING`); only a request of the wiki's redirects, which Q1 did not name, could settle them.
- Of the words of a way, only levels, quests, diary tiers and Combat Achievement tiers are read; coins, items, one-time unlocks, a passive "is required" and the noun "requirement" stay unread and soften the suggestion. Of a place's access only the form "Accessing it / Access to / Entry to / Entering … requires …" of a section's opening words is read; "requires a spade to access" (Brine Rat Cavern) and "requires a Salve amulet to enter" (Tarn's Lair) are no such form and stay in the opening words. A sentence of a page's lead before its first heading would need travel-pages to keep the lead, and a new copy of every page.
- Seen in passing: Marim's "The level 90 Ape Atoll Teleport …, as well as the equivalent magic tablet" is read as a chain of the spell and the tablet ("as well as" is no word of a choice); a chain asks for more, so it hides no closed way.
- Still open from section 12: the seeded smoke profile's stand-in pages; the rows and the destination not validated there and the links without a row; the entrance descriptions of the place pages (23,038 ways of the mid bank name no method).
- The packaged app in `E:\Koding\GearScape-app` gets this work only when the user copies the new build of `out\GearScape-win32-x64` over it; this work did not write there or stop the app.
