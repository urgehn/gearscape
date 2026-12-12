# Prayer fixtures

Content from the OSRS Wiki (https://oldschool.runescape.wiki), CC BY-NC-SA 3.0. Every file here is
cut from pages that were saved on 2026-12-12; no test fetches anything. Do not edit a file by hand.
To cut them again from the saved copy, which lies outside the repository:

    node scripts/fixtures/cut-prayer-fixtures.mjs --saved "<the folder of the saved data>"

The cut is deterministic: a second run changes no byte. As cut, with LF line ends, the folder
holds 0.01 MB. `test/shared/data/bossPrayers.test.js` keeps it under 0.03 MB.

**Nothing here is account data.** The file holds wiki pages, and no field of it is an account name,
a bank or an inventory.

## protect-pages.json

The wikitext of the pages of the three protection prayers, whole, as `[{ title, content }]` in the
order below: the pages the levels of `src/shared/bosses/prayers.js` are held to (the prayer
rulings, P4). Saved in `stage-3b/prayer-text` (one text file per page, without revision data).

| Page | Characters |
| --- | --- |
| Protect from Melee | 2486 |
| Protect from Magic | 2981 |
| Protect from Missiles | 1958 |
