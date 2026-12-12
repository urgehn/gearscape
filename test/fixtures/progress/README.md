# Progress fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0, and the names of
RuneLite's `Quest` enum (BSD 2-Clause License). Every file here is cut from answers saved on
2026-10-15 by `scripts/data/fetch-3b.mjs` (the folder `stage-3b/data` of the saved
copy), the Combat Achievement bucket saved on 2026-10-12 and the page "Unlockable content"
saved on 2026-10-12; no test fetches anything. Do not edit a file by hand. To cut them
again from the saved copy, which lies outside the repository:

    node scripts/fixtures/cut-progress-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds 1.55 MB.

**Nothing here is account data.** The files hold wiki pages, wiki bucket rows and the names of a
source file. `sections.json` is invented: the diary tiers, Combat Achievement tasks and open
quests of the eight synthetic banks of `test/fixtures/setup/banks.json`, which are no account
either. `test/shared/progress/data.js` hands all of it to the tests.

## Pages

Each `.wiki.txt` page file begins with the line `<!-- <title> rev <revid> <timestamp> -->`, which
is no part of the page's text.

| Page | File | Revision | Revision time | Characters |
| --- | --- | --- | --- | --- |
| Western Provinces Diary | `diaries/western-provinces-diary.wiki.txt` | 15366405 | 2026-10-05T23:23:48Z | 22336 |
| Morytania Diary | `diaries/morytania-diary.wiki.txt` | 15372067 | 2026-10-13T17:16:21Z | 23150 |
| Lumbridge & Draynor Diary | `diaries/lumbridge-draynor-diary.wiki.txt` | 15362921 | 2026-10-03T16:11:45Z | 20754 |
| Kourend & Kebos Diary | `diaries/kourend-kebos-diary.wiki.txt` | 15366020 | 2026-10-05T20:28:32Z | 18976 |
| Optimal quest guide | `optimal-quest-guide.wiki.txt` | 15358869 | 2026-09-30T12:59:44Z | 70930 |
| Template:Optimal quest guide/Recommended Quests | `recommended-quests.wiki.txt` | 15302834 | 2026-08-16T06:38:50Z | 11204 |
| Combat Achievements | `combat-achievements.wiki.txt` | 15372533 | 2026-10-14T17:05:54Z | 29086 |
| Module:Combat Achievements/completion.json | `ca-completion.json` | 15325694 | 2026-08-31T00:44:46Z | 8703 |

## The other files

| File | What it is | Saved file |
| --- | --- | --- |
| `globals.json` | The wiki's globals the pages above write as `{{Globals|<key>}}`, as R4 expanded them: `{ [key]: number }`, 21 keys ("quest points", "quests", "ca total tasks", and per Combat Achievement tier "ca <tier> tasks", "ca <tier> task points" and "ca <tier> points", the Grandmaster tier written "gm"). | `stage-3b/data/globals_0.json` (R4) |
| `ca-rows.json` | The 655 rows of the `combat_achievement` bucket, whole, every field it was fetched with (`page_name`, `id`, `name`, `tier`, `monster`, `type`, `task`), in the order of the bucket. | `progress-research-7k2/ca_0.json`, `ca_500.json` |
| `ca-completion.json` | The page "Module:Combat Achievements/completion.json" as `{ title, revid, timestamp, content }`: the wiki's completion figure of each task (a percentage), keyed by the task's id, as the page's JSON text. The list of every task (`{{Combat Achievements list}}`, which invokes Module:Combat Achievements) reads it. | `stage-3b/data/ca_completion_0.json` (R7) |
| `quest-rows.json` | 151 raw rows of the `quest` bucket, every field: those of "Dragon Slayer II", "Recipe for Disaster", "Monkey Madness II", "Desert Treasure II - The Fallen Empire", "Song of the Elves", "Lunar Diplomacy", "Animal Magnetism", "Nature Spirit", "Ghosts Ahoy", "Cook's Assistant" (the last as the rows of its pages "Recipe for Disaster/…", the eleven of its full guide among them), of every quest the four diary pages link to, of every quest a row of `src/shared/data/milestones.json` names, and of every quest the requirements of a row kept link to, until no row adds one (the closure). In the order of the bucket. | `stage-3b/data/quests_0.json` (R2) |
| `quest-list.html` | The rendered quest list (`Quests/List`), cut to its three tables of quests in the page's own markup, each behind its heading: the free-to-play and the members' table with the rows of the quests of `quest-rows.json` and of "Recipe for Disaster", and the miniquest table with every row. 151 rows. | `stage-3b/data/questlist_0.json` (R3) |
| `quest-enum.json` | `{ commit, file, names }`: the 213 display names of RuneLite's `Quest` enum in its order, read by the cutter's own pattern from the source at commit e98399f931c60bfa8e42f924da850f508ec8e00d. | `stage-3b/data/rl_Quest.java`, `rl_quest_commit.json` (R8) |
| `milestone-leads.json` | `{ pages, redirects }`: the lead sections of the 71 pages of `scripts/data/milestone-pages.json` as `{ title, revid, timestamp, content }`, and the 5 titles the wiki led to another page. | `stage-3b/data/leads_0.json`, `leads_1.json` (R5, R6) |
| `unlockable-content.wiki.txt` | The page "Unlockable content", whole, as Getting there saved it (without revision data, so without a first line naming it). | `getting-there/data/unlockable.wiki` |
| `sections.json` | Invented. Per bank: `diaries` (the twelve areas as the exporter names them, each tier done or not), `caDone` (the ids of the Combat Achievement tasks done, per tier: the lowest ids of the tier in `ca-rows.json`), `openQuests` (quests left open besides the one `scripts/smoke-profile.mjs` leaves open). | — |

The banks of `sections.json`:

| Bank | Diary tiers done (areas) | Combat Achievement tasks done |
| --- | --- | --- |
| early | easy 0, medium 0, hard 0, elite 0 | Easy 0, Medium 0, Hard 0, Elite 0, Master 0, Grandmaster 0 |
| mid | easy 8, medium 8, hard 2, elite 0 | Easy 41, Medium 64, Hard 30, Elite 0, Master 0, Grandmaster 0 |
| late | easy 12, medium 12, hard 12, elite 5 | Easy 41, Medium 64, Hard 89, Elite 166, Master 173, Grandmaster 40 |
| edge | easy 8, medium 8, hard 2, elite 0 | Easy 41, Medium 64, Hard 30, Elite 0, Master 0, Grandmaster 0 |
| void | easy 12, medium 12, hard 12, elite 5 | Easy 41, Medium 64, Hard 89, Elite 166, Master 173, Grandmaster 40 |
| sets | easy 8, medium 8, hard 2, elite 0 | Easy 41, Medium 64, Hard 30, Elite 0, Master 0, Grandmaster 0 |
| skiller | easy 8, medium 8, hard 2, elite 0 | Easy 41, Medium 64, Hard 30, Elite 0, Master 0, Grandmaster 0 |
| skiller-low | easy 8, medium 8, hard 2, elite 0 | Easy 41, Medium 64, Hard 30, Elite 0, Master 0, Grandmaster 0 |

`edge` is `mid` with "Monkey Madness II" and "Song of the Elves" open. `void` and `sets`, the banks of the set alternative plan, are `late` and `mid`;
`skiller` and `skiller-low` of the stage 3b part 2 plan are `mid`.

The 522 items the fixture quests need (the item links of their `items_required` that the saved
item rows carry) are in the list `questItems` of `scripts/fixtures/setup-extra-names.json`, so the
slices of `test/fixtures/setup` hold them; this cutter refuses to cut while that list differs.
