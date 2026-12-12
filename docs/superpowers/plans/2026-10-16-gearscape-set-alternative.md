# GearScape — The set alternative: Implementation Plan

**For agentic workers: implement task by task; each task is done when its tests and the whole suite pass and it is committed.**

> **Amended 2026-10-16** by [No blank cells in "From my bank"](2026-10-16-gearscape-no-blank-cells.md): D2, D3, D5, D8 and Q5 below no longer decide when a cell stays empty.

**Goal.** Three pieces of work that share one mechanism, in this order.

1. **Switches from the bank** (the Abyssal Sire fix, reported by the user on 2026-10-15). In "From my bank", a gear-switch cell of a wiki inventory whose item (and its equivalents) is not found gets a stand-in from the bank, taken only from what the page's own tables list beside or for that item, and only where the stand-in is of the item's own combat class.
   - First a found alternative the wiki writes in the item's own cell ("Blood ancient sceptre / Ancient sceptre").
   - Then the pick of that slot by the tables that name the item ("Scorching bow" is the Ranged tables' `weapon1`: their bank pick, the Toxic blowpipe, stands in).
   - Then a found alternative of another row of the same lists.
   - A special-attack cell takes a special-attack weapon from the special lists of the tables that name it, and never one where the wiki's item carries a property the stand-in lacks (the poison of "Dragon dagger(p++)").
   - The stand-in is drawn with its own icon and a fixed sentence that names the wiki's item and says why it stands in. The wiki's item stays in the folded "not found" list.
   - Recommended stays the wiki as written.
2. **Set setups.** Whenever the account holds a complete set that a gear table of the activity names, GearScape offers that table with the set worn as a setup of its own, "From my bank" only, listed under "More setups" right after its table. It says plainly that it cannot compare the set's bonus without a damage calculation. It never claims that the set is better or worse, and nothing depends on damage numbers.
3. **Void with switches**, only where the wiki itself switches Void helms: where an inventory of the activity's page is carried with a Void set of one style and holds the Void helm of another (Theatre of Blood "Learner/Void", Zulrah "Zulrah (hybrid)", Barrows "Magic (High level)"). There GearScape offers one setup that wears the Void top, robe and gloves with the helm of the wiki's worn style, and draws that very inventory of the wiki, filled from the bank by the stand-ins of part 1. GearScape adds a switch only where that inventory lacks a weapon of a style it switches to. What no longer fits in 28 cells is listed, never dropped. The per-style Void setups of part 2 stay offered beside it.

**Architecture.**

- **Part 1.**
  - A new module `src/shared/setup/switches.js` knows the role of an inventory cell and keeps a role book. The role comes from the activity's own tables: the wiki cells that name the item (a slot or weapon list, else a special list), and the item's own combat class. The role book holds the bank selections of the activity's tables (worked out once per call form) and finds a stand-in for a role.
  - `annotateInventory` asks the book for a stand-in where a gear-switch cell is not found, and keeps the wiki's item in `notFound`.
  - `buildSetup` and `otherInventories` hand it what the setup on screen wears and carries. The engines key the inventories below a setup by the setup on screen.
  - The dry run checks every stand-in, and every cell left empty, with a reading of its own.
- **Part 2.** A curated, source-cited table `src/shared/data/equipment-sets.json` becomes the one source of every set.
  - It holds 14 sets in two kinds:
    - **gate**: the four sets of today, whose pieces are worn with the full set only;
    - **bonus**: Justiciar, Obsidian, the five other Barrows sets and the three Moon sets, whose pieces stay items of their own.
  - For each set it holds the pieces, the styles it serves, the companion weapon, the enhancer (the Amulet of the Damned for the Barrows sets), the clashes and the effect as the wiki states it, with quotes held to saved pages.
  - The condition table keeps its rule rows and loses its `sets` block. Every reader of that block moves to the new table.
- **Set tabs.** `namesSet()` joins `setStatus()` in `conditions.js`. `selectSlots` learns to walk a table with one set forced on, its companion and enhancer in hand and the Elite/plain pieces of a group standing in for each other. A new module `src/shared/setup/setTabs.js` decides which set tabs and which "Void with switches" tab a call offers, with ids of their own. The strip order moves from the panel to `src/shared/setup/strip.js`, so the engines and the panel order tabs with one function.
  - `buildSetup` builds a tab, lays the wiki's switching inventory out for the switches tab and writes the new notes.
  - `checkSetup` holds tabs and switches to rules of their own.
- **Engines and panel.** The engines put the tabs into the setup view, accept their ids as a choice and check them in `selfCheck`. The setup panel lists them in "More setups" after their table, with a quiet count on the table's button, and the inventory marks a switch cell GearScape added.
- **Verification.** A set pass of the dry run with a check of its own runs over every saved strategy page with two new synthetic banks. The smoke run opens a "Void with switches" setup.

**Tech stack.** As before: Electron 44, Electron Forge 7 with webpack, JavaScript ES modules, Vitest 5 under plain Node. No new dependency.

**Specs.**
- Amendment: `docs/superpowers/specs/2026-10-13-gearscape-setup-advisor-design.md` ("§n"):
  - §7.2 (sets);
  - §8.2 (the default variant);
  - §8.3 step 2 (decide sets) and step 3 ("Sets");
  - §8.5 (`FILL_STAT`);
  - §9 (the reason catalogue);
  - §10.2 (substitutes), §10.3 (gear switches), §10.6 (found-only);
  - §11.4 and §11.5 (Slayer);
  - §16.2 (variant tabs), §16.5 (inventory);
  - §18.1 (the golden pages), §18.3 (invariants);
  - §21 (settled points; the weapon fill there is what a stand-in of the kind `fill` is).
- Wilderness spec: `docs/superpowers/specs/2026-10-15-gearscape-wilderness-risk-design.md` ("W§n"), §5.6 step 1 ("No set is worn") and §11 ruling 6 ("No sets in version one").
- Look and motion: `docs/superpowers/specs/2026-10-13-gearscape-look-and-motion.md` ("L§n"), §3, §4, §6, §8, §9 and §10. Its §13 is "Progress" (stage 3b part 1); this plan adds §14.
- Earlier plans:
  - `2026-10-13-gearscape-stage-2a-boss-setups.md`;
  - `2026-10-14-gearscape-stage-3a-slayer.md`;
  - `2026-10-15-gearscape-wilderness-risk.md`;
  - `2026-10-15-gearscape-stage-3b1-progress.md` ("3b1 plan"), whose structure is the model of this one.

  Their sections 5, with the "As built" notes, are the contract of the code this plan builds on.
- The user's wishes: `user-feedback-2026-10-14.md` in the session scratch folder. Its sections are "Sets, and Void at Chambers of Xeric" and "Switches from the bank: Abyssal Sire". The scout's facts are in `scratchpad/set-alternative/scout.md` ("scout §n"); the measures of this revision are in `scratchpad/set-alternative/review3/` (2.5).

Do not read `docs/superpowers/plans/2026-10-13-gearscape-stage-1-foundation.md`. Read the code under `src/` and `test/`.

**Baseline.** Branch `rebuild/account-helper` after the last commit of stage 3b part 1 (its task 12 and the review notes of its built work). Before task 1, the implementer confirms in this header (section 12 wrote them at `8394fda`):
- the commit: `8394fda`;
- the number of test files and tests: 163 files, 6,211 tests (`npx vitest run --maxWorkers=4`);
- the count of the catalogue that `reasons.test.js` pins: 220 (218 at `2f836ef`, and `REQ_CHOICE_MISSING` and `REQ_CHOICE_UNKNOWN` of the review of stage 3b part 1's built work), so 235 after this plan;
- the last rule number of `checkSetup` and the last section of the look and motion spec, as stage 3b part 1 left them: rule 19 (§18.3; the lines of the Wilderness are "risk n"), so rules 20 to 24 of 5.4 stand as numbered; §13 "Progress", so this plan's §14 stands.

These pass before task 1 and after every task:
- `npx vitest run` (with `--maxWorkers=4` where the run under full parallel load is flaky; the report says so);
- `npm run smoke`;
- `npm run package` with the packaged `GearScape.exe --smoke`;
- `node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge`.

**Order.** After stage 3b part 1, before stage 3b part 2 (Skilling and Upgrades, without damage numbers), the RuneLite clipboard export and stage 4. The damage calculator (stage 2b) is deferred by the user's ruling ("We can wait with the DPS calculator"), not planned. **Before task 6**, the project lead puts Q1 (Void at Chambers of Xeric) to the user together with the rule of D23 (where "Void with switches" is offered), since both answer the user's own question; tasks 1 to 5 do not depend on the answer.

**Review.** Reviewed twice on 2026-10-15 (a game review and a build review) and revised on 2026-10-16. Section 11 records each finding and what became of it.

**Trued to HEAD.** Written while stage 3b part 1 was still being built (the scout read the code up to about `2f836ef`), the plan was trued to `8394fda` on 2026-10-16. Section 12 lists each correction, and the problems that no correction could settle without a new decision.

---

## 1. Global Constraints

These bind every task. A task that cannot keep one of them stops and reports; it does not work around it.

### 1.1 Data and network

1. Never read anything under the user's home `.runelite` directory. Never contact `sync.runescape.wiki`.
2. Never print, copy or commit real account data.
   - Fixtures use invented account names ("Test Main") and the synthetic banks of `test/fixtures/setup/banks.json`: the four of stage 2a and the two this plan adds (`void`, `sets`; task 4).
   - The regression test of the Abyssal Sire uses a bank invented for it. The user's bank, which the project lead used to reproduce the bug, appears nowhere.
3. Requests to the wiki are sent by one script alone, `scripts/data/fetch-sets.mjs` of task 4, and only for the titles of section 2.3.
   - **At most 2 requests to the wiki for this whole plan**, over every run.
   - The scout's request of 2026-10-15 is imported, not sent again (2.3). It counts against the budget as the first.
   - Requests are single and serial, with User-Agent `GearScape/2.0 (OSRS account helper; dev)` and at most 50 titles a request.
   - Each is logged with the bytes of its answer in `SAVED\set-alternative\data\requests.json`, the folder the brief of 2026-10-16 names (section 12, problem P2, settled in task 4). The script reads its count from that log and refuses to send, or to import, once the log holds 2 wiki requests.
   - Without `--yes` the script prints what it would send and sends nothing.
   - No other task sends a request. A task that believes it needs another stops and reports.
4. The saved data comes first. `SAVED` is `E:\Koding\gearscape-saved-2a`. `scripts/data/saved.mjs` stays the one module that knows its layout, the new folder `set-alternative` included (task 4).
5. Tests run under plain Node with no network, no Electron and no real files outside temp directories. Fixtures live in `test/fixtures`. No test reads the saved-data folder.

### 1.2 Code base rules (enforced by `test/shell.test.js`, `test/renderer/page.test.js`, `test/renderer/views/index.test.js`, `test/renderer/motion.test.js`, `test/renderer/theme.test.js`, `test/preload.test.js`, `test/main/ipc.test.js`)

6. ES modules. Node built-ins are imported with the `node:` prefix.
7. Only `src/main/index.js` and `src/preload.js` import `electron`.
8. `src/shared` imports nothing outside `src/shared`. JSON files under `src/shared/data` count as inside.
   - Only `src/main/index.js` imports `src/shared/data/index.js`.
   - Pure functions take the tables as arguments.
   - Scripts and tests read the JSON files with `readFileSync`.
9. `src/main/ipc.js` and everything it imports stay free of Node built-ins and of electron.
10. All network and file access happens in the main process. The renderer talks only to `window.gearscape`, and only `src/renderer/index.js` touches it.
11. No inline event handlers: `data-action`, `data-input`, `data-enter`, run by the delegated listeners. Every action a view defines is used by its markup, and every name its markup uses is defined.
12. Every interpolated value goes through the `html` tag; `raw()` only for constants of the source. Only `src/renderer/index.js` writes `innerHTML`. A tab id carries a wiki variant id and is data.
13. `render(data, state)` is pure. Images load from `https://oldschool.runescape.wiki/images/` only.
14. The production Content Security Policy is unchanged.
15. A stylesheet:
    - styles no class that neither the page nor the renderer uses;
    - uses no token that `app.css` or `theme.css` does not define;
    - declares no animation outside `motion.css`;
    - fades only colours, `opacity` and `transform`;
    - has no font size under 11 px (L§6).

    Choosing a tab is a position of "More setups" and answers as every position does (L§3, L§4). No new animation.
16. Unknown is never shown as zero, and never turned into yes or no. A set is complete only for a known bank. A stand-in is chosen only from what the bank is known to hold.
17. UI text is English.

### 1.3 Reason rules

18. Every sentence the app shows comes from the reason catalogue (`src/shared/setup/reasons.js`) through `reasonSentence()`, built with `reason(code, params)`.
    - No module composes a sentence.
    - A new or changed sentence is made in one commit together with its catalogue test, the amendment's new §9.12 (section 5.7 of this plan) and section 5.7 itself.
    - Labels of controls and tabs ("Void with switches", "{table} · {set}", "More setups", "+ N switches", "+N setups") are UI text.
19. Sentences say "found in your synced bank" and "not found in your synced bank". No string in `src/` contains "you own", "you do not own" or "you don't own".
20. **No damage numbers.**
    - Nothing in this plan computes, estimates, orders by or depends on damage, accuracy or DPS.
    - `FILL_DPS` stays reserved and refused.
    - No sentence says a set, a stand-in or a setup is better or worse than another.
    - A set tab is never the default and never what the boss list judges by.
    - A sentence may say what the wiki states of a set (`SET_EFFECT`: its words and its numbers, with the page).
21. One mechanism per question. Each of these questions has exactly one function:
    - Whether a cell has a role, and what stands in for it: `switches.js` (`cellRole`, `standIn`).
    - Whether a set is complete: `setStatus()` of `conditions.js`.
    - Whether a table names a set: `namesSet()` of `conditions.js` (the walk and `setTabs.js` import it; no import cycle).
    - Where the wiki switches Void helms: `switchEvidence()` of `setTabs.js`.
    - Which tabs a call offers: `setTabsOf()`.
    - What a switches tab adds to the wiki's inventory: `voidSwitches()`.
    - In which order setups and tabs stand: `stripOrder()` of `strip.js`.

    The one exception is the dry run's own check (tasks 3 and 11), which works its answers out by itself on purpose.
22. Pure logic takes plain data in and returns plain data out. No `Map` or `Set` crosses IPC, no function reads the clock, and building the same thing twice gives the same result.

### 1.4 Process

23. Test first: write the named tests of a task, see them fail, then write the code.
24. One commit per task on the current branch, with the message the task gives and a second `-m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`.
    - Small commits inside a task are welcome while the suite passes at each.
    - Never push. Never rewrite history. Never `--no-verify`.
25. Dev scripts live under `scripts/`, are `.mjs`, run under plain Node 22.7 or newer and take the saved-data root as `--saved <dir>`.
26. A number a test pins that this plan does not state is worked out by hand from the fixture, and written next to the assertion as a comment that shows the working.
27. A task that changes a name or a shape of section 5 changes that section in the same commit and says so in its report. A report is brief: contract deviations a later task must know, and problems that are really open.
28. Text files stay LF (`.gitattributes`). `git diff --check` is clean before every commit.
29. The user may run the packaged app from `E:\Koding\GearScape-app`. Never stop it, and never write into that folder. Never touch `E:\Koding\GearScape-app-next`.

---

## 2. Saved data and research

### 2.1 What `SAVED` holds for this work

Measured for this plan and by the scout on `SAVED` with throwaway scripts in the session scratch folder (not kept). None of it is account data.

- **Strategy pages.**
  - 155 pages of the gear-tables dataset (`review-opus2-b41c/data/recpages_0..3.json`), parsed by the app's `parsePage` into 553 variants.
  - Among them `Abyssal Sire/Strategies` (34,480 characters, revision of 2026-10-06T18:19:24Z), `Chambers of Xeric/Strategies` (90,448), `Theatre of Blood/Strategies` (82,904), `Zulrah/Strategies` (47,476).
- **Set pages saved earlier.** In `wilderness/wiki/`, one text file per page:
  - `Void_Knight_equipment.wiki.txt` (rev 15363192): the set effects table, lines 20–32, and "In addition to one of the three helmets, the player also needs to wear all of the items below", line 34;
  - `Crystal_equipment.wiki.txt` (rev 15355197): line 95, "Each crystal armour piece has a bonus effect …";
  - `Barrows_equipment.wiki.txt` (rev 15365992): the six set effects, lines 85–130;
  - `Slayer_helmet.wiki.txt` and `Salve_amulet_ei_.wiki.txt` (the Salve stacks with Void).

  Also the leads of "Elite Void Knight equipment" and "Obsidian armour" (`stage-3a/data/leads_0.json`, `stage-3b/data/leads_0.json`) and "Slayer equipment" (`stage-3a/data/docs_0.json`).
- **Items.**
  - The `infobox_item` rows, `equipment.json` (with bonuses and weapon categories) and `equipment_aliases.json`.
  - Every id of every set piece, with its version class, is listed in scout §C and in `scratchpad/set-alternative/data/ids.txt`. The app's index resolves them through names, aliases and item-page copies.

### 2.2 What it lacks

- **The pages of the sets that are new to the app:**
  - Justiciar armour;
  - the three Moon armours;
  - the whole Obsidian armour and Elite Void Knight equipment pages (only their leads are saved);
  - Amulet of the Damned (the enhancer of the Barrows sets, D14) and Berserker necklace (an enhancer left for later; section 8).

  Also the pages of armour whose bonus is per piece or that has no set effect, which are evidence for leaving them out (D12): Inquisitor's armour and Inquisitor's mace (rev 15272741: since 22 July 2026 "The inquisitor's armour's set effect of an additional 1% crush accuracy and damage has been redistributed to the hauberk and plateskirt"), Torva, Oathplate, Sunfire fanatic, Virtus, Bloodbark.
- **Nothing else.** Every other fact this plan needs (tables, inventories, items, bonuses) is in `SAVED`.

### 2.3 The requests of this plan (task 4)

- **R1 (sent by the scout on 2026-10-15T20:28:36Z; imported, not sent again).**
  - Request: `action=query&prop=revisions&rvprop=content|ids|timestamp&rvslots=main&formatversion=2&redirects=1`.
  - Titles: Inquisitor's armour, Justiciar armour, Blood moon armour, Blue moon armour, Eclipse moon armour, Berserker necklace, Amulet of the damned, Obsidian armour, Elite Void Knight equipment, Oathplate armour, Torva armour, Virtus robes, Sunfire fanatic armour, Bloodbark armour, Inquisitor's mace.
  - Answer: 85,582 bytes, HTTP 200, saved as `scratchpad/set-alternative/data/setpages_0.json`, with its log line in `scratchpad/set-alternative/requests.log`.
  - Revisions: Berserker necklace 15182894, Amulet of the Damned 15322522, Elite Void Knight equipment 15364065, Obsidian armour 15161777, Justiciar armour 15317857, Bloodbark armour 15340143, Inquisitor's armour 15272741, Inquisitor's mace 15317314, Virtus robes 15315044, Torva armour 15208294, Sunfire fanatic armour 14911113, Blood Moon armour 15353080, Blue Moon armour 15347382, Eclipse Moon armour 15347390, Oathplate armour 15363591.
  - `fetch-sets.mjs --import <that file> --log <that log>` writes the answer to `SAVED\set-alternative\data\pages_0.json` and the log line to `SAVED\set-alternative\data\requests.json` with `"by": "scout"` (P2, settled in task 4).
  - As built (task 4): imported on 2026-10-16, byte for byte (85,582 bytes, the fifteen titles at the revisions above). The log holds 1 wiki request; R2 was not sent.
- **R2 (only where R1 cannot be imported).** The scratch folder may be gone when this plan is built. Then the same request is sent once with `--yes`, logged with `"by": "fetch-sets"`. On 2026-10-16 it is there: `setpages_0.json` (85,582 bytes) and `requests.log` with its one line, as R1 says.

### 2.4 Shapes and counts the decisions rest on

- **Switch cells by role** (measured with the app's modules over the 155 pages, 371 inventories, one entry per item of an inventory). The 1,735 equipment cells divide as follows:

  | Group | Cells |
  | --- | --- |
  | Named by a `special` list of a table of the same page | 355 |
  | Named by a list for their slot of a table of the same page | 949: 806 by tables of one combat class, 130 by tables of several, 13 only by tables of mixed or no class |
  | Named by no table of the page | 431 (126 of them weapon-slot items) |

  - The most common items no table names are utility items: Book of the Dead (56 inventories; magic by its bonuses), Salve amulet (e) 23, Pendant of Ates 11, Digsite pendant 11, Phoenix necklace 11, Xeric's talisman 9 (magic by its bonuses), Explorer's ring 4, Ring of dueling, Dramen staff (melee by its bonuses), Bracelet of slaughter, axes, pickaxes, greegrees, a pet rock.
  - The output is in `scratchpad/set-alternative/data/roles.md`.
- **The class of a table is the class of its first-row weapon** (`tableClass`, `src/shared/setup/activity.js` 250–254), and `gearTableClass` only where a table lists no weapon. A table can therefore wear the armour of one style and be classed by the weapon of another (the Sire's "Recommended" below). That is why a stand-in is held to the class of the wiki's item, never to the class of the table that names it (D2).
- **Item classes** (`gearClass`, and `weaponFacts().cls` for weapons; measured with `review3/cls.mjs`): Spectral and Elysian spirit shield none; Dragon defender melee; Ava's assembler and Ava's accumulator ranged; Fire cape and Infernal cape melee; Necklace of anguish ranged; Occult necklace magic; the three Void helms none; Slayer helmet (i) ranged; Bandos godsword, Burning claws and Dragon claws melee; Dharok's greataxe melee as a weapon (no `gearClass`); Toxic blowpipe ranged, firing nothing from the ammunition slot (`takes` null); Heavy ballista ranged, firing javelins; Ruby dragon bolts (e) ranged; Rada's blessing 4 none.
- **The Abyssal Sire page.**
  - **Its one inventory.** "Inventory recommendations › Melee and ranged" belongs to no variant (an "extra"). Its gear cells:
    - Ava's assembler: the `cape2` of the Phase 1 and Phase 2 "Ranged" tables;
    - Dramen staff: no list;
    - Bracelet of slaughter: no list;
    - Scorching bow: the `weapon1` of both "Ranged" tables and of "Recommended";
    - Burning claws: the `special1` of "Melee - No defence reduction";
    - Blood ancient sceptre: the `weapon5` of "Phase 1 Magic", in the cell "Blood ancient sceptre (for overheal) / Ancient sceptre"; that table's `weapon4` is the Trident of the Seas.
  - **Its eight tables**, all special (the word "phase", §8.2), none with an inventory of its own: "Recommended" (style "Phase 1 Melee": Torva and Bandos armour with the Fire cape at `cape2`, and `weapon1` Scorching bow, so it is class ranged by its first weapon), "Magic" (Phase 1), "Ranged" (Phase 1), "Melee" (Phase 1), "Melee - No defence reduction", "Melee - Defence reduction", "Magic - Tumeken's Shadow", "Ranged" (Phase 2).
  - **Its special lists.** "Melee - No defence reduction": Burning claws; Voidwaker; Dragon claws / Crystal halberd; Abyssal dagger; Dragon dagger. "Melee - Defence reduction": Elder maul; Dragon warhammer; Bandos godsword; Emberlight > Arclight. "Magic - Tumeken's Shadow": Eldritch Nightmare staff; Accursed sceptre. Phase 2 "Ranged": Elder maul / Bandos godsword; Toxic blowpipe; Dragon claws.
  - **Its bullets** under the inventory read "Special attack weapon of your choice" and "A staff to autocast Ancient Magicks (for long trips)", with a rune pouch of air, blood, death and soul runes.
  - **Poison.** The miasma pool's damage "cannot be mitigated by any type of poison protection … There is enough time upon seeing the pool appear to avoid all damage by running 2 tiles away" (line 46). The inventory packs no antipoison.
- **Pages the stand-in rule is held to besides the Sire** (the game review; checked on the saved pages):
  - **Theatre of Blood, "Entry Mode".** Its table's special list holds Dragon dagger(p++) alone, and its own inventory packs it. The page: "The dragon dagger must be poisoned to instantly kill the Nylocas Athanatos in the Verzik Vitur room. This is not optional". A dragon claw from another table's special list would end the raid.
  - **Vorkath, "Ranged (blowpipe)"** (an example): it wears Ancient d'hide with the Toxic blowpipe and carries Bandos godsword, Dragon boots, Fire cape, Berserker ring (i) and a Super combat potion ("Melee gear for 2 special attacks"). Vorkath's Melee table lists "Elder maul / Bandos godsword / Crimson kisten" as `special3`.
  - **Tormented Demon.** The example inventories carry Dharok's greataxe and Heavy ballista as shield-down punish weapons, whose damage is "increased by X²−16, where X is the weapon's attack speed". The partial table "Shield down (Crush)" names the greataxe; the whole "Melee switch" table, which comes first, does not.
  - **Cerberus.** The Ranged inventory carries the Spectral spirit shield, which only the Melee table lists (`shield1`, "Only when summoned spirits are attacking").
  - **Phantom Muspah, "Magic & Ranged".** Its grid carries the Twisted bow and the Zaryte crossbow with Ruby dragon bolts (e); the Ranged table lists the Armadyl and the Rune crossbow at `weapon4` and `weapon5`.
- **The raids** (scout §B.2):
  - **Chambers of Xeric.** No table, room table, example or inventory names a Void piece; its 90,448 characters hold the word "void" zero times.
    - Its three style tables have no inventory; the five examples have one 28-cell grid each.
    - Its Ranged table names crystal armour in row 3 with the Bow of Faerdhinen in weapon row 3; its Melee table names Blood Moon armour, and Inquisitor's armour with the note "Aids Elder maul / DWH spec accuracy … when using crush"; the Ranged table also names Eclipse Moon armour.
  - **Theatre of Blood.** Every style tab names the whole Elite Void set with the helm of its style.
    - Melee has no inventory and the page no extras, so Melee shows GearScape's default list today.
    - "Learner/Void" is a loadout under the Mage and Range tabs: it wears the Void melee helm and carries the ranger and mage helms, with the Necklace of anguish, Ava's assembler, Occult necklace and Imbued Saradomin cape. The Entry Mode table's own grid also carries the ranger and mage helms.
  - **Tombs of Amascut** names no Void.
- **Where the wiki itself switches Void helms** (this revision, `review3/voidscan2.mjs`; D23). A grid of a page counts where it is the inventory of a loadout that wears a Void helm of one style, or the own inventory of a table that names Void for its style, and it carries a Void helm of another style:
  - **Barrows:** the "Magic (High level)" table's own grid carries the Elite void top, robe and gloves and the Void ranger helm (worn magic, carried ranged).
  - **Zulrah:** the example "Void Mage and Ranged", grid "Zulrah (hybrid)": it wears the Void mage helm and carries the ranger helm with the Toxic blowpipe, Ava's assembler and Necklace of anguish (worn magic, carried ranged).
  - **Theatre of Blood:** "Learner/Void" and the Entry Mode table's grid (worn melee, carried ranged and magic).
  - **Theatre of Blood/Entry Mode** (a page of its own): its table's grid (worn melee, carried ranged and magic).
  - **Not counted:** Theatre of Blood/Hard Mode (its grids carry no Void helm; its prose says "Maging in Elite void can save considerable space when bringing in Elite void ranged as well", which no rule reads); Tormented Demon ("Max Melee/Range" wears the Torva full helm, not Void, and carries the ranger helm); Royal Titans ("Minimal gear switching" names all three helms in one head cell, "Void melee helm + Void ranger helm + Void mage helm", on a table of no class with no weapon list: the table itself is the switching setup, D23).
- **Activities where at least two whole, non-special tables of different classes name the whole Void set** (scout §B.3): Barrows, Gemstone Crab, Giant Mole, Maggot King, Maniacal monkey, Nightmare Zone, Scurrius, The Mimic, Theatre of Blood, Theatre of Blood: Hard Mode, Zulrah. At most of them the tables are alternative methods, not phases of one fight (Giant Mole melee or ranged, Scurrius mid or high level, Maniacal monkey Ice Burst, Ice Barrage or chinning, Gemstone Crab and Nightmare Zone training methods, The Mimic): they get per-style Void tabs (D15), not switches.
- **Inventories that switch between all three styles** (this revision, `review3/multiscan.mjs`). 90 of the 155 pages have tables of at least two classes. Of the pages whose tables name no Void, 18 have a wiki grid whose gear the page's tables name in at least two classes (by the item's own class), and 8 in all three: Dagannoth Kings, Abyssal Sire, Chambers of Xeric, Chambers of Xeric/Challenge Mode, Chambers of Xeric/Challenge Mode/Strategies, Tombs of Amascut, Phantom Muspah, Fortis Colosseum. These eight are where the user's "you have to use mage, range and melee here anyway" is the wiki's own shape (D21).
- **How sets are used today** (scout §A.2, §A.9, the dry runs `dry-final-*.log`).
  - A gate set is worn only when the trial raises the coverage; a tie leaves it off.
  - `SKIP_SET_NOT_USED` was emitted 0 times with every bank: the set's pieces rank at or below the winning pick, so the walk never reaches them.
  - With the late bank, Vorkath "Ranged" lists Void and Masori (f) as equals in row 1. The trial ties, and the setup shows Masori without a word of Void.
- **Fixtures** (`test/fixtures`; rule 5: no test reads `SAVED`).
  - Setup pages: Fortis Colosseum, Dagannoth Kings, Inferno, Chambers of Xeric, Doom of Mokhaiotl, Zulrah, Vorkath, Slayer task/Trolls, One-defence pure, Free-to-play Melee training, K'ril Tsutsaroth, Yama (the twelve golden pages of §18.1). Task 1 adds the Abyssal Sire: thirteen. The folder `test/fixtures/setup` holds 2,990,568 bytes (2.99 MB; unchanged since `2f836ef`, and `fixtures.test.js` says 2.98) under its 3.5 MB cap; the Sire page with its rows is about 0.1 MB.
  - Slayer pages: Slayer training, Slayer task/Kurasks, Basilisk Knight, Alchemical Hydra, Grotesque Guardians. Wilderness pages: Vet'ion, Calvar'ion, Callisto, Chaos Elemental, Crazy archaeologist, King Black Dragon.
  - Not fixtures: Theatre of Blood (82,904 characters with rows; it would take the folder to its cap), General Graardor, Barrows, Slayer task/Abyssal demons, Tormented Demon, Cerberus, Phantom Muspah, Royal Titans. Their shapes are tested on synthetic pages built in the test with item names of the slices, and the real pages by the dry run.
  - Sets the fixture tables name whole (`review3/setscan.mjs`): Zulrah Magic, Ranged and Melee Void, Ranged crystal and Karil's, "Magic (Diary kill)" Ahrim's; Vorkath Ranged Void and crystal, Melee Justiciar; K'ril Ranged Void and crystal, "Melee Tank" Justiciar; Dagannoth Kings "Tribrid (Solo)" and "Ranged (Prime only)" crystal, "Magic (Rex only)" and "Ranged (Prime only)" Justiciar; Chambers of Xeric Melee Blood Moon (and Inquisitor's), Ranged crystal and Eclipse Moon; Yama Mage Void; Doom of Mokhaiotl Ranged Void; Inferno "Learner / First cape" crystal; Fortis Colosseum "Ranged" and "Budget" crystal; King Black Dragon "Twisted Bow / Bowfa" crystal; Callisto Ranged crystal; Chaos Elemental Melee Verac's; Slayer task/Trolls and Slayer task/Kurasks Melee Inquisitor's.

### 2.5 Requests of this planning session

None. The scout sent R1 (one request, logged in `scratchpad/set-alternative/requests.log`). The measures of 2.4 were made on `SAVED` alone, the last ones for this revision with the throwaway scripts `voidscan2.mjs`, `multiscan.mjs`, `setscan.mjs` and `cls.mjs` in `scratchpad/set-alternative/review3/`, which import the app's modules read-only and write only into that folder.

---

## 3. Decisions this plan makes

Reviewers: these are deliberate. Each says why. Section 11 says which of them a review changed.

### 3.1 Switches from the bank (tasks 1 to 3)

| # | Decision | Why |
| --- | --- | --- |
| D1 | **A gear-switch cell and its role.** A cell is a gear switch when its item has an equipment row (§10.3, as today). Its role comes from the activity's own tables, never from the item's data alone. A table is a variant of `kind: 'table'` of the activity (all its pages), whole or partial, special or not. (1) If a weapon list (`weapon`, `twoHanded`) or the list of the item's slot names the item, in any row, part or tier, of a table, the role is `gear`: the slot (a two-handed weapon in `weapon`) and every cell that names it (`cells`). (2) Otherwise, if a `special` list of a table names it, the role is `special`, with its naming cells. (3) Otherwise the cell has no role and gets no stand-in. A role also carries the item's own class (D2); a weapon role its weapon category and what it fires; a special role the marks of its wiki name (D4). | The wiki's tables are the one source that says what an item does in this fight. Equipment data cannot tell a fairy-ring Dramen staff from a melee weapon, a Book of the Dead from a magic shield, or a Bracelet of slaughter from combat gloves: 431 of 1,735 equipment cells are named by no table, most of them utility items (2.4). A weapon list goes before a special list: a weapon the page lists as the main weapon of a style is a style switch (the Toxic blowpipe is `weapon3` of the Sire's Ranged tables and also on a special list). |
| D2 | **The class of a role is the wiki item's own**: `weaponFacts(row).cls` for a weapon-slot item, `gearClass(row)` for any other, null where it has none. A stand-in must be of the same class, null equal to null only. The class of the table that names the item decides nothing. | A table's class is the class of its first-row weapon (2.4). The Sire's "Recommended" wears Torva and Bandos with a Fire cape and is classed ranged by its Scorching bow, so a table-class rule offers its Fire cape "as the ranged cape switch" for the Ava's assembler. The item's own class keeps the Fire cape (melee) off an Ava's assembler (ranged), the Melee table's Dragon defender (melee) off Cerberus's Spectral spirit shield (none), and a carried Toxic blowpipe (ranged) off Vorkath's Bandos godsword cell (melee). An item of no class takes only an item of no class (Elysian for Spectral), which is the cautious reading. |
| D3 | **The candidates of a gear role**, in this order. (1) `cell`: the found alternatives the wiki writes in a cell that names the item (the same row: its other alternatives, tiers and parts), tables in table order, as written. (2) `listed`, then `fill`: the pick of the role's slot in each naming table's bank selection (`selectSlots(…, { explain: false })` for the call): first every pick on its table's list (`wikiRow` not null) in table order, then every fill in table order. A fill stands in for a weapon only where it is of the wiki item's weapon category (equipment.json `category`: a bow for a bow). (3) `row`: the found alternatives of the other rows of the same lists of the naming tables, tables in order, rows ascending. No other table is asked. **Table order**: whole before partial, the wiki's own before `wikiGeneric`, then wiki order; special tables count. **The stand-in** is the first candidate that is held, not broken and not marked, of the role's class and slot (D2), and not taken. **Taken**: a worn pick of the setup on screen; for a gear role, a special-attack weapon it carries; an item any other cell of the same grid names; the stand-in of an earlier cell. A copy counts as taken only while every held copy is in use (`ownership.qty`). | The brief asked for "the slot pick of the page's variant of the switch's style, preferring a pick that is on that variant's wiki list". The reviews showed that "of that style" must mean "of the tables that name the item": at Tormented Demon the whole "Melee switch" table comes before the partial "Shield down (Crush)" table that names Dharok's greataxe, and its Emberlight (4 ticks) would stand in for a punish weapon whose damage grows with the attack speed. (1) puts the wiki's own neighbour first: the Sire's Ancient sceptre for the Blood ancient sceptre ("Blood ancient sceptre (for overheal) / Ancient sceptre"), ahead of the table's Trident. (2) is the table's own choice from the bank, so a stand-in never repeats a judgement `select.js` makes (conditions, broken and marked copies, sets, the Wilderness rule). (3) fills a second cell of one style: at Phantom Muspah the Zaryte crossbow cell takes the held Armadyl crossbow (`weapon4`) after the table's pick went to the Twisted bow cell. A fill is GearScape's estimate: its weapon category keeps it to the kind of weapon the wiki packs. |
| D4 | **A special-attack cell.** Its candidates are the found alternatives of the special lists of the tables that name the item: the naming cell's own row first, then the other rows of the same list in ascending order, tables in the order of D3. A candidate must be of the item's class (`weaponFacts`) and not taken; the special-attack weapons the setup carries are not taken for a special role. A candidate the setup on screen carries (`Selection.special`) is of the kind `carried` and gets no line of its own (as §10.3 does today); any other is `special`. **No stand-in** where the wiki's name carries a property no other item has: a poison mark `(p)`, `(p+)` or `(p++)`. That cell stays empty in bank mode and in the folded list. Today's rule (any carried special for any cell on the variant's special list) is replaced by this one. | The brief: "from the special-attack weapons the setup already carries or the variant's special list". The reviews showed the cases where that is wrong. At Theatre of Blood's Entry Mode the poisoned dagger is "not optional", and a claw from another table's list ends the raid. On Vorkath's Ranged setup the carried Armadyl crossbow or blowpipe would sit in the Bandos godsword cell; the class and the naming lists keep it to "Elder maul / Bandos godsword / Crimson kisten" of the Melee table. On the Sire's "Magic - Tumeken's Shadow" the carried Accursed sceptre would take Burning claws. Rows of the naming table count, not only its row: the Sire's page asks for a "Special attack weapon of your choice", and Dragon claws (`special3` of the table that lists Burning claws as `special1`) is that table's choice. |
| D5 | **Items no table names: no stand-in.** A cell whose item no table names keeps today's `INV_SWITCH_MISSING`, stays an empty cell in bank mode and stays in the folded list. So does a role whose candidates are all missing, taken or of another class. Nothing ranks the bank's items "of that style" by stats for a cell. | A stand-in says "the {variant} setup of this page" lists it or wears it. That is a fact of the page and the bank. An item ranked by GearScape's estimate across the bank would be a guess presented as the page's switch, and would stand in for Dramen staves, axes and greegrees: 126 of the 431 unlisted cells are weapon-slot items, many of them tools. The dry run reports how many cells have no role (`noRole`), so the lead can rule on a fallback later (Q5). |
| D6 | **Utility items** (Bracelet of slaughter, teleports, jewellery, a Dramen staff, a Salve amulet in an inventory) get no stand-in. | They follow from D1: no table lists them for a slot, so they have no role. |
| D7 | **Recommended stays the wiki as written.** Stand-ins are made in bank mode alone, as `substitute` is today (§10.2). **In the Wilderness**, with a risk profile whose switch is on, a stand-in must also be cheap under the limit (`isCheap(riskOf(ctx, id), call.risk.limit)`); else the next candidate is tried, else there is none. With the switch off a stand-in is chosen as anywhere. What it is worth is counted in the inventory's `risk` as any drawn item is. | "Recommended (wiki)" shows what the wiki wrote (§10.6). The role book walks the tables under the risk rule, but the rule's picks include keepers over the limit (the weapon kept, a slot whose best item is over it), and with nothing kept a weapon over the limit: the listed one of least loss (`RISK_WEAPON_UNKEPT` of the role `cheapest`) or, since the review of stage 3b part 1, where no listed weapon is found and no fill is cheap, the fill of least loss (`FILL_STAT` of the basis `leastLoss`, the role `cheapestFill`). In the inventory such an item is not protected, and `RISK_INV_ITEM` would warn about an item GearScape added itself, against the user's "as cheap as possible". None of these picks is cheap, so the rule keeps every one of them from standing in. |
| D8 | **How a stand-in is drawn.** The cell gets `status: 'substitute'` with `chosen` set to the stand-in, so it is drawn with the stand-in's icon (§10.6), `source` set to the held copy, and `standIn: { kind, variantId, slot, cls, ownedId }`. Its reason is `INV_SWITCH_ROLE`. The wiki's item stays in `notFound`, so the folded line counts it and lists it with its price; the full list keeps the stand-in's line, named by its chosen item. A weapon stand-in that fires other ammunition than the wiki's item, or some where the wiki's item fires none, or none from the ammunition slot where the wiki's item fires some (a Toxic blowpipe for a Twisted bow), gets the warning `INV_SWITCH_AMMO`. An ammunition stand-in must be of the wiki item's `ammoKindOf`, never a blessing, and fire from a weapon the setup wears or a weapon cell of the grid holds (found or stood in); weapon cells are judged before ammunition cells for this. | The brief: "drawn with the substitute's icon and a fixed sentence naming the wiki item and why the substitute stands in its place; the wiki item stays in the folded 'not found' list". Without the ammunition rule the Ranged table's arrows, or Rada's blessing 4 where it wears a blowpipe, would stand in for Muspah's Ruby dragon bolts (e). |
| D9 | **One code path for every stand-in of equipment.** Today's special-list stand-in of §10.3 (`onSpecialList` in `inventory.js`) becomes the role `special` of D1 and D4. A variant's own inventories, the page's extras and the inventories shown under a setup all get stand-ins from the setup on screen. | §16.5 said of inventories of no variant "nothing of a table's special-attack list stands in for a cell". That made the Sire's only inventory blind to the bank. The setup on screen is what the player brings the inventory with. |
| D10 | **No antipoison, and nothing else the wiki does not list.** The Sire's inventory packs none. Its page says the miasma pool's damage "cannot be mitigated by any type of poison protection" and is avoided "by running 2 tiles away". GearScape adds no cell, no line and no sentence of its own here. | §10.1: the app annotates the wiki's inventory and never re-plans it. The user asked "and no antipoison?"; the honest answer is the wiki's, which the page states. No task for it. |
| D31 | **The cache keys.** The role book's selections are memoised per context and activity, keyed by the JSON of the call without `activity`, `variant`, `summaries`, `tabs` and `tab`: every other field the walk reads. At `8394fda` those are `taskCtx` (which holds `onTask`; the call has no field of that name), `task`, `monster`, `risk`, `zone`, `wilderness` and `wildernessTask` (`callOf` of `engines.js`, unchanged by stage 3b part 1), and `kcOf`, a function, which JSON leaves out: it is the account's, as the ctx is. The engines make a new ctx for each `setup()` call (`{ ...built.ctx, prices }`), so there the memo lasts one call, and `once` keeps the results. The engines key a setup and the inventories below it (`extras`) by `tabId ?? variant.id` in bank mode. | A set tab wears other picks than its base, so its taken items and stand-ins differ; a key that leaves a field out hands one call's stand-ins to another. Keying by the tab keeps the base's extras off the tab and the tab's off the base. |

### 3.2 The sets table (tasks 4 and 5)

| # | Decision | Why |
| --- | --- | --- |
| D11 | **`src/shared/data/equipment-sets.json`, one source of every set.** It holds the pieces by slot, as equipment.json names (Elite before plain), the kind, the styles served, the companion, the enhancer, the clashes, the effect lines as the wiki states them, `brokenCounts`, the evidence quotes, the source pages and `validated` (5.2). `item-conditions.json` keeps rows 4 to 7 (the rule sentences and the `setComplete` conditions that pass a piece over) and loses its `sets` block. `buildConditionIndex` reads the sets from the new table, and every other reader of the old block moves to it (task 5 lists them). The validator ties the two: a gate set's pieces are exactly the items of the condition row that asks for it, and a `setComplete` names a gate set. | The suggested name `item-sets.json` is taken: it holds the Grand Exchange packs (`expandItemSets`). Names, not ids: every curated table names equipment rows. The ids a name stands for (every version, the alias family where `withAliases`, the item-page copies, the item-equivalents rows such as Bow of Faerdhinen (c)) come from the index, and a hand-written id list would miss some of the 18 crystal ids or the six "(l) (broken)" Void copies. One table of pieces with one table of rule sentences means no rule is written twice. |
| D12 | **Fourteen sets, in two kinds.** *gate*, as today: `void` (with Elite), `crystal`, `dharok`, `shayzien5`. Their pieces leave the fill pool and are worn with the full set only; `decideSets` and every pick of today are unchanged. *bonus*: `justiciar`, `obsidian`, `ahrim`, `karil`, `guthan`, `torag`, `verac`, `bloodMoon`, `blueMoon`, `eclipseMoon`. Their pieces stay items of their own (fills, wiki ranks), and the set exists only for its tab (D15). **Left out:** Inquisitor's armour, Virtus and Bloodbark (bonus per piece: Inquisitor's since 22 July 2026, rev 15272741, "has been redistributed to the hauberk and plateskirt"); Torva, Oathplate and Sunfire fanatic (no set effect: "Oathplate does not have a passive effect"); Graceful (skilling); the Berserker necklace (an enhancer of obsidian weapons, section 8). The Amulet of the Damned is no set but the enhancer of the six Barrows sets (D14). | Making the bonus sets gates would take Karil's top and skirt and Ahrim's armour out of the fill pool and change today's picks at Zulrah, ToA and Graardor (scout §F): the wiki ranks them as items. Each set of the list has a wiki effect that needs the whole set (Barrows, Justiciar, Obsidian, the Moons). A set whose bonus is per piece gains nothing from a tab: the walk already ranks each piece where the wiki lists it. Guthan's and Torag's are never named whole, but cost a row each and keep the Barrows family whole. |
| D13 | **Crystal stays a gate** although the wiki says its bonus is per piece (helm 5%/2.5%, body 15%/7.5%, legs 10%/5%, only with the crystal bow or Bow of Faerdhinen). The table records this in the effect line. **Broken pieces never count** (§7.2, `checkSetup` rule 9), although the Moon pages say "It is possible for the set effect to activate even if one or more of the armour pieces are broken"; the table records `brokenCounts: true` for the three Moons, and no code reads it in this plan. | Changing crystal to per-piece changes today's picks wherever crystal pieces are held without the full set, and its worth depends on damage numbers, which are deferred. A broken Moon piece loses its stats, which GearScape cannot weigh without them. The rule against broken copies is global and checked. Both points go to the lead (Q3, Q4). |
| D14 | **Companions, enhancers and ammunition.** A companion is named in the table and must be found and named by the base table's weapon lists: `crystal` Bow of Faerdhinen (with (c) through the equivalents table) and Crystal bow; `obsidian` Toktz-xil-ak, Toktz-xil-ek, Tzhaar-ket-em, Tzhaar-ket-om (with (t) through aliases). The Barrows sets, `dharok` and the Moons have their weapon as a piece. `void`, `justiciar` and `shayzien5` have none. **The enhancer** of the six Barrows sets is the Amulet of the Damned (`enhancer: { slot: 'neck', anyOf: [...] }`). Where a footnote of the base table's alternative of a piece of the set names the enhancer, the tab needs it found (not broken, not marked) and wears it in its slot; where so noted and not found, no tab is offered. Where it is worn, `SET_EFFECT` quotes the wiki's line for the set with the enhancer. **Ammunition**: where a weapon piece or the companion fires some (`weaponFacts().takes`), the forced walk must wear a found ammunition it fires (`ammoFits`, never a blessing); else no tab. | The wiki: crystal armour's bonus applies only "to the crystal bow and bow of Faerdhinen"; obsidian's "to obsidian melee weapons". The Barrows effects of Karil's (an agility drain) and Ahrim's (a strength drain) do little in PvM; the wiki names those sets whole for the Amulet of the Damned: Zulrah's Ranged table on Karil's crossbow, "With Karil's crossbow, full set of Karil's armour, and Amulet of the Damned", and Barrows' Magic table on Ahrim's staff, "With full Ahrim's, Amulet of the Damned". A Karil's tab without bolt racks, or an Eclipse Moon tab without atlatl darts, would wear a weapon that cannot fire. Taking the companion from the base table's own lists keeps its primary reason one of today's (`WIKI_TOP`, `WIKI_RANK`): the tab stays a walk of that table. |

### 3.3 Set tabs (tasks 6, 7 and 9)

| # | Decision | Why |
| --- | --- | --- |
| D15 | **When a set tab is offered**, for set S on table V, for one call. Every condition must hold. (a) Bank mode, the bank known, and the call without a risk profile (D19). (b) V is `kind: 'table'` and not partial. (c) V's class is one of S's styles, or V's class is mixed or none. (d) S is complete by `setStatus(S, ownership, V.combatClass)`: each piece group has a found copy that is not broken and not marked, with the helm of V's class for Void. (e) V's lists name S (D16); S's companion is found and named by V's weapon lists; S's enhancer is found where a note asks for it, and the ammunition of its weapon is found (D14). (f) V's default walk (the selection its summary is built from) does not wear S whole: for a gate set `usedSets` lacks S; for a bonus set some piece group's slot holds no piece of S, or the companion or a noted enhancer is not worn. (g) No slot of S, nor the weapon slot for a set with a companion, nor the enhancer's slot, is locked by a row of required items (§8.3 step 3, "Sets"), unless S is the set a row locks, which the default wears. (h) For `void`: V is not the base of an offered "Void with switches" (D24); every other table keeps its Void tab. (i) For `crystal`, on a known task: V's default walk wears no task headgear (D27). (j) The forced walk is valid: every piece, the companion, a noted enhancer and the ammunition are worn. A walk that is not is a bug the dry run reports; such a tab is not offered. | (d) to (f) are the brief's words: "the account holds the complete set found in the synced bank, with equivalents; the variant's table names the set; the default setup of that variant does not already wear it". (g) keeps the rule of §8.3 step 3: what the task asks for wins. (c) keeps a Justiciar tab off a magic table that might name it in passing. (h): the switches tab is that table's Void tab with the wiki's switches; the other styles' Void tabs stay, because a player who ranges at Zulrah, or at Giant Mole, with Void wants that setup. |
| D16 | **"V's lists name S"** means: every piece group of S has an alternative, in any row, part or tier, in the lists of the piece's slot (`weapon` and `twoHanded` for a weapon piece). For Void that is the gloves, a top (plain or Elite), a robe (plain or Elite) and the helm of V's class, or any helm for a table of mixed or no class. This is `listsHold()` of `select.js`, moved to `conditions.js` as `namesSet(variant, set, combatClass)` beside `setStatus()`, and imported by the walk and by `setTabs.js`. The `special` list counts for nothing. | One reading for "the table names the set", whoever asks. `conditions.js` is imported by `select.js` already, so the move makes no cycle (a `setTabs.js` that `select.js` imports while it imports `selectSlots` would). A piece named only on the special list is carried, not worn. With this reading all 63 whole-Void tables of the saved data name the helm of their class (scout §B). |
| D17 | **How a set tab is built.** S is forced on without a trial. The other gate sets are decided as today on the slots S leaves free. The companion stands in the weapon slot: the best-placed found companion of V's weapon lists, with its wiki reason and the detail `SET_COMPANION`. A noted enhancer stands in its slot with `SET_COMPANION` of the need `noted`. Every piece slot wears the best-placed listed piece found whole (`forcedPiece`). Within one tier the set table's order decides (Elite before plain). Where V's list names only one member of a group (Elite void top) and the bank holds only the other (Void knight top), that piece is worn at the place of the listed one, with `SET_PIECE_FOR`. Every other slot is the normal walk, with `FILL_STAT`; the ammunition slot is walked with the weapon the tab wears. The inventory is the normal builder's, with V's inventories, the stand-ins of part 1 and the tab's worn and carried items. | The brief: "the set forced on, every other slot by the normal selection and FILL_STAT". The Void page: "Void Knight top or elite top … robe or elite robe". So a plain top is a piece where Zulrah or ToB lists only the Elite one; today such a bank silently never wears Void there (the trial is invalid). The fallback is kept to tabs (section 8, Q6): in the default walk it would change today's picks. |
| D18 | **Where it shows, and how.** "From my bank" only; Recommended shows the base table as written. The tab is never the default: `orderVariants` and `readinessVariantId` never see it. **It stands in "More setups", right after its base** in the strip order (`stripOrder` of `strip.js`); the base's button in the row carries a quiet count of its tabs ("+1 setup", UI text). Its label is "{base label} · {set tabLabel}" ("Ranged · Void Knight"). Its coverage line is the filled/listed of its own walk. Its quiet words are "full set · made by GearScape". A stored choice of a tab is honoured while the tab is offered (D32). | The user's ruling of 2026-10-14 for bank mode ("only what I already have"), and the lead's for Recommended. "Never default" is the no-damage rule: nothing else can say the set is worth more. The row stays as it is (L§9, "fewer controls on screen at once"): an activity may gain one to four tabs with a late bank, and the row would double. Whether they move into the row is Q2. The words say it is GearScape's construction, not a wiki table. |
| D19 | **No set tab and no "Void with switches" in the Wilderness**: for any call with a risk profile, whether its switch is on or off. Confirmed in the code: `runRule` sets every set to `risk` (select.js 1462–1475 at `8394fda`), `SKIP_RISK_SET`, risk invariant 7 (buildSetup.js 1218–1221). | W ruling 6, "No sets in version one". The user asked for "as cheap as possible" there. A tab of 3 or 4 set pieces asks the player to risk the items the rule keeps out. With the switch off the default walk stays today's, so it may wear a gate set where the coverage rises; that is as built and unchanged. Crystal with the Bow of Faerdhinen at Artio stays the first candidate for later (section 8). |
| D20 | **Notes of a set tab.** Above the panel: `SET_NO_COMPARE`, and the warning `SET_TASK_HELM` where it applies (D27). Folded under "Why this setup": `SET_TAB` and `SET_EFFECT` (with its page). The base table's setup carries one `SET_OFFERED` above the panel, naming every set tab of its own. `SKIP_SET_NOT_USED` is reworded to be true of a tie, and names the tab where one is offered. The notes that speak of offered tabs (`SET_OFFERED`, `SWITCHES_OFFERED`, `VOID_NOT_LISTED`, the `tab` of `SKIP_SET_NOT_USED`) stand only where the call carries `call.tabs`, which the engines pass from task 9 on; `buildSetup` never works the tabs out itself. | The base must say a tab exists, or the user's question ("why doesn't it go by the fact that I have the full Void set") stays unanswered on the table they look at. One visible line per tab keeps the panel quiet (the user's "tidier and simpler"). The old wording ("fills fewer slots") was false of a tie, which is the common case (Vorkath). A note naming a setup the strip cannot show yet would point at nothing. |
| D21 | **Chambers of Xeric.** None of its tables names Void, so no Void tab and no "Void with switches" are offered there. `VOID_NOT_LISTED` stands, folded under "Why this setup", on every bank-mode setup of an activity where: the account holds the complete Void set (gloves, a top, a robe and any helm); no table of the activity names Void (D16 for its class); and a wiki grid of the activity carries gear the activity's tables name in all three classes (by the item's own class, D2). On the saved data that is 8 of 155 pages (2.4): Chambers of Xeric (three pages), Tombs of Amascut, the Abyssal Sire, Phantom Muspah, Dagannoth Kings, Fortis Colosseum. The other sets CoX names get their tabs where held: crystal with the Bow of Faerdhinen on Ranged, Blood Moon on Melee, Eclipse Moon on Ranged (with atlatl darts). Part 1 fills the switches of CoX's five example inventories from the bank. | The rule the lead promised ("offer a set the activity's wiki table lists") offers nothing for Void at CoX, the user's own example. A Void setup there would be GearScape's construction against the wiki and against the user's ruling of 2026-10-14 ("It should only go through the wiki's recommended setup"). The note answers the user's question where it applies: where the wiki's own inventories switch between melee, ranged and magic ("you have to use mage, range and melee here anyway"). On every activity with two style tables it would stand on about 90 pages and repeat itself on Graardor, Kree'arra and Cerberus. Whether to build a Void setup anyway is Q1. |
| D22 | **Set tab ids.** `set:<setId>@<variantId>` and `switches:void@<variantId>`, where the variant id is the base table's and the first `@` splits. `chooseVariant` stores one when the activity has the base variant and the set id is a set of the table. The IPC accepts any string up to 200 characters, as today. | A tab must be storable as `variantChoice` (§8.2) and come back to the same table and set. A base whose id the wiki dropped drops its tabs with it. |
| D32 | **The default and a stored tab.** `defaultVariantId(activity, summaries, account, { mode = 'bank', tabs = null })`. A stored tab id among `tabs` gives `{ variantId: tabId, by: 'user' }`. In Recommended, a stored tab id whose base the wiki still has gives `{ variantId: baseId, by: 'user' }`. Otherwise (no `tabs` given, or the tab is no longer offered) a stored tab counts as no choice, and the default order decides. The engines pass `{ mode, tabs }`. Readiness passes nothing, so a stored tab never makes the boss list judge by its base. `variantReasonOf` passes `{ mode, tabs: call.tabs ?? null }`: a tab on screen that the user chose gets `VARIANT_USER`, a tab is never `VARIANT_DEFAULT`, and a base shown because a stale tab fell back can still be `VARIANT_DEFAULT`. | D18's "never what the boss list judges by" and the test "a stored tab leaves the gear line as before" need readiness to see a stored tab as no choice; a stored tab that fell back must not leave the table on screen without the sentence that says why it opened. |

### 3.4 Void with switches (tasks 8 and 9)

| # | Decision | Why |
| --- | --- | --- |
| D23 | **Which activities: only where the wiki switches Void helms.** `switchEvidence(activity, index)` reads the activity's grids. A grid is evidence where it is the inventory of a loadout that wears a Void helm of class W, or the own inventory of a table of class W that names Void for W (D16), and it holds a cell of a Void helm of another class C. The evidence gives W and the classes C its helm cells carry. The tab is offered where all of these hold. (a) Evidence exists, and a *qualifying table* of class W exists: `kind: 'table'`, not partial, not special, of class W, naming Void for W. (b) The bank is known, the mode is bank, and the call has no risk profile. (c) Void gloves, a top, a robe and the helm of W are found. (d) The helm of at least one carried class C is found; the carried classes are those whose helm is found. One switches tab per activity: where the activity has evidence of several worn classes, the class of its first evidence grid in page order. | "Void with switches" was proposed "for raids whose tables list Void". "At least two style tables name Void" also catches pages whose tables are alternative methods (Giant Mole melee or ranged, Scurrius, Maniacal monkey, Gemstone Crab, Nightmare Zone, The Mimic): nobody carries another style's Void helm and weapon there. The wiki's own grids say where players switch. On the saved data the rule offers the tab at Barrows, Zulrah, Theatre of Blood and Theatre of Blood/Entry Mode (2.4), with the carried classes the wiki carries: ranged only at Zulrah and Barrows. Royal Titans' "Minimal gear switching" is itself the switching setup (its head cell names the three helms behind "+"): it gets its Void set tab (D15 (c) admits a table of no class), whose head slot lists the ranger and mage helms as the switches the wiki writes there, as every slot does today (`SlotBank.switches`). Hard Mode says it in prose alone, and no rule reads prose. |
| D24 | **The base, the helm worn and the wiki's grid.** The base is the first qualifying table of class W in `orderVariants(summaries)` order. Its helm of W is worn, and its forced Void walk (D17) gives every slot. **The grid** the tab draws is the evidence grid of W, in this order: the base's own inventory, where it is evidence; else the inventory of a loadout that wears the Void helm of W, first in page order; else the own inventory of another qualifying table of W. | The order is the one GearScape opens setups by (§8.2) and leaves out the stored choice, so the base does not follow a choice of the switches tab itself. With the late bank ToB's base is Melee (scout §A.9, "Melee 10/10"), which has no inventory, so the tab draws "Learner/Void", the wiki's Void-with-switches inventory, and not the Entry Mode grid with its poisoned dagger. At Zulrah the Magic table has no inventory, so the tab draws "Zulrah (hybrid)", not "Zulrah (max hybrid)" with its Masori, which the first grid below the Magic setup would be. |
| D25 | **What is carried.** The wiki's grid, as written, filled from the bank by part 1: its helm cells found as themselves, its weapon, cape and amulet cells found or stood in (`INV_SWITCH_ROLE`). GearScape adds a switch only where that grid lacks one, per carried class C in the order of the grid's helm cells: (1) a weapon of C, where no cell of the grid has a gear role of the weapon slot and class C: the weapon of the first qualifying table of C in `orderVariants` order (else of the first whole, non-special table of C) in its bank selection (`book.selectionOf`); a weapon of the categories Thrown or Chinchompas held more than once is carried as its held stack in one cell; (2) for such an added weapon, its ammunition where it fires some and the selection's ammunition pick is of that kind (the held stack in one cell), and its shield where it is one-handed, the selection picks a shield, and the base does not wear the same item. Nothing else is added: the cape and the amulet of another style are the wiki's cells (Q9). An item the base wears or carries, or that an earlier switch or a cell of the grid takes, is not added twice; where every held copy is in use the switch is left out with `SWITCH_MISSING`. Elite void is preferred over plain where held; an Elite top with a plain robe is worn as found (D17). | The brief: "the other void helms, the main weapon each other style's bank setup picks, its ammunition if ranged and the shield if that weapon is one-handed". The wiki's grids already carry them: "Learner/Void" carries the ranger and mage helms with a Necklace of anguish, Ava's assembler, Occult necklace and an Imbued Saradomin cape; "Zulrah (hybrid)" carries the ranger helm with the Toxic blowpipe, Ava's assembler and Necklace of anguish ("Ava's device and Imbued god cape", "Necklace of anguish and occult necklace"). Drawing that grid gives the switches the wiki chose, and adding them again would draw them twice. The switches use the role book of part 1: `book.selectionOf(table)` gives the same picks a stand-in reads (rule 21). |
| D26 | **How the grid is laid out.** A wiki cell whose item the tab now wears (a Void piece, the helm of W) is dropped where every held copy of it is worn: it is on the doll (Barrows' "Magic (High level)" grid carries the Elite void top, robe and gloves the tab wears). The added switches come first, then the wiki's cells in wiki order. Where more than 28 remain, wiki cells go to `overflow` in this order: the wiki's empty cells; then the cells bank mode draws empty (nothing found, no stand-in); then the last copies of an item the grid holds more than once; then the cells of consumables (members of a consumable class), last first. Where the switches still do not fit, the last added switches go to `overflow` themselves; no other wiki cell (the rune pouch, teleports, jewellery) is ever pushed out. `SWITCHES_OVERFLOW` says how many went past the 28. | "They take inventory cells ahead of the wiki's inventory, and what happens when 28 cells are not enough: listed, never silently dropped" (the brief). An empty cell, and a cell bank mode draws empty, carry nothing for this bank. A repeated potion or fish is the cheapest to leave below the grid. Pushing out the wiki's last cells would push out exactly the teleports and the rune pouch (Zulrah's cells 25–28: Zul-andra teleport, Saturated heart, Desert amulet 4, Divine rune pouch). The overflow is already drawn under every grid ("Also listed by the wiki", found-only in bank mode, L§10). |

### 3.5 Slayer, shared code, verification

| # | Decision | Why |
| --- | --- | --- |
| D27 | **Slayer.** The same tabs on a task's own activity and on every choice a task offers. The code is shared: `setTabsOf` reads the call, whatever the activity. On task, a set with a head piece takes the head slot from the Slayer helmet or Black mask. Where the base table's default walk wears task headgear, the tab carries `SET_TASK_HELM`, which names the headgear. A Salve amulet stays in the neck. Nothing new is said of it; `DOES_NOT_STACK` is not shown, because the helmet is not worn. The table's `clashes: ["taskHeadgear"]` marks the sets with a head piece. **Crystal is the exception**: on a known task where the base's default walk wears task headgear, no crystal tab is offered (D15 (i)). | The brief: "on task the void helm takes the head slot from the Slayer helmet, so a fixed sentence says the Slayer helmet bonus is lost; salve stays". The wiki: Salve bonuses "do stack with Void Knight equipment" (`Slayer_helmet.wiki.txt` line 64). For crystal the wiki's own on-task setup is the Slayer helmet (i) with crystal body and legs: their bonus "is multiplied by the 15% ranged damage boost from the helmet" (`Crystal_equipment.wiki.txt` line 97), so a crystal tab would force a helm the wiki's rule leaves off on task. While crystal stays a gate (D13), there is no tab for it on task (Q3). The Void page's claim that the Slayer helmet with d'hide "results in higher damage per second" is a damage claim and is not shown (Q7). |
| D28 | **The added switch cell.** A cell GearScape adds (D25) has `status: 'switch'` (a status of its own, with the quiet mark "+", the sign the wiki writes before a switch), `origin: 'switches'`, `held` = 1 (or the held stack for ammunition and thrown weapons), and the reason `INV_SWITCH_STYLE`. `foundOnly` draws it like a found cell, and `checkInventory` holds it to the bank like any drawn item. The wiki's own cells of the grid keep the wiki's marks. | A switch is GearScape's addition to the wiki's grid, so it must not carry the mark of the wiki's own found item (✓). "the switches shown in the inventory grid with a quiet mark" (the brief). The mark must be told apart from the substitute's ⇄ at 11 px, so it is no arrow. |
| D29 | **Fixtures and banks.** The Abyssal Sire page is cut into the setup fixtures (task 1): the golden pages become 13 (§18.1). The set pages the table quotes are cut into `test/fixtures/setup/set-pages.json` (task 4). Two synthetic banks are added (task 4): `void` and `sets` (5.2). Both stay under the fixture folder's 3.5 MB (it holds 2,990,568 bytes at `8394fda`; the Sire page and its rows are about 0.1 MB, the set pages about 0.14 MB). The shapes of pages that are no fixtures (Theatre of Blood Entry Mode, Tormented Demon, Cerberus, Phantom Muspah) are tested on synthetic pages built in the test from item names of the slices; their real pages, and ToB, Barrows and Graardor, are checked by the dry run on `SAVED`. Every test names a fixture page or a synthetic one; no test reads `SAVED` (rule 5). | The regression test must have the real page structure with an invented bank (the brief). Theatre of Blood alone (82,904 characters with its rows) would take the folder to its cap. The two banks hold every kind the dry run must see: plain Void with two helms, a mixed Elite set with three, Obsidian with its weapon, Justiciar, Inquisitor's (no tab), full Barrows sets with and without the Amulet of the Damned, a Moon set with a broken piece, and inactive crystal. |
| D30 | **The dry run's checks** (`scripts/dry-run-sets.mjs`) have a reading of their own. They read the sets table, the lists, the grids, the bank and the views themselves and ask `setTabs.js`, `switches.js` and `select.js` for nothing. The switch check (task 3) and the set pass (task 11) run over every page of the gear-tables dataset, as an activity of its own, for every bank, and over the boss and Slayer views of the engines. Their faults are those of 5.8; any one makes the run exit 1. | The brief's "a dry run … that fails on a thrown error, a set tab offered without the full set, a set tab offered where the table does not name the set, a switches setup over 28 cells without listing the rest, or a sentence not from the catalogue". It also covers "every saved strategy page" for the switches of part 1: the boss pass alone does not reach pages such as Nightmare Zone, Tormented Demon or Barbarian Assault. |

---

## 4. File Structure

`C` = create, `M` = modify. The number is the task.

### 4.1 `src/shared` — pure logic

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| C | `src/shared/setup/switches.js` | `cellRole()`, `createRoleBook()`, `standIn()` (5.1); `voidSwitches()`, `layoutSwitches()` (5.4). | 1, 8 |
| M | `src/shared/setup/inventory.js` | Stand-ins of gear-switch cells, `taken`, `notFound` keeps a stood-in item, `inGrid` reads `chosen`, `checkInventory` (2). The added switch cells, the dropped worn cells and the layout of a switches grid (8). | 2, 8 |
| M | `src/shared/setup/buildSetup.js` | The role book into the inventories and `otherInventories()` (2). Building a tab, its notes, `SET_OFFERED`, `VOID_NOT_LISTED`, `checkSetup` rules 20, 21, 23, 24 (7). The switches tab, its notes, rule 22 (8). `defaultVariantId` with `{ mode, tabs }`, `variantReasonOf` with `call.tab` (9). | 2, 7, 8, 9 |
| M | `src/shared/setup/reasons.js` | The codes of 5.7. | 2, 7, 8 |
| C | `src/shared/data/equipment-sets.json` | The sets table (5.2). | 4 |
| M | `src/shared/data/validate.js` | `validateEquipmentSets()` (4). `validateItemConditions()` and `conditionProblems()` take the gate set ids from the sets table; `SET_IDS` goes (5). | 4, 5 |
| M | `src/shared/data/index.js` | `tables.equipmentSets`. | 4 |
| M | `src/shared/data/item-conditions.json` | The `sets` block goes; the rows stay. | 5 |
| M | `src/shared/setup/conditions.js` | `buildConditionIndex(itemConditions, index, equipmentSets)`; `allSets`, `setsOf()` (5). `namesSet()` (6). | 5, 6 |
| M | `src/shared/setup/select.js` | The mode `free` of a bonus set (5). `selectSlots(…, { force })`: the forced set, the companion, the enhancer, the piece of a group; `listsHold` becomes an import of `namesSet` (6). | 5, 6 |
| C | `src/shared/setup/setTabs.js` | `tabId()`, `parseTabId()`, `setTabsOf()`, `switchEvidence()`, `voidListedNowhere()` (7); `switchesPlanOf()` and the kind `switches` (8). | 7, 8 |
| C | `src/shared/setup/strip.js` | `stripGroup()`, `stripOrder()`, `inMore()`, moved from `setupPanel.js` and taught the tabs (5.6). | 7 |
| M | `src/shared/setup/coverage.js` | `orderVariants()` leaves out a summary of a tab (a guard). | 7 |

### 4.2 `src/main`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| M | `src/main/engines.js` | `otherInventories` with the setup's worn and carried items, the extras keyed by the setup on screen in bank mode (2). The sets table into `buildConditionIndex` (5). Tabs in `setup()`, `call.tabs`, `chooseVariant()` with tab ids, the default with `{ mode, tabs }`, the keys by tab id, `selfCheck` over every tab and its extras (9). | 2, 5, 9 |
| M | `src/main/smoke.js` | `seededRunProblems` opens a "Void with switches" setup (11). | 11 |

### 4.3 `src/renderer`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| M | `src/renderer/components/foundOnly.js` | A stand-in's line is kept, named by its chosen item (2). `FOUND` gains `switch` (10). | 2, 10 |
| M | `src/renderer/components/setupPanel.js` | Imports the strip order from `strip.js`, behaviour unchanged (7). Tabs in "More setups" after their base, the count on the base's button, `wordsOf()`, `FOLDED_NOTES` (10). The Bosses view, the Slayer view and, since stage 3b part 1, the page of a boss step or of the Slayer task in Next steps (`components/goalPanel.js`, whose `views/next.js` has its own action `setup-variant`) draw this one panel. | 7, 10 |
| M | `src/renderer/components/inventoryGrid.js` | `STATUSES.switch`. | 10 |
| M | `src/renderer/components/invPanel.js` | `TIP_STATE_OF.switch`; a grid with added switches is labelled with their count. | 10 |
| M | `src/renderer/components/tipCard.js` | `TIP_STATES.switch`. | 10 |
| M | `src/renderer/components/setupDoll.js` | `CELL_MARKS` gains `switch`. | 10 |
| M | `src/renderer/styles/doll.css` | `.inv-switch` and its mark (existing tokens). | 10 |

### 4.4 `scripts`

| | File | Responsibility | Task |
| --- | --- | --- | --- |
| M | `scripts/fixtures/cut-setup-fixtures.mjs`, `scripts/fixtures/setup-extra-names.json` | `Abyssal Sire/Strategies` among `GOLDEN`, and "thirteen" in the README the cutter writes (`readme()`, line 483); the items of the regression banks and of the synthetic pages of task 1 (1). The set pages and the items of every set piece, companion and enhancer; the new banks from the extra file (`extraBanks`) (4). | 1, 4 |
| C | `scripts/dry-run-sets.mjs` | The switch check and its faults (3); the set pass, its faults and the golden table of 5.8 (11). | 3, 11 |
| M | `scripts/dry-run.mjs` | Runs the switch check, report lines, verdict (3). `BANKS` gains `void` and `sets` (4). The sets table to `buildConditionIndex` (5). Runs the set pass (11). | 3, 4, 5, 11 |
| M | `scripts/dry-run-wilderness.mjs` | The fault `standInOverLimit` (3). It counts a stand-in by its `chosen` already: its check reads `chosen` for every `substitute` (line 631). Two misreadings of `weaponOverLimit` that the bank `void` brought out (4). | 3, 4 |
| M | `scripts/dry-run-required.mjs` | Reads the Shayzien (5) set from `equipmentSets` (lines 73 and 204 today) (5). | 5 |
| C | `scripts/data/fetch-sets.mjs` | R1 imported or R2 sent; the budget; the log (2.3). | 4 |
| M | `scripts/data/saved.mjs` | The folder `set-alternative`; `loadSaved().setPages`: Map of title → `{ title, revid, timestamp, content }`, of the new pages and the three saved in `wilderness/wiki`; `setRequests`, the log. | 4 |
| M | `scripts/data/validate-curated.mjs` | `equipment-sets` held to the saved pages (4); `item-conditions` validated with the sets table (5). | 4, 5 |
| M | `scripts/data/validate-slayer.mjs` | The set ids and slots of the Slayer required items from `equipmentSets` (lines 384, 436 and 444 today); the sets table to its `buildConditionIndex` (line 216) (5). | 5 |
| M | `scripts/smoke-profile.mjs` | `LEVELS` of the banks `void` and `sets` (4); the seeded account gets an Elite void set with three helms (`sets: true`) (11). | 4, 11 |

### 4.5 `test`

| | File | Covers | Task |
| --- | --- | --- | --- |
| C | `test/fixtures/setup/pages/abyssal-sire-strategies.json` | The Sire page, cut (with its bucket rows and item rows). | 1 |
| C | `test/shared/setup/switches.test.js` | Roles and candidates (1); stand-ins in grids (2); the added switches and the layout (8). | 1, 2, 8 |
| C | `test/scripts/dryRunSets.test.js` | The switch check on doctored views (3); the set pass (11). | 3, 11 |
| C | `test/fixtures/setup/set-pages.json` | The set pages the table quotes, whole (`{ title, revid, timestamp, content }`). | 4 |
| C | `test/shared/data/equipmentSets.test.js` | The table against the fixtures. | 4 |
| C | `test/scripts/fetchSets.test.js` | The script without the network. | 4 |
| C | `test/shared/setup/setTabs.test.js` | The offer rule, the ids, the evidence (7); the switches plan (8). | 7, 8 |
| C | `test/shared/setup/strip.test.js` | The strip order with tabs. | 7 |
| M | `test/fixtures/setup/banks.json` (cut), `README.md` (cut: the cutter writes it) | The Sire and the thirteen golden pages (1); the banks `void` and `sets`, the new files (4). | 1, 4 |
| M | Tests that pin the twelve golden pages (task 1) | `test/shared/setup/fixtures.test.js` (`GOLDEN` of 12, line 62), `test/main/engines.test.js` (`GOLDEN_BOSSES`, `GOLDEN_BOSS_PAGES = 11`, `BOSS_VARIANTS = 96`, lines 625–633: the Sire's row of `boss-keys.json` names `Abyssal Sire/Strategies`, so it joins them), `test/shared/bosses/catalogue.test.js` (the bosses with an activity, line 186), `test/scripts/smokeProfile.test.js` (`12 + 5` gear pages, line 113). | 1 |
| M | Readers of the old `sets` block (task 5) | `test/shared/data/curated.test.js` (lines 56, 107, 448–483, 674, 912, 929 today), `test/shared/data/slayerTables.test.js` (211–212), `test/scripts/dryRunReport.test.js` (1293–1298), `test/scripts/validateSlayer.test.js` (312). | 5 |
| M | Existing tests of every modified file | Among them `inventory.test.js`, `buildSetup.test.js`, `invariants.test.js`, `reasons.test.js` (its `CATALOGUE` and `SENTENCES`), `select.test.js`, `conditions.test.js`, `activity.test.js`, `recommended.test.js`, `fixtures.test.js`, `test/shared/setup/data.js` (`conditionIndex()` with the sets table), `test/renderer/views/samples.js` (a set tab, a switches tab, a stand-in), `engines.test.js`, `readiness.test.js`, `setupPanel.test.js`, `setupDoll.test.js`, `foundOnly.test.js`, `bosses.test.js`, `slayer.test.js`, `next.test.js` (the page of a boss step draws the setup panel, stage 3b part 1), `smoke.test.js`, `smokeProfile.test.js`. | each |

### 4.6 Documents

| | File | Change | Task |
| --- | --- | --- | --- |
| M | Amendment | §18.1: thirteen golden pages (1). §10.2, §10.3, §10.6, §16.5, §18.3 (stand-ins, the `notFound` rule of a stood-in group, inventories of no variant), §9.12 (new, the sentences of 5.7) (2). §7.2 (the sets table, gate and bonus) (5). §8.3 step 2 (the forced walk) (6). §8.2 (tabs never default; D32), §16.2 (tabs in "More setups"), §18.3 (rules 20 to 24), §22 (new: "Sets and switches, ruling of 2026-10-15") (7 to 9). | 1, 2, 5, 6, 7, 8, 9 |
| M | Look and motion | §14 (new, after §13 "Progress"): tabs in "More setups", the count on the base, the switch mark, the switches grid. | 10 |
| M | Wilderness spec | §5.6 step 1 and §11 ruling 6: no set tab and no switches in the Wilderness, whatever the switch; a stand-in under the rule is cheap. | 3, 7 |

---

## 5. Interface Contract

Only what is new or changed. Types are plain JSON unless a line says `Map`.

### 5.1 Switches from the bank (tasks 1 to 3)

**`switches.js`.**

```
cellRole(ctx, activity, ref) → Role | null
  ref        the ItemRef of an inventory cell (kind 'item', displayId not null)
  Role = { kind: 'gear', slot: WornSlot, cls, category, takes, cells: [CellRef] }        D1, D2
       | { kind: 'special', cls, marks: ['poison'] | [], cells: [CellRef] }             D1, D4
  cls        the item's own class: weaponFacts(row).cls for a weapon-slot item, gearClass(row) else; null for none
  category   equipment.json `category` of a weapon, else null; takes: weaponFacts(row).takes, or ammoKindOf(row)
             for an ammunition-slot item
  marks      'poison' where the wiki's name ends in (p), (p+) or (p++)
  CellRef = { variantId, list, row, part, tier }   each place of a table of the activity whose alternatives
                                                   name the item (share an id with ref.itemIds); part is the
                                                   index of the part in its cell, tier counts from 1, as
                                                   select.js counts them; tables in the order of D3, then
                                                   rows ascending (weapon before twoHanded at one row)
  The lists that make a gear role are the weapon lists (weapon, twoHanded) for a weapon-slot item, else the
  list of the item's slot; only where none of them names the item may a special list make it special.
  null for an item without an equipment row, or named by no list of a table (D5, D6).

createRoleBook(ctx, call, { worn = [], carried = [] }) → RoleBook
  call       the call of the setup on screen; call.activity gives the tables; call.variant is not read
  worn       [itemId]: the ownedIds of the worn picks of the setup on screen ([] in Recommended, and
             where nothing was picked)
  carried    [{ ref, ownedId }]: its Selection.special
  RoleBook {
    roleOf(ref)               → cellRole(ctx, call.activity, ref)
    selectionOf(variant)      → the Selection of selectSlots(ctx, { ...call, variant }, { explain: false }),
                                worked out once per context, activity and call form: a WeakMap on the ctx,
                                then one on the activity object, then a Map keyed by callKey(call) and the
                                variant id (D31). Every book of a call shares them.
    tablesOf(role)            → the naming tables of the role in the order of D3
    standIn(role, taken, { weapons = [] }) → standIn(ctx, call, role, taken, { weapons, carried })
    worn, carried             → as given
  }
standIn(ctx, call, role, taken, { weapons = [], carried = [] }) → Stand | null, by D3 and D4 (and D7 under a
                                risk profile whose switch is on); null without a known bank
callKey(call) = JSON of call without activity, variant, summaries, tabs and tab, keys sorted (every level)
takenOf(ids, { stacks = [] }) → Taken { has(id), count(id), add(id) }: a multiset, an id as often as a copy of it
  is in use; an id of `stacks` has every held copy in use (count Infinity)
wornStack(ctx, id) → whether the setup on screen wears its pick `id` as a stack: ammunition, and a weapon of
  the categories Thrown or Chinchompas held more than once (D25's reading of a stack)
itemClass(row) → the class of an equipment row as D2 reads it (weaponFacts().cls, gearClass() else; null)
STAND_IN_KINDS = ['cell', 'listed', 'row', 'fill', 'special', 'carried']
  Stand = { ownedId, ref: RefView, kind: 'cell'|'listed'|'row'|'fill'|'special'|'carried', variantId,
            variantLabel, slot, cls, ammo }
  ref:  the held copy, named by its own name and shown by its page, as a pick of select.js is
  ammo: null, or { wiki, standIn }: for a weapon stand-in of a gear role that fires another kind from the
        ammunition slot than the wiki's item (null for none, either side): the facts of INV_SWITCH_AMMO (D8)
  taken: { has(id), count?(id) } of the ids D3 calls taken. The caller builds it (takenOf). An id is taken
         while count(id) ≥ ownership.qty(id); a has() without count counts one use.
  weapons: [itemId] the setup wears or the grid's weapon cells hold (found or stood in), for an
           ammunition role (D8).
```

A candidate is accepted where it is found by `ownership.find` with a copy that is neither broken nor marked, its own class equals `role.cls` (D2), its slot is the role's slot (a two-handed weapon in `weapon`), it is not taken, and:
- for a `fill`: a weapon's `category` equals `role.category`;
- for an ammunition role: `ammoKindOf` equals the wiki item's, is not `blessing`, and it fits (`ammoFits`) one of `weapons`; an ammunition item of the kind `blessing` or `other` has no stand-in;
- for a special role: `role.marks` is empty;
- under a risk profile whose switch is on: `isCheap(riskOf(ctx, id), call.risk.limit)` (D7).

Of an alternative (kinds `cell`, `row`, `special`, `carried`) every held copy of its ids that is not taken is tried, in the order `ownership.find` prefers them, and the first that passes stands in. Of a pick (`listed`, `fill`) its `ownedId` alone.

**As built (task 1).** `standIn` is an export of its own beside the book's method, which hands it the book's call and `carried`; `takenOf` builds the multiset `taken` reads; `Stand.ammo` carries the facts of `INV_SWITCH_AMMO`; the book keeps `worn` and `carried`. The tests of task 1 judge a grid with a helper of their own (`standsOf` in `switches.test.js`) as task 2 is to judge it: the groups of a weapon role (a gear role of the slot `weapon`, or a special role) first, then the others, each in wiki order; `taken` as below; `weapons` the setup's worn weapon and the weapon cells found or stood in so far.

**As built (task 2).** A worn stack is taken whole: the setup wears every held copy of its ammunition (and of a thrown weapon held more than once), so the worn Ruby bolts (e) of Vorkath's "Ranged" setup never stand in for the wiki's Diamond dragon bolts (e), whose cell takes the Diamond bolts (e) beside them (`row`). The caller passes the worn stacks to `takenOf` (`stacks`), and `checkInventory` counts them so. The engines pass `carried` = `result.special` in bank mode with or without a risk profile: it is the book's, and the inventory's Wilderness figure reads it only with the switch on, as before. `weapons` holds the setup's worn weapons and every found weapon cell of the grid, whatever its place, and the weapon stand-ins of the first pass. `buildSetup.js` also exports `wornIds(slots)` (the ownedIds of the worn picks) and `checkOtherInventories(results, ctx, call, mode, { carried, worn })`, which builds the same role book as `otherInventories` and holds each result to `checkInventory`; the engines' `selfCheck` uses it for the inventories of no variant. `checkSetup` (rule 10) builds the role book from the result's worn picks and `special`.

**`annotateInventory(grid, ctx, call, { mode, special, carried, roles = null })`.**
- **The new option.** `roles` is a RoleBook, or null (no stand-ins: Recommended, a test that asks for none).
- **The equipment branch of `item()`.** The order of the rules:
  1. Found with `family ≥ need` → `owned`, `INV_SWITCH`.
  2. Found in part → `partial`.
  3. Bank mode with `roles`, `roles.roleOf(ref)` not null, and `roles.standIn(role, taken, { weapons })` gives a stand → `substitute`:
     - `chosen` = the stand's ref, `source` = its `ownedId`;
     - reason `INV_SWITCH_ROLE`;
     - warning `INV_SWITCH_AMMO` where D8 says;
     - `standIn: { kind, variantId, slot, cls, ownedId }`.
  4. Otherwise → `missing`, `INV_SWITCH_MISSING`, as today.
- **The order of judging.** Groups of a weapon role (a gear role of the slot `weapon`, or a special role) are judged first, then every other group, each in wiki order (the 28, then the overflow), so an ammunition cell reads the weapons the grid holds.
- **`taken`.** It holds the worn ids; the carried ids, for a gear role only (a carried special is a candidate of a special role, D4); every id any item cell of the grid names (`itemIds`); and the stands chosen so far.
- **Unchanged.** The handing-out of `held` is unchanged: a stand-in is pass 2, as a substitute.
- **`notFound`.** It also holds every group whose verdict has `standIn`, with the wiki's item, its need and its price.
- **`lines`.** A stand-in keeps its line, drawn by its chosen item. A special-attack weapon the setup carries is not given a line of its own where a cell's `chosen` is that weapon: `inGrid` also reads `chosen`.
- **Cell.** A Cell gains `standIn: { kind, variantId, slot, cls, ownedId } | null`.

**`foundOnly(inventory)`** (`src/renderer/components/foundOnly.js` line 70 today) keeps a line whose status is `substitute` and whose group has a stand-in, though its wiki name is in `notFound`.

**`buildSetup()`.**
- **The book.** In bank mode with a known bank it builds one RoleBook from the selection: `worn` = the ownedIds of the picks, `carried` = `selection.special`. It hands the book to the variant's inventories.
- **`otherInventories(ctx, call, mode, { carried = [], worn = [] })`.** The new option builds the book the same way. The engines pass the result's worn picks.
  - Today `carried` is the Wilderness option of `annotateInventory`: what the inventory's figure leaves out. `setup()` passes it only with a risk profile in bank mode (`profile !== null && mode === 'bank' ? result.special : []`). The book's `carried` is `result.special` in bank mode with or without a profile.
- **The engines' key.** The extras key becomes `JSON.stringify(['extras', ...asked, mode, tabId ?? variant.id])` in bank mode (D31; `tabId` from task 9): the stand-ins hang on the setup on screen. Today it is `['extras', ...asked, mode, variant.inventories.length > 0 && profile === null ? null : variant.id]`, one key for every variant with an inventory of its own; Recommended keeps that key.

**`checkInventory(result, grid, ctx, call, mode, { special, carried, roles })`** gains:
- A `substitute` with `standIn` is held: `standIn.ownedId` is among the ids of its `source` and `ownership.qty(standIn.ownedId) > 0`. It is none of the worn picks, unless more copies are held. It is named by no other cell of the grid. Its kind is one of the six. Its class equals the wiki item's (D2).
- A stood-in group is in `notFound`. **The rule of today** that faults a `notFound` entry "and something of it was found" (`inventory.js` line 1085) does not count a cell filled by a stand-in as something of the wiki's item found.
- No stand-in appears in Recommended mode.
- A gear-switch cell left `missing` while `roles.roleOf()` gives a role and `roles.standIn()` gives a stand is a fault (the invariant form of `switchLeftEmpty`). Its `taken` holds every stand-in of the grid, so a cell left empty because an earlier cell took the copy is no fault.
- As built: also a fault are a `standIn` on a cell that is no `substitute` or no gear switch, a `chosen` that is not the item of `standIn.ownedId`, a `standIn.cls` that is not the class of its own row, and a gear switch that is a `substitute` without `standIn` (the special-list substitute of today is gone).

**The dry run (task 3).** `scripts/dry-run-sets.mjs` exports:
- `switchCheck(view, own) → [fault]`. The check's own reading (`own`) works out, for a cell of a drawn inventory of a bank-mode view, its naming cells and tables by walking the lists itself, the item's class from the equipment row, and the candidates of D3 and D4 from the dry run's own built setups of the naming tables and the bank's items. A candidate counts as taken where it is worn or carried by the setup on screen, named by another cell, or already the stand-in of an earlier cell of the grid, up to `ownership.qty`. Its faults:

  | Fault | When |
  | --- | --- |
  | `switchLeftEmpty` | A gear cell `missing` while the own reading finds a candidate not taken. |
  | `specialLeftEmpty` | A special cell `missing` while the own reading finds a candidate not taken (none for a poisoned name). |
  | `standInNotDrawn` | A stand-in whose `held` is 0, or that `foundOnly()` does not draw. |
  | `standInWrongRole` | A stand-in that is no candidate of the own reading: not on a naming cell or list, not a naming table's pick, of another class than the wiki's item, or of another slot. |
  | `standInInRecommended` | A stand-in in a view of Recommended mode. |
- The report lines:
  - "sets switch cells stood in: n", and one line per kind;
  - one line per fault (each must be 0);
  - "sets switch cells with no role: n";
  - "sets switch cells with no role, weapon slot: n".
- `dry-run-wilderness.mjs` gains the fault `standInOverLimit`: with the switch on, a stand-in that is not cheap under the limit.

**As built (task 3).**
- **The shape.** `switchCheck(view, own) → { faults: [{ fault, problem }], counts: { stoodIn: { [kind]: n }, noRole, noRoleWeapon } }`, with `own = { data, account, setups }`:
  - `data` is `switchCheckData(tables, values, { pageOf })`: the check's own lookups of the item rows, the equipment rows, the alias map, the group table, the table of equivalent items and the Grand Exchange packs, the account's sections, and the gear and task pages parsed with `page.js` (`pageOf` hands a test's pages written by hand);
  - `setups` is a Map of variant id → the bank-mode SetupResult of each table of the activity for the same call: the naming tables' picks.
- **Exports** besides `switchCheck`: `switchCheckData`, `SWITCH_FAULTS`, `SWITCH_KINDS` (a test holds it equal to `STAND_IN_KINDS`), `switchTally()`, `switchReportLines(stats, line)`, `switchVerdict(stats)`. Of `src/` the module imports `account.js` and `page.js`; for the limit under the rule it reads `wildernessCheckData` of `dry-run-wilderness.mjs`.
- **"Drawn"** is the check's own words of the found-only rule (§10.6): the renderer's `foundOnly()` cannot be loaded under plain Node (`fold.js` imports a stylesheet). A test holds the two to the same answer on a doctored view.
- **A pass of its own.** `measureSwitchPass({ cache, tables, account, bankName, runs })` of `dry-run.mjs` runs after every timed pass, on engines of its own. It asks for the setups the boss pass asks for (every variant of the boss list in both modes) and those of the Slayer pass's runs (each task's own activity and its choices), and builds every page of the gear tables as an activity of its own (`page:<title>`, kind `monster`, through `createSetupContext` and `buildSetup`). Run inside the boss and the Slayer pass, the checks moved the Slayer pass's first view from 44–45 ms to 47–65 ms against its budget of 50 (15 runs on the saved data); in a pass of its own nothing timed holds their work. A run takes about 34 s per bank instead of 26 to 30. Its figures are `stats.switches`, reported after the progress lines.
- **`standInNotDrawn` is judged per group.** A group of several cells hands its stand-in out as it holds it, as it does the wiki's own item: Slayer training's "Ranged (Wilderness Slayer)" packs two Expeditious bracelets, and one pair of Leather gloves fills one of them. The fault is a stand-in none of whose cells is drawn, or whose group has no line of a substitute.
- **`standInWrongRole`** also faults a stand-in that is taken (worn, carried for a gear role, named by a cell, the stand-in of a group judged before) or, under the rule, not cheap.
- **The report lines:** `sets switch views checked`, `… pages built as activities of their own`, `… builds that threw`, `… cells stood in` and one per kind, one per fault, `… cells with no role` and `… cells with no role (weapon slot)` (a label has no comma), `… ms the checks` and `… ms the pass`. `noRole` counts the gear-switch cells left empty (`missing`) whose item no list of a table names, per view. The verdict fails on any fault, on a call or build that threw, and on a check that saw no view.
- **`standInOverLimit`** stands after `ammoOverLimit` in `WILDERNESS_FAULTS` ("wilderness stand-ins over the limit").
- **For task 11:** the set pass can be built into `measureSwitchPass`, which already asks the engines for every boss and Slayer setup and builds every page, in place of `measureSetsPass(engines, ctxParts, bank)`.

### 5.2 `equipment-sets.json` (task 4)

```
{
  "generatedAt": "YYYY-MM-DD",
  "sets": {
    "<setId>": {
      "label":     string,              in sentences: "Void Knight", "crystal armour", "Dharok", "tier-5 Shayzien"
                                         (the four labels of today, unchanged), "Justiciar armour",
                                         "obsidian armour", "Ahrim's", "Karil's", "Guthan's", "Torag's", "Verac's",
                                         "Blood Moon armour", "Blue Moon armour", "Eclipse Moon armour"
      "tabLabel":  string,              on a tab: "Void Knight", "Crystal armour", "Dharok's", "Shayzien (5)",
                                         "Justiciar", "Obsidian", "Ahrim's", "Karil's", …, "Blood Moon"
      "kind":      "gate" | "bonus",    D12
      "styles":    ["melee"|"ranged"|"magic"],   [] for shayzien5 (protection)
      "withAliases": boolean,           as the condition rows say for gate sets; for a bonus set where the alias
                                         file sends a version to a piece ("Used" Moon pieces, Barrows 100–0)
      "pieces": [ { "slot": WornSlot, "anyOf": [equipment name, …] }            preference order (Elite first)
                | { "slot": "head", "byClass": { "melee": […], "ranged": […], "magic": […] } } ],   Void only
      "companion": null | { "slot": "weapon", "anyOf": [equipment name, …] },
      "enhancer":  null | { "slot": "neck", "anyOf": [equipment name, …] },   the six Barrows sets (D14)
      "clashes":   ["taskHeadgear"] where a piece is in the head slot, else [],
      "brokenCounts": boolean,          true for the three Moons (recorded, not read; D13)
      "effect":    { "any": string } | { "byClass": { "melee": string, "ranged": string, "magic": string } },
      "enhancedEffect": null | string,  the wiki's line for the set with its enhancer (Barrows sets)
      "evidence":  [ { "page": title, "quote": plain text } ],
      "validated": boolean,             true exactly when every quote holds and every figure of an effect line is in a quote
      "source":    [ "https://oldschool.runescape.wiki/w/…" ]
    }
  }
}
```

**The fourteen sets, by their pieces as `equipment.json` names them.** Task 4 checks every name against the equipment rows; the spellings are case-sensitive ("Bow of Faerdhinen", "Amulet of the Damned").

| Set | Kind | Pieces | Companion | Enhancer | Styles |
| --- | --- | --- | --- | --- | --- |
| `void` | gate | hands Void knight gloves; body Elite void top, Void knight top; legs Elite void robe, Void knight robe; head byClass Void melee helm / Void ranger helm / Void mage helm | — | — | melee, ranged, magic |
| `crystal` | gate | Crystal helm, Crystal body, Crystal legs | Bow of Faerdhinen, Crystal bow | — | ranged |
| `dharok` | gate | Dharok's helm, platebody, platelegs, greataxe | — | Amulet of the Damned | melee |
| `shayzien5` | gate | Shayzien helm (5), body (5), greaves (5), boots (5), gloves (5) | — | — | — |
| `justiciar` | bonus | Justiciar faceguard, chestguard, legguards | — | — | melee |
| `obsidian` | bonus | Obsidian helmet, platebody, platelegs | Toktz-xil-ak, Toktz-xil-ek, Tzhaar-ket-em, Tzhaar-ket-om | — | melee |
| `ahrim` | bonus | Ahrim's hood, robetop, robeskirt, staff | — | Amulet of the Damned | magic |
| `karil` | bonus | Karil's coif, leathertop, leatherskirt, crossbow | — | Amulet of the Damned | ranged |
| `guthan` | bonus | Guthan's helm, platebody, chainskirt, warspear | — | Amulet of the Damned | melee |
| `torag` | bonus | Torag's helm, platebody, platelegs, hammers | — | Amulet of the Damned | melee |
| `verac` | bonus | Verac's helm, brassard, plateskirt, flail | — | Amulet of the Damned | melee |
| `bloodMoon` | bonus | Blood moon helm, chestplate, tassets; Dual macuahuitl | — | — | melee |
| `blueMoon` | bonus | Blue moon helm, chestplate, tassets; Blue moon spear | — | — | magic, melee |
| `eclipseMoon` | bonus | Eclipse moon helm, chestplate, tassets; Eclipse atlatl | — | — | ranged |

**The effect lines.** Each is the wiki's own wording, shortened only by leaving words out. Every figure in it (a number with or without "%") stands in a quote of the set's evidence. The evidence comes from these pages:
- Void Knight equipment: the three helm rows of the effect table, and "also needs to wear all of the items below". Elite Void Knight equipment: "an additional damage boost of 2.5% to the Ranged set and 5% to the Magic set".
- Crystal equipment, line 95.
- Barrows equipment: the six effect lines. Amulet of the Damned: its line for each of the six sets (`enhancedEffect`).
- Justiciar armour: "When the full set of Justiciar armour is equipped …".
- Obsidian armour: "When the full set of obsidian armour is worn, a 10% damage and accuracy bonus is applied to obsidian melee weapons".
- The three Moon pages: their set effect and "It is possible for the set effect to activate even if one or more of the armour pieces are broken."
- Slayer equipment, and the Lizardman shaman page (Shayzien).

**`validateEquipmentSets(table, { equipment, aliases, itemConditions, pages = null })` → [string].** It checks:
- the date and the shape;
- the fourteen ids, each once;
- the label and tabLabel;
- the kind;
- the styles among the three;
- each piece name has an equipment row of the piece's slot (`wornProblem`), and `byClass` only on a head piece of `void`;
- each companion name is a weapon; each enhancer name has an equipment row of the enhancer's slot;
- `enhancedEffect` only with an enhancer;
- clashes as the head piece says;
- `brokenCounts` boolean;
- the effect shape;
- each figure of an effect line in a quote;
- `withAliases` against the alias file as `validateItemConditions` checks it;
- every quote on its saved page (`quoteKey(plainText(page))`), where `pages` is given;
- `validated` true exactly when that holds;
- sources are wiki pages.

With `itemConditions`, it checks:
- a gate set's pieces are exactly the items of the one row whose condition is `setComplete` of that set;
- no row asks for a bonus set;
- every `setComplete` names a gate set.

These checks are the ones of `validateItemConditions` lines 301–342 today, moved here; `validateItemConditions` then checks its rows alone (task 5).

As built (task 4), the validator also holds:
- a gate set's `withAliases` to the one of its condition row ("as the condition rows say");
- one piece per slot;
- every page a quote names among the set's `source` (the URL of its title), so `sourceUrl`, the first source, is the page of the set's first quote;
- every effect line, and `enhancedEffect`, to one sentence that ends with a full stop (`SET_EFFECT` ends with the line);
- `enhancedEffect` both ways: only with an enhancer, and given wherever there is one;
- the figures of `enhancedEffect` as those of an effect line. A figure is a number with or without "%" (`+7` is the figure 7), held to the figures of the quotes; a figure in no quote is a problem with or without `pages`.

`validated` false where every quote holds and every figure is in one is a problem only where `pages` is given. With `pages`, a quote's page must be saved under the title the quote names. `validate-curated.mjs` hands the validator `setQuotePages(saved)`: the gear pages, the docs pages of 3a (Slayer equipment), then `setPages`, which win a title two of them hold; the Shayzien quotes stand on "Lizardman shaman/Strategies" (a gear page) and "Slayer equipment".

The effect lines (as built): the base helm rows of Void, each joined with the Elite page's words for its class ("elite void provides an additional damage boost of 2.5% to the Ranged set"); the crystal line 95; the six Barrows lines of "Barrows equipment" with the six of "Amulet of the Damned" as `enhancedEffect`; Justiciar's, obsidian's and the three Moons' set effect; Shayzien's "Acid spit" and "Wearing the full tier 5 Shayzien set negates all damage done by this attack, though you can still be poisoned." The Void pieces stand Elite first (5.2), where `item-conditions.json` → `sets` writes the plain ones first: task 5 holds the picks of today to that order.

**The banks** (`test/fixtures/setup/banks.json`, cut from `scripts/fixtures/setup-extra-names.json` → `extraBanks`, each `{ describe, items: [{ id, qty, name }] }`, the name as an item row names the id). Task 4 picks the ids from the fixture slices, at the levels of `LEVELS` of `smoke-profile.mjs`: `void` as the late bank (99 in every skill), `sets` as the mid bank. The cutter writes them behind the four of before and refuses a bank item whose id the slices lack.

- **`void`**: invented, Void-centred.
  - Void knight top, robe and gloves (plain); Void melee helm, Void ranger helm (no mage helm).
  - Inquisitor's great helm, hauberk and plateskirt with Inquisitor's mace (no tab: D12).
  - Obsidian helmet, platebody and platelegs with Tzhaar-ket-om and Berserker necklace.
  - Justiciar faceguard, chestguard and legguards.
  - Full Ahrim's with Ahrim's staff and the Amulet of the Damned (full).
  - Toxic blowpipe with Dragon darts (2,000), Trident of the Seas (full), Abyssal whip, Dragon defender, Dragon claws, Ava's accumulator, Dramen staff, Slayer helmet (i), Salve amulet(ei), Fire cape, Barrows gloves.
  - Food and prayer potions (100 Sharks, 20 Prayer potion(4)).
- **`sets`**: invented, many kinds.
  - Elite void top and Void knight robe (mixed), Void knight gloves, the three helms, the ranger helm as its "(or)" version.
  - Crystal helm, body and legs (inactive) with Bow of Faerdhinen (inactive).
  - Full Karil's with Karil's crossbow and Bolt racks (500), without the Amulet of the Damned.
  - Blood moon helm and tassets, Blood moon chestplate (broken), Dual macuahuitl.
  - Eclipse moon helm, chestplate and tassets with Eclipse atlatl and no atlatl darts.
  - Dharok's helm 100.
  - Torva full helm, platebody and platelegs.
  - Twisted bow, Sanguinesti staff, Scythe of Vitur, Dragon claws, Ava's accumulator.
  - Food and prayer potions (100 Sharks, 20 Prayer potion(4)).

  As built (task 4), two fixes against the golden table of 5.8. Full Ahrim's with the Amulet of the Damned moved from `sets` to `void`: with the amulet in `sets`, the line "Zulrah | `sets` | No 'Ranged · Karil's': the note on Karil's crossbow asks for the Amulet of the Damned, which the bank lacks" could not hold. D29's "full Barrows sets with and without the Amulet of the Damned" still holds across the two banks. And `void` gained Ava's accumulator and a Dramen staff, which the line "Abyssal Sire | `void`" needs ("Ava's assembler takes Ava's accumulator", "the Dramen staff is found as itself").

### 5.3 One source for sets (task 5)

**`buildConditionIndex(itemConditions, index, equipmentSets = null, groups = null)` → ConditionIndex** (`groups` as built in task 5, see below).
- `sets`: the gate sets as today, `{ [setId]: { label, pieces, withWeapon } }`. `withWeapon` holds the companion ids for `crystal`, as today.
- `allSets`: every set of the table, `{ [setId]: { id, label, tabLabel, kind, styles, pieces, companion, enhancer, clashes, effect, enhancedEffect, sourceUrl } }`.
  - A piece is `{ slot, names, ids }`, the Void helm `{ slot, names: byClass, byClass }`, as today.
  - `companion` and `enhancer` are `null | { slot, ids: [itemId], names }`.
  - `sourceUrl` is the first source.
- `setOf(id)`: the gate set of the id, as today.
- `setsOf(id)`: every set of the table the id is a piece of, in table order.
- `setWeaponOf(id)` (crystal bows), `rowsOf`, `isTaskHeadgear`, `isSalve`: unchanged.
- **Without `equipmentSets`**, `sets` and `allSets` are `{}`. Every caller passes the table. `test/shared/setup/data.js` reads it with the others. The callers at `8394fda`: `src/main/engines.js` line 554, `scripts/dry-run.mjs` lines 327 and 376, `scripts/data/validate-slayer.mjs` line 216, `test/shared/setup/data.js` line 308, `test/renderer/views/samples.js` line 478, and the tests `activity.test.js`, `conditions.test.js`, `recommended.test.js` and `select.test.js`, which build doctored indexes. `buildActivity` reads `conditionIndex.sets` (its `setIds`), which stays the gate sets.

**Every other reader of `item-conditions.json` → `sets`** moves to `equipment-sets.json` (its gate sets, in the shape it reads today):
- `scripts/dry-run-required.mjs` (line 73 passes `tables?.itemConditions?.sets`; line 204 resolves the Shayzien (5) row of the Lizardman shamans from it);
- `scripts/data/validate-slayer.mjs` (lines 384 and 436, the `setIds` and `setSlots` of line 444 for `validateSlayerRequired`; and its `buildConditionIndex` call, line 216);
- `src/shared/data/validate.js` (`conditionProblems` line 164 checks a `setComplete` against the table's own `sets`; lines 253–342 with `SET_IDS`);
- `src/shared/setup/conditions.js` line 71;
- the tests of 4.5.

The task greps for `itemConditions.sets`, `itemConditions?.sets` and `.sets` of an item-conditions table, and lists each hit it moves in its report. A reader left on the old block would get no pieces and say nothing.

**`select.js`.**
- `createWalk` computes `statuses` for `allSets`. `modes` gains the value `free` for every bonus set.
- `failing()` objects to nothing in mode `free`.
- `decideSets()` loops over the gate sets alone, as today.
- `fillPool` keeps leaving out `setOf()` pieces alone, so bonus pieces stay fills.
- Every pick of today is unchanged. The dry run's reason counts per bank are unchanged, line for line, and so are the golden lines.

**As built (task 5).** Contract fixes, each needed to keep "as today":
- **A fourth argument: `buildConditionIndex(itemConditions, index, equipmentSets = null, groups = null)`.** `groups` is `resolveGroups()`, which every caller already holds. Crystal's `withWeapon` of today holds the corrupted Bow of Faerdhinen: 25867, and the nine recolours the alias file sends to it. The old block named "Bow of Faerdhinen (c)", but the sets table does not name it (D14: "with (c) through the equivalents table"). Without the equivalents, `withWeapon` would shrink to 23983, 25862 and 25865, and crystal worn with the (c) bow would turn into `noWeapon`. So the names of a companion or an enhancer also stand for what `groups.also(name)` counts as them, with those ids' aliases where the set says `withAliases`. Without `groups` a companion is its own names alone. The pieces never go through the equivalents, as before.
- **`setStatus` names a missing group by its last item.** The Void top and robe groups now stand Elite first (5.2), so naming a group by its first item would turn today's "Not found in your synced bank: …, Void knight top, Void knight robe, …" of `SKIP_SET_INCOMPLETE` into "Elite void top, Elite void robe". So a group of several items is named by its last item, the piece the others are made from. The Void helm is named by the helm of the first class asked for, as before. Every other group has one name, so its `missing` is unchanged. `sets[…].pieces[…].names` follow the table order (Elite first), and so does `allSets`.
- **`failing()` matches a set condition by `setsOf(id)`, not `setOf(id)`,** so the mode `free` is reachable. For a gate set the two give the same answer, since no id is a piece of two gate sets. The Wilderness rule's modes (`riskModes()`) carry `free` for the bonus sets too.
- `allSets[id]` also leaves out `brokenCounts` (no code reads it, D13). A set whose `kind` is neither value counts as `bonus`, so it gates nothing. `effect` is a copy, `enhancedEffect` is null without a line, and `sourceUrl` is null without a source.
- `validateItemConditions(table, { equipment, aliases, equipmentSets = null, pages = null })`. It finds a problem in:
  - a `sets` key in the condition table: "sets: the sets live in equipment-sets.json, not in the condition table";
  - a `setComplete` of no set of the sets table ("the sets table has no set …"), and without the sets table every one;
  - a `setComplete` of a bonus set ("asks for the bonus set …; a condition row asks only for a gate set").
  `SET_IDS` and the checks of a set's pieces against its row are gone. They are `validateEquipmentSets`'s, and `equipmentSets.test.js` took over the shape checks of a piece. `validateSlayerRequired` reads the gate set ids of the sets table, and its message is now "the sets table has no gate set …".
- `item-conditions.json`: the `sets` block is gone, and `generatedAt` is 2026-10-16.
- **The snapshot of R9.** `test/fixtures/sets/golden-picks.json` holds `goldenPicks()` of `test/shared/setup/goldenPicks.js` at `18cba0a`, before any change of the task: 91 variants of the thirteen golden pages, off task, with all six banks (early, mid, late, edge, void, sets). It records, for each of the eleven slots, the pick's `ownedId` and its primary reason code, then `usedSets` and the carried special-attack weapons.

The readers the grep found, and what became of each:
- `src/shared/setup/conditions.js` line 71 reads the sets table.
- `src/shared/data/validate.js`: `conditionProblems` line 164 and lines 253–342 with `SET_IDS` take the sets table's kinds. The set checks are gone.
- `src/main/engines.js` line 554 and `scripts/dry-run.mjs` lines 343, 392 and 1135 pass `equipmentSets` and `groups`.
- `scripts/dry-run-required.mjs` line 73 now takes `gateSetsOf(tables.equipmentSets)`. Line 204 reads them unchanged.
- `scripts/data/validate-slayer.mjs`: line 216 passes the sets table and `groups`; lines 384, 436 and 444 read `gateSetsOf(tables)`.
- `scripts/data/validate-curated.mjs` hands `equipmentSets` to `validateItemConditions`.
- Tests: `test/shared/setup/data.js` (`conditionIndex()`), `test/renderer/views/samples.js` line 478, the doctored indexes of `activity.test.js`, `recommended.test.js` and `select.test.js`, and `equipmentSets.test.js` line 209. The readers `curated.test.js` (lines 56, 107, 448–483, 674, 742, 896–949), `slayerTables.test.js` (211–212, and its message at 451), `dryRunReport.test.js` (1293–1298) and `validateSlayer.test.js` (315) moved too.

Left as they are: `buildActivity`'s `setIds`, `required.js` (lines 142 and 413), `recommended.js` line 73, `buildSetup.js` lines 801 and 1250, and `conditionsFromText`'s `item.sets`. All of them read `conditionIndex.sets` or `setOf()`, which still mean the gate sets.

### 5.4 Set tabs and Void with switches (tasks 6, 7 and 8)

**`conditions.js`** (task 6).

```
namesSet(variant, set, combatClass) → boolean     D16 (listsHold moved here; select.js and setTabs.js import it)
enhancerNoted(variant, set) → boolean             D14: a footnote of the variant's alternative of a piece of the set
                                                  (or its companion) names a name of set.enhancer
```

**`selectSlots(ctx, call, { explain, required, force = null })`** (task 6).
- **`force`.** It is `{ setId, pieceFallback: true }` or null. The forced walk:
  1. Starts with `modes[setId] = 'on'`.
  2. Decides the other gate sets on the free slots (`decideSets({ forced })`).
  3. Runs with the companion in hand: a forced weapon of the companion found in the variant's weapon lists.
  4. Wears the enhancer in its slot where `enhancerNoted(variant, set)` holds.
  5. Walks every piece slot with `forcedPiece(slot, ids, { pieceFallback })` (D17). The fallback piece carries `SET_PIECE_FOR`, and its pick gets the row and tier of the listed entry it stands for.
  6. Walks the ammunition slot with the weapon the tab wears.
- **The weapon.** The companion is picked as a listed weapon is picked, with its wiki reason, and gets the detail `SET_COMPANION` (need `weapon`); a noted enhancer gets `SET_COMPANION` (need `noted`). A piece that is a weapon (dharok, Barrows, Moons) stays `SET_PIECE`.
- **What the walk returns.** `selection.usedSets` holds `setId`, `selection.forced` is `setId`, and `selection.enhancer` is the worn enhancer's id or null.
- **Refused.** A `force` with any risk profile throws a RangeError: tabs are never asked there (D19).

**As built (task 6).** Contract additions and readings a later task must know:
- **`enhancerNoteOf(variant, set)` → wiki name | null** is a further export of `conditions.js`: the wiki name of the first alternative of the variant's lists that stands for a piece of the set, or for its companion, and carries a footnote naming the enhancer (whole words, any case), pieces in the set's order, then the companion. `enhancerNoted` is `enhancerNoteOf(…) !== null`. Its answer is the `item` of `SET_COMPANION` (need `noted`): "Karil's crossbow" at Zulrah's Ranged table. A note on the enhancer itself, or on an item that is no piece, does not count. `namesSet` and `enhancerNoteOf` read the lists of the piece's slot alone (both weapon lists for the weapon slot), never the special list.
- **`force`** is `{ setId, pieceFallback }`; `pieceFallback: false` is accepted too (no fallback piece). A force of a set the sets table does not hold throws a RangeError, as one with a risk profile does; both are checked before `requiredFor()`.
- **`selection.forced` and `selection.enhancer` exist only on a forced walk**; every selection of today keeps its shape. `enhancer` is the id in the enhancer's slot where it is one of the enhancer's ids, whether a note asked for it or not; null otherwise.
- **The companion** is looked for as `listedWeapon()` walks the weapon lists: the first parts of the cells, then the switches behind a "+", each judged as a weapon (`judge()`, without the label hint) with its ids cut to the companion's. Its primary reason is `WIKI_TOP` or `WIKI_RANK` with the alternatives ahead of it that were passed over for a reason (a found alternative the set passes over is said nothing of). Where the lists name no companion that is found, the weapon is walked as today; the walk then does not wear the set whole (for crystal the `withWeapon` check marks it, as today; for obsidian the same check now reads `allSets[…].companion.ids`).
- **The enhancer** is worn only from its slot's own list (every part of its cells), with its wiki reason and `SET_COMPANION` (need `noted`). Where that list names none that is found, the slot is walked as today and `selection.enhancer` is null. On the saved data the two tables whose notes ask for it (Barrows "Magic (High level)", Ahrim's staff; Zulrah "Ranged", Karil's crossbow) both list the Amulet of the Damned in the neck slot, so no primary reason is needed for an enhancer no list names.
- **The sets table's order within one tier** applies to the forced set alone. The gate sets a walk decides keep today's `forcedPiece` (the order as written): the default walk of a table listing "Void knight top / Elite void top" with both held wears the plain top, the forced walk the Elite one.
- **The fallback piece** (`pieceFallback`): where no listed member of a group is found whole, a whole member that no alternative of the slot's lists names, in the sets table's order, is worn at the place of the first listed member (its row and tier). It carries `SET_PIECE_FOR` in the place of `WIKI_EQUIVALENT`; the entry's other details (`WIKI_EQUAL_ALT`, `NOTE_WIKI`) stay. A helm of another class is never a fallback: the helm group holds only the helm of the table's class.
- **`decideSets({ forced })`** sets the forced set on and does not try another gate set on the slots of its pieces, of its companion and of a noted enhancer. Every set of the table has a body piece, so no other gate set is worn on a forced walk; the complete ones stay `off`, and their pieces elsewhere are passed over without a sentence, as for a set the lists cannot hold.
- **No validity is returned.** A piece, the companion or a noted enhancer that cannot be worn leaves its slot to the normal walk. Whether the forced walk wears the set whole (D15 (j), rule 21) is read from the selection by `setTabsOf` (task 7): every piece group's slot holds a piece of the set, the weapon slot the companion, the enhancer's slot `selection.enhancer` where a note asks for it, and the ammunition slot what the weapon fires.

**`strip.js`** (task 7; moved from `setupPanel.js` lines 160–201). Of the three, `setupPanel.js` exports only `stripOrder` today, and `setupPanel.test.js` imports it from there (line 5; `describe('stripOrder')`, lines 130–185).

```
stripGroup(summary) → 0..4      today's groups: gear tables 0, special 1, unmet requirement 2, partial 3, examples 4;
                                a tab has the group of its base (worked out from its copied special, partial, requires)
stripOrder(summaries) → [summary]   the groups in order, the wiki's order inside each, every tab right after its base
                                    (the tabs of one base in setTabsOf's order)
inMore(summary) → boolean       true for every tab and for groups 1, 3 and 4
```

**`setTabs.js`** (tasks 7 and 8).

```
TAB_KINDS = ['set', 'switches']
tabId({ kind, setId, baseId }) → string          'set:<setId>@<baseId>', 'switches:void@<baseId>'
parseTabId(id) → { kind, setId, baseId } | null   null for any id of another form (a wiki variant id)
setTabsOf(ctx, call, summaries, book) → [TabSummary]        D15, D23; [] in Recommended, for an unknown bank,
                                                             with any risk profile
switchEvidence(activity, index) → [Evidence]                 D23; pure over the activity's grids, in page order
switchesPlanOf(ctx, call, summaries, book) → SwitchesPlan | null    D23, D24
voidListedNowhere(ctx, call, book) → boolean                 D21
Evidence = { worn: cls, carried: [cls], grid: InventoryGrid (the activity's object),
             owner: { kind: 'loadout'|'table', variantId, label } }
SwitchesPlan = { baseId, worn: cls, carried: [cls], grid: { variantId, label, owner } }
TabSummary = { id, kind: 'set'|'switches', baseId, setId, page, label, tabLabel, style, source: 'gearscape',
               special, partial, forced: false, avoid, preferred: false, requires, missingRequired,
               coverage, filled, listed, weapon, isDefault: false, styles? }
  special, partial, avoid, requires, missingRequired are the base's; coverage, filled, listed and weapon come
  from the forced walk. styles (switches) are the classes worn and carried, worn first.
```

- `setTabsOf` reads every default walk through `book.selectionOf(variant)`, the walk the summaries were built from; it runs no walk of its own but the forced walk of a tab it offers. It runs that only for a set that is complete and named.
- Tabs are ordered by `stripOrder` of their bases, then in the order of the sets table. A switches tab comes before the set tabs of its base.
- `voidListedNowhere` reads the roles of the grids' cells through `book.roleOf` (D21: classes by the item's own class).

**`buildSetup(ctx, call, mode)`** with `call.tab` (a TabSummary, from the engines).
- **Bank mode.**
  - **The selection.** It is the forced walk of `call.variant`, the base.
  - **`result.variantId`.** It is the tab id.
  - **`result.tab`.** It is `{ kind, setId, baseId, label, set: <set label>, styles?, helm?, grid? }`.
  - **The notes.** They are those of 5.7, in this order, right after the required notes (`REQUIRED_NOTE`):
    1. `SET_TAB` or `SWITCHES_TAB` (folded);
    2. `SET_NO_COMPARE`;
    3. `SET_EFFECT`: one per style the tab wears or carries (folded);
    4. `SET_TASK_HELM`;
    5. `SWITCHES_OVERFLOW`;
    6. `SWITCH_MISSING`, one per carried class (folded).
  - **The inventories.** A set tab has the base's. A switches tab has the plan's grid first, laid out as below, then the base's own other inventories.
- **Recommended mode, or no `call.tab`.** As today.
- **On a base table's setup (no tab) in bank mode, where `call.tabs` is given.** The notes gain:
  - `SET_OFFERED`, one note naming every offered set tab whose base is this variant;
  - `SWITCHES_OFFERED` on the switches tab's base and on every qualifying table of a carried class;
  - `VOID_NOT_LISTED` where `voidListedNowhere()` holds (folded).
- **Who passes what.** `setTabsOf()` is asked by the engines and handed in as `call.tabs`. `buildSetup` never asks it itself; a test passes `call.tabs` from `setTabsOf`.

**`voidSwitches(ctx, call, plan, book, grid)` → [SwitchCell]** (task 8). It follows D25: what the grid lacks, per carried class.

```
SwitchCell = { raw: null, kind: 'item', ref: ItemRef of the held copy, qty: 1 | the held stack, noted: false,
               origin: 'switches', switchOf: { cls, part: 'weapon'|'ammo'|'shield', variantId, variantLabel } }
```

**`annotateInventory`** gains `switches: { cells: [SwitchCell], worn: [itemId] } | null` (task 8).
- A cell with `origin: 'switches'` is judged first: `status: 'switch'`, `have` and `need` = the held quantity and `qty`; `held` = `qty` (it cannot be 0: the plan took a held copy); reason `INV_SWITCH_STYLE`. It takes its ids before pass 0, so no wiki cell can draw on the same copy.
- A wiki item cell whose item is among `worn`, with every held copy worn, is dropped: in no cell, no line and not in `notFound`.
- `layoutSwitches(added, wikiCells, wikiOverflow, { drawnEmpty, repeated, consumable })` → `{ cells, overflow, switches, pushed, switchesOver, dropped }`, by D26: `cells` 28 entries, the added switches then the wiki's cells; `overflow` the pushed cells in grid order, then the grid's own overflow, then any switch that did not fit.
- `InventoryResult` gains `switches`, `pushed`, `switchesOver` and `dropped`.

**`checkSetup` gains** the rules below. They are numbered after the last rule of `checkSetup` as stage 3b part 1 leaves it: rule 19 at `8394fda` (§18.3), so the numbers below stand; the task confirms them in this section.

| Rule | What it checks |
| --- | --- |
| 20 | A result with `tab` comes from a call with no risk profile, in bank mode, with a known bank. Its tab is among `setTabsOf()` of that call. |
| 21 | A set tab wears a found, unbroken piece of every group of its set (the helm of the base's class). `usedSets` holds the set. A set with a companion has it in the weapon slot; a noted enhancer stands in its slot; the ammunition slot holds what its weapon fires. |
| 22 | A switches tab wears the gloves, top, robe and helm of `plan.worn`. Its first inventory is the plan's grid. `dropped` is exactly the wiki cells whose item the tab wears with every held copy worn. Each added switch is held, none is a worn pick unless more copies are held, no two take one copy, and each is of a carried class whose grid lacks it. `cells` + `overflow` equal the added switches followed by the wiki's cells without the dropped ones, nothing missing and nothing added. `SWITCHES_OVERFLOW` stands exactly where `pushed > 0` or `switchesOver > 0`, with those counts. |
| 23 | Where `call.tabs` is given, a base table's setup carries one `SET_OFFERED` naming exactly its offered set tabs; where it is not, none. |
| 24 | `VOID_NOT_LISTED` stands only where `call.tabs` is given and `voidListedNowhere()` holds. |

**`orderVariants()`** leaves out every summary whose kind is `set` or `switches` (a guard; the engines never pass one).

**As built (task 7).** Contract changes and readings a later task must know:
- **`setTabsOf(ctx, call, summaries, book, { mode = 'bank' } = {})`.** The function cannot tell Recommended from bank mode by its four arguments, so a fifth names the mode; it gives `[]` for `mode: 'recommended'`, for an unknown bank, with any risk profile, and without a book (`book` null, as `roleBookOf()` gives in Recommended). The engines (task 9) pass `{ mode }`.
- **`switchEvidence(activity, conditionIndex)`.** Its second argument is the ConditionIndex, not the item index: the sets table gives the Void helms by class and the pieces `namesSet()` reads. `owner.label` is the loadout's label for a loadout (Zulrah: "Zulrah (hybrid)", the loadout of the example "Void Mage and Ranged"), the table's for a table. The grids of a variant are its inventories in page order, then a loadout's inventory that is not among them; a grid several variants share is evidence once.
- **`setWornGaps(ctx, slots, set, combatClass, { noted })`** is a further export of `setTabs.js`: the one reading of "a walk wears the set whole" → `[]`, or the gaps `piece <slot>`, `companion`, `enhancer`, `ammunition`. `setTabsOf` reads (f) and (j) with it, and `checkSetup` rule 21. A piece counts by its ids or its item family, as the walk's `withWeapon` check does.
- **`strip.js`** also exports `TAB_KINDS` and `isTab`; `setTabs.js` re-exports `TAB_KINDS`, and `coverage.js` imports `isTab` for its guard (no cycle: `strip.js` imports nothing). `setupPanel.js` imports `stripOrder` and `inMore` and exports neither; `setupPanel.test.js` imports `stripOrder` from `strip.js`. A tab whose base is not among the summaries stands at the end of its base's group.
- **The offer rule as built.** (b) also holds the table to `isPartialTable()` of its lists. (e) the companion is "named and found" where an alternative of the weapon lists (any row, part or tier, `slotOk`) stands for a companion id that the bank holds whole and unmarked. (f) for a bonus set reads the pieces, the companion and a noted enhancer, not the ammunition. (g) the weapon slot counts as locked under a weapon row of which something is found (`required.weapon`, not conditional), besides the locks `select.js` reads (worn rows, the row with two ways, a set row); the slots a tab takes are its pieces', the companion's and a noted enhancer's. (i) is held to the set id `crystal`. (j) needs `usedSets` to hold the set and no gap.
- **TabSummary.** `tabLabel` and `style` are the base's; `requires` and `missingRequired` are copies.
- **`buildSetup` with `call.tab`.** The tab is built only in bank mode, with a known bank, for a table; otherwise the base is built as today and `call.tab` is not read. A `call.tab` that is no set tab of `call.variant` (kind, base, or a set the table does not hold) throws a RangeError. `result.tab` is `{ kind, setId, baseId, label, set }` and stands only on a tab's result: no other result gains the key. A tab's `variantReason` is null (task 9 gives a chosen tab `VARIANT_USER`).
- **`SET_EFFECT`.** Where the tab wears its set's enhancer (`selection.enhancer`) and the set has an `enhancedEffect`, that line stands in the place of the plain one (5.7: "or"); a set with `effect.any` has one line; the Void set the line of the class of the helm worn (the table's class where no helm class is read).
- **`SET_TASK_HELM`** stands only for a set whose `clashes` hold `taskHeadgear` (every set of the table), where the tab wears none of the task headgear the base's default walk wears (read through the role book); its `task` is the name `ON_TASK` uses.
- **`VOID_NOT_LISTED`** stands on every setup of bank mode where `call.tabs` is given and the call has no risk profile, a tab's and an example's among them (D21: "every bank-mode setup"), not only on a base table's; rule 24 holds it exactly there. `voidListedNowhere()` also asks that no loadout of the wiki's wears a piece of the Void set, so that "none of the wiki's setups … lists it" is true. Task 11's own reading (`voidUnsaid`, `voidSaid`) must read the same.
- **`SET_OFFERED`** lists are joined with commas and "and", each tab label in “ ”: `LIST_JOINS` of `reasons.js` takes a function, applied to a single value as to a list of one. A set for each tab; lists of two lengths are refused.
- **`checkSetup`** rules 20, 21, 23 and 24 stand as numbered, after rule 19 (§18.3). Rule 20 also faults a call that asks for a tab and gets none, a `variantId` that is not the tab's id and a `tab.set` that is not the set's label; rule 21 also asks for `SET_PIECE` on every piece slot (the result carries no `usedSets`); rule 23 also faults a `SKIP_SET_NOT_USED` naming a tab that is not the table's tab of its set, and a `SET_OFFERED` on a tab.

**As built (task 8).** Contract changes and readings a later task must know:
- **`switchesPlanOf(ctx, call, summaries, book, { mode = 'bank' } = {})`**, with the fifth argument of `setTabsOf` for the same reason (null in Recommended, for an unknown bank, with any risk profile and without a book). `SwitchesPlan.grid` is `{ variantId, label, owner, at }`: `variantId` is the evidence owner's variant and `at` the grid's place among that variant's grids (its inventories in page order, then a loadout's that is not among them), so that a further export, **`planGrid(activity, plan)`**, finds the activity's own object again. The plan is plain data. Beside D23's conditions it asks, as a set tab does (D15 (g)), that no slot of the Void set be locked by a row of required items but the Void row itself, and that the base's forced Void walk wear the set whole with the helm of the class worn (`setWornGaps`); the carried classes are those of the chosen grid's helm cells whose helm is found whole.
- **`qualifyingTable(conditionIndex, variant, cls)`** is a further export of `setTabs.js`: the one reading of D23 (a) (a gear table of the wiki, whole and not special, of the class, naming Void for it), read by the plan, by `voidSwitches` (the table of a carried class) and by `SWITCHES_OFFERED`. `switches.js` imports it; `setTabs.js` imports nothing of `switches.js`, so there is no cycle.
- **The switches TabSummary** carries, beside `styles`, **`grid`**: the label of the wiki's grid it draws, which `SWITCHES_OFFERED` names. Its label is "Void with switches" (UI text). In `setTabsOf`'s order the switches tab stands first among the tabs of its base, and its base has no Void set tab (D15 (h)).
- **`switchTableOf(ctx, call, cls)`** is a further export of `switches.js`: the table whose bank walk gives the switch of a carried class (D25: the first qualifying table of the class in `orderVariants(call.summaries)` order, else the first whole, non-special table of it), read by `voidSwitches` and by `SWITCH_MISSING`. **`voidSwitches` reads `call.summaries`**: `buildSetup` hands them in. **`heldRef(index, id)`** is the ItemRef of a held copy (the ref of a SwitchCell).
- **`SwitchCell.switchOf`** also holds **`ownedId`**. A weapon switch must be of its class (`itemClass`); a weapon the tab carries as a special-attack weapon is taken, so it is not added (the tab carries it already).
- **`layoutSwitches(added, wikiCells, wikiOverflow, { worn, drawnEmpty, repeated, consumable })`**: the dropping is the layout's too, by a fourth predicate `worn(cell)` (the tab wears the cell's item with every held copy: as many of its ids worn as are held). `repeated(cell)` gives the key by which cells are copies of one item (the inventory's group key), not a boolean; each step gives slots up from the last cell up, and "a later copy" is a cell an earlier cell of whose key still stands. `switches` is the number added, `pushed` the wiki cells (an empty slot is none) and `switchesOver` the switches below the grid; `dropped` is `[{ where: 'cells'|'overflow', at, raw }]`, the place of each dropped cell in the wiki's grid. Empty slots fill the 28 from the end.
- **`annotateInventory`**: a cell is drawn empty where its group's verdict is "not found" (`missing`, `unresolved`, a placeholder with nothing found), judged before the layout, so the layout does not depend on how what is held is handed out. The switches are handed their copies first (a pass before pass 0), and every stand-in counts their copies as taken (a whole held stack as taken whole). **Every Cell carries `switchOf`** (`{ cls, part, variantId, variantLabel, ownedId }` of an added switch, null else), as it carries `standIn`; **`switches`, `pushed`, `switchesOver` and `dropped` stand on the inventory of a switches tab alone**, as `result.tab` stands on a tab's result alone. The lines of the switches stand before those of the wiki's groups.
- **`checkInventory(…, { switches: { worn } })`**: it reads back the laid-out grid from the result (each switch by its `switchOf`, each other cell as the next wiki cell of its raw text that is not dropped) and holds the result to it by every rule of rule 10, and to the layout itself (lines `rule 22: …`): `dropped` exact; the switches first, the wiki's cells after them in wiki order, below the grid the pushed cells, the grid's own overflow, then the switches that do not fit; the counts; a cell pushed only where the 28 cannot hold everything, and only one drawn empty, a later copy or a consumable; no switch below the grid while a cell that could give up its slot stands in it; each switch drawn as its copy, holding its qty, with `INV_SWITCH_STYLE`, and in no more places, with what the tab wears and carries, than held. `checkSetup` hands it the first inventory of a switches tab with `{ switches: { worn } }`.
- **Rule 22** is `checkSwitchesTab()` of `buildSetup.js` and the layout lines of rule 10: the call offers the tab on the table; the gloves, a top, a robe and the helm of `plan.worn`, each with `SET_PIECE`; the first inventory is `planGrid()`'s; `result.tab.styles`, `helm` and `grid`; each switch of a carried class, a weapon of its class only where the wiki's grid has no weapon switch of it, ammunition and a shield beside a weapon switch of theirs; `SWITCHES_TAB` and `SET_NO_COMPARE` once, `SWITCHES_OVERFLOW` exactly where the first inventory pushes cells or switches, with those counts, and `SWITCH_MISSING` exactly for the carried classes the tab carries no weapon for. **Rule 23** also holds `SWITCHES_OFFERED`: once on the base of the switches tab and on every qualifying table of a carried class, nowhere else, never on a tab, only with `call.tabs`.
- **`result.tab`** of a switches tab is `{ kind, setId: 'void', baseId, label, set, styles, helm, grid }`: `helm` the name of the head pick, `grid` the grid's label. `buildSetup` throws a RangeError for a switches tab the call does not offer on its variant.
- **`SWITCH_MISSING`** stands for a carried class for which the tab's first inventory draws no weapon of the class (a switch, a found cell, a stand-in, each by the item it is drawn as) and the tab carries no special-attack weapon of it; it names `switchTableOf()`'s table, and stands nowhere where the activity has no table of the class (there is none to name).
- **The inventories below a switches tab** (`otherInventories`, `checkOtherInventories`): the tab draws a wiki grid as its own first inventory, so below it stand the activity's loose inventories alone, as below a table with an inventory of its own; it never shows GearScape's default list.

### 5.5 The engines (task 9)

**`setup(accountId, { activityId, variantId, onTask, monster })`.**
- **`tabs`.** `tabs = mode === 'bank' && bankKnown && profile === null ? once(['tabs', ...asked], () => setTabsOf(ctx, call, summaries, book)) : []`, with `book = createRoleBook(ctx, call)`.
- **The default.** `shown = defaultVariantId(activity, summaries, account, { mode, tabs })` (D32).
- **Which tab or table is built.**
  - `variantId` (or the stored choice) parses as a tab id: in bank mode, the offered tab of that id is built with `{ ...call, variant: base, summaries, tabs, tab }`.
  - In Recommended, its base is built.
  - A tab id that is not offered falls back as D32 says.
- **Every bank-mode build** passes `call.tabs`, so a base carries `SET_OFFERED`.
- **The view model.** It gains nothing new. `variants` is `[...summaries, ...tabs]`, `chosen.variantId` is the tab id, and `chosen.by` is 'user', 'default' or 'asked' as today. A tab is never 'default'.
- **The cache keys.** `['setup', ...asked, mode, tabId ?? variant.id]` and `['extras', ...asked, mode, tabId ?? variant.id]` (D31).
- **`extras`.** In bank mode it is built with `{ carried, worn }` of the result on screen (`carried` with or without a risk profile; today `setup()` passes it only with one, 5.1).

**`defaultVariantId(activity, summaries, account, { mode = 'bank', tabs = null } = {})`** as D32. `readiness.js` (`gearOf`, line 136; its call of `defaultVariantId` is line 147) keeps its call without options. `variantReasonOf` (`buildSetup.js` line 214; its call is line 218) passes `{ mode, tabs: call.tabs ?? null }` and reads `call.tab`.

**`chooseVariant(accountId, activityId, variantId)`** accepts a tab id whose base is among `activity.variants` and whose `setId` is a set of `conditionIndex.allSets` (`void` for `switches`).

**`selfCheck`.** For every activity it builds, in bank mode:
- each offered tab, held to `checkSetup`;
- each offered tab's extras, held to `checkInventory` with that tab's worn and carried items.

**As built (task 9).** Readings a later task must know; no name or shape of 5.5 changed:
- **`setup()`.** The tabs are `setTabsOf(ctx, call, summaries, createRoleBook(ctx, call), { mode })` (task 7's fifth argument), kept under `['tabs', ...asked]` and worked out in bank mode alone; `[]` in Recommended, for an unknown bank and with any risk profile. The id asked for is resolved first, then `shown.variantId`: a variant of the activity is itself; an offered tab (bank mode) is that tab on its base; in Recommended a tab id whose base the activity has is that base; any other id (a tab not offered, a base the wiki dropped) is no request. `chosen.variantId` is the tab's id; `chosen.by` is `'user'` where `shown` names the setup on screen, `'default'` only for a table (`isDefault`), else `'asked'` (a tab opened by its id and not stored). In Recommended a tab id shows its base, whose `by` is worked out as the base's. `variants` is `summaries` itself where no tab is offered (so the view of Recommended keeps the identity it had), else `[...summaries, ...tabs]`, kept under `['variants', ...asked]`. Every bank-mode build gets `call.tabs` (also `[]`, with a profile or an unknown bank); a build of Recommended gets neither `tabs` nor `tab`. The extras of a tab are built with `call.tab` (a switches tab draws its own grid, so only the loose inventories stand below it) and the tab's worn and carried items; Recommended keeps today's extras key.
- **`defaultVariantId`** throws a RangeError for a mode that is neither `'bank'` nor `'recommended'`, as `buildSetup` does. A stored tab counts in Recommended by its base alone (whatever `tabs` holds).
- **`variantReasonOf(ctx, call, mode, tab)`** takes the mode (it has to tell the two readings of D32 apart). A tab the user chose has `VARIANT_USER`, in bank mode only where `call.tabs` holds it; a tab otherwise has none. **`checkSetup` rule 20** also faults a tab that carries `VARIANT_DEFAULT` (amendment §18.3).
- **`chooseVariant`** reads the sets from the shared `conditionIndex.allSets`; it does not ask whether the tab is offered now (a stored tab that is not offered falls back, D32), nor what kind the base is.
- **`selfCheck`** hands `call.tabs` to every bank-mode build of a variant, as `setup()` does, so rules 23 and 24 hold the notes of the table exactly as shown. Its lines for a tab are `<activity id> <tab id> bank: …` and `<activity id> <tab id> other setups bank: …`; a call whose tabs throw is said as its summaries are (`<activity id>: the setups could not be built: …`). With the fixture catalogue it builds 15 tabs for the late bank, 4 for `void` and 10 for `sets` (none for early, mid and edge), each once.
- **One context per fetch of prices.** `setup()` and `selfCheck()` take the context with prices from the setups of the fetch (`contextOf(built, prices)` beside `setupsOf()`), one object for as long as those setups are kept, where each call made a new one before. The role book keeps its bank walks per context (D31), so the walks of an activity's tables are now made once for all its setups, its tabs and the stand-ins below them, not again for each setup asked for. No line of the dry run changes with it.
- **The dry run** asks the engines for every id of `view.variants`, so the boss, Slayer and switch passes now build every tab in bank mode too, and in Recommended its base again (`variants` and the setups and reasons it tallies count them; the lines of the Wilderness pass, whose calls carry a risk profile, are unchanged). Task 11 can read the tabs from there.

### 5.6 The panel (task 10)

- **The strip.** `setupPanel.js` takes `stripOrder` and `inMore` from `strip.js` (task 7). Every tab is listed in "More setups", right after its base. A base whose tabs are there shows a quiet count on its button in the row ("+1 setup", "+2 setups"; UI text). A chosen tab stands in the row while the list is closed, as any chosen setup of "More setups" does.
- **`wordsOf`.** It gives "full set" and "made by GearScape" for kind `set`, and "switches" and "made by GearScape" for kind `switches`. "default" never shows on a tab.
- **`FOLDED_NOTES`** gains `SET_TAB`, `SWITCHES_TAB`, `SET_EFFECT`, `SWITCH_MISSING` and `VOID_NOT_LISTED`. `SET_NO_COMPARE`, `SET_TASK_HELM`, `SET_OFFERED`, `SWITCHES_OFFERED` and `SWITCHES_OVERFLOW` stand above the panel, quiet, as the other notes do.
- **Statuses.**
  - `STATUSES.switch = ['inv-switch', 'switch', raw('+')]`: the sign the wiki writes before a switch, told apart from the substitute's ⇄ at 11 px;
  - `TIP_STATES.switch = ['tip-state-other', 'switch']`;
  - `TIP_STATE_OF.switch = 'switch'`;
  - `CELL_MARKS` gains `switch` (the key names it where a switch is drawn);
  - `FOUND` of `foundOnly.js` gains `switch`.
- **A stand-in** is drawn as every substitute is: the stand-in's icon, the mark ⇄, its card with `INV_SWITCH_ROLE` and `INV_SWITCH_AMMO`.
- **A switches grid** is labelled by its wiki label, with a quiet "+ N switches" after it where GearScape added N > 0 (UI text).
- **The full list** (`listBody`, `inventoryGrid`) draws switch cells and stand-ins with their status words, as it draws every cell.
- **Where the panel stands.** The Bosses view, the Slayer view and the page of a boss step or of the Slayer task in Next steps (`goalPanel.js` → `setupPanel`, stage 3b part 1) draw the one panel, so the tabs, the count and the marks stand on all three. The page's action `setup-variant` (`views/next.js`) stores a choice through `setup.choose` as the Bosses view does.
- **Unchanged.** Details and the slot rows work as for every tab. No sentence is made in the renderer.

**As built (task 10).** Readings a later task must know; no name or shape of 5.4 or 5.5 changed:
- **The count** is `<span class="setup-pick-tabs">` on the button of a table in the row alone, after its coverage and what it needs, before "default"; the list of "More setups" does not repeat it (the tabs stand right after the table there), and a tab carries none. Its style is in `setup.css` beside the other words of a position, not in `doll.css`.
- **`wordsOf`** gives a tab its two words in the place of the table's own (the style word of its base, "special purpose" and the rest are not said of a tab).
- **The source line** of a tab names its base's page and label ("From the wiki page Vorkath/Strategies, tab Ranged, …"), not the tab's label.
- **`packLabel(inventory)`** is a further export of `invPanel.js`: the wiki label, and where `inventory.switches > 0` a quiet `<span class="inv-switch-count">+ N switches</span>` ("+ 1 switch" for one); the doll and the full list draw an inventory's label and its tab with it.
- **`amountOf(cell)`** is a further export of `inventoryGrid.js`: the amount a cell draws. A switch of the part `weapon` or `shield` with `qty` 1 draws none (one item, as the wiki draws a cell it gives no amount for); ammunition and a thrown stack draw the held stack. `invPanel.js` reads it for the stack and the card.
- **The mark's colour** is `--gold-light` (`.inv-switch .inv-mark`, `.doll-key.inv-switch` in `doll.css`).
- **The samples** (`test/renderer/views/samples.js`): `viewOf` now puts a setup view together as `setup()` of the engines does since task 9: in bank mode with a known bank and no risk profile the call offers `setTabsOf()`'s tabs, which follow the summaries in `variants`; every bank-mode build gets `call.tabs`; a `variant` may be a tab id, built on its base with `call.tab`; and the extras are built with `{ carried, worn }` of the result in bank mode (they had `carried` only with a risk profile). New setup samples `tabs`, `setTab`, `switchesTab`, `switchesAdded` (a synthetic hybrid page whose tab adds three switches and pushes three sharks below the grid, as `invariants.test.js` builds it) and `standIns` (the Sire with the void bank); the Slayer sample `blueDragonsVorkathTab` and the Next steps sample `bossSetTab`. No existing test changed with them.

### 5.7 The sentences (tasks 2, 6, 7 and 8; the amendment's §9.12)

`[provenance, severity, required parameters, optional parameters]`, then the sentence word for word. `counted(n, one, many)`, `articleOf` and the list joining are the catalogue's own.

Word maps, defined in `reasons.js`:
- `ROLE_SLOT_WORDS`: weapon 'weapon', shield 'shield', head 'helm', body 'body', legs 'legs', cape 'cape', neck 'amulet', hands 'gloves', feet 'boots', ring 'ring', ammo 'ammunition'.
- `AMMO_WORDS`: arrow 'arrows', bolt 'bolts', boltRack 'bolt racks', javelin 'javelins', atlatlDart 'atlatl darts'.

**Task 2**

- `INV_SWITCH_ROLE` `['RULE', 'info', 'wikiItem chosen kind', 'slot cls variant']`, by `kind`:
  - `cell`: "{wikiItem} was not found in your synced bank. {chosen} stands in as the {cls} {slotWord} switch: the wiki lists it beside {wikiItem} for the {variant} setup of this page."
  - `listed`: "{wikiItem} was not found in your synced bank. {chosen} stands in as the {cls} {slotWord} switch: the {variant} setup of this page wears it from your synced bank, and the wiki lists it there."
  - `row`: "{wikiItem} was not found in your synced bank. {chosen} stands in as the {cls} {slotWord} switch: the wiki lists it for the {variant} setup of this page."
  - `fill`: "{wikiItem} was not found in your synced bank. {chosen} stands in as the {cls} {slotWord} switch: the {variant} setup of this page wears it from your synced bank, as GearScape's estimate where the wiki's list holds nothing found."
  - `special`: "{wikiItem} was not found in your synced bank. {chosen} stands in as the special-attack weapon: the wiki lists it for the {variant} setup of this page."
  - `carried`: "{wikiItem} was not found in your synced bank. {chosen} stands in as the special-attack weapon: this setup carries it, and the wiki lists it for the {variant} setup of this page."

  (`{slotWord}` is `ROLE_SLOT_WORDS[slot]`; "{cls} " is left out where `cls` is not given, for an item of no class: "stands in as the shield switch". `cell`, `listed`, `row` and `fill` require `slot` and `variant`; `special` and `carried` require `variant`.)

  Example: "Scorching bow was not found in your synced bank. Toxic blowpipe stands in as the ranged weapon switch: the Ranged setup of this page wears it from your synced bank, and the wiki lists it there."
- `INV_SWITCH_AMMO` `['RULE', 'warn', 'chosen wikiItem', 'fires wikiFires']`, at least one of the two optional parameters:
  - with both: "{chosen} fires {fires}, where {wikiItem} fires {wikiFires}: bring {fires} for this switch."
  - with `fires` alone: "{chosen} fires {fires}, which {wikiItem} does not: bring {fires} for this switch."
  - with `wikiFires` alone: "{chosen} takes no ammunition in the ammunition slot, where {wikiItem} fires {wikiFires}."

  (`fires` and `wikiFires` are AmmoKinds, said with `AMMO_WORDS`. As built: a kind `AMMO_WORDS` lacks, and the same kind on both sides, are refused.)

**Task 6**

- `SET_COMPANION` `['WIKI', 'info', 'set need', 'item']`, by `need`:
  - `weapon`: "Worn for the {set} set, whose bonus the wiki gives only with this weapon."
  - `noted`: "Worn with the {set} set, as the wiki's note on {item} for this setup asks." (`item` required.)
- `SET_PIECE_FOR` `['RULE', 'info', 'ownedName wikiName set', '']`: "Your {ownedName} counts for the {set} set in the place of the wiki's {wikiName}."

**Task 7**

- `SET_TAB` `['RULE', 'info', 'set base', '']`: "This setup wears the full {set} set found in your synced bank, which the wiki lists for the {base} setup."
- `SET_NO_COMPARE` `['RULE', 'info', 'set', '']`: "GearScape does not calculate damage, so it cannot compare the bonus of the {set} set with the items the set replaces, and does not say which is better."
- `SET_EFFECT` `['WIKI', 'info', 'set effect', '']`: "The wiki on the {set} set: {effect}". This is the effect line of the sets table, or its `enhancedEffect` where the tab wears the enhancer; sourceUrl is the set's page.
- `SET_TASK_HELM` `['RULE', 'warn', 'set helmet task', '']`: "On your {task} task the {set} set takes the head slot, so this setup leaves out the bonus of the {helmet} found in your synced bank."
- `SET_OFFERED` `['ACCOUNT', 'info', 'sets tabs', '']`, by the number of tabs:
  - one: "The full {sets} set, which the wiki lists for this setup, was found in your synced bank. The setup {tabs} under More setups wears it."
  - several: "The full {sets} sets, which the wiki lists for this setup, were found in your synced bank. The setups {tabs} under More setups wear them."

  (`sets` and `tabs` are lists of one or more, joined by the catalogue; each tab label is said in “ ”.)
- `VOID_NOT_LISTED` `['WIKI', 'info', 'activity', '']`: "The full Void Knight set was found in your synced bank, but none of the wiki's setups for {activity} lists it, so GearScape offers no Void setup here."
- `SKIP_SET_NOT_USED` (changed) `['RULE', 'info', 'item set', 'tab']`: "{item}: with the {set} set the wiki's list is covered no better than with the items chosen here.", plus " The setup “{tab}” wears the full set." where `tab` is given.

**Task 8**

- `SWITCHES_TAB` `['RULE', 'info', 'helm styles grid', '']`: "This setup wears the Void Knight top, robe and gloves found in your synced bank with the {helm}, and carries the switches for {styles} of the wiki's inventory “{grid}” on this page."
- `SWITCHES_OFFERED` `['ACCOUNT', 'info', 'tab styles grid', '']`: "The full Void Knight set with the helms for {styles} was found in your synced bank. The setup “{tab}” under More setups wears it and carries the switches of the wiki's inventory “{grid}”."
- `INV_SWITCH_STYLE` `['RULE', 'info', 'item part style variant', 'weapon']`, by `part`:
  - `weapon`: "{item}: the switch for {style}, the weapon the {variant} setup of this page wears from your synced bank. The wiki's inventory has no {style} weapon."
  - `ammo`: "{item}: the switch for {style}, the ammunition {weapon} fires in the {variant} setup of this page."
  - `shield`: "{item}: the switch for {style}, the shield the {variant} setup of this page wears with {weapon}."
- `SWITCHES_OVERFLOW` `['RULE', 'warn', 'n m', 'k']`: "The {n} switch(es) GearScape adds take the first slots of the inventory, so {m} item(s) of the wiki's inventory do not fit in its 28 slots. They are listed below the grid.", plus " {k} switch(es) do not fit either and are listed there too." where `k` is given. Each "(es)" and "(s)" is `counted()`: "1 switch" or "2 switches", "1 item" or "3 items".
- `SWITCH_MISSING` `['ACCOUNT', 'info', 'style variant', '']`: "No weapon for {style} was found in your synced bank among the wiki's {variant} setup of this page and the inventory it carries, so this setup carries none for {style}."

**As built (task 8).** The wording of `SWITCHES_OVERFLOW` is held to the count 1 throughout, and has a form where no wiki item gave up its slot:
- With `m` ≥ 1: "The {n} switch(es) GearScape adds take(s) the first slot(s) of the inventory, so {m} item(s) of the wiki's inventory do(es) not fit in its 28 slots. They are (It is) listed below the grid.", plus " {k} switch(es) do(es) not fit either and are (is) listed there too." where `k` is given. For 1: "The 1 switch GearScape adds takes the first slot of the inventory, so 1 item of the wiki's inventory does not fit in its 28 slots. It is listed below the grid."
- With `m` = 0 (`k` required): "The {n} switch(es) GearScape adds do(es) not fit in the 28 slots of the wiki's inventory and are (is) listed below the grid." where `k` = `n`, and "{k} of the {n} switches GearScape adds do(es) not fit in the 28 slots of the wiki's inventory and are (is) listed below the grid." where `k` < `n`. The form as first written ("so 0 items of the wiki's inventory do not fit") would be false where nothing gives up its slot.
- Refused: `n` not a whole number of at least 1, `m` not a whole number of at least 0, `k` given and not between 1 and `n`, and `m` = 0 without `k`.

`INV_SWITCH_STYLE` refuses another part or class, and a `weapon` of the part `weapon`; the parts `ammo` and `shield` need `weapon` (the weapon switch they go with). `SWITCHES_TAB`, `SWITCHES_OFFERED` and `SWITCH_MISSING` refuse a class that is not one of the three; `{styles}` is joined with commas and "and", a single value as a list of one. The count is 235.

`{grid}` is the label the inventory panel draws above that grid. `{style}`, `{styles}` and `{cls}` are said as "melee", "ranged", "magic". This adds 15 codes and changes one. (task 2: 2, task 6: 2, task 7: 6, task 8: 5). `reasons.test.js` pins the new count (220 at `8394fda`, so 235 after task 8) and holds a `SENTENCES` row for each form above. Its `CATALOGUE` is cut by position: `WILDERNESS_CODES` runs from `WILDERNESS_BOSS` up to `GOAL_MET` (41) and `PROGRESS_CODES` from `GOAL_MET` to the end (56), so a row put after the progress rows is counted as a progress code. None of the 15 codes is in `src`, `test` or `scripts` at `8394fda`.

### 5.8 Verification (task 11)

**`scripts/dry-run-sets.mjs`** exports `SETS_FAULTS`, `measureSetsPass(engines, ctxParts, bank)`, `setsCheck(view, own)`, `setsReportLines(pass)`, `setsVerdict(pass)` and `SETS_GOLDEN`, beside the switch check of task 3.

**The pass** runs per bank, the four of stage 2a and `void` and `sets`:
- (a) Every page of the gear-tables dataset, as an activity of its own (`buildActivity` with kind `monster`), through `createSetupContext` and `buildSetup`, in bank mode. For each page it builds every table, every offered tab and every inventory of no variant.
- (b) Every boss, and every Slayer task of the Slayer pass, through `engines.setup()` with each offered tab id.
- (c) The Wilderness pass's calls, which must offer no tab.

**The faults** (with those of task 3, 5.1):

| Fault | When |
| --- | --- |
| `thrown` | A build throws. |
| `sentence` | A reason of a view has no sentence (`reasonSentence` throws) or fails `checkReason`. |
| `tabWithoutSet` | A set tab whose set is not complete by the pass's own reading: the sets table's names as ids, through the item index, against the bank; broken and marked copies out; the helm of the base's class. |
| `tabNotNamed` | A tab whose base table does not name every piece group, and the companion, by the pass's own walk over the lists. |
| `tabMissing` | A table whose set is complete and named, with the companion, a noted enhancer and the ammunition found, not worn whole by the default, with no locked slot, no risk profile and (crystal) no task headgear worn on task, and no tab offered. Void is exempt on the switches tab's base. |
| `tabWithRisk` | A tab offered to a call with a risk profile. |
| `tabNotWorn` | A set tab whose result does not wear every piece, the companion, a noted enhancer and fitting ammunition. |
| `switchesWithoutEvidence` | A switches tab where the pass's own reading of the grids finds no evidence (D23), or carries a class no evidence grid carries. |
| `switchesGrid` | A switches tab whose first inventory is not the evidence grid D24 names. |
| `switchesDropped` | A switches grid that does not hold 28 cells; or whose cells and overflow are not the added switches followed by the wiki's cells without the dropped ones; or that dropped a cell the tab does not wear; or `SWITCHES_OVERFLOW` missing or miscounted. |
| `switchWorn` | An added switch whose item is worn by the setup, and no other copy is held. |
| `switchHelm` | A switches tab whose worn helm is not of the evidence's worn class, or whose carried classes lack their helm cell. |
| `voidUnsaid` | `VOID_NOT_LISTED` missing where the pass's own reading says: a grid of the activity carries gear its tables name in all three classes, the bank a complete Void set, and no table names Void. |
| `voidSaid` | `VOID_NOT_LISTED` where that reading does not hold. |

**The report lines:**
- "sets tabs offered: n";
- "sets switches offered: n", and the activities;
- "sets most tabs on one activity: n";
- "sets stand-ins: n";
- "sets VOID_NOT_LISTED activities: n";
- one line per fault (each must be 0);
- "sets time ms: n".

The pass has its own time budget, measured in task 11 and stated in the script.

**`SETS_GOLDEN`.** Each line's items are worked out by hand from the run and written beside it (rule 26).

| Activity | Bank | Expected |
| --- | --- | --- |
| Chambers of Xeric | `sets` | No tab of `void`, no switches. `VOID_NOT_LISTED`, folded, on the Melee, Ranged and Magic setups. A tab "Ranged · Crystal armour" where the default does not wear crystal. No "Ranged · Eclipse Moon": the bank holds no atlatl darts. No tab of Inquisitor's. The stand-ins in the five example inventories where their switches are not held. |
| Theatre of Blood | late | "Void with switches" with base Melee (the Void melee helm worn). Its inventory is "Learner/Void" as the wiki wrote it: the ranger and mage helm cells found, the weapon cells found or stood in from the Range and Mage tables. Nothing added where the grid holds a weapon of each class. "Mage · Void Knight" and "Range · Void Knight" offered where their defaults do not wear Void; no "Melee · Void Knight". |
| Zulrah | late | "Void with switches" with base Magic (the Void mage helm worn). Its inventory is "Zulrah (hybrid)" with the Void ranger helm and the Toxic blowpipe found. Nothing carried for melee, nothing added. "Ranged · Void Knight" and "Melee · Void Knight" where their defaults do not wear Void. |
| Zulrah | `sets` | No "Ranged · Karil's": the note on Karil's crossbow asks for the Amulet of the Damned, which the bank lacks. |
| Barrows | late | "Void with switches" with base "Magic (High level)". Its own grid with the Elite void top, robe and gloves cells dropped (worn) and the Void ranger helm cell kept. |
| Giant Mole | late | No switches. "Ranged · Void Knight" and "Melee · Void Knight" where their defaults do not wear Void. |
| Royal Titans | late | No switches tab. "Minimal gear switching · Void Knight" where its default does not wear Void; its head slot lists the ranger and mage helms as the wiki's "+" switches. |
| Vorkath | late | "Ranged · Void Knight" offered (the tie of 2.4). `SET_OFFERED` on Ranged. |
| General Graardor | late | No crystal tab on "Ranged" or "Ranged Attacker": the default wears crystal. |
| Abyssal Sire | `void` | On each of the eight tables, in the page's inventory: Scorching bow takes the Toxic blowpipe (`listed`, a Ranged table); Blood ancient sceptre takes the Trident of the seas (`listed`, Phase 1 Magic); Burning claws takes Dragon claws (`carried` where the setup carries it, else `special`, of "Melee - No defence reduction"); Ava's assembler takes Ava's accumulator (`fill`, a Ranged table). A candidate the setup wears is not taken: on the setups that wear the Trident or the accumulator, that cell stays empty. Bracelet of slaughter has no role; the Dramen staff is found as itself. No Fire cape stands in anywhere. Each stood-in item is in the folded list. Recommended mode draws no stand-in. |

**Smoke** (`src/main/smoke.js`):
- The seeded account gets an Elite void top and robe, Void knight gloves and the three helms (`testAccount(…, { sets: true })`; the ids of the late bank).
- `seededRunProblems` gains `setTabProblems`. Zulrah's setup view in bank mode must list a tab of kind `switches`. Asked by that id, its result must have `tab.kind === 'switches'` and a first inventory labelled "Zulrah (hybrid)".
- `selfCheck` covers every tab and its extras.

---

## 6. Review Focus

The failure modes a user of this work would meet. Each is pinned to the task that must test it.

| # | Failure | Task | Test that must exist |
| --- | --- | --- | --- |
| R1 | The Sire shape again: no ranged or magic switch drawn from the bank while the page's Ranged and Magic tables pick one, on any of its eight tables, or a stand-in computed but not drawn. | 1, 2, 3 | `switches: the Sire's inventory on each of the eight tables …` (task 1); `engines: the Sire's extras on Melee - Defence reduction draw Toxic blowpipe and Trident of the seas …` (task 2); `standInNotDrawn`, `switchLeftEmpty` (task 3) |
| R2 | A stand-in of another class or from a table that does not name the item (the Recommended table's Fire cape for the Ava's assembler, the Melee table's Dragon defender for the Spectral spirit shield, the "Melee switch" table's Emberlight for Dharok's greataxe), or an item the setup wears, carries or another cell names; two cells drawing one copy. | 1, 2 | `switches: a stand-in is of the wiki item's own class`; `… only the tables that name the item are asked`; `… never worn, carried or named by another cell`; `… two ranged cells take two items`; `checkInventory` faults on doctored grids; `standInWrongRole` |
| R3 | A utility item gets a stand-in (Bracelet of slaughter, Dramen staff, Book of the Dead). | 1 | `switches: an item no table names has no role` (three cases) |
| R4 | Recommended shows a stand-in, or a stand-in hides the wiki's item from the folded list, is drawn with the wiki's icon, or loses its line in the full list. | 2, 10 | `inventory: no stand-in in Recommended`; `… the wiki's item stays in notFound`; `foundOnly: a stand-in's line is kept`; `setupDoll: a stand-in shows its own icon and the mark of a substitute` |
| R5 | A weapon stand-in that fires other ammunition, or none from the slot, says nothing; an ammunition stand-in of another kind, or a blessing. | 1, 2 | `switches: Rune crossbow for Scorching bow carries INV_SWITCH_AMMO of bolts and arrows`; `… a blowpipe for a Twisted bow says it takes no ammunition in the slot`; `… arrows and Rada's blessing never stand in for Ruby dragon bolts (e)` |
| R6 | A special-attack stand-in that cannot do the job: a claw for a poisoned dagger, a ranged weapon in a melee special cell, one from a table that does not list the item. | 1 | `switches: Dragon dagger(p++) gets no stand-in`; `… Vorkath's godsword cell takes the Melee table's list, never the carried crossbow`; `… Burning claws on the Sire's magic setup takes no staff` |
| R7 | A stand-in over the Wilderness limit. | 2, 3 | `inventory: under the rule a stand-in is cheap` (Callisto); `standInOverLimit` |
| R8 | The sets table drifts: a name without a row, a quote not on its page, a figure of an effect line in no quote, a gate set's pieces not those of its condition row. | 4, 5 | `equipmentSets: the table is sound on the fixtures`; `… each kind of problem is found on a doctored table`; `validate-curated` 0 problems |
| R9 | Moving the sets changes today's picks, or a reader of the old block gets nothing and says nothing. | 5 | the dry run's reason counts per bank, unchanged line for line; `conditions: the gate sets resolve to the same ids as before`; `dryRunRequired: the Shayzien (5) row has its five pieces` |
| R10 | Bonus pieces leave the fill pool. | 5 | `select: Karil's leathertop is still a fill at Zulrah with the mid bank` |
| R11 | A set tab without the full set (broken, marked, wrong helm), where the table does not name it, where the default wears it, in the Wilderness, or past a locked slot. | 6, 7, 11 | `setTabs: …` (one test per condition of D15); `tabWithoutSet`, `tabNotNamed`, `tabWithRisk` |
| R12 | A set tab without its companion, its noted enhancer or its ammunition; an Inquisitor's tab. | 6, 7 | `setTabs: crystal needs a listed bow`; `… no Karil's tab at Zulrah without the Amulet of the Damned`; `… no Eclipse Moon tab without atlatl darts`; `… no Inquisitor's tab` |
| R13 | A tab becomes the default or what the boss list judges by; a stored tab breaks the view; the table on screen loses `VARIANT_DEFAULT` after a stale tab fell back. | 7, 9 | `engines: a tab is never the default`; `… a stored tab no longer offered falls back`; `readiness: a stored tab leaves the gear line as before`; `buildSetup: variantReasonOf with a stale stored tab` |
| R14 | A sentence claims better or worse, gives a damage number of GearScape's, `SET_NO_COMPARE` is missing, or a note names a setup the strip cannot show. | 7, 8 | `buildSetup: every tab carries SET_NO_COMPARE`; `… no SET_OFFERED without call.tabs`; `reasons: no sentence of 5.7 says better, worse, stronger or more damage` |
| R15 | On task the Void tab drops the Slayer helmet without a word; the Salve leaves; a crystal tab forces its helm on task. | 7, 9 | `buildSetup: SET_TASK_HELM at Zulrah Ranged on a task`; `engines: Vorkath on a Blue Dragons task …` (its "Melee · Justiciar", task 9); `setTabs: no crystal tab on task where the default wears the Slayer helmet (i)` |
| R16 | "Void with switches" where the wiki does not switch (Giant Mole, CoX), with one helm, with the wrong helm worn, carrying a class the wiki does not, a switch twice, or a wiki cell the tab wears drawn as carried. | 8 | `setTabs: switches only where an evidence grid exists`; `… none without the helm of the worn class`; `… Zulrah carries ranged only`; `switches: Barrows' grid drops the Void pieces the tab wears` |
| R17 | Switches push wiki cells out of the 28 without listing them, drop one, or push out the rune pouch or a teleport. | 8, 11 | `switches: the layout gives up empty cells, then cells drawn empty, then repeated copies, then consumables`; `switchesDropped` |
| R18 | Recommended shows a tab; `chooseVariant` refuses a tab id; IPC refuses it; a tab gets its base's extras or the reverse. | 9 | `engines: no tab in Recommended, its base instead`; `… chooseVariant stores a tab id`; `… base, tab, base give their own extras`; `ipc: a tab id of 200 characters passes` |
| R19 | The panel loses the focus or the acted mark when a tab is chosen; the key misses the switch mark; the renderer writes a sentence; the row fills with tabs. | 10 | the focus and motion tests over the new samples; `setupDoll: the key names switch`; `setupPanel: tabs stand in More setups after their base`; the "sentences of the catalogue" tests |
| R20 | The dry run's checks read the code they check. | 3, 11 | `dryRunSets: the check imports nothing of setTabs.js, switches.js or select.js`; `… each fault on a doctored view` |
| R21 | A test or a script but `fetch-sets.mjs` talks to the wiki; more than 2 requests. | 4, 11 | `fetchSets: sends nothing without --yes`; `… refuses at 2`; the seeded smoke reports zero outbound requests |
| R22 | The user's CoX question goes unanswered in the app, or `VOID_NOT_LISTED` repeats itself on dozens of bosses. | 7 | `buildSetup: VOID_NOT_LISTED at CoX with the sets bank, folded`; `… not at Vorkath, whose grids do not switch three styles`; `voidSaid` |

---

## 7. Tasks

Eleven tasks, in an order where each needs only earlier ones. The cuts follow the rule of the earlier plans: one sitting, at most about eight source files, and no mix of data curation and logic. The exceptions are the fixture page cut in task 1 and the banks of task 4, which are data.

Every task ends with the same checks, not repeated below:

```
npx vitest run      → every test file passes; the count only rises (--maxWorkers=4 where the full parallel run is flaky; the report says so)
npm run smoke       → SMOKE OK
git diff --check    → clean
git status --short  → clean after the commit
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge   → OK (from task 4 also void|sets)
```

`npm run package` with the packaged `GearScape.exe --smoke` is run in tasks 2, 5, 7, 9, 10 and 11, where the bundle changes.

**The dry run at `8394fda`.** Its passes run in this order: the boss pass, the Slayer pass, the route pass (`dry-run-travel.mjs`), the Wilderness pass (`dry-run-wilderness.mjs`) and, since stage 3b part 1, the progress pass (`dry-run-progress.mjs`, five forms of the account per bank). Each pass module exports its faults, its golden table, `measure…Pass`, `…ReportLines(stats, line)`, `…Verdict(stats)` and its budgets, and `dry-run.mjs` prints its lines after those of the passes before it; the lines of this plan ("sets …") come after the "progress" lines. "OK" holds every budget: `BUDGETS_MS` (longest stretch between two yields 50 ms, cold list 2,000, warm list 50, list after a new revision 50, slowest setup 100), `SLAYER_BUDGETS_MS` (slowest view 50, slowest setup 100, a kill 50), `TRAVEL_BUDGETS_MS` (slowest view 20, the pass 30,000), `WILDERNESS_BUDGETS_MS` (slowest setup 100) and `PROGRESS_BUDGETS_MS`. The acceptance runs of the review of stage 3b part 1, on the code of `8394fda`, measured on early, mid, late and edge: slowest setup 4.7 to 6.8 ms, Slayer slowest setup 6.8 to 8.1, Wilderness slowest setup 7.2 to 18.3, longest stretch 35.0 to 35.8, the Slayer pass's slowest view 43.8 to 45.8 (one run of the late bank failed it at 64.3 ms and passed alone, 3b1 plan 10.2); `reasons INV_SWITCH` 242, 1,375, 4,687 and 24, `reasons INV_SWITCH_MISSING` 8,312, 7,182, 4,014 and 8,508, and no `SKIP_SET_NOT_USED`. The stand-ins and the tabs add walks inside `setup()`; this plan changes no budget, and a task whose walks break one stops and reports (section 1).

In the test lists, **early**, **mid**, **late**, **edge**, **void** and **sets** are the banks of `test/fixtures/setup/banks.json`, "a page" is the fixture page of that title, and "a synthetic page" is one the test builds with `parsePage` from wikitext written in the test, with item names of the fixture slices.

---

### Task 1 — The role book and the Abyssal Sire fixture

**Files**
- Create: `src/shared/setup/switches.js` (`cellRole`, `createRoleBook`, `standIn`), `test/shared/setup/switches.test.js`, `test/fixtures/setup/pages/abyssal-sire-strategies.json` (cut).
- Modify:
  - `scripts/fixtures/cut-setup-fixtures.mjs` (`GOLDEN` gains `Abyssal Sire/Strategies`; the README it writes, `readme()` of line 483, says "thirteen" where it says "twelve" today, at lines 518, 530 and 532, and so does the cutter's header comment), `scripts/fixtures/setup-extra-names.json` (the items of the regression banks and of the synthetic pages below);
  - `test/fixtures/setup/README.md` (the thirteen golden pages; cut, not edited by hand);
  - the amendment §18.1 (thirteen golden pages).
- Test: `switches.test.js`, `fixtures.test.js` (`GOLDEN` of 12, line 62), `test/shared/setup/data.js` (the Sire among `GOLDEN`); and the counts the cut moves, each worked out again by hand (rule 26): `test/main/engines.test.js` (`GOLDEN_BOSSES`, `GOLDEN_BOSS_PAGES = 11`, `BOSS_VARIANTS = 96`; the Sire's row of `boss-keys.json` names `Abyssal Sire/Strategies`), `test/shared/bosses/catalogue.test.js` (the bosses with an activity, line 186), `test/scripts/smokeProfile.test.js` (`12 + 5` gear pages, line 113).

**Interfaces**
- Consumes: `selectSlots(…, { explain: false })`, `Selection.special`; `weaponFacts`, `gearClass`, `ammoKindOf`, `ammoFits`; `isCheap`, `riskOf`; `refView`, `ownership.find`, `ownership.qty`.
- Produces: 5.1 (`switches.js`).

**Behaviour**
1. **Cut the fixture.** Add `Abyssal Sire/Strategies` to the cutter's `GOLDEN` and cut again. Add to `setup-extra-names.json` → `names`:
   - for the regression banks: Toxic blowpipe, Trident of the seas, Ancient sceptre, Dragon claws, Ava's accumulator, Rune crossbow, Abyssal whip, Dragon defender, Fire cape, Dramen staff, the page's consumables;
   - for the synthetic pages: Dragon dagger(p++), Dragon dagger, Dharok's greataxe, Emberlight, Heavy ballista, Spectral spirit shield, Elysian spirit shield, Zaryte crossbow, Armadyl crossbow, Twisted bow, Ruby dragon bolts (e), Rada's blessing 4, Dragon arrow.

   The folder stays under 3.5 MB; the README names the page and the thirteen golden pages.
2. **`cellRole`** (D1, D2): the naming cells in table order, the item's own class, the category, what it fires, the poison mark.
3. **`createRoleBook`** with `selectionOf` memoised by `callKey` (D31), `tablesOf` and **`standIn`** (D3, D4, D7, D8's ammunition rule).

**Tests to write first**
- `switches: the Sire's inventory on each of the eight tables`, with a bank invented for the test (Toxic blowpipe, Trident of the seas, Dragon claws, Ava's accumulator, Abyssal whip, Dragon defender, Fire cape, Dramen staff, food and restores). For each table, the stand of each cell is worked out by hand from the fixture and written beside the assertion (rule 26):
  - Scorching bow → Toxic blowpipe, `listed`, from a Ranged table;
  - Blood ancient sceptre → Trident of the seas, `listed`, Phase 1 Magic, except where the setup wears it;
  - Burning claws → Dragon claws, `special` or `carried`, of "Melee - No defence reduction"; on "Magic - Tumeken's Shadow" never the carried Accursed sceptre or Eldritch Nightmare staff;
  - Ava's assembler → Ava's accumulator, `fill`, from a Ranged table, except where the setup wears it; never the Fire cape, on any table (the Recommended table names a Fire cape and is classed ranged).
- `switches: … with an Ancient sceptre held too, Blood ancient sceptre takes the Ancient sceptre, kind cell`.
- `switches: … Bracelet of slaughter and Dramen staff have no role`.
- `switches: an item no table names has no role`, for Book of the Dead, Dramen staff and Bracelet of slaughter, on synthetic pages.
- `switches: a stand-in is of the wiki item's own class`: a synthetic page modelled on Cerberus (Spectral spirit shield on the Melee table's `shield1`, carried in a Ranged inventory) gives no Dragon defender, and an Elysian spirit shield where the Melee list holds one.
- `switches: only the tables that name the item are asked`: a synthetic page modelled on Tormented Demon (a whole "Melee switch" table with Emberlight; a partial "Shield down (Crush)" table naming Dharok's greataxe) gives no Emberlight for the greataxe, and no fill of another weapon category.
- `switches: a second cell of one style takes another row`: a synthetic page modelled on Phantom Muspah's "Magic & Ranged" (Twisted bow and Zaryte crossbow cells; Armadyl and Rune crossbow at `weapon4` and `weapon5`) gives the blowpipe for the Twisted bow and the Armadyl crossbow for the Zaryte crossbow.
- `switches: arrows and Rada's blessing never stand in for Ruby dragon bolts (e)`; a bolt stands in only with a crossbow worn or in the grid.
- `switches: Dragon dagger(p++) gets no stand-in`: a synthetic page modelled on Theatre of Blood's Entry Mode (its special list holds the dagger alone; another table lists Dragon claws).
- `switches: Vorkath's godsword cell takes the Melee table's list, never the carried crossbow`: the page Vorkath, the example "Ranged (blowpipe)", on the Ranged setup.
- `switches: a stand-in is never worn, carried (for a gear role) or named by another cell`; `switches: two ranged cells take two items, and a held pair counts twice`.
- `switches: a special-attack cell takes the weapon the setup carries where the naming list holds it, with the kind carried`.
- `switches: Rune crossbow for Scorching bow carries the warning facts of bolts and arrows`; `… a blowpipe for a Twisted bow takes no ammunition in the slot`.
- `switches: under a risk profile whose switch is on, a stand-in is cheap under the limit`: the page Callisto with the Wilderness fixtures.
- `switches: the role book walks each table once for one call form, and twice for two forms that differ in taskCtx`, counted with a spy over `selectSlots`.

**Acceptance.** The suite passes. The report gives the fixture folder's size and, for the Sire with the test bank, the stand of each cell on each table.

**Commit.** `feat: the role of an inventory cell from the tables that name it, and its stand-in from the bank`

**As built.** Two commits: the cut (`test: cut Abyssal Sire/Strategies …`) and the module. The cut added three item pages to the slices (Bloodbark gauntlets, Ash sanctifier, Sailors' amulet: four rows with an id), so the folder holds 3,069,872 bytes (3.07 MB). Besides the four tests this task names, the cut moved the counts of `gearCell.test.js` (61 rows, 1,747 cells, 3 text cells, 141 / 54 / 415), `page.test.js`, `wikitext.test.js`, `invTemplates.test.js` (45 inventories), `activity.test.js` and `checkParsers.test.js` (the Sire's "Arrows", a page name in the ammunition list of "Recommended", stays text; the Sire's grid is an extra, unpaired), `buildSetup.test.js`, `recommended.test.js` (537 lists), `select.test.js`, `invariants.test.js` (91 variants; the late bank's dragon weapons are kept out of the fills of the Sire's "Recommended" and Phase 1 "Melee"; the Sire's tables list the Black mask (i), so the edge table's claim is narrowed), `test/shared/slayer/catalogue.test.js` (fourteen bosses with a setup), `validateSlayer.test.js` (Abyssal Demons is T2 with the Sire), `dryRunReport.test.js`, `test/main/wiki/index.test.js` and `itemIndex.test.js` (2,929 rows, 2,865 with an id). 5.1 says what the module adds to the contract.

---

### Task 2 — Stand-ins in the inventories

**Files**
- Modify:
  - `src/shared/setup/inventory.js` (the equipment branch, `taken`, the order of judging, `notFound`, `inGrid`, the Cell's `standIn`, `checkInventory`);
  - `src/shared/setup/buildSetup.js` (the book into the inventories and `otherInventories`), `src/shared/setup/reasons.js` (`INV_SWITCH_ROLE`, `INV_SWITCH_AMMO`);
  - `src/main/engines.js` (`otherInventories` with `worn` and `carried`; the extras keyed by the variant on screen in bank mode);
  - `src/renderer/components/foundOnly.js` (a stand-in's line is kept);
  - the amendment §10.2, §10.3, §10.6, §16.5, §18.3, §9.12.
- Test: `test/shared/setup/inventory.test.js`, `buildSetup.test.js`, `invariants.test.js`, `reasons.test.js`, `switches.test.js`, `test/main/engines.test.js`, `test/renderer/components/foundOnly.test.js`.

**Interfaces**
- Consumes: task 1.
- Produces: 5.1 (`annotateInventory`, `buildSetup`, `checkInventory`, the extras key), the task 2 rows of 5.7.

**Behaviour**
1. **`annotateInventory`** as 5.1: rule 3 of the equipment branch, weapon roles judged first, `taken`, `notFound`, `inGrid`, the Cell's `standIn`. Today's special-list stand-in (`onSpecialList`) goes; it is the role `special` (D9).
2. **`buildSetup` and `otherInventories`** build the book from the selection (5.1). The engines pass `worn` and `carried`, and key the extras by the variant in bank mode.
3. **`checkInventory`** gains the stand-in rules of 5.1, and its `notFound` rule (line 1085 today) reads a stood-in cell as not found.
4. **`foundOnly`** keeps a stand-in's line (5.1).
5. **The sentences** `INV_SWITCH_ROLE` and `INV_SWITCH_AMMO` (5.7), with their rows in `reasons.test.js` and §9.12.
6. **The documents.**
   - §10.2 and §10.3: a gear-switch cell not found gets a stand-in by D1 to D9; today's special-list rule is replaced (D4).
   - §10.6 and §18.3: a stood-in group stays in `notFound`, and the full list keeps the stand-in's line.
   - §16.5: inventories of no variant take stand-ins from the setup on screen.

**Tests to write first**
- `inventory: the Sire's inventory on each of the eight tables is drawn with the stands of task 1`, checked as it is drawn in bank mode: `substitute` with the stand-ins' icons and `INV_SWITCH_ROLE` of the kinds of task 1; the variant labels worked out from the fixture; Scorching bow and Blood ancient sceptre in `notFound`.
- `engines: the Sire's extras on Melee - Defence reduction draw Toxic blowpipe and Trident of the seas`: through `engines.setup` on the fixture with the test bank, `foundOnly(view.extras[0])` holds both with `held` 1; its folded count includes Scorching bow and Blood ancient sceptre; Recommended on the same page draws the Scorching bow with its cross and no stand-in.
- `engines: the extras of two variants of one page differ where their worn items differ`.
- `inventory: no stand-in in Recommended`; `inventory: a found switch stays INV_SWITCH`; `inventory: a cell of a found other version is no stand-in`.
- `inventory: an ammunition cell reads the weapon a stand-in put in the grid` (the synthetic Muspah page).
- `inventory: under the rule a stand-in is cheap` (Callisto, with a bank whose only candidate is over the limit: the cell stays empty).
- `foundOnly: a stand-in's line is kept, named by its chosen item`.
- `invariants: checkInventory fails a stand-in that is worn, one named by another cell, one of another class, one whose ownedId is not held, one of Recommended, and a cell left missing where a stand-in exists; it passes a stood-in group in notFound`.
- `reasons: INV_SWITCH_ROLE and INV_SWITCH_AMMO read as written`, every form.

**Acceptance**

```
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge   → OK
```

The report says, per bank, how many cells were stood in by kind, and how today's special-list substitutes changed in number (D4 replaces the rule; the counts of `INV_SWITCH` substitutes may fall), with one example of each change.

**Commit.** `feat: fill a gear switch the bank lacks with a stand-in the page's tables name for it`

**As built.** The contract additions are in 5.1 ("As built (task 2)"): a worn stack is taken whole (`takenOf`'s `stacks`, `wornStack`), `itemClass` and `STAND_IN_KINDS`, `wornIds` and `checkOtherInventories`. Measured over the boss pass of the dry run in bank mode, every variant with its own inventories and the extras below it, each view counted (a throwaway script in the session scratch folder against the code before and after):
- **early**: 1,061 stand-ins (fill 989, special 34, carried 32, listed 6), 47 with `INV_SWITCH_AMMO`; e.g. Barrows "Magic (Low level)", Magic shortbow (i) → Magic shortbow (`fill`).
- **mid**: 1,364 (listed 858, fill 239, row 109, cell 89, special 36, carried 33), 122 with the warning; e.g. Vorkath "Ranged", Diamond dragon bolts (e) → Diamond bolts (e) (`row`).
- **late**: 1,251 (listed 613, cell 206, special 191, row 155, carried 80, fill 6), 100 with the warning; e.g. Scurrius "Melee (high level)", Bone mace → Abyssal whip (`cell`).
- **edge**: 55 (all listed); e.g. Chambers of Xeric "Ranged", Dual macuahuitl → Abyssal whip.
- **Today's special-list substitutes** (36, 51, 90, 0): kept as the weapon carried 15, 4, 17; another item 4, 16, 63 (late: 35 carried, 15 special, 9 listed, 2 row, 2 cell; e.g. Nex "Hybrid", Zaryte crossbow: Voidwaker → Dragon hunter crossbow; Corporeal Beast "Quick-Pool", Elder maul: Voidwaker → Dragon warhammer); left empty 17, 31, 10 (e.g. Tombs of Amascut "Melee", Bone dagger: the Dragon dagger is packed by the grid itself, so taken; Mad angel "Melee (Low level)", Dragon mace: a gear role, whose carried Bandos godsword is taken).
- **The dry run's reason counts** (its own tally, the first variant's extras per mode): `INV_SWITCH` 151, 1,253, 4,440, 24 (242, 1,375, 4,687, 24 before), `INV_SWITCH_MISSING` 7,406, 6,106, 3,000, 8,478 (8,312, 7,182, 4,014, 8,508), `INV_SWITCH_ROLE` 978, 1,178, 1,204, 30, `INV_SWITCH_AMMO` 24, 44, 52, 0. Slowest setup 6.1 to 7.5 ms, the Slayer pass's slowest setup 8.3 to 21.2 and slowest view 43.9 to 49.1 (early again: 46.6 and 45.1), Wilderness slowest setup 9.5 to 17.0, longest stretch 35.5 to 37.9: every budget holds.

---

### Task 3 — The dry run's switch check

**Files**
- Create: `scripts/dry-run-sets.mjs` (`switchCheck` and its own reading), `test/scripts/dryRunSets.test.js`.
- Modify: `scripts/dry-run.mjs` (runs the check, report lines, verdict), `scripts/dry-run-wilderness.mjs` (`standInOverLimit`), the Wilderness spec §5.6 (a stand-in under the rule is cheap).
- Test: `dryRunSets.test.js`, `test/scripts/dryRunReport.test.js`, the Wilderness pass's tests.

**Interfaces**
- Consumes: the views of tasks 1 and 2.
- Produces: 5.1 (the dry run).

**Behaviour**
1. **`switchCheck`** with its own reading and its five faults (5.1). It imports nothing of `switches.js`, `setTabs.js` or `select.js`.
2. **`dry-run.mjs`** runs it over every bank-mode view of the boss pass and the Slayer pass, and over every page of the gear-tables dataset as an activity of its own (5.8 (a); the tabs come in task 11). The report lines of 5.1.
3. **The Wilderness pass** counts a stand-in by its `chosen`, as it counts a consumable substitute (its check does so already for every `substitute` with `held` above 0, `dry-run-wilderness.mjs` line 631), and faults `standInOverLimit`.

**Tests to write first**
- `dryRunSets: switchCheck finds a cell left empty on a doctored view, and not one whose pick is worn, carried, or already another cell's stand-in` (the Muspah case: the Twisted bow cell took the blowpipe, and the Zaryte crossbow cell is rightly empty in a bank without another crossbow).
- `dryRunSets: specialLeftEmpty, standInNotDrawn, standInWrongRole and standInInRecommended, each on a doctored view, and none on a sound one`.
- `dryRunSets: the check imports nothing of setTabs.js, switches.js or select.js`.
- `dryRunWilderness: standInOverLimit on a doctored view`.

**Acceptance**

```
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge   → OK, every switch fault 0
```

The report says, per bank:
- how many cells were stood in, by kind;
- how many have no role, and how many of those are weapon-slot;
- the time the pass took.

It gives one example per kind (page, inventory, wiki item, stand-in). Seen to fail once, then put back: with task 2's rule 3 taken out, the late bank prints `switchLeftEmpty` above 0.

**Commit.** `test: hold every stand-in and every switch cell left empty to a reading of the dry run's own over every saved page`

**As built.** 5.1 ("As built (task 3)") says what the check and its pass add to the contract. Measured over the switch pass, every view counted (7,453 views a bank, 155 pages), every switch fault 0 on each bank, `wilderness stand-ins over the limit` 0:

| Bank | Stood in | cell | listed | row | fill | special | carried | No role | of the weapon slot | The pass |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| early | 4,761 | 0 | 125 | 1 | 4,059 | 325 | 251 | 4,120 | 1,056 | 7.8 s |
| mid | 4,764 | 319 | 2,367 | 551 | 930 | 336 | 261 | 3,693 | 1,006 | 7.4 s |
| late | 4,274 | 483 | 1,976 | 656 | 62 | 706 | 391 | 3,372 | 1,001 | 7.4 s |
| edge | 156 | 0 | 151 | 0 | 5 | 0 | 0 | 4,179 | 1,058 | 6.9 s |

One example per kind (the boss pass, page and setup, inventory: wiki item → stand-in, of the table):
- `cell`: Scurrius "Melee (high level)", its inventory: Bone mace → Abyssal whip, of "Melee (mid level)" (late).
- `listed`: Barrows "Magic (Low level)", its inventory: Magic shortbow (i) → Toxic blowpipe, of "Ranged (Ahrim)" (late).
- `row`: Mad Angel "Melee (Low level)", its inventory: Dragon defender → Avernic defender, of "Melee" (late).
- `fill`: Barrows "Magic (Low level)", its inventory: Magic shortbow (i) → Magic shortbow, of "Ranged (Ahrim)" (early).
- `special`: Mad Angel "Melee (1 Defence Pure)", its inventory: Crimson kisten → Voidwaker, of "Melee" (late).
- `carried`: Amoxliatl "Melee", "Inventory": Burning claws → Dragon claws, of "Melee" (late).

Seen to fail once, then put back: with rule 3 of `annotateInventory` taken out, the late bank printed `switchLeftEmpty` 3,182 and `specialLeftEmpty` 1,109 (the first: Barrows "Magic (Low level)", Magic shortbow (i) left empty while the Toxic blowpipe of "Ranged (Ahrim)" is held and free), beside the self check's own faults.

---

### Task 4 — The saved set pages, the sets table and two banks

**Files**
- Create: `src/shared/data/equipment-sets.json`, `scripts/data/fetch-sets.mjs`, `test/fixtures/setup/set-pages.json` (cut), `test/shared/data/equipmentSets.test.js`, `test/scripts/fetchSets.test.js`.
- Modify:
  - `src/shared/data/validate.js` (`validateEquipmentSets`), `src/shared/data/index.js`;
  - `scripts/data/saved.mjs`, `scripts/data/validate-curated.mjs`;
  - `scripts/fixtures/cut-setup-fixtures.mjs` (the set pages; `extraBanks`), `scripts/fixtures/setup-extra-names.json` (every piece, companion and enhancer name of the table in `equipment`; the two banks);
  - `scripts/smoke-profile.mjs` (`LEVELS` of `void` and `sets`), `scripts/dry-run.mjs` (`BANKS`, `--bank void|sets`);
  - `test/fixtures/setup/banks.json` and `README.md` (cut).
- Test: `fixtures.test.js`, `smokeProfile.test.js`.

**Interfaces**
- Consumes: `isSource`, `wornProblem`, `strayAlias`, `quoteKey`, `plainText`; the saved pages of 2.1; the scout's answer of 2.3.
- Produces: 5.2.

**Behaviour**
1. **`fetch-sets.mjs`** (2.3, rule 3).
   - `--import <answer> --log <log line file>` writes R1 into `SAVED\sets\data\pages_0.json` and its line into `requests.json`, checking that the answer holds the fifteen titles with the revisions of 2.3.
   - Without `--import`, it prints R2 and, with `--yes`, sends it, unless the log holds 2 wiki requests.
2. **`saved.mjs`**: the folder `set-alternative` and `loadSaved().setPages`, a Map of title → `{ title, revid, timestamp, content }` of the fifteen pages and the three of `wilderness/wiki` (header line stripped).
3. **The table** (5.2), written from the pages: every name checked against the saved `equipment.json`, every quote copied from a page, every figure of an effect line in a quote. The Amulet of the Damned page gives the six `enhancedEffect` lines.
4. **`validateEquipmentSets`** (5.2). `validate-curated.mjs` holds the table to `setPages` and to `item-conditions.json` (0 problems).
5. **The fixtures.**
   - The cutter writes `set-pages.json` (the pages the table quotes, whole) and the equipment and item rows of every piece, companion and enhancer.
   - It writes the banks of `extraBanks` into `banks.json` after the four of today: the three of the saved file (`review-opus2-b41c/data/fixture-banks.json`: early, mid, late) and the cutter's own `edge` (`EDGE_BANK`). The extra file's `bankItems`, which appends items to one of those banks (the Fighter torso (or) of `edge`), stays as it is.
   - It refuses a bank item whose id the slices lack.
6. **The banks** `void` and `sets` (5.2). `LEVELS` gains the two. The dry run takes `--bank void|sets` and runs every pass with them; the golden lines of the earlier passes stay those of their banks. Since stage 3b part 1 the passes include the progress pass, whose forms `full` and `tiersOnly` read the bank's sections of `test/fixtures/progress/sections.json`, which holds early, mid, late and edge alone: section 12, problem P1.

**Tests to write first**
- `equipmentSets: the table passes against the fixture slices and set pages`.
- `equipmentSets: a name without a row, a piece in the wrong slot, a byClass off a head, a companion that is no weapon, an enhancer off its slot, an enhancedEffect without an enhancer, a figure in no quote, a quote not on its page, validated without the quotes, a gate set whose pieces differ from its condition row, a row asking for a bonus set — each is a problem` (one doctored table each).
- `equipmentSets: every piece name resolves to ids in the slices, and the void body group holds the seven copies of each top`. The counts are worked out from `ids.txt` beside the assertion.
- `equipmentSets: no set of Inquisitor's, Virtus, Bloodbark, Torva, Oathplate or Sunfire fanatic`.
- `fetchSets: sends nothing without --yes`; `… imports the scout's answer and logs it as by scout`; `… refuses a third request`; `… refuses an answer that lacks a title`.
- `fixtures: banks.json holds early, mid, late, edge, void and sets, and every item of a bank has a row`; `fixtures: the folder stays under 3.5 MB`.
- `smokeProfile: testAccount builds the banks void and sets`.

**Acceptance**

```
node scripts/data/fetch-sets.mjs --saved E:\Koding\gearscape-saved-2a --import <scratch>\set-alternative\data\setpages_0.json --log <scratch>\set-alternative\requests.log
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank void|sets   → OK
```

The report gives the number of wiki requests in the log (1 or 2) and the folder size.

**Commit.** `data: add equipment-sets.json, the sets with their pieces, companions, enhancers and wiki effects held to saved pages, and two synthetic banks with sets`

**As built.** P1 and P2 settled as section 12.3 records. R1 was imported, not sent: the log `SAVED\set-alternative\data\requests.json` holds 1 wiki request (`by: scout`). `validate-curated.mjs` finds 0 problems, every set `validated`, and every quote stands on its saved page. The validator's checks beyond 5.2 and the two fixes of the banks are in 5.2 ("As built (task 4)").

The fixtures:
- `set-pages.json`: the 12 pages the table quotes, 0.13 MB.
- Of the 65 names of the table (pieces, companions, enhancers), only Tzhaar-ket-em was new to the slices. It adds one item row, one equipment row, one mapping row and one price: 2,930 item rows, 2,866 with an id and a value; 1,725 equipment rows; 1,287 prices. `fixtures.test.js`, `itemIndex.test.js` and `test/main/wiki/index.test.js` re-pinned their counts.
- `banks.json`: 36 items in `void`, 34 in `sets`.
- The folder `test/fixtures/setup` holds 3.20 MB (3.07 MB before).

The cutter imports `setQuotePages` of `validate-curated.mjs`, the one reading of where a quoted page lies. Beyond the list of the task:
- `scripts/fixtures/cut-progress-fixtures.mjs` and `test/fixtures/progress/sections.json`, `README.md` (P1);
- `test/shared/progress/data.js`, `fixtures.test.js`;
- `curated.test.js` (the table among `tables` and `readTables()`, and the line "equipment sets: the pages are not saved");
- `dryRunReport.test.js` (`--bank void|sets`);
- `test/shared/setup/data.js` (`rawSetPages()`, `setPages()`, `equipmentSets` among `tables()`).

The dry run with `void` first failed the Wilderness pass with 8 faults `weaponOverLimit`. Both were misreadings of the check, not of the app, and are fixed in `scripts/dry-run-wilderness.mjs`, each with a test that fails on the check of before:
- Kree'arra on an Aviansie task, at 0 kept and every limit: the app wears the Trident of the Seas (full) as the fill of least loss, and the check named Ahrim's staff as cheaper "for the same fighting". The check's `fightOf()` read every staff with a magic attack as magic. §8.5 makes a staff magic only where its magic attack is at least a quarter of its best melee bonus, so Ahrim's staff (15 against crush 65) is melee, as are the Staff of the Dead and the flails. `fightOf()` now reads §8.5 and is exported.
- Vorkath on a Zombies task: "Ranged (crossbow)" asks for a crossbow and the bank holds none, so the app walks the lists without the label and wears the listed Toxic blowpipe (role `cheapest`). The branch "no weapon of the lists found" filtered the listed weapons by the label even where no weapon the label asks for is found, which its first branch does not. It now counts every listed weapon found there.

Every dry run (early, mid, late, edge, void, sets) prints OK. The slowest Slayer view is 44.2 to 45.5 ms, with each run alone; run two at a time it exceeded the budget of 50.

---

### Task 5 — One source for sets

**Files**
- Modify:
  - `src/shared/data/item-conditions.json` (the `sets` block goes);
  - `src/shared/data/validate.js` (`validateItemConditions` and `conditionProblems` take the gate set ids from the sets table; `SET_IDS` and the moved set checks go);
  - `src/shared/setup/conditions.js`, `src/shared/setup/select.js` (mode `free`), `src/main/engines.js` (one argument);
  - `scripts/dry-run.mjs` (lines 327 and 376), `scripts/dry-run-required.mjs` (lines 73 and 204), `scripts/data/validate-slayer.mjs` (lines 216, 384, 436, 444), `scripts/data/validate-curated.mjs`;
  - the amendment §7.2.
- Test: `test/shared/setup/data.js`, `conditions.test.js`, `select.test.js`, `activity.test.js`, `recommended.test.js`, `test/renderer/views/samples.js`, `test/shared/data/curated.test.js`, `test/shared/data/slayerTables.test.js`, `test/scripts/dryRunReport.test.js`, `test/scripts/validateSlayer.test.js`.

**Interfaces**
- Consumes: 5.2.
- Produces: 5.3.

**Behaviour**
1. `buildConditionIndex(itemConditions, index, equipmentSets)` (5.3). `sets` holds the gate sets in today's shape. `allSets` and `setsOf()` are new.
2. Every caller passes the table. Every reader of the old block (5.3) reads the sets table's gate sets; the report lists each hit of the grep and what became of it.
3. `select.js`: `statuses` for `allSets`, the mode `free`, `decideSets` over the gate sets.
4. §7.2: the sets live in `equipment-sets.json`, gate and bonus (D11 to D13).

**Tests to write first**
- `conditions: the gate sets resolve to the same ids, labels and withWeapon as before`. The lists of today are pinned from the old table at the start of the task.
- `conditions: allSets holds the fourteen; setOf answers for gate pieces alone; setsOf names Karil's coif's set`.
- `select: Karil's leathertop is still a fill at Zulrah with the mid bank`; `select: every pick of the thirteen golden pages and four banks is as before` (a snapshot taken at the start of the task).
- `validate: item-conditions without its sets block is sound; a setComplete of a bonus set, or of no set, is a problem`.
- `dryRunRequired: the Shayzien (5) row of the Lizardman shamans has its five pieces from the sets table`.
- `validateSlayer: the set ids and slots of the required items come from the sets table`.

**Acceptance**

```
node scripts/dry-run.mjs … --bank early|mid|late|edge   → OK, every "reasons <CODE>: n" line as before the task
node scripts/data/validate-curated.mjs --saved E:\Koding\gearscape-saved-2a   → 0 problems
node scripts/data/validate-slayer.mjs --saved E:\Koding\gearscape-saved-2a   → as before the task
```

The report says which lines were compared.

**Commit.** `refactor: read every set from equipment-sets.json, with the bonus sets beside the four the selection gates`

**As built.** The contract fixes are in 5.3 ("As built (task 5)"): a fourth argument `groups`, how `setStatus` names a missing group, and the `setsOf()` match of `failing()`. The checks compared each output with the same output at `18cba0a`, taken before the change:
- The dry runs with the banks early, mid, late, edge, void and sets: every line of each run but the timings (the lines with "ms") and node's warning line, so every "reasons <CODE>: n" line, the golden lines, the verdicts and the fault counts of every pass. All are the same. Two runs first failed the Slayer budget alone, each because a script ran beside it: the baseline of early (54.2 ms) and the run of sets after the change (51.3 ms). Run alone, they passed (45.6 and 44.9 ms), with the same lines. The slowest Slayer view ranges from 44.1 to 47.2 ms after the change, against 43.5 to 46.0 before. The ten statuses of the bonus sets cost about 9 µs per walk.
- `validate-slayer.mjs` and `validate-curated.mjs`: the whole output is the same, with 0 problems each.
- The picks of `golden-picks.json`: unchanged (`select.test.js`).

`npx vitest run` (full parallel): 167 files, 6,303 tests. `npm run smoke` and the packaged `GearScape.exe --smoke` print SMOKE OK.

---

### Task 6 — The forced walk

The project lead has put Q1 and the rule of D23 to the user before this task (Order).

**Files**
- Modify: `src/shared/setup/conditions.js` (`namesSet`, `enhancerNoted`), `src/shared/setup/select.js` (`force`, the companion, the enhancer, `forcedPiece` with the fallback, the ammunition with the forced weapon; `listsHold` → an import of `namesSet`), `src/shared/setup/reasons.js` (`SET_COMPANION`, `SET_PIECE_FOR`), the amendment §8.3 step 2, §9.12.
- Test: `conditions.test.js`, `select.test.js`, `reasons.test.js`.

**Interfaces**
- Consumes: 5.3.
- Produces: `namesSet`, `enhancerNoted` and `selectSlots(…, { force })` of 5.4; `SET_COMPANION` and `SET_PIECE_FOR` of 5.7.

**Behaviour**
1. **`namesSet`** (D16) and **`enhancerNoted`** (D14) in `conditions.js`; the walk imports `namesSet` in place of `listsHold`, and every pick of today stays (the snapshot of task 5).
2. **`selectSlots(…, { force })`** (5.4, D17). `decideSets({ forced })` keeps the forced set on and decides the others on the free slots.

**Tests to write first**
- `conditions: namesSet reads every piece group in any row, part or tier, the helm of the class, and no special list`.
- `conditions: enhancerNoted holds for Zulrah Ranged's Karil's crossbow, and not for a table without the note`.
- `select: the forced walk wears every piece, the companion with SET_COMPANION, and the other slots by the normal walk`.
- `select: a plain Void knight top is worn where Zulrah lists only the Elite one, with SET_PIECE_FOR`; `select: Elite before plain where the table lists both in one tier`.
- `select: the forced Karil's walk at Zulrah Ranged wears the Amulet of the Damned with SET_COMPANION noted, and bolt racks`.
- `select: a force with a risk profile throws`.
- `select: every pick of the thirteen golden pages and four banks is as before` (the snapshot of task 5, without `force`).
- `reasons: SET_COMPANION and SET_PIECE_FOR read as written`.

**Acceptance.** The suite passes; the dry run's reason counts are those of task 5, line for line.

**Commit.** `feat: walk a table with one set forced on, its companion, enhancer and ammunition in hand`

**As built.** The contract additions are in 5.4 ("As built (task 6)"): the export `enhancerNoteOf`, `force` with `pieceFallback: false`, `selection.forced` and `selection.enhancer` on a forced walk alone, the enhancer worn only from its slot's list, the sets table's order within a tier for the forced set alone, and no validity returned (task 7 reads it from the selection). Q1's answer was not recorded in 10.1 when the task was built; nothing of this task depends on it. The checks compared each output with the same output at `5c4a358`, taken from an archive of that commit:
- The dry runs with the banks early, mid, late, edge, void and sets: every line of each run but the timings (the lines with "ms"), node's warning lines and the verdict lines a timing decides, so every "reasons <CODE>: n" line, the golden lines and the fault counts of every pass. All are the same. All six runs on the task's tree print OK. Two runs at `5c4a358` failed the Slayer budget alone (early 50.1 ms, void 50.9 ms); the slowest Slayer view after the change ranges from 44.2 to 47.6 ms.
- The picks of `golden-picks.json`: unchanged (`select.test.js`).

`npx vitest run --maxWorkers=4`: 167 files, 6,316 tests. Under full parallel load the suite passed once and twice timed out in one test it does not touch (`dryRunReport.test.js`, "prints the size of travel-pages once its pages are seeded", 5,000 ms); that file passes alone. `npm run smoke` and the packaged `GearScape.exe --smoke` print SMOKE OK.

---

### Task 7 — Set tabs: the offer rule, the notes and the strip order

**Files**
- Create: `src/shared/setup/setTabs.js` (`tabId`, `parseTabId`, `setTabsOf` for kind `set`, `switchEvidence`, `voidListedNowhere`), `src/shared/setup/strip.js`, `test/shared/setup/setTabs.test.js`, `test/shared/setup/strip.test.js`.
- Modify:
  - `src/shared/setup/buildSetup.js` (a tab, the notes, rules 20, 21, 23, 24), `src/shared/setup/coverage.js` (the guard), `src/shared/setup/reasons.js`;
  - `src/renderer/components/setupPanel.js` (imports `stripOrder` and `inMore` from `strip.js`; behaviour unchanged);
  - the amendment §8.2, §9.12, §18.3, §22 (new);
  - the Wilderness spec §5.6 step 1 and §11 ruling 6.
- Test: `buildSetup.test.js`, `invariants.test.js`, `reasons.test.js`, `coverage.test.js`, `setupPanel.test.js` (unchanged behaviour; it imports `stripOrder` from `setupPanel.js` today, 5.4).

**Interfaces**
- Consumes: task 6; `requiredFor`; `setStatus`; `orderVariants`; the role book of task 1.
- Produces: the set tabs and `strip.js` of 5.4, and the task 7 rows of 5.7.

**Behaviour**
1. **`setTabs.js`**: `tabId`, `parseTabId`, `setTabsOf` for kind `set` (D15 to D18, D22, D27's crystal rule), `switchEvidence` (D23, read by task 8 and by `voidListedNowhere`), `voidListedNowhere` (D21). `setTabsOf` reads the default walks through `book.selectionOf` and runs the forced walk only for a tab it offers.
2. **`strip.js`** (5.4): today's groups, moved; tabs right after their base. The panel imports it.
3. **`buildSetup` with `call.tab`** (5.4). Its notes are 5.7's of task 7. A base table's setup carries `SET_OFFERED` and `VOID_NOT_LISTED` only where `call.tabs` is given. `SKIP_SET_NOT_USED` gets its new wording and `tab`.
4. **`SET_TASK_HELM`** where the call is on task and the base's default walk wears task headgear (D27).
5. **`checkSetup`** rules 20, 21, 23 and 24 (5.4).
6. **The documents.**
   - §22 "Sets and switches (ruling of 2026-10-15)": D11 to D22, D27 and D32 as built.
   - §8.2: tabs are never the default.
   - The Wilderness spec: no tab there (D19).

**Tests to write first**
- `setTabs: Vorkath Ranged with the late bank offers "Ranged · Void Knight" after the tie, and the default still wears Masori`.
- `setTabs: none for a set with a broken piece, a marked piece, or only the helm of another class`.
- `setTabs: none where the table names no robe` (a synthetic page); `… none where the default wears the set` (K'ril "Ranged" with the late bank and crystal; the trial worked out by hand beside the assertion, and if the default does not wear it, another fixture page of 2.4's list that names crystal whole); `… none with a risk profile, on or off`; `… none past a slot a row of required items locks`; `… none in Recommended or for an unknown bank`.
- `setTabs: crystal needs a listed bow`, with the bank holding crystal and a Twisted bow only.
- `setTabs: no Karil's tab at Zulrah without the Amulet of the Damned` (the sets bank), and one with it (the sets bank with the amulet added in the test).
- `setTabs: no Eclipse Moon tab at CoX Ranged without atlatl darts` (the sets bank).
- `setTabs: no Inquisitor's tab` (Slayer task/Trolls with the void bank).
- `setTabs: a magic table that names Justiciar offers no Justiciar tab` (a synthetic page).
- `setTabs: no crystal tab on task where the default wears the Slayer helmet (i)` (Zulrah Ranged on a synthetic task with the late bank).
- `setTabs: ids round-trip, and a wiki variant id parses as none`.
- `setTabs: switchEvidence of Zulrah is "Zulrah (hybrid)", worn magic, carried ranged; of Vorkath none`.
- `strip: a tab stands right after its base in every group, and inMore holds for every tab`; `strip: without tabs the order is today's`.
- `buildSetup: every tab carries SET_NO_COMPARE and SET_EFFECT with its page`; `… the base carries one SET_OFFERED naming its tabs, and none without call.tabs`.
- `buildSetup: SET_TASK_HELM at Zulrah Ranged on a task with the void bank`, with `ON_TASK` of the test file (the Salve case is the engines test of task 9, at Vorkath).
- `buildSetup: VOID_NOT_LISTED at CoX with the sets bank, folded`; `… not at Vorkath, whose grids do not switch three styles`; `… not at Zulrah, whose tables name Void`.
- `invariants: rules 20, 21, 23 and 24 fail on doctored results`.
- `reasons: the forms of task 7 read as written`; `reasons: no sentence of 5.7 says better, worse, stronger or more damage`.
- `coverage: orderVariants leaves a tab summary out`.

**Acceptance**

```
node scripts/dry-run.mjs … --bank late|void|sets   → OK
```

The report gives, per bank:
- the number of set tabs offered, by set;
- the most on one activity;
- the activities where `VOID_NOT_LISTED` would stand (the eight of 2.4 at most);
- three examples (activity, base, set, filled/listed of base and tab).

**Commit.** `feat: offer a table with a complete set it names as a setup of its own, and say that GearScape cannot compare the set's bonus`

**As built.** The contract changes are in 5.4 ("As built (task 7)"): `setTabsOf(…, { mode })`, `switchEvidence(activity, conditionIndex)`, the export `setWornGaps`, `TAB_KINDS` and `isTab` in `strip.js`, `result.tab` on a tab's result alone, `VOID_NOT_LISTED` on every bank-mode setup with `call.tabs` (tabs and examples among them) and the loadout condition of `voidListedNowhere()`, the weapon row as a lock, the enhanced effect line in the place of the plain one. The catalogue count is 230 (220 + 2 + 2 + 6). Fixture facts the tests rest on:
- "None where the default wears the set": with the late bank no fixture default wears crystal (Masori or the Twisted bow wins every table that names it), so the test holds K'ril's Ranged with the crystal and the Bow of Faerdhinen alone, the trial worked out beside it; Callisto's Ranged default wears crystal with the late bank, so its risk-profile test adds a Webweaver bow to the bank to have a tab without a profile.
- A synthetic table needs six worn slots with body and legs, or it is a part of a setup and offers nothing (D15 (b)).

The report on the saved data (the 155 pages of the gear-tables dataset, each as an activity of its own, as `measureSwitchPass` builds them, every table built with `call.tabs` and every tab, all held to `checkSetup`: 0 lines, 0 builds that threw):

| Bank | Set tabs offered | By set | Most on one activity | `VOID_NOT_LISTED` |
| --- | --- | --- | --- | --- |
| late | 78 | void 47, crystal 31 | 4 (Zulrah) | the eight of 2.4 |
| void | 34 | void 31, ahrim 3 | 4 (Theatre of Blood) | the eight of 2.4 |
| sets | 54 | void 29, crystal 25 | 4 (Theatre of Blood) | the eight of 2.4 |
| early, mid, edge | 0 | | 0 | none |

The eight: Dagannoth Kings, Abyssal Sire, Chambers of Xeric (three pages), Tombs of Amascut, Phantom Muspah, Fortis Colosseum. Examples (activity, base, set, filled/listed of base and tab): Chambers of Xeric, Ranged, crystal, late: 10/10 and 9/10; Vorkath, Ranged, Void, late: 11/11 and 11/11; Mithril dragon, Magic, Ahrim's, void: 5/11 and 5/11. No Karil's tab with the sets bank (no Amulet of the Damned), no Eclipse Moon tab (no atlatl darts), no Justiciar tab with the void bank (Vorkath's Melee default, for one, wears the void bank's Justiciar whole, ranked as items).

The dry runs with the banks early, mid, late, edge, void and sets print OK; with late and sets every line but the timings is the same as at `4cd348d` (the engines pass no `call.tabs` before task 9). In the first round of six runs back to back, void and early failed the Slayer budget alone (51.5 ms each); run again alone they print 45.4 and 45.7 ms and OK. `npx vitest run --maxWorkers=4`: 169 files, 6,357 tests; under full parallel load one test it does not touch timed out (`dryRunReport.test.js`, "prints the size of travel-pages …"), as in task 6. `npm run smoke` and the packaged `GearScape.exe --smoke` print SMOKE OK.

---

### Task 8 — Void with switches

**Files**
- Modify:
  - `src/shared/setup/setTabs.js` (`switchesPlanOf`, the kind `switches`);
  - `src/shared/setup/switches.js` (`voidSwitches`, `layoutSwitches`);
  - `src/shared/setup/inventory.js` (the status `switch`, the dropped cells, the layout, `checkInventory`);
  - `src/shared/setup/buildSetup.js` (the switches tab, its notes, rule 22, `SWITCHES_OFFERED`), `src/shared/setup/reasons.js`;
  - the amendment §9.12, §16.5, §18.3, §22.
- Test: `setTabs.test.js`, `switches.test.js`, `inventory.test.js`, `buildSetup.test.js`, `invariants.test.js`, `reasons.test.js`.

**Interfaces**
- Consumes: the role book (task 1), the forced walk (task 6), `switchEvidence` (task 7).
- Produces: the switches of 5.4, and the task 8 rows of 5.7.

**Behaviour**
1. **`switchesPlanOf`** (D23, D24). `setTabsOf` offers the tab, and no Void tab on its base (D15 (h)).
2. **`voidSwitches`** (D25), through `book.selectionOf()`.
3. **The grid**: the plan's grid annotated with the tab's book, the switch cells, the dropped cells and `layoutSwitches` (D26).
4. **The sentences** of task 8 (5.7).
5. **`checkSetup`** rule 22. `checkInventory` for switch cells: held, counted, not drawn twice.
6. **Count again on the saved data** the activities that offer the switches, and with which carried classes. Write the list into §22, beside 2.4's (Barrows, Zulrah, Theatre of Blood, Theatre of Blood/Entry Mode).

**Tests to write first**
- `setTabs: switches only where an evidence grid exists`: none at CoX (the sets bank), none at Vorkath (one Void class), none on a synthetic page modelled on Giant Mole (two Void tables of two classes, no grid carrying a helm).
- `setTabs: Zulrah with the late bank offers Void with switches, base Magic, carrying ranged only`; `… the base follows orderVariants, not the stored choice`.
- `setTabs: none without the helm of the worn class` (Zulrah with the void bank: no mage helm); `… none where no carried helm is found` (Zulrah with a bank holding the mage helm alone).
- `setTabs: the per-style Void tabs of Zulrah's Ranged and Melee stay beside the switches tab, and Magic has none`.
- `switches: the tab draws the wiki's grid of D24`: "Zulrah (hybrid)" at Zulrah, not "Zulrah (max hybrid)"; on a synthetic page modelled on Theatre of Blood, the loadout's "Learner/Void" for a base with no inventory, not the Entry Mode table's grid.
- `switches: the wiki's helm and weapon cells are found or stood in, and nothing is added where the grid holds a weapon of each carried class`.
- `switches: a weapon is added where the grid lacks one of a carried class, with its bolts as one stack, or a held stack of a thrown weapon, and a one-handed weapon brings its table's shield where the base wears another`.
- `switches: Barrows' grid drops the Void pieces the tab wears` (a synthetic page modelled on "Magic (High level)").
- `switches: the layout gives up empty cells, then cells drawn empty, then repeated copies, then consumables, and never the rune pouch or a teleport`; `… switches that still do not fit go below the grid themselves`, each with `SWITCHES_OVERFLOW` and its counts.
- `buildSetup: SWITCHES_TAB, SET_NO_COMPARE and one SET_EFFECT per style on the switches tab; SWITCHES_OFFERED on its base and the qualifying tables of the carried classes, only with call.tabs`.
- `buildSetup: SWITCH_MISSING where a carried class has no weapon in the grid or from its table`.
- `invariants: rule 22 fails on a dropped cell the tab does not wear, a worn switch, a helm of the worn class, a switch of a class the grid does not carry, and a missing SWITCHES_OVERFLOW`.
- `reasons: the forms of task 8 read as written`.

**Acceptance**

```
node scripts/dry-run.mjs … --bank late|void|sets   → OK
```

The report gives:
- the activities that offer the switches with each bank, with their carried classes, and the count on the saved data;
- the most switch cells GearScape added in one setup;
- how many setups pushed wiki cells past the 28, by step of D26, with one example.

**Commit.** `feat: Void with switches where the wiki's own inventory switches Void helms, drawn from that inventory and the bank`

**As built.** The contract changes are in 5.4 ("As built (task 8)") and 5.7: `switchesPlanOf(…, { mode })`, `SwitchesPlan.grid.at` with `planGrid()`, the exports `qualifyingTable`, `switchTableOf` and `heldRef`, `switchOf.ownedId`, the predicate `worn` of `layoutSwitches` and its `repeated` as a key, `switchOf` on every Cell and the four grid keys on a switches inventory alone, `checkInventory(…, { switches: { worn } })`, the TabSummary's `grid`, rule 22 as `checkSwitchesTab()` with the layout lines of rule 10, `SWITCHES_OFFERED` held under rule 23, and the wording of `SWITCHES_OVERFLOW` for the count 1 and for nothing pushed. The catalogue count is 235. The shapes of Theatre of Blood, Barrows and a hybrid page with no ranged weapon are synthetic pages written in the tests with `syntheticLoadouts()` of `test/shared/setup/data.js` (tables with grids of their own, and example loadouts). Fixture facts the tests rest on: Zulrah with the late bank offers the tab on Magic (first in `orderVariants`), carrying ranged, drawing "Zulrah (hybrid)", whose Void ranger helm and Toxic blowpipe are found, so nothing is added; with the void bank (no mage helm), and with the late bank without the ranger and melee helms, it offers none, and Magic keeps its Void tab.

The report on the saved data (the 155 pages of the gear-tables dataset, each as an activity of its own, as `measureSwitchPass` builds them; every table built with `call.tabs` and every tab, all held to `checkSetup`: 0 lines, 0 builds that threw, with each of the six banks):

| Bank | "Void with switches" offered (worn → carried, grid) |
| --- | --- |
| late | 4: Barrows (magic → ranged, its own "Magic (High level)"), Zulrah (magic → ranged, "Zulrah (hybrid)"), Theatre of Blood (melee → ranged, magic, "Learner/Void" of the loadout, labelled "Equipment › Scythe considerations › Learner/Void"), Theatre of Blood/Entry Mode (melee → ranged, magic, its table's own grid "Entry Mode") |
| void | 2: the two Theatre of Blood pages, carrying ranged alone (no mage helm in the bank; the worn helm is the melee one) |
| sets | 4: as with late |
| early, mid, edge | 0 |

The four pages with evidence are those of 2.4, and §22 lists them. On none of them does GearScape add a switch: each grid holds a weapon switch of every class it carries, and no `SWITCH_MISSING` stands. The most switch cells added in one setup is 0, so no setup pushes a wiki cell or a switch past the 28 (each step of D26 is held by the tests on synthetic pages instead). At Barrows the tab drops the cells of the Elite void top, robe and gloves it wears with the late bank, and the top and gloves alone with the sets bank, whose robe is the plain one. Theatre of Blood's base is Melee, which has no inventory, so the tab draws "Learner/Void" and not the Entry Mode table's grid with its poisoned dagger (D24).

The dry runs with the banks early, mid, late, edge, void and sets print OK; every line but the timings is the same as at `529b079` (the engines pass no `call.tabs` before task 9; compared line for line for mid). The Slayer pass's slowest view stays as close to its budget of 50 ms as at HEAD, and fails it as often: measured back to back on the same machine against an export of `529b079`, mid 12 runs each (HEAD 43.6 to 64.2 ms, 2 over; task 8 43.8 to 64.5 ms, 3 over) and early 4 runs each (HEAD 45.9 to 67.2 ms, 2 over; task 8 45.2 to 61.8 ms, 2 over, the two of a run within 1 to 5 ms of each other); the slowest view reads no code of this task (no setup is built in it). Each bank printed OK alone (early 48.4 and 45.2 ms, mid 46.2, late 45.2, edge 45.4, void 43.9, sets 44.5). `npx vitest run` (full parallel load and `--maxWorkers=4`): 169 files, 6,396 tests. `npm run smoke` prints SMOKE OK.

---

### Task 9 — The engines: tabs in the setup view

**Files**
- Modify: `src/main/engines.js` (`setup`, `chooseVariant`, `selfCheck`, the keys), `src/shared/setup/buildSetup.js` (`defaultVariantId` with `{ mode, tabs }`, `variantReasonOf`), the amendment §8.2, §16.2.
- Test: `test/main/engines.test.js`, `test/main/ipc.test.js`, `test/shared/bosses/readiness.test.js`, `buildSetup.test.js`.

**Interfaces**
- Consumes: 5.4.
- Produces: 5.5.

**Behaviour**
1. **`setup()`** builds the tabs once per key and passes `call.tabs` to every bank-mode build. It resolves a tab id, a stored tab and a stale one (D32), and keys the result and the extras by the tab id (D31).
2. **`defaultVariantId`** with `{ mode, tabs }` and **`variantReasonOf`** with `call.tab` and `call.tabs` (D32).
3. **`chooseVariant`** accepts tab ids (D22).
4. **`selfCheck`** covers every offered tab and its extras.
5. **The Slayer view's calls** reach the same code.

**Tests to write first**
- `engines: the view of Vorkath with the late bank lists the tabs after its three setups, and the default is Melee as before` (as built: Vorkath's page has two tables and an example, and Ranged has two tabs, Void Knight and crystal armour; the plan said "the tab after the four tables").
- `engines: a tab is never the default, and chosen.by of a stored tab is user`.
- `engines: a stored tab no longer offered falls back to the default; in Recommended it shows its base`.
- `engines: base, tab, base give their own extras`: as built on Zulrah with the sets bank: "Ranged", then "Ranged · Crystal armour", then "Ranged" again. Vorkath's tables have inventories of their own, so nothing stands below them, and its extras are `[]` for the base and the tab alike. At Zulrah "Ranged" wears the Twisted bow, and the Toxic blowpipe of "Ranged Only" takes the Bow of Faerdhinen (inactive); the tab wears that bow, so the cell takes the Twisted bow. The extras of the tab are those of the tab's worn and carried items, and the base's second view is its first.
- `engines: chooseVariant stores a tab id; refuses one whose base the activity lacks or whose set is none`.
- `engines: Vorkath on a Blue Dragons task with the void bank offers "Melee · Justiciar" with SET_TASK_HELM naming the Slayer helmet (i), and the Salve amulet(ei) stays in the neck` (the task fixture of the test file's on-task cases). As built: the plan named "Ranged · Void Knight", which the fixtures do not offer. Vorkath's Ranged table lists no task headgear, so on the task its default still wears the void bank's Void set whole. Its Melee table lists the Slayer helmet (i), which the default wears on the task, so the Justiciar set the table names is no longer worn whole there, and that tab is offered.
- `engines: selfCheck reports a doctored tab result, and a tab's extras held to checkInventory`.
- `ipc: a tab id of 200 characters passes setup.get and setup.choose`.
- `readiness: a stored tab leaves the gear line as before`.
- `buildSetup: variantReasonOf gives VARIANT_USER to a chosen tab, never VARIANT_DEFAULT to a tab, and VARIANT_DEFAULT to the table a stale stored tab fell back to`.

**Acceptance**

```
node scripts/dry-run.mjs … --bank early|mid|late|edge|void|sets   → OK, selfCheck lines 0
```

**Commit.** `feat: the setup view offers the set setups as tabs of their own and remembers a chosen one`

**As built.** The readings of 5.5 are in its "As built (task 9)". Three tests of the list above were held to the fixtures as they are (the list says how): Vorkath has three setups, not four tables; base, tab, base runs on Zulrah with the sets bank, since nothing stands below Vorkath's tables; and on the Blue Dragons task with the void bank Vorkath offers "Melee · Justiciar", not "Ranged · Void Knight". `readiness: a stored tab leaves the gear line as before` and `ipc: a tab id of 200 characters …` held before the code too: they guard what D32 and D22 keep. `checkSetup` rule 20 also faults `VARIANT_DEFAULT` on a tab (invariants test). `engines: selfCheck reports nothing for the six banks` (the four of before, with `void` and `sets`) counts the tabs it builds: 15 for late, 4 for `void`, 10 for `sets`.

The dry runs on the saved data, against an export of `1805b6f` run on the same machine: with early, mid and edge every line but the timings is the same (no tab is offered); with late, `void` and `sets` the lines that count views, setups and reasons rise by the tabs the views now list, and no fault, throw or `selfCheck` line appears (invariant violations 0, Slayer invariant violations 0, with all six banks). The boss list's activities offer 52 tabs with late (49 set tabs, 3 "Void with switches"), 19 with `void` (18 and 1) and 40 with `sets` (37 and 3); `variants` goes from 319 to 371, 338 and 359. Every other pass is as before but for the Slayer and switch passes, which build the tabs of the views they ask for. `npx vitest run` (full parallel load and `--maxWorkers=4`): 169 files, 6,410 tests; `npm run smoke` SMOKE OK; the packaged `GearScape.exe --smoke` SMOKE OK.

**Open: the Slayer pass's slowest view.** Its budget of 50 ms (`SLAYER_BUDGETS_MS.slowestView`, the time of `engines.slayer()`, which builds no setup) fails more often with the banks that are offered tabs. Measured back to back on this machine (slowest view in ms, over 50 in bold):
- `void`: `1805b6f` 47.4, 46.7, 44.5, 44.7, 45.1, 46.7, **58.0**, 48.3; task 9 46.5, 49.5, 48.9, **52.2**, **60.9**, **51.5**.
- `sets`: `1805b6f` 44.8, 43.5, 44.1; task 9 **51.2**, 47.9, **66.9**.
- early `1805b6f` 47.6, **52.5**, 48.6, task 9 44.8; mid `1805b6f` **50.4**, task 9 44.5; late `1805b6f` 44.3, task 9 48.6; edge `1805b6f` 44.0, task 9 44.3.

The view itself runs no code of this task. The Slayer pass now builds the tabs of the setups it asks for, and the self check of each run builds and checks them too, so more is built between two views; the spikes are of the kind the plan notes since task 3 (its 5.1). Before the context of a fetch was shared (above), the runs were slower still: `void` 65.5, 48.3, 55.7, 49.1, 48.5, 62.8, `sets` 48.6, early 52.4, 51.5, 45.6. Every bank has printed OK on some run; no budget was changed.

---

### Task 10 — The panel: the tabs, the switch cells and the notes

**Files**
- Modify:
  - `src/renderer/components/setupPanel.js`, `inventoryGrid.js`, `invPanel.js`, `tipCard.js`, `setupDoll.js`, `foundOnly.js`;
  - `src/renderer/styles/doll.css`;
  - the look and motion spec §14 (new).
- Test:
  - `test/renderer/components/setupPanel.test.js`, `setupDoll.test.js`, `foundOnly.test.js`;
  - `test/renderer/views/samples.js` (a Vorkath view with a set tab, a Zulrah view with the switches tab, the Sire with stand-ins), `bosses.test.js`, `slayer.test.js`, `next.test.js` (the page of a boss step draws the same panel: 5.6);
  - `test/renderer/views/index.test.js` (focus and motion over the samples), `test/renderer/theme.test.js`, `test/renderer/motion.test.js`.

**Interfaces**
- Consumes: 5.5.
- Produces: 5.6.

**Behaviour**
1. **The strip** (5.6): tabs in "More setups" after their base, the quiet count on the base's button, the words, "default" never on a tab. A chosen tab stands in the row while the list is closed, as any chosen setup of "More setups" does.
2. **The marks**: `switch` in the statuses, the card states, the key, found-only.
3. **The labels**: "+ N switches" after a switches grid's label where N > 0.
4. **`FOLDED_NOTES`** gains `SET_TAB`, `SWITCHES_TAB`, `SET_EFFECT`, `SWITCH_MISSING` and `VOID_NOT_LISTED`.
5. **L§14** "Set setups and switches":
   - where the tabs stand and why ("More setups", the count on the base; Q2 may move them);
   - the words;
   - the switch mark "+" and its colour (an existing token);
   - the switches grid;
   - no new motion: choosing a tab is a position of "More setups".

**Tests to write first**
- `setupPanel: tabs stand in More setups right after their base, with filled/listed and the words full set and made by GearScape, and never default`.
- `setupPanel: a base with tabs shows the quiet count on its button; a base without none`.
- `setupPanel: SET_NO_COMPARE stands above the panel; SET_TAB, SET_EFFECT and VOID_NOT_LISTED are under Why this setup`.
- `setupDoll: a switch cell shows its item, the mark "+" and INV_SWITCH_STYLE on its card; the key names switch`.
- `setupDoll: a stand-in shows its own icon and the mark of a substitute, and the folded line counts the wiki's item`.
- `setupDoll: the overflow of a switches grid is listed under "Also listed by the wiki"`.
- The catalogue tests ("shows only sentences of the catalogue, word for word", "writes no sentence of its own, in an attribute or a label either") over the three new samples.
- `index: choosing a tab keeps the focus on its position and marks it acted, without data-enter`.

**Acceptance**

`npm run package` and `GearScape.exe --smoke` pass. The report holds four screenshots of a dev profile with the `sets` bank (`scripts/dev-profile.mjs`; at `8394fda` that script takes no bank: section 12, problem P3), at 1,400 × 900, saved in the session scratch folder and not in the repository:
- Vorkath's strip with "More setups" open;
- a set tab;
- Zulrah's switches tab with "Zulrah (hybrid)";
- the Sire's inventory with stand-ins.

**Commit.** `feat: list the set setups under More setups and mark the switches GearScape adds quietly in the inventory`

**As built.** The readings of 5.6 are in its "As built (task 10)". The tests of the list stand as named, with these beside them: `setupPanel: the source line of a tab names the wiki table it is built on`, `setupPanel: the full list draws a switch cell with its mark and a stand-in as a substitute, and labels a grid with the switches added`, `foundOnly: a switch GearScape adds is drawn as a found item, with its mark and its line`, the status `switch` among the statuses of `inventoryGrid.test.js` (eight), `bosses view: the page of a boss draws the set tabs …`, `slayer view: a boss chosen for the task draws its set tabs as the Bosses view does, with SET_TASK_HELM above the panel`, `next view: the page of a boss step draws the set tabs as the Bosses view does, and its setup-variant stores a tab by its id`, `theme: the quiet counts of the set tabs and the switches, and the mark of a switch, read on their grounds` and `motion: a set tab chosen answers as a position of the strip, and the counts and the switch mark move nothing`. `index: choosing a tab keeps the focus on its position and marks it acted, without data-enter` held before the code: the ids by place in the strip, the acted mark and the views' `setup-variant` were already what a tab needs. The catalogue tests of `setupDoll.test.js` and `setupPanel.test.js`, and the focus and fold tests of `index.test.js`, run over the new samples through `SETUP_KINDS`, `SLAYER_KINDS` and `NEXT_KINDS`.

The screenshots (section 12, problem P3, still open: no script builds a dev profile with the `sets` bank) are static renders of the Bosses view from the samples, with the `sets` bank, in the app's frame and stylesheets, captured offscreen with Electron at 1,400 × 900, as stage 3b part 1 took its own; they are in the session scratch folder (`task10/shots`), with the script that builds and captures them.

---

### Task 11 — Verification

**Files**
- Modify: `scripts/dry-run-sets.mjs` (the set pass, its faults and golden table of 5.8), `scripts/dry-run.mjs` (runs the pass, report, verdict), `scripts/smoke-profile.mjs` (`sets: true`), `src/main/smoke.js` (`setTabProblems`).
- Test: `test/scripts/dryRunSets.test.js`, `test/main/smoke.test.js`, `test/scripts/smokeProfile.test.js`.

**Interfaces**
- Consumes: everything above.
- Produces: 5.8.

**Behaviour**
1. **The set pass** (5.8 (a) to (c)) with its own reading. The sets table is read by `readFileSync`, the lists and grids by walking the variants, and the bank by its items. It imports nothing of `setTabs.js`, `switches.js` or `select.js`.
2. **The faults** of 5.8, each with a doctored view in the test.
3. **`SETS_GOLDEN`**, each line worked out by hand beside it.
4. **The time budget** of the pass, measured on the six banks and written into the script with its margin.
5. **The smoke**: the seeded account's Void set; `setTabProblems`. At `8394fda` the seeded account is `testAccount('mid', now, { slayer, progress: 'full', openQuests, questNames })` (`buildSmokeProfile`); `sets: true` joins those options.
6. **The screenshots.** On a dev profile with the `sets` bank at 1,400 × 900 and 1,000 × 700, saved in the scratch folder (section 12, problem P3: no script builds such a profile at `8394fda`, and Theatre of Blood is no page of the fixture profiles):
   - Chambers of Xeric "From my bank": the strip, a style setup with `VOID_NOT_LISTED` under "Why this setup", "Ranged · Crystal armour" in "More setups", and an example inventory below with stand-ins;
   - Theatre of Blood: "Void with switches" with "Learner/Void";
   - the Abyssal Sire: "Melee - Defence reduction".

   One line per screenshot says what it shows.

**Tests to write first**
- `dryRunSets: each fault of 5.8 is found on a doctored view, and none on a sound one`.
- `dryRunSets: the check imports nothing of setTabs.js, switches.js or select.js`.
- `dryRunSets: the golden table holds on the fixture pages` (Vorkath, Zulrah, CoX and the Sire are fixtures; ToB, Barrows, Giant Mole, Royal Titans and Graardor are checked on the saved data alone, by the run).
- `smoke: setTabProblems finds a missing switches tab and a result whose first inventory is not "Zulrah (hybrid)"`.
- `smokeProfile: the seeded account holds the Elite void set with three helms`.

**Acceptance**

```
node scripts/dry-run.mjs --saved E:\Koding\gearscape-saved-2a --bank early|mid|late|edge|void|sets   → OK, every sets fault 0, SETS_GOLDEN holds
npm run smoke → SMOKE OK;  npm run package; GearScape.exe --smoke → SMOKE OK
```

Seen to fail once, then put back:
- with `namesSet` made always true, `tabNotNamed` is above 0;
- with the 28-cell cut left out of `layoutSwitches`, `switchesDropped` is above 0;
- with `switchEvidence` made to accept two Void tables of two classes, `switchesWithoutEvidence` is above 0.

The report gives the six banks' report lines and the screenshots' paths.

**Commit.** `test: hold the set setups, the switches and the stand-ins to a check of the dry run's own over every saved page`

---

## 8. Deferred

What this work deliberately leaves out, so a review does not report it as missing.

**The damage calculator (stage 2b, deferred by the user)**
- Which of a set tab and the default is stronger. Set on or off decided by damage against the monster.
- Crystal's per-piece bonus (D13), and crystal with the Slayer helmet (i) on task (D27). The order of stand-ins by damage.
- Quoting the wiki's damage claims (the Void page's Slayer helmet and d'hide on task).

**Later, each waiting for the lead (section 10)**
- A "Void with switches", or any set, where the activity's tables do not list it (Chambers of Xeric, Tombs of Amascut).
- A "Void with switches" where the wiki switches only in prose (Theatre of Blood: Hard Mode) or in one table's head cell (Royal Titans, which gets its Void set tab with the wiki's "+" switches in the head slot).
- A stand-in by item data for a cell no table names (431 cells, 126 of the weapon slot).
- Broken Moon pieces counting for their set (`brokenCounts`).
- The Elite/plain piece fallback in the default walk, not only in tabs.
- Set tabs in the Wilderness: crystal with the Bow of Faerdhinen at Artio first, as W ruling 6 records.
- Inquisitor's armour as a set (its bonus is per piece since 22 July 2026); the Berserker necklace as the enhancer of obsidian weapons.
- The cape and amulet of another style where GearScape itself adds that style's weapon (no wiki cell holds them; Q9).
- A cap on the tabs of one activity, should the dry run's "most tabs on one activity" be large.
- A free slot for the shield when a switch to a two-handed weapon takes it off.

**Outside this plan, noted for the lead**
- A weapon the wiki names poisoned ("Dragon dagger(p++)") is found today through any version of its item (§10.2), an unpoisoned Dragon dagger among them, and nothing says it must be poisoned. This plan only keeps a stand-in out of such a cell (D4). Q11.

**Unchanged on purpose**
- The four gate sets and `decideSets` (a tie still leaves a set off in the default).
- The fill pool. The default variant and the boss list's readiness.
- Recommended mode. The Wilderness rule.

---

## 9. Coverage

Where each line of the brief and of the user's wishes lands.

| The words | Tasks |
| --- | --- |
| "Why doesn't it go by the fact that I have the full Void set etc.?" | 7: the set tab; `SET_OFFERED` on the table the user looks at; `SKIP_SET_NOT_USED` made true of a tie. 7: `VOID_NOT_LISTED` where no table names Void and the wiki's inventories switch three styles (D21). |
| "A lot can come from using Void here too, if it is also a good option" | 7, 8: the tab is offered without a claim, with `SET_NO_COMPARE` (rule 20) |
| "you have to use mage, range and melee here anyway" | 8: Void with switches where the wiki's own inventory switches Void helms (D23 to D26). 1 to 3: the switches of the wiki's own inventories, CoX's five examples among them, from the bank. |
| The project lead's promise: a complete set the table lists as its own tab, with the plain sentence about the damage calculation | 4 (the table), 5 (one source), 6 (the forced walk), 7 (the tab), 9 (the view), 10 (the strip) |
| "for raids whose tables list Void, a 'Void with switches' setup: Void top, robe and gloves worn, the helms and the weapons of the other styles carried" | 8, by the wiki's switching inventories (D23); the per-style Void tabs elsewhere (7) |
| The damage calculator deferred; nothing may depend on damage numbers | rule 20; D13; section 8 |
| The Abyssal Sire: "It is missing some magic for the respiratory [systems] … it finds nothing from my bank for this" | 1 to 3: D1 to D9, the regression tests on the page's shape and on all eight tables, the engines path, and the dry run's own check over every saved page |
| "And no antipoison?" | D10, no task |
| Brief 1: a curated sets table, validated against saved data, with its relation to the condition rows | 4, 5 (D11 to D14) |
| Brief 2: when a tab is offered, bank mode only, its place, name and coverage line, the Wilderness | 7, 9, 10 (D15 to D19, D22, D32) |
| Brief 3: how the tab is built, the companion, the inventory | 6, 7 (D14, D17) |
| Brief 4: Void with switches — which activities, which helm, which switches, the cells and the 28, Elite before plain | 8 (D23 to D26), 6 (D17) |
| Brief 5: Slayer, the helm on task, the Salve, shared code | 7 (D27), 9 |
| Brief 6: the new sentences, written out | 5.7, in tasks 2, 6, 7 and 8 |
| Brief 7: the UI — tab, quiet mark, hover cards, Details and Full list, look and motion | 10 (5.6) |
| Brief 8: unit tests per rule, the dry run with the set banks, smoke, the screenshots of CoX with a full Elite Void bank | every task's tests; 3 and 11 (D30, 5.8) |
| Switches from the bank: role from equipment slot and the wiki's variant styles; no variant of that style; utility items; Recommended unchanged; one code path with the switches | 1, 2 (D1 to D9), 8 (D25) |
| Polite requests, at most 10 while planning, logged with URL and bytes | 2.3, rule 3 (1 sent while planning, by the scout; at most 2 for the plan) |
| Never `.runelite`, never `sync.runescape.wiki`, invented banks | rules 1 and 2 |

---

## 10. Open questions for the project lead

1. **Void at Chambers of Xeric** (to the user before task 6, with the rule of D23). The wiki's CoX pages name no Void anywhere, so this plan offers none there. It says so in a quiet note under "Why this setup" (`VOID_NOT_LISTED`), offers the sets CoX does name (crystal, the Moons), and fills the switches of CoX's example inventories from the bank (tasks 1 to 3). Is that the answer for the user, or should GearScape build a "Void with switches" at activities whose tables do not list Void? That would be against the user's ruling of 2026-10-14 ("It should only go through the wiki's recommended setup") and without a damage calculation to support it. The same message states where "Void with switches" is offered: only where a wiki inventory of the page wears Void of one style and carries the helm of another (Barrows, Zulrah, Theatre of Blood and its Entry Mode page on the saved data), and per-style Void setups elsewhere (Giant Mole, Scurrius and the like).
2. **Where tabs stand.** In "More setups" right after their table, with a quiet count on the table's button (D18), so the row does not double with a late bank. Move them into the row after the whole tables instead?
3. **Crystal.** Stay all-or-nothing as today (D13), although the wiki says per piece, until the damage calculator? Changing it moves picks wherever crystal is held in part. On a known task this plan offers no crystal tab where the table's default wears the Slayer helmet (i), because the wiki's on-task setup keeps the helmet with crystal body and legs (D27). Keep that?
4. **Broken Moon pieces.** The wiki says the set effect works with broken pieces. GearScape never wears a broken copy (§7.2, rule 9). Keep that?
5. **Cells no table names.** Leave them empty in bank mode (D5), or allow a stand-in for weapon-slot items by GearScape's weapon order where the page has a table of the item's class? The dry run reports the count with each bank.
6. **Elite/plain in the default walk.** A bank with plain Void never wears it from a table that lists only the Elite pieces (Zulrah, ToB), in the default as today. The tab shows it (D17). Extend the fallback to the default walk?
7. **The wiki's damage claims about sets** (the Void page: the Slayer helmet (i) with d'hide or Armadyl "results in higher damage per second than the 10% boost from Void"). Quote them as wiki notes on a tab, or keep every tab silent on worth, as planned?
8. **Inquisitor's armour.** The proposal to the user named it, but its set effect "has been redistributed to the hauberk and plateskirt" (22 July 2026, rev 15272741), so this plan leaves it out as it leaves out Virtus and Bloodbark (D12): the walk ranks each piece where the wiki lists it. Tell the user so, or offer a tab anyway (for instance with a crush special-attack weapon of the table's special list, after CoX's note "Aids Elder maul / DWH spec accuracy … when using crush")?
9. **The cape and amulet of another style.** Where the wiki's switching inventory holds them, "Void with switches" draws them as the wiki wrote them, from the bank (D25). Where GearScape itself adds a weapon of a style the wiki's inventory lacks, should it also add that style's cape or amulet from its table?
10. **Theatre of Blood: Hard Mode and Royal Titans.** Hard Mode switches Void only in its prose; Royal Titans in one head cell of a table without weapons. This plan offers them no switches tab (D23; Royal Titans gets its Void set tab with the wiki's "+" helms). Add a switches tab there by a curated list?
11. **Poisoned weapons.** An unpoisoned Dragon dagger counts as found for "Dragon dagger(p++)" today, through the item's versions, while ToB's page says the poison is "not optional". A rule and a sentence for it belong to the found-item rules of §10.2, not to this plan. Plan it?
12. **A special-attack stand-in from another row.** This plan takes a special-attack stand-in from any row of the special list of a table that names the item (the Sire's Dragon claws, `special3`, for its Burning claws, `special1`), as the page's "Special attack weapon of your choice" says. The game review asked for the same row only, which would leave that cell empty. Keep any row?

### 10.1 Rulings of the project lead (2026-10-16)

- **Q1:** put to the user on 2026-10-16. Until the user answers, build as planned (D21, D23: no Void at Chambers of Xeric, the folded `VOID_NOT_LISTED` note). Tasks 1 to 5 do not depend on the answer; before task 6 the lead records the answer here, and any change it brings.
- **Q2:** keep the tabs in "More setups" right after their base, with the quiet count (D18).
- **Q3:** keep crystal a gate until the damage calculator, and keep "no crystal tab on a known task where the default wears task headgear".
- **Q4:** keep never wearing a broken copy, the Moon pieces included.
- **Q5:** leave cells that no table names empty in bank mode (D5). The dry run reports the count.
- **Q6:** do not extend the Elite/plain fallback to the default walk; it stays on tabs.
- **Q7:** keep tabs silent on worth. No damage claim is quoted, not even the wiki's.
- **Q8:** leave Inquisitor's out (D12); the lead tells the user why.
- **Q9:** no. GearScape adds only the weapon, its ammunition and its shield (D25).
- **Q10:** no curated list. Switches tabs come only from the wiki's grids (D23).
- **Q11:** not in this plan. The lead records it for stage 4 (found-item rule for poisoned names).
- **Q12:** keep any row of the naming table's special list (D4).

---

## 11. Review notes

Two reviews of the plan of 2026-10-15, a game review ("G") and a build review ("B"), were applied on 2026-10-16. Each line says what became of a finding; a line marked **Rejected** or **In part** gives the reason for what was not taken.

| Finding | What became of it |
| --- | --- |
| G1. The "special" role has no class and no purpose (ToB Entry Mode, Vorkath "Ranged (blowpipe)", the Sire on "Magic - Tumeken's Shadow"). | Applied in D4 and 5.1: candidates only from the special lists of the tables that name the item, of the item's class; no stand-in for a poisoned name; tests for ToB Entry Mode (a synthetic page, as it is no fixture), Vorkath and the Sire (task 1). **In part:** the review asked for the same row of the special cell only. Rejected for any row of the naming table's list: the Sire's page asks for a "Special attack weapon of your choice", and the same-row rule would leave its Burning claws cell (`special1`, alone in its row) empty for a bank with the Dragon claws of `special3` of the same table. The failure cases of the finding are all caught by the naming tables, the class and the poison rule. Q12. |
| G2. "Two style tables name Void" is read as "the activity needs switches"; carry only the classes the wiki carries; keep per-style Void tabs; thrown stacks; Royal Titans missed; Zulrah golden row. | Applied in D23 to D25, 2.4 and 5.8: the offer rests on the wiki's switching inventories (`switchEvidence`), carries only their classes (ranged only at Zulrah), keeps the per-style Void tabs (D15 (h)), carries a thrown weapon as its held stack, and the Zulrah and ToB golden rows are rewritten. **In part:** Royal Titans gets no switches tab. Its "Minimal gear switching" is a table of no class with no weapon list, so there is no base style and no weapon to build one from; the table itself is the switching setup, and its Void set tab (D15 (c) admits a table of no class) shows the ranger and mage helms as the "+" switches of its head slot, as every slot does today. Q10. |
| G3. Stand-in candidates that cannot do the job (Tormented Demon, Cerberus, Muspah ammunition and second crossbow); `INV_SWITCH_AMMO` silent for a stand-in that fires nothing from the slot. | Applied in D2, D3, D8 and 5.1: the naming cells first, then the naming tables' picks, then their other rows, no other table; the item's own class; the ammunition rule; a third `INV_SWITCH_AMMO` form; a weapon fill held to the wiki item's category. Tests on synthetic pages modelled on the three pages, which are no fixtures (task 1). |
| G4. The Sire's "Recommended" is classed ranged, so its Fire cape stands in for the Ava's assembler; the test runs only on the setup that wears the Fire cape; Ancient sceptre before Trident. | Applied: D2 (the item's own class) and D3 (the naming cells first); the Sire tests run on all eight tables (task 1 and 2), and a case with both the Trident and an Ancient sceptre gives the Ancient sceptre. |
| G5. The switches merge into the first grid the setup draws, not into the wiki's Void-switch grid (Zulrah "max hybrid", overflow of teleports, Barrows' worn pieces drawn as carried, ToB's bare grid). | Applied in D24 to D26 and 5.4: the tab draws the wiki's evidence grid ("Zulrah (hybrid)", "Learner/Void"), drops the cells the tab wears, and gives up empty, drawn-empty, repeated and consumable cells before any switch, never the rune pouch or a teleport. The fallback "a grid of its own" no longer arises: the offer always comes from a grid. |
| G6. D25's "no cape, amulet or ring" misreads the wiki's loadouts. | Applied by the review's own alternative: the wiki's grid is drawn, with its cape and amulet cells (D25). **Rejected:** carrying the other style's cape and neck from its table where GearScape builds the switch, since the grid already holds them; what is left (a style the grid lacks) is Q9. |
| G7. Karil's and Ahrim's set effects do little; the wiki names them whole for the Amulet of the Damned; no ammunition condition. | Applied in D14, D15 (e) and 5.2: the Amulet of the Damned is the enhancer of the six Barrows sets, required and worn where a note of the base table asks for it, with its effect line; a weapon piece or companion that fires ammunition needs it found. |
| G8. Inquisitor's has no whole-set effect any more; the companion rule reads only weapon lists. | Applied by the second of the review's options: Inquisitor's is left out of the sets (D12), as Virtus and Bloodbark are, and the R10 test becomes "no Inquisitor's tab". **Rejected:** the crush special-attack weapon as its companion, because a tab would force three pieces whose bonus the walk already counts one by one. The user's proposal named the set, so Q8 asks the lead. |
| G9. A crystal tab on a task forces the Crystal helm over the Slayer helmet (i), against the wiki's per-piece rule. | Applied in D15 (i) and D27: no crystal tab on a known task where the default wears task headgear; recorded under Q3. |
| G10. `VOID_NOT_LISTED` on every two-style activity. | Applied in D21: only where a wiki grid of the activity carries gear of all three classes (8 of 155 pages), folded. **Rejected:** "once per activity", since the note is folded under "Why this setup" and stands on few activities; a note on one setup only would be missing from the setup the user opens. |
| G11. `switchCheck` faults a cell whose pick is already another cell's stand-in. | Applied in 5.1: the own reading counts such a pick, and a worn or carried one, as taken up to `ownership.qty`; the Muspah case is a test of task 3. |
| B1. The qualifying rule treats an alternative table for another style as switching; keep per-variant Void tabs; put Q1 to the user before the set work. | Applied with G2 (D23, D15 (h), Order: before task 6, the first task that offers anything). **Rejected:** "or a table is multiStyle" as evidence. A multi-style table says that a setup switches, not which Void helm; at Theatre of Blood the grids already give the evidence, and at Hard Mode the multi-style Mage table would offer a carried class the page never names. **In part:** "keep the per-variant Void tabs everywhere": kept everywhere but on the switches tab's own base, where the Void tab would be the switches tab without its switches. |
| B2. A table's class is its first-row weapon's; the Sire's Recommended gives a Fire cape for the Ava's assembler. | Applied in D2 and D3; tests on all eight Sire tables. **In part:** the review allowed a candidate "whose gearClass is the role's class or none". Rejected for strict equality with null equal to null only: an item of no class in a ranged cape or helm cell carries none of the style's bonus, and a Void helm (of no class) must not take a Masori mask. |
| B3. The extras key by `variant.id` hands one setup's stand-ins to another. | Applied in D31, 5.1 and 5.5: setup and extras keyed by `tabId ?? variant.id`; `selfCheck` and the dry run hold each tab's extras to `checkInventory`; the engines test opens base, tab, base. |
| B4. `defaultVariantId` with tabs contradicts readiness and loses `VARIANT_DEFAULT`. | Applied in D32 and 5.5: `{ mode, tabs }`; readiness sees a stored tab as no choice; `variantReasonOf` reads `call.tab` and `call.tabs`; tests for both callers (task 9). |
| B5. A Wilderness stand-in can be a keeper over the limit. | Applied in D7: a stand-in under the rule is cheap, else the next, else none; `standInOverLimit`; a test on the Callisto fixture. |
| B6. The Sire test checks statuses, not the engines path the user saw. | Applied: the engines test through `foundOnly(view.extras[0])` (task 2) and the faults `standInNotDrawn`, `standInWrongRole`, `specialLeftEmpty` (task 3). |
| B7. Tests named on pages that are no fixtures; thirteen golden pages. | Applied in D29 and the task lists: synthetic pages for ToB, Tormented Demon, Cerberus, Muspah and Giant Mole shapes; K'ril for "the default wears the set", Zulrah for the plain top and for "none with one helm", Vorkath's Blue Dragons task for the engines' Slayer test; thirteen golden pages in task 1 and §18.1. **In part:** Kurasks for `SET_TASK_HELM` is not used, since Inquisitor's is left out (G8); Zulrah Ranged on a synthetic task and Vorkath on a Blue Dragons task take its place. |
| B8. Readers of `itemConditions.sets` outside task 3. | Applied in 5.3 and task 5: every reader listed with its lines, a grep in the task, and a `dry-run-required` test of the Shayzien row. |
| B9. `VOID_NOT_LISTED` on dozens of bosses; walls of notes on a tab. | Applied in D20, D21 and 5.6: the note's data rule, `VOID_NOT_LISTED`, `SET_EFFECT`, `SET_TAB`, `SWITCHES_TAB` and `SWITCH_MISSING` folded. **In part:** besides `SET_NO_COMPARE`, the warnings `SET_TASK_HELM` and `SWITCHES_OVERFLOW` stay visible where they apply: they tell of a bonus lost and of items moved below the grid, which a folded line would hide. |
| B10. Six gaps of the inventory contract. | Applied in 5.1 and 5.4: carried ids not taken for a special role; the `notFound` rule amended; `foundOnly` keeps a stand-in's line; the held check reads `standIn.ownedId`; the memo keyed by every call field; the place of the switches grid (`result.inventories[0]`). The source `gearscape` of an own "Switches" grid is moot: there is no such grid any more (G5). |
| B11. Strip groups, the order written twice, L§13 taken, ⇆ beside ⇄, four tab buttons. | Applied in D18, D28 and 5.6: tabs in "More setups" right after their base with a quiet count; `strip.js` shared by the engines and the panel; L§14; the mark "+"; Q2 kept. |
| B12. Tasks too large; notes before the strip can show tabs; an import cycle; walks repeated. | Applied: eleven tasks (task 1 split into 1 to 3, task 4 into 6 and 7); the tab notes only with `call.tabs`; `namesSet` in `conditions.js`; `setTabsOf` walks through `book.selectionOf`. |

---

## 12. Trued to HEAD `8394fda` on 2026-10-16

The plan was written while stage 3b part 1 was still being built: its scout read the code up to about `2f836ef`. The stage's last tasks and the fix round of the review of its built work (`2f836ef..8394fda`, 21 commits) changed `select.js`, `reasons.js` and `buildSetup.js` (the Wilderness weapon with nothing kept, the full stop of a value), `engines.js` (the progress calls), `src/shared/requirements/*`, the renderer's progress views and the dry run. Every file, function, line, reason code and contract this plan names was held to `8394fda`. No decision changed; what no correction could settle without a new decision is in 12.3.

### 12.1 Corrections

| # | Where | Correction |
| --- | --- | --- |
| 1 | Header, Baseline | Filled in at `8394fda`: 163 test files and 6,211 tests (`npx vitest run --maxWorkers=4`); the catalogue 220 (218 at `2f836ef`, and `REQ_CHOICE_MISSING`, `REQ_CHOICE_UNKNOWN`), 235 after this plan; `checkSetup`'s last rule 19, so rules 20 to 24 stand; the last section of the look and motion spec §13 "Progress", so §14 stands. |
| 2 | 5.4, `checkSetup` | Rules 20 to 24 follow rule 19 as numbered. |
| 3 | 5.7, end | The count 220 → 235. `reasons.test.js` cuts its `CATALOGUE` by position (`WILDERNESS_CODES` 41, `PROGRESS_CODES` from `GOAL_MET` to the end, 56): a row put after the progress rows counts as a progress code. None of the 15 codes exists yet. |
| 4 | 2.4 Fixtures, D29 | The folder `test/fixtures/setup` holds 2,990,568 bytes (2.99 MB; the plan and the comment of `fixtures.test.js` said 2.98), unchanged since `2f836ef`. |
| 5 | D19 | `runRule` is select.js 1462–1475 (1437–1450 at `2f836ef`), risk invariant 7 buildSetup.js 1218–1221 (1217–1220). |
| 6 | D31 | The fields of a call at `8394fda`: `taskCtx` (which holds `onTask`; no field of the call has that name), `task`, `monster`, `risk`, `zone`, `wilderness`, `wildernessTask`, and `kcOf`, a function, which JSON leaves out. Stage 3b part 1 added none. The engines make a new ctx for each `setup()` call, so there the memo lasts one call. |
| 7 | D7 | New since the review of stage 3b part 1: with nothing kept, no listed weapon found and no fill cheap, the rule wears the fill of least loss (`FILL_STAT` basis `leastLoss`, `RISK_WEAPON_UNKEPT` role `cheapestFill`), beside the listed one of least loss (role `cheapest`). Neither is cheap, so D7 already keeps both from standing in. |
| 8 | 5.1 `buildSetup()`, 5.5 `extras` | Stated beside the plan's: the extras key of today (`null` for every variant with an inventory of its own and no profile, else `variant.id`), and today's `carried`, which `setup()` passes only with a risk profile in bank mode, for the inventory's Wilderness figure; the book's `carried` is `result.special` in bank mode, with or without a profile. |
| 9 | 5.5 | `variantReasonOf` is buildSetup.js line 214 and its call of `defaultVariantId` line 218; readiness's `gearOf` is line 136 and its call line 147. `defaultVariantId(activity, summaries, account)`, `readinessVariantId` and `gearOf` are unchanged since `2f836ef`. |
| 10 | 4.4, task 3 | `dry-run-wilderness.mjs` counts every `substitute` by its `chosen` already (line 631; 610 at `2f836ef`); task 3 adds only `standInOverLimit`. |
| 11 | 4.4, 5.3, task 5 | `scripts/data/validate-slayer.mjs` line 216 also calls `buildConditionIndex`; 5.3 lists every caller with its line. |
| 12 | 4.4, 4.5, task 1 | `test/fixtures/setup/README.md` is the cutter's output (`readme()`, line 483, "twelve" at lines 518, 530 and 532; the cutter's header comment says it too): cut, not edited. The tests that pin the twelve golden pages, which the cut moves: `fixtures.test.js` line 62, `engines.test.js` (`GOLDEN_BOSSES`, `GOLDEN_BOSS_PAGES = 11`, `BOSS_VARIANTS = 96`; the Sire's row of `boss-keys.json` names `Abyssal Sire/Strategies`), `catalogue.test.js` line 186, `smokeProfile.test.js` line 113 (`12 + 5`). |
| 13 | Task 4 | The banks of today are the three of the saved file (early, mid, late) and the cutter's own `edge`; the extra file's `bankItems` stays beside the new `extraBanks`. |
| 14 | 4.3, 4.5, 5.6, task 10 | Since stage 3b part 1 the page of a boss step or of the Slayer task in Next steps draws `setupPanel` too (`goalPanel.js`; `views/next.js` has its own `setup-variant`): `next.test.js` joins the tests. |
| 15 | 5.4, task 7 | Of `stripGroup`, `stripOrder` and `inMore`, `setupPanel.js` exports only `stripOrder`, which `setupPanel.test.js` imports from there. |
| 16 | Section 7 | The dry run at `8394fda`: its passes in order (the progress pass of stage 3b part 1 last), the pattern of the pass modules, every budget, and the times and the `INV_SWITCH`, `INV_SWITCH_MISSING` and `SKIP_SET_NOT_USED` counts of the acceptance runs of the review of stage 3b part 1. |
| 17 | 2.3 | R1's answer and its log line are in the scratch folder on 2026-10-16. |
| 18 | Rule 29, the checks | From the brief of this work, not from the code: never touch `E:\Koding\GearScape-app-next`; `npx vitest run --maxWorkers=4` where the full parallel run is flaky, said in the report. |
| 19 | Tasks 4, 10, 11, rule 3 | Pointers to the problems of 12.3. |

### 12.2 Checked and unchanged

- No file the plan creates exists, and no name of 5.1, 5.3 or 5.4 clashes with an export of `8394fda` (`stripOrder` is the one task 7 moves).
- Unchanged since `2f836ef`: `inventory.js` (`annotateInventory`, `onSpecialList` line 463, `inGrid` 601, the `notFound` rule 1085, `checkInventory`), `conditions.js` (`buildConditionIndex(itemConditions, index)`, line 71, `setStatus`), `coverage.js`, `activity.js` (`tableClass` 250–254), `foundOnly.js` (line 70, `FOUND`), `setupPanel.js` (the strip, lines 160–201, `wordsOf`, `FOLDED_NOTES`), `STATUSES`, `TIP_STATE_OF`, `TIP_STATES`, `CELL_MARKS`, `doll.css`, `readiness.js`, the IPC's variant id of up to 200 characters, and the engines' `callOf`, `setup()`, `chooseVariant()` and `selfCheck()`.
- `select.js` as the plan reads it: `listsHold` (inside `decideSets`, line 1780), `forcedPiece` (597), `fillPool`, `failing`, `createWalk`, `decideSets`, `selectSlots(ctx, call, { explain, required })`, `usedSets`, `SlotBank.switches`. The fix round's `fillPick: 'least'` and `WEAPON_ROLES` touch the Wilderness weapon with nothing kept alone.
- `reasons.js`: `fill()` now lets a value that ends a sentence take the full stop behind its placeholder (`e503f24`); no sentence of 5.7 reads otherwise for it. `FILL_STAT`'s `leastLoss`, `RISK_AMMO`'s `fill`, `REQ_CHOICE_*`, `GOAL_WHY`'s `advice` and `caution`, `describeReq(req, { bossName, self })` and `describeChoice` touch nothing this plan reads or says.
- `validate.js` (`SET_IDS` line 30, `conditionProblems` line 164, the set checks 253–342), `dry-run-required.mjs` 73 and 204, `validate-slayer.mjs` 384, 436 and 444, and the test lines of 4.5.
- Twelve golden pages (the cutter's `GOLDEN`, `GOLDEN` of `test/shared/setup/data.js`, §18.1); the six Wilderness and five Slayer gear pages, Callisto and Kurasks among them.
- The spec sections the plan names exist: §9.11 is the last of §9, so §9.12 is new; §21 is the amendment's last; W§5.6 step 1 and W§11 ruling 6 read as quoted (W§5.6 step 13 gained `cheapestFill`, which D19 does not read).
- The smoke: `seededRunProblems({ sync, engines, settings, checkProgress })`; `testAccount` gained `progress` and `questNames`, beside which `sets: true` is new.
- 5.8 names `measureSetsPass(engines, ctxParts, bank)`, `setsReportLines(pass)` and `setsVerdict(pass)`; the other pass modules take `(stats, line)` for their report lines. Kept as the plan writes it.

### 12.3 Problems for the project lead

- **P1. The progress pass with the banks `void` and `sets`** (task 4, behaviour 6). Stage 3b part 1 added a progress pass to every run of the dry run. Its forms `full` and `tiersOnly` build the account with `testAccount(bank, at, { progress })`, which reads the bank's diaries and Combat Achievements from `test/fixtures/progress/sections.json`; that file holds early, mid, late and edge alone and throws for another bank (`progressSections`). So "the dry run takes `--bank void|sets` and runs every pass with them" fails as written. Either the two banks get sections in that fixture, or the progress pass runs for the four banks alone; the lead rules before task 4.
  - **Settled in task 4** (no ruling had been recorded; the task brief asked for P1 and P2 to be settled before it, so the implementer settled them by the plan's own words and reports it for the lead to confirm): the two banks get sections. `void` takes the invented progress of `late` and `sets` that of `mid`, the banks at whose levels they stand (`LEVELS`). `BANK_PROGRESS` of `cut-progress-fixtures.mjs` gains the two, `sections.json` is cut again, `PROGRESS_BANKS` of `test/shared/progress/data.js` gains them, and the dry run runs every pass with `--bank void|sets`, as behaviour 6 says.
- **P2. The folder of the request log** (rule 3, 2.3, task 4). The plan logs into `SAVED\sets\data\requests.json` (`saved.mjs` learns the folder `sets`); the brief of 2026-10-16 says requests are logged "into `E:\Koding\gearscape-saved-2a\set-alternative\`". Neither folder exists yet. The plan is left as written; the lead names the folder before task 4.
  - **Settled in task 4**: the folder of the brief, `SAVED\set-alternative\` (its README by hand, the answers and the log in `data\`, as `stage-3b` holds them). Rule 3, 2.3, 4.4 and task 4 now say so.
- **P3. The profile of the screenshots** (tasks 10 and 11). `scripts/dev-profile.mjs` builds its profile from `test/fixtures/exporter-logged-in.json` and takes no bank; `scripts/smoke-profile.mjs <dir>` seeds the mid bank. Both carry the gear pages of the fixtures alone, so Theatre of Blood (task 11) is on neither, and no task lists a script that builds a profile with the `sets` bank or over the saved data. The stage 3b part 1 plan took screenshots of static renders instead. The lead says how the screenshots are made before task 10.
  - **Task 10** (no ruling had been recorded): the four screenshots are static renders of the Bosses view from the samples of the view tests with the `sets` bank, captured offscreen at 1,400 × 900, as stage 3b part 1 did. A dev profile with the `sets` bank, and Theatre of Blood for task 11, still need the lead's word.

## 13. As built: the review of the set tabs (2026-12-12)

A second reviewer read the set tabs against the wiki pages and five invented banks. What it found, and what stands now:

1. **The Void helm follows the weapon in hand.** A table of no one class (The Whisperer's) could offer a Void tab with the mage helm beside a ranged weapon. The bonus counts for the weapon's class alone, so the helm is read by the class of the table, else by the weapon's, and where the two differ no tab is offered. The same holds for the sets the default decides on.
2. **A stand-in weapon brings its ammunition** on a Void switches tab as everywhere else (the ammunition step of the no-blank-cells work).
3. **No weapon, no tab.** A set's bonus needs something to fight with.
4. **A bow without arrows keeps the Void tab.** Only a weapon that belongs to the set (the crystal bow, Karil's crossbow) makes missing ammunition a gap of the set. The empty slot says what it lacks, as on any setup.
5. **A stored "Void with switches" follows its base.** The base can change with the bank (Zulrah's Magic or Ranged table); the stored choice opens the switches tab offered now (`offeredTabOf`).
6. **The sentences claim what the wiki says.** The wiki lists the pieces for a setup, not the set (`SET_TAB`, `SET_OFFERED`).
7. **No `SET_TASK_HELM` beside a Salve amulet**, with which the Slayer helmet's bonus does not add up.
8. **Elite Void is a line of its own**, said only where both Elite pieces are worn, with its own page (`upgrade` in `equipment-sets.json`).
9. **The Amulet of the Damned has its own line and page** (`SET_EFFECT` with `item`).
10. **The class of the helm is checked twice more**: rule 21 of `checkTabs` on every setup, and `setNotWorn` of the dry run, which reads the sets table and the weapon's row on its own.
11. **Two tables of one name** put their style in the tab's name: "Best in slot (Team melee) · Void Knight".
12. **Inactive crystal says to charge it first** (`SET_CHARGE_FIRST`).
13. The Barrows sets are called by the brother's name ("the Karil set").

The dry run with the banks `void` and `sets` then showed two cells that stayed blank though the bank had an answer, both fixed in `takeover.js`: the plain Void top and robe stand in for the Elite ones, and a staff with an attack of its own (a Trident) takes the cell of a staff to cast with where the page's setup that names that staff wears the Trident from the bank.
