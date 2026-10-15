# Slayer fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0, from its DPS
calculator, from RuneLite's Slayer plugin and from the Account Data Exporter plugin. Every file
here is cut from answers and files that were saved on 2026-10-12 and 2026-10-13; no test fetches
anything. Do not edit a file by hand. To cut them again from the saved copy, which lies outside
the repository:

    node scripts/fixtures/cut-slayer-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds 0.43 MB. `test/shared/slayer/fixtures.test.js` keeps it under 0.60 MB.

**Nothing here is account data.** The files hold wiki pages, wiki data and the task names the
two plugins have in their source code. None of it is from a player's RuneLite folder, and no
file has a field for an account name, a bank or an inventory; a test checks that. The accounts
of the tests are invented in the tests themselves ("Test Main"), with the invented banks of
`test/fixtures/setup/banks.json`.

The item, equipment, price and monster data the tests read with these files lie in
`test/fixtures/setup`: `scripts/fixtures/cut-setup-fixtures.mjs` cuts them for both folders,
and its `monster-rows.json` holds every monster row of the 21 Slayer categories the Slayer
tests use. `test/shared/setup/data.js` hands all of it to the tests.

## Gear pages

The wikitext of five gear-table pages, whole, as `{ title, revid, timestamp, content }`: the
wiki's general Slayer setup, a task page with gear tables of its own, the strategy page of a
special monster and those of two Slayer bosses. Saved in `review-opus2-b41c/data/recpages_*.json`
(fetched 2026-10-13 without revision ids, so `revid` is `null`); `timestamp` is the time of the
revision that was fetched.

| Page | File | Revision | Gear tables |
| --- | --- | --- | --- |
| Slayer training | `pages/slayer-training.json` | 2026-10-12T15:26:27Z | 5 |
| Slayer task/Kurasks | `pages/slayer-task-kurasks.json` | 2026-09-17T09:34:16Z | 3 |
| Basilisk Knight/Strategies | `pages/basilisk-knight-strategies.json` | 2026-10-05T21:43:57Z | 3 |
| Alchemical Hydra/Strategies | `pages/alchemical-hydra-strategies.json` | 2026-09-28T18:23:37Z | 2 |
| Grotesque Guardians/Strategies | `pages/grotesque-guardians-strategies.json` | 2026-09-26T21:54:06Z | 2 |

## The other files

| File | What it is | Saved file |
| --- | --- | --- |
| `bucket-rows.json` | The 15 raw `recommended_equipment` bucket rows of the five pages, in the order of the bucket (fetched 2026-10-12). The k-th row of a page is its k-th gear table. | `critic-9c41/receq.json` |
| `task-list.json` | The wiki's list of the pages under `Slayer task/`, as it answered: `query.allpages[]: { pageid, ns, title }`, 85 titles (fetched 2026-10-13). | `stage-3a/data/slayertask_pages.json` |
| `task-pages.json` | 8 of the 69 task pages that have no gear table, whole, in a MediaWiki answer of the shape they were fetched in: `query.pages[]: { pageid, ns, title, revisions: [{ timestamp, slots: { main: { content } } }] }`, in the order of the saved answers (fetched 2026-10-13, without revision ids). `Slayer task/Dragons` is a list of other task pages and has no Slayer infobox. | `stage-3a/data/stpages_0.json`, `stpages_1.json` |
| `categories.json` | The 118 Slayer categories of the wiki's monster data. Derived, not fetched: it is the list `categories` that the app's `normaliseMonsterRows()` (`src/shared/bosses/monsters.js`) returns for all 3275 rows of the saved `infobox_monster` bucket (fetched 2026-10-13): each category once, without footnote markers, without "No" and "None", sorted without regard to case. The monsters dataset of the app lists the same. | `review-opus2-b41c/data/mon_all.json` |
| `task-names.json` | `{ runelite: [152 names], exporter: [131 names] }`: the task names of RuneLite's Slayer plugin (its `Task` enum), and those of the Account Data Exporter (its table of the game's task names, in the order of that file, comment lines left out). The exporter names a boss task "Boss". | `review-opus2-b41c/data/rl_task_names.json`, `stage-3a/data/ade_slayer_task_names.properties` |
| `slayer-equipment.json` | The page `Slayer equipment`, whole, in a MediaWiki answer of the shape it was fetched in (fetched 2026-10-13). | `stage-3a/data/docs_0.json` |
| `lead-pages.json` | The lead sections (section 0: the infobox and the text before the first heading) of 14 monster pages, in a MediaWiki answer of the shape they were fetched in, in the order of the saved answer (fetched 2026-10-13, without revision ids and without timestamps). | `stage-3a/data/leads_0.json` |
| `calc-monsters.json` | 225 monsters of the DPS calculator's `monsters.json`, cut to `{ name, version, attributes }`, in the order of that file (fetched 2026-10-12): every monster whose name a row of `test/fixtures/setup/monster-rows.json` has. | `wiki-research-7f3a/dl/tools_monsters.json` |

## Monster attributes

The saved `infobox_monster` answer was fetched without the field `attribute`, so the fixtures
take attributes from the calculator, in two readings. `monsterRows()` of
`test/shared/setup/data.js` reads `test/fixtures/setup/monster-rows.json`, where the cutter wrote
the field into every row whose monster the calculator lists: a row without it is then a monster
without attributes, as in a bucket answer that carries the field. `monsterRows({ attributes: true })`
is what the app holds when the bucket came without the field: the same rows with the attributes
the app's `mergeAttributes()` takes from `calc-monsters.json`, and `null`, not known, for a
monster the calculator does not have (a "Bloodthirsty" or "(Echo)" version, for example).
