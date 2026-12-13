# GearScape — The setup as the player walks out the door (as built)

The user, at the Thermonuclear smoke devil: the inventory was empty where it should be full, packed as for a trip to a boss or a task, and a recoloured Slayer helmet was not shown as the best head. The rulings are `lead/rulings-trip.md` of the saved data (round three, 2026-12-12).

## A. On a task

Written up beside the rule it changes, in `2026-10-16-gearscape-no-blank-cells.md` ("A setup for a Slayer task, and the Slayer helmet"). In short:

- The eight bosses whose entry asks for an active Slayer task are always built as on that task, in both modes. They offer no on-task switch; one quiet line says why (`TASK_ONLY`).
- A setup of a Slayer category is for that task whoever asks, not only when it is the account's current one (`TASK_FOR`). The result carries the account's own task apart, as `context.ownTask`.
- Where a required row locks the head, a Slayer helmet in any look comes before the plain item, in every style, on and off a task. The imbued helmet comes first, and the slot shows the item the bank holds by its own name and picture.

## B. A full inventory

**Where.** `src/shared/setup/trip.js`, called from `annotateInventory()` in one place when the caller passes `trip`. `buildSetup()` passes it for a setup's own inventories and for those of its page. It applies only in "From my bank". Recommended shows the wiki's page as it is.

**Which setups.** Bosses and Slayer tasks (`tripKind()`). Never a skilling boss, a skilling place or the Gauntlet. A switches layout ("Void with switches") is laid out by rule 22 and is not filled.

**What is added**, each only when the bank holds it and the bag has nothing of its kind. Cells the wiki leaves free are filled first, then cells whose item the bank cannot give. In a fight that packs the trip, the older spare-slot rule (`INV_SPARE`, more food in such a cell) no longer runs first, so these cells follow the trip's order too. On the mid bank, Vorkath's "Ranged (crossbow)" had a Shark in each of the three Guthix rest cells the bank cannot give. They now hold two Super restores and a house tablet in the last cell, since the rune pouch's law runes are not in the bank either. The spare slot stays at skilling places, in a switches layout and wherever no trip is packed:

1. **Required.** A carried item the Slayer row requires (bag of salt, rock hammer and the like). Where no cell is free it takes the last food cell.
2. **Special attack.** The setup's special-attack weapon, when none is packed.
3. **Boost.** One for the setup's style (the variant's class, else the worn weapon's). For magic a heart comes before a potion.
4. **Protection.** The potion of the dragonfire row, when no antifire is packed.
5. **Way out.** A Teleport to house tablet in the last cell, when nothing worn or packed teleports, and never above level 20 of the Wilderness.
6. **Restores and food.** At a boss a third of the supplies are restores, on a task half, and one in six below Prayer 37. The wiki's own cells count. Saradomin brews count as food, with at least one restore to three brews. Restores come strongest first (Super restore, then Prayer potion), and food the best that heals first. Neither is ever taken past what the bank holds, counting what is worn and what else is packed.

The added cells are packed in that order, as a player packs: the wiki's cells keep their places.

**Stand-ins and methods.** A boost, stamina, antifire or antipoison that stands in for another item takes at most two cells. The cells beyond that are filled as free cells. Where the wiki's grid repeats an item five times or more, and the bank holds none of it and nothing that does its job, the setup is packed as a plain trip with one line: "This method needs Zamorak brew, which was not found in your synced bank." A Blighted item is not counted as a method, because its plain item does the job. Neither is a raw food whose cooked page does the job: the Moons of Peril grid repeats Raw moss lizard, which is caught and cooked inside, as the page says.

**No inventory of its own.** A setup borrows the inventory of another setup of its style on the same page. Failing that, it takes the inventories that setups of two styles share, as a raid's rooms do. The line then says "The wiki gives no inventory for this setup. This one is from the same page." Otherwise GearScape packs all 28 cells, under "Packed by GearScape" with "The wiki gives no inventory for this setup." A setup that GearScape packs also gets "Bring the runes for your spell." when it is a Barrage setup or wields a staff, wand or sceptre that is not powered. The default list of what to bring stays in Recommended.

**Wilderness.** What would go over the risk limit stays in the bank. One line says so, once (`TRIP_LIMIT`).

**On screen.** One quiet line above the grid: "18 free slots filled from your bank: 3 Super restore, 15 Dark crab." A bank that runs out of food and restores before the bag is full says so in one line. A packed cell carries the spare mark, and its card says why the cell was free and what it holds: "The wiki leaves this slot free. Food from your synced bank.", "Ring of dueling was not found in your synced bank. A way out from your synced bank.", "This setup wears Twisted bow, which does the job of Toxic blowpipe. …", or "Your synced bank holds no more …". The full list has one line per added item, with its count ("Shark × 12"). Copy to RuneLite carries every added cell.

**Checks.** `checkInventory(…, { trip })` checks the following independently of trip.js:

- no free cell while the bank has food or restores left;
- no more of an item than the bank holds, counting what is worn and packed, and counting a wiki cell by every id its name stands for (the late bank holds its coins as item 617);
- at most two stand-ins of a job;
- the share of restores;
- the required item is packed;
- no trip at a skilling setup;
- the order of the bag;
- the count on the line.

`checkSetup()` asks for it on every bank setup, so the invariants and the dry runs hold every boss and task to it.

## Where it departs from the ruling

- **Super restore first.** The ruling took the restore the wiki's page names. The user said: "nei det er super restore". So the strongest restore comes first, whatever the page names.
- **No trip at a skilling place fought in combat gear.** The ruling names these places as fights, but its own check 12 forbids food at a skilling place. The data agrees with the check. Their free cells are for what is gathered there:
  - bones at the Chaos Temple (18 cells);
  - chest loot at the Rogues' Castle (24);
  - catches at the black chinchompas (27);
  - cannonballs at sea (28).
- **Protection is against dragonfire alone.** The app has no rule for which monsters poison or venom. Antipoison and antivenom are packed only where the wiki's grid names them.
- **The runes themselves are never packed.** No data says which runes a composed Barrage setup needs. Where GearScape packs the bag and the bank holds a rune pouch (the divine one first, ruling 6 "gets the rune pouch or the runes"), that pouch is packed, so a cell is reserved for the runes and the line says "Fill the rune pouch with the runes for your spell." Without a pouch, only the line "Bring the runes for your spell." is given, and no cell is left free (the bag of food is contradicted by a full-bag "bring runes" line only when the bank has no pouch to hold them).
- **Recommended items are not packed.** Only items the Slayer table marks as required are packed (a Rope is recommended, not required). The same holds for a boss's access items that the wiki's grid names but no Slayer row marks required (a Spade to enter the Barrows, a light source for the Giant Mole, ropes for the Kalphite Queen, a crossbow and mith grapple for Kree'arra): where the bank lacks one, rule 1 fills its cell, and the cell's card still names what the wiki listed ("Spade was not found in your synced bank."). A reviewer of round three argued these should be carried like a required row; that needs a per-boss data model of access items the app does not have, and a ruling — left for the lead.
- **The way out sits in the last free cell, not always the last cell.** Rulings B2e ("in the last row") and B10 ("the way out … at the end") part ways when the wiki's own cells fill the last rows. B10 governs: GearScape never moves a wiki cell, so it packs the way out in the highest-numbered free cell — the last of the trip's own cells in reading order — and the wiki's cells after it keep their places. `checkInventory` holds the way out to being the last added cell.

The ruling's shares hold against the wiki's own grids. Among those with six or more supplies, the median share of restores is 0.33 at a boss (173 grids) and 0.50 on a task (123 grids). On a task it is 0.67 when the grid every general table shares is left out (22 grids). On a light task (Cows) the composed bag is still half restores (see Still open).

Each method line was checked against its page. The Zamorak brews of the Thermonuclear smoke devil's redemption setups, the 15 Surge potions of the Shellbane gryphon's "Melee (POH)" and the 8 Guthix rests of Yama's "Bloodied Blows" are what those methods are built on. The Moons of Peril's Raw moss lizard was not: it is caught and cooked inside, and is no longer read as a method.

## Measured

The survey covers every boss, every Slayer category and the four combat skilling places, in bank mode, and was read as a player.

| Bank | When | Setups | Inventories | Free cells in fights | Setups without an inventory |
|---|---|---|---|---|---|
| Late | before | 943 | 786 | 732 | 455 |
| Late | after | 943 | 1,319 | 6 | 0 |
| Early, mid, edge (each) | before | 888 | 678 | 661 | 452 |
| Early, mid, edge (each) | after | 888 | 1,208 | 0 | 0 |

The six free cells left in the late bank belong to the Barrows' "Void with switches", which is not filled (see the first point below). The slowest view took 17 ms.

Since the trip packs the cells of what the bank cannot give, no slot of a fight holds spare food, except 7 in the two switches layouts of the late bank (the Barrows' and Zulrah's "Void with switches"). In the late dry run, the cards of a spare slot (`INV_SPARE`) fell from 2,251 to 14, and the trip's slot cards (`TRIP_SLOT`) rose from 776 to 2,356. Zulrah's "Magic Only" now ends in 2 Super restores and a house tablet, where it had 2 more Manta rays and no way out.

**Time.** The slowest setup took 9.8–20.5 ms in the dry runs, run alone (late 13.6 ms, against 10.8 ms on part A's code; the budget is 100). The self check, which builds and checks every variant in both modes between two yields, keeps the event loop for at most 20–32 ms at a time. The dry runs' budget of 50 ms between two yields still fails on some banks, run alone (late 45.3, early 53.9, mid 49.8, edge 43.1, void 46.7, skiller 59.9, skiller-low 65.7 ms). Timed one stretch at a time, the longest ones are all in `warm()`'s shared build: the weapon and gear orders and the catalogue's rows (70–86 ms on late, early and skiller-low). The trip does not run there, and part A's code measured the same on late (44.9 ms against 45.3, run in turn). The Slayer view's budget of 50 ms fails the same way, on part A's code too, and that view builds no inventory.

## Still open

- **Switches layouts are not filled.** A "Void with switches" tab (rule 22) is laid out by the switches logic, not the trip, so it keeps the free cells where the bank holds food — the Barrows' and Zulrah's on the late bank, and the Theatre of Blood's rooms ("Learner/Void") — and the trip's two-stand-in cap (rule 4) is not run over the boost switches such a layout repeats (the Theatre's "Learner/Void" can show three melee-boost stand-ins). Its check does not yet know trip cells. (A reviewer of round three noted the Theatre as well as the Barrows; the Theatre's non-switches rooms are no longer affected — see below.)
- **The Theatre of Blood rooms now borrow their role's grid**, not "Entry Mode": "Maiden (0 defence)", "Bloat" and the other melee rooms borrow "Melee Role", "Range Nylocas Vasilias" borrows "Range Role", "Mage Nylocas Vasilias" borrows "Mage/Freezer Role" (`tripGrids()` prefers the grid named for the setup's combat class over Entry Mode's, whose Void helms were the earlier complaint). Only "Entry Mode" itself still draws the Entry Mode grid, which is its own.
- **Light Slayer tasks.** Every T2 and T3 category without a page of its own gets the same composed bag, Birds and Cows as much as Black demons. On the early bank that is a Dragon dagger, 6 Prayer potions and 21 Swordfish; on the late bank Dragon claws, a Divine super combat potion, 13 Super restores and 13 Manta rays. Rule 3 asks for half restores on a task, and no light task has a wiki grid to weigh against: the task grids that exist (aquanite, cave horrors, gargoyles, nechryael, trolls and others) are all for monsters that hit back. The monster data has a combat level but no max hit, so a lighter bag needs a ruling. One line the game itself draws is aggression: most monsters ignore a player of more than twice their combat level. A task whose monsters all stand below that line could be packed with less food and no restores. For an account of combat 126, that would be 20 of the 118 categories in the monster data, from Icefiends (18) and Cows (30) up to Mogres (60).
