# GearScape — Upgrades (as built)

## What it is

A page of its own in the rail, under Combat after Slayer: the place `frame.js` kept for it. It answers one question: what should the account get next, for the bosses it can fight, with the bank it has? The answer is a short list of items that GearScape would wear if the bank held them.

- **A row** reads `Occult necklace · Neck · 1.2M`, with "Better than what you have at 23 bosses and for Slayer." under it. The exact price stands under the pointer. No number of damage stands anywhere.
- **Opened**, a row names up to five places, each with the setup, the wiki's choice the item is there, and what the account has there now. "Show all 22" names the rest. Each boss has a **Setup** button. Then follows what it takes to wear the item. An entry to earn says under which group of Next steps its goal stands, and has **Open in Next steps** for that goal.
- **The groups:** "You can buy now" (no dearer than the synced cash), "Worth saving for" in one card under the quiet bands "Up to 1M", "Up to 10M", "Up to 100M" and "Above 100M", "No price known", and "To earn". Where the cash is not known, one list "Gear to go for" keeps the prices. Ten entries stand at first, five in a band, in "No price known" and in "To earn", then "Show more".
- **An ironman** (ironman, hardcore, ultimate, group) gets one list, "Gear to go for", with no price, no cash and no word of buying.
- **Above the list:** the cash and the age of the prices, then one quiet line saying how the list is ordered. **Below it:** one quiet line saying how many items were left out, and why; under "No upgrades found" too. For an ironman that line speaks of no trading.
- **For a screen reader**, each "Show more" is named by its group or band ("Show more: Worth saving for, up to 10M"), and the title of a card is a heading.
- **The other states:** no account (the pointer to get connected), a bank nobody synced ("Bank not known", with how to have it read), wiki data that has not arrived (the notice, and not "nothing was found"), nothing found, and a bank older than a day (its chip).

**Setup** opens the boss in the Bosses view on the table where the item is worn, which need not be the one the account chose: `openBossPatch(accountId, key, variantId, slot)` puts `asked` in the Bosses state, and opens the slot of the item. It is asked for while that boss stays open and is never stored. Picking another setup, opening another boss or the list drops it. The boss page opens at its top, and the keyboard focus goes to that slot of the doll (`#doll-<slot>`), or to the setup card (`BOSS_SETUP_ID`) where the doll draws no such slot. In "From my bank" the slot names what the bank holds, not the item: the item stands in the wiki's list of the slot, which "Recommended (wiki)" shows. Of the Dagannoth Kings, a setup whose name holds the own word of one king ("Magic (Rex only)") is claimed at that king and opens there; any other opens on the first. The wiki's general Slayer setup has no Setup button, because no page of the app shows it outside a task.

The page asks for the list again while another account is active than the one the list is for (up to three times), so a list asked for just before a switch never stands under the other account's name.

The engines answer `upgrades(accountId)`, which reaches the page as `window.gearscape.upgrades.get()` over `gs:upgrades:get`.

## How the list is made

`src/shared/upgrades/upgrades.js` (task 6) builds the list:

- **Places:** every boss with a setup that is open to the account and lies outside the Wilderness, plus the wiki's general Slayer setup once. Skilling bosses are not places, and the Dagannoth Kings are one place.
- **Tables:** of each combat style, the whole table that fits the bank best.
- **Candidates:** an item that a table lists above what the bank wears there, or for a slot left empty. The item is put in the bank and the table walked again by the selection of the setups. It counts only where GearScape would then wear it (ruling 1; the dry run's U7). Each entry is measured against the bank as it is now.
- **What a list offers** (`offeredSlot()`, `fitsList()`, `offeredOf()`): an item worn in the slot of its list, from the first part of a cell ("A + B" brings B beside A). Ammunition is never offered, nor a weapon spent as it is used (darts, knives, thrownaxes and chinchompas; a blowpipe is no such weapon, and the darts named with it are its ammunition). The table of wear requirements is written for the same items.
- **Where the account wields nothing:** a table whose weapons the bank holds none of that the account can wield (the engine keeps the slot empty) offers a weapon alone. An amulet is not better in a style the account cannot fight in. This holds as well where the levels would allow a weapon of the table and the bank holds none: the bank `edge` (mid levels, an Abyssal whip, no ranged or magic weapon) is offered only weapons at the ranged and magic tables, 108 entries where it had 190 before the rule (among those gone: Occult necklace at 25 bosses and for Slayer, Necklace of anguish, Mystic robes). What the rule takes out is no candidate, so the line at the foot does not count it. A table that lists no weapon (Lunar Chests, "Moons of Peril armour") counts for every style.
- **Score:** how much higher the wiki lists the item than what is worn now, summed over the places. A weapon counts three times.
- **Wear requirements:** an entry whose row in `wear-requirements.json` is unmet or not read is left out and counted. A row is found by any spelling of a name, and else by the page of the item (the wiki renamed the Dragon sword "Dragon shortsword"). An untradeable item stands only where `milestones.json` has a goal that gives it, and it is counted otherwise.
- **To earn** stands in the order of the groups of Next steps (Do now, Almost there, Longer term, State not known), by the score within each (`earnInSteps()`). The engines order the kept list with Next steps as it is when the page asks (`inSteps()`), so a sync of experience alone orders it again and builds nothing; the dry run orders its own list the same way, and U8 holds the order.

**The table of wear requirements** has 397 rows of 395 pages. The Void and Elite Void tops and robes quote the pages of their sets ("Void Knight equipment", "Elite Void Knight equipment"), since their own pages are not saved. The Barb-tail harpoon's page rules out an Attack level, not every need, so the row says the page is silent and keeps the sentence as its note. The Zamorakian hasta keeps its 70 Attack; its note names the Barbarian Training its page asks of whoever makes it. The saved pages of the Dragon hasta and the Dragon hunter lance ask that training of whoever wields them, and no saved page says so of the Zamorakian hasta: that is a question for the next look at the wiki. Fifteen item pages the lists offer are not saved, and no saved page of a set or a family speaks for them: Blade of Saeldor, Dragonfire shield, Eye of Ayak, Rosewood blowpipe, Sanguinesti staff, Scythe of Vitur, Serpentine helm, Tome of Earth, Tome of Fire, Tome of Water, Toxic Staff of the Dead, Trident of the Swamp, Tumeken's shadow, Venator bow and Warped sceptre. They wait by name (`WAITING` of `scripts/data/build-wear-requirements.mjs`) for a fetch; until then the list hides them as not read, and counts them. The builder fails on any other page without a row, and on a page that waits for nothing. Two saved texts outside the pages the table may quote speak in part for them, and for one row: the saved Tempoross page (`stage-3b/data/prayer_pages_0.json`, which `scripts/data/saved.mjs` does not load) says of the Tome of water "Requires level 50 in Magic to wield"; and the saved page Crystal equipment says that crystal combat equipment "requires completion of Roving Elves to use, as well as 50 Agility", which names no level of the Blade of Saeldor, and which the row of the Bow of Faerdhinen (Ranged 80 and Agility 70, from the one sentence of its own page) does not hold: an account without Roving Elves is offered the bow. A row holds one sentence of one page, so neither fits it as it is.

**In the engine** (`src/main/engines.js`), the list is built when it is first asked for. It yields to the event loop after every place and after every 25 walks. It is kept on the build of the account, which is made again when `accountDataKey()` changes (the levels, quests, diaries, Combat Achievements, the Slayer task, activities, kill counts, personal bests, the bank, the inventory, what is worn, the storage and the marks), under a key made of the fetch of the prices, the account's mode and the three Wilderness settings. A build that fails is not kept. The boss rows it reads are the boss list's own.

Measured on the saved data, with the invented banks:

| Bank | Built first | Took | Longest stretch | Places | Entries |
| --- | --- | --- | --- | --- | --- |
| late | the list itself | 427 ms | 43 ms (in the boss rows) | 40 | 20 |
| late | after the boss list | 213 ms | 18 ms | 40 | 20 |
| early | the list itself | 1,321 ms | 24 ms | 34 | 62 |
| early | after the boss list | 1,148 ms | 18 ms | 34 | 62 |

**Checks.**

- `node scripts/dry-run-upgrades.mjs --saved <folder> --bank <name>` builds the list of every invented bank from the modules of `src/shared` and holds it to U1 to U7. It also holds it to the list the engines make for the page (the fault `app`).
- A smoke run opens the first entry that is better at a boss, presses its Setup and looks for the setup panel on the asked table.
- On the seeded profile, `seededRunProblems` asks the engines for the list and for that boss's setup on the table the entry names.

## What it leaves out

- **Damage.** The order says how much higher the wiki lists an item. It says nothing about damage, and the page says so.
- **A slot filter, a search, and a line of the weakest slots** (ruling 7).
- **Bosses of the Wilderness and skilling places.** The risk mode says what to take into the Wilderness, and the Skilling page covers the skills.
- **Chains.** An item better only than another candidate is not offered for that.
- **Untradeable items without a goal.** They are counted in the line at the foot, not guessed at.
- **Coins under id 617.** The app counts coins (995) and platinum tokens as cash. The invented banks hold their coins under 617, so on a profile built from them the app reads 0 cash. The dry run and the photographs of the page turn 617 into 995.
- **A light theme.** The app has one theme, and the page is drawn in it.
- **Short names for the setups of Chambers of Xeric: Challenge Mode.** Setups of different pages that would read the same carry the title of their page (`tellApart()` of `src/shared/setup/activity.js`), as the chips of the Bosses view do: "Melee (Chambers of Xeric/Challenge Mode/Strategies)". The page uses the names the Bosses view shows.
