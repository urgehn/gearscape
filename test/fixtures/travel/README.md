# Travel fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0, except the pages
written for the tests that this README names. Every page from the wiki is cut from answers that
were saved; no test fetches anything. Do not edit a file by hand. To cut them again from the saved
copy, which lies outside the repository:

    node scripts/fixtures/cut-travel-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds 0.94 MB. `test/shared/travel/fixtures.test.js` keeps it under 1.00 MB.

**Nothing here is account data.** The files hold wiki pages, pages written for the tests and
bucket rows of spells, and nothing else. None of it is from a player's RuneLite folder, and no file
has a field for an account name, a bank or an inventory; a test checks that. The accounts of the
tests are invented in the tests themselves.

`test/shared/travel/data.js` hands the pages to the tests as `{ title, revid, timestamp, content }`,
frozen, together with the pages they read where those lie: the task pages of
`test/fixtures/slayer/task-pages.json` (Basilisks and Blue dragons among them), the golden pages
of `test/fixtures/setup/pages` and `test/fixtures/slayer/pages`, and the page Boss of
`test/fixtures/setup/boss.wiki.txt`.

## strategy-pages.json

16 gear-table pages, whole, in a MediaWiki answer of the shape they were fetched in:
`query.pages[]: { pageid, ns, title, revisions: [{ timestamp, slots: { main: { contentmodel, contentformat, content } } }] }`,
in the order of the saved answers `review-opus2-b41c/data/recpages_*.json` (fetched 2026-10-13
without revision ids, so `revid` is `null`); `timestamp` is the time of the revision that was fetched.

| Page | Revision | What the tests read of it |
| --- | --- | --- |
| Barrows/Strategies | 2026-10-09T17:42:00Z | nine bullets, a sub-bullet, a line that is no bullet, the ways by BKR and by Kharyrll, a map whose caption holds bullets |
| King Black Dragon/Strategies | 2026-10-12T20:19:13Z | numbered steps under each bullet, "Games necklace and Wilderness Obelisk", a closing paragraph |
| Callisto/Strategies | 2026-10-08T00:14:52Z | ways that open with "With 90 Magic" and "Players who have completed the Hard or Elite Wilderness Diary" |
| Corporeal Beast/Strategies | 2026-09-24T08:34:13Z | a section of paragraphs only |
| Abyssal Sire/Strategies | 2026-10-06T18:19:24Z | a section of paragraphs only, with a fairy ring code |
| Cerberus/Strategies | 2026-09-30T18:09:47Z | a section of paragraphs only, the first naming no method |
| Chaos Elemental/Strategies | 2026-08-30T15:38:49Z | a way that opens with the hard Wilderness Diary, a map template |
| Demonic gorilla/Strategies | 2026-09-24T01:12:56Z | a section of bullets |
| Kalphite Queen/Strategies | 2026-10-09T17:51:58Z | a section of paragraphs only |
| Zalcano/Strategies | 2026-09-14T14:49:19Z | a table in the section, a LocLine, a house tablet with a scroll of redirection |
| Vardorvis/Strategies | 2026-09-28T12:26:46Z | the ring of shadows, chains by "From there", closing paragraphs |
| Sarachnis/Strategies | 2026-10-02T17:53:07Z | two methods joined by a slash, a player-grown spirit tree |
| Phosani's Nightmare/Strategies | 2026-10-12T01:37:43Z | Slepe by Drakan's medallion |
| Royal Titans/Strategies | 2026-10-07T14:35:37Z | the spirit tree at Port Sarim, a paragraph directly above the bullets |
| Slayer task/Drakes | 2026-10-09T03:57:15Z | the one task page with a "Transportation" section |
| Slayer task/Dark beast | 2026-09-27T19:02:57Z | LocLines of two places |

## task-pages.json

6 Slayer task pages without a gear table, whole, in the same shape, in the order of the saved
answers `stage-3a/data/stpages_0.json` and `stpages_1.json` (fetched 2026-10-13, without revision ids).

| Page | Revision | What the tests read of it |
| --- | --- | --- |
| Slayer task/Hellhounds | 2026-09-28T02:32:46Z | eleven rows, three in the Wilderness whose location cell begins with words before its link, notes with "Requires 76 Sailing" |
| Slayer task/Elves | 2026-09-27T21:20:33Z | a Notes cell over two rows (rowspan), "Only available after starting … and until …" |
| Slayer task/Lizardmen | 2026-07-04T03:17:11Z | a table under the heading of each monster, map templates over many lines |
| Slayer task/Kalphites | 2026-09-15T22:18:08Z | a map template over many lines with pin titles |
| Slayer task/Pyrefiends | 2026-10-06T00:08:40Z | the Smoke Dungeon's "Must have started Desert Treasure I", "Requires either …", a partial completion |
| Slayer task/Monkeys | 2026-07-04T03:17:16Z | Marim and its gates under the heading of Monkey Archer, read with the place page of Marim (the code CLR of a golden line) |

## place-pages.json

18 place pages whose travel sections the tests read, in the same shape with revision ids: Catacombs of Kourend, Corsair Cove Dungeon, Fremennik Slayer Dungeon, God Wars Dungeon, Dragon Nest, Kalphite Lair, Heroes' Guild, Karuulm Slayer Dungeon, Jormungand's Prison, Isle of Souls Dungeon, Marim, Ogre Enclave, Slayer Tower, Taverley Dungeon, Stronghold Slayer Cave, Ruins of Tapoyauik, Waterbirth Island Dungeon, Ungael.
Cut from the saved answers `getting-there/data/pages_*.json` of R3 (question Q1 of the Getting there plan, fetched 2026-10-15), in their order, each page once: the places of the plan's task 2, behaviour 5, and every place of the Blue dragons task of `test/fixtures/slayer/task-pages.json`.

## monster-pages.json

8 monster pages whose `{{LocLine}}` templates the tests read, in the same shape: Baby blue dragon, Brutal blue dragon, Bloodthirsty Cockathrice, Cockatrice, Cockathrice, Killerwatt, Moonlight Cockatrice, Rockslug.
Cut from the saved answers `getting-there/data/pages_*.json` of R3: the monster pages of the Cockatrice category (Bloodthirsty Cockathrice, a monster of a Leagues event, among them), Rockslug, Killerwatt, Baby blue dragon and Brutal blue dragon.

## spells.json

6 rows of the `infobox_spell` bucket in the fields R1 selects (`page_name`, `page_name_sub`, `spellbook`, `json`), in a bucket answer:
the rows of the saved answer `getting-there/data/spells_0.json` of R1 whose page the travel sections of strategy-pages.json link.

## sources.json

10 pages that say what a transport needs, in the same shape: Unlockable content, Spirit tree, Fairy ring, Gnome glider, Xeric's talisman, Minigame Teleport, Drakan's medallion, Konar quo Maten, Rada's blessing, Ring of shadows.
"Unlockable content" is the page as it was saved on 2026-10-12 (`getting-there/data/unlockable.wiki`, copied from the planning
session's `progress-research-7k2/unlockable.wiki`), whole and without revision data: `revid` and `timestamp` are `null`.
The others are cut from the saved answer `getting-there/data/sources_0.json` of R2; "Fairy rings" was asked for and redirects to "Fairy ring".

## stand-in-pages.json

8 pages written for the tests under invented titles ("Test Dungeon", "Testmonster", "Test ring"), in the shapes of the plan's section 2.2. Nothing in them is copied from the wiki: their links name real places and transports, and the pages, their ids, revisions and times are made up (`scripts/fixtures/travel-stand-ins.mjs`). Every cut writes them, whether or not the answers of question Q1 are saved, since they keep shapes the tests of the readers are written on: a "Getting there" and a "Travel" heading, headings inside a section, a LocLine without a link, a Slayer master's table in a column "Locations". In the shape of a MediaWiki answer with revision ids: Test Dungeon, Test Cave, Test Tower, Testmonster, Baby testmonster, Test ring, Test transport system, Test slayer master.

## stand-in-spells.json

2 rows of the `infobox_spell` bucket in the fields R1 selects, written for the tests under invented titles (Test Teleport, Test Ancient Teleport): the books are values the wiki uses, and the shape of `json` is the guess made before R1 was saved (`scripts/fixtures/travel-stand-ins.mjs`).
