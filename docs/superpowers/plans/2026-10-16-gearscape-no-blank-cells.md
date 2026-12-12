# GearScape — No blank cells in "From my bank" (as built)

**The report.** The user, 2026-10-16, with two pictures of Zulrah: "I see empty spaces where the wiki has items. The whole point of using my own bank is to use the best in slot gear I have in the bank, which takes over from the wiki's. This goes for absolutely every gear setup."

**What was wrong.** The set alternative plan (D2, D3, D5, D8, Q5) gave a cell a stand-in only where a table of the page names its item, and only an item that table knows. Every other cell whose item the bank lacks stayed blank, food and potions of a class ran out after one member, and a switch the setup already wears left its slot empty. On the user's own bank about 2,300 cells of 572 inventories were blank.

**This note amends that plan.** Where the two differ, this one holds.

## The rules

1. **A gear cell takes the bank's best item for its job** (`src/shared/setup/takeover.js`), in this order:
   1. a version of the item itself: without its upgrade, its recolour or its charges, or another tier of a diary reward (`version`);
   2. what the tables that name the item give, in the order of the set alternative plan (`cell`, `listed`, `fill`, `row`);
   3. what the page's setup of the item's style wears in that slot (`page`);
   4. the bank's best of the slot and the style, by the estimate that fills a slot of a setup (`bank`).
2. **A special-attack cell** takes a special-attack weapon of the page (`special`, `carried`), then one the wiki's tables list as such for other fights, the most listed first (`anySpecial`).
3. **The job may be done already.** Where the best item for it is worn by the setup or packed in the same inventory, or an item that is worn or packed stands as high in the wiki's lists as the best that is free (the last section), the cell is *covered* and takes no weaker second item, however many copies are held. The one exception: where the wiki packs a second kind of weapon beside the one in use (a crossbow beside a bow) and its table lists one of that kind the bank has free and can load, that one is packed too.
4. **An inventory written for another style.** Where the setup on screen wears the gear the inventory packs as switches, its cells carry the gear of another style the page has a whole table of, the first the inventory does not pack and the bank holds a weapon of (`INV_SWITCH_SWAP`).
5. **Food and potions go on to the next of their class** when the wiki's runs out (`INV_SUB_SHORT`). The classes gained `also` (offered after every member) and `counts` (packed by the wiki for the job, never offered: what a raid or one boss gives out).
6. **A slot nothing fills holds more to heal with** (`INV_SPARE`), in every fight. A skilling activity keeps its free slots.

## The rules the review added

Two reviewers read the first version against the rules and the wiki. What they found is fixed, and these rules came of it.

- **An item with a job of its own** (`src/shared/setup/itemJobs.js`) is replaced only by what does that job: a pickaxe by the best pickaxe, a chinchompa by a chinchompa, Emberlight by Arclight (`job`, `INV_SWITCH_JOB`). The list is written by hand from the wiki's item pages. A special attack has a job too: a Dragon warhammer, packed to lower the defence, is replaced by what lowers it before anything that only hits hard.
- **An enchanted bolt is packed for its gem.** Ruby bolts never stand in for Sapphire bolts.
- **Ready before better.** A weapon with its ammunition and its charges comes before a better one without them. Where only the latter is held it is packed, and the slot says what is missing (`INV_SWITCH_NO_AMMO`).
- **A weapon that stands in brings its ammunition.** Where nothing it fires is worn or packed, the bank's best fitting stack takes the slot of the wiki's ammunition, else the first free slot (`ammo`, `INV_SWITCH_FIRES`). Without a free slot the weapon says what to bring (`INV_SWITCH_AMMO`).
- **Ammunition has tiers.** A Rune crossbow fires no dragon bolts and a Magic shortbow no dragon arrows (`weapons.js`, from the wiki's Arrows and Bolts pages). This holds for the worn slots as well.
- **A piece of another style** stands in only where it gives the style something: an attack bonus of at least 5 or any strength or damage bonus (`ALL_ROUND_ATTACK`). A Fire cape is no ranged cape.
- **Super attack and Super strength** take turns over the cells of a Super combat potion. One cell alone takes what one potion can do.
- **Venom.** Any poison cure takes the place of an anti-venom and says that it takes two doses (`INV_VENOM_TO_POISON`); for the count of supplies only Antidote++ is enough. An anti-venom takes the place of a poison cure.

## What stays without a stand-in

- An item with an effect nothing else in the bank has (a holy book, a Lightbearer, a teleport), a poisoned weapon, and pieces of Guthan's. The slot still holds food.
- Teleports out of a fight (a Royal seed pod, an Ectophial) do not stand in for each other yet.
- A set piece of Void, crystal armour, Dharok's or Shayzien (5) is worn with its whole set or not at all. A bank whose only melee helm is Dharok's therefore still has an empty helm slot. That rule is older than this work and was left as it is.
- In the Wilderness nothing over the user's limit is worn or packed, so a slot can stay empty there, and the slot says why.

## How it is checked

- `checkInventory()` fails on a slot left empty while food is left in the bank, on a covered cell whose item is not in use, on a spare slot that holds nothing to heal with, and on counts above what the bank holds.
- The dry run (`scripts/dry-run-sets.mjs`) reads every inventory of every activity with a reading of its own: `slotLeftEmpty`, `switchLeftEmpty`, `specialLeftEmpty`, `coveredWrong`, `standInNotDrawn`, `standInWrongRole`, `standInInRecommended`, `setNotWorn`. All are 0 for the six invented banks (`void` and `sets` since the review of the set tabs).
- `standIns.test.js` walks every inventory of the golden pages with six banks, two of them with three copies of everything: nothing is packed twice or beside the one worn, and a job is done only by what its own hand-written list allows.
- With the user's own bank 6 cells are still blank: the knife at Wintertodt and the teleport crystal at Zalcano (skilling), and the second Divine rune pouch the wiki writes in four inventories of the Phantom Muspah, of which a player has one.

Recommended stays the wiki as written.

## Better than a lower row (2026-12-12)

A blank slot was one way the bank lost to the wiki's list. The other was a slot filled with the wrong item: at the Abyssal Sire the ranged necks are Necklace of rupture, Amulet of fury, Amulet of glory, so a bank with a Necklace of anguish wore the fury. On the user's own bank 45 slots were like that: Climbing boots beside Primordial boots, Barrows gloves beside Ferocious gloves, Ava's accumulator beside Dizana's quiver.

`better.js` settles it by the wiki's own order, counted over the lists of a slot in all gear tables, as the order of weapons always was: an item the list does not name replaces the listed pick where at least five lists place one of the two above the other, nine of ten of those place it higher, and so do more than half of all lists that name both (`WIKI_ABOVE`, with the count in its sentence). A list that names two items side by side speaks for neither: 50 lists place the Oathplate chest above the Bandos chestplate, one below and 14 beside it. It is kept narrow, because a list can leave an item out on purpose.

A listed pick gives way to two things more:

- **What stands above a higher row of the same list.** At Sarachnis the list has a Fire cape and, two rows below, the imbued god capes. The lists that name an Infernal cape and a god cape are mostly lists for magic, and say nothing of melee; but the wiki places the Infernal cape above the Fire cape in 128 of 140 lists, and this list the Fire cape above the god capes. The sentence then names the Fire cape and its row. The higher item must be there for its bonuses in this style, and the lists of the two themselves must not speak against it.
- **What loses in nothing.** Where fewer than five lists name the two and none of them places the held item lower, the bonuses settle it: more strength or attack of the style, and no less of either, of prayer or of any defence (`HELD_BETTER`, which names the bonus). No list names Eternal boots and Climbing boots.

A listed pick stays where one of these holds:

- The wiki's first choice stands, but in a table for modest gear, whose first choice is modest too. A table says so itself ("Budget", "Low level", "Mid level", "Entry level"), or `variant-rules.json` names it for what it lists, with the reason: so far the Mimic's "Melee", whose first choices are an Amulet of fury and Barrows gloves. The one table of the Theatre of Blood's entry mode has an imbued god cape as its only cape; its inventory carries a trident and no second cape, so that choice stands.
- The table has a purpose of its own (a tank, prayer, a pure, a tribrid, one set). Modest gear that also saves prayer is modest first (the Giant Mole's "Melee (Budget)", in full "Melee & Prayer Budget"), and "Defence" closes a table only as its whole name, "1 Defence" or "Defence pure": in "Melee - Defence reduction" it is the monster's.
- The table is for switching between styles. Its Barrows gloves are chosen for all three at once, so multi-style tables stay closed, with one line drawn narrower than the ruling: such a table has a cell of two parts in a worn slot. A table whose only cells of two parts hold weapons and their ammunition (Nex "Ranged", TzTok-Jad "Ranged") switches nothing that is worn, and is open.
- The item is worn for an effect or a protection (Serpentine helm, dragonfire shields, Lightbearer, task headgear). What has a teleport besides, and is listed for its bonuses, gives way: an Ardougne cloak, a Mythical cape, a Ring of shadows, an Explorer's ring.
- The armour of the table is listed for what it keeps off: of the items of the body no more than one in three is of the table's style, and no more of those of the legs. Against the Corporeal Beast, K'ril Tsutsaroth, Sarachnis and the Waterfiends the melee lists wear Masori, Moon and Karil's armour for a magic defence that Torva and Bandos lower. The other slots of such a table are judged as ever.

A slot filled from outside the list has the same fault in small: a fill is chosen by one bonus, so the Dragonfire shield (7 strength) was worn before the Dragon defender (6) in 40 setups of that bank. There the wiki's order decides as well. A less clear one is enough, since what it sets aside is an estimate: at least ten lists that name both, more than half of them for the one, and twice as many as for the other, or whatever is clear enough for a listed pick (`FILL_STAT` with the basis `slotOrder`, check 9g). In a table for prayer a fill gives way to nothing that saves less.

Listed picks, fills and the switches of the bank's best ask one function, `betterHeld()`, and these conditions hold for all three:

- Not for the Wilderness, where cheap gear is listed to be lost: not done there or on the way through it, not in a table that says Wilderness, and not against monsters that live there alone. Those are the monsters that no master but Krystilia assigns, and the Revenants.
- Not for a skilling activity, and never the weapon: what is best there hangs on the monster.
- Not where the gear is not for the style of the table: fewer than one in four of its worn items with a style are of the style of the weapon in hand (the Abyssal Sire's bow for one phase, 2 of 24), or an atlatl or a salamander is in hand. One half would be too many: what every style wears counts as melee by its bonuses, and Barrows "Magic (Low level)" has 8 of 27.
- What is worn against the monsters of the very activity stays: a dragonfire shield where the table of required items asks for one, unless a super antifire is held, and in the God Wars Dungeon an item of a god whose followers are at that boss. An Armadyl helmet stays at Kree'arra, but not at K'ril Tsutsaroth, whose followers are all of Zamorak. So does what the wiki wears at one boss for more than its bonuses: Aranea boots at Sarachnis, whose webs they keep off, and Bloodbark armour at the Abyssal Sire, where it heals.
- Not in a table whose items are chosen for something no list counts. `variant-rules.json` names it, with the reason: so far the "Melee" of the Shellbane gryphon, which throws back a player whose worn items weigh less than 40 kg. Its "Melee (POH)" ranks nothing for weight, and is open.
- A piece of a set that the setup would otherwise wear whole, with the weapon the set needs, stays. This is decided after the walk, when every slot has its item. The bank's best for a switch is one item and breaks no set.
- What replaces is never an item for the spells of one element (Tome of Fire, Elemental amulet), nor one that is weaker in both the strength and the attack of the style, or in one of them and equal in the other. The wiki places a Bonecrusher necklace above an Amulet of glory for what it does besides the fight.
- An item that is better at another style may replace where it gives this one something, and more than the other does: the Avernic treads (max) have more magic than anything else, and more strength than Dragon boots. So may the bank's best for a switch: in the Colosseum's inventory Barrows gloves do the job of both the ranged and the magic gloves.
- Where the two hit alike, what replaces keeps off no less; nor does a piece of a set, worn alone, that does not hit harder. The lists place Eclipse Moon armour by its set, and Karil's leatherskirt keeps off more than its tassets.
- A cape that gives accuracy alone takes no place from one that saves prayer (a plain god cape and the Ardougne cloak).

**One item under several names.** A max cape counts as the cape it is made from, for a name the wiki lists and for the order: a listed Infernal cape is met by an Infernal max cape, and an Assembler max cape replaces an accumulator as an Ava's assembler would. The rows stand in `item-equivalents.json` and `wiki-groups.json` with `same`, each with its wiki page, and `validate-curated.mjs` holds every pair to the same bonuses. The lists do not know the max cape, so the sentence says what it was counted as ("it counts as the wiki's Infernal cape"). The capes of the three gods are one entry of the order, so is the blessed d'hide of the six, and the Masori assembler, a cosmetic upgrade, is Ava's assembler. Avernic treads are no such row: they count as the boots whose bonuses they have, for a name the wiki lists (Primordial boots with that crystal; Pegasian and Eternal boots in every form), and the boots themselves come first where both are held.

**A switch that is covered.** At the Corporeal Beast the setup wears the Dragon defender, and the inventory brought a Dragonfire shield for the wiki's Avernic defender. A switch is now covered where an item of its slot and style that is worn or carried stands no lower in the wiki's order than what would be brought, over at least five lists (`doesAsWell()`). A version of the wiki's item and what does a job of its own are brought as before, and so are what the monsters there ask for, an item of a god who is there, a piece of a set its setup wears whole, and the gear of an atlatl or a salamander.

The one-element items, the Revenants, what is worn at one boss, and the gods with their items are facts of the game and stand in `src/shared/data/order-exceptions.js` with their wiki pages; `validate-curated.mjs` holds the names to the equipment.

The table counts as covered as with the item it replaces, so which setup opens first does not change. The sentences built on that count say how many of the slots hold something else: "10 of 11 slots are filled from the wiki's list, 4 of them with something better."

`checkSetup` counts the order again, for a listed pick (9f) and for a fill (9g), and reads the conditions above a second time for both (9h, `checkBetter.js`): from the table, the monsters and the items, and not by the functions that decided. It leaves out one, the gods of the dungeon. Each condition has a test that fails without its line (`better.test.js`, `checkBetter.test.js`).

## The second round (2026-12-12)

The reviews of the section above found more setups that did not wear the best of the bank, all of them older than the rule.

**The weapon in hand decides the style.** The first row of a table named its style, and the open slots were filled for that style with whatever weapon the bank had from a lower row: a Bow of Faerdhinen in the robes of Tumeken's shadow at Akkha and the Wardens, a Toxic blowpipe in Bandos at the Maiden. Eleven setups of the user's bank were like that. An open slot is now filled, and the wiki's order asked, for the style of the weapon in hand (`styleInHand()` in `weapons.js`). Three cases keep a rule of their own: without a weapon the table says it; an atlatl and a salamander are of no one style, and leave it to the table; and a staff that gives magic damage casts in a table for magic, however hard it hits (Ahrim's staff, the Staff of the Dead). `checkSetup()` holds every fill against the weapon by a reading of its own (check 9i, `styleWorn()` and `ofOtherStyle()` in `checkBetter.js`).

**The set of the weapon in hand.** A Bow of Faerdhinen was worn without the crystal armour the bank held, in every room whose lists name a bow and no armour, and at Giant Mole under the Void set though the wiki notes the bow "Only with Crystal armour". The walk now asks, when it has its weapon, whether the bank holds whole the set that weapon is for (`setOfWeapon.js`): crystal armour for its bows, obsidian armour for the weapons of the TzHaar. The set is worn where the lists leave all its slots open, where the note on the weapon asks for it, and where the lists are covered better with it; a slot they leave open then takes its piece from the bank. Crystal armour has its bonus piece by piece, so on a task the Slayer helmet stays with the crystal body and legs, where the rule further up (a set piece is worn with its whole set or not at all) had no such exception. What the lists give is otherwise left as it is.

Without the armour the note is a condition on the bow, and a lower weapon of the list goes before it. The notes are read in more wordings than before ("Only use with crystal armour", "With crystal armour", "With Crystal equipment"), on the bow alone, and never "With or without crystal armour". Two things the note does not mean: that a Crystal bow below it is better (it lacks the same armour and is weaker), and that the bow is worse than what would fill the slot for want of any listed weapon. There the bow competes with the fill and nearly always wins. `checkSetup()` holds the pieces the lists do not name against the sets table (check 9j, `piecesWithoutSet()`).

**A fill gives way to what a listed item gives way to.** The order that sets aside a fill asked for ten lists, also where every list agrees, so the Beacon ring stood in for the Magus ring at Yama and Phosani's Nightmare beside a Brimstone ring that all seven lists that name both place higher. A fill, and the bank's best for a switch, now give way as well to an order that is clear enough to set aside a listed item. The checks of the setup (9g) and of the inventories read it from one place, `clearForFill()` in `checkBetter.js`.

**A weapon and what it fires.** A Rune crossbow was worn with an empty ammunition slot beside a Magic shortbow with 2,000 arrows, and said nothing; and a stack the wiki names in a later part of a cell, or with a note for another weapon, was never fired at all (a Dragon crossbow without its Ruby dragon bolts (e) at Phantom Muspah and Giant Mole). A weapon that fires ammunition is now worn only where the bank holds some for it, unless no other weapon is ready; then it says what it lacks, and so does a weapon the inventory carries. One exception: what a Dizana's quiver is loaded with is in no synced container, so its owner keeps the weapon of the list. The slot takes the strongest stack the weapon can fire, whether the list names it or not (`ammunition.js`). Three things stand before the strongest. Enchanted bolts of the list are worn for what they do, so only plain ammunition gives way to a stack the list does not name. A lower row of the list stays below. And a bolt with the tip of a gem that is not enchanted is fired last: an Onyx bolt has the highest strength of a crossbow's plain bolts, costs about a hundred times a Runite bolt, and stands on no list of the wiki. In the Wilderness the rule of the stack's price decides, as before. `checkSetup()` reads the weapon, the slot and the two strengths again (9k, `checkAmmunition()`).
