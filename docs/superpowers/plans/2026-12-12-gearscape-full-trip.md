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

**What is added**, each only when the bank holds it and the bag has nothing of its kind. Cells the wiki leaves free are filled first, then cells whose item the bank cannot give:

1. **Required.** A carried item the Slayer row requires (bag of salt, rock hammer and the like). Where no cell is free it takes the last food cell.
2. **Special attack.** The setup's special-attack weapon, when none is packed.
3. **Boost.** One for the setup's style (the variant's class, else the worn weapon's). For magic a heart comes before a potion.
4. **Protection.** The potion of the dragonfire row, when no antifire is packed.
5. **Way out.** A Teleport to house tablet in the last cell, when nothing worn or packed teleports, and never above level 20 of the Wilderness.
6. **Restores and food.** At a boss a third of the supplies are restores, on a task half, and one in six below Prayer 37. The wiki's own cells count. Saradomin brews count as food, with at least one restore to three brews. Restores come strongest first (Super restore, then Prayer potion), and food the best that heals first. Neither is ever taken past what the bank holds, counting what is worn and what else is packed.

The added cells are packed in that order, as a player packs: the wiki's cells keep their places.

**Stand-ins and methods.** A boost, stamina, antifire or antipoison that stands in for another item takes at most two cells. The cells beyond that are filled as free cells. Where the wiki's grid repeats an item five times or more, and the bank holds none of it and nothing that does its job, the setup is packed as a plain trip with one line: "This method needs Zamorak brew, which was not found in your synced bank." A Blighted item is not counted as a method, because its plain item does the job.

**No inventory of its own.** A setup borrows the inventory of another setup of its style on the same page. Failing that, it takes the inventories that setups of two styles share, as a raid's rooms do. The line then says "The wiki gives no inventory for this setup. This one is from the same page." Otherwise GearScape packs all 28 cells, under "Packed by GearScape" with "The wiki gives no inventory for this setup." A setup that GearScape packs also gets "Bring the runes for your spell." when it is a Barrage setup or wields a staff, wand or sceptre that is not powered. The default list of what to bring stays in Recommended.

**Wilderness.** What would go over the risk limit stays in the bank. One line says so, once (`TRIP_LIMIT`).

**On screen.** One quiet line above the grid: "18 free slots filled from your bank: 3 Super restore, 15 Dark crab." A bank that runs out of food and restores before the bag is full says so in one line. A packed cell carries the spare mark, and its card says "The wiki leaves this slot free. Food from your synced bank." The full list has one line per added item, with its count ("Shark × 12"). Copy to RuneLite carries every added cell.

**Checks.** `checkInventory(…, { trip })` checks the following independently of trip.js:

- no free cell while the bank has food or restores left;
- no more of an item than the bank holds, counting what is worn and packed;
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
- **A rune pouch is never packed.** No data says which runes a composed Barrage setup needs, so only the line is given.
- **Recommended items are not packed.** Only items the Slayer table marks as required are packed (a Rope is recommended, not required).

The ruling's shares hold against the wiki's own grids. Among those with six or more supplies, the median share of restores is 0.33 at a boss (173 grids) and 0.50 on a task (123 grids). On a task it is 0.67 when the grid every general table shares is left out (22 grids). On a light task (Cows) the composed bag is still half restores.

## Measured

The survey covers every boss, every Slayer category and the four combat skilling places, in bank mode, and was read as a player.

| Bank | When | Setups | Inventories | Free cells in fights | Setups without an inventory |
|---|---|---|---|---|---|
| Late | before | 943 | 786 | 732 | 455 |
| Late | after | 943 | 1,319 | 6 | 0 |
| Early, mid, edge (each) | before | 888 | 678 | 661 | 452 |
| Early, mid, edge (each) | after | 888 | 1,208 | 0 | 0 |

The six free cells left in the late bank belong to the Barrows' "Void with switches", which is not filled (see the first point below). The slowest view took 16 ms.

## Still open

- **"Void with switches" at the Barrows** keeps 6 free cells in the late bank. Rule 22 lays out a switches tab, and its check does not yet know trip cells.
- **The Theatre of Blood.** Maiden and the other melee rooms borrow the "Entry Mode" inventory, the first melee setup of the page.
- **The Moons of Peril.** Raw moss lizards are caught inside, but the grid repeats them, so they read as a method item. The line is true of the bank, but a player knows where the lizards come from.
