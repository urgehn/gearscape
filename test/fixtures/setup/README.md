# Setup Advisor fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0, and from its
real-time prices API and DPS calculator. Every file here is cut from answers that were saved on
2026-10-12 and 2026-10-13 (the dates below are those of the saved files); no test fetches
anything. Rows are in the shape the API returned them. Do not edit a file by hand. To cut them
again from the saved copy, which lies outside the repository:

    node scripts/fixtures/cut-setup-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. Items that the slices must hold besides
those the pages name are listed in `scripts/fixtures/setup-extra-names.json`; add one there and
cut again when a test needs an item the slices lack. Its list `names` holds item names and item
pages. Its list `equipment` holds names of `equipment.json` rows, written exactly as that file
spells them ("Boots of Brimstone", where the wiki writes "Boots of brimstone"): the curated
tables resolve worn items and weapons by that name, and the cutter stops on one no row carries.
Its map `bankItems` holds items the cutter appends to a bank of `banks.json`, each an id with
the name an item row gives it. The list `names` holds every name of the death table
(`src/shared/data/death-items.json`), so that the table resolves in the slices, and the list
`equipment` every name of a piece, a companion and an enhancer of the sets table
(`src/shared/data/equipment-sets.json`): the cutter refuses to cut while one is missing. Its map
`extraBanks` holds the banks `void`, `sets`, `skiller` and `skiller-low`, which the cutter writes
behind the four of before; one that says `like` holds the items of the bank it names before its own.
Its list `questItems` holds the items the quests of `test/fixtures/progress` need (the item links of their
`items_required` that the saved item rows carry): `scripts/fixtures/cut-progress-fixtures.mjs`
cuts those quests and refuses to cut while the list differs from them. The items the skilling table
(`src/shared/data/skilling.json`) and the groups (`src/shared/data/wiki-groups.json`) name stand in
no list: the cutter reads them off the tables.

As cut, with LF line ends, the folder holds 3.57 MB. `test/shared/setup/fixtures.test.js` keeps
it under 3.6 MB.

The gear pages of stage 3a (the wiki's general Slayer setup and four more) lie in
`test/fixtures/slayer`, those of the Wilderness (six strategy pages) with the three pages of
the death table in `test/fixtures/wilderness`, and those of stage 3b part 2 (nineteen skilling
places and four skilling bosses) in `test/fixtures/skilling`, each folder with a README of its
own. The slices here serve all four folders.

## Golden pages

The wikitext of thirteen gear-table pages, whole, as `{ title, revid, timestamp, content }`. They
were fetched on 2026-10-13 without revision ids, so `revid` is `null`; `timestamp` is the time of
the revision that was fetched.

| Page | File | Revision |
| --- | --- | --- |
| Fortis Colosseum/Strategies | `pages/fortis-colosseum-strategies.json` | 2026-10-11T02:54:38Z |
| Dagannoth Kings/Strategies | `pages/dagannoth-kings-strategies.json` | 2026-10-02T15:48:03Z |
| Inferno/Strategies | `pages/inferno-strategies.json` | 2026-10-10T08:27:34Z |
| Chambers of Xeric/Strategies | `pages/chambers-of-xeric-strategies.json` | 2026-09-28T13:59:58Z |
| Doom of Mokhaiotl/Strategies | `pages/doom-of-mokhaiotl-strategies.json` | 2026-10-01T18:39:12Z |
| Zulrah/Strategies | `pages/zulrah-strategies.json` | 2026-09-27T06:14:48Z |
| Vorkath/Strategies | `pages/vorkath-strategies.json` | 2026-10-08T15:09:45Z |
| Slayer task/Trolls | `pages/slayer-task-trolls.json` | 2026-10-11T14:04:38Z |
| One-defence pure | `pages/one-defence-pure.json` | 2026-10-05T20:25:49Z |
| Free-to-play Melee training | `pages/free-to-play-melee-training.json` | 2026-08-07T01:30:53Z |
| K'ril Tsutsaroth/Strategies | `pages/k-ril-tsutsaroth-strategies.json` | 2026-09-24T01:10:38Z |
| Yama/Strategies | `pages/yama-strategies.json` | 2026-10-02T18:04:53Z |
| Abyssal Sire/Strategies | `pages/abyssal-sire-strategies.json` | 2026-10-06T18:19:24Z |

## The other files

| File | What it is |
| --- | --- |
| `bucket-rows.json` | The 61 raw `recommended_equipment` bucket rows of the thirteen pages, in the order of the bucket (fetched 2026-10-12). The k-th row of a page is its k-th gear table. |
| `weapon-lists.json` | The `weapon` and `2h` cells of all 435 gear tables of the wiki that have one, in the order of the bucket, with the table's page, its `style` (`null` when the row has none or an empty one) and its `tabLabel`: the label of the tab the table stands in on its page, as the page parser of the app reads it from the saved wikitext (`null` outside a tab). The cells are reduced; see below. |
| `item-rows.json` | 3607 raw `infobox_item` bucket rows (fetched 2026-10-13): every item page that carries a name which a cell of the two files above or of the bucket rows of the five Slayer gear pages, the six Wilderness pages and the twenty-three skilling pages, an inventory, worn-gear, rune-pouch or loadout template of the thirteen pages or of those thirty-four, the extra list or the skilling table gives, and every page with an id that a bank holds or that an equipment row of the extra list or the skilling table has. Pages are whole. 3543 of the rows carry the field `value`, the wiki's value of the item: the rows were fetched without it, and the cutter gives each the value of its first numeric id from the answers with the field (fetched 2026-10-13); a row without such an id has no field, as the bucket leaves it out. |
| `equipment.json`, `aliases.json` | 2180 rows of the DPS calculator's `equipment.json` and 756 entries of `equipment_aliases.json` (fetched 2026-10-12): the rows of the ids in `item-rows.json`, every other version of the same name, and every alias with one end among those rows. Most alias keys (recolours, trimmed pieces) have a row of their own in the full file; that row is not here unless its name was kept. |
| `mapping.json`, `latest.json` | The real-time prices API's `mapping` (1440 rows) and `latest` (1432 prices) for the ids in `item-rows.json` and `equipment.json`, in the API's shapes (fetched 2026-10-12). |
| `monster-rows.json` | 289 raw `infobox_monster` bucket rows (fetched 2026-10-13), in the order of the bucket: the rows of 28 monster pages, and every row of the bucket that carries one of 21 Slayer categories (Trolls, Kurask, Turoth, Banshees, Lizards, Cave Horrors, Basilisks, Hydras, Gargoyles, Blue Dragons, Rockslugs, Kalphite, Greater Demons, Lizardmen, Gryphons, Frost Dragons, Lava Dragons, Skeletal Wyverns, Venators, Metal Dragons, Revenants). See the notes below. |
| `boss.wiki.txt`, `ladder.wiki.txt` | The wikitext of the pages `Boss` and `Guide:Bossing Ladder`, whole (fetched 2026-10-12). |
| `money-making.json` | All 642 rows of the `money_making_guide` bucket, reduced to `{ page_name, value }` (fetched 2026-10-12). |
| `combat-achievements.json` | All 655 rows of the `combat_achievement` bucket, reduced to `{ name, tier, monster, id }` (fetched 2026-10-12). |
| `quests.json` | The 232 quest names of the wiki's quest bucket (fetched 2026-10-12). |
| `banks.json` | Eight invented banks, no real account: `early`, `mid` and `late` (amendment section 18.2), `edge`, a handful of items for the rules about task headgear, incomplete sets and broken copies, and a Fighter torso (or), an ornamented copy on a page of its own (the extra list's `bankItems`), and `void` and `sets` of the set alternative plan (5.2), banks of sets at the levels of `late` and `mid`, and `skiller` and `skiller-low` of the stage 3b part 2 plan (section 8), the mid bank with skilling gear, the second at Mining 45 and Attack 30 (the extra list's `extraBanks`). Each is `{ describe, items: [{ id, qty, name }] }`. |
| `set-pages.json` | The 12 pages the sets table `src/shared/data/equipment-sets.json` quotes, whole, as `[{ title, revid, timestamp, content }]` in the order of their first quote (the set alternative plan, 5.2): Void Knight equipment, Elite Void Knight equipment, Crystal equipment, Barrows equipment, Amulet of the Damned, Lizardman shaman/Strategies, Slayer equipment, Justiciar armour, Obsidian armour, Blood Moon armour, Blue Moon armour, Eclipse Moon armour. The pages of its R1 were fetched by its scout on 2026-10-15, the three set pages of the Wilderness design's folder before, all with their revision ids; Slayer equipment and Lizardman shaman/Strategies are a docs page of stage 3a and a gear page, fetched without them (`revid` is `null`). |

## Reduced weapon cells

A cell of `weapon-lists.json` is the bucket cell cut down to what says which items it lists and
how they are separated. Each item token is `[[File:F|link=L]]`: its plink wrapper is gone, and so
is the plain link `[[L|text]]` that repeats its target right after it. The text between tokens is
kept as written, without strip markers and without tags other than line breaks (`<br>`, `<br/>`,
`<br />`, `</br>`). A plain link that names something else stays where it stood.

Picture-only tokens stand side by side on the wiki, so a reduced cell can hold two tokens with
nothing between them, for example `[[File:Occult necklace.png|link=Occult necklace]][[File:Tormented bracelet.png|link=Tormented bracelet]]`.
They are two items. The second is never the link text of the first.

## Monster attributes

The saved `infobox_monster` answer was fetched without the field `attribute`. The cutter adds
it to each row from the DPS calculator's `monsters.json`: the attributes of the monster with the
same name and version, else of the first monster with the same name; an empty list where the
calculator lists the monster without any. A row whose monster the calculator does not have gets
no `attribute` field at all. The field is therefore not what the bucket answered, only what it
is expected to answer.

## Monster attacks

The rows also carry the fields `attack_style` and `max_hit` where the infobox_monster bucket of
the prayer rulings (fetched 2026-12-12, with those fields) has them: the cutter takes
them from that bucket's row of the same `page_name_sub` (of two, the one with the same ids), through
`loadSaved()`. A row that bucket lacks, or whose monster has no attack style there, has no field,
as the bucket leaves an empty field out. The app reads them into a row's `attacks`
(`src/shared/bosses/attacks.js`).

Read with the app's `normaliseMonsterRows()`, a row without the field is a monster without
attributes, as in a bucket answer that carries the field. `test/fixtures/slayer/calc-monsters.json`
holds the calculator's monsters these rows are named after, for the tests that need the other
reading: attributes filled in by the app's `mergeAttributes()`, and not known (`null`) for a
monster the calculator does not have.
