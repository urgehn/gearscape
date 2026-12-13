# GearScape 2.0 — Setup Advisor

Design amendment. Date: 2026-10-13. Branch: `rebuild/account-helper`.

This document amends `2026-10-12-gearscape-account-helper-design.md` (the base spec). Where the two disagree, this document wins. Section numbers written as "base §9.3" refer to the base spec; plain "§8" refers to this document.

## 1. Purpose and requirements

The Setup Advisor is one mechanism that answers, for any activity the app suggests, "what do I wear and what do I bring". An activity is a boss, a Slayer task, a skilling activity or a quest. For an activity it produces a setup: worn gear per slot, an inventory, and a short stated reason for every choice.

It answers the user's requirements of 2026-10-13:

| # | Requirement |
| --- | --- |
| R1 | Every "what to do next" suggestion offers the gear and inventory it needs, either from the bank or as recommended, depending on one option the user sets. |
| R2 | When gear is picked from the bank, each pick carries a short description of why that item was chosen. |
| R3 | When the user gets a Slayer task, the app brings up the fitting setup automatically, by the same mechanism as for bosses, for every task. |
| R4 | Skilling gets the same treatment, based on the bank and on inventory setups. |
| R5 | A boss list shows what fits the account, explains why the account is ready or not, and names what is missing (a quest, a level, an item). |
| R6 | Information comes from the bank and sync, kill counts and Combat Achievements, diary progression and the other synced sections. |
| R7 | Correctness comes before speed. Nothing is shown that the app cannot back with data or a stated rule. |

Three principles follow from R7 and apply everywhere below:

- Every piece of output carries a provenance: `WIKI` (written on a wiki page), `RULE` (a rule stated in this document), `ESTIMATE` (a heuristic, labelled as one) or `ACCOUNT` (read from synced account data).
- Ownership is partial knowledge. The app says "not found in your synced bank", never "you do not own". "Synced bank" means the owned pool: bank, inventory, worn items, exported storage containers and manual entries, each with its capture time.
- Unknown stays unknown. A missing account section, an unresolved wiki name or an unparsed wiki note is shown as such and is never turned into a yes or a no.

## 2. What this replaces in the base spec

| Base section | What stands | What changes | What moves to conditional stage 2b |
| --- | --- | --- | --- |
| §3 Preload API | All calls. | Added calls and one event, listed in §16.7. | Nothing. |
| §4 Account model | All sections. | `slayer`, `ca` and `manual` gain fields (§17). A `storage` section is added (§17). | Nothing. |
| §6 Wiki data layer | All datasets and parser rules. | New datasets (§3). `recommended_equipment` is fetched in one request with `limit(5000)` instead of pages of 500. The `infobox_monster` request selects the fields in §3.5. | Nothing. |
| §7 Item identity | Aliases, variants, sets, GP, owned pool. | The name index is built from the `infobox_item` bucket, not from `equipment.json` (§6). Wiki names resolve by item id through that index, never by comparing with `equipment.json` names. The "not gear" items are no longer ignored: inventory advice needs them. | Nothing. |
| §8 Curated tables | `boss-keys.json`, `item-sets.json`, `milestones.json`. | `wiki-name-aliases.json` is replaced by `wiki-groups.json` (§6.4). `wear-requirements.json` is built in stage 3b for upgrade candidates (§14.5). New tables: `item-conditions.json` (§7.1), `slayer-required-items.json` (§11.5), `slayer-task-aliases.json` (§11.2), `consumable-classes.json` (§10.4), `skilling-sets.json` (§12.2), `skilling-activities.json` (§12.4), `variant-rules.json` (§8.2), `powered-staff-order.json` (§8.5). | `weapon-styles.json`. |
| §9.1 Requirements | The whole model and evaluator. | Stage 3b part 1 (its plan's D8, D9, D28 and 5.6): a leaf `{ t: 'slayerUnlock', key, text }`, met or unmet by the exporter's `slayer.unlocks[key]`, not known for a key it does not name. `qp` is answered from the quest points of the quests the account has finished (a miniquest 0, Recipe for Disaster by its parts): met at a lower bound that reaches the number, unmet where even counting every quest of unknown state as finished falls short, else not known; the exporter's own count, where it writes one, decides. `ca` is met when the account's points reach the tier's threshold of the Combat Achievements page, unmet below it, not known without the section or the threshold. A `manual` leaf is met by the mark `progress:manual:<slug>` alone and is never unmet. Where the sync has no diaries, a `diary` leaf is met by the mark `progress:diary:<area>:<tier>`; where it has no Combat Achievements, a `ca` leaf by the mark `progress:ca:<tier>` of its tier or a higher one; a mark never answers unmet, and a synced section outranks it. A quest with parts takes its state from its parts where the sync gives the quest itself none (all finished, all not started, else in progress; not known while one part is). | Nothing. |
| §9.2 DPS | Nothing in stages 2a, 3a and 3b calls it. | Nothing. | The whole section. Stage 2b is built only if the user asks for it after the first test. |
| §9.3 Gear selection | The invariants: owned only, no two-handed weapon with a shield, ammunition fits the weapon. | Replaced by §8. Setups are keyed by wiki variant, not by combat style. Slots are filled by wiki rank; where no listed item is found, by the stated heuristic `FILL_STAT`, not by DPS. "Best style by DPS" is replaced by the default-variant rule (§8.2). | DPS tie-breaks between equal wiki alternatives and DPS-based fills (`FILL_DPS`). |
| §9.4 Upgrades | The "affordable" and "save up for" groups and the ironman rule. | The score is replaced by the banded rank-gain metric (§14). Upgrades ships in stage 3b together with wear-requirement rows. | Scoring by DPS gain per GP. |
| §9.5 Boss advisor | The catalogue join and the four readiness states. | Readiness gains named gear gaps, supply gaps, positive reasons and Combat Achievements per boss (§13). GP per hour is shown as the wiki guide's rate, labelled as the guide's, and is never scaled. The suggested-boss ranking by "GP per hour scaled by the account's DPS" is removed; the order is defined in §13.4. | Any DPS percentage or kill-time figure. |
| §9.6 Progress | Goal model, readiness, effort. | `rewards.dpsGain` is replaced by `rewards.rankGain` (the B value of §14.1). The GP per hour term uses the guide's unscaled rate. Every goal type gets a "What do I need" panel (§15). | Nothing. |
| §11 UI | All views. | Bosses and Slayer views show setups (§16). The Dashboard carries a current-task card (§11.8). A Skilling view is added (§12). Upgrades appears in stage 3b. | "Potion and prayer assumptions" in Settings. |
| §12 Testing | All listed tests except DPS fixtures. | Golden pages, synthetic banks and invariants are added (§18). | DPS fixtures. |
| §14 Stages | Stage 1. | Replaced by §19: 1 → 2a → 3a → 3b → 2b (conditional) → 4. | Nothing. |

## 3. Data sources added

All requests go through `main/http.js` with the base spec's rules: the app's User-Agent, serial requests, status and content-type checks, results validated before the cache is replaced, last good copy kept on failure. The host is `https://oldschool.runescape.wiki` for every request below. Sizes are the response sizes measured on 2026-10-13 unless stated.

### 3.1 Gear-table page wikitext

- **Page list.** The distinct `page_name` values of the `recommended_equipment` bucket (base §6). On 2026-10-12 this was 155 pages, 103 of them ending in `/Strategies`.
- **Request.** `/api.php?action=query&prop=revisions&rvprop=content|timestamp|ids&rvslots=main&redirects=1&format=json&formatversion=2&titles=<T1>|<T2>|…` with at most 50 titles per request.
- **Size.** 155 pages in 4 requests, about 4.2 MB in total. No request returned a `continue` key.
- **Refresh.** A revision check every 24 hours: the same request with `rvprop=ids|timestamp` (no content) for all titles. Content is fetched again only for titles whose `revid` changed.
- **Validation.** Every requested title is returned, through `redirects` if needed, and carries one revision with `content`. Per page, the number of `{{Recommended equipment}}` templates equals the number of bucket rows for that page and the `style` values match in order (§5.1 step 1).
- **Failure.** A page that fails validation keeps its last good parse and is marked stale. A page that has never parsed is shown with the bucket data only: gear tables without tabs, inventories or notes, and a line saying the page could not be read.

### 3.2 Slayer task pages

- **Page list request.** `/api.php?action=query&list=allpages&apnamespace=0&apprefix=Slayer%20task%2F&aplimit=500&apfilterredir=nonredirects&format=json&formatversion=2`. It returned 85 titles (about 5 KB).
- **Content request.** Same as §3.1, for all 85 titles: 2 requests (50 titles each at most), about 0.75 MB. The 16 task pages the gear-table list holds are fetched again: a loader sees no other dataset (3a plan, D6). The first count, 69 pages and about 0.5 MB, left them out.
- **Refresh.** Page list every 7 days; content by the revision check of §3.1.
- **Validation.** At least 70 titles in the list. A page counts as a task page when it contains `{{Infobox Slayer}}` (83 of 85 did).
- **Failure.** Keep the last good copy. Without any copy, Slayer tiers fall back as if the task had no task page (§11.3).

### 3.3 Item index (`infobox_item`)

- **Request.** `/api.php?action=bucket&format=json&formatversion=2&query=bucket('infobox_item').select('page_name','page_name_sub','item_name','item_id','version_anchor','default_version','tradeable','value').limit(5000).offset(N).run()` for N = 0, 5000, 10000, … Stop at the first response with fewer than 5,000 rows. The field `value` (the wiki's value of the item, which the Wilderness risk rule reads: Wilderness spec W§7.3) was added on 2026-10-15; the bucket leaves it out of a row without a value.
- **Size.** 4 requests, 16,900 rows, about 3.0 MB, 117–250 ms each.
- **Refresh.** Every 7 days, and on demand from Settings. A cached copy in which no row carries a value (written by a build before the field) is not current: it is used at once and fetched again in the background, as an expired copy is.
- **Validation.** No `error` field. At least 15,000 rows and at least 15,000 distinct numeric ids. At least 15,000 rows carry a value that is a number (16,042 of the 16,043 ids did on 2026-10-13). The ids 4151 (Abyssal whip), 385 (Shark) and 2434 (Prayer potion(4)) are present with those `item_name` values.
- **Failure.** Keep the last good copy. Without any copy, names fall back to `equipment.json` and the price mapping, inventories show their cells as wiki text without owned marks, and Settings shows the dataset as missing.
- **Note.** The `Bucket.Or`, `Bucket.Not` and `Bucket.Null` helpers do not work through the API (the server answers "attempt to index global 'Bucket'"), so targeted lookups are not possible. The whole bucket is paged.

### 3.4 Curated-source pages

- **Request.** One request in the form of §3.1 with the titles `Slayer equipment|Skilling equipment|Axe|Pickaxe|Template:Training guides`.
- **Size.** About 60,500 characters of wikitext in total (9,495 + 29,866 + 7,784 + 6,769 + 6,592).
- **Refresh.** Revision check every 7 days.
- **Validation.**
  - `Slayer equipment`: one wikitable with at least 35 rows, and the row of Earmuffs links Banshee.
  - `Skilling equipment`: at least 12 outfit rows and at least 40 individual item entries.
  - `Axe`: at least 15 rows with a numeric Woodcutting level. `Pickaxe`: at least 12 rows with a numeric Mining level.
  - `Template:Training guides`: at least 20 entries in the members' group.
- **Failure.** Keep the last good copy. Without any copy the Skilling kit shows "kit data not downloaded", and the validation script for `slayer-required-items.json` (a dev script) reports the failure. The app's Slayer rules do not depend on this page at run time.

### 3.5 Monsters (`infobox_monster`)

- **Request.** `/api.php?action=bucket&format=json&formatversion=2&query=bucket('infobox_monster').select('page_name','page_name_sub','name','slayer_category','slayer_level','slayer_experience','assigned_by','default_version','id','combat_level','attribute').limit(5000).run()`.
- **Size.** One request, 3,275 rows, about 0.65 MB (measured without the `attribute` field).
- **Refresh.** Every 24 hours (unchanged from the base spec).
- **Validation.** At least 3,000 rows and at least 100 distinct `slayer_category` values after cleaning (§11.1).
- **Failure.** Keep the last good copy.

### 3.6 Training guides

- **Page list.** The members' group of `Template:Training guides` (§12.3): 23 pages.
- **Request.** One request in the form of §3.1 with the 23 titles. `Pay-to-play melee training` redirects to `Pay-to-play Melee training`; `redirects=1` handles it and the app maps the result back through the `redirects` array.
- **Size.** About 1.14 million characters of wikitext across the 23 pages (the largest is `Pay-to-play Runecraft training` at 137,556).
- **Refresh.** Revision check every 7 days.
- **Validation.** At least 20 pages returned with content.
- **Failure.** Keep the last good copy. Without any copy the Skilling view shows the kit check only.

### 3.7 Budget

A full refresh of the sources added here is 13 requests and about 9.1 MB (8.9 MB as first counted, and the 16 task pages of §3.2 that are fetched again): 4 (gear pages) + 1 (Slayer task list) + 2 (Slayer task pages) + 4 (item index) + 1 (curated-source pages) + 1 (training guides). The `recommended_equipment` and `infobox_monster` requests are already counted in the base spec.

After the first run a normal day costs 6 revision-check requests with small responses (252 titles at 50 per request) plus content for the pages that changed. The item index adds 4 requests once a week.

### 3.8 Travel pages

What "Getting there" (plan `docs/superpowers/plans/2026-10-15-gearscape-getting-there.md`) reads beyond the datasets above: the pages that say what a transport needs, the spells' books and levels, and the travel pages, that is the place pages and the monster pages of `src/shared/data/travel-pages.json` (generated by `scripts/data/build-travel-pages.mjs` from the saved data). Figures marked *rough* were estimated before the requests (they were written here before question Q1 of that plan was asked); once the requests are made, the measured bytes of every answer, from the log, take their place.

- **Dev requests (question Q1 of that plan).** Sent once by `scripts/data/fetch-getting-there.mjs`, only after the user has agreed, one after another with the User-Agent `GearScape/2.0 (OSRS account helper; dev)`, through Node's `fetch` with the URLs of `src/main/wiki/api.js`. **At most 30 requests in all**, over every run; the continuation of an answer the wiki cut off counts as one. Every request is logged with the bytes of its answer in `getting-there/data/requests.json` of the saved data; a batch the cap cuts off is not written.
  - **R1.** `/api.php?action=bucket&format=json&formatversion=2&query=bucket('infobox_spell').select('page_name','page_name_sub','spellbook','json').limit(500).run()`. One request; rough: small (the bucket holds about 200 spells), well under 0.5 MB.
  - **R2.** The request of §3.1 for the 50 titles Q1 lists (Konar quo Maten, Fairy rings, Spirit tree, the teleport jewellery, the diary items, the spellbooks …). One request; rough: about 1.5 MB (50 pages at the 26 kB mean of the 155 saved strategy pages). "Unlockable content" is not among them: the copy read on 2026-10-12 (54,284 bytes) is saved already.
  - **R3 on.** The request of §3.1 for the titles of `travel-pages.json`, 50 per request, places first, then Konar's areas, then monster pages, each title once. As built on 2026-10-14: 288 places (58 of the Boss page, 255 of the task tables of 74 of the 85 task pages), 637 monster pages (of the 117 Slayer entries that offer one) and no area of Konar until R2 brings her page; 923 distinct titles, so 19 requests. Rough: about 12 to 25 MB (288 place pages at the 26 kB mean, the large ones above it, and 637 monster pages at 7 to 20 kB, from the 7 kB mean of the saved task pages up).
  - **In all.** 21 requests without continuations, leaving 9 under the cap for continuations. Rough: about 14 to 27 MB, beside the 9.1 MB of §3.7.
- **The app's dataset `travel-pages`** (plan task 4). The first load asks for the text of every title of the list (19 requests, the size of R3). Then a revision check of every title every 7 days (19 small requests, ids and times only) and the text of the pages that changed, as §3.1 does. Of each page the app keeps only its travel section and its `{{LocLine}}` templates, with `revid` and `timestamp`. As built: the text is also asked for a page that is not held and for a title whose redirect now leads to another page; a title the wiki does not have is left out, and the revision check spares it a request for its text. A load in which fewer than 60 % of the titles come with their text or are held unchanged is refused, and the last good copy stays.
- **Measured bytes (2026-10-15, after the project lead approved Q1).** The requests were sent in the order of plan task 2, each answer written to `getting-there/data/` of the saved data as it arrived and logged in `getting-there/data/requests.json`: **21 requests, 6,886,308 bytes**, every one HTTP 200, no continuation, no error, 9 under the cap. They take the place of the rough figures above.
  - **R1** (request 1): 88,122 bytes, 201 rows of `infobox_spell` (`spells_0.json`), under the limit of 500.
  - **R2** (request 2): 533,864 bytes, all 50 pages with text (`sources_0.json`); "Fairy rings" redirects to "Fairy ring". Konar's page (revision 15367337) names her areas in the column "Possible locations"; `build-travel-pages.mjs` then read 61 of them (56 already places of the list).
  - **R3** (requests 3 to 21, `pages_0.json` to `pages_18.json`): 6,264,322 bytes in all, 202,935 to 475,348 bytes a request (18 of 50 titles and one of 28). The list asked for: 288 places, 61 areas of Konar, 637 monster pages, 986 titles on the three lists, 928 distinct. Every title came with text, none was missing; 20 titles redirect, so the answers hold 918 distinct pages, 10 of them reached by two titles of the list ("Taverley dungeon" and Taverley Dungeon, "Stronghold Slayer Dungeon" and Stronghold Slayer Cave, "Myths' Guild Dungeon" and Corsair Cove Dungeon …; 4 of the 10 were sent twice, in two batches). The median page holds 5.0 kB of wikitext and the largest (Great Kourend) 76 kB: well under the rough 12 to 25 MB, which took the 26 kB mean of the strategy pages for every place.
  - **In all** 6.9 MB, beside the 9.1 MB of §3.7.
- **The app's refresh after Q1** (plan section 12). The list then leaves out the 33 monster pages the wiki marks as gone (`goneMonsterPages`), so it names 895 titles: the app's first load of `travel-pages` is 18 requests with text, about 6.3 MB (the size of R3), and each weekly refresh is 18 revision-check requests of ids and times only, plus one request with text per 50 pages that changed (a quiet week costs the 18 alone). The copy is kept in the cache between runs. The first load runs in the background (no view waits for it) and rests 1,500 ms between two requests, so it takes about half a minute and leaves room on the wiki's one lane; meanwhile the Getting there card says the data is still downloading.

### 3.9 Progress pages and buckets

What stage 3b part 1 (plan `docs/superpowers/plans/2026-10-15-gearscape-stage-3b1-progress.md`, its section 2.3) adds to the saved data for quests, Achievement Diaries, Combat Achievements and milestones. The datasets the app loads from them are that plan's task 5.

- **Dev requests.** Sent by `scripts/data/fetch-3b.mjs` alone, one after another with the User-Agent `GearScape/2.0 (OSRS account helper; dev)`, through Node's `fetch` with the URLs of `src/main/wiki/api.js`. Every request is logged with the bytes of its answer in the one log of the stage, `stage-3b/data/requests.json` of the saved data, which every stage-3b script appends to; each entry names its `host` and the stage part that sent it (`by`). **At most 30 requests to the wiki for the whole stage**, over every run and script (a continuation counts as one); **part 1 at most 14 of them**, part 2 the rest. The script reads the log afresh before each request to the wiki and refuses past either figure. The requests of R8 go to GitHub and count against neither.
  - **R1.** The request of §3.1 for 18 titles: the twelve diary pages, Optimal quest guide, Template:Optimal quest guide/Recommended Quests, Combat Achievements, Combat Achievements/All tasks, Bucket:Quest, Bucket:Combat achievement. Rough: 1 to 2 MB.
  - **R2.** `bucket('quest').select('page_name','official_difficulty','official_length','requirements','ironman_concerns','enemies_to_defeat','items_required','start_point','description','json').limit(500).run()`. Rough: 0.6 to 1.2 MB.
  - **R3.** `action=parse&page=Quests/List&prop=text`. Rough: 0.3 to 0.8 MB.
  - **R4.** `action=expandtemplates&prop=wikitext` of `{{Globals|<key>}}` for each key the pages of R1 use, each between markers. Rough: under 5 kB.
  - **R5, R6.** The lead sections (`rvsection=0`) of the 74 titles of `scripts/data/milestone-pages.json`, 50 a request. Rough: 0.2 to 0.4 MB.
  - **R7.** Only where R1 shows a source of the Combat Achievement tasks' completion figures on oldschool.runescape.wiki: those pages.
  - **R8.** GitHub: `api.github.com/repos/runelite/runelite/commits/master`, then `runelite-api/src/main/java/net/runelite/api/Quest.java` at that commit from `raw.githubusercontent.com`.
- **Measured bytes (2026-10-15).** Every answer HTTP 200, no continuation, no error. **7 requests to the wiki, 1,920,465 bytes**: 7 of part 1's 14 and of the stage's 30, so part 1 may still send 7 and the stage 23 (part 2 keeps at least 16). **2 requests to GitHub, 13,836 bytes.**
  - **R1** (request 1): 409,260 bytes, all 18 pages with text and revision ids, none redirected (`pages_0.json`). The diary pages hold 19.0 to 27.6 kB of wikitext, the guide 70.9 kB, the Combat Achievements page 29.1 kB; Combat Achievements/All tasks is 487 characters, a call of `{{Combat Achievements list|all}}` beside `{{Sync}}`. The schema of `combat_achievement` is that of 2025-08-15 (`id`, `name`, `monster`, `task`, `tier`, `type`, `league_region`): no field of a completion figure.
  - **R2** (request 2): 1,187,732 bytes, 232 rows (`quests_0.json`), 222 pages: "Recipe for Disaster/Full guide" stands 11 times; `items_required`, `start_point` and `description` in (almost) every row, `ironman_concerns` in 86. Ten pages are no row of the quest list: the full guide, "Vale Totems (miniquest)" (the list's "Vale Totems"), and Rogue Trader, Architectural Alliance, The Chosen Commander, Spirit of Adventure, Lost Lover, The Graveyard, Fairytale III - Nexus of Power and Fool's Gold.
  - **R3** (request 3): 147,979 bytes (`questlist_0.json`). Five tables: two boxes of classifications, the free-to-play quests (24 rows), the members' quests (170 rows, Recipe for Disaster with 10 points and its ten subquest rows "Recipe for Disaster/…" with 1 each) and the miniquests (19 rows, no column of quest points); rows `<tr data-rowid="<page>">`. `prop=text` alone gives no revision id.
  - **R4** (request 4): 747 bytes (`globals_0.json`). The keys are those the pages use: "quest points" (343; the Elite tier of the Lumbridge & Draynor Diary writes `Quest = {{Globals|quest points}}`), "quests" (184), "ca total tasks" (655) and per tier "ca <tier> tasks", "ca <tier> task points" and "ca <tier> points", the Grandmaster tier written "gm" (the key "ca grandmaster points" does not exist). Easy 41 tasks, 41 points, 41 required; Medium 64, 128, 169; Hard 89, 267, 436; Elite 166, 664, 1,100; Master 173, 865, 1,965; Grandmaster 122, 732, 2,697. The Combat Achievements page writes its table of tiers ("# of tasks", "Points per task" as the literal 1 to 6, "Points in tier", "Points required for rewards") and its table of rewards ("Required points") with these templates: on the wiki the points a tier requires are the sum of the points of every task of that tier and the tiers below, and the page's wikitext holds the template, not the number.
  - **R5, R6** (requests 5, 6): 114,485 and 47,929 bytes (`leads_0.json`, `leads_1.json`): 74 titles, 71 pages; "Malevolent masquerade", "Bigger and Badder" and "Ring bling" lead to Slayer Rewards, two titles to another spelling.
  - **R7** (request 7): 12,333 bytes (`ca_completion_0.json`): `Module:Combat Achievements/completion.json` (revision 15325694, 2026-08-31), a JSON page of 655 figures, a percentage per task id 0 to 654; `Template:Combat Achievements list` is `{{#invoke:Combat Achievements|list}}`; `Template:Sync` is the box the wiki's sync gadget fills in the browser. The completion figures are a page of oldschool.runescape.wiki, readable through its API like any other page; nothing is read from sync.runescape.wiki.
  - **R8** (GitHub): 2,179 bytes (the commit `e98399f931c60bfa8e42f924da850f508ec8e00d` of 2026-10-14, kept as `rl_quest_commit.json` with its date and URL, not the whole answer) and 11,657 bytes (`rl_Quest.java`): 213 entries, among them `RECIPE_FOR_DISASTER` ("Recipe for Disaster") and ten parts "Recipe for Disaster - Another Cook's Quest" … "Recipe for Disaster - Culinaromancer", and the miniquests.
- **The app's datasets** (plan task 5, `src/main/wiki/progressSources.js`). These are the app's own requests at run time, not dev requests, and count against none of the figures above.
  - `quests`: the request of R2 with the eight fields the readers read (no `description`, no `json`, which copies the others), a day: about 0.5 MB. Refused below 220 rows and where a row has no page name or no requirements.
  - `quest-list`: R3, the rendered page, whole once a week (a rendered page changes without a revision of its own, so it has no revision check): about 0.15 MB. Refused below 170 quests, without a miniquest, or where the points, Recipe for Disaster counted once by `quest-names.json`, sum to less than 330.
  - `progress-pages`: the sixteen pages of R1 without the two bucket schemas, and `Module:Combat Achievements/completion.json` where the wiki has it (optional: without it, or unreadable, the open tasks are ordered by tier). The first load is one request with text (about 0.4 MB); then a revision check a day of the seventeen titles and the text of the pages that changed. The `{{Globals}}` the pages write (20 keys on the saved pages) are expanded by one `expandtemplates` request on every load, since they change without an edit of the pages: a quiet day is two small requests. Refused where one of the sixteen is not answered, a diary page has not its four tiers, the guide has fewer than 200 rows, the Combat Achievements page has not its six tiers, or a global has no number.
  - `combat-achievements` (§13.6) selects `type` and `task` beside `name`, `tier`, `monster` and `id`, and keeps them; a copy cached without them is answered once and fetched again.

## 4. Data model

All types are plain JSON. They live in `src/shared/setup/`.

```
Activity {
  id, kind: 'boss'|'slayerTask'|'monster'|'skilling'|'quest', title,
  wikiPages: [{ title, role: 'strategy'|'taskPage'|'guide'|'generic', revid, fetchedAt }],
  categories: [string],
  slayer: { category, taskNames: [string], tier: 'T1'|'T2'|'T3'|'T4'|null, ownTable: bool }|null,
  monsters: [{ name, version }],
  variants: [Variant],
  extras: [InventoryGrid|Loadout]
}
```
An Activity is one thing the user can do and ask a setup for. `id` is `boss:<key>`, `slayer:<lower-case category>`, `monster:<slug>`, `skill:<skill>` or `quest:<page>`. `slayer:unknown` is the one activity of a task whose name matches nothing (§11.7). The kind `monster` is the strategy page of a special monster that is no boss of the boss table (`monster:demonic-gorilla` for `Demonic gorilla/Strategies`); its slug follows the rule of the boss keys. `extras` holds wiki inventories and example loadouts that could not be attached to a gear table.

`categories` are the wiki Slayer categories the activity counts for: of a task its one category, of a boss the categories of its own monster rows, of a special monster those of its page's rows, in each case without "Bosses" (§11.1); none for `slayer:unknown` and for a boss without monster rows. `slayer` is the Slayer side of the activity. For a task: its category, its tier, and `ownTable`, which says that one of the task's choices is the wiki's own gear table for the task itself (§11.3). For a boss that has a boss task: `category` null, the name of that task in `taskNames`, `tier` null. `null` for every other activity.

```
Variant {
  id,
  page, label,
  tabLabel, style, headingPath: [string],
  source: 'wiki'|'wikiGeneric',
  combatClass: 'melee'|'ranged'|'magic'|'mixed'|null,
  multiStyle: bool,
  special: bool,
  levelRange?: { min, max },
  requires: [Condition],
  gear: GearTable|null, loadouts: [Loadout], inventories: [InventoryGrid],
  crossCheck: 'ok'|'bucketMismatch'
}
```
A Variant is one setup as the wiki presents it: one gear table with the example loadouts and inventories of the same tab, or, where a page has no gear table, one example loadout or one method section of a guide. `id` is `<page>#g<table index>` (or `#l<n>` for a loadout-only variant, `#h<n>` for a guide heading); it is never the label, because labels repeat. `label` is the tab label, else the `style` parameter, else the innermost heading, else "Setup n". `source` is `wikiGeneric` when the tables of `Slayer training` are reused for a task that has none of its own. `combatClass` is derived from the row-1 weapon candidates and is `null` when they are not weapons with a clear class. `multiStyle` is true when three or more worn-slot cells have more than one part. `special` marks special-purpose tabs (§8.2).

```
GearTable { slots: { head|neck|cape|body|legs|hands|feet|ring|shield|ammo|weapon|twoHanded|special: [GearCell] } }
GearCell  { row, parts: [GearPart], lead: string|null, text: string|null }
GearPart  { tiers: [GearTier] }
GearTier  { alts: [GearAlt] }
GearAlt   { ref: ItemRef, notes: [{ text, name }], annotations: [string], conditions: [Condition] }
ItemRef   { wikiName, kind: 'item'|'group'|'text', itemIds: [int], displayId: int|null, slotOk: bool }
```
A GearTable is one `{{Recommended equipment}}` table. `twoHanded` is the template's separate `2h` list and is kept apart from `weapon`. A GearCell is one numbered row of one slot. Its `parts` are things used together (the wiki writes `+`), each part's `tiers` are in order of preference (`>`), and each tier's `alts` are equal alternatives (`/`). A cell without any item has `text` instead. A GearAlt is one item in a cell together with its wiki footnotes (`notes`), its inline remarks (`annotations`) and the conditions derived from both. An ItemRef is a wiki name with every item id that satisfies it; `kind` is `group` when the name stands for several items (§6.4) and `text` when it could not be resolved. `slotOk` is false when the item cannot be worn in the slot whose list it sits in.

```
InventoryGrid { label, headingPath, orient: 'v'|'h', cells: [InvCell|null], overflow: [InvCell],
                runePouch: RunePouch|null, source: 'Inventory'|'Loadout' }
InvCell   { raw, kind: 'item'|'class'|'unresolved', ref: ItemRef|null,
            cls: string|null, clsMembers: [int],
            qty: int|null, noted: bool, anchor: string|null }
RunePouch { runes: [{ ref, qty }], divine: bool }
Loadout   { label, source: 'Equipment'|'Loadout',
            worn: { head|cape|neck|ammo|ammo2|weapon|body|legs|shield|hands|feet|ring: { ref, qty? } },
            inventory?: InventoryGrid, runePouch?: RunePouch }
```
An InventoryGrid is one wiki inventory of 28 slots in wiki order; `cells[i]` is slot i+1 and `null` is an empty slot. `overflow` holds non-empty cells written beyond slot 28. An InvCell is one slot: `raw` is the text as written, `qty` a stack size, `noted` the wiki's noted mark and `anchor` the page anchor the wiki gave for the picture. An InvCell of kind `class` is a wiki placeholder such as "any cheap food"; `clsMembers` are the ids that satisfy it. A RunePouch lists up to four runes; `divine` is true when a fourth rune is given. A Loadout is a full example setup with exactly one item per slot and no ranks.

```
Condition = { t:'onTask', category? }
          | { t:'setComplete', set, pieces: [[int]] }
          | { t:'withWeapon', anyOf?: [int], category?: [string], hands?: 1|2 }
          | { t:'targetAttribute', attr }
          | { t:'location', area }
          | { t:'diary', area, tier } | { t:'quest', quest } | { t:'skill', skill, level }
          | { t:'unlock', id }
          | { t:'any'|'all', of: [Condition] } | { t:'not', of: Condition }
          | { t:'text', text }
          + { source: 'table'|'footnote'|'annotation'|'label', sourceUrl? }
evaluate(cond, ctx) -> 'met'|'unmet'|'unknown'
```
A Condition says when an item or a variant applies. `text` conditions are wiki notes the app shows but never evaluates.

```
Reason { code, params, provenance: 'WIKI'|'RULE'|'ESTIMATE'|'ACCOUNT', severity: 'info'|'warn'|'block', sourceUrl? }
```
A Reason is one fact about a choice. The renderer turns it into a sentence with the template of §9. No sentence is ever composed outside that catalogue.

```
SetupResult {
  activityId, variantId, mode: 'bank'|'recommended',
  context: { onTask: true|false|'unknown', taskName, bankAt, bankSource, datasetsAt },
  variantReason: Reason,
  slots: { [slot]: SlotBank | SlotRecommended },
  special: [{ ref, owned, ownedId }],
  inventory: InventoryResult|null,
  blockers: [Reason], notes: [Reason]
}
SlotBank {
  pick: { itemId, name, ownedId, ownedVariant, wikiRow, wikiTier, rows }|null,
  reason: Reason,
  details: [Reason],
  skipped: [{ ref, reason }],
  warnings: [Reason],
  switches: [{ ref, owned }],
  alternative?: { pick, reason }
}
SlotRecommended {
  rows: [{ row, text, parts: [{ tiers: [{ alts: [{ ref, owned, ownedId, price, notes, conditions: [{ cond, status }] }] }] }] }],
  firstOwned: { row, tier }|null
}
InventoryResult {
  label, source: 'wiki'|'generic',
  cells: [{ cell, need, have, status, chosen?, reason }],
  lines: [{ ref|cls, need, have, status, reason }],
  runePouch?: { runes: [{ ref, need, have }], pouchFound: 'rune'|'divine'|false },
  notFound: [{ ref|cls, raw, need, price, tradeable, inPouch }]
}
```
A SetupResult is what a view renders for one activity, one variant and one mode. In `bank` mode every slot has exactly one primary `reason`; `skipped` holds at most three higher-ranked items with the reason each was passed over. `details` are further facts about the pick, `warnings` are problems with the found copy, `switches` are the other parts of a multi-part cell, and `alternative` is the best pick of the kind that lost (one-handed against two-handed, or a weapon the label hint excluded). In `recommended` mode a slot is the wiki rows as written with owned marks, and `firstOwned` points at the first row that has one. An InventoryResult keeps the wiki grid in `cells` and repeats it per item in `lines`. `status` is one of `owned`, `partial`, `otherDose`, `substitute`, `placeholder`, `missing`, `unresolved` (§10.2). A cell's `held` says how much of it the synced bank fills (null while the inventory is not annotated): what is held is handed out once over the inventory, to the cells of the wiki's own items first, then to the placeholders, then to what stands in, each in the wiki's order, so two cells never draw on one item (§10.6). `notFound` lists, once per item, what the grid and the rune pouch name and the bank was not found to hold, with the item's price; "From my bank" draws it in place of the cells it leaves empty (§10.6).

```
ReadinessResult {
  bossKey, state: 'ready'|'caution'|'locked'|'unknown', stateReason: Reason, tier,
  hard: [{ req, status, reason }],
  soft: [{ skill, have, recommended, status }],
  gear: { variantId, coverage, filled, listed, weapon: { name, wikiRow }|null, gaps: [Reason] },
  supplies: [Reason],
  experience: { kc, pb, ca: { done, total }|null },
  guide: { gpPerHour, page }|null,
  positives: [Reason], blockers: [Reason], cautions: [Reason], unknowns: [Reason]
}
```
A ReadinessResult is one row of the boss list (§13).

The `{{Equipment}}` and `{{Loadout}}` templates name three slots `torso`, `gloves` and `boots`. The parser maps them to `body`, `hands` and `feet`.

### Getting there

Where a boss or a Slayer task is and how the account can get there (plan `docs/superpowers/plans/2026-10-15-gearscape-getting-there.md`, sections 5.5 and 5.6). These types live in `src/shared/travel/`.

```
MethodRef  { id, name, kind, req: Req, code, dest, runes, uncharged: [int], connector, perPlace,
             check: 'ok'|'notValidated'|'noDestination' }
Route      { source: { page, section, checkedAt }|null, intro: string|null, notes: [string],
             ways: [{ index, heading, text, condition: Req|'unread'|null, steps: [{ methods: [MethodRef] }] }] }
RouteView  { source, intro: Reason|null, notes: [Reason],
             suggested: WayView|null, suggestReason: Reason|null, others: [WayView],
             locked: [WayView], lockedReason: Reason|null, empty: Reason|null }
WayView    { index, heading, status: 'met'|'unmet'|'unknown'|'notChecked', text: Reason,
             condition: Reason|null, reasons: [Reason], steps: [{ methods: [MethodView] }] }
MethodView { id, name, kind, code, status, connector, lines: [Reason], missing: [Req],
             unlocks: [{ id, text, have: true|null }] }
PlaceView  { key, page, label, wikiUrl, facts: { amount, multicombat, cannon, safespot },
             access: [Reason], notes: [Reason], route: RouteView|null }
TravelView { accountId, subject: { kind: 'boss'|'task', id, name, monster }, notes: [Reason],
             groups: [{ monster, label, places: [PlaceView] }],
             elsewhere: { places: [PlaceView], reason: Reason }|null,
             lockedPlaces: [PlaceView], lockedReason: Reason|null, missing: [datasetName] }
```

A MethodRef is one link or fairy ring code of a way, resolved through the table of transport methods (`transports.json`): its requirement with the one of the destination the way's words name ("Ring of shadows to the Stranglewood"), and a fairy ring code in `code`. A connector asks for nothing (a minecart, a charter ship, an obelisk) and never opens a step by itself; `check` says whether the method can be checked at all. A Route is the wiki's travel section of one page as steps: methods side by side in one step are a choice the wiki's words offer ("or", a slash, a bare list comma); any other words between two methods make two steps of a chain. Its `intro` is the section's opening words before the first paragraph that names a method, its `notes` the paragraphs after the bullets.

A RouteView is a Route held against one account. Each way is `met`, `unmet`, `unknown` (a requirement the sync cannot answer: a quest it does not hold, a bank that is not known, the house, a one-time unlock) or `notChecked` (a row or a destination that is not validated, a way that does not say which destination it uses, a condition the app cannot read, a way of connectors only, a way that names no method). The suggestion is the first `met` way in the wiki's order that names a method; nothing is ranked by GearScape, and every list keeps the wiki's order. `others` holds the other met ways, the unknown and the not checked; `locked` the unmet ones, each with what it misses. An unknown or not checked way is never suggested and never folded with the locked ones. `unlocks` lists what an "I have this" can answer: the `unlock` leaves (`travel:` ids, a house's portal and location kept per place as `…@<place key>`) and the mark of a partial quest the sync does not answer. `empty` replaces every list where a place has no route: `ROUTE_NO_SECTION`, `ROUTE_PAGE_NOT_HELD` or `ROUTE_NO_PAGE`.

A PlaceView is one place: a line of the Boss page's Location or Minigame column, a row of a task page's location table (with its facts, its access and the access-like notes the app does not read), a LocLine of a monster page, or a Konar area. `access` holds the lines of an access that is not met or not known; a place whose access is not met stands in `lockedPlaces`, one that is not known stays with its lines. A TravelView is one subject for one account: its groups (one per monster where a task's rows name monsters, the rows of the whole task first; one group otherwise), the places of each group with a suggestion first, then the others the account can enter, each in the wiki's order; on a Konar task the assigned place alone and the task's other places in `elsewhere`; `missing` names the datasets that have not arrived, which are never said as "no place" or "no way".

## 5. Parsing

Two representations of every gear table are used together. The **bucket cell** is the wiki's own rendering of a table cell and is uniform, so item tokens and separators are read from it. The **wikitext** of the page gives what the bucket lacks: tabs, order on the page, pairing with inventories, and the text of footnotes. Wikitext cells are not used for item names because editors write them in many ways: 8 different template kinds, 1,334 slashes without spaces, 1,096 `<br>` tags, nested `{{nowrap}}`, HTML comments and typos such as `{{{plink|Guardian boots}}`. Names read from both agreed in 14,866 of 14,903 cells; the 37 that differed were pages edited between the two fetch dates and those quirks.

Before any wikitext parsing, remove `<!-- … -->` comments and the contents of `<nowiki>` and `<pre>`. Templates are found by a balanced `{{ }}` scan; template names compare case-insensitively on the first letter and treat `_` as a space.

### 5.1 Gear cells

1. **Align.** List the page's `{{Recommended equipment}}` templates in document order. List the bucket rows of the same `page_name` in returned order. The counts must be equal and the `style` values must match pairwise after removing `[[ ]]` and trimming. This held on 155 of 155 pages, comparing bucket rows of 2026-10-12 with wikitext of 2026-10-13. If it fails, set `crossCheck: 'bucketMismatch'` on the page's variants, build the tables from the bucket rows alone and attach no tabs, notes or inventories to them.
2. **Row.** A parameter key is `<slot><N>`. Slot is one of `head`, `neck`, `cape`, `body`, `legs`, `weapon`, `2h`, `shield`, `ammo`, `hands`, `feet`, `ring`, `special`. N is the wiki row and starts at 1. The template shows 5 rows unless its `rows` parameter raises that; two tables have 6 (`K'ril Tsutsaroth/Strategies` "Melee Tank" and `Moons of Peril/Strategies` "Eclipse Clone phase"). Keep row numbers as written. Ignore the parameters `style`, `align`, `hidecol4`, `hidecol5`, `rows`, `bucket`, `buttons` and a `weapon` key without a number (2 templates).
3. **Item token.** In the bucket cell an item is `[[File:F|…|link=L]]`, optionally wrapped in `<span class="plink-template">…</span>` and optionally followed by `[[L|text]]`. `wikiName` is L with underscores turned into spaces and trimmed. F is the picture and is kept as a hint for groups (§6.4).
4. **Text between tokens.** Replace each strip marker (a string such as ``'"`UNIQ--ref-0000003A-QINU`"'``) with a footnote placeholder. Turn `<br>` into a line break. Remove all other tags. Decode `&amp;`, `&gt;`, `&nbsp;` and numeric entities. Remove bold and italic quote marks.
5. **Annotations.** Parenthesised groups, and the bare tags `POH`, `POH*`, `STASH`, `Shop`, `skip`, `Situational` and `no autocast`, are annotations of the item before them.
6. **Separator.** What remains between two tokens decides how they relate, in this precedence:
   - contains `+` or `&`, or the word "and" or "with": the second token starts a new **part**;
   - else contains `>`: the second token starts a new **tier**;
   - else (a `/`, the word "or", a comma, only a line break, or nothing at all): the second token is another **alternative** in the same tier.
   
   `+` therefore binds loosest and `/` tightest. Real cells that show this: "Fighter torso / Blood Moon chestplate + Crystal body", "Oathplate chest > Torva platebody + Masori body (f)", "Bandos godsword + Elder maul > Dragon warhammer". Any other words left over are kept as an annotation and never act as a separator. One known ambiguous cell exists: "Atlatl dart / Ruby dragon bolts (e) + dragon bolts".
7. **Edges.** Text before the first token is the cell's `lead` ("Crush defence"). Text after the last token is an annotation of the last item. A trailing plain link without a picture, such as `/[[Rada's blessing 2|2]]` (26 cells), is one more alternative whose name is the link target.
8. **Cells without a token** (74 cells). If the cell contains `[[File:X]]` followed by a plain link `[[Target|…]]`, it is one alternative named Target. Otherwise it is a text cell ("See Ranged"). A text cell is shown as written and is never a candidate. A text cell that starts with "None" means the wiki leaves the slot empty in that row.
9. **Footnotes.** In the wikitext cell of the same template, slot and row, list the footnote constructs in order: `{{efn|…}}`, `{{efn|name=X|…}}`, `{{efn|name=X}}`, `{{refn|…}}`, `{{NamedRef|X}}`, `<ref …>…</ref>` and `<ref name=X />`. Resolve named ones through a page-wide map from name to text (796 definitions and 848 reuses on the 155 pages; one name had no definition). The k-th construct belongs to the k-th placeholder of the bucket cell and attaches to the item before that placeholder. The counts were equal in 2,023 of 2,029 cells. Where they differ, attach all notes to the cell's first item and continue. Note text is reduced to plain text: links become their label, templates and quote marks are removed.
10. **Conditions.** Turn notes and annotations into Conditions with the rules of §7.3.
11. **Resolve.** Resolve every `wikiName` (§6) and set `slotOk`: true when at least one resolved item has the equipment slot of the list it stands in (`2h` counts as `weapon`; `special` accepts any slot). There are 33 wrong-slot mentions, for example Dragon dart in an ammo list and Dinh's bulwark in a shield list. A wrong-slot item is never a candidate for that slot; it is shown in the Recommended view as written.
12. **The `special` slot.** 979 of its 980 item mentions are weapons. They are special-attack weapons to carry. They are never worn by the algorithm and feed the inventory (§10.3).

Counts with this parser on the 14,951 bucket cells: 235 cells have more than one part, 481 more than one tier, 2,981 more than one alternative, and 295 separators are a bare line break or plain adjacency. 50 cells mix `+` with `/` or `>`.

### 5.2 Inventory cells

The template is `{{Inventory|…}}`. There were 342 on the 155 gear-table pages.

- **Parameters.** `align` and `orient` (`h` for horizontal) are layout. Slots are the keys `1` to `28`. They are written either positionally (`|Item|Item||Item…`, 133 templates) or numbered (`|1=Item|24=Item…`, 209 templates), never mixed. In the positional form the k-th unnamed parameter is slot k and an empty parameter is an empty slot. Keys of the form `<N>link` are ignored.
- **Keys above 28.** Ten templates carry a key 29 or 32. An empty value above 28 is dropped. A non-empty one is kept in `overflow` and shown after the grid. The parser never throws on it.
- **Cell grammar** (from `Template:Inventory/doc`): `Name[;Page#Anchor][;n][\amount]`.
  - `Name` is the item's wiki name; underscores are spaces.
  - `;Page#Anchor` is given when the picture name differs from the page anchor.
  - `;n` marks a noted item. `\amount` is a stack size. The two may come in either order.
  - Real cells: `Extended anti-venom+`, `Death rune\1000`, `Superior dragon bones\500;n`, `Dragon dagger(p++);Dragon dagger#Poison++`.
- **Nested class templates.** 661 of 8,581 non-empty cells contain a template instead of a name.
  - `{{Cheap food}}` (483 cells) expands on the wiki to the cheapest of Manta ray, Tuna potato, Anglerfish, Dark crab and Bluefin. The cell becomes `kind: 'class'`, `cls: 'food'`.
  - `{{Cheap prayer}}` (161 cells) expands to Prayer potion(4) or Super restore(4), whichever restores Prayer more cheaply. The cell becomes `cls: 'prayerRestore'`.
  - `{{MinPrice|format=item|link=n|A|B|…}}` (17 cells) is "the cheapest of A, B, …". The cell becomes `kind: 'class'` with `cls: null` and `clsMembers` set to the resolved A, B, ….
  - Any other template in a cell makes the cell `unresolved`.
- **A plain link** `[[X]]` in a cell (1 cell) is the name X.
- **Resolution.** Names resolve through §6. Of the 572 distinct plain names, 484 matched an `item_name` and 50 a `page_name`. The other 38 are mostly names with the quantity or noted suffixes or an underscore, which resolve once the grammar is applied; a few, such as `Cannonball` and `Dwarven rock cake (cool)`, match no item. A name that does not resolve gives `kind: 'unresolved'` and is shown as written.
- **Doses.** A name with a dose suffix, such as `Prayer potion(4)`, is that dose. A name without a suffix on a page that has dose versions, such as `Prayer potion` (69 cells) or `Super restore` (129 cells), means any dose.

### 5.3 Rune pouch

`{{Rune pouch|align=…|R1|R2|R3|R4}}` lists up to four runes, positionally or as `1=` to `4=`. Each entry is `Rune name[\amount]`. A fourth entry means the wiki assumes a divine rune pouch. There were 188 on 71 pages. A rune pouch template belongs to the inventory of the same tab; outside tabs, to the nearest inventory under the same heading. 183 of the 342 inventories have one within 400 characters.

### 5.4 Loadout

`{{Loadout|…}}` combines worn gear, inventory, rune pouch and spells. Only three pages use it (`Zulrah/Strategies` five times, `Ourania Altar`, `Treasure Trails/Strategies`), but Zulrah has no `{{Inventory}}` at all, so it must be parsed.

- Worn slots: `head`, `cape`, `neck`, `ammo`, `ammo2`, `weapon`, `torso`, `legs`, `shield`, `gloves`, `boots`, `ring`.
- Inventory: 28 cells, positional or `1=` to `28=`, with the grammar of §5.2 including `{{Cheap food}}` and `{{Cheap prayer}}`.
- Runes: `rune1` to `rune4`. Spells: `spell1` to `spell5`; the value `placeholder` is ignored.
- Ignored: `loadoutname` (kept as a fallback label), `loadouticon`, `align`, `renderempty`, `display`, `buttons`.

It produces one `Loadout` with `inventory` and `runePouch` filled.

### 5.5 Equipment

`{{Equipment|…}}` shows one worn item per slot: `head`, `cape`, `neck`, `ammo`, `ammo2`, `weapon`, `torso`, `legs`, `shield`, `gloves`, `boots`, `ring`, with optional `ammoquantity`, `ammo2quantity` and `weaponquantity`. A value is `Name[;Page#Anchor][;g]`; `;g` only selects a GIF picture and is dropped. `align`, `buttons` and `stats` are layout. There were 164 on 54 of the gear-table pages.

An `{{Equipment}}` and an `{{Inventory}}` within 200 characters of each other in the same tab or under the same heading form one `Loadout` (114 inventories have such a neighbour).

### 5.6 Tabs and headings

- **Tab.** A template is in a tab when it lies inside a `<tabber>…</tabber>` element. Use the innermost one. Inside it, tabs are separated by lines containing `|-|`, and each tab starts with `Label=`. The tab label of a template is the label of the tab that contains it.
- **Heading path.** The stack of `==Heading==` titles above the template, outermost first, with links reduced to their label.
- **Variant label.** Tab label, else the `style` parameter, else the innermost heading, else "Setup n" where n is the table's position on the page. Both the tab label and the style are kept, because they differ on some pages: on `Vorkath/Strategies` the tab is "Ranged" and the style is "Ranged (crossbow)"; on `Slayer task/Trolls` two tables share the style "Magic" under the tabs "Magic (Low level)" and "Magic".
- **Several tables in one tab** are separate variants that share the tab's inventories (`Yama/Strategies` has two tables in the tab "Melee").
- **Labels that read alike.** A variant is shown by its label and, where it says more, its style; no two variants of one activity may read the same. Three steps make that so, each only where the one before left two alike. (1) Example loadouts of one place that stand side by side in the columns of a wiki table with one row of header cells take the header of their column behind their name: the five worn sets of `Chambers of Xeric/Strategies` are "Equipment › Setups › Minimum", "… › Standard", "… › Bowfa", "… › DHCB" and "… › Max", and their inventories are called the same. (2) Variants of an activity that is built from several pages take the title of their page in brackets: "Melee (Chambers of Xeric/Challenge Mode)". (3) What still reads alike is numbered in page order, with the label kept in front of the number: "Mid Level / Flinching 1", "Mid Level / Flinching 2". A label is never a number alone. On the saved data step 1 names 7 loadouts, step 2 six tables of one activity and step 3 four variants of two activities; the variant ids, which a stored choice names, do not change.

### 5.7 Pairing inventories and loadouts with gear tables

For each inventory, example loadout and rune pouch on a page, in this order:

1. **Same tab.** It lies in the same tab of the same `<tabber>` as a gear table: attach it to that table's variant (211 of 342 inventories).
2. **Same label.** Its tab label equals the tab label or the `style` of a gear table elsewhere on the page, after lower-casing and removing everything but letters and digits: attach (8).
3. **Single table.** It is not in a tab and the page has exactly one gear table: attach (28).
4. **Same heading.** It is not in a tab and its heading path equals that of a gear table: attach (13).
5. **Unpaired.** Otherwise (82 inventories, 24%) it goes to `Activity.extras`.

An unpaired inventory is never attached to a gear table. The view lists unpaired items under "Other wiki setups on this page", each with its own label (tab label, else heading path, else "Inventory n"). An unpaired group that contains an `{{Equipment}}` or `{{Loadout}}` is a full example setup and is offered as its own variant with `gear: null`; its worn items are shown with owned marks only, because it has no ranks to choose from. An unpaired inventory without worn items is shown with the same annotations as any other inventory (§10).

Pages with no gear table (training guides, §12.4) pair by heading only: everything under one method heading is one variant.

## 6. Item resolution

### 6.1 The item index

The index is built from the `infobox_item` bucket (§3.3): 16,900 rows over 12,490 pages on 2026-10-13. One row is one version of one item page.

Build rules, each of which answers a trap in the data:

- **Ids.** `item_id` is a repeated text field. Keep only values that are all digits. 1,152 values are not (`N/A`, `hist22722`). 89 rows have no id and are dropped. 76 rows have more than one id; all of them belong to the row.
- **`byId`.** id → row. 13 ids are claimed by more than one row; keep the row with `default_version` true, else the first by `page_name_sub`, and count the collisions in the dataset status.
- **`byItemName`.** lower-case `item_name` → every id of every row with that name. Names are not unique: 963 names are used by more than one page ("Coins", "Knife"). The map is one-to-many on purpose.
- **`byPageName`.** lower-case `page_name` → every id of every row of that page. This is the **page family**: all versions of one item page (charged and uncharged, every dose, every degradation state).
- **Doses.** A row is a dose row when `version_anchor` matches `^\d+ dose$`. Its dose count is that number. The `item_name` carries the same number in brackets, with or without a space before it ("Prayer potion(4)", "Absorption (4)"). The dose-less item is the page.
- **Display.** The row with `default_version` true gives the id used for the icon and the price of a page.
- **Coverage.** The index contains every id of `equipment.json` (5,436 of 5,436) and of the price mapping (4,663 of 4,663), so it is a superset of both.

### 6.2 Resolving a wiki name

`resolve(wikiName, tableSlot)` returns an `ItemRef`.

1. Normalise: underscores to spaces, trim, collapse spaces. Split off a `#anchor` if present.
2. If the normalised name, with or without its anchor, is a key of the group table (§6.4), return `kind: 'group'` with the members' ids. For the three slot-dependent groups the member list depends on `tableSlot`.
3. Otherwise look the name up, case-insensitively, in `byItemName`; if absent, in `byPageName`. With an anchor and a page match, keep only rows whose `version_anchor` equals the anchor, if any do.
4. Expand to the page family of every matched id, then add every id that `equipment_aliases.json` maps (directly or through a chain) to one of them.
5. If any id is found, return `kind: 'item'` with those ids and the display id of the first matched page. Otherwise return `kind: 'text'`.

Wiki names must never be compared with `equipment.json` names. The two differ: the wiki's "Ring of suffering (ri)" is id 20657, which `equipment.json` calls "Ring of suffering (i)" with version "Recoil"; "Ranging cape(t)" is id 9757, "Ranging cape" version "Trimmed"; "Dragon dagger(p++)" is id 5698. Of the 102 linked names that are not an `equipment.json` name, 27 resolve this way with no curated row.

Result on the 19,366 item mentions in the gear tables, measured with a reference resolver that had most of the group table: 18,333 resolve to an item in the right slot, 933 to a group, 33 to an item in the wrong slot, and 67 (39 distinct names) stay text. The rows added to the group table since that run (Crozier, Godsword, Rune god armour, Varrock armour and nine extra spellings) move 20 of those 67 mentions into groups.

### 6.3 Ownership and variants

- An `ItemRef` is **found** when any of its `itemIds` has a quantity above 0 in the owned pool. The found id is `ownedId`. When several are found, prefer in this order: a usable variant over an uncharged one over a broken one, then the higher quantity.
- The variant class is read from the `version` of the found id's own `equipment.json` row, **before** following aliases. The alias map sends the broken Dharok's platebody "0" to the undamaged id, so reading the version after aliasing would hide the damage.

  | `version` | Class | Effect |
  | --- | --- | --- |
  | `Broken`, `0` | broken | The item is skipped (`SKIP_BROKEN`). |
  | `Uncharged`, `Empty`, `Inactive`, `Unlit` | uncharged | The item is picked with the warning `VARIANT_UNCHARGED`. |
  | `25`, `50`, `75`, `100` | degraded | Picked with `VARIANT_DEGRADED`. |
  | anything else, including `Locked` | usable | No warning. |

- An item the user marked "I can't use this" (`account.manual.unusable`) is never found for worn slots (`SKIP_MARKED_UNUSABLE`).
- Charge counts are known only where the game uses separate item ids. The app makes no statement about the darts in a charged blowpipe or the charges left in a trident.

### 6.4 The group table

`wiki-groups.json` maps wiki names that stand for several items to their members. Members are `equipment.json` names; the build script resolves them to ids and fails if a member does not exist. "Six gods" means Ancient, Armadyl, Bandos, Guthix, Saradomin and Zamorak. Mentions are counts in the gear tables on 2026-10-12.

| Wiki name (all spellings seen) | Mentions | Members |
| --- | --- | --- |
| God blessing; God blessings | 208 | Ancient blessing, Holy blessing, Honourable blessing, Peaceful blessing, Unholy blessing, War blessing |
| Blessing | 6 | The six blessings above and Rada's blessing 1–4 |
| Rada's blessing | 8 | Rada's blessing 1, 2, 3, 4 |
| Blessed chaps; Blessed d'hide chaps; Blessed dragonhide chaps | 78 | Six gods' "chaps" |
| Blessed body; Blessed d'hide body; Blessed dragonhide body | 78 | Six gods' "d'hide body" |
| Blessed boots; Blessed d'hide boots | 67 | Six gods' "d'hide boots" |
| Blessed coif; Blessed d'hide coif | 40 | Six gods' "coif" |
| Blessed vambraces; Blessed bracers | 50 | Six gods' "bracers" |
| Blessed shield | 2 | Six gods' "d'hide shield" |
| God capes#Imbuing; Imbued god cape; Imbued god capes | 82 | Imbued Guthix cape, Imbued Saradomin cape, Imbued Zamorak cape |
| God capes; God cape | 50 | Guthix cape, Saradomin cape, Zamorak cape |
| Mitre | 33 | Six gods' "mitre" |
| Vestment cloak | 26 | Six gods' "cloak" |
| Stole | 20 | Six gods' "stole" |
| Vestment robe top | 16 | Six gods' "robe top" |
| Vestment robe legs | 16 | Six gods' "robe legs" |
| Crozier | 3 | Six gods' "crozier" |
| Halo; Halos | 6 | Ancient, Armadyl, Bandos, Brassica, Guthix, Saradomin, Seren and Zamorak halo |
| God book | 9 | Holy book, Unholy book, Book of Balance, Book of War, Book of Law, Book of Darkness |
| Godsword | 3 | Ancient, Armadyl, Bandos, Saradomin and Zamorak godsword |
| Ardougne cloak | 19 | Ardougne cloak 1, 2, 3, 4 |
| Explorer's ring | 18 | Explorer's ring 1, 2, 3, 4 |
| Varrock armour | 1 | Varrock armour 1, 2, 3, 4 |
| Cape of Accomplishment (t) | 35 | Every `equipment.json` row whose name ends in " cape" and whose version is "Trimmed" (28 rows) |
| Cape of Accomplishment; Cape of accomplishment | 35 | Every row whose name ends in " cape" and whose version is "Trimmed" or "Untrimmed" (56 rows) |
| Barrows equipment (slot-dependent) | 21 | In a body list: Dharok's platebody, Guthan's platebody, Torag's platebody, Verac's brassard. In a legs list: Dharok's platelegs, Guthan's chainskirt, Torag's platelegs, Verac's plateskirt. In a head list: Dharok's helm, Guthan's helm, Torag's helm, Verac's helm |
| Barrows body; Barrows platebody; Barrows chestplate; Barrows top | 8 | The body list above |
| Barrows legs; Barrows platelegs | 5 | The legs list above |
| Barrows helm | 4 | The head list above |
| Rune god armour (slot-dependent) | 4 | Six gods' "full helm", "platebody", "platelegs" or "kiteshield" by slot |

The Barrows rows are a judgement: the wiki pictures show Torag's and Verac's pieces, so the four melee brothers are taken as the meaning. Every other row lists items with identical stats or a plain numbered series.

In the Recommended view a group is shown under its wiki name with the pictured member's icon. Where the gear table links a group by a page section ("God capes#Imbuing"), the name shown, in both views and in every sentence, is the group's first spelling that is no such link ("Imbued god cape"). In "My bank" mode the pick is the found member, with the detail `WIKI_EQUIVALENT`.

### 6.5 Names shown as text

These names resolve to no equipment and are shown as written, never as found: Trouver parchment, Hunter camo top, Hunter camo legs, Desert clothing, Dragonhide shield, Crossbow (weapon), Shortbow (weapon), Composite bow, Powered staff, Elemental staves, Elemental staff, Arrows, Helmet, Gnome hat, Team cape, Vorkath's head, every `Warm clothing#…` link and `Autocast#…`. A new unresolved name is logged with its page so the group table can be extended.

A name that is no item is shown without the `#anchor` of its link: "Warm clothing", not "Warm clothing#Cape slot", and "Autocast", not "Autocast#Arceuus spellbook". The anchor is where the wiki's link leads on its page; it is no part of a name. This holds in both views, in every sentence and in the list of unresolved names of an activity. A link that is an anchor and nothing else is shown as given. A name that resolves keeps its anchor, which says which version of an item page is meant (§6.2), and a group that the gear tables link by a page section is shown by its group name (§6.4).

### 6.6 Equivalent items

Some items are the item a gear list names in another state: corrupted so that it needs no charges, imbued, fortified, upgraded with a crystal, or recoloured by an ornament kit that the alias file does not know. The wiki's lists name one of them; a player who holds another holds the listed item for every purpose of a setup. Before this table the corrupted Bow of Faerdhinen was not found where the list says "Bow of Faerdhinen", the bow became a weapon outside the lists, and crystal armour was passed over for want of its bow.

`item-equivalents.json` holds one row per listed name: `name` (the item as the lists link it), `also` (the `equipment.json` names that count as it), `note` (the judgement in one sentence) and `source` (the item page that shows it). It is read during name resolution (§6.2): after step 4 the ids of every `also` name, with their page families and aliases, are added behind the item's own ids and kept apart as `alsoIds`. The name stays `kind: 'item'`: it keeps its own icon, its price and its place in the wiki's weapon order (§8.5), where an id that only counts as a weapon is compared as that weapon unless a list names it itself. A group (§6.4) answers before this table, so no row may carry a spelling of a group. A found equivalent is shown under its own name with the detail `WIKI_EQUIVALENT`, as a found group member is. A row, or a group, with `same: true` says more: its items have the same bonuses and the same effect by their wiki pages, as a max cape has those of the cape it is made from. Such items are one item to the order of the wiki's worn lists (`better.js`), and `validate.js` holds them to equal bonuses.

A row goes one way, and only upward or sideways: the items in `also` are never weaker in the stats the list wants than the item named. That is why "Magic shortbow" takes the imbued bow and "Magic shortbow (i)" does not take the plain one, and why the wrapped gloves are no row (their defences are zero and their attack bonuses differ from the gloves they are made from).

| Listed name | Also counts | Why |
| --- | --- | --- |
| Bow of Faerdhinen | Bow of Faerdhinen (c) | The corrupted bow is the same bow without charges. |
| Blade of Saeldor | Blade of Saeldor (c) | The corrupted blade is the same blade without charges. |
| Trident of the Seas | Trident of the Seas (e); (o) | More charges, or a recolour; bonuses and spell are the same. |
| Trident of the Swamp | Trident of the Swamp (e) | More charges; bonuses and spell are the same. |
| Iban's staff | Iban's staff (u) | More charges; bonuses and spell are the same. |
| Iban's staff (u) | Iban's staff | Fewer charges; bonuses and spell are the same. |
| Magic shortbow | Magic shortbow (i) | Higher ranged attack and a cheaper special attack. |
| Slayer's staff | Slayer's staff (e) | A Slayer's staff that holds charges for a stronger Magic Dart. |
| Infernal axe; Infernal pickaxe; Infernal harpoon | each one's (or) and (or) (Trailblazer Reloaded) | Recolours. |
| Salve amulet | Salve amulet (e); Salve amulet(i); Salve amulet(ei) | A higher bonus, or the bonus for Ranged and Magic as well. |
| Salve amulet (e) | Salve amulet(ei) | The bonus for Ranged and Magic as well. |
| Berserker ring; Archers ring; Seers ring; Granite ring; Ring of the gods; Ring of suffering | each one's (i) | The same ring with its bonuses doubled. |
| Black mask | Black mask (i) | The Slayer bonus for Ranged and Magic as well. |
| Masori mask; Masori body; Masori chaps | each one's (f) | Higher defences. |
| Elidinis' ward | Elidinis' ward (f) | Higher bonuses; its ornamented copy is a recolour of it. |
| Avernic treads | the seven upgraded treads | The bonuses of one, two or all three crystals added. |
| Slayer ring | Slayer ring (eternal) | Never runs out of charges. |

The rows were found by listing, for every name the 477 gear tables link, the item pages whose name starts with the same stem and whose ids the name did not reach, and then comparing the bonuses of each pair in `equipment.json`. Left out on purpose: the Gauntlet's crystal weapons (other items with the same stem), the Bounty Hunter, Deadman and Nightmare Zone copies (other stats or not obtainable), the Accursed and Thammaron's sceptre (a) (they lose the built-in spell), unenchanted bolts, a plain item for a listed imbued one, and the wrapped gloves.

The crystal set's weapon condition (§7.1 row 5) names the corrupted bow beside the Bow of Faerdhinen and the crystal bow, because a condition compares `equipment.json` names and does not pass through name resolution.

## 7. Conditions

### 7.1 The condition table

`item-conditions.json` holds conditions that belong to an item wherever the wiki lists it. Rows 1–7 can invalidate a wiki pick. Rows 8–14 matter for fills, for the wiki's general Slayer tables (§7.4) and for upgrades: on a table the wiki wrote for the activity itself, its listing answers for them.

| # | Items | Condition | Effect text shown | Validated | Source |
| --- | --- | --- | --- | --- | --- |
| 1 | Slayer helmet, Slayer helmet (i), and every recolour that `equipment_aliases.json` maps to them | `onTask` | Melee: 16.67% accuracy and damage on task. Ranged and Magic: 15%, imbued version only. | yes | `Slayer helmet`; `Slayer equipment` |
| 2 | Black mask, Black mask (i), every charge id | `onTask` | Same as row 1. | yes | `Black mask` |
| 3 | Salve amulet, Salve amulet (e), Salve amulet(i), Salve amulet(ei) | `targetAttribute: undead` | No percentage is shown. Note: does not stack with rows 1–2. | yes, and quoted on the four item pages | `Salve amulet` |
| 4 | Void knight top, Void knight robe, Void knight gloves, Void melee helm, Void ranger helm, Void mage helm, Elite void top, Elite void robe | `setComplete: void` | None. | yes | Wiki footnotes on 30 or more cells; `Void Knight equipment` |
| 5 | Crystal helm, Crystal body, Crystal legs | `setComplete: crystal` and `withWeapon` Bow of faerdhinen or Crystal bow | None. | yes | Wiki footnotes on 14 cells |
| 6 | Dharok's helm, Dharok's platebody, Dharok's platelegs, Dharok's greataxe | `setComplete: dharok` | None. | yes | Wiki footnote on 4 cells |
| 7 | Shayzien helm (5), Shayzien body (5), Shayzien greaves (5), Shayzien boots (5), Shayzien gloves (5) | `setComplete: shayzien5` | None. | yes | `Slayer equipment`; footnote on `Lizardman shaman/Strategies` |
| 8 | Craw's bow, Webweaver bow, Viggora's chainmace, Ursine chainmace, Thammaron's sceptre, Accursed sceptre | `location: wilderness` | "In the Wilderness this gives 50% accuracy and damage while it is charged with revenant ether." | yes | Item pages |
| 9 | Dragon hunter lance, Dragon hunter crossbow and its two ornamented versions, Dragon hunter wand | `targetAttribute: dragon` | "Against dragons this gives extra accuracy and damage." | yes | Item pages |
| 10 | Arclight, Emberlight, Darklight, Silverlight, Scorching bow | `targetAttribute: demon` | "Against demons this gives extra accuracy and damage." | yes | Item pages |
| 11 | Keris, Keris partisan, Keris partisan of breaching, Keris partisan of corruption, Keris partisan of the sun, Keris partisan of amascut | `targetAttribute: kalphite` | "Against kalphites this gives extra damage." | yes | Item pages |
| 12 | Bone mace, Bone shortbow, Bone staff | `targetAttribute: rat` | "Against rats this adds 10 to your maximum hit." | yes | Item pages |
| 13 | Barronite mace | `targetAttribute: golem` | "Against golems this gives 15% accuracy and damage." | yes | Item pages |
| 14 | Gadderhammer | `targetAttribute: shade` | "Against shades this gives 25% more damage." | yes | Item pages |

**Validated.** Every row says whether its rule was read on the pages of its items (`validated`). A row that is not validated still does its work: it passes an item over where its condition fails. But the app makes no sentence from it: no `SKIP_RULE` with its rule and no `EFFECT`, and the item is passed over in silence. A row whose condition hangs on the monster or on the place (`targetAttribute`, `location`: rows 3 and 8 to 14) is validated against the saved page of each of its items: it names a sentence of each page that states the rule (`evidence: [{ page, quote }]`), and the validation script checks that the page holds it. A row is set to validated, and given its effect sentence (`effect.any`, one sentence for every combat class, with only the figures the page states), in the same change that writes its evidence. Rows 9 to 14 name the weapons whose strength hangs on the monster; the attribute is the monster data's own word. Row 9 counts the two ornamented Dragon hunter crossbows through the alias file, as rows 1, 2, 4 and 5 count their recolours.

Rows 3 and 8 to 14 were validated on 2026-10-14 against the item pages saved for question Q1 of the 3a plan (one request, `stage-3a/data/bane_0.json`; no title was redirected). A figure stands in an effect sentence only where every item page of the row gives that same figure: the dragon hunter weapons give 20/20, 30/25 and 75/40 per cent, the demonbane weapons 70, 60 or 30, the keris 33 or 15, so those sentences name none. The Purging staff was asked for with row 10 and is not in it: its page gives it the highest magic attack bonus of any weapon and a bonus to demonbane spells, which is no bonus that only demons feel, and the row would pass the staff over everywhere else. Row 12's rule says what the three pages say: a rat bone weapon "cannot be used against any other type of monster". In Recommended mode the line of a `targetAttribute` row ("against dragon monsters") is shown only for a validated row (the user's ruling on Q2).

Each row also carries one sentence that states its rule. It is shown, with the provenance RULE and the row's source page, when a validated row passes an item over and the wiki wrote no note of its own that could be quoted (`SKIP_RULE`, §9.3):

| # | Rule text |
| --- | --- |
| 1 | A Slayer helmet only gives its bonus on a Slayer task. |
| 2 | A Black mask only gives its bonus on a Slayer task. |
| 3 | A Salve amulet only gives its bonus against undead monsters. |
| 4 | Void Knight equipment only gives its set bonus when the gloves, a top, a robe and a helm are all worn. |
| 5 | Crystal armour only adds its bonus with the Bow of Faerdhinen or a crystal bow. |
| 6 | Dharok's equipment only gives its set effect when all four pieces are worn. |
| 7 | Shayzien armour (5) only gives its protection when all five pieces are worn. |
| 8 | This weapon only gives its bonus in the Wilderness. |
| 9 | A dragon hunter weapon only gives its bonus against dragons. |
| 10 | A demonbane weapon only gives its bonus against demons. |
| 11 | A keris only gives its bonus against kalphites. |
| 12 | A rat bone weapon can only be used against rats. |
| 13 | A Barronite mace only gives its bonus against golems. |
| 14 | A Gadderhammer only gives its bonus against shades. |

Why rows 1 and 2 are needed: 154 of the 330 tables on `/Strategies` pages list a Slayer helmet or Black mask in the head slot, 149 of them in row 1. Of the 180 such entries, 55 carry a footnote, 59 an inline remark such as "(on task)", and 66 carry no marking at all; 48 tables have at least one unmarked entry. Without the rule a bank setup for a boss would put the Slayer helmet first for a player who is not on task.

The percentages in rows 1 and 2 were read on the wiki on 2026-10-13. The salve percentages for the (e) and (ei) versions were not, so row 3 shows none.

### 7.2 Sets

The sets live in `src/shared/data/equipment-sets.json`, the one source of every set (the set alternative plan, D11 to D13, 5.2). It holds fourteen sets of two kinds, each with its pieces by slot (best first: Elite before plain), the styles it serves, its companion weapon and its enhancer where it has one, its clashes, and the wiki's own words for its effect with quotes held to saved pages. The condition table above keeps rows 4 to 7, which ask for the four gate sets, and has no sets of its own. `buildConditionIndex(itemConditions, index, equipmentSets, groups)` reads the sets from it: `sets` holds the gate sets, `allSets` all fourteen, `setsOf(id)` names every set an item is a piece of.

**Gate sets.** Their pieces leave the fill pool and are worn with the full set only (§8.3 step 2):

| Set | Complete when found |
| --- | --- |
| `void` | Void knight gloves; a top (Elite void top or Void knight top); a robe (Elite void robe or Void knight robe); and a helm. The helm must match the variant's combat class (melee, ranger, mage); for a `mixed` or unknown class any helm counts. |
| `crystal` | Crystal helm, Crystal body and Crystal legs. Worn only with its companion, the Bow of Faerdhinen (with the corrupted bow, which the table of equivalents counts as it) or a Crystal bow. |
| `dharok` | All four Dharok's pieces. |
| `shayzien5` | All five tier-5 Shayzien pieces. |

**Bonus sets.** Justiciar, obsidian, the five other Barrows sets (Ahrim's, Karil's, Guthan's, Torag's, Verac's) and the three Moon sets. Their pieces stay items of their own: ranked where the wiki lists them, fills where it does not, and never passed over for the set (the walk's mode `free`). The set exists for the set tabs of the set alternative plan, which never change what the default setup wears. Inquisitor's, Virtus, Bloodbark, Torva, Oathplate and Sunfire fanatic are no sets: their bonus is per piece, or they have no set effect.

A broken piece does not count. An uncharged (inactive) crystal piece counts and carries its warning. A set that is not complete names each missing group by one item: a group of several items by the piece the others are made from (the Void knight top), the Void helm by the helm of the variant's class.

### 7.3 From notes and annotations to conditions

Applied to each note and annotation of an item, first match wins. Matching is case-insensitive on the plain text.

| Pattern | Condition |
| --- | --- |
| The word "task" together with "on", "while", "when", "if", "only" or "assigned"; or "task only" | `onTask`. If the text names a monster ("Only on a Wyrm slayer task"), `category` is that monster's Slayer category; otherwise the activity's. |
| "full void", "full elite void", "full Void Knight equipment", "full set of Void" | `setComplete: void` |
| "full crystal", "full set of crystal armour", "crystal set" | `setComplete: crystal` with `withWeapon` Bow of faerdhinen or Crystal bow |
| "full Dharok" | `setComplete: dharok` |
| "full tier-5 Shayzien", "full Shayzien" | `setComplete: shayzien5` |
| "if using X", "only with X", "only when using X", "only if bringing X", where X resolves to an item on the same table or is one of: crossbow, bow, twisted bow, blowpipe, one-handed or 1-handed weapon, two-handed weapon | `withWeapon` with the matching ids, category or hands |
| "Elite Kourend" | `diary` Kourend & Kebos, elite (used as an exemption by §11.5) |
| Anything else | `text` |

In a rough classification of the 2,456 footnotes, about 1,700 fall under "anything else" ("Set to crush", "Maximises prayer bonus"). They are shown as wiki notes and change nothing.

### 7.4 Evaluation

`evaluate(cond, ctx)` returns `met`, `unmet` or `unknown`. `ctx` holds the account snapshot, the activity, the variant, the weapon already picked, the owned pool and `onTask`.

| Condition | `met` | `unmet` | `unknown` |
| --- | --- | --- | --- |
| `onTask` | A Slayer task is active and matches (§11.4). | A task is known and does not match, or the account has no task. | The `slayer` section is missing. |
| `setComplete` | Every piece group has a found, unbroken item. | Otherwise. | The bank section is missing. |
| `withWeapon` | The picked weapon matches. | A weapon is picked and does not match. | No weapon is picked yet. |
| `targetAttribute` | The item is listed by the wiki for this variant, and the variant is a table the wiki wrote for the activity itself (`source: 'wiki'`); or every monster of the activity has the attribute. | No monster of the activity has it. | Some have it; the attributes of a monster are not known; or the activity names no monster. |
| `location: wilderness` | The item is listed by the wiki for this variant; or the task's master is Krystilia; or the variant's own weapon lists contain a row-8 item. | Otherwise. | Never. |
| `quest`, `skill`, `diary`, `unlock` | As base §9.1. | As base §9.1. | The section is missing. |
| `text` | Never evaluated; shown as a wiki note. | — | — |

**`targetAttribute` on a general table.** On a variant with `source: 'wikiGeneric'` the wiki's listing does not answer the condition; the monsters of the task do. The tables of `Slayer training` are written for every task: its "Magic (Barrage)" list names the Dragon hunter wand as an equal of the Ancient sceptre, and on a Kalphite task that listing knows nothing of what is fought. There a listed item whose attribute no monster has is passed over like any item with a failed condition of the table; one whose attribute is not known stays, as below.

How the result is used:

- `unmet` removes the item from the candidates and records a skip reason. A condition of the condition table gives its row's rule as that reason (`SKIP_RULE`) only where the row is validated (§7.1); otherwise the item is passed over without a sentence.
- `unknown` on `onTask` is treated as `unmet`. The setup carries the note `ON_TASK_UNKNOWN`, and the view offers a switch "I am on a Slayer task for this boss" that sets `onTask` for that view until the app closes. The switch is drawn only where it changes something: the boss can be a Slayer task (it has a boss task of its own or one of its monsters belongs to a Slayer category) and the variant on screen lists an item that works on a task alone. A raid, Wintertodt or a table without a Slayer helmet shows none.
- `unknown` on any other condition keeps the item as a candidate and adds the note or condition text to its details. The one exception is a fill (§8.5): an item with a `targetAttribute` row fills a slot only where the answer is `met`.
- A variant whose `requires` evaluate to `unmet` is demoted (§8.2). `unknown` does not demote it.

## 8. Selection

### 8.1 Inputs

`buildSetup(activity, variantId, mode, account, datasets)` is a pure function in `src/shared/setup/`. It reads the variant, the owned pool with quantities for every item id (§17.4), the account's skills, quests, diaries and Slayer section, the condition table, the required-items table and, when present, wear-requirement rows.

### 8.2 The default variant

When the user has not chosen a variant for the activity, the default is the first variant of this order: what a table is (the demotions below), then whether a weapon of its own list was found, then the coverage score, then the ties.

- **Rank quality.** `q(row, tier) = max(0.1, 1 − 0.2·(row − 1) − 0.05·(tier − 1))` for a pick from the wiki list. A `FILL_STAT` pick counts 0.05. An empty slot counts 0.
- **Weights.** weapon 3; head, body, legs, neck, cape, hands, shield 1; feet, ring 0.75; ammo 0.5. `special` is not counted.
- **Coverage.** `Σ w·q / Σ w` over the slots the table lists. The shield is left out when the picked weapon is two-handed. `filled` is the number of slots with a pick from the wiki list and `listed` the number of slots counted.
- **Demotion.** A variant marked `special` sorts after every variant that is not, whatever its coverage: a table the wiki wrote for a diary task, a speedrun, a pure, or one phase or one part of a fight is never the default, and never the variant the boss list judges gear by, while the activity has a whole table for everyone. It stays in the strip with its mark and opens when the user chooses it. (As first written a special variant lost 0.15 of its coverage; a mid-level bank then opened Zulrah on "Magic (Diary kill)".) Among the others, a variant whose `requires` are `unmet` sorts after every variant whose are not.
- **A found listed weapon first.** Among the tables that are left on the same footing by the demotions (in the first place the whole tables that are not special and whose requirements are not unmet), a table of which a weapon of its own wiki list was found sorts before every table whose weapon is a fill (`FILL_STAT`, or a special-attack weapon worn as the main weapon, `SPECIAL_MAIN`) or missing. Inside each of the two groups the coverage score decides as before. The reason: the gear of a table is chosen for its weapon, so a setup the wiki wrote around a weapon the player has is better advice than a fuller table worn with a weapon the app had to guess. Where no table has a listed weapon found, nothing changes: coverage decides alone.
- **Ties.** The better weapon row first, then wiki order.
- **A bank past a table for modest gear** (no-blank-cells plan, second round; `pastModest.js`). Where the first table of this order is modest (better.js reads it so: "Budget", "Low level", "Entry level" and the like, or `variant-rules.json` names it) and the bank's best replaced three or more of its picks, or a third of its listed slots (the summary's `higher` against `listed`), the first whole table after it of the same combat class that is not modest, not special, not avoided, with no unmet requirement, and whose weapon slot holds a weapon of its own list (or one the bank holds above such a weapon), takes the first place. A table the task forces or prefers keeps it. The table that opens so says `VARIANT_PAST` (§9.5).
- **The boss list** judges gear by the first table of the same order (§13.3).
- **User choice.** Once the user opens another variant, that choice is stored per account and activity (`account.manual.variantChoice`) and wins from then on.
- **Set tabs are never the default** (the set alternative plan, D18 and D32; §22). A table worn with a complete set it names (`setTabsOf()` of `setTabs.js`) is offered as a setup of its own in "From my bank", listed under "More setups" right after its table. `orderVariants()` leaves a tab out, the boss list never judges by one, and a tab is never given `VARIANT_DEFAULT` (`checkSetup` rule 20).
- **A stored tab** (D22, D32). Choosing a tab stores its id (`set:<setId>@<tableId>`, `switches:void@<tableId>`) as the choice, where the activity has the table and the set is one of the sets table. `defaultVariantId(activity, summaries, account, { mode, tabs })` honours it: in "From my bank", while the tab is among the tabs the call offers, it opens first as the user's choice (`VARIANT_USER`); in "Recommended", which shows no tab, it opens its table as the user's choice, while the wiki still has the table; otherwise (the tab is no longer offered, or no tabs are given) it is no choice, and the order above decides, so the table that opens then can carry `VARIANT_DEFAULT`. The boss list hands in no tabs: a stored tab never makes it judge by the tab's table.

`variant-rules.json` holds the two small label rules:

- **Special-purpose labels.** A label containing one of the words diary, speed, speedrun, GM, grandmaster, flinch, flinching, safespot, pure, smuggle, totems, phase, or one of the phrases "ranged switches" and "stat draining", marks the variant `special`. A word or phrase counts only as whole words, in any case. The word list is a judgement made from the 146 tab labels and 179 style strings seen. The last four entries name a table for one phase or one part of a fight, which is no setup to open a boss on: "Totems" of The Nightmare, the "Phase 1 …" and "Phase 2 …" tables of the Abyssal Sire, "Ranged switches" of the Grotesque Guardians, "Stat Draining" of the Corporeal Beast. On the saved data the first ten entries mark 8 of the 477 gear tables and the last four 15 more (11 whole tables on those four pages; the other four are tables of one room, of the Tombs of Amascut and the Moons of Peril). "switches" alone is no entry: "Max Mage (0 switches)" of the Kalphite Queen is a whole setup, and so are "Minimal gear switching", "Fewer stat drains" and the tables whose style ends in "switch". At the Abyssal Sire every table is for one phase, so the mark reorders nothing there. Before these entries the rule "a found listed weapon first" opened The Nightmare on "Totems" for the mid-level bank.
- **Variant requirements.** A label containing barrage, burst or ancient gets `requires: quest Desert Treasure I`. The validation script checks that the quest name exists in the quest dataset and disables the rule if it does not.

Two rules about the weapon must be kept apart. The rule "best owned weapon row first" was rejected and stays rejected: it ranked the tables by the weapon row alone and fell back to plain wiki order whenever no listed weapon was found, which was the case for 55 of 119 activities with the mid-level test bank. On `K'ril Tsutsaroth/Strategies` it picked "Ranged" (first tab; no listed weapon in any tab) where coverage picks "Melee" (0.42, 8 of 11 slots). The rule in force asks only whether a listed weapon was found at all. It splits the tables into two groups and leaves the choice inside each to the coverage score, so K'ril still opens on "Melee", and every activity without a found listed weapon opens as it did.

What the rule changes was measured on the saved data when it was built. With the mid-level bank 6 of 67 bosses open on another table, each time leaving a table worn with a whip the wiki does not list for it: King Black Dragon "Melee" → "Crossbow & shield"; Spindel, Venenatis and Vorkath "Melee" → "Ranged" (the Rune crossbow of row 5); Shellbane Gryphon "Melee (POH)" → "Melee" (the whip is row 3 there); The Nightmare "Melee" → "Totems" (the Trident of the Seas of row 5). With the early and the late bank nothing changes, with the edge bank one boss (Brutus "Melee" → "Melee (high level)"). The case that led to the rule: the mid bank's Salve amulet(ei) counts as the Salve amulet (e) of Vorkath's "Melee" table (§6.6), which then fills 9 of 11 slots (0.470) against 8 of 11 for "Ranged" (0.427) and was the default, with a whip as a weapon fill and the caution "None of the wiki's weapons for Melee was found in your synced bank." in the boss list.

### 8.3 "My bank" selection

The steps run in this order, with one exception: step 3 runs first, before the sets of step 2 are decided (it keeps its number). Each step names the reason codes it emits (§9).

1. **Resolve and mark.** For every alternative in every cell, find it in the owned pool (§6.3). Emits the detail `WIKI_EQUIVALENT` when the found item is a group member or a variant with another name.
2. **Decide sets.** For each set of §7.2 that the variant's tables mention and that is complete, compute the coverage of the setup twice: with the set's pieces winning their slots, and with the set's pieces removed from the candidates. Keep the higher; on a tie, leave the set off. With the set on, its pieces carry `SET_PIECE`. With the set off or incomplete, each piece is skipped with `SKIP_SET_INCOMPLETE` (incomplete) or `SKIP_SET_NOT_USED` (complete, and the coverage no higher with it). "The variant's tables mention the set" is `namesSet()` of `conditions.js`: every piece group has an alternative, in any row, part or tier, in the lists of its slot (both weapon lists for a weapon piece), the Void helm of the variant's class (any helm for `mixed` or none); the special-attack list counts for nothing.
   - **A set forced on** (a set tab of the set alternative plan, D14 and D17: `selectSlots(…, { force: { setId, pieceFallback } })`; never for a call with a risk profile, W ruling 6). The set is on without a trial, a bonus set as well as a gate set; the other gate sets are decided as above on the slots it leaves free (not those of its pieces, of its companion, nor of an enhancer a note asks for). Each piece slot wears the best-placed listed piece found whole, with `SET_PIECE`. Within one tier the sets table's order decides (Elite before plain). Where the lists name only one member of a group of two (Elite void top) and the bank holds only the other whole (Void knight top), that one is worn at the place of the listed one, with `SET_PIECE_FOR` (in a set tab only; the default walk is unchanged). The companion (the Bow of Faerdhinen or a Crystal bow of crystal armour, an obsidian weapon of obsidian armour) is the best-placed found companion of the weapon lists, picked as a listed weapon is, with its wiki reason and `SET_COMPANION` (need `weapon`). Where a footnote of the table on a piece of the set or on its companion names the set's enhancer ("With Karil's crossbow, full set of Karil's armour, and Amulet of the Damned" at Zulrah), the enhancer is worn from its slot's list with its wiki reason and `SET_COMPANION` (need `noted`). The ammunition slot is walked with the weapon the walk wears (bolt racks for Karil's crossbow). Every other slot is the normal walk. A piece, a companion or a noted enhancer that cannot be worn leaves its slot to the normal walk, and the set is then not worn whole.
3. **Apply required items.** Take the rows of the required-items table (§11.5) that apply to the activity, less those the account is known to be exempt from. Which rows apply, what was found of each and the one sentence each gives is worked out in one place (`requiredFor()`); the walk acts on that answer and reports nothing itself. A row that cannot be judged yet (it is limited to monsters of which none is known to be fought, or to a place the task is not known to be in) decides nothing and is said as a note only.
   - **Found.** An entry of a row is found when the account holds a copy that is whole, is not marked "I can't use this" and is of the version the entry names (a Bug lantern only lit); an entry with a requirement of its own (a Slayer helmet against Sourhogs) only for an account that is known to meet it. An uncharged or degraded copy is found and carries its warning as on any pick.
   - **Where a row locks.** A worn row with a found item locks its slot when its strength is `required`, on every table. A row of another strength locks on a table of the general Slayer setup, and on a table of the wiki's own whose list for the slot names no item of the row. Where the wiki's own list names an item of the row, the wiki has ranked the protection itself and its order decides: the normal walk runs, and when its pick is no item of the row the setup carries the note `REQUIRED_NOTE`. (`Lizardman shaman/Strategies` lists the Slayer helmet (i) above the Shayzien helm (5), `Shellbane gryphon/Strategies` the Infernal cape above the Tortugan shield.) The set row locks by the same rule, read over the lists of all slots of the set, and only when all its pieces are found.
   - **A locked slot.** The slot's wiki list is read over every part of its cells, rows ascending and tiers in order: the first alternative that stands for a found item of the row is worn, with its row and tier (a Slayer helmet (i) the wiki lists satisfies the Earmuffs row). Where the list names none, the first found entry in the row's order is worn as an item no list names. Emits `REQUIRED`; details and warnings as on any pick. What the list ranks above it is not recorded as passed over. The item is worn whatever condition the wiki's list or the condition table puts on it: a Slayer helmet locked in for an account that is off task protects, and gives an `EFFECT` only where its condition is met.
   - **Nothing found** (of a set: not every piece): the row's `MISSING_REQUIRED` is a blocker of the setup and the slot is left to the normal walk.
   - **Sets.** A set of step 2 one of whose slots a row has locked is not tried: it is off, and its pieces are passed over as those of a set the variant's lists cannot hold. The set of a locked set row is on without a trial, and each of its slots carries `REQUIRED`.
   - **A shield or a potion** (the row against dragonfire, which either of two ways meets). With a member of `superAntifire` found the row is met and the shield slot is left to the walk. Else a found shield of the row is locked like the item of a worn row, on every table. Else a found member of `antifire` is listed with the warning of §10.4, and nothing is locked. With nothing found the row gives one `MISSING_REQUIRED` that names both ways.
   - **A locked shield** leaves no hand for a two-handed weapon: step 4 passes each over with `SKIP_TWO_HANDED`, and none is a candidate of step 5. A held two-handed weapon that would have competed in step 5 is named under the slot with the same reason, behind the listed weapons; of the three places a slot has, one is kept for the best of them, so that the fill is not read as the strongest weapon of a bank that holds a stronger one.
   - **A weapon row** of which something is found restricts step 4 to the row's weapons for the combat class of the table (§11.5). A listed weapon that is none of them is passed over without a sentence, found or not; one that is keeps its wiki reason. Where none is worn: a weapon the row names is worn, the first found in the row's order, with `REQUIRED`; a bow or crossbow the row admits for its ammunition is chosen among those found as in step 5, with `FILL_STAT`. With such a bow or crossbow in hand, listed or not, the ammunition slot holds the row's ammunition of the kind the weapon takes, the first found in the row's order, with `REQUIRED` and the warnings of step 7. With nothing of the row found: the blocker, and the normal walk.
   - An inventory requirement is handled in §10.
4. **Weapon.**
   1. Apply the label hint (§8.4).
   2. Merge the `weapon` and `twoHanded` lists into one order: by row, then tier, then written order; at equal row and tier a `weapon` entry comes before a `twoHanded` entry.
   3. Walk the order. A candidate is passed over when: `slotOk` is false; a condition is `unmet` (`SKIP_NOT_ON_TASK`, `SKIP_CONDITION`, `SKIP_SET_INCOMPLETE`); it is not found (`NOT_FOUND`); the found copy is broken (`SKIP_BROKEN`); the user marked it unusable (`SKIP_MARKED_UNUSABLE`); a wear-requirement row exists and fails (`SKIP_CANT_WEAR`); it is two-handed and step 3 locked the shield (`SKIP_TWO_HANDED`); it does not match the label hint (`SKIP_LABEL`).
   4. The first survivor is the pick: `WIKI_TOP` when it is in row 1 and tier 1, else `WIKI_RANK`. The first two passed-over items go into `skipped` and into `betterNotFound` when their reason is `NOT_FOUND`.
   5. **Tie between the lists.** If the best found `weapon` entry and the best found `twoHanded` entry (or, in a single mixed list, the best found one-handed and two-handed weapons) have the same row and tier, choose the one-handed weapon when a shield from the shield list is found, else the two-handed one. The other becomes `alternative` with the detail `TWO_HANDED_CHOICE`. In every other case the lower row wins and the best found weapon of the other kind is still emitted as `alternative`.
5. **No listed weapon found.** Pick by `FILL_STAT` (§8.5) among found weapons of the variant's combat class (all classes when it is `null`), after the same conditions, unusable marks and wear rows. If the label hint names a class and a found weapon matches it, only matching weapons compete. Nothing found: `KEEP_EMPTY` with `why: 'noneFound'` when no weapon-slot item is found at all, and with `why: 'nothingUseful'` when one is found that is no weapon here (a greegree, a weapon of another class, a listed weapon that was passed over).
6. **Two-handed pick.** The shield slot gets `KEEP_EMPTY` with `why: 'twoHanded'`.
7. **Ammunition.** Decide the ammunition kind from the picked weapon (§8.6). Walk the ammo list as in step 4 with one more skip: an arrow, bolt, javelin or atlatl dart of a kind the weapon does not take (`SKIP_AMMO_KIND`). When the weapon takes ammunition, blessings are passed over; when it takes none, only blessings are candidates. The pick gets `AMMO_FOR_WEAPON` when the weapon takes ammunition, else `WIKI_TOP` or `WIKI_RANK`. Nothing from the list found: `FILL_STAT` by ranged strength among found ammunition of the right kind; nothing at all: `KEEP_EMPTY` (`why: 'noneFound'`, or `'notNeeded'` when the weapon takes none). Warnings: `LOW_QTY` under 100 of an ammunition item; `AMMO_TIER_UNVERIFIED` when the ammunition came from `FILL_STAT`, when the weapon came from `FILL_STAT`, or when the ammunition's wiki row is above the weapon's wiki row.
8. **Other worn slots** (head, neck, cape, body, legs, hands, feet, ring, shield). Walk the first part of each cell as in step 4. In a cell with several parts, the parts whose item class differs from the variant's go to `switches`; when the variant is `multiStyle`, the part matching the picked weapon's class is the worn one. No survivor: `FILL_STAT` by the slot metric of §8.5, but only when the best candidate has a positive value for at least one component; otherwise `KEEP_EMPTY` with `why: 'nothingUseful'`. A row whose text cell starts with "None" and that is reached before any found item gives `KEEP_EMPTY` with `why: 'wikiNone'`.
9. **Special-attack weapons.** Every found alternative of the `special` list goes to `SetupResult.special` and into the inventory as `INV_SWITCH`.
10. **Check.** The result must satisfy: no shield with a two-handed weapon; ammunition kind fits the weapon; no single-quantity item in two slots; exactly one primary reason per slot; every picked id is in the owned pool. A violation is a bug and fails the smoke test.

Mid-level accounts depend on step 5 more than one would expect. The Abyssal whip is absent from every weapon list of `K'ril Tsutsaroth/Strategies`, and the Trident of the Seas from the Magic list of `Zulrah/Strategies`.

### 8.4 The label hint

The weapon list of a variant can mix weapon types while the label says which one the setup is written for. On `Vorkath/Strategies` the list is "Dragon hunter crossbow, Toxic blowpipe, Bow of Faerdhinen, Armadyl crossbow / Dragon crossbow, Rune crossbow", the style is "Ranged (crossbow)" and the ammunition rows are pairs of bolts. Taking the best row would pick a blowpipe with no shield and no usable ammunition.

- The hint is a predicate on weapons derived from the tab label and the style:

  | Word in the label | Weapons that match |
  | --- | --- |
  | crossbow | category `Crossbow` |
  | blowpipe | name contains "blowpipe" |
  | bow, tbow, bowfa (and not crossbow) | category `Bow` |
  | atlatl | name contains "atlatl" |
  | chin, chinchompa | category `Chinchompas` |
  | scythe | category `Scythe` |
  | shadow | Tumeken's shadow |
  | bulwark | name contains "bulwark" |
  | dharok | Dharok's greataxe |
  | the first word, six letters or longer, of any weapon named in the table | that weapon |

- The hint applies only when at least one candidate of the variant's weapon lists matches it.
- With a hint, step 4 of §8.3 skips non-matching candidates with `SKIP_LABEL`, and step 5 lets only matching found weapons compete. The best found non-matching weapon is still shown as `alternative`.
- If neither step finds a matching weapon, the hint is dropped, the setup carries the note `LABEL_MISMATCH`, and steps 4 and 5 run again without it.
- Both sentences name the weapon the label asks for, in words, and not the label: "a crossbow", "a blowpipe", "a bow", "an atlatl", "chinchompas", "a scythe", "Tumeken's shadow", "Dinh's bulwark", "Dharok's greataxe", and for the rule of the first word the weapon's own name ("Osmumten's fang"). Two matched words give "a crossbow or a blowpipe". The label itself read badly in front of "None was found": "The wiki wrote this setup for Ranged (Atlatl). None was found in your synced bank."

With the hint the Vorkath example gives Rune crossbow (row 5), Anti-dragon shield (row 2) and Ruby bolts (e) (row 2), with the blowpipe as the alternative.

### 8.5 `FILL_STAT`

`FILL_STAT` fills a slot for which no wiki-listed item is found. It is a heuristic, carries the provenance `ESTIMATE`, and its sentence says so.

- **What is a weapon.** The weapon slot of `equipment.json` holds 1,568 rows, and 617 of them are no weapon to fight with: greegrees, crates, banners, flowers, tools without a bonus, and the inactive and worn-out versions of real weapons. A row fills the weapon slot only when it has an attack speed of at least 2 ticks (every real weapon has 3 to 9; the others 0 or −1) and an attack or strength bonus above zero of its own class (stab, slash or crush and strength; ranged attack and ranged strength; magic attack and magic damage). On the data of 2026-10-12 the two tests agree: every row without a speed is also without a bonus. Without the rule the index below, which divides by the speed, ranks a Ninja monkey greegree (512) above a Ghrazi rapier (503).
- **A table without a weapon list.** Two boss tables list no weapon at all ("Moons of Peril armour", and "Minimal gear switching" of the Royal Titans). Such a table takes its combat class from the gear it does list: the class that more than half of the items its worn lists name first are worn for, and at least three of them (melee for the Moons of Peril, none for the Royal Titans). The weapon is then the best weapon found of that class by the rules below, of every class where the table has none, and its sentence begins "The wiki lists no weapon for this setup." in place of "Not on the wiki's list for this setup."
- **A weapon whose strength hangs on the monster.** An item with a `targetAttribute` row of the condition table (§7.1: the dragon hunter, demonbane, keris, ratbane, Barronite and Gadderhammer weapons of rows 9 to 14, and the Salve amulets of row 3 in the neck slot) is a candidate for a fill only where that condition is `met`: every monster of the activity is known to have the attribute. Where some have it, where the attributes of a monster are not known and where the activity names no monster (a raid), it does not compete. The reason: the wiki ranks a Dragon hunter lance above a Ghrazi rapier in 20 of the 23 weapon lists that name both (17 of the 20 on pages about dragons, wyverns, wyrms, drakes and the Alchemical Hydra, 3 on those of the Chambers of Xeric, whose Great Olm is a dragon), and by that count the lance stood above the rapier for setups where nothing is a dragon. A fill is an estimate, and such a weapon is not worn on a guess. Every held weapon that this rule alone kept out of the weapon slot is listed under it as passed over, behind the listed weapons that were passed over and while the slot's three places last, with the rule of its row (`SKIP_RULE`); a row that is not validated gives no sentence, and its weapon is left out without a word. Every other condition of the table keeps the rule of §7.4: only an answer `unmet` takes a candidate out (task headgear, as before, needs a task that is known).

- **Melee and ranged weapons, first by the wiki's own order.** At dataset refresh, count for every pair of weapons how often one is placed above the other in the same weapon list, over all gear tables (the count that produced the powered-staff order below). Between two found candidates that share at least three lists, the one the wiki places higher more often wins, and the pick carries `FILL_STAT` with `basis: 'wikiOrder'`. The counts are derived data in the dataset cache, not a curated table.
- **Melee and ranged weapons, otherwise by index.** Between candidates that do not share three lists, and to order groups the wiki count leaves unordered, use the index `I = (S + 64) × √(A + 64) / T`, `basis: 'index'`.
  - `A`: melee, the highest of the weapon's stab, slash and crush attack bonuses; ranged, its ranged attack bonus.
  - `S`: melee, the weapon's strength bonus; ranged, the weapon's ranged strength plus that of the best found ammunition of the right kind (0 when the weapon takes none).
  - `T`: attack speed in ticks from `equipment.json`; one less for ranged weapons.
  - A weapon is ranged when its category is `Bow`, `Crossbow`, `Thrown`, `Chinchompas` or `Salamander`; magic when its category is `Staff`, `Powered Staff` or `Bladed Staff` and its magic attack bonus is above zero and at least a quarter of its best melee bonus; otherwise melee.
- **Which weapon, and which sentence.** The candidates are ranked by how many of the others each beats (on the wiki's lists where those decide, else by the index). Of candidates that beat as many, the one that beats more of them on the wiki's lists comes first, then the higher index. The pick is the first of that ranking of which a sentence is true: the wiki places it above the candidate that stands next (`wikiOrder`); else its index is the highest of all candidates (`index`, "estimated as the strongest"); else the wiki places it above some other candidate, which is then named (`wikiOrder`). A candidate of which none of the three is true is passed by. So "the strongest" is never said of a weapon whose index is not the highest: the late test bank's Bandos godsword, which the wiki lists only as a special-attack weapon, once stood first by the index of the weapons it beats and was called the strongest although the Ghrazi rapier's index is higher.
- **Magic weapons.** Bonuses cannot rank them: a Trident of the Seas and an Ancient staff both show magic attack +15 and magic damage 0. The order is `powered-staff-order.json`, then every other weapon of category `Powered Staff` by magic attack bonus, then other magic weapons by magic damage bonus and magic attack bonus.

  | Order | Powered staff |
  | --- | --- |
  | 1 | Tumeken's shadow |
  | 2 | Eye of Ayak |
  | 3 | Sanguinesti staff, Holy sanguinesti staff |
  | 4 | Trident of the Swamp, Trident of the Swamp (e) |
  | 5 | Trident of the Seas, Trident of the Seas (e) |
  | 6 | Warped sceptre |

  The order is taken from the wiki's own weapon lists: where two of these appear in the same list, the higher-placed one is counted. Tumeken's shadow is above Eye of Ayak in 25 lists and below in 3; Eye of Ayak above Sanguinesti staff 42 to 0; Sanguinesti staff above Trident of the Swamp 32 to 0; Trident of the Swamp above Trident of the Seas 24 to 1; Trident of the Seas above Warped sceptre 15 to 0. Thammaron's sceptre and Accursed sceptre are candidates only where the wilderness condition is met and then come first.
- **Other slots.** The fill is always the best of the items the setup can use (see `FILL_STAT` in §9.1), and the bonus its sentence names is one in which it is the highest of them. Compare found items of the slot by, in order: for a melee variant, strength bonus, then the attack bonus of the picked weapon's best type, then prayer bonus, then the sum of defence bonuses; for ranged, ranged strength, ranged attack, prayer, defences; for magic, magic damage, magic attack, prayer, defences.

The index was checked on 18 common weapons. It orders them: Abyssal whip 441, Osmumten's fang 434, Zamorakian hasta 424, Dragon scimitar 372, Dharok's greataxe 312, Dragon dagger 265, Granite maul 246; and Toxic blowpipe with rune darts 533, Magic shortbow (i) with amethyst arrows 468, Rune crossbow with broad bolts 407. It cannot see weapon passives (the fang ranks below the whip) or the monster. That is why it is labelled an estimate and why the best two other candidates are listed under the slot.

### 8.6 Ammunition kinds

| Picked weapon | Takes |
| --- | --- |
| category `Bow` | ammo-slot items whose name contains "arrow" |
| category `Crossbow` | ammo-slot items whose name contains "bolt"; "Bolt rack" only for Karil's crossbow |
| name contains "ballista" | names containing "javelin" |
| name contains "atlatl" | Atlatl dart |
| anything else (thrown weapons, blowpipes, chinchompas, staves, melee) | nothing; a blessing may be worn |

Which arrow or bolt tiers a given bow or crossbow can fire is not in any dataset and is not checked; the warning `AMMO_TIER_UNVERIFIED` says so.

### 8.7 The "Recommended" view

In `recommended` mode nothing is chosen. The view shows what the wiki recommends, as written:

- every row of every slot of the variant's gear table, in wiki order, with parts, tiers and alternatives laid out as on the wiki;
- a tick on every item found in the synced bank, and the first found row highlighted (`firstOwned`);
- for items not found, the Grand Exchange price of that single item, or "untradeable" when it has none;
- every wiki note in full, and for evaluated conditions their status ("on task: no");
- the variant's example loadouts and inventories as written, with ticks and have/need counts, and without substitution.

A group is shown under its wiki name; the tick appears when any member is found, with the found member named.

For a Wilderness table (a call with a risk profile: a boss in or by the Wilderness, or a Slayer task from Krystilia; the Wilderness spec `docs/superpowers/specs/2026-10-15-gearscape-wilderness-risk-design.md`, its ruling 9) every alternative that names an item or a group also shows what it costs to lose when another player kills you, found or not, as the Wilderness spec's section 7.4 says: an item by its found copy, else by the item its name names; a group by its found member, else by the item it is shown by, as its price is answered for; with its loss line (`RISK_LOSS`, `RISK_LOSS_PRICE` or `RISK_LOSS_UNKNOWN`). A name that is no item ("Warm clothing") shows nothing, and without prices or the death table no alternative does. The price of an item that was not found keeps its meaning, and nothing is summed.

The view never sums the price of a whole set. Taking row 1 in every slot costs a median of 275M gp for the tradeable part alone across 374 tables, so a total would describe a purchase almost no account will make. The view makes no statement about whether the account can wear an item that was not found, until wear-requirement rows exist for it (§14.5).

### 8.8 When the remaining reasons are emitted

The steps of §8.3 name the primary, skip and warning codes. The others are emitted as follows.

| Code | Emitted when |
| --- | --- |
| `VARIANT_DEFAULT`, `VARIANT_PAST`, `VARIANT_USER` | Always one of the three, as `variantReason`: the first when §8.2 chose the variant, the second when §8.2 put it first because the bank is past the table for modest gear the order put first (`pastModest.js`), the third when the stored choice did. |
| `VARIANT_GENERIC` | The variant has `source: 'wikiGeneric'` (§11.3), with two exceptions. A task GearScape has no data for gets `SLAYER_UNKNOWN_TASK` in its place. And no sentence is given where the wiki's own gear table for the task is offered as a choice (the nine categories of §11.3 whose entry is marked `ownTable`, whose task opens on that table): "The wiki has no gear table for {task}." would be false directly above the button that opens that table. |
| `SLAYER_UNKNOWN_TASK` | A table of the general Slayer setup is shown for a task whose name matched nothing (§11.7), and the name the account holds the task under is at hand. |
| `WILDERNESS_TASK` | The task must be done in the Wilderness: its master is Krystilia (§11.6). |
| `TASK_ATTRIBUTE` | The activity is a Slayer task, and every monster of it is known to carry the same one of the five attributes (§11.3). Never for a boss or for one monster's strategy page: such a page is about the monsters it names. |
| `VARIANT_REQUIRES` | A condition in the variant's `requires` is `unmet` or `unknown`. |
| `WIKI_EQUAL_ALT` | The pick's tier holds other alternatives; they are listed whether found or not. |
| `ALTERNATIVE` | As the reason of the `alternative` line: the best found weapon of the kind that lost in step 4, or the best found weapon the label hint excluded. |
| `OTHER_CANDIDATES` | With every `FILL_STAT` weapon pick: the next two found weapons by the same estimate. Not with `SPECIAL_MAIN`, whose sentence names no estimate. |
| `EFFECT` | The picked item has a validated condition-table row with effect text, and that condition is `met` by what is known of the account and the monsters: that the wiki lists the item does not count here. A row has one sentence for every combat class (`effect.any`), or sentences by class (rows 1 and 2). |
| `NOTE_WIKI` | Once per wiki note on the picked item, and once per `text` condition on it. |
| `DOES_NOT_STACK` | A Salve amulet (condition-table row 3) and a Slayer helmet or Black mask (condition-table rows 1 and 2) are both picked. |
| `ON_TASK`, `ON_TASK_UNKNOWN` | The variant's tables list a Slayer helmet or Black mask and `onTask` is `true`, or is `'unknown'`. In `recommended` mode with the parameter `mode: 'recommended'`, which chooses the sentence that says nothing of items being included or left out (§9.5); in `bank` mode without it. |
| `MULTI_STYLE` | The variant is `multiStyle`. |
| `WEAR_NOT_CHECKED` | In `bank` mode, on every setup, until every picked item has a reviewed wear-requirement row. |
| `BANK_AGE` | Always in `bank` mode when a bank section exists, whatever its source; the source chooses the sentence. `BANK_UNKNOWN` when it does not. |
| `INV_NOT_FOUND` | Not by `buildSetup`: the setup panel makes it in `bank` mode, under every inventory it draws whose `notFound` is not empty (§10.6). |
| `SHOWN_IN_RECOMMENDED` | Not by `buildSetup`: the setup panel makes it in `bank` mode with a known bank, once below the setup, where it leaves out an example loadout of the variant or, beside an inventory of the variant's own, an inventory of the page (§16.5). |

## 9. Reason catalogue

Every sentence the Setup Advisor shows comes from this catalogue. The sentences of a setup taken to the Wilderness (section 9.10 of `src/shared/setup/reasons.js`: `WILDERNESS_BOSS`, the `RISK_` and `SKIP_RISK_` codes, the help texts of the Settings section "Wilderness") are not repeated here: their table is section 6 of the Wilderness spec, `docs/superpowers/specs/2026-10-15-gearscape-wilderness-risk-design.md`, which also says where each stands. The renderer fills `{params}` and escapes them; lists are joined with ", ". No other text is generated. Sentences speak of what was "found in your synced bank"; none says the user does or does not own something. A word that follows a count takes the form the count asks for: "1 slot is", "11 slots are", "1 tick", "1 level". The rows below write the form for several and name the form for one where the sentence changes more than that.

### 9.1 Primary pick reasons (one per slot)

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `WIKI_TOP` | — | WIKI | info | "The wiki's first choice for this slot." |
| `WIKI_RANK` | row, of, tier, betterNotFound[] | WIKI | info | "Wiki choice {row} of {of} for this slot. Not found in your synced bank: {betterNotFound}." Without `betterNotFound`: "Wiki choice {row} of {of} for this slot." With tier above 1, append: " It is preference {tier} within that row." |
| `LESSER_FORM` | other, row, of, betterNotFound[]? | RULE | info | "A lesser form of {other}, wiki choice {row} of {of} for this slot." With `betterNotFound`, append " Not found in your synced bank: {betterNotFound}." A form of a listed item that does less of the same (`lesser-forms.js`: a plain Masori body for Masori body (f), a ring before its imbue); it stands directly below the listed one and counts a tier less (no-blank-cells plan, second round). |
| `WIKI_ABOVE` | other, row, of, lists, shared | RULE | info | "Not on the wiki's list for this setup. Worn instead of wiki choice {row}, {other}: the wiki places it higher in {lists} of the {shared} lists that name both." A held item the list does not name, in the place of a listed one the wiki's other lists clearly place below it (2026-12-12, `better.js`; the rule is in the no-blank-cells plan). With the optional parameter `as`, for an item the lists know by another name (a max cape): "Worn instead of wiki choice {row}, {other}: it counts as the wiki's {as}, which the wiki places higher in {lists} of the {shared} lists that name both." With the optional parameters `through` and `throughRow`, where what the lists were counted for is an item of a higher row of the same list: "…: the wiki places it higher than its choice {throughRow} here, {through}, in {lists} of the {shared} lists that name both." With the optional parameter `like`, for an item counted as the upgraded form the lists name, which hits no harder (lesserForms.js: an Armadyl helmet for Masori mask (f)): "…: it hits as hard as {like}, which the wiki places higher in {lists} of the {shared} lists that name both." |
| `HELD_BETTER` | other, row, of, metric, value, than | ESTIMATE | info | "Not on the wiki's list for this setup. Worn instead of wiki choice {row}, {other}: its {metric} is higher ({value}, against {than}), and nothing else that counts here is lower." The same where fewer than five of the wiki's lists name the two and none of them places the held item lower: its strength and its attack of the style, its prayer and each of its defences are then no lower than those of the listed pick, and one of the first two is higher. `metric` is named as in the `FILL_STAT` row of the worn slots; magic damage carries a "%". |
| `FILL_STAT` (melee or ranged weapon, `basis: 'wikiOrder'`) | other, lists | ESTIMATE | info | "Not on the wiki's list for this setup. Chosen because the wiki places it above {other} in {lists} of its other weapon lists." (`lists` counts weapon lists, of which a page can have several; "1 of its other weapon lists" for one. As first written the sentence said "on {lists} other pages' weapon lists", which the count is not.) |
| `FILL_STAT` (melee or ranged weapon, `basis: 'index'`) | cls, a, s, t | ESTIMATE | info | "Not on the wiki's list for this setup. Estimated as the strongest {cls} weapon found in your synced bank that this setup can use (attack bonus {a}, strength bonus {s}, speed {t} ticks)." With a speed of 1: "speed 1 tick". "That this setup can use": the weapons a row of required items, a locked shield or a condition left in the running, as the other fills say it (3a plan, section 11). |
| `FILL_STAT` (magic weapon) | — | ESTIMATE | info | "Not on the wiki's list for this setup. Chosen by GearScape's fixed order of magic weapons." |
| `FILL_STAT` (other slot) | metric, value | ESTIMATE | info | "Not on the wiki's list for this setup. Highest {metric} among the items found in your synced bank that this setup can use ({value})." Magic damage is shown with a percent sign: "({value}%)". The items the setup can use are the found items of the slot that may fill it: not broken, not marked "I can't use this", not on the slot's own wiki list, no piece of a set, and not ruled out by a row of the condition table (task headgear off task). |
| `FILL_STAT` (other slot, `basis: 'slotOrder'`) | other, lists, shared | ESTIMATE | info | "Not on the wiki's list for this setup. Chosen because the wiki places it above {other} in {lists} of the {shared} lists that name both." {other} is the item the bonuses alone would have chosen. Not in the Wilderness. With the optional parameter `as`: "Chosen because it counts as the wiki's {as}, which the wiki places above {other} in {lists} of the {shared} lists that name both." |
| `REQUIRED` | against, strength | RULE | info | strength `required`: "Required against {against}." `strong`: "Strongly recommended against {against}." `recommended`: "Recommended against {against}." The reason of a slot that a row of the required-items table locks (§8.3 step 3), and of the weapon and the ammunition a weapon row asks for. `against` is what the row is named by (§11.5): "Required against Banshees.", "Recommended against dragonfire." |
| `SET_PIECE` | set | WIKI | info | "Part of the {set} set, which was found complete in your synced bank." |
| `AMMO_FOR_WEAPON` | weapon, row, of | WIKI | info | "Ammunition for {weapon}. Wiki choice {row} of {of}." |
| `AMMO_ABOVE` | weapon, other, row, of, value, than | ESTIMATE | info | "Ammunition for {weapon}, not on the wiki's list for this setup. Worn instead of wiki choice {row}, {other}: its ranged strength is higher ({value}, against {than})." A stack the list does not name, worn for plain ammunition it does (`ammunition.js`). |
| `KEEP_EMPTY` | why, weapon?, skill?, requirement?, have? | RULE | info | `twoHanded`: "Empty: {weapon} is two-handed." `noneFound`: "Empty: nothing for this slot was found in your synced bank." `notNeeded`: "Empty: {weapon} needs no ammunition, and no blessing was found in your synced bank." `nothingUseful`: "Empty: nothing found in your synced bank would help in this slot." `notKnown`, where a held weapon was kept out only by a `targetAttribute` row that cannot be judged (the activity names no monster, or their attributes are not known): "Empty: nothing found in your synced bank is known to help in this slot." `wikiNone`: "Empty: the wiki leaves this slot empty for this setup." `noHelp`, for a skilling setup: "Empty: nothing found in your synced bank helps {skill} in this slot." `toolCarried`, where the tool of the skill is in the inventory: "Empty: wielding the {weapon} needs {requirement} and you have {have}, so it is carried.", or without a requirement "Empty: the {weapon} cannot be wielded, so it is carried." |
| `FILL_STAT` (weapon of a table without a weapon list) | as above, and noList | ESTIMATE | info | The three weapon sentences with "The wiki lists no weapon for this setup." as their first sentence. |
| `SPECIAL_MAIN` | why | ESTIMATE | info | For a weapon that stands only on the table's special-attack list and is worn as the main weapon, where `FILL_STAT` would call an item of a wiki list "not on the wiki's list". `noneFound`: "On the wiki's special-attack list for this setup. Worn as the main weapon because none of the listed main weapons was found in your synced bank." `passedOver`, when a listed main weapon was found and passed over (broken, marked, listed for a set that is not worn, not what the setup is written for): "On the wiki's special-attack list for this setup. Worn as the main weapon because the listed main weapons found in your synced bank were passed over." It is chosen among the found weapons like any fill and counts as one for the coverage. |
| `FILL_DPS` | — | ESTIMATE | info | Reserved for stage 2b. Not emitted before it. |

### 9.2 Details (zero or more per slot)

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `WIKI_EQUIVALENT` | ownedName, wikiName | RULE | info | "Your {ownedName} counts as the wiki's {wikiName}." |
| `SAME_FORM` | ownedName, wikiName, cls, where | RULE | info | "Your {ownedName} counts as the wiki's {wikiName}: {where} it gives the same bonus {cls}." `where`: `task` "on a Slayer task", `undead` "against the undead"; `cls`: `melee` "in melee", `ranged` "with Ranged", `magic` "with Magic". A form that does in the style what the listed one does (the plain Slayer helmet for the imbued one in melee). Another `where` or `cls` is refused. |
| `WIKI_EQUAL_ALT` | others[] | WIKI | info | "The wiki lists it as equal to {others}." |
| `ALTERNATIVE` | item, kind, row, of | WIKI | info | "Alternative: {item} ({kind}), wiki choice {row} of {of}." `kind` is "two-handed", "one-handed with a shield" or "not what this setup is written for". |
| `TWO_HANDED_CHOICE` | other, rule | RULE | info | `shieldFound`: "Chosen over the two-handed {other} because a listed shield was found in your synced bank." `noShieldFound`: "Chosen over the one-handed {other} because no listed shield was found in your synced bank." |
| `EFFECT` | effectText | WIKI | info | The effect text of the condition-table row, for example "On your Slayer task this gives 16.67% accuracy and damage with melee." |
| `NOTE_WIKI` | text | WIKI | info | "Wiki note: {text}" |
| `OTHER_CANDIDATES` | items[] | ESTIMATE | info | "Next by the same estimate: {items}." (only with `FILL_STAT`) |

### 9.3 Skip reasons (attached to passed-over items, at most three shown per slot)

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `NOT_FOUND` | item | ACCOUNT | info | "{item}: not found in your synced bank." |
| `SKIP_CANT_WEAR` | item, requirement, have | ACCOUNT | info | "{item}: needs {requirement}. You have {have}." |
| `SKIP_NOT_ON_TASK` | item, task? | ACCOUNT | info | Other task: "{item}: only works on a matching Slayer task. Your task is {task}." No task: "{item}: only works on a Slayer task. You have none." Unknown: "{item}: only works on a matching Slayer task. Your task is not known." |
| `SKIP_CONDITION` | item, text | WIKI | info | "{item}: the wiki lists it with the note “{text}”, which does not apply to this setup." |
| `SKIP_SET_INCOMPLETE` | item, set, missing[] | ACCOUNT | info | "{item}: only useful with the full {set} set. Not found in your synced bank: {missing}." |
| `SKIP_SET_NOT_USED` | item, set, tab? | RULE | info | "{item}: with the {set} set the wiki's list is covered no better than with the items chosen here.", plus " The setup “{tab}” wears the full set." where `tab` is given: the label of the set tab of the table (§9.12), only where the call carries the tabs it offers. True of a tie, the common case; worded so by the set alternative plan, 5.7. |
| `SKIP_BROKEN` | item | ACCOUNT | info | "{item}: the copy in your synced bank is broken. Repair it to use it." |
| `SKIP_MARKED_UNUSABLE` | item | ACCOUNT | info | "{item}: you marked it as something you cannot use." |
| `SKIP_TWO_HANDED` | item, shield, against | RULE | info | "{item}: two-handed, and {shield} is needed against {against}." |
| `SKIP_LABEL` | item, label | WIKI | info | "{item}: the wiki wrote this setup for {label}." `label` is the weapon the label asks for, in words (§8.4): "Toxic blowpipe: the wiki wrote this setup for a crossbow." |
| `SKIP_NOT_READY` | item, lacks, fires? | ACCOUNT | info | `lacks: 'ammo'`: "{item}: it fires {fires}, and none it can use were found in your synced bank." (`fires` in words: arrows, bolts, bolt racks, javelins, atlatl darts). `lacks: 'charges'`: "{item}: it is not charged." A weapon passed over for one that is ready. |
| `SKIP_AMMO_KIND` | item, weapon | RULE | info | "{item}: {weapon} cannot use it." |
| `SKIP_RULE` | item, rule | RULE | info | "{item}: {rule}" where `rule` is the rule text of the condition-table row (§7.1) that passes the item over, for example "Crystal helm: Crystal armour only adds its bonus with the Bow of Faerdhinen or a crystal bow." Used only where the wiki wrote no note for the item (a note is quoted with `SKIP_CONDITION`) and no other skip reason says more (`SKIP_NOT_ON_TASK`, `SKIP_SET_INCOMPLETE`, `SKIP_SET_NOT_USED`). A piece of a complete set that the variant's lists cannot hold in full is passed over without a sentence. So is every item that a row passes over which is not validated (§7.1). Under a weapon that is a fill, or an empty weapon slot, the reason also stands on a held weapon that no list of the table names and that only its `targetAttribute` row kept from filling the slot (§8.5); `item` is then the name of the held weapon. |

### 9.4 Warnings on a picked item

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `VARIANT_UNCHARGED` | item, version | ACCOUNT | warn | "Your {item} is {version}. Make it ready before use." |
| `VARIANT_DEGRADED` | item, version | ACCOUNT | warn | "Your {item} is degraded ({version})." |
| `LOW_QTY` | item, qty | ACCOUNT | warn | "Only {qty} {item} found in your synced bank." |
| `WEAPON_NO_AMMO` | weapon, fires | ACCOUNT | warn | "{weapon} fires {fires}, and none it can use were found in your synced bank." (`fires` in words, as for `SKIP_NOT_READY`.) On the weapon worn where no weapon of the table is ready. |
| `AMMO_TIER_UNVERIFIED` | ammo, weapon | RULE | warn | "GearScape has not checked that {weapon} can fire {ammo}." |
| `WEAPON_CANNOT_HARM` | item, against | RULE | warn | "{item} does not harm {against}." On the weapon worn where a weapon row of the task counts and nothing of it was found (§11.5): the weapon is picked as on any table, and the row is a blocker. |

### 9.5 Setup-level notes and blockers

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `VARIANT_DEFAULT` | filled, listed | RULE | info | "Shown first because it fits your synced bank best: {filled} of {listed} slots are filled from the wiki's list." With one slot filled: "1 of {listed} slots is filled from the wiki's list." Not emitted when no slot is filled: a table of which the bank fills nothing fits it no better than another, and the setup then carries no variant reason. With the optional parameter `weapon`: "Shown first because {weapon}, a weapon the wiki lists for this setup, was found in your synced bank: {filled} of {listed} slots are filled from the wiki's list." This form is used where the table is first by the rule "a found listed weapon first" of §8.2 while another table on the same footing has the higher coverage; "fits your synced bank best" would be false there, and the strip shows the other table with more slots filled. With the optional parameter `higher`, the number of those slots that hold a `WIKI_ABOVE` or `HELD_BETTER` pick, both forms end "… are filled from the wiki's list, {higher} of them with something better."; with one slot filled, "… is filled from the wiki's list, with something better." Not emitted either where a table is first because of the task and would not be first for the bank alone (§11.6): the general Wilderness table on a task that must be done there, a table named after the place of the task. The setup then carries no variant reason; on a Wilderness task `WILDERNESS_TASK` says why the table is shown. |
| `VARIANT_PAST` | past, above, of, filled, listed, higher? | RULE | info | "Shown first because your synced bank is past the {past} setup: the wiki's lists place what it holds above {above} of its {of} picks. {filled} of {listed} slots are filled from the wiki's list here." With `higher`, the end as for `VARIANT_DEFAULT`: "… are filled from the wiki's list here, {higher} of them with something better." The table that opens in the place of a table for modest gear the bank is past (`pastModest.js`; no-blank-cells plan, second round): the bank's best replaced three or more of the picks of that table, or a third of them. Instead of `VARIANT_DEFAULT`, never beside it. |
| `VARIANT_USER` | — | ACCOUNT | info | "You chose this setup last time." |
| `VARIANT_GENERIC` | task | WIKI | info | "The wiki has no gear table for {task}. This is the wiki's general Slayer setup." `task` is the wiki category of the task. Not given where §8.8 says. |
| `VARIANT_REQUIRES` | requirement, status | RULE | warn | `unmet`: "This setup needs {requirement}, which your account does not have." `unknown`: "This setup needs {requirement}. GearScape does not know whether your account has it." |
| `LABEL_MISMATCH` | label, lacks? | WIKI | warn | "The wiki wrote this setup for {label}. None was found in your synced bank." `label` as for `SKIP_LABEL`: "The wiki wrote this setup for an atlatl. None was found in your synced bank." With `lacks: 'ammo'`, where one was found and nothing it fires: "The wiki wrote this setup for {label}. None with its ammunition was found in your synced bank." |
| `MULTI_STYLE` | — | WIKI | info | "The wiki wrote this setup for switching between styles. Switch items are listed under each slot." |
| `ON_TASK` | task, mode? | ACCOUNT | info | "You are on a {task} task, so task-only items are included." With `mode: 'recommended'`: "You are on a {task} task." The article follows the name: "an" before a vowel sound ("You are on an Abyssal Demons task."), "a" before a u or an e said like "you" and an o said like "won" ("a Unicorns task"), and none before a name that begins with "The" ("You are on The Leviathan task."). The Recommended view picks nothing, so nothing is included there: the wiki's lists show the task-only items either way, each with the answer of its condition (§8.7). Any other value of `mode` is refused; bank mode gives no `mode`. |
| `ON_TASK_UNKNOWN` | mode? | ACCOUNT | warn | "Your Slayer task is not known, so task-only items are left out." With `mode: 'recommended'`: "Your Slayer task is not known." |
| `WEAR_NOT_CHECKED` | — | RULE | info | "Level and quest requirements for wearing these items are not checked unless a line says so." |
| `BANK_AGE` | source, age | ACCOUNT | info | "Bank data: {source}, {age} old." for a source that dates its data by capture (the exporter). For a file-dated source (Quest Helper, RuneLite), where the time is when the app last saw the value change: "Bank data: {source}, last changed {age} ago." |
| `BANK_UNKNOWN` | — | ACCOUNT | block | "Your bank is not known. Open your bank once in RuneLite." |
| `MISSING_REQUIRED` | against, anyOf[], strength, unless?, all?, held?, immunity[]?, withShield[]? | RULE | block for `required`, warn otherwise | Two sentences. The first, with several names: `required`: "Needed against {against}: one of {anyOf}." `strong`: "Strongly recommended against {against}: one of {anyOf}." `recommended`: "Recommended against {against}: one of {anyOf}." With one name "{anyOf}" stands without "one of": "Needed against Rockslugs: Bag of salt." With `all` (a set, of which every piece is asked for): "all of {anyOf}". The second: several names: "None was found in your synced bank." One name: "It was not found in your synced bank." `all`: "Not all of them were found in your synced bank." `held` (something of the row is in the bank and nothing of it can be used: every copy is broken or marked "I can't use this", an entry's own requirement is not known to be met, or ammunition of the row is held and no weapon that fires it): "None that can be used was found in your synced bank.", for one name as for several. With `unless` (what frees an account from the row, where the account is not known to have it), append: " Not needed with {unless}." `held` is not given together with `all`. `anyOf` holds the names of the row's entries in table order; a weapon row names what it asks of the combat class of the table. The row with two ways names its shields in `anyOf`, the potion that protects by itself in `immunity` and the one that protects in full only with a shield in `withShield`, and the first sentence reads "Recommended against dragonfire: one of Dragonfire shield, Dragonfire ward, Ancient wyvern shield, Anti-dragon shield, or dragonfire immunity (an antifire potion only together with one of these shields)." ("… only together with this shield" after one name); its second sentence is "None was found in your synced bank." (or the `held` one). `withShield` is not given without `immunity`, nor `immunity` with `all`. |
| `REQUIRED_NOTE` | against, anyOf[], strength, conditional, all?, immunity[]?, withShield[]? | RULE | info | What a row of the required-items table asks for, where nothing of it is missing and no slot says it. `conditional: false`: `required`: "Needed against {against}: {anyOf}." `strong`: "Strongly recommended against {against}: {anyOf}." `recommended`: "Recommended against {against}: {anyOf}." `conditional: true`, for a row that is limited to monsters of which none is picked, or to a place the task is not known to be in: `required`: "If you fight {against}: {anyOf} is needed." `strong`: "… is strongly recommended." `recommended`: "… is recommended." The row with two ways adds its potions as `MISSING_REQUIRED` does: "{anyOf}, or {immunity} ({withShield} only together with one of these shields)". With several names "one of {anyOf}" in place of "{anyOf}" in all four; with `all` "all of {anyOf}", and "are" in place of "is". Shown among the notes: in Recommended mode and while the bank is unknown, where nothing is picked; in bank mode for a conditional row, and for a row that left its slot to the wiki's order when the pick is no item of the row. An inventory row carries it on its line (§10.3). |
| `DOES_NOT_STACK` | a, b | RULE | info | "{a} and {b} do not stack. Only one of the two bonuses applies." |
| `TASK_ATTRIBUTE` | attr | WIKI | info | "Every monster on this task is {attr}." |
| `WILDERNESS_TASK` | master | ACCOUNT | warn | "{master} assigned this task, so it must be done in the Wilderness." |
| `WILDERNESS_ONLY` | why | WIKI | warn | `master`: "No Slayer master but Krystilia assigns these monsters, and her tasks must be done in the Wilderness." `place`: "These monsters are found only in the Wilderness." Of a Slayer activity that is in the Wilderness whatever the task (`onlyWilderness.js`). |
| `CLASS_CANNOT_HARM` | cls, except? | WIKI | warn | `melee`: "The monsters of this task cannot be harmed with melee." `ranged`: "… with ranged attacks." `magic`: "… with magic." With `except`, before the full stop: ", except with {except}": "The monsters of this task cannot be harmed with melee, except with a halberd or a salamander." On a general table of that combat class, where `slayer-combat-classes.json` says the monsters of the task cannot be harmed with it (§11.3). |
| `SLAYER_UNKNOWN_TASK` | name | RULE | warn | "GearScape has no data for the task “{name}”. This is the wiki's general Slayer setup." |
| `CROSSCHECK_MISMATCH` | — | RULE | warn | "The wiki page changed while it was being read. Tabs, notes and inventories are missing until the next refresh." |
| `PAGE_STALE` | date | RULE | info | "Wiki page last read {date}." |
| `SHOWN_IN_RECOMMENDED` | what | RULE | info | `examples`: "The wiki's example loadouts are shown in “Recommended (wiki)”." `inventories`: "The other inventories on this wiki page are shown in “Recommended (wiki)”." `both`: "The wiki's example loadouts and the other inventories on this wiki page are shown in “Recommended (wiki)”." What "From my bank" leaves to the other position of the switch, said once below the setup (§16.5). Not while the bank is unknown: `BANK_UNKNOWN` stands above with the button to that view. |

### 9.6 Inventory reasons

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `INV_WIKI` | have, need | ACCOUNT | info | "{need} needed, {have} found in your synced bank." |
| `INV_PARTIAL` | have, need | ACCOUNT | warn | "{need} needed, only {have} found in your synced bank." |
| `INV_DOSE` | wikiItem, found | ACCOUNT | info | "The wiki lists {wikiItem}. Found in your synced bank as {found}." |
| `INV_SUB_CLASS` | wikiItem, chosen, clsText | RULE | info | "{wikiItem} was not found in your synced bank. {chosen} is the best {clsText} found there." `clsText` is here the class's noun without an article (§10.4): "Shark is the best food found there." |
| `INV_SUB_SHORT` | wikiItem, chosen, clsText, have?, need? | RULE | info | "{wikiItem} was not found in your synced bank. {chosen} is the best {clsText} left there." With `have` and `need` (both or neither): "Only {have} of {need} {wikiItem} were found in your synced bank. {chosen} is the best {clsText} left there." The next of a class where what stands before it has run out. |
| `INV_PLACEHOLDER` | clsText, chosen | WIKI | info | "The wiki says {clsText}. {chosen} was found in your synced bank." |
| `INV_PLACEHOLDER_NONE` | clsText | WIKI | warn | "The wiki says {clsText}. None was found in your synced bank." |
| `INV_SWITCH` | — | WIKI | info | "Gear switch from the wiki setup." |
| `INV_SWITCH_MISSING` | item | ACCOUNT | info | "Gear switch from the wiki setup. {item} was not found in your synced bank." |
| `INV_SWITCH_JOB` | wikiItem, chosen | RULE | info | "{wikiItem} was not found in your synced bank. {chosen} does the same job." |
| `INV_SWITCH_BETTER` | wikiItem, chosen, basis, slot?, cls?, use?, lists?, shared?, as?, like?, metric?, value?, than? | RULE | info | A gear switch the bank holds, packed as a better item of the bank (`betterSwitch.js`; no-blank-cells plan, second round). `basis: 'order'`: "The wiki packs {wikiItem}, and your {chosen} goes in its place as the {cls} {slot} switch: the wiki places it higher in {lists} of the {shared} lists that name both." (with `as` or `like` the clause of `WIKI_ABOVE`). `basis: 'bonus'`: "…: its {metric} is higher ({value}, against {than}), and nothing else that counts here is lower." `basis: 'special'`: "The wiki packs {wikiItem}, and your {chosen} goes in its place as the special-attack weapon: its special attack {use} as well, and the wiki's special-attack lists place it higher in {lists} of the {shared} that name both." `use`: `drain` "lowers the monster's defence", `damage` "hits hard", `heal` "heals", `prayer` "restores prayer", `freeze` "holds the target". The slot is in words (`legs`, `body`, `amulet`); a weapon or ammunition slot, another class, an unknown `use` and counts that are not whole are refused. |
| `INV_COVERED` | wikiItem, by, how | RULE | info | `how: 'worn'`: "This setup wears {by}, which does the job of {wikiItem}."; where `by` is `wikiItem`: "This setup wears {wikiItem}." `how: 'grid'`: "{by} is packed already and does the job of {wikiItem}." A gear switch whose job is done already. |
| `INV_SPARE` | wikiItem, chosen, why, by?, have?, need? | RULE | info | What made the slot free, then " The free slot holds more healing: {chosen}." By `why`: `worn` and `grid` as `INV_COVERED` (with `by`); `short` "The wiki packs {need} {wikiItem}, and {have} were found in your synced bank."; `none` "{wikiItem} was not found in your synced bank, and GearScape knows no stand-in for it there."; `unmatched` "The wiki lists “{wikiItem}”, which GearScape could not match to an item." |
| `INV_REQUIRED` | against | RULE | info | "Needed for {against}." The reason of a required line (§10.3) whose row is `required`, and of a reminder. A line of a row of another strength carries the row's `REQUIRED_NOTE` or, where nothing of it was found, its `MISSING_REQUIRED`. |
| `INV_AUTOFINISH` | against | ACCOUNT | info | "Your account has the auto-finish unlock for {against}." |
| `INV_RUNES` | runes[] | WIKI | info | "Runes the wiki puts in the rune pouch: {runes}." |
| `INV_MISSING` | item, price? | ACCOUNT | warn | "{item} was not found in your synced bank." With a price, append: " Grand Exchange price: about {price}." |
| `INV_NEEDS_SHIELD` | chosen | WIKI | warn | "{chosen} gives full dragonfire protection only together with an anti-dragon shield or dragonfire shield." On a cell (§10.4), and on the required line of an `antifire` potion while no shield of the row against dragonfire is found (§10.3). |
| `INV_VENOM_TO_POISON` | chosen | WIKI | warn | "One dose of {chosen} turns venom into poison, and a second dose cures that." |
| `INV_UNRESOLVED` | raw | RULE | info | "The wiki lists “{raw}”. GearScape could not match it to an item." |
| `INV_GENERIC` | — | RULE | info | "GearScape's default list. It is not from the wiki." |
| `INV_CLASS_FOUND` | chosen, clsText, have | ACCOUNT | info | "{chosen} is the best {clsText} found in your synced bank ({have})." A line of the generic checklist (§10.5). `clsText` is the noun of the class (§10.4) and `have` a count: "Shark is the best food found in your synced bank (200)." |
| `INV_CLASS_NONE` | clsText | ACCOUNT | warn | "No {clsText} was found in your synced bank." A line of the generic checklist with nothing found: "No prayer restore was found in your synced bank." |
| `INV_NOT_FOUND` | n | ACCOUNT | info | "{n} items from the wiki's inventory were not found in your synced bank." For one: "1 item from the wiki's inventory was not found in your synced bank." The folded line under an inventory of bank mode, which opens the list of those items with their prices (§10.6). `n` counts the entries of the inventory's `notFound`: items, not cells, with the runes of its pouch. |

### 9.7 Readiness reasons (boss list)

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `REQ_MET` | text | ACCOUNT | info | "Met: {text}." |
| `REQ_MISSING` | text, have? | ACCOUNT | block | "Missing: {text}." For a level, append: " You have {have}." |
| `REQ_NOT_FOUND` | text | ACCOUNT | block | "{text}: not found in your synced bank." For a requirement that only an item or an amount of coins can meet, when bank, inventory and worn items are all known and hold none of it. While one of the three is not known the requirement is `REQ_UNKNOWN`. |
| `REQ_UNKNOWN` | text | ACCOUNT | warn | "Not known: {text}." |
| `STAT_OK` | n | ACCOUNT | info | "All {n} levels the wiki's ladder recommends are met." For one level: "The 1 level the wiki's ladder recommends is met." |
| `STAT_SHORT` | skill, have, recommended | ACCOUNT | warn | "{skill} {have}; the wiki's ladder recommends {recommended}." |
| `GEAR_OK` | filled, listed, weapon, row | ACCOUNT | info | "{filled} of {listed} slots filled from the wiki's list, including the weapon ({weapon}, wiki choice {row})." ("1 of 1 slot filled" for a list of one slot.) With the optional parameter `higher`: "…, including the weapon ({weapon}, wiki choice {row}), and {higher} of them with something better." |
| `GEAR_GAP` | variant | ACCOUNT | warn | "None of the wiki's weapons for {variant} was found in your synced bank." |
| `SUPPLY_MISSING` | clsText | ACCOUNT | warn | "The wiki's inventory has {clsText}. None was found in your synced bank." |
| `EXPERIENCE` | kc, pb? | ACCOUNT | info | "Kill count {kc}." With a best time, append: " Best time {pb}." |
| `EXPERIENCE_NONE` | — | ACCOUNT | info | "No kills recorded." |
| `CA_PROGRESS` | done, total | ACCOUNT | info | "Combat Achievements here: {done} of {total}." |
| `GP_GUIDE` | gp, page | WIKI | info | "Wiki guide rate: {gp} gp per hour with the guide's own setup." |

### 9.8 Slayer, skilling and upgrade lines

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `SLAYER_TASK_CHANGED` | task, amount? | ACCOUNT | info | "New Slayer task: {amount} {task}." Where the amount is not known: "New Slayer task: {task}." An amount that is not known is never shown as 0. |
| `SLAYER_TASK_DONE` | task | ACCOUNT | info | "Slayer task finished: {task}." |
| `SLAYER_LAG` | — | RULE | info | "Without the Account Data Exporter plugin a new task can show up to five minutes late." |
| `KIT_TOOL_NEXT` | tool, level, have | WIKI | info | "Next: {tool} at level {level}. You have {have}." |
| `KIT_ITEM` | item, found | ACCOUNT | info | Found: "{item}: found in your synced bank." Not found: "{item}: not found in your synced bank." |
| `SKILL_TOOL` | kind, skill, level?, best?, unknown? | RULE | info | "The fastest {kind} found in your synced bank that your {skill} level allows (level {level})." With `best` (harpoons) "The best …". Without a level: "… found in your synced bank for {skill}." With `unknown`, what it needs that is not known of the account: "The fastest {kind} found in your synced bank. It needs {unknown}, and whether you have that is not known." |
| `SKILL_OUTFIT` | set, skill, found, total | WIKI | info | "Part of the {set}, which the wiki lists for {skill}. {found} of {total} pieces found in your synced bank." |
| `SKILL_ITEM` | skill, says | WIKI | info | "The wiki lists it for {skill}: {says}" |
| `SKILL_WEIGHT` | skill | RULE | info | "Nothing found in your synced bank helps {skill} in this slot. Worn to save run energy." |
| `SKILL_TABLE` | skill | RULE | info | "The wiki lists these items for {skill} but does not rank them. GearScape's order: tool, outfit, single items, then Graceful." |
| `SKILL_HOUSE` | — | RULE | info | "An outfit in the costume room of your player-owned house is not part of the sync." |
| `TOOL_CARRY` | skill?, level?, have? (the three together) | RULE | info | "Carried: wielding it needs {level} {skill} and you have {have}. The wiki says it also works from the inventory." Without them, for a tool that is no weapon: "Carried: it cannot be wielded, and works from the inventory." |
| `TOOL_BETTER` | tool, level, price? | WIKI | info | "Usable at your level and not found in your synced bank: {tool} (level {level})." With a price (never for an ironman): " About {price}." |
| `INV_FREE` | n, product | RULE | info | "{n} slots are left free for {product}." ("1 slot is …") |
| `UPGRADE_IMPROVES` | n, examples[] | WIKI | info | "Higher on the wiki's list than your current pick at {n} activities, for example {examples}." For one activity: "Higher on the wiki's list than your current pick at 1 activity: {examples}." |

### 9.9 Getting there

Where a boss or a Slayer task is and the ways there (plan `docs/superpowers/plans/2026-10-15-gearscape-getting-there.md`, section 5.3; the types are those of §4 "Getting there"). Every way, place, area and method name in a parameter is wiki text or text from a file on the user's disk, and is escaped by the renderer.

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `ROUTE_SUGGESTED` | before, unread? | RULE | info | `before` (how many ways the wiki lists before the suggested one) 0: "The wiki lists this way first, and your account can use it." 1: "The first way on the wiki's list that your account can use. The way listed before it is not known to be open to your account." 2 or more: "The first way on the wiki's list that your account can use. The {before} ways listed before it are not known to be open to your account." A `before` that is no whole number from 0 is refused. With the optional `unread` (true where the way's own words, drawn under it, hold a requirement GearScape does not read; review of 2026-10-15 after Q1, finding 3), "your account can use it" reads "your account can use it as far as GearScape checks it", and the sentence ends "The wiki's words below name a requirement GearScape does not check." |
| `ROUTE_NONE_OPEN` | — | ACCOUNT | warn | "No way the wiki lists is known to be open to your account." In place of `ROUTE_SUGGESTED` where no way is met. |
| `ROUTE_NONE_CHECKED` | — | RULE | info | "GearScape has not yet checked what the ways the wiki lists here need, so it suggests none." In place of `ROUTE_NONE_OPEN` where every way of the route is not checked: the gap is GearScape's own, not the account's (review of 2026-10-15, finding 1). |
| `ROUTE_LOCKED` | n | ACCOUNT | info | 1: "1 more way needs an unlock." 2 or more: "{n} more ways need unlocks." The label of the fold `routeLocked`, which holds the ways that are not met. |
| `ROUTE_NOT_CHECKED` | — | RULE | info | "GearScape does not know what this way uses, so it is not checked." A way that names no method. |
| `ROUTE_NOT_VALIDATED` | method | RULE | info | "GearScape has not checked what {method} needs against the wiki." A step whose method's row (or destination, or fairy ring code) is not validated. |
| `ROUTE_OTHER_SPELLING` | method, link | RULE | info | "The wiki links {link} here; GearScape has not checked that it is the page of {method}, so this way is not checked." A link that names a validated row only in another case of a later letter (Slayer Tower's "Kharyrll teleport"); `link` as the wiki writes it (review of 2026-10-15 after Q1, finding 4). |
| `ROUTE_UNKNOWN_DESTINATION` | method, place | RULE | info | "GearScape does not know {place} as a destination of {method}, so this way is not checked." A way that names, right after a method with destinations, a place that is none of them ("Minigame Teleport to Barbarian Assault"); `place` as the wiki writes it (finding 4). |
| `ROUTE_NO_DESTINATION` | method | RULE | info | "GearScape cannot tell which destination of {method} this way uses, so it is not checked." A way that names none of the method's destinations and no place after it. Until finding 4 of the review after Q1 it read "The wiki does not say which destination of {method} this way uses …", which was false where the wiki names one the table lacks. |
| `ROUTE_ONLY_CONNECTORS` | methods[] | RULE | info | "This way names only {methods}, which need nothing; GearScape cannot tell what the rest of the way needs, so it is not checked." A way of connectors only without a condition the app reads. |
| `ROUTE_CONDITION_NOT_READ` | — | RULE | info | "GearScape cannot read the condition this way begins with, so it is not checked." |
| `ROUTE_RUNES` | — | RULE | info | "Runes are not checked." On an open spell. |
| `ROUTE_MARKED` | text | ACCOUNT | info | "{text}: you said you have this." An unlock, or the mark of a partial quest, the account carries ("I have this"). |
| `ROUTE_WIKI` | text | WIKI | info | "{text}": a way, the section's opening words or one of its closing notes, as the wiki writes them. |
| `ROUTE_NO_SECTION` | page | WIKI | info | "The wiki page {page} has no section about getting there." For a place's page the travel pages hold without a section. |
| `ROUTE_PAGE_NOT_HELD` | page | RULE | info | "GearScape does not hold the text of the wiki page {page}." A page that is on a list GearScape reads and whose text it does not hold (a gear-table page stored without text, a travel page that did not arrive); never `ROUTE_NO_SECTION`. |
| `ROUTE_NO_PAGE` | place | RULE | info | "GearScape reads no wiki page about getting to {place}." A place without a page, or whose page no list of GearScape names. |
| `ROUTE_NOT_READ` | page | RULE | info | "GearScape cannot read the ways on the wiki page {page}." In place of `ROUTE_NONE_OPEN` where a section about getting there holds no way GearScape reads (the Wilderness page's is a table); the source line stands under it (finding 9). |
| `ROUTE_HINT` | methods[], place | ACCOUNT | info | "Suggested way to {place}: {methods}." `methods` are the first open method of each step of the suggested way that is no connector (a fairy ring with its code), joined by the catalogue with ", then " (the one list of the catalogue not joined with ", "). The Dashboard's task strip. |
| `PLACE_ASSIGNED` | area, master? | ACCOUNT | info | "{master} assigned this task to {area}. Kills elsewhere do not count." Without a master: "This task was assigned to {area}. Kills elsewhere do not count." `area` is the account's task location, tidied as a task name. |
| `PLACE_ELSEWHERE` | n, area | ACCOUNT | info | 1: "1 more place the wiki lists for this task. Only kills in {area} count." 2 or more: "{n} more places the wiki lists for this task. Only kills in {area} count." The label of the fold `placesElsewhere`. |
| `PLACE_LOCKED` | n | ACCOUNT | info | 1: "1 more place needs an unlock." 2 or more: "{n} more places need unlocks." The label of the fold `placesLocked`. |
| `PLACE_NOTE` | text | WIKI | info | "{text}": an access-like line of a place's notes that GearScape does not read, as the wiki writes it. |
| `PLACE_TASK_WIDE` | monster | WIKI | info | "The wiki lists these places for the whole task, not for {monster} alone." |
| `PLACE_FROM_OTHER_MONSTERS` | monster | WIKI | info | "The wiki names no place for {monster}. These are the places of the task's other monsters." In place of `PLACE_TASK_WIDE` for a task without a location table, whose places come from its monsters' pages, where the picked monster's own page names none (finding 8). |
| `PLACE_OUTSIDE_WILDERNESS` | n | ACCOUNT | info | 1: "1 more place the wiki lists for this task does not name the Wilderness. Only kills in the Wilderness count for this task." 2 or more: "{n} more places the wiki lists for this task do not name the Wilderness. Only kills in the Wilderness count for this task." The label of the fold `placesElsewhere` on a task from Krystilia (finding 5). |
| `PLACE_NONE` | subject | WIKI | info | "The wiki pages GearScape reads name no place for {subject}." Only where every dataset the places are read from is at hand. |

Reused as they stand: `REQ_MET`, `REQ_MISSING`, `REQ_NOT_FOUND` and `REQ_UNKNOWN` (through `reqReason`, for what a method, a condition or a place's access misses), `KIT_ITEM` with `found: true` for an item of an open method, `VARIANT_UNCHARGED` (`version` "uncharged") for an item of which only copies that cannot teleport yet were found, and (review of 2026-10-15) `WILDERNESS_TASK` at the head of the card of a task from Krystilia, whose places that do not name the Wilderness stand behind the fold `placesElsewhere` labelled `PLACE_OUTSIDE_WILDERNESS`.

### 9.11 Progress

The goals of Next steps and the requirements of quests, diary tiers, Combat Achievement tiers and milestones (plan `docs/superpowers/plans/2026-10-15-gearscape-stage-3b1-progress.md`, section 5.8; the types are those of its 5.6 and 5.7). Section 9.10 of the catalogue is the Wilderness spec's section 6. The codes below are those of the plan's task 7, the goals and their requirements (`GOAL_MET` to `QUEST_LENGTH` in the first table), and of its task 8, the panels of "What do I need" and the three views of Quests & Diaries (the second table). Every quest, diary, reward, task and milestone name in a parameter is wiki text and is escaped by the renderer. `{items}` of `GOAL_MISSING`, `GOAL_UNKNOWN`, `GOAL_SOFT` and `GOAL_SKILL` holds at most three names (the words of a requirement, `describeReq()`, or the title of a goal), and `more` the count of the rest; a `more` that is no whole number above 0 is refused. Counts, levels and experience are written in full, a rate through `formatGp`.

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `GOAL_MET` | — | ACCOUNT | info | "Every requirement is met." |
| `GOAL_MISSING` | items[], more? | ACCOUNT | block | "Missing: {items}." With `more`: "Missing: {items}, and {more} more." The unmet hard requirements of a goal, in their order. |
| `GOAL_UNKNOWN` | items[], more? | ACCOUNT | info | "Not known from your sync: {items}." With `more`: "…: {items}, and {more} more." Where no hard requirement is unmet and some are not known. |
| `GOAL_LEADS_TO` | n, items[] | RULE | info | 1: "Needed for 1 other step: {items}." 2 or more: "Needed for {n} other steps, among them {items}." The goals not done whose requirement names this one; `items` at most three titles. |
| `GOAL_REWARDS` | items[] | WIKI | info | "The wiki lists as rewards: {items}." A quest's experience by the Optimal quest guide and its notable unlocks, the rewards of a diary tier that name a milestone, a milestone's name. |
| `GOAL_ORDER` | — | ESTIMATE | info | "Ordered by GearScape's estimate of how much each step leads to, how close your account is to it and how long it takes; the first ten hold at most three steps of one kind. A step whose requirements are not all met, or that the sync cannot say whether you have done, never stands under Do now." |
| `GOAL_STATE_UNKNOWN` | kind | ACCOUNT | info | quest: "Whether you have done this quest is not known: the sync gives no state for it. Set its state if you know it." diary: "Whether this tier is done is not known: the sync gives no diary tiers for this account. Mark it if it is done." unlock: "Whether your account has this is not known: the sync does not say. Mark it if you have it." No sentence for another kind. |
| `GOAL_WHY` | form, terms[]?, n?, gp?, length?, need?, seat? | ESTIMATE | info | form `terms`: "Stands here because {parts}." with the parts of `terms`, in this order, joined by commas and "and": `met` "every requirement is met", `close` "most of what it needs is met", `far` "much of what it needs is not met yet or not known" (exactly one of these three: how near the account is, by its readiness of 1, at least 0.6, or below), `leads` "it is needed for {n} other steps" (1: "for 1 other step"), `rate` "the wiki's guide gives about {gp} gp an hour", `learn` "it is on the lowest tier of the Bossing Ladder with a boss you are ready for", `weight` "GearScape counts it among the most useful milestones", `quick` with `length` "it is a {length} quest", without "it takes little time", `points` "{need} points take you to the next tier" (never with `quick`). Terms out of this order, twice, or without one of the three are refused. form `capped`: "It would stand higher, but the first ten hold at most three steps of one kind." form `seat`, `seat` diary: "Kept among the first ten so that a diary tier is shown."; ca: "Kept among the first ten so that the next Combat Achievement tier is shown." |
| `GOAL_SOFT` | items[], more? | RULE | info | "GearScape counts these as advice, not as requirements: {items}." With `more`: "…: {items}, and {more} more." The soft requirements not met or not known: the ladder's recommended levels of a boss, a quest's or a tier's lines of "ability to …". |
| `GOAL_SLAYER` | name, amount? | ACCOUNT | info | "You are on {a/an} {name} task, {amount} left. It stands first while it lasts." Without the amount: "You are on {a/an} {name} task. It stands first while it lasts." (The article as `ON_TASK` writes it.) |
| `GOAL_SKILL` | skill, level, items[], more?, confirm[]? | ACCOUNT | info | "With {skill} {level}, nothing would be missing any more for {items}." With `more`: "…for {items}, and {more} more." With `confirm`: "…, apart from what only you can confirm: {confirm}." A derived skill goal: the goals the level completes, and the requirements of them only the user can answer. |
| `GOAL_XP` | xp, skill, level | ACCOUNT | info | "{xp} {skill} experience to go to level {level}." Only where the skill's experience is known. |
| `GOAL_CA_POINTS` | points, need, tier | ACCOUNT | info | "You have {points} Combat Achievement points, {need} short of the {tier} tier." Only with the `ca` section. |
| `GOAL_NONE` | — | ACCOUNT | info | "There is nothing to suggest right now: every step GearScape follows is done, or its requirements are not known." |
| `REQ_MARKED` | text | ACCOUNT | info | "{text}: you marked this as done." In place of `REQ_MET` for a requirement met by a mark of progress (`progress:…`); the marks of Getting there keep `REQ_MET` and its own `ROUTE_MARKED`. |
| `REQ_BOOSTABLE` | skill, boostable | WIKI | info | true: "The wiki says {skill} may be boosted for this." false: "The wiki says {skill} cannot be boosted for this." Beside a level the wiki marks. |
| `REQ_TO_START` | — | WIKI | info | "The wiki says this is needed to start the quest." |
| `DIARY_LEVELS_NOTE` | — | WIKI | info | "No task of this tier names this level: the wiki lists it for one of the tier's quests or other requirements." Beside a level of a diary tier's skill table above every level its task table names. |
| `QUEST_LENGTH` | difficulty, length | WIKI | info | "Difficulty {difficulty}, length {length}, as the wiki gives them." |

The panels and the views (task 8). A count of 1 has its own form wherever a count can be 1; counts, points and experience are written in full, a completion figure with one decimal.

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `QUEST_STATES_UNKNOWN` | — | ACCOUNT | warn | "The sync gives no quest states for this account. They come from the Account Data Exporter plugin in RuneLite; until then you can set a quest's state by hand in Quests & Diaries." |
| `QUEST_STATE_MANUAL` | — | ACCOUNT | info | "You set this state by hand: the sync gives none for this quest." |
| `QUEST_FINISHED` | n, total, exact | ACCOUNT | info | exact true: "You have finished {n} of {total} quests." false: "You have finished at least {n} of {total} quests: the sync gives no state for the others." |
| `QUEST_POINTS_HELD` | points, exact | ACCOUNT | info | exact true: "You have {points} quest points." false: "You have at least {points} quest points: the sync gives no state for some quests." (1: "quest point") |
| `QUEST_PARTS` | n | ACCOUNT | info | "Its state is that of its {n} parts, which the sync names one by one." |
| `QUEST_ITEM` | text, status, have?, need? | ACCOUNT | info | found: "{text}: {have} found in your synced bank." partial: "{text}: {have} of {need} found in your synced bank." notFound: "{text}: not found in your synced bank." unknown: "{text}: whether it is in your synced bank is not known." `text` is the item's name; `have` stands only where something was found (at least 1), `need` only with partial, above `have`. |
| `QUEST_ITEM_TEXT` | text | WIKI | info | "{text}" A line of the wiki's list of items that links no item. |
| `QUEST_ENEMY` | text | WIKI | info | "{text}" |
| `QUEST_START` | text | WIKI | info | "Start: {text}." (the wiki's own stop dropped from `text`) |
| `QUEST_GUIDE` | at, total | WIKI | info | "Number {at} of {total} in the wiki's Optimal quest guide." (`total` the guide's rows) |
| `QUEST_NOT_IN_GUIDE` | — | WIKI | info | "The wiki's Optimal quest guide does not list this quest." Never for a quest with parts, which the guide lists by its parts. |
| `QUEST_IRONMAN` | text | WIKI | info | "For ironmen the wiki notes: {text}" Shown for the ironman modes only. |
| `DIARY_UNKNOWN` | — | ACCOUNT | warn | "Which diary tiers are done is not known: they come from the Account Data Exporter plugin in RuneLite. Until then you can mark a tier you have done." |
| `DIARY_TIERS_ONLY` | — | RULE | info | "The Account Data Exporter sends which tiers are done, not which tasks, so GearScape shows what each tier needs and not the tasks you have done." |
| `DIARY_CLOSEST` | — | ESTIMATE | info | "Closest for your account by GearScape's estimate, as in Next steps: the tiers not done that are most nearly met and take least time. A requirement only you can confirm does not keep a tier out; it is shown as not known." |
| `DIARY_GAP` | quests, levels, skills, other, unknown, xp? | ACCOUNT | info | "Still missing: {parts}." with, joined by commas, each part above 0: "{quests} quests" (1: "1 quest"), "{other} other requirements" (1: "1 other requirement"), "{levels} levels across {skills} skills" (1 level: "1 level", 1 skill: "in 1 skill"), with `xp` ", {xp} experience in all"; then, where `unknown` is above 0, " {unknown} requirements are not known." (1: "1 requirement is"). With nothing missing: "Nothing known is missing." and the unknown part, or "Nothing is missing." `levels` is the levels short summed over the skills short, `skills` how many skills that is; `other` the unmet requirements that are neither a quest nor a level (a combat level, quest points, a kill, an item); `xp` only where every short skill's experience is known. Counts that disagree (levels without skills, more skills than levels, `xp` without levels) are refused. |
| `DIARY_PREVIOUS` | tiers[] | ACCOUNT | info | "Earlier tiers of this area not done yet: {tiers}." Only tiers the sync says are not done. |
| `DIARY_REWARD` | text | WIKI | info | "{text}" |
| `DIARY_REWARD_MILESTONE` | milestone | RULE | info | "This unlocks {milestone}, one of the milestones Next steps follows." Where a link of the reward names a milestone whose own requirement names this tier. |
| `DIARY_REWARD_TRAVEL` | item | RULE | info | "{item} is one of the ways to travel that Getting there can suggest." Where a link of the reward is an item method of `transports.json`. |
| `CA_UNKNOWN` | — | ACCOUNT | warn | "Combat Achievements are not known: they come from the Account Data Exporter plugin in RuneLite. Until then you can mark the highest tier you have reached." |
| `CA_TASK` | name, tier, task? | WIKI | info | "{name} ({tier}): {task}" Without the task's words: "{name} ({tier})". |
| `CA_TASK_DONE` | done? | ACCOUNT | info | true: "Done." false: "Not done yet." Without `done`: "Whether you have done it is not known." |
| `CA_TASKS_OFF` | — | RULE | warn | "The Account Data Exporter sends which Combat Achievement tasks are done only while its option “Combat achievement task list” is on. Turn it on in the plugin's settings in RuneLite, and GearScape shows which tasks are left." |
| `CA_POINTS` | points | ACCOUNT | info | "You have {points} Combat Achievement points." (1: "point") |
| `CA_NEXT` | need, tier | ACCOUNT | info | "{need} more for the {tier} tier." |
| `CA_ALL` | — | ACCOUNT | info | "Every tier is reached." |
| `CA_THRESHOLD_UNKNOWN` | tier | RULE | info | "GearScape could not read from the wiki how many points the {tier} tier needs." |
| `CA_POINTS_RULE` | easy, medium, hard, elite, master, grandmaster | WIKI | info | "The wiki gives each task points by its tier: Easy {easy}, Medium {medium}, Hard {hard}, Elite {elite}, Master {master}, Grandmaster {grandmaster}." |
| `CA_GROUP_LEFT` | n, points | ACCOUNT | info | "{n} tasks left here, worth {points} points." (1 task: "1 task left here", 1 point: "1 point"; `n` at least 1) |
| `CA_GROUP_UNKNOWN` | n | ACCOUNT | info | "{n} tasks here; which of them are done is not known." 1: "1 task here; whether it is done is not known." |
| `CA_COMPLETION` | pct | WIKI | info | "The wiki says {pct}% of the players it counts have done this task." |
| `CA_ORDER` | order | RULE | info | completion: "Most commonly completed first, by the wiki's figures." tier: "Easiest tier first, then in the wiki's order: GearScape has no figure of how often players complete these tasks." |
| `CA_NO_SETUP` | monster | RULE | info | "GearScape has no setup for {monster}." |
| `MILESTONE_HAVE` | how | ACCOUNT | info | found: "Found in your synced bank." quest: "Your account has done what gives it." slayer: "The Slayer reward shop shows it bought." marked: "You marked this as done." `quest` also for a milestone without an item of its own, had once its requirements are met. |

Reused as they stand: `REQ_MET`, `REQ_MISSING`, `REQ_NOT_FOUND` and `REQ_UNKNOWN` for every requirement line (through `reqReason`), and `EXPERIENCE`, `EXPERIENCE_NONE` and `GP_GUIDE` on the goals of bosses as on the boss list. A milestone whose `have` is not known says so with `GOAL_STATE_UNKNOWN` of the kind `unlock`, on its row and in its panel.

The review of the built work (plan section 10.2) changed these, for every code of the catalogue:
- **A value that ends a sentence of its own** (wiki text such as "… without a break.", a name such as "Another Slice of H.A.M.") takes the place of the full stop the sentence puts right behind its placeholder, so that no sentence ends in "..". The "..." of a name ("Between a Rock...") stays and ends the sentence.
- **A sum of levels** `{ t: 'skillSum', skills, level }` (the Warriors' Guild's "combined Attack and Strength level of at least 130") is a requirement the sync answers from its levels: `describeReq` names it "Attack and Strength 130 combined", and `REQ_MISSING`'s `have` is the sum.
- **Every quest** `{ t: 'allQuests' }` (the Quest point cape, Elite Falador's "Completion of all quests", a diary's row "All quests" without the globals) is every point of the catalogue's table of quest points, answered as quest points of that total; **a level in any skill** `{ t: 'anySkill', level }` is met by one skill at it and unmet only where every level is known. `describeReq`: "all quests (excluding miniquests)", "level 99 in any skill".
- **A kill count names its boss** outside that boss's own row: `describeReq(req, { bossName, self })` gives "1 Kalphite Queen kill" ("50 Vorkath kills") in a diary tier, a milestone or a quest, and "1 kill" on the boss's own row (its goal of Next steps, the boss list) and wherever no name is known. `reqReason` passes the context's `bossName` and `self`; the goals of a boss carry their own key as `self`. The items of `GOAL_MISSING`, `GOAL_UNKNOWN`, `GOAL_SOFT` and `GOAL_SKILL` are the words of each leaf's own sentence.
- **A choice that is not met is one requirement** (`any` of two alternatives or more): the line of a goal names it once, by `describeChoice()` ("Rope or Hard Desert Diary"; for three or more "one of Dramen staff, Lunar staff or Elite Lumbridge & Draynor Diary"), with the choice's own status, so an unmet alternative beside an unknown one is no "Missing". Its alternatives stand under a heading on the page and in the lists, the two new codes below, and none of them counts as a step the goal leads from. A choice that is met shows the alternative that meets it, as before.

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `REQ_CHOICE_MISSING` | — | ACCOUNT | block | "One of the requirements below is enough, and none of them is met." The heading of the alternatives of a choice none of whose alternatives is met. |
| `REQ_CHOICE_UNKNOWN` | — | ACCOUNT | warn | "One of the requirements below is enough; whether one of them is met is not known." The heading of a choice that is not known. |

- **`GOAL_WHY` says what keeps a met step out of Do now**: two terms of how near the account is, in the place of `met`, for a step in Almost there whose every requirement is met: `advice` "every requirement is met, but the wiki's advice for it is not met or not confirmed yet" (its advice not met or not known), else `caution` "every requirement is met, but the boss list shows it under Caution". Order: met, close, far, advice, caution, leads, …; still exactly one of the five. Such a step's row in Next steps carries "I have this" of its first line of advice only the user can confirm (`GoalRow.advice`), where it has no control of its own; the Dashboard draws no mark.
- **`GOAL_WHY`'s term `learn`** reads "it is on the next tier of the Bossing Ladder with a boss you are ready for and have not killed": the bonus goes to a ready boss whose kill count is known to be 0, on the lowest tier at or above the one just over the highest tier the account has kills in; a boss whose kill count is not known earns none.
- **`DIARY_REWARD`** holds a reward without its footnotes and without a clause of a price the app does not work out (the wiki's `{{NoCoins|…}}`, `{{GEP|…}}` and their kin); a bullet that ends in a colon holds the bullets below it, joined by semicolons ("Explorer's ring 1: Can restore 50% of run energy twice a day; Allows 30 casts …"), and `GOAL_REWARDS` names it by its head ("Explorer's ring 1"). `DIARY_REWARD_MILESTONE` stands only where the milestone needs the tier, not where the tier is one alternative of a choice (the Elite Lumbridge & Draynor Diary at the fairy rings).
- **`QUEST_FINISHED`** counts quests and no miniquest (the quest list's section "Miniquests"), a quest with parts once; the Quests tab lists a quest with parts, which the Optimal quest guide lists by its parts, at the place of its first part, before it.

### 9.12 Sets and switches

The sentences of the set alternative (plan `docs/superpowers/plans/2026-10-16-gearscape-set-alternative.md`, section 5.7), word for word. Its task 2 adds the two of switches from the bank (§10.3); its tasks 6 to 8 add those of set setups and of "Void with switches". `{slotWord}` is the slot in words: weapon "weapon", shield "shield", head "helm", body "body", legs "legs", cape "cape", neck "amulet", hands "gloves", feet "boots", ring "ring", ammo "ammunition". `{cls}` is "melee", "ranged" or "magic"; "{cls} " is left out for an item of no class. An ammunition kind is said as arrow "arrows", bolt "bolts", boltRack "bolt racks", javelin "javelins", atlatlDart "atlatl darts". No sentence says that a stand-in is better or worse than the wiki's item.

| Code | Params | Provenance | Severity | Sentence |
| --- | --- | --- | --- | --- |
| `INV_SWITCH_ROLE` | wikiItem, chosen, kind, slot?, cls?, variant? | RULE | info | By `kind`, each beginning "{wikiItem} was not found in your synced bank. {chosen} stands in as the …": `cell` "… {cls} {slotWord} switch: the wiki lists it beside {wikiItem} for the {variant} setup of this page."; `listed` "… {cls} {slotWord} switch: the {variant} setup of this page wears it from your synced bank, and the wiki lists it there."; `row` "… {cls} {slotWord} switch: the wiki lists it for the {variant} setup of this page."; `fill` "… {cls} {slotWord} switch: the {variant} setup of this page wears it from your synced bank, though the wiki does not list it there."; `special` "… special-attack weapon: the wiki lists it for the {variant} setup of this page."; `carried` "… special-attack weapon: this setup carries it, and the wiki lists it for the {variant} setup of this page." `cell`, `listed`, `row` and `fill` need `slot` and `variant`, `special` and `carried` need `variant`; another kind, slot or class is refused. |
| `INV_SWITCH_AMMO` | chosen, wikiItem, fires?, wikiFires? | RULE | warn | With both: "{chosen} fires {fires}, where {wikiItem} fires {wikiFires}: bring {fires} for this switch." With `fires` alone: "{chosen} fires {fires}, which {wikiItem} does not: bring {fires} for this switch." With `wikiFires` alone: "{chosen} takes no ammunition in the ammunition slot, where {wikiItem} fires {wikiFires}." At least one of the two, and not the same kind twice. The warning of a weapon stand-in that fires other ammunition from the ammunition slot than the wiki's item, some where it fires none, or none where it fires some. |
| `SET_COMPANION` | set, need, item? | WIKI | info | By `need`: `weapon` "Worn for the {set} set, whose bonus the wiki gives only with this weapon."; `noted` "Worn with the {set} set, as the wiki's note on {item} for this setup asks." (`item` required). A detail of the companion of a set forced on, and of the enhancer a note of the table asks for (§8.3 step 2); the slot keeps its wiki reason. Another need is refused. |
| `SET_PIECE_FOR` | ownedName, wikiName, set | RULE | info | "Your {ownedName} counts for the {set} set in the place of the wiki's {wikiName}." A detail of a piece of a group of two worn at the place of the other, which the list names alone (§8.3 step 2); it stands in the place of `WIKI_EQUIVALENT`. |
| `SET_TAB` | set, base | RULE | info | "This setup wears the full {set} set found in your synced bank, which the wiki lists for the {base} setup." The first note of a set tab (§22). |
| `SET_CHARGE_FIRST` | set, items[] | ACCOUNT | warn | "The {set} set gives its bonus only once these are made ready for use: {items}." |
| `SET_NO_COMPARE` | set | RULE | info | "GearScape does not calculate damage, so it cannot compare the bonus of the {set} set with the items the set replaces, and does not say which is better." On every set tab, above the panel. |
| `SET_EFFECT` | set, effect | WIKI | info | "The wiki on the {set} set: {effect}" with the set's page as its source: the effect line of the sets table for the style the tab wears (the Void set by the class of the helm worn), or its line for the set with its enhancer where the tab wears the enhancer and the table has one. |
| `SET_TASK_HELM` | set, helmet, task | RULE | warn | "On your {task} task the {set} set takes the head slot, so this setup leaves out the bonus of the {helmet} found in your synced bank." On a set tab, on a task, where the table's default walk wears task headgear and the tab does not. |
| `SET_OFFERED` | sets[], tabs[] | ACCOUNT | info | One tab: "The full {sets} set, which the wiki lists for this setup, was found in your synced bank. The setup {tabs} under More setups wears it." Several: "The full {sets} sets, which the wiki lists for this setup, were found in your synced bank. The setups {tabs} under More setups wear them." The lists are joined with commas and "and", each tab label in “ ”; one set for each tab. On a table's setup in "From my bank", naming its set tabs, only where the call carries the tabs it offers. |
| `VOID_NOT_LISTED` | activity | WIKI | info | "The full Void Knight set was found in your synced bank, but none of the wiki's setups for {activity} lists it, so GearScape offers no Void setup here." Where the call carries the tabs it offers, on every setup of "From my bank" without a risk profile, where `voidListedNowhere()` holds (§22). |
| `SWITCHES_TAB` | helm, styles[], grid | RULE | info | "This setup wears the Void Knight top, robe and gloves found in your synced bank with the {helm}, and carries the switches for {styles} of the wiki's inventory “{grid}” on this page." The first note of "Void with switches" (§22); `{styles}` are the classes it carries, joined with commas and "and". |
| `SWITCHES_OFFERED` | tab, styles[], grid | ACCOUNT | info | "The full Void Knight set with the helms for {styles} was found in your synced bank. The setup “{tab}” under More setups wears it and carries the switches of the wiki's inventory “{grid}”." On the table "Void with switches" is built on, and on every table a switch of a class it carries could be built on, only where the call carries the tabs it offers; `{styles}` are the class worn, then those carried. |
| `INV_SWITCH_STYLE` | item, part, style, variant, weapon? | RULE | info | By `part`: `weapon` "{item}: the switch for {style}, the weapon the {variant} setup of this page wears from your synced bank. The wiki's inventory has no {style} weapon."; `ammo` "{item}: the switch for {style}, the ammunition {weapon} fires in the {variant} setup of this page."; `shield` "{item}: the switch for {style}, the shield the {variant} setup of this page wears with {weapon}." The reason of a switch GearScape adds to the wiki's grid (§10.3, §16.5); `ammo` and `shield` need `weapon`, `weapon` takes none; another part or class is refused. |
| `INV_SWITCH_SWAP` | worn, chosen, slot, style, variant, instead?, lists?, shared?, as?, like?, metric?, value?, than? | RULE | info | "This setup wears {worn}, so the slot carries your {style} {slot} instead: {chosen}, which the {variant} setup of this page wears from your synced bank." With `instead`, where that setup keeps its own item for more than one style at once and the bank holds a better one for this style alone (`betterSwitch.js`): "This setup wears {worn}, so the slot carries your {style} {slot} instead: {chosen}. The {variant} setup of this page wears {instead} from your synced bank; for {style} alone {chosen} goes before it: " and the counts as for `INV_SWITCH_BETTER`. |
| `INV_SWITCH_NO_AMMO` | chosen, fires | RULE | warn | "{chosen} fires {fires}, and none it can use were found in your synced bank." (`fires` in words, as for `SKIP_NOT_READY`.) |
| `INV_SWITCH_FIRES` | weapon, chosen | RULE | info | "{weapon} stands in here and fires {chosen}, which was found in your synced bank." |
| `SWITCHES_OVERFLOW` | n, m, k? | RULE | warn | With `m` ≥ 1: "The {n} switch(es) GearScape adds take(s) the first slot(s) of the inventory, so {m} item(s) of the wiki's inventory do(es) not fit in its 28 slots. They are (It is) listed below the grid.", plus " {k} switch(es) do(es) not fit either and are (is) listed there too." where `k` is given. With `m` = 0 (`k` given): "The {n} switch(es) GearScape adds do(es) not fit in the 28 slots of the wiki's inventory and are (is) listed below the grid." where `k` = `n`, "{k} of the {n} switches GearScape adds do(es) not fit … and are (is) listed below the grid." where `k` < `n`. Each count takes its word ("1 switch", "2 switches"). Above the panel of "Void with switches" where its grid pushes cells or switches below the 28. |
| `SWITCH_MISSING` | style, variant | ACCOUNT | info | "No weapon for {style} was found in your synced bank among the wiki's {variant} setup of this page and the inventory it carries, so this setup carries none for {style}." On "Void with switches", one per carried class of which it carries no weapon, naming the table whose bank setup would have given it. |

## 10. Inventory

### 10.1 Source

The inventory of a setup is, in this order: the variant's wiki inventory (`{{Inventory}}` or the inventory of a `{{Loadout}}`), chosen by the pairing rules of §5.7; if the variant has several, the first, with the others selectable; if it has none, the generic checklist of §10.5.

The wiki layout is kept. The app annotates each cell and never rearranges or re-plans the 28 slots. "Recommended (wiki)" shows every annotated cell in place; "From my bank" draws only the cells of which something was found (§10.6).

### 10.2 Annotating a cell

Cells naming the same item are counted together: `need` is the number of cells with that item, or the `\amount` for a stack. `have` is the quantity in the owned pool.

| Status | When | Reason |
| --- | --- | --- |
| `owned` | The exact item (same dose) is found with `have ≥ need`. | `INV_WIKI` |
| `otherDose` | The exact dose is short, but all doses of the same page together reach `need` potions. A dose-less wiki name is satisfied by any dose. | `INV_DOSE` |
| `partial` | Something of the page family is found, but less than `need`. | `INV_PARTIAL` |
| `partial` | The wiki lists a Divine rune pouch and only a Rune pouch is found: it holds three runes where the wiki packs four. `have` is the number of plain pouches. | `INV_DOSE` |
| `substitute` | Nothing of the page family is found, the item belongs to a class of §10.4, and another member of that class is found. `chosen` is the first found member in the class's order. `bank` mode only. | `INV_SUB_CLASS` |
| `substitute` | A gear switch of which nothing is found takes the stand-in of §10.3. `chosen` is the held copy that stands in, `standIn` says why. `bank` mode only. | `INV_SWITCH_ROLE` |
| `placeholder` | The cell is a class placeholder (`{{Cheap food}}`, `{{Cheap prayer}}`, `{{MinPrice}}`). `chosen` is the first found member in the class's order, if any. | `INV_PLACEHOLDER` or `INV_PLACEHOLDER_NONE` |
| `missing` | None of the above. | `INV_MISSING` |
| `unresolved` | The cell could not be matched to an item. | `INV_UNRESOLVED` |

In `recommended` mode the `substitute` status is not used; such cells are `missing`.

### 10.3 Special cells

- **Gear switches.** A cell whose item is equipment (it has an `equipment.json` row) is a switch or a special-attack weapon. Found (the item or another version of it): `INV_SWITCH`, or `INV_PARTIAL` for a stack held in part. A switch is never replaced by a consumable.
  - **Switches from the bank** (the set alternative plan, D1 to D9 and its 5.1; the user's report of 2026-10-15 at the Abyssal Sire). In bank mode, a switch of which nothing is found takes a stand-in from the bank, by the role the activity's own tables give the cell (`switches.js`):
    - **The role.** Where a weapon list (`weapon`, `twoHanded`) or the list of the item's slot of a table of the activity names the item, the cell is a gear switch of that slot; else, where a `special` list names it, a special-attack weapon; else it has no role and takes no stand-in (a Dramen staff, a Bracelet of slaughter, a teleport). The class of a role is the wiki item's own (`weaponFacts().cls` of a weapon, `gearClass()` of any other piece); the class of a table decides nothing.
    - **A gear switch** takes, in this order: a found alternative the wiki writes in a cell that names the item (`cell`); the pick of the slot in the bank walk of a table that names it, listed (`listed`) before a fill (`fill`, of the wiki item's weapon category for a weapon); a found alternative of another row of the same lists (`row`). No other table is asked.
    - **A special-attack weapon** takes a special-attack weapon of the special lists of the tables that name it, the naming row first, of the wiki item's class: `carried` where the setup on screen carries it, else `special`. A wiki name with a poison mark ("Dragon dagger(p++)") takes none.
    - **What may stand in.** A held copy, neither broken nor marked, of the role's class and slot, and not taken: not worn by the setup on screen (a stack it wears, its ammunition or a thrown weapon held more than once, with every held copy), for a gear switch not carried by it, named by no cell of the grid, and no stand-in of an earlier cell, each while every held copy is in use. An ammunition stand-in is of the wiki item's kind, never a blessing, and fired by a weapon the setup wears or a weapon cell of the grid holds; the weapon cells (and special-attack cells) are judged first. Under a risk profile whose switch is on a stand-in also costs the limit or less to lose (the plan's D7).
    - **What it says.** `INV_SWITCH_ROLE` (§9.12) names the wiki's item and why the stand-in stands in; a weapon stand-in that fires other ammunition than the wiki's item carries `INV_SWITCH_AMMO`.
    - Otherwise `INV_SWITCH_MISSING`. (As first written, a switch named by the variant's own `special` list took the first found special-attack weapon of that list, of whatever class, and kept `INV_SWITCH`; an inventory of no variant took none. The role `special` replaces that rule: a claw no longer stands in for a poisoned dagger, nor a carried crossbow for a godsword.)
- **Rune pouch.** A cell naming Rune pouch is satisfied by a Divine rune pouch. A cell naming Divine rune pouch with only a Rune pouch found is `partial`. The runes of the `{{Rune pouch}}` template are listed with have/need (`INV_RUNES`); a stack amount is the need, and a rune without an amount needs 1.
- **Noted items.** A `;n` cell is shown with a "noted" mark. Noted and unnoted quantities count the same.
- **Required items.** What a task asks the player to carry is one list of lines, shown once above the inventories of the setup, in both modes: one line for every inventory row of the required-items table (§11.5) that applies, in table order, also where a wiki inventory packs the item. (As first written, a line was added only for a row "the wiki inventory does not already contain". A variant can have several inventories; a line that came and went with the inventory on screen, or an auto-finish statement that was lost because the wiki packs the hammer, would be worse than saying it twice.)
  - A line names the entry of the row that was found, else its first entry, with how many the bank holds and whether it was found. A reminder (a light source) is words alone: no count, no status. With an unknown bank no line has a count or a status.
  - A line of a row that is `required`, and a reminder, carry `INV_REQUIRED`. A line of a row of another strength carries the row's own sentence ("Recommended against Cave Bugs: Rope."): "Needed for" would overstate it.
  - `INV_AUTOFINISH` is added when the account's `autoKill` flag for that monster is set. An account without the exporter has no such flags, and nothing is said of them. The item is listed either way: whether the unlock removes the need to carry it was not verified.
  - A row that waits for its monster or its place (§11.5) is a line marked conditional, and no blocker.
  - Whether a row is missing is said once, among the blockers of the setup, by the one place that reports the rows (§11.5). The lines make no such sentence.
  - The row with two ways (dragonfire) gives a line only for a potion that was found. A member of `superAntifire` needs nothing more. A member of `antifire` is listed without a warning where a shield of the row is locked in (§8.3 step 3), and with `INV_NEEDS_SHIELD` where no shield of the row is found. With no potion found there is no line: the shield slot says what the row asks for, or the blocker names both ways.

### 10.4 Substitution classes

`consumable-classes.json`. Each class has an ordered member list; "first found" in §10.2 follows this order. Each class has two texts: the `text` a placeholder cell and the boss list show ("The wiki says any good food."), and a `noun` without an article for the one sentence that puts it behind "the best" (`INV_SUB_CLASS`). Members are item pages; any dose of a potion counts. The effect column is what the item's wiki page said on 2026-10-13 and is the reason for the order.

| Class (text shown; noun) | Members in order | Effect read on the wiki | Source pages |
| --- | --- | --- | --- |
| `food` ("any good food"; noun "food") | Manta ray, Dark crab, Tuna potato, Bluefin, Anglerfish, Sea turtle, Shark, Monkfish, Potato with cheese, Swordfish, Lobster | Heals 22, 22, 22, 22 (and 5 Prayer), 3–22 by Hitpoints level (can go above the maximum), 21, 20, 16, 16, 14, 12 | Each item page; `Template:Cheap food` |
| `prayerRestore` ("a prayer restore"; noun "prayer restore") | Super restore, Prayer potion, Sanfew serum | Restores all lowered stats including Prayer; 7 + 25% of the Prayer level per dose; 4 + 30% of every stat per dose | Each item page; `Template:Cheap prayer` |
| `meleeBoost` ("a melee boost"; noun "melee boost") | Divine super combat potion, Super combat potion, Super attack with Super strength, Combat potion | Attack, Strength and Defence +5 + 15%, held for 5 minutes; the same without the hold; +5 + 15% each to one stat; Attack and Strength +3 + 10% | Each item page |
| `rangedBoost` ("a Ranged boost"; noun "Ranged boost") | Divine ranging potion, Divine bastion potion, Ranging potion, Bastion potion | Ranged +4 + 10% in all four; the divine ones hold it for 5 minutes; the bastion ones add Defence | Each item page |
| `magicBoost` ("a Magic boost"; noun "Magic boost") | Saturated heart, Imbued heart, Forgotten brew, Divine battlemage potion, Divine magic potion, Battlemage potion, Magic potion | +4 + 10%; +1 + 10%; +3 + 8% (and lowers melee stats); +4 in the last four | Each item page |
| `superAntifire` ("dragonfire immunity"; noun "dragonfire immunity") | Extended super antifire, Super antifire potion | Full immunity for 6 minutes per dose; for 3 minutes | Each item page |
| `antifire` ("an antifire potion"; noun "antifire potion") | Extended antifire, Antifire potion | Full immunity only with an anti-dragon or dragonfire shield, for 12 minutes; for 6 minutes | Each item page |
| `antivenom` ("venom protection"; noun "venom protection") | Extended anti-venom+, Anti-venom+, Anti-venom | Venom immunity about 6.3 minutes; about 3.6 minutes; 36–54 seconds | Each item page |
| `antipoison` ("poison protection"; noun "poison protection") | Antidote++, Antidote+, Superantipoison, Antipoison, Sanfew serum | Poison immunity 12, 9, 6 and 1.5 minutes; 6 minutes | Each item page |
| `stamina` ("run energy"; noun "run energy potion") | Stamina potion, Super energy, Energy potion | Restores 20% and reduces drain by 70% for 2 minutes; restores 15% (Energy potion) | Each item page |

Rules that go with the table:

- A cell naming a `superAntifire` member that is not found may be filled from `antifire`; the cell then carries `INV_NEEDS_SHIELD`. The reverse direction needs no note. Outside a wiki cell the same warning stands on the required line of an `antifire` potion (§10.3), and only while no shield of the row against dragonfire is found: a found shield is locked into the shield slot, and a warning to bring one would be false of that setup.
- A cell naming an `antivenom` member that is not found may be filled from `antipoison` only by Antidote++, whose page gives it a short venom immunity.
- "Super attack with Super strength" is one member that needs both potions and two slots; it is chosen only when both are found.
- A cell naming a "Blighted" item (146 cells name Blighted manta ray) may be filled by the item of the same name without "Blighted". The reverse is never done, because blighted items work only in the Wilderness and a few other places.
- Cooked karambwan and Saradomin brew are in no class. The wiki lists them next to the main food for a purpose of their own, so a missing one is `missing`, not substituted.
- The `food` order ranks Anglerfish after the fixed 22-point foods because its healing depends on the Hitpoints level.
- The Super energy figure was not read; its place between the other two is a judgement.

### 10.5 The generic checklist

For a variant with no wiki inventory the app shows a checklist, not a 28-slot grid, so that it cannot be mistaken for a tailored setup. It carries `INV_GENERIC` as its heading. It is built for a variant that has no inventory of its own while no other inventory of the page is shown below it (§16.5): next to the wiki's own inventories a default list would be noise (every gear table of `Zulrah/Strategies` stands above five). A skilling boss gets none: food and a boost for a fight say nothing of catching fish. Lines, in order:

1. `food`: the first found member and its quantity.
2. `prayerRestore`: the first found member and its quantity.
3. The boost class of the variant's combat class; none for a table of several classes or of none.

A line with a member found carries `INV_CLASS_FOUND`, a line with nothing found `INV_CLASS_NONE`. (As first written a line used the sentences of a placeholder cell, `INV_PLACEHOLDER` and `INV_PLACEHOLDER_NONE`. They begin "The wiki says", under a heading that reads "It is not from the wiki.") With an unknown bank the list names its classes and nothing else. The boss list takes no supply caution from the checklist (§13.3): `SUPPLY_MISSING` speaks of "the wiki's inventory".

What the task asks the player to carry (the inventory rows of §11.5) is no part of the checklist. It stands above it as the required lines of §10.3, as it stands above a wiki inventory.

No line about dragonfire is part of it either. (As first written, a task whose monsters all have the `dragon` attribute got a `superAntifire` or `antifire` line.) Wyverns, wyrms, drakes and hydras carry the attribute too. The saved leads of Skeletal Wyvern and Spitting Wyvern name five shields against the icy breath and no potion; a default list that told the player to bring an antifire potion there would state what no data backs. Protection from dragonfire is asked for by row 28 of the required-items table, for the categories it names. For a Wilderness task nothing is added; the note `WILDERNESS_TASK` is shown.

### 10.6 "From my bank" shows only what the bank holds

Ruling of 2026-10-14. The user opened the Magic tab of Sol Heredit in bank mode and found the wiki's inventory drawn cell by cell with a red cross on every item that was not found, and the wiki's example loadouts and other inventories below it, annotated the same way: "'From my bank' should only recommend what I already have from my bank." Annotating in place, as §10.2 to §10.4 describe it, stays the way of "Recommended (wiki)", which shows everything the wiki wrote with its found and not-found marks. "From my bank" draws an annotated inventory found-only:

- **Cells.** A cell is drawn where the synced bank fills it (`held`) with its item, another dose of it, a part of what is needed, a substitute (drawn with the substitute's icon), the stand-in of a gear switch (§10.3; drawn with the stand-in's own icon and the mark of a substitute) or a member of a placeholder's class. What is held is counted once over the inventory: the wiki's own items take first, in the wiki's order, then the placeholders, then what stands in, so a bank of 6 Prayer potions fills 6 of the 9 cells the wiki packs, and 3 sharks fill 3 of the 4 cells of the wiki's 2 Manta rays and 2 Anglerfish, not all 4 (refinement of 2026-10-14, after the user found the first fix still drawing items the bank does not hold). Every other cell (`missing`, `unresolved`, a placeholder for which nothing was found, a cell the bank does not fill) is an empty slot of the grid, with no mark: the cells keep their places, so the layout stays the wiki's. What the wiki lists past the 28 is drawn by the same rule. An inventory of which nothing at all was found draws no grid.
- **A filled cell shows what the bank holds** (refinement of 2026-10-15, after the user found items they do not hold still in the grid). A cell of the wiki's own item is filled from the item under the wiki's very name first, then from its other versions; where it took none of the wiki's own (another dose, another version, the other rune pouch), the cell carries `heldAs`, the item it took most of, and bank mode draws it as that item: a mid bank that holds a Rune pouch sees "Rune pouch" in the cell of the wiki's "Divine rune pouch", with the mark "partly found", and a bank of Prayer potion(3) sees Prayer potion(3) in the cells of the wiki's Prayer potion(4). The line of the list presentation names it the same way. Recommended draws the wiki's item. `checkInventory` (§18.3) fails a filled cell drawn as an item the bank does not hold, or as one that is no version of the cell's item.
- **What was not found.** Under the grid stands one quiet folded line, `INV_NOT_FOUND`, which counts the entries of the inventory's `notFound`, and opens the list of them: each item with its icon, the amount the wiki packs where it packs more than one, and its price ("about 1.2M", "untradeable", nothing where no price is known; the price of one, of the item the wiki names, by the rule of the Recommended lists: `tradeOf` of `context.js`). `notFound` holds one entry per item, not per cell, in the wiki's order, then the runes of the pouch; an item of which the bank fills no cell, because what was found of it or would stand in for it went to cells the wiki lists before it, is among them, and so is the wiki's item of a gear switch a stand-in fills (the set alternative plan, 5.1): it was not found, and the folded line counts it with its price. Whether the list is open is one fold for every inventory of the view (`notFound` of `components/fold.js`), a way of reading as the key is. The lines under a grid in the list presentation name the found items alone; the line of a stand-in stays, named by the item that stands in.
- **Rune pouch.** Only the runes of which something was found; one found in part keeps its mark. A pouch that was not found has no mark, and the sentence that lists the wiki's runes (`INV_RUNES`) is not shown, since it names runes that were not found. A pouch of which no rune was found is not drawn: its runes stand in the list.
- **The key** names neither "not found" nor "not matched": no such cell is drawn.
- **Equipment** is as it was: it holds found items alone, and a slot with nothing found is empty.
- An inventory that could not be annotated because the item names are not downloaded is drawn as the wiki writes it, under its note, as before. While the bank is not known nothing of the wiki's inventories and examples is drawn in bank mode: `BANK_UNKNOWN` says why, with the button to the Recommended view.

`notFound` is a part of the InventoryResult in both modes (`annotateInventory`), and checked with it (§18.3, rule 10: every entry is something of which nothing was found, each such item is listed once, a price is a price or nothing). Recommended does not draw it. Which of the page's inventories and examples bank mode draws is §16.5.

## 11. Slayer

### 11.1 Wiki Slayer categories

The category list is the set of `slayer_category` values in `infobox_monster` (§3.5) after cleaning: drop `No` and `None`, and strip anything from the first strip marker on (one value reads `Vampyres` followed by a marker). On 2026-10-13 that left 118 categories from 1,478 rows. A row can carry several categories (146 rows do; Brine rat has "Brine Rats" and "Rats"). Values are in Title Case ("Abyssal Demons", "Cave Kraken"), so every comparison is case-insensitive. `assigned_by` has mixed casing and junk values (`Mortimer` and `mortimer`, `Konar quo Maten`, `None`, `No`); lower-case it and keep only known master names.

One of the 118 values is no Slayer entry: "Bosses", which 174 rows on 83 pages carry. No task leads to it: the task of that name is a boss task, or a boss task whose boss is not named (§11.2). As an entry it would be a setup nothing can reach. The Slayer catalogue therefore has 117 entries, and "Bosses" is left out wherever the categories of a boss or a monster are listed.

### 11.2 Normalising the task name

Input: `slayer.task` and `slayer.bossName` of the active account (§17.1). The RuneLite config and the exporter both take the name from the game's own task table, and RuneLite matches it in lower case.

1. Trim, collapse spaces, lower-case. A leading "the " does not count ("The Abyssal Sire" is "Abyssal Sire"), and a name is cut to 80 characters. A name beside an amount of 0 is no task: both sources clear the name when a task ends, and the rule guards against one that was left.
2. **Boss task.** If the name is "boss" or "bosses", or there is no name, the task is the boss that `bossName` names; without a `bossName` it is a boss task whose boss is not known (§11.7). Otherwise, if the name is in the boss-task list below, or is a boss's own name: route to the boss advisor (§11.4). `bossName` is read only beside "boss", "bosses" or no name, and beside any other task it is ignored. The exporter fills it from a varbit of its own whenever that is above 0, whatever the task is, and whether the game clears that varbit when a boss task ends is not verified (§20.2); read beside another task, the boss of a task long finished would open on every later one. A boss name that is no row of the boss table is an unknown task under that name (T4); it is not looked up as a category.
3. **Alias.** Look the name up in `slayer-task-aliases.json`. A row is followed only to a category the monster data has.
4. **Category.** Otherwise match it case-insensitively against the category list. 111 of the 116 non-boss names in RuneLite's task list match this way. The value "Bosses" is never matched: the task of that name is a boss task (step 2).
5. **No match.** Tier T4 (§11.7). Without the monster data a name that is no boss task is not T4: what it is cannot be told (§11.7).

`slayer-task-aliases.json`:

| Task name (lower case) | Wiki category | Basis |
| --- | --- | --- |
| aquanites | Aquanite | Different spelling on the wiki |
| aviansies | Aviansie | Different spelling |
| kalphites | Kalphite | Different spelling |
| custodian stalkers | Custodian Stalker | Different spelling |
| fleshcrawlers | Flesh Crawlers | Different spelling |
| bronze dragons, iron dragons, steel dragons, mithril dragons, adamant dragons, rune dragons | Metal Dragons | The monster's own `slayer_category` |
| brutal black dragons | Black Dragons | The monster's own `slayer_category` |
| temple spiders | Spiders | The monster's own `slayer_category` |
| sulphur lizards | Lizards | The monster's own `slayer_category` |
| sand crabs | Crabs | The monster's own `slayer_category` |

The last five rows cover names that exist in the game's task table (131 names in the exporter's bundled dump) but not in RuneLite's list. Whether the game ever reports them as the current task is not known; the rows are harmless if it does not.

Boss-task names and the strategy page each maps to. Rule: strip a leading "The ", except for The Leviathan and The Whisperer, then apply the exceptions.

| Task name | Strategy page |
| --- | --- |
| The Cave Kraken Boss | Kraken/Strategies |
| TzTok-Jad | TzHaar Fight Cave/Strategies |
| TzKal-Zuk | Inferno/Strategies |
| Barrows Brothers | Barrows/Strategies |
| Crazy Archaeologists | Crazy archaeologist/Strategies |
| Deranged Archaeologist | Deranged archaeologist/Strategies |
| The Thermonuclear Smoke Devil | Thermonuclear smoke devil/Strategies |
| The Shellbane Gryphon | Shellbane gryphon/Strategies |

The other 28 names map by the rule alone: The Abyssal Sire, The Alchemical Hydra, Araxxor, Callisto, Cerberus, The Chaos Elemental, The Chaos Fanatic, Dagannoth Kings, Duke Sucellus, General Graardor, The Giant Mole, The Grotesque Guardians, The Kalphite Queen, The King Black Dragon, Kree'arra, K'ril Tsutsaroth, The Maggot King, The Phantom Muspah, Sarachnis, Scorpia, The Leviathan, The Whisperer, Vardorvis, Venenatis, Vet'ion, Vorkath, Commander Zilyana, Zulrah. All 36 have a strategy page with gear tables. `boss-keys.json` gains a `slayerTaskName` column holding these names. A name can stand on more than one row: "Dagannoth Kings" on the three kings, and "Venenatis" on Venenatis and on Spindel, whose strategy page lists the Slayer helmet "If on a Venenatis or spider Slayer task". A task then counts for every row that carries its name, and opens the row whose own name is the task's. Artio and Calvar'ion carry no name until their pages are saved and say the same of a Callisto and a Vet'ion task (§20.2).

`Slayer task/<X>` pages are found by comparing the category, case-insensitively, with the page's `{{Infobox Slayer}}` `name` and with the page name after the slash. 75 of the 85 pages match that way. Eight need a page alias from category to page: Suqahs → Suqah; Aquanite → Aquanites; Kalphite → Kalphites; Cave Kraken → Cave krakens; Pirates → Pirate; Lesser Demons → Lesser demon; Mutated Zygomites → Zygomites; Wall Beasts → Wall beast. The pages `Slayer task/Dragons` and `Slayer task/Giants` are stubs without an infobox and are ignored.

### 11.3 Tiers

| Tier | Condition | What the Slayer view shows |
| --- | --- | --- |
| T1 | The task's `Slayer task/` page has at least one gear table. 16 of the 117 categories. | That page's variants, filled like any other activity. The page's inventory where it has one (11 of the 16). |
| T2 | No task-level table, but a boss or a special monster of the category has a strategy page with gear tables. 34 categories. | The generic setup by default, with the note `VARIANT_GENERIC`. The nine categories whose choices include the wiki's own table for the task open on that table instead, and their general tables carry no `VARIANT_GENERIC` (below). Each such boss or monster is offered as an explicit choice, for example "Kraken (boss): wiki setup", and the choice is remembered per task. A boss or a special monster is never chosen automatically: it is often not what the task is normally done on (Blue dragons has Vorkath, Cows has Brutus, Rats has Scurrius). |
| T3 | Neither. 67 categories, 2 of them (Cave Horrors, Warped Creatures) with example loadouts on the task page. | The generic setup with the note `VARIANT_GENERIC`, a link to the wiki page of the task or monster, and any example loadouts of the task page under "Other wiki setups on this page". |
| T4 | The name matched nothing. | The raw name, the note `SLAYER_UNKNOWN_TASK`, and the generic setup. Nothing else is inferred. |

The tier is worked out from the data at hand, never from a list: a list would go stale with the next boss. The counts are those of 2026-10-14 over the 117 categories that are Slayer entries (§11.1), taken with the app's parsers. Of RuneLite's 116 names that are no boss task, 16 are T1, 34 T2 and 66 T3. (The first count, 30 names in T2, looked for `<monster page>/Strategies` alone.)

**Bosses and special monsters.** A boss or special monster of a category is found by three joins, each exact:

1. a boss of the boss table that has a setup and whose own monster rows carry the category, in table order. Bosses that open one strategy page are one choice, under the boss-task name they share: Dagannoth Prime, Rex and Supreme are "Dagannoth Kings (boss): wiki setup";
2. a gear-table page `<monster page>/Strategies` of a monster page of the category that no row of the boss table names (18 pages), in the order of the gear tables;
3. a gear-table page `<category>/Strategies`, compared without regard to case, that neither of the first two found (3 pages: `Metal dragons/Strategies`, `Fossil Island Wyverns/Strategies`, `Revenants/Strategies`).

This finds Dagannoth (the kings' rows), Fire Giants and Ice Giants (the Royal Titans' rows), TzHaar (TzTok-Jad and TzKal-Zuk) and Revenants, which a search for `<monster page>/Strategies` does not. The other 19 `/Strategies` pages that belong to no boss (`Krystilia/Strategies`, `Nightmare Zone/Strategies` and others) are not offered. 39 categories have at least one choice: the 34 of T2, and 5 of T1 (Abyssal Demons, Aquanite, Fossil Island Wyverns, Gargoyles, Skeletons), where the choices are offered beside the task page's own tables. The default is never a boss or a special monster; it is the wiki's own table for the task where that is a choice (below).

A boss or special monster is a choice between activities, not a variant among the task's variants. Choosing one shows that activity (`boss:<key>`, or `monster:<slug>` for a page of the second or third join, §4) with its own variant strip; one strip that mixed the five general tables with the tables and inventories of four spider bosses would be neither the general setup nor a boss's. The choice is stored per task (§17.3); the variant inside the chosen activity is stored as for every boss, so the Bosses view and the Slayer view cannot disagree.

In nine categories a choice is the wiki's own gear table for the task itself: a table written for the task's own monster, not for a boss and not for a special variant of it. In Frost Dragons, Lava Dragons, Skeletal Wyverns and Venators the one monster page of the category has a strategy page of its own; Metal Dragons and Revenants have a page named after the category, found by the third join; and in Aviansie, Green Dragons and Smoke Devils the monster page named like the category, with or without its final "s", is one of several and has a strategy page of its own (`Aviansie/Strategies` beside Kree'arra and the other pages of the category, `Green dragon/Strategies` beside Elvarg, `Smoke devil/Strategies` beside the Thermonuclear, the Nuclear and the Bloodthirsty smoke devil). The entry of such a category is marked (`ownTable`, §4).

**Such a task opens on the wiki's own table** (`opens` of the entry; the project lead's ruling on question Q3 of the stage 3a plan, 2026-10-14). The general setup stays one click away as the first choice of the row, and a choice the user makes is stored and shown from then on, as on every task. Neither table says that the wiki has none: the general tables carry no `VARIANT_GENERIC` ("The wiki has no gear table for Frost Dragons." would be false directly above the button that opens that table, and no other sentence is given in its place), and the table that opens is the wiki's own. The task card names the tier in words as "Opens on the wiki's setup for this task; other setups can be chosen", where a T2 task otherwise reads "General setup; boss or monster setups can be chosen": the words describe what the task opens on, and stay true once the user chose another setup. Fossil Island Wyverns and Aquanite have such a page too and are T1: their own task pages have the tables, the task opens on those, and the mark is not set. Any other monster page of several is one special monster of the task (the Basilisk Knight of the Basilisks): a choice and no mark, and a task never opens on it, nor on a boss, without the user.

Before the ruling the general setup opened on all of them, and `Aviansie/Strategies`, one monster page of eight, was a choice without the mark; so were the pages of the Green dragon and the Smoke devil.

The **generic setup** is the five gear tables of the wiki page `Slayer training` ("Melee", "Melee (Hallowfell)", "Magic (Barrage)", "Ranged", "Ranged (Wilderness Slayer)") used as variants with `source: 'wikiGeneric'`, with these additions:

- The default among them follows §8.2. "Ranged (Wilderness Slayer)" is skipped as a default unless the master is Krystilia, and is the default when she is.
- Required and protective items (§11.5) are applied first, as in every tier.
- `TASK_ATTRIBUTE` is shown, on a T1 task as on the others, when every `infobox_monster` row of the category is known to carry the same one of `undead`, `demon`, `dragon`, `kalphite` or `leafy`; where the rows share two, the first in that order. A row whose attributes are not known gives no line: it may lack the attribute, and unknown is not yes. Counted by this rule on the calculator's `monsters.json`, which leaves 423 of the 3,275 rows without known attributes, 14 categories qualify: Ankou, Blue Dragons, Fossil Island Wyverns, Frost Dragons, Greater Demons, Icefiends, Lava Dragons, Lesser Demons, Metal Dragons, Red Dragons, Revenants, Skeletal Wyverns, Undead Druids and Waterfiends. The count of 2026-10-13, 34 categories, was taken over the rows the calculator knows alone; none of its six examples (Abyssal Demons, Bloodveld, Black Dragons, Kalphite, Kurask, Turoth) qualifies on the calculator's data, each for one or two rows it does not list (a "Bloodthirsty" or "(Echo)" version). In the app the bucket carries the field (§20.2), and a row without it is a monster without attributes. Counted on the bucket's own answer, saved on 2026-10-14, 30 categories qualify (§20.1), Abyssal Demons, Black Dragons, Bloodveld, Kalphite, Kurask and Turoth among them. A version of a monster that no task is done on (a page or a version marked Deadman, Echo or unused: "Greater abyssal demon (Deadman)", "Cerberus (Echo)", "Cockatrice (unused)") is no monster of the task: it is not listed, cannot be picked and keeps no attribute from being said. 12 categories are mixed and get no such line.
- **What harms the monsters.** `slayer-combat-classes.json` names, per category, the combat classes its monsters can be harmed with where that is not all three, each row with a quote of its task page and what the page excepts: Aviansie, ranged and magic ("they can only be harmed with ranged and magic, although salamanders and halberds are an exception"); Cave Kraken, ranged and magic (the Noxious halberd "will deal no damage"; ranged deals reduced damage, which is damage). A general table of another class is avoided, as the general Wilderness table is off a Wilderness task (§11.6), and carries `CLASS_CANNOT_HARM` after `VARIANT_GENERIC` and `WILDERNESS_TASK`. A table of the wiki's own is never judged: it was written for the monster. `validate-slayer.mjs` holds every quote against the saved task page.
- Elemental weakness is never stated at task level: it differs between the monsters of 58 categories.
- The inventory is the generic checklist (§10.5), unless the generic variant is "Ranged (Wilderness Slayer)", which has a wiki inventory, or the task page has example loadouts whose inventories are shown below the table (Cave Horrors). What the task asks the player to carry stands above either (§10.3).

In every tier the user can pick a monster of the category from a list (name, combat level, Slayer level). In stages 3a and 3b that choice only decides which required-items rows apply (§11.5) and which wiki link is shown.

### 11.4 Boss tasks and `onTask`

A boss task opens the boss's own activity (`boss:<key>`) with `onTask: true`. The Slayer view then shows exactly what the Bosses view shows for that boss, with the Slayer helmet rules satisfied.

For any boss activity, `onTask` is:

- `true` when the account has an active task and either it is a boss task whose name stands on this boss's row of `boss-keys.json` (a Venenatis task counts for Venenatis and for Spindel), or its category, which is the name itself or the category an alias row leads to, equals, case-insensitively, a `slayer_category` (other than "Bosses") of the `infobox_monster` rows named by the boss's `boss-keys.json` entry. Vorkath's own rows carry "Blue Dragons", so a Blue dragons task counts for Vorkath, and a Brutal black dragons task for the King Black Dragon;
- `false` when a task is known and neither holds, or the account has no task;
- `'unknown'` when the `slayer` section is missing, when the task is "Boss" without a boss name, and when the task is no boss task while the monster data is missing: it may be a task for this boss.

A task that several rows of the boss table carry is named by its own name wherever the setup speaks of the task ("You are on a Dagannoth Kings task", also for Spindel on a Venenatis task), and the boss's name stays the title of its activity. Where those rows share one strategy page, the task's wiki link opens that page.

The boss name of the section counts only beside the task "Boss" or "Bosses" (§11.2 step 2): a section with the task "Blue Dragons" and the boss name "Vorkath" is a Blue dragons task, for Vorkath as for every other boss.

Category membership is read from the boss's own rows, not from every row of its page, because one page can hold several monsters.

### 11.5 Required and protective items

`slayer-required-items.json`, thirty rows. A row applies to one or more Slayer categories and, where a category is mixed, only to the named monsters; two rows apply to a boss task as well. `kind` is a worn slot (`head`, `neck`, `cape`, `shield`, `hands`, `feet`), `set`, `weapon` or `inventory`; one row can be satisfied in two ways (a shield or a potion). Strength is `required`, `strong` or `recommended` and selects the sentence of `REQUIRED`, `MISSING_REQUIRED` and `REQUIRED_NOTE`.

"Any of" stands in the order the app prefers. In a head row the Slayer helmets stand first: the account is on the task whenever such a row applies, and the helmet protects and carries the task bonus. A worn item and a weapon are written as `equipment.json` spells them ("Boots of Brimstone", "Staff of the Dead", "Staff of Light", "Staff of Balance"), an inventory item as its item name, else as its item page.

`checked` says where a row can be read on pages saved on 2026-10-13, by the method of the dev script at the end of this section. `slayerEquipment`: a row of the table on the page `Slayer equipment` names an item of the row and links a monster of the row, or its category. `lead`: the lead section of a monster page of the row names an item of the row. `unverified`: neither. A row that is `unverified` is never `required`.

| # | Applies to | Kind | Any of | Strength and exemption | `checked` | Read on |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Banshees | head | Slayer helmet (i); Slayer helmet; Earmuffs | required | slayerEquipment | the Earmuffs row links Banshee |
| 2 | Aberrant Spectres | head | Slayer helmet (i); Slayer helmet; Nose peg | required | slayerEquipment | the Nose peg row links Aberrant spectre |
| 3 | Dust Devils | head | Slayer helmet (i); Slayer helmet; Facemask | required | slayerEquipment | the Facemask row links Dust devil |
| 4 | Smoke Devils | head | Slayer helmet (i); Slayer helmet; Facemask | required | lead | Smoke devil: "A slayer helmet, slayer helmet (i), or a facemask is required to kill these." (the Facemask row of the table links no smoke devil) |
| 5 | Wall Beasts | head | Slayer helmet (i); Slayer helmet; Spiny helmet | required | slayerEquipment | the Spiny helmet row links Wall beast |
| 6 | Sourhogs | head | Slayer helmet (i) and Slayer helmet, each only when the quest A Porcine of Interest is complete; Reinforced goggles | required | slayerEquipment | the Reinforced goggles row links Sourhog |
| 7 | Basilisks (all monsters, including Basilisk Knight) | shield | Mirror shield; V's shield | required | slayerEquipment | the Mirror shield row links Basilisk |
| 8 | Cockatrice | shield | Mirror shield; V's shield | strong | slayerEquipment | the Mirror shield row links Cockatrice; the lead says "highly recommended" |
| 9 | Cave Horrors | neck | Witchwood icon | recommended; the lead accepts Protect from Melee instead | slayerEquipment | the Witchwood icon row links Cave horror |
| 10 | Cave Horrors | inventory | A light source (a reminder) | required | lead | Cave horror: "and a light source (unless a fire of eternal light is lit)" |
| 11 | Killerwatts | feet | Insulated boots | recommended | slayerEquipment | the Insulated boots row links Killerwatt |
| 12 | Fever Spiders | hands | Slayer gloves | required | slayerEquipment | the Slayer gloves row links Fever spider |
| 13 | Drakes, Hydras | feet | Boots of Brimstone; Granite boots; Boots of stone | required; exempt with the elite Kourend & Kebos Diary | lead | Drake and Hydra: "must wear boots of stone, boots of brimstone, or granite boots" (the three table rows link the dungeon, not the monsters) |
| 14 | Wyrms | feet | Boots of Brimstone; Granite boots; Boots of stone | required; exempt with the elite Kourend & Kebos Diary; only in the Karuulm Slayer Dungeon | lead | Wyrm: the same sentence, for the wyrms in the Karuulm Slayer Dungeon |
| 15 | Harpie Bug Swarms | shield | Bug lantern (version Lit) | required | slayerEquipment | the row "Lit bug lantern" links Harpie Bug Swarm |
| 16 | Lizardmen: Lizardman shaman only | set | Shayzien helm (5), body (5), greaves (5), boots (5), gloves (5) | recommended | slayerEquipment | the row "Shayzien armour", pictured by Shayzien body (5), links lizardman shaman |
| 17 | Gryphons: Dire gryphon and Shellbane gryphon only; and the boss task The Shellbane Gryphon | cape | Tortugan shield | strong | slayerEquipment | the Tortugan shield row links Dire gryphon and Shellbane gryphon |
| 18 | Turoth, Kurask | weapon, by the combat class of the table | Melee: Leaf-bladed battleaxe; Leaf-bladed sword; Leaf-bladed spear. Ranged: a bow or crossbow (the equipment categories Bow and Crossbow) with Amethyst broad bolts, Broad bolts or Broad arrows. Magic (Magic Dart): Slayer's staff (e); Toxic staff of the dead; Staff of the Dead; Staff of Light; Staff of Balance; Slayer's staff | required | slayerEquipment | the Leaf-bladed spear row links Turoth and Kurask |
| 19 | Vampyres: Vyrewatch and Vyrewatch Sentinel only | weapon, every combat class | Blisterwood flail; Blisterwood sickle; Ivandis flail; Hallowed flail; Sunspear | required | lead | Vyrewatch Sentinel: "can only be harmed with the Sunspear, Hallowed flail, Blisterwood sickle, Ivandis flail, Blisterwood flail"; the lead of Vyrewatch names three of them |
| 20 | Rockslugs | inventory | Bag of salt | required; `autoKill.rockslugs` | slayerEquipment | the Bag of salt row links "Rock slug" |
| 21 | Lizards: Desert Lizard only | inventory | Ice cooler | required; `autoKill.desertLizards` | slayerEquipment | the Ice cooler row links "Desert lizard" |
| 22 | Mutated Zygomites | inventory | The item page Fungicide spray without Fungicide spray 0, the empty sprayer | required; `autoKill.zygomites` | slayerEquipment | the Fungicide spray row links "Mutated Zygomite" |
| 23 | Gargoyles, and the boss task The Grotesque Guardians | inventory | Rock hammer; Granite hammer; Rock thrownhammer | required; `autoKill.gargoyles` | slayerEquipment | the Rock hammer row links Gargoyle |
| 24 | Mogres | inventory | Fishing explosive | required | slayerEquipment | the Fishing explosive row links Mogre |
| 25 | Molanisks | inventory | Slayer bell | required | slayerEquipment | the Slayer bell row links Molanisk |
| 26 | Warped Creatures | inventory | Crystal chime | required | slayerEquipment | the Crystal chime row links Warped Terrorbird and Warped Tortoise |
| 27 | Skeletal Wyverns, Fossil Island Wyverns | shield | Dragonfire shield; Dragonfire ward; Ancient wyvern shield; Elemental shield; Mind shield | strong | lead | Skeletal Wyvern and Spitting Wyvern name the five shields against the icy breath |
| 28 | Black Dragons, Blue Dragons, Red Dragons, Green Dragons, Metal Dragons, Lava Dragons, Frost Dragons | shield or inventory | Dragonfire shield; Dragonfire ward; Ancient wyvern shield; Anti-dragon shield; or a member of `superAntifire` or `antifire` | recommended | unverified | no lead of one of these dragons is saved; see below |
| 29 | Cave Bugs, Cave Slimes | inventory | A light source (a reminder) | required | lead | Cave bug: "requiring a light source and a rope to enter" |
| 30 | Cave Bugs, Cave Slimes | inventory | Rope | recommended | lead | Cave bug names the rope; Lumbridge Swamp Caves: "After one rope has been used, further ropes are not required" |

Notes on the rows:

- **Light sources** (rows 10 and 29) are reminders. The list of items that count as a light source was not compiled, so the app shows the line as text and makes no found or not-found claim for it. A reminder stands alone in its row, which is `required` and limited to no monster and no place; the dev script looks for its words ("light source") in the lead.
- **The Tortugan shield** (row 17) is worn in the cape slot (`equipment.json` id 31398), and only the Dire gryphon and the Shellbane gryphon ask for it: `Slayer task/Gryphons` says "Bringing the tortugan shield is not necessary for normal gryphons".
- **Frost Dragons** stand in the dragonfire row (28) and not with the wyverns (27): `Frost dragon/Strategies` says "Unlike wyverns, their icy dragonbreath is fully negated by normal means of dragonfire protection". An Anti-dragon shield therefore counts against a frost dragon, and an Elemental shield does not.
- **Row 28** is the one row the script cannot check. Its seven categories were read by hand on the saved task pages of Black, Blue, Red and Metal dragons and on the saved pages `Green dragon/Strategies`, `Lava dragon/Strategies` and `Frost dragon/Strategies`; the row names those seven pages as its source and stays `recommended`.
- **Fungicide spray** (row 22): the item page has eleven items, "Fungicide spray 0" to "Fungicide spray 10". The empty sprayer finishes nothing off and does not count.
- **The Bug lantern** (row 15) counts only lit: the unlit lantern is another version of the same `equipment.json` name.
- **What a sentence names.** "Against …" is the monster or the category a row was matched by. Rows 13 and 14 ("the heat of the Karuulm Slayer Dungeon") and row 28 ("dragonfire") have a wording of their own.

How the rows are used:

- **Which rows apply.** A row applies to an activity that carries one of its categories or counts for one of its boss tasks. A row with an exemption is gone only for an account that is known to meet it; not met or not known, the row applies, and where it is missing its sentence ends "Not needed with Elite Kourend & Kebos Diary.": unknown is not yes.
- **Worn rows** enter step 3 of §8.3, which says what "found" means and where a row locks its slot. A Slayer helmet satisfies a head row only through the row's own list; the Sourhog row shows why the list cannot be derived. A `required` row locks on every table; a row of another strength leaves the slot to a table of the wiki's own that ranks an item of the row itself.
- **The set row** is satisfied only by all five pieces. Not complete, it is missing with "all of … Not all of them were found in your synced bank."
- **Weapon rows** restrict step 4. The combat class of the table decides which part of row 18 applies: melee, the leaf-bladed weapons; ranged, any found bow or crossbow by `FILL_STAT` with broad ammunition of the kind it fires required in the ammo slot; magic, one of the Magic Dart staves. A table whose class is not known, also not from its label, is asked for every part. A weapon row never locks: with nothing found the slots are picked as on any table, the row is a blocker, and the weapon worn carries `WEAPON_CANNOT_HARM` ("Abyssal whip does not harm Kurask."), since its own reason alone reads as a good choice. No category has both a weapon row and a row that can lock the shield (a locked shield leaves no hand for a Leaf-bladed spear); the validation refuses a table that has.
- **The row with two ways** (28) has four states, the first that holds: `immune`, a member of `superAntifire` is found; `shield`, a shield of the row is found, which is then locked in on every table; `potionOnly`, a member of `antifire` is found, which protects in full only together with a shield (§10.4); `none`, one warning that names both ways.
- **Inventory rows** enter §10.3. One with items of which none is found is a blocker of the setup; a reminder never is.
- **Mixed categories and places.** While the user has not picked one of its monsters, a row limited to named monsters decides nothing, creates no blocker and is said as a condition: "If you fight Desert Lizard: Ice cooler is needed.", "If you fight Dire gryphon or Shellbane gryphon: Tortugan shield is recommended." A boss or a monster's own strategy page is about the monsters it names. A row limited to a place (14) waits likewise until the task's location names the place: "If you fight Wyrms in the Karuulm Slayer Dungeon: one of … is needed."
- **One reporting point.** Each row gives one reason, made in one place: `MISSING_REQUIRED` where the bank is known to hold nothing of a row that counts, else `REQUIRED_NOTE`; a reminder gives neither. The slot walk, the setup, the variant strip and the boss list read them from there. In the boss list a missing row is a caution, never a lock (§13.3). With an unknown bank nothing is found and nothing is missing.
- **Validation.** `validateSlayerRequired()` checks the table against the item, equipment and monster data: every worn item and weapon is an `equipment.json` row of exactly that name, worn in the slot of its way; every entry resolves to an item; no two rows decide the same slot for one category; an `unverified` row is not `required`. The dev script `scripts/data/validate-slayer.mjs` then holds every row against the saved wiki pages. The page `Slayer equipment` is trusted only while it has one table of at least 35 rows whose Earmuffs row links Banshee (§3.4). A row counts as `slayerEquipment` when a row of that table names one of its items (a version by the name the table gives it, "Lit bug lantern"; a set by the piece the table row is pictured by) and the last cell of that table row links a monster of the row or, for a row that is not limited to monsters, its category, with case, spaces and a final "s" ignored ("Rock slug" is Rockslug). Else it counts as `lead` when the saved lead of one of its monster pages holds the name of one of its items, or the words of its reminder. Else it is `unverified`. The script fails when a row's `checked` is not what it finds, and when a `required` row is found on neither; the rows found on neither are listed for a person, with the pages they name. (The table row cannot be asked to link the monster wherever the table holds the item: the Facemask row links the Dust devil and not the Smoke devil, and the row of the helmets links no monster at all.) Measured on the saved data: 21 rows on `Slayer equipment`, 8 on a lead, 1 unverified (row 28).

### 11.6 Master, location, unlocks

- **Master.** `slayer.master` comes from the exporter only. When it is Krystilia the task must be done in the Wilderness: the setup shows `WILDERNESS_TASK`; the wilderness condition is met, so that the Wilderness weapons of condition-table row 8 may fill the weapon slot and come first among magic weapons (§8.5), whether or not that row is validated; and the general Wilderness table "Ranged (Wilderness Slayer)" is the first of all tables, whatever the bank fills of it. On every other task, and where the master is not known, that table is avoided: it stands where a special-purpose table stands (§8.2), after every whole table that is neither, however well the bank fits it. A table of the wiki's own that names the Wilderness is written for a fight there: it is never avoided, and on a Wilderness task it is preferred. An example loadout of the wiki's own that names the Wilderness ("Wilderness slayer cave" of `Slayer task/Abyssal demons`) has no coverage that could prefer it: on a Wilderness task it is forced, and opens first, after a forced general table and before every other table; off such a task it follows every table, as every example does.
- **Location.** `slayer.location` (Konar's assignments) is shown next to the task. Variants whose label contains a word of five or more letters from the location (for example "Catacombs") are preferred. A label is the tab label and the style of a variant; a word counts as a whole word, in any case. A table that names the Wilderness is preferred for the Wilderness alone, on a task that must be done there or whose location names it: the word "Slayer" of "Slayer Tower" is also a word of "Wilderness slayer cave", and no reason to open that table.
- **Unlocks.** `slayer.unlocks` is shown read-only in the task card (which task unlocks the account has). `slayer.autoKill` feeds `INV_AUTOFINISH`.
- "Preferred" means: the preferred table is moved to the first place when it stands on the footing of the table that would be first without it (both a whole setup or both a part, special-purpose or not, avoided or not, with an unmet requirement or not, worn with a listed weapon or with a fill, §8.2) and its coverage is at most 0.10 below that table's. Of several preferred tables the best is moved, and nothing passes the Wilderness table of a Wilderness task.
- A table that is first because of the task, and would not be first for the bank alone, carries no `VARIANT_DEFAULT` (§9.5).

### 11.7 Unknown and missing tasks

- **No task** (`task` is null, or the amount left is 0): the Slayer view shows points, streak and "No current task".
- **Slayer section missing:** "Slayer data not synced", with the hint that the task appears after RuneLite has written its config or the exporter is installed.
- **T4:** as in §11.3. The raw name is logged, once per session, so the alias table can be extended. The setup shown for the task is built on task: the account is on that task, whatever it is called, so an item that works on a Slayer task alone is included, and `ON_TASK` names the task by its raw name. Asked for by an account that is on another task, the same setup is that of no task and carries no `SLAYER_UNKNOWN_TASK`.
- **"Boss" without a boss name** (an exporter file read before the game tables were available): the view shows "Boss task; the boss is not known yet" and no setup. What is known of the task (the amount left, the master) is shown; it has no tier and no activity, and for every boss the task context is `'unknown'` (§11.4).
- **A task read without monster data** (the `monsters` dataset has no copy): a boss task still opens its boss. Any other name cannot be told from an unknown one, because the categories come from that dataset. It is not T4: the view shows the task with the notice for missing wiki data, no tier and no setup, and nothing is logged. "GearScape has no data for the task" and a log line for the alias table would blame the name for a download that is missing.

### 11.8 Bringing the setup up automatically

- **Dashboard.** The Dashboard always carries a current-task card: task, amount left of the initial amount, master, location, tier, and a button that opens the setup.
- **Slayer view.** It always shows the current task and re-renders when the task changes.
- **Change detection.** In the main process, compare the task of the active account after every account revision. What is compared is the task as §11.2 reads it: the boss for a task "Boss" with a boss beside it, the task's own name in every other case, without regard to case or a leading "the". So the exporter's "Boss" with "Vorkath" beside it and the RuneLite config's "Vorkath" are one task, and a boss name left beside another task is not looked at. A change from one known task to another, or from none to one, is a task change. So is the same task with more left than was last seen: it was assigned again, and the state in between was never seen. A task that ends, with none after it, is a completion. The first value after app start or after an account switch is not a change: nothing is compared before the first sync cycle of the session has read the files, because the account on disk can be a day old. A state that says nothing (no Slayer section; "Boss" without its boss) is no value: the task before it stays the one the next known task is compared with.
- **Within seconds.** While a RuneLite window is open the exporter's files are looked at every five seconds, between the sync cycles (base §5.3). A file is read only when its size or its modification time changed, and one that could not be read is tried again five seconds later. Without a RuneLite window they are read by the sync cycle alone, every 20 seconds.
- **Banner.** On a task change the app shows a banner in every view with `SLAYER_TASK_CHANGED` and an "Open setup" button. When the task came from the RuneLite config rather than the exporter, the banner also carries `SLAYER_LAG`. On completion it shows `SLAYER_TASK_DONE` without navigating.
- **Setting.** "Open the Slayer view when my task changes" (`settings.slayerAutoOpen`), on by default. When on, a task change that came from the exporter switches the app's current view to the Slayer view; the exporter is a few seconds behind the game, so the switch happens while the user is at the Slayer master. A task change that came from the RuneLite config can arrive up to five minutes late, so it never switches the view: the banner with "Open setup" is shown and the view is left alone. The switch does not raise, focus or flash the window.
- **Event.** `slayer-task-changed` is sent to the renderer with the account, the kind of change (a new task, or a finished one), the new task, the previous task, whether the source can lag, whether the Slayer view is asked for, and the sentences to show. Every event is one line of the app's log, which names the kind, the source and whether the view was asked for, and neither the task nor the account.

## 12. Skilling

For a skill the app shows two things: a kit check built from three wiki pages, and the setups of the wiki's training guide for that skill, listed by the guide's own method headings. The app does not recommend a method.

### 12.1 Tools

From the wiki pages `Axe` and `Pickaxe`.

- **Tables.** On `Axe`, the wikitables under the headings "Standard axes", "Felling axes" and "Other axes" (23 rows). On `Pickaxe`, those under "Standard pickaxes" and "Other pickaxes" (17 rows).
- **Row.** The first cell is `{{plinkt|<item>}}`; the next is the skill level (Woodcutting or Mining); the next is the Attack level to wield it. Footnotes on a level cell are kept as notes (the Crystal axe's cell notes a quest and an Agility level).
- **Output.** `KIT_TOOL_BEST`: among tools found in the synced bank whose skill level is at or below the account's, the one with the highest skill level. `KIT_TOOL_NEXT`: the tool with the lowest skill level above that of the best found one; its sentence shows the level it needs and the account's level. `KIT_TOOL_NONE` when no tool is found.
- Other skills have no tool table in these three pages. Their tools appear only as individual items (§12.2).

### 12.2 Outfits and individual items

From the wiki page `Skilling equipment`.

- **"List of outfits"** (18 rows). A header cell `{{SCP|<Skill>}}`, possibly spanning several rows, gives the skill; `{{plinkt|<set page>|…}}` gives the set.
- **"Individual items"** (55 entries, 51 distinct items, 16 skills). The same header cells give the skill; each `{{plinkt|<item>}}` is one item.
- The effect and source columns are not copied into the app. Each line links to the item's wiki page.
- **Set pieces** are not on that page. `skilling-sets.json` lists them; the names are `equipment.json` names and were checked to exist on 2026-10-12.

| Set (wiki page) | Skill | Pieces |
| --- | --- | --- |
| Graceful outfit | Agility | Graceful hood, top, legs, gloves, boots, cape |
| Carpenter's outfit | Construction | Carpenter's helmet, shirt, trousers, boots |
| Farmer's outfit | Farming | Farmer's strawhat; Farmer's jacket or Farmer's shirt; Farmer's boro trousers; Farmer's boots |
| Pyromancer outfit | Firemaking | Pyromancer hood, garb, robe, boots |
| Angler's outfit | Fishing | Angler hat, top, waders, boots |
| Spirit angler's outfit | Fishing | Spirit angler headband, top, waders, boots |
| Guild hunter outfit | Hunter | Guild hunter headwear, top, legs, boots |
| Prospector kit | Mining | Prospector helmet, jacket, legs, boots |
| Prospector kit (golden) | Mining | Golden prospector helmet, jacket, legs, boots |
| Zealot's robes | Prayer | Zealot's helm, robe top, robe bottom, boots |
| Raiments of the Eye | Runecraft | Hat of the Eye, Robe top of the Eye, Robe bottoms of the Eye, Boots of the Eye |
| Smiths' Uniform | Smithing | Smiths tunic, trousers, boots; Smiths gloves or Smiths gloves (i) |
| Rogue equipment | Thieving | Rogue mask, top, trousers, gloves, boots |
| Lumberjack outfit | Woodcutting | Lumberjack hat, top, legs, boots |
| Forestry outfit | Woodcutting | Forestry hat, top, legs, boots |

Output: `KIT_OUTFIT` per set of the skill and `KIT_ITEM` per individual item. Skilling outfits are often kept in a player-owned house, which no data source sees; the wording "not found in your synced bank" covers that, and the Skilling view repeats it once at the top.

### 12.3 From skill to guide page

`Template:Training guides` is a navigation box. Each entry is `{{plink|<page>|pic=<Skill> icon|txt=<Skill>}}`. The group titled "Members' guides" has 23 entries: melee, Ranged, Magic, Defence, Prayer, Hitpoints, Crafting, Mining, Smithing, Fishing, Cooking, Firemaking, Woodcutting, Runecraft, Agility, Herblore, Thieving, Fletching, Slayer, Farming, Construction, Hunter, Sailing. The skill is read from `pic`. The entry with the picture "Attack style icon" serves Attack and Strength. The members' guides are used for every account mode.

### 12.4 Guide setups

A guide page is parsed with the parsers of §5 and paired by heading only.

- **Method heading.** A heading matching `^Levels?\s+(\d+)(/\d+)?\s*([–—-]\s*(\d+)(/\d+)?|\+)?\s*:\s*(.+)$` is a method with a level range and a name: "Levels 45–99: Granite" is minimum 45, maximum 99, method "Granite". A number after a slash is an alternative bound and is kept for display only. 199 of the 497 headings on the 23 guides match. 15 headings mention a level in another form ("Level 71+ Cure Me"); they are methods without a level range.
- **Variant.** Every `{{Equipment}}`, `{{Inventory}}`, `{{Rune pouch}}` and `{{Recommended equipment}}` under one method heading forms one variant, labelled with the heading text; a tab label inside the section is appended. `levelRange` is set from the heading.
- **Display.** Variants are listed in page order. Those whose minimum level is at or below the account's level come first; the others follow under "From a higher level" with the level shown. This is filtering by the guide's own headings, not a recommendation.
- **Rendering.** An `{{Equipment}}` is one item per slot without ranks, so it is shown as written with ticks in both modes. A `{{Recommended equipment}}` table (9 on the 23 guides) goes through §8. Inventories go through §10.
- **Coverage statement.** Every guide view starts with `GUIDE_COVERAGE`: the number of method headings and the number that have at least one setup template, or `GUIDE_NONE`. The guides are thin and uneven: across the 23 pages there are 30 `{{Equipment}}`, 28 `{{Inventory}}`, 9 `{{Rune pouch}}` and 9 `{{Recommended equipment}}` templates, and 10 guides have none at all (melee, Magic, Defence, Hitpoints, Crafting, Cooking, Herblore, Fletching, Construction, Sailing). The Fishing guide has 3 setups for 16 method headings.

The wiki also has gear tables for about 25 skilling and minigame activities on their own pages (for example `Wintertodt/Strategies`, `Tempoross/Strategies`, `Guardians of the Rift/Strategies`, `Volcanic Mine`, `Shooting Stars`). The count is a classification of page titles by hand. These are ordinary activities of kind `skilling`; `skilling-activities.json` maps each page to its skill so that the Skilling view can list them under the skill.

## 13. Boss list

### 13.1 Inputs

One `ReadinessResult` per row of `boss-keys.json`. It is built from:

- hard requirements: the Requirements column of the wiki page `Boss`, the quest gates of `Guide:Bossing Ladder`, and the Slayer level of the boss's `infobox_monster` rows, all expressed as base §9.1 requirements;
- soft requirements: the recommended levels of `Guide:Bossing Ladder`;
- the boss's default-variant setup in `bank` mode (§8), including its inventory;
- kill count and best time from the hiscores and the RuneLite config;
- Combat Achievement tasks (§13.6) and the wiki guide's GP rate (§13.7).

### 13.2 State

| State | Rule |
| --- | --- |
| `locked` | At least one hard requirement is `unmet`. |
| `unknown` | No hard requirement is `unmet` and at least one is `unknown`. |
| `caution` | Every hard requirement is `met` and the row has at least one caution (§13.3). |
| `ready` | Every hard requirement is `met` and there is no caution. |

`stateReason` is the first reason, in the order blockers, unknowns, cautions, that led to the state; for `ready` it is the first positive.

### 13.3 The four lists

- **`positives`** explain why the account is ready. One `REQ_MET` per met hard requirement (quests, levels, Slayer level, key items). `STAT_OK` when every recommended level is met. `GEAR_OK` when the default variant's weapon is a pick from the wiki's list. `EXPERIENCE` when the kill count is above 0. `CA_PROGRESS` when at least one task is done.
- **`blockers`** are the unmet hard requirements, one `REQ_MISSING` each, naming the quest, the level with the account's level, or the item. A requirement of the form "an active Slayer task for X" is a blocker while the account's task does not match.
- **`cautions`** name what could go wrong for an account that is allowed to try:
  - `STAT_SHORT` for each recommended level the account is below;
  - `GEAR_GAP` when the default variant's weapon is a `FILL_STAT` pick or empty;
  - `MISSING_REQUIRED` for each required or protective item that was not found for the variant the gear is judged by (§11.5 rows apply to bosses through their Slayer category or their boss task). It is the reason the setup of that variant shows among its blockers. In the list it is a caution also where the row is `required`: the boss can be tried, so the state is `caution` through it, never `locked`;
  - `SUPPLY_MISSING` when the variant's wiki inventory contains a cell of class `superAntifire`, `antifire`, `antivenom` or `antipoison` and neither that class nor an allowed fallback (§10.4) has a found member; and when the variant's wiki inventory contains a cell of class `food` or `prayerRestore`, or the wiki's placeholder for it, and no member of that class is found. Nothing is said about a class the inventory does not pack, and nothing for a variant without a wiki inventory: the sentence speaks of "the wiki's inventory". (The generic checklist of §10.5, which belongs to the Slayer stage, is what will speak for those.)
- **`unknowns`** are one `REQ_UNKNOWN` per hard requirement whose account data is missing, and `BANK_UNKNOWN` when there is no bank section. With an unknown bank the `gear` block is null and no gear or supply caution is produced.

Equipment the account lacks is always named as items. The list shows no DPS figure, no percentage of a reference setup and no kill-time estimate.

### 13.4 Order, search and filters

The main process sends the rows ordered by state (`ready`, `caution`, `unknown`, `locked`), then by ladder tier (Easy, Medium, Hard, Elite, Master, Grandmaster; bosses without a tier last), then by name. The view puts them in the order the user chose with a switch of three positions above the list. The choice is the setting `bossSort` (§17.3), so it holds for every account and is there again after a restart.

| Position | `bossSort` | Order | Headings |
| --- | --- | --- | --- |
| A-Z (the default) | `name` | By name. | None: one run of rows. |
| Difficulty | `tier` | By ladder tier, Easy to Grandmaster, bosses without a tier last; by name inside a tier. | The name of each tier that has a row; "No ladder tier" over the bosses without one. |
| Readiness | `state` | `ready`, `caution`, `locked`, `unknown`; by name inside a state. | "Not yet" between the `caution` and the `locked` rows. |

"By name" compares the names as English text without regard to case, accents or punctuation, and without a leading "The": "The Leviathan" stands under L and "K'ril Tsutsaroth" where "Kril" would. In every order every row is compact, as the user asked after the first test (2026-10-14: compact, scannable rows with the reasons on expand or on the page of the boss): one line with the name, the state, the ladder tier, the kill count, the gear filled with the picture of the weapon, the guide's rate and the buttons, the same for every state; a `ready` or `caution` row keeps the surface of a card. A row that is not `ready` says why on a second line (below). Everything else of the row (the lines of the boss, what speaks for it, what to mind, the recommended levels) is behind a control on the row, and in full on the page of the boss.

A search box stands above the list. Typing filters the rows at once: a boss is found when every word typed stands somewhere in its name, or at the start of a word of one of its short names. Case, accents and punctuation make no difference ("kril" finds K'ril Tsutsaroth, "tzkalzuk" finds TzKal-Zuk), and "the" in front of another word is not searched for. The short names are a table kept with the view (`src/renderer/views/bossSearch.js`): the abbreviations players use (cox, tob, toa, kq, kbd, dks, nm, pnm, cg, hmt, wt), the gods of the God Wars Dungeon (bandos, sara, arma, zammy) and a few groups (gwd, raids, dt2, wildy). The text in the box is view state: it is not stored, it belongs to no account, and it stays in the box, with the focus and the caret, when the list is loaded again behind it. Escape empties the box.

While something is searched for, "by name" is in two runs: first the rows the search begins a word of (a word of the name, the name read without its punctuation, or a word of a short name), then those it only finds in the middle of a word. So "sa" lists Commander Zilyana (Sara) and Sarachnis in front of Abyssal Sire, and the first letters typed lead to the names that begin with them. Nothing is left out by it, and under the tiers of the ladder and the states the same holds inside each of them.

The search box, the order switch and the filters are one bar that stays in sight while the rows scroll under it, with the count of the rows at its right end. A list that is written anew while it is scrolled down (a search, a filter) is shown from its first row. Ctrl+F, and "/" pressed outside a field, put the focus into the search box with its text selected; the box shows "Ctrl F" while it is empty and the focus is elsewhere.

Filters: state, ladder tier, and "no kills recorded". The search and the filters apply together. The bar says how many rows they leave ("12 of 71"). When they leave none the list says so; after a search that found nothing it offers "Clear search", which empties the box and puts the focus into it, ready for the next name. Choosing the order the list is in already does nothing.

Every row opens its boss, with a button that reads "Setup" where the wiki has a gear table and "Details" where it has none. The second line of a row that is not `ready` lists the reason of its state, then every blocker and every unknown, each sentence once, one after the other: one reason alone hid the others (Kraken showed the Slayer level and not the missing task). The page of a boss shows all four lists of §13.3 under their headings whether or not they hold anything and whether or not the boss has a setup; an empty list reads "None", on the line of its heading, and the empty lists stand side by side.

### 13.5 Experience

`kc` is the higher of the hiscores activity and the RuneLite kill count. When neither source has the boss, the line is `EXPERIENCE_NONE`; the wording "no kills recorded" is true whether the count is zero or below what the hiscores list. `pb` is the RuneLite best time.

### 13.6 Combat Achievements per boss

- **Account side.** The exporter's `combatAchievements.tiers[].tasks[]`, each `{ id, name, completed }`, present when the plugin's task-list option is on (§17.2).
- **Wiki side.** The `combat_achievement` bucket (base §6): 655 tasks with `name`, `tier` and `monster`.
- **Join.** By task name and tier, case-insensitively. The numeric ids are not used, because their equality between the two sources was not verified. `monster` is a wiki page title; `boss-keys.json` maps it to the boss.
- **Output.** `experience.ca = { done, total }` for the boss and the line `CA_PROGRESS`. Without the task list the field is null and nothing is shown.

The collection log is shown only as the hiscores total (`collections_logged`) on the Account view, with the sentence "The items in your collection log are not available from RuneLite files or the hiscores; only the total is shown."

### 13.7 GP per hour

`guide.gpPerHour` is the `value` of the money-making guide row that `boss-keys.json` names for the boss; with several rows, the highest. It is shown with `GP_GUIDE`, which says it is the wiki guide's rate with the guide's own setup. It is never scaled, never called expected income, and takes no part in the order of the list.

## 14. Upgrades

Upgrades ships in stage 3b. It ranks items to buy by how much higher they sit on the wiki's lists than what the account uses now.

### 14.1 The metric

For a candidate item X:

`B(X) = Σ over activities of w(slot) × ( q(X's position) − q(current pick) )`

- **Activities.** Every boss and Slayer-task activity whose hard requirements are met, each in its default variant. Skilling activities form a second, separate list with the same metric.
- **Position.** The best row and tier at which X appears in the first part of the cells of that slot.
- **`q` and `w`.** As in §8.2. The current pick counts its own `q`; a `FILL_STAT` pick counts 0.05 and an empty slot 0. Weights: weapon 3; feet and ring 0.75; the other worn slots 1.
- **N.** The number of activities where the difference is positive.

### 14.2 Candidates and guards

An item is a candidate when all of these hold:

1. It appears in a worn-slot list (not `special`, not `ammo`) of a default variant.
2. It resolves to a single item, not a group, and has a Grand Exchange price.
3. It is not found in the synced bank.
4. Its conditions are not `unmet` for that activity. Row 8 of the condition table keeps Wilderness weapons out of non-Wilderness lists.
5. It has a reviewed wear-requirement row and the account passes it (§14.5).
6. It improves at least two activities, or it is a weapon in row 1 or 2 of at least one.
7. Where the slot's current pick is a `FILL_STAT` pick, X counts for that activity only when it is in rows 1 to 3. A low-ranked listed item is not assumed to beat an unlisted item the account already has.

For ironman modes the list is shown without prices and without purchase wording (base §9.4).

### 14.3 Bands

Candidates are shown in price bands: under 100k, 100k to 1M, 1M to 10M, 10M to 100M, over 100M. Inside a band they are ordered by B, then N, then lower price. Items are never compared across bands and B is never divided by the price. Each band is split into "affordable now" (price at most the account's GP) and "save up for".

Each entry shows the item, its price, and the line `UPGRADE_IMPROVES` with N and up to three activities, each with its change ("K'ril Tsutsaroth, weapon: not on the list → wiki choice 3").

Why not "gain per gp": dividing by the price makes the cheapest items win regardless of use. With the mid-level test bank that metric's top entries were Bronze axe (40 gp), Monk's robe, Bronze pickaxe and Atlatl dart; the median price of its top 20 was 276 gp and 7 of the 20 were ammunition. Ranking by B alone gives the opposite failure (Soulreaper axe, Scythe of Vitur; median 47.7M). Banding keeps both kinds of advice and compares like with like.

Known limit: an item that is high only in a variant that is not the default earns nothing, even though buying it could change the default.

### 14.4 Sanity test

With frozen fixture data (the gear tables of the pages that list the Abyssal whip, and a price slice), and the mid-level bank of §18.2 without its Abyssal whip:

1. Abyssal whip is the first entry of its price band.
2. It is ahead of every item of that band whose slot is ring, feet or cape.
3. It improves at least 10 activities.
4. The median price of the first 10 entries of the "affordable now" list, bands taken from the top down, is above 100k.

In the measurement run the whip cost 801k, improved 15 activities, had B = 15.9 and was first in the 100k to 1M band. The 10M to 100M band was led by Osmumten's fang (17.0M, 19 activities).

### 14.5 Wear-requirement rows

`wear-requirements.json` (base §8) is built in stage 3b by a dev script and reviewed by hand before it ships.

- **Scope.** Every tradeable single item in a worn-slot list of a boss or Slayer-task page: 520 names on 2026-10-12.
- **Extraction.** Lead sections fetched 50 titles per request (`rvsection=0`, about 11 requests), then phrases of the kind "requires an Attack level of 70 to wield" and "requiring 75 Magic to equip" turned into base §9.1 requirements. The script stores the sentence it used.
- **Row.** `{ itemIds, requires, sourceUrl, sentence, reviewed }`. Only rows with `reviewed: true` are read by the app.
- **Use.** In `bank` mode a reviewed row the account fails gives `SKIP_CANT_WEAR`. In Upgrades a candidate without a reviewed row is hidden, and the view states how many were hidden for that reason.
- Before stage 3b the table is empty. Bank setups then show `WEAR_NOT_CHECKED` once per setup, and the "I can't use this" switch on every picked item lets the user remove an item for good.

## 15. Progress integration

Every entry of "Next steps" has a "What do I need" panel. The mode switch of §16.1 applies inside it.

| Step type | The panel shows | Source |
| --- | --- | --- |
| Quest | Requirements with met or missing marks. The quest's required items: each bullet of the wiki list as a line of text; item links in the line get a tick and have/need, where a leading whole number is the need and otherwise 1. Links that are not items ("pickaxe", a diary name) stay text. The enemies to defeat, as text, each linked to its boss setup when the catalogue has it. | Bucket `quest`: `requirements`, `items_required`, `enemies_to_defeat`; item index |
| Diary tier | The tier's skill and quest requirements with marks, and a link to the diary page. Items needed for single tasks are not listed. | Diary pages (base §6) |
| Combat Achievement tier | Points needed and held. With the exporter's task list: the bosses that still have open tasks in that tier, each linking to its setup. | Exporter; bucket `combat_achievement` |
| Unlock | The requirement tree of the milestone with marks; any boss or item in it links to its setup or to its price. | `milestones.json` |
| Boss to learn | The boss's readiness row (§13) and its setup (§8). | Sections 8 and 13 |
| Boss to farm | The same, plus the `GP_GUIDE` line. | Sections 8 and 13; bucket `money_making_guide` |
| Slayer | The current task's setup (§11). This step is pinned to the top of "Do now" while a task is active and is not scored. | Section 11 |
| Skill ("Train X to N", derived from another step's missing requirement) | The kit check for X, the guide setups whose level range includes the account's level, and the wiki-tabled skilling activities for X. | Section 12 |
| Gear upgrade | The item, its price, the activities it improves with the row change, and its wear requirement. | Section 14 |

The quest row was checked on one quest (`Dragon Slayer II`): 20 bullets, each a short phrase with lower-case links such as "8 [[oak plank]]s" and "A [[pickaxe]]". Page titles differ from links only in the case of the first letter, which the index lookup already ignores.

### 15.1 As built (stage 3b part 1)

The panels are built by `goalPanel(goal, catalogue, ctx)` of `src/shared/progress/panels.js` (plan `docs/superpowers/plans/2026-10-15-gearscape-stage-3b1-progress.md`, D14 and 5.7), one per goal type of that plan; every sentence is a code of §9.11. A goal's page is the page of the Next steps view (and of a quest or a diary tier in Quests & Diaries), with its line, why it stands where it does, what it leads to and its rewards above the panel. The mode switch of §16.1 applies to the setup panel a boss goal and the Slayer task show.

| Step type | The panel as built |
| --- | --- |
| Quest | Its requirement leaves with their marks and notes (`REQ_BOOSTABLE`, `REQ_TO_START`, the keys of those needed to start in `toStart`). The items: every bullet of `items_required` as a line; each item link resolved through the wiki item index without the group table (a link to a page of many items, "Pickaxe", "Axe", "Nail", or to a spell, a skill or a diary, is no item); the line is marked by the first item it links, the item it names, and each item link carries its own mark besides (the others are alternatives, the means to make it or what the wiki says does not work, as the line's words say). The mark: found (at least the need), partial (some), not found only where bank, inventory and worn items are all known, else not known (`QUEST_ITEM`; `QUEST_ITEM_TEXT` for a line without an item). The need is the whole number right in front of the link, else 1. The enemies (`QUEST_ENEMY`), each with the key of the boss list's row its link names. Its start (`QUEST_START`), its rewards (`GOAL_REWARDS`), its place in the Optimal quest guide (`QUEST_GUIDE`, `QUEST_NOT_IN_GUIDE`, nothing for a quest with parts), `QUEST_LENGTH`, and `QUEST_IRONMAN` for the ironman modes. Getting there of a quest's start is not built. |
| Diary tier | Its requirement leaves with their marks, `DIARY_LEVELS_NOTE` beside a level the tier's task table does not name; `DIARY_PREVIOUS` where an earlier tier of the area is not done (only tiers the sync says are not done); every reward bullet (`DIARY_REWARD`), those that matter first: a link names a milestone whose own requirement names this tier (`DIARY_REWARD_MILESTONE`) or an item method of `transports.json` (`DIARY_REWARD_TRAVEL`); the way to the diary page. |
| Combat Achievement tier | The points held and still needed; with the exporter's task list the bosses that have open tasks of the tier (ready first, then caution, then the others), each with its state, its activity (the way to its setup), how many tasks are open and their points; without it every boss with tasks of the tier, the open ones not known, and `CA_TASKS_OFF`. |
| Unlock | The requirement leaves of the milestone with their marks; how the account has it (`MILESTONE_HAVE`: found, what gives it done, a Slayer reward bought, marked), `GOAL_STATE_UNKNOWN` of the kind `unlock` where that is not known, nothing where it is known not to; the bosses of its kill leaves that are rows of the boss list, with their activity; its items, each with the least price of its items. |
| Boss to learn, boss to farm | The row of the boss list and its activity id: the view asks `setup.get` and `travel.get` for it, as the Bosses view does, and draws the setup panel and the Getting there card. |
| Slayer | The activity the Slayer view shows for the task (its stored choice, else the one it opens on); the view asks for its setup and Getting there card. |
| Skill | The skill, the level, the account's level, the experience still needed where it is known, and the goals the level completes. The kit check, the guide setups and the skilling activities wait for the Skilling view (stage 3b part 2). |
| Gear upgrade | Not built (stage 3b part 2). |

## 16. UI behaviour

### 16.1 The mode switch

Every setup panel has one switch with two positions: "From my bank" and "Recommended (wiki)". Its state is `settings.setupMode` (`'bank'` or `'recommended'`), stored in the settings file. It is global: changing it in one view changes it everywhere, for every account, and it survives restarts. The default is `'bank'`. When the bank is unknown, bank mode shows `BANK_UNKNOWN` and a button that switches to the Recommended view.

### 16.2 Variant tabs

Above a setup is a strip of the activity's variants with their wiki labels, in wiki order. The default carries a mark. Variants with a failed requirement and special-purpose variants come last and carry a mark saying which. Generic Slayer variants carry "wiki general". Choosing a tab stores the choice (§8.2). Below the setup, "Other wiki setups on this page" lists the unpaired inventories and example loadouts (§5.7).

**Set tabs in the strip** (the set alternative plan, D18, D22, D31 and its 5.5; §22). In "From my bank", with a known bank and no risk profile, the setup view's `variants` are the summaries of the activity's variants followed by the set tabs the call offers (`setTabsOf()`), each a summary of its own (`kind: 'set'` or `'switches'`, source `gearscape`, never the default). The strip stands each tab right after its table, under "More setups" (`stripOrder()` and `inMore()` of `strip.js`). A tab is opened and stored by its id like a variant (the IPC takes any variant id up to 200 characters): `chosen.variantId` is then the tab's id, and `chosen.by` is `'user'` for a stored tab and `'asked'` for one opened without being stored, never `'default'`. In "Recommended", which shows no tab, a tab id opens its table. A tab id that the call does not offer is no request: the stored choice or the default opens instead. Each setup, and the inventories below it, is kept under the id of the setup on screen (the tab's, else the variant's), so a tab and its table never share the stand-ins of their inventories. Every setup of bank mode is built with the tabs of its call, so a table names its own (`SET_OFFERED`). The engines' self-check builds every tab a call offers, and the inventories below it with what the tab wears and carries.

### 16.3 Slot rows in "From my bank"

Each of the 11 worn slots is one row: icon, item name, and the primary reason sentence. Warnings are always visible on the row. Expanding the row shows, in this order: details, the passed-over items with their reasons (at most three), the alternative, the switch items, and the switch "I can't use this", which adds the picked item to `account.manual.unusable` and rebuilds the setup. Special-attack weapons are listed under the grid as "Carry".

### 16.4 Slot rows in "Recommended (wiki)"

Each slot shows the wiki rows as in §8.7. Nothing is collapsed except long notes.

### 16.5 Inventory

The inventory is drawn as the wiki's 4 by 7 grid in wiki order. Each cell shows the item icon (the chosen substitute's icon when one was chosen), a status mark (found, partly found, other dose, substitute, placeholder, not found, not matched) and, on hover or expand, the reason sentence. Above the inventories of a setup, once: the required-item lines (§10.3). Under each grid: one aggregated line per item with have and need, and the rune pouch lines. The generic checklist (§10.5) is drawn as a list under its heading, never as a grid.

**No inventory of the page is out of sight.** The inventories and example loadouts that §5.7 pairs with a variant are shown with it. Below them, under a plain heading, stand the inventories of the page that are not the variant's own, each in full and annotated like the variant's, one under the other, none folded away or put behind a tab:

- the inventories that fit no gear table and belong to no loadout, always;
- for a variant that has no inventory of its own, the inventories of the wiki's example loadouts, each under "Wiki example: {label of the example}" (and the inventory's own name where it differs). All four gear tables of `Zulrah/Strategies` are such variants: the page packs its five inventories with five example loadouts, and before this rule a player who opened Zulrah saw no inventory at all.

The heading is "Inventories on this wiki page" where the variant has none of its own and "Other inventories on this wiki page" where it has. A variant that has an inventory does not repeat those of the examples: they stand in the strip as "wiki example" and open with one click. These inventories are annotated as inventories of no variant. In bank mode a gear switch of theirs that the bank lacks takes its stand-in (§10.3) from the setup on screen, which is what the player brings the inventory with: what it wears and carries is taken (the set alternative plan, D9). So the inventories below two setups of one page can differ, and the app keeps them per setup. (As first written nothing of a table's special-attack list stood in for a cell of these inventories, which left the Abyssal Sire's only inventory blind to the bank.)

The paragraphs above describe "Recommended (wiki)", which shows everything the wiki wrote with its found and not-found marks. **"From my bank" shows only what the synced bank holds** (ruling of 2026-10-14, §10.6, and its refinement of the same day, after the user found red crosses under "Inventories on this wiki page › Inventory recommendations › Melee and ranged" in bank mode):

- **Its own inventory.** Where the variant has an inventory of its own, only that one is drawn, found-only, with its tabs where it has several and the folded line of what was not found under it. The page's other inventories are not drawn.
- **None of its own.** Where the variant has none, bank mode still gives the player an inventory from the bank: the page's inventories that Recommended shows under "Inventories on this wiki page", in the same order, under the same heading and labels, each found-only with its own folded line ("N items from the wiki's inventory were not found in your synced bank"), its pouch with the runes found alone. GearScape's default list stands where neither the variant nor the page has an inventory, as in Recommended.
- **No wiki example loadout**, neither in the place of the equipment (a wiki example chosen as the setup draws its inventory alone) nor below it, where Recommended folds them under "Wiki examples (N)".
- **One line**, `SHOWN_IN_RECOMMENDED`, quiet, below the setup, says what was left to the other position of the switch: the example loadouts, the other inventories, or both. None where nothing was left out.
- **While the bank is not known** nothing of the wiki's inventories and examples is drawn: nothing can be shown as found. `BANK_UNKNOWN` stands above with the button to the Recommended view, and no line repeats it.
- **No not-found mark anywhere**: not on a cell, a rune, a pouch, a card or a line of the full list, and not in the key. The list presentation follows the same rules as the panel: its lines under a grid name the found items alone, a substitute by the item that stands in and without a count (the count was that of the wiki's item, 0), and what was not found is in the folded line.
- The equipment is as it was (§16.3): found items alone. The sentences of a slot still name the wiki's better choices that were not found, as the reason of the pick (`WIKI_RANK`, the passed-over items); what the task asks the player to bring stays above in both modes, with its blocker (§10.3, §11.5): it is a requirement, not a recommendation. In bank mode a line of an item that was not found draws no item (refinement of 2026-10-15): no picture, no cross and no count, only its words, `KIT_ITEM` with `found: false` ("Rock hammer: not found in your synced bank.") before what it is needed for. Recommended draws it with its icon and its mark of not found.

**The grid of "Void with switches"** (the set alternative plan, D25, D26 and D28; §22). Its first inventory is the wiki's own switching grid, filled from the bank as every grid is (§10.3), and laid out anew in its 28 slots:
- a cell whose item the tab wears with every held copy (Barrows' Elite void top, robe and gloves) is dropped: it stands on the doll, and in no cell, line or folded list;
- the switches GearScape adds (the weapon of a carried class the grid lacks, its ammunition, its shield) stand first, as cells of their own with the status `switch` and `INV_SWITCH_STYLE`, then the wiki's cells in wiki order;
- where more than 28 remain, the wiki's cells give up their slots in this order, each from the last up: its empty slots, the cells "From my bank" draws empty, the later copies of an item the grid holds more than once, the cells of consumables; no other wiki cell (the rune pouch, a teleport, jewellery) is ever pushed, and where the switches still do not fit, the last of them go below the grid themselves. What is pushed stands below the grid, as every grid's overflow does, and `SWITCHES_OVERFLOW` says how many.

Below it stand the page's inventories that fit no gear table and belong to no loadout, as below a variant with an inventory of its own, and no default list.

The panel is the same for a boss and a Slayer task (`components/setupPanel.js`), so this holds for both, in the panel of the wiki (`setupDoll.js`) and in the list.

### 16.6 Setup-level notes

Above the slots, in this order: blockers (`BANK_UNKNOWN`, `MISSING_REQUIRED`); the variant reason; for a Slayer task what the task says about the setup (`VARIANT_GENERIC` or `SLAYER_UNKNOWN_TASK`, then `WILDERNESS_TASK`, then `TASK_ATTRIBUTE`) and what its required-items rows ask for where no slot and no line says it (`REQUIRED_NOTE`, in table order); `VARIANT_REQUIRES`; `ON_TASK` or `ON_TASK_UNKNOWN` with its switch; `WEAR_NOT_CHECKED` (bank mode); `MULTI_STYLE` and `LABEL_MISMATCH`; `BANK_AGE`; and a source line "From the wiki page {page}, tab {label}, read {date}" that opens the page through `openExternal`. `PAGE_STALE` and `CROSSCHECK_MISMATCH` replace the source line when they apply.

### 16.7 Preload API additions

| Call | Returns |
| --- | --- |
| `setup.get(activityId, variantId?, options?)` | the activity's variant list with labels, marks and coverage, and the `SetupResult` for the chosen or default variant in the current mode. `activityId` is `boss:<key>`, `slayer:<category>`, `slayer:unknown` or `monster:<slug>` (§4). `options.onTask` is the switch "I am on a Slayer task for this boss" and counts for a boss alone; `options.monster` is the wiki page of the monster picked for a Slayer task (§11.3) and counts only when it is a monster of that task |
| `setup.choose(activityId, variantId, accountId)` | stores the variant choice for the account `accountId`, when that is the active account; `false` and no change when it is not |
| `slayer.get()` | the current task, its tier, the activity id, the setups it offers with the one to show, its monsters, and the task card data |
| `slayer.choose(choice, accountId)` | stores which setup of the current task is shown (§17.3): `'generic'` for the task's own, or the id of an activity the task offers. Applies to the account `accountId` when that is the active account and its task offers the choice; `false` and no change otherwise |
| `skilling.list()` / `skilling.get(skill)` | skills with kit summary; kit check, guide variants and coverage for one skill |
| `bosses.list()` | `ReadinessResult[]` (replaces the base shape) |
| `account.setManual(patch, accountId)` | also accepts `unusable`, `variantChoice` and `slayerVariant`; applies the patch to the account `accountId` when that is the active account, and answers `null` without a change when it is not. A patch that holds `unlocks` is refused (Getting there): the marks change through `account.setUnlock` alone. A patch that holds `quests` is refused too (stage 3b part 1): the states of quests set by hand change through `account.setQuest` alone |
| `account.setUnlock(id, have, accountId)` | Getting there: stores one mark of "I have this" (`have` true) or takes it back (`have` null) in `manual.unlocks` of the account `accountId`, when that is the active account; answers its `manual.unlocks` after the change, or `null` without a change when it is not. `id` is `travel:` and what is marked, with `@` and the key of a place for a mark kept per place (§17.3), or, for progress (plan `docs/superpowers/plans/2026-10-15-gearscape-stage-3b1-progress.md`, D8 and D10), `progress:milestone:<milestone id>`, `progress:manual:<slug of the requirement's words>`, `progress:diary:<area slug>:<tier>` or `progress:ca:<tier slug>`, the last two answering only where the sync has no diaries or Combat Achievements; an account keeps at most 500 marks. Nothing stores `false` |
| `account.setQuest(name, state, accountId)` | Stage 3b part 1 (D10): stores the state of one quest set by hand (`'NOT_STARTED'`, `'IN_PROGRESS'` or `'FINISHED'`) or takes it back (`null`) in `manual.quests` of the account `accountId`, when that is the active account and `name` is the game's name of a quest of the `quests` dataset that has no parts (Recipe for Disaster takes its state from its ten parts); answers its `manual.quests` after the change, or `null` without a change otherwise. A name is 1 to 120 characters without a control character; an account keeps at most 400 such states. A synced state always outranks one set by hand |
| `progress.next()` | Stage 3b part 1 (5.9 of its plan): the `NextStepsView` of the active account: the pinned Slayer task, the goals in the groups Do now, Almost there, Longer term and State not known, the ids of the first ten, `GOAL_ORDER`, the notes (`QUEST_STATES_UNKNOWN`, `DIARY_UNKNOWN`, `CA_UNKNOWN`, `GOAL_NONE`), where the quests, diaries and Combat Achievements came from, the counts of the groups and the datasets missing; `null` without an active account. Worked out again only when something a goal reads changes |
| `progress.goal(goalId)` | the `GoalDetail` of one goal of the active account: the goal's row and its "What do I need" panel (§15.1); `goalId` is `quest:`, `diary:`, `ca:`, `unlock:`, `learn:`, `farm:` or `skill:` and a slug, or `slayer:current`. A goal the account has done still has its page; `null` for an id no goal has |
| `progress.quests()` / `progress.diaries()` / `progress.combat()` | the three tabs of Quests & Diaries for the active account: the `QuestsView`, `DiariesView` and `CombatView` of the plan's 5.7; `null` without an active account |
| `travel.get(activityId, options?)` | Getting there: the `TravelView` (§4) of a boss (`boss:<key>`) or a Slayer task (`slayer:<category>`) for the active account; `options.monster` is the wiki page of the monster picked for the task and counts only when it is a monster of that task. `slayer:unknown` and `monster:<slug>` are refused. It does not wait for the first copy of the travel pages: until it arrives, the view names the dataset as missing |
| `slayer.get()` (Getting there) | also `travelHint`: the one quiet line of the task strip, `ROUTE_HINT` of the task's first place with a suggested way, or `null` |
| `settings.set(patch)` | also accepts `setupMode` and `slayerAutoOpen` |
| `settings.set({ bossSort })` | the order of the boss list, one of `name`, `tier` and `state` (§13.4, §17.3) |
| `on('slayer-task-changed', cb)` | the account id, `kind` (`'new'` or `'done'`), the new task (its name and amount; none for a finished task), the previous task, `canLag`, `open` (the Slayer view is asked for) and the sentences to show (§11.8) |

### 16.8 Slayer banner and setting

As §11.8. The setting is in Settings under "Slayer". The banner stays until dismissed or until the Slayer view is opened.

### 16.9 Getting there

Where a boss or a Slayer task is and the ways there for the account on screen (plan `docs/superpowers/plans/2026-10-15-gearscape-getting-there.md`, D19; the sentences are those of §9.9; the look is look and motion §11).

- **Where.** One card "Getting there" on the page of a boss, below the card of its kill count and lists and above the setup, and in the Slayer view below the task card and above the setup. The Bosses view asks `travel.get('boss:<key>')` beside `setup.get` for the open boss; the Slayer view asks `travel.get(task.activityId, { monster })` beside the setup for a task with an activity (a boss task: the boss, D23; a task GearScape has no data for, `slayer:unknown`, is never asked), with the monster picked in the row "Killing". Each call has its own try: one that throws leaves the other, and the card then holds one notice. An answer for another account, another boss or another task is not drawn.
- **A place** is one row: its name (opens its wiki page), the facts of its row of the task table, its access lines and the notes GearScape does not read (`PLACE_NOTE`), then its route. A route GearScape has none of says why (`ROUTE_NO_SECTION`, `ROUTE_PAGE_NOT_HELD`, `ROUTE_NO_PAGE`); while the travel pages have not arrived a place has no route and the card's notice names the dataset.
- **The suggestion** (`ROUTE_SUGGESTED`): the first way in the wiki's order the account can use, named by the methods of each step it can use, with their lines, the reason, and the way's own words (`ROUTE_WIKI`). Without one, `ROUTE_NONE_OPEN`.
- **Other ways (N)** opens, per place, the section's opening words and closing notes, every other way that is open, not known or not checked in the wiki's order with its status word and why it is not checked, and the source of the route. "I have this" stands beside an unlock that is not marked and "Undo" beside one that is, wherever a method is drawn: they call `account.setUnlock(id, true | null, accountId)` with an id of an unlock of the view on screen and the view's account, then show the view again. Nothing stores `false`.
- **Folds.** The ways that need an unlock (`ROUTE_LOCKED`, fold `routeLocked`, one choice for every place), the places the account cannot enter (`PLACE_LOCKED`, fold `placesLocked`, without their routes) and a Konar task's other places (`PLACE_ELSEWHERE`, fold `placesElsewhere`). A grouped task stands under the monsters' names, "The whole task" first.
- **The Dashboard**: the task's line shows `SlayerView.travelHint` (`ROUTE_HINT`) quietly after its facts; nothing without one.
- No time, distance or rank of GearScape's own is shown anywhere in the card.

## 17. Changes required in stage 1 code

### 17.1 `slayer` section

Value today: `{ task, amount, initialAmount, location, points, streak }`. Add:

| Field | Type | From the exporter | From the RuneLite config |
| --- | --- | --- | --- |
| `bossName` | string or null | `slayer.currentTask.bossName` | null |
| `master` | string or null | `slayer.currentTask.assignedMasterName` | null |
| `unlocks` | `{ [key]: boolean }` or null | `slayer.unlocks`, each value true when non-zero | null |
| `autoKill` | `{ desertLizards, gargoyles, rockslugs, zygomites: boolean }` or null | `slayer.autoKill`, each value true when non-zero | null |

`null` means not known, as everywhere in the account model. The reason for `bossName`: the exporter resolves `currentTask.name` from the task id and the boss from a separate id, so a boss task very likely arrives with the name "Boss" and the boss only in `bossName`, while the RuneLite config stores the boss's own name as the task. This was read from the plugin's source and not observed in a live file; §11.2 handles both forms.

### 17.2 `ca` section

Value today: `{ tiers: [{ name, completed, total }] }`. Each tier gains an optional `tasks: [{ id: number, name: string, completed: boolean }]`, copied from the exporter when present.

### 17.3 `manual` and settings

- `account.manual.unusable: [itemId]` — items the user marked "I can't use this".
- `account.manual.variantChoice: { [activityId]: variantId }`.
- `account.manual.slayerVariant: { [task key]: 'generic' | activityId }` — the choice between a task's own setup and one of its bosses or special monsters (§11.3): `'generic'`, or the id of the chosen activity (`boss:<key>`, `monster:<slug>`). The task key of a category is the category in lower case. The variant inside the chosen activity is `variantChoice[activityId]`, as for every boss.
- `account.manual.unlocks: { [id]: true }` — the marks of "I have this" of Getting there, which `evaluateReq` reads for an `unlock` requirement. An id is `travel:` and what is marked, with `@` and the key of a place for a mark kept per place (`travel:poh:portal@barrows`, `travel:poh:jewellery-box`, `travel:ring-of-shadows:stranglewood`, `travel:partial:fairytale-ii-cure-a-queen`): lower-case letters, digits, space and `: ' ( ) , . & -` only, at most 200 characters. They are written one at a time by `account.setUnlock` (§16.7), which stores `true` or removes the key and keeps at most 500 of them; `account.setManual` no longer takes `unlocks`. A file of stage 2a may still hold other keys or `false`; they are read as they are.
- `settings.setupMode: 'bank' | 'recommended'`, default `'bank'`.
- `settings.slayerAutoOpen: boolean`, default `true`.
- `settings.bossSort: 'name' | 'tier' | 'state'`, default `'name'`: the order of the boss list (§13.4).

### 17.4 Owned pool

The stage 1 pool groups equipment into families and only counts everything else. Add `ownedCounts(account) → Map<itemId, quantity>` over every valid entry of the bank, inventory, equipment and storage sections and the manual list, with nothing dropped for not being equipment. Inventory matching, required items and the readiness supply check read it.

### 17.5 `storage` section

Add a section `storage: { items: [{ id, qty }] }` from the exporter containers `seedVault`, `lootingBag`, `seedBox`, `tackleBox`, `forestryKit` and `huntsmansKit`, taking each container whose `loaded` is true. It is part of the owned pool. It reduces false "not found" lines for skilling gear.

### 17.6 Datasets

- `recommended_equipment`: one request with `limit(5000)`.
- `infobox_monster`: the select list of §3.5.
- The hiscores activity `collections_logged` is kept under `activities`.

## 18. Testing

### 18.1 Golden pages

Fixtures are the wikitext and the bucket rows of each page, stored as fetched on one date under `test/fixtures/setup/`. Each page must prove the stated behaviour.

| Page | What the test must prove |
| --- | --- |
| `Fortis Colosseum/Strategies` | Separator precedence in cells that mix `/`, `>`, `+` and `&` (21 such cells); 16–17 multi-part cells per table; `multiStyle` is set and switch items are listed. |
| `Dagannoth Kings/Strategies` | `+` without a space before it; tab label ("Tribrid (Solo)") differing from style ("Tribrid (All Kings)"); four inventories whose labels match no table end up in `extras`. |
| `Inferno/Strategies` | An ammo cell holding a group name and a weapon-slot dart: the dart is `slotOk: false` and is never picked as ammunition. |
| `Chambers of Xeric/Strategies` | 15 tables of which 12 have no tab; labels come from `style`; footnotes attach to the right item in "Bandos godsword + Elder maul > Dragon warhammer"; an inventory key 29 does not throw; untabbed inventories go to `extras`. |
| `Doom of Mokhaiotl/Strategies` | Three tables with a `2h` list; items in the wrong slot ("Eye of Ayak" in a shield list) and non-items ("Autocast#Arceuus_spellbook") are never picked. |
| `Zulrah/Strategies` | No `{{Inventory}}`; five `{{Loadout}}` templates parse into loadouts with inventory and runes; "Magic (Diary kill)" is marked `special`; with the mid bank the default variant is "Ranged"; the Slayer helmet (i), row 1 of the head slot in three tabs, is skipped off task and picked on a Zulrah boss task. |
| `Vorkath/Strategies` | The label hint: with the mid bank the weapon is Rune crossbow, the shield Anti-dragon shield and the ammunition Ruby bolts (e), with Toxic blowpipe as the alternative; inventories pair through the `style` parameter; `{{Cheap food}}` and `{{Cheap prayer}}` cells become placeholders; with the late bank the set decision of §8.3 step 2 runs on the Void pieces listed in head, body, legs and hands; in the "Melee" tab "Torva full helm / Slayer helmet (i)" are equal alternatives in row 1. |
| `Slayer task/Trolls` | Two tables with the same `style` get different variant ids and labels. |
| `One-defence pure` | Parallel `weapon`, `2h` and `shield` lists; an HTML comment in the wikitext does not shift cells. |
| `Free-to-play Melee training` | A `style` containing a link; a cell with lead text and inline requirement annotations; the group "Rune god armour" resolves by slot. |
| `K'ril Tsutsaroth/Strategies` | A sixth row is read; alternatives separated only by a line break are equal; with the mid bank no listed weapon is found in any tab, the default variant is "Melee" and the weapon is a `FILL_STAT` pick. |
| `Yama/Strategies` | Two gear tables in one tab become two variants sharing the tab's inventories; 13 inventories for 3 tables are distributed without loss. |
| `Abyssal Sire/Strategies` | The thirteenth (the set alternative plan, task 1). Eight tables, all special, none with an inventory of its own; the page's one inventory "Melee and ranged" belongs to no variant (an extra). In "From my bank" its gear switches that the bank lacks (Scorching bow, Blood ancient sceptre, Burning claws, Ava's assembler) take a stand-in from the tables that name them, of the wiki item's own class, on each of the eight tables; Bracelet of slaughter and Dramen staff, which no table names, take none. "Recommended" is classed ranged by its Scorching bow and wears a Fire cape: its cape never stands in for the Ava's assembler. |

### 18.2 Synthetic banks

Three banks, defined by name and resolved to ids by the fixture builder. Equipment is written as the `equipment.json` name, with `#version` where a version must be chosen. Every name was checked to resolve on 2026-10-13. Arrows, bolts, darts and knives have quantity 2,000; other equipment 1.

**Early** (combat about 70, no Barrows, no Slayer helmet):

- Gear: Rune scimitar, Rune full helm, Rune platebody, Rune platelegs, Rune kiteshield, Rune boots, Amulet of power, Amulet of strength, Climbing boots, Leather gloves, Dragon dagger#Unpoisoned, Rune 2h sword, Maple shortbow, Magic shortbow, Green d'hide body, Green d'hide chaps, Green d'hide vambraces, Coif, Ava's attractor, Adamant arrow#Unpoisoned, Rune arrow#Unpoisoned, Iron knife#Unpoisoned, Staff of fire, Amulet of magic, Blue wizard hat, Blue wizard robe, Zamorak monk top, Zamorak monk bottom, Anti-dragon shield, Mirror shield, Earmuffs, Spiny helmet, Ring of recoil, Monk's robe top, Monk's robe, Bronze pickaxe, Steel pickaxe, Rune axe.
- Items: Lobster 150, Swordfish 60, Prayer potion(3) 6, Strength potion(4) 10, Attack potion(4) 8, Antipoison(4) 5, Energy potion(4) 12, Bag of salt 60, Tinderbox 1, Rope 2, Coins 350,000.

**Mid** (combat about 105; whip, blowpipe, Trident of the Seas, Barrows pieces, Slayer helmet (i); no raids gear). This is the bank behind every simulation number in this document.

- Gear: Abyssal whip, Dragon defender#Normal, Dragon scimitar, Dragon dagger#Poison++, Dharok's helm#Undamaged, Dharok's platebody#Undamaged, Dharok's platelegs#Undamaged, Dharok's greataxe#Undamaged, Helm of neitiznot, Fighter torso#Normal, Dragon platelegs, Barrows gloves, Dragon boots, Amulet of fury, Amulet of glory, Berserker ring, Fire cape#Normal, Verac's plateskirt#Undamaged, Proselyte sallet, Proselyte hauberk, Proselyte cuisse, Rune boots, Climbing boots, Combat bracelet, Rune kiteshield, Granite maul#Normal, Toxic blowpipe#Charged, Rune crossbow, Magic shortbow (i), Black d'hide body, Black d'hide chaps, Black d'hide vambraces, Ava's accumulator, Archers ring, Snakeskin boots, Karil's leathertop#Undamaged, Karil's leatherskirt#Undamaged, Broad bolts, Ruby bolts (e), Diamond bolts (e), Rune arrow#Unpoisoned, Amethyst arrow#Unpoisoned, Rune dart#Unpoisoned, Trident of the seas#Charged, Occult necklace, Ahrim's robetop#Undamaged, Ahrim's robeskirt#Undamaged, Ahrim's hood#Undamaged, Mystic boots, Seers ring, Saradomin cape, Unholy book, Iban's staff (u), Ancient staff, Slayer helmet (i), Salve amulet(ei), Anti-dragon shield, Mirror shield, Boots of stone, Ardougne cloak 2, Explorer's ring 2, Ring of recoil, Holy blessing.
- Items: Shark 200, Cooked karambwan 80, Prayer potion(4) 40, Prayer potion(3) 7, Super restore(4) 10, Super combat potion(4) 12, Ranging potion(4) 15, Extended antifire(4) 8, Antidote++(4) 6, Stamina potion(4) 20, Teleport to house 50, Rune pouch 1, Rock hammer 1, Coins 12,000,000.

**Late** (raids gear, full Void and crystal sets, bane weapons; proves row-1 picks, sets and conditions):

- Gear: Scythe of vitur#Charged, Twisted bow, Tumeken's shadow#Charged, Osmumten's fang, Ghrazi rapier, Torva full helm#Restored, Torva platebody#Restored, Torva platelegs#Restored, Masori mask (f), Masori body (f), Masori chaps (f), Ancestral hat, Ancestral robe top, Ancestral robe bottom, Infernal cape#Normal, Ava's assembler#Normal, Imbued saradomin cape#Normal, Amulet of torture, Necklace of anguish, Occult necklace, Ferocious gloves, Zaryte vambraces, Tormented bracelet, Primordial boots, Pegasian boots, Eternal boots, Ultor ring, Venator ring, Magus ring, Lightbearer, Ring of suffering (i)#Recoil, Avernic defender#Normal, Elidinis' ward (f), Dragonfire ward#Charged, Dragon hunter crossbow, Dragon hunter lance, Toxic blowpipe#Charged, Bow of faerdhinen#Charged, Crystal helm#Active, Crystal body#Active, Crystal legs#Active, Elite void top#Normal, Elite void robe#Normal, Void knight gloves#Normal, Void ranger helm#Normal, Void mage helm#Normal, Void melee helm#Normal, Slayer helmet (i), Salve amulet(ei), Dragon claws, Voidwaker, Dragon warhammer, Bandos godsword, Arclight#Charged, Emberlight, Rada's blessing 4, Dragon arrow#Unpoisoned, Ruby dragon bolts (e), Diamond dragon bolts (e), Sanguinesti staff#Charged, Kodai wand, Abyssal whip, Dragon pickaxe, Crystal axe#Active, Graceful hood, Graceful top, Graceful legs, Graceful gloves, Graceful boots, Graceful cape.
- Items: Anglerfish 400, Manta ray 300, Cooked karambwan 250, Saradomin brew(4) 120, Super restore(4) 150, Sanfew serum(4) 30, Divine super combat potion(4) 60, Divine ranging potion(4) 60, Extended super antifire(4) 25, Anti-venom+(4) 20, Stamina potion(4) 80, Teleport to house 400, Divine rune pouch 1, Book of the dead 1, Rock hammer 1, Coins 900,000,000.

Two further account states are tested with the mid bank: no bank section at all (every setup shows `BANK_UNKNOWN` and the Recommended view still renders), and no `slayer` section (`ON_TASK_UNKNOWN`, Slayer helmet skipped).

### 18.3 Invariants

Checked for every golden page, every variant and every bank, in `bank` mode:

1. Every picked item id is in the bank.
2. No shield is picked with a two-handed weapon.
3. Ammunition is of the kind the weapon takes, or the ammo slot holds a blessing or is empty.
4. No item with quantity 1 fills two slots.
5. Every slot has exactly one primary reason, and every reason code is in the catalogue with all its parameters present and non-empty.
6. No sentence contains "you do not own", "you don't own" or an unfilled `{param}`.
7. A Slayer helmet or Black mask is picked only when `onTask` is true, or a row of the required-items table locks it in.
8. A Void, crystal, Dharok or Shayzien (5) piece is picked only when its set is complete.
9. A broken item is never picked.
10. Inventory results keep 28 cells in wiki order; `have` never exceeds the bank quantity; a cell's `held` is a count from 0 to what the cell holds, 0 where nothing of it was found, and the cells drawn as one item hold together no more of it than the bank does; `notFound` lists once each item of which nothing was found or the bank fills no cell, and nothing of which a cell is filled, and a price there is a price or nothing (§10.6). A stand-in of a gear switch (§10.3) stands in bank mode alone, on a substitute, of one of its six kinds; its id is held and is the item the cell is drawn as; it is named by no cell of the grid, of the wiki item's class, and worn, carried (for a gear switch) or standing in for another cell no more often than it is held; its wiki item is in `notFound`, and a cell filled by it counts as nothing of the wiki's item found. A gear switch is never a substitute without one, and none is left empty where the setup's role book gives it one.
11. Building the same setup twice gives the same result.

What a Slayer task asks of a setup (§11.5) has rules of its own. They keep the numbers the stage plan gave them; 15, 16 and 19 are the rules of the required lines and the generic checklist (§10).

- **12.** For every worn row of the required-items table that applies and is not conditional, exactly one of these holds: the row locks, and its slot holds an item of the row with the reason `REQUIRED`; or an item of the row is found and the row does not lock, the slot carries no `REQUIRED`, and the row's note stands among the notes exactly when the pick is no item of the row; or nothing is found, the row's `MISSING_REQUIRED` stands once among the blockers and the slot carries no `REQUIRED`.
- **13.** A `REQUIRED` reason stands only on a slot a row locks, or on a weapon or ammunition a weapon row asks for, and names what that row is against. No slot carries one for a conditional row.
- **14.** With the shield locked by a row the weapon is not two-handed.
- **15.** Every inventory row of the required-items table that applies has exactly one required line (§10.3). A row with a found item: the line is `owned` with what the bank holds of it, and no `MISSING_REQUIRED` of the row stands. A row with items of which none is found: the line is `missing`, and the row's `MISSING_REQUIRED` stands once among the blockers. A reminder: neither a count nor a status, and no blocker. A row that waits for its monster or its place: the line is marked conditional, and no blocker. `INV_AUTOFINISH` stands exactly where the account is known to have the unlock.
- **16.** A setup has the generic checklist (§10.5) exactly when it shows no wiki inventory, its variant's own or another of the page, and is no skilling boss's. The heading of the checklist is `INV_GENERIC`; its lines are the classes of §10.5 in their order; a line that says what the bank holds carries `INV_CLASS_FOUND` with the first found member of its class, or `INV_CLASS_NONE` while none is held; and no line has a status or a need, which only a cell of the wiki's grid has.
- **17.** For a weapon row that is not conditional: the weapon is a weapon of the row for the class, and for a bow or crossbow the ammunition is the row's, of the kind the weapon takes; or the row's `MISSING_REQUIRED` stands among the blockers. Never both, never neither.
- **18.** For a set row that is not conditional: it locks, and every slot of the set holds its piece with `REQUIRED`; or it is complete and does not lock, and its note stands exactly when a slot of the set holds no piece of it; or it is not complete, and its `MISSING_REQUIRED` stands.
- **19.** For the row with two ways, when it is not conditional and the bank is known, by its state. `immune`: a required line with a member of `superAntifire`, no `INV_NEEDS_SHIELD`, no blocker of the row. `shield`: in `bank` mode the shield slot holds a shield of the row with `REQUIRED`; a line exactly when a member of `antifire` is found, and without the warning. `potionOnly`: a line with `INV_NEEDS_SHIELD`, and no blocker. `none`: the row's `MISSING_REQUIRED`, and no line. No setup carries `INV_NEEDS_SHIELD` on a required line while its shield slot holds a shield of the row.

The set alternative plan adds rules of its own for set tabs and "Void with switches" (§22), numbered after rule 19.

- **20.** A result with `tab` comes from a call without a risk profile, in `bank` mode, with a known bank; its `variantId` is its tab's id, its base the call's variant, its `tab.set` the set's label, and the tab is among `setTabsOf()` of the call. A call that asks for a set tab in bank mode with a known bank, on a table, gets one. A tab is never given `VARIANT_DEFAULT`.
- **21.** A set tab wears a found piece of every group of its set (the helm of the base's class; any helm for a class that is mixed or none), each with `SET_PIECE`; a set with a companion has it in the weapon slot; an enhancer a note of the table asks for stands in its slot; and the ammunition slot holds what the weapon fires (of its kind, never a blessing).
- **22.** "Void with switches": the call offers it on the table; it wears the gloves, a top, a robe and the helm of the class worn, each with `SET_PIECE`; its first inventory is the wiki grid of its plan, and its tab names the classes worn and carried, the helm and that grid. In that grid `dropped` is exactly the wiki cells whose item the tab wears with every held copy; the switches stand first and the wiki's cells after them in wiki order, and below the grid the pushed cells in grid order, the grid's own overflow, then the switches that do not fit, nothing missing and nothing added; a cell is pushed only where the 28 cannot hold everything, and only one drawn empty, a later copy or a consumable. Each switch is a held copy drawn as itself, holding its quantity, with `INV_SWITCH_STYLE`, in no more places with what the tab wears and carries than held, of a carried class: a weapon of its class only where the grid has no weapon switch of the class, an ammunition or a shield beside a weapon switch of its class. `SWITCHES_TAB` and `SET_NO_COMPARE` stand once; `SWITCHES_OVERFLOW` exactly where cells or switches go below the grid, with those counts; `SWITCH_MISSING` exactly for each carried class the tab carries no weapon for.
- **23.** Where the call carries the tabs it offers (`call.tabs`), a table's setup in `bank` mode carries one `SET_OFFERED` naming exactly its set tabs among them, and a `SKIP_SET_NOT_USED` names only one of those for its set; the table "Void with switches" is built on, and every table a switch of a class it carries could be built on, carry one `SWITCHES_OFFERED` naming it, and no other setup does; where the call does not carry its tabs, nothing says anything of a tab. A tab carries no `SET_OFFERED` and no `SWITCHES_OFFERED`.
- **24.** `VOID_NOT_LISTED` stands exactly where `call.tabs` is given, in `bank` mode with a known bank and without a risk profile, and `voidListedNowhere()` holds, naming the activity.

These rules are run over the Slayer activities of the fixtures as well. In `recommended` mode and with an unknown bank, where nothing is picked, they hold the blockers, the notes and the required lines against the rows: what is missing is a blocker, what is asked for a note or a line. A `VARIANT_DEFAULT` on a table that is first for the task alone (§11.6) is a violation as well.

In `recommended` mode: the rows equal the parsed table; a tick appears exactly on items found in the bank; no price total appears.

A setup taken to the Wilderness (a call with a risk profile) is held to the invariants of the Wilderness spec's section 7.9 as well (`docs/superpowers/specs/2026-10-15-gearscape-wilderness-risk-design.md`): ten for a setup picked by its rule, those of the switch off, the death table, the zone, the rows of Recommended and the inventory. They are lines of `checkSetup` beginning "risk", and run over every setup of the Wilderness fixtures for the four banks, in both modes and at the settings the rulings offer.

Parser checks on the full set of 155 pages run as a dev script against fresh data, not as unit tests: template and bucket row counts agree per page; the cell totals stay within 5% of 14,951 cells, 235 multi-part, 481 multi-tier, 2,981 multi-alternative; fewer than 1% of item mentions are unresolved.

### 18.4 Upgrade sanity test

As §14.4.

## 19. Stages

Each stage ends with passing tests, a working app and one commit.

**Stage 1 — Foundation.** As the base spec. Its plan was written before this amendment, so the changes of §17 are the first task of stage 2a rather than part of stage 1. Nothing in stage 1 depends on them.

**Stage 2a — Setups for bosses.**

- Datasets: gear-table page wikitext (§3.1), item index (§3.3), `infobox_monster` with the fields of §3.5, and the base spec's `recommended_equipment`, `Boss`, `Guide:Bossing Ladder`, `money_making_guide` and `combat_achievement`.
- `boss-keys.json` with the `slayerTaskName` column; `wiki-groups.json`; `item-conditions.json`; `variant-rules.json`; `powered-staff-order.json`; `consumable-classes.json`.
- The requirement model and evaluator of base §9.1.
- Parsers (§5), item resolution (§6), conditions (§7), selection in both modes (§8), reason catalogue (§9), inventory (§10).
- `onTask` for bosses from the synced Slayer section (§11.4), so that task-only items are right from the first boss setup.
- Boss list with readiness (§13), including Combat Achievements per boss and the guide rate.
- Views: Bosses (list and detail with the setup panel), the mode switch, Settings entry.
- Tests: golden pages, the three banks, invariants.
- Result: every boss in the catalogue shows a setup in both modes with reasons, and the boss list explains readiness.

**Stage 3a — Slayer.**

- Datasets: Slayer task list and pages (§3.2).
- `slayer-task-aliases.json`; `slayer-required-items.json` and its validation script.
- Task normalisation, tiers, the generic setup, boss-task routing, master and location handling.
- The generic checklist.
- Views: Slayer; Dashboard with the account header, the current-task card and the ready bosses from stage 2a.
- The task-change banner, the setting and the event.
- Result: any task the game can assign shows a setup or an honest "no data" state, and a new task brings the Slayer view up.

**Getting there** (after the bank-mode fix of §10.6 and before the Wilderness rule and stage 3b; plan `docs/superpowers/plans/2026-10-15-gearscape-getting-there.md`, built 2026-10-14 and 2026-10-15).

- Datasets: `travel-pages` (§3.8): the travel sections and `{{LocLine}}` templates of the place pages and monster pages of `travel-pages.json`, a list generated from the saved data. The strategy pages, the task pages and the page Boss come from the datasets of stages 2a and 3a.
- `transports.json`, the table of transport methods (one row per method the saved ways name, with destinations and fairy ring codes, each requirement backed by a quote of a saved page), and `validate-transports.mjs`.
- The readers of the wiki's ways (`sections.js`) and places (`places.js`), the Boss page's Location and Minigame columns, the quest state `partial` and an `unlock` with words; one sentence per requirement (`reqReason`) shared with the boss list.
- Routes held against the account: chains and choices decided on the methods (D3), the conditions that open a way (D4), the first open way in the wiki's order suggested (D5), four statuses (D6), places with their access and Konar's area (D13 to D17).
- `travel.get` and `account.setUnlock` ("I have this", per account); the old `account:setManual` no longer takes `unlocks`.
- Views: the card "Getting there" on the page of a boss and in the Slayer view, following the monster picked; the Dashboard's one quiet line (§16.9, look and motion §11).
- Tests: the readers, the table against its quotes, a golden table of ways worked out by hand (D28), the route pass of the dry run over every boss, every Slayer entry and every monster pick for the four banks, and the seeded smoke run, which opens the card on the page of a boss and in the Slayer view.
- Result: every boss and Slayer task says where it is and which of the wiki's ways the account can use now, folds what it cannot, and says "not known" where the sync cannot tell. Until the user answers question Q1 of that plan no page of a place is saved, every spell and the fairy rings are not checked (§20.2), and the app reads the travel pages from the wiki at its first start with a connection.

**Wilderness risk** (after Getting there and before stage 3b; Wilderness spec `docs/superpowers/specs/2026-10-15-gearscape-wilderness-risk-design.md`, plan `docs/superpowers/plans/2026-10-15-gearscape-wilderness-risk.md`, built 2026-10-15).

- Data: the column `wilderness` of `boss-keys.json` (ten bosses in the Wilderness, the King Black Dragon reached through it, checked against the page Boss, the category Wilderness and Krystilia's monster rows); the wiki's `value` of every item in the item index (§3.3), a copy without values refetched; `death-items.json`, what a player kill does to an item that cannot be traded, held to the saved pages "(broken)", "(l)" and Perdu, every name standing for its alias family.
- `risk.js`: what an item costs to lose, what the game compares it by and what is held against the limit; the risk profile of a call; the items the game keeps. The rule in the slot walk of `select.js` (W§5.6): the weapon never swapped, at most K items over the limit, chosen by the damage bonus they add, every other slot the best-ranked found item at the limit or less, or empty with what to buy; nothing lost for good worn.
- The setup says its figure, what the figure leaves out and the wiki's rules it rests on (the sentences of W§6, §9.10 of the catalogue); Recommended says what every alternative of a Wilderness table costs to lose (§8.7); an inventory its worth; `checkSetup` holds the invariants of W§7.9.
- Settings: the items kept (3, 4, 1, 0) and the limit (10,000 to 100,000 gp); the switch "Wilderness risk mode", on by default and remembered per activity, shows the setup GearScape picks anywhere else, with its own figure. The boss list marks a Wilderness boss and shows no figure.
- Tests: the values, the selection and the setup against the six Wilderness pages of the fixtures; the Wilderness pass of the dry run with a check of its own and a golden table of three setups of the design's simulation; the seeded smoke run, which opens a Wilderness boss in both modes and flips its switch.
- Result: a Wilderness boss, the King Black Dragon and a task from Krystilia get a setup that is cheap to lose and keeps what the game keeps, and say what a kill by another player would cost at GearScape's prices.

**Stage 3b — Skilling, progress and upgrades**, built in two parts.

**Stage 3b part 1 — Progress** (plan `docs/superpowers/plans/2026-10-15-gearscape-stage-3b1-progress.md`, built 2026-10-15 and 2026-10-16; first, as its task 1, the project lead's rulings on the questions of the Wilderness plan).

- Datasets: `quests` (the quest bucket, 24 h), `quest-list` (the rendered quest list with quest points, 7 d), `progress-pages` (the twelve diary pages, the Optimal quest guide and its notable unlocks, the Combat Achievements page and the completion figures `Module:Combat Achievements/completion.json`, with a revision check every 24 h, and the wiki's globals those pages write, expanded on every load), and `combat-achievements` with each task's type and words. The requests of §3.9; RuneLite's `Quest` enum saved from GitHub.
- `quest-names.json`, the game's names of the wiki pages whose name differs (the ten parts of Recipe for Disaster, Vale Totems), held to the saved enum; `milestones.json`, 68 unlocks as requirement trees, 67 validated against quotes of the saved pages.
- The readers: one grammar of requirement lines for the Boss page, the diary pages and the quest bucket (`wikiReq.js`), the quests and the quest list, the guide, the diaries (their DiarySkillStats, quest tables, additional lines, task counts and rewards), the Combat Achievements page (the points a tier requires: the cumulative sums, by the wiki's own column) and its tasks.
- The progress engine of base §9.6 with the changes of §2: the evaluator answers quest points (bounds, a miniquest 0, Recipe for Disaster by its parts), Combat Achievement tiers, Slayer rewards and the marks of "I have this"; goals of eight types with a done state of yes, no or not known; the order with readiness, value and effort, the groups "Do now", "Almost there", "Longer term" and "State not known", the cap of three of one type in the first ten and the seats of a diary tier and the Combat Achievement goal, and why each step stands where it does; the "What do I need" panels of §15 and the view models of the three tabs.
- The main process: five progress calls with their channels, `account.setQuest`, the progress build kept per account and recomputed when anything a goal reads changes.
- Views: Next steps (the Dashboard's card and a view of its own, every step opening its page, a boss's and the Slayer task's with their setup and Getting there); Quests & Diaries with three tabs (Quests, Achievement Diaries, Combat Achievements). The rail holds ten items.
- Tests: the readers on four diary pages and the bucket's rows cut from the saved data, the golden trees, the rules of the list (`checkProgress`), the progress pass of the dry run with a check of its own that evaluates every requirement itself, and the seeded smoke run, which opens Next steps on the page of a boss step and each tab of Quests & Diaries.
- Result: every step Next steps offers says what is met, what is missing and why it stands where it does, opens what it needs, and is never one to do now while a requirement or its done state is not known; the diaries and the Combat Achievements say what is done, what is closest and what the account is ready for, and "not known" with "I have this" where the sync is silent.

**Stage 3b part 2 — Skilling and upgrades** (after the set alternative; not built).

- Datasets: curated-source pages (§3.4) and training guides (§3.6), with the 16 wiki requests of the stage's 30 that part 1 left.
- `skilling-sets.json`, `skilling-activities.json`, `wear-requirements.json` (built and reviewed).
- Skilling kit and guide setups (§12); the Skilling view, and the kit check in a skill step's panel.
- Upgrades (§14) and its view; gear-upgrade goals in Next steps.
- Result: every suggestion on the Dashboard opens a panel that says what is needed and what was found.

**Stage 2b — DPS engine (conditional).** Built only if the user asks for it after testing. Base §9.2 with `weapon-styles.json`. It adds `FILL_DPS` in place of `FILL_STAT` for monsters whose fixtures pass, DPS tie-breaks between equal wiki alternatives, and nothing else. No earlier stage depends on it.

**Stage 4 — Hardening.** As the base spec.

## 20. Verified facts and open points

### 20.1 Verified

Measured on 2026-10-13 with single, serial requests (23 in total to `oldschool.runescape.wiki`) unless another date is given. The `recommended_equipment` rows, `equipment.json`, `monsters.json` and prices are the copies fetched on 2026-10-12.

**Gear tables**

- 477 bucket rows on 155 pages; 103 pages end in `/Strategies`. The other 52 are 16 `Slayer task/` pages, `Slayer training`, 3 raid-mode pages, 13 Combat Achievement task pages, 11 training or account guides, 7 skilling or minigame pages and one monster page (grouping by hand).
- 179 distinct `style` strings; 60 rows have none; by keyword, 145 of 477 rows cannot be assigned to melee, ranged or magic.
- Template counts on the 155 pages: 477 `{{Recommended equipment}}`, 342 `{{Inventory}}` on 128 pages, 164 `{{Equipment}}` on 54, 188 `{{Rune pouch}}` on 71, 5 `{{Loadout}}` on 1.
- Bucket rows and wikitext templates agree in count and `style` order on 155 of 155 pages.
- 14,951 bucket cells; 2,038 carry strip markers; 74 have no item token. The `2h` list appears in 12 tables. Two tables have six rows.
- 19,366 item mentions, 986 distinct names. 102 names are not `equipment.json` names; 27 of those resolve by id through the item index.
- 303 of 429 weapon lists contain a two-handed weapon, 244 mix one- and two-handed, 233 have a two-handed weapon in row 1, and 132 tables have that together with a shield list.
- 154 of 330 tables on `/Strategies` pages list a Slayer helmet or Black mask in the head slot, 149 in row 1, on 61 pages. Of the 180 entries, 66 carry neither a footnote nor an inline task remark.
- Row 1 in every slot costs a median of 275M gp (tradeable part) over 374 tables; 269 exceed 100M and 32 exceed 1B.

**Inventories**

- `Template:Inventory` is used on 276 mainspace pages. No bucket holds inventories (51 buckets checked).
- 95 of the 103 `/Strategies` pages have one (282 templates). The 8 without: Blast Furnace, Blast mine, Forestry, Frost dragon, Lava dragon, Trouble Brewing, Venator, Zulrah.
- Per page: none on 27, one on 41, two on 32, three on 20, four on 16, five on 11, six on 5, seven, eight and thirteen on one page each.
- 209 numbered, 133 positional, none mixed; 10 with a key above 28.
- 8,581 non-empty cells: 7,919 plain names (572 distinct), 661 nested templates (483, 161, 17), 28 noted.
- 276 inside a tab; 146 distinct tab labels. Pairing: 211, 8, 28, 13, and 82 unpaired.

**Items**

- `infobox_item`: 16,900 rows, 12,490 pages, 4 requests; 16,043 distinct numeric ids; 1,152 non-numeric id values; 963 item names shared by more than one page; superset of `equipment.json` and of the price mapping.

**Slayer**

- `infobox_monster`: 3,275 rows on 1,626 pages in one request; 1,478 rows with a category; 118 clean categories; 146 rows with more than one.
- RuneLite's task list (master branch, 2026-10-13) has 152 names: 116 non-boss, 36 boss. The plugin reads the name from the game's task table and resolves boss tasks to the boss.
- Non-boss names against wiki categories: 111 match case-insensitively, 5 need an alias. Wiki gear tables: 16 names at task level, 30 only for a special monster, 2 example loadouts only, 68 none. All 36 boss names have a strategy page.
- 85 `Slayer task/` pages: 83 with the infobox, 16 with gear tables, 14 with an inventory.
- Counted again on 2026-10-14 by category, with the app's parsers over the same saved data: 117 categories are Slayer entries (the 118 without "Bosses", which 174 rows on 83 pages carry). 16 have a gear table on their task page (T1), 34 have none and a boss or special monster with one (T2), 67 have neither (T3; Cave Horrors and Warped Creatures with example loadouts on the task page). 39 categories offer a boss or special monster, the 34 of T2 and 5 of T1; 21 strategy pages of monsters that are no boss of the boss table are among the choices (18 monster pages, 3 pages named after a category). In 6 categories the choice is the wiki's own gear table for the task: Frost Dragons, Lava Dragons, Skeletal Wyverns, Venators, Metal Dragons and Revenants (9 since the ruling on Q3 counts the page of a monster named like its category, below and §11.3). Of RuneLite's 116 non-boss names 16 are T1, 34 T2 and 66 T3; the earlier count of 30 looked for `<monster page>/Strategies` alone.
- 34 categories have one bane-relevant attribute on every monster row the calculator's `monsters.json` knows; 12 are mixed; weakness differs within 58 categories. By the rule of §11.3, under which a row without known attributes gives no line, 14 categories qualify on the calculator's data (423 of the 3,275 rows are not known there). On the bucket's own `attribute` field, saved on 2026-10-14 for Q1 of the 3a plan (3,275 rows, 943 with attributes), 30 categories qualify, counted without the versions no task is done on (§11.3): Aberrant Spectres, Abyssal Demons, Ankou, Banshees, Black Dragons, Bloodveld, Blue Dragons, Crawling Hands, Drakes, Fossil Island Wyverns, Frost Dragons, Greater Demons, Hydras, Icefiends, Kalphite, Kurask, Lava Dragons, Lesser Demons, Metal Dragons, Nechryael, Pyrefiends, Red Dragons, Revenants, Scabarites, Shades, Skeletal Wyverns, Turoth, Undead Druids, Waterfiends and Wyrms.
- The required-items rows of §11.5 were each read on the named page, with the exceptions stated there.
- Verified on the built stage 3a (2026-10-14, the app's own code over the same saved data, attributes from the calculator's `monsters.json` because the bucket answer with `attribute` is not saved): `validate-slayer.mjs` counts 117 entries, 16 T1, 34 T2 and 67 T3; 39 with a boss or special monster to choose; the wiki's own table for the task is a choice in the six categories above (Frost Dragons, Lava Dragons, Metal Dragons, Revenants, Skeletal Wyverns, Venators; Fossil Island Wyverns, whose page is also its own table, is T1); 14 entries share one attribute. The required-items table: 21 rows evidenced on `Slayer equipment`, 8 on a saved lead, 1 (the dragonfire row) by hand. The dry run shows every task name the game can assign through the engines, for each of the four synthetic banks: 485 runs (RuneLite's 152 names, the exporter's 131, the 36 boss tasks in the exporter's form, the 117 categories, 37 Krystilia runs, 6 with a picked monster, 1 with a place, 3 with a diary that exempts, 1 with a quest left open, 1 with a boss name left over); by tier boss 76, T1 56, T2 131, T3 222, T4 0, none 0; 6,238 setups, none built off task, none that threw, no invariant broken; 2,244 required rows applied and none not reported; no request. The seeded smoke run drives two task changes through the app as built: a new task from the exporter brings the Slayer view up by itself, and with the setting off a banner comes instead and the view stays.
- Verified again after the fixes of the review (2026-10-14, 3a plan section 11), with the monster attributes of the bucket answer saved for Q1: `validate-curated.mjs`, `validate-slayer.mjs` and `build-boss-keys.mjs` report 0 problems; 117 entries, 16 T1, 34 T2, 67 T3, 39 with a choice, the six categories of the wiki's own table, 30 with a shared attribute. The dry run, for each of the four synthetic banks: the boss pass with no invariant broken and no required row unreported, and the Slayer pass with 485 runs, 6,262 setups, none off task, none that threw, no invariant broken, 2,244 required rows applied and none not reported, no request, the attributes read from the bucket. The longest stretch between two yields was 36 to 41 ms.
- Verified after the ruling on Q3 (2026-10-14, 3a plan section 12), over the same saved data: `validate-slayer.mjs` and `validate-curated.mjs` report 0 problems; 117 entries, 16 T1, 34 T2, 67 T3, 39 with a choice, 30 with a shared attribute, and the wiki's own table for the task is a choice in nine categories, on which the task now opens: Aviansie, Frost Dragons, Green Dragons, Lava Dragons, Metal Dragons, Revenants, Skeletal Wyverns, Smoke Devils and Venators. The dry run, for each of the four synthetic banks: 485 runs and 6,262 setups, no run that shows another activity than the one its task opens on, none that opens on a boss or a special monster of several, none off task, none that threw, no invariant broken, 2,244 required rows applied and none not reported. The longest stretch between two yields was 36.8 to 37.6 ms.

**Getting there** (plan `docs/superpowers/plans/2026-10-15-gearscape-getting-there.md`; figures of its section 2 and its tasks 2, 3, 8 and 9)

- Requests. The planning session of 2026-10-14 sent four, single and serial, with the dev User-Agent: two copies of one malformed `locline` bucket query (the shell split its braces into two requests; both were answered with the error "attempt to index global 'Bucket'" and no data), one `locline` query for the page Cockatrice (one row, `page_name_sub` "Cockatrice", `mapid` 17: the bucket holds no place name), and one page request with the wikitext of 8 place pages (Fremennik Slayer Dungeon, Taverley Dungeon, Catacombs of Kourend, Slayer Tower, God Wars Dungeon, Stronghold Slayer Cave, Kalphite Lair, Karuulm Slayer Dungeon; each has a level-2 "Transportation" section; nothing of the answer was saved). The build sent none: question Q1 was not answered, so R1, R2 and R3 of §3.8 were not sent, and no test, smoke run or dry run asked the wiki for anything (each reports 0 requests).
- Where places live, measured on the saved data: the page Boss has 97 rows with 53 distinct location cells in its Location and Minigame columns, 59 distinct places for the 71 bosses (42 bosses have a strategy page with a "Transportation" section, 25 a place only, 4 neither); 74 of the 85 Slayer task pages have a location table, 566 rows, 255 distinct places; `infobox_monster` and `locline` name no place, so a monster's places are the `{{LocLine}}` templates of its page. `travel-pages.json`: 288 places (58 of the page Boss, 255 of the task tables), 637 monster pages of the 117 Slayer entries, no area of Konar (her page is not saved), 923 distinct titles.
- The saved ways: 64 of the 155 gear-table pages have a level-2 "Transportation" section, two a "Getting to Ynysdail", one a level-3 "Travel to Sophanem"; 217 bullet lines, 17 sections of paragraphs only, one section that is a table (Zalcano).
- The table of transport methods (`transports.json`, `validate-transports.mjs`, 0 problems): 103 rows; spells 0 validated and 16 not (their books and levels come from R1); items 59 and 5, with 16 and 5 destinations; systems 11 and 1, with 8 and 5 destinations; the minigame teleport 1 and 0, with 3 and 4 destinations; the house 5 and 1; other 4 and 0; 7 connectors; the fairy ring codes not read (the page Fairy rings is not saved). 193 of the 276 ways and opening paragraphs of the 67 saved sections name a method (69 %); 15 transport-like links no row resolves are listed for a curator, and 3 parts of a row with destinations name none.
- The route pass of the dry run (2026-10-15, each of the four synthetic banks): 4,365 views (71 bosses, 117 Slayer entries and 685 monster picks, in five account forms), 28,568 places, 389 routes; ways met 4 (early, mid, edge) and 39 (late), each a suggestion; not known 759 to 789; not checked 550 (552 late): 311 (313) not validated, 189 not checked, 40 of connectors only, 10 without a destination; locked 8 to 48; 24 golden lines worked out by hand, none differing; 155 of the 216 ways of the 53 pages the views read name a method (71.8 %); every fault of its own check 0; the slowest view 1.6 to 2.1 ms, the pass 1.7 to 2.0 s. With Q1's default every place but a boss's first and a task's own has no route there: the dataset is not saved.
- The seeded smoke run: its profile holds the travel pages of the 9 places it opens (Ungael for Vorkath, the boss the Bosses view opens, and the places of the Blue dragons task), pages written for the tests under those titles while Q1 is not answered. The main process holds the boss's view and the task's with "Blue dragon" picked to a place with a way and an open suggestion; the page sees a way on the boss's page and in the Slayer view; nothing leaves the machine. With the card left out of the boss's page the run fails.

**Wilderness risk** (plan `docs/superpowers/plans/2026-10-15-gearscape-wilderness-risk.md`; its section 2 and its tasks 1 to 9)

- Requests. Neither the planning session nor the build sent any: the design's answers were saved on 2026-10-13 (`SAVED\wilderness`: 83 pages, the four answers of `infobox_item` with `value`, 16,900 rows), and every task, test, smoke run and dry run reports 0 requests. The app's own loader of the item index asks for the field `value` beside the others in the same four requests.
- The data: 71 rows of `boss-keys.json`, 10 in the Wilderness, 1 reached through it, 60 neither, 0 problems against the saved page Boss, the strategy pages' category and Krystilia's monster rows; 15,662 of the 15,663 rows of the item index carry a value; the death table holds 59 broken rows, 6 converted, 3 bought again, 54 of Perdu's (90 items), 1 always kept, 2 keep values, the 24 Barrows pieces, 1 item mangled when locked and 4 lost whatever is kept, and `validate-curated.mjs` holds it to the three saved pages with 0 problems; its names reach 424 ids directly and 136 more through their families.
- The Wilderness pass of the dry run (2026-10-15, each of the four synthetic banks): 48 runs (the 11 bosses with a zone and the 37 Slayer categories Krystilia assigns, as tasks from her), 2,256 setups (every variant with the switch on and off and in Recommended, and the default variant at 17 settings), 1,516 under the rule, and 112 setups of the bosses without a zone; every fault of its own check 0 (a setup without its risk, an unprotected item worth more than a protected one or within 80% of it, more kept than the setting, kept items not in the game's order, a figure that leaves something out, a never-worn item worn, a code of the Wilderness outside it); the 3 golden lines as the design's simulation and W§5.4 have them; 0 requests. Designated keepers 322, 3,304, 3,380 and 2,117 (early, mid, late, edge); slots empty for the limit 0, 116, 9,476 and 2,132; the slowest setup 10 to 90 ms, the pass 3.9 to 9.6 s. Each fault was seen to fail once: a lost-for-good item let through the walk (224 never-worn items worn, mid), the figure without the carried weapons (264 figures), no profile for the zone `task` (1,770 setups without their risk, seen by no other check), the alias family left out of the death index (292 never-worn items worn, edge, unseen by the self check).
- The seeded smoke run: its profile holds the six Wilderness pages of the fixtures; the main process asks for the first Wilderness boss of the list (the Crazy Archaeologist, mid bank) in both modes and finds it picked for risk with a figure, and every alternative of Recommended with its loss; the page sees the switch with its line in bank mode, flipped off and on, and the losses in Recommended. With the switch left off the page the run fails.

**Progress** (stage 3b part 1; plan `docs/superpowers/plans/2026-10-15-gearscape-stage-3b1-progress.md`, its section 2 and its tasks 2 to 12)

- Requests. The stage's one log (`SAVED\stage-3b\data\requests.json`) holds 7 requests to the wiki, 1,920,465 bytes, no continuation (§3.9), and 2 to GitHub, 13,836 bytes (RuneLite's `Quest` enum at `e98399f9…`); part 2 keeps 16 of the stage's 30. No task after task 2, no test, smoke run or dry run sent any (each reports 0).
- The data, read by the app's own readers over the saved answers (`check-parsers.mjs`): 213 quests with 343 quest points (Recipe for Disaster counted once, by its ten parts; 19 miniquests at 0), 0 prerequisites without an entry, 23 quest lines left manual; 12 diary areas, 48 tiers, 52 diary lines left manual; the guide's 238 rows and 98 notable unlocks; the six Combat Achievement tiers with their thresholds 41, 169, 436, 1,100, 1,965 and 2,697 (the page's column of the points required, which is the sum of every task's points up to the tier) and 655 tasks, each with the wiki's completion figure; every name of the enum with an entry. `validate-curated.mjs`: `quest-names.json` (11 rows) and `milestones.json` (68 rows, 67 validated; Thralls is not) with 0 problems.
- The progress pass of the dry run (2026-10-16, each of the four synthetic banks in five forms: the exporter's account with and without the task list, without the exporter, with twelve quests and three marks set by hand, and the hiscores alone): 1,378 to 1,549 goals listed (in "State not known" 995 to 1,035: every quest and tier the sync cannot say of), 379 to 416 pages built, 19,984 to 23,279 requirement leaves held to the check's own evaluation, which imports nothing of `evaluate.js`, `goals.js` or `rank.js`; the golden trees of Dragon Slayer II, Monkey Madness II, Recipe for Disaster - King Awowogei, Western Provinces Hard, Morytania Hard and Barrows gloves (with Recipe for Disaster's state from its parts), worked out by hand from the saved pages, 30 lines each; every fault of its check 0; 0 requests. The slowest first build of a form 167 to 184 ms, a build after a new sync 34 to 37 ms, a page 1.1 to 1.8 ms. Each check was seen to fail once (the plan's task 12): an unknown requirement let into "Do now" (110 steps with a gap without the exporter), the group "State not known" taken out (626 and 646 steps of unknown state without the exporter and from the hiscores alone), miniquests without points (Lumbridge & Draynor Elite's 343 quest points not known where they are unmet), the upper bound of quest points taken as the lower one (94 leaves that differ), points of 0 without the Combat Achievements (3 numbers for an unknown per form), and the page of a boss step without its setup (the seeded smoke run fails).
- The seeded smoke run: its account is the mid bank with diaries, Combat Achievements with the task list (259 points) and every quest of the fixtures finished but two, named as the exporter names them; the main process holds Next steps to its rules, a page of each type of step to its kind, the Quests tab, the four areas and the points; the page opens Zulrah's step with its setup and Getting there, Cook's Assistant with its items, an area with its tiers and the open tasks. With the setup left off the page of a step the run fails.

**Skilling**

- `Skilling equipment`: 18 outfit rows, 55 individual item entries (51 distinct), 16 skills. `Axe`: 23 rows. `Pickaxe`: 17 rows.
- The 23 members' guides: about 1.14 million characters; 30 `{{Equipment}}`, 28 `{{Inventory}}`, 9 `{{Rune pouch}}`, 9 `{{Recommended equipment}}`; 10 guides without any; 199 of 497 headings carry a parsable level range.

**Consumables**

- The effects in §10.4 were read from the lead of each item page.

**Simulations with the mid bank** (119 boss and Slayer-task pages, default variant by coverage, Slayer helmet off task)

- No wiki-listed weapon found in 55 of 119 default variants; mean coverage 0.48.
- Default variants: Zulrah "Ranged" (0.61), Vorkath "Ranged (crossbow)" (0.45, before the label hint), K'ril "Melee" (0.42).
- Upgrade metrics as reported in §14.3 and §14.4.

### 20.2 Not verified, and what the implementation does about it

| Open point | Behaviour required |
| --- | --- |
| The revision-check request (`rvprop=ids\|timestamp` without content) was not run in that form. **Run on 2026-10-13 and verified:** 50 titles asked in one request, 50 answered, each with a revision id, no `continue` key, 7,377 bytes. | If a response lacks `revid`, treat every page as changed and fetch content. The fallback stays in the code; it was not needed. |
| The full `infobox_monster` request with the `attribute` field was not run (the field exists in the bucket definition and was selected in a smaller query on 2026-10-12). **Run on 2026-10-13 and verified:** one page of 5,000 asked, no `error`, 3,275 rows in 675,416 bytes; 943 rows carry attributes, none carries an empty list, and 2,332 come without the field. A monster without attributes is therefore a row without the field, which is how `normaliseMonsterRows` already reads an answer that carries the field on any row. | If the request returns an `error`, repeat it without `attribute` and read attributes from `monsters.json` by monster name. The fallback stays in the code; it was not needed. |
| The order of bucket rows has no stated guarantee. | Step 1 of §5.1 checks count and `style` order on every refresh and degrades the page on mismatch. |
| The exporter's task name for a boss task ("Boss") comes from reading its source. | §11.2 accepts the boss as the task's own name, and in `bossName` beside the task "Boss" or "Bosses". |
| Whether the game clears the varbit `SLAYER_TARGET_BOSSID` when a boss task ends. The exporter writes the boss whenever that varbit is above 0, whatever the task id is; RuneLite's own plugin reads it only for the task id 98, which the exporter's table names "Boss". **Still not verified at the end of stage 3a:** nothing in the saved data says, and no account was watched across the end of a boss task. | `bossName` is read only beside the task "Boss" or "Bosses", or beside no task name (§11.2 step 2). Beside any other task it is ignored, so a boss left over from an earlier task opens nothing and hides no new task. The rule is right whichever way the game behaves; the dry run holds it with a Blue dragons task that has Vorkath left beside it (shown as Blue Dragons), and the watcher's test with a normal task after a boss task (announced as new). |
| Whether a Callisto task counts for Artio and a Vet'ion task for Calvar'ion. **Verified on 2026-10-14** on the pages saved for Q1: "Killing Artio counts as a Callisto alternative for a slayer Boss task", and the same of Calvar'ion and Vet'ion. | Artio carries the boss-task name "Callisto" and Calvar'ion "Vet'ion" (§11.2): such a task opens the boss of its own name and offers the weaker form as a choice (§11.4). |
| **What question Q1 of the stage 3a plan settled.** The user agreed to the two requests, and they were sent once on 2026-10-14 under the dev User-Agent: the 32 item and boss pages (227,765 bytes, every title answered, none redirected) into `stage-3a/data/bane_0.json`, and the `infobox_monster` bucket with `attribute` (3,275 rows, 943 with attributes, 675,416 bytes) into `stage-3a/data/mon_attr.json`. | Condition rows 3 and 8 to 14 are validated against a quote of each item page (§7.1), and `validate-curated.mjs` holds every quote against its page. `loadSaved()` keys an item page also under each title the wiki normalised or redirected to it. The dry run and `validate-slayer.mjs` read the monster attributes from the bucket answer (29 shared attributes, §20.1). |
| Whether sub-task names (bronze dragons, sand crabs) ever arrive as the task name. | Alias rows exist; an unseen name costs nothing. |
| `FILL_STAT` was checked on 18 weapons. | Provenance `ESTIMATE`, the next two candidates always listed, golden test on the 18 orderings. |
| The label hint was checked by hand on Vorkath only. | Golden test on Vorkath; `LABEL_MISMATCH` when no found weapon matches. |
| The coverage penalty (0.15), the weights and the special-label word list are judgements. | Constants in one file; the default-variant golden tests pin today's results. |
| Which ammunition a given bow or crossbow can fire. | `AMMO_TIER_UNVERIFIED`. |
| Condition row 8 (Wilderness weapons) and the bane weapons (rows 9 to 14) were not read on their pages. **Read on 2026-10-14** (Q1): each page states its row's rule; the Purging staff's does not, and it left row 10. | The rows are validated and carry their effect sentences (§7.1). A row that is not validated only removes candidates and never adds a claim: no `SKIP_RULE`, no `EFFECT`, and in Recommended mode no line of a `targetAttribute` condition. `validate-curated.mjs` holds every validated row of this kind, row 3 among them, against a quote of each page, and names any row that is not validated. |
| Salve amulet percentages for the (e) and (ei) versions. | Row 3 shows no percentage. |
| The Tortugan shield's strength, the dragonfire category list, and the list of light sources. | The Tortugan shield: strength `strong` rather than `required`, and only for the Dire gryphon and the Shellbane gryphon, the two monsters its row of `Slayer equipment` links (`Slayer task/Gryphons`: "not necessary for normal gryphons"). The dragonfire row (28): `recommended` and `checked: unverified`. No lead of one of its seven categories is saved; they were read by hand on four task pages and three strategy pages, which the row names, and the validation script lists the row under "needs a person". The validator refuses a row that is `unverified` and `required`. Light sources: reminder text without a found claim, checked by its words in the lead of the monster. |
| Whether an auto-finish unlock removes the need to carry the item. | The item stays listed; `INV_AUTOFINISH` only states the unlock. |
| Equality of Combat Achievement task ids between the exporter and the wiki. | Join by name and tier. |
| Lead-text extraction for wear requirements was not tried. | Rows are used only after review; candidates without a row are hidden. |
| The `items_required` format was read on one quest. | Lines are shown as text; only resolvable item links get marks. |
| The set-to-pieces table and the skill assignment of skilling pages are hand-made. | Build script fails on an unknown item name. |
| That Krystilia's tasks are in the Wilderness, and that blighted food works only there, come from general game knowledge. | `WILDERNESS_TASK` is shown as a rule; the blighted rule only ever swaps a blighted item for its plain version. |
| The Super energy figure and the place of Anglerfish in the food order. | Order only affects which found item is shown first. |
| **Getting there, question Q1** (plan `2026-10-15-gearscape-getting-there.md`): the requests R1 to R3 of §3.8 were not sent, so the `infobox_spell` rows, the 50 pages of what a transport needs (Konar's page and the page Fairy rings among them) and the travel pages are not saved. | Every spell, the fairy ring and its codes, and every destination "Unlockable content" does not back ship with `validated: false`; such a method is "not checked" (`ROUTE_NOT_VALIDATED`): never suggested, never folded as locked. `travel-pages.json` holds no area of Konar. The app's own loader fetches `travel-pages` at its first start with a connection, and the dataset's notice names it until then. The test fixtures and the seeded smoke profile use place, monster, spell and source pages written for the tests. After a yes, plan task 2's order of runs, then §3.8's measured bytes. |
| **Getting there, Q2 to Q4**: the wordings of §9.9, "{quest} (partial completion)" among them; the card below the boss's own card and places in bands, open ones first; a link into the wiki's map. | The wordings as §9.9; the card and the bands as §16.9; no new host in `EXTERNAL_HOSTS`: a place opens its wiki page, which embeds the map. |
| How far a quest in progress has come ("partial completion" of Fairytale II for the fairy rings), the player-owned house, planted spirit trees and one-time unlocks of an item (the tablets of the Ring of shadows, Slepe on Drakan's medallion, the Mountain Guide): the sync does not say. | An `unlock` leaf (or the quest state `partial`) that is "not known", with "I have this" remembered per account in `manual.unlocks`; a quest the sync says is not started stays unmet whatever is marked. |
| The shape of Konar's page (a column whose header begins with "Location") and of the `json` field of `infobox_spell` were not seen. | `konarAreasOf` reads that column and nothing else; an area no place of the task names is a place of its own. The spells are not validated until R1 is saved and held against their rows. |
| Whether the packaged app the user runs is the build that holds the fix of §10.6 and Getting there. | The fix and the card reach that copy only when the new build (`out/GearScape-win32-x64`) is copied over it by the user; no task writes into that folder. |
| **Wilderness risk, the questions of its plan**: Q1, a switch "I am doing this task in the Wilderness" for a task whose master the sync does not name; Q2, the wordings of W§6 (the plan's 5.4); Q3, the layout of the panel (the plan's D15); Q4, the weapon worn over the limit and not kept; Q5, the ammunition a weapon fires under the rule. | Ruled by the project lead (2026-10-15) and built by task 1 of the stage 3b part 1 plan (`2026-10-15-gearscape-stage-3b1-progress.md`, D1 to D4; W Appendix F.11 to F.13). Q1: no switch; a task is a Wilderness activity when the exporter names Krystilia or its location names the Wilderness (`isWildernessTask()` of `slayer/taskName.js`; the RuneLite config stores a location and no master), and `WILDERNESS_TASK` then says where, not who. Q2 and Q3: as written and as built (look and motion §12). Q4: with nothing kept the weapon obeys the limit (the best listed weapon found under it, else the listed one found that costs least with `RISK_WEAPON_UNKEPT` of the role `cheapest`, else a fill among what is cheap); with something kept it is never swapped, as before. Q5: the ammunition a weapon fires is held to the limit for a stack of 100 (`SKIP_RISK_AMMO`; where none found is within it the one whose 100 cost least, `RISK_AMMO` with `over`; without a price `RISK_AMMO_NO_PRICE`). Whether a fill under the limit should be worn before the cheapest listed weapon over it is that plan's Q1. |
| What the Wilderness spec lists as not verified (W§10): how a stack counts among the kept items, the game's guide prices against GearScape's, what a kill does to an untradeable item outside the death table, and the rule with a real account (the synthetic banks hold no Wilderness weapon and no cheap gear in the late bank). | As W§10 says: ammunition and runes are in no figure, the margin of 1.25 and "about" stand for the prices, such an item is worn only where the game values it at the limit or less and is then named as not counted, and the first look with the user's own bank should be at those two. A copy of the item index cached by an earlier build has no values: the first start of the new build answers with it and fetches the item index again in the background. |
| Whether the first setup at a new Wilderness setting stays within the budget of a setup. Measured (2026-10-15): a Krystilia task on the wiki's general Slayer tables builds the summaries of every variant under the rule then, 63 to 95 ms with the late bank. | Held to the budget of 100 ms by the Wilderness pass of the dry run; the figure is in its report ("wilderness ms slowest setup"). |
| **Progress, the questions of its plan** (stage 3b part 1, section 3.3): Q1, a cheap fill before an over-the-limit listed weapon at kept 0; Q3, the wordings of §9.11, the layout (one Quests & Diaries view with three tabs, or Combat Achievements under "Combat"), the cap of three and the seats; Q4, Combat Achievement tasks set by hand. Q2 is settled by the data: the completion figures are a page of oldschool.runescape.wiki. | Built as their defaults until the user answers: the ruling on the weapon as written, the simpler layout and the cap and seats as D12 writes them, the tier marks and no task by hand (`CA_TASKS_OFF` and `CA_UNKNOWN` say how to get the exporter's list). |
| How the Account Data Exporter names quests and miniquests, and whether its file carries `quests.questPoints`, are read from its schema, RuneLite's enum and the repository's one fixture; no file of a real account with the option "Combat achievement task list" on was looked at. | Quests by the game's names of RuneLite's enum, a quest with parts by its own state where the file gives one, else by its parts; `questPoints` where it is a whole number; the task list where every tier carries `tasks`, else "which tasks are done is not known". The dry run's forms are synthetic; the first look with the user's own file should be at the parts of Recipe for Disaster and at the miniquests' states. |
| Whether a diary tier, a quest or a milestone the progress lists is what the game asks, beyond the saved pages: the trees are the wiki's as read, and 23 quest lines and 52 diary lines only the user can answer stand as "not known" with "I have this". | Six trees are held by hand (the golden table of the dry run); a line the grammar does not read is `manual`, never "missing". The order (readiness, value, effort, the cap and the seats) is GearScape's estimate (`GOAL_ORDER`, ESTIMATE). On the saved data no run of the dry run needed a seat of the first ten; the seat rule is held on a doctored view. |

## 21. Points settled in review

This design was argued between two reviewers over three rounds. Two points were still open after the last round; both were settled in favour of the more cautious reading and are written into the sections named.

**Automatic view switch (§11.8).** The first draft switched to the Slayer view on every task change. The switch now happens only when the change came from the exporter. A change read from the RuneLite config can be minutes old, and a view that changes on its own minutes after the event would look like a fault, so that source gets the banner only.

**Weapon fill (§8.5).** The first draft ranked unlisted melee and ranged weapons by the index alone, which was checked on 18 weapons and ranks Osmumten's fang below the Abyssal whip. The wiki's own pairwise order is now used first wherever two candidates share at least three lists, and the index only where they do not. The pairwise count has been run for powered staves only; the golden tests of §18 must pin the melee and ranged orderings it produces before stage 2a is called done.

## 22. Sets and switches (ruling of 2026-10-15)

The user's question at Chambers of Xeric ("Why doesn't it go by the fact that I have the full Void set etc.?") and the ruling that followed ("We can wait with the DPS calculator. Add the rest otherwise.") gave the set alternative (plan `docs/superpowers/plans/2026-10-16-gearscape-set-alternative.md`; "D" names its decisions). GearScape computes no damage, so nothing below depends on damage, accuracy or DPS, and no sentence says a set is better or worse.

**The sets table (D11 to D14, §7.2).** `equipment-sets.json` holds fourteen sets: four gate sets (Void with Elite, crystal, Dharok's, tier-5 Shayzien), whose pieces are worn with the full set only, and ten bonus sets (Justiciar, obsidian, the five other Barrows sets, the three Moon sets), whose pieces stay items of their own. Inquisitor's, Virtus, Bloodbark, Torva, Oathplate and Sunfire fanatic are no sets: their bonus is per piece, or they have none. Each set has its pieces by slot (Elite before plain), the styles it serves, its companion (the Bow of Faerdhinen or a Crystal bow of crystal armour, an obsidian weapon of obsidian armour), its enhancer (the Amulet of the Damned of the six Barrows sets), its clashes and the wiki's words for its effect. Crystal stays a gate although the wiki gives its bonus per piece (D13), and a broken piece never counts, the Moon pieces included.

**When a set tab is offered (D15, D16).** For a set S and a table V of an activity, one call, in "From my bank" alone:
- (a) the bank is known and the call has no risk profile (no set tab in the Wilderness, whatever its switch, D19);
- (b) V is a gear table of the wiki that lists a whole setup;
- (c) V's class is one of S's styles, or V's class is mixed or none;
- (d) S is complete (`setStatus()`): each piece group has a found copy that is not broken and not marked, the Void helm of V's class;
- (e) V's lists name S (`namesSet()`: every piece group in the lists of its slot, any row, part or tier; the special list counts for nothing), the companion is found and named by V's weapon lists, and an enhancer a footnote of V asks for (`enhancerNoteOf()`) is found;
- (f) V's default walk, the one its summary is built from, does not wear S whole: a gate set is not among its `usedSets`; of a bonus set some piece group's slot holds no piece of it, or the companion or a noted enhancer is not worn;
- (g) no slot S takes (its pieces', the companion's, a noted enhancer's) is locked by a row of required items (§8.3 step 3), the weapon slot counting as locked under a weapon row of which something is found;
- (h) for Void, V is not the base of the "Void with switches" the call offers (below): that tab would be the switches tab without its switches;
- (i) for crystal, on a known task, V's default walk wears no task headgear (D27; the lead's ruling on Q3);
- (j) the forced walk (§8.3 step 2) wears S whole, with its companion, a noted enhancer and the ammunition its weapon fires. A walk that does not is no tab.

**What a set tab is (D17, D18, D22).** `setTabsOf(ctx, call, summaries, book)` gives the tabs a call offers, in the strip order of their tables (`stripOrder()` of `strip.js`, which the panel draws too), then the switches tab of a table (below) before its set tabs in the order of the sets table. A tab is a summary of its own (`kind: 'set'`), with the id `set:<setId>@<tableId>`, the label "{table label} · {set tab label}" ("Ranged · Void Knight"), the source `gearscape`, the table's special, partial, avoid, requirements and blockers, and the coverage of its own walk. It stands under "More setups" right after its table. Its setup (`buildSetup` with `call.tab`) is the forced walk of its table: every other slot is the normal walk, its inventories are the table's with the stand-ins of what the tab wears and carries (§10.3), and its notes, right after those of the rows of required items, are `SET_TAB`, `SET_NO_COMPARE`, one `SET_EFFECT` per style it wears, and `SET_TASK_HELM` where it applies. In Recommended and while the bank is not known the table is shown as the wiki wrote it. A tab is never the default (§8.2).

**On the table it is built on (D20).** Where the call carries the tabs it offers (`call.tabs`, which the engines hand in from task 9 on; `buildSetup` never works them out), the table's setup in "From my bank" carries one `SET_OFFERED` naming its set tabs, and the `SKIP_SET_NOT_USED` of a set its tab wears names that tab.

**Chambers of Xeric (D21).** None of its tables names Void, so it is offered no Void setup. `VOID_NOT_LISTED` says so, on every setup of "From my bank" without a risk profile where the call carries its tabs, where `voidListedNowhere()` holds: the bank holds the complete Void set (gloves, a top, a robe and any helm); no table of the activity names Void and no loadout of the wiki's wears a piece of it, so that none of the wiki's setups lists it; and a wiki grid of the activity carries gear its tables name in all three classes (each item by its own class). On the saved data that is eight pages at most: Chambers of Xeric (three pages), Tombs of Amascut, the Abyssal Sire, Phantom Muspah, Dagannoth Kings and Fortis Colosseum. The other sets CoX names are offered where held.

**Where the wiki switches Void helms (D23).** `switchEvidence(activity, conditionIndex)` reads the grids of an activity in page order: a grid is evidence where it is the inventory of a loadout that wears a Void helm of one class, or the own inventory of a table of that class that names Void for it, and holds the Void helm of another class. "Void with switches" is offered from that evidence alone.

**Void with switches (D23 to D26, D28).** One tab per activity (`switchesPlanOf()`, kind `switches`, id `switches:void@<tableId>`, label "Void with switches"), offered in "From my bank" alone, with a known bank and no risk profile, where:
- a grid of the activity is evidence; the class it wears, W, is that of the first evidence grid in page order;
- a table qualifies (`qualifyingTable()`: a gear table of the wiki, whole and not special, of class W, naming Void for W): the base is the first such table in the order setups open by (§8.2, without the stored choice);
- the gloves, a top, a robe and the helm of W are found whole, and the helm of at least one class the grid carries: the classes carried are those of the grid's helm cells whose helm is found;
- no slot of the set is locked by a row of required items, and the base's forced Void walk wears the set whole with the helm of W.

The tab draws one evidence grid of W: the base's own inventory where it is evidence; else the inventory of a loadout that wears the helm of W, first in page order; else the own inventory of another qualifying table. It wears the base's forced Void walk, and its base has no Void set tab of its own (every other table keeps its Void tab, D15 (h)). In that grid every helm, weapon, cape and amulet cell of the wiki is found or stood in from the bank (§10.3); GearScape adds a switch only for a carried class whose weapon the grid lacks (no cell is a weapon switch of the class): the weapon of the class's table (the first qualifying table of the class, else its first whole table that is not special) in its bank setup, a thrown weapon held more than once as its stack, and with it its ammunition (the held stack) and, for a weapon of one hand, its shield where the tab does not wear the same. Nothing the tab wears or carries, nor what the grid names, is added, and no cape or amulet (the lead's ruling on Q9). The grid is laid out in its 28 as §16.5 says. Its notes: `SWITCHES_TAB`, `SET_NO_COMPARE`, one `SET_EFFECT` per class it wears or carries, `SET_TASK_HELM` on a task, `SWITCHES_OVERFLOW` where cells or switches go below the grid, and `SWITCH_MISSING` for each carried class it carries no weapon for. With the tabs the call offers, its base and every table a switch of a class it carries could be built on say `SWITCHES_OFFERED`.

On the saved data (155 strategy pages, each as an activity of its own; the plan's task 8 report) four pages have evidence, the four the plan counted (its 2.4): Barrows ("Magic (High level)", its own grid: worn magic, carried ranged), Zulrah ("Zulrah (hybrid)": magic, ranged), Theatre of Blood (the loadout "Learner/Void": melee, ranged and magic) and Theatre of Blood/Entry Mode (its table's own grid: melee, ranged and magic). With the late bank all four offer the tab, with the classes the wiki carries; with the void bank, which holds no mage helm, the two Theatre of Blood pages alone, carrying ranged. Every one of these grids holds a weapon of each class it carries, so GearScape adds nothing to any of them, and nothing goes below a grid; at Barrows the cells of the Elite void top, robe and gloves the tab wears are dropped.

**Slayer (D27).** The same tabs on a task's own activity and on every choice a task offers. On a task a set with a head piece takes the head slot from the Slayer helmet or the Black mask; where the table's default walk wears task headgear, the tab says so (`SET_TASK_HELM`). A Salve amulet stays in the neck.

**The default and a stored tab (D32).** `defaultVariantId(…, { mode, tabs })` (§8.2): a stored tab opens first while the call offers it, in Recommended its table, and else it is no choice; the boss list hands in no tabs, so it never judges by a tab's table. `variantReasonOf` reads the setup shown first the same way, with `call.tab` and `call.tabs`: a tab the account chose carries `VARIANT_USER`, a tab never `VARIANT_DEFAULT`, and the table that opens because a stored tab is no longer offered can. The setup view lists the tabs after the variants and keeps each tab's setup and inventories under its id (§16.2).
