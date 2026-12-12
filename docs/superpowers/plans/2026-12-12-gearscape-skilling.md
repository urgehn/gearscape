# GearScape — Skilling (as built)

## What it is

A page of its own beside Bosses and Slayer. It shows the seventeen skills that are not trained by fighting. Behind each stand its setups, in this order: **General**, the skilling places of the wiki (nineteen), and the skilling bosses (Wintertodt, Tempoross, Zalcano, Hespori). One click opens gear and inventory in the panel of the bosses, with the same switch between "From my bank" and "Recommended (wiki)".

- **A place or a boss** is the wiki's page: its tables, its inventories, its button "Wiki".
- **General** is put together by GearScape from what the wiki lists for the skill, as the wiki has no such table. The panel says so in one sentence, and nothing there is called the wiki's choice.
- A place whose page has no table stands behind "More places" and says why.
- Beside the setups the page gives three facts of the account, each where it is true: the next faster tool and what it costs, the goal the next level completes, and, where a piece of an outfit was not found, that the sync does not read the costume room.

The engines answer `skills()` and `skill(accountId, key)`; the setups come from `setup()`, as a boss's do. The activities are `skilling:<skill>` and `skilling:<place>`.

## The order of choice

From the bank, for a setup in which nothing is fought (`src/shared/skilling/place.js`, walked by `select.js`):

1. **One tool.** The best pickaxe, axe or harpoon the level allows: in the order of the page's own list, then by the wiki's speeds. It is wielded where Attack allows it, else carried in the first slot of the inventory. A second one of the kind is never worn or packed. An axe for both hands is carried where the page lists something for the other hand. A felling axe comes before the plain one of its metal only where the bank holds the rations that make it better.
2. **The page's list**, slot by slot, as at a boss.
3. **The ladder of the skill** for a slot the list leaves open: the skill's outfit, then the single items the wiki lists for it (the best first), then Graceful and other light pieces, the last only where the skill is trained on the move.
4. **Nothing.** The slot stays empty and says so in one sentence, naming what was marked where a mark is the reason. No combat bonus fills a slot here, and no set tab is offered.

Every item is held to its levels and quests; where the account's are not known the sentence says what it needs. The Wintertodt wears four warm items before anything else.

Four places are trained in the gear of a fight: black chinchompas, the altar of the Chaos Temple, the chests of the Rogues' Castle, and cannons at sea. They are dressed as a boss is, but an open slot is filled for the bonus the wiki wears that gear for.

At the Abyss, the chinchompas, the Chaos Temple and the Rogues' Castle the rules for risk in the Wilderness hold, and the tool is the first thing kept.

**The inventory.** A page that has one is packed as a boss's: any held hammer, saw, knife or chisel that does the job takes the cell, a worn one covers it, pouches and packs follow the level, and other goods of the kind stand in (bones for bones). Where the page has none, GearScape packs what the wiki says to bring, as many as the level uses. At a place what the bank lacks is listed under the inventory as not found. A general setup names nothing as missing. The free slots say what they are for.

## The data

`src/shared/data/skilling.json`: the tools with levels and speeds, the hand tools, the three tools that go from one hand to the other, the outfits with the levels of each piece, what each skill wears and packs, and the nineteen places. Every fact stands beside a quote of a saved wiki page. `node scripts/data/validate-curated.mjs --saved <folder>` holds each quote to the page. A figure the wiki does not state is null. Four fields are GearScape's own judgement and are named in the file under `estimate`: whether a skill is trained on the move, what its free slots are for, whether an item helps the whole skill, and the order of the items.

`scripts/data/fetch-3b2.mjs` fetched the pages. The app asks nothing new of the wiki for this page: the places are among the gear tables it already reads.

**Checks.** `checkSetup()` holds every skilling setup to K1 to K5 (`src/shared/skilling/check.js`): a level that is missed, a second tool of a kind, or a slot or cell left empty while the bank holds what does the job is a fault. `node scripts/dry-run-skilling.mjs --saved <folder>` builds every setup of every invented bank and judges it by its own reading of the saved wikitext, apart from the code it checks.

## What it leaves out

- **The skills that are fought.** Attack, Strength, Defence, Hitpoints, Ranged and Magic have the Bosses page, Slayer its own.
- **Methods without a gear table on the wiki.** They are what General is for. GearScape recommends no method and gives no experience rates.
- **What no saved page says.** The teasing stick of the Hunter is not packed for this reason. The wiki's list has nothing for Sailing, and its page says so.
- **The amount of supplies.** Seeds, bait and food are packed by what is held and fits, not worked out for an hour.
- **What an item is worth beside another across slots.** The slots are chosen one by one. The bonus of a whole outfit is named, not weighed against single items.
- **Two choices that are open.** At Zalcano the neck stays empty beside an Amulet of fury, and in Golem crafting the hands stay empty beside Mining gloves: neither is on the page's list or the ladder of its skill there.
