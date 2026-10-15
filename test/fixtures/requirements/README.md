# Requirement fixtures

`boss-rows.json` is what `parseBossPage()` of `src/shared/bosses/bossPage.js` read from the
fixture page `test/fixtures/setup/boss.wiki.txt` at commit 7b1343a, before the grammar of
requirement lines moved to `src/shared/requirements/wikiReq.js` (stage 3b part 1 plan, task 3):
97 rows, one a line, written with `JSON.stringify`. `test/shared/requirements/wikiReq.test.js`
holds the page as read today to it, so the move changes nothing the Boss page says.

Do not edit it by hand. Where a later change to the Boss page's reading is meant, write the rows
again from the page and say in the commit what changed.

Nothing here is account data: the rows are read from a wiki page.
