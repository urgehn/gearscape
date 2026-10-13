# GearScape Stage 2a — Setups for bosses: Implementation Plan

**For agentic workers: implement task by task; each task is done when its tests and the whole suite pass and it is committed.**

**Goal.** Every boss of the official hiscores gets a row in a Bosses view that explains why the account is ready or not, and a setup panel that shows what to wear and what to bring, either picked from the synced bank with one stated reason per choice or as the wiki recommends it. Every sentence comes from the reason catalogue.

**Architecture.** The main process downloads six new wiki datasets through the existing dataset registry and keeps them in the dataset cache. Pure modules under `src/shared` turn dataset values and an account snapshot into plain view models: parsers read wiki cells and pages, the item index resolves wiki names to item ids, conditions and selection pick gear, the inventory module annotates the wiki's 28 slots, and the boss modules join the catalogue and work out readiness. `src/main/engines.js` runs them for the active account, caches by account revision and dataset fetch times, and yields to the event loop between bosses. The renderer gets finished view models over three new IPC calls and only lays them out.

**Tech stack.** Electron 44, Electron Forge 7 with webpack, JavaScript ES modules, Vitest 5 under plain Node. No new dependency.

**Specs.**
- Base: `docs/superpowers/specs/2026-10-12-gearscape-account-helper-design.md` ("base §n")
- Amendment: `docs/superpowers/specs/2026-10-13-gearscape-setup-advisor-design.md` ("§n"). Where the two disagree the amendment wins.

Do not read `docs/superpowers/plans/2026-10-13-gearscape-stage-1-foundation.md` (27,000 lines of inlined code). Read the code under `src/` and `test/`.

**Baseline.** Branch `rebuild/account-helper`, 40 test files, 1617 tests. `npm test`, `npm run smoke` and `npm run package` pass before task 1 and after every task.

---

## 1. Global Constraints

These bind every task. A task that cannot keep one of them stops and reports; it does not work around it.

### 1.1 Data and network

1. Never read anything under the user's home `.runelite` directory. Never contact `sync.runescape.wiki`.
2. Never print, copy or commit real account data. Fixtures use invented account names ("Test Main", "Iron Tester") and the three synthetic banks of §18.2.
3. No task of this plan needs a new request to the wiki except task 19 (one dry run). Everything else uses the saved data of section 2. If a task believes it needs a request, it uses the User-Agent `GearScape/2.0 (OSRS account helper; dev)`, makes single serial requests, never loops over items or pages one by one, never crawls, and says in its report which requests it made.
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

19. Every sentence the Setup Advisor shows comes from the reason catalogue (§9) through `reasonSentence()`. No module composes a sentence. Labels of controls and headings ("From my bank", "Inventory", "Other wiki setups on this page") are UI text, not reasons, and state no fact about the account.
20. Sentences say "not found in your synced bank". No string in `src/` contains "you do not own" or "you don't own".
21. Every `Reason` carries a provenance (`WIKI`, `RULE`, `ESTIMATE`, `ACCOUNT`) and is created with `reason(code, params)`, which rejects an unknown code and a missing parameter.
22. Pure logic takes plain data in and returns plain data out: no `Map` or `Set` crosses IPC, no function reads the clock (callers pass `now` or raw timestamps), and building the same thing twice gives the same result.
23. Curated tables are passed to pure functions as arguments. Only `src/main/index.js` imports `src/shared/data/index.js`; scripts read the JSON files with `readFileSync`.

### 1.4 Process

24. Test first: write the named tests of a task, see them fail, then write the code.
25. One commit per task on the current branch. Message as given in the task, with a second `-m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. Never push. Never rewrite history. Never `--no-verify`.
26. Dev scripts live under `scripts/`, are `.mjs`, run under plain Node 22.7 or newer, and may import modules from `src/shared` and `src/main` that do not import electron. They take the saved-data root as `--saved <dir>` and never hard-code it.
27. A number a test pins that is not stated in the amendment is worked out by hand from the fixture and written next to the assertion as a comment that shows the working. If a figure the amendment states cannot be reproduced within the tolerance the task gives, the task stops and reports; it does not adjust the algorithm to fit.

---

## 2. Saved data

All paths are under one root, called `SAVED` below. It is the scratchpad of the planning session on the development machine, written here without the user name:

`%LOCALAPPDATA%\Temp\claude\E--Koding-gearscape-electron--claude\eacf9e63-b97d-4a8b-8a86-6c6419c89d4a\scratchpad`

(`$env:LOCALAPPDATA` in PowerShell, `$LOCALAPPDATA` in Git Bash.) The folder is not part of the repository and nothing in the repository depends on it at run time or in a test. If it is gone, tasks 3, 5, 7 and 14 cannot re-cut fixtures or re-validate tables; they stop and report rather than fetch the data again on their own.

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
| `money_making_guide` bucket, 642 rows | `progress-research-7k2/mmg1.json`, `mmg2.json` | `{ bucket: [{ page_name, value, json }] }`; `value` is a string of digits. |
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
| D4 | `buildSetup(activity, variantId, mode, ctx)` takes a prepared context instead of `(account, datasets)` (§8.1). | The context (ownership, item index, condition index, weapon order) is built once per account revision and dataset revision and reused for every boss. |
| D5 | The list uses `summariseVariants()`, which runs the same slot walk as `buildSetup()` without collecting explanations. Full `SetupResult`s are built only by `setup.get`. | The list and the detail can then never disagree, and the list stays cheap. |
| D6 | Step 3 of §8.3 (required and protective items) is not built in stage 2a, because `slayer-required-items.json` belongs to stage 3a (§19). No `REQUIRED`, `MISSING_REQUIRED`, `SKIP_TWO_HANDED`, `INV_REQUIRED` or `INV_AUTOFINISH` reason is emitted before 3a. | The table does not exist yet. The reason catalogue already contains the codes. |
| D7 | The generic checklist (§10.5) is stage 3a (§19). A boss variant without a wiki inventory has `inventory: null` and the panel shows no inventory block. | §19. |
| D8 | Combat-level lines of the `Boss` page that carry the footnote "Combat level requirements can be ignored by Slayer masters" are not hard requirements and are dropped by the parser. | The footnote says they are waived on request. A dropped line can never lock a boss wrongly. |
| D9 | A requirement line of the `Boss` page that the grammar of task 13 does not recognise becomes `{ t: 'manual', text }`, which evaluates to `unknown`. `boss-keys.json` may replace a boss's page-derived list with a curated `hardOverride`, with its source URL. | "Another player, or Pet rock and Rune thrownaxe, or 85 Agility" is not worth a parser. Unknown stays unknown unless a person decided. |
| D10 | Quest names are matched without a curated alias table: case-insensitive, a leading "The " ignored, and a wanted name `X` also matches the one account quest named `X - …`. No match is `unknown`, never `unmet`. | "Desert Treasure II" on the wiki is "Desert Treasure II - The Fallen Empire" in the exporter. |
| D11 | Grand Exchange set items in the bank count as their pieces (base §7). The pick then carries `WIKI_EQUIVALENT` with the set's name as `ownedName`. | The catalogue has no sentence for "unpack this set"; `WIKI_EQUIVALENT` states exactly what was found. |
| D12 | `setup.get` takes an optional third argument `{ onTask: true }` for the switch "I am on a Slayer task for this boss" (§7.4). The preload packs the three arguments into the one object the handler takes. | The switch lives "for that view until the app closes", which is the renderer's view state. |
| D13 | A view module may define `smoke(ctx)`. In a smoke run the renderer calls it after opening the view. `view.load(api, state)` gets the view's state as a second argument. | The Bosses view has to open one setup in both modes in the smoke run, and its load depends on which boss is open. |
| D14 | `npm run smoke` runs the app twice: once on an empty profile (as today) and once on a profile seeded from the test fixtures. | The first run keeps proving the first offline start. The second proves the Bosses view with data. |
| D15 | When the `infobox_monster` request fails with `attribute` selected, the loader repeats it without the field and fills attributes from `monsters.json` by monster name and version, inside the same loader (§20.2). There is no separate `monsters.json` dataset in 2a. | The fallback is an open point of §20.2 that must work; a second dataset would exist only for it. |
| D16 | `ca` and `qp` requirements evaluate to `unknown` in 2a. | No stage 2a data source says whether a Combat Achievement tier's reward is claimed, or how many quest points the account has. |
| D17 | No `engines-ready` event (base §3). The Bosses view reloads on `account-changed` and `data-status`, as the Bank view does. | The call answers when the work is done; an event would add a second path to the same state. |
| D18 | Fixture files hold wiki answers in the shape the API returned them. Golden page wikitext is stored whole. Everything else is cut to the rows the tests need. | §18.1 says "stored as fetched". Total size is about 1.8 MB. |
| D19 | In the weapon index of §8.5, a blowpipe's S includes the ranged strength of the best dart found in the synced bank. | The rule text says "0 when the weapon takes none", but the figure the amendment verified, "Toxic blowpipe with rune darts 533", only comes out with the dart's 26 added (without it the index is 407). The plan follows the verified figure. |
| D20 | A row of `boss-keys.json` names its ladder row by the row's label when the label is what tells two rows apart (The Corrupted Gauntlet, Tombs of Amascut: Expert Mode), else by the link target. | Several ladder rows share one link target. |

---

## 4. File Structure

`C` = create, `M` = modify. One line per file.

### 4.1 `src/shared` — pure logic

| | File | Responsibility |
| --- | --- | --- |
| M | `src/shared/account.js` | `storage` section source; `manual` gains `unusable`, `variantChoice`, `slayerVariant`. |
| M | `src/shared/format.js` | `formatDuration`, `formatSeconds`, `formatDay` for reason sentences. |
| C | `src/shared/sources.js` | Labels of the sync sources (moved out of the freshness chip so reasons can use them). |
| M | `src/shared/items/owned.js` | `ownedCounts(account)`; storage as a location of the stage 1 pool. |
| C | `src/shared/items/wikiIndex.js` | Normalises `infobox_item` rows, builds the item index, resolves group tables, `resolveName()`. |
| C | `src/shared/items/ownership.js` | Set expansion, variant class, `createOwnership()` with `find(ref)`. |
| C | `src/shared/requirements/evaluate.js` | The requirement model of base §9.1: `evaluateReq`, `describeReq`, quest and diary name matching. |
| C | `src/shared/setup/reasons.js` | The reason catalogue of §9: `reason()`, `reasonSentence()`, `checkReason()`. |
| C | `src/shared/setup/wikitext.js` | Comment stripping, balanced template scan, parameters, heading path, tabber position, plain text. |
| C | `src/shared/setup/gearCell.js` | Bucket gear-cell grammar (§5.1 steps 3–8) and footnotes (step 9). |
| C | `src/shared/setup/invTemplates.js` | `{{Inventory}}`, `{{Rune pouch}}`, `{{Equipment}}`, `{{Loadout}}` (§5.2–5.5). |
| C | `src/shared/setup/page.js` | Bucket-row normalisation, alignment (§5.1 steps 1–2), tabs and labels (§5.6), pairing (§5.7): `parsePage()`. |
| C | `src/shared/setup/conditions.js` | Condition table index, sets, conditions from notes (§7.3), `evaluateCondition()` (§7.4). |
| C | `src/shared/setup/activity.js` | Turns parsed pages into an `Activity`: resolves names, sets `slotOk`, combat class, `multiStyle`, `special`, `requires`. |
| C | `src/shared/setup/weapons.js` | Weapon class, hands, ammunition kind (§8.6), the label hint (§8.4). |
| C | `src/shared/setup/fill.js` | `FILL_STAT` (§8.5): wiki pairwise order, the index, magic order, slot metrics. |
| C | `src/shared/setup/coverage.js` | The constants of §8.2 in one file: `q`, weights, coverage, default-variant order. |
| C | `src/shared/setup/select.js` | The slot walk of §8.3: `selectSlots()`. |
| C | `src/shared/setup/inventory.js` | Annotates a wiki inventory (§10.2–10.4): `annotateInventory()`, `supplyGaps()`. |
| C | `src/shared/setup/recommended.js` | The Recommended view model (§8.7). |
| C | `src/shared/setup/buildSetup.js` | `createSetupContext()`, `summariseVariants()`, `buildSetup()`, `checkSetup()` (§8.3 step 10, §18.3). |
| C | `src/shared/bosses/monsters.js` | Normalises `infobox_monster` rows and cleans Slayer categories (§11.1). |
| C | `src/shared/bosses/bossPage.js` | Parses the Requirements column of the page `Boss`. |
| C | `src/shared/bosses/ladder.js` | Parses `Guide:Bossing Ladder`: tier, recommended levels, quest gates. |
| C | `src/shared/bosses/catalogue.js` | Joins `boss-keys.json` with the datasets into `BossEntry` rows (§13.1, §13.6, §13.7). |
| C | `src/shared/bosses/onTask.js` | `bossOnTask()` (§11.4). |
| C | `src/shared/bosses/readiness.js` | `buildReadiness()`, `sortReadiness()` (§13.2–13.5). |
| C | `src/shared/data/index.js` | Imports the seven JSON tables and exports them as one `tables` object. |
| C | `src/shared/data/validate.js` | Pure validators for every curated table. Used by scripts and tests, not by the app. |
| C | `src/shared/data/boss-keys.json` | 71 rows: one per boss activity of the hiscores. |
| C | `src/shared/data/wiki-groups.json` | §6.4. |
| C | `src/shared/data/item-conditions.json` | §7.1 rows and §7.2 sets. |
| C | `src/shared/data/variant-rules.json` | §8.2 label rules. |
| C | `src/shared/data/powered-staff-order.json` | §8.5 order. |
| C | `src/shared/data/consumable-classes.json` | §10.4. |
| C | `src/shared/data/item-sets.json` | Grand Exchange set item → pieces (base §8). |

### 4.2 `src/main` — datasets, files, IPC

| | File | Responsibility |
| --- | --- | --- |
| M | `src/main/wiki/index.js` | Six new dataset definitions; `load(http, { previous })`. |
| C | `src/main/wiki/api.js` | Bucket queries with paging; page-content and revision-check requests with batching and redirects. |
| C | `src/main/wiki/gearTables.js` | Loader of `gear-tables`. |
| C | `src/main/wiki/itemIndex.js` | Loader of `item-index`. |
| C | `src/main/wiki/monsters.js` | Loader of `monsters`, with the fallback of D15. |
| C | `src/main/wiki/bossSources.js` | Loaders of `boss-pages`, `money-making`, `combat-achievements`. |
| M | `src/main/sync/exporter.js` | Slayer fields, Combat Achievement task lists, the `storage` section. |
| M | `src/main/sync/runeliteConfig.js` | The four new Slayer fields as `null`. |
| M | `src/main/sync/accountStore.js` | `cleanManual`, `revive` and `absorb` know the three new manual fields. |
| M | `src/main/settings.js` | `setupMode`, `slayerAutoOpen`. |
| M | `src/main/engines.js` | `bosses()`, `setup()`, `chooseVariant()`, `warm()`, `selfCheck()`, with caches and yields. |
| M | `src/main/ipc.js` | Channels `bossesList`, `setupGet`, `setupChoose`. |
| M | `src/main/index.js` | Hands `settings` and `tables` to the engines; warms them; seeded smoke run. |
| M | `src/main/smoke.js` | `hold(promise)` and the seed folder of a smoke run. |
| M | `src/preload.js` | `bosses.list`, `setup.get`, `setup.choose`. |

### 4.3 `src/renderer`

| | File | Responsibility |
| --- | --- | --- |
| C | `src/renderer/components/reasonLine.js` | One reason as a line: sentence, provenance tag, severity. |
| C | `src/renderer/components/inventoryGrid.js` | The 4 by 7 grid, the aggregated lines, the rune pouch. |
| C | `src/renderer/components/setupPanel.js` | Mode switch, variant strip, setup notes, slot rows in both modes, carry list, other wiki setups. |
| M | `src/renderer/components/freshnessChip.js` | Takes `sourceLabel` from `src/shared/sources.js`. |
| C | `src/renderer/views/bosses.js` | Boss list with filters; boss detail with readiness and the setup panel. |
| M | `src/renderer/views/index.js` | Registers the Bosses view. |
| M | `src/renderer/views/settings.js` | The setup-mode entry; labels of the new datasets. |
| M | `src/renderer/views/account.js` | The collection-log sentence of §13.6. |
| M | `src/renderer/views/bank.js` | The location label "Storage". |
| M | `src/renderer/loader.js` | `view.load(api, state)`. |
| M | `src/renderer/index.js` | Calls `view.smoke(ctx)` in a smoke run. |
| C | `src/renderer/styles/setup.css` | Styles of the setup panel and the inventory grid. |
| C | `src/renderer/styles/bosses.css` | Styles of the boss list and detail. |

### 4.4 `scripts`

| | File | Responsibility |
| --- | --- | --- |
| C | `scripts/data/saved.mjs` | Reads the saved data of section 2 and returns raw rows and pages. |
| C | `scripts/fixtures/cut-setup-fixtures.mjs` | Cuts every file under `test/fixtures/setup/` from the saved data. |
| C | `scripts/fixtures/setup-extra-names.json` | Item names the fixture slices must contain besides those on the golden pages. |
| C | `scripts/data/validate-curated.mjs` | Validates the six item tables against the full saved data. |
| C | `scripts/data/build-item-sets.mjs` | Builds `item-sets.json` from the saved `Item set` page. |
| C | `scripts/data/build-boss-keys.mjs` | Proposes and validates `boss-keys.json` against the full saved data. |
| C | `scripts/data/check-parsers.mjs` | The parser check of §18.3 over all 155 pages. |
| C | `scripts/smoke-profile.mjs` | Builds the seeded smoke profile from the test fixtures. |
| M | `scripts/smoke.mjs` | Runs the fresh and the seeded pass. |
| C | `scripts/dry-run.mjs` | Real-data dry run that prints counts only. |

### 4.5 `test`

| | File | Covers |
| --- | --- | --- |
| C | `test/fixtures/setup/pages/*.json` (12) | Golden page wikitext. |
| C | `test/fixtures/setup/bucket-rows.json` | Bucket rows of the 12 pages. |
| C | `test/fixtures/setup/weapon-lists.json` | Weapon and `2h` cells of all 435 tables that have one, reduced to item tokens and separators. |
| C | `test/fixtures/setup/item-rows.json`, `equipment.json`, `aliases.json`, `mapping.json`, `latest.json`, `monster-rows.json`, `boss.wiki.txt`, `ladder.wiki.txt`, `money-making.json`, `combat-achievements.json`, `quests.json`, `banks.json`, `README.md` | Slices and sources. |
| C | `test/shared/setup/data.js` | Loads the fixtures and builds memoised dataset values, index, pages, activities and contexts for the tests. |
| C | `test/shared/setup/*.test.js`, `test/shared/items/wikiIndex.test.js`, `ownership.test.js`, `test/shared/requirements/evaluate.test.js`, `test/shared/bosses/*.test.js`, `test/shared/data/curated.test.js`, `bossKeys.test.js` | One test file per new shared module, plus `golden.test.js` and `invariants.test.js`. |
| C | `test/main/wiki/api.test.js`, `gearTables.test.js`, `itemIndex.test.js`, `monsters.test.js`, `bossSources.test.js` | Loaders with a fake `http`. |
| C | `test/renderer/components/reasonLine.test.js`, `inventoryGrid.test.js`, `setupPanel.test.js`, `test/renderer/views/bosses.test.js` | Components and the view. |
| C | `test/scripts/smokeProfile.test.js`, `test/scripts/dryRunReport.test.js` | The seeded smoke profile and the dry-run report. |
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
// Entries whose id or qty is not a positive integer are skipped. No section at all → empty Map.

// buildOwnedPool(account, index, opts): storage items are counted with location 'storage'.
// `complete` still means bank + inventory + equipment are all known.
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
```

### 5.3 Reasons (task 2)

```js
// src/shared/setup/reasons.js
// Reason { code, params, provenance: 'WIKI'|'RULE'|'ESTIMATE'|'ACCOUNT', severity: 'info'|'warn'|'block', sourceUrl? }

export const REASON_CODES   // frozen { [code]: { provenance, severity, required: [param], optional: [param] } }
export function reason(code, params = {}, sourceUrl) // → Reason
//   RangeError for a code that is not in the catalogue, and for FILL_DPS (reserved for stage 2b).
//   TypeError when a required param is missing, null, '' or an empty array, or when a param is not listed for the code.
//   severity comes from the catalogue, except MISSING_REQUIRED: 'block' for strength 'required', else 'warn'.
export function reasonSentence(reason, { now }) // → string, never markup
export function checkReason(reason) // → [string] problems; [] when the reason is well formed and its sentence has no '{'
export const PROVENANCE_LABELS // { WIKI: 'Wiki', RULE: 'Rule', ESTIMATE: 'Estimate', ACCOUNT: 'Your account' }
```

Parameters per code. Sentences are the ones of §9, word for word. A list parameter is joined with ", ".

| Code | Required | Optional | Notes |
| --- | --- | --- | --- |
| `WIKI_TOP` | | | |
| `WIKI_RANK` | row, of, tier | betterNotFound[] | tier above 1 appends the preference sentence |
| `FILL_STAT` | basis | other, lists, cls, a, s, t, metric, value | basis `wikiOrder` needs other, lists; `index` needs cls, a, s, t; `magicOrder` needs none; `slotStat` needs metric, value |
| `REQUIRED` | against, strength | | strength `required` \| `strong` \| `recommended` |
| `SET_PIECE` | set | | |
| `AMMO_FOR_WEAPON` | weapon, row, of | | |
| `KEEP_EMPTY` | why | weapon | why `twoHanded` \| `noneFound` \| `notNeeded` \| `nothingUseful` \| `wikiNone`; `twoHanded` and `notNeeded` need weapon |
| `WIKI_EQUIVALENT` | ownedName, wikiName | | |
| `WIKI_EQUAL_ALT` | others[] | | |
| `ALTERNATIVE` | item, kind, row, of | | kind `twoHanded` \| `oneHanded` \| `notLabel` → "two-handed", "one-handed with a shield", "not what this setup is written for" |
| `TWO_HANDED_CHOICE` | other, rule | | rule `shieldFound` \| `noShieldFound` |
| `EFFECT` | effectText | | |
| `NOTE_WIKI` | text | | |
| `OTHER_CANDIDATES` | items[] | | |
| `NOT_FOUND` | item | | |
| `SKIP_CANT_WEAR` | item, requirement, have | | |
| `SKIP_NOT_ON_TASK` | item, state | task | state `other` (needs task) \| `none` \| `unknown` |
| `SKIP_CONDITION` | item, text | | |
| `SKIP_SET_INCOMPLETE` | item, set, missing[] | | |
| `SKIP_SET_NOT_USED` | item, set | | |
| `SKIP_BROKEN`, `SKIP_MARKED_UNUSABLE` | item | | |
| `SKIP_TWO_HANDED` | item, shield, against | | |
| `SKIP_LABEL` | item, label | | |
| `SKIP_AMMO_KIND` | item, weapon | | |
| `VARIANT_UNCHARGED`, `VARIANT_DEGRADED` | item, version | | |
| `LOW_QTY` | item, qty | | |
| `AMMO_TIER_UNVERIFIED` | ammo, weapon | | |
| `VARIANT_DEFAULT` | filled, listed | | |
| `VARIANT_USER`, `MULTI_STYLE`, `ON_TASK_UNKNOWN`, `WEAR_NOT_CHECKED`, `BANK_UNKNOWN`, `CROSSCHECK_MISMATCH`, `INV_SWITCH`, `INV_GENERIC`, `EXPERIENCE_NONE`, `SLAYER_LAG` | | | |
| `VARIANT_GENERIC` | task | | |
| `VARIANT_REQUIRES` | requirement, status | | status `unmet` \| `unknown` |
| `LABEL_MISMATCH` | label | | |
| `ON_TASK` | task | | |
| `BANK_AGE` | source, at | | source is a section source; the sentence shows `sourceLabel(source)` and `formatDuration(now - at)` |
| `MISSING_REQUIRED` | against, anyOf[], strength | | |
| `DOES_NOT_STACK` | a, b | | |
| `TASK_ATTRIBUTE` | attr | | |
| `WILDERNESS_TASK` | master | | |
| `SLAYER_UNKNOWN_TASK` | name | | |
| `PAGE_STALE` | at | | shown as `formatDay(at)` |
| `INV_WIKI`, `INV_PARTIAL` | have, need | | numbers; 0 is a valid `have` |
| `INV_DOSE` | wikiItem, found | | |
| `INV_SUB_CLASS` | wikiItem, chosen, clsText | | |
| `INV_PLACEHOLDER` | clsText, chosen | | |
| `INV_PLACEHOLDER_NONE` | clsText | | |
| `INV_SWITCH_MISSING` | item | | |
| `INV_REQUIRED`, `INV_AUTOFINISH` | against | | |
| `INV_RUNES` | runes[] | | |
| `INV_MISSING` | item | price | price is a number, shown with `formatGp` |
| `INV_NEEDS_SHIELD` | chosen | | |
| `INV_UNRESOLVED` | raw | | |
| `REQ_MET`, `REQ_UNKNOWN` | text | | |
| `REQ_MISSING` | text | have | |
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
// ctx: { account, counts: Map<itemId, qty>|null, kcOf: (bossKey) => number|null, onTaskFor: (monsters) => true|false|'unknown' }
//   counts is null when the account has no bank section.
//   missing lists the leaf requirements that are not met (unmet and unknown), in order.
//   have is the account's level for a single skill or combat requirement, else null.
//   xpGap is the xp still needed over the unmet skill leaves whose xp is known, else null.

export function describeReq(req) // → string, the {text} of REQ_MET, REQ_MISSING and REQ_UNKNOWN
//   skill → 'Slayer 85'; combat → 'Combat level 70'; qp → '32 quest points'
//   quest completed → the quest name; started → '<name> (started)'
//   diary → '<Tier> <area> Diary'; ca → '<tier> Combat Achievements'
//   kc → '<n> kills'; item → names joined with ' or '; gp → '<formatGp> gp'
//   unlock → the id; slayerTask → 'a Slayer task for <monsters joined with " or ">'; manual → its text
//   all → parts joined with ' and '; any → parts joined with ' or '

export function findQuestState(account, questName) // → 'NOT_STARTED'|'IN_PROGRESS'|'FINISHED'|null
export function findDiary(account, area)           // → { easy, medium, hard, elite }|null
```

### 5.5 Item index, groups, ownership (task 4)

```js
// src/shared/items/wikiIndex.js
export function normaliseItemRows(rawBucketRows)
// → { rows: [ItemRow], stats: { raw: int, noId: int, nonNumeric: int } }
// ItemRow { page, sub, name, ids: [int], anchor: string|null, isDefault: boolean, tradeable: boolean|null }

export function buildWikiItemIndex({ itemRows, equipment, aliases, mapping }) // → WikiItemIndex (holds Maps; main process only)
// itemRows: ItemRow[] or null. equipment: rows of equipment.json or null. aliases: { [id]: baseId } or null.
// mapping: { [id]: { name, icon, … } } or null.
// WikiItemIndex {
//   partial: boolean          true when built without itemRows: names then come from equipment.json and the mapping
//   collisions: int           ids claimed by more than one row
//   row(id)                   → ItemRow-like { id, page, name, anchor, isDefault, tradeable, dose: int|null } | null
//   idsOfName(name)           → [int] every id of every row with that item_name (case-insensitive)
//   idsOfPage(page)           → [int] every id of every row of that page (case-insensitive)
//   family(id)                → [int] idsOfPage(page of id) plus every id the alias map sends, directly or
//                               through a chain, to one of them; [id] for an id the index does not know
//   displayId(page)           → int|null the first id of the page's default_version row, else of its first row
//   dose(id)                  → int|null
//   equipmentRow(id)          → the id's own equipment.json row, or null. Aliases are not followed.
//   equipmentFor(id)          → the own row, else the row of the alias base, else null
//   nameOf(id)                → item_name, else equipment name, else mapping name, else 'Item <id>'
//   imageOf(id)               → equipment image, else mapping icon, else null
//   isTradeable(id)           → boolean|null
// }

export function resolveGroups(wikiGroups, equipment) // → GroupIndex
// GroupIndex { lookup(name) → { name, slotDependent: boolean, ids(tableSlot) → [int] } | null,
//              problems: [string] }   a member name with no equipment row, a rule that matches nothing

export function resolveName(index, groups, wikiName, tableSlot) // → ItemRef (§6.2)
// ItemRef { wikiName, kind: 'item'|'group'|'text', itemIds: [int], exactIds: [int], displayId: int|null, slotOk: boolean }
//   itemIds  every id that satisfies the name: the page family of every matched row, plus aliases; the members of a group
//   exactIds the ids of the rows the name itself matched, before the family is added (the 4-dose ids for
//            "Prayer potion(4)"; every dose for "Prayer potion"); equal to itemIds for a group
// tableSlot: a gear slot ('twoHanded' counts as 'weapon', 'special' accepts any slot) or null for an
// inventory cell, where slotOk is always true.
```

```js
// src/shared/items/ownership.js
export function resolveItemSets(itemSets, index) // → Map<setItemId, [pieceId]>   unknown names are left out
export function expandItemSets(counts, sets)     // → { counts: Map<id, qty>, viaSet: Map<pieceId, setItemId> }
export function variantClass(equipmentRow)       // → 'usable'|'degraded'|'uncharged'|'broken' (§6.3 table)

export function createOwnership({ account, index, sets }) // → Ownership (holds Maps; main process only)
// Ownership {
//   bankKnown: boolean        the account has a bank section
//   bankAt: ms|null, bankSource: string|null
//   qty(id)                   → int, after set expansion; 0 when not held
//   total(ids)                → int, sum over ids
//   marked(id)                → boolean: the id or one of its family is in manual.unusable
//   find(ref)                 → Found | null
//   weapons()                 → [id] held ids whose equipmentFor row has slot 'weapon'
//   inSlot(slot)              → [id] held ids whose equipmentFor row has that slot
// }
// Found { ownedId, bankId, qty, cls, version, marked, viaSet: int|null }
//   ownedId   the id of ref.itemIds that is held
//   bankId    the id that is really in a container: ownedId, or the set item id when viaSet is set
//   cls       variantClass of ownedId's own equipment row ('usable' when it has none)
//   version   that row's version string, '' when none
// find picks, among the held ids of ref.itemIds: usable before degraded before uncharged before broken,
// then the higher qty, then the lower id.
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

// item-conditions.json
// { generatedAt,
//   rows: [{ id: int, items: [string], withAliases: boolean,
//            condition: Condition (without `source`),
//            effect: { melee?: string, rangedMagicImbued?: string }|null, source }],
//   sets: { [setId]: { label: string,
//                      pieces: [{ slot, anyOf: [string] }
//                               | { slot: 'head', byClass: { melee: [string], ranged: [string], magic: [string] } }],
//                      withWeapon?: [string], source } } }
// setId: 'void' | 'crystal' | 'dharok' | 'shayzien5'

// variant-rules.json
// { generatedAt,
//   specialWords: [string],
//   requires: [{ words: [string], requires: Req, enabled: boolean, source }] }

// powered-staff-order.json
// { generatedAt, order: [[string]], wildernessFirst: [string], source }

// consumable-classes.json
// { generatedAt,
//   classes: [{ id, text, members: [{ pages: [string], all?: true }], source }],   pages are item pages
//   placeholders: { 'Cheap food': 'food', 'Cheap prayer': 'prayerRestore' },
//   fallbacks: [{ from, to, warn?: 'INV_NEEDS_SHIELD', onlyMembers?: [string] }],
//   blightedPrefix: 'Blighted ' }

// item-sets.json
// { generatedAt, source, sets: [{ set: string, pieces: [string] }] }     item names as on the Item set page

// boss-keys.json
// { generatedAt, rows: [ BossKeyRow ] }
// BossKeyRow {
//   key,                       '[a-z0-9-]+', unique
//   name,                      display name
//   hiscores,                  the activity name of the official hiscores, exactly
//   rlKey,                     RuneLite killcount key, lower case
//   rlKeyVerified: boolean,    false when the key could not be read from ChatCommandsPlugin.java
//   wikiPage,                  the boss's wiki page
//   strategyPage: string|null, the page whose gear tables are the boss's setups; null when the wiki has none
//   morePages: [string],       further pages with gear tables for the same boss, in display order
//   monsters: [{ page, subs: [string]|null }],   infobox_monster rows; subs null = every row of the page
//   bossPageNames: [string],   link targets of the boss's row(s) on the page Boss; [] when it has none
//   ladder: string|null,       its row on Guide:Bossing Ladder: the row's label, or the link target (D20)
//   slayerTaskName: string|null,   the boss-task name of §11.2
//   caMonsters: [string],      `monster` values of the combat_achievement bucket
//   moneyMaking: [string],     page names of the money_making_guide bucket
//   hardOverride: [Req]|null,  replaces the page-derived hard requirements (D9)
//   source }
```

```js
// src/shared/data/index.js
export const tables // { bossKeys, wikiGroups, itemConditions, variantRules, poweredStaffOrder, consumableClasses, itemSets }

// src/shared/data/validate.js — each returns [string] problems, [] when the table is sound
export function validateWikiGroups(table, { equipment })
export function validateItemConditions(table, { equipment, aliases })
export function validateVariantRules(table, { questNames })
export function validatePoweredStaffOrder(table, { equipment })
export function validateConsumableClasses(table, { index })
export function validateItemSets(table, { index })
export function validateBossKeys(table, { hiscoresNames, gearPages, monsterRows, bossPageNames, ladderNames,
                                          caMonsters, moneyMakingPages, slayerBossTaskNames, complete })
// complete: true checks every reference; false (fixtures) checks only references that the given slices contain,
// and still checks keys, hiscores coverage and shapes in full.
```

### 5.7 Wikitext and cell parsers (task 6)

```js
// src/shared/setup/wikitext.js
export function stripInert(text)   // → text without <!-- … --> and without the contents of <nowiki> and <pre>
export function findTemplates(text, names)   // names: string | [string]; → [Template] in document order
// Template { name, start, end, source, named: { [key]: string }, positional: [string] }
//   name is the matched entry of `names`. Name matching ignores the case of the first letter and treats '_' as ' '.
//   A parameter is named when a '=' stands before any '{{' or '[['; keys and values are trimmed.
//   positional keeps empty strings, so its index + 1 is the slot number.
export function headingPathAt(text, index)   // → [string], outermost first, links reduced to their label
export function tabAt(text, index)           // → { tabber: int, tab: int, label: string } | null (innermost tabber)
export function plainText(wikitext)          // → links become their label, templates and quote marks removed,
                                             //   tags removed, entities decoded, spaces collapsed
```

```js
// src/shared/setup/gearCell.js
export const BUCKET_SLOTS // ['head','neck','cape','body','legs','weapon','2h','shield','ammo','hands','feet','ring','special']
export const GEAR_SLOTS   // the same with '2h' named 'twoHanded'
export const WORN_SLOTS   // ['weapon','shield','head','cape','neck','ammo','body','legs','hands','feet','ring']

export function parseBucketCell(cellHtml) // → GearCellParts
// GearCellParts { parts: [{ tiers: [{ alts: [GearAltRaw] }] }], lead: string|null, text: string|null }
// GearAltRaw { wikiName, file: string|null, annotations: [string], marks: int, notes: [] }
//   A cell without any item has parts [] and text set. marks counts the footnote placeholders after the item.

export function namedFootnotes(pageText)             // → Map<name, text> of every named definition on the page
export function cellFootnotes(wikitextCell, named)   // → [{ text, name: string|null }] in order
export function attachFootnotes(cell, notes)         // → a new GearCellParts with notes filled per §5.1 step 9
```

```js
// src/shared/setup/invTemplates.js
export function parseInvCell(raw)
// → { raw, kind: 'item'|'class'|'unresolved', wikiName: string|null, anchor: string|null,
//     noted: boolean, qty: int|null, cls: string|null, clsNames: [string] } | null for an empty value
//   cls is 'food' or 'prayerRestore' for the two placeholders, null for {{MinPrice}} (clsNames then holds its items).
export function parseInventory(template)   // → { orient: 'v'|'h', cells: [InvCellRaw|null] (length 28), overflow: [InvCellRaw] }
export function parseRunePouch(template)   // → { runes: [{ wikiName, qty: int|null }], divine: boolean }
export function parseEquipment(template)   // → { worn: { [slot]: { wikiName, anchor: string|null, qty: int|null } } }
export function parseLoadout(template)     // → { label: string|null, worn, inventory, runePouch: object|null }
// Worn slots are head, cape, neck, ammo, ammo2, weapon, body, legs, shield, hands, feet, ring
// (torso → body, gloves → hands, boots → feet).
```

### 5.8 Pages (task 7)

```js
// src/shared/setup/page.js
export function normaliseGearBucketRows(rawBucketRows)
// → { byPage: { [title]: [{ style: string, slots: { [bucketSlot]: [cellHtml] } }] }, order: [title], dropped: int }

export function alignTables(content, tables)
// → { ok: boolean, reason: string|null, templates: [Template] }   §5.1 step 1 on stripped text

export function parsePage(entry) // → ParsedPage
// entry: one page of the gear-tables dataset (5.11): { title, revid, timestamp, content, tables, checkedAt, stale, aligned }
// ParsedPage { title, revid, timestamp, checkedAt, stale, crossCheck: 'ok'|'bucketMismatch',
//              variants: [ParsedVariant], extras: [ParsedInventory] }
// ParsedVariant { id, page, order: int, kind: 'table'|'example',
//                 label, tabLabel: string|null, style: string|null, headingPath: [string],
//                 gear: { slots: { [gearSlot]: [ParsedGearCell] } } | null,
//                 loadouts: [ParsedLoadout], inventories: [ParsedInventory] }
//   id: '<title>#g<table index>' for a gear table, '<title>#l<n>' for an unpaired example loadout.
// ParsedGearCell { row: int, parts, lead, text }        alts: { wikiName, file, annotations, notes: [{ text, name }] }
// ParsedInventory { label, headingPath, orient, cells, overflow, runePouch: object|null, source: 'Inventory'|'Loadout' }
// ParsedLoadout { label, source: 'Equipment'|'Loadout', worn, inventory: ParsedInventory|null, runePouch: object|null }
```

### 5.9 Conditions, activity, weapons, fill (tasks 9 and 10)

```js
// src/shared/setup/conditions.js
// Condition as §4, each with source: 'table'|'footnote'|'annotation'|'label' and an optional sourceUrl.
export function buildConditionIndex(itemConditions, index) // → ConditionIndex (holds Maps)
// ConditionIndex { rowsOf(itemId) → [{ id, condition, effect }],
//                  sets: { [setId]: { label, pieces: [{ slot, ids: [int] } | { slot: 'head', byClass: { melee, ranged, magic: [int] } }],
//                                     withWeapon: [int] } },
//                  setOf(itemId) → setId|null,
//                  isTaskHeadgear(itemId) → boolean      rows 1 and 2
//                  isSalve(itemId) → boolean }           row 3
export function conditionsFromText(text, source, env) // → [Condition]; one condition per text (§7.3)
// env: { namesOnTable: (lowerCaseName) → ItemRef|null, category: string|null, categories: [string],
//        resolve: (name) → ItemRef }
export function setStatus(set, ownership, combatClass)
// → { complete: boolean, missing: [string], bySlot: { [slot]: Found } }
export function evaluateCondition(cond, ctx) // → 'met'|'unmet'|'unknown'
// ctx: { reqCtx (5.4), onTask: true|false|'unknown', ownership, sets: { [setId]: setStatus result },
//        weapon: { id, row } | null, wikiListed: boolean, monsters: [MonsterRow], variant, wilderness: boolean }
```

```js
// src/shared/setup/activity.js
export function buildActivity(spec, env) // → Activity (§4), plain JSON
// spec: { id, kind, title, pages: [{ page: ParsedPage, role: 'strategy'|'generic' }], monsters: [{ name, version }],
//         slayer: { category: string|null, taskNames: [string] }|null }
// env:  { index, groups, conditionIndex, variantRules, categories: [string] }
// Every GearAlt gets ref: ItemRef and conditions: [Condition]. Every Variant gets combatClass, multiStyle,
// special, requires and crossCheck. Every InvCell gets ref; a {{MinPrice}} cell also clsMembers.
// Activity.extras holds the unpaired inventories. Variant also keeps kind: 'table'|'example' and order.
// Activity.unresolved: [string] lists the wiki names of its gear tables that stayed text.
```

```js
// src/shared/setup/weapons.js
export function weaponFacts(row) // → { cls: 'melee'|'ranged'|'magic', twoHanded: boolean, takes: AmmoKind|null }
// AmmoKind: 'arrow' | 'bolt' | 'boltRack' | 'javelin' | 'atlatlDart'
export function ammoKindOf(row)         // → AmmoKind | 'blessing' | 'other'
export function ammoFits(ammoRow, weaponRow) // → boolean
export function gearClass(row)          // → 'melee'|'ranged'|'magic'|null, by the row's offensive bonuses
export function labelHint(variant, weaponRows) // → { label: string, test: (row) => boolean } | null   (§8.4)

// src/shared/setup/fill.js
export function buildWeaponOrder(tables, resolveIds) // → WeaponOrder (holds a Map)
// tables: [{ weapon: [cellHtml], twoHanded: [cellHtml] }] for every gear table; resolveIds(wikiName) → [int]
// WeaponOrder { compare(aId, bId) → { shared: int, aAbove: int, bAbove: int } }
export function weaponIndex(row, ammoRangedStr) // → number, the I of §8.5
export function fillWeapon(rows, env)
// → { row, basis: 'wikiOrder'|'index'|'magicOrder', params, others: [row] } | null
// env: { order: WeaponOrder, staffOrder (resolved), bestAmmoStr: (weaponRow) → int, wilderness: boolean }
export function fillSlot(slot, rows, env)
// → { row, metric: string, value: int } | null      env: { cls, weaponRow }

// src/shared/setup/coverage.js
export const WEIGHTS         // { weapon: 3, head: 1, body: 1, legs: 1, neck: 1, cape: 1, hands: 1, shield: 1, feet: 0.75, ring: 0.75, ammo: 0.5 }
export const Q_FILL = 0.05
export const SPECIAL_PENALTY = 0.15
export function q(row, tier) // → max(0.1, 1 − 0.2·(row − 1) − 0.05·(tier − 1))
export function coverageOf(picks, listedSlots, twoHanded) // → { coverage, filled, listed }
export function orderVariants(summaries) // → the same summaries, best default first (§8.2)
```

### 5.10 Selection, inventory, setup (tasks 11 and 12)

```js
// src/shared/setup/select.js
export function selectSlots(variant, ctx, { explain }) // → Selection
// Selection { slots: { [wornSlot]: SlotBank }, special: [{ ref, owned, ownedId }], twoHanded: boolean,
//             notes: [Reason], weaponRow: int|null, weaponFill: boolean, usedSets: [setId] }
// With explain false, SlotBank carries pick and reason only; skipped, details, warnings, switches and
// alternative are empty. The picks are identical for both values of explain.
```

```js
// src/shared/setup/inventory.js
export function buildClassIndex(consumableClasses, index) // → ClassIndex (holds Maps)
// ClassIndex { classOf(itemId) → classId|null, members(classId) → [{ ids: [int], pages: [string], all: boolean }],
//              text(classId) → string, placeholder(templateName) → classId|null,
//              fallbacks(classId) → [{ to, warn, onlyIds: [int]|null }], unblighted(page) → page|null }
export function annotateInventory(grid, variant, ctx, mode) // → InventoryResult (§4)
export function supplyGaps(variant, ctx) // → [Reason]  SUPPLY_MISSING reasons for readiness (§13.3)

// src/shared/setup/recommended.js
export function recommendedSlots(variant, ctx) // → { [gearSlot]: SlotRecommended } (§4)
```

```js
// src/shared/setup/buildSetup.js
export function createSetupContext(input) // → SetupContext (holds Maps; main process only)
// input: { account, index, groups, conditionIndex, classIndex, weaponOrder, staffOrder, sets (resolved item sets),
//          prices: { [id]: { high, low } }|null, monsters: [MonsterRow] (every row of the dataset, or []) }
// SetupContext adds: ownership, reqCtx, and monstersOf(activity) → the rows that activity.monsters names.
// It is built once per account revision and dataset revision.

export function summariseVariants(activity, ctx, taskCtx) // → [VariantSummary], in wiki order
// taskCtx: { onTask: true|false|'unknown', taskName: string|null }
// VariantSummary { id, kind: 'table'|'example', label, tabLabel, style, special: boolean,
//                  requires: [{ text, status: 'met'|'unmet'|'unknown' }],
//                  coverage: number|null, filled: int|null, listed: int|null,
//                  weapon: { name, wikiRow: int|null } | null, isDefault: boolean }
// coverage, filled, listed and weapon are null for kind 'example' and when the bank is unknown.

export function defaultVariantId(activity, summaries, account) // → { variantId, by: 'default'|'user' } | null
export function buildSetup(activity, variantId, mode, ctx, taskCtx) // → SetupResult
export function checkSetup(result, ctx) // → [string] violations of §8.3 step 10 and §18.3; [] when sound
```

Shapes that cross IPC (they refine §4; names not listed are as in §4):

```js
// RefView { wikiName, kind: 'item'|'group'|'text', id: int|null, image: string|null }      id is the display id
// SetupResult {
//   activityId, variantId, mode: 'bank'|'recommended',
//   context: { onTask: true|false|'unknown', taskName: string|null, bankKnown: boolean, bankAt: ms|null, bankSource: string|null },
//   variantReason: Reason,
//   slots: { [slot]: SlotBank } | { [gearSlot]: SlotRecommended },   {} for a variant of kind 'example' and for bank mode with an unknown bank
//   special: [{ ref: RefView, owned: boolean, ownedId: int|null }],
//   loadouts: [{ label, source, worn: { [slot]: { ref: RefView, owned: boolean, ownedId: int|null, qty: int|null } } }],
//   inventories: [InventoryResult],      every wiki inventory of the variant, in page order; [] when it has none
//   blockers: [Reason], notes: [Reason]
// }
// SlotBank {
//   pick: { itemId, name, image, ownedId, ownedVariant, wikiRow: int|null, wikiTier: int|null, rows: int|null } | null,
//   reason: Reason, details: [Reason], warnings: [Reason],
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
// InventoryResult {
//   label, source: 'wiki',
//   cells: [ { raw, ref: RefView|null, cls: string|null, qty: int|null, noted: boolean,
//              need: int, have: int, status, chosen: RefView|null, reason: Reason,
//              warning: Reason|null } | null ],      length 28
//   overflow: [same cell shape],
//   lines: [{ ref: RefView|null, clsText: string|null, need: int, have: int, status, reason: Reason }],
//   runePouch: { runes: [{ ref: RefView, need: int, have: int }], pouchFound: 'rune'|'divine'|false, reason: Reason } | null
// }
// status: 'owned'|'partial'|'otherDose'|'substitute'|'placeholder'|'missing'|'unresolved'
```

### 5.11 Datasets (task 8)

```js
// src/main/wiki/index.js
// A definition is { ttlMs, load(http, { previous }) }. previous is the value of the last good copy, or null.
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
export const WIKI_API = 'https://oldschool.runescape.wiki/api.php'
export function bucketUrl(query)                               // → URL of one action=bucket request
export async function bucketAll(http, select, { pageSize = 5000, maxPages = 8 } = {})
// select: (limit, offset) → the bucket query string. Requests pages one after another until a page is
// shorter than pageSize. Throws when an answer has an `error` field or no `bucket` array. → raw rows.
export function pagesUrl(titles, { content })                  // → URL of one action=query request, at most 50 titles
export async function fetchPages(http, titles, { content })
// → Map<requestedTitle, { title, revid: int|null, timestamp: string|null, content: string|null, missing: boolean }>
// Batches of 50, one request after another. Maps `normalized` and `redirects` back to the requested title.
```

Dataset values:

```js
// 'gear-tables'
// { pages: { [title]: { title, revid: int|null, timestamp: string|null, content: string|null,
//                       tables: [{ style, slots: { [bucketSlot]: [cellHtml] } }],
//                       checkedAt: ms, stale: boolean, aligned: boolean } },
//   order: [title] }
//   aligned true:  content and tables passed alignTables() together.
//   stale true:    a newer revision or newer bucket rows exist that did not align; this is the last good pair.
//   aligned false: content is null and tables are the newest bucket rows.

// 'item-index'            { rows: [ItemRow], stats: { raw, noId, nonNumeric } }                       (5.5)
// 'monsters'              { rows: [MonsterRow], categories: [string], attributesFrom: 'bucket'|'dpsCalc'|null }
//   MonsterRow { page, sub, name, ids: [int], combatLevel: int|null, slayerLevel: int|null, slayerXp: number|null,
//                categories: [string], assignedBy: [string], attributes: [string]|null, isDefault: boolean }
// 'boss-pages'            { boss: { revid, timestamp, content }, ladder: { revid, timestamp, content } }
// 'money-making'          { [pageName]: number }          gp per hour, the bucket's `value`
// 'combat-achievements'   { tasks: [{ name, tier, monster }] }
```

```js
// src/shared/bosses/monsters.js
export function normaliseMonsterRows(rawBucketRows) // → { rows: [MonsterRow], categories: [string] }   (§11.1)
export function mergeAttributes(rows, dpsCalcMonsters) // → rows with attributes filled by name and version
```

### 5.12 Boss catalogue and readiness (tasks 13 to 15)

```js
// src/shared/bosses/bossPage.js
export function parseBossPage(wikitext)
// → [{ names: [string], section: string, lines: [string], hard: [Req] }]
// Item requirements come as { t: 'item', anyOf: [], names } and a first-time item as
// { t: 'any', of: [{ t: 'kc', boss: '$self', n: 1 }, item] }; the catalogue fills ids and the boss key.
// Only tables that have a Requirements column yield rows with lines; other tables yield rows with lines [].

// src/shared/bosses/ladder.js
export function parseLadder(wikitext)
// → [{ tier: 'Easy'|'Medium'|'Hard'|'Elite'|'Master'|'Grandmaster', names: [string], label: string,
//      levelGroups: [[[{ skill, level }]]],     blocks → alternatives → levels
//      quests: [string] }]

// src/shared/bosses/onTask.js
export function bossOnTask(entry, slayerValue) // → { onTask: true|false|'unknown', taskName: string|null }   (§11.4)

// src/shared/bosses/catalogue.js
export function buildCatalogue({ bossKeys, pages, monsters, bossPage, ladder, moneyMaking, combatAchievements, env })
// pages: (title) → ParsedPage|null. monsters: MonsterRow[]|null. bossPage / ladder: parser outputs or null.
// moneyMaking: { [page]: number }|null. combatAchievements: [{ name, tier, monster }]|null. env: as buildActivity.
// → { bosses: [BossEntry], problems: [string] }
// BossEntry { key, name, hiscores, rlKey, wikiPage, strategyPage,
//             activity: Activity|null,                    null when no page of the boss has a gear table or a loadout
//             monsters: [MonsterRow], categories: [string] (without 'Bosses'), slayerTaskName,
//             tier: string|null,
//             hard: [Req]|null,                           null when the boss-pages dataset is missing
//             soft: [[[{ skill, level }]]],               ladder levelGroups; [] when it has none
//             caTasks: [{ name, tier }], guide: { gpPerHour, page }|null }

// src/shared/bosses/readiness.js
export function buildReadiness(entry, ctx, summaries) // → ReadinessResult (§4)
// ctx: SetupContext plus { taskCtx }. summaries: summariseVariants(entry.activity, …) or null.
export function sortReadiness(rows) // → rows ordered by state, tier, name (§13.4)
// ReadinessResult.hard items: { req, status, reason }. soft items: { skill, have, recommended, status: 'met'|'short'|'unknown' }.
// ReadinessResult.gear: { variantId, variant (label), coverage, filled, listed, weapon: { name, wikiRow }|null, gaps: [Reason] } | null
// ReadinessResult.experience: { kc: number|null, pb: number|null, ca: { done, total }|null, reason: Reason }
// ReadinessResult.guide: { gpPerHour, page, reason: Reason } | null
```

### 5.13 Engines, IPC, preload (task 16)

```js
// src/main/engines.js
export function createEngines({ datasets, store, settings, tables, yieldImpl })
// yieldImpl: () → Promise, resolves on a later turn of the event loop (default: a setImmediate promise)
// → { bank, bosses, setup, chooseVariant, warm, selfCheck }

// bosses(accountId) → BossListView | null (no such account)
// BossListView {
//   accountId, mode: 'bank'|'recommended',
//   bank: { known: boolean, at: ms|null, source: string|null },
//   missing: [datasetName],            datasets with no copy at all
//   dataAt: { [datasetName]: ms|null },
//   rows: [BossRow],                   sorted by sortReadiness
//   errors: int                        bosses left out because building their row threw
// }
// BossRow = ReadinessResult plus { key, name, wikiPage, strategyPage, activityId, hasSetup: boolean }

// setup(accountId, { activityId, variantId, onTask }) → SetupView | null (no such account or activity)
// SetupView {
//   accountId,
//   activity: { id, kind, title, pages: [{ title, role, revid, checkedAt, stale }] },
//   mode,
//   variants: [VariantSummary],        wiki order
//   chosen: { variantId, by: 'default'|'user' } | null,
//   result: SetupResult | null,        null when a dataset the setup needs is missing
//   extras: [InventoryResult],         "Other wiki setups on this page"
//   unusable: [itemId],                account.manual.unusable
//   missing: [datasetName]
// }

// chooseVariant(accountId, activityId, variantId) → Promise<boolean>   true when the activity has the variant and
//                                                                      manual.variantChoice[activityId] was stored
// warm() → Promise     builds the dataset-only caches in the background; never rejects
// selfCheck(accountId) → Promise<[string]>   builds every setup of every boss in both modes and returns checkSetup problems
```

```js
// src/main/ipc.js — CHANNELS gains
//   bossesList:  'gs:bosses:list'      no argument            → BossListView | null (no active account)
//   setupGet:    'gs:setup:get'        { activityId, variantId: string|null, onTask: boolean }  → SetupView | null
//   setupChoose: 'gs:setup:choose'     { activityId, variantId }                                → true | false
// Argument checks: activityId is a string matching /^boss:[a-z0-9-]{1,80}$/; variantId is null or a
// string of 1..200 characters; onTask is a boolean. Anything else throws a TypeError naming the channel.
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

// View module shape (unchanged, plus one optional member):
//   { id, title, reloadOn?, load(api, state), render(data, state), actions, inputs, smoke?(getContext) }

// src/renderer/components/reasonLine.js
export function reasonLine(reason, now)      // → markup: sentence, provenance tag, severity class
export function reasonList(reasons, now)     // → markup, '' for an empty list

// src/renderer/components/inventoryGrid.js
export function inventoryGrid(inventory, now) // → markup: 4 by 7 grid in wiki order, overflow, lines, rune pouch

// src/renderer/components/setupPanel.js
export function setupPanel(view, state)       // → markup for one SetupView
// state: { now, expanded?: { [slot]: boolean }, inventoryTab?: int, onTask?: boolean }
export function slotRow(slot, slotResult, state) // → markup of one slot row, bank mode; id 'setup-slot-<slot>'
// Actions and inputs the panel's markup names (the hosting view defines them):
//   data-action: 'setup-mode' (data-mode), 'setup-variant' (data-variant), 'setup-toggle' (data-slot),
//                'setup-unusable' (data-item), 'setup-inventory' (data-index), 'setup-on-task', 'open-external'
```

```js
// src/renderer/views/bosses.js
export function filterRows(rows, filter) // → rows; filter: { state?: string, tier?: string, noKills?: boolean }
export default {
  id: 'bosses', title: 'Bosses', reloadOn: ['data-status'],
  load(api, state),
  // → { list: BossListView|null, setup: SetupView|null }   setup is loaded only while state.open is set
  render(data, state),
  // state: { now, open?: bossKey, variant?: { [bossKey]: variantId }, onTask?: { [bossKey]: true },
  //          expanded?, inventoryTab?, filter?: { state, tier, noKills } }
  actions: { 'open-boss', 'close-boss', 'setup-mode', 'setup-variant', 'setup-toggle', 'setup-unusable',
             'setup-inventory', 'setup-on-task' },
  inputs: { 'boss-state', 'boss-tier', 'boss-no-kills' },
  smoke(getContext),
};

// src/renderer/views/settings.js — gains the actions 'setup-mode-bank', 'setup-mode-recommended' and
// 'clear-unusable'; its load() result gains unusableCount: int|null (null without an active account).
```

---

## 6. Review Focus

The failure modes most likely to bite a user of this stage. Each is pinned to the task that must test it, by the name of the test.

| # | Failure | Task | Test that must exist |
| --- | --- | --- | --- |
| R1 | A Slayer helmet or Black mask is picked while the account is not on a matching task, including the 66 entries the wiki leaves unmarked. | 11 | `select: Zulrah off task skips the Slayer helmet (i) in row 1 and picks it on a Zulrah task`; invariant 7 in `invariants.test.js` |
| R2 | A two-handed weapon is picked together with a shield. | 11 | invariant 2; `select: a two-handed pick empties the shield slot` |
| R3 | An unresolved wiki name counts as found. | 4, 11 | `resolveName: a name that matches nothing is kind text with no ids`; `select: a text ref is never a candidate` |
| R4 | A broken copy is picked, or an uncharged copy is picked without a warning. | 4, 11 | `ownership: a broken Dharok's platebody is found as broken, read before aliasing`; `select: an uncharged pick carries VARIANT_UNCHARGED`; invariant 9 |
| R5 | A wiki page changed shape: tables and bucket rows no longer line up. | 7, 8 | `parsePage: mismatched counts give bucketMismatch and bucket-only tables`; `gear-tables: a page that stops aligning keeps its last good pair and is marked stale` |
| R6 | The bank is unknown and the app shows empty slots as if nothing was found. | 12, 15, 18 | `buildSetup: no bank section gives BANK_UNKNOWN, no slots, and Recommended still builds`; `readiness: unknown bank gives gear null and no gear caution`; `bosses view: bank unknown shows the switch to Recommended` |
| R7 | Equipment or item-index data is missing on a first offline start. | 4, 16, 18 | `index: built without item rows it is partial and resolves equipment names`; `engines: bosses() without gear-tables lists every boss with hasSetup false and names the missing datasets`; fresh smoke pass |
| R8 | A hostile string from wiki text reaches the page unescaped. | 6, 17, 18 | `plainText: tags in a footnote do not survive as tags`; `setupPanel: hostile note, label, item name and raw cell are escaped`; `bosses view: hostile boss name and requirement text are escaped` |
| R9 | A boss with no gear table breaks the list or the detail. | 15, 16, 18 | `catalogue: Bryophyta has activity null`; `engines: setup() for a boss without activity answers result null`; `bosses view: a row without a setup has no setup button` |
| R10 | An inventory that cannot be paired is attached to a gear table anyway. | 7 | `parsePage: Dagannoth Kings — four inventories whose labels match no table go to extras`; `parsePage: an unpaired inventory is never attached` |
| R11 | Ammunition does not fit the weapon, or a blowpipe is picked for a crossbow setup. | 10, 11 | `labelHint: Vorkath "Ranged (crossbow)"`; `golden: Vorkath mid bank picks Rune crossbow, Anti-dragon shield, Ruby bolts (e)`; invariant 3 |
| R12 | A Void, crystal, Dharok or Shayzien piece is picked without its full set. | 9, 11 | `setStatus: void without a helm of the variant's class is incomplete`; invariant 8 |
| R13 | The list says "ready" with gear while the detail shows a `FILL_STAT` weapon (list and detail disagree). | 11, 15 | `summariseVariants and buildSetup pick the same items`; `readiness: GEAR_GAP when the default variant's weapon is a fill` |
| R14 | An item in the wrong slot list (Dragon dart in an ammo list, Eye of Ayak in a shield list) is worn there. | 9, 11 | `activity: Inferno — the dart in the ammo list has slotOk false`; `golden: Doom of Mokhaiotl — wrong-slot items are never picked` |
| R15 | A sentence is composed outside the catalogue, or shows an unfilled `{param}`. | 2, 11, 12 | `reasons: every code renders without braces`; invariants 5 and 6; `no source file contains "you do not own"` |
| R16 | A quest the account has under another spelling is reported as missing. | 2 | `findQuestState: "Desert Treasure II" matches "Desert Treasure II - The Fallen Empire"`; `evaluateReq: a quest the section does not list is unknown, not unmet` |
| R17 | A hiscores boss has no catalogue row, so it silently vanishes from the list. | 14 | `boss-keys: every hiscores activity from "Abyssal Sire" on has exactly one row` |
| R18 | Selection for 71 bosses freezes the window. | 16, 19 | `engines: bosses() yields between bosses`; `engines: a second call with the same revisions rebuilds nothing`; dry-run budget |
| R19 | A stale wiki price or a missing price is shown as 0, or a set total is shown. | 12, 17 | `recommended: an item without a price has price null, never 0`; `setupPanel: Recommended shows no total` |
| R20 | The user's variant choice or "I can't use this" mark is lost or leaks to another account. | 1, 16 | `accountStore: setManual keeps variantChoice per account`; `engines: chooseVariant merges into the stored map` |

---

## 7. Tasks

Nineteen tasks, in an order where each needs only earlier ones. The rule "one sitting, at most about eight source files, no mix of data curation and logic" decided the cuts; that is why there are more than sixteen. Tasks 9 to 12 build closely on each other, and so do 13 to 15.

Every task ends with the same three checks, not repeated below:

```
npm test            → every test file passes; the count only rises
npm run smoke       → SMOKE OK
git status --short  → clean after the commit
```

`npm run package` is run in tasks 16, 18 and 19, where the bundle changes shape.

In the test lists, **mid**, **early** and **late** are the three banks of §18.2 (`test/fixtures/setup/banks.json`), and a page name is the golden page of that title.

---

### Task 1 — Stage 1 extensions (§17)

**Files**
- Modify: `src/shared/account.js`, `src/main/sync/exporter.js`, `src/main/sync/runeliteConfig.js`, `src/main/sync/accountStore.js`, `src/main/settings.js`, `src/shared/items/owned.js`, `src/renderer/views/account.js`, `src/renderer/views/bank.js`
- Fixture: `test/fixtures/exporter-logged-in.json` (add the fields below, with invented values)
- Test: `test/shared/account.test.js`, `test/main/sync/exporter.test.js`, `test/main/sync/runeliteConfig.test.js`, `test/main/sync/accountStore.test.js`, `test/main/sync/hiscores.test.js`, `test/main/settings.test.js`, `test/shared/items/owned.test.js`, `test/renderer/views/account.test.js`, `test/renderer/views/bank.test.js`, `test/renderer/views/samples.js`, `test/main/ipc.test.js` (the `SETTINGS` constant)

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
8. (§17.5) `buildOwnedPool` reads the `storage` section as a fourth location, `'storage'`. `complete` is unchanged. The Bank view labels the location "Storage".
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
- `hiscores: keeps Collections Logged when ranked` (build the row inline if the fixture's is unranked).
- `account view: shows the collection-log total with its sentence` and `… says nothing about the collection log when the activity is unknown`.
- `bank view: tags an item kept in storage`.

**Acceptance.** The three checks. `grep -rn "slayerAutoOpen" src` finds only `src/main/settings.js`.

**Commit.** `feat: extend the account model for the Setup Advisor`

---

### Task 2 — Reason catalogue and requirement evaluator

**Files**
- Create: `src/shared/setup/reasons.js`, `src/shared/requirements/evaluate.js`, `src/shared/sources.js`
- Modify: `src/shared/format.js`, `src/renderer/components/freshnessChip.js` (imports `sourceLabel` from `src/shared/sources.js` and keeps exporting it)
- Test: `test/shared/setup/reasons.test.js`, `test/shared/requirements/evaluate.test.js`, `test/shared/sources.test.js`, `test/shared/format.test.js`

**Interfaces**
- Consumes: `SKILL_KEYS`, `xpForLevel` (`src/shared/skills.js`), `combatLevel` (`src/shared/combat.js`), `sectionValue` (`src/shared/account.js`), `formatGp`, `formatNumber`.
- Produces: contracts 5.2, 5.3, 5.4.

**Behaviour — reasons (§9)**
1. The catalogue holds every code of §9.1 to §9.8, including those only later stages emit. Provenance and severity are the table columns. `FILL_DPS` is listed but `reason('FILL_DPS')` throws.
2. Sentences are copied from §9 word for word, including the typographic quotes “ ” in `SKIP_CONDITION`, `INV_UNRESOLVED` and `SLAYER_UNKNOWN_TASK`. Variants are chosen by the parameter named in 5.3 (`basis`, `why`, `strength`, `state`, `rule`, `kind`, `status`, `found`) and by the presence of optional parameters (`betterNotFound`, `price`, `pb`, `have`).
3. `reasonSentence` fills parameters as plain text. It formats: lists with ", "; `BANK_AGE.at` as `formatDuration(now - at)` and `source` as `sourceLabel(source)`; `PAGE_STALE.at` with `formatDay`; `INV_MISSING.price` and `GP_GUIDE.gp` with `formatGp`; `EXPERIENCE.kc` with `formatNumber` and `pb` with `formatSeconds`. It never escapes and never returns markup: escaping is the `html` tag's job.
4. `checkReason` reports: unknown code, missing required parameter, unlisted parameter, provenance or severity that differs from the catalogue, a sentence that still contains `{` or `}`, a sentence that contains "you do not own" or "you don't own".
5. `formatDuration`: under 60 s `<1 min`; under 60 min `N min`; under 24 h `N h`; else `N d`; floors. A negative age is `<1 min`.

**Behaviour — requirements (base §9.1, D10, D16)**
6. Leaf rules. `unknown` whenever the needed section is missing.
   - `skill`: the level from the `skills` section. Level known and high enough → `met`; known and lower → `unmet`; the skill or the section absent → `unknown`.
   - `combat`: `combatLevel` of the seven skills; `null` → `unknown`.
   - `quest`: `findQuestState`. `completed` is met by `FINISHED`; `started` by `IN_PROGRESS` or `FINISHED`. A state found and lower → `unmet`. No state found → `unknown`.
   - `diary`: `findDiary`, then the tier's boolean. Area not found → `unknown`.
   - `kc`: `ctx.kcOf(boss)`; `null` → `unknown`.
   - `item`: `ctx.counts` `null` → `unknown`; any id with a quantity above 0 → `met`; else `unmet`. A requirement whose `anyOf` is empty → `unknown`.
   - `gp`: coins (995) plus 1,000 per platinum token (13204) from `ctx.counts`.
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
- `reasons: every code renders without braces` — an `it.each` with one row per sentence variant of §9, each row `[code, params, expected sentence]`, expected strings typed from §9. It must include at least:
  - `WIKI_TOP`, `{}` → `The wiki's first choice for this slot.`
  - `WIKI_RANK`, `{ row: 3, of: 5, tier: 2, betterNotFound: ['Torva full helm', 'Neitiznot faceguard'] }` → `Wiki choice 3 of 5 for this slot. Not found in your synced bank: Torva full helm, Neitiznot faceguard. It is preference 2 within that row.`
  - `WIKI_RANK`, `{ row: 2, of: 5, tier: 1 }` → `Wiki choice 2 of 5 for this slot.`
  - `KEEP_EMPTY`, `{ why: 'twoHanded', weapon: 'Toxic blowpipe' }` → `Empty: Toxic blowpipe is two-handed.`
  - `SKIP_NOT_ON_TASK` in its three states.
  - `BANK_AGE`, `{ source: 'questhelper', at: NOW - 3 h }` with `now: NOW` → `Bank data: Quest Helper (last logout), 3 h old.`
  - `INV_MISSING`, `{ item: 'Shark', price: 1250000 }` → `Shark was not found in your synced bank. Grand Exchange price: about 1.25M.` and without a price the first sentence alone.
  - `EXPERIENCE`, `{ kc: 212, pb: 139.2 }` → `Kill count 212. Best time 2:19.2.`
  - `MISSING_REQUIRED` in both strengths, `REQ_MISSING` with and without `have`, `KIT_ITEM` for both values of `found`.
- `reasons: reason() rejects an unknown code, a missing parameter, an empty list and an unlisted parameter`.
- `reasons: reason('FILL_DPS') throws`.
- `reasons: MISSING_REQUIRED blocks only when required`.
- `reasons: a parameter is inserted as plain text` — `NOTE_WIKI` with the `HOSTILE` string of `samples.js` → the sentence contains the string unchanged.
- `reasons: checkReason accepts what reason() builds and reports a tampered reason`.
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
- `evaluateReq: item is unknown without a bank, met when any id is held, unmet otherwise`.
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
- Consumes: the saved data of section 2.
- Produces:

```js
// scripts/data/saved.mjs
export function savedRoot(argv)   // → the value after --saved; throws with a usage line when absent
export function loadSaved(root)
// → { pages: Map<title, { title, timestamp, content }>,          155 pages
//     bucketRows: [{ page_name, page_name_sub, json }],          477, from critic-9c41/receq.json
//     itemRows, monsterRows, equipment, aliases, mapping, latest, dpsMonsters,
//     bossWikitext, ladderWikitext, moneyMaking, combatAchievements, quests: [string],
//     banks, itemSetPage: { title, revid, content } }
// Throws an Error naming the path when a file is missing.

// test/shared/setup/data.js   (later tasks add builders to this file; names listed in each task)
export const GOLDEN            // the 12 page titles of §18.1
export function rawPage(title) // → { title, revid, timestamp, content }
export function rawBucketRows(title)   // → raw rows; all 53 without an argument
export function weaponLists()  // → [{ page_name, style, weapon: [cell], '2h': [cell] }]
export function rawItemRows(), equipment(), aliases(), rawMapping(), rawLatest(), rawMonsterRows()
export function bossWikitext(), ladderWikitext(), rawMoneyMaking(), rawCombatAchievements(), questNames()
export function bank(name)     // → [{ id, qty }] for 'early' | 'mid' | 'late'
export function accountWith({ bank, inventory, equipment, skills, quests, slayer, ca, activities, manual })
// → an Account named 'Test Main' with the given section values (a missing key = a missing section),
//   every section dated FIXTURE_NOW - 3 h with source 'exporter'
export const FIXTURE_NOW       // Date.UTC(2026, 9, 13, 12, 0, 0)
```

**Behaviour**
1. `saved.mjs` is the only file that knows the paths of section 2. It reads; it never writes.
2. Golden pages: the 12 titles of §18.1. Each is written whole to `test/fixtures/setup/pages/<slug>.json` as `{ title, revid: null, timestamp, content }`, where slug is the title in lower case with every run of characters outside `a-z0-9` turned into `-`.
3. `bucket-rows.json`: the raw bucket rows of the 12 pages, in bucket order, one row per line.
4. `weapon-lists.json`: one entry per bucket row that has a `weapon` or `2h` list (435), `{ page_name, style, weapon, "2h" }`. Each cell is reduced: every item token is kept as `[[File:<F>|link=<L>]]`, the text between tokens is kept, strip markers and all tags except `<br>` are removed. The reduction must not change which names a cell holds or how they are separated; task 6 adds the test that proves it.
5. Names to keep. Collected in lower case with `_` as a space and a `#anchor` cut off:
   a. every `link=` target and every plain `[[Target|` link in the bucket cells of the 12 pages;
   b. every `link=` target of `weapon-lists.json`;
   c. in the wikitext of the 12 pages, every parameter value of `{{Inventory}}`, `{{Equipment}}`, `{{Rune pouch}}` and `{{Loadout}}`, cut at the first `;` or `\`, and every positional value of a `{{MinPrice}}` inside them;
   d. the names in `scripts/fixtures/setup-extra-names.json` (`{ "names": [...], "ids": [...] }`). Task 3 fills it with: Abyssal whip, Shark, Coins, Knife, Prayer potion, Super restore, Sanfew serum, Manta ray, Tuna potato, Anglerfish, Dark crab, Bluefin, Ring of suffering (ri), Ranging cape(t), Dragon dagger(p++), Trouver parchment, Dharok's armour set, Rune pouch, Divine rune pouch. Later tasks append and re-run the cutter.
6. `item-rows.json`: every raw `infobox_item` row whose `item_name` or `page_name` is a kept name, every other row of the same `page_name`, and every row that holds a bank id or an id of the extra list. Raw shape, one row per line.
7. `equipment.json`: every `equipment.json` row whose id is in a kept item row or a bank, and every row that shares its `name` with one of those (so all versions of an item are present). `aliases.json`: every alias whose key or target is a kept equipment id; a target that has a row is added to `equipment.json`.
8. `mapping.json` and `latest.json`: the rows of the kept ids, in the API's shape (`latest.json` is `{ "data": { … } }`).
9. `monster-rows.json`: the raw `infobox_monster` rows of the pages in a constant `MONSTER_PAGES` of the cutter: Vorkath, Zulrah, K'ril Tsutsaroth, Dagannoth Prime, Dagannoth Rex, Dagannoth Supreme, TzKal-Zuk, TzTok-Jad, Doom of Mokhaiotl, Sol Heredit, Yama, Great Olm, Bryophyta, Obor, Dusk, Dawn, Kraken, Cave kraken, Abyssal Sire, Abyssal demon, Blue dragon, Gargoyle. The saved bucket has no `attribute` field, so the cutter adds `attribute` to each row from `tools_monsters.json` by name and version, and the README says so.
10. `boss.wiki.txt` and `ladder.wiki.txt`: whole. `money-making.json`: rows reduced to `{ page_name, value }`, all 642. `combat-achievements.json`: all 655 rows reduced to `{ name, tier, monster, id }`. `quests.json`: the 232 quest names. `banks.json`: the three banks as saved.
11. `README.md`: what each file is, the fetch dates (page timestamps; buckets 2026-10-12 and 2026-10-13), "Content from the OSRS Wiki, CC BY-NC-SA 3.0", the command that re-cuts, and the note of rule 9.
12. The cutter is deterministic: rows in a stable order, running it twice changes no byte. It prints one line of counts per file and the total size.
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
- `fixtures: the three banks have the sizes of the saved file` — pin the three item counts read from `banks.json`.
- `fixtures: the folder stays under 2.5 MB`.
- `data.js: accountWith leaves out the sections it was not given`.

**Acceptance.** `node scripts/fixtures/cut-setup-fixtures.mjs --saved "<SAVED>"` prints its counts and exits 0; a second run leaves `git status` unchanged. The three checks.

**Commit.** `test: add golden pages, banks and dataset slices as fixtures`

---

### Task 4 — Wiki item index, name resolution and ownership

**Files**
- Create: `src/shared/items/wikiIndex.js`, `src/shared/items/ownership.js`
- Modify: `test/shared/setup/data.js` (adds `itemRows()`, `index()`, `ownershipOf(account)`)
- Test: `test/shared/items/wikiIndex.test.js`, `test/shared/items/ownership.test.js`

**Interfaces**
- Consumes: `ownedCounts` (task 1); fixtures (task 3).
- Produces: contract 5.5.

**Behaviour**
1. (§6.1) `normaliseItemRows`: `item_id` values that are not all digits are dropped and counted in `nonNumeric`; a row left without an id is dropped and counted in `noId`; all ids of a row are kept. `anchor` is `version_anchor` or `null`; `isDefault` is `default_version === true`; `tradeable` is the boolean or `null`.
2. (§6.1) An id claimed by more than one row goes to the row with `isDefault`, else to the first by `sub`; each such id counts once in `collisions`.
3. (§6.1) `idsOfName` and `idsOfPage` are one-to-many on purpose and compare in lower case. A dose row is one whose `anchor` matches `^\d+ dose$`; `dose(id)` is that number.
4. (§6.2 step 4) `family(id)`: every id of the id's page, plus every id that the alias map sends to one of those, directly or through a chain of at most 8 hops.
5. (§3.3 failure) Without `itemRows` the index is `partial`: names come from `equipment.json` (every version of a name) and from the mapping; a "page" is then a name.
6. (§6.3) `equipmentRow(id)` never follows an alias. `equipmentFor(id)` does. Variant class is read with `equipmentRow`.
7. (§6.4) `resolveGroups`: `members` → every equipment id whose name equals a member, whatever its version; `rule` → every row whose name ends with `nameEndsWith` and whose version is in `versions`; `bySlot` → the list for the table slot, and for a slot the group has no list for, no ids. Each of a group's `names` is a key, in lower case, with its `#anchor` when it has one. A member that matches no row, and a rule that matches none, are `problems`.
8. (§6.2) `resolveName`:
   1. Normalise: `_` to space, trim, collapse spaces. Split off `#anchor`.
   2. Look the name with its anchor up in the groups, then without. A hit returns `kind: 'group'` with `ids(tableSlot)`; `displayId` is the first id.
   3. Otherwise `idsOfName`; if empty, `idsOfPage`. With an anchor and a page match, keep only rows whose `anchor` equals it (case-insensitive), if any do. These are `exactIds`.
   4. `itemIds` is the union of `family(id)` over `exactIds`.
   5. Any id → `kind: 'item'`, `displayId` the display id of the first matched row's page. None → `kind: 'text'`, `itemIds: []`, `displayId: null`.
   6. `slotOk`: `true` for `tableSlot` `null` and `'special'`; otherwise `true` when at least one of `itemIds` has an `equipmentFor` row whose slot is the table slot (`'twoHanded'` counts as `'weapon'`). A `text` ref has `slotOk: false`.
   Wiki names are never compared with `equipment.json` names.
9. (D11) `resolveItemSets` resolves the set name with `idsOfName` and each piece to `displayId` of its page; a set or piece that does not resolve leaves the set out. `expandItemSets` adds, for every held set item, its quantity to each piece and records `viaSet`.
10. (§6.3) `variantClass`: version `Broken` or `0` → `broken`; `Uncharged`, `Empty`, `Inactive`, `Unlit` → `uncharged`; `25`, `50`, `75`, `100` → `degraded`; anything else, `Locked` and `''` included, and a missing row → `usable`.
11. (§6.3) `createOwnership`: `bankKnown` is true only when the account has a bank section. Counts are `ownedCounts` after set expansion. `find(ref)` follows the order of 5.5 and returns `null` when nothing of `ref.itemIds` is held. `marked(id)` is true when the id or any id of its family is in `manual.unusable`; a marked item is still returned by `find`, with `marked: true`, so the caller can say why it was passed over.

**Tests to write first**
- `normaliseItemRows: drops non-numeric ids and rows without an id` — inline rows with `N/A`, `hist22722`, two ids, no id → counts.
- `index: the anchors resolve` — `nameOf(4151) === 'Abyssal whip'`, `idsOfName('shark')` contains 385, `idsOfName('Prayer potion(4)')` contains 2434.
- `index: a page holds every dose` — `idsOfPage('prayer potion')` contains 2434, 139, 141, 143; `dose(139) === 3`.
- `index: a name shared by several pages gives every id` — `idsOfName('coins')` contains 995 and at least one other id.
- `index: family adds aliased ids, through a chain` — inline data: alias `30 → 20`, `20 → 10`, page of 10 → `family(10)` contains 20 and 30.
- `index: collisions keep the default version` — inline.
- `index: built without item rows it is partial and resolves equipment names` — `partial === true`, `idsOfName('abyssal whip')` contains 4151.
- `index: equipmentRow does not follow aliases, equipmentFor does` — id 4896 (Dharok's platebody, version `0`, aliased to 4720): `equipmentRow(4896).version === '0'`.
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
- `ownership: prefers usable over uncharged over broken, then the higher quantity, then the lower id`.
- `ownership: a marked item is found with marked true` — `manual.unusable: [4151]`.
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
   - `wiki-groups.json`: the 29 rows of §6.4, with every spelling in `names`. "Six gods" is written out as Ancient, Armadyl, Bandos, Guthix, Saradomin, Zamorak. The two Cape of Accomplishment rows use `rule` (`nameEndsWith: " cape"`, versions `["Trimmed"]` and `["Trimmed", "Untrimmed"]`). "Barrows equipment" and "Rune god armour" use `bySlot`.
   - `item-conditions.json`: rows 1 to 8 of §7.1 and the four sets of §7.2. Rows 1 and 2 have `withAliases: true` and the effect texts `melee: "On your Slayer task this gives 16.67% accuracy and damage with melee."` and `rangedMagicImbued: "On your Slayer task this gives 15% accuracy and damage with Ranged and Magic."`. Every other row has `effect: null`. The `void` set's helm piece uses `byClass`; `crystal` has `withWeapon: ["Bow of faerdhinen", "Crystal bow"]`.
   - `variant-rules.json`: the ten special words of §8.2 in lower case; one `requires` rule with the words barrage, burst, ancient and `{ t: 'quest', quest: 'Desert Treasure I', state: 'completed' }`.
   - `powered-staff-order.json`: the six ranks of §8.5; `wildernessFirst`: Thammaron's sceptre, Accursed sceptre.
   - `consumable-classes.json`: the ten classes of §10.4 in the order given, members in the order given. "Super attack with Super strength" is `{ pages: ["Super attack", "Super strength"], all: true }`. `fallbacks`: `superAntifire → antifire` with `warn: 'INV_NEEDS_SHIELD'`; `antifire → superAntifire`; `antivenom → antipoison` with `onlyMembers: ["Antidote++"]`.
2. Names are the names the data uses. Where the amendment's spelling differs from `equipment.json` or the item page (for example "Trident of the Seas" is `Trident of the seas`), the data's spelling goes into the file. The validator is what finds these.
3. Every row's `source` is `https://oldschool.runescape.wiki/w/<Page_with_underscores>` of the page the amendment names.
4. `build-item-sets.mjs --saved <dir>` reads the saved `Item set` page. Between the heading `==Sets==` and the next level-2 heading, a table row's set is its first `{{plinkt|X}}` and its pieces are every `{{GEP|Y}}` of the row other than X. A row whose set or any piece does not resolve through the full item index is skipped and printed. Output is sorted by set name; `generatedAt` is the page's revision date.
5. `validate.js` (pure):
   - groups: no spelling appears in two groups (case-insensitive); exactly one of `members`, `rule`, `bySlot`; every member has an equipment row; a rule matches at least one row; `bySlot` keys are among head, body, legs, shield.
   - conditions: row ids are 1 to 8, unique; every item has an equipment row; condition shapes are valid; the set ids are exactly `void`, `crystal`, `dharok`, `shayzien5`; every piece name and `withWeapon` name has an equipment row.
   - variant rules: words are non-empty and lower case; an enabled rule's quest is in `questNames`.
   - staff order: every name has an equipment row of category `Powered Staff`.
   - classes: ids unique; every page has at least one id in the index; every placeholder and fallback points at a class; `onlyMembers` are pages of the target class.
   - item sets: the set and every piece resolve.
6. `validate-curated.mjs --saved <dir>` builds the index from the full saved data, runs the six validators, prints each problem on its own line and `N problems` last, and exits non-zero when N is above 0. It then prints, for information, the wiki names in the 477 gear tables that resolve neither to an item nor to a group, with their mention counts and first page (§6.5).
7. A rule of `variant-rules.json` whose quest the saved quest list lacks is set to `enabled: false` by hand, with a comment in the commit message.
8. Append to `setup-extra-names.json` every name the six tables use, re-run the cutter, and commit the grown slices.

**Tests to write first**
- `curated: every table is sound against the fixture slices` — each of the six validators returns `[]` for the real table and the fixture data.
- `curated: each validator reports a planted fault` — one inline bad table per validator: a member "Ancient blesing"; a spelling in two groups; a seventh set id; a staff of category `Staff`; a class page "Mantra ray"; a fallback to a class that does not exist; an item set with an unknown piece; an enabled rule for a quest that is not in the list.
- `curated: wiki-groups has the 29 rows of §6.4` — pin the count and the `names` of five rows (God blessing, Blessed chaps, God capes#Imbuing, Barrows equipment, Cape of Accomplishment (t)).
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
Then the three checks. The report lists the unresolved wiki names the validator printed.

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
4. `tabAt`: the innermost `<tabber …>` that opens before the index and closes after it. Tabs are split by lines containing `|-|`; a tab's label is the text before its first `=`, trimmed. `tabber` is the count of `<tabber` openings before this one; `tab` the tab's position.
5. `plainText`: `[[A|B]]` → B, `[[A]]` → A, templates removed, `''` and `'''` removed, tags removed, `&amp; &gt; &lt; &nbsp; &quot;` and numeric entities decoded, spaces collapsed, trimmed.

**Behaviour — gear cells (§5.1 steps 3 to 9)**
6. Item token: `[[File:F|…|link=L]]`, optionally inside `<span class="plink-template">…</span>`, optionally followed by `[[L|text]]`. `wikiName` is L with `_` as space, trimmed; `file` is F.
7. Text between tokens: each strip marker (`'"`UNIQ--…-QINU`"'`) becomes one footnote placeholder; `<br>` in any spelling (`<br>`, `<br/>`, `<br />`, `</br>`) becomes a line break; other tags are removed; entities decoded; quote marks removed.
8. Annotations: parenthesised groups (one level of nesting allowed) and the bare tags `POH`, `POH*`, `STASH`, `Shop`, `skip`, `Situational`, `no autocast` belong to the item before them and are removed before the separator is read.
9. Separator between two tokens, in this precedence: contains `+` or `&` or the word "and" or "with" → new part; else contains `>` → new tier; else → another alternative. Words left over become an annotation of the item before and never act as a separator.
10. Edges: text before the first token is `lead`; text after the last token (after its annotations and placeholders are taken) is one more annotation of the last item. A trailing plain link without a picture is one more alternative named by the link target.
11. A cell without a token: `[[File:X]]` followed by a plain link `[[Target|…]]` is one alternative named Target with `file` X. Otherwise the cell has `parts: []` and `text` set to its plain text.
12. `marks` of an alternative is the number of placeholders between it and the next token or the end.
13. Footnote constructs, in order of appearance in a wikitext cell: `{{efn|…}}`, `{{efn|name=X|…}}`, `{{efn|name=X}}`, `{{refn|…}}`, `{{NamedRef|X}}`, `<ref …>…</ref>`, `<ref name=X />`. `namedFootnotes` maps every name defined anywhere on the page to its text. A reuse of an undefined name yields no note. Note text goes through `plainText`.
14. `attachFootnotes`: when the number of notes equals the number of placeholders in the cell, the k-th note goes to the item before the k-th placeholder. Otherwise every note goes to the cell's first item.

**Behaviour — inventory family (§5.2 to §5.5)**
15. `parseInvCell`: grammar `Name[;Page#Anchor][;n][\amount]`, `;n` and `\amount` in either order; `_` is a space. `{{Cheap food}}` → `kind 'class'`, `cls 'food'`; `{{Cheap prayer}}` → `cls 'prayerRestore'`; `{{MinPrice|…}}` → `kind 'class'`, `cls null`, `clsNames` its positional values (named parameters such as `format` and `link` ignored); any other template → `kind 'unresolved'`. A plain link `[[X]]` is the name X. An empty or blank value is `null`.
16. `parseInventory`: `orient` is `'h'` when the parameter says `h`, else `'v'`. Slots are the keys 1 to 28, positional or numbered. Keys `<N>link` are ignored. A key above 28 with an empty value is dropped; with a value it goes to `overflow`. The function never throws on a template.
17. `parseRunePouch`: up to four entries `Rune name[\amount]`, positional or `1=` to `4=`; `divine` is true when a fourth is given.
18. `parseEquipment`: the twelve slots with `torso`, `gloves`, `boots` renamed; `;g` dropped; `ammoquantity`, `ammo2quantity`, `weaponquantity` become `qty`.
19. `parseLoadout`: worn slots as `parseEquipment`; 28 inventory cells positional or numbered; `rune1` to `rune4`; `spell1` to `spell5` ignored; `loadoutname` is the label.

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
- `gearCell: "+" without a space before it` — the Dagannoth Kings cell that has it (find it in `bucket-rows.json`).
- `gearCell: a bare line break makes equal alternatives` — the K'ril Tsutsaroth cell with only `<br>` between two items.
- `gearCell: "/</br>" is one separator` — Vorkath "Melee" head row 1 → Torva full helm and Slayer helmet (i) in one tier.
- `gearCell: annotations are taken before the separator` — `A (on task) / B POH` → A has `['on task']`, B has `['POH']`, one tier.
- `gearCell: lead text` — `Crush defence [[File…link=A]]` → `lead 'Crush defence'`.
- `gearCell: text after the last item is its annotation` — "Atlatl dart / Ruby dragon bolts (e) + dragon bolts" → one part, two alternatives, the second with the annotation `+ dragon bolts`.
- `gearCell: a trailing plain link is one more alternative` — `…link=Rada's blessing 3]] /[[Rada's blessing 2|2]]`.
- `gearCell: a cell with a picture and a plain link is one alternative`; `… "See Ranged" is a text cell`; `… a text cell starting with "None" keeps its text`.
- `gearCell: Fortis Colosseum — the cells that mix separators` — over the page's six bucket rows, count the cells that use at least two of `+`, `>`, `/` and the multi-part cells per table; pin both (§18.1 gives 21 mixed cells and 16 to 17 multi-part cells per table; a difference of more than 2 is a stop-and-report).
- `gearCell: counts on the 53 fixture rows` — every cell parses without throwing, and the totals of multi-part, multi-tier and multi-alternative cells are pinned to the numbers the implementer counts once with `r2_parse.mjs` on the same 53 rows (comment the command used).
- `gearCell: the reduced weapon lists parse like the full cells` — for the 12 golden pages, `parseBucketCell` of each `weapon-lists.json` cell gives the same parts, tiers and names as the cell of `bucket-rows.json`.
- `footnotes: the seven constructs are read in order`; `… a named reuse takes the definition from anywhere on the page`; `… an undefined name gives no note`.
- `attachFootnotes: the k-th note goes to the item before the k-th placeholder`; `… all notes go to the first item when the counts differ`.
- `invCell: the four real cells of §5.2` — `Extended anti-venom+`; `Death rune\1000` → qty 1000; `Superior dragon bones\500;n` → qty 500, noted; `Dragon dagger(p++);Dragon dagger#Poison++` → name `Dragon dagger(p++)`, anchor `Dragon dagger#Poison++`.
- `invCell: ";n" and "\amount" in either order`; `… underscores`; `… {{Cheap food}} and {{Cheap prayer}} are class cells`; `… {{MinPrice|format=item|link=n|A|B}} lists A and B`; `… another template is unresolved`; `… [[X]] is X`; `… a blank value is null`.
- `inventory: positional and numbered forms give the same 28 cells`.
- `inventory: a key 29 with a value goes to overflow and nothing throws` — the first `{{Inventory}}` of Chambers of Xeric/Strategies.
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
- Modify: `test/shared/setup/data.js` (adds `pageEntry(title)` — a gear-tables page entry built from the raw fixtures with `aligned: true`, `stale: false`, `checkedAt: FIXTURE_NOW` — and `parsedPage(title)`)
- Test: `test/shared/setup/page.test.js`

**Interfaces**
- Consumes: contract 5.7 (task 6).
- Produces: contract 5.8.

In this plan the amendment's `Activity.extras` (§4, §5.7) is two things: variants of `kind: 'example'` (an unpaired group that has worn items) and `ParsedPage.extras` (unpaired inventories without worn items). §18.1's "end up in extras" means "attached to no gear table".

**Behaviour**
1. (§17.6) `normaliseGearBucketRows`: `json` is parsed; a row whose `json` does not parse or has no `Recommended Equipment` object is dropped and counted. `style` is the row's `style` or `''`. Rows keep bucket order per page; `order` is the pages in order of first appearance.
2. (§5.1 step 1) `alignTables`: on stripped text, list the `{{Recommended equipment}}` templates in document order. `ok` when their number equals the number of tables and each template's `style` parameter equals the table's `style` after `[[`, `]]` are removed and both are trimmed. `reason` says which check failed.
3. (§5.1 step 2) Rows. For each slot of a table, the wiki rows are the numbers N of the template's non-empty parameters `<slot><N>` in ascending order (`2h<N>` for `twoHanded`). The k-th bucket cell of the slot gets the k-th such number. If the two counts differ for a slot, that slot's cells get rows 1, 2, 3 … and no footnotes. Ignored parameters: `style`, `align`, `hidecol4`, `hidecol5`, `rows`, `bucket`, `buttons`, and a slot key without a number.
4. (§5.1 step 9) Footnotes are read from the wikitext parameter of the same template, slot and row and attached with `attachFootnotes`, using the page-wide named map.
5. (§5.6) A table's `tabLabel` is the label of the innermost tab that contains its template, else `null`; `style` is its plain-text style or `null` when empty; `headingPath` is the path at its start. `label` is the tab label, else the style, else the innermost heading, else `Setup n` (n counts tables from 1). `id` is `<title>#g<index>` with the table's index on the page from 0.
6. (§5.5) Example loadouts. An `{{Equipment}}` and an `{{Inventory}}` form one loadout (`source: 'Equipment'`) when they are in the same tab of the same tabber, or both outside tabs under the same heading path, and fewer than 200 characters lie between the end of the first and the start of the second. A `{{Loadout}}` is a loadout by itself (`source: 'Loadout'`).
7. (§5.3) A `{{Rune pouch}}` belongs to the inventory in the same tab; outside tabs, to the nearest inventory under the same heading path. With several inventories in the tab it goes to the nearest one before it, else the nearest after it.
8. (§5.7) Pairing, for each inventory and each loadout, by the first rule that matches at least one gear table:
   1. it is in the same tab of the same tabber as a gear table;
   2. its tab label equals the tab label or the style of a gear table, after lower-casing and removing everything but letters and digits;
   3. it is in no tab and the page has exactly one gear table;
   4. it is in no tab and its heading path equals a gear table's.
   It attaches to every gear table that matched under that rule (two tables in one tab share the tab's inventories). An attached inventory goes to `variant.inventories` in page order; an attached loadout goes to `variant.loadouts`, and its inventory also to `variant.inventories`.
9. (§5.7 rule 5) Unpaired. A loadout that matched no table becomes a variant of `kind: 'example'`, `gear: null`, id `<title>#l<n>` (n counts such variants from 0 in page order), label = its tab label, else its heading path joined with " › ", else `Setup n`; its `loadouts` holds the loadout and its `inventories` the loadout's inventory. An inventory that matched no table and belongs to no loadout goes to `extras`, with label = tab label, else heading path joined with " › ", else `Inventory n`. An unpaired item is never attached to a gear table.
10. `variants` are the table variants in page order followed by the example variants in page order; `order` is the position in that list.
11. (§5.1 step 1, §3.1) When the entry has `aligned: false` or `content: null`, or `alignTables` fails, the page is built from the bucket rows alone: one table variant per bucket row with rows 1, 2, 3 …, `label` = the style or `Setup n`, `tabLabel: null`, `headingPath: []`, no notes, no inventories, no loadouts; no example variants; `extras: []`; `crossCheck: 'bucketMismatch'`. Otherwise `crossCheck: 'ok'`.
12. `parsePage` never throws on a page: a template it cannot read is left out.

`check-parsers.mjs --saved <dir>` (§18.3): builds page entries for all 155 saved pages, runs `parsePage`, resolves every name with the index of task 4 and the groups of task 5, and prints a table "measured / expected / within 5%" for: pages aligned (155), gear cells (14,951), multi-part (235), multi-tier (481), multi-alternative (2,981), inventories (342), inventories attached by rule 1 to 4 and unpaired (211, 8, 28, 13, 82), and the share of item mentions that stay text (under 1%). It exits non-zero when a line is outside its bound.

**Tests to write first**
- `normaliseGearBucketRows: groups rows by page in bucket order and drops a row without tables`.
- `alignTables: the 12 golden pages align` and `… a style with a link aligns` — Free-to-play Melee training, style `[[Melee]] gear`.
- `alignTables: a missing template fails with a reason` — Vorkath content with its second template removed.
- `parsePage: Vorkath` — two table variants with ids `Vorkath/Strategies#g0`, `#g1`; `#g0` has `tabLabel 'Ranged'`, `style 'Ranged (crossbow)'`, `label 'Ranged'`; `#g1` is `Melee`. The inventory in the tab "Ranged (crossbow)" is attached to `#g0` through the style (rule 2) and the one in the tab "Melee" to `#g1`. The group in the tab "Ranged (blowpipe)" is attached to no table. Each attached inventory has a rune pouch. `{{Cheap food}}` and `{{Cheap prayer}}` cells are class cells.
- `parsePage: Zulrah` — four table variants labelled Magic, Ranged, Melee, Magic (Diary kill), none with an inventory; five example variants `#l0` to `#l4` labelled Max Magic & Ranged, Void Mage and Ranged, Magic Only, Ranged Only, Melee Only, each with one loadout that has 28 inventory cells and a rune pouch; `extras` is empty.
- `parsePage: K'ril Tsutsaroth` — five table variants labelled Ranged, Solo Melee, Melee Tank, Melee, Magic; "Melee Tank" has a cell with `row: 6`; each variant has exactly one inventory with a rune pouch.
- `parsePage: Dagannoth Kings — four inventories whose labels match no table go to extras` — the first table has `tabLabel 'Tribrid (Solo)'` and `style 'Tribrid (All Kings)'`; no table variant has an inventory or a loadout; the four groups (tabs Max Tribrid Setup, Mid-Level Tribrid Setup, Rex safespot setup, Early Ironman Rex safespot setup) are all present as example variants or extras.
- `parsePage: Slayer task/Trolls — two tables with the same style get different ids and labels` — `#g1` and `#g4` both have `style 'Magic'`; labels `Magic (Low level)` and `Magic`.
- `parsePage: Chambers of Xeric` — 15 table variants; the first three have tab labels Melee, Ranged, Magic; the other twelve have `tabLabel null` and their style as label (Tekton, Vespula, Crystals, Melee Vanguard, …); no table variant has an inventory; the five untabbed inventories are all present as example variants or extras; the inventory with a key 29 has one `overflow` cell.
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
- `parsePage: a rune pouch goes to the inventory of its tab`.
- `parsePage: stale and revid pass through`.
- `parsePage: the 12 golden pages parse without throwing and give as many table variants as bucket rows`.

**Acceptance.** `node scripts/data/check-parsers.mjs --saved "<SAVED>"` prints its table and ends with `OK`. Paste the table into the report. The three checks.

**Commit.** `feat: parse wiki gear pages into variants with paired inventories`

---

### Task 8 — Datasets

**Files**
- Create: `src/main/wiki/api.js`, `src/main/wiki/gearTables.js`, `src/main/wiki/itemIndex.js`, `src/main/wiki/monsters.js`, `src/main/wiki/bossSources.js`, `src/shared/bosses/monsters.js`
- Modify: `src/main/wiki/index.js`, `src/renderer/views/settings.js` (labels of the new datasets)
- Test: `test/main/wiki/api.test.js`, `gearTables.test.js`, `itemIndex.test.js`, `monsters.test.js`, `bossSources.test.js`, `test/main/wiki/index.test.js`, `test/shared/bosses/monsters.test.js`, `test/renderer/views/settings.test.js`, `test/renderer/views/samples.js` (`datasets()`)

**Interfaces**
- Consumes: `normaliseGearBucketRows`, `alignTables` (task 7); `normaliseItemRows` (task 4); `createHttp` (`getJson`).
- Produces: contract 5.11. Each loader is exported as `load<Name>(http, { previous }, limits = DEFAULT_LIMITS)`, and its `DEFAULT_LIMITS` is exported, so tests can run it on slices.

**Behaviour**
1. (D2) `download()` in the registry calls `defs[name].load(http, { previous: state.entry ? state.entry.value : null })`. Nothing else in the registry changes; the four stage 1 loaders ignore the argument.
2. `api.js`. `bucketUrl(query)` is `WIKI_API + '?action=bucket&format=json&formatversion=2&query=' + encodeURIComponent(query)`. `bucketAll` asks offset 0, pageSize, 2·pageSize … one request after another, stops at the first page shorter than `pageSize`, and throws after `maxPages` full pages, on an `error` field (HTTP 200 with an error counts as failure, base §6) and on an answer without a `bucket` array. `pagesUrl` builds the request of §3.1 with `rvprop=content|timestamp|ids` or `rvprop=ids|timestamp`, `rvslots=main`, `redirects=1`, `formatversion=2`, titles joined with `%7C`. `fetchPages` sends at most 50 titles per request, one request after another, maps `normalized` and `redirects` back to the requested titles, marks `missing` pages, and throws on an answer with a `continue` key.
3. `gear-tables` (§3.1, §17.6, D1):
   1. One bucket request: `bucket('recommended_equipment').select('page_name','page_name_sub','json').limit(5000)` through `bucketAll`. Normalise. Fail when there are fewer than 300 tables, fewer than 100 pages, or more than 5% of the rows were dropped.
   2. Without `previous`: fetch content for every title.
   3. With `previous`: fetch revisions without content for every title. A page needs new content when it has no previous entry, when the previous entry has `content: null`, when either `revid` is `null` (§20.2), or when the two differ. Fetch content for those pages only.
   4. For each page take the newest content at hand (new, else previous) and the new tables, and run `alignTables`. Aligned → store the pair with `aligned: true`, `stale: false`, `checkedAt: now`. Not aligned, or the page is missing from the answer: if the previous entry was aligned, keep the previous entry as it is with `stale: true`; otherwise store `content: null`, the new tables, `aligned: false`, `stale: false`.
   5. Pages that are no longer in the bucket leave the value.
   6. Fail when fewer than 100 pages are aligned (a stale pair counts).
   A normal day is 1 + 4 requests plus the content of changed pages.
4. `item-index` (§3.3): `bucketAll` with the select list of §3.3 and page size 5,000. `normaliseItemRows`. Fail when fewer than 15,000 rows or fewer than 15,000 distinct ids remain, or when one of the ids 4151, 385, 2434 is missing or does not carry the name Abyssal whip, Shark, Prayer potion(4).
5. `monsters` (§3.5, §11.1, D15): one bucket request with the select list of §3.5. If it fails with an `error` field, repeat it without `attribute`, then load `monsters.json` from the calculator's CDN, else from its GitHub mirror (the `loadFirstValid` pattern of `index.js`), and fill attributes with `mergeAttributes`; if that file cannot be had either, every row keeps `attributes: null` and `attributesFrom` is `null`. Fail when fewer than 3,000 rows or fewer than 100 categories remain.
6. `normaliseMonsterRows`: ids digits only; `categories` from `slayer_category` with `No` and `None` dropped, everything from the first strip marker on cut off, trimmed, empties dropped; `assignedBy` lower-cased, `konar quo maten` → `konar`, and only the master names that occur in the saved bucket kept (turael, spria, mazchna, vannaka, chaeldar, konar, nieve, steve, duradel, krystilia, mortimer — check the list against `mon_all.json`); `attributes` the lower-cased `attribute` values, or `null` when the row has no such field. The dataset's `categories` are the distinct values, sorted without regard to case.
7. `mergeAttributes(rows, dpsCalcMonsters)`: a row gets the `attributes` of the calculator monster with the same `name` and a `version` equal to the part of `sub` after `#` (or `''`); with no such monster, of the first one with the same name; else it stays `null`.
8. `boss-pages` (base §6): one request for the titles `Boss` and `Guide:Bossing Ladder` with content. Fail when the Boss text lacks `==List of bosses==` or has fewer than 40 table rows (`\n|-`), or when the ladder text has fewer than six level-2 headings containing "tier". Task 13 replaces these two checks with the parsers.
9. `money-making`: `bucketAll` over `bucket('money_making_guide').select('page_name','value')`; `value` to a number; rows without a finite number dropped; fail under 300 rows.
10. `combat-achievements`: `bucketAll` over `bucket('combat_achievement').select('name','tier','monster','id')`; rows need a string `name` and `tier`; fail under 500 rows.
11. `DATASETS` gains the six definitions with the ttl of 5.11. `main/index.js` already asks for every dataset at start, so nothing else is needed for the first download.
12. Error messages name the host and the reason. They never quote wiki text.
13. The Settings view labels the datasets: Wiki gear tables, Item names, Monsters, Boss requirements, Money making guides, Combat Achievements.

**Tests to write first** (every loader runs against a fake `http` whose `getJson` answers from a table of URL → answer and records the URLs)
- `registry: a loader receives the last good value as previous` — `null` on the first load, the first value on the second.
- `registry: the ten datasets and their refresh intervals` — pin names and ttl.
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
- `item-index: pages until a short page and normalises` — fixture rows split over two fake pages with `limits.pageSize` 700.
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
- Create: `src/shared/setup/conditions.js`, `src/shared/setup/weapons.js` (without `labelHint`, which is task 10), `src/shared/setup/activity.js`
- Modify: `test/shared/setup/data.js` (adds `groups()`, `conditionIndex()`, `monsterRows()`, `activity(title)` — an activity of kind `boss` built from one golden page)
- Test: `test/shared/setup/conditions.test.js`, `test/shared/setup/weapons.test.js`, `test/shared/setup/activity.test.js`

**Interfaces**
- Consumes: contracts 5.4, 5.5, 5.6, 5.8.
- Produces: contract 5.9 for `conditions.js`, `activity.js`, and `weaponFacts`, `ammoKindOf`, `ammoFits`, `gearClass` of `weapons.js`.

**Behaviour — condition index and sets (§7.1, §7.2)**
1. `buildConditionIndex`: a row's ids are every equipment id whose name is in `items`, whatever its version; with `withAliases`, also every id whose alias chain ends at one of them. `rowsOf(id)` answers for the id itself, not for its family. Sets are resolved the same way; `setOf(id)` names the set an id is a piece of.
2. `setStatus(set, ownership, combatClass)`: a piece group is satisfied by a found item that is not broken and not marked unusable; an uncharged one counts. The helm group of `void` uses the list of the variant's class (`melee`, `ranged`, `magic`) and every helm for `mixed` and `null`. `missing` holds the first name of each unsatisfied group. `complete` is false when the bank is unknown.

**Behaviour — conditions from text (§7.3)**
3. `conditionsFromText` returns exactly one condition per note or annotation, by the first matching row, matching whole words without regard to case:
   1. the word "task" together with one of on, while, when, if, only, assigned; or "task only" → `{ t: 'onTask' }`, with `category` set to the Slayer category the text names (the longest category of `env.categories` that occurs in the text, also without its final "s"), else to `env.category`, else left out;
   2. "full void", "full elite void", "full Void Knight equipment", "full set of Void" → `setComplete` `void`;
   3. "full crystal", "full set of crystal armour", "crystal set" → `all` of `setComplete` `crystal` and `withWeapon` with the ids of Bow of faerdhinen and Crystal bow;
   4. "full Dharok" → `setComplete` `dharok`;
   5. "full tier-5 Shayzien", "full Shayzien" → `setComplete` `shayzien5`;
   6. "if using X", "only with X", "only when using X", "only if bringing X", where X runs to the next full stop, comma or the end: X is an item on the same table (`env.namesOnTable`) → `withWeapon` with its ids; X contains "twisted bow" or "blowpipe" → that item's ids; "crossbow" → `category: ['Crossbow']`; "bow" → `category: ['Bow']`; "one-handed" or "1-handed" → `hands: 1`; "two-handed" → `hands: 2`; otherwise fall through;
   7. "Elite Kourend" → `{ t: 'diary', area: 'Kourend & Kebos', tier: 'elite' }`;
   8. anything else → `{ t: 'text', text }`.
   Each carries its `source` and, for rows 1 to 7, the `text` it came from (needed by `SKIP_CONDITION`).

**Behaviour — evaluation (§7.4)**
4. `evaluateCondition`:
   - `onTask`: `ctx.onTask` `true` → `met`; `false` → `unmet`; `'unknown'` → `unknown`.
   - `setComplete`: bank unknown → `unknown`; else `ctx.sets[set].complete`.
   - `withWeapon`: no weapon picked → `unknown`; else `met` when the weapon's id is in `anyOf` (by family), or its row's category is in `category`, or its hands equal `hands`; else `unmet`.
   - `targetAttribute`: `ctx.wikiListed` → `met`; no monster rows, or a row with `attributes: null` → `unknown`; every row has it → `met`; none has it → `unmet`; some → `unknown`.
   - `location: wilderness`: `met` when `ctx.wikiListed`, or `ctx.wilderness`, or the variant's own weapon lists hold an item of condition row 8; else `unmet`.
   - `quest`, `skill`, `diary`, `unlock`: the status of `evaluateReq` with `ctx.reqCtx`.
   - `any`, `all`, `not`: three-valued, as in task 2 (`not` swaps `met` and `unmet`).
   - `text`: `unknown`.

**Behaviour — weapon facts (§8.5, §8.6)**
5. `weaponFacts(row)`: `cls` is `ranged` for the categories Bow, Crossbow, Thrown, Chinchompas, Salamander; `magic` for Staff, Powered Staff, Bladed Staff when the magic attack bonus is above 0 and at least a quarter of the highest of stab, slash, crush; else `melee`. `twoHanded` is `row.isTwoHanded === true`. `takes`: category Bow → `arrow`; category Crossbow → `bolt`, or `boltRack` when the name starts with "Karil's crossbow"; name contains "ballista" → `javelin`; name contains "atlatl" → `atlatlDart`; else `null`.
6. `ammoKindOf(row)` for an ammo-slot row, by its name in lower case: contains "blessing" → `blessing`; equals "bolt rack" → `boltRack`; contains "bolt" → `bolt`; contains "arrow" → `arrow`; contains "javelin" → `javelin`; equals "atlatl dart" → `atlatlDart`; else `other`. `ammoFits(ammoRow, weaponRow)` is `weaponFacts(weaponRow).takes === ammoKindOf(ammoRow)`.
7. `gearClass(row)`: the largest of melee = highest of stab, slash, crush attack plus strength bonus; ranged = ranged attack plus ranged strength; magic = magic attack plus ten times magic damage. `null` when the largest is 0 or less; on a tie, the first of melee, ranged, magic.

**Behaviour — activity (§4, §5.1 steps 10 to 12, §8.2)**
8. `buildActivity` resolves every gear alternative with `resolveName(index, groups, wikiName, slot)` and every inventory, rune and worn-loadout name with slot `null`.
9. An alternative's `conditions` are: one condition per note and per annotation (rule 3), plus the condition of every condition-table row that applies to every id of `ref.itemIds` (source `table`). Two `onTask` conditions collapse into one. Conditions that depend on which copy is held are read at selection time from `rowsOf(ownedId)`.
10. `combatClass`: the classes of the row-1 alternatives of the `weapon` and `twoHanded` lists that resolve to weapons (`weaponFacts` of the display id's row). One class → that class; several → `mixed`; none → `null`. An example variant takes the class of its loadout's worn weapon, else `null`.
11. `multiStyle`: three or more cells of the worn-slot lists (all lists except `special`) have more than one part.
12. `special`: the tab label or the style contains one of `variantRules.specialWords` as a whole word, without regard to case.
13. `requires`: for every enabled rule of `variantRules.requires` one of whose words is a whole word of the tab label or the style, its requirement as a condition with `source: 'label'`.
14. An inventory cell of kind `item` whose name resolves to `text` becomes `kind: 'unresolved'`. A `{{MinPrice}}` cell's `clsMembers` is the union of the ids of its names; a cell of a named class keeps `clsMembers: []` (the class index fills it in task 12).
15. The activity has `wikiPages` (`title`, `role`, `revid`, `fetchedAt` = `checkedAt`, `stale`), the variants of all its pages in page order, `extras`, and `unresolved`: the distinct wiki names of its gear tables that stayed `text`. It is plain JSON: no `Map`, no `Set`, no function.

**Tests to write first**
- `conditionIndex: Slayer helmet (i) is task headgear in every version` — ids 11865 and 26674; `… a recolour reaches the row through its alias` (inline alias).
- `conditionIndex: Salve amulet(ei) is a salve; Void ranger helm is a void piece; Crystal helm a crystal piece`.
- `conditionsFromText` — one case per row: "Only on a slayer task" and "(on task)" and "task only" → `onTask`; "Only on a Wyrm slayer task" with `env.categories` holding `Wyrms` → `category 'Wyrms'`; "Requires full Void Knight equipment" → void; "Only with full crystal" → crystal with the bow; "full Dharok" ; "full Shayzien"; "if using a crossbow" → category Crossbow; "only with Twisted bow" → its ids; "only if bringing a two-handed weapon" → `hands 2`; "Elite Kourend" → diary; "Set to crush" → `text`.
- `conditionsFromText: the first matching row wins` — "full void, only on task" → `onTask`.
- `setStatus: the late bank has void for every class`; `… void without a helm of the variant's class is incomplete` — late bank without id 11664: `ranged` → incomplete with `missing ['Void ranger helm']`, `melee` → complete, `mixed` → complete.
- `setStatus: a broken piece does not count` — the melee helm replaced by id 20481.
- `setStatus: an inactive crystal piece counts` — id 23973.
- `setStatus: is incomplete while the bank is unknown`.
- `evaluateCondition` — one case per cell of the §7.4 table, among them: `onTask` with `'unknown'` → `unknown`; `withWeapon` before a weapon is picked → `unknown`; `targetAttribute` for a wiki-listed item → `met`, for Vorkath's rows and `undead` → `met`, for rows with `attributes: null` → `unknown`; `location` → never `unknown`; `text` → `unknown`.
- `weaponFacts` — Abyssal whip: melee, one-handed, takes nothing. Toxic blowpipe: ranged, two-handed, takes nothing. Rune crossbow: takes `bolt`. Magic shortbow (i): takes `arrow`. Dharok's greataxe: melee, two-handed. Trident of the seas: magic. A Karil's crossbow row (inline): `boltRack`.
- `ammoKindOf` — Ruby bolts (e) `bolt`; Rune arrow `arrow`; Holy blessing `blessing`; Bolt rack (inline) `boltRack`.
- `gearClass` — Barrows gloves and Ava's accumulator and Occult necklace give melee, ranged, magic; Rune boots give `null` or melee as their bonuses say (pin from the row).
- `activity: Vorkath` — `#g0` is `ranged`, `#g1` is `melee`; in `#g0` the head row 1 alternative Void ranger helm has a `setComplete` void condition; in `#g1` the head row 1 alternative Slayer helmet (i) has `onTask`.
- `activity: Inferno — the dart in the ammo list has slotOk false` and the group name in the same cell is `kind 'group'`.
- `activity: Doom of Mokhaiotl` — "Eye of Ayak" in a shield list has `slotOk false`; "Autocast#Arceuus_spellbook" is `kind 'text'`.
- `activity: Free-to-play Melee training — Rune god armour resolves by slot` — its ids in the body list and in the legs list differ.
- `activity: Fortis Colosseum — multiStyle is set` on the tables the amendment names (16 to 17 multi-part cells each); `… "GM time" is special`.
- `activity: Zulrah — "Magic (Diary kill)" is special and the other three are not`.
- `activity: a label with "Barrage" requires Desert Treasure I`; `… a disabled rule adds nothing`.
- `activity: inventory cells are resolved` — Vorkath `#g0`: a `{{Cheap food}}` cell is `kind 'class'`, `cls 'food'`; an item cell has ids; a synthetic cell "Cannonballs" is `unresolved`.
- `activity: is plain JSON` — `JSON.parse(JSON.stringify(a))` equals `a`.
- `activity: the names that stay text on the 12 pages` — pin the list (it must be short and contain no real item; see §6.5).

**Acceptance.** The three checks.

**Commit.** `feat: derive conditions and assemble wiki pages into activities`

---

### Task 10 — Label hint, FILL_STAT and coverage

**Files**
- Create: `src/shared/setup/fill.js`, `src/shared/setup/coverage.js`
- Modify: `src/shared/setup/weapons.js` (adds `labelHint`), `test/shared/setup/data.js` (adds `weaponOrder()`, `staffOrder()`)
- Test: `test/shared/setup/weapons.test.js`, `test/shared/setup/fill.test.js`, `test/shared/setup/coverage.test.js`

**Interfaces**
- Consumes: `weaponFacts`, `parseBucketCell`, `resolveName`, `tables.poweredStaffOrder`, `weapon-lists.json`.
- Produces: `labelHint`, contract 5.9 for `fill.js` and `coverage.js`.

**Behaviour — label hint (§8.4)**
1. The label words are the lower-case words (`[a-z']+`) of the tab label and the style.
2. A rule of the §8.4 table matches when its word is among the label words: `crossbow` → category Crossbow; `blowpipe` → name contains "blowpipe"; `bow`, `tbow` or `bowfa` and no word `crossbow` → category Bow; `atlatl` → name contains "atlatl"; `chin`, `chinchompa` → category Chinchompas; `scythe` → category Scythe; `shadow` → Tumeken's shadow; `bulwark` → name contains "bulwark"; `dharok` → Dharok's greataxe. Last rule: for each weapon named in the variant's weapon lists, the first word of its name when it has six letters or more and is among the label words → that weapon.
3. `test(row)` is true when any matching rule accepts the row. `label` is the style when a matching word came from it, else the tab label.
4. The hint is `null` when no rule matches, and when no weapon of the variant's `weapon` and `twoHanded` lists passes `test`.

**Behaviour — FILL_STAT (§8.5, D19)**
5. `buildWeaponOrder`: each `weapon` list and each `twoHanded` list of each table is one list. A weapon's position in a list is its best (row, tier) over the first parts of the cells. A weapon is identified by the smallest id of its resolved ids; groups and names that resolve to nothing are skipped. For two weapons in one list, `shared` goes up by one and the one with the lower (row, tier) goes up in `above`; equal positions add to `shared` only. `compare(a, b)` answers for any two ids by their identities and gives zeros for an unknown pair.
6. `weaponIndex(row, ammoRangedStr)`: `I = (S + 64) × √(A + 64) / T`. Melee: A is the highest of stab, slash, crush; S the strength bonus; T the speed. Ranged: A the ranged attack; S the ranged strength plus `ammoRangedStr`; T the speed minus 1. T below 1 counts as 1.
7. (D19) `env.bestAmmoStr(weaponRow)`: for a weapon that takes ammunition, the highest ranged strength among found ammo-slot items of that kind; for a weapon whose name contains "blowpipe", the highest ranged strength among found items whose name ends with " dart"; otherwise 0.
8. `fillWeapon(rows, env)`, rows being the found candidates the caller already filtered:
   - If any row is melee or ranged, only those compete. A beats B when `compare` says they share at least three lists and A is above B more often than B above A; when they share fewer than three lists or are level, A beats B when its index is higher. The winner is the row that beats the most others; ties go to the higher index, then the lower id. `basis` is `wikiOrder` when the winner beats the runner-up through the list count (params `other` = the runner-up's name, `lists` = how often the winner is above it) and `index` otherwise (params `cls`, `a`, `s`, `t` of the winner). With one candidate the basis is `index`.
   - Otherwise the rows are magic weapons: first those of `wildernessFirst` when `env.wilderness`; then by rank in the powered-staff order; then other rows of category Powered Staff by magic attack; then the rest by magic damage, then magic attack; ties to the lower id. `basis` is `magicOrder`.
   - `others` are the next two rows by the same ranking.
9. `fillSlot(slot, rows, env)` compares rows by, for `env.cls` melee: strength bonus, the attack bonus of the picked weapon's best melee type, prayer, the sum of the defence bonuses; ranged: ranged strength, ranged attack, prayer, defences; magic: magic damage, magic attack, prayer, defences; no class: prayer, defences. It returns `null` when the best row has no value above 0 in any of them. `metric` names the first component in which the best row is above 0 ("strength bonus", "ranged strength", "magic damage", "attack bonus", "ranged attack", "magic attack", "prayer bonus", "defence"), `value` its value.

**Behaviour — coverage (§8.2)**
10. `q`, `WEIGHTS`, `Q_FILL`, `SPECIAL_PENALTY` as in 5.9; these four are the only place the numbers stand.
11. `coverageOf(picks, listedSlots, twoHanded)`: `listedSlots` are the worn slots the table has a list for (`weapon` when it has a `weapon` or a `twoHanded` list); `shield` is left out when `twoHanded`. `coverage = Σ w·value / Σ w`, where a wiki pick's value is `q(row, tier)`, a fill pick's is `Q_FILL`, an empty slot's is 0. `filled` counts wiki picks; `listed` the slots counted. No listed slot → coverage 0.
12. `orderVariants(summaries)` sorts the summaries of kind `table`: those with a requirement that is `unmet` after all others; then by `coverage − SPECIAL_PENALTY·special` descending; then by the weapon's wiki row ascending (a fill or no weapon last); then by wiki order. Summaries of kind `example` follow in wiki order. With `coverage: null` everywhere (bank unknown) the order is: requirement not unmet first, not special first, wiki order.

**Tests to write first**
- `labelHint: Vorkath "Ranged (crossbow)"` — the hint exists; it accepts Rune crossbow, Dragon hunter crossbow and Armadyl crossbow and rejects Toxic blowpipe and Bow of faerdhinen; `label` is `Ranged (crossbow)`.
- `labelHint: "bow" does not match when the label says crossbow`.
- `labelHint: the first long word of a listed weapon` — a synthetic variant labelled "Scythe" listing Scythe of vitur.
- `labelHint: is null when no listed weapon matches` — a label "Crossbow" over a list without crossbows; `… is null for "Melee"`.
- `weaponIndex: the ten figures of §8.5` — rounded to one decimal: Abyssal whip 441.0; Osmumten's fang 434.2; Zamorakian hasta 424.2; Dragon scimitar 372.0; Dharok's greataxe 312.0; Dragon dagger 265.1; Granite maul 246.0; Toxic blowpipe with 26 (rune dart) 533.2; Magic shortbow (i) with 55 (amethyst arrow) 467.7; Rune crossbow with 100 (broad bolts) 407.0. Add the names to `setup-extra-names.json` and re-cut if a row is missing.
- `weaponOrder: reproduces the powered-staff counts of §8.5` — Tumeken's shadow above Eye of Ayak 25 to 3; Eye of Ayak above Sanguinesti staff 42 to 0; Sanguinesti staff above Trident of the swamp 32 to 0; Trident of the swamp above Trident of the seas 24 to 1; Trident of the seas above Warped sceptre 15 to 0. Each count may differ from the cited one by at most 3 and the direction must hold; otherwise stop and report (constraint 27).
- `weaponOrder: an unknown pair shares nothing`.
- `fillWeapon: one candidate is chosen by the index`.
- `fillWeapon: the wiki order decides between weapons that share three lists` — pin `compare` for Abyssal whip and Dragon scimitar from the fixture, and the basis that follows.
- `fillWeapon: the ranking of the mid bank's weapons` and `… of the late bank's weapons` — pin the full order of the found melee and ranged weapons of each bank as the function gives it, with the pair counts that decided it in comments. These two lists are judgement material (§21): put them in the task report.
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
- Modify: `test/shared/setup/data.js` (adds `contextFor(account)` and `setupFor(title, variantLabel, bankName, { onTask, mode })`)
- Test: `test/shared/setup/select.test.js`, `test/shared/setup/buildSetup.test.js`, `test/shared/setup/golden.test.js`, `test/shared/setup/invariants.test.js`

**Interfaces**
- Consumes: everything of 5.3 to 5.9.
- Produces: `selectSlots`, `createSetupContext`, `summariseVariants`, `defaultVariantId`, `buildSetup` for mode `bank` (slots, special, notes, blockers; `inventories: []` and `loadouts: []` until task 12), `checkSetup` for the worn-gear rules. Until task 12 `createSetupContext` is called with `classIndex: null` and mode `recommended` throws a `RangeError`.

**Behaviour** (§8.3; the step numbers are the amendment's)

*Judging one alternative.* A function judges an alternative of a slot list in this order and stops at the first that applies:
1. The ref is `text` or has `slotOk: false` → not a candidate; nothing is recorded.
2. `ownership.find(ref)` is `null` → `NOT_FOUND { item }`.
3. `found.marked` → `SKIP_MARKED_UNUSABLE`.
4. `found.cls === 'broken'` → `SKIP_BROKEN`.
5. The conditions are the alternative's own plus those of `rowsOf(found.ownedId)`:
   - `onTask` that is `unmet` or `unknown` → `SKIP_NOT_ON_TASK` with state `other` and the task's name when the account has another task, `none` when it has none, `unknown` when the Slayer section is missing (§7.4);
   - `setComplete`: by the set decision below → `SKIP_SET_INCOMPLETE { item, set, missing }` or `SKIP_SET_NOT_USED { item, set }`;
   - any other `unmet` → `SKIP_CONDITION { item, text }` with the note's text;
   - any other `unknown` keeps the alternative, and the pick later gets `NOTE_WIKI` with the text.
6. Weapon lists only: the label hint is on and rejects the found item's row → `SKIP_LABEL { item, label }`.
7. The ammo list only: see step 7.
`item` is always the wiki name. No wear-requirement row exists in this stage, so `SKIP_CANT_WEAR` is never emitted.

*Walking a list.* Rows ascending; in a cell the first part only; tiers in order; alternatives as written. The first alternative that passes is the pick. The first three that were passed over with a reason go to `skipped`; `betterNotFound` of `WIKI_RANK` holds the names of the first two of them whose reason is `NOT_FOUND`. A pick in row 1 and tier 1 gets `WIKI_TOP`, otherwise `WIKI_RANK { row, of, tier, betterNotFound }` where `of` is the highest row number of the list.

*Step 1.* A pick whose found item's name differs from the wiki name without regard to case, or that was found through a set item, gets the detail `WIKI_EQUIVALENT { ownedName, wikiName }`; `ownedName` is the set's name when `viaSet` is set.

*Step 2 — sets.* A set is mentioned when an alternative of the variant's worn lists has an id of the set. Statuses come from `setStatus` with the variant's class. An incomplete set is off. A complete set can be on only when every piece group of the set has an alternative in the variant's lists. Start with every set off and compute the coverage. Then for `void`, `crystal`, `dharok`, `shayzien5` in this order, each complete and mentioned set is tried on, on top of the sets already kept: with a set on, in every slot where a piece of it is listed, the pick is the best-placed listed piece that passes rules 1 to 4 of the judging function, with the reason `SET_PIECE { set }`; the `crystal` set stays on only when the weapon picked with it is one of its `withWeapon` items. The set is kept on when the coverage is higher than without it; a tie leaves it off.

*Step 3.* Not built in this stage (D6).

*Step 4 — weapon.*
1. Compute the label hint from the variant and the rows of its weapon candidates.
2. Merge the `weapon` and `twoHanded` lists: by row, then tier, then written order; at equal row and tier a `weapon` entry comes first.
3. Walk the merged order with the judging function.
4. Let `one` be the first passing alternative whose found item is one-handed and `two` the first whose found item is two-handed (the item decides, not the list). If only one exists, it is the pick. If both exist and their (row, tier) differ, the lower wins. If they are equal, `one` wins when the shield list has an alternative that passes the judging function, else `two`; the pick gets the detail `TWO_HANDED_CHOICE { other, rule }`.
5. `alternative`: the best passing weapon the label hint rejected, with `ALTERNATIVE { item, kind: 'notLabel', row, of }`; if there is none, the loser of `one` and `two`, with kind `twoHanded` or `oneHanded`.

*Step 5 — no listed weapon.* Candidates are the ids of `ownership.weapons()` that are not broken, not marked, pass the conditions of `rowsOf(id)` (a set piece only when its set is complete), and whose class equals the variant's class (every class for `mixed` and `null`). With a hint, only rows the hint accepts compete when at least one does. `fillWeapon` picks; the reason is `FILL_STAT` with the basis and params it returns, plus `OTHER_CANDIDATES { items }` when it names others. No candidate → `KEEP_EMPTY { why: 'noneFound' }`.

*Label mismatch (§8.4).* When a hint is on and neither step 4 nor step 5 found a weapon the hint accepts, the hint is dropped, the note `LABEL_MISMATCH { label }` is added, and steps 4 and 5 run again without it.

*Step 6.* A two-handed pick gives the shield `KEEP_EMPTY { why: 'twoHanded', weapon }`.

*Step 7 — ammunition.*
- The weapon takes a kind: walk the ammo list. A blessing is passed over without a record. An alternative of another kind gets `SKIP_AMMO_KIND { item, weapon }`. The pick's reason is `AMMO_FOR_WEAPON { weapon, row, of }`. Nothing listed passes → the found ammo-slot item of that kind with the highest ranged strength, reason `FILL_STAT { basis: 'slotStat', metric: 'ranged strength', value }`. Nothing → `KEEP_EMPTY { why: 'noneFound' }`.
- The weapon takes none, or there is no weapon: only blessings are candidates; every other alternative gets `SKIP_AMMO_KIND` when there is a weapon. The pick's reason is `WIKI_TOP` or `WIKI_RANK`. Nothing listed passes → `fillSlot` over the found blessings. Nothing → `KEEP_EMPTY { why: 'notNeeded', weapon }`, or `noneFound` without a weapon.
- Warnings on an ammunition pick that is not a blessing: `LOW_QTY { item, qty }` under 100; `AMMO_TIER_UNVERIFIED { ammo, weapon }` when the ammunition is a fill, when the weapon is a fill, or when the ammunition's row number is lower than the weapon's.
- Other parts of the picked cell go to `switches`.

*Step 8 — head, neck, cape, body, legs, hands, feet, ring, shield.*
- The shield is skipped when the weapon is two-handed.
- The worn part of a cell is its first part; in a `multiStyle` variant it is the first part that has a passing alternative whose `gearClass` equals the picked weapon's class, else the first part. For every other part of the picked cell, `switches` gets its first found alternative, or its first alternative with `owned: false`.
- A text cell that starts with "None", reached before any alternative passed, ends the walk with `KEEP_EMPTY { why: 'wikiNone' }`.
- No pick → `fillSlot` over `ownership.inSlot(slot)` minus broken, marked and condition-failing ids, with the variant's class (the weapon's class for `mixed` and `null`). A result → `FILL_STAT { basis: 'slotStat', metric, value }`; `null` → `KEEP_EMPTY { why: 'nothingUseful' }`. A slot the table has no list for is handled the same way.

*Step 9.* Every alternative of the `special` list that is found goes to `special` as `{ ref, owned: true, ownedId }`.

*Details and warnings on every pick (§8.8).* `WIKI_EQUAL_ALT { others }` when the pick's tier has other alternatives; `EFFECT { effectText }` when a row of `rowsOf(ownedId)` has an effect and its condition is met — the `melee` text for a melee variant, the `rangedMagicImbued` text for a ranged or magic variant when the found item's name contains "(i)", none otherwise; `NOTE_WIKI { text }` once per note and once per `text` condition; `VARIANT_UNCHARGED { item, version }` for class `uncharged`; `VARIANT_DEGRADED { item, version }` for `degraded`.

*`explain: false`.* The same walk; `skipped`, `details`, `warnings`, `switches` and `alternative` are not filled. The picks must be the same.

*Setup level (§8.8, §16.6).*
- `variantReason`: `VARIANT_USER` when the stored choice selected the variant, else `VARIANT_DEFAULT { filled, listed }`.
- `notes`, in this order: `VARIANT_REQUIRES { requirement, status }` per `requires` condition that is `unmet` or `unknown` (`requirement` is `describeReq`); `ON_TASK { task }` when `onTask` is `true`, or `ON_TASK_UNKNOWN` when it is `'unknown'`, each only when the variant's lists hold task headgear; `MULTI_STYLE`; `LABEL_MISMATCH`; `DOES_NOT_STACK { a, b }` when a salve and task headgear are both picked; `WEAR_NOT_CHECKED`; `BANK_AGE { source, at }`; `CROSSCHECK_MISMATCH` for a variant with `crossCheck: 'bucketMismatch'`; `PAGE_STALE { at }` when the variant's page is stale.
- `blockers`: `BANK_UNKNOWN` when the bank is unknown. Then `slots` is `{}`, `special` is `[]`, and `notes` holds what does not depend on the bank.

*Default variant (§8.2).* `summariseVariants` runs `selectSlots(…, { explain: false })` for every table variant and fills coverage, filled, listed and the weapon (`wikiRow` `null` for a fill). `isDefault` marks the first of `orderVariants`. `defaultVariantId`: the id stored in `account.manual.variantChoice[activity.id]` when the activity still has it (`by: 'user'`); else the first of `orderVariants` (`by: 'default'`); an activity without variants → `null`.

*Step 10 — `checkSetup(result, ctx)`* returns one line per violation:
1. a picked `ownedId` whose `bankId` is not held;
2. a shield pick together with a two-handed weapon pick;
3. an ammo pick that is neither a blessing nor of the kind the weapon takes;
4. an item with quantity 1 picked in two slots;
5. a slot without exactly one primary reason; any reason for which `checkReason` reports a problem;
6. a sentence (through `reasonSentence`) that contains "you do not own", "you don't own" or a brace;
7. task headgear picked while `context.onTask` is not `true`;
8. a set piece picked while its set is not complete;
9. a pick whose variant class is `broken`.

**Tests to write first — `select.test.js`**
- `select: a text ref is never a candidate` and `… a wrong-slot ref is never a candidate`.
- `select: the first found alternative by row, tier and written order is picked` — a synthetic three-row list.
- `select: WIKI_RANK names at most two better items that were not found` and `… skipped holds at most three`.
- `select: a marked item is passed over with SKIP_MARKED_UNUSABLE`.
- `select: a broken copy is passed over with SKIP_BROKEN` — bank holding only id 4896 for a list with Dharok's platebody.
- `select: an uncharged pick carries VARIANT_UNCHARGED` — id 12924 for a list with Toxic blowpipe.
- `select: a group pick names the found member` — "God blessing" with Holy blessing held → pick name `Holy blessing`, detail `WIKI_EQUIVALENT`.
- `select: a pick found through a set item says so` — bank `[12877]`, list with Dharok's helm, set complete and kept.
- `select: Zulrah off task skips the Slayer helmet (i) in row 1 and picks it on a Zulrah task` — mid bank; off task the head pick is another item and `skipped[0]` is `SKIP_NOT_ON_TASK` with state `none`; on task the pick is Slayer helmet (i) with `WIKI_TOP`.
- `select: an unknown task skips task headgear with state unknown`.
- `select: a two-handed pick empties the shield slot`.
- `select: equal row — one-handed wins with a listed shield, two-handed without` — two synthetic banks; the pick carries `TWO_HANDED_CHOICE` with the matching rule and the other weapon is the `alternative`.
- `select: the lower row wins between a one-handed and a two-handed weapon and the loser is the alternative`.
- `select: the label hint passes a better weapon over with SKIP_LABEL and offers it as the alternative`.
- `select: LABEL_MISMATCH drops the hint` — a crossbow variant, a bank with a blowpipe and no crossbow → the blowpipe is picked and the note is present.
- `select: no listed weapon gives a FILL_STAT weapon with OTHER_CANDIDATES`.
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
- `select: the crystal set needs the bow`.
- `select: explain false gives the same picks` — every golden table variant, mid bank.

**Tests to write first — `buildSetup.test.js`**
- `buildSetup: the notes come in the order of §16.6`.
- `buildSetup: ON_TASK and ON_TASK_UNKNOWN appear only when the lists hold task headgear`.
- `buildSetup: DOES_NOT_STACK when a salve and a Slayer helmet are both picked` — Vorkath "Melee", late bank, on task, if both are picked there; else a synthetic variant.
- `buildSetup: no bank section gives BANK_UNKNOWN, no slots` (the Recommended half of R6 is task 12).
- `buildSetup: a stale page adds PAGE_STALE; a bucket-only variant adds CROSSCHECK_MISMATCH`.
- `buildSetup: a variant with an unmet requirement says so`.
- `summariseVariants and buildSetup pick the same items` — weapon name and `filled` agree for every golden table variant and the three banks.
- `defaultVariantId: the stored choice wins while the variant exists, and is ignored when it does not`.
- `buildSetup: building twice gives the same result` (§18.3 invariant 11).

**Tests to write first — `golden.test.js`** (§18.1; mid bank unless stated)
- `golden: Vorkath mid bank picks Rune crossbow, Anti-dragon shield, Ruby bolts (e)` — variant "Ranged": weapon Rune crossbow at wiki row 5, shield Anti-dragon shield at row 2, ammunition Ruby bolts (e) at row 2, `alternative` Toxic blowpipe with kind `notLabel`.
- `golden: Vorkath late bank decides the Void set` — the set decision runs for `void` (head, body, legs and hands list its pieces); pin which way it went and the coverage of both walks in a comment.
- `golden: Vorkath "Melee" — Torva full helm and Slayer helmet (i) are equal alternatives in row 1`.
- `golden: Zulrah — the default variant is "Ranged"` — coverage asserted to two decimals after working it out from the picks; it must lie within 0.05 of 0.61 (§20.1), else stop and report.
- `golden: K'ril Tsutsaroth — the default variant is "Melee", 8 of 11 slots, the weapon is a FILL_STAT pick` — coverage within 0.05 of 0.42; no listed weapon is found in any of the five variants.
- `golden: Doom of Mokhaiotl — wrong-slot items are never picked` — all three banks, all three variants.
- `golden: Inferno — the dart in the ammo list is never the ammunition`.
- `golden: Fortis Colosseum — MULTI_STYLE is noted and switches are listed`.
- `golden: One-defence pure — weapon, 2h and shield lists give no shield with a two-handed weapon`.
- `golden: Free-to-play Melee training — a Rune god armour piece is picked through the group` — early bank plus one god platebody, if the early bank has none.

**Tests to write first — `invariants.test.js`** (§18.3)
- For every golden page, every table variant, each of the three banks and `onTask` in `true`, `false`, `'unknown'`: `checkSetup` returns `[]`. One `it` per page so a failure names the page.
- `invariants: a Slayer helmet or Black mask is picked only on task` and `… a set piece only with its set` — asserted directly on the results as well, not only through `checkSetup`.
- `invariants: checkSetup reports a planted violation` — one tampered result per rule 1 to 9.
- `invariants: no source file contains "you do not own" or "you don't own"` — reads every file under `src/`.

**Acceptance.** The three checks. The report states the Zulrah and K'ril coverages and the Void decision for the late bank.

**Commit.** `feat: pick gear from the synced bank with one reason per slot`

---

### Task 12 — Inventory advice, the Recommended mode and the complete setup

**Files**
- Create: `src/shared/setup/inventory.js`, `src/shared/setup/recommended.js`
- Modify: `src/shared/setup/buildSetup.js`, `test/shared/setup/data.js` (adds `classIndex()`)
- Test: `test/shared/setup/inventory.test.js`, `test/shared/setup/recommended.test.js`, `test/shared/setup/buildSetup.test.js`, `test/shared/setup/golden.test.js`, `test/shared/setup/invariants.test.js`

**Interfaces**
- Consumes: tasks 4, 5, 9, 11; `midPrice` (`src/shared/prices.js`).
- Produces: `buildClassIndex`, `annotateInventory`, `supplyGaps`, `recommendedSlots`; `buildSetup` complete for both modes and for example variants; `checkSetup` with the inventory rule.

**Behaviour — class index (§10.4)**
1. A member's ids are the union of `idsOfPage` over its pages. A member with `all: true` is found only when every page has a held id. `classOf(itemId)` is the class whose member has the id's page. `unblighted(page)`: for a page that starts with the table's `blightedPrefix`, the rest with its first letter in upper case, when the index has that page.

**Behaviour — annotating (§10.1 to §10.3)**
2. `need` and `have`. Cells with the same wiki name are one group. `need` is the number of cells of the group, or the sum of the amounts when the cells are stacks. `have` is `ownership.total(ref.exactIds)`. `have` never exceeds what is held.
3. Each cell gets one status and one reason, by the first rule that applies:
   1. `kind: 'unresolved'` → `unresolved`, `INV_UNRESOLVED { raw }`.
   2. A class placeholder → `placeholder`. `chosen` is the first found member in the class's order (for `{{MinPrice}}`, the first found of its items as written). Reason `INV_PLACEHOLDER { clsText, chosen }` or `INV_PLACEHOLDER_NONE { clsText }`. `clsText` is the class's text; for `{{MinPrice}}`, its item names joined with " or ".
   3. The item is equipment (`index.equipmentFor(ref.displayId)` exists) → a gear switch. Found → `owned`, `INV_SWITCH`. Not found and the item is in the variant's `special` list → the first found item of that list is `chosen`, status `substitute`, reason `INV_SWITCH`. Otherwise `missing`, `INV_SWITCH_MISSING { item }`.
   4. A cell naming Rune pouch is `owned` when a Rune pouch or a Divine rune pouch is held. A cell naming Divine rune pouch with only a Rune pouch held is `partial`, `INV_PARTIAL { have: 0, need }`.
   5. `have ≥ need` → `owned`, `INV_WIKI { have, need }`.
   6. The name is a dose and the potions of all doses of its page together reach `need` → `otherDose`, `INV_DOSE { wikiItem, found }`, `found` being the name of the held dose with the largest quantity.
   7. Something of the page family is held → `partial`, `INV_PARTIAL { have, need }`, where `have` counts the whole family.
   8. `bank` mode only. Nothing of the family is held and: the item's class has another found member → that member; else a fallback of the class has a found member allowed by `onlyMembers` → that member, with the cell's `warning` set to the fallback's `warn` reason (`INV_NEEDS_SHIELD { chosen }`); else `unblighted(page)` is held → it. Status `substitute`, `chosen` set, reason `INV_SUB_CLASS { wikiItem, chosen, clsText }` with the text of the chosen item's class.
   9. Otherwise `missing`, `INV_MISSING { item, price }`, the price being `midPrice` of the display id when prices are known.
   Cooked karambwan and Saradomin brew are in no class and therefore end at rule 9.
4. `lines`: one per group in order of first appearance, with the group's `need`, `have`, status and reason; then one line with `INV_SWITCH` for each item of `Selection.special` that the grid does not already name.
5. `runePouch`: each rune with `need` (its amount, else 1) and `have`; `pouchFound` is `'divine'`, `'rune'` or `false`; reason `INV_RUNES { runes }` with the rune names.
6. A noted cell keeps `noted: true`; noted and unnoted quantities count the same. `overflow` cells are annotated like the others. The grid keeps its 28 cells in wiki order.
7. In `recommended` mode rule 8 is skipped.
8. With an unknown bank every item cell is annotated with `have: 0` and the status its rule gives; the setup's `BANK_UNKNOWN` is what tells the reader why.
9. `supplyGaps(variant, ctx)` (§13.3): empty when the bank is unknown. For the variant's first wiki inventory and each of the classes `superAntifire`, `antifire`, `antivenom`, `antipoison`: when a cell names a member of the class and neither the class nor an allowed fallback has a found member → `SUPPLY_MISSING { clsText }`. Independently of any inventory: no member of `food` found → `SUPPLY_MISSING` for food; the same for `prayerRestore`.

**Behaviour — Recommended (§8.7)**
10. `recommendedSlots` returns every list of the table, `twoHanded` and `special` included, row by row as parsed: `lead`, `text`, parts, tiers, alternatives.
11. An alternative is `owned` when `ownership.find(ref)` finds something and the ref resolves to at least one equipment row (§6.5: names that are no equipment are never ticked). `ownedName` is the found item's name when it differs from the wiki name. `price` is `midPrice` of the display id for an alternative that is not owned, is of kind `item` and has a price; else `null`. `tradeable` is `index.isTradeable(displayId)`. `notes` are the note texts in full. `conditions` lists the alternative's conditions other than `text`, each with a short text ("on task", "full Void set", "with the listed weapon", else `describeReq`) and its status.
12. `firstOwned` is the first (row, tier) of the first parts that has an owned alternative with `slotOk`.
13. Nothing is summed. No field holds a total.

**Behaviour — `buildSetup` complete**
14. `inventories`: every wiki inventory of the variant, annotated, in page order. `loadouts`: every example loadout of the variant with an owned mark per worn item.
15. Mode `recommended`: `slots` from `recommendedSlots`; `special: []`; `notes`: `ON_TASK` or `ON_TASK_UNKNOWN` (same rule), `MULTI_STYLE`, `BANK_AGE` or, with an unknown bank, `BANK_UNKNOWN` as a note, `CROSSCHECK_MISMATCH`, `PAGE_STALE`; `blockers: []`. `variantReason` as in bank mode.
16. A variant of kind `example`: `slots: {}` in both modes, its loadout in `loadouts`, its inventory in `inventories`.
17. `checkSetup` adds rule 10: every inventory has 28 cells, and no cell's or line's `have` exceeds `ownership.total` of its ids.

**Tests to write first — `inventory.test.js`**
- `classIndex: classOf finds a potion of any dose`; `… a member that needs two potions is found only with both`; `… unblighted("Blighted manta ray") is "Manta ray"`.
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
- `inventory: a blighted item is replaced by its plain version, never the reverse`.
- `inventory: Cooked karambwan and Saradomin brew are never substituted`.
- `inventory: a gear switch is found, replaced from the special list, or missing`.
- `inventory: a Divine rune pouch satisfies a Rune pouch cell; a Rune pouch only partly satisfies a Divine one`.
- `inventory: rune pouch runes carry have and need` and `… pouchFound`.
- `inventory: an unresolved cell is shown as written`.
- `inventory: a missing item carries its price when prices are known and none when they are not`.
- `inventory: Recommended mode does not substitute`.
- `inventory: an overflow cell is annotated and the grid keeps 28 cells`.
- `inventory: found special-attack weapons are added as lines, not as cells`.
- `supplyGaps: nothing for an unknown bank`; `… food and prayer restore are named when none is found`; `… an antifire cell with no antifire and no super antifire is named`; `… an anti-venom cell is covered by Antidote++`.

**Tests to write first — `recommended.test.js`**
- `recommended: the rows equal the parsed table` — Vorkath `#g0`: every slot, row, part, tier and wiki name in the same order.
- `recommended: a tick appears exactly on items found in the bank` — mid bank.
- `recommended: a group is ticked when a member is found and names the member`.
- `recommended: a name that is no equipment is never ticked` — "Trouver parchment" held.
- `recommended: an item without a price has price null, never 0`; `… an owned item has no price`; `… an untradeable item is marked as such`.
- `recommended: conditions carry their status` — Slayer helmet (i) off task → "on task", `unmet`.
- `recommended: firstOwned points at the first row with a found item`.
- `recommended: no field of the result is a total` — no key named like total, sum or cost anywhere in the result.

**Tests to write first — additions**
- `buildSetup: no bank section gives BANK_UNKNOWN, no slots, and Recommended still builds` — mid account without its bank section: bank mode has the blocker and `{}`; recommended mode has all rows, no tick, and `BANK_UNKNOWN` among its notes.
- `buildSetup: no slayer section gives ON_TASK_UNKNOWN and skips the Slayer helmet` (§18.2).
- `buildSetup: an example variant shows its loadout with owned marks in both modes` — Zulrah `#l3` "Ranged Only".
- `golden: Vorkath — the inventory pairs through the style and its placeholders are class cells` — `#g0` has one inventory; its `{{Cheap food}}` and `{{Cheap prayer}}` cells are `placeholder`.
- `golden: Zulrah — table variants have no inventory, the five loadouts have one`.
- `golden: Yama — every variant's inventories are annotated without loss`.
- `invariants`: rule 10 for every golden page, variant and bank; `… Recommended rows equal the parsed table and show no total` for every golden table variant.

**Acceptance.** The three checks.

**Commit.** `feat: annotate wiki inventories and add the Recommended setup`

---

### Task 13 — Boss page and Bossing Ladder parsers

**Files**
- Create: `src/shared/bosses/bossPage.js`, `src/shared/bosses/ladder.js`
- Modify: `src/main/wiki/bossSources.js` (the `boss-pages` loader validates with the two parsers), `test/shared/setup/data.js` (adds `bossRows()`, `ladderRows()`)
- Test: `test/shared/bosses/bossPage.test.js`, `test/shared/bosses/ladder.test.js`, `test/main/wiki/bossSources.test.js`

**Interfaces**
- Consumes: `stripInert`, `findTemplates`, `plainText`, `headingPathAt` (task 6); `SKILLS` (`src/shared/skills.js`).
- Produces: `parseBossPage`, `parseLadder` (contract 5.12).

**Behaviour — `Boss` page (§13.1, D8, D9)**
1. Tables run from a line starting `{|` to a line starting `|}`. Header cells are the lines starting `!`; the first header spans two columns (name and picture), so a data row has one cell more than there are headers. Rows are separated by lines starting `|-`. A cell is a line starting `|`; following lines that start with neither `|` nor `!` continue it. A leading `style="…"|` is cut off a cell.
2. A row's `names` are the link targets of its first cell (`[[Brutus]] &<br/>[[Demonic Brutus]]` gives two). `section` is the heading path joined with " > ".
3. A table without a header "Requirements" gives rows with `lines: []` and `hard: []`.
4. The requirements cell is split into lines at `<br>` in any spelling. Empty lines and `{{NA}}` are dropped.
5. Each line ends with a connector or none: ", or" and "or" → `or`; "and" → `and`. The connector is cut off before the line is read.
6. A line becomes one requirement:
   - `{{SCP|Quest}} [[Q]]` (the word in any case) → `{ t: 'quest', quest: Q, state: 'completed' }`; with "(partially)" after the link, `state: 'started'`. Several such on one line joined by "or" → `any`.
   - `{{SCP|diary}} [[Page|Label]]` → `{ t: 'diary', area, tier }` with the tier from the label's first word (easy, medium, hard, elite) and the area from the link target without " Diary"; unreadable → `manual`.
   - `{{SCP|Combat|N…}}` followed by a footnote → dropped (D8). Without a footnote → `{ t: 'combat', level: N }`.
   - `{{SCP|<Skill>|N…}}` for a skill name → `{ t: 'skill', skill, level: N }`.
   - `{{plink|X…}}` → `{ t: 'item', anyOf: [], names: [X] }`. "(x2)" is ignored. With "(first time only)" → `{ t: 'any', of: [{ t: 'kc', boss: '$self', n: 1 }, item] }`.
   - `[[A]] or [[B]] Slayer task`, `[[A]] Slayer task` → `{ t: 'slayerTask', monsters: [A, B] }`.
   - Anything else, including a line with a bracketed remark other than the three above → `{ t: 'manual', text }` with the line's plain text.
   Footnotes on other lines are removed before reading.
7. Lines are combined with `and` binding tighter than `or`; a line without a connector ends its group. `hard` is the list of groups in order: a group of one line is that requirement, otherwise an `any` whose parts are single requirements or `all`s.

**Behaviour — `Guide:Bossing Ladder` (§13.1)**
8. A level-2 heading containing "tier" sets the tier: Easy, Medium, Hard, Elite, Master, Grandmaster. Rows of the tables under it belong to it.
9. A row's `names` are the first positional parameter of every `{{Plink|…}}` in its first cell and every plain link target there. `label` is the first Plink's `txt` parameter, else the names joined with " & "; plain text after the last template (such as "(Solo)") is appended.
10. The second cell is split into blocks at blank lines. In a block, the whole word "or" in any case, outside templates, separates alternatives. An alternative's levels are its `{{SCP|<Skill>|N}}` and `{{SCP|<Skill>|N+}}` entries for skill names. Alternatives and blocks without a level are dropped. `quests` are the link targets after each `{{SCP|Quest}}` in the cell.

**Behaviour — loader**
11. `boss-pages` fails when `parseBossPage` gives fewer than 40 rows with a name or fewer than 30 rows with requirement lines, or when `parseLadder` gives fewer than six tiers or fewer than 50 rows. These replace the two text checks of task 8.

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

**Acceptance.** The three checks.

**Commit.** `feat: parse the Boss page and the Bossing Ladder`

---

### Task 14 — The boss catalogue table (`boss-keys.json`)

Data curation. The only logic is the validator.

**Files**
- Create: `src/shared/data/boss-keys.json`, `scripts/data/build-boss-keys.mjs`
- Modify: `src/shared/data/index.js` (adds `bossKeys`), `src/shared/data/validate.js` (adds `validateBossKeys`)
- Test: `test/shared/data/bossKeys.test.js`

**Interfaces**
- Consumes: `parseBossPage`, `parseLadder` (task 13); `normaliseMonsterRows` (task 8); `loadSaved` (task 3); `test/fixtures/hiscores-main.json`.
- Produces: `boss-keys.json` and `validateBossKeys` (contract 5.6).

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
- Modify: `test/shared/setup/data.js` (adds `catalogue()`, `entry(key)`, `readinessFor(key, account)`); `scripts/fixtures/setup-extra-names.json` gains the item names of the Boss page's requirement lines (Giant key, Mossy key, Brittle key, Mith grapple, Rope, Spade, Hammer, Pet rock, Rune thrownaxe, Knife, Aranea boots, Dark totem and the rest), after which the fixtures are re-cut
- Test: `test/shared/bosses/catalogue.test.js`, `test/shared/bosses/onTask.test.js`, `test/shared/bosses/readiness.test.js`

**Interfaces**
- Consumes: tasks 2, 4, 9, 11, 12, 13, 14.
- Produces: `buildCatalogue`, `bossOnTask`, `buildReadiness`, `sortReadiness` (contract 5.12).

**Behaviour — catalogue (§13.1, §13.6, §13.7)**
1. One `BossEntry` per row of `boss-keys.json`, in table order.
2. `activity`: `buildActivity` over the parsed pages of `strategyPage` and `morePages` that `pages(title)` returns, id `boss:<key>`, kind `boss`, title the row's name, role `strategy`. No such page, or no variant on them → `null`.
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
   `taskName` is the entry's name in the first case and the category in the second. Otherwise `false`, with the account's task as `taskName`.

**Behaviour — readiness (§13.2 to §13.5)**
9. Each hard requirement is evaluated with `evaluateReq`; `onTaskFor` answers with the entry's own `bossOnTask`; `kcOf` with rule 13. `met` → `REQ_MET { text }` in `positives`; `unmet` → `REQ_MISSING { text, have }` in `blockers` (`have` for a single level); `unknown` → `REQ_UNKNOWN { text }` in `unknowns`. `text` is `describeReq`.
10. `state`: `locked` when a hard requirement is `unmet`; else `unknown` when one is `unknown` or `hard` is `null` (then `unknowns` holds `REQ_UNKNOWN { text: "the wiki's requirements for this boss" }`); else `caution` when `cautions` is not empty; else `ready`.
11. `soft`: every level of every block, with `have` and status `met`, `short` or `unknown`. A block is satisfied when one of its alternatives has every level `met`. For an unsatisfied block, the alternative with the fewest `short` levels (the first on a tie) gives one `STAT_SHORT { skill, have, recommended }` per short level; levels whose status is `unknown` give nothing. `STAT_OK { n }` joins `positives` when there is at least one block and every block is satisfied; n is the number of levels in the satisfying alternatives.
12. Gear, only with a known bank and an activity that has table variants: the variant of `defaultVariantId` gives `gear`. Its weapon is a wiki pick → `GEAR_OK { filled, listed, weapon, row }` in `positives`. Its weapon is a fill or missing → `GEAR_GAP { variant }` in `cautions` and in `gear.gaps`. `supplyGaps` of that variant go to `supplies` and `cautions`. With an unknown bank `gear` is `null`, `supplies` is `[]`, and `unknowns` gets `BANK_UNKNOWN`; this does not change the state.
13. Experience: `kc` is the higher of `activities[entry.hiscores]` and `rlKillcount[entry.rlKey]`, `null` when neither exists; `pb` is `rlPersonalBest[entry.rlKey]` or `null`. `experience.reason` is `EXPERIENCE { kc, pb }` when `kc` is above 0 (also in `positives`), else `EXPERIENCE_NONE`.
14. Combat Achievements: when the account's `ca` section has task lists and the entry has `caTasks`, join by task name and tier without regard to case; `experience.ca = { done, total }`, and `CA_PROGRESS` joins `positives` when `done` is at least 1. Otherwise `ca` is `null`.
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
- `onTask: a category of the boss's own rows counts` — task "Blue dragons" → `true` for Vorkath with `taskName 'Blue Dragons'`; task "Abyssal demons" → `true` for Abyssal Sire.
- `onTask: another task is false`.
- `readiness: locked by a missing quest` — Vorkath without Dragon Slayer II → `locked`, `stateReason` `REQ_MISSING { text: 'Dragon Slayer II' }`.
- `readiness: unknown when the quest section is missing`.
- `readiness: a level blocker names the account's level` — Kraken with Slayer 80 → `REQ_MISSING { text: 'Slayer 87', have: 80 }`.
- `readiness: an active Slayer task is a blocker while the task does not match` — Kraken off task.
- `readiness: caution for a short recommended level` — one `STAT_SHORT` per short level of the chosen alternative.
- `readiness: an alternative that is met satisfies its block` — Giant Mole with Magic 60 and Attack 40 → no `STAT_SHORT`.
- `readiness: STAT_OK counts the levels`.
- `readiness: GEAR_OK names the weapon and its wiki row` — Vorkath, mid bank: weapon Rune crossbow, row 5.
- `readiness: GEAR_GAP when the default variant's weapon is a fill` — K'ril Tsutsaroth, mid bank: `GEAR_GAP { variant: 'Melee' }`, state `caution` when the hard requirements are met.
- `readiness: SUPPLY_MISSING for food when none is found`.
- `readiness: unknown bank gives gear null and no gear caution` — `unknowns` holds `BANK_UNKNOWN`, `cautions` has no `GEAR_GAP` or `SUPPLY_MISSING`.
- `readiness: kill count is the higher of the two sources; best time comes from RuneLite`.
- `readiness: no kills recorded` — `EXPERIENCE_NONE`, `kc null`.
- `readiness: Combat Achievements are joined by name and tier`; `… are null without the task list`.
- `readiness: the guide rate is shown as the guide's and does not change the order`.
- `readiness: ready needs every hard requirement met and no caution`.
- `readiness: hard null gives unknown`.
- `sortReadiness: state, then tier, then name`.
- `readiness: the result is plain JSON and has no DPS or kill-time field`.

**Acceptance.** The three checks.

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
3. **Account cache.** One entry, for the last account asked about, keyed by account id, account revision and the dataset-only key. It holds the setup context, each boss's task context, variant summaries and readiness row, the finished list view, and the `SetupResult`s already built, keyed by activity id, variant id, mode, `onTask` and the `prices` fetch time.
4. `bosses(accountId)`: asks the registry for every dataset it needs (as `bank()` does, so a stale copy is used at once and a refresh arrives as `data-status`). `missing` names those with no copy. For every boss, with `yieldImpl()` between bosses: task context from `bossOnTask`; `summariseVariants` when the entry has an activity; `buildReadiness`. Rows are sorted. `mode` is `settings.get().setupMode`. A boss whose row throws is logged with its key and the error message, left out, and counted in `errors`.
5. The list never builds a full `SetupResult`.
6. `setup(accountId, { activityId, variantId, onTask })`: the boss with that key, else `null`. `onTask: true` makes the task context `{ onTask: true, taskName: <boss name> }`; otherwise it is the boss's own. The variant is `variantId` when the activity has it, else `defaultVariantId`. `result` is `buildSetup` in the settings' mode, and `null` when the entry has no activity or `equipment` is missing. `extras` are the activity's unpaired inventories, annotated in the same mode.
7. `chooseVariant(accountId, activityId, variantId)`: when the activity has the variant, `store.setManual(accountId, { variantChoice: { ...current, [activityId]: variantId } })` and `true`; otherwise `false`.
8. `warm()`: builds the dataset-only cache in the background. It never rejects; a failure is logged by message.
9. `selfCheck(accountId)`: for every boss with an activity, every variant and both modes, `buildSetup` then `checkSetup`; returns the violations, each prefixed with the activity id and variant id; yields between bosses.
10. Degraded starts. Without `item-index` the index is partial and setups are still built. Without `gear-tables` or `equipment` every row has `hasSetup: false`. Without `boss-pages` every row's state is `unknown`. Without `prices` no price is shown. None of these throws.
11. Everything the engines return is plain JSON: `structuredClone` succeeds and nothing is lost.
12. IPC: the three channels of 5.13 with their argument checks. `bossesList` and `setupGet` answer `null` without an active account; `setupChoose` answers `false`.
13. Preload: `bosses.list`, `setup.get`, `setup.choose` as in 5.13.
14. `src/main/index.js`: `createEngines` gets `settings` and `tables`; after the start-up dataset requests have settled, `engines.warm()` is called and not awaited.

**Tests to write first — `engines.test.js`** (datasets come from a real `createDatasets` whose definitions return fixture values built with the shared normalisers, as the file already does for the Bank view)
- `engines: bosses() lists all 71 bosses` — the golden bosses (vorkath, zulrah, kril-tsutsaroth, dagannoth-prime, dagannoth-rex, dagannoth-supreme, tzkal-zuk, chambers-of-xeric, doom-of-mokhaiotl, sol-heredit, yama) have `hasSetup: true`.
- `engines: bosses() yields between bosses` — the `yieldImpl` spy is called at least 71 times on a cold call.
- `engines: a second call with the same revisions rebuilds nothing` — spies on `buildCatalogue`, `parsePage` and `summariseVariants` count no further call; the same view object is returned.
- `engines: a new account revision keeps the catalogue and redoes the readiness`.
- `engines: a new dataset copy rebuilds the catalogue` and `… new prices rebuild neither`.
- `engines: bosses() never builds a full setup` — spy on `buildSetup`.
- `engines: setup() builds the one setup that was asked for, once`.
- `engines: setup() uses the mode of the settings`.
- `engines: setup() takes the stored variant choice, and the default when the choice names no variant`.
- `engines: setup() with onTask true includes the Slayer helmet` — Zulrah, mid bank.
- `engines: setup() for a boss without activity answers result null`; `… for an unknown activity answers null`.
- `engines: bosses() without gear-tables lists every boss with hasSetup false and names the missing datasets`.
- `engines: without item-index the golden bosses still have setups`.
- `engines: without boss-pages every state is unknown`.
- `engines: a boss whose row throws is left out and counted`.
- `engines: chooseVariant merges into the stored map` and `… refuses a variant the activity does not have`.
- `engines: selfCheck reports nothing for the three banks`.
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

**Acceptance.** The three checks, and `npm run package` exits 0.

**Commit.** `feat: serve the boss list and setups from cached engines`

---

### Task 17 — Setup panel components

**Files**
- Create: `src/renderer/components/reasonLine.js`, `src/renderer/components/inventoryGrid.js`, `src/renderer/components/setupPanel.js`, `src/renderer/styles/setup.css`
- Modify: `test/renderer/views/samples.js` (adds `setupView(kind)` and `bossList()`, built with `test/shared/setup/data.js` from the fixtures: kinds `bank`, `recommended`, `bankUnknown`, `example`, `noData`, `hostile`)
- Test: `test/renderer/components/reasonLine.test.js`, `inventoryGrid.test.js`, `setupPanel.test.js`

`setup.css` is imported by `setupPanel.js`. Because of the dead-style rule (constraint 16) the components and their stylesheet are written together; a class is added to the stylesheet only when the markup uses it.

**Interfaces**
- Consumes: `reasonSentence`, `PROVENANCE_LABELS`, `formatGp`, `formatDay`, `itemIcon`, `html`; the shapes of 5.10 and 5.13.
- Produces: contract 5.14 for the three components.

**Behaviour** (§16)
1. `reasonLine`: one block with the sentence from `reasonSentence(reason, { now })`, a class for the severity, and a small tag with `PROVENANCE_LABELS[provenance]`.
2. `setupPanel(view, state)` lays out, top to bottom:
   1. the mode switch (§16.1): two buttons "From my bank" and "Recommended (wiki)", `data-action="setup-mode"` with `data-mode`, the active one marked with `aria-pressed="true"`;
   2. the variant strip (§16.2): one button per variant in wiki order, `data-action="setup-variant"` with `data-variant`; it shows the label, the style when it differs from the label, "N of M slots" when coverage is known, and the marks "default", "special purpose", "needs <requirement text>" for an unmet requirement, "wiki example" for kind `example`; the chosen one is marked;
   3. the blockers; in bank mode with `BANK_UNKNOWN`, a button "Show the wiki's recommendation" (`setup-mode`, mode `recommended`);
   4. the notes in the order of §16.6: the variant reason and `VARIANT_REQUIRES`; `ON_TASK` or `ON_TASK_UNKNOWN`, and next to it, whenever `context.onTask` is not `true` or `state.onTask` is set, the switch "I am on a Slayer task for this boss" (`data-action="setup-on-task"`, pressed when `state.onTask`); `WEAR_NOT_CHECKED`; `MULTI_STYLE` and `LABEL_MISMATCH`; `DOES_NOT_STACK`; `BANK_AGE`; then `PAGE_STALE` or `CROSSCHECK_MISMATCH` when present, else the source line "From the wiki page {page}, tab {label}, read {date}" as a button that opens the page (`open-external`, URL `https://oldschool.runescape.wiki/w/` plus the title with spaces as underscores, percent-encoded);
   5. the slots;
   6. "Carry": the `special` items (bank mode);
   7. the example loadouts of the variant, one item per slot with its tick;
   8. the inventory: when there are several, one tab button per inventory (`setup-inventory`, `data-index`), and the grid of `state.inventoryTab` (0 when unset or out of range);
   9. "Other wiki setups on this page": every entry of `view.extras` as a grid under its label.
3. Bank slots (§16.3): the 11 worn slots in the order of `WORN_SLOTS`. A row shows the icon, the item name or "Empty", the primary reason, and every warning. A button (`setup-toggle`, `data-slot`) expands it; expanded it shows, in this order, the details, the passed-over items with their reasons (at most three), the alternative, the switch items, and, when there is a pick, the button "I can't use this" (`setup-unusable`, `data-item` the pick's `ownedId`). The row's element has the id `setup-slot-<slot>`.
4. Recommended slots (§16.4): for every list of the table, each row with its lead text, parts, tiers and alternatives laid out as on the wiki ("+" between parts, ">" between tiers, "/" between alternatives). An alternative shows its icon and wiki name, a tick when owned (with the found member's name when it differs), for an item that is not owned its price ("about 1.25M") or "untradeable" when `tradeable` is `false` and nothing when neither is known, every note in full, and each condition as "text: yes", "text: no" or "text: not known". The row of `firstOwned` is highlighted. Nothing is summed.
5. `inventoryGrid` (§16.5): 28 cells in wiki order, four across for orientation `v` and seven across for `h`; an empty cell is an empty box. A cell shows the icon of `chosen` when set, else of its own item, a status mark with a class per status and a text alternative (found, partly found, other dose, substitute, placeholder, not found, not matched), a "noted" mark, the stack amount, and its reason sentence as the title. Under the grid: the overflow cells; one line per entry of `lines` with "have / need" and the reason sentence; each cell warning once; the rune pouch runes with have and need, the pouch that was found, and the `INV_RUNES` sentence.
6. `view.result` is `null`: the panel shows the mode switch and the notice "Setup data from the OSRS Wiki is not available yet. Check the connection, then use Refresh data under Settings.", followed by the labels of `view.missing`.
7. Every value goes through `html`. The components import no clock and change neither argument.

**Tests to write first**
- `reasonLine: shows the sentence, the provenance and the severity` — `WIKI_RANK` → "Wiki choice 2 of 5 for this slot." with the tag "Wiki".
- `reasonLine: a parameter with markup is escaped` — `NOTE_WIKI` with `HOSTILE` → `HOSTILE_ESCAPED` in the output and no `<img`.
- `reasonLine: BANK_AGE follows now` — the same reason rendered with two values of `now` differs.
- `inventoryGrid: 28 cells in wiki order` — the k-th cell box holds the k-th cell's item.
- `inventoryGrid: every status has its mark and its text alternative`.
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
- `setupPanel: bank unknown shows BANK_UNKNOWN and the button to the wiki's recommendation`.
- `setupPanel: the on-task switch appears while the account is not on task`.
- `setupPanel: the source line opens the wiki page` — its URL passes `isAllowedExternal`; `… PAGE_STALE replaces the source line`.
- `setupPanel (recommended): ticks equal the owned alternatives`; `… the first owned row is highlighted`; `… a price for a missing item, "untradeable" for one without`; `… conditions show their status`.
- `setupPanel: Recommended shows no total` — the markup has no "total", "sum" or "set price".
- `setupPanel: an example variant shows its loadout and inventory`.
- `setupPanel: several inventories get tabs and the chosen one is drawn`.
- `setupPanel: without a result it says the data is missing and lists the datasets`.
- `setupPanel: hostile note, label, item name and raw cell are escaped` — the `hostile` sample has the `HOSTILE` string as a note text, a variant label, a wiki name, an unresolved cell's raw text and a page title; the markup holds no `<img` that is not an item icon and no `onerror`.
- `setupPanel: names only the actions of 5.14` and `… loads images from the wiki only`.
- `setupPanel: renders from its arguments alone` — frozen arguments; two clock times, one `now` → equal markup.

**Acceptance.** The three checks.

**Commit.** `feat: add the setup panel with slot rows, reasons and the inventory grid`

---

### Task 18 — Bosses view, the mode switch and the Settings entry

**Files**
- Create: `src/renderer/views/bosses.js`, `src/renderer/styles/bosses.css`
- Modify: `src/renderer/views/index.js`, `src/renderer/views/settings.js`, `src/renderer/loader.js`, `src/renderer/index.js`
- Test: `test/renderer/views/bosses.test.js`, `test/renderer/views/index.test.js`, `test/renderer/views/settings.test.js`, `test/renderer/loader.test.js`, `test/renderer/views/samples.js`

**Interfaces**
- Consumes: contracts 5.13, 5.14; `setupPanel`, `reasonLine`, `reasonList`.
- Produces: the Bosses view; `view.load(api, state)`; `view.smoke`.

**Behaviour**
1. (D13) `loader.js` calls `view.load(api, state)`. `renderer/index.js`, in a smoke run, after each view is on screen, awaits `view.smoke(getContext)` when the view defines it, `getContext` being the function that returns the current handler context.
2. The registry is Account, Bank, Bosses, Settings.
3. `load(api, state)`: `list = await api.bosses.list()`. While `state.open` is set, `setup = await api.setup.get('boss:' + state.open, state.variant?.[state.open] ?? null, { onTask: state.onTask?.[state.open] === true })`; else `null`.
4. `render`, with no account (`list` is `null`): the empty state of the Bank view's kind, with a button to Account. With `list.missing` not empty: a notice "Some wiki data is not downloaded yet: <labels>. Rows may be incomplete. Check the connection, then use Refresh data under Settings."
5. The list (§13.4), while no boss is open:
   - filters: a select for the state (All, Ready, Caution, Not known, Locked), a select for the ladder tier, a checkbox "No kills recorded"; `data-input` `boss-state`, `boss-tier`, `boss-no-kills`. A change replaces the inside of `#boss-list` only.
   - rows in the order the main process sent. `ready` and `caution` rows are shown expanded: name, state, tier, the kill-count line (`experience.reason`), the Combat Achievement line, the guide line, then positives, cautions and unknowns as reason lines, and the recommended levels with the account's levels. `unknown` and `locked` rows follow under the heading "Not yet", collapsed to name, state and the `stateReason` sentence.
   - a row with `hasSetup` has a button "Setup" (`data-action="open-boss"`, `data-boss` the key); every row has a button that opens its wiki page (`open-external`).
   - the state is worded Ready, Caution, Not known, Locked.
6. The detail, while `state.open` names a row of the list: a button "All bosses" (`close-boss`), the boss's name and state, its four reason lists in full, the experience, Combat Achievement and guide lines, and `setupPanel(data.setup, state)`. A boss without a setup shows the line "The wiki has no gear table for this boss." in place of the panel. A `state.open` that names no row is treated as not set.
7. Actions:
   - `open-boss`: sets `state.open`, clears `state.expanded` and `state.inventoryTab`, reloads. `close-boss`: unsets `state.open`, reloads.
   - `setup-mode`: `api.settings.set({ setupMode })`, then reloads.
   - `setup-variant`: remembers the variant in `state.variant[open]`, calls `api.setup.choose('boss:' + open, variantId)`, clears `state.expanded` and `state.inventoryTab`, reloads.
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
- `bosses view: load asks for the open boss's setup with the remembered variant and on-task switch`.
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
- `bosses view: setup-mode stores the mode`; `… setup-variant stores the choice under boss:<key>`; `… setup-unusable appends the id once`; `… setup-on-task flips the switch for the open boss only`; `… setup-toggle and setup-inventory change the state`.
- `bosses view: smoke opens one setup in both modes` — a fake context whose `reload` re-renders: `api.settings.set` is called with `recommended` and with `bank`, and `state.open` is unset at the end.
- `bosses view: smoke does nothing without a setup row`.
- `bosses view: hostile boss name and requirement text are escaped`.

**Tests to write first — the rest**
- `loader: load receives the view's state`.
- `view registry: lists Account, Bank, Bosses and Settings`; `SAMPLES.bosses` gets the fresh-install sample `{ list: null, setup: null }`, a list, a list with missing datasets, and one detail per `setupView` kind; `STATES` gets `{ open: 'vorkath' }`, `{ open: 'vorkath', expanded: { weapon: true }, inventoryTab: 1, onTask: { vorkath: true } }` and `{ filter: { state: 'locked', tier: 'Elite', noKills: true } }`. The shape test accepts an optional `smoke` function. All existing registry tests then run for the Bosses view: every action and input used and defined, links allowed, images from the wiki only, pure in `state.now`, no image on a fresh install.
- `settings view: shows the setup mode and stores a new choice`.
- `settings view: counts the items marked as not usable and clears the marks`; `… shows no count without an active account`.

**Acceptance.** The three checks, and `npm run package` exits 0. `npm start`, with the profile of `scripts/dev-profile.mjs`, shows the Bosses entry in the sidebar (a manual look, reported in one sentence).

**Commit.** `feat: add the Bosses view with readiness and setups in both modes`

---

### Task 19 — Stage verification

**Files**
- Create: `scripts/smoke-profile.mjs`, `scripts/dry-run.mjs`
- Modify: `scripts/smoke.mjs`, `src/main/index.js`, `src/main/smoke.js`
- Test: `test/main/smoke.test.js`, `test/scripts/smokeProfile.test.js`, `test/scripts/dryRunReport.test.js`

**Interfaces**
- Consumes: everything.
- Produces:

```js
// src/main/smoke.js — createSmokeCheck() gains
//   hold(promise)   the verdict waits until the promise has settled (the timeout still applies);
//                   a rejection is recorded as a problem
// SMOKE_TIMEOUT_MS becomes 30000.
export function smokeSeedDir(env)   // → env.GEARSCAPE_SMOKE_SEED when it is a non-empty string, else null

// scripts/smoke-profile.mjs
export async function buildSmokeProfile(dir)   // → { accountId, datasets: [name] }
// Writes wiki-cache/<name>.json for all ten datasets from test/fixtures (through the shared normalisers,
// fetchedAt = now), accounts/<id>.json for the account "Test Main" with the mid bank, skills, quests and a
// Slayer section without a task, and settings.json with selectedAccountId set to that account.

// scripts/dry-run.mjs
export function dryRunReport(stats)   // → [string] lines of the form "<label>: <number>"
```

**Behaviour**
1. Seeded smoke run (D14). `src/main/index.js`, in a smoke run with `smokeSeedDir(process.env)` set: after the throwaway profile is emptied, the seed folder is copied into it. After the services are built it holds the verdict on one promise that (a) runs a sync cycle, (b) fails with "the seeded run has no active account" when there is none, (c) fails with "the seeded run shows no boss with a setup" when `engines.bosses()` has no row with `hasSetup`, and (d) adds every line of `engines.selfCheck()` as a problem. An unseeded smoke run behaves as before.
2. `scripts/smoke.mjs` runs two passes and prints each verdict with its name: `[fresh]`, as today, and `[seeded]`, with a profile from `buildSmokeProfile` in the system temp folder passed as `GEARSCAPE_SMOKE_SEED`. Both passes always run. The last line is `SMOKE OK` when both passed, else `SMOKE FAIL: …`; the exit code follows it.
3. In the seeded pass the renderer opens every view; the Bosses view's `smoke` opens one setup in bank mode and in Recommended mode (task 18). Any console error fails the pass, as before.
4. `buildSmokeProfile` imports nothing from vitest. `test/shared/setup/data.js` must stay importable under plain Node for it. `mapping` and `prices` are written in the shapes `parseMapping` and `parseLatest` return, built directly, because the slices are below those parsers' row limits (`test/main/engines.test.js` already does the same).
5. `scripts/dry-run.mjs [--cache <dir>] [--offline] [--bank early|mid|late] [--account <file>]`:
   - Datasets come from a real `createDatasets` over `createCache(<dir>)` (default: `gearscape-dry-run-cache` in the system temp folder) and `createHttp` with Node's `fetch`, one request at a time, User-Agent `GearScape/2.0 (OSRS account helper; dev)`. With `--offline` the fetch always fails, so only cached copies are used. A first run with an empty cache makes about 18 requests; within a day a second run makes none.
   - The account is a synthetic bank (`--bank`, default `mid`) or an account snapshot file in the app's own format (`--account`). The script refuses a path that contains `.runelite`, and it reads no other file of the user.
   - It runs `engines.bosses()`, `engines.setup()` for every boss, variant and mode, and `engines.selfCheck()`, with a `yieldImpl` that measures the time between yields.
   - It prints counts only, through `dryRunReport`: per dataset the row or page count and the age in hours; pages aligned, stale and bucket-only; bosses in the catalogue; bosses with a setup; variants; rows per readiness state; setups built; reasons per code; wiki names that stayed text; invariant violations; milliseconds for the dataset-only build, the cold list, the warm list, the slowest setup and the longest stretch between two yields.
   - It never prints an account name, an account id, an item name or a quantity from the account.
   - It exits non-zero when there is an invariant violation, when the catalogue has fewer than 71 bosses, or when a budget is exceeded: longest stretch between yields 50 ms, cold list 2,000 ms, warm list 50 ms, slowest setup 100 ms.
6. Verification run, in this order. Each line's result goes into the task report.

```
npm test                                                      → all files pass
node scripts/data/validate-curated.mjs --saved "<SAVED>"      → 0 problems
node scripts/data/build-boss-keys.mjs --saved "<SAVED>"       → 71 rows, 0 problems, 0 rows need a decision
node scripts/data/check-parsers.mjs --saved "<SAVED>"         → OK
npm run smoke                                                 → [fresh] SMOKE OK, [seeded] SMOKE OK, SMOKE OK
npm run package                                               → exit code 0
node scripts/dry-run.mjs --bank mid                           → counts; exit code 0   (the one run that uses the network)
node scripts/dry-run.mjs --bank late --offline                → counts; exit code 0
grep -rniE "you do not own|you don't own" src                 → no match
grep -rn "shared/data/index.js" src                           → src/main/index.js only
git status --short                                            → clean after the commit
```

7. The report then goes through §19 "Stage 2a" line by line and names, for each line, the file or test that delivers it; and through §18.1, naming the test for each of the twelve pages. A line without one is a gap: fix it in this task when it is small, else report it.

**Tests to write first**
- `smoke: hold delays the verdict until the promise settles` and `… a rejected hold is a problem` and `… the timeout still ends a run whose hold never settles`.
- `smoke: SMOKE_TIMEOUT_MS is 30000`; `smokeSeedDir: reads the variable, null when unset or empty`.
- `smoke profile: writes the ten datasets, one account and the settings` — into a temp folder; every cache file is `{ fetchedAt, value }`; the account is "Test Main" with a bank section; `settings.json` selects it.
- `smoke profile: the engines find a boss with a setup in it` — `createCache` and `createDatasets` over the written folder, with a fetch that fails, then `createEngines(...).bosses(id)` has a row with `hasSetup`.
- `dry run: the report has only labels and numbers` — every line matches `/^[A-Za-z][A-Za-z0-9 ._()-]*: -?\d+(\.\d+)?$/`.
- `dry run: refuses an account path inside .runelite` — the exported argument check.

**Acceptance.** Every line of rule 6 gives the result written next to it. The report holds the dry-run counts, the §19 walk and the §18.1 walk.

**Commit.** `test: verify stage 2a with a seeded smoke run and a dry run`

---

## 8. Deferred

What stage 2a deliberately leaves out, so a review does not report it as missing.

**To stage 3a (Slayer)**
- `slayer-required-items.json`, `slayer-task-aliases.json` and their validation script (§11.2, §11.5).
- Step 3 of §8.3: required and protective items, and the reasons `REQUIRED`, `MISSING_REQUIRED`, `SKIP_TWO_HANDED`, `INV_REQUIRED`, `INV_AUTOFINISH` (D6). The readiness caution `MISSING_REQUIRED` of §13.3 follows with them.
- The generic checklist (§10.5) and `INV_GENERIC` (D7). A boss variant without a wiki inventory shows no inventory.
- Slayer task pages (§3.2), task normalisation, tiers, the generic setup from `Slayer training`, `VARIANT_GENERIC`, `TASK_ATTRIBUTE`, `SLAYER_UNKNOWN_TASK`.
- Master and location: `WILDERNESS_TASK`, the "preferred within 0.10" rule of §11.6, `ctx.wilderness` (it is always `false` in 2a).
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
- Logging unresolved wiki names and unknown task names to a file. In 2a they are counted by the validator, the parser check and the dry run.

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
| §18.2 the three banks, no bank, no Slayer section | tasks 3 (fixtures), 11, 12 |
| §18.3 invariants 1 to 9, 11 | task 11 |
| §18.3 invariant 10 and the Recommended checks | task 12 |
| §18.3 parser check on 155 pages | task 7 (`check-parsers.mjs`), run again in 19 |
| §18.4 upgrade sanity test | stage 3b |
| §21 pinned melee and ranged orderings | task 10 |
