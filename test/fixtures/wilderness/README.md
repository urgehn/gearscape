# Wilderness fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0. Every file here is
cut from answers that were saved on 2026-10-12 and 2026-10-13; no test fetches anything. Do not
edit a file by hand. To cut them again from the saved copy, which lies outside the repository:

    node scripts/fixtures/cut-wilderness-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds 0.24 MB. `test/shared/setup/fixtures.test.js` keeps it under 0.30 MB.

**Nothing here is account data.** The files hold wiki pages and the wiki's gear tables. None of
it is from a player's RuneLite folder, and no file has a field for an account name, a bank or an
inventory; a test checks that. The accounts of the tests are invented in the tests themselves
("Test Main"), with the invented banks of `test/fixtures/setup/banks.json`.

The item, equipment, price and monster data the tests read with these files lie in
`test/fixtures/setup`: `scripts/fixtures/cut-setup-fixtures.mjs` cuts them for every fixture
folder and names the six pages here (`WILDERNESS_GOLDEN`), so the slices hold their items, their
prices and the monster rows of their bosses. `test/shared/setup/data.js` hands all of it to the tests.

## Strategy pages

The wikitext of six strategy pages, whole, as `{ title, revid, timestamp, content }`: five bosses
fought in the Wilderness and the King Black Dragon, which is reached through it (Wilderness plan
D21). Saved in `review-opus2-b41c/data/recpages_*.json` (fetched 2026-10-13 without revision ids,
so `revid` is `null`); `timestamp` is the time of the revision that was fetched.

| Page | File | Revision | Gear tables |
| --- | --- | --- | --- |
| Vet'ion/Strategies | `pages/vet-ion-strategies.json` | 2026-08-20T07:45:02Z | 1 |
| Calvar'ion/Strategies | `pages/calvar-ion-strategies.json` | 2026-10-09T21:22:39Z | 1 |
| Callisto/Strategies | `pages/callisto-strategies.json` | 2026-10-08T00:14:52Z | 2 |
| Chaos Elemental/Strategies | `pages/chaos-elemental-strategies.json` | 2026-08-30T15:38:49Z | 2 |
| Crazy archaeologist/Strategies | `pages/crazy-archaeologist-strategies.json` | 2026-08-24T16:48:49Z | 1 |
| King Black Dragon/Strategies | `pages/king-black-dragon-strategies.json` | 2026-10-12T20:19:13Z | 5 |

## The other files

| File | What it is | Saved file |
| --- | --- | --- |
| `bucket-rows.json` | The 12 raw `recommended_equipment` bucket rows of the six pages, in the order of the bucket (fetched 2026-10-12). The k-th row of a page is its k-th gear table. | `critic-9c41/receq.json` |
| `death-pages.json` | The pages "(broken)", "(l)", "Perdu", whole, as `[{ title, revid, timestamp, content }]` in that order: the pages the death table `src/shared/data/death-items.json` is held to (Wilderness plan 5.3). Fetched 2026-10-13 with their revision ids; the first line of the saved file, which names the page and its revision, is not part of `content`. | `wilderness/wiki/_broken_.wiki.txt`, `_l_.wiki.txt`, `Perdu.wiki.txt` |

| Page | Revision | Revision time | Characters |
| --- | --- | --- | --- |
| (broken) | 15368866 | 2026-10-08T22:16:15Z | 8637 |
| (l) | 15350283 | 2026-09-18T09:45:07Z | 4840 |
| Perdu | 15367239 | 2026-10-06T23:03:33Z | 13416 |
