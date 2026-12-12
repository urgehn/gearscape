# GearScape — No blank cells in "From my bank" (as built)

**The report.** The user, 2026-10-16, with two pictures of Zulrah: "I see empty spaces where the wiki has items. The whole point of using my own bank is to use the best in slot gear I have in the bank, which takes over from the wiki's. This goes for absolutely every gear setup."

**What was wrong.** The set alternative plan (D2, D3, D5, D8, Q5) gave a cell a stand-in only where a table of the page names its item, and only an item that table knows. Every other cell whose item the bank lacks stayed blank, food and potions of a class ran out after one member, and a switch the setup already wears left its slot empty. On the user's own bank about 2,300 cells of 572 inventories were blank.

**This note amends that plan.** Where the two differ, this one holds.

## The rules

1. **A gear cell takes the bank's best item for its job** (`src/shared/setup/takeover.js`), in this order:
   1. a version of the item itself: without its upgrade, its recolour or its charges, or a lower tier of a diary reward (`version`);
   2. what the tables that name the item give, in the order of the set alternative plan (`cell`, `listed`, `fill`, `row`);
   3. what the page's setup of the item's style wears in that slot (`page`);
   4. the bank's best of the slot and the style, by the estimate that fills a slot of a setup (`bank`).
2. **A special-attack cell** takes a special-attack weapon of the page (`special`, `carried`), then one the wiki's tables list as such for other fights, the most listed first (`anySpecial`).
3. **The job may be done already.** Where the best item for it is worn by the setup or packed in the same inventory, the cell is *covered* and takes no weaker second item.
4. **An inventory written for another style.** Where the setup on screen wears the gear the inventory packs as switches, its cells carry the gear of another style the page has a whole table of, the first the inventory does not pack and the bank holds a weapon of (`INV_SWITCH_SWAP`).
5. **Food and potions go on to the next of their class** when the wiki's runs out (`INV_SUB_SHORT`). The classes gained `also` (offered after every member) and `counts` (packed by the wiki for the job, never offered: what a raid or one boss gives out).
6. **A slot nothing fills holds more to heal with** (`INV_SPARE`), in every fight. A skilling activity keeps its free slots.

## What stays without a stand-in

- A tool, a teleport and other items carried for something of their own (`OWN_JOB`), a poisoned weapon, and pieces of Guthan's. The slot still holds food.
- A set piece of Void, crystal armour, Dharok's or Shayzien (5) is worn with its whole set or not at all. A bank whose only melee helm is Dharok's therefore still has an empty helm slot. That rule is older than this work and was left as it is.
- In the Wilderness nothing over the user's limit is worn or packed, so a slot can stay empty there, and the slot says why.

## How it is checked

- `checkInventory()` fails on a slot left empty while food is left in the bank, on a covered cell whose item is not in use, on a spare slot that holds nothing to heal with, and on counts above what the bank holds.
- The dry run (`scripts/dry-run-sets.mjs`) reads every inventory of every activity with a reading of its own: `slotLeftEmpty`, `switchLeftEmpty`, `specialLeftEmpty`, `coveredWrong`, `standInNotDrawn`, `standInWrongRole`, `standInInRecommended`. All are 0 for the four invented banks.
- With the user's own bank 6 cells are still blank: the knife at Wintertodt and the teleport crystal at Zalcano (skilling), and the second Divine rune pouch the wiki writes in four inventories of the Phantom Muspah, of which a player has one.

Recommended stays the wiki as written.
