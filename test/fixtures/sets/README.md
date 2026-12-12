# Fixtures of the set alternative

`golden-picks.json` is a snapshot. It was written once, at `18cba0a`, by `goldenPicks()` of `test/shared/setup/goldenPicks.js`, before task 5 of the set alternative plan moved the sets from `item-conditions.json` to `equipment-sets.json`.

It holds the bank-mode picks of every variant of the thirteen golden pages, off task, for each of the six banks `test/fixtures/setup/banks.json` held then (`early`, `mid`, `late`, `edge`, `void`, `sets`):
- each of the eleven worn slots, as "slot=ownedId:reason";
- the sets worn;
- the special-attack weapons carried.

`select.test.js` holds today's picks to it: the move must leave every pick as it was.

Write it again only in a change that is meant to move picks, and say in that change which picks moved and why.
