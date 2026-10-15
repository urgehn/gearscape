# GearScape 2.0 — OSRS Account Progress Helper

Design spec. Date: 2026-10-12. Branch: `rebuild/account-helper`. Baseline: `559b80a`.

Amended on 2026-10-13 by `2026-10-13-gearscape-setup-advisor-design.md`, which replaces sections 9.2 to 9.6 and the stage list in section 14 and adds gear and inventory setups for bosses, Slayer tasks, skilling and quests. Where the two documents disagree, the amendment wins.

## 1. Goal

Turn the existing PvMAdvisor Electron app into a full Old School RuneScape account progress helper that:

1. Syncs the player's account from the local RuneLite client and the official hiscores: skills, boss kill counts, bank, worn gear, quests, diaries, combat achievements, slayer state.
2. Takes all game data from the OSRS Wiki instead of hand-written tables.
3. Builds gear setups per boss from what the player actually owns.
4. Suggests bosses the account is ready for.
5. Recommends what to do next (quests, unlocks, gear upgrades, bosses, skills) with the reason for each suggestion.

The account in use is auto-detected from RuneLite, can be chosen manually, and all advice is computed for that account only.

### Success criteria

- With RuneLite installed and the account logged in, the app shows the right account without the user typing a name.
- The Bank view lists the gear the account owns, with the source and age of that data.
- For any boss in the catalogue the app shows a wearable setup made only of owned items, with no two-handed weapon and shield together.
- The Dashboard shows a ranked "Next steps" list where every entry states which requirements are met, which are missing, and what it unlocks.
- No hand-typed prices, item ids, boss stats or requirements remain in the source, except the small curated tables listed in section 8.
- The app starts and shows the last synced state when offline or when RuneLite is not installed.

## 2. Scope

In scope: everything in section 1, the security and bug fixes in section 10, and a test suite for the logic modules.

Out of scope for this version:

- The `sync.runescape.wiki` (WikiSync) HTTP API and the WikiSync local WebSocket. The wiki's WikiSync page asks third parties not to use them and the server answers foreign origins with 403. The app does not call either.
- Writing a RuneLite plugin.
- World Map, fairy-ring routing, and the hand-written boss, raid, slayer and item guides. They are removed (section 13). Each boss links to its wiki strategy page instead.
- Collection log, music tracks, per-task combat achievement tracking, Wise Old Man and TempleOSRS integration.
- Any automation of the game client. The app only reads files and public APIs.
- Languages other than English in the UI.

## 3. Architecture

Three layers with one direction of dependency: renderer → preload API → main. All network and file access happens in the main process.

```
src/
  main/
    index.js            app lifecycle, window, CSP, navigation guards
    ipc.js              IPC registration, argument validation
    http.js             fetch client: User-Agent, timeout, status and content-type checks
    cache.js            JSON cache in userData: TTL, atomic write, last-good fallback
    settings.js         one JSON settings file in userData
    wiki/               one module per dataset plus its parser
    sync/               account sync providers and the account store
    engines.js          runs shared engines for the active account, caches results
  shared/               pure logic, no Electron or DOM imports, unit tested
    skills.js  combat.js
    items/              item index, normalisation, wear requirements
    requirements/       requirement model and evaluator
    dps/                formulas, gear effects, monster rules
    gear/               loadout selection, upgrade ranking
    bosses/             catalogue assembly, readiness
    progress/           goals, scoring
    data/               curated JSON tables (section 8)
  preload.js            contextBridge API `window.gearscape`
  renderer/
    index.js            bootstrap, router, store, one delegated event listener
    html.js             tagged template with escaping by default
    components/         gear grid, item icon, requirement list, freshness chip
    views/              dashboard, account, bank, bosses, upgrades, quests, slayer, settings
    styles/             existing design tokens and component styles, pruned
  index.html
test/
  fixtures/             small slices of wiki data, sample RuneLite files
```

The shared engines run in the main process. `engines.js` computes results for the active account, yields to the event loop between bosses, and caches results keyed by account revision and dataset revision. The renderer receives view models and never holds the full datasets.

### Preload API

`window.gearscape` exposes only these calls. Every handler validates its arguments.

| Call | Returns |
| --- | --- |
| `accounts.list()` | known accounts: id, rsn, mode, last seen, data available |
| `accounts.state()` | active account id, `auto` or `manual`, detected online accounts |
| `accounts.select(id \| null)` | sets manual selection; `null` returns to auto-detect |
| `accounts.add(rsn)` | adds an account by name from the hiscores, for use without RuneLite |
| `accounts.hide(id \| ids)` / `accounts.show(id \| ids)` | hides accounts from GearScape, or shows them again; the new sync state |
| `accounts.remove(id)` | hides an account and deletes its snapshot; the new sync state |
| `account.get()` | account snapshot for the active account with per-section freshness |
| `account.setManual(patch)` | manual owned items, unlocks and quest states |
| `sync.refresh()` | runs all providers now |
| `data.status()` / `data.refresh()` | dataset names, fetched-at, errors |
| `bank.get()` | normalised owned gear grouped by slot |
| `bosses.list()` / `bosses.get(key)` | catalogue with readiness; detail with setups |
| `gear.upgrades()` | ranked upgrade list |
| `progress.next()` | ranked goals |
| `settings.get()` / `settings.set(patch)` | app settings |
| `openExternal(url)` | opens wiki and hiscores URLs only |
| `on(event, cb)` | `account-changed`, `sync-status`, `data-status`, `engines-ready` |

## 4. Account model

One snapshot per account, persisted in `userData/accounts/<id>.json`.

```
Account {
  id            accountHash from RuneLite, or "rsn:<lowercase name>" when unknown
  rsn, mode     mode: main | ironman | hardcore | ultimate | group | unknown
  sections      { [name]: { value, at, source } }          a missing section = not known
  manual        { owned: [itemId], unlocks: { [id]: bool }, quests: { [name]: state } }
  revision      increments on every change
}

Sections and their values:
  skills          { [skill]: { level, xp, rank } }         24 skills including Sailing, plus overall
  activities      { [hiscoresActivityName]: number }       missing key = unknown, never 0
  rlKillcount     { [runeliteBossName]: number }
  rlPersonalBest  { [runeliteBossName]: seconds }
  bank            { items: [{ id, qty }] }
  inventory       same shape
  equipment       same shape
  quests          { [questName]: NOT_STARTED | IN_PROGRESS | FINISHED }
  diaries         { [area]: { easy, medium, hard, elite } }
  ca              { tiers: [{ name, completed, total }] }
  slayer          { task, amount, initialAmount, location, points, streak }
```

Each section records where its value came from (`source`) and when it was captured (`at`). A missing section means "not known". Every engine treats unknown as unknown and says so in the UI. Kill counts are stored under the names each source uses; the boss key table (section 8) joins them when engines read them.

### Active account

Resolved in this order:

1. Manual selection, if the user picked one.
2. Account Data Exporter `latest.json` with `gameState` logged in and a timestamp under two minutes old.
3. RuneLite window title `RuneLite - <RSN>` (Windows only, polled every 30 seconds).
4. The default account from settings. On first run the user picks it from the list.
5. The last active account, when no default is set.

When several RuneLite clients are logged in, the app keeps the current account if it is one of them, otherwise takes the most recently detected, and shows a chip listing the others. Switching accounts loads the stored snapshot immediately and then refreshes it.

No account name is hard-coded in the source.

### Hidden accounts

RuneLite's config and the exporter keep naming every account that was ever logged in, so a deleted snapshot would be back within one sync cycle. "Remove from GearScape" (the account menu) therefore hides the account (`settings.hiddenAccountIds`, with the name it was last known by in `hiddenAccountNames`) and deletes its snapshot. A hidden account is skipped at every step of the order above, is not listed (`accounts.list()`) or counted as online, and nothing RuneLite, the exporter or the hiscores report of it is stored: a partial with its hash, a name-only partial of its name, and data fetched before it was hidden. A manual selection or default that names it is cleared in the same step, and the active account is resolved again, so removing the account that is logged in shows the next one in the order; `settings.set` from the page leaves out a selection or default that names a hidden account. A hiscores lookup that answers after its account was hidden or removed is not remembered either, so the account shown again is asked anew. Settings › Accounts lists the hidden accounts to show again; showing one, or adding it by name, reads RuneLite's config and the exporter snapshot again, and an account whose snapshot was removed is made anew at once under the name it goes by, so one added by name, or one whose RuneLite profile is gone, is listed again (its own manual entries were deleted with the snapshot, which the question before a removal says).

A hidden account renamed in the game: the exporter names its snapshot by the new name only. Each read of RuneLite's config notes the name it gives every hidden hash, and that name counts as one of the hidden account's own, for the exporter and for adding by name (which shows it again). The plugin writes within seconds of a login while RuneLite saves its config every few minutes, so for that while the snapshot under the new name is an account of its own (`rsn:<new name>`); once the config names the hidden hash with that name, the store's own rule makes it the hidden account, and it goes, with a selection or default that names it. At most 500 accounts are hidden (the limit of the settings, which refuse a longer list as a whole): `accounts.hide` and `accounts.remove` past it change nothing and reject, and `remove` deletes a snapshot only once the account is in the hidden list.

## 5. Sync providers

Each provider returns partial account data with a source name and a capture time. `sync/accountStore.js` merges them.

### 5.1 Official hiscores

`GET https://secure.runescape.com/m=hiscore_oldschool/index_lite.json?player=<rsn>` from the main process.

- 24 skills plus the overall row, and 91 activities, matched by name. Unknown names are ignored.
- `rank: -1` means unranked. The skill or kill count is recorded as unknown, not as level 1 or 0.
- HTTP 404 means not found or unranked. The response is HTML, so the client checks status and content type before parsing.
- Account mode: probe the ironman, hardcore and ultimate hiscores tables once per account when the exporter is not available.
- One request in flight, 15 second timeout, refresh on demand and every 15 minutes while the app is open.

### 5.2 RuneLite config reader (zero install)

Reads `<runelite dir>/profiles2/$rsprofile--1.properties`. The RuneLite directory defaults to `%USERPROFILE%\.runelite` and can be changed in Settings.

- Parser: hand-written Java `.properties` parser with the same unescape rules as `java.util.Properties`.
- Key shape: `<group>.rsprofile.<KEY>.<name>`. Only these groups are read: `rsprofile` (`displayName`, `type`, `accountHash` only), `questhelper` (`bankitems`), `killcount`, `personalbest`, `slayer`. Every other key is skipped before its value is unescaped. The raw file is never logged, cached or sent anywhere.
- Accounts: entries with `type = STANDARD`. `accountHash` is the stable id.
- Bank: `questhelper.bankitems` is a flat `[id, qty, …]` array ending in a `0,0` pair. Quest Helper writes it at logout, so it is labelled "bank as of last logout".
- Kill counts and personal bests: keys are lower-case boss names from chat messages, mapped through the boss key table. Merged with hiscores by taking the higher count.
- Slayer: task, amount, initial amount, location, points, streak.
- Reading: stat the file every 20 seconds, re-read only when mtime or size changed, read and close at once, retry up to three times on `EBUSY`, `EPERM` or `ENOENT`. The app never writes inside the RuneLite directory.

RuneLite flushes config every five minutes and on shutdown, so this source can lag by that much.

### 5.3 Account Data Exporter adapter (recommended plugin)

Reads `<runelite dir>/account-data-exporter/<RSN>.json` and `latest.json`, written by the Plugin Hub plugin "Account Data Exporter" about every three seconds while logged in.

- Provides bank, inventory, equipment, skills with xp, quests, diary tiers, combat achievement tiers, slayer state, account type and the logged-in RSN.
- Accepts `schemaVersion` major 1 only. Any other major disables the adapter with a visible message. Missing sections are treated as not exported.
- Container sections carry `loaded`, `fromCache` and `lastSeenTimestamp`. The bank capture time is `lastSeenTimestamp`.
- Polled by stat every five seconds while RuneLite is detected, otherwise every 30 seconds.

The plugin is small and maintained by one author. It sits behind this one adapter, and the app works without it.

### 5.4 Merge rules

| Section | Order of preference |
| --- | --- |
| skills | exporter, then hiscores |
| kill counts | hiscores activities and RuneLite `killcount` are both kept; engines use the higher |
| bank | exporter, then Quest Helper |
| inventory, equipment | exporter only |
| quests, diaries, ca | exporter, then manual entries |
| slayer | exporter, then RuneLite `slayer` |
| mode | exporter, then hiscores probe |

Newer data from a lower-preference source does not replace older data from a higher one unless the higher one is more than 24 hours old.

### 5.5 Degraded modes

| Situation | Behaviour |
| --- | --- |
| RuneLite not found | hiscores-only mode, account chosen by typing an RSN, folder picker offered |
| Exporter not installed | bank from last logout; worn and carried items unknown; quests entered manually; a hint explains the plugin |
| Bank never opened in RuneLite | "Bank unknown, open your bank once" |
| Offline | last snapshot and last datasets with their dates |
| Ironman modes | Grand Exchange purchases are not suggested |

## 6. Wiki data layer

All requests go through `main/http.js` with User-Agent `GearScape/<version> (OSRS account helper)`, a 20 second timeout, at most two requests at a time, and a check of status and content type. Results are validated, then written to `userData/cache/<name>.json`. A failed or invalid refresh keeps the last good copy. First run needs a connection.

| Dataset | Source | Refresh |
| --- | --- | --- |
| prices | `prices.runescape.wiki/api/v2/osrs/latest` | 5 min while in use |
| item mapping | `…/api/v2/osrs/mapping` | 24 h |
| equipment | `tools.runescape.wiki/osrs-dps/cdn/json/equipment.json`, plus `equipment_aliases.json` | 24 h |
| monsters | `…/cdn/json/monsters.json`, `spells.json` | 24 h |
| recommended equipment | Bucket `recommended_equipment` (all rows, paged by 500) | 24 h |
| quests | Bucket `quest` | 24 h |
| combat achievements | Bucket `combat_achievement` | 24 h |
| money making | Bucket `money_making_guide` | 24 h |
| slayer monsters | Bucket `infobox_monster` (slayer level, masters) | 24 h |
| boss table | page `Boss` wikitext | 24 h |
| bossing ladder | page `Guide:Bossing Ladder` wikitext | 24 h |
| quest order | page `Optimal quest guide` and its "Recommended Quests" template | 24 h |
| diaries | the 12 diary pages, tier requirements only | 7 d |

Rules for every parser:

- The Bucket API returns errors as HTTP 200 with an `error` field. That counts as failure.
- Text fields contain wikitext, HTML and strip markers. Parsers extract plain values and discard the rest. Nothing from the wiki is inserted as HTML.
- Each parser checks a minimum row count and required fields before replacing the cache.
- The GitHub raw mirror is used for the two DPS-calculator files when the CDN fails.

Item and monster images load directly from `oldschool.runescape.wiki/images/` and the DPS-calculator CDN using the file names in the datasets.

## 7. Item identity

Bank data is keyed by item id; wiki gear advice is keyed by page name. `shared/items` joins them.

- **Index**: built from `equipment.json`. Lookup by id, by name, and by family, where a family is all rows that share a name.
- **Aliases**: `equipment_aliases.json` maps cosmetic and locked variants to a base id.
- **Variants**: charged, uncharged and degraded versions are separate ids with different stats. Owning any variant counts as owning the family. Calculations use the best-stat variant and flag "needs charges" or "needs repair" when the owned variant is a weaker one.
- **Ignored ids**: placeholders, noted items and anything not in the equipment index are skipped for gear purposes and counted in a "not gear" total.
- **Sets**: Grand Exchange set items are expanded into pieces through a curated table.
- **GP**: coins (995) and platinum tokens (13204, 1,000 each).
- **Owned pool**: bank + inventory + equipment + manual entries.
- **Wiki names**: cells of `recommended_equipment` are parsed into item names, with alternatives of equal rank split apart. Names resolve to families by exact name, then through a curated alias table for group names. Unresolved names are shown as text and never counted as owned.

## 8. Curated tables

These are the only hand-maintained data. Each is a JSON file under `shared/data/` with a `source` URL per row and a generated-at date. Dev scripts under `scripts/` rebuild or validate them against live wiki data.

| File | Content | Built by |
| --- | --- | --- |
| `boss-keys.json` | one row per boss: key, display name, hiscores activity name, RuneLite killcount key, wiki page, strategy page, monster name and version in `monsters.json`, ladder name, money-making pages | script proposes, validated so every hiscores boss activity maps |
| `wear-requirements.json` | skill and quest requirements to equip, for every item family in the recommended-equipment data and the top items per slot | script extracts from wiki lead text, reviewed |
| `item-sets.json` | set item id → piece ids | script from wiki set pages |
| `wiki-name-aliases.json` | group names used in wiki gear tables → item families | script lists unresolved names by frequency |
| `milestones.json` | about 80 account unlocks (prayers, capes, imbues, slayer unlocks, transport, boss access) as requirement trees | seeded from the wiki unlock lists, reviewed |
| `weapon-styles.json` | weapon category → attack styles, type and stance bonus | from the wiki combat options pages |

An item with no wear-requirement row is allowed and flagged "requirements unknown".

**As built: `milestones.json`** (stage 3b part 1, task 6; the row's form is section 5.5 of `docs/superpowers/plans/2026-10-15-gearscape-stage-3b1-progress.md`). 68 rows, not about 80: prayers, capes, equipment, Slayer unlocks, spells, transport, access and others, each `{ id, name, page, kind, requires, have, weight, tags, evidence, validated, source }`. `requires` is what getting the unlock needs and `have` what says the account has it (an item found in the synced bank, a quest, a Slayer unlock the Account Data Exporter names, or the user's mark `progress:milestone:<id>`; `null` where the unlock is had once `requires` is met). Every leaf of both is named in a quote of a saved wiki page (the lead sections of the milestone pages, the notable quest unlocks of the Optimal quest guide, "Unlockable content" and the sources Getting there saved); `scripts/data/validate-curated.mjs` holds the table to those pages, and the app reads only the 67 rows that say `validated: true`. `weight` (1 to 5) and `tags` are GearScape's judgement, provenance ESTIMATE, and the table names them under `estimate`. The table was typed from the saved pages, not seeded by a script.

## 9. Engines

### 9.1 Requirements

```
Req =
  { t: 'skill', skill, level, boostable? }
  { t: 'combat', level } | { t: 'qp', points }
  { t: 'quest', quest, state: 'started' | 'completed' }
  { t: 'diary', area, tier } | { t: 'ca', tier }
  { t: 'kc', boss, n } | { t: 'item', anyOf: [itemId] } | { t: 'gp', amount }
  { t: 'unlock', id } | { t: 'slayerTask', monster } | { t: 'manual', text }
  { t: 'all', of: [Req] } | { t: 'any', of: [Req] }

evaluate(req, account) → { status: 'met' | 'unmet' | 'unknown', missing: [Req], xpGap }
```

`manual` requirements and anything whose account section is `null` evaluate to `unknown`. The user can tick them off; the answer is stored in `account.manual`.

### 9.2 DPS

An independent implementation of the standard OSRS formulas in integer arithmetic. No code is copied from the wiki DPS calculator.

- Inputs: levels, assumed potion boosts (setting), best prayer the account has unlocked, loadout, attack style, monster row, on-task flag.
- Covers melee, ranged, powered staves, and standard and ancient spells from `spells.json`.
- Gear effects: slayer helmet and black mask, salve amulets, void and elite void, twisted bow, dragon hunter weapons, demonbane weapons, keris, Osmumten's fang, scythe, Tumeken's shadow, crystal armour with the bow of Faerdhinen, inquisitor's, obsidian, powered-staff base damage, tome and smoke staff bonuses, elemental weakness.
- Monster rules: defence roll per style, flat armour, and a table for Zulrah, Kraken, Corporeal Beast and other bosses with damage modifiers.
- Output: DPS, max hit, accuracy, attack interval. The UI labels it an estimate.
- Tests: about 30 loadout and boss pairs with expected values taken from the wiki DPS calculator, tolerance 2 %.

### 9.3 Gear selection

For a boss and each combat style:

1. Candidates are owned, wearable items for the slot.
2. When the wiki has a recommended-equipment table for the boss and style, each slot takes the highest-ranked candidate. DPS breaks ties between equal ranks and fills slots where no listed item is owned.
3. When there is no table, the loadout is chosen by DPS: seed by offensive bonus, then improve one slot at a time for up to three passes. Set bonuses are tried as bundles.
4. Constraints: no shield with a two-handed weapon, ammunition must fit the weapon.
5. The result shows per slot the chosen item, its wiki rank, and the best listed item not owned.

The best style is the one with the highest DPS among styles the wiki lists, or among all three when it lists none.

### 9.4 Upgrades

Candidates are tradeable items the account does not own and can wear, taken from the wiki tables of bosses the account can access. Each is scored by the sum over those bosses of the DPS gain it gives, divided by its price. The list shows the price, the gain per boss, and what it replaces.

Affordable means the price is at most the GP the account owns (section 7). Items above that are listed in a separate "Save up for" group. When the bank is unknown, nothing is filtered by price. For ironman modes the list shows the items without prices or purchase advice.

### 9.5 Boss advisor

The catalogue joins `boss-keys.json` with the Boss page (requirements), the Bossing Ladder (tier, recommended stats), the monster data, money-making guides (GP per hour) and the account's kill count.

Readiness per boss: `locked` when a hard requirement is unmet, `caution` when only recommended stats are short, `ready` otherwise, `unknown` when the needed account data is missing. The list of suggested bosses ranks ready bosses by GP per hour scaled by the account's DPS against the boss, and favours bosses with low kill count in the lowest ladder tier the account has not cleared.

### 9.6 Progress

Goal types: quest, diary tier, combat achievement tier, unlock, gear upgrade, boss to learn, boss to farm. Skill goals are never authored; they appear as the missing requirements of other goals.

```
Goal { id, type, title, wikiPage, requires: Req, soft?: Req,
       rewards: { xp?, qp?, unlocks?, gpPerHour?, dpsGain? }, effortHours, tags }
```

Score = value × readiness ÷ (1 + effort).

- Readiness is 1 when requirements are met. Otherwise it falls with the xp still needed and the number of unmet quests, and unknown requirements count 0.7.
- Value combines a base per type, how many other goals depend on this one, DPS gain, GP per hour gain and fixed weights for quality-of-life unlocks.
- Effort is quest length, training time from a static xp-per-hour table, and GP cost.

The Dashboard shows three groups: "Do now", "Almost there", "Longer term", at most three goals of one type in the top ten, each with its missing requirements and what it leads to.

## 10. Shell, security and stack

- Electron 44 (42 loses support on 2026-10-20). Electron Forge 7 with the webpack plugin stays. JavaScript with ES modules. Vitest for tests.
- Remove the session-wide header rewriting and the forged User-Agent and Referer. Set `app.userAgentFallback` to the app's own User-Agent.
- Content Security Policy: `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://oldschool.runescape.wiki https://tools.runescape.wiki; connect-src 'self'`, with the dev-server additions Forge needs in development.
- `sandbox: true`, `contextIsolation: true`, no node integration. Navigation and `window.open` are blocked; external links go through `openExternal` with a host allow-list.
- No remote scripts. Leaflet is removed with the map.
- No inline event handlers. One delegated listener reads `data-action` attributes.
- Rendering: views return strings from an `html` tag that escapes interpolated values. Typing in an input updates only the list container below it, so inputs keep focus.
- Windows: standard title bar, application menu removed in production. Single-instance lock.
- Settings and account snapshots are JSON files in `userData`, written to a temp file and renamed. The old `localStorage` settings are not migrated.
- Package metadata: name `gearscape`, product name `GearScape`, version `2.0.0`.

## 11. UI

English. The existing visual style, sidebar, cards and gear grid are kept.

| View | Content |
| --- | --- |
| Dashboard | account header with sync chips, Next steps, suggested bosses, best upgrades, current slayer task |
| Account | 24 skills, quest, diary and combat achievement progress, data sources with ages, manual entries |
| Bank | owned gear by slot and style, search, total value, items not counted |
| Bosses | list with readiness filter, kill count, GP per hour; detail with requirements, setups per style, the wiki table with owned marks, upgrades for this boss, wiki links |
| Upgrades | ranked purchases |
| Quests & Diaries | status, missing requirements, recommended order |
| Slayer | current task, setup from owned gear, points and streak |
| Settings | account mode and picker, RuneLite folder, data refresh, potion and prayer assumptions, About |

Every value from sync shows its source and age. The footer carries "Data from the OSRS Wiki".

## 12. Testing

- Unit tests (Vitest) for: properties parser, config reader with allow-list, exporter adapter (using the plugin's published example file), hiscores parser, merge rules, active-account resolution, each wiki parser on a fixture, item normalisation, requirement evaluation, DPS fixtures, gear selection invariants (owned only, wearable only, no two-handed weapon with shield), upgrade ranking, goal scoring.
- A smoke script starts the app with a flag, renders every view against fixture data, and exits non-zero on any renderer error.
- Dev scripts validate the curated tables against live data.

## 13. Removed

`src/data/*` (bosses, bosses-extra, raids, slayer, transport, items, itemPrices, itemIcons, priceService, version, items.json, monsters.json), the World Map and Leaflet, the Gear Browser knowledge cards, the Upgrade Path roadmap, the hand-toggled unlock grids, and the budget builder. Their functions are covered by the Bosses, Bank, Upgrades and Dashboard views driven by wiki data.

## 14. Stages

Each stage ends with passing tests, a working app and one commit.

1. **Foundation.** Electron 44, new directory layout, security fixes, http and cache modules, settings, hiscores, RuneLite config reader, exporter adapter, account store, active-account detection, item mapping and equipment datasets, item normalisation. Views: Account, Bank, Settings. Old views and data removed.
2. **Gear and bosses.** Remaining wiki datasets, curated tables and their scripts, wear requirements, DPS engine, gear selection, boss catalogue and readiness, upgrades. Views: Bosses, Upgrades.
3. **Progress.** Requirement model, quest, diary and combat achievement goals, milestones, scoring. Views: Dashboard, Quests & Diaries, Slayer.
4. **Hardening.** Code review, smoke script, packaged build check, cleanup.

## 15. Risks

- The exporter plugin's format can change. The adapter checks the schema version and the app degrades to the config reader.
- The Bucket API is not declared stable. Parsers validate and keep the last good copy.
- DPS parity with the wiki calculator is approximate. Results are labelled estimates and the wiki ranking is preferred where it exists.
- Wear requirements are extracted from prose. Unknowns are flagged, never guessed.
- The DPS-calculator data files can lag new game content by some weeks. Unknown items are ignored.
- Wiki data is CC BY-NC-SA 3.0. The app shows attribution and is for personal use.
