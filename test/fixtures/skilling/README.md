# Skilling fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0. Every file here is
cut from answers that were saved on 2026-10-12 and 2026-10-13; no test fetches anything. Do not
edit a file by hand. To cut them again from the saved copy, which lies outside the repository:

    node scripts/fixtures/cut-skilling-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds 0.75 MB. `test/shared/setup/fixtures.test.js` keeps it under 0.90 MB.

**Nothing here is account data.** The files hold wiki pages and the wiki's gear tables. None of
it is from a player's RuneLite folder, and no file has a field for an account name, a bank or an
inventory; a test checks that. The accounts of the tests are invented in the tests themselves
("Test Main"), with the invented banks of `test/fixtures/setup/banks.json`.

The item, equipment and price data the tests read with these files lie in
`test/fixtures/setup`: `scripts/fixtures/cut-setup-fixtures.mjs` cuts them for every fixture
folder and names the 23 pages here (`SKILLING_GOLDEN`), so the slices hold their items and
their prices. `test/shared/setup/data.js` hands all of it to the tests.

## Gear pages

The wikitext of 23 gear pages, whole, as `{ title, revid, timestamp, content }`: the nineteen
skilling places of `src/shared/data/skilling.json`, in its order, then the strategy pages of the
four skilling bosses. Fetched 2026-10-13 without revision ids, so `revid` is `null`;
`timestamp` is the time of the revision that was fetched.

| Page | File | Revision | Gear tables |
| --- | --- | --- | --- |
| Hallowed Sepulchre/Strategies | `pages/hallowed-sepulchre-strategies.json` | 2026-10-01T21:23:50Z | 1 |
| Trouble Brewing/Strategies | `pages/trouble-brewing-strategies.json` | 2025-11-09T20:08:17Z | 1 |
| Golem crafting | `pages/golem-crafting.json` | 2026-10-06T03:32:18Z | 1 |
| Tangleroot/Strategies | `pages/tangleroot-strategies.json` | 2026-10-11T19:27:39Z | 1 |
| Fishing Trawler/Strategies | `pages/fishing-trawler-strategies.json` | 2026-09-25T11:38:49Z | 1 |
| Hunter training | `pages/hunter-training.json` | 2026-10-06T04:51:40Z | 2 |
| Volcanic Mine | `pages/volcanic-mine.json` | 2026-10-09T12:28:01Z | 2 |
| Shooting Stars | `pages/shooting-stars.json` | 2026-09-24T07:33:34Z | 1 |
| Blast mine/Strategies | `pages/blast-mine-strategies.json` | 2026-09-26T13:47:58Z | 1 |
| Sandstone rocks | `pages/sandstone-rocks.json` | 2026-09-02T14:01:17Z | 1 |
| Pay-to-play Prayer training | `pages/pay-to-play-prayer-training.json` | 2026-10-12T07:46:08Z | 2 |
| Guardians of the Rift/Strategies | `pages/guardians-of-the-rift-strategies.json` | 2026-10-12T15:27:02Z | 1 |
| Abyss/Strategies | `pages/abyss-strategies.json` | 2026-10-12T22:06:32Z | 2 |
| Boat combat | `pages/boat-combat.json` | 2026-10-12T06:43:09Z | 1 |
| Blast Furnace/Strategies | `pages/blast-furnace-strategies.json` | 2026-10-04T14:54:53Z | 1 |
| Sorceress's Garden | `pages/sorceress-s-garden.json` | 2026-10-06T23:28:26Z | 1 |
| Chest (Rogues' Castle)/Strategies | `pages/chest-rogues-castle-strategies.json` | 2026-10-11T10:00:46Z | 1 |
| Forestry/Strategies | `pages/forestry-strategies.json` | 2026-08-19T20:27:12Z | 1 |
| Sulliuscep/Strategies | `pages/sulliuscep-strategies.json` | 2026-09-12T23:41:54Z | 2 |
| Tempoross/Strategies | `pages/tempoross-strategies.json` | 2026-09-30T22:39:49Z | 5 |
| Wintertodt/Strategies | `pages/wintertodt-strategies.json` | 2026-09-29T20:54:16Z | 1 |
| Zalcano/Strategies | `pages/zalcano-strategies.json` | 2026-09-14T14:49:19Z | 1 |
| Hespori/Strategies | `pages/hespori-strategies.json` | 2026-09-30T22:33:23Z | 3 |

## The other files

| File | What it is |
| --- | --- |
| `bucket-rows.json` | The 34 raw `recommended_equipment` bucket rows of those pages, in the order of the bucket (fetched 2026-10-12). The k-th row of a page is its k-th gear table. |
| `tool-pages.json` | The pages "Axe" and "Pickaxe", whole, as `[{ title, revid, timestamp, content }]` in that order: the pages whose tables give the tools of `skilling.json` their levels and speeds (docs pages of stage 3a, fetched 2026-10-13). |

| Page | Revision | Revision time | Characters |
| --- | --- | --- | --- |
| Axe | not saved | 2026-09-29T15:22:05Z | 7784 |
| Pickaxe | not saved | 2026-09-29T15:18:25Z | 6769 |
