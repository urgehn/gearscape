# GearScape Stage 2a — Setups for bosses: Implementation Plan

**For agentic workers: implement task by task; each task is done when its tests and the whole suite pass and it is committed.**

**Goal.** Every boss of the official hiscores gets a row in a Bosses view that explains why the account is ready or not, and a setup panel that shows what to wear and what to bring, either picked from the synced bank with one stated reason per choice or as the wiki recommends it. Every sentence comes from the reason catalogue.

**Architecture.** The main process downloads six new wiki datasets through the existing dataset registry and keeps them in the dataset cache. Pure modules under `src/shared` turn dataset values and an account snapshot into plain view models: parsers read wiki cells and pages, the item index resolves wiki names to item ids, conditions and selection pick gear, the inventory module annotates the wiki's 28 slots, and the boss modules join the catalogue and work out readiness. `src/main/engines.js` runs them for the active account, caches by a digest of the account data it reads and by dataset fetch times, and yields to the event loop between bosses. The renderer gets finished view models over three new IPC calls and only lays them out.

**Tech stack.** Electron 44, Electron Forge 7 with webpack, JavaScript ES modules, Vitest 5 under plain Node. No new dependency.

**Specs.**
- Base: `docs/superpowers/specs/2026-10-12-gearscape-account-helper-design.md` ("base §n")
- Amendment: `docs/superpowers/specs/2026-10-13-gearscape-setup-advisor-design.md` ("§n"). Where the two disagree the amendment wins.

Do not read `docs/superpowers/plans/2026-10-13-gearscape-stage-1-foundation.md` (27,000 lines of inlined code). Read the code under `src/` and `test/`.

**Baseline.** Branch `rebuild/account-helper`, 40 test files, 1617 tests. `npm test`, `npm run smoke` and `npm run package` pass before task 1 and after every task.

**Revision.** This plan was revised after an independent review of 26 findings. Section 10 says what was done with each. Section 3.1 lists the questions only the user can answer; each has a default the plan builds until the user says otherwise.

---

## 1. Global Constraints

These bind every task. A task that cannot keep one of them stops and reports; it does not work around it.

### 1.1 Data and network

1. Never read anything under the user's home `.runelite` directory. Never contact `sync.runescape.wiki`.
2. Never print, copy or commit real account data. Fixtures use invented account names ("Test Main", "Iron Tester"), the three synthetic banks of §18.2 and the small fourth bank `edge` of task 3.
3. No task of this plan makes a request to the wiki by itself. Everything uses the saved data of section 2, the dry run of task 19 included. The only exception is the probe of task 19: at most three requests, for the two request forms §20.2 lists as not verified, and only after the user has agreed in the chat (question Q4 of section 3.1). A probe uses the User-Agent `GearScape/2.0 (OSRS account helper; dev)`, makes single serial requests, never loops over items or pages, never crawls, and the task report names every request made. If a task believes it needs any other request, it stops and reports.
4. Tests run under plain Node with no network, no Electron and no real files outside temp directories. Fixtures live in `test/fixtures`. No test reads the saved-data folder of section 2.

### 1.2 Code base rules (enforced by `test/shell.test.js`, `test/renderer/page.test.js`, `test/renderer/views/index.test.js`, `test/preload.test.js`, `test/main/ipc.test.js`)

5. ES modules. Node built-ins are imported with the `node:` prefix.
6. Only `src/main/index.js` and `src/preload.js` import `electron`. Every other module gets what it needs as an argument.
7. `src/shared` imports nothing outside `src/shared`. JSON files under `src/shared/data` count as inside.
8. `src/main/ipc.js` is bundled into the sandboxed preload: it and everything it imports stay free of Node built-ins and of electron.
9. All network and file access happens in the main process. The renderer talks only to `window.gearscape`, and only `src/renderer/index.js` touches it.
10. Renderer modules import only renderer code, shared code, styles and `package.json`. No `fetch`, `localStorage`, `require(` or dynamic `import(`.
11. No inline event handlers. Markup names a handler in `data-action`, `data-input` or `data-enter`; the delegated listeners in `src/renderer/index.js` run it. Every action and input a view defines is used by its markup, and every name its markup uses is defined.
12. Every interpolated value goes through the `html` tag. `raw()` is for constants written in the source, never for data. Only `src/renderer/index.js` writes `innerHTML`.
13. `render(data, state)` is pure: no clock, no global, no change to its arguments. Ages are measured against `state.now`.
14. Images load from `https://oldschool.runescape.wiki/images/` only. External links are `data-action="open-external"` buttons whose URL passes `isAllowedExternal`; no `<a href>`.
15. The production Content Security Policy is unchanged, in `src/index.html` and in `forge.config.js`.
16. A stylesheet styles no class or id that neither the page nor the renderer uses, and uses no token that `app.css` does not define.
17. Unknown is never shown as zero, and never turned into yes or no. A missing account section, a missing dataset, an unresolved wiki name and an unparsed wiki note are shown as such.
18. UI text is English.

### 1.3 Setup Advisor rules

19. Every sentence the Setup Advisor shows comes from the reason catalogue (§9) through `reasonSentence()`. No module composes a sentence. Labels of controls and headings ("From my bank", "Inventory", "Other inventories on this wiki page") are UI text, not reasons, and state no fact about the account.
20. Sentences say "not found in your synced bank". No string in `src/` contains "you do not own" or "you don't own".
21. Every `Reason` carries a provenance (`WIKI`, `RULE`, `ESTIMATE`, `ACCOUNT`) and is created with `reason(code, params)`, which rejects an unknown code and a missing parameter.
22. Pure logic takes plain data in and returns plain data out: no `Map` or `Set` crosses IPC, no function reads the clock (callers pass `now` or raw timestamps), and building the same thing twice gives the same result.
23. Curated tables are passed to pure functions as arguments. Only `src/main/index.js` imports `src/shared/data/index.js`; scripts read the JSON files with `readFileSync`.

### 1.4 Process

24. Test first: write the named tests of a task, see them fail, then write the code.
25. One commit per task on the current branch. Message as given in the task, with a second `-m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. Never push. Never rewrite history. Never `--no-verify`.
26. Dev scripts live under `scripts/`, are `.mjs`, run under plain Node 22.7 or newer, and may import modules from `src/shared` and `src/main` that do not import electron. They take the saved-data root as `--saved <dir>` and never hard-code it. The root they are given is the stable copy made in task 0, never the session scratchpad.
27. A number a test pins that is not stated in the amendment is worked out by hand from the fixture and written next to the assertion as a comment that shows the working. If a figure the amendment states cannot be reproduced within the tolerance the task gives, the task stops and reports; it does not adjust the algorithm to fit.

---

## 2. Saved data

All paths are under one root, called `SAVED` below. The data was collected in the scratchpad of the planning session on the development machine, written here without the user name:

`%LOCALAPPDATA%\Temp\claude\E--Koding-gearscape-electron--claude\eacf9e63-b97d-4a8b-8a86-6c6419c89d4a\scratchpad`

(`$env:LOCALAPPDATA` in PowerShell, `$LOCALAPPDATA` in Git Bash.) That folder lies under `Temp` and belongs to one session, so temp or session cleanup can remove it at any time. **Task 0 copies the files of the table below to a stable folder outside the repository and outside `Temp`. From task 1 on, `SAVED` means that copy**, and every task report states the path it used.

The copy is not part of the repository and nothing in the repository depends on it at run time or in a test. Tasks 3, 5, 7, 10, 14, 15 and 19 read it (to cut or re-cut fixtures, to validate tables, to check the parsers and to seed the dry run). If it is gone, such a task stops and reports; it does not fetch the data again on its own.

| What | Path under `SAVED` | Shape |
| --- | --- | --- |
| Gear-table page wikitext, 155 pages | `review-opus2-b41c/data/recpages_0.json` … `recpages_3.json` | MediaWiki answer, `query.pages[]: { title, revisions: [{ timestamp, slots: { main: { content } } }] }`. No `revid` (fetched with `rvprop=content\|timestamp`). |
| `recommended_equipment` bucket with cells, 477 rows | `critic-9c41/receq.json` | `{ bucket: [{ page_name, page_name_sub, json }] }`. `json` is a string; parsed it is `{ "Recommended Equipment": { <slot>: [cellHtml, …] }, style }`. Slot keys: `head neck cape body legs hands feet ring shield ammo weapon special 2h`. Array index 0 is wiki row 1; no empty cells; lengths 1 to 6. |
| The same bucket, page names only | `wiki-research-7f3a/bq/recequip_all.json` | 477 rows of `{ page_name }`. It has no cells. Use `critic-9c41/receq.json` for cells. |
| `infobox_item` bucket, 16,900 rows | `review-opus2-b41c/data/items_0.json` … `items_3.json` | `{ bucket: [{ page_name, page_name_sub, item_name, item_id: [string], version_anchor?, default_version, tradeable }] }` |
| `infobox_monster` bucket, 3,275 rows | `review-opus2-b41c/data/mon_all.json` | `{ bucket: [{ page_name, page_name_sub, name, id: [string], combat_level, slayer_level?, slayer_experience?, slayer_category?: [string], assigned_by?: [string], default_version }] }`. No `attribute` field. |
| The same bucket with `attribute`, Vorkath only | `wiki-research-7f3a/bq/monster_vorkath.json` | Shows the field: `attribute: ["dragon","undead","fiery"]`. |
| DPS-calculator files | `wiki-research-7f3a/dl/tools_equipment.json`, `tools_equipment_aliases.json`, `tools_monsters.json` | As the stage 1 datasets. Monster rows carry `attributes: [string]`, `name`, `version`. |
| Prices | `wiki-research-7f3a/v2/mapping.json`, `wiki-research-7f3a/v2/latest.json` | As the stage 1 datasets. |
| Page `Boss` | `progress-research-7k2/boss.wiki` | Wikitext. |
| Page `Guide:Bossing Ladder` | `progress-research-7k2/bossing_ladder.wiki` | Wikitext. |
| `money_making_guide` bucket, 642 rows | `progress-research-7k2/mmg1.json`, `mmg2.json` | `{ bucket: [{ page_name, value, json }] }`; `value` is a decimal number in a string (247 of the 642 have a fraction, 37 are below zero). |
| `combat_achievement` bucket, 655 rows | `progress-research-7k2/ca_0.json`, `ca_500.json` | `{ bucket: [{ page_name, id, name, tier, monster, type, task }] }` |
| Quest names, 232 | `progress-research-7k2/quest_bucket.json` | `{ bucket: [{ page_name, … }] }` |
| Page `Item set` (Grand Exchange sets) | `plan-2a/data/itemsets_0.json` | MediaWiki answer with `revid`. Rows look like `\|{{plinkt\|Dharok's armour set}}` followed by a cell holding `{{GEP\|Dharok's helm}}+{{GEP\|Dharok's platebody}}+…`. |
| Three synthetic banks | `review-opus2-b41c/data/fixture-banks.json` | `{ early, mid, late: { describe, items: [{ id, qty, name }] } }` |
| RuneLite kill-count names | `rl-research-7f3a/ChatCommandsPlugin.java` | Source of `longBossName` and the kill-message patterns. |
| RuneLite Slayer task names | `review-opus2-b41c/data/rl_task_names.json`, `rl_Task.java` | The 152 names of §20.1. |
| Exporter schema | `critic-9c41/ade/SCHEMA.md`, `review-opus2-b41c/data/ade_SlayerBuilder.java` | Field names for `slayer`, `combatAchievements`, the storage containers. |
| Reference scripts | `review-opus2-b41c/scripts/` (`lib.mjs`, `r2_parse.mjs`, `r2_model.mjs`, `r2_variant.mjs`, `r2_cells.mjs`, `r2_notes.mjs`, `an_inv.mjs`, `an_pair.mjs`, `r3_banks.mjs`) | Read them for the method. They are measurement code: they skip conditions, the label hint, sets and `FILL_STAT`. Do not copy them. |

`scripts/data/saved.mjs` (task 3) is the one module that knows these paths.

---

## 3. Decisions this plan makes where the amendment leaves room

Reviewers: these are deliberate. Each names the section it refines.

| # | Decision | Why |
| --- | --- | --- |
| D1 | One dataset `gear-tables` holds, per page, the wikitext **and** the bucket rows it was validated against (§3.1, §5.1 step 1, §17.6). The `recommended_equipment` request with `limit(5000)` is the first request of its loader. | A page's wikitext and bucket rows are only useful as a matched pair. Keeping the pair together is what makes "keeps its last good parse" possible per page. |
| D2 | The dataset registry passes the last good value to a loader: `load(http, { previous })`. | The revision check of §3.1 needs it. Nothing else in the registry changes. |
| D3 | Dataset values hold wiki answers in normalised but unparsed form (wikitext, bucket cells). Parsing into variants happens in `engines.js`, memoised per page and revision. | Parsers stay pure and testable in `src/shared`; a parser fix needs no new download. |
| D4 | `buildSetup(ctx, call, mode)` takes a prepared context and a per-call object instead of `(activity, variantId, mode, account, datasets)` (§8.1). Every function of 5.9 to 5.12 takes the same pair. | The context (ownership, item index, condition index, weapon order) is built once per account and dataset state and reused for every boss. What differs per boss (the activity, the variant, the task context, the kill-count lookup) travels in the call object, so no function has to guess it. |
| D5 | The list uses `summariseVariants()`, which runs the same slot walk as `buildSetup()` without collecting explanations. Full `SetupResult`s are built only by `setup.get`. | The list and the detail can then never disagree, and the list stays cheap. |
| D6 | Step 3 of §8.3 (required and protective items) is not built in stage 2a, because `slayer-required-items.json` belongs to stage 3a (§19). No `REQUIRED`, `MISSING_REQUIRED`, `SKIP_TWO_HANDED`, `INV_REQUIRED` or `INV_AUTOFINISH` reason is emitted before 3a. | The table does not exist yet. The reason catalogue already contains the codes. |
| D7 | The generic checklist (§10.5) is stage 3a (§19). A boss variant without a wiki inventory has `inventory: null` and the panel shows no inventory block. | §19. |
| D8 | Combat-level lines of the `Boss` page that carry the footnote "Combat level requirements can be ignored by Slayer masters" are not hard requirements and are dropped by the parser. As built in task 13 (rule 6), a combat level with any footnote is dropped: six of the seven on the page carry that footnote; the seventh, the Alchemical Hydra's 75, carries a footnote that says which master assigns the task, and is dropped with them although it is that master's own requirement and is not waived (open point of task 13). | The footnote says they are waived on request. A dropped line can never lock a boss wrongly. |
| D9 | A requirement line of the `Boss` page that the grammar of task 13 does not recognise becomes `{ t: 'manual', text }`, which evaluates to `unknown`. `boss-keys.json` may replace a boss's page-derived list with a curated `hardOverride`, with its source URL. | "Another player, or Pet rock and Rune thrownaxe, or 85 Agility" is not worth a parser. Unknown stays unknown unless a person decided. |
| D10 | Quest names are matched without a curated alias table: case-insensitive, a leading "The " ignored, and a wanted name `X` also matches the one account quest named `X - …`. No match is `unknown`, never `unmet`. | "Desert Treasure II" on the wiki is "Desert Treasure II - The Fallen Empire" in the exporter. |
| D11 | Grand Exchange set items in the bank count as their pieces (base §7). The pick then carries `WIKI_EQUIVALENT` with the set's name as `ownedName`. | The catalogue has no sentence for "unpack this set"; `WIKI_EQUIVALENT` states exactly what was found. |
| D12 | `setup.get` takes an optional third argument `{ onTask: true }` for the switch "I am on a Slayer task for this boss" (§7.4). The preload packs the three arguments into the one object the handler takes. | The switch lives "for that view until the app closes", which is the renderer's view state. It belongs to the account it was set for: the view clears it when another account becomes active (task 18). |
| D13 | A view module may define `smoke(ctx)`. In a smoke run the renderer calls it after opening the view. `view.load(api, state)` gets the view's state as a second argument. | The Bosses view has to open one setup in both modes in the smoke run, and its load depends on which boss is open. |
| D14 | `npm run smoke` runs the app twice: once on an empty profile (as today) and once on a profile seeded from the test fixtures. Neither pass makes a network request: in a smoke run the app itself answers every request for a wiki image with a built-in 1 by 1 picture and records any other outbound request as a problem (task 19). | The first run keeps proving the first offline start. The second proves the Bosses view with data. The seeded views show item icons; without the stand-in every smoke run would ask the wiki for dozens of pictures, and would fail offline. |
| D15 | When the `infobox_monster` request fails with `attribute` selected, the loader repeats it without the field and fills attributes from `monsters.json` by monster name and version, inside the same loader (§20.2). There is no separate `monsters.json` dataset in 2a. | The fallback is an open point of §20.2 that must work; a second dataset would exist only for it. |
| D16 | `ca` and `qp` requirements evaluate to `unknown` in 2a. | No stage 2a data source says whether a Combat Achievement tier's reward is claimed, or how many quest points the account has. |
| D17 | No `engines-ready` event (base §3). The Bosses view reloads on `account-changed` and `data-status`, as the Bank view does. | The call answers when the work is done; an event would add a second path to the same state. |
| D18 | Fixture files hold wiki answers in the shape the API returned them. Golden page wikitext is stored whole. Everything else is cut to the rows the tests need. | §18.1 says "stored as fetched". Measured after task 3, the folder is 2.27 MB (pages 0.65, bucket rows 0.32, weapon lists 0.18, item rows 0.29, equipment 0.39, prices 0.19, the rest 0.25; units of 1,000,000 bytes). The size test allows 3 MB. |
| D19 | In the weapon index of §8.5, a blowpipe's S includes the ranged strength of the best dart found in the synced bank. | The rule text says "0 when the weapon takes none", but the figure the amendment verified, "Toxic blowpipe with rune darts 533", only comes out with the dart's 26 added (without it the index is 407). The plan follows the verified figure. |
| D20 | A row of `boss-keys.json` names its ladder row by the row's label when the label is what tells two rows apart (The Corrupted Gauntlet, Tombs of Amascut: Expert Mode), else by the link target. | Several ladder rows share one link target. |
| D21 | In the pairwise weapon count of §8.5 a weapon's position in a list is its best (row, tier) over **all parts** of the cells. | Measured on the 477 saved bucket rows, counting the pictures of a cell as the amendment did: all parts give exactly the amendment's five powered-staff counts (25 to 3, 42 to 0, 32 to 0, 24 to 1, 15 to 0); first parts only give 24 to 2, 37 to 0, 30 to 0, 23 to 1, 14 to 0. The app's cell parser also reads an alternative that is named by a plain link (task 6 rule 10), and three weapon cells name the Trident of the Swamp that way next to the Trident of the Seas; the order the app builds therefore has 35 to 0 where the amendment has 32 to 0, and the four other counts as the amendment has them (task 10). |
| D22 | `SetupResult.variantReason` may be `null` (§4 and §8.8 say "always one of the two"). With a known bank: `VARIANT_USER` when the stored choice is this variant; `VARIANT_DEFAULT` when no stored choice names a variant of the activity and this variant is the first of `orderVariants`; otherwise no line. With an unknown bank: no line. | With an unknown bank and for an example variant there is no `filled` and `listed`, and "fits your synced bank best" would be false. The same holds for a variant asked for by id that is neither stored nor the default, and "Shown first" is false of the best fit while the account's own choice is the one shown first. |
| D23 | An inventory is not annotated at all when the bank is unknown, or when the item index is partial (no `item-index` copy): cells keep the wiki's text, and have no status, no reason, no have count and no price. `supplyGaps` is empty in both cases (§10.2, §3.3 "Failure", §1 principle 3). | Marking 28 cells "not found" for an account whose bank was never synced turns unknown into no. With a partial index class pages such as "Prayer potion" resolve to no id, so every supply would look missing. |
| D24 | An `item` or `gp` requirement that is not found is `unmet` only when bank, inventory and worn items are all known (the `complete` flag of the owned pool); otherwise it is `unknown` (base §9.1, §13.3). | In the zero-install mode only the bank at the last logout is known. A hammer or rope carried at logout would lock General Graardor or Kalphite Queen with "Missing: …", which asserts absence from partial knowledge. Whether a not-found item may lock a boss at all is question Q2. |
| D25 | SUPERSEDED by the answer to Q1 (section 3.1): `BANK_AGE` is emitted for every source, with the sentence "last changed {age} ago" for a file-dated one, and the panel shows no chip. As first built: `BANK_AGE` is emitted only when the bank comes from a source that dates its data by capture (`exporter`). For a file-dated source (`questhelper`) no `BANK_AGE` note is emitted and the panel shows the stage 1 freshness chip of the bank instead, which words the time as "changed … ago" (§9.5, §8.8). | For a file-dated source `at` is when the app first saw the value, not when the bank was captured, so "3 h old" can describe a bank that is a week old. Stage 1 words it "changed" for that reason. A second catalogue sentence is question Q1. |
| D26 | An id that has neither an own `equipment.json` row nor an alias takes its variant class from its item-index version (`Locked and broken`, `Locked and mangled`, `Broken`, `Damaged` → broken; `Inactive`, `Uncharged`, `Empty`, `Unlit`, `Locked + Uncharged` → uncharged; else usable; the exact rule, by whole words, is in 5.5), and its slot, stats and condition rows from another id of the same item page that has a row (`pageBaseId`, 5.5) (§6.3). | 248 ids on equipment pages are such ids. Among them are the "(l) (broken)" and "(l) (mangled)" Void pieces 33464 to 33494, which would otherwise count as usable and escape the set rule, and the ids a bank really holds for Graceful pieces and the Max cape (`equipment.json` has only their worn ids), which must stay wearable. |
| D27 | A `FILL_STAT` candidate is never an id that an alternative of the same slot's wiki list resolves to, and never a piece of a set that is off (§8.5). | The fill sentence starts "Not on the wiki's list for this setup". An item that is on the list but was passed over there would make that sentence false, and a set piece could be worn without its set. |
| D28 | The label hint ignores the phrase "Akkha's shadow" (§8.4). The phrases to ignore are one constant in `weapons.js`. | On the saved data the hint fires on 21 of 435 tables. One of them is the Tombs of Amascut table with the style "Akkha's shadow" (a monster), where the `shadow` rule would produce the false note "The wiki wrote this setup for Akkha's shadow. None was found in your synced bank." |
| D29 | `bosses.list()` returns a `BossListView` (5.13), whose `rows` are the `ReadinessResult`s of §16.7 with catalogue fields added, next to the bank state, the missing datasets and an error count (the rows of the boss table that are not in the list). | The view needs the bank state and the missing datasets once, not per row, and must be able to say that a row could not be built. |
| D30 | The dry run of task 19 reads a cache seeded from the saved data and is offline unless `--probe` is given. `--probe` makes at most three requests, for the request forms of §20.2 that were never run, and only after the user agreed (Q4). | The saved data already holds everything a full download would fetch (about 17 requests and 9 MB). The rule on wiki access asks for saved data instead of new requests. |
| D31 | The account cache of the engines is keyed by a digest of the section values and manual entries the engines read, plus the bank's capture time and source, not by the account revision. | While the player is logged in with the exporter every 20-second sync cycle raises the revision, because the snapshot time changes even when no value does. A revision key would rebuild all 71 rows every cycle. |
| D32 | Unresolved wiki names are not written to a log file in stage 2a (§6.5 asks for a log). They are kept in `Activity.unresolved`, listed with their first page by `check-parsers.mjs` and counted by the dry run. | The list a person needs to extend the group table is the one the parser check prints. A log file in the user's profile is stage 4. |
| D33 | The six wiki API loaders use an HTTP client of their own with `maxConcurrent: 1`. Prices and the calculator files keep the shared client. | §3 says serial requests. The shared client runs two at a time, and the app asks for every dataset at start. |
| D34 | Where the catalogue has no sentence that is true for a case, no reason is emitted for it. Tasks 11 and 12 each have a decision table with one line per such case. | Rule 19: no sentence is composed, and a catalogue sentence is not bent to a case it does not describe. The cases are question Q3. |
| D35 | The tests use a fourth, small bank `edge` and one synthetic gear table besides the three banks and twelve pages of §18. | No golden page lists a Black mask, a Dharok's piece or a Shayzien (5) piece, and none of the three banks holds a broken item, so invariants 7, 8 and 9 would pass without testing anything for them. |
| D36 | The variant strip orders: plain table variants in wiki order, then special-purpose ones, then those with a failed requirement, then the tables that list only a part of a setup (F1 of section 11), then wiki examples (§16.2 names the special-purpose and failed-requirement groups; the place of the other two is this plan's). | §16.2 puts failed-requirement and special-purpose variants last. Examples have no ranks to choose from and come after everything that has. |

### 3.1 Questions for the user

These need the user's word. Each has a default that is safe without an answer; the task named builds the default and its report repeats the question.

**Answered on 2026-10-13** (built in section 11, "Polish after the user's rulings"; the table below is kept as it was asked):

- **Q1 — yes.** `BANK_AGE` has a second sentence for file-dated sources, "Bank data: {source}, last changed {age} ago.", and is emitted for every source. D25 is superseded; the freshness chip left the panel.
- **Q2 — the sentence changes, the logic stays.** An item or GP requirement that was not found reads "{text}: not found in your synced bank." (`REQ_NOT_FOUND`). It still locks the boss only when bank, inventory and worn items are all known.
- **Q3 — the catalogue grows by one sentence.** Every row of the condition table carries its rule as text, and an item a condition of the table passes over without a wiki note says that rule (`SKIP_RULE`, provenance RULE). A piece of a complete set that the lists cannot hold in full stays silent. The other cases keep the handling of the tables.
- **Q5 — yes, and the workaround is undone.** The best candidate by the ordered metrics is always worn; the sentence is "Not on the wiki's list for this setup. Highest {metric} among the items found in your synced bank that this setup can use ({value})."
- **Q4 — yes, and run.** `node scripts/dry-run.mjs --saved … --probe` was run once on 2026-10-13 and sent 2 requests to `oldschool.runescape.wiki` (the third, held in reserve for a request that fails on the way, was not needed). Both request forms of §20.2 are verified: the revision check without content answered all 50 titles with a revision id (7,377 bytes); `infobox_monster` with `attribute` answered 3,275 rows without an error (675,416 bytes), 943 with attributes, none with an empty list, 2,332 without the field. Neither fallback of §20.2 was needed.

| # | Question | Default built until answered | Task |
| --- | --- | --- | --- |
| Q1 | The catalogue's `BANK_AGE` sentence is "Bank data: {source}, {age} old." For a bank read from Quest Helper the age is the time since the app first saw the value, not the bank's age. May the catalogue get a second sentence for file-dated sources, for example "Bank data: {source}, last changed {age} ago."? | D25: no `BANK_AGE` note for a file-dated source; the panel shows the stage 1 freshness chip of the bank. With a yes, task 2 adds the sentence as a variant chosen by `FILE_DATED_SOURCES`, `BANK_AGE` is emitted for every source and the chip is dropped from the panel. | 2, 11, 17 |
| Q2 | May an access item that was not found (a hammer, a rope, a key) lock a boss at all, and should the sentence for an item say "not found in your synced bank" instead of the catalogue's "Missing: {text}."? | D24 and the amendment as written: a not-found item is `unmet` and locks the boss only when bank, inventory and worn items are all known; the sentence is `REQ_MISSING`. | 2, 15 |
| Q3 | Six cases have no catalogue sentence that fits exactly (decision tables of tasks 11 and 12, and rule 12 of task 15): a crystal piece passed over although the set is complete, because the bow is not the weapon; a condition from the condition table that is unmet and has no wiki note; a piece of a complete set that the variant's lists do not hold in full, so that the set cannot be worn from them (found in task 11: the mid bank's Dharok's platebody on a table that lists "Barrows platebody" and no greataxe); a Rune pouch cell satisfied by a Divine rune pouch; a class member made of two potions; and, in the boss list, a variant whose weapon is a fill although a weapon of its wiki list was found and passed over (broken, marked "I can't use this", listed for a set the account lacks), where "None of the wiki's weapons for {variant} was found in your synced bank" is false. Is the handling in those tables acceptable, or should the catalogue grow? | The tables: no reason for the first three, the `INV_DOSE` sentence for the fourth, the amendment's own member name "Super attack with Super strength" as `chosen` for the fifth, and for the sixth neither `GEAR_OK` nor `GEAR_GAP` (the row's `gear.weapon.wikiRow` is `null`, and the setup panel says why the weapon was passed over). | 11, 12, 15 |
| Q4 | May task 19 send up to three requests to `oldschool.runescape.wiki` to try the two request forms §20.2 lists as never run (the revision check without content, and `infobox_monster` with `attribute`)? | No request is made. The dry run stays offline, and the report says that the two forms remain unverified. | 19 |
| Q5 | The catalogue's sentence for a fill is "Not on the wiki's list for this setup. Highest {metric} found in your synced bank ({value})." It speaks of everything found, also of items that may not fill the slot (a piece of a set, task headgear off task, an item the slot's own list names and passes over). May the catalogue get a wording limited to what may be used, for example "Highest {metric} among the items found in your synced bank that this setup can use ({value})."? | F7 of section 11: the sentence is kept and made true. The bonus named is one that nothing found for the slot has more of; where the best candidate leads in none, the candidate that does lead in one is worn instead (the mid bank's Proselyte sallet, prayer bonus 4, in place of the Helm of Neitiznot on 63 boss variants); where no candidate leads in anything, the slot stays empty with `KEEP_EMPTY` `nothingUseful`, which is then not exact either (it does not happen with the three banks on the saved data). With a yes, `fillSlot` compares the candidates alone again, the best candidate is always worn, and `checkSetup` rule 9c is narrowed to the candidates. | section 11 |

---

## 4. File Structure

`C` = create, `M` = modify. One line per file.

### 4.1 `src/shared` — pure logic

| | File | Responsibility |
| --- | --- | --- |
| M | `src/shared/account.js` | `storage` section source; `manual` gains `unusable`, `variantChoice`, `slayerVariant`. |
| M | `src/shared/format.js` | `formatDuration`, `formatSeconds`, `formatDay` for reason sentences. |
| C | `src/shared/sources.js` | Labels of the sync sources (moved out of the freshness chip so reasons can use them). |
| M | `src/shared/items/owned.js` | `ownedCounts(account)`, `poolComplete(account)`; storage as a location of the stage 1 pool. |
| C | `src/shared/items/wikiIndex.js` | Normalises `infobox_item` rows, builds the item index (with lookups by equipment name and by alias, and the class of an id without an equipment row), resolves group tables, `resolveName()`. |
| C | `src/shared/items/ownership.js` | Set expansion, variant class, `createOwnership()` with `find(ref)`, `poolComplete` and `counts`. |
| C | `src/shared/requirements/evaluate.js` | The requirement model of base §9.1: `evaluateReq`, `describeReq`, quest and diary name matching (`sameQuest`, task 15). |
| C | `src/shared/setup/reasons.js` | The reason catalogue of §9: `reason()`, `reasonSentence()`, `checkReason()`. |
| C | `src/shared/setup/wikitext.js` | Comment stripping, balanced template scan, parameters, heading path, tabber position, the cut of a text into its top-level templates, links and words (`topLevel`, task 13), plain text. |
| C | `src/shared/setup/gearCell.js` | Bucket gear-cell grammar (§5.1 steps 3–8) and footnotes (step 9). |
| C | `src/shared/setup/invTemplates.js` | `{{Inventory}}`, `{{Rune pouch}}`, `{{Equipment}}`, `{{Loadout}}` (§5.2–5.5). |
| C | `src/shared/setup/page.js` | Bucket-row normalisation, alignment (§5.1 steps 1–2), tabs and labels (§5.6), pairing (§5.7): `parsePage()`. |
| C | `src/shared/setup/conditions.js` | Condition table index, sets, conditions from notes (§7.3), `evaluateCondition()` (§7.4). |
| C | `src/shared/setup/activity.js` | Turns parsed pages into an `Activity`: resolves names, sets `slotOk`, combat class, `multiStyle`, `special`, `requires`. |
| C | `src/shared/setup/weapons.js` | Weapon class, hands, ammunition kind (§8.6), the label hint (§8.4). |
| C | `src/shared/setup/fill.js` | `FILL_STAT` (§8.5): wiki pairwise order, the index, magic order, slot metrics. |
| C | `src/shared/setup/coverage.js` | The constants of §8.2 in one file: `q`, weights, coverage, default-variant order. |
| C | `src/shared/setup/select.js` | The slot walk of §8.3: `selectSlots()`. |
| C | `src/shared/setup/inventory.js` | The classes of consumables and what is said of a wiki inventory (§10.2–10.4): `buildClassIndex()`, `annotateInventory()`, `supplyGaps()`, `checkInventory()`. |
| C | `src/shared/setup/recommended.js` | The Recommended view model (§8.7): `recommendedSlots()`; and the example loadouts with their owned marks, which both modes show: `exampleLoadouts()`. |
| C | `src/shared/setup/context.js` | `createSetupContext()` and `reqContext()`: the per-account context and the requirement context every setup function shares. `refView()` and `namedId()`: a wiki name as every view model carries it, and the item the name itself names. |
| C | `src/shared/setup/buildSetup.js` | `summariseVariants()`, `defaultVariantId()`, `readinessVariantId()`, `buildSetup()`, `checkSetup()` (§8.3 step 10, §18.3). |
| C | `src/shared/bosses/monsters.js` | Normalises `infobox_monster` rows and cleans Slayer categories (§11.1). |
| C | `src/shared/bosses/wikiTable.js` | Reads the tables of a wiki page by column (`wikiTables`), for the two parsers below. Added in task 13. |
| C | `src/shared/bosses/bossPage.js` | Parses the Requirements column of the page `Boss`; reads the icon template `{{SCP}}` (`scpOf`). |
| C | `src/shared/bosses/ladder.js` | Parses `Guide:Bossing Ladder`: tier, recommended levels, quest gates; the order of the tiers (`LADDER_TIERS`). |
| C | `src/shared/bosses/catalogue.js` | Joins `boss-keys.json` with the datasets into `BossEntry` rows (§13.1, §13.6, §13.7): `buildCatalogue()`; and what the page `Boss` asks of a row: `pageHard()`. |
| C | `src/shared/bosses/onTask.js` | `bossOnTask()` (§11.4). |
| C | `src/shared/bosses/readiness.js` | `buildReadiness()`, `sortReadiness()` (§13.2–13.5). |
| C | `src/shared/data/index.js` | Imports the eight JSON tables and exports them as one `tables` object. |
| C | `src/shared/data/validate.js` | Pure validators for every curated table. Used by scripts and tests, not by the app. |
| C | `src/shared/data/boss-keys.json` | 71 rows: one per boss activity of the hiscores. |
| C | `src/shared/data/wiki-groups.json` | §6.4. |
| C | `src/shared/data/item-conditions.json` | §7.1 rows and §7.2 sets. |
| C | `src/shared/data/item-equivalents.json` | §6.6: 26 rows, each an item the lists name and the items that count as it. |
| C | `src/shared/data/variant-rules.json` | §8.2 label rules. |
| C | `src/shared/data/powered-staff-order.json` | §8.5 order. |
| C | `src/shared/data/consumable-classes.json` | §10.4. |
| C | `src/shared/data/item-sets.json` | Grand Exchange set item → pieces (base §8). |

### 4.2 `src/main` — datasets, files, IPC

| | File | Responsibility |
| --- | --- | --- |
| M | `src/main/wiki/index.js` | Six new dataset definitions; `load(http, { previous })`; the serial client for the wiki API loaders (D33). |
| C | `src/main/wiki/api.js` | Bucket queries with paging; page-content and revision-check requests with batching and redirects; `loadFirstValid` (moved here from `index.js`). |
| C | `src/main/wiki/gearTables.js` | Loader of `gear-tables`. |
| C | `src/main/wiki/itemIndex.js` | Loader of `item-index`. |
| C | `src/main/wiki/monsters.js` | Loader of `monsters`, with the fallback of D15. |
| C | `src/main/wiki/bossSources.js` | Loaders of `boss-pages`, `money-making`, `combat-achievements`. |
| M | `src/main/sync/exporter.js` | Slayer fields, Combat Achievement task lists, the `storage` section. |
| M | `src/main/sync/runeliteConfig.js` | The four new Slayer fields as `null`. |
| M | `src/main/sync/accountStore.js` | `cleanManual`, `revive` and `absorb` know the three new manual fields. |
| M | `src/main/settings.js` | `setupMode`, `slayerAutoOpen`. |
| M | `src/main/engines.js` | The `storage` section as a source of the Bank view (task 1). `bosses()`, `setup()`, `chooseVariant()`, `warm()`, `selfCheck()`, with caches and yields (task 16). |
| M | `src/main/ipc.js` | Channels `bossesList`, `setupGet`, `setupChoose`. |
| M | `src/main/index.js` | Hands `settings` and `tables` to the engines; the serial wiki client; warms the engines; seeded smoke run; the request stand-in of a smoke run. |
| M | `src/main/smoke.js` | `hold(promise)`, the seed folder of a smoke run, the rule for what a smoke run does with an outbound request, and what a run on the seeded profile must show (`seededRunProblems`). |
| M | `src/preload.js` | `bosses.list`, `setup.get`, `setup.choose`. |

### 4.3 `src/renderer`

| | File | Responsibility |
| --- | --- | --- |
| C | `src/renderer/components/reasonLine.js` | One reason as a line: sentence, provenance tag, severity. |
| C | `src/renderer/components/inventoryGrid.js` | The 4 by 7 grid, the aggregated lines, the rune pouch. |
| C | `src/renderer/components/setupPanel.js` | Mode switch, variant strip, setup notes, slot rows in both modes, carry list, other wiki setups; the address of a wiki page (`wikiPageUrl`); the two modes with their labels (`SETUP_MODES`, exported in task 18 for the Settings card). |
| C | `src/renderer/datasetLabels.js` | The wiki datasets by the names the app shows for them (`datasetLabel`): the Settings table and the "not downloaded yet" notices. Added in task 17; the labels were a constant of the Settings view. |
| M | `src/renderer/components/freshnessChip.js` | Takes `sourceLabel` from `src/shared/sources.js`. |
| C | `src/renderer/views/bosses.js` | Boss list with filters; boss detail with readiness and the setup panel; ties its view state to the account the list came back for. |
| M | `src/renderer/views/index.js` | Registers the Bosses view. |
| M | `src/renderer/views/settings.js` | The setup-mode entry; labels of the new datasets (from task 17 on through `datasetLabel` of `src/renderer/datasetLabels.js`). |
| M | `src/renderer/views/account.js` | The collection-log sentence of §13.6. |
| M | `src/renderer/views/bank.js` | The location label "Storage" and the freshness chip of the storage section. |
| M | `src/renderer/loader.js` | `view.load(api, state)`. |
| M | `src/renderer/index.js` | In a smoke run, lets every view that defines `smoke(getContext)` take its steps once it is on screen. |
| C | `src/renderer/styles/setup.css` | Styles of the setup panel and the inventory grid. |
| C | `src/renderer/styles/bosses.css` | Styles of the boss list and detail. |

### 4.4 `scripts`

| | File | Responsibility |
| --- | --- | --- |
| C | `scripts/data/saved.mjs` | Reads the saved data of section 2 and returns raw rows and pages. |
| C | `scripts/fixtures/cut-setup-fixtures.mjs` | Cuts every file under `test/fixtures/setup/` from the saved data. |
| C | `scripts/fixtures/setup-extra-names.json` | Item names the fixture slices must contain besides those on the golden pages. |
| C | `scripts/data/validate-curated.mjs` | Validates the six item tables against the full saved data. |
| C | `scripts/data/seed-cache.mjs` | Writes a dataset cache folder from the saved data through the app's own dataset loaders, which it hands a client that answers from that data (for the dry run and the smoke profile). |
| C | `scripts/data/build-item-sets.mjs` | Builds `item-sets.json` from the saved `Item set` page. |
| C | `scripts/data/build-boss-keys.mjs` | Proposes and validates `boss-keys.json` against the full saved data. |
| C | `scripts/data/check-parsers.mjs` | The parser check of §18.3 over all 155 pages. |
| C | `scripts/smoke-profile.mjs` | Builds the seeded smoke profile from the test fixtures, with the cache writer of `seed-cache.mjs`. |
| M | `scripts/smoke.mjs` | Runs the fresh and the seeded pass. |
| C | `scripts/dry-run.mjs` | Dry run over the full saved data, offline, that prints counts only; the optional probe of D30. |

### 4.5 `test`

| | File | Covers |
| --- | --- | --- |
| C | `test/fixtures/setup/pages/*.json` (12) | Golden page wikitext. |
| C | `test/fixtures/setup/bucket-rows.json` | Bucket rows of the 12 pages. |
| C | `test/fixtures/setup/weapon-lists.json` | Weapon and `2h` cells of all 435 tables that have one, reduced to item tokens and separators, with each table's style and (from task 7) tab label. |
| C | `test/fixtures/setup/item-rows.json`, `equipment.json`, `aliases.json`, `mapping.json`, `latest.json`, `monster-rows.json`, `boss.wiki.txt`, `ladder.wiki.txt`, `money-making.json`, `combat-achievements.json`, `quests.json`, `banks.json`, `README.md` | Slices and sources. |
| C | `test/shared/setup/data.js` | Loads the fixtures and builds memoised dataset values, index, pages, activities and contexts for the tests. |
| C | `test/shared/setup/*.test.js`, `test/shared/items/wikiIndex.test.js`, `ownership.test.js`, `test/shared/requirements/evaluate.test.js`, `test/shared/bosses/*.test.js`, `test/shared/data/curated.test.js`, `bossKeys.test.js` | One test file per new shared module, plus `golden.test.js` and `invariants.test.js`. |
| C | `test/main/wiki/api.test.js`, `gearTables.test.js`, `itemIndex.test.js`, `monsters.test.js`, `bossSources.test.js` | Loaders with a fake `http`. |
| C | `test/main/wiki/fakeWiki.js` | The fake `http` of the loader tests: holds bucket rows and pages, reads a request URL the way the wiki would and answers in the shapes of the saved answers. |
| C | `test/renderer/components/reasonLine.test.js`, `inventoryGrid.test.js`, `setupPanel.test.js`, `test/renderer/datasetLabels.test.js`, `test/renderer/views/bosses.test.js` | Components, the dataset labels and the view. |
| C | `test/scripts/checkParsers.test.js`, `test/scripts/smokeProfile.test.js`, `test/scripts/dryRunReport.test.js` | The parser check (task 7), the seeded smoke profile and the dry-run report. |
| M | Existing tests of every modified file, `test/renderer/views/samples.js`, `test/renderer/views/index.test.js`, `test/preload.test.js`, `test/main/ipc.test.js`, `test/main/engines.test.js` | Updated contracts. |

---

## 5. Interface Contract

The contract is what keeps the tasks consistent. A task that needs to change a name or a shape given here changes this section in the same commit and says so in its report.

Types are plain JSON unless a line says `Map` or `Set`; a `Map` or `Set` never leaves the main process. `int` is a whole number. `ms` is epoch milliseconds.

### 5.1 Account model and settings (task 1)

```js
// src/shared/account.js
// SECTION_SOURCES gains:  storage: ['exporter']
// emptyAccount(id, rsn).manual is now:
//   { owned: [], unlocks: {}, quests: {}, unusable: [], variantChoice: {}, slayerVariant: {} }

// Section values that change or are new:
// slayer   { task, amount, initialAmount, location, points, streak,          // as before
//            bossName: string|null,                                          // exporter slayer.currentTask.bossName
//            master: string|null,                                            // exporter slayer.currentTask.assignedMasterName
//            unlocks: { [key: string]: boolean }|null,                       // exporter slayer.unlocks, true when non-zero
//            autoKill: { desertLizards, gargoyles, rockslugs, zygomites: boolean }|null }
//          From the RuneLite config the four new fields are null.
// ca       { tiers: [{ name, completed, total, tasks?: [{ id: int, name: string, completed: boolean }] }] }
// storage  { items: [{ id: int, qty: int }] }      at = newest lastSeenTimestamp of the loaded containers
//          Exporter containers: seedVault, lootingBag, seedBox, tackleBox, forestryKit, huntsmansKit.

// manual.unusable       [itemId]                       sorted, unique, positive safe integers
// manual.variantChoice  { [activityId]: variantId }    at most 500 entries, keys 1..160 chars, values 1..200 chars
// manual.slayerVariant  { [lowerCaseCategory]: 'generic' | variantId }   same limits (used from stage 3a)
// store.setManual(id, patch) replaces a whole field. An entry of a map that breaks a length limit is
// dropped. A map of more than 500 entries (counted as sent) is refused as a whole: the stored map
// stays, and a patch that holds nothing else returns the stored account unchanged, same revision.
// A slayer section stored by stage 1 has none of the four new fields until the next sync replaces
// it: read them as `?? null`.
```

```js
// src/main/settings.js — DEFAULT_SETTINGS gains:
//   setupMode: 'bank'          'bank' | 'recommended'
//   slayerAutoOpen: true       boolean (read from stage 3a)
```

```js
// src/shared/items/owned.js
export function ownedCounts(account) // → Map<itemId, qty>
// Sums qty per id over the sections bank, inventory, equipment and storage (each only when its
// value.items is an array), then adds 1 for every id of manual.owned that no section holds.
// Nothing is dropped for not being equipment; coins and platinum tokens are kept as items.
// Entries whose id or qty is not a positive integer are skipped. No section and no manual id → empty Map.
// Without any section the manual ids are still counted, 1 each (§17.4: "and the manual list").

// buildOwnedPool(account, index, opts): storage items are counted with location 'storage'.
// `complete` still means bank + inventory + equipment are all known.
// Coins and platinum tokens kept in storage add to `gp`, and a storage section alone makes `gp` a
// number (as an inventory alone does); `gp` is null only when none of the four sections is known.

export function poolComplete(account) // → boolean: bank, inventory and equipment each have an item list
// The same rule buildOwnedPool uses for `complete`, without needing an item index.

// src/main/engines.js — BankView.sources also lists { section: 'storage', source, at } when the account
// has a storage section. Storage does not count towards `complete`.
```

### 5.2 Formatting and sources (task 2)

```js
// src/shared/sources.js
export const SOURCE_LABELS   // { exporter: 'Account Data Exporter', hiscores: 'Hiscores',
                             //   questhelper: 'Quest Helper (last logout)', runelite: 'RuneLite' }
export function sourceLabel(source) // → string; 'Unknown source' for a non-string or ''; the raw string for an unlisted one

// src/shared/format.js — added
export function formatDuration(ms)  // → '<1 min' | '12 min' | '3 h' | '2 d'; UNKNOWN dash for a non-number
export function formatSeconds(s)    // → '1:15' | '2:19.2' (one decimal only when the value has a fraction); dash for a non-number
export function formatDay(ms)       // → 'YYYY-MM-DD' in UTC; dash for a non-number
// formatSeconds rounds to tenths (59.96 → '1:00') and shows a dash for a negative value.
// formatDay shows a dash for a time beyond what a Date can hold.
```

### 5.3 Reasons (task 2)

```js
// src/shared/setup/reasons.js
// Reason { code, params, provenance: 'WIKI'|'RULE'|'ESTIMATE'|'ACCOUNT', severity: 'info'|'warn'|'block', sourceUrl? }

export const REASON_CODES   // frozen { [code]: { provenance, severity, required: [param], optional: [param] } }
//   89 codes after Q2 (REQ_NOT_FOUND), Q3 (SKIP_RULE) and R6 (SPECIAL_MAIN). MISSING_REQUIRED is listed with severity 'block'. FILL_DPS is listed with no parameters.
export function reason(code, params = {}, sourceUrl) // → Reason
//   RangeError for a code that is not in the catalogue, and for FILL_DPS (reserved for stage 2b).
//   TypeError when a required param is missing, null, '' or an empty array, or when a param is not listed for the code.
//   severity comes from the catalogue, except MISSING_REQUIRED: 'block' for strength 'required', else 'warn'.
//   Added in task 2 (what the lines above leave open):
//   - RangeError for a selector value that chooses no sentence: basis, why, strength, state, rule, kind,
//     status outside the values of the table below, and a `found` of KIT_ITEM that is not a boolean.
//   - TypeError when a placeholder of the chosen sentence has no value (this is how "twoHanded needs
//     weapon" and "wikiOrder needs other, lists" are enforced); when params is not an object; when a
//     value is not text, a finite number, a boolean or a list of texts and finite numbers; when `at`,
//     `price`, `gp`, `kc` or `pb` is not a number; when sourceUrl is given and is not a non-empty string.
//   - An optional param that is undefined, null, '' or an empty array is accepted and left out of
//     `params` (so `pb: null`, `have: undefined`, `betterNotFound: []` are fine). `params` is a copy, in
//     catalogue order. `sourceUrl` is on the Reason only when one was given.
export function reasonSentence(reason, { now } = {}) // → string, never markup
//   Fills the code's sentence in one pass over the sentence's own placeholders. A parameter value is
//   inserted as it is and never scanned again, so a brace inside wiki text stays a brace.
//   It never returns a sentence with a hole: RangeError for an unknown code, for FILL_DPS and for a
//   selector value without a sentence; TypeError for a placeholder without a value. Only BANK_AGE
//   reads `now`; without a numeric `now` its age is shown as the UNKNOWN dash.
export function checkReason(reason) // → [string] problems; [] when the reason is well formed and every
//   placeholder of its sentence has a value. It looks at the code's placeholders, not at braces in the
//   finished sentence: three real gear cells carry a stray '{' or '}' as leftover wiki text.
//   It reports everything reason() would refuse, a provenance
//   or severity that differs from the catalogue, a sourceUrl that is not text, and a finished sentence
//   that contains "you do not own" or "you don't own" — also when the phrase came in with wiki text.
export const PROVENANCE_LABELS // { WIKI: 'Wiki', RULE: 'Rule', ESTIMATE: 'Estimate', ACCOUNT: 'Your account' }
```

Parameters per code. Sentences are the ones of §9, word for word. A list parameter is joined with ", ". A word that follows a count takes the form the count asks for (R3 of section 11): `STAT_OK`, `VARIANT_DEFAULT`, `GEAR_OK`, `KIT_OUTFIT`, `GUIDE_COVERAGE`, `UPGRADE_IMPROVES` and the `index` sentence of `FILL_STAT` each have a form for 1, written out in §9.

| Code | Required | Optional | Notes |
| --- | --- | --- | --- |
| `WIKI_TOP` | | | |
| `WIKI_RANK` | row, of, tier | betterNotFound[] | tier above 1 appends the preference sentence |
| `FILL_STAT` | basis | other, lists, cls, a, s, t, metric, value, noList | noList `true` (R2 of section 11) on the weapon of a table that has no `weapon` and no `twoHanded` list: the weapon sentences then begin "The wiki lists no weapon for this setup."; it is left out everywhere else. basis `wikiOrder` needs other, lists; `index` needs cls, a, s, t; `magicOrder` needs none; `slotStat` needs metric, value. The `slotStat` sentence (Q5): "… Highest {metric} among the items found in your synced bank that this setup can use ({value})."; with metric `magic damage` the value is followed by "%" |
| `SPECIAL_MAIN` | why | | R6 of section 11. A primary reason of the weapon slot: the weapon fill is an item of the table's `special` list (and of no weapon list). why `noneFound` (no alternative of the weapon lists is found) \| `passedOver` (one is found, and none was accepted). No `OTHER_CANDIDATES` goes with it. The pick has wikiRow null and `Selection.weaponFill` is true. Not used on a table without a weapon list, where `FILL_STAT` with noList says what is true |
| `REQUIRED` | against, strength | | strength `required` \| `strong` \| `recommended` |
| `SET_PIECE` | set | | |
| `AMMO_FOR_WEAPON` | weapon, row, of | | |
| `KEEP_EMPTY` | why | weapon | why `twoHanded` \| `noneFound` \| `notNeeded` \| `nothingUseful` \| `wikiNone`; `twoHanded` and `notNeeded` need weapon |
| `WIKI_EQUIVALENT` | ownedName, wikiName | | |
| `WIKI_EQUAL_ALT` | others[] | | |
| `ALTERNATIVE` | item, kind, row, of | | kind `twoHanded` \| `oneHanded` \| `notLabel` → "two-handed", "one-handed with a shield", "not what this setup is written for". `row` and `of` are the row and the highest row number of the list the item stands in (`weapon` or `twoHanded`), not of the merged order |
| `TWO_HANDED_CHOICE` | other, rule | | rule `shieldFound` \| `noShieldFound` |
| `EFFECT` | effectText | | |
| `NOTE_WIKI` | text | | text is the wiki's own note or remark; never emitted for a condition that has none |
| `OTHER_CANDIDATES` | items[] | | |
| `NOT_FOUND` | item | | |
| `SKIP_CANT_WEAR` | item, requirement, have | | |
| `SKIP_NOT_ON_TASK` | item, state | task | state `other` (needs task) \| `none` \| `unknown` |
| `SKIP_CONDITION` | item, text | | text is the wiki's own note or remark; never emitted for a condition that has none (task 11, decision table) |
| `SKIP_SET_INCOMPLETE` | item, set, missing[] | | |
| `SKIP_SET_NOT_USED` | item, set | | |
| `SKIP_BROKEN`, `SKIP_MARKED_UNUSABLE` | item | | |
| `SKIP_TWO_HANDED` | item, shield, against | | |
| `SKIP_LABEL` | item, label | | label is `labelHint().weapon`: the weapon the label asks for, in words ("a crossbow"), never the label text |
| `SKIP_AMMO_KIND` | item, weapon | | |
| `SKIP_RULE` | item, rule | | Q3: rule is the `rule` text of a row of `item-conditions.json`; the reason carries that row's first source as `sourceUrl`. Emitted for an item that a condition of the table passes over, where the condition has no wiki note (`text`) to quote |
| `VARIANT_UNCHARGED`, `VARIANT_DEGRADED` | item, version | | |
| `LOW_QTY` | item, qty | | |
| `AMMO_TIER_UNVERIFIED` | ammo, weapon | | |
| `VARIANT_DEFAULT` | filled, listed | weapon | numbers; emitted only with a known bank (D22) and only when filled is above 0. weapon: the name of the table's weapon, given exactly when the table holds a weapon of its own list and another table on the same footing (partial, special, unmet) without one has a higher coverage; the sentence then names the weapon as the reason instead of "fits your synced bank best". `checkSetup` reports either form where it is not true. |
| `VARIANT_USER`, `MULTI_STYLE`, `ON_TASK_UNKNOWN`, `WEAR_NOT_CHECKED`, `BANK_UNKNOWN`, `CROSSCHECK_MISMATCH`, `INV_SWITCH`, `INV_GENERIC`, `EXPERIENCE_NONE`, `SLAYER_LAG` | | | |
| `VARIANT_GENERIC` | task | | |
| `VARIANT_REQUIRES` | requirement, status | | status `unmet` \| `unknown` |
| `LABEL_MISMATCH` | label | | label as for `SKIP_LABEL` |
| `ON_TASK` | task | | |
| `BANK_AGE` | source, at | | source is a section source; the sentence shows `sourceLabel(source)` and `formatDuration(now - at)`. The source chooses the sentence (Q1): "…, {age} old." for a source that dates its data by capture, "…, last changed {age} ago." for one of `FILE_DATED_SOURCES`. No source is refused |
| `MISSING_REQUIRED` | against, anyOf[], strength | | |
| `DOES_NOT_STACK` | a, b | | |
| `TASK_ATTRIBUTE` | attr | | |
| `WILDERNESS_TASK` | master | | |
| `SLAYER_UNKNOWN_TASK` | name | | |
| `PAGE_STALE` | at | | shown as `formatDay(at)` |
| `INV_WIKI`, `INV_PARTIAL` | have, need | | numbers; 0 is a valid `have` |
| `INV_DOSE` | wikiItem, found | | also the sentence of a Rune pouch cell satisfied by a Divine rune pouch (task 12, decision table), and of a Divine rune pouch cell for which only a Rune pouch was found: status `partial`, `have` the plain pouches held (§11, finding 12) |
| `INV_SUB_CLASS` | wikiItem, chosen, clsText | | chosen is an item name, or "Super attack with Super strength" for the two-potion member; clsText is the class's `noun` ("food"), not its `text` ("any good food") |
| `INV_PLACEHOLDER` | clsText, chosen | | |
| `INV_PLACEHOLDER_NONE` | clsText | | |
| `INV_SWITCH_MISSING` | item | | |
| `INV_REQUIRED`, `INV_AUTOFINISH` | against | | |
| `INV_RUNES` | runes[] | | |
| `INV_MISSING` | item | price | price is a number, shown with `formatGp` |
| `INV_NEEDS_SHIELD` | chosen | | |
| `INV_UNRESOLVED` | raw | | |
| `REQ_MET`, `REQ_UNKNOWN` | text | | |
| `REQ_MISSING` | text | have | a requirement that is not met and is no item and no coins, or can be met another way as well ("1 kill or Rope") |
| `REQ_NOT_FOUND` | text | | Q2: an `item` or `gp` requirement, or an `all` or `any` of nothing but those, that is `unmet`: "{text}: not found in your synced bank." Severity block. It is `unmet` only with bank, inventory and worn items all known (D24) |
| `STAT_OK` | n | | |
| `STAT_SHORT` | skill, have, recommended | | |
| `GEAR_OK` | filled, listed, weapon, row | | |
| `GEAR_GAP` | variant | | |
| `SUPPLY_MISSING` | clsText | | |
| `EXPERIENCE` | kc | pb | kc with `formatNumber`, pb (seconds) with `formatSeconds` |
| `CA_PROGRESS` | done, total | | |
| `GP_GUIDE` | gp, page | | gp with `formatGp` |
| `SLAYER_TASK_CHANGED` | amount, task | | |
| `SLAYER_TASK_DONE` | task | | |
| `KIT_TOOL_BEST` | kind, tool, level | | |
| `KIT_TOOL_NEXT` | tool, level, have | | |
| `KIT_TOOL_NONE` | kind | | |
| `KIT_OUTFIT` | set, found, total | | |
| `KIT_ITEM` | item, found | | found is a boolean and chooses the sentence |
| `GUIDE_COVERAGE` | page, withSetups, methods | | |
| `GUIDE_NONE` | page | | |
| `UPGRADE_IMPROVES` | n, examples[] | | |

A number 0 and the boolean `false` count as present. Provenance and severity are the columns of §9.

### 5.4 Requirements (task 2)

```js
// src/shared/requirements/evaluate.js
// Req (base §9.1):
//   { t: 'skill', skill, level, boostable? }        skill is a SKILL_KEYS key
//   { t: 'combat', level } | { t: 'qp', points }
//   { t: 'quest', quest, state: 'started'|'completed' }
//   { t: 'diary', area, tier } | { t: 'ca', tier }
//   { t: 'kc', boss, n }                             boss is a boss key
//   { t: 'item', anyOf: [itemId], names: [string] }  names are for the text only
//   { t: 'gp', amount } | { t: 'unlock', id }
//   { t: 'slayerTask', monsters: [string] }          wiki names as the Boss page writes them
//   { t: 'manual', text }
//   { t: 'all', of: [Req] } | { t: 'any', of: [Req] }

export function evaluateReq(req, ctx)
// → { status: 'met'|'unmet'|'unknown', missing: [Req], have: number|null, xpGap: number|null }
// ctx (ReqContext): { account, counts: Map<itemId, qty>, complete: boolean,
//                     kcOf: (bossKey) => number|null, onTaskFor: (monsters) => true|false|'unknown' }
//   counts is ownedCounts(account) after set expansion; an empty Map when no container is known.
//   complete is poolComplete(account): bank, inventory and worn items are all known (D24).
//   missing lists the leaf requirements that are not met (unmet and unknown), in order; the
//   requirement objects themselves, not copies. An `any` that is met lists nothing.
//   have is the account's level for a single skill or combat requirement, else null.
//   xpGap is the xp still needed over the unmet skill leaves whose xp is known, else null: for a
//   skill leaf xpForLevel(level) - xp; for `all` the sum over its parts; for an `any` that is not
//   met the smallest gap among its parts.
//   Added in task 2: a `quest` requirement without `state` asks for the finished quest (a Condition
//   { t: 'quest', quest } of §4 can be passed as it is). A skill that is not a SKILL_KEYS key, a
//   requirement of an unknown `t` and a missing `kcOf` or `onTaskFor` all give 'unknown'. `complete`
//   counts only when it is exactly true.

export function describeReq(req) // → string, the {text} of REQ_MET, REQ_MISSING, REQ_NOT_FOUND and REQ_UNKNOWN
//   skill → 'Slayer 85'; combat → 'Combat level 70'; qp → '32 quest points', and '1 quest point' for 1
//   quest completed (or without a state) → the quest name; started → '<name> (started)'
//   diary → '<Tier> <area> Diary' (a trailing " Diary" of the area is not repeated); ca → '<tier> Combat Achievements'
//   kc → '<n> kills', and '1 kill' for n = 1; item → names joined with ' or '; gp → '<formatGp> gp'
//   unlock → the id; slayerTask → 'a Slayer task for <monsters joined with " or ">'; manual → its text
//   all → parts joined with ' and '; any → parts joined with ' or '
//   Never '' (reason() would refuse it): an item without names → 'item <id>' joined with ' or ', else
//   'an item'; an empty all or any → 'nothing'; slayerTask without monsters → 'a Slayer task';
//   anything else → 'an unknown requirement'.

export function findQuestState(account, questName) // → 'NOT_STARTED'|'IN_PROGRESS'|'FINISHED'|null
export function findDiary(account, area)           // → { easy, medium, hard, elite }|null
export function sameQuest(a, b)                    // → boolean   (added in task 15)
//   Whether two names are one quest, by the normalisation findQuestState uses: equal without regard to case,
//   spaces and a leading "The", or one the short form of the other ("Desert Treasure II" and "Desert Treasure
//   II - The Fallen Empire"). false when either is no text or is empty. The catalogue compares the ladder's
//   quests with those of the page Boss by it.
```

### 5.5 Item index, groups, ownership (task 4)

```js
// src/shared/items/wikiIndex.js
export function normaliseItemRows(rawBucketRows)
// → { rows: [ItemRow], stats: { raw: int, noId: int, nonNumeric: int } }
// ItemRow { page, sub, name: string|null, ids: [int], anchor: string|null, isDefault: boolean, tradeable: boolean|null }
//   name is null for a row without item_name (144 of the rows that are kept from the saved bucket).
//   noId counts every row left without a numeric id: 1,237 of the 16,900 saved rows (the 89 without an
//   item_id field that §6.1 names, and 1,148 whose values are all non-numeric); 15,663 rows remain.
//   A row that is no object or has no page_name is dropped and counted in `raw` only.

export function buildWikiItemIndex({ itemRows, equipment, aliases, mapping }) // → WikiItemIndex (holds Maps; main process only)
// itemRows: ItemRow[] or null. equipment: rows of equipment.json or null. aliases: { [id]: baseId } or null.
// mapping: { [id]: { name, icon, … } } or null. Every list the index answers with is a new array.
// WikiItemIndex {
//   partial: boolean          true when built without itemRows: names then come from equipment.json and the mapping.
//                             An equipment name is then a page with every version of it, shown by a usable
//                             version; a mapping name finds its id; anchors and doses are unknown; isTradeable
//                             is true for an id of the mapping, else null. Such an index knows no item page
//                             ("Prayer potion" resolves to nothing), so it is unfit for inventories (D23).
//   collisions: int           ids claimed by more than one row
//   row(id)                   → ItemRow-like { id, page, name, anchor, isDefault, tradeable, dose: int|null } | null
//   idsOfName(name)           → [int] every id of every row with that item_name (case-insensitive). The rows of
//                               the page of that name come first, else those of the shortest page name (a quest
//                               or minigame copy adds a bracket: "Prayer potion (Last Man Standing)"); within a
//                               page as idsOfPage
//   idsOfPage(page)           → [int] every id of every row of that page (case-insensitive): the default version
//                               first, then by sub, then by lowest id
//   equipmentIdsOfName(name)  → [int] every equipment.json id whose row has that name, whatever its version
//                               (case-sensitive, as the curated tables write equipment names); ascending; [] when none
//   aliasesOf(id)             → [int] every id the alias map sends to this id, directly or through a chain; ascending
//   family(id)                → [int] idsOfPage(page of id) plus every id the alias map sends, directly or
//                               through a chain, to one of them; [id] for an id the index does not know
//   displayId(page)           → int|null the first id of idsOfPage(page): of the page's default_version row (12
//                               pages of the saved bucket have several: the first by sub, then the lowest id),
//                               else of its first row by sub
//   dose(id)                  → int|null
//   equipmentRow(id)          → the id's own equipment.json row, or null. Aliases are not followed.
//   equipmentFor(id)          → the own row, else the row of the alias base, else equipmentFor(pageBaseId(id))
//                               (D26), else null
//   hasRowOrAlias(id)         → boolean: the id has an own equipment.json row or an alias (added in task 4:
//                               find's third criterion and the D26 rule of conditions.js ask exactly this)
//   pageBaseId(id)            → int|null: only for an id with neither an own row nor an alias. Among the other
//                               ids of its item page that lead to an equipment row (an own row, or an alias
//                               whose chain ends at a row), taken in the order of idsOfPage: the first whose
//                               versionClass is usable, else the first. null when the page has none, and for
//                               every other id. (248 ids of the saved data have a page base.)
//   versionClass(id)          → 'usable'|'degraded'|'uncharged'|'broken': variantClass of the own row when
//                               the id has one; else, by the anchor of the id's item-index row (D26), as whole
//                               words in any case: "broken", "mangled" or "damaged" → broken; "inactive",
//                               "uncharged", "empty" or "unlit" → uncharged; anything else, and an id the index
//                               does not know → usable. The alias map is never followed for the class.
//   nameOf(id)                → item_name, else equipment name, else mapping name, else 'Item <id>'
//   imageOf(id)               → equipment image, else mapping icon, else the image of equipmentFor(id), else null
//   isTradeable(id)           → boolean|null
// }
export function variantClass(equipmentRow) // defined here (versionClass needs it); ownership.js re-exports it

export function resolveGroups(wikiGroups, equipment, itemEquivalents) // → GroupIndex
// itemEquivalents: the table of §6.6, or nothing (then no name has equivalents)
// GroupIndex { lookup(name) → { name, slotDependent: boolean, ids(tableSlot) → [int] } | null,
//              also(name) → [int],   the equipment ids (every version) of the items that count as the item of
//                                    this name; [] for a name without a row. Ignores case and the #anchor.
//              problems: [string] }   a member name with no equipment row, a rule that matches nothing, an
//                                    equivalent with no equipment row
//   (`name`: the first spelling that has no #anchor, else the first spelling. resolveName gives a group
//   that was linked with an #anchor this name as its wikiName: "God capes#Imbuing" is shown "Imbued god cape".)
//   lookup ignores case, takes '_' as a space and reads a name with its #anchor as one key; `name` is the
//   group's first spelling. ids: members in the order of the table, each name's ids ascending; a rule's ids
//   ascending; bySlot: the list of the table slot, [] for a gear slot it has no list for, and every list
//   (ascending) where no slot is asked (tableSlot null or 'special').

export function resolveName(index, groups, wikiName, tableSlot) // → ItemRef (§6.2)   groups may be null
// ItemRef { wikiName, kind: 'item'|'group'|'text', itemIds: [int], exactIds: [int], displayId: int|null, slotOk: boolean,
//           alsoIds: [int] }
//   alsoIds  the ids among itemIds that satisfy the name only through item-equivalents.json (§6.6), each with
//            its page family and aliases. itemIds lists the item's own ids first and these behind them; [] for
//            a group, for text and for an item without a row. The ref stays kind 'item': displayId, exactIds
//            and the price are those of the item named.
//   wikiName the name as given, tidied ('_' as a space, single spaces), with its #anchor when it has one
//   itemIds  every id that satisfies the name: the page family of every matched row, plus aliases; the members of a group
//   exactIds the ids of the rows the name itself matched, before the family is added (the 4-dose ids for
//            "Prayer potion(4)"; every dose for "Prayer potion"); equal to itemIds for a group
//   displayId the display id of the page of exactIds[0] (the page default: "Ranging cape(t)" is shown by
//            9756, "Dragon dagger(p++)" by 1215); the first id of a group; null for text
//   slotOk   a text ref is false in every gear slot, and true where no slot is asked
// tableSlot: a gear slot ('twoHanded' counts as 'weapon', 'special' accepts any slot) or null for an
// inventory cell, where slotOk is always true. An anchor narrows a page match only (step 3 of §6.2).
```

```js
// src/shared/items/ownership.js
export function resolveItemSets(itemSets, index) // → Map<setItemId, [pieceId]>   unknown names are left out
//   itemSets: the table of 5.6, or null. The set item is every id of idsOfName(set). A piece is displayId of
//   the page of that name, else the first id of idsOfName (the two potion sets list a dose, "Super attack(4)",
//   which is an item name and no page). A set with no piece, with a piece that does not resolve, or that
//   would hold itself is left out. All 132 sets of the saved Item set page resolve this way.
export function expandItemSets(counts, sets)     // → { counts: Map<id, qty>, viaSet: Map<pieceId, setItemId> }
//   counts is a new Map; the one given is not changed. viaSet names the set item only for a piece that is not
//   held on its own; when two held sets have the same piece, the first of `sets`.
export function variantClass(equipmentRow)       // → 'usable'|'degraded'|'uncharged'|'broken' (§6.3 table)
//   re-exported from wikiIndex.js, where it is defined

export function createOwnership({ account, index, sets }) // → Ownership (holds Maps; main process only)
// account may be null and sets may be left out (no set then counts as its pieces).
// Ownership {
//   bankKnown: boolean        the account has a bank section
//   bankAt: ms|null, bankSource: string|null    both null without a bank section
//   qty(id)                   → int, after set expansion; 0 when not held
//   total(ids)                → int, sum over ids, each id once
//   marked(id)                → boolean: the id or one of its family is in manual.unusable
//   poolComplete: boolean     bank, inventory and worn items are all known (5.1)
//   counts: Map<id, qty>      the counts after set expansion (also the `counts` of the ReqContext, 5.4)
//   find(ref)                 → Found | null
//   weapons()                 → [id] held ids whose equipmentFor row has slot 'weapon', ascending
//   inSlot(slot)              → [id] held ids whose equipmentFor row has that slot, ascending (the pieces of
//                               a held set item and ids worn through their page base are among them)
// }
// Found { ownedId, bankId, qty, cls, version, marked, viaSet: int|null }
//   ownedId   the id of ref.itemIds that is held
//   bankId    the id that is really in a container: ownedId, or the set item id when viaSet is set
//   cls       index.versionClass(ownedId)
//   version   the own row's version string; for an id without an own row its item-index anchor; '' when none
//   marked    the id or one of its family is in manual.unusable
// find picks, among the held ids of ref.itemIds, in this order: an unmarked id before a marked one;
// then usable before degraded before uncharged before broken; then an id with an own equipment row or
// an alias before one with neither; then the higher qty; then the lower id.
```

### 5.6 Curated tables (tasks 5 and 14)

Every file has `generatedAt` (a date string) and every row a `source` (a wiki URL, or a list of them). Names are `equipment.json` names unless a line says "item page".

```js
// wiki-groups.json
// { generatedAt, groups: [ Group ] }
// Group { names: [string],                          every spelling seen, as on the wiki
//         members?: [string],                       equipment names; every version of each name counts
//         rule?: { nameEndsWith: string, versions: [string] },
//         bySlot?: { head?: [string], body?: [string], legs?: [string], shield?: [string] },
//         source }
// Exactly one of members, rule, bySlot.

// item-equivalents.json   (§6.6)
// { generatedAt, rows: [{ name: string,     the item as the gear lists link it; an equipment.json name
//                         also: [string],   the equipment.json names that count as it; never the name itself
//                         note: string,     one sentence, ending with a full stop: why they count as it
//                         source }] }
// A row goes one way. A name is used by one row only and is no spelling of a group of wiki-groups.json.

// item-conditions.json
// { generatedAt,
//   rows: [{ id: int, items: [string], withAliases: boolean,
//            rule: string,                             one sentence, ending with a full stop: the row's rule as it
//                                                      is shown by SKIP_RULE (Q3); the validator asks for it
//            condition: Condition (without `source`),
//            effect: { melee?: string, rangedMagicImbued?: string }|null, source }],
//   sets: { [setId]: { label: string,
//                      pieces: [{ slot, anyOf: [string] }
//                               | { slot: 'head', byClass: { melee: [string], ranged: [string], magic: [string] } }],
//                      withWeapon?: [string], source } } }
// setId: 'void' | 'crystal' | 'dharok' | 'shayzien5'
// A row's condition is { t: 'onTask' }, { t: 'targetAttribute', attr }, { t: 'setComplete', set: setId } (the
// pieces and the bow are in `sets`) or { t: 'location', area }. withAliases is true on rows 1, 2, 4 and 5:
// the ids the alias file sends to the row's items (Slayer helmet recolours, "Void knight top (or)", "Crystal
// helm (Hefin)", …) carry the row too. A set has no such flag: its piece names are the names of its row, so
// whoever resolves a set resolves its pieces as that row says (with aliases for void and crystal).
// label is the {set} of SET_PIECE and SKIP_SET_*: 'Void Knight', 'crystal armour', 'Dharok', 'tier-5 Shayzien'.

// variant-rules.json
// { generatedAt,
//   specialWords: [string],
//   requires: [{ words: [string], requires: Req, enabled: boolean, source }] }

// powered-staff-order.json
// { generatedAt, order: [[string]], wildernessFirst: [string], source }

// consumable-classes.json
// { generatedAt,
//   classes: [{ id, text, noun, members: [{ pages: [string], all?: true }], source }],   pages are item pages
//     text: as a placeholder and the boss list show the class ("any good food"); noun: the same without an
//     article ("food"), for INV_SUB_CLASS. The validator asks for both and refuses a noun that starts with
//     a, an, any or the. ClassIndex has text(classId) and noun(classId).
//   placeholders: { 'Cheap food': 'food', 'Cheap prayer': 'prayerRestore' },
//   fallbacks: [{ from, to, warn?: 'INV_NEEDS_SHIELD', onlyMembers?: [string] }],
//   blightedPrefix: 'Blighted ' }

// item-sets.json
// { generatedAt, source, sets: [{ set: string, pieces: [string] }] }     item names as on the Item set page
// Written by build-item-sets.mjs: sorted by set name, generatedAt the day of the page revision it was read from.

// boss-keys.json
// { generatedAt, rows: [ BossKeyRow ] }      71 rows, in the order of the hiscores
// BossKeyRow {                 every row has exactly these 16 fields (the file writes them in this order)
//   key,                       '[a-z0-9-]+', unique: bossKey(hiscores)
//   name,                      display name: the hiscores name, except "Kree'arra" (the hiscores write "Kree'Arra")
//   hiscores,                  the activity name of the official hiscores, exactly
//   rlKey,                     RuneLite killcount key, lower case, without a colon, unique
//   rlKeyVerified: boolean,    false when the key could not be read from ChatCommandsPlugin.java (23 rows)
//   wikiPage,                  the boss's wiki page
//   strategyPage: string|null, the page whose gear tables are the boss's setups; null when the wiki has none
//   morePages: [string],       further pages with gear tables for the same boss, in display order
//   monsters: [{ page, subs: [string]|null }],   infobox_monster rows; subs null = every row of the page.
//                              A subs entry is a MonsterRow.sub, the page with its version ("Kraken#Kraken").
//                              Two rows have subs: Kraken (without the Whirlpool) and The Hueycoatl (without
//                              its body and tail). [] for the six raids, Tempoross and Wintertodt.
//   bossPageNames: [string],   link targets of the boss's row(s) on the page Boss; [] when it has none (the raids)
//   ladder: string|null,       its row on Guide:Bossing Ladder: the row's label, or the link target (D20).
//                              Written exactly as the ladder writes it. No row has null today.
//   slayerTaskName: string|null,   the boss-task name of §11.2 (36 names on 38 rows)
//   caMonsters: [string],      `monster` values of the combat_achievement bucket; none stands on two rows
//   moneyMaking: [string],     page names of the money_making_guide bucket, in full ("Money making guide/…")
//   skilling: boolean,         true for the three rows the page Boss lists under "Skilling bosses" (tempoross,
//                              wintertodt, zalcano): their gear tables name tools and outfits (F6 of section 11)
//   hardOverride: [Req]|null,  replaces the page-derived hard requirements (D9). Used as it stands: an item
//                              carries its ids, a kc the key of a row. Three rows have one: brutus, giant-mole,
//                              tombs-of-amascut-expert-mode.
//   source }                   the URL of wikiPage; a list that starts with it on a row with a hardOverride,
//                              followed by the pages the decision was read from
```

```js
// src/shared/data/index.js
export const tables // { bossKeys, wikiGroups, itemEquivalents, itemConditions, variantRules, poweredStaffOrder,
                    //   consumableClasses, itemSets }

// src/shared/data/validate.js — each returns [string] problems, [] when the table is sound
// A problem is a sentence that starts with the row it is about. Every validator also checks generatedAt and
// every source. A table that is no object gives ['the table is not an object']; a malformed table or row is
// reported, never thrown on.
export function validateWikiGroups(table, { equipment })
export function validateItemEquivalents(table, { equipment, wikiGroups = null })
// Reports: a row without a name; a name used twice; a name that is a spelling of a group (the group answers
// first, so the row would never be read); a name or an equivalent with no equipment row; a row that lists
// itself or one name twice; an equivalent worn in another slot than the item named; a note that is no sentence.
export function validateItemConditions(table, { equipment, aliases })
// aliases: { [id]: baseId } or null. A row with withAliases false must have no item that the alias file sends
// another name's id to (directly or through a chain); with null nothing is checked there.
export function validateVariantRules(table, { questNames })
export function validatePoweredStaffOrder(table, { equipment })
export function validateConsumableClasses(table, { index })
export function validateItemSets(table, { index, complete = false })
// complete: true (the script, full data) → every set and every piece must resolve. false (fixtures) → only
// the sets whose set item the given index holds are checked, and each of those in full; shapes are always checked.

// The boss table (task 14)
export function bossActivities(hiscoresNames) // → the names from "Abyssal Sire" on, the boss activities; null
                                              //   when the list does not hold "Abyssal Sire"
export function bossKey(hiscoresName)         // → the key of rule 2 of task 14 ("K'ril Tsutsaroth" → "kril-tsutsaroth");
                                              //   '' for anything that is no text
export function validateBossKeys(table, { hiscoresNames, gearPages = null, monsterRows = null, bossPageNames = null,
                                          ladderNames = null, caMonsters = null, moneyMakingPages = null,
                                          slayerBossTaskNames, complete = false } = {})
// hiscoresNames: EVERY activity name of the hiscores, in their order; the validator cuts the bosses out with
//   bossActivities(). slayerBossTaskNames: the 36 names of §11.2. gearPages: page titles. monsterRows:
//   [{ page, sub }] (MonsterRows). bossPageNames: the link targets of the page Boss. ladderNames: the link targets
//   AND the labels of the ladder's rows. caMonsters / moneyMakingPages: the bucket's `monster` values and page names.
// A list that is null or left out is not checked against, whatever `complete` says (as `aliases: null` above).
// complete: true → the given lists are whole and every reference must be in them. false (fixtures) → a
//   reference a given list lacks is skipped; of a monster page the rows do hold, every named sub must exist.
//   Keys, hiscores coverage, boss tasks and shapes are checked in full either way.
// Beyond rule 7 of task 14 it reports: a field a row lacks and a field that is none of the 16; a row for an
//   activity that is no boss; an rlKey with a colon or used by two rows; a strategy page repeated in morePages;
//   a page or a name listed twice in one list. A hardOverride entry must be a whole Req of 5.4: an item with ids
//   and names, a quest with its state, a kc with the key of a row of the table (never '$self').
// Problems come in this order: generatedAt, coverage ("rows: the hiscores activity "X" has no row"), the rows
//   in table order ('row "<key>": …', 'row at position N: …' for a row without a key), unassigned boss tasks.

// scripts/data/validate-curated.mjs   (runs only when started as a script)
export function readTables(dir)   // → { wikiGroups, itemEquivalents, itemConditions, variantRules, poweredStaffOrder,
                                  //     consumableClasses, itemSets } read with readFileSync; dir defaults to
                                  //     src/shared/data
export function savedData(saved)  // → { equipment, aliases, questNames, index } from loadSaved(), through the
                                  //   parsers of the app (validateEquipment, validateAliases, parseMapping)
export function curatedProblems(tables, { equipment, aliases, questNames, index }, { complete = true } = {})
// → [string]: the problems of the seven validators, each as '<file>: <problem>'

// scripts/data/build-item-sets.mjs    (runs only when started as a script)
export function itemSetRows(wikitext)      // → [{ set, pieces }] in page order: the rows of the section "Sets"
export function buildItemSets(page, index) // page: { title, timestamp, content } → { table, skipped: [{ set, pieces }] }

// scripts/data/build-boss-keys.mjs    (runs only when started as a script; task 14)
// `data` below is the wiki data through the app's parsers: { hiscores: { activities: [{ name }] }, gearPages: [title],
//   monsterRows: [MonsterRow], bossRows: parseBossPage(), ladderRows: parseLadder(), combatAchievements: [{ monster }],
//   moneyMaking: [{ page_name }], index: the wiki item index, pluginSource: the text of ChatCommandsPlugin.java|null,
//   rlTaskNames: [string]|null }. The script builds it from loadSaved() and test/fixtures/hiscores-main.json.
export const BOSS_TASK_NAMES               // the 36 boss-task names of §11.2, frozen
export function readBossKeys(file)         // → the table read with readFileSync; file defaults to src/shared/data/boss-keys.json
export function referenceLists(data)       // → { hiscoresNames, gearPages, monsterRows, bossPageNames, ladderNames, caMonsters,
                                           //     moneyMakingPages, slayerBossTaskNames }: what validateBossKeys takes
export function rlKeyOf(pluginSource, hiscoresName) // → { rlKey, rlKeyVerified }; throws when the source has no longBossName
export function rlKeyProblems(table, pluginSource)  // → [string]: rows whose rlKey / rlKeyVerified differ from rlKeyOf
export function proposeRow(hiscoresName, data)
// → { key, rlKey, rlKeyVerified, strategyPages: [title], monsters: [{ page, subs: [sub] }], bossPageNames: [name],
//     ladder: [{ name, label, tier }], caMonsters: [value], moneyMaking: [page] }: the candidates of rule 5
export { pageHard }   // (row, bossRows, index) → [Req]. Since task 15 this is the function of
//   src/shared/bosses/catalogue.js (5.12), re-exported: the script and the app read the page with one function.
//   What the page Boss asks of a row, each requirement once, '$self' as the row's key, items with their ids
//   (idsOfName, else idsOfPage); an item name that resolves to nothing as { t: 'manual', text: name }.
export function checkTable(table, data, { complete = true } = {})
// → { lines: [string], problems: [string], decisions: int, unverified: [key], summary: string }
//   lines: one per row, '<key>: <requirements of the page Boss>', with '   [replaced by the hardOverride: …]' or
//   '   <- needs a decision' behind it. problems: those of validateBossKeys, then what only the script can check:
//   rlKey against pluginSource, BOSS_TASK_NAMES against rlTaskNames, the item ids of an override against the
//   index, and the row's own page (its first source is the URL of wikiPage; with complete, some monster, Boss-page
//   row, ladder row or gear page is named like wikiPage). summary: 'N rows, P problems, D rows need a decision'.
```

### 5.7 Wikitext and cell parsers (task 6)

```js
// src/shared/setup/wikitext.js
export function stripInert(text)   // → text without <!-- … --> (an unclosed comment runs to the end) and without
                                   //   <nowiki> and <pre> elements; '' for anything that is no text
export function findTemplates(text, names)   // names: string | [string]; → [Template] in document order, nested ones included
// Template { name, start, end, source, named: { [key]: string }, positional: [string] }
//   name is the matched entry of `names`. Name matching ignores the case of the first letter and treats '_' as ' '.
//   A parameter is named when a '=' stands before any '{{' or '[['; keys and values are trimmed; the last value of a key wins.
//   positional keeps empty strings, so its index + 1 is the slot number.
export function headingPathAt(text, index)   // → [string], outermost first, links reduced to their label
export function columnHeadAt(text, index)    // → string|null: the header, as plain text, of the column of the innermost
//   wiki table ({| … |}) a position stands in. null outside a table, where the rows above the position do not hold
//   exactly one row of header cells ("!"), in a header cell itself, and in a column that row has no cell for.
//   What stands inside {{…}} and [[…]] is no cell mark. 'style="…" | Label' is read as "Label".
export function tabAt(text, index)           // → { tabber: int, tab: int, label: string } | null (innermost tabber);
                                             //   tabber and tab count from 0; label is '' for a tab that has none
export function plainText(wikitext)          // → links become their label (a picture its alt text or nothing, a link to
                                             //   another site its label), templates and quote marks removed, tags removed
                                             //   (also what looks like a tag after decoding), entities decoded once, spaces
                                             //   collapsed. The result is text, never markup; '' for anything that is no text
export function topLevel(text)               // → the text cut into what stands side by side in it, in order and without a gap
// Added in task 13 (the two boss page parsers and the table reader match a cell by its pieces):
//   { kind: 'template', start, end, source, name, named, positional }   name as written, '_' as ' ', trimmed ("SCP", "plink", "Plink")
//   { kind: 'link', start, end, source, target, label }   [[target|label]]: target without a leading ':' and with '_' as ' ',
//                                                          an #anchor kept; label as written, the target when the link has none
//   { kind: 'file', start, end, source, target }           a picture ([[File:…]], [[Image:…]]), the links of its caption inside it
//   { kind: 'text', start, end, source }                   everything between them
// What stands inside a template or a link is part of that piece and no piece of its own. An opening that never closes is
// text, and so are two braces that open no template name ("{{{plink|…}}" is "{" and a template). named and positional are
// those of findTemplates(). [] for an empty text and for anything that is no text.
```

```js
// src/shared/setup/gearCell.js
export const BUCKET_SLOTS // ['head','neck','cape','body','legs','weapon','2h','shield','ammo','hands','feet','ring','special']
export const GEAR_SLOTS   // the same with '2h' named 'twoHanded'
export const WORN_SLOTS   // ['weapon','shield','head','cape','neck','ammo','body','legs','hands','feet','ring']
// All three are frozen.

export function parseBucketCell(cellHtml) // → GearCellParts
// GearCellParts { parts: [{ tiers: [{ alts: [GearAltRaw] }] }], lead: string|null, text: string|null }
// GearAltRaw { wikiName, file: string|null, annotations: [string], marks: int, notes: [] }
//   A cell without any item has parts [] and text set ('' for an empty cell or a value that is no text); every
//   other cell has text null. wikiName has '_' as ' '. file is null for an alternative named by a plain link.
//   marks counts the footnote placeholders that belong to the item: those after it and, for the first item of
//   the cell, also those before it. Every string is plain text: no tag, no link, no strip marker.
//   A remark in brackets is an annotation of the item before it, with one exception (F8 of section 11):
//   behind running text that begins with a separating sign and holds words ("/ Any arrow (if using Venator
//   bow)") the bracket stays part of that text, which is one annotation and begins with its sign.

export function namedFootnotes(pageText)             // → Map<name, text> of every named definition on the page;
                                                     //   the first definition of a name counts; names are case-sensitive
export function cellFootnotes(wikitextCell, named)   // → [{ text, name: string|null }] in order. A footnote inside another
                                                     //   one is not listed. text is '' for a note that holds only templates.
export function attachFootnotes(cell, notes)         // → a new GearCellParts with notes [{ text, name }] filled per §5.1 step 9.
                                                     //   marks is kept. A note with text '' is counted and then left out.
                                                     //   A text cell has no item, so its notes are dropped.
```

```js
// src/shared/setup/invTemplates.js
export function parseInvCell(raw)
// → { raw, kind: 'item'|'class'|'unresolved', wikiName: string|null, anchor: string|null,
//     noted: boolean, qty: int|null, cls: string|null, clsNames: [string] } | null for an empty value
//   raw is the value as written, trimmed. cls is 'food' or 'prayerRestore' for the two placeholders, null for
//   {{MinPrice}} (clsNames then holds its items). kind is 'unresolved', with wikiName null, for any other template,
//   for a template that is not the whole cell, for a {{MinPrice}} without items and for a value that names nothing.
//   qty is null when the cell gives no amount or one that is no whole number ("1,000" is 1000).
export function parseInventory(template)   // → { orient: 'v'|'h', cells: [InvCellRaw|null] (length 28), overflow: [InvCellRaw] }
//   Unnamed and numbered parameters are read together: the k-th unnamed one is slot k, `N=` is slot N. Where both
//   name a slot, the numbered one is taken unless it is empty. overflow is in slot order.
export function parseRunePouch(template)   // → { runes: [{ wikiName, qty: int|null }], divine: boolean }
export function parseEquipment(template)   // → { worn: { [slot]: { wikiName, anchor: string|null, qty: int|null } } }
export function parseLoadout(template)     // → { label: string|null, worn, inventory: { orient, cells, overflow },
                                           //     runePouch: { runes, divine } | null (no rune named) }
// Worn slots are head, cape, neck, ammo, ammo2, weapon, body, legs, shield, hands, feet, ring
// (torso → body, gloves → hands, boots → feet). A slot the wiki leaves empty, or fills with a template, is left
// out of worn. qty is read for ammo, ammo2 and weapon only.
// Every parser takes a Template of findTemplates(). None throws: undefined or a malformed template gives the
// empty result.
```

### 5.8 Pages (task 7)

```js
// src/shared/setup/page.js
export function normaliseGearBucketRows(rawBucketRows)
// → { byPage: { [title]: [{ style: string, slots: { [bucketSlot]: [cellHtml] } }] }, order: [title], dropped: int }
//   A row is dropped and counted when it is no object, has no page_name, its json does not parse (a json
//   that already is an object is taken as it is) or has no "Recommended Equipment" object. slots holds only
//   the keys of BUCKET_SLOTS that have at least one cell; a cell that is no text is ''. Read the pages
//   through `order`: the keys of byPage come in another order when a title is a whole number.

export function alignTables(content, tables)
// → { ok: boolean, reason: string|null, templates: [Template] }   §5.1 step 1
//   content is the wikitext as downloaded; it is stripped here, and the templates carry positions in the
//   stripped text. reason is a line for a log, never shown to the user: 'the page has no wikitext' (content
//   is no text), 'the page has 1 gear table, the bucket has 2', or 'gear table 2 has the style "Ranged" on
//   the page and "Magic" in the bucket'. tables that are no list count as none.

export function parsePage(entry) // → ParsedPage
// entry: one page of the gear-tables dataset (5.11): { title, revid, timestamp, content, tables, checkedAt, stale, aligned }
// ParsedPage { title, revid, timestamp, checkedAt, stale, crossCheck: 'ok'|'bucketMismatch',
//              variants: [ParsedVariant], extras: [ParsedInventory] }
//   revid, timestamp and checkedAt are null when the entry does not give them; stale is true only for
//   `stale: true`. The page is built from the bucket alone for `aligned: false` (a missing `aligned` is not
//   false), for a content that is no text, and when alignTables fails. Never throws, whatever the entry is.
// ParsedVariant { id, page, order: int, kind: 'table'|'example',
//                 label, tabLabel: string|null, style: string|null, headingPath: [string],
//                 gear: { slots: { [gearSlot]: [ParsedGearCell] } } | null,
//                 loadouts: [ParsedLoadout], inventories: [ParsedInventory] }
//   id: '<title>#g<table index>' for a gear table, '<title>#l<n>' for an unpaired example loadout.
//   label, tabLabel, style and the titles of headingPath are plain text. tabLabel is null also for a tab
//   without a label. label falls back to 'Setup <order + 1>'. gear.slots holds the slots the table has, in
//   the order of GEAR_SLOTS. Two tables of one tab hold the same inventory and loadout objects, and a
//   loadout's inventory is the object that also stands in `inventories`.
// ParsedGearCell { row: int, parts, lead, text }        alts: { wikiName, file, annotations, notes: [{ text, name }] }
//   An alternative has no `marks`: the count of placeholders is only used to place the notes.
// ParsedInventory { label, headingPath, orient, cells, overflow, runePouch: object|null, source: 'Inventory'|'Loadout' }
//   label: the tab label, else the heading path joined with ' › ', else 'Inventory <n>' (n counts the
//   {{Inventory}} templates of the page from 1); for the inventory of a {{Loadout}} the label of its loadout.
//   runePouch is { runes: [{ wikiName, qty }], divine } or null; a pouch that names no rune is null.
// ParsedLoadout { label, source: 'Equipment'|'Loadout', worn, inventory: ParsedInventory|null, runePouch: object|null }
//   (Loadouts of one place with the same label that stand in different headed columns of one wiki table take
//   ' › <column header>' behind it, and their inventories and example variants with them: finding 15, §5.6.
//   buildActivity then tells apart what still reads alike across the pages of an activity: the page title in
//   brackets behind the label, then ' 1', ' 2' … in page order. Variant ids never change.)
//   label: the loadoutname of a {{Loadout}}, else the tab label, else the heading path joined with ' › ',
//   else 'Loadout <n>' (n counts the loadouts of the page from 1). runePouch is the pouch of its inventory
//   (the same value). inventory is null for an {{Equipment}} without an {{Inventory}} next to it, and for a
//   {{Loadout}} that names no inventory item. An {{Equipment}} that names no item, and a {{Loadout}} that
//   names nothing at all, is left out.

export function inspectPage(entry)
// → { page: ParsedPage, fellBack: [{ id, slot }], pairing: [{ label, rule: 1|2|3|4|null }] }
//   parsePage(entry) is inspectPage(entry).page. The other two are what the parser check counts and are
//   empty for a page built from the bucket alone. fellBack: the gear slots (variant id, gearSlot) whose rows
//   are 1, 2, 3 … because the template's parameters and the bucket cells differ in number. pairing: one line
//   per {{Inventory}} template, with the inventory's label and the rule of §5.7 that attached it, null when
//   none did. Used by scripts and tests, not by the app.
```

```js
// scripts/data/check-parsers.mjs   (runs only when started as a script)
export function boundOf(expected)            // → { low, high, text }: 5% either way from 60 on ('5%'), else 3 ('±3')
export function pageEntries(saved)           // saved: loadSaved() → one gear-tables page entry per page the bucket
                                             //   names, in bucket order, with aligned as alignTables says, revid and
                                             //   checkedAt null, stale false. The cutter builds its pages with it too.
export function measure(entries, resolve)    // resolve: (wikiName, gearSlot) → ItemRef. → { pages, aligned, tables,
                                             //   cells, textCells, multiPart, multiTier, multiAlt, inventories, rule1,
                                             //   rule2, rule3, rule4, unpaired, fellBack, examples, extras, mentions,
                                             //   textMentions, unresolved: [{ name, count, page }] most frequent first }
export function reportLines(measured)        // → [{ label, measured, expected, bound, ok }], the 13 lines of the check
```

### 5.9 Conditions, activity, weapons, fill (tasks 9 and 10)

```js
// src/shared/setup/conditions.js
// Condition as §4, each with source: 'table'|'footnote'|'annotation'|'label' and an optional sourceUrl.
//   A setComplete condition is { t: 'setComplete', set }: it carries no `pieces` (§4 lists them); the pieces
//   are in ConditionIndex.sets. A condition of the table has the sourceUrl of its row (the first of a list).
export function buildConditionIndex(itemConditions, index) // → ConditionIndex (holds Maps)
// The item names of rows and sets are equipment.json names. They become ids through
// index.equipmentIdsOfName, and through index.aliasesOf where a row says withAliases. A set's names count
// with aliases when the row that asks for the set says withAliases (void, crystal).
// ConditionIndex { rowsOf(itemId) → [{ id, rule, condition, effect }]   rule: the row's sentence (Q3), null
//                                     without one. The rows of the id itself; for an id with
//                                     neither an own equipment row nor an alias, the rows of index.pageBaseId(id) (D26).
//                                     A new array of frozen entries; condition has source 'table'.
//                  sets: { [setId]: { label, pieces: [{ slot, names: [string], ids: [int] }
//                                                     | { slot: 'head', names: { melee, ranged, magic: [string] },
//                                                         byClass: { melee, ranged, magic: [int] } }],
//                                     withWeapon: [int] } },         frozen; in the order of the table
//                    names: the equipment names of the group, as the table writes them (setStatus names a
//                    missing group by the first). ids: ascending; besides the ids of the names (and their
//                    aliases) every copy of their item pages that has neither a row nor an alias and whose
//                    pageBaseId is one of them (D26), so that the copy a bank really holds is found, and found
//                    as broken when it is. withWeapon: ascending, without such copies.
//                  setOf(itemId) → setId|null,           the set the id is a piece of, by the same rule as rowsOf
//                  setWeaponOf(itemId) → setId|null,     the set the id is the weapon of (a bow of the crystal set)
//                  isTaskHeadgear(itemId) → boolean      rows 1 and 2
//                  isSalve(itemId) → boolean }           row 3
// A table that is no object, a row without a condition and a set that is no object are left out; nothing throws.
export function conditionsFromText(text, source, env) // → [Condition]; one condition per text (§7.3), [] for a
                                                      //   text that is no text or is blank
// env: { namesOnTable: (lowerCaseName) → ItemRef|null, category: string|null, categories: [string],
//        resolve: (name) → ItemRef, item?: { taskHeadgear: boolean, sets: [setId] } }
//   namesOnTable: a weapon the same table lists (buildActivity answers for the names of the `weapon` and
//     `twoHanded` lists that are items or groups with slotOk; a helm of the same table is no weapon).
//   resolve: a name read as a weapon. buildActivity resolves with the slot 'weapon', so `slotOk` says whether
//     the name is one; conditionsFromText takes a name only when it is, and asks only for names of more
//     than one word and for "Toxic blowpipe".
//   item: what the condition table says of the item the text stands on. With it, a text about a Slayer task
//     gives onTask only when taskHeadgear is true, and a text about a set gives its condition only when
//     `sets` holds that set; such a text then goes on to the rows after it. Without `item` every row may match.
//   Any member may be missing: a lookup that is missing finds nothing.
// A condition made here carries `text`, the note or remark it came from. A condition taken from the
// condition table (source 'table') or from a label rule (source 'label') has no `text`.
// Key order: t, the fields of the type, source, text. An onTask condition has `category` only when one is known.
export function setStatus(set, ownership, combatClass)
// → { complete: boolean, missing: [string], bySlot: { [slot]: Found } }
//   set: one entry of ConditionIndex.sets. bySlot holds the satisfying copy of each satisfied group. While the
//   bank is unknown, complete is false and missing is [] (nothing is called missing in a bank that was not
//   looked at). A set that is none gives { complete: false, missing: [], bySlot: {} }.
export function evaluateCondition(cond, ctx, call, state) // → 'met'|'unmet'|'unknown'
// ctx: SetupContext, call: SetupCall (both in 5.10); the same pair every function of 5.9 to 5.12 takes.
// state: { sets: { [setId]: setStatus result }, weapon: { id, row }|null, wikiListed: boolean }
//   what the slot walk knows at this moment. wikiListed: the item stands in a wiki list of call.variant.
//   state may be missing (no weapon, not listed). A setComplete whose set is not in state.sets is worked out
//   with setStatus(ctx.conditionIndex.sets[set], ctx.ownership, call.variant?.combatClass); a set the table
//   does not have is 'unknown'. A location other than 'wilderness', a `not` without `of`, a condition of an
//   unknown type and a condition that is none are 'unknown'; an empty `all` is 'met', an empty `any` 'unmet'.
//   A call without taskCtx answers onTask with 'unknown'.
```

```js
// src/shared/setup/activity.js
export function buildActivity(spec, env) // → Activity (§4), plain JSON
// spec: { id, kind, title, pages: [{ page: ParsedPage, role: 'strategy'|'generic' }],
//         monsters: [{ name, version, page? }],   page: the monster's wiki page. Give it: 133 pairs of name and
//                                                 version stand on more than one page ("King Black Dragon" and
//                                                 its copy in the PvM Arena), and ctx.monstersOf tells them
//                                                 apart by it.
//         slayer: { category: string|null, taskNames: [string] }|null,
//         skilling?: true }                       a skilling boss (F6 of section 11); buildCatalogue passes the
//                                                 row's `skilling`
// env:  { index, groups, conditionIndex, variantRules, categories: [string] }
//       groups, conditionIndex and variantRules may be null: then no name is a group, no item has a condition
//       of the table (and no note is read as a task or set condition), and no label is special or requires anything.
// Activity { id, kind, title, skilling: boolean, wikiPages: [{ title, role, revid, fetchedAt, stale }],
//            slayer (a copy, or null), monsters (copies), variants, extras, unresolved }
//   skilling: true only when the spec says so (F6). Selection fills no slot of such an activity: a slot whose
//   list holds no found item is KEEP_EMPTY with why 'noneFound' (the weapon, the ammunition and every other
//   slot alike), and buildReadiness gives it gear null and no supply line.
// Everything a parsed page holds is kept under its own name, and copied: nothing in an Activity is an object of
// the page it was built from. Added to it:
//   GearAlt   { wikiName, file, annotations, notes } + ref: ItemRef, conditions: [Condition]
//   Variant   the ParsedVariant (id, page, order, kind: 'table'|'example', label, tabLabel, style, headingPath,
//             gear, loadouts, inventories) + source: 'wiki'|'wikiGeneric' (the role of its page), combatClass,
//             multiStyle, special, requires: [Condition with source 'label' and the rule's sourceUrl], crossCheck
//   InvCell   { raw, kind, wikiName, anchor, noted, qty, cls, clsNames } + ref: ItemRef|null, clsMembers: [int]
//             kind 'unresolved' with a ref of kind 'text' for a name that is no item; ref null for a class cell
//             and for a cell the parser could not read. clsMembers: ascending, for a {{MinPrice}} cell only.
//   rune      { wikiName, qty } + ref        worn item of a loadout   { wikiName, anchor, qty } + ref
// An inventory, a rune pouch and a loadout that several variants share on the page are one object in the
// Activity too (built once), and a loadout's inventory is the object that also stands in `inventories`.
// Variant.combatClass of a table WITHOUT a weapon list (R2 of section 11; two boss tables): the class that
//   more than half of the items its worn lists name first (row 1, first part, first tier; not `special`, not
//   `ammo`) are worn for by gearClass(), when at least three of them agree; else null.
// Variant.combatClass of a table (F2 of section 11): the class of the weapons that the FIRST PART of the row-1
//   cells of `weapon` and `twoHanded` name ('mixed' for several classes); only when no first part names a
//   weapon, that of all their parts; null when none does. What stands behind a "+" is a switch.
// Activity.extras holds the unpaired inventories. Variant also keeps kind: 'table'|'example' and order.
// Activity.unresolved: [string] lists the wiki names of its gear tables that stayed text, each once, in page order.
```

```js
// src/shared/setup/weapons.js
export function weaponFacts(row) // → { cls: 'melee'|'ranged'|'magic', twoHanded: boolean, takes: AmmoKind|null }
// AmmoKind: 'arrow' | 'bolt' | 'boltRack' | 'javelin' | 'atlatlDart'
// `takes` asks the name before the category: equipment.json files the ballistas under Crossbow and the atlatl
// under Bow. A bow that makes its own arrows (name starts with Bow of Faerdhinen, Crystal bow, Craw's bow or
// Webweaver bow) takes nothing. The Venator bow is not one of them: the wiki writes arrows for it wherever a
// gear table names it (F8 of section 11). A row that is none: melee, one-handed, takes nothing.
export function isUsableWeapon(row)     // → boolean   (R2 of section 11)
// Whether a weapon-slot row is a weapon to fight with: speed is a number of at least 2 (real weapons have
// 3 to 9, greegrees and crates 0 or -1) AND an attack or strength bonus of its own class is above zero
// (melee: stab, slash or crush, or str; ranged: ranged or ranged_str; magic: magic or magic_str). false for
// a row that is none. rankWeapons and fillCandidates('weapon') leave every other row out.
export function ammoKindOf(row)         // → AmmoKind | 'blessing' | 'other'
export function ammoFits(ammoRow, weaponRow) // → boolean
export function gearClass(row)          // → 'melee'|'ranged'|'magic'|null, by the row's offensive bonuses
// magic = offensive.magic + 10 × bonuses.magic_str, the field as equipment.json holds it (50 for 5%).
export const LABEL_HINT_IGNORE // ["akkha's shadow"], frozen: phrases taken out of a label before its words are read (D28)
export function listedWeaponRows(variant, index) // → [equipment.json row]
// The rows of the weapons that the `weapon` and `twoHanded` lists of a Variant name: for every alternative
// whose ref is an item or a group with slotOk, index.equipmentFor(id) of each id of ref.itemIds that is worn
// as a weapon, each row once, in the order of the lists. [] for a variant without a gear table. It is the
// second argument of labelHint; selection (task 11) calls it, so that the app and the pinned tables agree.
export function labelHint(variant, weaponRows) // → { label: string, weapon: string, test: (row) => boolean } | null   (§8.4)
// weapon: what the label asks for, in words, as SKIP_LABEL and LABEL_MISMATCH say it: the text of each rule
// whose word matched, in the order of the table ("a crossbow", "a blowpipe", "a bow", "an atlatl",
// "chinchompas", "a scythe", "Tumeken's shadow", "Dinh's bulwark", "Dharok's greataxe"), then the name of each
// listed weapon whose first word matched and which no matched rule accepts; one text as it is, more joined
// with ", " and a last " or ".
// variant: only tabLabel and style are read. weaponRows: from listedWeaponRows(variant, index).
// The words of the table of §8.4 are whole words ("Chinchompas" is not the word chinchompa). The rule of the
// first word reads the names of weaponRows (equipment.json names) and accepts every row of that name; a word
// counts from six letters on, apostrophes not counted ("dharok's" has seven, "dinh's" five). A typographic
// apostrophe in a label is read as a plain one. test(row) is false for a row that is none. label is the
// variant's style or tabLabel as it was given. null also when weaponRows is no list or empty.
export function labelClass(variant) // → 'melee'|'ranged'|'magic'|null   (§8.3 step 5; F2 of section 11)
// The one combat class a whole word of the tab label or the style names: melee; ranged, range; magic, mage.
// null when they name none or more than one. Selection asks it only for a table whose combatClass is 'mixed'
// or null: the weapon fill then takes only weapons of that class while one is found, and the slots the
// lists leave open are filled for it before the class of the weapon in hand.

// src/shared/setup/fill.js
export function buildWeaponOrder(tables, resolveIds) // → WeaponOrder (holds a Map)
// tables: [{ weapon: [cellHtml], twoHanded: [cellHtml] }] for every gear table: the bucket's `weapon` and `2h`
//   lists. A list that is missing or is no list is none.
// resolveIds(wikiName) → [int] | { ids: [int], also: [int] }: the ids of a name that is ONE item, and with
//   `also` the ids that only count as it (§6.6); [] for a group and for a name that is no item, which are then
//   no weapon of the order. An id of `also` is compared as the weapon it counts as (the earliest such weapon
//   when it counts as two) unless a list names it itself. The app (task 16) and the tests give it
//   (name) => { const ref = resolveName(index, groups, name, 'weapon');
//               if (ref.kind !== 'item') return [];
//               return { ids: ref.itemIds.filter((id) => !ref.alsoIds.includes(id)), also: ref.alsoIds }; }
// WeaponOrder { compare(aId, bId) → { shared: int, aAbove: int, bAbove: int } }
// A weapon's position in a list is its best (row, tier) over all parts of the cells (D21). Every alternative
// that parseBucketCell reads counts, also one that is named by a plain link. A weapon is known by the smallest
// id of its name; compare answers for every id of the name, and gives zeros for an id that no list names and
// for a weapon with itself. An id that two names claim goes with the smaller weapon.
export function resolveStaffOrder(poweredStaffOrder, index) // → { order: [[int]], wildernessFirst: [int] }
// Names are equipment.json names, resolved with index.equipmentIdsOfName; every id that index.aliasesOf sends
// to one of them is added (an ornamented trident ranks with the plain one). Ids ascending. A place whose names
// resolve to nothing stays in `order` as []; a table that is none gives { order: [], wildernessFirst: [] }.
export function weaponIndex(row, ammoRangedStr) // → number, the I of §8.5; 0 for a row that is none
// ammoRangedStr counts for a ranged weapon only. A below −64 counts as −64. A magic weapon is worked out like a
// melee weapon; nothing ranks magic weapons by the index.
export function bestAmmoStrOf(ownership, index) // → (weaponRow) → int: the env.bestAmmoStr of fillWeapon (D19)
// For a weapon that takes ammunition: the highest ranged strength among the found ammo-slot items of that
// kind. For a weapon whose name contains "blowpipe": among the found weapon-slot items whose name ends with
// " dart" (the Atlatl dart is an ammo-slot item and no dart for a blowpipe). Else 0. "Found" is held in a
// synced container, whatever the state of the copy.
export function rankWeapons(rows, env) // → [row], best first
// The rows that compete, each once: the melee and ranged rows when there is one, else all rows as magic
// weapons. Only rows that isUsableWeapon() accepts compete (R2). Melee and ranged rows are ordered by the
// number of other rows each beats; of rows that beat as many, the one that beats more of them on the wiki's
// lists comes first, then the higher index, then the lower id (finding 11 of section 11). fillWeapon answers with its first row and
// the two after it.
export function fillWeapon(rows, env)
// → { row, basis: 'wikiOrder'|'index'|'magicOrder', params, others: [row] } | null
// rows: equipment.json rows; a row given twice competes once; null without a row.
// env: { order: WeaponOrder|null, staffOrder (from resolveStaffOrder)|null, bestAmmoStr: (weaponRow) → int,
//        wilderness: boolean }
// params are those of the FILL_STAT reason: wikiOrder { other: the name of a row the wiki places the pick
// above, lists: in how many weapon lists }; index { cls, a, s, t }, the terms of the pick's index (s with the
// ammunition, t one tick less for a ranged weapon); magicOrder {}. Of several rows of wildernessFirst the one
// with the higher magic attack comes first.
// The pick of the melee and ranged rows (finding 11 of section 11) is the first row of the ranking of which a
// sentence is true: wikiOrder when the wiki places it above the row that stands next; else index when its
// index is the highest of all rows; else wikiOrder with the best-ranked row the wiki places it below it. A
// row of which none holds is passed by (the row with the highest index always qualifies). `others` are
// the first two of the other rows in ranking order, whether they stand before the pick or after it.
export function fillSlot(slot, rows, env)
// → { row, metric: string, value: number } | null
// env: { cls: 'melee'|'ranged'|'magic'|null, weaponRow: row|null }
//   rows are the items the setup can use (fillCandidates of select.js, 5.10). Since the answer to Q5 the
//   row is ALWAYS the best of them by the ordered bonuses of §8.5; nothing else that was found is read
//   (the `held` of F7 is gone).
// Only rows whose `slot` is the slot asked for compete. A cls that is none of the three ('mixed', null)
// compares prayer and the defence bonuses. Without weaponRow a melee row counts by its own best attack type.
// `value` is the bonus as the game shows it: magic damage in percent (equipment.json holds it in tenths of a
// percent, so 50 is given as 5), every other bonus as the row holds it.
// `metric` is one of 'strength bonus', 'attack bonus', 'ranged strength', 'ranged attack', 'magic damage',
// 'magic attack', 'prayer bonus', 'total defence bonus' (the sum of the five defence bonuses; called
// 'defence' before F7). It is a bonus that no other ROW GIVEN has more of (the sentence says "Highest …
// among the items found in your synced bank that this setup can use"): the first bonus above zero in which
// the best row is the highest. Where it is the highest above zero in none (it stands first for having no
// penalty), the first bonus in which the rows differ is named, with the value the best row has there (zero
// or less, and the highest of the rows). null when the best row has no bonus above zero: the slot is then
// KEEP_EMPTY with why 'nothingUseful'.
export function slotMetric(metric, weaponRow = null) // → (row) → number, the value fillSlot states for that
// metric; null for a name that is none of the eight. checkSetup rule 9c reads a setup's fills with it.

// src/shared/setup/coverage.js
export const WEIGHTS         // { weapon: 3, head: 1, body: 1, legs: 1, neck: 1, cape: 1, hands: 1, shield: 1, feet: 0.75, ring: 0.75, ammo: 0.5 }, frozen
export const Q_FILL = 0.05
// SPECIAL_PENALTY is gone (R1 of section 11): a special-purpose table is sorted, not marked down.
export const MIN_FULL_SLOTS = 6   // F1 of section 11
export function isPartialTable(listedSlots) // → boolean: the table lists only a part of a setup (F1)
// listedSlots as for coverageOf. true when it names fewer than MIN_FULL_SLOTS worn slots, or no body, or no
// legs (`twoHanded` is the slot `weapon`, `special` is none); true for a list that is none.
export function q(row, tier) // → max(0.1, 1 − 0.2·(row − 1) − 0.05·(tier − 1)), worked out in hundredths: q(5, 1) is 0.2
export function coverageOf(picks, listedSlots, twoHanded) // → { coverage, filled, listed }
// picks: { [wornSlot]: { wikiRow: int|null, wikiTier: int|null } | null }: the `pick` of each SlotBank (5.10).
//   wikiRow null is a FILL_STAT pick; null or a missing key is an empty slot.
// listedSlots: the slots the table has a list for. `twoHanded` is read as `weapon`, a slot named twice counts
//   once, and a name without a weight (`special`) is not counted. A pick in a slot that is not listed is not
//   counted either.
export function orderVariants(summaries) // → a new array of the same summary objects, best default first (§8.2)
// Tables: those with `partial: true` after every other table (F1); then those with `special: true` after
// every table that is none (R1 of section 11: a special-purpose table is never the default while the activity
// has a whole table for everyone); then those with an unmet requirement after the others; then those whose
// weapon is no pick from the wiki's list (weapon null, or weapon.wikiRow null: a FILL_STAT or SPECIAL_MAIN
// weapon) after every table of which a listed weapon was found; then coverage; then the weapon row; then wiki
// order. Examples last. The key "a listed weapon was found" is the user's ruling of 2026-10-13 (section 11.1):
// it comes after the three demotions and before the coverage, so coverage still decides inside each of the two
// groups, and nothing changes where no table has a listed weapon. readinessVariantId() uses the same order.
```

### 5.10 Selection, inventory, setup (tasks 11 and 12)

The two arguments every function below takes (and `evaluateCondition` of 5.9 and `buildReadiness` of 5.12):

```js
// SetupContext — per account and dataset state; holds Maps; main process only. Made by createSetupContext.
// { account, index, groups, conditionIndex, classIndex, weaponOrder, staffOrder, sets (resolved item sets),
//   prices: { [id]: { high, low } }|null, monsters: [MonsterRow],
//   ownership,                              createOwnership (5.5): bankKnown, poolComplete, counts, find, …
//   monstersOf(activity) → [MonsterRow] }   the rows that activity.monsters names
//
// SetupCall — per activity or per variant; a plain object the caller builds for each call.
// { activity: Activity|null,                null only for buildReadiness of a boss that has no activity
//   variant: Variant|null,                  the variant the call is about; null where a function walks all of them
//   taskCtx: { onTask: true|false|'unknown', taskName: string|null, category: string|null },
//                                           category: the Slayer category of the account's task when the
//                                           match was made through one, else null (bossOnTask, 5.12)
//   kcOf: (bossKey) → number|null,          kill count by boss key (killCount of 5.12 over the catalogue)
//   wilderness: boolean,                    always false in stage 2a
//   summaries?: [VariantSummary] }          when the caller has them already; buildSetup makes them otherwise

// src/shared/setup/context.js   (task 9; a module of its own, so that conditions.js, select.js, inventory.js
//                                and readiness.js can use it without importing buildSetup.js, which imports them)
export function createSetupContext(input) // → SetupContext
// input: { account, index, groups, conditionIndex, classIndex, weaponOrder, staffOrder, sets,
//          prices: { [id]: { high, low } }|null, monsters: [MonsterRow] (every row of the dataset, or []) }
// It adds ownership and monstersOf. It is built once per account-data digest and dataset state (5.13).
// classIndex, weaponOrder and staffOrder may be null until the tasks that build them (12 and 10) are done.
// account, groups, conditionIndex, sets and prices may be null or left out (null in the context); monsters
// that are no list are []. The context has exactly the twelve keys of SetupContext.
// monstersOf(activity): the rows of ctx.monsters that an entry of activity.monsters names, each once, in
// the order of the dataset; [] for an activity that is none or names no monster. An entry { name, version,
// page? } names a row by its page when it has one, else by its name, and by monsterVersion(row) (5.11)
// unless it has no version, which asks for every version.
export function reqContext(ctx, call) // → ReqContext (5.4)
// { account: ctx.account, counts: ctx.ownership.counts, complete: ctx.ownership.poolComplete,
//   kcOf: call.kcOf, onTaskFor: () => call.taskCtx.onTask }
// A call without kcOf answers null, and one without taskCtx 'unknown'.
export function refView(index, ref) // → RefView { wikiName, kind, id, image }   (task 12)
// A wiki name as every view model carries it: id is ref.displayId, image index.imageOf(id), both null for a
// name that is no item. select.js, inventory.js and recommended.js all make their RefViews with it.
export function namedId(ref) // → int|null   (task 12)
// The id of the item a wiki name itself names: ref.exactIds[0], else ref.displayId; null for a name that is
// no item and for a ref that is none. For the name of a page it is the display id; for a name that spells
// out a version ("Prayer potion(3)", "Ring of suffering (ri)") it is that version, while the name is still
// shown by its page. Every price of 5.10 is read by this id first; in the Recommended lists the other
// versions of its item page are asked where it has none (F5 of section 11).
```

```js
// src/shared/setup/select.js
export function selectSlots(ctx, call, { explain = true } = {}) // → Selection, for call.variant
// Selection { slots: { [wornSlot]: SlotBank }, special: [{ ref: RefView, owned: true, ownedId }], twoHanded: boolean,
//             notes: [Reason], weaponRow: int|null, weaponFill: boolean, usedSets: [setId] }
//   slots     one SlotBank for each of the eleven WORN_SLOTS, in that order, whatever the table lists
//   special   the alternatives of the `special` list that are found whole and not marked, each wiki name
//             once, in list order; in the shape of SetupResult.special (ref is a RefView). A copy that is
//             worn is not carried as well (F4 of section 11): an entry is the best held copy of the name
//             of which more is held than is worn, so the weapon in hand stands here only when a second
//             copy of it is held. checkSetup rule 4 counts these entries with the worn slots.
//   notes     [LABEL_MISMATCH] or []
//   weaponRow the wiki row of the weapon pick; null for a fill and without a weapon
//   usedSets  the sets that are worn, in the order of the condition table
// The weapon (F3 of section 11): the first parts of the weapon cells are walked by row, tier, list and
//   written order; only when none of their weapons is accepted, the later parts ("+ Toxic blowpipe") are
//   walked in the same order, before any fill. A pick from a later part is WIKI_TOP or WIKI_RANK by its row
//   and tier like any other, and the other parts of its cell, the first among them, are its switches.
//   A weapon that is passed over in several rows for the same reason is in `skipped` once.
// The class the open slots are filled for (F2, F3): variant.combatClass when it is one of the three; else
//   labelClass(variant); else the class of the weapon in hand. With a weapon picked from a later part it is
//   always the class of that weapon.
export function fillCandidates(ctx, call, slot, weapon = null, known = {}) // → Map<equipment row, held id>   (Q5)
// "The items … that this setup can use" of the FILL_STAT sentence, for one worn slot of call.variant: the
// held items of the slot that may fill it. Not marked, not broken, no id that an alternative of the slot's
// own wiki lists stands for (any part of any cell), no piece of a set, and no row of the condition table
// against it (evaluated with wikiListed false; task headgear needs onTask 'met'). weapon: { id, row } of
// the weapon in hand, or null. known: { listed?: Set<int>, sets?: { [setId]: setStatus } }, what the caller
// has worked out already. Each row once, with the first held id of it. Empty for a skilling activity. For the
// slot 'weapon' only rows that isUsableWeapon() accepts (R2).
// A weapon slot that stays empty is KEEP_EMPTY 'noneFound' when no weapon-slot item is held (and for a
// skilling activity), else 'nothingUseful' (R2): a greegree, or a listed weapon that was passed over, was found.
// selectSlots fills from it; checkSetup rule 9c holds every fill against it.
// With explain false, SlotBank carries pick and reason only; skipped, details, warnings and switches are
// [] and alternative is null. Everything else of the Selection is the same for both values of explain.
// A variant without a gear table lists nothing: every slot is then a fill or empty. With an unknown bank
// the walk answers for what the other sections hold and calls no set incomplete; buildSetup does not ask it.
```

```js
// src/shared/setup/inventory.js
export function buildClassIndex(consumableClasses, index) // → ClassIndex (holds Maps)
// ClassIndex { classOf(itemId) → classId|null, members(classId) → [{ ids: [int], pages: [string], all: boolean }],
//              text(classId) → string, placeholder(templateName) → classId|null,
//              fallbacks(classId) → [{ to, warn: reason code|null, onlyIds: [int]|null }], unblighted(page) → page|null,
//              firstFound(classId, ownership, onlyIds = null) → { name, page, id, have } | null }
// classOf: of several classes that hold the id (a Sanfew serum is in prayerRestore and in antipoison) the
// one listed first. members: copies; ids in page order, each page beginning with the id it is shown by.
// text: '' for a class the table does not have. firstFound: the first member, in the order of the class, of
// which something is held; a member with all: true needs every one of its pages, and `have` is then what
// is held of the page held least. name is the member as §10.4 writes it (its pages joined with " with "),
// page its first page, id the display id of that page. With onlyIds only a member whose ids are all among
// them counts. A table that is none gives an index without classes. Built on a partial item index the
// members have no ids and nothing is ever found.
export function annotateInventory(grid, ctx, call, { mode = 'bank', special = [] } = {}) // → InventoryResult
// special: Selection.special of the same variant (bank mode), or [] — the special-attack weapons that get lines.
// It is read in bank mode only. call.variant may be null (an inventory that belongs to no variant): nothing
// is then on a special list. A ctx.classIndex of null is read as a table without classes: a class
// placeholder is then 'unresolved', and no consumable is replaced.
export function supplyGaps(ctx, call) // → [Reason]  SUPPLY_MISSING reasons for readiness (§13.3), for call.variant
// In this order: superAntifire, antifire, antivenom, antipoison (each only when a cell of the variant's first
// inventory names a member), then food, prayerRestore. [] with an unknown bank, with a partial index and
// without a class table. call.variant may be null: then food and prayerRestore alone are looked for.
export function checkInventory(result, grid, ctx, call, mode) // → [string]: rule 10 of §18.3 for one inventory
// result: the InventoryResult; grid: the InventoryGrid it was made from. A line begins with the place it is
// about: "grid: …", "slot 3: …", "overflow 1: …", "line 2: …", "lines: …", "rune pouch: …". checkSetup calls it
// for every inventory and puts "inventory <n>, " in front.

// src/shared/setup/recommended.js
export function recommendedSlots(ctx, call) // → { [gearSlot]: SlotRecommended }, for call.variant; {} without a gear table
export function exampleLoadouts(ctx, call)  // → SetupResult.loadouts, for call.variant; [] for a variant without one
// The worn items of every example loadout of the variant, each with an owned mark by the rule of the ticks of
// recommendedSlots; no mark while the bank is unknown. buildSetup uses it in both modes.
```

```js
// src/shared/setup/buildSetup.js
export function summariseVariants(ctx, call) // → [VariantSummary], in wiki order; call.variant is not read
// VariantSummary { id, page, kind: 'table'|'example', label, tabLabel, style, special: boolean,
//                  partial: boolean,     isPartialTable() of the variant's gear lists; false for an example.
//                                        It is a fact of the table and is set whatever the bank is (F1).
//                  requires: [{ text, status: 'met'|'unmet'|'unknown' }],
//                  coverage: number|null, filled: int|null, listed: int|null,
//                  weapon: { name, wikiRow: int|null } | null, isDefault: boolean }
// page is the title of the wiki page the variant stands on (an activity can span two pages).
// coverage, filled, listed and weapon are null for kind 'example' and when the bank is unknown.

// requires: one entry per `requires` condition of the variant, text from describeReq. isDefault marks the
// first of orderVariants, whatever the account stored (also an example, when the activity has no table).

export function defaultVariantId(activity, summaries, account) // → { variantId, by: 'default'|'user' } | null
// account may be null. Without summaries the first variant of the activity is the default.
export function readinessVariantId(summaries) // → variantId|null: the first table variant of orderVariants,
                                              //   which is a whole setup while the activity has one (F1), and
                                              //   no special-purpose one while it has a whole plain one (R1)
export function buildSetup(ctx, call, mode) // → SetupResult, for call.variant
// mode 'bank' or 'recommended'; any other value throws a RangeError. A variant of kind 'example' has
// slots {} and special [] in both modes; its loadout is in `loadouts` and its inventory in `inventories`.
export function listsTaskOnly(ctx, variant)   // → boolean: the lists of the variant hold an item that works on a Slayer
//   task alone (conditionIndex.isTaskHeadgear of one of its ids). It is what ON_TASK and ON_TASK_UNKNOWN are
//   emitted for, and half of SetupView.taskSwitch. false for an example loadout and without a condition index.
export function otherInventories(ctx, call, mode) // → [InventoryResult & { from: string|null }]   (§16.5, R4)
//   What a setup view shows below the inventories of call.variant: the inventories of call.activity.extras
//   (from null), always; and, when call.variant has no inventory of its own, those of every example variant
//   but call.variant (from: that example's label), in page order. Each is annotated with variant null and
//   special [], as the extras were before.
export function checkSetup(result, ctx, call) // → [string] violations of §8.3 step 10 and §18.3; [] when sound
// call.variant gives the lists, the inventories and the combat class the Void helm rule needs. A line starts
// with the place it is about ("ring: …", "weapon skipped: …", "notes: …", "variant reason: …",
// "inventory 1, slot 9: …", "inventory 1 lines: …", "loadout <label>: …"). The rules of the picks (1 to 9a,
// and 9c: a FILL_STAT of basis slotStat is worn by an item of fillCandidates(), states the pick's own
// value of the bonus it names, and no other of those items, for ammunition of the pick's kind, has more
// of it; 9d: a weapon FILL_STAT carries noList exactly when the table has no weapon list; and 9e: a
// SPECIAL_MAIN weapon is on the special list, on no weapon list, and its `why` is true of the bank) are asked of a bank-mode
// result only. Rule 4 counts the carried special-attack weapons with the worn slots (F4). A result of Recommended mode is checked for its lists instead ("slots:
// …", "<list>: …"): they are the lists and rows of the wiki's table, a tick stands only on a held id, and a
// price only on an alternative that is not ticked, with a known bank, and above 0. Both modes are checked
// for their reasons (those of the inventories included), for rule 10 through checkInventory, and for the
// marks of their loadouts, which may stand only on a held id.
```

Shapes that cross IPC (they refine §4; names not listed are as in §4):

```js
// RefView { wikiName, kind: 'item'|'group'|'text', id: int|null, image: string|null }      id is the display id
// SetupResult {
//   activityId, variantId, mode: 'bank'|'recommended',
//   context: { onTask: true|false|'unknown', taskName: string|null, bankKnown: boolean, bankAt: ms|null, bankSource: string|null },
//   variantReason: Reason|null,          VARIANT_USER, VARIANT_DEFAULT, or null when neither is true (D22)
//   slots: { [slot]: SlotBank } | { [gearSlot]: SlotRecommended },   {} for a variant of kind 'example' and for bank mode with an unknown bank
//   special: [{ ref: RefView, owned: boolean, ownedId: int|null }],
//   loadouts: [{ label, source, worn: { [slot]: { ref: RefView, owned: boolean, ownedId: int|null, qty: int|null } } }],
//   inventories: [InventoryResult],      every wiki inventory of the variant, in page order; [] when it has none
//   blockers: [Reason], notes: [Reason]
// }
// SlotBank {
//   pick: { itemId, name, image, ownedId, ownedVariant, wikiRow: int|null, wikiTier: int|null, rows: int|null } | null,
//     itemId        the display id of the found item's page (icon and price); ownedId when the index has no page for it
//     name, image   index.nameOf(ownedId), index.imageOf(itemId)
//     ownedId       Found.ownedId: the held id that satisfies the wiki name ("I can't use this" marks this id)
//     ownedVariant  Found.cls: 'usable' | 'degraded' | 'uncharged' (a broken copy is never picked)
//     wikiRow, wikiTier   the row and tier of the picked alternative; null for a FILL_STAT pick
//     rows          the highest row number of the list the pick came from (the `of` of WIKI_RANK); null for a fill
//   reason: Reason, details: [Reason], warnings: [Reason],
//     details, in this order: WIKI_EQUIVALENT, WIKI_EQUAL_ALT, TWO_HANDED_CHOICE or OTHER_CANDIDATES,
//     EFFECT, NOTE_WIKI. warnings: VARIANT_UNCHARGED or VARIANT_DEGRADED, LOW_QTY, AMMO_TIER_UNVERIFIED.
//     EFFECT and VARIANT_REQUIRES carry the sourceUrl of the curated row they come from.
//   skipped: [{ ref: RefView, reason: Reason }],          at most three
//   switches: [{ ref: RefView, owned: boolean }],
//   alternative: { pick, reason: Reason } | null
// }
// SlotRecommended {
//   rows: [{ row: int, text: string|null, lead: string|null,
//            parts: [{ tiers: [{ alts: [{ ref: RefView, owned: boolean, ownedId: int|null, ownedName: string|null,
//                                         price: number|null, tradeable: boolean|null,
//                                         notes: [string], conditions: [{ text, status: 'met'|'unmet'|'unknown'|null }] }] }] }] }],
//   firstOwned: { row, tier } | null
// }
//   owned, ownedId   false and null while the bank is unknown, and for a name that is no equipment
//   price       for an alternative of kind 'item' of which nothing was found, with a known bank: midPrice of
//               namedId(ref); where that id has no price, the lowest midPrice among the versions of its item
//               page that are tradeable (the uncharged, inactive or empty version of an item that takes
//               charges: F5 of section 11). null otherwise (a found item, a group, no price data, an unknown
//               bank). Never 0.
//   tradeable   for an item: true when a version of its item page is tradeable, false when none is, null
//               when that is not known for all of them. For a group: index.isTradeable(namedId(ref)).
//   notes       the footnotes and the inline remarks of the alternative, each text once
//   status      null for a condition that hangs on the weapon in hand (withWeapon), which Recommended does
//               not choose; for an `all` or `any` that holds one, null only when nothing else decides.
//               Also null for a condition about the place or the monsters that no data decides (F10 of
//               section 11): `location` is 'met' only for a call with wilderness true, else null;
//               `targetAttribute` is what the monster rows of the activity say ('met' when all have the
//               attribute, 'unmet' when none has), else null. That the wiki lists the item decides neither.
// InventoryResult {
//   label, source: 'wiki',
//   orient: 'v'|'h',                     how the wiki lays the grid out: four across, or seven
//   annotated: boolean,                  false when the bank is unknown or the item index is partial (D23)
//   why: 'bankUnknown'|'noItemIndex'|null,   why it is not annotated; null when it is
//   cells: [ { raw, ref: RefView|null, cls: string|null, clsText: string|null, qty: int|null, noted: boolean,
//              need: int|null, have: int|null, status: Status|null, chosen: RefView|null, reason: Reason|null,
//              warning: Reason|null } | null ],      length 28
//   overflow: [same cell shape],
//   lines: [{ ref: RefView|null, clsText: string|null, need: int, have: int|null, status, reason: Reason }],
//   runePouch: { runes: [{ ref: RefView, need: int, have: int|null }], pouchFound: 'rune'|'divine'|false|null, reason: Reason } | null
// }
// Status: 'owned'|'partial'|'otherDose'|'substitute'|'placeholder'|'missing'|'unresolved'
// With annotated false: every cell has need, have, status, chosen, reason and warning null; lines is [];
// rune pouch runes keep need and have have null; pouchFound is null; the INV_RUNES reason stays (it is a wiki fact).
// clsText: the words of a class placeholder ("any good food"; for {{MinPrice}} its items joined with " or "),
// also on a cell that is not annotated, so that the grid can name it; null for every other cell and for a
// class the table does not have. `have` of a cell, a line or a rune is null for what could not be matched to
// an item (status 'unresolved'): it was not looked for. chosen of a class member is the RefView of the
// member's first page ({ wikiName: page, kind: 'item', id, image }). Cells of one group share their reason
// and chosen objects; lines carry copies of the RefViews of the special-attack weapons.
```

### 5.11 Datasets (task 8)

```js
// src/main/wiki/index.js
// A definition is { ttlMs, load(http, { previous }), client?: 'wiki' }. previous is the value of the last
// good copy, or null. createDatasets({ http, wikiHttp = http, … }) hands a definition with client 'wiki'
// the wikiHttp client; src/main/index.js builds that client with maxConcurrent: 1 (D33) and timeoutMs 60000
// (the answers are 1.1 to 2.7 MB; with the default 20 s a slow connection never got them). The six new
// definitions have client 'wiki'; the four of stage 1 do not.
// previous is the value get() answers with at that moment: the copy of this session or of the disk cache,
// also one past its ttl, and after a failed load still the last good one. It is the object the engines
// hold, so a loader never writes into it.
// After a failed load get() answers with what it has and does not try again for a pause (F9 of section 11):
// one minute after the first failure, doubled with every failure in a row (1, 2, 4, … minutes), never more
// than 4 hours and never more than the dataset's ttl (but at least one minute); after a WikiError of kind
// 'invalid' or 'refused' at least one hour. A load that works sets the count back. refresh() ignores the
// pause and is the override of "Refresh data"; a refresh that fails counts as a failure like any other.
// New names and ttl:
//   'gear-tables'          24 h
//   'item-index'           7 d
//   'monsters'             24 h
//   'boss-pages'           24 h
//   'money-making'         24 h
//   'combat-achievements'  24 h
```

```js
// src/main/wiki/api.js
export const WIKI_HOST = 'oldschool.runescape.wiki'
export const WIKI_API = 'https://oldschool.runescape.wiki/api.php'
export class WikiError extends Error                           // { name: 'WikiError', kind: 'refused'|'invalid' }
// The wiki answered, but the answer cannot be used. 'refused': it carries an `error` field (the wiki sends
// that with HTTP 200). 'invalid': it does not hold what was asked for, or too little of it; the loaders
// throw this kind for their own checks. The message names the host and never repeats text the wiki sent.
// A request that fails on the way is the HttpError of src/main/http.js, passed through unchanged.
export function bucketUrl(query)                               // → URL of one action=bucket request
export function bucketSelect(bucket, fields)
// → select(limit, offset): "bucket('<bucket>').select('<f1>','<f2>').limit(<limit>).run()", with
// ".offset(<offset>)" before ".run()" from the second page on. All six loaders build their query with it.
export async function bucketAll(http, select, { pageSize = 5000, maxPages = 8 } = {})
// select: (limit, offset) → the bucket query string. Requests pages one after another, each from the row
// after the last one received, until a page is shorter than pageSize. A short page whose length is a
// positive multiple of 500 may be a page the server capped: the next rows are asked for once more, and an
// empty answer is then the end. → raw rows. Throws WikiError 'refused' for an answer with an `error` field,
// 'invalid' for an answer without a `bucket` array and when maxPages requests did not reach the end.
export function pagesUrl(titles, { content, continuation = null })   // → URL of one action=query request, at most 50 titles
// RangeError for no title and for more than 50. rvprop is content|timestamp|ids or ids|timestamp; the
// bars of rvprop and between the titles are written %7C. continuation: the `continue` object of a cut-off
// answer; its text and number values follow as further parameters, percent-encoded (F9).
export async function fetchPages(http, titles, { content })
// → Map<requestedTitle, { title, revid: int|null, timestamp: string|null, content: string|null, missing: boolean }>
// An entry for every title asked for, in that order (a title given twice is asked for once). Batches of 50,
// one request after another. Maps `normalized` and `redirects` back to the requested title; `title` is the
// page's own title. missing: the wiki flags the page missing or invalid, or does not mention it. A page
// without a revision in the answer is not missing: its revid, timestamp and content are null. content is
// null unless it was asked for and given. An answer with a `continue` key is cut off (F9 of section 11): the
// request is repeated with the keys of that object (pagesUrl's `continuation`) until an answer has none, one
// request after another, at most one more per title of the batch; a page is taken from the part that gives
// its revision. Throws WikiError 'refused' for an answer with an `error` field, 'invalid' for an answer
// without `query.pages`, for a `continue` that is no object and for an answer that stays cut off.
export async function loadFirstValid(http, urls, validate)
// Moved here unchanged from src/main/wiki/index.js, which now imports it. The monsters loader needs it too,
// and importing it from index.js would make index.js and monsters.js import each other.
```

```js
// The loaders. Each is load<Name>(http, { previous }, limits = DEFAULT_LIMITS) and each file exports its
// DEFAULT_LIMITS (frozen). Only loadGearTables reads `previous`. Every DEFAULT_LIMITS has pageSize: 5000,
// the page size of its bucket requests, so a bucket that outgrows one answer is paged.
// src/main/wiki/gearTables.js
export const DEFAULT_LIMITS   // { pageSize: 5000, minTables: 300, minPages: 100, maxDroppedShare: 0.05, minAligned: 100 }
export async function loadGearTables(http, { previous = null, now = Date.now() } = {}, limits = DEFAULT_LIMITS)
// now: the checkedAt of the pairs checked in this load. The registry does not pass it; tests do.
export function buildGearTables({ byPage, order }, fetched, previous, now)   // → the dataset value
// The pure half of the loader: pairs every page of normaliseGearBucketRows() with its text. fetched:
// Map<title, { revid, timestamp, content }> of the pages asked for with content; a page that is not in it
// takes the text of its pair in `previous` (the last good value, or null). Changes nothing it is given.
// src/main/wiki/itemIndex.js
export const DEFAULT_LIMITS   // { pageSize: 5000, minRows: 15000, minIds: 15000 }
export async function loadItemIndex(http, context, limits = DEFAULT_LIMITS)
// src/main/wiki/monsters.js
export const MONSTERS_URLS    // the calculator's monsters.json: its CDN, then its GitHub mirror
export const DEFAULT_LIMITS   // { pageSize: 5000, minRows: 3000, minCategories: 100, minCalcMonsters: 1000 }
export async function loadMonsters(http, context, limits = DEFAULT_LIMITS)
// src/main/wiki/bossSources.js
export const BOSS_PAGE_TITLES // { boss: 'Boss', ladder: 'Guide:Bossing Ladder' }
export const DEFAULT_LIMITS   // { pageSize: 5000, minBossRows: 40, minRequirementRows: 30, minLadderTiers: 6, minLadderRows: 50,
                              //   minGuides: 580, minTasks: 620 }   (642 and 655 today; above a page of 500)
export async function loadBossPages(http, context, limits = DEFAULT_LIMITS)
// Since task 13 the two pages are checked by reading them with parseBossPage() and parseLadder(): the load fails
// (WikiError 'invalid') when fewer than minBossRows rows of the Boss page name a boss, fewer than minRequirementRows
// have requirement lines, the ladder rows stand in fewer than minLadderTiers tiers, or the ladder has fewer than
// minLadderRows rows. The fixture pages give 95, 57, 6 and 71. The value itself is unchanged (the two wikitexts).
export async function loadMoneyMaking(http, context, limits = DEFAULT_LIMITS)
export async function loadCombatAchievements(http, context, limits = DEFAULT_LIMITS)
```

Dataset values:

```js
// 'gear-tables'
// { pages: { [title]: { title, revid: int|null, timestamp: string|null, content: string|null,
//                       tables: [{ style, slots: { [bucketSlot]: [cellHtml] } }],
//                       checkedAt: ms, stale: boolean, aligned: boolean } },
//   order: [title] }
//   title is the bucket's page name, also for a page the wiki reaches through a redirect. Read the pages
//   through `order`.
//   aligned true:  content and tables passed alignTables() together.
//   stale true:    a newer revision or newer bucket rows exist that did not align, or the wiki no longer has
//                  the page; this is the last good pair exactly as it was stored (its revid, its tables, and
//                  the checkedAt of the load that last found it good). It is still aligned: true.
//   aligned false: content is null and tables are the newest bucket rows; revid and timestamp are those of
//                  the revision that did not align, null when the wiki has no such page.

// 'item-index'            { rows: [ItemRow], stats: { raw, noId, nonNumeric } }                       (5.5)
// 'monsters'              { rows: [MonsterRow], categories: [string], attributesFrom: 'bucket'|'dpsCalc'|null }
//   MonsterRow { page, sub, name, ids: [int], combatLevel: int|null, slayerLevel: int|null, slayerXp: number|null,
//                categories: [string], assignedBy: [string], attributes: [string]|null, isDefault: boolean }
//   attributesFrom 'bucket':  no row has attributes null; a monster without attributes has [].
//   attributesFrom 'dpsCalc': a row whose name the calculator does not have has attributes null.
//   attributesFrom null:      every row has attributes null.
// 'boss-pages'            { boss: { revid, timestamp, content }, ladder: { revid, timestamp, content } }
// 'money-making'          { [pageName]: number }          gp per hour, the bucket's `value`
// 'combat-achievements'   { tasks: [{ name, tier, monster: string|null }] }   in the order of the bucket
```

```js
// src/shared/bosses/monsters.js
export function normaliseMonsterRows(rawBucketRows) // → { rows: [MonsterRow], categories: [string] }   (§11.1)
// A row that is no object or has no page_name is left out; a row without a numeric id is kept with ids [].
// sub falls back to the page, name is plain text and falls back to the page. Attributes: the Bucket API
// leaves a field without a value out of a row, so when ANY row of the answer carries `attribute`, a row
// without it has [] (a monster without attributes), and when no row carries it every row has null.
export function mergeAttributes(rows, dpsCalcMonsters) // → new rows with attributes filled by name and version
// A row whose name the calculator does not have is returned as it is. A calculator monster without a name
// or without an `attributes` list is ignored; one without a `version` has the version ''.
export const monsterVersion // (row) → string: the part of row.sub after the '#' ("Post-quest"), '' for a
// monster with one version. Added in task 9: an Activity names its monsters by { name, version, page }, and
// whoever builds that list (task 15) and whoever reads it (ctx.monstersOf) must cut the version the same way.
```

### 5.12 Boss catalogue and readiness (tasks 13 to 15)

```js
// src/shared/bosses/wikiTable.js   (added in task 13: the table reader of the two parsers below)
export function wikiTables(text)
// → [{ start, headers: [string], rows: [[string]] }] for every {| … |} of the text, in order. start: where the
// line of "{|" begins (for headingPathAt). headers and every row are indexed by column: a cell that spans columns
// stands in each of them, a cell that spans rows in each of those rows, and a column without a cell holds ''.
// A cell is its wikitext without attributes, trimmed; lines that start with neither a bar nor an exclamation
// mark continue it. headers is the first row that has cells when it holds header cells only, else [].
// A row separator opens a row also when no cell follows: a separator directly before the table end gives a row
// []. Separators before the first cell open none. [] for a text without a table and for anything that is no text.
// Not read: a table inside a table.

// src/shared/bosses/bossPage.js
export function parseBossPage(wikitext)
// → [{ names: [string], section: string, lines: [string], hard: [Req] }], one per row of every table, in page order
// names: the link targets of the first cell (a picture is no link). [] for a row without cells: the page has two,
//   the row separators that stand directly before a table end.
// section: the headings above the table joined with " > " ("List of bosses > Instanced bosses").
// lines: the lines of the Requirements cell as a reader sees them, as plain text: an item by its name, a level as
//   "Ranged 70", footnotes removed, the joining word kept ("Rope (x2) or"). A line the wiki lists but `hard` drops
//   (a waived combat level) is in it. [] for a cell that is empty or {{NA}} and in a table without the column.
// hard: the requirements that all have to hold. Lines joined by "and" alone are entries of their own; lines joined
//   by "or" are one { t: 'any', of } whose parts are single requirements or { t: 'all', of }.
// Item requirements come as { t: 'item', anyOf: [], names } and a first-time item as
// { t: 'any', of: [{ t: 'kc', boss: '$self', n: 1 }, item] }; the catalogue fills ids and the boss key.
// Only tables that have a Requirements column yield rows with lines; other tables yield rows with lines [].
// Every string is plain text. Never throws; [] for a text without a table and for anything that is no text.
export function scpOf(piece)
// piece: one piece of topLevel(). The icon template both pages write a level with: {{SCP|Ranged|70|link=yes}} and
// {{SCP|Ranged|70+}} → { what: 'ranged', level: 70 }; the bare icon {{SCP|Quest}} → { what: 'quest', level: null };
// null for any other piece. what is in lower case and is not checked to be a skill. ladder.js reads levels with it.

// src/shared/bosses/ladder.js
export const LADDER_TIERS   // ['Easy', 'Medium', 'Hard', 'Elite', 'Master', 'Grandmaster'], frozen: the order of §13.4
export function parseLadder(wikitext)
// → [{ tier: 'Easy'|'Medium'|'Hard'|'Elite'|'Master'|'Grandmaster', names: [string], label: string,
//      levelGroups: [[[{ skill, level }]]],     blocks → alternatives → levels
//      quests: [string] }]
// One per row of every table that stands under a level-2 heading naming a tier, in page order.
// names: what the {{Plink}}s and the plain links of the first cell name, in the order of the cell and as written
//   ("Yama#Contracts", "Chambers of Xeric/Challenge Mode"). label: what the first Plink shows (`txt`), else the
//   names joined with " & "; the words behind the last template or link are appended ("K'ril Tsutsaroth (Solo)",
//   "God Wars Dungeon bosses (Teams)"). Two rows link to The Gauntlet and two to Tombs of Amascut; their labels differ.
// levelGroups: every block is recommended and one alternative of a block is enough; skill is a SKILL_KEYS key and
//   level is 1 to 99; [] for a row without a level. quests: link targets in full, each once.
// Every string is plain text. Never throws; [] for a text without a table and for anything that is no text.

// src/shared/bosses/onTask.js
export function canBeTask(entry)              // → boolean: the entry has a slayerTaskName or a Slayer category. The
//   other half of SetupView.taskSwitch: a raid or a skilling boss never shows the on-task switch (finding 16).
export function bossOnTask(entry, slayerValue)
// → { onTask: true|false|'unknown', taskName: string|null, category: string|null }   (§11.4)
// This is the taskCtx of a SetupCall. category is set when the match was made through a Slayer category.
// entry: a BossEntry; name, slayerTaskName and categories are read (an entry that is none matches nothing).
// slayerValue: the value of the account's slayer section, null without one. As built in task 15:
//   'unknown'  no Slayer section; and a task named "Boss" or "Bosses" whose boss the section does not name
//              (bossName null): the account is on a boss task, and it may be for this boss.
//   false      no task (task and bossName both empty): taskName null. Another task: taskName is the boss of a
//              boss task (bossName) when there is one, else the task, with single spaces.
//   true       bossName or task equals slayerTaskName or name (trimmed, lower case, single spaces, without a
//              leading "the "): taskName is entry.name, category null. Asked first.
//   true       task equals a category of the entry, with or without a final "s" on either side: taskName
//              and category are the category as the entry spells it. bossName is never read as a category.

// src/shared/bosses/catalogue.js
export function buildCatalogue({ bossKeys, pages = null, monsters = null, bossPage = null, ladder = null,
                                 moneyMaking = null, combatAchievements = null, env = null } = {})
// pages: (title) → ParsedPage|null. monsters: MonsterRow[]|null. bossPage / ladder: parser outputs or null.
// moneyMaking: { [page]: number }|null. combatAchievements: [{ name, tier, monster }]|null (the `tasks` of the
// dataset value). env: as buildActivity. Each of the six is null (or left out) when its dataset is missing.
// → { bosses: [BossEntry], problems: [string] }   plain data; nothing that is passed in is changed
// BossEntry { key, name, hiscores, rlKey, wikiPage, strategyPage,   exactly these 15 fields, in this order
//             activity: Activity|null,                    null when no page of the boss has a gear table or a loadout,
//                                                         and without gear tables or without env.index
//             monsters: [MonsterRow], categories: [string] (without 'Bosses'), slayerTaskName,
//             tier: string|null,
//             hard: [Req]|null,                           null when the boss-pages dataset is missing
//             soft: [[[{ skill, level }]]],               ladder levelGroups; [] when it has none
//             caTasks: [{ name, tier }], guide: { gpPerHour, page }|null }
// As built in task 15:
//   monsters    the rows of the dataset themselves (not copies), in the order of the dataset; a row is the
//               boss's when row.page === page && (subs === null || subs.includes(row.sub)).
//   categories  each once in its first spelling, compared without regard to case.
//   activity    id `boss:<key>`, kind 'boss', title the row's name, every page with role 'strategy', slayer null,
//               monsters [{ name, version: monsterVersion(row), page }] of the entry's rows. A page that pages()
//               does not return is left out; the others still make the activity.
//   tier, soft  of the ladder row whose label equals the table's `ladder`, else of the first row that links
//               to it, both without regard to case. soft is a copy.
//   hard        null unless bossPage AND ladder are given, also for a row with a hardOverride. Else the
//               hardOverride (a copy, nothing added to it); else pageHard(), then { t: 'quest', quest,
//               state: 'completed' } for each quest of the ladder row that no requirement names (sameQuest of
//               5.4; a quest inside an `any` of the page counts as named), then { t: 'skill', skill: 'slayer',
//               level } for the highest slayerLevel above 1 of the entry's rows unless a top-level Slayer
//               requirement of at least that level is there (one inside an `any` is no requirement of its own).
//   caTasks     in the order of the bucket; [] without the dataset. guide: null without the dataset.
//   problems    one line 'row "<key>": …' per reference a dataset at hand does not hold, per row in this
//               order: 'the gear tables have no page "<title>"', 'no gear table and no loadout on "<title>"',
//               'the monster data has no row of the page "<page>"' / '… no row "<sub>"', 'the page Boss has no
//               row for "<name>"', 'the page Boss names "<name>", which is no item of the item index', 'the
//               ladder has no row "<ladder>"', 'no Combat Achievement has the monster "<value>"', 'the money
//               making guides have no page "<page>"'. A missing dataset gives no line. For a log, never for
//               the user. On the whole saved data the one line is Sarachnis's "Slash weapon".
//   A table that is none, and a row that is no object or has no key, give no entry; nothing throws.
export function pageHard(row, bossRows, index)
// → [Req]: what the page Boss asks of a row of boss-keys.json (5.6, where build-boss-keys.mjs re-exports it).
//   The requirements of the page's rows that carry one of row.bossPageNames, each once; '$self' becomes
//   row.key; an item gets the ids of every item of its name (index.idsOfName), else of the item page of that
//   name (index.idsOfPage); a name that is neither becomes { t: 'manual', text }. index may be null: every
//   item is then manual. The parser's rows are not changed.

// src/shared/bosses/readiness.js
export function killCount(entry, account) // → number|null: the higher of the hiscores activity and the RuneLite count
// activities[entry.hiscores] and rlKillcount[entry.rlKey], own entries only; null when neither is a number.
export function buildReadiness(entry, ctx, call, summaries) // → ReadinessResult (§4)
// ctx, call: the pair of 5.10; call.activity is entry.activity (null for a boss without one) and
// call.variant is null. summaries: summariseVariants(ctx, call) or null when the entry has no activity; when
// the entry has one and none are given, buildReadiness makes them itself.
export function sortReadiness(rows) // → a new list of the same rows ordered by state, tier, name (§13.4)
// name: row.name (the engines add it, 5.13), else row.bossKey; compared in lower case by code unit. A state
// or a tier that is none of the known ones comes last in its place; an entry that is no object is left out.
// ReadinessResult has exactly the 14 fields of §4, in that order.
// ReadinessResult.hard items: { req, status, reason }; req is the entry's own requirement object. [] when entry.hard is null.
// soft items: { skill, have: int|null, recommended, status: 'met'|'short'|'unknown', block: int, alt: int }, one per
//   level of every alternative of every block, in ladder order. block and alt (from 0) say which block and which
//   alternative of it the level belongs to (added in task 15: without them a view could not show "or").
// ReadinessResult.gear: { variantId, variant (label), coverage, filled, listed, weapon: { name, wikiRow }|null, gaps: [Reason] } | null
//   null with an unknown bank, for an entry without a table variant, and for a skilling boss (F6 of section
//   11: entry.activity.skilling). The variant is the stored choice when
//   that is a table that decides, else readinessVariantId(); a table with `partial: true` does not decide
//   while the entry has a table that is whole (F1). gaps is [GEAR_GAP] or []; the same
//   reason stands in cautions. GEAR_OK: the weapon has a row of the wiki's list. GEAR_GAP: it has none (a fill,
//   or no weapon) AND the weapon lists name at least one weapon AND none of them was found, in any part of
//   any cell (F3 of section 11; ownership.find, so a broken or marked copy is found). A fill beside a found,
//   passed-over listed weapon gets neither line (task 15 rule 12, Q3): weapon.wikiRow is null and gaps is [].
//   Neither line either where the table lists no weapon at all ("Moons of Peril armour").
//   supplies: the supplyGaps of that variant; [] where gear is null.
// ReadinessResult.experience: { kc: number|null, pb: number|null, ca: { done, total }|null, reason: Reason }
//   reason: EXPERIENCE for a kc above 0, else EXPERIENCE_NONE (also for a known kc of 0). pb is given
//   whatever kc is. ca: total is the number of the entry's tasks; null without tasks of the entry, and unless
//   every tier the entry has a task in has a task list in the account's `ca` section (task 15: with the list
//   of one tier only, what is done in the others is not known, and "2 of 11" would count them as not done).
// ReadinessResult.guide: { gpPerHour, page, reason: Reason } | null
// Order of the lists: positives REQ_MET…, STAT_OK, GEAR_OK, EXPERIENCE, CA_PROGRESS; cautions STAT_SHORT…,
//   GEAR_GAP, SUPPLY_MISSING…; unknowns REQ_UNKNOWN…, BANK_UNKNOWN. BANK_UNKNOWN is in unknowns whenever the
//   bank is unknown, also for a boss without a setup; it never makes the state `unknown`.
```

### 5.13 Engines, IPC, preload (task 16)

```js
// src/main/engines.js
export function createEngines({ datasets, store, settings, tables, yieldImpl })
// yieldImpl: () → Promise, resolves on a later turn of the event loop (default: a setImmediate promise)
// tables: the object of src/shared/data/index.js; one that is null or left out is read as tables without rows
// → { bank, bosses, setup, chooseVariant, warm, selfCheck }
export function accountDataKey(account) // → string: a digest of what the engines read from an account (D31)
// 64 hex characters (SHA-256). Over, in a fixed order: the id; the values (never the `at`) of the sections
// skills, quests, diaries, ca, slayer, activities, rlKillcount, rlPersonalBest, bank, inventory, equipment and
// storage; the whole of `manual`; and the bank section's `at` and `source`. A new revision with the same data
// gives the same key. The keys of every object are sorted before they are written, so two values with the same
// content give the same key whatever order their keys came in; the order of a list counts. A missing section and
// an empty one differ. Anything that is no account gives the key of an account without anything.

// As built in task 16: the two kinds of dataset the engines read.
//   list datasets (9):  equipment, aliases, mapping, item-index, gear-tables, monsters, boss-pages,
//                       money-making, combat-achievements, in this order. Their fetch times are the key of the
//                       dataset-only build. bosses(), chooseVariant() and warm() ask the registry for these.
//   setup datasets (10): the nine and prices. setup() and selfCheck() ask for these.

// bosses(accountId) → BossListView | null (no such account)
// BossListView {
//   accountId, mode: 'bank'|'recommended',
//   bank: { known: boolean, at: ms|null, source: string|null },
//   missing: [datasetName],            the list datasets with no copy at all, in the order above (never prices)
//   dataAt: { [datasetName]: ms|null },   the fetch time of each of the nine list datasets
//   rows: [BossRow],                   sorted by sortReadiness
//   errors: int                        rows of the boss table that are not in `rows`: building the boss threw
//                                      (its catalogue entry or its readiness), or the table row names no boss;
//                                      rows.length + errors is the number of rows of the table. The view says so.
// }
// BossRow = ReadinessResult plus { key, name, wikiPage, strategyPage, activityId, hasSetup: boolean }, in that order
//   activityId is `boss:<key>` for every row, also for one without a setup.
// This shape refines the `ReadinessResult[]` of §16.7 (D29). Every row is judged by the account's own Slayer
// task (bossOnTask): the on-task switch of a setup panel does not reach the list. The same view object is
// answered until the account data, a list dataset or the mode changes; a new mode gives a new view object over
// the same `rows` array.

// setup(accountId, { activityId, variantId, onTask }) → SetupView | null (no such account or activity)
// SetupView {
//   accountId,
//   activity: { id, kind, title, pages: [{ title, role, revid, checkedAt, stale }] },
//   mode,
//   variants: [VariantSummary],        wiki order
//   chosen: { variantId, by: 'default'|'user'|'asked' } | null,   'asked': the caller named a variant that is
//                                      neither the stored choice nor the default
//   result: SetupResult | null,        null when a dataset the setup needs is missing
//   extras: [InventoryResult & { from: string|null }],   otherInventories(ctx, call, mode) of buildSetup.js: the
//                                      inventories of the page that fit no table and no loadout (from null), and
//                                      for a variant without an inventory of its own those of the example
//                                      loadouts (from: the example's label). Shown under "Inventories on this
//                                      wiki page" / "Other inventories on this wiki page", all open (R4).
//   taskSwitch: boolean,               canBeTask(entry) of bosses/onTask.js (a slayerTaskName or a Slayer
//                                      category) and listsTaskOnly(ctx, variant) of buildSetup.js: only then
//                                      does the panel draw the switch (finding 16). false without a result.
//   unusable: [itemId],                account.manual.unusable (a copy)
//   missing: [datasetName]             the setup datasets with no copy at all, list datasets first, prices last;
//                                      'item-index' here means result's inventories are not annotated (D23)
// }
// As built in task 16:
//   A boss without an activity (the wiki has no gear table for it, or gear-tables or equipment has no copy):
//     activity { id: 'boss:<key>', kind: 'boss', title: <boss name>, pages: [] }, variants [], chosen null,
//     result null, extras []. null is answered only for an id that is no `boss:<key>` of the table.
//   The variant: variantId when the activity has it; else the stored choice when the activity has it; else the
//     default. by: 'user' when the variant is the stored choice (also when it was asked for by id), else
//     'default' when it is the first of orderVariants (its summary has isDefault), else 'asked'.
//   onTask true counts only while the account's own task context for the boss is not `true`: an account that is
//     on a task for the boss keeps that context (it may hold the Slayer category the match was made through),
//     and the same result is answered for both values of onTask. Where it counts, the task context is
//     { onTask: true, taskName: <boss name>, category: null }, and `variants` are the summaries of THAT task
//     context (made on first use and kept), because on a task other items are picked and the coverage, the
//     default variant and the VARIANT_DEFAULT figures change with them. Without it `variants` are the summaries
//     the list was built with.
//   result and extras are built once per boss, variant, mode, effective switch and prices fetch time and kept
//     until the account data, a list dataset or the prices change; every other field is put together per call.
//   A setup or an extra inventory that throws rejects the call, and nothing of it is kept. For a boss that the
//     list left out (errors) the call rejects with "<boss key>: the row could not be built: <message>".

// chooseVariant(accountId, activityId, variantId) → Promise<boolean>   true when the activity has the variant and
//                                                                      manual.variantChoice[activityId] was stored
// false for an account the store does not hold and for a boss without an activity. A choice that is stored
// already is not written again (true). After the write the stored account is read: false when the store did
// not keep the choice (it refuses a map of more than 500 entries as a whole, 5.1).
// warm() → Promise     builds the dataset-only caches in the background; never rejects (a failure is logged)
// selfCheck(accountId) → Promise<[string]>   builds the list and every setup of every boss in both modes, with
//   the account's own task context. [] means all of it is sound. The lines:
//     "<boss key>: the row could not be built: <message>"                        per boss the list left out
//                 (the key is "row <n>" for a table row without a key: "… the table row names no boss")
//     "<activity id> <variant id> <mode>: <problem of checkSetup>"               per broken rule
//     "<activity id> <variant id> <mode>: the setup could not be built: <message>"   per buildSetup that threw
//     "<activity id> <variant id> <mode>: the setup could not be checked: <message>" per checkSetup that threw
//     "<activity id> other setups <mode>: inventory <n>, <problem of checkInventory>"  for the extras, and
//     "<activity id> other setups <mode>: the setup could not be built: <message>"     when annotating one threw
//     "the account is not in the store"                                           for an unknown account
```

```js
// src/main/ipc.js — CHANNELS gains
//   bossesList:  'gs:bosses:list'      no argument            → BossListView | null (no active account)
//   setupGet:    'gs:setup:get'        { activityId, variantId: string|null, onTask: boolean }  → SetupView | null
//   setupChoose: 'gs:setup:choose'     { activityId, variantId }                                → true | false
// Argument checks: activityId is a string matching /^boss:[a-z0-9-]{1,80}$/; variantId is null or a
// string of 1..200 characters (a string for setupChoose); onTask is a boolean. Anything else throws a
// TypeError naming the channel ("gs:setup:get: expected the id of a boss activity"). The argument is checked
// before the active account is looked at, and only the named fields are passed on to the engines.
// No new event.

// src/preload.js — window.gearscape gains
//   bosses: { list() }
//   setup:  { get(activityId, variantId, options), choose(activityId, variantId) }
// get sends { activityId, variantId: variantId ?? null, onTask: options?.onTask === true }.
// choose sends { activityId, variantId }.
```

### 5.14 Renderer (tasks 17 and 18)

```js
// src/renderer/loader.js — view.load(api, state) : the view's own state is the second argument.
// src/renderer/index.js  — in a smoke run, after a view is on screen: await view.smoke?.(getContext),
//                           where getContext() returns the current handler context { api, state, data, navigate, reload, patch }.
//                           As built in task 18: also for the first view; steps that throw are logged as
//                           'The smoke steps of the view "<id>" failed:' (a console error, which fails the
//                           run) and the next view still gets its turn.

// View module shape (unchanged, plus one optional member):
//   { id, title, reloadOn?, load(api, state), render(data, state), actions, inputs, smoke?(getContext) }

// src/renderer/components/reasonLine.js
export function reasonLine(reason, now)      // → markup: sentence, provenance tag, severity class
export function reasonList(reasons, now)     // → markup, '' for an empty list
export function reasonText(reason, now)      // → string: the sentence as plain text (a title, a label)   (task 17)
// As built in task 17. reasonLine is
//   <div class="reason reason-<info|warn|block>"><span class="reason-text">…</span><span class="reason-tag">Wiki</span></div>
// and '' for a reason that is none or that the catalogue has no sentence for (reasonText is '' for it): no
// sentence is made up in the renderer, and one bad reason does not take the view down; checkSetup in the main
// process is where such a reason is reported. A severity that is none of the three reads as info; a
// provenance without a label has no tag. reasonList is <div class="reason-list">…</div>, '' when no reason of
// the list has a sentence. `now` is what BANK_AGE measures against; without one the age shows as the unknown
// dash. All three import setup.css themselves.

// src/renderer/components/inventoryGrid.js
export function inventoryGrid(inventory, now) // → markup: 4 by 7 grid in wiki order, overflow, lines, rune pouch
// As built in task 17: '' for an inventory that is none. A cell box is
//   <div class="inv-cell [inv-<status>] [inv-warn]" title="…">; an empty slot <div class="inv-cell inv-cell-empty">.
// Status classes: inv-owned, inv-partial, inv-other-dose, inv-substitute, inv-placeholder, inv-missing,
// inv-unresolved; the mark is <span class="inv-mark" role="img" aria-label="found|partly found|other dose|
// substitute|placeholder|not found|not matched">. inv-warn: the cell's reason has severity warn. The title is
// the reason sentence, and the name of what the cell shows when it has none (a cell that is not annotated).
// A cell shows the icon of `chosen`, else of its own item; the name as text when there is no picture; `raw`
// for a name that is no item (ref.kind 'text') and for a cell without ref and clsText. The inventory's label
// is not drawn by the grid: the panel writes it. The rune pouch row uses the same marks ("Rune pouch" or
// "Divine rune pouch" with found, "Rune pouch" with not found); with annotated false the runes show the
// wiki's amount alone and there is no pouch row.

// src/renderer/components/setupPanel.js
export function setupPanel(view, state)       // → markup for one SetupView; '' for a view that is none
// state: { now, expanded?: { [slot]: boolean }, inventoryTab?: int, onTask?: boolean }
//   This is the panel's own state shape. A hosting view derives it from its view state; it never
//   passes its view state through (the Bosses view keeps onTask as a map, see below).
export function stripOrder(variants)          // → the same summaries in the order of the strip (D36), a new list
//   A summary with `partial: true` carries the badge "part of a setup" (F1).
export function slotRow(slot, slotResult, state) // → markup of one slot row, bank mode; id 'setup-slot-<slot>'; '' without a slotResult
export function wikiPageUrl(title)            // → 'https://oldschool.runescape.wiki/w/<title>' | null   (task 17)
//   Spaces become underscores, every part of the path is percent-encoded and the slashes between the parts
//   stay ("Vorkath/Strategies" → …/w/Vorkath/Strategies). null for a title that is no text. Task 18 uses it
//   for the wiki button of a boss row.
export const SETUP_MODES                      // [['bank', 'From my bank'], ['recommended', 'Recommended (wiki)']], frozen   (task 18)
//   The two positions of the mode switch, [mode, label], in the order they are shown. The Settings card
//   offers the same two, and the Bosses view takes no other mode from a click.
// Actions and inputs the panel's markup names (the hosting view defines them):
//   data-action: 'setup-mode' (data-mode), 'setup-variant' (data-variant), 'setup-toggle' (data-slot),
//                'setup-unusable' (data-item), 'setup-inventory' (data-index), 'setup-on-task', 'open-external'
// After the user's rulings (section 11): the on-task switch is drawn only for view.taskSwitch === true. Below
// the block "Inventory" stands a block for view.extras, headed "Other inventories on this wiki page" when the
// result has an inventory of its own and "Inventories on this wiki page" when it has none: each entry in full
// under its label ("Wiki example: {from}", with " · {label}" where the two differ; the label alone for from
// null), with no tab, fold or button in the block. The panel shows no freshness chip (Q1).
// The Bosses view: every row has one button with data-action 'open-boss', reading "Setup" for hasSetup true
// and "Details" otherwise. A collapsed row shows stateReason, then every blocker and every unknown, each
// sentence once. The page of a boss shows the four groups "Blockers", "Not known", "Cautions", "Positives"
// always; an empty one holds <div class="boss-group-empty">None</div>.
// The Account view: the Slayer card shows slayer.bossName as the task when it is set, with the task the game
// gave and the location under it, joined by " · ".
// As built in task 17: the shape of the slots follows result.mode, the pressed mode button view.mode. A row
// expands only for expanded[slot] === true and the on-task switch is pressed only for state.onTask === true.
// The source line leaves out ", read {date}" when the page of the chosen variant has no checkedAt.

// src/renderer/datasetLabels.js   (task 17)
export function datasetLabel(name)            // → the label of a dataset ("Item names"); the name itself without one
```

```js
// src/renderer/views/bosses.js
export function filterRows(rows, filter) // → rows; filter: { state?: string, tier?: string, noKills?: boolean }
// As built in task 18: a new list of the same rows in the order given; [] for rows that are no list. A
// filter that is no object filters nothing. state is one of ready|caution|unknown|locked and tier one of
// LADDER_TIERS; '' and any other value are "All" (which is what the select then shows). noKills counts only
// as `true`, and keeps a row whose experience.kc is 0 and one whose kc is not known (§13.5).
export function panelState(state)        // → { now, expanded, inventoryTab, onTask: state.onTask?.[state.open] === true }
// As built: exactly these four fields; onTask is true only for an own entry `true` under the open boss's key.
export default {
  id: 'bosses', title: 'Bosses', reloadOn: ['data-status'],
  load(api, state),
  // → { list: BossListView|null, setup: SetupView|null, setupFailed: boolean }
  // As built in task 18: setup is asked for only while state.open names a row of the list that came back
  //   (a key that names none asks for nothing; the state keeps it). setupFailed (added) is true when
  //   api.setup.get threw: load then still resolves, with setup null, and logs
  //   'The setup of the boss "<key>" could not be loaded:' with the error. The boss stays open in the view
  //   state, so a load that rejected would reject again on every try and the list could not be reached until
  //   the app is closed. A list that cannot be loaded rejects the load, and nothing of the state is touched.
  render(data, state),
  // state: { now, accountId?: string|null, open?: bossKey, onTask?: { [bossKey]: true },
  //          expanded?, inventoryTab?, filter?: { state, tier, noKills } }
  //   accountId is the account the fields open, onTask, expanded and inventoryTab belong to. load() clears
  //   those four when the list comes back for another account. There is no remembered variant in the view
  //   state: the stored choice (manual.variantChoice) is what selects the variant.
  //   filter is kept as { state, tier, noKills } with '' for "All" (the input handlers write it so).
  // As built in task 18, in the detail: the panel is drawn only for a setup whose accountId is the list's
  //   AND whose activity.id is the open row's activityId (the answer for the boss that was open a moment
  //   ago is not shown under another name). A row without a setup shows "The wiki has no gear table for this
  //   boss." only while neither gear-tables nor equipment is among list.missing; while one of them is, the
  //   panel is drawn instead, which names the missing data. With setupFailed the place of the panel says
  //   that the setup could not be shown because of an error in GearScape.
  actions: { 'open-boss', 'close-boss', 'setup-mode', 'setup-variant', 'setup-toggle', 'setup-unusable',
             'setup-inventory', 'setup-on-task' },
  // As built: every handler does nothing for a dataset it cannot use (a boss that is not in the list on
  //   screen, a mode that is not in SETUP_MODES, a slot that is no worn slot, an item or index that is no
  //   whole number, no open boss). 'open-boss' shows the view through ctx.navigate('bosses') instead of
  //   ctx.reload(): navigate starts the view from its top, a reload keeps the scroll position of the list.
  inputs: { 'boss-state', 'boss-tier', 'boss-no-kills' },
  smoke(getContext),
};

// src/renderer/views/settings.js — gains the actions 'setup-mode-bank', 'setup-mode-recommended' and
// 'clear-unusable'; its load() result gains unusableCount: int|null (null without an active account).
// As built in task 18: load() also calls api.account.get(); unusableCount is the length of
// account.manual.unusable, and null as well for an account whose marks are no list.
```

---

## 6. Review Focus

The failure modes most likely to bite a user of this stage. Each is pinned to the task that must test it, by the name of the test.

| # | Failure | Task | Test that must exist |
| --- | --- | --- | --- |
| R1 | A Slayer helmet or Black mask is picked while the account is not on a matching task, including the 66 entries the wiki leaves unmarked; or the "I am on a Slayer task" switch of one account is still on for the next. | 11, 18 | `select: Zulrah off task skips the Slayer helmet (i) in row 1 and picks it on a Zulrah task`; invariant 7 in `invariants.test.js`, also on the synthetic table with a Black mask; `bosses view: an account switch clears the on-task switch and the open boss` |
| R2 | A two-handed weapon is picked together with a shield. | 11 | invariant 2; `select: a two-handed pick empties the shield slot` |
| R3 | An unresolved wiki name counts as found. | 4, 11 | `resolveName: a name that matches nothing is kind text with no ids`; `select: a text ref is never a candidate` |
| R4 | A broken copy is picked, or an uncharged copy is picked without a warning. | 4, 11 | `ownership: a broken Dharok's platebody is found as broken, read before aliasing`; `ownership: a locked and broken Void piece without an equipment row is found as broken`; `select: an uncharged pick carries VARIANT_UNCHARGED`; invariant 9, with the `edge` bank on K'ril Tsutsaroth |
| R5 | A wiki page changed shape: tables and bucket rows no longer line up. | 7, 8 | `parsePage: mismatched counts give bucketMismatch and bucket-only tables`; `gear-tables: a page that stops aligning keeps its last good pair and is marked stale` |
| R6 | The bank is unknown and the app shows empty slots, "not found" marks or a Grand Exchange price as if nothing was found. | 11, 12, 15, 17, 18 | `buildSetup: no bank section gives BANK_UNKNOWN, no slots, and Recommended still builds`; `buildSetup: no bank section — no inventory cell has a status, a reason or a price, in both modes`; `buildSetup: no bank section gives no variant reason`; `readiness: unknown bank gives gear null and no gear caution`; `inventoryGrid: an inventory that is not annotated shows no status mark`; `bosses view: bank unknown shows the switch to Recommended` |
| R7 | Equipment or item-index data is missing on a first offline start, and potions the account has look missing because their pages do not resolve. | 4, 12, 16, 18 | `index: built without item rows it is partial and resolves equipment names`; `inventory: with a partial index nothing is annotated and supplyGaps is empty`; `engines: without item-index no supply caution and no inventory status`; `engines: bosses() without gear-tables lists every boss with hasSetup false and names the missing datasets`; fresh smoke pass |
| R8 | A hostile string from wiki text reaches the page unescaped. | 6, 17, 18 | `plainText: tags in a footnote do not survive as tags`; `setupPanel: hostile note, label, item name and raw cell are escaped`; `bosses view: hostile boss name and requirement text are escaped` |
| R9 | A boss with no gear table breaks the list or the detail. | 15, 16, 18 | `catalogue: Bryophyta has activity null`; `engines: setup() for a boss without activity answers result null`; `bosses view: a row without a setup has no setup button` |
| R10 | An inventory that cannot be paired is attached to a gear table anyway. | 7 | `parsePage: Dagannoth Kings — four inventories whose labels match no table go to extras`; `parsePage: an unpaired inventory is never attached` |
| R11 | Ammunition does not fit the weapon, or a blowpipe is picked for a crossbow setup. | 10, 11 | `labelHint: Vorkath "Ranged (crossbow)"`; `golden: Vorkath mid bank picks Rune crossbow, Anti-dragon shield, Ruby bolts (e)`; invariant 3 |
| R12 | A Void, crystal, Dharok or Shayzien piece is picked without its full set, as a wiki pick or as a fill. | 9, 11 | `setStatus: void without a helm of the variant's class is incomplete`; `select: a piece of a set that is off is never a fill`; invariant 8, also on the synthetic table with the `edge` bank |
| R13 | The list says "ready" with gear while the detail shows a `FILL_STAT` weapon (list and detail disagree). | 11, 15 | `summariseVariants and buildSetup pick the same items`; `readiness: GEAR_GAP when the default variant's weapon is a fill` |
| R14 | An item in the wrong slot list (Dragon dart in an ammo list, Eye of Ayak in a shield list) is worn there. | 9, 11 | `activity: Inferno — the dart in the ammo list has slotOk false`; `golden: Doom of Mokhaiotl — wrong-slot items are never picked` |
| R15 | A sentence is composed outside the catalogue, shows an unfilled `{param}`, or is a catalogue sentence used for a case it is not true for. | 2, 11, 12 | `reasons: every code renders with every placeholder filled`; `reasons: a brace in a parameter value is not a fault`; invariants 5 and 6; `select: a fill is never an item of the slot's wiki list`; `select: a table condition without a note gives no SKIP_CONDITION`; `no source file contains "you do not own"` |
| R16 | A quest the account has under another spelling is reported as missing. | 2 | `findQuestState: "Desert Treasure II" matches "Desert Treasure II - The Fallen Empire"`; `evaluateReq: a quest the section does not list is unknown, not unmet` |
| R17 | A hiscores boss has no catalogue row, or its row throws while it is built, so it silently vanishes from the list. | 14, 16, 18, 19 | `boss-keys: every hiscores activity from "Abyssal Sire" on has exactly one row`; `engines: a boss whose row throws is left out and counted`; `engines: selfCheck reports a boss whose row throws and a setup whose build throws`; `bosses view: says how many bosses could not be shown`; the seeded smoke pass and the dry run fail when `errors` is above 0 |
| R18 | Selection for 71 bosses freezes the window, or is redone every 20 seconds while nothing changed. | 16, 19 | `engines: bosses() yields between bosses`; `engines: a second call with the same data rebuilds nothing`; `engines: a new account revision with the same data rebuilds nothing`; `engines: calls made at the same time share one build`; dry-run budgets |
| R19 | A stale wiki price or a missing price is shown as 0, or a set total is shown. | 12, 17 | `recommended: an item without a price has price null, never 0`; `setupPanel: Recommended shows no total` |
| R20 | The user's variant choice or "I can't use this" mark is lost or leaks to another account. | 1, 16, 18 | `accountStore: setManual keeps variantChoice per account`; `engines: chooseVariant merges into the stored map`; `bosses view: load never sends a remembered variant`; `bosses view: an account switch clears the on-task switch and the open boss` |
| R21 | A requirement is reported as missing from partial knowledge of what the account holds (only the bank at the last logout is known). | 2, 15 | `evaluateReq: an item that is not found is unknown unless bank, inventory and worn items are all known`; `readiness: an access item that is not found does not lock a boss while the inventory is unknown` |
| R22 | A sentence states an age the data does not have (a Quest Helper bank called "3 h old"). | 2, 11, 17 | `reasons: BANK_AGE refuses a file-dated source`; `buildSetup: a Quest Helper bank gives no BANK_AGE note`; `setupPanel: a file-dated bank shows the freshness chip instead of BANK_AGE` |
| R23 | A smoke run or the dry run talks to the wiki. | 19 | `smoke: a wiki image request is answered inside the app and any other outbound request is a problem`; the seeded pass reports zero outbound requests; `dry run: is offline unless --probe is given` |

---

## 7. Tasks

One preparation step (task 0, which changes nothing in the repository) and nineteen tasks, in an order where each needs only earlier ones. The rule "one sitting, at most about eight source files, no mix of data curation and logic" decided the cuts; that is why there are more than sixteen. Tasks 9 to 12 build closely on each other, and so do 13 to 15.

Every task from 1 on ends with the same three checks, not repeated below:

```
npm test            → every test file passes; the count only rises
npm run smoke       → SMOKE OK
git status --short  → clean after the commit
```

`npm run package` is run in tasks 16, 18 and 19, where the bundle changes shape.

In the test lists, **mid**, **early** and **late** are the three banks of §18.2 and **edge** is the small fourth bank of task 3 (all in `test/fixtures/setup/banks.json`), and a page name is the golden page of that title.

---

### Task 0 — Keep the saved data (preparation, no commit)

The saved data of section 2 lies in a session scratchpad under `Temp`. Seven later tasks depend on it and none may fetch it again, so it is copied once, before anything else.

**Steps**
1. Choose a folder outside the repository and outside every `Temp` folder, for example `E:\Koding\gearscape-saved-2a` (next to the repository, not inside it). This folder is `SAVED` from now on.
2. Copy exactly these paths from the scratchpad root of section 2 into it, keeping each relative path. Copy nothing else: the scratchpad also holds folders of other sessions' work that this plan does not need and that were not checked for account data.
   - `review-opus2-b41c/data/`: `recpages_0.json` to `recpages_3.json`, `items_0.json` to `items_3.json`, `mon_all.json`, `fixture-banks.json`, `rl_task_names.json`, `rl_Task.java`, `ade_SlayerBuilder.java`
   - `review-opus2-b41c/scripts/`: `lib.mjs`, `r2_parse.mjs`, `r2_model.mjs`, `r2_variant.mjs`, `r2_cells.mjs`, `r2_notes.mjs`, `an_inv.mjs`, `an_pair.mjs`, `r3_banks.mjs`
   - `critic-9c41/receq.json`, `critic-9c41/ade/SCHEMA.md`
   - `wiki-research-7f3a/bq/recequip_all.json`, `wiki-research-7f3a/bq/monster_vorkath.json`
   - `wiki-research-7f3a/dl/tools_equipment.json`, `tools_equipment_aliases.json`, `tools_monsters.json`
   - `wiki-research-7f3a/v2/mapping.json`, `wiki-research-7f3a/v2/latest.json`
   - `progress-research-7k2/boss.wiki`, `bossing_ladder.wiki`, `mmg1.json`, `mmg2.json`, `ca_0.json`, `ca_500.json`, `quest_bucket.json`
   - `plan-2a/data/itemsets_0.json`
   - `rl-research-7f3a/ChatCommandsPlugin.java`
3. Check the copy: every path above exists in `SAVED`, and the byte size of each file equals that of its source. The whole copy is about 20 MB.
4. Nothing under the user's home `.runelite` directory is read, and no request is made.

**Acceptance.** The check of step 3 passes. `git status --short` in the repository is still clean. The report states the absolute path of `SAVED`; every later task report repeats it.

**If a source path is already gone.** Stop and report which one. Do not fetch it again. The user decides whether that single file may be fetched.

**Commit.** None. Nothing in the repository changes.

---

### Task 1 — Stage 1 extensions (§17)

**Files**
- Modify: `src/shared/account.js`, `src/main/sync/exporter.js`, `src/main/sync/runeliteConfig.js`, `src/main/sync/accountStore.js`, `src/main/settings.js`, `src/shared/items/owned.js`, `src/main/engines.js` (`containerSources` only), `src/renderer/views/account.js`, `src/renderer/views/bank.js`
- Fixture: `test/fixtures/exporter-logged-in.json` (add the fields below, with invented values)
- Test: `test/shared/account.test.js`, `test/main/sync/exporter.test.js`, `test/main/sync/runeliteConfig.test.js`, `test/main/sync/accountStore.test.js`, `test/main/sync/hiscores.test.js`, `test/main/settings.test.js`, `test/shared/items/owned.test.js`, `test/main/engines.test.js`, `test/renderer/views/account.test.js`, `test/renderer/views/bank.test.js`, `test/renderer/views/samples.js`, `test/main/ipc.test.js` (the `SETTINGS` constant)

**Interfaces**
- Consumes: nothing new.
- Produces: contract 5.1 in full.

**Behaviour**
1. (§17.1) `parseSlayer` in the exporter adapter adds `bossName` (`currentTask.bossName` when it is a non-empty string and the task is active, else `null`), `master` (`currentTask.assignedMasterName`, same rule), `unlocks` (every own key of `slayer.unlocks` whose value is a number, mapped to `value !== 0`; `null` when `slayer.unlocks` is not an object) and `autoKill` (the four names of 5.1, each `true` when the exporter's value for it is a non-zero number, else `false`; `null` when `slayer.autoKill` is not an object). Read the exporter's own key names in `SAVED/critic-9c41/ade/SCHEMA.md` (section "slayer") and `ade_SlayerBuilder.java`; do not guess them. An exporter key without a counterpart is ignored.
2. (§17.1) `slayerState` in the RuneLite config reader returns the four new fields as `null`.
3. (§17.2) `parseCombatAchievements` copies a tier's `tasks` when the file has an array with at least one valid entry: `id` a whole number of 0 or more, `name` a non-empty string, `completed` a boolean. Other entries are dropped. A tier without such an array has no `tasks` key.
4. (§17.5) The exporter adapter builds a `storage` section from the containers `seedVault`, `lootingBag`, `seedBox`, `tackleBox`, `forestryKit`, `huntsmansKit`, each read with the existing `parseContainer` rule (`loaded` true, a capture time, an item array). Quantities of the same id are added across containers. `at` is the newest capture time among the containers that counted. No container counted → no section. `SECTION_SOURCES.storage` is `['exporter']`.
5. (§17.3) `emptyAccount` creates the three new manual fields. `cleanManual` accepts them with the limits of 5.1 and drops anything malformed without touching what is stored; a patch replaces a whole field, as it does today. `revive` fills the fields a stored file lacks. `absorb` unions `unusable` and lets the hash account's entries win in the two maps.
6. (§17.3) `DEFAULT_SETTINGS` gains `setupMode: 'bank'` (valid: `'bank'`, `'recommended'`) and `slayerAutoOpen: true` (valid: a boolean).
7. (§17.4) `ownedCounts(account)` as in 5.1.
8. (§17.5) `buildOwnedPool` reads the `storage` section as a fourth location, `'storage'`. `complete` is unchanged, and `poolComplete(account)` gives the same answer without an item index. `containerSources` in `src/main/engines.js` lists the storage section after the three containers when the account has one, so `BankView.sources` carries its source and capture time; storage takes no part in `complete`. The Bank view labels the location "Storage" and the source chip "Storage" (`CONTAINER_LABELS`), so the chip row shows where the storage items came from and how old they are. The notices are unchanged: they are about bank, inventory and worn gear only.
9. (§17.6, §13.6) `parseHiscores` already keeps every ranked activity by name; a test pins that `Collections Logged` is kept. The Account view shows, in the kill-count card and only when that activity is known, the line "Collections logged: N" and under it the sentence "The items in your collection log are not available from RuneLite files or the hiscores; only the total is shown."
10. The dataset changes of §17.6 are task 8.

**Tests to write first**
- `account: emptyAccount has the six manual fields` — expect `{ owned: [], unlocks: {}, quests: {}, unusable: [], variantChoice: {}, slayerVariant: {} }`.
- `account: storage is stored from the exporter only` — `sectionWins` with source `runelite` → `false`.
- `exporter: slayer carries bossName, master, unlocks and autoKill` — fixture extended with `currentTask.bossName: "Vorkath"`, `name: "Boss"`, `unlocks: { aviansies: 1, redDragons: 0 }`, and an `autoKill` map → `bossName 'Vorkath'`, `master 'Konar quo Maten'`, `unlocks { aviansies: true, redDragons: false }`, four booleans.
- `exporter: a file without slayer.unlocks or slayer.autoKill gives null for them`.
- `exporter: a finished task has no bossName and no master` — `hasTask: false` → both `null`.
- `exporter: copies the task list of a tier and drops malformed tasks` — Easy tier of the fixture → 2 tasks; a planted `{ id: 'x' }` is dropped; a tier without tasks has no `tasks` key.
- `exporter: storage merges the loaded containers` — `seedVault` loaded with `{ id: 5295, quantity: 10 }`, `seedBox` loaded with `{ id: 5295, quantity: 5 }`, `lootingBag` with `loaded: false` → `{ items: [{ id: 5295, qty: 15 }] }`, `at` = the newer of the two times.
- `exporter: no loaded storage container gives no storage section`.
- `runeliteConfig: slayer has the four new fields as null`.
- `accountStore: setManual stores unusable sorted and unique` — `[4151, 4151, 11865]` → `[4151, 11865]`.
- `accountStore: setManual keeps variantChoice per account` — two accounts, a choice in one is absent from the other.
- `accountStore: setManual drops malformed entries` — `unusable: ['x', -1]` → `[]`; `variantChoice: { a: 5 }` → `{}`; 501 entries → refused as a whole.
- `accountStore: an account file from stage 1 is revived with the new fields`.
- `accountStore: absorb unions unusable and keeps the hash account's variant choices`.
- `settings: defaults hold setupMode 'bank' and slayerAutoOpen true`; `settings: set({ setupMode: 'recommended' }) is stored`; `settings: set({ setupMode: 'wiki' }) changes nothing`.
- `owned: ownedCounts adds up bank, inventory, equipment and storage` — the same id in three sections → the sum.
- `owned: ownedCounts keeps coins, potions and other non-equipment`.
- `owned: ownedCounts counts a manual id as one only when no section holds it`.
- `owned: ownedCounts skips entries without a positive id and quantity` and `… is empty for an account without sections`.
- `owned: the pool lists a storage item with the location storage and stays complete`.
- `owned: poolComplete needs bank, inventory and worn items and ignores storage` — all three → `true`; bank only → `false`; bank and storage → `false`.
- `engines: the bank view names the storage section as a source` — an account with bank and storage sections → `sources` has both with their `source` and `at`; `complete` is as without storage.
- `hiscores: keeps Collections Logged when ranked` (build the row inline if the fixture's is unranked).
- `account view: shows the collection-log total with its sentence` and `… says nothing about the collection log when the activity is unknown`.
- `bank view: tags an item kept in storage`.
- `bank view: shows the freshness chip of the storage section, labelled "Storage"` and `… a storage section does not hide the "Bank unknown" notice` (sources with storage only).

**Acceptance.** The three checks. `grep -rn "slayerAutoOpen" src` finds only `src/main/settings.js`.

**Commit.** `feat: extend the account model for the Setup Advisor`

---

### Task 2 — Reason catalogue and requirement evaluator

**Files**
- Create: `src/shared/setup/reasons.js`, `src/shared/requirements/evaluate.js`, `src/shared/sources.js`
- Modify: `src/shared/format.js`, `src/renderer/components/freshnessChip.js` (imports `sourceLabel` from `src/shared/sources.js` and keeps exporting it)
- Test: `test/shared/setup/reasons.test.js`, `test/shared/requirements/evaluate.test.js`, `test/shared/sources.test.js`, `test/shared/format.test.js`

**Interfaces**
- Consumes: `SKILL_KEYS`, `xpForLevel` (`src/shared/skills.js`), `combatLevel` (`src/shared/combat.js`), `sectionValue`, `FILE_DATED_SOURCES` (`src/shared/account.js`), `formatGp`, `formatNumber`.
- Produces: contracts 5.2, 5.3, 5.4.
- Questions for the user this task touches: Q1 (`BANK_AGE`) and Q2 (item requirements). The task builds the defaults and its report repeats both questions.

**Behaviour — reasons (§9)**
1. The catalogue holds every code of §9.1 to §9.8, including those only later stages emit. Provenance and severity are the table columns. `FILL_DPS` is listed but `reason('FILL_DPS')` throws.
2. Sentences are copied from §9 word for word, including the typographic quotes “ ” in `SKIP_CONDITION`, `INV_UNRESOLVED` and `SLAYER_UNKNOWN_TASK`. Variants are chosen by the parameter named in 5.3 (`basis`, `why`, `strength`, `state`, `rule`, `kind`, `status`, `found`) and by the presence of optional parameters (`betterNotFound`, `price`, `pb`, `have`).
3. `reasonSentence` fills parameters as plain text, in one pass over the placeholders of the code's own sentence; a value that was inserted is never scanned again. It formats: lists with ", "; `BANK_AGE.at` as `formatDuration(now - at)` and `source` as `sourceLabel(source)`; `PAGE_STALE.at` with `formatDay`; `INV_MISSING.price` and `GP_GUIDE.gp` with `formatGp`; `EXPERIENCE.kc` with `formatNumber` and `pb` with `formatSeconds`. It never escapes and never returns markup: escaping is the `html` tag's job.
4. `checkReason` reports: unknown code, missing required parameter, unlisted parameter, provenance or severity that differs from the catalogue, a placeholder of the code's sentence that has no value, a sentence that contains "you do not own" or "you don't own". It does not look for braces in the finished sentence: wiki text may hold one (three saved gear cells carry a stray brace; task 6 drops those, but a footnote or a remark can hold another), and such a brace is text, not an unfilled parameter.
4a. (D25, Q1) `reason('BANK_AGE', { source, at })` throws a `RangeError` when `source` is one of `FILE_DATED_SOURCES` (`src/shared/account.js`). The sentence "… {age} old" is true only for a source that dates its data by capture. If the user answers Q1 with a yes, this rule is replaced by a second sentence variant chosen by `FILE_DATED_SOURCES`, and the tests of this point change with it. Two other places follow the answer, both marked D25: the `BANK_AGE` note of task 11 (then emitted for every source) and the freshness chip of task 17 (then dropped from the panel).
5. `formatDuration`: under 60 s `<1 min`; under 60 min `N min`; under 24 h `N h`; else `N d`; floors. A negative age is `<1 min`.

**Behaviour — requirements (base §9.1, D10, D16)**
6. Leaf rules. `unknown` whenever the needed section is missing.
   - `skill`: the level from the `skills` section. Level known and high enough → `met`; known and lower → `unmet`; the skill or the section absent → `unknown`.
   - `combat`: `combatLevel` of the seven skills; `null` → `unknown`.
   - `quest`: `findQuestState`. `completed` is met by `FINISHED`; `started` by `IN_PROGRESS` or `FINISHED`. A state found and lower → `unmet`. No state found → `unknown`.
   - `diary`: `findDiary`, then the tier's boolean. Area not found → `unknown`.
   - `kc`: `ctx.kcOf(boss)`; `null` → `unknown`.
   - `item` (D24): any id of `anyOf` with a quantity above 0 in `ctx.counts` → `met`, whichever container it was seen in. None found: `unmet` when `ctx.complete` (bank, inventory and worn items are all known), else `unknown`. A requirement whose `anyOf` is empty → `unknown`. Finding is positive knowledge and needs no complete pool; not finding says something only when every container was looked at.
   - `gp` (D24): coins (995) plus 1,000 per platinum token (13204) from `ctx.counts`. Enough → `met`. Not enough: `unmet` when `ctx.complete`, else `unknown`.
   - `unlock`: `account.manual.unlocks[id]`: `true` → `met`, `false` → `unmet`, absent → `unknown`.
   - `slayerTask`: `ctx.onTaskFor(monsters)`: `true` → `met`, `false` → `unmet`, `'unknown'` → `unknown`.
   - `manual`: `account.manual.unlocks['manual:' + text]` by the `unlock` rule.
   - `ca`, `qp`: always `unknown` in this stage.
7. `all`: `unmet` if any part is; else `unknown` if any part is; else `met`. An empty `all` is `met`. `any`: `met` if any part is; else `unknown` if any part is; else `unmet`.
8. `findQuestState(account, name)` looks in the `quests` section first and in `account.manual.quests` second. Names are compared after lower-casing, collapsing spaces and dropping a leading "the ". If no name is equal, exactly one account quest whose normalised name starts with the wanted name followed by " - " also matches. Otherwise `null`.
9. `findDiary(account, area)` compares after lower-casing and dropping a trailing " diary"; "&" and "and" are equal.

**Tests to write first — reasons**
- `reasons: the catalogue has exactly the codes of §9` — pin the sorted list of codes (count them from §9; the test holds the list).
- `reasons: every code has a provenance and a severity from the allowed sets`.
- `reasons: every code renders with every placeholder filled` — an `it.each` with one row per sentence variant of §9, each row `[code, params, expected sentence]`, expected strings typed from §9; for each row `checkReason` returns `[]`. It must include at least:
  - `WIKI_TOP`, `{}` → `The wiki's first choice for this slot.`
  - `WIKI_RANK`, `{ row: 3, of: 5, tier: 2, betterNotFound: ['Torva full helm', 'Neitiznot faceguard'] }` → `Wiki choice 3 of 5 for this slot. Not found in your synced bank: Torva full helm, Neitiznot faceguard. It is preference 2 within that row.`
  - `WIKI_RANK`, `{ row: 2, of: 5, tier: 1 }` → `Wiki choice 2 of 5 for this slot.`
  - `KEEP_EMPTY`, `{ why: 'twoHanded', weapon: 'Toxic blowpipe' }` → `Empty: Toxic blowpipe is two-handed.`
  - `SKIP_NOT_ON_TASK` in its three states.
  - `BANK_AGE`, `{ source: 'exporter', at: NOW - 3 h }` with `now: NOW` → `Bank data: Account Data Exporter, 3 h old.` (No row pins the sentence for `questhelper`: see the next two tests.)
  - `INV_MISSING`, `{ item: 'Shark', price: 1250000 }` → `Shark was not found in your synced bank. Grand Exchange price: about 1.25M.` and without a price the first sentence alone.
  - `EXPERIENCE`, `{ kc: 212, pb: 139.2 }` → `Kill count 212. Best time 2:19.2.`
  - `MISSING_REQUIRED` in both strengths, `REQ_MISSING` with and without `have`, `KIT_ITEM` for both values of `found`.
- `reasons: reason() rejects an unknown code, a missing parameter, an empty list and an unlisted parameter`.
- `reasons: reason('FILL_DPS') throws`.
- `reasons: BANK_AGE refuses a file-dated source` — `reason('BANK_AGE', { source: 'questhelper', at })` and `{ source: 'runelite', at }` throw a `RangeError`; `exporter` does not. The test iterates over `FILE_DATED_SOURCES`.
- `reasons: MISSING_REQUIRED blocks only when required`.
- `reasons: a parameter is inserted as plain text` — `NOTE_WIKI` with the `HOSTILE` string of `samples.js` → the sentence contains the string unchanged.
- `reasons: a brace in a parameter value is not a fault` — `NOTE_WIKI { text: 'or: }' }`, `SKIP_CONDITION { item: 'Echo boots', text: '{' }` and `NOTE_WIKI { text: 'see {item}' }` → the sentences hold the text unchanged and `checkReason` returns `[]`.
- `reasons: checkReason accepts what reason() builds and reports a tampered reason` — among the tampered ones: a required parameter deleted after `reason()` built it → the problem names the placeholder.
- `reasons: no sentence says "you do not own"` — over every row of the table above.
- `format: formatDuration`, `formatSeconds` (`75 → '1:15'`, `139.2 → '2:19.2'`, `3725 → '62:05'`), `formatDay` (`Date.UTC(2026, 9, 13) → '2026-10-13'`), each with a dash for `null`.
- `sources: sourceLabel` — the four known sources, an unknown string, a non-string.

**Tests to write first — requirements**
- `evaluateReq: skill met, unmet with have, unknown without the section, unknown for a skill the section lacks`.
- `evaluateReq: combat is unknown while one of the seven skills is`.
- `evaluateReq: a finished quest meets completed; a quest in progress meets started only`.
- `evaluateReq: a quest the section does not list is unknown, not unmet`.
- `findQuestState: "Desert Treasure II" matches "Desert Treasure II - The Fallen Empire"`; `… "Ides of milk" matches "The Ides of Milk"`; `… two candidates with the same prefix give null`; `… falls back to manual.quests`.
- `evaluateReq: diary by area and tier; "Kourend and Kebos" matches "Kourend & Kebos"`.
- `evaluateReq: an item that is held is met, whatever else is known` — bank only, the id in the bank → `met`; no bank, the id in the inventory → `met`.
- `evaluateReq: an item that is not found is unknown unless bank, inventory and worn items are all known` — bank only (`complete: false`) → `unknown`; all three known (`complete: true`) → `unmet`; no container at all → `unknown`; an empty `anyOf` → `unknown`.
- `evaluateReq: gp follows the same rule` — enough coins → `met`; short with `complete: true` → `unmet`; short with `complete: false` → `unknown`; a platinum token counts 1,000.
- `evaluateReq: kc and slayerTask use the callbacks; null and 'unknown' are unknown`.
- `evaluateReq: manual is unknown until the user ticked it`.
- `evaluateReq: ca and qp are unknown`.
- `evaluateReq: all and any combine by the three-valued rules`, including the empty `all`.
- `evaluateReq: missing lists the unmet and unknown leaves in order`.
- `evaluateReq: xpGap is the xp to the wanted level when xp is known` — level 70 wanted, xp of level 65 held → `xpForLevel(70) - xp`.
- `describeReq` — one case per line of the comment in 5.4.

**Acceptance.** The three checks.

**Commit.** `feat: add the reason catalogue and the requirement evaluator`

---

### Task 3 — Fixtures cut from the saved wiki data

**Files**
- Create: `scripts/data/saved.mjs`, `scripts/fixtures/cut-setup-fixtures.mjs`, `scripts/fixtures/setup-extra-names.json`, everything under `test/fixtures/setup/`, `test/shared/setup/data.js`
- Test: `test/shared/setup/fixtures.test.js`

**Interfaces**
- Consumes: the saved data of section 2, from the stable copy of task 0.
- Produces:

```js
// scripts/data/saved.mjs
export function savedRoot(argv)   // → the value after --saved; throws with a usage line when absent and when the
                                  //   path contains ".runelite". Prints one warning line when a folder of the path
                                  //   is named Temp or tmp: the stable copy of task 0 is meant, not the scratchpad.
export function loadSaved(root)
// → { pages: Map<title, { title, timestamp, content }>,          155 pages
//     bucketRows: [{ page_name, page_name_sub, json }],          477, from critic-9c41/receq.json
//     itemRows, monsterRows, equipment, aliases, mapping, latest, dpsMonsters,
//     bossWikitext, ladderWikitext, moneyMaking, combatAchievements, quests: [string],
//     banks, itemSetPage: { title, revid, timestamp, content },    (timestamp added in task 5: the revision
//                                                                    time is the generatedAt of item-sets.json)
//     chatCommandsSource: string,   the text of rl-research-7f3a/ChatCommandsPlugin.java   (added in task 14)
//     rlTaskNames: [string] }       the 152 names of review-opus2-b41c/data/rl_task_names.json (added in task 14)
// Throws an Error naming the path when a file is missing.
// Everything is as saved: itemRows, monsterRows, moneyMaking and combatAchievements are raw bucket rows
// (several saved answers joined), equipment and mapping the arrays of the two files, aliases { [id]: baseId },
// latest the API answer { data: { [id]: { high, highTime, low, lowTime } } }, dpsMonsters the rows of the
// calculator's monsters.json, banks the three saved banks { early, mid, late: { describe, items } }
// (the bank `edge` is added by the cutter and exists only in the fixtures).

// scripts/fixtures/cut-setup-fixtures.mjs   (runs only when started as a script; importing it cuts nothing)
export const pageSlug          // (title) → the file name of a golden page without ".json"
export function reduceCell(cellHtml)   // → the reduced cell of weapon-lists.json (rule 4)

// test/shared/setup/data.js   (later tasks add builders to this file; names listed in each task)
// What comes straight from a fixture file is deep-frozen and is the same object on every call: a test
// (or a function under test) that tries to change it throws a TypeError. accountWith builds a new,
// unfrozen account on every call.
export const GOLDEN            // the 12 page titles of §18.1
export function rawPage(title) // → { title, revid, timestamp, content }; throws for a title that is not in GOLDEN
export function rawBucketRows(title)   // → raw rows; all 53 without an argument; throws for a title that is not in GOLDEN
export function weaponLists()  // → [{ page_name, style: string|null, tabLabel: string|null, weapon: [cell], '2h': [cell] }]
                               //   in bucket order (tabLabel since task 7).
                               //   style is the bucket row's own (8 hold a wiki link such as "[[Melee]] gear"), null for
                               //   the 20 tables whose row has none or an empty one. A list the row lacks is [].
                               //   tabLabel is the ParsedVariant.tabLabel that parsePage gives the table on its saved
                               //   page: plain text, null for the 85 tables that stand outside a tab.
export function pageEntry(title)    // → the gear-tables page entry of a golden page (5.11), frozen: the raw page with its
                                    //   normalised bucket tables, aligned true, stale false, checkedAt FIXTURE_NOW (task 7)
export function parsedPage(title)   // → parsePage(pageEntry(title)), frozen and the same object on every call (task 7)
                               //   In 8 cells two item tokens stand side by side with nothing between them
                               //   ("…link=Occult necklace]][[File:Tormented bracelet.png|link=…]]", Yama "Void flares"):
                               //   they are two items; a [[File: link is never the link text of the token before it.
export function rawItemRows(), equipment(), aliases(), rawMapping(), rawLatest(), rawMonsterRows()
export function bossWikitext(), ladderWikitext(), rawMoneyMaking(), rawCombatAchievements(), questNames()
// rawMapping() is the API's array, rawLatest() the API's { data: { … } }. The two wikitexts are returned with LF line ends.
export function bank(name)     // → [{ id, qty }] for 'early' | 'mid' | 'late' | 'edge'; throws for another name
export function accountWith({ bank, inventory, equipment, skills, quests, slayer, ca, activities, manual }, { bankSource } = {})
// → an Account named 'Test Main' (id 'rsn:test main', mode 'main') with the given section values (a missing
//   key, undefined or null = a missing section). bank, inventory, equipment (and storage) are given as item
//   lists [{ id, qty }] and stored as { items }; every other section as its value. Every section is dated
//   FIXTURE_NOW - 3 h with source 'exporter', except a section the account model does not let the exporter
//   write, which gets its own source: activities 'hiscores' (rlKillcount and rlPersonalBest 'runelite').
//   bankSource: 'questhelper' gives the bank that source; a source the model does not allow throws.
//   Any section name of SECTION_SOURCES is accepted (diaries, storage, … too); any other key throws a TypeError.
//   manual is merged into the empty manual entries. The account is built through applyPartial, so it is one
//   the app could have stored (revision 1, updatedAt = the section time).
//   A test that needs a complete owned pool passes inventory: [] and equipment: [] next to the bank.
export const FIXTURE_NOW       // Date.UTC(2026, 9, 13, 12, 0, 0)
```

**Behaviour**
1. `saved.mjs` is the only file that knows the paths of section 2. It reads; it never writes.
2. Golden pages: the 12 titles of §18.1. Each is written whole to `test/fixtures/setup/pages/<slug>.json` as `{ title, revid: null, timestamp, content }`, where slug is the title in lower case with every run of characters outside `a-z0-9` turned into `-`.
3. `bucket-rows.json`: the raw bucket rows of the 12 pages, in bucket order, one row per line.
4. `weapon-lists.json`: one entry per bucket row that has a `weapon` or `2h` list (435), `{ page_name, style, weapon, "2h" }`. `style` is the row's own, `null` when the row has none or an empty one (20 entries); a list the row lacks is `[]`. Each cell is reduced: every item token is kept as `[[File:<F>|link=<L>]]`, the text between tokens is kept, strip markers and all tags except `<br>` (in any of its four spellings) are removed. The plain link right after a token is dropped only when its target is the token's own (`_` as a space, trimmed); any other plain link stays, also right after a token (`…link=Dragon mace]][[Mace]]s`, 5 cells). Picture-only tokens stand side by side on the wiki, so 8 reduced cells hold two tokens with nothing between them; one is on a golden page (Yama, "Void flares"). The reduction must not change which names a cell holds or how they are separated; task 6 adds the test that proves it. (Checked in task 3 on all 1,665 weapon and `2h` cells with a tokenizer that takes a plain link as part of a token only when it repeats the token's target: no cell differs. The reference tokenizer of `r2_parse.mjs` differs on exactly the 8 side-by-side cells, because it takes any `[[…]]` after a token as that token's link text, a `[[File:` link included; the parser of task 6 must not.) Task 7, which brings the page parser, adds each table's `tabLabel` to its entry, between `style` and `weapon`: the label hint of task 10 reads the tab label as well as the style, and 8 of the 20 tables it fires on are found through the tab label alone. The cutter reads the label by running `parsePage` over all 155 saved pages (the entries of `pageEntries()` in `check-parsers.mjs`) and fails when a saved bucket row holds no table or a saved page does not line up with its rows.
5. Names to keep. Collected in lower case with `_` as a space and a `#anchor` cut off:
   a. every `link=` target and every plain `[[Target|` link in the bucket cells of the 12 pages;
   b. every `link=` target of `weapon-lists.json`;
   c. in the wikitext of the 12 pages, every parameter value of `{{Inventory}}`, `{{Equipment}}`, `{{Rune pouch}}` and `{{Loadout}}`, cut at the first `;` or `\`, and every positional value of a `{{MinPrice}}` inside them;
   d. the names in `scripts/fixtures/setup-extra-names.json` (`{ "names": [...], "ids": [...] }`). Task 3 fills it with: Abyssal whip, Shark, Coins, Knife, Prayer potion, Super restore, Sanfew serum, Manta ray, Tuna potato, Anglerfish, Dark crab, Bluefin, Ring of suffering (ri), Ranging cape(t), Dragon dagger(p++), Trouver parchment, Dharok's armour set, Rune pouch, Divine rune pouch, and the names of rule 10a. Later tasks append and re-run the cutter. A name is an `infobox_item` item name or page name, not an `equipment.json` name; the cutter fails on one that no saved item row carries.
6. `item-rows.json`: every raw `infobox_item` row whose `item_name` or `page_name` is a kept name, every row that holds a bank id or an id of the extra list, and every other row of the `page_name` of any of those: pages are whole, also the page of a bank id (the item index reads a page as a whole: `family`, `displayId`, doses). Raw shape, one row per line, in the order of the bucket. The cutter fails on a name or id of the extra list that no saved item row carries (a typing mistake would otherwise add nothing, silently).
7. `equipment.json`: every `equipment.json` row whose id is in a kept item row or a bank, and every row that shares its `name` with one of those (so all versions of an item are present). `aliases.json`: every alias whose key or target is a kept equipment id; a target that has a row is added to `equipment.json`, with the rows that share its name (none had to be added on the saved data). 839 of the 846 alias keys have a row of their own in the full file (recolours, trimmed pieces); such a row is not kept for the alias alone, so in the slice an alias key can lack the row it has in the app. A test that needs such a row adds its name to the extra list.
8. `mapping.json` and `latest.json`: the rows of the ids of the kept item rows, the banks, the extra list and the kept equipment rows, in the API's shape (`latest.json` is `{ "data": { … } }`). Alias keys that are in none of those have no price row.
9. `monster-rows.json`: the raw `infobox_monster` rows of the pages in a constant `MONSTER_PAGES` of the cutter: Vorkath, Zulrah, K'ril Tsutsaroth, Dagannoth Prime, Dagannoth Rex, Dagannoth Supreme, TzKal-Zuk, TzTok-Jad, Doom of Mokhaiotl, Sol Heredit, Yama, Great Olm, Bryophyta, Obor, Dusk, Dawn, Kraken, Cave kraken, Abyssal Sire, Abyssal demon, Blue dragon, Gargoyle. The saved bucket has no `attribute` field, so the cutter adds `attribute` to each row from `tools_monsters.json` by name and version (the part of `page_name_sub` after `#`), else from the first calculator monster of that name, and the README says so. The field is `[]` where the calculator lists the monster without attributes (Zulrah, the Dagannoth Kings, …), and it is absent on the 20 of the 74 rows whose monster the calculator does not have (Whirlpool, "Doom of Mokhaiotl (Shielded)" and "(Burrowed)", "Great Olm (Left claw)" and "(Right claw)").
10. `boss.wiki.txt` and `ladder.wiki.txt`: whole. `money-making.json`: rows reduced to `{ page_name, value }`, all 642. `combat-achievements.json`: all 655 rows reduced to `{ name, tier, monster, id }`. `quests.json`: the 232 quest names. `banks.json`: the three banks as saved, and the fourth bank `edge` of rule 10a.
10a. (D35) The bank `edge` exists so that the invariants about task headgear, sets and broken items are tested on something. It is a constant `EDGE_BANK` of the cutter, written as `equipment.json` name and version (or as an id where the item has no equipment row); the cutter turns each line into an id through the saved `equipment.json` and fails on a line that does not resolve to exactly one id. A row that `equipment_aliases.json` sends to another row of the same name and version does not count: "Black mask (i)", version "(10)", has three rows (11774, and 25266 and 26771, which the alias file both sends to 11774); 15 name-and-version pairs of the saved file have more than one row. A line written as an id must have no equipment row and must carry the stated item name in the saved item rows. The ids in brackets were read from the saved data on 2026-10-13 and are what the cutter must arrive at:
    - Black mask (i), version "(10)" [11774] — task headgear that is not a Slayer helmet;
    - Dharok's helm, version "Undamaged" [4716] and Dharok's platebody, version "0" [4896] — an incomplete Dharok set with one broken piece;
    - Shayzien helm (5) [13379], Shayzien body (5) [13381], Shayzien greaves (5) [13380] — three of the five pieces;
    - Karil's leathertop, version "0" [4944] — a broken copy of an item the K'ril Tsutsaroth tables list;
    - by id 33480, "Elite void top (l) (broken)" — a broken copy that has no equipment row and no alias (D26);
    - Abyssal whip [4151], Rune kiteshield [1201], Shark 50 [385], Prayer potion(4) 5 [2434], Coins 100,000 [995].
    Every quantity not given is 1. The names go into `setup-extra-names.json` and the id 33480 into its `ids`, so the slices hold their rows. Task 3 also lists Elite void top, Shayzien gloves (5) and Shayzien boots (5) there: the two pieces the bank lacks must be known for the set to be called incomplete (task 9).
11. `README.md`: what each file is, the fetch dates (page timestamps; buckets 2026-10-12 and 2026-10-13), "Content from the OSRS Wiki, CC BY-NC-SA 3.0", the command that re-cuts, and the note of rule 9. The cutter writes it, with the row counts of the cut, so a re-cut keeps it true; it is not edited by hand.
12. The cutter is deterministic: rows in a stable order (that of the saved data), running it twice changes no byte. It prints one line of counts per file and the total size, in units of 1000 bytes as the size test counts. `--out <dir>` writes to another folder than `test/fixtures/setup`.
13. No fixture names a real player. The account builder uses "Test Main".
14. `test/shared/setup/data.js` stays importable under plain Node, because the smoke-profile script of task 19 uses it: it reads fixtures and curated tables with `readFileSync`, imports no JSON file and nothing from vitest, and builds every value lazily and once.

**Tests to write first**
- `fixtures: the 12 golden pages are present with content` — titles equal `GOLDEN`.
- `fixtures: template counts on the raw wikitext are the ones measured on 2026-10-13` — regex counts on the unmodified text, as `[Recommended equipment, Inventory, Equipment, Rune pouch, Loadout]`:

  | Page | Counts |
  | --- | --- |
  | Fortis Colosseum/Strategies | 6, 6, 6, 6, 0 |
  | Dagannoth Kings/Strategies | 3, 4, 4, 0, 0 |
  | Inferno/Strategies | 3, 4, 4, 4, 0 |
  | Chambers of Xeric/Strategies | 15, 5, 5, 0, 0 |
  | Doom of Mokhaiotl/Strategies | 3, 2, 2, 2, 0 |
  | Zulrah/Strategies | 4, 0, 0, 0, 5 |
  | Vorkath/Strategies | 2, 3, 3, 3, 0 |
  | Slayer task/Trolls | 5, 2, 0, 2, 0 |
  | One-defence pure | 3, 0, 0, 0, 0 |
  | Free-to-play Melee training | 1, 0, 0, 0, 0 |
  | K'ril Tsutsaroth/Strategies | 5, 5, 0, 5, 0 |
  | Yama/Strategies | 3, 13, 12, 12, 0 |

  The regexes are `/\{\{\s*Recommended[ _]equipment/gi`, `/\{\{\s*Inventory\s*\|/gi`, `/\{\{\s*Equipment\s*\|/gi`, `/\{\{\s*Rune[ _]pouch/gi`, `/\{\{\s*Loadout/gi`.
- `fixtures: bucket rows per page` — 6, 3, 3, 15, 3, 4, 2, 5, 3, 1, 5, 3 in the order above; 53 in all; every `json` parses and has a `Recommended Equipment` object.
- `fixtures: weapon lists cover 435 tables`.
- `fixtures: the anchor items are present` — ids 4151 "Abyssal whip", 385 "Shark", 2434 "Prayer potion(4)" in `item-rows.json`.
- `fixtures: every bank item has an item row or an equipment row`.
- `fixtures: the three banks have the sizes of the saved file` — 49, 77 and 86 items for early, mid and late (counted in the saved file on 2026-10-13).
- `fixtures: the edge bank holds the thirteen ids of rule 10a` — pin the ids; the bank holds no Slayer helmet, no fourth Shayzien piece and no undamaged Dharok's platebody.
- The test `fixtures: every bank item has an item row or an equipment row` covers `edge` too; a further assertion pins that id 33480 has an item row, no equipment row and no alias.
- `fixtures: the folder stays under 3 MB` (D18; 3,000,000 bytes. Measured after this task: 2,267,675 bytes in 27 files).
- `data.js: accountWith leaves out the sections it was not given` and `… gives the bank the source it was asked for`.

**Acceptance.** `node scripts/fixtures/cut-setup-fixtures.mjs --saved "<SAVED>"` prints its counts and exits 0; a second run leaves `git status` unchanged. The three checks.

**Commit.** `test: add golden pages, banks and dataset slices as fixtures`

---

### Task 4 — Wiki item index, name resolution and ownership

**Files**
- Create: `src/shared/items/wikiIndex.js`, `src/shared/items/ownership.js`
- Modify: `test/shared/setup/data.js` (adds `itemRows()`, `index()`, `ownershipOf(account)`, and with them `mapping()` — the price mapping as the dataset holds it, `{ [id]: { id, name, icon, members, limit, highalch } }` — and `itemSets()` — `resolveItemSets` over the one set the slices hold, Dharok's armour set with its four pieces, until a later task reads `item-sets.json`)
- Test: `test/shared/items/wikiIndex.test.js`, `test/shared/items/ownership.test.js`

**Interfaces**
- Consumes: `ownedCounts` (task 1); fixtures (task 3).
- Produces: contract 5.5.

**Behaviour**
1. (§6.1) `normaliseItemRows`: `item_id` values that are not all digits are dropped and counted in `nonNumeric`; a row left without an id is dropped and counted in `noId`; all ids of a row are kept. `anchor` is `version_anchor` or `null`; `isDefault` is `default_version === true`; `tradeable` is the boolean or `null`; `name` is `item_name` or `null`. On the saved bucket: 1,152 values are not numeric and 1,237 rows are left without an id (the 89 of §6.1 have no `item_id` at all, 1,148 more hold only values such as `N/A`), so 15,663 rows with 16,043 distinct ids remain.
2. (§6.1) An id claimed by more than one row goes to the row with `isDefault`, else to the first by `sub`, else to the one with the lowest first id; each such id counts once in `collisions` (13 on the saved bucket). The same order (default version, `sub`, lowest id) is the order of a page's rows: 12 pages have several default rows and 71 `sub` values stand on several rows (an imbued item has one row per place it was imbued at).
3. (§6.1) `idsOfName` and `idsOfPage` are one-to-many on purpose and compare in lower case. Of the rows that carry one item name, those of the page of that name come first, else those of the shortest page name: 697 names stand on several pages, and the copy an item has in a quest or minigame adds a bracket to the page name ("Prayer potion (Last Man Standing)", "Coins (Shilo Village)"). The first id is what a name is shown by. A dose row is one whose `anchor` matches `^\d+ dose$`; `dose(id)` is that number.
4. (§6.2 step 4) `family(id)`: every id of the id's page, plus every id that the alias map sends to one of those, directly or through a chain of at most 8 hops.
5. (§3.3 failure) Without `itemRows` the index is `partial`: names come from `equipment.json` (every version of a name) and from the mapping; a "page" is then a name. A partial index is good enough to resolve gear names that are equipment names. It is not good enough for inventories: an item page such as "Prayer potion", "Super restore" or "Anti-venom+" resolves to no id, because the mapping only has the dosed names. Every consumer that works with item pages therefore checks `index.partial` first: inventories are not annotated and `supplyGaps` is empty (D23, tasks 12, 15 and 16).
6. (§6.3) `equipmentRow(id)` never follows an alias. `equipmentFor(id)` does, and for an id that has neither an own row nor an alias it answers with the row of `pageBaseId(id)` (D26): another id of the same item page that leads to an equipment row (an own row, or an alias whose chain ends at a row), a usable one before any other, the default version before the rest. An id whose alias points at an id without a row is no base: the three ids of the page "Centurion cuirass" are such a page and stay without a row. The page's default id is not enough as a rule: the default of the page "Graceful hood" is the inventory id 11850, which is itself the id without a row. Variant class is read with `versionClass(id)`: from the id's own row when it has one, else from its item-index anchor. `hasRowOrAlias(id)` says which of the two cases an id is. `imageOf(id)` falls back to the picture of `equipmentFor(id)`, so 11850 is shown with the picture of the hood.
6a. (finding 17) `equipmentIdsOfName(name)` and `aliasesOf(id)` exist because the curated tables are written with `equipment.json` names: condition rows, sets and the powered-staff order are resolved through them, never through `idsOfName`, which looks at wiki item names.
7. (§6.4) `resolveGroups`: `members` → every equipment id whose name equals a member, whatever its version; `rule` → every row whose name ends with `nameEndsWith` and whose version is in `versions`; `bySlot` → the list for the table slot, and for a slot the group has no list for, no ids; where no slot is asked (`null`, an inventory cell, and `'special'`) the name stands for every list. Each of a group's `names` is a key, in lower case, with its `#anchor` when it has one; the first spelling is the group's `name`, and of two groups with the same spelling the first keeps it (the validator of task 5 reports that). A member that matches no row, and a rule that matches none, are `problems`.
8. (§6.2) `resolveName`:
   1. Normalise: `_` to space, trim, collapse spaces. Split off `#anchor`.
   2. Look the name with its anchor up in the groups, then without. A hit returns `kind: 'group'` with `ids(tableSlot)`; `displayId` is the first id.
   3. Otherwise `idsOfName`; if empty, `idsOfPage`. With an anchor and a page match, keep only rows whose `anchor` equals it (case-insensitive), if any do. These are `exactIds`.
   4. `itemIds` is the union of `family(id)` over `exactIds`.
   5. Any id → `kind: 'item'`, `displayId` the display id of the first matched row's page (the page of `exactIds[0]`). None → `kind: 'text'`, `itemIds: []`, `displayId: null`.
   6. `slotOk`: `true` for `tableSlot` `null` and `'special'`; otherwise `true` when at least one of `itemIds` has an `equipmentFor` row whose slot is the table slot (`'twoHanded'` counts as `'weapon'`). A `text` ref has no ids, so it has `slotOk: false` in every gear slot.
   Wiki names are never compared with `equipment.json` names. `wikiName` of the ref is the name as given after step 1, with its anchor.
   Measured on the saved gear tables without a group table, over every `link=` target of the cells (19,372: the 19,366 mentions of §6.2 and six links to the skill Defence): 18,333 resolve to an item in the right slot (the figure of §6.2), 41 to an item in the wrong slot (the 33 of §6.2, and Trouver parchment 7 and Vorkath's head 1, which are items but no equipment), 998 stay text (the group names, the other names of §6.5 and the six Defence links).
9. (D11) `resolveItemSets` resolves the set name with `idsOfName` and each piece to `displayId` of its page, else to the first id of `idsOfName` (the Combat potion set and the Super potion set list a dose, which is an item name and no page); a set or piece that does not resolve leaves the set out. `expandItemSets` adds, for every held set item, its quantity to each piece and records `viaSet` for a piece that is not also held on its own.
10. (§6.3) `variantClass(row)`: version `Broken` or `0` → `broken`; `Uncharged`, `Empty`, `Inactive`, `Unlit` → `uncharged`; `25`, `50`, `75`, `100` → `degraded`; anything else, `Locked` and `''` included, and a missing row → `usable`.
10a. (D26) `index.versionClass(id)` is what selection uses. With an own equipment row it is `variantClass` of that row. Without one it reads the anchor of the id's item-index row, as whole words in any case: "broken", "mangled" or "damaged" → `broken`; "inactive", "uncharged", "empty" or "unlit" → `uncharged`; else `usable`. ("Damaged" was added in task 4 for the three damaged Torva pieces 26376, 26378 and 26380, which cannot be worn before they are repaired and have no equipment row; whole words for the second list, for "Locked + Uncharged" of Dizana's quiver 28949. "Unbroken" and "Undamaged" are no match.) On the saved data 248 ids on equipment pages have neither a row nor an alias: 174 come out usable, 32 uncharged and 42 broken. Two kinds matter: the "(l) (broken)" and "(l) (mangled)" versions (Void pieces 33464 to 33494, Fighter torso 33520 and 33522, Infernal cape 33500 and 33502), which must be broken; and the ids a bank really holds for items whose only equipment row is the worn id (Graceful hood 11850 against the row 11851, Max cape 13280 against 13342, Boots of lightness 88 against 89), which must stay usable and wearable. That is why such an id is not simply treated as not wearable.
11. (§6.3) `createOwnership`: `bankKnown` is true only when the account has a bank section. `poolComplete` is `poolComplete(account)`. `counts` are `ownedCounts` after set expansion. `find(ref)` follows the order of 5.5 (an unmarked id first, then the class, then an id with a row or an alias, then quantity, then the lower id) and returns `null` when nothing of `ref.itemIds` is held. `marked(id)` is true when the id or any id of its family is in `manual.unusable`. A marked item is returned by `find` with `marked: true` only when no unmarked id of the ref is held, so the caller can say why it was passed over; a group with one marked member is still found through another member.

**Tests to write first**
- `normaliseItemRows: drops non-numeric ids and rows without an id` — inline rows with `N/A`, `hist22722`, two ids, no id → counts.
- `index: the anchors resolve` — `nameOf(4151) === 'Abyssal whip'`, `idsOfName('shark')` contains 385, `idsOfName('Prayer potion(4)')` contains 2434.
- `index: a page holds every dose` — `idsOfPage('prayer potion')` contains 2434, 139, 141, 143; `dose(139) === 3`.
- `index: a name shared by several pages gives every id` — `idsOfName('coins')` contains 995 and at least one other id.
- `index: family adds aliased ids, through a chain` — inline data: alias `30 → 20`, `20 → 10`, page of 10 → `family(10)` contains 20 and 30.
- `index: collisions keep the default version` — inline.
- `index: built without item rows it is partial and resolves equipment names` — `partial === true`, `idsOfName('abyssal whip')` contains 4151.
- `index: equipmentRow does not follow aliases, equipmentFor does` — id 4896 (Dharok's platebody, version `0`, aliased to 4720): `equipmentRow(4896).version === '0'`.
- `index: an id without a row or an alias takes slot and stats from its page` — id 33480 (Elite void top (l) (broken)): `equipmentRow(33480) === null`, `equipmentFor(33480).slot === 'body'`, `pageBaseId(33480) === 13072`; `pageBaseId(4151) === null`.
- `index: the page base is found when the page's default id is the one without a row` — Graceful hood: `pageBaseId(11850) === 11851`, `equipmentFor(11850).slot === 'head'`, `versionClass(11850) === 'usable'` (add "Graceful hood" to `setup-extra-names.json` if the slice lacks the page).
- `index: versionClass reads the own row, else the anchor` — 4896 → `broken` (row version `0`); 33480 → `broken` (anchor "Locked and broken"); an inline id with the anchor "Inventory" and no row → `usable`; an inline id with the anchor "Inactive" and no row → `uncharged`; an id the index does not know → `usable`.
- `index: equipmentIdsOfName gives every version of an equipment name` — "Dharok's platebody" → the six ids 4720, 4892 to 4896; "Ring of suffering (ri)" (a wiki name, not an equipment name) → `[]`.
- `index: aliasesOf follows chains` — inline: `30 → 20`, `20 → 10` → `aliasesOf(10)` holds 20 and 30.
- `resolveGroups: members take every version of a name`; `… a rule takes rows by ending and version`; `… bySlot answers per table slot` (body list in a body slot, nothing in a ring slot); `… an unknown member is a problem`.
- `resolveName: the three names of §6.2 resolve by id` — "Ring of suffering (ri)" contains 20657; "Ranging cape(t)" contains 9757; "Dragon dagger(p++)" contains 5698.
- `resolveName: underscores and case do not matter` — `abyssal_whip` → 4151.
- `resolveName: a group name with an anchor wins over the name without` — inline groups "god capes#imbuing" and "god capes".
- `resolveName: exactIds keeps the dose, itemIds the family` — "Prayer potion(4)": `exactIds` contains 2434 and not 139; `itemIds` contains both.
- `resolveName: a name that matches nothing is kind text with no ids` — "Powered staff".
- `resolveName: slotOk is false for an item in the wrong list` — "Toxic blowpipe" with table slot `ammo` → `false`; with `weapon` and with `twoHanded` → `true`; "Trouver parchment" with `cape` → `kind 'item'`, `slotOk false`.
- `variantClass` — one case per row of the §6.3 table.
- `ownership: finds a held item` — mid bank, ref of "Abyssal whip" → `ownedId 4151`, `cls 'usable'`.
- `ownership: a broken Dharok's platebody is found as broken, read before aliasing` — bank `[{ id: 4896, qty: 1 }]` → `cls 'broken'`, `version '0'`.
- `ownership: an empty blowpipe is uncharged` — id 12924.
- `ownership: prefers usable over uncharged over broken, then an id with a row, then the higher quantity, then the lower id`.
- `ownership: a locked and broken Void piece without an equipment row is found as broken` — the `edge` bank, ref of "Elite void top" → `ownedId 33480`, `cls 'broken'`, `version 'Locked and broken'`.
- `ownership: a usable copy with a row wins over a copy without one` — bank `[{ id: 13072 }, { id: 33480 }]` → `ownedId 13072`.
- `ownership: a marked item is found with marked true` — `manual.unusable: [4151]`.
- `ownership: an unmarked member of a group wins over a marked one` — a hand-made ref whose `itemIds` are two different items of the mid bank, the first marked and held in the higher quantity → the second is found, `marked false`; with both marked the first is found, `marked true`.
- `ownership: poolComplete and counts are exposed` — bank only → `poolComplete false`; the three containers → `true`; `counts` holds the pieces of a held set item.
- `ownership: a Grand Exchange set counts as its pieces` — bank `[{ id: 12877, qty: 1 }]`, ref of "Dharok's helm" → `viaSet 12877`, `bankId 12877`.
- `ownership: the bank is unknown without a bank section, even with an inventory`.
- `ownership: weapons() and inSlot() list held ids by slot` — mid bank: `weapons()` contains 4151 and 12926.

**Acceptance.** The three checks.

**Commit.** `feat: add the wiki item index, name resolution and ownership`

---

### Task 5 — Curated item tables and their validator

Data curation. No selection logic.

**Files**
- Create: `src/shared/data/wiki-groups.json`, `item-conditions.json`, `variant-rules.json`, `powered-staff-order.json`, `consumable-classes.json`, `item-sets.json`, `src/shared/data/index.js`, `src/shared/data/validate.js`, `scripts/data/validate-curated.mjs`, `scripts/data/build-item-sets.mjs`
- Modify: `scripts/fixtures/setup-extra-names.json`, then re-cut `test/fixtures/setup/` with the cutter
- Test: `test/shared/data/curated.test.js`

**Interfaces**
- Consumes: `buildWikiItemIndex`, `resolveGroups`, `resolveItemSets` (task 4); `loadSaved` (task 3).
- Produces: contract 5.6 except `boss-keys.json` and `validateBossKeys` (task 14). `tables` in `index.js` has six members until task 14 adds `bossKeys`.

**Behaviour**
1. Rows are typed from the amendment's tables, nothing added:
   - `wiki-groups.json`: the 30 rows of §6.4 (the table has 30 rows, with 47 spellings in all), with every spelling in `names`. "Six gods" is written out as Ancient, Armadyl, Bandos, Guthix, Saradomin, Zamorak. The two Cape of Accomplishment rows use `rule` (`nameEndsWith: " cape"`, versions `["Trimmed"]` and `["Trimmed", "Untrimmed"]`). "Barrows equipment" and "Rune god armour" use `bySlot`. A row's `source` is the page its first spelling links to.
   - `item-conditions.json`: rows 1 to 8 of §7.1 and the four sets of §7.2. Rows 1 and 2 have the effect texts `melee: "On your Slayer task this gives 16.67% accuracy and damage with melee."` and `rangedMagicImbued: "On your Slayer task this gives 15% accuracy and damage with Ranged and Magic."`. Every other row has `effect: null`. Rows 1, 2, 4 and 5 have `withAliases: true`: 1 and 2 as §7.1 says, 4 and 5 because the alias file sends the 16 ornamented Void pieces ("Void knight top (or)", …) and the 48 recoloured crystal pieces ("Crystal helm (Hefin)", …) to their items, and without the flag such a copy would carry no set condition (R12). No alias leads from another name to an item of rows 3, 6, 7 and 8; the validator checks this (rule 5). The conditions are `{ t: 'onTask' }` (1, 2), `{ t: 'targetAttribute', attr: 'undead' }` (3), `{ t: 'setComplete', set: <setId> }` (4 to 7; the bow of row 5 is the set's `withWeapon`) and `{ t: 'location', area: 'wilderness' }` (8). The `void` set's helm piece uses `byClass`; `crystal` has `withWeapon: ["Bow of Faerdhinen", "Crystal bow"]`. The set labels stand in "Part of the {set} set, …" and "… the full {set} set.": `Void Knight`, `crystal armour`, `Dharok`, `tier-5 Shayzien`.
   - `variant-rules.json`: the ten special words of §8.2 in lower case; one `requires` rule with the words barrage, burst, ancient and `{ t: 'quest', quest: 'Desert Treasure I', state: 'completed' }`.
   - `powered-staff-order.json`: the six ranks of §8.5; `wildernessFirst`: Thammaron's sceptre, Accursed sceptre.
   - `consumable-classes.json`: the ten classes of §10.4 in the order given, members in the order given. "Super attack with Super strength" is `{ pages: ["Super attack", "Super strength"], all: true }`. `fallbacks`: `superAntifire → antifire` with `warn: 'INV_NEEDS_SHIELD'`; `antifire → superAntifire`; `antivenom → antipoison` with `onlyMembers: ["Antidote++"]`.
2. Names are the names the data uses. Where the amendment's spelling differs from `equipment.json` or the item page, the data's spelling goes into the file. The validator is what finds these. Measured in task 5: one name differed, "Bow of faerdhinen" (`equipment.json` writes `Bow of Faerdhinen`). The staff order is written as `equipment.json` has it, `Trident of the Seas` and `Trident of the Swamp`; the item pages are "Trident of the seas" and "Trident of the swamp", which are not equipment names.
3. Every row's `source` is `https://oldschool.runescape.wiki/w/<Page_with_underscores>` of the page the amendment names; a row that names several pages has a list. Where the amendment names no page, the source is a page the saved wikitext links or holds: rows 5 and 6 and their sets have the set's page first and a page whose gear cells carry the footnote second (`Crystal armour` with `General Graardor/Strategies`; `Dharok the Wretched's equipment` with `Nightmare Zone/Strategies`), row 8 the six item pages, a consumable class its member pages (and `Template:Cheap food` or `Template:Cheap prayer`), the staff order `Template:Recommended equipment`, whose tables its counts were taken from.
4. `build-item-sets.mjs --saved <dir> [--out <file>]` reads the saved `Item set` page. Between the heading `==Sets==` and the next level-2 heading, a table row's set is its first `{{plinkt|X}}` and its pieces are every `{{GEP|Y}}` of the row other than X, each once. A row whose set or any piece does not resolve through the full item index (by `resolveItemSets`, so a written row is one the app can use), and a second row for a set already taken, is skipped and printed. Output is sorted by set name (by code unit), one set per line; `generatedAt` is the day of the page's revision. Fewer than 100 sets is an error and nothing is written. Measured on the saved page (revision of 2026-09-16): 132 sets written, 0 rows skipped, 428 distinct piece names.
5. `validate.js` (pure). Every validator also checks that `generatedAt` is a date (`YYYY-MM-DD`) and that every `source` is a page of `https://oldschool.runescape.wiki/w/`, or a non-empty list of such pages, without a query. A problem is one sentence that starts with the row it is about (`group "God blessing": …`, `row 4: …`, `set "void": …`, `rule 1: …`, `class "food": …`, `fallback antifire → superAntifire: …`, `set "Dharok's armour set": …`).
   - groups: no spelling appears in two groups (case-insensitive, `_` as a space; one group may spell its name in two cases, as "Cape of Accomplishment" and "Cape of accomplishment"); exactly one of `members`, `rule`, `bySlot`; every member has an equipment row; a rule matches at least one row; `bySlot` keys are among head, body, legs, shield. Members and rules are looked up with `resolveGroups`, whose problems are passed on.
   - conditions: row ids are 1 to 8, unique; every item has an equipment row; condition shapes are valid (the types of §4, each with the fields it cannot do without, no `source`, and a `setComplete` names a set of the table); `effect` is `null` or holds `melee` and/or `rangedMagicImbued`; the set ids are exactly `void`, `crystal`, `dharok`, `shayzien5`; every piece name and `withWeapon` name has an equipment row, a piece's names are worn in the piece's slot and a `withWeapon` name is a weapon; `byClass` stands on a head piece with a list for each of melee, ranged, magic. Added in task 5: a row with `withAliases: false` must have no item that the alias file (directly or through a chain) sends another name's id to; and a `setComplete` row and its set hold the same names (a piece no row names would be worn without the set being asked for).
   - variant rules: words are non-empty and lower case; an enabled rule's quest is in `questNames` (exact name; a missing list holds no quest).
   - staff order: every name has an equipment row of category `Powered Staff`; no name stands in it twice.
   - classes: ids unique; every page has at least one id in the index (`idsOfPage`; a dose name is no page); every placeholder and fallback points at a class; `onlyMembers` are pages of the target class; a `warn` is a code of the reason catalogue; a member's `all` is `true` or absent.
   - item sets: with `complete: true` the set and every piece of every row resolve. With `complete: false` only the rows whose set item the given index holds are checked, each of them in full (a set item in the slice with a piece missing from it is a problem); a row whose set item the slice lacks is skipped. Shapes are checked for every row either way: a set name and a list of piece names, no set twice, no set among its own pieces. A piece resolves when `resolveItemSets` keeps the set made of that piece alone.
6. `validate-curated.mjs --saved <dir>` builds the index from the full saved data, runs the seven validators (the six of this task and `validateItemEquivalents`, added with §6.6; `validateItemSets` with `complete: true`), prints each problem on its own line, with the file it is in before it, and `N problems` last, and exits non-zero when N is above 0. It prints nothing about gear-table names: listing the wiki names that resolve to nothing needs the cell parser of task 6 and is done by `check-parsers.mjs` in task 7. It exports `readTables()`, `savedData(saved)` and `curatedProblems(tables, data, { complete })` (5.6); `build-item-sets.mjs` takes the index from `savedData`.
7. A rule of `variant-rules.json` whose quest the saved quest list lacks is set to `enabled: false` by hand, with a comment in the commit message.
8. Append to `setup-extra-names.json` every name that `wiki-groups.json`, `item-conditions.json`, `powered-staff-order.json` and `consumable-classes.json` use. Of `item-sets.json` append only the sets the tests name: Dharok's armour set (already there from task 3) with its four pieces, and one further set of the implementer's choice with its pieces. The table has 132 sets with 428 distinct piece names; putting all of them into the slices would add about 0.3 MB for nothing a test reads. Re-run the cutter and commit the grown slices. Done in task 5: 227 names appended (every equipment name the tables use is also an item name or a page name of the saved item rows, so each went in as written); the further set is the Super potion set (13066), whose pieces are doses and so go through the item-name step of `resolveItemSets`. The two rule groups name no item; the slices hold the Ranging cape for them. The slices grew to 1,790 item rows, 1,259 equipment rows, 696 aliases, 864 mapping rows and 862 prices; the folder is 2,405,982 bytes (2.41 MB) in 27 files. `test/shared/setup/data.js` is not changed: its `itemSets()` stays the inline Dharok set (a test of task 4 pins it); `item-sets.json` resolved over the slices gives two sets.

**Tests to write first**
- `curated: every table is sound against the fixture slices` — each of the six validators returns `[]` for the real table and the fixture data; `validateItemSets` runs with `complete: false`.
- `curated: validateItemSets checks only the sets the slice holds unless complete` — the real table with the fixture index: `complete: false` → `[]`; `complete: true` → at least one problem, naming a set the slice lacks; an inline row whose set item is in the slice and one piece is not → a problem with `complete: false` too.
- `curated: each validator reports a planted fault` — one inline bad table per validator: a member "Ancient blesing"; a spelling in two groups; a fifth set id; a staff of category `Staff`; a class page "Mantra ray"; a fallback to a class that does not exist; an item set with an unknown piece; an enabled rule for a quest that is not in the list.
- `curated: wiki-groups has the 30 rows of §6.4` — pin the count and the `names` of five rows (God blessing, Blessed chaps, God capes#Imbuing, Barrows equipment, Cape of Accomplishment (t)).
- `curated: the six blessings are the members of God blessing`.
- `curated: the food order is the one of §10.4` — the eleven pages in order.
- `curated: prayerRestore is Super restore, Prayer potion, Sanfew serum`.
- `curated: the powered-staff order is the one of §8.5`.
- `curated: the special words are the ten of §8.2`.
- `curated: the void set needs gloves, a top, a robe and a helm by class`.
- `curated: item-sets contains Dharok's armour set with its four pieces`.
- `curated: every row has a source on oldschool.runescape.wiki`.

**Acceptance.**
```
node scripts/data/build-item-sets.mjs --saved "<SAVED>"     → "N sets written, M rows skipped", N at least 100
node scripts/data/validate-curated.mjs --saved "<SAVED>"    → "0 problems", exit code 0
node scripts/fixtures/cut-setup-fixtures.mjs --saved "<SAVED>"
```
Then the three checks. The report states the size of `test/fixtures/setup/` after the re-cut.

**Commit.** `data: add the curated item tables and their validator`

---

### Task 6 — Cell parsers: gear cells, inventory, rune pouch, equipment, loadout

**Files**
- Create: `src/shared/setup/wikitext.js`, `src/shared/setup/gearCell.js`, `src/shared/setup/invTemplates.js`
- Test: `test/shared/setup/wikitext.test.js`, `test/shared/setup/gearCell.test.js`, `test/shared/setup/invTemplates.test.js`

**Interfaces**
- Consumes: fixtures (task 3).
- Produces: contract 5.7.

**Behaviour — wikitext tools (§5 opening, §5.6)**
1. `stripInert` removes `<!-- … -->` (an unclosed comment runs to the end) and the contents of `<nowiki>…</nowiki>` and `<pre>…</pre>`. Every other function expects stripped text.
2. `findTemplates` scans for `{{` followed by the name and then `|` or `}}`, and finds the end by counting `{{` and `}}`. An opening that never closes is skipped, never thrown on (`{{{plink|Guardian boots}}` exists on a real page). Parameters are split at `|` outside nested `{{ }}` and `[[ ]]`.
3. `headingPathAt` uses lines of the form `==Title==` (2 to 6 equals signs); a heading of level n replaces every open heading of level n or deeper. Titles are reduced with `plainText`.
4. `tabAt`: the innermost `<tabber …>` that opens before the index and closes after it. Tabs are split by lines containing `|-|`; a tab's label is the text before its first `=`, trimmed, `''` when the tab has no `=`. `tabber` is the count of `<tabber` openings before this one; `tab` the tab's position, from 0. A `|-|` line inside a tabber nested in this one does not split this one's tabs. (No saved page nests a `<tabber>`: 145 openings on the 155 pages, none inside another.)
5. `plainText`: `[[A|B]]` → B, `[[A]]` → A, templates removed, `''` and `'''` removed, tags removed, `&amp; &gt; &lt; &nbsp; &quot;` and numeric entities decoded, spaces collapsed, trimmed. Made precise while building: a picture link `[[File:…]]` is its `alt=` text, else nothing; a link to another site `[https://… label]` is its label (4 footnotes hold one); an entity is decoded once; what looks like a tag after decoding is removed as well, so the result never holds a tag; braces that do not pair up stay. Templates inside a footnote are removed with the rest (36 on the saved pages: `{{GEP}}`, `{{Coins}}`, `{{NoCoins}}` and one `{{plink}}`), so a price or an item written that way is missing from the note's text.

**Behaviour — gear cells (§5.1 steps 3 to 9)**
6. Item token: `[[File:F|…|link=L]]` with `link=` as its last parameter, optionally inside `<span class="plink-template">…</span>` (or `plinkp-template`, the picture-only form), optionally followed by `[[L|text]]`. `wikiName` is L with `_` as space, trimmed; `file` is F. A picture whose `link=` is not its last parameter is the skill icon of `{{SCP}}` (6 cells) and no item; inside a remark it reads as its alt text ("Defence 20").
7. Text between tokens: each strip marker (`'"`UNIQ--…-QINU`"'`, in the bucket between two DEL characters) becomes one footnote placeholder; `<br>` in any spelling (`<br>`, `<br/>`, `<br />`, `</br>`) becomes a line break; other tags are removed; entities decoded; quote marks removed.
8. Annotations: parenthesised groups (one level of nesting allowed) and the bare tags `POH`, `STASH`, `Shop`, `skip`, `Situational`, `no autocast`, each with or without a `*` behind it (`POH*`, `STASH*` and `Shop*` occur), belong to the item before them and are removed before the separator is read. A bracket inside a link (`[[Clue scroll (hard)]]`) is part of the link and no group.
9. Separator between two tokens, in this precedence: contains `+` or `&` or the word "and" or "with" → new part; else contains `>` → new tier; else → another alternative. Words left over become an annotation of the item before and never act as a separator: the text as the wiki wrote it, without the separating signs at its two ends ("or better /" → `or better`, "Stab or slash defence" stays whole). A leftover without any letter or digit (a stray `{`, `}`, `(`, `*` or `:`), or with nothing but separating words in it, is dropped and is not an annotation. Three saved cells have such a stray brace: "/ {" between two items on `Maniacal monkey/Strategies`, and "(or: … }" twice on `Galvek Speed-Trialist`. A brace that does stand inside a kept remark or a footnote stays as the wiki wrote it; task 2 makes sure it is never mistaken for an unfilled parameter. Half of a bracket pair that goes around items ("Any cape with stats (A, B, etc.)") belongs to the list and is cut from the lead and from the remark next to it (`etc.`).
   The word "using" is not a separator, as §5.1 step 6 says: in 8 saved cells (Scurrius/Strategies five, Xamphur two, Nightmare Zone/Strategies one; for example "Toxic blowpipe using Amethyst dart / Dragon dart" in the weapon list of Scurrius "Ranged (high level)") the items on its two sides come out as equal alternatives, the first with the annotation `using`. Whether "using" should start a part, as "with" does, is an open point of task 6's report: it would make three cells of that Scurrius table multi-part and so set `multiStyle` on a table that has one style.
10. Edges: text before the first token is `lead`; text after the last token (after its annotations and placeholders are taken) is one more annotation of the last item, kept as written ("+ dragon bolts"). A plain link without a picture is one more alternative named by the link target, with `file: null`, wherever it stands like an item: behind an item or another such link with nothing but `/`, a comma or the word "or" between them, or directly behind it on the same line. That is the trailing `/[[Rada's blessing 2|2]]` of §5.1 step 7, and also the same construct in front of a further item (`…/[[Trident of the Swamp|swamp]] > …`) and the label behind a row of pictures (`[[Mitre|Mitres]]`). A link that names an item already in the tier is the label of that item's picture and adds nothing; this is how the text link of `{{plink}}` is read. A link behind words ("for [[Toxic blowpipe]]") or alone on its own line is part of the remark.
11. A cell without a token: `[[File:X]]` (a picture without any link) followed by a plain link `[[Target|…]]` is one alternative named Target with `file` X; two such pairs in a cell are two alternatives. Otherwise the cell has `parts: []` and `text` set to its plain text. 9 of the 74 token-less saved cells are of the first kind, 65 are text cells.
12. `marks` of an alternative is the number of placeholders between it and the next token or the end. A placeholder before the first item counts for the first item (none on the saved data).
13. Footnote constructs, in order of appearance in a wikitext cell: `{{efn|…}}`, `{{efn|name=X|…}}`, `{{efn|name=X}}`, `{{refn|…}}`, `{{NamedRef|X}}`, `<ref …>…</ref>`, `<ref name=X />`. `namedFootnotes` maps every name defined anywhere on the page to its text; the first definition of a name counts, and names are case-sensitive. A reuse of an undefined name yields no note. Note text goes through `plainText`. A name is read with or without quotes and with spaces around the `=` (`<ref name = parch>`, `{{NamedRef|name="Point Divisor"}}`); a footnote inside another footnote belongs to that one and is not listed for the cell.
14. `attachFootnotes`: when the number of notes equals the number of placeholders in the cell, the k-th note goes to the item before the k-th placeholder. Otherwise every note goes to the cell's first item. A note whose text is empty (it held only templates) is counted for this and then left out.
    Measured on the saved data with the row rule of task 7: 2,038 cells carry a footnote, and in all 2,038 the notes and the placeholders are equal in number (2,454 notes).

**Behaviour — inventory family (§5.2 to §5.5)**
15. `parseInvCell`: grammar `Name[;Page#Anchor][;n][\amount]`, `;n` and `\amount` in either order; `_` is a space. `{{Cheap food}}` → `kind 'class'`, `cls 'food'`; `{{Cheap prayer}}` → `cls 'prayerRestore'`; `{{MinPrice|…}}` → `kind 'class'`, `cls null`, `clsNames` its positional values (named parameters such as `format` and `link` ignored); any other template → `kind 'unresolved'`. A plain link `[[X]]` is the name X. An empty or blank value is `null`. An amount is digits, with or without thousands commas; anything else gives `qty: null`.
16. `parseInventory`: `orient` is `'h'` when the parameter says `h`, else `'v'`. Slots are the keys 1 to 28, positional or numbered. Nine saved inventories use both forms in one template (`|Item|Item|…|25 = Coins|28 = Rune pouch`): the k-th unnamed parameter is slot k and `N=` is slot N; where both name a slot the numbered one is taken unless it is empty. Keys `<N>link` are ignored. A key above 28 with an empty value is dropped; with a value it goes to `overflow`, in slot order. The function never throws on a template.
17. `parseRunePouch`: up to four entries `Rune name[\amount]`, positional or `1=` to `4=`; `divine` is true when a fourth is given.
18. `parseEquipment`: the twelve slots with `torso`, `gloves`, `boots` renamed; `;g` dropped; `ammoquantity`, `ammo2quantity`, `weaponquantity` become `qty`. A slot without a value, or with a template in it, is left out.
19. `parseLoadout`: worn slots as `parseEquipment`; 28 inventory cells positional or numbered; `rune1` to `rune4`; `spell1` to `spell5` ignored; `loadoutname` is the label, as plain text. `runePouch` is `null` when no rune is named.

Measured with these parsers on the saved data (for the check of task 7): 14,951 gear cells, 235 with more than one part, 481 with more than one tier and 2,996 with more than one alternative (§5.1 says 2,981; the 15 more are the plain-link alternatives of rule 10 and the pairs of rule 11), 65 text cells; 342 inventories with 8,581 non-empty cells, of which 483 `{{Cheap food}}`, 161 `{{Cheap prayer}}`, 17 `{{MinPrice}}` and none unresolved; 4 inventories with overflow (10 cells); 188 rune pouches, 106 of them divine; 164 `{{Equipment}}`; 5 `{{Loadout}}`.

**Tests to write first** (cells are written with tokens of the form `[[File:x.png|link=Name]]`; "names" below means the `wikiName`s)
- `wikitext: stripInert removes comments, nowiki and pre`.
- `wikitext: findTemplates finds nested templates and survives an unbalanced opening` — `a {{{plink|Guardian boots}} b {{Inventory|x}}` → one Inventory.
- `wikitext: template names ignore first-letter case and underscores` — `{{recommended_equipment|…}}`.
- `wikitext: a value with '=' inside a link or template stays positional`.
- `wikitext: headingPathAt` — a level-3 heading under a level-2 one; a new level-2 heading closes both.
- `wikitext: tabAt gives the label of the innermost tab` and `… is null outside a tabber`.
- `plainText: links, templates, quotes and entities`.
- `plainText: tags in a footnote do not survive as tags` — `<script>alert(1)</script>x` → no `<`.
- `gearCell: "/" makes alternatives` — the head row 1 of Vorkath "Ranged (crossbow)" from `bucket-rows.json` → one part, one tier, names Masori mask (f), Void ranger helm; `marks` 0 and 1.
- `gearCell: "+" binds loosest` — "Fighter torso / Blood Moon chestplate + Crystal body" → parts `[[Fighter torso, Blood Moon chestplate]]` and `[[Crystal body]]`.
- `gearCell: ">" makes tiers inside a part` — "Oathplate chest > Torva platebody + Masori body (f)" → part 1 with tiers `[Oathplate chest]`, `[Torva platebody]`; part 2 `[Masori body (f)]`.
- `gearCell: "Bandos godsword + Elder maul > Dragon warhammer"` → part 1 `[Bandos godsword]`; part 2 tiers `[Elder maul]`, `[Dragon warhammer]`.
- `gearCell: "&amp;", "and" and "with" start a part; "&gt;" starts a tier; "or" and a comma are alternatives`.
- `gearCell: "+" without a space before it` — Dagannoth Kings "Tribrid (All Kings)", weapon row 1: "Scythe of Vitur +</br>Eye of Ayak +</br>Twisted bow", where the sign stands directly before the line break and the next item → three parts. Row 5 of the same list (a "/" with a space on one side only, and one with none) is pinned as well.
- `gearCell: a bare line break makes equal alternatives` — the K'ril Tsutsaroth cell with only `<br>` between two items.
- `gearCell: "/</br>" is one separator` — Vorkath "Melee" head row 1 → Torva full helm and Slayer helmet (i) in one tier.
- `gearCell: annotations are taken before the separator` — `A (on task) / B POH` → A has `['on task']`, B has `['POH']`, one tier.
- `gearCell: a stray brace is dropped` — `A / { B` → one tier with A and B and no annotation; `A / B (or: C}` (the shape of the Galvek Speed-Trialist legs row 2) → one tier with A, B and C, and no annotation that is only punctuation.
- `gearCell: lead text` — `Crush defence [[File…link=A]]` → `lead 'Crush defence'`.
- `gearCell: text after the last item is its annotation` — "Atlatl dart / Ruby dragon bolts (e) + dragon bolts" → one part, two alternatives, the second with the annotation `+ dragon bolts`.
- `gearCell: a trailing plain link is one more alternative` — `…link=Rada's blessing 3]] /[[Rada's blessing 2|2]]`.
- `gearCell: a cell with a picture and a plain link is one alternative`; `… "See Ranged" is a text cell`; `… a text cell starting with "None" keeps its text`.
- `gearCell: Fortis Colosseum — the cells that mix separators` — over the page's six bucket rows (styles Ranged, Mage, Budget, Melee, GM time, High efficiency, in that order), pin these counts, which were measured on the saved rows with the reference parser on 2026-10-13:
  - cells with more than one part, per table, outside the `special` list: 16, 17, 5, 4, 11, 13; with `special` included: 17, 18, 6, 5, 12, 14. (§18.1's "16–17 multi-part cells per table" describes the first two tables only.)
  - cells whose separators are of at least two of the three kinds part, tier and alternative: 21 outside `special` (the figure §18.1 cites), 23 with it.
  A count that differs from these is a stop-and-report: the fixture is frozen, so there is no tolerance.
- `gearCell: Fortis Colosseum — three real mixed cells, in full` — the whole structure (parts, tiers, alternatives, in order) of:
  - table "Ranged", weapon row 3: four parts — `[Abyssal tentacle / Noxious halberd]`, `[Sanguinesti staff / Trident of the Swamp]`, `[Bow of Faerdhinen]`, `[Eclipse atlatl]` (the last two are joined by `&`), each part one tier; the Noxious halberd has one footnote mark;
  - table "GM time", body row 1: two parts — part 1 with the tiers `[Oathplate chest]` then `[Torva platebody]`, part 2 `[Masori body (f)]`;
  - table "Mage", weapon row 2 (a `+` with no space before the next item): three parts — `[Tumeken's shadow]`, `[Soulreaper axe / Blade of Saeldor]`, `[Toxic blowpipe]`.
  A wrong precedence then fails on the golden page itself, not only on the synthetic cells above.
- `gearCell: counts on the 53 fixture rows` — every cell parses without throwing, and the totals of multi-part, multi-tier and multi-alternative cells are pinned to the numbers the implementer counts once with `r2_parse.mjs` on the same 53 rows (comment the command used). Counted on 2026-10-13: 1,477 cells, 2 text cells, 140 multi-part, 46 multi-tier, 396 multi-alternative; `parseBucketCell` gives the same three totals.
- `gearCell: the reduced weapon lists parse like the full cells` — for the 12 golden pages, `parseBucketCell` of each `weapon-lists.json` cell gives the same parts, tiers and names as the cell of `bucket-rows.json`.
- `footnotes: the seven constructs are read in order`; `… a named reuse takes the definition from anywhere on the page`; `… an undefined name gives no note`.
- `attachFootnotes: the k-th note goes to the item before the k-th placeholder`; `… all notes go to the first item when the counts differ`.
- `invCell: the four real cells of §5.2` — `Extended anti-venom+`; `Death rune\1000` → qty 1000; `Superior dragon bones\500;n` → qty 500, noted; `Dragon dagger(p++);Dragon dagger#Poison++` → name `Dragon dagger(p++)`, anchor `Dragon dagger#Poison++`.
- `invCell: ";n" and "\amount" in either order`; `… underscores`; `… {{Cheap food}} and {{Cheap prayer}} are class cells`; `… {{MinPrice|format=item|link=n|A|B}} lists A and B`; `… another template is unresolved`; `… [[X]] is X`; `… a blank value is null`.
- `inventory: positional and numbered forms give the same 28 cells`.
- `inventory: a key 29 with a value goes to overflow and nothing throws` — the first `{{Inventory}}` of Chambers of Xeric/Strategies has a 29th parameter, but an empty one (the template ends with `|` and a line break before `}}`; so does the fifth): it parses into 28 cells and no overflow cell. No golden page has a 29th parameter with a value; the saved pages that do are Phantom Muspah/Strategies (twice), Chaos Temple (church)/Strategies and Pay-to-play Prayer training, so the overflow itself is tested on inline templates of their shapes.
- `inventory: "5link" is ignored`; `… orient h`.
- `runePouch: three runes, and a fourth makes it divine`; `… amounts`.
- `equipment: torso, gloves and boots are renamed; ";g" is dropped; ammoquantity is read`.
- `loadout: the five loadouts of Zulrah/Strategies parse` — each has 28 inventory cells, runes, and its `loadoutname` as label ("Zulrah (max hybrid)", "Zulrah (hybrid)", "Zulrah (magic)", "Zulrah (ranged)", "Zulrah (melee)").

**Acceptance.** The three checks.

**Commit.** `feat: parse wiki gear cells and inventory templates`

---

### Task 7 — Page parser: alignment, tabs, variants, pairing

**Files**
- Create: `src/shared/setup/page.js`, `scripts/data/check-parsers.mjs`
- Modify: `test/shared/setup/data.js` (adds `pageEntry(title)` — a gear-tables page entry built from the raw fixtures with `aligned: true`, `stale: false`, `checkedAt: FIXTURE_NOW` — and `parsedPage(title)`); `scripts/fixtures/cut-setup-fixtures.mjs` (each entry of `weapon-lists.json` gains `tabLabel`: the tab label `parsePage` gives the table on its saved page, `null` outside a tab), then re-cut (only `weapon-lists.json` and the `README.md` the cutter writes change)
- Test: `test/shared/setup/page.test.js`, `test/shared/setup/fixtures.test.js` (the weapon lists carry a `tabLabel` key; pin it for the two Vorkath entries: `Ranged` and `Melee`), `test/scripts/checkParsers.test.js` (the counting and the bounds of the parser check, on the twelve golden pages and on made-up figures)

**Interfaces**
- Consumes: contract 5.7 (task 6).
- Produces: contract 5.8 (`inspectPage` and the exports of `check-parsers.mjs` were added to it while building).

In this plan the amendment's `Activity.extras` (§4, §5.7) is two things: variants of `kind: 'example'` (an unpaired group that has worn items) and `ParsedPage.extras` (unpaired inventories without worn items). §18.1's "end up in extras" means "attached to no gear table".

**Behaviour**
1. (§17.6) `normaliseGearBucketRows`: `json` is parsed; a row whose `json` does not parse or has no `Recommended Equipment` object is dropped and counted. `style` is the row's `style` or `''`. Rows keep bucket order per page; `order` is the pages in order of first appearance.
2. (§5.1 step 1) `alignTables`: on stripped text, list the `{{Recommended equipment}}` templates in document order. `ok` when their number equals the number of tables and each template's `style` parameter equals the table's `style` after `[[`, `]]` are removed and both are trimmed. `reason` says which check failed.
3. (§5.1 step 2) Rows. The template shows as many rows as its `rows` parameter says, 5 when it has none or the value is not a whole number above 0. For each slot of a table, the wiki rows are the numbers N, **not above that row count**, of the template's non-empty parameters `<slot><N>`, in ascending order (`2h<N>` for `twoHanded`). The k-th bucket cell of the slot gets the k-th such number. A parameter above the row count is one the wiki does not show and the bucket does not hold; it is ignored. Only if the two counts still differ for a slot do that slot's cells get rows 1, 2, 3 … and no footnotes. Ignored parameters: `style`, `align`, `hidecol4`, `hidecol5`, `bucket`, `buttons`, and a slot key without a number.
   Measured on the saved data: 32 slots in 26 tables on 22 pages have such a hidden parameter (a sixth, once a seventh, in a table without `rows`), among them three golden pages: K'ril Tsutsaroth "Ranged" (body and legs), Dagannoth Kings "Magic (Rex only)" (weapon) and Chambers of Xeric "Melee", "Tekton" and "Vespula" (weapon). With the row count applied, the parameter numbers and the bucket cells agree in all 4,384 slots of the 477 tables. Without it those 32 slots would fall back to rows 1, 2, 3 and lose their footnotes. Four tables carry a `rows` parameter: 6 in K'ril Tsutsaroth "Melee Tank", Moons of Peril "Eclipse Clone phase" and The Bane of Demons "Magic"; 4 in The Hueycoatl "Tail".
4. (§5.1 step 9) Footnotes are read from the wikitext parameter of the same template, slot and row and attached with `attachFootnotes`, using the page-wide named map.
5. (§5.6) A table's `tabLabel` is the label of the innermost tab that contains its template, as plain text, else `null` (also for a tab without a label); `style` is its plain-text style or `null` when empty; `headingPath` is the path at its start. `label` is the tab label, else the style, else the innermost heading, else `Setup n` (n counts tables from 1). `id` is `<title>#g<index>` with the table's index on the page from 0.
6. (§5.5) Example loadouts. An `{{Equipment}}` and an `{{Inventory}}` form one loadout (`source: 'Equipment'`) when they are in the same tab of the same tabber, or both outside tabs under the same heading path, and fewer than 200 characters lie between the end of the first and the start of the second. A `{{Loadout}}` is a loadout by itself (`source: 'Loadout'`).
   Made precise while building. The templates of one place (a tab, or a heading path outside tabs) are read in page order as chains: a template belongs to the chain of the one before it when fewer than 200 characters lie between them. Inside a chain a worn set takes the inventory directly behind it, else the one directly in front of it, and an inventory belongs to one worn set at most. **A chain that is n worn sets (n at least 2) followed by exactly n inventories is a wiki table with a row of worn sets above the row of their inventories: the k-th worn set goes with the k-th inventory.** Five saved pages are laid out so (Chambers of Xeric/Strategies with five columns, its Challenge Mode page with two, Theatre of Blood/Strategies with four, Theatre of Blood/Hard Mode with three, Tombs of Amascut/Strategies with five). Read by distance alone, the last worn set of the row ("Max") would form a loadout with the first inventory of the next row ("Minimum") and the other four of each would stand alone. An `{{Equipment}}` without an inventory is a loadout with `inventory: null` (13 of the 76 example variants of the saved pages); one that names no item is left out, and so is a `{{Loadout}}` that names nothing.
7. (§5.3) A `{{Rune pouch}}` belongs to the inventory in the same tab; outside tabs, to the nearest inventory under the same heading path. With several inventories in the tab it goes to the nearest one before it, else the nearest after it.
   Made precise while building. "Nearest" is the same in both cases: the nearest inventory of the pouch's place before it, else the nearest after it (on the saved pages this is always also the nearest by distance). An inventory keeps the first pouch it gets, a pouch that names no rune is none, and a pouch with no `{{Inventory}}` in its place belongs to nothing. **A place that holds n inventories (n at least 2) and behind all of them exactly n pouches is the same kind of wiki table: the k-th pouch goes to the k-th inventory** (Tombs of Amascut/Strategies, five; Chambers of Xeric/Challenge Mode/Strategies, two). Without this all five pouches of Tombs of Amascut would fall on the fifth inventory. Measured: all 188 pouches of the saved pages are attached, each to an inventory of its own.
8. (§5.7) Pairing, for each inventory and each loadout, by the first rule that matches at least one gear table:
   1. it is in the same tab of the same tabber as a gear table;
   2. its tab label equals the tab label or the style of a gear table, after lower-casing and removing everything but letters and digits;
   3. it is in no tab and the page has exactly one gear table;
   4. it is in no tab and its heading path equals a gear table's.
   It attaches to every gear table that matched under that rule (two tables in one tab share the tab's inventories). An attached inventory goes to `variant.inventories` in page order; an attached loadout goes to `variant.loadouts`, and its inventory also to `variant.inventories`.
   A loadout is paired as one unit, by the place of its `{{Equipment}}` (its inventory stands in the same tab or under the same headings by rule 6). Rule 2 needs a tab label that is not empty; the style it is compared with is the plain-text style. Rules 3 and 4 hold for a unit outside every tab only; in rule 4 the gear table may itself stand in a tab, and two empty heading paths are equal. Measured on the saved pages, the five outcomes are exactly the amendment's: 211, 8, 28, 13 and 82 of the 342 inventories.
   Open point, left as the amendment defines it: a heading path is every heading above a position (§5.6), also a heading that stands inside a tab (75 of the 155 saved pages have one). The 13 inventories of rule 4 stand on four pages (Volcanic Mine 1, Theatre of Blood/Strategies 4, Theatre of Blood/Hard Mode 3, Tombs of Amascut/Strategies 5). On Theatre of Blood/Strategies the heading "Scythe considerations" stands inside the tab "Melee", so the four untabbed loadouts behind the tabber share their heading path with the tables of the tabs "Mage" and "Range" only and are attached to those two of the five tabbed tables. If a heading inside a tab counted only inside that tab, the five outcomes would stay 211, 8, 28, 13 and 82 and those four loadouts would go to all five tabbed tables; nothing else would change on the saved pages.
9. (§5.7 rule 5) Unpaired. A loadout that matched no table becomes a variant of `kind: 'example'`, `gear: null`, id `<title>#l<n>` (n counts such variants from 0 in page order), label = its tab label, else its heading path joined with " › ", else `Setup n` (n is its place in the list of variants, from 1, so it continues the count of the tables); its `loadouts` holds the loadout and its `inventories` the loadout's inventory. An inventory that matched no table and belongs to no loadout goes to `extras`, with label = tab label, else heading path joined with " › ", else `Inventory n`. An unpaired item is never attached to a gear table. Every inventory and every loadout carries a label by the same rule, attached or not (contract 5.8); a `{{Loadout}}` keeps its `loadoutname` as its own label while the variant made of it is named by its tab.
10. `variants` are the table variants in page order followed by the example variants in page order; `order` is the position in that list.
11. (§5.1 step 1, §3.1) When the entry has `aligned: false` or `content: null`, or `alignTables` fails, the page is built from the bucket rows alone: one table variant per bucket row with rows 1, 2, 3 …, `label` = the style or `Setup n`, `tabLabel: null`, `headingPath: []`, no notes, no inventories, no loadouts; no example variants; `extras: []`; `crossCheck: 'bucketMismatch'`. Otherwise `crossCheck: 'ok'`.
12. `parsePage` never throws on a page: a template it cannot read is left out. It never throws on an entry either: an entry that is no object gives an empty page with `crossCheck: 'bucketMismatch'`, and a table without readable cells is still a variant, because the page has that table.
13. `inspectPage(entry)` returns the same page together with the slots whose rows fell back and, per `{{Inventory}}`, the pairing rule that attached it. The parser check and the tests read those; the app calls `parsePage`.

`check-parsers.mjs --saved <dir>` (§18.3): builds page entries for all 155 saved pages, runs `parsePage` (through `inspectPage`), resolves every name with the index of task 4 and the groups of task 5, and prints a table "measured / expected / bound / ok" for: pages aligned (155), gear cells (14,951), multi-part (235), multi-tier (481), multi-alternative (2,981), inventories (342), inventories attached by rule 1 to 4 and unpaired (211, 8, 28, 13, 82), slots whose rows fell back to 1, 2, 3 (expected 0), and the share of item mentions that stay text (under 1%). The bound of a count is 5% of the expected figure when that figure is 60 or more, and plus or minus 3 when it is below 60: 5% of 8 or of 13 is less than one, which would demand equality with a measurement script that finds tabs in another way. "Slots that fell back" has the bound 0 to 3. "Pages aligned" is compared with the number of pages the bucket names and has no slack: every page must line up. It exits non-zero when a line is outside its bound, and its last line is `OK` or `FAILED: …`.

Measured with it on the saved data on 2026-10-13: 155 of 155 pages aligned; 14,951 cells, 235 multi-part, 481 multi-tier, 2,996 multi-alternative (the 15 above the amendment's figure are the plain-link alternatives of task 6); 342 inventories, attached 211, 8, 28 and 13, unpaired 82; no slot fell back; 43 of 19,435 item mentions (0.22%) stay text, under 28 names. For information it also prints the number of gear tables (477), text cells (65), example variants (76) and extras (24).

After the table it prints, for information (§6.5, D32), every wiki name of the 477 gear tables that resolved neither to an item nor to a group, with its mention count and the first page it stands on, most frequent first. These are wiki names, not account data. The task report carries the list, so a person can extend `wiki-groups.json`.

**Tests to write first**
- `normaliseGearBucketRows: groups rows by page in bucket order and drops a row without tables`.
- `alignTables: the 12 golden pages align` and `… a style with a link aligns` — Free-to-play Melee training, style `[[Melee]] gear`.
- `alignTables: a missing template fails with a reason` — Vorkath content with its second template removed.
- `parsePage: Vorkath` — two table variants with ids `Vorkath/Strategies#g0`, `#g1`; `#g0` has `tabLabel 'Ranged'`, `style 'Ranged (crossbow)'`, `label 'Ranged'`; `#g1` is `Melee`. The inventory in the tab "Ranged (crossbow)" is attached to `#g0` through the style (rule 2) and the one in the tab "Melee" to `#g1`. The group in the tab "Ranged (blowpipe)" is attached to no table. Each attached inventory has a rune pouch. `{{Cheap food}}` and `{{Cheap prayer}}` cells are class cells.
- `parsePage: Zulrah` — four table variants labelled Magic, Ranged, Melee, Magic (Diary kill), none with an inventory; five example variants `#l0` to `#l4` labelled Max Magic & Ranged, Void Mage and Ranged, Magic Only, Ranged Only, Melee Only, each with one loadout that has 28 inventory cells and a rune pouch; `extras` is empty.
- `parsePage: K'ril Tsutsaroth` — five table variants labelled Ranged, Solo Melee, Melee Tank, Melee, Magic; "Melee Tank" (`rows=6`) has a cell with `row: 6`; each variant has exactly one inventory with a rune pouch.
- `parsePage: a hidden sixth parameter does not drop the footnotes` — K'ril Tsutsaroth "Ranged" (`#g0`): its template has `body6` and `legs6` and no `rows` parameter, and the bucket holds five body and five legs cells. The body and legs lists have five cells with the rows 1 to 5, no cell has `row: 6`, and the row-3 alternatives Crystal body and Crystal legs each carry one note, the one defined under the name `bowfa`.
- `parsePage: a rows parameter below five hides the rows above it` — a synthetic page: `rows=4`, parameters `head1` to `head5`, four bucket cells → rows 1 to 4, with their footnotes.
- `parsePage: a real mismatch still falls back to rows 1, 2, 3 without footnotes` — a synthetic page: parameters `head1`, `head2`, `head4` and two bucket cells.
- `parsePage: Dagannoth Kings — four inventories whose labels match no table go to extras` — the first table has `tabLabel 'Tribrid (Solo)'` and `style 'Tribrid (All Kings)'`; no table variant has an inventory or a loadout; the four groups (tabs Max Tribrid Setup, Mid-Level Tribrid Setup, Rex safespot setup, Early Ironman Rex safespot setup) are all present as example variants or extras.
- `parsePage: Slayer task/Trolls — two tables with the same style get different ids and labels` — `#g1` and `#g4` both have `style 'Magic'`; labels `Magic (Low level)` and `Magic`.
- `parsePage: Chambers of Xeric` — 15 table variants; the first three have tab labels Melee, Ranged, Magic; the other twelve have `tabLabel null` and their style as label (Tekton, Vespula, Crystals, Melee Vanguard, …); no table variant has an inventory; the five untabbed inventories are all present as example variants or extras; the two inventories with a 29th parameter (the first and the fifth; it is empty in both, see task 6) have 28 cells and an empty `overflow`.
- `parsePage: Chambers of Xeric — a row of worn sets above a row of inventories pairs them in order` — five example variants `#l0` to `#l4`, each one loadout whose worn head and first inventory cell are those of the same column (Helm of Neitiznot with Dragon crossbow, …, Torva full helm with Twisted bow); `extras` is empty.
- `parsePage: Chambers of Xeric — footnotes attach to the right item` — find the special cell "Bandos godsword + Elder maul > Dragon warhammer"; pin, from the wikitext parameter, which of the three items carries which note.
- `parsePage: Inferno` — the inventory in the tab "On Task" is attached to the table with tab "On-Task" (rule 2); "Mage tank" to the Mage tank table; "Max Twisted bow" and "Bowfa" to none.
- `parsePage: Doom of Mokhaiotl` — three table variants, each with a `twoHanded` list; two unpaired groups.
- `parsePage: Fortis Colosseum` — six table variants; the second has `tabLabel 'Magic'` and `style 'Mage'`; each variant has exactly one inventory.
- `parsePage: Yama — two tables in one tab share the tab's inventories` — `#g0` and `#g1` both have `tabLabel 'Melee'`, styles `Melee` and `Void flares`, and the same inventories.
- `parsePage: Yama — 13 inventories are distributed without loss` — the distinct inventories over table variants, example variants and extras number 13.
- `parsePage: One-defence pure — a comment does not shift cells` — three variants; for every slot of every table the number of non-empty wikitext rows equals the number of bucket cells; the first two tables have a `twoHanded` list.
- `parsePage: Free-to-play Melee training — lead text and inline requirement annotations` — one table variant labelled `Melee gear`; pin one cell that has `lead` text and one alternative whose `annotations` hold a requirement remark, both read from the fixture.
- `parsePage: mismatched counts give bucketMismatch and bucket-only tables` — Vorkath entry with a template removed from the content → two variants labelled by style, `tabLabel null`, no inventories, no example variants, `crossCheck 'bucketMismatch'`.
- `parsePage: an entry without wikitext is built from the bucket alone`.
- `parsePage: a single table takes an untabbed inventory` (rule 3) and `… an untabbed inventory under a table's heading is attached to it` (rule 4) — two small synthetic pages.
- `parsePage: an unpaired inventory is never attached` — a synthetic page: two tabbed tables and an inventory under another heading → `extras`.
- `parsePage: a rune pouch goes to the inventory of its tab`; `… a row of inventories above a row of rune pouches pairs them in order`; `… outside tabs a rune pouch goes to an inventory under the same headings only`.
- `parsePage: a worn set and an inventory form one loadout only when they stand close together in one place` (199 and 200 characters; another heading; the inventory first) and `… an inventory belongs to one worn set at most, and the one before it comes first`.
- `parsePage: the first rule that finds a table decides, and it alone` — one synthetic page on which rule 1, rule 2 and rule 4 each attach one inventory.
- `parsePage: a rows parameter that is no whole number above 0 means five rows`; `… an empty parameter is no row, and a slot key without a number is ignored`; `… a text cell keeps its row and its text`.
- `parsePage: no parsed label, name or note holds markup`; `… hostile text in a tab label, a style, a heading or a loadout name comes out as text`; `… never throws on a page it cannot read`; `… a variant has the fields of the contract and no other`; `… parsing the same entry twice gives the same page, and the entry is not changed`.
- `inspectPage: gives the page of parsePage with what the parser check counts`.
- `check-parsers: counts the golden pages` — 53 tables, 1,477 cells, 44 inventories of which 13 by rule 1, 5 by rule 2 and 26 unpaired, 30 example variants, 1 extra, and the three names that stay text (Autocast#Arceuus spellbook, Powered staff, Gnome hat); `… a count may differ by 5% from 60 on, and by 3 below that`; `… a figure outside its bound is named`.
- `parsePage: stale and revid pass through`.
- `parsePage: the 12 golden pages parse without throwing and give as many table variants as bucket rows`.

**Acceptance.** `node scripts/data/check-parsers.mjs --saved "<SAVED>"` prints its table and ends with `OK`. Paste the table and the list of unresolved names into the report. The cutter was re-run and the weapon lists carry tab labels. The three checks.

**Commit.** `feat: parse wiki gear pages into variants with paired inventories`

---

### Task 8 — Datasets

**Files**
- Create: `src/main/wiki/api.js`, `src/main/wiki/gearTables.js`, `src/main/wiki/itemIndex.js`, `src/main/wiki/monsters.js`, `src/main/wiki/bossSources.js`, `src/shared/bosses/monsters.js`
- Modify: `src/main/wiki/index.js` (definitions, `previous`, the `wikiHttp` client, `loadFirstValid` moved out), `src/main/index.js` (builds the serial wiki client and hands it to `createDatasets`), `src/renderer/views/settings.js` (labels of the new datasets)
- Test: `test/main/wiki/api.test.js`, `gearTables.test.js`, `itemIndex.test.js`, `monsters.test.js`, `bossSources.test.js`, `test/main/wiki/index.test.js`, `test/shared/bosses/monsters.test.js`, `test/renderer/views/settings.test.js`, `test/renderer/views/samples.js` (`datasets()`), and the helper `test/main/wiki/fakeWiki.js` (`fakeWiki({ buckets, pages, redirects, refuse, revids, others })` → `{ http, urls, answer(url), bucketQueries(), pageRequests() }`)

**Interfaces**
- Consumes: `normaliseGearBucketRows`, `alignTables` (task 7); `normaliseItemRows` (task 4); `createHttp` (`getJson`).
- Produces: contract 5.11. Each loader is exported as `load<Name>(http, { previous }, limits = DEFAULT_LIMITS)`, and its `DEFAULT_LIMITS` is exported, so tests can run it on slices.

**Behaviour**
1. (D2) `download()` in the registry calls `defs[name].load(client, { previous: state.entry ? state.entry.value : null })`, where `client` is `wikiHttp` for a definition with `client: 'wiki'` and `http` otherwise. Nothing else in the registry changes; the four stage 1 loaders ignore the second argument.
1a. (D33, §3 "serial requests") `createDatasets` takes an optional `wikiHttp` (default: `http`). `src/main/index.js` builds it as `createHttp({ fetchImpl, userAgent: agent, maxConcurrent: 1 })` and passes it. The six new definitions carry `client: 'wiki'`, so all their requests to `oldschool.runescape.wiki` go out one after another even though the app asks for every dataset at start. The shared client (two at a time) keeps serving prices and the calculator files, and the `monsters.json` fallback of D15, which goes to another host, uses the client its loader was given.
1b. (finding 17) `loadFirstValid` moves from `src/main/wiki/index.js` to `src/main/wiki/api.js` without a change of behaviour; `index.js` imports it from there, and so does `monsters.js`. `index.js` imports the loaders, so a loader must never import `index.js`.
2. `api.js`. `bucketUrl(query)` is `WIKI_API + '?action=bucket&format=json&formatversion=2&query=' + encodeURIComponent(query)`. `bucketAll` asks offset 0, pageSize, 2·pageSize … one request after another, stops at the first page shorter than `pageSize`, and throws after `maxPages` full pages, on an `error` field (HTTP 200 with an error counts as failure, base §6) and on an answer without a `bucket` array. `pagesUrl` builds the request of §3.1 with `rvprop=content|timestamp|ids` or `rvprop=ids|timestamp`, `rvslots=main`, `redirects=1`, `formatversion=2`, titles joined with `%7C`. `fetchPages` sends at most 50 titles per request, one request after another, maps `normalized` and `redirects` back to the requested titles, marks `missing` pages, and throws on an answer with a `continue` key.
   Added while building: every loader writes its query with `bucketSelect(bucket, fields)`, which leaves `.offset(…)` out of the first page. The first request of each bucket is then the form the amendment gives for `recommended_equipment` (§17.6) and `infobox_monster` (§3.5); for `infobox_item` §3.3 writes `.offset(0)` on the first page, which is the same query. Every loader pages (`limits.pageSize`, 5,000), so a bucket that outgrows one answer is still read whole. What `api.js` throws for an answer it cannot use is a `WikiError` with `kind` `'refused'` (an `error` field) or `'invalid'`; the monsters loader tells the two apart by it.
3. `gear-tables` (§3.1, §17.6, D1):
   1. One bucket request: `bucket('recommended_equipment').select('page_name','page_name_sub','json').limit(5000)` through `bucketAll`. Normalise. Fail when there are fewer than 300 tables, fewer than 100 pages, or more than 5% of the rows were dropped.
   2. Without `previous`: fetch content for every title.
   3. With `previous`: fetch revisions without content for every title that has a pair in it (an entry with `aligned: true`, a text and tables; a stale pair is one). A page needs new content when it has no such pair (no previous entry, or one with `content: null`), when either `revid` is `null` (§20.2), or when the two differ. Fetch content for those pages only. A page without a pair has no revision to compare, so it is not part of the revision check; on a normal day every page has a pair and the check covers them all. A `previous` that cannot be read (a damaged cache file) holds no pair and the load is a first load.
   4. For each page take the newest content at hand (new, else previous) and the new tables, and run `alignTables`. Aligned → store the pair with `aligned: true`, `stale: false`, `checkedAt: now`. Not aligned, or the page is missing from the answer: if the previous entry was aligned, keep the previous entry as it is with `stale: true`; otherwise store `content: null`, the new tables, `aligned: false`, `stale: false`, with the `revid` and `timestamp` of the revision that did not align (`null` when the wiki has no such page). `now` is the loader's `{ previous, now = Date.now() }`; the registry passes `previous` only.
   5. Pages that are no longer in the bucket leave the value.
   6. Fail when fewer than 100 pages are aligned (a stale pair counts).
   A normal day is 1 + 4 requests plus the content of changed pages.
4. `item-index` (§3.3): `bucketAll` with the select list of §3.3 and page size 5,000. `normaliseItemRows`. Fail when fewer than 15,000 rows or fewer than 15,000 distinct ids remain, or when one of the ids 4151, 385, 2434 is missing or does not carry the name Abyssal whip, Shark, Prayer potion(4).
5. `monsters` (§3.5, §11.1, D15): one bucket request with the select list of §3.5. If it fails with an `error` field, repeat it without `attribute`, then load `monsters.json` from the calculator's CDN, else from its GitHub mirror (with `loadFirstValid` of `api.js`), and fill attributes with `mergeAttributes`; if that file cannot be had either, every row keeps `attributes: null` and `attributesFrom` is `null`. Fail when fewer than 3,000 rows or fewer than 100 categories remain.
   Added while building: the calculator file is also asked for when the request with `attribute` succeeds but no row of the answer carries the field (without a second bucket request); such an answer says nothing about attributes. Any failure other than an `error` field (a timeout, an HTTP error) fails the load and is not tried again without the field. A calculator file with fewer than `limits.minCalcMonsters` (1,000; the saved file has 2,860) monsters counts as not had.
6. `normaliseMonsterRows`: ids digits only; `categories` from `slayer_category` with `No` and `None` dropped, everything from the first strip marker on cut off, trimmed, empties dropped; `assignedBy` lower-cased, `konar quo maten` → `konar`, and only the master names that occur in the saved bucket kept (turael, spria, mazchna, vannaka, chaeldar, konar, nieve, steve, duradel, krystilia, mortimer, kuradal); `attributes` the lower-cased `attribute` values. The dataset's `categories` are the distinct values, sorted without regard to case.
   Checked against `mon_all.json`: the bucket names twelve masters, not eleven. `kuradal` stands on six rows (Verac the Defiled, the four Tormented Demon rows, Spindel) and is kept; the junk values are `None` and `No`. A row without a numeric id (114 of 3,275: 7 without the field, 107 with values such as `removed` and `hist3272` only) is kept with `ids: []`, because its page, name and Slayer fields still stand. A name is plain text (two saved names carry a `<sup>…sic…</sup>` note). On the saved bucket: 3,275 rows, 118 categories, 1,472 rows with a category after cleaning, 146 with more than one.
   A row without the `attribute` field: the saved answers show that the Bucket API never sends an empty list or a null (none in 22,000 saved rows; a row without Slayer categories simply has no `slayer_category` key). So a monster without attributes arrives without the field. `attributes` is therefore `[]` for such a row when any row of the answer carries the field, and `null` on every row when none does. Read as "no field means unknown", every monster without attributes (Zulrah, the Dagannoth Kings and most others) would have stayed unknown for the app whenever the bucket delivers the field.
7. `mergeAttributes(rows, dpsCalcMonsters)`: a row gets the `attributes` of the calculator monster with the same `name` and a `version` equal to the part of `sub` after `#` (or `''`); with no such monster, of the first one with the same name; else it stays as it is (`null` in the loader's fallback). On the saved data 2,254 rows match by name and version, 598 by name only and 423 not at all.
8. `boss-pages` (base §6): one request for the titles `Boss` and `Guide:Bossing Ladder` with content. Fail when the Boss text lacks `==List of bosses==` or has fewer than 40 table rows (`\n|-`), or when the ladder text has fewer than six level-2 headings containing "tier". Task 13 replaces these two checks with the parsers.
9. `money-making`: `bucketAll` over `bucket('money_making_guide').select('page_name','value')`; `value` to a number; rows without a finite number dropped; fail under 300 rows.
10. `combat-achievements`: `bucketAll` over `bucket('combat_achievement').select('name','tier','monster','id')`; rows need a string `name` and `tier`; fail under 500 rows.
11. `DATASETS` gains the six definitions with the ttl of 5.11. `main/index.js` already asks for every dataset at start, so nothing else is needed for the first download.
12. Error messages name the host and the reason. They never quote wiki text.
13. The Settings view labels the datasets: Wiki gear tables, Item names, Monsters, Boss requirements, Money making guides, Combat Achievements.

**Tests to write first** (every loader runs against a fake `http` whose `getJson` answers from a table of URL → answer and records the URLs)
- `registry: a loader receives the last good value as previous` — `null` on the first load, the first value on the second.
- `registry: a definition with client 'wiki' gets the wiki client, the others the shared one` — two fake clients; and without `wikiHttp` both kinds get `http`.
- `registry: the six wiki datasets never have two requests in flight` — a real `createHttp` with `maxConcurrent: 1` over a fake `fetch` that counts overlapping calls, all six loaders started at once on small fixture answers → the highest overlap is 1.
- `registry: the ten datasets and their refresh intervals` — pin names, ttl and which six carry `client: 'wiki'`.
- `api: loadFirstValid takes the first answer that validates and names the hosts that failed` (the stage 1 tests of that function move with it and keep passing).
- `shell: no file under src/main/wiki imports ./index.js` — added to `test/main/wiki/index.test.js` as a scan of the folder's import lines.
- `api: bucketUrl encodes the query`.
- `api: bucketAll stops at the first short page` — pages of 5000, 5000, 1900 → three requests with offsets 0, 5000, 10000 and 11,900 rows.
- `api: bucketAll fails on an error field, on a missing bucket array and after maxPages`.
- `api: pagesUrl asks for content or for revisions only`.
- `api: fetchPages sends 50 titles per request, in order` — 120 titles → 3 requests.
- `api: fetchPages maps a redirect back to the requested title` — "Pay-to-play melee training" answered as "Pay-to-play Melee training".
- `api: fetchPages marks a missing page and fails on a continue key`.
- `gear-tables: the first load fetches the bucket and every page` — three golden pages; the value has them `aligned: true` with their tables.
- `gear-tables: an unchanged day costs the bucket and the revision check only` — same revids → no request with `rvprop=content`.
- `gear-tables: only a page whose revision changed is fetched again`.
- `gear-tables: an answer without revid fetches every page` (§20.2).
- `gear-tables: new bucket rows with an unchanged revision are aligned without a content request`.
- `gear-tables: a page that stops aligning keeps its last good pair and is marked stale`.
- `gear-tables: a page that never aligned is stored without wikitext`.
- `gear-tables: a page that left the bucket leaves the value`.
- `gear-tables: an error field, too few tables or too few aligned pages fail the load` — with small `limits`.
- `gear-tables: DEFAULT_LIMITS are the ones of this plan` — 300 tables, 100 pages, 5%, 100 aligned.
- `item-index: pages until a short page and normalises` — fixture rows split over three fake pages with `limits.pageSize` 700 (the slice has 1,805 rows since task 15: 700 + 700 + 405; it had 1,790 after task 5).
- `item-index: fails without the anchors, with too few rows, on an error field`; `… DEFAULT_LIMITS are the ones of §3.3`.
- `monsters: cleans categories` — `["Vampyres'"`UNIQ--ref-0000-QINU`"'"]` → `['Vampyres']`; `['No']` → `[]`; two categories kept.
- `monsters: keeps known masters in lower case` — `['Mortimer', 'mortimer', 'Konar quo Maten', 'None']` → `['mortimer', 'konar']` without duplicates.
- `monsters: reads attributes from the bucket` — the fixture's Vorkath rows → `['dragon', 'undead', 'fiery']`, `attributesFrom 'bucket'`.
- `monsters: falls back to the calculator file when the bucket refuses the field` — first answer `{ error }`, second without `attribute`, then `monsters.json` → Vorkath has `dragon` and `undead`, `attributesFrom 'dpsCalc'`.
- `monsters: keeps attributes null when the calculator file fails too`.
- `mergeAttributes: matches by name and version, then by name`.
- `boss-pages: one request for both titles`; `… a Boss page without its tables fails`.
- `money-making: values are numbers and bad rows are dropped`; `combat-achievements: rows are reduced to name, tier, monster`.
- `settings view: lists the six new datasets by their labels`.

**Acceptance.** The three checks. The fresh smoke pass still prints `SMOKE OK` with ten datasets that cannot be downloaded.

**Commit.** `feat: add the wiki datasets for gear tables, items, monsters and bosses`

---

### Task 9 — Conditions, weapon facts and activity assembly

**Files**
- Create: `src/shared/setup/conditions.js`, `src/shared/setup/context.js`, `src/shared/setup/weapons.js` (without `labelHint`, which is task 10), `src/shared/setup/activity.js`
- Modify: `src/shared/bosses/monsters.js` (exports `monsterVersion`, 5.11); `test/shared/setup/data.js` (adds `groups()`, `conditionIndex()`, `monsterRows()`, `activity(title)` — an activity of kind `boss` built from one golden page; `syntheticActivity(slots, { style, tabLabel })`: an activity with one table variant built through `buildActivity` from a hand-written parsed page, where `slots` maps a gear slot to rows of wiki names, each row written like a cell: `"A / B > C + D"`; `contextFor(account)`: a SetupContext over the fixtures, with whatever of class index, weapon order and staff order exists at that task; and `callFor(activity, variant, { onTask, category, taskName })`: a SetupCall whose `kcOf` answers `null`)
- Test: `test/shared/setup/conditions.test.js`, `test/shared/setup/context.test.js`, `test/shared/setup/weapons.test.js`, `test/shared/setup/activity.test.js`

**The helpers of `data.js` as built** (later tasks use them):
- `tables()` → the six curated tables read from `src/shared/data` (frozen); `groups()`, `conditionIndex()`, `monsterRows()`, `slayerCategories()`, `prices()` (`{ [id]: { high, low } }`), `activityEnv()` → the `env` of `buildActivity` over the slices.
- `activity(title)` → frozen; id `boss:<slug of the title without "/Strategies">`; its monsters are the rows of the monster slice whose page is that subject, as `{ name, version, page }` (two for Vorkath, none for One-defence pure).
- `syntheticPage(slots, { style, tabLabel })` → a new, unfrozen ParsedPage "Synthetic" with one table variant `Synthetic#g0`; a test adds inventories or loadouts to it before it calls `buildActivity`. `syntheticActivity(slots, { style, tabLabel }, env = activityEnv())` → the frozen Activity `boss:synthetic` built from it, with no monsters. A row is written like a cell: `" + "` starts a part, `" > "` a tier, `" / "` an alternative (the signs between spaces); behind a name `[text]` is a footnote and `{text}` a remark; a row `"text: None"` is a cell without an item. Row k of a list is wiki row k + 1.
- `contextFor(account, more = {})` → `createSetupContext` over the slices, with the inline Dharok set of `itemSets()`; `more` replaces fields of the input (other monsters, a weapon order). `callFor(activity, variant, { onTask = false, category = null, taskName = null })`.

**Interfaces**
- Consumes: contracts 5.4, 5.5, 5.6, 5.8.
- Produces: contract 5.9 for `conditions.js`, `activity.js`, and `weaponFacts`, `ammoKindOf`, `ammoFits`, `gearClass` of `weapons.js`; `createSetupContext` and `reqContext` of 5.10 (`context.js`). The context is created here, before selection exists, because `evaluateCondition` already takes the pair `(ctx, call)`; until tasks 10 and 12 it is built with `weaponOrder`, `staffOrder` and `classIndex` `null`.

**Behaviour — condition index and sets (§7.1, §7.2)**
1. `buildConditionIndex`: a row's ids are every equipment id whose name is in `items`, whatever its version (`index.equipmentIdsOfName`); with `withAliases`, also every id whose alias chain ends at one of them (`index.aliasesOf`). The names are `equipment.json` names and are never looked up with `idsOfName`. `rowsOf(id)` answers for the id itself, not for its family, with one exception (D26): an id that has neither an own equipment row nor an alias answers with the rows of `index.pageBaseId(id)`, so that "Elite void top (l) (broken)" (33480) is a Void piece like the Elite void top. Sets are resolved the same way, with aliases when the row that asks for the set says `withAliases` (5.6); `setOf(id)` names the set an id is a piece of, by the same rule, and `setWeaponOf(id)` the set whose weapon it is. As built: the ids of a piece group also hold the copies of their item pages that have neither a row nor an alias (33476, 33478, 33480 and 33482 in the body group of `void`), because `setStatus` looks a group up in the bank by its ids: the edge bank's 33480 is then found, as broken, instead of not being seen at all.
2. `setStatus(set, ownership, combatClass)`: a piece group is satisfied by a found item that is not broken and not marked unusable; an uncharged one counts. The helm group of `void` uses the list of the variant's class (`melee`, `ranged`, `magic`) and every helm for `mixed` and `null`. `missing` holds the first name of each unsatisfied group. `complete` is false when the bank is unknown, and `missing` is then empty: nothing is called missing in a bank that was not looked at.

**Behaviour — conditions from text (§7.3)**
3. `conditionsFromText` returns exactly one condition per note or annotation, by the first matching row, matching whole words without regard to case:
   0. (added) a text that begins with one of the signs `/`, `+`, `>`, `&` stays `text`: it is the rest of its cell written in words ("/ None if using a two-handed weapon" on an Unholy book, "/ See Melee"; 21 of the 3,320 notes and remarks of the saved tables), not a word about the item before it;
   1. the word "task" (or "tasks") together with one of on, while, when, if, only, assigned; or "task only" → `{ t: 'onTask' }`, with `category` set to the one Slayer category the text names (a category of `env.categories` that occurs in the text, also without its final "s"; a longer category is looked for first and taken out, and "Bosses" is no monster), else to `env.category`, else left out. A text that names **several** categories names none ("Only on a blue dragon, zombie, or Vorkath slayer task" lists the tasks of Vorkath itself; with only the longest one kept, an account on a Zombies task would be told its task does not match);
   2. "full void", "full elite void", "full Void Knight equipment", "full set of Void" → `setComplete` `void`;
   3. "full crystal", "full set of crystal armour", "crystal set" → `all` of `setComplete` `crystal` and `withWeapon` with the ids of Bow of faerdhinen and Crystal bow (`env.resolve`; the set alone when neither resolves);
   4. "full Dharok" → `setComplete` `dharok`;
   5. "full tier-5 Shayzien", "full Shayzien" → `setComplete` `shayzien5`;
   6. "if using X", "only with X", "only when using X", "only if bringing X", where X runs to the next full stop or the end and is read as a **list of alternatives** separated by commas, slashes and the word "or". Each alternative, without a leading "a", "an" or "the", must be a weapon: a name of the same table's weapon lists (`env.namesOnTable`) → its ids; "crossbow(s)" → `category: ['Crossbow']`; "bow(s)" → `category: ['Bow']`; "one-handed" or "1-handed" (weapon) → `hands: 1`; "two-handed" or "2-handed" (weapon) → `hands: 2`; "blowpipe" → the ids of Toxic blowpipe; any other name of more than one word that `env.resolve` reads as a weapon (`slotOk`) → its ids (a single word is not looked up: "a staff", "a scythe" and "a harpoon" are kinds of weapons in a note, and each is also the name of one plain item). The condition is one `withWeapon` with the union of the ids and of the categories, and `hands` when one number of hands is named. When an alternative is no weapon, or both numbers of hands are named, the row does not match and the text falls through;
   7. "Elite Kourend" → `{ t: 'diary', area: 'Kourend & Kebos', tier: 'elite' }`;
   8. anything else → `{ t: 'text', text }`.
   Each carries its `source` (`footnote` or `annotation`) and the `text` it came from, whichever row matched. `SKIP_CONDITION` and `NOTE_WIKI` quote that text. A condition from the condition table (source `table`) or from a label rule (source `label`) has no `text`, and no sentence that quotes a wiki note is ever made from it (task 11, decision table).

   *Why rows 1 to 6 are narrower than §7.3 writes them (measured on the 155 saved pages with the full item data, 2026-10-13).* A condition that is `unmet` takes an item out of a setup with a stated reason, so a note is read into one only where it says so of the item it stands on; in doubt it stays `text`, which is shown and never evaluated.
   - **Rows 1 to 5 look at the item (`env.item`).** Row 1 matches only on task headgear (condition rows 1 and 2), rows 2 to 5 only on an item of that set (a piece, or a bow of the crystal set). `buildActivity` says what the item is; a caller that does not (the unit tests of this function) gets the plain reading of the words. The words of row 1 match 179 notes and remarks; 149 stand on a Slayer helmet or Black mask and 30 (13 distinct texts) on another item. Of those 13 texts five state a task condition for their item (a Bracelet of slaughter "on task", an Eye of Ayak "While on slayer task") and eight do not: "Downgrade to an amulet of glory if bringing a Slayer helmet (i) on task." on an amulet, the Vorkath footnote of the Slayer helmet (i), which the wiki also puts on Salve amulet (e) and Amulet of torture, and two that say the opposite ("With bloodmoon set effect, when fighting off-task" on a Blood Moon helm, "With set effect, off-task. On a slayer task, …" on a Dual macuahuitl). Read plainly, each of the eight would give `SKIP_NOT_ON_TASK` ("only works on a Slayer task") for an item that works without one. The five that are lost stay wiki notes on their items; none of them stands on a boss page. The words of rows 2 to 5 match 213 notes; 4 (3 distinct texts) stand on an item outside the set: "Quiver or Crystal set" on an Unholy blessing (K'ril Tsutsaroth), "With full void in all styles" on a Twisted bow, and "Blowpipe outperforms full crystal + bow of Faerdhinen setup only with …" on a Toxic blowpipe.
   - **Row 6 reads the whole list.** With X cut at the first comma and searched for one keyword, "Only when using bow of Faerdhinen, toxic blowpipe, or Dizana's quiver" (a blessing at the Alchemical Hydra) asked for a bow and skipped the blessing for an account with a blowpipe, and "if using twisted bow or magic shortbow (i)" asked for a Twisted bow. Read as a list, 171 notes and remarks become a `withWeapon` condition (51 distinct texts, every one checked by eye) and 185 that hold the words stay `text` ("If using a slash weapon", "If using the Serpentine helm, antipoisons are not needed …", "If using Voidwaker/Claws").
   - Not derived, on purpose: "off-task" and "if not using …" (no row matches them), "if using a 1H weapon" (4 remarks on defenders; the shield is left out with a two-handed weapon anyway).

**Behaviour — evaluation (§7.4)**
4. `evaluateCondition(cond, ctx, call, state)` (the pair of 5.10, and the walk's own state):
   - `onTask`: `call.taskCtx.onTask` `'unknown'` → `unknown`; `false` → `unmet`. `true` → `met`, except when the condition names a `category`, `call.taskCtx.category` is known, and the two differ after lower-casing and dropping a final "s" on either side: then `unmet` (a note "Only on a Wyrm slayer task" is not met by a Blue dragons task). When either of the two is not known the answer stays `met`: the boss's own task match is then all there is.
   - `setComplete`: bank unknown → `unknown`; else `state.sets[set].complete`. When the state holds no status for the set (a caller outside the slot walk, such as the Recommended view), it is worked out with `setStatus` for the class of `call.variant`; a set the table does not have → `unknown`.
   - `withWeapon`: no weapon picked (`state.weapon` is `null`) → `unknown`; else `met` when the weapon's id is in `anyOf` (by family), or its row's category is in `category`, or its hands equal `hands`; else `unmet`.
   - `targetAttribute`: `state.wikiListed` → `met`; `ctx.monstersOf(call.activity)` empty, or a row with `attributes: null` → `unknown`; every row has it → `met`; none has it → `unmet`; some → `unknown`.
   - `location: wilderness`: `met` when `state.wikiListed`, or `call.wilderness`, or the weapon lists of `call.variant` (`weapon` and `twoHanded`, not `special`) hold an item of condition row 8; else `unmet`. Any other area → `unknown` (the table has none).
   - `quest`, `skill`, `diary`, `unlock`: the status of `evaluateReq` with `reqContext(ctx, call)`.
   - `any`, `all`, `not`: three-valued, as in task 2 (`not` swaps `met` and `unmet`).
   - `text`: `unknown`.

**Behaviour — weapon facts (§8.5, §8.6)**
5. `weaponFacts(row)`: `cls` is `ranged` for the categories Bow, Crossbow, Thrown, Chinchompas, Salamander; `magic` for Staff, Powered Staff, Bladed Staff when the magic attack bonus is above 0 and at least a quarter of the highest of stab, slash, crush; else `melee`. `twoHanded` is `row.isTwoHanded === true`. `takes`, by the first that applies (the name before the category, because `equipment.json` files Light and Heavy ballista under Crossbow and Eclipse atlatl under Bow): name contains "ballista" → `javelin`; name contains "atlatl" → `atlatlDart`; name starts with "Bow of Faerdhinen", "Crystal bow", "Craw's bow" or "Webweaver bow" → `null`; category Bow → `arrow`; category Crossbow → `bolt`, or `boltRack` when the name starts with "Karil's crossbow"; else `null`. The four bows make their own arrows and leave the ammo slot free; §8.6 does not except them, and with "category Bow → arrow" an account with a Bow of Faerdhinen would be given arrows as "Ammunition for Bow of Faerdhinen". The wiki's own notes are the source: a blessing "If using Craw's bow/Webweaver bow/Bow of Faerdhinen" (`Venenatis/Strategies`) and "Only if bringing a bow of Faerdhinen, toxic blowpipe, or crystal bow." (`Tombs of Amascut/Strategies`). The list is one constant in `weapons.js`.
6. `ammoKindOf(row)` for an ammo-slot row, by its name in lower case: contains "blessing" → `blessing`; equals "bolt rack" → `boltRack`; contains "bolt" → `bolt`; contains "arrow" → `arrow`; contains "javelin" → `javelin`; equals "atlatl dart" → `atlatlDart`; else `other`. `ammoFits(ammoRow, weaponRow)` is `weaponFacts(weaponRow).takes === ammoKindOf(ammoRow)`.
7. `gearClass(row)`: the largest of melee = highest of stab, slash, crush attack plus strength bonus; ranged = ranged attack plus ranged strength; magic = magic attack plus ten times magic damage (`bonuses.magic_str` as the file holds it: 50 for the Occult necklace's 5%). `null` when the largest is 0 or less; on a tie, the first of melee, ranged, magic.

**Behaviour — activity (§4, §5.1 steps 10 to 12, §8.2)**
8. `buildActivity` resolves every gear alternative with `resolveName(index, groups, wikiName, slot)` and every inventory, rune and worn-loadout name with slot `null`.
9. An alternative's `conditions` are: one condition per note and per annotation (rule 3; the notes first, then the annotations), plus the condition of every condition-table row that applies to every **wearable** id of `ref.itemIds` (source `table`, with the row's `sourceUrl`). An id is wearable when `index.equipmentFor(id)` gives a row. The other ids take no row away: "Dharok's platebody" is also the item name of the Last Man Standing copy 25515, which stands on a page of its own, has no equipment row and can be in no bank; with "every id" the four Dharok's names and the three crystal names would have no set condition of their own (209 alternatives of the saved tables), and a broken Dharok's piece would be reported as broken before its set is judged. The same ids decide `env.item` of rule 3: `taskHeadgear` when every wearable id is task headgear, and a set when every wearable id is a piece or the weapon of it. Two or more `onTask` conditions collapse into one: the one that has a `text` is kept (of several with a text, one that names a `category`, else the first), at its own place in the list. These are the alternative's **own** conditions: they hold whichever copy is held, so selection can judge them before it looks anything up in the bank (task 11). Conditions that depend on which copy is held (a row that covers only some ids of the ref) are read at selection time from `rowsOf(ownedId)`. A note and a table row that both give `setComplete` for one set both stay (the Void ranger helm of Vorkath has two): only task conditions collapse.
10. `combatClass`: the classes of the row-1 alternatives of the `weapon` and `twoHanded` lists that resolve to weapons (`weaponFacts` of the display id's row). One class → that class; several → `mixed`; none → `null`. An example variant takes the class of its loadout's worn weapon, else `null`.
11. `multiStyle`: three or more cells of the worn-slot lists (all lists except `special`) have more than one part.
12. `special`: the tab label or the style contains one of `variantRules.specialWords` as a whole word, without regard to case.
13. `requires`: for every enabled rule of `variantRules.requires` one of whose words is a whole word of the tab label or the style, its requirement as a condition with `source: 'label'`.
14. An inventory cell of kind `item` whose name resolves to `text` becomes `kind: 'unresolved'` and keeps that text ref (its `wikiName` is what the wiki wrote); a cell the parser already called unresolved has `ref: null`. A `{{MinPrice}}` cell's `clsMembers` is the union of the ids of its names, ascending; a cell of a named class keeps `clsMembers: []` (the class index fills it in task 12). On the saved pages 8,001 of the 8,012 item cells resolve; the 11 that do not are "Coins 10000" (6), "Adamant bar" (3), "Cannonball" and "Dwarven rock cake (cool)". No unresolved cell has an anchor that would resolve instead.
15. The activity has `wikiPages` (`title`, `role`, `revid`, `fetchedAt` = `checkedAt`, `stale`), the variants of all its pages in page order, `extras`, and `unresolved`: the distinct wiki names of its gear tables that stayed `text`. It is plain JSON: no `Map`, no `Set`, no function.

**Tests to write first**
- `conditionIndex: Slayer helmet (i) is task headgear in every version` — ids 11865 and 26674; `… a recolour reaches the row through its alias` (inline alias).
- `conditionIndex: Salve amulet(ei) is a salve; Void ranger helm is a void piece; Crystal helm a crystal piece`.
- `conditionIndex: rows and sets are resolved by equipment name` — every item name of the real table gives at least one id through `equipmentIdsOfName`; a planted wiki-only spelling ("Ring of suffering (ri)") gives none.
- `conditionIndex: an id without a row or an alias has the rows of its page` — `rowsOf(33480)` holds condition row 4 and `setOf(33480) === 'void'`.
- `conditionsFromText: a condition from a note carries the note's text, whichever row matched` — "Only on a slayer task" → `onTask` with that `text`; "Set to crush" → `text` condition with it.
- `conditionsFromText` — one case per row: "Only on a slayer task" and "(on task)" and "task only" → `onTask`; "Only on a Wyrm slayer task" with `env.categories` holding `Wyrms` → `category 'Wyrms'`; "Requires full Void Knight equipment" → void; "Only with full crystal" → crystal with the bow; "full Dharok" ; "full Shayzien"; "if using a crossbow" → category Crossbow; "only with Twisted bow" → its ids; "only if bringing a two-handed weapon" → `hands 2`; "Elite Kourend" → diary; "Set to crush" → `text`.
- `conditionsFromText: the first matching row wins` — "full void, only on task" → `onTask`.
- `setStatus: the late bank has void for every class`; `… void without a helm of the variant's class is incomplete` — late bank without id 11664: `ranged` → incomplete with `missing ['Void ranger helm']`, `melee` → complete, `mixed` → complete.
- `setStatus: a broken piece does not count` — the melee helm replaced by id 20481.
- `setStatus: an inactive crystal piece counts` — id 23973.
- `setStatus: is incomplete while the bank is unknown`.
- `setStatus: the edge bank has no complete set` — `dharok`: incomplete, the broken platebody (4896) does not count, `missing` names Dharok's platebody, Dharok's platelegs and Dharok's greataxe; `shayzien5`: incomplete, `missing` names the boots and the gloves; `void`: incomplete, and the locked and broken Elite void top (33480) does not count as a top.
- `evaluateCondition` — one case per cell of the §7.4 table, among them: `onTask` with `'unknown'` → `unknown`; `withWeapon` before a weapon is picked → `unknown`; `targetAttribute` for a wiki-listed item → `met`, for Vorkath's rows and `undead` → `met`, for rows with `attributes: null` → `unknown`; `location` → never `unknown`; `text` → `unknown`.
- `evaluateCondition: an onTask condition with a category needs the task's category to match when both are known` — condition category `Wyrms`: task context `{ onTask: true, category: 'Blue Dragons' }` → `unmet`; `{ onTask: true, category: 'Wyrms' }` and `'wyrm'` → `met`; `{ onTask: true, category: null }` → `met`; a condition without a category and any task category → `met`.
- `evaluateCondition: takes the pair of 5.10` — the task context comes from `call.taskCtx`, the monsters from `ctx.monstersOf(call.activity)`, requirements through `reqContext(ctx, call)`; nothing is read from a third place.
- `context: createSetupContext adds ownership and monstersOf` — the mid account: `ctx.ownership.bankKnown`, `ctx.monstersOf(activity('Vorkath/Strategies'))` gives Vorkath's rows; an activity without monsters gives `[]`.
- `context: reqContext hands on the pool's completeness and the call's lookups` — bank only → `complete false`; bank, inventory and equipment → `true`; `kcOf` and `onTaskFor` are the call's.
- `context: imports nothing from buildSetup.js or select.js` — a scan of the import lines of `context.js` and `conditions.js`.
- `weaponFacts` — Abyssal whip: melee, one-handed, takes nothing. Toxic blowpipe: ranged, two-handed, takes nothing. Rune crossbow: takes `bolt`. Magic shortbow (i): takes `arrow`. Dharok's greataxe: melee, two-handed. Trident of the seas: magic. A Karil's crossbow row (inline): `boltRack`.
- `ammoKindOf` — Ruby bolts (e) `bolt`; Rune arrow `arrow`; Holy blessing `blessing`; Bolt rack (inline) `boltRack`.
- `gearClass` — Barrows gloves and Ava's accumulator and Occult necklace give melee, ranged, magic; Rune boots give `null` or melee as their bonuses say (pin from the row).
- `activity: Vorkath` — `#g0` is `ranged`, `#g1` is `melee`; in `#g0` the head row 1 alternative Void ranger helm has a `setComplete` void condition; in `#g1` the head row 1 alternative Slayer helmet (i) has `onTask`.
- `activity: Inferno — the dart in the ammo list has slotOk false` and the group name in the same cell is `kind 'group'`.
- `activity: Doom of Mokhaiotl` — "Eye of Ayak" in a shield list has `slotOk false`; "Autocast#Arceuus_spellbook" is `kind 'text'`.
- `activity: Free-to-play Melee training — Rune god armour resolves by slot` — its ids in the body list and in the legs list differ.
- `activity: Fortis Colosseum — multiStyle is set` on all six tables (they have 16, 17, 5, 4, 11 and 13 multi-part cells outside `special`, task 6; the threshold is three); `… "GM time" is special`.
- `activity: own conditions are those that hold for every id of the ref` — Vorkath `#g1`, head row 1: the alternative Slayer helmet (i) has one `onTask` condition; a synthetic ref that resolves to a Void piece and a non-Void item has no `setComplete` condition of its own.
- `activity: syntheticActivity builds a table variant from written rows` — `{ head: ['Black mask (i) / Shayzien helm (5)'], body: ["Dharok's platebody > Karil's leathertop"] }` → one variant whose head row 1 has two alternatives in one tier, the first with an `onTask` condition, the second with `setComplete` `shayzien5`.
- `activity: Zulrah — "Magic (Diary kill)" is special and the other three are not`.
- `activity: a label with "Barrage" requires Desert Treasure I`; `… a disabled rule adds nothing`.
- `activity: inventory cells are resolved` — Vorkath `#g0`: a `{{Cheap food}}` cell is `kind 'class'`, `cls 'food'`; an item cell has ids; a synthetic cell "Cannonballs" is `unresolved`.
- `activity: is plain JSON` — `JSON.parse(JSON.stringify(a))` equals `a`.
- `activity: the names that stay text on the 12 pages` — pin the list (it must be short and contain no real item; see §6.5). As built: "Autocast#Arceuus spellbook" and "Powered staff" on Doom of Mokhaiotl, "Gnome hat" on One-defence pure.

Added while building, for the rules this task made narrower or found (each fails when its rule is taken out):
- `conditionsFromText: "<text>" is a task condition only on task headgear` (the eight texts of rule 3); `… a text that names several categories names none`; `… a set is read only on an item of that set, when the caller can say`; `… reads a list of weapons as alternatives`; `… a single word is a weapon only when the table lists it`; `… "<text>" stays text` (thirteen texts, among them "/ None if using a two-handed weapon" and "Only when using bow of Faerdhinen, toxic blowpipe, or Dizana's quiver").
- `conditionIndex: holds every set with the ids of its piece groups`; `… gives the helm of the Void set one list per combat class`; `setStatus: a piece marked as unusable does not count`.
- `weaponFacts: a ballista takes javelins and an atlatl takes atlatl darts, whatever their category`; `… a bow that makes its own arrows takes nothing`.
- `activity: an id that cannot be worn does not take a condition away`; `… a note about a task is a condition only on task headgear` (Vorkath "Melee", the neck list); `… a note about a set is a condition only on an item of that set`; `… a note names the weapon an item is meant for`; `… a remark and the condition table collapse into one task condition`; `… the combat class comes from row 1 of the weapon lists`; `… example loadouts are resolved, and share their inventory with the variant`; `… holds the variants of all its pages in page order`; `… builds the same activity twice and changes nothing it is given`; `… builds a page that was read from the bucket alone` (R5: the conditions of the table still stand); `… builds with an item index that knows no item page` (R7).
- `context: monstersOf tells a monster from its copy on another page`.

**Acceptance.** The three checks.

**Commit.** `feat: derive conditions and assemble wiki pages into activities`

---

### Task 10 — Label hint, FILL_STAT and coverage

**Files**
- Create: `src/shared/setup/fill.js`, `src/shared/setup/coverage.js`
- Modify: `src/shared/setup/weapons.js` (adds `labelHint`, `listedWeaponRows`, `LABEL_HINT_IGNORE`), `test/shared/setup/data.js` (adds `weaponOrder()`, `staffOrder()`, and what the order is built from: `weaponTables()`, the lists of `weapon-lists.json` as `buildWeaponOrder` takes them, and `weaponIds(wikiName)`, its resolver)
- Test: `test/shared/setup/weapons.test.js`, `test/shared/setup/fill.test.js`, `test/shared/setup/coverage.test.js`

**Interfaces**
- Consumes: `weaponFacts`, `ammoKindOf`, `parseBucketCell`, `resolveName`, `createOwnership`, `tables.poweredStaffOrder`, `weapon-lists.json`.
- Produces: `labelHint`, `listedWeaponRows`, contract 5.9 for `fill.js` (with `bestAmmoStrOf` and `rankWeapons`, which the first version of the contract did not name) and `coverage.js`.

**Behaviour — label hint (§8.4)**
1. The label words are the lower-case words (`[a-z']+`) of the tab label and the style, read after every phrase of `LABEL_HINT_IGNORE` has been taken out of both (D28). The list holds one phrase, "akkha's shadow": Akkha's Shadow is a monster of the Tombs of Amascut, and the table with that style lists Tumeken's shadow, so the `shadow` rule would call the setup "written for Akkha's shadow" for every account without that staff.
2. A rule of the §8.4 table matches when its word is among the label words: `crossbow` → category Crossbow; `blowpipe` → name contains "blowpipe"; `bow`, `tbow` or `bowfa` and no word `crossbow` → category Bow; `atlatl` → name contains "atlatl"; `chin`, `chinchompa` → category Chinchompas; `scythe` → category Scythe; `shadow` → Tumeken's shadow; `bulwark` → name contains "bulwark"; `dharok` → Dharok's greataxe. Last rule: for each weapon named in the variant's weapon lists, the first word of its name when it has six letters or more and is among the label words → that weapon. The words are whole words, so the label "Chinchompas" (one table, on Kree'arra/Strategies, which lists nothing but chinchompas) is not the word `chinchompa`. Letters are counted without the apostrophe. "That weapon" is every row of `weaponRows` that has the weapon's `equipment.json` name, whatever its version.
3. `test(row)` is true when any matching rule accepts the row. `label` is the style when a matching word came from it, else the tab label.
4. The hint is `null` when no rule matches, and when no weapon of the variant's `weapon` and `twoHanded` lists passes `test`. Those weapons are the `weaponRows` the caller passes: `listedWeaponRows(variant, index)`, the equipment rows of every id of every alternative of the two lists that is an item or a group with `slotOk`.

**Behaviour — FILL_STAT (§8.5, D19)**
5. `buildWeaponOrder`: each `weapon` list and each `twoHanded` list of each table is one list. A weapon's position in a list is its best (row, tier) over **all parts** of the cells (D21): this is the amendment's method. (Selection walks the first part of a cell; the count does not, because a staff that the wiki lists as the second part of a switch cell is still placed by the wiki in that row.) Every alternative that `parseBucketCell` reads counts, also one that is named by a plain link (task 6 rule 10); the amendment's own count read the pictures of a cell only, which is why one of its five figures is 3 lower than the app's (see the test). A weapon is identified by the smallest id of its resolved ids; groups and names that resolve to nothing are skipped (the resolver answers `[]` for them). For two weapons in one list, `shared` goes up by one and the one with the lower (row, tier) goes up in `above`; equal positions add to `shared` only. `compare(a, b)` answers for any two ids by their identities and gives zeros for an unknown pair.
6. `weaponIndex(row, ammoRangedStr)`: `I = (S + 64) × √(A + 64) / T`. Melee: A is the highest of stab, slash, crush; S the strength bonus; T the speed. Ranged: A the ranged attack; S the ranged strength plus `ammoRangedStr`; T the speed minus 1. T below 1 counts as 1.
7. (D19) `env.bestAmmoStr(weaponRow)`, made by `bestAmmoStrOf(ownership, index)`: for a weapon that takes ammunition, the highest ranged strength among found ammo-slot items of that kind; for a weapon whose name contains "blowpipe", the highest ranged strength among found weapon-slot items whose name ends with " dart" (a dart is a thrown weapon; the Atlatl dart is an ammo-slot item and is not one); otherwise 0.
8. `fillWeapon(rows, env)`, rows being the found candidates the caller already filtered:
   - If any row is melee or ranged, only those compete. A beats B when `compare` says they share at least three lists and A is above B more often than B above A; when they share fewer than three lists or are level, A beats B when its index is higher. The winner is the row that beats the most others; ties go to the higher index, then the lower id. `basis` is `wikiOrder` when the winner beats the runner-up through the list count (params `other` = the runner-up's name, `lists` = how often the winner is above it) and `index` otherwise (params `cls`, `a`, `s`, `t` of the winner). With one candidate the basis is `index`.
   - Otherwise the rows are magic weapons: first those of `wildernessFirst` when `env.wilderness` (the higher magic attack first); then by rank in the powered-staff order; then other rows of category Powered Staff by magic attack; then the rest by magic damage, then magic attack; ties to the lower id. `basis` is `magicOrder`.
   - `others` are the next two rows by the same ranking. `rankWeapons(rows, env)` gives the whole ranking; `fillWeapon` is its head.
9. `fillSlot(slot, rows, env)` compares the rows that are worn in `slot` by, for `env.cls` melee: strength bonus, the attack bonus of the picked weapon's best melee type (each row's own best type when no weapon is picked), prayer, the sum of the defence bonuses; ranged: ranged strength, ranged attack, prayer, defences; magic: magic damage, magic attack, prayer, defences; no class: prayer, defences. Ties go to the lower id. It returns `null` when the best row has no value above 0 in any of them. `metric` names a component ("strength bonus", "ranged strength", "magic damage", "attack bonus", "ranged attack", "magic attack", "prayer bonus", "defence") in which no competing row has more than the row returned, because the sentence made of it says "Highest … found in your synced bank": the first component in which the best row is above 0 and leads; when it leads in none (it stands first only for having no penalty: a Mirror shield before a Rune kiteshield with ranged attack −3), the first component in which any row is above 0, and the row returned is then the one with the most of it (added in task 11; before, the metric was the best row's first value above 0, which made "Highest prayer bonus (3)" of a Helm of Neitiznot next to a Proselyte sallet with 4). `value` is its value as the game shows it: `equipment.json` holds magic damage in tenths of a percent, so an Occult necklace's 50 is given as 5.

**Behaviour — coverage (§8.2)**
10. `q`, `WEIGHTS`, `Q_FILL`, `SPECIAL_PENALTY` as in 5.9; these four are the only place the numbers stand.
11. `coverageOf(picks, listedSlots, twoHanded)`: `picks` is `{ [wornSlot]: pick | null }` with the `pick` of each `SlotBank` (`wikiRow` `null` for a fill). `listedSlots` are the worn slots the table has a list for (`weapon` when it has a `weapon` or a `twoHanded` list; the name `twoHanded` is read as `weapon`); `shield` is left out when `twoHanded`. `coverage = Σ w·value / Σ w`, where a wiki pick's value is `q(row, tier)`, a fill pick's is `Q_FILL`, an empty slot's is 0. `filled` counts wiki picks; `listed` the slots counted. No listed slot → coverage 0.
12. `orderVariants(summaries)` sorts the summaries of kind `table`: those with a requirement that is `unmet` after all others; then by `coverage − SPECIAL_PENALTY·special` descending; then by the weapon's wiki row ascending (a fill or no weapon last); then by wiki order. Summaries of kind `example` follow in wiki order. With `coverage: null` everywhere (bank unknown) the order is: requirement not unmet first, not special first, wiki order.

**Tests to write first**
- `labelHint: Vorkath "Ranged (crossbow)"` — the hint exists; it accepts Rune crossbow, Dragon hunter crossbow and Armadyl crossbow and rejects Toxic blowpipe and Bow of faerdhinen; `label` is `Ranged (crossbow)`.
- `labelHint: "bow" does not match when the label says crossbow`.
- `labelHint: the first long word of a listed weapon` — a synthetic variant labelled "Scythe" listing Scythe of vitur.
- `labelHint: is null when no listed weapon matches` — a label "Crossbow" over a list without crossbows; `… is null for "Melee"`.
- `labelHint: "Akkha's shadow" gives no hint` — the Tombs of Amascut entry of `weapon-lists.json` with that style → `null`, although its list holds Tumeken's shadow; a label "Tumeken's shadow" over the same list still gives a hint that accepts only that staff.
- `labelHint: fires on exactly these tables` — for every entry of `weapon-lists.json`, a variant made of its `tabLabel`, `style` and lists; the test holds the list of entries (`page_name`, tab label, style) for which the hint is not `null`. Measured on the saved data with a reference script on 2026-10-13, the hint fires on 21 of the 435 tables before the ignore list and on these 20 after it:

  | Page | Tab label | Style |
  | --- | --- | --- |
  | Pay-to-play Prayer training | Dinh's bulwark | Dinh's bulwark |
  | Slayer training | Melee (Hallowfell) | Melee |
  | Hunter training | Dinh's bulwark (low-risk) | Dinh's bulwark |
  | TzHaar Fight Cave/Strategies | Ranged (Atlatl) | Ranged (Atlatl) |
  | King Black Dragon/Strategies | Twisted Bow / Bowfa | Ranged |
  | King Black Dragon/Strategies | Crossbow & shield | Crossbow |
  | Kree'arra/Strategies | Tumeken's Shadow | Magic |
  | Kree'arra/Strategies | Tbow / Bowfa | Tbow / Bowfa |
  | Abyssal Sire/Strategies | Magic - Tumeken's Shadow | Phase 2 Magic |
  | Maniacal monkey/Strategies | Melee | Melee with Hallowfell |
  | Giant Mole/Strategies | Melee (Dharok's) | Dharok's |
  | Vorkath/Strategies | Ranged | Ranged (crossbow) |
  | Sarachnis/Strategies | Magic (Tumeken's shadow) | Magic |
  | Slayer task/Dust devils | Melee (Hallowfell) | Melee |
  | Slayer task/Jellies | Ranged (Venator bow) | Ranged |
  | Adamant dragon/Strategies | Magic - Tumeken's Shadow | Magic - Tumeken's Shadow |
  | The Leviathan/Strategies | Mage (Tumeken's shadow) | Magic |
  | Gemstone Crab/Strategies | Dharok's | Melee (Dharok's) |
  | Gemstone Crab/Strategies | Atlatl | Ranged (Atlatl) |
  | Chaos Temple (church)/Strategies | Dinh's bulwark | Dinh's bulwark |

  The reference script matched names against `equipment.json` names, not through the item index, so the implementation may differ by an entry. Every difference from this table is named in the task report with the rule that caused it, and the list the test pins is the one a person has looked at: a new entry is a table where a false `LABEL_MISMATCH` could appear.

  Measured with the implementation in task 10 (names through the item index, rows from `listedWeaponRows`): the same 20 tables, no difference. On 18 of them every listed weapon is one the label asks for, so the hint changes nothing there. It rejects a listed weapon on two: Hunter training "Dinh's bulwark (low-risk)" (Magic shortbow) and Vorkath/Strategies "Ranged (crossbow)" (Toxic blowpipe, Bow of Faerdhinen).
- `weaponIndex: the ten figures of §8.5` — rounded to one decimal: Abyssal whip 441.0; Osmumten's fang 434.2; Zamorakian hasta 424.2; Dragon scimitar 372.0; Dharok's greataxe 312.0; Dragon dagger 265.1; Granite maul 246.0; Toxic blowpipe with 26 (rune dart) 533.2; Magic shortbow (i) with 55 (amethyst arrow) 467.7; Rune crossbow with 100 (broad bolts) 407.0. Add the names to `setup-extra-names.json` and re-cut if a row is missing.
- `weaponOrder: reproduces the powered-staff counts of §8.5` — pinned exactly, on the frozen `weapon-lists.json`, in two readings. (a) Counting the pictures of a cell, as the amendment did (the test takes the plain links out of the cells): Tumeken's shadow above Eye of Ayak 25 to 3 (41 shared lists); Eye of Ayak above Sanguinesti staff 42 to 0 (45 shared); Sanguinesti staff above Trident of the swamp 32 to 0 (46 shared); Trident of the swamp above Trident of the seas 24 to 1 (26 shared); Trident of the seas above Warped sceptre 15 to 0 (15 shared). These are the amendment's own figures. (b) The order the app builds (`weaponOrder()`), which reads every alternative of `parseBucketCell`: 25 to 3 (41), 42 to 0 (45), **35 to 0 (49)**, 24 to 1 (**29**), 15 to 0 (15). The difference is three cells that name the Trident of the Swamp by a plain link next to the Trident of the Seas (`…Trident of the Seas]]/[[Trident of the Swamp|swamp]]`: row 4 of Rune dragon "Magic", row 3 of Adamant dragon "Magic", row 4 of Frost dragon "Magic"); each of the three lists places a Sanguinesti staff above the two tridents (a row above on the first two pages, a tier earlier in the same row on the third), and in each the two tridents stand in the same tier. Measured in task 10; the first version of this line expected (a) from the app's order, which held only for the reference tokenizer (it lost such links, task 6). No tolerance applies to the fixture. In the dry run (task 19), which runs on whatever copy of the data it is given, the figures to compare with are those of (b), with a tolerance of 3 per count and the direction unchanged.
- `weaponOrder: counts a weapon that stands in a later part of a cell` — a synthetic list whose row 1 is "A + B" and whose row 2 is "C": B is above C once. (With first parts only, the five counts above come out as 24 to 2, 37 to 0, 30 to 0, 23 to 1 and 14 to 0.)
- `weaponOrder: an unknown pair shares nothing`.
- `fillWeapon: one candidate is chosen by the index`.
- `fillWeapon: the wiki order decides between weapons that share three lists` — pin `compare` for Abyssal whip and Dragon scimitar from the fixture, and the basis that follows.
- `fillWeapon: the ranking of the mid bank's weapons` and `… of the late bank's weapons` — pin the full order of the found melee and ranged weapons of each bank as the function gives it, with the pair counts that decided it in comments. These two lists are judgement material (§21): put them in the task report. As measured in task 10 (the tests also pin the order within each combat class, which is what selection asks for). Mid, all nine: Toxic blowpipe, Magic shortbow (i), Abyssal whip, Rune crossbow, Dragon scimitar, Rune dart, Dharok's greataxe, Dragon dagger, Granite maul; ranged only: Toxic blowpipe, Rune crossbow, Magic shortbow (i), Rune dart. Late, all seventeen: Bow of Faerdhinen, Dragon hunter crossbow, Bandos godsword, Scythe of Vitur, Dragon hunter lance, Ghrazi rapier, Voidwaker, Toxic blowpipe, Twisted bow, Osmumten's fang, Abyssal whip, Emberlight, Dragon claws, Dragon warhammer, Arclight, Dragon pickaxe, Crystal axe; ranged only: Twisted bow, Toxic blowpipe, Dragon hunter crossbow, Bow of Faerdhinen; melee only: Bandos godsword, Scythe of Vitur, Dragon hunter lance, Ghrazi rapier, Osmumten's fang, Voidwaker, Emberlight, Abyssal whip, Dragon claws, Dragon warhammer, Arclight, Dragon pickaxe, Crystal axe. Two results a person should look at: over both classes the Bow of Faerdhinen comes first although every other ranged weapon beats it on the wiki's lists (its index beats all thirteen melee weapons), and among the melee weapons the Bandos godsword comes before the Scythe of Vitur (the wiki's weapon lists do not name the godsword, so only its index speaks, and both beat eleven others).
- `fillWeapon: magic weapons compete only when no melee or ranged weapon is found` and `… follow the powered-staff order` — Tumeken's shadow before Sanguinesti staff before Trident of the seas.
- `fillWeapon: a Wilderness sceptre comes first only when env.wilderness`.
- `fillWeapon: others are the next two`.
- `bestAmmoStr: darts count for a blowpipe, arrows for a bow, nothing for a whip`.
- `fillSlot: melee compares strength first` — two hand-slot rows from the fixture; `… returns null when nothing has a positive value`; `… names the metric that decided`.
- `coverage: q` — `q(1,1) = 1`, `q(2,1) = 0.8`, `q(1,2) = 0.95`, `q(5,1) = 0.2`, `q(6,1) = 0.1`, `q(5,3) = 0.1`.
- `coverage: a worked example` — eleven listed slots, weapon at row 2 and head at row 1, the rest empty: `(3·0.8 + 1) / 12 = 0.2833`, `filled 2`, `listed 11`.
- `coverage: a two-handed weapon leaves the shield out` — the same picks: `3.4 / 11`, `listed 10`.
- `coverage: a fill counts 0.05 and is not filled`.
- `orderVariants: a special variant loses 0.15`; `… an unmet requirement sorts last, an unknown one does not`; `… ties go to the better weapon row, then to wiki order`; `… example variants come last`; `… without coverage the wiki order holds`.

**Acceptance.** The three checks. The report contains the two weapon rankings.

**Commit.** `feat: add the label hint, FILL_STAT and coverage`

---

### Task 11 — Bank-mode selection and the default variant

**Files**
- Create: `src/shared/setup/select.js`, `src/shared/setup/buildSetup.js`
- Modify: `test/shared/setup/data.js` (`contextFor(account)` now passes the weapon order and the staff order of task 10; adds `variantNamed(activity, label)`, the first variant with that label, and `setupFor(title, variantLabel, bankName, { onTask = false, mode = 'bank' } = {})`, the `SetupResult` of one variant of a golden page for one of the four banks, the task named after the activity when `onTask` is `true`), `test/shared/setup/context.test.js` (the two orders are no longer `null` in `contextFor`)
- Modify (outside the first list of this task, found while building it): `src/shared/setup/fill.js` and `test/shared/setup/fill.test.js`: `fillSlot` names a bonus the row leads in (task 10 rule 9, contract 5.9). The sentence of `FILL_STAT` says "Highest … found in your synced bank", and with the metric of task 10 it said so of a helm that another found helm beat.
- Test: `test/shared/setup/select.test.js`, `test/shared/setup/buildSetup.test.js`, `test/shared/setup/golden.test.js`, `test/shared/setup/invariants.test.js`

**Interfaces**
- Consumes: everything of 5.3 to 5.9, and `createSetupContext` and `reqContext` of task 9.
- Produces: `selectSlots`, `summariseVariants`, `defaultVariantId`, `readinessVariantId`, `buildSetup` for mode `bank` (slots, special, notes, blockers; `inventories: []` and `loadouts: []` until task 12), `checkSetup` for the worn-gear rules. Until task 12 `createSetupContext` is called with `classIndex: null` and mode `recommended` throws a `RangeError`.
- Every function takes the pair `(ctx, call)` of 5.10. The variant is `call.variant`, the task context `call.taskCtx`, the activity's monsters `ctx.monstersOf(call.activity)`. No function of this task has another way to learn any of them.
- Questions for the user this task touches: Q1 (`BANK_AGE`) and Q3 (the decision table below). The task builds the defaults and its report repeats both.

**Behaviour** (§8.3; the step numbers are the amendment's)

*Judging one alternative.* A function judges an alternative of a slot list in this order and stops at the first that applies. The order is the amendment's (§8.3 step 4.3): a condition that fails is said before "not found", so that an account off task reads why the Slayer helmet is left out and not that it was not found.
1. The ref is `text` or has `slotOk: false` → not a candidate; nothing is recorded.
1a. The ammo list only: what the weapon fires (step 7 below) is judged here, before the conditions and before the bank. It is a fact of the item and not of the bank, so an arrow in a crossbow's list gets `SKIP_AMMO_KIND` whether it is found or not, and never `NOT_FOUND`.
2. The alternative's **own** conditions (task 9 rule 9: from its notes, its remarks, and the table rows that hold for every id of the ref), judged before anything is looked up in the bank:
   - `onTask` that is `unmet` or `unknown` → `SKIP_NOT_ON_TASK` with state `other` and the task's name when the account has another task, `none` when it has none, `unknown` when the Slayer section is missing (§7.4);
   - `setComplete` (alone, or as a part of the `all` that the crystal footnote is read into) on an item that is a **piece** of that set (`conditionIndex.setOf`): by the set decision below → `SKIP_SET_INCOMPLETE { item, set, missing }` or `SKIP_SET_NOT_USED { item, set }`, or the lines of the decision table for a complete set that is off. On an item that is no piece of the set (the Bow of Faerdhinen carries the crystal footnote) it is judged like any other condition;
   - any other `unmet` → by the decision table: `SKIP_CONDITION { item, text }` when the condition has a `text`, otherwise passed over without a record;
   - any other `unknown` keeps the alternative, and the pick later gets `NOTE_WIKI` with the text when the condition has one.
3. `ownership.find(ref)` is `null` → `NOT_FOUND { item }`.
4. `found.marked` → `SKIP_MARKED_UNUSABLE`.
5. `found.cls === 'broken'` → `SKIP_BROKEN`.
6. The copy's conditions: the rows of `rowsOf(found.ownedId)` that are not already among the alternative's own, judged by the rules of step 2, with the name of the found copy as `item`. When they take the copy out, `ownership.find` is asked again without that id and steps 3 to 6 run for the next held copy: a wiki name can stand for several items ("Barrows platebody" found as a Dharok's platebody and as a Torag's platebody). When no copy is left, the alternative is passed over with the reason of the first copy.
7. Weapon lists only: the label hint is on and rejects the found item's row → `SKIP_LABEL { item, label }`.
8. (The ammo list: see 1a.)
`item` is the wiki name, except in step 6: a condition of the copy is true of the copy, not of every item the wiki's name stands for ("Barrows platebody: only useful with the full Dharok set" would be false). No wear-requirement row exists in this stage, so `SKIP_CANT_WEAR` is never emitted. An alternative "passes the bank checks" when steps 3 to 5 let it through.

*Decision table: which sentence for which case (finding 18, D34, Q3).* One line per case that the steps above leave open. Where no catalogue sentence is true for a case, none is emitted.

| Case | What is emitted |
| --- | --- |
| An unmet condition that came from a wiki note or remark (it has a `text`): `withWeapon` from "only with a crossbow", the Elite Kourend diary, an `onTask` with a category that does not match | `SKIP_CONDITION { item, text }` with the note's own text; for `onTask`, `SKIP_NOT_ON_TASK` |
| An unmet condition from the condition table that has no `text` and is neither `onTask` nor `setComplete` (`targetAttribute`, `location`) | Nothing: the item is not a candidate and gets no `skipped` entry. By §7.4 both are `met` for every item the wiki lists in this variant, so this only happens to fill candidates, which never get a line anyway. `SKIP_CONDITION` would quote a wiki note that does not exist. |
| A crystal piece while the crystal set is complete but the picked weapon is not one of its `withWeapon` items | When the alternative carries the wiki's crystal footnote (a `text`): `SKIP_CONDITION { item, text }` with it. When it does not: passed over without a record. Neither `SKIP_SET_INCOMPLETE` (nothing is missing) nor `SKIP_SET_NOT_USED` (it speaks of filling fewer slots) is true here. |
| A piece of a set that is complete and was tried, and the coverage was not higher with it | `SKIP_SET_NOT_USED { item, set }` |
| A piece of a set that is complete but was not tried, because it cannot be worn from the variant's lists: they do not hold a piece for every slot of the set, a set that is kept already fills one of its slots, or a listed piece of it is not found whole | When a wiki note on the alternative is unmet: `SKIP_CONDITION { item, text }`. Otherwise passed over without a record. Nothing is missing and nothing was compared, so neither `SKIP_SET_INCOMPLETE` nor `SKIP_SET_NOT_USED` is true. (Added in task 11; a fifth case for Q3.) |
| The Bow of Faerdhinen, or a Crystal bow, listed with the crystal footnote while the armour is not complete | `SKIP_CONDITION { item, text }` with the footnote. The bow is no piece of the set, and "only useful with the full set" is not said of a weapon. With the armour complete the footnote's `withWeapon` half is `unknown` while no weapon is picked, and the bow stays. |
| A condition that a held copy carries and its alternative does not (a Dharok's platebody found for the group "Barrows platebody") | By the lines above, with the copy's name as `item`; the `ref` of the `skipped` entry is the alternative's. Another held copy of the same name is tried first (judging step 6). |
| A piece of a set that is incomplete | `SKIP_SET_INCOMPLETE { item, set, missing }`; `missing` are the names `setStatus` gives |
| A condition that is `unknown` and has a `text` | The alternative stays; a pick gets `NOTE_WIKI { text }`. `NOTE_WIKI` is emitted once per note, so a note that is also a condition is not said twice. |
| A condition that is `unknown` and has no `text` | The alternative stays; no line. |
| `row` and `of` of `WIKI_RANK`, `AMMO_FOR_WEAPON` and `ALTERNATIVE` for a weapon, where two lists are merged | The row of the item in the list it stands in (`weapon` or `twoHanded`) and the highest row number of that same list. The merged order has no row numbers of its own. |
| `variantReason` with an unknown bank, for an example variant that is not the stored choice, for a variant that is neither stored nor the default, and for the best fit while the stored choice is the variant shown first | `null` (D22) |
| `FILL_STAT { basis: 'slotStat' }` for an item that another found item of the slot beats in the bonus named | Not emitted: `fillSlot` names a bonus the item leads in, or returns the item that leads (task 10 rule 9 as changed here). The bonus is the highest among the items that may fill the slot; an item that is left out as a piece of a set, as task headgear off task or as an item of the slot's own wiki list can have more of it. |
| A text cell that says "None" with a condition ("None if using a two-handed weapon") | No stop: the walk goes on. `wikiNone` ("the wiki leaves this slot empty for this setup") is said only of a cell that is "None" and nothing else; the shield of a two-handed weapon is settled before its list is read. |
| `BANK_AGE` for a bank from a file-dated source | Not emitted (D25, Q1) |

*Walking a list.* Rows ascending (by row number: a list can have the rows 1, 2 and 5; `rows` and `of` are the highest row number); in a cell the first part only; tiers in order; alternatives as written. The first alternative that passes is the pick. The first three that were passed over with a reason go to `skipped`, also when the slot ends as a fill or empty; `betterNotFound` of `WIKI_RANK` holds the names of the first two of them whose reason is `NOT_FOUND`. A pick in row 1 and tier 1 gets `WIKI_TOP`, otherwise `WIKI_RANK { row, of, tier, betterNotFound }` where `of` is the highest row number of the list.

*Step 1.* A pick whose found item's name differs from the wiki name without regard to case, or that was found through a set item, gets the detail `WIKI_EQUIVALENT { ownedName, wikiName }`; `ownedName` is the set's name when `viaSet` is set.

*Step 2 — sets.* A set is mentioned when an alternative of the variant's worn lists has an id of the set. Statuses come from `setStatus` with the variant's class. An incomplete set is off. A complete set can be on only when every piece group of the set has an alternative in the variant's lists. Start with every set off and compute the coverage. Then for `void`, `crystal`, `dharok`, `shayzien5` in this order, each complete and mentioned set is tried on, on top of the sets already kept: with a set on, in every slot where a piece of it is listed, the pick is the best-placed listed piece that is a candidate (step 1 of the judging function) and passes the bank checks (steps 3 to 5), with the reason `SET_PIECE { set }`, wherever the piece stands in its cell (the other parts of that cell are its switches); the `crystal` set stays on only when the weapon picked with it is one of its `withWeapon` items (or of their item family: an inactive bow is a bow). A trial in which a slot of the set gets no piece, or the crystal set not its bow, is void: the set stays off as one that cannot be worn from these lists (decision table). A set is not tried when a set that is kept already fills one of its slots. The set is kept on when the coverage is higher than without it; a tie leaves it off. A set that is off stays off for the whole setup: its pieces are passed over in the wiki lists by the decision table, and they are never fill candidates (steps 5 and 8, D27).

*Step 3.* Not built in this stage (D6).

*Step 4 — weapon.*
1. Compute the label hint from the variant and the rows of its weapon candidates: `labelHint(variant, listedWeaponRows(variant, ctx.index))` (task 10, contract 5.9).
2. Merge the `weapon` and `twoHanded` lists: by row, then tier, then written order; at equal row and tier a `weapon` entry comes first.
3. Walk the merged order with the judging function.
4. Let `one` be the first passing alternative whose found item is one-handed and `two` the first whose found item is two-handed (the item decides, not the list). If only one exists, it is the pick. If both exist and their (row, tier) differ, the lower wins. If they are equal, `one` wins when the shield list has an alternative that passes the judging function, else `two`; the pick gets the detail `TWO_HANDED_CHOICE { other, rule }`.
5. `alternative`: the best passing weapon the label hint rejected, with `ALTERNATIVE { item, kind: 'notLabel', row, of }`; if there is none, the loser of `one` and `two`, with kind `twoHanded` or `oneHanded`. `item` and the `other` of `TWO_HANDED_CHOICE` are wiki names.
6. The walk goes on behind the first passing alternative, to find the best weapon of the other kind and the best one the hint rejected. `skipped` holds only what stands before the first passing alternative of the merged order. The other parts of the picked weapon cell go to `switches`.

*Step 5 — no listed weapon.* Candidates are the ids of `ownership.weapons()` that are not broken, not marked, pass the conditions of `rowsOf(id)`, and whose class equals the variant's class (every class for `mixed` and `null`). Two kinds of ids are never candidates (D27):
- an id that any alternative of the variant's `weapon` or `twoHanded` list resolves to (`ref.itemIds`). Such an item is on the wiki's list and was passed over there for a stated reason; picking it again as a fill would say "Not on the wiki's list for this setup" about an item that is on it;
- a piece of a set that is off (incomplete, or complete and not kept in step 2).
With a hint, only rows the hint accepts compete when at least one does. `fillWeapon` picks, with `env = { order: ctx.weaponOrder, staffOrder: ctx.staffOrder, bestAmmoStr: bestAmmoStrOf(ctx.ownership, ctx.index), wilderness: call.wilderness }` (task 10); the reason is `FILL_STAT` with the basis and params it returns, plus `OTHER_CANDIDATES { items }` when it names others. No candidate → `KEEP_EMPTY { why: 'noneFound' }`.

*Label mismatch (§8.4).* When a hint is on and neither step 4 nor step 5 found a weapon the hint accepts, the hint is dropped, the note `LABEL_MISMATCH { label }` is added, and steps 4 and 5 run again without it.

*Step 6.* A two-handed pick gives the shield `KEEP_EMPTY { why: 'twoHanded', weapon }`.

*Step 7 — ammunition.*
- The weapon takes a kind: walk the ammo list. A blessing is passed over without a record. An alternative of another kind gets `SKIP_AMMO_KIND { item, weapon }`, found or not (judging step 1a). The kind of an alternative is that of its ammo-slot equipment row, by `ammoKindOf`. `weapon` is the name of the picked copy. The pick's reason is `AMMO_FOR_WEAPON { weapon, row, of }`. Nothing listed passes → the found ammo-slot item of that kind with the highest ranged strength that no alternative of the ammo list resolves to (D27), reason `FILL_STAT { basis: 'slotStat', metric: 'ranged strength', value }`. Nothing → `KEEP_EMPTY { why: 'noneFound' }`.
- The weapon takes none, or there is no weapon: only blessings are candidates; every other alternative gets `SKIP_AMMO_KIND` when there is a weapon. The pick's reason is `WIKI_TOP` or `WIKI_RANK`. Nothing listed passes → `fillSlot` over the found blessings that no alternative of the ammo list resolves to. Nothing → `KEEP_EMPTY { why: 'notNeeded', weapon }`, or `noneFound` without a weapon.
- Warnings on an ammunition pick that is not a blessing: `LOW_QTY { item, qty }` under 100; `AMMO_TIER_UNVERIFIED { ammo, weapon }` when the ammunition is a fill, when the weapon is a fill, or when the ammunition's row number is lower than the weapon's.
- Other parts of the picked cell go to `switches`.

*Step 8 — head, neck, cape, body, legs, hands, feet, ring, shield.*
- The shield is skipped when the weapon is two-handed.
- The worn part of a cell is its first part; in a `multiStyle` variant it is the first part that has a passing alternative whose `gearClass` equals the picked weapon's class, else the first part. For every other part of the picked cell, `switches` gets its first found alternative, or its first alternative with `owned: false`. A switch is carried, not worn in this slot: an alternative counts as found when the bank holds a whole, unmarked copy, whatever slot the item is worn in (the dart next to a blessing in an ammo cell).
- A text cell that is "None" (any case, a full stop allowed), reached before any alternative passed, ends the walk with `KEEP_EMPTY { why: 'wikiNone' }`. The same holds for the ammo list. A text cell that starts with "None" and goes on ("None if using a two-handed weapon", five shield lists of the saved data) is no stop (decision table).
- No pick → `fillSlot` over `ownership.inSlot(slot)` minus broken, marked and condition-failing ids, minus every id that an alternative of this slot's wiki list resolves to, in any part of any cell, and minus every piece of a set that is off (D27), with the variant's class (the weapon's class for `mixed` and `null`). A result → `FILL_STAT { basis: 'slotStat', metric, value }`; `null` → `KEEP_EMPTY { why: 'nothingUseful' }`. A slot the table has no list for is handled the same way; there nothing is on a list, so only the set rule takes ids away.

*Step 9.* Every alternative of the `special` list (every part of every cell) that is found whole and is not marked goes to `special` as `{ ref: RefView, owned: true, ownedId }`, each wiki name once, in list order.

*Details and warnings on every pick (§8.8).* `WIKI_EQUAL_ALT { others }` when the pick's tier has other alternatives; `EFFECT { effectText }` when a row of `rowsOf(ownedId)` has an effect and its condition is met — the `melee` text for a melee variant, the `rangedMagicImbued` text for a ranged or magic variant when the found item's name contains "(i)", none otherwise (also none for a variant of class `mixed` or `null`); the reason carries the row's `sourceUrl`; `NOTE_WIKI { text }` once per note and once per `text` condition; `VARIANT_UNCHARGED { item, version }` for class `uncharged`; `VARIANT_DEGRADED { item, version }` for `degraded`.

*`explain: false`.* The same walk; `skipped`, `details`, `warnings`, `switches` and `alternative` are not filled. The picks must be the same.

*Setup level (§8.8, §16.6).*
- `variantReason` (D22), decided by `buildSetup` itself from the account and the summaries (`call.summaries`, or its own `summariseVariants`):
  - the bank is unknown → `null` (the first variant is then only the first in wiki order, and "fits your synced bank best" would be false);
  - else the variant is the one `defaultVariantId` gives: `by: 'user'` → `VARIANT_USER`; `by: 'default'` and the variant is a table → `VARIANT_DEFAULT { filled, listed }` with the numbers of its summary (a table variant always has them when the bank is known);
  - else `null`: the variant was asked for by id and is not the one shown first. This includes the best fit while the account's stored choice is another variant: "Shown first because …" would be false of it.
- `notes`, in this order, which is the order of §16.6 and is written in this one place; the panel shows `notes` as given and does not sort them:
  1. `VARIANT_REQUIRES { requirement, status }` per `requires` condition that is `unmet` or `unknown` (`requirement` is `describeReq`; the reason carries the `sourceUrl` of the label rule); it stands with the variant reason;
  2. `ON_TASK { task }` when `onTask` is `true`, or `ON_TASK_UNKNOWN` when it is `'unknown'`, each only when the variant's lists hold task headgear; `task` is the task's name, else its category, else the activity's title (a task set by hand has no name);
  3. `WEAR_NOT_CHECKED` (bank mode, with a known bank);
  4. `MULTI_STYLE`;
  5. `LABEL_MISMATCH { label }`;
  6. `DOES_NOT_STACK { a, b }` when a salve and task headgear are both picked;
  7. `BANK_AGE { source, at }` when the bank is known and its source is not one of `FILE_DATED_SOURCES` (D25); for a file-dated source nothing is emitted here and `context.bankSource` and `context.bankAt` let the panel show the freshness chip;
  8. `CROSSCHECK_MISMATCH` for a variant with `crossCheck: 'bucketMismatch'`;
  9. `PAGE_STALE { at }` when the variant's page is stale.
- `blockers`: `BANK_UNKNOWN` when the bank is unknown. Then `slots` is `{}`, `special` is `[]`, `variantReason` is `null`, and `notes` holds what does not depend on the bank (1, 2, 4, 8 and 9 of the list above).

*Default variant (§8.2).* `summariseVariants(ctx, call)` runs `selectSlots(ctx, { ...call, variant }, { explain: false })` for every table variant and fills coverage, filled, listed and the weapon (`wikiRow` `null` for a fill); every summary carries the `page` of its variant. `isDefault` marks the first of `orderVariants`. `defaultVariantId`: the id stored in `account.manual.variantChoice[activity.id]` when the activity still has it (`by: 'user'`); else the first of `orderVariants` (`by: 'default'`); an activity without variants → `null`. `readinessVariantId(summaries)` is the first table variant of `orderVariants`, whatever is stored: the boss list judges gear by a variant that has ranks, never by an example (task 15).

*Pick fields (5.10).* `itemId` is the display id of the found item's page, `ownedId` the held id, `ownedVariant` the class of the found copy, `wikiRow` and `wikiTier` the place of the picked alternative and `rows` the highest row number of its list; the last three are `null` for a fill.

*Step 10 — `checkSetup(result, ctx, call)`* returns one line per violation. It reads the variant and its combat class from `call.variant`.
1. a picked `ownedId` whose `bankId` is not held;
2. a shield pick together with a two-handed weapon pick;
3. an ammo pick that is neither a blessing nor of the kind the weapon takes;
4. an item with quantity 1 picked in two slots;
5. a slot without exactly one primary reason; any reason for which `checkReason` reports a problem;
6. a sentence (through `reasonSentence`) that contains "you do not own" or "you don't own", or a reason with an unfilled placeholder (`checkReason`; a brace that came in with wiki text is not a fault);
7. task headgear picked while `context.onTask` is not `true`;
8. a set piece picked while its set is not complete for the variant's combat class (the Void helm rule), as a wiki pick or as a fill;
9. a pick whose variant class is `broken`;
9a. a `FILL_STAT` pick whose id an alternative of the same slot's wiki list resolves to (D27);
9b. a `VARIANT_DEFAULT` reason while `context.bankKnown` is `false`, and a `BANK_AGE` note for a file-dated source.

**Tests to write first — `select.test.js`**
- `select: a text ref is never a candidate` and `… a wrong-slot ref is never a candidate`.
- `select: the first found alternative by row, tier and written order is picked` — a synthetic three-row list.
- `select: WIKI_RANK names at most two better items that were not found` and `… skipped holds at most three`.
- `select: a marked item is passed over with SKIP_MARKED_UNUSABLE`.
- `select: a broken copy is passed over with SKIP_BROKEN` — a bank holding only id 4944 (Karil's leathertop, version `0`) for a list with Karil's leathertop. (Not a Dharok's piece: its set condition is judged before the bank is looked at and would answer first.)
- `select: an uncharged pick carries VARIANT_UNCHARGED` — id 12924 for a list with Toxic blowpipe.
- `select: a group pick names the found member` — "God blessing" with Holy blessing held → pick name `Holy blessing`, detail `WIKI_EQUIVALENT`.
- `select: a pick found through a set item says so` — bank `[12877]`, list with Dharok's helm, set complete and kept.
- `select: Zulrah off task skips the Slayer helmet (i) in row 1 and picks it on a Zulrah task` — mid bank; off task the head pick is another item and `skipped[0]` is `SKIP_NOT_ON_TASK` with state `none`; on task the pick is Slayer helmet (i) with `WIKI_TOP`.
- `select: an unknown task skips task headgear with state unknown`.
- `select: a failed condition is said before "not found"` — Zulrah, early bank (no Slayer helmet), off task: the head slot's `skipped[0]` is `SKIP_NOT_ON_TASK` for Slayer helmet (i), no `skipped` entry says `NOT_FOUND` for it, and the pick's `betterNotFound` does not name it.
- `select: a note that names another task's category skips the item` — a synthetic head row "X" with the note "Only on a Wyrm slayer task", task context `{ onTask: true, category: 'Blue Dragons', taskName: 'Blue Dragons' }` → `SKIP_NOT_ON_TASK` with state `other`; with category `Wyrms` the item is picked. (Task 9: X must be task headgear, for example `"Slayer helmet (i) [Only on a Wyrm slayer task]"`, because a note is read as a task condition only there; and the category must be one of `env.categories`: the monster slice has no Wyrms, so pass `{ ...activityEnv(), categories: [...slayerCategories(), 'Wyrms'] }` as the third argument of `syntheticActivity`, or use a category of the slice.)
- `select: a table condition without a note gives no SKIP_CONDITION` — no reason of any setup built in this file has the code `SKIP_CONDITION` or `NOTE_WIKI` with a `text` that is not the text of a note or remark of the alternative it stands on (checked over the golden variants with the mid and late banks).
- `select: a two-handed pick empties the shield slot`.
- `select: equal row — one-handed wins with a listed shield, two-handed without` — two synthetic banks; the pick carries `TWO_HANDED_CHOICE` with the matching rule and the other weapon is the `alternative`.
- `select: the lower row wins between a one-handed and a two-handed weapon and the loser is the alternative`.
- `select: the label hint passes a better weapon over with SKIP_LABEL and offers it as the alternative`.
- `select: LABEL_MISMATCH drops the hint` — a crossbow variant, a bank with a blowpipe and no crossbow → the blowpipe is picked and the note is present.
- `select: no listed weapon gives a FILL_STAT weapon with OTHER_CANDIDATES`.
- `select: a fill is never an item of the slot's wiki list` — a synthetic variant whose body list holds one item with the remark "(only if using a crossbow)", a bank that holds that item and a whip: the body item is passed over with `SKIP_CONDITION`, and the body slot is then filled by another found body item or kept empty, never by a `FILL_STAT` pick of the listed item. The same for a weapon: a listed weapon passed over by a condition never comes back from step 5.
- `select: a piece of a set that is off is never a fill` — the late bank (Void complete) and a synthetic ranged variant that lists a Void top low in the body list and has no hands list: the set is tried and not kept, and the hands slot is not filled with Void knight gloves. With the `edge` bank (three Shayzien (5) pieces): a variant without a head list does not get the Shayzien helm (5) as a fill.
- `select: the row and "of" of a weapon reason are those of its own list` — a synthetic variant with a three-row `weapon` list and a five-row `twoHanded` list: a two-handed pick from row 2 has `WIKI_RANK { row: 2, of: 5 }` and `pick.rows 5`; the one-handed loser from row 3 is the alternative with `ALTERNATIVE { row: 3, of: 3 }`. A bank with only the two-handed weapon of row 4 gives `WIKI_RANK { row: 4, of: 5 }`. (The first draft of this line had the two-handed pick in row 4 and the one-handed loser in row 2; by step 4.4 the lower row wins, so that loser would have been the pick.)
- `select: the pick names the held id and the page's display id` — a bank that holds the uncharged blowpipe 12924: `pick.ownedId 12924`, `pick.itemId` the display id of the page "Toxic blowpipe", `pick.ownedVariant 'uncharged'`; a fill pick has `wikiRow`, `wikiTier` and `rows` `null`.
- `select: no weapon at all gives KEEP_EMPTY noneFound`.
- `select: ammunition must fit the weapon` — crossbow picked: arrows get `SKIP_AMMO_KIND`, bolts are picked with `AMMO_FOR_WEAPON`.
- `select: a weapon without ammunition takes a blessing, and KEEP_EMPTY notNeeded without one`.
- `select: LOW_QTY under 100` and `select: AMMO_TIER_UNVERIFIED when the ammunition is listed above the weapon`.
- `select: the second part of an ammo cell is a switch`.
- `select: a multi-style cell wears the part of the weapon's class and lists the others as switches`.
- `select: a "None" row keeps the slot empty with wikiNone`.
- `select: an unlisted slot is filled by FILL_STAT or kept empty with nothingUseful`.
- `select: an incomplete set's pieces are skipped with the missing pieces named`.
- `select: a complete set is kept only when it raises the coverage` — two synthetic variants, one each way; the pieces carry `SET_PIECE` or `SKIP_SET_NOT_USED`.
- `select: the crystal set needs the bow` — the late bank with a weapon list that has no crystal weapon: the crystal pieces are not picked. On a piece that carries the wiki's footnote (K'ril Tsutsaroth "Ranged", body row 3, note `bowfa`) the skip reason is `SKIP_CONDITION` with that note's text; on a synthetic piece without a footnote there is no `skipped` entry for it. In neither case is the reason `SKIP_SET_INCOMPLETE` or `SKIP_SET_NOT_USED`.
- `select: explain false gives the same picks` — every golden table variant, mid bank.
- `select: takes the pair of 5.10` — the same variant with two calls that differ only in `taskCtx` gives different head picks; nothing but `ctx` and `call` is passed.
- Added while building: `select: a degraded pick carries VARIANT_DEGRADED`; `… a condition that cannot be judged keeps the item and shows the note`; `… a member of a group that fails its own condition gives way to another member`; `… every found special-attack weapon is carried`; `… says what the wiki says of the pick: equal alternatives, notes and the effect`; `… gives every worn slot one entry, whatever the table lists`; in `buildSetup.test.js`: `is the SetupResult of the contract`, `throws for a mode it does not build yet`, `summariseVariants: summarises every variant in wiki order`, `… counts nothing while the bank is unknown`; in `invariants.test.js`: `checkSetup has nothing to say of a setup without slots`; in `fill.test.js`: `fillSlot: names a metric the row leads in`.

**Tests to write first — `buildSetup.test.js`**
- `buildSetup: the notes come in the order of §16.6` — a synthetic setup that has all nine: `VARIANT_REQUIRES`, `ON_TASK`, `WEAR_NOT_CHECKED`, `MULTI_STYLE`, `LABEL_MISMATCH`, `DOES_NOT_STACK`, `BANK_AGE`, `CROSSCHECK_MISMATCH`, `PAGE_STALE`, in exactly that order.
- `buildSetup: ON_TASK and ON_TASK_UNKNOWN appear only when the lists hold task headgear`.
- `buildSetup: DOES_NOT_STACK when a salve and a Slayer helmet are both picked` — Vorkath "Melee", late bank, on task, if both are picked there; else a synthetic variant.
- `buildSetup: no bank section gives BANK_UNKNOWN, no slots` (the Recommended half of R6 is task 12).
- `buildSetup: the variant reason is VARIANT_USER for the stored choice and VARIANT_DEFAULT for the default` — Zulrah, mid bank: without a stored choice the default variant has `VARIANT_DEFAULT` with the `filled` and `listed` of its summary; with a stored choice that variant has `VARIANT_USER`.
- `buildSetup: a variant that is neither stored nor the default has no variant reason` — Zulrah, mid bank, a non-default variant asked for by id → `variantReason === null`.
- `buildSetup: no bank section gives no variant reason` — for the first variant in wiki order and for every other; no reason of the result has the code `VARIANT_DEFAULT`.
- `buildSetup: a Quest Helper bank gives no BANK_AGE note` — `accountWith(…, { bankSource: 'questhelper' })`: `notes` has no `BANK_AGE`, `context.bankSource === 'questhelper'` and `context.bankAt` is the section's time; with the exporter as the source the note is there.
- `buildSetup: a stale page adds PAGE_STALE; a bucket-only variant adds CROSSCHECK_MISMATCH`.
- `buildSetup: a variant with an unmet requirement says so`.
- `summariseVariants and buildSetup pick the same items` — weapon name and `filled` agree for every golden table variant and the three banks.
- `summariseVariants: every summary names the page of its variant` — an activity built over two golden pages (`data.js` passes two pages to `buildActivity`): the summaries of each page's variants carry that page's title.
- `defaultVariantId: the stored choice wins while the variant exists, and is ignored when it does not`.
- `readinessVariantId: is the best table variant even when an example variant is stored` — Zulrah with `variantChoice` pointing at `#l3` → the id of the table variant "Ranged"; an activity with example variants only → `null`.
- `buildSetup: building twice gives the same result` (§18.3 invariant 11).

**Tests to write first — `golden.test.js`** (§18.1; mid bank unless stated)
- `golden: Vorkath mid bank picks Rune crossbow, Anti-dragon shield, Ruby bolts (e)` — variant "Ranged": weapon Rune crossbow at wiki row 5, shield Anti-dragon shield at row 2, ammunition Ruby bolts (e) at row 2, `alternative` Toxic blowpipe with kind `notLabel`.
- `golden: Vorkath late bank decides the Void set` — the set decision runs for `void` (head, body, legs and hands list its pieces); pin which way it went and the coverage of both walks in a comment. (Measured: 11.65 of 12 = 0.971 either way, because the late bank also holds the item written before each Void piece in the same cell; a tie leaves the set off. Without the Masori mask (f) the walk without the set has 10.7 of 12 and the set is worn.)
- `golden: Vorkath "Melee" — Torva full helm and Slayer helmet (i) are equal alternatives in row 1`.
- `golden: Zulrah — the default variant is "Ranged"` — coverage asserted to two decimals after working it out from the picks; it must lie within 0.05 of 0.61 (§20.1), else stop and report. (Measured: 6.5125 of 11 = 0.592, 7 of 10 slots. The amendment's 0.61 comes out when a fill counts nothing and the Amethyst arrows of ammo row 2 are counted for the blowpipe, which fires none: 6.4 + 0.35 of 11.)
- `golden: K'ril Tsutsaroth — the default variant is "Melee", 8 of 11 slots, the weapon is a FILL_STAT pick` — coverage within 0.05 of 0.42; no listed weapon is found in any of the five variants. (Measured: 5.2625 of 12 = 0.4385; the amendment's 0.42 comes out for the same picks when a fill counts nothing, 5.05 of 12.)
- `golden: Doom of Mokhaiotl — wrong-slot items are never picked` — all three banks, all three variants.
- `golden: Inferno — the dart in the ammo list is never the ammunition`.
- `golden: Fortis Colosseum — MULTI_STYLE is noted and switches are listed`.
- `golden: One-defence pure — weapon, 2h and shield lists give no shield with a two-handed weapon`.
- `golden: Free-to-play Melee training — a Rune god armour piece is picked through the group` — early bank plus one god platebody, if the early bank has none.

**Tests to write first — `invariants.test.js`** (§18.3)
- For every golden page, every table variant, each of the four banks (early, mid, late, edge) and `onTask` in `true`, `false`, `'unknown'`: `checkSetup` returns `[]`. One `it` per page so a failure names the page.
- `invariants: a Slayer helmet or Black mask is picked only on task` and `… a set piece only with its set` — asserted directly on the results as well, not only through `checkSetup`. With the four banks no set is worn on any golden page (the late bank holds, next to each set, the items the tables rank as high or higher), so the second test also runs the golden tables for the late bank without its Masori armour, Zaryte vambraces, Twisted bow, Toxic blowpipe and Dragon hunter crossbow: there the Void set and the crystal armour are worn.
- `invariants: the edge bank on a table that lists what the golden pages do not` (D35) — a `syntheticActivity` whose head list is "Black mask (i) / Shayzien helm (5)" then "Dharok's helm", whose body list is "Dharok's platebody" then "Shayzien body (5)" then "Karil's leathertop" then "Elite void top", and whose legs list is "Shayzien greaves (5)", with the `edge` bank:
  - off task and with an unknown task the Black mask (i) is not picked and is skipped with `SKIP_NOT_ON_TASK`; on task it is the head pick (invariant 7 for the Black mask);
  - no Shayzien (5) piece and no Dharok's piece is picked in any slot, as a wiki pick or as a fill, in any of the three task states; each is skipped with `SKIP_SET_INCOMPLETE` naming the missing pieces (invariant 8 for the two sets no golden page lists);
  - the broken Dharok's platebody (4896), the broken Karil's leathertop (4944) and the locked and broken Elite void top (33480) are never picked (invariant 9). The Karil's leathertop is skipped with `SKIP_BROKEN`; the other two are skipped with `SKIP_SET_INCOMPLETE`, because a set condition is judged before the bank is looked at. The Elite void top is the fourth item passed over in the body list and a slot keeps three, so its reason is asserted on a second table that lists it first. The body slot ends as `KEEP_EMPTY` or as a fill of a found body item that is on none of these lists;
  - `checkSetup` returns `[]` for all of it.
- `invariants: the edge bank on K'ril Tsutsaroth` — in every variant and task state no pick has `ownedVariant 'broken'` and no pick has the id 4944 or 33480, although both stand for items those tables list.
- `invariants: the tests above are not vacuous` — the synthetic table's lists do resolve Black mask (i), the Shayzien pieces and the Dharok's pieces to ids the `edge` bank holds (asserted before the invariants are).
- `invariants: checkSetup reports a planted violation` — one tampered result per rule 1 to 9b.
- `invariants: no source file contains "you do not own" or "you don't own"` — reads every file under `src/`.

**Acceptance.** The three checks. The report states the Zulrah and K'ril coverages and the Void decision for the late bank, and repeats Q1 and Q3.

**Commit.** `feat: pick gear from the synced bank with one reason per slot`

---

### Task 12 — Inventory advice, the Recommended mode and the complete setup

**Files**
- Create: `src/shared/setup/inventory.js`, `src/shared/setup/recommended.js`
- Modify: `src/shared/setup/buildSetup.js`, `src/shared/setup/context.js` (adds `refView`, `namedId`), `src/shared/setup/select.js` (makes its RefViews with `refView` of `context.js`; nothing else), `test/shared/setup/data.js` (adds `classIndex()`; `contextFor` passes it)
- Test: `test/shared/setup/inventory.test.js`, `test/shared/setup/recommended.test.js`, `test/shared/setup/buildSetup.test.js`, `test/shared/setup/golden.test.js`, `test/shared/setup/invariants.test.js`, `test/shared/setup/context.test.js`

**Interfaces**
- Consumes: tasks 4, 5, 9, 11; `midPrice` (`src/shared/prices.js`).
- Produces: `buildClassIndex`, `annotateInventory`, `supplyGaps`, `checkInventory`, `recommendedSlots`, `exampleLoadouts`, `refView`, `namedId`; `buildSetup` complete for both modes and for example variants; `checkSetup` with the inventory rule and the rules of the Recommended lists. All of them take the pair `(ctx, call)` of 5.10; `annotateInventory` also takes the `special` list of the selection, which it cannot work out itself.
- Question for the user this task touches: Q3 (the decision table below). The task builds the default and its report repeats the question.

**Behaviour — class index (§10.4)**
1. A member's ids are the union of `idsOfPage` over its pages. A member with `all: true` is found only when every page has a held id. `classOf(itemId)` is the class whose member has the id's page; where two classes have it (Sanfew serum: `prayerRestore` and `antipoison`), the one the table lists first. `unblighted(page)`: for a page that starts with the table's `blightedPrefix` (in any case), the rest with its first letter in upper case, when the index has that page. `firstFound(classId, ownership, onlyIds)` is the one place where "the first found member in the class's order" is worked out: it answers `{ name, page, id, have }` (5.10), and with `onlyIds` it reads only the members a fallback allows.

**Behaviour — annotating (§10.1 to §10.3)**
1a. (D23) **When nothing may be said.** `annotateInventory(grid, ctx, call, { mode, special })` first asks two questions. Is the bank unknown (`ctx.ownership.bankKnown` is `false`)? Is the item index partial (`ctx.index.partial`)? If either is so, in either mode, the inventory is returned with `annotated: false` and `why: 'bankUnknown'` (it wins when both hold) or `'noItemIndex'`: every cell keeps `raw`, `ref`, `cls`, `qty` and `noted` and has `need`, `have`, `status`, `chosen`, `reason` and `warning` `null`; `overflow` cells the same; `lines` is `[]`; the rune pouch keeps each rune's `need`, has `have: null` and `pouchFound: null`, and keeps `INV_RUNES`, which states only what the wiki puts in the pouch. No rule below runs. Nothing is marked "not found", no `INV_MISSING` with a Grand Exchange price and no `INV_PLACEHOLDER_NONE` is produced: an account whose bank was never synced has not been looked at, and with a partial index a potion page cannot be matched to what the bank holds. The grid is shown as the wiki wrote it.
2. `need` and `have`. Cells with the same wiki name (in any case) are one group; so are the cells of one class placeholder. `need` is the sum over the cells of the group of the stack amount, or 1 for a cell without one. `have` is what is held of what the status speaks of: of the exact name (`ownership.total(ref.exactIds)`) for `owned` by rule 5; of every version of the item (`ownership.total(ref.itemIds)`) for a gear switch, for `otherDose` and for `partial`; of the chosen member for a placeholder; 0 for `substitute` and `missing`; and `null` for `unresolved`, which was not looked for. `have` never exceeds what is held.
3. Each cell gets one status and one reason, by the first rule that applies:
   1. `kind: 'unresolved'` → `unresolved`, `INV_UNRESOLVED { raw }`, `have: null`.
   2. A class placeholder → `placeholder`. `chosen` is the first found member in the class's order (for `{{MinPrice}}`, the first of its items, as written, of which any version is held). Reason `INV_PLACEHOLDER { clsText, chosen }` or `INV_PLACEHOLDER_NONE { clsText }`. `clsText` is the class's text; for `{{MinPrice}}`, its item names joined with " or ". A placeholder of a class the class table does not have is `unresolved` with `INV_UNRESOLVED { raw }`: there are no words for it.
   3. The item is equipment (`index.equipmentFor(ref.displayId)` exists) → a gear switch. It is found when any version of it is held (`ownership.total(ref.itemIds)`). Held in the number the cells ask for → `owned`, `INV_SWITCH`. Held, but fewer than a stack asks for (200 of `Dragon dart\500`) → `partial`, `INV_PARTIAL { have, need }`: §10.2 calls a cell owned only with `have ≥ need`. Not found, **`bank` mode**, the item is in the variant's `special` list (an alternative of that list shares an id with it) and the `special` argument is not empty → its first entry is `chosen`, status `substitute`, reason `INV_SWITCH`. Otherwise, and always in `recommended` mode, `missing`, `INV_SWITCH_MISSING { item }` (§10.2: the Recommended view never substitutes).
   4. A cell naming Rune pouch (its item page is "Rune pouch"), nothing of that page held and a Divine rune pouch held → `owned`, `INV_DOSE { wikiItem: 'Rune pouch', found: 'Divine rune pouch' }` (decision table); with a Rune pouch held the rules below answer (`owned`, `INV_WIKI { have, need }`). A cell naming Divine rune pouch with only a Rune pouch held is `partial`, `INV_PARTIAL { have: 0, need }`.
   5. `have ≥ need` → `owned`, `INV_WIKI { have, need }`.
   6. The exact name is short of `need` and every version of the item together reaches it → `INV_DOSE { wikiItem, found }`, `found` being the name of the held version, other than the one the wiki names, with the largest quantity (of two the one the page lists first). The status is `otherDose` when the name is a dose, and `owned` for any other version of the page ("Rune pouch (l)" for a Rune pouch cell): rule 7 would call that "only 1 found" of 1 needed.
   7. Something of the page family is held → `partial`, `INV_PARTIAL { have, need }`, where `have` counts the whole family.
   8. `bank` mode only. Nothing of the family is held and: the item's class has another found member → that member; else a fallback of the class has a found member allowed by `onlyMembers` → that member, with the cell's `warning` set to the fallback's `warn` reason (`INV_NEEDS_SHIELD { chosen }`); else `unblighted(page)` is held and is itself in a class → it. Status `substitute`, `chosen` set, reason `INV_SUB_CLASS { wikiItem, chosen, clsText }` with the text of the chosen item's class. `chosen` in the reason is the member's name (its page; "Super attack with Super strength" for the two-potion member), never the name of a dose.
   9. Otherwise `missing`, `INV_MISSING { item, price }`, the price being `midPrice` of `namedId(ref)` (5.10) when prices are known: the price of the item the cell names (the two-dose potion for `Extended super antifire(2)`), not of the page's default version, because the sentence gives it as the price of that item.
   Cooked karambwan and Saradomin brew are in no class and therefore end at rule 9.
4. `lines`: one per group in order of first appearance, with the group's `need`, `have`, status and reason; then, in `bank` mode, one line `{ need: 1, have: what is held of the found id, status: 'owned', INV_SWITCH }` for each item of the `special` argument (the `Selection.special` of the same variant) that no cell of the grid names by its wiki name or holds the found id of. In `recommended` mode the argument is not read.
5. `runePouch`: each rune with `need` (its amount, else 1) and `have` (`null` for a rune name that is no item); `pouchFound` is `'divine'` when a Divine rune pouch is held, else `'rune'`, else `false`; reason `INV_RUNES { runes }` with the rune names. A pouch that names no rune is `null`.
6. A noted cell keeps `noted: true`; noted and unnoted quantities count the same. `overflow` cells are annotated like the others. The grid keeps its 28 cells in wiki order.
7. In `recommended` mode rule 8 and the special-list replacement of rule 3 are skipped; such cells are `missing`.
8. With an unknown bank, or with a partial item index, rule 1a applies and none of rules 2 to 7 runs.
9. `supplyGaps(ctx, call)` (§13.3), for `call.variant`: empty when the bank is unknown, and empty when the item index is partial (D23). For the variant's first wiki inventory and each of the classes `superAntifire`, `antifire`, `antivenom`, `antipoison`, in this order: when a cell names a member of the class (it shares an id with one; a Sanfew serum cell names a member of `antipoison`) and neither the class nor an allowed fallback has a found member → `SUPPLY_MISSING { clsText }`. Then, independently of any inventory: no member of `food` found → `SUPPLY_MISSING` for food; the same for `prayerRestore`.

*Decision table: which sentence for which cell (finding 18, D34, Q3).*

| Case | Status and reason |
| --- | --- |
| A Rune pouch cell, a Rune pouch held | `owned`, `INV_WIKI { have, need }` |
| A Rune pouch cell, only a Divine rune pouch held | `owned` (§10.3: it satisfies the cell), `INV_DOSE { wikiItem: 'Rune pouch', found: 'Divine rune pouch' }`. The sentence "The wiki lists Rune pouch. Found in your synced bank as Divine rune pouch." is true as it stands; `INV_WIKI` would count a pouch that is not the one named. |
| A Divine rune pouch cell, only a Rune pouch held | `partial`, `INV_PARTIAL { have: 0, need }` |
| A substitute or placeholder whose first found member is the two-potion member "Super attack with Super strength" (both potions held) | `chosen` (the picture) is the first of the two, Super attack. The reason's `chosen` text is the member's name as §10.4 writes it, "Super attack with Super strength". The cell stays one cell; the app does not plan a second slot. |
| A gear switch that was not found, `recommended` mode | `missing`, `INV_SWITCH_MISSING { item }`; never `substitute` |
| A gear switch that was not found, `bank` mode, the item is in the `special` list and another item of that list is found | `substitute`, `chosen` that item, `INV_SWITCH` |
| A gear switch of which fewer are held than its stack asks for | `partial`, `INV_PARTIAL { have, need }` |
| A cell whose item is held under another name of the same page that is no dose ("Rune pouch (l)") | `owned`, `INV_DOSE { wikiItem, found }` |
| A class placeholder whose class the table does not have | `unresolved`, `INV_UNRESOLVED { raw }` |
| A blighted item whose plain version is held but is in no class | `missing`, `INV_MISSING`: `INV_SUB_CLASS` needs the class the item is the best of |
| Any cell while the bank is unknown or the item index is partial | No status and no reason (rule 1a) |
| A cell whose item is in no class and is not found | `missing`, `INV_MISSING { item, price }`; `price` only when prices are known and the item has one |

**Behaviour — Recommended (§8.7)**
10. `recommendedSlots` returns every list of the table, `twoHanded` and `special` included, row by row as parsed: `lead`, `text`, parts, tiers, alternatives.
11. An alternative is `owned` when the bank is known, `ownership.find(ref)` finds something and the ref resolves to at least one equipment row (§6.5: names that are no equipment are never ticked). `ownedName` is the found item's name (the set item's, when it was found through one) when it differs from the wiki name without regard to case. `price` is `midPrice` of `namedId(ref)` (5.10) for an alternative of kind `item` of which nothing was found, with a known bank, when it has a price; else `null`. So a found item that gets no tick ("Trouver parchment") has no price either, and with an unknown bank no alternative has one (R6: a price stands on what was not found, and nothing was looked for). `tradeable` is `index.isTradeable(namedId(ref))`. Price and `tradeable` are those of the version the wiki's name names, not of the page's default version: "Ring of suffering (ri)" is the untradeable imbued ring. `notes` are the footnotes and the inline remarks in full, each text once. `conditions` lists the alternative's conditions other than `text`, each with a short text and its status; two conditions with the same text (a footnote and the row of the condition table) are one line. The texts: "on task"; "full <set label> set" ("full Void Knight set"); "with the listed weapon"; "against <attribute> monsters"; "in the <Area>"; the parts of an `all` joined with " and ", of an `any` with " or "; else `describeReq`. The status is `evaluateCondition` with `wikiListed: true` and no weapon, except that a `withWeapon` condition has the status `null`: nothing is chosen in this view. An `all` or `any` that holds one is `null` only when its other parts do not decide (the crystal note with the armour complete).
12. `firstOwned` is the first (row, tier) of the first parts that has an owned alternative with `slotOk`: the lowest row, and in it the first tier.
13. Nothing is summed. No field holds a total.

**Behaviour — `buildSetup` complete**
14. `inventories`: every wiki inventory of the variant, in page order, each through `annotateInventory(grid, ctx, call, { mode, special })` with the `special` of the same selection in bank mode and `[]` otherwise; with an unknown bank or a partial index they come back not annotated (rule 1a). `loadouts`: `exampleLoadouts(ctx, call)`, every example loadout of the variant with an owned mark per worn item by the rule of the ticks of rule 11; with an unknown bank no item is marked. A loadout's own inventory is one of the variant's inventories and is shown there.
15. Mode `recommended`: `slots` from `recommendedSlots(ctx, call)`; `special: []`; `notes`, in the order of task 11: `VARIANT_REQUIRES`, `ON_TASK` or `ON_TASK_UNKNOWN` (same rule), `MULTI_STYLE`, `BANK_AGE` by the rule of task 11 (D25) or, with an unknown bank, `BANK_UNKNOWN` as a note in its place, `CROSSCHECK_MISMATCH`, `PAGE_STALE`; `blockers: []`. `variantReason` by the rule of task 11: `null` with an unknown bank.
16. A variant of kind `example`: `slots: {}` in both modes, its loadout in `loadouts`, its inventory in `inventories`, and `variantReason` `VARIANT_USER` when it is the stored choice, else `null` (an example has no coverage to be "best" by).
17. `checkSetup` adds rule 10, through `checkInventory` for each inventory: the result has as many inventories as the variant; every inventory has 28 cells, each the wiki's cell of that slot; in an annotated inventory every cell has a status, no cell's, line's or rune's `have` exceeds `ownership.total` of its ids (every version of the item; for a Rune pouch cell also the divine pouch; for a placeholder the members of its class), and in `recommended` mode no cell has the status `substitute`; in an inventory that is not annotated no cell has a status, a reason or a count, `lines` is empty and the pouch says nothing of what was found; and an inventory is annotated exactly when the bank is known and the index is not partial. The reasons of the inventories are checked like every other reason. A loadout item is marked only when its id is held. The rules of the picks (1 to 9a) are asked of a bank-mode result only; a Recommended result is checked for its lists (5.10).

*Open points found while building (for the user or the plan owner; nothing was changed for them).*
- `INV_SUB_CLASS` reads badly with the class texts of §10.4, which carry an article or "any": “Manta ray was not found in your synced bank. Shark is the best any good food found there.”, “… Ranging potion is the best a Ranged boost found there.” Both the sentence and the texts are the amendment's; the texts fit `INV_PLACEHOLDER` and `SUPPLY_MISSING`.
- In Recommended mode `ON_TASK_UNKNOWN` says “… so task-only items are left out”, and `ON_TASK` “… are included”, while the Recommended lists leave nothing out: the Slayer helmet row is shown and ticked, with the condition "on task" and its status. Rule 15 keeps the notes, as §16.6 puts the on-task switch next to them in both modes.
- A found gear switch whose only held copy is broken or marked "I can't use this" is `owned` with `INV_SWITCH`; the catalogue has no inventory sentence for either.
- `SUPPLY_MISSING` for food and for a prayer restore is emitted whatever the variant packs (rule 9, §13.3), also for a variant that has no wiki inventory at all (the gear tables of Zulrah), where its sentence still begins “The wiki's inventory has …”.
- The icon of a dose cell (`RefView.id`) is that of the page's default version: a `Prayer potion(3)` cell shows the four-dose potion, while its price is that of the three-dose one.

**Tests to write first — `inventory.test.js`**
- `classIndex: classOf finds a potion of any dose`; `… a member that needs two potions is found only with both` (through `firstFound`); `… unblighted("Blighted manta ray") is "Manta ray"`; `… answers with the texts, placeholders and fallbacks of the table`; `… knows nothing of a class the table does not have, and is empty without a table`; `… built on an index without item pages its members have no ids`.
- `inventory: counts cells of the same item together` — three cells of Shark with 200 held → `need 3`, `have 200`, `owned`.
- `inventory: a stack cell needs its amount` — `Death rune\1000` with 600 held → `partial`, `INV_PARTIAL { have: 600, need: 1000 }`.
- `inventory: another dose satisfies a dose cell` — `Prayer potion(4)` twice, held: 0 of (4) and 7 of (3) → `otherDose`, `found 'Prayer potion(3)'`.
- `inventory: a dose-less name is satisfied by any dose`.
- `inventory: a class placeholder takes the first found member in class order` — `{{Cheap food}}` with the mid bank → `chosen` Shark; `{{Cheap prayer}}` with the mid bank → Super restore.
- `inventory: a placeholder with nothing found says so` — early bank without food.
- `inventory: a MinPrice cell takes the first found of its items`.
- `inventory: a missing consumable is replaced by the best found member of its class` — a Manta ray cell with the mid bank → `substitute`, `chosen` Shark, `INV_SUB_CLASS`.
- `inventory: a super antifire is replaced by an antifire with the shield warning` — an Extended super antifire(4) cell with the mid bank → `chosen` Extended antifire, `warning` `INV_NEEDS_SHIELD`.
- `inventory: an anti-venom is replaced only by Antidote++` — with Antidote++(4) held → substitute; with only Superantipoison held → `missing`.
- `inventory: a blighted item is replaced by its plain version, never the reverse` — the item slice has no blighted item; the test adds one row ("Blighted manta ray") to an index of its own.
- `inventory: Cooked karambwan and Saradomin brew are never substituted`.
- `inventory: a gear switch is found, replaced from the special list, or missing` (bank mode).
- `inventory: Recommended mode does not replace a gear switch from the special list` — the same cell and bank as the replaced case above, mode `recommended` → `missing`, `INV_SWITCH_MISSING`, no `chosen`.
- `inventory: a Divine rune pouch satisfies a Rune pouch cell; a Rune pouch only partly satisfies a Divine one` — late bank (Divine rune pouch), a Rune pouch cell → `owned` with `INV_DOSE { wikiItem: 'Rune pouch', found: 'Divine rune pouch' }`; mid bank (Rune pouch), a Rune pouch cell → `owned` with `INV_WIKI`; mid bank, a Divine rune pouch cell → `partial`, `INV_PARTIAL { have: 0, need: 1 }`.
- `inventory: the two-potion member is named as the amendment names it` — a Super combat potion(4) cell, a bank with Super attack(4) and Super strength(4) and no combat potion: `substitute`, the picture is Super attack, the reason's `chosen` is `Super attack with Super strength`; with only one of the two held the member is not chosen.
- `inventory: with an unknown bank nothing is annotated` — Vorkath `#g0`'s inventory, the mid account without its bank section, both modes: `annotated false`, `why 'bankUnknown'`; all 28 cells have `status`, `reason`, `have`, `need`, `chosen` and `warning` `null`; `lines` is `[]`; no reason anywhere in the result has a code that starts with `INV_` except the rune pouch's `INV_RUNES`; no price appears; the cells still carry `raw`, `qty` and `noted` in wiki order.
- `inventory: with a partial index nothing is annotated and supplyGaps is empty` — a context built with an index made without item rows, the mid bank (40 Prayer potion(4), 200 Shark): `annotated false`, `why 'noItemIndex'`, no cell status; `supplyGaps` returns `[]`, not "a prayer restore".
- `inventory: rune pouch runes carry have and need` and `… pouchFound`.
- `inventory: an unresolved cell is shown as written`.
- `inventory: a missing item carries its price when prices are known and none when they are not`.
- `inventory: Recommended mode does not substitute`.
- `inventory: an overflow cell is annotated and the grid keeps 28 cells`.
- `inventory: found special-attack weapons are added as lines, not as cells`.
- Further: `inventory: a noted cell keeps its mark and counts like any other`; `… a stack of a gear switch that is held in part is partly found`; `… another version of the item on the same page is named, not called a part`; `… says nothing of a class the table does not have`; `… annotates the inventory of Vorkath for the mid bank` (every status of the 28 slots, the eleven lines, the pouch); `… annotates an inventory that belongs to no variant`.
- `checkInventory: finds nothing on an inventory as it was annotated`; `… reports a planted violation` (one per rule of rule 17).
- `supplyGaps: nothing for an unknown bank`; `… food and prayer restore are named when none is found`; `… an antifire cell with no antifire and no super antifire is named`; `… an anti-venom cell is covered by Antidote++`; `… reads the first inventory of the variant, in the order of the classes`.

**Tests to write first — `recommended.test.js`**
- `recommended: the rows equal the parsed table` — Vorkath `#g0`: every slot, row, part, tier and wiki name in the same order.
- `recommended: a tick appears exactly on items found in the bank` — mid bank.
- `recommended: a group is ticked when a member is found and names the member`.
- `recommended: a name that is no equipment is never ticked` — "Trouver parchment" held.
- `recommended: an item without a price has price null, never 0`; `… an owned item has no price`; `… an untradeable item is marked as such`.
- `recommended: conditions carry their status` — Slayer helmet (i) off task → "on task", `unmet`.
- `recommended: firstOwned points at the first row with a found item`.
- `recommended: no field of the result is a total` — no key named like total, sum or cost anywhere in the result.
- Further: `recommended: the rows equal the parsed table on every golden page` (454 lists of 53 tables); `… nothing is ticked while the bank is unknown`; `… a condition on the weapon in hand has no answer, because nothing is chosen`; `… is plain data and the same on a second run`; `exampleLoadouts: marks the worn items of an example loadout that are found`; `… lists every loadout of a variant, and none for a variant without one`.

**Tests to write first — additions**
- `buildSetup: no bank section gives BANK_UNKNOWN, no slots, and Recommended still builds` — mid account without its bank section: bank mode has the blocker and `{}`; recommended mode has all rows, no tick, and `BANK_UNKNOWN` among its notes.
- `buildSetup: no bank section — no inventory cell has a status, a reason or a price, in both modes` (R6) — the same account, Vorkath `#g0` and Yama's variants: every inventory has `annotated false`; no cell and no overflow cell carries a `status`; no reason of the whole result has the code `INV_MISSING`, `INV_PLACEHOLDER_NONE`, `INV_SWITCH_MISSING` or `INV_PARTIAL`; no loadout item is marked owned; `checkSetup` returns `[]`.
- `buildSetup: no bank section gives no variant reason in Recommended mode either`.
- `buildSetup: no slayer section gives ON_TASK_UNKNOWN and skips the Slayer helmet` (§18.2).
- `buildSetup: an example variant shows its loadout with owned marks in both modes` — Zulrah `#l3` "Ranged Only"; its `variantReason` is `null` unless it is the stored choice, then `VARIANT_USER`.
- `buildSetup: an example variant with an unknown bank builds without throwing` — Zulrah `#l3`, the account without its bank section, both modes (this is the case that threw when `VARIANT_DEFAULT` was built with `null` numbers).
- Further: `buildSetup: the notes of Recommended mode come in the order of §16.6`; `… bank mode replaces in the inventory, Recommended does not`; `… throws for a mode it does not have` (replaces task 11's test of the mode that was not built yet); `context: refView shows a wiki name by its page, namedId says which item the name itself names`.
- `golden: Vorkath — the inventory pairs through the style and its placeholders are class cells` — `#g0` has one inventory; its `{{Cheap food}}` and `{{Cheap prayer}}` cells are `placeholder`.
- `golden: Zulrah — table variants have no inventory, the five loadouts have one`.
- `golden: Yama — every variant's inventories are annotated without loss`.
- `invariants`: rule 10 for every golden page, variant and each of the four banks (`invariants: inventories keep 28 cells in wiki order and no count exceeds the bank`: 49 of the 83 variants have an inventory; four banks, both modes); `… Recommended rows equal the parsed table and show no total` for every golden table variant (53 tables, four banks); `… every golden page, every variant, both modes, without a bank section: checkSetup returns []`; and in `… checkSetup reports a planted violation` one planted fault per rule of rule 17 and of the Recommended lists.

**Acceptance.** The three checks. The report repeats Q3 with the two inventory lines of the decision table.

**Commit.** `feat: annotate wiki inventories and add the Recommended setup`

---

### Task 13 — Boss page and Bossing Ladder parsers

**Files**
- Create: `src/shared/bosses/bossPage.js`, `src/shared/bosses/ladder.js`, `src/shared/bosses/wikiTable.js` (the table reader both parsers stand on; not in the first plan)
- Modify: `src/main/wiki/bossSources.js` (the `boss-pages` loader validates with the two parsers), `src/shared/setup/wikitext.js` (adds `topLevel`; not in the first plan), `test/shared/setup/data.js` (adds `bossRows()`, `ladderRows()`)
- Test: `test/shared/bosses/bossPage.test.js`, `test/shared/bosses/ladder.test.js`, `test/shared/bosses/wikiTable.test.js`, `test/shared/setup/wikitext.test.js` (the `topLevel` cases), `test/main/wiki/bossSources.test.js`

**Interfaces**
- Consumes: `stripInert`, `plainText`, `headingPathAt` (task 6); `SKILL_KEYS` (`src/shared/skills.js`).
- Produces: `parseBossPage`, `scpOf`, `parseLadder`, `LADDER_TIERS`, `wikiTables` (contract 5.12); `topLevel` (contract 5.7).

**Behaviour — tables (both pages)**
0. `wikiTables(text)` reads every table. A cell is a template, a link, a picture or words standing side by side; `topLevel()` cuts a text into these pieces, and both parsers match a cell by its pieces instead of by a pattern over the raw text, so a bar, a line break or an "or" inside a template or a link separates nothing.

**Behaviour — `Boss` page (§13.1, D8, D9)**
1. Tables run from a line starting `{|` to a line starting `|}`. Header cells are the lines starting `!`; the first header spans two columns (name and picture), so a data row has one cell more than there are headers. Rows are separated by lines starting `|-`. A cell is a line starting `|`; following lines that start with neither `|` nor `!` continue it. A leading `style="…"|` is cut off a cell. Made precise in task 13: cells are found by column, so `colspan` and `rowspan` are honoured (the first header stands above two columns; the two wardens of the Tombs of Amascut share one cell); several cells on one line (`a || b`, `A !! B`) are read; a caption line (`|+`) is no cell; a row separator opens a row also when no cell follows. Two separators of the page stand directly before a table end (behind Yama and behind Vardorvis), which is why the page has 97 rows of which 95 name a boss.
2. A row's `names` are the link targets of its first cell (`[[Brutus]] &<br/>[[Demonic Brutus]]` gives two). `section` is the heading path joined with " > ". A picture is no link. A target is kept as written, an `#anchor` included.
3. A table without a header "Requirements" gives rows with `lines: []` and `hard: []`. The header is compared as plain text without regard to case.
4. The requirements cell is split into lines at `<br>` in any spelling (`</br>` too), outside templates and links. Empty lines (also a line of markup that shows a reader nothing and names nothing, such as `&nbsp;`), lines that hold a footnote alone, and `{{NA}}` are dropped. `lines` holds each remaining line as a reader sees it, as plain text: an item by its name (or its `txt`), a level as "Ranged 70", footnotes removed, the connector kept ("Rope (x2) or"). 57 rows of the page have lines.
5. Each line ends with a connector or none: ", or" and "or" → `or`; "and" → `and`. The connector is cut off before the line is read. A connector is a whole word ("Full armor" ends with none). The same word at the start of a line ("or {{plink|Knife}}", or on a line of its own) joins that line to the line before; without this such a line would become a `manual` requirement of its own and the boss would ask for both. The page itself writes connectors at line ends only.
6. A line becomes one requirement:
   - `{{SCP|Quest}} [[Q]]` (the word in any case) → `{ t: 'quest', quest: Q, state: 'completed' }`; with "(partially)" after the link, `state: 'started'`. Several such on one line joined by "or" → `any`. Q is the link target, not its label.
   - `{{SCP|diary}} [[Page|Label]]` → `{ t: 'diary', area, tier }` with the tier from the label's first word (easy, medium, hard, elite; in lower case) and the area from the link target without " Diary"; unreadable → `manual`.
   - `{{SCP|Combat|N…}}` followed by a footnote → dropped (D8). Without a footnote → `{ t: 'combat', level: N }`. Any footnote counts (the Alchemical Hydra's says who assigns the task), written as `{{efn}}` or as a `<ref>` tag. N is 3 to 126.
   - `{{SCP|<Skill>|N…}}` for a skill name → `{ t: 'skill', skill, level: N }`. N is 1 to 99, written `N` or `N+`; the template is the whole line.
   - `{{plink|X…}}` → `{ t: 'item', anyOf: [], names: [X] }`. "(x2)" is ignored. With "(first time only)" → `{ t: 'any', of: [{ t: 'kc', boss: '$self', n: 1 }, item] }`. X is the first parameter (the page), not `txt` or `pic`: "Light source", "Slash weapon".
   - `[[A]] or [[B]] Slayer task`, `[[A]] Slayer task` → `{ t: 'slayerTask', monsters: [A, B] }`. Any number of links, separated by "or" or a comma; the monsters are the link targets as written ("spider").
   - Anything else, including a line with a bracketed remark other than the three above → `{ t: 'manual', text }` with the line's plain text. The text is the line as `lines` has it, without its connector; a template the grammar does not know is named with its parameters ("Coins 100000"), and a line that shows a reader nothing is named by what it is written with, so the text is never empty.
   Footnotes on other lines are removed before reading.
7. Lines are combined with `and` binding tighter than `or`; a line without a connector ends its group. `hard` is the list of groups in order: a group of one line is that requirement, otherwise an `any` whose parts are single requirements or `all`s. Made precise in task 13: a group joined by "and" alone gives its lines as entries of their own (no `any` of one part, no `all` at the top, where everything has to hold anyway); the connector of the last line of a cell joins nothing; and a waived combat level that stands in a group falls away next to "and", while a way of an "or" group that consists of waived lines alone settles the group, which then asks for nothing (one way in can always be had by asking the Slayer master). No line of the page is such a case.

**Behaviour — `Guide:Bossing Ladder` (§13.1)**
8. A level-2 heading containing "tier" sets the tier: Easy, Medium, Hard, Elite, Master, Grandmaster. Rows of the tables under it belong to it. The heading is read as plain text and must hold the word "tier" and the name of a tier as a whole word ("Grandmaster Tier" is not the Master tier). A table under a level-2 heading that names no tier, or under none, yields no rows; a deeper heading changes nothing.
9. A row's `names` are the first positional parameter of every `{{Plink|…}}` in its first cell and every plain link target there. `label` is the first Plink's `txt` parameter, else the names joined with " & "; plain text after the last template (such as "(Solo)") is appended. Made precise in task 13: the names stand in the order of the cell and as written ("Yama#Contracts"); `{{Plinkp}}` (a picture alone) and a picture name nothing; the appended words are those behind the last template **or link** ("God Wars Dungeon bosses (Teams)", whose first cell holds a picture template, a plain link and words). A row without cells has `names: []` and `label: ''`.
10. The second cell is split into blocks at blank lines. In a block, the whole word "or" in any case, outside templates, separates alternatives. An alternative's levels are its `{{SCP|<Skill>|N}}` and `{{SCP|<Skill>|N+}}` entries for skill names. Alternatives and blocks without a level are dropped. `quests` are the link targets after each `{{SCP|Quest}}` in the cell. Made precise in task 13: an "or" inside a link separates nothing either; a level is 1 to 99; a quest is the link that stands directly behind the icon (white space between), and each quest is listed once. Measured on the page: 230 levels, and Zalcano is the only row without one.

**Behaviour — loader**
11. `boss-pages` fails when `parseBossPage` gives fewer than 40 rows with a name or fewer than 30 rows with requirement lines, or when `parseLadder` gives fewer than six tiers or fewer than 50 rows. These replace the two text checks of task 8. The limits are `minBossRows`, `minRequirementRows`, `minLadderTiers`, `minLadderRows` of `DEFAULT_LIMITS`; the fixture pages give 95, 57, 6 and 71. A failure is a `WikiError` of kind `invalid` whose message holds the host, the page title and two counts ("oldschool.runescape.wiki: the page Boss has 0 rows with requirements, expected at least 30").

**Tests to write first** (fixtures `boss.wiki.txt` and `ladder.wiki.txt`, whole pages)
- `bossPage: reads 97 rows in 12 tables` — rows per table in page order: 25, 9, 14, 5, 3, 8, 5, 3, 6, 6, 6, 7.
- `bossPage: tables without a Requirements column give no lines` — the Wilderness table (Callisto and the others).
- `bossPage: a quest` — Vorkath → `[quest Dragon Slayer II]`; Zulrah → `[quest Regicide]`.
- `bossPage: levels and items` — Kree'arra → `[skill ranged 70, item Mith grapple]`; K'ril Tsutsaroth → `[skill hitpoints 70]`.
- `bossPage: a styled cell and a first-time item` — Commander Zilyana → `[skill agility 70, any[kc $self 1, item Rope]]`.
- `bossPage: "or" chains` — General Graardor → `[skill strength 70, any[item Hammer, item Dragon warhammer, item Elder maul]]`; Kalphite Queen → `[any[item Rope, diary Desert hard]]`; Sarachnis → `[any[item Slash weapon, item Knife, item Aranea boots]]`.
- `bossPage: "and" binds tighter than "or"` — Dagannoth Rex → `[any[manual "Another player", all[item Pet rock, item Rune thrownaxe], skill agility 85]]`.
- `bossPage: a combat level with the waiver footnote is dropped` — Abyssal Sire → `[skill slayer 85, any[quest Enter the Abyss, quest Fairytale II - Cure a Queen (started)], slayerTask [Abyssal demon, Abyssal Sire]]`, no `combat` entry.
- `bossPage: Slayer bosses` — Kraken → `[skill slayer 87, skill magic 50, slayerTask [Cave kraken, Kraken]]`; Grotesque Guardians has `any[kc $self 1, item Brittle key]`.
- `bossPage: an unknown remark is manual` — Brutus has names `[Brutus, Demonic Brutus]` and `[quest The Ides of Milk, manual "Desert Treasure II (demonic)"]`.
- `bossPage: {{NA}} means none` — Scurrius → `[]`.
- `ladder: six tiers with 7, 17, 20, 13, 8 and 6 rows`.
- `ladder: levels and a quest gate` — Vorkath: Elite, `[[[ranged 80, defence 75]]]`, quests `[Dragon Slayer II]`.
- `ladder: "or" makes alternatives` — Giant Mole: one block, alternatives `[attack 60, strength 60]` and `[magic 60]`.
- `ladder: a blank line starts a new block` — Scurrius: block 1 with alternatives `[attack 40, strength 40, defence 40]`, `[ranged 40]`, `[magic 40]`; block 2 `[prayer 43]`.
- `ladder: "for" is not "or"` — Barrows: one block, one alternative `[magic 35, prayer 43]`, quests `[Priest in Peril]`.
- `ladder: a row can name two bosses` — `[Obor, Bryophyta]`; `[Crazy archaeologist, Chaos Fanatic]`.
- `ladder: a label keeps its remark` — K'ril Tsutsaroth's label ends with "(Solo)"; its alternatives are `[attack 85, strength 85]` and `[ranged 85, defence 80]`.
- `ladder: a quest link target is kept in full` — Duke Sucellus → `Desert Treasure II - The Fallen Empire`.
- `ladder: a row without levels has no level groups` — Zalcano, quests `[Song of the Elves]`.
- `boss-pages: a page the parsers cannot read fails the load`.

Written in task 13 besides these: `wikiTables` (spans, attributes, cells on one line, captions, separators, every row of both pages has a cell for every column); `topLevel` (in `wikitext.test.js`); `bossPage: one line` and `bossPage: lines of one cell` (each branch of rules 4 to 7 on a one-row page); the counts 95 and 57; that only the Dagannoth Kings and Brutus hold a `manual` requirement; `ladder: labels the 71 rows`; `ladder: tiers` and `ladder: one row`; and for the loader each of the four limits at its figure and one above it.

**Open points found in task 13.**
- Rule 6 drops the Alchemical Hydra's combat level 75 with the six waived ones, because it carries a footnote too. That footnote says Konar is the only master who assigns Hydras; 75 is what Konar asks of every player and is not waived. Nothing is locked wrongly by the drop, but a requirement the wiki states is not shown. Keeping it would mean reading the footnote's words (`cellFootnotes` of task 6 resolves a footnote by its name), which makes the drop of the other six depend on the wiki's wording.
- For tasks 14 and 15: the page's requirement items are named as the page links them, and two of those names are no single item ("Light source", "Slash weapon"). Eight ladder rows are no hiscores activity of their own (Barbarian Assault, God Wars Dungeon bosses (Teams), Demonic gorillas, Tormented Demon, Demonic Brutus, Yama's Contracts, Awakened Desert Treasure II Bosses, Grandmaster Combat Achievements). The ladder links one quest in lower case ("Ides of milk"); the name matching of task 2 finds "The Ides of Milk".

**Acceptance.** The three checks.

**Commit.** `feat: parse the Boss page and the Bossing Ladder`

---

### Task 14 — The boss catalogue table (`boss-keys.json`)

Data curation. The only logic is the validator.

**Files**
- Create: `src/shared/data/boss-keys.json`, `scripts/data/build-boss-keys.mjs`
- Modify: `src/shared/data/index.js` (adds `bossKeys`), `src/shared/data/validate.js` (adds `validateBossKeys`, `bossKey`, `bossActivities`); not in the first plan: `scripts/data/saved.mjs` (`loadSaved` also reads RuneLite's `ChatCommandsPlugin.java` and its task names), `test/shared/setup/data.js` (`tables()` also reads `boss-keys.json`)
- Test: `test/shared/data/bossKeys.test.js`; `test/shared/data/curated.test.js` (its test of `tables` now expects the boss table beside the six item tables)

**Interfaces**
- Consumes: `parseBossPage`, `parseLadder` (task 13); `normaliseMonsterRows` (task 8); `describeReq` (task 2); `normaliseGearBucketRows` (task 7); `savedData` (task 5); `loadSaved` (task 3); `test/fixtures/hiscores-main.json`.
- Produces: `boss-keys.json`, `validateBossKeys`, `bossKey`, `bossActivities` and the exports of `build-boss-keys.mjs` (contract 5.6).

**Behaviour**
1. The catalogue has one row for each of the 71 boss activities of the official hiscores: the entries of `test/fixtures/hiscores-main.json` from "Abyssal Sire" to "Zulrah". The 20 entries before them (Grid Points to Collections Logged) are not bosses and get no row.
2. `key` is the hiscores name in lower case with apostrophes removed and every other run of characters outside `a-z0-9` turned into one `-`: "K'ril Tsutsaroth" → `kril-tsutsaroth`, "Kree'Arra" → `kreearra`, "Chambers of Xeric: Challenge Mode" → `chambers-of-xeric-challenge-mode`.
3. Seed for `strategyPage`, measured against the 155 saved pages. A page name below is the full title; "(name)" stands for `<hiscores name>/Strategies` as the saved page list spells it.

   | Rows | `strategyPage` |
   | --- | --- |
   | Abyssal Sire, Alchemical Hydra, Amoxliatl, Araxxor, Artio, Brutus, Callisto, Calvar'ion, Cerberus, Chambers of Xeric, Chaos Elemental, Chaos Fanatic, Commander Zilyana, Corporeal Beast, Doom of Mokhaiotl, Duke Sucellus, General Graardor, Giant Mole, Grotesque Guardians, Hespori, Kalphite Queen, King Black Dragon, Kraken, K'ril Tsutsaroth, Mad Angel, Maggot King, Nex, Phosani's Nightmare, Phantom Muspah, Sarachnis, Scorpia, Scurrius, Skotizo, Spindel, Tempoross, The Hueycoatl, The Leviathan, The Whisperer, Theatre of Blood, Tombs of Amascut, Vardorvis, Venenatis, Vet'ion, Vorkath, Wintertodt, Yama, Zalcano, Zulrah | (name) |
   | Crazy Archaeologist | `Crazy archaeologist/Strategies` |
   | Deranged Archaeologist | `Deranged archaeologist/Strategies` |
   | Kree'Arra | `Kree'arra/Strategies` |
   | Shellbane Gryphon | `Shellbane gryphon/Strategies` |
   | Thermonuclear Smoke Devil | `Thermonuclear smoke devil/Strategies` |
   | Mimic | `The Mimic/Strategies` |
   | Nightmare | `The Nightmare/Strategies` |
   | The Royal Titans | `Royal Titans/Strategies` |
   | Barrows Chests | `Barrows/Strategies` |
   | Dagannoth Prime, Dagannoth Rex, Dagannoth Supreme | `Dagannoth Kings/Strategies` (shared) |
   | Lunar Chests | `Moons of Peril/Strategies` |
   | Sol Heredit | `Fortis Colosseum/Strategies` |
   | TzKal-Zuk | `Inferno/Strategies` |
   | TzTok-Jad | `TzHaar Fight Cave/Strategies` |
   | Chambers of Xeric: Challenge Mode | `Chambers of Xeric/Challenge Mode/Strategies`, with `morePages: ["Chambers of Xeric/Challenge Mode"]` |
   | Theatre of Blood: Hard Mode | `Theatre of Blood/Hard Mode` |
   | Tombs of Amascut: Expert Mode | `Tombs of Amascut/Strategies` (shared) |
   | Bryophyta, Obor, The Gauntlet, The Corrupted Gauntlet | `null` (the wiki has no gear table) |

4. The other columns:
   - `wikiPage`: the boss's own page (Barrows Chests → `Barrows`; Lunar Chests → `Moons of Peril`; Sol Heredit → `Sol Heredit`; The Gauntlet → `The Gauntlet`; The Corrupted Gauntlet → `The Gauntlet`).
   - `monsters`: the `infobox_monster` rows that are the boss. Grotesque Guardians → Dusk and Dawn; Barrows Chests → the six brothers; The Gauntlet → Crystalline Hunllef; The Corrupted Gauntlet → Corrupted Hunllef; raids and skilling bosses without a monster row → `[]`. Where a page holds several monsters, `subs` names the boss's own versions.
   - `bossPageNames`: the link targets of the boss's row on the page `Boss` (Nightmare → `The Nightmare`; The Royal Titans → `Royal Titans`; Barrows Chests → the six brothers' names). `[]` when the page has no row for it.
   - `ladder` (D20): the link target of its ladder row (Artio → `Callisto`; Spindel → `Venenatis`; Calvar'ion → `Vet'ion`; the Dagannoth rows → `Dagannoth Kings`; Lunar Chests → `Moons of Peril`; Barrows Chests → `Barrows`). Where two rows share a link target, the second boss names its row by the row's label: The Corrupted Gauntlet → `The Corrupted Gauntlet`; Tombs of Amascut: Expert Mode → the label of the Grandmaster row. Chambers of Xeric: Challenge Mode and Theatre of Blood: Hard Mode have link targets of their own. `null` when the ladder has no row for the boss.
   - `slayerTaskName`: the 36 names of §11.2, each on the row of its boss; "Dagannoth Kings" on all three Dagannoth rows; "Barrows Brothers" on Barrows Chests; "The Cave Kraken Boss" on Kraken; "TzTok-Jad", "TzKal-Zuk", "Crazy Archaeologists", "Deranged Archaeologist", "The Thermonuclear Smoke Devil", "The Shellbane Gryphon" on theirs. `null` elsewhere.
   - `caMonsters`: the bucket's `monster` values for the boss (Barrows Chests → `Barrows`; Lunar Chests → `Moons of Peril`; Sol Heredit → `Fortis Colosseum`; The Leviathan → `Leviathan`; The Whisperer → `Whisperer`; The Royal Titans → `Royal Titans`; Mimic → `The Mimic`; Nightmare → `The Nightmare`; The Gauntlet → `Crystalline Hunllef`; The Corrupted Gauntlet → `Corrupted Hunllef`; Shellbane Gryphon → `Shellbane gryphon`). `[]` when the bucket has none (Artio, Calvar'ion, Spindel).
   - `moneyMaking`: every `money_making_guide` page for the boss, with its full page name.
   - `rlKey`: the name RuneLite's Chat Commands plugin stores the kill count under, in lower case. Read `longBossName` and the kill-message handling in `SAVED/rl-research-7f3a/ChatCommandsPlugin.java`: a colon is removed ("theatre of blood hard mode") and "Barrows chest" is stored as "Barrows Chests". A key that cannot be read from that file is the hiscores name in lower case without colons, with `rlKeyVerified: false`.
   - `hardOverride`: `null` unless the build script flags the row (rule 6) and a decision was made. Decisions go in with a `source` and are listed in the task report. Expected flags: Brutus (the "(demonic)" line belongs to Demonic Brutus → override `[quest The Ides of Milk]`) and Giant Mole (a "Light source" is no single item and the list of light sources was not compiled, §11.5 → override `[item Spade]`; the light source stays a reminder the app cannot check). The three Dagannoth Kings and Sarachnis are not flagged: their `manual` parts sit inside an `any`, and the group is `met` as soon as another part is.
5. `build-boss-keys.mjs --saved <dir> --propose` prints, for each of the 71 names, the candidates it finds in the full saved data for every column (the gear page whose title without "/Strategies", lower-cased and without a leading "the ", equals the name; monster rows of the same page; Boss-page rows; ladder rows; Combat Achievement monsters; money-making pages whose name contains the boss's). It writes nothing. A person completes the table from it and from the seed above.
6. `build-boss-keys.mjs --saved <dir>` (no flag) validates the committed table with `complete: true` against the full saved data, and prints for every row its page-derived hard requirements, marking rows that contain a top-level `manual` requirement and have no `hardOverride` as "needs a decision". It ends with `71 rows, N problems, M rows need a decision` and exits non-zero when N or M is above 0.
7. `validateBossKeys`:
   1. every boss activity of `hiscoresNames` (the names from "Abyssal Sire" on) has exactly one row, and no row has another `hiscores` value;
   2. keys are unique and equal the slug of rule 2;
   3. `strategyPage` and `morePages` are in `gearPages`; a row with `strategyPage: null` has `morePages: []`;
   4. every `monsters` page, and every `subs` entry, exists in `monsterRows`;
   5. every `bossPageNames` entry is a name on the Boss page; `ladder` is a ladder name or `null`;
   6. `slayerTaskName` is one of `slayerBossTaskNames` or `null`, and each of those names is on at least one row;
   7. `caMonsters` are bucket values; `moneyMaking` are bucket pages;
   8. `rlKey` is non-empty and lower case; `rlKeyVerified` is a boolean;
   9. `hardOverride` is `null` or a list of well-formed requirements; `source` is a wiki URL.
   With `complete: false`, rules 3, 4, 5 and 7 skip references the given slices do not contain.

**As built in task 14** (the exact signatures are in contract 5.6)
- Rule 4, what was decided where the plan gave an example only:
  - `name` is the hiscores name on 70 rows and "Kree'arra" on one (the hiscores write "Kree'Arra", unlike the game, the wiki and the Slayer task).
  - `wikiPage` differs from the hiscores name on 14 rows; besides those of rule 4: Crazy archaeologist, Deranged archaeologist, Kree'arra, The Mimic, The Nightmare, Shellbane gryphon, Royal Titans, Thermonuclear smoke devil, `Chambers of Xeric/Challenge Mode`, `Theatre of Blood/Hard Mode`, and `Tombs of Amascut` for Expert Mode.
  - `monsters`: Lunar Chests → Blood Moon, Blue Moon and Eclipse Moon; The Royal Titans → Branda the Fire Queen and Eldric the Ice King; Zalcano has monster rows and names them; the six raids, Tempoross and Wintertodt → `[]`. `subs` is set on two rows: Kraken → `["Kraken#Kraken"]` (the page also holds the Whirlpool) and The Hueycoatl → its `Normal`, `Shielded` and `Defeated` rows (the page also holds its body and tail, which the calculator lists without attributes). On every other page all rows are the boss (quest, awakened and phase versions included).
  - `bossPageNames`: Lunar Chests → the three Moons; The Gauntlet → `Crystalline Hunllef`; The Corrupted Gauntlet → `Corrupted Hunllef`; Deranged Archaeologist → `Deranged Archaeologist` (the page Boss writes it with a capital A, the ladder without). The six raids → `[]`: the page lists a raid's bosses under a heading, has no row for the raid, and those rows have no requirements.
  - `ladder`: no row is `null`. Shellbane Gryphon → `Shellbane Gryphon` (the ladder's spelling); Phosani's Nightmare → its own link target in the row it shares with The Nightmare.
  - `caMonsters`: also Kree'Arra → `Kree'arra`. 600 of the 655 tasks are joined; the 23 monsters on no row are no hiscores boss (among them `Theatre of Blood: Entry Mode`, `Tombs of Amascut: Entry Mode` and `TzHaar-Ket-Rak's Challenges`).
  - `moneyMaking`: 59 rows have at least one guide. Judgements: all three Tombs of Amascut guides are for a raid level of 300 or more and stand on the Expert Mode row, none on the plain row; Sol Heredit has "(Wave 12)" and not "(Wave 1)"; Yama has "Killing Yama (solo)" and not the four contract guides (the ladder treats Yama's Contracts as a row of its own); The Royal Titans have the two "Looting …" guides; Lunar Chests have "Moons of Peril" and "Killing Blood Moon"; the Dagannoth "Solo tribrid" guide stands on all three kings.
  - `rlKey`: `rlKeyOf()` reads it from the plugin's source. A hiscores name that `longBossName` is asked with gives the name it answers ("The Gauntlet" → `gauntlet`, "Lunar Chests" → `lunar chest`, the three names with a colon); a name it answers with, or that the kill message is renamed to, stands for itself (48 rows verified). The 23 others (Araxxor, Artio, Brutus, Bryophyta, Callisto, Chaos Fanatic, Hespori, Kraken, Mad Angel, Maggot King, Mimic, Nex, Obor, Sarachnis, Scorpia, Scurrius, Shellbane Gryphon, Skotizo, Spindel, The Royal Titans, Yama, Zalcano, Zulrah) appear nowhere in the file: `rlKeyVerified: false`.
  - `hardOverride`: the two expected rows and one more. Brutus → `[{ t: 'quest', quest: 'The Ides of Milk', state: 'completed' }]`, sources the pages Brutus, Boss and Guide:Bossing Ladder. Giant Mole → `[{ t: 'item', anyOf: [952], names: ['Spade'] }]`, sources Giant Mole and Boss. **Not flagged by the script, decided in task 14:** Tombs of Amascut: Expert Mode → `[{ t: 'quest', quest: 'Beneath Cursed Sands', state: 'completed' }]`, sources Tombs of Amascut and Guide:Bossing Ladder. The raid has no row on the page Boss, and of its two ladder rows only "300+ Raid level" names the quest that opens the raid; the row "500+ Raid level", which D20 gives to Expert Mode, names none. Without the override Expert Mode would ask for nothing and could read as ready next to a locked "Tombs of Amascut". Rule 6 cannot flag this: it sees what a page says, not what it leaves out.
  - `source`: the URL of `wikiPage`; on the three rows with an override a list that starts with it.
- Rule 5: without the plugin's source `proposeRow` proposes the hiscores name in lower case as the key, not verified.
- Rule 6: "page-derived" is what the page `Boss` gives (`pageHard`); the ladder's quests and the Slayer level of the monster rows are added by the catalogue of task 15 and can never be `manual`. Besides `validateBossKeys` the script checks what needs the saved data: every `rlKey` against `rlKeyOf`, the 36 boss-task names against RuneLite's 152 task names, the item ids of an override against the item index, and each row's own page. It prints the keys of the rows with `rlKeyVerified: false` before the closing line.
- Rule 7: `hiscoresNames` is the whole list of activity names; the validator cuts the bosses out. A list that is `null` is not checked against at all, so a test can check the sources the fixtures hold whole with `complete: true` and leave the monster rows out. The fixtures hold the Boss page, the ladder, the Combat Achievements and the guides whole, and 152 of the 155 gear pages (those of `weapon-lists.json`), which include every page the table names.

**Open points found in task 14.**
- Tombs of Amascut: the ladder has two rows, "300+ Raid level" (Master) and "500+ Raid level" (Grandmaster). D20 gives the first to the plain activity and the second to Expert Mode. In the game Expert Mode begins at raid level 300 (this is game knowledge, not read from the saved data; the saved guides agree in so far as "Tombs of Amascut (Expert)" exists beside two guides for raid levels 450 and 545), so both ladder rows describe Expert Mode: the plain row's tier and recommended levels are those of a harder raid than the activity it stands for. Left as D20 says; the alternative is `ladder: null` on the plain row and the "300+" label on the Expert Mode row.
- Artio, Calvar'ion and Spindel have `slayerTaskName: null` as rule 4 says. The saved page `Spindel/Strategies` says "If on a Venenatis or spider Slayer task", so a Venenatis boss task counts for Spindel in the game (and presumably Callisto for Artio, Vet'ion for Calvar'ion). `bossOnTask` of task 15 will answer `false` for them on such a boss task; a task of their category (Spiders, Bears, Skeletons) is found. Putting the stronger form's task name on these rows makes two rows carry one task name, with the weaker form first in table order (Spindel stands before Venenatis); whoever maps a task name to a boss (stage 3a) must then prefer the row whose name is the task's.
- Doom of Mokhaiotl: 14 of its 23 monster rows are the forms "(Shielded)" and "(Burrowed)", which the calculator does not list, so their attributes are unknown when attributes come from the calculator; `subs` cannot leave them out, because they share their versions ("Delve 2") with the boss's own rows. `evaluateCondition` then answers `unknown` for a `targetAttribute` condition on that boss. A `names` filter beside `subs` would fix it; it needs a contract change.
- For task 15: `monsters` are matched as `row.page === page && (subs === null || subs.includes(row.sub))`. The Barrows brothers carry only the category "Bosses", so Barrows Chests has no category. Amoxliatl's rows carry Slayer level 48 (their category is Lesser Nagua), which rule 5 of task 15 will add as a requirement although neither the page Boss nor the ladder states it.

**Tests to write first** (fixtures; `complete: false`)
- `boss-keys: every hiscores activity from "Abyssal Sire" on has exactly one row` — 71 rows; the 20 earlier activities have none.
- `boss-keys: keys are unique slugs of the hiscores names`.
- `boss-keys: the table is sound against the fixture slices` — `validateBossKeys` returns `[]`.
- `boss-keys: the three Dagannoth Kings share one strategy page and one Slayer task name`.
- `boss-keys: TzKal-Zuk points at Inferno/Strategies and Sol Heredit at Fortis Colosseum/Strategies`.
- `boss-keys: Bryophyta, Obor and the two Gauntlets have no strategy page`.
- `boss-keys: all 36 boss-task names of §11.2 are assigned` — the test holds the 36 names.
- `boss-keys: the Vorkath row` — pin the whole row.
- `boss-keys: every row has a source on oldschool.runescape.wiki`.
- `validateBossKeys: reports a missing boss, a duplicate key, a key that is not the slug, an unknown strategy page, an unknown monster row and an unassigned boss-task name` — one planted fault each.

Written in task 14 besides these, in the same file: `boss-keys` pins of every column (the strategy pages of rule 3, names and wiki pages, monsters, ladder rows with their tiers, Combat Achievement monsters, guides, RuneLite keys, the three overrides) and `every reference into a source the fixtures hold whole is followed`; `validateBossKeys` on a table of three rows (each rule, each shape, each kind of requirement in an override, `complete` and a list that is not given); `build-boss-keys` (`rlKeyOf` and `rlKeyProblems` on a cut of the plugin's source, `referenceLists`, `proposeRow`, `pageHard`, `checkTable`).

**Acceptance.**
```
node scripts/data/build-boss-keys.mjs --saved "<SAVED>"    → "71 rows, 0 problems, 0 rows need a decision", exit code 0
```
The report lists every `hardOverride` with its reason and every row with `rlKeyVerified: false`. The three checks.

**Commit.** `data: add the boss catalogue table for all 71 hiscores bosses`

---

### Task 15 — Boss catalogue, onTask and readiness

**Files**
- Create: `src/shared/bosses/catalogue.js`, `src/shared/bosses/onTask.js`, `src/shared/bosses/readiness.js`
- Modify: `test/shared/setup/data.js` (adds `catalogue()`, `entry(key)`, `readinessFor(key, account, more = {})`, and, not in the first plan, `catalogueInput()`, what `buildCatalogue` takes over the fixtures, and `readinessCall(boss, account, bosses)`, the SetupCall of a row as the app builds it); `scripts/fixtures/setup-extra-names.json` gains the item names of the Boss page's requirement lines (Giant key, Mossy key, Brittle key, Mith grapple, Rope, Spade, Hammer, Pet rock, Rune thrownaxe, Knife, Aranea boots, Dark totem and the rest), after which the fixtures are re-cut
- Modify, not in the first plan: `src/shared/requirements/evaluate.js` (`sameQuest`, 5.4); `scripts/data/build-boss-keys.mjs` (its `pageHard` is now the catalogue's, re-exported); `test/main/wiki/itemIndex.test.js` and `test/main/wiki/index.test.js` (the row counts of the re-cut item slice)
- Test: `test/shared/bosses/catalogue.test.js`, `test/shared/bosses/onTask.test.js`, `test/shared/bosses/readiness.test.js`; `test/shared/requirements/evaluate.test.js` (`sameQuest`)

**Interfaces**
- Consumes: tasks 2, 4, 9, 11, 12, 13, 14.
- Produces: `buildCatalogue`, `pageHard`, `bossOnTask`, `killCount`, `buildReadiness`, `sortReadiness` (contract 5.12) and `sameQuest` (5.4). `buildReadiness(entry, ctx, call, summaries)` takes the pair of 5.10: `call.taskCtx` is the entry's own `bossOnTask`, `call.kcOf` looks a boss key up in the catalogue and answers with `killCount`.
- Question for the user this task touches: Q2 (may a not-found access item lock a boss). The task builds the default and its report repeats the question.

**Behaviour — catalogue (§13.1, §13.6, §13.7)**
1. One `BossEntry` per row of `boss-keys.json`, in table order.
2. `activity`: `buildActivity` over the parsed pages of `strategyPage` and `morePages` that `pages(title)` returns, id `boss:<key>`, kind `boss`, title the row's name, role `strategy`. No such page, or no variant on them → `null`. The `monsters` of the spec are the entry's monster rows as `{ name: row.name, version: monsterVersion(row), page: row.page }` (task 9: `ctx.monstersOf` finds a row by page and version; without the page the copy "King Black Dragon (PvM Arena)" would count as the King Black Dragon).
3. `monsters`: the monster rows the table names. `categories`: their distinct Slayer categories without "Bosses", compared without regard to case.
4. `tier` and `soft` (D20): from the ladder row whose label equals the table's `ladder` without regard to case, else the first row whose names contain it. None → `null` and `[]`.
5. `hard`, when the `boss-pages` data is present: `hardOverride` if set; otherwise, in this order,
   - the requirements of the Boss-page rows whose names meet `bossPageNames`, with `'$self'` replaced by the key and each item name resolved through the index (`idsOfName`, else `idsOfPage`) into `anyOf`; an item that resolves to nothing becomes `{ t: 'manual', text: name }`;
   - a `quest` requirement for every ladder quest not already present (compared with the normalisation of task 2);
   - `{ t: 'skill', skill: 'slayer', level: N }` for the highest `slayerLevel` above 1 among the boss's monster rows, unless a Slayer requirement of at least N is already present.
   `hard` is `null` when the `boss-pages` data is missing.
6. `caTasks`: the Combat Achievement rows whose `monster` is in `caMonsters`. `guide`: the highest `value` among the `moneyMaking` pages that the data has, with its page; `null` when none.
7. `problems`: one line per row whose reference could not be followed in the data at hand.

**Behaviour — onTask (§11.4)**
8. `bossOnTask(entry, slayer)`: no Slayer section → `'unknown'`. No task → `false`. Otherwise `true` when
   - the section's `bossName`, or its `task`, equals the entry's `slayerTaskName` or `name` after trimming, lower-casing, collapsing spaces and dropping a leading "the "; or
   - its `task`, normalised the same way, equals one of the entry's `categories`, with or without a final "s" on either side.
   `taskName` is the entry's name in the first case and the category in the second. Otherwise `false`, with the account's task as `taskName`: the boss of a boss task (`bossName`) when the section names one, else the task ("Your task is Vorkath", not "Your task is Boss"). `category` is the matched category in the second case and `null` in every other; `evaluateCondition` compares it with the category a wiki note names (task 9 rule 4).
   Added in task 15: a task named "Boss" or "Bosses" without a `bossName` is `'unknown'`, not `false`. The exporter writes the task of a boss task as "Boss" and the boss beside it; when it could not name the boss, the task may be for this boss, and `false` would take the Slayer helmet out of that boss's setup and lock a boss that asks for its task.

**Behaviour — readiness (§13.2 to §13.5)**
9. Each hard requirement is evaluated with `evaluateReq` and `reqContext(ctx, call)`: `onTaskFor` answers with the entry's own `bossOnTask` (`call.taskCtx.onTask`), `kcOf` is `call.kcOf`, `counts` and `complete` come from the ownership of the context. `met` → `REQ_MET { text }` in `positives`; `unmet` → `REQ_MISSING { text, have }` in `blockers` (`have` for a single level); `unknown` → `REQ_UNKNOWN { text }` in `unknowns`. `text` is `describeReq`.
9a. (D24, Q2) An item requirement therefore locks a boss only when the item was not found **and** bank, inventory and worn items are all known. With the bank alone (the zero-install mode: Quest Helper's bank at the last logout) a hammer, a rope or a grapple that was not found gives `REQ_UNKNOWN` ("Not known: Hammer or Dragon warhammer or Elder maul.") and the state `unknown`, never `locked`: the item may be in the inventory the app cannot see. An item that was found is `REQ_MET` whatever else is known.
10. `state`: `locked` when a hard requirement is `unmet`; else `unknown` when one is `unknown` or `hard` is `null` (then `unknowns` holds `REQ_UNKNOWN { text: "the wiki's requirements for this boss" }`); else `caution` when `cautions` is not empty; else `ready`.
11. `soft`: every level of every block, with `have` and status `met`, `short` or `unknown`. A block is satisfied when one of its alternatives has every level `met`. For an unsatisfied block, the alternative with the fewest `short` levels (the first on a tie) gives one `STAT_SHORT { skill, have, recommended }` per short level; levels whose status is `unknown` give nothing. `STAT_OK { n }` joins `positives` when there is at least one block and every block is satisfied; n is the number of levels in the satisfying alternatives.
12. Gear, only with a known bank and an activity that has table variants. The variant that gives `gear` is the stored choice (`defaultVariantId` with `by: 'user'`) when that is a table variant; in every other case, also when the stored choice is an example variant, it is `readinessVariantId(summaries)`, the first table variant of `orderVariants`. An example variant has no ranks, no coverage and no weapon row, so it can say nothing about gear and would always read as a gap. Its weapon is a wiki pick → `GEAR_OK { filled, listed, weapon, row }` in `positives`. Its weapon is a fill or missing → `GEAR_GAP { variant }` in `cautions` and in `gear.gaps`. `supplyGaps(ctx, { ...call, variant })` of that variant go to `supplies` and `cautions`; they are empty with a partial item index (D23), so a missing `item-index` never turns a boss to `caution`. With an unknown bank `gear` is `null`, `supplies` is `[]`, and `unknowns` gets `BANK_UNKNOWN`; this does not change the state.
    Changed in task 15 (D34, Q3): `GEAR_GAP` is emitted only when its sentence is true, which is when the bank holds none of the weapons the variant's lists offer as the weapon of the setup: the alternatives of the first part of the cells of `weapon` and `twoHanded` whose ref is an item or a group with `slotOk`, looked up with `ownership.find` (a broken or marked copy is found). The other parts of a cell are switches and do not count: a found blowpipe that the wiki lists beside a crossbow leaves the gap (measured on the whole saved data with the four banks: 2 of 143 gaps are such rows, Nex "Ranged" and Fortis Colosseum "Budget" with the mid bank; no row lost its `GEAR_GAP`). Where the weapon is a fill although a listed weapon was found and passed over, the row has neither `GEAR_OK` nor `GEAR_GAP`, `gear.gaps` is `[]` and `gear.weapon.wikiRow` is `null`; such a row can be `ready`. A boss without a table variant (no activity, or example loadouts only) has `gear: null` and `supplies: []` also with a known bank: `SUPPLY_MISSING` speaks of "the wiki's inventory", and there is none.
13. Experience: `killCount(entry, account)` is the higher of `activities[entry.hiscores]` and `rlKillcount[entry.rlKey]`, `null` when neither exists; it is `kc`, and it is what `call.kcOf` answers with for the entry's key. `pb` is `rlPersonalBest[entry.rlKey]` or `null`. `experience.reason` is `EXPERIENCE { kc, pb }` when `kc` is above 0 (also in `positives`), else `EXPERIENCE_NONE`.
14. Combat Achievements: when the account's `ca` section has task lists and the entry has `caTasks`, join by task name and tier without regard to case; `experience.ca = { done, total }`, and `CA_PROGRESS` joins `positives` when `done` is at least 1. Otherwise `ca` is `null`. As built: the lists must cover every tier the entry has a task in; with the list of the Elite tier only, what the account did of Vorkath's Master and Grandmaster tasks is not known, and no count is given (constraint 17). `total` is the number of the entry's tasks.
15. `guide`: the entry's guide with `reason: GP_GUIDE { gp, page }`. It takes no part in state or order.
16. `stateReason`: the first of `blockers`, then `unknowns`, then `cautions` that led to the state; for `ready`, the first positive, and `EXPERIENCE_NONE` when there is none.
17. `sortReadiness`: by state (`ready`, `caution`, `unknown`, `locked`), then tier (Easy, Medium, Hard, Elite, Master, Grandmaster, none last), then name.
18. The result holds no DPS figure, no percentage of a reference setup and no kill time.

**Tests to write first**
- `catalogue: 71 entries in table order`.
- `catalogue: Vorkath` — activity `boss:vorkath` with two table variants; categories contain "Blue Dragons" and not "Bosses"; tier Elite; `hard` holds the quest Dragon Slayer II once (Boss page and ladder both name it); `guide` is the highest of its three money-making pages.
- `catalogue: Bryophyta has activity null`.
- `catalogue: a first-time key becomes kills-or-item with the boss's own key` — Obor: `any[kc obor 1, item Giant key with ids]`.
- `catalogue: an item name that resolves to nothing becomes manual`.
- `catalogue: the Slayer level of the monster rows is added once` — Kraken: one Slayer 87 requirement.
- `catalogue: hardOverride replaces the page's list`.
- `catalogue: without boss-pages hard is null; without gear tables activity is null; without monsters categories are empty`.
- `catalogue: Combat Achievement tasks are joined through caMonsters` — Vorkath has 11.
- `onTask: unknown without a Slayer section; false without a task`.
- `onTask: a boss name in either field` — `{ task: 'Boss', bossName: 'Vorkath' }` and `{ task: 'Vorkath', bossName: null }` → `true` for Vorkath, `false` for Zulrah.
- `onTask: "The " is ignored` — `bossName: 'The Abyssal Sire'`.
- `onTask: a category of the boss's own rows counts` — task "Blue dragons" → `true` for Vorkath with `taskName 'Blue Dragons'` and `category 'Blue Dragons'`; task "Abyssal demons" → `true` for Abyssal Sire.
- `onTask: a match by the boss's name has no category` — `{ task: 'Boss', bossName: 'Vorkath' }` → `category null`; `unknown` and `false` answers have `category null` too.
- `onTask: another task is false`.
- `readiness: locked by a missing quest` — Vorkath without Dragon Slayer II → `locked`, `stateReason` `REQ_MISSING { text: 'Dragon Slayer II' }`.
- `readiness: unknown when the quest section is missing`.
- `readiness: a level blocker names the account's level` — Kraken with Slayer 80 → `REQ_MISSING { text: 'Slayer 87', have: 80 }`.
- `readiness: an active Slayer task is a blocker while the task does not match` — Kraken off task.
- `readiness: an access item that is not found does not lock a boss while the inventory is unknown` (R21) — General Graardor, Strength 70, an account with a bank section only that holds no hammer: the requirement "Hammer or Dragon warhammer or Elder maul" is `unknown`, `unknowns` holds `REQ_UNKNOWN` with that text, `blockers` is empty and the state is `unknown`, not `locked`. The same account with `inventory: []` and `equipment: []` (all three known): `REQ_MISSING` and `locked`. With a hammer in the bank alone: `REQ_MET`, whatever else is known. (Add "Hammer", "Dragon warhammer" and "Elder maul" to `setup-extra-names.json` if the slices lack them.)
- `readiness: a first-time item follows the same rule` — Commander Zilyana, no kills, no rope found, bank only → the `any[kc, item Rope]` group is `unknown`; with one kill it is `met`.
- `readiness: caution for a short recommended level` — one `STAT_SHORT` per short level of the chosen alternative.
- `readiness: an alternative that is met satisfies its block` — Giant Mole with Magic 60 and Attack 40 → no `STAT_SHORT`.
- `readiness: STAT_OK counts the levels`.
- `readiness: GEAR_OK names the weapon and its wiki row` — Vorkath, mid bank: weapon Rune crossbow, row 5.
- `readiness: GEAR_GAP when the default variant's weapon is a fill` — K'ril Tsutsaroth, mid bank: `GEAR_GAP { variant: 'Melee' }`, state `caution` when the hard requirements are met.
- `readiness: a stored choice that is an example variant does not decide the gear` — Zulrah, mid bank, `variantChoice` pointing at the loadout variant `#l3`: `gear.variantId` is the table variant "Ranged", and there is `GEAR_OK` or `GEAR_GAP` as for an account without a stored choice; a stored choice that is a table variant does decide it.
- `readiness: SUPPLY_MISSING for food when none is found`.
- `readiness: with a partial item index there is no supply caution` — the mid bank and a context whose index was built without item rows: `supplies` is `[]` and `cautions` has no `SUPPLY_MISSING`.
- `readiness: unknown bank gives gear null and no gear caution` — `unknowns` holds `BANK_UNKNOWN`, `cautions` has no `GEAR_GAP` or `SUPPLY_MISSING`.
- `readiness: takes the pair of 5.10` — the kill count of a `kc` requirement comes from `call.kcOf`, the task match from `call.taskCtx`; `killCount` gives the higher of the two sources.
- `readiness: kill count is the higher of the two sources; best time comes from RuneLite`.
- `readiness: no kills recorded` — `EXPERIENCE_NONE`, `kc null`.
- `readiness: Combat Achievements are joined by name and tier`; `… are null without the task list`.
- `readiness: the guide rate is shown as the guide's and does not change the order`.
- `readiness: ready needs every hard requirement met and no caution`.
- `readiness: hard null gives unknown`.
- `sortReadiness: state, then tier, then name`.
- `readiness: the result is plain JSON and has no DPS or kill-time field`.

Written in task 15 besides these. `catalogue`: the columns carried over, the activity's monsters against `ctx.monstersOf` (with the Kraken's `subs`), the eleven bosses the golden pages give a setup, an activity over two pages, a page without a variant, an item by name and by page, a monster without a Slayer level, the ladder's quests (case, "The", short names, a quest inside an `any`), requirements asked once, the ladder row by label and by link target, a row without a ladder row, the guide, the problem lines, a table that is none, plain data and determinism. `onTask`: "Bosses" is no category, a boss task that names no boss, an entry without its lists. `readiness`: a level that is not known, `GEAR_GAP` without any weapon, no gear line where a listed weapon was found and passed over, a boss without a setup, summaries made on demand, and one sweep over all 71 bosses for four kinds of account (every reason passes `checkReason`, the state follows from the lists, the reason of the state is one of the row's). `sortReadiness`: names without regard to case and unknown states and tiers, and the fixture catalogue's rows. `evaluate.test.js`: `sameQuest`.

**As built in task 15** (the exact signatures are in contracts 5.4, 5.6 and 5.12)
- Fixtures: 16 names appended to `setup-extra-names.json` (Spade, Pet rock, Rune thrownaxe, Aranea boots, Rope, Mith grapple, Hammer, Dragon warhammer, Elder maul, Giant key, Mossy key, Brittle key, Mimic, Hespori seed, Dark totem, Fire cape; Knife was there). "Light source" and "Slash weapon" are no item names and cannot go in. The re-cut slices have 1,805 item rows (1,758 with a numeric id, 1,757 ids), 1,260 equipment rows, 696 aliases, 868 mapping rows and 866 prices; the folder is 2.42 MB. The pinned counts of `test/main/wiki/itemIndex.test.js` and `index.test.js` follow. The monster slice is unchanged: it has no row for General Graardor, Commander Zilyana or the Giant Mole, whose tests need none.
- The fixture catalogue (`catalogue()` of the test data) is the real table over the twelve golden pages and the monster slice: 11 bosses have an activity, and `problems` has 113 lines, all but one about a gear page or a monster page the slices lack. Over the whole saved data the catalogue has 67 activities (all but Bryophyta, Obor and the two Gauntlets) and one problem line (Sarachnis's "Slash weapon"); it builds in about 0.16 s and a list of 71 rows in about 0.05 s.
- An item of the page Boss is every item of its name, as rule 5 says, so a copy on another page counts: "Rope" is five ids (954 and the quest, Last Man Standing and animation copies), "Mith grapple" two (9419 and the unfinished 9418), "Fire cape" 6570 and 10566, "Elder maul" 21003 and 21205.
- `pageHard` moved into `catalogue.js`; `build-boss-keys.mjs` re-exports it (task 14 asked for this), and its acceptance line still prints "71 rows, 0 problems, 0 rows need a decision".
- Rule 5, "not already present": a quest counts as present wherever in the list it stands, also as one way of an `any`; a Slayer level counts only as a requirement of its own (top level).
- Rule 7: the lines are listed in contract 5.12. An item name that is no item is a line too.
- Rule 11: a soft item also carries `block` and `alt`. An alternative whose levels are not known has no short level, so it is "the alternative with the fewest": with a skills section that lacks a skill nothing is said of that block.
- Rule 13: a kill count of 0 (RuneLite can hold one) is `EXPERIENCE_NONE` with `kc: 0`; `pb` is given whenever RuneLite has one.
- Rule 16: for `unknown` the reason is the first `REQ_UNKNOWN`; `BANK_UNKNOWN` stands behind them in `unknowns` and is never the reason of a state.

**Open points found in task 15.**
- Q2, the bosses whose hard requirements hold an item (whole saved data): Bryophyta (1 kill or Mossy key), Commander Zilyana (1 kill or Rope), the three Dagannoth Kings (Another player, or Pet rock and Rune thrownaxe, or Agility 85), General Graardor (Hammer or Dragon warhammer or Elder maul), Giant Mole (Spade), Grotesque Guardians (1 kill or Brittle key), Hespori (Hespori seed), Kalphite Queen (Rope or Hard Desert Diary), Kree'arra (Mith grapple), Mimic (the item Mimic), Obor (1 kill or Giant key), Sarachnis (Slash weapon or Knife or Aranea boots), Skotizo (Dark totem), TzKal-Zuk (1 kill or Fire cape). With the default (D24) six of them can read `locked` for an account whose bank, inventory and worn items are all known: General Graardor, Giant Mole, Hespori, Kree'arra, Mimic and Skotizo. The five "1 kill or …" rows are `unknown` while the item is not found and no kill is recorded, because "no kills recorded" is not "no kills" (only a RuneLite count of 0 would make them `locked`); the Dagannoth Kings and Sarachnis hold a part the app cannot check and are never `locked` by it; the Kalphite Queen is `locked` only when the diary is known to be undone as well.
- The variant the list judges by is the first table of `orderVariants` (task 10), and on raid pages that is a table of one slot: Chambers of Xeric "Mage Vanguard" or "Tekton", Theatre of Blood "Maiden (0 defence)", Tombs of Amascut "Core (Phase 2)" or "Zebak", Araxxor "Araxyte weapon", Lunar Chests "Blue Moon weapon". Its coverage is 1 as soon as its one weapon is found, so the row reads "1 of 1 slots filled from the wiki's list, including the weapon (…)". True, and of little use. The fix belongs in the default-variant rule of §8.2 (a table of very few slots should not win on coverage alone), not here: the list must judge by the variant the panel opens (R13).
- For the same reason a table whose weapon is a fill can be judged although another table of the boss has a listed weapon: Vorkath with the mid bank on a Blue dragons task is judged by "Melee" (coverage 0.44, the whip fills) and gets `GEAR_GAP`, while "Ranged" (0.43) has the Rune crossbow of row 5. Off task it is "Ranged".
- `STAT_OK` with one level reads "All 1 levels the wiki's ladder recommends are met." (Scorpia; the Giant Mole by Magic alone). The sentence is the catalogue's.
- Amoxliatl asks for Slayer 48, from its monster rows alone (task 14's note); the page Boss and the ladder do not state it. It is the only boss whose Slayer requirement comes from the rows only: on the other eight the page states the same level.
- `bossOnTask` knows no alias table (stage 3a, section 8): a task meets a category when the two differ by case and a final "s" at most. "Kalphites" meets "Kalphite" and "Aviansies" meets Kree'arra's "Aviansie"; "Brutal black dragons" does not meet the King Black Dragon's "Black Dragons".
- A task set by hand in the panel ("I am on a Slayer task", D12) does not reach the list: the list's task match is `bossOnTask` alone, so a boss that asks for its Slayer task can read `locked` in the list while its panel shows the helmet. Task 16 decides whether the switch should reach `bosses.list`.

**Acceptance.** The three checks. The report repeats Q2 and lists the bosses of the catalogue whose hard requirements hold an item, so the user sees what the answer would change.

**Commit.** `feat: assemble the boss catalogue and work out readiness`

---

### Task 16 — Engines, IPC and preload

**Files**
- Modify: `src/main/engines.js`, `src/main/ipc.js`, `src/main/index.js`, `src/preload.js`
- Test: `test/main/engines.test.js`, `test/main/ipc.test.js`, `test/preload.test.js`

**Interfaces**
- Consumes: every shared module; `tables` from `src/shared/data/index.js` (imported by `src/main/index.js` only).
- Produces: contract 5.13.

**Behaviour**
1. `createEngines({ datasets, store, settings, tables, yieldImpl })`. `bank()` keeps its behaviour and its tests.
2. **Dataset-only cache.** Keyed by the fetch times of `equipment`, `aliases`, `mapping`, `item-index`, `gear-tables`, `monsters`, `boss-pages`, `money-making`, `combat-achievements`. It holds the item index, the group index, the condition index, the class index, the resolved item sets, the staff order, the weapon order and the catalogue. Parsed pages are memoised by title and by the `gear-tables` fetch time, so a new item index does not re-parse wikitext. Building it calls `yieldImpl()` before the weapon order and after every boss.
   As built: the catalogue is built one row of the boss table at a time, `buildCatalogue({ …, bossKeys: { rows: [row] } })`, so that a row that throws costs that boss alone (rule 4, R17) and the loop can yield after it. `buildCatalogue` therefore runs once per row: 71 calls are one build of the catalogue. A row that gives no entry (no object, no key) is counted as a boss that could not be built, under the name `row <n>`. A page is parsed when the first boss that stands on it is built (the three Dagannoth Kings share one parse), and only pages of bosses are parsed. The build yields after the lookups, after the weapon order, after the Boss page and the ladder are parsed, and after every boss. `prices` is in no key of this cache.
3. **Account cache.** One entry, for the last account asked about, keyed by `accountDataKey(account)` (5.13, D31) and the dataset-only key. It holds the setup context, each boss's task context, variant summaries and readiness row, the finished list view, and the `SetupResult`s already built, keyed by activity id, variant id, mode, `onTask` and the `prices` fetch time.
   As built: the setup context of the cache holds no prices; `setup()` and `selfCheck()` work with a copy of it that carries the prices of their own call, so new prices rebuild neither the catalogue nor a row. The kept `SetupResult`s (and the annotated extras of a boss, kept the same way) are those of one `prices` fetch time and are dropped together when a newer one arrives. `onTask` in their key is the switch as it counts (rule 6). The summaries of a boss with the task switched on are made when a setup first asks for them and kept beside the list's.
   The key is not the account revision. While the player is logged in with the exporter, the sync cycle (every 20 seconds) stores the skills, quests, diaries, ca and slayer sections again under the new snapshot time, and that raises the revision although no value changed (`applyPartial` treats a newer `at` from the same source as a change; that is right for the freshness chips and stays as it is). A revision key would rebuild all 71 rows three times a minute. The digest covers the values the engines read, the manual entries, and the bank's capture time and source, which the list and the setups show. It is a SHA-256 of the JSON text of those parts in a fixed order, made with `node:crypto` (`engines.js` is main-process code and is not bundled into the preload). `accountDataKey` is memoised per account object (a `WeakMap`): the store hands out the same object until the account changes, so the digest is worked out once per revision.
3a. **One build at a time.** The dataset-only build and the account build each keep the promise of the build in flight together with its key. A call that needs a build whose key equals that of the one in flight awaits the same promise; `bosses()`, `setup()`, `selfCheck()` and `warm()` arriving together therefore start one dataset-only build and one account build, not four. A finished or failed build clears its slot; a failed build is not cached.
4. `bosses(accountId)`: asks the registry for every dataset it needs (as `bank()` does, so a stale copy is used at once and a refresh arrives as `data-status`). `missing` names those with no copy. As built these are the nine list datasets of 5.13; `prices` is not among them (the list shows no price), so missing prices are named by `setup()` only. For every boss, with `yieldImpl()` between bosses: the SetupCall with the task context from `bossOnTask` and a `kcOf` over the catalogue; `summariseVariants(ctx, call)` when the entry has an activity; `buildReadiness(entry, ctx, call, summaries)`. Rows are sorted. `mode` is `settings.get().setupMode`. A boss whose row throws is logged with its key and the error message, left out, and counted in `errors`; the messages are kept next to the view for `selfCheck`. `errors` is part of the view, and the Bosses view says how many bosses it could not show (task 18): a row that vanishes without a word is the failure R17. As built, a boss can fail in the dataset-only build (its catalogue entry) or in the account build (its summaries or its readiness); both are logged once per build as `Could not build the boss row <key>: <message>` and both count. The list is the list of the account's own Slayer task: the on-task switch of a panel is view state and does not reach it (5.13 gives `bossesList` no argument).
5. The list never builds a full `SetupResult`.
6. `setup(accountId, { activityId, variantId, onTask })`: the boss with that key, else `null`. `onTask: true` makes the task context `{ onTask: true, taskName: <boss name>, category: null }`; otherwise it is the boss's own. As built, the switch counts only while the boss's own task context is not already `true`: an account on a Blue dragons task keeps `{ onTask: true, taskName: 'Blue Dragons', category: 'Blue Dragons' }` for Vorkath, which says more than the switch would (a note that names another category is judged against it). Where the switch counts, `variants` and `call.summaries` are the summaries of the switched-on task context, not the list's: on a task other items are picked, so the coverage of every variant, the default variant and the figures of `VARIANT_DEFAULT` change (R13 for the panel). The variant is `variantId` when the activity has it, else `defaultVariantId`. `chosen.by` is `'user'` when the variant is the stored choice, `'default'` when it is the first of `orderVariants`, and `'asked'` when the caller named another one. `result` is `buildSetup(ctx, call, mode)` in the settings' mode, with the summaries already at hand in `call.summaries`, and `null` when the entry has no activity or `equipment` is missing. `extras` are the activity's unpaired inventories, through `annotateInventory` in the same mode; like every inventory they are not annotated with an unknown bank or a partial index. A `buildSetup` that throws is not caught here: the call rejects, the view shows its error state, and `selfCheck` is what reports it. For a boss the list left out (rule 4) the call rejects with `<boss key>: the row could not be built: <message>`; it does not answer `null`, which would read as "no such activity".
7. `chooseVariant(accountId, activityId, variantId)`: when the activity has the variant, `store.setManual(accountId, { variantChoice: { ...current, [activityId]: variantId } })` and `true`; otherwise `false`. As built: `current` is read from the store after the wait for the catalogue, a choice that is stored already is not written again, and the answer is `true` only when the account the store hands back holds the choice (the store refuses a map of more than 500 entries as a whole, task 1).
8. `warm()`: builds the dataset-only cache in the background. It never rejects; a failure is logged by message.
9. `selfCheck(accountId)`: builds the list; then, for every boss with an activity, every variant and both modes, `buildSetup` then `checkSetup(result, ctx, call)`; yields between bosses. It returns one line per violation, prefixed with the activity id and variant id; one line `<boss key>: the row could not be built: <message>` per boss the list left out; and one line `<activity id> <variant id> <mode>: the setup could not be built: <message>` per `buildSetup` that threw (each build is wrapped, so one failure does not hide the others). An empty list means: 71 rows, no error, every setup built and sound. As built: the lines of a broken rule are prefixed `<activity id> <variant id> <mode>: `; a `checkSetup` that throws gives `… the setup could not be checked: <message>`; the inventories of a boss's pages that fit no gear table (`extras`) are annotated and run through `checkInventory` in both modes under `<activity id> other setups <mode>`; it yields after every variant, not only between bosses (Chambers of Xeric has 20 variants); an unknown account gives the one line `the account is not in the store`. The setups it builds are those of the account's own task context and are not kept.
10. Degraded starts. Without `item-index` the index is partial: gear setups are still built from equipment names, but no inventory is annotated, `supplyGaps` is empty so no boss gets a supply caution from it, and `missing` names `item-index` in both views (D23, §3.3 "Failure"). Without `gear-tables` or `equipment` every row has `hasSetup: false`. Without `boss-pages` every row's state is `unknown`. Without `prices` no price is shown. None of these throws.
11. Everything the engines return is plain JSON: `structuredClone` succeeds and nothing is lost.
12. IPC: the three channels of 5.13 with their argument checks. `bossesList` and `setupGet` answer `null` without an active account; `setupChoose` answers `false`.
13. Preload: `bosses.list`, `setup.get`, `setup.choose` as in 5.13.
14. `src/main/index.js`: `createEngines` gets `settings` and `tables`; after the start-up dataset requests have settled, `engines.warm()` is called and not awaited.

**Tests to write first — `engines.test.js`** (datasets come from a real `createDatasets` whose definitions return fixture values built with the shared normalisers, as the file already does for the Bank view)
- `engines: bosses() lists all 71 bosses` — the golden bosses (vorkath, zulrah, kril-tsutsaroth, dagannoth-prime, dagannoth-rex, dagannoth-supreme, tzkal-zuk, chambers-of-xeric, doom-of-mokhaiotl, sol-heredit, yama) have `hasSetup: true`.
- `engines: bosses() yields between bosses` — the `yieldImpl` spy is called at least 71 times on a cold call (as built: at least 142, once per boss in each of the two builds), and not at all for a list that is at hand.
- `engines: a second call with the same data rebuilds nothing` — spies on `buildCatalogue`, `parsePage` and `summariseVariants` count no further call; the same view object is returned.
- `engines: a new account revision with the same data rebuilds nothing` — the account is stored again with the same section values and a newer `at` on skills, quests and slayer (what a sync cycle of a logged-in player does); its revision is higher; `bosses()` returns the same view object and `summariseVariants` is not called again.
- `accountDataKey: follows the values, not the times` — equal for two accounts that differ only in the `at` of skills, quests, diaries, ca, slayer or in `revision` and `updatedAt`; different when a skill level, a bank quantity, `manual.unusable`, `manual.variantChoice`, the bank's `at` or the bank's `source` differs.
- `engines: a change of data keeps the catalogue and redoes the readiness` — a new bank quantity.
- `engines: calls made at the same time share one build` — `bosses()`, `setup()`, `selfCheck()` and `warm()` started together on a cold engine: `buildCatalogue` is called once per row of the boss table (71 calls, which is one build of the catalogue: rule 2), `parsePage` once per boss page (9 in the fixtures) and `summariseVariants` once per boss with an activity (11).
- `engines: a new dataset copy rebuilds the catalogue` and `… new prices rebuild neither`.
- `engines: bosses() never builds a full setup` — spy on `buildSetup`.
- `engines: setup() builds the one setup that was asked for, once`.
- `engines: setup() uses the mode of the settings`.
- `engines: setup() takes the stored variant choice, and the default when the choice names no variant`.
- `engines: setup() with onTask true includes the Slayer helmet` — Zulrah, mid bank.
- `engines: setup() for a boss without activity answers result null`; `… for an unknown activity answers null`.
- `engines: bosses() without gear-tables lists every boss with hasSetup false and names the missing datasets`.
- `engines: without item-index the golden bosses still have setups`.
- `engines: without item-index no supply caution and no inventory status` — the mid account, every dataset but `item-index`: no row of `bosses()` has a `SUPPLY_MISSING` reason and no row is `caution` because of supplies; `missing` holds `item-index`; `setup()` for Vorkath has inventories with `annotated false` and `why 'noItemIndex'`, and its `missing` holds `item-index`.
- `engines: without boss-pages every state is unknown`.
- `engines: a boss whose row throws is left out and counted` — a `tables.bossKeys` row doctored so that building it throws: 70 rows, `errors 1`.
- `engines: selfCheck reports a boss whose row throws and a setup whose build throws` — the same doctored table → a line that names the boss key; a spy that makes `buildSetup` throw for one variant → a line that names the activity, the variant and the mode, and the other setups are still checked.
- `engines: setup() says how the variant was chosen` — `chosen.by` is `default`, `user` after `chooseVariant`, and `asked` for a variant id that is neither; for `asked` the result's `variantReason` is `null`.
- `engines: setup() for an account without a bank section does not throw` — every golden boss, every variant (example variants included), both modes.
- `engines: chooseVariant merges into the stored map` and `… refuses a variant the activity does not have`.
- `engines: selfCheck reports nothing for the four banks`.
- `engines: what bosses() and setup() return survives structuredClone unchanged`.
- `engines: warm() never rejects`.

**Tests to write first — IPC and preload**
- `ipc: the channel names` (16 channels) and `… exactly one handler per channel`.
- `ipc: bosses:list gives the list of the active account and null without one`.
- `ipc: setup:get passes its argument on` and `… rejects a bad activity id, a variant id that is not a string or null, and an onTask that is not a boolean` — each a `TypeError` naming the channel.
- `ipc: setup:choose answers true or false and false without an active account`.
- `preload: the shape of window.gearscape` — adds `bosses: ['list']`, `setup: ['choose', 'get']`.
- `preload: setup.get packs its arguments` — `get('boss:vorkath')` → `{ activityId: 'boss:vorkath', variantId: null, onTask: false }`; `get('boss:vorkath', 'Vorkath/Strategies#g1', { onTask: true })` → those values.
- `preload: setup.choose packs its two arguments`; `preload: bosses.list sends no argument`.

Written in task 16 besides these. `accountDataKey`: the order of the keys of a value, a missing against an empty section, what is no account. `engines`: an account the store does not hold; the default `yieldImpl`; one account at a time and never the list of another; a new item index that parses no page again; new prices that rebuild the setup which shows them; the mode in the list without a rebuild; a setup that rejects and is tried again; the account's own task kept under the switch; the extras (Yama's page has one); the marked items; a start without equipment, without any dataset and without prices; a boss whose readiness throws; a table row that names no boss; the lines of `checkSetup` with their prefix; a setup that cannot be checked; the extras in `selfCheck`; an account on a boss task and one with a Quest Helper bank; `warm()` building what the first list then needs; `bank()` next to the list; and `chooseVariant` through the real account store in a temp folder (the choice on disk, and a full map that the store refuses). The spies wrap `buildCatalogue`, `parsePage`, `summariseVariants`, `buildSetup`, `checkSetup` and `annotateInventory`. IPC: the longest ids the contract allows, and that `setup:get` passes on only the three named fields.

**As built in task 16** (the exact shapes are in contract 5.13)
- The fixtures give 11 bosses a setup, on 9 pages, with 88 variants; a cold list is 71 calls of `buildCatalogue`, 9 of `parsePage` and 11 of `summariseVariants`.
- Measured on the whole saved data (scratch script outside the repository, plain Node 24, synthetic banks): the dataset-only build takes about 0.4 s with a longest stretch between two yields of about 36 ms. That stretch is one boss, Amoxliatl (Artio takes 27 ms): the first notes about a Slayer task are read against the 100-odd Slayer categories there (`conditionsFromText`), which costs that much once per process and under 12 ms for any boss afterwards. The lookups before the first yield take 16 to 21 ms and the weapon order, one call, 21 to 30 ms; a cold list about 60 ms with a longest stretch of 9 ms; a list that is at hand and a list after a new revision with the same data under 1 ms; the slowest of 1,276 setup views (67 bosses, 319 variants, both modes, switch off and on) 4.4 ms; `selfCheck` about 0.2 s with a longest stretch of 2.5 ms and no line for the four banks, for an account without a bank and for a start without `item-index`. A list is about 120 kB as JSON and the largest setup view about 113 kB.
- The `problems` lines of `buildCatalogue` (references of the boss table that a dataset at hand does not hold) are not logged by the engines: with the fixtures there are 113 of them and on the whole saved data one. `build-boss-keys.mjs` is where a person reads them.
- `npm run package` exits 0: webpack bundles `src/shared/data/index.js` with its seven JSON files into the main bundle (the point tasks 5 and 14 left open), and the preload bundle holds the channel names only (3 kB, no `node:crypto`).

**Open points found in task 16.**
- The on-task switch does not reach the list (task 15's open point, decided here as the contract has it): a boss that asks for its Slayer task can read `locked` in the list while its panel is switched on. Passing the switch would give `bossesList` an argument and make the account cache hang on view state.
- The longest stretches without a yield are single calls into the shared modules, against the 50 ms budget of task 19: one boss on a cold process (about 36 ms, see above) and the weapon order (21 to 30 ms; `buildWeaponOrder` takes all tables at once). Neither can be split from the engines; a slower machine than this one may need the category matching of `conditions.js` or the weapon order made cheaper.
- On a first start with a connection the first `bosses()` waits until every list dataset has answered, because the registry lets a caller with no copy wait for the download (about 17 requests through the serial wiki client). The view shows its loading state for that long; `warm()` then builds from the same copies.
- A variant choice or an "I can't use this" mark changes `manual`, and with it the account key: all 71 rows are built again (about 60 ms). Both do change what the list says (the variant the gear is judged by, what counts as usable).
- A build that a newer one has overtaken (another copy of a dataset arrived while it ran) runs to its end, because the call that started it waits for its answer; its result is then replaced. When several datasets are refreshed within a second or two while the Bosses view is open, the view asks after each `data-status` and up to nine dataset-only builds of 0.4 s each can follow one another. They yield, so the window stays responsive; nothing is built while no view asks.
- The kept setups of one prices fetch time are not bounded otherwise: a user who opens every variant of every boss in both modes holds about 640 results until the next prices arrive (five minutes).

**Acceptance.** The three checks, and `npm run package` exits 0.

**Commit.** `feat: serve the boss list and setups from cached engines`

---

### Task 17 — Setup panel components

**Files**
- Create: `src/renderer/components/reasonLine.js`, `src/renderer/components/inventoryGrid.js`, `src/renderer/components/setupPanel.js`, `src/renderer/styles/setup.css`, `src/renderer/datasetLabels.js` (the dataset labels, which the panel and the Settings view both show)
- Modify: `src/renderer/views/settings.js` (takes its dataset labels from `datasetLabels.js`; nothing it shows changes), `test/renderer/views/samples.js` (adds `setupView(kind)` and `bossList()`, built with `test/shared/setup/data.js` from the fixtures: kinds `bank`, `recommended`, `bankUnknown`, `bankUnknownRecommended`, `fileDatedBank`, `noItemIndex`, `example`, `asked` (a variant that is neither stored nor the default), `noData`, `hostile`)
- Test: `test/renderer/components/reasonLine.test.js`, `inventoryGrid.test.js`, `setupPanel.test.js`, `test/renderer/datasetLabels.test.js`

`setup.css` is imported by `setupPanel.js`, and by `reasonLine.js` and `inventoryGrid.js` as well, so each component brings its own styles when a view uses it alone. Because of the dead-style rule (constraint 16) the components and their stylesheet are written together; a class is added to the stylesheet only when the markup uses it.

**Interfaces**
- Consumes: `reasonSentence`, `PROVENANCE_LABELS`, `formatGp`, `formatDay`, `formatNumber`, `WORN_SLOTS`, `itemIcon`, `freshnessChip`, `FILE_DATED_SOURCES`, `html`; the shapes of 5.10 and 5.13.
- Produces: contract 5.14 for the three components, `stripOrder`, `reasonText`, `wikiPageUrl` and `datasetLabel`.

**As built in task 17 — the samples** (`test/renderer/views/samples.js`; every call returns a fresh copy a test may change)
- `setupView(kind)` → SetupView of Vorkath, put together as `engines.setup()` does, for the bank `mid` and an account on an Abyssal demons task (so `context.onTask` is `false`): `bank` and `recommended` (the default variant "Ranged"), `bankUnknown` and `bankUnknownRecommended` (no bank section), `fileDatedBank` (the bank from Quest Helper), `noItemIndex` (everything built on a partial item index, `missing: ['item-index']`), `example` ("Ranged (blowpipe)", `by: 'asked'`), `asked` ("Melee", `by: 'asked'`), `noData` (`result: null`, the ten setup datasets missing), `hostile` (the `bank` view with `HOSTILE` as a variant label, the page title, a wiki note, a `LABEL_MISMATCH` label, a passed-over wiki name, the name of a pick, the name and the image of a carried item, the labels of the loadout and the inventory, and the raw text of an unresolved cell). `SETUP_KINDS` lists the ten names.
- `setupViewFor(bossKey, { bank = 'mid', bankSource = 'exporter', variant = null, mode = 'bank', onTask = false, choice = null })` → SetupView of any boss of the fixture catalogue that has a setup. `bank: null` is an account without a bank section; `variant` and `choice` are variant labels (the variant asked for, the stored choice); `onTask: true` is the panel's switch as the main process applies it, `'unknown'` an account without a Slayer section.
- `bossList(overrides = {})` → BossListView of all 71 bosses for an account with the bank `mid`, an empty inventory, nothing worn, every skill and three kill counts: 16 rows `ready`, 5 `caution`, 35 `unknown`, 15 `locked`; the eleven bosses the fixtures hold a wiki page for have `hasSetup: true`.
- The sample account has the id of the other samples; its sections are dated `NOW - 3 h` and its wiki pages were read at that time, so every age is measured against the `NOW` of `samples.js`.

**Behaviour** (§16)
1. `reasonLine`: one block with the sentence from `reasonSentence(reason, { now })`, a class for the severity, and a small tag with `PROVENANCE_LABELS[provenance]`.
2. `setupPanel(view, state)` lays out, top to bottom:
   1. the mode switch (§16.1): two buttons "From my bank" and "Recommended (wiki)", `data-action="setup-mode"` with `data-mode`, the active one marked with `aria-pressed="true"`;
   2. the variant strip (§16.2, D36): one button per variant in the order of `stripOrder(view.variants)`, `data-action="setup-variant"` with `data-variant`; it shows the label, the style when it differs from the label, "N of M slots" when coverage is known, and the marks "default", "special purpose", "needs <requirement text>" for an unmet requirement, "wiki example" for kind `example`; the chosen one is marked. `stripOrder` keeps the wiki order inside each of four groups and puts the groups in this order: table variants that are neither special-purpose nor have an unmet requirement; special-purpose table variants; table variants with an unmet requirement (a variant that is both special-purpose and failing stands here); wiki examples. An `unknown` requirement does not move a variant. The mark "default" follows `isDefault` and only says which variant opens when the user has chosen none;
   3. the blockers; in bank mode with `BANK_UNKNOWN`, a button "Show the wiki's recommendation" (`setup-mode`, mode `recommended`);
   3a. when `view.missing` is not empty and there is a result: the notice "Some wiki data is not downloaded yet: <labels>. Parts of this setup are shown as the wiki writes them." (the dataset labels of the Settings view);
   4. the variant reason when it is not `null` (D22: with an unknown bank, for most example variants and for a variant that was asked for by id there is none, and the panel shows no line in its place); then `result.notes` **in the order they come in**, which is the order of §16.6 that task 11 writes down once: `VARIANT_REQUIRES`, `ON_TASK` or `ON_TASK_UNKNOWN`, `WEAR_NOT_CHECKED`, `MULTI_STYLE`, `LABEL_MISMATCH`, `DOES_NOT_STACK`, `BANK_AGE`, `CROSSCHECK_MISMATCH`, `PAGE_STALE`. The panel sorts nothing; it adds three things at fixed places:
      - the switch "I am on a Slayer task for this boss" (`data-action="setup-on-task"`, pressed when `state.onTask === true`) next to the `ON_TASK` or `ON_TASK_UNKNOWN` line, or at that place when neither is there, whenever `context.onTask` is not `true` or `state.onTask` is `true`;
      - (D25) when `context.bankKnown` and `context.bankSource` is one of `FILE_DATED_SOURCES`: the stage 1 `freshnessChip({ label: 'Bank', source, at }, now)` at the place where `BANK_AGE` would stand. The chip words the time as "changed … ago", which is what is known for such a source;
      - the source line "From the wiki page {page}, tab {label}, read {date}" as the last line, as a button that opens the page (`open-external`, URL `https://oldschool.runescape.wiki/w/` plus the title with spaces as underscores, percent-encoded), unless the notes hold `PAGE_STALE` or `CROSSCHECK_MISMATCH`, which then stand in its place. `page` is the `page` of the chosen variant's summary and `date` the `checkedAt` of that page in `view.activity.pages`, so an activity that spans two pages names the right one;
   5. the slots;
   6. "Carry": the `special` items (bank mode);
   7. the example loadouts of the variant, one item per slot with its tick;
   8. the inventory: when there are several, one tab button per inventory (`setup-inventory`, `data-index`), and the grid of `state.inventoryTab` (0 when unset or out of range);
   9. "Other wiki setups on this page": every entry of `view.extras` as a grid under its label.
3. Bank slots (§16.3): the 11 worn slots in the order of `WORN_SLOTS`. A row shows the icon, the item name or "Empty", the primary reason, and every warning. A button (`setup-toggle`, `data-slot`) expands it; expanded it shows, in this order, the details, the passed-over items with their reasons (at most three), the alternative, the switch items, and, when there is a pick, the button "I can't use this" (`setup-unusable`, `data-item` the pick's `ownedId`). The row's element has the id `setup-slot-<slot>`.
4. Recommended slots (§16.4): for every list of the table, each row with its lead text, parts, tiers and alternatives laid out as on the wiki ("+" between parts, ">" between tiers, "/" between alternatives). An alternative shows its icon and wiki name, a tick when owned (with the found member's name when it differs), for an item that is not owned its price ("about 1.25M") or "untradeable" when `tradeable` is `false` and nothing when neither is known, every note in full, and each condition as "text: yes", "text: no" or "text: not known" (and the text alone for a status of `null`, which a condition on the weapon in hand has: 5.10). The row of `firstOwned` is highlighted. Nothing is summed.
5. `inventoryGrid` (§16.5): 28 cells in wiki order, four across for orientation `v` and seven across for `h` (`InventoryResult.orient`); an empty cell is an empty box. A class placeholder has no item of its own: without a `chosen` it is shown by its `clsText`, and a cell without `ref` and `clsText` by its `raw`. A `have` of `null` (status `unresolved`) is shown as unknown, never as 0. A cell shows the icon of `chosen` when set, else of its own item, a status mark with a class per status and a text alternative (found, partly found, other dose, substitute, placeholder, not found, not matched), a "noted" mark, the stack amount, and its reason sentence as the title. Under the grid: the overflow cells; one line per entry of `lines` with "have / need" and the reason sentence; each cell warning once; the rune pouch runes with have and need, the pouch that was found, and the `INV_RUNES` sentence.
5a. (D23) An inventory with `annotated: false` is drawn as the wiki wrote it: the same grid with icons, stack amounts and "noted" marks, and no status mark, no status class, no title sentence and no price on any cell; no lines under it; the rune pouch runes with their wiki amounts only and no "found" wording. Above the grid stands one line by `why`: for `bankUnknown` nothing more than the setup's `BANK_UNKNOWN` (it is already shown); for `noItemIndex` the UI notice "Item names are not downloaded yet, so this inventory is shown as the wiki writes it." Neither states anything about the account.
6. `view.result` is `null`: the panel shows the mode switch and the notice "Setup data from the OSRS Wiki is not available yet. Check the connection, then use Refresh data under Settings.", followed by the labels of `view.missing`.
7. Every value goes through `html`. The components import no clock and change neither argument.

**Tests to write first**
- `reasonLine: shows the sentence, the provenance and the severity` — `WIKI_RANK` → "Wiki choice 2 of 5 for this slot." with the tag "Wiki".
- `reasonLine: a parameter with markup is escaped` — `NOTE_WIKI` with `HOSTILE` → `HOSTILE_ESCAPED` in the output and no `<img`.
- `reasonLine: BANK_AGE follows now` — the same reason (source `exporter`) rendered with two values of `now` differs.
- `inventoryGrid: 28 cells in wiki order` — the k-th cell box holds the k-th cell's item.
- `inventoryGrid: every status has its mark and its text alternative`.
- `inventoryGrid: an inventory that is not annotated shows no status mark` (R6) — the `bankUnknown` and the `noItemIndex` samples: 28 boxes in wiki order with icons and amounts; no status class, none of the seven status texts ("not found" among them), no "have / need" line, no price and no "found" wording anywhere; the `noItemIndex` one carries the notice about item names, the `bankUnknown` one does not.
- `inventoryGrid: a substitute shows the chosen item's icon and the reason names both`.
- `inventoryGrid: the lines show have and need`; `… a warning is shown once`; `… rune pouch runes and the pouch`; `… overflow cells follow the grid`; `… an unresolved cell shows the wiki's text, escaped`.
- `setupPanel (bank): eleven slot rows in slot order` — Vorkath "Ranged", mid bank.
- `setupPanel (bank): each row shows exactly one primary reason sentence`.
- `setupPanel (bank): warnings are visible without expanding`.
- `setupPanel (bank): an expanded row shows details, at most three passed-over items, the alternative and the "I can't use this" button`.
- `setupPanel (bank): an empty slot has no "I can't use this" button`.
- `setupPanel (bank): "Carry" lists the special-attack weapons`.
- `setupPanel: the mode switch marks the current mode`.
- `setupPanel: the variant strip marks default, special purpose, a failed requirement and wiki examples`.
- `stripOrder: plain variants, then special-purpose, then failed requirement, then examples, each in wiki order` — summaries in the wiki order [special A, plain B, failing C, example D, plain E, special and failing F] → B, E, A, C, F, D; a variant with an `unknown` requirement keeps its place among the plain ones; the input array is not changed.
- `setupPanel: the strip follows stripOrder` — Zulrah: Magic, Ranged, Melee, then "Magic (Diary kill)" (special purpose), then the five loadout examples.
- `setupPanel: bank unknown shows BANK_UNKNOWN and the button to the wiki's recommendation`.
- `setupPanel: no variant line when there is no variant reason` — the `bankUnknown`, `bankUnknownRecommended` and `asked` samples: the markup holds neither "Shown first because" nor "You chose this setup"; the `bank` sample holds the first.
- `setupPanel: the notes are shown in the order they come in` — a result whose notes are in the §16.6 order renders them in that order; the same notes reversed render reversed (the panel does not sort).
- `setupPanel: a file-dated bank shows the freshness chip instead of BANK_AGE` (R22) — the `fileDatedBank` sample (Quest Helper): the markup has the chip with "changed" and no "old."; the `bank` sample (exporter) has the `BANK_AGE` sentence and no bank chip.
- `setupPanel: missing datasets are named above a setup that was still built` — the `noItemIndex` sample names "Item names".
- `setupPanel: the on-task switch appears while the account is not on task` and `… is pressed only for state.onTask === true` — an object or a string as `state.onTask` does not press it.
- `setupPanel: the source line opens the wiki page` — its URL passes `isAllowedExternal`; `… PAGE_STALE replaces the source line`; `… names the page of the chosen variant` — a view whose activity has two pages and whose chosen variant stands on the second.
- `setupPanel (recommended): ticks equal the owned alternatives`; `… the first owned row is highlighted`; `… a price for a missing item, "untradeable" for one without`; `… conditions show their status`.
- `setupPanel: Recommended shows no total` — the markup has no "total", "sum" or "set price".
- `setupPanel: an example variant shows its loadout and inventory`.
- `setupPanel: several inventories get tabs and the chosen one is drawn`.
- `setupPanel: without a result it says the data is missing and lists the datasets`.
- `setupPanel: hostile note, label, item name and raw cell are escaped` — the `hostile` sample has the `HOSTILE` string as a note text, a variant label, a wiki name, an unresolved cell's raw text and a page title; the markup holds no `<img` that is not an item icon and no tag with a handler attribute. (As built: the escaped text itself still reads `onerror=alert(1)`, as text and inside the percent-encoded image address, so "no `onerror`" is checked on the tags with their attribute values taken out.)
- `setupPanel: names only the actions of 5.14` and `… loads images from the wiki only`.
- `setupPanel: renders from its arguments alone` — frozen arguments; two clock times, one `now` → equal markup.

Written in task 17 besides these (all in the three test files): `reasonLine` tags and classes per provenance and severity, a reason without a sentence, `reasonList`, `reasonText`; `inventoryGrid` orientation, an empty slot, a status it does not know, the warn mark, a placeholder without a found member, an item without a picture, stack and noted marks, a count that is not known, each pouch state, a rune that is no item, hostile text, nothing to click, an inventory that is none; `wikiPageUrl`; `stripOrder` with examples and with input that is no list; `setupPanel` real details and switch items, `slotRow` by itself, `expanded` values that are not `true`, the default mark while another variant is on screen, no coverage with an unknown bank, Recommended with an unknown bank, the chip before a page note and none with an unknown bank, the switch behind `VARIANT_REQUIRES`, `CROSSCHECK_MISMATCH` in place of the source line, the source line without a day, the amount of a worn stack, one inventory and none, the other wiki setups, a view that is none, hostile text in the Recommended lists, what every button carries, the lists of the table in order, a list without a label, the wiki's row numbers, the name of the found member, an item that is found and untradeable, notes in full, the signs between parts, tiers and alternatives, a row without an item, a price that is 0 or no number, and Recommended without a substitute.

**Open points found in task 17**
- **For task 18, the registry test.** `test/renderer/views/index.test.js` checks every sample of a view with `/\son[a-z]+\s*=/i` over the whole markup ("writes no script, style or handler attribute"). The `hostile` sample renders `HOSTILE` escaped, and the escaped text still contains ` onerror=alert(1)`, so that sample cannot be one of `SAMPLES.bosses` unless the check is narrowed to tags. Task 18 keeps `hostile` for its own escaping test and leaves it out of the registry samples (its test line was edited).
- **Nothing imports the three components yet.** They are in no bundle of the app until the Bosses view of task 18 imports `setupPanel.js`; `npm run smoke` after task 17 only proves that the Settings view still builds with `datasetLabels.js`. Task 18's `npm run package` is the first build of the app that contains them (they import `src/shared/setup/gearCell.js`, and with it `wikitext.js`, for `WORN_SLOTS`). Checked in task 17 outside the repository: `setupPanel.js` bundled by webpack with the rules of `webpack.renderer.config.js` gives no error and no warning (68 kB minified, with the stylesheets and the shared modules it imports).
- **The panel shows no icon for a passed-over item or for the alternative**, only their reason lines, whose sentences name the item. `skipped[].ref` and `alternative.pick` are there if a later task wants the pictures.
- **A cell's title is its sentence alone** (§16.5). A sentence such as "11 needed, 80 found in your synced bank." does not name the item; the line under the grid does. Prefixing the name would compose a sentence (constraint 19), so it was left.
- **Display, from tasks 4 and 11, unchanged:** a wiki name is shown with its `#anchor` ("God capes#Imbuing") wherever the view model carries it, and a dose cell shows the picture of the page's default version.

**Acceptance.** The three checks.

**Commit.** `feat: add the setup panel with slot rows, reasons and the inventory grid`

---

### Task 18 — Bosses view, the mode switch and the Settings entry

**Files**
- Create: `src/renderer/views/bosses.js`, `src/renderer/styles/bosses.css`
- Modify: `src/renderer/views/index.js`, `src/renderer/views/settings.js`, `src/renderer/loader.js`, `src/renderer/index.js`, `src/renderer/components/setupPanel.js` (as built: it exports `SETUP_MODES`, the two modes with their labels, which the Settings card and the Bosses view read; nothing the panel shows changes)
- Test: `test/renderer/views/bosses.test.js`, `test/renderer/views/index.test.js`, `test/renderer/views/settings.test.js`, `test/renderer/loader.test.js`, `test/renderer/views/samples.js`

**Interfaces**
- Consumes: contracts 5.13, 5.14; `setupPanel`, `reasonLine`, `reasonList`, `wikiPageUrl` (the wiki button of a row), `datasetLabel` (the missing-datasets notice).
- Produces: the Bosses view; `view.load(api, state)`; `view.smoke`.

**Behaviour**
1. (D13) `loader.js` calls `view.load(api, state)`. `renderer/index.js`, in a smoke run, after each view is on screen, awaits `view.smoke(getContext)` when the view defines it, `getContext` being the function that returns the current handler context.
2. The registry is Account, Bank, Bosses, Settings.
3. `load(api, state)`:
   1. `list = await api.bosses.list()`.
   2. **Account guard** (finding 6). The view state lives for the whole session and belongs to no account, so `load` ties it to one: when `state.accountId` differs from `list?.accountId ?? null`, it deletes `state.open`, `state.onTask`, `state.expanded` and `state.inventoryTab` and then sets `state.accountId` to the list's account id (`null` without an account). This happens before anything is asked for a setup, so the next account never gets the previous account's open boss, and never its "I am on a Slayer task" override, which would put a Slayer helmet into the setup of an account that is off task. `state.filter` is kept: it is not account data. `render` stays pure; only `load` and the action handlers change the state.
   3. While `state.open` is set, `setup = await api.setup.get('boss:' + state.open, null, { onTask: state.onTask?.[state.open] === true })`; else `null`. The variant argument is always `null`: the view remembers no variant. The stored choice of the account (`manual.variantChoice`, written by `setup.choose`) selects it, so a choice can neither be lost nor reach another account through the view state.
4. `render`, with no account (`list` is `null`): the empty state of the Bank view's kind, with a button to Account. With `list.missing` not empty: a notice "Some wiki data is not downloaded yet: <labels>. Rows may be incomplete. Check the connection, then use Refresh data under Settings." With `list.errors` above 0: a notice "N bosses could not be shown because of an error in GearScape. The other rows are not affected." (singular "1 boss could not be shown …"), above the list and in the detail. Both notices are UI text about the app's own data and state no fact about the account.
5. The list (§13.4), while no boss is open:
   - filters: a select for the state (All, Ready, Caution, Not known, Locked), a select for the ladder tier, a checkbox "No kills recorded"; `data-input` `boss-state`, `boss-tier`, `boss-no-kills`. A change replaces the inside of `#boss-list` only.
   - rows in the order the main process sent. `ready` and `caution` rows are shown expanded: name, state, tier, the kill-count line (`experience.reason`), the Combat Achievement line, the guide line, then positives, cautions and unknowns as reason lines, and the recommended levels with the account's levels. `unknown` and `locked` rows follow under the heading "Not yet", collapsed to name, state and the `stateReason` sentence.
   - a row with `hasSetup` has a button "Setup" (`data-action="open-boss"`, `data-boss` the key); every row has a button that opens its wiki page (`open-external`).
   - the state is worded Ready, Caution, Not known, Locked.
6. The detail, while `state.open` names a row of the list: a button "All bosses" (`close-boss`), the boss's name and state, its four reason lists in full, the experience, Combat Achievement and guide lines, and `setupPanel(data.setup, panelState(state))`. `panelState` derives the panel's state: `{ now, expanded, inventoryTab, onTask: state.onTask?.[state.open] === true }`. The view state itself is never handed to the panel: its `onTask` is a map by boss key, and a map is truthy, so the panel's switch would show pressed for every boss as soon as one was toggled. A boss without a setup shows the line "The wiki has no gear table for this boss." in place of the panel. A `state.open` that names no row is treated as not set. The panel is drawn only when `data.setup.accountId` equals `data.list.accountId`.
7. Actions:
   - `open-boss`: sets `state.open`, clears `state.expanded` and `state.inventoryTab`, reloads. `close-boss`: unsets `state.open`, reloads.
   - `setup-mode`: `api.settings.set({ setupMode })`, then reloads.
   - `setup-variant`: calls `api.setup.choose('boss:' + open, variantId)`, clears `state.expanded` and `state.inventoryTab`, reloads. Nothing about the variant is kept in the view state.
   - `setup-toggle`: flips `state.expanded[slot]`, reloads.
   - `setup-unusable`: `api.account.setManual({ unusable: [...data.setup.unusable, id] })` without a duplicate, then reloads.
   - `setup-inventory`: sets `state.inventoryTab`, reloads. `setup-on-task`: flips `state.onTask[open]`, reloads.
8. `smoke(getContext)`: when the list has a row with a setup, it opens the first such row, sets the mode to `bank`, expands the weapon row, sets the mode to `recommended`, sets it back to `bank` and closes the boss, re-reading the context after every reload. With no such row it does nothing.
9. `reloadOn` is `['data-status']`.
10. Settings (§16.1): a card "Setups" with the two choices "From my bank" and "Recommended (wiki)" as radio buttons (`data-action` `setup-mode-bank`, `setup-mode-recommended`), the stored one checked, and the sentence "Used for every setup the app shows." A choice is saved with `api.settings.set`.
11. Undoing "I can't use this". The same card shows, for the active account, "Items marked as not usable: N" and, when N is above 0, a button "Clear the marks" (`data-action="clear-unusable"`) that calls `api.account.setManual({ unusable: [] })`. The Settings view's `load` gets N from `api.account.get()`; without an active account the line is left out.

**Tests to write first — `bosses.test.js`**
- `bosses view: is the view the contract describes` — id, title, `reloadOn`, the eight actions, the three inputs, `smoke`.
- `bosses view: load asks for the list only while no boss is open`.
- `bosses view: load asks for the open boss's setup with the on-task switch of that boss` — state `{ accountId: 'a1', open: 'vorkath', onTask: { vorkath: true } }` and a list of account `a1` → `api.setup.get('boss:vorkath', null, { onTask: true })`; with `onTask: { zulrah: true }` → `{ onTask: false }`.
- `bosses view: load never sends a remembered variant` (R20) — the second argument of `api.setup.get` is `null` in every case, also for a state that still carries a `variant` field from an older build.
- `bosses view: an account switch clears the on-task switch and the open boss` (R1, R20) — state `{ accountId: 'a1', open: 'vorkath', onTask: { vorkath: true }, expanded: { weapon: true }, inventoryTab: 1, filter: { state: 'ready' } }`, the list comes back for account `a2`: `api.setup.get` is not called, the state has no `open`, `onTask`, `expanded` or `inventoryTab`, `state.accountId` is `a2`, and `filter` is unchanged. A list for `a1` again changes nothing. A list of `null` (no account) clears the four fields too.
- `bosses view: the first load adopts the account` — an empty state and a list of account `a1` → `state.accountId === 'a1'`; a boss opened after that (the `open-boss` action, then a reload) stays open and its setup is asked for. A state `{ open: 'vorkath' }` that has no `accountId` is cleared like any other mismatch.
- `bosses view: the panel gets a derived state` — `panelState({ now, open: 'zulrah', onTask: { vorkath: true }, expanded: { head: true }, inventoryTab: 2 })` is `{ now, expanded: { head: true }, inventoryTab: 2, onTask: false }`; in the rendered detail of Zulrah the on-task switch is not pressed although the map holds an entry for Vorkath.
- `bosses view: says how many bosses could not be shown` (R17) — a list with `errors: 2` shows "2 bosses could not be shown"; `errors: 1` the singular; `errors: 0` no such notice.
- `bosses view: no account`; `… missing datasets are named`.
- `bosses view: ready and caution rows are expanded, the others stand under "Not yet"` — a list with one row of each state, in the order ready, caution, unknown, locked.
- `bosses view: a row shows its reasons as sentences` — a `caution` row with `STAT_SHORT` shows "Slayer 80; the wiki's ladder recommends 87." (as its params say).
- `bosses view: a row without a setup has no setup button`.
- `bosses view: every row opens its wiki page through open-external`.
- `filterRows: by state, by tier, by no kills, and combined`.
- `bosses view: a filter replaces the list only` — the input handler calls `patch('#boss-list', …)` and not `reload`.
- `bosses view: the detail shows the four lists and the setup panel`.
- `bosses view: a boss without a gear table says so`.
- `bosses view: bank unknown shows the switch to Recommended` — the detail with the `bankUnknown` sample.
- `bosses view: an open key that is not in the list falls back to the list`.
- `bosses view: open-boss and close-boss change the state and reload`.
- `bosses view: setup-mode stores the mode`; `… setup-variant stores the choice under boss:<key> and keeps nothing in the state`; `… setup-unusable appends the id once`; `… setup-on-task flips the switch for the open boss only`; `… setup-toggle and setup-inventory change the state`.
- `bosses view: smoke opens one setup in both modes` — a fake context whose `reload` re-renders: `api.settings.set` is called with `recommended` and with `bank`, and `state.open` is unset at the end.
- `bosses view: smoke does nothing without a setup row`.
- `bosses view: hostile boss name and requirement text are escaped`.

**Tests to write first — the rest**
- `loader: load receives the view's state`.
- `view registry: lists Account, Bank, Bosses and Settings`; `SAMPLES.bosses` gets the fresh-install sample `{ list: null, setup: null }`, a list, a list with missing datasets, and one detail per `setupView` kind except `hostile` (`SETUP_KINDS` of `samples.js` lists the kinds; the escaped text of the `hostile` sample still contains ` onerror=`, which the registry's check for handler attributes would take for one, and that sample has the escaping test of its own); `STATES` gets `{ open: 'vorkath' }`, `{ open: 'vorkath', expanded: { weapon: true }, inventoryTab: 1, onTask: { vorkath: true } }`, `{ open: 'zulrah', onTask: { vorkath: true } }` and `{ filter: { state: 'locked', tier: 'Elite', noKills: true } }` (`render` takes these as they are; the account guard is `load`'s). The shape test accepts an optional `smoke` function. All existing registry tests then run for the Bosses view: every action and input used and defined, links allowed, images from the wiki only, pure in `state.now`, no image on a fresh install.
- `settings view: shows the setup mode and stores a new choice`.
- `settings view: counts the items marked as not usable and clears the marks`; `… shows no count without an active account`.

**As built in task 18** (where it differs from, or adds to, the rules above; contract 5.14 says the same)
- **`load` and a setup that throws** (added to rule 3). `api.setup.get` is asked only while `state.open` names a row of the list that came back. When it throws, `load` still resolves, with `setup: null` and `setupFailed: true`, and logs `The setup of the boss "<key>" could not be loaded:` with the error; the detail then shows "The setup of this boss could not be shown because of an error in GearScape. The rest of the page is not affected." in the place of the panel. Reason: the boss stays open in the view state, so a load that rejected would reject again on every reload and on every return to the view, and the list could not be reached until the app is closed. The console error fails a smoke run, as it should.
- **`open-boss` navigates** (rule 7 said "reloads"). It calls `ctx.navigate('bosses')`: `loader.navigate` shows the view from its top, while a reload keeps the scroll position, and a boss opened from far down a list of 71 rows would come up somewhere in its middle. Every other action reloads as the rule says. `open-boss` opens only a boss of the list on screen.
- **The detail draws the panel for the open boss's own setup only** (rule 6): `data.setup.accountId` equals `data.list.accountId` and `data.setup.activity.id` equals the row's `activityId`. Without the second test the setup of the boss that was open a moment ago could stand under the next boss's name for one render.
- **"The wiki has no gear table for this boss."** (rule 6) is shown for a row without a setup only while neither `gear-tables` nor `equipment` is among `list.missing`. While one of them has not arrived no boss has a setup, which says nothing about the wiki; the panel is then drawn with the answer of `setup.get` (`result: null`), and names the missing data.
- **Each sentence once** (rules 5 and 6 said the lists "in full" next to the experience and Combat Achievement lines). The kill count and the Combat Achievements stand on lines of their own above the lists, so `EXPERIENCE` and `CA_PROGRESS` are left out of the positives that follow: otherwise "Kill count 310." stood twice in one row.
- **The Combat Achievement line** is made in the view from `experience.ca` with `reason('CA_PROGRESS', { done, total })`, whenever the two counts are whole numbers. The main process puts that reason among the positives only once a task is done; §13.6 shows the line whenever the counts are known, also "0 of 11".
- **The guide line** is the `GP_GUIDE` sentence followed by a link button "Wiki guide" that opens `guide.page` (`open-external`).
- **A bank chip above the list and above a boss**: the stage 1 `freshnessChip({ label: 'Bank', source, at }, now)` from `list.bank`, while the bank is known. The rows are judged by that bank, and every value the app shows from sync carries its source and age. It is also what makes the registry test "measures every age against state.now" bite for the list, which that test renders without an open boss.
- **Rows.** A row in full: name, state, tier, buttons; the kill-count, Combat Achievement and guide lines; positives, cautions, unknowns; the recommended levels. A collapsed row: name, state, buttons, the `stateReason` sentence (no tier, as rule 5 says). A state that is none of the four is shown collapsed and worded "Not known". An empty list says "No bosses", and filters that leave nothing "No boss matches".
- **The detail** shows the four lists under the headings "Blockers", "Not known", "Cautions", "Positives", in that order (the order §13.2 gives the state reason); a list that is empty has no heading.
- **Recommended levels** are drawn as "Recommended levels (yours / recommended)" followed by one chip per level, "Ranged 86 / 80", coloured by `status`; a level that is not known is a dash, never 0. Inside an alternative the chips are joined by "+", the alternatives of a block by "or", and a line keeps two blocks apart (`soft[].block` and `.alt` of task 15).
- **Filters.** Both selects have "All" as their first option; the labels are "State", "Ladder tier" and "No kills recorded". The view state keeps the filter as `{ state, tier, noKills }` with `''` for "All"; a value none of the options has is no filter.
- **Settings.** The card "Setups" stands between "RuneLite" and "Wiki data". Its two radio buttons are those of `SETUP_MODES`; a stored mode that is neither checks none. The count is shown with a count of 0 as well (then without the button). The sub-title of the "Wiki data" card, which still spoke of item and price data only (open point of task 8), is now "What the app downloads from the OSRS Wiki."
- **`renderer/index.js`** runs `view.smoke` for the first view as well, and logs steps that throw instead of ending the start with them, so the other views are still opened.
- **Samples.** `FRESH_INSTALL().bosses` is `{ list: null, setup: null }` and its `settings.unusableCount` is `null`; `settingsData()` has `unusableCount: 2`. `SAMPLES.bosses` of `index.test.js` holds, besides the samples named above, the bank setup of Vorkath with a second inventory (no fixture setup has two, and the tabs carry `setup-inventory`) and the setup of Zulrah (for the state that has Zulrah open); its list with missing datasets also has `errors: 2`.

Written in task 18 besides the tests above (the names above stand in `describe` blocks: `bosses view`, with `load`, `the list`, `the detail`, `actions` and `smoke` inside it, `filterRows`, `createLoader`, and `settings view` › `the Setups section`): `load` for a key that is not in the list, a failing `setup.get`, a failing list, the same account again, a state without an account; the bank chip; the order inside each group, no "Not yet" heading without collapsed rows, a state the view does not know, the order of the lists in a row, the three lines of a boss and none without data, each sentence once, the levels with alternatives and an unknown level, no levels in a collapsed row, the options of the filters and the rows they leave, no match and an empty list, each filter keeping the others, a filter before the list has arrived; an empty list's heading left out, the panel's state reaching the panel, no "no gear table" while the gear tables are missing, the panel only for the list's account and for the open boss, a setup that could not be built, a boss whose setup has not arrived; `open-boss` for a boss that is not on screen, `setup-mode` for a mode the app does not have and when saving fails, `setup-variant` without a boss or a variant, `setup-unusable` for what is no item id, `setup-on-task` without a map, `setup-toggle` and `setup-inventory` for values they do not take; `smoke` without an account; `render` on frozen arguments; `filterRows` with nothing set, with values no option has, and with no list; the Settings card's place, a mode it does not know, a failing `setManual`, an account whose marks cannot be read.

**Open points found in task 18**
- **"All bosses" does not bring the list back where it was left.** The view is rewritten at the scroll position of the page it replaces (`writeKeepingPlace`), and a view has no access to that position. `open-boss` gets round it with `navigate`; for the way back the position of the list would have to be remembered by `renderer/index.js`.
- **A boss without a setup cannot be opened.** The "Setup" button is the only way into the detail (rule 5), so a locked or not-known boss without a gear table shows the one sentence of its `stateReason` and its other reasons cannot be reached. On the whole saved data these are Bryophyta, Obor and the two Gauntlets; on a first start without a connection it is every boss. A "Details" button on such rows would be one line and one test.
- **Marks and choices go to the account that is active when the call arrives** (contract 5.13: `account.setManual` and `setup.choose` name no account). A click on "I can't use this" in the moment between a switch of the account and the reload that follows it (150 ms and the load) would write the mark list of the account on screen into the next account. The view cannot close that gap; an account id in the two calls would.
- **A choice the store refuses is not said.** When `setup.choose` answers `false` (the store keeps at most 500 choices, 5.1) the view shows the stored variant again and nothing else.
- **For task 19, the seeded smoke pass.** The Bosses view's `smoke` opens the first row of the list that has `hasSetup` (list order, so a ready or caution boss before the others), through `navigate`; it stores the mode `bank`, `recommended` and `bank` in the profile of the run. A setup that throws is a console error of the renderer, 'The setup of the boss "<key>" could not be loaded:', and steps that throw are 'The smoke steps of the view "bosses" failed:'.
- **The setups were not looked at inside the running app.** The manual look of the acceptance was made offline (the app was started on the profile of `scripts/dev-profile.mjs` behind a proxy address nothing listens on, so that it could not download the datasets: constraint 3), and without gear tables no boss has a setup. The setup panel inside the Bosses view was looked at as static pages with the app's stylesheets and without pictures. The seeded pass of task 19 is the first run of the app with a setup on screen.

**Acceptance.** The three checks, and `npm run package` exits 0. `npm start`, with the profile of `scripts/dev-profile.mjs`, shows the Bosses entry in the sidebar (a manual look, reported in one sentence).

**Commit.** `feat: add the Bosses view with readiness and setups in both modes`

---

### Task 19 — Stage verification

**Files**
- Create: `scripts/smoke-profile.mjs`, `scripts/data/seed-cache.mjs`, `scripts/dry-run.mjs`
- Modify: `scripts/smoke.mjs`, `src/main/index.js`, `src/main/smoke.js`
- Test: `test/main/smoke.test.js`, `test/scripts/smokeProfile.test.js`, `test/scripts/dryRunReport.test.js`, and (added in task 19) two tests in `test/shell.test.js`

**Interfaces**
- Consumes: everything.
- Question for the user this task touches: Q4 (the probe). Without a yes in the chat the task makes no request at all.
- Produces:

```js
// src/main/smoke.js — pure, no electron import
// createSmokeCheck() gains
//   hold(promise)    the verdict waits until the promise has settled (the timeout still applies);
//                    a rejection is recorded as a problem
//   request(url)     → 'image' | 'local' | 'outbound', by smokeRequestRule; counts the 'image' answers and
//                    records an 'outbound' one as the problem "outbound request to <host>" (the host only)
//   expectImages(kind)   'none' | 'some': checked when the verdict is given. 'none' and at least one image
//                    request → problem; 'some' and no image request → problem "no item icon was asked for"
// The result of onDone gains counts: { images: int, outbound: int }; smokeReport prints them after SMOKE OK.
// SMOKE_TIMEOUT_MS becomes 30000.
// As built in task 19:
//   hold(value)      a value that is no promise counts as settled; a hold that settles before the renderer is
//                    ready ends nothing; the verdict is given when the settle period is over AND no hold is
//                    open. A rejection is the problem <error message>. When the timeout ends a run after the
//                    renderer was ready, the problem reads "the checks of the main process did not finish
//                    within <n> ms" (before: "renderer did not send gs:ready within <n> ms", as it was).
//   request(url)     counts every outbound request and names each host once ("outbound request to <host>",
//                    "… to an address that cannot be read" for a URL that does not parse). After the verdict
//                    it still classifies, and counts nothing.
//   expectImages(kind)   RangeError for any other kind. Checked last, also when the run times out. 'none'
//                    with n image requests is the problem "<n> wiki image(s) was/were asked for where none
//                    is shown".
//   smokeReport      "SMOKE OK (images <n>, outbound <m>)"; "SMOKE OK" alone for a result without counts.
//                    A SMOKE FAIL line is as before and prints no counts.
export function smokeSeedDir(env)   // → env.GEARSCAPE_SMOKE_SEED when it is a non-empty string, else null
export const SMOKE_PIXEL_PNG        // base64 of a 1 by 1 transparent PNG, written out in the source
export function smokeRequestRule(url)
// → 'image'     https://oldschool.runescape.wiki/images/…   answered inside the app with the pixel
//   'local'     file:, data:, blob:, about:, devtools: and chrome-extension: URLs, and http:, https:, ws:
//               and wss: URLs whose host is localhost, 127.0.0.1 or [::1] (the page itself and, under
//               `electron-forge start`, its dev server)
//   'outbound'  everything else, and every URL that does not parse
// As built: the wiki under another port, over http, or with a path that leaves /images/ ("/images/../api.php")
// is outbound; so is anything that is no text.
export const SMOKE_BOSS_COUNT       // 71: the bosses of the hiscores, each of which a seeded run must account for   (task 19)
export async function seededRunProblems({ sync, engines })   // → [string]; [] for a sound run   (task 19)
// Rule 1a (a) to (e) as one function, so that it is tested: sync.refresh(); "the seeded run has no active
// account"; "the seeded run has no boss list for its account" (engines.bosses answered null); "the seeded run
// shows no boss with a setup"; "<n> boss(es) could not be built" for errors above 0; "the boss list accounts
// for <n> of 71 bosses" when rows plus errors are not 71; then every line of engines.selfCheck(). Rejects
// when a service does; src/main/index.js holds the verdict on it, so a rejection is a problem of the run.

// scripts/data/seed-cache.mjs
export async function datasetValues(raw, { slices = false, now = Date.now() } = {})
// → Promise<{ [datasetName]: value }> for all ten datasets, in the order of the registry.
// CHANGED in task 19: it is async, and takes `now` (the checkedAt of the gear pages).
// raw: what loadSaved(root) returns, or the same shape built from the test fixtures (fixtureRaw() below).
// As built: every value is made by the dataset's own loader, the definition of DATASETS, which is handed a
// client that answers each request from `raw` in the shape the wiki answers in (bucket answers paged by
// limit and offset, page answers with or without text, the calculator and price files under their first
// address). So a value passes every check of its loader, with the loader's own limits, and is exactly what
// a download would have stored; a value a loader refuses rejects with the loader's message. monsters gets
// its attributes as the loader decides: from the calculator rows (attributesFrom 'dpsCalc') for the saved
// bucket, which has no `attribute` field; 'bucket' for the fixture rows, which carry the field; null when
// the bucket has none and raw.dpsMonsters is null. A request `raw` has no answer for fails that dataset.
// slices: true (fixtures): the six wiki loaders run with every `min…` limit set to 0 (what they ask besides
// a count stays: the three item ids of the item index, the share of unreadable gear rows), and equipment,
// aliases, mapping and prices are taken directly in the shapes their parsers return, because those parsers
// have minimum counts of their own (test/main/engines.test.js already does the same).
export async function writeDatasetCache(dir, values, fetchedAt)   // → [name]; one <name>.json per dataset
// As a script: node scripts/data/seed-cache.mjs --saved <dir> --out <dir>

// scripts/smoke-profile.mjs
export function fixtureRaw()                   // → the fixtures in the shape of loadSaved(); dpsMonsters null   (task 19)
export function testAccount(bankName, at)      // → what one sync hands the account store   (task 19)
// { rsn: 'Test Main', mode: 'main', modeSource: 'exporter', sections: { bank, skills, quests, slayer } }, every
// section from the exporter at `at`: the bank 'early'|'mid'|'late'|'edge' (throws for another name), the
// levels the bank's description in banks.json names (every other skill 50, 70, 99; edge as mid), every
// quest of quests.json FINISHED but "Desert Treasure II - The Fallen Empire" (NOT_STARTED, so the list has
// locked rows), and a Slayer section without a task. The dry run builds its synthetic account from it.
export async function buildSmokeProfile(dir)   // → { accountId: 'rsn:test main', datasets: [name] }
// Writes wiki-cache/<name>.json for all ten datasets from test/fixtures (datasetValues and writeDatasetCache,
// fetchedAt = now), accounts/<id>.json for the account "Test Main" with the mid bank, skills, quests and a
// Slayer section without a task, and settings.json with selectedAccountId set to that account.
// As built: the account is written by the app's account store and the settings by its settings store.
// As a script: node scripts/smoke-profile.mjs <dir>

// scripts/smoke.mjs   (task 19; it runs only when started as a script)
export function passVerdict(line)     // → the verdict a line of the app's output stands for, or null
export function smokeSummary(passes)  // passes: [{ name, verdict }] → "SMOKE OK", or "SMOKE FAIL: [seeded] …; …"

// scripts/dry-run.mjs
export function dryRunReport(stats)   // → [string] lines of the form "<label>: <number>"; -1 for a figure that is not known
export function dryRunVerdict(stats)  // → [string] why the run fails (rule 5, last point); [] when it passes
export function dryRunArgs(argv)      // → { saved, cache, bank, account, probe }; throws on a bad argument
// As built in task 19: bank is null when --account is given (giving both throws); cache defaults to
// <system temp>/gearscape-dry-run-cache, and only that default folder is emptied before it is written.
export const BUDGETS_MS               // { longestStretch: 50, coldList: 2000, warmList: 50, resyncList: 50, slowestSetup: 100 }
export const STAFF_PAIRS              // the five neighbours of §8.5: [{ first, second, above, below }], the amendment's counts
export const PROBE_USER_AGENT         // 'GearScape/2.0 (OSRS account helper; dev)'
export function offlineNetwork()      // → { fetchImpl, attempted() }: every request rejects "the dry run is offline" and is counted
export function syntheticAccount(bankName, at)   // → Account "Test Main" (id 'rsn:test main') from testAccount(); in memory only
export async function measureDryRun({ cache, account, tables })   // → { stats, problems: [line of selfCheck] }
// The run itself over a cache that is already seeded; the test runs it over the fixtures. stats:
//   { datasets: { [name]: int|null }, pages: { aligned, stale, bucketOnly }, bosses: { catalogue, problems,
//     rows, withSetup, errors }, states: { ready, caution, unknown, locked }, variants, setups: { built, threw },
//     inventories: { annotated, notAnnotated }, reasons: { [code]: int }, textNames, staff: [{ above, below }] × 5,
//     violations, requests, ms: { datasetBuild, coldList, warmList, resyncList, slowestSetup, longestStretch } }
// pages: the three add up (a stale pair is counted as stale, not as aligned). bosses.catalogue, bosses.problems,
// textNames (distinct names of every Activity.unresolved, D32) and staff come from a second build of the
// catalogue and the weapon order with the shared modules, apart from the engines. The longest stretch is
// measured over warm(), bosses() and selfCheck(), from the start of the call to its first yield, between
// yields, and to its end; a setup does not yield and has its own budget. The datasets are read once before
// anything is timed, as the app reads its cache at start.
export async function runProbe({ titles, fetchImpl = fetch, log = console.log })
// → { requests, revisionCheck: { verified, outcome, titles, withRevid, bytes },
//     monsters: { verified, outcome, rows, withAttribute, emptyAttribute, bytes } }
// Rule 5a. outcome: 'answered' | 'refused' | 'invalid' | 'failed on the way' | 'failed'. The only place of
// the script that names the network's fetch; main() calls it under `if (args.probe)` and nowhere else.
```

**Behaviour**
1. **No smoke run talks to the network** (D14, finding 7). Until now a smoke run only switched off the services' `fetch`; pictures are different, because the page itself asks for them. The seeded profile has a bank and setups, so the Bank view and the setup panel render item icons from `https://oldschool.runescape.wiki/images/`. Left alone, every `npm run smoke` would send dozens of picture requests to the wiki, and offline the failed loads would be logged as console errors and fail the run. So, in a smoke run only, `src/main/index.js` installs a stand-in on the default session before the window is created:
   - every request the page makes is classified with `smokeCheck.request(url)`;
   - an `'image'` request is answered inside the app with the 1 by 1 PNG of `SMOKE_PIXEL_PNG`, content type `image/png`, without touching the network;
   - a `'local'` request passes;
   - an `'outbound'` request is cancelled and is a problem of the run.
   The mechanism, in this order of preference. (A) `session.defaultSession.protocol.handle('https', …)`: the handler answers wiki image URLs with a `Response` holding the pixel, forwards a local `https:` URL (if there ever is one) with `net.fetch(request, { bypassCustomProtocolHandlers: true })`, and answers everything else with a network error; the URL the page sees stays the wiki's, so the unchanged Content Security Policy is exercised exactly as in production. Requests of other schemes that are not local (`http:`, `ws:`, `wss:`) are cancelled with `session.defaultSession.webRequest.onBeforeRequest`. (B) Only if (A) turns out not to see the page's image requests in Electron 44: `webRequest.onBeforeRequest` alone, which redirects a wiki image URL to `data:image/png;base64,` plus the pixel (the policy's `img-src` already allows `data:`) and cancels outbound requests. Neither touches a request or response header (`onBeforeSendHeaders` and `onHeadersReceived` stay forbidden by `test/shell.test.js`), neither changes the policy, and neither is installed outside a smoke run. The report says which one was used and why.
   The run proves the stand-in works instead of assuming it: the fresh pass calls `smokeCheck.expectImages('none')` (a fresh install shows no picture, as `test/renderer/views/index.test.js` already demands of the markup) and the seeded pass `expectImages('some')`. If the stand-in did not see the icons, the seeded pass would count none and fail with "no item icon was asked for", instead of quietly loading them from the wiki. Both passes fail on any outbound request. Both verdict lines print the two counts, and `outbound` is 0 in both.
1a. Seeded smoke run (D14). `src/main/index.js`, in a smoke run with `smokeSeedDir(process.env)` set: after the throwaway profile is emptied, the seed folder is copied into it. After the services are built it holds the verdict on one promise that (a) runs a sync cycle, (b) fails with "the seeded run has no active account" when there is none, (c) fails with "the seeded run shows no boss with a setup" when `engines.bosses()` has no row with `hasSetup`, (d) fails with "N bosses could not be built" when the list's `errors` is above 0, or when rows plus errors are not 71, and (e) adds every line of `engines.selfCheck()` as a problem, which covers a boss whose row threw and a setup whose build threw (finding 12). An unseeded smoke run behaves as before, apart from the stand-in of rule 1.
2. `scripts/smoke.mjs` runs two passes and prints each verdict with its name: `[fresh]`, as today, and `[seeded]`, with a profile from `buildSmokeProfile` in the system temp folder passed as `GEARSCAPE_SMOKE_SEED`. Both passes always run. The last line is `SMOKE OK` when both passed, else `SMOKE FAIL: …`; the exit code follows it.
3. In the seeded pass the renderer opens every view; the Bosses view's `smoke` opens one setup in bank mode and in Recommended mode (task 18). Any console error fails the pass, as before.
4. `buildSmokeProfile` imports nothing from vitest. `test/shared/setup/data.js` must stay importable under plain Node for it. It builds the ten dataset values with `datasetValues(raw, { slices: true })` from the fixtures and writes them with `writeDatasetCache`, the same two functions the dry run uses on the full saved data.
5. `scripts/dry-run.mjs --saved <dir> [--cache <dir>] [--bank early|mid|late|edge] [--account <file>] [--probe]` (D30, finding 8). **The dry run is offline.** Everything a full download would fetch (about 17 requests and 9 MB) is already in the saved data, and the rule on wiki access asks for saved data instead of new requests.
   - Seeding. It writes a dataset cache into `--cache` (default: a folder `gearscape-dry-run-cache` in the system temp folder, emptied first) with `datasetValues(loadSaved(saved))` and `writeDatasetCache`, `fetchedAt` = now. This runs the full saved data through the real normalisers and validators with their real limits; a value that a loader would have refused stops the run with the validator's message.
   - Datasets come from a real `createDatasets` over `createCache(<dir>)` and a `createHttp` whose fetch always throws "the dry run is offline". Every dataset is fresh, so nothing is asked for; if anything is, it fails and the report's line `requests attempted` is above 0, which fails the run.
   - The account is a synthetic bank (`--bank`, default `mid`, read from `test/fixtures/setup/banks.json`) or an account snapshot file in the app's own format (`--account`). The script refuses a path that contains `.runelite`, and it reads no other file of the user.
   - It runs `engines.bosses()`, `engines.setup()` for every boss, variant and mode, and `engines.selfCheck()`, with a `yieldImpl` that measures the time between yields. Then it stores the same account again with the same section values and a newer `at` on skills, quests and slayer (what a 20-second sync cycle of a logged-in player does) and asks for the list once more.
   - It prints counts only, through `dryRunReport`: per dataset the row or page count; pages aligned, stale and bucket-only; bosses in the catalogue; bosses with a setup; bosses left out by an error; variants; rows per readiness state; setups built; setups whose build threw; reasons per code; inventories annotated and not annotated; wiki names that stayed text (the count; `check-parsers.mjs` lists the names); the five powered-staff counts of §8.5 as the weapon order gives them on this data; invariant violations; requests attempted; milliseconds for the dataset-only build, the cold list, the warm list, the list after "new revision, same data", the slowest setup and the longest stretch between two yields.
   - It never prints an account name, an account id, an item name or a quantity from the account.
   - It exits non-zero when: `selfCheck` returns any line (an invariant violation, a boss left out, a setup that threw); the list's `errors` is above 0; the catalogue has fewer than 71 bosses or the list fewer than 71 rows; a powered-staff count differs from the amendment's by more than 3 or its direction is reversed; a request was attempted; or a budget is exceeded: longest stretch between yields 50 ms, cold list 2,000 ms, warm list 50 ms, the list after "new revision, same data" 50 ms (it must come from the cache, D31), slowest setup 100 ms.
5a. `--probe` (Q4) is a separate, optional step and is run **only after the user has said yes in the chat**. Without `--probe` the script contains no path that reaches the network. With it, after the offline run, it sends at most three requests to `oldschool.runescape.wiki`, one after another, through `createHttp` with Node's `fetch`, `maxConcurrent: 1` and the User-Agent `GearScape/2.0 (OSRS account helper; dev)`, for the two request forms §20.2 lists as never run:
   1. the revision check of §3.1 without content (`rvprop=ids|timestamp`) for the first 50 titles of the saved page list, one request. Expected: every title answered, each with a `revid`, no `continue` key;
   2. the `infobox_monster` request of §3.5 with `attribute` selected, one request. Expected: no `error` field, at least 3,000 rows, rows carry `attribute`;
   3. only if request 2 answers with an `error` field: nothing is sent to replace it. The form without `attribute` is the one already saved, and the loader's fallback is covered by a unit test. The third request is a reserve for one retry of request 1 or 2 after a network error, never a loop.
   It prints, per request, the form, the outcome and counts (titles, rows, bytes), and whether the open point of §20.2 is now verified. It writes nothing into any cache and nothing into the repository. The task report names every request made. If the user says no, or does not answer, no request is made and the report says that the two forms remain unverified; the loaders already handle both outcomes (task 8).
6. Verification run, in this order. Each line's result goes into the task report.

```
npm test                                                      → all files pass
node scripts/data/validate-curated.mjs --saved "<SAVED>"      → 0 problems
node scripts/data/build-boss-keys.mjs --saved "<SAVED>"       → 71 rows, 0 problems, 0 rows need a decision
node scripts/data/check-parsers.mjs --saved "<SAVED>"         → OK
npm run smoke                                                 → [fresh] SMOKE OK (images 0, outbound 0), [seeded] SMOKE OK (images above 0, outbound 0), SMOKE OK
npm run package                                               → exit code 0
node scripts/dry-run.mjs --saved "<SAVED>" --bank mid         → counts; requests attempted: 0; exit code 0
node scripts/dry-run.mjs --saved "<SAVED>" --bank late        → counts; requests attempted: 0; exit code 0
node scripts/dry-run.mjs --saved "<SAVED>" --bank edge        → counts; requests attempted: 0; exit code 0
node scripts/dry-run.mjs --saved "<SAVED>" --probe            → only after the user's yes to Q4; at most three requests, each named in the report
grep -rniE "you do not own|you don't own" src                 → no match
grep -rn "shared/data/index.js" src                           → src/main/index.js only
git status --short                                            → clean after the commit
```

Both smoke passes and the three dry runs make zero network requests. The probe line is the only line of this plan that can make one.

7. The report then goes through §19 "Stage 2a" line by line and names, for each line, the file or test that delivers it; and through §18.1, naming the test for each of the twelve pages. A line without one is a gap: fix it in this task when it is small, else report it.

**Tests to write first**
- `smoke: hold delays the verdict until the promise settles` and `… a rejected hold is a problem` and `… the timeout still ends a run whose hold never settles`.
- `smoke: SMOKE_TIMEOUT_MS is 30000`; `smokeSeedDir: reads the variable, null when unset or empty`.
- `smokeRequestRule` — `https://oldschool.runescape.wiki/images/Abyssal_whip.png` → `image`; `https://oldschool.runescape.wiki/api.php?action=query` → `outbound` (the wiki's API is not an image); `https://prices.runescape.wiki/api/v1/osrs/latest`, `https://tools.runescape.wiki/x.png`, `https://example.org/` and `ws://example.org/` → `outbound`; `http://localhost:3000/main_window`, `ws://localhost:3000/ws`, `http://127.0.0.1:9000/`, `file:///C:/app/index.html`, `data:image/png;base64,AAAA`, `devtools://devtools/x` → `local`; `not a url` → `outbound`; a host that merely contains the wiki's name (`https://oldschool.runescape.wiki.example.org/images/x.png`) → `outbound`.
- `smoke: a wiki image request is answered inside the app and any other outbound request is a problem` (R23) — `request()` with three image URLs and one local URL → no problem, `counts.images === 3`; one outbound URL → the problem "outbound request to example.org", which names the host and not the path, and `counts.outbound === 1`.
- `smoke: expectImages` — `'none'` with one image request → a problem; `'some'` with none → the problem "no item icon was asked for"; `'some'` with one and `'none'` with none → no problem.
- `smoke: SMOKE_PIXEL_PNG is a PNG of one pixel` — decoded from base64 it starts with the PNG signature and its header says 1 by 1.
- `smoke: the report prints the counts` — `SMOKE OK (images 12, outbound 0)`.
- `seed cache: builds the ten dataset values from the fixtures` — `datasetValues(fixtureRaw, { slices: true })` has the ten names; the gear-tables pages are `aligned: true`; `writeDatasetCache` writes one `{ fetchedAt, value }` file per dataset.
- `smoke profile: writes the ten datasets, one account and the settings` — into a temp folder; every cache file is `{ fetchedAt, value }`; the account is "Test Main" with a bank section; `settings.json` selects it.
- `smoke profile: the engines find a boss with a setup in it` — `createCache` and `createDatasets` over the written folder, with a fetch that fails, then `createEngines(...).bosses(id)` has a row with `hasSetup`, `errors === 0`, and `selfCheck(id)` returns `[]`.
- `dry run: the report has only labels and numbers` — every line matches `/^[A-Za-z][A-Za-z0-9 ._()-]*: -?\d+(\.\d+)?$/`.
- `dry run: refuses an account path inside .runelite` — `dryRunArgs`.
- `dry run: is offline unless --probe is given` (R23) — `dryRunArgs(['--saved', 'x'])` has `probe: false`; `--saved` is required; the module's offline fetch always throws; a scan of `scripts/dry-run.mjs` finds the word `fetch` used with the network only inside the function that `--probe` runs.
- `dry run: the report carries what makes the run fail` — stats with `errors 1`, with a setup that threw, with a request attempted, with a reversed staff pair and with the "new revision, same data" list at 300 ms each give a verdict of failure through the exported `dryRunVerdict(stats)`; clean stats pass.

**Further tests written in task 19.** `smoke`: a hold that settles before the renderer is ready; several holds and a value that is no promise; every outbound request counted and each host named once; nothing counted after the verdict; `expectImages` checked at a timeout and refusing an unknown kind. `seededRunProblems` (eight tests, one per line of rule 1a). `seed cache`: one cache file per dataset, read back by the app's cache; the loaders' limits apply unless the data are slices; a slice a loader cannot read; a dataset the data hold nothing of; monster attributes from the calculator rows and without them; no network. `testAccount` (two). `smoke script`: `passVerdict` and `smokeSummary` (three). `dry run`: an unknown figure is -1; reasons sorted and labels kept inside what a line may hold; every argument and every bad one; the 71 bosses; the staff tolerance; each budget; the synthetic account; `measures a seeded cache without a request` (the whole run over the fixtures in a temp folder); `counts a request the datasets try, and the verdict fails on it`. `dry run probe` (six, against a stand-in for fetch): two requests under the dev User-Agent, the same monster query as the loader, an error answer, a revision without an id, one retry and never a fourth request, no titles. `test/shell.test.js`: the stand-in stands in one function that is called for a smoke run only; the Chromium switch and the copy of the seed folder stand in the smoke block only.

**As built in task 19.**
- **The stand-in is mechanism (A)**, and it works in Electron 44: `session.defaultSession.protocol.handle('https', …)` sees every `https:` request of the page. The seeded pass counted 53 image requests, all answered with the pixel under the wiki's own address, so the unchanged Content Security Policy is what let them through. `webRequest.onBeforeRequest` is installed beside it with the filter `http://*/*`, `ws://*/*`, `wss://*/*` and cancels what the rule calls outbound; `https:` never reaches it, so every request is classified once. (B) was not needed and is not in the code. Both stand in `answerRequestsInside()` of `src/main/index.js`, which is called under `if (smokeCheck)` and nowhere else (pinned by `test/shell.test.js`).
- The outbound path was proven outside the repository as well, with a scratch Electron script that installs the same two hooks, loads a page asking for a wiki image, the wiki's API, an `https:` and an `http:` picture, a `fetch`, a `ws:` and a `wss:` socket on a host that does not exist, and runs behind a proxy address nothing listens on: the wiki image loaded as 1 by 1, the six others failed in the page, and the check counted images 1, outbound 6.
- **The smoke run no longer depends on what covers the window.** Tasks 1 to 18 reported `SMOKE FAIL: renderer did not send gs:ready within 15000 ms` in the development environment: the window opened behind another one, Chromium stopped painting it, and the renderer's wait for its logo never ended. In a smoke run the main process now adds the Chromium switch `disable-backgrounding-occluded-windows` before the app is ready. `npm run smoke` gives `SMOKE OK` here without any extra argument. A control run with that one line taken out gave `SMOKE FAIL: renderer did not send gs:ready within 30000 ms` on the same machine a minute later, so it is the switch and not the longer timeout that settles it.
- `seededRunProblems()` (in the Produces block above) holds rule 1a; `src/main/index.js` holds the verdict on it and adds each line as a problem. A seed folder that cannot be copied is the problem "the seeded profile could not be copied: <code>". A fresh run expects no image, a seeded one some (`expectImages`), set where the seed folder is read.
- `scripts/smoke.mjs` gives the fresh pass `GEARSCAPE_SMOKE_SEED=''`, builds the seeded profile in a temp folder of its own (`gearscape-smoke-seed-…`) and removes it afterwards. A profile that cannot be built is the verdict of the seeded pass ("SMOKE FAIL: the seeded profile could not be built: …"); the fresh pass has run by then.
- The dry run keeps its account in memory (a stand-in store with `get` and `setManual`), so an account given with `--account` is never copied anywhere. Lines of the self check are printed (as `violation: …`) only for a synthetic bank, because a line can name an item.

**Results of the verification run (rule 6), 2026-10-13, SAVED = `E:\Koding\gearscape-saved-2a`.**

| Line | Result |
| --- | --- |
| `npm test` | 84 files, 3,537 tests, all pass (82 files and 3,447 tests before this task) |
| `validate-curated.mjs` | 0 problems |
| `build-boss-keys.mjs` | 71 rows, 0 problems, 0 rows need a decision (23 RuneLite keys not read from the plugin source, as task 14 reported) |
| `check-parsers.mjs` | OK: 13 of 13 figures inside their bound (155 of 155 pages aligned, 14,951 cells, 235 / 481 / 2,996 multi-part / -tier / -alternative, 342 inventories as 211, 8, 28, 13 and 82 unpaired, 0 slots fell back, 43 of 19,435 mentions stay text under 28 names) |
| `npm run smoke` | `[fresh] SMOKE OK (images 0, outbound 0)`, `[seeded] SMOKE OK (images 53, outbound 0)`, `SMOKE OK` |
| `npm run package` | exit code 0 |
| `dry-run.mjs --bank mid` | OK, exit code 0; requests attempted 0 |
| `dry-run.mjs --bank late` | OK, exit code 0; requests attempted 0 |
| `dry-run.mjs --bank edge` | OK, exit code 0; requests attempted 0 (`--bank early` as well) |
| `dry-run.mjs --probe` | **not run** in task 19: Q4 had no answer from the user. Run once on 2026-10-13 after the user's yes (section 11.1): 2 requests, both request forms of §20.2 verified |
| `grep "you do not own"` | no match |
| `grep "shared/data/index.js" src` | `src/main/index.js` only |

Dry-run counts, the same for every bank unless a bank is named: datasets mapping 4,663, prices 4,540, equipment 5,436, aliases 846, gear-tables 155 pages, item-index 15,663, monsters 3,275, boss-pages 2, money-making 642, combat-achievements 655; pages aligned 155, stale 0, bucket-only 0; bosses in the catalogue 71, with a setup 67, left out by an error 0; catalogue references without a target 1 (Sarachnis's "Slash weapon"); variants 319; setups built 638, thrown 0; inventories annotated 488, not annotated 0; wiki names of the boss activities that stayed text 19; powered staff 25 to 3, 42 to 0, 35 to 0, 24 to 1, 15 to 0 (the app's reading, D21); invariant violations 0. Rows ready / caution / unknown / locked: early 2 / 41 / 10 / 18, mid 16 / 29 / 14 / 12, late 43 / 5 / 11 / 12, edge 5 / 39 / 15 / 12. Times on the development machine over two rounds of runs (ms): dataset-only build 382 to 400, cold list 50 to 79, warm list under 0.1, list after "new revision, same data" 0.2 to 0.4, slowest setup 1.6 to 3.1, longest stretch between two yields 35.4 to 37.1 (budget 50).

**Open points found in task 19.**
- (Closed on 2026-10-13, see section 11.1: the probe was run and both forms are verified.) Q4 is unanswered, so the revision check without content and `infobox_monster` with `attribute` were still never sent to the wiki. The loaders handle both outcomes (task 8). `node scripts/dry-run.mjs --saved "<SAVED>" --probe` is the one command that tries them, after the user's yes.
- The longest stretch without a yield is 36 to 37 ms on the development machine against a budget of 50 (one boss on a cold process and the weapon order, as task 16 found). A slower machine can exceed it; the dry run then fails on that line, and the fix is in `conditions.js` or `fill.js`, not in the engines.
- The dry run builds the catalogue a second time with the shared modules, to count the bosses, the catalogue's `problems` lines and `Activity.unresolved` (D32); the engines expose none of the three. Its wiring repeats that of `buildShared` in `src/main/engines.js` and must follow it when that changes.
- A smoke run starts Chromium with `disable-backgrounding-occluded-windows`, a normal run does not. What a covered window does to the app outside a smoke run (it is not painted until it is uncovered) is Chromium's normal behaviour and is left alone.
- The seeded profile gives its account no hiscores section, so the sync cycle of the seeded pass tries the hiscores once and is refused by the switched-off network of a smoke run; the sync status then carries that error. It is no console error and no outbound request (the services' `fetch` is a stand-in that throws before anything is sent).
- `scripts/smoke.mjs` and `scripts/dry-run.mjs` import `test/shared/setup/data.js` (through `scripts/smoke-profile.mjs`), as rule 4 intends for the profile; the dry run takes its synthetic bank from there too.

**Acceptance.** Every line of rule 6 gives the result written next to it, the probe line only with the user's yes. The report holds the dry-run counts, the two smoke verdict lines with their counts, which of the two stand-in mechanisms is in use, the answer to Q4 and the requests it led to (or "none"), the §19 walk and the §18.1 walk.

**Commit.** `test: verify stage 2a with a seeded smoke run and a dry run`

---

## 8. Deferred

What stage 2a deliberately leaves out, so a review does not report it as missing.

**To stage 3a (Slayer)**
- `slayer-required-items.json`, `slayer-task-aliases.json` and their validation script (§11.2, §11.5).
- Step 3 of §8.3: required and protective items, and the reasons `REQUIRED`, `MISSING_REQUIRED`, `SKIP_TWO_HANDED`, `INV_REQUIRED`, `INV_AUTOFINISH` (D6). The readiness caution `MISSING_REQUIRED` of §13.3 follows with them.
- The generic checklist (§10.5) and `INV_GENERIC` (D7). A boss variant without a wiki inventory shows no inventory.
- Slayer task pages (§3.2), task normalisation, tiers, the generic setup from `Slayer training`, `VARIANT_GENERIC`, `TASK_ATTRIBUTE`, `SLAYER_UNKNOWN_TASK`.
- Master and location: `WILDERNESS_TASK`, the "preferred within 0.10" rule of §11.6, `call.wilderness` (it is always `false` in 2a).
- The Slayer view, the Dashboard, the task-change banner, the `slayer-task-changed` event, the `slayerAutoOpen` setting's UI (the setting itself is stored from task 1), `account.manual.slayerVariant`'s use.
- Matching a task name to a boss's Slayer category through the alias table. In 2a `bossOnTask` matches the boss's name, its boss-task name and its own categories.

**To stage 3b (Skilling, progress, upgrades)**
- `wear-requirements.json` and `SKIP_CANT_WEAR` (§14.5). Until then every bank setup carries `WEAR_NOT_CHECKED`.
- Upgrades (§14), `UPGRADE_IMPROVES`, the Upgrades view.
- Skilling (§12): curated-source pages, training guides, `skilling-sets.json`, `skilling-activities.json`, the `KIT_*` and `GUIDE_*` reasons, the Skilling view, guide method headings and `levelRange`.
- The quest, diary and optimal-quest-guide datasets; `milestones.json`; the progress engine; the "What do I need" panels (§15); the Quests & Diaries view.
- `ca` and `qp` requirements, which evaluate to `unknown` in 2a (D16); ticking a `manual` requirement off in the UI.
- Activities of kind `skilling` and `quest`. The catalogue of 2a holds bosses only, although Tempoross, Wintertodt, Zalcano and Hespori are in it as hiscores bosses.

**To stage 2b (DPS, conditional)**
- `FILL_DPS`, DPS tie-breaks between equal wiki alternatives, `weapon-styles.json`, any DPS, percentage or kill-time figure.

**To stage 4 (Hardening)**
- A separate `monsters.json` dataset; in 2a it is read only inside the fallback of D15.
- An `engines-ready` event (D17).
- The quantity "(x2)" of an item requirement on the `Boss` page, which 2a does not check.
- Bane-weapon sentences (§20.2): none ships until a row is validated against its item page.
- Charge counts, dart types in a blowpipe and which ammunition a bow can fire (§6.3, §8.6): the app makes no statement; `AMMO_TIER_UNVERIFIED` says so.
- Writing unresolved wiki names and unknown task names to a log file in the user's profile (§6.5 asks for a log; D32). In 2a every activity keeps its names in `Activity.unresolved`, `check-parsers.mjs` lists them with their mention count and first page (task 7, and again in task 19), and the dry run counts them.
- A second `BANK_AGE` sentence, a "not found" wording for item requirements, and sentences for the cases of the two decision tables, if the user asks for them (Q1 to Q3).

---

## 9. Coverage of the amendment

Where each line of §19 "Stage 2a" and each part of §18 lands.

| §19 line | Tasks |
| --- | --- |
| Datasets: gear-table wikitext, item index, `infobox_monster`, `recommended_equipment`, `Boss`, `Guide:Bossing Ladder`, `money_making_guide`, `combat_achievement` | 8 (loaders), 13 (parser validation of the two pages) |
| `boss-keys.json` with `slayerTaskName` | 14 |
| `wiki-groups.json`, `item-conditions.json`, `variant-rules.json`, `powered-staff-order.json`, `consumable-classes.json` (and `item-sets.json` of base §8) | 5 |
| The requirement model and evaluator of base §9.1 | 2 |
| Parsers (§5) | 6, 7 |
| Item resolution (§6) | 4, 5 |
| Conditions (§7) | 9 |
| Selection in both modes (§8) | 10, 11, 12 |
| Reason catalogue (§9) | 2 |
| Inventory (§10) | 12 |
| `onTask` for bosses (§11.4) | 15, 16 |
| Boss list with readiness, Combat Achievements per boss, the guide rate (§13) | 13, 14, 15 |
| Views: Bosses, the mode switch, Settings entry | 17, 18 |
| Tests: golden pages, the three banks, invariants | 3, 7, 9, 11, 12, 19 |
| Stage 1 changes (§17) | 1 (account, settings, owned pool, storage), 8 (datasets) |

| §18 part | Where |
| --- | --- |
| §18.1 Fortis Colosseum | tasks 6 (separator precedence), 9 (`multiStyle`), 11 (switches) |
| §18.1 Dagannoth Kings | tasks 6 ("+" without a space), 7 (tab against style; unpaired inventories) |
| §18.1 Inferno | tasks 9 (`slotOk`), 11 (never picked as ammunition) |
| §18.1 Chambers of Xeric | tasks 6 (key 29), 7 (labels from style, footnotes, unpaired inventories) |
| §18.1 Doom of Mokhaiotl | tasks 7 (`2h` lists), 9 and 11 (wrong slot and non-items) |
| §18.1 Zulrah | tasks 6 and 7 (loadouts), 9 (`special`), 11 (default "Ranged", Slayer helmet), 12 (loadout inventories) |
| §18.1 Vorkath | tasks 7 (pairing through the style), 10 and 11 (label hint, Void set, equal alternatives), 12 (placeholders) |
| §18.1 Slayer task/Trolls | task 7 |
| §18.1 One-defence pure | tasks 7 (comment), 11 (parallel lists) |
| §18.1 Free-to-play Melee training | tasks 7 (style with a link), 9 (group by slot), 11 |
| §18.1 K'ril Tsutsaroth | tasks 6 (line break), 7 (sixth row), 11 (default "Melee", fill weapon) |
| §18.1 Yama | tasks 7 (two tables in one tab; 13 inventories), 12 |
| §18.2 the three banks, no bank, no Slayer section | tasks 3 (fixtures), 11, 12; the fourth bank `edge` and the synthetic table of D35 in tasks 3, 9 and 11 |
| §18.3 invariants 1 to 9, 11 | task 11; invariants 7, 8 and 9 also on the synthetic table, where the golden pages list nothing they could fail on |
| §18.3 invariant 10 and the Recommended checks | task 12 |
| §18.3 parser check on 155 pages | task 7 (`check-parsers.mjs`), run again in 19 |
| §18.4 upgrade sanity test | stage 3b |
| §21 pinned melee and ranged orderings | task 10 |

---

## 10. Review notes

An independent review raised 26 findings against the first version of this plan. Each was checked against the amendment, the stage 1 code and the saved data. None was rejected as a whole. One part of one finding was rejected, one fix was narrowed, and two findings carry a part only the user can decide; the three lines under "Not applied as proposed" say why. Counts quoted here were measured on the saved data on 2026-10-13.

**Not applied as proposed**

- **Finding 21, second fix ("treat an id without any equipment row as not wearable") — rejected in that form.** 248 ids on equipment pages have neither a row nor an alias, and among them are the ids a bank really holds for Graceful pieces, the Max cape and Boots of lightness (`equipment.json` has only their worn ids: Graceful hood 11851, not 11850). Making those not wearable would hide items the account has. The plan does what the finding is after in another way (D26): such an id takes its class from its item-index version, so the "(l) (broken)" and "(l) (mangled)" Void ids are broken, and it takes its slot and condition rows from its page, so the set rule reaches it. The first fix of the finding (an unmarked copy first in `find`) is applied as proposed.
- **Finding 11 (copy the saved-data root) — applied, but not the whole root.** Task 0 copies only the files section 2 lists. The scratchpad root also holds folders of other sessions' work that this plan does not use and that were not checked for account data, and rule 2 forbids copying such data.
- **Findings 5 and 9, the parts that need the user — not decided here.** Whether a not-found access item may lock a boss at all, whether item requirements need "not found in your synced bank" wording, and whether the catalogue gets a second `BANK_AGE` sentence are changes to the amendment's catalogue, which this plan may not make on its own. They are questions Q1 and Q2 of section 3.1, each with a default that states nothing false (D24, D25).

**Applied**

| # | Finding | Checked how | Where it landed |
| --- | --- | --- | --- |
| 1 | The weapon order over first parts misses the amendment's counts | Recounted: first parts give 24-2, 37-0, 30-0, 23-1, 14-0; all parts give the amendment's 25-3, 42-0, 32-0, 24-1, 15-0 exactly (when the pictures of a cell are counted; the app's parser reads three plain links more and gives 35-0 for the third, see task 10) | D21; task 10 behaviour 5 and its test, pinned exactly in both readings |
| 2 | `variantReason` throws or lies with an unknown bank, for examples and for a variant asked for by id | Contract 5.3 against 5.10: `reason()` rejects `null` parameters | D22; 5.10; task 11 "Setup level"; tasks 12, 16, 17 tests |
| 3 | An unknown bank marks 28 inventory cells "not found" | Task 12 behaviour 8 against §1 principle 3 | D23; 5.10 `InventoryResult`; task 12 rule 1a; R6; task 17 rule 5a |
| 4 | A partial item index makes every supply look missing | §3.3 "Failure"; the mapping has only dosed names | D23; task 4 behaviour 5; task 12 rule 1a and 9; task 15 rule 12; task 16 rule 10; R7 |
| 5 | An item requirement is `unmet` from the bank alone | `owned.js`: `complete` needs bank, inventory and worn items | D24; 5.4; task 2 rule 6; task 15 rule 9a; R21; Q2 |
| 6 | View state leaks between accounts; the panel gets the on-task map | `renderer/index.js`: `viewStates` lives per view for the session | 5.14; task 18 rules 3, 6 and 7; R1, R20 |
| 7 | The seeded smoke pass asks the wiki for icons | `main/index.js` switches off only the services' fetch; the fix was not run here either, so task 19 names a second mechanism and makes the run prove whichever is used | D14; task 19 rule 1; R23 |
| 8 | The dry run downloads about 17 requests and 9 MB again | Plan task 19 against the rule on wiki access | D30; constraint 3; task 19 rules 5 and 5a; Q4 |
| 9 | `BANK_AGE` calls a Quest Helper bank "3 h old" | `freshnessChip.js` and `FILE_DATED_SOURCES` say why stage 1 words it "changed" | D25; 5.3; task 2 rule 4a; task 11 notes; task 17; R22; Q1 |
| 10 | The Fortis Colosseum counts do not match the test | Recounted: 16, 17, 5, 4, 11, 13 multi-part cells outside `special` (17, 18, 6, 5, 12, 14 with it); mixed cells 21 outside `special`, 23 with it | Task 6 tests, with three real cells pinned in full; task 9 `multiStyle` test |
| 11 | All fixtures and checks depend on one session scratchpad under `Temp` | Section 2; the folder is a session scratchpad | Task 0; section 2; constraint 26 (only the listed files are copied, see above) |
| 12 | A boss whose row throws vanishes with every gate green | Plan tasks 16, 18 and 19 | 5.13; task 16 rules 4 and 9; task 18 rule 4; task 19 rules 1a and 5; R17 |
| 13 | "Not found" is said before a failed condition | §8.3 step 4.3 lists the condition first | Task 11 "Judging one alternative" and the test `select: a failed condition is said before "not found"`; the `SKIP_BROKEN` test moved from a Dharok's piece to Karil's leathertop, because a set condition now answers before the bank is looked at |
| 14 | A hidden sixth parameter drops footnotes | Recounted: 32 slots, 26 tables, 22 pages, three golden pages; with the row count applied all 4,384 slots agree | Task 7 behaviour 3 and three tests; `check-parsers.mjs` gains the line "slots that fell back" |
| 15 | The variant strip keeps plain wiki order | §16.2 | D36; `stripOrder`; task 17 rule 2.2 |
| 16 | The `ctx` argument differs from function to function | Contract 5.9 to 5.12 | D4; `SetupContext` and `SetupCall` in 5.10; every signature of 5.9 to 5.12; `special` added to `annotateInventory` |
| 17 | No lookup by equipment name; `loadFirstValid` would be a circular import | Contract 5.5 against 5.9; `wiki/index.js` | `equipmentIdsOfName`, `aliasesOf`, `resolveStaffOrder`; `loadFirstValid` in `api.js` (task 8 rule 1b) |
| 18 | Reasons without a defined parameter source | §9 against tasks 11 and 12 | The two decision tables; D34; Q3 |
| 19 | `page`, the pick fields, `checkSetup`'s variant and the list shape are undefined | Contract 5.10 and 5.13 against §4 and §16.7 | `VariantSummary.page`; the pick fields in 5.10; `checkSetup(result, ctx, call)`; D29 |
| 20 | A fill can be an item that is on the wiki's list | Task 11 steps 5 and 8 against the `FILL_STAT` sentence | D27; task 11 steps 2, 5, 7 and 8; `checkSetup` rule 9a |
| 21 | `find` skips a group with one marked member; ids without a row count as usable | The saved item index and `equipment.json` | 5.5 `find` order; D26 (see above for the part not taken) |
| 22 | Four small rule gaps | §10.2, §13, §16.6, §7.3 | (a) task 12 rule 3.3 and 7; (b) `readinessVariantId`, task 15 rule 12; (c) the note order written once in task 11; (d) `taskCtx.category`, task 9 rule 4 |
| 23 | The account cache is rebuilt every 20 seconds | `applyPartial` and the exporter adapter: a newer snapshot time is a change | D31; `accountDataKey`; task 16 rules 3 and 3a; the dry-run budget "new revision, same data" |
| 24 | The fixture folder passes 2.5 MB; a 5% bound on a count of 8 means equality | Estimated on the saved data: about 2.2 MB after task 3, about 0.3 MB more with all item sets | D18; `validateItemSets` with `complete`; task 5 rule 8; the 3 MB pin; the bound of plus or minus 3 in `check-parsers.mjs` |
| 25 | Vacuous invariants; the hint on "Akkha's shadow"; `checkReason` and stray braces | No golden page lists a Black mask, a Dharok's or a Shayzien (5) piece; the hint fires on 21 of 435 tables; three saved cells carry a brace | (a) D35, the bank `edge` and the synthetic table; (b) D28, the pinned list of 20 tables, `tabLabel` in `weapon-lists.json`; (c) `checkReason` looks at placeholders, and task 6 drops a leftover that is only punctuation |
| 26 | Storage has no chip; the unresolved-name listing came too early; the log is deferred silently; loaders run two at a time | `engines.js` `containerSources`; task order; §6.5; `http.js` | (a) task 1 rule 8; (b) task 7 `check-parsers.mjs`; (c) D32 and section 8; (d) D33, task 8 rule 1a |

---

## 11. Fixes after the review of the built stage

A review of the finished stage, run over the whole saved data with the three banks, raised ten findings (one blocker, nine major). Each was reproduced on the saved data before it was changed, and each fix has a test that failed before it. Where a fix changes a rule of a task in section 7, the rule here is the one in force; section 5 is updated to match. Counts are measured on the saved data with the fixture banks.

| # | Finding | What is in force now | Where |
| --- | --- | --- | --- |
| F1 | A table of one slot is covered in full as soon as its one weapon is found, so on every raid page the setup opened on a single-room weapon table and the boss list judged gear by it ("1 of 1 slots filled from the wiki's list"). | A gear table that lists fewer than 6 worn slots, or no body, or no legs, is a part of a setup (`isPartialTable`; of the boss pages' gear tables 57 list one or two slots and every other one six or more). `VariantSummary.partial` says so. `orderVariants` puts such tables after every other table, so neither the default variant nor `readinessVariantId` is one while the activity has a whole setup; in the boss list a stored choice that is such a table decides as little as an example does. The strip shows them after the failed-requirement group with the badge "part of a setup" (D36). This replaces rule 12 of task 10 and the first sentence of rule 12 of task 15. | `coverage.js`, `buildSetup.js`, `readiness.js`, `setupPanel.js`; 5.9, 5.10, 5.12, 5.14 |
| F2 | Row 1 of a weapon list that names weapons of two classes (a switch behind "+", or "/ Venator bow (for souls)") made the table "mixed"; every class then competed for the weapon fill, the best ranged weapon won whatever the tab was called, and the other fills followed it (The Whisperer "Magic": Toxic blowpipe; Zulrah "Melee": Toxic blowpipe). | `combatClass` is the class of the first part of the row-1 weapon cells, and of their other parts only where no first part names a weapon. Over the 67 bosses with a setup that settles 14 of the 20 tables that were mixed or without a class (Zulrah "Melee" is melee, the Dagannoth Kings tribrid table melee, the Inferno tables ranged). Where the class stays mixed or null, `labelClass()` reads it from the tab label and the style: only weapons of that class compete for the fill while one is found (§8.3 step 5), and the open slots are filled for it. It is no label hint: it passes no listed weapon over and gives no `LABEL_MISMATCH`. This refines rule 5 of task 9 and step 5 of task 11. | `activity.js`, `weapons.js`, `select.js`; 5.9 |
| F3 | A found weapon that the wiki writes in a later part of a weapon cell could be neither picked (the walk read first parts only) nor filled (every part counts as listed), so a weaker, unlisted weapon was worn with "Not on the wiki's list", and the boss list said "None of the wiki's weapons for Budget was found" with the listed blowpipe in the bank (Sol Heredit "Budget", Nex "Ranged"). | Where no weapon of a first part is accepted, the later parts of the weapon cells are walked in row, tier, list and written order before any fill, and a weapon found there is the wiki's pick (`WIKI_TOP` or `WIKI_RANK`); the other parts of its cell are its switches. `GEAR_GAP` needs that the lists name a weapon and that none was found in any part; a table without any weapon list gets no gear line about the weapon. A weapon passed over in several rows is listed once. With the mid bank the weapon of 9 boss variants changes from a fill to a listed one. Where the weapon in hand comes from a later part, the slots the lists leave open are filled for that weapon's class and not for the table's (F2): a blowpipe behind "Scythe of Vitur +" is worn with ranged fills. This replaces the third bullet of task 15's report ("a switch does not count") and step 4.2 of task 11 for the case named. | `select.js`, `readiness.js`; 5.10, 5.12 |
| F4 | The weapon in hand was also listed under "Carry", and got an inventory line "Gear switch from the wiki setup", whenever the special-attack list named it and the bank held one copy (Zulrah "Ranged": weapon Toxic blowpipe and Carry: Toxic blowpipe; 18 variants with the mid bank, 17 with the late one). It could also stand in for a missing switch of the wiki's inventory while being worn. | `Selection.special` holds a special-attack weapon only when a copy of it is held beyond what is worn (step 10 of §8.3: one item in one place); a second copy, or another version of the item, is still carried. The panel's "Carry" block and the inventory lines follow from that list. `checkSetup` rule 4 counts the carried weapons with the worn slots. | `select.js`, `buildSetup.js`; 5.10 |
| F5 | Recommended mode printed "untradeable" for an item whose named id is the charged version, although the uncharged version of the same page is traded and has a price: Tumeken's shadow, Scythe of Vitur, Bow of Faerdhinen, Toxic blowpipe and 25 more names, in 657 places with the mid bank. | The price of an item that was not found is that of the id its name names and, where that id has none, the lowest price among the tradeable versions of its item page. `tradeable` is false only when no version of the page can be traded. Recolours and ornamented copies that the alias file sends to the page are not asked: on the saved data every one of the 29 names is settled by a version of its own page. The Abyssal tentacle, the Salve amulet(ei) and the like stay untradeable. | `recommended.js`; 5.10 |
| F6 | The three skilling bosses of the hiscores got combat fills: Wintertodt with the early bank wore a Rune scimitar ("Estimated as the strongest melee weapon found") with rune armour, and its row carried "None of the wiki's weapons for Solo was found". The wiki lists axes and warm clothing there. | `boss-keys.json` has the column `skilling`, true for Tempoross, Wintertodt and Zalcano (the rows of the section "Skilling bosses" of the page Boss; a test holds the column against that section). The activity of such a row carries `skilling: true`. Selection estimates nothing for it: a slot whose wiki list holds no found item is `KEEP_EMPTY` with `noneFound`, for the weapon, the ammunition and every other slot; a listed item that is found is worn as on any table. The boss list does not judge its gear: `gear` is null, and there is no `GEAR_OK`, `GEAR_GAP` or `SUPPLY_MISSING`. Until stage 3b the Recommended view is what carries these bosses. NOT built: the general rule "skip the weapon fill when the row-1 weapons are tools (category Axe, Pickaxe, Harpoon)". `equipment.json` has no category for harpoons (they are `Stab Sword`), and `Axe` also holds the Zombie axe and the Soulreaper axe, which are row-1 weapons of combat tables (Hespori "Entry level"); the rule would empty the weapon slot there. | `boss-keys.json`, `validate.js`, `activity.js`, `catalogue.js`, `select.js`, `readiness.js`; 5.6, 5.9, 5.12 |
| F7 | "Highest {metric} found in your synced bank" was said of the fill candidates only, and was false whenever an item that may not fill the slot has more: "Helm of Neitiznot … Highest defence found in your synced bank (127)" while the bank holds Dharok's helm (187) and the Slayer helmet (i) (129). The figure called "defence" is a sum the game shows nowhere. | The bonus a fill is worn for is chosen against everything found for the slot that is not broken (for ammunition: of the kind the weapon takes), so the stated value is the highest found. Where the best candidate leads in nothing, the candidate that leads in a bonus is worn; where none does, the slot stays empty. The sum of the five defence bonuses is named "total defence bonus". `checkSetup` rule 9c holds every fill against the bank, so the self check of the app and the dry run would report a false "highest". Measured after the fix: 0 of 1,265 fills with the mid bank state a value another found item tops (64 before, 63 of them the helm); no fill became an empty slot. Whether the catalogue should instead get a wording limited to what may be used is question Q5. This replaces the last sentence of contract 5.9 `fillSlot` and rule 9 of task 10. | `fill.js`, `select.js`, `buildSetup.js`; 5.9, 5.10, Q5 |
| F8 | Finding: the Venator bow is filed as a bow that fires arrows; add it to the bows that make their own, so that The Whisperer's row "Rada's blessing 4, if using Venator bow" is worn with it. | NOT applied as proposed: the finding misreads the wiki. The saved pages write arrows for the Venator bow wherever they name it: "Dragon arrow (if using a venator bow)" (Fortis Colosseum, ammo row 1), "Venator bow with dragon, amethyst, or rune arrows" (Nightmare Zone), Amethyst arrows in row 1 of "Ranged (Venator bow)" (Jellies), and The Whisperer's own cell, which reads "Rada's blessing 4 / Any arrow (if using Venator bow)": the bracket belongs to the arrows. The 14 other blessing alternatives of the saved tables that carry a weapon remark name a blowpipe, a Bow of Faerdhinen, a Crystal bow, Craw's bow or the Webweaver bow, which is the list as built. What was wrong is the cell parser: it gave the bracket to the item before the words "/ Any arrow", the blessing got the condition "with a Venator bow", and with any staff in hand it was passed over with "the wiki lists it with the note “if using Venator bow”, which does not apply to this setup". Fixed there: a bracket behind running text that begins another alternative stays with that text. One cell of the 155 saved pages changes (this one). With a staff the blessing is the wiki's first choice again; with the Venator bow the best arrows found fill the slot, with the warning that the tier was not checked. | `gearCell.js`; 5.7, 5.9 |
| F9 | After a failed download a dataset was tried again one minute later whenever a view asked, and views ask on every account event (the sync polls every 20 s). A loader of the wiki's API makes up to 9 requests and downloads 3 to 7 MB before it can fail its own checks, and such a failure repeats: with RuneLite running the app would have downloaded the bucket and the pages about once a minute for as long as it stood open. | The registry backs off per dataset: one minute after the first failure, doubled with each failure in a row, at most 4 hours and at most the dataset's ttl (the prices are still tried every 5 minutes); after a `WikiError` of kind `invalid` or `refused` at least one hour. A view that asks every 20 seconds starts 4 downloads in the first ten minutes (at 0, 1, 3 and 7 minutes) and 13 in a day, where it started 10 and 1,440; after a refused answer, one in the first hour. "Refresh data" tries at once, whatever the pause. `fetchPages` follows a `continue` key instead of failing: the cut-off answer is asked on, one request at a time, at most one more per title of the batch. No request was made to try this against the wiki. | `wiki/index.js`, `wiki/api.js`; 5.11 |
| F10 | Recommended mode printed the answer of a condition about the place or the monsters that was "met" only because the wiki lists the item: "Accursed sceptre … in the Wilderness: yes" on Zulrah's special-attack list, and 62 more such lines, about half at bosses outside the Wilderness. | In the Recommended lists a `location` condition has an answer only for a call that is known to be in the Wilderness, and a `targetAttribute` condition only where the monster rows of the activity decide it; otherwise the line is shown with its text and no answer. Bank mode is unchanged: there the wiki's listing is why the item may be picked. All 63 lines "in the Wilderness: yes" of the mid bank are now "in the Wilderness"; the six "against undead monsters: yes" stay, decided by the monster data. | `recommended.js`; 5.10 |

**Still open after these fixes** (none was a review finding; each needs the word of the plan owner or the user, as the task reports say):

(This list is as it stood before the user's rulings of 2026-10-13. Section 11.1 below says what was answered and fixed since, and what is open now.)

- Questions Q1 to Q5 of section 3.1. Q5 is new: the wording of the fill sentence (F7).
- A special-attack weapon that is only on the `special` list can still be the weapon fill and is then called "Not on the wiki's list for this setup" (5 boss variants with the fixture banks: the Toxic blowpipe on four tables with the mid bank, the Bandos godsword on one with the late bank). Since F4 it is no longer listed under "Carry" as well.
- The corrupted Bow of Faerdhinen and Blade of Saeldor are items of their own that the names the gear tables link do not reach (tasks 5, 9 and 11). Two rows in `wiki-groups.json` would make them found, and would also turn the two names into groups: a group has no price in the Recommended lists (F5 gives the bow one today) and is no weapon of the wiki's weapon order. A way that keeps them items is a list of item pages that are one item, read by `resolveName`, with the (c) names added to the crystal set's `withWeapon`; it needs the fixtures cut again.
- The word "using" as a separator (task 6), a heading inside a tab (task 7), a Dharok's piece under a group name and the Bow of Faerdhinen without crystal armour (task 11), the Alchemical Hydra's combat level (task 13), the ladder rows of the Tombs of Amascut and the boss-task names of Artio, Calvar'ion and Spindel (task 14), the on-task switch that does not reach the list (tasks 15, 16, 18), the food and prayer lines for a variant without a wiki inventory (task 12), a boss without a setup that cannot be opened (task 18).
- The probe of task 19 (Q4) was not run: no request was made in this work either. `fetchPages` following a `continue` key (F9) is tested against made-up answers only.

### 11.1 Polish after the user's rulings (2026-10-13)

The user answered Q1, Q2, Q3 and Q5 of section 3.1 and named six defects (R1 to R6), a table of equivalent items and the minor findings of the review that were still open. Each item below was reproduced on the saved data first and has a test that failed before the change. Where an item changes a rule of section 7 or of the table above, what stands here is in force; section 5 and the amendment say the same. Counts are from the saved data (`E:\Koding\gearscape-saved-2a`) with the fixture banks.

| Item | What is in force now | Commit |
| --- | --- | --- |
| Fixtures | The items the account check and the new rows name are cut into the fixtures: `item-rows.json` holds 1867 raw rows (1820 rows, 1819 ids), `equipment.json` 1320 rows; the fixture folder is 2.46 MB, above the size D18 named. | `9b6b6e2` |
| R3 | Every catalogue sentence with a count is worded for one as well as for several (`STAT_OK`, `VARIANT_DEFAULT`, `GEAR_OK`, `KIT_OUTFIT`, `GUIDE_COVERAGE`, `UPGRADE_IMPROVES`, the `index` sentence of `FILL_STAT`, "1 quest point"). | `f47f9e9` |
| Q1 | `BANK_AGE` has the sentence "Bank data: {source}, last changed {age} ago." for file-dated sources and is emitted for every source. D25 is superseded; the panel shows no chip. | `a2bfb2f` |
| Q2 | `REQ_NOT_FOUND`: "{text}: not found in your synced bank." for an item or GP requirement that was looked for and not found. Unmet only when bank, inventory and worn items are all known, as before. | `fa5520a` |
| Q3 | `SKIP_RULE`: "{item}: {rule}", provenance RULE, with the rule text of the row of `item-conditions.json` (eight rows, each with a `rule`; the validator asks for it). A piece of a complete set that the lists cannot hold in full stays silent. | `11a84f8` |
| Q5 | The best candidate by the ordered metrics is always worn. Sentence: "Not on the wiki's list for this setup. Highest {metric} among the items found in your synced bank that this setup can use ({value})." `checkSetup` rule 9c checks the claim among the candidates (`fillCandidates`). | `696a443` |
| R1 | A special-purpose table is never the default, and never the table the boss list judges gear by, while a whole table that is not special exists. `orderVariants` sorts it behind them; the coverage penalty is gone. | `393cb8c` |
| R2 | The weapon slot is filled only with a usable weapon (`isUsableWeapon`: attack speed of 2 or more and a positive attack or strength bonus of its own class; 951 of 1568 weapon rows). A table without a weapon list takes its class from its other lists (three votes and more than half), and its fill sentence says "The wiki lists no weapon for this setup." | `1fea19a` |
| Finding 11 | The `wikiOrder` sentence counts lists as lists ("in {lists} of its other weapon lists"), and a weapon fill is called the strongest only when its index is the highest. | `93498f6` |
| R6 | `SPECIAL_MAIN` for a weapon of the special-attack list that is worn as the main weapon: "On the wiki's special-attack list for this setup. Worn as the main weapon because none of the listed main weapons was found in your synced bank." | `9de5ffc` |
| Equivalent items | `item-equivalents.json` (26 rows, amendment §6.6), read during name resolution: the entries stay items, with their price and their place in the weapon order (`ItemRef.alsoIds`). The crystal set's weapon condition names the corrupted bow. | `3e8e685` |
| Finding 19 | `bucketAll` asks once more after a short page whose length is a multiple of 500, and never returns a bucket cut short; the minimums for guides and tasks are 580 and 620. | `1f1a854` |
| Finding 12 | A Divine rune pouch cell with only a Rune pouch found: `partial`, `have` the plain pouches, sentence `INV_DOSE`. | `07d3f44` |
| Finding 13 | `INV_SUB_CLASS` takes the class's noun ("Shark is the best food found there"); `SKIP_LABEL` and `LABEL_MISMATCH` name the weapon the label asks for ("an atlatl"); a group linked with an #anchor is shown by its name ("Imbued god cape"); no `VARIANT_DEFAULT` for a table of which no slot is filled. | `06d3c9f` |
| Finding 18 | `SUPPLY_MISSING` for food and a prayer restore only where the variant's wiki inventory packs one (an item of the class or the wiki's placeholder); nothing for a variant without a wiki inventory. | `e7ec036` |
| Finding 15 | No two variants of a boss read the same: the column header of a wiki table names example loadouts set side by side, then the page title, then a number behind the label (amendment §5.6). | `6872584` |
| R5, finding 17, Slayer card | Every boss row opens its boss ("Setup" or "Details"); a collapsed row lists every blocker and unknown; the page of a boss shows all four lists, an empty one as "None". The Slayer card of the Account view names the boss of a boss task. | `a58f5e3` |
| R4, finding 16 | The inventories of the page that are not the variant's own stand below it, open and annotated (`otherInventories`, amendment §16.5). The on-task switch is drawn only for `taskSwitch` (the boss can be a task and the table lists a task-only item). | `2c52d65` |
| Timeout | The wiki API client gives each request 60 seconds (open point of task 8). | `15768de`, `c4b2566` |
| Default by a found listed weapon (ruling of 2026-10-13, second round) | In `orderVariants`, after the three demotions and before the coverage: a table of which a weapon of its own wiki list was found comes before every table whose weapon is a fill (`FILL_STAT`, `SPECIAL_MAIN`) or missing. Coverage decides inside each group; nothing changes where no table has a found listed weapon. The boss list judges gear by the same order. `VARIANT_DEFAULT` has a second form that names the weapon, for a table that is first by this rule while another fills more of its lists. | `d25f8f3` |

Commit `15768de` went in with the wiring test of `test/main/wiki/index.test.js` failing (it pins the line that builds the client); `c4b2566` updates the test. Every other commit was made on a green run.

**Sentences added or changed** (catalogue, its tests and the amendment's §9 table changed together): `BANK_AGE` (second sentence), `REQ_NOT_FOUND` (new), `SKIP_RULE` (new), `FILL_STAT` (the slot sentence; the `noList` addition; the `wikiOrder` wording), `SPECIAL_MAIN` (new), the singular forms of R3, and in the second round the form of `VARIANT_DEFAULT` that names the weapon. The catalogue has 89 codes.

**The second round of rulings (2026-10-13).** The user ruled on the four points this section had left open:

1. The second sentence of `SPECIAL_MAIN` ("… because the listed main weapons found in your synced bank were passed over.") is accepted as written.
2. All 26 rows of the equivalents table stay, the ones that are no weapons included. The case they brought up is settled by a rule of its own, below.
3. The inventories of the example loadouts are shown below a variant only when it has no inventory of its own, as built.
4. The probe of Q4 is approved and was run (section 3.1 and amendment §20.2 hold the result).

**The default by a found listed weapon.** The mid bank holds a Salve amulet(ei), which counts as the Salve amulet (e) in row 1 of the neck list of Vorkath's "Melee" table (§6.6). That table then fills 9 of 11 slots (coverage 0.470) against 8 of 11 for "Ranged" (0.427) and became the default, worn with a whip the wiki does not list for it, and the boss list said "None of the wiki's weapons for Melee was found in your synced bank." The ruling: among whole tables that are not special and whose requirements are not unmet, a table where a wiki-listed main weapon was found ranks above every table where the weapon is a fill or missing; inside each group the coverage decides as before, then the existing ties. As built, the key stands in `orderVariants` behind the three demotions, so the same holds inside each of the groups they make (among the special-purpose tables of an activity that has no other, for example). This is not the rule §8.2 rejected, which ranked by the weapon row alone and fell back to wiki order.

Defaults that changed, measured on the saved data with the four fixture banks (67 bosses with a setup each; the boss list judges gear by the same table):

| Bank | Boss | Before | After |
| --- | --- | --- | --- |
| mid | King Black Dragon | "Melee" (4-item melee), 9 of 11, 0.611, Abyssal whip as a fill | "Crossbow & shield" (Crossbow), 8 of 11, 0.477, Rune crossbow row 5 |
| mid | Spindel | "Melee", 9 of 11, 0.611, Abyssal whip as a fill | "Ranged", 9 of 11, 0.428, Rune crossbow row 5 |
| mid | Venenatis | "Melee", 9 of 11, 0.611, Abyssal whip as a fill | "Ranged", 10 of 11, 0.446, Rune crossbow row 5 |
| mid | Shellbane Gryphon | "Melee (POH)" (Melee), 7 of 11, 0.378, Abyssal whip as a fill | "Melee", 5 of 11, 0.347, Abyssal whip row 3 |
| mid | Vorkath | "Melee", 9 of 11, 0.470, Abyssal whip as a fill | "Ranged" (Ranged (crossbow)), 8 of 11, 0.427, Rune crossbow row 5 |
| mid | Nightmare (The Nightmare) | "Melee", 8 of 11, 0.349, Abyssal whip as a fill | "Totems" (Mage), 5 of 11, 0.304, Trident of the Seas row 5 |
| edge | Brutus | "Melee" (Melee (free-to-play)), 1 of 9, 0.102, Abyssal whip as a fill | "Melee (high level)", 1 of 11, 0.092, Abyssal whip row 4 |

Nothing changes with the early bank and with the late bank. In the boss list each of these rows now carries `GEAR_OK` in place of `GEAR_GAP`; with the dry run's mid account the counts go from 19 ready and 26 caution to 23 ready and 22 caution.

**A sentence that follows from the rule (not ruled).** `VARIANT_DEFAULT` says "Shown first because it fits your synced bank best: {filled} of {listed} slots …". At Vorkath that would now stand above a strip that shows "Melee" with 9 of 11 slots against 8 of 11. Where a table is first by the new rule while another table on the same footing has the higher coverage, the reason carries the weapon and reads "Shown first because {weapon}, a weapon the wiki lists for this setup, was found in your synced bank: {filled} of {listed} slots are filled from the wiki's list." `checkSetup` reports either form where it is not true. It needs the user's yes or another wording.

**Verification, 2026-10-13, after the second round.** `npm test`: 84 files, 3657 tests passed. `npm run smoke`: `[fresh] SMOKE OK (images 0, outbound 0)`, `[seeded] SMOKE OK (images 58, outbound 0)`, `SMOKE OK`. `node scripts/dry-run.mjs --saved … --bank early|mid|late|edge`: `OK` four times, no violation of `checkSetup` (71 bosses, 67 with a setup, 319 variants, 638 setups built per bank; rows ready / caution / unknown / locked: early 5 / 38 / 10 / 18, mid 23 / 22 / 14 / 12, late 45 / 3 / 11 / 12, edge 9 / 35 / 15 / 12). The probe: 2 requests, both forms verified. `npm run package` and the packaged `GearScape.exe --smoke` (`SMOKE OK (images 0, outbound 0)`) were last run on `8c2bece`, before the second round; after it the runs asked for were `npm test`, the smoke run and the four dry runs. `validate-curated.mjs`: 0 problems. `check-parsers.mjs`: OK.

**Still open, each with the word it needs:**

- **`VARIANT_DEFAULT`, the form that names the weapon (not ruled).** See above.
- **The Nightmare opens on "Totems" with the mid bank.** The table lists eleven slots, so it counts as a whole setup, and the bank holds its Trident of the Seas while "Melee" would be worn with a whip as a fill. It is the gear for one part of the fight. Marking such a table as a part of a setup needs a rule for its label or a row in `variant-rules.json`.
- **Labels by number.** Four variants are still told apart by a number alone behind their label, because the page gives nothing else: "Mid game 1" and "Mid game 2" (The Royal Titans), "Mid Level / Flinching 1" and "2" (Kalphite Queen).
- **A name that is no item is shown with its #anchor** ("The wiki lists it as equal to Warm clothing#Cape slot.", Wintertodt). Amendment §6.5 says such a name is shown as written.
- **The word "using" as a separator** (task 6): 8 cells; on Scurrius a dart is read as an alternative to the blowpipe. Read as "+", the three cells of that table would also make it a multi-style setup, so the reading needs a rule for both.
- **A heading inside a tab** (task 7): on Theatre of Blood the four untabbed example loadouts are attached to two of the three tables.
- **A Dharok's piece under a group name** (task 11) is passed over in silence unless the whole set is worn; an account with only Dharok's pieces gets no body on such a table.
- **The Bow of Faerdhinen without crystal armour** (task 11) is passed over with the wiki's footnote and cannot be a fill; the sentence is true, the advice is poor.
- **`ON_TASK` and `ON_TASK_UNKNOWN` in Recommended** (task 12) say that task-only items are included or left out, while Recommended leaves nothing out. A truer sentence for that mode is a catalogue change.
- **The Alchemical Hydra's combat level 75** (task 13) is dropped with the waived ones; keeping it means reading the footnote's wording.
- **The ladder rows of the Tombs of Amascut** (task 14): the plain activity has the tier and levels of "300+ Raid level". That Expert Mode begins at 300 is not in the saved data.
- **Artio, Calvar'ion and Spindel** (task 14) have no boss-task name, so a Callisto, Vet'ion or Venenatis task does not count for them. The saved data says so for Spindel only, and stage 3a must then choose the row by the task's name.
- **The forms of the Doom of Mokhaiotl** (task 14) have no attributes in the calculator; a filter by name beside `subs` is a contract change.
- **The on-task switch does not reach the boss list** (tasks 15, 16, 18), and **the account id is not part of the two IPC calls** that store a mark or a choice (task 18, R20).
- **Section 7** still describes each task as it was built before these rulings. Sections 5 and 11 and the amendment are what is in force.
