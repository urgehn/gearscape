# Travel fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0, except the pages
written for the tests that this README names. Every page from the wiki is cut from answers that
were saved; no test fetches anything. Do not edit a file by hand. To cut them again from the saved
copy, which lies outside the repository:

    node scripts/fixtures/cut-travel-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds 0.57 MB. `test/shared/travel/fixtures.test.js` keeps it under 0.70 MB.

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

5 Slayer task pages without a gear table, whole, in the same shape, in the order of the saved
answers `stage-3a/data/stpages_0.json` and `stpages_1.json` (fetched 2026-10-13, without revision ids).

| Page | Revision | What the tests read of it |
| --- | --- | --- |
| Slayer task/Hellhounds | 2026-09-28T02:32:46Z | eleven rows, three in the Wilderness whose location cell begins with words before its link, notes with "Requires 76 Sailing" |
| Slayer task/Elves | 2026-09-27T21:20:33Z | a Notes cell over two rows (rowspan), "Only available after starting … and until …" |
| Slayer task/Lizardmen | 2026-07-04T03:17:11Z | a table under the heading of each monster, map templates over many lines |
| Slayer task/Kalphites | 2026-09-15T22:18:08Z | a map template over many lines with pin titles |
| Slayer task/Pyrefiends | 2026-10-06T00:08:40Z | the Smoke Dungeon's "Must have started Desert Treasure I", "Requires either …", a partial completion |

## place-pages.json

3 place pages whose travel sections the tests read, in the same shape with revision ids: Test Dungeon, Test Cave, Test Tower.
These are written for the tests under invented titles, in the shapes of the plan's section 2.2, because the answers of question Q1 of the Getting there plan are not saved (the user has not agreed to its requests yet). Nothing in them is copied from the wiki. Their links name real places and transports; the pages, their ids, revisions and times are made up (`scripts/fixtures/travel-stand-ins.mjs`). Once Q1 is answered, a new cut takes the saved pages instead: Taverley Dungeon, Fremennik Slayer Dungeon, Slayer Tower and the other places of the plan's task 2, behaviour 5.

## monster-pages.json

2 monster pages whose `{{LocLine}}` templates the tests read, in the same shape: Testmonster, Baby testmonster.
These are written for the tests under invented titles, in the shapes of the plan's section 2.2, because the answers of question Q1 of the Getting there plan are not saved (the user has not agreed to its requests yet). Nothing in them is copied from the wiki. Their links name real places and transports; the pages, their ids, revisions and times are made up (`scripts/fixtures/travel-stand-ins.mjs`). Once Q1 is answered, a new cut takes the saved pages instead: the Cockatrice and the other monster pages of its category, Rockslug, Killerwatt, Baby blue dragon and Brutal blue dragon.

## spells.json

2 rows of the `infobox_spell` bucket in the fields R1 selects (`page_name`, `page_name_sub`, `spellbook`, `json`), in a bucket answer:
rows written for the tests under invented titles, because the answers of question Q1 of the Getting there plan are not saved (the user has not agreed to its requests yet). Nothing in them is copied from the wiki; the books are values the wiki uses, and the shape of `json` is a guess (`scripts/fixtures/travel-stand-ins.mjs`). Once Q1 is answered, a new cut takes the saved rows instead: the rows of the spells the strategy fixtures name.

## sources.json

4 pages that say what a transport needs, in the same shape: Unlockable content, Test ring, Test transport system, Test slayer master.
"Unlockable content" is the page as it was saved on 2026-10-12 (`getting-there/data/unlockable.wiki`, copied from the planning
session's `progress-research-7k2/unlockable.wiki`), whole and without revision data: `revid` and `timestamp` are `null`.
The others are pages written for the tests under invented titles, in the shapes of the plan's section 2.2, because the answers of question Q1 of the Getting there plan are not saved (the user has not agreed to its requests yet). Nothing in them is copied from the wiki. Their links name real places and transports; the pages, their ids, revisions and times are made up (`scripts/fixtures/travel-stand-ins.mjs`). Once Q1 is answered, a new cut takes the saved pages instead: Fairy rings, Spirit tree, Konar quo Maten, the Ring of shadows and the other sources of the plan's task 2, behaviour 5.
